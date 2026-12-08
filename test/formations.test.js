import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DRILLS, drillSlots, newFormation, order, stepDrill, stepMorale, shieldCover, shieldStrike, pikeFront, horseAtPikes, circleGoal, stepHorseArchers, bowShot, fillGaps, relieveFront, missileE, axes, slotWorld, drillSkill } from '../src/ai/formations.js';
import { FORMATIONS, formationSlots, normalizeGroup, GROUP_KINDS } from '../src/ai/groups.js';
import { previewWorld, stepGroup } from '../src/ai/groupBehaviour.js';
import { NODES, presetTree } from '../src/ai/skills.js';
import { BALLISTIC } from '../src/sim/ballistics.js';
import { drillTree } from '../src/models/formation.js';
import { createSimulation } from '../src/sim/createSimulation.js';
import { drillPose, drillHoldOf, DRILL_HOLD } from '../src/operator/rig.js';

const men = (n, skills = null) => Array.from({ length: n }, (_, k) => ({ p: [0, 0, 0], health: 100, name: `m${k}`, ...(skills ? { skills } : {}) }));
let seed = 7;
const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const unit = (v) => {
  const L = Math.hypot(...v);
  return v.map((c) => c / L);
};

test('the formations are the Groups module’s too: their shapes, slots, kinds and drill behaviour', () => {
  for (const k of ['testudo', 'shieldWall', 'phalanx', 'pikeSquare', 'cantabrian', 'volleyLine']) {
    assert.ok(FORMATIONS[k]?.drill, k);
    const S = formationSlots(k, 24, FORMATIONS[k].spacing);
    assert.equal(S.length, 24);
    // (no two men on one spot)
    for (let i = 0; i < S.length; i++) for (let j = i + 1; j < S.length; j++) assert.ok(Math.hypot(S[i][0] - S[j][0], S[i][2] - S[j][2]) > 0.5, `${k} ${i} ${j}`);
  }
  assert.equal(GROUP_KINDS.cohort.formation, 'testudo');
  const G = normalizeGroup({ kind: 'cohort', behaviour: { mode: 'drill', drill: { order: 'form', then: 'wheel', after: 2 } } });
  assert.equal(G.behaviour.mode, 'drill');
  assert.equal(G.behaviour.drill.then, 'wheel');
  // a testudo: the front rank's shields front, the outer files' at the sides, the rest overhead, the rear's back
  const T = drillSlots('testudo', 36, 0.85);
  assert.ok(T.filter((s) => s.rank === 0).every((s) => s.stance === 'shieldFront'));
  assert.ok(T.some((s) => s.stance === 'shieldOver') && T.some((s) => s.stance === 'shieldSide') && T.some((s) => s.stance === 'shieldBack'));
  // a phalanx: the first five ranks' pikes levelled, the rest up; a pike square's outer rings levelled, facing out on every side
  const P = drillSlots('phalanx', 64, 0.95);
  assert.ok(P.every((s) => (s.rank < 5) === (s.stance === 'pikeLevel')));
  const Q = drillSlots('pikeSquare', 49, 1);
  const faces = new Set(Q.filter((s) => s.rank === 0).map((s) => Math.round((s.face * 2) / Math.PI)));
  assert.ok(faces.size >= 4, `the square faces every side: ${[...faces]}`);
  // the skill tree's drill: shield wall, testudo, pike drill, the square, horse archery
  for (const id of ['closeOrder', 'shieldWall', 'testudo', 'pilum', 'pikeDrill', 'pikeSquare', 'horseArchery']) assert.ok(NODES[id], id);
  assert.ok(presetTree('legionary', 'veteran').includes('testudo'));
  assert.ok(drillTree('horseArcher', 'cantabrian', 'veteran').includes('horseArchery'));
  assert.ok(BALLISTIC.hide, 'a shield face of hide');
});

test('members placed by skill: the best in the front rank and on the outer files, the rawest inside', () => {
  const vet = presetTree('legionary', 'veteran'), raw = presetTree('legionary', 'recruit').filter((id) => id !== 'testudo' && id !== 'shieldWall');
  const M = [...men(12, raw), ...men(12, vet)];
  M.forEach((m, k) => (m.vet = k >= 12));
  const F = newFormation('testudo', M, {});
  assert.ok(drillSkill(M[20], 'testudo') > drillSkill(M[0], 'testudo') + 0.3);
  const front = F.members.filter((m, k) => F.slots[k].rank === 0);
  assert.ok(front.every((m) => m.vet), 'the veterans in front');
  const inner = F.members.filter((m, k) => F.slots[k].stance === 'shieldOver');
  assert.ok(inner.every((m) => !m.vet), 'the raw inside');
});

