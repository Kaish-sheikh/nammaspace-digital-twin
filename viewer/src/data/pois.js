/**
 * NammaSpace 3D Digital Twin — Multi-Environment POI Registry
 * IIT Bombay Techfest 2026–27 | Team ID: TM-F5DDFC6439C
 *
 * Provides the authoritative spatial taxonomy, 3D coordinates, and rich metadata
 * for all points of interest (Rooms, Zones, Booths, Equipment) across all 3 environments:
 * - Flagship Studio (`studio`)
 * - Commercial Atrium (`atrium`)
 * - Spatial Courtyard (`garden`)
 */

/**
 * @typedef {Object} SpatialVector3
 * @property {number} x - Lateral position in meters
 * @property {number} y - Elevation in meters (floor = 0.0, eye = 1.6)
 * @property {number} z - Longitudinal depth in meters
 */

/**
 * @typedef {'room' | 'zone' | 'booth' | 'equipment'} POICategory
 */

/**
 * @typedef {'Available' | 'Occupied' | 'Reserved' | 'Active Demo'} POIStatus
 */

/**
 * @typedef {Object} SpatialPOI
 * @property {string} id - Unique identifier slug
 * @property {string} title - Primary human-readable title
 * @property {POICategory} category - Architectural classification
 * @property {string} badge - High-contrast badge text for 3D tag
 * @property {string} roomName - Enclosing room, wing, or sector name
 * @property {string} [boothId] - Exhibition booth designation (if applicable)
 * @property {string} capacity - Seating, room occupancy, or asset spec
 * @property {string} desc - Comprehensive technical description
 * @property {string[]} keyEquipment - Major hardware, amenities, or features
 * @property {SpatialVector3} pos - 3D world position coordinates (Y-up, in meters)
 * @property {number} color - Hex color code for category/badge theming
 * @property {string} iconSvg - Scalable vector SVG icon markup
 * @property {string[]} searchTags - Keywords and synonyms for indoor fuzzy search
 * @property {POIStatus} status - Operational availability status
 */

// ==========================================
// 🎨 CATEGORY COLOR & TOKEN REGISTRY
// ==========================================

export const CATEGORY_COLORS = Object.freeze({
  room: 0x3b82f6,      // Royal Blue
  zone: 0xf59e0b,      // Amber / Gold
  booth: 0x06b6d4,     // Cyan / Teal
  equipment: 0x10b981  // Emerald Green
});

export const CATEGORY_HEX = Object.freeze({
  room: '#3b82f6',
  zone: '#f59e0b',
  booth: '#06b6d4',
  equipment: '#10b981',
  amenity: '#ec4899'   // Hot Pink for Hospitality / Refreshment Amenities
});

export const STATUS_COLORS = Object.freeze({
  'Available': '#10b981',
  'Occupied': '#ef4444',
  'Reserved': '#8b5cf6',
  'Active Demo': '#06b6d4'
});

export const ENVIRONMENT_BOUNDS = Object.freeze({
  studio: { minX: -3.2, maxX: 3.2, minZ: -3.2, maxZ: 3.8 },
  atrium: { minX: -5.5, maxX: 5.5, minZ: -5.5, maxZ: 5.5 },
  garden: { minX: -5.5, maxX: 5.5, minZ: -5.5, maxZ: 5.5 },
  myfloor: { minX: -5.5, maxX: 6.5, minZ: -7.5, maxZ: 7.5 },
  apartment: { minX: -6.8, maxX: 6.8, minZ: -6.2, maxZ: 6.2 }
});

// ==========================================
// 📍 MULTI-ENVIRONMENT POI REGISTRY (23 POIs)
// ==========================================

