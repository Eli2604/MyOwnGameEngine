import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';
import { installFakeDom } from './fakeDom.js';
import { canvasStandIn } from './helpers/glStandIn.mjs';
import { watchedGL } from './helpers/watchedGL.mjs';
import RULES from '../src/files/rules/placeFast.json' with { type: 'json' };

// WP-PLACEFAST (ENG-81, plan round 511): no long frame when a group is placed. The lead's CPU profile of windowEntry with
// a Fire team placed in Edit world: the placing frame ~0.45 s (the place's world built again on the page's thread, ENG-80)
// and a program used before its compile was done (getProgramInfoLog at its first draw, up to ~0.55 s now and then).
//  1. The place's world built in a worker (ui/rebuildAhead.js, the place builder's script sim/prebuild.worker.js run here
//     on this thread as its own task): the page's part of the placing (the send, the world's arrival and the place
//     started from it) each under the rules' budget (files/rules/placeFast.json frameMs.budget), measured here; the same
//     world as built at once.
//  2. The figures kept over the rebuild (render/figurePool.js release, render/enemies.js setWorld): only the group's men
//     built, each of the place's own taking the figure he had (a work counter: figures built a frame).
//  3. A material changed after its background compile (render/asyncCompile.js restale) compiled again in the background,
//     not at its draw; and a Fire team's figures coming in among one already drawn: no query that waits for the driver
//     on a program still compiling, none drawn before it is done (test/helpers/watchedGL.mjs).

const doc = installFakeDom();
const mk = doc.createElement.bind(doc);
const ctx2d = new Proxy({}, { get: () => () => ({ addColorStop() {} }) });
doc.createElement = (t) => Object.assign(mk(t), t === 'canvas' ? { getContext: () => ctx2d } : {});
globalThis.requestAnimationFrame ??= (f) => setTimeout(f, 0);
globalThis.cancelAnimationFrame ??= (i) => clearTimeout(i);

const BUDGET = RULES.frameMs.budget;
const tick = () => new Promise((r) => setTimeout(r, 0));
const ms = (f) => {
  const t = performance.now();
  const r = f();
  return [performance.now() - t, r];
};

/** windowEntry as the page has it, and with a Fire team placed where the view looks (editor/editor.js placeGroup). */
async function placed() {
  const { groupObject, GROUP_PRESETS } = await import('../src/ai/groups.js');
  const { ensureLibrary, loadAnimSets } = await import('../src/ai/agents.js');
  const sc = JSON.parse(fs.readFileSync(new URL('../public/examples/scenes/windowEntry/windowEntry.scene.json', import.meta.url), 'utf8'));
  const scene = sc.scene ?? sc;
  const G = GROUP_PRESETS.find((g) => g.id === 'preset-fireteam');
  assert.ok(G, 'the Fire team preset');
  const node = groupObject(G, ensureLibrary(), { animSets: loadAnimSets() });
  node.x = 10;
  node.z = 10;
  return { scene, with: { ...scene, objects: [...scene.objects, node] }, G };
}

// (the place builder's worker script run on this thread: its self faked, each message a task of its own, cloned as postMessage clones)
let replyTo = null;
globalThis.self = { postMessage: (d, transfer) => setTimeout(() => replyTo.onmessage({ data: structuredClone(d, { transfer }) }), 0) };
await import('../src/sim/prebuild.worker.js');
const workerHandler = globalThis.self.onmessage;
const fakeWorker = () => {
  const w = {
    posted: 0,
    postMessage(m) {
      w.posted++;
      const data = structuredClone(m);
      setTimeout(() => ((replyTo = w), workerHandler({ data })), 0);
    },
    terminate() {},
  };
  return w;
};

