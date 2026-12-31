import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { PIPE, PIPE_REF, HOLD, TIP, pipeTimes, pipePhase, lowGrips, lowFrame, backFrame, backHand, PIPE_GRAB, dartMunition } from '../src/ai/blowpipe.js';
import { retune } from '../src/rig/rigTuning.js';
import { operatorClips, OperatorFigure, solve, pose0, weaponKit, P, BI, PIPE_WRIST, REST } from '../src/operator/rig.js';
import { PIPE_OBJECT } from '../src/operator/blowpipeRig.js';
import { wearKitGear } from '../src/operator/kitGear.js';
import { normalizeGear, gearItems, applyGear } from '../src/ai/agentKit.js';
import { ARCHETYPES } from '../src/ai/archetypes.js';
import { FaceAnim, LIFE } from '../src/operator/faceAnim.js';
import { faceShapeWeights } from '../src/operator/faceShapes.js';
import { blowDart, stepDarts, applyTip, tipState, stepTips, stepAllTips, tipPace, playerBody } from '../src/sim/darts.js';
import { DartRenderer, dartFrame, DART_LEN, DART_SINK, DART_OBJECT } from '../src/render/darts.js';
import { dartedNow } from '../src/player/darted.js';
import { createSimulation } from '../src/sim/createSimulation.js';
import { blowpipeShot, aimArc } from '../src/sim/acts.js';
import { hears } from '../src/ai/perception.js';
import { seedSim } from '../src/sim/rng.js';

/* FEAT-240: the blowpipe finished: carried from the start and drawn from its file, the dart drawn, the cheeks' puff, the
   tip's slow read by walking, the player darted, the holds from the rig file, a patrol put to sleep */

const FILE = JSON.parse(fs.readFileSync(new URL('../public/examples/rigs/blowpipe.rig.json', import.meta.url), 'utf8'));
const TU = FILE.rigs.blowpipe.tuning;
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

test('the ninja carries the pipe from the start: his kit preset and his agent file (gear.pipe), its weight, his darts', () => {
  assert.equal(normalizeGear({ pipe: true }).pipe, true);
  assert.equal(normalizeGear({ pipe: 'yes' }), null, 'only true');
  assert.equal(ARCHETYPES.ninja.kit.gear.pipe, true, 'the archetype\'s kit');
  const A = JSON.parse(fs.readFileSync(new URL('../public/examples/agents/ninja.agent.json', import.meta.url), 'utf8'));
  assert.equal(A.agents[0].kit.gear.pipe, true, 'the agent file\'s kit');
  const items = gearItems({ pipe: true });
  assert.ok(items.some(([l, kg]) => /blowpipe/i.test(l) && kg > 0.1 && kg < 0.5), JSON.stringify(items));
  const m = applyGear({}, { gear: { pipe: true } });
  assert.equal(m.carriesPipe, true);
  assert.equal(m.dartsLeft, 6);
});

/* ---------------- on the figure (blowpipe.test.js's boxes for meshes) ---------------- */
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
const wp = (o) => o.getWorldPosition(new THREE.Vector3()).toArray();

test('the pipe on his back from the start (his kit), drawn from its library file: no mesh of its own built in code', () => {
  const fig = new OperatorFigure(assets(), { zones: false, loadout: 'unarmed' });
  wearKitGear(fig, { primary: 'shuriken', gear: { pipe: true } });
  assert.equal(fig.carriesPipe, true);
  fig.update(1 / 30);
  const g = fig.pipe;
  assert.ok(g?.userData.pipe, 'a pipe before any clip');
  assert.equal(g.parent, fig.bones.chest, 'on his back');
  const S = g.userData.pipe;
  assert.ok(S.model, 'its file\'s model in it');
  assert.equal(S.model.name, `object:${PIPE_OBJECT}`);
  const meshes = [];
  g.traverse((m) => m.isMesh && meshes.push(m));
  assert.ok(meshes.length >= 1);
  for (const m of meshes) assert.ok(!(m.geometry instanceof THREE.CylinderGeometry) && !(m.geometry instanceof THREE.TorusGeometry), 'no code-built tube');
  // (the file's tube: 1.35 m along +y from the mouthpiece)
  const box = new THREE.Box3();
  for (const m of meshes) (m.geometry.computeBoundingBox(), box.union(m.geometry.boundingBox));
  assert.ok(Math.abs(box.max.y - box.min.y - 1.35) < 0.02, `${(box.max.y - box.min.y).toFixed(3)} m`);
  // (where it sits on his back: its rig file's hold.backAt, backDir, on the chest bone from its rest)
  const F = backFrame();
  const at = g.position.clone().add(REST.chest).toArray();
  assert.ok(dist(at, F.at) < 1e-6, `the mouthpiece at hold.backAt (${dist(at, F.at).toFixed(3)} m)`);
  assert.ok(new THREE.Vector3(0, 1, 0).applyQuaternion(g.quaternion).distanceTo(new THREE.Vector3(...F.dir)) < 1e-6, 'along hold.backDir');
});

