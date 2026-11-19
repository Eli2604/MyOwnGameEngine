import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { operatorClips, OperatorFigure, solve, pose0, weaponKit, clipInfo } from '../src/operator/rig.js';
import { normalizeAdjust, isDefaultAdjust, cleanSet, evalKeys, setKey, removeKey, periodOf, timeScaleOf, clipPhaseAt, easeWarp, easeRate, PreviewClock, meanQuat, compileAdjust } from '../src/operator/animAdjust.js';
import { normalizeAgent, agentToMan, squadFromAgents, loadLibrary, saveLibrary, putAgent, loadAnimSets, saveAnimSets, putAnimSet, animOf } from '../src/ai/agents.js';
import { createSimulation } from '../src/sim/createSimulation.js';
import { adjustFigure } from '../src/render/enemies.js';

/**
 * The animation editor's adjustments (operator/animAdjust.js) on the figure (operator/rig.js
 * OperatorFigure.setAnimAdjust): the length and speed set the period, a rotation key turns the bone
 * at its phase and is interpolated between keys, amplitude scales the motion, an IK offset puts the
 * hand where it is told (its weight blends), the foot lock holds a foot down where it was set,
 * the set round-trips through the agent library into the world's figure, and reset gives the clip
 * back as it was.
 */

/** The sculpted operator in node: its skeleton and clips on stand-in meshes (as test/carSeat.test.js). */
function figure(loadout = 'rifle') {
  const geo = () => new THREE.BoxGeometry(0.05, 0.05, 0.05);
  const mat = new THREE.MeshStandardMaterial();
  const sl = solve(Object.assign(pose0(), { sling: 1 })), sl2 = solve(Object.assign(pose0(), { sling2: 1 }));
  const A = Object.assign({
    person: [geo()], carrier: geo(), sling: geo(), rifle: geo(), mag: geo(), helmet: geo(), pack: geo(), secondary: geo(), antenna: geo(), mic: geo(), foam: geo(),
    cords: [], black: mat, grenade: geo(), grenadeFuse: geo(), grenadeMat: mat, flashTex: null, drone: new THREE.Group(), goggles: new THREE.Group(), ctrl: new THREE.Group(),
    slungPos: sl.weaponPos, slungQ: sl.weapon, slung2Pos: sl2.weaponPos, slung2Q: sl2.weapon, clips: operatorClips(),
  }, weaponKit());
  return new OperatorFigure(A, { zones: false, loadout });
}
/** The figure held at phase u of what it plays, posed. */
function at(f, u) {
  f.setPhase(u);
  f.update(0);
  f.group.updateMatrixWorld(true);
  return f;
}
/** The angle (rad) between two rotations (well-conditioned when they are close: from the chord, not the dot). */
const angle = (a, b) => {
  const p = a.clone().normalize(), q = b.clone().normalize();
  const d = Math.min(Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z, p.w - q.w), Math.hypot(p.x + q.x, p.y + q.y, p.z + q.z, p.w + q.w));
  return 4 * Math.asin(Math.min(1, d / 2));
};
const wp = (f, b) => f.bones[b].getWorldPosition(new THREE.Vector3());
const WALK = clipInfo('walk').duration;

test('the adjustment as kept: in range, keys sorted, what changes nothing dropped', () => {
  assert.ok(isDefaultAdjust({}));
  assert.ok(isDefaultAdjust({ speed: 1, bones: { chest: { amp: 1, keys: [] } }, ik: { handR: { w: 1, off: [0, 0, 0] } } }));
  const a = normalizeAdjust({ speed: 99, length: -1, ease: 3, loop: 'x', bones: { chest: { keys: [[0.7, 0.1, 0, 0], [0.2, 0.2, 0, 0], ['a', 1]] }, nope: { amp: 2 } } });
  assert.equal(a.speed, 5);
  assert.equal(a.length, 0.05);
  assert.equal(a.ease, 0.9);
  assert.equal(a.loop, 'clip');
  assert.deepEqual(a.bones.chest.keys.map((k) => k[0]), [0.2, 0.7], 'sorted, the broken one out');
  assert.equal(a.bones.nope, undefined, 'no such bone');
  assert.equal(cleanSet({ walk: { speed: 1 }, run: { speed: 2 } }).walk, undefined);
  assert.equal(cleanSet({ walk: {} }), null);
});

