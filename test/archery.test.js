import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { BOW, bowTimes, bowPhase, ANCHOR, bowGrip, nockWorld, TAKE_GRAB } from '../src/ai/archery.js';
import { retune } from '../src/rig/rigTuning.js';
import { gearRigs } from '../src/ai/gearRigs.js';
import { operatorClips, OperatorFigure, solve, pose0, weaponKit, P, BI } from '../src/operator/rig.js';
import { bowNock } from '../src/operator/bowRig.js';
import { fullKit } from '../src/ai/loadout.js';
import { createSimulation } from '../src/sim/createSimulation.js';
import { shootBow } from '../src/sim/acts.js';

/* FEAT-216: the bow taken in hand, the string drawn by the draw hand, the arrow off the string's nock; the times in the bow's rig file */

const FILE = JSON.parse(fs.readFileSync(new URL('../public/examples/rigs/bows.rig.json', import.meta.url), 'utf8'));

test('the draw is the bow rig file\'s: its length, brace, bend and times (live: the Rig\'s edit plays)', () => {
  const tu = FILE.rigs.bow.tuning;
  for (const k of ['length', 'brace', 'bend', 'take', 'nock', 'draw', 'hold', 'loose', 'recover', 'stowAfter', 'arrow']) assert.equal(BOW[k], tu[`draw.${k}`].value, k);
  const T = bowTimes();
  assert.ok(Math.abs(T.shot - (BOW.nock + BOW.draw + BOW.hold + BOW.loose + BOW.recover)) < 1e-9);
  assert.ok(Math.abs(T.release - (BOW.nock + BOW.draw + BOW.hold)) < 1e-9);
  // (the phases: nocked by the end of the nock, at full draw through the hold, loosed after)
  assert.equal(bowPhase(BOW.nock + BOW.draw + 0.01).draw, 1);
  assert.equal(bowPhase(T.release - 0.01).loosed, 0);
  assert.equal(bowPhase(T.release + 0.01).loosed, 1);
  // the grip the draw's length ahead of the anchor on the aim
  assert.ok(Math.abs(bowGrip()[2] - ANCHOR[2] - BOW.length) < 1e-9);
  // an edit of the file's hold: the shot longer by as much
  const ref = gearRigs('weapon').find((r) => r.id === 'bow');
  const table = JSON.parse(JSON.stringify(tu));
  table['draw.hold'].value = 1.2;
  retune(`${ref.file}#bow`, table);
  try {
    assert.equal(BOW.hold, 1.2);
    assert.ok(Math.abs(bowTimes().release - (BOW.nock + BOW.draw + 1.2)) < 1e-9);
  } finally {
    retune(`${ref.file}#bow`, tu);
  }
  assert.equal(BOW.hold, tu['draw.hold'].value);
});

