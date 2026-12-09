import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CLOSE, COUNTERS_OF, COUNTER_OF, comOf, balanceAgainst, closeOdds, resolveClose, applyClose, pickClose, startClose, counterFor, meleeCountered, playerCounter, stepSlide } from '../src/ai/closeCombat.js';
import { MARTIAL, ARTS, inAir, midMove, artNodes, idleStance, pickMartial, playerMartial } from '../src/ai/martialArts.js';
import { DISCIPLINES, NODES, knows, closeTree } from '../src/ai/skills.js';
import { clipPose, ONCE } from '../src/operator/rig.js';
import { animationGroups } from '../src/editor/animations.js';
import { createSimulation } from '../src/sim/createSimulation.js';
import { landClose } from '../src/sim/closeCombat.js';
import { SCENARIOS } from '../src/scenarios.js';
import { ACTIONS } from '../src/ui/settings.js';
import { GRIP, WALL, WALL_KINDS, LEG, gripOf, footPush, planWallRun, ticTacReach, catLeapRange, planWall, startWall, stepWall, wallRoot } from '../src/ai/wallMoves.js';
import { wallGrip } from '../src/sim/wallMoves.js';
import { LIMITS } from '../src/ai/parkour.js';

/** Two men d m apart along z facing each other (a at the origin facing +z). */
function pair(d = 1.2, a = {}, b = {}) {
  return [
    { p: [0, 0, 0], yaw: 0, health: 100, anim: 'guard', ...a },
    { p: [0, 0, d], yaw: Math.PI, health: 100, anim: 'guard', ...b },
  ];
}
const always = () => 0; // (every roll goes the attacker's way)
const never = () => 0.999;
const TRICKER = ['strikes', 'block', 'kicks', 'kungfuKicks', 'tricking'];
const CAPO = ['ginga', 'esquiva', 'au', 'capoeiraKicks', 'rasteira', 'compasso'];
const KUNGFU = ['strikes', 'block', 'kicks', 'horseStance', 'palmStrikes', 'kungfuBlocks', 'kungfuKicks', 'kungfuSweeps'];

/* ---------------- item 34: the martial arts ---------------- */

test('the skill tree has the arts: tricking and the kung fu nodes, capoeira its own discipline; every move its node, its clip, its label', () => {
  assert.ok(DISCIPLINES.capoeira, 'capoeira');
  for (const n of ['ginga', 'esquiva', 'au', 'capoeiraKicks', 'rasteira', 'compasso']) assert.equal(NODES[n]?.d, 'capoeira', n);
  for (const n of ['horseStance', 'palmStrikes', 'kungfuBlocks', 'kungfuKicks', 'kungfuSweeps', 'tricking']) assert.equal(NODES[n]?.d, 'kungfu', n);
  assert.deepEqual(closeTree(CAPO).sort(), CAPO.slice().sort(), 'the capoeira tree closes on itself');
  assert.deepEqual(closeTree(['tricking']), [], 'tricking needs the kicks before it');
  for (const [k, M] of Object.entries(MARTIAL)) {
    assert.equal(CLOSE[k], M, `${k} is a move of the one close-combat table`);
    assert.ok(ARTS[M.art], `${k}: its art`);
    assert.ok(NODES[M.node]?.acts.includes(k), `${k} in its node ${M.node}`);
    assert.ok(!knows({ skills: ['strikes'] }, k), `${k} needs its node`);
    assert.ok(knows({}, k), `${k}: a man with no tree can, as before`);
    for (const u of [0, 0.3, 0.5, 0.8, 1]) {
      const p = clipPose(k, u);
      assert.ok(p && Object.values(p).flat().every(Number.isFinite), `clip ${k} at ${u}`);
    }
    if (M.kind !== 'stance') assert.ok(ONCE[k], `${k} plays once`);
    else assert.ok(!ONCE[k], `${k} loops`);
  }
  // the Animations panel: their own group
  const G = animationGroups({});
  const arts = G.find((g) => g.group === 'Martial arts');
  assert.ok(arts, 'the Martial arts group');
  for (const k of Object.keys(MARTIAL)) assert.ok(arts.clips.some((c) => c.id === k), `${k} in the panel`);
  assert.ok(!G.find((g) => g.group === 'Close combat').clips.some((c) => MARTIAL[c.id]), 'none of them among the ES clips');
});

