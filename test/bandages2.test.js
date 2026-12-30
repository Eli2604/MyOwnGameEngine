import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';

// FEAT-435, WP-BANDAGE2 (round 345): the lead's shot of human.html?bandages=finger@indexR2,forehead,torso:bloodied,forearm@L,sling@R
// &arm=slingR showed no forehead wrap, no finger wrap and the sling as a flat dark ribbon. The causes, each tested here:
//  1, 2. sim/bandages.js bandArrays wound its faces inwards: with the library's one-sided fabric only the far half's inside
//        was drawn, hidden behind the head or finger it wraps. And the forehead's numbers (bandages.json) put it on the ICT
//        head's crown, under his hair; a head band now lies over the hair (fit.hairLift), is made again when his head
//        changes (the ICT head's arrival, the far rung's), and a finger's wrap is fitted to his hands' own flesh, follows
//        his shaped digits, his body's map and the near rung's baked hand pose.
//  3.    the sling's strap was one ribbon with both windings on the same vertices (its normals cancelled: dark); now a
//        cradle trough under the forearm, open on top, and a strap round the back of his neck lying on him, over his clothes.

const ctx = new Proxy({}, { get: () => () => ({ addColorStop() {} }) });
globalThis.document ??= { createElement: () => ({ getContext: () => ctx }) };
const B = await import('../src/sim/bandages.js');
const { BANDAGES, bandArrays, troughArrays, ribbonArrays, fitBand } = B;
const OB = await import('../src/operator/bandages.js');
const { REST, BI, BONES, rigLayout } = await import('../src/operator/rig.js');
const { normalizeBody } = await import('../src/sim/body.js');
const { parseIctHead, setIctHead, ictShape, ictCoeffs, skinEndOf, headToFigure } = await import('../src/operator/ictHead.js');

/** Each triangle's face normal against the way it should look: [ok, wrong]. */
function facing(pos, idx, want) {
  let ok = 0, bad = 0;
  for (let t = 0; t < idx.length; t += 3) {
    const [a, b, c] = [idx[t], idx[t + 1], idx[t + 2]].map((i) => [pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]]);
    const e1 = b.map((x, k) => x - a[k]), e2 = c.map((x, k) => x - a[k]);
    const n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
    if (Math.hypot(...n) < 1e-14) continue;
    const m = [0, 1, 2].map((k) => (a[k] + b[k] + c[k]) / 3), w = want(m);
    if (!w) continue;
    n[0] * w[0] + n[1] * w[1] + n[2] * w[2] > 0 ? ok++ : bad++;
  }
  return [ok, bad];
}
const FRAME = { c: [0, 1, 0], ax: [0, 1, 0], u: [0, 0, 1], v: [1, 0, 0] };
const outward = (m) => [m[0], 0, m[2]];

test('cause 1, 2: a band\'s faces look out (front faces from outside: the one-sided fabric draws them), close up and far', () => {
  const R = new Float32Array(4 * 24).fill(0.05);
  for (const detail of [true, false]) {
    const A = bandArrays(FRAME, R, { half: 0.03, bear: 24, detail, turns: 3, ridge: 0.7, lip: 0.6 });
    // (the lips at the ends face along the axis: only the tube's own faces are checked against the way out)
    const [ok, bad] = facing(A.pos, A.idx, (m) => (Math.abs(m[1] - 1) < 0.029 ? outward(m) : null));
    assert.ok(ok > 0 && bad === 0, `out ${ok}, in ${bad} (detail ${detail})`);
  }
});

