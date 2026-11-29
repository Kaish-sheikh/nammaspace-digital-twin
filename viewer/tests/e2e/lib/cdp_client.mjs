import { spawn, execSync } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';

const DEFAULT_CHROME_PATHS = [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  process.env.CHROME_PATH || ''
].filter(Boolean);

const VK_MAP = {
  Backspace: 8,
  Tab: 9,
  Enter: 13,
  ShiftLeft: 16,
  ShiftRight: 16,
  ControlLeft: 17,
  ControlRight: 17,
  AltLeft: 18,
  AltRight: 18,
  Escape: 27,
  Space: 32,
  ArrowLeft: 37,
  ArrowUp: 38,
  ArrowRight: 39,
  ArrowDown: 40,
  Comma: 188,
  Minus: 189,
  Period: 190,
  Slash: 191,
  Equal: 187
};

for (let i = 0; i <= 9; i++) {
  VK_MAP[`Digit${i}`] = 48 + i;
}
for (let c = 65; c <= 90; c++) {
  const ch = String.fromCharCode(c);
  VK_MAP[`Key${ch}`] = c;
}

export function resolveChromePath() {
  for (const p of DEFAULT_CHROME_PATHS) {
    if (p && fs.existsSync(p)) return p;
  }
  throw new Error(`Chrome executable not found. Checked: ${DEFAULT_CHROME_PATHS.join(', ')}`);
}

export function getFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      const port = typeof addr === 'object' && addr ? addr.port : 0;
      srv.close((err) => (err ? reject(err) : resolve(port)));
    });
  });
}

export function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function killProcessTree(pid) {
  if (!pid) return;
  try {
    if (process.platform === 'win32') {
      execSync(`taskkill /F /T /PID ${pid}`, { stdio: 'ignore' });
    } else {
      process.kill(-pid, 'SIGKILL');
    }
  } catch {
    try {
      process.kill(pid, 'SIGKILL');
    } catch {
      // Process already terminated
    }
  }
}

function paethPredictor(a, b, c) {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  if (pb <= pc) return b;
  return c;
}

/**
 * Pure Node PNG decoder supporting 8-bit RGB (colorType 2) and RGBA (colorType 6), non-interlaced.
 * @param {Buffer} buffer
 * @returns {{ width: number, height: number, data: Uint8Array }}
 */
export function decodePng(buffer) {
  const sig = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  for (let i = 0; i < sig.length; i++) {
    if (buffer[i] !== sig[i]) {
      throw new Error('Invalid PNG signature');
    }
  }

  let offset = 8;
  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = 0;
  let interlace = 0;
  const idatChunks = [];

  while (offset + 8 <= buffer.length) {
    const length = buffer.readUInt32BE(offset);
    const type = buffer.toString('ascii', offset + 4, offset + 8);
    const dataStart = offset + 8;
    const dataEnd = dataStart + length;
    if (dataEnd + 4 > buffer.length) break;

    if (type === 'IHDR') {
      width = buffer.readUInt32BE(dataStart);
      height = buffer.readUInt32BE(dataStart + 4);
      bitDepth = buffer[dataStart + 8];
      colorType = buffer[dataStart + 9];
      interlace = buffer[dataStart + 12];
    } else if (type === 'IDAT') {
      idatChunks.push(buffer.subarray(dataStart, dataEnd));
    } else if (type === 'IEND') {
      break;
    }
    offset = dataEnd + 4;
  }

  if (bitDepth !== 8 || (colorType !== 2 && colorType !== 6) || interlace !== 0) {
    throw new Error(
      `Unsupported PNG format: bitDepth=${bitDepth}, colorType=${colorType}, interlace=${interlace}`
    );
  }

  const channels = colorType === 6 ? 4 : 3;
  const stride = width * channels;
  const raw = zlib.inflateSync(Buffer.concat(idatChunks));
  const expectedRaw = (stride + 1) * height;
  if (raw.length < expectedRaw) {
    throw new Error(`Truncated PNG IDAT stream: got ${raw.length}, expected >= ${expectedRaw}`);
  }

  const prev = new Uint8Array(stride);
  const curr = new Uint8Array(stride);
  const rgba = new Uint8Array(width * height * 4);

  for (let y = 0; y < height; y++) {
    const rowOff = y * (stride + 1);
    const filter = raw[rowOff];

    for (let x = 0; x < stride; x++) {
      const val = raw[rowOff + 1 + x];
      const left = x >= channels ? curr[x - channels] : 0;
      const up = prev[x];
      const upLeft = x >= channels ? prev[x - channels] : 0;

      let recon = val;
      if (filter === 1) recon = (val + left) & 0xff;
      else if (filter === 2) recon = (val + up) & 0xff;
      else if (filter === 3) recon = (val + ((left + up) >> 1)) & 0xff;
      else if (filter === 4) recon = (val + paethPredictor(left, up, upLeft)) & 0xff;
      else if (filter !== 0) throw new Error(`Unsupported PNG scanline filter ${filter}`);
      curr[x] = recon;
    }

    const outRow = y * width * 4;
    if (channels === 4) {
      rgba.set(curr, outRow);
    } else {
      for (let px = 0; px < width; px++) {
        const s = px * 3;
        const d = outRow + px * 4;
        rgba[d] = curr[s];
        rgba[d + 1] = curr[s + 1];
        rgba[d + 2] = curr[s + 2];
        rgba[d + 3] = 255;
      }
    }
    prev.set(curr);
  }

  return { width, height, data: rgba };
}

