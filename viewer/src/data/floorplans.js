/**
 * NammaSpace 3D Digital Twin — Architectural Floor Plans & Functional Spatial Zones
 * Challenge: IIT Bombay Techfest 2026–27 | Team Identifier: TM-F5DDFC6439C
 *
 * Defines authoritative CAD-precision floor plans, structural walls, furniture footprints,
 * and color-coded functional zones for all active production digital twins:
 * - Milano Little Nail Shop (`milano`)
 * - Executive Multi-Room Apartment (`apartment`)
 * - Master Bedroom Twin (`room1`)
 * - Guest Bedroom Twin (`room2`)
 * - Modular Kitchen (`kitchen`)
 *
 * All coordinates are in 1:1 metric alignment with physical 3D Gaussian Splat
 * ground surfaces and Swept-AABB collision boundaries (`ENV_OBSTACLES` & `ROOM_BOUNDARIES`).
 */

export const FLOOR_PLANS = {
  milano: {
    id: 'milano',
    name: 'Milano Nail Studio',
    title: 'Milano Little Nail Shop',
    bounds: { minX: -3.8, maxX: 3.4, minZ: -2.0, maxZ: 1.6 },
    origin: { x: 0, z: 0 },
    zones: [
      {
        id: 'zone_reception',
        name: 'Front Reception & Check-In',
        badge: 'RECEPTION',
        color: '#f59e0b',
        fillColor: 'rgba(245, 158, 11, 0.16)',
        strokeColor: 'rgba(245, 158, 11, 0.55)',
        bounds: { minX: -3.6, maxX: -1.2, minZ: 0.1, maxZ: 1.4 },
        desc: 'Client check-in foyer, digital booking kiosk and reception desk.'
      },
      {
        id: 'zone_waiting',
        name: 'Client Waiting Lounge',
        badge: 'LOUNGE',
        color: '#fb7185',
        fillColor: 'rgba(251, 113, 133, 0.15)',
        strokeColor: 'rgba(251, 113, 133, 0.50)',
        bounds: { minX: -3.6, maxX: -1.8, minZ: -1.8, maxZ: 0.0 },
        desc: 'Curated lounge seating with refreshment bar and beauty lookbooks.'
      },
      {
        id: 'zone_manicure',
        name: 'Manicure Station Wing',
        badge: 'MANICURE',
        color: '#38bdf8',
        fillColor: 'rgba(56, 189, 248, 0.16)',
        strokeColor: 'rgba(56, 189, 248, 0.55)',
        bounds: { minX: -1.8, maxX: 0.6, minZ: -1.8, maxZ: 0.0 },
        desc: 'Ergonomic dual manicure styling station with LED curing lamps.'
      },
      {
        id: 'zone_nail_art',
        name: 'Nail Art & Gel Design Bar',
        badge: 'NAIL ART',
        color: '#2dd4bf',
        fillColor: 'rgba(45, 212, 191, 0.16)',
        strokeColor: 'rgba(45, 212, 191, 0.55)',
        bounds: { minX: 0.6, maxX: 2.2, minZ: -1.8, maxZ: 0.0 },
        desc: 'Custom nail art and intricate gel application counter.'
      },
      {
        id: 'zone_pedicure',
        name: 'Pedicure Spa & Reflexology Lounge',
        badge: 'PEDICURE',
        color: '#10b981',
        fillColor: 'rgba(16, 185, 129, 0.16)',
        strokeColor: 'rgba(16, 185, 129, 0.55)',
        bounds: { minX: -1.2, maxX: 1.2, minZ: 0.1, maxZ: 1.4 },
        desc: 'Plush reclining pedicure spa chairs with whirlpool foot baths.'
      },
      {
        id: 'zone_retail',
        name: 'Italian Lacquer & Product Gallery',
        badge: 'PRODUCTS',
        color: '#a855f7',
        fillColor: 'rgba(168, 85, 247, 0.16)',
        strokeColor: 'rgba(168, 85, 247, 0.55)',
        bounds: { minX: 1.2, maxX: 3.2, minZ: 0.1, maxZ: 1.4 },
        desc: 'Curated retail gallery showcasing Italian lacquers and organic cuticle oils.'
      }
    ],
    walls: [
      // Outer Perimeter Shell
      { x1: -3.8, z1: -2.0, x2: 3.4, z2: -2.0, thickness: 0.16, type: 'outer' },
      { x1: 3.4, z1: -2.0, x2: 3.4, z2: 1.6, thickness: 0.16, type: 'outer' },
      { x1: 3.4, z1: 1.6, x2: -3.8, z2: 1.6, thickness: 0.16, type: 'outer' },
      { x1: -3.8, z1: 1.6, x2: -3.8, z2: 1.2, thickness: 0.16, type: 'outer' }, // South part of west wall
      { x1: -3.8, z1: 0.2, x2: -3.8, z2: -2.0, thickness: 0.16, type: 'outer' }, // North part of west wall
      // Interior Divider Partitions
      { x1: -1.2, z1: 0.1, x2: -1.2, z2: 1.4, thickness: 0.08, type: 'inner' },
      { x1: 1.2, z1: 0.1, x2: 1.2, z2: 1.4, thickness: 0.08, type: 'inner' }
    ],
    openings: [
      { id: 'door_main', name: 'Main Entrance Doorway', x1: -3.8, z1: 0.2, x2: -3.8, z2: 1.2, type: 'entrance' }
    ],
    furniture: [
      { id: 'milano_reception', name: 'Reception Counter Desk', minX: -2.8, maxX: -2.0, minZ: 0.3, maxZ: 0.9, color: '#f59e0b' },
      { id: 'milano_mani_table', name: 'Manicure Station Alpha', minX: -2.2, maxX: -1.4, minZ: -0.8, maxZ: -0.2, color: '#38bdf8' },
      { id: 'milano_art_counter', name: 'Nail Art Design Counter', minX: -0.4, maxX: 0.6, minZ: 0.7, maxZ: 1.3, color: '#2dd4bf' },
      { id: 'milano_pedi_counter', name: 'Pedicure Spa Lounge', minX: 1.8, maxX: 3.2, minZ: -0.5, maxZ: 0.1, color: '#10b981' }
    ]
  },

  myfloor: {
    id: 'myfloor',
    name: 'My Floor',
    title: 'Architectural Blueprint — My Floor',
    bounds: { minX: -4.5, maxX: 5.5, minZ: -6.5, maxZ: 7.0 },
    origin: { x: 0, z: 0 },
    zones: [
      {
        id: 'zone_myfloor_main',
        name: 'Main Floor Concourse',
        badge: 'FLOOR',
        color: '#38bdf8',
        fillColor: 'rgba(56, 189, 248, 0.16)',
        strokeColor: 'rgba(56, 189, 248, 0.60)',
        bounds: { minX: -4.3, maxX: 5.3, minZ: -6.2, maxZ: 6.7 },
        desc: 'Primary 1:1 full-floor 3D Gaussian Splat digital twin.'
      }
    ],
    walls: [
      { x1: -4.5, z1: -6.5, x2: 5.5, z2: -6.5, thickness: 0.16, type: 'outer' },
      { x1: 5.5, z1: -6.5, x2: 5.5, z2: 7.0, thickness: 0.16, type: 'outer' },
      { x1: 5.5, z1: 7.0, x2: -4.5, z2: 7.0, thickness: 0.16, type: 'outer' },
      { x1: -4.5, z1: 7.0, x2: -4.5, z2: -6.5, thickness: 0.16, type: 'outer' }
    ],
    openings: [],
    furniture: []
  }
};

/**
 * Retrieve the active floor plan definition for an environment key
 * @param {string} envKey
 * @returns {Object}
 */
export function getFloorPlan(envKey = 'myfloor') {
  return FLOOR_PLANS[envKey] || FLOOR_PLANS.myfloor;
}

/**
 * Test which architectural zone a world point (x, z) falls inside
 * @param {number} x
 * @param {number} z
 * @param {string} [envKey='myfloor']
 * @returns {Object|null}
 */
export function getZoneAtPoint(x, z, envKey = 'myfloor') {
  const plan = getFloorPlan(envKey);
  if (!plan || !plan.zones) return null;
  for (let i = 0; i < plan.zones.length; i++) {
    const zDef = plan.zones[i];
    const b = zDef.bounds;
    if (x >= b.minX && x <= b.maxX && z >= b.minZ && z <= b.maxZ) {
      return zDef;
    }
  }
  return null;
}
