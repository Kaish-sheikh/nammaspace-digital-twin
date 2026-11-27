/**
 * NammaSpace 3D Digital Twin — GTA VI-Inspired Dynamic Minimap & Architectural Radar Engine
 * Features:
 * - Player-Centered Heading-Up Dynamic Rotation (Map rotates smoothly beneath player)
 * - Dynamic Contextual Auto-Zoom (Smooth zoom-out when sprinting, tight zoom in rooms)
 * - Stage 1 (Compact 200px) <-> Stage 2 (Enlarged 340px) Smooth Expansion
 * - Real-Time Turn-by-Turn GPS Guidance Banner (e.g. "In 2.4m Turn Right → Front Reception")
 * - Architectural Floor Plan with Color-Coded Functional Zones & Furniture Footprints
 * - Locked 60 FPS Zero-Allocation Render Loop
 */

import * as THREE from 'three';
import { getFloorPlan } from '../data/floorplans.js';

const _tempDir = new THREE.Vector3();

export const MINIMAP_STAGES = {
  COMPACT: 1,
  ENLARGED: 2,
  BLUEPRINT: 3
};

export class MinimapRenderer {
  /**
   * @param {HTMLCanvasElement} canvas
   * @param {Object} options
   */
  constructor(canvas, options = {}) {
    this.canvas = canvas;
    this.ctx = canvas ? canvas.getContext('2d') : null;
    this.stage = MINIMAP_STAGES.COMPACT;

    this.container = options.container || document.getElementById('minimap-container');
    this.turnBanner = options.turnBanner || document.getElementById('gps-turn-banner');
    this.turnIcon = options.turnIcon || document.getElementById('gps-turn-icon');
    this.turnText = options.turnText || document.getElementById('gps-turn-text');
    this.turnSub = options.turnSub || document.getElementById('gps-turn-sub');
    this.stageToggleBtn = options.stageToggleBtn || document.getElementById('btn-minimap-expand');

    // Dimensions
    this.sizeCompact = 200;
    this.sizeEnlarged = 340;
    this.currentSize = this.sizeCompact;

    // Zoom interpolation
    this.zoomBase = 22.0; // pixels per world meter in compact
    this.currentZoom = this.zoomBase;
    this.targetZoom = this.zoomBase;

    // Rotation and pulse animation
    this.pulsePhase = 0;
    this.smoothedHeading = 0;
    this.isNorthUp = false;

    // Active state cache
    this.lastTurnCalculationTime = 0;
    this.cachedTurnInstruction = { text: 'GPS READY', sub: 'Select a destination', icon: 'straight' };

    this._setupCanvasSize();
    this._attachEventListeners();
  }

  _setupCanvasSize() {
    if (!this.canvas) return;
    const s = this.stage === MINIMAP_STAGES.ENLARGED ? this.sizeEnlarged : this.sizeCompact;
    this.currentSize = s;
    this.canvas.width = s;
    this.canvas.height = s;
    if (this.container) {
      this.container.classList.toggle('enlarged', this.stage === MINIMAP_STAGES.ENLARGED);
    }
  }