test("a group placed: the place's world built in the worker, the page's part of it each under the budget, the same world as built at once", async () => {
  const { createSimulation } = await import('../src/sim/createSimulation.js');
  const { RebuildAhead } = await import('../src/ui/rebuildAhead.js');
  const P = await placed();
  // before: the place built again on the page's thread, all in the placing frame (main.js load(scene, false))
  createSimulation(P.with); // (warm: the modules' first run)
  const [before, simNow] = ms(() => createSimulation(P.with));
  // after: sent to the worker; the page's part the send and the arrival (the place started from the built world)
  const R = new RebuildAhead({ makeWorker: fakeWorker, on: true });
  let arriveMs = null, sim = null;
  const [sendMs, sent] = ms(() =>
    R.build(P.with, (built, err) => {
      assert.ok(built, `built (${err})`);
      [arriveMs, sim] = ms(() => createSimulation(P.with, built));
    }),
  );
  assert.equal(sent, true, 'sent to the worker');
  assert.ok(R.busy);
  for (let i = 0; i < 2000 && R.busy; i++) await tick();
  assert.equal(R.busy, false, 'the world came back');
  assert.ok(sim, 'the place started from it');
  console.log(`# windowEntry, a Fire team placed: the page's thread ${before.toFixed(1)} ms in one frame before; after: the send ${sendMs.toFixed(1)} ms, the arrival ${arriveMs.toFixed(1)} ms (the worker's build ${R.stats.lastMs} ms off the page); budget ${BUDGET} ms`);
  assert.ok(sendMs < BUDGET, `the send ${sendMs.toFixed(1)} ms`);
  assert.ok(arriveMs < BUDGET, `the arrival ${arriveMs.toFixed(1)} ms`);
  // the same world: the group's men in it, the same voxels
  const a = simNow.world, b = sim.world;
  assert.equal(b.enemies.length, a.enemies.length);
  assert.ok(b.enemies.length >= 4 + (createSimulation(P.scene).world.enemies?.length ?? 0), 'the Fire team\'s four men in it');
  assert.deepEqual([b.nx, b.ny, b.nz], [a.nx, a.ny, a.nz]);
  assert.ok(Buffer.from(a.mat.buffer, a.mat.byteOffset, a.mat.byteLength).equals(Buffer.from(b.mat.buffer, b.mat.byteOffset, b.mat.byteLength)), 'the same voxels');
  assert.deepEqual(b.enemies.map((e) => e.p.map((x) => +x.toFixed(3))), a.enemies.map((e) => e.p.map((x) => +x.toFixed(3))), 'the men where they stand');
});

test('an edit restarted at once, or another build, drops what is on its way; a worker\'s error or none: built at once', async () => {
  const { RebuildAhead } = await import('../src/ui/rebuildAhead.js');
  const P = await placed();
  const R = new RebuildAhead({ makeWorker: fakeWorker, on: true });
  let got = 0;
  assert.ok(R.build(P.with, () => got++));
  R.cancel();
  for (let i = 0; i < 400; i++) await tick();
  assert.equal(got, 0, 'cancelled: not taken');
  assert.ok(R.build(P.with, () => (got += 10)));
  assert.ok(R.build(P.with, () => (got += 100)));
  for (let i = 0; i < 2000 && R.busy; i++) await tick();
  for (let i = 0; i < 400; i++) await tick();
  assert.equal(got, 100, 'the last one only');
  assert.equal(R.stats.dropped, 2);
  // no worker (node, the tests' default; the rules off): false, built at once by the caller
  assert.equal(new RebuildAhead().build(P.with, () => {}), false);
  assert.equal(new RebuildAhead({ makeWorker: fakeWorker, on: false }).build(P.with, () => {}), false);
  // the worker's error: done(null, error), the caller builds at once
  const E = new RebuildAhead({ makeWorker: () => ({ postMessage() {}, terminate() {} }), on: true });
  let err = null;
  assert.ok(E.build(P.with, (b, e) => (err = [b, e])));
  E.worker.onerror({ message: 'boom', preventDefault() {} });
  assert.deepEqual(err, [null, 'boom']);
  // a description that cannot be sent (a function in it): false
  const C = new RebuildAhead({ makeWorker: () => ({ postMessage: (m) => structuredClone(m), terminate() {} }), on: true });
  assert.equal(C.build({ ...P.with, f: () => 1 }, () => {}), false);
});