test('the holds are its rig file\'s (hold.*): the hands on the tube held low, the right hand at it over his shoulder as he takes it', () => {
  for (const k of ['lowAt', 'lowDir', 'backAt', 'backDir', 'backReach', 'wristR', 'wristL']) assert.deepEqual(HOLD[k], TU[`hold.${k}`].value, k);
  assert.equal(HOLD.backGrip, TU['hold.backGrip'].value);
  assert.deepEqual(PIPE_WRIST.R, HOLD.wristR);
  for (const k of ['stumbleRate', 'stumbleFor', 'stumblePace', 'fadeFrom']) assert.equal(TIP[k], TU[`tip.${k}`].value, k);
  // the low grips lie on the tube held low
  const L = lowFrame(), G = lowGrips();
  for (const [s, at] of [['R', PIPE.gripR], ['L', PIPE.gripL]]) assert.ok(dist(G[s], [L.at[0] + L.dir[0] * at, L.at[1] + L.dir[1] * at, L.at[2] + L.dir[2] * at]) < 1e-9, s);
  const fig = new OperatorFigure(assets(), { zones: false, loadout: 'unarmed' });
  fig.carriesPipe = true;
  fig.update(1 / 30);
  const dt = 1 / 60, T = pipeTimes(), B = fig.bones;
  fig.play('blowTake');
  let grab = null;
  for (let t = 0; t < T.take - dt; t += dt) {
    fig.update(dt);
    if (!grab && fig.current.time >= PIPE_GRAB * T.take - dt / 2) {
      fig.group.updateMatrixWorld(true);
      grab = dist(wp(B.handR), backHand());
    }
  }
  assert.ok(grab != null && grab < 0.12, `the right wrist at the pipe on his back as it closes (${grab?.toFixed(3)} m off)`);
  // held low after the take: each wrist on its grip (its wrist offset from the grip point on the tube)
  for (let k = 0; k < 6; k++) fig.update(dt);
  fig.group.updateMatrixWorld(true);
  const tR = G.R.map((v, i) => v + HOLD.wristR[i]), tL = G.L.map((v, i) => v + HOLD.wristL[i]);
  const dR = dist(wp(B.handR), tR), dL = dist(wp(B.handL), tL);
  assert.ok(dR < 0.06 && dL < 0.06, `both hands on the tube held low (right ${dR.toFixed(3)} m, left ${dL.toFixed(3)} m)`);
  // and the pipe itself there
  assert.equal(fig.pipe.parent, fig.group);
  assert.ok(dist(wp(fig.pipe), L.at) < 0.03, 'the mouthpiece at hold.lowAt');
  // (live: the file's hold moves the right hand's target)
  const table = JSON.parse(JSON.stringify(TU));
  table['hold.backGrip'].value = 0.8;
  retune(PIPE_REF, table);
  try {
    const F = backFrame();
    assert.ok(dist(backHand(), [F.at[0] + F.dir[0] * 0.8 + HOLD.backReach[0], F.at[1] + F.dir[1] * 0.8 + HOLD.backReach[1], F.at[2] + F.dir[2] * 0.8 + HOLD.backReach[2]]) < 1e-9);
  } finally {
    retune(PIPE_REF, TU);
  }
});