export const NAMMASPACE_POIS = Object.freeze({
  // ----------------------------------------------------
  // ENVIRONMENT 1: FLAGSHIP STUDIO (8 POIs)
  // ----------------------------------------------------
  studio: [
    {
      id: 'studio_meeting',
      title: 'Meeting Room 4',
      category: 'room',
      badge: 'ROOM',
      roomName: 'Executive Wing — East Concourse',
      boothId: 'CONF-04',
      capacity: '10–12 Persons',
      desc: 'Collaborative executive meeting room equipped with dual 65-inch 4K conferencing displays, beamforming mic array, and acoustic baffle wall treatments.',
      keyEquipment: ['Dual 65" 4K Displays', 'Spatial Mic Array', 'Barco Wireless ClickShare', 'Whiteboard'],
      pos: { x: 0.05, y: 0.75, z: -0.20 },
      color: 0x3b82f6,
      iconSvg: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="7" width="20" height="14" rx="2" ry="2"></rect><path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"></path></svg>',
      searchTags: ['meeting', 'conference', 'office', 'tv', 'screen', 'room 4', 'zoom', 'teams', 'east concourse', 'conf-04'],
      status: 'Available'
    },
    {
      id: 'studio_suite',
      title: 'Executive Suite A',
      category: 'room',
      badge: 'SUITE',
      roomName: 'Executive Wing — North Apex',
      boothId: 'EXEC-A',
      capacity: '2–4 Persons',
      desc: 'Private high-performance executive workstation featuring a curved ultra-wide OLED terminal, motorized sit-stand desk, and Herman Miller ergonomic seating.',
      keyEquipment: ['Curved 49" OLED Monitor', 'Sit-Stand Desk', 'Private Telepresence Terminal', 'Herman Miller Chair'],
      pos: { x: 1.80, y: 0.50, z: 1.50 },
      color: 0x3b82f6,
      iconSvg: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 20V4a2 2 0 0 0-2-2H8a2 2 0 0 0-2 2v16"></path><circle cx="14" cy="12" r="1"></circle></svg>',
      searchTags: ['suite', 'executive', 'office', 'desk', 'workstation', 'private', 'pc', 'oled', 'exec-a'],
      status: 'Occupied'
    },
    {
      id: 'studio_lounge',
      title: 'Discussion Lounge Zone',
      category: 'zone',
      badge: 'LOUNGE',
      roomName: 'Central Atrium Lounge',
      boothId: '',
      capacity: '6–8 Persons',
      desc: 'Ergonomic 3-seater modular fabric sofa grouping with tempered glass low-table, serving as an informal breakout space for agile sprint scrums.',
      keyEquipment: ['Modular Fabric Sofa', 'Glass Coffee Table', 'Wireless Charging Pad', 'Floor Lamps'],
      pos: { x: -1.80, y: 0.65, z: -1.80 },
      color: 0xf59e0b,
      iconSvg: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 11V6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v5"></path><path d="M2 15h20v4a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-4z"></path></svg>',
      searchTags: ['sofa', 'lounge', 'seating', 'couch', 'breakout', 'coffee table', 'discussion', 'scrum'],
      status: 'Available'
    },
    {
      id: 'studio_entrance',
      title: 'Biometric Entrance Foyer',
      category: 'zone',
      badge: 'ENTRANCE',
      roomName: 'South Access Corridor',
      boothId: '',
      capacity: 'Continuous Flow',
      desc: 'Main access threshold to the studio wing incorporating facial recognition access control, contactless visitor check-in, and spatial air curtain.',
      keyEquipment: ['Facial Biometric Scanner', 'Digital Check-in Tablet', 'Emergency Exit Push Bar'],
      pos: { x: -0.50, y: 0.50, z: 3.00 },
      color: 0xf59e0b,
      iconSvg: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"></path><polyline points="9 22 9 12 15 12 15 22"></polyline></svg>',
      searchTags: ['entrance', 'door', 'exit', 'portal', 'entry', 'access', 'foyer', 'biometric', 'check-in'],
      status: 'Available'
    },
    {
      id: 'studio_booth_101',
      title: 'Tech Showcase Booth #B-101',
      category: 'booth',
      badge: 'BOOTH #B-101',
      roomName: 'Innovation Gallery Corridor',
      boothId: 'B-101',
      capacity: '4 Presenters',
      desc: 'Dedicated student innovation demo stall showcasing edge-AI telemetry and real-time digital twin synchronization hardware.',
      keyEquipment: ['Holographic Display Pod', 'Interactive Touchscreen', 'Edge AI Jetson Nano Rig'],
      pos: { x: -1.40, y: 0.75, z: 1.10 },
      color: 0x06b6d4,
      iconSvg: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="7" width="20" height="14" rx="2" ry="2"></rect><path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"></path></svg>',
      searchTags: ['booth', 'b-101', 'b101', 'showcase', 'exhibition', 'demo', 'hardware', 'techfest', 'jetson'],
      status: 'Active Demo'
    },
    {
      id: 'studio_display_rig',
      title: '4K Conference Display Rig',
      category: 'equipment',
      badge: 'EQUIPMENT',
      roomName: 'Meeting Room 4 Wall Mount',
      boothId: '',
      capacity: 'Asset Only',
      desc: 'Wall-mounted 65" Ultra-HD anti-glare presentation display connected to an integrated 4K PTZ camera system with auto-speaker framing.',
      keyEquipment: ['65" Commercial 4K Panel', '4K PTZ Camera', 'HDMI 2.1 Optical Link'],
      pos: { x: 0.00, y: 1.20, z: -1.10 },
      color: 0x10b981,
      iconSvg: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="3" width="20" height="14" rx="2" ry="2"></rect><line x1="8" y1="21" x2="16" y2="21"></line><line x1="12" y1="17" x2="12" y2="21"></line></svg>',
      searchTags: ['tv', 'display', 'screen', 'monitor', 'projector', 'camera', 'presentation', '4k', 'uhd'],
      status: 'Available'
    },
    {
      id: 'studio_audio_rig',
      title: 'Spatial Acoustic Audio Station',
      category: 'equipment',
      badge: 'EQUIPMENT',
      roomName: 'Meeting Room 4 Audio Console',
      boothId: '',
      capacity: 'Asset Only',
      desc: 'High-fidelity beamforming ceiling microphone array and active noise cancellation DSP unit calibrated for multi-directional telepresence.',
      keyEquipment: ['Sennheiser Beamforming Mic', 'Active Noise Cancellation Rig', 'Dante Audio Hub'],
      pos: { x: 0.70, y: 0.90, z: -0.25 },
      color: 0x10b981,
      iconSvg: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z"></path><path d="M19 10v2a7 7 0 0 1-14 0v-2"></path><line x1="12" y1="19" x2="12" y2="23"></line><line x1="8" y1="23" x2="16" y2="23"></line></svg>',
      searchTags: ['audio', 'microphone', 'mic', 'sound', 'speaker', 'acoustic', 'dsp', 'voice', 'sennheiser'],
      status: 'Available'
    },
    {
      id: 'studio_amenity_bar',
      title: 'Smart Refreshment Bar',
      category: 'equipment',
      badge: 'AMENITY',
      roomName: 'Executive Wing Service Bay',
      boothId: '',
      capacity: 'Asset Only',
      desc: 'Complimentary automated espresso and beverage preparation station with touchless brewing and cold brew dispenser.',
      keyEquipment: ['Smart Espresso Machine', 'Filtered Water Dispenser', 'Cold Beverage Cooler'],
      pos: { x: 2.20, y: 0.80, z: -1.60 },
      color: 0xec4899,
      iconSvg: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 8h1a4 4 0 0 1 0 8h-1"></path><path d="M2 8h16v9a4 4 0 0 1-4 4H6a4 4 0 0 1-4-4V8z"></path><line x1="6" y1="1" x2="6" y2="4"></line><line x1="10" y1="1" x2="10" y2="4"></line><line x1="14" y1="1" x2="14" y2="4"></line></svg>',
      searchTags: ['coffee', 'tea', 'espresso', 'water', 'drinks', 'refreshment', 'bar', 'food', 'amenity', 'beverage'],
      status: 'Available'
    }
  ],

  // ----------------------------------------------------
  // ENVIRONMENT 2: COMMERCIAL ATRIUM (8 POIs)
  // ----------------------------------------------------
  atrium: [
    {
      id: 'atrium_booth_01',
      title: 'Central Exhibition Booth #AT-01',
      category: 'booth',
      badge: 'BOOTH #AT-01',
      roomName: 'Central Atrium Concourse — Hub Alpha',
      boothId: 'AT-01',
      capacity: '6 Presenters',
      desc: 'High-density commercial exhibit platform featuring an interactive digital touchscreen totem, product display podium, and live edge-telemetry telemetry.',
      keyEquipment: ['Digital Touch Totem', 'Product Podium', 'Brochure Dispenser', 'LED Backdrop'],
      pos: { x: 0.50, y: 0.75, z: -2.50 },
      color: 0x06b6d4,
      iconSvg: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="7" width="20" height="14" rx="2" ry="2"></rect><path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"></path></svg>',
      searchTags: ['booth', 'at-01', 'at01', 'expo', 'exhibit', 'convention', 'showcase', 'central', 'podium'],
      status: 'Active Demo'
    },
    {
      id: 'atrium_booth_02',
      title: 'Robotics Arena Booth #AT-02',
      category: 'booth',
      badge: 'BOOTH #AT-02',
      roomName: 'West Pavilion Display Quad',
      boothId: 'AT-02',
      capacity: '4 Operators',
      desc: 'Interactive robotic hardware demonstration station featuring autonomous ground vehicle testing arena, high-speed telemetry feed, and robotic manipulator arm.',
      keyEquipment: ['Autonomous Drone Cage', 'Robot Arm Demo Bench', 'Telemetry Screen', 'Safety Enclosure'],
      pos: { x: -3.20, y: 0.75, z: -2.20 },
      color: 0x06b6d4,
      iconSvg: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"></circle><path d="M12 3v18"></path><path d="M3 12h18"></path><circle cx="12" cy="12" r="3"></circle></svg>',
      searchTags: ['robotics', 'booth', 'at-02', 'at02', 'drone', 'robot', 'arm', 'demo', 'hardware', 'arena'],
      status: 'Active Demo'
    },
    {
      id: 'atrium_lounge',
      title: 'Retail Furniture Showcase',
      category: 'zone',
      badge: 'RETAIL',
      roomName: 'Southwest Retail Galleria',
      boothId: '',
      capacity: '8–10 Customers',
      desc: 'Curated commercial furniture retail display showcasing luxury modular sofas, low-light accent lighting, and sustainable interior design swatches.',
      keyEquipment: ['Luxury Modular Loungers', 'Low-Light Accent Lamps', 'Design Swatches', 'Coffee Table'],
      pos: { x: -4.20, y: 0.75, z: 0.80 },
      color: 0xf59e0b,
      iconSvg: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 11V6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v5"></path><path d="M2 15h20v4a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-4z"></path></svg>',
      searchTags: ['retail', 'furniture', 'lounge', 'sofa', 'interior', 'galleria', 'seating', 'decor'],
      status: 'Available'
    },
    {
      id: 'atrium_suite',
      title: 'Mezzanine Conference Suite',
      category: 'room',
      badge: 'SUITE',
      roomName: 'East Concourse Upper Gallery',
      boothId: 'MEZZ-01',
      capacity: '14–16 Persons',
      desc: 'Elevated tenant conference suite and upper-level transit gallery overlooking the main atrium concourse, equipped with telepresence and privacy glass.',
      keyEquipment: ['Polycom Conference System', 'Motorized Blinds', '14-Seat Boardroom Table', 'Dual 75" Monitors'],
      pos: { x: 3.80, y: 0.75, z: 1.20 },
      color: 0x3b82f6,
      iconSvg: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 20V4a2 2 0 0 0-2-2H8a2 2 0 0 0-2 2v16"></path><circle cx="14" cy="12" r="1"></circle></svg>',
      searchTags: ['suite', 'mezzanine', 'conference', 'meeting', 'boardroom', 'office', 'executive', 'upper', 'mezz-01'],
      status: 'Reserved'
    },
    {
      id: 'atrium_concourse',
      title: 'Grand Concourse Portal',
      category: 'zone',
      badge: 'TRANSIT',
      roomName: 'South Atrium Main Entrance',
      boothId: '',
      capacity: 'High-Density Transit',
      desc: 'Grand pedestrian entry threshold and circulation concourse connecting exterior campus transit hubs to the commercial atrium galleria.',
      keyEquipment: ['Access Turnstiles', 'Overhead Wayfinding LED', 'Security Scanner', 'Information Desk'],
      pos: { x: -0.50, y: 0.75, z: 4.20 },
      color: 0xf59e0b,
      iconSvg: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"></path><polyline points="9 22 9 12 15 12 15 22"></polyline></svg>',
      searchTags: ['transit', 'concourse', 'portal', 'entrance', 'lobby', 'turnstiles', 'exit', 'wayfinding'],
      status: 'Available'
    },
    {
      id: 'atrium_kiosk_01',
      title: 'Interactive Wayfinding Kiosk',
      category: 'equipment',
      badge: 'EQUIPMENT',
      roomName: 'Central Plaza Junction',
      boothId: 'IK-01',
      capacity: 'Single User',
      desc: 'Free-standing 55" capacitive dual-touch terminal offering 3D indoor wayfinding, directory lookup, QR mobile handoff, and NFC campus card tap.',
      keyEquipment: ['55" Capacitive Touch Display', 'QR Mobile Handoff', 'NFC Reader', 'Accessibility Audio Jack'],
      pos: { x: 0.00, y: 0.85, z: 1.80 },
      color: 0x10b981,
      iconSvg: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="2" width="16" height="20" rx="2" ry="2"></rect><line x1="12" y1="18" x2="12.01" y2="18"></line></svg>',
      searchTags: ['kiosk', 'wayfinding', 'map', 'touchscreen', 'terminal', 'directory', 'help', 'navigation', 'nfc', 'ik-01'],
      status: 'Available'
    },
    {
      id: 'atrium_rover_dock',
      title: 'Autonomous Rover Charging Dock',
      category: 'equipment',
      badge: 'EQUIPMENT',
      roomName: 'Logistics Service Alcove',
      boothId: '',
      capacity: '2 Patrol Units',
      desc: 'Automated wireless induction charging pad and diagnostic base station for autonomous indoor delivery and security patrol rovers.',
      keyEquipment: ['Fast Magnetic Induction Pad', 'Telemetry Uplink Transceiver', 'Emergency Battery Hot-Swap Bay'],
      pos: { x: -2.60, y: 0.50, z: 3.50 },
      color: 0x10b981,
      iconSvg: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="6" width="20" height="12" rx="2"></rect><line x1="6" y1="12" x2="10" y2="12"></line><line x1="8" y1="10" x2="8" y2="14"></line><line x1="14" y1="12" x2="18" y2="12"></line></svg>',
      searchTags: ['rover', 'dock', 'charger', 'robot', 'charging', 'battery', 'induction', 'logistics', 'patrol'],
      status: 'Available'
    },
    {
      id: 'atrium_signage',
      title: 'Digital Concourse Directory',
      category: 'equipment',
      badge: 'EQUIPMENT',
      roomName: 'North Circulation Spine',
      boothId: '',
      capacity: 'Asset Only',
      desc: 'High-brightness dual-sided overhead LED information display presenting live event timetables, emergency alerts, and directional indicators.',
      keyEquipment: ['High-Brightness Dual-Sided LED Directory', 'Integrated Emergency Intercom', 'Ambient Light Sensor'],
      pos: { x: 2.80, y: 1.20, z: -0.80 },
      color: 0x10b981,
      iconSvg: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="3" width="20" height="18" rx="2"></rect><line x1="4" y1="9" x2="20" y2="9"></line><line x1="4" y1="15" x2="20" y2="15"></line></svg>',
      searchTags: ['signage', 'directory', 'display', 'screen', 'board', 'schedule', 'announcements', 'led', 'intercom'],
      status: 'Available'
    }
  ],

  // ----------------------------------------------------
  // ENVIRONMENT 3: SPATIAL COURTYARD (7 POIs)
  // ----------------------------------------------------
  garden: [
    {
      id: 'garden_pavilion',
      title: 'Exhibition Pavilion 24',
      category: 'booth',
      badge: 'BOOTH #24',
      roomName: 'Central Campus Quadrangle',
      boothId: 'BOOTH-24',
      capacity: '15–20 Persons',
      desc: 'Central open-air convention exhibition pavilion with weatherized canopy truss, active stage lighting, acoustic PA system, and presentation stage.',
      keyEquipment: ['Canopy Truss System', 'Stage Spotlights', 'Acoustic PA Monitors', 'Outdoor 85" LED Screen'],
      pos: { x: 0.20, y: 0.80, z: -1.20 },
      color: 0x06b6d4,
      iconSvg: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="7" width="20" height="14" rx="2" ry="2"></rect><path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"></path></svg>',
      searchTags: ['pavilion', 'booth 24', 'booth', 'stage', 'presentation', 'convention', 'quad', 'outdoor', 'canopy'],
      status: 'Active Demo'
    },
    {
      id: 'garden_hack_booth',
      title: 'Hackathon Arena Booth #H-08',
      category: 'booth',
      badge: 'BOOTH #H-08',
      roomName: 'East Innovation Quad',
      boothId: 'H-08',
      capacity: '4–6 Developers',
      desc: 'Outdoor sheltered sprint station equipped with high-speed PoE Gigabit switch, hardware prototyping oscilloscope kits, and high-density power taps.',
      keyEquipment: ['4-Person Heavy-Duty Workbench', 'High-Speed PoE Switch', 'Oscilloscope & Soldering Kit', 'Weatherproof Power Taps'],
      pos: { x: 2.60, y: 0.80, z: -2.20 },
      color: 0x06b6d4,
      iconSvg: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="16 18 22 12 16 6"></polyline><polyline points="8 6 2 12 8 18"></polyline></svg>',
      searchTags: ['hackathon', 'booth', 'h-08', 'h08', 'developer', 'sprint', 'workbench', 'techfest', 'coding'],
      status: 'Occupied'
    },
    {
      id: 'garden_pergola',
      title: 'Botanical Pergola & Terrace',
      category: 'zone',
      badge: 'LOUNGE',
      roomName: 'West Botanical Terrace',
      boothId: '',
      capacity: '10–12 Persons',
      desc: 'Shaded floral canopy terrace flanked by living botanical climbing vines, weatherproof teak wood benches, and integrated ambient uplighting.',
      keyEquipment: ['Teak Wood Benches', 'Weatherproof AC Outlets', 'Climbing Jasmine Canopy', 'Subsurface Irrigation'],
      pos: { x: -3.50, y: 0.80, z: 2.50 },
      color: 0xf59e0b,
      iconSvg: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 11V6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v5"></path><path d="M2 15h20v4a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-4z"></path></svg>',
      searchTags: ['pergola', 'terrace', 'lounge', 'botanical', 'garden', 'shade', 'plants', 'bench', 'seating'],
      status: 'Available'
    },
    {
      id: 'garden_archway',
      title: 'Heritage Stone Archway',
      category: 'zone',
      badge: 'HERITAGE',
      roomName: 'North Memorial Portal',
      boothId: '',
      capacity: 'Continuous Flow',
      desc: 'Historic carved masonry portal connecting the botanical courtyard to the heritage academic quadrant, featuring historical commemorative plaques.',
      keyEquipment: ['Historic Inscription Plaque', 'Guided Tour NFC Checkpoint', 'Architectural Floodlights'],
      pos: { x: 3.20, y: 0.80, z: 3.80 },
      color: 0xf59e0b,
      iconSvg: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 20V4a2 2 0 0 0-2-2H8a2 2 0 0 0-2 2v16"></path><circle cx="14" cy="12" r="1"></circle></svg>',
      searchTags: ['archway', 'heritage', 'monument', 'portal', 'stone', 'historic', 'gate', 'arch'],
      status: 'Available'
    },
    {
      id: 'garden_promenade',
      title: 'Campus Promenade Walkway',
      category: 'zone',
      badge: 'WALKWAY',
      roomName: 'South Perimeter Arbor',
      boothId: '',
      capacity: 'Continuous Walkway',
      desc: 'Scenic paved circulation walkway along the perimeter garden with ambient solar lamps, recycled granite pavers, and waste-sorting receptacles.',
      keyEquipment: ['Solar Pathway Lamps', 'Recycled Granite Pavers', 'Smart Trash Sorting Bin', 'Emergency Call Pillar'],
      pos: { x: -2.80, y: 0.80, z: -3.20 },
      color: 0xf59e0b,
      iconSvg: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z"></path></svg>',
      searchTags: ['promenade', 'walkway', 'path', 'trail', 'sidewalk', 'corridor', 'perimeter', 'solar'],
      status: 'Available'
    },
    {
      id: 'garden_weather_hub',
      title: 'IoT Microclimate Weather Hub',
      category: 'equipment',
      badge: 'EQUIPMENT',
      roomName: 'Meteorological Research Mast',
      boothId: '',
      capacity: 'Sensor Asset',
      desc: 'Compact meteorological station recording real-time temperature, ambient humidity, solar irradiance, PM2.5 air quality, and wind vector data.',
      keyEquipment: ['Ultrasonic Anemometer', 'Solar Irradiance Pyranometer', 'Air Quality PM2.5/PM10 Sensor', 'LoRaWAN Transmitter'],
      pos: { x: 1.40, y: 1.10, z: 2.00 },
      color: 0x10b981,
      iconSvg: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17.5 19H9a7 7 0 1 1 6.71-9h1.79a4.5 4.5 0 1 1 0 9Z"></path></svg>',
      searchTags: ['weather', 'climate', 'sensor', 'iot', 'temperature', 'air quality', 'environment', 'humidity'],
      status: 'Available'
    },
    {
      id: 'garden_solar_bench',
      title: 'Solar Smart Charging Bench',
      category: 'equipment',
      badge: 'AMENITY',
      roomName: 'Central Lawn Rest Stop',
      boothId: '',
      capacity: '3 Users',
      desc: 'Ergonomic public garden bench with integrated 120W monocrystalline photovoltaic canopy, dual Qi inductive charging pads, and USB-C Power Delivery ports.',
      keyEquipment: ['120W Photovoltaic Roof', 'Dual Qi Wireless Charging Pads', 'USB-C PD 65W Fast Ports', 'Ambient LED Underglow'],
      pos: { x: -1.60, y: 0.60, z: 0.90 },
      color: 0xec4899,
      iconSvg: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 8h1a4 4 0 0 1 0 8h-1"></path><path d="M2 8h16v9a4 4 0 0 1-4 4H6a4 4 0 0 1-4-4V8z"></path><line x1="6" y1="1" x2="6" y2="4"></line><line x1="10" y1="1" x2="10" y2="4"></line><line x1="14" y1="1" x2="14" y2="4"></line></svg>',
      searchTags: ['bench', 'solar', 'charging', 'usb', 'charger', 'seat', 'power', 'amenity', 'phone'],
      status: 'Available'
    }
  ],
  // ----------------------------------------------------
  // ENVIRONMENT 4: MY FLOOR DIGITAL TWIN (7 POIs)
  // ----------------------------------------------------
  myfloor: [
    {
      id: 'myfloor_center',
      title: 'Central Floor Concourse',
      category: 'zone',
      badge: 'CENTER',
      roomName: 'Central Dining & Aisle Concourse',
      boothId: 'FLOOR-01',
      capacity: 'Open Corridor',
      desc: 'Primary N–S circulation corridor connecting the South entry foyer, dining concourse, and North kitchen wing.',
      keyEquipment: ['3DGS Radiance Field', '1:1 Metric Calibration', 'Dining Table & Chairs'],
      pos: { x: -1.36, y: 0.8, z: 0.78 },
      color: 0x38bdf8,
      iconSvg: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"></path><polyline points="9 22 9 12 15 12 15 22"></polyline></svg>',
      searchTags: ['floor', 'center', 'main', 'hall', 'concourse', 'aisle', 'dining', 'corridor'],
      status: 'Available'
    },
    {
      id: 'myfloor_north',
      title: 'North Wing',
      category: 'zone',
      badge: 'NORTH',
      roomName: 'North Concourse — Kitchen & Utility',
      boothId: 'NORTH-01',
      capacity: 'Open Concourse',
      desc: 'Open North concourse linking the modular granite kitchen and NW washbasin utility alcove.',
      keyEquipment: ['3DGS Radiance Field', 'North Kitchen Access', 'Washbasin Utility Fork'],
      pos: { x: -1.42, y: 0.8, z: -3.96 },
      color: 0x10b981,
      iconSvg: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 16 14"></polyline></svg>',
      searchTags: ['north', 'wing', 'floor', 'concourse', 'kitchen', 'utility'],
      status: 'Available'
    },
    {
      id: 'myfloor_kitchen',
      title: 'Kitchen & Culinary Bay',
      category: 'room',
      badge: 'KITCHEN',
      roomName: 'North-East Kitchen',
      boothId: 'KITCH-01',
      capacity: '2–3 Persons',
      desc: 'L-shaped black granite kitchen counter with 2-burner gas stove, spice rack, mixer-grinder, 3-tier vegetable rack, and refrigerator.',
      keyEquipment: ['2-Burner Gas Stove', 'Granite Countertop', 'Blue Single-Door Fridge', 'Mixer-Grinder'],
      pos: { x: -1.28, y: 0.8, z: -4.66 },
      color: 0xf59e0b,
      iconSvg: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 8h1a4 4 0 0 1 0 8h-1"></path><path d="M2 8h16v9a4 4 0 0 1-4 4H6a4 4 0 0 1-4-4V8z"></path><line x1="6" y1="1" x2="6" y2="4"></line><line x1="10" y1="1" x2="10" y2="4"></line><line x1="14" y1="1" x2="14" y2="4"></line></svg>',
      searchTags: ['kitchen', 'stove', 'fridge', 'counter', 'cooking', 'granite', 'culinary'],
      status: 'Available'
    },
    {
      id: 'myfloor_washbasin',
      title: 'Washbasin & RO Alcove',
      category: 'equipment',
      badge: 'UTILITY',
      roomName: 'North-West Utility Alcove',
      boothId: 'UTIL-01',
      capacity: '1–2 Persons',
      desc: 'North-West utility alcove featuring a pedestal washbasin sink, mirror, wall-mounted RO water purifier, and water-jug stool.',
      keyEquipment: ['RO Water Purifier', 'Pedestal Sink', 'Utility Mirror', 'Water Jug Stool'],
      pos: { x: -3.38, y: 0.8, z: -4.12 },
      color: 0x06b6d4,
      iconSvg: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2.69l5.66 5.66a8 8 0 1 1-11.31 0z"></path></svg>',
      searchTags: ['washbasin', 'sink', 'ro', 'purifier', 'water', 'utility', 'alcove', 'nw'],
      status: 'Available'
    },
    {
      id: 'myfloor_living',
      title: 'Living Lounge & Study',
      category: 'room',
      badge: 'LIVING',
      roomName: 'West Living & Bedroom Wing',
      boothId: 'LIV-01',
      capacity: '4–5 Persons',
      desc: 'West residential living and study bay featuring a green-cushioned wooden sofa, study desk with swivel chair, and wooden bed.',
      keyEquipment: ['Green Wooden Sofa', 'Study Desk & Swivel Chair', 'Wooden Bed', 'Wall TV Monitor'],
      pos: { x: -2.07, y: 0.8, z: 3.89 },
      color: 0x3b82f6,
      iconSvg: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 11V6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v5"></path><path d="M2 15h20v4a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-4z"></path></svg>',
      searchTags: ['living', 'sofa', 'study', 'desk', 'chair', 'bed', 'west', 'lounge'],
      status: 'Available'
    },
    {
      id: 'myfloor_east_wing',
      title: 'East Sleeping & SE Alcove',
      category: 'room',
      badge: 'EAST WING',
      roomName: 'East Sleeping Quarter & Viva Door',
      boothId: 'EAST-01',
      capacity: '2–3 Persons',
      desc: 'East sleeping wing with metal-frame bed, green-cushioned armchair, blanket shelf, and SE Viva door landing.',
      keyEquipment: ['Metal-Frame Bed', 'Green Wooden Armchair', 'Blanket Shelf', 'Viva Door'],
      pos: { x: 3.40, y: 0.8, z: 3.51 },
      color: 0x8b5cf6,
      iconSvg: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 4v16"></path><path d="M2 8h18a2 2 0 0 1 2 2v10"></path><path d="M2 17h20"></path><path d="M6 8v9"></path></svg>',
      searchTags: ['east', 'bed', 'armchair', 'alcove', 'viva', 'sleeping', 'se'],
      status: 'Available'
    },
    {
      id: 'myfloor_entrance',
      title: 'Main Grilled Entrance Foyer',
      category: 'zone',
      badge: 'ENTRANCE',
      roomName: 'South Entry Foyer',
      boothId: 'ENT-01',
      capacity: 'Open Entry',
      desc: 'South apartment entry foyer flanked by the red metal grilled security door, steel almirah wardrobe, and rolling cabinet.',
      keyEquipment: ['Red Metal Grilled Door', 'Steel Almirah Wardrobe', 'Rolling Cabinet'],
      pos: { x: 2.74, y: 0.8, z: 4.92 },
      color: 0xec4899,
      iconSvg: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 20V4a2 2 0 0 0-2-2H8a2 2 0 0 0-2 2v16"></path><circle cx="14" cy="12" r="1"></circle></svg>',
      searchTags: ['entrance', 'door', 'gate', 'foyer', 'south', 'wardrobe', 'almirah'],
      status: 'Available'
    }
  ],

  // ----------------------------------------------------
  // ENVIRONMENT 5: MILANO NAIL SHOP DIGITAL TWIN (6 POIs)
  // ----------------------------------------------------
  milano: [
    {
      id: 'milano_reception',
      title: 'Front Reception & Check-in',
      category: 'zone',
      badge: 'RECEPTION',
      roomName: 'Milano Nail Studio & Boutique',
      boothId: 'RECEPT-01',
      capacity: '4 Persons',
      desc: 'Welcoming front reception and client consultation counter with digital appointment booking kiosk.',
      keyEquipment: ['Front Desk Terminal', 'Appointment Kiosk', 'Product Display Stand', 'Guest Register'],
      pos: { x: -2.8, y: 0.8, z: 0.8 },
      color: 0xf59e0b,
      iconSvg: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"></path><polyline points="9 22 9 12 15 12 15 22"></polyline></svg>',
      searchTags: ['reception', 'check-in', 'front desk', 'entrance', 'lobby', 'consultation'],
      status: 'Available'
    },
    {
      id: 'milano_manicure_west',
      title: 'Manicure Station Alpha',
      category: 'booth',
      badge: 'MANICURE',
      roomName: 'Styling Wing',
      boothId: 'MANI-01',
      capacity: '2 Persons',
      desc: 'Precision manicure workstation equipped with dual UV-LED curing lamps, polish carousels, and ergonomic seating.',
      keyEquipment: ['Ergonomic Client Chair', 'UV Gel Lamp Console', 'Nail Polish Carousel', 'Dust Collector'],
      pos: { x: -1.8, y: 0.8, z: -0.5 },
      color: 0x3b82f6,
      iconSvg: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2v20"></path><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"></path></svg>',
      searchTags: ['manicure', 'nails', 'uv lamp', 'gel polish', 'styling', 'station alpha'],
      status: 'Available'
    },
    {
      id: 'milano_pedicure_east',
      title: 'Pedicure Spa Lounge',
      category: 'room',
      badge: 'PEDICURE',
      roomName: 'Spa Sanctuary',
      boothId: 'PEDI-01',
      capacity: '2 Persons',
      desc: 'Dedicated pedicure spa alcove featuring hydrotherapy foot basins, heated massage recliners, and sanitation stations.',
      keyEquipment: ['Hydrotherapy Foot Basin', 'Reclining Spa Chair', 'Sanitizer Cabinet', 'Footrest'],
      pos: { x: 2.2, y: 0.8, z: -0.2 },
      color: 0x10b981,
      iconSvg: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8"></path><polyline points="4 6 12 2 20 6"></polyline></svg>',
      searchTags: ['pedicure', 'spa', 'foot bath', 'massage chair', 'relaxation', 'basin'],
      status: 'Available'
    },
    {
      id: 'milano_nail_art_station',
      title: 'Nail Art & Gel Design Bar',
      category: 'booth',
      badge: 'NAIL ART',
      roomName: 'Creative Studio',
      boothId: 'ART-01',
      capacity: '2 Persons',
      desc: 'Specialized intricate nail art, gel painting, and airbrushing counter for custom couture nail design patterns.',
      keyEquipment: ['Precision Airbrush Pen', 'Color Swatch Palette', 'Magnifying Task Lamp', 'Glitter Drawer'],
      pos: { x: 0.0, y: 0.8, z: 1.0 },
      color: 0x06b6d4,
      iconSvg: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><path d="m4.93 4.93 4.24 4.24"></path><path d="m14.83 9.17 4.24-4.24"></path><path d="m14.83 14.83 4.24 4.24"></path><path d="m9.17 14.83-4.24 4.24"></path></svg>',
      searchTags: ['nail art', 'design', 'airbrush', 'glitter', 'gel bar', 'custom patterns'],
      status: 'Available'
    },
    {
      id: 'milano_supply_display',
      title: 'Italian Lacquer & Polish Showcase',
      category: 'equipment',
      badge: 'PRODUCTS',
      roomName: 'Retail Showcase',
      boothId: 'DISP-01',
      capacity: '500+ Bottles',
      desc: 'Illuminated retail wall display showcasing designer Italian nail varnishes, organic cuticle serums, and hand treatments.',
      keyEquipment: ['Backlit Acrylic Shelves', 'Premium Italian Gel Varnish Collection', 'Organic Cuticle Oils', 'Color Samples'],
      pos: { x: 2.8, y: 0.8, z: 0.8 },
      color: 0x8b5cf6,
      iconSvg: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 12V8H6a2 2 0 0 1-2-2c0-1.1.9-2 2-2h12v4"></path><path d="M4 6v12c0 1.1.9 2 2 2h14v-4"></path><path d="M18 12a2 2 0 0 0-2 2c0 1.1.9 2 2 2h4v-4h-4z"></path></svg>',
      searchTags: ['polish', 'lacquer', 'varnish', 'retail', 'display', 'products', 'shelf'],
      status: 'Available'
    },
    {
      id: 'milano_lounge',
      title: 'Client Waiting Lounge',
      category: 'zone',
      badge: 'LOUNGE',
      roomName: 'Hospitality Area',
      boothId: 'WAIT-01',
      capacity: '3 Persons',
      desc: 'Comfortable waiting area offering refreshments and fashion nail lookbooks for visiting clients.',
      keyEquipment: ['Plush Velvet Loveseat', 'Coffee & Tea Console', 'Style Catalog Stand', 'Ambient Lighting'],
      pos: { x: -0.5, y: 0.8, z: -0.8 },
      color: 0xf59e0b,
      iconSvg: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 11V6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v5"></path><path d="M2 15h20v4a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-4z"></path></svg>',
      searchTags: ['waiting', 'lounge', 'seating', 'sofa', 'tea', 'relaxation'],
      status: 'Available'
    }
  ],
  apartment: [
    {
      id: 'apartment_entry_foyer',
      title: 'Main Entrance & Foyer',
      category: 'zone',
      badge: 'FOYER',
      roomName: 'Arrival Gallery',
      boothId: 'APT-ENT-01',
      capacity: '2-3 Persons',
      desc: 'Main apartment entrance foyer featuring entryway credenza, full-length mirror, and arrival key-drop console.',
      keyEquipment: ['Entryway Credenza Console', 'Full-Length Beveled Mirror', 'Coat & Umbrella Rack', 'Access Keypad'],
      pos: { x: 2.20, y: 0.8, z: -1.60 },
      color: 0xec4899,
      iconSvg: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"></path><polyline points="9 22 9 12 15 12 15 22"></polyline></svg>',
      searchTags: ['entrance', 'foyer', 'door', 'entry', 'hallway', 'arrival', 'welcome'],
      status: 'Available'
    },
    {
      id: 'apartment_living_lounge',
      title: 'Living Lounge & Sectional Sofa',
      category: 'zone',
      badge: 'LIVING',
      roomName: 'North Living Lounge',
      boothId: 'APT-LIV-01',
      capacity: '4-6 Persons',
      desc: 'Contemporary living lounge with sectional sofa ensemble, ambient illumination, and wide sightlines.',
      keyEquipment: ['Sectional Sofa Ensemble', '4K Smart Media Display', 'Designer Coffee Table', 'Acoustic Soundbar'],
      pos: { x: 1.40, y: 0.8, z: -4.50 },
      color: 0x38bdf8,
      iconSvg: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 11V6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v5"></path><path d="M2 15h20v4a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-4z"></path></svg>',
      searchTags: ['living', 'lounge', 'sofa', 'tv', 'entertainment', 'couch', 'seating'],
      status: 'Available'
    },
    {
      id: 'apartment_dining_island',
      title: 'Dining & Central Island',
      category: 'zone',
      badge: 'DINING',
      roomName: 'Dining Concourse',
      boothId: 'APT-DIN-01',
      capacity: '4-6 Persons',
      desc: 'Central dining space with modern dining table set and transition corridor connecting culinary and living wings.',
      keyEquipment: ['6-Seater Hardwood Dining Table', 'Ergonomic Dining Chairs', 'Pendant Chandelier', 'Serving Island'],
      pos: { x: -0.50, y: 0.8, z: -1.80 },
      color: 0xf59e0b,
      iconSvg: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><path d="M12 6v6l4 2"></path></svg>',
      searchTags: ['dining', 'table', 'chairs', 'island', 'eating', 'meal', 'food'],
      status: 'Available'
    },
    {
      id: 'apartment_master_bedroom',
      title: 'Master Bedroom Suite',
      category: 'room',
      badge: 'BEDROOM',
      roomName: 'East Wing Suite',
      boothId: 'APT-BED-01',
      capacity: '2 Persons',
      desc: 'Private master bedroom suite with king-size bed, nightstands, integrated wardrobe, and expansive window wall.',
      keyEquipment: ['King-Size Platform Bed', 'Dual Nightstands with Lamps', 'Built-in Wardrobe Closet', 'Reading Armchair'],
      pos: { x: 4.20, y: 0.8, z: 3.20 },
      color: 0x8b5cf6,
      iconSvg: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 4v16"></path><path d="M2 8h18a2 2 0 0 1 2 2v10"></path><path d="M2 17h20"></path><path d="M6 8v9"></path></svg>',
      searchTags: ['master', 'bedroom', 'bed', 'sleep', 'suite', 'nightstand', 'wardrobe'],
      status: 'Available'
    },
    {
      id: 'apartment_modern_kitchen',
      title: 'Modular Chef Kitchen',
      category: 'room',
      badge: 'KITCHEN',
      roomName: 'West Culinary Studio',
      boothId: 'APT-KIT-01',
      capacity: '2-3 Persons',
      desc: 'Full-service modern kitchen featuring quartz countertops, gas range, deep basin sink, and double-door refrigerator.',
      keyEquipment: ['Quartz Preparation Counter', 'Induction & Gas Hob Range', 'Deep Basin Undermount Sink', 'Double-Door Refrigerator'],
      pos: { x: -5.00, y: 0.8, z: 2.50 },
      color: 0x10b981,
      iconSvg: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2v20"></path><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"></path></svg>',
      searchTags: ['kitchen', 'cooking', 'chef', 'counter', 'stove', 'sink', 'fridge'],
      status: 'Available'
    },
    {
      id: 'apartment_study_alcove',
      title: 'Study & Focus Alcove',
      category: 'booth',
      badge: 'STUDY',
      roomName: 'Central Study & Focus Suite',
      boothId: 'APT-WRK-01',
      capacity: '1 Person',
      desc: 'Quiet focus workstation alcove with ergonomic task chair, solid timber desk, and reference bookshelf.',
      keyEquipment: ['Solid Timber Work Desk', 'Ergonomic Mesh Chair', 'Task Lamp with Wireless Charger', 'Reference Bookshelf'],
      pos: { x: -1.20, y: 0.8, z: 3.20 },
      color: 0x06b6d4,
      iconSvg: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="3" width="20" height="14" rx="2" ry="2"></rect><line x1="8" y1="21" x2="16" y2="21"></line><line x1="12" y1="17" x2="12" y2="21"></line></svg>',
      searchTags: ['study', 'desk', 'workstation', 'office', 'laptop', 'chair', 'focus'],
      status: 'Available'
    }
  ]
});

