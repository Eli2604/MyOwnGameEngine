// Garments at the figure distance (FEAT-494 point 1, WP-GARMENTS2; docs/engine/people/clothes-and-kit.md "Folds at the
// joints, rolled hems, soles"): folds where the cloth bunches at a bent joint (none when straight), the cloth only ever
// puffed out (never into his skin, at rest or at a 120° elbow and knee), the open edges' rolled hems, a boot's sole of its
// own (the painted soldier's black slab gone), a coarse hand's fingers apart.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import * as F from '../src/operator/clothFolds.js';
import { drapeCloth, BONE_NAMES } from '../src/sim/clothDrape.js';
import { normalizeCloth, layered } from '../src/sim/clothPattern.js';
import { REST, soleAsBoot, loadOperatorAssets } from '../src/operator/rig.js';
import { clothMaterial } from '../src/operator/clothFigure.js';
import { fingerGrooves, fingerLines, meanEdge, GROOVES } from '../src/operator/handGrooves.js';
import { humanDetailRig } from '../src/operator/figureDetail.js';
import { digitJointList } from '../src/rig/rigDetail.js';
import GARMENTS from '../src/files/rules/garments.json' with { type: 'json' };
import { installFakeDom } from './fakeDom.js';

const DEG = Math.PI / 180;
const rest = (n) => REST[n]?.toArray() ?? null;
const J = F.foldJoints(rest);
const SLOT = Object.fromEntries(F.FOLD_SLOTS.map((s, i) => [s, i]));

// (one drape of a shirt over trousers, with boots: the soldier-like dress of the bench picture)
const C = normalizeCloth({ g: [{ t: 'boots' }, { t: 'trousers', thick: 1.2 }, { t: 'shirt', print: 'camo', thick: 1 }] });
const GS = layered(C);
const DS = drapeCloth(C, {});
const of = (t) => {
  const i = GS.findIndex((g) => g.t === t);
  return { g: GS[i], D: DS[i] };
};

test('fold depth: zero when straight and under its threshold, growing with the bend, full past it', () => {
  for (const kind of Object.keys(GARMENTS.folds.joints)) {
    const R = GARMENTS.folds.joints[kind];
    assert.equal(F.foldDepth(0, R), 0, `${kind}: straight`);
    assert.equal(F.foldDepth((R.from - 1) * DEG, R), 0, `${kind}: under from`);
    let prev = 0;
    for (let a = R.from; a <= R.full; a += 5) {
      const d = F.foldDepth(a * DEG, R);
      assert.ok(d >= prev - 1e-12, `${kind}: monotonic at ${a}°`);
      prev = d;
    }
    assert.ok(Math.abs(F.foldDepth(R.full * DEG, R) - R.depth) < 1e-9, `${kind}: full`);
    assert.ok(F.foldDepth(150 * DEG, R) <= R.depth + 1e-9);
  }
  assert.ok(Math.abs(F.bendAngle([0, 0, 0], [0, -1, 0], [0, -2, 0])) < 1e-9, 'in a line: 0');
  assert.ok(Math.abs(F.bendAngle([0, 0, 0], [0, -1, 0], [0, -1, 1]) - Math.PI / 2) < 1e-9, 'square: 90°');
});

