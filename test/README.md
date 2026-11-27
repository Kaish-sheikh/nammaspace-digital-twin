# Sample Test Data (`test/`)

This folder provides lightweight sample metadata for the `myfloor` 3D digital twin (`sample_myfloor_scene.json`) so reviewers can inspect the 22.5°-aligned OBB layout, 7 POI coordinates, and walkable bounds without parsing the full `70.11 MB` `.ksplat` binary.

## Running Automated Tests
From the repository root:

```bash
node viewer/tests/test_myfloor_collision.mjs
node viewer/tests/spatial_engine.test.js
node viewer/tests/test_minimap_gta6.cjs
node viewer/tests/test_navigation_fixes.cjs
```
