/**
 * NammaSpace On-Site AR Navigation Overlay
 * Combines live camera passthrough (or WebXR immersive-ar when available)
 * with real-time 3D directional arrow guidance along A* walkable routes.
 */

import * as THREE from 'three';
import { findAStarPath } from '../navigation/pathfinder.js';
import { getObstacles, getWalkableBounds } from '../data/obstacles.js';

export class OnSiteARController {
  constructor({ getCurrentEnv, getPois, getPlayerPos }) {
    this.getCurrentEnv = getCurrentEnv;
    this.getPois = getPois;
    this.getPlayerPos = getPlayerPos;

    this.isActive = false;
    this.stream = null;
    this.xrSession = null;
    this.rafId = null;

    this.originPos = { x: -0.5, z: 3.7 };
    this.targetPoi = null;
    this.pathPoints = [];
    this.headingDeg = 0; // 0 = -Z (North), 90 = +X (East / Stage)
    this.gyroOffsetDeg = 0;
    this.lastRawAlpha = null;
    this.trackingMode = 'Initializing';

    this._onDeviceOrientation = this._handleDeviceOrientation.bind(this);
    this._onResize = this._handleResize.bind(this);
    this._setupDOM();
    this._setupThree();
  }

  _setupDOM() {
    this.overlay = document.getElementById('ar-nav-overlay');
    this.videoEl = document.getElementById('ar-camera-video');
    this.canvasHost = document.getElementById('ar-three-host');
    this.originSelect = document.getElementById('ar-origin-select');
    this.targetSelect = document.getElementById('ar-target-select');
    this.statusBadge = document.getElementById('ar-tracking-status');
    this.turnLabel = document.getElementById('ar-turn-label');
    this.distLabel = document.getElementById('ar-dist-label');
    this.btnCalibHeading = document.getElementById('btn-ar-align-heading');
    this.btnClose = document.getElementById('btn-ar-close');
    this.btnStepForward = document.getElementById('btn-ar-step');

    if (this.btnClose) {
      this.btnClose.addEventListener('click', (e) => {
        e.stopPropagation();
        this.stop();
      });
    }
    if (this.originSelect) {
      this.originSelect.addEventListener('change', () => {
        const pois = this.getPois() || [];
        const chosen = pois.find((p) => p.id === this.originSelect.value);
        if (chosen) {
          this.originPos = { x: chosen.pos.x, z: chosen.pos.z };
          this._recomputePath();
        }
      });
    }
    if (this.targetSelect) {
      this.targetSelect.addEventListener('change', () => {
        const pois = this.getPois() || [];
        this.targetPoi = pois.find((p) => p.id === this.targetSelect.value) || null;
        this._recomputePath();
      });
    }
    if (this.btnCalibHeading) {
      this.btnCalibHeading.addEventListener('click', (e) => {
        e.stopPropagation();
        // Align current camera direction straight toward the next waypoint
        const nextPt = this._getNextWaypoint();
        if (nextPt) {
          const dx = nextPt.x - this.originPos.x;
          const dz = nextPt.z - this.originPos.z;
          const worldAngle = (Math.atan2(dx, -dz) * 180) / Math.PI;
          if (this.lastRawAlpha !== null) {
            this.gyroOffsetDeg = worldAngle - (360 - this.lastRawAlpha);
          }
          this.headingDeg = worldAngle;
        }
      });
    }
    if (this.btnStepForward) {
      this.btnStepForward.addEventListener('click', (e) => {
        e.stopPropagation();
        const rad = (this.headingDeg * Math.PI) / 180;
        this.originPos.x += Math.sin(rad) * 0.8;
        this.originPos.z -= Math.cos(rad) * 0.8;
        this._recomputePath();
      });
    }

    // Desktop drag-to-turn fallback when no hardware gyroscope is present
    let dragging = false;
    let lastX = 0;
    if (this.overlay) {
      this.overlay.addEventListener('pointerdown', (e) => {
        if (e.target.closest('button, select')) return;
        dragging = true;
        lastX = e.clientX;
      });
      window.addEventListener('pointermove', (e) => {
        if (!this.isActive || !dragging) return;
        const dx = e.clientX - lastX;
        lastX = e.clientX;
        this.headingDeg = (this.headingDeg + dx * 0.35 + 360) % 360;
      });
      window.addEventListener('pointerup', () => {
        dragging = false;
      });
    }
  }

