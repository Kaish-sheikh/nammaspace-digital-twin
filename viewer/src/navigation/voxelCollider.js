/**
 * NammaSpace 3D Digital Twin — OBB, AABB & Cylinder Spatial Collision Engine
 *
 * Implements:
 * 1. Exact 2D Circle-vs-OBB / Circle-vs-AABB / Circle-vs-Cylinder collision detection
 * 2. Iterative 3-pass closest-point push-out + tangential velocity projection for smooth wall-sliding
 * 3. Zero-allocation collision & resolution loops with open-doorway bypass and perimeter-only soft mode
 */

import * as THREE from 'three';
import { getObstacles, isInOpenDoorway } from '../data/obstacles.js';

const _pen = { nx: 0, nz: 0, depth: 0 };

/**
 * Compute circle penetration normal & depth against an obstacle (Cylinder, OBB, or AABB).
 * Writes result into `out` ({ nx, nz, depth }) and returns true if colliding.
 * @param {number} px
 * @param {number} pz
 * @param {Object} o
 * @param {number} playerRadius
 * @param {{nx: number, nz: number, depth: number}} out
 * @returns {boolean}
 */
function computeObstaclePenetration(px, pz, o, playerRadius, out) {
  if (o.radius) {
    const cx = o.centerX || 0;
    const cz = o.centerZ || 0;
    const dx = px - cx;
    const dz = pz - cz;
    const dist = Math.hypot(dx, dz);
    const minDist = o.radius + playerRadius;
    if (dist >= minDist) return false;
    if (dist > 1e-6) {
      out.nx = dx / dist;
      out.nz = dz / dist;
      out.depth = minDist - dist;
    } else {
      out.nx = 0;
      out.nz = 1;
      out.depth = minDist;
    }
    return true;
  }

  if (o.angle !== undefined && o.cx !== undefined && o.cz !== undefined && o.halfW !== undefined && o.halfD !== undefined) {
    const c = Math.cos(o.angle);
    const s = Math.sin(o.angle);
    const dx = px - o.cx;
    const dz = pz - o.cz;
    const lu = dx * c - dz * s;
    const lv = dx * s + dz * c;

    const cu = Math.max(-o.halfW, Math.min(o.halfW, lu));
    const cv = Math.max(-o.halfD, Math.min(o.halfD, lv));
    const du = lu - cu;
    const dv = lv - cv;
    const distSq = du * du + dv * dv;

    if (distSq >= playerRadius * playerRadius) return false;

    let nu = 0;
    let nv = 0;
    let depth = 0;

    if (distSq > 1e-8) {
      const dist = Math.sqrt(distSq);
      nu = du / dist;
      nv = dv / dist;
      depth = playerRadius - dist;
    } else {
      const penU = o.halfW - Math.abs(lu);
      const penV = o.halfD - Math.abs(lv);
      if (penU < penV) {
        nu = lu >= 0 ? 1 : -1;
        nv = 0;
        depth = penU + playerRadius;
      } else {
        nu = 0;
        nv = lv >= 0 ? 1 : -1;
        depth = penV + playerRadius;
      }
    }

    out.nx = nu * c + nv * s;
    out.nz = -nu * s + nv * c;
    out.depth = depth;
    return true;
  }

  // Standard Axis-Aligned Bounding Box (AABB) with rounded circle closest-point push-out
  const cx = Math.max(o.minX, Math.min(o.maxX, px));
  const cz = Math.max(o.minZ, Math.min(o.maxZ, pz));
  const dx = px - cx;
  const dz = pz - cz;
  const distSq = dx * dx + dz * dz;

  if (distSq >= playerRadius * playerRadius) return false;

  if (distSq > 1e-8) {
    const dist = Math.sqrt(distSq);
    out.nx = dx / dist;
    out.nz = dz / dist;
    out.depth = playerRadius - dist;
  } else {
    const penX = Math.min(px - o.minX, o.maxX - px);
    const penZ = Math.min(pz - o.minZ, o.maxZ - pz);
    if (penX < penZ) {
      out.nx = px - o.minX < o.maxX - px ? -1 : 1;
      out.nz = 0;
      out.depth = penX + playerRadius;
    } else {
      out.nx = 0;
      out.nz = pz - o.minZ < o.maxZ - pz ? -1 : 1;
      out.depth = penZ + playerRadius;
    }
  }
  return true;
}

/**
 * Creates a Three.js collision mesh group from registered environment obstacles.
 * Mesh is kept invisible (visible = false) per Zero Naked Floor Invariant.
 * @param {string} envKey
 * @returns {THREE.Group}
 */
