import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { FC, FID, FACE_VERT, deformHead, mouthY, tonguePoint, tongueLift, TONGUE_LIP, mouthNormal } from '../src/operator/faceRig.js';
import { SC } from '../src/operator/sculpt.js';
import { BI } from '../src/operator/rig.js';
import { cheekJiggle, JIGGLE_VERT } from '../src/operator/jiggleShader.js';
import { wrinkleMasks, wrinkleWeights, WRINKLE_GLSL } from '../src/operator/faceWrinkles.js';
import { packTongue, resolveTongueSet } from '../src/people/body/tongueSet.js';
import { TC, TONGUE_TE } from '../src/operator/faceTeeth.js';
import { EXPRESSIONS } from '../src/operator/faceAnim.js';
import {
  parseIctHead, setIctHead, IctHead, ictShape, ictCoeffs, ictIrregular, irregularOf, ictTongue, ictTongueMove, ictMouthAO, ICT_MOUTH_AO,
  headToFigure, bodyProfile, fitNeckToBody, skinEndOf, earQuiet, NECK_FOOT, HEAD, LASH,
} from '../src/operator/ictHead.js';

// WP-FACE (round 31): the faults the user found on human.html's ICT head, each measured: FEAT-283 (nose and ears moving, the
// lashes floating, the lower ones mascara), FEAT-285 (the head put on the body), FEAT-286 (the tongue through the lower
// lip, the mouth black inside), FEAT-287 (the wrinkles over the eyes, still), FEAT-288 (hoot: the lips out, their colour
// not), FEAT-290 (the forehead's lines too much, the head too perfect).

const DIR = new URL('../public/library/objects/anatomy/heads/ict-face/', import.meta.url);
const META = JSON.parse(readFileSync(new URL('head.json', DIR), 'utf8'));
const BIN = readFileSync(new URL('head.bin', DIR));
const D = setIctHead(parseIctHead(META, BIN.buffer.slice(BIN.byteOffset, BIN.byteOffset + BIN.byteLength)));
const L = D.landmarks;
const SRC = (f) => readFileSync(new URL('../src/operator/' + f, import.meta.url), 'utf8');
const part = (name) => D.parts.find((p) => p.name === name);
const F0 = SC.P.H;
/** A figure-space position to the head's frame (sculpt.js P.H). */
const toH = (p, i) => {
  const x = p[i * 3] - F0.o[0], y = p[i * 3 + 1] - F0.o[1], z = p[i * 3 + 2] - F0.o[2];
  return [x * F0.x[0] + y * F0.x[1] + z * F0.x[2], x * F0.y[0] + y * F0.y[1] + z * F0.y[2], x * F0.z[0] + y * F0.z[1] + z * F0.z[2]];
};
/** faceAnim.js EXPRESSIONS' named pose → FaceAnim's arrays. */
const poseOf = (e) => ({
  A: [e.jaw ?? 0, e.lid ?? 0, e.lid ?? 0, e.wide ?? 0],
  B: [e.browIn ?? 0, e.browOut ?? 0, e.corner ?? 0, e.lipUp ?? 0],
  G: [0, 0, e.squint ?? 0, 1],
  T: [0, 0, e.funnel ?? 0, e.press ?? 0],
  R: [0, 0, 0, 0],
});
const REST = { A: [0, 0, 0, 0], B: [0, 0, 0, 0], G: [0, 0, 0, 0], T: [0, 0, 0, 0], R: [0, 0, 0, 0] };

