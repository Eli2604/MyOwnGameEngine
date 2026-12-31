// The figure's near program and one light loop (WP-OPCOMPILE2, plan round 492): after WP-OPCOMPILE the close program
// ('operator') still took ~127 s on ANGLE/D3D11 from a cold cache in the pasture and the close and near rungs shared it.
// Here, built without a GPU (test/helpers/glStandIn.mjs) as the pasture lights them (its sun shadowed, its sky) and what
// D3D's compiler spends its time on counted (test/helpers/programStats.mjs: every call inlined): the near program
// (operator/shader.js makeOperatorNearMaterial, #define OP_NEAR, NEAR_CUT, fadeFar at near.fadeFreq) under its budgets
// (src/files/rules/shaderCompile.json near), none of the close rung's own paths in it; what it cuts off at the near rung by
// its uniforms (the same pixels there); the sun and directional lights' RE_Direct once (render/lightLoops.js
// oneDirectCall: the same calls in the same order); the programs a figure kind asks for; the close material drawn as its
// near one while its program compiles (render/asyncCompile.js standInFirst); the velocity's hook asking the context nothing
// for a shader's type (render/velocity.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { glStandIn, canvasStandIn, preprocess } from './helpers/glStandIn.mjs';
import { programStats, statsLine } from './helpers/programStats.mjs';
import RULES from '../src/files/rules/shaderCompile.json' with { type: 'json' };
import HANDS from '../src/files/rules/hands.json' with { type: 'json' };
import RIG from '../public/examples/rigs/human.rig.json' with { type: 'json' };
import { cutIfs, notNear, nearElse, resolveNear } from '../src/render/shaderPatch.js';
import { oneDirectCall } from '../src/render/lightLoops.js';
import { installAsyncCompile } from '../src/render/asyncCompile.js';
import { RUNG, rungAllows } from '../src/render/people.js';
import { QUALITY_LEVELS, QUALITY_PRESETS } from '../src/render/quality.js';
import { clearTears, clearSweat } from '../src/operator/faceTears.js';
import '../src/render/caustics.js';
import fs from 'node:fs';

const N = RULES.near, F = RULES.far;
const { makeOperatorMaterial, makeOperatorHeadMaterial, makeOperatorFarHeadMaterial, makeOperatorKitMaterial, makeOperatorNearMaterial, NEAR_CUT } = await import('../src/operator/shader.js');
const src = (p) => fs.readFileSync(new URL(p, import.meta.url), 'utf8');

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

/** A figure's materials: his body's (close), his ICT head's, his far head's, his kit's, his body's and head's near ones. */
function figure() {
  const body = makeOperatorMaterial(), head = makeOperatorHeadMaterial(body);
  return { body, head, far: makeOperatorFarHeadMaterial(head), kit: makeOperatorKitMaterial(body), near: makeOperatorNearMaterial(body), headNear: makeOperatorNearMaterial(head) };
}

/** The close, near and far programs' active texts as the pasture compiles them. */
function programs() {
  const { r, S, sources, cam } = pasture();
  const M = figure(), out = {};
  for (const k of ['body', 'near', 'far']) {
    const mesh = figureMesh(M[k]);
    S.add(mesh);
    const n = sources.length;
    r.compile(S, cam);
    S.remove(mesh);
    const v = sources.slice(n).find((s) => s.type === 'vertex'), f = sources.slice(n).find((s) => s.type === 'fragment');
    assert.ok(v && f, `${k}: a program compiled`);
    out[k] = { vertex: preprocess(v.src), fragment: preprocess(f.src), rawFragment: f.src, rawVertex: v.src };
  }
  return out;
}

