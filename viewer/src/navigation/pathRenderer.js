/**
 * NammaSpace 3D Digital Twin — Multi-Layer AR Navigation Path Renderer
 * Challenge: IIT Bombay Techfest 2026–27 | Team Identifier: TM-F5DDFC6439C
 *
 * Implements:
 * - Multi-layer AR path visualization:
 *   1. Dynamic AR Ground Ribbon (width 0.28m, Y = 0.042m, feathered glow + moving chevrons, renderOrder: 15, depthWrite: false)
 *   2. Glowing Laser Core Line (Y = 0.048m, bright white neon, renderOrder: 16)
 *   3. Concentric Destination Target Ring (Y = 0.046m, pulsing GSAP timeline, renderOrder: 17)
 * - Safe depth buffer management (depthWrite: false) preventing black halos around Gaussian Splats
 * - Clean lifecycle disposal for WebGL geometries, canvas textures, and GSAP tweens
 */

import * as THREE from 'three';
import gsap from 'gsap';

export const RIBBON_WIDTH = 0.32;
export const RIBBON_ELEVATION = 0.042;
export const LASER_CORE_ELEVATION = 0.048;
export const TARGET_RING_ELEVATION = 0.046;

export const RENDER_ORDER_RIBBON = 9990;
export const RENDER_ORDER_LASER_CORE = 9991;
export const RENDER_ORDER_TARGET_RING = 9992;
export const RENDER_ORDER_WALKING_ARROW = 9994;

const ribbonTextureCache = new Map();

/**
 * Generate dynamic AR floor ribbon CanvasTexture with feathered neon glow, core stripe, and directional chevrons
 * Uses permanent in-memory texture cache by color key to guarantee zero allocation on render loop
 * @param {number|string} [colorVal=0x10b981]
 * @returns {THREE.CanvasTexture}
 */
