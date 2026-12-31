// WP-APEFUR (FEAT-377, round 442): FEAT-377's left work after WP-FURBRUSH. The apes' and monkeys' sculpted fur in the coat
// zones the other creatures have (their species' coat in its entry, an ape's own groom over it: shaved, thinned, a zone of its
// own with its colours); a creature's clippings kept off its body (they rest on it, are pushed out of it); the dog head's groom
// saved into its 📦 entry (animalHead.groom), read back from it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { HAIR_MASK, normalizeZones, paintZone } from '../src/sim/hairMask.js';
import { coatZones } from '../src/sim/coatZones.js';
import { hideGroom } from '../src/sim/kindGroom.js';
import { fitCollider, clusterPoints, CLIP } from '../src/sim/hairClippings.js';
import { HairClippings, bodyColliders } from '../src/operator/hairClippings.js';
import { pushOut } from '../src/operator/hairChains.js';
import { entryWithHeadGroom, saveAnimalHeadGroom, registerAnimalHead, loadAnimalHead } from '../src/objects/animalHead.js';

// (a zone of its own wins where its grow is full: its stroke's falloff constant, so it is there at its middle)
const coatStroke = (pts, op = 'shave', r = HAIR_MASK.brush.radius.coat, strength = 1, falloff = 'smooth') => ({ pts, r, strength, falloff, op, depth: HAIR_MASK.brush.presetDepth.coat });

test('hideGroom: a zone of its own with colours paints its root (linear) where it wins and sets the tip’s shade; none without', () => {
  const n = 3, P = [0, 0.3, 0.1, 0.5, 0.9, -0.4, -0.5, 0.9, -0.4];
  const src = { count: n, normal: new Float32Array([0, 1, 0, 0, 1, 0, 0, 1, 0]), own: () => 0.02, rest: (i) => [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]] };
  const names = ['trunk', 'trunk', 'trunk'], regions = { trunk: { len: 0.02, dens: 1, root: '#202020', tip: '#202020' } };
  assert.equal(hideGroom(src, names, regions, {}).paint, null, 'no zones: no paint');
  const zones = normalizeZones(paintZone(null, 'blaze', [coatStroke([[0, 0.3, 0.1]], 'grow', undefined, 1, 'constant')], { creature: true, props: { len: 0.03, root: '#ffffff', tip: '#808080' } }).groom.zones, { creature: true });
  const G = hideGroom({ ...src, zones: coatZones(zones) }, names, regions, {});
  assert.ok(G.paint, 'its colours painted');
  assert.ok(G.paint[3] > 0.5 && Math.abs(G.paint[0] - 1) < 1e-6, `white where it grows (${[...G.paint.slice(0, 4)]})`);
  assert.equal(G.paint[7], 0, 'none where it does not');
  assert.ok(G.groom[2] < 1, 'its tip darker than its root');
});

