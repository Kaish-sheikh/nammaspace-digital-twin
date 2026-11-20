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

  apartment: {
    id: 'apartment',
    name: 'Executive Apartment',
    title: 'Architectural Blueprint — Executive Apartment',
    bounds: { minX: -6.0, maxX: 6.0, minZ: -5.0, maxZ: 5.0 },
    origin: { x: 0, z: 0 },
    zones: [
      {
        id: 'zone_room1',
        name: 'Master Bedroom (Room 1)',
        badge: 'ROOM 1',
        color: '#3b82f6',
        fillColor: 'rgba(59, 130, 246, 0.16)',
        strokeColor: 'rgba(59, 130, 246, 0.60)',
        bounds: { minX: -5.8, maxX: -2.2, minZ: -4.8, maxZ: -0.9 },
        desc: 'Master bedroom with pink curtain doorway threshold.'
      },
      {
        id: 'zone_room2',
        name: 'Guest Bedroom (Room 2)',
        badge: 'ROOM 2',
        color: '#10b981',
        fillColor: 'rgba(16, 185, 129, 0.16)',
        strokeColor: 'rgba(16, 185, 129, 0.60)',
        bounds: { minX: -2.2, maxX: 1.5, minZ: -4.8, maxZ: -0.9 },
        desc: 'Comfortable guest bedroom suite situated between Master Bedroom and Kitchen.'
      },
      {
        id: 'zone_kitchen',
        name: 'Modular Kitchen Suite',
        badge: 'KITCHEN',
        color: '#f59e0b',
        fillColor: 'rgba(245, 158, 11, 0.16)',
        strokeColor: 'rgba(245, 158, 11, 0.60)',
        bounds: { minX: 1.5, maxX: 5.8, minZ: -4.8, maxZ: -0.9 },
        desc: 'Modern modular kitchen suite with induction hob and prep counters.'
      },
      {
        id: 'zone_living',
        name: 'Central Living & Dining Hall',
        badge: 'LIVING',
        color: '#38bdf8',
        fillColor: 'rgba(56, 189, 248, 0.16)',
        strokeColor: 'rgba(56, 189, 248, 0.60)',
        bounds: { minX: -5.8, maxX: 5.8, minZ: -0.9, maxZ: 4.8 },
        desc: 'Spacious central open-plan living and dining hall anchoring all rooms.'
      }
    ],
    walls: [
      // Outer Perimeter Shell: 12m x 10m
      { x1: -6.0, z1: -5.0, x2: 6.0, z2: -5.0, thickness: 0.16, type: 'outer' },
      { x1: 6.0, z1: -5.0, x2: 6.0, z2: 5.0, thickness: 0.16, type: 'outer' },
      { x1: 6.0, z1: 5.0, x2: -6.0, z2: 5.0, thickness: 0.16, type: 'outer' },
      { x1: -6.0, z1: 5.0, x2: -6.0, z2: -5.0, thickness: 0.16, type: 'outer' },
      // Interior Divider Partitions
      { x1: -2.2, z1: -5.0, x2: -2.2, z2: -0.9, thickness: 0.12, type: 'inner' },
      { x1: 1.5, z1: -5.0, x2: 1.5, z2: -0.9, thickness: 0.12, type: 'inner' },
      // Divider Wall along Z = -0.9 with Door Openings
      { x1: -6.0, z1: -0.9, x2: -3.8, z2: -0.9, thickness: 0.12, type: 'inner' },
      { x1: -2.8, z1: -0.9, x2: -1.0, z2: -0.9, thickness: 0.12, type: 'inner' },
      { x1: 0.2, z1: -0.9, x2: 2.8, z2: -0.9, thickness: 0.12, type: 'inner' },
      { x1: 3.8, z1: -0.9, x2: 6.0, z2: -0.9, thickness: 0.12, type: 'inner' }
    ],
    openings: [
      { id: 'door_room1', name: 'Master Bedroom Door (Room 1)', x1: -3.8, z1: -0.9, x2: -2.8, z2: -0.9, type: 'inner' },
      { id: 'door_room2', name: 'Guest Bedroom Door (Room 2)', x1: -1.0, z1: -0.9, x2: 0.2, z2: -0.9, type: 'inner' },
      { id: 'door_kitchen', name: 'Modular Kitchen Door', x1: 2.8, z1: -0.9, x2: 3.8, z2: -0.9, type: 'inner' }
    ],
    furniture: [
      { id: 'apt_living_sofa', name: 'Living Hall Armchair Lounge', minX: -0.55, maxX: 0.95, minZ: -0.70, maxZ: 1.30, color: '#38bdf8' },
      { id: 'apt_dining_table', name: 'Dining & Work Table', minX: -2.40, maxX: 2.40, minZ: 1.80, maxZ: 3.80, color: '#f59e0b' }
    ]
  },

  room1: {
    id: 'room1',
    name: 'Master Bedroom Twin',
    title: 'Master Bedroom 3DGS Twin',
    bounds: { minX: -2.4, maxX: 2.4, minZ: -2.2, maxZ: 2.2 },
    origin: { x: 0, z: 0 },
    zones: [
      {
        id: 'zone_r1_bed',
        name: 'Master Suite Sleeping Area',
        badge: 'SUITE',
        color: '#f59e0b',
        fillColor: 'rgba(245, 158, 11, 0.16)',
        strokeColor: 'rgba(245, 158, 11, 0.55)',
        bounds: { minX: -1.0, maxX: 1.2, minZ: -1.8, maxZ: 0.1 },
        desc: 'Primary master bedroom suite with king bedstead.'
      },
      {
        id: 'zone_r1_corridor',
        name: 'Dressing Corridor & Exit',
        badge: 'CORRIDOR',
        color: '#38bdf8',
        fillColor: 'rgba(56, 189, 248, 0.16)',
        strokeColor: 'rgba(56, 189, 248, 0.55)',
        bounds: { minX: -2.2, maxX: 2.0, minZ: 0.1, maxZ: 2.0 },
        desc: 'Wardrobe dressing area and doorway leading to central living hall.'
      }
    ],
    walls: [
      // North Wall (Bed Headboard)
      { x1: -2.4, z1: -2.1, x2: 2.4, z2: -2.1, thickness: 0.16, type: 'outer' },
      // East Wall (Window Bay)
      { x1: 2.3, z1: -2.1, x2: 2.3, z2: 2.1, thickness: 0.16, type: 'outer' },
      // West Wall (Wardrobe Wall)
      { x1: -2.3, z1: -2.1, x2: -2.3, z2: 2.1, thickness: 0.16, type: 'outer' },
      // South Wall Left of Door
      { x1: -2.3, z1: 2.1, x2: -1.2, z2: 2.1, thickness: 0.16, type: 'outer' },
      // South Wall Right of Door
      { x1: 0.8, z1: 2.1, x2: 2.3, z2: 2.1, thickness: 0.16, type: 'outer' }
    ],
    openings: [
      { id: 'room1_door_s', name: 'Doorway to Living Hall', x1: -1.2, z1: 2.1, x2: 0.8, z2: 2.1, type: 'passage' }
    ],
    furniture: [
      { id: 'room1_king_bed', name: 'Master King Bed', minX: -0.60, maxX: 0.90, minZ: -1.40, maxZ: -0.10, color: '#f59e0b' },
      { id: 'room1_dressing_wardrobe', name: 'Dressing Wardrobe', minX: -2.40, maxX: -1.90, minZ: -1.20, maxZ: 1.00, color: '#38bdf8' },
      { id: 'room1_foot_bench', name: 'Bed Foot Bench & Console', minX: 0.10, maxX: 0.70, minZ: 0.15, maxZ: 0.45, color: '#a855f7' }
    ]
  },

  room2: {
    id: 'room2',
    name: 'Guest Bedroom Twin',
    title: 'Guest Bedroom 3DGS Twin',
    bounds: { minX: -2.4, maxX: 2.2, minZ: -2.3, maxZ: 2.4 },
    origin: { x: 0, z: 0 },
    zones: [
      {
        id: 'zone_r2_bed',
        name: 'Guest Suite Sleeping Area',
        badge: 'GUEST',
        color: '#10b981',
        fillColor: 'rgba(16, 185, 129, 0.16)',
        strokeColor: 'rgba(16, 185, 129, 0.55)',
        bounds: { minX: 0.0, maxX: 1.8, minZ: 0.1, maxZ: 2.1 },
        desc: 'Comfortable guest twin bedroom with duvet.'
      },
      {
        id: 'zone_r2_study',
        name: 'Study Workstation & Entry',
        badge: 'STUDY',
        color: '#38bdf8',
        fillColor: 'rgba(56, 189, 248, 0.16)',
        strokeColor: 'rgba(56, 189, 248, 0.55)',
        bounds: { minX: -2.2, maxX: 0.0, minZ: -2.0, maxZ: 0.1 },
        desc: 'Ergonomic study desk, storage console, and entrance corridor.'
      }
    ],
    walls: [
      // North Wall
      { x1: -2.3, z1: -2.2, x2: 2.2, z2: -2.2, thickness: 0.16, type: 'outer' },
      // East Wall
      { x1: 2.2, z1: -2.2, x2: 2.2, z2: 2.2, thickness: 0.16, type: 'outer' },
      // West Wall
      { x1: -2.3, z1: -2.2, x2: -2.3, z2: 2.2, thickness: 0.16, type: 'outer' },
      // South Wall Left
      { x1: -2.3, z1: 2.2, x2: -0.9, z2: 2.2, thickness: 0.16, type: 'outer' },
      // South Wall Right
      { x1: 0.9, z1: 2.2, x2: 2.2, z2: 2.2, thickness: 0.16, type: 'outer' }
    ],
    openings: [
      { id: 'room2_door_s', name: 'Doorway to Living Hall', x1: -0.9, z1: 2.2, x2: 0.9, z2: 2.2, type: 'passage' }
    ],
    furniture: [
      { id: 'room2_guest_bed', name: 'Guest Twin Bed', minX: 0.35, maxX: 1.45, minZ: 0.20, maxZ: 1.40, color: '#10b981' },
      { id: 'room2_luggage_rack', name: 'Luggage Storage Unit', minX: 0.40, maxX: 1.40, minZ: 1.55, maxZ: 1.95, color: '#a855f7' },
      { id: 'room2_study_desk', name: 'Study & Work Console', minX: -2.40, maxX: -1.60, minZ: -2.00, maxZ: -0.80, color: '#38bdf8' }
    ]
  },

  kitchen: {
    id: 'kitchen',
    name: 'Modular Kitchen Twin',
    title: 'Modular Kitchen 3DGS Twin',
    bounds: { minX: -1.8, maxX: 1.8, minZ: -2.0, maxZ: 2.0 },
    origin: { x: 0, z: 0 },
    zones: [
      {
        id: 'zone_k_prep',
        name: 'Cooking & Preparation Counter',
        badge: 'PREP',
        color: '#ef4444',
        fillColor: 'rgba(239, 68, 68, 0.16)',
        strokeColor: 'rgba(239, 68, 68, 0.60)',
        bounds: { minX: -1.6, maxX: 0.6, minZ: -1.8, maxZ: 0.6 },
        desc: 'Granite preparation counter, modular induction hob, and utility shelving.'
      },
      {
        id: 'zone_k_aisle',
        name: 'Service Aisle & Exit Doorway',
        badge: 'AISLE',
        color: '#38bdf8',
        fillColor: 'rgba(56, 189, 248, 0.16)',
        strokeColor: 'rgba(56, 189, 248, 0.55)',
        bounds: { minX: -0.6, maxX: 1.4, minZ: -0.5, maxZ: 1.8 },
        desc: 'Unobstructed circulation aisle connecting directly to living hall.'
      }
    ],
    walls: [
      // North Wall
      { x1: -1.6, z1: -1.8, x2: 1.4, z2: -1.8, thickness: 0.16, type: 'outer' },
      // West Wall
      { x1: -1.6, z1: -1.8, x2: -1.6, z2: 1.8, thickness: 0.16, type: 'outer' },
      // East Wall
      { x1: 1.4, z1: -1.8, x2: 1.4, z2: 1.8, thickness: 0.16, type: 'outer' },
      // South Wall Left
      { x1: -1.6, z1: 1.8, x2: -0.6, z2: 1.8, thickness: 0.16, type: 'outer' },
      // South Wall Right
      { x1: 0.6, z1: 1.8, x2: 1.4, z2: 1.8, thickness: 0.16, type: 'outer' }
    ],
    openings: [
      { id: 'kitchen_door_s', name: 'Doorway to Living Hall', x1: -0.6, z1: 1.8, x2: 0.6, z2: 1.8, type: 'passage' }
    ],
    furniture: [
      { id: 'kitchen_prep_counter', name: 'Modular Prep Counter', minX: -1.80, maxX: -0.30, minZ: -1.80, maxZ: 0.50, color: '#ef4444' },
      { id: 'kitchen_spice_rack', name: 'Metal Utility Spice Rack', minX: -0.20, maxX: 0.50, minZ: -1.80, maxZ: -0.80, color: '#f59e0b' }
    ]
  }
};

/**
 * Retrieve the active floor plan definition for an environment key
 * @param {string} envKey
 * @returns {Object}
 */
export function getFloorPlan(envKey = 'milano') {
  return FLOOR_PLANS[envKey] || FLOOR_PLANS.milano;
}

/**
 * Test which architectural zone a world point (x, z) falls inside
 * @param {number} x
 * @param {number} z
 * @param {string} [envKey='milano']
 * @returns {Object|null}
 */
export function getZoneAtPoint(x, z, envKey = 'milano') {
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