test("the near program: its own text, under the rules' budgets, none of the close rung's own paths", () => {
  const P = programs();
  const bf = programStats(P.body.fragment), nf = programStats(P.near.fragment), ff = programStats(P.far.fragment);
  const bv = programStats(P.body.vertex), nv = programStats(P.near.vertex), fv = programStats(P.far.vertex);
  console.log(`# close fragment: ${statsLine(bf)}`);
  console.log(`# near fragment: ${statsLine(nf)}`);
  console.log(`# far fragment inlined ${ff.inlined}; vertex inlined close ${bv.inlined}, near ${nv.inlined}, far ${fv.inlined}`);
  console.log('# before WP-OPCOMPILE2 (the same lights): close fragment inlined 115 822 (the near rung drew it too), far 54 422; vertex close 49 632, far 10 442');
  assert.ok(nf.inlined <= N.maxInlined, `the near fragment inlined ${nf.inlined} > ${N.maxInlined}`);
  assert.ok(nf.inlined <= N.maxInlinedShare * bf.inlined, `the near fragment inlined ${nf.inlined} > ${N.maxInlinedShare} × the close one's ${bf.inlined}`);
  assert.ok(nv.inlined <= N.maxVertexInlinedShare * bv.inlined, `the near vertex inlined ${nv.inlined} > ${N.maxVertexInlinedShare} × the close one's ${bv.inlined}`);
  assert.ok(bf.inlined <= F.closeMaxInlined && ff.inlined <= F.maxInlined, `close ${bf.inlined}, far ${ff.inlined}`);
  for (const n of N.closeOnly) {
    assert.ok((bf.perFunction.get(n)?.uses ?? 0) > 0, `${n}: in the close program`);
    assert.equal(nf.perFunction.get(n)?.uses ?? 0, 0, `${n}: not reached in the near one`);
  }
  for (const n of N.closeOnlyVertex) {
    assert.ok((bv.perFunction.get(n)?.uses ?? 0) > 0, `${n}: in the close vertex stage`);
    assert.equal(nv.perFunction.get(n)?.uses ?? 0, 0, `${n}: not reached in the near vertex stage`);
  }
  // (the near text written out by its own side: the define there, no OP_NEAR block left; the close one without it)
  assert.match(P.near.rawFragment, /#define OP_NEAR/);
  for (const t of [P.near.vertex, P.near.fragment]) assert.doesNotMatch(t, /#if(?:n?def)? OP_NEAR|defined\(OP_NEAR\)/);
  assert.doesNotMatch(P.body.rawFragment, /#define OP_NEAR/);
  // (the near program keeps what the near rung draws: the garments, the cloth, the camouflage, the hands' relief, the eyes)
  for (const n of ['garment', 'cloth', 'camo', 'handSkin', 'eyeSurf', 'skinDetail', 'wxSurf']) assert.ok((nf.perFunction.get(n)?.uses ?? 0) > 0, `${n}: in the near program`);
  // (detail under a pixel there: no octave at or over fadeFreq left)
  for (const m of P.near.fragment.matchAll(/\b(?:vA|vQ)\([^;]*?,\s*(\d+\.?\d*)\)/g)) assert.ok(+m[1] < N.fadeFreq, `an octave of ${m[1]} in the near program`);
});

test('what the near program cuts is off at the near rung and further by its uniforms: the same pixels there', () => {
  // (the skin's rung, rig.js applyLadder: uSkM.z = allows.skin + 1, uSkM.w only where allows.skin is 2; the near rung's skin at most 1,
  // whatever the tier: so uSkM.z is 1 or 2 there, never 0 (unset) or 3, the fine detail's cr and the scars' relief rl 0)
  const rig = src('../src/operator/rig.js');
  assert.match(rig, /S\[2\] = A\.skin \+ 1;/);
  assert.match(rig, /S\[3\] = A\.skin >= 2 \? g : 0;/);
  for (const skin of [0, 1, 2, 3])
    for (const r of [RUNG.NEAR, RUNG.FIGURE, RUNG.CROWD]) {
      const A = rungAllows(r, { skin, hairCards: 3, cloth: 2, jewel: 1, jiggle: 1, eyes: 2, teeth: 1 }, { figureLadder: {}, hair: 2, cloth: 2 });
      const z = A.skin + 1;
      assert.ok(z === 1 || z === 2, `rung ${r}, tier skin ${skin}: uSkM.z ${z}`);
      assert.ok(!(A.skin >= 2), 'no goosebumps there');
    }
  // (the hands' fine relief: uHd.w 2 at hands.json lod.skin's rung only, the close one; operator/handSculpt.js)
  assert.equal(HANDS.lod.skin, 0);
  assert.match(src('../src/operator/handSculpt.js'), /lod\.skin \? 2 : 1/);
  // (the simulated tears and sweat cleared off the close rung: rig.js updateFace, faceTears.js clearTears and clearSweat)
  const td = new Float32Array(8).fill(3), sd = new Float32Array(8).fill(2);
  const fig = { mat: { userData: { garment: { uTD: { value: td }, uSD: { value: sd } } } } };
  clearTears(fig);
  clearSweat(fig);
  assert.ok(td[0] === 0 && sd[0] === 0, 'their counts 0: the ifs on uTD[0].x and uSD[0].x false');
  assert.match(rig, /if \(lv === 2\) tearStep\(this, dt\);\s*else clearTears\(this\);/);
  // (the teeth close up: shown at the close rung only (lv 2 there), never on the ICT head's own uTE; the muscles all the close rung's)
  assert.match(rig, /const want = lv === 2 && R\.allows\.teeth > 0 \? 1 : 0/);
  for (const [id, m] of Object.entries(RIG.muscles ?? {})) if (m && typeof m === 'object' && m.lod) assert.equal(m.lod, 'close', `the muscle ${id}`);
  // (the octaves faded: past every tier's close reach (faceNear) at its render scale on a 3840 × 2160 screen at 50 degrees, a pixel's
  // footprint gFw (|dFdx| + |dFdy| of the position, at least √2 pixels) × fadeFreq over aF's .45: aF 0 there)
  for (const L of QUALITY_LEVELS) {
    const Q = QUALITY_PRESETS[L];
    const px = (Q.faceNear * 2 * Math.tan((25 * Math.PI) / 180)) / (2160 * (Q.scale ?? 1));
    assert.ok(Math.SQRT2 * px * N.fadeFreq >= 0.45, `${L}: a pixel ${(px * 1000).toFixed(2)} mm at ${Q.faceNear} m: aF(${N.fadeFreq}) not 0`);
  }
  // (each head found in the close program's text: a cut that finds nothing throws, and the swaps made it const)
  const cut = cutIfs('float cr=uSkM.z<.5||uSkM.z>2.5?1.:0.;if(cr>0.){a;}if(cr>0.&&b)c(1);if(uSkM.w>0.&&body&&uSkM.z>2.5){g;}if(uHd.w>1.5&&abs(uSkM.z-1.5)>.9)f(p,i);if(uTD[0].x>.5&&x){t;}if(uSD[0].x>.5&&x){s;}float rl=uSkM.z<.5||uSkM.z>2.5?1.:0.;k;', NEAR_CUT.heads, NEAR_CUT.swaps);
  assert.equal(cut.text, 'const float cr=0.;const float rl=0.;k;');
  assert.throws(() => cutIfs('if(cr>0.){a;}else{b;}', ['cr>0.']), /else/);
  assert.throws(() => cutIfs('x;', ['cr>0.']), /no if/);
  // (notNear's blocks resolved on the near side)
  assert.equal(resolveNear(`a;${notNear('c;')}b;${nearElse('x;', 'y;')}`).replace(/\s+/g, ''), 'a;b;y;');
});

test("the sun and directional lights' RE_Direct once, in a loop after their blocks: the same calls in the same order", () => {
  const chunk = THREE.ShaderChunk.lights_fragment_begin;
  const one = oneDirectCall(chunk, 4);
  const sun = chunk.indexOf('#if ( NUM_SUN_LIGHTS > 0 ) && defined( RE_Direct )'), rect = chunk.indexOf('#if ( NUM_RECT_AREA_LIGHTS > 0 )');
  const was = [...chunk.slice(sun, rect).matchAll(/RE_Direct\(\s*(\w+)\s*,/g)].map((m) => m[1]);
  const now = [...one.matchAll(/opPut\((\w+)\);/g)].map((m) => m[1]);
  assert.ok(was.length >= 2, `the sun's and the directional lights' calls (${was.join(', ')})`);
  assert.deepEqual(now, was, 'each call stored, in its order');
  // (the point and spot lights' loops untouched, before; the rest of the chunk as it was)
  assert.equal(one.slice(0, one.indexOf('#if defined( RE_Direct )\nIncidentLight opL0')), chunk.slice(0, sun));
  assert.equal(one.slice(one.indexOf('#if ( NUM_RECT_AREA_LIGHTS > 0 )')), chunk.slice(rect));
  // (one call, in a loop bounded by a uniform, over the stored ones in their order)
  const loop = one.slice(one.indexOf('for(int opQ'));
  assert.equal((loop.match(/RE_Direct\(/g) ?? []).length, 1);
  assert.match(loop, /opQ<4\+uLightLoop0/);
  assert.match(one, /if\(opN==0\)opL0=L;else if\(opN==1\)opL1=L;else if\(opN==2\)opL2=L;else if\(opN==3\)opL3=L;opN\+\+;/);
  // (one call or none: as it was)
  assert.equal(oneDirectCall(chunk, 1), chunk);
  // (in the figure's program: RE_Direct reached once with the pasture's sun and the caustics' mirrored sun)
  const P = programs();
  for (const k of ['body', 'near', 'far']) assert.equal(programStats(P[k].fragment).perFunction.get('RE_Direct_Physical')?.uses, 1, `${k}: one RE_Direct`);
});

test("the programs a figure asks for: close (body and head), near (body and head), far head, kit; two figures as many as one", () => {
  const count = (figures) => {
    const { r, S, cam } = pasture();
    for (let i = 0; i < figures; i++) {
      const M = figure();
      S.add(figureMesh(M.body), figureMesh(M.head), figureMesh(M.near), figureMesh(M.headNear), figureMesh(M.far), figureMesh(M.kit, false));
    }
    r.compile(S, cam);
    return r.info.programs.length;
  };
  const one = count(1), two = count(2);
  assert.equal(one, 4, `one figure's programs: ${one}`);
  assert.equal(two, one);
  const A = figure(), B = figure();
  assert.equal(A.near.customProgramCacheKey(), A.headNear.customProgramCacheKey());
  assert.equal(A.near.customProgramCacheKey(), B.near.customProgramCacheKey());
  assert.notEqual(A.near.customProgramCacheKey(), A.body.customProgramCacheKey());
  assert.deepEqual(A.near.defines, { OP_NEAR: '' });
  // (his uniforms the same holders; the close material's first stand-in its near one, the near one's its plain one; the head's its own)
  assert.equal(A.near.userData.U, A.body.userData.U);
  assert.equal(A.body.userData.standInFirst, A.near);
  assert.equal(A.head.userData.standInFirst, A.headNear);
  assert.equal(A.near.userData.standIn, A.body.userData.standIn);
  assert.equal(A.near.userData.standInFirst, undefined);
  for (const k of ['far', 'kit']) assert.equal(A[k].userData.standInFirst, undefined, `${k}: no near stand-in`);
});

/** A renderer that only records (test/asyncCompile.test.js's): ready(m) whether m's program is in. */
function fakeRenderer() {
  const drawn = [], props = new Map();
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
  return { R, drawn };
}

test('the close material drawn as its near one while its program compiles: the plain stand-in only till the near one is in', () => {
  const { R, drawn } = fakeRenderer();
  const ac = installAsyncCompile(R, { now: () => 0 });
  const scene = new THREE.Scene();
  const M = figure();
  const a = new THREE.Mesh(new THREE.BoxGeometry(), M.body);
  const frame = () => {
    drawn.length = 0;
    R.renderBufferDirect(null, scene, a.geometry, M.body, a, null);
    ac.flush();
  };
  let ready = new Set([M.body.userData.standIn]);
  R.ready = (m) => ready.has(m);
  for (let i = 0; i < 3; i++) frame();
  assert.ok(drawn.includes(M.body.userData.standIn) && !drawn.includes(M.near) && !drawn.includes(M.body), 'the plain stand-in while both compile');
  ready.add(M.near);
  for (let i = 0; i < 3; i++) frame();
  assert.ok(drawn.includes(M.near) && !drawn.includes(M.body), 'his near program once it is in, his close one compiling on');
  ready = { has: () => true };
  for (let i = 0; i < 3; i++) frame();
  assert.ok(drawn.includes(M.body), 'his close program once it is in');
});

test("the velocity's hook: a shader's type from its making, the context not asked", async () => {
  const { installVelocity } = await import('../src/render/velocity.js');
  const { gl } = glStandIn();
  let asked = 0;
  const get = gl.getShaderParameter?.bind(gl);
  gl.getShaderParameter = (s, p) => (p === gl.SHADER_TYPE && asked++, get?.(s, p));
  const r = new THREE.WebGLRenderer({ canvas: canvasStandIn(), context: gl });
  installVelocity(r);
  const S = new THREE.Scene();
  S.add(new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial()));
  r.compile(S, new THREE.PerspectiveCamera());
  assert.ok(r.velocityOn, `the velocity on (${r.velocityWhyNot ?? ''})`);
  assert.equal(asked, 0, 'no SHADER_TYPE query: a round trip to the GPU process for each shader');
});
