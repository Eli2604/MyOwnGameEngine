import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { BI } from '../src/operator/rig.js';
import { parseIctHead, setIctHead, IctHead, NECK_FOOT } from '../src/operator/ictHead.js';
import { NECK_TURN, clampTurn, splitTurn, lookTurn, turnEuler, turnOf, neckDrives, neckPulls, neckShadeOf, neckUnpack, sculptNeckMove, neckCrease, trapMove } from '../src/sim/neckTurn.js';
import { NECK_GLSL_SIZE, NECK_VERT_DECL, NECK_HEAD_GLSL, NECK_TRAP_GLSL, NECK_CREASE_GLSL, NECK_CREASE_VERT } from '../src/operator/neckShade.js';
import { GARMENT_VERT_DECL, GARMENT_VERT_NORMAL, GARMENT_VERT, GARMENT_FRAG_FN, GARMENT_UNIFORMS } from '../src/operator/garment.js';
import { NeckBend } from '../src/operator/neckBend.js';

// FEAT-351 (WP-NECKTURN): the head turned on the neck: limits from the anatomy, the turn split between the neck and the
// head, a look's share for the head and neck (the eyes the rest), and the close head's neck answering (the
// sternocleidomastoid on the side turned from, folds on the side turned to and under the chin, the throat stretched, the
// Adam's apple moving), the seam with the body untouched.

const DIR = new URL('../public/library/objects/anatomy/heads/ict-face/', import.meta.url);
const META = JSON.parse(readFileSync(new URL('head.json', DIR), 'utf8'));
const BIN = readFileSync(new URL('head.bin', DIR));
const D = setIctHead(parseIctHead(META, BIN.buffer.slice(BIN.byteOffset, BIN.byteOffset + BIN.byteLength)));
const L = NECK_TURN.limits;

test('the rules: limits from the anatomy, the head\'s share, the look within them', () => {
  assert.ok(L.yaw > 1.2 && L.yaw < 1.6 && L.pitchUp > 0.8 && L.pitchUp < 1.3 && L.pitchDown > 0.7 && L.pitchDown < 1.1 && L.roll > 0.6 && L.roll < 0.9);
  for (const v of Object.values(NECK_TURN.headShare)) assert.ok(v > 0 && v < 1);
  const M = NECK_TURN.look.max;
  assert.ok(M.yaw <= L.yaw && M.up <= L.pitchUp && M.down <= L.pitchDown, 'a comfortable look, not the end of the range');
  assert.deepEqual(clampTurn([3, 3, -3]), [L.yaw, L.pitchUp, -L.roll]);
  assert.deepEqual(clampTurn([-3, -3, 3]), [-L.yaw, -L.pitchDown, L.roll]);
  const t = [0.9, -0.4, 0.3], S = splitTurn(t);
  for (let i = 0; i < 3; i++) assert.ok(Math.abs(S.neck[i] + S.head[i] - t[i]) < 1e-12);
  assert.ok(Math.abs(S.head[0]) < Math.abs(t[0]) && Math.abs(S.neck[2]) > Math.abs(S.head[2]), 'the neck tilts most');
  const [y, p] = lookTurn(2, 1.5);
  assert.equal(y, M.yaw);
  assert.equal(p, M.up);
  assert.ok(Math.abs(lookTurn(0.5, -0.2)[0] - NECK_TURN.look.share.yaw * 0.5) < 1e-12, 'the head a share, the eyes the rest');
});

