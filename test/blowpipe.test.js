import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { PIPE, PIPE_REF, pipeTimes, pipePhase, pipeGrips, mouthPoint, muzzleFrom, dartMunition, prefersBlowpipe, PIPE_GRAB } from '../src/ai/blowpipe.js';
import { retune } from '../src/rig/rigTuning.js';
import { gearMunition, HAND_WEAPONS_RIGS } from '../src/ai/gearRigs.js';
import { operatorClips, OperatorFigure, solve, pose0, weaponKit, P, BI, ONCE, LABELS, PIPE_WRIST } from '../src/operator/rig.js';
import { pipeMuzzle } from '../src/operator/blowpipeRig.js';
import { createSimulation } from '../src/sim/createSimulation.js';
import { blowpipeShot, aimArc } from '../src/sim/acts.js';
import { blowDart, stepDarts, applyTip, tipState, stepTips, dartDrag } from '../src/sim/darts.js';
import { hears, LOUDNESS, emitSound } from '../src/ai/perception.js';
import { ACT_NODE, presetTree, knows } from '../src/ai/skills.js';
import { ARCHETYPES } from '../src/ai/archetypes.js';
import { rigEventPresets } from '../src/rig/rigEvents.js';

/* FEAT-239: the ninja's blowpipe: its rig file, the pipe in both hands at the lips, the dart off the muzzle, its tip */

const FILE = JSON.parse(fs.readFileSync(new URL('../public/examples/rigs/blowpipe.rig.json', import.meta.url), 'utf8'));
const RIG = FILE.rigs.blowpipe;

test('the blowpipe\'s numbers are its rig file\'s: times, hold, range (live: a retune moves the release)', () => {
  const tu = RIG.tuning;
  for (const k of ['take', 'raise', 'aim', 'breath', 'blow', 'recover', 'stowAfter', 'length', 'mouth', 'gripR', 'gripL', 'range', 'puffDb']) assert.equal(PIPE[k], tu[`blow.${k}`].value, k);
  const T = pipeTimes();
  assert.ok(Math.abs(T.shot - (PIPE.raise + PIPE.aim + PIPE.breath + PIPE.blow + PIPE.recover)) < 1e-9);
  assert.ok(Math.abs(T.release - (PIPE.raise + PIPE.aim + PIPE.breath + PIPE.blow / 2)) < 1e-9);
  assert.equal(pipePhase(T.release - 0.01).blown, 0);
  assert.equal(pipePhase(T.release + 0.01).blown, 1);
  assert.equal(pipePhase(PIPE.raise + 0.01).raise, 1, 'at the lips after the raise');
  assert.ok(pipePhase(PIPE.raise + PIPE.aim + PIPE.breath - 0.01).breath > 0.95, 'the breath in');
  assert.equal(pipePhase(T.release).puff, 1, 'the puff');
  // (its animation's length in the file is the clip's)
  assert.ok(Math.abs(RIG.animations.find((a) => a.clip === 'blowShot').length - T.shot) < 0.01);
  // a longer breath in the file: the release later by as much
  const table = JSON.parse(JSON.stringify(tu));
  table['blow.breath'].value = 1.2;
  retune(PIPE_REF, table);
  try {
    assert.equal(PIPE.breath, 1.2);
    assert.ok(Math.abs(pipeTimes().release - (PIPE.raise + PIPE.aim + 1.2 + PIPE.blow / 2)) < 1e-9);
  } finally {
    retune(PIPE_REF, tu);
  }
  assert.equal(PIPE.breath, tu['blow.breath'].value);
});

test('the rig file: the object, the dart munition with its tip, the K key and the blowDart signal; a launcher, not an Agent-tab hand weapon', () => {
  assert.equal(RIG.object, 'kit/weapons/blowpipe');
  assert.equal(RIG.gear, 'launcher');
  assert.ok(!HAND_WEAPONS_RIGS.blowpipe);
  const M = gearMunition('dart');
  assert.ok(M && M.weapon === 'blowpipe');
  assert.ok(M.mass >= 0.001 && M.mass <= 0.002, 'a gram or two');
  assert.ok(M.v0 >= 40 && M.v0 <= 60);
  assert.deepEqual(M.tip, { effect: 'sedative', dose: 1, onset: 4, duration: 60 });
  const ev = RIG.events.map((e) => e.when.key ?? e.when.signal);
  assert.deepEqual(ev, ['K', 'blowDart']);
  // (K no other rig's key)
  const dir = new URL('../public/examples/rigs/', import.meta.url);
  for (const f of fs.readdirSync(dir).filter((f) => f.endsWith('.rig.json') && f !== 'blowpipe.rig.json')) assert.ok(!/"key": "K"/.test(fs.readFileSync(new URL(f, dir), 'utf8')), f);
  // (the library's objects: the pipe and the dart)
  for (const id of ['blowpipe', 'blowdart']) assert.ok(fs.existsSync(new URL(`../public/library/objects/kit/weapons/${id}/object.glb`, import.meta.url)), id);
  assert.ok(JSON.stringify(rigEventPresets()).includes('blowpipe'), 'listed with the rig presets');
});

