// Veins, tendons and age on the WebGPU path (WP-GPUMARKS2, FEAT-379, FEAT-332; docs/engine/rendering/renderer-core.md "The WebGPU
// path"): what operator/skinShader.js skinDetail and operator/neckShade.js lay on the bare skin that the TSL port still lacked: a
// hand not sculpted's veins (handVeins), the tendons, the age's blotches, the body's scars, wounds and bruises (the slots uScA,
// uScB: a wound uScB.w > 0, sim/hitMarks.js woundSlots) and the neck's creases. The stage's sailor (as human.html dresses him)
// compiled to WGSL in node: his body's and hands' materials read the GLSL's uniforms, the limits hold; one slot's mark evaluated
// against the GLSL's own lines (a wound changes the skin as on WebGL); the GLSL's literals held to its text.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import * as W from 'three/webgpu';
import { float, vec3 } from 'three/tsl';
import { installNodeMaterials, portOf } from '../src/render/tslMaterials.js';
import { pbrContext } from '../src/render/pbr.js';
import { GPU_RULES, uniformBuffersPerStage } from '../src/render/gpuPath.js';
import { parseIctHead, setIctHead } from '../src/operator/ictHead.js';
import { MARKS_GLSL, scarMark } from '../src/render/tslBody.js';
import { SKIN_FRAG_FN, SKIN_FRAG_DECL } from '../src/operator/skinShader.js';
import { NECK_CREASE_GLSL, NECK_CREASE_VERT } from '../src/operator/neckShade.js';
import { NECK_TURN } from '../src/sim/neckTurn.js';
import { woundSlots } from '../src/sim/hitMarks.js';

