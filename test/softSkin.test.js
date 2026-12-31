import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installFakeDom } from './fakeDom.js';
import { normalizeBody, bodyPreset } from '../src/sim/body.js';
import { layersPreset, LAYER_PRESETS } from '../src/sim/bodyLayers.js';
import { templateGarment } from '../src/sim/clothPattern.js';
import { jiggleSpec, JIG_N } from '../src/sim/bodyDesign.js';
import { SOFT_SKIN, clothFollow, bandOf, pressValues, sitsOn, easeTo } from '../src/sim/softSkin.js';
import { lumpWeights, pressWeights, bandProfile, clothSoftAttrs, CLOTH_SOFT_VERT, CLOTH_SOFT_DECL, JIGGLE_VERT, JIGGLE_VERT_DECL } from '../src/operator/jiggleShader.js';

// FEAT-24 (WP-JIGGLE): the soft skin under the clothes by patterns. The garments fitted to his body follow the jiggle of
// the lumps under them (each vertex the body's own weights at its nearest point: operator/jiggleShader.js
// clothSoftAttrs); a tight waistband presses his flesh in with the bulge above and below it; a seat flattens his
// buttocks and thighs (sim/softSkin.js, src/files/rules/softSkin.json; operator/rig.js pressStep).

const doc = installFakeDom();
const mk = doc.createElement.bind(doc);
const ctx = new Proxy({}, { get: () => () => ({ addColorStop() {} }) });
doc.createElement = (t) => Object.assign(mk(t), t === 'canvas' ? { getContext: () => ctx } : {});
globalThis.requestAnimationFrame ??= (f) => setTimeout(f, 0);
globalThis.cancelAnimationFrame ??= (i) => clearTimeout(i);
const { loadOperatorAssets, loadAnatAssets, OperatorFigure } = await import('../src/operator/rig.js');
const { clearDrapes, clothMaterial } = await import('../src/operator/clothFigure.js');
const A = await loadOperatorAssets({ lod: 'low', sync: true, distant: false });
await loadAnatAssets({ lod: 'low', sync: true });

const built = (b) => {
  const P = LAYER_PRESETS[b];
  return normalizeBody({ ...(P.bones ? bodyPreset(P.bones) : {}), layers: layersPreset(b) });
};
const settle = async (f, n = 3) => {
  for (let i = 0; i < n; i++) {
    await new Promise((r) => setTimeout(r, 0));
    f.update(1 / 30);
  }
};

test('the numbers: a soft cloth follows the lumps more than a stiff one, every cloth out of the skin whole; the band by the build, the seat by its clips', () => {
  const [cs, , co] = clothFollow('silk'), [ls, lp, lo] = clothFollow('leather');
  assert.ok(cs > ls && cs <= 1 && ls >= SOFT_SKIN.follow.stiff - 1e-9, `silk ${cs}, leather ${ls}`);
  assert.equal(co, 1);
  assert.equal(lo, 1);
  assert.equal(lp, SOFT_SKIN.follow.press);
  // the band: the trousers' top edge, the tightest of the garments that have one; none without
  const D = (ys) => ({ n: ys.length, pos: Float32Array.from(ys.flatMap((y) => [0, y, 0])) });
  const b = bandOf([{ t: 'tshirt' }, { t: 'apron' }, { t: 'trousers' }], [D([1.4, 1.0]), D([0.99, 0.5]), D([1.02, 0.1])]);
  assert.equal(b.t, 'trousers');
  assert.ok(Math.abs(b.c - (1.02 - SOFT_SKIN.band.half)) < 1e-6 && b.h === SOFT_SKIN.band.half);
  assert.equal(bandOf([{ t: 'tshirt' }], [D([1.4])]), null);
  // the press by the soft tissue at his belly and seat: the heavy man's deeper than the lean man's, within its most
  const heavy = pressValues(jiggleSpec(built('obese')), b, 1), lean = pressValues(jiggleSpec(built('lean')), b, 1);
  assert.ok(heavy[2] > lean[2] * 1.5 && heavy[2] <= SOFT_SKIN.band.max + 1e-9, `the band ${heavy[2]} against ${lean[2]}`);
  assert.ok(Math.abs(heavy[3] - heavy[2] * SOFT_SKIN.band.bulge) < 1e-6, 'the bulge by the depth');
  assert.ok(heavy[4] > lean[4] && heavy[4] <= SOFT_SKIN.sit.max + 1e-9 && heavy[5] > 0, `the seat ${heavy[4]} against ${lean[4]}`);
  assert.deepEqual([...pressValues(jiggleSpec(built('obese')), null, 0)], [0, 0, 0, 0, 0, 0, 0, 0], 'standing with no band: nothing');
  // the band's profile: in under it, out above and below it, nothing far off
  assert.ok(bandProfile(heavy[0], heavy) < -heavy[2] * 0.99);
  const up = bandProfile(heavy[0] + heavy[1] + SOFT_SKIN.band.edge + SOFT_SKIN.band.reach / 2, heavy);
  const down = bandProfile(heavy[0] - heavy[1] - SOFT_SKIN.band.edge - SOFT_SKIN.band.reach / 2, heavy);
  assert.ok(Math.abs(up - heavy[3]) < 1e-6 && Math.abs(down - heavy[3]) < 1e-6, `the bulge ${up}, ${down}`);
  assert.equal(bandProfile(heavy[0] + 0.2, heavy), 0);
  // the clips that sit him
  for (const c of ['sitChair', 'eatSit', 'sitGround', 'eatGround', 'carDrive', 'carSit', 'boatSit', 'deskSit', 'kingSit']) assert.ok(sitsOn(c), c);
  for (const c of ['idle', 'walk', 'run', 'crouch', 'prone', 'kneelShoot']) assert.ok(!sitsOn(c), c);
  const e = easeTo(0, 1, SOFT_SKIN.sit.ease);
  assert.ok(e > 0.6 && e < 0.7, 'eased in over its time');
});

