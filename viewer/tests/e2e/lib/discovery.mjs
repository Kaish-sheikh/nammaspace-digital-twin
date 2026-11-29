import { execSync } from 'node:child_process';
import fs from 'node:fs';
import { sleep } from './cdp_client.mjs';

const HEADER_SIZE_BYTES = 4096;
const SECTION_HEADER_SIZE_BYTES = 1024;
const BYTES_PER_SPLAT_TABLE = {
  0: [44, 24, 24],
  1: [80, 42, 33],
  2: [140, 72, 48]
};

export function assert(cond, msg) {
  if (!cond) {
    throw new Error(msg || 'Assertion failed');
  }
}

export async function waitForInitialReady(cdp, timeoutMs = 45000) {
  await cdp.waitFor(
    `(() => {
      const btn = document.getElementById('btn-enter');
      const pct = document.getElementById('hero-stream-pct');
      const status = document.getElementById('hero-stream-status');
      if (!btn || btn.disabled) return false;
      const pctText = (pct?.textContent || '').trim();
      const ready = status?.classList.contains('ready') || pctText === '100%';
      return ready;
    })()`,
    { timeoutMs, intervalMs: 150, label: '#btn-enter enabled & 100% streamed' }
  );

  return cdp.evalJS(`(() => {
    const fidelityText = (document.getElementById('status-fidelity')?.textContent || '').trim();
    const streamPct = (document.getElementById('hero-stream-pct')?.textContent || '').trim();
    const enterText = (document.getElementById('btn-enter-text')?.textContent || '').trim();
    return { fidelityText, streamPct, enterText };
  })()`);
}

export async function enterDigitalTwin(cdp, timeoutMs = 15000) {
  const rect = await cdp.evalJS(`(() => {
    const btn = document.getElementById('btn-enter');
    if (!btn) return null;
    const r = btn.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2, disabled: btn.disabled };
  })()`);
  assert(rect, 'Missing #btn-enter button');
  assert(!rect.disabled, '#btn-enter is still disabled when trying to enter');

  await cdp.mouseClick(rect.x, rect.y);
  await cdp.waitFor(
    `(() => {
      const b = document.getElementById('blocker');
      return b && getComputedStyle(b).display === 'none';
    })()`,
    { timeoutMs, intervalMs: 100, label: '#blocker hidden after enter' }
  );
  await sleep(250);
}

export async function discoverEnvironments(cdp) {
  return cdp.evalJS(`(() => {
    const btns = Array.from(document.querySelectorAll('.env-switcher .env-btn'));
    return btns.map((el) => {
      const r = el.getBoundingClientRect();
      const id = el.id || '';
      const rawDataEnv = el.dataset.env || '';
      const derivedKey = rawDataEnv || id.replace(/^btn-env-/, '').toLowerCase();
      return {
        id,
        envKey: derivedKey,
        dataEnv: rawDataEnv,
        label: (el.textContent || '').trim(),
        active: el.classList.contains('active'),
        disabled: Boolean(el.disabled),
        visible: r.width > 0 && r.height > 0 && getComputedStyle(el).display !== 'none',
        rect: { x: r.left, y: r.top, width: r.width, height: r.height, cx: r.left + r.width / 2, cy: r.top + r.height / 2 }
      };
    });
  })()`);
}

export function findEnvButton(envs, targetKey) {
  const needle = targetKey.toLowerCase();
  return (
    envs.find((e) => e.envKey.toLowerCase() === needle) ||
    envs.find((e) => e.id.toLowerCase().includes(needle)) ||
    envs.find((e) => e.label.toLowerCase().includes(needle)) ||
    null
  );
}

