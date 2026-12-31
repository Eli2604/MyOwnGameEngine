import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { glStandIn, canvasStandIn } from './helpers/glStandIn.mjs';
import { figureMesh, figurePrograms } from './helpers/figurePrograms.mjs';
import { programStats } from './helpers/programStats.mjs';
import { fadeFar } from '../src/render/shaderPatch.js';
import { WET_SKIN_GLSL } from '../src/render/bodySkin.js';
import { installVelocity, velocityWrites, materialWrites, velocityTwin } from '../src/render/velocity.js';
import { installAsyncCompile } from '../src/render/asyncCompile.js';
import { floatAttributes, needsFloat } from '../src/render/drawLayout.js';
import { patchesOf } from '../src/render/shaderPatch.js';
import RULES from '../src/files/rules/shaderCompile.json' with { type: 'json' };

// WP-OPCOMPILE4 (FEAT-337, plan round 503): the page never waits on a figure's program. The lead's pasture after
// WP-OPCOMPILE3: the page did not answer for ~40 s while operator:near came in, its completion status already true: ANGLE on
// D3D11 links a program's pixel shader for its first output alone and compiled it again, synchronously, at its first draw
// into the scene's target with the velocity's and the SSR's outputs (and its vertex shader again for an integer attribute
// read as floats, three's Uint16 skinIndex). Now (render/velocity.js velocitySolo, render/drawLayout.js): a figure's
// programs are drawn there with their first output alone, their motion and material outputs by a small twin each
// (operator/shader.js makeOperatorMotion), his integer attributes as floats before his first draw.
//
// A WebGL 2 stand-in that keeps each program compiling for some frames (KHR_parallel_shader_compile's completion status
// false till then) records every query that would wait for the driver (a program's info log, its uniforms, its
// attributes, its link status) and every draw (the program used, ready or not; the draw buffers bound).

const { makeOperatorMaterial, makeOperatorNearMaterial, makeOperatorMotion, MOTION_FRAG, FADE_FOLDS, NEAR_FOLDS, FAR_FOLDS, foldFaded } = await import('../src/operator/shader.js');

const COMPLETION = 0x91b1;
// (how many frames a program compiles for, by its name: the figure's large ones longer)
const framesFor = (name) => (name.endsWith(':motion') ? 2 : name === 'standIn:operator' ? 2 : /^operator/.test(name) ? 5 : 1);

