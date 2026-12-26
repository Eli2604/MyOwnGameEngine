// The WebGPU path's look against the WebGL one (WP-GPULOOK, FEAT-368; docs/engine/rendering/renderer-core.md "The WebGPU
// path"): the face's scars' and moles' colour as render/tslFace.js builds its nodes evaluated in node, and the same lines of
// operator/faceMakeup.js MK_FN's GLSL evaluated by a small interpreter of their text, for the same inputs (an old scar, a
// healing one, a fresh one, a mole): they agree; the bare skin's roughness on this path garment.js skinSurf's, not the
// material's matte 0.8 (the old scar's smooth line a white streak on it); the groom's shells and older lock cards, hidden here
// while they had no port (three's plain conversion drew them white), ported by WP-GPUSHELLS (test/webgpuShells.test.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { float, vec3 } from 'three/tsl';
import { scarColour, moleColour, FACE_GLSL_NUMBERS } from '../src/render/tslFace.js';
import { portOf, nodeMaterialFor } from '../src/render/tslMaterials.js';
import { GPU_RULES } from '../src/render/gpuPath.js';
import { patchShader } from '../src/render/shaderPatch.js';
import { MK_FN } from '../src/operator/faceMakeup.js';
import { GARMENT_FRAG_FN } from '../src/operator/garment.js';

/* ------------------------------------------------------- the two evaluators ------------------------------------------------------- */

// (values: a number or an array of three)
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
  step: lift((e, x) => (x < e ? 0 : 1)),
  min: lift(Math.min),
  max: lift(Math.max),
  pow: lift(Math.pow),
  abs: lift(Math.abs),
  vec3: (...a) => (a.length === 1 ? V(a[0]) : a.flatMap((x) => V(x, 1))),
};
const OP = { '+': lift((a, b) => a + b), '-': lift((a, b) => a - b), '*': lift((a, b) => a * b), '/': lift((a, b) => a / b), '<': (a, b) => (a < b ? 1 : 0), '>': (a, b) => (a > b ? 1 : 0) };

/** A TSL node (consts, operators, maths, selects, conversions) evaluated to a number or [r, g, b]. */
function evalNode(n) {
  if (n.isConstNode) return n.value?.isVector3 ? [n.value.x, n.value.y, n.value.z] : n.value?.isColor ? [n.value.r, n.value.g, n.value.b] : n.value;
  if (n.isOperatorNode) {
    const a = evalNode(n.aNode), b = evalNode(n.bNode);
    if (n.op === '<=') return a <= b ? 1 : 0;
    if (n.op === '>=') return a >= b ? 1 : 0;
    assert.ok(OP[n.op], `operator ${n.op}`);
    return OP[n.op](a, b);
  }
  if (n.isMathNode) {
    const args = [n.aNode, n.bNode, n.cNode].filter(Boolean).map(evalNode);
    if (n.method === 'negate') return FN.mix(0, args[0], -1);
    if (n.method === 'oneMinus') return OP['-'](1, args[0]);
    assert.ok(FN[n.method], `maths ${n.method}`);
    return FN[n.method](...args);
  }
  if (n.condNode) return evalNode(n.condNode) ? evalNode(n.ifNode) : evalNode(n.elseNode);
  if (n.isJoinNode) return FN.vec3(...n.nodes.map(evalNode));
  if (n.isConvertNode) return n.convertTo === 'vec3' ? V(evalNode(n.node)) : evalNode(n.node);
  if (n.isVarNode || n.isContextNode) return evalNode(n.node);
  throw new Error(`a node the evaluator does not know: ${n.constructor.name}`);
}

