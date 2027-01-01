// FEAT-250, WP-FERRY2: the 40 m ferry with people on its decks (src/world/transport/routes/ferryPeople.js on its deck
// nav, ferryPlan.js), its voxels that burn (ferryVoxels.js) and two ferries seeing each other (ferryAvoid.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSimulation } from '../src/sim/createSimulation.js';
import { MAT } from '../src/sim/materials.js';
import { F_BURNING } from '../src/sim/world.js';
import { initFloat, rot } from '../src/sim/buoyancy.js';
import { launchBoat, stepBoat, boardSeat, startMotor } from '../src/sim/boats.js';
import { bodyFloorAt, bodySolidAt } from '../src/sim/walkBodies.js';
import { ferryAfloat, ferryFloat, deckBoxes } from '../src/world/transport/routes/ferryAfloat.js';
import { ABOARD, deckNav, freeAt, levelAt, stairOf } from '../src/world/transport/routes/ferryPlan.js';
import { makeAboard, stepAboard, personWorld, dropAboard, deckPassengers } from '../src/world/transport/routes/ferryPeople.js';
import { putFerryVoxels, dropFerryVoxels, ferryVoxelsWanted } from '../src/world/transport/routes/ferryVoxels.js';
import { keepClear, helmFor } from '../src/world/transport/routes/ferryAvoid.js';

const PLAN = ABOARD.plan;

test('its deck nav: the open decks joined by the stairs, the benches\' seats, the doors and the lines on it', () => {
  const N = deckNav();
  assert.ok(N.nodes.length > 100, `${N.nodes.length} points`);
  assert.equal(N.stairs.length, PLAN.stairs.length);
  const S = N.stairs[0];
  assert.equal(N.comp[S.foot], N.comp[S.top], 'the main deck aft and the upper deck one part');
  assert.equal(N.nodes[S.foot].deck, 'main');
  assert.equal(N.nodes[S.top].deck, 'upper');
  assert.ok(N.seats.length >= 15, `${N.seats.length} seats`);
  assert.equal(N.doors.length, PLAN.doors.length);
  assert.equal(N.lines.length, PLAN.lines.length);
  // every plain point clear of what stands on its deck, by a body's margin
  for (const o of N.nodes) if (!o.special) assert.ok(freeAt(N, o.deck, o.x, o.z), `point ${o.i} free`);
  // (inside the saloon: nobody)
  assert.equal(freeAt(N, 'main', 0, 0), false);
  // its riders out on deck: the rules' share, at least and at most
  const Q = ABOARD.people.passengers;
  assert.equal(deckPassengers(0), Q.least);
  assert.equal(deckPassengers(10000), Q.most);
});

