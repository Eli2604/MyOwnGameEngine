// The woman-in-a-dress run's third pass (FEAT-495, WP-SCRIPTRUN3): her arms' widths read from the picture's skin class and
// fitted (sim/measure.js, then slimmer flesh), a woman's muscles soft at rest, the bodice held over her bust between its
// vertices (no skin through it), calm hands nearer her sides in a gown with the wrist's twist shared by the forearm, the
// hairline's short hair its roots' colour, a long soft wave along a wavy style's locks, sandals of thin straps over her skin.
// Code-drawn pictures and made-up numbers only (objects/gownPicture.js): no real person.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import * as C from '../src/sim/clothPattern.js';
import * as S from '../src/objects/pictureSubject.js';
import { gownPicture } from '../src/objects/gownPicture.js';
import { SEG_CLASS } from '../src/objects/photoSegment.js';
import { drapeGarment, bodyDistance, growOf, chordOut, coverOfDrapes } from '../src/sim/clothDrape.js';
import { sexBody, setMuscle, SEX_BODIES } from '../src/sim/bodyDesign.js';
import { tipAtLength } from '../src/operator/hairBuild.js';
import * as R from '../src/operator/rig.js';
import GARMENTS from '../src/files/rules/garments.json' with { type: 'json' };
import HAIR from '../src/files/rules/hairStyles.json' with { type: 'json' };

const A = S.SUBJECT_RULES.person.arms;

test('her arms\' widths: read across each arm on the skin class, at the upper arm\'s and the wrist\'s places', () => {
  const { px, pose } = gownPicture({ style: { top: 'halter', silhouette: 'fitted', length: 'floor' } });
  const P = S.posePoints(pose, px.w, px.h);
  assert.equal(S.armWidths(px, P, 460, 1.75), null, 'no classes: not read');
  // (a picture's classes drawn by hand: clothes everywhere, each arm's bone a band of skin, wide hw pixels each way)
  const cls = new Uint8Array(px.w * px.h).fill(SEG_CLASS.clothes);
  const band = (a, b, hw) => {
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    for (let y = 0; y < px.h; y++) for (let x = 0; x < px.w; x++) {
      const t = ((x - a[0]) * (b[0] - a[0]) + (y - a[1]) * (b[1] - a[1])) / (L * L);
      if (t < 0 || t > 1) continue;
      const d = Math.abs((x - a[0]) * (b[1] - a[1]) - (y - a[1]) * (b[0] - a[0])) / L;
      if (d <= hw) cls[y * px.w + x] = SEG_CLASS.bodySkin;
    }
  };
  const up = 6, fore = 4;
  for (const s of ['L', 'R']) band(P['shoulder' + s], P['elbow' + s], up), band(P['elbow' + s], P['wrist' + s], fore);
  const W = S.armWidths({ ...px, seg: { w: px.w, h: px.h, cls } }, P, 460, 1.75);
  assert.ok(W, 'read');
  const perM = 460 / 1.75;
  // (the run across the bone, square to it: about 2 hw + 1 pixels)
  assert.ok(Math.abs(W.upperArm * perM - (2 * up + 1)) <= 1.5, `upper arm ${W.upperArm} m`);
  assert.ok(Math.abs(W.wrist * perM - (2 * fore + 1)) <= 1.5, `wrist ${W.wrist} m`);
});

test('her arms fitted: the bones first, then slimmer flesh; the forearm never past the upper arm', () => {
  // (a stand-in measure: widths in cm linear in the bones' widths and the arms' fat and muscle)
  const measure = (B) => {
    const fat = B.layers?.fat?.arms ?? 1, mu = B.layers?.muscle?.biceps?.v ?? 0;
    return { upperArm: 6.6 * (B.upperArmW ?? 1) * (0.8 + 0.2 * fat) * (1 + 0.1 * mu), wrist: 4.6 * (B.foreArmW ?? 1) * (0.9 + 0.1 * fat) };
  };
  const body = sexBody('female');
  // (a thin upper arm, the wrist read wide: the wrist's target held to wristMax of the upper arm's)
  const f = S.fitArms(body, { upperArm: 0.045, wrist: 0.044 }, measure);
  assert.equal(f.photo.wrist, Math.round(A.wristMax * 4.5 * 10) / 10);
  assert.ok(f.after.upperArm < f.before.upperArm, JSON.stringify(f));
  assert.ok(f.slim > 0, 'the bones at their least: her arms\' flesh slimmed');
  assert.ok((f.body.foreArmW ?? 1) <= A.foreMax * (f.body.upperArmW ?? 1) + 1e-3, `foreArmW ${f.body.foreArmW} upperArmW ${f.body.upperArmW}`);
  for (const k of A.muscles) assert.ok(f.body.layers.muscle[k].v >= Math.min(body.layers.muscle[k].v, A.vMin) - 1e-3, `${k} not below vMin`);
  // (an arm the picture's width already: left as it is)
  const same = S.fitArms(body, { upperArm: measure(body).upperArm / 100, wrist: measure(body).wrist / 100 }, measure);
  assert.equal(same.slim, 0);
});

