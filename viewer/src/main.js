import './style.css';
import * as THREE from 'three';
import { PointerLockControls } from 'three/addons/controls/PointerLockControls.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import * as GaussianSplats3D from '@mkkellogg/gaussian-splats-3d';
import { gsap } from 'gsap';
import { NAMMASPACE_POIS } from './data/pois.js';
import {
  ENV_OBSTACLES,
  ROOM_BOUNDARIES,
  INTERIOR_OBJECTS,
  DEFAULT_CLEARANCE,
  POI_APPROACH_POINTS,
  ENVIRONMENT_WALKABLE_BOUNDS,
  isBlocked,
  isPointInAABB,
  snapToWalkable,
  getApproachPoint,
  isInOpenDoorway,
  getNearbyDoorway
} from './data/obstacles.js';
import {
  findAStarPath,
  calculateWalkMetrics
} from './navigation/pathfinder.js';
import {
  createRibbonGeometry,
  getRibbonTexture,
  createTargetRing,
  createNavigationPathGroup,
  createWalkingArrow,
  updatePathAnimation,
  disposePathGroup,
  disposeTargetRing
} from './navigation/pathRenderer.js';
import {
  initSearchUI,
  searchPOIs,
  filterWaypoints as searchUIFilterWaypoints,
  updateRouteMetricsHUD,
  hideRouteBanner
} from './ui/searchUI.js';
import { MinimapRenderer, MINIMAP_STAGES } from './ui/minimapRenderer.js';
import { BlueprintModal } from './ui/blueprintModal.js';
import { getFloorPlan } from './data/floorplans.js';
import { createEnvironmentCollisionMesh, checkPlayerCollision } from './navigation/voxelCollider.js';

// ==========================================
// 1. SCENE & CANVAS SETUP
// ==========================================
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x07080c);

const EYE_HEIGHT = 1.78;
const camera = new THREE.PerspectiveCamera(
  62,
  window.innerWidth / window.innerHeight,
  0.1,
  1000
);
camera.position.set(0, EYE_HEIGHT, 5);

let renderer;
try {
  renderer = new THREE.WebGLRenderer({
    antialias: true,
    powerPreference: 'high-performance'
  });
} catch (e1) {
  try {
    renderer = new THREE.WebGLRenderer({
      antialias: false,
      powerPreference: 'default'
    });
  } catch (e2) {
    renderer = new THREE.WebGLRenderer({
      antialias: false,
      failIfMajorPerformanceCaveat: false
    });
  }
}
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
// 2. CONTROLS & COMPREHENSIVE ENGINE STATE
// ==========================================
let currentMode = 'walk';

const pointerControls = new PointerLockControls(camera, document.body);
scene.add(pointerControls.object);

const orbitControls = new OrbitControls(camera, renderer.domElement);
orbitControls.enableDamping = true;
orbitControls.dampingFactor = 0.05;
orbitControls.enabled = false;

// Locomotion & Drag-to-Look Engine State
let isDraggingLook = false;
let lastLookPos = { x: 0, y: 0 };
const _lookEuler = new THREE.Euler(0, 0, 0, 'YXZ');

// Navigation & Route Guidance State
let activeTargetPoi = null;
let navPathLine = null;
let navWalkingArrow = null;
let targetPulsingRing = null;
let targetRingTween = null;
let currentNavSmoothPoints = [];
let lastNavPathUpdateTime = 0;
let currentFloorElevation = 0.0;

// Proximity Warning & Developer Diagnostics State
let devModeActive = false;
let devWireframeGroup = null;
let proximityHighlightGroup = null;
let activeDoorwayToastTimeout = null;
let currentUnlockedDoorwayId = null;
let blueprintModal = null;
let activeCollisionMesh = null;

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

// Route, Navigation & POI Modal Elements (Top-level declaration for early lifecycle access)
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
const mapsSearchInput = document.getElementById('maps-search-input');
const btnClearSearch = document.getElementById('btn-clear-search');
const btnTogglePins = document.getElementById('btn-toggle-pins');
const minimapCanvas = document.getElementById('minimap');
let destinationReachedTimeout = null;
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
    if (currentMode === 'walk') {
      try { pointerControls.lock(); } catch (err) { }
    }
  });
}

if (blocker) {
  blocker.addEventListener('click', () => {
    if (btnEnter && btnEnter.disabled) return;
    hasEnteredTwin = true;
    if (blocker) blocker.style.display = 'none';
    if (currentMode === 'walk') {
      try { pointerControls.lock(); } catch (err) { }
    }
  });
}

pointerControls.addEventListener('lock', () => {
  hasEnteredTwin = true;
  isDraggingLook = false;
  if (blocker) blocker.style.display = 'none';
  if (crosshair) crosshair.style.opacity = '1';
});

pointerControls.addEventListener('unlock', () => {
  // Never reopen the start menu blocker once entered!
  if (!hasEnteredTwin && currentMode === 'walk' && blocker) {
    blocker.style.display = 'flex';
  }
  if (crosshair) crosshair.style.opacity = '0';
  if (currentMode === 'walk') {
    document.body.style.cursor = 'grab';
  }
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

    const isApt = currentEnv === 'apartment';
    const isMilano = currentEnv === 'milano' || currentEnv === 'nailshop';
    const targetCamPos = isMilano ? { x: -0.2, y: 1.85, z: 1.1 } : (isApt ? { x: 0.3, y: 8.8, z: 9.8 } : { x: 0, y: 7.2, z: 8.5 });
    const lookTarget = isMilano ? new THREE.Vector3(0, 0.8, -0.5) : (isApt ? new THREE.Vector3(0.3, 0.8, 1.5) : new THREE.Vector3(0, 0.8, 0));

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
        try {
          pointerControls.lock();
        } catch (e) {
          console.warn('Pointer lock engage skipped:', e);
        }
      }
    });
  }
}

