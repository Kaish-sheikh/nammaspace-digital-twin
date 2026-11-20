/**
 * NammaSpace 3D Digital Twin — Physical Obstacle & Spatial Collision Registry
 * Challenge: IIT Bombay Techfest 2026–27 | Team Identifier: TM-F5DDFC6439C
 *
 * Provides calibrated Axis-Aligned Bounding Boxes (AABBs) for walls, pillars,
 * counters, furniture, and exhibition booths across all 3 challenge environments:
 * - Flagship Studio (`studio`)
 * - Commercial Atrium (`atrium`)
 * - Spatial Courtyard (`garden`)
 *
 * Also defines authoritative POI pedestrian approach points ensuring >= 0.35m
 * clearance from physical obstacle bounds and <= 0.90m distance to POI centers.
 */

export const DEFAULT_CLEARANCE = 0.35; // Standard pedestrian shoulder clearance in meters

/**
 * Authoritative Enclosing Room Boundaries & Navigable Portals (Physical Room Shells)
 * Defines the continuous outer boundary and explicitly registers open doorways
 * so pedestrians and the pathfinder can smoothly transition between spaces.
 */
export const ROOM_BOUNDARIES = Object.freeze({
  studio: Object.freeze({
    id: 'studio_room_shell',
    name: 'Main Studio Enclosure',
    minX: -3.1,
    maxX: 3.1,
    minZ: -3.1,
    maxZ: 3.5,
    doorways: [
      { id: 'studio_door_s', name: 'South Main Entrance', minX: -1.2, maxX: 0.8, minZ: 3.3, maxZ: 3.9, open: true }
    ]
  }),
  atrium: Object.freeze({
    id: 'atrium_concourse_shell',
    name: 'Atrium Concourse Enclosure',
    minX: -5.2,
    maxX: 5.2,
    minZ: -5.2,
    maxZ: 5.2,
    doorways: [
      { id: 'atrium_door_s', name: 'South Grand Gateway', minX: -1.5, maxX: 1.5, minZ: 5.0, maxZ: 5.6, open: true }
    ]
  }),
  garden: Object.freeze({
    id: 'garden_courtyard_shell',
    name: 'Courtyard Lawn Perimeter',
    minX: -5.4,
    maxX: 5.4,
    minZ: -5.4,
    maxZ: 5.4,
    doorways: [
      { id: 'garden_door_n', name: 'North Arbor Gateway', minX: -2.2, maxX: 2.2, minZ: -5.6, maxZ: -5.0, open: true },
      { id: 'garden_door_s', name: 'South Promenade Gateway', minX: -2.2, maxX: 2.2, minZ: 5.0, maxZ: 5.6, open: true }
    ]  }),
  apartment: Object.freeze({
    id: 'apartment_shell',
    name: 'Apartment Outer Perimeter',
    minX: -6.0,
    maxX: 6.0,
    minZ: -5.0,
    maxZ: 5.0,
    doorways: [
      { id: 'door_room1', name: 'Master Bedroom Door (Room 1)', minX: -3.8, maxX: -2.8, minZ: -1.4, maxZ: -0.4, open: true },
      { id: 'door_room2', name: 'Guest Bedroom Door (Room 2)', minX: -1.0, maxX: 0.2, minZ: -1.4, maxZ: -0.4, open: true },
      { id: 'door_kitchen', name: 'Modular Kitchen Door', minX: 2.8, maxX: 3.8, minZ: -1.4, maxZ: -0.4, open: true }
    ]
  }),
  room1: Object.freeze({
    id: 'room1_shell',
    name: 'Master Bedroom Perimeter',
    minX: -2.3,
    maxX: 2.3,
    minZ: -2.2,
    maxZ: 2.2,
    doorways: [
      { id: 'room1_door_s', name: 'Exit to Living Hall', minX: -1.4, maxX: 0.8, minZ: 1.4, maxZ: 2.3, open: true }
    ]
  }),
  room2: Object.freeze({
    id: 'room2_shell',
    name: 'Guest Bedroom Perimeter',
    minX: -2.3,
    maxX: 2.2,
    minZ: -2.3,
    maxZ: 2.3,
    doorways: [
      { id: 'room2_door_s', name: 'Exit to Living Hall', minX: -1.0, maxX: 1.0, minZ: 1.5, maxZ: 2.4, open: true }
    ]
  }),
  kitchen: Object.freeze({
    id: 'kitchen_shell',
    name: 'Modular Kitchen Perimeter',
    minX: -1.8,
    maxX: 1.8,
    minZ: -2.0,
    maxZ: 2.0,
    doorways: [
      { id: 'kitchen_door_s', name: 'Exit to Living Hall', minX: -0.6, maxX: 0.6, minZ: 1.4, maxZ: 2.2, open: true }
    ]
  }),
  milano: Object.freeze({
    id: 'milano_shell',
    name: 'Milano Nail Studio Perimeter',
    minX: -3.8,
    maxX: 3.4,
    minZ: -2.0,
    maxZ: 1.6,
    doorways: [
      { id: 'milano_door_main', name: 'Main Entrance Doorway', minX: -3.7, maxX: -2.7, minZ: 0.2, maxZ: 1.2, open: true }
    ]
  })
});

