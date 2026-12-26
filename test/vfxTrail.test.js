// FEAT-365 (WP-LIGHTPAINT): light painting in the Rig's VFX: an effect fixed to a bone or a held prop's tip,
// its light trail (recorded, decimated, fading by age), the light-painting preset's numbers, the stage layer.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import LP from '../src/files/rules/lightPaint.json' with { type: 'json' };
import { TrailRecorder, trailFade, sampleTrail, normalizeAttach, normalizeTrail, attachLocal, lightPaintPreset, defaultTrail, VFX_ATTACH_BONES } from '../src/rig/vfxTrail.js';
import { createVfx, normalizeVfx, addVfxKey, ensureVfxLibrary, saveVfxLibrary, VFX_PRESETS } from '../src/rig/vfx.js';
import { attachWorld, RigVfxLayer } from '../src/rig/vfxStage.js';
import { scenePlans } from '../src/editor/assistantSceneTools.js';

function memory() {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) };
}
const near = (a, b, e = 1e-6) => Math.abs(a - b) <= e;

/** A figure with an arm: its hand a bone 0.5 m out from the shoulder that turns. */
function figure() {
  const group = new THREE.Group();
  const shoulder = new THREE.Bone();
  shoulder.position.set(0, 1.4, 0);
  const handR = new THREE.Bone();
  handR.name = 'handR';
  handR.position.set(0, -0.5, 0);
  shoulder.add(handR);
  group.add(shoulder);
  return { group, shoulder, bones: { handR } };
}

test('the attach transform follows the bone (its offset in the bone frame, a prop at its tip)', () => {
  const F = figure();
  const A = { bone: 'handR', offset: [0, -0.2, 0] };
  let p = attachWorld(F, A);
  assert.ok(near(p.x, 0) && near(p.y, 0.7) && near(p.z, 0), `at rest ${p.toArray()}`);
  // (the arm raised forward: the hand and its offset turn with it)
  F.shoulder.rotation.x = -Math.PI / 2;
  p = attachWorld(F, A);
  assert.ok(near(p.y, 1.4, 1e-6) && near(p.z, 0.7, 1e-6), `raised ${p.toArray()}`);
  // (the figure walked 2 m: so has the attachment)
  F.group.position.x = 2;
  p = attachWorld(F, A);
  assert.ok(near(p.x, 2), `moved ${p.toArray()}`);
  // a prop's tip: its tip in the hand's frame (the rules') plus the offset
  const L = attachLocal({ prop: 'sparkler', offset: [0, 0, 0.1] });
  assert.equal(L.bone, LP.props.sparkler.bone);
  assert.ok(near(L.at[2], LP.props.sparkler.at[2] + 0.1));
  // no such bone, no attachment
  assert.equal(attachWorld(F, { bone: 'head', offset: [0, 0, 0] }), null);
  assert.equal(normalizeAttach({ bone: 'tail' }), null);
  assert.equal(normalizeAttach(null), null);
  assert.ok(VFX_ATTACH_BONES.includes('handR') && VFX_ATTACH_BONES.includes('weapon'));
});

