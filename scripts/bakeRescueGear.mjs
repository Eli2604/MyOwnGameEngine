#!/usr/bin/env node
/**
 * The rescue gear baked into a 📦 library object from numbers (FEAT-467, WP-RESCUEGEAR; CC0: our own shapes): the
 * paramedics' pole stretcher (props/rescue/stretcher), by src/files/rules/rescueGear.json stretcher. The ambulance's
 * crew carry it (src/world/life/ambulance.js), drawn by src/render/rescueGear.js.
 *
 * Its centre on the ground at the origin, +z toward its head end, the poles along z at x = ±halfW, the canvas legH m up
 * (set down on its legs). Two levels: object.glb (the rules' segs[0], its small pieces "(small)": the straps and the
 * legs, drawn close up only) and lod1.glb (segs[1], no small pieces). Looks from the material library (stretcher.looks:
 * aluminium, rubber, canvas, steel in its colours): no hand-made material, no picture.
 *
 *   node scripts/bakeRescueGear.mjs          write it (entry.json, object.glb, lod1.glb) and its index item
 *
 * Then: node scripts/codeObjects.mjs --check, node --test test/rescueGear.test.js, and the pictures
 * (node scripts/objectThumbs.mjs --only props/rescue/stretcher).
 */
import { mkdir, readFile, rename, writeFile, rm } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { LIBRARY_DIR, INDEX_FORMAT } from './devObjects.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const base = (...p) => join(ROOT, ...LIBRARY_DIR, ...p);

const THREE = await import('three');
const { ModelStore } = await import('../src/objects/modelStore.js');
const { saveDesign, saveLevelMesh } = await import('../src/objects/library.js');
const { mat } = await import('../src/render/materials.js');
const { bakeObject, bakedTextures } = await import('../src/objects/bakedObjects.js');
const RULES = JSON.parse(readFileSync(join(ROOT, 'src/files/rules/rescueGear.json'), 'utf8'));
const S = RULES.stretcher, LOOKS = S.looks;

const RESCUE_GEAR_IDS = { stretcher: 'props/rescue/stretcher' };
const RIGID = { role: 'metal part', body: 'rigid', wind: 'none', stiffness: 1, hit: 'armour', bounce: 0.1, friction: 0.6, damping: 0 };

const store = new ModelStore();
const index = JSON.parse(await readFile(base('index.json'), 'utf8'));
if (index.format !== INDEX_FORMAT) throw new Error('index.json: not the project objects index');

/** A cylinder along z from z0 to z1 at (x, y). */
function cylZ(r, z0, z1, x, y, segs) {
  const g = new THREE.CylinderGeometry(r, r, z1 - z0, segs);
  g.rotateX(Math.PI / 2);
  return g.translate(x, y, (z0 + z1) / 2);
}
/** A cylinder along x from x0 to x1 at (y, z). */
function cylX(r, x0, x1, y, z, segs) {
  const g = new THREE.CylinderGeometry(r, r, x1 - x0, segs);
  g.rotateZ(-Math.PI / 2);
  return g.translate((x0 + x1) / 2, y, z);
}

/** The stretcher's pieces at a level (q: its segs): name → geometries. */
function pieces(q, level) {
  const P = new Map();
  const add = (name, g) => (P.get(name) ?? P.set(name, []).get(name)).push(g);
  const R = q.round;
  const y = S.legH + S.bed.t;
  const hl = S.len / 2, bl = S.bed.len / 2, hw = S.halfW;
  for (const sx of [-1, 1]) {
    // (the poles, the length of it less the grips; the grips over their ends)
    add('Poles', cylZ(S.poleR, -hl + S.handle.len, hl - S.handle.len, sx * hw, y, R));
    for (const sz of [-1, 1]) add('Handles', cylZ(S.handle.r, sz > 0 ? hl - S.handle.len : -hl, sz > 0 ? hl : -hl + S.handle.len, sx * hw, y, R));
  }
  // (the spreaders across, under the canvas near its ends)
  for (const sz of [-1, 1]) add('Spreaders', cylX(S.spreaders.r, -hw, hw, y - S.poleR - S.spreaders.r, sz * (bl - S.spreaders.in), Math.max(5, R >> 1)));
  // (the canvas between the poles, wrapped round them)
  add('Canvas', new THREE.BoxGeometry(2 * hw, S.bed.t, S.bed.len).translate(0, y - S.bed.t / 2, 0));
  if (level === 0) {
    // (small: the straps across, the legs under the spreaders' ends)
    for (const z of S.straps.z) add('Straps (small)', new THREE.BoxGeometry(2 * hw + 0.02, S.straps.t, S.straps.w).translate(0, y + S.straps.t / 2, z));
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) add('Legs (small)', new THREE.CylinderGeometry(S.poleR * 0.8, S.poleR * 0.8, y - S.poleR, Math.max(5, R >> 1)).translate(sx * hw, (y - S.poleR) / 2, sz * (bl - S.spreaders.in)));
  }
  const root = new THREE.Group();
  const parts = [];
  for (const [name, geos] of P) {
    const L = LOOKS[name];
    const grp = new THREE.Group();
    grp.name = name;
    for (const g of geos) grp.add(new THREE.Mesh(g, mat(L.kind, { color: L.color })));
    root.add(grp);
    parts.push([name, grp]);
  }
  return { root, parts };
}

