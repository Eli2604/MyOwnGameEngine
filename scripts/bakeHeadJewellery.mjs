#!/usr/bin/env node
/**
 * The jewellery library (FEAT-368, WP-JEWEL: the head's, the fingers', the neck's and the arms'; FEAT-459, WP-HAIRACC: the hair's
 * accessories, a tiara, a diadem, hairbands, clips and pins, hair ties) baked into 📦 library objects from its numbers
 * (src/files/rules/headJewellery.json models, sim/headJewellery.js jewelPieces): each model kit/jewellery/<id>, its pieces
 * (ball, ring, bar, gem, a chain's links) as one region a part (Metal: the material library's metal it is made in; Stone:
 * the stone's ceramic or glass in its colour), authored in its point's frame (the origin where it meets the skin, +z out
 * of it, +y the point's up: operator/headJewels.js hangs it at each of its points on his head's frame). No hand-made
 * material, no picture (the library's thumbnailer makes one when it is opened).
 *
 *   node scripts/bakeHeadJewellery.mjs              write them all (entry.json, object.glb) and their index items
 *   node scripts/bakeHeadJewellery.mjs ear-drop     only those
 *
 * Then: node scripts/codeObjects.mjs --check and node --test test/headJewellery.test.js.
 */
import { mkdir, readFile, rename, writeFile, rm } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { LIBRARY_DIR, INDEX_FORMAT } from './devObjects.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const base = (...p) => join(ROOT, ...LIBRARY_DIR, ...p);
const only = new Set(process.argv.slice(2).filter((a) => !a.startsWith('-')));

const THREE = await import('three');
const { ModelStore } = await import('../src/objects/modelStore.js');
const { saveDesign } = await import('../src/objects/library.js');
const { mat } = await import('../src/render/materials.js');
const { bakeObject, bakedTextures } = await import('../src/objects/bakedObjects.js');
const J = await import('../src/sim/headJewellery.js');
const HAIR_BANDS = (await import('../src/sim/hairAccessories.js')).HAIR_ACC.bands;

const KIT_CATEGORY = 'Kit (gear, garments, helmets, weapons)';
const RIGID = { role: 'metal part', body: 'rigid', wind: 'none', stiffness: 1, hit: 'weak', bounce: 0.1, friction: 0.6, damping: 0 };
/** The simulation's material by the look's kind (the metals brass's, the stones ceramic or glass). */
const SIM_OF = { gold: 'brass', brass: 'brass', bronze: 'brass', silver: 'steel', steel: 'steel', ceramic: 'ceramic', glass: 'glass', plastic: 'plastic', fabric: 'fabric', rubber: 'rubber' };

const store = new ModelStore();
const index = JSON.parse(await readFile(base('index.json'), 'utf8'));
if (index.format !== INDEX_FORMAT) throw new Error('index.json: not the project objects index');

const V = (a) => new THREE.Vector3(a[0], a[1], a[2]);
/** A piece's mesh in the point's frame. */
function pieceMesh(p, metal) {
  let g;
  if (p.type === 'ball') g = new THREE.SphereGeometry(p.r, 12, 8).translate(...p.c);
  else if (p.type === 'gem') {
    // (a necklace's beads, dozens of them: coarser)
    g = p.bead ? new THREE.SphereGeometry(p.r, 10, 7) : new THREE.SphereGeometry(p.r, 14, 10);
    if (p.stretch) g.scale(...p.stretch);
    g.translate(...p.c);
  } else if (p.type === 'bar') {
    const a = V(p.a), b = V(p.b);
    g = new THREE.CylinderGeometry(p.r, p.r, a.distanceTo(b), 8, 1, false);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V([0, 1, 0]), b.clone().sub(a).normalize()));
    g.translate(...a.clone().lerp(b, 0.5).toArray());
  } else if (p.type === 'ring') {
    // (its segments by its size: a chain's small links few, a large hoop round)
    const segs = Math.max(8, Math.min(48, Math.round(p.R * 6000)));
    // (a chain's links, a hundred of them: coarse, a millimetre's wire hides it)
    g = p.link ? new THREE.TorusGeometry(p.R, p.r, 4, 8) : new THREE.TorusGeometry(p.R, p.r, p.R < 0.002 ? 4 : 6, Math.max(8, Math.round((segs * p.arc) / 360)), (p.arc * Math.PI) / 180);
    g.rotateZ((p.spin * Math.PI) / 180);
    // (a flat band: its tube stretched along its axis)
    if (p.stretch) g.scale(...p.stretch);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V([0, 0, 1]), V(p.axis)));
    g.translate(...p.c);
  } else if (p.type === 'disc') {
    g = new THREE.CylinderGeometry(p.r, p.r, p.h, 20, 1, false);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V([0, 1, 0]), V(p.axis)));
    g.translate(...p.c);
  } else throw new Error(`a piece of type ${p.type}`);
  const S = p.part === 'stone' ? J.JEWEL_STONES[p.stone] : null;
  const m = S ? mat(S.kind, { color: S.color }) : mat(metal);
  return new THREE.Mesh(g, m);
}

