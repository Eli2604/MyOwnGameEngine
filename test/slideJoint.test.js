// A pivot that slides (objects/rigFit.js joint 'slide'): a hoist, a spreader. Kept by the rig, moved by the
// rigged figure's hoist clip (render/riggedObject.js), its way from rest kept in 🦴 Keys (rig/beastClips.js), and
// the straddle carrier's spreader on one (its file: public/library/objects/machines/harbour/straddle-carrier).
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';

const RF = await import('../src/objects/rigFit.js');
const { buildRiggedFigure, poseRigged } = await import('../src/render/riggedObject.js');
const BC = await import('../src/rig/beastClips.js');

const RIG = {
  kind: 'pivots',
  like: 'vehicle',
  height: 10,
  length: 10,
  width: 4,
  body: [0, 0, 0],
  pivots: [
    { name: 'hoist', label: 'Hoist', role: 'hoist', joint: 'slide', at: [0, 3, 0], axis: [0, 2, 0], min: -2, max: 5, parts: ['Spreader'] },
    { name: 'door', label: 'Door', role: 'hinge', at: [1, 1, 0], axis: [0, 1, 0], min: 0, max: 1.5, parts: ['Door'] },
  ],
};

function figure() {
  const g = new THREE.Group();
  const m = (name, y) => {
    const M = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial());
    M.material.name = name;
    M.position.y = y;
    return M;
  };
  g.add(m('Frame', 0.5), m('Spreader', 3), m('Door', 1));
  return buildRiggedFigure({ id: 'x', name: 'X', rig: RIG }, { placed: g });
}

test('a slide joint: kept by the rig (min and max in metres, its axis a unit), a turn joint stays one', () => {
  const R = RF.normalizeRig(RIG);
  const h = R.pivots.find((q) => q.name === 'hoist');
  assert.equal(h.joint, 'slide');
  assert.deepEqual(h.axis, [0, 1, 0]);
  assert.deepEqual([h.min, h.max], [-2, 5]);
  assert.equal(R.pivots.find((q) => q.name === 'door').joint, undefined);
  assert.ok(RF.PIVOT_ROLES.includes('hoist') && RF.PIVOT_JOINTS.includes('slide'));
  assert.ok(RF.RIG_CLIPS.pivots.hoist);
  assert.match(RF.describeRig(R), /1 sliding/);
  // (a slide without limits: 0 to 1 m)
  const d = RF.normalizeRig({ ...RIG, pivots: [{ name: 's', joint: 'slide', at: [0, 0, 0] }] }).pivots[0];
  assert.deepEqual([d.min, d.max], [0, 1]);
});

test('the hoist clip slides it along its axis within its limits, not turned; at rest it is where it was', async () => {
  const F = figure();
  await F.ready;
  const b = F.b.hoist;
  const rest = b.userData.rest.clone();
  poseRigged(F, 'stand', 0);
  assert.ok(b.position.distanceTo(rest) < 1e-9);
  let lo = Infinity, hi = -Infinity;
  for (let t = 0; t < 8; t += 0.25) {
    poseRigged(F, 'hoist', t);
    const dy = b.position.y - rest.y;
    lo = Math.min(lo, dy);
    hi = Math.max(hi, dy);
    assert.ok(Math.abs(b.position.x - rest.x) < 1e-9 && Math.abs(b.position.z - rest.z) < 1e-9, 'along its axis only');
    assert.ok(Math.abs(b.quaternion.w - 1) < 1e-9, 'not turned');
  }
  assert.ok(lo < -1.9 && hi > 4.9 && lo >= -2 - 1e-9 && hi <= 5 + 1e-9, `${lo} … ${hi}`);
  // (in a clip that is not its own (steer) the hoist stays at rest)
  poseRigged(F, 'steer', 2);
  assert.ok(b.position.distanceTo(rest) < 1e-9);
});

test('🦴 Keys keep a slide: keyPose, the clip normalized, sampled between keys, applied back', async () => {
  const F = figure();
  await F.ready;
  poseRigged(F, 'hoist', 2); // (a quarter round: at its top)
  const P = BC.keyPose(F);
  assert.ok(P.p?.hoist && P.p.hoist[1] > 4.9, JSON.stringify(P.p));
  const C = BC.normalizeClip({ id: 'lift', len: 2, loop: false, keys: [{ t: 0, q: {}, body: [0, 0, 0] }, { t: 2, ...P }] });
  assert.ok(C.keys[1].p.hoist);
  const mid = BC.sampleClip(C, 1);
  assert.ok(mid.p.hoist[1] > 1 && mid.p.hoist[1] < 4.9, 'between its keys');
  poseRigged(F, 'stand', 0);
  BC.applyPose(F, BC.sampleClip(C, 2));
  assert.ok(Math.abs(F.b.hoist.position.y - F.b.hoist.userData.rest.y - P.p.hoist[1]) < 1e-3, 'applied back');
});

test('the straddle carrier: its spreader and the box on a hoist that slides from the ground to the top of its legs', async () => {
  // (its file is the source, FEAT-200: public/library/objects/machines/harbour/straddle-carrier)
  const { fileModel } = await import('../src/render/fileModels.js');
  const B = (await fileModel('machines/harbour/straddle-carrier')).entry;
  const q = B.rig.pivots.find((p) => p.name === 'hoist');
  assert.equal(q.joint, 'slide');
  assert.deepEqual(q.parts, ['Spreader', 'Container']);
  assert.ok(q.min < -2 && q.max > 6, `${q.min} … ${q.max}`);
  assert.equal(RF.normalizeRig(B.rig).pivots[0].joint, 'slide');
});