test('a woman\'s muscles soft at rest: her definition × her sex\'s def; a man\'s as before', () => {
  assert.ok(SEX_BODIES.female.def > 0 && SEX_BODIES.female.def < 1);
  const w = setMuscle(sexBody('female'), 0.5), m = setMuscle(sexBody('male'), 0.5);
  assert.ok(Math.abs(w.layers.muscle.biceps.d - m.layers.muscle.biceps.d * SEX_BODIES.female.def) < 0.01, `${w.layers.muscle.biceps.d} vs ${m.layers.muscle.biceps.d}`);
});

test('the bodice over her bust: no body under its top edge between its vertices (chordOut), the skin never through it', () => {
  const L = { ...sexBody('female').layers, fat: { ...sexBody('female').layers.fat, chest: 2.4 } };
  const g = C.normalizeGarment(C.styledGarment('gown', { top: 'halter', silhouette: 'fitted', length: 'floor' }));
  const D = drapeGarment(g, { L });
  assert.ok(D, 'draped');
  const grow = growOf(L), W = GARMENTS.gown.chord.w;
  let n = 0, inside = 0, worst = 0;
  // (the front of the bodice, its still triangles from the waist up: each sampled between its corners)
  for (let t = 0; t < D.idx.length; t += 3) {
    const I = [D.idx[t], D.idx[t + 1], D.idx[t + 2]];
    if (I.some((i) => D.live?.[i] > 0)) continue;
    const P = I.map((i) => [D.pos[i * 3], D.pos[i * 3 + 1], D.pos[i * 3 + 2]]);
    if (P.some((q) => q[1] < 1.0 || q[2] < 0)) continue;
    for (const w of W) {
      const p = [0, 1, 2].map((k) => P[0][k] * w[0] + P[1][k] * w[1] + P[2][k] * w[2]);
      const d = bodyDistance(p, grow);
      n++;
      if (d < 0) (inside++, (worst = Math.max(worst, -d)));
    }
  }
  assert.ok(n > 200, `${n} samples`);
  assert.equal(inside, 0, `${inside} of ${n} samples under her skin, the worst ${(worst * 1000).toFixed(1)} mm`);
  // (chordOut alone: a flat triangle through a ball pushed out until its middle clears it)
  const ball = (p, nrm) => {
    const r = Math.hypot(p[0], p[1], p[2]) || 1;
    for (let k = 0; k < 3; k++) nrm[k] = p[k] / r;
    return r - 1;
  };
  const pos = new Float32Array([-0.5, -0.5, 0.99, 0.5, -0.5, 0.99, 0, 0.6, 0.99]);
  assert.ok([0, 3, 6].every((i) => ball([pos[i], pos[i + 1], pos[i + 2]], [0, 0, 0]) > 0), 'the corners outside');
  assert.ok(ball([0, -0.133, 0.99], [0, 0, 0]) < 0, 'its middle inside');
  const pushed = chordOut([0, 1, 2], pos, null, ball, [0, 0, 1], { min: 0.0025, passes: 20, w: W });
  assert.ok(pushed > 0);
  for (const w of W) {
    const p = [0, 1, 2].map((k) => pos[k] * w[0] + pos[3 + k] * w[1] + pos[6 + k] * w[2]);
    assert.ok(ball(p, [0, 0, 0]) >= 0, `sample ${w} inside`);
  }
});

test('strappy sandals: a thin sole under the foot, the straps on the skin, her foot\'s skin never cut under them', () => {
  const ST = GARMENTS.gown.heels.straps;
  assert.ok(ST.bands.length >= 3 && ST.off < 0.003 && ST.soleOff < 0.008, JSON.stringify(ST));
  const plain = C.normalizeGarment({ t: 'sandals', heel: 0.09 }), strap = C.normalizeGarment({ t: 'sandals', heel: 0.09, straps: 1 });
  const a = drapeGarment(plain), b = drapeGarment(strap);
  // (its sole: faces looking down under the foot)
  let down = 0;
  for (let t = 0; t < b.idx.length; t += 3) {
    const [p, q, r] = [0, 1, 2].map((k) => [0, 1, 2].map((j) => b.pos[3 * b.idx[t + k] + j]));
    const u = q.map((v, j) => v - p[j]), w = r.map((v, j) => v - p[j]);
    const ny = u[2] * w[0] - u[0] * w[2], l = Math.hypot(u[1] * w[2] - u[2] * w[1], ny, u[0] * w[1] - u[1] * w[0]);
    if (l > 0 && ny / l < -0.7) down++;
  }
  assert.ok(down > 20, `${down} faces under the foot`);
  const feet = (g, D) => coverOfDrapes([{ g, D }]).feet ?? 0;
  assert.ok(feet(plain, a) > 0, 'a closed shoe hides the foot\'s skin');
  assert.equal(feet(strap, b), 0, 'the straps hide none of it');
});