// ==========================================
// 🔍 HELPER QUERY & LOOKUP FUNCTIONS
// ==========================================

/**
 * Retrieve all POIs for a specified environment.
 * @param {string} envId - 'studio' | 'atrium' | 'garden'
 * @returns {SpatialPOI[]} Array of POIs, or empty array if environment not found
 */
export function getAllPois(envId) {
  return NAMMASPACE_POIS[envId] || dynamicPois[envId] || [];
}

const dynamicPois = {};
const dynamicEnvBounds = {};

export function registerDynamicVenuePois(envId, pois = [], bounds = null) {
  dynamicPois[envId] = pois;
  if (bounds) dynamicEnvBounds[envId] = bounds;
}

export function getEnvironmentBounds(envId) {
  return ENVIRONMENT_BOUNDS[envId] || dynamicEnvBounds[envId] || null;
}

/**
 * Retrieve a specific POI by its unique ID.
 * @param {string} envId - Target environment ID ('studio' | 'atrium' | 'garden')
 * @param {string} poiId - Unique POI ID slug
 * @returns {SpatialPOI|null} Matching POI, or null if not found
 */
export function getPoiById(envId, poiId) {
  const pois = getAllPois(envId);
  return pois.find((p) => p.id === poiId) || null;
}

/**
 * Retrieve all POIs across all environments flattened into a single array,
 * with an additional `environment` field attached.
 * @returns {Array<SpatialPOI & { environment: string }>}
 */