test('walkers stay on its decks as it rolls and pitches: on the floor under them, never in a wall or off the edge; up and down the stairs; seated on the benches', () => {
  const F = ferryAfloat();
  const deck = { boxes: deckBoxes(F).boxes, origin: [0, 0, 0], R: rot(0, 0, 0), yaw: 0, moving: true };
  const w = { enemies: [], walkBodies: [deck] };
  const sim = { world: w };
  const pose = { p: [400, -1.8, 300], R: rot(0.4, 0, 0), yaw: 0.4, roll: 0, pitch: 0 };
  const f = { body: { pose } };
  const A = makeAboard('t', 'Test ferry');
  const v = { riders: new Array(80).fill(0) };
  const N = A.nav;
  const S = stairOf(PLAN.stairs[0]);
  // (on the stairs, or stepping onto them from their foot)
  const onStair = (P) => P.x >= S.x[0] && P.x <= S.landing.at[0] + 0.01 && P.z >= S.z0 - ABOARD.nav.margin - 0.15 && P.z <= S.landing.box[3];
  const seen = { sit: 0, stand: 0, walk: 0, upper: new Set(), main: new Set(), stairs: 0, checks: 0 };
  const dt = 0.1;
  for (let k = 0; k < 12000; k++) {
    const t = k * dt;
    // (rolling ±14°, pitching ±5°, heaving, turning slowly, going ahead)
    pose.roll = 0.25 * Math.sin(t * 0.7);
    pose.pitch = 0.09 * Math.sin(t * 0.43 + 1);
    pose.yaw = 0.4 + 0.002 * t;
    pose.R = rot(pose.yaw, pose.roll, pose.pitch);
    pose.p = [400 + Math.cos(pose.yaw) * t * 2, -1.8 + 0.5 * Math.sin(t * 0.9), 300 - Math.sin(pose.yaw) * t * 2];
    deck.origin = pose.p;
    deck.R = pose.R;
    deck.yaw = pose.yaw;
    // (at a berth now and then: its people come and go)
    const docked = Math.floor(t / 300) % 2 === 1;
    v.riders.length = docked ? 40 + Math.floor(t / 100) * 3 : v.riders.length;
    const eye = [pose.p[0] + 20, pose.p[1] + 5, pose.p[2] + 10];
    stepAboard(sim, A, f, v, { docked, dt, eye });
    if (k % 3) continue;
    for (const P of A.people) {
      const W = personWorld(A, f, P);
      const stair = onStair(P);
      // (seated, or sitting down: his legs by the bench's front)
      const sat = P.anim === 'sitChair' || N.seats.some((s) => s.deck === P.deck && Math.hypot(s.x - P.x, s.z - P.z) < ABOARD.nav.margin + 0.1);
      if (stair) seen.stairs++;
      seen[P.deck].add(P.id);
      if (!P.path) seen[P.act === 'sit' ? 'sit' : P.act === 'stand' ? 'stand' : 'walk']++;
      // (in its frame: on the deck nav, a stair, or at a seat)
      if (!stair && !sat) assert.ok(freeAt(N, P.deck, P.x, P.z) || N.seats.some((s) => Math.hypot(s.x - P.x, s.z - P.z) < 0.5), `${P.name} on the ${P.deck} deck at ${P.x.toFixed(2)}, ${P.z.toFixed(2)}`);
      // (in the world: the floor under his feet where he is, nothing solid in him)
      const floor = bodyFloorAt(w, W.p[0], W.p[2], W.p[1] + 0.3);
      assert.ok(Math.abs(floor - W.p[1]) < (stair ? S.rise + 0.02 : 0.03), `${P.name}: his feet ${W.p[1].toFixed(3)}, the floor ${floor.toFixed(3)} (${P.deck}, ${P.x.toFixed(2)}, ${P.z.toFixed(2)}, t ${t.toFixed(1)})`);
      assert.equal(bodySolidAt(w, W.p[0], W.p[1] + 1.0, W.p[2]), false, `${P.name} in a wall at ${P.x.toFixed(2)}, ${P.z.toFixed(2)}`);
      if (!stair && !sat) assert.equal(bodySolidAt(w, W.p[0], W.p[1] + 0.3, W.p[2]), false, `${P.name}'s legs in something at ${P.x.toFixed(2)}, ${P.z.toFixed(2)}`);
      assert.ok(Math.abs(W.y - levelAt(PLAN, P.deck, P.x, P.z)) < 1e-9);
      seen.checks++;
    }
    // (the drawn ones: people of the world where they are, tilted with the deck)
    const recs = w.enemies.filter((e) => e.ferry === 't');
    assert.ok(recs.length <= ABOARD.lod.most);
    for (const P of A.people) if (P.rec) assert.ok(Math.hypot(...P.rec.p.map((c, i) => c - personWorld(A, f, P).p[i])) < 1e-9);
  }
  assert.ok(seen.checks > 10000, `${seen.checks} looks`);
  assert.ok(seen.sit > 0 && seen.stand > 0 && seen.walk > 0, `sat ${seen.sit}, stood ${seen.stand}, walked ${seen.walk}`);
  assert.ok(seen.stairs > 0, 'someone on the stairs');
  assert.ok([...seen.upper].some((id) => seen.main.has(id)), 'someone on both decks (by the stairs)');
  // its people drawn near the eye: with its frame (its roll felt), seated ones the whole of it
  const rec = w.enemies.find((e) => e.ferry === 't' && e.frame);
  assert.ok(rec, 'a figure tilted with the deck');
  // far from the eye: nobody drawn
  stepAboard(sim, A, f, v, { docked: false, dt: 1, eye: [pose.p[0] + 5000, 0, pose.p[2]] });
  assert.equal(w.enemies.filter((e) => e.ferry === 't').length, 0, 'none drawn far off');
  dropAboard(w, A);
});

