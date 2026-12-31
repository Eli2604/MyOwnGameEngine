import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FC, FID, deformHead, FACE_VERT, MOUTH_AO, mouthAO } from '../src/operator/faceRig.js';
import { TC, TEETH_SHOW, HUMAN_TEETH, teethLayout, teethUniforms, teethPartPoint, teethPartNormal, isTeethPart, teethRow, TEETH_VERT_DECL, TEETH_FRAG_SURF } from '../src/operator/faceTeeth.js';
import { resolveTeethSet, packTeethState, BASE_TEETH, TEETH_CLASSES } from '../src/people/body/teethSet.js';
import { SC } from '../src/operator/sculpt.js';
import { GARMENT_FRAG, GARMENT_FRAG_FN, GARMENT_VERT_DECL, TEETH_UNIFORMS, MOUTH_IN, mouthInside } from '../src/operator/garment.js';
import { QUALITY_LEVELS, QUALITY_PRESETS } from '../src/render/quality.js';
import { RUNG, rungAllows, peopleTier } from '../src/render/people.js';

// PLAN FEAT-233 T2: the teeth close up: a mesh a tooth along the arch and the gums, shaped by the vertex shader from the
// figure's teeth set (uTE, uTP), opened only where its fade (uTE[33].w) is above 0 (the close rung on a tier that allows it).

const area = (P, a, b, c) => {
  const ux = P[b * 3] - P[a * 3], uy = P[b * 3 + 1] - P[a * 3 + 1], uz = P[b * 3 + 2] - P[a * 3 + 2];
  const vx = P[c * 3] - P[a * 3], vy = P[c * 3 + 1] - P[a * 3 + 1], vz = P[c * 3 + 2] - P[a * 3 + 2];
  return 0.5 * Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
};
const pose = (o = {}) => ({ A: [o.jaw ?? 0, 0, 0, 0], B: [0, 0, 0, 0], G: [0, 0, 0, 1], TE: o.TE ?? null, TP: o.TP ?? null });
const posed = (m, p, X = null) => {
  const n = m.pos.length / 3, P = new Float32Array(n * 3), o = [];
  for (let i = 0; i < n; i++) {
    deformHead([m.pos[i * 3], m.pos[i * 3 + 1], m.pos[i * 3 + 2]], m.id[i], [m.uv[i * 2], m.uv[i * 2 + 1]], p, o, X);
    P.set(o, i * 3);
  }
  return P;
};
const uni = (id, show = 1) => {
  const U = teethUniforms(id ? resolveTeethSet(id) : null);
  U.TE[TEETH_SHOW] = show;
  return U;
};
let M = null;
const head = () => (M ??= SC.polygonize('faceBare', null, 0.003));
// the teeth's triangles: a tooth's (by its slot), the gums', the strip's
const parts = (m) => {
  const T = { tooth: new Map(), gum: [], strip: [] };
  for (let t = 0; t < m.idx.length; t += 3) {
    const a = m.idx[t];
    if (m.id[a] !== FID.teeth) continue;
    const ux = m.uv[a * 2], uy = m.uv[a * 2 + 1];
    if (!isTeethPart(ux)) T.strip.push(t);
    else if (ux < 3.5) T.gum.push(t);
    else {
      const k = Math.floor((uy - 8) / 2 + 1e-4);
      if (!T.tooth.has(k)) T.tooth.set(k, []);
      T.tooth.get(k).push(t);
    }
  }
  return T;
};
const sum = (m, P, L) => L.reduce((s, t) => s + area(P, m.idx[t], m.idx[t + 1], m.idx[t + 2]), 0);
const tip = (k, U) => teethPartPoint(5.5, 8 + 2 * k + 1, U.TE, U.TP);
const root = (k, U) => teethPartPoint(5.5, 8 + 2 * k, U.TE, U.TP);

