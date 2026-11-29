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

const MYFLOOR_ANGLE = (22.5 * Math.PI) / 180;
const MYFLOOR_COS = Math.cos(MYFLOOR_ANGLE);
const MYFLOOR_SIN = Math.sin(MYFLOOR_ANGLE);

function uvPoint(u, v) {
  return {
    x: Math.round((u * MYFLOOR_COS + v * MYFLOOR_SIN) * 1000) / 1000,
    z: Math.round((-u * MYFLOOR_SIN + v * MYFLOOR_COS) * 1000) / 1000
  };
}

function makeRotatedZone({ id, name, badge, color, fillColor, strokeColor, uMin, uMax, vMin, vMax, labelU, labelV, desc }) {
  const polygon = [
    uvPoint(uMin, vMin),
    uvPoint(uMax, vMin),
    uvPoint(uMax, vMax),
    uvPoint(uMin, vMax)
  ];
  const center = uvPoint((uMin + uMax) / 2, (vMin + vMax) / 2);
  const labelPos = uvPoint(labelU ?? (uMin + uMax) / 2, labelV ?? (vMin + vMax) / 2);
  const xs = polygon.map(p => p.x);
  const zs = polygon.map(p => p.z);
  return {
    id,
    name,
    badge,
    color,
    fillColor,
    strokeColor,
    bounds: {
      minX: Math.min(...xs),
      maxX: Math.max(...xs),
      minZ: Math.min(...zs),
      maxZ: Math.max(...zs)
    },
    obb: {
      cx: center.x,
      cz: center.z,
      halfW: (uMax - uMin) / 2,
      halfD: (vMax - vMin) / 2,
      angle: MYFLOOR_ANGLE
    },
    labelPos,
    polygon,
    desc
  };
}

function makeRotatedFurniture({ id, name, uMin, uMax, vMin, vMax, color }) {
  const center = uvPoint((uMin + uMax) / 2, (vMin + vMax) / 2);
  const halfW = (uMax - uMin) / 2;
  const halfD = (vMax - vMin) / 2;
  const extX = Math.abs(halfW * MYFLOOR_COS) + Math.abs(halfD * MYFLOOR_SIN);
  const extZ = Math.abs(halfW * MYFLOOR_SIN) + Math.abs(halfD * MYFLOOR_COS);
  return {
    id,
    name,
    cx: center.x,
    cz: center.z,
    halfW,
    halfD,
    angle: MYFLOOR_ANGLE,
    minX: Math.round((center.x - extX) * 1000) / 1000,
    maxX: Math.round((center.x + extX) * 1000) / 1000,
    minZ: Math.round((center.z - extZ) * 1000) / 1000,
    maxZ: Math.round((center.z + extZ) * 1000) / 1000,
    color
  };
}