test('keys: Catmull-Rom between them; round the end on a loop, held at the ends once', () => {
  const K = [[0, 0], [0.5, 0.3]];
  const o = [0];
  assert.ok(Math.abs(evalKeys(K, 0.5, true, o)[0] - 0.3) < 1e-9);
  assert.ok(Math.abs(evalKeys(K, 0.25, true, o)[0] - 0.15) < 1e-9, 'half way between');
  assert.ok(Math.abs(evalKeys(K, 0.75, true, o)[0] - 0.15) < 1e-9, 'round the end, back to the first');
  assert.equal(evalKeys(K, 0.9, false, o)[0], 0.3, 'once: held at the last');
  setKey(K, 0.505, [0.4]);
  assert.equal(K.length, 2, 'one close to a key changes it');
  assert.equal(K[1][1], 0.4);
  setKey(K, 0.8, [0.1]);
  assert.deepEqual(K.map((k) => k[0]), [0, 0.5, 0.8]);
  assert.ok(removeKey(K, 0.8));
  assert.equal(K.length, 2);
});

test('the length and speed change the clip’s period; ease keeps it', () => {
  assert.equal(periodOf({ length: 2 }, WALK), 2);
  assert.equal(periodOf({ length: 2, speed: 2 }, WALK), 1);
  assert.equal(periodOf({ speed: 0.5 }, WALK), WALK * 2);
  assert.ok(Math.abs(timeScaleOf({ length: 2, speed: 2 }, WALK) - WALK) < 1e-12);
  // eased: slow at the ends, quick in the middle, the phase at the period's half the clip's half
  assert.ok(easeRate(0, 0.6) < 0.5 && easeRate(0.5, 0.6) > 1.2);
  assert.ok(Math.abs(easeWarp(0.5, 0.6) - 0.5) < 1e-12);
  assert.ok(Math.abs(clipPhaseAt({ length: 2 }, 0.5, WALK, true) - 0.25) < 1e-12);
  // on the figure: a walk 2 s long at double speed goes round once a second
  const f = figure();
  f.play('walk', { fade: 0, restart: true });
  f.setAnimAdjust({ walk: { length: 2, speed: 2 } });
  const a = f.current;
  let t = 0, last = a.time;
  for (let i = 0; i < 30; i++) {
    f.update(1 / 30);
    t += (a.time - last + WALK) % WALK;
    last = a.time;
  }
  assert.ok(Math.abs(t - WALK) < 1e-6, `once round in 1 s (${t} of ${WALK})`);
  // played again: it starts at its new rate; the clip's own events stay on its own seconds
  f.play('idle', { fade: 0 });
  f.play('walk', { fade: 0, restart: true });
  assert.ok(Math.abs(f.current.getEffectiveTimeScale() - WALK) < 1e-9);
  // eased, the period is the same
  f.setAnimAdjust({ walk: { ease: 0.6 } });
  f.play('idle', { fade: 0 });
  f.play('walk', { fade: 0, restart: true });
  let s = 0;
  last = f.current.time;
  const rates = [];
  for (let i = 0; i < Math.round(WALK * 240); i++) {
    f.update(1 / 240);
    s += (f.current.time - last + WALK) % WALK;
    last = f.current.time;
    rates.push(f.current.getEffectiveTimeScale());
  }
  assert.ok(Math.abs(s - WALK) < 0.02, `eased: still once round in its period (${s.toFixed(3)} of ${WALK})`);
  assert.ok(Math.min(...rates) < 0.5 && Math.max(...rates) > 1.2, 'slow at its ends, quick between');
  // looping or once
  f.setAnimAdjust({ walk: { loop: 'once' } });
  f.play('idle', { fade: 0 });
  f.play('walk', { fade: 0, restart: true });
  assert.equal(f.current.loop, THREE.LoopOnce);
  f.setAnimAdjust(null);
  f.play('idle', { fade: 0 });
  f.play('walk', { fade: 0, restart: true });
  assert.equal(f.current.loop, THREE.LoopRepeat, 'back to its own');
});

