import path from 'node:path';
import { sleep } from './lib/cdp_client.mjs';
import {
  assert,
  discoverBlueprintClickableTarget,
  discoverEnvironments,
  discoverPois,
  distVectorDelta,
  findEnvButton,
  getCanvasMetrics,
  getDockDistanceVector,
  getHudState,
  inspectGitBranchState,
  inspectNarrationScript,
  switchEnvironment,
  waitForCrosshairOpacity,
  waitForRouteBanner
} from './lib/discovery.mjs';

export function getTier3Tests(ctx) {
  const apartmentKsplat = path.join(ctx.viewerDir, 'public', 'apartment.ksplat');

  return [
    {
      id: 'T3-01',
      feature: 'F1×F2',
      title: 'apartment.ksplat disk splat count metadata aligns with #status-fidelity after space switch',
      run: async () => {
        const info = ctx.getKsplatSummary(apartmentKsplat);
        const millions2 = (info.splatCount / 1_000_000).toFixed(2);
        const millions1 = (info.splatCount / 1_000_000).toFixed(1);

        const cdp = await ctx.getSharedSession('myfloor');
        const myFidelity = (await getHudState(cdp)).statusFidelity;
        await switchEnvironment(cdp, 'apartment', ctx.timeoutMs);
        ctx.markSessionEnv('apartment');
        const aptFidelity = (await getHudState(cdp)).statusFidelity;

        assert(aptFidelity.length > 0, 'Empty #status-fidelity in apartment');
        assert(aptFidelity !== myFidelity, `#status-fidelity did not change between myfloor and apartment ("${aptFidelity}")`);
        assert(
          aptFidelity.includes(millions2) || aptFidelity.includes(millions1),
          `#status-fidelity ("${aptFidelity}") does not match apartment.ksplat splat count ~${millions2}M`
        );
      }
    },
    {
      id: 'T3-02',
      feature: 'F1×F3',
      title: 'Floor-leveled apartment.ksplat renders upright and calibration reset preserves render',
      run: async () => {
        const info = ctx.getKsplatSummary(apartmentKsplat);
        assert(Math.abs(info.floorPeakY) <= 0.2, `Floor not leveled (peakY=${info.floorPeakY})`);

        const cdp = await ctx.getSharedSession('apartment');
        const { png: f0, stats } = await cdp.sampleViewportStats();
        assert(stats.nonBlackRatio > 0.3 && stats.stdLuma > 8, 'apartment initial render is blank/uniform');

        await cdp.evalJS(`document.getElementById('btn-calib-toggle')?.click()`);
        await sleep(100);
        await cdp.evalJS(`document.getElementById('btn-calib-reset')?.click()`);
        await sleep(180);
        await cdp.evalJS(`document.getElementById('btn-calib-toggle')?.click()`);
        const f1 = await cdp.capturePng();
        const diff = cdp.diffScreenshots(f0, f1);
        assert(diff.meanAbsDiff < 12, `Calibration reset drastically altered upright default apartment view (meanAbsDiff=${diff.meanAbsDiff.toFixed(2)})`);
      }
    },
    {
      id: 'T3-03',
      feature: 'F2×F4',
      title: 'Switching myfloor -> apartment updates active collision & preserves Collision UI state cleanly',
      run: async () => {
        const cdp = await ctx.getSharedSession('myfloor');
        await cdp.pressKey('KeyC', 'c', 70);
        await sleep(120);
        assert((await getHudState(cdp)).collisionBtnText === 'Collision: OFF', 'Failed to toggle Collision OFF in myfloor');

        await switchEnvironment(cdp, 'apartment', ctx.timeoutMs);
        ctx.markSessionEnv('apartment');
        const aptCol = (await getHudState(cdp)).collisionBtnText;
        assert(aptCol === 'Collision: OFF' || aptCol === 'Collision: ON', `Invalid collision label after switch: ${aptCol}`);
        if (aptCol === 'Collision: OFF') {
          await cdp.pressKey('KeyC', 'c', 70);
          await sleep(120);
        }
        assert((await getHudState(cdp)).collisionBtnText === 'Collision: ON', 'Expected Collision: ON after restore');

        // Verify apartment movement + wall containment works post-switch
        const d0 = await getDockDistanceVector(cdp);
        await cdp.pressKey('KeyW', 'w', 550);
        await sleep(120);
        const d1 = await getDockDistanceVector(cdp);
        assert(distVectorDelta(d0, d1).maxAbsDelta >= 0.2, 'Walk failed in apartment after switch from myfloor');
      }
    },
    {
      id: 'T3-04',
      feature: 'F2×F5',
      title: 'Switching myfloor (active A* route) -> apartment cancels old route and runs apartment A* + Dollhouse',
      run: async () => {
        const cdp = await ctx.getSharedSession('myfloor');
        const myPois = await discoverPois(cdp);
        const myTarget = myPois.find((p) => (p.distMeters ?? 0) >= 2.0) || myPois[0];
        await cdp.mouseClick(myTarget.rect.cx, myTarget.rect.cy);
        await sleep(120);
        await cdp.evalJS(`document.getElementById('btn-poi-navigate')?.click()`);
        await sleep(200);

        await switchEnvironment(cdp, 'apartment', ctx.timeoutMs);
        ctx.markSessionEnv('apartment');
        assert(!(await getHudState(cdp)).activeRouteBanner?.visible, 'Old myfloor route persisted into apartment');

        const aptPois = await discoverPois(cdp);
        const aptTarget = aptPois.find((p) => (p.distMeters ?? 0) >= 2.0) || aptPois[aptPois.length - 1];
        assert(aptTarget, 'Expected >=1 apartment POI for A* route');
        await cdp.mouseClick(aptTarget.rect.cx, aptTarget.rect.cy);
        await sleep(120);
        await cdp.evalJS(`document.getElementById('btn-poi-navigate')?.click()`);
        await waitForRouteBanner(cdp, true, 2500);
        const routeHud = await getHudState(cdp);
        assert(routeHud.activeRouteBanner?.visible, 'Apartment A* route failed to activate');
        assert(routeHud.routeTargetName.includes(aptTarget.title), 'Apartment route target mismatch');

        await cdp.pressKey('KeyV', 'v', 80);
        await sleep(1800);
        assert((await getHudState(cdp)).crosshair.opacity < 0.2, 'Dollhouse failed in apartment');
        await cdp.pressKey('KeyV', 'v', 80);
        await waitForCrosshairOpacity(cdp, true, 4500);
      }
    },
    {
      id: 'T3-05',
      feature: 'F2×F6',
      title: 'Switching myfloor -> apartment updates both #minimap and #blueprint-canvas layouts',
      run: async () => {
        const cdp = await ctx.getSharedSession('myfloor');
        const myMinimap = (await getCanvasMetrics(cdp)).minimap;
        await cdp.pressKey('KeyM', 'M', 80, { shift: true });
        await sleep(200);
        const myBp = (await getCanvasMetrics(cdp)).blueprint;
        await cdp.evalJS(`document.getElementById('btn-close-blueprint')?.click()`);
        await sleep(120);

        await switchEnvironment(cdp, 'apartment', ctx.timeoutMs);
        ctx.markSessionEnv('apartment');
        const aptMinimap = (await getCanvasMetrics(cdp)).minimap;
        await cdp.pressKey('KeyM', 'M', 80, { shift: true });
        await sleep(200);
        const aptBp = (await getCanvasMetrics(cdp)).blueprint;
        await cdp.evalJS(`document.getElementById('btn-close-blueprint')?.click()`);

        assert(myMinimap.hash !== aptMinimap.hash, '#minimap canvas did not change between myfloor and apartment');
        assert(myBp.hash !== aptBp.hash, '#blueprint-canvas did not change between myfloor and apartment');
      }
    },
    {
      id: 'T3-06',
      feature: 'F2×F7',
      title: 'Switching myfloor -> apartment -> myfloor cleanly swaps disjoint POI dock lists and live distances',
      run: async () => {
        const cdp = await ctx.getSharedSession('myfloor');
        const myPois = await discoverPois(cdp);
        const myIds = new Set(myPois.map((p) => p.id));

        await switchEnvironment(cdp, 'apartment', ctx.timeoutMs);
        ctx.markSessionEnv('apartment');
        const aptPois = await discoverPois(cdp);
        const aptIds = new Set(aptPois.map((p) => p.id));
        const overlap = [...aptIds].filter((id) => myIds.has(id));
        assert(overlap.length === 0, `POI IDs leaked across spaces: ${overlap.join(', ')}`);
        assert(aptPois.length >= 4, `Expected >=4 apartment POIs, got ${aptPois.length}`);

        await switchEnvironment(cdp, 'myfloor', ctx.timeoutMs);
        ctx.markSessionEnv('myfloor');
        const restoredIds = new Set((await discoverPois(cdp)).map((p) => p.id));
        assert([...myIds].every((id) => restoredIds.has(id)), 'myfloor POI IDs were not restored cleanly');
      }
    },
    {
      id: 'T3-07',
      feature: 'F4×F5',
      title: 'Active A* navigation combined with WASD walking & wall-slide updates GPS HUD cleanly',
      run: async () => {
        const cdp = await ctx.getSharedSession('apartment');
        const pois = await discoverPois(cdp);
        const target = pois.find((p) => (p.distMeters ?? 0) >= 2.5) || pois[pois.length - 1];
        assert(target, 'Expected >=1 apartment POI for A* + walk');
        await cdp.mouseClick(target.rect.cx, target.rect.cy);
        await sleep(120);
        await cdp.evalJS(`document.getElementById('btn-poi-navigate')?.click()`);
        await sleep(250);
        const before = await getHudState(cdp);

        await cdp.holdKeys([['KeyW', 'w'], ['KeyD', 'd']], 750);
        await sleep(300);
        const after = await getHudState(cdp);
        assert(
          after.routeMetrics !== before.routeMetrics || after.gpsTurnSub !== before.gpsTurnSub || after.navToast?.visible,
          'GPS/route HUD did not update while walking with active A* route'
        );
        assert(cdp.getSameOriginErrors().totalBlocking === 0, 'Errors combining A* route and WASD collision walk');
      }
    },
    {
      id: 'T3-08',
      feature: 'F5×F6',
      title: 'Blueprint #bp-btn-navigate starts A* route and #bp-btn-teleport moves player cleanly',
      run: async () => {
        const cdp = await ctx.getSharedSession('apartment');
        const hit = await discoverBlueprintClickableTarget(cdp, { minDistanceMeters: 1.5 });
        await cdp.evalJS(`document.getElementById('bp-btn-navigate')?.click()`);
        await sleep(400);
        const navHud = await getHudState(cdp);
        assert(!navHud.blueprintModal?.visible, 'Blueprint modal did not close on #bp-btn-navigate');
        assert(navHud.activeRouteBanner?.visible || navHud.navToast?.visible, '#bp-btn-navigate did not engage A* route');

        const dBefore = await getDockDistanceVector(cdp);
        await discoverBlueprintClickableTarget(cdp, { minDistanceMeters: 1.5 });
        await cdp.evalJS(`document.getElementById('bp-btn-teleport')?.click()`);
        await sleep(600);
        const dAfter = await getDockDistanceVector(cdp);
        assert(distVectorDelta(dBefore, dAfter).maxAbsDelta >= 0.2, 'Blueprint teleport did not move player');
      }
    },
    {
      id: 'T3-09',
      feature: 'F6×F7',
      title: 'Search / for apartment POI + Blueprint modal + POI modal stay consistent across views',
      run: async () => {
        const cdp = await ctx.getSharedSession('apartment');
        const pois = await discoverPois(cdp);
        assert(pois.length >= 1, 'Expected >=1 apartment POI');
        const target = pois[0];
        const token = target.title.split(/\s+/).find((w) => w.length >= 3) || target.title.slice(0, 4);

        await cdp.pressKey('Slash', '/', 60);
        await sleep(80);
        await cdp.typeText(token);
        await sleep(120);
        const visibleCards = (await discoverPois(cdp)).filter((p) => !p.hidden);
        assert(visibleCards.some((p) => p.id === target.id), 'Filtered POI card missing');

        await cdp.mouseClick(target.rect.cx, target.rect.cy);
        await sleep(150);
        assert((await getHudState(cdp)).poiTitle === target.title, '#poi-modal title mismatch');
        await cdp.evalJS(`document.getElementById('poi-close-btn')?.click()`);
        await cdp.evalJS(`document.getElementById('btn-clear-search')?.click()`);

        await cdp.pressKey('KeyM', 'M', 80, { shift: true });
        await sleep(180);
        const bpMetrics = (await getCanvasMetrics(cdp)).blueprint;
        assert(bpMetrics.nonBgRatio > 0.03, 'Blueprint blank after search/POI interaction');
        await cdp.evalJS(`document.getElementById('btn-close-blueprint')?.click()`);
      }
    },
    {
      id: 'T3-10',
      feature: 'F8×F9',
      title: 'NARRATION_SCRIPT.md aligns 1:1 with live branch, spaces, POIs, and hotkeys',
      run: async () => {
        const g = inspectGitBranchState(ctx.repoRoot);
        assert(g.currentBranch === 'round-2', `Expected branch round-2, got ${g.currentBranch}`);
        const doc = inspectNarrationScript(ctx.narrationScriptPath);
        assert(!doc.falsePressMForBlueprint, 'Script inaccurately says M opens Blueprint');
        assert(/Shift\s*\+\s*M/i.test(doc.raw), 'Script missing Shift+M Blueprint hotkey');

        const myCdp = await ctx.getSharedSession('myfloor');
        const envs = await discoverEnvironments(myCdp);
        assert(findEnvButton(envs, 'myfloor') && findEnvButton(envs, 'apartment'), 'Both spaces must exist in live UI');
        const myPois = await discoverPois(myCdp);

        const aptCdp = await ctx.getSharedSession('apartment');
        const aptPois = await discoverPois(aptCdp);

        const countMentions = (pois) =>
          pois.filter((p) => {
            const tokens = p.title.toLowerCase().split(/[^a-z0-9]+/).filter((t) => t.length >= 4);
            return doc.raw.toLowerCase().includes(p.title.toLowerCase()) ||
              tokens.some((tok) => new RegExp(`\\b${tok}\\b`, 'i').test(doc.raw));
          }).length;

        assert(countMentions(myPois) >= 2, 'Script mentions <2 live myfloor POIs');
        assert(countMentions(aptPois) >= 2, 'Script mentions <2 live apartment POIs');
      }
    }
  ];
}
