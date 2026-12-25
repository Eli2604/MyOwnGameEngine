#!/usr/bin/env node
/**
 * A look-bench shot's scene exported for RayEngine's reference mode (FEAT-331, step 2;
 * docs/engine/rendering/rayengine-reference.md): the shot opened in a headless browser as scripts/lookBench.mjs opens it
 * (index.html?bench=<shot>&tier=<tier>), waited for till it is settled, then its drawn scene written as glTF by three's
 * GLTFExporter (src/render/rayRefScene.js exportFromPage: the materials as plain PBR, the figures in their pose, the
 * shot's camera and the sun, the sky's numbers in the extras), beside its notes (the camera, the sun, the sky, what was
 * left out and why).
 *
 *   node scripts/rayRefExport.mjs --shot pasture [--tier high]   → bench/<run>/ref/pasture-high.gltf and .ref.json
 *        [--only pasture,coast]  several shots   [--run <bench folder>]  (else the latest run of bench/index.json, else
 *        bench/ref-<date>)   [--url http://localhost:5173]  [--browser <exe>]  [--gpu]  [--out bench]
 *   node scripts/rayRefExport.mjs --dry --shot pasture             the links it would open and the files it would write
 *   node scripts/rayRefExport.mjs --help
 *
 * Needs no RayEngine. scripts/rayRef.mjs calls it before rendering when the export is not there yet.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { BENCH, benchUrl, shotOf } from '../src/render/lookBench.js';
import { refFiles } from '../src/render/rayRef.js';

export const ROOT = fileURLToPath(new URL('../', import.meta.url));
const DEFAULT_URL = 'http://localhost:5173';
const SLICE = 4 << 20; // (characters read from the page at once)

/** The command line → { shots, tier, run, url, browser, gpu, out, dry, help } (shared with scripts/rayRef.mjs). */
export function parseArgs(argv, extra = {}) {
  const o = { shots: [], tier: 'high', run: null, url: null, browser: null, gpu: false, out: 'bench', dry: false, help: false, ...Object.fromEntries(Object.values(extra).map((v) => [v.key, v.value])) };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const val = () => {
      const v = argv[++i];
      if (v == null || v.startsWith('--')) throw new Error(`${a} needs a value`);
      return v;
    };
    if (a === '--shot' || a === '--only') o.shots.push(...val().split(',').map((s) => s.trim()).filter(Boolean));
    else if (a === '--tier') o.tier = val();
    else if (a === '--run') o.run = val();
    else if (a === '--url') o.url = val().replace(/\/+$/, '');
    else if (a === '--browser') o.browser = val();
    else if (a === '--gpu') o.gpu = true;
    else if (a === '--out') o.out = val();
    else if (a === '--dry') o.dry = true;
    else if (a === '--help' || a === '-h') o.help = true;
    else if (extra[a]) o[extra[a].key] = extra[a].flag ? true : extra[a].parse ? extra[a].parse(val()) : val();
    else throw new Error(`Unknown argument ${a}`);
  }
  if (o.help) return o;
  if (!o.shots.length) throw new Error('--shot <id> is needed (src/files/rules/lookBench.json)');
  for (const s of o.shots) if (!shotOf(s)) throw new Error(`no shot "${s}" (${BENCH.shots.map((x) => x.id).join(', ')})`);
  if (!BENCH.tiers.includes(o.tier)) throw new Error(`no tier "${o.tier}" (${BENCH.tiers.join(', ')})`);
  if (o.run != null && !/^[\w.-]+$/.test(o.run)) throw new Error('--run: a folder of bench/ (letters, digits, - _ .)');
  return o;
}

const today = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** The run folder the references go in: --run, else the latest of bench/index.json, else ref-<date>. */
export function runFolder(o, root = ROOT) {
  if (o.run) return o.run;
  const ip = path.join(path.resolve(root, o.out), 'index.json');
  const runs = fs.existsSync(ip) ? JSON.parse(fs.readFileSync(ip, 'utf8')).runs ?? [] : [];
  return runs.at(-1)?.dir ?? `ref-${today()}`;
}

