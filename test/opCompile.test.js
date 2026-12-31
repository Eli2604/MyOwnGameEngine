// The figure's programs quicker to compile (WP-OPCOMPILE, plan round 490): the lead's probe on ANGLE/D3D11 (a Radeon 780M, a
// cold shader cache, /?scenario=pasture&quality=high&shaderStats=1) had the close program ('operator') 132 s, the far head's
// ('operator:far') 161 s (a copy of the close one with the bake's read), the page unresponsive ~80 s and the GPU reset. Here
// both are built without a GPU (test/helpers/glStandIn.mjs) as the pasture lights them (its sun shadowed, its sky) and what
// D3D's compiler spends its time on counted (test/helpers/programStats.mjs: every call inlined): the far program its own text
// (#define OP_FAR: render/shaderPatch.js notFar, resolveFar, fadeFar), none of the close-only paths reached, under its budget
// (src/files/rules/shaderCompile.json far); the close one under its new budget; no more programs than before; a figure's
// program never let through still compiling (render/asyncCompile.js: drawn as his stand-in till it is in).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { glStandIn, canvasStandIn, preprocess } from './helpers/glStandIn.mjs';
import { programStats, statsLine } from './helpers/programStats.mjs';
import RULES from '../src/files/rules/shaderCompile.json' with { type: 'json' };
import { notFar, farElse, resolveFar, fadeFar } from '../src/render/shaderPatch.js';
import { installAsyncCompile } from '../src/render/asyncCompile.js';
import '../src/render/lightLoops.js';
import '../src/render/caustics.js';

const F = RULES.far;
const { makeOperatorMaterial, makeOperatorHeadMaterial, makeOperatorFarHeadMaterial, makeOperatorKitMaterial } = await import('../src/operator/shader.js');

/** A box with the figure's attributes (aId, aUV, aAO), skinned (one bone) or not. */
function figureMesh(material, skinned = true) {
  const g = new THREE.BoxGeometry(), n = g.attributes.position.count;
  for (const [k, s] of [['aId', 1], ['aUV', 2], ['aAO', 1]]) g.setAttribute(k, new THREE.BufferAttribute(new Float32Array(n * s), s));
  if (!skinned) return new THREE.Mesh(g, material);
  g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(new Uint16Array(n * 4), 4));
  g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(new Float32Array(n * 4).fill(0.25), 4));
  const bone = new THREE.Bone(), m = new THREE.SkinnedMesh(g, material);
  m.add(bone);
  m.bind(new THREE.Skeleton([bone]));
  return m;
}

/** The pasture's lights: its sun shadowed, its sky. */
function pasture() {
  const { gl, sources } = glStandIn();
  const r = new THREE.WebGLRenderer({ canvas: canvasStandIn(), context: gl });
  r.shadowMap.enabled = true;
  const S = new THREE.Scene(), sun = new THREE.DirectionalLight();
  sun.castShadow = true;
  S.add(sun, new THREE.HemisphereLight());
  return { r, S, sources, cam: new THREE.PerspectiveCamera() };
}

/** A figure's materials: his body's, his ICT head's, his far head's, his kit's. */
function figure() {
  const body = makeOperatorMaterial(), head = makeOperatorHeadMaterial(body);
  return { body, head, far: makeOperatorFarHeadMaterial(head), kit: makeOperatorKitMaterial(body) };
}

/** The close (body) and far programs' active texts as the pasture compiles them. */
function programs() {
  const { r, S, sources, cam } = pasture();
  const M = figure(), out = {};
  for (const k of ['body', 'far']) {
    const mesh = figureMesh(M[k]);
    S.add(mesh);
    const n = sources.length;
    r.compile(S, cam);
    S.remove(mesh);
    const v = sources.slice(n).find((s) => s.type === 'vertex'), f = sources.slice(n).find((s) => s.type === 'fragment');
    assert.ok(v && f, `${k}: a program compiled`);
    out[k] = { vertex: preprocess(v.src), fragment: preprocess(f.src), rawFragment: f.src };
  }
  return out;
}