test('FEAT-283: the nose and the ears all but still at rest and in a face; the lashes rooted on the lid, the strips gone', () => {
  // the ears: the shapes' pull on them cut to HEAD.earMove (the scans moved them up to 0.75 mm in surprise, 2 mm in a smile)
  // (the ears: where earQuiet has its least; its fringe, the jaw's angle under the lobe, moves with the jaw)
  const P = D.pos, ear = (i) => earQuiet(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]) < HEAD.earMove + 0.05;
  let raw = 0, now = 0;
  for (const e of D.exprs)
    for (let j = 0; j < e.idx.length; j++) {
      const i = e.idx[j];
      if (i >= D.meta.n || !ear(i)) continue;
      const k = earQuiet(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]), m = Math.hypot(e.d[j * 3], e.d[j * 3 + 1], e.d[j * 3 + 2]);
      now = Math.max(now, m);
      raw = Math.max(raw, m / k);
    }
  console.log(`# the ears' most movement in a shape: ${(raw * 1000).toFixed(2)} mm before, ${(now * 1000).toFixed(2)} mm now`);
  assert.ok(raw > 0.0015 && now <= raw * (HEAD.earMove + 0.05) && now < 0.0007, 'the ears quieted');
  // in a face (each expression) and at rest: the nose tip and the ears
  const H = new IctHead(D, { BI });
  const p = H.geometry.getAttribute('position').array, p0 = H.P0;
  const earV = [];
  for (let i = 0; i < part('face').s + part('face').c; i += 7) if (ear(i)) earV.push(i);
  assert.ok(earV.length > 20);
  const move = (i) => Math.hypot(p[i * 3] - p0[i * 3], p[i * 3 + 1] - p0[i * 3 + 1], p[i * 3 + 2] - p0[i * 3 + 2]);
  H.pose(REST);
  assert.equal(move(L.noseTip), 0, 'the nose at rest');
  const out = [];
  for (const [name, e] of Object.entries(EXPRESSIONS)) {
    if (name === 'neutral') continue;
    H.pose(poseOf(e));
    const earMax = Math.max(...earV.map(move));
    out.push(`${name} nose ${(move(L.noseTip) * 1000).toFixed(2)} ear ${(earMax * 1000).toFixed(2)}`);
    assert.ok(earMax < 0.0006, `${name}: the ears move ${(earMax * 1000).toFixed(2)} mm`);
    assert.ok(move(L.noseTip) < 0.0035, `${name}: the nose tip moves ${(move(L.noseTip) * 1000).toFixed(2)} mm`);
  }
  console.log('# ' + out.join(' · '));
  H.dispose();
  // the cheeks' jiggle (jiggleShader.js uJig[7]) on the cheeks, by the head's frame: not on the nose or the ears (it lay
  // in bind space, the head turned in it: the nose tip and one ear in its band)
  const hp = (i) => [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]];
  assert.ok(cheekJiggle([0.045, -0.025, 0.08]) > 0.9 && cheekJiggle([-0.045, -0.025, 0.08]) > 0.9, 'on the cheeks');
  assert.equal(cheekJiggle(hp(L.noseTip)), 0, 'not on the nose');
  for (const i of earV) assert.equal(cheekJiggle(hp(i)), 0, 'not on the ears');
  assert.ok(JIGGLE_VERT.includes('fHead?jDome('), 'the shader\'s the same');
  // the lashes: each card's root on the lid's skin (it was up to 9 mm off it: the strips' band), the strips not drawn
  const cards = part('lashCards'), skin = part('face');
  let worst = 0;
  for (let v = cards.s; v < cards.s + cards.c; v += 2 * (LASH.segs + 1)) {
    const r = [(P[v * 3] + P[v * 3 + 3]) / 2, (P[v * 3 + 1] + P[v * 3 + 4]) / 2, (P[v * 3 + 2] + P[v * 3 + 5]) / 2];
    let best = Infinity;
    for (let i = skin.s; i < skin.s + skin.c; i++) best = Math.min(best, (P[i * 3] - r[0]) ** 2 + (P[i * 3 + 1] - r[1]) ** 2 + (P[i * 3 + 2] - r[2]) ** 2);
    worst = Math.max(worst, Math.sqrt(best));
  }
  console.log(`# the lashes' roots: at most ${(worst * 1000).toFixed(2)} mm from the lid's skin`);
  assert.ok(worst < 0.0005, 'rooted on the lid');
  const strips = D.parts.filter((q) => q.name === 'lashL' || q.name === 'lashR');
  const inStrip = (v) => strips.some((q) => v >= q.s && v < q.s + q.c);
  for (let t = 0; t < D.idx.length; t += 3) assert.ok(!(inStrip(D.idx[t]) && inStrip(D.idx[t + 1]) && inStrip(D.idx[t + 2])), 'no strip drawn');
  assert.equal(cards.c, 2 * (LASH.upper + LASH.lower) * 2 * (LASH.segs + 1), 'both eyes\' cards');
  assert.ok(LASH.lowerLen < LASH.upperLen * 0.6 && LASH.lowerWidth < LASH.width, 'the lower lashes finer and shorter');
});

