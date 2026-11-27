/**
 * NammaSpace 3D Digital Twin — Full-Screen 2D Architectural Blueprint Modal Controller
 * Stage 3 in the GTA VI / Dual-Mode Map Architecture:
 * - Smooth Drag-to-Pan and Mouse Wheel / Touch Zoom
 * - Architectural Color-Coded Functional Zones, Structural Walls, Furniture Outlines
 * - Real-Time Player Position & Heading Overlay
 * - Interactive Selection Popover Card with "Navigate" and "Instant Teleport"
 * - Keyboard Shortcuts: [M] toggles, [Esc] closes
 */

import * as THREE from 'three';
import { getFloorPlan } from '../data/floorplans.js';

const _tempDir = new THREE.Vector3();

export class BlueprintModal {
  /**
   * @param {Object} options
   */
  constructor(options = {}) {
    this.modal = options.modal || document.getElementById('blueprint-modal');
    this.canvas = options.canvas || document.getElementById('blueprint-canvas');
    this.ctx = this.canvas ? this.canvas.getContext('2d') : null;

    this.closeBtn = options.closeBtn || document.getElementById('btn-close-blueprint');
    this.zoomInBtn = options.zoomInBtn || document.getElementById('btn-bp-zoom-in');
    this.zoomOutBtn = options.zoomOutBtn || document.getElementById('btn-bp-zoom-out');
    this.resetBtn = options.resetBtn || document.getElementById('btn-bp-reset');
    this.popoverCard = options.popoverCard || document.getElementById('bp-action-popover');

    this.isOpen = false;
    this.currentEnv = options.currentEnv || 'myfloor';

    // Pan & Zoom state
    this.scale = 45.0; // Base pixels per world meter
    this.baseScale = 45.0;
    this.panX = 0;
    this.panY = 0;
    this.isDragging = false;
    this.dragStartX = 0;
    this.dragStartY = 0;

    // Hovered and selected items
    this.hoveredItem = null;
    this.selectedItem = null;

    // Callbacks provided by main.js
    this.onNavigate = options.onNavigate || null;
    this.onTeleport = options.onTeleport || null;
    this.getPlayerState = options.getPlayerState || null;

    this._initEvents();
  }

