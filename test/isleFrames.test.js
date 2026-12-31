import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import ISLE from '../src/files/rules/isleFrames.json' with { type: 'json' };

/**
 * WP-ISLEFRAMES (ENG-122, plan round 512): the Fantasy isle's frames after a crossing.
 *  1. A boat's spec put on the water: its rest and tuning worked out ahead (restAhead) kept whatever its heading and
 *     the sea's level (any other kept at its own heading and level only, the very numbers: WP-KRAKENFIX); worked out
 *     ahead (world/transport/sea/voyages.js warmVoyages) so the first time it comes into a place costs what the second
 *     did; its drawn mesh kept by its params and made ahead (render/floats.js).
 *  2. The new area's first draws: the textures of what is made ahead uploaded before (render/uploadAhead.js); the whole
 *     view crossing from the village to the island in node on the watched stand-in GL: no query that waits on a program
 *     still compiling, the boats drawn from meshes made ahead.
 *  3. Its people's first figures: the pool given back at a crossing and built ahead by kind (render/figurePool.js).
 *  4. The isle's frame: a dragon's still parts (its 98 teeth) one mesh a parent and material (render/mergeStill.js).
 */

/** A sound with a sea (as test/voyages.test.js's), two voyages of two kinds put on its water. */
async function sound(kinds = ['motor', 'sail']) {
  const { createSimulation } = await import('../src/sim/createSimulation.js');
  const { makeVoyageService } = await import('../src/world/transport/sea/voyages.js');
  const sim = createSimulation({ world: { size: [40, 5, 30], h: 0.25, ground: 'soil' }, weather: { windSpeed: 1, ambient: 18, time: 14 }, objects: [] });
  sim.world.sea = { level: 1.2, box: [0, 0, 0, 0] };
  const mk = (name, kind, x) => ({
    name, boat: { kind, hullColor: '#4a5a3a' }, wait: 3, start: 0, crew: [{ name: 'Ada', role: 'skipper' }, { name: 'Bo', role: 'hand' }],
    route: { name, stops: [{ name: 'W', place: 'sound', kind: 'beach', p: [x, 15], yaw: Math.PI, land: [x - 3, null, 15], stay: 30, ashore: 'tavern' }, { name: 'A', place: 'away', kind: 'beach', p: [20, -90], yaw: 1, land: [20, null, -94], stay: 120, ashore: 'camp' }] },
  });
  const svc = makeVoyageService(kinds.map((k, j) => mk(`B${j}`, k, 12 + 10 * j)), { depthAt: () => 3 });
  return { sim, svc };
}
const delta = (a, b) => Object.fromEntries(Object.keys(a).map((k) => [k, a[k] - b[k]]));

test("a float's rest and first tuning: worked out ahead, the same whatever its heading and the still sea's level, worked out once", async () => {
  const { placeRowBoat } = await import('../src/vehicles/boat/rowBoat.js');
  const { bodyFromSpec, equilibrium, REST_STATS, restAhead } = await import('../src/sim/buoyancy.js');
  const s0 = { ...REST_STATS };
  // (its build works out its draft: its rest at level 0, heading 0)
  const f = placeRowBoat({ kind: 'canoe', length: 4.37 }, [0, 0, 0], 0.1, 0).floats[0];
  const at = (yaw, level) => {
    const b = bodyFromSpec(f.spec, 1025);
    b.yaw = yaw;
    return equilibrium(b, { level });
  };
  const a = at(0, 0);
  assert.equal(delta(REST_STATS, s0).worked, 1, 'its draft kept at its heading and level');
  // not worked out ahead: at another level it is worked out there (the very numbers the old code had: the kraken's golden)
  const s2 = { ...REST_STATS };
  const a8 = at(0, 8.2);
  assert.equal(delta(REST_STATS, s2).worked, 1, 'a rest not worked out ahead is not taken for another level');
  assert.ok(Math.abs(a8.Y - 8.2 - a.Y) < 1e-5, `the same rest over the level, to the solve's tolerance (${(a8.Y - 8.2 - a.Y).toExponential(1)} m)`);
  // ahead: its rest and tuning, the body's own tuning left
  const e = bodyFromSpec(f.spec, 1025);
  const s1 = { ...REST_STATS };
  assert.equal(restAhead(e, 0), true);
  assert.equal(e.tuned ?? null, null, 'its own tuning left as it was');
  assert.equal(delta(REST_STATS, s1).tuned, 1);
  assert.equal(delta(REST_STATS, s1).worked, 0, 'its draft\'s rest taken');
  const b = at(1.3, 2.5), c = at(-2.2, -0.4);
  assert.equal(delta(REST_STATS, s0).worked, 2, 'worked out ahead once, kept for the other heading and level');
  for (const q of [b, c]) {
    assert.ok(Math.abs(q.roll - a.roll) < 1e-9 && Math.abs(q.pitch - a.pitch) < 1e-9 && Math.abs(q.draft - a.draft) < 1e-9, 'the same heel, trim and draft');
  }
  assert.ok(Math.abs(b.Y - 2.5 - a.Y) < 1e-9 && Math.abs(c.Y + 0.4 - a.Y) < 1e-9, 'its height over the level');
  // worked out anew (not kept) at another heading: the same numbers, to the heave's tolerance
  const fresh = bodyFromSpec({ ...f.spec, loads: [...f.spec.loads] }, 1025);
  fresh.eqKey = null;
  fresh.yaw = 1.3;
  const d = equilibrium(fresh, { level: 2.5 });
  assert.ok(Math.abs(d.Y - b.Y) < 1e-5 && Math.abs(d.roll - b.roll) < 1e-4, `the same rest worked out at that heading (${(d.Y - b.Y).toExponential(1)} m)`);
});

