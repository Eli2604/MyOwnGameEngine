import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { installFakeDom } from './fakeDom.js';
import { canvasStandIn, preprocess } from './helpers/glStandIn.mjs';
import { watchedGL } from './helpers/watchedGL.mjs';
import { figureMesh, figureMaterials, litScene, unmacro } from './helpers/figurePrograms.mjs';
import { programStats } from './helpers/programStats.mjs';
import { installVelocity, velocityWrites, materialWrites, velocityTwin, setAutoSolo, twinableFragment, litTwin, LIT_TWIN_FRAG } from '../src/render/velocity.js';
import { patchShader, patchesOf } from '../src/render/shaderPatch.js';
import { installAsyncCompile } from '../src/render/asyncCompile.js';
import { QUALITY_PRESETS } from '../src/render/quality.js';
import { fitLightCounts } from '../src/render/textureUnits.js';
import { NearCascades } from '../src/render/shadowCascades.js';
import RULES from '../src/files/rules/shaderCompile.json' with { type: 'json' };

// WP-OPCOMPILE5 (FEAT-337, plan round 505). The lead's cold pasture after WP-OPCOMPILE4 (Radeon 780M, ANGLE/D3D11):
// operator:near:motion 25.5 s and standIn:operator:motion 17.6 s, about their figure program's own time, each a 56 k / 30 k
// character copy of his whole vertex stage; and the page not answering for one 20 s poll at ~60 s.
//  1. The twins' vertex stage light (operator/shader.js MOTION_DROPS, motionVertex): what moves his surface kept to the
//     character, what only his look reads left out. Measured here before (his program's own vertex stage: WP-OPCOMPILE4's twin
//     had its text) and after.
//  2. A pasture-like scene (the high tier's lights and cascades, a real figure with his kit, the sun's, a spot's and a point
//     light's shadows, the velocity's and the SSR's outputs) on a stand-in context that keeps each program compiling some
//     frames: no query that waits for the driver on a program not done, no program drawn before it is done, and the programs
//     whose first draw ANGLE compiles again (its pixel shader for another set of draw buffers: watchedGL relinks) listed.

const doc = installFakeDom();
const mk = doc.createElement.bind(doc);
const ctx2d = new Proxy({}, { get: () => () => ({ addColorStop() {} }) });
doc.createElement = (t) => Object.assign(mk(t), t === 'canvas' ? { getContext: () => ctx2d } : {});
globalThis.requestAnimationFrame ??= (f) => setTimeout(f, 0);
globalThis.cancelAnimationFrame ??= (i) => clearTimeout(i);

const { MOTION_DROPS, motionVertex } = await import('../src/operator/shader.js');

/** Each figure program's and its twin's vertex text under the pasture's lights, the velocity on (as the page hands them over). */
function twinTexts() {
  const { r, S, sources, cam } = litScene('pasture');
  assert.equal(installVelocity(r), true);
  const M = figureMaterials();
  M.standIn = M.close.userData.standIn;
  const out = {};
  for (const k of ['close', 'near', 'far', 'kit', 'standIn']) {
    const one = (mat) => {
      const mesh = figureMesh(mat, k !== 'kit');
      S.add(mesh);
      const n = sources.length;
      r.compile(S, cam);
      S.remove(mesh);
      return sources.slice(n).find((s) => s.type === 'vertex')?.src;
    };
    out[k] = { own: one(M[k]), twin: one(velocityTwin(M[k])) };
    assert.ok(out[k].own && out[k].twin, `${k}: both compiled`);
  }
  return out;
}
const active = (src) => unmacro(preprocess(src));
const mainLines = (t) => t.slice(t.indexOf('void main()')).split('\n').map((l) => l.trim()).filter(Boolean);

