/**
 * What src/render made in code, three.js geometry by geometry, as library files (WP-L; the code-to-files work,
 * docs/plans/code-to-files.md): each object made once from the code that made it (the old source at its revision,
 * fetched from git: scripts/creatureFigures/lib.mjs oldModule), piece by piece in the frame the renderer draws it
 * in, each piece's look the material it was drawn with; the renderer then reads the file (render/fileShapes.js) and
 * the code that made it is gone. One object for one kind of thing: what several renderers made alike is one file.
 *
 * The recipes, a file a source: scripts/renderFiles/<source>.mjs → { source, rev, objects: [{ id, name, tags,
 * category, kind, kg, notes, crease (degrees: the normals split at sharper edges; 60 keeps a 6- to 10-sided
 * cylinder round and a box's faces flat, as three.js drew them), physics, pieces: (old) → [[name, geometry,
 * material (three.js), sim material]] }] }; old: { mod (the old module), THREE }.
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
  const mod = await oldModule(src.rev, src.source, { siblings: src.siblings ?? [] });
  const list = await O.pieces({ mod, THREE });
  const root = new THREE.Group();
  const parts = [], material = {};
  for (const [name, geo, mat, sim] of list) {
    const m = new THREE.Mesh(geo, mat);
    root.add(m);
    parts.push([name, m]);
    if (sim) material[name] = sim;
  }
  return bakeObject(root, parts, { looks: 'mat', frame: 'own', hp: O.hp ?? 100, zones: O.zones ?? 2, effect: 'none', material, physics: O.physics ?? { environment: 'land', gravity: 1, buoyancy: 0, wind: 0 } });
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
  let old = null;
  try {
    old = (await readObjectFile(O.id)).entry;
  } catch {}
  const store = new ModelStore();
  const E = await saveDesign(store, made.mesh, {
    design: { ...(old?.design ?? {}), crease: O.crease ?? 70 },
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
      hitZones: made.hitZones,
      physics: made.physics,
      created: old?.created ?? Date.UTC(2026, 11, 23),
      rev: (old?.rev ?? 0) + 1,
    },
  });
  const files = (await store.files(O.id)).map((f) => ({ name: f.name, data: Buffer.from(f.data).toString('base64') }));
  await writeObject(ROOT, { entry: E, files });
  console.log(`${O.id}: ${made.mesh.idx.length / 3} triangles, pieces ${made.pieces.map((p) => p.name).join(', ')}`);
}

/** The stored file against the old code: its pieces and their triangles (to the millimetre). → the differences. */
export async function checkRenderObject(src, O) {
  const made = await makeRenderObject(src, O);
  const { entry, mesh } = await readObjectFile(O.id);
  const out = [];
  if (JSON.stringify(entry.pieces.map((p) => p.name)) !== JSON.stringify(made.pieces.map((p) => p.name))) out.push(`${O.id}: pieces differ`);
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