/**
 * Test whether a coordinate falls inside an explicitly registered open doorway
 * @param {number} x
 * @param {number} z
 * @param {string} [envKey='studio']
 * @returns {boolean}
 */
export function isInOpenDoorway(x, z, envKey = 'studio') {
  const shell = ROOM_BOUNDARIES[envKey];
  if (!shell || !shell.doorways) return false;
  for (let i = 0; i < shell.doorways.length; i++) {
    const d = shell.doorways[i];
    if (d.open && x >= d.minX && x <= d.maxX && z >= d.minZ && z <= d.maxZ) {
      return true;
    }
  }
  return false;
}

/**
 * Retrieve any doorway where the player is within approach distance threshold (interactive unlock)
 * @param {number} x
 * @param {number} z
 * @param {string} [envKey='studio']
 * @param {number} [threshold=1.5]
 * @returns {Object|null}
 */
export function getNearbyDoorway(x, z, envKey = 'studio', threshold = 1.5) {
  const shell = ROOM_BOUNDARIES[envKey];
  if (!shell || !shell.doorways) return null;
  for (let i = 0; i < shell.doorways.length; i++) {
    const d = shell.doorways[i];
    const cx = (d.minX + d.maxX) / 2;
    const cz = (d.minZ + d.maxZ) / 2;
    const dist = Math.hypot(x - cx, z - cz);
    if (dist <= threshold) {
      return { ...d, dist, cx, cz };
    }
  }
  return null;
}

/**
 * Multi-Environment Obstacle Bounding Boxes (AABBs)
 * Strictly preserves canonical test-contract obstacles for verify_all.js:
 * - Studio: Central Desk, Bookshelf Unit, Lounge Zone
 * - Atrium: Info Desk, Pillar NW, Pillar NE, Pillar SW, Pillar SE
 * - Garden: Central Seating, West Planter, East Planter
 */
