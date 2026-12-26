import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { glStandIn, canvasStandIn, preprocess, varyingsOf, varyingRows } from './helpers/glStandIn.mjs';
import { installVelocity } from '../src/render/velocity.js';
import { MAT } from '../src/sim/materials.js';

/**
 * Every material family's programs as the GPU gets them (WP-TAA2): three's own WebGLRenderer and WebGLProgram on a
 * WebGL 2 stand-in that records shaderSource (test/helpers/glStandIn.mjs), the velocity's hook on one renderer and not
 * on another. Checked on the active text (the #if's evaluated): each new declaration once, one main, the fragment's two
 * outputs, the varyings well under the GPU's (D3D11: 30 vectors); and without the hook, three's text untouched.
 */

/** The families: [label, object] (instanced, skinned, morphed, batched trees, the fur, the figures, a ShaderMaterial). */
async function families() {
  const out = [];
  const { barkMaterial, TreeRenderer } = await import('../src/render/trees.js');
  const U = { uTime: { value: 0 }, uWindStr: { value: 0 }, uWindDir: { value: new THREE.Vector2(1, 0) }, uPush: { value: [] }, uPushR: { value: [] } };
  for (const batched of [false, true]) out.push([`bark${batched ? ' (batched)' : ''}`, new THREE.InstancedMesh(new THREE.BoxGeometry(), barkMaterial('oak', U, batched), 2)]);
  const { createSimulation } = await import('../src/sim/createSimulation.js');
  const sim = createSimulation({ world: { size: [8, 3, 8], h: 0.25, ground: 'grass' }, weather: { ambient: 15 }, objects: [], noFire: true });
  const TR = new TreeRenderer(new THREE.Group());
  TR.setWorld(sim.world);
  for (const it of TR.items) for (const k of Object.keys(it)) if (it[k]?.isMesh) out.push([`grass tufts (${k})`, it[k]]);
  const { GrassFur } = await import('../src/render/grassFur.js');
  const sim2 = createSimulation({ world: { size: [20, 6, 12], h: 0.25, ground: 'soil' }, weather: { windSpeed: 0 }, noFire: true, objects: [{ type: 'terrain', params: { width: 20, depth: 12, base: 0.5, surface: 'grass', areas: [] }, x: 10, z: 6 }] });
  const GF = new GrassFur(new THREE.Group(), U);
  GF.setWorld(sim2.world);
  for (const m of GF.meshes) out.push(['fine grass', m]);
  const { buildAnimal } = await import('../src/render/animals.js');
  for (const sp of ['sheep', 'cow']) {
    const F = buildAnimal(sp, undefined, 1, { seed: 0.3 });
    const o = F?.group ?? F?.root ?? F?.mesh ?? (F?.isObject3D ? F : null);
    if (o) out.push([`animal ${sp}`, o]);
  }
  const { makeOperatorMaterial, makeOperatorHeadMaterial } = await import('../src/operator/shader.js');
  const skinned = (mat) => {
    const g = new THREE.BoxGeometry();
    const n = g.attributes.position.count;
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(new Uint16Array(n * 4), 4));
    g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(new Float32Array(n * 4).fill(0.25), 4));
    const b = new THREE.Bone();
    const m = new THREE.SkinnedMesh(g, mat);
    m.add(b);
    m.bind(new THREE.Skeleton([b]));
    return m;
  };
  const op = makeOperatorMaterial();
  out.push(['the figure (skinned)', skinned(op)], ['the ICT head (skinned)', skinned(makeOperatorHeadMaterial(op))]);
  out.push(['standard, skinned', skinned(new THREE.MeshStandardMaterial())]);
  const mg = new THREE.BoxGeometry();
  mg.morphAttributes.position = [mg.attributes.position.clone()];
  const mm = new THREE.Mesh(mg, new THREE.MeshStandardMaterial({ color: 0x123456 }));
  mm.updateMorphTargets();
  out.push(['standard, morphed', mm]);
  out.push(['standard, instanced', new THREE.InstancedMesh(new THREE.BoxGeometry(), new THREE.MeshPhysicalMaterial(), 3)]);
  // (WP-TAA4: instances packed anew each frame, their last poses by their owner: the crowds' figures, the city's cars)
  const { CrowdFigures } = await import('../src/render/crowdFigures.js');
  out.push(['the crowds (re-packed)', new CrowdFigures(4).mesh]);
  const { mat } = await import('../src/render/materials.js');
  const { InstanceMotion } = await import('../src/render/velocity.js');
  const car = new THREE.InstancedMesh(new InstanceMotion(3).attach(new THREE.BoxGeometry()), mat('carPaint', { color: 0xffffff, vertexColors: true, rough: 0.34, metal: 0.4, clearcoatRoughness: 0.08, rain: 1, instMotion: true }), 3);
  car.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(9), 3);
  out.push(['the city traffic (re-packed)', car]);
  // (WP-TAA3: the sea, its waves at the last frame's clock; a sheet whose positions the CPU writes, its last frame's kept)
  const { Ocean } = await import('../src/render/ocean.js');
  out.push(['the sea', new THREE.Mesh(new THREE.PlaneGeometry(1, 1, 2, 2), new Ocean().makeMaterial())]);
  const { velPrevPositions } = await import('../src/render/velocity.js');
  out.push(['a cloth (CPU positions)', velPrevPositions(new THREE.Mesh(new THREE.PlaneGeometry(1, 1, 2, 2), new THREE.MeshStandardMaterial({ side: THREE.DoubleSide })))]);
  out.push(['a ShaderMaterial', new THREE.Mesh(new THREE.PlaneGeometry(), new THREE.ShaderMaterial({ vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: 'varying vec2 vUv; void main() { gl_FragColor = vec4(vUv, 0.0, 1.0); }' }))]);
  return out;
}