export async function switchEnvironment(cdp, targetKey, timeoutMs = 45000) {
  const envs = await discoverEnvironments(cdp);
  const btn = findEnvButton(envs, targetKey);
  assert(
    btn,
    `Space switcher button for '${targetKey}' not found in .env-switcher. Discovered buttons: ${JSON.stringify(
      envs.map((e) => ({ id: e.id, envKey: e.envKey, label: e.label }))
    )}`
  );

  await cdp.mouseClick(btn.rect.cx, btn.rect.cy);

  if (!btn.active) {
    // Wait briefly for #scene-loader to become visible (or skip if it resolved super fast)
    const startWait = Date.now();
    while (Date.now() - startWait < 2000) {
      const state = await cdp.evalJS(`(() => {
        const loader = document.getElementById('scene-loader');
        const btns = Array.from(document.querySelectorAll('.env-switcher .env-btn'));
        const targetBtn = btns.find(b => b.id === ${JSON.stringify(btn.id)} || (b.dataset.env || '').toLowerCase() === ${JSON.stringify(targetKey.toLowerCase())});
        return {
          loaderDisplay: loader ? getComputedStyle(loader).display : 'none',
          targetActive: Boolean(targetBtn?.classList.contains('active'))
        };
      })()`);
      if (state.loaderDisplay !== 'none' || state.targetActive) break;
      await sleep(60);
    }

    try {
      await cdp.waitFor(
        `(() => {
          const loader = document.getElementById('scene-loader');
          const loaderDone = !loader || getComputedStyle(loader).display === 'none';
          const btns = Array.from(document.querySelectorAll('.env-switcher .env-btn'));
          const targetBtn = btns.find(b => b.id === ${JSON.stringify(btn.id)} || (b.dataset.env || '').toLowerCase() === ${JSON.stringify(targetKey.toLowerCase())});
          return loaderDone && Boolean(targetBtn?.classList.contains('active'));
        })()`,
        { timeoutMs, intervalMs: 150, label: `environment switch to '${targetKey}'` }
      );
    } catch (err) {
      let diag = '';
      try {
        const snap = await cdp.evalJS(`(() => {
          const loader = document.getElementById('scene-loader');
          const hitEl = document.elementFromPoint(${btn.rect.cx}, ${btn.rect.cy});
          return {
            loaderDisplay: loader ? getComputedStyle(loader).display : null,
            loaderStatus: document.getElementById('loader-status-text')?.textContent || null,
            loaderPct: document.getElementById('loader-percentage')?.textContent || null,
            hitAtBtnCenter: hitEl ? (hitEl.id || hitEl.tagName + '.' + hitEl.className) : null,
            envs: Array.from(document.querySelectorAll('.env-switcher .env-btn')).map(b => ({ id: b.id, active: b.classList.contains('active') })),
            fidelity: document.getElementById('status-fidelity')?.textContent || null
          };
        })()`);
        diag = ` | diag=${JSON.stringify(snap)} | errs=${JSON.stringify(cdp.getSameOriginErrors())}`;
      } catch {}
      throw new Error(`${err.message}${diag}`);
    }
  }

  await sleep(300);
  return {
    switchedTo: btn,
    environments: await discoverEnvironments(cdp),
    hud: await getHudState(cdp),
    pois: await discoverPois(cdp)
  };
}

export async function discoverPois(cdp) {
  return cdp.evalJS(`(() => {
    const cards = Array.from(document.querySelectorAll('#waypoint-dock .waypoint-card[data-poi]'));
    return cards.map((card) => {
      const r = card.getBoundingClientRect();
      const distSpan = card.querySelector('.wp-dist');
      const distText = (distSpan?.textContent || '').trim();
      const parsed = parseFloat(distText);
      return {
        id: card.dataset.poi,
        title: (card.querySelector('.wp-title')?.textContent || '').trim(),
        tag: (card.querySelector('.wp-tag')?.textContent || '').trim(),
        distText,
        distMeters: Number.isFinite(parsed) ? parsed : null,
        hidden: card.classList.contains('search-hidden') || getComputedStyle(card).display === 'none',
        rect: { x: r.left, y: r.top, width: r.width, height: r.height, cx: r.left + r.width / 2, cy: r.top + r.height / 2 }
      };
    });
  })()`);
}

export async function getDockDistanceVector(cdp) {
  return cdp.evalJS(`(() => {
    const out = {};
    for (const el of document.querySelectorAll('#waypoint-dock .wp-dist[data-dist]')) {
      const id = el.dataset.dist;
      const val = parseFloat((el.textContent || '').trim());
      out[id] = Number.isFinite(val) ? val : NaN;
    }
    return out;
  })()`);
}

export function distVectorDelta(vecA, vecB) {
  const keys = Object.keys(vecA).filter((k) => Number.isFinite(vecA[k]) && Number.isFinite(vecB[k]));
  let maxAbsDelta = 0;
  let sqSum = 0;
  let changedCount = 0;
  for (const k of keys) {
    const d = Math.abs(vecA[k] - vecB[k]);
    if (d > maxAbsDelta) maxAbsDelta = d;
    if (d >= 0.05) changedCount++;
    sqSum += d * d;
  }
  return {
    commonKeys: keys.length,
    maxAbsDelta,
    l2Delta: Math.sqrt(sqSum),
    changedCount
  };
}