if (btnWalk) {
  btnWalk.addEventListener('click', () => {
    setMode('walk');
    try {
      pointerControls.lock();
    } catch (e) { }
  });
}
if (btnDollhouse) {
  btnDollhouse.addEventListener('click', () => setMode('dollhouse'));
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

// Fullscreen Toggle
if (btnFullscreen) {
  btnFullscreen.addEventListener('click', () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch(() => { });
    } else {
      document.exitFullscreen().catch(() => { });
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
  if ((event.ctrlKey || event.metaKey) && event.shiftKey && (code === 'KeyE' || key === 'e')) {
    event.preventDefault();
    toggleDeveloperMode();
    return;
  }
  if (!event.ctrlKey && !event.metaKey && !event.shiftKey && (code === 'KeyE' || key === 'e')) {
    if (typeof activeNearbyPortal !== 'undefined' && activeNearbyPortal) {
      event.preventDefault();
      triggerPortalTeleport(activeNearbyPortal);
      return;
    }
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
// 3.6 🖱️ DRAG-TO-LOOK & HYBRID POINTER SYSTEM
// ==========================================
let pointerStartX = 0;
let pointerStartY = 0;
let hasPointerMoved = false;

window.addEventListener('pointerdown', (e) => {
  if (currentMode !== 'walk') return;
  if (e.target?.closest && e.target.closest('#header-bar, #poi-modal, #dock-container, #help-modal, #cinematic-banner, #scene-loader, #blocker, #doorway-toast, #doorway-portal-hud, #portal-fade-overlay, button, input, a, select')) {
    return;
  }
  if (!pointerControls.isLocked) {
    isDraggingLook = true;
    pointerStartX = e.clientX;
    pointerStartY = e.clientY;
    lastLookPos.x = e.clientX;
    lastLookPos.y = e.clientY;
    hasPointerMoved = false;
  }
});

window.addEventListener('pointermove', (e) => {
  if (currentMode !== 'walk') return;
  if (isDraggingLook && !pointerControls.isLocked) {
    const dx = e.clientX - lastLookPos.x;
    const dy = e.clientY - lastLookPos.y;
    lastLookPos.x = e.clientX;
    lastLookPos.y = e.clientY;

    if (Math.hypot(e.clientX - pointerStartX, e.clientY - pointerStartY) > 5) {
      hasPointerMoved = true;
    }

    _lookEuler.setFromQuaternion(camera.quaternion);
    _lookEuler.y -= dx * 0.003;
    _lookEuler.x -= dy * 0.003;
    _lookEuler.x = Math.max(-Math.PI / 2 + 0.05, Math.min(Math.PI / 2 - 0.05, _lookEuler.x));
    camera.quaternion.setFromEuler(_lookEuler);
  }
});

window.addEventListener('pointerup', (e) => {
  if (currentMode !== 'walk') return;
  if (isDraggingLook) {
    isDraggingLook = false;
    const isUI = e.target?.closest ? e.target.closest('#header-bar, #poi-modal, #dock-container, #help-modal, #cinematic-banner, #scene-loader, #blocker, #doorway-toast, #doorway-portal-hud, #portal-fade-overlay, button, input, a, select') : null;
    if (!hasPointerMoved && !isUI) {
      try {
        pointerControls.lock();
      } catch (err) { }
    }
  }
});

window.addEventListener('pointercancel', () => {
  isDraggingLook = false;
});

// ==========================================
// 4. 🔥 DUAL-ENVIRONMENT SPATIAL ENGINE
// ==========================================
const ROOM_SIZE = 20;

// Grounding dark obsidian floor plane (Disabled to prevent synthetic polygon occlusion with real 3D Gaussian splat floors)
const floorGeo = new THREE.PlaneGeometry(ROOM_SIZE, ROOM_SIZE);
const floorMat = new THREE.MeshStandardMaterial({
  color: 0x07080c,
  roughness: 0.35,
  metalness: 0.6
});
const floorMesh = new THREE.Mesh(floorGeo, floorMat);
floorMesh.rotation.x = -Math.PI / 2;
floorMesh.position.y = -0.01;
floorMesh.visible = false;
// scene.add(floorMesh); // Hidden for pure photorealistic 3DGS fidelity without planar slicing artifacts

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
let currentEnv = 'milano';
let currentSplatScale = 1.0;
let streamInterval = null;
let currentProgress = 15;

const ENV_CONFIGS = {
  milano: {
    id: 'milano',
    name: 'Milano Nail Shop',
    path: '/milano.ksplat',
    fallbackPath: '/milano.ksplat',
    sourcePath: 'c:\\Users\\LENOVO\\Downloads\\Milano, Little Nail Shop-compressed-50pct.ply',
    size: '2.48M Splats',
    splatCount: '2,477,578 Splats',
    fidelity: 'Photorealistic 3DGS',
    rotation: { x: Math.PI, y: 0.0873, z: 0 },
    position: { x: 0, y: 0.0, z: 0 },
    scale: { x: 1.0, y: 1.0, z: 1.0 },
    splatScale: 1.0,
    cameraPos: { x: -0.5, y: EYE_HEIGHT, z: 0.2 }
  },
  studio: {
    id: 'studio',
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
    id: 'atrium',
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
    id: 'garden',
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
  },
  apartment: {
    id: 'apartment',
    name: 'Executive Apartment',
    path: '/apartment_clean.ksplat',
    fallbackPath: '/apartment.ksplat',
    size: '1.83M Splats',
    splatCount: '1,834,497 Splats',
    fidelity: 'Photorealistic 3DGS (Lossless 32-bit Float)',
    rotation: { x: Math.PI + 0.04088, y: 0.66323, z: -0.01487 },
    position: { x: -3.627, y: 1.859, z: 2.420 },
    scale: { x: 0.19, y: 0.19, z: 0.19 },
    splatScale: 1.0,
    eyeHeight: 1.60,
    cameraPos: { x: 0.0, y: 1.60, z: 0.5 },
    cameraLook: { x: -3.31, y: 1.40, z: -0.94 },
    splatAlphaRemovalThreshold: 2
  },
  room1: {
    id: 'room1',
    name: 'Master Bedroom',
    path: '/room1.splat',
    fallbackPath: '/room1.ksplat',
    size: '850k Splats',
    splatCount: '850,000 Splats',
    fidelity: 'Photorealistic 3DGS (Raw Uncompressed)',
    rotation: { x: 2.5325, y: 0.1277, z: 0.0402 },
    position: { x: -0.3810, y: 3.3140, z: 0.5710 },
    scale: { x: 1.0, y: 1.0, z: 1.0 },
    splatScale: 1.0,
    eyeHeight: 1.60,
    cameraPos: { x: -0.6, y: 1.60, z: 1.4 },
    cameraLook: { x: 0.1, y: 1.30, z: -0.6 },
    splatAlphaRemovalThreshold: 2
  },
  room2: {
    id: 'room2',
    name: 'Guest Bedroom',
    path: '/room2.splat',
    fallbackPath: '/room2.ksplat',
    size: '850k Splats',
    splatCount: '850,000 Splats',
    fidelity: 'Photorealistic 3DGS (Raw Uncompressed)',
    rotation: { x: 2.7805, y: 0.0271, z: 0.0049 },
    position: { x: -0.8690, y: 4.0210, z: -0.6940 },
    scale: { x: 1.0, y: 1.0, z: 1.0 },
    splatScale: 1.0,
    eyeHeight: 1.60,
    cameraPos: { x: 0.0, y: 1.60, z: -1.6 },
    cameraLook: { x: 0.0, y: 1.25, z: 2.0 },
    splatAlphaRemovalThreshold: 2
  },
  kitchen: {
    id: 'kitchen',
    name: 'Modular Kitchen',
    path: '/kitchen.splat',
    fallbackPath: '/kitchen.ksplat',
    size: '850k Splats',
    splatCount: '850,000 Splats',
    fidelity: 'Photorealistic 3DGS (Raw Uncompressed)',
    rotation: { x: 2.5600, y: 0.0, z: 0.0 },
    position: { x: 0.0, y: 3.5000, z: 0.0 },
    scale: { x: 1.0, y: 1.0, z: 1.0 },
    splatScale: 1.0,
    eyeHeight: 1.60,
    cameraPos: { x: 0.0, y: 1.60, z: 1.5 },
    cameraLook: { x: 0.0, y: 1.20, z: -2.0 },
    splatAlphaRemovalThreshold: 2
  }
};

ENV_CONFIGS['nailshop'] = ENV_CONFIGS.milano;
ENV_CONFIGS['milano_nail_shop'] = ENV_CONFIGS.milano;
ENV_CONFIGS['milano.ply'] = ENV_CONFIGS.milano;
ENV_CONFIGS['/milano.ply'] = ENV_CONFIGS.milano;
ENV_CONFIGS['milano.ksplat'] = ENV_CONFIGS.milano;
ENV_CONFIGS['/milano.ksplat'] = ENV_CONFIGS.milano;
ENV_CONFIGS['Milano, Little Nail Shop-compressed-50pct.ksplat'] = ENV_CONFIGS.milano;
ENV_CONFIGS['/Milano, Little Nail Shop-compressed-50pct.ksplat'] = ENV_CONFIGS.milano;
ENV_CONFIGS['c:\\Users\\LENOVO\\Downloads\\Milano, Little Nail Shop-compressed-50pct.ply'] = ENV_CONFIGS.milano;
ENV_CONFIGS['c:/Users/LENOVO/Downloads/Milano, Little Nail Shop-compressed-50pct.ply'] = ENV_CONFIGS.milano;
ENV_CONFIGS['Milano, Little Nail Shop-compressed-50pct.ply'] = ENV_CONFIGS.milano;
ENV_CONFIGS['/Milano, Little Nail Shop-compressed-50pct.ply'] = ENV_CONFIGS.milano;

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
  ],
  apartment: [
    {
      id: 'apt_hall',
      title: 'Central Living Hall',
      badge: 'HALL',
      desc: 'Central open-plan living and dining hall anchoring all bedrooms, kitchen, and washroom entrances.',
      pos: new THREE.Vector3(0.0, 0.8, 0.5),
      color: 0xf59e0b,
      iconSvg: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"></path><polyline points="9 22 9 12 15 12 15 22"></polyline></svg>'
    },
    {
      id: 'apt_room1',
      title: 'Master Bedroom',
      badge: 'BEDROOM',
      desc: 'Spacious master bedroom with double bed, dressing wardrobe, and natural window lighting.',
      pos: new THREE.Vector3(-3.3, 0.8, -0.9),
      color: 0x3b82f6,
      portalTarget: 'room1',
      portalLabel: 'Enter Master Bedroom',
      iconSvg: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 4v16"></path><path d="M2 8h18a2 2 0 0 1 2 2v10"></path><path d="M2 17h20"></path><path d="M6 8v9"></path></svg>'
    },
    {
      id: 'apt_room2',
      title: 'Guest Bedroom',
      badge: 'BEDROOM',
      desc: 'Comfortable guest bedroom suite situated between Master Bedroom and Modular Kitchen.',
      pos: new THREE.Vector3(-0.4, 0.8, -0.9),
      color: 0x10b981,
      portalTarget: 'room2',
      portalLabel: 'Enter Guest Bedroom',
      iconSvg: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 4v16"></path><path d="M2 8h18a2 2 0 0 1 2 2v10"></path><path d="M2 17h20"></path><path d="M6 8v9"></path></svg>'
    },
    {
      id: 'apt_kitchen',
      title: 'Modular Kitchen',
      badge: 'KITCHEN',
      desc: 'Modern modular kitchen with induction hob, granite prep counter, and storage cabinets.',
      pos: new THREE.Vector3(3.3, 0.8, -0.9),
      color: 0xef4444,
      portalTarget: 'kitchen',
      portalLabel: 'Enter Modular Kitchen',
      iconSvg: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 8h1a4 4 0 0 1 0 8h-1"></path><path d="M2 8h16v9a4 4 0 0 1-4 4H6a4 4 0 0 1-4-4V8z"></path><line x1="6" y1="1" x2="6" y2="4"></line><line x1="10" y1="1" x2="10" y2="4"></line><line x1="14" y1="1" x2="14" y2="4"></line></svg>'
    },
    {
      id: 'apt_dining',
      title: 'Dining Area',
      badge: 'DINING',
      desc: 'Solid wood dining and work table suite with multi-person seating.',
      pos: new THREE.Vector3(0.0, 0.8, 2.8),
      color: 0xf59e0b,
      iconSvg: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="3" width="20" height="14" rx="2" ry="2"></rect><line x1="8" y1="21" x2="16" y2="21"></line><line x1="12" y1="17" x2="12" y2="21"></line></svg>'
    },
    {
      id: 'apt_washroom',
      title: 'Toilet & Washroom',
      badge: 'WASHROOM',
      desc: 'Full-service modern toilet, washroom and shower area with ceramic vanity fixtures.',
      pos: new THREE.Vector3(-2.5, 0.8, 2.0),
      color: 0x06b6d4,
      iconSvg: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 6 6.5 3.5a1.5 1.5 0 0 0-1-.5C4.67 3 4 3.67 4 4.5V17a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V4.5c0-.83-.67-1.5-1.5-1.5-.39 0-.77.16-1.04.43L15 6"></path></svg>'
    }
  ],
  room1: [
    {
      id: 'room1_bed',
      title: 'Master King Bed',
      badge: 'BEDROOM',
      desc: 'King size bed setup with ambient bedside lighting and plush headboard.',
      pos: new THREE.Vector3(0.0, 0.8, -0.5),
      color: 0x3b82f6,
      iconSvg: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 4v16"></path><path d="M2 8h18a2 2 0 0 1 2 2v10"></path><path d="M2 17h20"></path><path d="M6 8v9"></path></svg>'
    },
    {
      id: 'room1_wardrobe',
      title: 'Dressing Wardrobe',
      badge: 'STORAGE',
      desc: 'Spacious full-height wardrobe storage with integrated dressing mirror.',
      pos: new THREE.Vector3(1.2, 0.8, 0.8),
      color: 0x8b5cf6,
      iconSvg: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2"/><line x1="12" y1="3" x2="12" y2="21"/></svg>'
    },
    {
      id: 'room1_window',
      title: 'Master Window Bay',
      badge: 'VIEW',
      desc: 'Natural sunlight window opening with expansive outside views and fresh ventilation.',
      pos: new THREE.Vector3(-1.2, 0.8, -1.0),
      color: 0x10b981,
      iconSvg: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2"/><line x1="3" y1="12" x2="21" y2="12"/><line x1="12" y1="3" x2="12" y2="21"/></svg>'
    },
    {
      id: 'room1_exit',
      title: 'Exit to Living Hall',
      badge: 'PORTAL',
      desc: 'Walk through door to return to the executive apartment living hall.',
      pos: new THREE.Vector3(0.0, 0.8, 2.3),
      color: 0xec4899,
      portalTarget: 'apartment',
      portalLabel: 'Return to Living Hall',
      iconSvg: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4"></path><polyline points="10 17 15 12 10 7"></polyline><line x1="15" y1="12" x2="3" y2="12"></line></svg>'
    }
  ],
  room2: [
    {
      id: 'room2_bed',
      title: 'Guest Twin Bed',
      badge: 'BEDROOM',
      desc: 'Comfortable guest twin bed configuration with soft bedside reading lighting.',
      pos: new THREE.Vector3(0.0, 0.8, -0.5),
      color: 0x10b981,
      iconSvg: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 4v16"></path><path d="M2 8h18a2 2 0 0 1 2 2v10"></path><path d="M2 17h20"></path><path d="M6 8v9"></path></svg>'
    },
    {
      id: 'room2_desk',
      title: 'Study & Work Console',
      badge: 'STUDY',
      desc: 'Ergonomic study desk with dedicated task lamp and charging hub.',
      pos: new THREE.Vector3(1.0, 0.8, 0.5),
      color: 0x06b6d4,
      iconSvg: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="3" width="20" height="14" rx="2" ry="2"></rect><line x1="8" y1="21" x2="16" y2="21"></line><line x1="12" y1="17" x2="12" y2="21"></line></svg>'
    },
    {
      id: 'room2_storage',
      title: 'Luggage & Utility Unit',
      badge: 'STORAGE',
      desc: 'Dedicated storage rack for visitor luggage, wardrobe accessories, and gear.',
      pos: new THREE.Vector3(-1.0, 0.8, 0.8),
      color: 0xf59e0b,
      iconSvg: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2"/><line x1="12" y1="3" x2="12" y2="21"/></svg>'
    },
    {
      id: 'room2_exit',
      title: 'Exit to Living Hall',
      badge: 'PORTAL',
      desc: 'Walk through door to return to the executive apartment living hall.',
      pos: new THREE.Vector3(0.0, 0.8, 2.3),
      color: 0xec4899,
      portalTarget: 'apartment',
      portalLabel: 'Return to Living Hall',
      iconSvg: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4"></path><polyline points="10 17 15 12 10 7"></polyline><line x1="15" y1="12" x2="3" y2="12"></line></svg>'
    }
  ],
  kitchen: [
    {
      id: 'kitchen_exit',
      title: 'Exit to Living Hall',
      badge: 'PORTAL',
      desc: 'Walk through door to return to the executive apartment living hall.',
      pos: new THREE.Vector3(0.0, 0.8, 1.8),
      color: 0xec4899,
      portalTarget: 'apartment',
      portalLabel: 'Return to Living Hall',
      iconSvg: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4"></path><polyline points="10 17 15 12 10 7"></polyline><line x1="15" y1="12" x2="3" y2="12"></line></svg>'
    },
    {
      id: 'kitchen_counter',
      title: 'Modular Prep Counter',
      badge: 'KITCHEN',
      desc: 'Granite preparation counter with induction hob and overhead cabinetry.',
      pos: new THREE.Vector3(0.0, 0.8, -0.6),
      color: 0xef4444,
      iconSvg: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 8h1a4 4 0 0 1 0 8h-1"></path><path d="M2 8h16v9a4 4 0 0 1-4 4H6a4 4 0 0 1-4-4V8z"></path><line x1="6" y1="1" x2="6" y2="4"></line><line x1="10" y1="1" x2="10" y2="4"></line><line x1="14" y1="1" x2="14" y2="4"></line></svg>'
    }
  ],
  milano: [
    {
      id: 'milano_reception',
      title: 'Front Reception & Check-in',
      badge: 'RECEPTION',
      desc: 'Welcoming front reception and client consultation counter with digital appointment booking kiosk.',
      pos: new THREE.Vector3(-2.8, 0.8, 0.8),
      color: 0xf59e0b,
      iconSvg: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"></path><polyline points="9 22 9 12 15 12 15 22"></polyline></svg>'
    },
    {
      id: 'milano_manicure_west',
      title: 'Manicure Station Alpha',
      badge: 'MANICURE',
      desc: 'Precision manicure workstation equipped with dual UV-LED curing lamps, polish carousels, and ergonomic seating.',
      pos: new THREE.Vector3(-1.8, 0.8, -0.5),
      color: 0x3b82f6,
      iconSvg: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2v20"></path><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"></path></svg>'
    },
    {
      id: 'milano_pedicure_east',
      title: 'Pedicure Spa Lounge',
      badge: 'PEDICURE',
      desc: 'Dedicated pedicure spa alcove featuring hydrotherapy foot basins, heated massage recliners, and sanitation stations.',
      pos: new THREE.Vector3(2.2, 0.8, -0.2),
      color: 0x10b981,
      iconSvg: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8"></path><polyline points="4 6 12 2 20 6"></polyline></svg>'
    },
    {
      id: 'milano_nail_art_station',
      title: 'Nail Art & Gel Design Bar',
      badge: 'NAIL ART',
      desc: 'Specialized intricate nail art, gel painting, and airbrushing counter for custom couture nail design patterns.',
      pos: new THREE.Vector3(0.0, 0.8, 1.0),
      color: 0x06b6d4,
      iconSvg: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><path d="m4.93 4.93 4.24 4.24"></path><path d="m14.83 9.17 4.24-4.24"></path><path d="m14.83 14.83 4.24 4.24"></path><path d="m9.17 14.83-4.24 4.24"></path></svg>'
    },
    {
      id: 'milano_supply_display',
      title: 'Italian Lacquer & Polish Showcase',
      badge: 'PRODUCTS',
      desc: 'Illuminated retail wall display showcasing designer Italian nail varnishes, organic cuticle serums, and hand treatments.',
      pos: new THREE.Vector3(2.8, 0.8, 0.8),
      color: 0x8b5cf6,
      iconSvg: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 12V8H6a2 2 0 0 1-2-2c0-1.1.9-2 2-2h12v4"></path><path d="M4 6v12c0 1.1.9 2 2 2h14v-4"></path><path d="M18 12a2 2 0 0 0-2 2c0 1.1.9 2 2 2h4v-4h-4z"></path></svg>'
    },
    {
      id: 'milano_lounge',
      title: 'Client Waiting Lounge',
      badge: 'LOUNGE',
      desc: 'Comfortable waiting area offering refreshments and fashion nail lookbooks for visiting clients.',
      pos: new THREE.Vector3(-0.5, 0.8, -0.8),
      color: 0xf59e0b,
      iconSvg: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 11V6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v5"></path><path d="M2 15h20v4a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-4z"></path></svg>'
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
  canvas.width = 768;
  canvas.height = 512;
  const c = canvas.getContext('2d');
  c.clearRect(0, 0, canvas.width, canvas.height);

  // 1. Floating Label Capsule Badge (Top)
  c.font = '700 26px "Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, sans-serif';
  const labelText = title;
  const textWidth = c.measureText(labelText).width;
  const badgeWidth = Math.max(260, textWidth + 50);
  const badgeHeight = 74;
  const badgeX = (768 - badgeWidth) / 2;
  const badgeY = 16;

  // Badge Drop Shadow for supreme contrast against any splat background
  c.shadowColor = 'rgba(0, 0, 0, 0.85)';
  c.shadowBlur = 18;
  c.shadowOffsetY = 5;

  // Badge Capsule Fill (Deep Dark Obsidian with vibrant glow border)
  c.fillStyle = 'rgba(10, 14, 24, 0.96)';
  c.beginPath();
  c.roundRect(badgeX, badgeY, badgeWidth, badgeHeight, 37);
  c.fill();

  c.shadowColor = 'transparent';
  c.strokeStyle = pinColor;
  c.lineWidth = 4;
  c.beginPath();
  c.roundRect(badgeX, badgeY, badgeWidth, badgeHeight, 37);
  c.stroke();

  // Category Sub-label
  c.fillStyle = '#FBBC04';
  c.font = '800 13px "JetBrains Mono", monospace';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillText(badge.toUpperCase(), 384, badgeY + 23);

  // Main Place Title Text
  c.fillStyle = '#FFFFFF';
  c.font = '700 24px "Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, sans-serif';
  c.fillText(labelText, 384, badgeY + 50);

  // Stem connecting badge to pin
  c.strokeStyle = pinColor;
  c.lineWidth = 3.5;
  c.beginPath();
  c.moveTo(384, badgeY + badgeHeight);
  c.lineTo(384, 165);
  c.stroke();

  // 2. Iconic Google Maps Teardrop Marker
  // Pin Dome Center: (384, 230), Radius = 62
  // Needle Tip: (384, 430)
  const cx = 384;
  const cy = 230;
  const r = 62;
  const tipY = 430;

  // Pin Drop Shadow
  c.shadowColor = 'rgba(0, 0, 0, 0.85)';
  c.shadowBlur = 20;
  c.shadowOffsetY = 6;

  c.beginPath();
  c.moveTo(cx, tipY);
  // Curve up along left flank
  c.bezierCurveTo(cx - r * 0.95, cy + r * 1.15, cx - r, cy + r * 0.5, cx - r, cy);
  // Arc over top circular dome
  c.arc(cx, cy, r, Math.PI, 0, false);
  // Curve down along right flank to tip
  c.bezierCurveTo(cx + r, cy + r * 0.5, cx + r * 0.95, cy + r * 1.15, cx, tipY);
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
  c.lineWidth = 6;
  c.stroke();

  // 3. Iconic Center Circular Aperture (White ring with inner colored dot)
  c.beginPath();
  c.arc(cx, cy, 26, 0, Math.PI * 2);
  c.fillStyle = '#FFFFFF';
  c.fill();

  c.beginPath();
  c.arc(cx, cy, 13, 0, Math.PI * 2);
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

  const activePois = ENV_POIS[envKey] || ENV_POIS.milano;

  activePois.forEach((poi, index) => {
    const group = new THREE.Group();
    const poiElevation = Math.max(0.85, poi.pos.y || 0.85);
    group.position.set(poi.pos.x, poiElevation + currentFloorElevation, poi.pos.z);

    // 1. Google Maps Billboard Canvas Sprite (High-Resolution & Calibrated Proportion)
    const pinCanvas = createGoogleMapsPinTexture(poi.title, poi.badge, poi.icon, `#${poi.color.toString(16).padStart(6, '0')}`);
    const texture = new THREE.CanvasTexture(pinCanvas);
    texture.minFilter = THREE.LinearFilter;
    const spriteMat = new THREE.SpriteMaterial({
      map: texture,
      transparent: true,
      depthTest: false,
      depthWrite: false
    });
    const pinSprite = new THREE.Sprite(spriteMat);
    // Proportion calibrated to fit human indoor FOV: 1.6m width, 1.07m height
    pinSprite.scale.set(1.6, 1.07, 1.0);
    // Anchor pin needle tip exactly at (0.5, 0.160) corresponding to (384, 430) of 512 height
    pinSprite.center.set(0.5, 0.160);
    pinSprite.position.y = 0.05;
    pinSprite.renderOrder = 9999;
    group.add(pinSprite);

    // 2. Invisible 3D Click Hitbox (Ensures clicking anywhere on the pin selects it)
    const hitGeo = new THREE.CylinderGeometry(0.6, 0.6, 1.6, 8);
    const hitMat = new THREE.MeshBasicMaterial({ visible: false });
    const hitMesh = new THREE.Mesh(hitGeo, hitMat);
    hitMesh.position.y = 0.7;
    hitMesh.userData = { poiId: poi.id };
    group.add(hitMesh);
    poiClickableMeshes.push(hitMesh);

    // 3. Vertical Light Beacon Guideline to Floor (X-Ray depthTest: false)
    const beamGeo = new THREE.CylinderGeometry(0.018, 0.018, poiElevation, 8);
    const beamMat = new THREE.MeshBasicMaterial({
      color: poi.color,
      transparent: true,
      opacity: 0.80,
      depthTest: false,
      depthWrite: false
    });
    const beam = new THREE.Mesh(beamGeo, beamMat);
    beam.position.y = -poiElevation / 2;
    beam.renderOrder = 9996;
    group.add(beam);

    // 4. Pulsing Google Maps Floor Target Halo (X-Ray depthTest: false)
    const ringGeo = new THREE.RingGeometry(0.28, 0.52, 32);
    const ringMat = new THREE.MeshBasicMaterial({
      color: poi.color,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.90,
      depthTest: false,
      depthWrite: false
    });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = -poiElevation + 0.02;
    ring.renderOrder = 9995;
    group.add(ring);

    group.userData = { poi, ring, beam, sprite: pinSprite, poiElevation, baseY: 0.05, index };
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
  const activePois = ENV_POIS[envKey] || ENV_POIS.milano;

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
      const activePois = ENV_POIS[currentEnv] || ENV_POIS.milano;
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

  if (loaderTitle) {
    if (envKey === 'milano' || envKey === 'nailshop') loaderTitle.textContent = 'STREAMING MILANO NAIL SHOP TWIN';
    else if (envKey === 'studio') loaderTitle.textContent = 'STREAMING ULTRA-HD SPATIAL TWIN';
    else if (envKey === 'atrium') loaderTitle.textContent = 'STREAMING COMMERCIAL ATRIUM TWIN';
    else if (envKey === 'garden') loaderTitle.textContent = 'STREAMING SPATIAL COURTYARD TWIN';
    else if (envKey === 'apartment') loaderTitle.textContent = 'STREAMING EXECUTIVE APARTMENT TWIN';
    else if (envKey === 'room1') loaderTitle.textContent = 'STREAMING ROOM 1: MASTER BEDROOM';
    else if (envKey === 'room2') loaderTitle.textContent = 'STREAMING ROOM 2: GUEST BEDROOM';
  }
  if (loaderSub) {
    if (envKey === 'milano' || envKey === 'nailshop') loaderSub.textContent = 'Decompressing 2,477,578 photorealistic Gaussians & allocating WebGL VRAM...';
    else if (envKey === 'studio') loaderSub.textContent = 'Decompressing 1,130,000+ photorealistic Gaussians & allocating WebGL VRAM...';
    else if (envKey === 'atrium') loaderSub.textContent = 'Decompressing 1,734,000+ commercial concourse Gaussians & spatial zones...';
    else if (envKey === 'garden') loaderSub.textContent = 'Decompressing 3,135,000+ outdoor Gaussian splats & volumetric foliage...';
    else if (envKey === 'apartment') loaderSub.textContent = 'Decompressing 1,834,497 photorealistic apartment Gaussians & spatial rooms...';
    else if (envKey === 'room1') loaderSub.textContent = 'Decompressing 850,000 Master Bedroom Gaussians & spatial fixtures...';
    else if (envKey === 'room2') loaderSub.textContent = 'Decompressing 850,000 Guest Bedroom Gaussians & spatial fixtures...';
  }
  if (loaderBadge) {
    loaderBadge.textContent = `${config.size} BUFFER`;
  }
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
  const canonicalEnv = config.id || (
    (typeof envKey === 'string' && (envKey.toLowerCase().includes('milano') || envKey.toLowerCase().includes('nail')))
      ? 'milano'
      : envKey
  );
  if (typeof clearNavigation === 'function') {
    clearNavigation();
  }
  currentEnv = canonicalEnv;
  if (typeof blueprintModal !== 'undefined' && blueprintModal) {
    blueprintModal.currentEnv = canonicalEnv;
  }
  if (typeof syncNavigationToFloorElevation === 'function') {
    syncNavigationToFloorElevation(0.0);
  }

  // Trigger high-tech loading screen
  if (!isInitial) {
    showSceneLoader(canonicalEnv);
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

  // Create fresh DropInViewer with maximum GPU fidelity & antialiasing
  splatViewer = new GaussianSplats3D.DropInViewer({
    gpuAcceleratedSort: false,
    sharedMemoryForWorkers: false,
    antialiased: true,
    halfPrecisionCovariancesOnGPU: false,
    kernel2DSize: 0.25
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

  const sceneLoad = (scenePath) => {
    return splatViewer.addSplatScene(scenePath, {
      splatAlphaRemovalThreshold: config.splatAlphaRemovalThreshold !== undefined ? config.splatAlphaRemovalThreshold : 15,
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
    });
  };

  sceneLoad(config.path).catch((err) => {
    if (config.fallbackPath) {
      console.warn(`Initial scene load failed for ${config.path}, falling back to ${config.fallbackPath}:`, err);
      return sceneLoad(config.fallbackPath);
    }
    throw err;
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
  const btnMilano = document.getElementById('btn-env-milano');
  const btnApartment = document.getElementById('btn-env-apartment');
  const btnRoom1 = document.getElementById('btn-env-room1');
  const btnRoom2 = document.getElementById('btn-env-room2');
  const btnKitchen = document.getElementById('btn-env-kitchen');
  if (btnMilano) btnMilano.classList.toggle('active', canonicalEnv === 'milano');
  if (btnApartment) btnApartment.classList.toggle('active', canonicalEnv === 'apartment');
  if (btnRoom1) btnRoom1.classList.toggle('active', canonicalEnv === 'room1');
  if (btnRoom2) btnRoom2.classList.toggle('active', canonicalEnv === 'room2');
  if (btnKitchen) btnKitchen.classList.toggle('active', canonicalEnv === 'kitchen');

  // Reposition camera & level horizon
  camera.position.set(config.cameraPos.x, config.cameraPos.y, config.cameraPos.z);
  if (config.cameraLook) {
    camera.lookAt(config.cameraLook.x, config.cameraLook.y, config.cameraLook.z);
  } else {
    camera.rotation.set(0, 0, 0);
  }

  // Synchronize Physical Voxel & Mesh Colliders per AirVis Architecture
  if (activeCollisionMesh) {
    scene.remove(activeCollisionMesh);
    activeCollisionMesh.traverse(child => {
      if (child.geometry) child.geometry.dispose();
      if (child.material) child.material.dispose();
    });
    activeCollisionMesh = null;
  }
  activeCollisionMesh = createEnvironmentCollisionMesh(canonicalEnv);
  scene.add(activeCollisionMesh);

  if (collisionBtnText) {
    collisionBtnText.textContent = collisionEnabled ? 'Collision: ON' : 'Collision: OFF';
  }

  // Synchronize POIs to active environment
  if (typeof rebuildPois === 'function') {
    rebuildPois(canonicalEnv);
  }
  if (typeof updateDockWaypoints === 'function') {
    updateDockWaypoints(canonicalEnv);
  }
}


// Environment Switcher Buttons
const btnEnvMilano = document.getElementById('btn-env-milano');
const btnEnvApartment = document.getElementById('btn-env-apartment');
const btnEnvRoom1 = document.getElementById('btn-env-room1');
const btnEnvRoom2 = document.getElementById('btn-env-room2');
const btnEnvKitchen = document.getElementById('btn-env-kitchen');

if (btnEnvMilano) {
  btnEnvMilano.addEventListener('click', (e) => {
    e.stopPropagation();
    if (currentEnv !== 'milano') loadEnvironment('milano');
  });
}

if (btnEnvApartment) {
  btnEnvApartment.addEventListener('click', (e) => {
    e.stopPropagation();
    if (currentEnv !== 'apartment') loadEnvironment('apartment');
  });
}

if (btnEnvRoom1) {
  btnEnvRoom1.addEventListener('click', (e) => {
    e.stopPropagation();
    if (currentEnv !== 'room1') loadEnvironment('room1');
  });
}

if (btnEnvRoom2) {
  btnEnvRoom2.addEventListener('click', (e) => {
    e.stopPropagation();
    if (currentEnv !== 'room2') loadEnvironment('room2');
  });
}

if (btnEnvKitchen) {
  btnEnvKitchen.addEventListener('click', (e) => {
    e.stopPropagation();
    if (currentEnv !== 'kitchen') loadEnvironment('kitchen');
  });
}

// Initial Environment Load (Starts with Milano Nail Shop twin by default, supports URL query param override)
const urlParams = typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
const envParam = urlParams ? (urlParams.get('env') || urlParams.get('scene') || urlParams.get('model')) : null;
let initialEnv = 'milano';
if (envParam) {
  if (ENV_CONFIGS[envParam]) {
    initialEnv = envParam;
  } else {
    const norm = envParam.toLowerCase().replace(/\\/g, '/');
    if (norm.includes('milano') || norm.includes('nail')) {
      initialEnv = 'milano';
    }
  }
}
loadEnvironment(initialEnv, true);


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

// Floor & Spatial Alignment Synchronizer
function syncNavigationToFloorElevation(floorY) {
  currentFloorElevation = floorY;

  // 1. Re-elevate active ground ribbon and laser core
  if (navPathLine) {
    navPathLine.position.y = floorY;
  }

  // 2. Re-elevate walking arrow
  if (navWalkingArrow) {
    if (navWalkingArrow.userData) navWalkingArrow.userData.floorY = floorY;
    navWalkingArrow.position.y = floorY + 0.06;
  }

  // 3. Re-elevate target ring
  if (targetPulsingRing) {
    targetPulsingRing.position.y = floorY + 0.046;
  }

  // 4. Re-elevate POI markers and adjust their vertical guideline beams
  poiGroups.forEach((g) => {
    const poi = g.userData?.poi;
    if (!poi) return;
    const baseElevation = g.userData?.poiElevation || poi.pos.y || 1.35;
    g.position.y = baseElevation + floorY;

    const ring = g.userData?.ring;
    if (ring) {
      ring.position.y = -baseElevation + 0.02;
    }
    const beam = g.userData?.beam;
    if (beam) {
      const beamHeight = Math.max(0.2, baseElevation);
      beam.scale.set(1, beamHeight / baseElevation, 1);
      beam.position.y = -beamHeight / 2;
    }
  });
}

function adjustRoomElevation(deltaY) {
  if (splatViewer) {
    splatViewer.position.y += deltaY;
    const config = ENV_CONFIGS[currentEnv];
    const baseY = config?.position?.y || 0.0;
    const floorOffset = splatViewer.position.y - baseY;
    syncNavigationToFloorElevation(floorOffset);
  }
}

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
if (btnUp) btnUp.addEventListener('click', (e) => { e.stopPropagation(); adjustRoomElevation(0.3); });
if (btnDown) btnDown.addEventListener('click', (e) => { e.stopPropagation(); adjustRoomElevation(-0.3); });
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
      syncNavigationToFloorElevation(0.0);
    }
  });
}

// ==========================================
// 6. 📍 WAYPOINT DOCK & 3D PIN CONTROLS
// ==========================================
// btnTogglePins declared at top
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
// 7. 🛡️ PROXIMITY HIGHLIGHTS & DEVELOPER DIAGNOSTICS
// ==========================================
function rebuildProximityHighlights(envKey) {
  if (proximityHighlightGroup) {
    scene.remove(proximityHighlightGroup);
    proximityHighlightGroup.traverse((child) => {
      if (child.geometry) child.geometry.dispose();
      if (child.material) child.material.dispose();
    });
    proximityHighlightGroup = null;
  }

  proximityHighlightGroup = new THREE.Group();
  proximityHighlightGroup.name = 'proximity_highlights';

  const obstacles = ENV_OBSTACLES[envKey] || [];
  obstacles.forEach((obs) => {
    let geo;
    if (obs.radius) {
      const r = obs.radius;
      geo = new THREE.CylinderGeometry(r, r, 0.8, 32);
    } else {
      const w = obs.maxX - obs.minX;
      const d = obs.maxZ - obs.minZ;
      const h = obs.type === 'wall' ? 1.6 : 0.7;
      geo = new THREE.BoxGeometry(w, h, d);
    }

    const edges = new THREE.EdgesGeometry(geo);
    const mat = new THREE.LineBasicMaterial({
      color: obs.type === 'wall' ? 0xf59e0b : 0x38bdf8,
      transparent: true,
      opacity: 0.0,
      depthWrite: false
    });
    const line = new THREE.LineSegments(edges, mat);

    if (obs.radius) {
      line.position.set(obs.centerX || 0, 0.4, obs.centerZ || 0);
    } else {
      const cx = (obs.minX + obs.maxX) / 2;
      const cz = (obs.minZ + obs.maxZ) / 2;
      const cy = obs.type === 'wall' ? 0.8 : 0.35;
      line.position.set(cx, cy, cz);
    }

    line.userData = { obs };
    proximityHighlightGroup.add(line);
  });

  scene.add(proximityHighlightGroup);
}

function showDoorwayUnlockToast(doorwayName) {
  const toast = document.getElementById('doorway-toast');
  const title = document.getElementById('doorway-toast-title');
  if (toast) {
    if (title) title.textContent = doorwayName;
    toast.style.display = 'block';
    if (activeDoorwayToastTimeout) clearTimeout(activeDoorwayToastTimeout);
    activeDoorwayToastTimeout = setTimeout(() => {
      if (toast) toast.style.display = 'none';
    }, 2800);
  }
}

function toggleDeveloperMode() {
  devModeActive = !devModeActive;
  const status = devModeActive ? 'ACTIVE (Wireframes Visible)' : 'STANDBY (Hidden)';
  showDoorwayUnlockToast(`DEV DIAGNOSTICS: ${status}`);
}

// ==========================================
// 7.5. 🚪 SEAMLESS SPATIAL DOORWAY PORTAL SYSTEM
// ==========================================
const DOORWAY_PORTALS = [
  // --- From Apartment into Individual Scanned Rooms ---
  {
    id: 'portal_apt_to_room1',
    fromEnv: 'apartment',
    targetEnv: 'room1',
    title: 'ENTER ROOM 1 (MASTER BEDROOM)',
    sub: 'Tap or press [E] to step inside',
    pos: new THREE.Vector3(-3.3, 0.8, -0.9),
    triggerRadius: 1.3,
    spawnPos: { x: -0.3, y: 1.60, z: 1.2 },
    spawnLookAt: { x: 0.0, y: 1.20, z: -0.8 }
  },
  {
    id: 'portal_apt_to_room2',
    fromEnv: 'apartment',
    targetEnv: 'room2',
    title: 'ENTER ROOM 2 (GUEST BEDROOM)',
    sub: 'Tap or press [E] to step inside',
    pos: new THREE.Vector3(-0.4, 0.8, -0.9),
    triggerRadius: 1.3,
    spawnPos: { x: 0.0, y: 1.60, z: 1.2 },
    spawnLookAt: { x: -0.3, y: 1.20, z: -0.8 }
  },
  {
    id: 'portal_apt_to_kitchen',
    fromEnv: 'apartment',
    targetEnv: 'kitchen',
    title: 'ENTER MODULAR KITCHEN',
    sub: 'Tap or press [E] to step inside',
    pos: new THREE.Vector3(3.3, 0.8, -0.9),
    triggerRadius: 1.3,
    spawnPos: { x: 0.0, y: 1.60, z: 1.2 },
    spawnLookAt: { x: 0.0, y: 1.20, z: -0.8 }
  },
  // --- From Individual Scanned Rooms Back to Living Hall ---
  {
    id: 'portal_room1_to_apt',
    fromEnv: 'room1',
    targetEnv: 'apartment',
    title: 'RETURN TO LIVING HALL',
    sub: 'Tap or press [E] to step back into hall',
    pos: new THREE.Vector3(-0.3, 0.8, 1.8),
    triggerRadius: 1.6,
    spawnPos: { x: -3.0, y: 1.60, z: -0.2 },
    spawnLookAt: { x: 0.0, y: 1.40, z: 0.5 }
  },
  {
    id: 'portal_room2_to_apt',
    fromEnv: 'room2',
    targetEnv: 'apartment',
    title: 'RETURN TO LIVING HALL',
    sub: 'Tap or press [E] to step back into hall',
    pos: new THREE.Vector3(0.0, 0.8, 1.9),
    triggerRadius: 1.6,
    spawnPos: { x: -0.4, y: 1.60, z: -0.2 },
    spawnLookAt: { x: 0.0, y: 1.40, z: 0.5 }
  },
  {
    id: 'portal_kitchen_to_apt',
    fromEnv: 'kitchen',
    targetEnv: 'apartment',
    title: 'RETURN TO LIVING HALL',
    sub: 'Tap or press [E] to step back into hall',
    pos: new THREE.Vector3(0.0, 0.8, 1.6),
    triggerRadius: 1.6,
    spawnPos: { x: 3.3, y: 1.60, z: -0.2 },
    spawnLookAt: { x: 0.0, y: 1.40, z: 0.5 }
  }
];

let activeNearbyPortal = null;
let isPortalTransitioning = false;

function triggerPortalTeleport(portal) {
  if (!portal || isPortalTransitioning) return;
  isPortalTransitioning = true;

  const targetEnv = portal.targetEnv;
  const fadeOverlay = document.getElementById('portal-fade-overlay');
  const portalHud = document.getElementById('doorway-portal-hud');
  if (portalHud) portalHud.style.display = 'none';
  if (poiModal) poiModal.style.display = 'none';

  // Smooth cinematic dark portal fade
  if (fadeOverlay) {
    fadeOverlay.style.opacity = '1';
    fadeOverlay.style.pointerEvents = 'auto';
  }

  setTimeout(() => {
    // Switch environment
    loadEnvironment(targetEnv);

    // Apply designated spawn position & orientation with per-environment eye height
    const envEyeHeight = ENV_CONFIGS[targetEnv]?.eyeHeight || EYE_HEIGHT;
    if (portal.spawnPos) {
      camera.position.set(portal.spawnPos.x, portal.spawnPos.y || envEyeHeight, portal.spawnPos.z);
    }
    if (portal.spawnLookAt) {
      camera.lookAt(portal.spawnLookAt.x, portal.spawnLookAt.y || envEyeHeight, portal.spawnLookAt.z);
    }

    smoothVelocity.set(0, 0);

    const destName = ENV_CONFIGS[targetEnv]?.name || targetEnv;
    showDoorwayUnlockToast(`Teleported into ${destName}`);

    setTimeout(() => {
      if (fadeOverlay) {
        fadeOverlay.style.opacity = '0';
        fadeOverlay.style.pointerEvents = 'none';
      }
      isPortalTransitioning = false;
    }, 350);
  }, 400);
}

function updateDoorwayProximity() {
  if (isPortalTransitioning || currentMode !== 'walk') {
    const portalHud = document.getElementById('doorway-portal-hud');
    if (portalHud && portalHud.style.display !== 'none') portalHud.style.display = 'none';
    activeNearbyPortal = null;
    return;
  }

  const candidates = DOORWAY_PORTALS.filter(p => p.fromEnv === currentEnv);
  let closestPortal = null;
  let minDistance = Infinity;

  for (const portal of candidates) {
    const dist = Math.hypot(camera.position.x - portal.pos.x, camera.position.z - portal.pos.z);
    if (dist <= portal.triggerRadius && dist < minDistance) {
      minDistance = dist;
      closestPortal = portal;
    }
  }

  const portalHud = document.getElementById('doorway-portal-hud');
  const portalTitle = document.getElementById('portal-title');
  const portalSub = document.getElementById('portal-sub');

  if (closestPortal) {
    activeNearbyPortal = closestPortal;
    if (portalHud) {
      if (portalTitle) portalTitle.textContent = closestPortal.title;
      if (portalSub) portalSub.textContent = closestPortal.sub;
      portalHud.style.display = 'flex';
    }
  } else {
    activeNearbyPortal = null;
    if (portalHud && portalHud.style.display !== 'none') {
      portalHud.style.display = 'none';
    }
  }
}

const doorwayPortalHud = document.getElementById('doorway-portal-hud');
if (doorwayPortalHud) {
  doorwayPortalHud.addEventListener('click', (e) => {
    e.stopPropagation();
    if (activeNearbyPortal) {
      triggerPortalTeleport(activeNearbyPortal);
    }
  });
}

function updateNavigationPath() {
  if (navPathLine) {
    scene.remove(navPathLine);
    navPathLine.traverse((child) => {
      if (child.geometry) child.geometry.dispose();
      if (child.material) {
        if (child.material.map && child.material.map !== navPathLine.userData?.texture) {
          child.material.map.dispose();
        }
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
    if (navWalkingArrow) {
      scene.remove(navWalkingArrow);
      navWalkingArrow.traverse((child) => {
        if (child.geometry) child.geometry.dispose();
        if (child.material) child.material.dispose();
      });
      navWalkingArrow = null;
    }
    currentNavSmoothPoints = [];
    return;
  }

  const start = new THREE.Vector3(camera.position.x, 0.04, camera.position.z);
  const approach = POI_APPROACH_POINTS[activeTargetPoi.id];
  const target = approach
    ? new THREE.Vector3(approach.x, 0.04, approach.z)
    : new THREE.Vector3(activeTargetPoi.pos.x, 0.04, activeTargetPoi.pos.z);
  const obstacles = ENV_OBSTACLES[currentEnv] || [];

  currentNavSmoothPoints = findAStarPath(start, target, obstacles, (ROOM_SIZE / 2) - 0.5, 0.25);

  if (currentNavSmoothPoints.length < 2) return;

  const ribbonGeo = createRibbonGeometry(currentNavSmoothPoints, 0.32, 0.025);
  const texture = getRibbonTexture(activeTargetPoi.color || 0x10b981);

  const ribbonMat = new THREE.MeshBasicMaterial({
    map: texture,
    transparent: true,
    opacity: 0.94,
    side: THREE.DoubleSide,
    depthTest: false,
    depthWrite: false
  });
  const ribbonMesh = new THREE.Mesh(ribbonGeo, ribbonMat);
  ribbonMesh.renderOrder = 9990;

  // Extra sharp white laser core line hovering slightly above ribbon
  const coreLineGeo = new THREE.BufferGeometry().setFromPoints(currentNavSmoothPoints);
  const coreLineMat = new THREE.LineBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.98,
    depthTest: false,
    depthWrite: false
  });
  const coreLine = new THREE.Line(coreLineGeo, coreLineMat);
  coreLine.position.y = 0.035;
  coreLine.renderOrder = 9991;

  const pathGroup = new THREE.Group();
  pathGroup.add(ribbonMesh);
  pathGroup.add(coreLine);
  pathGroup.userData = { texture: texture };
  pathGroup.position.y = currentFloorElevation;

  navPathLine = pathGroup;
  scene.add(navPathLine);

  // Destination concentric pulsing target ring (create only if not already active for this target)
  if (!targetPulsingRing) {
    const ringRes = createTargetRing(activeTargetPoi.pos, activeTargetPoi.color || 0x10b981);
    if (ringRes) {
      targetPulsingRing = ringRes.group || ringRes;
      targetRingTween = ringRes.tween || null;
      targetPulsingRing.position.y = currentFloorElevation + 0.046;
      scene.add(targetPulsingRing);
    }
  } else {
    targetPulsingRing.position.set(activeTargetPoi.pos.x, currentFloorElevation + 0.046, activeTargetPoi.pos.z);
  }

  // 3D Walking Arrow: Keep instance alive so it continuously guides user ahead!
  if (!navWalkingArrow) {
    navWalkingArrow = createWalkingArrow(activeTargetPoi.color || 0x10b981);
    if (navWalkingArrow) {
      if (navWalkingArrow.userData) navWalkingArrow.userData.floorY = currentFloorElevation;
      navWalkingArrow.position.set(currentNavSmoothPoints[0].x, currentFloorElevation + 0.06, currentNavSmoothPoints[0].z);
      scene.add(navWalkingArrow);
    }
  } else {
    if (navWalkingArrow.userData) navWalkingArrow.userData.floorY = currentFloorElevation;
  }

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

// UI Elements for POI & Dock (moved to top of file)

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

  // 3. Cleanly clear the active 3D navigation route line, pulsing target ring, walking arrow, and route banner
  if (navPathLine) {
    scene.remove(navPathLine);
    navPathLine.traverse((child) => {
      if (child.geometry) child.geometry.dispose();
      if (child.material) child.material.dispose();
    });
    navPathLine = null;
  }
  if (navWalkingArrow) {
    scene.remove(navWalkingArrow);
    navWalkingArrow.traverse((child) => {
      if (child.geometry) child.geometry.dispose();
      if (child.material) child.material.dispose();
    });
    navWalkingArrow = null;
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
  const activePois = ENV_POIS[currentEnv] || ENV_POIS.milano;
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

  // Toggle Room Teleportation button on POI modal if point represents a doorway portal
  const btnPoiTeleport = document.getElementById('btn-poi-teleport');
  const btnPoiTeleportLabel = document.getElementById('btn-poi-teleport-label');
  if (btnPoiTeleport) {
    if (poi.portalTarget) {
      btnPoiTeleport.style.display = 'flex';
      if (btnPoiTeleportLabel) {
        btnPoiTeleportLabel.textContent = poi.portalLabel || 'Teleport Inside';
      }
    } else {
      btnPoiTeleport.style.display = 'none';
    }
  }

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
  if (navWalkingArrow) {
    scene.remove(navWalkingArrow);
    navWalkingArrow.traverse((child) => {
      if (child.geometry) child.geometry.dispose();
      if (child.material) child.material.dispose();
    });
    navWalkingArrow = null;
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
    const activePois = ENV_POIS[currentEnv] || ENV_POIS.milano;
    const poi = activePois.find((p) => p.id === poiId);
    if (poi) flyToPoi(poi, 1.8);
  });
});

// Google Maps Indoor Search Controller (Slide 3: Search for a room or item)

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
        const activePois = ENV_POIS[currentEnv] || ENV_POIS.milano;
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

const btnPoiTeleport = document.getElementById('btn-poi-teleport');
if (btnPoiTeleport) {
  btnPoiTeleport.addEventListener('click', (e) => {
    e.stopPropagation();
    if (!activeTargetPoi || !activeTargetPoi.portalTarget) return;
    if (poiModal) poiModal.style.display = 'none';
    const portal = DOORWAY_PORTALS.find(p => p.fromEnv === currentEnv && p.targetEnv === activeTargetPoi.portalTarget);
    triggerPortalTeleport(portal || {
      targetEnv: activeTargetPoi.portalTarget,
      spawnPos: null
    });
  });
}

// Raycaster for Clicking 3D Pins in World (Active when pins are visible)
const raycaster = new THREE.Raycaster();
const mouse = new THREE.Vector2();

window.addEventListener('click', (event) => {
  if (pointerControls.isLocked) return;

  // Don't re-lock if user clicked inside floating UI panels, header, dock, minimap or modals
  const isUI = event.target?.closest ? event.target.closest('#command-header, #waypoint-dock, #minimap-container, #bottom-hud, #poi-modal, #help-modal, #blocker, #scene-loader, #cinematic-banner, #doorway-toast, #doorway-portal-hud, #portal-fade-overlay') : null;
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
// 8. 📡 GTA VI DYNAMIC MINIMAP & ARCHITECTURAL BLUEPRINT
// ==========================================
function teleportToWorldPos(destX, destZ) {
  if (pointerControls.isLocked) pointerControls.unlock();
  const destY = currentFloorElevation + EYE_HEIGHT;
  isCameraTransitioning = true;
  gsap.to(camera.position, {
    x: destX,
    y: destY,
    z: destZ,
    duration: 0.45,
    ease: "power2.out",
    onComplete: () => {
      isCameraTransitioning = false;
      showDoorwayUnlockToast('TELEPORTED TO SELECTED LOCATION');
    }
  });
}

const minimapRenderer = new MinimapRenderer(minimapCanvas, {
  container: document.getElementById('minimap-container'),
  turnBanner: document.getElementById('gps-turn-banner'),
  turnIcon: document.getElementById('gps-turn-icon'),
  turnText: document.getElementById('gps-turn-text'),
  turnSub: document.getElementById('gps-turn-sub'),
  stageToggleBtn: document.getElementById('btn-minimap-expand')
});

blueprintModal = new BlueprintModal({
  modal: document.getElementById('blueprint-modal'),
  canvas: document.getElementById('blueprint-canvas'),
  closeBtn: document.getElementById('btn-close-blueprint'),
  zoomInBtn: document.getElementById('btn-bp-zoom-in'),
  zoomOutBtn: document.getElementById('btn-bp-zoom-out'),
  resetBtn: document.getElementById('btn-bp-reset'),
  popoverCard: document.getElementById('bp-action-popover'),
  onNavigate: (poiOrZone) => {
    if (poiOrZone.pos) {
      selectPoi(poiOrZone.id);
      updateNavigationPath();
    } else if (poiOrZone.bounds) {
      const cx = (poiOrZone.bounds.minX + poiOrZone.bounds.maxX) / 2;
      const cz = (poiOrZone.bounds.minZ + poiOrZone.bounds.maxZ) / 2;
      activeTargetPoi = {
        id: poiOrZone.id,
        title: poiOrZone.name,
        badge: poiOrZone.badge,
        pos: new THREE.Vector3(cx, currentFloorElevation, cz),
        color: poiOrZone.color ? parseInt(poiOrZone.color.replace('#', '0x'), 16) : 0x38bdf8
      };
      updateNavigationPath();
    }
  },
  onTeleport: (destX, destZ) => {
    teleportToWorldPos(destX, destZ);
  },
  getPlayerState: () => ({
    camera,
    currentEnv,
    pois: ENV_POIS[currentEnv] || ENV_POIS.milano,
    currentNavSmoothPoints,
    activeTargetPoi
  })
});

const btnOpenBlueprint = document.getElementById('btn-open-blueprint');
if (btnOpenBlueprint) {
  btnOpenBlueprint.addEventListener('click', (e) => {
    e.stopPropagation();
    blueprintModal.open(currentEnv);
  });
}

// Global Shift+M hotkey for Full-Screen Architectural Blueprint
window.addEventListener('keydown', (e) => {
  if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
  if ((e.key === 'm' || e.key === 'M') && e.shiftKey) {
    e.preventDefault();
    if (blueprintModal.isOpen) {
      blueprintModal.close();
    } else {
      blueprintModal.open(currentEnv);
    }
  }
});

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
  ],
  apartment: [
    new THREE.Vector3(0.0, 1.6, 2.0),
    new THREE.Vector3(1.8, 1.6, 1.2),
    new THREE.Vector3(1.6, 1.5, -1.6),
    new THREE.Vector3(0.0, 1.5, -2.2),
    new THREE.Vector3(-1.6, 1.6, -1.5),
    new THREE.Vector3(-1.8, 1.6, 1.0),
    new THREE.Vector3(0.0, 1.6, 2.0)
  ],
  milano: [
    new THREE.Vector3(-0.5, 1.6, 0.2),
    new THREE.Vector3(1.5, 1.5, 0.4),
    new THREE.Vector3(2.2, 1.5, -0.6),
    new THREE.Vector3(0.5, 1.6, -1.2),
    new THREE.Vector3(-1.5, 1.5, -1.0),
    new THREE.Vector3(-2.4, 1.6, 0.2),
    new THREE.Vector3(-0.5, 1.6, 0.2)
  ]
};

function getTourCurveForEnv(envKey) {
  const points = TOUR_PATHS[envKey] || TOUR_PATHS.milano;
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

  const delta = Math.min(clock.getDelta(), 0.05);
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
  const currentPois = ENV_POIS[currentEnv] || ENV_POIS.milano;
  currentPois.forEach((poi) => {
    const distEl = document.querySelector(`[data-dist="${poi.id}"]`);
    if (distEl) {
      const d = camera.position.distanceTo(poi.pos);
      distEl.textContent = `${d.toFixed(1)}m`;
    }
  });

  // Animate AR Floor Ribbon (smooth gliding chevrons towards target)
  // AR Path, Target Ring, and 3D Walking Arrow Animation
  if (navPathLine || targetPulsingRing || navWalkingArrow) {
    updatePathAnimation(
      navPathLine,
      targetPulsingRing,
      delta,
      camera.position,
      currentNavSmoothPoints,
      navWalkingArrow
    );
  }

  // Interactive Doorway Approach (detect doorway within 1.5m)
  const nearbyDoor = getNearbyDoorway(camera.position.x, camera.position.z, currentEnv, 1.5);
  if (nearbyDoor && nearbyDoor.id !== currentUnlockedDoorwayId) {
    currentUnlockedDoorwayId = nearbyDoor.id;
    showDoorwayUnlockToast(`PORTAL UNLOCKED: ${nearbyDoor.name}`);
  } else if (!nearbyDoor && currentUnlockedDoorwayId) {
    currentUnlockedDoorwayId = null;
  }

  // Proximity Warning: 100% invisible by default; soft holographic edge outline only within 0.5m
  if (proximityHighlightGroup) {
    const px = camera.position.x;
    const pz = camera.position.z;
    proximityHighlightGroup.children.forEach((mesh) => {
      if (mesh.userData && mesh.userData.obs) {
        const obs = mesh.userData.obs;
        let dist = Infinity;
        if (obs.radius) {
          const d = Math.hypot(px - (obs.centerX || 0), pz - (obs.centerZ || 0));
          dist = Math.max(0, d - obs.radius);
        } else {
          const clampedX = Math.max(obs.minX, Math.min(obs.maxX, px));
          const clampedZ = Math.max(obs.minZ, Math.min(obs.maxZ, pz));
          dist = Math.hypot(px - clampedX, pz - clampedZ);
        }

        if (devModeActive) {
          mesh.material.opacity = 0.85;
          mesh.visible = true;
        } else if (dist < 0.5 && collisionEnabled) {
          mesh.material.opacity = ((0.5 - dist) / 0.5) * 0.75;
          mesh.visible = true;
        } else {
          mesh.material.opacity = 0.0;
          mesh.visible = false;
        }
      }
    });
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
    const horizDist = Math.hypot(camera.position.x - activeTargetPoi.pos.x, camera.position.z - activeTargetPoi.pos.z);
    const approach = POI_APPROACH_POINTS[activeTargetPoi.id];
    const approachDist = approach ? Math.hypot(camera.position.x - approach.x, camera.position.z - approach.z) : Infinity;

    if (poiDist) poiDist.textContent = `${dist.toFixed(1)}m`;
    if (poiWalkTime) {
      const walkSecs = Math.max(3, Math.ceil(dist / 1.1));
      poiWalkTime.textContent = `~${walkSecs} sec`;
    }

    if (dist < 1.0 || horizDist < 1.0 || approachDist < 0.8) {
      handleDestinationReached();
    }
  }

  // Check proximity to doorway portals for seamless room teleportation prompt
  updateDoorwayProximity();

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
  } else if (currentMode === 'walk' && !isCameraTransitioning) {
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

    // Apply movement: use PointerLockControls when locked, or project along camera yaw when unlocked
    if (pointerControls.isLocked) {
      if (Math.abs(smoothVelocity.y) > 0.001) {
        pointerControls.moveForward(smoothVelocity.y * delta);
      }
      if (Math.abs(smoothVelocity.x) > 0.001) {
        pointerControls.moveRight(smoothVelocity.x * delta);
      }
    } else {
      const forwardDir = new THREE.Vector3();
      camera.getWorldDirection(forwardDir);
      forwardDir.y = 0;
      forwardDir.normalize();

      const rightDir = new THREE.Vector3();
      rightDir.crossVectors(forwardDir, new THREE.Vector3(0, 1, 0)).normalize();

      if (Math.abs(smoothVelocity.y) > 0.001) {
        camera.position.addScaledVector(forwardDir, smoothVelocity.y * delta);
      }
      if (Math.abs(smoothVelocity.x) > 0.001) {
        camera.position.addScaledVector(rightDir, smoothVelocity.x * delta);
      }
    }

    // Physical Obstacle Collision & Smooth Wall Sliding (AirVis Dual-Layer Mesh + Voxel Collision)
    const obstacles = ENV_OBSTACLES[currentEnv] || [];
    const playerRadius = (currentEnv === 'room1' || currentEnv === 'room2' || currentEnv === 'kitchen') ? 0.18 : 0.28;

    const isColliding = (px, pz) => {
      return checkPlayerCollision(px, pz, currentEnv, collisionEnabled, playerRadius);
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
      // Completely blocked on both axes, corner impact, or unsticking from boundary
      else {
        let bestX = prevPosX;
        let bestZ = prevPosZ;

        const collidingObs = obstacles.find(o => {
          if (!collisionEnabled && o.type !== 'wall') return false;
          if (o.radius) {
            const cx = o.centerX || 0;
            const cz = o.centerZ || 0;
            return Math.hypot(prevPosX - cx, prevPosZ - cz) < o.radius + playerRadius;
          }
          return prevPosX >= o.minX - playerRadius && prevPosX <= o.maxX + playerRadius &&
            prevPosZ >= o.minZ - playerRadius && prevPosZ <= o.maxZ + playerRadius;
        });

        if (collidingObs) {
          const cx = collidingObs.radius ? (collidingObs.centerX || 0) : ((collidingObs.minX + collidingObs.maxX) / 2);
          const cz = collidingObs.radius ? (collidingObs.centerZ || 0) : ((collidingObs.minZ + collidingObs.maxZ) / 2);

          if (Math.abs(candX - cx) > Math.abs(prevPosX - cx) + 0.0001) {
            bestX = candX;
          }
          if (Math.abs(candZ - cz) > Math.abs(prevPosZ - cz) + 0.0001) {
            bestZ = candZ;
          }
        }

        camera.position.x = bestX;
        camera.position.z = bestZ;
      }
    }

    // Natural head-bobbing when moving with per-environment calibrated eye height
    const targetEyeHeight = (ENV_CONFIGS[currentEnv]?.eyeHeight || EYE_HEIGHT) + currentFloorElevation;
    const activeSpeed = Math.hypot(smoothVelocity.x, smoothVelocity.y);
    if (activeSpeed > 0.2) {
      const bobFreq = moveState.sprint ? 13 : 9;
      bobTimer += delta * bobFreq;
      const bobAmp = moveState.sprint ? 0.04 : 0.022;
      camera.position.y = targetEyeHeight + Math.sin(bobTimer) * bobAmp;
    } else {
      camera.position.y += (targetEyeHeight - camera.position.y) * 0.15;
    }

    // Dynamic FOV Warp (75° base, 83° sprint warp speed)
    const targetFOV = (moveState.sprint && isMoving) ? 70 : 62;
    camera.fov += (targetFOV - camera.fov) * (1 - Math.exp(-8 * delta));
    camera.updateProjectionMatrix();

    // Boundary constraints per environment (guarantees player stays within calibrated room limits)
    const activeWalkBounds = ENVIRONMENT_WALKABLE_BOUNDS[currentEnv] || {
      minX: -(ROOM_SIZE / 2) + 0.5,
      maxX: (ROOM_SIZE / 2) - 0.5,
      minZ: -(ROOM_SIZE / 2) + 0.5,
      maxZ: (ROOM_SIZE / 2) - 0.5
    };
    camera.position.x = Math.max(activeWalkBounds.minX, Math.min(activeWalkBounds.maxX, camera.position.x));
    camera.position.z = Math.max(activeWalkBounds.minZ, Math.min(activeWalkBounds.maxZ, camera.position.z));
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

  // Update GTA VI Dynamic Minimap
  if (typeof minimapRenderer !== 'undefined' && minimapRenderer) {
    minimapRenderer.render({
      camera,
      currentEnv,
      activeTargetPoi,
      currentNavSmoothPoints,
      pois: ENV_POIS[currentEnv] || ENV_POIS.milano,
      pinsVisible,
      collisionEnabled,
      isSprinting: moveState.sprint,
      delta,
      onSelectPoi: selectPoi
    });
  }

  // Render Full-Screen Architectural Blueprint if Open
  if (typeof blueprintModal !== 'undefined' && blueprintModal && blueprintModal.isOpen) {
    blueprintModal.draw();
  }

  if (splatViewer && splatViewer.update) {
    splatViewer.update();
  }

  renderer.render(scene, camera);
}

animate();

if (typeof window !== 'undefined') {
  window.__NAMMASPACE__ = {
    camera,
    scene,
    renderer,
    get splatViewer() { return splatViewer; },
    get currentEnv() { return currentEnv; },
    get currentSplatScale() { return currentSplatScale; },
    ENV_CONFIGS,
    ENV_OBSTACLES,
    getFloorPlan,
    setMode,
    loadEnvironment,
    selectPoi,
    triggerPortalTeleport,
    get minimapRenderer() { return minimapRenderer; },
    get blueprintModal() { return blueprintModal; }
  };
  window.camera = camera;
  window.ENV_CONFIGS = ENV_CONFIGS;
  window.ENV_OBSTACLES = ENV_OBSTACLES;
  window.getFloorPlan = getFloorPlan;
}