  _setupThree() {
    this.arScene = new THREE.Scene();
    this.arCamera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.05, 50);
    this.arCamera.position.set(0, 0, 0);

    this.arRenderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
    this.arRenderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.arRenderer.setSize(window.innerWidth, window.innerHeight);
    this.arRenderer.setClearColor(0x000000, 0);

    if (this.canvasHost) {
      this.canvasHost.innerHTML = '';
      this.canvasHost.appendChild(this.arRenderer.domElement);
    }

    // Lighting for crisp 3D AR arrow
    const hemi = new THREE.HemisphereLight(0xffffff, 0x0f172a, 1.3);
    this.arScene.add(hemi);
    const dir = new THREE.DirectionalLight(0x38bdf8, 1.8);
    dir.position.set(1, 3, 2);
    this.arScene.add(dir);

    // Build 3D Floating AR Directional Chevron Arrow
    this.arrowGroup = new THREE.Group();
    const shape = new THREE.Shape();
    shape.moveTo(0, 0.32);
    shape.lineTo(0.22, -0.14);
    shape.lineTo(0.08, -0.06);
    shape.lineTo(0.08, -0.32);
    shape.lineTo(-0.08, -0.32);
    shape.lineTo(-0.08, -0.06);
    shape.lineTo(-0.22, -0.14);
    shape.closePath();

    const arrowGeo = new THREE.ExtrudeGeometry(shape, {
      depth: 0.05,
      bevelEnabled: true,
      bevelThickness: 0.012,
      bevelSize: 0.012,
      bevelSegments: 2
    });
    arrowGeo.rotateX(-Math.PI / 2);

    const arrowMat = new THREE.MeshStandardMaterial({
      color: 0x10b981,
      emissive: 0x059669,
      emissiveIntensity: 0.65,
      roughness: 0.2,
      metalness: 0.15
    });
    const arrowMesh = new THREE.Mesh(arrowGeo, arrowMat);
    this.arrowGroup.add(arrowMesh);