test('an ape’s and a monkey’s sculpted fur reads the coat zones: its species’ coat’s on the template, its own groom on shells of its own', async () => {
  const { apeTemplate, groomSculptFur, sculptFurOf, sculptZones } = await import('../src/render/apes.js');
  const { monkeyTemplate } = await import('../src/render/monkeys.js');
  const { BONES, buildOf } = await import('../src/render/apeAnatomy.js');
  const { MBONES, monkeyBuild } = await import('../src/render/monkeyAnatomy.js');
  const P = await import('../src/sim/groomPresets.js');
  await P.loadSpeciesPresets();
  for (const [T, sp, names] of [
    [apeTemplate(buildOf('gorilla', 'silverback')), 'gorilla', BONES.map((b) => b[0])],
    [monkeyTemplate(monkeyBuild('macaque', 'macaque')), 'macaque', MBONES.map((b) => b[0])],
  ]) {
    const M = T.sculptLod(2);
    const g = T.furGeometry(0);
    assert.equal(groomSculptFur(T, sp, names), true, sp);
    const kind = Float32Array.from(g.attributes.aKindG.array);
    // (a furred vertex high on its back: the shave's middle)
    let i0 = -1;
    for (let i = 0; i < M.vertices; i++) if (M.fur[i] > 0 && !(M.bare[i] > 0.5) && kind[i * 4 + 1] > 0.5 && (i0 < 0 || M.position[i * 3 + 1] > M.position[i0 * 3 + 1])) i0 = i;
    assert.ok(i0 >= 0, `${sp}: a furred vertex`);
    const at = [M.position[i0 * 3], M.position[i0 * 3 + 1], M.position[i0 * 3 + 2]];
    const shave = paintZone(null, 'coat', [coatStroke([at], 'shave', 0.08)], { creature: true }).groom;
    // its own groom: the coat shaved there, on shells of its own; the template's as its kind has them
    const F = { T, m: { groom: { v: 1, zones: shave.zones } }, coatCards: null };
    groomSculptFur(T, sp, names, F);
    assert.ok(F.furOwn, `${sp}: its own groom’s shells`);
    const own = sculptFurOf(F, 0);
    assert.notEqual(own, g, 'not the template’s');
    assert.equal(own.attributes.position, g.attributes.position, 'sharing its skin');
    assert.ok(own.attributes.aKindG.array[i0 * 4 + 1] < kind[i0 * 4 + 1] * 0.5, `${sp}: thinned where shaved (${own.attributes.aKindG.array[i0 * 4 + 1]} of ${kind[i0 * 4 + 1]})`);
    assert.deepEqual([...g.attributes.aKindG.array.slice(i0 * 4, i0 * 4 + 2)], [...kind.slice(i0 * 4, i0 * 4 + 2)], 'the template’s untouched');
    assert.equal(sculptFurOf(F, 0), own, 'kept');
    // its species' coat with a zone of its own (as saved into its entry): the template's shells read it, coloured there
    const K = P.speciesPreset(sp, sp).groom;
    const blaze = paintZone(null, 'blaze', [coatStroke([at], 'grow', 0.08, 1, 'constant')], { creature: true, props: { len: 0.03, dens: 1, root: '#e0e0e0', tip: '#e0e0e0' } }).groom;
    assert.equal(sculptZones({ ...K, zones: blaze.zones }, null), blaze.zones);
    assert.equal(sculptZones({ ...K, zones: blaze.zones }, { zones: shave.zones }), shave.zones, 'its own zones over its kind’s');
    P.keepGroomPreset(sp, sp, { ...K, zones: blaze.zones });
    try {
      F.m.groom = null;
      groomSculptFur(T, sp, names, F);
      assert.equal(F.furOwn, null, 'no own groom: its kind’s');
      assert.ok(T.kindGroom.Z, `${sp}: its coat’s zones read`);
      const c = g.attributes.color.array;
      assert.notEqual(c, M.color, 'its own colours');
      assert.ok(c[i0 * 3] > M.color[i0 * 3] + 0.1, `${sp}: pale where its zone grows (${c[i0 * 3]} over ${M.color[i0 * 3]})`);
    } finally {
      P.forgetGroomPreset(sp, sp);
    }
    groomSculptFur(T, sp, names, F);
    assert.equal(g.attributes.color.array, M.color, `${sp}: its sculpt's colours again`);
  }
});

test('fitCollider: a rounded box round the points along their own axes; clusterPoints splits a mesh into parts', () => {
  const pts = [];
  let s = 7;
  const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 600; i++) {
    const t = r() * 2 * Math.PI, ph = Math.acos(2 * r() - 1);
    pts.push(0.3 * Math.sin(ph) * Math.cos(t) + 1, 0.1 * Math.sin(ph) * Math.sin(t), 0.05 * Math.cos(ph));
  }
  const c = fitCollider(pts, { q: 0.9, scale: 1, minPoints: 4 });
  assert.ok(Math.abs(Math.abs(c.u[0]) - 1) < 0.02, 'its long axis along x');
  assert.ok(c.L > 0.3 && c.L < 0.6, `its length (${c.L})`);
  const p = [1, 0.01, 0.005];
  assert.equal(pushOut(p, c, 0), true, 'a point inside pushed out');
  assert.equal(pushOut([1, 0.5, 0], c, 0), false, 'one outside left');
  assert.equal(fitCollider([0, 0, 0, 1, 1, 1], CLIP.coat.collide), null, 'too few points');
  const K = clusterPoints(pts, 3);
  assert.equal(K.length, 3);
  assert.equal(K.reduce((a, k) => a + k.length, 0), pts.length);
});

