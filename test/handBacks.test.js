// The backs of the hands' body hair (WP-HANDBACKS, FEAT-379 round 271; docs/engine/people/body.md "The backs of the hands"):
// the backs of the hands and of the fingers' first segments given body hair, in the paint (render/bodySkin.js bhHand, its TSL
// port render/tslBody.js) and the cards (operator/bodyHairCards.js bhHandAt, operator/bodyHairFig.js on his hands' mesh), a
// share of the forearms' amount (so by sex and age as they are), lying from the wrist to the knuckles; never on the palm.
// Numbers: src/files/rules/bodyHair.json look.hands, cards.len.hands, cards.hands.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CARD_RULES_BH, bhHandAt, bhDensityAt, bhRegion, bhLie, bodyHairCardArrays } from '../src/operator/bodyHairCards.js';
import { HAND_HAIR_SEGS, HAND_HAIR_N, HAND_HAIR_UNIFORM, HAND_BONE_UNIFORM, HAND_FRAMES, VEIN_FRAMES, SKIN_FRAG_DECL, SKIN_FRAG_FN, SKIN_UNIFORMS, skinUniformValues } from '../src/operator/skinShader.js';
import { BODY_HAIR_GLSL, HAND_HAIR_GLSL, gf } from '../src/render/bodySkin.js';
import { BODY_HAIR, bodyHairVec } from '../src/sim/bodyHair.js';

const src = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const H = BODY_HAIR.look.hands, C = CARD_RULES_BH;
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const sub = (a, b) => a.map((x, i) => x - b[i]);
const nz = (v) => {
  const l = Math.hypot(...v) || 1;
  return v.map((x) => x / l);
};
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
/** A point on bone g of a hand at t along it, off its axis by k × its radius, turned th rad from its back round it. */
const on = (g, t, th = 0, k = 1.1) => {
  const X = cross(g.D, g.Y);
  return [0, 1, 2].map((m) => g.S[m] + g.D[m] * g.L * t + (g.Y[m] * Math.cos(th) + X[m] * Math.sin(th)) * g.r * k);
};
const ARMS = [1, 0, 0, 0], NONE2 = [0, 1, 0, 0];

test('the rules: the hands\' shares, windows and reach in range; their cards a few mm, a share of the budget', () => {
  for (const k of ['share', 'fingers', 'thumb']) assert.ok(H[k] > 0 && H[k] <= 1, k);
  assert.equal(H.along.length, 4);
  for (let i = 1; i < 4; i++) assert.ok(H.along[i] > H.along[i - 1], 'along rising');
  assert.ok(H.meta.length === 2 && H.meta[0] < 0 && H.meta[1] > 1, 'a metacarpal\'s span: from before it, towards the wrist, to past the knuckle');
  assert.ok(H.along[0] > 0 && H.along[3] < 1, 'none on the knuckle nor the next joint');
  assert.ok(H.facing[0] >= 0 && H.facing[1] > H.facing[0] && H.facing[1] <= 1);
  assert.ok(H.reach[0] > 1 && H.reach[1] > H.reach[0]);
  const [a, b] = C.len.hands;
  assert.ok(a >= 0.002 && b <= C.len.arms[1] && a < b, 'shorter than the forearms\'');
  assert.ok(C.hands > 0 && C.hands < 0.5, 'a share of the budget');
});

test('the bones: per hand the four metacarpals, the four fingers\' first phalanges and the thumb\'s, their backs square to them, away from the palm', () => {
  assert.equal(HAND_HAIR_SEGS.length, 2);
  for (const [i, G] of HAND_HAIR_SEGS.entries()) {
    assert.equal(G.length, HAND_HAIR_N);
    assert.deepEqual(G.map((g) => g.kind), ['meta', 'meta', 'meta', 'meta', 'finger', 'finger', 'finger', 'finger', 'thumb']);
    for (const g of G) {
      assert.ok(Math.abs(Math.hypot(...g.D) - 1) < 1e-9 && Math.abs(Math.hypot(...g.Y) - 1) < 1e-9);
      assert.ok(Math.abs(dot(g.D, g.Y)) < 1e-9, 'its back square to it');
      assert.ok(g.L > 0.02 && g.L < (g.kind === 'meta' ? 0.13 : 0.06) && g.r > 0.006 && g.r < 0.014, `${g.kind} ${g.role}: ${g.L} m, r ${g.r}`);
    }
    const F = HAND_FRAMES[i], A = nz(sub(F.Km, F.W));
    for (const g of G.slice(0, 8)) assert.ok(dot(g.Y, F.back) > 0.8, `${g.role}'s back the hand's`);
    for (const g of G.slice(0, 4)) assert.ok(dot(g.D, A) > 0.9, 'the metacarpals from the wrist to the knuckles');
    assert.deepEqual(G.map((g) => g.w), [H.share, H.share, H.share, H.share, H.fingers, H.fingers, H.fingers, H.fingers, H.fingers * H.thumb]);
  }
  // (the WebGL program reads them from the uniform uHH: [S, L], [D, w], [Y, r] a bone, the right hand's then the left's)
  assert.equal(HAND_HAIR_UNIFORM.length, 2 * HAND_HAIR_N * 12);
  const g = HAND_HAIR_SEGS[1][5], o = (HAND_HAIR_N + 5) * 12;
  const want = [...g.S, g.L, ...g.D, g.w, ...g.Y, g.r];
  want.forEach((x, i) => assert.ok(Math.abs(HAND_HAIR_UNIFORM[o + i] - x) < 1e-6, `uHH[${o + i}]`));
});

