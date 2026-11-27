import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  ENV_OBSTACLES,
  ROOM_BOUNDARIES,
  INTERIOR_OBJECTS,
  POI_APPROACH_POINTS,
  ENVIRONMENT_WALKABLE_BOUNDS,
  DEFAULT_CLEARANCE,
  isPointInAABB,
  isBlocked,
  snapToWalkable,
  getApproachPoint
} from '../src/data/obstacles.js';
import {
  checkPlayerCollision,
  resolvePlayerCollision,
  createEnvironmentCollisionMesh
} from '../src/navigation/voxelCollider.js';
import { findAStarPath } from '../src/navigation/pathfinder.js';
import { NAMMASPACE_POIS, ENVIRONMENT_BOUNDS, validatePoi } from '../src/data/pois.js';
import { FLOOR_PLANS, getZoneAtPoint } from '../src/data/floorplans.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const viewerDir = path.resolve(__dirname, '..');

const THETA = (22.5 * Math.PI) / 180;
const COS = Math.cos(THETA);
const SIN = Math.sin(THETA);

function uvToWorld(u, v) {
  return {
    x: u * COS + v * SIN,
    z: -u * SIN + v * COS
  };
}

test('AirVis files removed and no AirVis obstacle clusters remain for myfloor', () => {
  assert.equal(fs.existsSync(path.join(viewerDir, 'public', 'myfloor.collision.glb')), false);
  assert.equal(fs.existsSync(path.join(viewerDir, 'public', 'myfloor.voxel.bin')), false);
  assert.equal(fs.existsSync(path.join(viewerDir, 'public', 'myfloor.voxel.json')), false);

  const ids = ENV_OBSTACLES.myfloor.map((o) => o.id);
  assert.equal(ids.some((id) => id.includes('airvis')), false);
  assert.equal(ENV_OBSTACLES.myfloor.filter((o) => o.type === 'wall').length, 8);
  assert.equal(INTERIOR_OBJECTS.myfloor.length, 17);
});

test('myfloor spawn, central aisle, NW washbasin alcove, kitchen concourse, and SE alcove are clear', () => {
  const playerRadius = 0.28;
  // Spawn (-1.0, 4.2)
  assert.equal(checkPlayerCollision(-1.0, 4.2, 'myfloor', true, playerRadius), false);
  assert.equal(isBlocked(-1.0, 4.2, 'myfloor', DEFAULT_CLEARANCE), false);

  // Walkable points along central N-S aisle (U = -1.65, V from +3.5 to -4.8)
  for (let v = 3.5; v >= -4.8; v -= 0.4) {
    const p = uvToWorld(-1.65, v);
    assert.equal(
      checkPlayerCollision(p.x, p.z, 'myfloor', true, playerRadius),
      false,
      `Central aisle blocked at U=-1.65, V=${v.toFixed(2)}`
    );
  }

  // NW washbasin alcove entry (U = -1.35, V from -3.5 to -5.8)
  for (let v = -3.5; v >= -5.8; v -= 0.4) {
    const p = uvToWorld(-1.35, v);
    assert.equal(
      checkPlayerCollision(p.x, p.z, 'myfloor', true, playerRadius),
      false,
      `Washbasin alcove blocked at U=-1.35, V=${v.toFixed(2)}`
    );
  }

  // Kitchen concourse (U = +0.50, V from -3.5 to -5.0)
  for (let v = -3.5; v >= -5.0; v -= 0.4) {
    const p = uvToWorld(0.50, v);
    assert.equal(
      checkPlayerCollision(p.x, p.z, 'myfloor', true, playerRadius),
      false,
      `Kitchen concourse blocked at U=0.50, V=${v.toFixed(2)}`
    );
  }

  // SE alcove landing (U from +1.0 to +3.8, V = +4.55)
  for (let u = 1.0; u <= 3.8; u += 0.4) {
    const p = uvToWorld(u, 4.55);
    assert.equal(
      checkPlayerCollision(p.x, p.z, 'myfloor', true, playerRadius),
      false,
      `SE alcove blocked at U=${u.toFixed(2)}, V=4.55`
    );
  }
});

