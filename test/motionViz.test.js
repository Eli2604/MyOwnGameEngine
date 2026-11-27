import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { operatorClips, OperatorFigure, solve, pose0, weaponKit } from '../src/operator/rig.js';
import { SkeletonView, FlowViz, figureSkeleton, boneSkeleton, chainSkeleton, samplesFrom, speedColour, TRAIL_JOINTS } from '../src/rig/motionViz.js';
import { createDragonStage } from '../src/rig/dragonStage.js';
import { dragonZones } from '../src/ai/dragon.js';

/**
 * Seeing the moves (rig/motionViz.js): the skeleton over any rig object (a human's bones, any
 * skinned object's, the dragon's chains), the picked bone in its own colour, the body ghosted or
 * hidden and put back; the flow of a clip built once per clip or edit (the trails coloured by
 * speed with a tick at each frame and key, the skeleton at each frame for the onion and the
 * strobe) and only switched on and off as it plays.
 */
function figure() {
  const geo = () => new THREE.BoxGeometry(0.05, 0.05, 0.05);
  const mat = new THREE.MeshStandardMaterial();
  const sl = solve(Object.assign(pose0(), { sling: 1 })), sl2 = solve(Object.assign(pose0(), { sling2: 1 }));
  const A = Object.assign({
    person: [geo()], carrier: geo(), sling: geo(), rifle: geo(), mag: geo(), helmet: geo(), pack: geo(), secondary: geo(), antenna: geo(), mic: geo(), foam: geo(),
    cords: [], black: mat, grenade: geo(), grenadeFuse: geo(), grenadeMat: mat, flashTex: null, drone: new THREE.Group(), goggles: new THREE.Group(), ctrl: new THREE.Group(),
    slungPos: sl.weaponPos, slungQ: sl.weapon, slung2Pos: sl2.weaponPos, slung2Q: sl2.weapon, clips: operatorClips(),
  }, weaponKit());
  return new OperatorFigure(A, { zones: false, loadout: 'rifle' });
}
const F = figure();

test('the skeleton over a human: his bones joined to their parents, the picked one in the accent colour; the body ghosted, hidden and put back', () => {
  const scene = new THREE.Scene();
  F.play('walk', { fade: 0, restart: true });
  F.setPhase(0.3);
  F.update(0);
  F.group.updateMatrixWorld(true);
  const src = figureSkeleton(F);
  assert.ok(src.names.includes('handR') && src.names.includes('headTop'));
  const i = src.names.indexOf('foreArmR'), j = src.names.indexOf('handR');
  assert.ok(src.pairs.some((_, k) => k % 2 === 0 && src.pairs[k] === i && src.pairs[k + 1] === j), 'the forearm to the hand');
  const V = new SkeletonView(scene).setSource(src, F.group).setMode('over');
  V.pick('handR');
  const n = V.update();
  assert.equal(n, src.names.length);
  // the joint where the bone is
  const hand = F.bones.handR.getWorldPosition(new THREE.Vector3());
  assert.ok(new THREE.Vector3().fromArray(V.pos, j * 3).distanceTo(hand) < 1e-6);
  // the hand's bone (forearm → hand) in orange, the others pale blue
  const seg = src.pairs.findIndex((_, k) => k % 2 === 0 && src.pairs[k + 1] === j) / 2;
  assert.deepEqual(Array.from(V.segCol.array.slice(seg * 6, seg * 6 + 3)).map((x) => +x.toFixed(2)), [1, 0.6, 0.29]);
  // the body ghosted, then hidden, then back as it was
  const meshes = [];
  F.group.traverse((m) => m.isMesh && meshes.push([m, m.material, m.visible]));
  V.setMode('ghost');
  assert.ok(meshes.every(([m]) => m.material === V.ghost), 'ghosted');
  V.setMode('only');
  assert.ok(meshes.every(([m]) => m.material === V.hidden && V.hidden.colorWrite === false), 'hidden (drawn with nothing)');
  V.setMode('off');
  assert.ok(meshes.every(([m, mat, vis]) => m.material === mat && m.visible === vis), 'put back');
  assert.equal(V.group.visible, false);
  V.dispose();
});