test('FEAT-285: the neck meets the body\'s top round it: no stand behind, no gap', () => {
  const body = SC.polygonize('personBare', null, 0.006);
  const keep = (i) => body.lb[i] !== 3 && body.lb[i] !== 4;
  const prof = bodyProfile(body.pos, { keep });
  const se = skinEndOf(D), top = NECK_FOOT.top, yr = top - HEAD.neckRim;
  const P0 = headToFigure(ictShape(D, ictCoeffs(D)), D.n);
  const fit = (blend) => {
    const P = P0.slice(), keepB = HEAD.neckBlend, keepS = HEAD.neckSlope;
    HEAD.neckBlend = blend;
    // (as it was: no blend, and none of FEAT-307's limit on the neck's flare over the top)
    if (blend < 1e-6) HEAD.neckSlope = Infinity;
    try {
      fitNeckToBody(P, se, prof);
    } finally {
      HEAD.neckBlend = keepB;
      HEAD.neckSlope = keepS;
    }
    // just over the body's top (2.5 cm): how far the neck stands out past the body's rim, behind and all round; how far in
    let back = 0, all = 0, inside = 0, moved = 0;
    for (let i = 0; i < se; i++) {
      const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2];
      if (y <= top || y > top + 0.025) continue;
      // (the rim as the fit reads it, FEAT-495 WP-SCRIPTRUN4: smooth, between its rows and its bins' middles; by the nearest
      // bin alone it is a saw-tooth, and the neck's foot fitted to it was one)
      const rr = prof.near(yr, x, z);
      if (rr < 0) continue;
      const o = Math.hypot(x, z) - rr;
      all = Math.max(all, o);
      if (z < 0) back = Math.max(back, o);
      if (Math.abs(P[i * 3] - P0[i * 3]) + Math.abs(P[i * 3 + 2] - P0[i * 3 + 2]) > 1e-7) (moved++), (inside = Math.max(inside, -(o + NECK_FOOT.inset)));
    }
    return { back, all, inside, moved };
  };
  const before = fit(1e-9), after = fit(HEAD.neckBlend);
  console.log(`# past the body's rim over its top: behind ${(before.back * 100).toFixed(1)} → ${(after.back * 100).toFixed(1)} cm, all round ${(before.all * 100).toFixed(1)} → ${(after.all * 100).toFixed(1)} cm; ${after.moved} vertices pulled in, none past the rim (less its inset) by more than ${(after.inside * 1000).toFixed(2)} mm`);
  assert.ok(before.back > 0.02, 'the stand it was');
  assert.ok(after.back < 0.01 && after.all < 0.01, 'no stand');
  assert.ok(after.moved > 50 && after.inside < 0.0001, 'no gap: the neck pulled to the rim, not into the body');
});