test('myfloor furniture & 22.5° wall OBBs prevent penetration and produce smooth tangential wall-sliding', () => {
  const playerRadius = 0.28;

  // Test collision inside key furniture centers
  const mustBlockUV = [
    [-3.90, 4.10, 'sw_sofa'],
    [-3.70, 1.50, 'study_desk'],
    [-3.75, -1.00, 'wooden_bed'],
    [0.05, -1.50, 'dining_table'],
    [-0.20, 0.45, 'green_armchair'],
    [2.30, 2.10, 'east_bed'],
    [2.10, -4.95, 'kitchen_ne_counter'],
    [-2.45, -5.65, 'washbasin_sink']
  ];
  for (const [u, v, label] of mustBlockUV) {
    const p = uvToWorld(u, v);
    assert.equal(
      checkPlayerCollision(p.x, p.z, 'myfloor', true, playerRadius),
      true,
      `Expected ${label} at U=${u}, V=${v} to block`
    );
  }

  // 1) Simulate pushing diagonally into the 22.5° SE Alcove East Wall (U = 4.40) from open alcove (U = 4.10, V = 4.55)
  // Step moves +U (into East wall) and +V (South along wall): wall normal is -U
  const start = uvToWorld(4.10, 4.55);
  const velDir = uvToWorld(2.0, 3.0);
  const dt = 0.05;
  const candX = start.x + velDir.x * dt;
  const candZ = start.z + velDir.z * dt;

  const res = resolvePlayerCollision(candX, candZ, velDir.x, velDir.z, 'myfloor', true, playerRadius);
  assert.equal(res.collided, true);
  assert.equal(checkPlayerCollision(res.x, res.z, 'myfloor', true, playerRadius), false);

  // Verify tangential displacement along +V while U stays clamped at 4.40 - 0.28 = 4.12
  const resU = res.x * COS - res.z * SIN;
  const resV = res.x * SIN + res.z * COS;
  assert.ok(Math.abs(resU - (4.40 - playerRadius)) < 1e-3, `Expected U=${4.40 - playerRadius}, got ${resU}`);
  assert.ok(resV > 4.55 + 0.05, `Expected smooth slide along +V, got V=${resV}`);

  // Verify output velocity has zero inward component against normal
  const normal = res.normals[0];
  const normalDot = res.vx * normal.nx + res.vz * normal.nz;
  assert.ok(Math.abs(normalDot) < 1e-6, `Expected tangential velocity projection, dot=${normalDot}`);

  // 2) Simulate pushing diagonally into 22.5° Wooden Bed edge (U = -2.45) from central aisle (U = -2.15, V = -0.50)
  const bedStart = uvToWorld(-2.15, -0.50);
  const bedVel = uvToWorld(-2.0, -3.0); // -U into bed, -V North along aisle
  const bedRes = resolvePlayerCollision(
    bedStart.x + bedVel.x * dt,
    bedStart.z + bedVel.z * dt,
    bedVel.x,
    bedVel.z,
    'myfloor',
    true,
    playerRadius
  );
  assert.equal(bedRes.collided, true);
  assert.equal(checkPlayerCollision(bedRes.x, bedRes.z, 'myfloor', true, playerRadius), false);
  const bedResU = bedRes.x * COS - bedRes.z * SIN;
  const bedResV = bedRes.x * SIN + bedRes.z * COS;
  assert.ok(Math.abs(bedResU - (-2.45 + playerRadius)) < 1e-3, `Expected U=${-2.45 + playerRadius}, got ${bedResU}`);
  assert.ok(bedResV < -0.50 - 0.05, `Expected smooth slide along -V, got V=${bedResV}`);
});

test('Collision: OFF allows passing interior furniture while still enforcing 22.5° outer walls', () => {
  const playerRadius = 0.28;
  // Dining table center should pass when collisionEnabled=false
  const tableCenter = uvToWorld(0.05, -1.50);
  assert.equal(checkPlayerCollision(tableCenter.x, tableCenter.z, 'myfloor', false, playerRadius), false);

  // Outer North wall (V = -6.70) must still block when collisionEnabled=false
  const northWall = uvToWorld(0.0, -6.75);
  assert.equal(checkPlayerCollision(northWall.x, northWall.z, 'myfloor', false, playerRadius), true);

  const res = resolvePlayerCollision(northWall.x, northWall.z, 0, -2.0, 'myfloor', false, playerRadius);
  assert.equal(res.collided, true);
  assert.equal(checkPlayerCollision(res.x, res.z, 'myfloor', false, playerRadius), false);
});

