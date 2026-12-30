#!/usr/bin/env node
/**
 * The anatomy view's parts (WP-ANATOMY stage 1, FEAT-439; docs/engine/people/anatomy-view.md): BodyParts3D 4.0's
 * skeleton and muscles (CC BY 4.0, © The Database Center for Life Science) fetched into the git-ignored
 * local-assets/anatomy/ and cut to game sizes, never committed (CC BY is local-only in this repo: the user's decision of
 * 2026-12-25, docs/engine/free-asset-sources.md). The numbers: src/files/rules/anatomy.json (source, pick, rungs,
 * landmarks).
 *
 *  1. downloads (resumable: a part-fetched file goes on from where it stopped; a whole one is kept) the IS-A tree's
 *     element list, its names and its meshes' zip (~143 MB) into local-assets/anatomy/src/;
 *  2. picks the bones (bone organ) and the muscles (muscle organ and the big muscles' zones and heads), less the head's
 *     small muscles and the inner ones (rules pick); organs, vessels and nerves are left out; any part under a licence
 *     the project refuses (NC, ND) too (none in BodyParts3D: every part CC BY 4.0);
 *  3. reads each part's OBJ (mm, z up, y back) into m and the figure's axes (x his left, y up, z forward), finds the
 *     source's joints from its bones (operator/anatomyFit.js landmarksOf) and each part's side from where it lies;
 *  4. cuts each part down per rung (objects/decimate.js, as scripts/bakeIctFar.mjs does): the rung's budget for the
 *     bones and for the muscles shared by their own triangles; normals from the cut mesh;
 *  5. writes local-assets/anatomy/index.json (each part's id, name, group, side, licence, centre and ranges; the joints;
 *     the source and its credit), close.bin and mid.bin (operator/anatomyFit.js encodeRung) and LICENSE.txt.
 *
 *   node scripts/fetchAnatomy.mjs                 fetch what is missing, then bake both rungs
 *   node scripts/fetchAnatomy.mjs --sample 12     bake only the first 12 parts of each kind (and the joints' bones)
 *   node scripts/fetchAnatomy.mjs --fetch-only    only the downloads
 *   node scripts/fetchAnatomy.mjs --out <dir>     another folder (default rules source.out)
 *
 * human.html reads the folder (src/operator/anatomyLayers.js loadAnatomy) through the dev server.
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { readZip } from '../src/objects/sources/zip.js';
import { decimate } from '../src/objects/decimate.js';
import { encodeRung, landmarksOf, landmarksComplete, refusedLicence } from '../src/operator/anatomyFit.js';
import RULES from '../src/files/rules/anatomy.json' with { type: 'json' };

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const UA = { 'User-Agent': 'moge-anatomy-fetch' };

/** A file fetched to `to`, going on from what is there (HTTP Range); a whole one is kept. → its size. */
export async function fetchResumable(url, to, { log = console.log, fetchFn = fetch } = {}) {
  fs.mkdirSync(path.dirname(to), { recursive: true });
  const have = fs.existsSync(to) ? fs.statSync(to).size : 0;
  const head = await fetchFn(url, { method: 'HEAD', headers: UA });
  if (!head.ok) throw new Error(`${head.status} ${url}`);
  const total = Number(head.headers.get('content-length')) || 0;
  if (total && have === total) return have;
  if (total && have > total) fs.rmSync(to);
  const from = total && have < total ? have : 0;
  log(`  ${path.basename(to)}: ${from ? `going on from ${(from / 1e6).toFixed(1)} MB of ` : ''}${(total / 1e6).toFixed(1)} MB`);
  const r = await fetchFn(url, { headers: { ...UA, ...(from ? { Range: `bytes=${from}-` } : {}) } });
  if (!r.ok) throw new Error(`${r.status} ${url}`);
  // (a server that ignores the range sends it all: written afresh)
  const append = from && r.status === 206;
  const fd = fs.openSync(to, append ? 'a' : 'w');
  try {
    const reader = r.body.getReader();
    let got = append ? from : 0, shown = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      fs.writeSync(fd, value);
      got += value.length;
      if (got - shown > 20e6) (shown = got), log(`    ${(got / 1e6).toFixed(0)} MB`);
    }
  } finally {
    fs.closeSync(fd);
  }
  const size = fs.statSync(to).size;
  if (total && size !== total) throw new Error(`${path.basename(to)}: ${size} of ${total} bytes (run again to go on)`);
  return size;
}