test('the teeth on the game sculpt: a mesh a tooth (32) and two gums, in the head’s own mesh, laid folded (no area, no shadow)', () => {
  const m = head();
  const T = parts(m);
  assert.equal(TC.MY, FC.MY, 'the mouth’s line as the rig’s');
  assert.equal(T.tooth.size, 32);
  const perTooth = TC.NU * (TC.TRING.length - 1) * 2 + TC.NU;
  for (const [k, L] of T.tooth) assert.equal(L.length, perTooth, `tooth ${k}`);
  assert.equal(T.gum.length, 2 * (TC.NG - 1) * (TC.NC - 1) * 2);
  let verts = 0;
  for (let i = 0; i < m.id.length; i++) if (m.id[i] === FID.teeth && isTeethPart(m.uv[i * 2])) verts++;
  assert.equal(verts, 32 * (TC.TRING.length * (TC.NU + 1) + 1) + 2 * TC.NG * TC.NC);
  const tris = 32 * perTooth + T.gum.length;
  console.log(`# the teeth close up a head: ${verts} vertices, ${tris} triangles (teeth ${32 * perTooth}, gums ${T.gum.length}); the head's ${m.pos.length / 3} vertices before: +${((100 * verts) / (m.pos.length / 3 - verts)).toFixed(1)} %`);
  // as laid, and posed with no teeth uniforms or a fade of 0: folded; the strip as before
  const all = [...T.tooth.values()].flat().concat(T.gum);
  assert.ok(sum(m, m.pos, all) < 1e-12, `folded as laid: ${sum(m, m.pos, all)}`);
  const strip0 = sum(m, m.pos, T.strip);
  assert.ok(strip0 > 1e-5);
  for (const p of [pose(), pose(uni(null, 0))]) {
    const P = posed(m, p);
    assert.ok(sum(m, P, all) < 1e-12);
    assert.ok(Math.abs(sum(m, P, T.strip) - strip0) < 1e-9, 'the strip unchanged');
  }
  // shown (fade 1): the teeth and gums open, the strip folded; while fading both drawn (the fragment dithers them)
  const H = uni(null);
  const P1 = posed(m, pose(H));
  const mm2 = (L) => sum(m, P1, L) * 1e6;
  console.log(`# opened: teeth ${mm2([...T.tooth.values()].flat()).toFixed(0)} mm², gums ${mm2(T.gum).toFixed(0)} mm²`);
  for (const [k, L] of T.tooth) assert.ok(mm2(L) > 20 && mm2(L) < 400, `tooth ${k}: ${mm2(L).toFixed(1)} mm²`);
  assert.ok(mm2(T.gum) > 200, 'the gums');
  assert.ok(sum(m, P1, T.strip) < 1e-12, 'the strip folded');
  const half = uni(null, 0.5);
  const Ph = posed(m, pose(half));
  assert.ok(sum(m, Ph, T.strip) > 0.99 * strip0 && sum(m, Ph, [...T.tooth.values()].flat()) > 1e-4, 'fading: both');
  // each tooth's triangle wound to face out, along its normal as shown
  let bad = 0, n = 0;
  for (const t of [...T.tooth.values()].flat().concat(T.gum)) {
    const v = [m.idx[t], m.idx[t + 1], m.idx[t + 2]];
    const A = v.map((i) => [P1[i * 3], P1[i * 3 + 1], P1[i * 3 + 2]]);
    const u = [0, 1, 2].map((q) => A[1][q] - A[0][q]), w = [0, 1, 2].map((q) => A[2][q] - A[0][q]);
    const N = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
    if (Math.hypot(...N) < 1e-12) continue;
    let d = 0;
    for (const i of v) {
      const nn = teethPartNormal(m.uv[i * 2], m.uv[i * 2 + 1], H.TE, H.TP);
      d += N[0] * nn[0] + N[1] * nn[1] + N[2] * nn[2];
    }
    n++;
    if (d <= 0) bad++;
  }
  assert.ok(bad <= n * 0.01, `wound out: ${bad} of ${n} not`);
});

