import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { operatorClips, OperatorFigure, solve, pose0, weaponKit } from '../src/operator/rig.js';
import { EnemyRenderer, restPose, SIT_HIPS } from '../src/render/enemies.js';
import { createSimulation } from '../src/sim/createSimulation.js';
import { defaultWeather } from '../src/sim/weather.js';
import { seatNear, sit } from '../src/sim/acts.js';

/**
 * A man on a seat body or in a bed body drawn sitting or lying (the report: the men on the armchair
 * and the sofa drawn standing on them, rifles up): the posed figure as it is drawn, the sculpted one
 * (its clip sitChair / sleep at his root) and the plain one the renderer draws until the sculpted
 * figures have loaded (render/enemies.js restPose): his hips at the seat's height, his knees forward
 * of them towards the seat's front, his feet on the floor; in bed his hips on the mattress, lying
 * along it.
 */

/** The sculpted operator in node: its skeleton and clips on stand-in meshes (as test/carSeat.test.js). */
function operator() {
  const geo = () => new THREE.BoxGeometry(0.05, 0.05, 0.05);
  const mat = new THREE.MeshStandardMaterial();
  const sl = solve(Object.assign(pose0(), { sling: 1 })), sl2 = solve(Object.assign(pose0(), { sling2: 1 }));
  const A = Object.assign({
    person: [geo()], carrier: geo(), sling: geo(), rifle: geo(), mag: geo(), helmet: geo(), pack: geo(), secondary: geo(), antenna: geo(), mic: geo(), foam: geo(),
    cords: [], black: mat, grenade: geo(), grenadeFuse: geo(), grenadeMat: mat, flashTex: null, drone: new THREE.Group(), goggles: new THREE.Group(), ctrl: new THREE.Group(),
    slungPos: sl.weaponPos, slungQ: sl.weapon, slung2Pos: sl2.weaponPos, slung2Q: sl2.weapon, clips: operatorClips(),
  }, weaponKit());
  const f = new OperatorFigure(A, { zones: false, loadout: 'rifle' });
  f.play('idle');
  return f;
}
const v = new THREE.Vector3();
const room = (objects) => createSimulation({ world: { size: [6, 3, 6], h: 0.1, ground: 'concrete' }, weather: { ...defaultWeather(), windSpeed: 0 }, noFire: true, objects });

/** A man sat down on a sofa body by the sit act (sim/acts.js): his record, the seat. */
function seated() {
  const sim = room([{ type: 'furniturePiece', params: { kind: 'sofa' }, x: 3, z: 2.5, y: 'auto', rotation: 30 }, { type: 'actor', params: { act: 'sit', delay: 999 }, x: 3, z: 4.6 }]);
  const w = sim.world, e = w.enemies[0];
  const s = seatNear(w, e.p, 5);
  sit(sim, e, s);
  for (let k = 0; k < 12 / sim.dt; k++) sim.step(sim.dt);
  assert.equal(e.seated, s, 'he sits on the sofa');
  return { e, s, floor: w.furniture[0].body.aabb[1] };
}

/** His hips, knees and feet, his head (world) and the checks: hips at the seat, knees forward, feet down. */
function checkSitting(name, pts, s, floor) {
  const f = s.facing;
  assert.ok(Math.abs(pts.hips[1] - s.p[1]) < 0.08, `${name}: his hips at the seat (${pts.hips[1].toFixed(2)} for ${s.p[1].toFixed(2)})`);
  for (const k of ['kneeL', 'kneeR']) {
    const fwd = (pts[k][0] - pts.hips[0]) * f[0] + (pts[k][2] - pts.hips[2]) * f[2];
    assert.ok(fwd > 0.25, `${name}: his ${k} forward of his hips (${fwd.toFixed(2)} m)`);
    assert.ok(Math.abs(pts[k][1] - pts.hips[1]) < 0.15, `${name}: his thigh level (${k} at ${pts[k][1].toFixed(2)})`);
  }
  for (const k of ['footL', 'footR']) assert.ok(pts[k][1] - floor < 0.15, `${name}: his ${k} on the floor (${(pts[k][1] - floor).toFixed(2)} over it)`);
  assert.ok(pts.head[1] > s.p[1] + 0.45, `${name}: his head up over the seat`);
}

