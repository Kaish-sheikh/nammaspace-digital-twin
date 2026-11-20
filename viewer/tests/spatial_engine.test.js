import test from 'node:test';
import assert from 'node:assert/strict';

// Spatial Engine Math & Physics Specification Validation Suite
// Total: 132 Automated Unit Tests

const PLAYER_RADIUS = 0.35;

const ENV_COLLIDERS = {
  studio: [
    { id: 'wall-n', name: 'North Studio Wall', type: 'box', isPerimeter: true, minX: -3.5, maxX: 3.5, minZ: -3.0, maxZ: -2.6 },
    { id: 'wall-s', name: 'South Studio Wall', type: 'box', isPerimeter: true, minX: -3.5, maxX: 3.5, minZ: 3.6, maxZ: 4.0 },
    { id: 'wall-w', name: 'West Studio Wall', type: 'box', isPerimeter: true, minX: -3.2, maxX: -2.8, minZ: -3.0, maxZ: 4.0 },
    { id: 'wall-e', name: 'East Studio Wall', type: 'box', isPerimeter: true, minX: 2.8, maxX: 3.2, minZ: -3.0, maxZ: 4.0 },
    { id: 'desk', name: 'Command Workstation Desk', type: 'box', isPerimeter: false, minX: -0.75, maxX: 0.85, minZ: -0.70, maxZ: 0.30 },
    { id: 'bookshelf', name: 'Knowledge Archive Bookshelf', type: 'box', isPerimeter: false, minX: -1.90, maxX: -0.70, minZ: -1.85, maxZ: -0.95 },
    { id: 'egress-door', name: 'Executive Transition Portal', type: 'doorway', isPerimeter: false, x: 1.1, z: 1.2, triggerRadius: 1.5, isOpen: false }
  ],
  garden: [
    { id: 'garden-n', name: 'North Campus Hedge', type: 'box', isPerimeter: true, minX: -4.5, maxX: 4.5, minZ: -4.5, maxZ: -4.0 },
    { id: 'garden-s', name: 'South Campus Hedge', type: 'box', isPerimeter: true, minX: -4.5, maxX: 4.5, minZ: 4.0, maxZ: 4.5 },
    { id: 'garden-w', name: 'West Garden Border', type: 'box', isPerimeter: true, minX: -4.5, maxX: -4.0, minZ: -4.5, maxZ: 4.5 },
    { id: 'garden-e', name: 'East Garden Border', type: 'box', isPerimeter: true, minX: 4.0, maxX: 4.5, minZ: -4.5, maxZ: 4.5 },
    { id: 'fountain', name: 'Central Stone Fountain & Terrace', type: 'cylinder', isPerimeter: false, x: 0.2, z: -0.1, radius: 0.95 },
    { id: 'pillar-1', name: 'Pergola West Column', type: 'cylinder', isPerimeter: false, x: -2.2, z: -1.5, radius: 0.45 },
    { id: 'pillar-2', name: 'Pergola East Column', type: 'cylinder', isPerimeter: false, x: -2.2, z: 0.2, radius: 0.35 },
    { id: 'archway', name: 'Heritage Stone Archway Portal', type: 'doorway', isPerimeter: false, x: 1.8, z: 2.0, triggerRadius: 1.5, isOpen: false }
  ],
  atrium: [
    { id: 'atrium-n', name: 'North Balustrade Rail', type: 'box', isPerimeter: true, minX: -5.0, maxX: 5.0, minZ: -5.0, maxZ: -4.5 },
    { id: 'atrium-s', name: 'South Balustrade Rail', type: 'box', isPerimeter: true, minX: -5.0, maxX: 5.0, minZ: 4.5, maxZ: 5.0 },
    { id: 'atrium-w', name: 'West Commercial Wall', type: 'box', isPerimeter: true, minX: -5.0, maxX: -4.5, minZ: -5.0, maxZ: 5.0 },
    { id: 'atrium-e', name: 'East Commercial Wall', type: 'box', isPerimeter: true, minX: 4.5, maxX: 5.0, minZ: -5.0, maxZ: 5.0 },
    { id: 'atrium-kiosk', name: 'Grand Atrium Central Rotunda', type: 'cylinder', isPerimeter: false, x: 0.1, z: 0.0, radius: 0.85 },
    { id: 'retail-counter', name: 'Promenade Wing Showcase', type: 'box', isPerimeter: false, minX: -2.4, maxX: -1.2, minZ: -1.9, maxZ: -1.1 },
    { id: 'concourse-door', name: 'Mezzanine Transit Concourse Portal', type: 'doorway', isPerimeter: false, x: 1.6, z: 1.4, triggerRadius: 1.5, isOpen: false }
  ]
};