test('the arch from the set: a parabola, the teeth from the middle by their widths, the rows as the strip at the front; a wider set wider', () => {
  const L = teethLayout(null);
  for (const r of [0, 1]) {
    const S = L.slots.slice(r * 16, r * 16 + 16);
    for (let j = 0; j < 8; j++) assert.ok(Math.abs(S[j].cx + S[15 - j].cx) < 1e-9, `row ${r}: symmetric (${j})`);
    for (let j = 1; j < 16; j++) assert.ok(S[j].cx > S[j - 1].cx, 'his right to his left');
    // (the molars wider than the incisors; the middle two the widest incisors)
    assert.ok(S[0].W > S[7].W * (r ? 1.5 : 1) && S[7].W >= S[6].W * (r ? 0.7 : 1));
  }
  // the front teeth near the strip (its front at z 0.0875; 1 mm ahead of it), the upper edge 3.5 mm under the mouth's line, the
  // lower 1 mm over it (behind the upper: the overbite)
  const U = uni(null);
  const front = teethPartPoint(4.25, 8 + 2 * 7 + 0.75, U.TE, U.TP);
  assert.ok(Math.abs(front[2] - TC.ZF) < 0.0015 && Math.abs(TC.ZF - 0.0875) <= 0.0015, `the upper incisors’ front: ${front[2]}`);
  assert.ok(Math.abs(tip(7, U)[1] - (FC.MY - 0.0035)) < 0.0006, `the upper edge: ${tip(7, U)[1] - FC.MY}`);
  assert.ok(Math.abs(tip(23, U)[1] - (FC.MY - 0.0025)) < 0.0006, `the lower edge: ${tip(23, U)[1] - FC.MY}`);
  assert.ok(tip(23, U)[2] < tip(7, U)[2] - 0.001, 'the lower edge behind the upper');
  // the molars back along the arch (its depth), the gums along it
  assert.ok(root(7, U)[2] - root(0, U)[2] > 0.02, 'the molars far back');
  const O = teethLayout(resolveTeethSet('anatomy/teeth/ogre'));
  assert.ok(Math.abs(O.slots[0].cx) > Math.abs(L.slots[0].cx) * 1.25, 'the ogre’s arch wider');
  assert.ok(O.rows[1].zc > O.rows[0].zc, 'his underbite: the lower front ahead');
  assert.ok(L.rows[1].zc < L.rows[0].zc, 'a human’s overbite');
  // the gap: wider apart
  const gp = teethLayout({ ...HUMAN_TEETH, gap: 1 });
  assert.ok(gp.slots[15].cx > L.slots[15].cx + 0.001 && gp.slots[8].cx > L.slots[8].cx + 0.0002);
});

test('a tooth by class and state: missing folded, a fang longer and pointed, a stump to the gum, a broken one cut, a tusk out past the lips', () => {
  const H = uni(null), P = uni('anatomy/teeth/pirate'), V = uni('anatomy/teeth/vampire'), O = uni('anatomy/teeth/ogre');
  const len = (k, U) => Math.hypot(...tip(k, U).map((v, i) => v - root(k, U)[i]));
  // missing (the pirate's 5): every point at its root
  for (const ux of [4, 4.3, 4.7, 5.5]) for (const t of [0, 0.4, 1]) assert.deepEqual(teethPartPoint(ux, 8 + 10 + t, P.TE, P.TP), root(5, P));
  // the vampire's upper canines fangs: longer, past the incisors' edge
  assert.ok(len(5, V) > 1.6 * len(5, H), `a fang: ${len(5, V)} vs ${len(5, H)}`);
  assert.ok(tip(5, V)[1] < tip(7, V)[1] - 0.006, 'the fang below the incisors');
  // a pointed tip: the ring under its cap narrower than a molar's
  const across = (k, U) => Math.hypot(...[0, 1, 2].map((i) => teethPartPoint(4, 8 + 2 * k + 1, U.TE, U.TP)[i] - teethPartPoint(4.5, 8 + 2 * k + 1, U.TE, U.TP)[i]));
  assert.ok(across(5, V) < 0.4 * across(1, V), 'a fang pointed, a molar’s top broad');
  // a stump (the pirate's 30) just out of the gum; broken (7, chip 0.35): its edge cut, more on its one side
  assert.ok(len(30, P) < 0.004 && len(30, P) > 0, `a stump: ${len(30, P)}`);
  const e = (k, U, ux) => teethPartPoint(ux, 8 + 2 * k + 1, U.TE, U.TP)[1];
  assert.ok(e(7, P, 4) > e(7, H, 4) + 0.002 && e(7, P, 4.5) - e(7, H, 4.5) < e(7, P, 4) - e(7, H, 4), 'broken on a slant');
  // the ogre's lower tusks: long, out and up past his upper lip; on the jaw
  assert.ok(len(21, O) > 0.02, `a tusk: ${len(21, O)}`);
  const m = head();
  const t21 = tip(21, O);
  // (the skin round the tusk's tip: the furthest forward at its height and side, as laid; the tusk in front of it)
  let zs = -1;
  for (let i = 0; i < m.id.length; i++) {
    if (m.id[i] !== 1) continue;
    const x = m.pos[i * 3], y = m.pos[i * 3 + 1], z = m.pos[i * 3 + 2];
    if (Math.abs(x - t21[0]) < 0.003 && Math.abs(y - t21[1]) < 0.003 && z > 0.04) zs = Math.max(zs, z);
  }
  assert.ok(zs > 0, 'skin found by the tip');
  assert.ok(t21[2] > zs, `the tusk’s tip out past the skin: ${t21[2].toFixed(4)} > ${zs.toFixed(4)}`);
  assert.ok(t21[1] > FC.MY, 'up past the mouth’s line');
  // classes kept in the uniforms
  assert.equal(TEETH_CLASSES[Math.floor(O.TE[21 * 4] / 8)], 'tusk');
});