/* ---------------- on the figure (archery.test.js's boxes for meshes) ---------------- */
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

test('the ninja figure: the pipe off his back into both hands, at his lips level on the aim, the hands on the tube; back on his back after', () => {
  assert.ok(operatorClips().blowTake && operatorClips().blowShot, 'the clips');
  assert.ok(ONCE.blowTake && ONCE.blowShot && LABELS.blowShot);
  const fig = new OperatorFigure(assets(), { zones: false, loadout: 'unarmed' });
  fig.carriesPipe = true;
  fig.update(1 / 30);
  const B = fig.bones, pipe = fig.pipe;
  assert.ok(pipe?.userData.pipe, 'a pipe');
  assert.equal(pipe.parent, B.chest, 'on his back');
  const T = pipeTimes(), dt = 1 / 30;
  fig.play('blowTake');
  let t = 0;
  for (; t < PIPE_GRAB * T.take - 2 * dt; t += dt) fig.update(dt);
  assert.equal(pipe.parent, B.chest, 'on his back until the hand closes on it');
  for (; t < T.take - dt; t += dt) fig.update(dt);
  assert.equal(pipe.parent, fig.group, 'in his hands');
  fig.play('blowShot');
  let at = null;
  for (let k = 0; k < Math.round(T.shot / dt) - 1; k++) {
    fig.update(dt);
    const ph = pipePhase(fig.current.time);
    if (ph.raise === 1 && !ph.blown && !at) {
      fig.group.updateMatrixWorld(true);
      const G = pipeGrips();
      const wR = B.handR.getWorldPosition(new THREE.Vector3()), wL = B.handL.getWorldPosition(new THREE.Vector3());
      const tR = new THREE.Vector3(G.R[0] + PIPE_WRIST.R[0], G.R[1] + PIPE_WRIST.R[1], G.R[2] + PIPE_WRIST.R[2]);
      const tL = new THREE.Vector3(G.L[0] + PIPE_WRIST.L[0], G.L[1] + PIPE_WRIST.L[1], G.L[2] + PIPE_WRIST.L[2]);
      at = { mouth: pipe.getWorldPosition(new THREE.Vector3()), muzzle: pipeMuzzle(fig), dR: wR.distanceTo(tR), dL: wL.distanceTo(tL) };
    }
  }
  assert.ok(at, 'raised to the lips');
  const M = new THREE.Vector3(...mouthPoint());
  assert.ok(at.mouth.distanceTo(M) < 0.01, `the mouthpiece at the lips (${at.mouth.distanceTo(M).toFixed(3)} m)`);
  const d = at.muzzle.clone().sub(at.mouth);
  assert.ok(Math.abs(d.length() - PIPE.length) < 0.01, 'the tube its length');
  assert.ok(d.normalize().z > 0.999, 'level along the aim (+z)');
  assert.ok(at.dR < 0.06 && at.dL < 0.06, `both hands on the tube (right ${at.dR.toFixed(3)} m, left ${at.dL.toFixed(3)} m off their targets)`);
  for (let k = 0; k < Math.ceil((PIPE.stowAfter + 0.5) / dt); k++) fig.update(dt);
  assert.equal(pipe.parent, B.chest, 'back on his back');
});