test('cause 3: the sling\'s trough and strap: each face its own vertices, the outer out and the inner in (no normals cancelling)', () => {
  const R = new Float32Array(4 * 24).fill(0.05);
  const T = troughArrays(FRAME, R, { half: 0.05, bear: 24, down: Math.PI, arc: Math.PI * 1.2, thick: 0.002, sag: 0.01 });
  const cols = Math.round(1.2 / 2 * 24 * 2), per = 2 * 3 * cols * 3;
  assert.deepEqual(facing(T.pos, T.idx.slice(0, per), outward)[1], 0, 'the outer face out');
  assert.deepEqual(facing(T.pos, T.idx.slice(per, per * 2), (m) => [-m[0], 0, -m[2]])[1], 0, 'the inner face in');
  // (open on top: none of it above the axis's front-to-back bearing at down's opposite; its middle hangs lower: the sag)
  let top = -Infinity, low = Infinity;
  for (let i = 0; i < T.pos.length / 3; i++) (top = Math.max(top, T.pos[i * 3 + 2])), (low = Math.min(low, T.pos[i * 3 + 2]));
  assert.ok(top < 0.05 * Math.cos(Math.PI * 0.4) + 0.003, `open on top ${top}`);
  assert.ok(low < -0.05 - 0.009, `sags ${low}`);
  // (the strap: along x lying on a surface facing +z)
  const Q = [], O = [];
  for (let k = 0; k <= 10; k++) Q.push(-0.1 + 0.02 * k, 1.2, 0.1), O.push(0, 0, 1);
  const S = ribbonArrays(new Float32Array(Q), new Float32Array(O), { width: 0.04, thick: 0.002 });
  const outer = S.idx.filter((_, i) => i % 24 < 6), inner = S.idx.filter((_, i) => i % 24 >= 6 && i % 24 < 12);
  assert.deepEqual(facing(S.pos, outer, () => [0, 0, 1]), [20, 0]);
  assert.deepEqual(facing(S.pos, inner, () => [0, 0, -1]), [20, 0]);
  // (three's normals made: none cancelled to nothing)
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(S.pos, 3));
  g.setIndex(S.idx);
  g.computeVertexNormals();
  const n = g.getAttribute('normal');
  for (let i = 0; i < n.count; i++) assert.ok(Math.hypot(n.getX(i), n.getY(i), n.getZ(i)) > 0.5, `normal ${i}`);
});

/* ---------- a figure (as test/bandages.test.js's: tubes of skin on his bones), with hands and a head when asked ---------- */
function figure(looks = null) {
  const group = new THREE.Group(), bones = {};
  for (const [n, par] of BONES) {
    const b = new THREE.Bone();
    b.name = n;
    b.position.copy(REST[n]).sub(par ? REST[par] : new THREE.Vector3());
    bones[n] = b;
    if (par) bones[par].add(b);
  }
  group.add(bones.root);
  group.updateMatrixWorld(true);
  const skel = new THREE.Skeleton(BONES.map((b) => bones[b[0]]));
  const P = [], I = [];
  const tube = (a, b, r, bone) => {
    const A = REST[a].toArray(), Bv = typeof b === 'string' ? REST[b].toArray() : b;
    const ax = Bv.map((v, i) => v - A[i]), len = Math.hypot(...ax), n = ax.map((v) => v / len);
    let u = [0, 0, 1];
    const d = u[0] * n[0] + u[1] * n[1] + u[2] * n[2];
    u = u.map((v, i) => v - d * n[i]);
    const ul = Math.hypot(...u);
    u = u.map((v) => v / ul);
    const v = [n[1] * u[2] - n[2] * u[1], n[2] * u[0] - n[0] * u[2], n[0] * u[1] - n[1] * u[0]];
    for (let t = 0; t <= 1.0001; t += 0.02) for (let k = 0; k < 24; k++) {
      const th = (k / 24) * 2 * Math.PI;
      for (let i = 0; i < 3; i++) P.push(A[i] + ax[i] * t + r * (Math.cos(th) * u[i] + Math.sin(th) * v[i]));
      I.push(BI[bone]);
    }
  };
  for (const s of ['L', 'R']) {
    tube('upperArm' + s, 'foreArm' + s, 0.05, 'upperArm' + s);
    tube('foreArm' + s, 'hand' + s, 0.04, 'foreArm' + s);
  }
  tube('hips', 'spine', 0.15, 'hips');
  tube('spine', 'chest', 0.15, 'spine');
  tube('chest', 'neck', 0.16, 'chest');
  tube('neck', 'head', 0.055, 'neck');
  const geo = (pts, ids) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pts), 3));
    const n = pts.length / 3, si = new Uint16Array(n * 4), sw = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) (si[i * 4] = ids[i]), (sw[i * 4] = 1);
    g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4));
    g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4));
    return g;
  };
  const person = new THREE.Group();
  group.add(person);
  const body = new THREE.SkinnedMesh(geo(P, I), new THREE.MeshBasicMaterial());
  person.add(body);
  body.bind(skel, new THREE.Matrix4());
  return { group, bones, skel, lod: [[body, 'person', 0]], looks, rung: 0, person, geo };
}
const shown = (f) => f.bandages.parts.map((p) => (p.full?.visible ? 'full' : p.band?.visible ? 'band' : 'none'));
const DIG = JSON.parse(readFileSync(new URL('../public/examples/rigs/human.rig.json', import.meta.url), 'utf8')).rigs.human.digits;