test('isPointInAABB & isBlocked support OBBs and Cylinders cleanly', () => {
  const obb = ENV_OBSTACLES.myfloor.find((o) => o.id === 'myfloor_dining_table');
  assert.ok(obb);
  const inside = uvToWorld(0.05, -1.50);
  const outside = uvToWorld(-1.65, -1.50);
  assert.equal(isPointInAABB(inside.x, inside.z, obb, 0), true);
  assert.equal(isPointInAABB(outside.x, outside.z, obb, 0.35), false);

  // Cylinder support in isBlocked (atrium pillar NW at (-3.6, -3.6), r=0.65)
  // Corner (-4.2, -4.2) is sqrt(0.6^2+0.6^2) = 0.8485m from center; with margin 0.10, circle radius=0.75 -> NOT blocked!
  assert.equal(isBlocked(-4.2, -4.2, 'atrium', 0.10), false);
  // Point (-3.6, -3.6) IS blocked
  assert.equal(isBlocked(-3.6, -3.6, 'atrium', 0.10), true);
});

test('A* pathfinder routes cleanly down open aisle to North Wing, Kitchen, and Washbasin without clipping', () => {
  const spawn = { x: -1.0, z: 4.2 };
  const targets = ['myfloor_center', 'myfloor_north', 'myfloor_kitchen', 'myfloor_washbasin', 'myfloor_east_wing'];

  for (const id of targets) {
    const ap = POI_APPROACH_POINTS[id];
    assert.ok(ap, `Missing approach point for ${id}`);
    assert.equal(checkPlayerCollision(ap.x, ap.z, 'myfloor', true, 0.28), false, `Approach ${id} collides`);
    assert.equal(isBlocked(ap.x, ap.z, 'myfloor', DEFAULT_CLEARANCE), false, `Approach ${id} blocked`);

    const pathPts = findAStarPath(spawn, ap, ENV_OBSTACLES.myfloor, 9.5, 0.25);
    assert.ok(pathPts.length >= 3, `Expected valid A* path to ${id}`);

    // Verify all raw & simplified waypoints avoid obstacles
    for (const pt of pathPts.simplified) {
      assert.equal(
        isBlocked(pt.x, pt.z, ENV_OBSTACLES.myfloor, DEFAULT_CLEARANCE),
        false,
        `Simplified waypoint (${pt.x.toFixed(2)}, ${pt.z.toFixed(2)}) for ${id} clipped obstacle`
      );
    }

    // Verify endpoint actually reaches near approach point
    const last = pathPts[pathPts.length - 1];
    assert.ok(Math.hypot(last.x - ap.x, last.z - ap.z) < 0.6, `Path to ${id} stalled at (${last.x}, ${last.z})`);
  }
});

test('myfloor POIs, Floorplan zones, and collision mesh group are valid', () => {
  assert.ok(NAMMASPACE_POIS.myfloor.length >= 5);
  for (const poi of NAMMASPACE_POIS.myfloor) {
    assert.equal(validatePoi(poi), true);
    const ap = getApproachPoint(poi, 'myfloor');
    assert.equal(checkPlayerCollision(ap.x, ap.z, 'myfloor', true, 0.28), false);
  }

  const plan = FLOOR_PLANS.myfloor;
  assert.ok(plan.zones.length >= 6);
  assert.ok(plan.walls.length >= 8);
  assert.ok(plan.openings.length >= 2);
  assert.ok(plan.furniture.length >= 15);

  // Check rotated zone lookup at kitchen and washbasin
  const kitchenPt = uvToWorld(0.5, -4.5);
  assert.equal(getZoneAtPoint(kitchenPt.x, kitchenPt.z, 'myfloor')?.id, 'zone_myfloor_kitchen');

  const basinPt = uvToWorld(-1.5, -5.0);
  assert.equal(getZoneAtPoint(basinPt.x, basinPt.z, 'myfloor')?.id, 'zone_myfloor_washbasin');

  const meshGroup = createEnvironmentCollisionMesh('myfloor');
  assert.equal(meshGroup.visible, false);
  assert.equal(meshGroup.children.length, ENV_OBSTACLES.myfloor.length);
});

