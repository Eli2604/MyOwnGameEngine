import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CLOSE, COUNTER_OF, balanceAgainst, comOf, closeOdds, counterOdds, resolveClose, applyClose, pickClose, startClose, counterFor, meleeCountered, heldWeapon, holstered, strengthOf, playerClose, playerCounter, stepPin, isDown } from '../src/ai/closeCombat.js';
import { MELEE } from '../src/ai/melee.js';
import { DISCIPLINES, knows } from '../src/ai/skills.js';
import { manage } from '../src/ai/soldier.js';
import { createSimulation } from '../src/sim/createSimulation.js';
import { landClose, dropLoose, stepLoose, kickLoose, nearestLoose, takeLoose, looseOf } from '../src/sim/closeCombat.js';
import { clipPose, ONCE } from '../src/operator/rig.js';
import { SCENARIOS } from '../src/scenarios.js';

/** Two men d m apart along z facing each other (a at the origin facing +z). */
function pair(d = 0.9, a = {}, b = {}) {
  return [
    { p: [0, 0, 0], yaw: 0, health: 100, anim: 'guard', ...a },
    { p: [0, 0, d], yaw: Math.PI, health: 100, anim: 'guard', ...b },
  ];
}
const always = () => 0; // (every roll goes the attacker's way)
const never = () => 0.999;

test('balance: the centre of mass over the stance; on one leg, leaning or rocked, a man goes easier', () => {
  const [a, b] = pair();
  const back = [0, 1]; // (b driven back: +z)
  const square = balanceAgainst(b, back, 0);
  assert.ok(Math.abs(square - 0.5) < 0.05, `square on his feet: ${square}`);
  // mid-kick: on one leg, his base narrow
  const kicking = { ...b, anim: 'frontKick', animUntil: 1 };
  assert.equal(comOf(kicking, 0).stance, 'oneLeg');
  // leaning back over his heels (a push that rocked him): driven back he goes
  const rocked = { ...b, ccLean: [0, 0.3], ccLeanT: 0 };
  assert.ok(balanceAgainst(rocked, back, 0) < 0.1, 'rocked back: no balance that way');
  assert.ok(balanceAgainst(rocked, [0, -1], 0) > 0.9, 'and plenty the other');
  // the push fades
  assert.ok(balanceAgainst(rocked, back, 3) > 0.45);
  // a tackle against a man mid-kick works better than against one square in his guard
  assert.ok(closeOdds(a, kicking, 'tackle') > closeOdds(a, b, 'tackle'));
  // hurt legs: a narrower base
  assert.ok(comOf({ ...b, limbs: { legL: 0.2, legR: 1, armL: 1, armR: 1 } }, 0).base < comOf(b, 0).base);
  void a;
});

test('who wins: skill (the tree, experience), strength (weight, an arm hurt) decide the odds', () => {
  const vet = { p: [0, 0, 0], yaw: 0, skill: 'elite', skills: ['clinch', 'takedowns', 'disarms', 'counters'] };
  const raw = { p: [0, 0, 0.9], yaw: Math.PI, skill: 'recruit', skills: ['strikes'] };
  assert.ok(closeOdds(vet, raw, 'doubleLeg') > closeOdds({ ...raw, p: [0, 0, 0], yaw: 0 }, { ...vet, p: [0, 0, 0.9], yaw: Math.PI }, 'doubleLeg'), 'the elite grappler takes the recruit down more easily than the other way round');
  // a heavier man is harder to take down
  const [a, b] = pair(0.8);
  assert.ok(closeOdds(a, { ...b, bodyKg: 110 }, 'doubleLeg') < closeOdds(a, b, 'doubleLeg'));
  assert.ok(strengthOf({ bodyKg: 110 }) > strengthOf({ bodyKg: 80 }));
  // his knife arm hurt: his grip goes, the wrist lock comes easier
  const knife = { ...b, weapon: 'knife' };
  assert.ok(closeOdds(a, { ...knife, limbs: { armR: 0.3, armL: 1, legL: 1, legR: 1 } }, 'wristLock') > closeOdds(a, knife, 'wristLock'));
  // a counter: the better man's beats it more often
  assert.ok(counterOdds(vet, raw, 'tackle') > counterOdds(raw, vet, 'tackle'));
});