test('turnEuler and turnOf: the same turn, its signs (yaw his left, pitch up, roll his left ear down)', () => {
  const q = new THREE.Quaternion(), e = new THREE.Euler();
  for (const t of [[0.5, 0.2, -0.3], [-1.2, -0.7, 0.6], [0, 0.9, 0], [0.01, 0, 0.7]]) {
    q.setFromEuler(e.set(...turnEuler(t), 'YXZ'));
    const back = turnOf(q.x, q.y, q.z, q.w);
    for (let i = 0; i < 3; i++) assert.ok(Math.abs(back[i] - t[i]) < 1e-6, `${t} → ${back}`);
  }
  const fwd = (t) => new THREE.Vector3(0, 0, 1).applyQuaternion(q.setFromEuler(e.set(...turnEuler(t), 'YXZ')));
  assert.ok(fwd([0.5, 0, 0]).x > 0.4, 'yaw +: his face to his left (+x)');
  assert.ok(fwd([0, 0.5, 0]).y > 0.4, 'pitch +: up');
  const up = new THREE.Vector3(0, 1, 0).applyQuaternion(q.setFromEuler(e.set(...turnEuler([0, 0, 0.5]), 'YXZ')));
  assert.ok(up.x > 0.4, 'roll +: the top of his head to his left');
});

test('the correctives: the muscle on the side turned from, the folds on the side turned to; looking up, down; the shape values scale them', () => {
  const D0 = neckDrives([L.yaw, 0, 0]);
  assert.equal(D0.yaw, 1);
  assert.equal(neckPulls([0, 0, 0]).length, 0, 'straight: nothing');
  const names = (t, vals) => {
    // (the pulls by their side: x of their middle)
    const Q = neckPulls(t, vals);
    return { Q, left: Q.filter((q) => q.c[0] > 0.01), right: Q.filter((q) => q.c[0] < -0.01), mid: Q.filter((q) => Math.abs(q.c[0]) <= 0.01) };
  };
  // turned to his left: the right sternocleidomastoid (a segment from behind the ear down to the sternum) stands out, the left folds
  const A = names([1, 0, 0]);
  assert.ok(A.right.some((q) => q.sg && q.mv[0] < 0), 'the right SCM out (to his right, -x)');
  assert.ok(A.left.some((q) => q.mv[0] < 0) && A.left.some((q) => q.mv[0] > 0), 'the left side folded: creases in, a roll out');
  assert.ok(A.mid.some((q) => q.mv[0] < 0) && !A.mid.some((q) => q.mv[0] > 0), 'the Adam\'s apple to the side turned from');
  const B = names([-1, 0, 0]);
  assert.ok(B.left.some((q) => q.sg && q.mv[0] > 0), 'turned to his right: the left SCM out');
  // looking up: the throat in and tight, the Adam's apple up and out
  const U = neckPulls([0, 0.9, 0]);
  assert.ok(U.some((q) => Math.abs(q.c[0]) < 1e-9 && q.mv[2] < 0 && q.c[2] > 0.04), 'the throat in');
  assert.ok(U.some((q) => Math.abs(q.c[1] + 0.136) < 1e-9 && q.mv[1] > 0 && q.mv[2] > 0), 'the apple up and out');
  // looking down: the skin under the chin folded
  const Dn = neckPulls([0, -0.8, 0]);
  assert.ok(Dn.some((q) => q.sg && q.mv[2] < 0 && q.c[1] > -0.12) && Dn.some((q) => !q.sg && q.mv[2] > 0), 'a crease in, the skin out');
  // the neck's muscles and the Adam's apple (sim/headShape.js) scale theirs
  const k = (vals) => neckPulls([1, 0, 0], vals).find((q) => q.sg && q.c[0] < 0).k;
  assert.ok(k({ neckMuscles: 1 }) > 1.5 * k({}), 'a muscular neck stands out more');
  const ka = (vals) => neckPulls([0, 0.9, 0], vals).find((q) => Math.abs(q.c[1] + 0.136) < 1e-9).k;
  assert.ok(ka({ adamsApple: 1 }) > 2 * ka({}));
});