test('trail points: decimated by distance and angle, bounded, a jump starts a new stroke', () => {
  const R = new TrailRecorder({ minDist: 0.01, maxDist: 0.1, minAngle: 10, breakDist: 0.5, maxPoints: 1000 });
  // a straight 1 m in 1 mm steps: a point every maxDist (not 1000 points)
  for (let i = 0; i <= 1000; i++) R.push([i / 1000, 0, 0], i / 1000);
  const straight = R.points.length;
  assert.ok(straight >= 10 && straight <= 14, `straight: ${straight} points`);
  assert.ok(near(R.points.at(-1).p[0], 1), 'its head on the attachment');
  // a sharp turn: a point kept there though it is short of maxDist
  const before = R.points.length;
  R.push([1, 0.03, 0], 1.1);
  assert.equal(R.points.length, before + 1, 'the turn kept');
  // a jump (a cut, the clip back at its start): a new stroke, no ribbon across it
  R.push([0, 0, 0], 1.2);
  assert.equal(R.points.at(-2).brk, true);
  // the pen lifted (the trail keyed off), then on: a new stroke
  R.lift();
  R.push([0.2, 0, 0], 1.3);
  assert.equal(R.points.at(-2).brk, true);
  // bounded: the oldest dropped, the first point then a stroke's start
  const S = new TrailRecorder({ minDist: 0.01, maxDist: 0.02, minAngle: 10, breakDist: 0.5, maxPoints: 50 });
  for (let i = 0; i < 2000; i++) S.push([Math.cos(i / 50), Math.sin(i / 50), 0], i / 60);
  assert.equal(S.points.length, 50);
  assert.equal(S.points[0].brk, true);
  // its look at the time it was recorded
  const C = new TrailRecorder();
  C.push([0, 0, 0], 0, { colour: '#ff0000', width: 0.05 });
  assert.equal(C.points[0].colour, '#ff0000');
  assert.equal(C.points[0].width, 0.05);
});

test('the trail fades by its age; past its life it is pruned; with life 0 it stays until cleared', () => {
  const T = normalizeTrail({ life: 2, fade: 'age', fadePow: 1 });
  assert.equal(trailFade(0, T), 1);
  assert.ok(near(trailFade(1, T), 0.5));
  assert.equal(trailFade(2, T), 0);
  assert.equal(trailFade(1, { ...T, fade: 'none' }), 1, 'no fade: as bright till it goes');
  assert.equal(trailFade(3, { ...T, fade: 'none' }), 0);
  assert.equal(trailFade(1e6, normalizeTrail({ life: 0 })), 1, 'kept until cleared');
  const R = new TrailRecorder({ minDist: 0.01, maxDist: 0.05, minAngle: 10, breakDist: 1, maxPoints: 500 });
  for (let i = 0; i <= 100; i++) R.push([i / 50, 0, 0], i / 25);
  R.prune(4, 2);
  assert.ok(R.points.every((q, i) => i === R.points.length - 1 || 4 - q.t < 2), 'only the last 2 s left');
  assert.equal(R.points[0].brk, true);
  const n = R.points.length;
  R.prune(4, 0);
  assert.equal(R.points.length, n, 'life 0: none dropped');
  R.clear();
  assert.equal(R.points.length, 0);
});

test('the trail keyed: painting on and off, its width and colour blended', () => {
  const d = createVfx('magic', 'Wand');
  d.trail = normalizeTrail({ width: 0.02, colour: '#000000' });
  d.keys = addVfxKey(d, 0, { trail: { width: 0.02, colour: '#000000', on: true } });
  d.keys = addVfxKey(d, 2, { trail: { width: 0.1, colour: '#ffffff', on: false } });
  const D = normalizeVfx(d);
  assert.equal(sampleTrail(D, 0.5).on, true);
  assert.equal(sampleTrail(D, 2.5).on, false, 'the pen lifted at 2 s');
  const mid = sampleTrail(D, 1);
  assert.ok(near(mid.width, 0.06, 1e-9), `width ${mid.width}`);
  assert.equal(mid.colour, '#808080');
  assert.equal(sampleTrail({ ...D, trail: undefined }, 1), null, 'no trail');
});

test('the light-painting preset: its numbers are the rules file\'s', () => {
  assert.ok(VFX_PRESETS.lightpaint);
  const L = lightPaintPreset();
  assert.deepEqual(L.params, LP.preset.params);
  assert.equal(L.trail.life, LP.trail.lightPaint.life);
  assert.equal(L.trail.life, 0, 'kept until cleared: a long exposure');
  assert.equal(L.trail.fade, 'none');
  assert.equal(L.trail.dark, true);
  assert.ok(L.trail.glow > 1, 'into the HDR (the bloom takes it)');
  assert.deepEqual(L.attach, { bone: LP.attach.bone, offset: LP.attach.offset });
  assert.deepEqual(L.dark, LP.dark);
  assert.ok(LP.dark.lights < 0.2 && LP.dark.env < 0.2);
  const d = createVfx('lightpaint');
  assert.equal(d.attach.bone, 'handR');
  assert.equal(d.trail.glow, LP.trail.lightPaint.glow);
  // (a seeded library: its effects not on the stage until fixed there)
  const lib = ensureVfxLibrary(memory());
  assert.ok(lib.items.lightpaint && !lib.items.lightpaint.attach && lib.items.lightpaint.trail);
  assert.deepEqual(defaultTrail(false).colour, LP.trail.colour);
});