export async function getHudState(cdp) {
  return cdp.evalJS(`(() => {
    const box = (sel) => {
      const el = document.querySelector(sel);
      if (!el) return null;
      const cs = getComputedStyle(el);
      const r = el.getBoundingClientRect();
      return {
        display: cs.display,
        visibility: cs.visibility,
        opacity: parseFloat(cs.opacity),
        visible: cs.display !== 'none' && cs.visibility !== 'hidden' && parseFloat(cs.opacity) > 0 && r.width > 0 && r.height > 0,
        text: (el.textContent || '').trim(),
        classes: Array.from(el.classList),
        rect: { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height, cx: r.left + r.width / 2, cy: r.top + r.height / 2 }
      };
    };
    return {
      innerWidth: window.innerWidth,
      innerHeight: window.innerHeight,
      scrollWidth: document.documentElement.scrollWidth,
      scrollHeight: document.documentElement.scrollHeight,
      commandHeader: box('#command-header'),
      waypointDock: box('#waypoint-dock'),
      hudRightStack: box('#hud-right-stack'),
      bottomHud: box('#bottom-hud'),
      blocker: box('#blocker'),
      btnEnter: box('#btn-enter'),
      btnEnterText: (document.getElementById('btn-enter-text')?.textContent || '').trim(),
      sceneLoader: box('#scene-loader'),
      statusFidelity: (document.getElementById('status-fidelity')?.textContent || '').trim(),
      collisionBtnText: (document.getElementById('collision-btn-text')?.textContent || '').trim(),
      cinematicBanner: box('#cinematic-banner'),
      btnTour: box('#btn-tour'),
      btnStopTour: box('#btn-stop-tour'),
      btnTogglePins: box('#btn-toggle-pins'),
      mapsSearchInput: (() => {
        const el = document.getElementById('maps-search-input');
        return el ? { value: el.value, focused: document.activeElement === el } : null;
      })(),
      btnClearSearch: box('#btn-clear-search'),
      poiModal: box('#poi-modal'),
      poiTitle: (document.getElementById('poi-title')?.textContent || '').trim(),
      poiBadge: (document.getElementById('poi-badge')?.textContent || '').trim(),
      poiDesc: (document.getElementById('poi-desc')?.textContent || '').trim(),
      poiDist: (document.getElementById('poi-dist')?.textContent || '').trim(),
      poiWalkTime: (document.getElementById('poi-walk-time')?.textContent || '').trim(),
      activeRouteBanner: box('#active-route-banner'),
      routeTargetName: (document.getElementById('route-target-name')?.textContent || '').trim(),
      routeMetrics: (document.getElementById('route-metrics')?.textContent || '').trim(),
      gpsTurnBanner: box('#gps-turn-banner'),
      gpsTurnText: (document.getElementById('gps-turn-text')?.textContent || '').trim(),
      gpsTurnSub: (document.getElementById('gps-turn-sub')?.textContent || '').trim(),
      minimapContainer: box('#minimap-container'),
      minimapCanvas: box('#minimap'),
      blueprintModal: box('#blueprint-modal'),
      blueprintCanvas: box('#blueprint-canvas'),
      bpActionPopover: box('#bp-action-popover'),
      bpPopoverTitle: (document.getElementById('bp-popover-title')?.textContent || '').trim(),
      bpPopoverBadge: (document.getElementById('bp-popover-badge')?.textContent || '').trim(),
      bpPopoverDesc: (document.getElementById('bp-popover-desc')?.textContent || '').trim(),
      bpPopoverDist: (document.getElementById('bp-popover-dist')?.textContent || '').trim(),
      helpModal: box('#help-modal'),
      navToast: box('#nav-toast'),
      crosshair: box('#crosshair'),
      calibDrawer: box('#calib-drawer')
    };
  })()`);
}

