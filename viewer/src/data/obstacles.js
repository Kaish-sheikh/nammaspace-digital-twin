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

const MYFLOOR_ANGLE = (22.5 * Math.PI) / 180;
const MYFLOOR_COS = Math.cos(MYFLOOR_ANGLE);
const MYFLOOR_SIN = Math.sin(MYFLOOR_ANGLE);

function makeMyFloorOBB({ id, name, uMin, uMax, vMin, vMax, type, desc }) {
  const midU = (uMin + uMax) / 2;
  const midV = (vMin + vMax) / 2;
  const halfW = (uMax - uMin) / 2;
  const halfD = (vMax - vMin) / 2;
  const cx = Math.round((midU * MYFLOOR_COS + midV * MYFLOOR_SIN) * 1000) / 1000;
  const cz = Math.round((-midU * MYFLOOR_SIN + midV * MYFLOOR_COS) * 1000) / 1000;
  const extX = Math.abs(halfW * MYFLOOR_COS) + Math.abs(halfD * MYFLOOR_SIN);
  const extZ = Math.abs(halfW * MYFLOOR_SIN) + Math.abs(halfD * MYFLOOR_COS);
  return {
    id,
    name,
    cx,
    cz,
    halfW,
    halfD,
    angle: MYFLOOR_ANGLE,
    minX: Math.round((cx - extX) * 1000) / 1000,
    maxX: Math.round((cx + extX) * 1000) / 1000,
    minZ: Math.round((cz - extZ) * 1000) / 1000,
    maxZ: Math.round((cz + extZ) * 1000) / 1000,
    type,
    desc
  };
}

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
  myfloor: Object.freeze({
    id: 'myfloor_shell',
    name: 'My Floor Perimeter',
    minX: -5.5,
    maxX: 6.5,
    minZ: -7.5,
    maxZ: 7.5,
    doorways: []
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
  }),
  apartment: Object.freeze({
    id: 'apartment_shell',
    name: 'Apartment Perimeter',
    minX: -6.8,
    maxX: 6.8,
    minZ: -6.2,
    maxZ: 6.2,
    doorways: []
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
  const shell = getRoomBoundary(envKey);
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
  const shell = getRoomBoundary(envKey);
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
  myfloor: [
    // --- 22.5°-Aligned Perimeter Enclosure Walls (8 Watertight Segments) ---
    makeMyFloorOBB({
      id: 'myfloor_wall_n',
      name: 'North Kitchen & Washbasin Wall',
      uMin: -3.10, uMax: 3.00, vMin: -7.10, vMax: -6.70,
      type: 'wall', desc: 'North exterior wall behind kitchen counters and washbasin alcove'
    }),
    makeMyFloorOBB({
      id: 'myfloor_wall_nw',
      name: 'NW Alcove West Wall',
      uMin: -3.10, uMax: -2.70, vMin: -7.10, vMax: -3.30,
      type: 'wall', desc: 'West tiled wall behind pedestal sink and RO purifier'
    }),
    makeMyFloorOBB({
      id: 'myfloor_wall_nw_step',
      name: 'NW Partition Step Wall',
      uMin: -5.30, uMax: -2.70, vMin: -3.70, vMax: -3.30,
      type: 'wall', desc: 'Step wall connecting NW washbasin alcove to West bedroom shell'
    }),
    makeMyFloorOBB({
      id: 'myfloor_wall_w',
      name: 'West Bedroom & Living Wall',
      uMin: -5.30, uMax: -4.90, vMin: -3.70, vMax: 6.90,
      type: 'wall', desc: 'West exterior wall behind wooden bed, study desk, and green sofa'
    }),
    makeMyFloorOBB({
      id: 'myfloor_wall_s',
      name: 'South Entry Wall',
      uMin: -5.30, uMax: 4.80, vMin: 6.50, vMax: 6.90,
      type: 'wall', desc: 'South entry wall housing wardrobe, cabinet, and red grilled entrance door'
    }),
    makeMyFloorOBB({
      id: 'myfloor_wall_se',
      name: 'SE Alcove East Wall',
      uMin: 4.40, uMax: 4.80, vMin: 0.20, vMax: 6.90,
      type: 'wall', desc: 'East exterior wall along SE alcove and Viva door'
    }),
    makeMyFloorOBB({
      id: 'myfloor_wall_e_step',
      name: 'East Metal-Bed Partition Step',
      uMin: 2.60, uMax: 4.80, vMin: 0.20, vMax: 0.60,
      type: 'wall', desc: 'Recessed East step wall behind metal bed headboard'
    }),
    makeMyFloorOBB({
      id: 'myfloor_wall_ne',
      name: 'NE Kitchen East Wall',
      uMin: 2.60, uMax: 3.00, vMin: -7.10, vMax: 0.60,
      type: 'wall', desc: 'East kitchen wall behind stove, spice rack, and blue fridge'
    }),

    // --- 17 Calibrated Interior Furniture, Pillar & Fixture OBBs ---
    makeMyFloorOBB({
      id: 'myfloor_east_pillar',
      name: 'Dark-Tiled Structural Column',
      uMin: 0.95, uMax: 1.95, vMin: -1.75, vMax: -0.45,
      type: 'pillar', desc: 'Interior structural column separating dining zone from fridge alcove'
    }),
    makeMyFloorOBB({
      id: 'myfloor_wooden_bed',
      name: 'Large Wooden Bed',
      uMin: -5.10, uMax: -2.45, vMin: -2.65, vMax: 0.55,
      type: 'furniture', desc: 'West-central wooden bed with checkered quilt'
    }),
    makeMyFloorOBB({
      id: 'myfloor_curtain_rack',
      name: 'Beige-Curtained Storage Rack',
      uMin: -5.10, uMax: -2.45, vMin: -3.50, vMax: -2.65,
      type: 'furniture', desc: 'Slotted-angle steel storage rack with beige curtains north of wooden bed'
    }),
    makeMyFloorOBB({
      id: 'myfloor_study_desk',
      name: 'Study Desk & Swivel Chair',
      uMin: -4.95, uMax: -2.45, vMin: 0.55, vMax: 2.45,
      type: 'furniture', desc: 'West study desk and brown swivel office chair'
    }),
    makeMyFloorOBB({
      id: 'myfloor_sw_sofa',
      name: 'Green-Cushioned Wooden Sofa',
      uMin: -4.90, uMax: -2.95, vMin: 2.45, vMax: 5.70,
      type: 'furniture', desc: 'SW green-cushioned wooden sofa/diwan along West curtains'
    }),
    makeMyFloorOBB({
      id: 'myfloor_south_wardrobe',
      name: 'Almirah Wardrobe & Suitcase',
      uMin: -3.30, uMax: -1.45, vMin: 5.65, vMax: 6.65,
      type: 'furniture', desc: 'Tall white-and-magenta steel wardrobe with mirror and blue suitcase'
    }),
    makeMyFloorOBB({
      id: 'myfloor_south_cabinet',
      name: 'Beige Rolling Cabinet',
      uMin: -1.45, uMax: -0.25, vMin: 5.65, vMax: 6.55,
      type: 'furniture', desc: 'Compact beige rolling cabinet beside the South entrance gate'
    }),
    makeMyFloorOBB({
      id: 'myfloor_se_tv_cabinet',
      name: 'SE Wooden TV Cabinet & Fan',
      uMin: 1.55, uMax: 3.65, vMin: 5.25, vMax: 6.55,
      type: 'furniture', desc: 'SE wooden media cabinet and pedestal fan'
    }),
    makeMyFloorOBB({
      id: 'myfloor_green_armchair',
      name: 'Green-Cushioned Wooden Armchair',
      uMin: -0.85, uMax: 0.65, vMin: -0.20, vMax: 1.05,
      type: 'furniture', desc: 'Central wooden armchair with green cloth cover bordering the main aisle'
    }),
    makeMyFloorOBB({
      id: 'myfloor_dining_table',
      name: 'Dining Table & Chevron Chairs',
      uMin: -0.85, uMax: 0.95, vMin: -2.85, vMax: -0.20,
      type: 'furniture', desc: 'Central dining table with surrounding chevron-upholstered dining chairs'
    }),
    makeMyFloorOBB({
      id: 'myfloor_east_bed',
      name: 'East Metal-Frame Bed',
      uMin: 0.65, uMax: 3.80, vMin: 0.35, vMax: 3.85,
      type: 'furniture', desc: 'Metal-frame bed with floral bedding and green-cushioned bench along East wing'
    }),
    makeMyFloorOBB({
      id: 'myfloor_se_alcove_furniture',
      name: 'SE Blanket Shelf & Armchair',
      uMin: 3.65, uMax: 4.55, vMin: 0.50, vMax: 3.85,
      type: 'furniture', desc: 'Stacked blanket shelf and secondary green armchair against East wall'
    }),
    makeMyFloorOBB({
      id: 'myfloor_blue_fridge',
      name: 'Dark-Blue Single-Door Fridge',
      uMin: 0.95, uMax: 2.65, vMin: -3.35, vMax: -1.65,
      type: 'furniture', desc: 'Single-door refrigerator between structural pillar and East kitchen counter'
    }),
    makeMyFloorOBB({
      id: 'myfloor_kitchen_ne_counter',
      name: 'East Granite Kitchen Counter',
      uMin: 1.45, uMax: 2.80, vMin: -6.70, vMax: -3.35,
      type: 'counter', desc: 'Black granite kitchen counter with 2-burner gas stove and spice rack'
    }),
    makeMyFloorOBB({
      id: 'myfloor_kitchen_n_counter',
      name: 'North Granite Kitchen Counter & Veg Rack',
      uMin: -0.45, uMax: 2.80, vMin: -6.95, vMax: -5.65,
      type: 'counter', desc: 'North kitchen counter with mixer-grinder and 3-tier blue vegetable rack'
    }),
    makeMyFloorOBB({
      id: 'myfloor_washbasin_sink',
      name: 'Pedestal Sink & RO Purifier',
      uMin: -2.95, uMax: -1.95, vMin: -6.70, vMax: -4.85,
      type: 'furniture', desc: 'NW washbasin pedestal sink, mirror, and wall-mounted RO water purifier'
    }),
    makeMyFloorOBB({
      id: 'myfloor_washbasin_stool',
      name: 'Water Jug Stool',
      uMin: -2.90, uMax: -2.00, vMin: -4.85, vMax: -3.50,
      type: 'furniture', desc: 'Grey utility stool with red-and-white water jug at NW alcove entrance'
    })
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
  ],
  apartment: [
    // Outer Perimeter Boundary Walls
    {
      id: 'apt_wall_n',
      name: 'North Boundary Wall',
      minX: -6.6, maxX: 6.6, minZ: -6.1, maxZ: -5.8,
      type: 'wall', desc: 'North exterior perimeter wall'
    },
    {
      id: 'apt_wall_s',
      name: 'South Boundary Wall',
      minX: -6.6, maxX: 6.6, minZ: 5.8, maxZ: 6.1,
      type: 'wall', desc: 'South exterior perimeter wall'
    },
    {
      id: 'apt_wall_w',
      name: 'West Boundary Wall',
      minX: -6.6, maxX: -6.3, minZ: -6.0, maxZ: 6.0,
      type: 'wall', desc: 'West exterior perimeter wall'
    },
    {
      id: 'apt_wall_e',
      name: 'East Boundary Wall',
      minX: 6.3, maxX: 6.6, minZ: -6.0, maxZ: 6.0,
      type: 'wall', desc: 'East exterior perimeter wall'
    },

    // Interior Structural & Partition Walls (Updated per user architectural layout)
    {
      id: 'apt_part_bed',
      name: 'Master Bedroom Left Partition Wall',
      minX: 1.1, maxX: 1.3, minZ: -0.5, maxZ: 5.8,
      type: 'wall', desc: 'Master bedroom partition wall relocated next to bedroom (extended purple vertical line)'
    },
    {
      id: 'apt_part_living_n_left',
      name: 'Living North Partition Wall (Left)',
      minX: -3.5, maxX: -0.5, minZ: 0.35, maxZ: 0.65,
      type: 'wall', desc: 'Living lounge north boundary wall (purple horizontal line)'
    },
    {
      id: 'apt_part_living_n_right',
      name: 'Living North Partition Wall (Right)',
      minX: 0.5, maxX: 1.2, minZ: 0.35, maxZ: 0.65,
      type: 'wall', desc: 'Living lounge north boundary wall right segment (purple horizontal line)'
    },
    {
      id: 'apt_part_bed_n',
      name: 'Master Bedroom North Wall',
      minX: 3.2, maxX: 6.4, minZ: 0.35, maxZ: 0.65,
      type: 'wall', desc: 'Master bedroom north boundary wall (corridor at x=1.2 to 3.2 is open for entry)'
    },
    {
      id: 'apt_part_foyer_corridor',
      name: 'East Foyer & Kitchen Corridor Wall',
      minX: 3.05, maxX: 3.35, minZ: -5.8, maxZ: -0.5,
      type: 'wall', desc: 'Vertical wall running along east side of foyer and kitchen (yellow line segment removed)'
    },
    {
      id: 'apt_part_foyer_e_h',
      name: 'Foyer East Horizontal Divider',
      minX: 3.2, maxX: 6.4, minZ: -0.65, maxZ: -0.35,
      type: 'wall', desc: 'Horizontal partition wall to the east of foyer (purple line)'
    },
    {
      id: 'apt_part_dining_w',
      name: 'Dining West Boundary Wall',
      minX: -2.55, maxX: -2.25, minZ: -3.2, maxZ: -1.2,
      type: 'wall', desc: 'Vertical partition dividing dining concourse from west corridor (purple line)'
    },
    {
      id: 'apt_part_dining_n',
      name: 'Kitchen-Dining Boundary Wall',
      minX: -2.4, maxX: -0.5, minZ: -3.35, maxZ: -3.05,
      type: 'wall', desc: 'Horizontal partition between dining and north kitchen'
    },
    {
      id: 'apt_part_nw_h',
      name: 'North-West Corridor Boundary Wall',
      minX: -6.4, maxX: -2.4, minZ: -1.35, maxZ: -1.05,
      type: 'wall', desc: 'Horizontal boundary wall above study and west corridor'
    },
    {
      id: 'apt_part_study_w',
      name: 'Study Alcove Partition Wall',
      minX: -3.65, maxX: -3.35, minZ: 0.5, maxZ: 5.8,
      type: 'wall', desc: 'Vertical partition dividing kitchen from study room'
    },

    // Physical Furniture & Fixtures
    {
      id: 'apt_couch',
      name: 'Living Sectional Sofa',
      minX: 0.4, maxX: 2.4, minZ: -5.2, maxZ: -3.8,
      type: 'furniture', desc: 'Contemporary sectional sofa ensemble in North Lounge'
    },
    {
      id: 'apt_tv_unit',
      name: 'Media Console Credenza',
      minX: -3.3, maxX: -2.3, minZ: 3.8, maxZ: 5.2,
      type: 'furniture', desc: 'Study room media credenza'
    },
    {
      id: 'apt_dining_set',
      name: 'Dining Table & Chairs',
      minX: -1.3, maxX: 0.3, minZ: -2.6, maxZ: -0.8,
      type: 'furniture', desc: 'Hardwood 6-seater dining table set'
    },
    {
      id: 'apt_master_bed',
      name: 'King Platform Bed',
      minX: 3.8, maxX: 6.0, minZ: 3.0, maxZ: 5.2,
      type: 'furniture', desc: 'King platform bed in master bedroom suite'
    },
    {
      id: 'apt_kitchen_counter',
      name: 'Quartz Kitchen Counter & Sink',
      minX: -6.2, maxX: -5.0, minZ: 0.8, maxZ: 2.2,
      type: 'counter', desc: 'Kitchen quartz preparation counter and sink'
    },
    {
      id: 'apt_kitchen_fridge',
      name: 'Double-Door Refrigerator',
      minX: -6.2, maxX: -5.0, minZ: 3.4, maxZ: 4.6,
      type: 'furniture', desc: 'Double-door refrigerator appliance'
    },
    {
      id: 'apt_study_desk',
      name: 'Study Desk & Bookshelf',
      minX: -2.0, maxX: 0.2, minZ: 3.4, maxZ: 4.8,
      type: 'furniture', desc: 'Workstation desk and reference bookshelf in Study Alcove'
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
  myfloor: Object.freeze((ENV_OBSTACLES.myfloor || []).filter(o => o.type !== 'wall')),
  milano: Object.freeze((ENV_OBSTACLES.milano || []).filter(o => o.type !== 'wall')),
  apartment: Object.freeze((ENV_OBSTACLES.apartment || []).filter(o => o.type !== 'wall'))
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

  // --- My Floor (7 POIs) ---
  myfloor_center: Object.freeze({ x: -1.36, z: 0.78 }),
  myfloor_north: Object.freeze({ x: -1.65, z: -3.65 }),
  myfloor_kitchen: Object.freeze({ x: -1.45, z: -4.25 }),
  myfloor_washbasin: Object.freeze({ x: -3.15, z: -3.95 }),
  myfloor_living: Object.freeze({ x: -0.81, z: 3.80 }),
  myfloor_east_wing: Object.freeze({ x: 3.05, z: 3.65 }),
  myfloor_entrance: Object.freeze({ x: 2.50, z: 4.55 }),

  // --- Milano Nail Shop (6 POIs) ---
  milano_reception: Object.freeze({ x: -2.60, z: 0.60 }),
  milano_manicure_west: Object.freeze({ x: -1.80, z: 0.15 }),
  milano_pedicure_east: Object.freeze({ x: 2.20, z: 0.45 }),
  milano_nail_art_station: Object.freeze({ x: 0.00, z: 0.35 }),
  milano_supply_display: Object.freeze({ x: 2.50, z: 0.80 }),
  milano_lounge: Object.freeze({ x: -0.50, z: -0.80 }),

  // --- Apartment Showcase (6 POIs) ---
  apartment_entry_foyer: Object.freeze({ x: 1.80, z: -1.40 }),
  apartment_living_lounge: Object.freeze({ x: 1.20, z: -3.50 }),
  apartment_dining_island: Object.freeze({ x: -0.50, z: -0.40 }),
  apartment_master_bedroom: Object.freeze({ x: 3.50, z: 2.00 }),
  apartment_modern_kitchen: Object.freeze({ x: -4.20, z: 2.50 }),
  apartment_study_alcove: Object.freeze({ x: -0.50, z: 2.50 })
});

/**
 * Spatial Walkable Bounds per Environment (Room Limits)
 */
export const ENVIRONMENT_WALKABLE_BOUNDS = Object.freeze({
  studio: Object.freeze({ minX: -3.0, maxX: 3.0, minZ: -3.0, maxZ: 3.5 }),
  atrium: Object.freeze({ minX: -5.2, maxX: 5.2, minZ: -5.2, maxZ: 5.2 }),
  garden: Object.freeze({ minX: -5.2, maxX: 5.2, minZ: -5.2, maxZ: 5.2 }),
  myfloor: Object.freeze({ minX: -5.5, maxX: 6.5, minZ: -7.5, maxZ: 7.5 }),
  milano: Object.freeze({ minX: -3.6, maxX: 3.2, minZ: -1.8, maxZ: 1.4 }),
  apartment: Object.freeze({ minX: -6.8, maxX: 6.8, minZ: -6.2, maxZ: 6.2 })
});

/**
 * Test whether a 2D coordinate falls inside an AABB or OBB box with optional clearance margin
 * @param {number} x
 * @param {number} z
 * @param {Object} box - { minX, maxX, minZ, maxZ } or OBB { cx, cz, halfW, halfD, angle }
 * @param {number} [margin=0]
 * @returns {boolean}
 */
export function isPointInAABB(x, z, box, margin = 0) {
  if (!box) return false;
  if (box.angle !== undefined && box.cx !== undefined && box.cz !== undefined && box.halfW !== undefined && box.halfD !== undefined) {
    const c = Math.cos(box.angle);
    const s = Math.sin(box.angle);
    const dx = x - box.cx;
    const dz = z - box.cz;
    const lu = dx * c - dz * s;
    const lv = dx * s + dz * c;
    const cu = Math.max(-box.halfW, Math.min(box.halfW, lu));
    const cv = Math.max(-box.halfD, Math.min(box.halfD, lv));
    return Math.hypot(lu - cu, lv - cv) <= margin;
  }
  return (
    x >= box.minX - margin &&
    x <= box.maxX + margin &&
    z >= box.minZ - margin &&
    z <= box.maxZ + margin
  );
}

/**
 * Test whether a 2D coordinate collides with any obstacle (OBB, cylinder, or AABB) in the environment
 * @param {number} x
 * @param {number} z
 * @param {string|Array} envOrObstacles - Environment key ('studio'|'atrium'|'garden'|'myfloor'|'milano') or obstacle array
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
    : getObstacles(envOrObstacles);

  for (let i = 0; i < obstacles.length; i++) {
    const o = obstacles[i];
    if (o.radius) {
      const cx = o.centerX || 0;
      const cz = o.centerZ || 0;
      if (Math.hypot(x - cx, z - cz) < o.radius + margin) {
        return true;
      }
    } else if (o.angle !== undefined && o.cx !== undefined && o.cz !== undefined && o.halfW !== undefined && o.halfD !== undefined) {
      const c = Math.cos(o.angle);
      const s = Math.sin(o.angle);
      const dx = x - o.cx;
      const dz = z - o.cz;
      const lu = dx * c - dz * s;
      const lv = dx * s + dz * c;
      const cu = Math.max(-o.halfW, Math.min(o.halfW, lu));
      const cv = Math.max(-o.halfD, Math.min(o.halfD, lv));
      if (Math.hypot(lu - cu, lv - cv) < margin) {
        return true;
      }
    } else if (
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

// ==========================================
// 🔄 DYNAMIC ROUND 3 VENUE REGISTRY
// ==========================================
const dynamicObstacles = {};
const dynamicRoomBoundaries = {};
const dynamicWalkableBounds = {};

export function registerDynamicVenueObstacles(envKey, { obstacles = [], roomBoundary = null, walkableBounds = null } = {}) {
  dynamicObstacles[envKey] = obstacles;
  if (roomBoundary) dynamicRoomBoundaries[envKey] = roomBoundary;
  if (walkableBounds) dynamicWalkableBounds[envKey] = walkableBounds;
}

export function getObstacles(envKey) {
  return ENV_OBSTACLES[envKey] || dynamicObstacles[envKey] || [];
}

export function getRoomBoundary(envKey) {
  return ROOM_BOUNDARIES[envKey] || dynamicRoomBoundaries[envKey] || null;
}

export function getWalkableBounds(envKey) {
  return ENVIRONMENT_WALKABLE_BOUNDS[envKey] || dynamicWalkableBounds[envKey] || null;
}