/** The sculpted head's tongue out under its lower lip: how far the lip's top stands over the tongue's middle line (m). */
function sculptedThrough(set, jaw) {
  const m = (sculptedThrough.m ??= SC.polygonize('faceBare', null, 0.0025)), n = m.pos.length / 3;
  const TE = new Float32Array(TC.NTE * 4);
  if (set) packTongue(resolveTongueSet(set), TE, TONGUE_TE);
  const pose = { A: [jaw, 0, 0, 0], B: [0, 0, 0, 0], G: [0, 0, 0, 1], T: [0, 1, 0, 0], R: [0, 0, 0, 0], TE };
  const lip = new Map();
  for (let i = 0; i < n; i++) {
    const p = [m.pos[i * 3], m.pos[i * 3 + 1], m.pos[i * 3 + 2]];
    if (m.id[i] !== 1 || p[1] >= mouthY(p[0]) - 1e-5 || Math.abs(p[0]) >= 0.006 || p[2] <= 0.07 || p[1] <= FC.MY - 0.03) continue;
    const q = deformHead(p, 1, [m.uv[i * 2], m.uv[i * 2 + 1]], pose, []), b = Math.round(q[2] / 0.001);
    lip.set(b, Math.max(lip.get(b) ?? -9, q[1]));
  }
  let pen = 0;
  for (let k = 0; k <= 200; k++) {
    const v = k / 200, q = deformHead(tonguePoint(0, v, false), FID.mouth, [0, 5 + v], pose, []), ly = lip.get(Math.round(q[2] / 0.001));
    if (ly !== undefined) pen = Math.max(pen, ly - q[1]);
  }
  return pen;
}

test('FEAT-286: the tongue out over the lower lip, not through it (the sculpted head and the ICT head); the mouth lit inside', () => {
  // the sculpted head (the far rungs, and where the ICT files are not read): its tongue lifted over the lip
  const lift = TONGUE_LIP.lift, rows = [];
  for (const set of [null, 'snake', 'dragon']) {
    TONGUE_LIP.lift = 0;
    let before;
    try {
      before = sculptedThrough(set, 0.6);
    } finally {
      TONGUE_LIP.lift = lift;
    }
    const after = sculptedThrough(set, 0.6);
    rows.push(`${set ?? 'human'} ${(before * 1000).toFixed(1)} → ${(after * 1000).toFixed(1)} mm`);
    assert.ok(before > 0.002 && after <= 0.0002, `${set}: through the lip ${(after * 1000).toFixed(2)} mm`);
  }
  console.log('# the sculpted tongue through the lower lip: ' + rows.join(' · '));
  assert.ok(FACE_VERT.includes('h.y+=min(op,1.)*'), 'the shader lifts it the same');
  assert.equal(tongueLift(0.05, [0, 1]), 0, 'not inside the mouth');
  // the ICT head: it had no tongue of its own to put out; now its tongue, kept over the lip as its mesh has it
  const t = ictTongue(D);
  assert.ok(t.idx.length > 500 && t.lip.length > 100, `${t.idx.length} tongue vertices, ${t.lip.length} of the lip`);
  const H = new IctHead(D, { BI }), p = H.geometry.getAttribute('position').array;
  const through = () => {
    let pen = 0;
    const T = t.idx.map((i) => toH(p, i));
    for (const i of t.lip) {
      const l = toH(p, i);
      if (Math.abs(l[0]) > 0.015) continue;
      for (let j = 0; j < T.length; j++) if (t.m[j] > 0.5 && Math.abs(T[j][0] - l[0]) < 0.002 && Math.abs(T[j][2] - l[2]) < 0.002) pen = Math.max(pen, l[1] - T[j][1]);
    }
    return pen;
  };
  const out = [];
  for (const set of [null, 'snake', 'dragon']) {
    const S = set ? new Float32Array(8) : null;
    if (S) packTongue(resolveTongueSet(set), S, 0);
    for (const jaw of [0.3, 0.8]) {
      H.pose({ ...REST, A: [jaw, 0, 0, 0], T: [0, 1, 0, 0] }, S);
      let tip = -9;
      for (const i of t.idx) tip = Math.max(tip, toH(p, i)[2]);
      const pen = through();
      out.push(`${set ?? 'human'} jaw ${jaw}: tip z ${tip.toFixed(3)}, through ${(pen * 1000).toFixed(2)} mm`);
      assert.ok(tip > 0.105, 'out of the mouth');
      assert.ok(pen < 0.0002, 'not through the lip');
    }
  }
  console.log('# ' + out.join(' · '));
  // its move alone (not kept over the lip) went through: the clearance does it
  let raw = 0;
  const d = [0, 0, 0];
  H.pose(REST);
  for (let j = 0; j < t.idx.length; j++) {
    ictTongueMove(D, j, [0, 1, 0, 0], null, null, d);
    if (D.pos[t.idx[j] * 3 + 2] + d[2] > 0.1) raw++;
  }
  assert.ok(raw > 0, 'its move reaches the lip');
  // back at rest: the mesh exactly as built
  for (let i = 0; i < p.length; i++) assert.equal(p[i], H.P0[i]);
  H.dispose();
  // the inside lit: the ICT mouth's occlusion by depth (it was dark all through: black but the tongue and teeth), the
  // sculpted mouth's normals turned towards the opening
  assert.ok(ictMouthAO(0.02) >= ICT_MOUTH_AO.back && ictMouthAO(0.11) > 0.8, 'its back dim, its front lit');
  assert.ok(ictMouthAO(0.06, true) >= ictMouthAO(0.06), 'the teeth lighter');
  const nn = mouthNormal([0, -1, 0]);
  assert.ok(nn[2] > 0.4, 'an inside wall faces the opening more');
  assert.ok(FACE_VERT.includes('if(fid==21||fid==22)fn=normalize(mix(fn,vec3(0.,0.,1.),'), 'the shader the same');
});

