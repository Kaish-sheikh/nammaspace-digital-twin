# 🎨 NammaSpace Design System & Figma Integration Rules
**Project:** NammaSpace 3D Digital Twin (IIT Bombay Techfest 2026–27)  
**Location:** `viewer/` (Vite + Vanilla JS + Three.js + GSAP + 3DGS)  
**Target:** Figma Model Context Protocol (MCP) & Component Mapping  

---

## 1. Token Definitions

### Location & Structure
Design tokens are centralized in [`viewer/src/style.css`](file:///C:/Users/LENOVO/nammaspace-digital-twin/viewer/src/style.css#L1-L30) using standard CSS Custom Properties under the `:root` pseudo-class:

```css
:root {
  /* Surface & Glass Backgrounds */
  --bg-base: #080a0f;
  --glass-bg: rgba(15, 20, 32, 0.78);
  --glass-bg-hover: rgba(24, 32, 50, 0.88);
  --glass-border: rgba(255, 255, 255, 0.12);
  --glass-border-focus: rgba(59, 130, 246, 0.55);

  /* Accent & Category Colors */
  --accent-cyan: #3b82f6;
  --accent-cyan-glow: rgba(59, 130, 246, 0.3);
  --accent-blue: #2563eb;
  --accent-emerald: #10b981;
  --accent-emerald-glow: rgba(16, 185, 129, 0.35);
  --accent-magenta: #818cf8;
  --accent-magenta-glow: rgba(129, 140, 248, 0.3);
  --accent-gold: #f59e0b;

  /* Typography Colors */
  --text-main: #f8fafc;
  --text-muted: #94a3b8;
  --text-dim: #64748b;

  /* Font Families */
  --font-sans: 'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, sans-serif;
  --font-mono: 'JetBrains Mono', monospace;

  /* Corner Radii */
  --radius-sm: 8px;
  --radius-md: 12px;
  --radius-lg: 18px;
  --radius-full: 9999px;

  /* Blur & Elevation */
  --blur-hud: blur(20px);
}
```

### Figma Token Mapping Table
| Figma Variable | CSS Variable | Value | Purpose |
| :--- | :--- | :--- | :--- |
| `Color/Base/Background` | `--bg-base` | `#080a0f` | Global canvas backdrop |
| `Color/Glass/Surface` | `--glass-bg` | `rgba(15, 20, 32, 0.78)` | Glassmorphic HUD containers |
| `Color/Glass/Border` | `--glass-border` | `rgba(255, 255, 255, 0.12)` | 1px subtle container dividers |
| `Color/Primary/Cyan` | `--accent-cyan` | `#3b82f6` | Brand accents, primary actions |
| `Color/Accent/Emerald` | `--accent-emerald` | `#10b981` | Navigation routes, active states |
| `Color/Accent/Warning` | `--accent-gold` | `#f59e0b` | Calibration markers, alerts |
| `Typography/Family/Sans` | `--font-sans` | `'Plus Jakarta Sans'` | Headers, buttons, card copy |
| `Typography/Family/Mono` | `--font-mono` | `'JetBrains Mono'` | Telemetry, distances, compass |
| `Radius/Medium` | `--radius-md` | `12px` | Cards, buttons, dialogs |
| `Radius/Full` | `--radius-full` | `9999px` | Badges, pills, toggles |

---

## 2. Component Library & Architecture

NammaSpace uses a **zero-overhead, high-performance DOM HUD architecture** overlaid on a full-screen WebGL canvas (`position: fixed; z-index: 0`). The UI elements float in specific spatial screen quadrants:

```
+-----------------------------------------------------------------------------------------------+
| Top Header (#command-header)                                                                  |
| [Brand Cluster] [Environment Switcher]       [Spatial Telemetry]       [Collision] [Tour] [?] |
+-----------------------------------------------------------------------------------------------+
|                                                                                               |
| Left Dock (#waypoint-dock)                                            Top-Right Minimap Radar |
| [Search Bar]                                                          (#minimap-container)    |
| [Pins Toggle]                                                         • 2D Canvas Radar       |
| [Waypoint Cards]                                                      • Cardinal Compass      |
|                                                                       • Dynamic A* Route      |
|                                                                                               |
|                                     Center Viewport                                           |
|                            [3D Gaussian Radiance Field]                                       |
|                                [AR Glowing Ribbon]                                            |
|                                                                                               |
| Bottom HUD (#bottom-hud)                                              Right Drawer            |
| [Mode Switcher: Walk | Dollhouse]    [Keyboard Helper Pills]          (#calib-drawer)         |
+-----------------------------------------------------------------------------------------------+
```

### Key UI Components

#### 1. Top Command Header (`#command-header`)
- **Brand Cluster:** Pulsing cyan core indicator with rotating outer ring.
- **Environment Switcher:** Segmented glass capsule switching between `Studio (1.13M)`, `Atrium (1.73M)`, and `Courtyard (3.14M)`.
- **Spatial Telemetry:** Real-time monospace readouts for `COMPASS (0° N)`, `POSITION (X, Z)`, and `MODE`.
- **Utility Buttons (`.utility-btn`):** Glass pills for `Collision: ON/OFF`, `Cinematic Tour (▶)`, `Help (?)`, and `Fullscreen (⤢)`.

#### 2. Indoor Maps Waypoint Dock (`#waypoint-dock`)
- **Location:** Pinned to top-left (`left: 24px, top: 88px`).
- **Search Bar:** Real-time filter input with clear button (`#maps-search-input`).
- **Waypoint Card (`.waypoint-card`):**
  - Left: Category-colored rounded icon box.
  - Middle: Title (`.wp-title`) and department tag (`.wp-tag`).
  - Right: Real-time dynamic distance (`data-dist="meeting"`) and directions trigger.
  - Interactions: Single-click to select & draw route; double-click for GSAP cinematic fly-to.

#### 3. Landmark Inspection Modal (`#poi-modal`)
- **Location:** Centered modal floating over the 3D scene.
- **Card Content:** Badge tag, title, description, and 2-column metrics grid (`DISTANCE` in meters, `WALK TIME` in seconds).
- **Action Button Row (`.poi-actions-row`):**
  - `.poi-nav-btn`: Emerald primary gradient button triggering the 3D glowing AR floor path.
  - `.poi-fly-btn`: Cyber-blue glass button triggering smooth GSAP camera flythrough.

#### 4. Tactical Radar Minimap (`#minimap-container`)
- **Location:** Pinned to top-right (`right: 24px, top: 88px`).
- **Visuals:** 180×180px HTML5 Canvas featuring deep obsidian radial gradient, range rings (1.5m, 3.0m, 4.5m), compass cardinals (N, S, E, W), obstacle bounding boxes, and animated A* spline route.

#### 5. Bottom Mode HUD (`#bottom-hud`)
- **Location:** Fixed bottom-center (`bottom: 24px, left: 50%, transform: translateX(-50%)`).
- **Mode Switcher:** Segmented toggle for `Walk (1st Person)` vs `Dollhouse (Orbit)`.
- **Helper Pills:** Keyboard shortcuts (<kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> Walk, <kbd>V</kbd> View, <kbd>C</kbd> Collision, <kbd>T</kbd> Tour).

---

## 3. Frameworks, Libraries & Build System

- **Core UI:** Vanilla HTML5 + ES6+ Modules. No heavy React/Vue overhead; directly coupled to WebGL render loop for locked 60 FPS performance.
- **3D Engine:** `Three.js` (r186) utilizing `PointerLockControls` and `OrbitControls`.
- **Radiance Field Engine:** `@mkkellogg/gaussian-splats-3d` (0.4.7) streaming 1.13M – 3.14M photorealistic Gaussians.
- **Animation Platform:** `GSAP` (v3.14) driving camera swoops, orbital takeoffs, floor ribbon entrance fades, and target reticle oscillations.
- **Bundler & Build Tool:** `Vite` (v8.3.4) with ES modules and Rolldown optimization.

---

## 4. Asset Management

- **Storage Location:** All static files reside in [`viewer/public/`](file:///C:/Users/LENOVO/nammaspace-digital-twin/viewer/public/).
- **Gaussian Splat Assets:**
  - `studio_room.splat` (36.1 MB, 1.13M Gaussians)
  - `atrium.splat` (55.5 MB, 1.73M Gaussians)
  - `garden.ksplat` (75.4 MB, 3.14M Gaussians)
- **Streaming Pipeline:** Handled via `GaussianSplats3D.DropInViewer` with progressive WebGL VRAM allocation.
- **Procedural Graphics:** AR floor ribbon textures are generated at runtime via off-screen HTML5 2D canvas (`getRibbonTexture`) with zero external image requests.

---

## 5. Icon System

- **Approach:** Inline SVG vectors embedded directly into HTML markup and dynamic JavaScript template literals.
- **Styling Rule:** All icon strokes use `stroke="currentColor"` or theme CSS variables, allowing seamless color transitions on hover/active states.
- **Naming & Size Standards:**
  - Standard UI icons: `15×15px` or `16×16px`, `stroke-width="2"`, `stroke-linecap="round"`.
  - Brand core: `32×32px` composite with SVG and CSS pseudo-rings.

---

## 6. Styling Approach & Visual Aesthetics

- **Methodology:** Centralized design system in [`style.css`](file:///C:/Users/LENOVO/nammaspace-digital-twin/viewer/src/style.css) structured into 10 numbered sections.
- **Visual Aesthetic:** **Cyber-Glassmorphism**
  - Dark obsidian background (`#080a0f`).
  - High blur backdrop filters (`backdrop-filter: blur(20px)`).
  - Subtle semi-transparent borders (`1px solid rgba(255, 255, 255, 0.12)`).
  - High-intensity neon glow drop-shadows on interactive states (`box-shadow: 0 0 15px rgba(16, 185, 129, 0.35)`).
- **Responsive Layout:** Fixed overlay coordinate anchoring (`top`, `bottom`, `left`, `right`) with auto-scaling flexbox capsules.

---

## 7. Project File Organization

```
nammaspace-digital-twin/
├── .agents/                    # Addy Osmani 25-skill senior engineering suite
│   └── skills/                 # Lifecycle skills (web-performance, adrs, etc.)
├── viewer/
│   ├── index.html              # Core HTML structure & UI overlay DOM tree
│   ├── package.json            # Vite, Three.js, GSAP, 3DGS dependencies
│   ├── public/                 # Static assets & .splat models
│   │   ├── atrium.splat
│   │   ├── garden.ksplat
│   │   ├── studio_room.splat
│   │   ├── favicon.svg
│   │   └── icons.svg
│   └── src/
│       ├── main.js             # Three.js scene, GSAP flights, A* wayfinding, splat viewer
│       └── style.css           # Design tokens, cyber-glassmorphism system, component styles
├── DESIGN_SYSTEM.md            # This documentation for Figma MCP integration
└── skills-lock.json            # Installed skills lockfile
```

---

## 8. Figma Component Mapping Rules for MCP

When generating code from Figma via MCP tools:
1. **Never generate React/JSX** unless explicitly requested—always output clean semantic HTML and modular CSS classes conforming to `style.css`.
2. **Reuse Existing CSS Variables:** Always map Figma fills, strokes, and typography to `:root` tokens (e.g. `var(--glass-bg)`, `var(--accent-emerald)`, `var(--font-sans)`).
3. **Glass Container Standard:** Any modal, card, or pill must include:
   ```css
   background: var(--glass-bg);
   backdrop-filter: var(--blur-hud);
   -webkit-backdrop-filter: var(--blur-hud);
   border: 1px solid var(--glass-border);
   border-radius: var(--radius-md);
   color: var(--text-main);
   ```
4. **Button Interaction Standard:** Buttons must have a `:hover` state with `transform: translateY(-2px)`, increased border opacity, and a subtle glowing box-shadow.