/** A ferry afloat in a small world of sea, its voxels put on: { sim, w, f, F }. */
function ferryAtSea() {
  const sim = createSimulation({ world: { size: [48, 14, 14], h: 0.25 }, weather: { windSpeed: 1 } });
  const w = sim.world;
  // (deep enough that its keel is clear of the bottom)
  w.sea = { level: 3.5, box: [0, 0, 48, 14] };
  const F = ferryAfloat();
  const f = ferryFloat(F, { id: 'f', name: 'Test ferry' }, 22, 7, 0, 3.5);
  (w.floats ??= []).push(f);
  initFloat(sim, f);
  return { sim, w, f, F };
}

test('its voxels near the eye: its hull, decks, saloons and benches its float\'s own, hidden; off past the far ring, what burnt away kept', () => {
  const { w, f, F } = ferryAtSea();
  assert.equal(ferryVoxelsWanted(w, f, [f.body.X + ABOARD.voxels.near + 10, 0, f.body.Z]), false, 'far off: none');
  assert.equal(ferryVoxelsWanted(w, f, [f.body.X + 20, 0, f.body.Z]), true, 'near: wanted');
  const n = putFerryVoxels(w, f, F, ABOARD.voxels.owner);
  assert.ok(n > 2000, `${n} voxels`);
  assert.ok(f.mb && f.voxels.length > 500, `its hull ${f.voxels.length}`);
  const mats = new Set(f.own.map((i) => w.mat[i]));
  for (const m of [ABOARD.voxels.hull, ABOARD.voxels.deck, ABOARD.voxels.glass]) assert.ok(mats.has(MAT[m]), `of ${m}`);
  assert.ok(f.own.every((i) => w.owner[i] === ABOARD.voxels.owner), 'its owner number');
  // (with the hysteresis: kept a little past the near ring)
  assert.equal(ferryVoxelsWanted(w, f, [f.body.X + ABOARD.voxels.near + 10, 0, f.body.Z]), true);
  // some of it gone; out of the grid, back: gone again
  const gone = f.own.slice(0, 40);
  for (const i of gone) w.clearVoxel(i);
  const lost = dropFerryVoxels(w, f);
  assert.equal(f.mb, null);
  assert.ok(lost.size >= 40, `${lost.size} lost`);
  let left = 0;
  for (let i = 0; i < w.N; i++) if (w.mat[i] && w.owner[i] === ABOARD.voxels.owner) left++;
  assert.equal(left, 0, 'none left in the grid');
  const n2 = putFerryVoxels(w, f, F, ABOARD.voxels.owner, lost);
  let alive = 0;
  for (let k = 0; k < f.mb.n; k++) if (f.mb.s.mat[k]) alive++;
  assert.ok(n2 - alive >= 30, `lost again: ${n2 - alive}`);
});

