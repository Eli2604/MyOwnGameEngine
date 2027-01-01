// The woman-in-a-dress run's fourth pass (FEAT-495, WP-SCRIPTRUN4): a slim arm smooth (its slimming an envelope along the
// arm, not each muscle's belly taken away: no ridges, no lump at the elbow), the wrist one skin (the hand's heel drawn
// onto the forearm's line, the skin going from the forearm's to the hand's across the wrist), calm hands in a gown with
// their fingers gently curled and together, the neck's foot fitted to the body's outline read smooth (no saw-tooth ring),
// the halter's cord tied at her nape with its two ends hanging down her back.
// Code-drawn shapes and made-up numbers only: no real person.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import * as C from '../src/sim/clothPattern.js';
import { drapeGarment, bodyDistance, growOf } from '../src/sim/clothDrape.js';
import { sexBody } from '../src/sim/bodyDesign.js';
import * as BL from '../src/sim/bodyLayers.js';
import { bodyProfile, fitNeckToBody, NECK_FOOT } from '../src/operator/ictHead.js';
import { bakeSurface, meshNormals, NECK_SEAM, NECK_SEAM_R } from '../src/sim/bodySculpt.js';
import GARMENTS from '../src/files/rules/garments.json' with { type: 'json' };
import SCULPT from '../src/files/rules/bodySculpt.json' with { type: 'json' };

const ctx = new Proxy({}, { get: () => () => ({ addColorStop() {} }) });
globalThis.document ??= { createElement: () => ({ getContext: () => ctx }) };
const R = await import('../src/operator/rig.js');
const { basisOf } = await import('../src/operator/sculptLayers.js');
const FD = await import('../src/operator/figureDetail.js');
const AN = await R.loadAnatAssets({ lod: 'game', sync: true });
// (a made-up slim woman's arms: every arm muscle and the arms' fat well under the average)
const SLIM = BL.normalizeLayers({ muscle: { deltoids: { v: -0.6, d: 0.14 }, biceps: { v: -0.55, d: 0.14 }, triceps: { v: -0.55, d: 0.14 }, forearms: { v: -0.55, d: 0.14 } }, fat: { total: 0.14, arms: 0.5 } });

/** The layers' move along her left arm (the bare body's, bind space): mean per 5 % of its length (t) and 12 sectors round it. */
function armField(envelope) {
  const M = basisOf(AN[0]), P = M.base, G = M.aG, NCH = BL.NCH, V = BL.surfaceValues(SLIM);
  const S = R.REST.upperArmL, E = R.REST.foreArmL, W = R.REST.handL, w = new Float32Array(NCH), sum = new Map();
  for (let i = 0; i < P.length / 3; i++) {
    if (Math.round(G[i * 2]) !== 1 || P[i * 3] <= 0) continue;
    const t = G[i * 2 + 1];
    if (t < 0.2 || t > 1.8) continue;
    for (let c = 0; c < NCH; c++) w[c] = M.W[i * NCH + c] / 255;
    // (as before the envelope: its shares none, each muscle's and the fat's slimming its own)
    if (!envelope) for (const k of BL.ENV_KEYS) w[BL.CHANNELS.indexOf(k)] = 0;
    const d = BL.surfaceOffset(w, V);
    const a = t > 1 ? E : S, b = t > 1 ? W : E, u = b.clone().sub(a).normalize();
    const p = new THREE.Vector3(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]).sub(a), al = p.dot(u);
    p.addScaledVector(u, -al);
    const ref = new THREE.Vector3(0, 1, 0).addScaledVector(u, -u.y).normalize(), oth = u.clone().cross(ref);
    const sec = Math.floor((Math.atan2(p.dot(oth), p.dot(ref)) / (2 * Math.PI) + 1) * 12) % 12;
    const k = Math.round(t / 0.05) * 12 + sec, e = sum.get(k) ?? [0, 0];
    (e[0] += d), e[1]++, sum.set(k, e);
  }
  const at = (b, c) => { const e = sum.get(b * 12 + c); return e ? e[0] / e[1] : NaN; };
  let bend = 0, ring = 0;
  for (let b = 5; b <= 35; b++) {
    const r = Array.from({ length: 12 }, (_, c) => at(b, c)).filter((x) => x === x);
    ring = Math.max(ring, Math.max(...r) - Math.min(...r));
    for (let c = 0; c < 12; c++) {
      const x = at(b - 1, c) - 2 * at(b, c) + at(b + 1, c);
      if (x === x) bend = Math.max(bend, Math.abs(x));
    }
  }
  return { bend, ring };
}