test('disarms: a wrist lock puts his knife in your hand; a forearm strike drops it; a kick sends it flying; his holster stripped', () => {
  let [a, b] = pair(0.8, { weapon: 'fists' }, { weapon: 'knife' });
  assert.equal(heldWeapon(b), 'knife');
  let r = resolveClose(a, b, 'wristLock', 0.8, { rand: always });
  assert.ok(r.hit && r.disarm === 'knife' && r.to === 'hand', JSON.stringify(r));
  const out = applyClose(a, b, r, 0);
  assert.equal(out.taken, 'knife');
  assert.equal(a.weapon, 'knife');
  assert.equal(b.weapon, 'fists');
  assert.ok(b.noKnife);
  assert.equal(heldWeapon(b), null);
  // a pistol struck out of his hand: to the floor, with its rounds
  [a, b] = pair(1.0, {}, { weapon: 'secondary', secArms: 'pistol', secMag: 9, secMags: 1 });
  r = resolveClose(a, b, 'forearmStrike', 1.0, { rand: always });
  assert.equal(r.to, 'floor');
  const o2 = applyClose(a, b, r, 0);
  assert.deepEqual(o2.drop, { kind: 'pistol', rounds: 9 });
  assert.ok(b.pistolGone && b.secMag === 0);
  // nothing in his hand: no disarm
  r = resolveClose(a, b, 'kickDisarm', 1.2, { rand: always });
  assert.ok(!r.hit && /nothing/.test(r.why));
  // a pistol in his holster
  [a, b] = pair(0.7, {}, { weapon: 'rifle', secArms: 'pistol', secMag: 15, secMags: 2 });
  assert.ok(holstered(b));
  r = resolveClose(a, b, 'holsterStrip', 0.7, { rand: always });
  applyClose(a, b, r, 0);
  assert.equal(a.weapon, 'secondary');
  assert.equal(a.secArms, 'pistol');
  assert.equal(a.secMag, 15);
  // a strong grip and bad luck: he keeps it (and the forearm still takes the blow)
  [a, b] = pair(1.0, {}, { weapon: 'knife' });
  r = resolveClose(a, b, 'forearmStrike', 1.0, { rand: never });
  assert.ok(!r.disarm && r.hit && /kept hold/.test(r.why));
});

test('kicks: a push kick drives him back (down if he was already off balance); a stomp only on a man down', () => {
  let [a, b] = pair(1.0);
  let r = resolveClose(a, b, 'pushKick', 1.0, { rand: always });
  assert.ok(r.hit && r.push > 0.6 && !r.down);
  applyClose(a, b, r, 0);
  assert.ok(b.p[2] > 1.6, `pushed back: ${b.p[2]}`);
  [a, b] = pair(1.0, {}, { ccLean: [0, 0.2], ccLeanT: 0 });
  r = resolveClose(a, b, 'pushKick', 1.0, { rand: always, now: 0 });
  assert.ok(r.down, 'leaning back already: he goes down');
  [a, b] = pair(0.8);
  assert.ok(!resolveClose(a, b, 'stomp', 0.8, { rand: always }).hit, 'not on a man on his feet');
  b.knockedUntil = 5;
  r = resolveClose(a, b, 'stomp', 0.8, { rand: always, now: 0 });
  assert.ok(r.hit && r.dmg > 10 && r.part);
});

test('takedowns, the ground and the counters: a tackle, a pin and the turn-over; the sprawl, the hip block, the kick caught', () => {
  let [a, b] = pair(1.8);
  let r = resolveClose(a, b, 'tackle', 1.8, { rand: always });
  assert.ok(r.down && r.react === 'tackle_d' && r.drive[1] > 0.9, 'driven back down');
  applyClose(a, b, r, 0);
  assert.ok(isDown(b, 0.5));
  // down: pinned, then turned over onto his front
  a.p = [0, 0, b.p[2] - 0.7]; // (over him)
  r = resolveClose(a, b, 'pin', 0.8, { rand: always, now: 0.5 });
  applyClose(a, b, r, 0.5);
  assert.equal(b.pinnedBy, a);
  assert.equal(a.pinning, b);
  r = resolveClose(a, b, 'turnOver', 0.8, { rand: always, now: 1 });
  applyClose(a, b, r, 1);
  assert.ok(b.faceDown);
  stepPin(b, 3);
  assert.equal(b.anim, 'pinnedFront');
  // a counter up in time turns the move on him
  [a, b] = pair(1.8);
  startClose(b, 'sprawl', 0);
  r = resolveClose(a, b, 'tackle', 1.8, { rand: always, now: 0.2 });
  assert.equal(r.countered, 'sprawl');
  applyClose(a, b, r, 0.2);
  assert.ok(isDown(a, 0.5) && !isDown(b, 0.5), 'the tackler flattened, the sprawler on his feet');
  // the hip block against ai/melee.js's throw, the kick caught
  [a, b] = pair(0.6);
  startClose(b, 'hipBlock', 0);
  assert.equal(meleeCountered(a, b, 'hipThrow', { now: 0.2, rand: always })?.countered, 'hipBlock');
  assert.equal(meleeCountered(a, b, 'frontKick', { now: 0.2, rand: always }), null, 'the hip block does not answer a kick');
  assert.equal(COUNTER_OF.roundKick, 'catchKick');
  // who puts the counter up: it answers what is coming, in time, if he has learnt it
  [a, b] = pair(1.8, {}, { skills: ['clinch', 'counters'] });
  startClose(a, 'tackle', 0, b);
  assert.equal(counterFor(b, a, 0.3, always), 'sprawl');
  assert.equal(counterFor(b, a, 0.0, always), null, 'too early');
  assert.equal(counterFor({ ...b, skills: ['clinch'] }, a, 0.3, always), null, 'not learnt');
});