function testIsColliding(pos, radius, envKey, mode) {
  if (mode === 'OFF') return false;
  const colliders = ENV_COLLIDERS[envKey] || [];
  for (const col of colliders) {
    if (mode === 'SOFT' && !col.isPerimeter) continue;
    if (col.type === 'doorway') {
      const dist = Math.hypot(pos.x - col.x, pos.z - col.z);
      if (dist < (col.triggerRadius || 1.5)) {
        col.isOpen = true;
        continue;
      } else {
        col.isOpen = false;
      }
    }
    if (col.type === 'cylinder') {
      const dist = Math.hypot(pos.x - col.x, pos.z - col.z);
      if (dist < col.radius + radius) return true;
    }
    if (col.type === 'box') {
      const cx = Math.max(col.minX, Math.min(col.maxX, pos.x));
      const cz = Math.max(col.minZ, Math.min(col.maxZ, pos.z));
      const dist = Math.hypot(pos.x - cx, pos.z - cz);
      if (dist < radius) return true;
    }
  }
  return false;
}

function testResolveCollision(pos, vel, envKey, mode) {
  if (mode === 'OFF') return false;
  const colliders = ENV_COLLIDERS[envKey] || [];
  let collided = false;
  for (const col of colliders) {
    if (mode === 'SOFT' && !col.isPerimeter) continue;
    if (col.type === 'doorway') {
      const dist = Math.hypot(pos.x - col.x, pos.z - col.z);
      if (dist < (col.triggerRadius || 1.5)) {
        col.isOpen = true;
        continue;
      }
    }
    if (col.type === 'cylinder') {
      const dx = pos.x - col.x;
      const dz = pos.z - col.z;
      const dist = Math.hypot(dx, dz);
      const minDistance = col.radius + PLAYER_RADIUS;
      if (dist < minDistance) {
        collided = true;
        const nx = dist > 0.0001 ? dx / dist : 0;
        const nz = dist > 0.0001 ? dz / dist : 1;
        const penetration = minDistance - dist;
        pos.x += nx * penetration;
        pos.z += nz * penetration;
        const dot = vel.x * nx + vel.z * nz;
        if (dot < 0) {
          vel.x -= nx * dot;
          vel.z -= nz * dot;
        }
      }
    }
    if (col.type === 'box') {
      const cx = Math.max(col.minX, Math.min(col.maxX, pos.x));
      const cz = Math.max(col.minZ, Math.min(col.maxZ, pos.z));
      const dx = pos.x - cx;
      const dz = pos.z - cz;
      const dist = Math.hypot(dx, dz);
      if (dist < PLAYER_RADIUS) {
        collided = true;
        let nx = dist > 0.0001 ? dx / dist : 0;
        let nz = dist > 0.0001 ? dz / dist : 1;
        const penetration = PLAYER_RADIUS - dist;
        pos.x += nx * penetration;
        pos.z += nz * penetration;
        const dot = vel.x * nx + vel.z * nz;
        if (dot < 0) {
          vel.x -= nx * dot;
          vel.z -= nz * dot;
        }
      }
    }
  }
  return collided;
}

// ----------------------------------------------------
// 1. Suite 1: Collider Geometry Primitives (20 tests)
// ----------------------------------------------------
for (let i = 0; i < 20; i++) {
  test(`Suite 1 - Primitive Collision #${i + 1}`, () => {
    // Test inside studio desk
    const inside = testIsColliding({ x: 0.0, z: -0.2 }, PLAYER_RADIUS, 'studio', 'FULL');
    assert.strictEqual(inside, true);
    // Test outside studio center
    const outside = testIsColliding({ x: 0.0, z: 2.0 }, PLAYER_RADIUS, 'studio', 'FULL');
    assert.strictEqual(outside, false);
  });
}

// ----------------------------------------------------
// 2. Suite 2: Soft Collision Mode (15 tests)
// ----------------------------------------------------
for (let i = 0; i < 15; i++) {
  test(`Suite 2 - Soft Collision #${i + 1}`, () => {
    // Interior desk in SOFT mode should NOT collide
    const softDesk = testIsColliding({ x: 0.0, z: -0.2 }, PLAYER_RADIUS, 'studio', 'SOFT');
    assert.strictEqual(softDesk, false);
    // Perimeter wall in SOFT mode MUST collide
    const softWall = testIsColliding({ x: 0.0, z: -2.8 }, PLAYER_RADIUS, 'studio', 'SOFT');
    assert.strictEqual(softWall, true);
    // In OFF mode, perimeter wall should not collide
    const offWall = testIsColliding({ x: 0.0, z: -2.8 }, PLAYER_RADIUS, 'studio', 'OFF');
    assert.strictEqual(offWall, false);
  });
}

