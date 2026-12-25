#!/usr/bin/env node
/**
 * The look bench shot (AAA roadmap A0; docs/engine/rendering/look-bench.md): every shot of src/files/rules/lookBench.json
 * at each of its quality tiers, opened in a headless browser (index.html?bench=<shot>&tier=<tier>: render/lookBench.js,
 * ui/lookBench.js), waited for till the page says it is settled (window.lookBench.ready), and its view saved as
 * bench/<date>-<label>/<shot>-<tier>.png with run.json beside them; bench/index.json lists the runs (the pictures stay out
 * of git: .gitignore). Shoot before and after a roadmap step, then compare two runs: tools/lookBench.html.
 *
 *   node scripts/lookBench.mjs --label before-A3        every shot at every tier
 *        [--only teaser-land,rig-face]  [--group teaser|rig|outdoor|indoor]  [--tiers high,low]
 *        [--url http://localhost:5173]  a dev server already running (else one is started on a free port: Vite)
 *        [--browser <path to msedge.exe or chrome>]  [--gpu]  (the machine's GPU; else software WebGL, as the thumbs)
 *        [--out bench]  [--date 2026-12-24]
 *        [--webgpu]  the WebGPU path (?gpu=webgpu, render/gpuPath.js; FEAT-332): implies --gpu; each picture's run.json
 *                    entry says which renderer drew it (WebGL2 where the browser had no WebGPU)
 *        [--tone aces,agx,neutral | all]  the tone curves compared (FEAT-371; ?tone=, render/toneCurve.js): one run per
 *                    curve, bench/<date>-<label>-<curve>/, each in the same browser; without --only or --group the
 *                    rules' toneSet shots (the fire, the face, the sky, the pasture, the snow), without --tiers its tiers
 *   node scripts/lookBench.mjs --dry [--label x] [...]   print the links it would open and the files it would write
 *   node scripts/lookBench.mjs --help
 *
 * The browser: as scripts/objectThumbs.mjs (Edge or Chrome headless, a fresh profile, closed and removed at the end).
 * A shot that does not settle (its rules' settle.timeoutSec) or fails is skipped and listed in run.json.
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { BENCH, benchUrl, shotTiers } from '../src/render/lookBench.js';
import { TONE_CURVES } from '../src/render/toneCurve.js';

export const ROOT = fileURLToPath(new URL('../', import.meta.url));
const DEFAULT_URL = 'http://localhost:5173';

/** The command line → { label, only, group, tiers, url, browser, gpu, webgpu, tone, out, date, dry, help }. */
export function parseArgs(argv) {
  const o = { label: null, only: null, group: null, tiers: null, url: null, browser: null, gpu: false, webgpu: false, tone: null, out: 'bench', date: null, dry: false, help: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const val = () => {
      const v = argv[++i];
      if (v == null || v.startsWith('--')) throw new Error(`${a} needs a value`);
      return v;
    };
    const list = () => val().split(',').map((s) => s.trim()).filter(Boolean);
    if (a === '--label') o.label = val();
    else if (a === '--only') o.only = list();
    else if (a === '--group') o.group = val();
    else if (a === '--tiers') o.tiers = list();
    else if (a === '--url') o.url = val().replace(/\/+$/, '');
    else if (a === '--browser') o.browser = val();
    else if (a === '--gpu') o.gpu = true;
    else if (a === '--webgpu') o.webgpu = o.gpu = true;
    else if (a === '--tone') {
      const L = list();
      o.tone = L.includes('all') ? [...TONE_CURVES] : L;
      for (const c of o.tone) if (!TONE_CURVES.includes(c)) throw new Error(`--tone: no curve "${c}" (${TONE_CURVES.join(', ')}, all)`);
    }
    else if (a === '--out') o.out = val();
    else if (a === '--date') o.date = val();
    else if (a === '--dry' || a === '--list') o.dry = true;
    else if (a === '--help' || a === '-h') o.help = true;
    else throw new Error(`Unknown argument ${a}`);
  }
  if (o.label != null && !/^[\w.-]+$/.test(o.label)) throw new Error('--label: letters, digits, - _ . only');
  if (o.date != null && !/^\d{4}-\d{2}-\d{2}$/.test(o.date)) throw new Error('--date: yyyy-mm-dd');
  if (!o.label && !o.dry && !o.help) throw new Error('--label <name> (e.g. before-A3) is needed');
  return o;
}