test('the AI picks by the situation: his knife taken, a man down stamped on or pinned, one charging kept off, a run-in tackled', () => {
  const [a, b] = pair(0.8, { weapon: 'fists' }, { weapon: 'knife' });
  const d = ['wristLock', 'forearmStrike', 'kickDisarm'];
  let k = pickClose(a, b, 0.8, { rand: () => 0.1 });
  assert.ok(d.includes(k), k);
  b.knockedUntil = 9;
  b.weapon = 'fists';
  k = pickClose(a, b, 0.8, { now: 1, rand: () => 0.1 });
  assert.ok(k === 'stomp' || k === 'pin', k);
  const runner = { p: [0, 0, 1.2], yaw: Math.PI, moving: true, speed: 4, health: 100 };
  assert.equal(pickClose(a, runner, 1.2, { rand: () => 0.1 }), 'pushKick');
  const far = { p: [0, 0, 2], yaw: Math.PI, health: 100 };
  assert.equal(pickClose({ ...a, skills: ['clinch', 'takedowns'] }, far, 2, { rand: () => 0.1 }), 'tackle');
  // what he has not learnt he does not pick
  assert.equal(pickClose({ ...a, skills: ['strikes'] }, far, 2, { rand: () => 0.1 }), null);
});

test('the skill tree has the moves; the rig has a clip for each; the player\'s keys', () => {
  const nodes = { ...DISCIPLINES.grappling.nodes, ...DISCIPLINES.kungfu.nodes };
  for (const n of ['takedowns', 'groundControl', 'disarms', 'counters', 'kickTech']) assert.ok(nodes[n], n);
  for (const k of Object.keys(CLOSE)) {
    if (k === 'escape') continue;
    assert.ok(!knows({ skills: ['strikes'] }, k), `${k} needs its node`);
  }
  for (const k of Object.keys(CLOSE)) {
    const p = clipPose(k, 0.5);
    assert.ok(p && Number.isFinite(p.hipsPos[1]), `clip ${k}`);
    if (CLOSE[k].pair) assert.ok(clipPose(k + '_d', 0.5), `clip ${k}_d`);
  }
  for (const k of ['pinned', 'pinnedFront', 'pinHold', 'disarmed', 'pushed']) assert.ok(clipPose(k, 0.3), k);
  assert.ok(ONCE.wristLock && !ONCE.pinHold);
  const [, b] = pair(0.8, {}, { weapon: 'knife' });
  assert.equal(playerClose('disarm', 0.8, b), 'wristLock');
  assert.equal(playerClose('disarm', 1.3, b), 'kickDisarm');
  assert.equal(playerClose('takedown', 1.6, b), 'tackle');
  assert.equal(playerClose('kick', 0.8, b), null, 'on his feet: ai/melee.js kicks');
  assert.equal(playerClose('kick', 0.8, { ...b, knockedUntil: 5 }, 1), 'stomp');
  assert.equal(playerClose('pushKick', 2, null, 0, { loose: true }), 'kickAway');
  const att = { ccAt: 0.3, ccKind: 'tackle' };
  assert.equal(playerCounter('B', att, 0.1), 'sprawl');
  assert.equal(playerCounter('G', att, 0.1), null);
  assert.equal(playerCounter('V', { meleeAt: 0.2, meleeKind: 'roundKick' }, 0), 'catchKick');
  void MELEE;
});