test('the uniforms: a slot’s state, class, colour, filling and chip as the state texture (packTeethState), its place in uTP; the arch and gum', () => {
  for (const id of [BASE_TEETH, 'anatomy/teeth/pirate', 'anatomy/teeth/ogre', 'anatomy/teeth/vampire', 'anatomy/teeth/old']) {
    const S = resolveTeethSet(id), P = packTeethState(S), U = teethUniforms(S);
    for (let k = 0; k < 32; k++) {
      assert.equal(U.TE[k * 4], P[k * 4], `${id} ${k}: state + 8 class`);
      assert.equal(U.TE[k * 4 + 1], P[k * 4 + 1], `${id} ${k}: colour`);
      assert.equal(U.TE[k * 4 + 3], P[k * 4 + 3], `${id} ${k}: filling + chip`);
      const L = teethLayout(S).slots[k];
      assert.ok(Math.abs(U.TP[k * 4] - L.cx) < 1e-6 && Math.abs(U.TP[k * 4 + 1] - L.W) < 1e-6 && Math.abs(U.TP[k * 4 + 2] - L.L) < 1e-6);
      assert.equal(U.TP[k * 4 + 1] === 0, S.slots[k].state === 'missing', `${id} ${k}: folded iff missing`);
    }
    assert.ok(U.TE.length === TC.NTE * 4 && U.TP.length === TC.NTP * 4);
    assert.ok(Math.abs(U.TE[136] - S.wear) < 1e-6 && U.TE[137] === parseInt(S.gum.colour.slice(1), 16) && Math.abs(U.TE[138] - S.gum.recede) < 1e-6);
  }
  // the fade kept when the set changes; a face's own over the set: its missing teeth (the strip's), its shade, its gap
  const U = teethUniforms(null);
  U.TE[TEETH_SHOW] = 0.4;
  teethUniforms(resolveTeethSet('anatomy/teeth/pirate'), { missing: [0, 9], shade: 1 }, U.TE, U.TP);
  assert.ok(Math.abs(U.TE[TEETH_SHOW] - 0.4) < 1e-6);
  assert.equal(U.TP[3 * 4 + 1], 0, 'the strip’s 0: slot 3');
  assert.equal(U.TP[12 * 4 + 1], 0, 'the strip’s 9: slot 12');
  assert.notEqual(U.TE[0 * 4 + 1], 0xbda271, 'the slider’s shade over the set’s');
  // the material's uniforms: their sizes, the GLSL's arrays as long
  assert.deepEqual(TEETH_UNIFORMS, { uTE: TC.NTE, uTP: TC.NTP });
  assert.ok(GARMENT_VERT_DECL.includes(`uTE[${TC.NTE}]`) && GARMENT_VERT_DECL.includes(`uTP[${TC.NTP}]`) && GARMENT_VERT_DECL.includes('vec3 teethP('));
  assert.ok(FACE_VERT.includes('teethP(aUV.x,aUV.y)') && FACE_VERT.includes('uTE[33].w'));
  assert.ok(GARMENT_FRAG.includes('discard') && GARMENT_FRAG.includes('vUV.x>1.5') && GARMENT_FRAG_FN.includes('vec3 rgb24('));
  for (const s of [TEETH_VERT_DECL, TEETH_FRAG_SURF, FACE_VERT]) assert.ok(!/NaN|undefined/.test(s));
});

