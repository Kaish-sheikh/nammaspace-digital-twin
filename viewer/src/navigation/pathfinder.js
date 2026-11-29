/**
 * NammaSpace 3D Digital Twin — Obstacle-Aware A* Grid Pathfinder & Spline Smoother
 * Challenge: IIT Bombay Techfest 2026–27 | Team Identifier: TM-F5DDFC6439C
 *
 * Implements:
 * - 8-Connected A* grid path planning with 0.25m resolution and 0.35m clearance margin
 * - Dual-orthogonal clearance checking to strictly prevent diagonal corner-cutting
 * - Spiral search unblocked snapping for blocked start/destination endpoints
 * - Greedy line-of-sight ray-cast string pulling to simplify raw grid steps
 * - Centripetal Catmull-Rom spline interpolation (elevated to Y = 0.045m to eliminate Z-fighting)
 * - Standardized walking metrics telemetry (1.3 m/s human walking speed)
 */

import * as THREE from 'three';
import { DEFAULT_CLEARANCE, isPointInAABB, isBlocked } from '../data/obstacles.js';

export { isPointInAABB, isBlocked };

export const DEFAULT_PATH_ELEVATION = 0.045; // Calibrated floor clearance (between 0.042m and 0.048m)
export const DEFAULT_WALKING_SPEED = 1.3;   // Standard walking velocity: 1.3 m/s

/**
 * Perform raycast collision check between two 2D/3D points against obstacle AABBs
 * @param {{x: number, z: number}} p1
 * @param {{x: number, z: number}} p2
 * @param {Array} obstacles
 * @param {number} [margin=DEFAULT_CLEARANCE]
 * @param {number} [stepSize=0.15]
 * @returns {boolean} True if obstructed, false if clear line of sight
 */
export function isCollision(p1, p2, obstacles, margin = DEFAULT_CLEARANCE, stepSize = 0.15) {
  const dist = Math.hypot(p2.x - p1.x, p2.z - p1.z);
  if (dist < 1e-4) return false;

  const steps = Math.ceil(dist / stepSize);
  for (let s = 1; s < steps; s++) {
    const t = s / steps;
    const testX = p1.x + (p2.x - p1.x) * t;
    const testZ = p1.z + (p2.z - p1.z) * t;
    if (isBlocked(testX, testZ, obstacles, margin)) {
      return true;
    }
  }
  return false;
}

/**
 * Calculate walking telemetry metrics from route points or total distance
 * Standard human indoor walking speed = 1.3 m/s
 * @param {Array|number} pointsOrDistance
 * @param {number} [speed=DEFAULT_WALKING_SPEED]
 * @returns {{distanceMeters: number, distance: number, walkSeconds: number, walkTimeSeconds: number, metricString: string}}
 */
export function calculateWalkMetrics(pointsOrDistance, speed = DEFAULT_WALKING_SPEED) {
  let distance = 0;

  if (typeof pointsOrDistance === 'number') {
    distance = Math.max(0, pointsOrDistance);
  } else if (Array.isArray(pointsOrDistance) && pointsOrDistance.length >= 2) {
    for (let i = 0; i < pointsOrDistance.length - 1; i++) {
      const p1 = pointsOrDistance[i];
      const p2 = pointsOrDistance[i + 1];
      const dx = p2.x - p1.x;
      const dz = p2.z - p1.z;
      distance += Math.hypot(dx, dz);
    }
  }

  const walkSeconds = Math.max(2, Math.round(distance / speed));
  const formattedDist = distance.toFixed(1);

  return {
    distanceMeters: Number(formattedDist),
    distance: Number(formattedDist),
    walkSeconds,
    walkTimeSeconds: walkSeconds,
    metricString: `${formattedDist}m • ~${walkSeconds}s walk`
  };
}

/**
 * Advanced A* Grid Pathfinding Engine with Line-of-Sight Smoothing & Catmull-Rom Spline
 * @param {{x: number, y?: number, z: number}} start - Player or camera position
 * @param {{x: number, y?: number, z: number}} target - Target or approach point
 * @param {Array} obstacles - Array of obstacle bounding boxes
 * @param {number} [roomBound=10] - Half-width room boundary
 * @param {number} [step=0.25] - Grid cell resolution in meters
 * @param {Object} [options={}] - Optional configuration
 * @returns {Array<THREE.Vector3>} Smooth spline points with .raw and .simplified metadata
 */
