import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';

const store = new Map();
globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };

const { buildStandIn, standsIn, standInKey, clipMotion } = await import('../src/rig/standIn.js');
const { CREATURE_STAND_INS } = await import('../src/rig/creatureStandIns.js');
const { rigCreatures, rigTargetForCreature } = await import('../src/rig/objects.js');
const { animationGroups } = await import('../src/editor/animations.js');
const BC = await import('../src/rig/beastClips.js');

// FEAT-208, PLAN3 HM: the apes, the monkeys, the giant spider and the sea's creatures with bones on a stand-in of
// their own in the Rig (rig/creatureStandIns.js), each its figure as its renderer builds it, keyable in 🦴 Keys: a clip
// saved under its species plays over its pose by code (as in the world), the one edited on its keys.

test('each creature a pick in the Rig, a stand-in of its own, its acts its clips', () => {
  const G = rigCreatures().find((g) => g.group === 'Creatures (to key)');
  assert.ok(G, 'its group in the lists');
  assert.deepEqual(G.items.map((i) => i.value.slice(3)), Object.keys(CREATURE_STAND_INS));
  for (const type of Object.keys(CREATURE_STAND_INS)) {
    const T = rigTargetForCreature(`cr:${type}`);
    assert.equal(T.standIn.kind, 'creature');
    assert.ok(standsIn(T.standIn));
    assert.equal(standInKey(T.standIn), `creature:${type}`);
    assert.deepEqual(clipMotion(T.standIn, 'swim'), { anim: 'swim', speed: 0 });
    const ids = animationGroups(T.standIn).flatMap((g) => g.clips.map((c) => c.id));
    assert.deepEqual(ids, Object.keys(CREATURE_STAND_INS[type].clips));
  }
  assert.equal(rigTargetForCreature('cr:jellyfish'), null, 'no bones: no stand-in');
});

const _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3();
/** The bone it is drawn by (its skeleton's), as a world quaternion, for a key bone n. */
function drawnQuat(S, type, n) {
  const F = S.figure;
  S.root.updateMatrixWorld(true);
  if (type === 'giantSpider') {
    // (its leg's bone: a matrix from its joints; its frame's turn without its scale)
    const bone = S.root.getObjectByName('giantSpider').children.find((o) => o.isBone && o.name === n);
    bone.matrixWorld.decompose(_p, _q, _s);
    return _q.clone();
  }
  // (an ape's, a monkey's: its flat bone, in its root's frame)
  if (F.R && F.bones) return F.bones[F.R.list.find((q) => q.o.name === n).i].getWorldQuaternion(new THREE.Quaternion());
  return F.b[n].getWorldQuaternion(new THREE.Quaternion());
}

for (const [type, bone] of [['gorilla', 'foreArmL'], ['chimpanzee', 'shinR'], ['macaque', 'tail2'], ['giantSpider', 'leg5'], ['shark', 'spine8'], ['octopus', 'arm2_3'], ['ray', 'wingL4'], ['dolphin', 'spine14'], ['whale', 'pecL']]) {
  test(`the ${type}: its bones keyed, a saved clip played over its pose, the one edited on its keys`, async () => {
    const S = await buildStandIn({ kind: 'creature', creature: { type } });
    assert.ok(S.keys, 'keyable');
    const B = S.keys.bonesOf(S.figure);
    const name = B[bone] ? bone : Object.keys(B).find((n) => n.startsWith(bone.replace(/\d+$/, '')));
    assert.ok(B[name], `${type} has ${bone}`);
    assert.equal(S.figKey, `species:${type}`);
    const act = CREATURE_STAND_INS[type].first;
    S.play(act);
    for (let i = 0; i < 4; i++) S.update(1 / 30);
    // (its pose now, one bone turned a third of a turn more about its x: saved for its act)
    const P = BC.keyPose(S.figure, null);
    const turn = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), 0.6);
    const q0 = new THREE.Quaternion(...P.q[name]);
    const want = q0.clone().multiply(turn);
    P.q[name] = want.toArray();
    BC.saveClip(S.figKey, { id: act, len: 1, loop: true, keys: [{ t: 0, ...P }] });
    try {
      S.update(1 / 30);
      const got = B[name].quaternion;
      assert.ok(got.angleTo(want) < 0.03, `${type}: its key bone as keyed (${got.angleTo(want).toFixed(3)})`);
      // (what it is drawn by turned so: its world turn the key's under its parents')
      const proxyW = B[name].getWorldQuaternion(new THREE.Quaternion());
      const dq = drawnQuat(S, type, name);
      assert.ok(proxyW.angleTo(dq) < 0.03, `${type}: drawn as keyed (${proxyW.angleTo(dq).toFixed(3)})`);
      // the one being edited: its keys on it (over its pose's places)
      S.editing = BC.normalizeClip({ id: 'x', len: 1, keys: [{ t: 0, ...P, q: { ...P.q, [name]: q0.clone().multiply(turn).multiply(turn).toArray() } }] });
      S.update(0);
      assert.ok(B[name].quaternion.angleTo(q0.clone().multiply(turn).multiply(turn)) < 0.03, `${type}: edited`);
      const dq2 = drawnQuat(S, type, name);
      assert.ok(B[name].getWorldQuaternion(new THREE.Quaternion()).angleTo(dq2) < 0.03, `${type}: drawn as edited`);
    } finally {
      BC.removeClip(S.figKey, act);
      S.editing = null;
    }
    S.dispose();
  });
}