test('the joints\' bends from the bones: a straight arm and leg fold nowhere, a 120° elbow and knee fold full; the break always', () => {
  const pose = (elbow, knee) => {
    const P = {};
    for (const n of Object.keys(REST)) P[n] = rest(n);
    // straight limbs: each lower segment carried on along its upper one
    for (const [a, b, c, ang] of [['upperArmR', 'foreArmR', 'handR', elbow], ['upperArmL', 'foreArmL', 'handL', elbow], ['thighR', 'shinR', 'footR', knee], ['thighL', 'shinL', 'footL', knee]]) {
      const A = P[a], B = P[b];
      const u = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], l = Math.hypot(...u);
      const d = u.map((x) => x / l);
      // (bent in the plane of the limb's axis and his front, by ang)
      const side = Math.abs(d[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0];
      const k = d[0] * side[0] + d[1] * side[1] + d[2] * side[2];
      const s = side.map((x, i) => x - d[i] * k), sl = Math.hypot(...s);
      const e = s.map((x) => x / sl);
      const co = Math.cos(ang), sn = Math.sin(ang), L2 = 0.27;
      P[c] = [0, 1, 2].map((i) => B[i] + L2 * (d[i] * co + e[i] * sn));
    }
    // (his trunk straight over his hips)
    P.chest = [0, 1.28, 0];
    P.spine = [0, 1.1, 0];
    P.hips = [0, 0.97, 0];
    P.neck = [0, 1.47, 0];
    return (n) => P[n] ?? null;
  };
  const S = F.jointBends(pose(0, 0));
  for (const s of ['elbowR', 'elbowL', 'kneeR', 'kneeL']) assert.equal(S[SLOT[s]], 0, `${s} straight: no fold`);
  assert.equal(S[SLOT.waist], 0, 'the waist straight: no fold');
  const B = F.jointBends(pose(120 * DEG, 120 * DEG));
  for (const s of ['elbowR', 'elbowL']) assert.ok(B[SLOT[s]] > 0.99, `${s} at 120°: ${B[SLOT[s]]}`);
  for (const s of ['kneeR', 'kneeL']) assert.ok(B[SLOT[s]] > 0.99, `${s} at 120°: ${B[SLOT[s]]}`);
  const H = F.jointBends(pose(60 * DEG, 60 * DEG));
  assert.ok(H[SLOT.elbowR] > 0 && H[SLOT.elbowR] < B[SLOT.elbowR], 'half way: some');
  assert.ok(Math.abs(B[SLOT.break] - GARMENTS.folds.break.depth) < 1e-6, 'the trousers\' break: constant');
  assert.ok(Math.abs(S[SLOT.break] - GARMENTS.folds.break.depth) < 1e-6);
});

test('each garment vertex its joint: the shirt\'s sleeves by the elbows (the inner side the concave one), the trousers by the knees, hips and the break', () => {
  const { D: shirt } = of('shirt');
  const { D: tr } = of('trousers');
  const A = F.foldAttributes(shirt, J, BONE_NAMES, null);
  const count = (A, s) => {
    let n = 0;
    for (let i = 0; i < A.length / 4; i++) if (A[i * 4] === s && A[i * 4 + 1] > 0.3) n++;
    return n;
  };
  assert.ok(count(A, SLOT.elbowR) > 15 && count(A, SLOT.elbowL) > 15, `the sleeves fold at the elbows: ${count(A, SLOT.elbowR)}, ${count(A, SLOT.elbowL)}`);
  // the inner elbow: towards the middle of shoulder and wrist (the bind pose's bend)
  const E = J.elbowR;
  let inSide = 0, inN = 0, outSide = 0, outN = 0;
  for (let i = 0; i < shirt.n; i++) {
    if (A[i * 4] !== SLOT.elbowR || A[i * 4 + 1] < 0.5) continue;
    // (its own segment's: the forearm's or the upper arm's, by its strongest bone)
    let b = 0;
    for (let k = 1; k < 4; k++) if (shirt.sw[i * 4 + k] > shirt.sw[i * 4 + b]) b = k;
    const G = BONE_NAMES[shirt.si[i * 4 + b]] === E.lower ? E.lo : E.up;
    const r = [0, 1, 2].map((k) => shirt.pos[i * 3 + k] - E.mid[k]);
    const t = r[0] * G.axis[0] + r[1] * G.axis[1] + r[2] * G.axis[2];
    const q = r.map((x, k) => x - G.axis[k] * t);
    const c = (q[0] * G.inner[0] + q[1] * G.inner[1] + q[2] * G.inner[2]) / (Math.hypot(...q) || 1);
    if (c > 0.6) (inSide += A[i * 4 + 2]), inN++;
    if (c < -0.6) (outSide += A[i * 4 + 2]), outN++;
  }
  assert.ok(inN > 0 && outN > 0, 'both sides of the elbow');
  assert.ok(inSide / inN > 0.9 && outSide / outN < 0.1, `concave side ${inSide / inN}, convex ${outSide / outN}`);
  const brk = F.hemNearness(tr, GARMENTS.folds.break.reach);
  const T = F.foldAttributes(tr, J, BONE_NAMES, brk);
  assert.ok(count(T, SLOT.kneeR) > 15 && count(T, SLOT.kneeL) > 15, 'the trousers fold at the knees');
  assert.ok(count(T, SLOT.hipR) + count(T, SLOT.hipL) > 10, 'and at the hips');
  assert.ok(count(T, SLOT.break) > 10, `the break over the boots: ${count(T, SLOT.break)}`);
  for (let i = 0; i < tr.n; i++) if (T[i * 4] === SLOT.break) assert.ok(tr.pos[i * 3 + 1] < GARMENTS.folds.break.below, 'the break low on the leg');
  // the boots fold nowhere
  const { D: boots } = of('boots');
  const Bo = F.foldAttributes(boots, J, BONE_NAMES, null);
  for (let i = 0; i < boots.n; i++) assert.equal(Bo[i * 4], -1);
});

