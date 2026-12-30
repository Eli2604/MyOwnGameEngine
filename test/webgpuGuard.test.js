// The WebGPU path's frame kept finite (FEAT-332, WP-GPUWORLD3; docs/engine/rendering/renderer-core.md "The WebGPU path"):
// the harbour's whole view a dark red haze with bright sparkles on every edge once its voxel surface was lit (WP-GPUWORLD2).
// A glossy metal's sun peak overflows the scene pass's half-float target (over 65504: +Inf); the node post's firefly guard
// was only the cap, c × min(1, cap / luminance), so Inf × 0 made the pixel NaN, and the bloom's smallest mips spread it over
// the frame. WebGL's guard (render/post.js FIREFLY guardSafe) makes a NaN black and an Inf the largest first: now ported
// (render/nodePost.js guardSafe). Each WGSL here is the one three's node builder makes, evaluated in node by
// test/helpers/wgslEval.mjs (one lane, f32, GPU min/max on NaN); and the materials the harbour shows (the voxel surface, a
// PBR set) evaluated at the first frame (their layers not in yet) and after, every lit output finite.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import * as W from 'three/webgpu';
import { uniform, vec4 } from 'three/tsl';
import { transpile } from './helpers/wgslEval.mjs';
import { guardSafe, safeColor, finiteColor, finiteRGB, ssrFade, FiniteTRAANode, postDebug, passPlan, POST_DEBUG } from '../src/render/nodePost.js';
import { surfDebug, SURF_DEBUG } from '../src/render/tslMaterials.js';
import { soNode, finiteOr } from '../src/render/tslFog.js';
import { lagardeSO, specShare } from '../src/render/specularOcclusion.js';
import { fireflySafe, FIREFLY_CAP } from '../src/render/post.js';
import { nodeMaterialFor, tablesOf } from '../src/render/tslMaterials.js';
import { material as pbrMaterial, pbrContext, PBR_LAYERS } from '../src/render/pbr.js';
import { pbrLayerRows } from '../src/render/tslLook.js';
import { aerialFogNode } from '../src/render/tslAerial.js';
import GPU_RULES from '../src/files/rules/gpuPath.json' with { type: 'json' };

// the offline compiler (as test/webgpuUniformLimit.test.js)
const R = new W.WebGPURenderer({ canvas: { getContext: () => null, style: {}, addEventListener() {}, width: 1, height: 1 } });
R._bindings = undefined;
R.hasFeature = () => false;
const SCENE = new THREE.Scene();
const CAM = new THREE.PerspectiveCamera(50, 1.6, 0.1, 2000);
CAM.position.set(10, 25, 30);
CAM.lookAt(0, 0, 0);
CAM.updateMatrixWorld();
const LIGHT = new THREE.DirectionalLight(0xffffff, 3);
LIGHT.position.set(30, 50, 20);
const HEMI = new THREE.HemisphereLight(0xbfd8ff, 0x405030, 1);
SCENE.add(LIGHT, HEMI);
SCENE.updateMatrixWorld(true);
const ENV = { ctx: pbrContext(16), fill() {}, wantAll() {} };
const FOG = aerialFogNode(() => new THREE.FogExp2(0xbcd0e0, 0.002));