/** A few GLSL statements (declarations and assignments of float and vec3: + - * /, calls, ?:, <, swizzles) run over env. */
function runGlsl(src, env) {
  const toks = src.match(/\d*\.\d+(?:e-?\d+)?|\d+\.?(?:e-?\d+)?|[A-Za-z_]\w*|[-+*/(),;=?:<>.]/g);
  let i = 0;
  const peek = () => toks[i], eat = (t) => (assert.equal(toks[i], t, `GLSL: ${t} expected at ${toks.slice(i, i + 6).join(' ')}`), i++);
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
  const sum = () => {
    let v = term();
    while (peek() === '+' || peek() === '-') v = OP[toks[i++]](v, term());
    return v;
  };
  const cmp = () => {
    let v = sum();
    while (peek() === '<' || peek() === '>') v = OP[toks[i++]](v, sum());
    return v;
  };
  const expr = () => {
    const c = cmp();
    if (peek() !== '?') return c;
    i++;
    const a = expr();
    eat(':');
    const b = expr();
    return c ? a : b;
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

/** MK_FN's text from the first `from` on, up to (and with) the first `to` after it. */
function cut(from, to) {
  const a = MK_FN.indexOf(from);
  assert.ok(a >= 0, `MK_FN has ${from}`);
  const b = MK_FN.indexOf(to, a);
  assert.ok(b > a, `MK_FN has ${to} after ${from}`);
  return MK_FN.slice(a, b + to.length);
}
// the scar's colour: its age, core and halo, its colour fresh .. healing .. old, the halo's red and the cover
const SCAR_GLSL = cut('float ag=clamp(C.w', 'sc=mix(sc,col,core*.92);');
// the mole's: the spot's edge, the multiply toward its colour by how dark
const MOLE_GLSL = cut('float m=1.-smoothstep(', 'm*min(C.w-1.,1.));');

const close = (a, b, msg) => {
  for (let k = 0; k < 3; k++) assert.ok(Math.abs(a[k] - b[k]) < 1e-6, `${msg}: TSL ${a.map((x) => x.toFixed(5))} GLSL ${b.map((x) => x.toFixed(5))}`);
};
// (skins: light, medium, dark; linear)
const SKINS = [[0.6, 0.31, 0.2], [0.36, 0.2, 0.12], [0.08, 0.04, 0.025]];
const XS = [0, 0.3, 0.6, 0.9, 1.2, 1.8, 2.3];

/* ---------------------------------------------------------------- the tests ---------------------------------------------------------------- */

test('the GLSL evaluator: the lines of MK_FN it runs are the scar\'s and the mole\'s colour', () => {
  assert.match(SCAR_GLSL, /^float ag=clamp\(C\.w,0\.,1\.\),core=1\.-smoothstep\(\.55,1\.,x\)/);
  assert.match(SCAR_GLSL, /vec3 col=ag<\.5\?mix\(fr,he,ag\*2\.\):mix\(he,ol,ag\*2\.-1\.\);/);
  assert.ok(!/sh\+=|sr=/.test(SCAR_GLSL) && !/sh\+=|sr=/.test(MOLE_GLSL), 'colour only');
  // (a hand check: an old scar's middle is the skin half-way to the pale silver, × the cover)
  const sc = SKINS[1];
  const e = runGlsl(SCAR_GLSL, { sc, x: 0, C: [0, 0, 0, 1] });
  const pale = [0xe9, 0xdc, 0xd6].map((c) => Math.pow(c / 255, 2.2));
  close(e.sc, sc.map((s, k) => s + ((s + pale[k]) / 2 - s) * 0.92), 'old, by hand');
});

test('a scar\'s and a mole\'s colour: the TSL nodes (render/tslFace.js scarColour, moleColour) as the GLSL (faceMakeup.js mkScars), old, healing, fresh, a mole', () => {
  const cases = [
    ['old', 1],
    ['healing (the lead\'s old one as it was not)', 0.5],
    ['three-quarters', 0.75],
    ['fresh (the lead\'s cheek)', 0.15],
    ['fresh', 0],
  ];
  for (const sc of SKINS)
    for (const x of XS) {
      for (const [what, age] of cases) {
        const S = scarColour(vec3(...sc), float(age), float(x));
        const tsl = evalNode(S.cover(S.halo(vec3(...sc)), S.col));
        const gl = runGlsl(SCAR_GLSL, { sc: [...sc], x, C: [0, 0, 0, age] }).sc;
        close(tsl, gl, `${what} scar, x ${x}, skin ${sc}`);
      }
      // a mole: its age slot 1 + dark, within its radius
      for (const dark of [0.05, 0.6, 1]) {
        if (x >= 1) continue;
        const M = moleColour(vec3(...sc), float(1 + dark), float(x));
        const gl = runGlsl(MOLE_GLSL, { sc: [...sc], x, C: [0, 0, 0, 1 + dark] }).sc;
        close(evalNode(M.color), gl, `mole dark ${dark}, x ${x}, skin ${sc}`);
      }
    }
  // (the old scar's middle stays near the skin: no brighter than the pale silver it is mixed toward, on every skin)
  for (const sc of SKINS) {
    const S = scarColour(vec3(...sc), float(1), float(0));
    const c = evalNode(S.cover(S.halo(vec3(...sc)), S.col));
    for (let k = 0; k < 3; k++) assert.ok(c[k] <= Math.max(sc[k], 0.83), `old scar channel ${k}: ${c[k]}`);
  }
});

test('the bare skin\'s roughness on the WebGPU path: garment.js skinSurf\'s (its base, the noise\'s share and scale), under the face\'s and the body\'s looks', async () => {
  const R = FACE_GLSL_NUMBERS.skinRough;
  assert.ok(GARMENT_FRAG_FN.includes(R.glsl), R.glsl);
  assert.deepEqual([R.base, R.vary, R.freq], [0.5, 0.12, 90]);
  // (WP-WGPU3C: the bare skin's surface, render/tslFigure.js figureProcedural's skinSurf, its roughness from it; each part's own elsewhere)
  const fig = readFileSync(new URL('../src/render/tslFigure.js', import.meta.url), 'utf8');
  assert.ok(fig.includes('skinBase({ p, t: tone, cr, aF, vA, rough: skinRoughNode(p) })'), 'the skin\'s base where the skin is');
  const src = readFileSync(new URL('../src/render/tslMaterials.js', import.meta.url), 'utf8');
  for (const use of ['let col = FP.color, sr = FP.rough', 'faceSurface(FU, { color: col, rough: sr', 'handSurface({ color: col, rough: sr'])
    assert.ok(src.includes(use), use);
});

test('the groom\'s shells and older lock cards: hidden by WP-GPULOOK, ported now (WP-GPUSHELLS: tsl:shells, tsl:locks), the clump cards still ported, the WebGL patches as they were', async () => {
  assert.deepEqual(GPU_RULES.hidden.patches, [], 'nothing hidden while unported now');
  const groom = readFileSync(new URL('../src/operator/hairGroom.js', import.meta.url), 'utf8');
  for (const [p, via] of [['hairGroom:409', 'tsl:shells'], ['hairGroom:485', 'tsl:locks']]) {
    assert.ok(groom.includes(`patchShader(m, '${p}'`), `hairGroom.js still patches ${p}`);
    // (their materials: a white MeshStandardMaterial under the patch; the port reads its userData.hair: test/webgpuShells.test.js)
    const m = new THREE.MeshStandardMaterial({ color: 0xffffff });
    patchShader(m, p, (sh) => sh);
    assert.equal(portOf(m).via, via, p);
    // (the WebGL path: the material and its patch untouched)
    assert.equal(m.color.getHex(), 0xffffff);
    assert.equal(typeof m.onBeforeCompile, 'function');
  }
  // (another unported patch on a convertible material: three's conversion as before)
  const other = new THREE.MeshStandardMaterial();
  patchShader(other, 'someone:1', (sh) => sh);
  assert.equal(portOf(other).via, 'three');
  const { hairCardMaterial } = await import('../src/operator/hairCardMaterial.js');
  assert.equal(portOf(hairCardMaterial()).via, 'tsl:hair');
  const left = JSON.stringify(GPU_RULES.notPorted);
  assert.ok(!left.includes("'hairGroom:409'"), 'no longer listed as left');
});
