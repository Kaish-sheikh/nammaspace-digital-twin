import './style.css';
import * as THREE from 'three';
import { PointerLockControls } from 'three/addons/controls/PointerLockControls.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import * as GaussianSplats3D from '@mkkellogg/gaussian-splats-3d';
import { gsap } from 'gsap';

// ==========================================
// 1. SCENE & CANVAS SETUP
// ==========================================
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x07080c);

const EYE_HEIGHT = 1.6;
const camera = new THREE.PerspectiveCamera(
  75,
  window.innerWidth / window.innerHeight,
  0.1,
  1000
);
camera.position.set(0, EYE_HEIGHT, 5);

const renderer = new THREE.WebGLRenderer({
  antialias: true,
  powerPreference: 'high-performance'
});
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.domElement.style.position = 'fixed';
renderer.domElement.style.top = '0';
renderer.domElement.style.left = '0';
renderer.domElement.style.zIndex = '0';
document.body.appendChild(renderer.domElement);

// ==========================================
// 2. CONTROLS (Walk Mode vs Dollhouse Mode)
// ==========================================
let currentMode = 'walk';

const pointerControls = new PointerLockControls(camera, document.body);
scene.add(pointerControls.object);

const orbitControls = new OrbitControls(camera, renderer.domElement);
orbitControls.enableDamping = true;
orbitControls.dampingFactor = 0.05;
orbitControls.enabled = false;

// DOM Elements
const blocker = document.getElementById('blocker');
const btnEnter = document.getElementById('btn-enter');
const modeLabel = document.getElementById('mode-label');
const coordsLabel = document.getElementById('coords-label');
const headingLabel = document.getElementById('heading-label');
const btnWalk = document.getElementById('btn-walk');
const btnDollhouse = document.getElementById('btn-dollhouse');
const crosshair = document.getElementById('crosshair');
const btnFullscreen = document.getElementById('btn-fullscreen');
const btnHelp = document.getElementById('btn-help');
const helpModal = document.getElementById('help-modal');
const btnCloseHelp = document.getElementById('btn-close-help');
const btnTour = document.getElementById('btn-tour');
const btnStopTour = document.getElementById('btn-stop-tour');
const cinematicBanner = document.getElementById('cinematic-banner');
const btnCollision = document.getElementById('btn-collision');
const collisionBtnText = document.getElementById('collision-btn-text');
let collisionEnabled = true;

function toggleCollision(forceState) {
  if (typeof forceState === 'boolean') {
    collisionEnabled = forceState;
  } else {
    collisionEnabled = !collisionEnabled;
  }
  if (btnCollision) {
    btnCollision.classList.toggle('disabled', !collisionEnabled);
  }
  if (collisionBtnText) {
    collisionBtnText.textContent = collisionEnabled ? 'Collision: ON' : 'Collision: OFF';
  }
}

if (btnCollision) {
  btnCollision.addEventListener('click', (e) => {
    e.stopPropagation();
    toggleCollision();
  });
}

// Blocker / Click to Enter
let hasEnteredTwin = false;

if (btnEnter) {
  btnEnter.addEventListener('click', (e) => {
    e.stopPropagation();
    if (btnEnter.disabled) return;
    hasEnteredTwin = true;
    if (blocker) blocker.style.display = 'none';
    if (currentMode === 'walk') pointerControls.lock();
  });
}

if (blocker) {
  blocker.addEventListener('click', () => {
    if (btnEnter && btnEnter.disabled) return;
    hasEnteredTwin = true;
    if (blocker) blocker.style.display = 'none';
    if (currentMode === 'walk') pointerControls.lock();
  });
}

pointerControls.addEventListener('lock', () => {
  hasEnteredTwin = true;
  if (blocker) blocker.style.display = 'none';
  if (crosshair) crosshair.style.opacity = '1';
});

pointerControls.addEventListener('unlock', () => {
  // CRITICAL: Never reopen the start menu blocker once entered!
  // This lets the cursor move freely so the user can click between models or use the UI.
  if (!hasEnteredTwin && currentMode === 'walk' && blocker) {
    blocker.style.display = 'flex';
  }
  if (crosshair) crosshair.style.opacity = '0';
});

let isCameraTransitioning = false;
let savedWalkPos = new THREE.Vector3(0, EYE_HEIGHT, 4.0);

function setMode(mode) {
  if (isCameraTransitioning) return;
  currentMode = mode;

  if (mode === 'dollhouse') {
    savedWalkPos.set(camera.position.x, EYE_HEIGHT, camera.position.z);
    if (pointerControls.isLocked) pointerControls.unlock();
    if (blocker) blocker.style.display = 'none';
    if (crosshair) crosshair.style.opacity = '0';
    orbitControls.enabled = false;
    isCameraTransitioning = true;

    if (modeLabel) modeLabel.textContent = 'DOLLHOUSE (ORBIT)';
    if (btnDollhouse) btnDollhouse.classList.add('active');
    if (btnWalk) btnWalk.classList.remove('active');

    const targetCamPos = { x: 0, y: 7.2, z: 8.5 };
    const lookTarget = new THREE.Vector3(0, 0.8, 0);

    gsap.to(camera.position, {
      x: targetCamPos.x,
      y: targetCamPos.y,
      z: targetCamPos.z,
      duration: 1.4,
      ease: "power2.inOut",
      onUpdate: () => {
        camera.lookAt(lookTarget);
      },
      onComplete: () => {
        orbitControls.target.copy(lookTarget);
        orbitControls.enabled = true;
        isCameraTransitioning = false;
      }
    });
  } else {
    orbitControls.enabled = false;
    isCameraTransitioning = true;

    if (modeLabel) modeLabel.textContent = 'WALK (1ST PERSON)';
    if (btnWalk) btnWalk.classList.add('active');
    if (btnDollhouse) btnDollhouse.classList.remove('active');

    const targetLook = new THREE.Vector3(savedWalkPos.x, EYE_HEIGHT, savedWalkPos.z - 2.0);

    gsap.to(camera.position, {
      x: savedWalkPos.x,
      y: EYE_HEIGHT,
      z: savedWalkPos.z,
      duration: 1.4,
      ease: "power2.inOut",
      onUpdate: () => {
        camera.lookAt(targetLook);
      },
      onComplete: () => {
        if (crosshair) crosshair.style.opacity = '1';
        isCameraTransitioning = false;
        pointerControls.lock();
      }
    });
  }
}

function flyToPoi(poi, duration = 1.6) {
  if (!poi || isCameraTransitioning) return;
  isCameraTransitioning = true;

  if (pointerControls.isLocked) pointerControls.unlock();
  orbitControls.enabled = false;

  const poiPos = poi.pos;
  const approachVec = new THREE.Vector3(camera.position.x - poiPos.x, 0, camera.position.z - poiPos.z).normalize();
  if (approachVec.lengthSq() < 0.01) approachVec.set(0, 0, 1);

  const destX = poiPos.x + approachVec.x * 1.6;
  const destZ = poiPos.z + approachVec.z * 1.6;
  const destY = currentMode === 'dollhouse' ? 4.5 : EYE_HEIGHT;
  const targetLook = new THREE.Vector3(poiPos.x, EYE_HEIGHT * 0.9, poiPos.z);

  gsap.to(camera.position, {
    x: destX,
    y: destY,
    z: destZ,
    duration: duration,
    ease: "power3.inOut",
    onUpdate: () => {
      camera.lookAt(targetLook);
    },
    onComplete: () => {
      isCameraTransitioning = false;
      if (currentMode === 'dollhouse') {
        orbitControls.target.copy(poiPos);
        orbitControls.enabled = true;
      }
    }
  });
}

if (btnWalk) btnWalk.addEventListener('click', () => setMode('walk'));
if (btnDollhouse) btnDollhouse.addEventListener('click', () => setMode('dollhouse'));

// Fullscreen Toggle
if (btnFullscreen) {
  btnFullscreen.addEventListener('click', () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch(() => {});
    } else {
      document.exitFullscreen().catch(() => {});
    }
  });
}

// Help Modal
if (btnHelp && helpModal) {
  btnHelp.addEventListener('click', (e) => {
    e.stopPropagation();
    helpModal.style.display = 'flex';
  });
}
if (btnCloseHelp && helpModal) {
  btnCloseHelp.addEventListener('click', () => {
    helpModal.style.display = 'none';
  });
}
if (helpModal) {
  helpModal.addEventListener('click', (e) => {
    if (e.target === helpModal) helpModal.style.display = 'none';
  });
}

// ==========================================
// 3. KEYBOARD INPUT TRACKING (GAME ENGINE PHYSICS)
// ==========================================
const moveState = {
  forward: false,
  backward: false,
  left: false,
  right: false,
  sprint: false
};

document.addEventListener('keydown', (event) => {
  const key = event.key ? event.key.toLowerCase() : '';
  const code = event.code || '';

  // 3. Esc button to show the previous menu (Start / Pause Blocker)
  if (event.key === 'Escape' || code === 'Escape') {
    if (['INPUT', 'TEXTAREA'].includes(document.activeElement?.tagName)) {
      document.activeElement.blur();
      return;
    }
    if (helpModal && helpModal.style.display === 'flex') {
      helpModal.style.display = 'none';
      return;
    }
    if (poiModal && poiModal.style.display === 'block') {
      poiModal.style.display = 'none';
      return;
    }
    if (blocker) {
      if (blocker.style.display === 'flex') {
        blocker.style.display = 'none';
        if (currentMode === 'walk') pointerControls.lock();
      } else {
        blocker.style.display = 'flex';
        const btnEnterText = document.getElementById('btn-enter-text');
        if (btnEnterText && hasEnteredTwin) btnEnterText.textContent = 'RESUME DIGITAL TWIN';
        if (pointerControls.isLocked) pointerControls.unlock();
      }
    }
    return;
  }

  // Ignore movement shortcuts if typing inside search input
  if (['INPUT', 'TEXTAREA'].includes(document.activeElement?.tagName)) {
    return;
  }

  // Quick-focus indoor search with '/'
  if (code === 'Slash' || key === '/') {
    const searchInput = document.getElementById('maps-search-input');
    if (searchInput) {
      event.preventDefault();
      searchInput.focus();
      searchInput.select();
      return;
    }
  }

  if (code === 'KeyV' || key === 'v') {
    if (typeof stopCinematicTour === 'function' && isTourActive) stopCinematicTour();
    setMode(currentMode === 'walk' ? 'dollhouse' : 'walk');
    return;
  }
  if (code === 'KeyT' || key === 't') {
    if (typeof toggleCinematicTour === 'function') toggleCinematicTour();
    return;
  }
  if (code === 'KeyC' || key === 'c') {
    toggleCollision();
    return;
  }
  if (code === 'KeyH' || key === 'h') {
    if (helpModal) {
      helpModal.style.display = helpModal.style.display === 'none' ? 'flex' : 'none';
    }
    return;
  }

  // If tour is playing and player touches movement keys, smoothly hand control back to game
  const isMoveKey = code === 'KeyW' || key === 'w' || code === 'ArrowUp' || key === 'arrowup' ||
                    code === 'KeyS' || key === 's' || code === 'ArrowDown' || key === 'arrowdown' ||
                    code === 'KeyA' || key === 'a' || code === 'ArrowLeft' || key === 'arrowleft' ||
                    code === 'KeyD' || key === 'd' || code === 'ArrowRight' || key === 'arrowright';

  if (typeof isTourActive !== 'undefined' && isTourActive && isMoveKey) {
    if (typeof stopCinematicTour === 'function') stopCinematicTour();
  }

  if (currentMode !== 'walk') return;

  if (code === 'KeyW' || key === 'w' || code === 'ArrowUp' || key === 'arrowup') moveState.forward = true;
  if (code === 'KeyS' || key === 's' || code === 'ArrowDown' || key === 'arrowdown') moveState.backward = true;
  if (code === 'KeyA' || key === 'a' || code === 'ArrowLeft' || key === 'arrowleft') moveState.left = true;
  if (code === 'KeyD' || key === 'd' || code === 'ArrowRight' || key === 'arrowright') moveState.right = true;
  if (event.shiftKey || code === 'ShiftLeft' || code === 'ShiftRight') moveState.sprint = true;
});

document.addEventListener('keyup', (event) => {
  if (['INPUT', 'TEXTAREA'].includes(document.activeElement?.tagName)) return;
  const key = event.key ? event.key.toLowerCase() : '';
  const code = event.code || '';

  if (code === 'KeyW' || key === 'w' || code === 'ArrowUp' || key === 'arrowup') moveState.forward = false;
  if (code === 'KeyS' || key === 's' || code === 'ArrowDown' || key === 'arrowdown') moveState.backward = false;
  if (code === 'KeyA' || key === 'a' || code === 'ArrowLeft' || key === 'arrowleft') moveState.left = false;
  if (code === 'KeyD' || key === 'd' || code === 'ArrowRight' || key === 'arrowright') moveState.right = false;
  if (!event.shiftKey && (code === 'ShiftLeft' || code === 'ShiftRight')) moveState.sprint = false;
});