test('the close head\'s neck: moved by the turn, none at the seam, the normals with it, back exactly at rest, kept through the face\'s shapes', () => {
  const h = new IctHead(D, { BI });
  const g = h.geometry, P = g.getAttribute('position').array, N = g.getAttribute('normal').array;
  const nb = (h.neckBend = new NeckBend(h));
  assert.ok(nb.count > 1000 && nb.count < 6000, `${nb.count} vertices`);
  const P0 = P.slice(), N0 = N.slice();
  const t0 = performance.now();
  assert.equal(nb.set([L.yaw, 0, 0], { neckMuscles: 1, adamsApple: 1 }), true);
  const ms = performance.now() - t0;
  console.log(`# the neck's correctives: ${nb.count} vertices, ${ms.toFixed(2)} ms`);
  assert.ok(ms < 40);
  // the seam: nothing at or below the neck's foot (it is skinned as the body: closed whatever the turn)
  let seamMoved = 0, maxMove = 0;
  for (let i = 0; i < D.n; i++) {
    const d = Math.hypot(P[i * 3] - P0[i * 3], P[i * 3 + 1] - P0[i * 3 + 1], P[i * 3 + 2] - P0[i * 3 + 2]);
    maxMove = Math.max(maxMove, d);
    if (P0[i * 3 + 1] <= NECK_FOOT.top + NECK_TURN.correct.region.seamGap && d > 0) seamMoved++;
  }
  assert.equal(seamMoved, 0, 'the seam untouched');
  assert.ok(maxMove > 0.002 && maxMove < 0.01, `a few millimetres (${maxMove.toFixed(4)} m)`);
  // turned to his left: his right side's neck (x < 0, below the ear, at the side) out to his right
  let out = 0, inn = 0;
  for (let j = 0; j < nb.count; j++) {
    const i = nb.idx[j], x = h.H[i * 3], y = h.H[i * 3 + 1];
    if (y < -0.07 && y > -0.13 && x < -0.03) (nb.d[j * 3] < -1e-4 ? out++ : nb.d[j * 3] > 1e-4 ? inn++ : 0);
  }
  assert.ok(out > 3 * inn && out > 20, `the right SCM out: ${out} out, ${inn} in`);
  let nMoved = 0;
  for (let k = 0; k < N.length; k++) if (Math.abs(N[k] - N0[k]) > 1e-3) nMoved++;
  assert.ok(nMoved > 100, 'the normals follow');
  // a small change: not worked again
  assert.equal(nb.set([L.yaw - 0.001, 0, 0], { neckMuscles: 1, adamsApple: 1 }), false);
  // the face's shapes on it: mixed and back to rest, the neck's moves kept
  const moved = P.slice();
  const w = new Float32Array(D.exprs.length);
  w[0] = 0.8;
  h.mix(w);
  h.mix(new Float32Array(D.exprs.length));
  let drift = 0;
  for (let k = 0; k < P.length; k++) drift = Math.max(drift, Math.abs(P[k] - moved[k]));
  assert.ok(drift < 1e-6, `kept through the shapes' rest (${drift})`);
  // straight again: exactly the rest
  nb.set([0, 0, 0], {});
  let back = 0, backN = 0;
  for (let k = 0; k < P.length; k++) (back = Math.max(back, Math.abs(P[k] - P0[k]))), (backN = Math.max(backN, Math.abs(N[k] - N0[k])));
  assert.ok(back < 1e-6 && backN < 1e-5, `back at rest (${back}, ${backN})`);
  // the extremes: each way, never through the seam, never more than a centimetre
  for (const t of [[-L.yaw, 0, 0], [0, L.pitchUp, 0], [0, -L.pitchDown, 0], [0, 0, L.roll], [L.yaw, L.pitchUp, -L.roll]]) {
    nb.set(t, { neckMuscles: 1, adamsApple: 1 });
    for (let i = 0; i < D.n; i++) {
      const d = Math.hypot(P[i * 3] - P0[i * 3], P[i * 3 + 1] - P0[i * 3 + 1], P[i * 3 + 2] - P0[i * 3 + 2]);
      assert.ok(d < 0.012, `${t}: ${d}`);
      if (P0[i * 3 + 1] <= NECK_FOOT.top) assert.equal(d, 0, `${t}: the seam`);
    }
  }
  h.dispose();
});

