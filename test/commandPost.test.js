import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { buildScene } from '../src/models/voxelizer.js';
import { boardOf, linkOf } from '../src/ai/intel.js';
import { COMMAND_WALL, wallFeeds, scheduleFeeds, assignScreens, CommandWallRenderer } from '../src/render/commandWall.js';
import { ARTILLERY, batteryOf, callArtillery } from '../src/ai/artillery.js';
import { stepSupport, pickSupport, requestSupport } from '../src/ai/fireSupport.js';

const scene = (params = {}) => buildScene({ world: { size: [40, 8, 40], h: 0.2 }, objects: [{ type: 'commandPost', params: { side: 'blue', ...params }, x: 20, z: 10 }] }).world;

test('a command post: the board\'s post, its monitor wall, its guns', () => {
  const w = scene();
  assert.equal(w.commandPosts.length, 1);
  const cp = w.commandPosts[0];
  assert.equal(cp.side, 'blue');
  assert.deepEqual(w.commandPost, cp.p, 'the intel board measures the radios to it');
  assert.equal(cp.wall.cols * cp.wall.rows, 8);
  assert.ok(Math.abs(cp.wall.p[0] - 20) < 0.25 && cp.wall.p[1] > 1, 'where it was put (to a voxel)');
  assert.equal(cp.artillery, 'mortars');
  // a man with a handheld set 2 km off is out of its range
  assert.equal(linkOf(w, { p: [20 + 2000, 0, 10], kit: { radio: 'handheld' }, radioBroken: false }), 'range');
});

test('the wall\'s feeds: in contact first, then by unit and team', () => {
  const B = { feeds: new Map() };
  const m = (name) => ({ name, p: [0, 0, 0] });
  const a = m('a'), b = m('b'), c = m('c'), dead = { ...m('d'), dead: true };
  B.feeds.set(a, { unit: 'Bravo', squad: 'R1', contact: false });
  B.feeds.set(b, { unit: 'Alpha', squad: 'R2', contact: false });
  B.feeds.set(c, { unit: 'Charlie', squad: 'CMD', contact: true });
  B.feeds.set(dead, { unit: 'Alpha', squad: 'R1', contact: true });
  assert.deepEqual(wallFeeds(B).map((f) => f.name), ['c', 'b', 'a']);
});

test('the monitor wall updates round-robin within a budget', () => {
  const T = { perFrame: 2, hz: 4 };
  const S = {};
  const seen = [];
  const frames = 30;
  for (let f = 0; f < frames; f++) {
    const pick = scheduleFeeds(S, 8, f / 60, T);
    assert.ok(pick.length <= T.perFrame, 'never more than the budget a frame');
    seen.push(...pick.map((i) => [i, f / 60]));
  }
  // in turn: 0,1 then 2,3 ... every screen once in its first four frames
  assert.deepEqual(seen.slice(0, 8).map(([i]) => i), [0, 1, 2, 3, 4, 5, 6, 7]);
  // none again within 1 / hz
  const last = {};
  for (const [i, t] of seen) {
    if (last[i] != null) assert.ok(t - last[i] >= 1 / T.hz - 1e-9, `screen ${i} redrawn too soon`);
    last[i] = t;
  }
  // a screen with no feed skipped, its turn not spent
  const S2 = {};
  assert.deepEqual(scheduleFeeds(S2, 4, 0, T, [false, true, false, true]), [1, 3]);
  // medium is cheap: small targets, two a frame
  assert.ok(COMMAND_WALL.medium.res <= 160 && COMMAND_WALL.medium.perFrame <= 2);
});

test('the renderer draws a few headcams a frame into small targets, labelled, only with the eye near', () => {
  const w = scene();
  w.time = 0;
  const B = boardOf(w, 'blue');
  const men = [];
  for (let i = 0; i < 6; i++) {
    const m = { name: 'Man ' + i, squad: 'R' + i, p: [10 + i, 0, 30], yaw: 0, kit: { headcam: true } };
    men.push(m);
    B.feeds.set(m, { unit: i < 3 ? 'Alpha' : 'Bravo', squad: m.squad, t: 0, contact: i === 4 });
  }
  let renders = 0;
  const targets = new Set();
  let rt = null;
  const view = {
    scene: new THREE.Scene(),
    camera: new THREE.PerspectiveCamera(),
    renderer: { render: () => (renders++, targets.add(rt)), setRenderTarget: (t) => (rt = t), getRenderTarget: () => rt },
  };
  view.camera.position.set(20, 1.7, 13);
  view.camera.updateMatrixWorld();
  const root = new THREE.Group();
  const R = new CommandWallRenderer(root, view);
  R.setWorld(w);
  R.setTier('medium');
  let perFrame = 0;
  for (let f = 0; f < 12; f++) {
    const before = renders;
    R.update(f / 60);
    perFrame = Math.max(perFrame, renders - before);
  }
  assert.ok(perFrame <= COMMAND_WALL.medium.perFrame, `at most ${COMMAND_WALL.medium.perFrame} a frame (${perFrame})`);
  const st = R.stats();
  assert.equal(st.screens, 8);
  assert.equal(st.live, 6, 'six men streaming, two screens free');
  assert.equal(targets.size, 6, 'each live screen drawn into its own target');
  assert.deepEqual(st.targets, [160, 120]);
  assert.equal(R.walls[0].screens[0].kind, 'contact', 'the team in contact first');
  assert.equal(R.walls[0].screens[7].kind, 'none');
  // a man off the board (his camera shot): his screen says so, the others keep theirs
  const order = R.walls[0].screens.map((s) => s.feed);
  B.feeds.delete(men[4]);
  R.update(1);
  assert.equal(R.walls[0].screens[0].kind, 'lost');
  assert.deepEqual(R.walls[0].screens.slice(1).map((s) => s.feed), order.slice(1), 'nobody moved screens');
  // the eye far off: nothing drawn
  view.camera.position.set(400, 2, 400);
  view.camera.updateMatrixWorld();
  const n = renders;
  for (let f = 0; f < 10; f++) R.update(2 + f / 60);
  assert.equal(renders, n);
});

