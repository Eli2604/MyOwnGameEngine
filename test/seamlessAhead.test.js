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
import { carryCar, landCarried } from '../src/sim/areas.js';
import { captureBody } from '../src/sim/carBody.js';
import { vehicleCollider } from '../src/physics/vehicleCore.js';
import { loadObjectFiles, worldObjectFiles } from '../src/render/objectFiles.js';
import '../src/render/cars.js';

// (the vehicles drawn from their library files, FEAT-200: read first, as main.js does before a scene opens)
await loadObjectFiles(worldObjectFiles());

// PLAN3 GF (docs/plans/history/engine-plan.md ENG-13): the crossing between areas side by side made ahead or kept, so the frames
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

test('an area near asked for again as scenery stays urgent a while: not let go for the next one near (no building the same again and again)', () => {
  const { pb, sent } = prebuildOf(400e6);
  builtAhead(pb, 'island', 174, 1e7 - 2);
  pb.built.get('island').urgentAt = performance.now() / 1000;
  // (the stand-ins ask for it by its size on the screen every second: main.js updateProxies)
  pb.want('island', desc('island', 100), 508);
  assert.ok(pb.built.get('island').priority < URGENT);
  builtAhead(pb, 'colossus', 174, 350);
  pb.want('siege', desc('siege', 100), 1e7 - 6);
  assert.deepEqual(sent, ['siege']);
  assert.ok(pb.built.has('island'), 'the island kept: asked for urgently within the last keep s');
  assert.ok(!pb.built.has('colossus'), 'the scenery let go');
  // (an area near and built is kept so by prepareNext's touch, without its description)
  assert.equal(pb.touch('island', 1e7 - 3), true);
  assert.equal(pb.touch('nowhere', 1e7), false);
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

test('a car driven across carries its voxels: held aboard while it straddles the border, put down in the next area once over it, as they were', () => {
  const from = new World({ size: [20, 6, 10], h: 1 });
  const to = new World({ size: [20, 6, 10], h: 1 });
  // a small car of steel, one voxel of it charred: owner 4, as built, taken up as its body
  const cells = [];
  for (let x = 15; x < 18; x++) for (let y = 1; y < 3; y++) {
    const i = from.idx(x, y, 5);
    from.setVoxel(i, MAT.steel, { owner: 4 });
    cells.push(i);
  }
  from.char[from.idx(17, 2, 5)] = 0.8;
  from.temp[from.idx(17, 2, 5)] = 300;
  const car = { isCar: true, owner: 4, x: 16.5, y: 1, z: 5.5, yaw: 0, pitch: 0, roll: 0, vx: 8, vz: 0 };
  car.body = captureBody(from, 4, [car.x, car.y, car.z], 0);
  from.cars = [car];
  // over the border at x 20 (the next area's origin 18 m on): its back still over the area it leaves
  car.x = 19.6;
  carryCar(car, from, to, [18, 0, 0], (i) => from.clearVoxel(i), { voxels: true });
  assert.equal(cells.filter((i) => from.mat[i]).length, 0, 'gone from the area left');
  assert.equal(car.aboard?.n, 6, 'all six aboard');
  assert.ok(car.carried && car.owner === -1, 'drawn as itself meanwhile');
  // still straddling (x 1.6 in the next frame: its back at 0.1): put down once all of it lands on cells of this grid
  car.x = 0.6;
  assert.equal(landCarried(to, car), false, 'not yet: part of it past the grid');
  car.x = 3.5;
  assert.equal(landCarried(to, car), true);
  const mine = [];
  for (let i = 0; i < to.N; i++) if (to.mat[i] && to.owner[i] === car.owner) mine.push(i);
  assert.equal(mine.length, 6, 'its six voxels in the next area, its own owner');
  assert.ok(car.owner >= 30000 && !car.carried && car.body === null, 'a body of its own taken up at its next step');
  assert.ok(to.carOwners.has(car.owner), 'its voxels not ground to its own wheels');
  const ch = mine.map((i) => to.char[i]).sort((a, b) => b - a);
  assert.ok(Math.abs(ch[0] - 0.8) < 1e-6, 'the charred one still charred');
  assert.ok(mine.some((i) => Math.abs(to.temp[i] - 300) < 1e-3), 'and hot');
});

test('a material drawn two ways waits for each way’s program: its current program ready (the other way’s) does not let the new one through', () => {
  const { R, drawn } = fakeRenderer();
  // (three: a program per way the material is drawn, its current one the last drawn)
  const progs = new Map();
  R.compile = (only) =>
    only.traverse((o) => {
      const P = R.properties.get(o.material);
      P.programs ??= new Map();
      const key = o.isInstancedMesh ? 'i' : 'plain';
      if (!P.programs.has(key)) P.programs.set(key, (progs[key + o.material.uuid] = { ready: false, isReady() {
        return this.ready;
      } }));
      P.currentProgram = P.programs.get(key);
    });
  // (and drawing a way makes its program the current one)
  R.renderBufferDirect = (cam, sc, geo, mat, o) => {
    drawn.push(mat);
    const P = R.properties.get(mat);
    if (P.programs?.has(o.isInstancedMesh ? 'i' : 'plain')) P.currentProgram = P.programs.get(o.isInstancedMesh ? 'i' : 'plain');
  };
  const ac = installAsyncCompile(R);
  const scene = new THREE.Scene();
  const m = new THREE.MeshStandardMaterial({ color: 0x884422 });
  const inst = new THREE.InstancedMesh(new THREE.BoxGeometry(), m, 4);
  const plain = new THREE.Mesh(new THREE.BoxGeometry(), m);
  const frame = (objs) => {
    drawn.length = 0;
    for (const o of objs) R.renderBufferDirect(null, scene, o.geometry, m, o, null);
    ac.flush();
  };
  frame([inst]);
  progs['i' + m.uuid].ready = true;
  frame([inst]);
  frame([inst]);
  assert.ok(drawn.includes(m), 'the instanced way drawn');
  // now drawn on a plain mesh too: its program compiling; the current one (the instanced way's, ready) is not it
  frame([plain, inst]);
  frame([plain, inst]);
  frame([plain, inst]);
  assert.equal(drawn.filter((q) => q === m).length, 1, 'the plain way not drawn with its own while its program compiles');
  progs['plain' + m.uuid].ready = true;
  frame([inst, plain]);
  frame([inst, plain]);
  assert.equal(drawn.filter((q) => q === m).length, 2, 'both ways once both are in');
});

test('a car on the rigid-body core meets the area beside past an open edge, not a wall (physics/vehicleCore.js)', () => {
  const here = new World({ size: [10, 6, 10], h: 1 });
  const next = new World({ size: [10, 6, 10], h: 1 });
  for (let x = 0; x < 10; x++) for (let z = 0; z < 10; z++) {
    here.setVoxel(here.idx(x, 0, z), MAT.concrete);
    next.setVoxel(next.idx(x, 0, z), MAT.concrete);
  }
  next.setVoxel(next.idx(3, 1, 5), MAT.concrete); // (a block in the way, 13 m along in here's frame)
  const C = vehicleCollider(here);
  // no area beside: the world's edge is a wall
  assert.equal(C.solid(12, 2, 5), true);
  // the next area 10 m on (+x), built: its road and its block, open above
  here.beyond = (x, z) => (x >= 10 && z >= 0 && z < 10 ? { name: 'next', world: next, d: [10, 0, 0] } : null);
  assert.equal(C.solid(12, 0, 5), true, 'its road');
  assert.equal(C.solid(12, 1, 5), false, 'open over it');
  assert.equal(C.solid(13, 1, 5), true, 'the block in its way');
  // one not built yet: a wall still (the edge holds)
  here.beyond = () => null;
  assert.equal(C.solid(12, 1, 5), true);
});

test('the worker that builds places ahead imports nothing bare (no import map in a worker): it loads', async () => {
  const fs = await import('node:fs');
  const path = await import('node:path');
  const { fileURLToPath } = await import('node:url');
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../src/sim/prebuild.worker.js');
  const seen = new Set();
  const bare = [];
  const re = /(?:^|\n)\s*(?:import|export)\s[^'"]*?from\s*['"]([^'"]+)['"]|(?:^|\n)\s*import\s*['"]([^'"]+)['"]/g;
  const walk = (f) => {
    if (seen.has(f)) return;
    seen.add(f);
    const s = fs.readFileSync(f, 'utf8');
    // (the worker's own modules by import(), its listener set first: WP-PARKS3; theirs by their static imports only, a
    // module's own import() loading three when it must, as cityBuilding.js's generator)
    const dyn = f === root ? [...s.matchAll(/\bimport\(\s*['"]([^'"]+)['"]\s*\)/g)].map((m) => [null, m[1]]) : [];
    for (const m of [...s.matchAll(re), ...dyn]) {
      const spec = m[1] ?? m[2];
      if (spec.startsWith('.')) walk(path.resolve(path.dirname(f), spec));
      else bare.push(`${spec} in ${path.relative(path.dirname(root), f)}`);
    }
  };
  walk(root);
  assert.ok(seen.size > 50, 'its whole graph walked');
  assert.deepEqual(bare, [], 'a bare import ("three") failed the worker\'s load: every place was built on the page\'s thread');
});

test('the area you are going to comes before the other areas near: it may let them go; scenery waits while it has no room', () => {
  const { pb, sent } = prebuildOf(600e6);
  // (the Fantasy village: the great forest, the frigate and the smithy all near, all built)
  builtAhead(pb, 'greatForest', 300, 1e7 - 14);
  builtAhead(pb, 'frigate', 185, 1e7 - 3);
  builtAhead(pb, 'smithy', 38, 1e7 - 1);
  // the siege near too, and no room: waits; the colossus only seen: not built meanwhile
  pb.want('siege', desc('siege', 100), 1e7 - 6);
  pb.want('colossus', desc('colossus', 10), 350);
  assert.deepEqual(sent, [], 'no room for one near, none for one seen');
  // the island, the one walked up to: an area near let go for it
  pb.want('island', desc('island', 100), 2e7 + 1e6 - 1);
  assert.deepEqual(sent, ['island']);
  assert.ok(!pb.built.has('greatForest'), 'the least wanted of those near let go');
  assert.ok(pb.built.has('smithy') && pb.built.has('frigate'));
});
