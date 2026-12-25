/**
 * The model pipeline (FEAT-330, the AAA plan's A8; docs/engine/rendering/model-pipeline.md): the library's .glb files
 * (public/library/objects/<id>/) optimised in plain JS, written back where they are.
 *
 *   node scripts/optimizeModels.mjs                 every object: rungs made where missing, every file optimised, the report written
 *   node scripts/optimizeModels.mjs --dry           what it would do, measured (nothing written; the report printed)
 *   node scripts/optimizeModels.mjs --only a,b c    those objects only (ids, comma or space separated)
 *   node scripts/optimizeModels.mjs --check         fails (exit 1) where a file it can optimise is not, or a rung is missing
 *   node scripts/optimizeModels.mjs --no-rungs      no detail ladders made
 *
 * For each object: where it has no detail ladder, is of the engine's own files and has at least rules.rungs.minTriangles
 * triangles, its ladder is made by the library's own recipe (objects/library.js saveLod: objects/lodMake.js, decimate.js),
 * from its file as it was; then each of its .glb files the pipeline can take (objects/meshOpt.js glbEligible: the
 * engine's own, unskinned) is optimised (objects/meshOpt.js optimizeGlb: merged vertices, vertex-cache order,
 * quantised attributes). Its entry's file sizes and levels' counts follow, its rev and savedAt kept (the object looks the
 * same); the library's index lists new rung files. The numbers: src/files/rules/modelPipeline.json. The report (sizes,
 * triangles, vertices and cache misses before and after, a model a line): rules.report.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { optimizeGlb, glbEligible, isOptimizedGlb, glbStats, verifyOptimized, drawnInRuns, keptOrderGlb } from '../src/objects/meshOpt.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const LIB = path.join(ROOT, 'public', 'library', 'objects');
export const RULES = JSON.parse(fs.readFileSync(path.join(ROOT, 'src', 'files', 'rules', 'modelPipeline.json'), 'utf8'));

/** Every object's folder: [{ id, dir, entry }]. */
export function libraryEntries(lib = LIB) {
  const out = [];
  const walk = (d) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.name === 'entry.json') {
        const entry = JSON.parse(fs.readFileSync(p, 'utf8'));
        out.push({ id: entry.id, dir: d, entry });
      }
    }
  };
  walk(lib);
  return out.sort((a, b) => String(a.id).localeCompare(String(b.id)));
}

const glbsOf = (O) => (O.entry.files ?? []).map((f) => f.name).filter((n) => /\.glb$/i.test(n) && fs.existsSync(path.join(O.dir, n)));
const mainOf = (O) => (O.entry.main === null ? null : O.entry.main ?? 'object.glb');

/** Does the object need a ladder made (none, its own file, big enough)? → its main file's triangles, or 0. */
export function wantsRungs(O, R = RULES) {
  if (O.entry.lod?.levels?.length) return 0;
  const main = mainOf(O);
  if (!main || !/\.glb$/i.test(main) || !fs.existsSync(path.join(O.dir, main))) return 0;
  const b = new Uint8Array(fs.readFileSync(path.join(O.dir, main)));
  if (glbEligible(b)) return 0;
  const t = glbStats(b).triangles;
  return t >= (R.rungs?.minTriangles ?? Infinity) ? t : 0;
}

/** Its ladder made by the library's recipe (objects/library.js saveLod), in a store in memory. → { lod, files: [{ name, data }] }. */
export async function makeRungs(O, R = RULES) {
  const { ModelStore } = await import('../src/editor/modelStore.js');
  const { saveLod } = await import('../src/objects/library.js');
  const store = new ModelStore();
  await store.save(O.entry, { register: false });
  await store.putFiles(O.id, (O.entry.files ?? []).filter((f) => fs.existsSync(path.join(O.dir, f.name))).map((f) => ({ name: f.name, data: new Uint8Array(fs.readFileSync(path.join(O.dir, f.name))) })));
  const E = await saveLod(store, O.id, { levels: R.rungs.levels, thresholds: R.rungs.thresholds });
  const names = new Set(E.lod.levels.map((l) => l.file));
  const files = (await store.files(O.id)).filter((f) => names.has(f.name)).map((f) => ({ name: f.name, data: new Uint8Array(f.data) }));
  return { lod: E.lod, files };
}

function parseArgs(argv) {
  const o = { dry: false, check: false, rungs: true, only: null };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--dry') o.dry = true;
    else if (a === '--check') o.check = true;
    else if (a === '--no-rungs') o.rungs = false;
    else if (a === '--only') {
      o.only = new Set();
      while (i + 1 < argv.length && !argv[i + 1].startsWith('--')) for (const id of argv[++i].split(',')) id.trim() && o.only.add(id.trim());
    }
  }
  return o;
}