test('any skinned object, and the dragon: its zones as chains in its frame', () => {
  const root = new THREE.Group();
  const a = new THREE.Bone(), b = new THREE.Bone(), c = new THREE.Bone();
  b.position.y = 1;
  c.position.y = 1;
  a.add(b);
  b.add(c);
  root.add(a);
  root.position.x = 5;
  root.updateMatrixWorld(true);
  const S = boneSkeleton(root);
  const out = new Float32Array(30);
  assert.equal(S.read(out), 3);
  assert.deepEqual(S.pairs, [0, 1, 1, 2]);
  assert.deepEqual(Array.from(out.slice(6, 9)), [5, 2, 0]);
  // the dragon (rig/dragonStage.js): its head, neck, body, tail, wings and legs
  const st = createDragonStage();
  for (let i = 0; i < 5; i++) st.step(0.05);
  const d = st.dragon;
  const frame = new THREE.Group();
  frame.position.set(-st.center[0], -st.world.h, -st.center[2]);
  const D = chainSkeleton(() => dragonZones(d, st.world).map((z) => ({ name: z.k, pts: z.pts.map((q) => q.p) })), frame);
  const buf = new Float32Array(256 * 3);
  const n = D.read(buf);
  assert.ok(n > 20, `${n} joints`);
  assert.ok(D.names.some((x) => x.startsWith('tail')) && D.names.some((x) => x.startsWith('neck')));
  const p = dragonZones(d, st.world)[0].pts[0].p;
  assert.ok(Math.abs(buf[0] - (p[0] - st.center[0])) < 1e-5, 'in the frame of the dragon on the stage');
  const V = new SkeletonView(null).setSource(D, null).setMode('over');
  assert.equal(V.update(), n);
});

test('the flow: built once per clip or edit; trails by speed with a tick at each frame and a longer one at each key; onion and strobe only switch frames on', () => {
  F.play('vaultStep', { fade: 0, restart: true });
  const sk = figureSkeleton(F);
  const buf = new Float32Array(sk.names.length * 3);
  let sampled = 0;
  const at = (u) => {
    sampled++;
    F.setPhase(u);
    F.update(0);
    F.group.updateMatrixWorld(true);
    sk.read(buf);
    const J = {};
    for (const j of Object.keys(TRAIL_JOINTS)) if (F.bones[j]) J[j] = F.bones[j].getWorldPosition(new THREE.Vector3()).toArray();
    J.muzzle = F.flash.getWorldPosition(new THREE.Vector3()).toArray();
    return { skel: buf, joints: J };
  };
  const n = 25;
  const make = () => samplesFrom(at, { n, T: 0.85, names: sk.names, pairs: sk.pairs, keys: [0.3, 0.6] });
  const V = new FlowViz(new THREE.Scene());
  const joints = ['handR', 'footL', 'muzzle'];
  assert.equal(V.update('vaultStep|1', make, null, joints), true);
  assert.equal(sampled, n + 1, 'sampled once: a frame each');
  // played and paused a hundred times: nothing sampled or built again
  for (let i = 0; i < 100; i++) {
    assert.equal(V.update('vaultStep|1', make, null, joints), false);
    V.show({ trails: true, onion: 3, onionStep: 2, strobe: 0, arrows: true, joint: 'handR' }, i / 100);
  }
  assert.equal(V.builds, 1);
  assert.equal(sampled, n + 1);
  const trail = V.trails.getObjectByName('trail:handR');
  const g = trail.geometry;
  assert.equal(g.attributes.position.count, n + 1);
  const ticks = V.trails.getObjectByName('ticks:handR');
  assert.equal(ticks.geometry.attributes.position.count, (n + 1 + 2) * 2, 'a tick at each frame and at each key');
  assert.ok(V.trails.getObjectByName('trail:muzzle'), 'the weapon muzzle');
  // the colours follow the speed
  assert.deepEqual(speedColour(0).map((x) => +x.toFixed(2)), [0.3, 0.55, 1]);
  assert.deepEqual(speedColour(99).map((x) => +x.toFixed(2)), [1, 0.3, 0.2]);
  // onion: the frames either side of the one shown, fading; strobe: every Nth
  V.show({ onion: 2, onionStep: 1 }, 10 / n);
  const vis = V.frames.children.map((l, i) => (l.visible ? i : -1)).filter((i) => i >= 0);
  assert.deepEqual(vis, [8, 9, 11, 12]);
  assert.ok(V.frames.children[9].material.opacity > V.frames.children[8].material.opacity, 'fading with distance');
  V.show({ strobe: 5 }, 0);
  assert.deepEqual(V.frames.children.map((l, i) => (l.visible ? i : -1)).filter((i) => i >= 0), [0, 5, 10, 15, 20, 25]);
  // the velocity arrow on the joint asked for
  V.show({ arrows: true, joint: 'footL' }, 0.5);
  assert.equal(V.arrow.visible, true);
  // an edit: a new key, built again (once)
  assert.equal(V.update('vaultStep|2', make, null, joints), true);
  assert.equal(V.builds, 2);
  V.dispose();
});
