// AAA-23 (WP-REACH): hand holds tagged in objects' data and the idle acts that use the reach hook: leaning on a railing
// (both hands on its top), a ladder held by its sides at the chest, the hands kept on through the body's sway, let go
// smoothly at the end, within the arms' ranges; a sailor at the frigate's rail; the hands by the figure's rung (on close
// by, off far off), not by a Graphics setting.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { REST, BONES } from '../src/operator/rig.js';
import { handReach, palmPoint, handsOnRung, HAND_REACH_RULES } from '../src/operator/handReach.js';
import { setGroundIKSetting } from '../src/operator/groundIK.js';
import { jointReport } from '../src/operator/jointLimits.js';
import { liveTouch } from '../src/sim/handContacts.js';
import { holdsOf, placeHolds, findHold, idleGrip, idleReach, endIdle, nearestOn, IDLE_RULES } from '../src/sim/handHolds.js';
import { stepActors, IDLE_ACTS } from '../src/sim/acts.js';
import { Frigate } from '../src/vehicles/ship/frigateSim.js';
import { Crew, IDLE_POSE, frigateHolds } from '../src/ai/crews/crew.js';

const KEEP = /^(root|hips|spine|chest|neck|head|upperArm|foreArm|hand|thigh|shin|foot)[LR]?$/;
const V = (p) => new THREE.Vector3(p[0], p[1], p[2]);

/** A person's skeleton in the rest pose (his arms hanging), the clip a reset to it (test/handReach.test.js's). */
function person(x = 0, y = 0, z = 0, yaw = 0, shown = 'idle') {
  const group = new THREE.Group(), bones = {};
  for (const [name, parent] of BONES) {
    if (!KEEP.test(name) || (parent && !bones[parent])) continue;
    const b = new THREE.Bone();
    b.name = name;
    b.position.copy(REST[name]).sub(parent ? REST[parent] : new THREE.Vector3());
    bones[name] = b;
    (parent ? bones[parent] : group).add(b);
  }
  group.position.set(x, y, z);
  group.rotation.y = yaw;
  const f = { group, bones, shown, motionNear: true, bent: [] };
  f.clip = () => {
    for (const [name, parent] of BONES) {
      const b = bones[name];
      if (!b) continue;
      b.quaternion.identity();
      b.position.copy(REST[name]).sub(parent ? REST[parent] : new THREE.Vector3());
    }
    f.bent.length = 0;
    f.ikHand = null;
    group.updateMatrixWorld(true);
  };
  return f;
}
const inRange = (f, sides = ['L', 'R']) => {
  const J = jointReport(f.bones);
  for (const s of sides) {
    assert.ok(J['elbow' + s].over < 0.5, `elbow ${s} within its range (${J['elbow' + s].over.toFixed(1)}° over)`);
    assert.ok(J['wrist' + s].over < 0.5 && J['wrist' + s].twistOver < 0.5, `wrist ${s} within its range`);
    assert.ok(J['shoulder' + s].over < 0.5 && J['shoulder' + s].twistOver < 0.5, `shoulder ${s} within its range`);
  }
};

/**
 * An idle act played for `secs` at 60 fps: the act set again each step (w.time on), the figure's clip reset each frame
 * and his body swaying (his breath: the hips up and down, a shift from foot to foot), the hook after it. each(i, f).
 */
function play(w, e, act, holds, f, secs, each = null) {
  const dt = 1 / 60;
  for (let i = 0; i < secs * 60; i++) {
    w.time += dt;
    idleReach(w, e, act, { holds });
    f.clip();
    f.bones.hips.position.y += Math.sin(w.time * 1.6) * 0.012;
    f.bones.hips.position.x += Math.sin(w.time * 0.4) * 0.02;
    f.group.updateMatrixWorld(true);
    f.handTouch = liveTouch(e, w.time);
    handReach(f, dt);
    f.group.updateMatrixWorld(true);
    each?.(i, f);
  }
}