/** A finger's flesh: a tube of radius r round each segment of a digit (bind pose), as his hands' mesh (the person's fourth). */
function withHands(f, r = 0.008) {
  const P = [];
  for (const id of ['indexR', 'middleR']) {
    const d = DIG[id], pts = [...d.joints.map((j) => j.at), d.tip];
    for (let k = 0; k < pts.length - 1; k++) {
      const a = pts[k], b = pts[k + 1], ab = b.map((x, i) => x - a[i]), len = Math.hypot(...ab), n = ab.map((x) => x / len);
      let u = [0, 1, 0];
      const dd = u[0] * n[0] + u[1] * n[1] + u[2] * n[2];
      u = u.map((x, i) => x - dd * n[i]);
      const ul = Math.hypot(...u);
      u = u.map((x) => x / ul);
      const v = [n[1] * u[2] - n[2] * u[1], n[2] * u[0] - n[0] * u[2], n[0] * u[1] - n[1] * u[0]];
      for (let t = 0; t <= 1.0001; t += 0.05) for (let q = 0; q < 20; q++) {
        const th = (q / 20) * 2 * Math.PI;
        for (let i = 0; i < 3; i++) P.push(a[i] + ab[i] * t + r * (Math.cos(th) * u[i] + Math.sin(th) * v[i]));
      }
    }
  }
  const hands = new THREE.SkinnedMesh(f.geo(P, new Array(P.length / 3).fill(BI.handR)), new THREE.MeshBasicMaterial());
  f.person.add(hands);
  hands.bind(f.skel, new THREE.Matrix4());
  f.lod.push([new THREE.Mesh(), 'person', 1], [new THREE.Mesh(), 'person', 2], [hands, 'person', 3]);
  return f;
}

test('cause 2: a finger\'s wrap fitted to his hands\' own flesh round the segment (not floating at the bone\'s radius), its faces out', () => {
  const f = withHands(figure({ bandages: [{ kind: 'finger', at: 'indexR2' }] }), 0.008);
  OB.bandagesStep(f);
  const m = f.bandages.parts[0].full, pos = m.geometry.getAttribute('position');
  const j = DIG.indexR.joints[1], a = j.at, b = DIG.indexR.joints[2].at, ab = b.map((x, i) => x - a[i]), L2 = ab.reduce((s, x) => s + x * x, 0);
  let lo = 1, hi = 0;
  for (let i = 0; i < pos.count; i++) {
    const p = [pos.getX(i), pos.getY(i), pos.getZ(i)], t = Math.max(0, Math.min(1, p.reduce((s, x, k) => s + (x - a[k]) * ab[k], 0) / L2));
    const r = Math.hypot(...p.map((x, k) => x - (a[k] + ab[k] * t)));
    lo = Math.min(lo, r), (hi = Math.max(hi, r));
  }
  // (over the flesh (0.008) by the gauze, not at the bone's 0.0102 and more: the next finger (middleR) not taken in)
  assert.ok(lo > 0.008 && hi < 0.008 + BANDAGES.thick * 2.2 + BANDAGES.fit.clear + 0.002, `on the flesh ${lo}..${hi}`);
  assert.ok(lo < j.r, `snug: its inner turn ${lo} on the flesh, below the bone's radius ${j.r} (the lapped turns above it: up to thick × 2.2)`);
  // (its faces out: seen from outside, as the one-sided fabric draws it)
  const idx = m.geometry.index.array;
  const [ok, bad] = facing(pos.array, idx, (q) => {
    const t = q.reduce((s, x, k) => s + (x - a[k]) * ab[k], 0) / L2;
    return t > 0.05 && t < 0.95 ? q.map((x, k) => x - (a[k] + ab[k] * t)) : null;
  });
  assert.ok(ok > 0 && bad < ok * 0.02, `out ${ok}, in ${bad}`);
  assert.deepEqual(shown(f), ['full']);
});

