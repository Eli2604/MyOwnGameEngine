// The figure's programs off the page's thread (WP-SHADERCOST2, plan round 261). The lead's probe after WP-SHADERCOST
// (/?scenario=pasture&shaderStats=1, headless Edge, a Radeon 780M, ANGLE/D3D11, a cold shader cache): the page waited 104 s on
// the first 'operator' program though the driver compiles in the background (KHR_parallel_shader_compile yes); two full
// 'operator' programs (one skinned, one plain) and no 'operator:kit'; the stand-in 109 k characters of fragment.
//  1. render/textureUnits.js overBudget read every program's uniforms (three's getUniforms: its first use, which waits for the
//     link) each time the programs' count changed: the figure's a moment after the view's precompile started it. Now it reads
//     only those whose compile is done (render/gpuAdapter.js programSettled), each once; render/velocity.js likewise; and the
//     background compile (render/asyncCompile.js) knows the scene before its first shadow pass.
//  2. operator/rig.js operatorStub compiled his body's material on a plain mesh too (a full unskinned program nobody draws)
//     and never his kit's: now its plain mesh carries his kit's material, as the game's figures' kit does.
//  3. operator/shader.js makeOperatorLite: three's standard material, three's skinning, a flat colour per part.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import { glStandIn, canvasStandIn, preprocess } from './helpers/glStandIn.mjs';
import { programStats } from './helpers/programStats.mjs';
import RULES from '../src/files/rules/shaderCompile.json' with { type: 'json' };
import '../src/render/lightLoops.js';
import '../src/render/caustics.js';
import { dqSkinMaterial } from '../src/operator/dqSkin.js';

const R = RULES.standIn;
const COMPLETION_STATUS_KHR = 0x91b1;
const { makeOperatorMaterial, makeOperatorKitMaterial } = await import('../src/operator/shader.js');
const { installAsyncCompile } = await import('../src/render/asyncCompile.js');
const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

/** A box with the figure's attributes (aId, aUV, aAO, aG), skinned (one bone) or not. */
function figureMesh(material, skinned) {
  const g = new THREE.BoxGeometry(), n = g.attributes.position.count;
  for (const [k, s] of [['aId', 1], ['aUV', 2], ['aAO', 1], ['aG', 2]]) g.setAttribute(k, new THREE.BufferAttribute(new Float32Array(n * s), s));
  if (!skinned) return new THREE.Mesh(g, material);
  g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(new Uint16Array(n * 4), 4));
  g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(new Float32Array(n * 4).fill(0.25), 4));
  const bone = new THREE.Bone(), m = new THREE.SkinnedMesh(g, material);
  m.add(bone);
  m.bind(new THREE.Skeleton([bone]));
  return m;
}

/** Each material's program (skinned) as a scene lights them (its sun shadowed, its sky): { [name]: { vertex, fragment } } (the texts handed to the driver). */
function programsOf(materials) {
  const { gl, sources } = glStandIn();
  const r = new THREE.WebGLRenderer({ canvas: canvasStandIn(), context: gl });
  r.shadowMap.enabled = true;
  const S = new THREE.Scene();
  const sun = new THREE.DirectionalLight();
  sun.castShadow = true;
  S.add(sun, new THREE.HemisphereLight());
  const out = {};
  for (const [k, m] of Object.entries(materials)) {
    const mesh = figureMesh(m, true);
    S.add(mesh);
    const n = sources.length;
    r.compile(S, new THREE.PerspectiveCamera());
    const v = sources.slice(n).find((s) => s.type === 'vertex'), f = sources.slice(n).find((s) => s.type === 'fragment');
    assert.ok(v && f, `${k}: a program compiled`);
    out[k] = { vertex: v.src, fragment: f.src };
    S.remove(mesh);
  }
  return out;
}