export function createEnvironmentCollisionMesh(envKey, elevationZones = []) {
  const group = new THREE.Group();
  group.name = `collision_mesh_${envKey}`;
  group.visible = false; // Zero Naked Floor Invariant

  const obstacles = getObstacles(envKey);
  const wallWireMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    wireframe: true,
    transparent: true,
    opacity: 0.45
  });
  const wallFillMat = new THREE.MeshBasicMaterial({
    color: 0x0ea5e9,
    transparent: true,
    opacity: 0.08,
    depthWrite: false,
    side: THREE.DoubleSide
  });
  const seatWireMat = new THREE.MeshBasicMaterial({
    color: 0xf59e0b,
    wireframe: true,
    transparent: true,
    opacity: 0.45
  });
  const voxelMat = new THREE.MeshBasicMaterial({
    color: 0x10b981,
    wireframe: true,
    transparent: true,
    opacity: 0.55
  });
  const voxelFillMat = new THREE.MeshBasicMaterial({
    color: 0x10b981,
    transparent: true,
    opacity: 0.14,
    depthWrite: false,
    side: THREE.DoubleSide
  });

  for (const obs of obstacles) {
    const wireMat = obs.type === 'wall' ? wallWireMat : seatWireMat;
    if (obs.radius) {
      const geo = new THREE.CylinderGeometry(obs.radius, obs.radius, 2.4, 16);
      const mesh = new THREE.Mesh(geo, wireMat);
      mesh.position.set(obs.centerX || 0, 1.2, obs.centerZ || 0);
      mesh.name = `col_${obs.id}`;
      group.add(mesh);
    } else if (obs.angle !== undefined && obs.cx !== undefined && obs.cz !== undefined && obs.halfW !== undefined && obs.halfD !== undefined) {
      const width = Math.max(0.1, obs.halfW * 2);
      const depth = Math.max(0.1, obs.halfD * 2);
      const height = 2.4;
      const geo = new THREE.BoxGeometry(width, height, depth);
      const mesh = new THREE.Mesh(geo, wireMat);
      mesh.position.set(obs.cx, height / 2, obs.cz);
      mesh.rotation.y = obs.angle;
      mesh.name = `col_${obs.id}`;
      group.add(mesh);
    } else {
      const width = Math.max(0.1, obs.maxX - obs.minX);
      const depth = Math.max(0.1, obs.maxZ - obs.minZ);
      const height = obs.type === 'wall' ? 2.4 : 1.15;
      const geo = new THREE.BoxGeometry(width, height, depth);
      const mesh = new THREE.Mesh(geo, wireMat);
      mesh.position.set(
        (obs.minX + obs.maxX) / 2,
        height / 2,
        (obs.minZ + obs.maxZ) / 2
      );
      mesh.name = `col_${obs.id}`;
      group.add(mesh);
      if (obs.type === 'wall') {
        const fill = new THREE.Mesh(geo, wallFillMat);
        fill.position.copy(mesh.position);
        group.add(fill);
      }
    }
  }

  // Stepped Voxel Elevation Slabs (stairs + stage deck)
  if (Array.isArray(elevationZones)) {
    for (const z of elevationZones) {
      const w = Math.max(0.1, z.maxX - z.minX);
      const d = Math.max(0.1, z.maxZ - z.minZ);
      const h = Math.max(0.05, z.floorY || 0.08);
      const geo = new THREE.BoxGeometry(w, h, d);
      const voxWire = new THREE.Mesh(geo, voxelMat);
      voxWire.position.set((z.minX + z.maxX) / 2, h / 2, (z.minZ + z.maxZ) / 2);
      voxWire.name = `voxel_${z.id}`;
      group.add(voxWire);
      const voxFill = new THREE.Mesh(geo, voxelFillMat);
      voxFill.position.copy(voxWire.position);
      group.add(voxFill);
    }
  }

  return group;
}

/**
 * Evaluates whether candidate coordinates (px, pz) collide with any physical obstacle or wall.
 * Supports soft-collision mode (when collisionEnabled is false, only outer perimeter walls block).
 * @param {number} px - Candidate world X
 * @param {number} pz - Candidate world Z
 * @param {string} envKey - Active environment ('myfloor', 'studio', etc.)
 * @param {boolean} [collisionEnabled=true]
 * @param {number} [playerRadius=0.35]
 * @returns {boolean}
 */
export function checkPlayerCollision(px, pz, envKey, collisionEnabled = true, playerRadius = 0.35) {
  // Open doorways bypass collision for seamless room transitions
  if (isInOpenDoorway(px, pz, envKey)) return false;

  const obstacles = getObstacles(envKey);
  for (let i = 0; i < obstacles.length; i++) {
    const o = obstacles[i];
    if (!collisionEnabled && o.type !== 'wall') continue;
    if (computeObstaclePenetration(px, pz, o, playerRadius, _pen)) {
      return true;
    }
  }

  return false;
}

/**
 * Run iterative closest-point push-out & tangential velocity projection in place.
 */