/** --check: → the problems ([] when every file it can take is optimised and every ladder it should make is there). */
export function checkLibrary({ only = null, R = RULES, lib = LIB } = {}) {
  const bad = [];
  for (const O of libraryEntries(lib)) {
    if (only && !only.has(O.id)) continue;
    const kept = (R.keep ?? []).find((k) => O.id.startsWith(k.prefix));
    if (kept) continue;
    for (const n of glbsOf(O)) {
      const b = new Uint8Array(fs.readFileSync(path.join(O.dir, n)));
      if (!glbEligible(b) && !isOptimizedGlb(b)) bad.push(`${O.id}/${n}: not optimised (node scripts/optimizeModels.mjs --only ${O.id})`);
      // (a drawing that takes its main file's triangles in runs: they must be in their order)
      else if (isOptimizedGlb(b) && n === mainOf(O) && drawnInRuns(O.entry) && !keptOrderGlb(b)) bad.push(`${O.id}/${n}: its triangles reordered under its drawing's runs (restore it from before FEAT-330, then node scripts/optimizeModels.mjs --only ${O.id})`);
    }
    if (wantsRungs(O, R)) bad.push(`${O.id}: ${wantsRungs(O, R)} triangles and no detail ladder (node scripts/optimizeModels.mjs --only ${O.id})`);
  }
  return bad;
}

/** The pipeline over the library (or the ids in only). → the report. */
export async function optimizeLibrary({ dry = false, rungs = true, only = null, R = RULES, lib = LIB, log = console.log } = {}) {
  const models = [];
  const total = { before: { bytes: 0, triangles: 0, vertices: 0 }, after: { bytes: 0, triangles: 0, vertices: 0 }, files: 0, optimised: 0, skipped: {}, rungsAdded: 0, rungBytes: 0, rungTriangles: 0 };
  const indexAdds = new Map();
  for (const O of libraryEntries(lib)) {
    if (only && !only.has(O.id)) continue;
    const kept = (R.keep ?? []).find((k) => O.id.startsWith(k.prefix));
    if (kept) { total.skipped[kept.why] = (total.skipped[kept.why] ?? 0) + glbsOf(O).length; continue; }
    const E = O.entry;
    const changed = new Map(); // file name → bytes to write
    let rungLine = null;
    if (rungs && wantsRungs(O, R)) {
      try {
        const t0 = Date.now();
        const made = await makeRungs(O, R);
        for (const f of made.files) changed.set(f.name, f.data);
        E.lod = made.lod;
        for (const f of made.files) if (!E.files.some((q) => q.name === f.name)) E.files.push({ name: f.name, type: 'model/gltf-binary', size: f.data.length });
        indexAdds.set(O.id, made.files.map((f) => f.name));
        rungLine = { levels: made.lod.levels.map((l) => ({ file: l.file, triangles: l.triangles })), ms: Date.now() - t0 };
        total.rungsAdded += made.files.length;
        log(`${O.id}: ladder made (${rungLine.levels.map((l) => `${l.file} ${l.triangles}`).join(', ')}) in ${rungLine.ms} ms`);
      } catch (e) {
        log(`${O.id}: its ladder could not be made: ${e.message}`);
        rungLine = { error: e.message };
      }
    }
    for (const n of glbsOf(O).concat([...changed.keys()].filter((k) => !glbsOf(O).includes(k)))) {
      const fresh = changed.has(n);
      const b = changed.get(n) ?? new Uint8Array(fs.readFileSync(path.join(O.dir, n)));
      // (its main file's triangles kept in their order where its drawing takes them in runs: WP-FIX5)
      const keepOrder = n === mainOf(O) && drawnInRuns(E);
      const r = optimizeGlb(b, R, { keepOrder });
      // (read back as it was, or kept as it was)
      const wrong = r.skipped ? [] : verifyOptimized(b, r.bytes, r.map, R, { keepOrder });
      if (wrong.length) (log(`${O.id}/${n}: kept as it was: ${wrong.join('; ')}`), (r.skipped = 'read back differently'));
      total.files++;
      if (r.skipped) {
        total.skipped[r.skipped] = (total.skipped[r.skipped] ?? 0) + 1;
        const s = glbStats(b);
        if (fresh) (total.rungBytes += s.bytes), (total.rungTriangles += s.triangles);
        else for (const k of ['bytes', 'triangles', 'vertices']) (total.before[k] += s[k]), (total.after[k] += s[k]);
        if (fresh) changed.set(n, b);
        continue;
      }
      total.optimised++;
      changed.set(n, r.bytes);
      const before = fresh ? null : r.before;
      if (fresh) (total.rungBytes += r.after.bytes), (total.rungTriangles += r.after.triangles);
      else for (const k of ['bytes', 'triangles', 'vertices']) (total.before[k] += before[k]), (total.after[k] += r.after[k]);
      models.push({ id: O.id, file: n, ...(fresh ? { made: true } : { before }), after: r.after, quant: r.quant });
      const f = E.files.find((q) => q.name === n);
      if (f) f.size = r.bytes.length;
      const L = E.lod?.levels?.find((l) => l.file === n);
      if (L) L.vertices = r.after.vertices;
    }
    if (rungLine) models.push({ id: O.id, rungs: rungLine });
    if (!dry && changed.size) {
      for (const [n, data] of changed) fs.writeFileSync(path.join(O.dir, n), data);
      const raw = fs.readFileSync(path.join(O.dir, 'entry.json'), 'utf8');
      fs.writeFileSync(path.join(O.dir, 'entry.json'), asWritten(raw, E));
    }
  }
  if (!dry && indexAdds.size) {
    const ip = path.join(lib, 'index.json');
    const raw = fs.readFileSync(ip, 'utf8');
    const I = JSON.parse(raw);
    for (const it of I.items ?? []) if (indexAdds.has(it.id)) it.files = [...new Set([...(it.files ?? []), ...indexAdds.get(it.id)])];
    fs.writeFileSync(ip, asWritten(raw, I));
  }
  const saved = total.before.bytes - total.after.bytes - total.rungBytes;
  const report = {
    _: 'The model pipeline\'s last run over the library (FEAT-330; scripts/optimizeModels.mjs, docs/engine/rendering/model-pipeline.md). bytes, triangles, vertices: the .glb files\' own; acmr: average vertex-cache misses a triangle (a 16-entry FIFO). A file of a ladder made by this run has no before (made: true); total.before/after count the files that were there, total.rung* the files made; the library\'s change: after - before + rungBytes.',
    rules: R.version,
    total: { ...total, saved, savedShare: total.before.bytes ? Math.round((saved / total.before.bytes) * 1000) / 1000 : 0 },
    textures: TEXTURE_PLAN,
    models,
  };
  if (!dry && R.report && !only) fs.writeFileSync(path.join(ROOT, R.report), (JSON.stringify(report, null, 1) + '\n').replace(/\n/g, '\r\n'));
  return report;
}