test('FEAT-287, FEAT-290: the wrinkles off the eyes and lids, each by its expression; the forehead faint at rest', () => {
  // off the eyes and the lids: every eyeball vertex, and every vertex a blink moves 1 mm or more
  const P = D.pos, m = {};
  const lid = new Set();
  const squinted = new Set();
  for (const k of ['eyeBlink_L', 'eyeBlink_R', 'eyeWide_L', 'eyeWide_R', 'eyeSquint_L', 'eyeSquint_R']) {
    const into = k.startsWith('eyeSquint') ? squinted : lid;
    const e = D.exprs[D.byName[k]];
    // (the skin's (the source's lash strips are not drawn: ictLashes))
    for (let j = 0; j < e.idx.length; j++) if (Math.hypot(e.d[j * 3], e.d[j * 3 + 1], e.d[j * 3 + 2]) > 0.001 && e.idx[j] < part('face').c) into.add(e.idx[j]);
  }
  for (const name of ['eyeL', 'eyeR']) for (let i = part(name).s; i < part(name).s + part(name).c; i++) lid.add(i);
  assert.ok(lid.size > 500);
  let most = 0;
  for (const i of lid) {
    wrinkleMasks([P[i * 3], P[i * 3 + 1], P[i * 3 + 2]], m);
    most = Math.max(most, m.fore, m.crow, m.naso, m.frown);
  }
  // (the squint's skin: the lower lid and round the eye's outer corner, the crow's feet's own edge: faint there)
  let sq = 0;
  for (const i of squinted) {
    if (lid.has(i)) continue;
    wrinkleMasks([P[i * 3], P[i * 3 + 1], P[i * 3 + 2]], m);
    sq = Math.max(sq, m.fore, m.crow, m.naso, m.frown);
  }
  console.log(`# the wrinkles' masks on ${lid.size} eye and lid vertices: at most ${most.toFixed(3)}; on the squint's skin round them ${sq.toFixed(3)}`);
  // (at most the crow's feet's faint edge at the lids' outer corner: a 0.6 % darker skin at their strongest)
  assert.ok(most < 0.04, 'off the eyes and lids');
  assert.ok(sq < 0.06, 'faint at the eye\'s corner');
  // each where it belongs: the forehead's lines, the crow's feet, the folds
  const fore = Math.max(...Array.from({ length: 40 }, (_, k) => wrinkleMasks([0.01, 0.058 + k * 0.0009, 0.09]).fore));
  const crow = Math.max(...Array.from({ length: 40 }, (_, k) => wrinkleMasks([0.058, 0.0 + k * 0.0009, 0.05]).crow));
  assert.ok(fore > 0.9 && crow > 0.5, 'on the forehead and beside the eyes');
  // their weights follow the expressions
  const w0 = wrinkleWeights([0, 0, 0, 0], [0, 0, 0, 0], 0.4), w = (B, G = [0, 0, 0, 0]) => wrinkleWeights(B, G, 0.4);
  assert.ok(w([1, 1, 0, 0]).fore > 3 * w0.fore, 'the brows up: the forehead');
  assert.ok(w([0, 0, 1, 0]).crow > 3 * w0.crow && w([0, 0, 0, 0], [0, 0, 1, 0]).crow > 3 * w0.crow, 'a smile, a squint: the crow\'s feet');
  assert.ok(w([0, 0, 1, 0]).naso > 2 * w0.naso && w([0, 0, 0, 1]).naso > w0.naso, 'a smile, the lip up: the folds');
  assert.ok(w([-1, 0, 0, 0]).frown > 0.5 && w0.frown < 0.1, 'the brows down: the frown');
  // the forehead at rest faint (FEAT-290: "the wrinkels at the forehead are too much"; it was the age's whole weight)
  assert.ok(wrinkleWeights([0, 0, 0, 0], [0, 0, 0, 0], 1).fore <= 0.25, 'an old man\'s forehead at rest a quarter of it');
  // the shader the same, on the skin at rest (the ICT head's aRest)
  assert.ok(SRC('garment.js').includes('${WRINKLE_GLSL}') && WRINKLE_GLSL.includes('wFo'), 'skinSurf paints them');
  // (WP-FACEFOLDS: the pose's and the shapes' weights per side worked out on the CPU, faceWrinkles.js foldWeights, into uWrk)
  assert.ok(WRINKLE_GLSL.includes('uWrk[0]') && WRINKLE_GLSL.includes('uWrk[2]') && !WRINKLE_GLSL.includes('uFB'), 'weighted by the expression, each side its own');
});