/** isa_element_parts.txt → Map concept → Set of element ids, and the concepts' names. */
export function parseElements(text) {
  const of = new Map(), names = new Map();
  for (const line of text.split(/\r?\n/).slice(1)) {
    const [c, name, el] = line.split('\t');
    if (!c || !el) continue;
    if (!of.has(c)) of.set(c, new Set());
    of.get(c).add(el.trim());
    names.set(c, name);
  }
  return { of, names };
}

/** The parts to bake: { id, kind, group } for every element picked (rules pick), muscles' groups by concept. */
export function pickParts(E, rules = RULES) {
  const P = rules.pick;
  const union = (list) => {
    const s = new Set();
    for (const c of list) for (const x of E.of.get(c) ?? []) s.add(x);
    return s;
  };
  const bones = union(P.bone), muscles = union(P.muscle), skip = union(P.skipMuscle);
  const out = [];
  for (const id of [...bones].sort()) out.push({ id, kind: 'bone' });
  for (const id of [...muscles].sort()) {
    if (bones.has(id) || skip.has(id)) continue;
    const g = P.muscleGroups.find(([c]) => E.of.get(c)?.has(id));
    out.push({ id, kind: 'muscle', group: g ? g[1] : null });
  }
  return out;
}

/** An OBJ of BodyParts3D → { name, fma, pos (m, the figure's axes), idx }. Polygons fanned. */
export function parseBp3dObj(text) {
  const name = /English name\s*:\s*(.*)/.exec(text)?.[1]?.trim() ?? '';
  const fma = /Concept ID\s*:\s*(\S+)/.exec(text)?.[1] ?? '';
  const pos = [], idx = [];
  for (const line of text.split(/\r?\n/)) {
    if (line.startsWith('v ')) {
      const [, x, y, z] = line.trim().split(/\s+/).map(Number);
      // (mm → m; x his left, z up → y, y back → −z forward)
      pos.push(x / 1000, z / 1000, -y / 1000);
    } else if (line.startsWith('f ')) {
      const f = line.trim().split(/\s+/).slice(1).map((s) => parseInt(s, 10) - 1);
      for (let i = 1; i + 1 < f.length; i++) idx.push(f[0], f[i], f[i + 1]);
    }
  }
  return { name, fma, pos: Float32Array.from(pos), idx: Uint32Array.from(idx) };
}

/** A part's group: a bone's by its name (rules boneGroups), a muscle's by its concept, else its name, else 'trunk'. */
export function groupOf(part, rules = RULES) {
  const list = part.kind === 'bone' ? rules.pick.boneGroups : rules.pick.muscleNames;
  if (part.kind === 'muscle' && part.group) return part.group;
  const hit = list.find(([re]) => new RegExp(re, 'i').test(part.name));
  return hit ? hit[1] : part.kind === 'bone' ? 'skeleton' : 'trunk';
}

/** Flat normals summed to the vertices (area-weighted), unit. */
export function vertexNormals(pos, idx) {
  const n = new Float32Array(pos.length);
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3;
    const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2];
    const vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2];
    const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
    for (const o of [a, b, c]) (n[o] += x), (n[o + 1] += y), (n[o + 2] += z);
  }
  for (let i = 0; i < n.length; i += 3) {
    const l = Math.hypot(n[i], n[i + 1], n[i + 2]) || 1;
    n[i] /= l;
    n[i + 1] /= l;
    n[i + 2] /= l;
  }
  return n;
}

/** A mesh's unused vertices dropped. */
function compact(pos, idx) {
  const map = new Int32Array(pos.length / 3).fill(-1);
  const P = [];
  const I = new Uint32Array(idx.length);
  for (let i = 0; i < idx.length; i++) {
    const v = idx[i];
    if (map[v] < 0) (map[v] = P.length / 3), P.push(pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]);
    I[i] = map[v];
  }
  return { pos: Float32Array.from(P), idx: I };
}

/** The vertices at one place made one (the source repeats them: decimate would take each copy for a seam and stop). */
export function weld(pos, idx, eps = 1e-6) {
  const at = new Map(), map = new Int32Array(pos.length / 3), P = [];
  for (let v = 0; v < map.length; v++) {
    const k = `${Math.round(pos[v * 3] / eps)},${Math.round(pos[v * 3 + 1] / eps)},${Math.round(pos[v * 3 + 2] / eps)}`;
    let j = at.get(k);
    if (j == null) at.set(k, (j = P.length / 3)), P.push(pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]);
    map[v] = j;
  }
  const I = [];
  for (let t = 0; t < idx.length; t += 3) {
    const a = map[idx[t]], b = map[idx[t + 1]], c = map[idx[t + 2]];
    if (a !== b && b !== c && a !== c) I.push(a, b, c);
  }
  return { pos: Float32Array.from(P), idx: Uint32Array.from(I) };
}