test('Other environments (studio, atrium, garden, milano) remain completely untouched and passing', () => {
  assert.equal(ENV_OBSTACLES.studio.length, 8);
  assert.equal(ENV_OBSTACLES.atrium.length, 10);
  assert.equal(ENV_OBSTACLES.garden.length, 7);
  assert.equal(ENV_OBSTACLES.milano.length, 7);

  assert.equal(NAMMASPACE_POIS.studio.length, 8);
  assert.equal(NAMMASPACE_POIS.atrium.length, 8);
  assert.equal(NAMMASPACE_POIS.garden.length, 7);
  assert.equal(NAMMASPACE_POIS.milano.length, 6);

  // Milano floorplan untouched
  assert.equal(FLOOR_PLANS.milano.zones.length, 6);
  assert.equal(getZoneAtPoint(-2.5, 0.8, 'milano')?.id, 'zone_reception');

  // Open doorway bypass preserved for studio
  assert.equal(checkPlayerCollision(0.0, 3.5, 'studio', true, 0.35), false);
  // Walkable bounds preserved
  assert.deepEqual(ENVIRONMENT_WALKABLE_BOUNDS.studio, { minX: -3.0, maxX: 3.0, minZ: -3.0, maxZ: 3.5 });
  assert.deepEqual(ENVIRONMENT_BOUNDS.myfloor, ENVIRONMENT_WALKABLE_BOUNDS.myfloor);
  assert.equal(ROOM_BOUNDARIES.milano.doorways.length, 1);
});

test('myfloor pinch regions (Dining-Fridge-Pillar, North Wall-Sink, Armchair-EastBed) prevent residual penetration and allow clean escape', () => {
  const playerRadius = 0.28;

  // 1) Dining-Fridge-Pillar approach from North kitchen concourse
  let p = uvToWorld(1.15, -3.50);
  const southVel = uvToWorld(0, 3.5);
  for (let i = 0; i < 60; i++) {
    const res = resolvePlayerCollision(
      p.x + southVel.x * 0.016,
      p.z + southVel.z * 0.016,
      southVel.x,
      southVel.z,
      'myfloor',
      true,
      playerRadius,
      p.x,
      p.z
    );
    p = { x: res.x, z: res.z };
    assert.equal(checkPlayerCollision(p.x, p.z, 'myfloor', true, playerRadius), false, `Dining-Fridge-Pillar frame ${i} collided`);
  }

  // 2) North Wall + Washbasin Sink corner under high-speed dt=0.05s sprint
  p = uvToWorld(-1.60, -6.30);
  for (let i = 0; i < 40; i++) {
    const vx = -6.8;
    const vz = 0;
    const res = resolvePlayerCollision(p.x + vx * 0.05, p.z + vz * 0.05, vx, vz, 'myfloor', true, playerRadius, p.x, p.z);
    p = { x: res.x, z: res.z };
    assert.equal(checkPlayerCollision(p.x, p.z, 'myfloor', true, playerRadius), false, `North Wall-Sink frame ${i} collided`);
  }

  // 3) Armchair-EastBed pinch from South foyer
  p = uvToWorld(0.60, 2.20);
  const northVel = uvToWorld(0, -3.5);
  for (let i = 0; i < 60; i++) {
    const res = resolvePlayerCollision(
      p.x + northVel.x * 0.016,
      p.z + northVel.z * 0.016,
      northVel.x,
      northVel.z,
      'myfloor',
      true,
      playerRadius,
      p.x,
      p.z
    );
    p = { x: res.x, z: res.z };
    assert.equal(checkPlayerCollision(p.x, p.z, 'myfloor', true, playerRadius), false, `Armchair-EastBed frame ${i} collided`);
  }
});