test('the density: on the back of each bone its share, none on the palm, the knuckles\' joints or the fingers\' next segments', () => {
  for (const G of HAND_HAIR_SEGS)
    for (const [k, g] of G.entries()) {
      const want = k < 4 ? H.share : k < 8 ? H.fingers : H.fingers * H.thumb;
      const t = (H.along[1] + H.along[2]) / 2;
      const b = bhHandAt(on(g, t));
      assert.equal(b.k, k, `${g.role} ${g.kind}: its own bone the nearest`);
      assert.ok(Math.abs(b.d - want) < 1e-6, `${g.role} ${g.kind}: ${b.d} (want ${want})`);
      // never on the palm: the side away from its back, and the half round to it
      for (const th of [Math.PI, Math.PI * 0.75, -Math.PI * 0.75]) assert.equal(bhHandAt(on(g, t, th)).d, 0, `${g.role} ${g.kind}: the palm's side`);
      if (k >= 4) {
        // (a finger: none on its sides, past its first segment, on its knuckle)
        assert.ok(bhHandAt(on(g, t, Math.PI / 2)).d < want * 0.05, `${g.role}: its side`);
        assert.equal(bhHandAt(on(g, 1.4)).d, 0, `${g.role}: the next segment`);
        assert.ok(bhHandAt(on(g, 0.02)).d < 0.01, `${g.role}: the knuckle`);
      }
    }
  // the palm's middle: under the middle metacarpal, a palm's thickness down
  for (const G of HAND_HAIR_SEGS) {
    const g = G[1], p = [0, 1, 2].map((m) => g.S[m] + g.D[m] * g.L * 0.5 - g.Y[m] * 0.012);
    assert.equal(bhHandAt(p).d, 0, 'the palm');
  }
});

test('by sex and age as the forearms: the hand\'s density the forearm\'s amount × its share (part 4), nothing at no arms\' amount', () => {
  const g = HAND_HAIR_SEGS[1][1], p = on(g, 0.5), fore = VEIN_FRAMES[1];
  const pf = [0, 1, 2].map((m) => fore.E[m] + (fore.C[m] - fore.E[m]) * 0.5);
  for (const o of [{ sex: 'male', years: 30 }, { sex: 'female', years: 30 }, { sex: 'male', years: 14 }, { sex: 'male', years: 80, growth: 0.3 }]) {
    // (bodyHairVec takes the body's options: sex, years, growth)
    const v = bodyHairVec(o), BH = v.slice(0, 4), BH2 = v.slice(4, 8);
    const hand = bhDensityAt(p, 4, p[1], 0, BH, BH2).d, arm = bhDensityAt(pf, 1, 1.5, 0, BH, BH2).d;
    assert.ok(Math.abs(hand - arm * H.share) < 1e-9, `${JSON.stringify(o)}: hand ${hand}, forearm ${arm}`);
  }
  const man = bodyHairVec({ sex: 'male', years: 30 }), woman = bodyHairVec({ sex: 'female', years: 30 });
  assert.ok(man[0] > woman[0] && woman[0] > 0, `the forearms' amounts: ${man[0]}, ${woman[0]}`);
  assert.ok(bhDensityAt(p, 4, p[1], 0, man.slice(0, 4), man.slice(4)).d > bhDensityAt(p, 4, p[1], 0, woman.slice(0, 4), woman.slice(4)).d, 'a man\'s more');
  assert.equal(bhDensityAt(p, 4, 0, 0, [0, 1, 1, 1], [1, 1, 0, 0]).d, 0, 'no arms\' amount: none');
  assert.equal(bhDensityAt(p, 3, 0, 0, ARMS, NONE2).d, 0, 'the head still none');
});

