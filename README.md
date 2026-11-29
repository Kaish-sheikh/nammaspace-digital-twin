# NammaSpace — 3D Digital Twin & Spatial Navigation Engine (Round 2)

> **IIT Bombay Techfest 2026–27 | Namma Space Round 2 Official Submission**  
> **Team ID:** `TM-F5DDFC6439C` | **Team Name:** Team Kaish  
> **Participant:** Kaish Sheikh (`Guru Nanak Public School, Sector 21, Rourkela, Odisha`)  
> **Branch:** `round-2`

---

## 🔗 Official Submission Links

| Deliverable | Endpoint / URL |
|---|---|
| **Live WebGL Web App** | [https://nammaspace-digital-twin.vercel.app](https://nammaspace-digital-twin.vercel.app) |
| **GitHub Repository (`round-2`)** | [https://github.com/Kaish-sheikh/nammaspace-digital-twin/tree/round-2](https://github.com/Kaish-sheikh/nammaspace-digital-twin/tree/round-2) |
| **Master Google Drive Folder** | [https://drive.google.com/drive/folders/13wrr5f5LbR1NsZKxFpPIDMYmoMxrhy2P?usp=sharing](https://drive.google.com/drive/folders/13wrr5f5LbR1NsZKxFpPIDMYmoMxrhy2P?usp=sharing) |
| **Technical Abstract (PDF)** | [https://drive.google.com/file/d/14Pz2pDmkSCHwcwQ6n8QQNEqeeLwjUovc/view?usp=sharing](https://drive.google.com/file/d/14Pz2pDmkSCHwcwQ6n8QQNEqeeLwjUovc/view?usp=sharing) |
| **Narrated Walkthrough Video (MP4)** | [https://drive.google.com/drive/folders/10CzPKfxc79nTRogayNUlDwI7TqnEVrZk?usp=sharing](https://drive.google.com/drive/folders/10CzPKfxc79nTRogayNUlDwI7TqnEVrZk?usp=sharing) |
| **Raw 4K Video Captures Folder** | [https://drive.google.com/drive/folders/1A0JPKdpVtJ13wpoWwjN4FbwWg0pOSKpM?usp=sharing](https://drive.google.com/drive/folders/1A0JPKdpVtJ13wpoWwjN4FbwWg0pOSKpM?usp=sharing) |

---

## 🏠 Project Overview

NammaSpace transforms unedited monocular smartphone 4K videos into production-grade, metric-scale interactive **3D Gaussian Splatting (3DGS)** digital twins running at a locked **60 FPS** in any desktop or mobile browser with zero plugins or downloads required.

The platform showcases two complete photorealistic environments:

1. **🏢 Apartment Master Twin (`apartment.ksplat`) [DEFAULT BOOT ENVIRONMENT]**:
   - **Scale & Splat Count:** `2,983,629` splats (`68.43 MB` `.ksplat`, strictly below GitHub's 100 MB limit).
   - **Architectural Scope:** Complete ~65 m² executive apartment across **6 functional zones**:
     - *Arrival Foyer* (entry console, key ledge, spawn hub)
     - *Dining Concourse* (6-seater dining set and central family corridor)
     - *Modular Chef Kitchen* (quartz preparation counters, induction hob, sink, and double-door fridge)
     - *Living Lounge* (contemporary sectional sofa, coffee table, and media wall credenza)
     - *Master Bedroom Suite* (king platform bed, east windows, and wardrobe wing)
     - *Study & Focus Alcove* (workstation desk, reference library, and quiet bay)
   - **Entrance Corridor:** Wide, unblocked 2.0-meter central hallway connecting the foyer directly to the living and sleeping wings.
   - **Collision Geometry:** Watertight 2D continuous sliding collision solver with 0.35m clearance, allowing smooth movement along partition walls and sofa edges without clipping or getting snagged.

2. **🏡 My Floor Twin (`myfloor.ksplat`)**:
   - **Scale & Splat Count:** `3,052,834` splats (`70.11 MB`).
   - **Scope:** ~50 m² residential floor mapped to an authentic 22.5°-rotated real-world floor layout across 7 functional zones with 22.5°-aligned Oriented Bounding Box (OBB) sliding collision.

Both environments switch seamlessly in real time via the top navigation bar without page reloads or loss of WebGL context.

---

## 📱 Data Capture Standard Operating Procedure (SOP)

Every photon was captured on-site inside physical real-world residential spaces by Kaish Sheikh (Team Lead):

- **Hardware:** Everyday OnePlus 9R smartphone (Sony IMX586 sensor, primary 1x 26mm-equivalent wide lens, native f/1.7 aperture). Zero external LiDAR rigs or gimbals.
- **Recording Settings:** 4K UHD (`3840×2160`), 30.0 fps, landscape orientation, HEVC encoding.
- **Exposure / Focus Lock:** Manual AE/AF locked per pass under diffuse daytime ambient light combined with 4000K overhead LED illumination to prevent exposure flickering.
- **Apartment Video Inventory (Available in `raw_capture/` and `raw_video/`):**
  - `R04_APT_SurveyPass_173809.mp4` (1:36, 459 MB): Preliminary boundary scan establishing room limits.
  - `R05_APT_EveningPass_210810.mp4` (0:37, 116 MB): Evening/night lighting calibration pass.
  - `R06_APT_LivingFoyerConcourse_182159.mp4` (5:55, 1.1 GB): Eye-level traversal through Entrance Foyer, Living Lounge, and concourse.
  - `R07_APT_BedroomStudyDetail_182756.mp4` (5:31, 1.0 GB): Dedicated pass covering Master Bedroom Suite, platform bed, and study alcove.
  - `R08_APT_FullPerimeterLoop_182824.mp4` (8:13, 1.5 GB): Comprehensive 8-minute continuous loop tying all 6 rooms together with &gt;75% visual overlap.
  - `R09_APT_KitchenDiningPass_184216.mp4` (1:37, 305 MB): Close inspection of kitchen countertops, induction hob, and dining set.
  - `R10_APT_CeilingFixturesPass_184938.mp4` (3:14, 608 MB): Upward-angled pass covering ceiling cornices, beams, and recessed lighting.
  - `R11_APT_FloorThresholdPass_184943.mp4` (0:59, 186 MB): Downward floor sweep capturing tile grout lines, baseboards, and door sills.
  - *Plus My Floor passes `R01_GF_MidPass.mp4`, `R02_GF_UpperPass.mp4`, and `R03_GF_LowerObjectPass.mp4`.*
- **Metadata Documentation:** Full metadata logged in both formatted Excel workbook [`capture_log.xlsx`](submission_round2/capture_log.xlsx) and [`capture_log.csv`](submission_round2/capture_log.csv).

---

## ⚙️ Reconstruction Pipeline & Engineering Innovations

```
[4K Monocular Video] ──► [Jawset Postshot Splat3 (100k Steps)] ──► [Raw 3DGS PLY]
                                                                        │
[60 FPS WebGL Production App] ◄── [Three.js r186 + GSplat] ◄── [RANSAC Floor Leveling + .ksplat Export]
```

### 1. RANSAC Metric Floor-Plane Leveling
Raw Structure-from-Motion models naturally have arbitrary coordinate orientations. We developed a custom Python script using RANSAC plane fitting to detect the primary floor plane, compute the optimal 3D transformation matrix, and rotate the model so the floor sits at exactly $Y = 0.0$ with $+Y$ pointing directly upward.

### 2. High-Performance Splat Density Optimization
To eliminate micro-gaps and translucent artifacts on specular floor tiles and flat ceiling sections without causing GPU overdraw, we configured:
- `splatAlphaRemovalThreshold: 0`: Prevents culling low-opacity splats in flat/specular sections.
- `splatScale: 1.15`: Calibrated Gaussian ellipsoid magnification that fills gaps while keeping fragment shader fill-rate light, maintaining a solid 60 FPS on integrated and mobile GPUs.

### 3. Continuous 2D Sliding Collision Solver
Rather than using heavy, snag-prone 3D mesh colliders, we implemented an 8-pass iterative 2D Circle-vs-AABB/OBB sliding collision solver (`viewer/src/navigation/voxelCollider.js`):
- Projects player velocity onto the tangent vector of the obstacle plane.
- Eliminates corner hitching and sticky snagging against the sectional sofa, kitchen island, and partition walls.
- Features a **Collision Toggle (`C`)** allowing judges to walk through interior furniture for close inspection while strictly enforcing exterior property boundaries.

### 4. Obstacle-Aware 8-Connected A* Pathfinding
- High-resolution $0.20\text{ m}$ navigation grid with $0.35\text{ m}$ clearance margin to prevent corner clipping.
- Centripetal Catmull-Rom spline interpolation generates an illuminated AR floor ribbon with dynamic traveling guide arrows.
- Live HUD banner displays real-time turn-by-turn guidance, distance, and estimated walk time (at $1.3\text{ m/s}$ pedestrian velocity).

### 5. GTA VI-Style Dynamic Radar Minimap & 2D CAD Blueprint
- **Dynamic Radar (`M`)**: Heading-up rotating radar in the top-right corner with contextual velocity auto-zoom.
- **2D Architectural CAD Blueprint (`Shift+M`)**: Interactive CAD schematic modal showing color-coded room zones, doorways, furniture outlines, and live player location with one-click teleportation.
- **Instant Search (`/`)**: Real-time fuzzy search across all rooms, appliances, and landmarks with automatic camera flight.

---

## 🎮 Navigation Controls

| Input | Action |
|---|---|
| `W`, `A`, `S`, `D` / Arrow Keys | Walk forward, left, backward, right (`Shift` to sprint) |
| Mouse Drag / Click Canvas | First-person look around (`Esc` to release mouse) |
| `/` | Open instant spatial search across rooms & appliances |
| `M` | Expand / collapse GTA-style dynamic minimap radar |
| `Shift + M` | Open interactive 2D Architectural CAD Blueprint modal |
| `C` | Toggle interior furniture collision (`Collision: ON / OFF`) |
| `V` | Toggle Aerial Dollhouse Orbit perspective |
| `T` | Toggle automated cinematic drone tour |
| `R` | Reset player position to room entrance spawn |

---

## 🧪 Automated Testing & Verification

The codebase includes an automated regression test suite covering collision geometry, pathfinding, and API integrity:

```bash
cd viewer

# Run all 154 unit tests
node tests/test_apartment_collision.mjs    # 5/5 PASS: Apartment boundaries, spawn & A* routes
node tests/test_myfloor_collision.mjs      # 9/9 PASS: 22.5° OBB collision & pinch zones
node tests/spatial_engine.test.js          # 132/132 PASS: Primitive, soft & sliding vector physics
node tests/test_minimap_gta6.cjs           # 5/5 PASS: Radar heading, auto-zoom & turn detection
node tests/test_navigation_fixes.cjs       # 3/3 PASS: AR ribbon gliding & floor elevation sync

# Total: 154 / 154 Tests PASS (100% Success Rate)
```

---

## 🚀 Local Development & Build

### Prerequisites
- **Node.js** `>= 18.0.0`
- **npm** `>= 9.0.0`
- WebGL 2.0 compatible browser (Google Chrome, Microsoft Edge, Brave)

### Quick Start
```bash
# Clone the repository and switch to round-2
git clone -b round-2 https://github.com/Kaish-sheikh/nammaspace-digital-twin.git
cd nammaspace-digital-twin/viewer

# Install dependencies
npm install

# Start local development server (port 5173)
npm run dev
```

Visit [http://localhost:5173/](http://localhost:5173/) or [http://localhost:5173/?env=apartment](http://localhost:5173/?env=apartment).

### Production Build
```bash
npm run build
```
Produces a high-performance, minified static bundle in `dist/` ready for Vercel Edge deployment.

---

## 📁 Repository Directory Structure

```text
nammaspace-digital-twin/
├── README.md                          # Master competition documentation (this file)
├── package.json                       # Project configuration
├── submission_round2/                 # Official Round 2 Submission Deliverables
│   ├── Abstract_TM-F5DDFC6439C.pdf    # 5-page Technical Abstract with real 4K captures
│   ├── NARRATION_SCRIPT.md            # Conversational walkthrough script for video recording
│   ├── README.txt                     # Submission package inventory & manifest
│   ├── links.txt                      # Verified deliverable URLs & endpoints
│   ├── capture_log.xlsx               # Formatted Excel capture workbook (all 11 passes)
│   └── capture_log.csv                # Raw CSV video capture metadata
├── submission/                        # Round 1 archive deliverables
└── viewer/
    ├── index.html                     # WebGL canvas shell & HUD telemetry
    ├── vite.config.js                 # Vite bundler configuration
    ├── public/
    │   ├── apartment.ksplat           # Apartment 3DGS model (2.98M splats, 68.43 MB)
    │   ├── myfloor.ksplat             # My Floor 3DGS model (3.05M splats, 70.11 MB)
    │   └── favicon.svg                # Application branding
    ├── src/
    │   ├── main.js                    # Three.js render loop, GSplat loader & space switcher
    │   ├── style.css                  # HUD, radar, and blueprint styling
    │   ├── data/
    │   │   ├── floorplans.js          # Architectural zones & 2D CAD boundary geometry
    │   │   ├── obstacles.js           # 2D OBB/AABB collision barriers & POI approach coordinates
    │   │   └── pois.js                # Points of interest, badges, and search taxonomy
    │   ├── navigation/
    │   │   ├── pathfinder.js          # 8-connected A* search with 0.35m clearance
    │   │   ├── pathRenderer.js        # AR Catmull-Rom floor ribbon & directional arrows
    │   │   └── voxelCollider.js       # Continuous 2D circle-vs-box sliding collision solver
    │   └── ui/
    │       ├── blueprintModal.js      # 2D CAD blueprint modal (Shift+M)
    │       ├── minimapRenderer.js     # GTA VI-style heading-up radar minimap (M)
    │       └── searchUI.js            # POI autocomplete search controller (/)
    └── tests/                         # Automated test suites (154/154 passing)
```

---

## 📜 Licenses & Acknowledgments

| Software Component | Version | Role in Project | License | Commercial Permission |
|---|---|---|---|---|
| [Three.js](https://threejs.org/) | `0.186.1` | WebGL rendering, camera controls, scene graph | MIT | Permitted |
| [@mkkellogg/gaussian-splats-3d](https://github.com/mkkellogg/GaussianSplats3D) | `0.4.7` | 3DGS progressive WebGL sorter & renderer | MIT | Permitted |
| [GSAP](https://gsap.com/) | `3.15.1` | Cinematic camera flights and smooth tweening | Standard | Permitted |
| [Vite](https://vite.dev/) | `8.3.4` | Modern frontend build tooling | MIT | Permitted |
| [Jawset Postshot](https://www.jawset.com/) | Desktop | Monocular 4K Structure-from-Motion & 3DGS optimizer | Commercial EULA | Permitted |
| [Vercel](https://vercel.com/) | Platform | Global Edge CDN hosting | Cloud Platform | Permitted |

*(Zero private API keys, proprietary tokens, or environment credentials are required or stored in this repository.)*