/** Today as yyyy-mm-dd (local). */
export const today = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** A run's folder name: <date>-<label>. */
export const runDir = (date, label) => `${date}-${label}`;

/**
 * What a run shoots: [{ shot, tier, url, file }] in the rules' order, shot by shot. Throws on an unknown shot, group or
 * tier asked for. o.toneCurve: one curve's run (?tone=; each picture's tone), the rules' toneSet shots and tiers where
 * o names none.
 */
export function planRun(o, rules = BENCH) {
  if (o.toneCurve) {
    const T = rules.toneSet ?? {};
    o = { ...o, only: o.only ?? (o.group ? null : T.shots ?? null), tiers: o.tiers ?? T.tiers ?? null };
  }
  const ids = new Set(rules.shots.map((s) => s.id));
  for (const id of o.only ?? []) if (!ids.has(id)) throw new Error(`no shot "${id}" (${[...ids].join(', ')})`);
  const groups = new Set(rules.shots.map((s) => s.group));
  if (o.group && !groups.has(o.group)) throw new Error(`no group "${o.group}" (${[...groups].join(', ')})`);
  for (const t of o.tiers ?? []) if (!rules.tiers.includes(t)) throw new Error(`no tier "${t}" (${rules.tiers.join(', ')})`);
  const out = [];
  for (const s of rules.shots) {
    if (o.only && !o.only.includes(s.id)) continue;
    if (o.group && s.group !== o.group) continue;
    for (const tier of shotTiers(s, rules)) {
      if (o.tiers && !o.tiers.includes(tier)) continue;
      const extra = { ...(o.webgpu ? { gpu: 'webgpu' } : {}), ...(o.toneCurve ? { tone: o.toneCurve } : {}) };
      out.push({ shot: s.id, group: s.group, tier, url: benchUrl(o.url ?? DEFAULT_URL, s, tier, extra), file: `${s.id}-${tier}.png`, ...(o.toneCurve ? { tone: o.toneCurve } : {}) });
    }
  }
  return out;
}

/**
 * The runs one command makes: [{ label, tone, todo }]: one, or with --tone one per curve, labelled <label>-<curve>.
 */
export function planRuns(o, rules = BENCH) {
  if (!o.tone?.length) return [{ label: o.label, tone: null, todo: planRun(o, rules) }];
  return o.tone.map((c) => ({ label: `${o.label ?? 'dry'}-${c}`, tone: c, todo: planRun({ ...o, toneCurve: c }, rules) }));
}

/** The runs' index (bench/index.json) with this run in it (the same folder again: replaced). */
export function indexWith(index, run) {
  const runs = (index?.runs ?? []).filter((r) => r.dir !== run.dir);
  runs.push(run);
  runs.sort((a, b) => (a.dir < b.dir ? -1 : a.dir > b.dir ? 1 : 0));
  return { format: 'fireSim.lookBench', version: 1, runs };
}

const commit = () => {
  try {
    return execFileSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: ROOT, encoding: 'utf8' }).trim();
  } catch {
    return null;
  }
};

const write = (p, v) => fs.writeFileSync(p, JSON.stringify(v, null, 1).replace(/\n/g, '\r\n') + '\r\n');