test('a spinning kick in the air: the hardest blow, on nothing while he is up; the meia lua on its hands is a tripod; the horse stance the widest base', () => {
  const [a, b] = pair(1.2, { skills: TRICKER, skill: 'elite' });
  assert.ok(CLOSE.kick540.dmg > CLOSE.tornadoKick.dmg && CLOSE.tornadoKick.dmg > 14, 'harder than a roundhouse (14)');
  startClose(a, 'kick540', 0, b);
  assert.equal(a.ccAt, CLOSE.kick540.hit);
  assert.equal(inAir(a, 0.1), false, 'not yet off the floor');
  assert.equal(inAir(a, 0.5), true);
  assert.equal(comOf(a, 0.5).stance, 'air');
  assert.ok(comOf(a, 0.5).base < 0.05, 'no base in the air');
  assert.ok(midMove(a, 0.5));
  // on its hands: wide; the horse stance: wider than the guard; the ginga: moving, narrower
  const low = { ...b, anim: 'meiaLua', animT: 0, animUntil: 1 };
  assert.equal(comOf(low, 0.5).stance, 'low');
  assert.ok(comOf(low, 0.5).base > comOf(b, 0.5).base, 'a tripod');
  const horse = { ...b, anim: 'horseStance' };
  assert.equal(comOf(horse, 0).stance, 'horse');
  assert.ok(comOf(horse, 0).base > comOf(low, 0.5).base);
  assert.equal(comOf({ ...b, anim: 'ginga' }, 0).stance, 'ginga');
  // it lands: head, hard, a clean one drops him
  const res = resolveClose(a, b, 'kick540', 1.2, { now: 0.6, rand: always });
  assert.ok(res.hit && res.down && res.part === 'head' && res.v > 7, JSON.stringify(res));
  assert.equal(res.react, 'knockDown');
  applyClose(a, b, res, 0.6);
  assert.ok(b.health <= 100 - CLOSE.kick540.dmg && b.knockedUntil > 0.6);
  // blocked: most of it taken on the forearms, no fall
  const [a2, b2] = pair(1.2, { skills: TRICKER }, { guardKind: 'block', guardUntil: 2 });
  const bl = resolveClose(a2, b2, 'kick540', 1.2, { now: 0.6, rand: always });
  assert.ok(bl.hit && bl.blocked && !bl.down && bl.dmg < CLOSE.kick540.dmg * 0.5);
  // out of reach: nothing
  assert.equal(resolveClose(a2, b2, 'kick540', 2.4, { now: 0.6 }).hit, false);
});

test('a miss leaves him open, and out of the air short of skill on the floor; a man hit in the middle of it goes down; a sweep takes the leg he stands on', () => {
  const [a, b] = pair(1.2, { skills: TRICKER, skill: 'recruit' });
  startClose(a, 'tornadoKick', 0, b);
  // (the odds roll fails, the fall's roll goes against him)
  const rolls = [0.999, 0];
  const miss = resolveClose(a, b, 'tornadoKick', 1.2, { now: CLOSE.tornadoKick.hit, rand: () => rolls.shift() ?? 0.5 });
  assert.ok(!miss.hit && miss.whiff && miss.whiff.stun === CLOSE.tornadoKick.open && miss.whiff.down, JSON.stringify(miss));
  applyClose(a, b, miss, 0.52);
  assert.ok(a.knockedUntil > 0.52 && a.meleeStunUntil >= 0.52 + CLOSE.tornadoKick.open, 'the kicker is down, open');
  // a standing kick missed: open, no fall
  const [c, d] = pair(1.2, { skills: CAPO });
  const m2 = resolveClose(c, d, 'martelo', 1.2, { now: 0, rand: never });
  assert.ok(!m2.hit && m2.whiff && !m2.whiff.down);
  // the sweep: all but sure on a man in the air or mid-kick, hard on one square in a horse stance
  const [s, k] = pair(1.2, { skills: CAPO }, { skills: TRICKER });
  startClose(k, 'kick540', 0, s);
  const sw = resolveClose(s, k, 'rasteira', 1.2, { now: 0.5, rand: () => 0.9 });
  assert.ok(sw.hit && sw.down && sw.odds >= 0.95, `mid-air: ${sw.odds}`);
  const [s2, h] = pair(1.2, { skills: CAPO }, { anim: 'horseStance' });
  const sq = resolveClose(s2, h, 'rasteira', 1.2, { now: 0, rand: () => 0.9 });
  const [s3, g] = pair(1.2, { skills: CAPO });
  const sg = resolveClose(s3, g, 'rasteira', 1.2, { now: 0, rand: () => 0.9 });
  assert.ok(sq.odds < sg.odds && sg.odds < sw.odds, `horse ${sq.odds} < guard ${sg.odds} < in the air ${sw.odds}`);
  assert.ok(!sq.down, 'he kept his feet');
  // the odds of a blow on a man in the air are better than on one square on his feet
  const up = { ...k, anim: 'kick540', animT: 0, animUntil: 1.15 };
  assert.ok(closeOdds(s, up, 'martelo', { now: 0.5 }) >= closeOdds(s, g, 'martelo', { now: 0.5 }));
  assert.ok(balanceAgainst(up, [0, 1], 0.5) <= balanceAgainst(g, [0, 1], 0.5) + 1e-9);
});