export function getAllPoisFlat() {
  const result = [];
  for (const [env, pois] of Object.entries(NAMMASPACE_POIS)) {
    for (const poi of pois) {
      result.push({ ...poi, environment: env });
    }
  }
  return result;
}

/**
 * Filter POIs by category within an environment.
 * @param {POICategory} category - 'room' | 'zone' | 'booth' | 'equipment'
 * @param {string} envId - 'studio' | 'atrium' | 'garden'
 * @returns {SpatialPOI[]}
 */
export function getPoisByCategory(category, envId) {
  return getAllPois(envId).filter((p) => p.category === category);
}

/**
 * Filter POIs by operating status within an environment.
 * @param {POIStatus} status - 'Available' | 'Occupied' | 'Reserved' | 'Active Demo'
 * @param {string} envId - 'studio' | 'atrium' | 'garden'
 * @returns {SpatialPOI[]}
 */
export function getPoisByStatus(status, envId) {
  return getAllPois(envId).filter((p) => p.status === status);
}

/**
 * Perform basic keyword search matching title, boothId, roomName, keyEquipment, and searchTags.
 * @param {string} query - Query string
 * @param {string} envId - Target environment
 * @returns {SpatialPOI[]}
 */
export function searchPois(query, envId) {
  const q = (query || '').trim().toLowerCase();
  if (!q) return getAllPois(envId);

  const tokens = q.split(/\s+/).filter(Boolean);
  return getAllPois(envId).filter((poi) => {
    const haystacks = [
      poi.title.toLowerCase(),
      (poi.boothId || '').toLowerCase(),
      poi.roomName.toLowerCase(),
      poi.category.toLowerCase(),
      (poi.keyEquipment || []).join(' ').toLowerCase(),
      (poi.searchTags || []).join(' ').toLowerCase()
    ];
    return tokens.every((token) => haystacks.some((h) => h.includes(token)));
  });
}