/** The drape skinned (linear blend) with each limb's lower bones turned about its joint so the joint bends to ang. */
function bent(D, ang) {
  const turn = {}, axes = { trunk: [[0, 0.88, 0], [0, 1.45, 0]] };
  for (const [up, lo, end, side] of [['upperArmR', 'foreArmR', 'handR', 'R'], ['upperArmL', 'foreArmL', 'handL', 'L'], ['thighR', 'shinR', 'footR', 'R'], ['thighL', 'shinL', 'footL', 'L']]) {
    const A = new THREE.Vector3(...rest(up)), B = new THREE.Vector3(...rest(lo)), Cc = new THREE.Vector3(...rest(end));
    const u = B.clone().sub(A).normalize(), v = Cc.clone().sub(B).normalize();
    let ax = new THREE.Vector3().crossVectors(u, v);
    if (ax.lengthSq() < 1e-8) ax = new THREE.Vector3().crossVectors(u, new THREE.Vector3(0, 0, up.startsWith('thigh') ? -1 : 1));
    ax.normalize();
    const now = Math.acos(Math.max(-1, Math.min(1, u.dot(v))));
    const q = new THREE.Quaternion().setFromAxisAngle(ax, ang - now);
    const M = new THREE.Matrix4().makeTranslation(B.x, B.y, B.z).multiply(new THREE.Matrix4().makeRotationFromQuaternion(q)).multiply(new THREE.Matrix4().makeTranslation(-B.x, -B.y, -B.z));
    turn[lo] = M;
    turn[end] = M;
    axes[up] = [A.toArray(), B.toArray()];
    axes[lo] = [B.toArray(), B.clone().addScaledVector(v.clone().applyQuaternion(q), Cc.distanceTo(B)).toArray()];
  }
  const I = new THREE.Matrix4();
  const out = new Float32Array(D.n * 3), nrm = new Float32Array(D.n * 3), p = new THREE.Vector3(), n = new THREE.Vector3();
  for (let i = 0; i < D.n; i++) {
    const acc = new THREE.Vector3(), an = new THREE.Vector3();
    for (let k = 0; k < 4; k++) {
      const w = D.sw[i * 4 + k];
      if (!(w > 0)) continue;
      const M = turn[BONE_NAMES[D.si[i * 4 + k]]] ?? I;
      acc.addScaledVector(p.fromArray(D.pos, i * 3).applyMatrix4(M), w);
      an.addScaledVector(n.fromArray(D.nrm, i * 3).transformDirection(M), w);
    }
    acc.toArray(out, i * 3);
    an.normalize().toArray(nrm, i * 3);
  }
  return { pos: out, nrm, axes };
}