test('the figures kept over an edit\'s rebuild: only the group\'s men built, each of the place\'s own taking his', async () => {
  const { FigurePool, FIGURE_BUILD } = await import('../src/render/figurePool.js');
  let built = 0;
  const who = (e) => `${e.objIndex}|${e.name}`;
  const pool = new FigurePool({ build: (e, lo) => (built++, { loadout: lo, made: e.name }), loadout: (e) => e.loadout, who, reset() {}, hide() {}, dispose() {} });
  const men = (n, oi, name, loadout = 'rifle') => Array.from({ length: n }, (_, k) => ({ objIndex: oi, name: `${name} ${k + 1}`, loadout, p: [k, 0, 0] }));
  // windowEntry's own: a squad of six and a guard with a pistol
  const place = [...men(6, 3, 'Rope team'), ...men(1, 5, 'Guard', 'pistol')];
  for (let f = 0; f < 10; f++) pool.assign(place);
  const had = new Map(place.map((e) => [who(e), pool.of(e)]));
  assert.equal(built, 7);
  // the place built again (new objects, the same men) with a Fire team: its four men new
  const again = [...place.map((e) => ({ ...e })), ...men(4, 9, 'Fire team')];
  pool.release();
  built = 0;
  const perFrame = [];
  for (let f = 0; f < 10; f++) {
    const b0 = built;
    pool.assign(again);
    perFrame.push(built - b0);
  }
  assert.equal(built, 4, 'the Fire team\'s four built, no more');
  assert.ok(Math.max(...perFrame) <= FIGURE_BUILD.perFrame, `at most ${FIGURE_BUILD.perFrame} a frame (${perFrame})`);
  for (const e of again.slice(0, place.length)) assert.equal(pool.of(e), had.get(who(e)), `${e.name}: the figure he had`);
  console.log(`# a Fire team placed in windowEntry's seven: figures built ${7 + 4} before (every one again), 4 after; reused ${pool.stats.reused}`);
  // (the renderer: a world that is its place built again keeps them; another scene does not)
  const { EnemyRenderer } = await import('../src/render/enemies.js');
  const R = new EnemyRenderer(new THREE.Scene(), null);
  const old = { enemies: [] };
  R.opWorld = old;
  R.setWorld({ rebuildOf: old });
  assert.ok(R.keepFor?.rebuildOf === old, 'the same place: kept');
  R.setWorld({ enemies: [] });
  assert.equal(R.keepFor, null, 'another: not');
});

/** A renderer on the watched stand-in with the background compile as render/view.js installs it; the sun's shadow on. */
function watched() {
  const { gl, W } = watchedGL();
  const r = new THREE.WebGLRenderer({ canvas: canvasStandIn(), context: gl });
  r.shadowMap.enabled = true;
  const S = new THREE.Scene();
  return { r, S, W, gl };
}

