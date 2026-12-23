import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SCENARIOS, cloneScene } from './scenes.js';
import { createSimulation } from '../src/sim/createSimulation.js';
import { MODELS } from '../src/models/index.js';
import { KRAKEN, spawnKraken, stepKrakens, hullLoop, mastCoil } from '../src/sim/kraken.js';
import { damageOf } from '../src/vehicles/core/shipDamage.js';
import { halfBreadth, railY, KEEL_Y, KEEL_DEPTH } from '../src/vehicles/water/frigateLayout.js';

/** The kraken scene (a frigate at sea, a kraken deep under her), the camera far off. */
function scene(edit) {
  const sc = cloneScene(SCENARIOS.kraken);
  edit?.(sc);
  const sim = createSimulation(sc);
  sim.world.eye = [-5000, 0, -5000];
  sim.step(sim.dt);
  return sim;
}

const finite = (K) => {
  if (![...K.p, ...K.v, ...K.A, ...K.W].every(Number.isFinite)) return false;
  for (const a of K.arms) for (let k = 0; k < a.x.length; k++) if (!Number.isFinite(a.x[k]) || !Number.isFinite(a.v[k])) return false;
  return true;
};

/** The whole attack, run once: what was there at each of its events, and all along. */
let RUN = null;
function attack() {
  if (RUN) return RUN;
  const sim = scene();
  const w = sim.world;
  const K = w.krakens[0], F = w.frigates[0];
  const R = { sim, w, K, F, at: {}, maxRoll: 0, ok: true, bodyOk: true, steps: 0, level: w.sea.level, states: [] };
  const snap = (ev) => {
    const b = F.ship.body;
    R.at[ev] = {
      t: w.time, state: K.state, p: K.p.slice(), q: F.ship.toShip(K.p), ship: [b.X, b.Y, b.Z], roll: b.roll, visible: K.visible,
      d: Math.hypot(K.p[0] - b.X, K.p[2] - b.Z),
      arms: K.arms.map((a) => ({ task: a.task, kind: a.path?.kind ?? null, grips: a.grips, T: a.T, pts: [...a.grip].map((g, k) => (g ? F.ship.toShip([a.x[k * 3], a.x[k * 3 + 1], a.x[k * 3 + 2]]).concat(a.rad[k]) : null)).filter(Boolean) })),
      damage: JSON.parse(JSON.stringify({ ...damageOf(F), leaks: damageOf(F).leaks.length })), masts: { ...(F.ship.mastLost ?? {}) },
      railUnder: R.level - F.ship.toWorld([0, railY(0), 0])[1],
    };
  };
  for (const ev of ['surfaced', 'seized', 'mastSnapped', 'draggedUnder', 'submerged']) K.on(ev, () => R.at[ev] || snap(ev));
  K.on('state', (e) => R.states.push(e.state));
  for (let k = 0; k < 1500 && !R.at.submerged; k++) {
    sim.step(sim.dt);
    R.steps++;
    const b = F.ship.body;
    R.maxRoll = Math.max(R.maxRoll, Math.abs(b.roll));
    if (K.state === 'crush' && !R.at.crush && K.tState > 8) snap('crush');
    R.ok &&= finite(K);
    R.bodyOk &&= [b.X, b.Y, b.Z, b.roll, b.pitch, b.yaw, b.vx, b.vy, b.vz].every(Number.isFinite);
  }
  snap('end');
  return (RUN = R);
}

test('the kraken is a model and a scene: placed, it lurks deep under the sea', () => {
  assert.ok(MODELS.kraken, 'in the models registry');
  const built = MODELS.kraken.build({ size: 30 }, { h: 0.5 });
  assert.equal(built.props[0].type, 'kraken');
  const sim = scene((sc) => (sc.objects[2].params.attack = 'none'));
  const w = sim.world;
  assert.equal(w.krakens.length, 1);
  const K = w.krakens[0];
  assert.equal(K.state, 'lurk');
  assert.equal(K.arms.length, 8);
  assert.ok(K.arms[0].len > 46, 'an arm longer than a frigate');
  for (let k = 0; k < 150; k++) sim.step(sim.dt);
  assert.equal(K.state, 'lurk');
  assert.ok(!K.visible, 'nothing of it shows');
  // (deep: as deep as it may, on the open sea's bottom of 30 m, src/vehicles/water/frigateWorld.js floorAt; not under it)
  assert.ok(K.p[1] < w.sea.level - 20, `deep (${(w.sea.level - K.p[1]).toFixed(0)} m)`);
  assert.ok(K.p[1] >= w.sea.level - 30 + KRAKEN.belly * K.size - 0.05, 'over the bottom');
  assert.ok(Math.hypot(K.v[0], K.v[2]) > 0.2, 'roaming');
  assert.ok(finite(K));
  assert.ok(!w.frigates[0].fleeing, 'not sighted');
});