test('the cheeks puffed with the shot: the face\'s puff through the clip, the ICT head\'s cheekPuff, the lips pressed on the sculpted head', () => {
  // the face alone
  const F = new FaceAnim({ seed: 3 });
  F.update(1 / 30, 2);
  const names = ['cheekPuff_L', 'cheekPuff_R', 'mouthPress_L', 'mouthPress_R', 'jawOpen'];
  assert.equal(faceShapeWeights(F, names)[0], 0, 'no puff at rest');
  F.puff = 1;
  F.update(1 / 30, 2);
  const W = faceShapeWeights(F, names);
  assert.ok(W[0] > 0.99 && W[1] > 0.99, 'both cheeks blown out');
  assert.ok(F.T[3] > 0.99, 'the lips pressed (the sculpted head)');
  assert.ok(F.A[3] < -0.3, 'pursed');
  assert.ok(F.A[0] < 0.02, 'the jaw shut');
  // (the ICT head has its shapes: its file names them)
  const head = fs.readFileSync(new URL('../public/library/objects/anatomy/heads/ict-face/head.json', import.meta.url), 'utf8');
  for (const n of Object.keys(LIFE.puff.shapes)) assert.ok(head.includes(`"${n}_L"`) || head.includes(`"${n}"`), n);
  // on the figure: timed with the shot's puff
  const fig = new OperatorFigure(assets(), { zones: false, loadout: 'unarmed' });
  fig.carriesPipe = true;
  fig.update(1 / 30);
  fig.pipeHeldUntil = Infinity;
  fig.play('blowShot');
  const dt = 1 / 120, T = pipeTimes();
  let atRelease = null, before = null;
  for (let t = 0; t < T.shot - dt; t += dt) {
    fig.update(dt);
    const u = fig.current.time;
    if (before == null && u > PIPE.raise + PIPE.aim + 0.05) before = fig.face.puff;
    if (atRelease == null && u >= T.release) atRelease = fig.face.puff;
  }
  assert.equal(before, 0, 'not while he aims');
  assert.ok(atRelease > 0.99, `blown out at the release (${atRelease})`);
  for (let k = 0; k < 30; k++) fig.update(1 / 30);
  assert.equal(fig.face.puff, 0, 'and done after');
});

test('the dart drawn: the library\'s dart, its tip at the dart along its flight; stuck in a man it goes with him', () => {
  const w = { time: 0, darts: [], dartsDone: [] };
  const d = { p: [1, 1.5, 4], v: [0, 0, 50], gone: false };
  const F = dartFrame(d, w);
  assert.ok(dist([F.at[0] + F.dir[0] * DART_LEN, F.at[1] + F.dir[1] * DART_LEN, F.at[2] + F.dir[2] * DART_LEN], d.p) < 1e-9, 'its tip at the dart');
  assert.ok(F.dir[2] > 0.999);
  // a man hit: drawn on him where it went in, its tip a little in
  const s = { world: { time: 0, enemies: [], events: [], noises: [] }, ai: { damage: () => {} } };
  const h = { p: [0, 0, 10], health: 100 };
  s.world.enemies.push(h);
  blowDart(s, [0, 1.3, 0], [0, 0, 50]);
  for (let k = 0; k < 240 && s.world.darts.length; k++) (s.world.time += 1 / 120), stepDarts(s, 1 / 120);
  const hit = s.world.dartsDone.find((x) => x.hit);
  assert.ok(hit?.hit.off, 'the hit kept from his feet');
  const F1 = { ...dartFrame(hit, s.world) };
  F1.at = F1.at.slice();
  h.p = [3, 0, 12];
  const F2 = dartFrame(hit, s.world);
  assert.ok(Math.abs(F2.at[0] - F1.at[0] - 3) < 1e-9 && Math.abs(F2.at[2] - F1.at[2] - 2) < 1e-9, 'it went with him');
  assert.ok(Math.abs(dist(F2.at, [hit.hit.off[0] + 3, hit.hit.off[1], hit.hit.off[2] + 12]) - (DART_LEN - DART_SINK)) < 1e-9);
  // the renderer: a copy of the file's dart for each, in flight and stuck
  const scene = new THREE.Scene();
  const R = new DartRenderer(scene);
  s.world.darts.push(d);
  R.update(s.world);
  assert.equal(R.count, 2);
  const shown = R.group.children.filter((c) => c.visible);
  assert.equal(shown.length, 2);
  assert.equal(shown[0].name, `object:${DART_OBJECT}`);
  let meshes = 0;
  shown[0].traverse((m) => m.isMesh && meshes++);
  assert.ok(meshes >= 1, 'its file\'s meshes');
  s.world.darts.length = 0;
  s.world.dartsDone.length = 0;
  R.update(s.world);
  assert.equal(R.group.children.filter((c) => c.visible).length, 0, 'none left: none drawn');
});