function normalizeRect(png, rect) {
  if (!rect) {
    // Center 56% of viewport avoids outer HUD sidebars/header
    const x = Math.floor(png.width * 0.24);
    const y = Math.floor(png.height * 0.18);
    const w = Math.floor(png.width * 0.52);
    const h = Math.floor(png.height * 0.62);
    return { x, y, width: w, height: h };
  }
  const x = Math.max(0, Math.min(png.width - 1, Math.floor(rect.x)));
  const y = Math.max(0, Math.min(png.height - 1, Math.floor(rect.y)));
  const width = Math.max(1, Math.min(png.width - x, Math.floor(rect.width)));
  const height = Math.max(1, Math.min(png.height - y, Math.floor(rect.height)));
  return { x, y, width, height };
}

export function cropRgbaStats(png, rect = null, step = 2) {
  const r = normalizeRect(png, rect);
  let count = 0;
  let nonBlack = 0;
  let sumL = 0;
  let sumL2 = 0;
  let sumR = 0;
  let sumG = 0;
  let sumB = 0;
  const buckets = new Set();

  for (let py = r.y; py < r.y + r.height; py += step) {
    for (let px = r.x; px < r.x + r.width; px += step) {
      const idx = (py * png.width + px) * 4;
      const R = png.data[idx];
      const G = png.data[idx + 1];
      const B = png.data[idx + 2];
      const luma = 0.2126 * R + 0.7152 * G + 0.0722 * B;
      count++;
      if (R > 16 || G > 16 || B > 16) nonBlack++;
      sumL += luma;
      sumL2 += luma * luma;
      sumR += R;
      sumG += G;
      sumB += B;
      buckets.add(((R >> 4) << 8) | ((G >> 4) << 4) | (B >> 4));
    }
  }

  const meanLuma = count ? sumL / count : 0;
  const variance = count ? Math.max(0, sumL2 / count - meanLuma * meanLuma) : 0;
  return {
    pixelCount: count,
    nonBlackRatio: count ? nonBlack / count : 0,
    meanLuma,
    stdLuma: Math.sqrt(variance),
    meanR: count ? sumR / count : 0,
    meanG: count ? sumG / count : 0,
    meanB: count ? sumB / count : 0,
    distinctColorBuckets: buckets.size
  };
}

export function diffRgbaCrops(pngA, pngB, rect = null, step = 2) {
  if (pngA.width !== pngB.width || pngA.height !== pngB.height) {
    throw new Error(
      `Screenshot dimensions mismatch: ${pngA.width}x${pngA.height} vs ${pngB.width}x${pngB.height}`
    );
  }
  const r = normalizeRect(pngA, rect);
  let count = 0;
  let absSum = 0;
  let sqSum = 0;
  let changed = 0;

  for (let py = r.y; py < r.y + r.height; py += step) {
    for (let px = r.x; px < r.x + r.width; px += step) {
      const idx = (py * pngA.width + px) * 4;
      const dr = Math.abs(pngA.data[idx] - pngB.data[idx]);
      const dg = Math.abs(pngA.data[idx + 1] - pngB.data[idx + 1]);
      const db = Math.abs(pngA.data[idx + 2] - pngB.data[idx + 2]);
      const delta = (dr + dg + db) / 3;
      count++;
      absSum += delta;
      sqSum += delta * delta;
      if (delta > 8) changed++;
    }
  }

  return {
    pixelCount: count,
    meanAbsDiff: count ? absSum / count : 0,
    rmsDiff: count ? Math.sqrt(sqSum / count) : 0,
    changedPixelRatio: count ? changed / count : 0
  };
}

