import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';

/*
 * The frigate's men on her deck as she heels and pitches (render/frigateCrew.js): upright to the
 * world, their feet put on the sloping deck by the IK (operator/rig.js groundFeet), not floating
 * over it or sunk into it, not sliding; the staves in both hands (staffInHands: through the palms
 * where the IK has put them).
 */

let S = null, CrewDrawing, staffInHands, palmAt;
async function setup() {
  if (S) return;
  const rig = await import('../src/operator/rig.js');
  ({ CrewDrawing, staffInHands, palmAt } = await import('../src/render/frigateCrew.js'));
  const doc = globalThis.document;
  const ctx = new Proxy({}, { get: () => () => ({ addColorStop() {} }) });
  globalThis.document ??= { createElement: () => ({ getContext: () => ctx }) };
  try {
    S = await rig.loadSailorAssets({ lod: 'low', sync: true });
  } finally {
    globalThis.document = doc;
  }
}

const LOOK = { shirt: [0.9, 0.9, 0.88], breeches: [0.18, 0.22, 0.38], kerchief: [0.7, 0.1, 0.1], skin: 'tan', hairColour: '#3b2a1a', hat: 'knit', barefoot: true, height: 1 };

/** A man on her deck (her frame: the crew's group under her drawing's, heeled and pitched). */
function aboard(pose, p = [0, 6, 0], yaw = 0.3) {
  const d = { group: new THREE.Group() };
  const C = new CrewDrawing(d, { crew: { men: [] } }, { orders: false });
  const m = { id: 3, name: 'a', p, yaw, look: LOOK, pose };
  const fig = C.build(S, m);
  const heel = (roll, pitch) => {
    d.group.rotation.set(roll, 0.7, pitch, 'YXZ');
    d.group.updateMatrixWorld(true);
  };
  const run = (n = 12, dt = 1 / 30) => {
    for (let k = 0; k < n; k++) C.pose(fig, m, dt);
    fig.group.updateMatrixWorld(true);
  };
  // each ankle's height over her deck (along her up) and where it is in her frame
  const feet = () => {
    const p0 = d.group.localToWorld(new THREE.Vector3(...m.p));
    const n = new THREE.Vector3(0, 1, 0).transformDirection(d.group.matrixWorld);
    return ['L', 'R'].map((s) => {
      const a = fig.bones['foot' + s].getWorldPosition(new THREE.Vector3());
      return { h: a.clone().sub(p0).dot(n), local: C.group.worldToLocal(a.clone()) };
    });
  };
  return { d, C, m, fig, heel, run, feet };
}

test('standing on a heeling, pitching deck: upright to the world, both feet on the deck (within a few cm), not sliding as she rolls', async () => {
  await setup();
  // (the seaman's stand held at one phase: the same pose flat and heeled)
  const A = aboard({ kind: 'stand', clip: 'c_shipStand', u: 0.3 });
  A.heel(0, 0);
  A.run();
  const flat = A.feet();
  for (const [roll, pitch] of [[0.26, 0], [-0.26, 0.09], [0.17, -0.12], [-0.35, 0]]) {
    A.heel(roll, pitch);
    A.run();
    const f = A.feet();
    for (let i = 0; i < 2; i++) {
      const dh = f[i].h - flat[i].h;
      assert.ok(Math.abs(dh) < 0.03, `heeled ${(roll * 57.3).toFixed(0)}°, pitched ${(pitch * 57.3).toFixed(0)}°: foot ${i ? 'R' : 'L'} ${(dh * 100).toFixed(1)} cm off the deck`);
      assert.ok(f[i].local.distanceTo(flat[i].local) < 0.05, `not slid: ${(f[i].local.distanceTo(flat[i].local) * 100).toFixed(1)} cm`);
    }
    // (upright: his hips to his head near the world's vertical, not square to her deck)
    const B = A.fig.bones;
    const up = B.head.getWorldPosition(new THREE.Vector3()).sub(B.hips.getWorldPosition(new THREE.Vector3())).normalize();
    const tilt = Math.acos(Math.min(1, up.y)) * 57.3;
    assert.ok(tilt < 9 && tilt < Math.abs(roll) * 57.3 * 0.6 + 4, `upright: ${tilt.toFixed(1)}° off the vertical (her heel ${(roll * 57.3).toFixed(0)}°)`);
  }
});