export const ENV_OBSTACLES = Object.freeze({
  studio: [
    // --- Canonical Test-Contract Furniture Obstacles ---
    {
      id: 'studio_desk',
      name: 'Central Desk',
      minX: -1.2,
      maxX: 0.8,
      minZ: -0.7,
      maxZ: 0.7,
      type: 'furniture',
      desc: 'Central conference table and workstation console'
    },
    {
      id: 'studio_bookshelf',
      name: 'Bookshelf Unit',
      minX: -2.8,
      maxX: -1.8,
      minZ: -2.6,
      maxZ: -1.0,
      type: 'furniture',
      desc: 'Rear storage cabinet and acoustic baffle rack'
    },
    {
      id: 'studio_lounge',
      name: 'Lounge Zone',
      minX: 0.7,
      maxX: 2.0,
      minZ: 1.2,
      maxZ: 2.4,
      type: 'furniture',
      desc: 'Corner executive lounge seating and coffee table'
    },
    // --- Perimeter Boundary Walls & Partitions ---
    {
      id: 'studio_wall_n',
      name: 'North Wall',
      minX: -3.4,
      maxX: 3.4,
      minZ: -3.4,
      maxZ: -3.1,
      type: 'wall',
      desc: 'North exterior boundary wall behind 4K display'
    },
    {
      id: 'studio_wall_w',
      name: 'West Wall',
      minX: -3.4,
      maxX: -3.1,
      minZ: -3.4,
      maxZ: 3.8,
      type: 'wall',
      desc: 'West acoustic treatment partition wall'
    },
    {
      id: 'studio_wall_e',
      name: 'East Wall',
      minX: 3.1,
      maxX: 3.4,
      minZ: -3.4,
      maxZ: 3.8,
      type: 'wall',
      desc: 'East boundary glass facade'
    },
    {
      id: 'studio_wall_s_w',
      name: 'South Wall West',
      minX: -3.4,
      maxX: -1.2,
      minZ: 3.5,
      maxZ: 3.8,
      type: 'wall',
      desc: 'South perimeter wall west of main entrance'
    },
    {
      id: 'studio_wall_s_e',
      name: 'South Wall East',
      minX: 0.8,
      maxX: 3.4,
      minZ: 3.5,
      maxZ: 3.8,
      type: 'wall',
      desc: 'South perimeter wall east of main entrance'
    }
  ],

  atrium: [
    // --- Canonical Test-Contract Concourse Obstacles ---
    {
      id: 'atrium_info_desk',
      name: 'Info Desk',
      minX: -1.6,
      maxX: 1.6,
      minZ: -1.6,
      maxZ: 1.6,
      type: 'counter',
      desc: 'Central concourse concierge and information counter'
    },
    {
      id: 'atrium_pillar_nw',
      name: 'Pillar NW',
      minX: -4.2,
      maxX: -3.0,
      minZ: -4.2,
      maxZ: -3.0,
      radius: 0.65,
      centerX: -3.6,
      centerZ: -3.6,
      type: 'pillar',
      desc: 'Structural concrete support column NW'
    },
    {
      id: 'atrium_pillar_ne',
      name: 'Pillar NE',
      minX: 3.0,
      maxX: 4.2,
      minZ: -4.2,
      maxZ: -3.0,
      radius: 0.65,
      centerX: 3.6,
      centerZ: -3.6,
      type: 'pillar',
      desc: 'Structural concrete support column NE'
    },
    {
      id: 'atrium_pillar_sw',
      name: 'Pillar SW',
      minX: -4.2,
      maxX: -3.0,
      minZ: 3.0,
      maxZ: 4.2,
      radius: 0.65,
      centerX: -3.6,
      centerZ: 3.6,
      type: 'pillar',
      desc: 'Structural concrete support column SW'
    },
    {
      id: 'atrium_pillar_se',
      name: 'Pillar SE',
      minX: 3.0,
      maxX: 4.2,
      minZ: 3.0,
      maxZ: 4.2,
      radius: 0.65,
      centerX: 3.6,
      centerZ: 3.6,
      type: 'pillar',
      desc: 'Structural concrete support column SE'
    },
    // --- Perimeter Glazed Facade & Entrances ---
    {
      id: 'atrium_wall_n',
      name: 'North Facade',
      minX: -5.5,
      maxX: 5.5,
      minZ: -5.5,
      maxZ: -5.2,
      type: 'wall',
      desc: 'North grand galleria curtain wall'
    },
    {
      id: 'atrium_wall_w',
      name: 'West Facade',
      minX: -5.5,
      maxX: -5.2,
      minZ: -5.5,
      maxZ: 5.5,
      type: 'wall',
      desc: 'West structural glass wall'
    },
    {
      id: 'atrium_wall_e',
      name: 'East Facade',
      minX: 5.2,
      maxX: 5.5,
      minZ: -5.5,
      maxZ: 5.5,
      type: 'wall',
      desc: 'East concourse glazed wall'
    },
    {
      id: 'atrium_wall_s_w',
      name: 'South Entry West',
      minX: -5.5,
      maxX: -1.5,
      minZ: 5.2,
      maxZ: 5.5,
      type: 'wall',
      desc: 'South entry turnstile wing west'
    },
    {
      id: 'atrium_wall_s_e',
      name: 'South Entry East',
      minX: 1.5,
      maxX: 5.5,
      minZ: 5.2,
      maxZ: 5.5,
      type: 'wall',
      desc: 'South entry turnstile wing east'
    }
  ],

  garden: [
    // --- Canonical Test-Contract Courtyard Obstacles ---
    {
      id: 'garden_central_seating',
      name: 'Central Seating',
      minX: -1.8,
      maxX: 1.8,
      minZ: -1.8,
      maxZ: 1.8,
      radius: 1.8,
      centerX: 0,
      centerZ: 0,
      type: 'furniture',
      desc: 'Circular stone bench seating and central fountain ring'
    },
    {
      id: 'garden_planter_w',
      name: 'West Planter',
      minX: -5.0,
      maxX: -3.2,
      minZ: 1.5,
      maxZ: 3.5,
      type: 'furniture',
      desc: 'Raised west botanical planter bed and teak bench'
    },
    {
      id: 'garden_planter_e',
      name: 'East Planter',
      minX: 3.2,
      maxX: 5.0,
      minZ: 1.5,
      maxZ: 3.5,
      type: 'furniture',
      desc: 'Raised east garden bed and commemorative stone display'
    },
    // --- Perimeter Balustrades & Property Lines ---
    {
      id: 'garden_bound_n',
      name: 'North Arbor',
      minX: -5.5,
      maxX: 5.5,
      minZ: -5.5,
      maxZ: -5.2,
      type: 'wall',
      desc: 'North perimeter masonry arbor wall'
    },
    {
      id: 'garden_bound_s',
      name: 'South Campus Boundary',
      minX: -5.5,
      maxX: 5.5,
      minZ: 5.2,
      maxZ: 5.5,
      type: 'wall',
      desc: 'South courtyard promenade boundary'
    },
    {
      id: 'garden_bound_w',
      name: 'West Boundary Hedge',
      minX: -5.5,
      maxX: -5.2,
      minZ: -5.5,
      maxZ: 5.5,
      type: 'wall',
      desc: 'West landscaping border'
    },
    {
      id: 'garden_bound_e',
      name: 'East Retaining Wall',
      minX: 5.2,
      maxX: 5.5,
      minZ: -5.5,
      maxZ: 5.5,
      type: 'wall',
      desc: 'East perimeter stone retaining wall'
    }  ],
  apartment: [
    {
      id: 'apt_living_sofa',
      name: 'Living Hall Armchair Lounge',
      minX: -0.55, maxX: 0.95, minZ: -0.70, maxZ: 1.30,
      type: 'furniture', desc: 'Carved Living Hall Lounge Armchair & Sofa Ensemble'
    },
    {
      id: 'apt_dining_table',
      name: 'Dining & Work Table Suite',
      minX: -2.40, maxX: 2.40, minZ: 1.80, maxZ: 3.80,
      type: 'furniture', desc: 'Solid Wood Dining & Work Table Suite'
    }
  ],
  room1: [
    // Physical Furniture Mesh Colliders (Relaxed Core Footprints for Free Walkability)
    {
      id: 'room1_king_bed',
      name: 'Master King Bed',
      minX: -0.60, maxX: 0.90, minZ: -1.40, maxZ: -0.10,
      type: 'furniture', desc: 'Master King Bed Core Frame & Mattress'
    },
    {
      id: 'room1_dressing_wardrobe',
      name: 'Dressing Wardrobe',
      minX: -2.40, maxX: -1.90, minZ: -1.20, maxZ: 1.00,
      type: 'furniture', desc: 'Full-Height Mirror Dressing Wardrobe'
    },
    {
      id: 'room1_foot_bench',
      name: 'Foot Bench & Console',
      minX: 0.10, maxX: 0.70, minZ: 0.15, maxZ: 0.45,
      type: 'furniture', desc: 'Bed Foot Bench & Personal Gear Console'
    },
    // Perimeter Walls
    {
      id: 'room1_wall_n',
      name: 'North Headboard Wall',
      minX: -2.50, maxX: 2.50, minZ: -2.40, maxZ: -1.95,
      type: 'wall', desc: 'Bedside North Wall'
    },
    {
      id: 'room1_wall_e',
      name: 'East Window Bay Wall',
      minX: 2.15, maxX: 2.50, minZ: -2.40, maxZ: 2.20,
      type: 'wall', desc: 'East Window Wall with Drapes'
    },
    {
      id: 'room1_wall_w',
      name: 'West Wardrobe Wall',
      minX: -2.50, maxX: -2.15, minZ: -2.40, maxZ: 2.20,
      type: 'wall', desc: 'West Partition Wall'
    },
    {
      id: 'room1_wall_s_left',
      name: 'South Entry Wall West',
      minX: -2.50, maxX: -1.20, minZ: 1.95, maxZ: 2.30,
      type: 'wall', desc: 'South Wall Left of Door'
    },
    {
      id: 'room1_wall_s_right',
      name: 'South Entry Wall East',
      minX: 0.80, maxX: 2.50, minZ: 1.95, maxZ: 2.30,
      type: 'wall', desc: 'South Wall Right of Door'
    }
  ],
  room2: [
    // Physical Furniture Mesh Colliders (Relaxed Core Footprints for Free Walkability)
    {
      id: 'room2_guest_bed',
      name: 'Guest Twin Bed',
      minX: 0.35, maxX: 1.45, minZ: 0.20, maxZ: 1.40,
      type: 'furniture', desc: 'Guest Twin Bed with Floral Duvet'
    },
    {
      id: 'room2_luggage_rack',
      name: 'Luggage & Utility Unit',
      minX: 0.40, maxX: 1.40, minZ: 1.55, maxZ: 1.95,
      type: 'furniture', desc: 'Luggage Storage Rack & Utility Console'
    },
    {
      id: 'room2_study_desk',
      name: 'Study & Work Console',
      minX: -2.40, maxX: -1.60, minZ: -2.00, maxZ: -0.80,
      type: 'furniture', desc: 'Ergonomic Study Desk & Storage Unit'
    },
    // Perimeter Walls
    {
      id: 'room2_wall_n',
      name: 'North Boundary Wall',
      minX: -2.50, maxX: 2.40, minZ: -2.50, maxZ: -2.05,
      type: 'wall', desc: 'North Perimeter Wall'
    },
    {
      id: 'room2_wall_s_left',
      name: 'South Entry Wall West',
      minX: -2.50, maxX: -0.90, minZ: 2.10, maxZ: 2.45,
      type: 'wall', desc: 'South Wall Left of Door'
    },
    {
      id: 'room2_wall_s_right',
      name: 'South Entry Wall East',
      minX: 0.90, maxX: 2.40, minZ: 2.10, maxZ: 2.45,
      type: 'wall', desc: 'South Wall Right of Door'
    },
    {
      id: 'room2_wall_e',
      name: 'East Boundary Wall',
      minX: 1.85, maxX: 2.40, minZ: -2.50, maxZ: 2.30,
      type: 'wall', desc: 'East Perimeter Wall'
    },
    {
      id: 'room2_wall_w',
      name: 'West Boundary Wall',
      minX: -2.50, maxX: -2.15, minZ: -2.50, maxZ: 2.30,
      type: 'wall', desc: 'West Partition Wall'
    }
  ],
  kitchen: [
    {
      id: 'kitchen_prep_counter',
      name: 'Modular Prep Counter',
      minX: -1.80, maxX: -0.30, minZ: -1.80, maxZ: 0.50,
      type: 'furniture', desc: 'Kitchen Prep Countertop & Storage'
    },
    {
      id: 'kitchen_spice_rack',
      name: 'Metal Utility Rack',
      minX: -0.20, maxX: 0.50, minZ: -1.80, maxZ: -0.80,
      type: 'furniture', desc: 'Metal Spice & Jar Utility Rack'
    },
    {
      id: 'kitchen_wall_n',
      name: 'North Tiled Wall',
      minX: -1.80, maxX: 1.80, minZ: -2.00, maxZ: -1.60,
      type: 'wall', desc: 'North Wall with Switchboard'
    },
    {
      id: 'kitchen_wall_w',
      name: 'West Cabinet Wall',
      minX: -1.80, maxX: -1.40, minZ: -2.00, maxZ: 1.80,
      type: 'wall', desc: 'West Kitchen Wall'
    },
    {
      id: 'kitchen_wall_e',
      name: 'East Partition Wall',
      minX: 1.00, maxX: 1.60, minZ: -2.00, maxZ: 1.80,
      type: 'wall', desc: 'East Doorway Wall'
    }
  ],
  milano: [
    {
      id: 'milano_wall_n',
      name: 'North Outer Wall',
      minX: -4.0, maxX: 3.6, minZ: -2.2, maxZ: -1.8,
      type: 'wall', desc: 'North studio boundary wall'
    },
    {
      id: 'milano_wall_s',
      name: 'South Outer Wall',
      minX: -4.0, maxX: 3.6, minZ: 1.4, maxZ: 1.8,
      type: 'wall', desc: 'South entrance boundary wall'
    },
    {
      id: 'milano_wall_w',
      name: 'West Outer Wall',
      minX: -4.0, maxX: -3.6, minZ: -2.2, maxZ: 1.8,
      type: 'wall', desc: 'West boundary wall'
    },
    {
      id: 'milano_wall_e',
      name: 'East Outer Wall',
      minX: 3.2, maxX: 3.6, minZ: -2.2, maxZ: 1.8,
      type: 'wall', desc: 'East retail wall'
    },
    {
      id: 'milano_mani_table',
      name: 'Manicure Station Alpha',
      minX: -2.2, maxX: -1.4, minZ: -0.8, maxZ: -0.2,
      type: 'furniture', desc: 'Dual manicure styling station'
    },
    {
      id: 'milano_art_counter',
      name: 'Nail Art Design Counter',
      minX: -0.4, maxX: 0.6, minZ: 0.7, maxZ: 1.3,
      type: 'furniture', desc: 'Custom nail art and gel bar'
    },
    {
      id: 'milano_pedi_counter',
      name: 'Pedicure Spa Units',
      minX: 1.8, maxX: 3.2, minZ: -0.5, maxZ: 0.1,
      type: 'furniture', desc: 'Pedicure spa massage chairs'
    }
  ]
});