test("the figure's stand-in: three's standard program skinned by three, a few hundred characters of its own, a fraction of his body's", () => {
  const base = makeOperatorMaterial();
  const lite = base.userData.standIn;
  assert.ok(lite?.isMeshStandardMaterial && lite.userData.isStandIn, 'his stand-in: three\'s standard material');
  assert.equal(makeOperatorKitMaterial(base).userData.standIn, lite, 'his kit drawn as the same stand-in meanwhile');
  // (WP-DQGPU: the stand-in skinned as his body is, operator/dqSkin.js, ~2.9 k characters of vertex stage; the plain one
  // the same, so what is the stand-in's own is still its colours)
  const plain = dqSkinMaterial(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85, metalness: 0, envMapIntensity: 0.8 }));
  const P = programsOf({ body: base, lite, plain });
  const own = { vertex: P.lite.vertex.length - P.plain.vertex.length, fragment: P.lite.fragment.length - P.plain.fragment.length };
  console.log(`# body: vertex ${P.body.vertex.length} + fragment ${P.body.fragment.length}; stand-in: vertex ${P.lite.vertex.length} + fragment ${P.lite.fragment.length}; plain standard: vertex ${P.plain.vertex.length} + fragment ${P.plain.fragment.length}; the stand-in's own ${own.vertex} + ${own.fragment}`);
  assert.ok(own.vertex <= R.maxOwnVertex, `the stand-in's vertex stage adds ${own.vertex} characters to three's (at most ${R.maxOwnVertex})`);
  assert.ok(own.fragment <= R.maxOwnFragment, `its fragment adds ${own.fragment} (at most ${R.maxOwnFragment})`);
  const st = (k, s) => programStats(preprocess(P[k][s]));
  const bf = st('body', 'fragment'), lf = st('lite', 'fragment'), bv = st('body', 'vertex'), lv = st('lite', 'vertex');
  console.log(`# inlined: body fragment ${bf.inlined}, stand-in ${lf.inlined}; body vertex ${bv.inlined}, stand-in ${lv.inlined}`);
  assert.ok(lf.inlined <= R.maxInlinedShare * bf.inlined, `the stand-in's fragment inlined ${lf.inlined} > ${R.maxInlinedShare} × his body's ${bf.inlined}`);
  assert.ok(lv.inlined <= R.maxVertexInlinedShare * bv.inlined, `its vertex stage inlined ${lv.inlined} > ${R.maxVertexInlinedShare} × his body's ${bv.inlined}`);
  // (skinned as three skins: its skinning lines three's own, and nothing of his moves the vertex (the garments, the face's
  // rig, the jiggle): the vertex lands where three's skinning puts it, as his body's bones say)
  const av = preprocess(P.lite.vertex), pv = preprocess(P.plain.vertex);
  assert.match(pv, /skinMatrix/, 'the plain standard program skinned');
  for (const line of pv.split('\n').filter((l) => /\bskin(Matrix|Vertex|ned)\b|boneMat[XYZW]/.test(l))) assert.ok(av.includes(line), `three's skinning line in the stand-in: ${line.trim()}`);
  const moves = (t) => (t.match(/\btransformed(\.\w+)?\s*[+\-*/]?=(?!=)/g) ?? []).length;
  assert.equal(moves(av), moves(pv), 'no move of the vertex of its own');
  assert.doesNotMatch(av, /\bfHead\b|\bnkT\b|\bgd\b\s*=|aJig|aCurv/, 'none of his vertex stage (the garments, the face, the neck, the jiggle)');
  // (its colours: every part's, his clothes', his hit flash, his clothes cut under a worn garment)
  assert.match(av, /vec3 liteCol\(int id,vec2 g\)/);
  assert.match(av, /vLite=liteCol\(int\(aId\+\.5\),aG\)/);
  const af = preprocess(P.lite.fragment);
  assert.match(af, /coverCut\(\);float aoD=/);
  assert.match(af, /uHit\*\.5/);
  assert.doesNotMatch(af, /void surf\(\)|\bvn\(|\bfbm\(/, 'none of his surface');
});