test("a boat's spec put on the water: worked out ahead a step at a time, its first time then costs what its second did", async () => {
  const { attachVoyages, warmVoyages } = await import('../src/world/transport/sea/voyages.js');
  const { REST_STATS } = await import('../src/sim/buoyancy.js');
  const { sim, svc } = await sound();
  // one task a call, in order, till every voyage's boat is warm
  let tasks = 0;
  const t0 = performance.now();
  while (warmVoyages(svc)) tasks++;
  const warmMs = performance.now() - t0;
  assert.ok(tasks >= 4 && tasks <= 8, `${tasks} tasks (four a spec)`);
  assert.ok(svc.voyages.every((V) => V.warm.done && V.drawn), 'warm, its drawn params known');
  const s0 = { ...REST_STATS };
  attachVoyages(sim, svc, 'sound', [0, 0, 0]);
  sim.step(0.05);
  const d = delta(REST_STATS, s0);
  assert.equal(d.worked, 0, 'no rest worked out as it was put on the water');
  assert.equal(d.tuned, 0, 'no tuning worked out at its first step (its crew aboard as warmed)');
  assert.ok(d.kept >= 2 && d.tuneKept >= 2, `kept ones taken (${JSON.stringify(d)})`);
  const puts = svc.stats.puts.map((p) => p.ms);
  assert.equal(puts.length, 2);
  console.log(`# warmed in ${tasks} tasks, ${warmMs.toFixed(1)} ms in all; put on the water: ${puts.map((x) => x.toFixed(1)).join(', ')} ms`);
  assert.ok(Math.max(...puts) < ISLE.budget.putWarmedMs, `put on the water within ${ISLE.budget.putWarmedMs} ms once warmed (${puts.map((x) => x.toFixed(1))})`);
  // taken off and put on again (the area left and walked into again): nothing worked out
  const V = svc.voyages[0];
  const again = [];
  for (let k = 0; k < 3; k++) {
    // (the service in another place: its boats taken off this water; then back)
    attachVoyages(sim, svc, 'elsewhere', [0, 0, 0]);
    assert.ok(!V.f, 'taken off the water');
    const s1 = { ...REST_STATS };
    attachVoyages(sim, svc, 'sound', [0, 0, 0]);
    sim.step(0.05);
    assert.equal(delta(REST_STATS, s1).worked + delta(REST_STATS, s1).tuned, 0, 'again: nothing worked out');
    again.push(svc.stats.puts.at(-1).ms);
  }
  assert.ok(Math.min(...again) < ISLE.budget.putAgainMs, `again within ${ISLE.budget.putAgainMs} ms (${again.map((x) => x.toFixed(1))})`);
});