const src = (p) => readFileSync(new URL(`../src/${p}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const BODY = src('render/tslBody.js');

// The offline compiler (as test/wgpu3c.test.js): three/webgpu's WGSL node builder on a renderer never initialised.
const R = new W.WebGPURenderer({ canvas: { getContext: () => null, style: {}, addEventListener() {}, width: 1, height: 1 } });
R._bindings = undefined;
R.hasFeature = () => false;
R.backend.device = { limits: { maxUniformBufferBindingSize: 65536 } };
installNodeMaterials(R, { ctx: pbrContext(16), fill() {}, wantAll() {} });
const SCENE = new THREE.Scene();
const CAM = new THREE.PerspectiveCamera();
const LIGHT = new THREE.DirectionalLight();
const HEMI = new THREE.HemisphereLight();
SCENE.add(LIGHT, HEMI);

function build(o, m) {
  const n = R.library.fromMaterial(m);
  const b = new W.WGSLNodeBuilder(o, R);
  Object.assign(b, { scene: SCENE, camera: CAM, material: n, environmentNode: null, fogNode: null });
  b.lightsNode = R.lighting.getNode(SCENE, CAM);
  b.lightsNode.setLights([LIGHT, HEMI]);
  const warned = [];
  const ow = console.warn, oe = console.error;
  console.warn = (...a) => warned.push(a.join(' '));
  console.error = (...a) => warned.push(a.join(' '));
  try {
    b.build();
  } finally {
    console.warn = ow;
    console.error = oe;
  }
  const fr = new W.NodeFrame();
  Object.assign(fr, { material: n, object: o, camera: CAM, scene: SCENE, renderer: R });
  const update = () => {
    fr.frameId = (fr.frameId ?? 0) + 1;
    fr.renderId = (fr.renderId ?? 0) + 1;
    for (const u of [...b.updateBeforeNodes, ...b.updateNodes]) {
      fr.updateMap = new WeakMap();
      fr.updateNode(u);
    }
  };
  update();
  return { n, b, fs: b.fragmentShader, warned, update };
}

let FIG = null;
async function sailor() {
  if (FIG) return FIG;
  const DIR = new URL('../public/library/objects/anatomy/heads/ict-face/', import.meta.url);
  const META = JSON.parse(readFileSync(new URL('head.json', DIR), 'utf8'));
  const BIN = readFileSync(new URL('head.bin', DIR));
  setIctHead(parseIctHead(META, BIN.buffer.slice(BIN.byteOffset, BIN.byteOffset + BIN.byteLength)));
  const { loadSailorAssets, OperatorFigure } = await import('../src/operator/rig.js');
  const { stripKit } = await import('../src/render/bareFigure.js');
  const doc = globalThis.document;
  const ctx = new Proxy({}, { get: () => () => ({ addColorStop() {} }) });
  globalThis.document ??= { createElement: () => ({ getContext: () => ctx }) };
  try {
    const S = await loadSailorAssets({ lod: 'low', sync: true });
    const f = new OperatorFigure(S, { zones: false, loadout: 'unarmed' });
    stripKit(f, S);
    f.setOutfit?.({ id: 'period', cloth: [0.62, 0.58, 0.5], waistcoat: [0.3, 0.22, 0.16], breeches: [0.32, 0.27, 0.2] });
    f.setLooks({ skin: 'tan', hair: 'short', hairColour: '#3b2a1a', seed: 7 });
    await f.setHeadModel('ict');
    for (let i = 0; i < 3; i++) f.update(1 / 60);
    FIG = f;
    return f;
  } finally {
    globalThis.document = doc;
  }
}
const shown = (o) => {
  for (let p = o; p; p = p.parent) if (!p.visible) return false;
  return true;
};
async function figureMeshes() {
  const f = await sailor();
  const out = [];
  f.group.traverse((o) => {
    if (!o.isMesh || !o.material || !shown(o)) return;
    for (const m of [].concat(o.material)) if (portOf(m).via === 'tsl:figure') out.push([o, m]);
  });
  return { f, out };
}
const label = (o) => `${o.name || o.geometry.name || o.type} (${o.skeleton?.bones.length ?? 0} bones)`;
/** The vec4 uniforms of a built draw whose value is v (each component within 1e-6). */
const uniformsWith = (o, v) =>
  [...o.b.updateNodes, ...o.b.updateBeforeNodes].filter((u) => u.value?.isVector4 && u.value.toArray().every((x, i) => Math.abs(x - v[i]) < 1e-6));

test('the sailor\'s body and hands on WebGPU: a hand not sculpted\'s veins, the tendons, age, scars and the neck\'s crease compiled, within the limits', async () => {
  const { f, out } = await figureMeshes();
  SCENE.add(f.group);
  SCENE.updateMatrixWorld(true);
  try {
    const bodies = out.filter(([, m]) => !m.userData.head);
    assert.ok(bodies.length >= 2, `his body's and hands' meshes: ${bodies.map(([o]) => label(o))}`);
    assert.ok(bodies.some(([o]) => o.skeleton?.bones.length > 22), 'the hands on the digit bones among them');
    for (const [o, m] of out) {
      const at = label(o);
      const { b, fs, warned } = build(o, m);
      assert.deepEqual(warned.filter((w) => /TSL|Invalid|reserved|error/i.test(w)), [], `${at}: no TSL warnings`);
      const ub = uniformBuffersPerStage(b);
      for (const st of ['vertex', 'fragment']) assert.ok(ub[st] <= GPU_RULES.limits.uniformBuffersPerStage, `${at}: ${ub[st]} uniform buffers in its ${st} stage`);
      // (the neck's crease on every skin: its lines' frequency, from neckTurn.json, in the program)
      const F = NECK_TURN.shade.crease.fold;
      assert.ok(fs.includes(String(F.freq * 2 * Math.PI).slice(0, 8)), `${at}: the neck's crease`);
      if (m.userData.head) continue;
      for (const mark of ['tsl_handVeins0', 'tsl_handVeins1', 'tsl_skinVeins', 'tsl_mkSc', 'tsl_mkTe', 'tsl_mkNz', 'tsl_mkD3']) assert.match(fs, new RegExp(mark), `${at}: ${mark}`);
      // (the derivative of the band-limited noise at the fragment's top, not inside the marks' branches)
      assert.match(fs, /tsl_mkFw = length\( fwidth\(/, `${at}: gFw once`);
    }
  } finally {
    SCENE.remove(f.group);
  }
});