test('the esquiva goes under a blow at the head, the tan sao turns a punch; a standing kick is caught, one in the air is not; the aú takes him off the line', () => {
  for (const k of ['kick540', 'tornadoKick', 'meiaLua', 'armada', 'martelo', 'hook', 'roundKick']) assert.ok(COUNTERS_OF[k].includes('esquiva'), k);
  assert.ok(COUNTERS_OF.jab.includes('tanSao') && COUNTERS_OF.palmStrike.includes('tanSao'));
  assert.ok(COUNTERS_OF.martelo.includes('catchKick') && COUNTERS_OF.sideKick.includes('catchKick'));
  assert.ok(!COUNTERS_OF.kick540.includes('catchKick'), 'nobody catches a 540');
  assert.equal(COUNTER_OF.roundKick, 'catchKick', 'the ES counter still first');
  // a capoeirista puts the esquiva up to a roundhouse (he has no catch); a boxer with the counters catches it
  const kick = { p: [0, 0, 0], yaw: 0, meleeAt: 0.3, meleeKind: 'roundKick' };
  const capo = { p: [0, 0, 1.2], yaw: Math.PI, skills: CAPO };
  assert.equal(counterFor(capo, kick, 0.1, always), 'esquiva');
  assert.equal(counterFor({ ...capo, skills: ['clinch', 'counters'] }, kick, 0.1, always), 'catchKick');
  startClose(capo, 'esquiva', 0.1, kick);
  const r = meleeCountered(kick, capo, 'roundKick', { now: 0.3, rand: always });
  assert.ok(r && r.countered === 'esquiva' && !r.back.down, 'under it: no harm to either, the kicker open a moment');
  // against a 540: the same
  const [t, c2] = pair(1.2, { skills: TRICKER }, { skills: CAPO });
  startClose(c2, 'esquiva', 0.3, t);
  const r2 = resolveClose(t, c2, 'kick540', 1.2, { now: 0.6, rand: always });
  assert.equal(r2.countered, 'esquiva');
  // the tan sao against a jab; the player's keys for them
  const kf = { p: [0, 0, 1], yaw: Math.PI, skills: KUNGFU };
  assert.equal(counterFor(kf, { meleeAt: 0.2, meleeKind: 'jab' }, 0.1, always), 'tanSao');
  assert.equal(playerCounter('V', { ccAt: 0.3, ccKind: 'kick540' }, 0.1), 'esquiva');
  assert.equal(playerCounter('G', { meleeAt: 0.2, meleeKind: 'jab' }, 0.1), 'tanSao');
  assert.equal(playerCounter('V', { meleeAt: 0.2, meleeKind: 'roundKick' }, 0), 'catchKick');
  // the aú: sideways off the line, a blow at him then meets nothing
  const [x, y] = pair(1.0, {}, { skills: CAPO });
  startClose(y, 'au', 0, x);
  assert.ok(y.ccSlide && y.ccAt == null);
  const x0 = y.p[0];
  for (let t2 = 0; t2 < 0.9; t2 += 0.05) stepSlide(y, 0.05, t2);
  assert.ok(Math.abs(Math.abs(y.p[0] - x0) - CLOSE.au.move) < 0.2, `moved ${y.p[0] - x0}`);
  const [x2, y2] = pair(1.0, {}, { skills: CAPO });
  startClose(y2, 'au', 0, x2);
  const ev = meleeCountered(x2, y2, 'cross', { now: 0.4, rand: always });
  assert.ok(ev && ev.evaded && !ev.hit);
});