const activeClients = new Set();
let hooksRegistered = false;

function registerProcessCleanupHooks() {
  if (hooksRegistered) return;
  hooksRegistered = true;
  const cleanupAll = () => {
    for (const client of [...activeClients]) {
      try {
        client.forceKillSync();
      } catch {
        // ignore
      }
    }
  };
  process.on('exit', cleanupAll);
}

export class CdpClient {
  constructor({ ws, chromeProc, profileDir, baseOrigin }) {
    this.ws = ws;
    this.chromeProc = chromeProc;
    this.profileDir = profileDir;
    this.baseOrigin = baseOrigin;
    this.nextId = 1;
    this.pending = new Map();
    this.eventListeners = new Map();
    this.requestUrls = new Map();
    this.runtimeExceptions = [];
    this.consoleErrors = [];
    this.httpErrors = [];
    this.failedRequests = [];
    this.closed = false;

    activeClients.add(this);
    registerProcessCleanupHooks();

    ws.addEventListener('message', (ev) => {
      const raw = typeof ev.data === 'string' ? ev.data : String(ev.data);
      let msg;
      try {
        msg = JSON.parse(raw);
      } catch {
        return;
      }

      if (msg.id) {
        const entry = this.pending.get(msg.id);
        if (entry) {
          this.pending.delete(msg.id);
          clearTimeout(entry.timer);
          if (msg.error) {
            entry.reject(new Error(`CDP ${entry.method} failed: ${JSON.stringify(msg.error)}`));
          } else {
            entry.resolve(msg.result);
          }
        }
        return;
      }

      if (msg.method) {
        this._handleEvent(msg.method, msg.params || {});
      }
    });

    ws.addEventListener('close', () => {
      for (const [, entry] of this.pending.entries()) {
        clearTimeout(entry.timer);
        entry.reject(new Error(`CDP WebSocket closed before ${entry.method} completed`));
      }
      this.pending.clear();
    });
  }

  _isSameOrigin(url) {
    if (!url || !this.baseOrigin) return false;
    try {
      return new URL(url).origin === this.baseOrigin;
    } catch {
      return false;
    }
  }

  _handleEvent(method, params) {
    if (method === 'Network.requestWillBeSent') {
      if (params.requestId && params.request?.url) {
        this.requestUrls.set(params.requestId, params.request.url);
      }
    } else if (method === 'Runtime.exceptionThrown') {
      const det = params.exceptionDetails || {};
      const desc = det.exception?.description || det.text || 'Unknown Runtime Exception';
      this.runtimeExceptions.push({
        text: desc,
        url: det.url || '',
        lineNumber: det.lineNumber ?? -1,
        columnNumber: det.columnNumber ?? -1
      });
    } else if (method === 'Console.messageAdded') {
      const m = params.message;
      if (m && m.level === 'error') {
        this.consoleErrors.push({
          text: m.text || '',
          source: m.source || 'console',
          url: m.url || ''
        });
      }
    } else if (method === 'Runtime.consoleAPICalled') {
      if (params.type === 'error') {
        const text = (params.args || []).map((a) => a.value ?? a.description ?? a.type).join(' ');
        this.consoleErrors.push({
          text,
          source: 'consoleAPI',
          url: ''
        });
      }
    } else if (method === 'Network.responseReceived') {
      const resp = params.response || {};
      if (resp.status >= 400) {
        this.httpErrors.push({
          url: resp.url || '',
          status: resp.status,
          statusText: resp.statusText || '',
          resourceType: params.type || '',
          sameOrigin: this._isSameOrigin(resp.url || '')
        });
      }
    } else if (method === 'Network.loadingFailed') {
      if (!params.canceled) {
        const url = this.requestUrls.get(params.requestId) || '';
        this.failedRequests.push({
          url,
          errorText: params.errorText || 'loadingFailed',
          resourceType: params.type || '',
          sameOrigin: this._isSameOrigin(url)
        });
      }
    }

    const listeners = this.eventListeners.get(method);
    if (listeners) {
      for (const fn of listeners) fn(params);
    }
  }