const RAIL = { kind: 'rail', a: [-1.5, 1.05, 0.4], b: [1.5, 1.05, 0.4], n: [0, 1, 0] };

test('a man by a rail leans on it: both palms within 2 cm of its top through a few seconds of idle, his arms in range', () => {
  setGroundIKSetting('auto');
  const w = { time: 0 };
  const e = { p: [0.1, 0, 0], yaw: 0 };
  const S = idleReach(w, e, 'railLean', { holds: [RAIL], face: true });
  assert.ok(S && S.act === 'railLean' && S.H === RAIL, 'the rail found');
  assert.ok(e.handTouch.L && e.handTouch.R, 'both hands on it');
  assert.ok(e.handTouch.L.p[0] > e.handTouch.R.p[0], 'the left hand to his left (+x at yaw 0)');
  assert.ok(Math.abs(e.handTouch.L.p[0] - e.handTouch.R.p[0] - IDLE_RULES.railApart) < 1e-9, 'railApart apart');
  const f = person(e.p[0], e.p[1], e.p[2], e.yaw);
  let worst = 0;
  play(w, e, 'railLean', [RAIL], f, 3, (i) => {
    if (i < 40) return; // (eased on first)
    for (const s of ['L', 'R']) {
      const c = e.handTouch[s];
      worst = Math.max(worst, palmPoint(f, s).distanceTo(V(c.p)));
    }
  });
  assert.ok(worst < 0.02, `the palms at most ${(worst * 100).toFixed(2)} cm off the rail while he sways`);
  assert.equal(f.ikHand?.L, HAND_REACH_RULES.kinds.rail.hand, 'the fingers closed round it');
  inRange(f);
});

test('a ladder held: both hands round its sides at his chest, within 2 cm, in range', () => {
  const H = { kind: 'ladder', a: [0, 0, 0.3], b: [0, 3, 0.3], width: 0.45 };
  const w = { time: 0 };
  const e = { p: [0, 0, 0], yaw: 0 };
  const S = idleReach(w, e, 'ladderHold', { holds: [H] });
  assert.ok(S && S.act === 'ladderHold');
  for (const s of ['L', 'R']) {
    const c = e.handTouch[s];
    assert.equal(c.kind, 'stile');
    assert.ok(Math.abs(c.p[1] - IDLE_RULES.ladderY) < 1e-9, `${s} at his chest`);
    assert.ok(Math.abs(Math.abs(c.p[0]) - H.width / 2) < 1e-9 && Math.abs(c.p[2] - 0.3) < 1e-9, `${s} on its side`);
    assert.ok(c.n[2] < -0.99, 'the palm to the ladder');
  }
  assert.ok(e.handTouch.L.p[0] > 0, 'his left hand on the side to his left');
  const f = person();
  let worst = 0;
  play(w, e, 'ladderHold', [H], f, 2, (i) => {
    if (i < 40) return;
    for (const s of ['L', 'R']) worst = Math.max(worst, palmPoint(f, s).distanceTo(V(e.handTouch[s].p)));
  });
  assert.ok(worst < 0.02, `the palms at most ${(worst * 100).toFixed(2)} cm off its sides`);
  inRange(f);
});

test('the act over: let go, the hands eased back to the clip\'s without a jump', () => {
  const w = { time: 0 };
  const e = { p: [0.1, 0, 0], yaw: 0 };
  const f = person(e.p[0], 0, 0, 0);
  play(w, e, 'railLean', [RAIL], f, 1);
  f.clip();
  const clipL = f.bones.handL.getWorldPosition(new THREE.Vector3());
  endIdle(w, e);
  assert.equal(liveTouch(e, w.time), null, 'let go at once');
  assert.equal(e.idleHold, null);
  let last = null, jump = 0;
  const out = HAND_REACH_RULES.kinds.rail.out;
  for (let i = 0; i < (out + 0.2) * 60; i++) {
    w.time += 1 / 60;
    f.clip();
    f.handTouch = liveTouch(e, w.time);
    handReach(f, 1 / 60);
    f.group.updateMatrixWorld(true);
    const h = f.bones.handL.getWorldPosition(new THREE.Vector3());
    if (last) jump = Math.max(jump, h.distanceTo(last));
    last = h;
  }
  assert.ok(jump < 0.03, `eased off (the most a frame: ${(jump * 100).toFixed(2)} cm)`);
  assert.ok(last.distanceTo(clipL) < 1e-6, 'back to the clip\'s');
});