test("the twins' vertex stage light: before (his program's own, WP-OPCOMPILE4's twin) and after", () => {
  const T = twinTexts();
  const rows = [];
  for (const [k, { own, twin }] of Object.entries(T)) {
    const a = programStats(active(own)), b = programStats(active(twin));
    rows.push(`${k.padEnd(8)} chars ${own.length} → ${twin.length}, inlined ${a.inlined} → ${b.inlined} (${((100 * b.inlined) / a.inlined).toFixed(0)} %)`);
    assert.ok(b.inlined <= RULES.motion.maxVertexShare * a.inlined, `${k}: the twin's vertex inlined ${b.inlined} > ${RULES.motion.maxVertexShare} × ${a.inlined}`);
    assert.ok(twin.length < own.length, `${k}: the twin's text shorter`);
    const reach = (n) => b.perFunction.get(n)?.uses ?? 0;
    assert.equal(reach('teethN'), 0, `${k}: the teeth's normal not worked out`);
    assert.equal(reach('liteCol'), 0, `${k}: the stand-in's colours not worked out`);
    assert.ok(reach('nkF') <= 1, `${k}: the neck's crease once (its offset), not its normal's two more`);
    const m = active(twin).slice(active(twin).indexOf('void main()'));
    // (the kit's vertex stage sets the body's varyings to constants: operator/shader.js operatorKitVertex)
    for (const v of ['vNormal', 'vViewPosition', 'vSpotLightCoord', 'vDirectionalShadowCoord', 'vSunShadowWorldPosition', 'vFigC', 'vPig', 'vNk', 'vFogDepth', 'vLite'])
      if (!(k === 'kit' && (v === 'vPig' || v === 'vNk'))) assert.ok(!new RegExp(`\\b${v}(\\s*\\[[^\\]]*\\])?\\s*=[^=]`).test(m), `${k}: ${v} not written`);
    for (const v of ['gl_Position', 'vVelCur', 'vVelPrev', 'vId']) assert.ok(new RegExp(`\\b${v}\\s*=[^=]`).test(m), `${k}: ${v} written`);
  }
  console.log(`# the twins' vertex stage, pasture lights, velocity on:\n#   ${rows.join('\n#   ')}`);
  // (the close one's the most: the teeth's normal, ~19 k inlined, is his look's alone)
  const c = programStats(active(T.close.twin)).inlined, n = programStats(active(T.near.twin)).inlined;
  assert.ok(c < 0.7 * programStats(active(T.close.own)).inlined, `close: ${c}`);
  assert.ok(n < programStats(active(T.near.own)).inlined - 3000, `near: ${n}`);
});