// ==========================================
// 3.5 🖱️ MOUSE SCROLL WHEEL CLICK (RELEASE / LOCK CURSOR)
// ==========================================
window.addEventListener('mousedown', (event) => {
  // Middle click (mouse scroll wheel button is button 1)
  if (event.button === 1) {
    event.preventDefault();
    if (pointerControls.isLocked) {
      pointerControls.unlock();
    } else if (currentMode === 'walk') {
      pointerControls.lock();
    }
  }
});

window.addEventListener('auxclick', (event) => {
  // Prevent browser autoscroll icon when clicking mouse wheel
  if (event.button === 1) {
    event.preventDefault();
  }
});

// ==========================================
// 4. 🔥 DUAL-ENVIRONMENT SPATIAL ENGINE
// ==========================================
const ROOM_SIZE = 20;

// Grounding dark obsidian floor plane
const floorGeo = new THREE.PlaneGeometry(ROOM_SIZE, ROOM_SIZE);
const floorMat = new THREE.MeshStandardMaterial({
  color: 0x07080c,
  roughness: 0.35,
  metalness: 0.6
});
const floorMesh = new THREE.Mesh(floorGeo, floorMat);
floorMesh.rotation.x = -Math.PI / 2;
floorMesh.position.y = -0.01;
scene.add(floorMesh);

// Floor Grid & Lighting (Floor plane only, grid hidden for photorealism)
const gridHelper = new THREE.GridHelper(ROOM_SIZE, 20, 0x3b82f6, 0x1e293b);
gridHelper.position.y = 0;
// scene.add(gridHelper); // Hidden for photorealistic fidelity

scene.add(new THREE.AmbientLight(0xffffff, 1.0));

// ==========================================
// 🌌 INSTANT HOLOGRAPHIC SCANNER (0ms Fast Boot)
// ==========================================
const hologramGroup = new THREE.Group();

const holoGeo = new THREE.BoxGeometry(7, 3.2, 7);
const holoEdges = new THREE.EdgesGeometry(holoGeo);
const holoMat = new THREE.LineBasicMaterial({
  color: 0x3b82f6,
  transparent: true,
  opacity: 0.35
});
const holoWireframe = new THREE.LineSegments(holoEdges, holoMat);
holoWireframe.position.set(0, 1.6, 0);
hologramGroup.add(holoWireframe);

const scanPlaneGeo = new THREE.PlaneGeometry(6.8, 6.8);
const scanPlaneMat = new THREE.MeshBasicMaterial({
  color: 0x60a5fa,
  transparent: true,
  opacity: 0.12,
  side: THREE.DoubleSide
});
const scanPlane = new THREE.Mesh(scanPlaneGeo, scanPlaneMat);
scanPlane.rotation.x = -Math.PI / 2;
scanPlane.position.y = 0.05;
hologramGroup.add(scanPlane);

scene.add(hologramGroup);

let splatViewer = null;
let currentEnv = 'studio';
let currentSplatScale = 1.0;
let streamInterval = null;
let currentProgress = 15;

const ENV_CONFIGS = {
  studio: {
    name: 'Ultra-HD Studio',
    path: '/studio_room.splat',
    size: '1.13M Splats',
    splatCount: '1,130,000+ Splats',
    fidelity: 'Photorealistic 3DGS',
    rotation: { x: Math.PI, y: 0, z: 0 },
    position: { x: 0, y: 1.4, z: 0 },
    scale: { x: 1.0, y: 1.0, z: 1.0 },
    splatScale: 1.0,
    cameraPos: { x: 0, y: EYE_HEIGHT, z: 3.2 }
  },
  atrium: {
    name: 'Commercial Atrium',
    path: '/atrium.splat',
    size: '1.73M Splats',
    splatCount: '1,734,000+ Splats',
    fidelity: 'Commercial Concourse',
    rotation: { x: Math.PI + 0.0618, y: 0, z: 0.016 },
    position: { x: 1.4, y: 1.91, z: -0.5 },
    scale: { x: 1.0, y: 1.0, z: 1.0 },
    splatScale: 1.0,
    cameraPos: { x: 0, y: EYE_HEIGHT, z: 2.8 }
  },
  garden: {
    name: 'Spatial Courtyard',
    path: '/garden.ksplat',
    size: '3.14M Splats',
    splatCount: '3,135,000+ Splats',
    fidelity: 'Open-Air Quad',
    rotation: { x: Math.PI - 0.5092, y: 0, z: 0 },
    position: { x: 0.45, y: 3.2, z: -0.3 },
    scale: { x: 1.0, y: 1.0, z: 1.0 },
    splatScale: 1.0,
    cameraPos: { x: 0.2, y: EYE_HEIGHT, z: 3.5 }
  }
};

// ==========================================
// 📍 ENVIRONMENT-SPECIFIC 3D WAYPOINTS (POIS)
// ==========================================
const ENV_POIS = {
  studio: [
    {
      id: 'studio_meeting',
      title: 'Meeting Room 4',
      badge: 'OFFICE',
      desc: 'Collaborative executive meeting room with dual conferencing displays and spatial acoustics.',
      pos: new THREE.Vector3(0.05, 0.75, -0.2),
      color: 0xea4335,
      iconSvg: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="7" width="20" height="14" rx="2" ry="2"></rect><path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"></path></svg>'
    },
    {
      id: 'studio_lounge',
      title: '3-Seater Sofa & Lounge',
      badge: 'LOUNGE',
      desc: 'Ergonomic 3-seater modular sofa and discussion zone for informal team syncs.',
      pos: new THREE.Vector3(-1.8, 0.65, -1.8),
      color: 0xf59e0b,
      iconSvg: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 11V6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v5"></path><path d="M2 15h20v4a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-4z"></path></svg>'
    },
    {
      id: 'studio_suite',
      title: 'Executive Suite A',
      badge: 'SUITE',
      desc: 'Private executive workstation and presentation concourse with dual-monitor terminal.',
      pos: new THREE.Vector3(1.8, 0.5, 1.5),
      color: 0x3b82f6,
      iconSvg: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 20V4a2 2 0 0 0-2-2H8a2 2 0 0 0-2 2v16"></path><circle cx="14" cy="12" r="1"></circle></svg>'
    },
    {
      id: 'studio_entrance',
      title: 'Suite Entrance Portal',
      badge: 'ENTRANCE',
      desc: 'Main biometric entry threshold and spatial reception foyer connecting to studio wing.',
      pos: new THREE.Vector3(-0.5, 0.5, 3.0),
      color: 0x10b981,
      iconSvg: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"></path><polyline points="9 22 9 12 15 12 15 22"></polyline></svg>'
    }
  ],
  atrium: [
    {
      id: 'atrium_booth',
      title: 'Central Exhibition Booth',
      badge: 'CONVENTION',
      desc: 'High-density commercial exhibit platform with interactive digital kiosk and live telemetry.',
      pos: new THREE.Vector3(0.5, 0.75, -2.5),
      color: 0xea4335,
      iconSvg: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="7" width="20" height="14" rx="2" ry="2"></rect><path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"></path></svg>'
    },
    {
      id: 'atrium_lounge',
      title: 'Retail Furniture Showcase',
      badge: 'RETAIL',
      desc: 'Curated home furniture retail display showcasing modular seating and interior decor.',
      pos: new THREE.Vector3(-4.2, 0.75, 0.8),
      color: 0xf59e0b,
      iconSvg: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 11V6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v5"></path><path d="M2 15h20v4a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-4z"></path></svg>'
    },
    {
      id: 'atrium_suite',
      title: 'Mezzanine Suite A',
      badge: 'SUITE',
      desc: 'Tenant conference suite and upper-level transit gallery overlooking the concourse.',
      pos: new THREE.Vector3(3.8, 0.75, 1.2),
      color: 0x3b82f6,
      iconSvg: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 20V4a2 2 0 0 0-2-2H8a2 2 0 0 0-2 2v16"></path><circle cx="14" cy="12" r="1"></circle></svg>'
    },
    {
      id: 'atrium_concourse',
      title: 'Main Concourse Portal',
      badge: 'TRANSIT',
      desc: 'Grand pedestrian concourse connecting commercial wings to the central atrium.',
      pos: new THREE.Vector3(-0.5, 0.75, 4.2),
      color: 0x10b981,
      iconSvg: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"></path><polyline points="9 22 9 12 15 12 15 22"></polyline></svg>'
    }
  ],
  garden: [
    {
      id: 'garden_pavilion',
      title: 'Exhibition Pavilion 24',
      badge: 'PAVILION',
      desc: 'Central convention exhibition pavilion on the open-air campus quad with live telemetry.',
      pos: new THREE.Vector3(0.2, 0.8, -1.2),
      color: 0xea4335,
      iconSvg: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="7" width="20" height="14" rx="2" ry="2"></rect><path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"></path></svg>'
    },
    {
      id: 'garden_pergola',
      title: 'Botanical Pergola & Terrace',
      badge: 'LOUNGE',
      desc: 'Shaded floral canopy terrace with living botanical climbing vines and garden benches.',
      pos: new THREE.Vector3(-3.5, 0.8, 2.5),
      color: 0x10b981,
      iconSvg: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 11V6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v5"></path><path d="M2 15h20v4a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-4z"></path></svg>'
    },
    {
      id: 'garden_archway',
      title: 'Heritage Stone Archway',
      badge: 'HERITAGE',
      desc: 'Historic masonry portal connecting the botanical grounds to the academic square.',
      pos: new THREE.Vector3(3.2, 0.8, 3.8),
      color: 0x3b82f6,
      iconSvg: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 20V4a2 2 0 0 0-2-2H8a2 2 0 0 0-2 2v16"></path><circle cx="14" cy="12" r="1"></circle></svg>'
    },
    {
      id: 'garden_promenade',
      title: 'Promenade Walkway',
      badge: 'WALKWAY',
      desc: 'Scenic paved walkway along the perimeter garden with ambient solar lamps.',
      pos: new THREE.Vector3(-2.8, 0.8, -3.2),
      color: 0xf59e0b,
      iconSvg: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z"></path></svg>'
    }
  ]
};

// Master pin visibility flag (default: OFF for clean, unencumbered photorealism)
let pinsVisible = false;
const poiGroups = [];
const poiClickableMeshes = [];

// ==========================================
// 📍 GOOGLE MAPS INDOOR 3D PIN GENERATOR
// ==========================================
function createGoogleMapsPinTexture(title, badge, icon = '📍', pinColor = '#EA4335') {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 340;
  const c = canvas.getContext('2d');
  c.clearRect(0, 0, canvas.width, canvas.height);

  // 1. Floating Label Capsule Badge (Top)
  c.font = '700 20px "Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, sans-serif';
  const labelText = title;
  const textWidth = c.measureText(labelText).width;
  const badgeWidth = Math.max(220, textWidth + 40);
  const badgeHeight = 54;
  const badgeX = (512 - badgeWidth) / 2;
  const badgeY = 16;

  // Badge Drop Shadow
  c.shadowColor = 'rgba(0, 0, 0, 0.55)';
  c.shadowBlur = 14;
  c.shadowOffsetY = 4;

  // Badge Capsule Fill (Dark Obsidian with vibrant border)
  c.fillStyle = 'rgba(12, 16, 26, 0.95)';
  c.beginPath();
  c.roundRect(badgeX, badgeY, badgeWidth, badgeHeight, 27);
  c.fill();

  c.shadowColor = 'transparent';
  c.strokeStyle = pinColor;
  c.lineWidth = 3;
  c.beginPath();
  c.roundRect(badgeX, badgeY, badgeWidth, badgeHeight, 27);
  c.stroke();

  // Category Sub-label
  c.fillStyle = '#FBBC04';
  c.font = '800 10px "JetBrains Mono", monospace';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillText(badge.toUpperCase(), 256, badgeY + 17);

  // Main Place Title Text
  c.fillStyle = '#FFFFFF';
  c.font = '700 18px "Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, sans-serif';
  c.fillText(labelText, 256, badgeY + 37);

  // Stem connecting badge to pin
  c.strokeStyle = pinColor;
  c.lineWidth = 2.5;
  c.beginPath();
  c.moveTo(256, badgeY + badgeHeight);
  c.lineTo(256, 126);
  c.stroke();

  // 2. Iconic Google Maps Teardrop Marker
  // Pin Dome Center: (256, 175), Radius = 44
  // Needle Tip: (256, 295)
  const cx = 256;
  const cy = 175;
  const r = 44;
  const tipY = 295;

  // Pin Drop Shadow
  c.shadowColor = 'rgba(0, 0, 0, 0.65)';
  c.shadowBlur = 18;
  c.shadowOffsetY = 6;

  c.beginPath();
  c.moveTo(cx, tipY);
  // Curve up along left flank
  c.bezierCurveTo(cx - r * 0.95, cy + r * 1.1, cx - r, cy + r * 0.5, cx - r, cy);
  // Arc over top circular dome
  c.arc(cx, cy, r, Math.PI, 0, false);
  // Curve down along right flank to tip
  c.bezierCurveTo(cx + r, cy + r * 0.5, cx + r * 0.95, cy + r * 1.1, cx, tipY);
  c.closePath();

  // Vibrant Gradient Fill
  const pinGrad = c.createLinearGradient(cx, cy - r, cx, tipY);
  pinGrad.addColorStop(0, pinColor);
  pinGrad.addColorStop(1, pinColor);
  c.fillStyle = pinGrad;
  c.fill();

  // Crisp White Outer Outline
  c.shadowColor = 'transparent';
  c.strokeStyle = '#FFFFFF';
  c.lineWidth = 4.5;
  c.stroke();

  // 3. Iconic Center Circular Aperture (White ring with inner dark dot)
  c.beginPath();
  c.arc(cx, cy, 18, 0, Math.PI * 2);
  c.fillStyle = '#FFFFFF';
  c.fill();

  c.beginPath();
  c.arc(cx, cy, 9, 0, Math.PI * 2);
  c.fillStyle = pinColor;
  c.fill();

  return canvas;
}

