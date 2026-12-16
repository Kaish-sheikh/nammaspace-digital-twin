import assert from 'node:assert/strict';
import { computeMeasurementMetrics } from '../src/ui/measureTool.js';
import { registerVenueBundle } from '../src/data/venueLoader.js';
import { applyClarificationToSceneState } from '../src/ui/spatialDoubtModal.js';
import { getObstacles, getWalkableBounds, getRoomBoundary, isInOpenDoorway } from '../src/data/obstacles.js';
import { getAllPois } from '../src/data/pois.js';
import { getFloorPlan } from '../src/data/floorplans.js';

// 1. Test 3D ruler metric math (10cm x 20cm door/object verification)
{
  const m10 = computeMeasurementMetrics({ x: 0, y: 0, z: 0 }, { x: 0.10, y: 0, z: 0 });
  assert.ok(Math.abs(m10.totalMeters - 0.10) < 1e-6);
  assert.equal(m10.formattedTotal, '10.0 cm');

  const mDoor = computeMeasurementMetrics({ x: 1.0, y: 0.0, z: 2.0 }, { x: 1.90, y: 2.10, z: 2.0 });
  assert.ok(Math.abs(mDoor.horizontalMeters - 0.90) < 1e-6);
  assert.ok(Math.abs(mDoor.verticalMeters - 2.10) < 1e-6);
  assert.ok(mDoor.formattedBreakdown.includes('90.0 cm'));
  assert.ok(mDoor.formattedBreakdown.includes('2.100 m'));
}

// 2. Test Dynamic Round 3 Venue Bundle Registration
{
  const ENV_CONFIGS = {};
  const ENV_POIS = {};
  const bundle = {
    name: 'IITB LHC 101',
    path: '/venues/lhc_101/model.ksplat',
    walkableBounds: { minX: -5, maxX: 5, minZ: -4, maxZ: 4 },
    roomBoundary: { id: 'lhc_shell', name: 'LHC', minX: -5, maxX: 5, minZ: -4, maxZ: 4, doorways: [] },
    obstacles: [{ id: 'obs_1', name: 'Podium', minX: 1, maxX: 2, minZ: 1, maxZ: 2, type: 'wall' }],
    pois: [{ id: 'seg_01', title: 'Lecture Stage', category: 'room', badge: 'LHC', roomName: 'Hall 101', pos: { x: 0, y: 0.9, z: -2 }, color: 0x3b82f6 }],
    floorplan: { bounds: { minX: -5, maxX: 5, minZ: -4, maxZ: 4 }, zones: [], walls: [], furniture: [] }
  };

  registerVenueBundle('lhc_101', bundle, { ENV_CONFIGS, ENV_POIS });

  assert.equal(ENV_CONFIGS.lhc_101.name, 'IITB LHC 101');
  assert.equal(ENV_POIS.lhc_101.length, 1);
  assert.equal(getAllPois('lhc_101').length, 1);
  assert.equal(getObstacles('lhc_101').length, 1);
  assert.equal(getWalkableBounds('lhc_101').maxX, 5);
  assert.equal(getRoomBoundary('lhc_101').id, 'lhc_shell');
  assert.equal(getFloorPlan('lhc_101').bounds.maxZ, 4);

  // 3. Test Three.js Scene State Injection from Local AI Clarification Modal
  const scaleRes = applyClarificationToSceneState(
    { question_id: 'q_scale', category: 'scale_ambiguity', baselineMeters: 1.0 },
    { numeric_value: 200, unit: 'cm' },
    { envKey: 'lhc_101', ENV_CONFIGS }
  );
  assert.equal(scaleRes.applied, true);
  assert.ok(Math.abs(ENV_CONFIGS.lhc_101.scale.x - 2.0) < 1e-6);

  const doorRes = applyClarificationToSceneState(
    { question_id: 'q_door', category: 'doorway_connection' },
    { choice_id: 'confirm_connected', x: 2.0, z: 3.0 },
    { envKey: 'lhc_101', ENV_CONFIGS }
  );
  assert.equal(doorRes.applied, true);
  assert.equal(isInOpenDoorway(2.0, 3.0, 'lhc_101'), true);
}

console.log('✓ All Round 3 measureTool, venueLoader, and spatialDoubtModal tests passed.');
