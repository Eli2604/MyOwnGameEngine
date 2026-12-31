import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MODELS, resolveParams } from '../src/models/index.js';
import { buildScene } from '../src/models/voxelizer.js';
import { layoutExpr, layoutContext, layoutShapes, checkLayout } from '../src/rig/rigLayout.js';
import { objectEntry } from '../src/models/buildingFile.js';
import { terrainField } from '../src/world/gen/terrain/terrain.js';
import { layerFor, encodeLayer, decodeLayer, applyStroke } from '../src/world/gen/terrain/terrainLayer.js';
import { groundSampler } from '../src/editor/terrainMode.js';
import { followPaths, linkToPath, pathPlace, PATH_STRUCTURES } from '../src/world/gen/terrain/pathStructures.js';
import { WATER_FILES } from '../src/models/buildingFile.js';
import { PRIM_FILES } from '../src/models/generatedFiles.js';
import { readFileSync, readdirSync } from 'node:fs';

/**
 * The water structures as library objects with parameters (FEAT-235 W2): their entries' layouts of shapes sized by
 * "=…" of their parameters (src/rig/rigLayout.js layoutExpr, layoutContext, layoutShapes), laid for any value with no
 * file per size (models/layoutModel.js); put on a water path, they follow it (world/gen/terrain/pathStructures.js).
 */
const P = (type, params = {}) => resolveParams(MODELS[type], params);
const voxels = (type, params, size = [40, 12, 40], h = 0.25) => {
  const { world: w } = buildScene({ world: { size, h, ground: 'none' }, objects: [{ type, params, x: size[0] / 2, z: size[2] / 2 }] });
  let n = 0;
  for (let i = 0; i < w.mat.length; i++) if (w.mat[i]) n++;
  return { n, w };
};

test('the layout evaluator: numbers of the parameters only, no code run; NaN when wrong', () => {
  assert.equal(layoutExpr('-$length/2 + 2*$bay', { length: 10, bay: 1.5 }), -2);
  assert.equal(layoutExpr('clamp(0.02+sqrt($flow/1000)*0.4, 0.05, 0.3)', { flow: 4 }), 0.05);
  assert.ok(Math.abs(layoutExpr('0.35*cos($e*pi/180)', { e: 60 }) - 0.175) < 1e-12);
  // (no code: a name not of the context nor a function, a call of anything else, a property, a string)
  globalThis.__w2 = 0;
  for (const bad of ['globalThis.__w2=1', 'constructor.constructor("globalThis.__w2=1")()', 'alert(1)', '$x;1', '$__proto__', 'eval(1)']) assert.ok(Number.isNaN(layoutExpr(bad, { x: 1 })), bad);
  assert.equal(globalThis.__w2, 0);
  delete globalThis.__w2;
});

test('a placement\'s context: its defaults, any value in range, clamped beyond, an option not listed its default', () => {
  const params = { width: { value: 4, min: 0.5, max: 60 }, kind: { value: 'undershot', options: ['undershot', 'overshot'] }, lit: { value: true } };
  assert.deepEqual(layoutContext(params, {}), { width: 4, kind: 'undershot', lit: true });
  assert.equal(layoutContext(params, { width: 7.37 }).width, 7.37, 'any value in range, not only the steps');
  assert.equal(layoutContext(params, { width: 900 }).width, 60);
  assert.equal(layoutContext(params, { width: -1 }).width, 0.5);
  assert.equal(layoutContext(params, { width: 'x' }).width, 4);
  assert.equal(layoutContext(params, { kind: 'sideways' }).kind, 'undershot');
  assert.equal(layoutContext(params, { lit: false, flow: 3 }).flow, 3, 'the model\'s own passed on');
  // a shape part: a box sized by them, mirrored, under its condition
  const rig = { layout: { parts: [
    { name: 'post', shape: 'box', min: [0, 0, '=-$w/2-0.2'], max: [0.2, '$h', '=-$w/2'], mirror: ['z'], material: 'wood' },
    { name: 'cap', shape: 'cylinder', a: [0, '$h', 0], b: [0, '=$h+0.1', 0], r: 0.2, when: { param: 'kind', is: 'pump' } },
    { name: 'face', shape: 'wedge', min: [0, 0, -1], max: [2, 1, 1], down: 'x' },
  ] } };
  const S = layoutShapes(rig, { w: 2, h: 1.5, kind: 'pipe' });
  assert.deepEqual(S.map((s) => s.shape), ['box', 'box', 'custom']);
  assert.deepEqual([S[0].min, S[0].max], [[0, 0, -1.2], [0.2, 1.5, -1]]);
  assert.deepEqual([S[1].min, S[1].max], [[0, 0, 1], [0.2, 1.5, 1.2]], 'its mirror: still a box');
  assert.ok(S[2].test(0.1, 0.9, 0) && !S[2].test(1.9, 0.9, 0) && S[2].test(1.9, 0.02, 0), 'the wedge falls along x');
  assert.equal(layoutShapes(rig, { w: 2, h: 1.5, kind: 'pump' }).length, 4);
  assert.deepEqual(checkLayout(rig), []);
  assert.ok(checkLayout({ layout: { parts: [{ shape: 'torus' }] } }).length > 0);
});