function runPushOutPasses(state, obstacles, envKey, collisionEnabled, playerRadius, maxPasses) {
  for (let pass = 0; pass < maxPasses; pass++) {
    let passCollided = false;

    for (let i = 0; i < obstacles.length; i++) {
      const o = obstacles[i];
      if (!collisionEnabled && o.type !== 'wall') continue;

      if (computeObstaclePenetration(state.x, state.z, o, playerRadius, _pen)) {
        state.collided = true;
        passCollided = true;

        state.x += _pen.nx * (_pen.depth + 1e-5);
        state.z += _pen.nz * (_pen.depth + 1e-5);

        const dot = state.vx * _pen.nx + state.vz * _pen.nz;
        if (dot < 0) {
          state.vx -= _pen.nx * dot;
          state.vz -= _pen.nz * dot;
        }

        if (pass === 0 && state.recordNormals) {
          state.normals.push({ nx: _pen.nx, nz: _pen.nz });
        }

        if (isInOpenDoorway(state.x, state.z, envKey)) {
          state.inDoorway = true;
          return;
        }
      }
    }

    if (!passCollided) break;
  }
}

/**
 * Iteratively resolves 2D circle collision against OBB, AABB, and Cylinder obstacles
 * using closest-point minimum-penetration push-out and tangential velocity projection
 * for smooth, snag-free wall sliding.
 *
 * @param {number} px - Candidate world X
 * @param {number} pz - Candidate world Z
 * @param {number} vx - World X velocity
 * @param {number} vz - World Z velocity
 * @param {string} envKey - Active environment key
 * @param {boolean} [collisionEnabled=true] - When false, only outer perimeter walls block
 * @param {number} [playerRadius=0.35] - Pedestrian collision radius in meters
 * @param {number|null} [prevX=null] - Optional safe previous world X for pinch/tunnel fallback
 * @param {number|null} [prevZ=null] - Optional safe previous world Z for pinch/tunnel fallback
 * @returns {{ x: number, z: number, vx: number, vz: number, collided: boolean, normals: Array<{nx: number, nz: number}> }}
 */
export function resolvePlayerCollision(
  px,
  pz,
  vx,
  vz,
  envKey,
  collisionEnabled = true,
  playerRadius = 0.35,
  prevX = null,
  prevZ = null
) {
  const state = {
    x: px,
    z: pz,
    vx,
    vz,
    collided: false,
    normals: [],
    recordNormals: true,
    inDoorway: false
  };

  if (isInOpenDoorway(state.x, state.z, envKey)) {
    return { x: state.x, z: state.z, vx: state.vx, vz: state.vz, collided: false, normals: state.normals };
  }

  const obstacles = getObstacles(envKey);
  const SOLVER_PASSES = 8;

  runPushOutPasses(state, obstacles, envKey, collisionEnabled, playerRadius, SOLVER_PASSES);
  if (state.inDoorway) {
    return { x: state.x, z: state.z, vx: state.vx, vz: state.vz, collided: false, normals: state.normals };
  }

  // Safe-origin fallback: if multi-obstacle pinch or large step still leaves residual penetration,
  // re-resolve along tangential slide from safe (prevX, prevZ) or clamp safely back to (prevX, prevZ).
  if (
    prevX !== null &&
    prevZ !== null &&
    Number.isFinite(prevX) &&
    Number.isFinite(prevZ) &&
    checkPlayerCollision(state.x, state.z, envKey, collisionEnabled, playerRadius) &&
    !checkPlayerCollision(prevX, prevZ, envKey, collisionEnabled, playerRadius)
  ) {
    const stepDist = Math.hypot(px - prevX, pz - prevZ);
    const speed = Math.hypot(vx, vz);
    const dtEst = speed > 1e-4 ? Math.min(0.05, stepDist / speed) : 0.016;

    const slideState = {
      x: prevX + state.vx * dtEst,
      z: prevZ + state.vz * dtEst,
      vx: state.vx,
      vz: state.vz,
      collided: true,
      normals: state.normals,
      recordNormals: false,
      inDoorway: false
    };
    runPushOutPasses(slideState, obstacles, envKey, collisionEnabled, playerRadius, SOLVER_PASSES);

    if (slideState.inDoorway || !checkPlayerCollision(slideState.x, slideState.z, envKey, collisionEnabled, playerRadius)) {
      state.x = slideState.x;
      state.z = slideState.z;
      state.vx = slideState.vx;
      state.vz = slideState.vz;
    } else {
      state.x = prevX;
      state.z = prevZ;
      state.vx = 0;
      state.vz = 0;
    }
    state.collided = true;
  }

  return { x: state.x, z: state.z, vx: state.vx, vz: state.vz, collided: state.collided, normals: state.normals };
}