test('a voyage warmed by the service as it steps, one task a step while the step has room; a draft kept by what the boat floats by, not its colours', async () => {
  const { attachVoyages } = await import('../src/world/transport/sea/voyages.js');
  const { rowBoatDraft } = await import('../src/vehicles/boat/rowBoat.js');
  const { REST_STATS } = await import('../src/sim/buoyancy.js');
  const { sim, svc } = await sound(['canoe']);
  // (off stage: its stop in another place, so nothing is put on this water)
  svc.voyages[0].route.stops[0].place = 'away';
  attachVoyages(sim, svc, 'sound', [0, 0, 0]);
  for (let k = 0; k < 8 && !svc.warmed; k++) sim.step(0.05);
  assert.ok(svc.warmed && svc.voyages[0].warm.done, 'warm within a few steps');
  const P = { length: 3.9, beam: 1.3, depth: 0.55, material: 'wood', thwarts: 2, oars: true, crew: 1, load: 0 };
  const s0 = { ...REST_STATS };
  const T1 = rowBoatDraft({ ...P, hullColor: '#111111', label: 'A' });
  const T2 = rowBoatDraft({ ...P, hullColor: '#eeeeee', label: 'B', stripeColor: '#123456' });
  assert.equal(T1, T2);
  assert.equal(delta(REST_STATS, s0).worked, 1, 'one draft for both colours');
});

test("a boat's drawn mesh kept by its params: taken off the water and put on again, or made ahead, nothing built", async () => {
  const { FloatRenderer } = await import('../src/render/floats.js');
  const R = new FloatRenderer(new THREE.Group());
  const params = { kind: 'motor', length: 4.4, hullColor: '#4a5a3a' };
  const f = { params, at: [0, 0, 0], yaw: 0, spec: { keelY: -0.2 } };
  const world = { floats: [f], floatsVersion: 1 };
  R.setWorld(world);
  assert.deepEqual(R.made, { built: 1, kept: 0, ahead: 0 });
  // taken off (its voyage left the place), on again
  world.floats = [];
  world.floatsVersion++;
  R.update(0.016);
  assert.equal(R.items.length, 0);
  world.floats = [{ ...f }];
  world.floatsVersion++;
  R.update(0.016);
  assert.deepEqual(R.made, { built: 1, kept: 1, ahead: 0 }, 'its mesh taken again');
  // the next area's boats made ahead (render/view.js prepareAhead), then a crossing: drawn from them
  const other = { kind: 'row', hullColor: '#2f6b8f' };
  assert.equal(R.prepare([params, other]), false, 'one a call');
  assert.equal(R.prepare([params, other]), true);
  assert.equal(R.made.ahead, 1);
  R.setWorld({ floats: [{ params: other, at: [0, 0, 0], yaw: 0, spec: {} }, { params, at: [0, 0, 0], yaw: 0, spec: {} }], floatsVersion: 1 });
  assert.deepEqual(R.made, { built: 1, kept: 3, ahead: 1 }, 'both from those kept');
  // never more kept than the rules say
  for (let k = 0; k < ISLE.boats.spare + 3; k++) R.prepare([{ kind: 'row', length: 3 + k * 0.1 }]);
  assert.ok([...R.spares.values()].flat().length <= ISLE.boats.spare);
});

test('the textures of what is made ahead uploaded before its first draw, a few a call; its draw uploads none', async () => {
  const { watchedGL } = await import('./helpers/watchedGL.mjs');
  const { canvasStandIn } = await import('./helpers/glStandIn.mjs');
  const { uploadAhead, texturesOf } = await import('../src/render/uploadAhead.js');
  const { gl } = watchedGL();
  let uploads = 0;
  for (const k of ['texImage2D', 'texImage3D', 'texStorage2D', 'texSubImage2D', 'compressedTexImage2D']) {
    const o = gl[k];
    if (o) gl[k] = (...a) => (uploads++, o.apply(gl, a));
  }
  const r = new THREE.WebGLRenderer({ canvas: canvasStandIn(), context: gl });
  // (three's own textures (its lighting's tables) up first: a mesh of the same material drawn)
  const S0 = new THREE.Scene();
  S0.add(new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial()), new THREE.DirectionalLight());
  r.render(S0, new THREE.PerspectiveCamera());
  const tex = () => {
    const t = new THREE.DataTexture(new Uint8Array(4 * 4 * 4), 4, 4);
    t.needsUpdate = true;
    return t;
  };
  const G = new THREE.Group();
  for (let k = 0; k < 6; k++) G.add(new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial({ map: tex(), roughnessMap: k % 2 ? tex() : null })));
  G.add(new THREE.Mesh(new THREE.BoxGeometry(), new THREE.ShaderMaterial({ uniforms: { tMap: { value: tex() } } })));
  const n = texturesOf(G).length;
  assert.equal(n, 10, 'every slot and sampler uniform');
  let calls = 1;
  while (!uploadAhead(r, G, ISLE.textures.perCall)) calls++;
  assert.equal(calls, Math.ceil(n / ISLE.textures.perCall), `${ISLE.textures.perCall} a call`);
  const up = uploads;
  assert.ok(up >= n, `uploaded ahead (${up})`);
  const S = new THREE.Scene();
  S.add(G, new THREE.DirectionalLight());
  r.render(S, new THREE.PerspectiveCamera());
  assert.equal(uploads - up, 0, 'nothing uploaded at its first draw');
});