test('walking across a heeled deck: no foot sinks into it, the foot down stays down on it', async () => {
  await setup();
  // (the stride at the same phases flat and heeled)
  const P = { kind: 'walk', clip: 'walk', speed: 1.3, phase: 0 };
  const A = aboard(P);
  const lowest = (roll, pitch) => {
    A.heel(roll, pitch);
    const out = [];
    for (let u = 0; u < 1; u += 0.05) {
      P.phase = u;
      A.run(3);
      out.push(Math.min(...A.feet().map((f) => f.h)));
    }
    return out;
  };
  const flat = lowest(0, 0), heeled = lowest(0.22, 0.05);
  let sunk = 0, lifted = 0;
  heeled.forEach((h, i) => {
    sunk = Math.max(sunk, flat[i] - h);
    lifted = Math.max(lifted, h - flat[i]);
  });
  assert.ok(sunk < 0.03, `no foot into the deck (${(sunk * 100).toFixed(1)} cm at most)`);
  assert.ok(lifted < 0.03, `the foot down on it (${(lifted * 100).toFixed(1)} cm over at most)`);
});

test('staves in both hands: a handspike through both palms, out of reach or not; a rammer turned about its head in the bore', async () => {
  await setup();
  const lerp = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
  const offLine = (q, a, b) => {
    const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b);
    const e = B.clone().sub(A).normalize();
    const r = q.clone().sub(A);
    return r.sub(e.multiplyScalar(r.dot(e))).length();
  };
  // a handspike under a gun's breech, raised: in front of him (his +z with yaw 0); and one set too far out for his arms
  for (const reach of [0, 0.35]) {
    const a = [0.1, 6.05, 0.8 + reach], b = [0.05, 7.3, 0.35 + reach];
    const hands = { R: lerp(a, b, 0.8), L: lerp(a, b, 0.55) };
    const pose = { kind: 'work', clip: 'idle', yaw: 0, lean: 0.3, hands, props: [{ kind: 'handspike', a, b }] };
    const A = aboard(pose, [0, 6, 0], 0);
    A.heel(0.15, 0);
    A.run();
    const fit = staffInHands(pose.props[0], A.fig, A.C.group, hands);
    assert.ok(fit, 'held');
    for (const s of ['L', 'R']) {
      const palm = palmAt(A.fig, s, A.C.group);
      const before = offLine(palm, a, b), after = offLine(palm, fit.a, fit.b);
      assert.ok(after < 0.02, `${reach ? 'out of reach' : 'within reach'}: ${s} palm ${(after * 100).toFixed(1)} cm off the staff (${(before * 100).toFixed(1)} cm off where the logic put it)`);
    }
    const L0 = Math.hypot(...b.map((v, i) => v - a[i])), L1 = Math.hypot(...fit.b.map((v, i) => v - fit.a[i]));
    assert.ok(Math.abs(L0 - L1) < 1e-6, 'its length kept');
  }
  // a rammer in the bore: its head stays where it is, the staff turned to pass between his palms
  const head = [0.0, 6.9, 2.1], end = [0.0, 7.0, -1.2];
  const hands = { R: lerp(head, end, 0.62), L: lerp(head, end, 0.48) };
  const pose = { kind: 'work', clip: 'idle', yaw: Math.PI, lean: 0.3, hands, props: [{ kind: 'rammer', a: head, b: end }] };
  const A = aboard(pose, [0, 6, 0.2], Math.PI);
  A.heel(0.1, 0);
  A.run();
  const fit = staffInHands(pose.props[0], A.fig, A.C.group, hands);
  assert.deepEqual(fit.a.map((v) => +v.toFixed(6)), head, 'its head in the bore');
  for (const s of ['L', 'R']) {
    const after = offLine(palmAt(A.fig, s, A.C.group), fit.a, fit.b);
    assert.ok(after < 0.04, `${s} palm ${(after * 100).toFixed(1)} cm off the rammer's staff`);
  }
});

test('a seaman’s bare feet are feet, not the soldier’s boots drawn as skin (browser check round 5)', async () => {
  await setup();
  const rig = await import('../src/operator/rig.js');
  const { SC } = await import('../src/operator/sculpt.js');
  const A = await rig.loadOperatorAssets({ lod: 'low', sync: true, distant: false });
  const boots = A.person[1], feet = S.person[1];
  assert.notEqual(feet, boots, 'his own legs');
  assert.equal(rig.bareFeet(boots), feet, 'cached');
  // on the bare body's skin below the shin; the soldier's boots stand off it
  const off = (g) => {
    const p = g.attributes.position;
    let s = 0, n = 0;
    for (let i = 0; i < p.count; i++) if (p.getY(i) < rig.BARE_FEET.full) (s += Math.abs(SC.skinDepth(p.getX(i), p.getY(i), p.getZ(i)))), n++;
    return s / n;
  };
  const b = off(boots), f = off(feet);
  assert.ok(f < 0.004 && f < b * 0.4, `on the skin: ${(f * 1000).toFixed(1)} mm off it, the boots ${(b * 1000).toFixed(1)} mm`);
  // up the leg, as they were
  const P0 = boots.attributes.position, P1 = feet.attributes.position;
  for (let i = 0; i < P0.count; i += 7) if (P0.getY(i) > rig.BARE_FEET.top) assert.equal(P1.getY(i), P0.getY(i));
});