// Dynamically rebuild 3D POI markers for the active room geometry
function rebuildPois(envKey) {
  // Clear any existing POI groups from scene
  poiGroups.forEach((group) => {
    scene.remove(group);
    group.traverse((child) => {
      if (child.geometry) child.geometry.dispose();
      if (child.material) {
        if (child.material.map) child.material.map.dispose();
        child.material.dispose();
      }
    });
  });
  poiGroups.length = 0;
  poiClickableMeshes.length = 0;

  const activePois = ENV_POIS[envKey] || ENV_POIS.studio;

  activePois.forEach((poi, index) => {
    const group = new THREE.Group();
    group.position.copy(poi.pos);

    // 1. Google Maps Billboard Canvas Sprite
    const pinCanvas = createGoogleMapsPinTexture(poi.title, poi.badge, poi.icon, `#${poi.color.toString(16).padStart(6, '0')}`);
    const texture = new THREE.CanvasTexture(pinCanvas);
    texture.minFilter = THREE.LinearFilter;
    const spriteMat = new THREE.SpriteMaterial({
      map: texture,
      transparent: true,
      depthTest: false
    });
    const pinSprite = new THREE.Sprite(spriteMat);
    pinSprite.scale.set(1.65, 1.1, 1);
    // Anchor pin needle tip exactly at (0.5, 0.132) corresponding to (256, 295) of 340 height
    pinSprite.center.set(0.5, 0.132);
    pinSprite.position.y = 0.05;
    group.add(pinSprite);

    // 2. Invisible 3D Click Hitbox (Ensures clicking anywhere on the pin selects it)
    const hitGeo = new THREE.CylinderGeometry(0.5, 0.5, 1.4, 8);
    const hitMat = new THREE.MeshBasicMaterial({ visible: false });
    const hitMesh = new THREE.Mesh(hitGeo, hitMat);
    hitMesh.position.y = 0.6;
    hitMesh.userData = { poiId: poi.id };
    group.add(hitMesh);
    poiClickableMeshes.push(hitMesh);

    // 3. Vertical Light Beacon Guideline to Floor
    const beamGeo = new THREE.CylinderGeometry(0.015, 0.015, poi.pos.y, 8);
    const beamMat = new THREE.MeshBasicMaterial({
      color: poi.color,
      transparent: true,
      opacity: 0.65
    });
    const beam = new THREE.Mesh(beamGeo, beamMat);
    beam.position.y = -poi.pos.y / 2;
    group.add(beam);

    // 4. Pulsing Google Maps Floor Target Halo
    const ringGeo = new THREE.RingGeometry(0.22, 0.42, 32);
    const ringMat = new THREE.MeshBasicMaterial({
      color: poi.color,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.85
    });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = -poi.pos.y + 0.02;
    group.add(ring);

    group.userData = { poi, ring, sprite: pinSprite, baseY: 0.05, index };
    // Visible by default
    group.visible = pinsVisible;
    scene.add(group);
    poiGroups.push(group);
  });
}

function hexToRgbString(num) {
  const r = (num >> 16) & 255;
  const g = (num >> 8) & 255;
  const b = num & 255;
  return `${r}, ${g}, ${b}`;
}

// Dynamically generate and synchronize the left Waypoint Dock cards for the active environment
function updateDockWaypoints(envKey) {
  const waypointList = document.querySelector('.waypoint-list');
  if (!waypointList) return;
  const activePois = ENV_POIS[envKey] || ENV_POIS.studio;

  waypointList.innerHTML = activePois.map((poi) => {
    const rgb = hexToRgbString(poi.color);
    return `
      <button class="waypoint-card" data-poi="${poi.id}">
        <div class="wp-icon" style="color: #${poi.color.toString(16).padStart(6, '0')}; background: rgba(${rgb}, 0.14); border: 1px solid rgba(${rgb}, 0.35);">
          ${poi.iconSvg || '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"></circle></svg>'}
        </div>
        <div class="wp-info">
          <div class="wp-top">
            <span class="wp-title">${poi.title}</span>
            <span class="wp-tag">${poi.badge.split(' ')[0]}</span>
          </div>
          <div class="wp-meta">
            <span class="wp-dist" data-dist="${poi.id}">-- m</span>
            <span class="wp-action">Directions →</span>
          </div>
        </div>
      </button>
    `;
  }).join('');

  // Re-attach click and double-click listeners to each generated card
  waypointList.querySelectorAll('.waypoint-card').forEach((card) => {
    card.addEventListener('click', (e) => {
      e.stopPropagation();
      const poiId = card.getAttribute('data-poi');
      if (poiId) selectPoi(poiId);
    });
    card.addEventListener('dblclick', (e) => {
      e.stopPropagation();
      const poiId = card.getAttribute('data-poi');
      const activePois = ENV_POIS[currentEnv] || ENV_POIS.studio;
      const poi = activePois.find((p) => p.id === poiId);
      if (poi) flyToPoi(poi, 1.8);
    });
  });

  // Re-apply current search filter if search input has a query
  const mapsInput = document.getElementById('maps-search-input');
  if (mapsInput && mapsInput.value && typeof filterWaypoints === 'function') {
    filterWaypoints(mapsInput.value);
  }
}

// Scene Transition Loading Screen Controller
const sceneLoader = document.getElementById('scene-loader');
const loaderTitle = document.getElementById('loader-title');
const loaderSub = document.getElementById('loader-sub');
const loaderBadge = document.getElementById('loader-badge');
const loaderProgressFill = document.getElementById('loader-progress-fill');
const loaderStatusText = document.getElementById('loader-status-text');
const loaderPercentage = document.getElementById('loader-percentage');
const loaderChipSize = document.getElementById('loader-chip-size');
const loaderChipSplats = document.getElementById('loader-chip-splats');

let loaderTimer = null;
let loaderStartTime = 0;
const MIN_LOADER_DURATION_MS = 1500; // Guaranteed minimum display for cinematic clarity

function showSceneLoader(envKey) {
  const config = ENV_CONFIGS[envKey];
  if (!sceneLoader || !config) return;

  loaderStartTime = Date.now();
  if (loaderTimer) clearInterval(loaderTimer);

  sceneLoader.classList.remove('fade-out');
  sceneLoader.style.display = 'flex';
  sceneLoader.style.opacity = '1';

  if (loaderTitle) loaderTitle.textContent = envKey === 'studio' ? 'STREAMING ULTRA-HD SPATIAL TWIN' : 'STREAMING SPATIAL COURTYARD TWIN';
  if (loaderSub) loaderSub.textContent = envKey === 'studio' ? 'Decompressing 1,130,000+ photorealistic Gaussians & allocating WebGL VRAM...' : 'Decompressing 3,135,000+ outdoor Gaussian splats & volumetric foliage...';
  if (loaderBadge) loaderBadge.textContent = envKey === 'studio' ? '1.13M SPLATS BUFFER' : '3.14M SPLATS BUFFER';
  if (loaderChipSize) loaderChipSize.textContent = config.size;
  if (loaderChipSplats) loaderChipSplats.textContent = config.splatCount;

  let progress = 10;
  if (loaderProgressFill) loaderProgressFill.style.width = '10%';
  if (loaderPercentage) loaderPercentage.textContent = '10%';
  if (loaderStatusText) loaderStatusText.textContent = 'Allocating WebGL memory buffers...';

  loaderTimer = setInterval(() => {
    if (progress < 90) {
      progress += Math.floor(Math.random() * 8) + 6;
      if (progress > 90) progress = 90;
      if (loaderProgressFill) loaderProgressFill.style.width = `${progress}%`;
      if (loaderPercentage) loaderPercentage.textContent = `${progress}%`;

      if (progress > 25 && progress < 60) {
        if (loaderStatusText) loaderStatusText.textContent = 'Decompressing 3D covariance & spherical harmonics...';
      } else if (progress >= 60) {
        if (loaderStatusText) loaderStatusText.textContent = 'Binding tile rasterizer & spatial waypoints...';
      }
    }
  }, 80);
}

function hideSceneLoader() {
  const elapsed = Date.now() - loaderStartTime;
  const remainingDelay = Math.max(0, MIN_LOADER_DURATION_MS - elapsed);

  setTimeout(() => {
    if (loaderTimer) clearInterval(loaderTimer);
    if (loaderProgressFill) loaderProgressFill.style.width = '100%';
    if (loaderPercentage) loaderPercentage.textContent = '100%';
    if (loaderStatusText) loaderStatusText.textContent = 'Spatial Twin Ready!';

    setTimeout(() => {
      if (sceneLoader) {
        sceneLoader.classList.add('fade-out');
        setTimeout(() => {
          sceneLoader.style.display = 'none';
        }, 400);
      }
    }, 350);
  }, remainingDelay);
}

function applySplatScale(scale) {
  currentSplatScale = scale;
  if (splatViewer && splatViewer.viewer && splatViewer.viewer.splatMesh) {
    splatViewer.viewer.splatMesh.setSplatScale(scale);
  }
}

function loadEnvironment(envKey, isInitial = false) {
  const config = ENV_CONFIGS[envKey];
  if (!config) return;
  if (typeof clearNavigation === 'function') {
    clearNavigation();
  }
  currentEnv = envKey;

  // Trigger high-tech loading screen
  if (!isInitial) {
    showSceneLoader(envKey);
  }

  // Remove previous splat viewer if present
  if (splatViewer) {
    scene.remove(splatViewer);
    if (splatViewer.dispose) splatViewer.dispose();
    splatViewer = null;
  }

  // Reactivate hologram while loading new environment
  if (hologramGroup) {
    hologramGroup.visible = true;
  }

  // Create fresh DropInViewer
  splatViewer = new GaussianSplats3D.DropInViewer({
    gpuAcceleratedSort: false,
    sharedMemoryForWorkers: false
  });

  splatViewer.rotation.set(config.rotation.x, config.rotation.y, config.rotation.z);
  splatViewer.position.set(config.position.x, config.position.y, config.position.z);
  splatViewer.scale.set(config.scale.x, config.scale.y, config.scale.z);

  // Reset stream progress UI
  const heroFill = document.getElementById('hero-stream-fill');
  const heroPct = document.getElementById('hero-stream-pct');
  const heroStatus = document.getElementById('hero-stream-status');
  const btnEnter = document.getElementById('btn-enter');
  const btnEnterText = document.getElementById('btn-enter-text');
  const btnEnterArrow = document.getElementById('btn-enter-arrow');

  if (heroFill) heroFill.style.width = '15%';
  if (heroPct) heroPct.textContent = '15%';
  if (heroStatus) {
    heroStatus.classList.remove('ready');
    heroStatus.innerHTML = '<span class="status-dot"></span> STREAMING DIGITAL TWIN';
  }

  // Lock Enter button until model is fully ready
  if (btnEnter && !hasEnteredTwin) {
    btnEnter.disabled = true;
    if (btnEnterText) btnEnterText.textContent = 'STREAMING DIGITAL TWIN (15%)...';
    if (btnEnterArrow) btnEnterArrow.textContent = '···';
  }

  // Smooth simulated progress increment to guarantee responsive visual feedback
  if (streamInterval) clearInterval(streamInterval);
  currentProgress = 15;
  streamInterval = setInterval(() => {
    if (currentProgress < 90) {
      currentProgress += (90 - currentProgress) * 0.12 + 0.8;
      const p = Math.min(90, Math.round(currentProgress));
      if (heroFill) heroFill.style.width = `${p}%`;
      if (heroPct) heroPct.textContent = `${p}%`;
      if (btnEnter && !hasEnteredTwin && btnEnter.disabled && btnEnterText) {
        btnEnterText.textContent = `STREAMING DIGITAL TWIN (${p}%)...`;
      }
    }
  }, 250);

  splatViewer.addSplatScene(config.path, {
    splatAlphaRemovalThreshold: 1,
    showLoadingUI: false,
    onProgress: (percent, percentText) => {
      if (typeof percent === 'number' && !isNaN(percent) && percent > currentProgress) {
        currentProgress = percent;
        const p = Math.min(95, Math.round(percent));
        if (heroFill) heroFill.style.width = `${p}%`;
        if (heroPct) heroPct.textContent = `${p}%`;
        if (btnEnter && !hasEnteredTwin && btnEnter.disabled && btnEnterText) {
          btnEnterText.textContent = `STREAMING DIGITAL TWIN (${p}%)...`;
        }
      }
    }
  }).then(() => {
    if (streamInterval) {
      clearInterval(streamInterval);
      streamInterval = null;
    }
    applySplatScale(config.splatScale);
    updateDensityButtons(config.splatScale);
    if (!isInitial) hideSceneLoader();
    if (hologramGroup) hologramGroup.visible = false;
    if (heroFill) heroFill.style.width = '100%';
    if (heroPct) heroPct.textContent = '100%';
    if (heroStatus) {
      heroStatus.innerHTML = '<span class="status-dot" style="background:#10b981;box-shadow:0 0 10px #10b981;"></span> SPATIAL TWIN READY • 60 FPS';
      heroStatus.classList.add('ready');
    }

    // Unlock Enter Button: Model is ready for exploration!
    if (btnEnter && !hasEnteredTwin) {
      btnEnter.disabled = false;
      if (btnEnterText) btnEnterText.textContent = 'ENTER DIGITAL TWIN';
      if (btnEnterArrow) btnEnterArrow.textContent = '→';
    }
  }).catch((err) => {
    if (streamInterval) {
      clearInterval(streamInterval);
      streamInterval = null;
    }
    console.error('Error loading splat scene:', err);
    if (!isInitial) hideSceneLoader();
    if (btnEnter && !hasEnteredTwin) {
      btnEnter.disabled = false;
      if (btnEnterText) btnEnterText.textContent = 'ENTER DIGITAL TWIN';
      if (btnEnterArrow) btnEnterArrow.textContent = '→';
    }
  });

  scene.add(splatViewer);

  // Update UI Telemetry
  const statusFidelity = document.getElementById('status-fidelity');
  if (statusFidelity) {
    statusFidelity.textContent = `${config.size} • ${config.fidelity}`;
  }

  // Update Environment Button States
  const btnGarden = document.getElementById('btn-env-garden') || document.getElementById('btn-env-mobile');
  const btnStudio = document.getElementById('btn-env-studio');
  const btnAtrium = document.getElementById('btn-env-atrium');
  if (btnGarden) btnGarden.classList.toggle('active', envKey === 'garden');
  if (btnStudio) btnStudio.classList.toggle('active', envKey === 'studio');
  if (btnAtrium) btnAtrium.classList.toggle('active', envKey === 'atrium');

  // Reposition camera & level horizon
  camera.position.set(config.cameraPos.x, config.cameraPos.y, config.cameraPos.z);
  camera.rotation.set(0, 0, 0);

  // Synchronize POIs to active environment
  if (typeof rebuildPois === 'function') {
    rebuildPois(envKey);
  }
  if (typeof updateDockWaypoints === 'function') {
    updateDockWaypoints(envKey);
  }
}