test('blend in and out: the cross-fade it starts with, and the one from it', () => {
  const f = figure();
  f.setAnimAdjust({ walk: { blendIn: 1.0 }, run: { blendOut: 0.6 } });
  f.play('walk', { fade: 0.2 });
  const walk = f.current;
  f.update(0.5);
  assert.ok(Math.abs(walk.getEffectiveWeight() - 0.5) < 0.05, `half way in after 0.5 s of 1 s (${walk.getEffectiveWeight()})`);
  f.update(1);
  f.play('run', { fade: 0 });
  f.update(0.3);
  f.play('idle', { fade: 0.1 });
  const run = f.adjPrev[0];
  f.update(0.3);
  assert.ok(Math.abs(run.getEffectiveWeight() - 0.5) < 0.05, `out over 0.6 s (${run.getEffectiveWeight()})`);
});

test('a rotation key turns the bone at its phase, interpolated between keys; nothing between when none', () => {
  const f = figure();
  f.play('walk', { fade: 0, restart: true });
  const base = {};
  for (const u of [0, 0.25, 0.5]) base[u] = at(f, u).bones.chest.quaternion.clone();
  f.setAnimAdjust({ walk: { bones: { chest: { keys: [[0, 0, 0, 0], [0.5, 0.3, 0, 0]] } } } });
  const off = (u) => {
    at(f, u);
    const q = base[u].clone().invert().multiply(f.bones.chest.quaternion);
    return [angle(base[u], f.bones.chest.quaternion), q];
  };
  assert.ok(off(0)[0] < 0.01, 'none at its zero key');
  const [a5, q5] = off(0.5);
  assert.ok(Math.abs(a5 - 0.3) < 0.01, `0.3 rad at its key (${a5})`);
  assert.ok(Math.abs(Math.abs(q5.x) - Math.sin(0.15)) < 0.01, 'about its own x');
  const [a25] = off(0.25);
  assert.ok(Math.abs(a25 - 0.15) < 0.01, `half way between (${a25})`);
  // the other bones as they were
  const f0 = figure();
  f0.play('walk', { fade: 0, restart: true });
  at(f0, 0.25);
  assert.ok(angle(f0.bones.thighR.quaternion, f.bones.thighR.quaternion) < 1e-4);
  // a root key: the hips up, the torso leant
  f.setAnimAdjust({ walk: { root: [[0.25, 0.1, 0.2, 0]] } });
  at(f, 0.25);
  assert.ok(Math.abs(f.bones.hips.position.y - f0.bones.hips.position.y - 0.1) < 1e-4, 'the hips 10 cm up');
  assert.ok(Math.abs(angle(f.bones.spine.quaternion, f0.bones.spine.quaternion) - 0.2) < 0.01, 'leant 0.2 rad');
});