test('screens kept by their men; a contact takes a quiet screen when none is free', () => {
  const S = [{}, {}];
  const f = (name, contact = false) => ({ m: { name }, name, contact });
  const a = f('a'), b = f('b');
  assert.deepEqual(assignScreens(S, [a, b], 0).map((x) => x.name), ['a', 'b']);
  const c = f('c', true);
  // a gone, c in contact: no screen free (a's still says SIGNAL LOST), c takes it; b keeps his
  const out = assignScreens(S, [c, b], 1);
  assert.deepEqual(out.map((x) => x?.name), ['c', 'b']);
  // d in contact too, none free: a quiet man's screen (b's)
  assert.deepEqual(assignScreens(S, [c, f('d', true), b], 2).map((x) => x?.name), ['c', 'd']);
  // b gone: lost for the hold, then free
  const S2 = [{}, {}];
  assignScreens(S2, [a, b], 0);
  assert.deepEqual(assignScreens(S2, [a], 1).map((x) => x?.name ?? null), ['a', null]);
  assert.ok(S2[1].feed, 'still held (SIGNAL LOST)');
  assignScreens(S2, [a], 20);
  assert.equal(S2[1].feed, null, 'free again');
});

/** A sim stub: the world, rockets as projectiles, no squads. */
function simOf(w) {
  w.projectiles ??= [];
  w.enemies ??= [];
  w.events = [];
  return { world: w, squads: [], fireRocket: (p, v, e) => w.projectiles.push({ type: 'rocket', p: p.slice(), v: v.slice(), energy: e, burn: 3 }) };
}

test('the command\'s own artillery: a fire mission from the post, its rounds falling on the point', () => {
  const w = scene({ ammo: 10 });
  w.time = 0;
  const sim = simOf(w);
  const tgt = [30, 0, 35];
  assert.equal(callArtillery(sim, 'red', tgt), null, 'no guns of the red side');
  const near = { side: 'blue', p: [32, 0, 33] };
  w.enemies.push(near);
  const M = callArtillery(sim, 'blue', tgt);
  assert.ok(M && M.kind === 'artillery' && M.rounds === ARTILLERY.mortars.rounds);
  assert.ok(w.events.some((e) => e.type === 'supportRequested' && /Thunder, Command: fire mission, grid 0030 0035/.test(e.call)));
  const dt = 0.1;
  for (let t = 0; t < 40; t += dt) {
    w.time = t;
    stepSupport(sim, dt);
  }
  // danger close: his own man pulled out of the radius first
  assert.ok(Math.hypot(near.p[0] - tgt[0], near.p[2] - tgt[2]) >= ARTILLERY.mortars.danger);
  const shells = w.projectiles.filter((g) => g.support === 'artillery');
  assert.equal(shells.length, M.rounds, 'its rounds');
  assert.equal(w.commandPosts[0].ammo, 10 - M.rounds, 'out of the guns\' rounds');
  // each a ballistic shell (no motor) that comes down within the spread of the point, plunging
  for (const g of shells) {
    assert.equal(g.burn, 0);
    const T = ARTILLERY.mortars.fall;
    const x = g.p[0] + g.v[0] * T, y = g.p[1] + g.v[1] * T - 0.5 * 9.81 * T * T, z = g.p[2] + g.v[2] * T;
    assert.ok(Math.hypot(x - tgt[0], z - tgt[2]) <= ARTILLERY.mortars.spread + 1e-6);
    assert.ok(Math.abs(y - tgt[1]) < 1e-6);
    const vy = g.v[1] - 9.81 * T;
    assert.ok(Math.atan2(-vy, Math.hypot(g.v[0], g.v[2])) > 0.8, 'steep');
  }
  // out of rounds: no more missions
  w.commandPosts[0].ammo = 0;
  assert.equal(callArtillery(sim, 'blue', tgt), null);
  assert.equal(batteryOf(w, 'blue'), null);
});

test('a team of the side calls the command\'s guns when it has no sniper or tank near', () => {
  const w = scene();
  w.time = 0;
  const sim = simOf(w);
  const said = [];
  const sq = { side: 'blue', unit: 'Alpha', time: 0, host: { side: 'blue' }, members: () => [], say: (m, t) => said.push(t) };
  assert.equal(pickSupport(sim, sq, [30, 0, 35]), 'artillery');
  const M = requestSupport(sim, sq, [30, 0, 35], 'artillery');
  assert.ok(M && M.battery === w.commandPosts[0] && M.danger === ARTILLERY.mortars.danger);
  assert.ok(said.some((t) => /Command, Alpha: request fire mission/.test(t)));
  // beyond the guns' range: none
  w.commandPosts[0].artillery = 'none';
  assert.notEqual(pickSupport(sim, sq, [30, 0, 35]), 'artillery');
});