/* ---------------- on the figure (the operator's boxes for meshes: agentKit.test.js's) ---------------- */
function skinnedBox(at, bone, id = 4, s = 0.04) {
  const g = new THREE.BoxGeometry(s, s, s).translate(at[0], at[1], at[2]);
  const n = g.attributes.position.count;
  g.setAttribute('aId', new THREE.BufferAttribute(new Float32Array(n).fill(id), 1));
  g.setAttribute('aUV', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
  g.setAttribute('aAO', new THREE.BufferAttribute(new Float32Array(n).fill(1), 1));
  g.deleteAttribute('uv');
  const si = new Uint16Array(n * 4), sw = new Float32Array(n * 4);
  for (let v = 0; v < n; v++) (si[v * 4] = bone), (sw[v * 4] = 1);
  g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4));
  g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4));
  return g;
}
function assets() {
  const geo = () => new THREE.BoxGeometry(0.05, 0.05, 0.05);
  const mat = new THREE.MeshStandardMaterial();
  const sl = solve(Object.assign(pose0(), { sling: 1 })), sl2 = solve(Object.assign(pose0(), { sling2: 1 }));
  const body = mergeGeometries([skinnedBox(P.ER, BI.foreArmR, 0, 0.08), skinnedBox(P.EL, BI.foreArmL, 0, 0.08), skinnedBox([0, 1.3, 0], BI.chest, 17, 0.3)]);
  const hands = mergeGeometries([skinnedBox(P.WR, BI.handR), skinnedBox(P.WL, BI.handL)]);
  const rifle = new THREE.BoxGeometry(1, 0.06, 0.04).translate(0.49, 0.045, 0);
  rifle.applyMatrix4(new THREE.Matrix4().makeBasis(new THREE.Vector3(...P.R.x), new THREE.Vector3(...P.R.y), new THREE.Vector3(...P.R.z)));
  return Object.assign({
    person: [body, geo(), geo(), hands], carrier: geo(), sling: geo(), rifle, mag: geo(), helmet: geo(), pack: geo(), secondary: geo(), antenna: geo(), mic: geo(), foam: geo(),
    cords: [], black: mat, grenade: geo(), grenadeFuse: geo(), grenadeMat: mat, flashTex: null, drone: new THREE.Group(), goggles: new THREE.Group(), ctrl: new THREE.Group(),
    slungPos: sl.weaponPos, slungQ: sl.weapon, slung2Pos: sl2.weaponPos, slung2Q: sl2.weapon, clips: operatorClips(),
  }, weaponKit());
}

test('the archer: the bow off his back into the left hand, in it through the shot; the string on the draw hand, the limbs bent at full draw', () => {
  const fig = new OperatorFigure(assets(), { zones: false, loadout: 'unarmed' });
  fig.setLoadout(fullKit(undefined, { primary: 'bow' }));
  const B = fig.bones, bow = fig.sword, S = bow?.userData.bow;
  assert.ok(S, 'a bow');
  fig.update(1 / 30);
  assert.equal(bow.parent, B.chest, 'on his back before he takes it');
  const T = bowTimes(), dt = 1 / 30;
  fig.play('bowTake');
  let t = 0;
  for (; t < TAKE_GRAB * T.take - 2 * dt; t += dt) fig.update(dt);
  assert.equal(bow.parent, B.chest, 'still on his back until the hand closes on it');
  for (; t < T.take - dt; t += dt) fig.update(dt);
  assert.equal(bow.parent, B.handL, 'in the left hand');
  fig.play('bowDraw');
  // (the draw hand's fingers: its grip point, where the string is hooked)
  const hook = new THREE.Vector3(...P.rw(P.pg.c)).sub(new THREE.Vector3(...P.WR));
  let full = null, worst = 0;
  for (let k = 0; k < Math.round(T.shot / dt) - 1; k++) {
    fig.update(dt);
    assert.equal(bow.parent, B.handL, `in his hand at ${fig.current.time.toFixed(2)} s`);
    const ph = bowPhase(fig.current.time);
    fig.group.updateMatrixWorld(true);
    const n = bowNock(fig), h = B.handR.localToWorld(hook.clone());
    if (ph.fetch >= 2 && ph.nocked && !ph.loosed) worst = Math.max(worst, n.distanceTo(h));
    if (ph.draw === 1 && !ph.loosed) full = { n, h, k: S.k, arrow: S.arrow.visible, grip: bow.getWorldPosition(new THREE.Vector3()) };
    if (ph.loosed && ph.since > 0.05) assert.equal(S.arrow.visible, false, 'the arrow gone at the loose');
  }
  assert.ok(full, 'reached full draw');
  assert.ok(worst < 0.01, `the nock on the draw hand while drawn (worst ${worst.toFixed(4)} m)`);
  assert.ok(full.n.distanceTo(full.h) < 0.01, 'at full draw within a centimetre');
  // at the anchor (where the act's arrow leaves from), the bow's grip the draw's length ahead
  const A = new THREE.Vector3(...ANCHOR);
  assert.ok(full.n.distanceTo(A) < 0.03, `the nock at the anchor (${full.n.distanceTo(A).toFixed(3)} m)`);
  const d = full.grip.distanceTo(full.n);
  assert.ok(Math.abs(d - BOW.length) < 0.06, `drawn ${d.toFixed(3)} m of ${BOW.length}`);
  assert.ok(full.k > 0.8, `the limbs bent (${full.k.toFixed(2)})`);
  assert.ok(full.arrow, 'the arrow on the string');
  // the string back at rest after, the bow back on his back once BOW.stowAfter has run
  for (let k = 0; k < Math.ceil((BOW.stowAfter + 0.5) / dt); k++) fig.update(dt);
  assert.equal(bow.parent, B.chest, 'back on his back');
  assert.equal(S.k, 0);
});