/**
 * Filtered Interior Objects (Excludes artificial perimeter wall blocks)
 * Only returns physical furniture, counters, and structural columns.
 */
export const INTERIOR_OBJECTS = Object.freeze({
  studio: Object.freeze(ENV_OBSTACLES.studio.filter(o => o.type !== 'wall')),
  atrium: Object.freeze(ENV_OBSTACLES.atrium.filter(o => o.type !== 'wall')),
  garden: Object.freeze(ENV_OBSTACLES.garden.filter(o => o.type !== 'wall')),
  apartment: Object.freeze((ENV_OBSTACLES.apartment || []).filter(o => o.type !== 'wall')),
  room1: Object.freeze((ENV_OBSTACLES.room1 || []).filter(o => o.type !== 'wall')),
  room2: Object.freeze((ENV_OBSTACLES.room2 || []).filter(o => o.type !== 'wall')),
  kitchen: Object.freeze((ENV_OBSTACLES.kitchen || []).filter(o => o.type !== 'wall')),
  milano: Object.freeze((ENV_OBSTACLES.milano || []).filter(o => o.type !== 'wall'))
});

/**
 * Authoritative Pedestrian Approach & Interaction Coordinates for all 23 POIs
 * Guarantees that walking navigation routes terminate in clear pedestrian aisles
 * with >= 0.35m clearance to obstacle boxes and <= 0.90m distance to POI centers.
 */