test("the far head's program: its own text, a fraction of the close one's, none of the close-only paths, under the rules' budgets", () => {
  const P = programs();
  const bf = programStats(P.body.fragment), ff = programStats(P.far.fragment);
  const bv = programStats(P.body.vertex), fv = programStats(P.far.vertex);
  console.log(`# close fragment: ${statsLine(bf)}`);
  console.log(`# far fragment: ${statsLine(ff)}`);
  console.log(`# close vertex inlined ${bv.inlined}, far vertex inlined ${fv.inlined}`);
  console.log('# before WP-OPCOMPILE (the same lights): close fragment inlined 127 036, far 127 472 (its copy), vertex 49 631 both');
  assert.ok(bf.inlined <= F.closeMaxInlined, `the close fragment inlined ${bf.inlined} > ${F.closeMaxInlined}`);
  assert.ok(ff.inlined <= F.maxInlined, `the far fragment inlined ${ff.inlined} > ${F.maxInlined}`);
  assert.ok(ff.inlined <= F.maxInlinedShare * bf.inlined, `the far fragment inlined ${ff.inlined} > ${F.maxInlinedShare} × the close one's ${bf.inlined}`);
  assert.ok(fv.inlined <= F.maxVertexInlinedShare * bv.inlined, `the far vertex inlined ${fv.inlined} > ${F.maxVertexInlinedShare} × the close one's ${bv.inlined}`);
  assert.ok(ff.loops < bf.loops / 2 && ff.ifs < bf.ifs / 2, `its loops ${ff.loops} (close ${bf.loops}), ifs ${ff.ifs} (close ${bf.ifs})`);
  for (const n of F.closeOnly) {
    assert.ok((bf.perFunction.get(n)?.uses ?? 0) > 0, `${n}: in the close program`);
    assert.equal(ff.perFunction.get(n)?.uses ?? 0, 0, `${n}: not reached in the far one`);
  }
  // (the far text written out by its own side: no OP_FAR block left to the driver, the define there; the close one without it)
  assert.match(P.far.rawFragment, /#define OP_FAR/);
  for (const t of [P.far.vertex, P.far.fragment]) assert.doesNotMatch(t, /#if(?:n?def)? OP_FAR|defined(OP_FAR)/);
  assert.doesNotMatch(P.body.rawFragment, /#define OP_FAR/);
  // (its bake still read: FAR_FACE_FRAG, operator/shader.js)
  assert.match(P.far.fragment, /textureGrad\(uFarT,/);
  // (detail under a pixel there: no octave at or over fadeFreq left)
  for (const m of P.far.fragment.matchAll(/\b(?:vA|vQ)\([^;]*?,\s*(\d+\.?\d*)\)/g)) assert.ok(+m[1] < F.fadeFreq, `an octave of ${m[1]} in the far program`);
});

test('no more programs: the body and his ICT head one, every far head one, two figures as many as one', () => {
  const count = (figures) => {
    const { r, S, cam } = pasture();
    for (let i = 0; i < figures; i++) {
      const M = figure();
      S.add(figureMesh(M.body), figureMesh(M.head), figureMesh(M.far), figureMesh(M.kit, false));
    }
    r.compile(S, cam);
    return r.info.programs.length;
  };
  const one = count(1), two = count(2);
  // (the body's and the head's one program, the far head's, the kit's: three)
  assert.equal(one, 3, `one figure's programs: ${one}`);
  assert.equal(two, one, `two figures' programs ${two}, one's ${one}`);
  const A = figure(), B = figure();
  assert.equal(A.body.customProgramCacheKey(), A.head.customProgramCacheKey());
  assert.equal(A.far.customProgramCacheKey(), B.far.customProgramCacheKey());
  assert.notEqual(A.far.customProgramCacheKey(), A.body.customProgramCacheKey());
  assert.deepEqual(A.far.defines, { OP_FAR: '' });
});

test("render/shaderPatch.js: notFar's and farElse's blocks, resolveFar keeping the far side, fadeFar the octaves over its frequency", () => {
  const src = `a;${notFar('close;')}b;${farElse('c1;', 'f1;')}\n#ifdef OP_FAR\nf2;\n#if X\nx;\n#endif\n#endif\nd;`;
  const out = resolveFar(src);
  for (const s of ['a;', 'b;', 'f1;', 'f2;', '#if X', 'x;', 'd;']) assert.ok(out.includes(s), `${s} kept`);
  for (const s of ['close;', 'c1;', 'OP_FAR']) assert.ok(!out.includes(s), `${s} gone`);
  assert.equal((out.match(/#if X/g) ?? []).length, (out.match(/#endif/g) ?? []).length, 'the other directives kept balanced');
  assert.throws(() => resolveFar('#ifndef OP_FAR\nx;'), /unbalanced/);
  const { text, n } = fadeFar('a=vA(p,900.)+vA(p,100.)+vQ(q*2.,2400.)*aF(300.)+aF(20.)+vA(p,f);', 150);
  assert.equal(n, 3);
  assert.equal(text, 'a=.5+vA(p,100.)+.5*0.+aF(20.)+vA(p,f);');
});

/** A renderer that only records (test/asyncCompile.test.js's): ready(m) whether m's program is in. */
function fakeRenderer() {
  const drawn = [], props = new Map();
  let t = 0;
  const R = {
    extensions: { has: () => true },
    getContext: () => ({}),
    target: null,
    getRenderTarget: () => R.target,
    setRenderTarget(x) {
      R.target = x;
    },
    properties: { get: (m) => props.get(m) ?? props.set(m, {}).get(m) },
    renderBufferDirect(cam, scene, geo, mat) {
      drawn.push(mat);
    },
    ready: () => false,
    compile(only) {
      only.traverse((o) => [o.material].flat().forEach((m) => (R.properties.get(m).currentProgram = { isReady: () => R.ready(m) })));
    },
  };
  return { R, drawn, clock: { now: () => t, add: (ms) => (t += ms) } };
}

test("a figure's program never let through still compiling: his stand-in drawn till it is in, however long (load.forceMs is for the rest)", () => {
  const { R, drawn, clock } = fakeRenderer();
  const ac = installAsyncCompile(R, { now: clock.now });
  const scene = new THREE.Scene();
  const his = new THREE.MeshPhysicalMaterial(), lite = new THREE.MeshLambertMaterial();
  his.userData.standIn = lite;
  const plain = new THREE.MeshStandardMaterial();
  const a = new THREE.Mesh(new THREE.BoxGeometry(), his), b = new THREE.Mesh(new THREE.BoxGeometry(), plain);
  // (the stand-ins' programs in at once; his and the plain one's compiling on)
  R.ready = (m) => m === lite || m.isMeshBasicMaterial;
  const frame = () => {
    drawn.length = 0;
    R.renderBufferDirect(null, scene, a.geometry, his, a, null);
    R.renderBufferDirect(null, scene, b.geometry, plain, b, null);
    ac.flush();
  };
  for (let i = 0; i < 4; i++) frame();
  assert.ok(drawn.includes(lite) && !drawn.includes(his), 'his stand-in drawn while his program compiles');
  clock.add(RULES.load.forceMs + 1000);
  for (let i = 0; i < 4; i++) frame();
  assert.ok(drawn.includes(plain), 'the plain material let through after forceMs (as before)');
  assert.ok(drawn.includes(lite) && !drawn.includes(his), 'his still his stand-in after forceMs: never drawn (and waited for) still compiling');
  R.ready = () => true;
  for (let i = 0; i < 4; i++) frame();
  assert.ok(drawn.includes(his), 'his own once his program is in');
});
