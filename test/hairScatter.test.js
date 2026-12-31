// WP-HAIRSCATTER (FEAT-494 point 5): the hair cards' TT lobe and dual scattering (operator/hairCardMaterial.js hairLobes, the
// JS twin of HAIR_CARD_LIGHT; render/tslLook.js hairCardNode on WebGPU). The lobes' energy per channel at most 1 for a white light;
// fair hair brighter under back light and inside the volume; black hair within a few per cent; the tier's weight 0 the old shading
// exactly; the patched program still has its anchors.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const M = await import('../src/operator/hairCardMaterial.js');
const { hairLobes, hairScatterWeight, SCATTER, TRT_RING, TT_NORM, hairCardMaterial, HAIR_CARD_LIGHT } = M;
const RULES = JSON.parse(fs.readFileSync(new URL('../src/files/rules/hairCards.json', import.meta.url), 'utf8'));
const SH = RULES.shade;

// (linear colours: platinum, blond, brown, black; white the worst case)
const WHITE = [1, 1, 1], PLAT = [0.75, 0.66, 0.48], BLOND = [0.58, 0.36, 0.14], BROWN = [0.08, 0.04, 0.02], BLACK = [0.012, 0.009, 0.007];

/** ∫∫ spec dθh dφ over the half angle and the azimuth (the lobes' energy in the shader's own measure: each M normalised in θh). */
function energy(o) {
  const nT = 160, nP = 96, E = [0, 0, 0];
  const dT = Math.PI / nT, dP = (2 * Math.PI) / nP;
  for (let i = 0; i < nT; i++) {
    const thH = -Math.PI / 2 + (i + 0.5) * dT;
    for (let j = 0; j < nP; j++) {
      const phi = -Math.PI + (j + 0.5) * dP;
      const r = hairLobes({ ...o, thH, cosPhi: Math.cos(phi), back: 0 });
      for (let c = 0; c < 3; c++) E[c] += r.spec[c] * dT * dP;
    }
  }
  return E;
}
const total = (r) => r.spec.map((s, c) => s + r.scat[c]);

test('the azimuth constants: TT normalised round the strand, the TRT integral as the shader has it', () => {
  assert.ok(Math.abs(TRT_RING - 0.96) < 0.03, `TRT ring ${TRT_RING}`);
  let s = 0;
  for (let i = 0; i < 4000; i++) s += Math.exp(-SCATTER.ttAzim * (1 + Math.cos(-Math.PI + ((i + 0.5) * 2 * Math.PI) / 4000)));
  assert.ok(Math.abs(s * ((2 * Math.PI) / 4000) * TT_NORM - 1) < 1e-3);
});

test('energy: R + TT + TRT + the multiple scattering at most 1 per channel for a white light', () => {
  for (const dc of [WHITE, PLAT, BLOND, BROWN, BLACK]) {
    for (const sh of [1, 0.6, 0.25, 0.05]) {
      for (const wet of [0, 0.6]) {
        const E = energy({ dc, sh, wet, w: 1 });
        for (let c = 0; c < 3; c++) assert.ok(E[c] <= 1.001, `dc ${dc} sh ${sh} wet ${wet}: channel ${c} ${E[c].toFixed(3)}`);
      }
    }
  }
});

test('the tier: weight 0 on the low steps, the old shading exactly', () => {
  assert.equal(hairScatterWeight({ hairCards: 0 }), 0);
  assert.equal(hairScatterWeight({ hairCards: 1 }), 0);
  for (const k of [2, 3, 4]) assert.equal(hairScatterWeight({ hairCards: k }), RULES.scatter.tiers[k]);
  // the old formula, written out here from the shader before WP-HAIRSCATTER
  const g = (d, b) => Math.exp(-0.5 * (d / b) ** 2) / (b * 2.5066283);
  for (const [thH, cosPhi, back, sh, dc] of [[0.1, 0.8, 0, 1, BLOND], [-0.2, -0.9, 0.95, 0.3, PLAT], [0.05, 0.1, 0.4, 0.07, BLACK]]) {
    const r = hairLobes({ thH, cosPhi, back, sh, dc, w: 0 });
    for (let c = 0; c < 3; c++) {
      const mR = g(thH - SH.shiftR, SH.betaR) * Math.min(1, SH.wetMax / 1);
      const mT = g(thH - SH.shiftTRT, SH.betaTRT) * Math.min(1, SH.wetMax / 1);
      const nR = 0.25 * Math.sqrt(0.5 + 0.5 * cosPhi);
      const old = sh * (mR * nR * SH.specR + mT * SH.specTRT * dc[c] ** SH.trtTint * Math.exp(3.65 * cosPhi - 3.98));
      const near = (a, b) => Math.abs(a - b) <= 1e-12 * Math.max(1, Math.abs(b));
      assert.ok(near(r.spec[c], old), `${r.spec[c]} vs ${old}`);
      assert.ok(near(r.scat[c], dc[c] * back ** 4 * SH.scatter * 1 * sh));
    }
  }
});