  on(method, fn) {
    if (!this.eventListeners.has(method)) this.eventListeners.set(method, new Set());
    this.eventListeners.get(method).add(fn);
    return () => this.eventListeners.get(method)?.delete(fn);
  }

  send(method, params = {}, timeoutMs = 15000) {
    if (this.closed) return Promise.reject(new Error(`CDP client is closed (${method})`));
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`CDP timeout after ${timeoutMs}ms calling ${method}`));
      }, timeoutMs);
      this.pending.set(id, { resolve, reject, timer, method });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  clearLogs() {
    this.runtimeExceptions.length = 0;
    this.consoleErrors.length = 0;
    this.httpErrors.length = 0;
    this.failedRequests.length = 0;
  }

  getSameOriginErrors({ ignoreUrls = [] } = {}) {
    const isIgnored = (url) => ignoreUrls.some((pat) => url && url.includes(pat));
    const consoleFiltered = this.consoleErrors.filter(
      (e) =>
        !e.text.includes('fonts.googleapis.com') &&
        !e.text.includes('fonts.gstatic.com') &&
        !isIgnored(e.url || e.text)
    );
    const httpSameOrigin = this.httpErrors.filter((e) => e.sameOrigin && !isIgnored(e.url));
    const failedSameOrigin = this.failedRequests.filter((e) => e.sameOrigin && !isIgnored(e.url));
    return {
      runtimeExceptions: [...this.runtimeExceptions],
      consoleErrors: consoleFiltered,
      httpErrors: httpSameOrigin,
      failedRequests: failedSameOrigin,
      thirdPartyHttpErrors: this.httpErrors.filter((e) => !e.sameOrigin),
      thirdPartyFailedRequests: this.failedRequests.filter((e) => !e.sameOrigin),
      totalBlocking:
        this.runtimeExceptions.length +
        consoleFiltered.length +
        httpSameOrigin.length +
        failedSameOrigin.length
    };
  }

  async evalJS(expression, timeoutMs = 15000) {
    const res = await this.send(
      'Runtime.evaluate',
      {
        expression,
        returnByValue: true,
        awaitPromise: true
      },
      timeoutMs
    );
    if (res?.exceptionDetails) {
      const msg =
        res.exceptionDetails.exception?.description ||
        res.exceptionDetails.text ||
        'Evaluation threw an exception';
      throw new Error(`evalJS error: ${msg}`);
    }
    return res?.result?.value;
  }

  async waitFor(fnExprOrAsyncPred, { timeoutMs = 20000, intervalMs = 120, label = 'condition' } = {}) {
    const start = Date.now();
    let lastErr = null;
    while (Date.now() - start < timeoutMs) {
      try {
        const val =
          typeof fnExprOrAsyncPred === 'function'
            ? await fnExprOrAsyncPred()
            : await this.evalJS(`Boolean(${fnExprOrAsyncPred})`);
        if (val) return val;
      } catch (err) {
        lastErr = err;
      }
      await sleep(intervalMs);
    }
    throw new Error(
      `Timed out after ${timeoutMs}ms waiting for ${label}${lastErr ? ` (last error: ${lastErr.message})` : ''}`
    );
  }

  async navigate(url, timeoutMs = 20000) {
    this.baseOrigin = new URL(url).origin;
    await this.send('Page.navigate', { url }, timeoutMs);
    await this.waitFor(`document.readyState === 'complete'`, {
      timeoutMs,
      intervalMs: 100,
      label: `page load ${url}`
    });
  }

  async setViewport(width, height, mobile = false) {
    await this.send('Emulation.setDeviceMetricsOverride', {
      width,
      height,
      deviceScaleFactor: 1,
      mobile
    });
    await sleep(180);
  }

  _keyPayload(type, code, key, modifiers = 0) {
    const vk = VK_MAP[code] || (key && key.length === 1 ? key.toUpperCase().charCodeAt(0) : 0);
    const payload = {
      type,
      code,
      key,
      windowsVirtualKeyCode: vk,
      nativeVirtualKeyCode: vk,
      modifiers
    };
    if (type === 'keyDown' && key && key.length === 1 && (modifiers & 6) === 0) {
      payload.text = key;
      payload.unmodifiedText = key.toLowerCase();
    }
    return payload;
  }

  async keyDown(code, key, modifiers = 0) {
    await this.send('Input.dispatchKeyEvent', this._keyPayload('keyDown', code, key, modifiers));
  }

  async keyUp(code, key, modifiers = 0) {
    await this.send('Input.dispatchKeyEvent', this._keyPayload('keyUp', code, key, modifiers));
  }

  async pressKey(code, key, durationMs = 100, { shift = false, ctrl = false, alt = false } = {}) {
    let modifiers = 0;
    if (alt) modifiers |= 1;
    if (ctrl) modifiers |= 2;
    if (shift) modifiers |= 8;

    if (shift) await this.keyDown('ShiftLeft', 'Shift', modifiers);
    if (ctrl) await this.keyDown('ControlLeft', 'Control', modifiers);
    await this.keyDown(code, key, modifiers);
    if (durationMs > 0) await sleep(durationMs);
    await this.keyUp(code, key, modifiers);
    if (ctrl) await this.keyUp('ControlLeft', 'Control', 0);
    if (shift) await this.keyUp('ShiftLeft', 'Shift', 0);
  }

  async holdKeys(keys, durationMs = 500, { shift = false } = {}) {
    const modifiers = shift ? 8 : 0;
    if (shift) await this.keyDown('ShiftLeft', 'Shift', modifiers);
    for (const [code, key] of keys) {
      await this.keyDown(code, key, modifiers);
    }
    await sleep(durationMs);
    for (let i = keys.length - 1; i >= 0; i--) {
      const [code, key] = keys[i];
      await this.keyUp(code, key, modifiers);
    }
    if (shift) await this.keyUp('ShiftLeft', 'Shift', 0);
  }

  async typeText(text) {
    for (const ch of text) {
      await this.send('Input.dispatchKeyEvent', {
        type: 'char',
        text: ch,
        unmodifiedText: ch,
        key: ch
      });
      await sleep(15);
    }
  }

  async ensurePointerUnlocked() {
    const locked = await this.evalJS(`Boolean(document.pointerLockElement)`).catch(() => false);
    if (!locked) return;
    // Documented real-user cursor release: Wheel/Middle Click (main.js:602-612)
    await this.send('Input.dispatchMouseEvent', {
      type: 'mousePressed',
      x: 640,
      y: 400,
      button: 'middle',
      clickCount: 1
    });
    await this.send('Input.dispatchMouseEvent', {
      type: 'mouseReleased',
      x: 640,
      y: 400,
      button: 'middle',
      clickCount: 1
    });
    await sleep(60);
    // Fallback if browser ignored middle-click exit in headless
    await this.evalJS(`if (document.pointerLockElement && document.exitPointerLock) document.exitPointerLock()`).catch(() => {});
    await sleep(40);
  }

  async mouseClick(x, y, button = 'left') {
    if (button === 'left') {
      await this.ensurePointerUnlocked();
    }
    await this.send('Input.dispatchMouseEvent', {
      type: 'mouseMoved',
      x,
      y,
      button: 'none',
      clickCount: 0
    });
    await this.send('Input.dispatchMouseEvent', {
      type: 'mousePressed',
      x,
      y,
      button,
      clickCount: 1
    });
    await sleep(30);
    await this.send('Input.dispatchMouseEvent', {
      type: 'mouseReleased',
      x,
      y,
      button,
      clickCount: 1
    });
  }

  async mouseDblClick(x, y) {
    await this.ensurePointerUnlocked();
    await this.mouseClick(x, y);
    await sleep(40);
    await this.send('Input.dispatchMouseEvent', {
      type: 'mousePressed',
      x,
      y,
      button: 'left',
      clickCount: 2
    });
    await this.send('Input.dispatchMouseEvent', {
      type: 'mouseReleased',
      x,
      y,
      button: 'left',
      clickCount: 2
    });
  }

  async mouseDrag(x1, y1, x2, y2, steps = 10, stepDelayMs = 20) {
    await this.ensurePointerUnlocked();
    await this.send('Input.dispatchMouseEvent', {
      type: 'mouseMoved',
      x: x1,
      y: y1,
      button: 'none'
    });
    await this.send('Input.dispatchMouseEvent', {
      type: 'mousePressed',
      x: x1,
      y: y1,
      button: 'left',
      clickCount: 1
    });
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      const cx = Math.round(x1 + (x2 - x1) * t);
      const cy = Math.round(y1 + (y2 - y1) * t);
      await this.send('Input.dispatchMouseEvent', {
        type: 'mouseMoved',
        x: cx,
        y: cy,
        button: 'left',
        buttons: 1
      });
      await sleep(stepDelayMs);
    }
    await this.send('Input.dispatchMouseEvent', {
      type: 'mouseReleased',
      x: x2,
      y: y2,
      button: 'left',
      clickCount: 1
    });
  }

  async mouseWheel(x, y, deltaY) {
    await this.send('Input.dispatchMouseEvent', {
      type: 'mouseWheel',
      x,
      y,
      deltaX: 0,
      deltaY
    });
  }

  async capturePng() {
    const res = await this.send('Page.captureScreenshot', { format: 'png' }, 15000);
    return decodePng(Buffer.from(res.data, 'base64'));
  }

  async sampleViewportStats(rect = null) {
    const png = await this.capturePng();
    return { png, stats: cropRgbaStats(png, rect) };
  }

  diffScreenshots(pngA, pngB, rect = null) {
    return diffRgbaCrops(pngA, pngB, rect);
  }

  forceKillSync() {
    if (this.closed) return;
    this.closed = true;
    activeClients.delete(this);
    try {
      this.ws?.close();
    } catch {
      // ignore
    }
    if (this.chromeProc?.pid) {
      killProcessTree(this.chromeProc.pid);
    }
    if (this.profileDir) {
      try {
        fs.rmSync(this.profileDir, { recursive: true, force: true });
      } catch {
        // ignore
      }
    }
  }

  async close() {
    this.forceKillSync();
    await sleep(80);
  }
}