test("the stand-in's program key moved with it; the golden material file pins the new one (test/fixtures/webglMaterials.json figureLite)", () => {
  const lite = makeOperatorMaterial().userData.standIn;
  const key = lite.customProgramCacheKey();
  assert.match(key, /^operator-lite-8\|shader:lite:/);
  const golden = JSON.parse(read('test/fixtures/webglMaterials.json')).figureLite;
  assert.equal(golden.key, key);
  assert.equal(golden.type, 'MeshStandardMaterial');
});

test("the game's figures: his rifle, magazine, carbine, helmet and pack on his kit's material, no plain mesh with his body's (render/enemies.js buildOperator)", async () => {
  const { OperatorFigure, operatorClips, weaponKit, solve, pose0 } = await import('../src/operator/rig.js');
  const { EnemyRenderer } = await import('../src/render/enemies.js');
  const geo = () => new THREE.BoxGeometry(0.05, 0.05, 0.05);
  const mat = new THREE.MeshStandardMaterial();
  const sl = solve(Object.assign(pose0(), { sling: 1 })), sl2 = solve(Object.assign(pose0(), { sling2: 1 }));
  const A = Object.assign({
    person: [geo()], carrier: geo(), sling: geo(), rifle: geo(), mag: geo(), helmet: geo(), pack: geo(), secondary: geo(), antenna: geo(), mic: geo(), foam: geo(),
    cords: [], black: mat, grenade: geo(), grenadeFuse: geo(), grenadeMat: mat, flashTex: null,
    drone: new THREE.Group(), goggles: new THREE.Group(), ctrl: new THREE.Group(),
    slungPos: sl.weaponPos, slungQ: sl.weapon, slung2Pos: sl2.weaponPos, slung2Q: sl2.weapon, clips: operatorClips(),
  }, weaponKit());
  const ctx = { op: A, scene: new THREE.Scene() };
  // (and the warm-up's figure, made as render/enemies.js warmUp makes it)
  const figs = [EnemyRenderer.prototype.buildOperator.call(ctx, 'rifle'), new OperatorFigure(A, { zones: false, loadout: 'rifle' })];
  for (const f of figs) {
    assert.ok(f instanceof OperatorFigure);
    assert.ok(f.kitMat && f.kitMat !== f.mat && f.kitMat.name === 'operator:kit', 'his kit\'s own material');
    const { rifle, mag, secondary, helmet, pack } = f.parts;
    for (const [n, o] of Object.entries({ rifle, mag, secondary })) assert.equal(o.material, f.kitMat, `${n}: his kit's material`);
    for (const [n, g] of Object.entries({ helmet, pack })) assert.ok(g.children.some((c) => c.material === f.kitMat), `${n}: his kit's material`);
    // (his body's program only skinned: a plain mesh with his body's material was a second full program, unskinned)
    const plainBody = [];
    f.group.traverse((o) => o.isMesh && !o.isSkinnedMesh && o.material === f.mat && plainBody.push(o.name || o.type));
    assert.deepEqual(plainBody, [], 'no plain mesh drawn with his body\'s material');
    f.dispose();
  }
});

test("the precompile's stub (operator/rig.js operatorStub): his body's material skinned and his kit's on the plain mesh, the programs the game draws", async () => {
  const { operatorStub } = await import('../src/operator/rig.js');
  const g = operatorStub();
  assert.ok(g, 'made once per page (none made before in this file)');
  const meshes = [];
  g.traverse((o) => o.isMesh && meshes.push(o));
  const skinned = meshes.filter((o) => o.isSkinnedMesh), plain = meshes.filter((o) => !o.isSkinnedMesh);
  assert.equal(skinned.length, 1);
  assert.equal(plain.length, 1);
  assert.equal(skinned[0].material.name, 'operator');
  assert.equal(plain[0].material.name, 'operator:kit');
  assert.equal(plain[0].material.userData.U, skinned[0].material.userData.U, 'his kit\'s material his body\'s sibling');
  assert.equal(plain[0].material.userData.standIn, skinned[0].material.userData.standIn, 'one stand-in for both (enemies.js compileLite)');
  assert.equal(operatorStub(), null, 'once per page');
});

