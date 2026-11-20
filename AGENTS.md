# 3D Gaussian Splatting Surface Alignment & Photorealism Invariants

1. **Zero Naked Floor Invariant:**
   - In 3D Gaussian Splatting environments, the photorealistic splat cloud itself constitutes the ground surface.
   - Never render synthetic Three.js ground planes (`PlaneGeometry`) or axis grids (`GridHelper`) that clip through or sit visibly underneath the splat scene. Keep auxiliary helper meshes invisible (`visible = false`).

2. **Physical Splat Surface Alignment:**
   - Every environment's base coordinate configuration (`ENV_CONFIGS[env].position.y`) must be calibrated so the walkable splat floor sits precisely at world $Y = 0.0$.
   - Player eye height (`camera.position.y = 1.6`) must reflect a human standing directly on the real scanned surface.

3. **Surface-Bound Navigation System:**
   - AR navigation ribbons must be placed directly on the photorealistic splat surface ($Y = \text{floorY} + 0.02\text{m}$).
   - 3D directional walking arrows must glide continuously $\sim 1.0\text{m}$ ahead along the path at $Y = \text{floorY} + 0.12\text{m}$.
   - All navigation and POI markers must use X-ray depth testing (`depthTest: false`, `renderOrder: 9995–9999`) to prevent depth-buffer fighting with transparent Gaussian splats.

4. **Zero-Allocation 60 FPS Navigation Loop:**
   - Never instantiate HTML5 `<canvas>` elements, compile new `MeshBasicMaterial`s, or upload new `CanvasTexture`s on the render/movement loop.
   - Cache textures by color key. When updating the dynamic navigation path, update vertex positions in-place on existing `BufferGeometry` attributes (`posAttr.needsUpdate = true`), guaranteeing zero garbage collection pauses and locked 60 FPS rendering.