test('in the world: the man taken down goes as a body, hurt as the anatomy has it; a weapon struck out falls, slides and is kicked away', () => {
  const sim = createSimulation({ world: { size: [16, 6, 12], h: 0.2, ground: 'soil' }, weather: { windSpeed: 0 }, objects: [{ type: 'enemy', params: { count: 2, patrol: 'wander' }, x: 8, z: 6 }], noFire: true });
  sim.step(sim.dt);
  const w = sim.world;
  const [a, b] = w.enemies;
  const y = sim.ai.floorAt(8, 6, 3) ?? 0;
  Object.assign(a, { p: [8, y, 5], yaw: 0, stunnedUntil: 99 });
  Object.assign(b, { p: [8, y, 6.8], yaw: Math.PI, weapon: 'knife', stunnedUntil: 99 });
  // the tackle: flung (sim/flung.js), driven back
  let r = resolveClose(a, b, 'tackle', 1.8, { rand: always, now: w.time });
  landClose(sim, a, b, r);
  assert.ok(b.thrown, 'flung as a body');
  assert.ok(b.thrown.v[2] > 1.5, `driven back along +z: ${b.thrown.v}`);
  const z0 = b.p[2];
  for (let i = 0; i < 20; i++) sim.step(sim.dt);
  assert.ok(b.p[2] > z0 + 0.5, `he went back: ${z0} → ${b.p[2]}`);
  assert.ok(w.events.some((e) => e.type === 'close' && e.kind === 'tackle'));
  // the knife struck out of his hand: onto the floor (a loose weapon), still there
  for (let i = 0; i < 40 && (b.thrown || isDown(b, w.time)); i++) sim.step(sim.dt);
  Object.assign(b, { p: [8, y, 6], yaw: Math.PI, weapon: 'knife', noKnife: false, knockedUntil: null, thrown: null });
  a.p = [8, y, 5];
  r = resolveClose(a, b, 'forearmStrike', 1.0, { rand: always, now: w.time });
  const out = landClose(sim, a, b, r);
  assert.ok(out.item, 'dropped');
  for (let i = 0; i < 30; i++) stepLoose(w, 0.05);
  assert.ok(out.item.rest, 'come to rest on the floor');
  assert.ok(Math.abs(out.item.p[1] - (y + 0.015)) < 0.25, `on the floor: ${out.item.p[1]} (floor ${y})`);
  // kicked away across it: it slides a couple of metres, slowing on its friction
  const p0 = out.item.p.slice();
  kickLoose(w, out.item, [1, 0], 5);
  for (let i = 0; i < 60; i++) stepLoose(w, 0.05);
  const moved = Math.hypot(out.item.p[0] - p0[0], out.item.p[2] - p0[2]);
  assert.ok(moved > 1 && moved < 5, `slid ${moved.toFixed(2)} m`);
  assert.ok(out.item.rest);
  // picked up
  const it = nearestLoose(w, out.item.p, 0.5);
  assert.deepEqual(takeLoose(w, it), { kind: 'knife', rounds: 0 });
  assert.equal(looseOf(w).items.length, 0);
  void dropLoose;
});

test('a soldier with empty hands goes for the knife in the hand of the man on him (ai/soldier.js handFight)', () => {
  const calls = [];
  const sq = { time: 0, face() {}, busy: (m) => (m.animUntil ?? -1) > sq.time, setAnim: (m, a, d) => Object.assign(m, { anim: a, animUntil: sq.time + (d ?? 1) }), say() {}, host: { close: (m, h, res) => calls.push(res) } };
  const m = { p: [0, 0, 0], yaw: 0, weapon: 'fists', health: 100, skills: ['strikes', 'block', 'clinch', 'disarms'], kitted: true, skill: 'veteran', mag: 0, mags: 0, noKnife: true, dry: true };
  const h = { p: [0, 0, 0.9], yaw: Math.PI, weapon: 'knife', health: 100 };
  for (let i = 0; i < 80 && !calls.some((r) => r.disarm || CLOSE[r.kind]?.kind === 'disarm'); i++) {
    sq.time += 0.1;
    manage(sq, m, 0.1, [h]);
  }
  assert.ok(calls.some((r) => CLOSE[r.kind]?.kind === 'disarm'), `a disarm tried: ${calls.map((r) => r.kind).join(',')}`);
});

test('the showcase: the fight yard\'s pairs disarm, kick, take down, pin and counter, and use what they take', () => {
  const S = SCENARIOS.fightYard;
  assert.ok(S && S.objects.filter((o) => o.type === 'fightPair').length === 5);
  const sim = createSimulation({ ...S, noFire: true });
  const w = sim.world;
  const kinds = new Set();
  let seen = 0;
  while (w.time < 120) {
    sim.step(sim.dt);
    const ev = w.events;
    if (ev.length < seen) seen = 0;
    for (; seen < ev.length; seen++) if (ev[seen].type === 'close' && ev[seen].hit) kinds.add(ev[seen].kind);
  }
  for (const e of w.enemies) assert.ok(e.p.every(Number.isFinite), 'no NaN');
  const has = (...k) => k.some((x) => kinds.has(x));
  assert.ok(has('wristLock', 'forearmStrike', 'kickDisarm', 'holsterStrip'), `a disarm: ${[...kinds]}`);
  assert.ok(has('stab', 'gunpoint'), 'the weapon used');
  assert.ok(has('tackle', 'doubleLeg'), 'a takedown');
  assert.ok(has('pushKick', 'stomp', 'frontKick', 'roundKick'), 'a kick');
});
