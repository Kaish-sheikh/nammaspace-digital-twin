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
  waitForRouteBanner,
  waitForTourState
} from './lib/discovery.mjs';

export function getTier4Tests(ctx) {
  const apartmentKsplat = path.join(ctx.viewerDir, 'public', 'apartment.ksplat');
  const myfloorKsplat = path.join(ctx.viewerDir, 'public', 'myfloor.ksplat');

  return [
    {
      id: 'T4-01',
      feature: 'F1,F2,F3,F4,F5,F6,F7,F9',
      title: '1440x900 Presenter Live Showcase Walkthrough (myfloor -> apartment full flow)',
      run: async () => {
        const cdp = await ctx.openFreshSession('/', { width: 1440, height: 900 });
        try {
          await waitForInitialReady(cdp, ctx.timeoutMs);
          await enterDigitalTwin(cdp);
          await installContextLossWatch(cdp);

          // 1. Walk & wall-slide in myfloor
          const myStart = await getDockDistanceVector(cdp);
          await cdp.pressKey('KeyW', 'w', 550);
          await cdp.holdKeys([['KeyW', 'w'], ['KeyD', 'd']], 400);
          await sleep(120);
          assert(distVectorDelta(myStart, await getDockDistanceVector(cdp)).maxAbsDelta >= 0.2, 'myfloor walk failed');

          // 2. Switch to apartment via UI switcher
          const sw = await switchEnvironment(cdp, 'apartment', ctx.timeoutMs);
          ctx.markSessionEnv('apartment');
          assert(sw.hud.statusFidelity.length > 0, 'Missing #status-fidelity in apartment');
          const { stats } = await cdp.sampleViewportStats();
          assert(stats.nonBlackRatio > 0.3 && stats.stdLuma > 8, 'apartment WebGL render blank');

          // 3. Walk + Sprint + Collision toggle + Reset
          const aptStart = await getDockDistanceVector(cdp);
          await cdp.holdKeys([['KeyW', 'w']], 500, { shift: true });
          await sleep(120);
          assert(distVectorDelta(aptStart, await getDockDistanceVector(cdp)).maxAbsDelta >= 0.3, 'apartment sprint failed');
          await cdp.pressKey('KeyC', 'c', 70);
          await sleep(100);
          assert((await getHudState(cdp)).collisionBtnText === 'Collision: OFF', 'Collision toggle OFF failed');
          await cdp.pressKey('KeyC', 'c', 70);
          await sleep(100);
          await cdp.pressKey('KeyR', 'r', 80);
          await sleep(200);

          // 4. Search & Fly To an apartment POI
          const pois = await discoverPois(cdp);
          assert(pois.length >= 4, 'Expected >=4 apartment POIs');
          const target = pois.find((p) => (p.distMeters ?? 0) >= 2.0) || pois[pois.length - 1];
          const token = target.title.split(/\s+/).find((w) => w.length >= 3) || target.title.slice(0, 4);
          await cdp.pressKey('Slash', '/', 60);
          await cdp.typeText(token);
          await sleep(120);
          await cdp.mouseClick(target.rect.cx, target.rect.cy);
          await sleep(120);
          await cdp.evalJS(`document.getElementById('btn-poi-fly')?.click()`);
          await sleep(2200);
          await cdp.evalJS(`document.getElementById('btn-clear-search')?.click()`);

          // 5. Blueprint Shift+M, zoom/pan, zone click & Teleport
          const hit = await discoverBlueprintClickableTarget(cdp, { minDistanceMeters: 1.0 });
          assert(hit.title.length > 0, 'Blueprint popover missing title');
          await cdp.evalJS(`document.getElementById('btn-bp-zoom-in')?.click()`);
          await cdp.evalJS(`document.getElementById('bp-btn-teleport')?.click()`);
          await sleep(600);

          // 6. Navigate (A*) + Dollhouse (V) + Tour (T) + Exit
          await cdp.pressKey('KeyR', 'r', 80);
          await sleep(200);
          await cdp.mouseClick(target.rect.cx, target.rect.cy);
          await sleep(120);
          await cdp.evalJS(`document.getElementById('btn-poi-navigate')?.click()`);
          await waitForRouteBanner(cdp, true, 2500);
          assert((await getHudState(cdp)).activeRouteBanner?.visible, 'A* route did not activate');

          await cdp.pressKey('KeyV', 'v', 80);
          await sleep(1800);
          await cdp.pressKey('KeyV', 'v', 80);
          await waitForCrosshairOpacity(cdp, true, 4500);

          await cdp.pressKey('KeyT', 't', 80);
          await waitForTourState(cdp, true, 3000);
          await cdp.evalJS(`document.getElementById('btn-stop-tour')?.click()`);
          await waitForTourState(cdp, false, 2000);

          assert((await getContextLossCount(cdp)) === 0, 'WebGL context lost during walkthrough');
          const errs = cdp.getSameOriginErrors();
          assert(errs.totalBlocking === 0, `Errors in T4-01 walkthrough: ${JSON.stringify(errs)}`);
        } finally {
          await cdp.close();
        }
      }
    },
    {
      id: 'T4-02',
      feature: 'F2,F3,F4,F5,F6,F7,F9',
      title: '1280x720 Judge Evaluation on Laptop Viewport (responsive HUD + apartment controls)',
      run: async () => {
        const cdp = await ctx.openFreshSession('/', { width: 1280, height: 720 });
        try {
          await waitForInitialReady(cdp, ctx.timeoutMs);
          await enterDigitalTwin(cdp);
          await switchEnvironment(cdp, 'apartment', ctx.timeoutMs);

          const hud = await getHudState(cdp);
          assert(hud.scrollWidth <= 1281, `Horizontal overflow at 1280x720: ${hud.scrollWidth}`);
          const overlaps = (a, b) =>
            !(a.right <= b.left + 2 || b.right <= a.left + 2 || a.bottom <= b.top + 2 || b.bottom <= a.top + 2);
          assert(!overlaps(hud.waypointDock.rect, hud.hudRightStack.rect), 'Dock overlaps minimap at 1280x720');
          assert(!overlaps(hud.commandHeader.rect, hud.waypointDock.rect), 'Header overlaps dock at 1280x720');

          // Enlarge minimap with M and verify no overlap with dock or header
          await cdp.pressKey('KeyM', 'm', 70);
          await sleep(180);
          const bigHud = await getHudState(cdp);
          assert(bigHud.minimapContainer?.classes.includes('enlarged'), 'Minimap did not enlarge');
          assert(!overlaps(bigHud.waypointDock.rect, bigHud.hudRightStack.rect), 'Enlarged minimap overlaps dock');
          await cdp.pressKey('KeyM', 'm', 70);
          await sleep(120);

          // Open Blueprint at 1280x720
          await cdp.pressKey('KeyM', 'M', 80, { shift: true });
          await sleep(200);
          const bp = (await getCanvasMetrics(cdp)).blueprint;
          assert(bp && bp.nonBgRatio > 0.03, 'Blueprint blank at 1280x720');
          await cdp.evalJS(`document.getElementById('btn-close-blueprint')?.click()`);
          await sleep(120);

          // Search + Navigate
          const pois = await discoverPois(cdp);
          const target = pois.find((p) => (p.distMeters ?? 0) >= 2.0) || pois[0];
          assert(target, 'Expected >=1 apartment POI at 1280x720');
          await cdp.mouseClick(target.rect.cx, target.rect.cy);
          await sleep(120);
          await cdp.evalJS(`document.getElementById('btn-poi-navigate')?.click()`);
          await waitForRouteBanner(cdp, true, 2500);
          assert((await getHudState(cdp)).activeRouteBanner?.visible, 'Navigate failed at 1280x720');

          const errs = cdp.getSameOriginErrors();
          assert(errs.totalBlocking === 0, `Errors at 1280x720: ${JSON.stringify(errs)}`);
        } finally {
          await cdp.close();
        }
      }
    },
    {
      id: 'T4-03',
      feature: 'F1,F2,F5,F6,F7',
      title: '1440x900 Direct Deep-Link ?env=apartment Boot & POI Navigation / Cancel Flow',
      run: async () => {
        const cdp = await ctx.openFreshSession('/?env=apartment', { width: 1440, height: 900 });
        try {
          await waitForInitialReady(cdp, ctx.timeoutMs);
          const envs = await discoverEnvironments(cdp);
          assert(findEnvButton(envs, 'apartment')?.active, 'apartment not active on ?env=apartment');
          await enterDigitalTwin(cdp);

          const pois = await discoverPois(cdp);
          assert(pois.length >= 4, 'Expected >=4 apartment POIs on deep-link boot');
          const target = pois.find((p) => (p.distMeters ?? 0) >= 2.0) || pois[pois.length - 1];

          await cdp.mouseClick(target.rect.cx, target.rect.cy);
          await sleep(150);
          await cdp.evalJS(`document.getElementById('btn-poi-navigate')?.click()`);
          await waitForRouteBanner(cdp, true, 2500);
          const navHud = await getHudState(cdp);
          assert(navHud.activeRouteBanner?.visible && navHud.gpsTurnBanner?.visible, 'A* HUD missing on deep-link');

          await cdp.evalJS(`document.getElementById('btn-clear-route')?.click()`);
          await sleep(200);
          const idleHud = await getHudState(cdp);
          assert(!idleHud.activeRouteBanner?.visible && !idleHud.gpsTurnBanner?.visible, 'Route banners did not clear cleanly');

          // Fly To
          await cdp.mouseClick(target.rect.cx, target.rect.cy);
          await sleep(150);
          await cdp.evalJS(`document.getElementById('btn-poi-fly')?.click()`);
          await sleep(2200);
          const postDist = (await getDockDistanceVector(cdp))[target.id];
          assert(postDist <= 2.5, `Fly To on deep-link did not arrive near ${target.id} (${postDist}m)`);

          const errs = cdp.getSameOriginErrors();
          assert(errs.totalBlocking === 0, `Errors on ?env=apartment flow: ${JSON.stringify(errs)}`);
        } finally {
          await cdp.close();
        }
      }
    },
    {
      id: 'T4-04',
      feature: 'F2,F4,F9',
      title: '1440x900 myfloor Non-Regression Walkthrough (POIs, walk, collision, search, A*, Blueprint)',
      run: async () => {
        const cdp = await ctx.openFreshSession('/', { width: 1440, height: 900 });
        try {
          await waitForInitialReady(cdp, ctx.timeoutMs);
          await enterDigitalTwin(cdp);

          const pois = await discoverPois(cdp);
          const titles = pois.map((p) => p.title);
          assert(
            titles.some((t) => /Central Floor Concourse/i.test(t)) &&
              titles.some((t) => /Kitchen/i.test(t)),
            `myfloor expected POIs missing: ${titles.join(', ')}`
          );

          // Walk north & test collision + C toggle
          const d0 = await getDockDistanceVector(cdp);
          await cdp.pressKey('KeyW', 'w', 1100);
          await sleep(150);
          assert(distVectorDelta(d0, await getDockDistanceVector(cdp)).maxAbsDelta >= 0.25, 'myfloor walk regression');
          await cdp.pressKey('KeyC', 'c', 70);
          await sleep(100);
          assert((await getHudState(cdp)).collisionBtnText === 'Collision: OFF', 'myfloor Collision toggle failed');
          await cdp.pressKey('KeyC', 'c', 70);

          // Search Kitchen & Navigate
          await cdp.pressKey('Slash', '/', 60);
          await cdp.typeText('Kitchen');
          await sleep(150);
          const kitchen = (await discoverPois(cdp)).find((p) => !p.hidden && /Kitchen/i.test(p.title));
          assert(kitchen, 'Kitchen search failed in myfloor');
          await cdp.mouseClick(kitchen.rect.cx, kitchen.rect.cy);
          await cdp.waitFor(`getComputedStyle(document.getElementById('poi-modal')).display === 'block'`, {
            timeoutMs: 3000,
            label: '#poi-modal open for Kitchen'
          });
          await cdp.evalJS(`document.getElementById('btn-poi-navigate')?.click()`);
          await waitForRouteBanner(cdp, true, 2500);
          assert((await getHudState(cdp)).activeRouteBanner?.visible, 'myfloor A* navigation regression');

          // Blueprint modal
          await cdp.pressKey('KeyM', 'M', 80, { shift: true });
          await sleep(200);
          const bp = (await getCanvasMetrics(cdp)).blueprint;
          assert(bp && bp.nonBgRatio > 0.03, 'myfloor blueprint blank');
          await cdp.evalJS(`document.getElementById('btn-close-blueprint')?.click()`);

          const errs = cdp.getSameOriginErrors();
          assert(errs.totalBlocking === 0, `Errors in myfloor regression check: ${JSON.stringify(errs)}`);
        } finally {
          await cdp.close();
        }
      }
    },
    {
      id: 'T4-05',
      feature: 'F3,F9',
      title: '1440x900 Stress & Recovery (rapid space switch, modal/mode toggles, viewport resizes)',
      run: async () => {
        const cdp = await ctx.openFreshSession('/', { width: 1440, height: 900 });
        try {
          await waitForInitialReady(cdp, ctx.timeoutMs);
          await enterDigitalTwin(cdp);
          await installContextLossWatch(cdp);

          // Ensure apartment exists before rapid stress switching
          const envs = await discoverEnvironments(cdp);
          assert(findEnvButton(envs, 'apartment'), 'Missing apartment button for stress test');

          await switchEnvironment(cdp, 'apartment', ctx.timeoutMs);
          await switchEnvironment(cdp, 'myfloor', ctx.timeoutMs);
          await switchEnvironment(cdp, 'apartment', ctx.timeoutMs);

          // Toggle modals & modes
          await cdp.pressKey('KeyM', 'm', 60);
          await cdp.pressKey('KeyH', 'h', 60);
          await sleep(100);
          await cdp.pressKey('Escape', 'Escape', 60);
          await cdp.pressKey('KeyM', 'M', 70, { shift: true });
          await sleep(150);
          await cdp.evalJS(`document.getElementById('btn-close-blueprint')?.click()`);

          await cdp.pressKey('KeyV', 'v', 70);
          await sleep(1800);
          await cdp.pressKey('KeyT', 't', 70);
          await waitForTourState(cdp, true, 3000);
          await cdp.pressKey('KeyT', 't', 70);
          await waitForTourState(cdp, false, 2000);
          await cdp.pressKey('KeyV', 'v', 70);
          await waitForCrosshairOpacity(cdp, true, 4500);

          await cdp.setViewport(1280, 720);
          await sleep(150);
          await cdp.setViewport(1440, 900);
          await sleep(150);

          assert((await getContextLossCount(cdp)) === 0, 'WebGL context lost during stress test');
          const errs = cdp.getSameOriginErrors();
          assert(errs.totalBlocking === 0, `Errors during stress test: ${JSON.stringify(errs)}`);
        } finally {
          await cdp.close();
        }
      }
    },
    {
      id: 'T4-06',
      feature: 'F1,F3,F8,F9',
      title: 'Full Round 2 Submission Preflight (assets, build, narration, git round-2/main, live smoke)',
      run: async () => {
        // 1. Assets
        const apt = ctx.getKsplatSummary(apartmentKsplat);
        assert(apt.fileSize < 100_000_000 && Math.abs(apt.floorPeakY) <= 0.2 && apt.trailingBytes === 0, 'apartment.ksplat preflight failed');
        const myf = ctx.getKsplatSummary(myfloorKsplat);
        assert(myf.fileSize < 100_000_000 && myf.splatCount === 3_052_834, 'myfloor.ksplat preflight failed');

        // 2. Production build
        await ctx.closeSharedSessions();
        execSync('npm --prefix viewer run build', { cwd: ctx.repoRoot, stdio: 'pipe', timeout: 120000 });
        assert(fs.existsSync(path.join(ctx.viewerDir, 'dist', 'apartment.ksplat')), 'dist/apartment.ksplat missing');

        // 3. Narration script
        const doc = inspectNarrationScript(ctx.narrationScriptPath);
        assert(doc.wordCount >= 250 && !doc.hasPlaceholders && !doc.falsePressMForBlueprint, 'Narration script preflight failed');
        assert(/apartment/i.test(doc.raw) && /my\s*floor|myfloor/i.test(doc.raw), 'Narration script missing dual-space coverage');

        // 4. Git branch & clean working tree
        const g = inspectGitBranchState(ctx.repoRoot);
        assert(g.currentBranch === 'round-2', `Expected branch round-2, got ${g.currentBranch}`);
        assert(typeof g.mainHash === 'string' && g.mainHash.startsWith('66ce892'), `main altered: ${g.mainHash}`);
        assert(g.round2Hash === g.originRound2Hash && g.porcelainStatus === '', 'Repo not cleanly committed & pushed to origin/round-2');

        // 5. Live browser smoke on built viewer/dist
        const cdp = await ctx.openFreshSession('/');
        try {
          await waitForInitialReady(cdp, ctx.timeoutMs);
          await enterDigitalTwin(cdp);
          await switchEnvironment(cdp, 'apartment', ctx.timeoutMs);
          const { stats } = await cdp.sampleViewportStats();
          assert(stats.nonBlackRatio > 0.3 && stats.stdLuma > 8, 'Live smoke WebGL render failed');
          assert(cdp.getSameOriginErrors().totalBlocking === 0, 'Live smoke had console/HTTP errors');
        } finally {
          await cdp.close();
        }
      }
    }
  ];
}