const ids = Object.keys(J.JEWEL_MODELS).filter((k) => !only.size || only.has(k));
for (const k of ids) {
  const M = J.JEWEL_MODELS[k], id = J.jewelObjectId(k);
  const root = new THREE.Group();
  const groups = new Map();
  for (const p of J.jewelPieces(k)) {
    const name = p.part === 'stone' ? `Stone ${J.JEWEL_STONES[p.stone].label} (small)` : 'Metal (small)';
    if (!groups.has(name)) {
      const g = new THREE.Group();
      g.name = name;
      root.add(g);
      groups.set(name, g);
    }
    groups.get(name).add(pieceMesh(p, M.metal));
  }
  const parts = [...groups.entries()];
  const material = Object.fromEntries(parts.map(([name, g]) => [name, SIM_OF[g.children[0]?.material?.userData?.matSrc?.kind] ?? 'brass']));
  const B = await bakedTextures(bakeObject(root, parts, { looks: 'mat', frame: 'own', material }));
  for (const r of B.mesh.regions) r.phys = { ...RIGID };
  const at = M.at.map((p) => J.pointLabel(p).toLowerCase()).join(' and ');
  const onBody = M.at.some((p) => J.BODY_POINTS[p]), inHair = !!M.hair;
  // (FEAT-459: worn in the hair, its frame by its way of sitting: sim/hairAccessories.js)
  const frame = inHair
    ? M.hair.band
      ? `its band's frame (src/files/rules/hairAccessories.json bands.${M.hair.band}: the band's middle, +x to its arc's middle, +z its plane's normal, its inner side ${HAIR_BANDS[M.hair.band]?.R0} m out: bent to his skull when worn)`
      : M.hair.patch
        ? 'its place on the hair (+z out of the head, +y along the hair)'
        : `its ring round +z (inner radius ${M.hair.tie.R0} m: scaled across to the hair it ties)`
    : onBody
      ? 'the ring\'s middle, +z along the limb or the finger (a ring at a finger of 9 mm radius, sized to his)'
      : 'the origin where it meets the skin, +z out of it';
  const notes = `${M.name} (the jewellery library, ${inHair ? 'FEAT-459: worn in the hair, ' : 'FEAT-368: '}kind ${M.kind}), worn at ${at}; in ${J.JEWEL_METALS[M.metal].toLowerCase()} (his looks' metal over it where he has one)${inHair ? ', its other parts in their own stuff' : ''}. Authored in ${inHair ? frame : `its point's frame (${frame})`}: operator/headJewels.js hangs it on him; baked from src/files/rules/headJewellery.json by scripts/bakeHeadJewellery.mjs.`;
  const had = await readFile(base(id, 'entry.json'), 'utf8').then(JSON.parse).catch(() => null);
  const E = {
    id,
    name: M.name,
    tags: ['garment', 'jewellery', ...(inHair ? ['hair accessory', 'worn:hair'] : onBody ? ['worn:body'] : ['piercing', 'worn:head']), `jewel:${M.kind}`],
    category: KIT_CATEGORY,
    source: 'designed',
    created: had?.created ?? 1767225600000,
    rev: had?.rev ?? 0,
    notes,
    kg: M.kg,
    transform: { scale: 1, height: null, up: 'y', rot: [0, 0, 0], pivot: 'origin' },
    pieces: B.pieces.map((p) => ({ ...p, phys: { ...RIGID } })),
    physics: B.physics,
    design: { from: 'headJewellery' },
    jewel: { model: k, kind: M.kind, at: M.at, metal: M.metal },
  };
  await store.save(E, { register: false });
  await saveDesign(store, B.mesh, { entry: E, name: M.name, design: { from: 'headJewellery' } });
  // (written into the project's library and its index)
  const S = await store.get(id);
  const files = await store.files(id);
  const dir = base(id);
  await rm(dir, { recursive: true, force: true });
  await mkdir(dir, { recursive: true });
  for (const f of files) await writeFile(join(dir, f.name), Buffer.from(f.data));
  const when = new Date().toISOString();
  const { thumb: _t, ...body } = S;
  await writeFile(join(dir, 'entry.json'), JSON.stringify({ ...body, notes, category: KIT_CATEGORY, jewel: E.jewel, savedAt: when }, null, 1).replace(/\n/g, '\r\n') + '\r\n');
  const item = { id, name: S.name, rev: S.rev ?? 0, savedAt: when, files: files.map((f) => f.name) };
  // (in its place where it was, else at the end: the rest of the index as it is)
  const ix = index.items.findIndex((x) => x.id === id);
  if (ix >= 0) index.items[ix] = item;
  else index.items.push(item);
  console.log(`bakeHeadJewellery: ${id} (${files.map((f) => `${f.name} ${(f.data.length / 1024).toFixed(1)} kB`).join(', ')})`);
}
await writeFile(base('index.json') + '.tmp', JSON.stringify(index, null, 1).replace(/\n/g, '\r\n') + '\r\n');
await rename(base('index.json') + '.tmp', base('index.json'));
console.log(`bakeHeadJewellery: ${ids.length} objects, index written`);