test('the structures\' entries: data only, parameters with ranges, every layout whole; all listed; no prim files left', () => {
  // (written once from the old builders' shapes, git e0001b44:scripts/makeWaterStructures.mjs; the files are the source)
  const dir = new URL('../public/library/objects/props/water/', import.meta.url);
  const onDisk = readdirSync(dir).map((k) => `props/water/${k}`).sort();
  assert.deepEqual([...WATER_FILES].sort(), onDisk, 'every water structure on disk is listed, and every one listed is there');
  const index = JSON.parse(readFileSync(new URL('../public/library/objects/index.json', import.meta.url), 'utf8'));
  for (const id of WATER_FILES) {
    const E = objectEntry(id);
    assert.ok(E, id);
    assert.equal(E.id, id);
    assert.ok(index.items.some((it) => it.id === id), `${id}: in the library's index`);
    assert.equal(E.main, null, `${id}: no mesh, its layout only`);
    assert.deepEqual(E.files, []);
    assert.equal(E.category, 'Water works');
    assert.equal(E.design?.from, 'layout with parameters');
    assert.equal(E.collision?.mode, 'voxels');
    assert.ok(typeof E.name === 'string' && E.name && Array.isArray(E.tags), id);
    // (its parameters: a value each, a number's in its range)
    assert.ok(Object.keys(E.params ?? {}).length > 0, `${id}: parameters`);
    for (const [k, p] of Object.entries(E.params)) {
      assert.ok('value' in p && typeof p.label === 'string', `${id} ${k}`);
      if (p.options) assert.ok(p.options.includes(p.value), `${id} ${k}: its value an option`);
      if (typeof p.value === 'number' && p.min != null) assert.ok(p.value >= p.min && p.value <= p.max, `${id} ${k}: ${p.value} in [${p.min}, ${p.max}]`);
    }
    // (its layout: shape parts, each well formed: src/rig/rigLayout.js checkLayout; the model passes its own values too)
    assert.ok(E.layout?.parts?.length > 0, `${id}: shape parts`);
    assert.deepEqual(checkLayout(E), [], id);
  }
  assert.ok(!PRIM_FILES.some((f) => /^generated\/(spout|hoseJet|sluice|waterWheel|tipFrame)\//.test(f)), 'the per-size files retired');
});

test('each structure lays voxels at two sizes with no file made for either; the old scenes\' shapes kept', () => {
  const two = {
    spout: [{ kind: 'pipe', height: 1.3, flow: 2 }, { kind: 'pipe', height: 3.1, flow: 120 }],
    hoseJet: [{ height: 0.8 }, { height: 2.3, elevation: 30 }],
    sluice: [{ gateWidth: 1.2, wallHeight: 1.1 }, { gateWidth: 5.3, wallHeight: 3.4 }],
    waterWheel: [{ radius: 0.9, axleHeight: 1.6 }, { kind: 'overshot', radius: 2.4, width: 1.6 }],
    tipFrame: [{ axle: 1.0, span: 0.8 }, { axle: 2.7, span: 2.2 }],
    weir: [{ width: 2, height: 0.4 }, { width: 9.5, height: 1.3, apron: 3 }],
    canalLock: [{ width: 3, length: 8 }, { width: 6.5, length: 20, wallHeight: 3.5 }],
    culvert: [{ width: 1, height: 0.8 }, { width: 3.3, height: 1.9, length: 9 }],
    // (the pond's feed, FEAT-325)
    flume: [{ length: 2, height: 1.5 }, { length: 8, height: 3.5, width: 1.6 }],
  };
  for (const [type, [a, b]] of Object.entries(two)) {
    const na = voxels(type, a).n, nb = voxels(type, b).n;
    assert.ok(na > 0 && nb > na, `${type}: ${na} voxels, then ${nb} at its larger size`);
  }
  // (the old builders' voxels, as the per-size files held them: test/primFiles.test.js counted 22 for the frame)
  assert.equal(voxels('tipFrame', {}, [8, 8, 8]).n, 22);
  assert.equal(voxels('spout', {}).n, 20);
  assert.equal(voxels('hoseJet', {}).n, 24);
  const pond = voxels('sluice', { length: 12, width: 9, depth: 1.4, wallHeight: 2, gateWidth: 2.4, openAt: 0, latch: 25, apron: 24, apronWalls: 0.9, refill: 1600, reclose: true }, [48, 12, 44]);
  assert.equal(pond.n, 5690, 'the waterWorks scene\'s pond, its yard, its flume: as its file');
  // (the scene's wheels on its paths, FEAT-235 W3: their piers and axle, the overshot one's flume; their races are the paths)
  assert.equal(voxels('waterWheel', { kind: 'undershot', radius: 1.2, width: 0.8, axleHeight: 0.25 }, [48, 12, 20]).n, 34);
  assert.equal(voxels('waterWheel', { kind: 'overshot', radius: 1.3, width: 0.7, flow: 35, load: 650 }, [48, 12, 20]).n, 243);
});

test('their water: the sluice\'s leaf, the wheel\'s axle, the lock\'s two gates, the spout and the jet as before', () => {
  const s = MODELS.sluice.build(P('sluice', { gateWidth: 2.4, wallHeight: 2, openAt: 4, latch: 25 }), { h: 0.25 });
  const g = s.sluices[0];
  assert.deepEqual([g.leaf.min, g.leaf.max], [[-0.375, 0, -1.2], [-0.125, 1.95, 1.2]]);
  assert.deepEqual([g.p, g.width, g.openAt, g.latch, g.n], [[-0.25, 1.95, 0], 2.4, 4, 25000, [1, 0, 0]]);
  assert.equal(s.reservoirs.length, 0, 'no pond of its own on a path');
  const pond = MODELS.sluice.build(P('sluice', { length: 12, width: 9, depth: 1.6, wallHeight: 2, gateWidth: 2.4 }), { h: 0.25 });
  assert.deepEqual(pond.reservoirs[0], { min: [-11.99, -4.49], max: [-0.51, 4.49], level: 1.6 });
  const u = MODELS.waterWheel.build(P('waterWheel', { radius: 1.2 }), { h: 0.25 });
  assert.deepEqual([u.mills[0].kind, u.mills[0].p, u.mills[0].radius], ['undershot', [0, 1.24, 0], 1.2]);
  assert.equal(u.spouts.length, 0, 'on a path: the path\'s current turns it, no culvert of its own');
  const lifted = MODELS.waterWheel.build(P('waterWheel', { radius: 1.2, axleHeight: 2 }), { h: 0.25 });
  assert.deepEqual(lifted.mills[0].p, [0, 2, 0], 'its axle at the water level');
  assert.deepEqual(MODELS.waterWheel.build(P('waterWheel', { radius: 1.2, axleHeight: 0.5 }), { h: 0.25 }).mills[0].p, [0, 1.24, 0], 'never so low it cuts its bed');
  const o = MODELS.waterWheel.build(P('waterWheel', { kind: 'overshot', flow: 30 }), { h: 0.25 });
  assert.ok(Math.abs(o.mills[0].p[1] - 1.55) < 1e-9);
  assert.deepEqual([o.spouts[0].kind, o.spouts[0].Q], ['flume', 0.03]);
  const L = MODELS.canalLock.build(P('canalLock', { width: 4, length: 12, upperOpenAt: 30 }), { h: 0.25 });
  assert.deepEqual(L.sluices.map((q) => [q.label, q.leaf.min[0], q.openAt]), [['upper lock gate', -6, 30], ['lower lock gate', 5.75, null]]);
  const sp = MODELS.spout.build(P('spout', { speed: 2.5, from: 7 }), { h: 0.25 });
  assert.deepEqual([sp.spouts[0].v[0], sp.spouts[0].from, sp.spouts[0].p[0]], [2.5, 7, 0.37]);
  const j = MODELS.hoseJet.build(P('hoseJet', { elevation: 0, height: 1.25 }), { h: 0.25 });
  assert.deepEqual(j.waterJets[0].p, [0.4, 1.25, 0]);
});

/** A 40 × 16 m terrain with a channel along x (−18 … 18 at z 0), 4 m wide, its middle waypoint moved by bend. */
function pathScene(bend = 0, width = 4) {
  const H = 0.2;
  const tp = { width: 40, depth: 16, base: 2, surface: 'grass', areas: [] };
  const p = resolveParams(MODELS.terrain, tp);
  const D = layerFor(p);
  applyStroke(D, { tool: 'river', kind: 'channel', name: 'Mill leat', points: [[-18, 0], [0, bend], [18, 0]], width, depth: 0.9, flow: 2, base: 2, lining: 'stone', bankHeight: 0.4 }, groundSampler(terrainField(p, H)));
  tp.layer = encodeLayer(D);
  return { H, objects: [{ type: 'terrain', x: 20, z: 8, params: tp }], id: decodeLayer(tp.layer).rivers[0].id };
}

test('a structure dropped near a path snaps to it, faces across the flow, takes its width and depth; and follows it', () => {
  const S = pathScene();
  const gate = { type: 'sluice', params: {}, x: 26.3, z: 9.1 };
  S.objects.push(gate);
  const link = linkToPath(S.objects, gate, S.H);
  assert.deepEqual([link.path, link.terrain], [S.id, 0]);
  // (the terrain's origin at 20.1, 8.1: on a voxel's middle)
  assert.ok(Math.abs(link.s - 24.2) < 0.01, `6.2 m past the middle: ${link.s} m along`);
  assert.deepEqual([gate.x, gate.z, gate.rotation], [26.3, 8.1, 0], 'on its line, its x the flow\'s');
  assert.equal(gate.params.gateWidth, 4, 'the channel\'s width');
  assert.equal(gate.params.wallHeight, 1.3, 'its water and its banks');
  // (on its bed: the base ground's 2 m, the layer's water 0.2 m under its top, the channel 0.9 m deep under that)
  assert.ok(Math.abs(gate.y - 0.9) <= 0.1 + 1e-9, `on its bed (${gate.y} m)`);
  // a wheel: no wider than the channel, undershot its axle at the water level
  const wheel = { type: 'waterWheel', params: { width: 9, radius: 0.6 }, x: 12, z: 8 };
  S.objects.push(wheel);
  linkToPath(S.objects, wheel, S.H);
  assert.deepEqual([wheel.params.width, wheel.params.axleHeight], [3.7, 0.9]);
  // far from any path: no link
  const far = { type: 'weir', params: {}, x: 20, z: 15.5, onPath: { path: 'gone', s: 1 } };
  assert.equal(linkToPath(S.objects, far, S.H), null);
  assert.equal(far.onPath, undefined);
  assert.equal(linkToPath(S.objects, { type: 'crate', x: 26, z: 8 }, S.H), null, 'only the path structures');
  // the path edited: its middle waypoint 3 m to the side, narrower: the gate follows (its s kept), fits again
  const B = pathScene(3, 2.5);
  S.objects[0] = B.objects[0];
  assert.equal(followPaths(S.objects, S.H), 2);
  assert.ok(gate.z > 8.5 && gate.rotation !== 0, `moved with the bend and turned with it (z ${gate.z}, ${gate.rotation}°)`);
  assert.equal(gate.params.gateWidth, 2.5);
  assert.ok(Object.keys(PATH_STRUCTURES).every((k) => MODELS[k]), 'each one a model');
});

test('a scene with a gate on a path: built where its path puts it, saved and loaded with its link', () => {
  const S = pathScene();
  S.objects.push({ type: 'sluice', params: { openAt: 5 }, onPath: { path: S.id, s: 10 } }, { type: 'canalLock', params: {}, onPath: { path: S.id, s: 26, lat: 0 } });
  const scene = { world: { size: [40, 8, 16], h: S.H, ground: 'none' }, objects: S.objects };
  // saved and loaded (JSON): the link kept, the place made again from it
  const back = JSON.parse(JSON.stringify(scene));
  for (const o of back.objects) if (o.onPath) delete o.x, delete o.z;
  const { world: w } = buildScene(back);
  assert.deepEqual(back.objects[1].onPath, { path: S.id, s: 10 });
  assert.equal(back.objects[1].x, 12.1);
  assert.equal(w.sluices.length, 3, 'the gate and the lock\'s two');
  const g = w.sluices.find((q) => q.label === 'sluice gate');
  assert.ok(Math.abs(g.p[2] - 8.1) < 0.2 && Math.abs(g.p[0] - 11.85) < 0.2, `its leaf across the channel at x ≈ 12 (${g.p.map((v) => v.toFixed(2))})`);
  const pl = pathPlace(back.objects[0], back.objects[2].onPath, S.H);
  assert.equal(pl.x, 28.1);
});
