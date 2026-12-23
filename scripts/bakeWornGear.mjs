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
 *    each over-garment again draped over a knight's breastplate (kit/garments/<k>-over-plate: its shape off the plate);
 *  - the soldier's military helmet and his pack (kit/headgear/military-helmet, kit/tools/backpack): his sculpt's
 *    (operator/sculpt.js CHUNKS helmet and pack) at each level of detail the figures are sculpted at (full, game,
 *    far, low: object.glb and lod1–3.glb), a region per operator material id ("<name> [op <id>]": drawn with his
 *    own material again, operator/wornGear.js), his ambient occlusion in its colours; what hangs on the pack (the
 *    radio's antenna, the rope coil and its strap, the bedroll, the manpack and its whip) its pieces.
 *
 *   node scripts/bakeWornGear.mjs            write them (entry.json, the .glb files) and their index items
 *   node scripts/bakeWornGear.mjs cloak hood  only those (cloak, mantle, surcoat, tabard, hood, helmet, pack;
 *                                             cloak-over-plate … tabard-over-plate: the same draped over a breastplate)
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
const { KIT_EXAMPLES, KIT_CATEGORY } = await import('../src/objects/kit/index.js');
/** Its recipe's notes (objects/kit/index.js), what Objects says of it. */
const notesOf = (id, d) => KIT_EXAMPLES.find((r) => r.id === id)?.notes ?? d;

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
    category: had?.category ?? KIT_CATEGORY,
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
// (the cloth over a breastplate: as drapedPiece draped it over the plate, its stand-off (0.016 + the plate's 0.04) and
// the plate's shape (operator/kitGear.js BREAST_SDF); its pattern the same one's)
for (const k of ['cloak', 'mantle', 'surcoat', 'tabard']) {
  const C = CLOTH[k];
  CLOTH[k + '-over-plate'] = { ...C, id: C.id + '-over-plate', name: C.name + ' over a breastplate', piece: k, off: 0.056, plate: true };
}
if (Object.keys(CLOTH).some(want)) {
  const { kitClothPattern, BREAST_SDF } = await import('../src/operator/kitGear.js');
  const { drapeGarment } = await import('../src/sim/clothDrape.js');
  for (const [k, C] of Object.entries(CLOTH)) {
    if (!want(k)) continue;
    const piece = C.piece ?? k;
    const gm = kitClothPattern(piece);
    // (as operator/clothFigure.js drapedPiece drapes a piece: its stand-off (the armour under it), its h and steps)
    const D = drapeGarment(gm, { off: C.off, ...(C.plate ? { extra: BREAST_SDF } : {}), h: 0.03, steps: 60 });
    const uv = new Float32Array(D.n * 2);
    for (let i = 0; i < D.n; i++) (uv[i * 2] = (D.uv?.[i * 2] ?? 0) + 4 * (D.panel?.[i] ?? 0)), (uv[i * 2 + 1] = D.uv?.[i * 2 + 1] ?? 0);
    const mesh = {
      pos: Float32Array.from(D.pos), idx: Uint32Array.from(D.idx), reg: new Uint8Array(D.idx.length / 3),
      regions: [{ name: C.label, color: gm.col, material: 'fabric', look: { name: 'fabric', kind: 'fabric', color: gm.col, draw: { color: gm.col, rough: 0.95 } }, phys: CLOTH_PHYS }],
      col: null, uv, texture: null,
    };
    const garment = normalizeGarment({ kind: C.kind, fit: 'cloth', cloth: gm.mat === 'wool' ? 'wool' : gm.mat, box: boxOf(D.pos), source: { box: FIG_BOX, pose: 'bind', from: 'operator', piece }, off: C.off, ease: 1 });
    const E = { ...(await entryOf(C.id, C.name, C.tags, C.kg)), garment, notes: notesOf(C.id, C.name) };
    await store.save(E, { register: false });
    await saveDesign(store, mesh, { entry: E, name: C.name, design: { crease: 180 } });
    await writeOut(C.id);
  }
}

/* ---------------------------------------------------------------- his helmet and his pack (his sculpt's) */
if (want('helmet') || want('pack')) {
  const THREE = await import('three');
  const { sculptParts, LOD, REST } = await import('../src/operator/rig.js');
  const W = await import('../src/operator/wornGear.js');
  const { saveLevelMesh: saveLevel } = await import('../src/objects/library.js');
  const lods = Object.keys(W.GEAR_LEVEL).sort((a, b) => W.GEAR_LEVEL[a] - W.GEAR_LEVEL[b]);
  const chest = REST.chest.toArray();
  const packAt = [W.PACK_AT[0] + chest[0], W.PACK_AT[1] + chest[1], W.PACK_AT[2] + chest[2]];
  // what hangs on the pack (operator/rig.js's: the antenna, the rope coil and its strap, the bedroll, the manpack and its whip), in the figure's frame
  const geo = (g) => ({ pos: Float32Array.from(g.attributes.position.array), nrm: Float32Array.from(g.attributes.normal.array), idx: Uint32Array.from(g.index.array) });
  const { mergeGeometries } = await import('three/examples/jsm/utils/BufferGeometryUtils.js');
  const V3 = (a) => new THREE.Vector3(...a);
  const antenna = new THREE.TubeGeometry(new THREE.CatmullRomCurve3([[-0.1, 1.46, -0.26], [-0.115, 1.7, -0.255], [-0.14, 1.95, -0.24], [-0.16, 2.05, -0.235]].map(V3)), 16, 0.0045, 6);
  const coil = mergeGeometries([0, 1, 2].map((i) => new THREE.TorusGeometry(0.135 + i * 0.012, 0.016, 6, 22).rotateZ(i * 0.5).translate(0.02 + i * 0.008, 1.2 - i * 0.01, -0.39 - i * 0.022)));
  const coilStrap = new THREE.BoxGeometry(0.045, 0.34, 0.012).translate(0.02, 1.2, -0.445);
  const bedroll = new THREE.CylinderGeometry(0.07, 0.07, 0.42, 12).rotateZ(Math.PI / 2).translate(0, 1.6, -0.31);
  const manpack = new THREE.BoxGeometry(0.24, 0.28, 0.09).translate(0, 1.3, -0.4);
  const whip = new THREE.CylinderGeometry(0.004, 0.006, 1.0, 6).rotateZ(-0.08).translate(0.11, 1.92, -0.4);
  const PACK_EXTRAS = [
    { name: 'Antenna', ...geo(antenna), color: '#18191a', material: 'steel', kind: 'gunmetal' },
    { name: 'Rope coil', ...geo(coil), color: '#4d5236', material: 'fabric', kind: 'rope' },
    { name: 'Coil strap', ...geo(coilStrap), color: '#18191a', material: 'fabric', kind: 'gunmetal' },
    { name: 'Bedroll', ...geo(bedroll), color: '#4f5a3c', material: 'fabric', kind: 'fabric' },
    { name: 'Manpack radio', ...geo(manpack), color: '#3a4030', material: 'plastic', kind: 'fabric' },
    { name: 'Whip antenna', ...geo(whip), color: '#18191a', material: 'steel', kind: 'gunmetal' },
  ];
  const meshes = { helmet: [], pack: [] };
  for (const lod of lods) {
    const R = await sculptParts(['helmet', 'pack'], LOD[lod], { sync: true });
    meshes.helmet.push(W.opDesignMesh(R.helmet, W.HELMET_AT, W.OP_IDS.helmet));
    meshes.pack.push(W.opDesignMesh(R.pack, packAt, W.OP_IDS.pack, PACK_EXTRAS));
    console.log(`bakeWornGear: sculpted at ${lod}`);
  }
  const GEAR = {
    helmet: { id: W.HELMET_ID, name: 'Military helmet', kg: 1.5, tags: ['garment', 'helmet', 'worn:head'], garment: { kind: 'headwear', fit: 'rigid', cloth: 'nylon' }, notes: 'The soldier’s helmet (his sculpt’s, operator/sculpt.js, at the four spacings he is sculpted at: object.glb full, lod1 game, lod2 far, lod3 low), authored at the head point (the crown’s seat): Shell, Rails, Chin straps, NVG mount, Flag patch and Counterweight pouch, each drawn by his own shader’s material ([op id]: operator/wornGear.js), his occlusion in its colours. It hides his hair and stops most cuts, arrows and pistol rounds (HEADGEAR military).' },
    pack: { id: W.PACK_ID, name: 'Assault pack', kg: 6, tags: ['gear', 'worn:back', 'pack', 'bag'], garment: null, notes: 'The soldier’s pack (his sculpt’s, at the four spacings he is sculpted at), authored at the back point: Pack, Buckles and Webbing straps (his own shader’s materials, [op id]), and what hangs on it, shown by his loadout: the radio’s Antenna, the Rope coil and its Coil strap, the rucksack’s Bedroll, the Manpack radio and its Whip antenna (operator/rig.js setLoadout).' },
  };
  for (const [k, C] of Object.entries(GEAR)) {
    if (!want(k)) continue;
    const box = (m) => boxOf(m.pos);
    const garment = C.garment ? normalizeGarment({ ...C.garment, box: box(meshes[k][0]), source: { box: FIG_BOX, pose: 'bind', from: 'operator', piece: k } }) : null;
    const E = { ...(await entryOf(C.id, C.name, C.tags, C.kg)), name: C.name, notes: notesOf(C.id, C.notes), ...(garment ? { garment } : {}) };
    await store.save(E, { register: false });
    await saveDesign(store, meshes[k][0], { entry: E, name: C.name, design: { crease: 180 } });
    for (let l = 1; l < meshes[k].length; l++) await saveLevel(store, C.id, l, meshes[k][l], { frame: 'file' });
    await writeOut(C.id);
  }
}

await writeFile(base('index.json') + '.tmp', JSON.stringify(index, null, 1) + '\n');
await rename(base('index.json') + '.tmp', base('index.json'));
console.log('bakeWornGear: index written');