test('the tip\'s slow is read by walking: a darted guard goes by its share, and stumbles now and then', () => {
  // (the stumbles and the patrol's wander drawn from the simulation's stream: seeded, the same every run, WP-SUITEFIX4;
  // unseeded, the two walks' wanders (pauses, turns) differed run to run and about one in three failed)
  seedSim(7);
  const h = { p: [0, 0, 0], moving: true };
  applyTip(h, { effect: 'paralytic', dose: 0.5, onset: 0, duration: 30 }, 0);
  const s = { world: { time: 0, events: [] } };
  let stumbles = 0, paces = 0, n = 0;
  for (let t = 0.05; t < 20; t += 0.05) {
    s.world.time = t;
    stepTips(s, h, 0.05, t);
    if ((h.stumbleUntil ?? -1) > t) paces += tipPace(h, t), n++;
  }
  stumbles = s.world.events.filter((e) => e.type === 'stumble').length;
  assert.ok(Math.abs(h.tipSlow - 0.6) < 1e-9, `slowed to ${h.tipSlow}`);
  assert.ok(stumbles >= 1 && stumbles < 20, `${stumbles} stumbles in 20 s`);
  assert.ok(Math.abs(paces / n - 0.6 * TIP.stumblePace) < 1e-9, 'a stumble: slower still');
  // in the world: a guard on his patrol with a paralytic dart in him covers less ground than without
  const walked = (dart) => {
    seedSim(50); // (each walk from the same point of the stream)
    const sim = createSimulation({ world: { size: [40, 6, 40], h: 0.25, ground: 'concrete' }, weather: { windSpeed: 0 }, objects: [{ type: 'enemy', params: { count: 1, patrol: 'wander' }, x: 20, z: 20 }], noFire: true });
    sim.step(sim.dt);
    const e = sim.world.enemies[0];
    if (dart) applyTip(e, { effect: 'paralytic', dose: 1, onset: 0, duration: 60 }, sim.world.time);
    let d = 0, last = e.p.slice();
    for (let k = 0; k < 12 / sim.dt; k++) {
      sim.step(sim.dt);
      d += Math.hypot(e.p[0] - last[0], e.p[2] - last[2]);
      last = e.p.slice();
    }
    return d;
  };
  const free = walked(false), slowed = walked(true);
  assert.ok(free > 2, `he walks (${free.toFixed(1)} m)`);
  assert.ok(slowed < 0.45 * free, `slowed by the tip (${slowed.toFixed(1)} m against ${free.toFixed(1)} m)`);
});

test('the player darted: slowed and drowsy, the screen fading to black, asleep (no step), then awake; a poison off his health; the HUD says it', () => {
  const s = { world: { time: 0, enemies: [], events: [], noises: [] }, ai: { player: { p: [0, 0, 10] } } };
  blowDart(s, [0, 1.3, 0], [0, 0, 50]);
  for (let k = 0; k < 240 && s.world.darts.length; k++) (s.world.time += 1 / 120), stepDarts(s, 1 / 120), (s.ai.player = { p: [0, 0, 10] });
  const P = s.world.playerDart;
  assert.ok(P?.tips?.length === 1, 'the dart in you (kept on the world: your own object is new each frame)');
  assert.equal(s.world.dartsDone.at(-1).hit.who, 'player');
  const at = (t) => {
    while (s.world.time < t) {
      s.world.time += 0.05;
      stepAllTips(s, 0.05);
    }
    return dartedNow(s.world);
  };
  const t0 = P.tips[0].at, M = dartMunition().tip;
  const a = at(t0 + M.onset * 0.4);
  assert.ok(a.pace < 1 && a.pace > 0, `slowed (${a.pace.toFixed(2)})`);
  assert.match(a.warn, /DROWSY/);
  assert.ok(a.fade < 0.5, 'not dark yet');
  const b = at(t0 + M.onset + 1);
  assert.ok(b.asleep && b.fade === 1 && b.pace === 0, 'asleep: black, no step');
  assert.match(b.warn, /ASLEEP/);
  const c = at(t0 + M.onset + M.duration * 1.25);
  assert.ok(!c.asleep && c.fade < 0.05 && c.pace > 0.95, `awake (fade ${c.fade.toFixed(2)})`);
  let woke = c.woke;
  for (let k = 0; k < 20 && !woke; k++) woke = at(s.world.time + 0.5).woke;
  assert.ok(woke, 'told once you wake');
  assert.equal(dartedNow(s.world).woke, false, 'once');
  // a poison: its bites to take from your health, the HUD says it
  const s2 = { world: { time: 0, enemies: [], events: [] }, ai: {} };
  applyTip(playerBody(s2.world), { effect: 'poison', dose: 0.3, onset: 1, duration: 10 }, 0);
  let taken = 0, warn = null;
  for (let t = 0.05; t < 12; t += 0.05) {
    s2.world.time = t;
    stepAllTips(s2, 0.05);
    const D = dartedNow(s2.world);
    taken += D.bite;
    warn ??= D.warn;
  }
  assert.ok(Math.abs(taken - 30) <= 5, `poisoned of ${taken} health`);
  assert.match(warn, /POISONED/);
});

