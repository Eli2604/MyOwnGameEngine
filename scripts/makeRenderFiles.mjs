/**
 * What src/render made in code, three.js geometry by geometry, as library files (WP-L; the code-to-files work,
 * docs/plans/history/code-to-files.md): each object made once from the code that made it (the old source at its revision,
 * fetched from git: scripts/creatureFigures/lib.mjs oldModule), piece by piece in the frame the renderer draws it
 * in, each piece's look the material it was drawn with; the renderer then reads the file (render/fileShapes.js) and
 * the code that made it is gone. One object for one kind of thing: what several renderers made alike is one file.
 *
 * The recipes, a file a source: scripts/renderFiles/<source>.mjs → { source, rev, append (source added to the old
 * module: an export of what it kept to itself), objects: [{ id, name, tags,
 * category, kind, kg, notes, crease (degrees: the normals split at sharper edges; left out, the one whose normals are
 * nearest the code's three.js ones: bestCrease), physics, pieces: (old) → [[name, geometry,
 * material (three.js), sim material]], pivots: (old) → [{ name, at, parts, parent }] (the joints it is posed by), layout:
 * 'row' (a kit of things each drawn on its own about the origin: laid side by side, each on a pivot at its place) }] };
 * old: { mod (the old module), THREE }.
 *
 *   node scripts/makeRenderFiles.mjs                  write them all
 *   node scripts/makeRenderFiles.mjs cityProps        those of one source
 *   node scripts/makeRenderFiles.mjs --check [src]    each stored file's pieces and triangles against the old code
 */
