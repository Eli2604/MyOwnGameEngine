// AAA-23 stage 3 (WP-ANIM3): leaning on a wall or a railing beside him, holding a ladder's rungs or its hand ropes,
// the player's hands through the same hook, paws turned to the ground, the foot lock's reach measured against the
// slope, and the Graphics setting that turns the ground and hand IK off and on.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { findLean, leanOn, ladderGrip, touchLadder, liveTouch, HAND_CONTACT_RULES } from '../src/sim/handContacts.js';
import { pawTurn, groundParted, partedLimits } from '../src/rig/beastGround.js';
import { lockReach, MOTION_RULES } from '../src/operator/motionMatch.js';
import { setGroundIKSetting, groundIKNow, GROUND_IK_RULES } from '../src/operator/groundIK.js';
import { BODY_IK, load, defaults } from '../src/ui/settings.js';
import { World } from '../src/sim/world.js';
import { MAT } from '../src/sim/materials.js';

const L = HAND_CONTACT_RULES.lean, G = HAND_CONTACT_RULES.ladder;

/** A 5 cm voxel world: a floor at 1 m, and what fill(x, y, z) says is solid over it (wood). */
function world(fill) {
  const w = new World({ size: [4, 3, 4], h: 0.05 });
  const h = w.h;
  const put = (x, y, z, m) => w.setVoxel(w.idx(Math.floor(x / h), Math.floor(y / h), Math.floor(z / h)), MAT[m]);
  for (let x = h / 2; x < 4; x += h)
    for (let z = h / 2; z < 4; z += h)
      for (let y = h / 2; y < 3; y += h) {
        if (y < 1) put(x, y, z, 'soil');
        else if (fill(x, y, z)) put(x, y, z, 'wood');
      }
  w.rebuildLists();
  w.updateDerived();
  w.time = 7;
  return w;
}

test('leaning on a wall beside him: his left hand flat on its face at the rules\' height, the normal towards him', () => {
  // (a wall from x = 2.4 on (his left at yaw 0 is +x), full height)
  const w = world((x) => x >= 2.4);
  const e = { p: [2, 1, 2], yaw: 0 };
  const s = findLean(w, e);
  assert.ok(s, 'the wall found');
  assert.equal(s.kind, 'wall');
  assert.equal(s.hands.length, 1);
  const H = s.hands[0];
  assert.equal(H.s, 'L', 'the hand on its side: his left');
  assert.ok(Math.abs(H.n[0] + 1) < 1e-9 && Math.abs(H.n[1]) < 1e-9 && Math.abs(H.n[2]) < 1e-9, 'its normal towards him');
  assert.ok(Math.abs(H.p[1] - (1 + L.wallY)) < 1e-9, 'at the rules\' height');
  assert.ok(Math.abs(H.p[0] - (2.4 - L.faceOff)) < 0.03, `on its face (${H.p[0].toFixed(3)})`);
  // (the hook: set on him, held while set again, let go by itself)
  const S = leanOn(w, e);
  assert.equal(S.kind, 'wall');
  assert.equal(e.handTouch.L.kind, 'wall');
  assert.equal(e.leanSpot, S, 'found once a place');
  assert.equal(leanOn(w, e), S, 'not looked for again where he stands');
  assert.equal(liveTouch(e, 7 + 1), null, 'not set again: let go');
});

test('leaning on a railing ahead: both hands on its top, railApart apart; one beside him: that side\'s hand', () => {
  // (a rail 1.05 m high, 10 cm deep, at z 2.4 … 2.5: ahead of him at yaw 0)
  const w = world((x, y, z) => z >= 2.4 && z < 2.5 && y < 2.05);
  const e = { p: [2, 1, 2], yaw: 0 };
  const s = findLean(w, e);
  assert.ok(s && s.kind === 'rail', 'the railing found');
  assert.equal(s.hands.length, 2, 'ahead: both hands');
  for (const H of s.hands) {
    assert.ok(Math.abs(H.p[1] - 2.05) < 0.01, `on its top (${H.p[1].toFixed(3)})`);
    assert.deepEqual(H.n, [0, 1, 0]);
  }
  const [a, b] = s.hands;
  assert.ok(Math.abs(Math.hypot(a.p[0] - b.p[0], a.p[2] - b.p[2]) - L.railApart) < 1e-6, 'railApart apart');
  assert.ok(a.s === 'L' && a.p[0] > b.p[0], 'the left hand to his left (+x at yaw 0)');
  // (turned so it is on his right)
  const e2 = { p: [2, 1, 2], yaw: Math.PI / 2 }; // (facing +x: +z on his right)
  const s2 = findLean(w, e2);
  assert.ok(s2 && s2.kind === 'rail' && s2.hands.length === 1 && s2.hands[0].s === 'R', 'beside him on his right: his right hand');
  // (nothing within reach: none; a wall too far: none)
  assert.equal(findLean(world(() => false), e), null, 'nothing there');
  assert.equal(findLean(world((x) => x >= 2 + L.to + 0.2), e), null, 'a wall out of reach');
});