test('a creature’s clippings are kept off its body: pushed out where sprayed inside, resting on it; moved with its bones', () => {
  // a box body on one bone, skinned, its root moved and scaled as a figure's is
  const geo = new THREE.BoxGeometry(0.6, 0.3, 0.3, 6, 3, 3).translate(0, 0.6, 0);
  const n = geo.attributes.position.count;
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(new Uint16Array(n * 4), 4));
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(Float32Array.from({ length: n * 4 }, (_, i) => (i % 4 ? 0 : 1)), 4));
  const root = new THREE.Group();
  root.position.set(2, 0, 1);
  root.scale.setScalar(1.2);
  const bone = new THREE.Bone();
  root.add(bone);
  const mesh = new THREE.SkinnedMesh(geo, new THREE.MeshBasicMaterial());
  root.add(mesh);
  mesh.bind(new THREE.Skeleton([bone]), new THREE.Matrix4());
  root.updateMatrixWorld(true);
  const B = bodyColliders([mesh], root);
  assert.ok(B?.cols.length === 1, 'one part a bone');
  const inside = [0, 0.6, 0];
  assert.ok(B.cols.some((c) => pushOut(inside.slice(), c, 0)), 'its middle inside it');
  // sprayed into it: out of it after a step, and lying on it or the floor, not inside
  const C = new HairClippings({ group: root }, { floor: 0, body: () => [mesh] });
  const w = new THREE.Vector3(0, 0.6, 0).applyMatrix4(root.matrixWorld).toArray();
  assert.ok(C.spray({ world: w, radius: 0.05, strength: 1, colour: [0.2, 0.2, 0.2], len: 0.01 }) > 0);
  for (let k = 0; k < 120; k++) C.tick(1 / 60);
  const cols = C.bodyCols();
  let inBody = 0;
  for (const c of C.sim.list) for (const p of [c.a, c.b]) if (cols.some((q) => pushOut(p.slice(), q, -0.003))) inBody++;
  assert.equal(inBody, 0, 'none left inside its body');
  // its bone moved: its collider with it
  bone.position.set(0, 0.5, 0);
  root.updateMatrixWorld(true);
  const moved = C.bodyCols()[0];
  assert.ok(Math.abs((moved.a[1] + moved.b[1]) / 2 - 1.1) < 0.05, `carried up by its bone (${(moved.a[1] + moved.b[1]) / 2})`);
  // a boneless mesh (the dog head): its parts in clusters
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.1, 16, 12));
  const g2 = new THREE.Group();
  g2.add(head);
  const H = bodyColliders([head], g2);
  assert.equal(H.cols.length, Math.min(CLIP.coat.collide.clusters, H.cols.length));
  assert.ok(H.cols.length > 1, 'more than one part');
  C.dispose();
});

test('the dog head’s groom saved into its entry’s animalHead (its old top-level groom taken off), read back from it', async () => {
  const id = 'anatomy/animal-heads/dog';
  const E = { id, name: 'Dog head', files: [], thumbFile: 'thumb.webp', groom: { v: 1, old: true }, animalHead: { v: 1, cloth: 'dog', sculpt: { prims: [] } } };
  const groom = { v: 1, regions: { head: { len: 0.01 } } };
  const W = entryWithHeadGroom(E, groom);
  assert.deepEqual(W.animalHead.groom, groom);
  assert.equal(W.groom, undefined, 'the old top-level groom gone');
  assert.equal(entryWithHeadGroom(W, null).animalHead.groom, undefined);
  let posted = null;
  const fetch = async (url, o) => {
    if (o?.method === 'POST') return (posted = { url, body: JSON.parse(o.body) }), { ok: true, status: 200, json: async () => ({ written: ['x'] }) };
    return { ok: true, status: 200, json: async () => E };
  };
  await saveAnimalHeadGroom('dog', groom, { fetch, base: 'library/objects/' });
  assert.equal(posted.url, '/__dev/objects');
  assert.deepEqual(posted.body.entry.animalHead.groom, groom);
  assert.match(posted.body.entry.thumb, /anatomy\/animal-heads\/dog\/thumb\.webp$/, 'its picture kept');
  assert.deepEqual(posted.body.files, []);
  // read back: its animalHead's groom (an old entry's top-level one read the same)
  registerAnimalHead(W);
  assert.deepEqual((await loadAnimalHead('dog'))?.groom, groom);
  registerAnimalHead({ ...E, animalHead: { ...E.animalHead } });
  assert.deepEqual((await loadAnimalHead('dog'))?.groom, E.groom);
  await assert.rejects(saveAnimalHeadGroom('dog', groom, { fetch: async () => ({ ok: false, status: 404, json: async () => null }) }), /could not be read/);
});
