import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { newCar, boardCar, stepCarList, placeAboard } from '../src/sim/cars.js';
import { CarRenderer } from '../src/render/cars.js';
import { SCENARIOS } from '../src/scenarios.js';
import { KIT_FOLLOW, kitAnchors } from '../src/operator/kitFollow.js';

/**
 * The kit worn on his back stays on it when his back bends (operator/kitFollow.js; the report: "the
 * rider's backpack and slung rifle float detached above his back when he bends to the bars"). The
 * sculpted figure in node at its coarsest ('low'), a rucksack with a manpack radio, the rifle slung:
 * each piece of kit paired at rest with the skin under it (its vertices and the skin's within 8 cm),
 * then on the bike round the motocross lap (the IK pose: his back bent to the bars, operator/rig.js
 * reachFor), crouched, prone, crawling and over the parkour's vaults: how far each pair has come
 * apart. Rigid on the chest bone (KIT_FOLLOW off: as it was) the pack's bottom stood 15 cm off his
 * back on the bike; on the skin, its middle does not move and its bottom lifts only as a pack's
 * does when a man leans forward.
 */
// (a loop's clip starts at a random time, OperatorFigure.play: seeded, so a run is the same run every time)
let seed = 12345;
Math.random = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
const ctx2d = new Proxy({}, { get: () => () => ({ addColorStop() {} }) });
globalThis.document ??= { createElement: () => ({ getContext: () => ctx2d }) };
const { loadOperatorAssets, OperatorFigure } = await import('../src/operator/rig.js');
const A = await loadOperatorAssets({ lod: 'low', sync: true, distant: false });

const F = new OperatorFigure(A, { zones: false, loadout: 'rifle' });
F.setLoadout({ pack: 'rucksack', radio: 'manpack', helmet: true, armour: 'plates', sidearm: 'carbine', primary: 'rifle' });
const person = F.parts.person.children[0];
const pos = person.geometry.attributes.position;
const skin = (i, v = new THREE.Vector3()) => person.getVertexPosition(i, v).applyMatrix4(person.matrixWorld);
const meshVerts = (o) => {
  const out = [];
  o.traverse((m) => {
    if (!m.isMesh || !m.visible) return;
    for (let i = 0; i < m.geometry.attributes.position.count; i++) out.push([m, i]);
  });
  return out;
};
const at = ([m, i], v = new THREE.Vector3()) => v.fromBufferAttribute(m.geometry.attributes.position, i).applyMatrix4(m.matrixWorld);
const settle = (clip, n = 8) => {
  F.play(clip, { fade: 0 });
  for (let i = 0; i < n; i++) F.update(1 / 30);
  F.group.updateMatrixWorld(true);
  person.skeleton.update();
};
/** Pairs (a kit vertex, the nearest of `to`'s points within 8 cm) as the figure stands now. */
function pairs(kit, to) {
  const P = [];
  const T = to.map((f) => f());
  for (const k of meshVerts(kit)) {
    const p = at(k);
    let b = -1, bd = 0.08 ** 2;
    T.forEach((s, j) => {
      const d = s.distanceToSquared(p);
      if (d < bd) (bd = d), (b = j);
    });
    if (b >= 0) P.push([k, to[b], Math.sqrt(bd)]);
  }
  return P;
}
/** How far the pairs have come apart now: [median, 90th percentile, worst] (m). */
function drift(P) {
  person.skeleton.update();
  const v = new THREE.Vector3();
  const d = P.map(([k, f, d0]) => at(k, v).distanceTo(f()) - d0).sort((a, b) => a - b);
  return [d[Math.floor(d.length / 2)], d[Math.floor(d.length * 0.9)], d[d.length - 1]];
}
const cm = (a) => a.map((x) => (x * 100).toFixed(1)).join(' / ') + ' cm';

// the skin's points (closures, so a pair reads it as the pose has it); the pack's, for the rifle slung over it
const skinPts = Array.from({ length: pos.count }, (_, i) => () => skin(i));
settle('idle');
const packPairs = pairs(F.parts.pack, skinPts);
settle('carDrive');
const packPts = meshVerts(F.parts.pack).filter((_, i) => i % 2 === 0).map((k) => () => at(k));
const riflePairs = pairs(F.parts.rifle, [...skinPts.filter((_, i) => i % 2 === 0), ...packPts]);