/** Each family's programs (vertex, fragment) as compiled by a renderer (hooked or not). */
async function compileAll(hook) {
  const { gl, sources } = glStandIn();
  const R = new THREE.WebGLRenderer({ canvas: canvasStandIn(), context: gl });
  if (hook) assert.equal(installVelocity(R), true);
  const progs = new Map();
  for (const [label, o] of await families()) {
    const S = new THREE.Scene();
    S.add(o);
    const n0 = sources.length;
    R.compile(S, new THREE.PerspectiveCamera());
    const ps = sources.slice(n0);
    const list = [];
    for (let i = 0; i + 1 < ps.length; i += 2) list.push({ v: ps[i].src, f: ps[i + 1].src });
    progs.set(label, [...(progs.get(label) ?? []), ...list]);
  }
  return progs;
}

const count = (s, re) => (s.match(re) ?? []).length;
/** The vertex attributes' slots the active text declares (a mat4 four; three's `attribute` is GLSL 3's `in`). */
const attributeSlots = (va) => {
  let n = 0;
  for (const m of va.matchAll(/(?:^|;)\s*(?:attribute|in)\s+(?:highp\s+|mediump\s+|lowp\s+)?(float|int|uint|vec[234]|ivec[234]|uvec[234]|mat4|mat3)\s+\w+\s*(?=;)/gm)) n += m[1] === 'mat4' ? 4 : m[1] === 'mat3' ? 3 : 1;
  return n;
};