test('arrows glance off, stick in or slip past a testudo by the angle they meet its shields at', () => {
  const F = newFormation('testudo', men(36), { drill: 1, heading: 0 });
  const k0 = 2, kIn = F.slots.findIndex((s) => s.stance === 'shieldOver'), kSide = F.slots.findIndex((s) => s.stance === 'shieldSide');
  const { f } = axes(0);
  const E = missileE('arrow'), v = 50;
  // square on at the front: stopped in the shield (stuck), never through
  const sq = unit([-f[0], -0.05, -f[1]]);
  const out = { glance: 0, stuck: 0, through: 0, gap: 0 };
  for (let i = 0; i < 400; i++) {
    const o = shieldStrike(F, k0, sq, v, E, rand)?.outcome ?? 'none';
    out[o] = (out[o] ?? 0) + 1;
  }
  assert.ok(out.stuck > 300 && out.through === 0, JSON.stringify(out));
  // a flat arrow across the roof from the side (grazing it): it glances off
  const { r: rr } = axes(0);
  const graze = unit([rr[0], -0.3, rr[1]]);
  const cov = shieldCover(F, kIn, graze);
  assert.ok(cov && cov.cos < 0.45, `the roof seen at a graze: ${cov?.cos}`);
  let gl = 0;
  for (let i = 0; i < 200; i++) if (shieldStrike(F, kIn, graze, v, E, rand)?.outcome === 'glance') gl++;
  assert.ok(gl > 120, `glanced ${gl}/200`);
  // plunging onto the roof: stuck in it
  const plunge = unit([-f[0] * 0.5, -1, -f[1] * 0.5]);
  let st = 0;
  for (let i = 0; i < 200; i++) if (shieldStrike(F, kIn, plunge, v, E, rand)?.outcome === 'stuck') st++;
  assert.ok(st > 160, `stuck ${st}/200`);
  // from behind a man of the middle: the roof does not face it; a side file faces out its side
  assert.equal(shieldCover(F, kIn, unit([f[0], 0, f[1]])), null);
  const sx = F.slots[kSide].at[0] < 0 ? -1 : 1, { r } = axes(0);
  assert.ok(shieldCover(F, kSide, unit([-r[0] * sx, -0.1, -r[1] * sx])), 'the side file’s shield faces out');
  // a pilum's 300 J comes through (it pierced the shields: why they were thrown)
  let thr = 0;
  for (let i = 0; i < 100; i++) if (shieldStrike(F, k0, sq, 18, missileE('pilum'), rand)?.outcome === 'through') thr++;
  assert.ok(thr > 60, `pila through ${thr}/100`);
  // raw men's shields are not locked: gaps
  const raw = newFormation('testudo', men(36), { drill: 0 });
  let gaps = 0;
  for (let i = 0; i < 400; i++) if (shieldStrike(raw, k0, sq, v, E, rand)?.outcome === 'gap') gaps++;
  assert.ok(gaps > 100, `raw gaps ${gaps}/400`);
});

test('horses refuse a hedge of pikes; one carried on is impaled; the phalanx has no points at its flanks', () => {
  const P = newFormation('phalanx', men(40), { c: [0, 0], heading: 0 });
  const { f, r } = axes(0);
  const ahead = pikeFront(P, [f[0] * 8, f[1] * 8]);
  assert.ok(ahead && ahead.dist > 0 && ahead.dist < 8, JSON.stringify(ahead));
  assert.equal(pikeFront(P, [r[0] * 12, r[1] * 12 + 1]), null, 'its flank: no points');
  assert.equal(pikeFront(P, [-f[0] * 12, -f[1] * 12]), null, 'its rear: no points');
  // a horse at a gallop (14 m/s) seeing the points 15 m off can stop: it refuses
  assert.equal(horseAtPikes(14, 15), 'refuse');
  assert.equal(horseAtPikes(14, 40), null, 'not yet');
  // too close to stop, or driven on: carried onto them, impaled
  assert.equal(horseAtPikes(14, 3), 'carried');
  assert.equal(horseAtPikes(14, 10, 1), 'carried');
  assert.equal(horseAtPikes(12, 0), 'impaled');
  assert.equal(horseAtPikes(1, 0), 'refuse');
  // the square: points every side
  const S = newFormation('pikeSquare', men(49), { c: [0, 0], heading: 0 });
  for (const q of [[0, 12], [0, -12], [12, 0], [-12, 0]]) {
    const at = pikeFront(S, [S.c[0] + q[0], S.c[1] - 3 + q[1]]);
    assert.ok(at && at.dist < 12, `square ${q}: ${JSON.stringify(at)}`);
  }
  // broken ground: the points fall out of line (the hedge shrinks), the pace drops
  const B = newFormation('phalanx', men(40), {});
  order(B, 'advance');
  for (let t = 0; t < 10; t += 0.1) stepDrill(B, 0.1, { rough: 0.9 });
  assert.ok(B.cohesion < 0.6 && B.slowK < 0.5, `cohesion ${B.cohesion}, pace ${B.slowK}`);
  const far = pikeFront(B, [f[0] * 4, f[1] * 4]);
  assert.ok(!far || far.dist > ahead.dist - 8 + 2, 'shorter reach');
});