/** The worst drifts over the poses (each(F) poses him; KIT_FOLLOW as given). */
function over(poses, on) {
  KIT_FOLLOW.on = on;
  const worst = { pack: [0, 0, 0], rifle: [0, 0, 0] };
  for (const pose of poses) {
    pose((label, rifleSlung) => {
      const dp = drift(packPairs), dr = rifleSlung ? drift(riflePairs) : [0, 0, 0];
      for (let i = 0; i < 3; i++) (worst.pack[i] = Math.max(worst.pack[i], dp[i])), (worst.rifle[i] = Math.max(worst.rifle[i], dr[i]));
    });
  }
  KIT_FOLLOW.on = true;
  return worst;
}
const lap = SCENARIOS.motocross.objects.find((o) => o.type === 'motorcycle' && o.params.kind === 'motorcycle' && o.params.lap).params.lap;
const onBike = (each) => {
  const c = newCar({ lap }, { kind: 'motorcycle', x: 0, z: 0, yaw: 0 });
  boardCar(c, { name: 'rider', mass: 80, p: [0, 0, 0] }, 'drive');
  for (let i = 0; i < 900; i++) {
    stepCarList([c], 1 / 60, {});
    placeAboard(c);
    if (i % 3) continue;
    CarRenderer.prototype.pose.call({}, F, c, c.seats[0], 3 / 60);
    F.group.updateMatrixWorld(true);
    if (i > 120 && i % 60 === 0) each('bike', true);
  }
  F.setIKPose(null);
  F.group.position.set(0, 0, 0);
  F.group.quaternion.identity();
};
/** Each clip through its whole loop (8 times across it, from its start): its most bent moment counted. */
const clips = (names) => (each) => {
  for (const n of names) {
    const C = F.A.clips[n];
    if (!C) continue;
    F.play(n, { fade: 0, restart: true });
    for (let k = 0; k < 8; k++) {
      F.update(C.duration / 8);
      F.group.updateMatrixWorld(true);
      each(n, false);
    }
  }
};

test('on the bike, bent to the bars: the pack and the slung rifle stay on his back (they floated off it, rigid on the chest)', () => {
  const before = over([onBike], false), after = over([onBike], true);
  console.log(`pack median / p90 / worst: rigid ${cm(before.pack)}, following ${cm(after.pack)}; rifle ${cm(before.rifle)} -> ${cm(after.rifle)}`);
  assert.ok(packPairs.length > 100 && riflePairs.length > 100, `paired: ${packPairs.length} pack, ${riflePairs.length} rifle vertices`);
  // (since the attack position, bent at the hips with the back nearly straight, the rigid pack comes off less: 11 cm, was 12+)
  assert.ok(before.pack[2] > 0.08, `(rigid, it came off his back: ${cm(before.pack)})`);
  assert.ok(after.pack[0] < 0.02, `its middle on his back: ${cm(after.pack)}`);
  assert.ok(after.pack[1] < 0.08 && after.pack[2] < before.pack[2] * 0.75, `its bottom lifts no more than a pack's does: ${cm(after.pack)} (rigid ${cm(before.pack)})`);
  assert.ok(after.rifle[1] < 0.05, `the rifle on the pack and his back: ${cm(after.rifle)}`);
});

test('crouched, prone, crawling, over the vaults and the mantle: the pack stays on his back', () => {
  const names = ['crouch', 'crouchAim', 'kneelAim', 'proneAim', 'crawl', 'diveProne', 'vaultSpeed', 'vaultSide', 'mantle', 'climbJump', 'slide'];
  for (const n of names) {
    const before = over([clips([n])], false), after = over([clips([n])], true);
    console.log(`${n}: pack median / p90 / worst rigid ${cm(before.pack)}, following ${cm(after.pack)}`);
    assert.ok(after.pack[0] < 0.02 && after.pack[1] < 0.08, `${n}: on his back (${cm(after.pack)})`);
    assert.ok(after.pack[1] <= before.pack[1] + 0.01, `${n}: no further off than rigid (${cm(after.pack)}, rigid ${cm(before.pack)})`);
  }
});

test('the parts move with the skin\'s own weights: their anchors where the torso\'s skin takes those points; off the chest (set down), left alone', () => {
  settle('crouch', 12);
  const pack = F.parts.pack;
  const fix = pack.userData.kitFix;
  assert.ok(fix?.on, 'corrected while worn and the back bent');
  const [a, b] = kitAnchors(pack);
  assert.ok(a.distanceTo(b) > 0.25, 'its long axis: top to bottom of the pack');
  // set down on the bag bone (dropPack's way): its own matrix again, no correction
  const bag = F.bones.bag, chest = F.bones.chest;
  bag.add(pack);
  F.update(1 / 30);
  F.group.updateMatrixWorld(true);
  const m = new THREE.Matrix4().compose(pack.position, pack.quaternion, pack.scale);
  assert.ok(pack.matrix.equals(m), 'not corrected off the chest');
  chest.add(pack);
  F.update(1 / 30);
});