// Environment Switcher Buttons
const btnEnvGarden = document.getElementById('btn-env-garden') || document.getElementById('btn-env-mobile');
const btnEnvStudio = document.getElementById('btn-env-studio');
const btnEnvAtrium = document.getElementById('btn-env-atrium');

if (btnEnvGarden) {
  btnEnvGarden.addEventListener('click', (e) => {
    e.stopPropagation();
    if (currentEnv !== 'garden') loadEnvironment('garden');
  });
}

if (btnEnvStudio) {
  btnEnvStudio.addEventListener('click', (e) => {
    e.stopPropagation();
    if (currentEnv !== 'studio') loadEnvironment('studio');
  });
}

if (btnEnvAtrium) {
  btnEnvAtrium.addEventListener('click', (e) => {
    e.stopPropagation();
    if (currentEnv !== 'atrium') loadEnvironment('atrium');
  });
}

// Initial Environment Load (Starts with Ultra-HD Studio by default)
loadEnvironment('studio', true);


// ==========================================
// 5. 🛠️ COLLAPSIBLE ROOM CALIBRATION DRAWER
// ==========================================
const calibDrawer = document.getElementById('calib-drawer');
const btnCalibToggle = document.getElementById('btn-calib-toggle');
const btnCalibReset = document.getElementById('btn-calib-reset');

if (btnCalibToggle && calibDrawer) {
  btnCalibToggle.addEventListener('click', (e) => {
    e.stopPropagation();
    calibDrawer.classList.toggle('collapsed');
  });
}

// Density Overlap Buttons
const btnDensity1 = document.getElementById('btn-density-1');
const btnDensity15 = document.getElementById('btn-density-15');
const btnDensity2 = document.getElementById('btn-density-2');

function updateDensityButtons(scale) {
  [btnDensity1, btnDensity15, btnDensity2].forEach(b => b && b.classList.remove('active-density'));
  if (scale <= 1.1 && btnDensity1) btnDensity1.classList.add('active-density');
  else if (scale <= 1.6 && btnDensity15) btnDensity15.classList.add('active-density');
  else if (btnDensity2) btnDensity2.classList.add('active-density');
}

if (btnDensity1) btnDensity1.addEventListener('click', (e) => { e.stopPropagation(); applySplatScale(1.0); updateDensityButtons(1.0); });
if (btnDensity15) btnDensity15.addEventListener('click', (e) => { e.stopPropagation(); applySplatScale(1.5); updateDensityButtons(1.5); });
if (btnDensity2) btnDensity2.addEventListener('click', (e) => { e.stopPropagation(); applySplatScale(2.0); updateDensityButtons(2.0); });

// Calibration Rotation, Height & Scale Buttons
const btnRotX = document.getElementById('btn-rot-x');
const btnRotY = document.getElementById('btn-rot-y');
const btnRotZ = document.getElementById('btn-rot-z');
const btnUp = document.getElementById('btn-up');
const btnDown = document.getElementById('btn-down');
const btnBigger = document.getElementById('btn-bigger');
const btnSmaller = document.getElementById('btn-smaller');

if (btnRotX) btnRotX.addEventListener('click', (e) => { e.stopPropagation(); if (splatViewer) splatViewer.rotation.x += Math.PI / 2; });
if (btnRotY) btnRotY.addEventListener('click', (e) => { e.stopPropagation(); if (splatViewer) splatViewer.rotation.y += Math.PI / 2; });
if (btnRotZ) btnRotZ.addEventListener('click', (e) => { e.stopPropagation(); if (splatViewer) splatViewer.rotation.z += Math.PI / 2; });
if (btnUp) btnUp.addEventListener('click', (e) => { e.stopPropagation(); if (splatViewer) splatViewer.position.y += 0.3; });
if (btnDown) btnDown.addEventListener('click', (e) => { e.stopPropagation(); if (splatViewer) splatViewer.position.y -= 0.3; });
if (btnBigger) btnBigger.addEventListener('click', (e) => { e.stopPropagation(); if (splatViewer) splatViewer.scale.multiplyScalar(1.2); });
if (btnSmaller) btnSmaller.addEventListener('click', (e) => { e.stopPropagation(); if (splatViewer) splatViewer.scale.multiplyScalar(0.8); });

if (btnCalibReset) {
  btnCalibReset.addEventListener('click', (e) => {
    e.stopPropagation();
    const config = ENV_CONFIGS[currentEnv];
    if (splatViewer && config) {
      splatViewer.rotation.set(config.rotation.x, config.rotation.y, config.rotation.z);
      splatViewer.position.set(config.position.x, config.position.y, config.position.z);
      splatViewer.scale.set(config.scale.x, config.scale.y, config.scale.z);
      applySplatScale(config.splatScale);
      updateDensityButtons(config.splatScale);
    }
  });
}

// ==========================================
// 6. 📍 WAYPOINT DOCK & 3D PIN CONTROLS
// ==========================================
const btnTogglePins = document.getElementById('btn-toggle-pins');
if (btnTogglePins) {
  btnTogglePins.addEventListener('click', (e) => {
    e.stopPropagation();
    pinsVisible = !pinsVisible;
    btnTogglePins.textContent = pinsVisible ? '📍 Pins: ON' : '📍 Pins: OFF';
    btnTogglePins.classList.toggle('active', pinsVisible);

    poiGroups.forEach((g) => {
      // Keep target pin visible if actively navigating, otherwise follow pinsVisible
      if (activeTargetPoi && g.userData?.poi?.id === activeTargetPoi.id) {
        g.visible = true;
      } else {
        g.visible = pinsVisible;
      }
    });
  });
}

// ==========================================
// 7. 🧭 ADVANCED A* INDOOR WAYFINDING & OBSTACLES
// ==========================================
const ENV_OBSTACLES = {
  studio: [
    // Main central wooden workstation desk / table
    { name: 'Central Desk', minX: -1.2, maxX: 0.8, minZ: -0.7, maxZ: 0.7 },
    // Back bookshelf & storage cabinet unit
    { name: 'Bookshelf Unit', minX: -2.8, maxX: -1.8, minZ: -2.6, maxZ: -1.0 },
    // Corner lounge chair & coffee table
    { name: 'Lounge Zone', minX: 0.7, maxX: 2.0, minZ: 1.2, maxZ: 2.4 }
  ],
  atrium: [
    // Center Information & Concierge Counter
    { name: 'Info Desk', minX: -1.6, maxX: 1.6, minZ: -1.6, maxZ: 1.6 },
    // 4 Main Structural Support Columns / Pillars
    { name: 'Pillar NW', minX: -4.2, maxX: -3.0, minZ: -4.2, maxZ: -3.0 },
    { name: 'Pillar NE', minX: 3.0, maxX: 4.2, minZ: -4.2, maxZ: -3.0 },
    { name: 'Pillar SW', minX: -4.2, maxX: -3.0, minZ: 3.0, maxZ: 4.2 },
    { name: 'Pillar SE', minX: 3.0, maxX: 4.2, minZ: 3.0, maxZ: 4.2 }
  ],
  garden: [
    // Central Stone / Marble Table & Seating Ring
    { name: 'Central Seating', minX: -1.8, maxX: 1.8, minZ: -1.8, maxZ: 1.8 },
    // Boundary Planters & Stone Benches
    { name: 'West Planter', minX: -5.0, maxX: -3.2, minZ: 1.5, maxZ: 3.5 },
    { name: 'East Planter', minX: 3.2, maxX: 5.0, minZ: 1.5, maxZ: 3.5 }
  ]
};

let activeTargetPoi = null;
let navPathLine = null;
let targetPulsingRing = null;
let currentNavSmoothPoints = [];
let lastNavPathUpdateTime = 0;