test('horse archers ride their loop round the target out of reach, each shooting as he passes; feign, turn, close', () => {
  const R = men(8);
  const F = newFormation('cantabrian', R, { c: [0, 60], heading: Math.PI, bySkill: false });
  F.base = [0, 60];
  const target = [0, 0];
  const P = R.map((m, k) => circleGoal(F, k, 0, target).p.slice());
  let minD = Infinity, shots = 0, turned = 0;
  const yaw = P.map(() => 0);
  for (let t = 0; t < 60; t += 0.1) {
    stepHorseArchers(F, 0.1, { c: target });
    R.forEach((m, k) => {
      const G = circleGoal(F, k, F.loopT, target).p;
      const dx = G[0] - P[k][0], dz = G[1] - P[k][1], d = Math.hypot(dx, dz);
      const s = Math.min(d, 12 * 0.1);
      if (d > 1e-6) {
        P[k][0] += (dx / d) * s;
        P[k][1] += (dz / d) * s;
        const ny = Math.atan2(dx, dz);
        turned += Math.abs(((ny - yaw[k] + 3 * Math.PI) % (2 * Math.PI)) - Math.PI);
        yaw[k] = ny;
      }
      minD = Math.min(minD, Math.hypot(P[k][0] - target[0], P[k][1] - target[1]));
      if (bowShot(P[k], yaw[k], target) === 'left') shots++;
    });
  }
  assert.ok(minD > 25, `they keep out of reach: nearest ${minD.toFixed(1)} m`);
  assert.ok(turned / R.length > 2 * Math.PI, 'round the loop');
  assert.ok(shots > 50, `shots as they pass: ${shots}`);
  // the enemy comes out at them: a feigned retreat (shooting back), then they turn again
  stepHorseArchers(F, 0.1, { c: target, chasing: 3 });
  assert.equal(F.mode, 'feign');
  const away = circleGoal(F, 0, F.loopT, target);
  for (let t = 0; t < 5; t += 0.1) stepHorseArchers(F, 0.1, { c: target, chasing: 3 });
  assert.ok(Math.hypot(circleGoal(F, 0, F.loopT, target).O[1] - away.O[1], 0) > 20, 'the loop drawn off');
  assert.equal(bowShot([0, 40], 0, [0, 10]), 'back', 'the Parthian shot: over the rump');
  for (let t = 0; t < 6; t += 0.1) stepHorseArchers(F, 0.1, { c: target, chasing: 0 });
  assert.equal(F.mode, 'circle');
  stepHorseArchers(F, 0.1, { c: target, broken: true });
  assert.equal(F.mode, 'close', 'at a broken enemy');
});

test('morale: under the same arrows and losses raw men break and drilled men hold', () => {
  const run = (drill) => {
    const F = newFormation('shieldWall', men(30), { drill });
    for (let t = 0; t < 60; t += 0.5) {
      const k = Math.floor(t * 2) % 30;
      const loss = t % 6 === 0 ? 1 : 0;
      if (loss) F.members[k].dead = true;
      stepMorale(F, 0.5, { hits: 1, blocked: 3, losses: loss });
      if (F.broken) return { broken: true, t };
    }
    return { broken: false, morale: F.morale };
  };
  const raw = run(0.1), vet = run(0.95);
  assert.ok(raw.broken, `raw: ${JSON.stringify(raw)}`);
  assert.ok(!vet.broken, `veterans: ${JSON.stringify(vet)}`);
});