test('a patrol: the ninja silently puts two guards to sleep; the third, at the given distances, does not hear it', () => {
  // the ninja at (5, 5); guard A 12 m ahead, guard B 11.7 m off to his right, guard C 15 m off the ninja and 7.8 m from B
  const sim = createSimulation({ world: { size: [40, 6, 40], h: 0.25, ground: 'concrete' }, weather: { windSpeed: 0 }, objects: [
    { type: 'actor', params: { act: 'blowpipe', delay: 999, dress: 'civilian' }, x: 5, z: 5 },
    { type: 'enemy', params: { count: 1, patrol: 'wander' }, x: 5, z: 17 },
    { type: 'enemy', params: { count: 1, patrol: 'wander' }, x: 15, z: 11 },
    { type: 'enemy', params: { count: 1, patrol: 'wander' }, x: 20, z: 5 },
  ], noFire: true });
  sim.step(sim.dt);
  const w = sim.world;
  const ninja = w.enemies.find((e) => e.actor);
  const [A, B, C] = w.enemies.filter((e) => !e.actor);
  assert.ok(ninja && A && B && C, 'the ninja and three guards');
  // (the guards stand their ground: each held where he is till the darts are in)
  const hold = () => {
    for (const g of [A, B, C]) if (!g.asleep) (g.goal = g.p.slice()), (g.timer = 999), (g.route = null);
  };
  hold();
  const heard = [];
  const run = (s, until = () => false) => {
    for (let k = 0; k < s / sim.dt && !until(); k++) {
      hold();
      sim.step(sim.dt);
      for (const n of w.noises ?? []) if ((n.kind === 'puff' || n.kind === 'dart') && !heard.includes(n)) heard.push(n);
    }
  };
  const chest = (g) => [g.p[0], g.p[1] + 1.25, g.p[2]];
  assert.ok(Math.abs(dist(ninja.p, C.p) - 15) < 0.6, `C ${dist(ninja.p, C.p).toFixed(1)} m off`);
  blowpipeShot(sim, ninja, chest(A), { target: A });
  run(6, () => !ninja.act && !w.darts?.length && A.tips);
  assert.ok(A.tips?.length, 'A darted');
  blowpipeShot(sim, ninja, chest(B), { target: B });
  run(6, () => !ninja.act && !w.darts?.length && B.tips);
  assert.ok(B.tips?.length, 'B darted');
  run(dartMunition().tip.onset + 1.5);
  assert.ok(A.asleep && B.asleep, 'both asleep');
  assert.ok(!C.asleep && !C.dead);
  // the third heard none of it: two puffs and two pricks, none loud enough at his distance
  assert.ok(heard.filter((n) => n.kind === 'puff').length === 2 && heard.filter((n) => n.kind === 'dart').length === 2, heard.map((n) => n.kind).join());
  for (const n of heard) assert.equal(hears(C, n, { rand: () => 0.5 }), null, `${n.kind} not heard by C`);
  assert.ok(!C.alerted && C.state !== 'investigate', `C on his patrol (${C.state})`);
  assert.ok(aimArc && dist(A.p, B.p) > 5);
});