test('the rows follow the skull and the jaw: the upper teeth and gum still, the lower turned about the hinge; the sculpt’s teeth size on them', () => {
  const m = head();
  const U = uni('anatomy/teeth/ogre');
  const P0 = posed(m, pose({ ...U, jaw: 0 })), P1 = posed(m, pose({ ...U, jaw: 1 }));
  let up = 0, low = 0;
  for (let i = 0; i < m.id.length; i++) {
    if (m.id[i] !== FID.teeth || !isTeethPart(m.uv[i * 2])) continue;
    const a = [P0[i * 3], P0[i * 3 + 1], P0[i * 3 + 2]], b = [P1[i * 3], P1[i * 3 + 1], P1[i * 3 + 2]];
    if (teethRow(m.uv[i * 2 + 1]) === 0) {
      assert.ok(Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) < 1e-9);
      up++;
    } else {
      // (turned about the hinge's axis (x through J) by the jaw's angle: its distance to the axis kept, x kept)
      const r0 = Math.hypot(a[1] - FC.J[1], a[2] - FC.J[2]), r1 = Math.hypot(b[1] - FC.J[1], b[2] - FC.J[2]);
      assert.ok(Math.abs(r0 - r1) < 1e-7 && Math.abs(a[0] - b[0]) < 1e-9);
      const ang = Math.atan2(b[2] - FC.J[2], b[1] - FC.J[1]) - Math.atan2(a[2] - FC.J[2], a[1] - FC.J[1]);
      assert.ok(Math.abs(ang - FC.JAW) < 1e-5 || r0 < 1e-6, `turned by the jaw: ${ang}`);
      low++;
    }
  }
  assert.ok(up > 500 && low > 500);
  // the sculpt's teeth size (uFX[6].z, X[26]) scales the teeth as it scales the strip
  const X = new Float32Array(56);
  X[26] = 1;
  const k = 8, i = [...Array(m.id.length).keys()].find((q) => m.id[q] === FID.teeth && Math.abs(m.uv[q * 2] - 5.5) < 1e-3 && Math.abs(m.uv[q * 2 + 1] - (8 + 2 * k + 1)) < 1e-3);
  const a = deformHead([m.pos[i * 3], m.pos[i * 3 + 1], m.pos[i * 3 + 2]], FID.teeth, [m.uv[i * 2], m.uv[i * 2 + 1]], pose(U), [], null);
  const b = deformHead([m.pos[i * 3], m.pos[i * 3 + 1], m.pos[i * 3 + 2]], FID.teeth, [m.uv[i * 2], m.uv[i * 2 + 1]], pose(U), [], X);
  assert.ok(b[1] < a[1] - 0.001, 'larger teeth: the upper edge lower');
});

test('the tier’s ladder: the teeth close up at the close rung on ultra, high and medium (figureLadder.teeth); the strip elsewhere', () => {
  for (const q of QUALITY_LEVELS) {
    const L = { ...QUALITY_PRESETS[q] };
    const T = peopleTier(L);
    assert.equal(rungAllows(RUNG.CLOSE, T, L).teeth, q === 'low' || q === 'lowest' ? 0 : 1, q);
    assert.equal(rungAllows(RUNG.NEAR, T, L).teeth, 0);
    assert.equal(rungAllows(RUNG.FIGURE, T, L).teeth, 0);
  }
});

// (the browser check, 2026-12-23: the ogre's lower gum stood out of his chin (a dark lens under the lower lip), and the teeth hid
// behind the lips with the jaw open)
const PICK = 0.0015;
/** The skin's front (the furthest forward skin vertex, posed) round a point: a grid of PICK cells. */
const skinFront = (m, P) => {
  const G = new Map(), key = (x, y) => `${Math.round(x / PICK)},${Math.round(y / PICK)}`;
  for (let i = 0; i < m.id.length; i++) {
    if ((m.id[i] !== 1 && m.id[i] !== 2) || m.uv[i * 2] > 1.001 || P[i * 3 + 2] < 0.03) continue; // (the skin; not a lip's rim into the mouth)
    const k = key(P[i * 3], P[i * 3 + 1]);
    G.set(k, Math.max(G.get(k) ?? -1, P[i * 3 + 2]));
  }
  return (x, y) => {
    let z = -1;
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) z = Math.max(z, G.get(`${Math.round(x / PICK) + a},${Math.round(y / PICK) + b}`) ?? -1);
    return z;
  };
};

