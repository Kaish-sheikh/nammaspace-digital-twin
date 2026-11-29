# NammaSpace — 3D Digital Twin & Spatial Navigation Engine (Round 2)

> **IIT Bombay Techfest 2026–27 | Namma Space Round 2 Submission**  
> **Team ID:** `TM-F5DDFC6439C` | **Team Name:** Team Kaish  
> **Participant:** Kaish Sheikh (`Guru Nanak Public School, Sector 21, Rourkela`)  
> **Branch:** `round-2`

---

## 🔗 Official Submission Links

| Deliverable | URL |
|---|---|
| **Live WebGL App** | [https://nammaspace-digital-twin.vercel.app](https://nammaspace-digital-twin.vercel.app) |
| **GitHub Repository (`round-2`)** | [https://github.com/Kaish-sheikh/nammaspace-digital-twin/tree/round-2](https://github.com/Kaish-sheikh/nammaspace-digital-twin/tree/round-2) |
| **Google Drive Submission Folder** | [https://drive.google.com/drive/folders/1FgQqW-y3jFla3ysb4LY0sK8n-7_FsH7v?usp=sharing](https://drive.google.com/drive/folders/1FgQqW-y3jFla3ysb4LY0sK8n-7_FsH7v?usp=sharing) |
| **Technical Abstract (PDF)** | [https://drive.google.com/file/d/1kgsg--VtIvRGHOoFlGfkjZkv_JH3vQCK/view?usp=sharing](https://drive.google.com/file/d/1kgsg--VtIvRGHOoFlGfkjZkv_JH3vQCK/view?usp=sharing) |
| **Narrated Walkthrough Video (MP4)** | [https://drive.google.com/file/d/1nF6EgkpQBGbJdQyIJWhwcwhd-UyK2DH3/view?usp=sharing](https://drive.google.com/file/d/1nF6EgkpQBGbJdQyIJWhwcwhd-UyK2DH3/view?usp=sharing) |
| **Raw 4K Video Captures Folder** | [https://drive.google.com/drive/folders/1fqtCLYgKc-cwixGaLp_nDa-K8bxQUZAb?usp=sharing](https://drive.google.com/drive/folders/1fqtCLYgKc-cwixGaLp_nDa-K8bxQUZAb?usp=sharing) |

---

## Overview

NammaSpace transforms unedited monocular smartphone 4K videos (`OnePlus 9R`, 3840×2160 @ 30 fps) into production-grade, metric-scale interactive **3D Gaussian Splatting (3DGS)** digital twins running at locked 60 FPS in standard desktop and mobile browsers.

The platform showcases two complete photorealistic environments:
1. **My Floor Digital Twin (`myfloor.ksplat`)**: `3,052,834` splats (`70.11 MB`), mapped to an authentic 22.5°-rotated real-world floor layout with 7 functional zones and 22.5°-aligned Oriented Bounding Box (OBB) sliding collision.
2. **Apartment Digital Twin (`apartment.ksplat`)**: `2,983,629` splats (`68.43 MB`), featuring an executive 6-zone residence with custom partition walls, furniture colliders, and high-precision spatial pathfinding.

Both environments load dynamically without full-page refreshes via the **Multi-Environment Space Switcher** or direct deep-links (`?env=apartment` / `?env=myfloor`).

---

## Key Round 2 Innovations

### 1. Photorealistic 3DGS Compression & RANSAC Leveling
- Monocular video frames trained via Postshot v1.1.69 radiance fields.
- Floor planes leveled to exact metric elevation ($Y = 0.0$ at floor, $+Y$ up) using custom Python RANSAC plane fitting.
- Compressed to binary `.ksplat` format with zero visual loss, keeping both models under `70 MB` (strictly below GitHub's `100 MB` limit).

### 2. High-Precision Sliding Collision Engine
- Custom 2D Circle-vs-OBB/AABB sliding collision solver (`viewer/src/navigation/voxelCollider.js`) with 8-pass iterative push-out.
- Continuous tangential velocity redirection prevents camera hitching, corner snagging, or penetration through walls and furniture.
- **Collision Toggle (`C`)**: Allows soft navigation through interior furniture while permanently preserving solid exterior boundary containment.

### 3. Obstacle-Aware A* Grid Pathfinding & AR Ribbon Guidance
- 8-connected grid pathfinder (`viewer/src/navigation/pathfinder.js`) operating at $0.25\text{ m}$ resolution with $0.35\text{ m}$ dual-orthogonal clearance to prevent diagonal corner-cutting.
- Centripetal Catmull-Rom spline smoothing renders an illuminated AR floor ribbon elevated at $Y = 0.045\text{ m}$ with travelling guide arrows.
- Turn-by-turn Spatial GPS guidance banner displays live distance ($1.3\text{ m/s}$ walking velocity) and direction to destination.

### 4. Dual-Mode Spatial GPS & Architectural Blueprint
- **Dynamic Minimap Radar (`M`)**: Heading-up dynamic radar rotates smoothly beneath the player with contextual auto-zoom based on movement speed.
- **2D Architectural Blueprint (`Shift+M`)**: Interactive CAD blueprint overlay displaying color-coded functional zones, wall lines, and furniture footprints with pan, zoom, and one-click teleportation.

### 5. Multi-Mode Cinematic Views
- **Dollhouse Orbit Mode (`V`)**: Lifts camera into an aerial perspective with environment-specific focal framing and orbit damping.
- **Cinematic Drone Tour (`T`)**: Automated spline-driven camera flight across registered landmarks.
- **Landmark Search (`/`)**: Instant keyword filtering across all room zones, equipment, and points of interest.

---

## Controls

| Input | Action |
|---|---|
| `W`, `A`, `S`, `D` / Arrow Keys | Walk forward, left, backward, right (`Shift` to sprint) |
| Mouse Drag / Click Canvas | Look around (`Esc` to release pointer lock) |
| `/` | Focus search bar across POIs, rooms, and appliances |
| `M` | Expand / collapse GTA-style dynamic minimap radar |
| `Shift + M` | Open interactive 2D Architectural CAD Blueprint modal |
| `C` | Toggle interior furniture collision (`Collision: ON / OFF`) |
| `V` | Toggle Dollhouse Orbit perspective |
| `T` | Toggle automated cinematic drone tour |
| `R` | Reset camera position to room entrance spawn |

---

## Local Development & Testing

### Prerequisites
- **Node.js** `>= 18.0.0`
- **npm** `>= 9.0.0`
- WebGL 2.0 capable browser (Google Chrome, Microsoft Edge, Brave)

### Installation & Run
```bash
# Clone the round-2 branch
git clone -b round-2 https://github.com/Kaish-sheikh/nammaspace-digital-twin.git
cd nammaspace-digital-twin/viewer

# Install dependencies
npm install

# Start local development server
npm run dev
```
Open [http://localhost:5173/](http://localhost:5173/) or [http://localhost:5173/?env=apartment](http://localhost:5173/?env=apartment) in your browser.

### Production Build
```bash
npm run build
```

### Automated Test Suite
```bash
# Run all 154 unit and spatial engine tests
node tests/spatial_engine.test.js
node tests/test_minimap_gta6.cjs
node tests/test_navigation_fixes.cjs
node tests/test_myfloor_collision.mjs
node tests/test_apartment_collision.mjs
```

---

## Project Structure
```text
nammaspace-digital-twin/
├── README.md                          # Competition overview & documentation
├── package.json                       # Root script orchestrator
└── viewer/
    ├── index.html                     # WebGL canvas shell & HUD telemetry
    ├── vite.config.js                 # Vite configuration (port 5173)
    ├── public/
    │   ├── myfloor.ksplat             # My Floor 3DGS model (3.05M splats, 70.11 MB)
    │   ├── apartment.ksplat           # Apartment 3DGS model (2.98M splats, 68.43 MB)
    │   └── favicon.svg                # Application branding
    ├── src/
    │   ├── main.js                    # Core Three.js render loop & space switcher
    │   ├── style.css                  # HUD, minimap & blueprint styling
    │   ├── data/
    │   │   ├── floorplans.js          # Architectural zones & wall geometries
    │   │   ├── obstacles.js           # OBB/AABB collision barriers & approach points
    │   │   └── pois.js                # Points of interest metadata & tags
    │   ├── navigation/
    │   │   ├── pathfinder.js          # 8-connected A* search & spline builder
    │   │   ├── pathRenderer.js        # AR floor ribbon & directional arrows
    │   │   └── voxelCollider.js       # Circle-vs-OBB sliding collision solver
    │   └── ui/
    │       ├── blueprintModal.js      # 2D CAD blueprint modal (Shift+M)
    │       ├── minimapRenderer.js     # Heading-up radar engine (M)
    │       └── searchUI.js            # POI autocomplete search controller
    └── tests/
        ├── spatial_engine.test.js     # Collision & vector slide test suite
        ├── test_minimap_gta6.cjs      # Dynamic radar minimap test suite
        ├── test_navigation_fixes.cjs  # AR ribbon & pin surface test suite
        ├── test_myfloor_collision.mjs # 22.5° OBB myfloor collision suite
        └── test_apartment_collision.mjs # Apartment boundary & A* navigation suite
```

---

## Open-Source & Tooling Credits

| Tool / Library | Version | Purpose | License |
|---|---|---|---|
| [Three.js](https://threejs.org/) | `^0.186.1` | WebGL rendering, camera, raycasting & controls | MIT |
| [@mkkellogg/gaussian-splats-3d](https://github.com/mkkellogg/GaussianSplats3D) | `^0.4.7` | 3DGS `.ksplat` streaming & WebGL sorting | MIT |
| [GSAP](https://gsap.com/) | `^3.15.1` | Smooth camera easing & UI transitions | Standard |
| [Vite](https://vite.dev/) | `^8.3.0` | Build tooling & hot-module dev server | MIT |
| [Jawset Postshot](https://www.jawset.com/) | Desktop | 3DGS reconstruction from monocular 4K video | Commercial EULA |
| [Vercel](https://vercel.com/) | Cloud | Global Edge static CDN hosting | Cloud Platform |

*(No private API keys, proprietary tokens, or environment credentials are required or stored in this repository.)*