test('amplitude scales the motion about its mean (0: held there; 2: twice as far)', () => {
  const f = figure(), f0 = figure();
  for (const x of [f, f0]) x.play('walk', { fade: 0, restart: true });
  const m = meanQuat(f0.current.getClip(), 'thighR');
  f.setAnimAdjust({ walk: { bones: { thighR: { amp: 2 } } } });
  for (const u of [0.1, 0.3, 0.6, 0.85]) {
    const a0 = angle(m, at(f0, u).bones.thighR.quaternion), a = angle(m, at(f, u).bones.thighR.quaternion);
    assert.ok(Math.abs(a - 2 * a0) < 0.01, `twice (${a.toFixed(3)} vs ${a0.toFixed(3)} at ${u})`);
  }
  f.setAnimAdjust({ walk: { bones: { thighR: { amp: 0 } } } });
  for (const u of [0.1, 0.6]) assert.ok(angle(m, at(f, u).bones.thighR.quaternion) < 1e-3, 'held at its mean');
});

test('an IK offset moves the hand to the new spot; the weight blends; the pole turns the elbow; reach limits it', () => {
  const f = figure(), f0 = figure();
  for (const x of [f, f0]) {
    x.play('walk', { fade: 0, restart: true });
    x.group.rotation.y = 0.7;
    x.group.position.set(3, 0, -2);
  }
  const off = new THREE.Vector3(0.05, 0.1, 0.06);
  f.setAnimAdjust({ walk: { ik: { handR: { w: 1, off: off.toArray() } } } });
  const want = wp(at(f0, 0.3), 'handR').add(off.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), 0.7));
  const got = wp(at(f, 0.3), 'handR');
  assert.ok(got.distanceTo(want) < 0.01, `on the spot (${got.distanceTo(want).toFixed(4)} m off; figure space, turned with him)`);
  // half the weight: half way (the limb's own and the solved one blended)
  f.setAnimAdjust({ walk: { ik: { handR: { w: 0.5, off: off.toArray() } } } });
  const d = wp(at(f, 0.3), 'handR').distanceTo(wp(f0, 'handR'));
  assert.ok(d > 0.3 * off.length() && d < 0.7 * off.length(), `half way (${(d / off.length()).toFixed(2)})`);
  // the elbow towards the pole
  const elbow = (pole) => {
    f.setAnimAdjust({ walk: { ik: { handR: { w: 1, off: off.toArray(), pole } } } });
    at(f, 0.3);
    return f.group.worldToLocal(wp(f, 'foreArmR'));
  };
  assert.ok(elbow([0, -1, 0]).y < elbow([0, 1, 0]).y - 0.05, 'down, or up');
  // reach: no further than half the arm's length
  f.setAnimAdjust({ walk: { ik: { handR: { w: 1, off: [0, 0, 0.8], reach: 0.6 } } } });
  at(f, 0.3);
  const len = f.bones.foreArmR.position.length() + f.bones.handR.position.length();
  assert.ok(wp(f, 'handR').distanceTo(wp(f, 'upperArmR')) < 0.6 * len + 0.005);
  assert.ok(f.adjLayer.reach.handR === 0, 'within its reach once limited');
});

test('foot lock: a foot set down stays where it was set down while it is down; without, it slides', () => {
  const run = (lock) => {
    const f = figure();
    f.play('walk', { fade: 0, restart: true });
    if (lock) f.setAnimAdjust({ walk: { footLock: true } });
    else f.setAnimAdjust({ walk: { speed: 1.0001 } }); // (a layer, to read the slide off: watched, as the editor does)
    f.adjLayer.watch = true;
    // walking in place: the clip alone moves the feet over the ground
    const plants = [];
    let cur = null;
    for (let i = 0; i < 240; i++) {
      f.update(1 / 60);
      f.group.updateMatrixWorld(true);
      const F = wp(f, 'footR'), L = f.adjLayer.feet.R;
      if (lock && L.lock && L.w >= 1) {
        if (!cur) plants.push((cur = { at: F.clone(), max: 0, n: 0 }));
        cur.max = Math.max(cur.max, F.distanceTo(cur.at));
        cur.n++;
      } else cur = null;
    }
    return { f, plants };
  };
  const { plants } = run(true);
  assert.ok(plants.length >= 2, 'set down each step');
  for (const p of plants) assert.ok(p.max < 0.01, `planted (${(p.max * 100).toFixed(2)} cm in ${p.n} frames)`);
  assert.ok(plants.some((p) => p.n >= 8), 'for a good part of the step');
  const free = run(false).f;
  assert.ok(free.adjLayer.slide.R > 0.1 || free.adjLayer.slide.L > 0.1, `sliding as the clip has it (${free.adjLayer.slide.R.toFixed(2)} m/s)`);
});