export async function getCanvasMetrics(cdp) {
  return cdp.evalJS(`(() => {
    const hash2d = (canvas) => {
      if (!canvas) return null;
      const ctx = canvas.getContext('2d');
      if (!ctx) return null;
      const w = canvas.width;
      const h = canvas.height;
      if (!w || !h) return { width: w, height: h, nonBgRatio: 0, hash: 0 };
      const img = ctx.getImageData(0, 0, w, h).data;
      let nonBg = 0;
      let hash = 2166136261;
      const total = w * h;
      const step = Math.max(1, Math.floor(total / 8000));
      let sampled = 0;
      for (let i = 0; i < total; i += step) {
        const idx = i * 4;
        const r = img[idx], g = img[idx + 1], b = img[idx + 2], a = img[idx + 3];
        sampled++;
        if (a > 10 && (r > 25 || g > 25 || b > 25)) nonBg++;
        hash ^= (r * 73856093) ^ (g * 19349663) ^ (b * 83492791);
        hash = Math.imul(hash, 16777619) >>> 0;
      }
      return { width: w, height: h, nonBgRatio: sampled ? nonBg / sampled : 0, hash };
    };

    const webglCanvas = Array.from(document.querySelectorAll('canvas')).find(
      (c) => c.id !== 'minimap' && c.id !== 'blueprint-canvas'
    );
    const wr = webglCanvas ? webglCanvas.getBoundingClientRect() : null;
    return {
      webgl: webglCanvas ? {
        width: webglCanvas.width,
        height: webglCanvas.height,
        rectWidth: wr.width,
        rectHeight: wr.height
      } : null,
      minimap: hash2d(document.getElementById('minimap')),
      blueprint: hash2d(document.getElementById('blueprint-canvas'))
    };
  })()`);
}

export async function installContextLossWatch(cdp) {
  await cdp.evalJS(`(() => {
    if (window.__e2eContextLossInstalled) return true;
    window.__e2eContextLossInstalled = true;
    window.__e2eContextLossCount = 0;
    const c = Array.from(document.querySelectorAll('canvas')).find(
      (el) => el.id !== 'minimap' && el.id !== 'blueprint-canvas'
    );
    if (c) {
      c.addEventListener('webglcontextlost', () => {
        window.__e2eContextLossCount++;
      });
    }
    return Boolean(c);
  })()`);
}

export async function getContextLossCount(cdp) {
  return cdp.evalJS(`Number(window.__e2eContextLossCount || 0)`);
}

export async function waitForTourState(cdp, active, timeoutMs = 3000) {
  await cdp.waitFor(
    active
      ? `(() => {
          const b = document.getElementById('cinematic-banner');
          if (!b) return false;
          const cs = getComputedStyle(b);
          return cs.display === 'flex' && parseFloat(cs.opacity) >= 0.7;
        })()`
      : `(() => {
          const b = document.getElementById('cinematic-banner');
          return !b || getComputedStyle(b).display === 'none';
        })()`,
    { timeoutMs, intervalMs: 80, label: active ? '#cinematic-banner visible' : '#cinematic-banner hidden' }
  );
}

export async function waitForCrosshairOpacity(cdp, expectVisible, timeoutMs = 4500) {
  await cdp.waitFor(
    expectVisible
      ? `parseFloat(getComputedStyle(document.getElementById('crosshair')).opacity) >= 0.8`
      : `parseFloat(getComputedStyle(document.getElementById('crosshair')).opacity) < 0.2`,
    { timeoutMs, intervalMs: 100, label: expectVisible ? 'Walk mode crosshair visible' : 'Dollhouse crosshair hidden' }
  );
}

export async function waitForRouteBanner(cdp, active = true, timeoutMs = 2500) {
  await cdp.waitFor(
    active
      ? `(() => {
          const b = document.getElementById('active-route-banner');
          if (!b) return false;
          const cs = getComputedStyle(b);
          return cs.display !== 'none' && parseFloat(cs.opacity) >= 0.7;
        })()`
      : `(() => {
          const b = document.getElementById('active-route-banner');
          return !b || getComputedStyle(b).display === 'none';
        })()`,
    { timeoutMs, intervalMs: 80, label: active ? '#active-route-banner visible' : '#active-route-banner hidden' }
  );
}

