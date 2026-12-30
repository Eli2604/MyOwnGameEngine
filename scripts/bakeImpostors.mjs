#!/usr/bin/env node
/**
 * The far trees' octahedral impostors baked (FEAT-333, AAA roadmap A9; WP-IMPOSTORS): for every kind and age class of
 * src/files/rules/crowns.json `impostor` (render/impostors.js bakePlan), the tree grown and drawn by its near rung in a
 * headless browser's page (tools/impostorBake.html: render/trees.js with its own leaf card, frames × frames views over
 * the upper hemisphere) and, for each of `impostor.bakeSets` (12 × 12 and 8 × 8 frames), two atlases written to
 * assets/impostors/: <kind>-<age>-f<frames>.webp (albedo, its cover in alpha) and <kind>-<age>-f<frames>-n.webp (normal
 * and depth), listed in assets/impostors/manifest.json (version 2: the sets, the quad's size and middle against the
 * tree's height). render/impostors.js ImpostorField reads the manifest (readManifest); a kind with no atlas, or whose
 * pictures are missing, keeps its leaf cards however far. The atlases are pictures of our own procedural trees (no scan).
 *
 *   node scripts/bakeImpostors.mjs                      every kind and age class
 *   node scripts/bakeImpostors.mjs --only oak-grown,pine-old
 *   node scripts/bakeImpostors.mjs --dry                say what it would bake and write, bake nothing (no browser)
 *        [--url http://localhost:5173]  a dev server already running (else one is started on a free port: Vite)
 *        [--browser <path to msedge.exe or chrome>]  [--gpu]  (the machine's GPU; else software WebGL, as the thumbs)
 *
 * The browser: as scripts/objectThumbs.mjs (Edge or Chrome headless, a fresh profile, closed and removed at the end).
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { IMPOSTOR, bakePlan, setFiles } from '../src/render/impostors.js';

export const ROOT = fileURLToPath(new URL('../', import.meta.url));

/** The command line → { only, url, browser, gpu, dry, help }. */
export function parseArgs(argv) {
  const o = { only: null, url: null, browser: null, gpu: false, dry: false, help: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const val = () => {
      const v = argv[++i];
      if (v == null || v.startsWith('--')) throw new Error(`${a} needs a value`);
      return v;
    };
    if (a === '--only') o.only = val().split(',').map((s) => s.trim()).filter(Boolean);
    else if (a === '--url') o.url = val().replace(/\/+$/, '');
    else if (a === '--browser') o.browser = val();
    else if (a === '--gpu') o.gpu = true;
    else if (a === '--dry' || a === '--list') o.dry = true;
    else if (a === '--help' || a === '-h') o.help = true;
    else throw new Error(`Unknown argument ${a}`);
  }
  return o;
}

/** What to bake: bakePlan's entries, only those asked for (an unknown key throws). */
export function planBake(o, plan = bakePlan()) {
  const keys = new Set(plan.map((e) => e.key));
  for (const k of o.only ?? []) if (!keys.has(k)) throw new Error(`no impostor "${k}" (${[...keys].join(', ')})`);
  return o.only ? plan.filter((e) => o.only.includes(e.key)) : plan;
}

/**
 * The manifest with these atlases in it (those baked before kept, a version 1 entry as it was). done: [{ key, sizeK,
 * centreK, sets: [{ frames, cell, albedo, normal }] }] (the files written), or version 1's { key, file, frames, cell, … }.
 */
export function manifestWith(was, done) {
  const atlases = { ...(was?.atlases ?? {}) };
  for (const r of done)
    atlases[r.key] = r.sets
      ? { sizeK: r.sizeK, centreK: r.centreK, sets: r.sets.map((s) => ({ frames: s.frames, cell: s.cell, albedo: s.albedo, normal: s.normal ?? null })) }
      : { file: r.file, frames: r.frames, cell: r.cell, sizeK: r.sizeK, centreK: r.centreK };
  const sorted = Object.fromEntries(Object.keys(atlases).sort().map((k) => [k, atlases[k]]));
  const v2 = Object.values(sorted).some((a) => a.sets);
  return { format: 'fireSim.impostors', version: v2 ? 2 : 1, note: 'Octahedral impostors of the far trees (scripts/bakeImpostors.mjs; render/impostors.js readManifest): per kind and age class a set per frame count, albedo (cover in alpha) and normal-depth (octahedral normal in red and green, depth in blue). Pictures of our own procedural trees.', atlases: sorted };
}

/** A set's two pictures (data URLs from the page) → the files to write: [{ name, data }] and the set as the manifest lists it. */
export function setOut(key, S, parse) {
  const F = setFiles(key, S.frames);
  const out = [];
  const one = (url, name) => {
    if (!url) return null;
    // (webp asked for; a browser that cannot write it gives png: written as it is, the manifest says which)
    const { ext, data } = parse(url);
    const file = name.replace(/\.webp$/, '.' + ext);
    out.push({ name: file, data });
    return file;
  };
  const albedo = one(S.albedo, F.albedo);
  const normal = one(S.normal, F.normal);
  return { files: out, set: { frames: S.frames, cell: S.cell, albedo, normal } };
}