test('the actor\'s act: the pipe taken, the dart off the muzzle along the aim at the munition\'s v0, at the release; nearly silent', () => {
  const sim = createSimulation({ world: { size: [30, 6, 30], h: 0.25, ground: 'concrete' }, weather: { windSpeed: 0 }, objects: [{ type: 'actor', params: { act: 'blowpipe', delay: 0.5, tx: 0, tz: 12, every: 5, dress: 'civilian' }, x: 6, z: 6 }], noFire: true });
  sim.step(sim.dt);
  const m = sim.world.enemies[0];
  const T = pipeTimes();
  const seen = [];
  let t0 = null, shot = null, noise = null;
  for (let k = 0; k < (0.5 + T.take + T.shot + 0.3) / sim.dt; k++) {
    sim.step(sim.dt);
    if (m.anim && seen.at(-1) !== m.anim) seen.push(m.anim);
    if (t0 == null && m.anim === 'blowTake') t0 = sim.world.time - sim.dt;
    if (!shot && m.pipeShot) (shot = { ...m.pipeShot, yaw: m.yaw, p: m.p.slice() }), (noise = (sim.world.noises ?? []).find((n) => n.kind === 'puff'));
  }
  assert.deepEqual(seen.filter((a) => a.startsWith('blow')), ['blowTake', 'blowShot'], seen.join());
  assert.ok(shot, 'a dart');
  assert.ok(Math.abs(shot.time - t0 - (T.take + T.release)) < 0.1, `blown at ${(shot.time - t0).toFixed(2)} s`);
  const M = dartMunition();
  assert.ok(Math.abs(Math.hypot(...shot.v) - M.v0) < 1e-6, 'at v0');
  const mz = muzzleFrom({ p: shot.p, yaw: shot.yaw }, shot.dir);
  assert.ok(Math.hypot(shot.from[0] - mz[0], shot.from[1] - mz[1], shot.from[2] - mz[2]) < 1e-6, 'from the muzzle');
  const lips = muzzleFrom({ p: shot.p, yaw: shot.yaw }, [0, 0, 0]);
  const L = Math.hypot(shot.from[0] - lips[0], shot.from[1] - lips[1], shot.from[2] - lips[2]);
  assert.ok(Math.abs(L - PIPE.length) < 1e-6, 'the tube\'s length from the lips');
  // (along the aim: the target ahead of where he stood)
  const tg = m.actor.target, home = m.actor.home;
  const T3 = [home[0] + tg[2] * Math.sin(m.actor.yaw0) + tg[0] * Math.cos(m.actor.yaw0), 0, home[2] + tg[2] * Math.cos(m.actor.yaw0) - tg[0] * Math.sin(m.actor.yaw0)];
  assert.ok(Math.abs(Math.atan2(shot.v[0], shot.v[2]) - Math.atan2(T3[0] - shot.from[0], T3[2] - shot.from[2])) < 0.01, 'at the target');
  assert.ok(noise && noise.dB <= 35 && noise.loud < 12, `the puff a whisper (${noise?.dB} dB, ${noise?.loud?.toFixed(1)} m)`);
});

function bare() {
  return { world: { time: 0, enemies: [], events: [], noises: [] }, ai: { damage: (h, a) => (h.health -= a) } };
}
const fly = (s, d, until) => {
  for (let k = 0; k < 600 && !until(d); k++) {
    s.world.time += 1 / 120;
    stepDarts(s, 1 / 120);
  }
};

test('the dart\'s flight: its drag slows it (~half by 20 m), it drops; aimed by the arc it reaches 18 m and pricks the man there', () => {
  const s = bare();
  const M = dartMunition();
  const d = blowDart(s, [0, 30, 0], [0, 0, M.v0], { munition: M });
  fly(s, d, (x) => x.p[2] >= 10);
  const at10 = { v: Math.hypot(...d.v), drop: 30 - d.p[1] };
  fly(s, d, (x) => x.p[2] >= 20);
  const v20 = Math.hypot(...d.v);
  assert.ok(at10.drop > 0.03 && at10.drop < 0.4, `dropped ${at10.drop.toFixed(2)} m by 10 m`);
  assert.ok(v20 < 0.7 * M.v0 && v20 > 0.35 * M.v0, `${v20.toFixed(1)} m/s by 20 m`);
  assert.ok(dartDrag(M).A > 0);
  // aimed at a man's chest 18 m off: it reaches him, and its tip is in him
  const s2 = bare();
  const h = { p: [0, 0, 18], health: 100 };
  s2.world.enemies.push(h);
  const from = [0, 1.5, 0];
  blowDart(s2, from, aimArc(from, [0, 1.25, 18], M.v0), { munition: M });
  fly(s2, s2.world.darts[0], () => !s2.world.darts.length);
  assert.ok(h.tips?.length === 1, 'pricked');
  assert.equal(h.tips[0].effect, 'sedative');
  assert.ok(s2.world.events.some((e) => e.type === 'dart'));
});