test('the teeth and gums stay inside the head (1 mm behind the skin) at rest and with the jaw open, every set; a tusk’s tip out; the mouth’s inside inside', () => {
  const m = head();
  for (const id of [null, 'anatomy/teeth/pirate', 'anatomy/teeth/old', 'anatomy/teeth/gap-toothed', 'anatomy/teeth/vampire', 'anatomy/teeth/ogre'])
    for (const jaw of [0, 0.8, 1]) {
      const U = uni(id);
      const P = posed(m, pose({ ...U, jaw }));
      const front = skinFront(m, P);
      let worst = -1, at = null;
      for (let i = 0; i < m.id.length; i++) {
        if (m.id[i] !== FID.teeth || !isTeethPart(m.uv[i * 2])) continue;
        const ux = m.uv[i * 2], uy = m.uv[i * 2 + 1];
        if (ux > 3.5) {
          // (a tusk's crown is meant to stand out past the lips: its root and neck not)
          const k = Math.floor((uy - 8) / 2 + 1e-4), t = uy - 8 - 2 * k;
          if (Math.floor(U.TE[k * 4] / 8) === TEETH_CLASSES.indexOf('tusk') && (t > 0.3 || ux > 5.25)) continue;
        }
        const z = front(P[i * 3], P[i * 3 + 1]);
        if (z > 0 && P[i * 3 + 2] - z > worst) (worst = P[i * 3 + 2] - z), (at = [ux, uy, P[i * 3], P[i * 3 + 1]]);
      }
      assert.ok(worst < -0.001, `${id ?? 'human'} jaw ${jaw}: a tooth or gum ${(worst * 1000).toFixed(2)} mm from the skin's front at ${at}`);
    }
  // the mouth's inside (not the tongue) behind the skin's front, the jaw shut and open
  for (const jaw of [0, 0.8, 1]) {
    const P = posed(m, pose({ jaw }));
    const front = skinFront(m, P);
    for (let i = 0; i < m.id.length; i++) {
      if (m.id[i] !== FID.mouth || m.uv[i * 2 + 1] > 2.5) continue;
      const z = front(P[i * 3], P[i * 3 + 1]);
      if (z > 0) assert.ok(P[i * 3 + 2] < z - 0.0005, `the inside at jaw ${jaw}: ${P[i * 3 + 2]} vs the skin's ${z}`);
    }
  }
  // a tusk only by its crown: the ogre's tip still out (the test above)
  const O = uni('anatomy/teeth/ogre'), P0 = posed(m, pose({ ...O, jaw: 0 }));
  const t21 = tip(21, O);
  assert.ok(t21[2] > skinFront(m, P0)(t21[0], t21[1]), 'the tusk out past the skin');
});

test('the teeth show in an open mouth: the upper incisors’ edge 3 mm under the upper lip’s edge, the lower incisors’ at the lower lip’s top', () => {
  const m = head();
  const U = uni(null);
  for (const jaw of [0.4, 0.8]) {
    const P = posed(m, pose({ ...U, jaw }));
    // the lips' edges by the middle (|x| < 3 mm): the lowest of the upper lip's skin and the highest of the lower lip's (by their
    // place at rest: above or below the mouth's line), the lips' rims into the mouth not counted
    let upLow = 1, loTop = -1;
    for (let i = 0; i < m.id.length; i++) {
      if ((m.id[i] !== 1 && m.id[i] !== 2) || m.uv[i * 2] > 1.001 || Math.abs(P[i * 3]) > 0.003 || P[i * 3 + 2] < 0.07) continue;
      if (m.pos[i * 3 + 1] >= FC.MY) upLow = Math.min(upLow, P[i * 3 + 1]);
      else loTop = Math.max(loTop, P[i * 3 + 1]);
    }
    const ed = (k) => {
      const i = [...Array(m.id.length).keys()].find((q) => m.id[q] === FID.teeth && Math.abs(m.uv[q * 2] - 5.5) < 1e-3 && Math.abs(m.uv[q * 2 + 1] - (8 + 2 * k + 1)) < 1e-3);
      return P[i * 3 + 1];
    };
    const up = Math.max(ed(7), ed(8)), lo = Math.min(ed(23), ed(24));
    console.log(`# jaw ${jaw}: the upper incisors' edge ${((upLow - up) * 1000).toFixed(1)} mm under the upper lip, the lower ones' ${((lo - loTop) * 1000).toFixed(1)} mm over the lower lip`);
    assert.ok(upLow - up >= 0.003, `jaw ${jaw}: the upper edge ${((upLow - up) * 1000).toFixed(1)} mm under the upper lip`);
    assert.ok(lo > loTop - 0.0015, `jaw ${jaw}: the lower edge ${((lo - loTop) * 1000).toFixed(1)} mm from the lower lip's top`);
  }
});

