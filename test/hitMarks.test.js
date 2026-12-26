// FEAT-273 (WP-WOUNDS): a hit marks him where it struck: the wound on his skin by the weapon (a cut, a stab, a puncture,
// a bruise) in the scars' slots, the blood on his skin and the garment over it through his trace map's stain, the hole in
// the garment; by the weapon and the force (src/files/rules/hitMarks.json); kept until healed or washed; a figure never
// hit pays nothing.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { markOf, forceK, markHit, addMark, woundSlots, holeSlots, healMarks, washMarks, HIT_MARKS, freshness } from '../src/sim/hitMarks.js';
import { TraceMap, TR_REGIONS, regionDist, FLUIDS } from '../src/sim/traceMap.js';
import { hitMarksOn, clearHitMarks } from '../src/operator/hitMarksFig.js';
import { createSimulation } from '../src/sim/createSimulation.js';
import { shoot } from '../src/sim/wounds.js';

const R = (name) => TR_REGIONS.indexOf(name);

test('each weapon its mark: rounds a puncture, blades a cut, points a stab, blunt force a bruise; fire and a sting none', () => {
  assert.equal(markOf('rifle').type, 'puncture');
  assert.equal(markOf('bullet').type, 'puncture');
  assert.equal(markOf('arrow').type, 'puncture');
  assert.equal(markOf('katana').type, 'cut');
  assert.equal(markOf('warAxe').type, 'cut');
  assert.equal(markOf('knife').type, 'stab');
  assert.equal(markOf('fist').type, 'bruise');
  assert.equal(markOf('mace').type, 'bruise');
  assert.equal(markOf('sting'), null);
  assert.equal(markOf('fire'), null);
  // the Rig's forces as weapons
  for (const [f, w] of Object.entries(HIT_MARKS.rig)) if (f !== '_') assert.ok(markOf(w), `${f} → ${w}`);
  assert.equal(HIT_MARKS.rig.fire, undefined, 'fire leaves no wound (burns later)');
});

test('the size by the weapon and the force: a harder blow and a heavier weapon a bigger wound, within the rules\' bounds', () => {
  assert.equal(forceK(0), HIT_MARKS.force.min);
  assert.equal(forceK(100), HIT_MARKS.force.max);
  const e = {};
  const at = [0, 1.25, 0.15];
  const soft = addMark(e, { p: at, kind: 'katana', dmg: 0.4, dir: [1, 0, 0] });
  const hard = addMark(e, { p: at, kind: 'katana', dmg: 1.5, dir: [1, 0, 0] });
  assert.ok(hard.len > soft.len * 1.4 && hard.blood > soft.blood, `${soft.len.toFixed(3)} → ${hard.len.toFixed(3)} m`);
  const pistol = addMark(e, { p: at, kind: 'pistol', dmg: 0.65 }), mg = addMark(e, { p: at, kind: 'mg', dmg: 1.25 });
  assert.ok(mg.hole.w > pistol.hole.w && mg.w > pistol.w, 'a machine gun\'s hole wider than a pistol\'s');
  assert.equal(pistol.len, 0, 'a round hole');
  const axe = addMark(e, { p: at, kind: 'warAxe', dmg: 1.35 }), knife = addMark(e, { p: at, kind: 'knife', dmg: 0.75 });
  assert.ok(axe.len > knife.len * 2, 'a war axe\'s cut longer than a knife\'s slit');
  const fist = addMark(e, { p: at, kind: 'fist', dmg: 0.2 });
  assert.equal(fist.blood, 0, 'a bruise does not bleed');
  assert.equal(fist.hole, null, 'nor holes his shirt');
  // (a cut's line along the blow's way over the skin: a blow from his left across his chest a level line)
  assert.ok(Math.abs(hard.tan[0]) > 0.9 && Math.abs(hard.tan[1]) < 0.2);
  assert.ok(e.hitMarks.length <= HIT_MARKS.max, 'the oldest dropped past the max');
});

test('a hit in the simulation marks him where it went in, on the segment it struck, whatever his stance', () => {
  const e = { p: [3, 0, 2], yaw: 0.7 };
  // a point on his chest's front, in the world
  const c = Math.cos(e.yaw), s = Math.sin(e.yaw);
  const local = [0.05, 1.3, 0.12];
  const world = [e.p[0] + local[0] * c + local[2] * s, local[1], e.p[2] - local[0] * s + local[2] * c];
  const m = markHit(e, world, 'rifle', { dir: [-s, 0, -c], dmg: 1, t: 10 });
  assert.ok(m, 'marked');
  assert.equal(TR_REGIONS[m.r], 'chest');
  assert.ok(Math.abs(m.p[1] - 1.3) < 0.04 && m.p[2] > 0.08, `on his chest's front: ${m.p.map((v) => v.toFixed(2))}`);
  assert.ok(regionDist(m.p, m.r) < 0.01, 'on the chart\'s surface');
  assert.equal(m.t, 10);
  // lying on his back: still on the segment struck
  const L = { p: [0, 0, 0], yaw: 0, dead: true, anim: 'die' };
  const ml = markHit(L, [0.25, 0.1, 0.05], 'knife', { dir: [0, -1, 0], dmg: 0.75 });
  if (ml) assert.ok(ml.r >= 0);
  assert.equal(markHit(e, [40, 0, 0], 'rifle', {}), null, 'a miss marks nothing');
});