export function getRibbonTexture(colorVal = 0x10b981) {
  let hexStr = '#10b981';
  if (typeof colorVal === 'string') {
    hexStr = colorVal.startsWith('#') ? colorVal : `#${colorVal}`;
  } else if (typeof colorVal === 'number') {
    hexStr = `#${colorVal.toString(16).padStart(6, '0')}`;
  }

  if (ribbonTextureCache.has(hexStr)) {
    return ribbonTextureCache.get(hexStr);
  }

  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');

  const r = parseInt(hexStr.slice(1, 3), 16) || 16;
  const g = parseInt(hexStr.slice(3, 5), 16) || 185;
  const b = parseInt(hexStr.slice(5, 7), 16) || 129;

  // 1. Feathered Neon Glow Edges
  const grad = ctx.createLinearGradient(0, 0, 0, 64);
  grad.addColorStop(0, `rgba(${r}, ${g}, ${b}, 0)`);
  grad.addColorStop(0.18, `rgba(${r}, ${g}, ${b}, 0.35)`);
  grad.addColorStop(0.5, `rgba(${r}, ${g}, ${b}, 0.9)`);
  grad.addColorStop(0.82, `rgba(${r}, ${g}, ${b}, 0.35)`);
  grad.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0)`);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 64);

  // 2. High-Intensity White Core Laser Stripe
  const coreGrad = ctx.createLinearGradient(0, 0, 0, 64);
  coreGrad.addColorStop(0.38, 'rgba(255, 255, 255, 0)');
  coreGrad.addColorStop(0.5, 'rgba(255, 255, 255, 0.95)');
  coreGrad.addColorStop(0.62, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = coreGrad;
  ctx.fillRect(0, 0, 512, 64);

  // 3. Directional Neon Arrow Chevrons (>>>)
  ctx.fillStyle = '#ffffff';
  ctx.shadowColor = `rgb(${r}, ${g}, ${b})`;
  ctx.shadowBlur = 10;
  const numChevrons = 8;
  const step = 512 / numChevrons;
  for (let i = 0; i < numChevrons; i++) {
    const cx = i * step + step * 0.5;
    const cy = 32;
    ctx.beginPath();
    ctx.moveTo(cx - 12, cy - 18);
    ctx.lineTo(cx + 6, cy);
    ctx.lineTo(cx - 12, cy + 18);
    ctx.lineTo(cx - 4, cy + 18);
    ctx.lineTo(cx + 14, cy);
    ctx.lineTo(cx - 4, cy - 18);
    ctx.closePath();
    ctx.fill();
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  ribbonTextureCache.set(hexStr, texture);
  return texture;
}

/**
 * Construct flat 3D quad mesh ribbon geometry along spline curve on the ground plane
 * @param {Array<THREE.Vector3|{x: number, y?: number, z: number}>} points
 * @param {number} [width=RIBBON_WIDTH]
 * @param {number} [elevation=RIBBON_ELEVATION]
 * @returns {THREE.BufferGeometry}
 */
export function createRibbonGeometry(points, width = RIBBON_WIDTH, elevation = RIBBON_ELEVATION, getElevationFn = null) {
  const numPoints = points.length;
  if (numPoints < 2) return new THREE.BufferGeometry();

  const vertices = [];
  const uvs = [];
  const indices = [];

  let accumulatedDist = 0;
  const halfWidth = width / 2;

  for (let i = 0; i < numPoints; i++) {
    const current = points[i];

    const dir = new THREE.Vector3();
    if (i === 0) {
      dir.subVectors(points[1], current);
    } else if (i === numPoints - 1) {
      dir.subVectors(current, points[i - 1]);
    } else {
      dir.subVectors(points[i + 1], points[i - 1]);
    }
    dir.y = 0;
    dir.normalize();

    // Perpendicular lateral normal in XZ plane
    const norm = new THREE.Vector3(-dir.z, 0, dir.x).normalize();

    if (i > 0) {
      accumulatedDist += points[i].distanceTo
        ? points[i].distanceTo(points[i - 1])
        : Math.hypot(points[i].x - points[i - 1].x, points[i].z - points[i - 1].z);
    }

    const localFloorY = typeof getElevationFn === 'function' ? getElevationFn(current.x, current.z) : 0;
    const vertY = elevation + localFloorY;

    // Left vertex
    vertices.push(
      current.x + norm.x * halfWidth,
      vertY,
      current.z + norm.z * halfWidth
    );
    uvs.push(accumulatedDist * 1.5, 0);

    // Right vertex
    vertices.push(
      current.x - norm.x * halfWidth,
      vertY,
      current.z - norm.z * halfWidth
    );
    uvs.push(accumulatedDist * 1.5, 1);

    if (i < numPoints - 1) {
      const v0 = i * 2;
      const v1 = i * 2 + 1;
      const v2 = (i + 1) * 2;
      const v3 = (i + 1) * 2 + 1;

      indices.push(v0, v1, v2);
      indices.push(v1, v3, v2);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  return geo;
}

/**
 * Build composite multi-layer navigation path group (Ground Ribbon + Neon Laser Core)
 * @param {Array<THREE.Vector3>} points
 * @param {number|string} [color=0x10b981]
 * @returns {THREE.Group}
 */
export function createNavigationPathGroup(points, color = 0x10b981) {
  const pathGroup = new THREE.Group();
  if (!points || points.length < 2) return pathGroup;

  // Layer 1: Ground AR Ribbon (with X-ray overlay rendering)
  const ribbonGeo = createRibbonGeometry(points, RIBBON_WIDTH, RIBBON_ELEVATION);
  const texture = getRibbonTexture(color);

  const ribbonMat = new THREE.MeshBasicMaterial({
    map: texture,
    transparent: true,
    opacity: 0.94,
    side: THREE.DoubleSide,
    depthTest: false,
    depthWrite: false
  });

  const ribbonMesh = new THREE.Mesh(ribbonGeo, ribbonMat);
  ribbonMesh.renderOrder = RENDER_ORDER_RIBBON;
  pathGroup.add(ribbonMesh);

  // Layer 2: Glowing Laser Core Line (net world elevation exactly LASER_CORE_ELEVATION = 0.048m)
  const coreLineGeo = new THREE.BufferGeometry().setFromPoints(points);
  const coreLineMat = new THREE.LineBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.98,
    depthTest: false,
    depthWrite: false
  });
  const coreLine = new THREE.Line(coreLineGeo, coreLineMat);
  const ptY = (points.length > 0 && points[0].y !== undefined) ? points[0].y : 0.045;
  coreLine.position.y = LASER_CORE_ELEVATION - ptY;
  coreLine.renderOrder = RENDER_ORDER_LASER_CORE;
  pathGroup.add(coreLine);

  pathGroup.userData = {
    texture,
    ribbonMat,
    coreLineMat,
    points
  };

  return pathGroup;
}

/**
 * Build destination concentric target ring with GSAP pulse animation
 * Uses X-ray depth testing so target halo is never occluded by 3D Gaussian splat floors
 * @param {{x: number, y?: number, z: number}} pos
 * @param {number|string} [color=0x10b981]
 * @returns {{group: THREE.Group, tween: Object}}
 */
export function createTargetRing(pos, color = 0x10b981) {
  const group = new THREE.Group();
  group.position.set(pos.x, TARGET_RING_ELEVATION, pos.z);

  // 1. Inner solid glowing disc
  const innerGeo = new THREE.RingGeometry(0.14, 0.32, 32);
  innerGeo.rotateX(-Math.PI / 2);
  const innerMat = new THREE.MeshBasicMaterial({
    color: color,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.95,
    depthTest: false,
    depthWrite: false
  });
  const innerMesh = new THREE.Mesh(innerGeo, innerMat);
  innerMesh.renderOrder = RENDER_ORDER_TARGET_RING;
  group.add(innerMesh);

  // 2. Outer pulsing ripple ring
  const outerGeo = new THREE.RingGeometry(0.40, 0.62, 32);
  outerGeo.rotateX(-Math.PI / 2);
  const outerMat = new THREE.MeshBasicMaterial({
    color: color,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.75,
    depthTest: false,
    depthWrite: false
  });
  const outerMesh = new THREE.Mesh(outerGeo, outerMat);
  outerMesh.renderOrder = RENDER_ORDER_TARGET_RING;
  group.add(outerMesh);

  // 3. Pinpoint white beacon center
  const centerGeo = new THREE.CircleGeometry(0.09, 16);
  centerGeo.rotateX(-Math.PI / 2);
  const centerMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    side: THREE.DoubleSide,
    depthTest: false,
    depthWrite: false
  });
  const centerMesh = new THREE.Mesh(centerGeo, centerMat);
  centerMesh.renderOrder = RENDER_ORDER_TARGET_RING;
  group.add(centerMesh);

  // 4. Floating 3D Downward Destination Beacon Arrow pointing directly at target
  const destArrowShape = new THREE.Shape();
  destArrowShape.moveTo(0, 0); // Tip pointing DOWN at destination center
  destArrowShape.lineTo(0.12, 0.22);
  destArrowShape.lineTo(0.045, 0.17);
  destArrowShape.lineTo(0.045, 0.34);
  destArrowShape.lineTo(-0.045, 0.34);
  destArrowShape.lineTo(-0.045, 0.17);
  destArrowShape.lineTo(-0.12, 0.22);
  destArrowShape.closePath();

  const destArrowGeo = new THREE.ShapeGeometry(destArrowShape);
  const destArrowMat = new THREE.MeshBasicMaterial({
    color: color,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.95,
    depthTest: false,
    depthWrite: false
  });
  const destArrowMesh = new THREE.Mesh(destArrowGeo, destArrowMat);
  destArrowMesh.position.y = 0.28;
  destArrowMesh.renderOrder = RENDER_ORDER_TARGET_RING + 1;
  group.add(destArrowMesh);

  // Inner white core for downward destination beacon arrow
  const destInnerShape = new THREE.Shape();
  destInnerShape.moveTo(0, 0.03);
  destInnerShape.lineTo(0.07, 0.18);
  destInnerShape.lineTo(0.025, 0.15);
  destInnerShape.lineTo(0.025, 0.30);
  destInnerShape.lineTo(-0.025, 0.30);
  destInnerShape.lineTo(-0.025, 0.15);
  destInnerShape.lineTo(-0.07, 0.18);
  destInnerShape.closePath();
  const destInnerGeo = new THREE.ShapeGeometry(destInnerShape);
  const destInnerMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.98,
    depthTest: false,
    depthWrite: false
  });
  const destInnerMesh = new THREE.Mesh(destInnerGeo, destInnerMat);
  destInnerMesh.position.y = 0.28;
  destInnerMesh.position.z = 0.001;
  destInnerMesh.renderOrder = RENDER_ORDER_TARGET_RING + 2;
  group.add(destInnerMesh);

  // GSAP Buttery Smooth Infinite Pulse Timeline
  const tween = gsap.timeline({ repeat: -1 })
    .to(outerMesh.scale, {
      x: 1.55,
      z: 1.55,
      duration: 1.25,
      ease: 'power1.out'
    }, 0)
    .to(outerMat, {
      opacity: 0.1,
      duration: 1.25,
      ease: 'power1.out'
    }, 0)
    .to(destArrowMesh.position, {
      y: 0.36,
      duration: 1.25,
      yoyo: true,
      repeat: 1,
      ease: 'sine.inOut'
    }, 0)
    .to(destInnerMesh.position, {
      y: 0.36,
      duration: 1.25,
      yoyo: true,
      repeat: 1,
      ease: 'sine.inOut'
    }, 0)
    .to(outerMesh.scale, {
      x: 0.9,
      z: 0.9,
      duration: 1.05,
      ease: 'power1.in'
    }, 1.25)
    .to(outerMat, {
      opacity: 0.75,
      duration: 1.05,
      ease: 'power1.in'
    }, 1.25);

  group.userData = { tween, innerMat, outerMat, centerMat, destArrowMesh, destInnerMesh };
  return { group, tween };
}

/**
 * Construct Google Maps Style 3D Dynamic Walking Arrow
 * Renders an elevated, glowing directional arrow with X-ray rendering (always on top of splat clouds)
 * Tip points forward along -Z in local space so it aligns perfectly with path forward direction
 * @param {number|string} [color=0x38bdf8]
 * @returns {THREE.Group}
 */
export function createWalkingArrow(color = 0x38bdf8) {
  const arrowGroup = new THREE.Group();
  arrowGroup.name = 'nav_walking_arrow';

  // 1. Outer Directional Arrow Silhouette
  // Defined in 2D (X, Y) with tip pointing along +Y, so rotateX(-PI/2) places tip forward at -Z
  const arrowShape = new THREE.Shape();
  arrowShape.moveTo(0, 0.32); // Tip pointing forward
  arrowShape.lineTo(0.18, -0.16); // Right wing tip
  arrowShape.lineTo(0.07, -0.10); // Right notch
  arrowShape.lineTo(0.07, -0.28); // Right stem base
  arrowShape.lineTo(-0.07, -0.28); // Left stem base
  arrowShape.lineTo(-0.07, -0.10); // Left notch
  arrowShape.lineTo(-0.18, -0.16); // Left wing tip
  arrowShape.closePath();

  const outerGeo = new THREE.ShapeGeometry(arrowShape);
  outerGeo.rotateX(-Math.PI / 2); // Lay flat on ground: Tip is at (0, 0, -0.32)

  let hexColor = color;
  if (typeof color === 'string') {
    hexColor = parseInt(color.replace('#', '0x'), 16) || 0x38bdf8;
  }

  const outerMat = new THREE.MeshBasicMaterial({
    color: hexColor,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.95,
    depthTest: false,
    depthWrite: false
  });
  const outerMesh = new THREE.Mesh(outerGeo, outerMat);
  outerMesh.renderOrder = 9994;
  arrowGroup.add(outerMesh);

  // 2. Inner Razor-Sharp Bright Core Stripe
  const innerShape = new THREE.Shape();
  innerShape.moveTo(0, 0.24); // Inner tip pointing forward
  innerShape.lineTo(0.10, -0.10);
  innerShape.lineTo(0.035, -0.06);
  innerShape.lineTo(0.035, -0.22);
  innerShape.lineTo(-0.035, -0.22);
  innerShape.lineTo(-0.035, -0.06);
  innerShape.lineTo(-0.10, -0.10);
  innerShape.closePath();

  const innerGeo = new THREE.ShapeGeometry(innerShape);
  innerGeo.rotateX(-Math.PI / 2); // Lay flat: Tip at (0, 0, -0.24)

  const innerMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.98,
    depthTest: false,
    depthWrite: false
  });
  const innerMesh = new THREE.Mesh(innerGeo, innerMat);
  innerMesh.position.y = 0.003;
  innerMesh.renderOrder = 9995;
  arrowGroup.add(innerMesh);

  // 3. Sleek Concentric Pulse Halo beneath Arrow
  const haloGeo = new THREE.RingGeometry(0.20, 0.36, 32);
  haloGeo.rotateX(-Math.PI / 2);
  const haloMat = new THREE.MeshBasicMaterial({
    color: hexColor,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.55,
    depthTest: false,
    depthWrite: false
  });
  const haloMesh = new THREE.Mesh(haloGeo, haloMat);
  haloMesh.position.y = 0.001;
  haloMesh.renderOrder = 9993;
  arrowGroup.add(haloMesh);

  arrowGroup.position.y = 0.06;
  arrowGroup.userData = { outerMat, innerMat, haloMat, haloMesh, floorY: 0.0, travelDist: 0.0 };
  return arrowGroup;
}

/**
 * Animate the navigation path texture chevrons, target ring rotation, and
 * dynamic 3D Walking Arrow that continuously leads the user along the path curve TOWARDS the destination.
 * Never tethers to or follows the user backwards; instead, glides forward along the spline curve,
 * orienting strictly toward the destination and cycling to guide the way!
 * @param {THREE.Group} navPathGroup
 * @param {THREE.Group} targetRingGroup
 * @param {number} delta - Frame delta in seconds
 * @param {{x: number, y?: number, z: number}} [playerPos]
 * @param {Array<THREE.Vector3>} [points]
 * @param {THREE.Group} [walkingArrowGroup]
 */
export function updatePathAnimation(navPathGroup, targetRingGroup, delta, playerPos, points, walkingArrowGroup) {
  if (navPathGroup?.userData?.texture) {
    navPathGroup.userData.texture.offset.x -= delta * 0.9;
  }
  if (targetRingGroup) {
    targetRingGroup.rotation.y += delta * 0.4;
  }

  // Google Maps Style 3D Walking Arrow: Glides along the path curve TOWARDS the destination
  if (walkingArrowGroup && points && points.length >= 2) {
    // 1. Calculate total length of current path from player to destination
    let totalPathDist = 0;
    for (let i = 0; i < points.length - 1; i++) {
      totalPathDist += points[i].distanceTo(points[i + 1]);
    }

    if (totalPathDist < 0.4) {
      // Arrived at destination
      walkingArrowGroup.visible = false;
      return;
    }
    walkingArrowGroup.visible = true;

    // 2. Advance traveling guide distance forward along the path towards destination (2.6 m/s)
    const TRAVEL_SPEED = 2.6;
    if (walkingArrowGroup.userData.travelDist === undefined || walkingArrowGroup.userData.travelDist > totalPathDist) {
      walkingArrowGroup.userData.travelDist = 0.15;
    }
    walkingArrowGroup.userData.travelDist += delta * TRAVEL_SPEED;

    // Continuous loop: when reaching destination, restart smoothly from the start
    if (walkingArrowGroup.userData.travelDist >= totalPathDist) {
      walkingArrowGroup.userData.travelDist = 0.0;
    }

    const currentDist = walkingArrowGroup.userData.travelDist;

    // 3. Sample exact position and forward tangent at currentDist along path curve
    let accumulated = 0;
    let targetX = points[points.length - 1].x;
    let targetZ = points[points.length - 1].z;
    let dx = 0;
    let dz = -1;

    for (let i = 0; i < points.length - 1; i++) {
      const segDist = points[i].distanceTo(points[i + 1]);
      if (accumulated + segDist >= currentDist) {
        const remaining = currentDist - accumulated;
        const ratio = segDist > 0.0001 ? remaining / segDist : 0;
        targetX = points[i].x + (points[i + 1].x - points[i].x) * ratio;
        targetZ = points[i].z + (points[i + 1].z - points[i].z) * ratio;
        dx = points[i + 1].x - points[i].x;
        dz = points[i + 1].z - points[i].z;
        break;
      }
      accumulated += segDist;
    }

    // 4. Update arrow position directly onto path
    walkingArrowGroup.position.x = targetX;
    walkingArrowGroup.position.z = targetZ;

    // Floor-calibrated vertical hover (stays right on top of calibrated floor & stepped tiers):
    const floorY = (walkingArrowGroup.userData && walkingArrowGroup.userData.floorY !== undefined)
      ? walkingArrowGroup.userData.floorY
      : 0.0;
    const zoneFloorY = typeof walkingArrowGroup.userData?.getFloorElevation === 'function'
      ? walkingArrowGroup.userData.getFloorElevation(targetX, targetZ)
      : 0.0;
    walkingArrowGroup.position.y = floorY + zoneFloorY + 0.06 + Math.sin(Date.now() * 0.006) * 0.008;

    // 5. Orient arrow strictly FORWARD along the path tangent towards destination
    if (Math.hypot(dx, dz) > 0.005) {
      // Tip is at -Z, so Math.atan2(-dx, -dz) gives exact forward alignment along (dx, dz)
      const targetAngle = Math.atan2(-dx, -dz);
      let diff = targetAngle - walkingArrowGroup.rotation.y;
      while (diff < -Math.PI) diff += Math.PI * 2;
      while (diff > Math.PI) diff -= Math.PI * 2;
      walkingArrowGroup.rotation.y += diff * Math.min(1.0, delta * 18.0);
    }

    // 6. Smooth distance-based opacity fade:
    // Fades in near start (0 -> 0.6m), full opacity in transit, fades out near destination (total - 0.8m -> total)
    let alpha = 1.0;
    if (currentDist < 0.6) {
      alpha = Math.max(0.0, currentDist / 0.6);
    } else if (currentDist > totalPathDist - 0.8) {
      alpha = Math.max(0.0, (totalPathDist - currentDist) / 0.8);
    }

    if (walkingArrowGroup.userData.outerMat) walkingArrowGroup.userData.outerMat.opacity = 0.95 * alpha;
    if (walkingArrowGroup.userData.innerMat) walkingArrowGroup.userData.innerMat.opacity = 0.98 * alpha;
    if (walkingArrowGroup.userData.haloMat) walkingArrowGroup.userData.haloMat.opacity = 0.55 * alpha;

    // 7. Pulse the halo mesh
    if (walkingArrowGroup.userData.haloMesh) {
      const scale = 1.0 + Math.sin(Date.now() * 0.008) * 0.15;
      walkingArrowGroup.userData.haloMesh.scale.set(scale, scale, 1);
    }
  }
}

/**
 * Safely dispose and clean up path group WebGL resources
 * @param {THREE.Group} pathGroup
 * @param {THREE.Scene} [scene]
 * @param {THREE.Group} [walkingArrowGroup]
 */
export function disposePathGroup(pathGroup, scene, walkingArrowGroup) {
  if (pathGroup) {
    if (scene) scene.remove(pathGroup);
    pathGroup.traverse((child) => {
      if (child.geometry) child.geometry.dispose();
      if (child.material) {
        if (child.material.map) child.material.map.dispose();
        child.material.dispose();
      }
    });
  }
  if (walkingArrowGroup) {
    if (scene) scene.remove(walkingArrowGroup);
    walkingArrowGroup.traverse((child) => {
      if (child.geometry) child.geometry.dispose();
      if (child.material) child.material.dispose();
    });
  }
}

/**
 * Safely dispose and clean up target ring WebGL resources and GSAP timeline
 * @param {THREE.Group} targetRingGroup
 * @param {Object} [tween]
 * @param {THREE.Scene} [scene]
 */
export function disposeTargetRing(targetRingGroup, tween, scene) {
  if (tween) {
    tween.kill();
  }
  if (targetRingGroup?.userData?.tween) {
    targetRingGroup.userData.tween.kill();
  }
  if (targetRingGroup) {
    if (scene) scene.remove(targetRingGroup);
    targetRingGroup.traverse((child) => {
      if (child.geometry) child.geometry.dispose();
      if (child.material) child.material.dispose();
    });
  }
}