test('a slim arm smooth: its slimming an envelope along it, no muscle\'s belly cut in (ridges) nor its end at the elbow (a lump)', () => {
  const E = SCULPT.surface.envelope;
  assert.ok(E.upper.fall[0] < 1 && E.fore.rise[1] > 1, 'the upper arm\'s and the forearm\'s envelopes meet over the elbow');
  const V = BL.surfaceValues(SLIM);
  assert.ok(V.env[0] < 0 && V.env[1] < 0, 'slimmer: the envelope in');
  const avg = BL.surfaceValues(BL.normalizeLayers(null));
  assert.ok(!avg || avg.env.every((x) => x === 0), 'the average arm: none');
  const before = armField(false), now = armField(true);
  console.log(`# along the arm's lines: the most bend ${(before.bend * 1000).toFixed(2)} → ${(now.bend * 1000).toFixed(2)} mm per 5 % squared; round it ${(before.ring * 1000).toFixed(1)} → ${(now.ring * 1000).toFixed(1)} mm`);
  assert.ok(now.bend < 0.002, `smooth along its lines: ${(now.bend * 1000).toFixed(2)} mm`);
  assert.ok(now.ring < 0.005, `even round it: ${(now.ring * 1000).toFixed(1)} mm`);
  assert.ok(before.bend > 2 * now.bend && before.ring > 2 * now.ring, 'smoother than each muscle slimmed alone');
});

test('the wrist one skin: the hands\' heel inside the forearm, the skin the forearm\'s behind the wrist and the hand\'s past it', () => {
  const T = R.SKIN_SEAM;
  assert.ok(T.wrist > 0 && T.tuckLen > 0 && T.tuckKeep < 1);
  for (const s of ['L', 'R']) {
    const c = R.REST['hand' + s], a = c.clone().sub(R.REST['foreArm' + s]).normalize();
    const f = new THREE.Vector3(...R.CALM_HANDS.fingers[s]).normalize(), u = f.addScaledVector(a, -f.dot(a)).normalize(), w = a.clone().cross(u);
    const span = (g, keep, al0) => {
      const P = g.attributes.position.array, out = [9, -9, 9, -9];
      for (let i = 0; i < P.length / 3; i++) {
        if (Math.sign(P[i * 3]) !== (s === 'L' ? 1 : -1) || !keep(i)) continue;
        const d = new THREE.Vector3(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]).sub(c), al = d.dot(a);
        if (Math.abs(al - al0) > 0.005) continue;
        const x = d.dot(u), y = d.dot(w);
        if (Math.hypot(x, y) > 0.07) continue;
        (out[0] = Math.min(out[0], x)), (out[1] = Math.max(out[1], x)), (out[2] = Math.min(out[2], y)), (out[3] = Math.max(out[3], y));
      }
      return out;
    };
    for (const al of [-0.06, -0.045]) {
      const arm = span(AN[0], (i) => Math.round(AN[0].attributes.aG.array[i * 2]) === 1, al), hand = span(AN[3], () => true, al);
      assert.ok(hand[0] >= arm[0] && hand[1] <= arm[1] && hand[2] >= arm[2] && hand[3] <= arm[3], `${s} ${al}: the heel ${hand.map((x) => x.toFixed(3))} inside the forearm ${arm.map((x) => x.toFixed(3))}`);
    }
    // (its skin: the forearm's 7 cm up the forearm, the hand's 6 cm on into the palm, shared between)
    const g = AN[3], P = g.attributes.position.array, SI = g.attributes.skinIndex, SW = g.attributes.skinWeight;
    const hb = R.BI['hand' + s], share = (i) => [0, 1, 2, 3].reduce((x, k) => x + (SI.getComponent(i, k) === hb ? SW.getComponent(i, k) : 0), 0);
    let back = 1, on = 0, mid = 0;
    for (let i = 0; i < P.length / 3; i++) {
      if (Math.sign(P[i * 3]) !== (s === 'L' ? 1 : -1)) continue;
      const al = new THREE.Vector3(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]).sub(c).dot(a), h = share(i);
      if (al < -0.07) back = Math.min(back, 1 - h);
      if (h > 0.05 && h < 0.95) mid++;
      if (al > 0.06) on = Math.max(on, 1 - h);
    }
    assert.ok(back > 0.98, `${s}: behind the wrist the forearm's`);
    assert.ok(on < 0.01, `${s}: in the palm the hand's`);
    assert.ok(mid > 50, `${s}: shared across the wrist (${mid})`);
  }
});

