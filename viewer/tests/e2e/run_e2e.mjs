import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  getFreePort,
  killProcessTree,
  launchChromeAndConnect,
  sleep
} from './lib/cdp_client.mjs';
import {
  discoverEnvironments,
  enterDigitalTwin,
  findEnvButton,
  inspectKsplatFile,
  resetSessionToCleanWalk,
  switchEnvironment,
  waitForInitialReady
} from './lib/discovery.mjs';
import { getTier1Tests } from './tier1_features.mjs';
import { getTier2Tests } from './tier2_boundaries.mjs';
import { getTier3Tests } from './tier3_combinations.mjs';
import { getTier4Tests } from './tier4_scenarios.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const viewerDir = path.resolve(__dirname, '..', '..');
const repoRoot = path.resolve(viewerDir, '..');
const DEFAULT_NARRATION_PATH =
  process.env.NAMMASPACE_NARRATION_PATH || 'D:\\TM-F5DDFC6439C_Extras\\NARRATION_SCRIPT.md';

function parseArgs(argv) {
  const opts = {
    tier: 'all',
    baseUrl: null,
    json: false,
    filter: null,
    timeoutMs: 45000,
    headed: false
  };
  for (const arg of argv) {
    if (arg.startsWith('--tier=')) opts.tier = arg.slice(7).toLowerCase();
    else if (arg.startsWith('--base-url=')) opts.baseUrl = arg.slice(11).replace(/\/+$/, '');
    else if (arg === '--json') opts.json = true;
    else if (arg.startsWith('--filter=')) opts.filter = arg.slice(9).toLowerCase();
    else if (arg.startsWith('--test=')) opts.filter = arg.slice(7).toLowerCase();
    else if (arg.startsWith('--timeout-ms=')) {
      const n = Number(arg.slice(13));
      if (Number.isFinite(n) && n > 0) opts.timeoutMs = n;
    } else if (arg === '--headed') opts.headed = true;
  }
  return opts;
}

async function startPreviewServer(viewerRoot, timeoutMs = 15000) {
  const distIndex = path.join(viewerRoot, 'dist', 'index.html');
  if (!fs.existsSync(distIndex)) {
    throw new Error(
      `Built viewer not found at ${distIndex}. Run "npm --prefix viewer run build" first or pass --base-url=<url>.`
    );
  }
  const viteBin = path.join(viewerRoot, 'node_modules', 'vite', 'bin', 'vite.js');
  if (!fs.existsSync(viteBin)) {
    throw new Error(`Vite binary not found at ${viteBin}`);
  }

  const port = await getFreePort();
  const baseUrl = `http://127.0.0.1:${port}`;
  const proc = spawn(
    process.execPath,
    [viteBin, 'preview', '--host', '127.0.0.1', '--port', String(port), '--strictPort'],
    {
      cwd: viewerRoot,
      stdio: 'ignore',
      detached: false
    }
  );

  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (proc.exitCode !== null) {
      throw new Error(`vite preview exited prematurely with code ${proc.exitCode}`);
    }
    try {
      const res = await fetch(`${baseUrl}/`);
      if (res.status === 200) {
        return { baseUrl, proc };
      }
    } catch {
      // Server still booting
    }
    await sleep(120);
  }

  killProcessTree(proc.pid);
  throw new Error(`Timed out waiting for vite preview server at ${baseUrl}`);
}