test('every family\'s programs with the hook: each new declaration once, one main, two outputs, the varyings well inside the GPU\'s', async () => {
  const progs = await compileAll(true);
  let n = 0;
  let lit = 0;
  let slotsMax = 0;
  for (const [label, list] of progs) {
    for (const { v, f } of list) {
      n++;
      const va = preprocess(v), fa = preprocess(f);
      const name = `${label}: ${(v.match(/#define SHADER_NAME (.*)/) ?? [])[1] ?? ''}`;
      for (const d of [/out highp vec4 vVelCur;/g, /out highp vec4 vVelPrev;/g, /\bvec3 velPrev = vec3\(0\.0\);/g, /\bvec3 velBase = vec3\(0\.0\);/g]) assert.equal(count(va, d), 1, `${name}: ${d}`);
      assert.equal(count(va, /\bvoid\s+main\s*\(/g), 1, `${name}: one vertex main`);
      // (WP-TAA3: the object's last pose and its CPU positions' last frame: one uniform each, an attribute only where
      // its vertices are its own, not an instance's)
      assert.equal(count(va, /uniform highp mat4 velObjPrev;/g), 1, `${name}: velObjPrev`);
      assert.equal(count(va, /uniform float velPrevPosOn;/g), 1, `${name}: velPrevPosOn`);
      const inst = /#define USE_INSTANCING\b/.test(va) || /#define USE_BATCHING\b/.test(va);
      assert.equal(count(va, /\bin vec3 velPrevPos;/g), inst ? 0 : 1, `${name}: velPrevPos`);
      // (WP-TAA4: an instance's last pose by its owner, only where the material asks; the attributes inside the 16)
      const repacked = label.endsWith('(re-packed)') && /#define USE_INSTANCING\b/.test(va);
      assert.equal(count(va, /\bin vec4 velInstPrev;/g), repacked ? 1 : 0, `${name}: velInstPrev`);
      if (repacked) assert.ok(/velP\.xyz = velIO \+/.test(va), `${name}: its last pose in its motion`);
      if (repacked) slotsMax = Math.max(slotsMax, attributeSlots(va));
      assert.ok(attributeSlots(va) <= 16, `${name}: ${attributeSlots(va)} attribute slots (16 at most)`);
      if (label !== 'a ShaderMaterial' && !/uTimePrev/.test(v)) assert.equal(/velP = velObjPrev \* velP;/.test(va), !/#define USE_SKINNING\b/.test(va), `${name}: the last pose in its motion (not skinned: in its bones)`);
      // (a ShaderMaterial of its own, without three's chunks: no motion of its own, zeros)
      const own = label === 'a ShaderMaterial';
      assert.equal(/\bvVelPrev\s*=/.test(va) && /\bvVelCur\s*=/.test(va), !own, `${name}: writes its motion`);
      const skin = /#define USE_SKINNING\b/.test(va) || /\bboneTexture\b/.test(va);
      assert.equal(count(va, /uniform highp sampler2D velPrevBoneTexture;/g), skin ? 1 : 0, `${name}: the previous bones' sampler`);
      assert.equal(count(va, /\bmat4 velPrevBone\s*\(/g), skin ? 1 : 0, `${name}: velPrevBone`);
      assert.equal(count(va, /uniform highp sampler2D boneTexture;/g), skin ? 1 : 0, `${name}: three's bone texture as it was`);
      assert.equal(count(fa, /layout\(location = 0\)/g), 1, `${name}: location 0`);
      assert.equal(count(fa, /layout\(location = 1\) out highp vec4 velOut;/g), 1, `${name}: location 1`);
      // (WP-SSR: the material output, location 2; the roughness and metalness set where three's physical lighting is)
      assert.equal(count(fa, /layout\(location = 2\) out highp vec4 velMat;/g), 1, `${name}: location 2`);
      // (the water's surfaces have their own mirror: no SSR mask, velocity.js SSR_NOT)
      const physical = /\bPhysicalMaterial material;/.test(fa) && !/uniform sampler2D uWMirror\b/.test(f);
      assert.equal(count(fa, /velRough = material\.roughness; velMetal = material\.metalness; velSsr = 1\.0;/g), physical ? 1 : 0, `${name}: the SSR's roughness`);
      if (physical) lit++;
      assert.equal(count(fa, /\bvoid\s+main\s*\(/g), 1, `${name}: one main`);
      assert.equal(count(fa, /\bvoid\s+velMain_\s*\(/g), 1, `${name}: one wrap`);
      assert.equal(count(fa, /\bin highp vec4 vVelCur;/g), own ? 0 : 1, `${name}: reads the pair`);
      const rows = varyingRows(varyingsOf(va));
      assert.ok(rows <= 24, `${name}: ${rows} varying rows (D3D11 has 30)`);
    }
  }
  // (the crowds' figure: its colours and walk, three's position, normal, uv (declared, not read: not active), instance
  // matrix and colour, the last pose: 16 declared, 15 active)
  assert.ok(slotsMax >= 15 && slotsMax <= 16, `the re-packed programs' attributes counted: ${slotsMax}`);
  assert.ok(n >= 10, `${n} programs`);
  assert.ok(lit >= 3, `${lit} programs lit by three's physical lighting carry the SSR's roughness`);
  for (const k of ['bark', 'bark (batched)', 'fine grass', 'the figure (skinned)', 'standard, skinned', 'standard, morphed', 'standard, instanced', 'a ShaderMaterial', 'the sea', 'a cloth (CPU positions)', 'the crowds (re-packed)', 'the city traffic (re-packed)']) assert.ok(progs.get(k)?.length, `${k} compiled`);
  // (the sea: the open sea's waves at the last frame's clock set velPrev after the displacement)
  const sea = progs.get('the sea').map((p) => preprocess(p.v)).find((t) => /oWavesAt\(/.test(t));
  assert.ok(sea && /velPrev = transformed - vec3\(oDm\.x, -oDm\.z, oDm\.y\);/.test(sea), 'the sea writes its waves\' motion');
});

test('without the hook (the editor stage): three\'s text, nothing of the velocity in it', async () => {
  const progs = await compileAll(false);
  for (const [label, list] of progs)
    for (const { v, f } of list) {
      // (the moving programs' own patches carry their #ifdef VEL_ON blocks: never on here)
      for (const s of [v, f]) assert.ok(!/#define VEL_ON|velPrevBone|velOut|velMain_|\/\*vel\*\//.test(s), label);
      assert.ok(!/\bvelPrev\b/.test(preprocess(v)), `${label}: nothing of it active`);
    }
  const own = ['the figure (skinned)', 'the ICT head (skinned)', 'standard, skinned', 'standard, morphed', 'standard, instanced', 'a ShaderMaterial'];
  for (const k of own) for (const { v, f } of progs.get(k) ?? []) assert.ok(!/vel/i.test(v.replace(/velvet/gi, '')) && !/VEL_/.test(f), `${k}: three's own text`);
  assert.equal(THREE.Skeleton.prototype.velPatched, undefined, 'three\'s Skeleton as it was');
});

test('the stand-in GL and its preprocessor: #if, #ifdef, #elif, #else, defined(), values', () => {
  const t = preprocess('#define A 2\n#if A > 1 && defined(A)\nyes1\n#elif 1\nno\n#else\nno\n#endif\n#ifndef B\nyes2\n#else\nno\n#endif\n#if defined( B ) || A == 3\nno\n#endif');
  assert.deepEqual(t.split('\n').filter((l) => !l.startsWith('#')), ['yes1', 'yes2']);
  const v = varyingsOf('#define varying out\nout highp vec4 a;\nvarying vec2 b, c;\nvoid main() {\n out vec4 notThis;\n}');
  assert.deepEqual(v.map((x) => x.name), ['a', 'b', 'c']);
  assert.equal(varyingRows(v), 2);
  assert.ok(MAT);
});