test('calm hands in a gown: by her thighs, the fingers gently curled and together (her rig\'s pose calm); the pirate\'s calm rest as it was', async () => {
  const H = R.CALM_HANDS;
  assert.ok(H.near > 0.2 && H.near < H.l[0], 'nearer her sides than the plain calm rest');
  assert.ok(H.align > 0.5 && H.align <= 1);
  const rig = FD.humanDetailRig(), calm = rig.poses.calm, relaxed = rig.poses.relaxed;
  assert.ok(calm, 'the rig\'s calm pose');
  // (gently: each finger curled less than the relaxed hand's and more than straight; together: no spread)
  for (const d of ['index', 'middle', 'ring', 'little']) {
    const c = calm.curl[d], r = relaxed?.curl?.[d] ?? relaxed?.curl?.finger;
    assert.ok(c.every((x) => x > 0.05 && x < 0.5), `${d}: ${c}`);
    if (r) assert.ok(c.reduce((a, b) => a + b) <= r.reduce((a, b) => a + b) + 1e-9, `${d}: no more curled than relaxed`);
  }
  assert.ok(!calm.spread || Object.values(calm.spread).every((x) => Math.abs(x) < 0.05), 'fingers together');
  const A0 = await R.loadOperatorAssets({ lod: 'game', sync: true });
  const f = new R.OperatorFigure({ ...A0, person: [AN[0], A0.person[1], AN[2], AN[3]] }, { zones: false, loadout: 'unarmed' });
  f.calm = true;
  f.autoDetail = false;
  f.weapon = 'none';
  f.play('gownIdle', { force: true, fade: 0 });
  f.update(1 / 30);
  assert.equal(FD.handPoseOf(f, 'L'), 'calm');
  assert.equal(FD.handPoseOf(f, 'R'), 'calm');
  f.play('calmIdle', { force: true, fade: 0 });
  f.update(1 / 30);
  assert.equal(FD.handPoseOf(f, 'L'), 'relaxed', 'the plain calm rest (the pirate\'s) as before');
});