test('the tip\'s effect: a sedative takes over its onset, he sleeps its duration (held: stunned) then wakes; a poison costs dose × 100 over its duration', () => {
  const s = bare();
  const h = { p: [0, 0, 0], health: 100 };
  applyTip(h, { effect: 'sedative', dose: 1, onset: 4, duration: 60 }, 10);
  assert.equal(tipState(h, 11).asleep, false, 'not yet');
  assert.ok(tipState(h, 12).slow < 1, 'slowed as it takes');
  assert.equal(tipState(h, 14.01).asleep, true, 'asleep after the onset');
  assert.equal(tipState(h, 70).asleep, true, 'through its duration');
  assert.equal(tipState(h, 10 + 64 + 12.1).asleep, false, 'awake once it has worn off');
  stepTips(s, h, 0.1, 15);
  assert.ok(h.asleep && h.stunnedUntil > 15, 'asleep and held');
  stepTips(s, h, 0.1, 90);
  assert.ok(!h.asleep, 'awake');
  // (half a dose in a heavy man: slowed, never asleep)
  const big = { p: [0, 0, 0], kg: 120 };
  applyTip(big, { effect: 'sedative', dose: 0.5, onset: 2, duration: 30 }, 0);
  assert.equal(tipState(big, 10).asleep, false);
  // poison: dose × 100 health over its duration after the onset
  const q = { p: [0, 0, 0], health: 200 };
  applyTip(q, { effect: 'poison', dose: 0.5, onset: 2, duration: 10 }, 0);
  for (let t = 0; t < 14; t += 0.05) stepTips(s, q, 0.05, t);
  assert.ok(Math.abs(q.health - 150) <= 5, `poisoned to ${q.health}`);
});

test('silent: the puff is not heard by a guard 15 m off (a gunshot there is)', () => {
  const s = bare();
  const guard = { p: [0, 0, 15], kind: 'soldier' };
  const d = blowDart(s, [0, 1.5, 0], [0, 0, 50]);
  const puff = s.world.noises.find((n) => n.kind === 'puff');
  assert.ok(puff, 'a puff');
  assert.equal(hears(guard, puff, { rand: () => 0.5 }), null, 'not heard at 15 m');
  assert.ok(hears({ p: [0, 0, 2], kind: 'soldier' }, puff, { rand: () => 0.5 }), 'heard at 2 m');
  const shot = emitSound(s.world, { pos: [0, 1.5, 0], loudness_dB: LOUDNESS.rifle, kind: 'shot' });
  assert.ok(hears(guard, shot, { rand: () => 0.5 }), 'a gunshot is');
  assert.ok(d);
});

test('the ninja learns it; the AI blows a dart at an unaware man from 6 m to the range, not at one who knows he is there', () => {
  assert.equal(ACT_NODE.blowpipe, 'blowpipe');
  assert.ok(ARCHETYPES.ninja.skills.includes('ninja'));
  const tree = presetTree('ninja', 'regular');
  assert.ok(tree.includes('blowpipe'), 'a regular ninja has it');
  assert.ok(knows({ skills: tree }, 'blowpipe'));
  const m = { p: [0, 0, 0], dartsLeft: 6 };
  const h = { p: [0, 0, 12], state: 'patrol' };
  assert.equal(prefersBlowpipe(m, h, 12, 0), true, 'unaware at 12 m');
  assert.equal(prefersBlowpipe(m, h, 4, 0), false, 'too close: the blade');
  assert.equal(prefersBlowpipe(m, h, PIPE.range + 2, 0), false, 'out of range');
  assert.equal(prefersBlowpipe(m, { ...h, alerted: true }, 12, 0), false, 'he knows: the shuriken');
  assert.equal(prefersBlowpipe(m, { ...h, asleep: true }, 12, 0), false, 'asleep already');
  assert.equal(prefersBlowpipe(m, { ...h, darted: -1 }, 12, 0), false, 'a dart in him already');
  assert.equal(prefersBlowpipe({ ...m, dartsLeft: 0 }, h, 12, 0), false, 'no darts');
  assert.ok(blowpipeShot && typeof blowpipeShot === 'function');
});