test('cause 2: a finger\'s wrap through his body\'s map on his hand, on his digit bone, and in the near rung\'s baked hand pose', () => {
  const f = figure({ bandages: [{ kind: 'plaster', at: 'indexR2' }] });
  f.body = normalizeBody({ foreArm: 1.12, foreArmW: 1.3, upperArm: 1.1 });
  OB.bandagesStep(f);
  const m = f.bandages.parts[0].full, M = rigLayout(f.body).M.handR, o = REST.handR;
  const want = new THREE.Matrix4().set(M[0], M[1], M[2], 0, M[3], M[4], M[5], 0, M[6], M[7], M[8], 0, 0, 0, 0, 1).multiply(new THREE.Matrix4().makeTranslation(-o.x, -o.y, -o.z));
  assert.equal(m.parent, f.bones.handR);
  assert.equal(m.matrixAutoUpdate, false);
  m.matrix.elements.forEach((x, i) => assert.ok(Math.abs(x - want.elements[i]) < 1e-6, `as his hand's skin ${i}`));
  // (the near rung's hands baked in a pose: the joint's matrix after the map)
  const W = new THREE.Matrix4().makeRotationZ(0.4);
  f.dd = { attached: false, wholeMx: { key: 'k1' }, wholeMatrix: (j) => (j === m.userData.digit.bone ? W : null) };
  OB.followFingerBandages(f);
  const w2 = want.clone().multiply(W);
  m.matrix.elements.forEach((x, i) => assert.ok(Math.abs(x - w2.elements[i]) < 1e-6, `in the baked pose ${i}`));
  // (the close rung's digit bones: on its own bone)
  const bone = new THREE.Bone();
  f.bones.handR.add(bone);
  f.dd = { attached: true, bones: { [m.userData.digit.bone]: bone } };
  OB.followFingerBandages(f);
  assert.equal(m.parent, bone);
});

test('cause 2: his shaped digits (the close rung\'s fig.dd) place it, and a change of them or his hands makes it again', () => {
  const f = figure({ bandages: [{ kind: 'finger', at: 'indexR2' }] });
  OB.bandagesStep(f);
  const g0 = f.bandages.parts[0].full.geometry;
  // (his longer fingers: indexR2's joint moved 1 cm out)
  const moved = JSON.parse(JSON.stringify(DIG.indexR));
  moved.joints[1].at = moved.joints[1].at.map((x, i) => x + [0.01, -0.005, 0.004][i]);
  f.dd = { R: { id: 'shaped' }, N: { digits: { ...DIG, indexR: moved } }, attached: false };
  OB.bandagesStep(f);
  const m = f.bandages.parts[0].full;
  assert.notEqual(m.geometry, g0, 'made again');
  assert.deepEqual(m.userData.digit.at, moved.joints[1].at);
});

/* ---------- the head ---------- */
const DIR = new URL('../public/library/objects/anatomy/heads/ict-face/', import.meta.url);
const BIN = readFileSync(new URL('head.bin', DIR));
const D = setIctHead(parseIctHead(JSON.parse(readFileSync(new URL('head.json', DIR), 'utf8')), BIN.buffer.slice(BIN.byteOffset, BIN.byteOffset + BIN.byteLength)));
const H = ictShape(D, ictCoeffs(D)), P0 = headToFigure(H, D.n), SE = skinEndOf(D);
const N0 = (() => {
  const N = new Float32Array(D.n * 3), I = D.idx;
  for (let t = 0; t < I.length; t += 3) {
    const [a, b, c] = [I[t], I[t + 1], I[t + 2]];
    const e1 = [0, 1, 2].map((k) => P0[b * 3 + k] - P0[a * 3 + k]), e2 = [0, 1, 2].map((k) => P0[c * 3 + k] - P0[a * 3 + k]);
    const n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
    for (const v of [a, b, c]) for (let k = 0; k < 3; k++) N[v * 3 + k] += n[k];
  }
  for (let i = 0; i < D.n; i++) {
    const l = Math.hypot(N[i * 3], N[i * 3 + 1], N[i * 3 + 2]) || 1;
    for (let k = 0; k < 3; k++) N[i * 3 + k] /= l;
  }
  return N;
})();
const eyeY = (() => {
  const p = D.parts.find((q) => q.name === 'eyeL');
  let y = 0;
  for (let i = p.s; i < p.s + p.c; i++) y += P0[i * 3 + 1] / p.c;
  return y;
})();
let topY = -Infinity;
for (let i = 0; i < SE; i++) topY = Math.max(topY, P0[i * 3 + 1]);