test('the neck\'s foot fitted to the body\'s outline read smooth: no saw-tooth ring where it goes into the body', () => {
  // (a made-up body's top: an oval trunk, wider across than through, its neck narrowing up to the foot's top)
  const pts = [];
  for (let y = 1.36; y <= 1.53; y += 0.0025)
    for (let k = 0; k < 360; k += 2) {
      const a = (k * Math.PI) / 180, r = 0.055 + 0.03 * Math.max(0, 1.47 - y) / 0.11 + 0.012 * Math.cos(2 * a);
      pts.push(r * Math.sin(a), y, r * Math.cos(a));
    }
  const prof = bodyProfile(new Float32Array(pts));
  // (the head's skin round its foot: rings 1 mm apart, 1° round, all outside the body)
  const P = [], n0 = 360;
  for (let y = 1.4; y <= NECK_FOOT.top - 0.001; y += 0.001) for (let k = 0; k < n0; k++) P.push(0.12 * Math.sin((k * Math.PI) / 180), y, 0.12 * Math.cos((k * Math.PI) / 180));
  const F = new Float32Array(P);
  fitNeckToBody(F, F.length / 3, prof);
  const r = (i) => Math.hypot(F[i * 3], F[i * 3 + 2]);
  let round = 0, up = 0;
  const rows = F.length / 3 / n0;
  for (let j = 0; j < rows; j++)
    for (let k = 0; k < n0; k++) {
      const i = j * n0 + k;
      round = Math.max(round, Math.abs(r(i) - r(j * n0 + ((k + 1) % n0))));
      if (j + 1 < rows) up = Math.max(up, Math.abs(r(i) - r(i + n0)));
    }
  console.log(`# the fitted foot: at most ${(round * 1000).toFixed(2)} mm between neighbours 1° apart, ${(up * 1000).toFixed(2)} mm 1 mm apart up it`);
  assert.ok(round < 0.0008, 'no step round it');
  assert.ok(up < 0.0012, 'no step up it');
  // (the body's own layers held round the neck's seam, eased out by the distance from its axis: a slim body's skin at the
  // seam's height, 2 mm apart outwards, never a step)
  assert.ok(NECK_SEAM_R[1] - NECK_SEAM_R[0] >= 0.03, 'eased over 3 cm or more');
  const V = BL.surfaceValues(BL.normalizeLayers({ muscle: { neck: { v: -0.6, d: 0.14 }, deltoids: { v: -0.6, d: 0.14 } }, fat: { total: 0.1 } }));
  const ch = BL.CHANNELS.indexOf('neck'), n = 60, base = new Float32Array(n * 3), nrm = new Float32Array(n * 3), W = new Uint8Array(n * BL.NCH);
  for (let i = 0; i < n; i++) {
    const r = 0.04 + i * 0.002;
    base.set([r, (NECK_SEAM[0] + NECK_SEAM[1]) / 2, 0.005], i * 3);
    nrm.set([1, 0, 0], i * 3);
    W[i * BL.NCH + ch] = 255;
  }
  const index = new Uint32Array([0, 1, 2]);
  const { layer } = bakeSurface({ base, nrm, index, W, meshN: meshNormals(base, index) }, V, null);
  let jump = 0;
  for (let i = 1; i < n; i++) jump = Math.max(jump, Math.abs(layer[i * 3] - layer[(i - 1) * 3]));
  assert.ok(Math.abs(layer[0]) < Math.abs(layer[(n - 1) * 3]), 'held by the neck, slimmer out past the seam');
  assert.ok(jump < 0.0008, `no step outwards: ${(jump * 1000).toFixed(2)} mm`);
});

test('the halter\'s cord tied at her nape: by the straps\' tops, on her neck, the knot behind and its two ends down her back', () => {
  const H = GARMENTS.gown.halter;
  const g = C.normalizeGarment(C.styledGarment('gown', { top: 'halter', silhouette: 'fitted', length: 'floor' }));
  const names = g.panels.map((p) => p.n);
  const cord = g.panels[names.indexOf('cord')], knot = g.panels[names.indexOf('knot')];
  assert.ok(cord && knot, names.join(', '));
  assert.ok(Math.abs(knot.at - Math.PI) < 1e-9 && knot.part === 'neck' && knot.pin.map((e) => knot.e[e]).includes('top') && knot.lift > 0, 'the knot at her nape, over the cord');
  assert.ok(H.knot.y >= H.cord.y - H.knot.h && H.knot.y <= H.cord.y + H.cord.h, 'the knot on the cord');
  assert.ok(C.sewn(g), 'sewn');
  const L = sexBody('female').layers, D = drapeGarment(g, { L });
  assert.ok(D, 'draped');
  const grow = growOf(L), pk = names.indexOf('knot'), pc = names.indexOf('cord');
  let top = -Infinity, low = Infinity, off = 0, behind = 0, n = 0, cordOff = 0;
  for (let i = 0; i < D.n; i++) {
    const p = [D.pos[i * 3], D.pos[i * 3 + 1], D.pos[i * 3 + 2]];
    if (D.panel[i] === pc) cordOff = Math.max(cordOff, bodyDistance(p, grow));
    if (D.panel[i] !== pk) continue;
    n++;
    (top = Math.max(top, p[1])), (low = Math.min(low, p[1])), (off = Math.max(off, bodyDistance(p, grow)));
    if (p[2] < 0) behind++;
  }
  console.log(`# the knot and its ends: ${n} vertices, ${((top - low) * 100).toFixed(1)} cm long down her back, at most ${(off * 1000).toFixed(1)} mm off her; the cord at most ${(cordOff * 1000).toFixed(1)} mm off her neck`);
  assert.ok(n >= 12 && behind === n, 'behind her');
  assert.ok(top - low > 0.1, 'its ends hanging down her back');
  assert.ok(off < 0.025, 'lying on her, not off her');
  assert.ok(cordOff < 0.02, 'the cord on her neck');
});