test('the drill: advance in step, open ranks and close, wheel slowly, a gap filled from behind, the front relieved', () => {
  const F = newFormation('testudo', men(24), { c: [0, 0], heading: 0, drill: 0.9 });
  order(F, 'advance');
  for (let t = 0; t < 10; t += 0.1) stepDrill(F, 0.1);
  assert.ok(F.c[1] > 5 && F.c[1] < 10, `slow: ${F.c[1].toFixed(1)} m in 10 s`);
  order(F, 'open');
  for (let t = 0; t < 3; t += 0.1) stepDrill(F, 0.1);
  assert.ok(F.open > 1.4, 'ranks opened');
  const G = stepDrill(F, 0.1);
  assert.ok(G.some((g) => g.stance === 'pilumThrow'), 'pila');
  for (let t = 0; t < 8; t += 0.1) stepDrill(F, 0.1);
  assert.ok(F.open < 1.01 && F.order === 'halt', `closed again: ${F.open} ${F.order}`);
  order(F, 'wheel', Math.PI / 2);
  for (let t = 0; t < 5; t += 0.1) stepDrill(F, 0.1);
  assert.ok(F.heading > 0.2 && F.heading < Math.PI / 2, 'wheels slowly');
  // a man of the front down: the next of his file steps up
  const down = F.members[1];
  const behind = F.members[F.slots.findIndex((s) => s.rank === 1 && s.file === F.slots[1].file)];
  down.dead = true;
  fillGaps(F);
  assert.equal(F.members[1], behind);
  const before = F.members.slice(0, 6);
  assert.ok(relieveFront(F) > 0);
  assert.notDeepEqual(F.members.slice(0, 6), before);
  // its slot 1 in the world, in front of its centre by none (front rank)
  const W = slotWorld(F, 1);
  assert.ok(Number.isFinite(W.p[0]) && Number.isFinite(W.yaw));
});

test('the preview plays the drill; the clips pose a stance and the props are held by it', () => {
  const w = previewWorld({ kind: 'cohort', members: [], formation: { shape: 'testudo' } });
  assert.ok(w);
  const lib = [{ name: 'Legionary', kind: 'human', archetype: 'legionary' }];
  const g = { kind: 'cohort', members: [{ agent: 'Legionary', count: 12 }], formation: { shape: 'testudo', spacing: 0.85 }, behaviour: { mode: 'drill', drill: { order: 'form', then: 'advance', after: 1 }, threat: [0, -30] } };
  const W = previewWorld(g, lib);
  for (let t = 0; t < 6; t += 0.05) stepGroup(W, 0.05);
  assert.ok(W.drill && W.drill.order === 'advance');
  assert.ok(W.enemies.some((e) => /^shield/.test(e.anim)), W.enemies.map((e) => e.anim).join());
  for (const n of ['shieldFront', 'shieldOver', 'pikeLevel', 'pikeUp', 'shieldHigh']) {
    const p = drillPose(n, 0.3, true);
    assert.ok(p.lTW.every(Number.isFinite) && p.rTW.every(Number.isFinite), n);
    assert.ok(DRILL_HOLD[drillHoldOf(n)], n);
  }
  assert.equal(drillHoldOf('shieldOverWalk'), 'over');
});

test('in the world: a testudo under a line of archers’ volleys: its shields take the arrows, it advances, its pila; per-step cost', () => {
  const sim = createSimulation({
    world: { size: [40, 4, 70], h: 0.5, ground: 'grass', era: 100 },
    objects: [
      { type: 'formation', params: { kind: 'testudo', count: 24, side: 'blue', skill: 'veteran', heading: 0, order: 'form', then: 'advance', after: 1, seed: 1 }, x: 20, z: 10 },
      { type: 'formation', params: { kind: 'volleyLine', count: 10, side: 'red', skill: 'regular', heading: 180, order: 'halt', then: 'halt', seed: 2 }, x: 20, z: 55 },
    ],
  });
  const w = sim.world;
  const z0 = 10;
  for (let t = 0; t < 30; t += 1 / 30) sim.step(1 / 30);
  const [T, A] = w.formations;
  assert.equal(T.kind, 'testudo');
  assert.ok(T.c[1] > z0 + 10, `advanced to ${T.c[1].toFixed(1)}`);
  const log = T.shieldLog ?? {};
  assert.ok((log.stuck ?? 0) + (log.glance ?? 0) > 10, `the shields took them: ${JSON.stringify(log)}`);
  assert.ok((log.through ?? 0) <= 2);
  assert.ok(T.members.filter((m) => m && !m.dead).length >= 20, 'few lost');
  assert.ok(w.enemies.every((e) => e.p.every(Number.isFinite)));
  assert.ok(A.kind === 'volleyLine');
});