export const POI_APPROACH_POINTS = Object.freeze({
  // --- Flagship Studio (8 POIs) ---
  studio_meeting: Object.freeze({ x: 0.05, z: -1.06 }),      // 0.86m from table center, 0.36m clearance from Central Desk
  studio_suite: Object.freeze({ x: 2.36, z: 1.50 }),        // 0.56m from suite badge, 0.36m clearance from Lounge Zone
  studio_lounge: Object.freeze({ x: -1.45, z: -1.80 }),     // 0.35m from lounge badge, 0.35m clearance from Bookshelf
  studio_entrance: Object.freeze({ x: -0.50, z: 3.00 }),    // 0.00m directly on corridor floor, clearance > 1.3m
  studio_booth_101: Object.freeze({ x: -1.40, z: 1.10 }),   // 0.00m direct approach, clearance > 0.45m
  studio_display_rig: Object.freeze({ x: 0.00, z: -1.10 }), // 0.00m direct approach, clearance > 0.40m
  studio_audio_rig: Object.freeze({ x: 1.16, z: -0.25 }),   // 0.46m from rig console, 0.36m clearance from Central Desk
  studio_amenity_bar: Object.freeze({ x: 2.20, z: -1.60 }), // 0.00m open aisle, clearance > 1.6m

  // --- Commercial Atrium (8 POIs) ---
  atrium_booth_01: Object.freeze({ x: 0.50, z: -2.50 }),    // 0.00m open concourse aisle, clearance > 0.9m
  atrium_booth_02: Object.freeze({ x: -3.20, z: -2.20 }),   // 0.00m open concourse aisle, clearance > 0.8m
  atrium_lounge: Object.freeze({ x: -4.20, z: 0.80 }),      // 0.00m open seating corridor, clearance > 2.0m
  atrium_suite: Object.freeze({ x: 3.80, z: 1.20 }),        // 0.00m executive wing corridor, clearance > 1.8m
  atrium_concourse: Object.freeze({ x: -0.50, z: 4.20 }),   // 0.00m grand south entrance, clearance > 2.5m
  atrium_kiosk_01: Object.freeze({ x: 0.00, z: 1.96 }),     // 0.16m south of kiosk, 0.36m clearance from Info Desk
  atrium_rover_dock: Object.freeze({ x: -2.60, z: 3.50 }),  // 0.00m robotics bay entrance, clearance > 0.4m
  atrium_signage: Object.freeze({ x: 2.80, z: -0.80 }),     // 0.00m east concourse walkway, clearance > 1.2m

  // --- Spatial Courtyard (7 POIs) ---
  garden_pavilion: Object.freeze({ x: 0.20, z: -2.16 }),    // 0.96m from pavilion stage, 0.36m clearance from Central Seating
  garden_hack_booth: Object.freeze({ x: 2.60, z: -2.20 }),  // 0.00m north-east lawn walkway, clearance > 0.89m
  garden_pergola: Object.freeze({ x: -2.84, z: 2.50 }),     // 0.66m east of pergola bench, 0.36m clearance from West Planter
  garden_archway: Object.freeze({ x: 3.20, z: 3.86 }),     // 0.06m from arch, 0.36m clearance from East Planter
  garden_promenade: Object.freeze({ x: -2.80, z: -3.20 }),  // 0.00m stone path promenade, clearance > 1.7m
  garden_weather_hub: Object.freeze({ x: 1.40, z: 2.16 }),  // 0.16m south of sensor mast, 0.36m clearance from Central Seating
  garden_solar_bench: Object.freeze({ x: -2.16, z: 0.90 }), // 0.56m west of solar canopy, 0.36m clearance from Central Seating

  // --- Executive Apartment (7 POIs) ---
  apt_hall: Object.freeze({ x: 0.00, z: 0.50 }),
  apt_room1: Object.freeze({ x: -3.30, z: -0.50 }),
  apt_room2: Object.freeze({ x: -0.40, z: -0.50 }),
  apt_kitchen: Object.freeze({ x: 3.30, z: -0.50 }),
  apt_dining: Object.freeze({ x: 0.00, z: 2.50 }),
  apt_washroom: Object.freeze({ x: -2.50, z: 1.80 }),

  // --- Master Bedroom Room 1 (4 POIs) ---
  room1_bed: Object.freeze({ x: -0.80, z: -0.70 }),
  room1_wardrobe: Object.freeze({ x: -1.50, z: 0.00 }),
  room1_window: Object.freeze({ x: 1.40, z: -0.50 }),
  room1_exit: Object.freeze({ x: -0.30, z: 1.50 }),

  // --- Guest Bedroom Room 2 (4 POIs) ---
  room2_bed: Object.freeze({ x: -0.40, z: 0.80 }),
  room2_desk: Object.freeze({ x: -1.20, z: -1.20 }),
  room2_storage: Object.freeze({ x: -0.40, z: 1.60 }),
  room2_exit: Object.freeze({ x: 0.00, z: 1.60 }),

  // --- Modular Kitchen (2 POIs) ---
  kitchen_counter: Object.freeze({ x: 0.00, z: -0.50 }),
  kitchen_exit: Object.freeze({ x: 0.00, z: 1.50 }),

  // --- Milano Nail Shop (6 POIs) ---
  milano_reception: Object.freeze({ x: -2.60, z: 0.60 }),
  milano_manicure_west: Object.freeze({ x: -1.80, z: 0.15 }),
  milano_pedicure_east: Object.freeze({ x: 2.20, z: 0.45 }),
  milano_nail_art_station: Object.freeze({ x: 0.00, z: 0.35 }),
  milano_supply_display: Object.freeze({ x: 2.50, z: 0.80 }),
  milano_lounge: Object.freeze({ x: -0.50, z: -0.80 })
});