test('the marks\' inputs: uSkL, uSkM, uHd and the four scar slots read from the WebGL material\'s values each draw (no uniform buffer of their own)', async () => {
  const { makeOperatorMaterial } = await import('../src/operator/shader.js');
  const body = makeOperatorMaterial();
  const U = body.userData.U;
  // (the GLSL's own uniforms: the same names as SKIN_FRAG_DECL)
  for (const k of ['uSkL', 'uSkM', 'uSkR', 'uHd', 'uScA', 'uScB', 'uFE']) {
    assert.ok(U[k], `${k} on the material`);
    assert.ok(k === 'uFE' || new RegExp(`uniform vec4 ${k}\\b`).test(SKIN_FRAG_DECL), `${k} in the GLSL`);
  }
  // a wound (sim/hitMarks.js woundSlots: a fresh cut) and a bruise, in the slots after none of his own (operator/rig.js showBruises)
  const W2 = woundSlots([{ type: 'cut', p: [0.2, 1.3, 0.08], tan: [0, 1, 0], len: 0.05, w: 0.004, t: 0 }, { type: 'bruise', p: [-0.1, 1.2, 0.1], w: 0.03, t: 0 }], 0.1, 4);
  assert.equal(W2.length, 2);
  W2.forEach(([a, b], i) => (U.uScA.value.set(a, i * 4), U.uScB.value.set(b, i * 4)));
  U.uSkM.value = [2, 0, 3, 0];
  U.uSkL.value = [0.2, 0.71, 0.53, 0];
  U.uHd.value = [0.1, 0.2, 0.3, 0];
  const geo = new THREE.BoxGeometry();
  const n = geo.attributes.position.count;
  for (const [name, k] of [['aId', 1], ['aG', 2], ['aAO', 1]]) geo.setAttribute(name, new THREE.BufferAttribute(new Float32Array(n * k), k));
  const mesh = new THREE.Mesh(geo, body);
  SCENE.add(mesh);
  try {
    const o = build(mesh, body);
    assert.deepEqual(o.warned.filter((w) => /TSL|Invalid|error/i.test(w)), []);
    for (const [i, [a, b]] of W2.entries()) {
      assert.ok(uniformsWith(o, a).length >= 1, `slot ${i}'s a from uScA`);
      assert.ok(uniformsWith(o, b).length >= 1, `slot ${i}'s b from uScB`);
    }
    // (newest first: the bruise, then the wound)
    assert.ok(W2[1][1][3] > 0 && W2[0][0][3] < 0, 'a wound (b.w > 0) and a bruise (a.w < 0)');
    assert.ok(uniformsWith(o, [0.2, 0.71, 0.53, 0]).length >= 1, 'uSkL');
    assert.ok(uniformsWith(o, [0.1, 0.2, 0.3, 0]).length >= 1, 'uHd');
    // the wound healing on the WebGL side followed at the next draw
    U.uScB.value[7] = 0.25;
    o.update();
    assert.ok(uniformsWith(o, [...W2[1][1].slice(0, 3), 0.25]).length >= 1, 'the freshness followed');
    // (the slots in the object group's one buffer: no uniform array of their own)
    const ub = uniformBuffersPerStage(o.b);
    assert.ok(ub.fragment <= GPU_RULES.limits.uniformBuffersPerStage, `${ub.fragment} uniform buffers`);
  } finally {
    SCENE.remove(mesh);
  }
});

/* --------------------------------------------- one slot's mark: the TSL node against the GLSL's own lines --------------------------------------------- */