import * as THREE from 'three';
import { readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { oldModule, ROOT } from './creatureFigures/lib.mjs';
import { saveDesign } from '../src/objects/library.js';
import { ModelStore } from '../src/editor/modelStore.js';
import { bakeObject } from '../src/objects/bakedObjects.js';
import { creasedMesh } from '../src/objects/design.js';
import { writeObject } from './devObjects.mjs';
import { readObjectFile } from './objectFileEdit.mjs';

const DIR = join(ROOT, 'scripts', 'renderFiles');

/** Every source's recipes (or the named ones). */
export async function renderRecipes(only = []) {
  const out = [];
  for (const f of (await readdir(DIR)).filter((n) => n.endsWith('.mjs')).sort()) {
    const name = f.replace(/\.mjs$/, '');
    if (only.length && !only.includes(name)) continue;
    out.push({ name, ...(await import(pathToFileURL(join(DIR, f)).href)).default });
  }
  return out;
}

/** An object of a recipe, made from the old code: { mesh, pieces, hitZones, physics }. */
export async function makeRenderObject(src, O) {
  const mod = await oldModule(src.rev, src.source, { siblings: src.siblings ?? [], append: src.append ?? '' });
  let list = await O.pieces({ mod, THREE });
  // (a kit of things each drawn on its own, about the same origin: laid out in a row along x, each piece on a pivot at
  // its place, so the 📦 Objects module shows them side by side; render/fileShapes.js gives each in its pivot's frame)
  let laid = null;
  if (O.layout === 'row') {
    const names = [...new Set(list.map(([n]) => n))];
    const box = new THREE.Box3(), b = new THREE.Box3();
    let x = 0;
    laid = [];
    const dx = new Map();
    for (const n of names) {
      box.makeEmpty();
      for (const [m, geo] of list) if (m === n) (geo.computeBoundingBox(), box.union(b.copy(geo.boundingBox)));
      const w = box.max.x - box.min.x, gap = Math.max(0.02, 0.15 * Math.max(w, box.max.z - box.min.z));
      const d = +(x - box.min.x).toFixed(3);
      dx.set(n, d);
      laid.push({ name: n.toLowerCase().replace(/[^a-z0-9]+/g, '-'), at: [d, 0, 0], parts: [n] });
      x += w + gap;
    }
    list = list.map(([n, geo, ...r]) => [n, geo.clone().translate(dx.get(n), 0, 0), ...r]);
  }
  const root = new THREE.Group();
  const parts = [], material = {};
  for (const [name, geo, mat, sim] of list) {
    const m = new THREE.Mesh(geo, mat);
    root.add(m);
    parts.push([name, m]);
    if (sim) material[name] = sim;
  }
  // (its pivots: O.pivots(old) → [{ name, at, parts, parent, axis, min, max }], each an empty at its place)
  const given = laid ?? (O.pivots ? await O.pivots({ mod, THREE }) : null);
  const pivots = given ? given.map((P) => {
    const of = new THREE.Object3D();
    of.position.set(...P.at);
    root.add(of);
    return { ...P, of };
  }) : undefined;
  const out = bakeObject(root, parts, { looks: 'mat', frame: 'own', hp: O.hp ?? 100, zones: O.zones ?? 2, effect: 'none', material, pivots, like: O.like, physics: O.physics ?? { environment: 'land', gravity: 1, buoyancy: 0, wind: 0 } });
  out.drawn = list.map(([, geo]) => geo);
  return out;
}

const CREASES = [20, 25, 30, 33, 37, 40, 45, 50, 55, 61, 65, 70, 80, 89];
/**
 * The crease (degrees) whose normals are nearest the ones the code drew with (three.js's own: a cylinder's sides
 * smooth, its caps flat, a box's faces flat): the one of CREASES with the least mean angle between each drawn
 * vertex's normal and the file's at that place. → { crease, mean (degrees) }.
 */
export function bestCrease(made) {
  const key = (x, y, z) => `${Math.round(x * 1000)},${Math.round(y * 1000)},${Math.round(z * 1000)}`;
  const want = [];
  for (const g0 of made.drawn) {
    const g = g0.index ? g0.toNonIndexed() : g0;
    const P = g.attributes.position, N = g.attributes.normal;
    if (!N) continue;
    for (let i = 0; i < P.count; i++) want.push([key(P.getX(i), P.getY(i), P.getZ(i)), N.getX(i), N.getY(i), N.getZ(i)]);
  }
  let best = null;
  for (const c of CREASES) {
    const m = creasedMesh(made.mesh, c);
    const at = new Map();
    for (let j = 0; j < m.pos.length / 3; j++) {
      const k = key(m.pos[j * 3], m.pos[j * 3 + 1], m.pos[j * 3 + 2]);
      if (!at.has(k)) at.set(k, []);
      at.get(k).push(j);
    }
    let sum = 0;
    for (const [k, x, y, z] of want) {
      let d = -1;
      for (const j of at.get(k) ?? []) d = Math.max(d, (m.nrm[j * 3] * x + m.nrm[j * 3 + 1] * y + m.nrm[j * 3 + 2] * z) / (Math.hypot(x, y, z) || 1));
      sum += (Math.acos(Math.max(-1, Math.min(1, d))) * 180) / Math.PI;
    }
    const mean = sum / Math.max(1, want.length);
    // (alike within a hundredth of a degree: the nearer 45°, a box's or a round thing's crease when the user edits it)
    if (!best || mean < best.mean - 0.01 || (Math.abs(mean - best.mean) <= 0.01 && Math.abs(c - 45) < Math.abs(best.crease - 45))) best = { crease: c, mean };
  }
  return best;
}

const triangles = (m) => {
  const byPiece = new Map();
  for (let t = 0; t < m.reg.length; t++) {
    const P = [];
    for (let c = 0; c < 3; c++) {
      const i = m.idx[t * 3 + c] * 3;
      P.push([m.pos[i], m.pos[i + 1], m.pos[i + 2]].map((v) => Math.round(v * 1000) / 1000).join(','));
    }
    const part = m.regions[m.reg[t]].name.replace(/ \d+$/, '');
    if (!byPiece.has(part)) byPiece.set(part, []);
    byPiece.get(part).push(P.sort().join('|'));
  }
  return [...byPiece].map(([k, v]) => `${k}: ${v.sort().join(' ')}`).sort();
};

async function write(src, O) {
  const made = await makeRenderObject(src, O);
  // (its normals as near the code's as a crease makes them: O.crease, else the best)
  const fit = O.crease != null ? { crease: O.crease, mean: NaN } : bestCrease(made);
  const crease = fit.crease;
  let old = null;
  try {
    old = (await readObjectFile(O.id)).entry;
  } catch {}
  const store = new ModelStore();
  const E = await saveDesign(store, made.mesh, {
    design: { ...(old?.design ?? {}), crease },
    entry: {
      ...(old ?? {}),
      id: O.id,
      name: O.name,
      tags: O.tags ?? [],
      source: 'designed',
      category: O.category ?? 'Props',
      kind: O.kind ?? 'prop',
      kg: O.kg ?? 20,
      notes: `${O.notes} Made by scripts/makeRenderFiles.mjs (scripts/renderFiles/${src.name}.mjs) from the code that made it (${src.source} at ${src.rev}).`,
      pieces: made.pieces,
      ...(made.rig ? { rig: made.rig } : {}),
      hitZones: made.hitZones,
      physics: made.physics,
      created: old?.created ?? Date.UTC(2026, 11, 23),
      rev: (old?.rev ?? 0) + 1,
    },
  });
  const files = (await store.files(O.id)).map((f) => ({ name: f.name, data: Buffer.from(f.data).toString('base64') }));
  await writeObject(ROOT, { entry: E, files });
  console.log(`${O.id}: ${made.mesh.idx.length / 3} triangles, pieces ${made.pieces.map((p) => p.name).join(', ')}; crease ${crease}° (normals ${fit.mean.toFixed(1)}° from the code's on average)`);
}

/** The stored file against the old code: its pieces and their triangles (to the millimetre). → the differences. */
export async function checkRenderObject(src, O) {
  const made = await makeRenderObject(src, O);
  const { entry, mesh } = await readObjectFile(O.id);
  const out = [];
  if (JSON.stringify(entry.pieces.map((p) => p.name)) !== JSON.stringify(made.pieces.map((p) => p.name))) out.push(`${O.id}: pieces differ`);
  const piv = (r) => JSON.stringify((r?.pivots ?? []).map((q) => [q.name, q.at, q.parent && q.parent !== 'body' ? q.parent : null, q.parts]));
  if (piv(entry.rig) !== piv(made.rig)) out.push(`${O.id}: pivots differ`);
  const A = triangles(made.mesh), S = triangles(mesh);
  if (A.length !== S.length || A.some((x, k) => x !== S[k])) out.push(`${O.id}: triangles differ`);
  return out;
}

if (process.argv[1]?.endsWith('makeRenderFiles.mjs')) {
  const only = process.argv.slice(2).filter((a) => !a.startsWith('--'));
  const check = process.argv.includes('--check');
  let bad = 0, n = 0;
  for (const src of await renderRecipes(only))
    for (const O of src.objects) {
      n++;
      if (!check) {
        await write(src, O);
        continue;
      }
      const d = await checkRenderObject(src, O);
      for (const x of d) console.error(x);
      bad += d.length ? 1 : 0;
    }
  if (check) {
    if (bad) process.exit(1);
    console.log(`render files: ${n} stored as the old code made them`);
  }
}