test('FEAT-288: the lips\' colour on the lips as they move (hoot, joy): the ICT skin painted at its rest place', () => {
  const H = new IctHead(D, { BI }), g = H.geometry, p = g.getAttribute('position').array, R = g.getAttribute('aRest')?.array;
  assert.ok(R, 'its rest place on the mesh');
  assert.deepEqual(Array.from(R.subarray(0, 300)), Array.from(H.P0.subarray(0, 300)));
  // garment.js skinSurf's lip mask (the sliders at 0), on a head-local point
  const lipMask = (h) => {
    const yy = h[1] + 0.0528, q = [(h[0] * 0.93) / 0.0215, yy / (yy > 0 ? 0.0064 : 0.0082)], l = Math.hypot(...q);
    return (h[2] >= 0.07 ? 1 : 0) * (1 - Math.min(1, Math.max(0, (l - 0.8) / 0.2)));
  };
  const lips = [];
  for (let i = 0; i < part('face').c; i++) if (lipMask(toH(R, i)) > 0.9) lips.push(i);
  assert.ok(lips.length > 50, `${lips.length} lip vertices`);
  for (const name of ['hoot', 'joy']) {
    H.pose(poseOf(EXPRESSIONS[name]));
    let moved = 0, lost = 0, kept = 0;
    for (const i of lips) {
      moved = Math.max(moved, Math.hypot(p[i * 3] - R[i * 3], p[i * 3 + 1] - R[i * 3 + 1], p[i * 3 + 2] - R[i * 3 + 2]));
      if (lipMask(toH(p, i)) < 0.5) lost++;
      if (lipMask(toH(R, i)) > 0.9) kept++;
    }
    console.log(`# ${name}: the lips move ${(moved * 1000).toFixed(1)} mm; painted where they are now ${lips.length - lost} of ${lips.length} kept their colour (before), at rest ${kept} (now)`);
    assert.ok(moved > 0.003, 'the lips move');
    assert.ok(lost > lips.length * 0.1, 'painted by the posed place the colour stayed behind');
    assert.equal(kept, lips.length);
  }
  assert.equal(g.getAttribute('aG').array[0], 3.25);
  H.dispose();
  // the program paints the ICT head (aG.x 3.25) at aRest
  assert.ok(SRC('shader.js').includes('vObj=aG.x>3.1&&aG.x<3.5?aRest:position;'), 'the shader paints it at rest');
});

