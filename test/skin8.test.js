// WP-SKIN8 (AAA-2, round 252; docs/engine/people/hair-and-faces.md "The rest of the skin on both paths"): the dual specular
// lobe, the separable SSS on high and ultra (WebGL render/skinSSS.js, WebGPU render/tslSkinSSS.js), the light through the
// thin parts and the chest's seam (operator/skinSeam.js), each on both drawing paths with its numbers from skin.json.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import * as W from 'three/webgpu';
import { output, texture } from 'three/tsl';
import SKIN from '../src/files/rules/skin.json' with { type: 'json' };
import { QUALITY_PRESETS, LIVE } from '../src/render/quality.js';
import { SkinSSSPass } from '../src/render/skinSSS.js';
import { sssTaps, SSS_OUTPUT, withSkinOutput, skinSSSNode } from '../src/render/tslSkinSSS.js';
import { NodePost, passPlan } from '../src/render/nodePost.js';
import { bakeThin } from '../src/operator/skinA6.js';
import { seamShade, SEAM } from '../src/operator/skinSeam.js';

const src = (p) => readFileSync(new URL(`../src/${p}`, import.meta.url), 'utf8');
const TIERS = ['ultra', 'high', 'medium', 'low', 'lowest'];

test('the dual specular lobe: its numbers in skin.json, used by both paths\' skin light', () => {
  const S = SKIN.specular;
  assert.ok(S.lobe0 > 0 && S.lobe0 < 1, 'the sharp lobe narrower than the skin\'s roughness');
  assert.ok(S.lobe1 > 1, 'the broad lobe wider');
  assert.ok(S.mix > 0 && S.mix < 0.5, 'the broad lobe the smaller share');
  // WebGL: three's RE_Direct_Physical spliced (operator/skinA6.js SPEC_A6), the numbers from the file
  const a6 = src('operator/skinA6.js');
  for (const k of ['lobe0', 'lobe1', 'mix']) assert.ok(a6.includes(`\${f(SP.${k})}`), `skinA6.js SPEC_A6 reads specular.${k}`);
  // WebGPU: render/tslSkin.js skinDirect, the same numbers, three's single lobe taken back out
  const ts = src('render/tslSkin.js');
  assert.match(ts, /roughness\.mul\(SP\.lobe0\)/);
  assert.match(ts, /roughness\.mul\(SP\.lobe1\)/);
  assert.match(ts, /SP\.mix\)/);
  // (three's single lobe, g0 = ggx(roughness), taken back out; FEAT-455 reuses it for the skin's oil)
  assert.match(ts, /g0 = ggx\(roughness\)/);
  assert.match(ts, /lobes\.sub\(g0\)/);
});

test('the SSS: the tier\'s kernel on high and ultra, none on medium, low and lowest (both paths)', () => {
  const want = { ultra: 25, high: 17, medium: 0, low: 0, lowest: 0 };
  const was = LIVE.figureLadder;
  const pass = new SkinSSSPass(null);
  try {
    for (const t of TIERS) {
      const P = QUALITY_PRESETS[t];
      assert.equal(sssTaps(P), want[t], `WebGPU ${t}`);
      LIVE.figureLadder = P.figureLadder;
      assert.equal(pass.kernelN(), want[t], `WebGL ${t}`);
      assert.equal(sssTaps(), want[t], `WebGPU ${t} from LIVE (the editor stage)`);
    }
  } finally {
    LIVE.figureLadder = was;
    pass.dispose();
  }
});