test('it comes up under its target and breaks the surface beside her', () => {
  const R = attack();
  assert.deepEqual(R.states.slice(0, 3), ['stalk', 'rise', 'seize']);
  const S = R.at.surfaced;
  assert.ok(S, 'surfaced');
  assert.ok(S.visible);
  assert.ok(S.d < 45, `${S.d.toFixed(0)} m from her`);
  // (the splashes and the swell: the water knows)
  assert.ok(R.w.events.some((e) => e.type === 'kraken' && e.kind === 'surfaced'));
  assert.ok(R.w.waveImpacts?.some((e) => e.kraken) || R.w.waveImpactId > 0, 'spray thrown');
});

test('its arms reach her and wrap her: round her hull, round her masts, their points on her', () => {
  const R = attack();
  const S = R.at.seized;
  assert.ok(S, 'seized');
  // (in her frame then: not now, when she lies on the bottom)
  assert.ok(Math.abs(S.q[2]) > 8, `it lies beside her (${S.q[2].toFixed(1)} m off her middle)`);
  const holding = S.arms.filter((a) => a.grips >= 4);
  assert.ok(holding.length >= 4, `${holding.length} arms hold her`);
  const C = R.at.crush;
  const hull = C.arms.filter((a) => a.kind === 'hull' && a.grips >= 8);
  assert.ok(hull.length >= 3, `${hull.length} arms round her hull`);
  let worst = 0;
  for (const a of hull) {
    for (const [x, y, z, r] of a.pts) {
      // on her: the arm's own radius from her side, her rail or her keel
      const hb = halfBreadth(x, Math.min(Math.max(y, KEEL_Y + 0.01), railY(x)));
      const d = Math.min(Math.abs(Math.abs(z) - hb), Math.abs(y - railY(x)), Math.abs(y - (KEEL_Y - KEEL_DEPTH)));
      worst = Math.max(worst, Math.abs(d - r));
    }
    // right round: on both her sides, over her deck and under her keel
    assert.ok(a.pts.some((q) => q[2] > 3) && a.pts.some((q) => q[2] < -3), 'both sides');
    assert.ok(a.pts.some((q) => q[1] > 6) && a.pts.some((q) => q[1] < -4), 'over the rail and under the keel');
  }
  assert.ok(worst < 1.6, `the gripping points lie on her (worst ${worst.toFixed(2)} m off)`);
  // (the squeeze presses them in a little)
  assert.ok(R.at.seized.arms.some((a) => a.kind === 'mast' && a.grips >= 3) || C.arms.some((a) => a.kind === 'mast' && a.grips >= 3) || Object.keys(C.masts).length, 'an arm round a mast');
  assert.ok(C.arms.some((a) => a.T > 1e5), 'they pull');
});

test('she is heeled, crushed and dragged under in a bounded time', () => {
  const R = attack();
  const U = R.at.draggedUnder;
  assert.ok(U, 'dragged under');
  const took = U.t - R.at.seized.t;
  assert.ok(took < 90, `${took.toFixed(0)} s from seized to under`);
  assert.ok(R.maxRoll > 0.15, `heeled ${(R.maxRoll * 57.3).toFixed(0)}°`);
  assert.ok(R.maxRoll < 1.4, 'not rolled right over');
  assert.ok(U.damage.hull < 0.5, `hull ${U.damage.hull.toFixed(2)}`);
  assert.ok(U.damage.leaks >= 3 && U.damage.water > 400, `${U.damage.leaks} holes, ${U.damage.water.toFixed(0)} m³ aboard`);
  assert.ok(Object.keys(U.masts).length >= 2, `masts gone: ${Object.keys(U.masts)}`);
  assert.ok(U.damage.sunk, 'foundered');
  assert.ok(U.railUnder > KRAKEN.under - 0.5);
  const E = R.at.end;
  assert.ok(E.railUnder > 10, `she goes on down (${E.railUnder.toFixed(0)} m)`);
  assert.ok(R.w.events.some((e) => e.type === 'frigate' && /founders/.test(e.name)));
  assert.ok(R.w.events.some((e) => e.type === 'frigate' && /mast goes over the side/.test(e.name)));
  assert.ok(R.bodyOk, 'her body stays finite');
});