test('the ogre’s tusks stand up out of his lower jaw by the mouth’s corners, in front of the lips (shut) or in the open mouth: 10 mm and more seen', () => {
  const m = head();
  const O = uni('anatomy/teeth/ogre');
  for (const k of [21, 26])
    for (const jaw of [0, 0.8]) {
      const p = pose({ ...O, jaw });
      const P = posed(m, p);
      const front = skinFront(m, P);
      // (its axis from its root to its tip, as the shader places it (the cap's maths along t), the jaw turned)
      const ax = Array.from({ length: 41 }, (_, s) => deformHead([0, 0, 0], FID.teeth, [5.5, 8 + 2 * k + s / 40], p, []));
      // (seen: in front of the skin, or where there is none: the open mouth)
      const seen = ax.map((q) => q[2] > front(q[0], q[1]) + 0.0005);
      let len = 0;
      for (let s = 1; s < ax.length; s++) if (seen[s] && seen[s - 1]) len += Math.hypot(ax[s][0] - ax[s - 1][0], ax[s][1] - ax[s - 1][1], ax[s][2] - ax[s - 1][2]);
      const tp = ax.at(-1);
      console.log(`# the tusk ${k} at jaw ${jaw}: ${(len * 1000).toFixed(1)} mm seen, its tip at x ${(tp[0] * 1000).toFixed(1)} y ${((tp[1] - FC.MY) * 1000).toFixed(1)} (over the mouth's line) mm`);
      assert.ok(len > 0.01, `tusk ${k} jaw ${jaw}: ${(len * 1000).toFixed(1)} mm seen`);
      assert.ok(Math.abs(tp[0]) > 0.5 * FC.MW && Math.abs(tp[0]) < FC.MW, `by the mouth's corner, not on the cheek: x ${tp[0]}`);
      assert.ok(Math.sign(tp[0]) === (k < 24 ? -1 : 1));
      if (jaw === 0) {
        assert.ok(tp[1] > FC.MY + 0.005, 'shut: up over the mouth’s line');
        assert.ok(tp[2] > front(tp[0], tp[1]) + 0.001, 'shut: its tip in front of the upper lip');
      }
    }
});

test('the mouth’s inside reads dark red at the front, not black (its colour, its occlusion by depth), near black at the back', () => {
  const m = head();
  // its occlusion in the mesh: by its depth at rest
  let fr = 0, bk = 1;
  for (let i = 0; i < m.id.length; i++) {
    if (m.id[i] !== FID.mouth || m.uv[i * 2 + 1] > 2.5) continue;
    assert.ok(Math.abs(m.ao[i] - mouthAO(m.pos[i * 3 + 2])) < 1e-6);
    fr = Math.max(fr, m.ao[i]);
    bk = Math.min(bk, m.ao[i]);
  }
  assert.ok(fr > 0.75 && bk < 0.35, `its occlusion ${bk}..${fr}`);
  // the fragment's colour (garment.js mouthInside: GARMENT_FRAG's id 21) under the sky's light on the face's front (1)
  const zf = MOUTH_AO.z[1], F = mouthInside(zf, -1, mouthAO(zf)), B = mouthInside(0.06, 0, mouthAO(0.06));
  console.log(`# the mouth's inside: front ${F.radiance.map((v) => v.toFixed(3))}, back ${B.radiance.map((v) => v.toFixed(4))} (linear)`);
  assert.ok(F.radiance[0] > 0.08, `the front's red: ${F.radiance[0]}`);
  assert.ok(F.radiance[0] > 3 * F.radiance[1], 'red, not grey');
  assert.ok(B.radiance[0] < 0.1 * F.radiance[0], 'darker to the back');
  // (its emission alone: a little, so it does not glow in the dark)
  assert.ok(F.emissive[0] < 0.02);
  // the GLSL with the same numbers
  const g = GARMENT_FRAG.slice(GARMENT_FRAG.indexOf('else if(id==21)'));
  for (const v of [MOUTH_IN.back, MOUTH_IN.front, MOUTH_IN.floor, MOUTH_IN.em, ...MOUTH_IN.z, ...MOUTH_IN.rgb]) assert.ok(g.slice(0, 400).includes(String(v)), `${v} in the shader`);
});