export async function launchChromeAndConnect({
  url,
  width = 1280,
  height = 800,
  headless = true,
  timeoutMs = 20000
}) {
  const chromePath = resolveChromePath();
  const cdpPort = await getFreePort();
  const profileBase = process.env.E2E_PROFILE_ROOT || os.tmpdir();
  const profileDir = fs.mkdtempSync(path.join(profileBase, 'ns_e2e_chrome_'));

  const args = [
    ...(headless ? ['--headless=new'] : []),
    `--remote-debugging-port=${cdpPort}`,
    '--enable-webgl',
    '--use-gl=angle',
    '--ignore-gpu-blocklist',
    `--window-size=${width},${height}`,
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-background-timer-throttling',
    '--disable-backgrounding-occluded-windows',
    '--disable-renderer-backgrounding',
    `--user-data-dir=${profileDir}`,
    url
  ];

  const chromeProc = spawn(chromePath, args, {
    stdio: 'ignore',
    detached: false
  });

  let ws = null;
  try {
    const deadline = Date.now() + timeoutMs;
    let target = null;
    while (Date.now() < deadline) {
      if (chromeProc.exitCode !== null) {
        throw new Error(`Chrome exited prematurely with code ${chromeProc.exitCode}`);
      }
      try {
        const res = await fetch(`http://127.0.0.1:${cdpPort}/json/list`);
        if (res.ok) {
          const pages = await res.json();
          target = pages.find((p) => p.type === 'page' && p.webSocketDebuggerUrl);
          if (target) break;
        }
      } catch {
        // CDP port not ready yet
      }
      await sleep(120);
    }
    if (!target) {
      throw new Error(`Timed out after ${timeoutMs}ms waiting for Chrome CDP target on port ${cdpPort}`);
    }

    ws = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('WebSocket open timeout')), 8000);
      ws.addEventListener('open', () => {
        clearTimeout(timer);
        resolve();
      });
      ws.addEventListener('error', (err) => {
        clearTimeout(timer);
        reject(new Error(`CDP WebSocket error: ${err?.message || 'connection failed'}`));
      });
    });

    const baseOrigin = new URL(url).origin;
    const client = new CdpClient({ ws, chromeProc, profileDir, baseOrigin });

    await client.send('Page.enable');
    await client.send('Runtime.enable');
    await client.send('Console.enable');
    await client.send('Network.enable');
    await client.send('DOM.enable');
    await client.setViewport(width, height, false);
    await client.waitFor(`document.readyState === 'complete'`, {
      timeoutMs,
      intervalMs: 100,
      label: `initial document.readyState for ${url}`
    });

    return client;
  } catch (err) {
    try {
      ws?.close();
    } catch {
      // ignore
    }
    killProcessTree(chromeProc.pid);
    try {
      fs.rmSync(profileDir, { recursive: true, force: true });
    } catch {
      // ignore
    }
    throw err;
  }
}