// A* Grid Pathfinding Algorithm
function findAStarPath(start, target, obstacles, roomBound = 10, step = 0.25) {
  function isBlocked(x, z, margin = 0.35) {
    for (let i = 0; i < obstacles.length; i++) {
      const o = obstacles[i];
      if (
        x >= o.minX - margin && x <= o.maxX + margin &&
        z >= o.minZ - margin && z <= o.maxZ + margin
      ) {
        return true;
      }
    }
    return false;
  }

  function toGrid(val) {
    return Math.round(val / step);
  }
  function toWorld(gridVal) {
    return gridVal * step;
  }

  const startCol = toGrid(start.x);
  const startRow = toGrid(start.z);
  let targetCol = toGrid(target.x);
  let targetRow = toGrid(target.z);

  // If target is inside an obstacle, find closest unblocked cell nearby
  if (isBlocked(toWorld(targetCol), toWorld(targetRow), 0.1)) {
    let found = false;
    for (let r = 1; r <= 6; r++) {
      for (let dx = -r; dx <= r; dx++) {
        for (let dz = -r; dz <= r; dz++) {
          if (!isBlocked(toWorld(targetCol + dx), toWorld(targetRow + dz), 0.1)) {
            targetCol += dx;
            targetRow += dz;
            found = true;
            break;
          }
        }
        if (found) break;
      }
      if (found) break;
    }
  }

  const startKey = `${startCol},${startRow}`;
  const targetKey = `${targetCol},${targetRow}`;

  if (startKey === targetKey) {
    return [new THREE.Vector3(start.x, 0.04, start.z), new THREE.Vector3(target.x, 0.04, target.z)];
  }

  const openSet = new Map();
  const closedSet = new Set();
  const cameFrom = new Map();
  const gScore = new Map();
  const fScore = new Map();

  function heuristic(c, r) {
    return Math.hypot(c - targetCol, r - targetRow);
  }

  gScore.set(startKey, 0);
  fScore.set(startKey, heuristic(startCol, startRow));
  openSet.set(startKey, { col: startCol, row: startRow, f: fScore.get(startKey) });

  const maxIterations = 2500;
  let iterations = 0;

  const neighbors = [
    { dc: 1, dr: 0, cost: 1 },
    { dc: -1, dr: 0, cost: 1 },
    { dc: 0, dr: 1, cost: 1 },
    { dc: 0, dr: -1, cost: 1 },
    { dc: 1, dr: 1, cost: 1.414 },
    { dc: -1, dr: 1, cost: 1.414 },
    { dc: 1, dr: -1, cost: 1.414 },
    { dc: -1, dr: -1, cost: 1.414 }
  ];

  let bestNodeKey = startKey;
  let minHeuristic = heuristic(startCol, startRow);

  while (openSet.size > 0 && iterations < maxIterations) {
    iterations++;

    let currentKey = null;
    let lowestF = Infinity;
    for (const [key, node] of openSet.entries()) {
      if (node.f < lowestF) {
        lowestF = node.f;
        currentKey = key;
      }
    }

    if (!currentKey) break;

    const current = openSet.get(currentKey);

    if (currentKey === targetKey) {
      bestNodeKey = currentKey;
      break;
    }

    const currentH = heuristic(current.col, current.row);
    if (currentH < minHeuristic) {
      minHeuristic = currentH;
      bestNodeKey = currentKey;
    }

    openSet.delete(currentKey);
    closedSet.add(currentKey);

    for (const n of neighbors) {
      const nc = current.col + n.dc;
      const nr = current.row + n.dr;
      const nKey = `${nc},${nr}`;

      if (closedSet.has(nKey)) continue;

      const wx = toWorld(nc);
      const wz = toWorld(nr);

      if (Math.abs(wx) > roomBound || Math.abs(wz) > roomBound) continue;
      if (isBlocked(wx, wz, 0.35)) continue;

      if (n.dc !== 0 && n.dr !== 0) {
        if (isBlocked(toWorld(current.col + n.dc), toWorld(current.row), 0.35) ||
            isBlocked(toWorld(current.col), toWorld(current.row + n.dr), 0.35)) {
          continue;
        }
      }

      const tentativeG = (gScore.get(currentKey) || 0) + n.cost;
      const existingG = gScore.get(nKey) ?? Infinity;

      if (tentativeG < existingG) {
        cameFrom.set(nKey, currentKey);
        gScore.set(nKey, tentativeG);
        const f = tentativeG + heuristic(nc, nr);
        fScore.set(nKey, f);
        openSet.set(nKey, { col: nc, row: nr, f: f });
      }
    }
  }

  const rawPath = [];
  let curr = bestNodeKey;
  while (curr) {
    const [c, r] = curr.split(',').map(Number);
    rawPath.push(new THREE.Vector3(toWorld(c), 0.04, toWorld(r)));
    curr = cameFrom.get(curr);
  }
  rawPath.reverse();

  if (rawPath.length === 0) {
    return [new THREE.Vector3(start.x, 0.04, start.z), new THREE.Vector3(target.x, 0.04, target.z)];
  }

  rawPath[0].set(start.x, 0.04, start.z);
  rawPath[rawPath.length - 1].set(target.x, 0.04, target.z);

  // Line-of-sight path simplification
  const simplified = [rawPath[0]];
  let lastIdx = 0;

  while (lastIdx < rawPath.length - 1) {
    let nextIdx = rawPath.length - 1;
    for (let testIdx = rawPath.length - 1; testIdx > lastIdx; testIdx--) {
      let hasCol = false;
      const p1 = rawPath[lastIdx];
      const p2 = rawPath[testIdx];
      const steps = Math.ceil(p1.distanceTo(p2) / 0.15);
      for (let s = 1; s < steps; s++) {
        const tx = p1.x + (p2.x - p1.x) * (s / steps);
        const tz = p1.z + (p2.z - p1.z) * (s / steps);
        if (isBlocked(tx, tz, 0.35)) {
          hasCol = true;
          break;
        }
      }
      if (!hasCol) {
        nextIdx = testIdx;
        break;
      }
    }
    if (nextIdx === lastIdx) nextIdx = lastIdx + 1;
    simplified.push(rawPath[nextIdx]);
    lastIdx = nextIdx;
  }

  if (simplified.length >= 2) {
    const curve = new THREE.CatmullRomCurve3(simplified, false, 'centripetal', 0.5);
    const count = Math.max(30, Math.floor(simplified.length * 15));
    return curve.getPoints(count);
  }

  return simplified;
}

let targetRingTween = null;