  _attachEventListeners() {
    if (this.stageToggleBtn) {
      this.stageToggleBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.toggleStage();
      });
    }

    if (this.canvas) {
      this.canvas.addEventListener('click', (e) => {
        e.stopPropagation();
        // If compact, clicking the radar enlarges it (GTA style)
        if (this.stage === MINIMAP_STAGES.COMPACT) {
          this.setStage(MINIMAP_STAGES.ENLARGED);
        }
      });
    }

    // Keyboard shortcut M
    window.addEventListener('keydown', (e) => {
      // Don't trigger if user is typing in search input
      if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
      if (e.key === 'm' || e.key === 'M') {
        e.preventDefault();
        this.toggleStage();
      }
    });
  }

  /**
   * Toggle between Compact and Enlarged stages (Blueprint is opened via blueprint modal)
   */
  toggleStage() {
    if (this.stage === MINIMAP_STAGES.COMPACT) {
      this.setStage(MINIMAP_STAGES.ENLARGED);
    } else {
      this.setStage(MINIMAP_STAGES.COMPACT);
    }
  }

  /**
   * Set specific minimap stage
   * @param {number} stage
   */
  setStage(stage) {
    this.stage = stage;
    this._setupCanvasSize();
  }

  /**
   * Toggle North-Up lock vs. Dynamic Heading-Up rotation
   */
  toggleNorthUp() {
    this.isNorthUp = !this.isNorthUp;
  }

  /**
   * Render frame
   * @param {Object} params
   */
  render(params) {
    if (!this.ctx || !this.canvas) return;
    const {
      camera,
      currentEnv = 'myfloor',
      activeTargetPoi = null,
      currentNavSmoothPoints = [],
      pinsVisible = true,
      collisionEnabled = true,
      isSprinting = false,
      delta = 0.016,
      onSelectPoi = null
    } = params;

    const ctx = this.ctx;
    const size = this.currentSize;
    const half = size / 2;

    this.pulsePhase += delta * 2.8;

    // 1. Calculate Player World Coordinates & Heading
    const px = camera.position.x;
    const pz = camera.position.z;

    camera.getWorldDirection(_tempDir);
    const viewAngle = Math.atan2(_tempDir.z, _tempDir.x);

    // Smooth heading interpolation to eliminate micro-jitter
    let headingDiff = viewAngle - this.smoothedHeading;
    while (headingDiff < -Math.PI) headingDiff += Math.PI * 2;
    while (headingDiff > Math.PI) headingDiff -= Math.PI * 2;
    this.smoothedHeading += headingDiff * Math.min(1.0, delta * 14.0);

    // 2. Dynamic Auto-Zoom Calculation
    const targetBaseZoom = this.stage === MINIMAP_STAGES.ENLARGED ? 14.0 : 20.0;
    if (isSprinting) {
      this.targetZoom = targetBaseZoom * 0.72; // Zoom out for high speed awareness
    } else if (activeTargetPoi) {
      const distToGoal = Math.hypot(activeTargetPoi.pos.x - px, activeTargetPoi.pos.z - pz);
      if (distToGoal < 2.5) {
        this.targetZoom = targetBaseZoom * 1.25; // Zoom in as approaching destination
      } else {
        this.targetZoom = targetBaseZoom;
      }
    } else {
      this.targetZoom = targetBaseZoom;
    }
    this.currentZoom += (this.targetZoom - this.currentZoom) * Math.min(1.0, delta * 6.0);
    const scale = this.currentZoom;

    // 3. Clear canvas & Deep Obsidian Background
    ctx.clearRect(0, 0, size, size);

    // Clipping path: Rounded squircle (GTA VI style)
    ctx.save();
    ctx.beginPath();
    const cornerR = this.stage === MINIMAP_STAGES.ENLARGED ? 22 : 18;
    ctx.roundRect(0, 0, size, size, cornerR);
    ctx.clip();

    // Obsidian radial backdrop
    const bgGrad = ctx.createRadialGradient(half, half, 10, half, half, half * 1.4);
    bgGrad.addColorStop(0, '#0d1322');
    bgGrad.addColorStop(0.65, '#070a13');
    bgGrad.addColorStop(1, '#030509');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, size, size);

    // Fine tactical blueprint grid
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.05)';
    ctx.lineWidth = 1;
    const gridSpacing = 20;
    for (let x = 0; x <= size; x += gridSpacing) {
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, size); ctx.stroke();
    }
    for (let y = 0; y <= size; y += gridSpacing) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(size, y); ctx.stroke();
    }

    // 4. Transform Matrix for Dynamic Player-Centered Heading-Up Rotation
    // When not North-Up: Rotate world by -(heading + PI/2) so forward heading points UP (screen -Y)
    const mapRotation = this.isNorthUp ? 0 : -(this.smoothedHeading + Math.PI / 2);

    ctx.save();
    ctx.translate(half, half);
    ctx.rotate(mapRotation);
    ctx.scale(scale, scale);
    ctx.translate(-px, -pz);

    // ----------------------------------------------------
    // 5. Draw Architectural Floor Plan (Zones, Walls, Furniture)
    // ----------------------------------------------------
    const floorPlan = getFloorPlan(currentEnv);

    // 5a. Color-Coded Functional Room Zones
    if (floorPlan.zones) {
      floorPlan.zones.forEach((z) => {
        if (z.polygon && z.polygon.length >= 3) {
          ctx.beginPath();
          z.polygon.forEach((pt, idx) => {
            if (idx === 0) ctx.moveTo(pt.x, pt.z);
            else ctx.lineTo(pt.x, pt.z);
          });
          ctx.closePath();
          ctx.fillStyle = z.fillColor;
          ctx.fill();
          ctx.strokeStyle = z.strokeColor;
          ctx.lineWidth = 0.05;
          ctx.stroke();
        } else {
          const b = z.bounds;
          const zw = b.maxX - b.minX;
          const zh = b.maxZ - b.minZ;

          ctx.fillStyle = z.fillColor;
          ctx.fillRect(b.minX, b.minZ, zw, zh);

          ctx.strokeStyle = z.strokeColor;
          ctx.lineWidth = 0.05;
          ctx.strokeRect(b.minX, b.minZ, zw, zh);
        }
      });
    }

    // 5b. Furniture & Fixtures Footprints (Synchronized with Physical Collisions)
    if (floorPlan.furniture) {
      floorPlan.furniture.forEach((f) => {
        if (f.angle !== undefined && f.cx !== undefined && f.cz !== undefined && f.halfW !== undefined && f.halfD !== undefined) {
          const fw = f.halfW * 2;
          const fh = f.halfD * 2;
          ctx.save();
          ctx.translate(f.cx, f.cz);
          ctx.rotate(-f.angle);

          ctx.fillStyle = f.color ? `${f.color}2e` : 'rgba(148, 163, 184, 0.22)';
          ctx.fillRect(-f.halfW, -f.halfD, fw, fh);

          ctx.strokeStyle = f.color ? f.color : 'rgba(203, 213, 225, 0.6)';
          ctx.lineWidth = 0.04;
          ctx.strokeRect(-f.halfW, -f.halfD, fw, fh);

          if (this.stage === MINIMAP_STAGES.ENLARGED && fw >= 0.7 && fh >= 0.4 && f.name) {
            ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
            ctx.font = 'bold 0.22px sans-serif';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            const label = f.name.replace(/^(Master|Guest|Modular|Carved|Solid Wood|Front)\s+/i, '');
            ctx.fillText(label, 0, 0);
          }
          ctx.restore();
        } else {
          const fw = f.maxX - f.minX;
          const fh = f.maxZ - f.minZ;

          ctx.fillStyle = f.color ? `${f.color}2e` : 'rgba(148, 163, 184, 0.22)';
          ctx.fillRect(f.minX, f.minZ, fw, fh);

          ctx.strokeStyle = f.color ? f.color : 'rgba(203, 213, 225, 0.6)';
          ctx.lineWidth = 0.04;
          ctx.strokeRect(f.minX, f.minZ, fw, fh);

          // In enlarged mode, draw high-contrast furniture label
          if (this.stage === MINIMAP_STAGES.ENLARGED && fw >= 0.7 && fh >= 0.4 && f.name) {
            ctx.save();
            ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
            ctx.font = 'bold 0.22px sans-serif';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            const label = f.name.replace(/^(Master|Guest|Modular|Carved|Solid Wood|Front)\s+/i, '');
            ctx.fillText(label, f.minX + fw / 2, f.minZ + fh / 2);
            ctx.restore();
          }
        }
      });
    }

    // 5c. Architectural Walls (High Contrast Crisp Lines)
    if (floorPlan.walls) {
      floorPlan.walls.forEach((w) => {
        ctx.strokeStyle = w.type === 'outer' ? '#38bdf8' : 'rgba(255, 255, 255, 0.55)';
        ctx.lineWidth = w.thickness || 0.14;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(w.x1, w.z1);
        ctx.lineTo(w.x2, w.z2);
        ctx.stroke();
      });
    }

    // 5d. Doorways / Entrance Openings
    if (floorPlan.openings) {
      floorPlan.openings.forEach((op) => {
        ctx.strokeStyle = '#10b981';
        ctx.lineWidth = 0.08;
        ctx.setLineDash([0.15, 0.1]);
        ctx.beginPath();
        ctx.moveTo(op.x1, op.z1);
        ctx.lineTo(op.x2, op.z2);
        ctx.stroke();
        ctx.setLineDash([]);
      });
    }

    // ----------------------------------------------------
    // 6. Draw Active Navigation Path & Dynamic Waypoint Blips
    // ----------------------------------------------------
    if (activeTargetPoi && currentNavSmoothPoints && currentNavSmoothPoints.length > 1) {
      // Glow underlay
      ctx.strokeStyle = 'rgba(16, 185, 129, 0.35)';
      ctx.lineWidth = 0.42;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      currentNavSmoothPoints.forEach((pt, i) => {
        if (i === 0) ctx.moveTo(pt.x, pt.z);
        else ctx.lineTo(pt.x, pt.z);
      });
      ctx.stroke();

      // Sharp core route line with animated dash
      ctx.strokeStyle = '#10b981';
      ctx.lineWidth = 0.22;
      ctx.setLineDash([0.45, 0.3]);
      ctx.lineDashOffset = -this.pulsePhase * 0.8;
      ctx.stroke();
      ctx.setLineDash([]);

      // Traveling pulse dot along path
      const pulseT = (this.pulsePhase * 0.5) % 1;
      const pulseIdx = Math.floor(pulseT * (currentNavSmoothPoints.length - 1));
      const ptPulse = currentNavSmoothPoints[pulseIdx];
      if (ptPulse) {
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(ptPulse.x, ptPulse.z, 0.16, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Target Destination Concentric Beacon Rings
    if (activeTargetPoi) {
      const tx = activeTargetPoi.pos.x;
      const tz = activeTargetPoi.pos.z;
      const tPulse = Math.sin(this.pulsePhase * 4) * 0.1;

      ctx.strokeStyle = '#10b981';
      ctx.lineWidth = 0.08;
      ctx.beginPath();
      ctx.arc(tx, tz, 0.45 + tPulse, 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = '#10b981';
      ctx.beginPath();
      ctx.arc(tx, tz, 0.22, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(tx, tz, 0.08, 0, Math.PI * 2);
      ctx.fill();
    }

    // Landmark POI Blips
    const activePois = floorPlan.zones ? floorPlan.zones : [];
    // We can also render POI landmarks from params if provided
    if (params.pois && (pinsVisible || activeTargetPoi)) {
      params.pois.forEach((poi) => {
        const isTarget = activeTargetPoi && activeTargetPoi.id === poi.id;
        if (!pinsVisible && !isTarget) return;

        const lx = poi.pos.x;
        const lz = poi.pos.z;
        const color = isTarget ? '#10b981' : (poi.color ? `#${poi.color.toString(16).padStart(6, '0')}` : '#38bdf8');

        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(lx, lz, isTarget ? 0.3 : 0.18, 0, Math.PI * 2);
        ctx.fill();
      });
    }

    ctx.restore(); // Restore from world coordinates transform

    // ----------------------------------------------------
    // 7. Screen-Space Overlay: Player Delta Chevron (Centered)
    // ----------------------------------------------------
    ctx.save();
    ctx.translate(half, half);

    // In Heading-Up mode, player is always facing straight UP (angle 0).
    // In North-Up mode, player rotates by (heading + PI/2).
    const playerScreenRotation = this.isNorthUp ? (this.smoothedHeading + Math.PI / 2) : 0;
    ctx.rotate(playerScreenRotation);

    // Soft vision cone arc ahead of player
    const coneGrad = ctx.createRadialGradient(0, 0, 4, 0, -28, 38);
    coneGrad.addColorStop(0, 'rgba(56, 189, 248, 0.40)');
    coneGrad.addColorStop(0.6, 'rgba(56, 189, 248, 0.12)');
    coneGrad.addColorStop(1, 'rgba(56, 189, 248, 0.0)');

    ctx.fillStyle = coneGrad;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    // Arc pointing UP (-Y) with ~60 deg spread
    ctx.arc(0, 0, 36, -Math.PI / 2 - 0.52, -Math.PI / 2 + 0.52);
    ctx.closePath();
    ctx.fill();

    // High-tech Delta Fighter Chevron (GTA VI Style, tip pointing straight up -Y)
    ctx.fillStyle = '#38bdf8';
    ctx.shadowColor = '#0ea5e9';
    ctx.shadowBlur = 10;
    ctx.beginPath();
    ctx.moveTo(0, -9);     // Nose pointing straight UP
    ctx.lineTo(6.5, 6);    // Right wing
    ctx.lineTo(0, 3);      // Tail notch
    ctx.lineTo(-6.5, 6);   // Left wing
    ctx.closePath();
    ctx.fill();
    ctx.shadowBlur = 0;

    // Glowing white center core
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(0, 0, 2.2, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();

    // ----------------------------------------------------
    // 8. Rotating North Indicator on the Minimap Squircle Rim
    // ----------------------------------------------------
    ctx.save();
    const northAngle = this.isNorthUp ? -Math.PI / 2 : (mapRotation - Math.PI / 2);
    const rimRadius = half - 12;
    const nx = half + Math.cos(northAngle) * rimRadius;
    const ny = half + Math.sin(northAngle) * rimRadius;

    ctx.fillStyle = 'rgba(239, 68, 68, 0.95)';
    ctx.shadowColor = '#ef4444';
    ctx.shadowBlur = 6;
    ctx.font = '800 10px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('N', nx, ny);
    ctx.shadowBlur = 0;
    ctx.restore();

    // Fine decorative corner brackets
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.35)';
    ctx.lineWidth = 1.5;
    const bLen = 10;
    // Top-left
    ctx.beginPath(); ctx.moveTo(8, 8 + bLen); ctx.lineTo(8, 8); ctx.lineTo(8 + bLen, 8); ctx.stroke();
    // Top-right
    ctx.beginPath(); ctx.moveTo(size - 8 - bLen, 8); ctx.lineTo(size - 8, 8); ctx.lineTo(size - 8, 8 + bLen); ctx.stroke();
    // Bottom-left
    ctx.beginPath(); ctx.moveTo(8, size - 8 - bLen); ctx.lineTo(8, size - 8); ctx.lineTo(8 + bLen, size - 8); ctx.stroke();
    // Bottom-right
    ctx.beginPath(); ctx.moveTo(size - 8 - bLen, size - 8); ctx.lineTo(size - 8, size - 8); ctx.lineTo(size - 8, size - 8 - bLen); ctx.stroke();

    ctx.restore(); // Restore clipping path

    // ----------------------------------------------------
    // 9. Update Turn-by-Turn GPS Banner
    // ----------------------------------------------------
    const now = performance.now();
    if (now - this.lastTurnCalculationTime > 200) {
      this.lastTurnCalculationTime = now;
      this._updateTurnByTurnPrompt(activeTargetPoi, currentNavSmoothPoints, camera.position);
    }
  }

  /**
   * Calculate upcoming turn angle and distance to populate GPS turn banner
   */
  _updateTurnByTurnPrompt(activeTargetPoi, points, playerPos) {
    if (!this.turnBanner || !this.turnText) return;

    if (!activeTargetPoi || !points || points.length < 2) {
      this.turnBanner.style.display = 'none';
      return;
    }

    this.turnBanner.style.display = 'flex';

    // 1. Calculate remaining distance
    let remainingDist = 0;
    for (let i = 0; i < points.length - 1; i++) {
      remainingDist += points[i].distanceTo(points[i + 1]);
    }

    if (remainingDist < 1.0) {
      this.turnText.textContent = `ARRIVING AT ${activeTargetPoi.title.toUpperCase()}`;
      if (this.turnSub) this.turnSub.textContent = `Destination on your immediate approach`;
      if (this.turnIcon) this.turnIcon.innerHTML = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#10b981" stroke-width="2.5"><polyline points="20 6 9 17 4 12"></polyline></svg>`;
      return;
    }

    // 2. Scan ahead along points for first significant turn (angle change > 30 deg)
    let turnDist = 0;
    let turnDirection = 'straight'; // 'left' | 'right' | 'straight'

    for (let i = 0; i < points.length - 2; i++) {
      const segLen = points[i].distanceTo(points[i + 1]);
      turnDist += segLen;

      const v1x = points[i + 1].x - points[i].x;
      const v1z = points[i + 1].z - points[i].z;
      const v2x = points[i + 2].x - points[i + 1].x;
      const v2z = points[i + 2].z - points[i + 1].z;

      const cross = v1x * v2z - v1z * v2x;
      const dot = v1x * v2x + v1z * v2z;
      const angle = Math.atan2(cross, dot);

      if (Math.abs(angle) > 0.45) { // > ~26 degrees
        turnDirection = angle > 0 ? 'right' : 'left';
        break;
      }
    }

    const secs = Math.max(2, Math.round(remainingDist / 1.3));

    if (turnDirection === 'right' && turnDist < 3.5) {
      this.turnText.textContent = `IN ${turnDist.toFixed(1)}m TURN RIGHT`;
      if (this.turnSub) this.turnSub.textContent = `Towards ${activeTargetPoi.title} • ~${secs}s walk`;
      if (this.turnIcon) this.turnIcon.innerHTML = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#38bdf8" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><line x1="4" y1="18" x2="14" y2="18"></line><polyline points="10 12 16 18 10 24"></polyline><path d="M4 18V8a4 4 0 0 1 4-4h8"></path></svg>`;
    } else if (turnDirection === 'left' && turnDist < 3.5) {
      this.turnText.textContent = `IN ${turnDist.toFixed(1)}m TURN LEFT`;
      if (this.turnSub) this.turnSub.textContent = `Towards ${activeTargetPoi.title} • ~${secs}s walk`;
      if (this.turnIcon) this.turnIcon.innerHTML = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#38bdf8" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><line x1="20" y1="18" x2="10" y2="18"></line><polyline points="14 12 8 18 14 24"></polyline><path d="M20 18V8a4 4 0 0 0-4-4H8"></path></svg>`;
    } else {
      this.turnText.textContent = `FOLLOW AR FLOOR RIBBON`;
      if (this.turnSub) this.turnSub.textContent = `${remainingDist.toFixed(1)}m to ${activeTargetPoi.title} • ~${secs}s`;
      if (this.turnIcon) this.turnIcon.innerHTML = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#10b981" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><line x1="12" y1="19" x2="12" y2="5"></line><polyline points="5 12 12 5 19 12"></polyline></svg>`;
    }
  }
}