test('the cloth stands off his skin by its thickness: at rest, and bent 120° at the elbow and knee the folds only puff it out', () => {
  for (const t of ['shirt', 'trousers']) {
    const { g, D } = of(t);
    // at rest: its distance from his body (the drape's own) at least its thickness, nearly everywhere
    const th = (g.thick ?? 1) / 1000;
    let under = 0;
    for (let i = 0; i < D.n; i++) if (D.depth[i] < th) under++;
    assert.ok(under / D.n < 0.02, `${t}: ${under} of ${D.n} vertices nearer his skin than its thickness`);
    // bent: the puff along the cloth's normal never takes a point nearer the limb's axis than without it
    const brk = t === 'trousers' ? F.hemNearness(D, GARMENTS.folds.break.reach) : null;
    const A = F.foldAttributes(D, J, BONE_NAMES, brk);
    const depths = new Float32Array(8).fill(1);
    const P = bent(D, 120 * DEG);
    // (his posed limbs' and trunk's axes: the puff along the posed normal never takes a point nearer its own limb's axis, the
    // segment of the bone that carries it most)
    const toAxis = (x, y, z, ax) => {
      const [a, c] = ax;
      const ex = c[0] - a[0], ey = c[1] - a[1], ez = c[2] - a[2], l2 = ex * ex + ey * ey + ez * ez;
      const t = Math.max(0, Math.min(1, ((x - a[0]) * ex + (y - a[1]) * ey + (z - a[2]) * ez) / l2));
      return Math.hypot(x - a[0] - ex * t, y - a[1] - ey * t, z - a[2] - ez * t);
    };
    let worse = 0, puffed = 0;
    for (let i = 0; i < D.n; i++) {
      const a = [A[i * 4], A[i * 4 + 1], A[i * 4 + 2], A[i * 4 + 3]];
      const k = F.foldPuff(a, depths, 1);
      assert.ok(k >= 0, 'never inward');
      if (k <= 0) continue;
      puffed++;
      const x = P.pos[i * 3], y = P.pos[i * 3 + 1], z = P.pos[i * 3 + 2];
      let b = 0;
      for (let q = 1; q < 4; q++) if (D.sw[i * 4 + q] > D.sw[i * 4 + b]) b = q;
      // (the pelvis's cloth: its nearest of the trunk and the thighs, the crotch's inside faces the other leg)
      const bn = BONE_NAMES[D.si[i * 4 + b]].replace(/^foot/, 'shin').replace(/^hand/, 'foreArm');
      const ax = P.axes[bn] ?? [P.axes.trunk, P.axes.thighR, P.axes.thighL].reduce((m, c) => (toAxis(x, y, z, c) < toAxis(x, y, z, m) ? c : m));
      const d0 = toAxis(x, y, z, ax), d1 = toAxis(x + P.nrm[i * 3] * k, y + P.nrm[i * 3 + 1] * k, z + P.nrm[i * 3 + 2] * k, ax);
      // (a millimetre's slack: the pelvis's and the crotch's axes are a capsule's approximation)
      if (d1 < d0 - 0.001) worse++;
    }
    assert.ok(puffed > 20, `${t}: puffed where it bunches (${puffed})`);
    assert.ok(worse / puffed < 0.01, `${t}: the puff outward, off his posed limbs (${worse} of ${puffed} nearer)`);
  }
  // at a straight joint nothing moves
  const { D } = of('shirt');
  const A = F.foldAttributes(D, J, BONE_NAMES, null);
  const flat = new Float32Array(8);
  for (let i = 0; i < D.n; i++) assert.equal(F.foldPuff([A[i * 4], A[i * 4 + 1], A[i * 4 + 2], A[i * 4 + 3]], flat, 1), 0);
});

test('the rolled hems: the shirt\'s cuffs, collar and hem and the trousers\' hems open, their seams not; the boots\' top', () => {
  const { D: shirt } = of('shirt');
  const H = F.hemNearness(shirt);
  let edge = 0, seamEdge = 0;
  const seam = new Uint8Array(shirt.n);
  for (let s = 0; s < shirt.seams.length; s += 4) seam[shirt.seams[s]] = seam[shirt.seams[s + 1]] = seam[shirt.seams[s + 2]] = 1;
  for (let i = 0; i < shirt.n; i++) {
    if (H[i] > 0.999) edge++;
    if (H[i] > 0.999 && seam[i]) seamEdge++;
  }
  assert.ok(edge > 30, `open edges: ${edge}`);
  assert.ok(seamEdge < edge, 'not every seam');
  // the cuffs: the sleeves' ends (the lowest along the arm) are open
  const near = [];
  for (let i = 0; i < shirt.n; i++) if (H[i] > 0.5) near.push(shirt.pos[i * 3 + 1]);
  assert.ok(Math.min(...near) < 1.0 && Math.max(...near) > 1.4, 'from the hem to the collar');
  const { D: boots } = of('boots');
  const B = F.hemNearness(boots);
  let top = 0, sole = 0;
  for (let i = 0; i < boots.n; i++) {
    if (B[i] > 0.999) top = Math.max(top, boots.pos[i * 3 + 1]);
    if (boots.pos[i * 3 + 1] < 0.02 && B[i] > 0) sole++;
  }
  assert.ok(top > 0.25, 'the boot\'s shaft top');
  assert.equal(sole, 0, 'no hem at the sole');
});