test('then it lets go and goes back down', () => {
  const R = attack();
  assert.ok(R.at.submerged, 'submerged');
  assert.equal(R.K.state, 'lurk');
  assert.ok(R.K.p[1] < R.level - 20 && R.K.p[1] >= R.level - 30 + KRAKEN.belly * R.K.size - 0.05, 'down on the bottom');
  assert.ok(!R.K.visible);
  assert.equal(R.K.arms.reduce((s, a) => s + a.grips, 0), 0);
  assert.equal(R.K.target, null);
  assert.ok(R.at.submerged.t - R.at.draggedUnder.t < 60);
  // the wreck stays down
  for (let k = 0; k < 100; k++) R.sim.step(R.sim.dt);
  const y = R.F.ship.body.Y;
  for (let k = 0; k < 50; k++) R.sim.step(R.sim.dt);
  assert.ok(R.level - R.F.ship.toWorld([0, railY(0), 0])[1] > 10, 'still under');
  assert.ok(Math.abs(R.F.ship.body.Y - y) < 0.5, 'on the bottom');
  assert.ok(R.F.wreck, 'a wreck (src/vehicles/core/shipDamage.js)');
  assert.ok(R.F.abandoned, 'her crew abandoned her as she foundered (src/ai/commanders/naval.js)');
});

test('no number goes wrong all the way through', () => {
  const R = attack();
  assert.ok(R.ok, 'every point of every arm finite at every step');
  assert.equal(R.K.nan, undefined);
});

test('its step is cheap: under 2 ms with all eight arms at work', () => {
  const sim = scene();
  const w = sim.world;
  const K = w.krakens[0];
  for (let k = 0; k < 600 && K.state !== 'crush'; k++) sim.step(sim.dt);
  assert.equal(K.state, 'crush');
  assert.ok(K.arms.every((a) => a.task !== 'trail'), 'all arms busy');
  // (the best of several runs of its own step at a frame's dt: the machine may be busy)
  let best = Infinity;
  for (let r = 0; r < 6; r++) {
    const t0 = performance.now();
    for (let k = 0; k < 60; k++) stepKrakens(sim, 1 / 60);
    best = Math.min(best, (performance.now() - t0) / 60);
  }
  assert.ok(best < 2, `${best.toFixed(3)} ms a step`);
  assert.ok(finite(K));
});

test('paths on a ship: a loop goes right round her hull, a coil climbs her mast', () => {
  const sim = scene((sc) => (sc.objects[2].params.attack = 'none'));
  const K = sim.world.krakens[0];
  K.attack(sim.world.frigates[0]);
  const T = K.target;
  const L = hullLoop(T, 2, 1, 60);
  assert.ok(L.pts.some((q) => q.p[2] > 4) && L.pts.some((q) => q.p[2] < -4) && L.pts.some((q) => q.p[1] < -5));
  let len = 0;
  for (let j = 1; j < L.pts.length; j++) len += Math.hypot(...L.pts[j].p.map((v, c) => v - L.pts[j - 1].p[c]));
  assert.ok(len >= 60 && len < 110, `${len.toFixed(0)} m of path`);
  const M = mastCoil(T, 'main', 1, 30);
  const top = M.pts[M.pts.length - 1].p;
  assert.ok(top[1] > railY(1) + 8, 'up the mast');
  assert.ok(M.pts.slice(2).every((q) => Math.hypot(q.p[0] - 1, q.p[2]) < 0.6), 'round the mast');
});