export async function resetSessionToCleanWalk(cdp, { ensureCollisionOn = true } = {}) {
  // Blur any focused input first
  await cdp.evalJS(`(() => {
    if (document.activeElement && typeof document.activeElement.blur === 'function') {
      document.activeElement.blur();
    }
  })()`);

  const hud = await getHudState(cdp);

  if (hud.blueprintModal?.visible) {
    await cdp.evalJS(`document.getElementById('btn-close-blueprint')?.click()`);
    await sleep(120);
  }
  if (hud.helpModal?.visible) {
    await cdp.evalJS(`document.getElementById('btn-close-help')?.click()`);
    await sleep(100);
  }
  if (hud.poiModal?.visible) {
    await cdp.evalJS(`document.getElementById('poi-close-btn')?.click()`);
    await sleep(100);
  }
  if (hud.activeRouteBanner?.visible) {
    await cdp.evalJS(`document.getElementById('btn-clear-route')?.click()`);
    await sleep(100);
  }
  if (hud.mapsSearchInput?.value) {
    await cdp.evalJS(`document.getElementById('btn-clear-search')?.click()`);
    await sleep(100);
  }
  if (hud.cinematicBanner?.visible) {
    await cdp.evalJS(`document.getElementById('btn-stop-tour')?.click()`);
    await sleep(120);
  }
  if (hud.blocker?.visible) {
    const enterBtn = await cdp.evalJS(`(() => {
      const b = document.getElementById('btn-enter');
      return b && !b.disabled;
    })()`);
    if (enterBtn) {
      await enterDigitalTwin(cdp);
    }
  }

  // Exit dollhouse if crosshair opacity === 0
  const postHud = await getHudState(cdp);
  if (postHud.crosshair && postHud.crosshair.opacity < 0.2) {
    await cdp.pressKey('KeyV', 'v', 80);
    await cdp.waitFor(
      `parseFloat(getComputedStyle(document.getElementById('crosshair')).opacity) >= 0.8`,
      { timeoutMs: 4500, intervalMs: 100, label: 'exit dollhouse to walk mode' }
    ).catch(() => {});
  }

  // Restore compact minimap if enlarged (e.g. after Shift+M quirk)
  if (postHud.minimapContainer?.classes.includes('enlarged')) {
    await cdp.evalJS(`document.getElementById('btn-minimap-expand')?.click()`);
    await sleep(120);
  }

  // Ensure Collision ON if requested
  if (ensureCollisionOn) {
    const colText = await cdp.evalJS(`(document.getElementById('collision-btn-text')?.textContent || '').trim()`);
    if (colText.includes('OFF')) {
      await cdp.pressKey('KeyC', 'c', 80);
      await sleep(120);
    }
  }

  // Reset camera to spawn
  await cdp.pressKey('KeyR', 'r', 80);
  await sleep(250);
  cdp.clearLogs();
}

export async function discoverBlueprintClickableTarget(cdp, { minDistanceMeters = 0 } = {}) {
  const hud = await getHudState(cdp);
  if (!hud.blueprintModal?.visible) {
    await cdp.pressKey('KeyM', 'M', 90, { shift: true });
    await cdp.waitFor(
      `(() => {
        const m = document.getElementById('blueprint-modal');
        return m && getComputedStyle(m).display === 'flex';
      })()`,
      { timeoutMs: 5000, label: '#blueprint-modal open' }
    );
    await sleep(200);
  }

  const rect = await cdp.evalJS(`(() => {
    const c = document.getElementById('blueprint-canvas');
    if (!c) return null;
    const r = c.getBoundingClientRect();
    return { left: r.left, top: r.top, width: r.width, height: r.height };
  })()`);
  assert(rect && rect.width > 100 && rect.height > 100, '#blueprint-canvas has invalid rect');

  // Probe a 9x7 grid across central 76% of blueprint canvas until #bp-action-popover opens
  const cols = 9;
  const rows = 7;
  let fallbackHit = null;
  for (let rIdx = 0; rIdx < rows; rIdx++) {
    const ry = 0.5 + (rIdx % 2 === 0 ? Math.floor(rIdx / 2) : -Math.ceil(rIdx / 2)) * 0.09;
    for (let cIdx = 0; cIdx < cols; cIdx++) {
      const rx = 0.5 + (cIdx % 2 === 0 ? Math.floor(cIdx / 2) : -Math.ceil(cIdx / 2)) * 0.08;
      const x = Math.round(rect.left + rect.width * rx);
      const y = Math.round(rect.top + rect.height * ry);
      await cdp.mouseClick(x, y);
      await sleep(80);
      const pop = await cdp.evalJS(`(() => {
        const p = document.getElementById('bp-action-popover');
        if (!p || getComputedStyle(p).display === 'none') return null;
        return {
          title: (document.getElementById('bp-popover-title')?.textContent || '').trim(),
          badge: (document.getElementById('bp-popover-badge')?.textContent || '').trim(),
          desc: (document.getElementById('bp-popover-desc')?.textContent || '').trim(),
          distText: (document.getElementById('bp-popover-dist')?.textContent || '').trim()
        };
      })()`);
      if (pop) {
        await cdp.waitFor(
          `(() => {
            const p = document.getElementById('bp-action-popover');
            if (!p) return false;
            const cs = getComputedStyle(p);
            return cs.display !== 'none' && parseFloat(cs.opacity) >= 0.7;
          })()`,
          { timeoutMs: 2000, intervalMs: 60, label: '#bp-action-popover fade-in' }
        ).catch(() => {});
        const distMeters = parseFloat(pop.distText);
        const hit = { x, y, distMeters: Number.isFinite(distMeters) ? distMeters : 0, ...pop };
        if (!fallbackHit) fallbackHit = hit;
        if (hit.distMeters >= minDistanceMeters) {
          return hit;
        }
      }
    }
  }

  if (fallbackHit) return fallbackHit;
  throw new Error('Could not discover any clickable zone/POI on #blueprint-canvas within 9x7 grid');
}