test('the garment\'s material: the folds, hems and sole wired into its program; the sole on boots only, not black', () => {
  const mat = clothMaterial({ t: 'shirt', mat: 'cotton', col: '#556633', print: 'camo', thick: 1 });
  const U = mat.userData.cloth;
  for (const k of ['uFoldA', 'uFoldB', 'uFoldK', 'uFoldF', 'uHemK', 'uHemF', 'uSole', 'uSoleC']) assert.ok(U[k], k);
  assert.equal(U.uSole.value.w, 0, 'no sole on a shirt');
  assert.ok(U.uHemK.value.x >= GARMENTS.hem.lift, 'the edge stands out by at least the lift');
  const lib = THREE.ShaderLib.physical;
  const sh = { uniforms: {}, vertexShader: lib.vertexShader, fragmentShader: lib.fragmentShader };
  mat.onBeforeCompile(sh, null);
  assert.ok(sh.vertexShader.includes('attribute vec4 aFold;') && sh.vertexShader.includes('transformed+=normal*(fdF*uFoldK.z'), 'the vertex stage: the puff and the lip');
  assert.ok(sh.fragmentShader.includes('fdDx=dFdx(fdH)') && sh.fragmentShader.includes('fdDx*s1+fdDy*s2'), 'the fragment: the height and its bump');
  // (the camouflage drawn by the pattern's coordinates: it follows the cloth and its folds, not his skin)
  assert.ok(sh.fragmentShader.includes('{vec2 q=vCl.xy;float m=0.;int pr=int(uPrint+.5);'));
  for (const k of ['uFoldA', 'uFoldB', 'uSole', 'uHemF']) assert.ok(sh.uniforms[k], `${k} bound`);
  const boot = clothMaterial({ t: 'boots', mat: 'leather', col: '#2a2420', shell: 'feet', h: 0.24 }).userData.cloth;
  assert.equal(boot.uSole.value.w, 1, 'the boots\' sole');
  const c = boot.uSoleC.value;
  assert.ok(0.2126 * c.x + 0.7152 * c.y + 0.0722 * c.z > 0.04, 'a rubber\'s colour, not a black slab');
});

test('the painted soldier\'s boots: his soles drawn as his boot with a sole band, not his kit\'s black polymer', () => {
  // (a made-up legs mesh: two sole points under the boots, one at his chest, one boot point)
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0.125, 0.005, 0.05, -0.12, 0.012, 0.1, 0.1, 1.2, 0.1, 0.125, 0.1, 0.05]), 3));
  g.setAttribute('aId', new THREE.BufferAttribute(new Float32Array([5, 5, 5, 11]), 1));
  assert.equal(soleAsBoot(g), 2);
  assert.deepEqual([...g.attributes.aId.array], [11, 11, 5, 11]);
  assert.equal(soleAsBoot(g), 2, 'once');
  const SH = readFileSync(new URL('../src/operator/shader.js', import.meta.url), 'utf8');
  assert.match(SH, /\$\{SOLE_GLSL\}\n?\s*float dust=/, 'the band in the boot\'s branch, under its dust');
});

test('a coarse hand\'s fingers read apart: the low mesh\'s grooves baked, the fine mesh left alone', async () => {
  const digits = digitJointList(humanDetailRig());
  const lines = fingerLines(digits);
  assert.equal(lines.length, 8, 'four fingers a hand');
  const doc = installFakeDom();
  const mk = doc.createElement.bind(doc);
  const ctx = new Proxy({}, { get: () => () => ({ addColorStop() {} }) });
  doc.createElement = (t) => Object.assign(mk(t), t === 'canvas' ? { getContext: () => ctx } : {});
  globalThis.requestAnimationFrame ??= (f) => setTimeout(f, 0);
  const lo = await loadOperatorAssets({ lod: 'low', sync: true, distant: false });
  const h = lo.person[3];
  assert.ok(meanEdge(h) >= GROOVES.coarse, `the low hands are coarse: ${meanEdge(h)}`);
  assert.ok(h.userData.grooves > 40, `grooves baked at load: ${h.userData.grooves}`);
  const ao = h.attributes.aAO.array;
  let dark = 0;
  for (let i = 0; i < ao.length; i++) if (ao[i] < 0.6) dark++;
  assert.ok(dark > 10, 'some dark');
  // a fine mesh: nothing
  const fine = new THREE.BufferGeometry();
  const P = [], I = [];
  for (let i = 0; i < 40; i++) for (let j = 0; j < 40; j++) P.push(-0.1 + i * 0.002, 1.1, 0.25 + j * 0.002);
  for (let i = 0; i < 39; i++) for (let j = 0; j < 39; j++) I.push(i * 40 + j, i * 40 + j + 1, (i + 1) * 40 + j);
  fine.setAttribute('position', new THREE.BufferAttribute(new Float32Array(P), 3));
  fine.setAttribute('aAO', new THREE.BufferAttribute(new Float32Array(1600).fill(1), 1));
  fine.setIndex(I);
  assert.equal(fingerGrooves(fine, digits), 0, 'a fine mesh untouched');
});