  _initEvents() {
    if (this.closeBtn) {
      this.closeBtn.addEventListener('click', () => this.close());
    }

    if (this.zoomInBtn) {
      this.zoomInBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.zoom(1.25);
      });
    }

    if (this.zoomOutBtn) {
      this.zoomOutBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.zoom(0.8);
      });
    }

    if (this.resetBtn) {
      this.resetBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.resetView();
      });
    }

    if (this.canvas) {
      // Pan with mouse drag
      this.canvas.addEventListener('mousedown', (e) => {
        this.isDragging = true;
        this.dragStartX = e.clientX - this.panX;
        this.dragStartY = e.clientY - this.panY;
      });

      window.addEventListener('mousemove', (e) => {
        if (!this.isOpen) return;
        if (this.isDragging) {
          this.panX = e.clientX - this.dragStartX;
          this.panY = e.clientY - this.dragStartY;
          this.draw();
        } else {
          this._handleHover(e);
        }
      });

      window.addEventListener('mouseup', () => {
        if (this.isDragging) {
          this.isDragging = false;
        }
      });

      // Zoom with mouse wheel
      this.canvas.addEventListener('wheel', (e) => {
        e.preventDefault();
        const factor = e.deltaY < 0 ? 1.15 : 0.88;
        this.zoom(factor, e.clientX, e.clientY);
      }, { passive: false });

      // Click to select room / POI
      this.canvas.addEventListener('click', (e) => {
        this._handleClick(e);
      });
    }

    // Window resize
    window.addEventListener('resize', () => {
      if (this.isOpen) this._resizeCanvas();
    });

    // Close on Escape or M
    window.addEventListener('keydown', (e) => {
      if (!this.isOpen) return;
      if (e.key === 'Escape' || e.key === 'Esc') {
        e.preventDefault();
        this.close();
      }
    });
  }

  _resizeCanvas() {
    if (!this.canvas) return;
    this.canvas.width = window.innerWidth;
    this.canvas.height = Math.max(400, window.innerHeight - 64);
    this.draw();
  }

  /**
   * Open the full-screen blueprint modal
   * @param {string} [envKey]
   */
  open(envKey) {
    if (envKey) this.currentEnv = envKey;
    else if (!this.currentEnv) this.currentEnv = 'myfloor';
    this.isOpen = true;
    if (this.modal) this.modal.style.display = 'flex';

    this._resizeCanvas();
    this.resetView();

    // Release pointer lock if active so cursor is free
    if (document.pointerLockElement) {
      document.exitPointerLock();
    }
  }

  /**
   * Close the full-screen blueprint modal
   */
  close() {
    this.isOpen = false;
    if (this.modal) this.modal.style.display = 'none';
    if (this.popoverCard) this.popoverCard.style.display = 'none';
  }

  resetView() {
    if (!this.canvas) return;
    const floorPlan = getFloorPlan(this.currentEnv);
    const bounds = floorPlan.bounds || { minX: -4, maxX: 4, minZ: -3, maxZ: 3 };
    const planWidth = Math.max(1, bounds.maxX - bounds.minX);
    const planHeight = Math.max(1, bounds.maxZ - bounds.minZ);
    const centerX = (bounds.minX + bounds.maxX) / 2;
    const centerZ = (bounds.minZ + bounds.maxZ) / 2;

    const availW = (this.canvas.width || window.innerWidth) * 0.65;
    const availH = (this.canvas.height || window.innerHeight) * 0.65;
    this.scale = Math.max(30, Math.min(availW / planWidth, availH / planHeight, 80));
    this.baseScale = this.scale;

    this.panX = (this.canvas.width || window.innerWidth) / 2 - centerX * this.scale;
    this.panY = (this.canvas.height || window.innerHeight) / 2 - centerZ * this.scale;
    this.selectedItem = null;
    if (this.popoverCard) this.popoverCard.style.display = 'none';
    this.draw();
  }

  zoom(factor, pivotX, pivotY) {
    if (!this.canvas) return;
    const px = pivotX !== undefined ? pivotX : this.canvas.width / 2;
    const py = pivotY !== undefined ? pivotY : this.canvas.height / 2;

    const oldScale = this.scale;
    this.scale = Math.max(15.0, Math.min(120.0, this.scale * factor));

    // Zoom centered around cursor/pivot
    const scaleRatio = this.scale / oldScale;
    this.panX = px - (px - this.panX) * scaleRatio;
    this.panY = py - (py - this.panY) * scaleRatio;
    this.draw();
  }

  /**
   * Convert World (x, z) to Canvas coordinates
   */
  worldToCanvas(wx, wz) {
    return {
      x: this.panX + wx * this.scale,
      y: this.panY + wz * this.scale
    };
  }

  /**
   * Convert Canvas coordinates to World (x, z)
   */
  canvasToWorld(cx, cy) {
    return {
      x: (cx - this.panX) / this.scale,
      z: (cy - this.panY) / this.scale
    };
  }

  _handleHover(e) {
    if (!this.canvas) return;
    const rect = this.canvas.getBoundingClientRect();
    const cx = e.clientX - rect.left;
    const cy = e.clientY - rect.top;
    const world = this.canvasToWorld(cx, cy);

    const floorPlan = getFloorPlan(this.currentEnv);
    let hit = null;

    // Check zones
    if (floorPlan.zones) {
      for (const z of floorPlan.zones) {
        if (z.obb) {
          const c = Math.cos(z.obb.angle);
          const s = Math.sin(z.obb.angle);
          const dx = world.x - z.obb.cx;
          const dz = world.z - z.obb.cz;
          const lu = dx * c - dz * s;
          const lv = dx * s + dz * c;
          if (Math.abs(lu) <= z.obb.halfW && Math.abs(lv) <= z.obb.halfD) {
            hit = { type: 'zone', item: z };
            break;
          }
        } else {
          const b = z.bounds;
          if (world.x >= b.minX && world.x <= b.maxX && world.z >= b.minZ && world.z <= b.maxZ) {
            hit = { type: 'zone', item: z };
            break;
          }
        }
      }
    }

    if (this.hoveredItem !== hit) {
      this.hoveredItem = hit;
      this.canvas.style.cursor = hit ? 'pointer' : 'default';
      this.draw();
    }
  }

  _handleClick(e) {
    if (!this.canvas) return;
    const rect = this.canvas.getBoundingClientRect();
    const cx = e.clientX - rect.left;
    const cy = e.clientY - rect.top;
    const world = this.canvasToWorld(cx, cy);

    const floorPlan = getFloorPlan(this.currentEnv);
    let hit = null;

    // 1. Check POI landmarks
    const playerState = this.getPlayerState ? this.getPlayerState() : null;
    if (playerState?.pois) {
      for (const poi of playerState.pois) {
        const d = Math.hypot(world.x - poi.pos.x, world.z - poi.pos.z);
        if (d < 0.8) {
          hit = { type: 'poi', item: poi, x: poi.pos.x, z: poi.pos.z };
          break;
        }
      }
    }

    // 2. Check room zones
    if (!hit && floorPlan.zones) {
      for (const z of floorPlan.zones) {
        if (z.obb) {
          const c = Math.cos(z.obb.angle);
          const s = Math.sin(z.obb.angle);
          const dx = world.x - z.obb.cx;
          const dz = world.z - z.obb.cz;
          const lu = dx * c - dz * s;
          const lv = dx * s + dz * c;
          if (Math.abs(lu) <= z.obb.halfW && Math.abs(lv) <= z.obb.halfD) {
            hit = { type: 'zone', item: z, x: z.obb.cx, z: z.obb.cz };
            break;
          }
        } else {
          const b = z.bounds;
          if (world.x >= b.minX && world.x <= b.maxX && world.z >= b.minZ && world.z <= b.maxZ) {
            const centerPos = { x: (b.minX + b.maxX) / 2, z: (b.minZ + b.maxZ) / 2 };
            hit = {
              type: 'zone',
              item: z,
              x: centerPos.x,
              z: centerPos.z
            };
            break;
          }
        }
      }
    }

    if (hit) {
      this.selectedItem = hit;
      this._showActionPopover(hit, cx, cy);
      this.draw();
    } else {
      this.selectedItem = null;
      if (this.popoverCard) this.popoverCard.style.display = 'none';
      this.draw();
    }
  }

  _showActionPopover(hit, screenX, screenY) {
    if (!this.popoverCard) return;

    const playerState = this.getPlayerState ? this.getPlayerState() : null;
    const px = playerState?.camera?.position?.x || 0;
    const pz = playerState?.camera?.position?.z || 0;
    const dist = Math.hypot(hit.x - px, hit.z - pz);

    const titleEl = document.getElementById('bp-popover-title');
    const badgeEl = document.getElementById('bp-popover-badge');
    const descEl = document.getElementById('bp-popover-desc');
    const distEl = document.getElementById('bp-popover-dist');
    const navBtn = document.getElementById('bp-btn-navigate');
    const teleBtn = document.getElementById('bp-btn-teleport');

    if (titleEl) titleEl.textContent = hit.item.title || hit.item.name;
    if (badgeEl) badgeEl.textContent = hit.item.badge || 'ZONE';
    if (descEl) descEl.textContent = hit.item.desc || 'Architectural digital twin zone.';
    if (distEl) distEl.textContent = `${dist.toFixed(1)}m away • ~${Math.max(2, Math.round(dist / 1.3))}s walk`;

    // Configure Action Buttons
    if (navBtn) {
      navBtn.onclick = (e) => {
        e.stopPropagation();
        this.close();
        if (this.onNavigate) this.onNavigate(hit.item);
      };
    }

    if (teleBtn) {
      teleBtn.onclick = (e) => {
        e.stopPropagation();
        this.close();
        if (this.onTeleport) this.onTeleport(hit.x, hit.z);
      };
    }

    // Position popover card neatly on screen
    const pad = 20;
    const cardW = 320;
    const cardH = 200;
    let posX = Math.min(window.innerWidth - cardW - pad, Math.max(pad, screenX + 15));
    let posY = Math.min(window.innerHeight - cardH - pad, Math.max(pad, screenY - cardH / 2));

    this.popoverCard.style.left = `${posX}px`;
    this.popoverCard.style.top = `${posY}px`;
    this.popoverCard.style.display = 'block';
  }

  /**
   * Main Blueprint Canvas Draw Pass
   */
  draw() {
    if (!this.ctx || !this.canvas) return;
    const ctx = this.ctx;
    const w = this.canvas.width;
    const h = this.canvas.height;

    // 1. Blueprint Deep Obsidian Canvas
    ctx.fillStyle = '#060912';
    ctx.fillRect(0, 0, w, h);

    // Fine Blueprint Grid
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.06)';
    ctx.lineWidth = 1;
    const gridSpacing = 40;
    const offsetX = this.panX % gridSpacing;
    const offsetY = this.panY % gridSpacing;

    for (let x = offsetX; x <= w; x += gridSpacing) {
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke();
    }
    for (let y = offsetY; y <= h; y += gridSpacing) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke();
    }

    const floorPlan = getFloorPlan(this.currentEnv);

    // 2. Functional Room Zones
    if (floorPlan.zones) {
      floorPlan.zones.forEach((z) => {
        const isHovered = this.hoveredItem?.item?.id === z.id;
        const isSelected = this.selectedItem?.item?.id === z.id;

        if (z.polygon && z.polygon.length >= 3) {
          ctx.beginPath();
          z.polygon.forEach((pt, idx) => {
            const cp = this.worldToCanvas(pt.x, pt.z);
            if (idx === 0) ctx.moveTo(cp.x, cp.y);
            else ctx.lineTo(cp.x, cp.y);
          });
          ctx.closePath();

          ctx.fillStyle = isSelected ? 'rgba(56, 189, 248, 0.28)' : (isHovered ? 'rgba(56, 189, 248, 0.22)' : z.fillColor);
          ctx.fill();

          ctx.strokeStyle = isSelected ? '#38bdf8' : (isHovered ? 'rgba(56, 189, 248, 0.85)' : z.strokeColor);
          ctx.lineWidth = isSelected ? 2.5 : 1.2;
          ctx.stroke();

          const labelPt = z.labelPos || (z.obb ? { x: z.obb.cx, z: z.obb.cz } : { x: (z.bounds.minX + z.bounds.maxX) / 2, z: (z.bounds.minZ + z.bounds.maxZ) / 2 });
          const labelAnchor = this.worldToCanvas(labelPt.x, labelPt.z);
          ctx.fillStyle = isSelected ? '#ffffff' : (z.color || '#38bdf8');
          ctx.font = '700 10px "Inter", sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(z.name.toUpperCase(), labelAnchor.x, labelAnchor.y - 6);

          ctx.fillStyle = 'rgba(255, 255, 255, 0.45)';
          ctx.font = '600 8px "JetBrains Mono", monospace';
          ctx.fillText(`[${z.badge}]`, labelAnchor.x, labelAnchor.y + 8);
        } else {
          const p1 = this.worldToCanvas(z.bounds.minX, z.bounds.minZ);
          const p2 = this.worldToCanvas(z.bounds.maxX, z.bounds.maxZ);
          const zw = p2.x - p1.x;
          const zh = p2.y - p1.y;

          ctx.fillStyle = isSelected ? 'rgba(56, 189, 248, 0.28)' : (isHovered ? 'rgba(56, 189, 248, 0.22)' : z.fillColor);
          ctx.fillRect(p1.x, p1.y, zw, zh);

          ctx.strokeStyle = isSelected ? '#38bdf8' : (isHovered ? 'rgba(56, 189, 248, 0.85)' : z.strokeColor);
          ctx.lineWidth = isSelected ? 2.5 : 1.2;
          ctx.strokeRect(p1.x, p1.y, zw, zh);

          // Room Name and Badge Label (pinned cleanly to top header of zone)
          ctx.fillStyle = isSelected ? '#ffffff' : (z.color || '#38bdf8');
          ctx.font = '700 11px "Inter", sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'top';
          ctx.fillText(z.name.toUpperCase(), p1.x + zw / 2, p1.y + 8);

          ctx.fillStyle = 'rgba(255, 255, 255, 0.45)';
          ctx.font = '600 9px "JetBrains Mono", monospace';
          ctx.fillText(`[${z.badge}]`, p1.x + zw / 2, p1.y + 22);
        }
      });
    }

    // 3. Furniture Footprints
    if (floorPlan.furniture) {
      floorPlan.furniture.forEach((f) => {
        if (f.angle !== undefined && f.cx !== undefined && f.cz !== undefined && f.halfW !== undefined && f.halfD !== undefined) {
          const cp = this.worldToCanvas(f.cx, f.cz);
          const fw = f.halfW * 2 * this.scale;
          const fh = f.halfD * 2 * this.scale;

          ctx.save();
          ctx.translate(cp.x, cp.y);
          ctx.rotate(-f.angle);

          ctx.fillStyle = 'rgba(148, 163, 184, 0.25)';
          ctx.fillRect(-fw / 2, -fh / 2, fw, fh);

          ctx.strokeStyle = f.color ? f.color : 'rgba(203, 213, 225, 0.7)';
          ctx.lineWidth = 1;
          ctx.strokeRect(-fw / 2, -fh / 2, fw, fh);

          ctx.fillStyle = 'rgba(255, 255, 255, 0.75)';
          ctx.font = '500 8px "JetBrains Mono", monospace';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(f.name, 0, 0);
          ctx.restore();
        } else {
          const p1 = this.worldToCanvas(f.minX, f.minZ);
          const p2 = this.worldToCanvas(f.maxX, f.maxZ);
          const fw = p2.x - p1.x;
          const fh = p2.y - p1.y;

          ctx.fillStyle = 'rgba(148, 163, 184, 0.25)';
          ctx.fillRect(p1.x, p1.y, fw, fh);

          ctx.strokeStyle = f.color ? f.color : 'rgba(203, 213, 225, 0.7)';
          ctx.lineWidth = 1;
          ctx.strokeRect(p1.x, p1.y, fw, fh);

          // Furniture Name
          ctx.fillStyle = 'rgba(255, 255, 255, 0.75)';
          ctx.font = '500 9px "JetBrains Mono", monospace';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(f.name, p1.x + fw / 2, p1.y + fh / 2);
        }
      });
    }

    // 4. Structural Walls
    if (floorPlan.walls) {
      floorPlan.walls.forEach((wDef) => {
        const p1 = this.worldToCanvas(wDef.x1, wDef.z1);
        const p2 = this.worldToCanvas(wDef.x2, wDef.z2);

        ctx.strokeStyle = wDef.type === 'outer' ? '#38bdf8' : '#ffffff';
        ctx.lineWidth = Math.max(2, (wDef.thickness || 0.16) * this.scale);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(p1.x, p1.y);
        ctx.lineTo(p2.x, p2.y);
        ctx.stroke();
      });
    }

    // 5. Doorways & Openings
    if (floorPlan.openings) {
      floorPlan.openings.forEach((op) => {
        const p1 = this.worldToCanvas(op.x1, op.z1);
        const p2 = this.worldToCanvas(op.x2, op.z2);

        ctx.strokeStyle = '#10b981';
        ctx.lineWidth = 3;
        ctx.setLineDash([8, 6]);
        ctx.beginPath();
        ctx.moveTo(p1.x, p1.y);
        ctx.lineTo(p2.x, p2.y);
        ctx.stroke();
        ctx.setLineDash([]);
      });
    }

    // 6. Navigation Route Line (if active)
    const playerState = this.getPlayerState ? this.getPlayerState() : null;
    if (playerState?.currentNavSmoothPoints && playerState.currentNavSmoothPoints.length > 1) {
      const pts = playerState.currentNavSmoothPoints;
      ctx.strokeStyle = '#10b981';
      ctx.lineWidth = 4;
      ctx.shadowColor = '#10b981';
      ctx.shadowBlur = 10;
      ctx.setLineDash([10, 8]);
      ctx.beginPath();
      pts.forEach((pt, i) => {
        const cp = this.worldToCanvas(pt.x, pt.z);
        if (i === 0) ctx.moveTo(cp.x, cp.y);
        else ctx.lineTo(cp.x, cp.y);
      });
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.shadowBlur = 0;
    }

    // 7. Player Location & Viewing Cone
    if (playerState?.camera) {
      const px = playerState.camera.position.x;
      const pz = playerState.camera.position.z;
      const cp = this.worldToCanvas(px, pz);

      playerState.camera.getWorldDirection(_tempDir);
      const angle = Math.atan2(_tempDir.z, _tempDir.x);

      // Vision cone
      ctx.save();
      ctx.translate(cp.x, cp.y);
      ctx.rotate(angle);

      const fovGrad = ctx.createRadialGradient(0, 0, 4, 0, 0, 50);
      fovGrad.addColorStop(0, 'rgba(56, 189, 248, 0.45)');
      fovGrad.addColorStop(1, 'rgba(56, 189, 248, 0.0)');
      ctx.fillStyle = fovGrad;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, 50, -0.45, 0.45);
      ctx.closePath();
      ctx.fill();

      // Delta Player Icon
      ctx.fillStyle = '#38bdf8';
      ctx.shadowColor = '#38bdf8';
      ctx.shadowBlur = 8;
      ctx.beginPath();
      ctx.moveTo(11, 0);
      ctx.lineTo(-7, -6);
      ctx.lineTo(-3, 0);
      ctx.lineTo(-7, 6);
      ctx.closePath();
      ctx.fill();
      ctx.shadowBlur = 0;

      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(0, 0, 2.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }
}