test('a steep ladder by its rungs: on its rung grid, a rung apart by turns, inside its sides, the left hand to his left', () => {
  const Ld = { foot: [0, 0, 0], top: [0.3, 3, 0], width: 0.5 };
  const fwd = [1, 0]; // (facing it: up it along +x)
  let prev = null, swaps = 0;
  for (let y = 0; y <= 1.5; y += 0.05) {
    const g = ladderGrip(Ld, [0.3 * (y / 3), y, 0], fwd);
    for (const s of ['L', 'R']) {
      const c = g[s];
      assert.equal(c.kind, 'rung');
      const k = c.p[1] / G.step;
      assert.ok(Math.abs(k - Math.round(k)) < 1e-6, `${s} on a rung (${c.p[1].toFixed(3)})`);
      assert.ok(Math.abs(c.p[1] - (y + G.reach)) <= G.step * 1.6, `${s} about reach over his feet`);
      assert.ok(Math.abs(Math.abs(c.p[2]) - (0.25 - G.inset)) < 1e-9, `${s} inset in from its side`);
      assert.ok(Math.abs(c.p[0] - 0.3 * (c.p[1] / 3)) < 1e-9, `${s} on the ladder's line`);
      assert.ok(c.n[0] < 0 && c.n[1] > 0, 'the rung\'s face towards him');
    }
    assert.ok(Math.abs(g.L.p[1] - g.R.p[1] - (g.L.p[1] > g.R.p[1] ? G.step : -G.step)) < 1e-6, 'a rung apart');
    // (facing +x his left is −z… at yaw atan2(1, 0): fwd (1, 0), his left (0, −1))
    assert.ok(g.L.p[2] < 0 && g.R.p[2] > 0, 'the left hand on his left');
    const up = g.L.p[1] > g.R.p[1];
    if (prev != null && up !== prev) swaps++;
    prev = up;
  }
  assert.ok(swaps >= 4, `hand over hand as he climbs (${swaps} turns)`);
});

test('a companion ladder by its hand ropes: outside its sides, ropeY over its treads, a little ahead; down it facing the way he goes', () => {
  const Ld = { foot: [0, 0, 0], top: [2, 2, 0], width: 0.7 }; // (45°: a ship's companion ladder)
  const g = ladderGrip(Ld, [1, 1, 0], [1, 0]);
  for (const s of ['L', 'R']) {
    const c = g[s];
    assert.equal(c.kind, 'rail', 'its hand rope: closed round it');
    assert.ok(Math.abs(Math.abs(c.p[2]) - (0.35 + G.ropeOut)) < 1e-9, 'outside its side');
    const u = 1 + G.ropeAhead;
    assert.ok(Math.abs(c.p[0] - u) < 1e-9 && Math.abs(c.p[1] - (u + G.ropeY)) < 1e-9, `ropeY over the tread ropeAhead ahead (${c.p.map((v) => v.toFixed(2))})`);
  }
  assert.ok(g.L.p[2] < 0, 'up it: his left on −z');
  const d = ladderGrip(Ld, [1, 1, 0], [-1, 0]);
  assert.ok(d.L.p[2] > 0, 'down it facing the way he goes: his left on +z');
  // (on him, world: both hands set)
  const e = { p: [1, 1, 0], yaw: Math.PI / 2 };
  touchLadder({ time: 3 }, e, Ld);
  assert.ok(e.handTouch.L && e.handTouch.R && e.handTouch.L.until === 3 + G.hold, 'both hands held');
});

test('the foot lock\'s reach against the slope: the hip lowered and the held foot on the ground, the level floor\'s with none', () => {
  const hip = new THREE.Vector3(0, 0.95, 0), P = new THREE.Vector3(0, 0.1, -0.35), F = new THREE.Vector3(0, 0.1, -0.3);
  const flat = lockReach(hip, P, F, null);
  assert.ok(Math.abs(flat.dP - hip.distanceTo(P)) < 1e-12 && Math.abs(flat.dClip - hip.distanceTo(F)) < 1e-12, 'no ground: the level floor\'s');
  // (up a steep slope: the foot behind him on lower ground (o −0.2), the hips lowered by 0.12 for it)
  const g = { w: 1, dh: -0.12, L: { o: -0.2 }, R: { o: 0.15 } };
  const r = lockReach(hip, P, F, g, 'L');
  const want = new THREE.Vector3(0, 0.83, 0).distanceTo(new THREE.Vector3(0, -0.1, -0.35));
  assert.ok(Math.abs(r.dP - want) < 1e-9, `the hip at its lowered place, the foot on the ground there (${r.dP.toFixed(3)} m)`);
  // (the ahead foot, uphill: shorter than the level floor's measure, so it is not let go too early)
  const ra = lockReach(hip, P, F, g, 'R');
  assert.ok(ra.dP < flat.dP, `the uphill foot nearer than the level floor said (${ra.dP.toFixed(3)} < ${flat.dP.toFixed(3)})`);
  // (half on: the ground's height weighed in)
  const h = lockReach(hip, P, F, { ...g, w: 0.5 }, 'L');
  assert.ok(h.dP > flat.dP - 1 && Math.abs(h.dP - r.dP) > 1e-6, 'weighed in while it eases on');
  assert.equal(MOTION_RULES.footLock.onSlope, true, 'on in the rules');
});

