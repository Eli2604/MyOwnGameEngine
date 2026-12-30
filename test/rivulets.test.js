// The rivulets on wet skin running down (WP-RIVULETS, round 310, FEAT-379; the user's answer 379f; docs/engine/people/body.md
// "Body hair and wet skin"): sim/bodyWet.js rivuletFlow keeps each region's phase (m run along its lie) by the world's gravity
// along the lie and the region's wet, close up only (the people's ladder's rungs up to bodyWet.json rivulets.maxRung); the
// shaders (render/bodySkin.js GLSL, render/tslBody.js TSL) move the stripes and the gaps between the drops by it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { BODY_WET, RIV_N, RIV_GATE, RIV_WRIST, RIV_ROWS, rivuletOn, rivuletSpeed, rivuletFlow, wetBody } from '../src/sim/bodyWet.js';
import { createBodyWeather, BW_REGIONS } from '../src/sim/bodyWeather.js';
import { WET_SKIN_GLSL, gf } from '../src/render/bodySkin.js';
import { SKIN_FRAG_DECL, SKIN_UNIFORMS, skinUniformValues, VEIN_FRAMES } from '../src/operator/skinShader.js';
import { rivuletsOnFigure } from '../src/operator/bodyWeatherFig.js';

const src = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const R = (r) => BW_REGIONS.indexOf(r);
const F = BODY_WET.rivulets, RN = BODY_WET.look.run;
const wetState = (v = 1) => wetBody(createBodyWeather(0), v);
// (standing: every lie's world-up share as in the bind pose: the trunk's and legs' up (1))
const standing = () => new Float32Array(BW_REGIONS.length).fill(1);

test('the rules: a rung threshold, speeds and the lie of every region', () => {
  assert.ok(Number.isInteger(F.maxRung) && F.maxRung >= 0 && F.maxRung <= 1, 'the closest rung(s) only');
  assert.ok(F.speed > 0 && F.speed < 0.5, `speed ${F.speed} m/s`);
  assert.ok(F.least > 0 && F.least <= 1 && F.wrap > 1);
  for (const r of BW_REGIONS) assert.ok(Array.isArray(F.lie[r]) && ['up', 'u', 'f'].includes(F.lie[r][1]), `the lie of ${r}`);
  assert.ok(RN.trail >= 0 && RN.trail < 1, 'the stripes creep slower than the drops run');
  assert.ok(RN.gap.freq > 0 && RN.gap.edge[0] < RN.gap.edge[1]);
  // (WP-GPUVEINS: 24, 6 vec4: the 18 regions, the gate, one unused, the wrist bands' two)
  assert.equal(RIV_N, 24);
  assert.equal(RIV_ROWS, 6);
  assert.equal(RIV_GATE, BW_REGIONS.length);
  assert.equal(RIV_WRIST, 20);
  assert.deepEqual(F.wrist.wet, ['handL', 'handR'], 'the bands wet as the hands\' regions (the shader\'s 10 + sx: his left first)');
  assert.deepEqual(F.wrist.lie, [['foreArmL', 'f'], ['foreArmR', 'f']], 'along the forearms (the shader\'s bsLie there)');
});

test('the drops run downhill over time: down the standing trunk, towards the elbow on a raised forearm', () => {
  // (up: the lie's world-up share; the water runs against it)
  assert.ok(rivuletSpeed(1, 1) < 0, 'the lie pointing up: the water runs back along it');
  assert.ok(rivuletSpeed(1, -1) > 0, 'the lie pointing down: the water runs along it');
  assert.equal(rivuletSpeed(1, 0), 0, 'level: nothing runs along it');
  const st = wetState(1);
  const ups = standing();
  // the left forearm raised: its lie (elbow → wrist) straight up; the right one hanging: its lie down
  ups[R('foreArmL')] = 1;
  ups[R('foreArmR')] = -1;
  let last = 0;
  for (let k = 0; k < 10; k++) {
    rivuletFlow(st, ups, 0, 0.1);
    assert.ok(st.rv[R('chest')] < last, 'down the chest, step by step');
    last = st.rv[R('chest')];
  }
  assert.ok(Math.abs(st.rv[R('chest')] + F.speed * 1) < 1e-4, `1 s at full wet straight down: ${F.speed} m (${st.rv[R('chest')]})`);
  assert.ok(st.rv[R('foreArmL')] < 0, 'the raised forearm\'s back along its lie: towards the elbow');
  assert.ok(st.rv[R('foreArmR')] > 0, 'the hanging forearm\'s on along its lie: towards the wrist');
  assert.equal(st.rv[RIV_GATE], 1, 'running: the gate open');
});