/** Builds n (a node material) on geo as the path does; → { b (the builder), U (uniform name → node), frame }. */
function compile(n, geo = new THREE.BoxGeometry(), fog = true) {
  const obj = new THREE.Mesh(geo, n);
  SCENE.add(obj);
  const oe = console.error, ow = console.warn;
  console.error = console.warn = () => {};
  try {
    const b = new W.WGSLNodeBuilder(obj, R);
    b.scene = SCENE;
    b.camera = CAM;
    b.material = n;
    b.lightsNode = R.lighting.getNode(SCENE, CAM);
    b.lightsNode.setLights([LIGHT, HEMI]);
    b.environmentNode = null;
    b.fogNode = fog ? FOG : null;
    b.build();
    // every node's update as a render's (the lights' positions, the references, the arrays' refills)
    const nf = new W.NodeFrame();
    Object.assign(nf, { renderer: R, material: n, object: obj, camera: CAM, scene: SCENE });
    for (const list of [b.nodes, b.updateBeforeNodes, b.updateNodes, b.updateAfterNodes])
      for (const node of list ?? []) {
        try {
          nf.updateNode(node);
        } catch {
          /* (a node that wants a real renderer) */
        }
        try {
          if (node.update && node.updateType !== 'none') node.update(nf);
        } catch {
          /* */
        }
      }
    const U = new Map();
    for (const st of ['fragment', 'vertex']) for (const u of b.uniforms[st]) U.set(u.name, u.node);
    return { b, U };
  } finally {
    console.error = oe;
    console.warn = ow;
    SCENE.remove(obj);
  }
}
const valOf = (v) => {
  if (v == null) return 0;
  if (typeof v === 'number' || typeof v === 'boolean') return +v;
  if (v.isMatrix4 || v.isMatrix3) {
    const e = v.elements, k = v.isMatrix4 ? 4 : 3;
    return Array.from({ length: k }, (_, c) => Array.from(e.slice(c * k, c * k + k)));
  }
  if (v.isColor) return [v.r, v.g, v.b];
  if (v.isVector4) return [v.x, v.y, v.z, v.w];
  if (v.isVector3) return [v.x, v.y, v.z];
  if (v.isVector2) return [v.x, v.y];
  if (ArrayBuffer.isView(v)) {
    const out = [];
    for (let i = 0; i < v.length; i += 4) out.push(Array.from(v.slice(i, i + 4)));
    return out;
  }
  return v;
};
let seed = 7;
const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
/** One evaluation of the built fragment: inputs by name; textures a random value 0..1 (8 bits, as the layers' copies). */
function evaluate({ b, U }, inputs, px = 0.02) {
  const prog = (evaluate.cache ??= new WeakMap()).get(b) ?? transpile(b.fragmentShader);
  evaluate.cache.set(b, prog);
  const nodeVal = (name) => {
    const node = U.get(name);
    if (!node) return 0;
    if (node.isArrayBufferNode || node.isBufferNode) return { value: valOf(node.value) };
    return valOf(node.value);
  };
  return prog.run({
    input: (n) => inputs[n] ?? rand(),
    global: (name, ty) => {
      if (/^(texture|sampler)/.test(ty)) return name;
      if (name === 'object' || name === 'render') return new Proxy({}, { get: (_, k) => nodeVal(k) });
      if (/^(vec|mat|f32|i32|u32)/.test(ty)) return ty.startsWith('vec') ? Array(+ty[3]).fill(0) : 0;
      return U.has(name) ? nodeVal(name) : { value: [] };
    },
    dd: (a, k) => (Array.isArray(a) ? a.map((_, j) => (j === k ? px : px * 0.3) * (a === inputs.v_positionWorld ? 1 : 0.01)) : 0),
    tex: () => [rand(), rand(), rand(), rand()],
    dims: () => [256, 256],
    call: (n) => {
      throw new Error(`no builtin ${n} in test/helpers/wgslEval.mjs`);
    },
    out: (o) => o,
  });
}

test('the guard is WebGL\'s guardSafe: a NaN black, +Inf the largest, the luminance capped (the bare cap made Inf NaN)', () => {
  const u = uniform(new THREE.Vector3());
  const n = new W.NodeMaterial();
  n.fragmentNode = vec4(guardSafe(u, FIREFLY_CAP), 1);
  const built = compile(n, new THREE.BoxGeometry(), false);
  assert.match(built.b.fragmentShader, /bitcast<u32>/, 'tested by the bits, as the GLSL (a folded c != c tests nothing)');
  const cases = [[NaN, 1, 1], [1, NaN, 0], [Infinity, 0, 0], [0, Infinity, 2], [-Infinity, 0.5, 0.5], [2, 1, 0.5], [0.2, 0.3, 0.4], [-1, 2, 3], [5e4, 4e4, 3e4], [1e30, 1, 1]];
  for (const c of cases) {
    u.value.set(...c);
    const r = evaluate(built, {});
    const got = r.out.color.slice(0, 3);
    for (const v of got) assert.ok(Number.isFinite(v) && v >= 0, `${c} → ${got}`);
    const l = 0.2126 * got[0] + 0.7152 * got[1] + 0.0722 * got[2];
    assert.ok(l <= FIREFLY_CAP * 1.0001, `${c}: luminance ${l} over the cap`);
    // as WebGL's (post.js fireflySafe; -Inf: none here, the largest there: a dark channel, not a lit one)
    const want = fireflySafe(c.map((v) => (v === -Infinity ? 0 : v)), FIREFLY_CAP);
    got.forEach((v, i) => assert.ok(Math.abs(v - want[i]) <= 1e-3 * Math.max(1, want[i]), `${c}: ${got} against WebGL's ${want}`));
  }
  // without the cap (a tier without the guard): only made safe
  const n2 = new W.NodeMaterial();
  n2.fragmentNode = vec4(guardSafe(u, null), 1);
  const b2 = compile(n2, new THREE.BoxGeometry(), false);
  u.value.set(Infinity, 3, NaN);
  assert.deepEqual(evaluate(b2, {}).out.color.slice(0, 3), [0, 0, 0]);
  u.value.set(Infinity, 3, 1);
  assert.deepEqual(evaluate(b2, {}).out.color.slice(0, 3), [GPU_RULES.post.guardMax, 3, 1]);
});