/** A part cut to about `faces` triangles (objects/decimate.js), compacted, with normals. */
export function cutPart(part, faces) {
  const W = weld(part.pos, part.idx);
  const nt = W.idx.length / 3;
  let M = W;
  part = W;
  if (nt > faces) M = decimate({ pos: part.pos, idx: part.idx, reg: new Uint8Array(nt), uv: null, col: null }, { faces });
  const C = compact(M.pos, M.idx);
  return { ...C, nrm: vertexNormals(C.pos, C.idx) };
}

/** A mesh's surface (m²). */
export function areaOf(pos, idx) {
  let A = 0;
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3;
    const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2];
    const vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2];
    A += Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) / 2;
  }
  return A;
}

/** The triangles each part gets on a rung: its surface's share of its kind's budget, at least the rung's min, at most its own. */
export function budgets(parts, rung) {
  const area = parts.map((p) => p.area ?? areaOf(p.pos, p.idx));
  const total = { bone: 0, muscle: 0 };
  parts.forEach((p, i) => (total[p.kind] += area[i]));
  return parts.map((p, i) => {
    const nt = p.idx.length / 3;
    return Math.min(nt, Math.max(rung.min, Math.round((area[i] * rung[p.kind]) / (total[p.kind] || 1))));
  });
}

/** The bake: the source's parts (read and picked) → { index, bins: { rung: bytes } }. */
export function bakeAnatomy(parts, rules = RULES, { log = () => {} } = {}) {
  const lm = landmarksOf(parts.filter((p) => p.kind === 'bone'), rules);
  const miss = landmarksComplete(lm);
  if (miss.length) throw new Error('the source lacks the joints ' + miss.join(', '));
  const x0 = (lm.L.hip[0] + lm.R.hip[0]) / 2;
  const meta = parts.map((p) => {
    const n = p.pos.length / 3, c = [0, 0, 0], mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) {
      const v = p.pos[i * 3 + k];
      c[k] += v / n;
      mn[k] = Math.min(mn[k], v);
      mx[k] = Math.max(mx[k], v);
    }
    const side = c[0] - x0 > rules.pick.sideAt ? 'L' : c[0] - x0 < -rules.pick.sideAt ? 'R' : 'C';
    return { id: p.id, fma: p.fma, name: p.name, kind: p.kind, group: groupOf(p, rules), side, licence: p.licence, centre: c.map((v) => +v.toFixed(4)), size: +Math.max(mx[0] - mn[0], mx[1] - mn[1], mx[2] - mn[2]).toFixed(4), rungs: {} };
  });
  const bins = {}, rungs = {};
  for (const [name, R] of Object.entries(rules.rungs)) {
    if (name === 'about') continue;
    const B = budgets(parts, R);
    const cut = parts.map((p, i) => {
      if (i % 25 === 0) log(`  ${name}: ${i} / ${parts.length}`);
      return cutPart(p, B[i]);
    });
    const E = encodeRung(cut);
    E.ranges.forEach((r, i) => (meta[i].rungs[name] = r));
    bins[name] = E.bytes;
    rungs[name] = { file: `${name}.bin`, bytes: E.bytes.length, layout: E.layout, within: R.within };
    log(`  ${name}: ${E.layout.nv} vertices, ${E.layout.nt} triangles, ${(E.bytes.length / 1e6).toFixed(2)} MB`);
  }
  const S = rules.source;
  const index = {
    format: 'fireSim.anatomy',
    version: 1,
    about: 'The anatomy view\'s parts (WP-ANATOMY, FEAT-439): written by scripts/fetchAnatomy.mjs, read by src/operator/anatomyLayers.js. Local-only (CC BY 4.0: not committed). Positions m, the figure\'s axes (x his left, y up, z forward), the source\'s own frame; landmarks its joints.',
    source: { name: S.name, version: S.version, url: S.base, licenceUrl: S.licenceUrl },
    licence: S.licence,
    credit: S.credit,
    made: new Date().toISOString().slice(0, 10),
    landmarks: lm,
    rungs,
    parts: meta,
  };
  return { index, bins };
}

