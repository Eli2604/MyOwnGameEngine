// Bodies sculpted, stage 2 (FEAT-379, WP-BODYSCULPT2; docs/engine/people/body.md "Body hair and wet skin"): body hair on the
// arms, chest, armpits, legs and back by sex, age and a growth setting (sim/bodyHair.js, saved with the body, varied by chance
// in a crowd), and wet skin from sweat, rain or a shower (sim/bodyWet.js over the body weather: the water running down,
// dripping off the chin, elbows and fingertips, drying), drawn on both paths (render/bodySkin.js GLSL, render/tslBody.js TSL).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { normalizeBody } from '../src/sim/body.js';
import { sexBody } from '../src/sim/bodyDesign.js';
import { personOf } from '../src/sim/personLooks.js';
import { BODY_HAIR, BH_REGIONS, bodyHairAmounts, bodyHairVec, growthOf, setBodyHair, personGrowth, bodyHairOfBody, lineAt } from '../src/sim/bodyHair.js';
import { BODY_WET, DRIP_SITES, showerOn, runoff, wetBody, sweatBody, bodyWetTest } from '../src/sim/bodyWet.js';
import { createBodyWeather, stepBodyWeather, BW_REGIONS } from '../src/sim/bodyWeather.js';
import { BODY_HAIR_GLSL, WET_SKIN_GLSL, WET_BASE, gf } from '../src/render/bodySkin.js';
import { SKIN_FRAG_DECL, SKIN_FRAG_FN, SKIN_AFTER, SKIN_UNIFORMS, skinUniformValues } from '../src/operator/skinShader.js';
import { dripsFrom } from '../src/render/bodyWeatherFx.js';

const src = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const R = (r) => BW_REGIONS.indexOf(r);

test('body hair by sex, age and growth: a man\'s more than a woman\'s, none on a child or at growth 0, the chest and back later in life', () => {
  assert.deepEqual(BH_REGIONS, ['arms', 'chest', 'armpits', 'legs', 'back']);
  const M = bodyHairAmounts({ sex: 'male', years: 35, growth: 1 }), F = bodyHairAmounts({ sex: 'female', years: 35, growth: 1 });
  for (const r of BH_REGIONS) assert.ok(M[r] >= F[r], `${r}: his ${M[r]}, hers ${F[r]}`);
  assert.ok(M.arms > 0.5 && M.chest > 0.4 && M.armpits > 0.8 && M.legs > 0.6 && M.back > 0, JSON.stringify(M));
  assert.equal(F.chest, 0, 'no chest hair on a woman');
  assert.ok(F.armpits > 0.5, 'her armpits grown out at growth 1');
  for (const r of BH_REGIONS) assert.equal(bodyHairAmounts({ sex: 'male', years: 35, growth: 0 })[r], 0, `growth 0: none (${r})`);
  for (const r of BH_REGIONS) assert.equal(bodyHairAmounts({ sex: 'male', years: 8, growth: 1 })[r], 0, `a child: none (${r})`);
  const half = bodyHairAmounts({ sex: 'male', years: 35, growth: 0.5 });
  assert.ok(half.arms < M.arms && half.arms > 0, 'growth scales it');
  const y18 = bodyHairAmounts({ sex: 'male', years: 18, growth: 1 }), y45 = bodyHairAmounts({ sex: 'male', years: 45, growth: 1 });
  assert.ok(y18.chest < y45.chest * 0.6 && y18.back < y45.back, 'the chest and back come later');
  assert.ok(y18.armpits > 0.5, 'the armpits at 18');
  // the sex's own growth when none is given (a woman's low: shaved or fine)
  assert.ok(bodyHairAmounts({ sex: 'female' }).legs < bodyHairAmounts({ sex: 'male' }).legs);
  assert.equal(lineAt([[0, 0], [10, 1]], 5), 0.5);
  // the uniforms' order: uBH arms, chest, armpits, legs; uBH2 back, growth
  const v = bodyHairVec({ sex: 'male', years: 35, growth: 1 });
  assert.deepEqual(v.slice(0, 5), [M.arms, M.chest, M.armpits, M.legs, M.back]);
  assert.equal(v[5], 1);
});

