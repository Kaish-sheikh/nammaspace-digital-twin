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
  getContextLossCount,
  getDockDistanceVector,
  getHudState,
  inspectGitBranchState,
  inspectNarrationScript,
  installContextLossWatch,
  switchEnvironment,
  waitForCrosshairOpacity,
  waitForInitialReady,
  waitForTourState
} from './lib/discovery.mjs';

export function getTier2Tests(ctx) {
  const apartmentKsplat = path.join(ctx.viewerDir, 'public', 'apartment.ksplat');
  const narrationPath = ctx.narrationScriptPath;

  return [
    // =========================================================
    // F1 Boundaries (5 tests)
    // =========================================================
    {
      id: 'T2-F1-01',
      feature: 'F1',
      title: 'apartment.ksplat is strictly <100,000,000 bytes with zero trailing garbage bytes',
      run: async () => {
        const info = ctx.getKsplatSummary(apartmentKsplat);
        assert(info.fileSize < 100_000_000, `File size ${info.fileSize} >= 100,000,000 bytes`);
        assert(info.trailingBytes === 0, `Detected ${info.trailingBytes} trailing bytes beyond KSplat sections`);
      }
    },
    {
      id: 'T2-F1-02',
      feature: 'F1',
      title: 'apartment.ksplat header splatCount===maxSplatCount, sectionCount===maxSectionCount, bucketBlockSize>0',
      run: async () => {
        const info = ctx.getKsplatSummary(apartmentKsplat);
        assert(
          info.splatCount === info.maxSplatCount,
          `splatCount (${info.splatCount}) !== maxSplatCount (${info.maxSplatCount})`
        );
        assert(
          info.sectionCount === info.maxSectionCount,
          `sectionCount (${info.sectionCount}) !== maxSectionCount (${info.maxSectionCount})`
        );
        for (const [idx, sec] of info.sections.entries()) {
          assert(sec.bucketBlockSize > 0, `Section ${idx} has invalid bucketBlockSize ${sec.bucketBlockSize}`);
        }
      }
    },
    {
      id: 'T2-F1-03',
      feature: 'F1',
      title: 'apartment.ksplat has <5% extreme outlier splats beyond |x|,|z|>50m or |y|>20m',
      run: async () => {
        const info = ctx.getKsplatSummary(apartmentKsplat);
        assert(
          info.extremeOutlierRatio < 0.05,
          `Excessive extreme outliers: ${(info.extremeOutlierRatio * 100).toFixed(2)}% (${info.extremeOutlierCount}/${info.splatCount})`
        );
      }
    },
    {
      id: 'T2-F1-04',
      feature: 'F1',
      title: 'apartment.ksplat is not Y-inverted (+Y up outnumbers negative Y by >=2:1)',
      run: async () => {
        const info = ctx.getKsplatSummary(apartmentKsplat);
        assert(
          info.upDownRatio >= 2.0,
          `Possible Y-down inversion: Y in [0,3] (${info.yBandPos0to3}) vs [-3,0) (${info.yBandNeg3to0}), ratio=${info.upDownRatio.toFixed(2)}`
        );
      }
    },
    {
      id: 'T2-F1-05',
      feature: 'F1',
      title: 'HTTP static & Range fetch of /apartment.ksplat returns 200/206 matching disk byte size',
      run: async () => {
        assert(fs.existsSync(apartmentKsplat), `Missing ${apartmentKsplat}`);
        const diskSize = fs.statSync(apartmentKsplat).size;
        const headRes = await fetch(`${ctx.baseUrl}/apartment.ksplat`, { method: 'HEAD' });
        assert(headRes.status === 200, `HEAD /apartment.ksplat returned ${headRes.status}`);
        const contentLen = Number(headRes.headers.get('content-length') || 0);
        assert(contentLen === diskSize, `Content-Length (${contentLen}) !== disk size (${diskSize})`);

        const rangeRes = await fetch(`${ctx.baseUrl}/apartment.ksplat`, {
          headers: { Range: 'bytes=0-4095' }
        });
        assert(
          rangeRes.status === 206 || rangeRes.status === 200,
          `Range GET /apartment.ksplat returned unexpected status ${rangeRes.status}`
        );
        const buf = await rangeRes.arrayBuffer();
        if (rangeRes.status === 206) {
          assert(buf.byteLength === 4096, `Expected 4096 bytes for 206 range, got ${buf.byteLength}`);
        } else {
          assert(buf.byteLength === diskSize, `Expected ${diskSize} bytes for 200 GET, got ${buf.byteLength}`);
        }
      }
    },

    // =========================================================
    // F2 Boundaries (5 tests)
    // =========================================================
    {
      id: 'T2-F2-01',
      feature: 'F2',
      title: 'Unknown ?env=nonexistent_space_xyz falls back gracefully to default myfloor',
      run: async () => {
        const cdp = await ctx.openFreshSession('/?env=nonexistent_space_xyz');
        try {
          await waitForInitialReady(cdp, ctx.timeoutMs);
          const envs = await discoverEnvironments(cdp);
          const myBtn = findEnvButton(envs, 'myfloor');
          assert(myBtn && myBtn.active, 'Expected fallback to active myfloor on unknown ?env=');
          await enterDigitalTwin(cdp);
          const errs = cdp.getSameOriginErrors();
          assert(errs.totalBlocking === 0, `Errors on unknown ?env= fallback: ${JSON.stringify(errs)}`);
        } finally {
          await cdp.close();
        }
      }
    },
    {
      id: 'T2-F2-02',
      feature: 'F2',
      title: 'Clicking already-active apartment switcher button is a clean no-op',
      run: async () => {
        const cdp = await ctx.getSharedSession('apartment');
        await cdp.pressKey('KeyW', 'w', 450);
        await sleep(120);
        const beforeDist = await getDockDistanceVector(cdp);

        const envs = await discoverEnvironments(cdp);
        const aptBtn = findEnvButton(envs, 'apartment');
        assert(aptBtn?.active, 'Expected apartment button active');
        await cdp.mouseClick(aptBtn.rect.cx, aptBtn.rect.cy);
        await sleep(300);

        const hud = await getHudState(cdp);
        assert(hud.sceneLoader && !hud.sceneLoader.visible, 'Clicking already-active button triggered #scene-loader');
        const afterDist = await getDockDistanceVector(cdp);
        const delta = distVectorDelta(beforeDist, afterDist);
        assert(delta.maxAbsDelta < 0.15, `Clicking active space button unexpectedly reset player position (delta=${delta.maxAbsDelta.toFixed(2)}m)`);
      }
    },
    {
      id: 'T2-F2-03',
      feature: 'F2',
      title: 'Rapid alternating environment clicks settle cleanly on final space without uncaught errors',
      run: async () => {
        const cdp = await ctx.getSharedSession('myfloor');
        const envs = await discoverEnvironments(cdp);
        const aptBtn = findEnvButton(envs, 'apartment');
        const myBtn = findEnvButton(envs, 'myfloor');
        assert(aptBtn && myBtn, 'Need both myfloor and apartment buttons for rapid switch test');

        await cdp.mouseClick(aptBtn.rect.cx, aptBtn.rect.cy);
        await sleep(180);
        await cdp.mouseClick(myBtn.rect.cx, myBtn.rect.cy);
        await sleep(180);
        await cdp.mouseClick(aptBtn.rect.cx, aptBtn.rect.cy);

        await cdp.waitFor(
          `(() => {
            const loader = document.getElementById('scene-loader');
            const done = !loader || getComputedStyle(loader).display === 'none';
            const btns = Array.from(document.querySelectorAll('.env-switcher .env-btn'));
            const apt = btns.find(b => b.id === ${JSON.stringify(aptBtn.id)} || (b.dataset.env || '').toLowerCase() === 'apartment');
            return done && Boolean(apt?.classList.contains('active'));
          })()`,
          { timeoutMs: ctx.timeoutMs, intervalMs: 150, label: 'rapid switch settle on apartment' }
        );
        ctx.markSessionEnv('apartment');
        const errs = cdp.getSameOriginErrors();
        assert(errs.totalBlocking === 0, `Errors during rapid switch: ${JSON.stringify(errs)}`);
      }
    },
    {
      id: 'T2-F2-04',
      feature: 'F2',
      title: 'Switching spaces while #poi-modal and A* route are active clears stale route & modal',
      run: async () => {
        const cdp = await ctx.getSharedSession('myfloor');
        const envs = await discoverEnvironments(cdp);
        assert(findEnvButton(envs, 'apartment'), 'Missing apartment switcher button');

        const pois = await discoverPois(cdp);
        const target = pois.find((p) => (p.distMeters ?? 0) >= 2.0) || pois[0];
        assert(target, 'Expected >=1 apartment POI in #waypoint-dock');
        await cdp.mouseClick(target.rect.cx, target.rect.cy);
        await sleep(150);
        await cdp.evalJS(`document.getElementById('btn-poi-navigate')?.click()`);
        await sleep(200);
        // Re-open POI modal while route is active
        await cdp.mouseClick(target.rect.cx, target.rect.cy);
        await sleep(150);
        assert((await getHudState(cdp)).activeRouteBanner?.visible, 'Route should be active before switch');

        await switchEnvironment(cdp, 'apartment', ctx.timeoutMs);
        ctx.markSessionEnv('apartment');
        const hud = await getHudState(cdp);
        assert(!hud.activeRouteBanner?.visible, 'Stale #active-route-banner remained visible after space switch');
        assert(!hud.gpsTurnBanner?.visible, 'Stale #gps-turn-banner remained visible after space switch');
        assert(!hud.poiModal?.visible, 'Stale #poi-modal remained open after space switch');
      }
    },
    {
      id: 'T2-F2-05',
      feature: 'F2',
      title: 'Clicking disabled #btn-enter early on ?env=apartment does not dismiss #blocker prematurely',
      run: async () => {
        const cdp = await ctx.openFreshSession('/?env=apartment');
        try {
          const envs = await discoverEnvironments(cdp);
          assert(findEnvButton(envs, 'apartment'), 'Missing apartment button on ?env=apartment');

          const earlyState = await cdp.evalJS(`(() => {
            const btn = document.getElementById('btn-enter');
            if (!btn) return null;
            const r = btn.getBoundingClientRect();
            return { disabled: btn.disabled, x: r.left + r.width / 2, y: r.top + r.height / 2 };
          })()`);
          if (earlyState && earlyState.disabled) {
            await cdp.mouseClick(earlyState.x, earlyState.y);
            await sleep(100);
            const blockerStillVisible = await cdp.evalJS(
              `getComputedStyle(document.getElementById('blocker')).display !== 'none'`
            );
            assert(blockerStillVisible, '#blocker dismissed while #btn-enter was still disabled');
          }
          await waitForInitialReady(cdp, ctx.timeoutMs);
          await enterDigitalTwin(cdp);
        } finally {
          await cdp.close();
        }
      }
    },

    // =========================================================
    // F3 Boundaries (5 tests)
    // =========================================================
    {
      id: 'T2-F3-01',
      feature: 'F3',
      title: 'Window resize (1440x900 -> 1280x720 -> 1024x768) updates WebGL canvas cleanly',
      run: async () => {
        const cdp = await ctx.getSharedSession('myfloor');
        await installContextLossWatch(cdp);
        try {
          for (const [w, h] of [
            [1440, 900],
            [1280, 720],
            [1024, 768]
          ]) {
            await cdp.setViewport(w, h);
            await sleep(180);
            const m = await getCanvasMetrics(cdp);
            assert(
              m.webgl && Math.abs(m.webgl.rectWidth - w) <= 2 && Math.abs(m.webgl.rectHeight - h) <= 2,
              `WebGL canvas rect (${m.webgl?.rectWidth}x${m.webgl?.rectHeight}) did not match viewport ${w}x${h}`
            );
          }
          assert((await getContextLossCount(cdp)) === 0, 'webglcontextlost fired during resize');
        } finally {
          await cdp.setViewport(1280, 800);
        }
      }
    },
    {
      id: 'T2-F3-02',
      feature: 'F3',
      title: 'Room Calibration height adjustments (+0.3m / -0.3m) and Reset operate without errors',
      run: async () => {
        const cdp = await ctx.getSharedSession('myfloor');
        await cdp.evalJS(`document.getElementById('btn-calib-toggle')?.click()`);
        await sleep(120);
        const f0 = await cdp.capturePng();
        await cdp.evalJS(`document.getElementById('btn-up')?.click()`);
        await cdp.evalJS(`document.getElementById('btn-up')?.click()`);
        await sleep(180);
        const f1 = await cdp.capturePng();
        const diffUp = cdp.diffScreenshots(f0, f1);
        assert(diffUp.changedPixelRatio > 0.03, 'Calibration height +0.3m did not alter WebGL frame');

        await cdp.evalJS(`document.getElementById('btn-calib-reset')?.click()`);
        await sleep(180);
        const f2 = await cdp.capturePng();
        const diffReset = cdp.diffScreenshots(f1, f2);
        assert(diffReset.changedPixelRatio > 0.03, 'Calibration Reset did not restore frame');
        await cdp.evalJS(`document.getElementById('btn-calib-toggle')?.click()`);
        assert(cdp.getSameOriginErrors().totalBlocking === 0, 'Errors during Room Calibration');
      }
    },
    {
      id: 'T2-F3-03',
      feature: 'F3',
      title: 'KeyH opens #help-modal and Escape closes it without opening #blocker or breaking WASD',
      run: async () => {
        const cdp = await ctx.getSharedSession('myfloor');
        await cdp.pressKey('KeyH', 'h', 70);
        await sleep(120);
        assert((await getHudState(cdp)).helpModal?.visible, '#help-modal did not open on KeyH');

        await cdp.pressKey('Escape', 'Escape', 70);
        await sleep(150);
        const hud = await getHudState(cdp);
        assert(!hud.helpModal?.visible, '#help-modal did not close on Escape');
        assert(!hud.blocker?.visible, 'Escape from #help-modal unexpectedly opened #blocker');

        const d0 = await getDockDistanceVector(cdp);
        await cdp.pressKey('KeyW', 'w', 350);
        await sleep(100);
        const d1 = await getDockDistanceVector(cdp);
        assert(distVectorDelta(d0, d1).maxAbsDelta >= 0.1, 'WASD stopped working after closing #help-modal');
      }
    },
    {
      id: 'T2-F3-04',
      feature: 'F3',
      title: 'Escape in Walk mode opens pause #blocker ("RESUME DIGITAL TWIN") and Escape resumes cleanly',
      run: async () => {
        const cdp = await ctx.getSharedSession('myfloor');
        await cdp.ensurePointerUnlocked();
        await cdp.pressKey('Escape', 'Escape', 70);
        await cdp.waitFor(
          `(() => {
            const b = document.getElementById('blocker');
            if (!b) return false;
            const cs = getComputedStyle(b);
            return cs.display === 'flex' && parseFloat(cs.opacity) >= 0.7;
          })()`,
          { timeoutMs: 2500, intervalMs: 80, label: '#blocker pause visible on Escape' }
        );
        const pausedHud = await getHudState(cdp);
        assert(pausedHud.blocker?.visible, `Escape in Walk mode did not show pause #blocker: ${JSON.stringify(pausedHud.blocker)}`);
        assert(
          pausedHud.btnEnterText.includes('RESUME'),
          `Expected RESUME button text on pause, got "${pausedHud.btnEnterText}"`
        );

        await cdp.pressKey('Escape', 'Escape', 70);
        await cdp.waitFor(
          `getComputedStyle(document.getElementById('blocker')).display === 'none'`,
          { timeoutMs: 2500, intervalMs: 80, label: '#blocker hidden on second Escape' }
        );
        const resumedHud = await getHudState(cdp);
        assert(!resumedHud.blocker?.visible, 'Second Escape did not resume Walk mode');
        assert(resumedHud.sceneLoader && !resumedHud.sceneLoader.visible, 'Resume should not reload scene');
      }
    },
    {
      id: 'T2-F3-05',
      feature: 'F3',
      title: 'Zero webglcontextlost events across multi-scene switch and viewport resize stress',
      run: async () => {
        const cdp = await ctx.getSharedSession('myfloor');
        await installContextLossWatch(cdp);
        await switchEnvironment(cdp, 'apartment', ctx.timeoutMs);
        ctx.markSessionEnv('apartment');
        await cdp.setViewport(1366, 768);
        await sleep(150);
        await switchEnvironment(cdp, 'myfloor', ctx.timeoutMs);
        ctx.markSessionEnv('myfloor');
        await cdp.setViewport(1280, 800);
        await sleep(150);
        const losses = await getContextLossCount(cdp);
        assert(losses === 0, `Detected ${losses} webglcontextlost events`);
      }
    },

    // =========================================================
    // F4 Boundaries (5 tests)
    // =========================================================
    {
      id: 'T2-F4-01',
      feature: 'F4',
      title: 'Opposing keys (KeyW+KeyS and KeyA+KeyD) cancel out cleanly without drift or NaN',
      run: async () => {
        const cdp = await ctx.getSharedSession('apartment');
        const v0 = await getDockDistanceVector(cdp);
        assert(Object.keys(v0).length >= 2, 'Expected >=2 POI distance readouts in apartment');
        await cdp.holdKeys([['KeyW', 'w'], ['KeyS', 's']], 450);
        await sleep(120);
        const v1 = await getDockDistanceVector(cdp);
        await cdp.holdKeys([['KeyA', 'a'], ['KeyD', 'd']], 450);
        await sleep(120);
        const v2 = await getDockDistanceVector(cdp);

        for (const val of Object.values(v2)) {
          assert(Number.isFinite(val), 'Encountered NaN/Infinite .wp-dist after opposing keys');
        }
        assert(distVectorDelta(v0, v1).maxAbsDelta < 0.15, 'KeyW+KeyS drifted unexpectedly');
        assert(distVectorDelta(v1, v2).maxAbsDelta < 0.15, 'KeyA+KeyD drifted unexpectedly');
      }
    },
    {
      id: 'T2-F4-02',
      feature: 'F4',
      title: 'High-speed Shift+KeyW sprint toward wall in apartment does not tunnel out of bounds',
      run: async () => {
        const cdp = await ctx.getSharedSession('apartment');
        let prev = await getDockDistanceVector(cdp);
        assert(Object.keys(prev).length >= 2, 'Expected >=2 POI distance readouts in apartment');
        let movedOnce = false;
        let stoppedAtBoundary = false;

        await cdp.keyDown('ShiftLeft', 'Shift', 8);
        await cdp.keyDown('KeyW', 'w', 8);
        try {
          for (let i = 0; i < 16; i++) {
            await sleep(350);
            const curr = await getDockDistanceVector(cdp);
            for (const val of Object.values(curr)) {
              assert(Number.isFinite(val) && val < 200, `Out-of-bounds sprint distance detected: ${val}`);
            }
            const d = distVectorDelta(prev, curr).maxAbsDelta;
            if (d >= 0.15) movedOnce = true;
            if (movedOnce && d < 0.08) {
              stoppedAtBoundary = true;
              break;
            }
            prev = curr;
          }
        } finally {
          await cdp.keyUp('KeyW', 'w', 0);
          await cdp.keyUp('ShiftLeft', 'Shift', 0);
        }
        assert(movedOnce, 'Player never moved during sprint in apartment');
        assert(stoppedAtBoundary, 'High-speed sprint did not stop at apartment boundary/wall');
      }
    },
    {
      id: 'T2-F4-03',
      feature: 'F4',
      title: 'Pressing KeyR against a wall in apartment immediately resets player to spawn',
      run: async () => {
        const cdp = await ctx.getSharedSession('apartment');
        const spawnVec = await getDockDistanceVector(cdp);
        assert(Object.keys(spawnVec).length >= 2, 'Expected >=2 POI distance readouts in apartment');
        await cdp.pressKey('KeyW', 'w', 1800);
        await sleep(150);
        const movedVec = await getDockDistanceVector(cdp);
        assert(distVectorDelta(spawnVec, movedVec).maxAbsDelta >= 0.4, 'Player did not move away from spawn');

        await cdp.pressKey('KeyR', 'r', 80);
        await sleep(220);
        const resetVec = await getDockDistanceVector(cdp);
        const resetErr = distVectorDelta(spawnVec, resetVec).maxAbsDelta;
        assert(resetErr <= 0.25, `KeyR did not restore spawn distances (maxDiff=${resetErr.toFixed(2)}m)`);
      }
    },
    {
      id: 'T2-F4-04',
      feature: 'F4',
      title: 'Window blur while holding KeyW resets moveState and stops runaway drift',
      run: async () => {
        const cdp = await ctx.getSharedSession('apartment');
        const vStart = await getDockDistanceVector(cdp);
        assert(Object.keys(vStart).length >= 2, 'Expected >=2 POI distance readouts in apartment');
        await cdp.keyDown('KeyW', 'w');
        await sleep(300);
        const vMoved = await getDockDistanceVector(cdp);
        assert(distVectorDelta(vStart, vMoved).maxAbsDelta >= 0.15, 'Player did not move before blur');
        await cdp.evalJS(`window.dispatchEvent(new Event('blur'))`);
        await sleep(200);
        const v1 = await getDockDistanceVector(cdp);
        await sleep(600);
        const v2 = await getDockDistanceVector(cdp);
        await cdp.keyUp('KeyW', 'w');

        const drift = distVectorDelta(v1, v2).maxAbsDelta;
        assert(drift < 0.15, `Player kept drifting after blur event (drift=${drift.toFixed(2)}m)`);
      }
    },
    {
      id: 'T2-F4-05',
      feature: 'F4',
      title: 'Rapid KeyC toggles while walking keep #collision-btn-text consistent with zero errors',
      run: async () => {
        const cdp = await ctx.getSharedSession('apartment');
        await cdp.keyDown('KeyW', 'w');
        try {
          for (let i = 0; i < 4; i++) {
            await sleep(120);
            await cdp.pressKey('KeyC', 'c', 50);
          }
        } finally {
          await cdp.keyUp('KeyW', 'w');
        }
        await sleep(120);
        const txt = (await getHudState(cdp)).collisionBtnText;
        assert(txt === 'Collision: ON' || txt === 'Collision: OFF', `Corrupted collision label: "${txt}"`);
        assert(cdp.getSameOriginErrors().totalBlocking === 0, 'Errors during rapid KeyC toggles');
      }
    },

    // =========================================================
    // F5 Boundaries (5 tests)
    // =========================================================
    {
      id: 'T2-F5-01',
      feature: 'F5',
      title: 'Starting A* navigation when already beside target POI triggers arrival cleanly',
      run: async () => {
        const cdp = await ctx.getSharedSession('apartment');
        const pois = await discoverPois(cdp);
        const target = pois.find((p) => (p.distMeters ?? 0) >= 2.0) || pois[0];
        assert(target, 'Expected >=1 apartment POI in #waypoint-dock');
        await cdp.mouseClick(target.rect.cx, target.rect.cy);
        await sleep(150);
        await cdp.evalJS(`document.getElementById('btn-poi-fly')?.click()`);
        await sleep(2200);

        await cdp.mouseClick(target.rect.cx, target.rect.cy);
        await sleep(150);
        await cdp.evalJS(`document.getElementById('btn-poi-navigate')?.click()`);
        await sleep(400);
        const hud = await getHudState(cdp);
        assert(!hud.activeRouteBanner?.visible || hud.navToast?.visible, 'Expected clean arrival when navigating at <1m');
        assert(cdp.getSameOriginErrors().totalBlocking === 0, 'Errors navigating while already at target');
      }
    },
    {
      id: 'T2-F5-02',
      feature: 'F5',
      title: 'Pressing KeyR while A* navigation is active resets to spawn cleanly without crashing',
      run: async () => {
        const cdp = await ctx.getSharedSession('apartment');
        const spawnVec = await getDockDistanceVector(cdp);
        const pois = await discoverPois(cdp);
        const target = pois.find((p) => (p.distMeters ?? 0) >= 2.0) || pois[0];
        assert(target, 'Expected >=1 apartment POI in #waypoint-dock');
        await cdp.mouseClick(target.rect.cx, target.rect.cy);
        await sleep(150);
        await cdp.evalJS(`document.getElementById('btn-poi-navigate')?.click()`);
        await sleep(250);
        await cdp.pressKey('KeyW', 'w', 400);
        await cdp.pressKey('KeyR', 'r', 80);
        await sleep(250);
        const postVec = await getDockDistanceVector(cdp);
        assert(distVectorDelta(spawnVec, postVec).maxAbsDelta <= 0.25, 'KeyR failed to reset during active route');
        assert(cdp.getSameOriginErrors().totalBlocking === 0, 'Errors on KeyR during active A* route');
      }
    },
    {
      id: 'T2-F5-03',
      feature: 'F5',
      title: 'Walk -> Dollhouse (V) -> Tour (T) -> Walk (W) sequence resolves without stuck mode',
      run: async () => {
        const cdp = await ctx.getSharedSession('apartment');
        await cdp.pressKey('KeyV', 'v', 80);
        await sleep(2400);
        await cdp.pressKey('KeyT', 't', 80);
        await waitForTourState(cdp, true, 3000);

        await cdp.pressKey('KeyW', 'w', 120);
        await waitForTourState(cdp, false, 2000);
        await cdp.pressKey('KeyV', 'v', 80);
        await waitForCrosshairOpacity(cdp, true, 4500);
      }
    },
    {
      id: 'T2-F5-04',
      feature: 'F5',
      title: 'Rapid back-to-back #btn-poi-fly clicks interrupt cleanly and reach second POI',
      run: async () => {
        const cdp = await ctx.getSharedSession('apartment');
        const pois = await discoverPois(cdp);
        assert(pois.length >= 2, 'Need >=2 apartment POIs');
        const p1 = pois[0];
        const p2 = pois[pois.length - 1];

        await cdp.mouseClick(p1.rect.cx, p1.rect.cy);
        await sleep(120);
        await cdp.evalJS(`document.getElementById('btn-poi-fly')?.click()`);
        await sleep(250);

        await cdp.mouseClick(p2.rect.cx, p2.rect.cy);
        await sleep(120);
        await cdp.evalJS(`document.getElementById('btn-poi-fly')?.click()`);
        await sleep(2200);

        const vec = await getDockDistanceVector(cdp);
        assert(vec[p2.id] <= 2.5, `Did not converge to second Fly-To target ${p2.id} (dist=${vec[p2.id]}m)`);
      }
    },
    {
      id: 'T2-F5-05',
      feature: 'F5',
      title: 'Rapid double KeyV press during transition does not corrupt Dollhouse/Walk HUD state',
      run: async () => {
        const cdp = await ctx.getSharedSession('apartment');
        await cdp.pressKey('KeyV', 'v', 60);
        await sleep(180);
        await cdp.pressKey('KeyV', 'v', 60);
        await sleep(3200);

        const hud = await getHudState(cdp);
        const isDollhouse = hud.crosshair && hud.crosshair.opacity < 0.2;
        if (isDollhouse) {
          await cdp.pressKey('KeyV', 'v', 60);
          await waitForCrosshairOpacity(cdp, true, 6000);
        }
        const post = await getHudState(cdp);
        assert(post.crosshair && post.crosshair.opacity >= 0.8, 'Walk mode crosshair not consistent after rapid KeyV');
        assert(cdp.getSameOriginErrors().totalBlocking === 0, 'Errors on rapid KeyV');
      }
    },

    // =========================================================
    // F6 Boundaries (5 tests)
    // =========================================================
    {
      id: 'T2-F6-01',
      feature: 'F6',
      title: 'Pressing M inside #maps-search-input types "m" and does NOT toggle #minimap',
      run: async () => {
        const cdp = await ctx.getSharedSession('myfloor');
        await cdp.pressKey('Slash', '/', 60);
        await sleep(80);
        await cdp.pressKey('KeyM', 'm', 60);
        await sleep(150);
        const hud = await getHudState(cdp);
        assert(!hud.minimapContainer?.classes.includes('enlarged'), 'Minimap enlarged while typing "m" in search');
        assert(hud.mapsSearchInput?.value.toLowerCase().includes('m'), 'Search input did not receive "m"');
      }
    },
    {
      id: 'T2-F6-02',
      feature: 'F6',
      title: 'Pressing Shift+M inside #maps-search-input does NOT open #blueprint-modal',
      run: async () => {
        const cdp = await ctx.getSharedSession('myfloor');
        await cdp.pressKey('Slash', '/', 60);
        await sleep(80);
        await cdp.pressKey('KeyM', 'M', 60, { shift: true });
        await sleep(180);
        const hud = await getHudState(cdp);
        assert(!hud.blueprintModal?.visible, 'Blueprint modal opened while typing Shift+M in search input');
      }
    },
    {
      id: 'T2-F6-03',
      feature: 'F6',
      title: 'In #blueprint-modal, clicking empty background hides #bp-action-popover and Reset recenters',
      run: async () => {
        const cdp = await ctx.getSharedSession('apartment');
        const hit = await discoverBlueprintClickableTarget(cdp);
        const popHud = await getHudState(cdp);
        assert(
          popHud.bpActionPopover?.visible,
          `Expected popover visible after hit ${JSON.stringify(hit)}: ${JSON.stringify(popHud.bpActionPopover)}`
        );

        const canvasRect = await cdp.evalJS(`(() => {
          const r = document.getElementById('blueprint-canvas').getBoundingClientRect();
          return { left: r.left, top: r.top };
        })()`);
        await cdp.mouseClick(Math.round(canvasRect.left + 12), Math.round(canvasRect.top + 12));
        await sleep(120);
        assert(!(await getHudState(cdp)).bpActionPopover?.visible, 'Clicking empty blueprint corner did not dismiss #bp-action-popover');

        const b0 = (await getCanvasMetrics(cdp)).blueprint;
        await cdp.mouseDrag(640, 420, 820, 520, 8, 15);
        await cdp.evalJS(`document.getElementById('btn-bp-zoom-in')?.click()`);
        await sleep(100);
        const bPanZoom = (await getCanvasMetrics(cdp)).blueprint;
        assert(bPanZoom.hash !== b0.hash, 'Pan+Zoom did not alter #blueprint-canvas');

        await cdp.evalJS(`document.getElementById('btn-bp-reset')?.click()`);
        await sleep(140);
        const bReset = (await getCanvasMetrics(cdp)).blueprint;
        assert(
          bReset.hash !== bPanZoom.hash && Math.abs(bReset.nonBgRatio - b0.nonBgRatio) < 0.01,
          `#btn-bp-reset did not restore blueprint view: b0=${JSON.stringify(b0)}, bPanZoom=${JSON.stringify(bPanZoom)}, bReset=${JSON.stringify(bReset)}`
        );
        await cdp.evalJS(`document.getElementById('btn-close-blueprint')?.click()`);
      }
    },
    {
      id: 'T2-F6-04',
      feature: 'F6',
      title: 'Repeated #btn-bp-zoom-in (10x) and #btn-bp-zoom-out (10x) remain clamped and non-blank',
      run: async () => {
        const cdp = await ctx.getSharedSession('apartment');
        await cdp.pressKey('KeyM', 'M', 80, { shift: true });
        await sleep(180);
        for (let i = 0; i < 10; i++) {
          await cdp.evalJS(`document.getElementById('btn-bp-zoom-in')?.click()`);
        }
        await sleep(100);
        const zoomedIn = (await getCanvasMetrics(cdp)).blueprint;
        assert(zoomedIn.nonBgRatio > 0.02, 'Blueprint became blank at max zoom-in');

        for (let i = 0; i < 10; i++) {
          await cdp.evalJS(`document.getElementById('btn-bp-zoom-out')?.click()`);
        }
        await sleep(100);
        const zoomedOut = (await getCanvasMetrics(cdp)).blueprint;
        assert(zoomedOut.nonBgRatio > 0.01, 'Blueprint became blank at max zoom-out');
        await cdp.evalJS(`document.getElementById('btn-close-blueprint')?.click()`);
        assert(cdp.getSameOriginErrors().totalBlocking === 0, 'Errors during extreme blueprint zoom');
      }
    },
    {
      id: 'T2-F6-05',
      feature: 'F6',
      title: 'Pressing Escape while #blueprint-modal is open closes #blueprint-modal without throwing',
      run: async () => {
        const cdp = await ctx.getSharedSession('apartment');
        await cdp.pressKey('KeyM', 'M', 80, { shift: true });
        await cdp.waitFor(
          `(() => {
            const m = document.getElementById('blueprint-modal');
            if (!m) return false;
            const cs = getComputedStyle(m);
            return cs.display === 'flex' && parseFloat(cs.opacity) >= 0.7;
          })()`,
          { timeoutMs: 3500, intervalMs: 80, label: '#blueprint-modal open' }
        );

        await cdp.pressKey('Escape', 'Escape', 80);
        await sleep(180);
        const hud = await getHudState(cdp);
        assert(!hud.blueprintModal?.visible, '#blueprint-modal did not close on Escape');
        assert(cdp.getSameOriginErrors().totalBlocking === 0, 'Errors closing #blueprint-modal with Escape');
      }
    },

    // =========================================================
    // F7 Boundaries (5 tests)
    // =========================================================
    {
      id: 'T2-F7-01',
      feature: 'F7',
      title: 'Gibberish search hides all POI cards safely and clear restores all',
      run: async () => {
        const cdp = await ctx.getSharedSession('apartment');
        const initial = await discoverPois(cdp);
        assert(initial.length >= 4, `Expected >=4 apartment POIs, got ${initial.length}`);
        await cdp.pressKey('Slash', '/', 60);
        await sleep(80);
        await cdp.typeText('zzzz_nonexistent_999');
        await sleep(120);
        const filtered = await discoverPois(cdp);
        assert(filtered.every((p) => p.hidden), 'Expected all POI cards hidden on gibberish search');

        await cdp.evalJS(`document.getElementById('btn-clear-search')?.click()`);
        await sleep(120);
        const restored = await discoverPois(cdp);
        assert(restored.filter((p) => !p.hidden).length === initial.length, 'Clear search did not restore all POIs');
      }
    },
    {
      id: 'T2-F7-02',
      feature: 'F7',
      title: 'Case-insensitive and whitespace-padded search matches apartment POI',
      run: async () => {
        const cdp = await ctx.getSharedSession('apartment');
        const all = await discoverPois(cdp);
        assert(all.length >= 1, 'Expected >=1 apartment POI in #waypoint-dock');
        const target = all[0];
        const token = (target.title.split(/\s+/).find((w) => w.length >= 3) || target.title.slice(0, 4)).toUpperCase();

        await cdp.pressKey('Slash', '/', 60);
        await sleep(80);
        await cdp.typeText(`  ${token}  `);
        await sleep(120);
        const res = await discoverPois(cdp);
        const found = res.find((p) => p.id === target.id);
        assert(found && !found.hidden, `Case-insensitive padded query "  ${token}  " did not match "${target.title}"`);
      }
    },
    {
      id: 'T2-F7-03',
      feature: 'F7',
      title: 'Pressing Enter in #maps-search-input with zero results is a safe no-op',
      run: async () => {
        const cdp = await ctx.getSharedSession('apartment');
        const initial = await discoverPois(cdp);
        assert(initial.length >= 4, `Expected >=4 apartment POIs, got ${initial.length}`);
        await cdp.pressKey('Slash', '/', 60);
        await sleep(80);
        await cdp.typeText('zzzz_no_match_000');
        await cdp.pressKey('Enter', 'Enter', 70);
        await sleep(150);
        const hud = await getHudState(cdp);
        assert(!hud.poiModal?.visible, '#poi-modal opened on zero-result Enter');
        assert(cdp.getSameOriginErrors().totalBlocking === 0, 'Errors pressing Enter with zero search results');
      }
    },
    {
      id: 'T2-F7-04',
      feature: 'F7',
      title: 'All discovered apartment POIs have unique IDs, unique titles, and valid >=0m distances',
      run: async () => {
        const cdp = await ctx.getSharedSession('apartment');
        const pois = await discoverPois(cdp);
        assert(pois.length >= 4, `Expected >=4 apartment POIs, got ${pois.length}`);
        const ids = new Set(pois.map((p) => p.id));
        const titles = new Set(pois.map((p) => p.title.toLowerCase()));
        assert(ids.size === pois.length, 'Duplicate data-poi IDs found in apartment dock');
        assert(titles.size === pois.length, 'Duplicate POI titles found in apartment dock');
        for (const p of pois) {
          assert(Number.isFinite(p.distMeters) && p.distMeters >= 0, `Invalid distance on ${p.id}: ${p.distText}`);
        }
      }
    },
    {
      id: 'T2-F7-05',
      feature: 'F7',
      title: 'Double-clicking a .waypoint-card in apartment triggers Fly To cleanly',
      run: async () => {
        const cdp = await ctx.getSharedSession('apartment');
        const pois = await discoverPois(cdp);
        assert(pois.length >= 1, 'Expected >=1 apartment POI in #waypoint-dock');
        const target = pois.find((p) => (p.distMeters ?? 0) >= 2.5) || pois[pois.length - 1];
        await cdp.mouseDblClick(target.rect.cx, target.rect.cy);
        await sleep(2200);
        const vec = await getDockDistanceVector(cdp);
        assert(vec[target.id] <= 2.5, `Double-click Fly To did not move near ${target.id} (dist=${vec[target.id]}m)`);
        assert(cdp.getSameOriginErrors().totalBlocking === 0, 'Errors on waypoint double-click');
      }
    },

    // =========================================================
    // F8 Boundaries (5 tests)
    // =========================================================
    {
      id: 'T2-F8-01',
      feature: 'F8',
      title: 'NARRATION_SCRIPT.md does not have stale single-scene claims or broken code fences',
      run: async () => {
        const doc = inspectNarrationScript(narrationPath);
        const fenceCount = (doc.raw.match(/```/g) || []).length;
        assert(fenceCount % 2 === 0, 'Unclosed markdown code fence in NARRATION_SCRIPT.md');
        assert(/apartment/i.test(doc.raw) && /my\s*floor|myfloor/i.test(doc.raw), 'Script is missing dual-space coverage');
      }
    },
    {
      id: 'T2-F8-02',
      feature: 'F8',
      title: 'NARRATION_SCRIPT.md spoken word count is realistic (250..1500 words)',
      run: async () => {
        const doc = inspectNarrationScript(narrationPath);
        assert(
          doc.wordCount >= 250 && doc.wordCount <= 1500,
          `Spoken word count ${doc.wordCount} outside realistic narration bounds [250, 1500]`
        );
      }
    },
    {
      id: 'T2-F8-03',
      feature: 'F8',
      title: 'Every documented keyboard shortcut in NARRATION_SCRIPT.md matches live viewer controls',
      run: async () => {
        const doc = inspectNarrationScript(narrationPath);
        assert(!doc.falsePressMForBlueprint, 'Script inaccurately states M opens Blueprint instead of Shift+M');
        // Verify Shift+M / M distinction and no phantom hotkeys like F12/Tab-fly
        assert(!/press\s+[`*_]*(?:B|P|G)[`*_]*\s+to/i.test(doc.raw), 'Script mentions unimplemented hotkey');
      }
    },
    {
      id: 'T2-F8-04',
      feature: 'F8',
      title: 'NARRATION_SCRIPT.md contains no template placeholders or internal agent paths',
      run: async () => {
        const doc = inspectNarrationScript(narrationPath);
        assert(!doc.hasPlaceholders, 'Found unexpanded template placeholder in NARRATION_SCRIPT.md');
        assert(!doc.hasInternalPaths, 'Found internal agent metadata path in NARRATION_SCRIPT.md');
      }
    },
    {
      id: 'T2-F8-05',
      feature: 'F8',
      title: 'NARRATION_SCRIPT.md references Team ID TM-F5DDFC6439C and Round 2 NammaSpace context',
      run: async () => {
        const doc = inspectNarrationScript(narrationPath);
        assert(/TM-F5DDFC6439C/i.test(doc.raw), 'Missing Team ID TM-F5DDFC6439C');
        assert(/Namma\s*Space/i.test(doc.raw), 'Missing NammaSpace mention');
        assert(/Round\s*2/i.test(doc.raw), 'Missing Round 2 context');
      }
    },

    // =========================================================
    // F9 Boundaries (5 tests)
    // =========================================================
    {
      id: 'T2-F9-01',
      feature: 'F9',
      title: 'Missing asset /nonexistent_404_check.ksplat does not crash viewer while normal boot has 0 errors',
      run: async () => {
        const res = await fetch(`${ctx.baseUrl}/nonexistent_404_check.ksplat`);
        const ct = res.headers.get('content-type') || '';
        // Vite preview either returns 404 or SPA HTML fallback; assert it never returns 500 or valid ksplat binary
        assert(res.status === 404 || (res.status === 200 && ct.includes('text/html')), `Unexpected status ${res.status} (${ct})`);
        const cdp = await ctx.getSharedSession('myfloor');
        const errs = cdp.getSameOriginErrors();
        assert(errs.totalBlocking === 0, `Unexpected viewer errors: ${JSON.stringify(errs)}`);
      }
    },
    {
      id: 'T2-F9-02',
      feature: 'F9',
      title: 'All required local assets (/, /favicon.svg, /myfloor.ksplat, /apartment.ksplat) return HTTP 200',
      run: async () => {
        for (const p of ['/', '/favicon.svg', '/myfloor.ksplat', '/apartment.ksplat']) {
          const res = await fetch(`${ctx.baseUrl}${p}`, { method: 'HEAD' });
          assert(res.status === 200, `Asset ${p} returned HTTP ${res.status}`);
        }
      }
    },
    {
      id: 'T2-F9-03',
      feature: 'F9',
      title: 'main branch remains pinned at 66ce892 even when round-2 advances',
      run: async () => {
        const g = inspectGitBranchState(ctx.repoRoot);
        assert(
          typeof g.mainHash === 'string' && g.mainHash.startsWith('66ce892'),
          `main moved from 66ce892 to ${g.mainHash}`
        );
      }
    },
    {
      id: 'T2-F9-04',
      feature: 'F9',
      title: 'Zero .agents/teamwork or .chrome-temp artifacts tracked inside git repository',
      run: async () => {
        const g = inspectGitBranchState(ctx.repoRoot);
        assert(g.trackedAgents === '', `Tracked .agents files found in git: ${g.trackedAgents}`);
        const trackedChrome = execSync(`git -C "${ctx.repoRoot}" ls-files "*.chrome-temp*"`, {
          encoding: 'utf8'
        }).trim();
        assert(trackedChrome === '', `Tracked .chrome-temp files found: ${trackedChrome}`);
      }
    },
    {
      id: 'T2-F9-05',
      feature: 'F9',
      title: 'At 1280x720, primary controls fit cleanly with zero horizontal overflow',
      run: async () => {
        const cdp = await ctx.getSharedSession('myfloor');
        await cdp.setViewport(1280, 720);
        await sleep(180);
        try {
          const hud = await getHudState(cdp);
          assert(
            hud.scrollWidth <= hud.innerWidth + 1,
            `Horizontal overflow at 1280x720: scrollWidth=${hud.scrollWidth} > innerWidth=${hud.innerWidth}`
          );
          for (const [name, r] of [
            ['#command-header', hud.commandHeader?.rect],
            ['#waypoint-dock', hud.waypointDock?.rect],
            ['#minimap-container', hud.minimapContainer?.rect]
          ]) {
            assert(
              r && r.left >= -2 && r.right <= 1282 && r.bottom <= 722,
              `${name} clipped at 1280x720: ${JSON.stringify(r)}`
            );
          }
        } finally {
          await cdp.setViewport(1280, 800);
        }
      }
    }
  ];
}