/**
 * Pure Node KSplat v0.1 parser & floor-leveling verifier.
 */
export function inspectKsplatFile(filePath) {
  assert(fs.existsSync(filePath), `KSplat file does not exist: ${filePath}`);
  const stat = fs.statSync(filePath);
  const buf = fs.readFileSync(filePath);
  const fileSize = buf.byteLength;
  assert(fileSize >= HEADER_SIZE_BYTES, `KSplat file too small (${fileSize} bytes): ${filePath}`);

  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const versionMajor = dv.getUint8(0);
  const versionMinor = dv.getUint8(1);
  const maxSectionCount = dv.getUint32(4, true);
  const sectionCount = dv.getUint32(8, true);
  const maxSplatCount = dv.getUint32(12, true);
  const splatCount = dv.getUint32(16, true);
  const compressionLevel = dv.getUint16(20, true);
  const sceneCenter = {
    x: dv.getFloat32(24, true),
    y: dv.getFloat32(28, true),
    z: dv.getFloat32(32, true)
  };

  assert(
    versionMajor === 0 && versionMinor === 1,
    `Expected KSplat v0.1, got v${versionMajor}.${versionMinor} in ${filePath}`
  );
  assert(sectionCount >= 1 && maxSectionCount >= sectionCount, `Invalid sectionCount ${sectionCount}/${maxSectionCount}`);
  assert(compressionLevel >= 0 && compressionLevel <= 2, `Invalid compressionLevel ${compressionLevel}`);

  const sections = [];
  let sectionDataOffset = HEADER_SIZE_BYTES + maxSectionCount * SECTION_HEADER_SIZE_BYTES;
  let totalExpectedBytes = sectionDataOffset;

  let nonFiniteCount = 0;
  let extremeOutlierCount = 0;
  let coreCount = 0;
  let coreMinX = Infinity, coreMaxX = -Infinity;
  let coreMinY = Infinity, coreMaxY = -Infinity;
  let coreMinZ = Infinity, coreMaxZ = -Infinity;
  let coreAboveFloorMinus025 = 0;
  let yBandPos0to3 = 0;
  let yBandNeg3to0 = 0;

  // 0.05m Y-histogram bins across [-0.5, +0.5] (20 bins)
  const histMin = -0.5;
  const histMax = 0.5;
  const binSize = 0.05;
  const binCount = Math.round((histMax - histMin) / binSize);
  const yHist = new Int32Array(binCount);

  for (let s = 0; s < sectionCount; s++) {
    const hOff = HEADER_SIZE_BYTES + s * SECTION_HEADER_SIZE_BYTES;
    const secMaxSplat = dv.getUint32(hOff + 4, true);
    const bucketSize = dv.getUint32(hOff + 8, true);
    const bucketCount = dv.getUint32(hOff + 12, true);
    const bucketBlockSize = dv.getFloat32(hOff + 16, true);
    const bucketStorageSizeBytes = dv.getUint16(hOff + 20, true);
    const compressionScaleRange = dv.getUint32(hOff + 24, true) || 32767;
    const fullBucketCount = dv.getUint32(hOff + 32, true);
    const partiallyFilledBucketCount = dv.getUint32(hOff + 36, true);
    const shDegree = dv.getUint16(hOff + 40, true);

    const bytesPerSplat = BYTES_PER_SPLAT_TABLE[shDegree]?.[compressionLevel];
    assert(bytesPerSplat, `Unsupported SH degree ${shDegree} / compressionLevel ${compressionLevel}`);

    const partialMetaBytes = partiallyFilledBucketCount * 4;
    const bucketsBytes = bucketCount * bucketStorageSizeBytes;
    const splatBytes = secMaxSplat * bytesPerSplat;
    const secTotalBytes = partialMetaBytes + bucketsBytes + splatBytes;

    const partialBase = sectionDataOffset;
    const bucketsBase = partialBase + partialMetaBytes;
    const dataBase = bucketsBase + bucketsBytes;
    assert(dataBase + splatBytes <= fileSize, `Section ${s} exceeds file size (${dataBase + splatBytes} > ${fileSize})`);

    const halfBlock = bucketBlockSize / 2.0;
    const scaleFactor = halfBlock / compressionScaleRange;

    // Decode all splats in section by walking buckets
    let splatIdx = 0;
    const decodeAndRecord = (bucketIdx, countInBucket) => {
      const bOff = bucketsBase + bucketIdx * bucketStorageSizeBytes;
      const bx = dv.getFloat32(bOff, true);
      const by = dv.getFloat32(bOff + 4, true);
      const bz = dv.getFloat32(bOff + 8, true);

      for (let k = 0; k < countInBucket && splatIdx < secMaxSplat; k++, splatIdx++) {
        const sOff = dataBase + splatIdx * bytesPerSplat;
        let x, y, z;
        if (compressionLevel === 0) {
          x = dv.getFloat32(sOff, true);
          y = dv.getFloat32(sOff + 4, true);
          z = dv.getFloat32(sOff + 8, true);
        } else {
          const qx = dv.getUint16(sOff, true);
          const qy = dv.getUint16(sOff + 2, true);
          const qz = dv.getUint16(sOff + 4, true);
          x = (qx - compressionScaleRange) * scaleFactor + bx;
          y = (qy - compressionScaleRange) * scaleFactor + by;
          z = (qz - compressionScaleRange) * scaleFactor + bz;
        }

        if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) {
          nonFiniteCount++;
          continue;
        }
        if (Math.abs(x) > 50 || Math.abs(z) > 50 || Math.abs(y) > 20) {
          extremeOutlierCount++;
        }
        if (Math.abs(x) < 15 && Math.abs(z) < 15 && Math.abs(y) < 8) {
          coreCount++;
          if (x < coreMinX) coreMinX = x;
          if (x > coreMaxX) coreMaxX = x;
          if (y < coreMinY) coreMinY = y;
          if (y > coreMaxY) coreMaxY = y;
          if (z < coreMinZ) coreMinZ = z;
          if (z > coreMaxZ) coreMaxZ = z;
          if (y >= -0.25) coreAboveFloorMinus025++;
          if (y >= 0 && y <= 3.0) yBandPos0to3++;
          else if (y >= -3.0 && y < 0) yBandNeg3to0++;

          if (y >= histMin && y < histMax) {
            const bin = Math.floor((y - histMin) / binSize);
            if (bin >= 0 && bin < binCount) yHist[bin]++;
          }
        }
      }
    };

    if (compressionLevel === 0) {
      for (let i = 0; i < secMaxSplat; i++) {
        const sOff = dataBase + i * bytesPerSplat;
        const x = dv.getFloat32(sOff, true);
        const y = dv.getFloat32(sOff + 4, true);
        const z = dv.getFloat32(sOff + 8, true);
        if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) {
          nonFiniteCount++;
          continue;
        }
        if (Math.abs(x) > 50 || Math.abs(z) > 50 || Math.abs(y) > 20) extremeOutlierCount++;
        if (Math.abs(x) < 15 && Math.abs(z) < 15 && Math.abs(y) < 8) {
          coreCount++;
          if (x < coreMinX) coreMinX = x;
          if (x > coreMaxX) coreMaxX = x;
          if (y < coreMinY) coreMinY = y;
          if (y > coreMaxY) coreMaxY = y;
          if (z < coreMinZ) coreMinZ = z;
          if (z > coreMaxZ) coreMaxZ = z;
          if (y >= -0.25) coreAboveFloorMinus025++;
          if (y >= 0 && y <= 3.0) yBandPos0to3++;
          else if (y >= -3.0 && y < 0) yBandNeg3to0++;
          if (y >= histMin && y < histMax) {
            const bin = Math.floor((y - histMin) / binSize);
            if (bin >= 0 && bin < binCount) yHist[bin]++;
          }
        }
      }
    } else {
      for (let b = 0; b < fullBucketCount; b++) {
        decodeAndRecord(b, bucketSize);
      }
      for (let p = 0; p < partiallyFilledBucketCount; p++) {
        const len = dv.getUint32(partialBase + p * 4, true);
        decodeAndRecord(fullBucketCount + p, len);
      }
    }

    sections.push({
      secMaxSplat,
      bucketSize,
      bucketCount,
      bucketBlockSize,
      bucketStorageSizeBytes,
      compressionScaleRange,
      fullBucketCount,
      partiallyFilledBucketCount,
      shDegree,
      bytesPerSplat,
      secTotalBytes
    });

    sectionDataOffset += secTotalBytes;
    totalExpectedBytes += secTotalBytes;
  }

  let peakBinIdx = 0;
  let peakBinCount = -1;
  for (let i = 0; i < binCount; i++) {
    if (yHist[i] > peakBinCount) {
      peakBinCount = yHist[i];
      peakBinIdx = i;
    }
  }
  const floorPeakY = histMin + (peakBinIdx + 0.5) * binSize;

  return {
    filePath,
    fileSize,
    version: `${versionMajor}.${versionMinor}`,
    maxSectionCount,
    sectionCount,
    maxSplatCount,
    splatCount,
    compressionLevel,
    sceneCenter,
    totalExpectedBytes,
    trailingBytes: fileSize - totalExpectedBytes,
    sections,
    nonFiniteCount,
    extremeOutlierCount,
    extremeOutlierRatio: splatCount ? extremeOutlierCount / splatCount : 0,
    coreCount,
    coreBounds: {
      minX: coreMinX,
      maxX: coreMaxX,
      minY: coreMinY,
      maxY: coreMaxY,
      minZ: coreMinZ,
      maxZ: coreMaxZ,
      spanX: coreMaxX - coreMinX,
      spanZ: coreMaxZ - coreMinZ
    },
    floorPeakY,
    floorPeakCount: peakBinCount,
    coreAboveFloorMinus025Ratio: coreCount ? coreAboveFloorMinus025 / coreCount : 0,
    yBandPos0to3,
    yBandNeg3to0,
    upDownRatio: yBandNeg3to0 > 0 ? yBandPos0to3 / yBandNeg3to0 : yBandPos0to3 > 0 ? Infinity : 0
  };
}