test('the lie: from the wrist towards the knuckles on the back of the hand, down the finger on its first segment; the hands\' length row', () => {
  for (const [i, G] of HAND_HAIR_SEGS.entries()) {
    const F = HAND_FRAMES[i], A = nz(sub(F.Km, F.W));
    const m = on(G[2], 0.5), f = on(G[6], 0.5);
    assert.ok(dot(bhLie(m, 4, 0), A) > 0.9, 'the back of the hand: to the knuckles');
    assert.deepEqual(bhLie(f, 4, 0), G[6].D, 'a finger: along it');
    assert.equal(bhRegion(m, 4, 0.4, 0), 'hands');
  }
});

/** A tube round bone g (part 4, the hands' skin) from t0 to t1 along it, radius k × its radius, every vertex on bone `bone`. */
function tube(g, { t0 = 0.05, t1 = 0.85, k = 1.05, ring = 32, rows = 10, bone = 7, id = 1 } = {}) {
  const X = cross(g.D, g.Y), nv = ring * (rows + 1);
  const P = new Float32Array(nv * 3), N = new Float32Array(nv * 3), G = new Float32Array(nv * 2), ID = new Float32Array(nv).fill(id);
  const UV = new Float32Array(nv * 2), SI = new Uint16Array(nv * 4), SW = new Float32Array(nv * 4);
  for (let j = 0; j <= rows; j++)
    for (let i = 0; i < ring; i++) {
      const v = j * ring + i, t = t0 + ((t1 - t0) * j) / rows, th = (i / ring) * Math.PI * 2;
      const n = [0, 1, 2].map((m) => g.Y[m] * Math.cos(th) + X[m] * Math.sin(th));
      for (let m = 0; m < 3; m++) (P[v * 3 + m] = g.S[m] + g.D[m] * g.L * t + n[m] * g.r * k), (N[v * 3 + m] = n[m]);
      G[v * 2] = 4;
      G[v * 2 + 1] = P[v * 3 + 1];
      SI[v * 4] = bone;
      SW[v * 4] = 1;
    }
  const I = [];
  for (let j = 0; j < rows; j++)
    for (let i = 0; i < ring; i++) {
      const a = j * ring + i, b = j * ring + ((i + 1) % ring), c = a + ring, d = b + ring;
      I.push(a, c, b, b, c, d);
    }
  return { P, N, G, I: Uint32Array.from(I), id: ID, UV, SI, SW };
}

test('the cards on a hand\'s mesh: on the backs only, lying from the wrist to the knuckles, short, skinned as their roots', () => {
  for (const G of HAND_HAIR_SEGS) {
    const g = G[1], r = bodyHairCardArrays(tube(g), { BH: ARMS, BH2: NONE2, root: [0.2, 0.15, 0.1], max: 2000 });
    assert.ok(r && r.userData.cards > 5, 'cards made on the back of the hand');
    const n = r.userData.cards, perV = (C.segs + 1) * 2, P = r.attrs.position[0], SI = r.attrs.skinIndex[0];
    let along = 0;
    for (let k = 0; k < n; k++) {
      const v0 = k * perV, v1 = v0 + perV - 2;
      const root = [0, 1, 2].map((m) => P[v0 * 3 + m]), tip = [0, 1, 2].map((m) => P[v1 * 3 + m]);
      const q = sub(root, g.S), rd = q.map((x, m) => x - g.D[m] * dot(q, g.D));
      // (each root where the hair grows itself, not only its triangle's middle: bodyHairCardArrays' tries; so on the back)
      assert.ok(dot(nz(rd), g.Y) > H.facing[0] - 0.05, `card ${k} rooted on the back: ${dot(nz(rd), g.Y)}`);
      assert.ok(bhHandAt(root).d > 0, `card ${k} rooted where the hair grows`);
      const len = Math.hypot(...sub(tip, root));
      assert.ok(len > C.len.hands[0] * 0.4 && len < C.len.hands[1] * 1.05, `card ${k}: ${len} m`);
      along += dot(nz(sub(tip, root)), g.D);
      assert.equal(SI[v0 * 4], 7, 'skinned as its root');
      assert.equal(r.roots[k * 3], 4, 'part 4');
    }
    assert.ok(along / n > 0.85, `lying to the knuckles: mean cos ${along / n}`);
    // a finger's first segment: cards; none where the arms have no amount, nor on a glove (not the bare skin)
    assert.ok(bodyHairCardArrays(tube(G[5], { t0: 0.1, t1: 0.9 }), { BH: ARMS, BH2: NONE2, max: 2000 })?.userData.cards > 0, 'the finger\'s back');
    assert.equal(bodyHairCardArrays(tube(g), { BH: [0, 1, 1, 1], BH2: NONE2 }), null, 'no arms\' amount');
    assert.equal(bodyHairCardArrays(tube(g, { id: 4 }), { BH: ARMS, BH2: NONE2 }), null, 'a glove');
  }
});