/** A json written as the file it replaces was (compact or indented, its indent, its line ends, its last newline). */
export function asWritten(raw, value) {
  const eol = raw.includes('\r\n') ? '\r\n' : '\n';
  const m = /^[{[]\r?\n([ \t]+)/.exec(raw);
  const text = m ? JSON.stringify(value, null, m[1]) : JSON.stringify(value);
  return (text + (/\r?\n$/.test(raw) ? '\n' : '')).replace(/\n/g, eol);
}

/** What the textures get (written into the report: no encoder in plain JS in the repo, so no image is re-encoded here). */
export const TEXTURE_PLAN = {
  now: 'The scanned sets (assets/textures/<layer>/) are 1K in the repo (albedo, nh) and 512 (arm), JPEG; a tier takes the rung its tex asks for (render/pbrScans.js scanRung), only 1K exists, so every tier reads the 1K files as before. The textures inside the library\'s .glb files are kept as they are.',
  plan: 'No image is re-encoded: the repo has no WebP or JPEG encoder in plain JS (the thumbnails are made by a browser). To add 2K/4K or WebP: fetch the set again at that size with scripts/fetch-textures.mjs and encode it in a browser page (canvas.toBlob(\'image/webp\'), as the thumbnails are made), write it as <map>-2k.webp beside the 1K files and list it under the layer\'s rungs in assets/textures/manifest.json ({ "2048": { "albedo": "albedo-2k.webp", … } }); pbrScans.js then gives it to the tiers whose tex is that size, WebP where the browser decodes it.',
};

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const A = parseArgs(process.argv.slice(2));
  if (A.check) {
    const bad = checkLibrary({ only: A.only });
    for (const b of bad) console.log(b);
    console.log(bad.length ? `${bad.length} problem(s)` : 'every model optimised');
    process.exit(bad.length ? 1 : 0);
  }
  const r = await optimizeLibrary({ dry: A.dry, rungs: A.rungs, only: A.only });
  const T = r.total;
  const mb = (x) => (x / 1048576).toFixed(1) + ' MB';
  console.log(`${A.dry ? '(dry) ' : ''}${T.files} files, ${T.optimised} optimised; ${mb(T.before.bytes)} → ${mb(T.after.bytes)} (${mb(T.saved)} saved, ${Math.round(T.savedShare * 100)} %; the rungs made: ${T.rungsAdded} files, ${mb(T.rungBytes)}, ${T.rungTriangles} triangles, counted in what is saved); triangles ${T.before.triangles} → ${T.after.triangles}, vertices ${T.before.vertices} → ${T.after.vertices}`);
  console.log('skipped:', JSON.stringify(T.skipped));
}