test('the AI picks by the situation, and only what he has been taught: a soldier with no tree boxes as before', () => {
  const [a, b] = pair(1.2);
  // no tree: none of it (and no roll of the dice spent on it)
  assert.equal(artNodes(a), null);
  let n = 0;
  assert.equal(pickClose(a, b, 1.2, { rand: () => (n++, 0.99) }), null);
  const base = n;
  n = 0;
  pickClose({ ...a, skills: ['strikes'] }, b, 1.2, { rand: () => (n++, 0.99) });
  assert.ok(n <= base, 'the same rolls as before');
  assert.equal(idleStance(a), 'guard');
  assert.equal(idleStance({ skills: CAPO }), 'ginga');
  assert.equal(idleStance({ skills: KUNGFU }), 'horseStance');
  // his man mid-kick: the sweep
  const capo = { ...a, skills: CAPO };
  assert.equal(pickMartial(capo, b, 1.2, { rand: always, foeBusy: 'roundKick' }), 'rasteira');
  assert.equal(pickClose(capo, { ...b, anim: 'kick540', animT: 0, animUntil: 1 }, 1.2, { now: 0.4, rand: () => 0.3 }), 'rasteira');
  // dazed: the big spinning kick
  const tr = { ...a, skills: TRICKER, skill: 'elite' };
  const big = pickMartial(tr, b, 1.2, { rand: always, foeDazed: true });
  assert.ok(MARTIAL[big]?.air, big);
  assert.equal(pickMartial(capo, b, 1.2, { rand: always, foeDazed: true }), 'meiaLua');
  // his guard up: the palm that drives him back
  assert.equal(pickMartial({ ...a, skills: KUNGFU }, b, 0.9, { rand: always, foeGuard: true }), 'palmStrike');
  // close in: chain punches
  assert.equal(pickMartial({ ...a, skills: KUNGFU }, b, 0.6, { rand: always }), 'chainPunch');
  // good judgement: no spinning kick thrown cold at a ready man; poor: now and then
  const cold = (j) => {
    let c = 0, s = 7;
    const rand = () => ((s = (s * 16807) % 2147483647), s / 2147483647);
    for (let i = 0; i < 400; i++) if (MARTIAL[pickMartial(tr, b, 1.2, { rand, judgement: j })]?.air) c++;
    return c;
  };
  assert.ok(cold(0.2) > cold(0.95) * 2, `poor judgement throws them cold: ${cold(0.2)} against ${cold(0.95)}`);
  // nothing out of reach, nothing on a man down
  assert.equal(pickMartial(tr, b, 3, { rand: always, foeDazed: true }), null);
  assert.equal(pickMartial(tr, b, 1.2, { rand: always, foeDown: true }), null);
  // the player's: by what he has learnt and the distance
  const all = () => true;
  assert.equal(playerMartial('kick', 1.2, all, { run: true }), 'kick540');
  assert.equal(playerMartial('kick', 1.2, all), 'meiaLua');
  assert.equal(playerMartial('punch', 0.6, all), 'chainPunch');
  assert.equal(playerMartial('throw', 1.0, all), 'rasteira');
  assert.equal(playerMartial('throw', 5, all, { nobody: true }), 'au');
  assert.equal(playerMartial('kick', 1.2, (k) => k === 'sideKick'), 'sideKick');
  assert.equal(playerMartial('kick', 1.2, () => false), null);
  for (const id of ['punch', 'kick', 'throw']) assert.match(ACTIONS.find((x) => x.id === id).label, /Alt/, `${id}: its label says Alt`);
});

test('in the world: a 540 lands on the head through the anatomy and drops him as a body; a miss out of the air puts the kicker down', () => {
  const sim = createSimulation({ world: { size: [16, 6, 12], h: 0.2, ground: 'soil' }, weather: { windSpeed: 0 }, objects: [{ type: 'enemy', params: { count: 2, patrol: 'wander' }, x: 8, z: 6 }], noFire: true });
  sim.step(sim.dt);
  const w = sim.world;
  const [a, b] = w.enemies;
  const y = sim.ai.floorAt(8, 6, 3) ?? 0;
  Object.assign(a, { p: [8, y, 5], yaw: 0, stunnedUntil: 99, skills: TRICKER, skill: 'elite' });
  Object.assign(b, { p: [8, y, 6.2], yaw: Math.PI, stunnedUntil: 99 });
  startClose(a, 'kick540', w.time, b);
  const res = resolveClose(a, b, 'kick540', 1.2, { now: w.time + 0.6, rand: always });
  const h0 = b.health;
  landClose(sim, a, b, res);
  assert.ok(b.thrown, 'down as a body (sim/flung.js)');
  assert.ok(b.health < h0, `hurt: ${h0} → ${b.health}`);
  assert.ok((b.injuries ?? []).some((q) => q.part === 'head'), `the head, by the anatomy: ${JSON.stringify(b.injuries)}`);
  assert.ok(w.events.some((e) => e.type === 'close' && e.kind === 'kick540' && e.hit && e.down));
  assert.ok(w.events.some((e) => e.type === 'impact' && e.kind === 'blow'));
  // the miss: he comes down badly, flung himself
  const c = { ...a, p: [4, y, 5], thrown: null, knockedUntil: null, name: 'Red' };
  w.enemies.push(c);
  landClose(sim, c, b, { hit: false, kind: 'kick540', whiff: { stun: 0.9, down: true }, why: 'missed' });
  assert.ok(c.thrown, 'the kicker on the floor');
  assert.ok(w.events.some((e) => e.type === 'close' && e.fell));
  for (let i = 0; i < 200; i++) sim.step(sim.dt);
  for (const e of w.enemies) assert.ok(e.p.every(Number.isFinite), 'no NaN');
});