test('the SSS on WebGPU: the scene pass\'s skin output and the blur in the high tier\'s chain, none on low', () => {
  assert.ok(passPlan({ sss: 17 }).names.includes(SSS_OUTPUT));
  assert.equal(passPlan({ sss: 17 }).samples, 0, 'single-sampled: its depth is read');
  assert.ok(!passPlan({ sss: 0 }).names.includes(SSS_OUTPUT));
  const m = withSkinOutput({ output });
  assert.ok(m.has(SSS_OUTPUT) && m.getClearColor(SSS_OUTPUT)?.a === 0, 'cleared to 0: the sky not skin');
  const r = new W.WebGPURenderer({ canvas: { getContext: () => null, style: {}, addEventListener() {}, width: 1, height: 1 } });
  const P = new NodePost(r, new THREE.Scene(), new THREE.PerspectiveCamera());
  const base = { bloom: true, aa: 'smaa', grade: true, vfog: null };
  P.configure({ ...base, taa: { on: true }, figureLadder: QUALITY_PRESETS.high.figureLadder });
  assert.equal(P.options.sss, 17);
  assert.ok(P.scenePass.getMRT()?.has(SSS_OUTPUT), 'high: the skin\'s output on the scene pass');
  P.configure({ ...base, taa: { on: true }, ssr: { on: true, maxDist: 10 }, figureLadder: QUALITY_PRESETS.ultra.figureLadder });
  assert.equal(P.options.sss, 25);
  assert.ok(P.ssrNode, 'the SSR after it (the blurred frame drawn into a target it can sample)');
  P.configure({ ...base, figureLadder: QUALITY_PRESETS.low.figureLadder });
  assert.equal(P.options.sss, 0);
  assert.ok(!P.scenePass.getMRT()?.has?.(SSS_OUTPUT), 'low: no skin output');
  P.free();
  // the node itself builds for a kernel (its numbers from skinSSS.js sssKernel, skin.json sss)
  const tx = () => texture(new THREE.Texture());
  const n = skinSSSNode(tx(), tx(), tx(), { camera: new THREE.PerspectiveCamera() }, 17);
  assert.ok(n?.isNode);
  // the figure's node material flagged for the skin's output (render/tslMaterials.js), the stage drawing it on WebGPU
  assert.match(src('render/tslMaterials.js'), /n\.userData\.skinSSS = true/);
  assert.match(src('render/stage.js'), /StageNodeSSS/);
  assert.match(src('render/nodePost.js'), /skinSSSNode\(/);
  // the WebGL mask and blur unchanged: the specular's share in the alpha, the blur's taps from the kernel
  assert.ok(src('operator/skinA6.js').includes('gl_FragColor.a=a6F>=0.?-clamp(a6F'));
});

test('the light through the thin parts: baked thinness and the term on both paths', () => {
  const T = SKIN.transmission;
  assert.ok(T.thin[0] < T.thin[1] && T.power > 0 && T.scale > 0 && T.tint[0] > T.tint[1] && T.tint[1] >= T.tint[2], 'red through, less green and blue');
  // two sheets facing apart: 3 mm thin (the ear's helix), 20 mm not
  const sheet = (gap) => {
    const pos = new Float32Array([0, 0, 0, 0, 0, -gap]);
    const nrm = new Float32Array([0, 0, 1, 0, 0, -1]);
    return bakeThin(pos, nrm);
  };
  assert.equal(sheet(0.003)[0], 1);
  assert.equal(sheet(0.02)[0], 0);
  // WebGL: in the pre-integrated diffuse (WRAP_A6's a6Tr); WebGPU: tslSkin.js transmit in skinDirect
  assert.ok(src('operator/skinA6.js').includes('a6PreInt(sl0,sl)+a6Tr(directLight.direction,geometryNormal,geometryViewDir)'));
  assert.ok(src('render/tslSkin.js').includes('preInt(nl0, nl, S.curv.x, S.preTex ?? null).add(transmit(L, Nv, V, S.curv.y, S.tr ?? null))'));
});

test('the chest\'s seam: the neck\'s foot takes the body\'s normal, curvature, thinness and occlusion; none above the band', () => {
  const top = 1.475;
  // the body: a shelf of skin vertices at the top, facing forward and up
  const bp = [], bn = [];
  for (let x = -0.1; x <= 0.1001; x += 0.01) for (let z = -0.02; z <= 0.1001; z += 0.01) bp.push(x, top, z), bn.push(0, 0.8, 0.6);
  const body = { pos: new Float32Array(bp), N: new Float32Array(bn), curv: new Float32Array((bp.length / 3) * 2).fill(9), ao: new Float32Array(bp.length / 3).fill(0.7) };
  for (let i = 0; i < bp.length / 3; i++) body.curv[i * 2 + 1] = 0;
  // the head: its neck's foot just above the body (2 mm), one well above the band, one far off the body
  const P = new Float32Array([0, top + 0.002, 0.05, 0, top + SEAM.band + 0.02, 0.05, 0.3, top, 0.05]);
  const N = new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1]);
  const C = new Float32Array([120, 0.4, 30, 0, 30, 0]);
  const AO = new Float32Array([1, 1, 1]);
  const moved = seamShade(P, N, C, AO, 3, body, { top });
  assert.equal(moved, 1);
  const n0 = [N[0], N[1], N[2]];
  assert.ok(Math.abs(n0[1] - 0.8) < 0.15 && Math.abs(n0[2] - 0.6) < 0.15, `the foot's normal the body's: ${n0}`);
  assert.ok(Math.abs(Math.hypot(...n0) - 1) < 1e-6, 'unit');
  assert.ok(Math.abs(C[0] - 9) < 2 && C[1] < 0.1, `its curvature and thinness the body's: ${C[0]}, ${C[1]}`);
  assert.ok(Math.abs(AO[0] - 0.7) < 0.05, `its occlusion the body's: ${AO[0]}`);
  assert.deepEqual([...N.slice(3, 9)], [0, 0, 1, 0, 0, 1], 'above the band and off the body: as baked');
  assert.deepEqual([...C.slice(2)], [30, 0, 30, 0]);
  // a body with a neck of its own under the head's (the bare body under clothes): near it nothing changes (the neck's cover is
  // measured along the head's normals, test/neckSeam.test.js), not a position anywhere
  const withNeck = { ...body, pos: new Float32Array([...bp, 0, top + 0.04, 0.04]), N: new Float32Array([...bn, 0, 0, 1]), curv: null, ao: null };
  const P2 = new Float32Array([0, top + 0.002, 0.05]), P2c = P2.slice(), N2 = new Float32Array([0, 0, 1]);
  assert.equal(seamShade(P2, N2, null, null, 1, withNeck, { top }), 0);
  assert.deepEqual([...N2], [0, 0, 1]);
  assert.deepEqual([...P2], [...P2c]);
  // its numbers in the file, and it runs where the ICT head is built on a body (both paths read the geometry)
  for (const k of ['band', 'reach', 'near', 'facing', 'normal', 'curv', 'ao', 'neckOver', 'neckR']) assert.ok(Number.isFinite(SEAM[k]), `skin.json seam.${k}`);
  assert.match(src('operator/ictHead.js'), /seamShade\(P, g\.getAttribute\('normal'\)\.array, g\.getAttribute\('aCurv'\)\.array, A\.ao/);
  assert.match(src('operator/rig.js'), /\.\.\.seamOf\(body\)/);
});