test('the hairline\'s short hair its roots\' colour: a short hair ends as far towards the long hair\'s tip as it is long of it', () => {
  const root = [0.2, 0.14, 0.08], tip = [0.8, 0.7, 0.5];
  assert.deepEqual(tipAtLength(root, tip, 0.5, 0.5), tip);
  assert.deepEqual(tipAtLength(root, tip, 0.6, 0.5), tip);
  const t = tipAtLength(root, tip, 0.03, 0.5);
  for (let k = 0; k < 3; k++) assert.ok(Math.abs(t[k] - (root[k] + (tip[k] - root[k]) * 0.06)) < 1e-9);
  assert.deepEqual(tipAtLength(root, null, 0.03, 0.5), root);
});

test('a long soft wave: the wavy style waved along its locks as wholes, slow enough to be drawn smooth; not the curly ones', () => {
  const SW = HAIR.softWave, wavy = HAIR.styles.longWavy.cards, curly = HAIR.styles.curly?.cards;
  assert.ok(wavy.curl.amp >= SW.styleAmp && wavy.curl.wave < SW.maxWave, 'longWavy waved');
  if (curly?.curl) assert.ok(!(curly.curl.amp >= SW.styleAmp && curly.curl.wave < SW.maxWave), 'the corkscrew not');
  assert.ok(!(HAIR.styles.long?.cards?.curl?.amp >= SW.styleAmp), 'straight long hair not');
  // (at least ~7 of the guide's points a wave: else drawn as a zigzag)
  const seg = HAIR.styles.longWavy.groom.len * (1 + wavy.lenJitter);
  assert.ok(SW.wavelength >= (7 * seg) / wavy.segs, `${SW.wavelength} m over ${wavy.segs} segments`);
  assert.ok(SW.amp <= 0.03 && SW.amp > 0);
});

test('calm hands in a gown: nearer her sides, the wrist\'s twist shared with the forearm, the wrist a little bent', () => {
  const H = R.CALM_HANDS;
  assert.ok(H.near < H.l[0] && H.near > 0.2, 'nearer the sides than the plain calm rest (the pirate\'s stays at l, r)');
  assert.ok(R.LABELS.gownIdle && R.operatorClips().gownIdle, 'its own rest clip');
  const at = (tw, al) => {
    const p = R.pose0();
    Object.assign(p, { sling: 1, lG: 0, rG: 0, lH: 0, rH: 0, lW: 1, rW: 1, lTW: [H.near, H.l[1], H.l[2]], rTW: [-H.near, H.r[1], H.r[2]], lPole: H.lPole, rPole: H.rPole, lAl: al, rAl: al, lTw: tw, rTw: tw });
    return R.solve(p);
  };
  const twistOf = (out, s) => {
    const ax = R.REST['hand' + s].clone().sub(R.REST['foreArm' + s]).normalize(), q = out['hand' + s];
    const tw = new THREE.Quaternion(ax.x * (ax.x * q.x + ax.y * q.y + ax.z * q.z), ax.y * (ax.x * q.x + ax.y * q.y + ax.z * q.z), ax.z * (ax.x * q.x + ax.y * q.y + ax.z * q.z), q.w).normalize();
    return 2 * Math.acos(Math.min(1, Math.abs(tw.w)));
  };
  const whole = at(0, 1), shared = at(H.twist, 1);
  for (const s of ['L', 'R']) {
    assert.ok(twistOf(shared, s) < twistOf(whole, s) * (1 - H.twist) + 0.02, `${s}: ${twistOf(shared, s)} vs ${twistOf(whole, s)}`);
    // (the hand where it was: the forearm's turn and the hand's together the same)
    const h0 = whole['upperArm' + s].clone().multiply(whole['foreArm' + s]).multiply(whole['hand' + s]);
    const h1 = shared['upperArm' + s].clone().multiply(shared['foreArm' + s]).multiply(shared['hand' + s]);
    assert.ok(Math.abs(Math.abs(h0.dot(h1)) - 1) < 1e-5, `${s}: the hand turned the same`);
  }
  assert.ok(H.align > 0.5 && H.align <= 1);
});