test('the showcase: the martial arts yard\'s pairs throw the tricking kicks, play capoeira and kung fu, sweep, dodge and fall', () => {
  const S = SCENARIOS.martialYard;
  assert.ok(S && S.objects.filter((o) => o.type === 'fightPair').length === 4);
  const sim = createSimulation({ ...S, noFire: true });
  const w = sim.world;
  const hit = new Set(), ctr = new Set(), anims = new Set();
  let seen = 0, bouts = 0;
  while (w.time < 100) {
    sim.step(sim.dt);
    const ev = w.events;
    if (ev.length < seen) seen = 0;
    for (; seen < ev.length; seen++) {
      const e = ev[seen];
      if (e.type === 'bout') bouts++;
      if (e.type !== 'close') continue;
      if (e.hit) hit.add(e.kind);
      if (e.countered) ctr.add(e.countered);
    }
    for (const e of w.enemies) anims.add(e.anim);
  }
  for (const e of w.enemies) assert.ok(e.p.every(Number.isFinite), 'no NaN');
  const has = (S2, ...k) => k.some((x) => S2.has(x));
  assert.ok(has(hit, 'kick540', 'tornadoKick', 'butterflyKick', 'hook360'), `a tricking kick landed: ${[...hit]}`);
  assert.ok(has(hit, 'meiaLua', 'armada', 'martelo'), 'a capoeira kick');
  assert.ok(has(hit, 'rasteira', 'dragonSweep'), 'a sweep');
  assert.ok(has(hit, 'palmStrike', 'chainPunch'), 'a kung fu hand');
  assert.ok(has(hit, 'sideKick', 'crescentKick'), 'a kung fu kick');
  assert.ok(has(ctr, 'esquiva', 'tanSao'), `a dodge or a deflection: ${[...ctr]}`);
  assert.ok(anims.has('ginga') && anims.has('horseStance'), 'the stances kept');
  assert.ok(bouts >= 4, `bouts: ${bouts}`);
});

/* ---------------- item 46: the parkour wall moves ---------------- */

const box = (x0, x1, y0, y1, z0, z1) => (x, y, z) => x >= x0 && x < x1 && y >= y0 && y < y1 && z >= z0 && z < z1;
const anyOf = (...B) => (x, y, z) => y < 0 || B.some((b) => b(x, y, z));
const RUNNER = { skill: 'veteran', health: 100 };
/** Two platforms 1.2 m high with a gap from z 4 to z 6.8, a wall along them on +x. */
const GAP = anyOf(box(-3, 3, 0, 1.2, -10, 4), box(-3, 3, 0, 1.2, 6.8, 20), box(0.9, 1.3, 0, 4.6, 0, 12));