test('fair hair brighter than before under back light and inside the volume', () => {
  for (const dc of [PLAT, BLOND]) {
    // back light: the light straight behind the strand, the eye in front
    const bo = total(hairLobes({ thH: 0, cosPhi: -1, back: 1, sh: 1, dc, w: 0 }));
    const bn = total(hairLobes({ thH: 0, cosPhi: -1, back: 1, sh: 1, dc, w: 1 }));
    assert.ok(bn[0] > bo[0] * 1.3, `back light ${dc}: ${bn[0].toFixed(3)} vs ${bo[0].toFixed(3)}`);
    // inside the volume: three strands of opacity in front of the light, lit from the side and the front
    for (const cosPhi of [0.9, 0.3]) {
      const io = hairLobes({ thH: 0.02, cosPhi, sh: 0.05, dc, w: 0 }).spec;
      const inn = hairLobes({ thH: 0.02, cosPhi, sh: 0.05, dc, w: 1 }).spec;
      assert.ok(inn[0] > io[0] * 1.3, `inside ${dc} cos ${cosPhi}: ${inn[0].toFixed(4)} vs ${io[0].toFixed(4)}`);
    }
    // and the volume's energy as a whole
    const Eo = energy({ dc, sh: 0.05, w: 0 }), En = energy({ dc, sh: 0.05, w: 1 });
    assert.ok(En[0] > Eo[0] * 1.3, `inside, all directions: ${En[0].toFixed(4)} vs ${Eo[0].toFixed(4)}`);
  }
});

test('black hair within a few per cent of before', () => {
  for (const sh of [1, 0.3, 0.05]) {
    const Eo = energy({ dc: BLACK, sh, w: 0 }), En = energy({ dc: BLACK, sh, w: 1 });
    for (let c = 0; c < 3; c++) assert.ok(Math.abs(En[c] / Eo[c] - 1) < 0.05, `sh ${sh} channel ${c}: ${En[c].toFixed(4)} vs ${Eo[c].toFixed(4)}`);
  }
  // the key light's highlight, front and side
  for (const cosPhi of [1, 0.5, 0]) {
    const o = total(hairLobes({ thH: -0.07, cosPhi, back: 0, sh: 1, dc: BLACK, w: 0 }));
    const n = total(hairLobes({ thH: -0.07, cosPhi, back: 0, sh: 1, dc: BLACK, w: 1 }));
    for (let c = 0; c < 3; c++) assert.ok(Math.abs(n[c] / o[c] - 1) < 0.05, `cos ${cosPhi}: ${n[c]} vs ${o[c]}`);
  }
});

test('the material: the scattering uniforms from the rules, the weight read each upload from the tier', async () => {
  const { LIVE } = await import('../src/render/quality.js');
  const U = hairCardMaterial().userData.hair;
  assert.deepEqual(U.uHcTT.value.toArray(), [SCATTER.tt, SCATTER.ttTint, SCATTER.ttAzim, TT_NORM]);
  assert.deepEqual(U.uHcMs.value.toArray(), [SCATTER.fwd, SCATTER.df, SCATTER.db, SCATTER.strands]);
  const was = LIVE.figureLadder;
  try {
    LIVE.figureLadder = { ...was, hairCards: 1 };
    assert.equal(U.uHcMs2.value.w, 0);
    LIVE.figureLadder = { ...was, hairCards: 4 };
    assert.equal(U.uHcMs2.value.w, 1);
  } finally {
    LIVE.figureLadder = was;
  }
  assert.equal(U.uHcMs2.value.z, SCATTER.ttWidth);
});

test('the patched program: its anchors and the scattering in it, skipped by the uniform (no variant)', () => {
  const m = hairCardMaterial();
  const frag = ['common', 'color_fragment', 'normal_fragment_maps', 'lights_fragment_end'].map((k) => `#include <${k}>`).join('\n');
  const vert = ['common', 'begin_vertex', 'project_vertex'].map((k) => `#include <${k}>`).join('\n');
  const sh = { uniforms: {}, vertexShader: vert, fragmentShader: frag };
  m.onBeforeCompile(sh, {});
  for (const k of ['common', 'color_fragment', 'normal_fragment_maps', 'lights_fragment_end']) assert.ok(sh.fragmentShader.includes(`#include <${k}>`), k);
  assert.ok(sh.fragmentShader.includes('if (uHcMs2.w > 0.0) {'));
  assert.ok(sh.fragmentShader.includes('uniform vec4 uHcMs2;'));
  assert.ok(sh.uniforms.uHcMs2 && sh.uniforms.uHcTT && sh.uniforms.uHcMs);
  assert.ok(HAIR_CARD_LIGHT.includes('hcLc * sh * cosL * hcSpecK * hcLobe'));
  // (the WebGPU port in step)
  const T = fs.readFileSync(new URL('../src/render/tslLook.js', import.meta.url), 'utf8');
  const port = T.slice(T.indexOf('export function hairCardNode'), T.indexOf('the coat cards', T.indexOf('export function hairCardNode')));
  for (const k of ["U('uHcTT', 'vec4')", "U('uHcMs2', 'vec4')", 'lobeNew', 'tsc', 'mul(float(1).sub(w))']) assert.ok(port.includes(k), k);
});