/** A leg of parts: a lower part with its shin and its paw (two meshes, the paw the lower), under a top part. */
function partLeg() {
  const root = new THREE.Group();
  const top = new THREE.Group();
  top.position.set(0, 0.5, 0);
  root.add(top);
  const low = new THREE.Group();
  low.position.set(0, -0.25, 0);
  top.add(low);
  const shin = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.2, 0.04));
  shin.position.set(0, -0.1, 0);
  const paw = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.03, 0.08));
  paw.position.set(0, -0.215, 0.015);
  low.add(shin, paw);
  root.updateMatrixWorld(true);
  return { root, top, low, shin, paw };
}

test('a paw turned to the ground about its sole, within its range; at rest where it is off', () => {
  const { root, paw } = partLeg();
  // (its range the house cat's own rig file's, beside its paw's joint: WP-ANIM3 round 295; the rules keep when it turns)
  const PW = { ...GROUND_IK_RULES.parted.paw, ...partedLimits('cat').LF.paw };
  assert.ok(PW?.enabled && PW.pitch && PW.roll, 'the cat\'s paw\'s range');
  const sole = new THREE.Vector3(0, -0.23, 0.015);
  paw.userData.gikRest = { q: paw.quaternion.clone(), p: paw.position.clone(), sole: sole.clone() };
  const Qc = paw.getWorldQuaternion(new THREE.Quaternion());
  // (the paw's own point at its sole's middle: where it is in the paw)
  const inPaw = sole.clone().sub(paw.position);
  const solePt = () => paw.localToWorld(inPaw.clone());
  const before = solePt();
  // (a slope rising ahead by 0.3 rad: its normal leans back, −z)
  const a = 0.3;
  const n = new THREE.Vector3(0, Math.cos(a), -Math.sin(a));
  const [px, rz] = pawTurn(paw, Qc, n, 1, PW);
  root.updateMatrixWorld(true);
  const up = new THREE.Vector3(0, 1, 0).applyQuaternion(paw.getWorldQuaternion(new THREE.Quaternion()));
  assert.ok(up.angleTo(n) < 1e-4, `its sole square to the ground (${up.angleTo(n).toFixed(5)} rad off)`);
  assert.ok(Math.abs(px - -a) < 1e-4 && Math.abs(rz) < 1e-4, `pitched by the slope (${px.toFixed(3)}, ${rz.toFixed(3)})`);
  assert.ok(solePt().distanceTo(before) < 1e-9, 'about its sole\'s middle');
  // (too steep: held at the range's end)
  const b = 1.2;
  const [px2] = pawTurn(paw, Qc, new THREE.Vector3(0, Math.cos(b), -Math.sin(b)), 1, PW);
  assert.ok(Math.abs(px2 - PW.pitch[0]) < 1e-9, `held within its range (${px2.toFixed(3)})`);
  // (off: back at its rest)
  assert.deepEqual(pawTurn(paw, Qc, n, 0, PW), [0, 0]);
  assert.ok(paw.quaternion.angleTo(paw.userData.gikRest.q) < 1e-9 && paw.position.distanceTo(paw.userData.gikRest.p) < 1e-12, 'its rest');
});

test('groundParted leaves a figure without four legs alone (the setting no longer decides the feet: WP-ANIM3, round 295)', () => {
  setGroundIKSetting('off');
  const F = { legs: {}, body: new THREE.Group(), root: new THREE.Group(), kind: 'feline' };
  const probe = () => ({ y: 0.1, n: [0, 1, 0], kind: 'ground' });
  assert.equal(groundParted(F, {}, probe, 1 / 60, true), false, 'off: the clip as it is');
  setGroundIKSetting('auto');
});

test('the Graphics setting: Feet and hands, auto by default, kept as one of auto, on, off', () => {
  assert.deepEqual(BODY_IK, ['auto', 'on', 'off']);
  assert.equal(defaults().graphics.bodyIK, 'auto', 'auto: where it is on now (medium and up)');
  const stored = (g) => ({ getItem: () => JSON.stringify({ v: 1, graphics: g }) });
  assert.equal(load(stored({ bodyIK: 'off' })).graphics.bodyIK, 'off', 'kept');
  assert.equal(load(stored({ bodyIK: 'sideways' })).graphics.bodyIK, 'auto', 'a bad value: auto');
  assert.equal(load(stored({})).graphics.bodyIK, 'auto', 'none saved yet: auto');
  setGroundIKSetting('off');
  assert.equal(groundIKNow(GROUND_IK_RULES, { name: 'ultra' }), false, 'off: not even on ultra');
  setGroundIKSetting('on');
  assert.equal(groundIKNow(GROUND_IK_RULES, { name: 'low' }), true, 'on: on low too');
  setGroundIKSetting('auto');
  assert.equal(groundIKNow(GROUND_IK_RULES, { name: 'medium' }), true);
  assert.equal(groundIKNow(GROUND_IK_RULES, { name: 'low' }), false, 'auto: the tier\'s');
});
