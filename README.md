# NammaSpace — 1:1 Metric 3D Digital Twin & Spatial Navigation Engine (Finals)

> **IIT Bombay Techfest 2026–27 | NammaSpace Challenge — Grand Finale Submission**  
> **Team ID:** `TM-F5DDFC6439C` | **Team Name:** Team Kaish (Solo)  
> **Participant:** Kaish Sheikh (`Class 11 — Guru Nanak Public School, Sector 21, Rourkela, Odisha`)  
> **Branch:** `main`

---

## Live View & Repository Links

| Deliverable | Link |
|---|---|
| **Live WebGL Digital Twin** | [https://nammaspace-digital-twin.vercel.app](https://nammaspace-digital-twin.vercel.app) |
| **GitHub Repository (`main`)** | [https://github.com/Kaish-sheikh/nammaspace-digital-twin](https://github.com/Kaish-sheikh/nammaspace-digital-twin) |
| **Final Presentation Deck (`PPTX`)** | [`docs/NammaSpace_Techfest_Finals.pptx`](docs/NammaSpace_Techfest_Finals.pptx) |

---

## Project Overview

NammaSpace converts monocular 4K smartphone video into a **1:1 metric-scale, walkable 3D Gaussian Splatting (3DGS)** indoor digital twin running at **60 FPS** directly in a web browser with zero plugins or app installs.

- **Active Venue:** **Namma Auditorium Final (`namma_auditorium_final`)**
- **Splat Density:** `2,990,533` splats (`68.59 MB` compressed `.ksplat`, cleaned in SuperSplat)
- **Metric Alignment:** Boundary-aware RANSAC ground plane at `Y = 0.0 m`, scaled `1:1` (`1.28x`) using `160 mm` AprilTag references, with natural human eye level (`1.48 m`).
- **Default Spawn POV:** Main Stage (`+0.41 m` deck) overlooking all 8 seating rows and both rear entry gates.

---

## Key Live Viewer Features

1. **Stepped Elevation Zones & Accessible Stage:**
   - Walking along the North and South side aisles smoothly climbs **8 stepped seating risers (`+0.08 m` to `+0.80 m`)**.
   - The **Main Stage (`+0.41 m`)** is fully walkable via the front stage step (`+0.20 m`).
2. **4 Key POIs (`Main Entry Gates`, `Fire Exit`, `Main Stage`):**
   - `Main Entry Gate 1 (North)`
   - `Main Entry Gate 2 (South)`
   - `Fire Exit Door`
   - `Main Stage (Walk On Stage)`
3. **Interactive 88-Seat View Inspector:**
   - Pick any **Row (`1–8`)** and **Seat (`1–11`)** to sit at realistic seated eye height (`floorY + 1.05 m`) and preview the exact sightline toward the stage; press `WASD` or click **Stand Up** to step back onto the nearest aisle.
4. **Collision-Aware A\* Navigation & Spatial GPS:**
   - Continuous 2D Circle-vs-AABB/OBB sliding collision around perimeter walls and the 8-row seating block (`C` to toggle).
   - **A\*** pathfinding renders a terrain-hugging **3D Floor Ribbon** + gliding directional arrow that climbs stairs and stage steps, paired with a live **`1:1 SCALE` Spatial GPS** minimap (`M` to expand, `Shift+M` for 2D blueprint).

---

## Field Capture SOP (30-Minute Solo Capture)

- **Hardware:** Standard Android smartphone (zero LiDAR rig or 360 camera).
- **Capture Time:** Completed the full on-site SOP in **30 minutes** (`7` overlapping `4K 60fps` videos).
- **Scope:** Due to tight time as a solo competitor, capture focused completely on the main auditorium hall (both rear entry gates, North/South stepped aisles, 8 seating rows, and full stage) with slower passes around dark stage curtains and stair risers for strong frame overlap.
- **Scale Anchors:** Placed printed `160 mm` (`tag36h11`) AprilTags inside the hall as physical ground-truth rulers.

---

## End-to-End Reconstruction Pipeline

```
[7x 4K 60fps Videos] ─► [FFmpeg + OpenCLIP Anti-Merge + AprilTags] ─► [Constrained COLMAP / GLOMAP]
                                                                                   │
[60 FPS Three.js Viewer] ◄─ [RANSAC Y=0.0 + 1:1 Scale + .ksplat] ◄─ [Postshot Splat3 100k + SuperSplat]
```

- **OpenCLIP Anti-Merge Check (`pipeline/core/room_analyzer.py`):** Detects visual aliasing across lookalike rooms/doorways before SfM pose locking.
- **True-Color WebGL Rendering (`viewer/src/main.js`):** Uses `THREE.NoToneMapping`, `splatScale: 0.88`, `kernel2DSize: 0.08`, and `splatAlphaRemovalThreshold: 28` for crisp edges and natural Postshot/SuperSplat colors.

---

## Repository Structure

```text
├── viewer/                         # Three.js + GaussianSplats3D WebGL Digital Twin
│   ├── public/venues/
│   │   └── namma_auditorium_final/ # Calibrated 2.99M .ksplat + scene.json (POIs, bounds, tiers, seats)
│   ├── src/
│   │   ├── main.js                 # Core 60 FPS WebGL viewer, elevation climber, Seat View Inspector
│   │   ├── data/                   # venueLoader.js, pois.js, obstacles.js, floorplans.js
│   │   ├── navigation/             # A* pathfinder.js, pathRenderer.js, voxelCollider.js
│   │   └── ui/                     # minimapRenderer.js, blueprintModal.js, searchUI.js
├── pipeline/                       # Python Reconstruction, OpenCLIP & Metric Calibration Studio
│   ├── core/                       # room_analyzer.py, constrained_sfm.py, metric_calibrator.py, etc.
│   ├── studio/                     # FastAPI web studio server & UI
│   └── tests/                      # Pytest suite
└── docs/                           # Final presentation deck (NammaSpace_Techfest_Finals.pptx)
```

---

## Running Locally

### 1. WebGL Viewer
```bash
cd viewer
npm install
npm run build
npm run preview -- --host 127.0.0.1 --port 4173
```
Open `http://127.0.0.1:4173/` in Chrome/Edge/Brave.

### 2. Pipeline Unit Tests
```bash
pipeline\.venv\Scripts\python.exe -m pytest pipeline/tests/test_pipeline.py -v
```