test('a figure: the head turned and held (the Rig\'s sliders), split between the neck and the head, within the limits; let go', async () => {
  const { loadSailorAssets, OperatorFigure } = await import('../src/operator/rig.js');
  const doc = globalThis.document;
  const ctx = new Proxy({}, { get: () => () => ({ addColorStop() {} }) });
  globalThis.document ??= { createElement: () => ({ getContext: () => ctx }) };
  let S;
  try {
    S = await loadSailorAssets({ lod: 'low', sync: true });
  } finally {
    globalThis.document = doc;
  }
  const fig = new OperatorFigure(S, { zones: false, loadout: 'unarmed' });
  fig.play('idle', { fade: 0 });
  const run = (n) => {
    for (let i = 0; i < n; i++) (fig.update(1 / 60), fig.group.updateMatrixWorld(true));
  };
  run(10);
  const t0 = fig.headTurnNow();
  const nq0 = fig.bones.neck.quaternion.clone();
  fig.setHeadPose({ yaw: 3, pitch: 0.3, roll: -0.2 });
  assert.deepEqual(fig.headPose, [L.yaw, 0.3, -0.2], 'within the limits');
  run(150);
  const t1 = fig.headTurnNow();
  assert.ok(Math.abs(t1[0] - t0[0] - L.yaw) < 0.12, `yaw ${t1[0].toFixed(2)}`);
  assert.ok(Math.abs(t1[1] - t0[1] - 0.3) < 0.12 && Math.abs(t1[2] - t0[2] + 0.2) < 0.12, `pitch, roll ${t1[1].toFixed(2)} ${t1[2].toFixed(2)}`);
  assert.ok(fig.bones.neck.quaternion.angleTo(nq0) > 0.5, 'the neck turned too, not the head alone');
  // (his close ICT head, the data read above: its neck answering the turn)
  assert.ok(fig.ictHead, 'the ICT head close up');
  assert.ok(fig.ictHead.neckBend?.on && fig.ictHead.neckBend.turn[0] > 1, 'its neck answering');
  // (WP-NECK2: and in his own program, uFE.z, uFE.w: the yaw's drive, the pitch's and roll's)
  const U = neckUnpack(fig.face.E[2], fig.face.E[3]), D1 = neckDrives(t1);
  assert.ok(Math.abs(U.yaw - D1.yaw) < 1e-6 && Math.abs(U.pitch - (D1.pitchUp - D1.pitchDown)) < 2e-3 && Math.abs(U.roll - D1.roll) < 1e-3, JSON.stringify(U));
  fig.setHeadPose(null);
  assert.equal(fig.headPose, null);
  run(200);
  const t2 = fig.headTurnNow();
  assert.ok(Math.hypot(t2[0] - t0[0], t2[1] - t0[1], t2[2] - t0[2]) < 0.03, 'and back');
});

