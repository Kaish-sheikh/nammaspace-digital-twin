/**
 * NammaSpace 3D Digital Twin — Voxel & Mesh Spatial Collision Engine
 * AirVis Dual-Layer Radiance Field Collision Architecture
 *
 * Implements:
 * 1. AirVis Sparse Voxel Octree (.voxel.bin + .voxel.json): O(depth) 3D occupancy traversal
 * 2. AirVis Decimated Collision Mesh (.collision.glb): Invisible GLB mesh for Three.js raycasting & spatial grid collision
 * 3. Zero-Allocation 60 FPS Collision Loop: In-place AABB + spatial grid testing with player capsule radius
 */

import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { ENV_OBSTACLES, isInOpenDoorway } from '../data/obstacles.js';

const AIRVIS_ASSETS = {
  myfloor: {
    glb: '/myfloor.collision.glb',
    voxelJson: '/myfloor.voxel.json',
    voxelBin: '/myfloor.voxel.bin'
  }
};

const _gltfLoader = new GLTFLoader();
const _tempVec = new THREE.Vector3();
const _rayOrigin = new THREE.Vector3();
const _downDir = new THREE.Vector3(0, -1, 0);
const _groundRay = new THREE.Raycaster(_rayOrigin, _downDir, 0, 5.0);

// Per-environment loaded AirVis state
const _airvisState = new Map();

function getOrCreateState(envKey) {
  let st = _airvisState.get(envKey);
  if (!st) {
    st = {
      envKey,
      meshLoaded: false,
      voxelLoaded: false,
      meshRoot: null,
      svo: null,
      // 2D fast torso-height occupancy grid derived from GLB triangles + SVO
      gridCellSize: 0.16,
      gridMinX: -6.0,
      gridMaxX: 6.5,
      gridMinZ: -7.5,
      gridMaxZ: 8.0,
      gridCols: 0,
      gridRows: 0,
      meshGrid: null // Uint8Array count per cell
    };
    st.gridCols = Math.ceil((st.gridMaxX - st.gridMinX) / st.gridCellSize);
    st.gridRows = Math.ceil((st.gridMaxZ - st.gridMinZ) / st.gridCellSize);
    _airvisState.set(envKey, st);
  }
  return st;
}

/**
 * Query whether a world-space point (wx, wy, wz) is solid inside the AirVis Sparse Voxel Octree.
 * Uses zero-allocation traversal over nodes[] and 64-bit 4x4x4 leafData[].
 * @param {Object} svo
 * @param {number} wx
 * @param {number} wy
 * @param {number} wz
 * @returns {boolean}
 */
export function isAirVisVoxelSolid(svo, wx, wy, wz) {
  if (!svo || !svo.nodes || !svo.leafData) return false;
  _tempVec.set(wx, wy, wz).applyMatrix4(svo.invWorldMat);
  const px = _tempVec.x;
  const py = _tempVec.y;
  const pz = _tempVec.z;

  const nodes = svo.nodes;
  const leafData = svo.leafData;
  const treeDepth = svo.treeDepth;
  let idx = 0;
  let xmin = svo.minX;
  let ymin = svo.minY;
  let zmin = svo.minZ;
  let size = svo.rootSize;

  for (let d = 0; d < treeDepth; d++) {
    const v = nodes[idx];
    if (v === 0xff000000) return true;
    const mask = (v >>> 24) & 0xff;
    const childBase = v & 0xffffff;
    size *= 0.5;

    const bx = px >= xmin + size ? 1 : 0;
    const by = py >= ymin + size ? 1 : 0;
    const bz = pz >= zmin + size ? 1 : 0;
    const oct = bx | (by << 1) | (bz << 2);
    if (!((mask >> oct) & 1)) return false;

    if (bx) xmin += size;
    if (by) ymin += size;
    if (bz) zmin += size;

    let off = 0;
    for (let k = 0; k < oct; k++) {
      if ((mask >> k) & 1) off++;
    }
    idx = childBase + off;

    if (d === treeDepth - 1) {
      const lv = nodes[idx];
      if (lv === 0xff000000) return true;
      const leafIdx = lv & 0xffffff;
      const cell = size * 0.25;
      const lx = Math.max(0, Math.min(3, Math.floor((px - xmin) / cell)));
      const ly = Math.max(0, Math.min(3, Math.floor((py - ymin) / cell)));
      const lz = Math.max(0, Math.min(3, Math.floor((pz - zmin) / cell)));
      const bit = lx + ly * 4 + lz * 16;
      const word = bit < 32 ? leafData[leafIdx * 2] : leafData[leafIdx * 2 + 1];
      return ((word >>> (bit & 31)) & 1) !== 0;
    }
  }
  return false;
}