/** The parts read from the zip (picked: rules pick), each { id, kind, group, name, fma, licence, pos, idx }. */
async function readParts(srcDir, { sample = 0, log = console.log } = {}) {
  const S = RULES.source;
  const E = parseElements(fs.readFileSync(path.join(srcDir, S.files.elements), 'utf8'));
  const picked = pickParts(E);
  const zip = readZip(fs.readFileSync(path.join(srcDir, S.files.meshes)), { inflate: (d) => zlib.inflateRawSync(d) });
  const byId = new Map(zip.entries.filter((e) => !e.dir).map((e) => [path.basename(e.name, '.obj'), e]));
  const skipNames = new RegExp(RULES.pick.skipNames, 'i');
  // (the joints' bones always read, a sample or not)
  const jointBone = new RegExp([...Object.values(RULES.landmarks.sided), ...Object.values(RULES.landmarks.middle)].map((s) => s.part.replaceAll('{side}', '(left|right)')).join('|'), 'i');
  const out = [];
  const count = { bone: 0, muscle: 0 };
  for (const p of picked) {
    const e = byId.get(p.id);
    if (!e) continue;
    const O = parseBp3dObj(new TextDecoder().decode(await zip.read(e.name)));
    if (!O.idx.length) continue;
    if (p.kind === 'muscle' && skipNames.test(O.name)) continue;
    const isJoint = p.kind === 'bone' && jointBone.test(O.name);
    if (sample && count[p.kind] >= sample && !isJoint) continue;
    let mn = Infinity, mx = -Infinity, sz = 0;
    for (let k = 0; k < 3; k++) {
      mn = Infinity;
      mx = -Infinity;
      for (let i = k; i < O.pos.length; i += 3) (mn = Math.min(mn, O.pos[i])), (mx = Math.max(mx, O.pos[i]));
      sz = Math.max(sz, mx - mn);
    }
    if (sz < RULES.pick.minSize && !isJoint) continue;
    const licence = S.licence;
    if (refusedLicence(licence)) continue;
    count[p.kind]++;
    out.push({ ...p, ...O, licence });
  }
  log(`  read ${count.bone} bones, ${count.muscle} muscles (of ${picked.length} picked elements)`);
  return out;
}

const LICENCE_TXT = (S) => `The anatomy view's parts (WP-ANATOMY, FEAT-439) in this folder are cut from

  ${S.name} ${S.version}: ${S.base}
  ${S.credit}
  Licence: ${S.licence} (${S.licenceUrl}, https://creativecommons.org/licenses/by/4.0/)

Changes: the bones and muscles picked, turned into metres and the engine's axes, decimated to two sizes (close, mid)
by scripts/fetchAnatomy.mjs. Organs, vessels and nerves are left out.

Local-only: this repo keeps CC BY assets out of git (no credits screen; docs/engine/free-asset-sources.md). Do not
commit this folder (local-assets/ is git-ignored). Shown in the editor with its credit (human.html, the Anatomy group).
`;

async function main(argv) {
  const arg = (k) => {
    const i = argv.indexOf(k);
    return i >= 0 ? argv[i + 1] : null;
  };
  const S = RULES.source;
  const out = path.resolve(ROOT, arg('--out') ?? S.out);
  const src = path.join(out, 'src');
  console.log(`BodyParts3D (${S.licence}) → ${path.relative(ROOT, out) || out}`);
  for (const f of Object.values(S.files)) await fetchResumable(S.base + f, path.join(src, f));
  if (argv.includes('--fetch-only')) return;
  const t0 = performance.now();
  const parts = await readParts(src, { sample: Number(arg('--sample')) || 0 });
  const { index, bins } = bakeAnatomy(parts, RULES, { log: console.log });
  for (const [name, bytes] of Object.entries(bins)) fs.writeFileSync(path.join(out, `${name}.bin`), bytes);
  fs.writeFileSync(path.join(out, 'index.json'), JSON.stringify(index));
  fs.writeFileSync(path.join(out, 'LICENSE.txt'), LICENCE_TXT(S));
  console.log(`done: ${index.parts.length} parts (${index.parts.filter((p) => p.kind === 'bone').length} bones, ${index.parts.filter((p) => p.kind === 'muscle').length} muscles), ${Math.round((performance.now() - t0) / 1000)} s`);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  main(process.argv.slice(2)).catch((e) => {
    console.error(e.message ?? e);
    process.exit(1);
  });
}
