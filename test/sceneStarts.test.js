import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { installFakeDom } from './fakeDom.js';
import { prepareScene, createSimulation, buildWorld } from '../src/sim/createSimulation.js';
import { toSceneFile, readSceneFile, sceneOfFile } from '../src/editor/sceneFile.js';
import { walkStartOf } from '../src/sim/walkStart.js';
import { STARTS as RULES, fireStateOf, setFireStart, setNoFire, useScenarioFire, fireStartFromHit, setDeploy, deployOf, deployTarget, deploySpawn, deployFromHit, fireStartMessage, deployMessage } from '../src/sim/sceneStarts.js';

installFakeDom();
const { SceneStartsBar, STARTS } = await import('../src/editor/sceneStartsBar.js');

// FEAT-380 (WP-SCENEBAR): the fire at start, the deploy point and the walk-in start, side by side in the Scene's sub
// navigation, each dropped in the screen; kept in the place, saved in the scene file, used by Play.

const src = (f) => readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8');
const place = () => ({ world: { size: [6, 3, 6], h: 0.2, ground: 'soil' }, objects: [] });
const one = () => ({ name: 'One', ...place() });
const world = () => ({ name: 'Two places', zones: { a: place(), b: { ...place(), deploy: { label: 'Deploy here: b' } } }, startZone: 'a', zone: 'a' });

test('the fire at start: the scenario’s, placed (Shift: one more), none; kept in the place you are in', () => {
  const sc = one();
  assert.equal(fireStateOf(sc).state, 'scenario');
  setFireStart(sc, { p: [1, 0.2, 1], radius: 0.4 });
  assert.deepEqual(fireStateOf(sc), { state: 'placed', starts: [{ p: [1, 0.2, 1], radius: 0.4 }] });
  setFireStart(sc, { p: [2, 0.2, 2], radius: 0.4 }, { add: true });
  assert.equal(sc.fireStarts.length, 2, 'Shift+click: one more');
  setFireStart(sc, { p: [3, 0.2, 3], radius: 0.4 });
  assert.equal(sc.fireStarts.length, 1, 'a click: in their place');
  setNoFire(sc);
  assert.equal(fireStateOf(sc).state, 'none');
  assert.equal(sc.fireStarts, undefined);
  useScenarioFire(sc);
  assert.equal(fireStateOf(sc).state, 'scenario');
  // a world of places: in the place, an old fire on the scene itself still counts where a place has none
  const w = world();
  w.fireStarts = [{ p: [1, 0.2, 1], radius: 0.4 }];
  assert.equal(fireStateOf(w).state, 'placed', 'the scene’s own (before FEAT-380)');
  setNoFire(w);
  assert.equal(w.zones.a.noFire, true);
  assert.equal(w.fireStarts, undefined, 'the place has its own now');
  assert.equal(prepareScene(w).scene.noFire, true, 'the simulation takes the place’s');
  w.zone = 'b';
  assert.equal(fireStateOf(w).state, 'scenario', 'another place: its own');
});

test('a click puts the fire on the voxel hit; the simulation starts it there, its marker drawn', () => {
  const sc = one();
  const { world: w } = buildWorld(sc);
  const r = fireStartFromHit(w, { point: [3.05, 0.2, 3.05], normal: [0, 1, 0], voxel: w.voxelAt(3.05, 0.1, 3.05) });
  assert.ok(!r.refused);
  assert.equal(r.radius, Math.max(w.h * RULES.fire.radiusVoxels, RULES.fire.minRadius), 'its radius from the rules file');
  assert.ok(Math.abs(r.p[0] - 3.1) < 1e-6 && Math.abs(r.p[2] - 3.1) < 1e-6, `on the voxel's centre (${r.p})`);
  assert.match(fireStartMessage(r), /Fire at start placed/);
  assert.ok(fireStartFromHit(w, null).refused);
  setFireStart(sc, r);
  const sim = createSimulation(sc);
  assert.ok(sim.markers.some((m) => m.kind === 'start' && m.label === 'Fire start (yours)'), 'its marker');
  setNoFire(sc);
  assert.ok(!createSimulation(sc).markers.some((m) => m.kind === 'start'), 'none: no fire');
});