test('the guard\'s numbers: WebGL\'s 6.0e4 in the rules, the chain guarding before the bloom on every tier', () => {
  const post = readFileSync(new URL('../src/render/post.js', import.meta.url), 'utf8');
  assert.match(post, /vec3\(6\.0e4\)/, 'WebGL\'s guardSafe');
  assert.equal(GPU_RULES.post.guardMax, 6.0e4);
  assert.ok(GPU_RULES.post.guardMax < 65504, 'under the half-float target\'s largest');
  const src = readFileSync(new URL('../src/render/nodePost.js', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
  assert.match(src, /c = guardSafe\(c, o\.firefly \? FIREFLY_CAP : null\);[\s\S]*if \(o\.bloom\)/, 'the guard before the bloom, the safe part whatever the tier');
  assert.doesNotMatch(src, /float\(FIREFLY_CAP\)\.div\(max\(l, 1e-4\)\)/, 'the bare cap (Inf × 0) gone');
});

test('?gpuPost= for bisecting the higher tiers\' passes: effects off by name, one input shown as the frame', () => {
  assert.deepEqual([...postDebug('?gpuPost=-ssr,-so').off].sort(), ['so', 'ssr']);
  assert.equal(postDebug('?gpuPost=-taa,show:normal').show, 'normal');
  assert.equal(postDebug('?gpuPost=-nothing,show:bogus').off.size, 0, 'unknown names ignored');
  assert.equal(postDebug('?gpuPost=show:bogus').show, null);
  assert.equal(postDebug('').show, null);
  for (const k of ['taa', 'ssr', 'so', 'vfog', 'bloom']) assert.ok(POST_DEBUG.off.includes(k), k);
  // (the albedo or roughness/metalness shown: one more output of the scene pass, a new pass for it)
  assert.deepEqual(passPlan({ taa: true, dbg: 'albedo' }).names, ['output', 'velocity', 'dbg']);
  assert.notEqual(passPlan({ taa: true, dbg: 'albedo' }).key, passPlan({ taa: true }).key);
  assert.deepEqual(passPlan({ taa: true }).names, ['output', 'velocity'], 'unchanged without it');
});

test('the packed layer rows at the first frame and after their refill: every tile over 0, the mean colours in 0..1', () => {
  const rows = pbrLayerRows();
  const T = tablesOf(ENV.ctx);
  assert.equal(rows.array.length, PBR_LAYERS.length);
  // (as made: filled before any render, so the first frame's buffer is the tables', not zeros)
  for (let i = 0; i < rows.array.length; i++) {
    assert.ok(rows.array[i].x > 0 && Number.isFinite(rows.array[i].x), `layer ${i}'s tile at the first frame: ${rows.array[i].x}`);
    const b = T.baseR.array[i];
    for (const c of [b.x, b.y, b.z]) assert.ok(c >= 0 && c <= 1, `layer ${i}'s mean colour: ${c}`);
    assert.equal(b.w, 0, 'none in yet');
  }
});

/** The voxel surface's or a PBR set's fragment over n points of the harbour's kind (ground, walls, glass, wet, metal). */
function sweep(built, n, voxel) {
  let worst = 0;
  for (let i = 0; i < n; i++) {
    const pw = [rand() * 60 - 30, rand() * 6, rand() * 60 - 30];
    let nw = i % 2 ? [[0, 1, 0], [1, 0, 0], [0, 0, 1], [-1, 0, 0]][i % 4] : [rand() - 0.5, rand() * 1.2 - 0.2, rand() - 0.5];
    const l = Math.hypot(...nw);
    nw = nw.map((x) => x / l);
    const pv = new THREE.Vector3(...pw).applyMatrix4(CAM.matrixWorldInverse);
    const nv = new THREE.Vector3(...nw).transformDirection(CAM.matrixWorldInverse);
    const inputs = { v_positionView: [pv.x, pv.y, pv.z], v_positionWorld: pw, v_normalWorldGeometry: nw, v_normalViewGeometry: [nv.x, nv.y, nv.z], v_positionViewDirection: [-pv.x, -pv.y, -pv.z] };
    if (voxel) {
      const id = () => Math.floor(rand() * PBR_LAYERS.length);
      const i0 = id();
      let bw = [rand(), rand(), rand()];
      const s = bw[0] + bw[1] + bw[2];
      bw = bw.map((x) => x / s);
      // (the varyings by the vertex stage's order: aPbrRoof, aPbrIds (flat), the corners' weights, aPbrMisc, the colour)
      Object.assign(inputs, { nodeVarying3: rand() < 0.7 ? 0 : rand(), nodeVarying4: rand() < 0.5 ? [i0, i0, i0] : [i0, id(), id()], nodeVarying8: bw, nodeVarying9: [rand(), rand() * 4, rand() * 0.1, rand() < 0.5 ? 1 : 0], nodeVarying12: [1, 1, 1, 1] });
    }
    const r = evaluate(built, inputs, pv.length() * 0.0015);
    assert.equal(r.firstBad, null, `point ${i}: ${JSON.stringify(r.firstBad)}`);
    const c = r.out.color;
    for (const v of c) assert.ok(Number.isFinite(v) && v >= 0, `point ${i}: ${c}`);
    worst = Math.max(worst, ...c.slice(0, 3));
  }
  return worst;
}

test('the harbour\'s quay and a PBR set lit at the first frame (no layer in) and after: every output finite', async () => {
  const { WorldSurface } = await import('../src/render/worldSurface.js');
  const tg = new THREE.BufferGeometry();
  for (const [nn, k] of [['position', 3], ['normal', 3], ['aPbrIds', 3], ['aPbrCorner', 1], ['aPbrRoof', 1], ['color', 3], ['aGlow', 3], ['aPbrMisc', 4]]) tg.setAttribute(nn, new THREE.BufferAttribute(new Float32Array(9 * k / 3), k));
  const rdy = ENV.ctx.uniforms.uPbrLRdy.value;
  try {
    for (const ready of [0, 1]) {
      rdy.fill(ready);
      const ws = new WorldSurface(new THREE.Group());
      const voxel = compile(nodeMaterialFor(ws.material, ENV), tg);
      assert.match(voxel.b.fragmentShader, /nodeVarying4/, 'the ids\' varying where the sweep puts it');
      const wv = sweep(voxel, 150, true);
      const set = compile(nodeMaterialFor(pbrMaterial('concrete'), ENV));
      const wp = sweep(set, 100, false);
      if (!ready) assert.ok(wv < 2 && wp < 2, `the first frame's mean colours lit: ${wv}, ${wp}`);
    }
  } finally {
    rdy.fill(0);
  }
});

// WP-GPUWORLD3, second pass (the lead's bisect: ?gpuPost=-so a clean frame, so the sparkles the specular occlusion's): the
// factor the frame is multiplied by only darkens, whatever comes in (a NaN, an Inf, a value out of range from the GTAO, the
// 8-bit normal or the depth), and is WebGL's (specularOcclusion.js) where its inputs are sound.
test('the specular occlusion\'s factor in [0, 1] whatever its inputs, WebGL\'s where they are sound', () => {
  const u = uniform(new THREE.Vector3());
  const u2 = uniform(new THREE.Vector2());
  const n = new W.NodeMaterial();
  n.fragmentNode = vec4(soNode(u.x, u.y, u.z, u2.x, u2.y), finiteOr(u.x, 7), 0, 1);
  const built = compile(n, new THREE.BoxGeometry(), false);
  assert.doesNotMatch(built.b.fragmentShader, /bitcast<u32>/, 'no bit tests');
  // (no branch in the factor: with finiteOr's selects in it the lead's frame went black (third and fourth passes); a branch
  // around a texture read is the suspect)
  const n1 = new W.NodeMaterial();
  n1.fragmentNode = vec4(soNode(u.x, u.y, u.z, u2.x, u2.y), 0, 0, 1);
  const fs1 = compile(n1, new THREE.BoxGeometry(), false).b.fragmentShader;
  assert.doesNotMatch(fs1.slice(fs1.indexOf('@fragment')), /\bif\s*\(/, 'soNode branch-free');
  const tsrc = readFileSync(new URL('../src/render/tslFog.js', import.meta.url), 'utf8');
  const body = tsrc.slice(tsrc.indexOf('export function soNode'), tsrc.indexOf('\n}', tsrc.indexOf('export function soNode')));
  assert.doesNotMatch(body, /finiteOr|select\(/, 'soNode by clamp alone');
  const odd = [NaN, Infinity, -Infinity, -3, 0, 0.5, 1, 4, 1e30];
  for (const nv of odd) for (const ao of odd) for (const r of [NaN, -1, 0, 0.4, 1, 2]) for (const m of [NaN, 0, 1, 3]) for (const k of [NaN, 0, 1, 2]) {
    u.value.set(nv, ao, r);
    u2.value.set(m, k);
    const f = evaluate(built, {}).out.color[0];
    assert.ok(Number.isFinite(f) && f >= 0 && f <= 1, `N·V ${nv}, ao ${ao}, rough ${r}, metal ${m}, strength ${k}: ${f}`);
  }
  // (sound inputs: as WebGL's, the AO's diffuse left out: mix(1, lagarde, share × strength))
  for (const [nv, ao, r, m, k] of [[0.5, 0.6, 0.3, 1, 1], [0.9, 0.2, 0.1, 0, 1], [0.1, 0.05, 0.05, 1, 0.5], [1, 1, 1, 0, 1]]) {
    u.value.set(nv, ao, r);
    u2.value.set(m, k);
    const want = 1 + (lagardeSO(nv, ao, r) - 1) * specShare(nv, r, m) * k;
    const f = evaluate(built, {}).out.color[0];
    assert.ok(Math.abs(f - want) < 1e-4, `${[nv, ao, r, m, k]}: ${f} against WebGL's ${want}`);
  }
  // finiteOr: the number itself, the default for a NaN or an Inf
  for (const [x, want] of [[0.25, 0.25], [NaN, 7], [Infinity, 7], [-Infinity, 7], [-2, -2]]) {
    u.value.set(x, 0, 0);
    assert.equal(evaluate(built, {}).out.color[1], want, `finiteOr(${x})`);
  }
});

test('the node post\'s specular occlusion: the scene camera\'s projection, the frame safe before the factor and before the TAA', () => {
  const src = readFileSync(new URL('../src/render/nodePost.js', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
  assert.match(src, /uniform\(this\.camera\.projectionMatrixInverse\)/, 'the view ray by the scene camera (not the quad\'s cameraProjectionMatrixInverse)');
  assert.match(src, /has\('soview'\) \? cameraProjectionMatrixInverse :/, 'the old ray only by ?gpuPost=-soview');
  assert.match(src, /base = vec4\(\(pre \? safeColor\(base\.rgb\) : base\.rgb\)\.mul\(f\), base\.a\)/, 'the frame safe before it is multiplied (Inf × 0)');
  assert.match(src, /if \(o\.taa && pre\) base = vec4\(finiteColor\(base\.rgb\), base\.a\);\s*let c = o\.taa \? finiteTraa\(/, 'the TAA\'s input safe (its history keeps a bad pixel)');
  // (the scene pass's own outputs shown before any effect or guard is built)
  assert.ok(src.indexOf("if (early) return vec4(early, 1);") < src.indexOf('if (o.ssr) {'), 'show:albedo, rm, output, normal straight from the pass');
  for (const k of ['so', 'albedo', 'rm', 'output']) assert.ok(POST_DEBUG.show.includes(k), k);
  for (const k of ['preguard', 'soview']) assert.ok(POST_DEBUG.off.includes(k), k);
  assert.equal(postDebug('?gpuPost=show:so').show, 'so');
  assert.deepEqual([...postDebug('?gpuPost=-preguard,-soview').off].sort(), ['preguard', 'soview']);
});

test('the voxel surface as WebGL\'s pbrMain: the projections by the face (pbrWN), the settled cover against the vertex colour', () => {
  const src = readFileSync(new URL('../src/render/tslMaterials.js', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
  const body = src.slice(src.indexOf('export function terrainSurface'), src.indexOf('/* ---', src.indexOf('export function terrainSurface')));
  assert.match(body, /cross\(dFdx\(p\), dFdy\(p\)\)/, 'the face\'s normal from the derivatives');
  assert.match(body, /smoothstep\(0\.92, 0\.7, dot\(gN, nw\)\)/, 'WebGL\'s lean');
  assert.match(body, /pbrLookup\(ctx, ids\[c\], p, nw, float\(1\), wn\)/, 'the lookups weighted by it');
  assert.match(body, /settleCover\(\{ \.\.\.sv, color: sv\.color\.mul\(vc\) \}/, 'the cover on the albedo × the vertex colour');
  assert.match(body, /color: sv\.color\.div\(vc\)/, 'and divided by it again');
  assert.match(src, /console\.error\(\`tslMaterials: .* fell back to three's node material/, 'a port that fails an error, not a warning');
});

// WP-GPUWORLD3, fourth pass: the guards before the occlusion and the TAA by plain comparisons, and ?gpuSurf= for the quay.
test('safeColor: clamped to [0, guardMax] (+Inf the largest, -Inf and negatives 0, a NaN 0 by GPU min/max), branch-free', () => {
  const u = uniform(new THREE.Vector3());
  const n = new W.NodeMaterial();
  n.fragmentNode = vec4(safeColor(u), 1);
  const built = compile(n, new THREE.BoxGeometry(), false);
  assert.doesNotMatch(built.b.fragmentShader, /bitcast<u32>/);
  const fsc = built.b.fragmentShader;
  assert.doesNotMatch(fsc.slice(fsc.indexOf('@fragment')), /\bif\s*\(/, 'no branch: the frame is a texture read');
  const top = GPU_RULES.post.guardMax;
  for (const [c, want] of [[[0.2, 0.5, 1], [0.2, 0.5, 1]], [[1e-30, 0, 3], [1e-30, 0, 3]], [[NaN, 1, 2], [0, 1, 2]], [[Infinity, -Infinity, -2], [top, 0, 0]], [[7e4, 100, 5e4], [top, 100, 5e4]]]) {
    u.value.set(...c);
    const got = evaluate(built, {}).out.color.slice(0, 3);
    got.forEach((v, i) => assert.ok(Math.abs(v - want[i]) <= 1e-6 * Math.max(1, want[i]), `${c} → ${got}, want ${want}`));
  }
});

test('?gpuSurf= names (the voxel surface\'s inputs as its albedo)', () => {
  assert.equal(surfDebug('?gpuSurf=tex'), 'tex');
  assert.equal(surfDebug('?gpuSurf=bogus'), null);
  assert.equal(surfDebug(''), null);
  for (const k of ['on', 'ready', 'tex', 'a', 'vc', 'ids', 'tile', 'k']) assert.ok(SURF_DEBUG.includes(k), k);
  // (sixth pass: vc shown as three multiplies it, not 1 / vc × vc; ids red out of range; k in bands)
  const src = readFileSync(new URL('../src/render/tslMaterials.js', import.meta.url), 'utf8');
  assert.match(src, /color = dbg === 'vc' \? pick : pick\.div\(vc\);/);
  assert.match(src, /ids: select\(ids\.x\.lessThan\(-0\.5\)\.or\(ids\.x\.greaterThan\(PBR_LAYERS\.length - 0\.5\)\), vec3\(1, 0, 0\)/);
});

// WP-GPUWORLD3, sixth pass: the voxel surface's layer indices and vertex colours as the CPU gives them to the GPU.
test('surfIdsStats: per layer by the first corner, the vertex colour\'s mean and least, the bad indices', async () => {
  const { WorldSurface, surfIdsStats } = await import('../src/render/worldSurface.js');
  const ws = new WorldSurface(new THREE.Group());
  const g = new THREE.BufferGeometry();
  // three triangles: paving (38) at the origin, concrete (22) at the origin, a bad index (57) 100 m off
  const pos = new Float32Array(27), ids = new Float32Array(27), col = new Float32Array(27).fill(0.5);
  for (let v = 18; v < 27; v += 3) pos[v] = 100;
  ids.fill(38, 0, 9);
  ids.fill(22, 9, 18);
  ids.fill(57, 18, 27);
  col.fill(0.2, 0, 3);
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('aPbrIds', new THREE.BufferAttribute(ids, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  ws.batches = [{ mesh: new THREE.Mesh(g) }];
  const all = surfIdsStats();
  assert.equal(all.tris, 3);
  assert.equal(all.bad, 1);
  assert.deepEqual(all.badIds, [57]);
  const pv = all.layers.find((e) => e.layer === 'paving');
  assert.equal(pv.k, 38);
  assert.equal(pv.tris, 1);
  assert.ok(Math.abs(pv.vc[0] - 0.4) < 1e-3, 'the first corner 0.2, the others 0.5: mean 0.4');
  assert.ok(Math.abs(pv.vcMin - 0.4) < 1e-3);
  const near = surfIdsStats([0, 0, 0], 6);
  assert.equal(near.tris, 2, 'the far triangle left out');
  assert.equal(near.bad, 0);
  ws.batches = [];
});

// WP-GPUWORLD3, fifth pass: the layers' copies read back from the baker, each fill logged, a misread one not marked ready.
test('the copies\' fill: pixelStats, the misread threshold in the rules, the view passing it', async () => {
  const { pixelStats, PBR_FILL_LOG } = await import('../src/render/pbr.js');
  assert.ok(Array.isArray(PBR_FILL_LOG));
  const st = pixelStats(new Uint8Array([0, 255, 10, 9, 20, 30, 40, 0]));
  assert.deepEqual(st.mean, [10, 143, 25]);
  assert.ok(Math.abs(st.extreme - 2 / 6) < 1e-9, 'two of six colour bytes at 0 or 255 (alpha not counted)');
  // (a concrete-like grey: none at the ends; a binary white/black copy: all)
  assert.equal(pixelStats(new Uint8Array(64).fill(120)).extreme, 0);
  assert.equal(pixelStats(new Uint8Array([255, 255, 255, 7, 0, 0, 0, 7])).extreme, 1);
  const share = GPU_RULES.pbrContext.badExtremeShare;
  assert.ok(share > 0 && share < 1);
  const view = readFileSync(new URL('../src/render/view.js', import.meta.url), 'utf8');
  assert.match(view, /pbrContextFill\(P\.ctx, P\.baker, \{ badExtremeShare: R\.badExtremeShare, wait: false, budgetMs: R\.fillBudgetMs \}\)/);
  const pbr = readFileSync(new URL('../src/render/pbr.js', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
  assert.match(pbr, /if \(bad\) \{[\s\S]*?C\.filled\.add\(k\);\n\s*continue;/, 'a misread layer filled (not asked again) but not ready');
});

// WP-GPUWORLD3, sixth pass: the WebGPU world's fill never waits for a bake (it waited 8 s a layer, one after another:
// four of the voxel surface's ~40 layers in after 50 s, the quay's not among them).
test('the WebGPU fill: no wait for a bake, every wanted layer asked of the baker, a stalled bake started again', async () => {
  const pbr = await import('../src/render/pbr.js');
  const src = readFileSync(new URL('../src/render/pbr.js', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
  const body = src.slice(src.indexOf('export async function pbrContextFill'), src.indexOf('// ---- a renderer that draws every library material'));
  assert.ok(body.length > 100, 'pbrContextFill found');
  assert.match(body, /const now = opts\.wait === false;/);
  assert.match(body, /if \(now\) for \(const k of todo\) pbrWant\(k\);/, 'every wanted layer asked of the baker');
  assert.match(body, /wantNew = true;[\s\S]*?PBR_FILL_STATE\.kicked\+\+/, 'a stalled bake started again');
  assert.match(body, /if \(now && !arrays\?\.done\[k\]\) continue;/, 'a layer not baked yet skipped, not waited for');
  assert.match(body, /now \? readLayer\(renderer, k, C\.size\) : await pbrLayerPixels\(renderer, k, C\.size\)/, 'the waiting read kept for the editor stage');
  assert.match(body, /performance\.now\(\) - t0 > budget/, 'a budget a call');
  assert.match(body, /if \(now\) t\.addLayerUpdate\?\.\(k\);/, 'only the layer put in uploaded again');
  assert.match(body, /C\.uniforms\.uPbrLRdy\.value\[k\] = 1;/, 'ready per layer, once its bytes are in');
  assert.doesNotMatch(body.slice(0, body.indexOf('const px =')), /pbrEnsure/, 'no pbrEnsure before the read');
  // readLayer: no wait, null where the arrays drawn lack the layer
  const rl = src.slice(src.indexOf('function readLayer('), src.indexOf('export function pbrContext('));
  assert.match(rl, /if \(!a \|\| !a\.done\[k\]\) return null;/);
  assert.doesNotMatch(rl, /await|pbrEnsure/);
  // the state, and the rules' budget
  for (const key of ['wanted', 'filled', 'ready', 'pending', 'baked', 'arrays', 'next', 'busy', 'kicked', 'calls']) assert.ok(key in pbr.PBR_FILL_STATE, key);
  assert.ok(GPU_RULES.pbrContext.fillBudgetMs > 0 && GPU_RULES.pbrContext.fillBudgetMs < GPU_RULES.pbrContext.fillEveryMs);
  // no baker yet (node): a fill with wait false returns at once, nothing filled, every wanted layer pending
  const C = pbr.pbrContext(4);
  C.want('stoneAshlar');
  C.want('net');
  const n = await pbr.pbrContextFill(C, {}, { wait: false, budgetMs: 1 });
  assert.equal(n, 0);
  assert.deepEqual(pbr.PBR_FILL_STATE.pending, ['stoneAshlar', 'net']);
  assert.deepEqual(pbr.PBR_FILL_STATE.ready, []);
  assert.deepEqual([...C.uniforms.uPbrLRdy.value].filter((v) => v), [], 'nothing ready: every layer its mean colour');
});

// WP-GPUWORLD3, sixth pass c: the quay's white was the settled dust's live layer (render/dustLayer.js, patch 'dustLayer'),
// unported: three's plain conversion drew its plaster opaque and unlifted over the whole patch, z-fighting with the ground.
test('the dust layer ported: lifted, its opacity by the thickness, cut under 0.01, its uniforms from userData.dustU', async () => {
  const { portOf, gpuHitsAt } = await import('../src/render/tslMaterials.js');
  const { matUnique } = await import('../src/render/materials.js');
  const { patchShader } = await import('../src/render/shaderPatch.js');
  assert.equal(typeof gpuHitsAt, 'function');
  const m = matUnique('plaster', { color: [0.8, 0.78, 0.7], rough: 1, maps: false, vary: 0, settle: 0, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
  patchShader(m, 'dustLayer', () => {});
  const tex = new THREE.DataTexture(new Uint8Array(16), 4, 4, THREE.RedFormat, THREE.UnsignedByteType);
  Object.defineProperty(m.userData, 'dustU', { value: { tDustT: { value: tex }, uDustP: { value: new THREE.Vector4(8, 0.0035, 0.25, 0.25) }, uDustCell: { value: new THREE.Vector2(0.1, 0.1) }, uDustF: { value: new THREE.Vector4(1, 1, 4, 4) }, lift: 0.0035 } });
  const P = portOf(m);
  assert.deepEqual(P.lost, [], 'dustLayer no longer lost');
  const n = nodeMaterialFor(m, ENV);
  assert.ok(n.positionNode && n.opacityNode, 'lifted, its opacity set');
  assert.ok(n.transparent && !n.depthWrite, 'blended over the ground, as WebGL');
  const g = new THREE.PlaneGeometry();
  g.setAttribute('aDustUv', new THREE.BufferAttribute(new Float32Array(8), 2));
  const built = compile(n, g, false);
  assert.match(built.b.vertexShader, /aDustUv/);
  assert.match(built.b.fragmentShader, /discard/);
  // the view's layer hands its uniforms over (source: the WebGL patch unchanged)
  const src = readFileSync(new URL('../src/render/dustLayer.js', import.meta.url), 'utf8');
  assert.match(src, /patchShader\(m, 'dustLayer', dustPatch\(U\)\);\s*\n[^\n]*\n\s*Object\.defineProperty\(m\.userData, 'dustU', \{ value: \{ \.\.\.U, lift: LIFT \}/);
  assert.equal(GPU_RULES.ported.find((p) => p.patch === 'dustLayer')?.via, 'tsl:dust');
});

// WP-GPUWORLD3, sixth pass d: the quay's white overlay named by gpuHitsAt: the archipelago's terrain ('archipelago:98'),
// unported, a plain white sheet through the zone at its ground's height. Ported: cut out over the zone, coloured.
test('the archipelago terrain ported: cut out over the zone and the area beside, coloured by height and slope', async () => {
  const { portOf } = await import('../src/render/tslMaterials.js');
  const { patchShader } = await import('../src/render/shaderPatch.js');
  const m = new THREE.MeshStandardMaterial();
  patchShader(m, 'archipelago:98', () => {});
  const v4 = () => ({ value: new THREE.Vector4() });
  Object.defineProperty(m.userData, 'archU', { value: { uSea: { value: 0 }, uSnowCover: { value: 0 }, uZone: v4(), uZone2: v4() } });
  const P = portOf(m);
  assert.equal(P.via, 'tsl:arch');
  assert.deepEqual(P.lost, []);
  const built = compile(nodeMaterialFor(m, ENV), new THREE.PlaneGeometry(), false);
  assert.match(built.b.fragmentShader, /discard/, 'cut out over the zone');
  const src = readFileSync(new URL('../src/render/archipelago.js', import.meta.url), 'utf8');
  assert.match(src, /Object\.defineProperty\(m\.userData, 'archU', \{ value: U/);
  const tm = readFileSync(new URL('../src/render/tslMaterials.js', import.meta.url), 'utf8');
  assert.match(tm, /const keep = inBox\(z1\)\.or\(inBox\(z2\)\)\.not\(\);/);
  assert.equal(GPU_RULES.ported.find((p) => p.patch === 'archipelago:98')?.via, 'tsl:arch');
});

// WP-SSRNAN: the pasture black under the horizon at high on WebGPU. three r187's SSRNode writes its reflection already
// weighted and the ray's length in its alpha (1e4 for a miss), and the post blended it by that alpha: base × (1 − 1e4).
// Now added (ssrComposite), and the SSR's input and output, the TAA's input and its resolve made finite by the bits.
test('finiteColor: a NaN 0, +Inf the largest, -Inf 0, the rest clamped, by the bits and a vector select (no branch)', () => {
  const u = uniform(new THREE.Vector3());
  const n = new W.NodeMaterial();
  n.fragmentNode = vec4(finiteColor(u), 1);
  const built = compile(n, new THREE.BoxGeometry(), false);
  const fsc = built.b.fragmentShader;
  assert.match(fsc, /bitcast<u32>/, 'tested by the bits, not by x != x');
  assert.doesNotMatch(fsc.slice(fsc.indexOf('@fragment')), /\bif\s*\(/, 'no branch: its input may be a texture read');
  const top = GPU_RULES.post.guardMax;
  for (const c of [[0.2, 0.5, 1], [NaN, 1, 2], [Infinity, -Infinity, -2], [7e4, 100, 5e4], [NaN, NaN, Infinity]]) {
    u.value.set(...c);
    const want = finiteRGB(c, top);
    const got = evaluate(built, {}).out.color.slice(0, 3);
    got.forEach((v, i) => assert.ok(Number.isFinite(v) && Math.abs(v - want[i]) <= 1e-6 * Math.max(1, want[i]), `${c} → ${got}, want ${want}`));
  }
  assert.deepEqual(finiteRGB([NaN, Infinity, -Infinity], 10), [0, 10, 0]);
});

test('the SSR on the WebGPU path: added by the roughness fade, never blended by its alpha; the TAA\'s resolve finite', () => {
  const src = readFileSync(new URL('../src/render/nodePost.js', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
  assert.doesNotMatch(src, /blendColor\(/, 'the node\'s alpha is the ray\'s length (1e4 for a miss), not a coverage');
  assert.match(src, /sample\(\(u\) => vec4\(finiteColor\(src\.sample\(u\)\.rgb\), 1\)\)/, 'what the rays find made finite');
  assert.match(src, /ssr\(col, S\.getTextureNode\('depth'\)/, 'the SSR given the finite colour');
  assert.match(src, /base = ssrComposite\(base, node\.rgb, mr\.sample\(screenUV\)\.g, o\.ssr\.maxRough\);/);
  assert.match(src, /vec4\(base\.rgb\.add\(finiteColor\(refl\)\.mul\(k\)\), base\.a\)/, 'its output made finite');
  assert.match(src, /this\._resolveMaterial\.colorNode = vec4\(finiteColor\(r\.rgb\), 1\)/, 'the resolve (the next history) finite');
  assert.equal(typeof FiniteTRAANode.prototype.setup, 'function');
  // the fade: whole below rough.fadeFrom, none from the tier's maxRough on (as WebGL's trace)
  const SSR = JSON.parse(readFileSync(new URL('../src/files/rules/ssr.json', import.meta.url), 'utf8'));
  const k = SSR.webgpu.intensity;
  assert.equal(ssrFade(0, 0.6), k);
  assert.equal(ssrFade(SSR.rough.fadeFrom, 0.6), k);
  assert.equal(ssrFade(0.6, 0.6), 0);
  assert.equal(ssrFade(0.9, 0.6), 0);
  const mid = ssrFade((SSR.rough.fadeFrom + 0.6) / 2, 0.6);
  assert.ok(mid > 0 && mid < k, `${mid}`);
});