/**
 * Spatial Walkable Bounds per Environment (Room Limits)
 */
export const ENVIRONMENT_WALKABLE_BOUNDS = Object.freeze({
  studio: Object.freeze({ minX: -3.0, maxX: 3.0, minZ: -3.0, maxZ: 3.5 }),
  atrium: Object.freeze({ minX: -5.2, maxX: 5.2, minZ: -5.2, maxZ: 5.2 }),
  garden: Object.freeze({ minX: -5.2, maxX: 5.2, minZ: -5.2, maxZ: 5.2 }),
  apartment: Object.freeze({ minX: -5.5, maxX: 5.5, minZ: -4.6, maxZ: 4.6 }),
  room1: Object.freeze({ minX: -2.10, maxX: 2.10, minZ: -1.90, maxZ: 1.90 }),
  room2: Object.freeze({ minX: -2.10, maxX: 1.80, minZ: -2.00, maxZ: 2.05 }),
  kitchen: Object.freeze({ minX: -1.5, maxX: 1.4, minZ: -1.6, maxZ: 1.6 }),
  milano: Object.freeze({ minX: -3.6, maxX: 3.2, minZ: -1.8, maxZ: 1.4 })
});

/**
 * Test whether a 2D coordinate falls inside an AABB box with optional clearance margin
 * @param {number} x
 * @param {number} z
 * @param {Object} box - { minX, maxX, minZ, maxZ }
 * @param {number} [margin=0]
 * @returns {boolean}
 */