test('the growth is saved with the body (its layers\' skin), a sex\'s own when none; the Rig\'s slider and human.html set it', () => {
  const B = sexBody('male');
  assert.equal(growthOf(B), BODY_HAIR.growth.male, 'none set: the sex\'s');
  const B2 = setBodyHair(B, 0.3);
  assert.equal(B2.layers.skin.hair, 0.3);
  assert.equal(growthOf(B2), 0.3);
  assert.deepEqual(normalizeBody(JSON.parse(JSON.stringify(B2))), B2, 'saved and loaded the same');
  assert.equal(B2.layers.fat.total, B.layers.fat.total, 'the rest of the body kept');
  assert.equal(setBodyHair(B2, null).layers.skin.hair, undefined, 'null: back to the sex\'s');
  assert.equal(normalizeBody(B).layers.skin.hair, undefined, 'a body without it gains no key (older files compare the same)');
  // an average man with only his growth set keeps it
  const A = setBodyHair(null, 0);
  assert.equal(A.layers.skin.hair, 0);
  assert.equal(growthOf(setBodyHair(sexBody('female'), 1)), 1);
  // the figure's uniforms (a woman's chest none; a man's arms)
  assert.equal(bodyHairOfBody(sexBody('female', {}), 0.3)[1], 0);
  assert.ok(bodyHairOfBody(sexBody('male'), 0.3)[0] > 0.3);
  assert.match(src('src/rig/bodyDesignPanel.js'), /'Body hair', growthOf\(B\)[^\n]*setBodyHair\(now\(\), v\)[^\n]*'designBodyHair'/);
  const page = src('human.html');
  assert.match(page, /&bodyHair=0\.\.1&bodyWet=0\.\.1&sweat=0\.\.1&shower/);
  assert.match(page, /new BodyWetLab\(scene, lab\.figs, wetSt\)/);
  assert.match(page, /bodyWet\.step\(dt/);
});

test('a crowd\'s body hair varies by chance within the rules\' range for each sex, the same for a seed', () => {
  const men = [], women = [];
  for (let s = 1; s <= 60; s++) {
    const P = personOf(s);
    (P.sex === 'woman' || P.body?.preset === 'woman' ? women : men).push(growthOf(P.body));
    assert.deepEqual(personOf(s).body, P.body, 'the same for its seed');
  }
  assert.ok(men.length > 5 && women.length > 5, `${men.length} men, ${women.length} women`);
  const [m0, m1] = BODY_HAIR.person.male, [f0, f1] = BODY_HAIR.person.female;
  assert.ok(men.every((g) => g >= m0 && g <= m1) && women.every((g) => g >= f0 && g <= f1));
  assert.ok(new Set(men).size > 5, 'they differ');
  assert.ok(personGrowth(() => 0, 'male') === m0 && personGrowth(() => 1, 'female') === f1);
});

test('a shower wets him from above, the water runs down and drips off his chin, elbows and fingertips, and he dries', () => {
  const st = createBodyWeather(0);
  bodyWetTest(st, { shower: true }, 2);
  assert.ok(st.m[R('head') * 4] > st.m[R('footL') * 4] + 0.05, 'the head first');
  for (let t = 0; t < 60; t += 0.25) bodyWetTest(st, { shower: true }, 0.25);
  for (const r of BW_REGIONS) assert.ok(st.m[R(r) * 4] > BODY_WET.hold - 0.05, `soaked: ${r} ${st.m[R(r) * 4].toFixed(2)}`);
  assert.deepEqual(Object.keys(st.dripAt), DRIP_SITES);
  for (const s of DRIP_SITES) assert.ok(st.dripAt[s] > 1, `drips off the ${s}: ${st.dripAt[s].toFixed(1)} a second`);
  assert.ok(st.drip >= DRIP_SITES.reduce((a, s) => a + st.dripAt[s], 0) - 1e-6, 'his drip rate the sites\' at least');
  // the shower off: it stops running, the drips stop, he dries
  for (let t = 0; t < 30; t += 0.25) bodyWetTest(st, {}, 0.25);
  for (const s of DRIP_SITES) assert.ok(st.dripAt[s] < 0.2, `the ${s} stopped dripping`);
  const mid = st.m[R('chest') * 4];
  assert.ok(mid < BODY_WET.hold + 0.02 && mid > 0.2, `still wet, not running: ${mid.toFixed(2)}`);
  for (let t = 0; t < 900; t += 1) bodyWetTest(st, {}, 1);
  assert.ok(st.m[R('chest') * 4] < 0.02, 'dry in a quarter of an hour indoors');
});

test('runoff: what a region holds over its hold runs to the region below and off the low points; nothing under it moves', () => {
  const st = createBodyWeather(0);
  st.m[R('foreArmL') * 4] = 1;
  st.m[R('chest') * 4] = BODY_WET.hold - 0.1;
  runoff(st, 0.5);
  assert.ok(st.m[R('foreArmL') * 4] < 1, 'the forearm lost some');
  assert.ok(st.m[R('handL') * 4] > 0, 'to the hand');
  assert.ok(st.dripAt.elbowL > 0, 'and off the elbow');
  assert.equal(st.dripAt.chin, 0);
  assert.equal(st.m[R('chest') * 4], Math.fround(BODY_WET.hold - 0.1), 'under the hold: held');
  assert.equal(st.m[R('belly') * 4], 0);
  // water is kept: what left the forearm is in the hand or went off the elbow
  const s2 = createBodyWeather(0);
  s2.m[R('head') * 4] = 1;
  runoff(s2, 0.25);
  const lost = 1 - s2.m[R('head') * 4];
  assert.ok(Math.abs(s2.m[R('neck') * 4] - lost * 0.7) < 1e-6, 'the head\'s to the neck by its share');
  // sweat over its run runs too (the brow's off the chin)
  const s3 = createBodyWeather(0);
  s3.m[R('head') * 4 + 3] = 1;
  runoff(s3, 0.5);
  assert.ok(s3.m[R('neck') * 4 + 3] > 0 && s3.dripAt.chin > 0);
  // the shower: the head's catch above the shin's
  const s4 = createBodyWeather(0);
  showerOn(s4, 60, 1);
  assert.ok(s4.m[R('head') * 4] > 2 * s4.m[R('shinL') * 4]);
  // in a scene: env.shower in the body weather's step
  const s5 = createBodyWeather(0);
  stepBodyWeather(s5, { T: 20, RH: 0.5, rain: 0, snow: 0, wind: [0, 0], open: 0, shower: 60 }, { speed: 0, stance: 'stand', yaw: 0 }, 1);
  assert.ok(s5.m[R('head') * 4] > 0.05);
});

test('sweat: set by where he sweats, made by effort and heat, standing in beads before it runs', () => {
  const st = createBodyWeather(0);
  sweatBody(st, 0.6);
  assert.ok(st.m[R('back') * 4 + 3] > st.m[R('shinL') * 4 + 3], 'the back more than the shins');
  wetBody(st, 0.4);
  assert.equal(st.m[R('footR') * 4], Math.fround(0.4));
  const s2 = createBodyWeather(0);
  for (let t = 0; t < 240; t += 0.5) bodyWetTest(s2, { effort: 1, heat: 1 }, 0.5);
  assert.ok(s2.heat > 0.8 && s2.m[R('back') * 4 + 3] > BODY_WET.sweat.bead, `hot ${s2.heat.toFixed(2)}, the back's sweat ${s2.m[R('back') * 4 + 3].toFixed(2)}`);
  assert.ok(s2.m[R('back') * 4 + 3] >= s2.m[R('foreArmL') * 4 + 3], 'the back first');
});

test('the drops fall from the sites\' bones: the elbow, the fingertips past the wrist, the chin', () => {
  const bone = (x, y, z) => {
    const o = new THREE.Object3D();
    o.position.set(x, y, z);
    o.updateMatrixWorld();
    return o;
  };
  const B = { head: bone(0, 1.7, 0), foreArmL: bone(0.3, 1.1, 0), handL: bone(0.3, 0.85, 0), foreArmR: bone(-0.3, 1.1, 0), handR: bone(-0.3, 0.85, 0), chest: bone(0, 1.3, 0) };
  const got = [];
  const drips = { spawn: (p) => got.push(p) };
  const parent = new THREE.Object3D();
  const st = { drip: 40, dripAt: { chin: 0, elbowL: 0, elbowR: 0, fingersL: 40, fingersR: 0 } };
  dripsFrom(drips, parent, { bones: B }, st, [0, 0, 0], 1);
  assert.ok(got.length >= 39);
  for (const p of got) assert.ok(Math.abs(p[0] - 0.3) < 0.02 && Math.abs(p[1] - (0.85 - 0.17)) < 0.02, `off the left fingertips: ${p.map((x) => x.toFixed(2))}`);
  got.length = 0;
  dripsFrom(drips, parent, { bones: B }, { drip: 10, dripAt: { chin: 10, elbowL: 0, elbowR: 0, fingersL: 0, fingersR: 0 } }, [0, 0, 0], 1);
  for (const p of got) assert.ok(Math.abs(p[1] - 1.58) < 0.02, 'off the chin');
});

test('drawn in the operator\'s program: the body hair and wet skin GLSL from the rules, the uniforms each figure\'s', () => {
  assert.ok(SKIN_UNIFORMS.includes('uBH') && SKIN_UNIFORMS.includes('uBH2'));
  const U = skinUniformValues();
  assert.deepEqual(U.uBH.value, [0, 0, 0, 0]);
  assert.match(SKIN_FRAG_DECL, /uniform vec4 uBH;uniform vec4 uBH2;/);
  assert.ok(SKIN_FRAG_FN.includes(BODY_HAIR_GLSL) && SKIN_FRAG_FN.includes(WET_SKIN_GLSL));
  assert.ok(SKIN_FRAG_FN.indexOf('int wxRegion(') < SKIN_FRAG_FN.indexOf('void bodyHair('), 'after wxRegion');
  assert.match(SKIN_AFTER, /if\(gSkin&&!gFace&&uBH\.x\+uBH\.y\+uBH\.z\+uBH\.w\+uBH2\.x>0\.\)bodyHair\(p\);/);
  assert.match(SKIN_FRAG_FN, /if\(skin&&W\.x\+W\.w>0\.\)wetSkin\(p,W\.x,W\.w\);/);
  assert.ok(SKIN_FRAG_FN.includes(`sc*=mix(1.,skin?${gf(WET_BASE.dark)}:.6,W.x)`), 'the wet base from the rules');
  for (const s of [BODY_HAIR_GLSL, WET_SKIN_GLSL]) {
    assert.equal(s.split('(').length, s.split(')').length, 'balanced ()');
    assert.equal(s.split('{').length, s.split('}').length, 'balanced {}');
  }
  assert.ok(BODY_HAIR_GLSL.includes(`float F=${gf(BODY_HAIR.look.freq)}`));
  assert.ok(WET_SKIN_GLSL.includes(gf(BODY_WET.look.run.across)) && WET_SKIN_GLSL.includes(gf(BODY_WET.look.bead.freq)));
});

test('the figure\'s uniforms set from his body (operator/sculptLayers.js applySkin), his growth live (bodyHairOn)', async () => {
  const ctx = new Proxy({}, { get: () => () => ({ addColorStop() {} }) });
  globalThis.document ??= { createElement: () => ({ getContext: () => ctx }) };
  const SL = await import('../src/operator/sculptLayers.js');
  const userData = {};
  for (const [k, v] of Object.entries(skinUniformValues())) userData[k] = v;
  const fig = { mat: { userData }, body: sexBody('male'), looks: { age: 0.3 } };
  SL.reliefOn(fig, {});
  assert.ok(userData.uBH.value[0] > 0.3 && userData.uBH.value[2] > 0.5, `his arms and armpits: ${[...userData.uBH.value]}`);
  SL.bodyHairOn(fig, 0);
  assert.deepEqual([...userData.uBH.value], [0, 0, 0, 0], 'shaved');
  fig.body = sexBody('female');
  SL.reliefOn(fig, {});
  assert.equal(userData.uBH.value[1], 0, 'her chest none');
});

test('drawn on the WebGPU path: the figure\'s fragment has the hair and the wet, within the uniform buffers\' limit, normals from surfaceNormalView', async () => {
  const T = src('src/render/tslBody.js');
  assert.ok(!/\bnormalView\b/.test(T.replace(/surfaceNormalView\(\)|never normalView/g, '')), 'no normalView');
  const M = src('src/render/tslMaterials.js');
  assert.match(M, /bodyHairNode\(\{ color: \w+, rough: sr \}/);
  // (the region's wet from the weather's one array (WX), else uWx as its own vec4s; WP-RIVULETS: the rivulets' uRv rows in the
  // same array (WX) or the same vec4s, never a buffer of their own)
  assert.match(M, /vec4s\(FU\.uWx, 18[,)]/);
  assert.ok(M.includes("['uRv', FU0.uRv, RIV_ROWS]") && M.includes('[FU.uRv, RIV_ROWS]'), 'uRv in the weather\'s array or with uWx (WP-GPUVEINS: RIV_ROWS, 6)');
  const W = await import('three/webgpu');
  const { nodeMaterialFor } = await import('../src/render/tslMaterials.js');
  const { pbrContext } = await import('../src/render/pbr.js');
  const { GPU_RULES, uniformBuffersPerStage } = await import('../src/render/gpuPath.js');
  const { makeOperatorMaterial } = await import('../src/operator/shader.js');
  const Rr = new W.WebGPURenderer({ canvas: { getContext: () => null, style: {}, addEventListener() {}, width: 1, height: 1 } });
  Rr._bindings = undefined;
  Rr.hasFeature = () => false;
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(), light = new THREE.DirectionalLight();
  scene.add(light);
  const geo = new THREE.BoxGeometry();
  const n0 = geo.attributes.position.count;
  for (const [name, k] of [['aId', 1], ['aG', 2], ['aAO', 1], ['aUV', 2]]) geo.setAttribute(name, new THREE.BufferAttribute(new Float32Array(n0 * k), k));
  const n = nodeMaterialFor(makeOperatorMaterial(), { ctx: pbrContext(16), fill() {}, wantAll() {} });
  const obj = new THREE.Mesh(geo, n);
  scene.add(obj);
  const oe = console.error, ow = console.warn;
  console.error = console.warn = () => {};
  let b;
  try {
    b = new W.WGSLNodeBuilder(obj, Rr);
    b.scene = scene;
    b.camera = cam;
    b.material = n;
    b.lightsNode = Rr.lighting.getNode(scene, cam);
    b.lightsNode.setLights([light]);
    b.environmentNode = null;
    b.fogNode = null;
    b.build();
  } finally {
    console.error = oe;
    console.warn = ow;
  }
  assert.ok(b.fragmentShader.includes('tsl_bsVn') && b.fragmentShader.includes('tsl_bsH31'), 'the body hair\'s and the beads\' noise');
  const c = uniformBuffersPerStage(b);
  assert.ok(c.fragment <= GPU_RULES.limits.uniformBuffersPerStage, `fragment: ${c.fragment}`);
});

// ---- the lead's shot of stage 1 (human.html?body=male&dress=gym&fatness=0.1&muscle=0.9): grey-green balloon upper arms, pecs
// like breasts, stripes over the ribs. The causes: the outfit's painted clothes (uGOn: the old clothed meshes' sleeves and
// breeches) left on over the bare body under the gym's garments, painting the bare arms; overlapping muscles summed in full (the
// deltoid's cap over the triceps: 3.4 cm out); a pec dome low on the plate with a sharp lower edge; a groove for every muscle's
// edge, and the ribs' lines high.
const ctxP = new Proxy({}, { get: () => () => ({ addColorStop() {} }) });
globalThis.document ??= { createElement: () => ({ getContext: () => ctxP }) };

test('the gym\'s bare man: his arms his skin (the outfit\'s painted clothes off on the bare body), no sleeve covering them; back on dressed again', async () => {
  const Rg = await import('../src/operator/rig.js');
  const CF = await import('../src/operator/clothFigure.js');
  const { dressedAs } = await import('../src/ai/archetypes.js');
  CF.DRAPE_WORKER.on = false;
  const A = await Rg.loadSailorAssets({ lod: 'low', sync: true });
  const anat = await Rg.loadAnatAssets({ lod: 'game', sync: true });
  await Rg.loadAnatAssets({ lod: 'low', sync: true });
  // the bare body's arms are skin (id 1) on the arm's region all along
  const G = anat[0].attributes.aG.array, I = anat[0].attributes.aId.array;
  let arm = 0;
  for (let i = 0; i < I.length; i++) if (Math.round(G[i * 2]) === 1) (arm++, assert.equal(I[i], 1, 'the arm\'s skin'));
  assert.ok(arm > 1000);
  const fig = new Rg.OperatorFigure(A, { zones: false, loadout: 'unarmed' });
  fig.autoDetail = false;
  fig.setOutfit?.({ id: 'period', cloth: [0.62, 0.58, 0.5], waistcoat: [0.3, 0.22, 0.16], breeches: [0.32, 0.27, 0.2] });
  const U = fig.mat.userData.garment;
  assert.equal(U.uGOn.value[0], 1, 'his outfit painted on his clothed meshes');
  fig.setLooks({ skin: 'light', hair: 'short', seed: 7 });
  fig.setBody(sexBody('male', { fatness: 0.1, muscle: 0.9 }));
  fig.setLooks({ ...(fig.looks ?? {}), cloth: dressedAs('gym', 7, { top: false }).looks.cloth });
  await new Promise((r) => setTimeout(r, 50));
  for (let i = 0; i < 3; i++) fig.update(1 / 60);
  assert.ok(fig.cloth?.bare, 'bare under his garments');
  assert.equal(U.uGOn.value[0], 0, 'the painted sleeves and breeches off his bare arms and legs');
  assert.deepEqual(fig.cloth.items.map((it) => it.g.t).sort(), ['boots', 'breeches']);
  assert.deepEqual(fig.cloth.cover.arms, [0, 0], 'nothing covers his arms');
  // a new outfit while bare: still off; dressed in his old meshes again: on
  fig.setOutfit?.({ id: 'period', cloth: [0.5, 0.5, 0.5] });
  assert.equal(U.uGOn.value[0], 0);
  fig.cloth.bareOff();
  assert.equal(U.uGOn.value[0], 1, 'his painted outfit back');
});

test('a muscled man believable: the upper arm, the pecs and the traps within a bodybuilder\'s, no shelf or bulb; the woman and the fat man too', async () => {
  const Rg = await import('../src/operator/rig.js');
  const SL = await import('../src/operator/sculptLayers.js');
  const anat = await Rg.loadAnatAssets({ lod: 'game', sync: true });
  const g = anat[0], P = g.attributes.position.array, G = g.attributes.aG.array, I = g.index.array;
  const most = (B) => {
    const { pos } = SL.bakeBody(g, B, 'person');
    const d = new Float32Array(P.length / 3);
    const m = { upperArm: 0, chest: 0, trunk: 0 };
    for (let i = 0; i < d.length; i++) {
      d[i] = Math.hypot(pos[i * 3] - P[i * 3], pos[i * 3 + 1] - P[i * 3 + 1], pos[i * 3 + 2] - P[i * 3 + 2]);
      const rg = Math.round(G[i * 2]);
      if (rg === 1 && G[i * 2 + 1] < 1) m.upperArm = Math.max(m.upperArm, d[i]);
      if (rg === 0) {
        m.trunk = Math.max(m.trunk, d[i]);
        if (P[i * 3 + 1] > 1.15 && P[i * 3 + 1] < 1.42 && P[i * 3 + 2] > 0.03) m.chest = Math.max(m.chest, d[i]);
      }
    }
    // the steepest step of the move on the chest's front, on a 1 cm grid (a shelf under a breast-like dome: m per m)
    const cell = new Map();
    for (let i = 0; i < d.length; i++) {
      if (Math.round(G[i * 2]) !== 0 || P[i * 3 + 1] < 1.12 || P[i * 3 + 1] > 1.42 || P[i * 3 + 2] < 0.05 || Math.abs(P[i * 3]) > 0.15) continue;
      const k = Math.round(P[i * 3] * 100) + ',' + Math.round(P[i * 3 + 1] * 100);
      const c = cell.get(k) ?? [0, 0];
      (c[0] += d[i]), c[1]++;
      cell.set(k, c);
    }
    let slope = 0;
    for (const [k, c] of cell) {
      const [x, y] = k.split(',').map(Number), up = cell.get(x + ',' + (y + 1));
      if (up) slope = Math.max(slope, Math.abs(c[0] / c[1] - up[0] / up[1]) / 0.01);
    }
    return { ...m, slope };
  };
  const M = most(sexBody('male', { fatness: 0.1, muscle: 0.9 })), M1 = most(sexBody('male', { fatness: 0.05, muscle: 1 }));
  for (const X of [M, M1]) {
    assert.ok(X.upperArm < 0.028, `the upper arm out ${(X.upperArm * 1000).toFixed(1)} mm (a bodybuilder's ~2.5 cm)`);
    assert.ok(X.chest < 0.02, `the pecs out ${(X.chest * 1000).toFixed(1)} mm: a plate, not breasts`);
    assert.ok(X.trunk < 0.032, `(3.6 cm at muscle 0.9 before) the traps and lats ${(X.trunk * 1000).toFixed(1)} mm`);
    assert.ok(X.slope < 0.95, `the chest's steepest step ${X.slope.toFixed(2)} (1.05 and 1.21 before): no shelf`);
  }
  const F = most(sexBody('female')), FAT = most(sexBody('male', { fatness: 0.9 }));
  assert.ok(F.chest > M.chest + 0.015, 'her breasts stand out more than his pecs');
  assert.ok(FAT.trunk > 0.06 && FAT.upperArm < 0.03, 'the fat man\'s belly, his arms soft, not ballooned');
});