const V = (a, n = 3) => (Array.isArray(a) ? a : Array(n).fill(a));
const lift = (f) => (...xs) => (xs.some(Array.isArray) ? [0, 1, 2].map((i) => f(...xs.map((x) => V(x)[i]))) : f(...xs));
const sstep = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const FN = {
  mix: lift((a, b, t) => a * (1 - t) + b * t),
  clamp: lift((x, a, b) => Math.min(b, Math.max(a, x))),
  smoothstep: lift(sstep),
  max: lift(Math.max),
  min: lift(Math.min),
  vec3: (...a) => (a.length === 1 ? V(a[0]) : a.flatMap((x) => V(x, 1))),
};
const OP = { '+': lift((a, b) => a + b), '-': lift((a, b) => a - b), '*': lift((a, b) => a * b), '/': lift((a, b) => a / b), '<': (a, b) => (a < b ? 1 : 0) };
function evalNode(n) {
  if (n.isConstNode) return n.value?.isVector3 ? [n.value.x, n.value.y, n.value.z] : n.value;
  if (n.isOperatorNode) {
    assert.ok(OP[n.op], `operator ${n.op}`);
    return OP[n.op](evalNode(n.aNode), evalNode(n.bNode));
  }
  if (n.isMathNode) {
    const args = [n.aNode, n.bNode, n.cNode].filter(Boolean).map(evalNode);
    if (n.method === 'negate') return OP['*'](args[0], -1);
    assert.ok(FN[n.method], `maths ${n.method}`);
    return FN[n.method](...args);
  }
  if (n.condNode) return evalNode(n.condNode) ? evalNode(n.ifNode) : evalNode(n.elseNode);
  if (n.isJoinNode) return FN.vec3(...n.nodes.map(evalNode));
  if (n.isConvertNode) return n.convertTo === 'vec3' ? V(evalNode(n.node)) : evalNode(n.node);
  if (n.isVarNode || n.isContextNode) return evalNode(n.node);
  throw new Error(`a node the evaluator does not know: ${n.constructor.name}`);
}
/** GLSL statements (float, vec3 declarations and assignments; + - * /, calls, unary minus, swizzles) run over env. */
function runGlsl(text, env) {
  const toks = text.match(/\d*\.\d+(?:e-?\d+)?|\d+\.?(?:e-?\d+)?|[A-Za-z_]\w*|[-+*/(),;=.]/g);
  let i = 0;
  const peek = () => toks[i], eat = (t) => (assert.equal(toks[i], t, `GLSL: ${t} at ${toks.slice(i, i + 6).join(' ')}`), i++);
  const primary = () => {
    const t = toks[i++];
    if (t === '(') {
      const v = expr();
      eat(')');
      return v;
    }
    if (t === '-') return OP['-'](0, unary());
    if (/^[\d.]/.test(t)) return parseFloat(t);
    if (peek() === '(') {
      i++;
      const args = [];
      while (peek() !== ')') {
        args.push(expr());
        if (peek() === ',') i++;
      }
      eat(')');
      assert.ok(FN[t], `GLSL call ${t}`);
      return FN[t](...args);
    }
    assert.ok(t in env, `GLSL name ${t}`);
    return env[t];
  };
  const unary = () => {
    let v = primary();
    while (peek() === '.') {
      i++;
      v = v['xyzw'.indexOf(toks[i++])];
    }
    return v;
  };
  const term = () => {
    let v = unary();
    while (peek() === '*' || peek() === '/') v = OP[toks[i++]](v, unary());
    return v;
  };
  const expr = () => {
    let v = term();
    while (peek() === '+' || peek() === '-') v = OP[toks[i++]](v, term());
    return v;
  };
  while (i < toks.length) {
    if (peek() === 'float' || peek() === 'vec3') {
      i++;
      for (;;) {
        const name = toks[i++];
        eat('=');
        env[name] = expr();
        if (peek() === ',') i++;
        else break;
      }
    } else {
      const name = toks[i++];
      eat('=');
      env[name] = expr();
    }
    eat(';');
  }
  return env;
}
const cut = (from, to) => {
  const a = SKIN_FRAG_FN.indexOf(from);
  assert.ok(a >= 0, `SKIN_FRAG_FN has ${from}`);
  const b = SKIN_FRAG_FN.indexOf(to, a);
  assert.ok(b > a, `SKIN_FRAG_FN has ${to} after ${from}`);
  // (the slot's vec4s as A, B; the bruise's noise as nz; sh+=x as sh=sh+(x))
  return SKIN_FRAG_FN.slice(a, b + to.length).replace(/uScA\[i\]/g, 'A').replace(/uScB\[i\]/g, 'B').replace('vQ(p*240.,240.)', 'nz').replace(/sh\+=([^;]*);/g, 'sh=sh+($1);');
};
const BRUISE_GLSL = cut('float R=-uScA[i].w;', 'sh+=.0004*bz*(1.-ag)*rl;');
const SCAR_GLSL = cut('float w=max(uScA[i].w,.001)', 'sr=mix(sr,.32-.17*l,s);');
const SKINS = [[0.6, 0.31, 0.2], [0.36, 0.2, 0.12], [0.08, 0.04, 0.025]];