    const ringGeo = new THREE.RingGeometry(0.28, 0.34, 32);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.85
    });
    this.haloMesh = new THREE.Mesh(ringGeo, ringMat);
    this.haloMesh.position.y = -0.04;
    this.arrowGroup.add(this.haloMesh);

    this.arrowGroup.position.set(0, -0.38, -1.65);
    this.arScene.add(this.arrowGroup);
  }

  _populateDropdowns() {
    const pois = this.getPois() || [];
    if (!pois.length) return;

    const optionsHtml = pois.map((p) => `<option value="${p.id}">${p.title}</option>`).join('');
    if (this.originSelect) {
      this.originSelect.innerHTML = optionsHtml;
      this.originSelect.value = pois[0].id;
    }
    if (this.targetSelect) {
      this.targetSelect.innerHTML = optionsHtml;
      const stagePoi = pois.find((p) => p.id.includes('stage')) || pois[pois.length - 1];
      this.targetSelect.value = stagePoi.id;
      this.targetPoi = stagePoi;
    }

    const playerPos = this.getPlayerPos ? this.getPlayerPos() : null;
    if (playerPos) {
      this.originPos = { x: playerPos.x, z: playerPos.z };
    } else {
      this.originPos = { x: pois[0].pos.x, z: pois[0].pos.z };
    }
  }

  _recomputePath() {
    if (!this.targetPoi) {
      this.pathPoints = [];
      return;
    }
    const envKey = this.getCurrentEnv();
    const obstacles = getObstacles(envKey);
    const bounds = getWalkableBounds(envKey) || { minX: -6, maxX: 10, minZ: -5, maxZ: 5 };
    const start = new THREE.Vector3(this.originPos.x, 0.04, this.originPos.z);
    const goal = new THREE.Vector3(this.targetPoi.pos.x, 0.04, this.targetPoi.pos.z);
    this.pathPoints = findAStarPath(start, goal, obstacles, bounds, 0.25) || [start, goal];
  }

  _getNextWaypoint() {
    if (!this.pathPoints || this.pathPoints.length < 2) {
      return this.targetPoi ? this.targetPoi.pos : null;
    }
    for (let i = 1; i < this.pathPoints.length; i++) {
      const pt = this.pathPoints[i];
      if (Math.hypot(pt.x - this.originPos.x, pt.z - this.originPos.z) > 0.65) {
        return pt;
      }
    }
    return this.pathPoints[this.pathPoints.length - 1];
  }

  async start() {
    if (this.isActive || !this.overlay) return;
    this.isActive = true;
    this.overlay.style.display = 'flex';
    this._populateDropdowns();
    this._recomputePath();
    this._handleResize();

    window.addEventListener('resize', this._onResize);

    // 1. Try iOS 13+ permission if needed & bind DeviceOrientation
    try {
      if (typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission === 'function') {
        await DeviceOrientationEvent.requestPermission().catch(() => {});
      }
      window.addEventListener('deviceorientation', this._onDeviceOrientation);
    } catch {
      // Ignore if unsupported
    }

    // 2. Start live camera passthrough
    let cameraOk = false;
    if (navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
      try {
        this.stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
          audio: false
        });
        if (this.videoEl) {
          this.videoEl.srcObject = this.stream;
          this.videoEl.style.display = 'block';
          await this.videoEl.play().catch(() => {});
        }
        cameraOk = true;
      } catch {
        cameraOk = false;
      }
    }

    if (!cameraOk && this.videoEl) {
      this.videoEl.style.display = 'none';
    }

    this.trackingMode = cameraOk ? 'Live Camera + Orientation' : 'AR HUD (Drag to Rotate)';
    if (this.statusBadge) this.statusBadge.textContent = this.trackingMode;

    const loop = () => {
      if (!this.isActive) return;
      this.rafId = requestAnimationFrame(loop);
      this._renderFrame();
    };
    loop();
  }

  stop() {
    this.isActive = false;
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    window.removeEventListener('deviceorientation', this._onDeviceOrientation);
    window.removeEventListener('resize', this._onResize);

    if (this.stream) {
      this.stream.getTracks().forEach((t) => t.stop());
      this.stream = null;
    }
    if (this.videoEl) {
      this.videoEl.srcObject = null;
    }
    if (this.overlay) {
      this.overlay.style.display = 'none';
    }
  }

  _handleDeviceOrientation(event) {
    if (event.alpha === null || event.alpha === undefined) return;
    this.lastRawAlpha = event.alpha;
    this.headingDeg = ((360 - event.alpha) + this.gyroOffsetDeg + 360) % 360;
    if (this.trackingMode !== 'Live Camera + Gyro') {
      this.trackingMode = this.stream ? 'Live Camera + Gyro' : 'Gyro Tracker';
      if (this.statusBadge) this.statusBadge.textContent = this.trackingMode;
    }
  }

  _handleResize() {
    if (!this.arCamera || !this.arRenderer) return;
    this.arCamera.aspect = window.innerWidth / window.innerHeight;
    this.arCamera.updateProjectionMatrix();
    this.arRenderer.setSize(window.innerWidth, window.innerHeight);
  }

  _renderFrame() {
    const nextPt = this._getNextWaypoint();
    const targetPt = this.targetPoi ? this.targetPoi.pos : nextPt;
    if (nextPt && targetPt) {
      const dx = nextPt.x - this.originPos.x;
      const dz = nextPt.z - this.originPos.z;
      const bearingDeg = (Math.atan2(dx, -dz) * 180) / Math.PI;
      let relDeg = ((bearingDeg - this.headingDeg + 540) % 360) - 180;

      // Rotate 3D AR arrow relative to camera forward (-Z)
      const relRad = (relDeg * Math.PI) / 180;
      this.arrowGroup.rotation.y = -relRad;
      this.arrowGroup.position.y = -0.38 + Math.sin(performance.now() * 0.005) * 0.025;

      const totalDist = Math.hypot(targetPt.x - this.originPos.x, targetPt.z - this.originPos.z);
      if (this.distLabel) {
        this.distLabel.textContent = `${totalDist.toFixed(1)}m to ${this.targetPoi?.title || 'Target'}`;
      }
      if (this.turnLabel) {
        if (totalDist < 1.0) {
          this.turnLabel.textContent = 'ARRIVED AT DESTINATION';
        } else if (Math.abs(relDeg) < 18) {
          this.turnLabel.textContent = 'WALK STRAIGHT AHEAD';
        } else if (relDeg > 0) {
          this.turnLabel.textContent = `TURN RIGHT ${Math.round(relDeg)}°`;
        } else {
          this.turnLabel.textContent = `TURN LEFT ${Math.round(Math.abs(relDeg))}°`;
        }
      }
    }

    if (this.haloMesh) {
      const s = 1 + Math.sin(performance.now() * 0.006) * 0.08;
      this.haloMesh.scale.set(s, s, 1);
    }

    this.arRenderer.render(this.arScene, this.arCamera);
  }
}