function rasterizeMeshIntoGrid(st, rootObj) {
  const cols = st.gridCols;
  const rows = st.gridRows;
  const grid = new Uint8Array(cols * rows);
  const cell = st.gridCellSize;

  const vA = new THREE.Vector3();
  const vB = new THREE.Vector3();
  const vC = new THREE.Vector3();
  const triCenter = new THREE.Vector3();

  rootObj.traverse((child) => {
    if (!child.isMesh || !child.geometry) return;
    const posAttr = child.geometry.getAttribute('position');
    const idxAttr = child.geometry.getIndex();
    if (!posAttr) return;

    const triCount = idxAttr ? idxAttr.count / 3 : posAttr.count / 3;
    for (let t = 0; t < triCount; t++) {
      const i0 = idxAttr ? idxAttr.getX(t * 3) : t * 3;
      const i1 = idxAttr ? idxAttr.getX(t * 3 + 1) : t * 3 + 1;
      const i2 = idxAttr ? idxAttr.getX(t * 3 + 2) : t * 3 + 2;

      vA.fromBufferAttribute(posAttr, i0);
      vB.fromBufferAttribute(posAttr, i1);
      vC.fromBufferAttribute(posAttr, i2);

      // Torso / structural obstacle band: [0.65m .. 1.45m]
      const minY = Math.min(vA.y, vB.y, vC.y);
      const maxY = Math.max(vA.y, vB.y, vC.y);
      if (maxY < 0.65 || minY > 1.45) continue;

      triCenter.copy(vA).add(vB).add(vC).multiplyScalar(1 / 3);
      if (triCenter.y < 0.65 || triCenter.y > 1.45) continue;

      const gx = Math.floor((triCenter.x - st.gridMinX) / cell);
      const gz = Math.floor((triCenter.z - st.gridMinZ) / cell);
      if (gx >= 0 && gx < cols && gz >= 0 && gz < rows) {
        const gi = gz * cols + gx;
        if (grid[gi] < 255) grid[gi]++;
      }
    }
  });

  st.meshGrid = grid;
}