/** What an export writes: [{ shot, tier, url, gltf, meta }] (absolute paths in bench/<run>/ref/). */
export function planExport(o, root = ROOT) {
  const dir = path.join(path.resolve(root, o.out), runFolder(o, root), 'ref');
  return o.shots.map((id) => {
    const F = refFiles(id, o.tier);
    return { shot: id, tier: o.tier, url: benchUrl(o.url ?? DEFAULT_URL, shotOf(id), o.tier), dir, gltf: path.join(dir, F.gltf), meta: path.join(dir, F.meta) };
  });
}

const write = (p, v) => fs.writeFileSync(p, JSON.stringify(v, null, 1).replace(/\n/g, '\r\n') + '\r\n');

/** Opens each shot in a headless browser and writes its glTF and notes. → [{ shot, ok, error?, meta? }]. */
export async function exportShots(o, todo, log = console.log) {
  const T = await import('./objectThumbs.mjs');
  const server = o.url ? null : await T.startServer(await T.freePort());
  const url = o.url ?? server.url;
  const args = o.gpu ? (p, port) => T.browserArgs(p, port).filter((a) => !/swiftshader/.test(a)) : T.browserArgs;
  const B = await T.startBrowser(T.findBrowser(o.browser), args);
  const done = [];
  const [W, H] = BENCH.size;
  try {
    const tab = await T.openTab(B.base, log);
    await tab.send('Page.enable');
    await tab.send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: false });
    for (const t of todo) {
      await tab.navigate(t.url.replace(DEFAULT_URL, url));
      let st = null;
      for (let k = 0; k < BENCH.settle.timeoutSec * 2; k++) {
        await T.sleep(500);
        st = await tab.evaluate('window.lookBench ? JSON.parse(JSON.stringify(window.lookBench)) : null', 10e3).catch(() => null);
        if (st?.ready || st?.error) break;
      }
      if (!st?.ready) {
        done.push({ shot: t.shot, ok: false, error: st?.error ?? `not settled in ${BENCH.settle.timeoutSec} s` });
        log('FAIL', t.shot, done.at(-1).error);
        continue;
      }
      try {
        const r = await tab.evaluate("import('/src/render/rayRefScene.js').then((m) => m.exportFromPage())", 600e3);
        if (!r?.length) throw new Error('the page exported nothing');
        let text = '';
        for (let a = 0; a < r.length; a += SLICE) text += await tab.evaluate(`window.__rayRef.gltf.slice(${a}, ${a + SLICE})`, 120e3);
        fs.mkdirSync(t.dir, { recursive: true });
        fs.writeFileSync(t.gltf, text);
        write(t.meta, { ...r.meta, url: t.url, gltf: path.basename(t.gltf), exported: new Date().toISOString() });
        done.push({ shot: t.shot, ok: true, meta: r.meta });
        log(path.basename(t.gltf), `${r.meta.counts.nodes} nodes, ${r.meta.counts.triangles} triangles; left out: ${r.meta.missing.map((m) => `${m.what} ${m.count}`).join(', ') || 'nothing'}`);
      } catch (e) {
        done.push({ shot: t.shot, ok: false, error: e.message });
        log('FAIL', t.shot, e.message);
      }
    }
    tab.close();
  } finally {
    await B.stop().catch((e) => console.warn('the browser:', e.message));
    await server?.close().catch(() => {});
  }
  return done;
}

async function main(argv) {
  const O = parseArgs(argv);
  if (O.help) return void console.log(fs.readFileSync(fileURLToPath(import.meta.url), 'utf8').split('*/')[0]);
  const todo = planExport(O);
  for (const t of todo) console.log(`${t.shot} ${t.tier}: ${t.url}\n  → ${path.relative(ROOT, t.gltf)}`);
  if (O.dry) return;
  const done = await exportShots(O, todo);
  if (!done.some((d) => d.ok)) process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main(process.argv.slice(2))
    .catch((e) => {
      console.error(`rayRefExport: ${e.message}`);
      process.exitCode = 1;
    })
    .finally(() => setTimeout(() => process.exit(), 200));
}
