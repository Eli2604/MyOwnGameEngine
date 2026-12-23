#!/usr/bin/env node
/**
 * The worn gear once made in code baked into the 📦 library as files (WP-D, FEAT-198/204): what a figure wears is the
 * library's object, one copy, worn through the garment fit (operator/garmentWear.js).
 *
 *  - the kit's cloth over his armour and the hood (kit/garments/cloak, mantle, surcoat, tabard; kit/headgear/hood):
 *    each pattern (operator/kitGear.js kitClothPattern) draped on the bind pose as operator/clothFigure.js
 *    drapedPiece draped it (sim/clothDrape.js drapeGarment: the same stand-off, step and steps), one region, its
 *    pattern's place as its uv (m; each panel its own 4 m of u, so the seams stay its own), tagged as a garment made
 *    on the bind pose (objects/garmentTag.js source.pose 'bind', its own off and a wide ease: fitted as it hung);
 *  - the soldier's military helmet and his pack (kit/headgear/military-helmet, kit/tools/backpack): his sculpt's
 *    (operator/sculpt.js CHUNKS helmet and pack) at each level of detail the figures are sculpted at (full, game,
 *    far, low: object.glb and lod1–3.glb), a region per operator material id ("<name> [op <id>]": drawn with his
 *    own material again, operator/wornGear.js), his ambient occlusion in its colours; what hangs on the pack (the
 *    radio's antenna, the rope coil and its strap, the bedroll, the manpack and its whip) its pieces.
 *
 *   node scripts/bakeWornGear.mjs            write them (entry.json, the .glb files) and their index items
 *   node scripts/bakeWornGear.mjs cloak hood  only those (cloak, mantle, surcoat, tabard, hood, helmet, pack)
 *
 * Run once (2026-12-23) to make the files: they are the source now; the code they were made from stays only as
 * long as something else draws with it. Then: node scripts/codeObjects.mjs --check.
 */
import { mkdir, readFile, rename, writeFile, rm } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { LIBRARY_DIR, INDEX_FORMAT } from './devObjects.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const base = (...p) => join(ROOT, ...LIBRARY_DIR, ...p);
const only = new Set(process.argv.slice(2).filter((a) => !a.startsWith('-')));
const want = (k) => !only.size || only.has(k);

const { ModelStore } = await import('../src/editor/modelStore.js');
const { saveDesign, saveLevelMesh } = await import('../src/objects/library.js');
const { normalizeGarment } = await import('../src/objects/garmentTag.js');

const store = new ModelStore();
const index = JSON.parse(await readFile(base('index.json'), 'utf8'));
if (index.format !== INDEX_FORMAT) throw new Error('index.json: not the project objects index');

/** The entry there now (its id, name, tags, kg, notes kept), or a new one. */
async function entryOf(id, name, tags, kg) {
  const had = await readFile(base(id, 'entry.json'), 'utf8').then(JSON.parse).catch(() => null);
  return {
    id,
    name: had?.name ?? name,
    tags: [...new Set([...(had?.tags ?? []), ...tags])],
    source: 'designed',
    created: had?.created ?? 1767225600000,
    ...(had?.notes ? { notes: had.notes } : {}),
    kg: had?.kg ?? kg,
    transform: { scale: 1, height: null, up: 'y', rot: [0, 0, 0], pivot: 'origin' },
  };
}
/** The object saved in the store written into the project's library (its folder's old files gone) and the index. */
async function writeOut(id) {
  const E = await store.get(id);
  const files = await store.files(id);
  const dir = base(id);
  await rm(dir, { recursive: true, force: true });
  await mkdir(dir, { recursive: true });
  for (const f of files) await writeFile(join(dir, f.name), Buffer.from(f.data));
  const when = new Date().toISOString();
  const { thumb: _t, ...body } = E;
  await writeFile(join(dir, 'entry.json'), JSON.stringify({ ...body, savedAt: when }, null, 1) + '\n');
  const item = { id, name: E.name, rev: E.rev ?? 0, savedAt: when, files: files.map((f) => f.name) };
  index.items = [...index.items.filter((x) => x.id !== id), item].sort((a, b) => a.name.localeCompare(b.name));
  console.log(`bakeWornGear: ${id} (${files.map((f) => `${f.name} ${Math.round(f.data.length / 1024)} kB`).join(', ')})`);
}
const boxOf = (pos) => {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < pos.length; i += 3) for (let k = 0; k < 3; k++) (lo[k] = Math.min(lo[k], pos[i + k])), (hi[k] = Math.max(hi[k], pos[i + k]));
  return [lo, hi];
};
/** The average man's box in the bind pose (sim/garmentFit.js FIG_H tall, his soles at 0): the source figure. */
const FIG_BOX = [[-0.45, 0, -0.2], [0.45, 1.755, 0.2]];
const CLOTH_PHYS = { role: 'body', body: 'cloth', wind: 'flutter', stiffness: 0.4, hit: 'weak', bounce: 0, friction: 0.5, damping: 0.5 };

