/**
 * An object of the project library edited as its file (FEAT-200, PLAN3 GZ): what the Objects editor does in a page,
 * here in node. Its entry and files read from public/library/objects/<id>/ into a store in memory, its design mesh
 * (objects/library.js loadDesign) given to an edit, saved as a design (saveDesign: its pieces, rig and physics kept),
 * its levels of detail made again by their recipes (saveLod remake), written back as the dev server writes a save
 * (scripts/devObjects.mjs writeObject: its folder and the index).
 *
 *   await editObjectFile(id, (mesh, entry) => ({ mesh, entry }))   → the saved entry
 *   addBox(mesh, region, min, max)                                  a box's triangles into a region of a design mesh
 *   addRegion(mesh, { name, color, material, phys })                → its index
 */
import { readFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { LIBRARY_DIR, writeObject } from './devObjects.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

/** An object's files read into a ModelStore in memory, its design loaded: → { store, mesh, entry }. */
export async function readObjectFile(id, { root = ROOT } = {}) {
  const { ModelStore } = await import('../src/objects/modelStore.js');
  const { loadDesign } = await import('../src/objects/library.js');
  const dir = join(root, ...LIBRARY_DIR, id);
  const entry = JSON.parse(await readFile(join(dir, 'entry.json'), 'utf8'));
  const store = new ModelStore();
  await store.save(entry, { register: false });
  await store.putFiles(id, await Promise.all(entry.files.map(async (f) => ({ name: f.name, data: new Uint8Array(await readFile(join(dir, f.name))) }))));
  const L = await loadDesign(store, id);
  if (!L) throw new Error(`${id}: its mesh does not read`);
  return { store, mesh: L.mesh, entry: L.entry };
}

export async function editObjectFile(id, edit, { root = ROOT } = {}) {
  const { saveDesign, saveLod } = await import('../src/objects/library.js');
  const { store, ...L } = await readObjectFile(id, { root });
  const out = (await edit(L.mesh, L.entry)) ?? {};
  const E1 = await saveDesign(store, out.mesh ?? L.mesh, { entry: out.entry ?? L.entry });
  const E2 = E1.lod?.levels?.length ? await saveLod(store, id, { remake: true }) : E1;
  const files = (await store.files(id)).map((f) => ({ name: f.name, data: Buffer.from(f.data).toString('base64') }));
  await writeObject(root, { entry: E2, files });
  return E2;
}

export function addRegion(mesh, { name, color, material, phys = null }) {
  mesh.regions.push({ name, color, material, ...(phys ? { phys } : {}) });
  return mesh.regions.length - 1;
}

/** A box (its 12 triangles, its own 8 points) into region r of a design mesh { pos, idx, reg, col }. */
export function addBox(mesh, r, min, max) {
  const n0 = mesh.pos.length / 3;
  const P = [];
  for (const z of [min[2], max[2]]) for (const y of [min[1], max[1]]) for (const x of [min[0], max[0]]) P.push(x, y, z);
  const F = [[0, 2, 3, 1], [4, 5, 7, 6], [0, 1, 5, 4], [2, 6, 7, 3], [0, 4, 6, 2], [1, 3, 7, 5]];
  const I = [];
  for (const [a, b, c, d] of F) I.push(n0 + a, n0 + b, n0 + c, n0 + a, n0 + c, n0 + d);
  mesh.pos = Float32Array.from([...mesh.pos, ...P]);
  mesh.idx = Uint32Array.from([...mesh.idx, ...I]);
  mesh.reg = Uint8Array.from([...mesh.reg, ...I.filter((_, k) => k % 3 === 0).map(() => r)]);
  if (mesh.col) mesh.col = Float32Array.from([...mesh.col, ...Array(8).fill(null).flatMap(() => [-1, -1, -1])]);
  if (mesh.uv) mesh.uv = Float32Array.from([...mesh.uv, ...Array(16).fill(0)]);
  return mesh;
}