function watchedGL() {
  const G = glStandIn({ active: true });
  const gl = G.gl;
  const o = {};
  for (const k of ['attachShader', 'linkProgram', 'getProgramParameter', 'getProgramInfoLog', 'getActiveUniform', 'getActiveAttrib', 'getUniformLocation', 'getAttribLocation', 'getUniformBlockIndex', 'getShaderInfoLog', 'getShaderParameter', 'useProgram', 'bindFramebuffer', 'drawBuffers', 'drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced']) o[k] = gl[k];
  const W = { watching: false, frame: 0, progs: [], early: [], draws: [] };
  const ofShader = new Map();
  let cur = null, fb = null;
  const bufs = new Map(); // framebuffer → its draw buffers ('0,1,-')
  const nameOf = (pr) => /#define SHADER_NAME ([^\n]*)/.exec((pr.shaders ?? []).map((s) => s.src ?? '').join('\n'))?.[1]?.trim() || '?';
  const early = (fn, pr) => {
    if (W.watching && pr && pr.watched && !pr.done) W.early.push(`${fn}(${pr.name})`);
  };
  gl.attachShader = (pr, sh) => (ofShader.set(sh, pr), o.attachShader(pr, sh));
  gl.linkProgram = (pr) => {
    o.linkProgram(pr);
    pr.name = nameOf(pr);
    pr.watched = W.watching;
    pr.done = !W.watching;
    pr.born = W.frame;
    W.progs.push(pr);
  };
  gl.getProgramParameter = (pr, p) => {
    if (p === COMPLETION) return !!pr.done;
    early('getProgramParameter', pr);
    return o.getProgramParameter(pr, p);
  };
  for (const k of ['getProgramInfoLog', 'getActiveUniform', 'getActiveAttrib', 'getUniformLocation', 'getAttribLocation', 'getUniformBlockIndex'])
    gl[k] = (pr, ...a) => (early(k, pr), o[k](pr, ...a));
  for (const k of ['getShaderInfoLog', 'getShaderParameter'])
    gl[k] = (sh, p, ...a) => (p !== gl.SHADER_TYPE && early(k, ofShader.get(sh)), o[k](sh, p, ...a));
  gl.useProgram = (pr) => ((cur = pr), o.useProgram(pr));
  gl.bindFramebuffer = (t, f) => (t !== gl.READ_FRAMEBUFFER && (fb = f), o.bindFramebuffer(t, f));
  gl.drawBuffers = (b) => (bufs.set(fb, [...b].map((x) => (x === gl.NONE ? '-' : x === gl.BACK ? '0' : String(x - gl.COLOR_ATTACHMENT0))).join(',')), o.drawBuffers(b));
  for (const k of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced'])
    gl[k] = (...a) => (W.draws.push({ name: cur?.name ?? '?', ready: !!cur?.done, bufs: bufs.get(fb) ?? '0', frame: W.frame, target: !!fb }), o[k](...a));
  // (a frame on: each program done once it has compiled its frames)
  W.tick = () => {
    W.frame++;
    for (const pr of W.progs) if (!pr.done && W.frame - pr.born >= framesFor(pr.name)) pr.done = true;
  };
  return { gl, W, sources: G.sources };
}

/** A renderer on the watched stand-in with the velocity and the background compile as render/view.js installs them. */
function view({ async = true } = {}) {
  const { gl, W, sources } = watchedGL();
  const r = new THREE.WebGLRenderer({ canvas: canvasStandIn(), context: gl });
  r.shadowMap.enabled = true;
  assert.equal(installVelocity(r), true, 'the velocity on');
  const S = new THREE.Scene();
  const ac = async ? installAsyncCompile(r, { gate: (s) => s === S }) : { stats: { on: false }, flush() {} };
  if (async) assert.ok(ac.stats.on, 'the background compile on (KHR_parallel_shader_compile)');
  const sun = new THREE.DirectionalLight();
  sun.castShadow = true;
  S.add(sun, new THREE.HemisphereLight(), new THREE.Mesh(new THREE.PlaneGeometry(4, 4), new THREE.MeshStandardMaterial()));
  const cam = new THREE.PerspectiveCamera(50, 1, 0.05, 50);
  cam.position.set(0, 1, 3);
  cam.updateMatrixWorld();
  // the scene's target as render/post.js makes it: colour, velocity, material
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
  return { r, S, W, ac, frame, sources };
}

test('a figure coming in: no query waits on a program still compiling, no program drawn before it is ready', () => {
  const V = view();
  const body = makeOperatorMaterial(), near = makeOperatorNearMaterial(body);
  const fig = figureMesh(near);
  fig.castShadow = true;
  V.S.add(fig);
  const ints = fig.geometry.attributes.skinIndex;
  assert.ok(needsFloat(ints), 'three\'s skinIndex: integers read as floats');
  const was = [...ints.array];
  for (let f = 0; f < 14; f++) V.frame();
  const { W } = V;
  assert.deepEqual(W.early, [], 'a query that waits for the driver on a program not done');
  const unready = W.draws.filter((d) => !d.ready);
  assert.deepEqual(unready, [], 'a draw with a program not done');
  const names = new Set(W.draws.map((d) => d.name));
  // (his stand-in first, then his near program and its twin)
  for (const n of ['standIn:operator', 'operator:near', 'operator:near:motion']) assert.ok(names.has(n), `${n} drawn (drew: ${[...names].join(', ')})`);
  // his integer attributes as floats before his first draw (the shadow pass's too): the same values
  const fl = fig.geometry.attributes.skinIndex;
  assert.ok(fl.array instanceof Float32Array, 'skinIndex as floats');
  assert.deepEqual([...fl.array], was);
});

test('the stand-in sees the waits: without the background compile three queries and draws his programs still compiling', () => {
  const V = view({ async: false });
  V.S.add(figureMesh(makeOperatorNearMaterial(makeOperatorMaterial())));
  for (let f = 0; f < 3; f++) V.frame();
  assert.ok(V.W.early.some((q) => q.includes('operator:near')), 'a query of the near program before it was done');
  assert.ok(V.W.draws.some((d) => !d.ready && d.name === 'operator:near'), 'a draw of it not done');
});

test("a figure's programs drawn into the scene's target with their first output alone; their twins the motion and material outputs", () => {
  const V = view();
  const body = makeOperatorMaterial(), near = makeOperatorNearMaterial(body);
  V.S.add(figureMesh(near));
  for (let f = 0; f < 14; f++) V.frame();
  const into = V.W.draws.filter((d) => d.target && d.bufs.split(',').length === 3);
  const figure = into.filter((d) => /^(operator|standIn:operator)/.test(d.name) && !d.name.endsWith(':motion'));
  const twins = into.filter((d) => d.name.endsWith(':motion'));
  assert.ok(figure.length > 0 && twins.length > 0, 'drawn into the scene\'s target');
  for (const d of figure) assert.equal(d.bufs, '0,-,-', `${d.name}: its first output alone`);
  for (const d of twins) assert.equal(d.bufs, '-,1,2', `${d.name}: the motion and material outputs alone`);
  // what else is drawn there keeps every output (the ground: its own small program)
  assert.ok(into.some((d) => d.name === '' || !/operator/.test(d.name) ? d.bufs === '0,1,2' : false), 'the rest drawn with all three');
  // each twin right after its figure's draw
  for (const t of twins) {
    const i = V.W.draws.indexOf(t), before = V.W.draws[i - 1];
    assert.equal(before?.name, t.name.replace(/:motion$/, ''), 'the twin right after its figure');
  }
});

test('the twin moves as the figure: his vertex stage (WP-OPCOMPILE5: its light part), a fragment of its outputs only, compiled late and never stood in for', () => {
  const V = view();
  const body = makeOperatorMaterial(), near = makeOperatorNearMaterial(body);
  V.S.add(figureMesh(near));
  for (let f = 0; f < 14; f++) V.frame();
  const vtx = (name) => V.W.progs.find((p) => p.name === name)?.shaders?.find((s) => /\bgl_Position\b/.test(s.src))?.src;
  const frg = (name) => V.W.progs.find((p) => p.name === name)?.shaders?.find((s) => !/\bgl_Position\s*=/.test(s.src))?.src;
  const strip = (s) => s.replace(/#define SHADER_NAME [^\n]*\n/, '');
  for (const n of ['operator:near', 'standIn:operator']) {
    assert.ok(vtx(n) && vtx(`${n}:motion`), `${n} and its twin compiled`);
    // (WP-OPCOMPILE5: what moves his surface kept, the rest left out, test/opCompile5.test.js; motion.lightVertex false: his own text)
    if (RULES.motion.lightVertex === false) assert.equal(strip(vtx(`${n}:motion`)), strip(vtx(n)), `${n}: the twin's vertex text its own`);
    else assert.ok(strip(vtx(`${n}:motion`)).length < strip(vtx(n)).length && /\bgl_Position\s*=/.test(vtx(`${n}:motion`)), `${n}: the twin's vertex stage the light one`);
    assert.ok(frg(`${n}:motion`).length < frg(n).length / 4, `${n}: the twin's fragment small (${frg(`${n}:motion`).length} of ${frg(n).length})`);
    assert.match(frg(`${n}:motion`), /velMain_/, 'the velocity hook round its main');
  }
  const twin = velocityTwin(near);
  assert.equal(twin, velocityTwin(near), 'made once');
  assert.equal(twin.depthWrite, false);
  assert.equal(twin.depthFunc, THREE.LessEqualDepth);
  assert.deepEqual([twin.polygonOffsetFactor, twin.polygonOffsetUnits], RULES.motion.polygonOffset);
  assert.ok(twin.userData.noStandIn && twin.userData.compileLate, 'nothing drawn for it while it compiles; the loading screen not held');
  assert.ok(!twin.userData.velSolo, 'not solo itself');
  assert.deepEqual(patchesOf(twin), [...patchesOf(near), 'motion']);
  assert.match(twin.customProgramCacheKey(), /~motion2\|/);
  assert.equal(twin.defines.OP_NEAR, '');
});

test("the twin's material output by the part's id, as the rules give it", () => {
  const M = RULES.motion;
  // (every id the rules list is written; the GLSL's if chain read back as JavaScript)
  const js = MOTION_FRAG.match(/int id=int\(vId\+\.5\);([\s\S]*?)velRough/)[1]
    .replace('vec2 rm=', 'let rm=')
    .replace(/vec2\(([^,]+),([^)]+)\)/g, '[$1,$2]');
  for (const [id, want] of Object.entries(M.byId)) {
    // eslint-disable-next-line no-new-func
    const rm = Function('id', `${js}; return rm;`)(+id);
    assert.deepEqual(rm.map((v) => +v.toFixed(3)), want, `id ${id}`);
  }
  // eslint-disable-next-line no-new-func
  assert.deepEqual(Function('id', `${js}; return rm;`)(99), M.default, 'an id not listed');
  assert.match(MOTION_FRAG, /^flat varying float vId;/, 'the id every figure vertex stage writes');
  assert.ok(makeOperatorMotion(makeOperatorMaterial()).isMeshPhysicalMaterial, 'his own kind of material');
});

test('floatAttributes: integers read as floats given as floats, once; the rest left as they are', () => {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 1, 1, 1], 3));
  g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute([1, 2, 3, 4, 65535, 0, 7, 9], 4));
  g.setAttribute('color', new THREE.Uint8BufferAttribute([255, 0, 0, 255, 0, 255, 0, 255], 4, true));
  const idx = new THREE.Uint16BufferAttribute([1, 2], 1);
  idx.gpuType = THREE.IntType;
  g.setAttribute('aInt', idx);
  const pos = g.attributes.position, col = g.attributes.color;
  assert.equal(floatAttributes(g), 1);
  assert.ok(g.attributes.skinIndex.array instanceof Float32Array);
  assert.deepEqual([...g.attributes.skinIndex.array], [1, 2, 3, 4, 65535, 0, 7, 9]);
  assert.equal(g.attributes.skinIndex.itemSize, 4);
  assert.equal(g.attributes.position, pos, 'floats as they were');
  assert.equal(g.attributes.color, col, 'normalized: read as floats by D3D itself');
  assert.equal(g.attributes.aInt, idx, 'read as integers: as it was');
  assert.equal(floatAttributes(g), 0, 'once');
});