test('the deploy point: on a floor, kept in the place (its label kept), its marker; deploy puts you there', () => {
  const w = world();
  w.zone = 'b';
  w.world = w.zones.b.world;
  w.objects = w.zones.b.objects;
  const { world: vw } = buildWorld(w);
  const r = deployFromHit(vw, { point: [2, 0.2, 4], normal: [0, 1, 0], voxel: vw.voxelAt(2, 0.1, 4) }, [2, 5, 0]);
  assert.ok(!r.refused, r.refused);
  assert.match(deployMessage(r), /Deploy point set/);
  setDeploy(w, r);
  assert.equal(w.zones.b.deploy.label, 'Deploy here: b', 'its label kept');
  assert.deepEqual(deployOf(w).p, r.p);
  assert.deepEqual(deploySpawn(w.zones.b), { p: r.p, yaw: r.yaw });
  const sim = createSimulation(w);
  assert.ok(sim.markers.some((m) => m.kind === 'deploy'), 'its marker');
  // the place to deploy in: the one you are in, else the first with one; a scene of one place: itself
  assert.equal(deployTarget(w).name, 'b');
  w.zone = 'a';
  assert.equal(deployTarget(w).name, 'b');
  const s1 = one();
  assert.equal(deployTarget(s1), null, 'nowhere to deploy');
  setDeploy(s1, { p: [1, 0.2, 1], yaw: 0.5 });
  assert.deepEqual(deployTarget(s1), { name: null, host: s1 });
  assert.equal(deploySpawn({ deploy: { label: 'x' } }), null, 'a deploy without a point: the walk-in start, as before');
});

test('saved in the scene file and read back: the fire, the deploy point and the walk-in start of a place', async () => {
  const w = world();
  setFireStart(w, { p: [1, 0.2, 1], radius: 0.4 });
  setDeploy(w, { p: [2, 0.2, 2], yaw: 1 });
  w.zones.a.walkStart = { p: [3, 0.2, 3], yaw: 0 };
  const back = await sceneOfFile(readSceneFile(JSON.stringify(toSceneFile(w, { id: 'two' }))));
  back.zone = 'a';
  assert.deepEqual(fireStateOf(back).starts, [{ p: [1, 0.2, 1], radius: 0.4 }]);
  assert.deepEqual(deployOf(back), { p: [2, 0.2, 2], yaw: 1 });
  assert.deepEqual(walkStartOf(back), { p: [3, 0.2, 3], yaw: 0 });
});

/** A fake editor for the bar: its context's calls recorded. */
function fakeEditor(mode = 'edit') {
  const calls = [];
  const cv = document.createElement('canvas');
  const sceneTools = document.createElement('div');
  let fire = 'scenario';
  const ed = {
    mode,
    sceneTools,
    undo: [],
    redo: ['x'],
    hint: null,
    rebuilt: 0,
    state: () => `state${ed.undo.length}`,
    setMode: (m) => (ed.mode = m),
    setHint: (t) => (ed.hint = t),
    rebuild: () => ed.rebuilt++,
    refresh: () => {},
    files: { changed: () => calls.push('changed') },
    ctx: {
      view: { renderer: { domElement: cv }, pick: () => ({ point: [1, 0.2, 1], normal: [0, 1, 0], voxel: 7 }) },
      setFireStartAt: (hit, o) => (calls.push(['fire', hit.point, o.add]), [{}]),
      setDeployAt: (hit) => (calls.push(['deploy', hit.point]), {}),
      setWalkStartAt: (hit) => (calls.push(['walk', hit.point]), null), // (refused)
      fireState: () => ({ state: fire }),
      setNoFire: () => (fire = 'none'),
      useScenarioFire: () => (fire = 'scenario'),
      deployTarget: () => null,
      deploy: () => calls.push('deployNow'),
    },
  };
  return { ed, calls, cv };
}