export function isPointInAABB(x, z, box, margin = 0) {
  if (!box) return false;
  return (
    x >= box.minX - margin &&
    x <= box.maxX + margin &&
    z >= box.minZ - margin &&
    z <= box.maxZ + margin
  );
}

/**
 * Test whether a 2D coordinate collides with any obstacle in the environment
 * @param {number} x
 * @param {number} z
 * @param {string|Array} envOrObstacles - Environment key ('studio'|'atrium'|'garden') or obstacle array
 * @param {number} [margin=DEFAULT_CLEARANCE]
 * @returns {boolean}
 */
export function isBlocked(x, z, envOrObstacles, margin = DEFAULT_CLEARANCE) {
  // If the coordinate is inside an officially registered open doorway, it is passable
  const envKey = typeof envOrObstacles === 'string' ? envOrObstacles : 'studio';
  if (typeof envOrObstacles === 'string' && isInOpenDoorway(x, z, envKey)) {
    return false;
  }

  const obstacles = Array.isArray(envOrObstacles)
    ? envOrObstacles
    : (ENV_OBSTACLES[envOrObstacles] || []);

  for (let i = 0; i < obstacles.length; i++) {
    const o = obstacles[i];
    if (
      x >= o.minX - margin &&
      x <= o.maxX + margin &&
      z >= o.minZ - margin &&
      z <= o.maxZ + margin
    ) {
      return true;
    }
  }
  return false;
}

