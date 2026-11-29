================================================================================
NAMMASPACE — 3D DIGITAL TWIN & SPATIAL NAVIGATION ENGINE
IIT BOMBAY TECHFEST 2026–27 | ROUND 2 OFFICIAL SUBMISSION
================================================================================

TEAM IDENTIFIER: TM-F5DDFC6439C
TEAM NAME:       Team Kaish
PARTICIPANT:     Kaish Sheikh
INSTITUTION:     Guru Nanak Public School, Sector-21, Rourkela, Odisha

--------------------------------------------------------------------------------
SUBMISSION REPOSITORY & LIVE LINKS
--------------------------------------------------------------------------------
1. Live WebGL Application:
   https://nammaspace-digital-twin.vercel.app

2. GitHub Repository (Round 2 Branch):
   https://github.com/Kaish-sheikh/nammaspace-digital-twin/tree/round-2

3. Technical Abstract (PDF):
   https://drive.google.com/file/d/14Pz2pDmkSCHwcwQ6n8QQNEqeeLwjUovc/view?usp=sharing

4. Narrated Walkthrough Video (MP4 / Folder):
   https://drive.google.com/drive/folders/10CzPKfxc79nTRogayNUlDwI7TqnEVrZk?usp=sharing

5. Master Google Drive Submission Folder:
   https://drive.google.com/drive/folders/13wrr5f5LbR1NsZKxFpPIDMYmoMxrhy2P?usp=sharing

6. Raw 4K Video Captures Folder:
   https://drive.google.com/drive/folders/1A0JPKdpVtJ13wpoWwjN4FbwWg0pOSKpM?usp=sharing

--------------------------------------------------------------------------------
SUBMISSION DIRECTORY STRUCTURE
--------------------------------------------------------------------------------
D:\TM-F5DDFC6439C_TeamKaish\
├── Abstract_TM-F5DDFC6439C.pdf          (Technical Abstract, 5 pages)
├── links.txt                            (Verified URLs and deliverable endpoints)
├── README.txt                           (This master submission overview)
├── NARRATION_SCRIPT.md                  (Casual walkthrough script for video recording)
├── raw_capture/ (also accessible via raw_video/) (11 unedited 4K MP4 smartphone passes)
│   ├── capture_log.csv                  (Metadata, timestamps, device SOP)
│   ├── capture_log.xlsx                 (Formatted Excel metadata workbook)
│   ├── R01_GF_MidPass.mp4               (My Floor Pass 1: Eye-level perimeter)
│   ├── R02_GF_UpperPass.mp4             (My Floor Pass 2: Ceilings & fixtures)
│   ├── R03_GF_LowerObjectPass.mp4       (My Floor Pass 3: Flooring & baseboards)
│   ├── R04_APT_SurveyPass_173809.mp4    (Apartment Pass 1: Preliminary scan)
│   ├── R05_APT_EveningPass_210810.mp4   (Apartment Pass 2: Evening lighting)
│   ├── R06_APT_LivingFoyerConcourse_182159.mp4 (Apartment Pass 3: Living & Foyer)
│   ├── R07_APT_BedroomStudyDetail_182756.mp4   (Apartment Pass 4: Bedroom & Study)
│   ├── R08_APT_FullPerimeterLoop_182824.mp4    (Apartment Pass 5: 8-min full loop)
│   ├── R09_APT_KitchenDiningPass_184216.mp4    (Apartment Pass 6: Kitchen & Dining)
│   ├── R10_APT_CeilingFixturesPass_184938.mp4  (Apartment Pass 7: Ceiling fixtures)
│   ├── R11_APT_FloorThresholdPass_184943.mp4   (Apartment Pass 8: Floor thresholds)
│   └── README.txt                       (Capture integrity declaration)
└── video/
    ├── walkthrough_video_TM-F5DDFC6439C.mp4 (Recorded narrated walkthrough video)
    └── README.txt                       (Video specifications & checklist)

--------------------------------------------------------------------------------
HIGHLIGHTS & ARCHITECTURAL FEATURES
--------------------------------------------------------------------------------
- Dual Photorealistic 3DGS Environments:
  * Apartment Twin (2.98M splats, 68.4 MB .ksplat, default entry on load)
  * My Floor Twin (3.05M splats, 70.1 MB .ksplat, 22.5° rotated real-world floor)
- 1:1 Metric Scale RANSAC Floor Plane Leveling (Y = 0.0 at floor, +Y up)
- Continuous 2D Circle-vs-OBB/AABB Sliding Collision Solver (8 solver passes)
- 8-Connected Obstacle-Aware A* Grid Pathfinder with 35cm Dual-Orthogonal Margin
- Centripetal Catmull-Rom AR Floor Ribbon & Directional Guide Arrows
- GTA VI-Style Dynamic Minimap Radar with Contextual Velocity Auto-Zoom (Key M)
- Interactive 2D Architectural CAD Blueprint with Zone Teleportation (Shift+M)
- Instant Spatial Search Bar across all rooms, appliances & landmarks (Key /)
- Aerial Dollhouse Orbit Perspective (Key V) & Automated Drone Tour (Key T)
- Collision Toggle Mode (Key C) & Entrance Spawn Reset (Key R)
- 100% Passed Test Coverage (154/154 automated unit & collision tests)
================================================================================