async function shoot(O, todo, dir, log) {
  const T = await import('./objectThumbs.mjs');
  const server = O.url ? null : await T.startServer(await T.freePort());
  const url = O.url ?? server.url;
  const gpuArgs = O.gpu ? (p, port) => T.browserArgs(p, port).filter((a) => !/swiftshader/.test(a)) : T.browserArgs;
  // (WebGPU in a headless browser: asked for by the flag)
  const args = O.webgpu ? (p, port) => [...gpuArgs(p, port), '--enable-unsafe-webgpu'] : gpuArgs;
  const B = await T.startBrowser(T.findBrowser(O.browser), args);
  const stopAll = async () => {
    await B.stop().catch((e) => console.warn('the browser:', e.message));
    await server?.close().catch(() => {});
  };
  process.once('SIGINT', () => stopAll().finally(() => process.exit(130)));
  const shots = [];
  const failed = [];
  const [W, H] = BENCH.size;
  try {
    const tab = await T.openTab(B.base, log);
    await tab.send('Page.enable');
    await tab.send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: false });
    for (const t of todo) {
      const link = t.url.replace(DEFAULT_URL, url);
      await tab.navigate(link);
      let st = null;
      for (let k = 0; k < BENCH.settle.timeoutSec * 2; k++) {
        await T.sleep(500);
        st = await tab.evaluate('window.lookBench ? JSON.parse(JSON.stringify(window.lookBench)) : null', 10e3).catch(() => null);
        if (st?.ready || st?.error) break;
      }
      if (!st?.ready) {
        const why = st?.error ?? `not settled in ${BENCH.settle.timeoutSec} s`;
        failed.push({ shot: t.shot, tier: t.tier, error: why, ...(t.run ? { run: t.run } : {}) });
        log('FAIL', t.shot, t.tier, why);
        continue;
      }
      const r = st.rect;
      const clip = r && r.width > 0 && r.height > 0 ? { clip: { x: r.x, y: r.y, width: r.width, height: r.height, scale: 1 } } : {};
      const pic = await tab.send('Page.captureScreenshot', { format: 'png', ...clip });
      fs.writeFileSync(path.join(t.dir ?? dir, t.file), Buffer.from(pic.result.data, 'base64'));
      // (which renderer drew it: render/gpuPath.js; WebGL2 where WebGPU was asked for and the browser had none)
      const renderer = await tab.evaluate('window.__fs?.view?.gpu?.path ?? null', 10e3).catch(() => null);
      // (the curve it was drawn with: the view's, render/view.js applyTone)
      const tone = t.tone ? await tab.evaluate('window.__fs?.view?.tone?.curve ?? null', 10e3).catch(() => null) : undefined;
      shots.push({ shot: t.shot, group: t.group, tier: t.tier, file: t.file, camera: st.camera, fov: st.fov, renderer, ...(t.tone ? { tone, run: t.run } : {}) });
      log(t.file);
    }
    tab.close();
  } finally {
    await stopAll();
  }
  return { shots, failed };
}

async function main(argv) {
  const O = parseArgs(argv);
  if (O.help) return void console.log(fs.readFileSync(fileURLToPath(import.meta.url), 'utf8').split('*/')[0]);
  const date = O.date ?? today();
  const outRoot = path.resolve(ROOT, O.out);
  // (one run, or one per tone curve: each its folder, shot in the one browser)
  const runs = planRuns(O).map((r) => ({ ...r, dirName: runDir(date, r.label ?? 'dry') }));
  for (const r of runs) {
    r.dir = path.join(outRoot, r.dirName);
    for (const t of r.todo) Object.assign(t, { dir: r.dir, run: r.dirName });
  }
  for (const r of runs) console.log(`look bench: ${r.todo.length} pictures → ${path.relative(ROOT, r.dir)}${r.tone ? ` (tone ${r.tone})` : ''}`);
  if (O.dry) {
    for (const r of runs) for (const t of r.todo) console.log(`  ${t.file.padEnd(28)} ${t.url}`);
    return;
  }
  for (const r of runs) fs.mkdirSync(r.dir, { recursive: true });
  const T0 = Date.now();
  const log = (...a) => console.log(`${((Date.now() - T0) / 1000).toFixed(0).padStart(5)}s`, ...a);
  const { shots, failed } = await shoot(O, runs.flatMap((r) => r.todo), runs[0].dir, log);
  const ip = path.join(outRoot, 'index.json');
  let index = fs.existsSync(ip) ? JSON.parse(fs.readFileSync(ip, 'utf8')) : null;
  let total = 0;
  for (const r of runs) {
    const mine = (x) => !r.tone || x.run === r.dirName;
    const sh = shots.filter(mine), fl = failed.filter(mine);
    total += sh.length;
    const run = { dir: r.dirName, label: r.label, date, commit: commit(), size: BENCH.size, renderer: O.webgpu ? 'webgpu' : 'webgl', ...(r.tone ? { tone: r.tone } : {}), shots: sh.length, failed: fl.length };
    write(path.join(r.dir, 'run.json'), { ...run, pictures: sh, failures: fl });
    index = indexWith(index, run);
    console.log(`look bench: ${sh.length} pictures in ${path.relative(ROOT, r.dir)}${fl.length ? `; ${fl.length} failed:` : ''}`);
    for (const f of fl) console.log(`  ${f.shot} ${f.tier}: ${f.error}`);
  }
  write(ip, index);
  if (!total) process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main(process.argv.slice(2))
    .catch((e) => {
      console.error(`look bench: ${e.message}`);
      process.exitCode = 1;
    })
    .finally(() => setTimeout(() => process.exit(), 200));
}
