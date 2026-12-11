import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { Prebuild, URGENT } from '../src/sim/prebuild.js';
import { installAsyncCompile } from '../src/render/asyncCompile.js';
import { ProxyRenderer } from '../src/render/proxies.js';
import { TrainsRenderer } from '../src/render/trains.js';
import { CarRenderer } from '../src/render/cars.js';
import { CityLifeRenderer } from '../src/render/cityLife.js';
import { World } from '../src/sim/world.js';
import { MAT } from '../src/sim/materials.js';
import { QUALITY_LEVELS, QUALITY_PRESETS } from '../src/render/quality.js';

// PLAN3 GF (docs/plans/engine-plan.md ENG-13): the crossing between areas side by side made ahead or kept, so the frames
// round it stay within about twice a frame; the areas past a gap built ahead however full the budget; a neighbour city's
// life drawn within the tier's budget.

/** A Prebuild whose worker only takes the job (nothing built): what it starts and what it lets go. */
function prebuildOf(maxBytes) {
  const sent = [];
  const pb = new Prebuild({ makeWorker: () => ({ postMessage: (m) => sent.push(m.desc.name) }), delay: 0 });
  pb.since = -1e9;
  pb.maxBytes = maxBytes;
  return { pb, sent };
}
const desc = (name, n) => ({ name, world: { size: [n, n, n], h: 1 } });
/** A world built ahead of `mb` MB, asked for at `priority`. */
const builtAhead = (pb, name, mb, priority) => pb.built.set(name, { sig: name, built: { world: {} }, bytes: mb * 1e6, seen: performance.now() / 1000, priority });

test('an area you are about to walk into is built ahead however full the budget is with places seen round you (the Fantasy isle)', () => {
  // the places seen round the village fill the budget, all asked for just now (as scenery: their size on the screen)
  const { pb, sent } = prebuildOf(600e6);
  builtAhead(pb, 'greatForest', 300, 400);
  builtAhead(pb, 'frigate', 190, 300);
  builtAhead(pb, 'castle', 100, 200);
  // a place seen, as big again: waits (no room, nothing old enough to go)
  pb.want('colossus', desc('colossus', 100), 500);
  assert.deepEqual(sent, []);
  assert.equal(pb.built.size, 3, 'nothing let go for scenery asked for lately');
  // the island past the village's edge, 2 m away: the edge holds till it is built (main.js wantArea): it goes first,
  // the least wanted scenery let go for it
  pb.want('island', desc('island', 100), 1e7 - 2);
  assert.ok(1e7 - 2 >= URGENT);
  assert.deepEqual(sent, ['island'], 'built now');
  assert.ok(!pb.built.has('castle'), 'the least wanted let go');
  assert.ok(pb.built.has('greatForest'), 'the most wanted kept while there is room');
  // an area asked for urgently is not let go for another
  const two = prebuildOf(600e6);
  builtAhead(two.pb, 'siege', 300, 1e7 - 6);
  builtAhead(two.pb, 'frigate', 290, 300);
  two.pb.want('island', desc('island', 100), 1e7 - 2);
  assert.ok(two.pb.built.has('siege'), 'the other urgent one kept');
  assert.ok(!two.pb.built.has('frigate'));
  assert.deepEqual(two.sent, ['island']);
});

test('one too big for the room there is does not hold up the smaller ones behind it', () => {
  const { pb, sent } = prebuildOf(200e6);
  builtAhead(pb, 'lake', 150, 50);
  pb.want('big', desc('big', 100), 900); // (120 MB by its grid: no room while the lake is wanted)
  assert.deepEqual(sent, []);
  pb.want('small', desc('small', 20), 10); // (~1 MB)
  assert.deepEqual(sent, ['small'], 'the smaller one built meanwhile');
  assert.ok(pb.wanted.has('big'), 'the big one still waiting');
});

/** asyncCompile's fake renderer (as test/asyncCompile.test.js): what was drawn, what compiled. */
function fakeRenderer() {
  const drawn = [];
  const props = new Map();
  const R = {
    extensions: { has: () => true },
    getContext: () => ({}),
    target: null,
    getRenderTarget: () => R.target,
    setRenderTarget(t) {
      R.target = t;
    },
    properties: { get: (m) => props.get(m) ?? props.set(m, {}).get(m) },
    renderBufferDirect(cam, scene, geo, mat) {
      drawn.push(mat);
    },
    compiled: [],
    compile(only) {
      only.traverse((o) => {
        R.compiled.push(o.material);
        R.properties.get(o.material).currentProgram = { isReady: () => true };
      });
    },
  };
  return { R, drawn };
}

test('a material disposed and drawn again waits for its program in the background, as a new one does (not compiled at once)', () => {
  const { R, drawn } = fakeRenderer();
  const ac = installAsyncCompile(R);
  const scene = new THREE.Scene();
  const m = new THREE.MeshStandardMaterial({ color: 0x336699 });
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(), m);
  const frame = () => {
    drawn.length = 0;
    R.renderBufferDirect(null, scene, mesh.geometry, m, mesh, null);
    ac.flush();
  };
  frame();
  frame();
  frame();
  assert.ok(drawn.includes(m), 'drawn with its own once its program is in');
  const n = R.compiled.filter((q) => q === m).length;
  // let go (an area's renderers freeing what they made) and drawn again (the area walked back into)
  m.dispose();
  frame();
  assert.ok(!drawn.includes(m), 'not drawn with its own program at once: it is compiled again first');
  assert.equal(R.compiled.filter((q) => q === m).length, n + 1, 'its program compiled again in the background');
  frame();
  frame();
  assert.ok(drawn.includes(m), 'and drawn with it once it is in');
});