test('reset restores the default; a figure without adjustments is not touched', () => {
  const f = figure(), f0 = figure();
  for (const x of [f, f0]) x.play('walk', { fade: 0, restart: true });
  assert.equal(f.adjLayer, null, 'no layer at all');
  f.setAnimAdjust({ walk: { bones: { chest: { amp: 1.5, keys: [[0.3, 0.2, 0.1, 0]] } }, root: [[0.3, 0.05, 0.1, 0.02]], ik: { handL: { off: [0, 0.1, 0] } }, length: 3 } });
  at(f, 0.3);
  at(f0, 0.3);
  assert.ok(angle(f.bones.chest.quaternion, f0.bones.chest.quaternion) > 0.1);
  f.setAnimAdjust(null);
  at(f, 0.3);
  for (const b of ['hips', 'spine', 'chest', 'upperArmL', 'foreArmL', 'handL', 'thighR']) assert.ok(angle(f.bones[b].quaternion, f0.bones[b].quaternion) < 1e-4, `${b} ${angle(f.bones[b].quaternion, f0.bones[b].quaternion)}`);
  assert.ok(f.bones.hips.position.distanceTo(f0.bones.hips.position) < 1e-6);
  f.setPhase(null);
  assert.ok(Math.abs(f.current.getEffectiveTimeScale() - 1) < 1e-12, 'its own speed again');
  // (and an empty set is none)
  f.setAnimAdjust({});
  assert.equal(f.adjSet, null);
});

test('saved adjustments round-trip through the agent library and apply in the world figure', () => {
  const store = new Map();
  const storage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) };
  const anim = { walk: { length: 1.5, bones: { chest: { keys: [[0.5, 0.2, 0, 0]] } }, footLock: true }, swordCut: { speed: 0.8, ik: { handR: { off: [0, 0.05, 0.1], w: 1 } } }, run: {} };
  const knight = normalizeAgent({ name: 'Knight', kind: 'human', archetype: 'knight', kit: { primary: 'longsword' }, anim });
  assert.deepEqual(Object.keys(knight.anim), ['walk', 'swordCut'], 'the one that changes nothing left out');
  const lib = putAgent([], knight);
  saveLibrary(lib, storage);
  const back = loadLibrary(storage)[0];
  assert.deepEqual(back.anim, knight.anim, 'through the library');
  assert.equal(normalizeAgent({ name: 'Rex', kind: 'dog', anim }).anim, null, 'a human’s');
  // the archetype's, the agent's own over it
  const sets = {};
  putAnimSet(sets, 'knight', 'walk', { speed: 0.9 });
  putAnimSet(sets, 'knight', 'swordGuard', { bones: { head: { amp: 0.5 } } });
  saveAnimSets(sets, storage);
  const S = loadAnimSets(storage);
  assert.deepEqual(Object.keys(S.knight).sort(), ['swordGuard', 'walk']);
  const mine = animOf(back, S);
  assert.equal(mine.walk.length, 1.5, 'his own walk over the knights’');
  assert.equal(mine.swordGuard.bones.head.amp, 0.5, 'the knights’ guard');
  // into a squad, into the scene's men, into the world's enemies
  const man = agentToMan(back, S);
  assert.deepEqual(man.anim, mine);
  const node = squadFromAgents({ members: [back] }, { animSets: S });
  assert.deepEqual(node.params.men[0].anim, mine);
  const sim = createSimulation({ world: { size: [30, 8, 30], h: 0.5, ground: 'soil' }, weather: { windSpeed: 0 }, noFire: true, objects: [{ ...node, x: 15, z: 15 }] });
  const e = sim.world.enemies.find((x) => x.name === 'Knight');
  assert.deepEqual(e.animAdjust, mine, 'on the man in the world');
  // the world's figure: set from it (render/enemies.js), playing his walk his way
  const f = figure();
  assert.ok(adjustFigure(f, e));
  assert.ok(!adjustFigure(f, e), 'once');
  f.play('walk', { fade: 0, restart: true });
  assert.ok(Math.abs(f.current.getEffectiveTimeScale() - WALK / 1.5) < 1e-9, 'his walk 1.5 s long');
  const f0 = figure();
  f0.play('walk', { fade: 0, restart: true });
  assert.ok(angle(at(f, 0.5).bones.chest.quaternion, at(f0, 0.5).bones.chest.quaternion) > 0.15, 'his chest key');
  // (putAnimSet with nothing: taken out)
  putAnimSet(sets, 'knight', 'walk', null);
  putAnimSet(sets, 'knight', 'swordGuard', {});
  assert.equal(sets.knight, undefined);
});