async function loadAirVisColliders(envKey, targetGroup) {
  const assets = AIRVIS_ASSETS[envKey];
  if (!assets || typeof window === 'undefined') return;

  const st = getOrCreateState(envKey);

  // 1. Load decimated AirVis GLB Collision Mesh (invisible, used for raycasting + torso grid)
  if (!st.meshLoaded && assets.glb) {
    _gltfLoader.load(
      assets.glb,
      (gltf) => {
        const meshScene = gltf.scene;
        meshScene.name = `airvis_glb_collider_${envKey}`;
        meshScene.visible = false; // Zero Naked Floor Invariant
        meshScene.traverse((child) => {
          if (child.isMesh) {
            child.visible = false;
            child.material = new THREE.MeshBasicMaterial({
              color: 0x10b981,
              wireframe: true,
              transparent: true,
              opacity: 0.25,
              side: THREE.DoubleSide
            });
          }
        });
        meshScene.updateMatrixWorld(true);
        st.meshRoot = meshScene;
        st.meshLoaded = true;
        rasterizeMeshIntoGrid(st, meshScene);
        if (targetGroup && !targetGroup.children.includes(meshScene)) {
          targetGroup.add(meshScene);
        }
      },
      undefined,
      (err) => {
        console.warn(`[VoxelCollider] Failed to load AirVis GLB for ${envKey}:`, err);
      }
    );
  } else if (st.meshLoaded && st.meshRoot && targetGroup) {
    targetGroup.add(st.meshRoot);
  }

  // 2. Load AirVis Sparse Voxel Octree (.voxel.json + .voxel.bin)
  if (!st.voxelLoaded && assets.voxelJson && assets.voxelBin) {
    try {
      const [metaRes, binRes] = await Promise.all([
        fetch(assets.voxelJson),
        fetch(assets.voxelBin)
      ]);
      if (metaRes.ok && binRes.ok) {
        const meta = await metaRes.json();
        const binBuf = await binRes.arrayBuffer();
        const nodesByteLen = meta.nodeCount * 4;
        const nodes = new Uint32Array(binBuf, 0, meta.nodeCount);
        const leafData = new Uint32Array(binBuf, nodesByteLen, meta.leafDataCount);

        const wt = meta.worldTransform || { rotation: { x: 0, y: 0, z: 0 }, position: { x: 0, y: 0, z: 0 } };
        const euler = new THREE.Euler(wt.rotation.x, wt.rotation.y, wt.rotation.z, 'XYZ');
        const worldMat = new THREE.Matrix4().compose(
          new THREE.Vector3(wt.position.x, wt.position.y, wt.position.z),
          new THREE.Quaternion().setFromEuler(euler),
          new THREE.Vector3(1, 1, 1)
        );

        st.svo = {
          meta,
          nodes,
          leafData,
          treeDepth: meta.treeDepth || 8,
          minX: meta.gridBounds.min[0],
          minY: meta.gridBounds.min[1],
          minZ: meta.gridBounds.min[2],
          rootSize: (1 << (meta.treeDepth || 8)) * (meta.leafSize || 4) * meta.voxelResolution,
          invWorldMat: worldMat.invert()
        };
        st.voxelLoaded = true;
      }
    } catch (err) {
      console.warn(`[VoxelCollider] Failed to load AirVis SVO for ${envKey}:`, err);
    }
  }
}

/**
 * Returns AirVis collider load status and metrics for diagnostics/tests.
 * @param {string} [envKey='myfloor']
 * @returns {Object}
 */
export function getAirVisColliderState(envKey = 'myfloor') {
  const st = _airvisState.get(envKey);
  if (!st) return { envKey, meshLoaded: false, voxelLoaded: false };
  return {
    envKey,
    meshLoaded: st.meshLoaded,
    voxelLoaded: st.voxelLoaded,
    nodeCount: st.svo?.meta?.nodeCount || 0,
    voxelResolution: st.svo?.meta?.voxelResolution || 0
  };
}

/**
 * Raycast downward against the AirVis collision mesh to get floor height at (px, pz).
 * @param {number} px
 * @param {number} pz
 * @param {string} [envKey='myfloor']
 * @returns {number|null}
 */
export function getColliderGroundY(px, pz, envKey = 'myfloor') {
  const st = _airvisState.get(envKey);
  if (!st || !st.meshLoaded || !st.meshRoot) return null;
  st.meshRoot.updateMatrixWorld(true);
  _rayOrigin.set(px, 1.5, pz);
  _groundRay.set(_rayOrigin, _downDir);
  const hits = _groundRay.intersectObject(st.meshRoot, true);
  if (hits.length > 0) {
    return hits[0].point.y;
  }
  return null;
}

/**
 * Creates a Three.js collision mesh group from registered environment obstacles
 * and asynchronously mounts AirVis GLB + Voxel Octree colliders when configured.
 * Mesh is kept invisible (visible = false) per AGENTS.md invariant #1.
 * @param {string} envKey
 * @returns {THREE.Group}
 */
export function createEnvironmentCollisionMesh(envKey) {
  const group = new THREE.Group();
  group.name = `collision_mesh_${envKey}`;
  group.visible = false; // Zero Naked Floor Invariant

  const obstacles = ENV_OBSTACLES[envKey] || [];
  const mat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    wireframe: true,
    transparent: true,
    opacity: 0.35
  });

  for (const obs of obstacles) {
    if (obs.radius) {
      const geo = new THREE.CylinderGeometry(obs.radius, obs.radius, 2.4, 16);
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(obs.centerX || 0, 1.2, obs.centerZ || 0);
      mesh.name = `col_${obs.id}`;
      group.add(mesh);
    } else {
      const width = Math.max(0.1, obs.maxX - obs.minX);
      const depth = Math.max(0.1, obs.maxZ - obs.minZ);
      const height = 2.4;
      const geo = new THREE.BoxGeometry(width, height, depth);
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(
        (obs.minX + obs.maxX) / 2,
        height / 2,
        (obs.minZ + obs.maxZ) / 2
      );
      mesh.name = `col_${obs.id}`;
      group.add(mesh);
    }
  }

  if (AIRVIS_ASSETS[envKey]) {
    loadAirVisColliders(envKey, group);
  }

  return group;
}

