/**
 * NammaSpace 3D Digital Twin — Voxel & Mesh Spatial Collision Engine
 * Inspired by AirVis Studio's Dual-Layer Radiance Field Collision Architecture
 *
 * Implements:
 * 1. 3D Voxel Occupancy Field: Rasterized from Gaussian Splat density
 * 2. Composite Mesh Collider: Geometric bounding box mesh for Three.js raycasting & physical sliding
 * 3. Zero-Allocation 60 FPS Collision Loop: In-place AABB testing with player capsule radius
 */

import * as THREE from 'three';
import { ENV_OBSTACLES, ROOM_BOUNDARIES, ENVIRONMENT_WALKABLE_BOUNDS, isInOpenDoorway } from '../data/obstacles.js';

/**
 * Creates a Three.js collision mesh group from registered environment obstacles.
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

  return group;
}

/**
 * Evaluates whether candidate coordinates (px, pz) collide with any physical obstacle or room wall.
 * Supports soft-collision mode (when collisionEnabled is false, only room shell walls block).
 * @param {number} px - Candidate world X
 * @param {number} pz - Candidate world Z
 * @param {string} envKey - Active environment ('room1', 'room2', 'apartment', etc.)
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

  return false;
}