// ---- part 2: the near program's surface smaller (operator/shader.js FADE_FOLDS, vn4, fbm4) ----

test('the folds: each rests on octaves its rung fades; the same-pixel ones change nothing there, the means only where the rules say', () => {
  const N = RULES.near, F = RULES.far;
  const byName = Object.fromEntries(FADE_FOLDS.map((f) => [f.name, f]));
  for (const n of NEAR_FOLDS) assert.ok(byName[n].freqs.every((q) => q >= N.fadeFreq), `${n}: its octaves at or over the near fade`);
  for (const n of FAR_FOLDS) assert.ok(byName[n].freqs.every((q) => q >= F.fadeFreq), `${n}: its octaves at or over the far fade`);
  // (a fold whose octaves the rung does not fade is not made; the means only with rawMeans)
  assert.deepEqual(foldFaded('a;if(skin&&W.x+W.w>0.)wetSkin(p,W.x,W.w);b;', ['wetSkin'], 300).applied, []);
  assert.equal(foldFaded('a;if(skin&&W.x+W.w>0.)wetSkin(p,W.x,W.w);b;', ['wetSkin'], 200).text, 'a;b;');
  assert.equal(foldFaded('x=vn(p*260.);', ['rawRime'], 200, false).text, 'x=vn(p*260.);');
  assert.equal(foldFaded('x=vn(p*260.);', ['rawRime'], 200, true).text, 'x=.5;');
  // the wet skin at the near rung changes nothing: its rivulets weighted by its faded octave (0), its beads by a = 0
  const wet = fadeFar(WET_SKIN_GLSL, N.fadeFreq).text;
  assert.match(wet, /float r=[^;]*\*0\.\*[^;]*;/, 'the rivulets times 0');
  assert.match(wet, /float a=0\.;/, 'the beads: a 0');
  // the iris's fibres at the near rung: mix(.5, v, 0.) in float32 is .5 whatever v; .5 × .6 + .5 × .4 is .5
  const f = Math.fround, mix = (a, b, t) => f(f(a * f(1 - t)) + f(b * t));
  for (const v of [0, 0.123, 0.5, 0.999]) assert.equal(f(f(mix(0.5, v, 0) * f(0.6)) + f(mix(0.5, v, 0) * f(0.4))), 0.5);
});