const write = (p, v) => fs.writeFileSync(p, JSON.stringify(v, null, 1).replace(/\n/g, '\r\n') + '\r\n');

async function main(argv) {
  const O = parseArgs(argv);
  if (O.help) return void console.log(fs.readFileSync(fileURLToPath(import.meta.url), 'utf8').split('*/')[0]);
  const todo = planBake(O);
  const dir = path.join(ROOT, IMPOSTOR.dir);
  const SETS = IMPOSTOR.bakeSets ?? [{ frames: IMPOSTOR.frames, cell: IMPOSTOR.cell }];
  console.log(`impostors: ${todo.length} trees × ${SETS.map((S) => `${S.frames} × ${S.frames} frames of ${S.cell} px`).join(' and ')}, albedo and normal-depth each → ${IMPOSTOR.dir}/`);
  if (O.dry) {
    for (const e of todo) console.log(`  ${e.key.padEnd(16)} ${e.kind} ${e.age}: ${e.params.height} m, crown ${e.params.crownRadius} m → ${SETS.map((S) => Object.values(setFiles(e.key, S.frames)).join(', ')).join(', ')}`);
    console.log(`  manifest.json`);
    return;
  }
  const T = await import('./objectThumbs.mjs');
  const server = O.url ? null : await T.startServer(await T.freePort());
  const url = O.url ?? server.url;
  const args = O.gpu ? (p, port) => T.browserArgs(p, port).filter((a) => !/swiftshader/.test(a)) : T.browserArgs;
  const B = await T.startBrowser(T.findBrowser(O.browser), args);
  const stopAll = async () => {
    await B.stop().catch((e) => console.warn('the browser:', e.message));
    await server?.close().catch(() => {});
  };
  process.once('SIGINT', () => stopAll().finally(() => process.exit(130)));
  const T0 = Date.now();
  const log = (...a) => console.log(`${((Date.now() - T0) / 1000).toFixed(0).padStart(5)}s`, ...a);
  const done = [];
  const failed = [];
  fs.mkdirSync(dir, { recursive: true });
  try {
    const tab = await T.openTab(B.base, log);
    const page = `${url}/${IMPOSTOR.page}`;
    for (const e of todo) {
      // (the page afresh for each tree: what the last one built let go)
      await tab.navigate(page);
      let ok = false;
      for (let k = 0; k < IMPOSTOR.pageTimeoutSec * 2 && !ok; k++) {
        await T.sleep(500);
        ok = await tab.evaluate('!!window.impostorBake?.ready', 10e3).catch(() => false);
      }
      if (!ok) throw new Error(`${page}: not ready in ${IMPOSTOR.pageTimeoutSec} s`);
      const r = await tab.evaluate(`window.impostorBake.bake(${JSON.stringify(e)})`, IMPOSTOR.treeTimeoutSec * 1000).catch((err) => ({ error: err.message }));
      if (!r?.sets?.length || r.sets.some((S) => !S.albedo || !S.normal)) {
        failed.push([e.key, r?.error ?? 'no picture']);
        log('FAIL', e.key, r?.error);
        continue;
      }
      const sets = [];
      for (const S of r.sets) {
        const o = setOut(e.key, S, T.parseDataUrl);
        for (const f of o.files) fs.writeFileSync(path.join(dir, f.name), f.data);
        sets.push(o.set);
        log(o.files.map((f) => f.name).join(', '));
      }
      done.push({ key: e.key, sizeK: r.sizeK, centreK: r.centreK, sets });
    }
    tab.close();
  } finally {
    await stopAll();
  }
  const mp = path.join(dir, 'manifest.json');
  const was = fs.existsSync(mp) ? JSON.parse(fs.readFileSync(mp, 'utf8')) : null;
  if (done.length) write(mp, manifestWith(was, done));
  // (a key baked again: its version 1 atlas, <kind>-<age>.webp, no longer listed, removed)
  for (const r of done) {
    const old = was?.atlases?.[r.key]?.file;
    if (old && !r.sets.some((S) => S.albedo === old || S.normal === old) && fs.existsSync(path.join(dir, old))) fs.unlinkSync(path.join(dir, old));
  }
  console.log(`impostors: ${done.length} written${failed.length ? `; ${failed.length} failed:` : ''}`);
  for (const [k, err] of failed) console.log(`  ${k}: ${err}`);
  if (!done.length) process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main(process.argv.slice(2))
    .catch((e) => {
      console.error(`impostors: ${e.message}`);
      process.exitCode = 1;
    })
    .finally(() => setTimeout(() => process.exit(), 200));
}