function createContext({ baseUrl, opts }) {
  let sharedCdp = null;
  let sharedEnv = null;
  let apartmentMissingError = null;
  const openSessions = new Set();
  const ksplatCache = new Map();

  const ctx = {
    baseUrl,
    viewerDir,
    repoRoot,
    narrationScriptPath: DEFAULT_NARRATION_PATH,
    timeoutMs: opts.timeoutMs,
    headless: !opts.headed,

    getKsplatSummary(filePath) {
      if (!fs.existsSync(filePath)) {
        return inspectKsplatFile(filePath); // throws diagnostic missing-file error
      }
      const mtimeMs = fs.statSync(filePath).mtimeMs;
      const cached = ksplatCache.get(filePath);
      if (cached && cached.mtimeMs === mtimeMs) return cached.data;
      const data = inspectKsplatFile(filePath);
      ksplatCache.set(filePath, { mtimeMs, data });
      return data;
    },

    markSessionEnv(envKey) {
      sharedEnv = envKey;
    },

    async openFreshSession(urlPath = '/', sessionOpts = {}) {
      const targetUrl = urlPath.startsWith('http') ? urlPath : `${baseUrl}${urlPath}`;
      const cdp = await launchChromeAndConnect({
        url: targetUrl,
        width: sessionOpts.width || 1280,
        height: sessionOpts.height || 800,
        headless: !opts.headed,
        timeoutMs: Math.min(opts.timeoutMs, 25000)
      });
      openSessions.add(cdp);
      const origClose = cdp.close.bind(cdp);
      cdp.close = async () => {
        openSessions.delete(cdp);
        await origClose();
      };
      return cdp;
    },

    async getSharedSession(envKey = 'myfloor') {
      if (envKey === 'apartment' && apartmentMissingError) {
        throw new Error(apartmentMissingError);
      }

      if (sharedCdp) {
        try {
          await sharedCdp.evalJS('1 + 1', 4000);
        } catch {
          try {
            await sharedCdp.close();
          } catch {
            // ignore
          }
          sharedCdp = null;
          sharedEnv = null;
        }
      }

      if (!sharedCdp) {
        sharedCdp = await ctx.openFreshSession('/');
        await waitForInitialReady(sharedCdp, opts.timeoutMs);
        await enterDigitalTwin(sharedCdp);
        sharedEnv = 'myfloor';
      }

      await resetSessionToCleanWalk(sharedCdp, { ensureCollisionOn: true });

      if (sharedEnv !== envKey) {
        if (envKey === 'apartment') {
          const envs = await discoverEnvironments(sharedCdp);
          const aptBtn = findEnvButton(envs, 'apartment');
          if (!aptBtn) {
            apartmentMissingError = `Space switcher button for 'apartment' not found in .env-switcher. Discovered: ${JSON.stringify(
              envs.map((e) => ({ id: e.id, envKey: e.envKey, label: e.label }))
            )}`;
            throw new Error(apartmentMissingError);
          }
        }
        await switchEnvironment(sharedCdp, envKey, opts.timeoutMs);
        sharedEnv = envKey;
        await resetSessionToCleanWalk(sharedCdp, { ensureCollisionOn: true });
      }

      sharedCdp.clearLogs();
      return sharedCdp;
    },

    async closeSharedSessions() {
      if (sharedCdp) {
        try {
          await sharedCdp.close();
        } catch {
          // ignore
        }
        sharedCdp = null;
        sharedEnv = null;
      }
      for (const s of [...openSessions]) {
        try {
          await s.close();
        } catch {
          // ignore
        }
      }
      openSessions.clear();
    }
  };

  return ctx;
}