test('nothing moves past the rung threshold: the phases held, the gate shut (the still rivulets)', () => {
  const st = wetState(1);
  rivuletFlow(st, standing(), 0, 0.5);
  const held = Float32Array.from(st.rv);
  for (const rung of [F.maxRung + 1, 2, 3, null, undefined, -1]) {
    rivuletFlow(st, standing(), rung, 1);
    for (let i = 0; i < BW_REGIONS.length; i++) assert.equal(st.rv[i], held[i], `rung ${rung}: ${BW_REGIONS[i]} held`);
    assert.equal(st.rv[RIV_GATE], 0, `rung ${rung}: the gate shut`);
    assert.equal(rivuletOn(rung), false);
  }
  for (let r = 0; r <= F.maxRung; r++) assert.ok(rivuletOn(r), `rung ${r} runs`);
  // and back close: running on from where it was
  rivuletFlow(st, standing(), 0, 0.5);
  assert.ok(st.rv[R('chest')] < held[R('chest')] && st.rv[RIV_GATE] === 1);
});

test('the speeds come from the rules and the wet: none under the rivulets\' start, least there, full at full', () => {
  assert.equal(rivuletSpeed(RN.from - 0.01, 1), 0, 'under the start: no rivulets, nothing runs');
  assert.equal(rivuletSpeed(0, 1), 0);
  const full = -rivuletSpeed(RN.full, 1);
  assert.ok(Math.abs(full - F.speed) < 1e-9, `full: ${full}`);
  const low = -rivuletSpeed(RN.from + 1e-4, 1);
  assert.ok(low > 0 && Math.abs(low - F.speed * F.least) < 1e-3 * F.speed, `at the start: least × speed (${low})`);
  const mid = -rivuletSpeed((RN.from + RN.full) / 2, 1);
  assert.ok(mid > low && mid < full, 'the wetter the faster');
  // other rules: twice the speed, twice the run
  const R2 = { ...BODY_WET, rivulets: { ...F, speed: F.speed * 2 } };
  const a = wetState(1), b = wetState(1);
  rivuletFlow(a, standing(), 0, 1);
  rivuletFlow(b, standing(), 0, 1, R2);
  assert.ok(Math.abs(b.rv[R('belly')] - 2 * a.rv[R('belly')]) < 1e-6, 'the rules\' speed');
  const R3 = { ...BODY_WET, rivulets: { ...F, maxRung: 2 } };
  const c = wetState(1);
  rivuletFlow(c, standing(), 2, 1, R3);
  assert.ok(c.rv[R('belly')] < 0, 'the rules\' threshold');
  // a dry region stays still; the phase wraps at the rules' wrap
  const d = wetState(0);
  rivuletFlow(d, standing(), 0, 10);
  assert.ok([...d.rv.slice(0, BW_REGIONS.length)].every((x) => x === 0), 'dry: nothing runs');
  const e = wetState(1);
  for (let k = 0; k < 100; k++) rivuletFlow(e, standing(), 0, F.wrap / F.speed / 30);
  assert.ok(Math.abs(e.rv[R('chest')]) < F.wrap, 'wrapped');
});

test('on his figure: each region\'s lie turned by its bone; a raised forearm\'s rivulets towards the elbow; far off still', () => {
  const bones = {};
  const root = new THREE.Object3D();
  for (const [b] of Object.values(F.lie)) if (!bones[b]) root.add((bones[b] = new THREE.Object3D()));
  // his left forearm raised: its bone turned so that its lie (elbow → wrist, VEIN_FRAMES[1].f) points straight up
  const f = new THREE.Vector3(...VEIN_FRAMES[1].f).normalize();
  bones.foreArmL.quaternion.setFromUnitVectors(f, new THREE.Vector3(0, 1, 0));
  // (his right one hanging: its lie straight down)
  bones.foreArmR.quaternion.setFromUnitVectors(new THREE.Vector3(...VEIN_FRAMES[0].f).normalize(), new THREE.Vector3(0, -1, 0));
  root.updateMatrixWorld(true);
  const userData = skinUniformValues();
  const fig = { mat: { userData }, bones, rung: 0, bwOwner: wetState(1) };
  assert.ok(rivuletsOnFigure(fig, 0.5));
  const P = userData.uRv.value;
  assert.equal(P.length, RIV_N);
  assert.equal(P[RIV_GATE], 1);
  assert.ok(P[R('foreArmL')] < 0, `the raised forearm's towards the elbow: ${P[R('foreArmL')]}`);
  assert.ok(P[R('foreArmR')] > 0, `the hanging forearm's towards the wrist:${P[R('foreArmR')]}`);
  assert.ok(P[R('chest')] < 0 && P[R('thighL')] < 0, 'down the trunk and the legs');
  // (WP-GPUVEINS: the wrist bands by their forearms' lie, not the hands' (at rest here: their lie up, their water down it))
  assert.ok(P[R('handR')] < 0, `the right hand's own down its lie: ${P[R('handR')]}`);
  assert.ok(P[RIV_WRIST + 1] > 0, `the right wrist band (forearm hanging) on along the forearm, towards the hand: ${P[RIV_WRIST + 1]}`);
  assert.ok(P[RIV_WRIST] < 0, `the left wrist band (forearm raised) back towards the elbow: ${P[RIV_WRIST]}`);
  // the far rung: the gate shut, nothing runs on
  const held = Float32Array.from(P);
  fig.rung = 2;
  rivuletsOnFigure(fig, 1);
  assert.equal(P[RIV_GATE], 0);
  for (let i = 0; i < BW_REGIONS.length; i++) assert.equal(P[i], held[i]);
  assert.equal(rivuletsOnFigure(fig, 1), false, 'still and shut: nothing written');
});