test('it flinches from shot and blasts; hurt enough it lets go and goes down', () => {
  const sim = scene();
  const w = sim.world;
  const K = w.krakens[0], F = w.frigates[0];
  for (let k = 0; k < 600 && K.state !== 'crush'; k++) sim.step(sim.dt);
  assert.equal(K.state, 'crush');
  const before = K.arms.reduce((s, a) => s + a.grips, 0);
  assert.ok(before > 20);
  // a round shot into its mantle (a ball of the ship's own, put where the mantle is)
  const ap = K.apex();
  const mid = [(K.p[0] + ap[0]) / 2, (K.p[1] + ap[1]) / 2, (K.p[2] + ap[2]) / 2];
  F.ship.balls.push({ p: mid, v: [300, 0, 0], m: 8.2, d: 0.13, t: 0, from: 'test', bounces: 0, path: [mid.slice()], done: false, start: mid.slice() });
  let flinched = null;
  K.on('flinched', (e) => (flinched = e));
  sim.step(sim.dt);
  assert.ok(flinched, 'flinched');
  assert.equal(flinched.why, 'round shot');
  assert.ok(K.health < 1, `hurt (${K.health.toFixed(2)})`);
  assert.ok(K.arms.reduce((s, a) => s + a.grips, 0) < before, 'arms let go');
  assert.ok(K.pale > 0.3, 'blanched');
  // a blast beside it
  w.events.push({ type: 'explosion', pos: K.p.slice(), time: w.time, energy: 4e8, radius: 20, name: 'test' });
  sim.step(sim.dt);
  assert.ok(K.health < 0.8);
  // hurt past what it will stand: it flees
  K.health = 0.2;
  K.flinch(0.9, K.p);
  assert.equal(K.state, 'submerge');
  for (let k = 0; k < 200 && K.state !== 'lurk'; k++) sim.step(sim.dt);
  assert.equal(K.state, 'lurk');
  assert.ok(finite(K));
});

test('a small boat too: taken, holed and pulled under', () => {
  const sim = scene((sc) => {
    sc.objects[1] = { type: 'rowBoat', params: { length: 5.5, beam: 1.9, depth: 0.9, crew: 0, moored: false }, x: 30, z: 30, y: 7.5 };
    sc.objects[2].params.attack = 'none';
  });
  const w = sim.world;
  for (let k = 0; k < 10; k++) sim.step(sim.dt);
  const f = w.floats[0];
  assert.ok(f?.body, 'a boat afloat');
  const K = w.krakens[0];
  K.p[0] = 55;
  K.p[2] = 40;
  K.p[1] = w.sea.level - 30;
  K.attack(f);
  let seized = false, under = false;
  K.on('seized', () => (seized = true));
  K.on('draggedUnder', () => (under = true));
  let ok = true;
  for (let k = 0; k < 900 && K.state !== 'lurk'; k++) {
    sim.step(sim.dt);
    ok &&= finite(K) && Number.isFinite(f.body.X + f.body.Y + f.body.Z + f.body.roll + f.body.pitch);
  }
  assert.ok(ok, 'finite');
  assert.ok(seized, 'seized');
  assert.ok(under, 'dragged under');
  assert.ok(f.stove > 0, 'stove in');
  assert.ok(f.body.sunk || f.body.swamped || f.body.water > 0.2, 'the sea in it');
});

test('a lookout sights it on the surface (world.seaMonsters): a monster; the captain flees it', () => {
  const sim = scene((sc) => (sc.objects[2].params.attack = 'none'));
  const w = sim.world;
  const F = w.frigates[0];
  const K = w.krakens[0];
  assert.ok(w.seaMonsters.includes(K.contact), 'its contact is listed');
  assert.equal(K.contact.kind, 'monster');
  assert.equal(K.contact.gone, true, 'deep: nothing to sight');
  // under way on her course for a while, nothing in sight
  for (let k = 0; k < 250; k++) sim.step(sim.dt);
  assert.ok(!F.fleeing);
  const b = F.ship.body;
  const sp0 = Math.hypot(b.vx, b.vz);
  assert.ok(sp0 > 1, `under way (${sp0.toFixed(1)} m/s)`);
  // it comes up right ahead of her, 260 m off
  const ahead = [b.vx / sp0, b.vz / sp0];
  K.home = [b.X + ahead[0] * 260, b.Z + ahead[1] * 260];
  K.roam = 0;
  K.p[0] = K.goal[0] = K.home[0];
  K.p[2] = K.goal[2] = K.home[1];
  K.p[1] = w.sea.level - 20;
  K.rise();
  const closing = () => (b.vx * (K.p[0] - b.X) + b.vz * (K.p[2] - b.Z)) / Math.hypot(K.p[0] - b.X, K.p[2] - b.Z);
  const closing0 = closing();
  assert.ok(closing0 > 0.5, 'she stands towards it');
  for (let k = 0; k < 900 && !(F.fleeing && closing() < -0.5); k++) sim.step(sim.dt);
  assert.equal(K.state, 'surfaced');
  assert.equal(K.contact.gone, false);
  assert.ok(F.fleeing, 'the captain flees');
  assert.equal(F.fleeing.from, K.contact);
  assert.ok(w.events.some((e) => e.type === 'seaBattle' && /flees from monster/.test(e.name)));
  // steering away: she no longer closes it, the range opens
  assert.ok(closing() < -0.5, `opening the range at ${(-closing()).toFixed(1)} m/s`);
  const d1 = Math.hypot(K.p[0] - b.X, K.p[2] - b.Z);
  for (let k = 0; k < 100; k++) sim.step(sim.dt);
  assert.ok(Math.hypot(K.p[0] - b.X, K.p[2] - b.Z) > d1, 'farther off');
  // gone down: no longer to be sighted
  K.submerge();
  for (let k = 0; k < 300 && K.state !== 'lurk'; k++) sim.step(sim.dt);
  assert.equal(K.contact.gone, true);
});

