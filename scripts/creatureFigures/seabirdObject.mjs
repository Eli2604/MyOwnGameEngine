/**
 * The penguin's and the goose's 📦 library objects from their figures (WP-SEABIRDS, FEAT-475; makeSeabirds.mjs --install),
 * as goatObject.mjs makes the goat's: the figure beside the object (figure.glb: what the world draws), the bird as the
 * world builds it from it (render/animals.js buildAnimal, its first coat), standing (poseAnimal 'stand'), baked as its
 * mesh (object.glb: its colours by vertex, its plumage's as its feathers' shader draws it about; regions Body, Head,
 * WingL, WingR, Tail, Legs by the node each part hangs from), its levels (lod1, lod2: the gull's recipes), pivots for the
 * head, the wings and the tail (the gull's rig kind), its pieces, part physics and body, head and wing hit zones. Its
 * entry's coats, feather tracts and species kept. No picture: the lead bakes its thumb.
 *
 *   seabirdObject(id, species, figure.glb) → a line saying what was written
 */
import { copyFile, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { ROOT } from './lib.mjs';
import { LIBRARY_DIR, INDEX_FORMAT } from '../devObjects.mjs';

const base = (...p) => join(ROOT, ...LIBRARY_DIR, ...p);
const sRGB = (v) => Math.round(Math.max(0, Math.min(1, v)) ** (1 / 2.2) * 255);
const hexGamma = (c) => '#' + c.map((v) => sRGB(v).toString(16).padStart(2, '0')).join('');
const RIGID = { role: 'body', body: 'rigid', wind: 'none', stiffness: 1, hit: 'normal', bounce: 0.1, friction: 0.6, damping: 0 };
const TAIL = { role: 'tail', body: 'soft', wind: 'flutter', stiffness: 0.3, hit: 'normal', bounce: 0.3, friction: 0.7, damping: 0.3 };
const LEGS = { role: 'metal part', body: 'rigid', wind: 'none', stiffness: 1, hit: 'armour', bounce: 0.1, friction: 0.6, damping: 0 };
const REGIONS = ['Body', 'Head', 'WingL', 'WingR', 'Tail', 'Legs'];

export async function seabirdObject(ID, sp, FIG) {
  globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };
  const THREE = await import('three');
  // (the figure beside its object first: the world's builder reads it from there)
  await copyFile(FIG, base(ID, 'figure.glb'));
  const { ModelStore } = await import('../../src/objects/modelStore.js');
  const { saveDesign, saveLod } = await import('../../src/objects/library.js');
  const { centreOnBase } = await import('../../src/objects/meshBuild.js');
  const { SPECIES, COATS } = await import('../../src/files/creatures.js');
  const A = await import('../../src/render/animals.js');
  await A.animalFiguresReady([sp]);
  const S = SPECIES[sp];
  const F = A.buildAnimal(sp, S.coats[0], 1, { seed: 0.3, male: false, winter: 0 });
  if (!F) throw new Error(`${sp}: its figure not read`);
  A.poseAnimal(F, { species: sp, anim: 'stand', speed: 0, p: [0, 0, 0], yaw: 0, seed: 0.3 }, 0, 0);
  F.root.updateMatrixWorld(true);
  const coat = COATS[S.coats[0]];
  // (which region a part is of: the node it hangs from)
  const tags = new Map([[F.head, 'Head'], [F.tail, 'Tail'], ...F.wings.map((w) => [w.shoulder, w.sgn > 0 ? 'WingL' : 'WingR']), ...F.legs.map((l) => [l.hip, 'Legs'])]);
  const regionOf = (o) => {
    for (let q = o; q; q = q.parent) if (tags.has(q)) return tags.get(q);
    return 'Body';
  };
  // (a feather part's colour about as its shader draws it: below its belly's, above its base; the head and neck its
  // own; a plain part its colour)
  const pattern = coat.pattern ?? 10;
  const colourOf = (o, nY, ny) => {
    const fd = o.material?.userData?.feather;
    if (!fd) return o.material.color ?? new THREE.Color(0.5, 0.5, 0.5);
    const part = fd.part;
    if (part === 4) return new THREE.Color(...(pattern === 15 ? coat.mane : coat.base));
    if (part === 3) return new THREE.Color(...(pattern === 15 ? coat.stripe : coat.base));
    if (part === 1 || part === 2) return new THREE.Color(...(ny < 0 ? coat.belly : pattern === 15 ? coat.stripe : coat.base));
    return new THREE.Color(...(nY < -0.08 ? coat.belly : coat.base));
  };
  const P = [], C = [], I = [], R = [];
  const v = new THREE.Vector3(), n = new THREE.Vector3(), nl = new THREE.Vector3(), nm = new THREE.Matrix3();
  F.root.traverse((o) => {
    // (not its close face's parts: the world's close rungs' own, render/creatureFace.js)
    if (!o.isMesh || !o.geometry?.attributes?.position || F.faceParts?.has(o)) return;
    for (let q = o; q; q = q.parent) if (!q.visible) return;
    const mt = Array.isArray(o.material) ? o.material[0] : o.material;
    if (!mt || mt.transparent || mt.opacity < 1) return;
    const G = o.geometry, Pa = G.attributes.position, Na = G.attributes.normal;
    nm.getNormalMatrix(o.matrixWorld);
    const reg = REGIONS.indexOf(regionOf(o));
    const b0 = P.length / 3;
    for (let i = 0; i < Pa.count; i++) {
      v.fromBufferAttribute(Pa, i);
      if (o.isSkinnedMesh) o.applyBoneTransform(i, v);
      v.applyMatrix4(o.matrixWorld);
      P.push(v.x, v.y, v.z);
      if (Na) nl.fromBufferAttribute(Na, i), n.copy(nl).applyMatrix3(nm).normalize();
      else nl.set(0, 1, 0), n.set(0, 1, 0);
      const c = colourOf({ material: mt }, nl.y, nl.y);
      C.push(c.r, c.g, c.b);
    }
    const idx = G.index ? G.index.array : Array.from({ length: Pa.count }, (_, k) => k);
    for (let t = 0; t < idx.length; t += 3) {
      I.push(b0 + idx[t], b0 + idx[t + 1], b0 + idx[t + 2]);
      R.push(reg);
    }
  });
  // (each region's colour its vertices' mean)
  const sums = REGIONS.map(() => [0, 0, 0, 0]);
  for (let t = 0; t < I.length; t++) {
    const r = R[Math.floor(t / 3)], k = I[t] * 3;
    (sums[r][0] += C[k]), (sums[r][1] += C[k + 1]), (sums[r][2] += C[k + 2]), sums[r][3]++;
  }
  const used = REGIONS.map((_, r) => sums[r][3] > 0);
  const remap = [];
  const regions = [];
  REGIONS.forEach((name, r) => {
    if (!used[r]) return;
    remap[r] = regions.length;
    const s = sums[r];
    regions.push({ name, color: hexGamma([s[0] / s[3], s[1] / s[3], s[2] / s[3]]), material: name === 'Legs' ? 'skin' : 'cotton' });
  });
  const m = { pos: Float32Array.from(P), idx: Uint32Array.from(I), reg: Uint8Array.from(R.map((r) => remap[r])), regions, col: Float32Array.from(C), uv: null, texture: null };
  const d = centreOnBase(m);
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < m.pos.length; i += 3) for (let c = 0; c < 3; c++) (lo[c] = Math.min(lo[c], m.pos[i + c])), (hi[c] = Math.max(hi[c], m.pos[i + c]));
  const r3 = (x) => +x.toFixed(3);
  const at = (o) => {
    o.getWorldPosition(v);
    return [r3(v.x + d[0]), r3(v.y + d[1]), r3(v.z + d[2])];
  };
  const body = at(F.body), head = at(F.head), tail = at(F.tail);
  const [wl, wr] = [F.wings.find((w) => w.sgn > 0), F.wings.find((w) => w.sgn < 0)].map((w) => at(w.shoulder));
  const rig = {
    kind: 'pivots', like: 'bird', forward: '+z', yaw: 0, scale: 1,
    height: r3(hi[1] - lo[1]), length: r3(hi[2] - lo[2]), width: r3(hi[0] - lo[0]), body,
    pivots: [
      { name: 'head', label: 'Head', role: 'other', parent: 'body', at: head, axis: [0, 1, 0], min: -1.2, max: 1.2, parts: ['Head'] },
      { name: 'wingL', label: B(F).flipper ? 'Flipper (left)' : 'Wing (left)', role: 'other', parent: 'body', at: wl, axis: [0, 0, 1], min: -1.25, max: 1.1, parts: ['WingL'] },
      { name: 'wingR', label: B(F).flipper ? 'Flipper (right)' : 'Wing (right)', role: 'other', parent: 'body', at: wr, axis: [0, 0, 1], min: -1.1, max: 1.25, parts: ['WingR'] },
      { name: 'tail', label: 'Tail', role: 'other', parent: 'body', at: tail, axis: [1, 0, 0], min: -0.6, max: 0.6, parts: ['Tail'] },
    ],
  };
  const PHYS = { Body: RIGID, Head: RIGID, WingL: RIGID, WingR: RIGID, Tail: TAIL, Legs: LEGS };
  const pieces = regions.map((r, k) => ({ id: `piece-${r.name.toLowerCase()}`, name: r.name, regions: [k], material: r.material, phys: PHYS[r.name], tags: /^Wing/.test(r.name) ? ['creature part'] : [] }));
  const L = S.length, kg = S.kg;
  const hitZones = [
    { id: 'zone-body', name: 'Body', shape: 'sphere', center: body, size: [r3((B(F).body?.[0] ?? 0.11) * 2.2 * L), r3((B(F).body?.[0] ?? 0.11) * 2.2 * L), r3((B(F).body?.[2] ?? 0.27) * 2 * L)], multiplier: 1, hp: Math.max(8, Math.round(kg * 4)), effect: 'blood', linkedPart: 'Body' },
    { id: 'zone-head', name: 'Head', shape: 'sphere', center: head, size: [r3(B(F).head * 2.4 * L), r3(B(F).head * 2.4 * L), r3(B(F).head * 2.6 * L)], multiplier: 1.8, hp: Math.max(3, Math.round(kg * 1.2)), effect: 'fatal', linkedPart: 'Head' },
    { id: 'zone-wings', name: B(F).flipper ? 'Flippers' : 'Wings', shape: 'box', center: [0, r3((wl[1] + wr[1]) / 2), r3((wl[2] + wr[2]) / 2)], size: [r3(hi[0] - lo[0]), r3(0.12 * L), r3(0.3 * L)], multiplier: 1.5, hp: Math.max(4, Math.round(kg * 2)), effect: 'slow', linkedPart: 'WingL' },
  ];
  const old = JSON.parse(await readFile(base(ID, 'entry.json'), 'utf8'));
  const store = new ModelStore();
  const entry = { id: ID, name: old.name, tags: [...new Set([...(old.tags ?? []), 'rigged'])], category: old.category, kind: 'creature', kg, created: old.created, rev: 1, rig, pieces, hitZones, physics: { environment: B(F).flipper ? 'land' : 'air', gravity: 1, buoyancy: B(F).flipper ? 0.2 : 0, wind: 1 } };
  let E = await saveDesign(store, m, { entry: { ...entry, source: 'designed', design: { from: 'example' } }, name: entry.name, design: { from: 'example' } });
  E = await saveLod(store, ID, { thresholds: [80, 20], levels: [{ method: 'decimate', params: { ratio: 0.4 }, from: 0 }, { method: 'decimate', params: { ratio: 0.3 }, from: 1, drop: 0.03, materials: 3 }] });
  const files = (await store.files(ID)).filter((f) => f.name !== 'figure.glb');
  for (const f of files) await writeFile(base(ID, f.name), Buffer.from(f.data));
  const figSize = (await readFile(base(ID, 'figure.glb'))).length;
  const all = [...E.files.filter((f) => f.name !== 'figure.glb')];
  all.splice(1, 0, { name: 'figure.glb', type: 'model/gltf-binary', size: figSize });
  const when = '2027-01-01T12:00:00.000Z';
  const { thumb: _t, ...rest } = E;
  const motion = { model: 'creature', parts: pieces.map((p) => ({ name: p.name, phys: p.phys })), rig };
  // (its rev 2: the data entry's 1, then its figure and mesh; saveDesign and saveLod each count one up)
  const out = { ...rest, rev: 2, files: all, thumb: null, motion, savedAt: when, notes: NOTES[sp], species: sp, coats: old.coats, featherTracts: old.featherTracts };
  await writeFile(base(ID, 'entry.json'), JSON.stringify(out, null, 1) + '\n');
  const index = JSON.parse(await readFile(base('index.json'), 'utf8'));
  if (index.format !== INDEX_FORMAT) throw new Error('index.json: not the project objects index');
  const it = index.items.find((x) => x.id === ID);
  if (!it) throw new Error(`${ID}: not in the index`);
  Object.assign(it, { name: out.name, rev: out.rev ?? 0, savedAt: when, files: all.map((f) => f.name) });
  await writeFile(base('index.json') + '.tmp', JSON.stringify(index, null, 1) + '\n');
  await rename(base('index.json') + '.tmp', base('index.json'));
  await rm(base('index.json') + '.tmp', { force: true });
  return `seabirdObject: ${ID} (${all.map((f) => `${f.name} ${Math.round(f.size / 1024)} kB`).join(', ')}; ${m.idx.length / 3} triangles)`;
}
const B = (F) => F.B;