test('drawn on both paths: the GLSL from the rules, the uniform each figure\'s; the TSL the same, its rows in the weather\'s array', () => {
  assert.ok(SKIN_UNIFORMS.includes('uRv'));
  assert.equal(skinUniformValues().uRv.value.length, RIV_N);
  assert.match(SKIN_FRAG_DECL, /uniform vec4 uRv\[6\];/);
  assert.ok(WET_SKIN_GLSL.includes('float g=uRv[4].z,f=uRv[k/4][k%4]*g;'), 'the region\'s phase × the gate (uRv[4].z: RIV_GATE 18)');
  // (WP-GPUVEINS: the arm mesh's band past the wrist, the hand's region 10 + sx on part 1, reads RIV_WRIST + sx)
  assert.ok(WET_SKIN_GLSL.includes('int k=wxRegion(p);if(k>9&&vG.x<1.5)k+=10;float g='), 'the wrist band\'s own phase');
  for (const x of [RN.trail, RN.gap.freq, RN.gap.morph, RN.gap.wet, RN.gap.edge[0], RN.gap.edge[1]]) assert.ok(WET_SKIN_GLSL.includes(gf(x)), `the rules' ${x}`);
  assert.equal(WET_SKIN_GLSL.split('(').length, WET_SKIN_GLSL.split(')').length, 'balanced ()');
  const T = src('src/render/tslBody.js');
  assert.match(T, /export function wetSkinNode\(s, \{ p, vG, W, Rv = null \}\)/);
  assert.ok(T.includes('RN.gap') && T.includes('RN.trail'));
  assert.ok(T.includes('k0.greaterThan(9.5).and(vG.x.lessThan(1.5)), k0.add(RIV_WRIST - 10), k0)'), 'the TSL\'s wrist band the same');
  assert.ok(!/\bnormalView\b/.test(T.replace(/surfaceNormalView\(\)|never normalView/g, '')), 'no normalView');
  const M = src('src/render/tslMaterials.js');
  assert.ok(M.includes("['uRv', FU0.uRv, RIV_ROWS]") && M.includes('WX.at.uRv'), 'uRv\'s rows in the one weather array');
  assert.equal((M.match(/wetSkinNode\([^)]*Rv/g) ?? []).length, 2, 'the body\'s and the ICT head\'s');
  assert.match(src('src/operator/rig.js'), /rivuletsOnFigure\(this, dt\);/);
});

test('the wrist bands (WP-GPUVEINS, 767): their own phase, by the hand\'s wet along their own lie, not the hand\'s phase', () => {
  const st = wetState(1);
  const ups = new Float32Array(RIV_N).fill(1);
  // the hands' lie pointing down (the hands hanging upside down past the wrists), the bands' (the forearms') up
  ups[R('handL')] = -1;
  ups[R('handR')] = -1;
  ups[RIV_WRIST] = 1;
  ups[RIV_WRIST + 1] = 1;
  rivuletFlow(st, ups, 0, 1);
  assert.ok(st.rv[R('handL')] > 0 && st.rv[R('handR')] > 0, 'the hands\' on along theirs');
  assert.ok(st.rv[RIV_WRIST] < 0 && st.rv[RIV_WRIST + 1] < 0, 'the bands back along theirs: the other way, as their lie says');
  assert.ok(Math.abs(st.rv[RIV_WRIST] + F.speed) < 1e-4, 'at the hand\'s (full) wet\'s speed');
  // a dry hand: its band still, whatever the forearm's wet
  const d = wetState(1);
  d.m[R('handR') * 4] = 0;
  rivuletFlow(d, ups, 0, 1);
  assert.equal(d.rv[RIV_WRIST + 1], 0, 'dry: still');
  assert.ok(d.rv[RIV_WRIST] < 0, 'the other side\'s runs');
  // beyond the rung: held, as every region
  const held = Float32Array.from(st.rv);
  rivuletFlow(st, ups, F.maxRung + 1, 1);
  assert.equal(st.rv[RIV_WRIST], held[RIV_WRIST]);
  // the shaders: the band\'s region (the hand\'s, 10 + sx, on the arm\'s part) moved to RIV_WRIST + sx, so it reads row 5
  for (const sx of [0, 1]) {
    const k = 10 + sx + (RIV_WRIST - 10);
    assert.equal(k, RIV_WRIST + sx);
    assert.ok(k >> 2 < RIV_ROWS, `row ${k >> 2} within uRv[${RIV_ROWS}]`);
  }
});