test('the pet yard\'s archer (an actor, act bow): the bow taken, the arrow off the nock along the aim at the release; taken once while in his hand', () => {
  const sim = createSimulation({ world: { size: [30, 6, 30], h: 0.25, ground: 'concrete' }, weather: { windSpeed: 0 }, objects: [{ type: 'actor', params: { act: 'bow', delay: 0.5, tx: 3, tz: 15, every: 4, weapon: 'bow', dress: 'civilian' }, x: 6, z: 6 }], noFire: true });
  sim.step(sim.dt);
  const m = sim.world.enemies[0];
  const shots = [];
  const own = sim.shootArrow.bind(sim);
  sim.shootArrow = (from, v) => (shots.push({ from: from.slice(), v: v.slice(), t: sim.world.time, anim: m.anim, yaw: m.yaw }), own(from, v));
  const T = bowTimes();
  const seen = [];
  let t0 = null;
  for (let k = 0; k < (0.5 + T.take + T.shot + 0.5) / sim.dt; k++) {
    sim.step(sim.dt);
    if (m.anim && seen.at(-1) !== m.anim) seen.push(m.anim);
    if (t0 == null && m.anim === 'bowTake') t0 = sim.world.time - sim.dt;
  }
  assert.deepEqual(seen.filter((a) => a.startsWith('bow')), ['bowTake', 'bowDraw'], seen.join());
  assert.equal(shots.length, 1, 'one arrow');
  const s = shots[0];
  assert.equal(s.anim, 'bowDraw');
  assert.ok(Math.abs(s.t - t0 - (T.take + T.release)) < 0.1, `loosed at ${(s.t - t0).toFixed(2)} s`);
  const n = nockWorld({ p: m.p, yaw: s.yaw });
  assert.ok(Math.hypot(s.from[0] - n[0], s.from[1] - n[1], s.from[2] - n[2]) < 1e-6, 'from the nock at full draw');
  assert.ok(Math.abs(s.from[1] - m.p[1] - ANCHOR[1]) < 1e-6, 'at the anchor\'s height');
  // along the aim: towards the target in plan (where he faces)
  const tg = m.actor.target, home = m.actor.home;
  const T3 = [home[0] + tg[2] * Math.sin(m.actor.yaw0) + tg[0] * Math.cos(m.actor.yaw0), 0, home[2] + tg[2] * Math.cos(m.actor.yaw0) - tg[0] * Math.sin(m.actor.yaw0)];
  const ax = Math.atan2(T3[0] - s.from[0], T3[2] - s.from[2]), av = Math.atan2(s.v[0], s.v[2]);
  assert.ok(Math.abs(av - ax) < 0.01, `at the target (${av.toFixed(3)} vs ${ax.toFixed(3)})`);
  // the next shot while it is in his hand: no taking it again
  assert.ok(m.bowHeldUntil > sim.world.time - 0.5);
  const more = [];
  for (let k = 0; k < (T.shot + 2) / sim.dt; k++) {
    sim.step(sim.dt);
    if (m.anim && more.at(-1) !== m.anim) more.push(m.anim);
  }
  assert.equal(shots.length, 2, 'the second arrow');
  assert.ok(more.includes('bowDraw') && !more.includes('bowTake'), more.join());
});