test('never past his arm: a rail out of reach (in the finding\'s range, not his arm\'s) gets no hand', () => {
  const far = { kind: 'rail', a: [-1, 1.05, 0.85], b: [1, 1.05, 0.85], n: [0, 1, 0] };
  const e = { p: [0, 0, 0], yaw: 0 };
  assert.ok(findHold([far], e, ['rail']), 'found (within idle.find)');
  assert.equal(idleGrip(far, 'railLean', e.p, 0), null, 'but no hand reaches it');
  assert.equal(idleReach({ time: 0 }, e, 'railLean', { holds: [far] }), null);
  assert.equal(e.handTouch ?? null, null);
  // (too high or too low for a rail: not found)
  assert.equal(findHold([{ ...RAIL, a: [-1, 1.9, 0.4], b: [1, 1.9, 0.4] }], e, ['rail']), null);
  // (a hold with an out side: from the other side not found)
  assert.equal(findHold([{ ...RAIL, out: [0, 0, 1] }], e, ['rail']), null);
  assert.ok(findHold([{ ...RAIL, out: [0, 0, -1] }], e, ['rail']));
});

test('a library object\'s holds: the fence\'s rail tagged in its entry, placed with it, found by a man beside it', () => {
  const E = JSON.parse(readFileSync(new URL('../public/library/objects/buildings/parts/fence/entry.json', import.meta.url), 'utf8'));
  const holds = holdsOf(E, 1);
  assert.equal(holds.length, 1);
  assert.equal(holds[0].kind, 'rail');
  for (const id of ['furniture/dining-table', 'furniture/desk']) {
    const T = JSON.parse(readFileSync(new URL(`../public/library/objects/${id}/entry.json`, import.meta.url), 'utf8'));
    assert.ok(holdsOf(T).every((H) => H.kind === 'table' && H.out), `${id}: its edges`);
  }
  // (placed at (10, 0, 20) turned 90° about y: its x along the world's −z)
  const w = {};
  const toWorld = (x, y, z) => [10 + z, y, 20 - x];
  const dir = (d) => [d[2], d[1], -d[0]];
  placeHolds(w, holds, toWorld, dir, 3);
  assert.equal(w.handHolds.length, 1);
  assert.equal(w.handHolds[0].owner, 3);
  const e = { p: [10.06 + 0.4, 0, 20.3], yaw: -Math.PI / 2 };
  const F = findHold(w.handHolds, e);
  assert.ok(F && F.H === w.handHolds[0], 'found');
  const S = idleReach(w, e, null, { face: true });
  assert.equal(S?.act, 'railLean', 'its act: leaning on it');
  assert.ok(Math.abs(e.yaw + Math.PI / 2) < 1e-6, 'facing it');
});