function makeRotatedWall(u1, v1, u2, v2, thickness = 0.16, type = 'outer') {
  const p1 = uvPoint(u1, v1);
  const p2 = uvPoint(u2, v2);
  return { x1: p1.x, z1: p1.z, x2: p2.x, z2: p2.z, thickness, type };
}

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
    title: 'Architectural Blueprint — My Floor (22.5° Aligned)',
    bounds: { minX: -6.0, maxX: 6.8, minZ: -7.5, maxZ: 7.8 },
    origin: { x: 0, z: 0 },
    zones: [
      makeRotatedZone({
        id: 'zone_myfloor_foyer',
        name: 'South Entry Foyer',
        badge: 'ENTRY',
        color: '#ec4899',
        fillColor: 'rgba(236, 72, 153, 0.14)',
        strokeColor: 'rgba(236, 72, 153, 0.55)',
        uMin: -3.30, uMax: 3.60, vMin: 3.80, vMax: 6.50,
        labelU: 0.30, labelV: 4.85,
        desc: 'South entry foyer with red metal grilled gate, almirah wardrobe, and rolling cabinet.'
      }),
      makeRotatedZone({
        id: 'zone_myfloor_living',
        name: 'West Living & Study',
        badge: 'LIVING',
        color: '#3b82f6',
        fillColor: 'rgba(59, 130, 246, 0.14)',
        strokeColor: 'rgba(59, 130, 246, 0.55)',
        uMin: -5.00, uMax: -2.40, vMin: 0.55, vMax: 5.70,
        labelU: -3.70, labelV: 2.55,
        desc: 'Green wooden sofa/diwan, study desk, and brown swivel office chair.'
      }),
      makeRotatedZone({
        id: 'zone_myfloor_bedroom_w',
        name: 'West Bedroom Wing',
        badge: 'BEDROOM W',
        color: '#6366f1',
        fillColor: 'rgba(99, 102, 241, 0.14)',
        strokeColor: 'rgba(99, 102, 241, 0.55)',
        uMin: -5.00, uMax: -2.40, vMin: -3.50, vMax: 0.55,
        labelU: -3.75, labelV: -2.20,
        desc: 'Large wooden bed and beige-curtained steel storage rack.'
      }),
      makeRotatedZone({
        id: 'zone_myfloor_concourse',
        name: 'Central Dining & Aisle',
        badge: 'CONCOURSE',
        color: '#38bdf8',
        fillColor: 'rgba(56, 189, 248, 0.15)',
        strokeColor: 'rgba(56, 189, 248, 0.58)',
        uMin: -2.40, uMax: 1.05, vMin: -2.90, vMax: 3.80,
        labelU: -1.45, labelV: 2.35,
        desc: 'Primary 1.6m N–S central aisle, green armchair, and central dining table.'
      }),
      makeRotatedZone({
        id: 'zone_myfloor_east',
        name: 'East Sleeping & SE Alcove',
        badge: 'EAST WING',
        color: '#8b5cf6',
        fillColor: 'rgba(139, 92, 246, 0.14)',
        strokeColor: 'rgba(139, 92, 246, 0.55)',
        uMin: 1.05, uMax: 4.50, vMin: 0.35, vMax: 5.25,
        labelU: 2.55, labelV: 4.55,
        desc: 'Metal-frame bed, blanket shelf, secondary armchair, and Viva door landing.'
      }),
      makeRotatedZone({
        id: 'zone_myfloor_washbasin',
        name: 'NW Washbasin Alcove',
        badge: 'UTILITY',
        color: '#06b6d4',
        fillColor: 'rgba(6, 182, 212, 0.15)',
        strokeColor: 'rgba(6, 182, 212, 0.55)',
        uMin: -2.80, uMax: -0.55, vMin: -6.70, vMax: -3.00,
        labelU: -0.95, labelV: -5.15,
        desc: 'Pedestal washbasin sink, RO water purifier, water-jug stool, and blue mat.'
      }),
      makeRotatedZone({
        id: 'zone_myfloor_kitchen',
        name: 'North-East Kitchen',
        badge: 'KITCHEN',
        color: '#f59e0b',
        fillColor: 'rgba(245, 158, 11, 0.15)',
        strokeColor: 'rgba(245, 158, 11, 0.55)',
        uMin: -0.55, uMax: 2.75, vMin: -6.70, vMax: -2.90,
        labelU: 0.45, labelV: -4.05,
        desc: 'L-shaped black granite counters, gas stove, spice rack, vegetable rack, and blue fridge.'
      })
    ],
    walls: [
      // Outer 22.5°-aligned Perimeter Shell
      makeRotatedWall(-2.90, -6.90, 2.80, -6.90, 0.18, 'outer'), // North Wall
      makeRotatedWall(2.80, -6.90, 2.80, 0.40, 0.18, 'outer'),   // NE Kitchen East Wall
      makeRotatedWall(2.80, 0.40, 4.60, 0.40, 0.18, 'outer'),    // East Metal-Bed Step
      makeRotatedWall(4.60, 0.40, 4.60, 6.70, 0.18, 'outer'),    // SE Alcove East Wall
      makeRotatedWall(4.60, 6.70, -5.10, 6.70, 0.18, 'outer'),   // South Entry Wall
      makeRotatedWall(-5.10, 6.70, -5.10, -3.50, 0.18, 'outer'), // West Living/Bedroom Wall
      makeRotatedWall(-5.10, -3.50, -2.90, -3.50, 0.18, 'outer'),// NW Step Partition
      makeRotatedWall(-2.90, -3.50, -2.90, -6.90, 0.18, 'outer'),// NW Alcove West Wall
      // Interior Structural Column
      makeRotatedWall(1.05, -1.75, 1.95, -1.75, 0.12, 'inner'),
      makeRotatedWall(1.95, -1.75, 1.95, -0.45, 0.12, 'inner'),
      makeRotatedWall(1.95, -0.45, 1.05, -0.45, 0.12, 'inner'),
      makeRotatedWall(1.05, -0.45, 1.05, -1.75, 0.12, 'inner')
    ],
    openings: [
      { id: 'myfloor_red_gate', name: 'Red Metal Grilled Entrance', ...makeRotatedWall(0.20, 6.65, 1.30, 6.65, 0.10, 'entrance'), type: 'entrance' },
      { id: 'myfloor_viva_door', name: 'SE Viva Door', ...makeRotatedWall(4.55, 4.20, 4.55, 5.40, 0.10, 'entrance'), type: 'entrance' },
      { id: 'myfloor_nw_curtains', name: 'NW Brown-Gold Curtained Opening', ...makeRotatedWall(-2.60, -6.85, -0.60, -6.85, 0.10, 'window'), type: 'window' }
    ],
    furniture: [
      makeRotatedFurniture({ id: 'myfloor_wooden_bed', name: 'Wooden Bed', uMin: -5.10, uMax: -2.45, vMin: -2.65, vMax: 0.55, color: '#6366f1' }),
      makeRotatedFurniture({ id: 'myfloor_curtain_rack', name: 'Storage Rack', uMin: -5.10, uMax: -2.45, vMin: -3.50, vMax: -2.65, color: '#94a3b8' }),
      makeRotatedFurniture({ id: 'myfloor_study_desk', name: 'Study Desk', uMin: -4.95, uMax: -2.45, vMin: 0.55, vMax: 2.45, color: '#3b82f6' }),
      makeRotatedFurniture({ id: 'myfloor_sw_sofa', name: 'Green Sofa', uMin: -4.90, uMax: -2.95, vMin: 2.45, vMax: 5.70, color: '#10b981' }),
      makeRotatedFurniture({ id: 'myfloor_south_wardrobe', name: 'Wardrobe', uMin: -3.30, uMax: -1.45, vMin: 5.65, vMax: 6.65, color: '#ec4899' }),
      makeRotatedFurniture({ id: 'myfloor_south_cabinet', name: 'Cabinet', uMin: -1.45, uMax: -0.25, vMin: 5.65, vMax: 6.55, color: '#f59e0b' }),
      makeRotatedFurniture({ id: 'myfloor_se_tv_cabinet', name: 'TV Cabinet', uMin: 1.55, uMax: 3.65, vMin: 5.25, vMax: 6.55, color: '#f59e0b' }),
      makeRotatedFurniture({ id: 'myfloor_green_armchair', name: 'Armchair', uMin: -0.85, uMax: 0.65, vMin: -0.20, vMax: 1.05, color: '#10b981' }),
      makeRotatedFurniture({ id: 'myfloor_dining_table', name: 'Dining Set', uMin: -0.85, uMax: 0.95, vMin: -2.85, vMax: -0.20, color: '#38bdf8' }),
      makeRotatedFurniture({ id: 'myfloor_east_bed', name: 'Metal Bed', uMin: 0.65, uMax: 3.80, vMin: 0.35, vMax: 3.85, color: '#8b5cf6' }),
      makeRotatedFurniture({ id: 'myfloor_se_alcove_furniture', name: 'Blanket Shelf', uMin: 3.65, uMax: 4.55, vMin: 0.50, vMax: 3.85, color: '#a855f7' }),
      makeRotatedFurniture({ id: 'myfloor_east_pillar', name: 'Pillar', uMin: 0.95, uMax: 1.95, vMin: -1.75, vMax: -0.45, color: '#64748b' }),
      makeRotatedFurniture({ id: 'myfloor_blue_fridge', name: 'Fridge', uMin: 0.95, uMax: 2.65, vMin: -3.35, vMax: -1.65, color: '#3b82f6' }),
      makeRotatedFurniture({ id: 'myfloor_kitchen_ne_counter', name: 'Stove Counter', uMin: 1.45, uMax: 2.80, vMin: -6.70, vMax: -3.35, color: '#f59e0b' }),
      makeRotatedFurniture({ id: 'myfloor_kitchen_n_counter', name: 'North Counter', uMin: -0.45, uMax: 2.80, vMin: -6.95, vMax: -5.65, color: '#f59e0b' }),
      makeRotatedFurniture({ id: 'myfloor_washbasin_sink', name: 'Sink & RO', uMin: -2.95, uMax: -1.95, vMin: -6.70, vMax: -4.85, color: '#06b6d4' }),
      makeRotatedFurniture({ id: 'myfloor_washbasin_stool', name: 'Water Jug', uMin: -2.90, uMax: -2.00, vMin: -4.85, vMax: -3.50, color: '#06b6d4' })
    ]
  },

  apartment: {
    id: 'apartment',
    name: 'Apartment',
    title: 'Architectural Blueprint — Apartment (Floor-Leveled)',
    bounds: { minX: -6.8, maxX: 6.8, minZ: -6.2, maxZ: 6.2 },
    origin: { x: 0, z: 0 },
    zones: [
      {
        id: 'zone_apartment_foyer',
        name: 'Entrance Foyer',
        badge: 'FOYER',
        color: '#ec4899',
        fillColor: 'rgba(236, 72, 153, 0.14)',
        strokeColor: 'rgba(236, 72, 153, 0.55)',
        bounds: { minX: 1.0, maxX: 3.2, minZ: -3.2, maxZ: 0.5 },
        labelX: 2.1, labelZ: -1.3,
        desc: 'Entryway foyer with key console and arrival hall.'
      },
      {
        id: 'zone_apartment_dining',
        name: 'Dining Concourse',
        badge: 'DINING',
        color: '#f59e0b',
        fillColor: 'rgba(245, 158, 11, 0.14)',
        strokeColor: 'rgba(245, 158, 11, 0.55)',
        bounds: { minX: -2.4, maxX: 1.0, minZ: -3.2, maxZ: 0.5 },
        labelX: -0.7, labelZ: -1.3,
        desc: '6-person dining table and central family concourse.'
      },
      {
        id: 'zone_apartment_kitchen',
        name: 'Modular Chef Kitchen',
        badge: 'KITCHEN',
        color: '#10b981',
        fillColor: 'rgba(16, 185, 129, 0.15)',
        strokeColor: 'rgba(16, 185, 129, 0.55)',
        bounds: { minX: -0.4, maxX: 3.2, minZ: -5.8, maxZ: -3.2 },
        labelX: 1.4, labelZ: -4.5,
        desc: 'Quartz counters, induction hob, sink, and double-door fridge.'
      },
      {
        id: 'zone_apartment_living',
        name: 'Living Lounge',
        badge: 'LIVING',
        color: '#38bdf8',
        fillColor: 'rgba(56, 189, 248, 0.14)',
        strokeColor: 'rgba(56, 189, 248, 0.55)',
        bounds: { minX: -3.5, maxX: 1.2, minZ: 0.5, maxZ: 5.8 },
        labelX: -1.2, labelZ: 3.2,
        desc: 'Spacious central living area with sectional sofa and media wall.'
      },
      {
        id: 'zone_apartment_bedroom',
        name: 'Master Bedroom Suite',
        badge: 'BEDROOM',
        color: '#8b5cf6',
        fillColor: 'rgba(139, 92, 246, 0.14)',
        strokeColor: 'rgba(139, 92, 246, 0.55)',
        bounds: { minX: 1.2, maxX: 6.4, minZ: 0.5, maxZ: 5.8 },
        labelX: 3.8, labelZ: 3.2,
        desc: 'King-size platform bed, wardrobe, and east window.'
      },
      {
        id: 'zone_apartment_study',
        name: 'Study & Focus Alcove',
        badge: 'STUDY',
        color: '#06b6d4',
        fillColor: 'rgba(6, 182, 212, 0.14)',
        strokeColor: 'rgba(6, 182, 212, 0.55)',
        bounds: { minX: -6.4, maxX: -3.5, minZ: -1.2, maxZ: 5.8 },
        labelX: -4.8, labelZ: 2.5,
        desc: 'Quiet workstation desk and reference library.'
      }
    ],
    walls: [
      // Outer Perimeter Walls
      { x1: -6.5, z1: -5.9, x2: 6.5, z2: -5.9, thickness: 0.18, type: 'outer' },
      { x1: 6.5, z1: -5.9, x2: 6.5, z2: 5.9, thickness: 0.18, type: 'outer' },
      { x1: 6.5, z1: 5.9, x2: -6.5, z2: 5.9, thickness: 0.18, type: 'outer' },
      { x1: -6.5, z1: 5.9, x2: -6.5, z2: -5.9, thickness: 0.18, type: 'outer' },

      // Partition Walls (Updated per architectural drawing)
      { x1: 1.2, z1: 1.5, x2: 1.2, z2: 5.9, thickness: 0.14, type: 'inner' },  // Purple vertical line & bedroom partition (doorway at 0.5 to 1.5)
      { x1: -3.5, z1: 0.5, x2: -0.5, z2: 0.5, thickness: 0.14, type: 'inner' }, // Purple horizontal line (left of opening)
      { x1: 0.5, z1: 0.5, x2: 1.2, z2: 0.5, thickness: 0.14, type: 'inner' },  // Purple horizontal line (right of opening)
      { x1: 3.2, z1: 0.5, x2: 6.5, z2: 0.5, thickness: 0.14, type: 'inner' },  // Master bedroom north wall (entrance hallway at X=1.2 to 3.2 is fully open!)
      { x1: 3.2, z1: -5.8, x2: 3.2, z2: -0.5, thickness: 0.14, type: 'inner' }, // Corridor wall (yellow line segment removed)
      { x1: 3.2, z1: -0.5, x2: 6.5, z2: -0.5, thickness: 0.14, type: 'inner' }, // Purple horizontal divider right of foyer
      { x1: -2.4, z1: -3.2, x2: -0.5, z2: -3.2, thickness: 0.14, type: 'inner' }, // Dining north wall
      { x1: -2.4, z1: -3.2, x2: -2.4, z2: -1.2, thickness: 0.14, type: 'inner' }, // Purple dining west wall
      { x1: -6.5, z1: -1.2, x2: -2.4, z2: -1.2, thickness: 0.14, type: 'inner' }, // North-west corridor wall
      { x1: -3.5, z1: 0.5, x2: -3.5, z2: 5.9, thickness: 0.14, type: 'inner' }, // Orange line: Study vertical partition (replaces old boundary to left)
      { x1: -0.1, z1: -5.9, x2: -0.1, z2: -3.5, thickness: 0.14, type: 'inner' }  // Kitchen prep divider
    ],
    openings: [
      { id: 'apt_door_main', name: 'Main Foyer Entryway', x1: 2.8, z1: -2.8, x2: 2.8, z2: -1.8, thickness: 0.10, type: 'entrance' },
      { id: 'apt_door_bedroom', name: 'Bedroom Access Passage', x1: 1.2, z1: 0.5, x2: 1.2, z2: 1.5, thickness: 0.10, type: 'doorway' },
      { id: 'apt_door_kitchen', name: 'Kitchen Access Passage', x1: -0.5, z1: -3.2, x2: 0.5, z2: -3.2, thickness: 0.10, type: 'doorway' },
      { id: 'apt_window_living', name: 'South Living Window Wall', x1: -2.5, z1: 5.9, x2: 0.5, z2: 5.9, thickness: 0.10, type: 'window' }
    ],
    furniture: [
      { id: 'apt_f_couch', name: 'Sectional Sofa', minX: -1.8, maxX: 0.8, minZ: 3.2, maxZ: 5.0, color: '#38bdf8' },
      { id: 'apt_f_tv', name: 'Media Credenza', minX: -3.3, maxX: -2.3, minZ: 4.2, maxZ: 5.4, color: '#f59e0b' },
      { id: 'apt_f_dining', name: 'Dining Set', minX: -1.3, maxX: 0.3, minZ: -2.6, maxZ: -0.8, color: '#f59e0b' },
      { id: 'apt_f_bed', name: 'King Bed', minX: 3.8, maxX: 6.0, minZ: 3.0, maxZ: 5.2, color: '#8b5cf6' },
      { id: 'apt_f_counter', name: 'Kitchen Counter', minX: 0.4, maxX: 2.2, minZ: -5.6, maxZ: -4.4, color: '#10b981' },
      { id: 'apt_f_fridge', name: 'Fridge', minX: 0.7, maxX: 1.9, minZ: -4.3, maxZ: -3.6, color: '#3b82f6' },
      { id: 'apt_f_desk', name: 'Study Desk', minX: -5.5, maxX: -4.4, minZ: 3.6, maxZ: 4.9, color: '#06b6d4' }
    ]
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
    if (zDef.obb) {
      const c = Math.cos(zDef.obb.angle);
      const s = Math.sin(zDef.obb.angle);
      const dx = x - zDef.obb.cx;
      const dz = z - zDef.obb.cz;
      const lu = dx * c - dz * s;
      const lv = dx * s + dz * c;
      if (Math.abs(lu) <= zDef.obb.halfW && Math.abs(lv) <= zDef.obb.halfD) {
        return zDef;
      }
    } else {
      const b = zDef.bounds;
      if (x >= b.minX && x <= b.maxX && z >= b.minZ && z <= b.maxZ) {
        return zDef;
      }
    }
  }
  return null;
}