test('FEAT-290: the head a person\'s: two seeds two heads, not mirror-symmetric; none: the plain one', () => {
  const se = skinEndOf(D), H0 = ictShape(D, ictCoeffs(D));
  // each skin vertex's mirror (x → -x) on the plain head, by a 2 mm grid
  const cell = 0.002, grid = new Map(), K = (x, y, z) => `${Math.round(x / cell)},${Math.round(y / cell)},${Math.round(z / cell)}`;
  for (let i = 0; i < se; i += 3) grid.set(K(H0[i * 3], H0[i * 3 + 1], H0[i * 3 + 2]), i);
  const pairs = [];
  for (let i = 0; i < se; i += 3) {
    if (Math.abs(H0[i * 3]) < 0.005) continue;
    const j = grid.get(K(-H0[i * 3], H0[i * 3 + 1], H0[i * 3 + 2]));
    if (j !== undefined && Math.hypot(H0[i * 3] + H0[j * 3], H0[i * 3 + 1] - H0[j * 3 + 1], H0[i * 3 + 2] - H0[j * 3 + 2]) < 0.0004) pairs.push([i, j]);
  }
  assert.ok(pairs.length > 300, `${pairs.length} mirrored pairs`);
  const asym = (H) => {
    let s = 0, mx = 0;
    for (const [i, j] of pairs) {
      const a = Math.hypot(H[i * 3] + H[j * 3], H[i * 3 + 1] - H[j * 3 + 1], H[i * 3 + 2] - H[j * 3 + 2]) - Math.hypot(H0[i * 3] + H0[j * 3], H0[i * 3 + 1] - H0[j * 3 + 1], H0[i * 3 + 2] - H0[j * 3 + 2]);
      s += Math.abs(a);
      mx = Math.max(mx, Math.abs(a));
    }
    return [s / pairs.length, mx];
  };
  const seeds = ['Ann', 'Bob'].map((s) => irregularOf({ seed: s }));
  assert.ok(seeds[0] !== seeds[1] && seeds.every((v) => v > 0), `two heads: ${seeds}`);
  assert.equal(irregularOf({}), 0, 'no seed: the plain head');
  const [A, B] = seeds.map((v) => ictIrregular(D, H0.slice(), v));
  let diff = 0;
  for (let i = 0; i < se * 3; i++) diff = Math.max(diff, Math.abs(A[i] - B[i]));
  const [ma, xa] = asym(A);
  console.log(`# two seeds' heads up to ${(diff * 1000).toFixed(1)} mm apart; out of mirror ${(ma * 1000).toFixed(2)} mm mean, ${(xa * 1000).toFixed(1)} mm most (the plain head 0)`);
  assert.ok(diff > 0.002, 'they differ');
  assert.ok(ma > 0.0002 && xa > 0.0015, 'not mirror-symmetric');
  // the eyes' and the mouth's parts left where they were (the skin round them not moved: no crack)
  const E = [0.031, 0.017, 0.0765];
  let nearEye = 0;
  for (let i = 0; i < se; i++) {
    const x = H0[i * 3], y = H0[i * 3 + 1], z = H0[i * 3 + 2];
    if (Math.min(Math.hypot(x - E[0], y - E[1], z - E[2]), Math.hypot(x + E[0], y - E[1], z - E[2])) < 0.02) nearEye = Math.max(nearEye, Math.hypot(A[i * 3] - x, A[i * 3 + 1] - y, A[i * 3 + 2] - z));
  }
  assert.ok(nearEye < 0.0001, `round the eyes ${(nearEye * 1000).toFixed(2)} mm`);
  for (let i = se; i < D.n; i += 11) assert.equal(A[i * 3], H0[i * 3], 'the inner parts not moved');
});
