const http = require('http');
const assert = require('assert');
const { spawn, execSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const os = require('os');

const chromePath = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';

function parseArg(name, fallback) {
  const prefix = `--${name}=`;
  const found = process.argv.find(a => a.startsWith(prefix));
  return found ? found.slice(prefix.length) : fallback;
}

const TARGET_URL = parseArg('url', 'http://127.0.0.1:5173/');
const CDP_PORT = Number(parseArg('port', '9348'));
const SHOT_DIR = parseArg('shot-dir', '');

const THETA = (22.5 * Math.PI) / 180;
const COS = Math.cos(THETA);
const SIN = Math.sin(THETA);

function uvToWorld(u, v) {
  return { x: u * COS + v * SIN, z: -u * SIN + v * COS };
}

function worldToUV(x, z) {
  return { u: x * COS - z * SIN, v: x * SIN + z * COS };
}

function sleep(ms) {
  return new Promise(r => setTimeout(r, ms));
}

function rectsOverlap(a, b) {
  return !(a.right <= b.left || a.left >= b.right || a.bottom <= b.top || a.top >= b.bottom);
}

async function fetchJson(url) {
  return new Promise((resolve, reject) => {
    http.get(url, (res) => {
      let raw = '';
      res.on('data', chunk => raw += chunk);
      res.on('end', () => {
        try { resolve(JSON.parse(raw)); }
        catch (e) { reject(e); }
      });
    }).on('error', reject);
  });
}

async function run() {
  const profileDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ns_chrome_prof_'));
  const chrome = spawn(chromePath, [
    '--headless=new',
    `--remote-debugging-port=${CDP_PORT}`,
    '--enable-webgl',
    '--use-gl=angle',
    '--window-size=1280,800',
    `--user-data-dir=${profileDir}`,
    TARGET_URL
  ], { stdio: 'ignore' });

  let ws = null;
  function cleanup() {
    try { if (ws) ws.close(); } catch {}
    try { execSync(`taskkill /F /T /PID ${chrome.pid}`, { stdio: 'ignore' }); } catch { try { chrome.kill(); } catch {} }
    try { fs.rmSync(profileDir, { recursive: true, force: true }); } catch {}
  }

  try {
    let target = null;
    for (let attempt = 0; attempt < 25; attempt++) {
      await sleep(400);
      try {
        const targets = await fetchJson(`http://127.0.0.1:${CDP_PORT}/json`);
        target = targets.find(t => t.type === 'page' && t.url.includes('127.0.0.1') || t.url.includes('localhost'));
        if (target) break;
      } catch {}
    }
    assert(target, 'Could not find Chrome CDP page target');

    ws = new WebSocket(target.webSocketDebuggerUrl);
    let nextId = 1;
    const pending = new Map();
    const consoleErrors = [];
    const runtimeExceptions = [];

    ws.onmessage = (event) => {
      const msg = JSON.parse(event.data);
      if (msg.id && pending.has(msg.id)) {
        pending.get(msg.id)(msg);
        pending.delete(msg.id);
      } else if (msg.method === 'Runtime.exceptionThrown') {
        const det = msg.params?.exceptionDetails;
        const text = det?.exception?.description || det?.text || 'Unknown exception';
        runtimeExceptions.push(text);
      } else if (msg.method === 'Console.messageAdded') {
        const m = msg.params?.message;
        if (m && m.level === 'error') {
          consoleErrors.push(m.text);
        }
      }
    };

    function send(method, params = {}) {
      return new Promise((resolve, reject) => {
        const id = nextId++;
        pending.set(id, (res) => {
          if (res.error) reject(new Error(`${method}: ${res.error.message}`));
          else resolve(res.result);
        });
        ws.send(JSON.stringify({ id, method, params }));
      });
    }

    async function evalJS(expression) {
      const res = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
      if (res.exceptionDetails) {
        throw new Error(`evalJS error: ${res.exceptionDetails.exception?.description || res.exceptionDetails.text}`);
      }
      return res.result?.value;
    }

    async function pressKey(code, key, durationMs = 600) {
      await send('Input.dispatchKeyEvent', { type: 'keyDown', code, key, windowsVirtualKeyCode: code.startsWith('Key') ? code.charCodeAt(3) : 0 });
      await sleep(durationMs);
      await send('Input.dispatchKeyEvent', { type: 'keyUp', code, key, windowsVirtualKeyCode: code.startsWith('Key') ? code.charCodeAt(3) : 0 });
      await sleep(120);
    }

    async function holdKeyUntil(code, key, conditionFn, maxMs = 10000, stepMs = 350) {
      await send('Input.dispatchKeyEvent', { type: 'keyDown', code, key, windowsVirtualKeyCode: code.startsWith('Key') ? code.charCodeAt(3) : 0 });
      const started = Date.now();
      let lastState = await getState();
      try {
        while (Date.now() - started < maxMs) {
          await sleep(stepMs);
          lastState = await getState();
          if (conditionFn(lastState)) break;
        }
      } finally {
        await send('Input.dispatchKeyEvent', { type: 'keyUp', code, key, windowsVirtualKeyCode: code.startsWith('Key') ? code.charCodeAt(3) : 0 });
        await sleep(120);
      }
      return await getState();
    }

    async function saveShot(filename) {
      if (!SHOT_DIR) return;
      fs.mkdirSync(SHOT_DIR, { recursive: true });
      const { data } = await send('Page.captureScreenshot', { format: 'png' });
      fs.writeFileSync(path.join(SHOT_DIR, filename), Buffer.from(data, 'base64'));
    }

    async function setPosAndLook(x, z, lookX, lookZ) {
      await evalJS(`(() => {
        const ns = window.__NAMMASPACE__;
        const y = ns.getEnvEyeHeight();
        ns.camera.position.set(${x}, y, ${z});
        ns.camera.lookAt(${lookX}, y, ${lookZ});
      })()`);
      await sleep(80);
    }

    async function getState() {
      return evalJS(`(() => {
        const ns = window.__NAMMASPACE__;
        const p = ns.camera.position;
        return {
          env: ns.currentEnv,
          x: p.x,
          y: p.y,
          z: p.z,
          colliding: ns.checkPlayerCollision(p.x, p.z, ns.currentEnv, true, 0.28)
        };
      })()`);
    }

    await new Promise(r => ws.onopen = r);
    await send('Page.enable');
    await send('Runtime.enable');
    await send('Console.enable');

    // Wait for myfloor.ksplat stream ready (#btn-enter enabled)
    let ready = false;
    for (let i = 0; i < 60; i++) {
      ready = await evalJS(`(() => {
        const b = document.getElementById('btn-enter');
        return Boolean(b && !b.disabled);
      })()`);
      if (ready) break;
      await sleep(250);
    }
    assert(ready, 'Timed out waiting for #btn-enter to become enabled');

    // Click ENTER DIGITAL TWIN
    await evalJS(`document.getElementById('btn-enter').click()`);
    await sleep(600);

    // CHECK 1: Spawn state
    const spawn = await getState();
    assert.strictEqual(spawn.env, 'myfloor', 'Active env must be myfloor');
    assert(Math.hypot(spawn.x - (-1.0), spawn.z - 4.2) < 0.05, `Unexpected spawn (${spawn.x}, ${spawn.z})`);
    assert(Math.abs(spawn.y - 1.60) < 0.05, `Expected spawn Y=1.60, got ${spawn.y}`);
    assert.strictEqual(spawn.colliding, false, 'Spawn must be collision-free');
    await saveShot('01_spawn.png');
    console.log('✓ Check 1 PASS: Spawn (-1.0, 1.60, 4.2) loaded cleanly and collision-free.');

    // CHECK 2: Open walkways — walk down N-S central aisle from spawn to North Wing
    const aisleTarget = uvToWorld(-1.65, -4.0);
    await evalJS(`(() => {
      const ns = window.__NAMMASPACE__;
      ns.camera.lookAt(${aisleTarget.x}, ns.getEnvEyeHeight(), ${aisleTarget.z});
    })()`);
    await sleep(80);
    const afterAisle = await holdKeyUntil('KeyW', 'w', (s) => worldToUV(s.x, s.z).v < -1.8, 22000, 350);
    const afterAisleUV = worldToUV(afterAisle.x, afterAisle.z);
    assert.strictEqual(afterAisle.colliding, false, 'Aisle walk ended in collision');
    assert(afterAisleUV.v < -1.5, `Expected unimpeded aisle travel north (V < -1.5), got V=${afterAisleUV.v.toFixed(2)}`);
    await saveShot('02_central_aisle.png');

    // Continue into NW Washbasin Alcove
    const basinTarget = uvToWorld(-1.40, -5.6);
    await setPosAndLook(uvToWorld(-1.60, -3.5).x, uvToWorld(-1.60, -3.5).z, basinTarget.x, basinTarget.z);
    const atBasin = await holdKeyUntil('KeyW', 'w', (s) => worldToUV(s.x, s.z).v < -4.8, 6000, 300);
    const atBasinUV = worldToUV(atBasin.x, atBasin.z);
    assert.strictEqual(atBasin.colliding, false);
    assert(atBasinUV.v < -4.5, `Expected entry into NW washbasin alcove (V < -4.5), got V=${atBasinUV.v.toFixed(2)}`);

    // Walk across North Concourse into Kitchen
    const kitchenStart = uvToWorld(-1.20, -4.4);
    const kitchenLook = uvToWorld(1.20, -4.4);
    await setPosAndLook(kitchenStart.x, kitchenStart.z, kitchenLook.x, kitchenLook.z);
    const atKitchen = await holdKeyUntil('KeyW', 'w', (s) => worldToUV(s.x, s.z).u > 0.1, 6000, 300);
    const atKitchenUV = worldToUV(atKitchen.x, atKitchen.z);
    assert.strictEqual(atKitchen.colliding, false);
    assert(atKitchenUV.u > -0.2, `Expected unimpeded passage into Kitchen (U > -0.2), got U=${atKitchenUV.u.toFixed(2)}`);
    await saveShot('03_kitchen_washbasin.png');

    // Walk across SE Alcove
    const seStart = uvToWorld(1.20, 4.55);
    const seLook = uvToWorld(4.00, 4.55);
    await setPosAndLook(seStart.x, seStart.z, seLook.x, seLook.z);
    const atSE = await holdKeyUntil('KeyW', 'w', (s) => worldToUV(s.x, s.z).u > 2.6, 6000, 300);
    const atSEUV = worldToUV(atSE.x, atSE.z);
    assert.strictEqual(atSE.colliding, false);
    assert(atSEUV.u > 2.4, `Expected unimpeded passage in SE alcove (U > 2.4), got U=${atSEUV.u.toFixed(2)}`);
    await saveShot('04_se_alcove.png');
    console.log('✓ Check 2 PASS: Unimpeded passage through central aisle, NW washbasin alcove, kitchen, and SE alcove.');

    // CHECK 3: Wall-sliding & non-clipping against 22.5° walls & furniture
    const slideTests = [
      { name: 'SW Sofa', startUV: [-2.45, 3.50], lookUV: [-4.20, 4.90], axis: 'v', sign: 1 },
      { name: 'West Wooden Bed', startUV: [-1.95, 0.20], lookUV: [-3.40, -1.60], axis: 'v', sign: -1 },
      { name: 'Dining Table/Chairs', startUV: [-1.35, -0.80], lookUV: [0.10, -2.20], axis: 'v', sign: -1 },
      { name: 'Green Armchair', startUV: [-1.30, 0.20], lookUV: [0.10, 1.40], axis: 'v', sign: 1 },
      { name: 'East Metal Bed', startUV: [1.50, 4.35], lookUV: [3.20, 2.80], axis: 'u', sign: 1 },
      { name: 'Kitchen Counters', startUV: [0.90, -3.80], lookUV: [2.30, -5.10], axis: 'v', sign: -1 },
      { name: 'SE East Wall', startUV: [3.85, 4.10], lookUV: [5.40, 5.40], axis: 'v', sign: 1 },
      { name: 'South Wall', startUV: [0.40, 6.00], lookUV: [1.90, 7.40], axis: 'u', sign: 1 },
      { name: 'North Wall', startUV: [-1.50, -6.20], lookUV: [-0.20, -7.60], axis: 'u', sign: 1 }
    ];

    for (const st of slideTests) {
      const sW = uvToWorld(st.startUV[0], st.startUV[1]);
      const lW = uvToWorld(st.lookUV[0], st.lookUV[1]);
      await setPosAndLook(sW.x, sW.z, lW.x, lW.z);
      const endState = await holdKeyUntil('KeyW', 'w', (s) => {
        const uv = worldToUV(s.x, s.z);
        return (uv[st.axis] - st.startUV[st.axis === 'u' ? 0 : 1]) * st.sign > 0.55;
      }, 4000, 250);
      const endUV = worldToUV(endState.x, endState.z);
      assert.strictEqual(endState.colliding, false, `${st.name}: player clipped into obstacle`);
      const disp = (endUV[st.axis] - st.startUV[st.axis === 'u' ? 0 : 1]) * st.sign;
      assert(disp > 0.35, `${st.name}: expected smooth tangential slide (${st.axis} delta=${disp.toFixed(2)}m)`);
    }

    // Pinch-region checks: Dining-Fridge-Pillar and North Wall-Sink corner (no residual penetration, clean backup)
    const pinchChecks = [
      { name: 'Dining-Fridge-Pillar', startUV: [1.15, -3.50], lookUV: [1.15, -1.00], forwardMs: 2200 },
      { name: 'North Wall-Sink Corner', startUV: [-1.45, -6.20], lookUV: [-2.60, -7.20], forwardMs: 1500 }
    ];
    for (const pc of pinchChecks) {
      const sW = uvToWorld(pc.startUV[0], pc.startUV[1]);
      const lW = uvToWorld(pc.lookUV[0], pc.lookUV[1]);
      await setPosAndLook(sW.x, sW.z, lW.x, lW.z);
      await pressKey('KeyW', 'w', pc.forwardMs);
      const wedged = await getState();
      assert.strictEqual(wedged.colliding, false, `${pc.name}: left player in residual collision at (${wedged.x.toFixed(3)}, ${wedged.z.toFixed(3)})`);
      await pressKey('KeyS', 's', 1000);
      const backed = await getState();
      assert.strictEqual(backed.colliding, false, `${pc.name}: backup ended in collision`);
      const backDist = Math.hypot(backed.x - wedged.x, backed.z - wedged.z);
      assert(backDist > 0.25, `${pc.name}: player trapped, backup dist=${backDist.toFixed(3)}m`);
    }

    // Verify Collision: OFF lets player pass furniture while still blocking outer perimeter wall
    await pressKey('KeyC', 'c', 80); // Collision OFF
    const preTable = uvToWorld(-1.35, -1.50);
    const postTable = uvToWorld(0.90, -1.50);
    await setPosAndLook(preTable.x, preTable.z, postTable.x, postTable.z);
    const thruTable = await holdKeyUntil('KeyW', 'w', (s) => worldToUV(s.x, s.z).u > -0.4, 4500, 250);
    const thruUV = worldToUV(thruTable.x, thruTable.z);
    assert(thruUV.u > -0.8, `With Collision OFF, expected passage through dining table, got U=${thruUV.u.toFixed(2)}`);

    // Outer North Wall must still block when Collision: OFF
    const nearNorth = uvToWorld(-1.20, -6.20);
    const beyondNorth = uvToWorld(-1.20, -8.00);
    await setPosAndLook(nearNorth.x, nearNorth.z, beyondNorth.x, beyondNorth.z);
    await pressKey('KeyW', 'w', 1200);
    const atNorthOff = await getState();
    const atNorthUV = worldToUV(atNorthOff.x, atNorthOff.z);
    assert(atNorthUV.v >= -6.70 + 0.25, `Outer North Wall must still enforce perimeter when Collision OFF, V=${atNorthUV.v.toFixed(2)}`);
    await pressKey('KeyC', 'c', 80); // Restore Collision ON
    console.log('✓ Check 3 PASS: All 9 wall/furniture 22.5° OBB collision & smooth tangential slide checks passed.');

    // CHECK 4: Drag-look over 3D pin does NOT trigger #poi-modal
    await evalJS(`(() => {
      const btn = document.getElementById('btn-toggle-pins');
      if (btn && !btn.classList.contains('active')) btn.click();
      const ns = window.__NAMMASPACE__;
      const spawnPos = ns.ENV_CONFIGS.myfloor.cameraPos;
      ns.camera.position.set(spawnPos.x, 1.60, spawnPos.z);
      ns.camera.lookAt(-1.36, 1.20, 0.78); // Look directly at Central Floor Concourse pin
    })()`);
    await sleep(150);

    const yawBeforeDrag = await evalJS(`window.__NAMMASPACE__.camera.rotation.y`);
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: 640, y: 400, button: 'left', clickCount: 1 });
    for (let s = 1; s <= 6; s++) {
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 640 + s * 10, y: 400, button: 'left' });
      await sleep(20);
    }
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: 700, y: 400, button: 'left', clickCount: 1 });
    await sleep(200);

    const yawAfterDrag = await evalJS(`window.__NAMMASPACE__.camera.rotation.y`);
    const modalDisplayAfterDrag = await evalJS(`document.getElementById('poi-modal').style.display`);
    assert(Math.abs(yawAfterDrag - yawBeforeDrag) > 0.05, 'Mouse drag-look must rotate camera');
    assert.strictEqual(modalDisplayAfterDrag, 'none', 'Dragging camera over 3D pin must NOT open #poi-modal');

    async function waitForFlightDone(timeoutMs = 5000) {
      const started = Date.now();
      while (Date.now() - started < timeoutMs) {
        const busy = await evalJS(`Boolean(window.__NAMMASPACE__.isCameraTransitioning)`);
        if (!busy) break;
        await sleep(100);
      }
      await sleep(120);
    }

    // CHECK 5: Fly To North Wing + adjacent-POI selectPoi/Fly To (myfloor_living from spawn, myfloor_kitchen from myfloor_north)
    await pressKey('KeyR', 'r', 120);
    await evalJS(`(() => {
      const card = document.querySelector('.waypoint-card[data-poi="myfloor_living"]');
      if (card) card.click();
    })()`);
    await sleep(200);
    const livingModalDisplay = await evalJS(`document.getElementById('poi-modal').style.display`);
    const livingTargetId = await evalJS(`window.__NAMMASPACE__.activeTargetPoi?.id`);
    assert.strictEqual(livingModalDisplay, 'block', 'selectPoi(myfloor_living) from spawn must keep #poi-modal open');
    assert.strictEqual(livingTargetId, 'myfloor_living', 'selectPoi(myfloor_living) from spawn must preserve activeTargetPoi');
    await evalJS(`document.getElementById('btn-poi-fly').click()`);
    await waitForFlightDone();
    const afterLivingFly = await getState();
    assert.strictEqual(afterLivingFly.colliding, false, 'Fly To myfloor_living landed in collision');
    assert(Math.hypot(afterLivingFly.x - (-0.81), afterLivingFly.z - 3.80) < 0.20, `Fly To myfloor_living did not move to approach point: (${afterLivingFly.x.toFixed(2)}, ${afterLivingFly.z.toFixed(2)})`);

    // Fly To North Wing
    await evalJS(`(() => {
      const card = document.querySelector('.waypoint-card[data-poi="myfloor_north"]');
      if (card) card.click();
    })()`);
    await sleep(150);
    await evalJS(`document.getElementById('btn-poi-fly').click()`);
    await waitForFlightDone();

    const afterFly = await getState();
    assert.strictEqual(afterFly.colliding, false, `Fly To North Wing landed in collision at (${afterFly.x}, ${afterFly.z})`);
    assert(Math.abs(afterFly.y - 1.60) < 0.06, `Fly To North Wing Y must be 1.60, got ${afterFly.y}`);

    // From myfloor_north, selectPoi('myfloor_kitchen') (< 0.8m from approach) must keep #poi-modal open & Fly To working
    await evalJS(`(() => {
      const card = document.querySelector('.waypoint-card[data-poi="myfloor_kitchen"]');
      if (card) card.click();
    })()`);
    await sleep(200);
    const kitchenModalDisplay = await evalJS(`document.getElementById('poi-modal').style.display`);
    const kitchenTargetId = await evalJS(`window.__NAMMASPACE__.activeTargetPoi?.id`);
    assert.strictEqual(kitchenModalDisplay, 'block', 'selectPoi(myfloor_kitchen) from myfloor_north must keep #poi-modal open');
    assert.strictEqual(kitchenTargetId, 'myfloor_kitchen', 'selectPoi(myfloor_kitchen) from myfloor_north must preserve activeTargetPoi');
    await evalJS(`document.getElementById('btn-poi-fly').click()`);
    await waitForFlightDone();
    const afterKitchenFly = await getState();
    assert.strictEqual(afterKitchenFly.colliding, false, 'Fly To myfloor_kitchen landed in collision');
    assert(Math.hypot(afterKitchenFly.x - (-1.45), afterKitchenFly.z - (-4.25)) < 0.20, `Fly To myfloor_kitchen did not move to approach point: (${afterKitchenFly.x.toFixed(2)}, ${afterKitchenFly.z.toFixed(2)})`);

    const afterFlyWalk = await holdKeyUntil('KeyW', 'w', (s) => Math.hypot(s.x - afterKitchenFly.x, s.z - afterKitchenFly.z) > 0.35, 4000, 250);
    const flyWalkDist = Math.hypot(afterFlyWalk.x - afterKitchenFly.x, afterFlyWalk.z - afterKitchenFly.z);
    assert(flyWalkDist > 0.25, `Player must walk freely after Fly To Kitchen (moved ${flyWalkDist.toFixed(2)}m)`);

    // Reset to spawn with R key, verify active Navigate triggers handleDestinationReached when already at myfloor_living
    await pressKey('KeyR', 'r', 120);
    const resetPos = await getState();
    assert(Math.hypot(resetPos.x - (-1.0), resetPos.z - 4.2) < 0.05, 'R key must reset camera to spawn');
    await evalJS(`(() => {
      const card = document.querySelector('.waypoint-card[data-poi="myfloor_living"]');
      if (card) card.click();
      document.getElementById('btn-poi-navigate').click();
    })()`);
    await sleep(250);
    const toastDisplayAfterNav = await evalJS(`document.getElementById('nav-toast').style.display`);
    const targetAfterNav = await evalJS(`window.__NAMMASPACE__.activeTargetPoi`);
    assert.strictEqual(toastDisplayAfterNav, 'block', 'Active Navigate on nearby POI must trigger handleDestinationReached()');
    assert.strictEqual(targetAfterNav, null, 'handleDestinationReached() must clear activeTargetPoi');

    // CHECK 6: GPS Turn Banner non-overlap at 1280x800, 1150x760, 768x900, and 390x844 with active AR Floor Ribbon
    await evalJS(`(() => {
      const card = document.querySelector('.waypoint-card[data-poi="myfloor_north"]');
      if (card) card.click();
      document.getElementById('btn-poi-navigate').click();
    })()`);
    await sleep(600);

    const navPtsCount = await evalJS(`window.__NAMMASPACE__.currentNavSmoothPoints.length`);
    assert(navPtsCount >= 10, `Expected smooth AR floor ribbon path points (>= 10), got ${navPtsCount}`);

    for (const vp of [
      { width: 1280, height: 800 },
      { width: 1150, height: 760 },
      { width: 768, height: 900 },
      { width: 390, height: 844 }
    ]) {
      await send('Emulation.setDeviceMetricsOverride', {
        width: vp.width, height: vp.height, deviceScaleFactor: 1, mobile: vp.width <= 768
      });
      await sleep(300);
      const rects = await evalJS(`(() => {
        const toObj = (r) => ({ top: r.top, left: r.left, right: r.right, bottom: r.bottom, width: r.width, height: r.height });
        const bannerEl = document.getElementById('gps-turn-banner');
        const b = toObj(bannerEl.getBoundingClientRect());
        const e = toObj(document.getElementById('btn-minimap-expand').getBoundingClientRect());
        const bp = toObj(document.getElementById('btn-open-blueprint').getBoundingClientRect());
        const visible = bannerEl.style.display !== 'none' && b.height > 0;
        return { visible, b, e, bp };
      })()`);
      assert.strictEqual(rects.visible, true, `GPS banner should be visible during active route at ${vp.width}x${vp.height}`);
      assert.strictEqual(rectsOverlap(rects.b, rects.e), false, `GPS banner (${JSON.stringify(rects.b)}) overlaps expand btn (${JSON.stringify(rects.e)}) at ${vp.width}x${vp.height}`);
      assert.strictEqual(rectsOverlap(rects.b, rects.bp), false, `GPS banner (${JSON.stringify(rects.b)}) overlaps blueprint btn (${JSON.stringify(rects.bp)}) at ${vp.width}x${vp.height}`);
      if (vp.width === 1150) {
        await saveShot('05_active_route_1150x760.png');
      }
      if (vp.width === 390) {
        await saveShot('07_narrow_390x844.png');
      }
    }
    await send('Emulation.setDeviceMetricsOverride', {
      width: 1280, height: 800, deviceScaleFactor: 1, mobile: false
    });
    await sleep(200);

    // Open Architectural Blueprint Modal & capture screenshot
    await evalJS(`document.getElementById('btn-open-blueprint').click()`);
    await sleep(300);
    await saveShot('06_blueprint_modal.png');
    await evalJS(`document.getElementById('btn-close-blueprint').click()`);
    await sleep(150);

    assert.strictEqual(runtimeExceptions.length, 0, `Runtime exceptions detected: ${runtimeExceptions.join(' | ')}`);
    assert.strictEqual(consoleErrors.length, 0, `Console errors detected: ${consoleErrors.join(' | ')}`);

    console.log('✓ Check 4-6 PASS: Drag-look guard, Fly To North Wing, GPS banner non-overlap, Blueprint, R reset, and 0 errors verified!');
    console.log('\n=== ALL MYFLOOR AUTOMATED BROWSER WALKTHROUGH CHECKS PASSED ===');
  } finally {
    cleanup();
  }
}

run().catch((err) => {
  console.error('WALKTHROUGH FAILED:', err);
  process.exit(1);
});
