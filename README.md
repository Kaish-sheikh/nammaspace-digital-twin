# NammaSpace — 3D Digital Twin & Spatial Navigation Engine (Round 2)

> **IIT Bombay Techfest 2026–27 | Namma Space Round 2 Submission**  
> **Team ID:** `TM-F5DDFC6439C` | **Team Name:** Team Kaish | **Branch:** `round-2`

- **Live WebGL App:** https://nammaspace-digital-twin.vercel.app
- **GitHub (`round-2`):** https://github.com/Kaish-sheikh/nammaspace-digital-twin/tree/round-2

---

## Overview

NammaSpace transforms monocular smartphone 4K videos (`OnePlus 9R`, 30 fps) into a 1:1 metric-scale interactive **3D Gaussian Splatting (3DGS)** apartment digital twin (`myfloor`, `3,052,834` splats, `70.11 MB` `.ksplat`) running in desktop and mobile browsers.

### Key Round 2 Features
- **Photorealistic 3DGS Rendering:** Full unpruned `myfloor.ksplat` (`3.05M` splats) aligned via RANSAC floor-plane fitting (`eyeHeight = 1.60 m`).
- **22.5°-Aligned OBB Collision & Wall-Sliding:** Custom 2D Circle-vs-OBB/AABB/Cylinder collision engine (`viewer/src/navigation/voxelCollider.js`) with 8-pass closest-point push-out, tangential velocity projection, safe-origin pinch fallback, and `C` toggle (perimeter walls remain active when interior collision is off).
- **A* Obstacle-Avoiding Pathfinding:** `0.20 m` grid A* planner (`viewer/src/navigation/pathfinder.js`) with `0.35 m` dual-orthogonal clearance, line-of-sight smoothing, Catmull-Rom AR floor ribbon, and 7 tagged POIs across the living/study bay, bedrooms, dining concourse, NW washbasin alcove, NE kitchen, and South entrance foyer.
- **Spatial GPS & 2D Architectural Blueprint:** GTA-style heading-up radar (`viewer/src/ui/minimapRenderer.js`) and interactive 2D CAD Blueprint modal (`M` key, `viewer/src/ui/blueprintModal.js`) synced with the 22.5° room zones and furniture OBBs.

---

## Quick Start (Local Setup)

### Prerequisites
- **Node.js** `>= 18` and **npm**
- Modern desktop/mobile browser with WebGL 2.0 (Chrome / Edge recommended)

### Install & Run
```bash
cd viewer
npm install
npm run dev
```
Open `http://localhost:5173/` in your browser.

### Production Build
```bash
cd viewer
npm run build
```

### Run Verification & Sample Tests
```bash
# Unit & OBB collision / A* routing checks for myfloor
node viewer/tests/spatial_engine.test.js
node viewer/tests/test_minimap_gta6.cjs
node viewer/tests/test_navigation_fixes.cjs
node viewer/tests/test_myfloor_collision.mjs
```
See [`test/`](./test/README.md) for sample `myfloor` scene metadata, POI coordinates, and OBB geometry used by the viewer.

---

## Controls
- `W A S D` / Arrow keys: Walk (`Shift` to sprint)
- Click canvas / Drag mouse: Look around (`Wheel Click` or `Esc` to release pointer)
- `/`: Search POIs, rooms, and appliances
- `M`: Toggle 2D Architectural Blueprint
- `C`: Toggle interior furniture collision (`Collision: ON / OFF`)
- `T`: Toggle automated cinematic tour
- `R`: Reset camera to spawn

---

## Project Structure
```text
├── README.md
├── package.json
├── test/
│   ├── README.md
│   └── sample_myfloor_scene.json
└── viewer/
    ├── index.html
    ├── package.json
    ├── package-lock.json
    ├── vite.config.js
    ├── public/
    │   └── myfloor.ksplat
    ├── src/
    │   ├── main.js
    │   ├── style.css
    │   ├── data/
    │   │   ├── floorplans.js
    │   │   ├── obstacles.js
    │   │   └── pois.js
    │   ├── navigation/
    │   │   ├── pathRenderer.js
    │   │   ├── pathfinder.js
    │   │   └── voxelCollider.js
    │   └── ui/
    │       ├── blueprintModal.js
    │       ├── minimapRenderer.js
    │       └── searchUI.js
    └── tests/
        ├── spatial_engine.test.js
        ├── test_minimap_gta6.cjs
        ├── test_myfloor_browser_walkthrough.cjs
        ├── test_myfloor_collision.mjs
        └── test_navigation_fixes.cjs
```

---

## Open-Source & Third-Party Credits (Commercial Use Allowed)

| Tool / Library | Version | Purpose | License |
|---|---|---|---|
| [Three.js](https://threejs.org/) | `^0.186.1` | WebGL rendering, camera, raycasting & controls | MIT |
| [@mkkellogg/gaussian-splats-3d](https://github.com/mkkellogg/GaussianSplats3D) | `^0.4.7` | 3DGS `.ksplat` streaming & WebGL splat sorting | MIT |
| [GSAP](https://gsap.com/) | `^3.15.1` | Smooth camera flight & UI transitions | GSAP Standard License |
| [Vite](https://vite.dev/) | `^8.3.0` | Build tooling & local dev server | MIT |
| [Jawset Postshot](https://www.jawset.com/) | Desktop | 3DGS reconstruction from monocular 4K video | Commercial EULA |
| [FFmpeg](https://ffmpeg.org/) | `8.1.1` | Video stream inspection & frame extraction | LGPL / GPL |
| [Vercel](https://vercel.com/) | Cloud | Static production hosting | Commercial Hosting |

*(No API keys or private credentials are stored in this repository.)*