test('the body\'s weights in JS are the shader\'s: the belly in front, the seat behind, a thigh, an arm; the band on his trunk and hips, the seat on his buttocks and the backs of his thighs', () => {
  const w = lumpWeights([0, 1.03, 0.12], [0, 0, 1], [0, 0]);
  assert.ok(w[0] > 0.95 && w[2] === 0, 'the belly');
  const s = lumpWeights([0.075, 0.875, -0.1], [0, 0, -1], [0, 0]);
  assert.ok(s[2] > 0.95 && s[0] === 0, 'the seat');
  assert.ok(lumpWeights([-0.1, 0.7, 0], [0, 0, 1], [2, 0.4])[3] > 0.9, 'the right thigh');
  assert.ok(lumpWeights([0.3, 1.3, 0], [0, 0, 1], [1, 0.5])[6] > 0.9, 'the left upper arm');
  assert.equal(lumpWeights([0, 1.6, 0.1], [0, 0, 1], [3, 0]).reduce((a, x) => a + x, 0), 0, 'nothing of a garment on the cheeks');
  assert.deepEqual(pressWeights([0, 1.0, 0.1], [0, 0, 1], [0, 0]), [1, 0, 0], 'the belly: the band, no seat');
  const seat = pressWeights([0.075, 0.86, -0.1], [0, 0, -1], [0, 0]);
  assert.ok(seat[0] === 1 && seat[1] > 0.95, 'the buttocks: flattened');
  const thigh = pressWeights([0.1, 0.7, -0.06], [0, 0, -1], [2, 0.3]);
  assert.ok(thigh[0] === 0 && thigh[1] > 0.95, 'the back of the thigh: flattened, below the band');
  assert.ok(pressWeights([0.17, 0.7, 0], [1, 0, 0], [2, 0.3])[2] > 0.95, 'its side: out');
  assert.deepEqual(pressWeights([0.3, 1.3, 0], [0, 0, 1], [1, 0.5]), [0, 0, 0], 'an arm: neither');
  // the shader has them: the press after the jiggle on his skin, the cloth's on his garments (skinned only)
  assert.ok(JIGGLE_VERT_DECL.includes('uniform vec4 uPress[2]') && JIGGLE_VERT.includes('fpBand(position.y)'));
  assert.ok(CLOTH_SOFT_DECL.includes('attribute vec4 aJig') && CLOTH_SOFT_VERT.includes('#ifdef USE_SKINNING') && CLOTH_SOFT_VERT.includes('fpBand(aBind.y)'));
});

test('a garment\'s vertices take the weights of the body\'s surface nearest them, faded out off his skin and where it is live', () => {
  // a body of two triangles: one on the belly, one on the seat
  const body = {
    pos: Float32Array.from([-0.02, 1.0, 0.12, 0.02, 1.0, 0.12, 0, 1.06, 0.12, 0.06, 0.86, -0.1, 0.09, 0.86, -0.1, 0.075, 0.9, -0.1]),
    nrm: Int8Array.from([0, 0, 127, 0, 0, 127, 0, 0, 127, 0, 0, -127, 0, 0, -127, 0, 0, -127]),
    G: new Float32Array(12),
    id: new Float32Array(6),
  };
  const near = { n: 4, off: 0.006, has: Uint8Array.from([1, 1, 1, 0]), tri: Int32Array.from([0, 1, 2, 3, 4, 5, 0, 1, 2, 0, 1, 2]), bar: Float32Array.from([1 / 3, 1 / 3, 1 / 3, 1 / 3, 1 / 3, 1 / 3, 1 / 3, 1 / 3, 1 / 3, 1, 0, 0]), sd: Float32Array.from([0.006, 0.006, 0.2, 0.006]) };
  const { jig, pr } = clothSoftAttrs(near, body, Float32Array.from([0, 0, 0, 0]));
  assert.equal(jig[1], 0, 'on the belly: the belly first');
  assert.ok(jig[0] > 0.8, `its weight ${jig[0]}`);
  assert.equal(jig[5], 2, 'on the seat: the seat');
  assert.ok(pr[0] === 1 && pr[3] === 1 && pr[4] > 0.8, 'the band on both; the seat flattens the second');
  assert.ok(jig[8] === 0 && jig[10] === 0 && pr[6] === 0, 'a vertex 20 cm off his skin: nothing');
  assert.ok(jig[12] === 0 && pr[9] === 0, 'one with no body under it: nothing');
  const live = clothSoftAttrs(near, body, Float32Array.from([1, 0, 0, 0]));
  assert.equal(live.jig[0], 0, 'a live vertex: nothing (its plain mesh is simulated)');
});