test("a crossing's people take the figures of the area left; the next area's kinds built ahead, a few ms a frame", async () => {
  const { FigurePool, FIGURE_BUILD } = await import('../src/render/figurePool.js');
  let clock = 0;
  const built = [];
  const P = new FigurePool({ now: () => clock, build: (e, lo) => (built.push(lo), (clock += 2), { loadout: lo, group: { visible: true } }), hide: (f) => (f.group.visible = false), loadout: (e) => e.lo });
  const village = Array.from({ length: 4 }, (_, k) => ({ lo: k % 2 ? 'bare:unarmed' : 'rifle' }));
  for (let k = 0; k < 4; k++) P.assign(village);
  assert.equal(built.length, 4);
  // walking to the island: its people's kinds made ahead (render/enemies.js prepareFigures), within the budget a call
  const island = [{ lo: 'bare:unarmed' }, { lo: 'bare:unarmed' }, { lo: 'bare:unarmed' }, { lo: 'sword' }, { lo: 'rifle' }];
  let calls = 0;
  while (!P.prepare(island.map((e) => e.lo), ISLE.figures.ms)) calls++;
  assert.ok(calls >= 1, 'over more than one call');
  assert.equal(P.stats.ahead, 5, 'one for each of them (the village\'s still in use)');
  // the crossing: the village's figures given back, the island's people take the kept ones: none built in its frame
  P.release();
  const n0 = built.length;
  const { built: now, waiting } = P.assign(island);
  assert.equal(now, 0, 'nothing built in the crossing\'s frame');
  assert.equal(waiting.length, 0);
  assert.equal(built.length, n0);
  assert.ok(P.free.length <= FIGURE_BUILD.keep);
  assert.ok(P.free.every((f) => f.group.visible === false), 'the spares hidden');
});

