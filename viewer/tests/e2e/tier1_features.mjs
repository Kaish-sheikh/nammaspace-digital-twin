import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { sleep } from './lib/cdp_client.mjs';
import {
  assert,
  discoverBlueprintClickableTarget,
  discoverEnvironments,
  discoverPois,
  distVectorDelta,
  enterDigitalTwin,
  findEnvButton,
  getCanvasMetrics,
  getDockDistanceVector,
  getHudState,
  inspectGitBranchState,
  inspectKsplatFile,
  inspectNarrationScript,
  resetSessionToCleanWalk,
  switchEnvironment,
  waitForCrosshairOpacity,
  waitForInitialReady,
  waitForRouteBanner,
  waitForTourState
} from './lib/discovery.mjs';

export function getTier1Tests(ctx) {
  const apartmentKsplat = path.join(ctx.viewerDir, 'public', 'apartment.ksplat');
  const myfloorKsplat = path.join(ctx.viewerDir, 'public', 'myfloor.ksplat');
  const narrationPath = ctx.narrationScriptPath;

  return [
    // =========================================================
    // F1: PLY-to-KSPLAT Conversion & Floor-Leveling (5 tests)
    // =========================================================
    {
      id: 'T1-F1-01',
      feature: 'F1',
      title: 'apartment.ksplat exists and is strictly under 100 MB GitHub limit',
      run: async () => {
        assert(fs.existsSync(apartmentKsplat), `Missing converted asset: ${apartmentKsplat}`);
        const size = fs.statSync(apartmentKsplat).size;
        assert(size > 1_000_000, `apartment.ksplat unexpectedly tiny (${size} bytes)`);
        assert(
          size < 100_000_000,
          `apartment.ksplat (${size} bytes) exceeds 100 MB (100,000,000 bytes) GitHub limit`
        );
      }
    },
    {
      id: 'T1-F1-02',
      feature: 'F1',
      title: 'apartment.ksplat has valid KSplat v0.1 header and exact section payload size',
      run: async () => {
        const info = ctx.getKsplatSummary(apartmentKsplat);
        assert(info.version === '0.1', `Expected KSplat 0.1, got ${info.version}`);
        assert(info.sectionCount >= 1, `Expected sectionCount >= 1, got ${info.sectionCount}`);
        assert(info.splatCount > 100_000, `Expected splatCount > 100,000, got ${info.splatCount}`);
        assert(
          [0, 1, 2].includes(info.compressionLevel),
          `Unexpected compressionLevel ${info.compressionLevel}`
        );
        assert(
          info.trailingBytes === 0,
          `KSplat byte length mismatch: expected ${info.totalExpectedBytes}, actual ${info.fileSize}`
        );
      }
    },
    {
      id: 'T1-F1-03',
      feature: 'F1',
      title: 'apartment.ksplat decoded core splat positions are finite and span plausible apartment bounds',
      run: async () => {
        const info = ctx.getKsplatSummary(apartmentKsplat);
        assert(info.nonFiniteCount === 0, `Found ${info.nonFiniteCount} NaN/Infinite splats`);
        assert(info.coreCount > 50_000, `Expected >50,000 core splats, got ${info.coreCount}`);
        assert(
          info.coreBounds.spanX >= 2.0 && info.coreBounds.spanZ >= 2.0,
          `Core XZ span too small (${info.coreBounds.spanX.toFixed(2)}m x ${info.coreBounds.spanZ.toFixed(2)}m)`
        );
      }
    },
    {
      id: 'T1-F1-04',
      feature: 'F1',
      title: 'apartment.ksplat is floor-leveled (lower Y-histogram peak near Y=0.0 and +Y up)',
      run: async () => {
        const info = ctx.getKsplatSummary(apartmentKsplat);
        assert(
          Math.abs(info.floorPeakY) <= 0.2,
          `Floor Y-histogram peak at ${info.floorPeakY.toFixed(3)}m is outside ±0.20m of Y=0.0`
        );
        assert(
          info.coreAboveFloorMinus025Ratio >= 0.7,
          `Expected >=70% core splats at Y>=-0.25m (+Y up), got ${(info.coreAboveFloorMinus025Ratio * 100).toFixed(1)}%`
        );
      }
    },
    {
      id: 'T1-F1-05',
      feature: 'F1',
      title: 'Existing myfloor.ksplat remains intact and valid KSplat v0.1',
      run: async () => {
        const info = ctx.getKsplatSummary(myfloorKsplat);
        assert(info.version === '0.1', `Expected myfloor KSplat 0.1, got ${info.version}`);
        assert(info.splatCount === 3_052_834, `Expected 3,052,834 splats in myfloor, got ${info.splatCount}`);
        assert(info.fileSize < 100_000_000, `myfloor.ksplat exceeded 100 MB (${info.fileSize} bytes)`);
        assert(info.trailingBytes === 0, `myfloor.ksplat structural byte mismatch (${info.trailingBytes})`);
      }
    },

    // =========================================================
    // F2: Viewer Space Integration & Switcher UI (5 tests)
    // =========================================================
    {
      id: 'T1-F2-01',
      feature: 'F2',
      title: '.env-switcher renders >=2 spaces including myfloor and apartment',
      run: async () => {
        const cdp = await ctx.getSharedSession('myfloor');
        const envs = await discoverEnvironments(cdp);
        assert(envs.length >= 2, `Expected >=2 .env-btn buttons, found ${envs.length}`);
        assert(findEnvButton(envs, 'myfloor'), 'Missing myfloor button in .env-switcher');
        assert(
          findEnvButton(envs, 'apartment'),
          `Missing apartment button in .env-switcher (found: ${envs.map((e) => e.id || e.label).join(', ')})`
        );
      }
    },
    {
      id: 'T1-F2-02',
      feature: 'F2',
      title: 'Default boot loads myfloor cleanly with enabled #btn-enter and dismisses #blocker',
      run: async () => {
        const cdp = await ctx.openFreshSession('/');
        try {
          const ready = await waitForInitialReady(cdp, ctx.timeoutMs);
          assert(ready.fidelityText.length > 0, 'Empty #status-fidelity on default boot');
          const envs = await discoverEnvironments(cdp);
          const myfloorBtn = findEnvButton(envs, 'myfloor');
          assert(myfloorBtn && myfloorBtn.active, 'Expected myfloor button to be .active on default boot');
          await enterDigitalTwin(cdp);
          const hud = await getHudState(cdp);
          assert(hud.blocker && !hud.blocker.visible, '#blocker did not hide after clicking #btn-enter');
          const errs = cdp.getSameOriginErrors();
          assert(errs.totalBlocking === 0, `Errors on boot: ${JSON.stringify(errs)}`);
        } finally {
          await cdp.close();
        }
      }
    },
    {
      id: 'T1-F2-03',
      feature: 'F2',
      title: 'Clicking apartment switcher loads apartment, toggles .active, and updates #status-fidelity',
      run: async () => {
        const cdp = await ctx.getSharedSession('myfloor');
        const beforeHud = await getHudState(cdp);
        const res = await switchEnvironment(cdp, 'apartment', ctx.timeoutMs);
        const aptBtn = findEnvButton(res.environments, 'apartment');
        const myBtn = findEnvButton(res.environments, 'myfloor');
        assert(aptBtn?.active, 'apartment button did not gain .active');
        assert(!myBtn?.active, 'myfloor button remained .active after switching to apartment');
        assert(res.hud.sceneLoader && !res.hud.sceneLoader.visible, '#scene-loader still visible');
        assert(res.hud.statusFidelity.length > 0, 'Empty #status-fidelity in apartment');
        assert(
          res.hud.statusFidelity !== beforeHud.statusFidelity || res.pois.length > 0,
          'UI telemetry did not update after switching to apartment'
        );
        ctx.markSessionEnv('apartment');
      }
    },
    {
      id: 'T1-F2-04',
      feature: 'F2',
      title: 'Switching back from apartment to myfloor restores myfloor .active and POIs cleanly',
      run: async () => {
        const cdp = await ctx.getSharedSession('apartment');
        const res = await switchEnvironment(cdp, 'myfloor', ctx.timeoutMs);
        ctx.markSessionEnv('myfloor');
        const myBtn = findEnvButton(res.environments, 'myfloor');
        const aptBtn = findEnvButton(res.environments, 'apartment');
        assert(myBtn?.active, 'myfloor button did not regain .active');
        assert(!aptBtn?.active, 'apartment button remained .active after switching back to myfloor');
        assert(res.pois.length >= 2, `Expected myfloor POIs populated, got ${res.pois.length}`);
        const errs = cdp.getSameOriginErrors();
        assert(errs.totalBlocking === 0, `Errors switching back to myfloor: ${JSON.stringify(errs)}`);
      }
    },
    {
      id: 'T1-F2-05',
      feature: 'F2',
      title: 'Deep-link ?env=apartment directly boots into apartment with .active switcher',
      run: async () => {
        const cdp = await ctx.openFreshSession('/?env=apartment');
        try {
          await waitForInitialReady(cdp, ctx.timeoutMs);
          const envs = await discoverEnvironments(cdp);
          const aptBtn = findEnvButton(envs, 'apartment');
          assert(aptBtn, 'Missing apartment switcher button on ?env=apartment');
          assert(aptBtn.active, 'Expected apartment button to be .active on ?env=apartment boot');
          await enterDigitalTwin(cdp);
          const errs = cdp.getSameOriginErrors();
          assert(errs.totalBlocking === 0, `Errors on ?env=apartment: ${JSON.stringify(errs)}`);
        } finally {
          await cdp.close();
        }
      }
    },

    // =========================================================
    // F3: Spatial Geometry, Render & Production Build (5 tests)
    // =========================================================
    {
      id: 'T1-F3-01',
      feature: 'F3',
      title: 'Vite production build completes cleanly with dist/myfloor.ksplat and dist/apartment.ksplat',
      run: async () => {
        await ctx.closeSharedSessions();
        execSync('npm --prefix viewer run build', {
          cwd: ctx.repoRoot,
          stdio: 'pipe',
          timeout: 120000
        });
        const distDir = path.join(ctx.viewerDir, 'dist');
        assert(fs.existsSync(path.join(distDir, 'index.html')), 'Missing viewer/dist/index.html');
        assert(fs.existsSync(path.join(distDir, 'myfloor.ksplat')), 'Missing viewer/dist/myfloor.ksplat');
        assert(fs.existsSync(path.join(distDir, 'apartment.ksplat')), 'Missing viewer/dist/apartment.ksplat');
        const assetsDir = path.join(distDir, 'assets');
        const assets = fs.existsSync(assetsDir) ? fs.readdirSync(assetsDir) : [];
        assert(assets.some((f) => f.endsWith('.js')), 'Missing built JS bundle in viewer/dist/assets');
        assert(assets.some((f) => f.endsWith('.css')), 'Missing built CSS bundle in viewer/dist/assets');
      }
    },
    {
      id: 'T1-F3-02',
      feature: 'F3',
      title: 'myfloor renders non-blank WebGL frame with zero console/page/HTTP errors',
      run: async () => {
        const cdp = await ctx.getSharedSession('myfloor');
        const metrics = await getCanvasMetrics(cdp);
        assert(metrics.webgl && metrics.webgl.width > 0 && metrics.webgl.height > 0, 'WebGL canvas missing');
        const { stats } = await cdp.sampleViewportStats();
        assert(stats.nonBlackRatio > 0.35, `myfloor viewport appears mostly black (ratio=${stats.nonBlackRatio.toFixed(2)})`);
        assert(stats.stdLuma > 8, `myfloor viewport appears uniform/blank (stdLuma=${stats.stdLuma.toFixed(2)})`);
        assert(stats.distinctColorBuckets > 25, `Low color diversity in myfloor (${stats.distinctColorBuckets})`);
        const errs = cdp.getSameOriginErrors();
        assert(errs.totalBlocking === 0, `Errors in myfloor render: ${JSON.stringify(errs)}`);
      }
    },
    {
      id: 'T1-F3-03',
      feature: 'F3',
      title: 'apartment renders non-blank WebGL frame distinct from myfloor',
      run: async () => {
        const myCdp = await ctx.getSharedSession('myfloor');
        const myFrame = await myCdp.capturePng();
        const aptCdp = await ctx.getSharedSession('apartment');
        const { png: aptFrame, stats } = await aptCdp.sampleViewportStats();
        assert(stats.nonBlackRatio > 0.3, `apartment viewport mostly black (${stats.nonBlackRatio.toFixed(2)})`);
        assert(stats.stdLuma > 8, `apartment viewport uniform/blank (stdLuma=${stats.stdLuma.toFixed(2)})`);
        assert(stats.distinctColorBuckets > 25, `Low color diversity in apartment (${stats.distinctColorBuckets})`);
        if (myFrame.width === aptFrame.width && myFrame.height === aptFrame.height) {
          const diff = aptCdp.diffScreenshots(myFrame, aptFrame);
          assert(diff.changedPixelRatio > 0.15, `apartment frame looks identical to myfloor (${diff.changedPixelRatio.toFixed(3)})`);
        }
      }
    },
    {
      id: 'T1-F3-04',
      feature: 'F3',
      title: 'Drag-to-look on canvas rotates view and updates WebGL render in apartment',
      run: async () => {
        const cdp = await ctx.getSharedSession('apartment');
        const before = await cdp.capturePng();
        await cdp.mouseDrag(640, 400, 860, 380, 10, 20);
        await sleep(220);
        const after = await cdp.capturePng();
        const diff = cdp.diffScreenshots(before, after);
        assert(
          diff.changedPixelRatio > 0.08 && diff.meanAbsDiff > 2.0,
          `Drag-to-look did not visibly change apartment WebGL frame (changed=${diff.changedPixelRatio.toFixed(3)}, meanDiff=${diff.meanAbsDiff.toFixed(2)})`
        );
      }
    },
    {
      id: 'T1-F3-05',
      feature: 'F3',
      title: 'Room Calibration drawer opens, updates splat density buttons, and resets cleanly',
      run: async () => {
        const cdp = await ctx.getSharedSession('myfloor');
        await cdp.evalJS(`document.getElementById('btn-calib-toggle')?.click()`);
        await sleep(150);
        const isCollapsed = await cdp.evalJS(`document.getElementById('calib-drawer')?.classList.contains('collapsed')`);
        assert(!isCollapsed, 'Calibration drawer remained collapsed after clicking #btn-calib-toggle');

        await cdp.evalJS(`document.getElementById('btn-density-2')?.click()`);
        await sleep(120);
        const active2 = await cdp.evalJS(`document.getElementById('btn-density-2')?.classList.contains('active-density')`);
        assert(active2, '#btn-density-2 did not gain .active-density');

        await cdp.evalJS(`document.getElementById('btn-calib-reset')?.click()`);
        await sleep(120);
        const active1 = await cdp.evalJS(`document.getElementById('btn-density-1')?.classList.contains('active-density')`);
        assert(active1, '#btn-calib-reset did not restore .active-density to #btn-density-1');

        await cdp.evalJS(`document.getElementById('btn-calib-toggle')?.click()`);
      }
    },

    // =========================================================
    // F4: Apartment Collision & Walkable Bounds (5 tests)
    // =========================================================
    {
      id: 'T1-F4-01',
      feature: 'F4',
      title: 'Forward walk (KeyW) changes .wp-dist telemetry in apartment',
      run: async () => {
        const cdp = await ctx.getSharedSession('apartment');
        const before = await getDockDistanceVector(cdp);
        await cdp.pressKey('KeyW', 'w', 650);
        await sleep(150);
        const after = await getDockDistanceVector(cdp);
        const delta = distVectorDelta(before, after);
        assert(delta.commonKeys >= 2, 'Expected >=2 POI distance readouts in apartment');
        assert(delta.maxAbsDelta >= 0.25, `Forward walk barely changed POI distances (maxAbsDelta=${delta.maxAbsDelta.toFixed(3)}m)`);
      }
    },
    {
      id: 'T1-F4-02',
      feature: 'F4',
      title: 'Lateral/backward walk (KeyA/KeyS/KeyD) moves player and updates #minimap in apartment',
      run: async () => {
        const cdp = await ctx.getSharedSession('apartment');
        const d0 = await getDockDistanceVector(cdp);
        const m0 = (await getCanvasMetrics(cdp)).minimap;
        await cdp.pressKey('KeyD', 'd', 450);
        await sleep(120);
        const d1 = await getDockDistanceVector(cdp);
        await cdp.pressKey('KeyS', 's', 450);
        await sleep(120);
        const d2 = await getDockDistanceVector(cdp);
        await cdp.pressKey('KeyA', 'a', 450);
        await sleep(120);
        const m1 = (await getCanvasMetrics(cdp)).minimap;

        assert(distVectorDelta(d0, d1).maxAbsDelta >= 0.15, 'KeyD strafe did not move in apartment');
        assert(distVectorDelta(d1, d2).maxAbsDelta >= 0.15, 'KeyS backward walk did not move in apartment');
        assert(m0 && m1 && m0.hash !== m1.hash, '#minimap canvas hash did not update during WASD walk');
      }
    },
    {
      id: 'T1-F4-03',
      feature: 'F4',
      title: 'Sustained KeyW in apartment halts at wall/obstacle boundary without escaping',
      run: async () => {
        const cdp = await ctx.getSharedSession('apartment');
        let prev = await getDockDistanceVector(cdp);
        let movedOnce = false;
        let blockedAtWall = false;

        await cdp.keyDown('KeyW', 'w');
        try {
          for (let i = 0; i < 20; i++) {
            await sleep(450);
            const curr = await getDockDistanceVector(cdp);
            const d = distVectorDelta(prev, curr);
            if (d.maxAbsDelta >= 0.15) movedOnce = true;
            if (movedOnce && d.maxAbsDelta < 0.08) {
              // Confirm second consecutive interval also stays blocked
              await sleep(350);
              const curr2 = await getDockDistanceVector(cdp);
              const d2 = distVectorDelta(curr, curr2);
              if (d2.maxAbsDelta < 0.08) {
                blockedAtWall = true;
                break;
              }
            }
            prev = curr;
          }
        } finally {
          await cdp.keyUp('KeyW', 'w');
        }

        assert(movedOnce, 'Player never moved forward before testing wall containment');
        assert(blockedAtWall, 'Sustained KeyW never hit a blocking wall/obstacle in apartment within 9s');
      }
    },
    {
      id: 'T1-F4-04',
      feature: 'F4',
      title: 'Wall-sliding recovery (KeyW+KeyD / KeyW+KeyA) slides smoothly along wall in apartment',
      run: async () => {
        const cdp = await ctx.getSharedSession('apartment');
        // Walk forward until blocked
        let prev = await getDockDistanceVector(cdp);
        await cdp.keyDown('KeyW', 'w');
        try {
          for (let i = 0; i < 18; i++) {
            await sleep(420);
            const curr = await getDockDistanceVector(cdp);
            if (i >= 1 && distVectorDelta(prev, curr).maxAbsDelta < 0.08) break;
            prev = curr;
          }
        } finally {
          await cdp.keyUp('KeyW', 'w');
        }

        const atWall = await getDockDistanceVector(cdp);
        await cdp.holdKeys([['KeyW', 'w'], ['KeyD', 'd']], 750);
        await sleep(120);
        const afterRightSlide = await getDockDistanceVector(cdp);
        let slideDelta = distVectorDelta(atWall, afterRightSlide).maxAbsDelta;

        if (slideDelta < 0.1) {
          await cdp.holdKeys([['KeyW', 'w'], ['KeyA', 'a']], 750);
          await sleep(120);
          const afterLeftSlide = await getDockDistanceVector(cdp);
          slideDelta = Math.max(slideDelta, distVectorDelta(afterRightSlide, afterLeftSlide).maxAbsDelta);
        }

        assert(
          slideDelta >= 0.1,
          `Player appeared stuck at wall without smooth tangential sliding (slideDelta=${slideDelta.toFixed(3)}m)`
        );
      }
    },
    {
      id: 'T1-F4-05',
      feature: 'F4',
      title: 'KeyC toggles Collision ON/OFF and perimeter walls remain bounded when OFF',
      run: async () => {
        const cdp = await ctx.getSharedSession('apartment');
        const initialText = (await getHudState(cdp)).collisionBtnText;
        assert(initialText === 'Collision: ON', `Expected initial Collision: ON, got "${initialText}"`);

        await cdp.pressKey('KeyC', 'c', 80);
        await sleep(150);
        const offText = (await getHudState(cdp)).collisionBtnText;
        assert(offText === 'Collision: OFF', `KeyC did not toggle to Collision: OFF (got "${offText}")`);

        // Perimeter bounds must still stop player from escaping to infinity
        let prev = await getDockDistanceVector(cdp);
        assert(Object.keys(prev).length >= 2, 'Expected >=2 POI distance readouts in apartment');
        let movedOnce = false;
        let hitPerimeter = false;
        await cdp.keyDown('KeyW', 'w');
        try {
          for (let i = 0; i < 20; i++) {
            await sleep(450);
            const curr = await getDockDistanceVector(cdp);
            const delta = distVectorDelta(prev, curr);
            if (delta.maxAbsDelta >= 0.15) movedOnce = true;
            if (movedOnce && delta.maxAbsDelta < 0.08) {
              await sleep(300);
              const curr2 = await getDockDistanceVector(cdp);
              if (distVectorDelta(curr, curr2).maxAbsDelta < 0.08) {
                hitPerimeter = true;
                break;
              }
            }
            prev = curr;
          }
        } finally {
          await cdp.keyUp('KeyW', 'w');
        }
        assert(movedOnce, 'Player never moved forward with Collision OFF');
        assert(hitPerimeter, 'With Collision OFF, player was not bounded by apartment perimeter walls');

        await cdp.pressKey('KeyC', 'c', 80);
        await sleep(120);
        const restored = (await getHudState(cdp)).collisionBtnText;
        assert(restored === 'Collision: ON', `KeyC did not restore Collision: ON (got "${restored}")`);
      }
    },

    // =========================================================
    // F5: Apartment Navigation, A* & Dollhouse Framing (5 tests)
    // =========================================================
    {
      id: 'T1-F5-01',
      feature: 'F5',
      title: 'Selecting apartment POI and clicking #btn-poi-navigate activates A* route & GPS banner',
      run: async () => {
        const cdp = await ctx.getSharedSession('apartment');
        const pois = await discoverPois(cdp);
        const target = pois.find((p) => (p.distMeters ?? 0) >= 2.0) || pois[pois.length - 1];
        assert(target, 'No apartment POI available for navigation');

        await cdp.mouseClick(target.rect.cx, target.rect.cy);
        await cdp.waitFor(`getComputedStyle(document.getElementById('poi-modal')).display === 'block'`, {
          timeoutMs: 4000,
          label: '#poi-modal open'
        });
        await cdp.evalJS(`document.getElementById('btn-poi-navigate')?.click()`);
        await waitForRouteBanner(cdp, true, 2500);

        const hud = await getHudState(cdp);
        assert(hud.activeRouteBanner?.visible, '#active-route-banner did not appear');
        assert(
          hud.routeTargetName.includes(target.title),
          `Expected route target "${target.title}", got "${hud.routeTargetName}"`
        );
        assert(
          /^\d+\.\dm\s*•\s*~\d+s walk$/.test(hud.routeMetrics),
          `Unexpected #route-metrics format: "${hud.routeMetrics}"`
        );
        assert(hud.gpsTurnBanner?.visible, '#gps-turn-banner did not appear for active A* route');
      }
    },
    {
      id: 'T1-F5-02',
      feature: 'F5',
      title: 'Walking while A* route is active in apartment updates live route metrics & GPS HUD',
      run: async () => {
        const cdp = await ctx.getSharedSession('apartment');
        const pois = await discoverPois(cdp);
        assert(pois.length >= 1, 'Expected >=1 apartment POI in #waypoint-dock, found 0');
        const target = pois.find((p) => (p.distMeters ?? 0) >= 2.5) || pois[pois.length - 1];
        assert(target, 'No apartment POI >= 2.5m');

        await cdp.mouseClick(target.rect.cx, target.rect.cy);
        await sleep(150);
        await cdp.evalJS(`document.getElementById('btn-poi-navigate')?.click()`);
        await sleep(300);
        const beforeHud = await getHudState(cdp);
        assert(beforeHud.activeRouteBanner?.visible, 'Active route banner missing');

        await cdp.pressKey('KeyW', 'w', 700);
        await sleep(350);
        const afterHud = await getHudState(cdp);
        assert(
          afterHud.routeMetrics !== beforeHud.routeMetrics ||
            afterHud.gpsTurnSub !== beforeHud.gpsTurnSub ||
            afterHud.navToast?.visible,
          'Route metrics / GPS turn banner did not update while walking'
        );
        const errs = cdp.getSameOriginErrors();
        assert(errs.totalBlocking === 0, `Errors during active A* walk: ${JSON.stringify(errs)}`);
      }
    },
    {
      id: 'T1-F5-03',
      feature: 'F5',
      title: 'Clicking #btn-clear-route cancels A* route and hides route & GPS banners',
      run: async () => {
        const cdp = await ctx.getSharedSession('apartment');
        const pois = await discoverPois(cdp);
        const target = pois.find((p) => (p.distMeters ?? 0) >= 2.0) || pois[0];
        assert(target, 'No apartment POI available for route clear test');
        await cdp.mouseClick(target.rect.cx, target.rect.cy);
        await sleep(150);
        await cdp.evalJS(`document.getElementById('btn-poi-navigate')?.click()`);
        await waitForRouteBanner(cdp, true, 2500);
        assert((await getHudState(cdp)).activeRouteBanner?.visible, 'Route failed to start');

        await cdp.evalJS(`document.getElementById('btn-clear-route')?.click()`);
        await waitForRouteBanner(cdp, false, 2000);
        const hud = await getHudState(cdp);
        assert(!hud.activeRouteBanner?.visible, '#active-route-banner stayed visible after clear');
        assert(!hud.gpsTurnBanner?.visible, '#gps-turn-banner stayed visible after clear');
      }
    },
    {
      id: 'T1-F5-04',
      feature: 'F5',
      title: 'KeyV toggles Dollhouse Orbit mode (with mouse orbit) and returns cleanly to Walk mode',
      run: async () => {
        const cdp = await ctx.getSharedSession('apartment');
        await cdp.pressKey('KeyV', 'v', 80);
        await waitForCrosshairOpacity(cdp, false, 4500);
        await sleep(2200);

        const f1 = await cdp.capturePng();
        await cdp.mouseDrag(640, 400, 820, 340, 10, 20);
        await sleep(200);
        const f2 = await cdp.capturePng();
        const diff = cdp.diffScreenshots(f1, f2);
        assert(diff.changedPixelRatio > 0.05, 'Dollhouse orbit drag did not alter WebGL render');

        await cdp.pressKey('KeyV', 'v', 80);
        await waitForCrosshairOpacity(cdp, true, 4500);
      }
    },
    {
      id: 'T1-F5-05',
      feature: 'F5',
      title: 'KeyT starts Cinematic Drone Tour and #btn-stop-tour / KeyW exits cleanly',
      run: async () => {
        const cdp = await ctx.getSharedSession('apartment');
        await cdp.pressKey('KeyT', 't', 80);
        await waitForTourState(cdp, true, 3000);
        const tourHud = await getHudState(cdp);
        assert(tourHud.cinematicBanner?.visible, '#cinematic-banner did not appear on KeyT');
        assert(tourHud.btnTour?.classes.includes('active'), '#btn-tour did not gain .active');

        const f1 = await cdp.capturePng();
        await sleep(550);
        const f2 = await cdp.capturePng();
        const diff = cdp.diffScreenshots(f1, f2);
        assert(diff.changedPixelRatio > 0.03, 'Cinematic tour did not animate WebGL frames');

        await cdp.evalJS(`document.getElementById('btn-stop-tour')?.click()`);
        await waitForTourState(cdp, false, 2000);
      }
    },

    // =========================================================
    // F6: Apartment Minimap & Blueprint Floorplan (5 tests)
    // =========================================================
    {
      id: 'T1-F6-01',
      feature: 'F6',
      title: '#minimap renders non-blank architectural floorplan in apartment',
      run: async () => {
        const cdp = await ctx.getSharedSession('apartment');
        const m = (await getCanvasMetrics(cdp)).minimap;
        assert(m && m.width === 200 && m.height === 200, `Expected 200x200 minimap, got ${m?.width}x${m?.height}`);
        assert(m.nonBgRatio > 0.05, `Minimap appears blank in apartment (nonBgRatio=${m.nonBgRatio.toFixed(3)})`);
      }
    },
    {
      id: 'T1-F6-02',
      feature: 'F6',
      title: 'KeyM toggles #minimap between 200x200 compact and 340x340 enlarged',
      run: async () => {
        const cdp = await ctx.getSharedSession('apartment');
        await cdp.pressKey('KeyM', 'm', 80);
        await sleep(180);
        const enlarged = await getCanvasMetrics(cdp);
        const containerClasses = (await getHudState(cdp)).minimapContainer?.classes || [];
        assert(containerClasses.includes('enlarged'), '#minimap-container missing .enlarged after KeyM');
        assert(enlarged.minimap.width === 340 && enlarged.minimap.height === 340, `Expected 340x340, got ${enlarged.minimap.width}x${enlarged.minimap.height}`);

        await cdp.pressKey('KeyM', 'm', 80);
        await sleep(180);
        const compact = await getCanvasMetrics(cdp);
        assert(compact.minimap.width === 200 && compact.minimap.height === 200, 'KeyM did not restore 200x200');
      }
    },
    {
      id: 'T1-F6-03',
      feature: 'F6',
      title: 'Walking and turning in apartment updates #minimap pixels in real time',
      run: async () => {
        const cdp = await ctx.getSharedSession('apartment');
        const h1 = (await getCanvasMetrics(cdp)).minimap.hash;
        await cdp.mouseDrag(640, 400, 790, 400, 8, 15);
        await cdp.pressKey('KeyW', 'w', 500);
        await sleep(150);
        const h2 = (await getCanvasMetrics(cdp)).minimap.hash;
        assert(h1 !== h2, '#minimap pixels did not update after look + walk in apartment');
      }
    },
    {
      id: 'T1-F6-04',
      feature: 'F6',
      title: 'Shift+M opens #blueprint-modal with non-blank #blueprint-canvas, zoom, and pan',
      run: async () => {
        const cdp = await ctx.getSharedSession('apartment');
        await cdp.pressKey('KeyM', 'M', 90, { shift: true });
        await cdp.waitFor(
          `getComputedStyle(document.getElementById('blueprint-modal')).display === 'flex'`,
          { timeoutMs: 4000, label: '#blueprint-modal open' }
        );
        await sleep(180);
        const b0 = (await getCanvasMetrics(cdp)).blueprint;
        assert(b0 && b0.nonBgRatio > 0.03, `Blueprint canvas appears blank (nonBgRatio=${b0?.nonBgRatio})`);

        await cdp.evalJS(`document.getElementById('btn-bp-zoom-in')?.click()`);
        await sleep(120);
        const b1 = (await getCanvasMetrics(cdp)).blueprint;
        assert(b1.hash !== b0.hash, '#btn-bp-zoom-in did not update #blueprint-canvas');

        await cdp.mouseDrag(640, 420, 740, 460, 8, 15);
        await sleep(120);
        const b2 = (await getCanvasMetrics(cdp)).blueprint;
        assert(b2.hash !== b1.hash, 'Mouse drag pan did not update #blueprint-canvas');

        await cdp.evalJS(`document.getElementById('btn-bp-reset')?.click()`);
        await sleep(120);
        const b3 = (await getCanvasMetrics(cdp)).blueprint;
        assert(b3.hash !== b2.hash, '#btn-bp-reset did not reset #blueprint-canvas');

        await cdp.evalJS(`document.getElementById('btn-close-blueprint')?.click()`);
        await sleep(120);
      }
    },
    {
      id: 'T1-F6-05',
      feature: 'F6',
      title: 'Blueprint click opens #bp-action-popover and #bp-btn-teleport updates player position',
      run: async () => {
        const cdp = await ctx.getSharedSession('apartment');
        const beforeDist = await getDockDistanceVector(cdp);
        assert(Object.keys(beforeDist).length >= 2, 'Expected >=2 apartment POIs for teleport verification');
        const hit = await discoverBlueprintClickableTarget(cdp, { minDistanceMeters: 1.0 });
        assert(hit.title.length > 0, 'Empty #bp-popover-title');
        assert(/m away/.test(hit.distText), `Unexpected #bp-popover-dist: "${hit.distText}"`);

        await cdp.evalJS(`document.getElementById('bp-btn-teleport')?.click()`);
        await sleep(650);
        const hud = await getHudState(cdp);
        assert(!hud.blueprintModal?.visible, '#blueprint-modal did not close on #bp-btn-teleport');
        const afterDist = await getDockDistanceVector(cdp);
        const delta = distVectorDelta(beforeDist, afterDist);
        assert(delta.maxAbsDelta >= 0.2, `Blueprint teleport did not noticeably move player (maxDelta=${delta.maxAbsDelta.toFixed(2)}m)`);
      }
    },

    // =========================================================
    // F7: Apartment Points of Interest (POIs) (5 tests)
    // =========================================================
    {
      id: 'T1-F7-01',
      feature: 'F7',
      title: 'apartment populates #waypoint-dock with >=4 POIs having valid titles, tags, and distances',
      run: async () => {
        const cdp = await ctx.getSharedSession('apartment');
        const pois = await discoverPois(cdp);
        assert(pois.length >= 4, `Expected >=4 POIs in apartment dock, found ${pois.length}`);
        for (const p of pois) {
          assert(p.title.length > 0, `Empty .wp-title on POI ${p.id}`);
          assert(p.tag.length > 0, `Empty .wp-tag on POI ${p.id}`);
          assert(p.distMeters !== null && p.distMeters >= 0, `Invalid .wp-dist "${p.distText}" on POI ${p.id}`);
        }
      }
    },
    {
      id: 'T1-F7-02',
      feature: 'F7',
      title: 'Clicking an apartment .waypoint-card opens #poi-modal with matching metadata',
      run: async () => {
        const cdp = await ctx.getSharedSession('apartment');
        const pois = await discoverPois(cdp);
        assert(pois.length >= 1, 'Expected >=1 apartment POI in #waypoint-dock, found 0');
        const target = pois[0];
        await cdp.mouseClick(target.rect.cx, target.rect.cy);
        await cdp.waitFor(`getComputedStyle(document.getElementById('poi-modal')).display === 'block'`, {
          timeoutMs: 4000,
          label: '#poi-modal open'
        });
        const hud = await getHudState(cdp);
        assert(hud.poiTitle === target.title, `Expected #poi-title "${target.title}", got "${hud.poiTitle}"`);
        assert(hud.poiBadge.length > 0, 'Empty #poi-badge');
        assert(hud.poiDesc.length > 5, 'Empty/short #poi-desc');
        assert(/^\d+\.\dm$/.test(hud.poiDist), `Invalid #poi-dist "${hud.poiDist}"`);
        assert(/sec|min/.test(hud.poiWalkTime), `Invalid #poi-walk-time "${hud.poiWalkTime}"`);
      }
    },
    {
      id: 'T1-F7-03',
      feature: 'F7',
      title: 'Clicking #btn-poi-fly glides camera to POI (<=2.5m) and dismisses #poi-modal',
      run: async () => {
        const cdp = await ctx.getSharedSession('apartment');
        const pois = await discoverPois(cdp);
        assert(pois.length >= 1, 'Expected >=1 apartment POI in #waypoint-dock, found 0');
        const target = pois.find((p) => (p.distMeters ?? 0) >= 2.5) || pois[pois.length - 1];
        await cdp.mouseClick(target.rect.cx, target.rect.cy);
        await sleep(150);
        await cdp.evalJS(`document.getElementById('btn-poi-fly')?.click()`);
        await sleep(2200);

        const hud = await getHudState(cdp);
        assert(!hud.poiModal?.visible, '#poi-modal did not close after Fly To');
        const postVec = await getDockDistanceVector(cdp);
        const newDist = postVec[target.id];
        assert(Number.isFinite(newDist) && newDist <= 2.5, `Fly To did not arrive near ${target.id} (dist=${newDist}m)`);
      }
    },
    {
      id: 'T1-F7-04',
      feature: 'F7',
      title: 'Shortcut / focuses #maps-search-input, filters apartment POIs, and #btn-clear-search restores all',
      run: async () => {
        const cdp = await ctx.getSharedSession('apartment');
        const allPois = await discoverPois(cdp);
        assert(allPois.length >= 1, 'Expected >=1 apartment POI in #waypoint-dock, found 0');
        const target = allPois[allPois.length - 1];
        const query = target.title.split(/\s+/).find((w) => w.length >= 3) || target.title.slice(0, 4);

        await cdp.pressKey('Slash', '/', 60);
        await sleep(100);
        const focused = (await getHudState(cdp)).mapsSearchInput?.focused;
        assert(focused, 'Pressing / did not focus #maps-search-input');

        await cdp.typeText(query);
        await sleep(150);
        const filtered = await discoverPois(cdp);
        const matchCard = filtered.find((p) => p.id === target.id);
        assert(matchCard && !matchCard.hidden, `Target card "${target.title}" hidden for query "${query}"`);
        const visibleCount = filtered.filter((p) => !p.hidden).length;
        assert(visibleCount >= 1 && visibleCount <= allPois.length, 'Invalid filtered card count');

        await cdp.evalJS(`document.getElementById('btn-clear-search')?.click()`);
        await sleep(120);
        const restored = await discoverPois(cdp);
        assert(restored.filter((p) => !p.hidden).length === allPois.length, '#btn-clear-search did not restore all cards');
      }
    },
    {
      id: 'T1-F7-05',
      feature: 'F7',
      title: 'Clicking #btn-toggle-pins toggles 3D landmark pin state in apartment cleanly',
      run: async () => {
        const cdp = await ctx.getSharedSession('apartment');
        const before = (await getHudState(cdp)).btnTogglePins;
        await cdp.evalJS(`document.getElementById('btn-toggle-pins')?.click()`);
        await sleep(150);
        const mid = (await getHudState(cdp)).btnTogglePins;
        assert(mid.text !== before.text && /\bON\b/i.test(mid.text), `#btn-toggle-pins did not toggle ON ("${before.text}" -> "${mid.text}")`);
        await cdp.evalJS(`document.getElementById('btn-toggle-pins')?.click()`);
        await sleep(120);
        const after = (await getHudState(cdp)).btnTogglePins;
        assert(/\bOFF\b/i.test(after.text) && !after.classes.includes('active'), `#btn-toggle-pins did not toggle back OFF (got "${after.text}")`);
      }
    },

    // =========================================================
    // F8: Casual English Narration Script (5 tests)
    // =========================================================
    {
      id: 'T1-F8-01',
      feature: 'F8',
      title: 'NARRATION_SCRIPT.md exists, has >=250 spoken words, casual tone, and zero placeholders',
      run: async () => {
        const doc = inspectNarrationScript(narrationPath);
        assert(doc.wordCount >= 250, `Expected >=250 spoken words, got ${doc.wordCount}`);
        assert(!doc.hasPlaceholders, 'NARRATION_SCRIPT.md contains TODO/TBD/FIXME/PLACEHOLDER markers');
      }
    },
    {
      id: 'T1-F8-02',
      feature: 'F8',
      title: 'NARRATION_SCRIPT.md covers both live viewer spaces (myfloor and apartment) and switching',
      run: async () => {
        const doc = inspectNarrationScript(narrationPath);
        const cdp = await ctx.getSharedSession('myfloor');
        const envs = await discoverEnvironments(cdp);
        assert(findEnvButton(envs, 'apartment'), 'apartment button missing in viewer to verify narration against');

        const mentionsMyfloor = /my\s*floor|myfloor/i.test(doc.raw);
        const mentionsApartment = /apartment/i.test(doc.raw);
        const mentionsSwitch = /switch|switcher|toggle\s+between|jump\s+over|second\s+space/i.test(doc.raw);
        assert(mentionsMyfloor, 'NARRATION_SCRIPT.md does not mention My Floor / myfloor');
        assert(mentionsApartment, 'NARRATION_SCRIPT.md does not mention the new apartment space');
        assert(mentionsSwitch, 'NARRATION_SCRIPT.md does not narrate switching between spaces');
      }
    },
    {
      id: 'T1-F8-03',
      feature: 'F8',
      title: 'NARRATION_SCRIPT.md references >=2 live myfloor POIs and >=2 live apartment POIs',
      run: async () => {
        const doc = inspectNarrationScript(narrationPath);
        const myCdp = await ctx.getSharedSession('myfloor');
        const myPois = await discoverPois(myCdp);
        const aptCdp = await ctx.getSharedSession('apartment');
        const aptPois = await discoverPois(aptCdp);

        const matchCount = (pois) =>
          pois.filter((p) => {
            const title = p.title.toLowerCase();
            if (doc.raw.toLowerCase().includes(title)) return true;
            const tokens = title.split(/[^a-z0-9]+/).filter((t) => t.length >= 4);
            return tokens.some((tok) => new RegExp(`\\b${tok}\\b`, 'i').test(doc.raw));
          }).length;

        const myMatches = matchCount(myPois);
        const aptMatches = matchCount(aptPois);
        assert(myMatches >= 2, `Expected >=2 myfloor POI matches in script, found ${myMatches}`);
        assert(aptMatches >= 2, `Expected >=2 apartment POI matches in script, found ${aptMatches}`);
      }
    },
    {
      id: 'T1-F8-04',
      feature: 'F8',
      title: 'NARRATION_SCRIPT.md documents accurate live controls (WASD, C, R, V, T, /, Shift+M, M)',
      run: async () => {
        const doc = inspectNarrationScript(narrationPath);
        assert(!doc.falsePressMForBlueprint, 'Script still falsely claims M alone opens the 2D Blueprint');
        for (const [label, re] of [
          ['WASD', /\bWASD\b/i],
          ['C (Collision)', /\bC\b/],
          ['R (Reset)', /\bR\b/],
          ['V (Dollhouse)', /\bV\b/],
          ['T (Tour)', /\bT\b/],
          ['Shift+M (Blueprint)', /Shift\s*\+\s*M/i],
          ['/', /`\/`|press\s+\//i]
        ]) {
          assert(re.test(doc.raw), `NARRATION_SCRIPT.md missing accurate documentation of control: ${label}`);
        }
      }
    },
    {
      id: 'T1-F8-05',
      feature: 'F8',
      title: 'NARRATION_SCRIPT.md contains timed sections and [bracket stage cues]',
      run: async () => {
        const doc = inspectNarrationScript(narrationPath);
        assert(doc.timedSectionCount >= 3, `Expected >=3 timed sections (MM:SS), got ${doc.timedSectionCount}`);
        assert(doc.stageDirectionCount >= 5, `Expected >=5 [stage direction] cues, got ${doc.stageDirectionCount}`);
      }
    },

    // =========================================================
    // F9: E2E Verification, round-2 Branch & Live Browser (5 tests)
    // =========================================================
    {
      id: 'T1-F9-01',
      feature: 'F9',
      title: 'Current git branch is round-2 (not main)',
      run: async () => {
        const g = inspectGitBranchState(ctx.repoRoot);
        assert(g.currentBranch === 'round-2', `Expected git branch 'round-2', got '${g.currentBranch}'`);
      }
    },
    {
      id: 'T1-F9-02',
      feature: 'F9',
      title: 'main branch and origin/main remain untouched at 66ce892',
      run: async () => {
        const g = inspectGitBranchState(ctx.repoRoot);
        assert(
          typeof g.mainHash === 'string' && g.mainHash.startsWith('66ce892'),
          `Expected local main at 66ce892, got ${JSON.stringify(g.mainHash)}`
        );
        assert(
          typeof g.originMainHash === 'string' && g.originMainHash.startsWith('66ce892'),
          `Expected origin/main at 66ce892, got ${JSON.stringify(g.originMainHash)}`
        );
      }
    },
    {
      id: 'T1-F9-03',
      feature: 'F9',
      title: 'round-2 working tree is clean and pushed to origin/round-2 without temp junk',
      run: async () => {
        const g = inspectGitBranchState(ctx.repoRoot);
        assert(g.currentBranch === 'round-2', `Expected branch round-2, got ${g.currentBranch}`);
        assert(
          g.round2Hash === g.originRound2Hash && g.headHash === g.round2Hash,
          `round-2 (${g.round2Hash}) does not match origin/round-2 (${g.originRound2Hash})`
        );
        assert(g.porcelainStatus === '', `Expected clean git working tree, got:\n${g.porcelainStatus}`);
      }
    },
    {
      id: 'T1-F9-04',
      feature: 'F9',
      title: 'Full myfloor -> apartment -> myfloor + walk + A* + Blueprint flow has zero console/HTTP errors',
      run: async () => {
        const cdp = await ctx.getSharedSession('myfloor');
        cdp.clearLogs();
        await switchEnvironment(cdp, 'apartment', ctx.timeoutMs);
        ctx.markSessionEnv('apartment');
        await cdp.pressKey('KeyW', 'w', 400);
        const pois = await discoverPois(cdp);
        const target = pois.find((p) => (p.distMeters ?? 0) >= 2.0) || pois[0];
        assert(target, 'No apartment POI available for route clear test');
        await cdp.mouseClick(target.rect.cx, target.rect.cy);
        await sleep(150);
        await cdp.evalJS(`document.getElementById('btn-poi-navigate')?.click()`);
        await sleep(250);
        await cdp.pressKey('KeyM', 'M', 90, { shift: true });
        await sleep(200);
        await cdp.evalJS(`document.getElementById('btn-close-blueprint')?.click()`);
        await sleep(120);
        await cdp.evalJS(`document.getElementById('btn-clear-route')?.click()`);
        await switchEnvironment(cdp, 'myfloor', ctx.timeoutMs);
        ctx.markSessionEnv('myfloor');
        const errs = cdp.getSameOriginErrors();
        assert(errs.totalBlocking === 0, `Errors across full switch+nav+blueprint flow: ${JSON.stringify(errs)}`);
      }
    },
    {
      id: 'T1-F9-05',
      feature: 'F9',
      title: 'Primary HUD panels stay within 1440x900 viewport without off-screen clipping or overlap',
      run: async () => {
        const cdp = await ctx.getSharedSession('myfloor');
        await cdp.setViewport(1440, 900);
        await sleep(200);
        try {
          const hud = await getHudState(cdp);
          const rects = [
            ['#command-header', hud.commandHeader?.rect],
            ['#waypoint-dock', hud.waypointDock?.rect],
            ['#hud-right-stack', hud.hudRightStack?.rect],
            ['#bottom-hud', hud.bottomHud?.rect]
          ];
          for (const [name, r] of rects) {
            assert(r && r.width > 0 && r.height > 0, `HUD panel ${name} missing/zero-size`);
            assert(
              r.left >= -2 && r.top >= -2 && r.right <= 1442 && r.bottom <= 902,
              `HUD panel ${name} clipped outside 1440x900: ${JSON.stringify(r)}`
            );
          }
          const overlaps = (a, b) =>
            !(a.right <= b.left + 2 || b.right <= a.left + 2 || a.bottom <= b.top + 2 || b.bottom <= a.top + 2);
          assert(!overlaps(hud.waypointDock.rect, hud.hudRightStack.rect), '#waypoint-dock overlaps #hud-right-stack');
          assert(!overlaps(hud.commandHeader.rect, hud.waypointDock.rect), '#command-header overlaps #waypoint-dock');
          assert(!overlaps(hud.commandHeader.rect, hud.hudRightStack.rect), '#command-header overlaps #hud-right-stack');
        } finally {
          await cdp.setViewport(1280, 800);
        }
      }
    }
  ];
}