test('the paint: bhHand in the operator\'s program from the rules, its bones in the uniform uHH (not text), short, on the hands (part 4) × the arms\' amount', () => {
  assert.ok(BODY_HAIR_GLSL.includes(HAND_HAIR_GLSL) && SKIN_FRAG_FN.includes('float bhHand(vec3 p,out vec3 U)'));
  // (WP-HAIRZONE4: the density read from the body hair's chart in bodyHair itself; the hands keep bhHand, × the chart's R)
  assert.ok(BODY_HAIR_GLSL.indexOf('float bhHand(') < BODY_HAIR_GLSL.indexOf('void bodyHair('), 'before bodyHair');
  assert.match(BODY_HAIR_GLSL, /if\(rg>3\.5&&rg<4\.5\)d=uBH\.x\*bhHand\(p,U\);/);
  assert.match(HAND_HAIR_GLSL, /for\(int k=0;k<54;k\+=3\)\{vec4 A=uHH\[k\],D=uHH\[k\+1\],Y=uHH\[k\+2\];/, 'one loop over the uniform');
  assert.ok(HAND_HAIR_GLSL.length < 450, `the figure's program's budget (test/bodyFix.test.js): ${HAND_HAIR_GLSL.length} chars`);
  assert.equal(HAND_HAIR_GLSL.split('(').length, HAND_HAIR_GLSL.split(')').length, 'balanced ()');
  assert.equal(HAND_HAIR_GLSL.split('{').length, HAND_HAIR_GLSL.split('}').length, 'balanced {}');
  for (const x of [...H.along, ...H.facing, ...H.reach]) assert.ok(HAND_HAIR_GLSL.includes(gf(x)), `${x} from the rules`);
  // (WP-HANDSKIN: uHH the hair's 54 rows first, then the hand's fine relief's and the arms' vein frames: HAND_BONE_UNIFORM)
  assert.ok(SKIN_FRAG_DECL.includes(`uniform vec4 uHH[${HAND_BONE_UNIFORM.length / 4}];`) && SKIN_UNIFORMS.includes('uHH'));
  assert.equal(skinUniformValues().uHH.value, HAND_BONE_UNIFORM, 'one array shared by every material');
  assert.deepEqual([...HAND_BONE_UNIFORM.slice(0, HAND_HAIR_UNIFORM.length)], [...HAND_HAIR_UNIFORM], 'the hair\'s rows first, as they were');
  assert.ok(!/HHS|HHD|HHY|HHL/.test(SKIN_FRAG_DECL), 'no bone constants in the text');
});

test('the WebGPU path: tslBody.js ports bhHand (the same bones and rules, only on the hands), no normalView', () => {
  const T = src('src/render/tslBody.js');
  assert.match(T, /HAND_HAIR_SEGS/);
  assert.match(T, /const HHR = L\.hands;/);
  assert.match(T, /name: 'tsl_bhHand'/);
  assert.match(T, /If\(rg\.greaterThan\(3\.5\)\.and\(rg\.lessThan\(4\.5\)\)/, 'off the hands nothing worked');
  assert.match(T, /select\(onHand, BH\.x\.mul\(hh\.x\), float\(0\)\)/, '× the arms\' amount');
  assert.match(T, /select\(onHand, hh\.yzw, lie\(p, vG\)\)/, 'its lie');
  for (const k of ['along', 'facing', 'reach']) assert.ok(T.includes(`HHR.${k}`), k);
  assert.match(T, /for \(const g of HAND_HAIR_SEGS\.flat\(\)\)/, 'both hands\' bones, as the GLSL\'s loop');
  assert.ok(!/\bnormalView\b/.test(T.replace(/surfaceNormalView\(\)|never normalView/g, '')), 'no normalView');
});

test('the cards on his hands\' mesh: their own mesh on its skeleton (his digit bones), a share of the budget, his body the rest', () => {
  const F = src('src/operator/bodyHairFig.js');
  assert.match(F, /k === 'person' && i === 3/, 'his hands\' mesh');
  assert.match(F, /C\.hands/);
  assert.match(F, /srcM\.isSkinnedMesh \? srcM\.skeleton : fig\.skel/, 'bound to its own skeleton');
  assert.match(F, /n - onHands/, 'his body the rest of the budget');
  assert.match(F, /hairCardMaterial\(\)/);
  assert.doesNotMatch(F, /new THREE\.(Mesh\w*Material|ShaderMaterial|RawShaderMaterial)/, 'no hand-made material');
  assert.match(src('docs/engine/people/body.md'), /The backs of the hands/);
});