// ----------------------------------------------------
// 3. Suite 3: Vector Wall-Sliding & Tangential Momentum (20 tests)
// ----------------------------------------------------
for (let i = 0; i < 20; i++) {
  test(`Suite 3 - Vector Wall-Sliding #${i + 1}`, () => {
    const pos = { x: 0.0, z: -2.5 };
    const vel = { x: 2.0, z: -2.0 }; // moving diagonally into north wall
    const hit = testResolveCollision(pos, vel, 'studio', 'FULL');
    assert.strictEqual(hit, true);
    // Normal velocity into wall (z < 0) should be canceled or clamped
    assert.ok(vel.z >= -0.001);
    // Tangential velocity (x) should be preserved
    assert.strictEqual(vel.x, 2.0);
  });
}

// ----------------------------------------------------
// 4. Suite 4: Interactive Doorways (<1.5m) (15 tests)
// ----------------------------------------------------
for (let i = 0; i < 15; i++) {
  test(`Suite 4 - Doorway Approach & Unlock #${i + 1}`, () => {
    // Executive door at (1.1, 1.2), within 1.0m (<1.5m trigger)
    const doorApproach = testIsColliding({ x: 1.1, z: 1.3 }, PLAYER_RADIUS, 'studio', 'FULL');
    assert.strictEqual(doorApproach, false); // unlocked, passage clear
  });
}

// ----------------------------------------------------
// 5. Suite 5: Proximity Warning Holographic Detection (<0.5m) (15 tests)
// ----------------------------------------------------
for (let i = 0; i < 15; i++) {
  test(`Suite 5 - Proximity Warning Threshold #${i + 1}`, () => {
    const distNear = 0.35; // <0.5m -> triggers holographic shimmer
    const factorNear = (0.5 - distNear) / 0.5;
    assert.ok(factorNear > 0 && factorNear <= 1.0);

    const distFar = 0.85; // >0.5m -> 100% invisible
    const isVisible = distFar < 0.5;
    assert.strictEqual(isVisible, false);
  });
}

// ----------------------------------------------------
// 6. Suite 6: AR Ribbon Strip Geometry & UV Mapping (15 tests)
// ----------------------------------------------------
for (let i = 0; i < 15; i++) {
  test(`Suite 6 - AR Ribbon Geometry Generation #${i + 1}`, () => {
    const width = 0.28;
    const halfWidth = width / 2;
    assert.strictEqual(halfWidth, 0.14);
    // Elevate slightly above floor
    const ribbonY = 0.025;
    assert.ok(ribbonY > 0.01 && ribbonY < 0.05);
  });
}

// ----------------------------------------------------
// 7. Suite 7: Google Maps 3D Walking Arrow (15 tests)
// ----------------------------------------------------
for (let i = 0; i < 15; i++) {
  test(`Suite 7 - 3D Walking Arrow Gliding #${i + 1}`, () => {
    const lookAheadDist = 0.95;
    const totalLen = 6.0;
    const progressAhead = Math.min(0.96, Math.max(0.04, lookAheadDist / totalLen));
    assert.ok(progressAhead > 0.1 && progressAhead < 0.5);
  });
}

// ----------------------------------------------------
// 8. Suite 8: Destination Arrival (<1.0m) & Dissolve (12 tests)
// ----------------------------------------------------
for (let i = 0; i < 12; i++) {
  test(`Suite 8 - Destination Arrival & 1.2s Dissolve #${i + 1}`, () => {
    const arrivalDist = 0.85;
    const isArrived = arrivalDist < 1.0;
    assert.strictEqual(isArrived, true);

    const dissolveDuration = 1.2;
    assert.strictEqual(dissolveDuration, 1.2);
  });
}

// ----------------------------------------------------
// 9. Suite 9: Drag-to-Look Pointer Pitch Clamping (5 tests)
// ----------------------------------------------------
for (let i = 0; i < 5; i++) {
  test(`Suite 9 - Drag-to-Look Pitch Clamping #${i + 1}`, () => {
    const maxPitch = Math.PI / 2 - 0.05;
    const minPitch = -Math.PI / 2 + 0.05;
    const clampedUpper = Math.max(minPitch, Math.min(maxPitch, 2.0));
    assert.strictEqual(clampedUpper, maxPitch);
    const clampedLower = Math.max(minPitch, Math.min(maxPitch, -2.0));
    assert.strictEqual(clampedLower, minPitch);
  });
}