test('on the figure: his shirt and trousers fitted to the heavy man follow his belly and seat, the lumps swing whole under them, the trousers\' band presses his flesh, a chair flattens his seat', async () => {
  clearDrapes();
  const f = new OperatorFigure(A);
  f.setBody(built('obese'));
  f.setLooks({ cloth: { g: [templateGarment('tshirt'), templateGarment('trousers'), templateGarment('boots')] } });
  f.play('idle', { fade: 0 });
  await settle(f, 4);
  const shirt = f.cloth.items.find((it) => it.g.t === 'tshirt'), trousers = f.cloth.items.find((it) => it.g.t === 'trousers');
  assert.ok(shirt.D.fit && shirt.D.soft && !shirt.D.near, 'fitted, its soft skin worked out (the map let go)');
  const A0 = shirt.mesh.geometry.attributes.aJig.array, P0 = trousers.mesh.geometry.attributes.aPr.array;
  let belly = 0, band = 0, seat = 0;
  for (let i = 0; i < A0.length; i += 4) if ((A0[i + 1] === 0 && A0[i] > 0.3) || (A0[i + 3] === 0 && A0[i + 2] > 0.3)) belly++;
  for (let i = 0; i < P0.length; i += 3) (band += P0[i] > 0.5), (seat += P0[i + 1] > 0.5);
  assert.ok(belly > 20, `the shirt over his belly follows it (${belly} vertices)`);
  assert.ok(band > 20 && seat > 10, `the trousers take the band (${band}) and the seat (${seat})`);
  assert.equal(f.cloth.follows, 1);
  // the shirt's material reads his own arrays
  f.update(1 / 30);
  assert.equal(shirt.mat.userData.cloth.uJig.value, f.mat.userData.uJig.value);
  assert.equal(shirt.mat.userData.cloth.uPress.value, f.mat.userData.uPress.value);
  // the lumps under garments that follow them swing whole (a quarter when they did not)
  const belly0 = f.jig.lumps.find((l) => l.id === 'belly');
  if (f.jig.live) assert.equal(belly0.cover, SOFT_SKIN.follow.underCloth);
  // the band: the trousers' top, pressing in by his belly's tissue
  const U = f.mat.userData.uPress.value;
  assert.equal(f.cloth.band.t, 'trousers');
  assert.ok(U[0] > 0.85 && U[0] < 1.15 && U[2] > 0.004, `the band at ${U[0].toFixed(3)} m, ${(U[2] * 1000).toFixed(1)} mm in`);
  assert.equal(U[4], 0, 'standing: his seat as it is');
  // sat on a chair: his seat flattened, eased in
  f.play('sitChair', { fade: 0 });
  f.update(1 / 30);
  const first = U[4];
  for (let i = 0; i < 30; i++) f.update(1 / 30);
  assert.ok(first > 0 && U[4] > first && U[5] > 0, `flattened ${(U[4] * 1000).toFixed(1)} mm (first frame ${(first * 1000).toFixed(1)})`);
  f.play('idle', { fade: 0 });
  for (let i = 0; i < 60; i++) f.update(1 / 30);
  assert.equal(U[4], 0, 'stood up: back');
  // the cloth's program: the soft skin spliced in
  // (WP-SKINNING 55bb7605c: his programs carry three's skinning chunks, which operator/dqSkin.js patches round)
  const sh = { uniforms: {}, vertexShader: '#include <common>\n#include <skinning_pars_vertex>\n#include <skinbase_vertex>\n#include <begin_vertex>\n#include <skinning_vertex>\n#include <defaultnormal_vertex>', fragmentShader: '#include <common>\n#include <color_fragment>\n#include <roughnessmap_fragment>\n#include <normal_fragment_maps>' };
  clothMaterial({ t: 'tshirt', mat: 'cotton', col: '#888888' }).onBeforeCompile(sh);
  assert.ok(/attribute vec4 aJig/.test(sh.vertexShader) && /fpBand\(aBind\.y\)/.test(sh.vertexShader) && sh.uniforms.uJig && sh.uniforms.uPress && sh.uniforms.uFol);
  f.dispose?.();
});

test('a lean man: the band barely presses, the seat barely flattens; no garments, no band', async () => {
  const f = new OperatorFigure(A);
  f.setBody(built('lean'));
  f.play('sitChair', { fade: 0 });
  for (let i = 0; i < 30; i++) f.update(1 / 30);
  const U = f.mat.userData.uPress.value;
  assert.equal(U[2], 0, 'no garments: no band');
  assert.ok(U[4] > 0 && U[4] < pressValues(jiggleSpec(built('obese')), null, 1)[4], `his seat ${(U[4] * 1000).toFixed(1)} mm`);
  assert.equal(JIG_N, 8);
});