test('wound() in the simulation leaves the mark (sim/wounds.js), with the blood tint on his masks further off', () => {
  const sim = createSimulation({ world: { size: [12, 3, 4], h: 0.1, ground: 'stone' }, objects: [{ type: 'enemy', params: { count: 1, spread: 0 }, x: 5, z: 2 }], noFire: true });
  const w = sim.world, e = w.enemies[0];
  e.yaw = -Math.PI / 2;
  e.armour = false;
  e.helmet = false;
  e.gearArmour = null;
  e.armourLevel = null;
  e.bw = { stain: new Float32Array(TR_REGIONS.length * 4), version: 0 };
  for (let i = 0; i < 20 && !e.hitMarks?.length; i++) shoot(sim, [2, 1.3, e.p[2]], [1, 0, 0], { weapon: 'rifle' });
  assert.ok(e.hitMarks?.length, 'a round that hit him marked him');
  const m = e.hitMarks[0];
  assert.equal(m.type, 'puncture');
  assert.ok(m.hole && m.blood > 0);
  assert.ok(e.bw.stain[m.r * 4 + 3] > 0, 'his region tinted for the middle distance');
  assert.ok(e.bw.stain[m.r * 4] > e.bw.stain[m.r * 4 + 2] * 3, 'red');
});

test('the skin\'s slots: newest first, a wound open and fresh closing as it heals, a bruise yellowing; healed ones gone', () => {
  const e = {};
  addMark(e, { p: [0, 1.25, 0.15], kind: 'fist', dmg: 0.2, t: 0 });
  addMark(e, { p: [0.1, 1.0, 0.14], kind: 'katana', dmg: 1, t: 0, dir: [1, 0, 0] });
  let S = woundSlots(e.hitMarks, 0, 4);
  assert.equal(S.length, 2);
  assert.ok(S[0][0][3] > 0 && S[0][1][3] === 1, 'the cut first: a width, fresh');
  assert.ok(S[1][0][3] < 0 && S[1][1][3] === 0, 'the bruise: its radius < 0, age 0');
  assert.ok(Math.hypot(S[0][1][0] - S[0][0][0], S[0][1][1] - S[0][0][1], S[0][1][2] - S[0][0][2]) > 0.05, 'a cut a line');
  const half = HIT_MARKS.types.bruise.healS / 2;
  S = woundSlots(e.hitMarks, half, 4);
  assert.ok(S[0][1][3] < 1 && S[0][1][3] > 0.4, 'the cut closing');
  assert.ok(Math.abs(S[1][1][3] - 0.5) < 0.01, 'the bruise half way to yellow');
  assert.equal(woundSlots(e.hitMarks, 0, 1).length, 1, 'no more than the slots free');
  assert.equal(woundSlots(e.hitMarks, HIT_MARKS.types.bruise.healS + 1, 4).length, 1, 'the bruise healed, the cut not yet');
  assert.equal(freshness(e.hitMarks[1], 1e9), 0);
  assert.equal(holeSlots(e.hitMarks).length, 1, 'only the blade went through his clothes');
  assert.equal(healMarks(e, HIT_MARKS.types.bruise.healS + 1), 1);
  assert.equal(healMarks(e), 0);
  assert.equal(e.hitMarks, null);
});

test('the blood on his map: on his skin and the garment over it, red, fresh; a mark older than its drying painted dry; washed not again', () => {
  const map = new TraceMap(32, { cloth: ['chest', 'belly', 'back'] });
  const fig = { traces: { map }, cloth: null, mat: null, lod: [] };
  const e = {};
  const p = [0.05, 1.3, 0.15];
  addMark(e, { p, kind: 'rifle', dmg: 1, t: 0 });
  assert.equal(hitMarksOn(fig, e, 0), true);
  const skin = map.read(0, p), cloth = map.read(1, p);
  assert.ok(skin.stain > 0.05 && cloth.stain > 0.05, `on the skin ${skin.stain.toFixed(2)} and the shirt ${cloth.stain.toFixed(2)}`);
  assert.ok(cloth.col[0] > cloth.col[1] * 4, 'blood red');
  assert.ok(skin.dry < 0.2, 'fresh');
  assert.equal(fig.woundSlots.length, 1);
  // painted once only
  const st = cloth.stain;
  hitMarksOn(fig, e, 0.1);
  assert.equal(map.read(1, p).stain, st);
  // an old one on a new map: dry
  const map2 = new TraceMap(32, {});
  const fig2 = { traces: { map: map2 }, lod: [] };
  const old = {};
  const q = [-0.32, 1.25, 0.06];
  addMark(old, { p: q, kind: 'katana', dmg: 1, t: 0, dir: [0, -1, 0] });
  hitMarksOn(fig2, old, FLUIDS.blood.dryS * 3);
  const r = map2.read(0, q);
  assert.ok(r.stain > 0 && r.dry > 0.9 && r.flow < 0.05, `dry ${r.dry.toFixed(2)}, its liquid gone`);
  // washed (wading to his chest): not painted on his next map
  washMarks(old, 2);
  const map3 = new TraceMap(32, {});
  hitMarksOn({ traces: { map: map3 }, lod: [] }, old, 0);
  assert.equal(map3.read(0, q).stain, 0);
});