test('the grip of a wall: its material, wet; the foot\'s push: friction turns the speed into the wall upward, no more than a leg gives', () => {
  assert.ok(gripOf('brick') > gripOf('wood') && gripOf('wood') > gripOf('steel') && gripOf('steel') > gripOf('glass'));
  assert.ok(gripOf('brick', 1) < gripOf('brick') * 0.6 && gripOf('brick', 0.5) < gripOf('brick'));
  assert.ok(gripOf('glass', 1) / gripOf('glass') < gripOf('brick', 1) / gripOf('brick'), 'a smooth wall loses more of it wet');
  assert.equal(footPush(4.5, 0.85), LEG, 'on brick: all a leg gives');
  assert.ok(footPush(4.5, gripOf('glass', 1)) < 1.5, 'on wet glass: next to nothing');
  assert.ok(footPush(6, 0.3) > footPush(3, 0.3), 'faster in: more to turn');
  // the wall run: further the faster and the rougher; more steps for more skill
  const a = planWallRun(5, 0.85, 1), slow = planWallRun(3.3, 0.85, 1), slick = planWallRun(5, gripOf('steel', 1), 1), elite = planWallRun(5, 0.85, 1.1), rec = planWallRun(5, 0.85, 0.72);
  assert.ok(a.len > 3.5 && a.len < 6 && a.steps === 4, `a veteran at 5 m/s on brick: ${a.len.toFixed(2)} m in ${a.steps} steps`);
  assert.ok(slow.len < a.len && slick.len < 1.2 && slick.len < a.len / 3, `slow ${slow.len.toFixed(2)}, on wet steel ${slick.len.toFixed(2)}`);
  assert.ok(elite.len > a.len && rec.len < a.len && rec.steps === 3);
  assert.ok(a.support > 0.3 && a.support <= 0.8 && slick.support < 0.2);
  assert.ok(ticTacReach(4.5, 0.85) > LIMITS.climb[1] + 0.3 && ticTacReach(4.5, gripOf('glass', 1)) < LIMITS.climb[1] + 0.1);
  assert.ok(catLeapRange(5, 0.6) > 3 && catLeapRange(3, 0.6) < catLeapRange(5, 0.6) && catLeapRange(5, 1.6) < catLeapRange(5, 0.6));
});

test('the plan: a wall run over a gap beside a wall, a cat leap to a ledge beyond one, a tic-tac to a ledge too high, a flip off a wall; by skill, speed, height and grip', () => {
  const p = [0.45, 1.2, 3.6];
  const P = planWall(GAP, RUNNER, p, [0, 1], 5);
  assert.equal(P.kind, 'wallRun');
  assert.equal(P.geo.side, 1);
  assert.ok(P.geo.pre + P.geo.len > 6.8 - 3.6 && P.odds > 0.9, `over the gap: ${JSON.stringify(P.geo)} ${P.odds}`);
  // wet steel: he would not make it (and knows: the odds); slower: not at all; not taught: not at all
  const wet = planWall(GAP, RUNNER, p, [0, 1], 5, { mu: () => gripOf('steel', 1) });
  assert.ok(wet.odds < 0.05 && wet.geo.reach < wet.geo.len && /steps|slick/.test(wet.why), JSON.stringify(wet));
  assert.equal(planWall(GAP, RUNNER, p, [0, 1], 2.5), null, 'at a walk: none');
  assert.equal(planWall(GAP, { ...RUNNER, skills: ['vault', 'mantle', 'climbJump'] }, p, [0, 1], 5), null, 'not taught');
  assert.equal(planWall(GAP, { ...RUNNER, wounds: { legL: 1 } }, p, [0, 1], 5), null, 'hurt in the leg');
  assert.ok(planWall(GAP, { ...RUNNER, skill: 'recruit' }, p, [0, 1], 5).odds < P.odds, 'a recruit: worse odds');
  // no gap: only when asked (the player's); the wall on the other side: mirrored
  const flat = anyOf(box(-0.6, -0.2, 0, 4, 0, 12));
  assert.equal(planWall(flat, RUNNER, [0.2, 0, 2], [0, 1], 5), null);
  const free = planWall(flat, RUNNER, [0.2, 0, 2], [0, 1], 5, {}, { free: true });
  assert.ok(free && free.kind === 'wallRun' && free.geo.side === -1 && free.geo.len > 2);
  // the cat leap
  const cat = planWall(anyOf(box(-3, 3, 0, 1.2, -10, 4), box(-3, 3, 0, 1.8, 7, 12)), RUNNER, [0, 1.2, 3.6], [0, 1], 5);
  assert.ok(cat.kind === 'catLeap' && Math.abs(cat.geo.gap - 3) < 0.15 && Math.abs(cat.geo.h - 0.6) < 0.1 && cat.odds > 0.8, JSON.stringify(cat));
  const far = planWall(anyOf(box(-3, 3, 0, 1.2, -10, 4), box(-3, 3, 0, 1.8, 8.4, 12)), RUNNER, [0, 1.2, 3.6], [0, 1], 4);
  assert.ok(far.kind === 'catLeap' && far.odds < 0.2 && /far/.test(far.why), 'too far at that speed');
  // the tic-tac: a 2.6 m ledge (over the jump climb's 2.3), a wall beside it
  const corner = (h) => anyOf(box(-3, 3, 0, h, 5, 9), box(1, 1.4, 0, 3.8, 0, 5));
  const tic = planWall(corner(2.6), RUNNER, [0.2, 0, 2.9], [0, 1], 4.5);
  assert.ok(tic.kind === 'ticTac' && tic.odds > 0.7 && tic.reach > 2.6, JSON.stringify(tic));
  assert.ok(planWall(corner(2.95), RUNNER, [0.2, 0, 2.9], [0, 1], 4.5).odds < tic.odds, 'higher: harder');
  assert.equal(planWall(corner(2.0), RUNNER, [0.2, 0, 2.9], [0, 1], 4.5), null, 'a ledge a jump climb reaches: no tic-tac (ai/parkour.js)');
  assert.equal(planWall(anyOf(box(-3, 3, 0, 2.6, 5, 9)), RUNNER, [0.2, 0, 2.9], [0, 1], 4.5), null, 'no wall beside it to push off');
  // the flip: asked for; its lift by the grip
  const W = anyOf(box(-3, 3, 0, 2.6, 5, 5.4));
  const flip = planWall(W, RUNNER, [0, 0, 3.4], [0, 1], 4.5, {}, { want: 'wallFlip' });
  assert.ok(flip.kind === 'wallFlip' && flip.odds > 0.85 && flip.lift >= WALL.wallFlip.need);
  const slick = planWall(W, RUNNER, [0, 0, 3.4], [0, 1], 4.5, { mu: () => gripOf('glass', 1) }, { want: 'wallFlip' });
  assert.ok(slick.odds < 0.05 && /purchase/.test(slick.why));
  assert.equal(planWall(anyOf(box(-3, 3, 0, 1.2, 5, 5.4)), RUNNER, [0, 0, 3.4], [0, 1], 4.5, {}, { want: 'wallFlip' }), null, 'too low a wall to run up');
});