test('a fire on its deck spreads on its voxels, and goes with it', () => {
  const { sim, w, f, F } = ferryAtSea();
  putFerryVoxels(w, f, F, ABOARD.voxels.owner);
  sim.step(0.1);
  // (lit on the open upper deck aft, its wooden deck by a bench)
  const P = f.body.pose;
  const q = [-11.9, PLAN.decks.upper.y + 0.1, 1.9];
  const at = [P.p[0] + P.R[0] * q[0] + P.R[1] * q[1] + P.R[2] * q[2], P.p[1] + P.R[3] * q[0] + P.R[4] * q[1] + P.R[5] * q[2], P.p[2] + P.R[6] * q[0] + P.R[7] * q[1] + P.R[8] * q[2]];
  const lit = sim.ignite(at, 1.0);
  assert.ok(lit > 0, `lit ${lit}`);
  const touched = () => {
    let n = 0;
    for (let k = 0; k < f.mb.n; k++) if (!f.mb.s.mat[k] || f.mb.s.char?.[k] > 0.05) n++;
    for (const i of f.mb.cells) if (w.flags[i] & F_BURNING) n++;
    return n;
  };
  const burning = () => [...f.mb.cells].filter((i) => w.flags[i] & F_BURNING).length;
  const b0 = burning();
  for (let k = 0; k < 900; k++) {
    // (a while after: it gets under way, its voxels restamped as it goes)
    if (k === 300) f.body.vx = 0.4;
    sim.step(0.1);
  }
  assert.ok(f.mb.stamps > 0, 'restamped where it went');
  const b1 = burning();
  const t1 = touched();
  assert.ok(t1 > lit * 1.25, `it spread: burning ${b0} → ${b1}, burnt or burning ${t1} (lit ${lit})`);
  // (its fire is in its own voxels: what burns there is the ferry's)
  for (const i of f.mb.cells) if (w.flags[i] & F_BURNING) assert.equal(w.owner[i], ABOARD.voxels.owner);
  assert.ok(!f.body.sunk, 'still afloat');
});

/** Two ferries under way (each its master steering for its mark, the look-out on or off): the nearest they came (m). */
function twoFerries(a0, a1, b0, b1, look = true) {
  const F = ferryAfloat();
  const A = F.afloat;
  const boats = [[a0, a1], [b0, b1]].map(([from, to], k) => {
    const yaw = Math.atan2(-(to[1] - from[1]), to[0] - from[0]);
    const f = ferryFloat(F, { id: `f${k}`, name: `F${k}` }, from[0], from[1], yaw, 0);
    launchBoat(f, { x: from[0], z: from[1], level: 0, yaw });
    boardSeat(f, { name: 'master', mass: 80 }, 0);
    startMotor(f);
    f.body.vx = Math.cos(yaw) * F.cruise;
    f.body.vz = -Math.sin(yaw) * F.cruise;
    return { id: `f${k}`, f, to, state: null };
  });
  let near = Infinity;
  const dt = 0.1;
  for (let k = 0; k < 5000; k++) {
    for (const B of boats) {
      const b = B.f.body;
      const c = Math.cos(b.yaw), s = Math.sin(b.yaw);
      const dx = B.to[0] - b.X, dz = B.to[1] - b.Z;
      let a = Math.atan2(dx * s + dz * c, dx * c - dz * s);
      let vt = F.cruise;
      if (look) {
        const others = boats.filter((o) => o !== B).map((o) => ({ id: o.id, x: o.f.body.X, z: o.f.body.Z, vx: o.f.body.vx, vz: o.f.body.vz, yaw: o.f.body.yaw }));
        const kc = keepClear({ id: B.id, x: b.X, z: b.Z, vx: b.vx, vz: b.vz, yaw: b.yaw }, others, ABOARD.avoid, B.state);
        B.state = kc.with ? kc : null;
        a += kc.turn;
        vt *= kc.slow;
      }
      helmFor(B.f, a, vt, A, false);
      stepBoat(B.f, dt, { t: k * dt, level: 0 });
    }
    const [p, q] = boats.map((B) => B.f.body);
    near = Math.min(near, Math.hypot(p.X - q.X, p.Z - q.Z));
  }
  return near;
}

test('two ferries on a collision course pass clear: crossing, the one with the other on her starboard side gives way; head on, both turn to starboard', () => {
  const F = ferryAfloat();
  // crossing at right angles, both at the crossing at once
  const blind = twoFerries([-700, 0], [1500, 0], [0, 700], [0, -1500], false);
  assert.ok(blind < F.length / 2, `without a look-out they meet (${blind.toFixed(1)} m)`);
  const crossing = twoFerries([-700, 0], [1500, 0], [0, 700], [0, -1500]);
  assert.ok(crossing > F.length * 1.25, `crossing: the nearest ${crossing.toFixed(1)} m`);
  // head on, a few metres off each other's line
  const headOn = twoFerries([-800, 0], [1500, 0], [800, 4], [-1500, 4]);
  assert.ok(headOn > F.length, `head on: the nearest ${headOn.toFixed(1)} m`);
});