test('an actor\'s idle act: leaning a while, then free, again', () => {
  assert.deepEqual(IDLE_ACTS, ['railLean', 'wallLean', 'barRest', 'ladderHold']);
  const e = { p: [0.1, 0, 0], yaw: 0, actor: { act: 'railLean', delay: 1 } };
  const w = { time: 0, enemies: [e], handHolds: [RAIL] };
  const sim = { world: w };
  stepActors(sim, 0.1);
  assert.equal(e.handTouch ?? null, null, 'not before his delay');
  w.time = 2;
  stepActors(sim, 0.1);
  assert.ok(liveTouch(e, w.time)?.L, 'leaning');
  const A = IDLE_RULES.actor;
  w.time = 1 + A.lean + A.rest / 2;
  stepActors(sim, 0.1);
  assert.equal(liveTouch(e, w.time), null, 'free a while');
  w.time = 1 + A.lean + A.rest + 0.5;
  stepActors(sim, 0.1);
  assert.ok(liveTouch(e, w.time)?.R, 'and again');
});

test('a sailor at the frigate\'s rail finds her rail: both hands on it within 2 cm, through the reach hook (no IK hands)', () => {
  const ship = new Frigate({});
  const crew = new Crew(ship, { size: 4, seed: 3 });
  const H = frigateHolds(crew.L);
  assert.ok(H.some((h) => h.kind === 'rail') && H.some((h) => h.kind === 'ladder'), 'her rail and her ladders');
  const spots = crew.idle.filter((s) => s.kind === 'rail');
  assert.ok(spots.length > 10);
  for (const spot of spots) {
    const fn = IDLE_POSE.rail(spot, crew);
    assert.ok(spot.hold && spot.hold.kind === 'rail', `the rail found at ${spot.at.map((v) => v.toFixed(1))}`);
    const m = { p: spot.at.slice(), look: { height: 1 } };
    for (const u of [0, 0.25, 0.5]) {
      const P = fn(m, u);
      assert.equal(P.hands, undefined, 'his hands left to the hook');
      assert.ok(P.lean > 0, 'leant on it');
      for (const s of ['L', 'R']) {
        const c = P.touch?.[s];
        assert.ok(c, `${s} on it`);
        const q = nearestOn(spot.hold, c.p).q;
        assert.ok(Math.hypot(c.p[0] - q[0], c.p[1] - q[1], c.p[2] - q[2]) < 0.02, `${s} on her rail's line`);
        assert.ok(Math.hypot(c.p[0] - spot.at[0], c.p[2] - spot.at[2]) < 0.7, `${s} by where he stands`);
      }
    }
  }
});

test('the hands by the figure\'s rung, not the Graphics setting: on close by, off far off', () => {
  const R = HAND_REACH_RULES;
  assert.ok(handsOnRung({ rung: 0 }) && handsOnRung({ rung: 1 }), 'close, near: on');
  assert.ok(!handsOnRung({ rung: 2 }) && !handsOnRung({ rung: 3 }), 'figure, crowd: off');
  assert.ok(!handsOnRung({ detail: false }), 'on his low meshes with no rung yet: off');
  assert.ok(handsOnRung({}), 'no rung yet (a lab): on');
  assert.equal(R.lod.maxRung, 1);
  // (the setting off: a close figure still reaches; far: the clip as it is, the idle still on)
  setGroundIKSetting('off');
  const w = { time: 0 };
  const e = { p: [0.1, 0, 0], yaw: 0 };
  const near = person(0.1, 0, 0, 0);
  near.rung = 0;
  play(w, e, 'railLean', [RAIL], near, 1);
  assert.ok(palmPoint(near, 'L').distanceTo(V(e.handTouch.L.p)) < 0.02, 'close: on the rail, the setting off');
  const far = person(0.1, 0, 0, 0);
  far.rung = 2;
  far.clip();
  const clipH = far.bones.handL.getWorldPosition(new THREE.Vector3());
  play(w, e, 'railLean', [RAIL], far, 0.5, () => {});
  far.clip();
  far.handTouch = liveTouch(e, w.time);
  handReach(far, 1 / 60);
  assert.ok(liveTouch(e, w.time)?.L, 'the idle act still on');
  assert.ok(far.bones.handL.getWorldPosition(new THREE.Vector3()).distanceTo(clipH) < 1e-9, 'far: the clip as it is');
  setGroundIKSetting('auto');
});