export function inspectNarrationScript(scriptPath) {
  assert(fs.existsSync(scriptPath), `Narration script missing: ${scriptPath}`);
  const raw = fs.readFileSync(scriptPath, 'utf8');
  const lines = raw.split(/\r?\n/);

  // Extract spoken/body words (excluding markdown separators and pure stage-direction bracket-only lines)
  const spokenText = lines
    .filter((ln) => !/^\s*\*\*\[.*\]\*\*\s*$/.test(ln))
    .join(' ')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\[([^\]]+)\]/g, ' ')
    .replace(/[*_#>-]/g, ' ');
  const words = spokenText.trim().split(/\s+/).filter(Boolean);

  const stageDirections = raw.match(/\[[^\]]+\]/g) || [];
  const timedSections = lines.filter((ln) => /^#{2,4}\s+.*\d{1,2}:\d{2}/.test(ln));
  const hasPlaceholders = /\b(TODO|TBD|FIXME|PLACEHOLDER)\b|\{\{[^}]+\}\}|<TODO>/i.test(raw);
  const hasInternalPaths = /\.agents\/teamwork|teamwork_/i.test(raw);

  // Check whether any sentence/cue falsely claims pressing M (without Shift) opens Blueprint
  const blueprintMentions = raw.match(/[^\n.]*\bBlueprint\b[^\n.]*/gi) || [];
  const falsePressMForBlueprint = blueprintMentions.some(
    (clause) =>
      /\b(?:press|hit|tap)\b[^.\n]*\bM\b/i.test(clause) && !/\bshift\s*\+\s*[`*_]*M\b/i.test(clause)
  );

  return {
    scriptPath,
    raw,
    wordCount: words.length,
    lineCount: lines.length,
    stageDirectionCount: stageDirections.length,
    timedSectionCount: timedSections.length,
    hasPlaceholders,
    hasInternalPaths,
    falsePressMForBlueprint
  };
}

export function inspectGitBranchState(repoRoot) {
  const runGit = (args) => {
    try {
      return execSync(`git -C "${repoRoot}" ${args}`, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
    } catch (err) {
      return { error: err.stderr?.toString() || err.message };
    }
  };
  return {
    currentBranch: runGit('branch --show-current'),
    mainHash: runGit('rev-parse main'),
    originMainHash: runGit('rev-parse origin/main'),
    headHash: runGit('rev-parse HEAD'),
    round2Hash: runGit('rev-parse round-2'),
    originRound2Hash: runGit('rev-parse origin/round-2'),
    porcelainStatus: runGit('status --porcelain'),
    trackedAgents: runGit('ls-files .agents')
  };
}
