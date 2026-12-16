/**
 * Live 3D Tape-Measure / Ruler Tool (`R` key)
 * Proves 1:1 metric accuracy directly inside the 3D Gaussian Splatting WebGL scene.
 * Follows AGENTS.md invariants: X-ray depthTest:false, renderOrder:9998, zero per-frame allocations.
 */

import * as THREE from 'three';

/**
 * Compute exact 3D, horizontal (XZ), and vertical (Y) distance metrics between two 3D points.
 */
export function computeMeasurementMetrics(p1, p2) {
  const dx = p2.x - p1.x;
  const dy = p2.y - p1.y;
  const dz = p2.z - p1.z;
  const totalMeters = Math.hypot(dx, dy, dz);
  const horizontalMeters = Math.hypot(dx, dz);
  const verticalMeters = Math.abs(dy);

  const fmt = (m) => (m < 1.0 ? `${(m * 100).toFixed(1)} cm` : `${m.toFixed(3)} m`);
  return {
    totalMeters,
    horizontalMeters,
    verticalMeters,
    dxMeters: Math.abs(dx),
    dyMeters: verticalMeters,
    dzMeters: Math.abs(dz),
    formattedTotal: fmt(totalMeters),
    formattedBreakdown: `W/XZ: ${fmt(horizontalMeters)} • H/Y: ${fmt(verticalMeters)}`
  };
}

export class MeasureTool {
  constructor(scene) {
    this.scene = scene;
    this.active = false;
    this.points = [];
    this._floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    this._threeRaycaster = new THREE.Raycaster();
    this._ndc = new THREE.Vector2();
    this._screenVec = new THREE.Vector2();
    this._screenDims = new THREE.Vector2();
    this._hits = [];
    this._hitPoint = new THREE.Vector3();
    this._tmpCenter = new THREE.Vector3();
    this._tmpToCenter = new THREE.Vector3();

    this.group = new THREE.Group();
    this.group.renderOrder = 9998;
    this.scene.add(this.group);

    const sphereGeo = new THREE.SphereGeometry(0.032, 16, 16);
    const matA = new THREE.MeshBasicMaterial({ color: 0x10b981, depthTest: false, transparent: true, opacity: 0.95 });
    const matB = new THREE.MeshBasicMaterial({ color: 0xf59e0b, depthTest: false, transparent: true, opacity: 0.95 });
    this.markerA = new THREE.Mesh(sphereGeo, matA);
    this.markerB = new THREE.Mesh(sphereGeo, matB);
    this.markerA.renderOrder = 9999;
    this.markerB.renderOrder = 9999;
    this.markerA.visible = false;
    this.markerB.visible = false;
    this.group.add(this.markerA, this.markerB);

    this._linePositions = new Float32Array(6);
    const lineGeo = new THREE.BufferGeometry();
    lineGeo.setAttribute('position', new THREE.BufferAttribute(this._linePositions, 3));
    const lineMat = new THREE.LineBasicMaterial({ color: 0x38bdf8, depthTest: false, transparent: true, opacity: 0.95 });
    this.line = new THREE.Line(lineGeo, lineMat);
    this.line.renderOrder = 9998;
    this.line.frustumCulled = false;
    this.line.visible = false;
    this.group.add(this.line);

    this.onChange = null;
  }

  setActive(next) {
    this.active = Boolean(next);
    if (this.onChange) this.onChange(this.getState());
  }

  toggle() {
    this.setActive(!this.active);
    return this.active;
  }

  clear() {
    this.points = [];
    this.markerA.visible = false;
    this.markerB.visible = false;
    this.line.visible = false;
    if (this.onChange) this.onChange(this.getState());
  }

  /**
   * Pick a 3D point on the loaded Gaussian splats (with floor plane Y=floorY fallback).
   */
  pickAtScreen(clientX, clientY, camera, splatViewer, floorY = 0) {
    const w = window.innerWidth || 1;
    const h = window.innerHeight || 1;
    let picked = null;

    this._ndc.set((clientX / w) * 2 - 1, -(clientY / h) * 2 + 1);
    this._threeRaycaster.setFromCamera(this._ndc, camera);

    const mesh = (splatViewer && splatViewer.splatMesh) || (splatViewer && splatViewer.viewer && splatViewer.viewer.splatMesh);
    const internalRaycaster = splatViewer && splatViewer.viewer && splatViewer.viewer.raycaster;
    if (mesh && internalRaycaster && typeof mesh.getSplatTree === 'function' && mesh.getSplatTree()) {
      this._screenVec.set(clientX, clientY);
      this._screenDims.set(w, h);
      internalRaycaster.setFromCameraAndScreenPosition(camera, this._screenVec, this._screenDims);
      this._hits.length = 0;
      internalRaycaster.intersectSplatMesh(mesh, this._hits);
      if (this._hits.length > 0) {
        this._hits.sort((a, b) => a.distance - b.distance);
        for (let i = 0; i < this._hits.length; i++) {
          if (this._hits[i].distance >= 0.15 && this._hits[i].distance <= 35.0) {
            picked = this._hits[i].origin.clone();
            break;
          }
        }
      }
    }

    // Fallback: closest splat center along the camera ray (within 5cm cylinder)
    if (!picked && mesh && typeof mesh.getSplatCount === 'function' && typeof mesh.getSplatCenter === 'function') {
      const count = mesh.getSplatCount();
      const step = Math.max(1, Math.floor(count / 60000));
      const ray = this._threeRaycaster.ray;
      let bestDist = Infinity;
      for (let i = 0; i < count; i += step) {
        mesh.getSplatCenter(i, this._tmpCenter, true);
        this._tmpToCenter.subVectors(this._tmpCenter, ray.origin);
        const along = this._tmpToCenter.dot(ray.direction);
        if (along < 0.2 || along > 25.0) continue;
        const perpSq = this._tmpToCenter.lengthSq() - along * along;
        if (perpSq <= 0.0025 && along < bestDist) {
          bestDist = along;
          picked = this._tmpCenter.clone();
        }
      }
    }

    if (!picked) {
      this._floorPlane.constant = -floorY;
      if (this._threeRaycaster.ray.intersectPlane(this._floorPlane, this._hitPoint)) {
        picked = this._hitPoint.clone();
      }
    }

    if (!picked) return null;

    if (this.points.length >= 2) {
      this.points = [picked];
    } else {
      this.points.push(picked);
    }
    this._syncGeometry();
    const state = this.getState();
    if (this.onChange) this.onChange(state);
    return state;
  }

  _syncGeometry() {
    if (this.points.length >= 1) {
      this.markerA.position.copy(this.points[0]);
      this.markerA.visible = true;
    } else {
      this.markerA.visible = false;
    }

    if (this.points.length >= 2) {
      const a = this.points[0];
      const b = this.points[1];
      this.markerB.position.copy(b);
      this.markerB.visible = true;

      this._linePositions[0] = a.x;
      this._linePositions[1] = a.y;
      this._linePositions[2] = a.z;
      this._linePositions[3] = b.x;
      this._linePositions[4] = b.y;
      this._linePositions[5] = b.z;
      this.line.geometry.attributes.position.needsUpdate = true;
      this.line.geometry.computeBoundingSphere();
      this.line.visible = true;
    } else {
      this.markerB.visible = false;
      this.line.visible = false;
    }
  }

  getState() {
    const metrics = this.points.length === 2 ? computeMeasurementMetrics(this.points[0], this.points[1]) : null;
    return {
      active: this.active,
      pointCount: this.points.length,
      metrics
    };
  }
}