/** A small world of land with a hill, as an area's stand-in sees it. */
function landWorld() {
  const w = new World({ size: [16, 6, 16], h: 1 });
  for (let x = 0; x < 16; x++) for (let z = 0; z < 16; z++) for (let y = 0; y < (x > 8 ? 3 : 1); y++) w.setVoxel(w.idx(x, y, z), MAT.concrete);
  return w;
}

test('the stand-in of the area you are in made ahead, and the one left put aside: the crossing makes none (render/proxies.js)', () => {
  const r = new ProxyRenderer(new THREE.Scene());
  const here = landWorld(), next = landWorld();
  const z = (name, world, offset) => ({ name, offset, world, sea: 0, size: world.size });
  r.update([z('next', next, [16, 0, 0])]);
  const nextObj = r.items.get('next').obj;
  // on the way to the border: the stand-in of where you are made ahead
  r.prepare(z('here', here, [0, 0, 0]));
  const made = r.stash.get('here').obj;
  // the crossing: 'here' listed (the area left), 'next' not (you are in it)
  r.update([z('here', here, [-16, 0, 0])]);
  assert.equal(r.items.get('here').obj, made, 'the one made ahead shown, none made now');
  assert.ok(!r.items.has('next'));
  assert.equal(r.stash.get('next').obj, nextObj, 'the area walked into put aside, built');
  // and back: the one put aside shown again, though its world changed while you were in it
  next.geomVersion++;
  r.update([z('next', next, [16, 0, 0])]);
  assert.equal(r.items.get('next').obj, nextObj, 'not made again in the crossing’s frame');
  // a world changed: made again a while later (2 s), one a call
  const it = r.items.get('next');
  it.t -= 3000;
  r.update([z('next', next, [16, 0, 0])]);
  assert.notEqual(r.items.get('next').obj, nextObj, 'made again once old');
});

test('the line’s trains kept built over a change of place, those gone let go (render/trains.js)', () => {
  const R = new TrainsRenderer(new THREE.Group());
  const unit = (k) => ({ k, route: 'east', cars: [{ origin: [10, 0, 10], yaw: 0 }, { origin: [30, 0, 10], yaw: 0 }], doors: { k: 0, side: null } });
  const a = { size: [100, 10, 100], rail: { units: [unit(1), unit(2)] } };
  const b = { size: [100, 10, 100], rail: { units: [unit(1)] } };
  R.setWorld(a);
  R.update();
  const T1 = R.units.get(1).T;
  assert.equal(R.units.size, 2);
  R.setWorld(b);
  R.update();
  assert.equal(R.units.get(1).T, T1, 'the same unit not built again');
  assert.ok(!R.units.has(2), 'one not in this place let go');
  assert.ok(!R.group.children.includes(undefined));
});

test('the shaped bodies of the cars of the place left kept off the scene while the tier keeps places, shown again on return (render/cars.js)', () => {
  const R = new CarRenderer(new THREE.Group());
  R.keep = 1;
  const a = { cars: [] }, b = { cars: [] }, c = { cars: [] };
  const fake = () => {
    const m = { group: new THREE.Group(), disposed: 0, dispose() {
      this.disposed++;
    } };
    return m;
  };
  R.setWorld(a);
  const car = {};
  const m = fake();
  R.items.set(car, m);
  R.group.add(m.group);
  R.setWorld(b);
  assert.equal(R.items.size, 0);
  assert.ok(!R.group.children.includes(m.group), 'off the scene');
  assert.equal(m.disposed, 0, 'kept built');
  R.setWorld(a);
  assert.equal(R.items.get(car), m, 'shown again, not built again');
  assert.ok(R.group.children.includes(m.group));
  // past the tier's count the oldest let go
  R.setWorld(b);
  R.items.set({}, fake());
  R.setWorld(c);
  assert.equal(m.disposed, 1, 'the oldest kept one let go');
  // keep 0 (the lowest tier): as before, let go at once
  const L = new CarRenderer(new THREE.Group());
  L.setWorld(a);
  const m2 = fake();
  L.items.set(car, m2);
  L.setWorld(b);
  assert.equal(m2.disposed, 1);
});

test('a neighbour city’s residents and traffic drawn within the tier’s budget (render/cityLife.js)', () => {
  const residents = [];
  for (let i = 0; i < 50; i++) residents.push({ id: 'r' + i, near: false, dead: false, p: [i, 0, 0], yaw: 0, cloth: [0.5, 0.2, 0.1], cur: { place: { kind: 'out', p: [i, 0, 2], yaw: 0, anim: 'idle' } } });
  const cars = [];
  for (let i = 0; i < 30; i++) cars.push({ kind: 'car', x: i * 5, z: 10, yaw: 0, color: '#884422' });
  const city = { t: 100, S: { y: 0, nodes: [], edges: [] }, cars, residents, agents: [] };
  const R = new CityLifeRenderer(new THREE.Group(), { maxPeople: 20, maxCars: 12, countAs: 'city:test' });
  R.setWorld({ city, time: 5 });
  R.update(0.016, [0, 0, 0]);
  assert.equal(R.people.mesh.count, 20, 'at most the tier’s people');
  assert.equal(R.bodies.sedan.meshes[0].count, 12, 'at most the tier’s traffic');
  // the tiers: fewer going down, none on the lowest
  const T = QUALITY_LEVELS.map((L) => QUALITY_PRESETS[L].areas.traffic);
  for (let k = 1; k < T.length; k++) assert.ok(T[k] <= T[k - 1], 'fewer cars going down the tiers');
  assert.equal(QUALITY_PRESETS.lowest.areas.traffic, 0);
});