test('one slot\'s mark: render/tslBody.js scarMark as the GLSL\'s loop body: a scar, a wound fresh .. closing, a bruise fresh .. yellowed', () => {
  const cases = [];
  for (const w of [0.002, 0.005]) for (const l of [-0.1, -0.02, 0, 0.02, 0.4, 1]) cases.push({ Aw: w, Bw: l, what: l > 0 ? `a wound, freshness ${l}` : l < 0 ? `an old body scar (FEAT-462), ${l}` : 'a scar' });
  for (const r of [0.02, 0.04]) for (const ag of [0, 0.3, 0.6, 1]) cases.push({ Aw: -r, Bw: ag, what: `a bruise, age ${ag}` });
  for (const sc of SKINS)
    for (const c of cases)
      for (const k of [0, 0.3, 0.7, 1.1]) {
        const d = Math.abs(c.Aw) * k;
        for (const rl of [0, 1]) {
          const nz = 0.37;
          const S = scarMark(vec3(...sc), float(0.5), float(c.Aw), float(c.Bw), float(d), float(rl), float(nz));
          const env = runGlsl(c.Aw < 0 ? BRUISE_GLSL : SCAR_GLSL, { sc: [...sc], sr: 0.5, sh: 0, d, rl, nz, A: [0, 0, 0, c.Aw], B: [0, 0, 0, c.Bw] });
          const col = evalNode(S.color), at = `${c.what}, d ${d}, skin ${sc}, rl ${rl}`;
          for (let j = 0; j < 3; j++) assert.ok(Math.abs(col[j] - env.sc[j]) < 1e-6, `${at}: colour ${col} GLSL ${env.sc}`);
          assert.ok(Math.abs(evalNode(S.rough) - env.sr) < 1e-6, `${at}: roughness`);
          assert.ok(Math.abs(evalNode(S.h) - env.sh) < 1e-9, `${at}: height`);
        }
      }
  // a fresh wound on its line: dark wet red, glossy and sunken; the same slot closed: the scar's pale line, raised
  const sc = SKINS[0];
  const fresh = scarMark(vec3(...sc), float(0.5), float(0.004), float(1), float(0), float(1), float(0.5));
  const closed = scarMark(vec3(...sc), float(0.5), float(0.004), float(0), float(0), float(1), float(0.5));
  const fc = evalNode(fresh.color), cc = evalNode(closed.color);
  assert.ok(fc[0] < sc[0] * 0.7 && fc[1] < 0.05 && fc[0] > fc[1] * 5, `the fresh wound dark red: ${fc}`);
  assert.ok(evalNode(fresh.h) < 0 && evalNode(closed.h) > 0, 'sunken fresh, raised closed');
  assert.ok(evalNode(fresh.rough) < evalNode(closed.rough), 'wetter, glossier fresh');
  assert.ok(cc[0] > sc[0] && cc[1] < sc[1], `the closed scar pale pinkish: ${cc}`);
  // (FEAT-462 WP-BODYSCARS: an old body scar, its freshness below 0: sunken, paler than the closed line, as rough as the face's old)
  const old = scarMark(vec3(...sc), float(0.5), float(0.004), float(-0.1), float(0), float(1), float(0.5));
  const oc = evalNode(old.color);
  assert.ok(evalNode(old.h) < 0, 'sunken old');
  assert.ok(oc[0] > cc[0] && oc[1] > cc[1], `paler than the closed line: ${oc}`);
  assert.ok(Math.abs(evalNode(old.rough) - 0.337) < 1e-6, 'its roughness');
  // off the line (past its width) the skin as it was
  const off = scarMark(vec3(...sc), float(0.5), float(0.004), float(1), float(0.0045), float(1), float(0.5));
  evalNode(off.color).forEach((x, j) => assert.ok(Math.abs(x - sc[j]) < 1e-9, 'past its width: the skin'));
});

/* ------------------------------------------------------------- the GLSL's literals ------------------------------------------------------------- */

