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
 *    radio's antenna, the rope coil and its strap, the bedroll, the manpack and its whip) its pieces;
 *  - the rest of what kitGear and the looks drew in code (WP-F198): the balaclava, the carnival and ritual masks, the
 *    riding boots, climbing shoes and sandals, the scabbard, the crutch, a spear's banner, the crossbow's string (added
 *    to the crossbow's own file) and the looks' chain, studs, bracelet and piercings, their builders' code kept here;
 *  - made here from numbers (WP-ARMS2, FEAT-216): the archer's quiver (kit/tools/quiver: a leather tube, its rim, six
 *    arrows in it, their fletching), worn at his right hip (operator/bowRig.js wearQuiver);
 *  - made here from numbers (WP-REBASE, FEAT-274): the pirate's own pistol and holster (kit/weapons/flintlock: a
 *    flintlock of the 1700s, its stock, barrel, lock and brass; kit/tools/holster: a leather holster for it on his belt),
 *    both authored in the pistol's own frame (rifle-local: x along the barrel, y up, the grip where the figure's 9 mm's
 *    is), drawn by operator/rig.js setPistolLook and setLoadout;
 *  - made here from numbers (WP-KITPIC, FEAT-436): the police's duty kit (kit/tools/duty-holster: a black polymer duty
 *    holster for the 9 mm, its shell, trigger-guard cover, retention hood and lever, the drop mount on the belt; in the
 *    pistol's frame as the leather holster is, kit.json holsters.duty; kit/tools/duty-belt: the black nylon duty belt
 *    fitted round his hips with its buckle, keepers, the cuff case, the radio pouch with its radio and the torch pouch with
 *    its torch, kit.json accessories.dutyBelt), worn by the patrol officer and the riot police;
 *  - the cloths beyond the weaves as ordinary library garments (WP-PILELOOK, the user's answer 901): a faux fur mantle
 *    (kit/garments/fur-mantle: the mantle's pattern in faux fur, its pile's shells close up) and a sequinned dress
 *    (kit/garments/sequin-dress: the pattern clothes' dress template, sim/clothPattern.js, in glitter cloth), draped as the
 *    kit's cloth is, their cloth kind in entry.garment.cloth (operator/garmentWear.js draws it: operator/clothPile.js);
 *  - made here from numbers (WP-PHONECALL, FEAT-458): a smartphone (kit/tools/cellphone: a slab with rounded corners and
 *    edges, its glass screen on the front, the camera island on its back, its side keys), held in the hand through the
 *    phone clips (operator/phoneHold.js; src/files/rules/phoneCalls.json).
 *
 *   node scripts/bakeWornGear.mjs            write them (entry.json, the .glb files) and their index items
 *   node scripts/bakeWornGear.mjs cloak hood  only those (cloak, mantle, surcoat, tabard, hood, helmet, pack;
 *                                             cloak-over-plate … tabard-over-plate: the same draped over a breastplate;
 *                                             balaclava, carnival-mask, ritual-mask, riding-boots, climbing-shoes,
 *                                             sandals, scabbard, crutch, banner, crossbow, chain, studs, bracelet, quiver,
 *                                             nose-ring, brow-bar, lip-ring; crossbow-prod: the crossbow's prod laid
 *                                             across the stock's deck and its string to the prod's tips, WP-XBOW;
 *                                             flintlock, holster: the pirate's own, WP-REBASE;
 *                                             duty-holster, duty-belt: the police's, WP-KITPIC;
 *                                             cellphone: the phone, WP-PHONECALL;
 *                                             fur-mantle, sequin-dress: the cloths beyond the weaves, WP-PILELOOK)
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

const { ModelStore } = await import('../src/objects/modelStore.js');
const { saveDesign, saveLevelMesh } = await import('../src/objects/library.js');
const { normalizeGarment } = await import('../src/objects/garmentTag.js');
/** The kit's heading in the 📦 Objects picker, for an object not in the library yet (the others keep their entry's). */
const KIT_CATEGORY = 'Kit (gear, garments, helmets, weapons)';

const store = new ModelStore();
const index = JSON.parse(await readFile(base('index.json'), 'utf8'));
if (index.format !== INDEX_FORMAT) throw new Error('index.json: not the project objects index');

/** The entry there now (its id, name, tags, kg, notes kept: what Objects says of it), or a new one. */
async function entryOf(id, name, tags, kg) {
  const had = await readFile(base(id, 'entry.json'), 'utf8').then(JSON.parse).catch(() => null);
  return {
    id,
    name: had?.name ?? name,
    tags: [...new Set([...(had?.tags ?? []), ...tags])],
    category: had?.category ?? KIT_CATEGORY,
    source: 'designed',
    created: had?.created ?? 1767225600000,
    rev: had?.rev ?? 0,
    ...(had?.notes ? { notes: had.notes } : {}),
    kg: had?.kg ?? kg,
    transform: { scale: 1, height: null, up: 'y', rot: [0, 0, 0], pivot: 'origin' },
  };
}
/** The object saved in the store written into the project's library (its folder's old files gone) and the index. */
async function writeOut(id, extra = {}) {
  const E = await store.get(id);
  const files = await store.files(id);
  const dir = base(id);
  await rm(dir, { recursive: true, force: true });
  await mkdir(dir, { recursive: true });
  for (const f of files) await writeFile(join(dir, f.name), Buffer.from(f.data));
  const when = new Date().toISOString();
  const { thumb: _t, ...body } = E;
  await writeFile(join(dir, 'entry.json'), JSON.stringify({ ...body, ...extra, savedAt: when }, null, 1) + '\n');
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
  // (WP-PILELOOK, the user's answer 901: the cloths beyond the weaves on ordinary library garments, so their looks show
  // without a garment's cloth changed in Objects: the mantle's pattern in faux fur; the pattern clothes' dress in glitter.
  // template: a sim/clothPattern.js CLOTH_TEMPLATES key (else the kit's pattern, piece); mat, col: its cloth and colour;
  // no off: drapeGarment's own stand-off over the bare body, the kind's in the tag)
  'fur-mantle': { id: 'kit/garments/fur-mantle', name: 'Faux fur mantle', label: 'Mantle', kind: 'cloak', piece: 'mantle', mat: 'fauxFur', col: '#d9cdb8', off: 0.016, kg: 2.1, tags: ['garment', 'cloth', 'cloak', 'fur', 'faux fur'],
    notes: 'A mantle in faux fur, a short cape over the shoulders (the mantle\'s pattern), worn through the garment fit; close up its pile stands off it in shells (operator/clothPile.js: by the quality tier and the distance) and casts its shadow on the tiers whose hair casts one.' },
  'sequin-dress': { id: 'kit/garments/sequin-dress', name: 'Sequinned dress', label: 'Dress', kind: 'dress', template: 'dress', mat: 'glitter', col: '#8a1c3c', kg: 0.9, tags: ['garment', 'cloth', 'dress', 'glitter', 'sequins'],
    notes: 'A dress in glitter cloth (the pattern clothes\' dress), worn through the garment fit: its sequins glint by the quality tier and the distance, the glitter dust between them close up (operator/clothPile.js).' },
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
  const { templateGarment } = await import('../src/sim/clothPattern.js');
  for (const [k, C] of Object.entries(CLOTH)) {
    if (!want(k)) continue;
    const piece = C.piece ?? C.template ?? k;
    const gm = C.template ? templateGarment(C.template, { ...(C.col ? { col: C.col } : {}), ...(C.mat ? { mat: C.mat } : {}) }) : kitClothPattern(piece, C.col ?? null);
    if (C.mat) gm.mat = C.mat;
    // (as operator/clothFigure.js drapedPiece drapes a piece: its stand-off (the armour under it), its h and steps)
    const D = drapeGarment(gm, { ...(C.off != null ? { off: C.off } : {}), ...(C.plate ? { extra: BREAST_SDF } : {}), h: 0.03, steps: 60 });
    const uv = new Float32Array(D.n * 2);
    for (let i = 0; i < D.n; i++) (uv[i * 2] = (D.uv?.[i * 2] ?? 0) + 4 * (D.panel?.[i] ?? 0)), (uv[i * 2 + 1] = D.uv?.[i * 2 + 1] ?? 0);
    const mesh = {
      pos: Float32Array.from(D.pos), idx: Uint32Array.from(D.idx), reg: new Uint8Array(D.idx.length / 3),
      regions: [{ name: C.label, color: gm.col, material: 'fabric', look: { name: 'fabric', kind: 'fabric', color: gm.col, draw: { color: gm.col, rough: 0.95 } }, phys: CLOTH_PHYS }],
      col: null, uv, texture: null,
    };
    const garment = normalizeGarment({ kind: C.kind, fit: 'cloth', cloth: gm.mat === 'wool' ? 'wool' : gm.mat, box: boxOf(D.pos), source: { box: FIG_BOX, pose: 'bind', from: 'operator', piece }, off: C.off, ease: 1 });
    const E0 = await entryOf(C.id, C.name, C.tags, C.kg);
    const E = { ...E0, garment, notes: E0.notes ?? C.notes ?? C.name };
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
    const E0 = await entryOf(C.id, C.name, C.tags, C.kg);
    const E = { ...E0, name: C.name, notes: E0.notes ?? C.notes, ...(garment ? { garment } : {}) };
    await store.save(E, { register: false });
    await saveDesign(store, meshes[k][0], { entry: E, name: C.name, design: { crease: 180 } });
    for (let l = 1; l < meshes[k].length; l++) await saveLevel(store, C.id, l, meshes[k][l], { frame: 'file' });
    await writeOut(C.id);
  }
}

/* ---------------------------------------------------------------- the rest of the kit once drawn in code (WP-F198) */
// The balaclava and the masks, the riding boots, climbing shoes and sandals, the scabbard, the crutch, the banner on a
// spear, the crossbow's string and the looks' small jewellery (the chain, studs, a bracelet, the piercings) as
// operator/kitGear.js and operator/rig.js jewelMeshes built them (their code as it was, here: the files are the
// source now), each mesh in its piece (objects/bakedObjects.js bakeObject: a region per piece and look, the look the
// render/materials.js material it was drawn with, so a figure draws it with the same shared material). A fitted
// piece is named "<label> @<bone>" and authored in the bind pose (figure space; @headFrame: the head's frame at the
// head bone's rest), as the belt and the armour are (operator/kitGear.js wornPiece).
const REST_KEYS = ['balaclava', 'carnival-mask', 'ritual-mask', 'riding-boots', 'climbing-shoes', 'sandals', 'scabbard', 'crutch', 'quiver', 'banner', 'crossbow', 'crossbow-prod', 'chain', 'studs', 'bracelet', 'nose-ring', 'brow-bar', 'lip-ring', 'tricorne', 'flintlock', 'holster', 'duty-holster', 'duty-belt', 'cellphone'];
if (REST_KEYS.some(want)) {
  const THREE = await import('three');
  const { REST, P: OP } = await import('../src/operator/rig.js');
  const { mat } = await import('../src/render/materials.js');
  const { bakeObject, bakedTextures } = await import('../src/objects/bakedObjects.js');
  const { saveLod } = await import('../src/objects/library.js');
  const { exampleLevelsOf } = await import('../src/objects/exampleLevels.js');
  const { readGlbMesh } = await import('../src/render/fileModels.js');
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  const H0 = REST.head;
  /** A mesh at a place (figure space, or a headFrame place: + the head bone's rest), turned and sized. */
  const at = (geo, m, p, { rot = null, scale = null, q = null } = {}) => {
    const o = new THREE.Mesh(geo, m);
    o.position.set(p[0], p[1], p[2]);
    if (rot) o.rotation.set(rot[0], rot[1], rot[2]);
    if (q) o.quaternion.copy(q);
    if (scale) o.scale.set(scale[0], scale[1], scale[2]);
    return o;
  };
  const inHead = (p) => [p[0] + H0.x, p[1] + H0.y, p[2] + H0.z];
  const C = (rt, rb, h, n = 20, open = true) => new THREE.CylinderGeometry(rt, rb, h, n, 1, open);
  /** The figure's head frame (operator/sculpt.js P.H: x his left, y up, z forward) into figure space. */
  const headToFig = (x, y, z) => [0, 1, 2].map((k) => OP.H.o[k] + OP.H.x[k] * x + OP.H.y[k] * y + OP.H.z[k] * z);
  const leg = (s) => ({ kn: REST['shin' + s].toArray(), an: REST['foot' + s].toArray() });
  const SIM_OF = { fabric: 'fabric', leather: 'fabric', paint: 'plastic', gold: 'brass', brass: 'brass', wood: 'wood', bone: 'ceramic', aluminium: 'aluminium', plastic: 'plastic', rubber: 'rubber', steel: 'steel', screen: 'glass', glass: 'glass' };
  const RIGID = { role: 'body', body: 'rigid', wind: 'none', stiffness: 1, hit: 'weak', bounce: 0.1, friction: 0.6, damping: 0 };

  const knit = mat('fabric', { color: '#141516', rough: 0.98 });
  const brownLea = mat('leather', { color: '#2a1a10', rough: 0.5 });
  const blueLea = mat('leather', { color: '#2a5aa8', rough: 0.5 });
  const brass = mat('brass', { color: '#9a7a3a' });
  const gold = mat('gold');
  /** Each: its id, name, tags, kg, notes, and its pieces [[name, [meshes]]]; levels: a solid object's (not worn on a bone). */
  const REST_GEAR = {
    balaclava: {
      id: 'kit/headgear/balaclava', name: 'Balaclava', kg: 0.1, tags: ['garment', 'cloth', 'mask', 'worn:body'],
      notes: 'A knitted balaclava (FACEGEAR balaclava): the crown and back, a band below the eyes, the face below them and the neck, fitted on the head’s frame (Balaclava @headFrame). It hides his hair and his face; kitGear drew it in code until WP-F198.',
      pieces: () => [['Balaclava @headFrame', [
        at(new THREE.SphereGeometry(0.124, 22, 12, 0, Math.PI * 2, 0, Math.PI * 0.4), knit, inHead([0, 0.03, -0.004]), { scale: [1, 1.12, 1.06] }),
        at(new THREE.SphereGeometry(0.124, 22, 12, Math.PI * 0.85, Math.PI * 1.3, Math.PI * 0.38, Math.PI * 0.2), knit, inHead([0, 0.03, -0.004]), { scale: [1, 1.12, 1.06] }),
        at(new THREE.SphereGeometry(0.124, 22, 12, 0, Math.PI * 2, Math.PI * 0.56, Math.PI * 0.36), knit, inHead([0, 0.03, -0.002]), { scale: [1, 1.16, 1.1] }),
        at(C(0.1, 0.12, 0.12, 20, true), knit, inHead([0, -0.13, -0.01])),
      ]]],
    },
    'carnival-mask': {
      id: 'kit/headgear/carnival-mask', name: 'Carnival mask', kg: 0.15, tags: ['garment', 'mask', 'worn:body'],
      notes: 'A Venetian carnival mask over the eyes (FACEGEAR carnival): its band round the eyes (Mask @headFrame: its uv the band’s own, the face painted by the kit in its colour, gilt arcs and the eyes cut out) and five gilt feathers fanned up from its side (small: close up only).',
      pieces: () => [
        ['Mask @headFrame', [at(new THREE.CylinderGeometry(0.138, 0.138, 0.075, 24, 1, true, -1.05, 2.1), mat('paint', { color: '#7a1630' }), inHead([0, 0.07, 0]), { scale: [1, 1, 1.03] })]],
        ['Feathers @headFrame (small)', [0, 1, 2, 3, 4].map((k) => at(new THREE.ConeGeometry(0.012, 0.16, 5), gold, inHead([0.1, 0.17 + k * 0.005, 0.07 - k * 0.012]), { rot: [-0.3 + k * 0.12, 0, -0.35] }))],
      ],
    },
    'ritual-mask': {
      id: 'kit/headgear/ritual-mask', name: 'Ritual mask', kg: 0.6, tags: ['garment', 'mask', 'wood', 'worn:body'],
      notes: 'A carved wooden ritual mask over the whole face (FACEGEAR ritual): the Mask @headFrame (its uv across the face: the kit paints the wood, its stripes and dark holes) and two bone Horns. It hides his face and narrows his view.',
      pieces: () => {
        const geo = new THREE.SphereGeometry(0.15, 24, 16, Math.PI / 2 - 0.95, 1.9, Math.PI * 0.22, Math.PI * 0.58);
        const P = geo.attributes.position, UV = geo.attributes.uv;
        for (let i = 0; i < P.count; i++) UV.setXY(i, 0.5 + P.getX(i) / 0.24, 0.5 + P.getY(i) / 0.2);
        return [
          ['Mask @headFrame', [at(geo, mat('wood', { color: '#8a5a32', rough: 0.7 }), inHead([0, 0.03, 0.02]), { scale: [1, 1.2, 0.95] })]],
          ['Horns @headFrame', [-1, 1].map((s) => at(new THREE.ConeGeometry(0.02, 0.14, 6), mat('bone', { color: '#e8e0cc' }), inHead([s * 0.09, 0.2, 0.06]), { rot: [0.2, 0, -s * 0.5] }))],
        ];
      },
    },
    'riding-boots': {
      id: 'kit/garments/riding-boots', name: 'Riding boots', kg: 2, tags: ['garment', 'boots', 'footwear', 'worn:body'],
      notes: 'Riding boots to the knee over his own (FOOTWEAR riding): a leather shaft on each shin (Boot L @shinL, Boot R @shinR).',
      pieces: () => ['L', 'R'].map((s) => {
        const L = leg(s);
        const A = V(...L.kn).lerp(V(...L.an), 0.05), B = V(...L.an).add(V(0, 0.04, 0));
        const q = new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), A.clone().sub(B).normalize());
        return [`Boot ${s} @shin${s}`, [at(C(0.058, 0.05, A.distanceTo(B) * 1.02, 16, true), brownLea, A.clone().lerp(B, 0.5).toArray(), { q })]];
      }),
    },
    'climbing-shoes': {
      id: 'kit/garments/climbing-shoes', name: 'Climbing shoes', kg: 0.5, tags: ['garment', 'shoes', 'footwear', 'worn:body'],
      notes: 'Climbing shoes over his feet (FOOTWEAR climbing: a better grip on rock): a blue leather shoe on each foot (Shoe L @footL, Shoe R @footR).',
      pieces: () => ['L', 'R'].map((s) => [`Shoe ${s} @foot${s}`, [at(new THREE.BoxGeometry(0.095, 0.07, 0.25), blueLea, V(...leg(s).an).add(V(0, -0.055, 0.055)).toArray())]]),
    },
    sandals: {
      id: 'kit/garments/sandals', name: 'Sandals', kg: 0.5, tags: ['garment', 'sandals', 'footwear', 'worn:body'],
      notes: 'Sandals (FOOTWEAR sandals: quiet and light): two leather straps over each foot (Straps L @footL, Straps R @footR; small: drawn close up only).',
      pieces: () => ['L', 'R'].map((s) => [`Straps ${s} @foot${s} (small)`, [0, 0.07].map((dz) => at(new THREE.BoxGeometry(0.1, 0.012, 0.014), brownLea, V(...leg(s).an).add(V(0, -0.05, 0.04 + dz)).toArray()))]),
    },
    scabbard: {
      id: 'kit/weapons/scabbard', name: 'Scabbard', kg: 0.4, tags: ['gear', 'scabbard', 'sword'], levels: true,
      notes: 'A blade’s scabbard (a leather sheath, its brass chape and locket), made for a longsword (0.9 m): its mouth at the origin, the blade’s way up +y. A sheathed blade rides in it on the hip, back or thigh (gear.sheath); the kit draws it for each blade’s length (its Scabbard stretched, its Chape moved to the end; a katana’s and a wakizashi’s black lacquer).',
      pieces: () => {
        const L = 0.9;
        const lea = mat('leather', { color: '#3a2416', rough: 0.55 });
        return [
          ['Scabbard', [at(new THREE.CylinderGeometry(0.02, 0.014, L, 10), lea, [0, L / 2 + 0.05, 0], { scale: [1, 1, 0.45] })]],
          ['Chape', [at(new THREE.CylinderGeometry(0.016, 0.012, 0.05, 10), brass, [0, L + 0.04, 0], { scale: [1, 1, 0.5] })]],
          ['Locket', [at(new THREE.CylinderGeometry(0.022, 0.022, 0.04, 10), brass, [0, 0.07, 0], { scale: [1, 1, 0.5] })]],
        ];
      },
    },
    crutch: {
      id: 'kit/tools/crutch', name: 'Crutch', kg: 1.2, tags: ['gear', 'crutch', 'tool'], levels: true,
      notes: 'An elbow crutch (a lame leg’s: gear.crutch) held at its handle (the origin, in the hand): the aluminium Tube down to its rubber Tip, the Cuff round the forearm on its Cuff arm.',
      pieces: () => {
        const al = mat('aluminium', { color: '#b8bcc2' });
        return [
          ['Tube', [at(new THREE.CylinderGeometry(0.012, 0.012, 1.0, 8), al, [0, -0.5, 0])]],
          ['Cuff', [at(new THREE.TorusGeometry(0.035, 0.008, 5, 12, Math.PI * 1.3), mat('plastic', { color: '#333' }), [0, 0.2, 0])]],
          ['Cuff arm', [at(new THREE.CylinderGeometry(0.01, 0.01, 0.2, 6), al, [0, 0.1, 0])]],
          ['Tip', [at(new THREE.CylinderGeometry(0.018, 0.016, 0.04, 8), mat('rubber'), [0, -1.0, 0])]],
        ];
      },
    },
    quiver: {
      id: 'kit/tools/quiver', name: 'Quiver', kg: 0.9, tags: ['gear', 'quiver', 'archery', 'tool'], levels: true,
      notes: 'An archer’s hip quiver (WP-ARMS2, FEAT-216: made by script from numbers): its mouth at the origin, the tube down −y (0.55 m of leather, wider at the mouth), a brass Rim round the mouth, a Belt loop at its back (−z), six Arrows standing 0.14 m out of it, their Fletching. Worn at the archer’s right hip, tipped back (operator/bowRig.js wearQuiver: the bow’s rig file’s carry.quiver), where the string hand takes an arrow.',
      pieces: () => {
        const L = 0.55, out = 0.14;
        const lea = mat('leather', { color: '#4a2e1a', rough: 0.6 });
        const ash = mat('wood', { color: '#b08a5a', rough: 0.7 });
        const feather = mat('fabric', { color: '#e6e0d2', rough: 0.9 });
        // (the arrows: on a ring inside the mouth, a little splayed; each its shaft and three vanes at its nock)
        const arrows = [], vanes = [];
        for (let k = 0; k < 6; k++) {
          const a = (k / 6) * Math.PI * 2, r = k ? 0.022 : 0;
          const x = Math.cos(a) * r, z = Math.sin(a) * r;
          arrows.push(at(new THREE.CylinderGeometry(0.004, 0.004, L * 0.85 + out, 5), ash, [x, (out - L * 0.85) / 2, z]));
          for (let v = 0; v < 3; v++) {
            const b = a + (v / 3) * Math.PI * 2;
            vanes.push(at(new THREE.BoxGeometry(0.001, 0.07, 0.012), feather, [x + Math.cos(b) * 0.007, out - 0.045, z + Math.sin(b) * 0.007], { rot: [0, -b, 0] }));
          }
        }
        return [
          ['Quiver', [at(C(0.045, 0.036, L, 14, false), lea, [0, -L / 2, 0])]],
          ['Rim', [at(new THREE.TorusGeometry(0.045, 0.004, 5, 18), brass, [0, -0.01, 0], { rot: [Math.PI / 2, 0, 0] })]],
          ['Belt loop', [at(new THREE.BoxGeometry(0.05, 0.09, 0.012), lea, [0, -0.1, -0.05])]],
          ['Arrows', arrows],
          ['Fletching', vanes],
        ];
      },
    },
    banner: {
      id: 'kit/weapons/banner', name: 'Spear banner', kg: 0.3, tags: ['gear', 'banner', 'cloth', 'flag'], levels: true,
      notes: 'A swallow-tailed banner on its bar, hung below a spear’s head (the spear with a banner, HAND_WEAPONS bannerSpear): in the spear’s grip frame (the fist at the origin, the head up +y). Its cloth (Banner) in the colour the kit chooses (gear.banner), stiff with a little wave; its Bar of ash.',
      pieces: () => {
        const geo = new THREE.PlaneGeometry(0.55, 0.36, 8, 2);
        const P = geo.attributes.position;
        for (let i = 0; i < P.count; i++) {
          const x = P.getX(i) + 0.275, y = P.getY(i);
          P.setZ(i, 0.04 * Math.sin(x * 9) * (x / 0.55));
          if (x > 0.5) P.setX(i, P.getX(i) - (Math.abs(y) < 0.05 ? 0.12 : 0));
        }
        geo.computeVertexNormals();
        return [
          ['Banner', [at(geo, mat('fabric', { color: '#b3161b', side: THREE.DoubleSide }), [0.29, 1.3, 0])]],
          ['Bar', [at(new THREE.CylinderGeometry(0.004, 0.004, 0.58, 4), mat('wood', { color: '#8a6a44', rough: 0.8 }), [0.29, 1.48, 0], { rot: [0, 0, Math.PI / 2] })]],
        ];
      },
    },
    chain: {
      id: 'kit/jewellery/chain', name: 'Chain', kg: 0.02, tags: ['garment', 'jewellery', 'chain', 'worn:body'],
      notes: 'A thin chain round the neck’s base, its front lower, lying on the collarbones (his looks’ jewellery: chain), fitted on the chest (Chain @chest (small)); in his looks’ metal.',
      pieces: () => {
        const g = new THREE.TorusGeometry(0.064, 0.0012, 6, 44);
        g.scale(1, 0.86, 1);
        return [['Chain @chest (small)', [at(g, gold, [0, 1.442, 0.018], { q: new THREE.Quaternion().setFromUnitVectors(V(0, 0, 1), V(0, 0.94, 0.34).normalize()) })]]];
      },
    },
    studs: {
      id: 'kit/jewellery/studs', name: 'Ear studs', kg: 0.005, tags: ['garment', 'jewellery', 'earrings', 'worn:body'],
      notes: 'A stud in each ear lobe (his looks’ jewellery: studs), on the head (Studs @head (small)); in his looks’ metal.',
      pieces: () => [['Studs @head (small)', [1, -1].map((s) => at(new THREE.SphereGeometry(0.0028, 8, 6), gold, headToFig(s * 0.079, -0.016, -0.004)))]],
    },
    bracelet: {
      id: 'kit/jewellery/bracelet', name: 'Bracelet', kg: 0.03, tags: ['garment', 'jewellery', 'bracelet', 'worn:body'],
      notes: 'A bangle round his left wrist, along the forearm’s way (his looks’ jewellery: bracelet), on the forearm (Bracelet @foreArmL (small)); in his looks’ metal.',
      pieces: () => {
        const a = REST.foreArmL, b = REST.handL;
        const q = new THREE.Quaternion().setFromUnitVectors(V(0, 0, 1), b.clone().sub(a).normalize());
        return [['Bracelet @foreArmL (small)', [at(new THREE.TorusGeometry(0.036, 0.0035, 6, 28), gold, a.clone().lerp(b, 0.9).toArray(), { q })]]];
      },
    },
    'nose-ring': {
      id: 'kit/jewellery/nose-ring', name: 'Nose ring', kg: 0.002, tags: ['garment', 'jewellery', 'piercing', 'worn:body'],
      notes: 'A ring through the left nostril (his looks’ piercings: nose), on the head (Nose ring @head (small)); in his looks’ metal.',
      pieces: () => [['Nose ring @head (small)', [at(new THREE.TorusGeometry(0.0055, 0.001, 5, 16), gold, headToFig(0.014, -0.034, 0.104), { q: new THREE.Quaternion().setFromUnitVectors(V(0, 0, 1), V(...OP.H.x).normalize()) })]]],
    },
    'brow-bar': {
      id: 'kit/jewellery/brow-bar', name: 'Brow bar', kg: 0.002, tags: ['garment', 'jewellery', 'piercing', 'worn:body'],
      notes: 'A bar through the right brow, its two balls showing (his looks’ piercings: brow), on the head (Brow bar @head (small)); in his looks’ metal.',
      pieces: () => [['Brow bar @head (small)', [headToFig(-0.04, 0.038, 0.088), headToFig(-0.046, 0.026, 0.087)].map((p) => at(new THREE.SphereGeometry(0.0022, 8, 6), gold, p))]],
    },
    'lip-ring': {
      id: 'kit/jewellery/lip-ring', name: 'Lip ring', kg: 0.002, tags: ['garment', 'jewellery', 'piercing', 'worn:body'],
      notes: 'A ring at the lip’s left corner (his looks’ piercings: lip), on the head (Lip ring @head (small)); in his looks’ metal.',
      pieces: () => [['Lip ring @head (small)', [at(new THREE.TorusGeometry(0.005, 0.001, 5, 16), gold, headToFig(0.017, -0.062, 0.092), { q: new THREE.Quaternion().setFromUnitVectors(V(0, 0, 1), V(...OP.H.x).normalize()) })]]],
    },
    // (the pirate's own pistol and its holster, WP-REBASE: in the pistol's frame, rifle-local: x along the barrel, y up, z
    // his outside when it rides in the holster at his right hip; its grip where the figure's 9 mm's is, x 0.28, y −0.075,
    // operator/rig.js guns, so his hand holds it as it held the 9 mm and its muzzle is near the 9 mm's)
    flintlock: {
      id: 'kit/weapons/flintlock', name: 'Flintlock pistol', kg: 1.2, tags: ['gear', 'weapon', 'pistol', 'flintlock', 'wood', 'steel'], levels: true,
      notes: 'A flintlock pistol of the 1700s (WP-REBASE, FEAT-274: the pirate\u2019s own, made by script from numbers): its walnut Stock (a swept grip with a brass Butt cap, the fore-stock under the barrel), the steel Barrel (23 cm) with a brass Muzzle ring, the Lock on its right side (the plate, the cock and the frizzen), a brass Trigger guard and the Trigger, the Ramrod under the barrel. Authored in the pistol\u2019s own frame (x along the barrel, y up, its grip where the 9 mm\u2019s is): operator/rig.js setPistolLook draws it in his holster and his hand in place of the 9 mm (kit.json pistols.flintlock); it fights as the loadout\u2019s pistol.',
      pieces: () => {
        const walnut = mat('wood', { color: '#4a2c18', rough: 0.55 });
        const steel = mat('steel', { color: '#5d6064', rough: 0.45 });
        const bar = (x0, x1, r, y, m, n = 12) => at(new THREE.CylinderGeometry(r, r * 1.08, x1 - x0, n), m, [(x0 + x1) / 2, y, 0], { rot: [0, 0, Math.PI / 2] });
        return [
          ['Stock', [
            at(new THREE.BoxGeometry(0.036, 0.115, 0.028), walnut, [0.262, -0.072, 0], { rot: [0, 0, -0.55] }),
            at(new THREE.BoxGeometry(0.1, 0.03, 0.03), walnut, [0.31, -0.006, 0]),
            at(new THREE.BoxGeometry(0.19, 0.02, 0.024), walnut, [0.405, -0.004, 0]),
          ]],
          ['Butt cap', [at(new THREE.SphereGeometry(0.024, 12, 8), brass, [0.226, -0.125, 0], { scale: [1, 0.8, 0.75] })]],
          ['Barrel', [bar(0.29, 0.52, 0.0085, 0.012, steel)]],
          ['Muzzle ring', [at(new THREE.TorusGeometry(0.0095, 0.002, 6, 14), brass, [0.512, 0.012, 0], { rot: [0, Math.PI / 2, 0] })]],
          ['Lock', [
            at(new THREE.BoxGeometry(0.075, 0.024, 0.004), steel, [0.32, 0.004, 0.016]),
            at(new THREE.BoxGeometry(0.008, 0.032, 0.006), steel, [0.3, 0.026, 0.012], { rot: [0, 0, 0.45] }),
            at(new THREE.BoxGeometry(0.006, 0.026, 0.012), steel, [0.333, 0.026, 0.01], { rot: [0, 0, -0.2] }),
          ]],
          ['Trigger guard', [at(new THREE.TorusGeometry(0.019, 0.0025, 6, 14, Math.PI), brass, [0.31, -0.024, 0], { rot: [0, 0, Math.PI] })]],
          ['Trigger', [at(new THREE.BoxGeometry(0.004, 0.018, 0.004), steel, [0.308, -0.026, 0], { rot: [0, 0, 0.25] })]],
          ['Ramrod', [bar(0.33, 0.5, 0.003, -0.018, walnut, 6)]],
        ];
      },
    },
    holster: {
      id: 'kit/tools/holster', name: 'Pistol holster (leather)', kg: 0.35, tags: ['gear', 'holster', 'leather', 'tool', 'worn:belt'], levels: true,
      notes: 'A leather holster for a pistol worn on the belt (WP-REBASE, FEAT-274: the pirate\u2019s own, made by script from numbers; the soldier\u2019s thigh holster is the soldier\u2019s kit): the Pocket over the barrel and the lock, its stitched Welt round the mouth, a brass Tip at its end and the Belt loop on the side to his body. Authored in the pistol\u2019s own frame (x along the barrel, y up: the grip stands out of its mouth), placed by operator/rig.js setLoadout where the pistol rides at his right hip (kit.json holsters.belt).',
      pieces: () => {
        const lea = mat('leather', { color: '#3b2416', rough: 0.6 });
        const welt = mat('leather', { color: '#24150c', rough: 0.5 });
        return [
          ['Pocket', [at(new THREE.BoxGeometry(0.25, 0.066, 0.046), lea, [0.415, 0.002, 0])]],
          ['Welt', [at(new THREE.BoxGeometry(0.012, 0.072, 0.052), welt, [0.292, 0.002, 0])]],
          ['Tip', [at(new THREE.BoxGeometry(0.014, 0.05, 0.04), brass, [0.544, 0.002, 0])]],
          ['Belt loop', [at(new THREE.BoxGeometry(0.06, 0.07, 0.008), lea, [0.33, 0.01, -0.027])]],
        ];
      },
    },
    // (the police's duty kit, WP-KITPIC, FEAT-436: made from numbers. The holster in the pistol's frame as the leather one
    // (x along the barrel, y up, z his outside; the 9 mm's slide x 0.24..0.43, its frame under it, its trigger guard at x
    // 0.315: operator/rig.js guns): the shell over the slide and the frame from just behind the trigger guard to past the
    // muzzle, the guard covered, the rear of the slide and the grip out of its mouth under the retention hood)
    'duty-holster': {
      id: 'kit/tools/duty-holster', name: 'Duty holster (black polymer)', kg: 0.4, tags: ['gear', 'holster', 'polymer', 'plastic', 'police', 'tool', 'worn:belt'], levels: true,
      notes: 'A modern police duty holster for the 9 mm (WP-KITPIC, FEAT-436: made by script from numbers, CC0): a black moulded polymer Shell over the slide and the frame, the Trigger guard cover, the closed Muzzle end, the Retention hood over the rear of the slide (its top bar and the arms down to its pivots) and the thumb\u2019s Retention lever, and the Drop mount on the side to his body that hangs it from the duty belt. Authored in the pistol\u2019s own frame (x along the barrel, y up: the grip stands out of its mouth), placed by operator/rig.js setLoadout where the pistol rides at his right hip (kit.json holsters.duty): the patrol officer\u2019s.',
      pieces: () => {
        const poly = mat('plastic', { color: '#141516', rough: 0.55 });
        const box = (w, h, d, p, m = poly) => at(new THREE.BoxGeometry(w, h, d), m, p);
        return [
          ['Shell', [box(0.165, 0.066, 0.046, [0.3725, -0.001, 0])]],
          ['Trigger guard cover', [box(0.06, 0.026, 0.04, [0.32, -0.045, 0])]],
          ['Muzzle end', [box(0.016, 0.054, 0.038, [0.463, -0.003, 0])]],
          ['Retention hood', [box(0.02, 0.008, 0.054, [0.28, 0.037, 0]), ...[-1, 1].map((s) => box(0.012, 0.04, 0.004, [0.284, 0.017, s * 0.026]))]],
          ['Retention lever', [box(0.022, 0.012, 0.005, [0.31, 0.004, 0.0255])]],
          ['Drop mount', [box(0.075, 0.07, 0.008, [0.335, 0.0, -0.028]), box(0.03, 0.03, 0.01, [0.335, 0.0, -0.035])]],
        ];
      },
    },
    // (the duty belt fitted round his hips in the bind pose, figure space: x his left, y up, z ahead; the leather belt's
    // ring a little wider and taller, over his clothes; each pouch on the belt's ellipse at an angle from his front
    // (+ to his left), its back on the belt, its face out: the radio on his left hip, the torch at his left front, the cuff
    // case behind on his right, the holster (kit/tools/duty-holster) on his right hip by the pistol's place)
    'duty-belt': {
      id: 'kit/tools/duty-belt', name: 'Police duty belt (cuffs, radio, torch)', kg: 1.1, tags: ['gear', 'belt', 'nylon', 'polymer', 'police', 'worn:body'],
      notes: 'A police officer\u2019s duty belt (WP-KITPIC, FEAT-436: made by script from numbers, CC0): the black nylon Duty belt round his hips over his clothes with its Buckle and four Keepers, the Cuff case behind on his right, the Radio pouch on his left hip with the Radio in it (its top and antenna out of the pouch), the Torch pouch at his left front with the Torch\u2019s head out of it. Fitted on the hips (each piece @hips, authored in the bind pose), worn as an accessory (kit.json accessories.dutyBelt; the police and riot police outfits). The pistol\u2019s holster is its own object (kit/tools/duty-holster).',
      pieces: () => {
        const nylon = mat('fabric', { color: '#111214', rough: 0.85 });
        const poly = mat('plastic', { color: '#141516', rough: 0.55 });
        const steel = mat('steel', { color: '#3c3e42', rough: 0.5 });
        const RX = 0.193, RZ = 0.161, Z0 = 0.002, Y = 0.985, BH = 0.052, TOP = Y + BH / 2;
        /** On the belt at angle a (degrees from his front, + to his left), out d from it: its place and its turn. */
        const on = (a, d, y) => {
          const r = (a * Math.PI) / 180, nx = Math.sin(r) / RX, nz = Math.cos(r) / RZ, nl = Math.hypot(nx, nz);
          return { p: [RX * Math.sin(r) + (nx / nl) * d, y, Z0 + RZ * Math.cos(r) + (nz / nl) * d], rot: [0, Math.atan2(nx, nz), 0] };
        };
        const boxOn = (w, h, dp, a, y, m, out = 0.004) => {
          const P = on(a, out + dp / 2, y);
          return at(new THREE.BoxGeometry(w, h, dp), m, P.p, { rot: P.rot });
        };
        const cylOn = (r, h, a, y, m, out = 0.004, open = false) => at(new THREE.CylinderGeometry(r, r, h, 14, 1, open), m, on(a, out + r, y).p);
        const ring = at(new THREE.CylinderGeometry(1, 1, BH, 48, 1, true), nylon, [0, Y, Z0], { scale: [RX, 1, RZ] });
        return [
          ['Duty belt @hips', [ring]],
          ['Buckle @hips (small)', [boxOn(0.062, 0.05, 0.012, 0, Y, poly, 0)]],
          ['Keepers @hips (small)', [-150, -35, 35, 150].map((a) => boxOn(0.024, 0.058, 0.005, a, Y, nylon, 0))],
          ['Cuff case @hips', [boxOn(0.076, 0.09, 0.04, -150, TOP - 0.045, poly), boxOn(0.078, 0.024, 0.044, -150, TOP - 0.008, poly, 0.002)]],
          ['Radio pouch @hips', [boxOn(0.066, 0.1, 0.044, 95, TOP - 0.05, nylon)]],
          ['Radio @hips', [boxOn(0.058, 0.036, 0.036, 95, TOP + 0.016, poly, 0.008), (() => { const P = on(80, 0.008 + 0.018, TOP + 0.07); return at(new THREE.CylinderGeometry(0.005, 0.006, 0.075, 8), poly, P.p); })()]],
          ['Torch pouch @hips', [cylOn(0.021, 0.085, 45, TOP - 0.042, nylon, 0.004, true)]],
          ['Torch @hips', [cylOn(0.018, 0.034, 45, TOP + 0.014, steel, 0.007), cylOn(0.015, 0.06, 45, TOP - 0.03, steel, 0.01)]],
        ];
      },
    },
    // (the phone, WP-PHONECALL, FEAT-458: made from numbers, CC0. In its own frame: its middle at the origin, its long
    // axis +y (its top), its width along x, its screen on its front (+z); operator/phoneHold.js holds it in the grip's frame)
    cellphone: {
      id: 'kit/tools/cellphone', name: 'Smartphone', kg: 0.19, tags: ['gear', 'phone', 'cellphone', 'electronics', 'tool', 'held'], levels: true,
      notes: 'A smartphone (WP-PHONECALL, FEAT-458: made by script from numbers, CC0): a slab 147 × 71 × 7.8 mm with rounded corners and edges, its Body an anodised aluminium frame and back, its Screen of black glass on the front (a thin bezel round it, the earpiece slot above it), the Camera island on its back (three lenses and a flash), the Keys on its sides (the power key on the right, the volume keys on the left). Authored with its middle at the origin, its top +y, its screen +z. Held in the right hand through the phone clips (taken from the trouser pocket, at the ear for a call, in both hands for a text: operator/phoneHold.js, src/files/rules/phoneCalls.json).',
      pieces: () => {
        const L = 0.147, W = 0.071, T = 0.0078, R = 0.009, BV = 0.0016;
        const alu = mat('aluminium', { color: '#3a3d42', rough: 0.4 });
        const glass = mat('screen', { color: '#07080a', rough: 0.08 });
        const lens = mat('glass', { color: '#111316', rough: 0.05 });
        /** A rounded rectangle w × h, corner r, centred on the origin. */
        const rr = (w, h, r) => {
          const s = new THREE.Shape(), x0 = -w / 2, y0 = -h / 2;
          s.moveTo(x0 + r, y0);
          s.lineTo(x0 + w - r, y0);
          s.quadraticCurveTo(x0 + w, y0, x0 + w, y0 + r);
          s.lineTo(x0 + w, y0 + h - r);
          s.quadraticCurveTo(x0 + w, y0 + h, x0 + w - r, y0 + h);
          s.lineTo(x0 + r, y0 + h);
          s.quadraticCurveTo(x0, y0 + h, x0, y0 + h - r);
          s.lineTo(x0, y0 + r);
          s.quadraticCurveTo(x0, y0, x0 + r, y0);
          return s;
        };
        // (the slab: its outline less the edge's round, extruded and bevelled round to its full size)
        const body = new THREE.ExtrudeGeometry(rr(W - 2 * BV, L - 2 * BV, R - BV), { depth: T - 2 * BV, bevelEnabled: true, bevelThickness: BV, bevelSize: BV, bevelSegments: 3, curveSegments: 8 });
        body.translate(0, 0, -(T - 2 * BV) / 2);
        // (the screen: a thin glass over the front, a bezel of 1.6 mm left round it; the earpiece's slot above it)
        const screen = new THREE.ShapeGeometry(rr(W - 0.0032, L - 0.0032, R - 0.0016), 8);
        const slot = new THREE.BoxGeometry(0.012, 0.0012, 0.0004);
        // (the camera island at the back's top left, its three lenses and the flash)
        const island = new THREE.ExtrudeGeometry(rr(0.03, 0.03, 0.007), { depth: 0.0008, bevelEnabled: true, bevelThickness: 0.0003, bevelSize: 0.0003, bevelSegments: 1, curveSegments: 6 });
        const lensAt = [[-0.007, 0.007], [-0.007, -0.007], [0.007, 0.007]];
        const key = (h) => new THREE.BoxGeometry(0.0012, h, 0.0028);
        return [
          ['Body', [at(body, alu, [0, 0, 0])]],
          ['Screen', [at(screen, glass, [0, 0, T / 2 + 0.0002]), at(slot, alu, [0, L / 2 - 0.0045, T / 2 + 0.0004])]],
          ['Camera', [at(island, alu, [0.0165, L / 2 - 0.0215, -T / 2], { rot: [Math.PI, 0, 0] }), ...lensAt.map(([x, y]) => at(new THREE.CylinderGeometry(0.0045, 0.0048, 0.0016, 18), lens, [0.0165 + x, L / 2 - 0.0215 + y, -T / 2 - 0.0016], { rot: [Math.PI / 2, 0, 0] })), at(new THREE.CylinderGeometry(0.0018, 0.0018, 0.0006, 10), mat('plastic', { color: '#e8e2c8', rough: 0.3 }), [0.0235, L / 2 - 0.0285, -T / 2 - 0.0012], { rot: [Math.PI / 2, 0, 0] })]],
          ['Keys', [at(key(0.024), alu, [-W / 2 - 0.0004, 0.025, 0]), at(key(0.012), alu, [W / 2 + 0.0004, 0.035, 0]), at(key(0.012), alu, [W / 2 + 0.0004, 0.019, 0])]],
        ];
      },
    },
    tricorne: {
      id: 'kit/headgear/tricorne', name: 'Cocked hat (tricorne)', kg: 0.35, tags: ['garment', 'helmet', 'cloth', 'hat', 'worn:head'], levels: true,
      notes: 'A cocked hat of black felt, the tricorne of the 1700s (the pirate’s, the gentleman’s; FEAT-361): its round Crown, and its Brim turned up on three sides into walls, so that seen from above it is a triangle with one point over his brow and two behind his ears; a Band round the crown’s foot. Worn at the head point as the felt hat is (its brim’s foot at the origin, +z his front). Before it the pirate and the gentleman wore the brimmed felt hat, a flat disc like a sombrero (the lead’s shots, 2026-12-25).',
      pieces: () => {
        const felt = mat('fabric', { color: '#161412', rough: 0.95 });
        const G = tricorneGeometry(THREE);
        return [['Crown', [at(G.crown, felt, [0, 0, 0])]], ['Brim', [at(G.brim, felt, [0, 0, 0])]], ['Band', [at(G.band, mat('fabric', { color: '#0c0b0a', rough: 0.7 }), [0, 0, 0])]]];
      },
    },
  };
  for (const [k, D] of Object.entries(REST_GEAR)) {
    if (!want(k)) continue;
    const root = new THREE.Group();
    const parts = D.pieces().map(([name, list]) => {
      const g = new THREE.Group();
      g.name = name;
      for (const m of list) g.add(m);
      root.add(g);
      return [name, g];
    });
    // (each piece's simulation material by the look it is drawn with)
    const material = Object.fromEntries(parts.map(([name, g]) => [name, SIM_OF[g.children[0]?.material?.userData?.matSrc?.kind] ?? 'fabric']));
    const B = await bakedTextures(bakeObject(root, parts, { looks: 'mat', frame: 'own', material }));
    // (rigid pieces: what the old code drew stood still on his bones; the banner's cloth stiff, a little wave)
    for (const r of B.mesh.regions) r.phys = { ...RIGID, role: r.phys?.role ?? 'body' };
    const E0 = await entryOf(D.id, D.name, D.tags, D.kg);
    const E = { ...E0, name: D.name, tags: [...new Set(D.tags)], kg: D.kg, notes: D.notes, pieces: B.pieces.map((p) => ({ ...p, phys: { ...RIGID, role: p.phys?.role ?? 'body' } })), physics: B.physics, design: { from: 'kitGear' } };
    await store.save(E, { register: false });
    await saveDesign(store, B.mesh, { entry: E, name: D.name, design: { from: 'kitGear' } });
    if (D.levels) {
      const L = exampleLevelsOf(D.id, E);
      if (L) await saveLod(store, D.id, { levels: L.levels, thresholds: L.thresholds });
    }
    await writeOut(D.id, { notes: D.notes, category: E.category });
  }

  /* the crossbow's string: a part of the crossbow's own file (it was a line drawn by kitGear over it) */
  if (want('crossbow')) {
    const id = 'kit/weapons/crossbow';
    const E = JSON.parse(await readFile(base(id, 'entry.json'), 'utf8'));
    const M = readGlbMesh(new Uint8Array(await readFile(base(id, E.main ?? 'object.glb'))));
    if (M.regions.some((r) => r.name === 'String')) console.log('bakeWornGear: the crossbow has its string already');
    else {
    // (the string drawn back to the nut: the line's two runs as thin cords)
    const pts = [V(-0.29, 0.52, 0), V(0, 0.2, 0.03), V(0.29, 0.52, 0)];
    const cord = (a, b) => {
      const g = new THREE.CylinderGeometry(0.0012, 0.0012, a.distanceTo(b), 5, 1, true);
      g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), b.clone().sub(a).normalize()));
      g.translate(...a.clone().lerp(b, 0.5).toArray());
      return g;
    };
    const { mergeGeometries } = await import('three/examples/jsm/utils/BufferGeometryUtils.js');
    const S = mergeGeometries([cord(pts[0], pts[1]), cord(pts[1], pts[2])]);
    const n0 = M.pos.length / 3, ns = S.attributes.position.count;
    const cat = (a, b) => { const o = new Float32Array(a.length + b.length); o.set(a); o.set(b, a.length); return o; };
    const sc = new THREE.Color('#e8e2d0');
    const col = M.col ? cat(M.col, Float32Array.from({ length: ns * 3 }, (_, i) => [sc.r, sc.g, sc.b][i % 3])) : null;
    const idx = [], reg = [];
    M.regions.forEach((r, k) => { for (let i = 0; i < r.index.length; i++) idx.push(r.index[i]); for (let t = 0; t < r.index.length / 3; t++) reg.push(k); });
    for (let i = 0; i < S.index.count; i++) idx.push(S.index.getX(i) + n0);
    for (let t = 0; t < S.index.count / 3; t++) reg.push(M.regions.length);
    const byName = new Map(E.parts.map((p) => [p.name.replace(/^object \/ /, ''), p]));
    const regions = M.regions.map((r) => {
      const p = byName.get(r.name) ?? {};
      return { name: r.name, color: p.color ?? r.color, material: p.material ?? r.material, ...(p.look ? { look: p.look } : {}), ...(p.phys ? { phys: p.phys } : {}) };
    });
    regions.push({ name: 'String', color: '#e8e2d0', material: 'fabric', look: { name: 'rope', kind: 'rope', color: '#e8e2d0', draw: { color: '#e8e2d0' } }, phys: { ...RIGID } });
    // (the file's uv turned back as a design mesh has it: readGlbMesh gives three.js's)
    const mesh = { pos: cat(M.pos, S.attributes.position.array), nrm: cat(M.nrm, S.attributes.normal.array), col, uv: M.uv ? cat(Float32Array.from(M.uv, (x, i) => (i % 2 ? 1 - x : x)), new Float32Array(ns * 2)) : null, idx: Uint32Array.from(idx), reg: Uint8Array.from(reg), regions, texture: null };
    const pieces = [...(E.pieces ?? []), { id: 'piece-string', name: 'String', regions: [regions.length - 1], material: 'fabric', phys: regions.at(-1).phys, tags: [] }];
    const { lod, files: _f, shape: _s, ...keep } = E;
    const entry = { ...keep, pieces, notes: 'A crossbow as an object of pieces: Stock, Prod, Trigger, its String drawn back to the nut and a Bolt laid (Bolt, Bolt head); what a figure holds (operator/kitGear.js draws it from this file, in its grip’s frame: the fist round the origin, the head up +y).' };
    await store.save(entry, { register: false });
    await saveDesign(store, mesh, { entry, name: entry.name, design: E.design });
    const L = lod ? { levels: lod.levels, thresholds: lod.thresholds } : exampleLevelsOf(id, entry);
    if (L) await saveLod(store, id, { levels: L.levels, thresholds: L.thresholds });
    await writeOut(id, { notes: entry.notes, category: entry.category });
    }
  }

  /* the crossbow's prod across the deck (WP-XBOW): the old code's torus stood up over the stock (turned a quarter about x,
     its tips 0.15 m above the deck), its string drawn to where no tips were; laid flat across the stock's front, its
     belly forward, a little flatter (FLAT: a steel prod's shallow curve, its section wider than thick), its tips back
     on the deck; the String piece again, from those tips to the latch (the crossbow's rig file's draw.latch), spanned */
  if (want('crossbow-prod')) {
    const id = 'kit/weapons/crossbow';
    const E = JSON.parse(await readFile(base(id, 'entry.json'), 'utf8'));
    const M = readGlbMesh(new Uint8Array(await readFile(base(id, E.main ?? 'object.glb'))));
    const R = (n) => M.regions.findIndex((r) => r.name === n);
    const iP = R('Prod'), iS = R('String');
    const prodV = [...new Set(M.regions[iP].index)];
    const [lo, hi] = boxOf(Float32Array.from(prodV.flatMap((v) => [M.pos[v * 3], M.pos[v * 3 + 1], M.pos[v * 3 + 2]])));
    if (hi[2] - lo[2] < 0.1) console.log('bakeWornGear: the crossbow\'s prod lies on the deck already');
    else {
      const RIG = JSON.parse(await readFile(join(ROOT, 'public/examples/rigs/bows.rig.json'), 'utf8')).rigs.crossbow.tuning;
      const LATCH = RIG['draw.latch'].value;
      const APEX = 0.5, DECK = 0.012, FLAT = 0.55;
      const r = (hi[1] - lo[1]) / 2, yc = (lo[1] + hi[1]) / 2, zApex = hi[2] - r;
      const pos = Float32Array.from(M.pos), nrm = M.nrm ? Float32Array.from(M.nrm) : null;
      for (const v of prodV) {
        const y = M.pos[v * 3 + 1], z = M.pos[v * 3 + 2];
        // (a quarter turn about x: its height over the stock now its way forward, flattened; its thickness the deck's)
        pos[v * 3 + 1] = APEX + (z - zApex) * FLAT;
        pos[v * 3 + 2] = DECK - (y - yc);
        if (nrm) {
          const n = V(nrm[v * 3], nrm[v * 3 + 2] / FLAT, -nrm[v * 3 + 1]).normalize();
          nrm.set([n.x, n.y, n.z], v * 3);
        }
      }
      // (its tips: the points at its ends, averaged)
      const xMax = Math.max(...prodV.map((v) => Math.abs(pos[v * 3])));
      const tip = (side) => {
        const T = prodV.filter((v) => pos[v * 3] * side > xMax - 0.012);
        return V(...[0, 1, 2].map((k) => T.reduce((a, v) => a + pos[v * 3 + k], 0) / T.length));
      };
      const nut = V(0, LATCH, 0.03);
      const cord = (a, b) => {
        const g = new THREE.CylinderGeometry(0.0012, 0.0012, a.distanceTo(b), 5, 1, true);
        g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), b.clone().sub(a).normalize()));
        g.translate(...a.clone().lerp(b, 0.5).toArray());
        return g;
      };
      const { mergeGeometries } = await import('three/examples/jsm/utils/BufferGeometryUtils.js');
      const S = mergeGeometries([cord(tip(-1), nut), cord(nut, tip(1))]);
      // (the mesh again: the old string's points gone, the new string's at the end)
      const keepV = new Map();
      const idx = [], reg = [];
      M.regions.forEach((rg, k) => {
        if (k === iS) return;
        for (let i = 0; i < rg.index.length; i++) {
          const v = rg.index[i];
          if (!keepV.has(v)) keepV.set(v, keepV.size);
          idx.push(keepV.get(v));
        }
        for (let t = 0; t < rg.index.length / 3; t++) reg.push(k < iS ? k : k - 1);
      });
      const n0 = keepV.size, ns = S.attributes.position.count;
      const take = (A, w) => {
        if (!A) return null;
        const o = new Float32Array((n0 + ns) * w);
        for (const [v, j] of keepV) for (let c = 0; c < w; c++) o[j * w + c] = A[v * w + c];
        return o;
      };
      const P2 = take(pos, 3), N2 = take(nrm, 3), C2 = take(M.col, 3), U2 = take(M.uv ? Float32Array.from(M.uv, (x, i) => (i % 2 ? 1 - x : x)) : null, 2);
      P2.set(S.attributes.position.array, n0 * 3);
      N2?.set(S.attributes.normal.array, n0 * 3);
      const sc = new THREE.Color('#e8e2d0');
      if (C2) for (let i = 0; i < ns; i++) C2.set([sc.r, sc.g, sc.b], (n0 + i) * 3);
      for (let i = 0; i < S.index.count; i++) idx.push(S.index.getX(i) + n0);
      const byName = new Map(E.parts.map((p) => [p.name.replace(/^object \/ /, ''), p]));
      const regions = M.regions.filter((_, k) => k !== iS).map((rg) => {
        const p = byName.get(rg.name) ?? {};
        return { name: rg.name, color: p.color ?? rg.color, material: p.material ?? rg.material, ...(p.look ? { look: p.look } : {}), ...(p.phys ? { phys: p.phys } : {}) };
      });
      const sp = byName.get('String') ?? {};
      regions.push({ name: 'String', color: '#e8e2d0', material: 'fabric', look: sp.look ?? { name: 'rope', kind: 'rope', color: '#e8e2d0', draw: { color: '#e8e2d0' } }, phys: sp.phys ?? { ...RIGID } });
      for (let t = 0; t < S.index.count / 3; t++) reg.push(regions.length - 1);
      const mesh = { pos: P2, nrm: N2, col: C2, uv: U2, idx: Uint32Array.from(idx), reg: Uint8Array.from(reg), regions, texture: null };
      // (the pieces' regions as the mesh's now; the prod's hit zone where it lies)
      const at = new Map(regions.map((rg, k) => [rg.name, k]));
      const pieces = (E.pieces ?? []).map((p) => ({ ...p, regions: p.regions.map((k) => at.get(M.regions[k]?.name)).filter((k) => k != null) }));
      const [plo, phi] = boxOf(Float32Array.from(prodV.flatMap((v) => [pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]])));
      const r3 = (x) => Math.round(x * 1000) / 1000;
      const hitZones = (E.hitZones ?? []).map((z) => (z.linkedPart === 'Prod' ? { ...z, center: plo.map((a, k) => r3((a + phi[k]) / 2)), size: plo.map((a, k) => r3(phi[k] - a)) } : z));
      const { lod, files: _f, shape: _s, ...keep } = E;
      const entry = { ...keep, pieces, hitZones, notes: 'A crossbow as an object of pieces: Stock, Prod (across the stock’s front, on its deck), Trigger, its String from the prod’s tips spanned back to the latch, and a Bolt laid (Bolt, Bolt head); what a figure holds (operator/kitGear.js draws it from this file, in its grip’s frame: the fist round the origin, the head up +y, the deck +z; operator/crossbowRig.js draws its string, bends its prod and lays its bolt).' };
      await store.save(entry, { register: false });
      await saveDesign(store, mesh, { entry, name: entry.name, design: E.design });
      const L = lod ? { levels: lod.levels, thresholds: lod.thresholds } : exampleLevelsOf(id, entry);
      if (L) await saveLod(store, id, { levels: L.levels, thresholds: L.thresholds });
      await writeOut(id, { notes: entry.notes, category: entry.category });
    }
  }
}