test('the path: along the wall and over the gap, tilted in beside it; the flip lands facing back; a failed move ends where the foot slips', () => {
  const run = (P, from, rand, o) => {
    const m = { ...RUNNER, p: from.slice() };
    startWall(m, P, [0, 1], 0, rand, o);
    const pts = [];
    let st = 'go';
    for (let i = 0; i < 2000 && st === 'go'; i++) (st = stepWall(m, 1 / 60)), pts.push(m.p.slice());
    return { m, st, pts };
  };
  const p = [0.45, 1.2, 3.6];
  const P = planWall(GAP, RUNNER, p, [0, 1], 5);
  const a = run(P, p, () => 0);
  assert.equal(a.st, 'done');
  assert.ok(a.m.p[2] > 6.8 + 0.3 && Math.abs(a.m.p[1] - 1.2) < 0.05, `landed beyond the gap: ${a.m.p}`);
  const over = a.pts.filter((q) => q[2] > 4.1 && q[2] < 6.7);
  assert.ok(over.every((q) => q[1] >= 1.2 && q[0] > 0.45 && 0.9 - q[0] <= 0.4), 'over the gap: up off the floor, in by the wall');
  assert.ok(Math.max(...a.pts.map((q) => q[1])) - 1.2 > 0.3, 'it rises');
  assert.equal(a.m.wallMove, null);
  for (const u of [0, 0.25, 0.5, 0.75, 1]) assert.ok(Object.values(wallRoot('wallRun', u, P.geo)).every(Number.isFinite));
  // it fails: he ends over the gap, moving, the way off the wall known
  const b = run(P, p, () => 0.999);
  assert.equal(b.st, 'fail');
  assert.ok(b.m.p[2] > 4 && b.m.p[2] < 6.8 && b.m.wallMove.away[0] < 0 && Math.hypot(...b.m.wallMove.v) > 2, `${b.m.p} ${JSON.stringify(b.m.wallMove.v)}`);
  // the flip: up the wall, back from it, facing the way he came
  const W = anyOf(box(-3, 3, 0, 2.6, 5, 5.4));
  const F = planWall(W, RUNNER, [0, 0, 3.4], [0, 1], 4.5, {}, { want: 'wallFlip' });
  const f = run(F, [0, 0, 3.4], () => 0);
  assert.equal(f.st, 'done');
  assert.ok(Math.abs(Math.abs(f.m.yaw) - Math.PI) < 1e-6, 'facing back');
  assert.ok(f.m.p[2] < 3.4 && Math.max(...f.pts.map((q) => q[1])) > 1.0 && Math.max(...f.pts.map((q) => q[2])) < 5, 'up the wall, never into it, down behind where he started');
  assert.equal(f.m.anim, 'wallFlip');
  // the tic-tac and the cat leap end on top
  const T = planWall(anyOf(box(-3, 3, 0, 2.6, 5, 9), box(1, 1.4, 0, 3.8, 0, 5)), RUNNER, [0.2, 0, 2.9], [0, 1], 4.5);
  const t = run(T, [0.2, 0, 2.9], () => 0);
  assert.ok(t.st === 'done' && Math.abs(t.m.p[1] - T.geo.h) < 0.05 && t.m.p[2] > 5.3, `${t.m.p}`);
  assert.ok(t.pts.some((q) => q[0] > 0.45), 'across to the side wall for the push');
  // the clips: one each (the wall run mirrored), in the panel, played once
  for (const k of ['wallRun', 'wallRunR', 'wallFlip', 'ticTac', 'catLeap']) {
    for (const u of [0, 0.2, 0.5, 0.8, 1]) assert.ok(Object.values(clipPose(k, u)).flat().every(Number.isFinite), `${k} ${u}`);
    assert.ok(ONCE[k], k);
  }
  const g = animationGroups({}).find((x) => x.group === 'Wall moves');
  assert.ok(g && WALL_KINDS.every((k) => g.clips.some((c) => c.id === k)));
  for (const k of WALL_KINDS) assert.equal(NODES[k]?.d, 'parkour', `${k} in the parkour tree`);
  assert.ok(clipPose('wallRun', 0.5).hips[2] * clipPose('wallRunR', 0.5).hips[2] < 0, 'tilted the other way');
});