test('the near program under the pasture lights: the folds made, its noises batched, fewer value-noise copies', () => {
  const P = figurePrograms({ lights: 'pasture' });
  const nf = programStats(P.near.fragment), ff = programStats(P.far.fragment);
  const uses = (S, n) => S.perFunction.get(n)?.uses ?? 0;
  console.log(`# value noise copies (vn): close ${uses(programStats(P.close.fragment), 'vn')}, near ${uses(nf, 'vn')}, far ${uses(ff, 'vn')} (WP-OPCOMPILE3: 90, 63, 28)`);
  assert.ok(uses(nf, 'vn') <= RULES.pasture.near.maxNoise, `near: ${uses(nf, 'vn')} copies of vn > ${RULES.pasture.near.maxNoise}`);
  assert.equal(uses(nf, 'wetSkin'), 0, 'the wet skin not reached at the near rung');
  assert.ok(uses(nf, 'vn4') > 0 && uses(nf, 'fbm4') > 0, 'the batches reached');
  assert.match(P.near.fragment, /const float fib=\.5,crypt=0\.;/, 'the iris as the far head has it');
  for (const t of ['vn(p*2400.)', 'vn(p*260.)', 'vn(p*900.)', 'vn(q*2600.)', 'vn(p*90.+3.)', 'vn(p*120.+3.)']) assert.ok(!P.near.fragment.includes(t), `near: ${t} folded`);
  for (const t of ['vn(p*260.)', 'vn(p*900.)', 'vn(q*2600.)', 'vn(p*120.+3.)']) assert.ok(!P.far.fragment.includes(t), `far: ${t} folded`);
  // the close program keeps them all (its own detail): only the batches changed there
  for (const t of ['vn(p*2400.)', 'vn(p*260.)', 'vn(p*900.)', 'vn(q*2600.)', 'vn(p*120.+3.)']) assert.ok(P.close.fragment.includes(t), `close: ${t} kept`);
});