test('the garments\' holes in each garment\'s uniforms; another one taking the figure takes them off', () => {
  const U = () => ({ uHoA: { value: new Float32Array(16) }, uHoB: { value: new Float32Array(16) }, uHoN: { value: new Float32Array(16) } });
  const fig = { cloth: { items: [{ mat: { userData: { cloth: U() } } }, { mat: { userData: { cloth: U() } } }] }, lod: [] };
  const e = {};
  addMark(e, { p: [0, 1.25, 0.15], kind: 'katana', dmg: 1, t: 0, dir: [1, 0, 0] });
  hitMarksOn(fig, e, 0);
  for (const it of fig.cloth.items) {
    const C = it.mat.userData.cloth;
    assert.ok(C.uHoA.value[3] > 0, 'its width');
    assert.ok(Math.abs(C.uHoA.value[0] - C.uHoB.value[0]) > 0.04, 'a cut a tear along it');
    assert.ok(C.uHoN.value[2] > 0.8, 'its normal out of his chest');
  }
  hitMarksOn(fig, {}, 0);
  assert.equal(fig.hitMarksOf, null);
  assert.equal(fig.woundSlots, null);
  assert.equal(fig.cloth.items[0].mat.userData.cloth.uHoA.value[3], 0);
});

test('a figure never hit pays nothing: no fields set, nothing painted', () => {
  const map = new TraceMap(16, {});
  const fig = { traces: { map }, lod: [] };
  const before = JSON.stringify(Object.keys(fig));
  assert.equal(hitMarksOn(fig, {}, 0), false);
  assert.equal(JSON.stringify(Object.keys(fig)), before);
  assert.equal(map.act.length, 0);
  clearHitMarks({ cloth: null });
});

test('the skin\'s program draws a wound in a scar slot (b.w its freshness) and the garment\'s discards its hole', async () => {
  const fs = await import('node:fs');
  const skin = fs.readFileSync(new URL('../src/operator/skinShader.js', import.meta.url), 'utf8');
  assert.match(skin, /l=uScB\[i\]\.w/);
  assert.match(skin, /vec3\(\.3,\.015,\.02\),l\)/, 'fresh: dark red');
  const { clothMaterial } = await import('../src/operator/clothFigure.js');
  const mat = clothMaterial({ t: 'shirt', mat: 'cotton', col: '#556b2f', col2: '#556b2f', print: 'plain' });
  const C = mat.userData.cloth;
  assert.ok(C.uHoA.value.length === 16 && C.uHoB.value.length === 16 && C.uHoN.value.length === 16);
  const cloth = fs.readFileSync(new URL('../src/operator/clothFigure.js', import.meta.url), 'utf8');
  assert.match(cloth, /if\(d<r\)discard;/);
});

test('the skin\'s slots on the figure: his own scars kept, the wounds after them, his bruises in what is left (operator/rig.js showBruises)', async () => {
  const { OperatorFigure } = await import('../src/operator/rig.js');
  const a = new Float32Array(16), b = new Float32Array(16);
  a.set([0, 1.5, 0.1, 0.004], 0);
  b.set([0.05, 1.5, 0.1, 0], 0);
  const me = { mat: { userData: { uScA: { value: a }, uScB: { value: b }, uSkM: { value: [1, 0, 0, 0] }, scarBase: 1 } }, bruises: [{ zone: 'torso', age: 0.2 }], woundSlots: [[[0, 1.2, 0.15, 0.004], [0.06, 1.2, 0.15, 1]]] };
  OperatorFigure.prototype.showBruises.call(me);
  assert.equal(me.mat.userData.uSkM.value[0], 3);
  assert.equal(a[3], Math.fround(0.004), 'his own scar');
  assert.equal(b[7], 1, 'the wound, fresh');
  assert.ok(a[11] < 0, 'the bruise');
  // shown again with the wound healed off: his scar still his
  me.woundSlots = [];
  OperatorFigure.prototype.showBruises.call(me);
  assert.equal(me.mat.userData.uSkM.value[0], 2);
  assert.equal(a[3], Math.fround(0.004));
  assert.ok(a[7] < 0, 'the bruise moved up');
});