function checkAirVisGridAndVoxel(px, pz, st, playerRadius) {
  // 1. Check GLB torso-height triangle density grid (requires >= 3 triangles in cell to ignore noise)
  if (st.meshLoaded && st.meshGrid) {
    const cell = st.gridCellSize;
    const minGx = Math.max(0, Math.floor((px - playerRadius - st.gridMinX) / cell));
    const maxGx = Math.min(st.gridCols - 1, Math.floor((px + playerRadius - st.gridMinX) / cell));
    const minGz = Math.max(0, Math.floor((pz - playerRadius - st.gridMinZ) / cell));
    const maxGz = Math.min(st.gridRows - 1, Math.floor((pz + playerRadius - st.gridMinZ) / cell));

    for (let gz = minGz; gz <= maxGz; gz++) {
      const rowOff = gz * st.gridCols;
      for (let gx = minGx; gx <= maxGx; gx++) {
        if (st.meshGrid[rowOff + gx] >= 3) {
          const cx = st.gridMinX + (gx + 0.5) * cell;
          const cz = st.gridMinZ + (gz + 0.5) * cell;
          if (Math.hypot(px - cx, pz - cz) < playerRadius + cell * 0.45) {
            return true;
          }
        }
      }
    }
  }

  // 2. Confirm solid obstacles via AirVis SVO at chest height (both 0.85m and 1.15m solid)
  if (st.voxelLoaded && st.svo) {
    const r = playerRadius * 0.75;
    for (let i = 0; i < 4; i++) {
      const ang = (i * Math.PI) / 2;
      const sx = px + Math.cos(ang) * r;
      const sz = pz + Math.sin(ang) * r;
      if (isAirVisVoxelSolid(st.svo, sx, 0.85, sz) && isAirVisVoxelSolid(st.svo, sx, 1.15, sz)) {
        return true;
      }
    }
  }

  return false;
}

/**
 * Evaluates whether candidate coordinates (px, pz) collide with any physical obstacle,
 * room wall, or loaded AirVis Mesh + Sparse Voxel Octree collider.
 * Supports soft-collision mode (when collisionEnabled is false, only room shell walls block).
 * @param {number} px - Candidate world X
 * @param {number} pz - Candidate world Z
 * @param {string} envKey - Active environment ('myfloor', 'studio', etc.)
 * @param {boolean} [collisionEnabled=true]
 * @param {number} [playerRadius=0.35]
 * @returns {boolean}
 */
export function checkPlayerCollision(px, pz, envKey, collisionEnabled = true, playerRadius = 0.35) {
  // 1. Open doorways bypass collision for seamless room transitions
  if (isInOpenDoorway(px, pz, envKey)) return false;

  const obstacles = ENV_OBSTACLES[envKey] || [];

  for (let i = 0; i < obstacles.length; i++) {
    const o = obstacles[i];
    // If collision is disabled by user, only outer structural perimeter walls remain solid
    if (!collisionEnabled && o.type !== 'wall') continue;

    if (o.radius) {
      const cx = o.centerX || 0;
      const cz = o.centerZ || 0;
      if (Math.hypot(px - cx, pz - cz) < o.radius + playerRadius) {
        return true;
      }
    } else {
      if (
        px >= o.minX - playerRadius && px <= o.maxX + playerRadius &&
        pz >= o.minZ - playerRadius && pz <= o.maxZ + playerRadius
      ) {
        return true;
      }
    }
  }

  // 2. AirVis Dual-Layer Mesh + Sparse Voxel Octree Collision (when collisionEnabled)
  if (collisionEnabled) {
    const st = _airvisState.get(envKey);
    if (st && (st.meshLoaded || st.voxelLoaded)) {
      if (checkAirVisGridAndVoxel(px, pz, st, playerRadius)) {
        return true;
      }
    }
  }

  return false;
}