const literals = (s) =>
  new Set([...s.replace(/\/\/[^\n]*/g, '').replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/(?<![\w.])(\d+\.?\d*(?:e-?\d+)?|\.\d+(?:e-?\d+)?)/g)].map((x) => Math.abs(parseFloat(x[1]))));
const block = (name) => {
  const a = `/* glsl:${name} */`, b = `/* /glsl:${name} */`;
  const i = BODY.indexOf(a), j = BODY.indexOf(b);
  assert.ok(i >= 0 && j > i, `the port's block ${name}`);
  return BODY.slice(i + a.length, j);
};
const between = (s, a, b, what) => {
  const i = s.indexOf(a);
  assert.ok(i >= 0, `${what}: its start in the GLSL`);
  const j = s.indexOf(b, i + a.length);
  assert.ok(j > i, `${what}: its end in the GLSL`);
  return s.slice(i, j + b.length);
};

test('the marks\' literals: MARKS_GLSL\'s lines in the GLSL as written; every number of the port\'s blocks in the GLSL it ports', () => {
  for (const s of MARKS_GLSL) assert.ok(SKIN_FRAG_FN.includes(s) || NECK_CREASE_GLSL.includes(s) || NECK_CREASE_VERT.includes(s), s);
  const GLSL = {
    handVeins: between(SKIN_FRAG_FN, 'float handVeins(vec3 p,', 'return r*smoothstep(.004,.009,back);}', 'handVeins') + ' HL=vec2(L.toFixed(4))',
    marks: between(SKIN_FRAG_FN, ' // tendons: the backs of the hands', 'sr=mix(sr,.32-.17*l,s);}', 'marks') + ' 0.0004 (TEND_SH)',
    // (WP-GPUNECKHAIR: its smooth share in the vertex stage, NECK_CREASE_VERT)
    crease: NECK_CREASE_VERT + NECK_CREASE_GLSL + ' f(F.freq * 2 * Math.PI) NECK_PACK',
  };
  // (the port's own small numbers: a JS loop's bounds and indices, 0.5 and 1)
  const OWN = new Set([0, 1, 2, 3, 4, 0.5]);
  for (const [name, g] of Object.entries(GLSL)) {
    const G = literals(g), P = literals(block(name));
    const extra = [...P].filter((x) => !G.has(x) && !OWN.has(x));
    assert.deepEqual(extra, [], `${name}: the port's numbers not in the GLSL`);
  }
  // (the tendons' height the GLSL's TEND_SH, the crease's numbers from the same rules)
  assert.ok(BODY.includes('const TEND_H = 0.0004 * RELIEF_BUMP;'));
  assert.ok(src('operator/skinShader.js').includes('TEND_SH = (0.0004 * RELIEF_BUMP)'));
  assert.ok(BODY.includes("from '../sim/neckTurn.js'") && src('operator/neckShade.js').includes("from '../sim/neckTurn.js'"));
});

test('the rules: veins of a hand not sculpted, tendons, age, the body\'s scars and bruises and the neck\'s crease listed as ported, no longer as left', () => {
  const ported = JSON.stringify(GPU_RULES.ported), left = JSON.stringify(GPU_RULES.notPorted);
  for (const s of ['skinMarksNode', 'neckCreaseNode', 'a hand not sculpted']) assert.ok(ported.includes(s), `ported: ${s}`);
  for (const s of ['the tendons and the age\'s blotches', 'the veins of a hand not sculpted', 'the body\'s scars and bruises', 'the neck\'s crease']) assert.ok(!left.includes(s), `no longer left: ${s}`);
  // (the port wired where the body's skin is drawn, the head's crease in its face)
  const mats = src('render/tslMaterials.js'), face = src('render/tslFace.js');
  // (WP-GPUNECKHAIR: by the vertex stage's share, vNk: the figure's packed varyings; the head's the same, else its own)
  assert.ok(mats.includes('skinMarksNode({ color: col, rough: sr }') && mats.includes('neckCreaseNode(NK.FE, vNk)'));
  assert.ok(face.includes('neckCreaseNode(FE, b.nk ?? neckCreaseAmps(FE, p))'));
});