test('WP-NECK2: the neck in the figure\'s own program: the drives packed, the sculpted head\'s neck, the creases, the trapezius', () => {
  // (the drives: in uFE.z, uFE.w and back; the rest exactly 0, so none of it runs)
  assert.deepEqual(neckShadeOf([0, 0, 0]), [0, 0]);
  for (const t of [[0.7, -0.5, 0.3], [-1.2, 0.9, -0.6], [0.1, 0.02, -0.78], [0, -0.87, 0.78]]) {
    const D = neckDrives(t), U = neckUnpack(...neckShadeOf(t));
    assert.ok(Math.abs(U.yaw - D.yaw) < 1e-9 && Math.abs(U.pitch - (D.pitchUp - D.pitchDown)) <= 5e-4 && Math.abs(U.roll - D.roll) < 1e-6, JSON.stringify([t, U]));
    // (as float32, as the shader has it)
    const w = Math.fround(neckShadeOf(t)[1]), V = neckUnpack(0, w);
    assert.ok(Math.abs(V.roll - D.roll) < 3e-4 && Math.abs(V.pitch - (D.pitchUp - D.pitchDown)) <= 5e-4);
  }
  const N = (yaw, pitch, roll) => ({ yaw, pitch, roll });
  const S = NECK_TURN.shade.sculpted;
  // (a point on the sternocleidomastoid's line on his right side at the neck's middle; his left's the same mirrored)
  const scm = (sx, y) => {
    const t = (y - S.scm.y[0]) / (S.scm.y[1] - S.scm.y[0]), cx = S.scm.top[0] + (S.scm.foot[0] - S.scm.top[0]) * t, cz = S.scm.top[1] + (S.scm.foot[1] - S.scm.top[1]) * t, l = Math.hypot(cx, cz);
    return [(sx * cx * 0.05) / l, y, (cz * 0.05) / l];
  };
  const R = scm(-1, -0.1), Lf = scm(1, -0.1);
  assert.equal(sculptNeckMove(...R, N(0, 0, 0)), 0, 'nothing at rest');
  // turned to his left: the muscle on his right (the side turned from) stands out, not on his left
  const a = sculptNeckMove(...R, N(1, 0, 0)), b = sculptNeckMove(...Lf, N(1, 0, 0));
  assert.ok(a > 0.0015 && a <= S.scm.out + 1e-9 && Math.abs(b) < 1e-5, `${a} ${b}`);
  assert.ok(Math.abs(sculptNeckMove(...Lf, N(-1, 0, 0)) - a) < 1e-9, 'mirrored');
  // tilted to his left: on his right too, less; looking up: both
  const c = sculptNeckMove(...R, N(0, 0, 1));
  assert.ok(c > 0 && c < a && sculptNeckMove(...Lf, N(0, 0, 1)) < 1e-5);
  assert.ok(sculptNeckMove(...R, N(0, 1, 0)) > 0 && sculptNeckMove(...Lf, N(0, 1, 0)) > 0);
  // none above the region (under the skull) or at its foot (in the body)
  assert.equal(sculptNeckMove(...scm(-1, S.top + 0.001), N(1, 0, 0)), 0);
  assert.equal(sculptNeckMove(...scm(-1, S.foot - 0.001), N(1, 0, 0)), 0);
  // looking down: the crease under the chin in, the skin bunched out below it; looking up: the throat in
  const H = S.chin;
  assert.ok(sculptNeckMove(0, H.y, 0.05, N(0, -1, 0)) < 0 && sculptNeckMove(0, H.bunch[0], 0.05, N(0, -1, 0)) > 0);
  assert.ok(sculptNeckMove(0, S.throat.y, 0.05, N(0, 1, 0)) < 0);
  assert.equal(sculptNeckMove(0, H.y, -0.05, N(0, -1, 0)), 0, 'not at the back');
  // (small: millimetres)
  for (let y = -0.06; y > -0.16; y -= 0.004) for (let k = 0; k < 16; k++) {
    const th = (k / 16) * 2 * Math.PI, m = sculptNeckMove(0.05 * Math.sin(th), y, 0.05 * Math.cos(th), N(1, -1, 1));
    assert.ok(Math.abs(m) < 0.005, `${m}`);
  }
  // the creases: on the side turned and tilted to, lines across it; under the chin looking down; none at rest
  const C = NECK_TURN.shade.crease, F = C.fold;
  const line = -Math.round(0.1 * F.freq) / F.freq;
  assert.deepEqual(neckCrease(0.05, line, 0, N(0, 0, 0)), { dark: 0, depth: 0 });
  const on = neckCrease(0.05, line, 0, N(1, 0, 0)), off = neckCrease(-0.05, line, 0, N(1, 0, 0)), mid = neckCrease(0.05, line + 0.5 / F.freq, 0, N(1, 0, 0));
  assert.ok(on.dark > 0.1 && on.depth > 0.0001 && off.dark === 0 && mid.dark < 0.01 * on.dark, JSON.stringify([on, off, mid]));
  assert.ok(neckCrease(0.05, line, 0, N(0, 0, 1)).dark > 0.1 && neckCrease(-0.05, line, 0, N(0, 0, 1)).dark === 0, 'tilted to');
  assert.ok(neckCrease(0, C.chin.y, 0.05, N(0, -1, 0)).dark > 0.15 && neckCrease(0, C.chin.y, 0.05, N(0, 1, 0)).dark < 0.01);
  assert.ok(neckCrease(0, C.nape.y, -0.05, N(0, 1, 0)).dark > 0.08, 'the nape looking up');
  assert.equal(neckCrease(0.05, -0.03, 0, N(1, -1, 1)).dark, 0, 'not on the face');
  // the trapezius: out on the side tilted to, in a little on the side tilted from; out on the side turned from; both looking up
  const T = NECK_TURN.shade.trapezius, tL = T.c, tR = [-T.c[0], T.c[1], T.c[2]];
  assert.ok(trapMove(...tL, N(0, 0, 1)) > 0.002 && trapMove(...tR, N(0, 0, 1)) < 0 && trapMove(...tR, N(0, 0, 1)) > -0.0015);
  assert.ok(trapMove(...tR, N(1, 0, 0)) > 0 && trapMove(...tL, N(1, 0, 0)) === 0);
  assert.ok(trapMove(...tL, N(0, 1, 0)) > 0 && trapMove(...tR, N(0, 1, 0)) > 0 && trapMove(...tL, N(0, 0, 0)) === 0);
  assert.ok(Math.abs(trapMove(0, 1.2, 0, N(1, 1, 1))) < 1e-6, 'none down the chest');
});