test('cause 1: the forehead\'s numbers on the ICT head: its front just over the brows, below his crown (not on top of his skull, under his hair)', () => {
  const K = BANDAGES.kinds.forehead, h = REST.head.toArray();
  const c = [h[0] + K.centre[0], h[1] + K.centre[1], h[2] + K.centre[2]], l = Math.hypot(...K.axis), ax = K.axis.map((x) => x / l);
  // (the front's middle: where the plane meets the forehead, z 0.1)
  const yFront = c[1] + (-ax[2] * (0.1 - c[2])) / ax[1], half = K.width[2] / 2;
  assert.ok(yFront - half > eyeY + 0.02, `over the brows: ${yFront - half} vs the eyes ${eyeY}`);
  assert.ok(yFront + half < topY - 0.025, `below his crown: ${yFront + half} vs ${topY}`);
});

test('cause 1: a head band fitted to the head he wears, made again when it arrives (and the far rung\'s), lifted over his hair where it grows', () => {
  const f = figure({ bandages: [{ kind: 'forehead' }] });
  OB.bandagesStep(f);
  const before = f.bandages.parts[0].full.geometry;
  // (his ICT head arrives: made again on it)
  f.ictHead = { P0, N0, H };
  OB.bandagesStep(f);
  const g = f.bandages.parts[0].full.geometry;
  assert.notEqual(g, before, 'made again on his head');
  assert.equal(g.getAttribute('skinIndex').getX(0), BI.head);
  // (its back (over the hair) out from his skin by the lift; its front over his bare forehead close on it)
  const pos = g.getAttribute('position'), K = BANDAGES.kinds.forehead, h = REST.head.toArray();
  const c = [h[0] + K.centre[0], h[1] + K.centre[1], h[2] + K.centre[2]], l = Math.hypot(...K.axis), ax = K.axis.map((x) => x / l);
  const skinR = (dir) => {
    let r = 0;
    for (let i = 0; i < SE; i++) {
      const d = [P0[i * 3] - c[0], P0[i * 3 + 1] - c[1], P0[i * 3 + 2] - c[2]], a = d[0] * ax[0] + d[1] * ax[1] + d[2] * ax[2];
      if (Math.abs(a) > 0.006) continue;
      const q = d.map((x, k) => x - a * ax[k]);
      if (Math.abs(q[0]) < 0.01 && Math.sign(q[2]) === dir) r = Math.max(r, Math.abs(q[2]));
    }
    return r;
  };
  const bandR = (dir) => {
    let r = 0;
    for (let i = 0; i < pos.count; i++) {
      const d = [pos.getX(i) - c[0], pos.getY(i) - c[1], pos.getZ(i) - c[2]], a = d[0] * ax[0] + d[1] * ax[1] + d[2] * ax[2];
      if (Math.abs(a) > 0.006) continue;
      const q = d.map((x, k) => x - a * ax[k]);
      if (Math.abs(q[0]) < 0.01 && Math.sign(q[2]) === dir) r = Math.max(r, Math.abs(q[2]));
    }
    return r;
  };
  const back = bandR(-1) - skinR(-1), front = bandR(1) - skinR(1);
  assert.ok(back > BANDAGES.fit.hairLift * 0.8, `over his hair at the back: ${back}`);
  assert.ok(back > front, `the front on his bare forehead closer: ${front} < ${back}`);
  // (the far rung's head (his own copy let go): made again on it)
  f.ictHead = null;
  const far = new THREE.BufferGeometry();
  far.setAttribute('position', new THREE.BufferAttribute(P0.slice(0, SE * 3), 3));
  far.setAttribute('normal', new THREE.BufferAttribute(N0.slice(0, SE * 3), 3));
  f.ictFar = { geometry: far };
  OB.bandagesStep(f);
  assert.notEqual(f.bandages.parts[0].full.geometry, g, 'made again on the far head');
});