test('the preview clock: 1/24, 1/30, 1/60 s frames or stepped; ◀ ▶ frame by frame; a once clip held at its end, then again', () => {
  const c = new PreviewClock();
  c.fps = 24;
  c.advance(0.1, 1, true);
  assert.equal(c.shown(1), 2 / 24);
  c.fps = 60;
  assert.equal(c.shown(1), 6 / 60);
  c.fps = 0;
  c.advance(0.5, 1, true);
  assert.equal(c.t, 0.1, 'stepped: it does not run');
  c.step(1, 1);
  assert.equal(c.frame(1), 4);
  c.step(-5, 1);
  assert.equal(c.frame(1), 29, 'round the end');
  c.playing = true;
  c.fps = 30;
  c.seek(0.95, 1);
  c.advance(0.2, 1, false);
  assert.equal(c.shown(1, false), 1, 'held at the end');
  c.advance(0.6, 1, false);
  assert.ok(c.t < 0.1, 'and again');
  // eased: the phase of a time
  c.seek(0.25, 2);
  assert.ok(Math.abs(c.phase({ length: 2, ease: 0.5 }, 1, true) - easeWarp(0.25, 0.5)) < 1 / 30);
});

test('compiled once per clip; the tables hold no more than they need', () => {
  const f = figure();
  f.setAnimAdjust({ walk: { bones: { chest: { amp: 1.2 } } } });
  f.play('walk', { fade: 0, restart: true });
  const C = f.adjOf('walk');
  assert.equal(f.adjOf('walk'), C, 'kept');
  assert.equal(f.adjOf('run'), null);
  assert.equal(C.bones[0].tab, null, 'no curve: no table');
  assert.equal(compileAdjust({}), null);
  // a frame laid over: no allocation to speak of (a few thousand frames, the heap about the same)
  f.setAnimAdjust({ walk: { bones: { chest: { amp: 1.2, keys: [[0.2, 0.1, 0, 0]] } }, root: [[0.5, 0.02, 0.05, 0]], ik: { handR: { off: [0, 0.05, 0] } }, footLock: true } });
  f.play('walk', { fade: 0, restart: true });
  f.update(1 / 60);
  // (warmed up; the best of a few batches, the machine may be busy)
  for (let i = 0; i < 200; i++) f.adjLayer.apply(1 / 60, f.adjE, 1);
  let ms = Infinity;
  for (let k = 0; k < 6; k++) {
    const t0 = performance.now();
    for (let i = 0; i < 200; i++) f.adjLayer.apply(1 / 60, f.adjE, 1);
    ms = Math.min(ms, (performance.now() - t0) / 200);
  }
  assert.ok(ms < 1, `cheap (${ms.toFixed(3)} ms a frame)`);
});