test('spawnKraken puts one in any world with a sea, and rise() brings it up with nothing to take', () => {
  const sim = scene((sc) => sc.objects.splice(1, 2));
  const w = sim.world;
  assert.ok(!w.krakens?.length);
  const K = spawnKraken(w, { at: [200, 200], depth: 30 });
  let up = false;
  K.on('surfaced', () => (up = true));
  K.rise();
  for (let k = 0; k < 200 && K.state !== 'surfaced'; k++) sim.step(sim.dt);
  assert.equal(K.state, 'surfaced');
  assert.ok(up && K.visible);
  for (let k = 0; k < 100; k++) sim.step(sim.dt);
  assert.ok(K.arms.some((a) => a.task === 'flail' && [...a.above].some(Boolean)), 'an arm in the air');
  K.submerge();
  for (let k = 0; k < 200 && K.state !== 'lurk'; k++) sim.step(sim.dt);
  assert.equal(K.state, 'lurk');
  assert.ok(finite(K));
});

test('at night in a gale, a ship with way on (krakenStorm): overhauled, seized, stopped and dragged under', () => {
  const sc = cloneScene(SCENARIOS.krakenStorm);
  const sim = createSimulation(sc);
  sim.world.eye = [-5000, 0, -5000];
  const w = sim.world;
  sim.step(sim.dt);
  const K = w.krakens[0], F = w.frigates[0];
  assert.equal(F.nation, 'pirates');
  const at = {};
  for (const ev of ['seized', 'draggedUnder']) K.on(ev, () => (at[ev] = { t: w.time, sp: Math.hypot(F.ship.body.vx, F.ship.body.vz) }));
  let sp = 0, ok = true;
  for (let k = 0; k < 700 && !at.draggedUnder; k++) {
    sim.step(sim.dt);
    if (K.state === 'rise') sp = Math.max(sp, Math.hypot(F.ship.body.vx, F.ship.body.vz));
    ok &&= finite(K);
  }
  assert.ok(sp > 3.5, `she was making ${sp.toFixed(1)} m/s`);
  assert.ok(at.seized, 'seized');
  assert.ok(at.draggedUnder, 'dragged under');
  assert.ok(at.draggedUnder.t - at.seized.t < 90);
  assert.ok(ok);
});

test("coming at the surface (approach: 'surface'): seen from afar, the ship flees, it overhauls her and takes her on the side asked", () => {
  const sim = scene((sc) => (sc.objects[2].params.attack = 'none'));
  const w = sim.world;
  const K = w.krakens[0], F = w.frigates[0];
  K.p[0] = 30;
  K.p[2] = 700;
  K.home = [30, 700];
  K.attack(F, { approach: 'surface', side: 'starboard' });
  let seen = 0, seized = false, fled = false;
  K.on('seized', () => (seized = true));
  for (let k = 0; k < 700 && !seized; k++) {
    sim.step(sim.dt);
    const b = F.ship.body;
    if (K.state === 'stalk' && K.visible && Math.hypot(K.p[0] - b.X, K.p[2] - b.Z) > 100) seen++;
    fled ||= !!F.fleeing;
  }
  assert.ok(seen > 20, `seen coming for ${(seen * sim.dt).toFixed(0)} s`);
  assert.ok(fled, 'she flees it');
  assert.ok(seized, 'overhauled and seized');
  assert.equal(K.side, -1);
  assert.ok(F.ship.toShip(K.p)[2] < -6, 'on her starboard side (her frame: −z)');
  assert.ok(finite(K));
});