async function runWithTimeout(fn, timeoutMs, label) {
  let timer;
  try {
    return await Promise.race([
      fn(),
      new Promise((_, reject) => {
        timer = setTimeout(
          () => reject(new Error(`Test ${label} timed out after ${timeoutMs}ms`)),
          timeoutMs
        );
      })
    ]);
  } finally {
    clearTimeout(timer);
  }
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const validTiers = new Set(['1', '2', '3', '4', 'all']);
  if (!validTiers.has(opts.tier)) {
    console.error(`Invalid --tier=${opts.tier}. Expected 1|2|3|4|all`);
    process.exit(1);
  }

  let serverProc = null;
  let baseUrl = opts.baseUrl;
  let ctx = null;

  const suiteStart = Date.now();
  const results = [];

  try {
    if (!baseUrl) {
      const started = await startPreviewServer(viewerDir);
      baseUrl = started.baseUrl;
      serverProc = started.proc;
    }

    ctx = createContext({ baseUrl, opts });

    const tierGroups = [
      { tier: 1, name: 'Tier 1: Feature Coverage', tests: getTier1Tests(ctx) },
      { tier: 2, name: 'Tier 2: Boundary & Corner Cases', tests: getTier2Tests(ctx) },
      { tier: 3, name: 'Tier 3: Cross-Feature Combinations', tests: getTier3Tests(ctx) },
      { tier: 4, name: 'Tier 4: Real-World Scenarios', tests: getTier4Tests(ctx) }
    ].filter((g) => opts.tier === 'all' || String(g.tier) === opts.tier);

    for (const group of tierGroups) {
      const selected = opts.filter
        ? group.tests.filter(
            (t) =>
              t.id.toLowerCase().includes(opts.filter) ||
              t.title.toLowerCase().includes(opts.filter) ||
              t.feature.toLowerCase().includes(opts.filter)
          )
        : group.tests;

      if (selected.length === 0) continue;

      if (!opts.json) {
        console.log(`\n=== ${group.name} (${selected.length} tests) ===`);
      }

      for (const t of selected) {
        const t0 = Date.now();
        const perTestTimeout =
          t.id === 'T1-F3-01' || t.id === 'T4-06' || group.tier === 4
            ? Math.max(opts.timeoutMs * 2, 120000)
            : Math.max(opts.timeoutMs + 15000, 60000);
        try {
          await runWithTimeout(() => t.run(ctx), perTestTimeout, t.id);
          const durationMs = Date.now() - t0;
          results.push({ id: t.id, tier: group.tier, feature: t.feature, title: t.title, status: 'PASS', durationMs });
          if (!opts.json) {
            console.log(`  [PASS] ${t.id} (${t.feature}) ${t.title} [${durationMs}ms]`);
          }
        } catch (err) {
          const durationMs = Date.now() - t0;
          const error = err?.message || String(err);
          results.push({
            id: t.id,
            tier: group.tier,
            feature: t.feature,
            title: t.title,
            status: 'FAIL',
            durationMs,
            error
          });
          if (!opts.json) {
            console.log(`  [FAIL] ${t.id} (${t.feature}) ${t.title} [${durationMs}ms]`);
            console.log(`         -> ${error}`);
          }
        }
      }
    }
  } finally {
    if (ctx) {
      await ctx.closeSharedSessions();
    }
    if (serverProc?.pid) {
      killProcessTree(serverProc.pid);
    }
  }

  const passed = results.filter((r) => r.status === 'PASS').length;
  const failed = results.filter((r) => r.status === 'FAIL').length;
  const total = results.length;
  const durationMs = Date.now() - suiteStart;

  const tierSummary = {};
  for (const r of results) {
    if (!tierSummary[r.tier]) tierSummary[r.tier] = { passed: 0, failed: 0, total: 0 };
    tierSummary[r.tier].total++;
    if (r.status === 'PASS') tierSummary[r.tier].passed++;
    else tierSummary[r.tier].failed++;
  }

  if (opts.json) {
    console.log(
      JSON.stringify(
        {
          baseUrl,
          total,
          passed,
          failed,
          skipped: 0,
          durationMs,
          tiers: tierSummary,
          results
        },
        null,
        2
      )
    );
  } else {
    console.log('\n============================================================');
    console.log(`E2E SUMMARY: ${passed}/${total} PASSED, ${failed} FAILED (${(durationMs / 1000).toFixed(1)}s)`);
    for (const [tierNum, s] of Object.entries(tierSummary)) {
      console.log(`  Tier ${tierNum}: ${s.passed}/${s.total} passed, ${s.failed} failed`);
    }
    console.log('============================================================\n');
  }

  if (total === 0 || failed > 0) {
    process.exit(1);
  }
  process.exit(0);
}

main().catch((err) => {
  console.error('Fatal E2E runner error:', err);
  process.exit(1);
});
