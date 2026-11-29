import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {
  ROOM_BOUNDARIES,
  ENV_OBSTACLES,
  ENVIRONMENT_WALKABLE_BOUNDS,
  POI_APPROACH_POINTS,
  isBlocked
} from '../src/data/obstacles.js';
import { FLOOR_PLANS, getFloorPlan, getZoneAtPoint } from '../src/data/floorplans.js';
import { NAMMASPACE_POIS } from '../src/data/pois.js';
import { findAStarPath } from '../src/navigation/pathfinder.js';
import { resolvePlayerCollision } from '../src/navigation/voxelCollider.js';

test('apartment configuration & geometry sanity', () => {
  assert(ROOM_BOUNDARIES.apartment, 'ROOM_BOUNDARIES.apartment must exist');
  assert(ENV_OBSTACLES.apartment && ENV_OBSTACLES.apartment.length >= 7, 'Expected >=7 obstacles in apartment');
  assert(FLOOR_PLANS.apartment, 'FLOOR_PLANS.apartment must exist');
  assert(FLOOR_PLANS.apartment.zones.length >= 4, 'Expected >=4 zones in apartment floorplan');
  assert(NAMMASPACE_POIS.apartment && NAMMASPACE_POIS.apartment.length >= 4, 'Expected >=4 POIs in apartment');
  assert(ENVIRONMENT_WALKABLE_BOUNDS.apartment, 'Walkable bounds must exist for apartment');
});

test('apartment spawn and approach points are completely unblocked', () => {
  const obstacles = ENV_OBSTACLES.apartment;
  const spawn = { x: 1.80, z: -1.80 };
  assert(!isBlocked(spawn.x, spawn.z, obstacles, 0.28), 'Apartment spawn point must not be inside obstacle');

  const pois = NAMMASPACE_POIS.apartment;
  for (const poi of pois) {
    const approach = POI_APPROACH_POINTS[poi.id];
    assert(approach, `POI ${poi.id} must have approach point registered`);
    assert(!isBlocked(approach.x, approach.z, obstacles, 0.25), `Approach point for ${poi.id} (${approach.x}, ${approach.z}) is blocked!`);
  }
});

test('apartment floorplan zones identify key coordinates accurately', () => {
  const foyerZone = getZoneAtPoint(1.85, -1.3, 'apartment');
  assert(foyerZone && foyerZone.id === 'zone_apartment_foyer', `Expected foyer zone, got ${foyerZone?.id}`);

  const livingZone = getZoneAtPoint(-0.7, 3.2, 'apartment');
  assert(livingZone && livingZone.id === 'zone_apartment_living', `Expected living zone, got ${livingZone?.id}`);

  const bedZone = getZoneAtPoint(3.8, 3.2, 'apartment');
  assert(bedZone && bedZone.id === 'zone_apartment_bedroom', `Expected bedroom zone, got ${bedZone?.id}`);

  const kitZone = getZoneAtPoint(1.2, -4.5, 'apartment');
  assert(kitZone && kitZone.id === 'zone_apartment_kitchen', `Expected kitchen zone, got ${kitZone?.id}`);

  const studyZone = getZoneAtPoint(-5.2, 2.5, 'apartment');
  assert(studyZone && studyZone.id === 'zone_apartment_study', `Expected study zone, got ${studyZone?.id}`);
});

test('apartment A* pathfinding routes cleanly between rooms without clipping', () => {
  const obstacles = ENV_OBSTACLES.apartment;
  const bounds = ENVIRONMENT_WALKABLE_BOUNDS.apartment;

  const start = new THREE.Vector3(1.80, 0.04, -1.80); // Foyer
  const targetLiving = new THREE.Vector3(-0.50, 0.04, 2.50); // Living approach
  const path = findAStarPath(start, targetLiving, obstacles, bounds, 0.25);

  assert(path.length >= 2, `Expected path length >= 2, got ${path.length}`);
  for (const pt of path) {
    assert(!isBlocked(pt.x, pt.z, obstacles, 0.20), `A* path point (${pt.x.toFixed(2)}, ${pt.z.toFixed(2)}) penetrates obstacle!`);
  }
});

test('apartment wall-sliding prevents escaping outer boundary', () => {
  const obstacles = ENV_OBSTACLES.apartment;
  const bounds = ENVIRONMENT_WALKABLE_BOUNDS.apartment;

  // Walk forward into north wall from safe interior distance
  const pos = { x: 0.0, z: -4.5 };
  const moveDelta = { x: 0.0, z: -1.8 }; // attempts to reach z: -6.3 beyond north wall
  const resolved = resolvePlayerCollision(pos.x, pos.z, moveDelta.x, moveDelta.z, 'apartment', true, 0.28);

  assert(resolved.z >= bounds.minZ, `Player escaped past north boundary: ${resolved.z} < ${bounds.minZ}`);
  assert(resolved.z > -5.8, `Player penetrated into wall geometry: ${resolved.z} <= -5.8`);
});