test('programSettled: a program is queried only once the driver says it is done (render/gpuAdapter.js)', async () => {
  const { programSettled } = await import('../src/render/gpuAdapter.js');
  assert.equal(programSettled(null), false);
  assert.equal(programSettled({ isReady: () => false }), false);
  assert.equal(programSettled({ isReady: () => true }), true);
  assert.equal(programSettled({}), true, 'no isReady (a test\'s program): ready');
  assert.equal(
    programSettled({
      isReady() {
        throw new Error('lost');
      },
    }),
    false,
  );
});

test('the texture units\' check (render/textureUnits.js overBudget) never reads a program still compiling; each read once, when done', async () => {
  const { overBudget } = await import('../src/render/textureUnits.js');
  const SAMPLER_2D = 0x8b5e;
  let ready = false, compilingReads = 0, doneReads = 0;
  const compiling = {
    name: 'operator',
    cacheKey: 'a',
    isReady: () => ready,
    getUniforms() {
      if (!ready) compilingReads++;
      return { seq: [{ id: 'map', type: SAMPLER_2D }, { id: 'tatTex', type: SAMPLER_2D }] };
    },
  };
  const done = {
    name: 'heavy',
    cacheKey: 'b',
    isReady: () => true,
    getUniforms() {
      doneReads++;
      return { seq: [{ id: 'a', type: SAMPLER_2D }, { id: 'b', type: SAMPLER_2D }] };
    },
  };
  const renderer = { capabilities: { maxTextures: 1 }, info: { programs: [compiling, done] } };
  const warn = console.warn;
  console.warn = () => {};
  try {
    const first = overBudget(renderer);
    assert.equal(compilingReads, 0, 'the compiling program not read (its read waited for the driver: the pasture\'s 104 s)');
    assert.equal(first.waiting, 1, 'it is left for a later call');
    assert.deepEqual(first.map((x) => x.name), ['heavy'], 'the one done read and named');
    const again = overBudget(renderer);
    assert.equal(again.waiting, 1);
    assert.equal(doneReads, 1, 'each program read once');
    ready = true;
    const last = overBudget(renderer);
    assert.equal(last.waiting, 0);
    assert.deepEqual(last.map((x) => x.name).sort(), ['heavy', 'operator']);
    assert.equal(compilingReads, 0);
  } finally {
    console.warn = warn;
  }
  // (the view looks again each frame while some are still compiling, not only when their count changes)
  const view = read('src/render/view.js');
  assert.match(view, /if \(np !== this\._unitsChecked \|\| this\._unitsWaiting\) \{/);
  assert.match(view, /this\._unitsWaiting = overBudget\(this\.renderer\)\.waiting \?\? 0;/);
});

test("nothing in src/ reads a program's uniforms or attributes but the two that ask programSettled first", () => {
  const root = path.resolve(import.meta.dirname, '../src');
  const found = [];
  const walk = (d) => {
    for (const f of readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, f.name);
      if (f.isDirectory()) walk(p);
      else if (f.name.endsWith('.js') && /\.get(Uniforms|Attributes)\??\.?\(/.test(readFileSync(p, 'utf8'))) found.push(path.relative(root, p).replace(/\\/g, '/'));
    }
  };
  walk(root);
  assert.deepEqual(found.sort(), ['render/textureUnits.js', 'render/velocity.js'], `a new reader of three's program uniforms: ask gpuAdapter.js programSettled first (${found})`);
  const vel = read('src/render/velocity.js');
  const finds = vel.match(/\.find\(\(p\) => p\?\.getUniforms[^)]*\)/g) ?? [];
  assert.ok(finds.length >= 2, 'velocity.js: its program lookups found');
  for (const f of finds) assert.match(f, /programSettled\(p\)/, `velocity.js: ${f}`);
  assert.match(read('src/render/textureUnits.js'), /if \(!programSettled\(p\)\) \{/);
});

test("the figure drawn as its stand-in on every pass, shadows included, till its own program is done; no program queried before it is done", () => {
  const { gl } = glStandIn();
  const done = new Set();
  const early = [];
  const gpp = gl.getProgramParameter, gil = gl.getProgramInfoLog;
  gl.getProgramParameter = (pr, p) => {
    if (p === COMPLETION_STATUS_KHR) return done.has(pr);
    if (!done.has(pr)) early.push(p);
    return gpp(pr, p);
  };
  gl.getProgramInfoLog = (pr) => {
    if (!done.has(pr)) early.push('info log');
    return gil(pr);
  };
  const r = new THREE.WebGLRenderer({ canvas: canvasStandIn(), context: gl });
  r.shadowMap.enabled = true;
  const drawn = [];
  const rb = r.renderBufferDirect;
  r.renderBufferDirect = function (cam, scene, geo, m, o, g) {
    drawn.push([scene ? 'scene' : 'shadow', m]);
    return rb.call(this, cam, scene, geo, m, o, g);
  };
  const scene = new THREE.Scene();
  const sun = new THREE.DirectionalLight();
  sun.castShadow = true;
  scene.add(sun, new THREE.HemisphereLight());
  const base = makeOperatorMaterial(), kit = makeOperatorKitMaterial(base), lite = base.userData.standIn;
  const body = figureMesh(base, true), gear = figureMesh(kit, false);
  for (const m of [body, gear]) {
    m.castShadow = m.receiveShadow = true;
    m.frustumCulled = false;
    scene.add(m);
  }
  const cam = new THREE.PerspectiveCamera(50, 1, 0.1, 100);
  cam.position.set(0, 0.5, 5);
  cam.lookAt(0, 0, 0);
  const ac = installAsyncCompile(r, { gate: (s) => s === scene });
  assert.ok(ac.stats.on, 'the background compile on (the stand-in context has KHR_parallel_shader_compile)');
  const frame = () => {
    drawn.length = 0;
    r.render(scene, cam);
    ac.flush();
  };
  const his = (m) => m === base || m === kit;
  const glProgs = (m) => [...(r.properties.get(m).programs?.values() ?? [])].map((p) => p.program);
  // 1. nothing done: nothing of his drawn on any pass, nothing queried (the first frame's shadow pass too)
  frame();
  frame();
  assert.equal(early.length, 0, `a program queried before it was done: ${early}`);
  assert.ok(!drawn.some(([, m]) => his(m)), 'his own material not drawn while it compiles');
  assert.ok(glProgs(base).length && glProgs(kit).length && glProgs(lite).length, 'his, his kit\'s and the stand-in\'s programs started');
  // 2. every program done but his body's and his kit's: the stand-in drawn in their place, the casters' depth programs in
  for (const p of r.info.programs) if (!glProgs(base).includes(p.program) && !glProgs(kit).includes(p.program)) done.add(p.program);
  frame();
  frame();
  assert.equal(early.length, 0, `queried before done: ${early}`);
  assert.ok(!drawn.some(([, m]) => his(m)), 'still not his own');
  assert.equal(drawn.filter(([k, m]) => k === 'scene' && m === lite).length, 2, 'the stand-in drawn for his body and his kit');
  assert.ok(drawn.some(([k]) => k === 'shadow'), 'the shadow pass drawn (its depth programs done)');
  // 3. all done: drawn as himself
  for (const p of r.info.programs) done.add(p.program);
  frame();
  frame();
  assert.equal(early.length, 0);
  assert.ok(drawn.some(([k, m]) => k === 'scene' && m === base) && drawn.some(([k, m]) => k === 'scene' && m === kit), 'his body and his kit drawn as themselves');
  assert.ok(!drawn.some(([k, m]) => k === 'scene' && m === lite), 'the stand-in no more');
  ac.uninstall();
});