test('WP-NECK2: a few lines in the figure\'s program, no program and no uniform of their own', () => {
  assert.ok(GARMENT_VERT_DECL.includes(NECK_VERT_DECL) && GARMENT_VERT_NORMAL.includes(NECK_HEAD_GLSL) && GARMENT_VERT_NORMAL.includes(NECK_TRAP_GLSL));
  assert.ok(GARMENT_VERT.includes('transformed+=nkT;') && GARMENT_FRAG_FN.includes(NECK_CREASE_GLSL));
  // (WP-GPUNECKHAIR: the creases' smooth share in the vertex stage, after the neck's drives are read back)
  assert.ok(GARMENT_VERT.includes(NECK_CREASE_VERT) && GARMENT_VERT_NORMAL.indexOf('vec3 nkN') >= 0);
  // (the sculpted head's only: the ICT head has its own on the CPU, operator/neckBend.js)
  assert.match(NECK_HEAD_GLSL, /fid<3&&!fIct/);
  // (in the vertex stage before the face's moves read fP; the move added after the head's transformed)
  assert.ok(GARMENT_VERT_NORMAL.indexOf('vec3 nkN') < GARMENT_VERT_NORMAL.indexOf('bool fHead'));
  assert.ok(GARMENT_VERT.indexOf('if(fHead)transformed=fP;') < GARMENT_VERT.indexOf('transformed+=nkT;'));
  assert.ok(!GARMENT_UNIFORMS.some((u) => /nk|neck/i.test(u)), 'no uniform of its own: uFE.z, uFE.w');
  // (the Rig's program size, WP-RIGLOAD: very little added; WP-GPUNECKHAIR moved the creases' smooth share from the fragment
  // (0.75 k) to the vertex stage: the fragment's now about 0.3 k)
  assert.ok(NECK_GLSL_SIZE.vertex < 2200 && NECK_GLSL_SIZE.fragment < 400, JSON.stringify(NECK_GLSL_SIZE));
});