/**
 * Validates that an object conforms to the SpatialPOI interface.
 * Throws an Error if invalid.
 * @param {any} poi
 * @returns {boolean}
 */
export function validatePoi(poi) {
  if (!poi || typeof poi !== 'object') throw new Error('POI must be a valid non-null object');
  if (!poi.id || typeof poi.id !== 'string') throw new Error(`Missing or invalid id: ${poi.id}`);
  if (!poi.title || typeof poi.title !== 'string') throw new Error(`Missing title for ${poi.id}`);
  if (!['room', 'zone', 'booth', 'equipment'].includes(poi.category)) {
    throw new Error(`Invalid category "${poi.category}" for ${poi.id}`);
  }
  if (!poi.badge || typeof poi.badge !== 'string') throw new Error(`Missing badge for ${poi.id}`);
  if (!poi.roomName || typeof poi.roomName !== 'string') throw new Error(`Missing roomName for ${poi.id}`);
  if (!poi.capacity || typeof poi.capacity !== 'string') throw new Error(`Missing capacity for ${poi.id}`);
  if (!poi.desc || typeof poi.desc !== 'string') throw new Error(`Missing desc for ${poi.id}`);
  if (!Array.isArray(poi.keyEquipment) || poi.keyEquipment.length === 0) {
    throw new Error(`Missing keyEquipment array for ${poi.id}`);
  }
  if (!poi.pos || typeof poi.pos.x !== 'number' || typeof poi.pos.y !== 'number' || typeof poi.pos.z !== 'number') {
    throw new Error(`Invalid 3D pos coordinates for ${poi.id}`);
  }
  if (typeof poi.color !== 'number') throw new Error(`Invalid color integer for ${poi.id}`);
  if (!poi.iconSvg || typeof poi.iconSvg !== 'string' || !poi.iconSvg.startsWith('<svg')) {
    throw new Error(`Invalid iconSvg for ${poi.id}`);
  }
  if (!Array.isArray(poi.searchTags) || poi.searchTags.length === 0) {
    throw new Error(`Missing searchTags array for ${poi.id}`);
  }
  if (!['Available', 'Occupied', 'Reserved', 'Active Demo'].includes(poi.status)) {
    throw new Error(`Invalid status "${poi.status}" for ${poi.id}`);
  }
  return true;
}