const NOTES = {
  penguin:
    'The gentoo penguin of the Falklands (WP-FALKLANDS2, WP-SEABIRDS; FEAT-475), its body its own (figure.glb beside it, made by scripts/creatureFigures/makeSeabirds.mjs from bodies/seabirds.body.json; render/animals.js draws it): an upright spindle of a body, short flat flippers with no flight feathers, a stout neck, its slender orange bill with its dark ridge and the white band over its crown from eye to eye, its legs set far back, webbed feet; it waddles, slides on its belly and swims under with its flippers as wings (src/files/rules/birds.json penguin). Its mesh here is the figure standing, baked (body, head, flippers, tail and legs, with head, flipper and tail pivots, part physics and hit zones); its coat and feather tracts this entry\'s.',
  goose:
    'The upland goose of the Falklands (WP-FALKLANDS2, WP-SEABIRDS; FEAT-475), its body its own (figure.glb beside it, made by scripts/creatureFigures/makeSeabirds.mjs from bodies/seabirds.body.json; render/animals.js draws it): a heavy body, a long neck, a short broad flat bill with its nail, a goose\'s broad wing (white forewing, black primaries, a dark speculum), webbed feet; the gander white-headed and barred, the goose rufous; it waddles, grazes, swims and flies with a slow deep beat (src/files/rules/birds.json goose). Its mesh here is the figure standing, baked (body, head, wings, tail and legs, with head, wing and tail pivots, part physics and hit zones); its coats and feather tracts this entry\'s.',
};