const C = { id: RESCUE_GEAR_IDS.stretcher, name: 'Stretcher', kg: S.kg };
const notes = `A paramedics' pole stretcher (FEAT-467): two aluminium poles ${S.len} m long with rubber grips at their ends, an orange canvas ${S.bed.len} m long between them on two spreaders, three black straps across it and four short legs (the straps and legs small: close up only). Its centre on the ground at the origin, +z its head end, set down on its legs (the canvas ${(S.legH + S.bed.t).toFixed(3)} m up). Carried by the ambulance's crew, two men, the hurt on it, slid onto the van's floor (src/world/life/ambulance.js), drawn by src/render/rescueGear.js. Its sizes src/files/rules/rescueGear.json stretcher. Baked by scripts/bakeRescueGear.mjs (CC0).`;
const levels = [];
for (let lv = 0; lv < S.segs.length; lv++) {
  const { root, parts } = pieces(S.segs[lv], lv);
  const material = Object.fromEntries(parts.map(([n]) => [n, LOOKS[n].sim]));
  levels.push(await bakedTextures(bakeObject(root, parts, { looks: 'mat', frame: 'own', material })));
}
const [B0] = levels;
for (const r of B0.mesh.regions) r.phys = { ...RIGID };
const id = C.id;
const had = await readFile(base(id, 'entry.json'), 'utf8').then(JSON.parse).catch(() => null);
const E = {
  id,
  name: C.name,
  tags: ['rescue', 'ambulance', 'stretcher', 'medical'],
  category: 'Props',
  source: 'designed',
  created: had?.created ?? 1798588800000,
  rev: had?.rev ?? 0,
  notes,
  kg: C.kg,
  transform: { scale: 1, height: null, up: 'y', rot: [0, 0, 0], pivot: 'origin' },
  pieces: B0.pieces.map((p) => ({ ...p, phys: { ...RIGID } })),
  physics: B0.physics,
  design: { from: 'rescueGear' },
};
await store.save(E, { register: false });
await saveDesign(store, B0.mesh, { entry: E, name: C.name, design: { from: 'rescueGear' } });
for (let lv = 1; lv < levels.length; lv++) await saveLevelMesh(store, id, lv, levels[lv].mesh, { frame: 'file' });
// (its levels' threshold the rules' close rung: render/rescueGear.js draws it by the same)
const L = await store.get(id);
if (L?.lod) await store.save({ ...L, lod: { ...L.lod, thresholds: [RULES.lod.near] } });
const St = await store.get(id);
const files = await store.files(id);
const dir = base(id);
await rm(dir, { recursive: true, force: true });
await mkdir(dir, { recursive: true });
for (const f of files) await writeFile(join(dir, f.name), Buffer.from(f.data));
const when = new Date().toISOString();
const { thumb: _t, ...body } = St;
await writeFile(join(dir, 'entry.json'), JSON.stringify({ ...body, notes, category: 'Props', savedAt: when }, null, 1).replace(/\n/g, '\r\n') + '\r\n');
const item = { id, name: St.name, rev: St.rev ?? 0, savedAt: when, files: files.map((f) => f.name) };
const ix = index.items.findIndex((x) => x.id === id);
if (ix >= 0) index.items[ix] = { ...index.items[ix], ...item };
else index.items.push(item);
console.log(`bakeRescueGear: ${id} (${files.map((f) => `${f.name} ${(f.data.length / 1024).toFixed(1)} kB`).join(', ')})`);

await writeFile(base('index.json') + '.tmp', JSON.stringify(index, null, 1).replace(/\n/g, '\r\n') + '\r\n');
await rename(base('index.json') + '.tmp', base('index.json'));
console.log('bakeRescueGear: index written');