test('in the world: the course\'s runners do their moves, the one on the wet steel wall falls as a body and gets up, each walks back to his mark', () => {
  const S = SCENARIOS.wallCourse;
  assert.equal(S.objects.filter((o) => o.type === 'wallRunner').length, 5);
  const sim = createSimulation({ ...S, noFire: true });
  const w = sim.world;
  // the grip of its walls by their material; wet by the rain
  assert.ok(Math.abs(wallGrip(sim, 6.4, 2.5, 8) - gripOf('brick')) < 1e-9, `brick: ${wallGrip(sim, 6.4, 2.5, 8)}`);
  assert.ok(Math.abs(wallGrip(sim, 14.4, 2.5, 8) - gripOf('steel')) < 1e-9, `steel: ${wallGrip(sim, 14.4, 2.5, 8)}`);
  assert.ok(Math.abs(wallGrip(sim, 14.4, 2.5, 8, 1) - gripOf('steel', 1)) < 1e-9);
  sim.weather.rain = 4;
  assert.ok(wallGrip(sim, 6.4, 2.5, 8) < gripOf('brick') * 0.6, 'in the rain');
  sim.weather.rain = 0;
  const ok = {}, bad = {};
  let seen = 0, flung = 0;
  const marks = w.enemies.map((e) => e.p.slice());
  let home = 0;
  while (w.time < 75) {
    sim.step(sim.dt);
    const ev = w.events;
    if (ev.length < seen) seen = 0;
    for (; seen < ev.length; seen++) {
      const e = ev[seen];
      if (e.type === 'flung' && e.cause === 'fall') flung++;
      if (e.type !== 'wallMove' || e.ok == null) continue;
      (e.ok ? ok : bad)[e.kind] = ((e.ok ? ok : bad)[e.kind] ?? 0) + 1;
    }
    w.enemies.forEach((e, i) => {
      if (e.wallRunner.state === 'wait' && (e.wallRunner.done || e.wallRunner.fails) && Math.hypot(e.p[0] - marks[i][0], e.p[2] - marks[i][2]) < 0.3 && Math.abs(e.p[1] - marks[i][1]) < 0.1) home |= 1 << i;
    });
  }
  for (const e of w.enemies) assert.ok(e.p.every(Number.isFinite), 'no NaN');
  for (const k of WALL_KINDS) assert.ok(ok[k] >= 1, `${k} done: ${JSON.stringify(ok)}`);
  const wetMan = w.enemies[1];
  assert.ok(wetMan.wallRunner.fails >= 2 && !wetMan.wallRunner.done, 'on the wet steel he falls every time');
  assert.ok(bad.wallRun >= 2 && flung >= 2, `fell as a body: ${JSON.stringify(bad)} ${flung}`);
  assert.equal(home, 31, 'each back on his mark after a run (down off the ledge, up onto the platform)');
  assert.ok(!wetMan.dead && wetMan.health > 0);
});