export function findAStarPath(start, target, obstacles = [], roomBound = 10, step = 0.25, options = {}) {
  const clearance = options.clearance ?? DEFAULT_CLEARANCE;
  const elevation = options.elevation ?? DEFAULT_PATH_ELEVATION;

  function toGrid(val) {
    return Math.round(val / step);
  }
  function toWorld(gridVal) {
    return gridVal * step;
  }

  let startCol = toGrid(start.x);
  let startRow = toGrid(start.z);
  let targetCol = toGrid(target.x);
  let targetRow = toGrid(target.z);

  // 1. Spiral snap if start point is inside obstacle clearance
  if (isBlocked(toWorld(startCol), toWorld(startRow), obstacles, clearance)) {
    let found = false;
    for (let r = 1; r <= 12; r++) {
      for (let dx = -r; dx <= r; dx++) {
        for (let dz = -r; dz <= r; dz++) {
          if (Math.abs(dx) !== r && Math.abs(dz) !== r) continue;
          if (!isBlocked(toWorld(startCol + dx), toWorld(startRow + dz), obstacles, clearance)) {
            startCol += dx;
            startRow += dz;
            found = true;
            break;
          }
        }
        if (found) break;
      }
      if (found) break;
    }
  }

  // 2. Spiral snap if target is inside an obstacle
  let targetWasSnapped = false;
  if (isBlocked(toWorld(targetCol), toWorld(targetRow), obstacles, clearance)) {
    targetWasSnapped = true;
    let found = false;
    for (let r = 1; r <= 12; r++) {
      for (let dx = -r; dx <= r; dx++) {
        for (let dz = -r; dz <= r; dz++) {
          if (Math.abs(dx) !== r && Math.abs(dz) !== r) continue;
          if (!isBlocked(toWorld(targetCol + dx), toWorld(targetRow + dz), obstacles, clearance)) {
            targetCol += dx;
            targetRow += dz;
            found = true;
            break;
          }
        }
        if (found) break;
      }
      if (found) break;
    }
  }

  const startKey = `${startCol},${startRow}`;
  const targetKey = `${targetCol},${targetRow}`;

  // Coincident identity path handling
  if (startKey === targetKey) {
    const identityPath = [
      new THREE.Vector3(start.x, elevation, start.z),
      new THREE.Vector3(target.x, elevation, target.z)
    ];
    identityPath.raw = identityPath;
    identityPath.simplified = identityPath;
    identityPath.smooth = identityPath;
    return options.returnObject ? { raw: identityPath, simplified: identityPath, smooth: identityPath } : identityPath;
  }

  // 3. A* Search Data Structures
  const openSet = new Map();
  const closedSet = new Set();
  const cameFrom = new Map();
  const gScore = new Map();
  const fScore = new Map();

  function heuristic(c, r) {
    return Math.hypot(c - targetCol, r - targetRow);
  }

  gScore.set(startKey, 0);
  fScore.set(startKey, heuristic(startCol, startRow));
  openSet.set(startKey, { col: startCol, row: startRow, f: fScore.get(startKey) });

  const maxIterations = 2500;
  let iterations = 0;

  // 8-Connected Grid Neighbors with Euclidean cost (1.0 vs 1.414)
  const neighbors = [
    { dc: 1, dr: 0, cost: 1.0 },
    { dc: -1, dr: 0, cost: 1.0 },
    { dc: 0, dr: 1, cost: 1.0 },
    { dc: 0, dr: -1, cost: 1.0 },
    { dc: 1, dr: 1, cost: 1.414 },
    { dc: -1, dr: 1, cost: 1.414 },
    { dc: 1, dr: -1, cost: 1.414 },
    { dc: -1, dr: -1, cost: 1.414 }
  ];

  let bestNodeKey = startKey;
  let minHeuristic = heuristic(startCol, startRow);

  while (openSet.size > 0 && iterations < maxIterations) {
    iterations++;

    let currentKey = null;
    let lowestF = Infinity;
    for (const [key, node] of openSet.entries()) {
      if (node.f < lowestF) {
        lowestF = node.f;
        currentKey = key;
      }
    }

    if (!currentKey) break;
    const current = openSet.get(currentKey);

    if (currentKey === targetKey) {
      bestNodeKey = currentKey;
      break;
    }

    const currentH = heuristic(current.col, current.row);
    if (currentH < minHeuristic) {
      minHeuristic = currentH;
      bestNodeKey = currentKey;
    }

    openSet.delete(currentKey);
    closedSet.add(currentKey);

    for (const n of neighbors) {
      const nc = current.col + n.dc;
      const nr = current.row + n.dr;
      const nKey = `${nc},${nr}`;

      if (closedSet.has(nKey)) continue;

      const wx = toWorld(nc);
      const wz = toWorld(nr);

      // Environment boundaries check
      if (typeof roomBound === 'object' && roomBound !== null) {
        if (wx < roomBound.minX || wx > roomBound.maxX || wz < roomBound.minZ || wz > roomBound.maxZ) continue;
      } else if (typeof roomBound === 'number') {
        if (Math.abs(wx) > roomBound || Math.abs(wz) > roomBound) continue;
      }

      // Obstacle clearance margin check
      if (isBlocked(wx, wz, obstacles, clearance)) continue;

      // Dual-orthogonal clearance: strictly prevent cutting diagonal corners
      if (n.dc !== 0 && n.dr !== 0) {
        if (
          isBlocked(toWorld(current.col + n.dc), toWorld(current.row), obstacles, clearance) ||
          isBlocked(toWorld(current.col), toWorld(current.row + n.dr), obstacles, clearance)
        ) {
          continue;
        }
      }

      const tentativeG = (gScore.get(currentKey) || 0) + n.cost;
      const existingG = gScore.get(nKey) ?? Infinity;

      if (tentativeG < existingG) {
        cameFrom.set(nKey, currentKey);
        gScore.set(nKey, tentativeG);
        const f = tentativeG + heuristic(nc, nr);
        fScore.set(nKey, f);
        openSet.set(nKey, { col: nc, row: nr, f });
      }
    }
  }

  // 4. Reconstruct Raw Path
  const rawPath = [];
  let curr = bestNodeKey;
  while (curr) {
    const [c, r] = curr.split(',').map(Number);
    rawPath.push(new THREE.Vector3(toWorld(c), elevation, toWorld(r)));
    curr = cameFrom.get(curr);
  }
  rawPath.reverse();

  if (rawPath.length <= 1) {
    const fallback = [
      new THREE.Vector3(start.x, elevation, start.z),
      new THREE.Vector3(target.x, elevation, target.z)
    ];
    fallback.raw = fallback;
    fallback.simplified = fallback;
    fallback.smooth = fallback;
    return options.returnObject ? { raw: fallback, simplified: fallback, smooth: fallback } : fallback;
  }

  // Anchor start point if unobstructed
  if (!isBlocked(start.x, start.z, obstacles, clearance)) {
    rawPath[0].set(start.x, elevation, start.z);
  }

  // Anchor target point if unobstructed (and not snapped)
  if (!targetWasSnapped && !isBlocked(target.x, target.z, obstacles, clearance)) {
    rawPath[rawPath.length - 1].set(target.x, elevation, target.z);
  }

  // 5. Greedy Line-of-Sight Ray-Cast String Pulling (Simplification)
  const simplified = [rawPath[0]];
  let lastIdx = 0;

  while (lastIdx < rawPath.length - 1) {
    let nextIdx = lastIdx + 1;
    for (let testIdx = rawPath.length - 1; testIdx > lastIdx; testIdx--) {
      let hasCol = false;
      const p1 = rawPath[lastIdx];
      const p2 = rawPath[testIdx];
      const dist = p1.distanceTo(p2);
      const steps = Math.ceil(dist / 0.15);

      for (let s = 1; s < steps; s++) {
        const tx = p1.x + (p2.x - p1.x) * (s / steps);
        const tz = p1.z + (p2.z - p1.z) * (s / steps);
        if (isBlocked(tx, tz, obstacles, clearance)) {
          hasCol = true;
          break;
        }
      }

      if (!hasCol) {
        nextIdx = testIdx;
        break;
      }
    }

    if (nextIdx === lastIdx) nextIdx = lastIdx + 1;
    simplified.push(rawPath[nextIdx]);
    lastIdx = nextIdx;
  }

  // 6. Centripetal Catmull-Rom Spline Generation
  let smoothPoints;
  if (simplified.length >= 2) {
    const curve = new THREE.CatmullRomCurve3(simplified, false, 'centripetal', 0.5);
    const count = Math.max(30, Math.floor(simplified.length * 15));
    smoothPoints = curve.getPoints(count);
    // Ensure smooth vertical elevation calibration
    for (let i = 0; i < smoothPoints.length; i++) {
      smoothPoints[i].y = elevation;
    }
  } else {
    smoothPoints = simplified.slice();
  }

  // Dual API support: smoothPoints behaves as an Array AND provides .raw / .simplified
  smoothPoints.raw = rawPath;
  smoothPoints.simplified = simplified;
  smoothPoints.smooth = smoothPoints;

  if (options.returnObject) {
    return {
      raw: rawPath,
      simplified,
      smooth: smoothPoints
    };
  }

  return smoothPoints;
}