test('cause 3: the sling over his clothes: a cradle trough under the forearm and one strap round the back of his neck, both lit (no cancelled normals)', () => {
  const f = figure({ bandages: [{ kind: 'sling', side: 'R' }] });
  // (a shirt over his trunk and his sleeve: the cradle over the sleeve, the strap over the shirt)
  const shirt = [], sleeve = [];
  for (let y = 1.0; y <= 1.4; y += 0.01) for (let k = 0; k < 48; k++) shirt.push(0.17 * Math.cos((k / 48) * 2 * Math.PI), y, 0.01 + 0.17 * Math.sin((k / 48) * 2 * Math.PI));
  const a = REST.foreArmR.toArray(), b = REST.handR.toArray();
  const fa = new THREE.Vector3(...b).sub(new THREE.Vector3(...a)).normalize(), e1 = new THREE.Vector3(0, 1, 0).projectOnPlane(fa).normalize(), e2 = fa.clone().cross(e1);
  for (let t = 0; t <= 1; t += 0.02) for (let k = 0; k < 24; k++) {
    const th = (k / 24) * 2 * Math.PI, p = new THREE.Vector3(...a).lerp(new THREE.Vector3(...b), t).addScaledVector(e1, 0.052 * Math.cos(th)).addScaledVector(e2, 0.052 * Math.sin(th));
    sleeve.push(p.x, p.y, p.z);
  }
  f.cloth = { items: [{ D: { pos: new Float32Array(shirt) }, g: { thick: 1 } }, { D: { pos: new Float32Array(sleeve) }, g: { thick: 1 } }] };
  OB.bandagesStep(f);
  assert.equal(f.bandages.parts.length, 2, 'the cradle and the strap');
  assert.deepEqual(shown(f), ['full', 'full'], 'over his clothes: shown');
  for (const p of f.bandages.parts) {
    const n = p.full.geometry.getAttribute('normal');
    for (let i = 0; i < n.count; i++) assert.ok(Math.hypot(n.getX(i), n.getY(i), n.getZ(i)) > 0.5, `${i} lit`);
    assert.ok(p.full.material.map && p.full.material.bumpMap, 'the weave and its relief close up');
    assert.ok(p.full.material.sheen > 0, 'the cloth\'s sheen');
  }
  // (the strap round the back of his neck, over his shirt: nothing of it inside the shirt's radius where it is on his trunk)
  const sp = f.bandages.parts[1].full.geometry.getAttribute('position');
  let back = false, inside = 0;
  for (let i = 0; i < sp.count; i++) {
    const x = sp.getX(i), y = sp.getY(i), z = sp.getZ(i);
    if (z < -0.02 && y > 1.4) back = true;
    if (y > 1.02 && y < 1.38 && Math.hypot(x, z - 0.01) < 0.17 - 0.002) inside++;
  }
  assert.ok(back, 'round the back of his neck');
  assert.equal(inside, 0, 'not through his shirt');
  // (the cradle below the forearm's axis: its bottom under it, over the sleeve)
  const cp = f.bandages.parts[0].full.geometry.getAttribute('position');
  let below = 0;
  for (let i = 0; i < cp.count; i++) {
    const p = [cp.getX(i), cp.getY(i), cp.getZ(i)], ab = b.map((x, k) => x - a[k]), t = Math.max(0, Math.min(1, p.reduce((s, x, k) => s + (x - a[k]) * ab[k], 0) / ab.reduce((s, x) => s + x * x, 0)));
    if (p[1] < a[1] + (b[1] - a[1]) * t - 0.05) below++;
  }
  assert.ok(below > cp.count * 0.2, `under the forearm ${below}/${cp.count}`);
});