await writeFile(base('index.json') + '.tmp', JSON.stringify(index, null, 1) + '\n');
await rename(base('index.json') + '.tmp', base('index.json'));
console.log('bakeWornGear: index written');

/**
 * The cocked hat's shape (FEAT-361; three.js geometries in the hat's frame: y up, +z his front, the brim's foot at y 0):
 * its crown (a lathe, a little longer front to back than across), its brim a band round the crown's foot turned up
 * along its width (a quarter bend after its first 1.5 cm), its length and turn by the way round: on three sides (his
 * back and his two front quarters) a long brim turned up near upright into a wall, at the three corners between them
 * (one over his brow, two behind his ears) a longer one turned up less, a point; felt 4 mm thick (its two faces and
 * its edge); a band round the crown's foot.
 */
function tricorneGeometry(THREE) {
  const SX = 0.96, SZ = 1.08, R0 = 0.104, T = 0.004;
  const prof = [[R0, 0], [0.106, 0.035], [0.104, 0.07], [0.096, 0.098], [0.078, 0.114], [0.045, 0.123], [0, 0.126]];
  const crown = new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(r, y)), 36);
  crown.scale(SX, 1, SZ);
  const band = new THREE.CylinderGeometry(R0 + 0.003, R0 + 0.003, 0.022, 36, 1, true);
  band.translate(0, 0.014, 0);
  band.scale(SX, 1, SZ);
  // the brim: NA ways round (from his front, +z), NS steps along its width; top face, under face, the edge between
  const NA = 72, NS = 8, deg = Math.PI / 180;
  const top = [], bot = [];
  for (let a = 0; a < NA; a++) {
    const al = (a / NA) * Math.PI * 2;
    // (how near a corner: 1 at one (his front, and 120 degrees either way), 0 mid-side)
    const be = ((((al / deg) % 120) + 120) % 120) - 60;
    const c = (Math.abs(be) / 60) ** 2;
    const L = 0.095 + 0.04 * c, A = (82 - 52 * c) * deg, flat = 0.015;
    const dx = Math.sin(al) * SX, dz = Math.cos(al) * SZ;
    let r = R0, y = 0.006;
    for (let s = 0; s <= NS; s++) {
      const u = (s / NS) * L;
      // (its turn along the width: flat at the crown, bent up over the next 3 cm, then straight)
      const k = Math.min(1, Math.max(0, (u - flat) / 0.03));
      const ang = A * k * k * (3 - 2 * k);
      if (s > 0) {
        const du = L / NS;
        r += Math.cos(ang) * du;
        y += Math.sin(ang) * du;
      }
      // (the felt's two faces: along its normal in the profile's plane, half its thickness each way)
      const nr = -Math.sin(ang), ny = Math.cos(ang);
      top.push([dx * (r + nr * T / 2), y + ny * T / 2, dz * (r + nr * T / 2)]);
      bot.push([dx * (r - nr * T / 2), y - ny * T / 2, dz * (r - nr * T / 2)]);
    }
  }
  const pos = [], idx = [];
  const id = (a, s) => ((a + NA) % NA) * (NS + 1) + s;
  for (const p of top) pos.push(...p);
  for (const p of bot) pos.push(...p);
  const B = NA * (NS + 1);
  for (let a = 0; a < NA; a++)
    for (let s = 0; s < NS; s++) {
      const i0 = id(a, s), i1 = id(a + 1, s), i2 = id(a, s + 1), i3 = id(a + 1, s + 1);
      // (the top facing up and out, the under face the other way)
      idx.push(i0, i2, i1, i1, i2, i3);
      idx.push(B + i0, B + i1, B + i2, B + i1, B + i3, B + i2);
    }
  // its edge: the outer rim's top joined to its under side
  for (let a = 0; a < NA; a++) {
    const t0 = id(a, NS), t1 = id(a + 1, NS);
    idx.push(t0, B + t0, t1, t1, B + t0, B + t1);
  }
  const brim = new THREE.BufferGeometry();
  brim.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  brim.setIndex(idx);
  brim.computeVertexNormals();
  return { crown, brim, band };
}