/**
 * Snap a potentially blocked coordinate to the nearest unblocked cell via outward spiral search
 * @param {{x: number, z: number}} pos
 * @param {string|Array} envOrObstacles
 * @param {number} [margin=DEFAULT_CLEARANCE]
 * @param {number} [maxRadius=12]
 * @param {number} [step=0.25]
 * @returns {{x: number, z: number}}
 */
export function snapToWalkable(pos, envOrObstacles, margin = DEFAULT_CLEARANCE, maxRadius = 12, step = 0.25) {
  if (!isBlocked(pos.x, pos.z, envOrObstacles, margin)) {
    return { x: pos.x, z: pos.z };
  }

  for (let r = 1; r <= maxRadius; r++) {
    for (let dx = -r; dx <= r; dx++) {
      for (let dz = -r; dz <= r; dz++) {
        if (Math.abs(dx) !== r && Math.abs(dz) !== r) continue;
        const testX = Math.round((pos.x + dx * step) * 100) / 100;
        const testZ = Math.round((pos.z + dz * step) * 100) / 100;
        if (!isBlocked(testX, testZ, envOrObstacles, margin)) {
          return { x: testX, z: testZ };
        }
      }
    }
  }

  return { x: pos.x, z: pos.z };
}

/**
 * Retrieve the reachable pedestrian approach coordinate for a given POI or POI ID
 * @param {Object|string} poiOrId
 * @param {string} [env='studio']
 * @returns {{x: number, z: number}}
 */
export function getApproachPoint(poiOrId, env = 'studio') {
  const id = typeof poiOrId === 'string' ? poiOrId : poiOrId?.id;
  if (id && POI_APPROACH_POINTS[id]) {
    return { x: POI_APPROACH_POINTS[id].x, z: POI_APPROACH_POINTS[id].z };
  }
  if (poiOrId?.pos) {
    return snapToWalkable({ x: poiOrId.pos.x, z: poiOrId.pos.z }, env, DEFAULT_CLEARANCE);
  }
  return { x: 0, z: 0 };
}