test("render/enemies.js: a crossing keeps the figures' pool (crossTo); prepareFigures builds the next area's kinds", async () => {
  const { EnemyRenderer } = await import('../src/render/enemies.js');
  const R = new EnemyRenderer(new THREE.Scene(), null);
  R.op = {};
  R.pool = R.makePool();
  const made = [];
  R.buildOperator = (lo) => {
    const f = { loadout: lo, group: new THREE.Group(), dispose() {} };
    made.push(f);
    return f;
  };
  const world = { enemies: [{ loadout: 'rifle', p: [0, 0, 0] }, { loadout: 'rifle', p: [1, 0, 0] }, { loadout: 'pistol', p: [2, 0, 0] }] };
  let done = false;
  for (let k = 0; k < 10 && !done; k++) done = R.prepareFigures(world, 1000);
  assert.ok(done);
  assert.equal(made.length, 3, 'one figure for each of its people, of his kind');
  assert.ok(made.every((f) => !f.group.visible));
  // (the view marks a crossing: render/view.js setWorld, a zone's world with its camera kept)
  const src = (await import('node:fs')).readFileSync(new URL('../src/render/view.js', import.meta.url), 'utf8');
  assert.match(src, /this\.enemies\.crossTo = world/);
  assert.match(src, /prepareAhead\(world/);
});

test("a dragon's still head parts one mesh a parent and material: its teeth no longer a draw each", async () => {
  const { partFigure, buildParts } = await import('../src/render/partFigures.js');
  const { DRAGON_FIGURE } = await import('../src/render/dragon.js');
  const { mergeStillParts } = await import('../src/render/mergeStill.js');
  const fig = partFigure(DRAGON_FIGURE);
  assert.ok(fig, 'the figure read');
  const H = buildParts(fig, 'head', 1.4, { share: true });
  const meshes = (o) => {
    let n = 0;
    o.traverse((q) => q.isMesh && q.visible && n++);
    return n;
  };
  const box = (o) => (o.updateMatrixWorld(true), new THREE.Box3().setFromObject(o));
  const tris = (o) => {
    let n = 0;
    o.traverse((q) => q.isMesh && (n += (q.geometry.index?.count ?? q.geometry.attributes.position.count) / 3));
    return n;
  };
  const before = meshes(H.root), b0 = box(H.root), t0 = tris(H.root);
  const handles = new Set();
  const take = (v) => (v?.isObject3D ? handles.add(v) : Array.isArray(v) ? v.forEach(take) : null);
  Object.values(H.refs).forEach(take);
  const r = mergeStillParts(H.root, { keep: handles, min: ISLE.dragon.mergeMin });
  const after = meshes(H.root);
  console.log(`# a dragon's head: ${before} meshes → ${after} (${r.before} merged into ${r.after})`);
  assert.ok(r.before >= 98, 'its teeth among them');
  assert.ok(after <= ISLE.budget.dragonDraws, `${after} draws a pass for its head`);
  assert.equal(tris(H.root), t0, 'every triangle kept');
  const b1 = box(H.root);
  assert.ok(b1.min.distanceTo(b0.min) < 1e-6 && b1.max.distanceTo(b0.max) < 1e-6, 'in their places');
  assert.ok(H.refs.jaw.parent && H.refs.tongue.parent && H.refs.gills.every((g) => g.parent), 'its handles kept');
});

test('the whole view crossing from the village to the island (node, watched stand-in GL): no wait on a program still compiling; boats from those made ahead', { timeout: 900000 }, async () => {
  const { viewInNode } = await import('./helpers/viewInNode.mjs');
  const H = await viewInNode();
  const { v, W } = H;
  const { SCENARIOS, cloneScene, zoneScene } = await import('./scenes.js');
  const { createSimulation } = await import('../src/sim/createSimulation.js');
  const { attachVoyages, sceneVoyages } = await import('../src/world/transport/sea/voyages.js');
  const S = cloneScene(SCENARIOS.fantasy).scene ?? cloneScene(SCENARIOS.fantasy);
  const village = createSimulation(zoneScene(cloneScene(SCENARIOS.fantasy), 'village'));
  const island = createSimulation(zoneScene(cloneScene(SCENARIOS.fantasy), 'island'));
  const svc = sceneVoyages(S);
  attachVoyages(village, svc, 'village', S.zones.village.origin);
  v.zoneOrigin = S.zones.village.origin;
  v.setWorld(village.world, null);
  const frame = (sim) => (sim.step(1 / 30), H.frame(1 / 30, sim));
  for (let k = 0; k < 12; k++) frame(village);
  let n = 0;
  while (!v.prepareWorld(island.world, S.zones.island.origin, 3) && n < 300) (frame(village), n++);
  assert.ok(n < 300, 'made ahead');
  assert.ok(svc.voyages.every((V) => V.warm?.done), "the voyages' boats warm");
  const m0 = { ...v.floats.made }, e0 = W.early.length;
  village.world.voyages = { ...village.world.voyages, idle: true };
  attachVoyages(island, svc, 'island', S.zones.island.origin);
  v.zoneOrigin = S.zones.island.origin;
  v.setWorld(island.world, null, true);
  H.countDraws = true;
  const dragon = [];
  for (let k = 0; k < 8; k++) {
    frame(island);
    let d = 0;
    for (const [key, c] of H.draws) if (/screen|960x540|720x405/.test(key) && /MeshPhysicalMaterial/.test(key)) d += c;
    dragon.push(d);
  }
  assert.deepEqual(W.early.slice(e0), [], 'no query waiting on a program still compiling');
  assert.equal(v.floats.made.built, m0.built, `no boat's mesh built after the crossing (${JSON.stringify(m0)} → ${JSON.stringify(v.floats.made)})`);
  // (the island's dragons: their teeth one mesh, ~26 physical draws for both in the main pass, was 232)
  assert.ok(Math.max(...dragon) <= 2 * ISLE.budget.dragonDraws, `the dragons' physical draws in the main pass: ${dragon.join(', ')}`);
});
