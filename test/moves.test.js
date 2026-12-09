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