test('the stage layer: a trail recorded as the hand moves, cleared, the stage dark while it paints', () => {
  const store = memory();
  const d = createVfx('lightpaint', 'Paint');
  d.attach = normalizeAttach({ bone: 'handR', offset: [0, 0, 0] });
  saveVfxLibrary({ items: { [d.id]: d } }, store);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0.5, 0.5, 0.5);
  const sun = new THREE.DirectionalLight(0xffffff, 2);
  scene.add(sun);
  const F = figure();
  scene.add(F.group);
  const L = new RigVfxLayer(scene);
  for (let i = 0; i < 120; i++) {
    F.shoulder.rotation.x = -i / 40;
    L.step(F, 1 / 60, null, { storage: store });
  }
  const r = L.readout();
  assert.equal(r.effects, 1);
  assert.ok(r.points > 10 && r.points < 120, `points ${r.points}`);
  assert.ok(r.quads > 5, 'a ribbon drawn');
  assert.equal(r.dark, true);
  assert.ok(near(sun.intensity, 2 * LP.dark.lights), `dimmed ${sun.intensity}`);
  assert.ok(near(scene.background.r, 0.5 * LP.dark.background));
  L.clear();
  assert.equal(L.readout().points, 0);
  // off the stage: the effect gone, the stage as it was
  saveVfxLibrary({ items: { [d.id]: { ...d, attach: undefined } } }, store);
  for (let i = 0; i < 40; i++) L.step(F, 1 / 60, null, { storage: store });
  assert.equal(L.readout().effects, 0);
  assert.equal(sun.intensity, 2);
  assert.ok(near(scene.background.r, 0.5));
  L.dispose();
});

test('the assistant: setVfx with attach, trail and lightPaint; keyVfx with the trail', () => {
  const lib = { items: {} };
  let r = scenePlans.setVfx.call({}, { op: 'create', preset: 'sparks', name: 'Sparkler', attach: { prop: 'sparkler' }, trail: { life: 4, glow: 3 } }, { lib });
  const id = r.result.effect;
  assert.equal(lib.items[id].attach.prop, 'sparkler');
  assert.equal(lib.items[id].trail.life, 4);
  r = scenePlans.setVfx.call({}, { op: 'update', effect: id, attach: { bone: 'handL' } }, { lib });
  assert.equal(lib.items[id].attach.bone, 'handL');
  assert.equal(lib.items[id].attach.prop, undefined);
  assert.throws(() => scenePlans.setVfx.call({}, { op: 'update', effect: id, attach: { bone: 'tail' } }, { lib }), /No bone/);
  r = scenePlans.setVfx.call({}, { op: 'update', effect: id, lightPaint: true }, { lib });
  assert.equal(lib.items[id].trail.life, 0);
  assert.equal(lib.items[id].attach.bone, 'handR');
  r = scenePlans.keyVfx.call({}, { effect: id, t: 1, trail: { on: false, width: 0.08 } }, { lib });
  assert.equal(r.result.key.trail.on, false);
  assert.equal(r.result.key.trail.width, 0.08);
  assert.match(r.summary, /trail/);
  assert.throws(() => scenePlans.keyVfx.call({}, { effect: id, t: 1, trail: { life: 3 } }, { lib }), /trail holds/);
  r = scenePlans.setVfx.call({}, { op: 'update', effect: id, attach: false, trail: false }, { lib });
  assert.equal(lib.items[id].attach, undefined);
  assert.equal(lib.items[id].trail, undefined);
});
