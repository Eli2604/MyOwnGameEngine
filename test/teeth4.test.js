// FEAT-376 (WP-TEETH4, round 247): the WebGPU path's painted teeth strip (render/tslFace.js teethStripMarks) reads each of
// the ICT head's 32 teeth on the same slot as the WebGL one (operator/garment.js: ki, ow, k), its molars a band past the ten
// keeping the end slot's shade but not its missing or gold, so a missing premolar darkens only itself on both paths.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { float } from 'three/tsl';
import { teethStripMarks } from '../src/render/tslFace.js';
import { parseIctHead, setIctHead, ictAttributes } from '../src/operator/ictHead.js';
import { GARMENT_FRAG } from '../src/operator/garment.js';

const DIR = new URL('../public/library/objects/anatomy/heads/ict-face/', import.meta.url);
const META = JSON.parse(readFileSync(new URL('head.json', DIR), 'utf8'));
const BIN = readFileSync(new URL('head.bin', DIR));
const D = setIctHead(parseIctHead(META, BIN.buffer.slice(BIN.byteOffset, BIN.byteOffset + BIN.byteLength)));
const A = ictAttributes(D, D.pos);

/** A scalar TSL node evaluated in node (constants, + - * / < > <= >=, the maths the strip uses, select). */
const MATH = {
  floor: Math.floor,
  clamp: (x, a, b) => Math.min(b, Math.max(a, x)),
  step: (e, x) => (x < e ? 0 : 1),
  mod: (a, b) => a - b * Math.floor(a / b),
  exp2: (x) => 2 ** x,
  negate: (x) => -x,
};
const OPS = { '+': (a, b) => a + b, '-': (a, b) => a - b, '*': (a, b) => a * b, '/': (a, b) => a / b, '<': (a, b) => +(a < b), '>': (a, b) => +(a > b), '<=': (a, b) => +(a <= b), '>=': (a, b) => +(a >= b), '%': (a, b) => a % b, '==': (a, b) => +(a === b), '!=': (a, b) => +(a !== b), '&&': (a, b) => +(a && b), '||': (a, b) => +(a || b) };
function evalNode(n) {
  if (n.isConstNode) return n.value;
  if (n.isOperatorNode) {
    assert.ok(OPS[n.op], `operator ${n.op}`);
    return OPS[n.op](evalNode(n.aNode), evalNode(n.bNode));
  }
  if (n.isMathNode) {
    assert.ok(MATH[n.method], `maths ${n.method}`);
    return MATH[n.method](...[n.aNode, n.bNode, n.cNode].filter(Boolean).map(evalNode));
  }
  if (n.condNode) return evalNode(n.condNode) ? evalNode(n.ifNode) : evalNode(n.elseNode);
  if (n.isConvertNode || n.isVarNode || n.isContextNode) return evalNode(n.node);
  throw new Error(`a node the evaluator does not know: ${n.constructor.name}`);
}

/** WebGL's slot of the strip at (u, v) (garment.js: ki=int(floor(v*4.5))+5, ow=ki>=0&&ki<=9, k=clamp(ki,0,9)+(u>.5?10:0)): -1 past the ten. */
const glSlot = (u, v) => {
  const ki = Math.floor(v * 4.5) + 5;
  return ki >= 0 && ki <= 9 ? Math.min(9, Math.max(0, ki)) + (u > 0.5 ? 10 : 0) : -1;
};
/** WebGL's missing / gold: ow and the mask's bit k. */
const glBit = (u, v, mask) => {
  const k = glSlot(u, v);
  return k >= 0 && ((mask >> k) & 1) === 1 ? 1 : 0;
};
/** WebGPU's slot (teethStripMarks k where own, else -1) and its gold, gone for the masks. */
const gpu = (u, v, gold = 0, gone = 0) => {
  const M = teethStripMarks(float(u), float(v), float(gold), float(gone));
  return { slot: evalNode(M.own) ? evalNode(M.k) : -1, gold: evalNode(M.gold), gone: evalNode(M.gone) };
};
const uvOf = (i) => [A.uv[i * 2], A.uv[i * 2 + 1]];

test('the GLSL still reads the strip as this test does (ki, ow, k)', () => {
  assert.ok(GARMENT_FRAG.includes('int ki=int(floor(ta))+5;bool ow=ki>=0&&ki<=9;int k=clamp(ki,0,9)+(vUV.x>.5?10:0);'));
  assert.ok(GARMENT_FRAG.includes('if(ow&&((int(uFX[7].x+.5)>>k)&1)==1)'));
});

test('every one of the 32 teeth: the WebGPU strip\'s slot is WebGL\'s (the molars past the ten none, the others their own)', () => {
  assert.equal(D.teeth.length, 32);
  D.teeth.forEach((t, q) => {
    for (const i of [t.s, t.s + t.c - 1]) {
      const [u, v] = uvOf(i);
      assert.equal(gpu(u, v).slot, glSlot(u, v), `tooth ${q}, vertex ${i}`);
    }
    const j = q % 16, s = gpu(...uvOf(t.s)).slot;
    if (j < 3 || j > 12) assert.equal(s, -1, `tooth ${q}: a molar past the ten`);
    else assert.equal(s, t.slot + (t.row ? 10 : 0), `tooth ${q}: its own slot`);
  });
});

test('a missing premolar (and a gold one) marks only its own tooth, on both paths alike', () => {
  for (const k of [0, 9, 10, 19, 4]) {
    const mask = 1 << k;
    const marked = [];
    D.teeth.forEach((t, q) => {
      const [u, v] = uvOf(t.s);
      const G = gpu(u, v, mask, mask);
      assert.equal(G.gone, glBit(u, v, mask), `slot ${k} missing, tooth ${q}`);
      assert.equal(G.gold, glBit(u, v, mask), `slot ${k} gold, tooth ${q}`);
      if (G.gone) marked.push(q);
    });
    assert.equal(marked.length, 1, `slot ${k}: teeth ${marked}`);
    const q = marked[0];
    assert.equal(D.teeth[q].slot + (D.teeth[q].row ? 10 : 0), k);
  }
});