test('a material changed after its background compile: compiled again in the background, its stand-in meanwhile, not at its draw', async () => {
  const { installAsyncCompile } = await import('../src/render/asyncCompile.js');
  const { r, S, W } = watched();
  const ac = installAsyncCompile(r, { gate: (s) => s === S, force: true });
  const sun = new THREE.DirectionalLight();
  sun.castShadow = true;
  S.add(sun, new THREE.HemisphereLight());
  const m = new THREE.MeshStandardMaterial({ color: 0x806040 });
  m.name = 'kit';
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(), m);
  mesh.castShadow = true;
  S.add(mesh);
  const cam = new THREE.PerspectiveCamera(50, 1, 0.1, 100);
  cam.position.set(0, 0, 4);
  W.watching = true;
  const frame = () => {
    r.render(S, cam);
    ac.flush();
    W.tick();
  };
  for (let f = 0; f < 6; f++) frame();
  assert.ok(W.draws.some((d) => d.ready && d.name === 'kit' && !d.target), 'drawn');
  // his kit's look changed: a new program (a define of its own: as an outfit's or a mask's switch would)
  m.defines = { KIT_WORN: 1 };
  m.needsUpdate = true;
  const d0 = W.draws.length;
  for (let f = 0; f < 6; f++) frame();
  assert.deepEqual(W.early, [], 'a query that waits on a program compiling');
  assert.deepEqual([...new Set(W.draws.slice(d0).filter((d) => !d.ready).map((d) => d.name))], [], 'a program drawn before it was done');
  assert.ok(ac.stats.stale >= 1, `found changed (${ac.stats.stale})`);
  assert.ok(W.draws.slice(d0).some((d) => d.name === 'standIn'), 'its stand-in drawn meanwhile');
  // changed every frame: after staleMax it is let through (drawn, as three would), not kept on its stand-in for good
  const d1 = W.draws.length;
  for (let f = 0; f < 4 * (RULES.compile.staleMax + 2); f++) {
    if (f % 4 === 0) {
      m.defines = { KIT_WORN: f };
      m.needsUpdate = true;
    }
    frame();
  }
  const last = W.draws.slice(d1).filter((d) => !d.target).slice(-2);
  assert.ok(last.length && last.every((d) => d.name === 'kit'), `its own drawn in the end (${last.map((d) => d.name)})`);
});

test("a Fire team's figures coming in among one drawn: no query waits on a program compiling, none drawn unready", async () => {
  const { installAsyncCompile } = await import('../src/render/asyncCompile.js');
  const { loadOperatorBody, OperatorFigure } = await import('../src/operator/rig.js');
  const { expandGroup } = await import('../src/models/groupExpand.js');
  const P = await placed();
  const { r, S, W } = watched();
  const ac = installAsyncCompile(r, { gate: (s) => s === S, force: true });
  const sun = new THREE.DirectionalLight();
  sun.castShadow = true;
  S.add(sun, sun.target, new THREE.HemisphereLight());
  S.add(new THREE.Mesh(new THREE.PlaneGeometry(40, 40), new THREE.MeshStandardMaterial()));
  const cam = new THREE.PerspectiveCamera(50, 1.5, 0.05, 500);
  cam.position.set(0, 1.6, 5);
  cam.updateMatrixWorld();
  const A = await loadOperatorBody({ lod: 'game', sync: true, distant: false, kit: [] });
  const one = new OperatorFigure(A, { near: true, loadout: 'rifle' });
  await one.askKit?.();
  S.add(one.group);
  W.watching = true;
  const frame = () => {
    S.updateMatrixWorld(true);
    r.render(S, cam);
    ac.flush();
    W.tick();
  };
  for (let f = 0; f < 24; f++) frame();
  // the Fire team placed: its men as the world has them (models/groupExpand.js), each a figure of his loadout, his looks on
  const node = P.with.objects.at(-1);
  const men = expandGroup({ ...node.params }).enemies;
  assert.equal(men.length, 4, 'four men');
  const d0 = W.draws.length;
  for (const [k, e] of men.entries()) {
    const f = new OperatorFigure(A, { near: true, loadout: e.loadout ?? 'rifle' });
    await f.askKit?.();
    if (e.looks) f.setLooks(e.looks);
    f.group.position.set(k - 1.5, 0, 0);
    f.update(1 / 30);
    S.add(f.group);
  }
  for (let f = 0; f < 30; f++) frame();
  assert.deepEqual(W.early, [], 'a query that waits for the driver on a program not done');
  assert.deepEqual([...new Set(W.draws.slice(d0).filter((d) => !d.ready).map((d) => d.name))], [], 'a program drawn before it was done');
  console.log(`# a Fire team's figures in: ${new Set(W.draws.slice(d0).map((d) => d.name)).size} programs drawn, none before done; stale ${ac.stats.stale}`);
});