test("the twin's positions by his program's own expressions: its main his program's lines in order, those it leaves out move nothing", () => {
  const T = twinTexts();
  const moves = /\b(transformed|gl_Position|velPrev|velBase|vVelCur|vVelPrev|mvPosition|skinned|skinVertex|fP|h|d2|dqS|dqV0|dqP0|nkT|jo)\s*(\.\w+)?\s*([+\-*/]?=)(?!=)/;
  for (const [k, { own, twin }] of Object.entries(T)) {
    // (his program's text with the drops' replacements made: the twin's main a subsequence of its main, line by line)
    const a = mainLines(active(motionVertex(own).text)), b = mainLines(active(twin));
    const left = [];
    let i = 0;
    for (const l of b) {
      let j = i;
      while (j < a.length && a[j] !== l) j++;
      assert.ok(j < a.length, `${k}: a line of the twin's not his program's (in order): ${l.slice(0, 120)}`);
      left.push(...a.slice(i, j));
      i = j + 1;
    }
    left.push(...a.slice(i));
    for (const l of left) assert.ok(!moves.test(l) || /^#|^vec3 transformedNormal|transformedNormal|shadowWorld|worldPosition|vViewPosition|vFog/.test(l), `${k}: a line left out moves the surface: ${l.slice(0, 160)}`);
  }
  // every drop names what it leaves out, each a text of its own
  assert.ok(MOTION_DROPS.every(([n, a]) => typeof n === 'string' && typeof a === 'string' && a.length > 0));
});

test('motion.lightVertex false: the twin has his whole vertex stage (WP-OPCOMPILE4)', () => {
  const was = RULES.motion.lightVertex;
  RULES.motion.lightVertex = false;
  try {
    const T = twinTexts();
    const strip = (s) => s.replace(/#define SHADER_NAME [^\n]*\n/, '');
    for (const k of ['near', 'standIn']) assert.equal(strip(T[k].twin), strip(T[k].own), k);
  } finally {
    RULES.motion.lightVertex = was;
  }
});

// ---- part 2: what else holds the page while a pasture's figures come in ----

/** A renderer on the watched stand-in with the pasture's high tier lights, the velocity and the background compile as render/view.js has them. */
async function pasture() {
  const { gl, W } = watchedGL();
  const r = new THREE.WebGLRenderer({ canvas: canvasStandIn(), context: gl });
  r.shadowMap.enabled = true;
  r.shadowMap.type = THREE.PCFShadowMap;
  assert.equal(installVelocity(r), true);
  const S = new THREE.Scene();
  const ac = installAsyncCompile(r, { gate: (s) => s === S });
  const P = QUALITY_PRESETS.high, rig = fitLightCounts(P.lights, 16, undefined, 1);
  const sun = new THREE.DirectionalLight();
  sun.castShadow = true;
  const NC = new NearCascades(P.cascades?.near ?? 2, 256);
  NC.show(true);
  S.add(sun, sun.target, NC, new THREE.HemisphereLight());
  for (let i = 0; i < rig.point; i++) {
    const p = new THREE.PointLight(0xffffff, 1, 10);
    p.castShadow = i < Math.max(1, rig.pointShadows);
    S.add(p);
  }
  for (let i = 0; i < rig.spot; i++) {
    const s = new THREE.SpotLight(0xffffff, 1, 10);
    s.castShadow = i < rig.spotShadows;
    S.add(s, s.target);
  }
  S.fog = new THREE.FogExp2(0xffffff, P.fog);
  S.add(new THREE.Mesh(new THREE.PlaneGeometry(40, 40), new THREE.MeshStandardMaterial()));
  const cam = new THREE.PerspectiveCamera(50, 1.5, 0.05, 500);
  cam.position.set(0, 1.6, 3.5);
  cam.updateMatrixWorld();
  // a real figure on his near program with his kit (render/enemies.js warmUp's: near, the rifle), and a far head's program
  const { loadOperatorBody, OperatorFigure } = await import('../src/operator/rig.js');
  const A = await loadOperatorBody({ lod: 'game', sync: true, distant: false, kit: [] });
  const fig = new OperatorFigure(A, { near: true, loadout: 'rifle' });
  await fig.askKit?.();
  S.add(fig.group);
  const far = figureMesh(figureMaterials().far);
  far.position.set(2, 1, -6);
  far.castShadow = true;
  S.add(far);
  S.updateMatrixWorld(true);
  const rt = new THREE.WebGLRenderTarget(8, 8, { count: 3, type: THREE.HalfFloatType });
  rt.textures[1].name = 'velocity';
  rt.textures[2].name = 'material';
  W.watching = true;
  const frame = () => {
    r.setRenderTarget(rt);
    velocityWrites(true);
    materialWrites(true);
    try {
      r.render(S, cam);
    } finally {
      velocityWrites(false);
    }
    ac.flush();
    W.tick();
  };
  return { r, S, W, frame };
}

test("a pasture's figure coming in: no query waits on a program compiling, none drawn unready; his own never compiled again at a draw", async () => {
  const V = await pasture();
  for (let f = 0; f < 24; f++) V.frame();
  const { W } = V;
  assert.deepEqual(W.early, [], 'a query that waits for the driver on a program not done');
  assert.deepEqual([...new Set(W.draws.filter((d) => !d.ready).map((d) => d.name))], [], 'a program drawn before it was done');
  const names = new Set(W.draws.map((d) => d.name));
  for (const n of ['operator:near', 'operator:kit', 'operator:far', 'operator:near:motion', 'operator:kit:motion', 'dqSkin:depth', 'dqSkin:distance']) assert.ok(names.has(n), `${n} drawn (drew: ${[...names].join(', ')})`);
  // (the queries that do wait, made of programs done: three's first use, once each)
  console.log(`# queries that wait for the GPU process (all on programs done): ${[...W.sync].map(([k, n]) => `${k} ${n}`).join(', ')}`);
  // ANGLE's other first-draw compile: his programs never; their twins' few lines; the rest listed (what a pasture still compiles at a first draw)
  const figure = /^(operator|standIn:operator)/;
  for (const x of W.relinks) if (figure.test(x.name)) assert.ok(x.name.endsWith(':motion') && x.fragment < 8000, `${x.name} compiled again at its first draw with ${x.bufs} (${x.fragment} chars)`);
  const others = W.relinks.filter((x) => !figure.test(x.name)).sort((a, b) => b.fragment - a.fragment);
  console.log(`# compiled again at their first draw into the scene's target (ANGLE, synchronous): ${others.map((x) => `${x.name} [${x.bufs}] ${x.fragment}`).join(', ')}`);
});

// ---- part 3: the other large lit programs drawn solo too, where the rules say so (motion.autoSolo) ----

test('motion.autoSolo on: the large lit programs drawn with their first output alone, their twins the rest; none compiled again at a draw', async () => {
  const was = setAutoSolo(true);
  try {
    const V = await pasture();
    for (let f = 0; f < 24; f++) V.frame();
    const { W } = V;
    assert.deepEqual(W.early, []);
    assert.deepEqual([...new Set(W.draws.filter((d) => !d.ready).map((d) => d.name))], []);
    const min = RULES.motion.autoSolo.minFragment;
    const big = W.relinks.filter((x) => x.fragment >= min);
    // (the PBR library's materials cut out by a uniform (render/pbr.js uPbrCut: a discard of their own) keep their outputs: not twinned)
    assert.deepEqual(big.filter((x) => x.name !== 'mat:fabric').map((x) => `${x.name} [${x.bufs}] ${x.fragment}`), [], 'a large program compiled again at its first draw');
    const into = W.draws.filter((d) => d.target && d.bufs.split(',').length === 3);
    for (const n of ['mat:gunmetal']) {
      assert.ok(into.some((d) => d.name === n && d.bufs === '0,-,-'), `${n} drawn with its first output alone`);
      assert.ok(into.some((d) => d.name === `${n}:motion` && d.bufs === '-,1,2'), `${n}'s twin drawn with the velocity's and the material outputs`);
    }
    console.log(`# with motion.autoSolo: compiled again at a first draw: ${W.relinks.map((x) => `${x.name} [${x.bufs}] ${x.fragment}`).join(', ')}`);
  } finally {
    setAutoSolo(was);
  }
});

test("litTwin: its source's kind, settings and patches, its userData its source's behind its own; a fragment of the outputs alone", () => {
  const U = { value: 1 };
  const m = new THREE.MeshStandardMaterial({ roughness: 0.3, metalness: 0.7, side: THREE.DoubleSide });
  m.name = 'mat:test';
  m.userData.matU = { u: U };
  m.userData.standIn = new THREE.MeshBasicMaterial();
  let seen = null;
  patchShader(m, 'mat', function (sh) {
    seen = this.userData.matU.u;
    sh.uniforms.uT = this.userData.matU.u;
    this.userData.shader = sh;
  });
  m.customProgramCacheKey = () => 'test-v1';
  const t = litTwin(m);
  assert.ok(t.isMeshStandardMaterial && t !== m);
  assert.equal(t.roughness, 0.3);
  assert.equal(t.side, THREE.DoubleSide);
  assert.deepEqual(patchesOf(t), ['mat', 'motion']);
  assert.match(t.customProgramCacheKey(), /^test-v1\|.*~motion2\|/);
  assert.ok(t.userData.noStandIn && t.userData.compileLate && t.userData.motionOf === m);
  assert.equal(t.userData.standIn, null, 'no stand-in of its source\'s');
  assert.equal(t.userData.matU, m.userData.matU, 'what its patches read: its source\'s');
  const sh = { uniforms: {}, vertexShader: 'v', fragmentShader: 'f' };
  t.onBeforeCompile(sh);
  assert.equal(seen, U);
  assert.equal(sh.fragmentShader, LIT_TWIN_FRAG);
  assert.equal(m.userData.shader, undefined, 'what its patches write: its own');
  assert.equal(depthOk(t), true);
});
const depthOk = (t) => t.depthWrite === false && t.depthFunc === THREE.LessEqualDepth && t.polygonOffset && t.polygonOffsetFactor === RULES.motion.polygonOffset[0];

test('twinableFragment: a program that discards or sets its own reactivity is not twinned; three\'s own alpha chunks are no bar', () => {
  const C = THREE.ShaderChunk;
  // (three's own blocks as three hands them over: its numbers written in, '#if 0 > 0' for no clipping planes)
  const clip = C.clipping_planes_fragment.replace(/NUM_CLIPPING_PLANES|UNION_CLIPPING_PLANES/g, '0');
  assert.equal(twinableFragment(`void main(){\n${C.alphatest_fragment}\n${C.alphahash_fragment}\n${clip}\ngl_FragColor=vec4(1.);}`), true);
  assert.equal(twinableFragment(`#define USE_ALPHATEST\nvoid main(){\n${C.alphatest_fragment}\n}`), false, 'its alpha test on');
  assert.equal(twinableFragment('void main(){if(x<.5)discard;}'), false);
  assert.equal(twinableFragment('void main(){\n#ifdef VEL_OUT\nvelReactive = VEL_R_HAIR;\n#endif\n}'), false);
  assert.equal(twinableFragment('uniform sampler2D uWMirror;void main(){}'), false, 'the water: its own mirror');
});