/* ---------------------------------------------------------------- the cloth over the armour, the hood */
const CLOTH = {
  cloak: { id: 'kit/garments/cloak', name: 'Cloak', label: 'Cloak', kind: 'cloak', off: 0.016, kg: 2.2, tags: ['garment', 'cloth', 'cloak'] },
  mantle: { id: 'kit/garments/mantle', name: 'Mantle', label: 'Mantle', kind: 'cloak', off: 0.016, kg: 1.6, tags: ['garment', 'cloth', 'cloak'] },
  surcoat: { id: 'kit/garments/surcoat', name: 'Surcoat', label: 'Surcoat', kind: 'vest', off: 0.016, kg: 1, tags: ['garment', 'cloth'] },
  tabard: { id: 'kit/garments/tabard', name: 'Tabard', label: 'Tabard', kind: 'vest', off: 0.016, kg: 0.8, tags: ['garment', 'cloth'] },
  hood: { id: 'kit/headgear/hood', name: 'Hood', label: 'Hood', kind: 'headwear', off: 0.012, kg: 0.3, tags: ['garment', 'cloth'] },
};
if (Object.keys(CLOTH).some(want)) {
  const { kitClothPattern } = await import('../src/operator/kitGear.js');
  const { drapeGarment } = await import('../src/sim/clothDrape.js');
  for (const [k, C] of Object.entries(CLOTH)) {
    if (!want(k)) continue;
    const gm = kitClothPattern(k);
    // (as operator/clothFigure.js drapedPiece drapes a piece: no armour under it, its h and steps)
    const D = drapeGarment(gm, { off: C.off, h: 0.03, steps: 60 });
    const uv = new Float32Array(D.n * 2);
    for (let i = 0; i < D.n; i++) (uv[i * 2] = (D.uv?.[i * 2] ?? 0) + 4 * (D.panel?.[i] ?? 0)), (uv[i * 2 + 1] = D.uv?.[i * 2 + 1] ?? 0);
    const mesh = {
      pos: Float32Array.from(D.pos), idx: Uint32Array.from(D.idx), reg: new Uint8Array(D.idx.length / 3),
      regions: [{ name: C.label, color: gm.col, material: 'fabric', look: { name: 'fabric', kind: 'fabric', color: gm.col, draw: { color: gm.col, rough: 0.95 } }, phys: CLOTH_PHYS }],
      col: null, uv, texture: null,
    };
    const garment = normalizeGarment({ kind: C.kind, fit: 'cloth', cloth: gm.mat === 'wool' ? 'wool' : gm.mat, box: boxOf(D.pos), source: { box: FIG_BOX, pose: 'bind', from: 'operator', piece: k }, off: C.off, ease: 1 });
    const E = { ...(await entryOf(C.id, C.name, C.tags, C.kg)), garment, notes: `${C.name}: its pattern (operator/kitGear.js kitClothPattern) draped on the bind pose, worn through the garment fit (operator/garmentWear.js) over his armour, in his kit’s colour; its loose cloth simulated close up.` };
    await store.save(E, { register: false });
    await saveDesign(store, mesh, { entry: E, name: C.name, design: { crease: 180 } });
    await writeOut(C.id);
  }
}

await writeFile(base('index.json') + '.tmp', JSON.stringify(index, null, 1) + '\n');
await rename(base('index.json') + '.tmp', base('index.json'));
console.log('bakeWornGear: index written');