// Dynamic AR Floor Ribbon Canvas Texture (Neon Glow + Forward Moving Chevrons)
function getRibbonTexture(colorVal = 0x10b981) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');

  const hexStr = typeof colorVal === 'string' ? colorVal : `#${(colorVal || 0x10b981).toString(16).padStart(6, '0')}`;
  const r = parseInt(hexStr.slice(1, 3), 16) || 16;
  const g = parseInt(hexStr.slice(3, 5), 16) || 185;
  const b = parseInt(hexStr.slice(5, 7), 16) || 129;

  // 1. Feathered Neon Glow Edges
  const grad = ctx.createLinearGradient(0, 0, 0, 64);
  grad.addColorStop(0, `rgba(${r}, ${g}, ${b}, 0)`);
  grad.addColorStop(0.18, `rgba(${r}, ${g}, ${b}, 0.35)`);
  grad.addColorStop(0.5, `rgba(${r}, ${g}, ${b}, 0.9)`);
  grad.addColorStop(0.82, `rgba(${r}, ${g}, ${b}, 0.35)`);
  grad.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0)`);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 64);

  // 2. High-Intensity White Core Laser Stripe
  const coreGrad = ctx.createLinearGradient(0, 0, 0, 64);
  coreGrad.addColorStop(0.38, 'rgba(255, 255, 255, 0)');
  coreGrad.addColorStop(0.5, 'rgba(255, 255, 255, 0.95)');
  coreGrad.addColorStop(0.62, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = coreGrad;
  ctx.fillRect(0, 0, 512, 64);

  // 3. Directional Neon Arrow Chevrons (>>>)
  ctx.fillStyle = '#ffffff';
  ctx.shadowColor = `rgb(${r}, ${g}, ${b})`;
  ctx.shadowBlur = 10;
  const numChevrons = 8;
  const step = 512 / numChevrons;
  for (let i = 0; i < numChevrons; i++) {
    const cx = i * step + step * 0.5;
    const cy = 32;
    ctx.beginPath();
    ctx.moveTo(cx - 12, cy - 18);
    ctx.lineTo(cx + 6, cy);
    ctx.lineTo(cx - 12, cy + 18);
    ctx.lineTo(cx - 4, cy + 18);
    ctx.lineTo(cx + 14, cy);
    ctx.lineTo(cx - 4, cy - 18);
    ctx.closePath();
    ctx.fill();
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  return texture;
}

// Flat 3D Quad Mesh Ribbon along Floor (Width = 0.28m, y = 0.042m)
function createRibbonGeometry(points, width = 0.28) {
  const numPoints = points.length;
  if (numPoints < 2) return new THREE.BufferGeometry();

  const vertices = [];
  const uvs = [];
  const indices = [];

  let accumulatedDist = 0;
  const halfWidth = width / 2;

  for (let i = 0; i < numPoints; i++) {
    const current = points[i];

    const dir = new THREE.Vector3();
    if (i === 0) {
      dir.subVectors(points[1], current);
    } else if (i === numPoints - 1) {
      dir.subVectors(current, points[i - 1]);
    } else {
      dir.subVectors(points[i + 1], points[i - 1]);
    }
    dir.y = 0;
    dir.normalize();

    const norm = new THREE.Vector3(-dir.z, 0, dir.x).normalize();

    if (i > 0) {
      accumulatedDist += points[i].distanceTo(points[i - 1]);
    }

    vertices.push(
      current.x + norm.x * halfWidth,
      0.042,
      current.z + norm.z * halfWidth
    );
    uvs.push(accumulatedDist * 1.5, 0);

    vertices.push(
      current.x - norm.x * halfWidth,
      0.042,
      current.z - norm.z * halfWidth
    );
    uvs.push(accumulatedDist * 1.5, 1);

    if (i < numPoints - 1) {
      const v0 = i * 2;
      const v1 = i * 2 + 1;
      const v2 = (i + 1) * 2;
      const v3 = (i + 1) * 2 + 1;

      indices.push(v0, v1, v2);
      indices.push(v1, v3, v2);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  return geo;
}

// Destination Concentric Target Ring (Enhanced with GSAP Pulsing Timeline)
function createTargetRing(pos, color = 0x10b981) {
  if (targetPulsingRing) {
    if (Math.abs(targetPulsingRing.position.x - pos.x) < 0.05 && Math.abs(targetPulsingRing.position.z - pos.z) < 0.05) {
      return;
    }
    if (targetRingTween) {
      targetRingTween.kill();
      targetRingTween = null;
    }
    scene.remove(targetPulsingRing);
    targetPulsingRing.traverse((child) => {
      if (child.geometry) child.geometry.dispose();
      if (child.material) child.material.dispose();
    });
    targetPulsingRing = null;
  }

  const group = new THREE.Group();
  group.position.set(pos.x, 0.046, pos.z);

  // Inner solid glowing disc
  const innerGeo = new THREE.RingGeometry(0.12, 0.28, 32);
  innerGeo.rotateX(-Math.PI / 2);
  const innerMat = new THREE.MeshBasicMaterial({
    color: color,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.95,
    depthWrite: false
  });
  const innerMesh = new THREE.Mesh(innerGeo, innerMat);
  group.add(innerMesh);

  // Outer pulsing ripple ring
  const outerGeo = new THREE.RingGeometry(0.36, 0.52, 32);
  outerGeo.rotateX(-Math.PI / 2);
  const outerMat = new THREE.MeshBasicMaterial({
    color: color,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.7,
    depthWrite: false
  });
  const outerMesh = new THREE.Mesh(outerGeo, outerMat);
  group.add(outerMesh);

  // Pinpoint white beacon center
  const centerGeo = new THREE.CircleGeometry(0.08, 16);
  centerGeo.rotateX(-Math.PI / 2);
  const centerMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    side: THREE.DoubleSide,
    depthWrite: false
  });
  const centerMesh = new THREE.Mesh(centerGeo, centerMat);
  group.add(centerMesh);

  scene.add(group);
  targetPulsingRing = group;

  // GSAP Buttery Smooth Infinite Pulse Timeline
  targetRingTween = gsap.timeline({ repeat: -1 })
    .to(outerMesh.scale, {
      x: 1.5,
      z: 1.5,
      duration: 1.25,
      ease: "power1.out"
    }, 0)
    .to(outerMat, {
      opacity: 0.1,
      duration: 1.25,
      ease: "power1.out"
    }, 0)
    .to(outerMesh.scale, {
      x: 0.9,
      z: 0.9,
      duration: 1.05,
      ease: "power1.in"
    }, 1.25)
    .to(outerMat, {
      opacity: 0.7,
      duration: 1.05,
      ease: "power1.in"
    }, 1.25);
}

function updateNavigationPath() {
  if (navPathLine) {
    scene.remove(navPathLine);
    navPathLine.traverse((child) => {
      if (child.geometry) child.geometry.dispose();
      if (child.material) {
        if (child.material.map) child.material.map.dispose();
        child.material.dispose();
      }
    });
    navPathLine = null;
  }

  if (!activeTargetPoi) {
    if (targetPulsingRing) {
      if (targetRingTween) {
        targetRingTween.kill();
        targetRingTween = null;
      }
      scene.remove(targetPulsingRing);
      targetPulsingRing.traverse((child) => {
        if (child.geometry) child.geometry.dispose();
        if (child.material) child.material.dispose();
      });
      targetPulsingRing = null;
    }
    currentNavSmoothPoints = [];
    return;
  }

  const start = new THREE.Vector3(camera.position.x, 0.04, camera.position.z);
  const target = new THREE.Vector3(activeTargetPoi.pos.x, 0.04, activeTargetPoi.pos.z);
  const obstacles = ENV_OBSTACLES[currentEnv] || [];

  currentNavSmoothPoints = findAStarPath(start, target, obstacles, (ROOM_SIZE / 2) - 0.5, 0.25);

  if (currentNavSmoothPoints.length < 2) return;

  const ribbonGeo = createRibbonGeometry(currentNavSmoothPoints, 0.28);
  const texture = getRibbonTexture(activeTargetPoi.color || 0x10b981);

  const ribbonMat = new THREE.MeshBasicMaterial({
    map: texture,
    transparent: true,
    opacity: 0.92,
    side: THREE.DoubleSide,
    depthWrite: false
  });
  const ribbonMesh = new THREE.Mesh(ribbonGeo, ribbonMat);

  // Extra sharp white laser core line hovering slightly above ribbon
  const coreLineGeo = new THREE.BufferGeometry().setFromPoints(currentNavSmoothPoints);
  const coreLineMat = new THREE.LineBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.95
  });
  const coreLine = new THREE.Line(coreLineGeo, coreLineMat);
  coreLine.position.y = 0.048;

  const pathGroup = new THREE.Group();
  pathGroup.add(ribbonMesh);
  pathGroup.add(coreLine);
  pathGroup.userData = { texture: texture };

  navPathLine = pathGroup;
  scene.add(navPathLine);

  // Smooth entrance fade via GSAP
  gsap.from(ribbonMat, { opacity: 0, duration: 0.45, ease: "power2.out" });

  createTargetRing(activeTargetPoi.pos, activeTargetPoi.color || 0x10b981);

  // Update Route Metrics HUD
  const routeMetricsEl = document.getElementById('route-metrics');
  if (routeMetricsEl && currentNavSmoothPoints.length > 1) {
    let dist = 0;
    for (let i = 0; i < currentNavSmoothPoints.length - 1; i++) {
      dist += currentNavSmoothPoints[i].distanceTo(currentNavSmoothPoints[i + 1]);
    }
    const secs = Math.max(2, Math.round(dist / 1.4));
    routeMetricsEl.textContent = `${dist.toFixed(1)}m • ~${secs}s walk`;
  }
}

// UI Elements for POI & Dock
const poiModal = document.getElementById('poi-modal');
const poiTitle = document.getElementById('poi-title');
const poiDesc = document.getElementById('poi-desc');
const poiBadge = document.getElementById('poi-badge');
const poiCoords = document.getElementById('poi-coords');
const poiDist = document.getElementById('poi-dist');
const poiWalkTime = document.getElementById('poi-walk-time');
const poiCloseBtn = document.getElementById('poi-close-btn');
const btnPoiNav = document.getElementById('btn-poi-navigate');
const btnPoiFly = document.getElementById('btn-poi-fly');
const activeRouteBanner = document.getElementById('active-route-banner');
const routeTargetName = document.getElementById('route-target-name');
const btnClearRoute = document.getElementById('btn-clear-route');
const navToast = document.getElementById('nav-toast');
let destinationReachedTimeout = null;

function handleDestinationReached() {
  if (!activeTargetPoi) return;

  // 1. Close POI inspection card modal immediately upon arrival
  if (poiModal) poiModal.style.display = 'none';

  // 2. Display destination toast and auto-dismiss after 3.5 seconds
  if (navToast) {
    navToast.style.display = 'block';
    if (destinationReachedTimeout) clearTimeout(destinationReachedTimeout);
    destinationReachedTimeout = setTimeout(() => {
      if (navToast) navToast.style.display = 'none';
    }, 3500);
  }

  // 3. Cleanly clear the active 3D navigation route line, pulsing target ring, and route banner
  if (navPathLine) {
    scene.remove(navPathLine);
    navPathLine.traverse((child) => {
      if (child.geometry) child.geometry.dispose();
      if (child.material) child.material.dispose();
    });
    navPathLine = null;
  }
  if (targetPulsingRing) {
    scene.remove(targetPulsingRing);
    targetPulsingRing.traverse((child) => {
      if (child.geometry) child.geometry.dispose();
      if (child.material) child.material.dispose();
    });
    targetPulsingRing = null;
  }
  currentNavSmoothPoints = [];
  if (activeRouteBanner) activeRouteBanner.style.display = 'none';

  // 4. Remove active card highlight in left dock
  document.querySelectorAll('.waypoint-card').forEach((card) => card.classList.remove('active-target'));

  // 5. Reset target and restore pin visibility
  activeTargetPoi = null;
  const q = (mapsSearchInput?.value || '').trim().toLowerCase();
  poiGroups.forEach((g) => {
    if (q) {
      const p = g.userData?.poi;
      const match = p && ((p.title || '').toLowerCase().includes(q) || (p.badge || '').toLowerCase().includes(q) || p.id.toLowerCase().includes(q));
      g.visible = Boolean(match);
    } else {
      g.visible = pinsVisible;
    }
  });
}

function selectPoi(poiId) {
  const activePois = ENV_POIS[currentEnv] || ENV_POIS.studio;
  const poi = activePois.find((p) => p.id === poiId);
  if (!poi) return;

  activeTargetPoi = poi;
  if (poiTitle) poiTitle.textContent = poi.title;
  if (poiDesc) poiDesc.textContent = poi.desc;
  if (poiBadge) poiBadge.textContent = poi.badge;
  if (poiCoords) poiCoords.textContent = `X: ${poi.pos.x.toFixed(1)}, Z: ${poi.pos.z.toFixed(1)}`;

  const dist = camera.position.distanceTo(poi.pos);
  if (poiDist) poiDist.textContent = `${dist.toFixed(1)}m`;
  if (poiWalkTime) {
    const walkSecs = Math.max(3, Math.ceil(dist / 1.1));
    poiWalkTime.textContent = `~${walkSecs} sec`;
  }

  if (poiModal) poiModal.style.display = 'block';

  // Highlight active pin: ensure target pin is illuminated while navigating
  poiGroups.forEach((g) => {
    if (g.userData && g.userData.poi && g.userData.poi.id === poiId) {
      g.visible = true;
    } else if (!pinsVisible) {
      const q = (mapsSearchInput?.value || '').trim().toLowerCase();
      const poiItem = g.userData?.poi;
      const match = q && poiItem && (
        (poiItem.title || '').toLowerCase().includes(q) ||
        (poiItem.badge || '').toLowerCase().includes(q) ||
        poiItem.id.toLowerCase().includes(q)
      );
      g.visible = Boolean(match);
    }
  });

  // Update Left Dock Active Card
  document.querySelectorAll('.waypoint-card').forEach((card) => {
    if (card.getAttribute('data-poi') === poiId) {
      card.classList.add('active-target');
    } else {
      card.classList.remove('active-target');
    }
  });

  if (activeRouteBanner) {
    activeRouteBanner.style.display = 'flex';
    if (routeTargetName) routeTargetName.textContent = poi.title;
  }

  updateNavigationPath();
}

function clearNavigation() {
  activeTargetPoi = null;
  currentNavSmoothPoints = [];
  if (navPathLine) {
    scene.remove(navPathLine);
    navPathLine.traverse((child) => {
      if (child.geometry) child.geometry.dispose();
      if (child.material) child.material.dispose();
    });
    navPathLine = null;
  }
  if (targetPulsingRing) {
    scene.remove(targetPulsingRing);
    targetPulsingRing.traverse((child) => {
      if (child.geometry) child.geometry.dispose();
      if (child.material) child.material.dispose();
    });
    targetPulsingRing = null;
  }
  if (poiModal) poiModal.style.display = 'none';
  if (activeRouteBanner) activeRouteBanner.style.display = 'none';
  if (navToast) navToast.style.display = 'none';

  document.querySelectorAll('.waypoint-card').forEach((card) => card.classList.remove('active-target'));

  // Reset pin visibility to match master toggle state or active search
  const q = (mapsSearchInput?.value || '').trim().toLowerCase();
  poiGroups.forEach((g) => {
    if (q) {
      const p = g.userData?.poi;
      const match = p && ((p.title || '').toLowerCase().includes(q) || (p.badge || '').toLowerCase().includes(q) || p.id.toLowerCase().includes(q));
      g.visible = Boolean(match);
    } else {
      g.visible = pinsVisible;
    }
  });
}

// Initial Left Dock Click & Double-Click Listeners (if pre-rendered)
document.querySelectorAll('.waypoint-card').forEach((card) => {
  card.addEventListener('click', (e) => {
    e.stopPropagation();
    const poiId = card.getAttribute('data-poi');
    if (poiId) selectPoi(poiId);
  });
  card.addEventListener('dblclick', (e) => {
    e.stopPropagation();
    const poiId = card.getAttribute('data-poi');
    const activePois = ENV_POIS[currentEnv] || ENV_POIS.studio;
    const poi = activePois.find((p) => p.id === poiId);
    if (poi) flyToPoi(poi, 1.8);
  });
});

// Google Maps Indoor Search Controller (Slide 3: Search for a room or item)
const mapsSearchInput = document.getElementById('maps-search-input');
const btnClearSearch = document.getElementById('btn-clear-search');

function filterWaypoints(query) {
  const q = (query || '').trim().toLowerCase();
  if (btnClearSearch) btnClearSearch.style.display = q ? 'block' : 'none';

  let firstMatchId = null;

  document.querySelectorAll('.waypoint-card').forEach((card) => {
    const title = (card.querySelector('.wp-title')?.textContent || '').toLowerCase();
    const tag = (card.querySelector('.wp-tag')?.textContent || '').toLowerCase();
    const poiId = card.getAttribute('data-poi') || '';
    const match = !q || title.includes(q) || tag.includes(q) || poiId.toLowerCase().includes(q);
    card.classList.toggle('search-hidden', !match);
    if (match && !firstMatchId) firstMatchId = poiId;
  });

  // Dynamically filter 3D pin markers in the 3D scene
  // REQUIREMENT 1: Search bar dynamically illuminates matching 3D pins even if pinsVisible === false!
  poiGroups.forEach((g) => {
    const poi = g.userData?.poi;
    if (!poi) return;
    const title = (poi.title || '').toLowerCase();
    const badge = (poi.badge || '').toLowerCase();
    const match = !q || title.includes(q) || badge.includes(q) || poi.id.toLowerCase().includes(q);
    if (activeTargetPoi && poi.id === activeTargetPoi.id) {
      g.visible = true;
    } else if (q) {
      g.visible = match;
    } else {
      g.visible = pinsVisible;
    }
  });

  return firstMatchId;
}

if (mapsSearchInput) {
  mapsSearchInput.addEventListener('input', (e) => {
    filterWaypoints(e.target.value);
  });

  mapsSearchInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      const firstId = filterWaypoints(mapsSearchInput.value);
      if (firstId) {
        selectPoi(firstId);
        const activePois = ENV_POIS[currentEnv] || ENV_POIS.studio;
        const p = activePois.find((x) => x.id === firstId);
        if (p) camera.lookAt(p.pos.x, EYE_HEIGHT, p.pos.z);
        mapsSearchInput.blur();
      }
    }
  });
}

if (btnClearSearch) {
  btnClearSearch.addEventListener('click', (e) => {
    e.stopPropagation();
    if (mapsSearchInput) {
      mapsSearchInput.value = '';
      filterWaypoints('');
      mapsSearchInput.focus();
    }
  });
}

if (btnClearRoute) {
  btnClearRoute.addEventListener('click', (e) => {
    e.stopPropagation();
    clearNavigation();
  });
}

if (poiCloseBtn) {
  poiCloseBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    if (poiModal) poiModal.style.display = 'none';
  });
}

if (btnPoiNav) {
  btnPoiNav.addEventListener('click', (e) => {
    e.stopPropagation();
    if (!activeTargetPoi) return;
    updateNavigationPath();
    if (poiModal) poiModal.style.display = 'none';

    // Smooth camera look-at towards path start with GSAP
    if (currentNavSmoothPoints.length > 2) {
      const nextPt = currentNavSmoothPoints[1];
      const lookTarget = new THREE.Vector3(nextPt.x, EYE_HEIGHT, nextPt.z);
      gsap.to(camera.position, {
        duration: 0.7,
        ease: "power2.out",
        onUpdate: () => {
          camera.lookAt(lookTarget);
        }
      });
    }
  });
}

if (btnPoiFly) {
  btnPoiFly.addEventListener('click', (e) => {
    e.stopPropagation();
    if (!activeTargetPoi) return;
    if (poiModal) poiModal.style.display = 'none';
    flyToPoi(activeTargetPoi, 1.8);
  });
}

// Raycaster for Clicking 3D Pins in World (Active when pins are visible)
const raycaster = new THREE.Raycaster();
const mouse = new THREE.Vector2();

window.addEventListener('click', (event) => {
  if (pointerControls.isLocked) return;

  // Don't re-lock if user clicked inside floating UI panels, header, dock, minimap or modals
  const isUI = event.target.closest('#command-header, #waypoint-dock, #minimap-container, #bottom-hud, #poi-modal, #help-modal, #blocker, #scene-loader, #cinematic-banner');
  if (isUI) return;

  mouse.x = (event.clientX / window.innerWidth) * 2 - 1;
  mouse.y = -(event.clientY / window.innerHeight) * 2 + 1;

  raycaster.setFromCamera(mouse, camera);
  const visibleClickables = poiClickableMeshes.filter((m) => m.parent && m.parent.visible);
  const intersects = raycaster.intersectObjects(visibleClickables);

  if (intersects.length > 0) {
    const poiId = intersects[0].object.userData.poiId;
    if (poiId) selectPoi(poiId);
  } else if (hasEnteredTwin && currentMode === 'walk') {
    pointerControls.lock();
  }
});

// ==========================================
// 8. 📡 HOLOGRAPHIC 2D MINIMAP RADAR
// ==========================================
const minimapCanvas = document.getElementById('minimap');
const ctx = minimapCanvas ? minimapCanvas.getContext('2d') : null;
const radarStatusEl = document.querySelector('.radar-scale');
const MM_SIZE = 180;
const MM_SCALE = MM_SIZE / ROOM_SIZE;
let radarPulsePhase = 0;

function updateMinimap() {
  if (!ctx) return;
  ctx.clearRect(0, 0, MM_SIZE, MM_SIZE);

  radarPulsePhase += 0.035;

  // 1. Deep Obsidian Tactical Radar Background
  const bgGrad = ctx.createRadialGradient(MM_SIZE / 2, MM_SIZE / 2, 8, MM_SIZE / 2, MM_SIZE / 2, MM_SIZE / 2);
  bgGrad.addColorStop(0, '#0c101d');
  bgGrad.addColorStop(0.7, '#070912');
  bgGrad.addColorStop(1, '#030408');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, MM_SIZE, MM_SIZE);

  // 2. Subtle Tactical Grid Crosshatch
  ctx.strokeStyle = 'rgba(59, 130, 246, 0.06)';
  ctx.lineWidth = 1;
  const gridStep = 30;
  for (let x = gridStep; x < MM_SIZE; x += gridStep) {
    ctx.beginPath();
    ctx.moveTo(x, 0); ctx.lineTo(x, MM_SIZE);
    ctx.stroke();
  }
  for (let y = gridStep; y < MM_SIZE; y += gridStep) {
    ctx.beginPath();
    ctx.moveTo(0, y); ctx.lineTo(MM_SIZE, y);
    ctx.stroke();
  }

  // 3. Concentric Metric Range Rings (1.5m, 3.0m, 4.5m)
  const ringDistances = [
    { r: 27, label: '1.5M' },
    { r: 54, label: '3.0M' },
    { r: 81, label: '4.5M' }
  ];

  ringDistances.forEach((ring) => {
    ctx.strokeStyle = 'rgba(59, 130, 246, 0.14)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(MM_SIZE / 2, MM_SIZE / 2, ring.r, 0, Math.PI * 2);
    ctx.stroke();

    // Metric Distance Callout
    ctx.fillStyle = 'rgba(59, 130, 246, 0.4)';
    ctx.font = '600 7px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(ring.label, MM_SIZE / 2, (MM_SIZE / 2) - ring.r + 5);
  });

  // 4. Center Crosshair Lines
  ctx.strokeStyle = 'rgba(59, 130, 246, 0.15)';
  ctx.beginPath();
  ctx.moveTo(MM_SIZE / 2, 0); ctx.lineTo(MM_SIZE / 2, MM_SIZE);
  ctx.moveTo(0, MM_SIZE / 2); ctx.lineTo(MM_SIZE, MM_SIZE / 2);
  ctx.stroke();

  // 5. Compass Cardinal Ticks (N, S, E, W)
  ctx.font = '700 8px "JetBrains Mono", monospace';
  ctx.fillStyle = '#60a5fa';
  ctx.textAlign = 'center';
  ctx.fillText('N', MM_SIZE / 2, 9);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.25)';
  ctx.fillText('S', MM_SIZE / 2, MM_SIZE - 4);
  ctx.fillText('W', 7, MM_SIZE / 2 + 3);
  ctx.fillText('E', MM_SIZE - 7, MM_SIZE / 2 + 3);

  // 6. Tactical Room Perimeter Boundary Box & Corner Brackets
  ctx.strokeStyle = 'rgba(59, 130, 246, 0.2)';
  ctx.lineWidth = 1;
  const pad = 10;
  ctx.strokeRect(pad, pad, MM_SIZE - pad * 2, MM_SIZE - pad * 2);

  ctx.strokeStyle = '#3b82f6';
  ctx.lineWidth = 1.5;
  const clen = 8;
  // Top-left
  ctx.beginPath(); ctx.moveTo(pad, pad + clen); ctx.lineTo(pad, pad); ctx.lineTo(pad + clen, pad); ctx.stroke();
  // Top-right
  ctx.beginPath(); ctx.moveTo(MM_SIZE - pad - clen, pad); ctx.lineTo(MM_SIZE - pad, pad); ctx.lineTo(MM_SIZE - pad, pad + clen); ctx.stroke();
  // Bottom-left
  ctx.beginPath(); ctx.moveTo(pad, MM_SIZE - pad - clen); ctx.lineTo(pad, MM_SIZE - pad); ctx.lineTo(pad + clen, MM_SIZE - pad); ctx.stroke();
  // Bottom-right
  ctx.beginPath(); ctx.moveTo(MM_SIZE - pad - clen, MM_SIZE - pad); ctx.lineTo(MM_SIZE - pad, MM_SIZE - pad); ctx.lineTo(MM_SIZE - pad, MM_SIZE - pad - clen); ctx.stroke();

  // 6b. Tactical Obstacle Footprints on Minimap
  const envObs = ENV_OBSTACLES[currentEnv] || [];
  envObs.forEach((o) => {
    const ox1 = (o.minX + ROOM_SIZE / 2) * MM_SCALE;
    const oz1 = (o.minZ + ROOM_SIZE / 2) * MM_SCALE;
    const ow = (o.maxX - o.minX) * MM_SCALE;
    const oh = (o.maxZ - o.minZ) * MM_SCALE;

    ctx.fillStyle = collisionEnabled ? 'rgba(239, 68, 68, 0.12)' : 'rgba(148, 163, 184, 0.08)';
    ctx.fillRect(ox1, oz1, ow, oh);
    ctx.strokeStyle = collisionEnabled ? 'rgba(239, 68, 68, 0.35)' : 'rgba(148, 163, 184, 0.2)';
    ctx.lineWidth = 1;
    ctx.strokeRect(ox1, oz1, ow, oh);

    // Micro name label
    ctx.fillStyle = collisionEnabled ? 'rgba(239, 68, 68, 0.55)' : 'rgba(148, 163, 184, 0.4)';
    ctx.font = '600 6px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(o.name.toUpperCase(), ox1 + ow / 2, oz1 + oh / 2);
  });

  // 7. POI BLIPS (RULE: HIDDEN WHEN PINS ARE OFF, UNLESS IT IS THE ACTIVE TARGET OR SEARCH MATCH)
  const activePois = ENV_POIS[currentEnv] || ENV_POIS.studio;
  const q = (mapsSearchInput?.value || '').trim().toLowerCase();
  activePois.forEach((poi) => {
    const isTarget = activeTargetPoi && activeTargetPoi.id === poi.id;
    const isSearchMatch = Boolean(
      q && (
        (poi.title || '').toLowerCase().includes(q) ||
        (poi.badge || '').toLowerCase().includes(q) ||
        poi.id.toLowerCase().includes(q)
      )
    );

    // Strict requirement: If pins are OFF and this is NOT active target and NOT matching search, do NOT draw it!
    if (!pinsVisible && !isTarget && !isSearchMatch) return;

    const lx = (poi.pos.x + ROOM_SIZE / 2) * MM_SCALE;
    const lz = (poi.pos.z + ROOM_SIZE / 2) * MM_SCALE;
    const colorHex = `#${poi.color.toString(16).padStart(6, '0')}`;

    if (isTarget) {
      // Pulsing animated Target Lock reticle
      const targetPulse = Math.sin(radarPulsePhase * 3) * 2;
      ctx.strokeStyle = '#10b981';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(lx, lz, 8 + targetPulse, 0, Math.PI * 2);
      ctx.stroke();

      // Outer targeting brackets
      ctx.strokeStyle = 'rgba(16, 185, 129, 0.6)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(lx, lz, 13 + targetPulse, 0, Math.PI * 2);
      ctx.stroke();

      // Core Target Dot
      ctx.fillStyle = '#10b981';
      ctx.beginPath();
      ctx.arc(lx, lz, 4, 0, Math.PI * 2);
      ctx.fill();

      // Micro Distance Callout Tag
      const dist = camera.position.distanceTo(poi.pos);
      ctx.fillStyle = 'rgba(7, 10, 18, 0.9)';
      ctx.fillRect(lx - 20, lz - 17, 40, 11);
      ctx.strokeStyle = '#10b981';
      ctx.lineWidth = 1;
      ctx.strokeRect(lx - 20, lz - 17, 40, 11);

      ctx.fillStyle = '#10b981';
      ctx.font = '700 7px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`${dist.toFixed(1)}m`, lx, lz - 12);
    } else {
      // Standard POI Diamond (Rendered ONLY when pins are toggled ON)
      ctx.save();
      ctx.translate(lx, lz);
      ctx.rotate(Math.PI / 4);

      ctx.fillStyle = colorHex;
      ctx.shadowColor = colorHex;
      ctx.shadowBlur = 6;
      ctx.fillRect(-3, -3, 6, 6);
      ctx.restore();

      // Micro Tag above blip
      ctx.fillStyle = 'rgba(255, 255, 255, 0.7)';
      ctx.font = '700 6.5px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillText(poi.id.toUpperCase(), lx, lz - 7);
    }
  });

  const px = (camera.position.x + ROOM_SIZE / 2) * MM_SCALE;
  const pz = (camera.position.z + ROOM_SIZE / 2) * MM_SCALE;

  // 8. Animated Active Navigation Route on Minimap
  if (activeTargetPoi) {
    const tx = (activeTargetPoi.pos.x + ROOM_SIZE / 2) * MM_SCALE;
    const tz = (activeTargetPoi.pos.z + ROOM_SIZE / 2) * MM_SCALE;

    if (currentNavSmoothPoints && currentNavSmoothPoints.length > 1) {
      // Draw exact A* obstacle-avoiding smooth route on Minimap
      ctx.strokeStyle = '#10b981';
      ctx.lineWidth = 2.5;
      ctx.setLineDash([5, 4]);
      ctx.lineDashOffset = -radarPulsePhase * 15;
      ctx.shadowColor = '#10b981';
      ctx.shadowBlur = 6;
      ctx.beginPath();
      currentNavSmoothPoints.forEach((pt, idx) => {
        const mx = (pt.x + ROOM_SIZE / 2) * MM_SCALE;
        const mz = (pt.z + ROOM_SIZE / 2) * MM_SCALE;
        if (idx === 0) ctx.moveTo(mx, mz);
        else ctx.lineTo(mx, mz);
      });
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.shadowBlur = 0;

      // Traveling Energy Pulse along the smooth path
      const travelIdx = Math.floor(((radarPulsePhase * 0.8) % 1) * (currentNavSmoothPoints.length - 1));
      const ptPulse = currentNavSmoothPoints[travelIdx];
      if (ptPulse) {
        const pulseX = (ptPulse.x + ROOM_SIZE / 2) * MM_SCALE;
        const pulseY = (ptPulse.z + ROOM_SIZE / 2) * MM_SCALE;
        ctx.fillStyle = '#ffffff';
        ctx.shadowColor = '#10b981';
        ctx.shadowBlur = 8;
        ctx.beginPath();
        ctx.arc(pulseX, pulseY, 2.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.shadowBlur = 0;
      }
    } else {
      // Fallback straight line
      ctx.strokeStyle = '#10b981';
      ctx.lineWidth = 2;
      ctx.setLineDash([5, 4]);
      ctx.lineDashOffset = -radarPulsePhase * 15;
      ctx.beginPath();
      ctx.moveTo(px, pz);
      ctx.lineTo(tx, tz);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Off-screen edge pointer arrow with distance callout
    const edgeMargin = 14;
    const isTargetOffscreen = tx < edgeMargin || tx > MM_SIZE - edgeMargin || tz < edgeMargin || tz > MM_SIZE - edgeMargin;
    if (isTargetOffscreen) {
      const angleToTarget = Math.atan2(tz - pz, tx - px);
      const edgeRadius = (MM_SIZE / 2) - 13;
      const arrowX = (MM_SIZE / 2) + Math.cos(angleToTarget) * edgeRadius;
      const arrowY = (MM_SIZE / 2) + Math.sin(angleToTarget) * edgeRadius;

      ctx.save();
      ctx.translate(arrowX, arrowY);
      ctx.rotate(angleToTarget);
      ctx.fillStyle = '#10b981';
      ctx.shadowColor = '#10b981';
      ctx.shadowBlur = 8;
      ctx.beginPath();
      ctx.moveTo(8, 0);
      ctx.lineTo(-6, -4.5);
      ctx.lineTo(-2, 0);
      ctx.lineTo(-6, 4.5);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
  }

  // 9. Player Realistic FOV Vision Cone (Accurately aligned with 2D radar axes)
  const dir = new THREE.Vector3();
  camera.getWorldDirection(dir);
  const fovAngle = Math.atan2(dir.z, dir.x);

  const fovRadius = 32;
  const fovSpread = 0.52; // ~60 degree viewing cone (±30 deg)
  const coneGrad = ctx.createRadialGradient(px, pz, 2, px, pz, fovRadius);
  coneGrad.addColorStop(0, 'rgba(59, 130, 246, 0.45)');
  coneGrad.addColorStop(0.5, 'rgba(59, 130, 246, 0.15)');
  coneGrad.addColorStop(1, 'rgba(59, 130, 246, 0.0)');

  ctx.fillStyle = coneGrad;
  ctx.beginPath();
  ctx.moveTo(px, pz);
  ctx.arc(px, pz, fovRadius, fovAngle - fovSpread, fovAngle + fovSpread);
  ctx.closePath();
  ctx.fill();

  // Fine Peripheral Sightline Rays
  ctx.strokeStyle = 'rgba(59, 130, 246, 0.35)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(px, pz);
  ctx.lineTo(px + Math.cos(fovAngle - fovSpread) * fovRadius, pz + Math.sin(fovAngle - fovSpread) * fovRadius);
  ctx.moveTo(px, pz);
  ctx.lineTo(px + Math.cos(fovAngle + fovSpread) * fovRadius, pz + Math.sin(fovAngle + fovSpread) * fovRadius);
  ctx.stroke();

  // 10. Player Delta Fighter Chevron (Rotates with Player Heading)
  ctx.save();
  ctx.translate(px, pz);
  ctx.rotate(fovAngle);

  // Outer Delta Chevron (nose points forward along +X in local space)
  ctx.fillStyle = '#3b82f6';
  ctx.shadowColor = '#3b82f6';
  ctx.shadowBlur = 8;
  ctx.beginPath();
  ctx.moveTo(7, 0); // nose pointing forward along view direction
  ctx.lineTo(-5, -4.5);
  ctx.lineTo(-2.5, 0);
  ctx.lineTo(-5, 4.5);
  ctx.closePath();
  ctx.fill();

  // Inner White Core
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(0, 0, 1.8, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // 11. Dynamic Radar Header Status Text
  if (radarStatusEl) {
    if (activeTargetPoi) {
      radarStatusEl.innerHTML = `<span style="color:#10b981;font-weight:700;">ROUTE ACTIVE</span>`;
    } else if (pinsVisible) {
      radarStatusEl.innerHTML = `<span style="color:#60a5fa;font-weight:700;">LANDMARKS</span>`;
    } else {
      radarStatusEl.innerHTML = `<span style="color:var(--text-dim);">1:1 SCALE</span>`;
    }
  }
}

// Interactive Clickable Minimap: Click on Radar to Select Waypoints
if (minimapCanvas) {
  minimapCanvas.addEventListener('click', (e) => {
    e.stopPropagation();
    const rect = minimapCanvas.getBoundingClientRect();
    const clickX = e.clientX - rect.left;
    const clickY = e.clientY - rect.top;

    const activePois = ENV_POIS[currentEnv] || ENV_POIS.studio;
    for (const poi of activePois) {
      const lx = (poi.pos.x + ROOM_SIZE / 2) * MM_SCALE;
      const lz = (poi.pos.z + ROOM_SIZE / 2) * MM_SCALE;
      const dist = Math.hypot(clickX - lx, clickY - lz);
      if (dist < 18) {
        selectPoi(poi.id);
        return;
      }
    }
  });
}

// ==========================================
// 8.5 🎬 CINEMATIC DRONE TOUR SYSTEM
// ==========================================
let isTourActive = false;
let tourProgress = 0;
let tourCurve = null;

const TOUR_PATHS = {
  studio: [
    new THREE.Vector3(0, 1.8, 3.8),
    new THREE.Vector3(1.5, 1.7, 2.2),
    new THREE.Vector3(1.0, 1.3, 0.4),
    new THREE.Vector3(0.0, 1.4, -0.4),
    new THREE.Vector3(-1.4, 1.6, -0.8),
    new THREE.Vector3(-1.6, 2.0, 1.5),
    new THREE.Vector3(-0.6, 2.2, 3.2),
    new THREE.Vector3(0, 1.8, 3.8)
  ],
  atrium: [
    new THREE.Vector3(0, 2.2, 3.6),
    new THREE.Vector3(2.2, 2.0, 1.8),
    new THREE.Vector3(1.6, 1.5, -0.4),
    new THREE.Vector3(0.0, 1.3, -1.5),
    new THREE.Vector3(-2.0, 1.7, -0.6),
    new THREE.Vector3(-2.2, 2.2, 1.8),
    new THREE.Vector3(-0.5, 2.6, 3.2),
    new THREE.Vector3(0, 2.2, 3.6)
  ],
  garden: [
    new THREE.Vector3(0.2, 2.4, 3.8),
    new THREE.Vector3(2.0, 2.0, 2.0),
    new THREE.Vector3(1.5, 1.6, 0.2),
    new THREE.Vector3(0.2, 1.4, -0.5),
    new THREE.Vector3(-2.0, 1.7, -1.2),
    new THREE.Vector3(-1.8, 2.2, 1.5),
    new THREE.Vector3(-0.2, 2.6, 3.2),
    new THREE.Vector3(0.2, 2.4, 3.8)
  ]
};

function getTourCurveForEnv(envKey) {
  const points = TOUR_PATHS[envKey] || TOUR_PATHS.studio;
  return new THREE.CatmullRomCurve3(points, true, 'centripetal');
}

function startCinematicTour() {
  isTourActive = true;
  tourProgress = 0;
  tourCurve = getTourCurveForEnv(currentEnv);

  if (cinematicBanner) cinematicBanner.style.display = 'flex';
  if (btnTour) btnTour.classList.add('active');
  if (modeLabel) modeLabel.textContent = 'CINEMATIC DRONE TOUR';

  pointerControls.unlock();
  if (blocker) blocker.style.display = 'none';
  if (crosshair) crosshair.style.opacity = '0';
  orbitControls.enabled = false;
}

function stopCinematicTour() {
  if (!isTourActive) return;
  isTourActive = false;
  if (cinematicBanner) cinematicBanner.style.display = 'none';
  if (btnTour) btnTour.classList.remove('active');
  if (modeLabel) modeLabel.textContent = currentMode === 'dollhouse' ? 'DOLLHOUSE (ORBIT)' : 'WALK (1ST PERSON)';

  if (currentMode === 'walk') {
    if (crosshair) crosshair.style.opacity = '1';
    pointerControls.lock();
  } else {
    orbitControls.enabled = true;
  }
}

function toggleCinematicTour() {
  if (isTourActive) {
    stopCinematicTour();
  } else {
    startCinematicTour();
  }
}

if (btnTour) {
  btnTour.addEventListener('click', (e) => {
    e.stopPropagation();
    toggleCinematicTour();
  });
}

if (btnStopTour) {
  btnStopTour.addEventListener('click', (e) => {
    e.stopPropagation();
    stopCinematicTour();
  });
}

// ==========================================
// 9. ANIMATION LOOP & LIVE TELEMETRY
// ==========================================
const clock = new THREE.Clock();
const walkSpeed = 3.5;
const smoothVelocity = new THREE.Vector2(0, 0);
let bobTimer = 0;
let pulseTimer = 0;

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

function animate() {
  requestAnimationFrame(animate);

  const delta = clock.getDelta();
  pulseTimer += delta * 2.5;

  // Animate Holographic Laser Scan Plane if active
  if (hologramGroup && hologramGroup.visible && scanPlane) {
    scanPlane.position.y = 0.2 + (Math.sin(pulseTimer * 1.2) + 1) * 1.3;
  }

  // Pulse POI Target Rings & Gentle Floating Bob on 3D Google Maps Pins
  poiGroups.forEach((g) => {
    if (g.visible) {
      if (g.userData.ring) {
        const scale = 1 + Math.sin(pulseTimer) * 0.15;
        g.userData.ring.scale.set(scale, scale, 1);
      }
      if (g.userData.sprite) {
        const idx = g.userData.index || 0;
        const bob = Math.sin(pulseTimer * 1.8 + idx) * 0.04;
        g.userData.sprite.position.y = (g.userData.baseY || 0.05) + bob;
      }
    }
  });

  // Update Dynamic Distances in Waypoint Dock
  const currentPois = ENV_POIS[currentEnv] || ENV_POIS.studio;
  currentPois.forEach((poi) => {
    const distEl = document.querySelector(`[data-dist="${poi.id}"]`);
    if (distEl) {
      const d = camera.position.distanceTo(poi.pos);
      distEl.textContent = `${d.toFixed(1)}m`;
    }
  });

  // Animate AR Floor Ribbon (smooth gliding chevrons towards target)
  if (navPathLine && navPathLine.userData && navPathLine.userData.texture) {
    navPathLine.userData.texture.offset.x -= delta * 0.9;
  }

  // Gentle high-tech radar scanner rotation on Target Ring
  if (targetPulsingRing) {
    targetPulsingRing.rotation.y += delta * 0.4;
  }

  // Dynamic A* Path Recomputation while navigating and moving
  if (activeTargetPoi) {
    const isNavMoving = moveState.forward || moveState.backward || moveState.left || moveState.right;
    const now = performance.now();
    if (isNavMoving && now - lastNavPathUpdateTime > 350) {
      lastNavPathUpdateTime = now;
      updateNavigationPath();
    }
  }

  // Active Target Tracking & Requirement 5: Auto-dismiss popups on arrival (< 1.0m)
  if (activeTargetPoi) {
    const dist = camera.position.distanceTo(activeTargetPoi.pos);
    if (poiDist) poiDist.textContent = `${dist.toFixed(1)}m`;
    if (poiWalkTime) {
      const walkSecs = Math.max(3, Math.ceil(dist / 1.1));
      poiWalkTime.textContent = `~${walkSecs} sec`;
    }

    if (dist < 1.0) {
      handleDestinationReached();
    }
  }

  // Cinematic Drone Flythrough vs Game-Engine Character Movement
  if (isTourActive && tourCurve) {
    tourProgress += delta * 0.035; // ~28s continuous scenic loop
    const t = tourProgress % 1.0;
    const currentPoint = tourCurve.getPoint(t);
    const lookAheadPoint = tourCurve.getPoint((t + 0.03) % 1.0);

    camera.position.copy(currentPoint);
    camera.lookAt(lookAheadPoint);

    // Dynamic FOV for sweeping drone cinematography
    camera.fov += (72 - camera.fov) * (1 - Math.exp(-6 * delta));
    camera.updateProjectionMatrix();
  } else if (currentMode === 'walk' && pointerControls.isLocked && !isCameraTransitioning) {
    const isMoving = moveState.forward || moveState.backward || moveState.left || moveState.right;
    const currentSpeed = moveState.sprint ? 6.8 : walkSpeed;

    // Direct, responsive character displacement
    let forwardInput = 0;
    if (moveState.forward) forwardInput += 1;
    if (moveState.backward) forwardInput -= 1;

    let strafeInput = 0;
    if (moveState.right) strafeInput += 1;
    if (moveState.left) strafeInput -= 1;

    const inputLen = Math.hypot(forwardInput, strafeInput);
    let targetForward = 0;
    let targetStrafe = 0;
    if (inputLen > 0) {
      targetForward = (forwardInput / inputLen) * currentSpeed;
      targetStrafe = (strafeInput / inputLen) * currentSpeed;
    }

    // Smooth momentum velocity (x: strafe, y: forward)
    const accelFactor = 1 - Math.exp(-15 * delta);
    smoothVelocity.x += (targetStrafe - smoothVelocity.x) * accelFactor;
    smoothVelocity.y += (targetForward - smoothVelocity.y) * accelFactor;

    // Record previous position for collision test and wall sliding
    const prevPosX = camera.position.x;
    const prevPosZ = camera.position.z;

    // Apply movement to Three.js PointerLockControls
    if (Math.abs(smoothVelocity.y) > 0.001) {
      pointerControls.moveForward(smoothVelocity.y * delta);
    }
    if (Math.abs(smoothVelocity.x) > 0.001) {
      pointerControls.moveRight(smoothVelocity.x * delta);
    }

    // Physical Obstacle Collision & Smooth Wall Sliding (when collisionEnabled is ON)
    if (collisionEnabled) {
      const obstacles = ENV_OBSTACLES[currentEnv] || [];
      const playerRadius = 0.35;

      const isColliding = (px, pz) => {
        for (let i = 0; i < obstacles.length; i++) {
          const o = obstacles[i];
          if (
            px >= o.minX - playerRadius && px <= o.maxX + playerRadius &&
            pz >= o.minZ - playerRadius && pz <= o.maxZ + playerRadius
          ) {
            return true;
          }
        }
        return false;
      };

      if (isColliding(camera.position.x, camera.position.z)) {
        const candX = camera.position.x;
        const candZ = camera.position.z;

        // Try sliding along X axis alone (parallel to Z-wall)
        if (!isColliding(candX, prevPosZ)) {
          camera.position.x = candX;
          camera.position.z = prevPosZ;
        }
        // Try sliding along Z axis alone (parallel to X-wall)
        else if (!isColliding(prevPosX, candZ)) {
          camera.position.x = prevPosX;
          camera.position.z = candZ;
        }
        // Completely blocked on both axes (corner impact)
        else {
          camera.position.x = prevPosX;
          camera.position.z = prevPosZ;
        }
      }
    }

    // Natural head-bobbing when moving
    const activeSpeed = Math.hypot(smoothVelocity.x, smoothVelocity.y);
    if (activeSpeed > 0.2) {
      const bobFreq = moveState.sprint ? 13 : 9;
      bobTimer += delta * bobFreq;
      const bobAmp = moveState.sprint ? 0.04 : 0.022;
      camera.position.y = EYE_HEIGHT + Math.sin(bobTimer) * bobAmp;
    } else {
      camera.position.y += (EYE_HEIGHT - camera.position.y) * 0.15;
    }

    // Dynamic FOV Warp (75° base, 83° sprint warp speed)
    const targetFOV = (moveState.sprint && isMoving) ? 83 : 75;
    camera.fov += (targetFOV - camera.fov) * (1 - Math.exp(-8 * delta));
    camera.updateProjectionMatrix();

    // Boundary constraints
    const LIMIT = (ROOM_SIZE / 2) - 0.5;
    camera.position.x = Math.max(-LIMIT, Math.min(LIMIT, camera.position.x));
    camera.position.z = Math.max(-LIMIT, Math.min(LIMIT, camera.position.z));
  } else if (currentMode === 'dollhouse' && !isCameraTransitioning) {
    orbitControls.update();
  }

  // Update Telemetry Display
  if (coordsLabel) coordsLabel.textContent = `X: ${camera.position.x.toFixed(1)}, Z: ${camera.position.z.toFixed(1)}`;
  if (headingLabel) {
    const dir = new THREE.Vector3();
    camera.getWorldDirection(dir);
    const degrees = Math.round(((Math.atan2(dir.x, -dir.z) * 180 / Math.PI) + 360) % 360);
    const cardinals = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW', 'N'];
    const index = Math.round(degrees / 45) % 8;
    headingLabel.textContent = `${degrees}° ${cardinals[index]}`;
  }

  updateMinimap();

  if (splatViewer && splatViewer.update) {
    splatViewer.update();
  }

  renderer.render(scene, camera);
}

animate();