test('the sub navigation: 🔥 ⊘ 🪂 ▶ 📍 side by side; a button arms the pin, a click in the view drops it (one undo step)', () => {
  const { ed, calls, cv } = fakeEditor('play');
  const bar = new SceneStartsBar(ed);
  assert.equal(ed.sceneTools.children[0], bar.el, 'in the Scene module’s second row');
  assert.deepEqual(bar.el.children.map((b) => b.textContent), ['🔥 Fire at start', '⊘', '🪂 Deploy here', '▶', '📍 Walk-in start']);
  assert.deepEqual(STARTS.map((s) => s[0]), ['fire', 'deploy', 'walk']);
  assert.equal(bar.goBtn.disabled, true, '▶: nowhere to deploy');
  // from Play: Edit world, the pin
  bar.btn.fire.click();
  assert.equal(ed.mode, 'edit');
  assert.equal(bar.armed, 'fire');
  assert.ok(bar.btn.fire.classList.contains('on'));
  assert.match(cv.style.cursor, /^url\("data:image\/svg\+xml/, 'the walk-in start’s pin');
  // a drag orbits (not dropped); a click drops it, Shift: one more
  bar.pointerDown({ button: 0, target: cv, clientX: 10, clientY: 10 });
  bar.pointerUp({ button: 0, target: cv, clientX: 40, clientY: 10, stopImmediatePropagation() {} });
  assert.equal(calls.length, 0, 'a drag: not dropped');
  let stopped = false;
  bar.pointerDown({ button: 0, target: cv, clientX: 10, clientY: 10 });
  bar.pointerUp({ button: 0, target: cv, clientX: 11, clientY: 10, shiftKey: true, stopImmediatePropagation: () => (stopped = true) });
  assert.deepEqual(calls[0], ['fire', [1, 0.2, 1], true]);
  assert.ok(stopped, 'the click is the drop’s, not a pick');
  assert.deepEqual(ed.undo, ['state0'], 'one undo step');
  assert.equal(ed.redo.length, 0);
  assert.equal(ed.rebuilt, 1, 'built again: the fire starts when it is built');
  assert.equal(bar.armed, null, 'not armed after');
  assert.equal(cv.style.cursor, '');
  // the deploy point
  bar.btn.deploy.click();
  assert.equal(bar.drop({ point: [2, 0.2, 2], normal: [0, 1, 0], voxel: 1 }), true);
  assert.deepEqual(calls.filter((c) => c[0] === 'deploy'), [['deploy', [2, 0.2, 2]]]);
  assert.equal(ed.undo.length, 2);
  // the walk-in start refused (main.js says why): no undo step, still armed
  bar.btn.walk.click();
  assert.equal(bar.drop({ point: [0, 0, 0], normal: [1, 0, 0], voxel: 2 }), false);
  assert.equal(ed.undo.length, 2);
  assert.equal(bar.armed, 'walk');
  // again: not armed
  bar.btn.walk.click();
  assert.equal(bar.armed, null);
  // ⊘ none, again the scenario's (undo steps)
  bar.noFireBtn.click();
  assert.ok(bar.noFireBtn.classList.contains('on'));
  assert.equal(bar.btn.fire.dataset.state, 'none');
  bar.noFireBtn.click();
  assert.equal(bar.btn.fire.dataset.state, 'scenario');
  assert.equal(ed.undo.length, 4);
  // ▶ deploys now
  ed.ctx.deployTarget = () => ({ name: 'b' });
  bar.sync();
  bar.goBtn.click();
  assert.ok(calls.includes('deployNow'));
});

test('the Terrain mode: the click goes to its surface under the pointer (through the cut-away), not to its brushes', () => {
  const { ed, calls, cv } = fakeEditor('terrain');
  ed.terrainMode = { hint: () => {}, surf: { hitAt: () => ({ point: [5, 1, 5], normal: [0, 1, 0], voxel: 3 }) } };
  const bar = new SceneStartsBar(ed);
  bar.arm('walk');
  assert.equal(ed.mode, 'terrain', 'stays in the Terrain mode');
  let stopped = 0;
  const ev = { button: 0, target: cv, clientX: 5, clientY: 5, stopImmediatePropagation: () => stopped++, preventDefault() {} };
  bar.pointerDown(ev);
  assert.equal(stopped, 1, 'the brushes do not get the press');
  ed.ctx.setWalkStartAt = (hit) => (calls.push(['walk', hit.point]), {});
  bar.pointerUp(ev);
  assert.deepEqual(calls[0], ['walk', [5, 1, 5]]);
  assert.equal(ed.rebuilt, 0, 'the walk-in start: its marker only, not built again');
});

test('the old entries routed to the bar: no fire toggle in the World’s properties, no Deploy here in the places list; the Terrain panel’s 📍 arms the bar’s', () => {
  const E = src('editor/editor.js');
  assert.ok(!/Fire at start: the scenario/.test(E), 'the lil-gui toggle gone');
  assert.ok(!/class: 'deploy'/.test(E), 'the places list’s Deploy here gone');
  assert.match(E, /new SceneStartsBar\(this\)[\s\S]*new PatrolEditing[\s\S]*new TerrainMode/, 'made before the patrols and the Terrain mode (its click first)');
  assert.match(src('editor/surfaceBrush.js'), /this\.ed\.starts\.arm\('walk'\)/);
  const M = src('main.js');
  assert.match(M, /setFireStartAt: \(hit, o\) => setFireStartAt\(hit, o\)/);
  assert.match(M, /setDeployAt: \(hit\) => setDeployAt\(hit\)/);
  assert.match(M, /startWalk\(deploySpawn\(t\.host\)\)/, 'deploy puts you at the deploy point');
  // (Play's own fire tool keeps it in the place too)
  assert.match(M, /setFireStart\(scene, start, \{ add: e\.shiftKey \}\)/);
});
