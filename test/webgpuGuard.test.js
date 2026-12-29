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
import { guardSafe, postDebug, passPlan, POST_DEBUG } from '../src/render/nodePost.js';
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