test('a man on a sofa body is drawn sitting: the sculpted figure and the plain one, hips on the seat, knees forward', () => {
  const { e, s, floor } = seated();
  assert.equal(restPose(e), 'sit');
  // the sculpted figure (render/enemies.js driveOperator: the actor's clip, at his root, turned by his yaw)
  const F = operator();
  F.group.position.set(...e.p);
  F.group.rotation.set(0, e.yaw, 0);
  F.play(e.anim, { fade: 0 });
  for (let k = 0; k < 20; k++) F.update(1 / 30);
  F.group.updateMatrixWorld(true);
  const at = (b) => F.bones[b].getWorldPosition(v).toArray();
  checkSitting('sculpted', { hips: at('hips'), kneeL: at('shinL'), kneeR: at('shinR'), footL: at('footL'), footR: at('footR'), head: at('head') }, s, floor);
  // the plain figure (before the sculpted ones load: render/enemies.js update)
  const R = new EnemyRenderer(new THREE.Scene(), null);
  R.update({ enemies: [e], time: 0 }, 0);
  const P = R.figures[0];
  P.g.updateMatrixWorld(true);
  const w = (o) => o.getWorldPosition(v).toArray();
  checkSitting('plain', { hips: w(P.hips), kneeL: w(P.legL.lower), kneeR: w(P.legR.lower), footL: w(P.legL.foot), footR: w(P.legR.foot), head: w(P.head) }, s, floor);
  assert.ok(Math.abs(SIT_HIPS - 0.47) < 1e-9);
});

test('a resident asleep on a bed body is drawn lying on it, along it', async () => {
  const { onFurniture } = await import('../src/world/life/life.js');
  const sim = room([{ type: 'furniturePiece', params: { kind: 'bed' }, x: 3, z: 3, y: 'auto', rotation: 90 }]);
  const w = sim.world, bed = w.furniture[0];
  const e = { p: [bed.body.pos[0] + 0.4, bed.body.aabb[1] + 0.45, bed.body.pos[2]], anim: 'sleep', yaw: 0 };
  onFurniture(w, e, false);
  assert.equal(e.furnSpot, bed.bedSpot);
  assert.equal(restPose(e), 'lie');
  const top = bed.body.aabb[1] + 0.58;
  const along = [Math.sin(e.yaw), Math.cos(e.yaw)];
  const check = (name, hips, head, foot) => {
    assert.ok(Math.abs(hips[1] - top) < 0.2, `${name}: his hips on the mattress (${hips[1].toFixed(2)}, its top ${top.toFixed(2)})`);
    assert.ok(Math.abs(head[1] - foot[1]) < 0.3, `${name}: lying (head ${head[1].toFixed(2)}, feet ${foot[1].toFixed(2)})`);
    const len = (head[0] - foot[0]) * -along[0] + (head[2] - foot[2]) * -along[1];
    assert.ok(len > 1.2, `${name}: along the bed, his head at its head (${len.toFixed(2)} m)`);
    for (const p of [hips, head, foot]) {
      const l = bed.body.toLocal(p, [0, 0, 0]);
      assert.ok(Math.abs(l[0] - bed.body.shapeOffset[0]) < 0.9 && Math.abs(l[2] - bed.body.shapeOffset[2]) < 1.15, `${name}: on the bed, not off it`);
    }
  };
  const F = operator();
  F.group.position.set(...e.p);
  F.group.rotation.set(0, e.yaw, 0);
  F.play('sleep', { fade: 0 });
  for (let k = 0; k < 20; k++) F.update(1 / 30);
  F.group.updateMatrixWorld(true);
  const at = (b) => F.bones[b].getWorldPosition(v).toArray();
  check('sculpted', at('hips'), at('head'), at('footL'));
  const R = new EnemyRenderer(new THREE.Scene(), null);
  R.update({ enemies: [e], time: 0 }, 0);
  const P = R.figures[0];
  P.g.updateMatrixWorld(true);
  const wp = (o) => o.getWorldPosition(v).toArray();
  check('plain', wp(P.hips), wp(P.head), wp(P.legL.foot));
});
