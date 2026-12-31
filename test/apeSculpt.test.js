import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { sculpt, fieldAt } from '../src/render/sculpt.js';
import { BONES, BI, APE_BUILDS, buildNumbers, buildOf, restOf, primsOf, faceOf } from '../src/render/apeAnatomy.js';
import { faceParts } from '../src/render/creatureSculpt.js';
import { poseOf, solvePose, blendPose } from '../src/render/apePose.js';
import { ApeRenderer, apeTemplate, APE_TIERS } from '../src/render/apes.js';
import { FISH_TIERS } from '../src/render/seaLife.js';
import { QUALITY_LEVELS } from '../src/render/quality.js';
// (the builds' numbers: their figures' variants, FEAT-200: creatures/animals/gorilla-silverback, chimpanzee)
const BUILDS = Object.fromEntries(APE_BUILDS.map((b) => [b, buildNumbers(b)]));

/** The great apes sculpted (render/sculpt.js, render/apeAnatomy.js, render/apePose.js, render/apes.js). */
const span = (M, axis, pick = () => true) => {
  let lo = Infinity, hi = -Infinity;
  for (let v = 0; v < M.vertices; v++) {
    if (!pick(M.position[v * 3], M.position[v * 3 + 1], M.position[v * 3 + 2], v)) continue;
    lo = Math.min(lo, M.position[v * 3 + axis]);
    hi = Math.max(hi, M.position[v * 3 + axis]);
  }
  return [lo, hi];
};

test('the sculpt: melted prims meshed as one closed skin, its normals out, its weights whole', () => {
  // two balls melted into one body, a hollow cut in it
  const prims = [
    { type: 'ell', c: [0, 0, 0], r: [0.1, 0.1, 0.1], k: 0.04, bone: 1, col: [1, 0, 0], fur: 0.02 },
    { type: 'cap', a: [0.12, 0, 0], b: [0.3, 0, 0], ra: 0.05, rb: 0.03, k: 0.04, bone: 1, boneB: 2, col: [0, 0, 1], fur: 0 },
    { type: 'ell', c: [0, 0.1, 0], r: [0.03, 0.03, 0.03], k: 0.01, carve: true },
  ];
  const M = sculpt(prims, { cell: 0.008 });
  assert.ok(M.vertices > 800 && M.triangles > 1600, `${M.vertices} vertices, ${M.triangles} triangles`);
  // closed: every edge between two triangles
  const edges = new Map();
  for (let t = 0; t < M.index.length; t += 3)
    for (let e = 0; e < 3; e++) {
      const a = M.index[t + e], b = M.index[t + ((e + 1) % 3)];
      const key = a < b ? a * 1e6 + b : b * 1e6 + a;
      edges.set(key, (edges.get(key) ?? 0) + 1);
    }
  let open = 0;
  for (const n of edges.values()) if (n !== 2) open++;
  assert.ok(open / edges.size < 0.002, `${open} of ${edges.size} edges not between two faces`);
  // the faces wound outwards, with the normals; the surface on the field's zero
  let out = 0, off = 0;
  const P = (i) => [M.position[i * 3], M.position[i * 3 + 1], M.position[i * 3 + 2]];
  for (let t = 0; t < M.index.length; t += 3) {
    const a = P(M.index[t]), b = P(M.index[t + 1]), c = P(M.index[t + 2]);
    const n = [(b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1]), (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]), (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])];
    const i = M.index[t];
    if (n[0] * M.normal[i * 3] + n[1] * M.normal[i * 3 + 1] + n[2] * M.normal[i * 3 + 2] > 0) out++;
  }
  assert.ok(out / M.triangles > 0.995, `${((100 * out) / M.triangles).toFixed(1)} % of the faces out`);
  for (let v = 0; v < M.vertices; v += 7) off = Math.max(off, Math.abs(fieldAt(prims, ...P(v))));
  assert.ok(off < 0.006, `on the surface (${off.toFixed(4)} m off at most)`);
  // melted: thicker at the join than the cap alone; the hollow is there
  assert.ok(fieldAt(prims, 0.1, 0.052, 0) < 0 && fieldAt([prims[0]], 0.1, 0.052, 0) > 0 && fieldAt([prims[1]], 0.1, 0.052, 0) > 0, 'the join filled in');
  assert.ok(fieldAt(prims, 0, 0.095, 0) > 0, 'the hollow cut');
  // the weights: whole; the ball its bone, the cap from one to the next; colours and fur run into each other
  let end = 0;
  for (let v = 0; v < M.vertices; v++) {
    let s = 0;
    for (let k = 0; k < 4; k++) s += M.skinWeight[v * 4 + k];
    assert.ok(Math.abs(s - 1) < 1e-4);
    if (M.position[v * 3] > 0.29) {
      for (let k = 0; k < 4; k++) if (M.skinIndex[v * 4 + k] === 2) end = Math.max(end, M.skinWeight[v * 4 + k]);
      assert.ok(M.color[v * 3 + 2] > 0.9 && M.fur[v] < 0.002);
    }
    if (M.position[v * 3] < -0.08) assert.ok(M.color[v * 3] > 0.9 && M.fur[v] > 0.018 && M.skinIndex[v * 4] === 1);
  }
  assert.ok(end > 0.95, 'the far end on the second bone');
});

test('a gorilla’s anatomy: not tubes: broad shoulders, long arms, short legs, a crest, a face, hands with fingers', () => {
  const rest = restOf('silverback');
  assert.equal(rest.length, BONES.length);
  const arm = Math.hypot(...[0, 1, 2].map((k) => rest[BI.foreArmL][k] - rest[BI.upperArmL][k])) + Math.hypot(...[0, 1, 2].map((k) => rest[BI.handL][k] - rest[BI.foreArmL][k]));
  const leg = Math.hypot(...[0, 1, 2].map((k) => rest[BI.shinL][k] - rest[BI.thighL][k])) + Math.hypot(...[0, 1, 2].map((k) => rest[BI.footL][k] - rest[BI.shinL][k]));
  assert.ok(arm / leg > 1.3, `its arms longer than its legs (${(arm / leg).toFixed(2)} ×)`);
  const P = primsOf('silverback');
  const body = sculpt(P.body, { cell: 0.025 });
  // the chest: broader than deep, broader than the hips; the belly out before it
  const chestY = rest[BI.spine2][1] + 0.08, hipY = rest[BI.pelvis][1];
  const at = (y0) => (x, y) => Math.abs(y - y0) < 0.03 && Math.abs(x) < 0.3;
  const cw = span(body, 0, at(chestY)), cd = span(body, 2, at(chestY)), hw = span(body, 0, (x, y) => Math.abs(y - hipY) < 0.03 && Math.abs(x) < 0.36);
  assert.ok((cw[1] - cw[0]) / (cd[1] - cd[0]) > 1.15, `the chest broader than deep (${(cw[1] - cw[0]).toFixed(2)} × ${(cd[1] - cd[0]).toFixed(2)})`);
  const shoulders = span(body, 0, (x, y) => Math.abs(y - rest[BI.upperArmL][1]) < 0.04);
  assert.ok(shoulders[1] - shoulders[0] > (hw[1] - hw[0]) * 1.3 && shoulders[1] - shoulders[0] > 0.7, `the shoulders ${(shoulders[1] - shoulders[0]).toFixed(2)} m across, the hips ${(hw[1] - hw[0]).toFixed(2)}`);
  // (a tube's section is a circle: its outline's radius the same all round; a sculpted trunk's is not)
  let rmin = Infinity, rmax = 0;
  for (let v = 0; v < body.vertices; v++) {
    const x = body.position[v * 3], y = body.position[v * 3 + 1], z = body.position[v * 3 + 2];
    if (Math.abs(y - (rest[BI.spine1][1] + 0.04)) > 0.02 || Math.abs(x) > 0.3) continue;
    const r = Math.hypot(x, z - 0.02);
    rmin = Math.min(rmin, r);
    rmax = Math.max(rmax, r);
  }
  assert.ok(rmax / rmin > 1.25, `the trunk's section no circle (${rmin.toFixed(2)}..${rmax.toFixed(2)} m)`);
  // the head: a silverback's crest higher than a female's; a bare face; two eyes; nostrils and a mouth cut
  const head = sculpt(P.head, { cell: 0.007 });
  const headF = sculpt(primsOf('female').head, { cell: 0.007 });
  assert.ok(span(head, 1)[1] > span(headF, 1)[1] + 0.03, 'his crest');
  let face = 0, eyes = [0, 0], dark = 0;
  for (let v = 0; v < head.vertices; v++) {
    const x = head.position[v * 3], z = head.position[v * 3 + 2];
    if (head.bare[v] > 0.6 && z > rest[BI.head][2] + 0.05) face++;
    if (head.bare[v] > 0.9 && head.color[v * 3] < BUILDS.silverback.face[0] * 0.6) dark++;
  }
  // (the eyes are built with the face's parts, render/creatureSculpt.js: an eyeball each side)
  const fp = faceParts(faceOf('silverback'));
  for (let v = 0; v < fp.vertices; v++) if (fp.bare[v] > 2.9) eyes[fp.position[v * 3] > 0 ? 0 : 1]++;
  assert.ok(eyes[0] > 40 && eyes[1] > 40, `two eyes (${eyes})`);
  assert.ok(face > 1500, `a bare face (${face} vertices)`);
  assert.ok(dark > 20, 'the sockets, the nostrils and the mouth darker in it');
  // the muzzle out before the brow
  assert.ok(span(head, 2, (x, y) => y < rest[BI.head][1] + 0.04)[1] > span(head, 2, (x, y) => y > rest[BI.head][1] + 0.1)[1] + 0.02, 'the muzzle forward');
  // a hand: four fingers apart (across them half-way down, the skin is in four pieces), a thumb
  const hand = sculpt(P.hands[0], { cell: 0.005 });
  const A = [0.42, -0.9075, 0];
  const J = P.joints;
  const along = (x, y, z) => (x - J.KN[0]) * A[0] + (y - J.KN[1]) * A[1] + (z - J.KN[2]) * A[2];
  const zs = [];
  for (let v = 0; v < hand.vertices; v++) {
    const p = [hand.position[v * 3], hand.position[v * 3 + 1], hand.position[v * 3 + 2]];
    if (Math.abs(along(...p) - 0.085) < 0.006) zs.push(p[2]);
  }
  zs.sort((a, b) => a - b);
  let pieces = 1;
  for (let i = 1; i < zs.length; i++) if (zs[i] - zs[i - 1] > 0.004) pieces++;
  assert.equal(pieces, 4, `four fingers (${pieces} pieces across them)`);
  let thumb = 0;
  for (let v = 0; v < hand.vertices; v++) for (let k = 0; k < 4; k++) if (hand.skinIndex[v * 4 + k] === BI.thumbL && hand.skinWeight[v * 4 + k] > 0.5) thumb++;
  assert.ok(thumb > 30, 'a thumb on its own bone');
  // its hand is not oversized: a fifth of its arm or so
  const hl = span(hand, 1, (x, y, z, v) => hand.bare[v] > 0.5);
  assert.ok((hl[1] - hl[0]) / arm > 0.18 && (hl[1] - hl[0]) / arm < 0.36, `its hand ${(hl[1] - hl[0]).toFixed(2)} m on an arm of ${arm.toFixed(2)}`);
});

test('the builds: a silverback’s saddle, a female, a young one with a big head, a chimpanzee’s ears and pale face', () => {
  assert.equal(buildOf('gorilla', 'silverback'), 'silverback');
  assert.equal(buildOf('gorilla', 'young'), 'young');
  assert.equal(buildOf('chimpanzee', 'silverback'), 'chimpanzee');
  assert.equal(buildOf('chimpanzee', 'young'), 'chimpanzeeYoung');
  const tier = APE_TIERS.lowest;
  const silver = (b) => {
    const M = apeTemplate(b, tier).sculptLod(1);
    let n = 0, back = 0;
    for (let v = 0; v < M.vertices; v++)
      if (M.color[v * 3] > 0.12 && M.bare[v] < 0.3) {
        n++;
        if (M.position[v * 3 + 2] < 0) back++;
      }
    return { n, back, M };
  };
  const S = silver('silverback'), F = silver('female');
  assert.ok(S.n > 30 && S.back === S.n, `his saddle of silver, on his back (${S.n} vertices)`);
  assert.equal(F.n, 0, 'a female has none');
  // the young: its head big on its body
  const headK = (b) => {
    const P = primsOf(b);
    const h = sculpt(P.head, { cell: 0.012 }), body = sculpt(P.body, { cell: 0.03 });
    const rest = restOf(b);
    const hw = span(h, 0, (x, y) => y > rest[BI.head][1] + 0.02), sw = span(body, 0);
    return (hw[1] - hw[0]) / (sw[1] - sw[0]);
  };
  assert.ok(headK('young') > headK('silverback') * 1.25, 'a young one’s big head');
  assert.ok(BUILDS.chimpanzee.ears > BUILDS.silverback.ears * 2 && BUILDS.chimpanzee.face[0] > BUILDS.silverback.face[0] * 3);
});

test('its poses: every one solved; on its knuckles on all fours; its limbs reach their aims; its feet planted as it walks', () => {
  const rest = restOf('silverback');
  const anims = ['stand', 'walk', 'run', 'carry', 'sit', 'eat', 'gather', 'groom', 'groomed', 'climb', 'rise', 'beat', 'throw', 'slap', 'call', 'alert', 'dead'];
  for (const anim of anims)
    for (const phase of [0, 0.3, 0.7]) {
      const P = poseOf({ anim, phase, seed: 0.3, p: [0, 0, 0], yaw: 0, look: [3, 1, 2] }, 1.7);
      const S = solvePose(rest, P);
      for (let i = 0; i < BONES.length; i++) {
        assert.ok(S.pos[i].every(Number.isFinite) && S.quat[i].every(Number.isFinite), `${anim}: finite`);
        assert.ok(Math.abs(Math.hypot(...S.quat[i]) - 1) < 1e-6, `${anim}: a turn`);
      }
      // the bones keep their lengths (a limb is not stretched to its aim)
      for (const [a, b] of [['upperArmL', 'foreArmL'], ['foreArmL', 'handL'], ['thighR', 'shinR'], ['shinR', 'footR']]) {
        const L0 = Math.hypot(...[0, 1, 2].map((k) => rest[BI[a]][k] - rest[BI[b]][k])), L = Math.hypot(...[0, 1, 2].map((k) => S.pos[BI[a]][k] - S.pos[BI[b]][k]));
        assert.ok(Math.abs(L - L0) < 1e-6, `${anim}: ${a} its length`);
      }
    }
  // standing on all fours: the shoulders over the hips' height (the back slopes down to them), the head up
  const S = solvePose(rest, poseOf({ anim: 'stand', phase: 0, seed: 0 }, 0));
  assert.ok(S.pos[BI.upperArmL][1] > S.pos[BI.thighL][1] + 0.2, 'the shoulders higher than the hips');
  assert.ok(S.pos[BI.head][1] > S.pos[BI.upperArmL][1], 'the head carried over them');
  // on its knuckles: the wrists up, the fingers' middle joints down by the ground, their tips curled back under
  for (const s of ['L', 'R']) {
    const wr = S.pos[BI['hand' + s]], kn = S.pos[BI['fingA' + s]], mid = S.pos[BI['fingB' + s]];
    assert.ok(wr[1] > 0.15 && mid[1] > 0 && mid[1] < 0.05, `${s}: its weight on the middle joints (${mid[1].toFixed(3)} m up)`);
    assert.ok(kn[1] > mid[1] && kn[1] < wr[1]);
    const P = poseOf({ anim: 'stand', phase: 0, seed: 0 }, 0);
    assert.ok(Math.hypot(...[0, 1, 2].map((k) => wr[k] - P['h' + s][k])) < 0.01, 'the wrist at its aim');
    assert.ok(Math.hypot(...[0, 1, 2].map((k) => S.pos[BI['foot' + s]][k] - P['f' + s][k])) < 0.01, 'the ankle at its aim');
  }
  // upright it stands taller than on all fours
  const U = solvePose(rest, poseOf({ anim: 'rise', phase: 0, seed: 0 }, 0));
  assert.ok(U.pos[BI.head][1] > S.pos[BI.head][1] + 0.25, `risen (${U.pos[BI.head][1].toFixed(2)} m against ${S.pos[BI.head][1].toFixed(2)})`);
  // walking: each limb on the ground most of its stride, going back at one speed under the body; never fewer than two down
  const N = 200;
  const down = { hL: 0, hR: 0, fL: 0, fR: 0 };
  let least = 4;
  const zs = [];
  for (let i = 0; i < N; i++) {
    const P = poseOf({ anim: 'walk', phase: i / N, seed: 0 }, 0);
    let n = 0;
    for (const k of Object.keys(down)) if (P[k][1] <= (k[0] === 'h' ? 0.196 : 0.086)) (down[k]++, n++);
    least = Math.min(least, n);
    zs.push(P.fL[2]);
  }
  for (const k of Object.keys(down)) assert.ok(down[k] / N > 0.58 && down[k] / N < 0.72, `${k} planted ${(100 * down[k]) / N} % of its stride`);
  assert.ok(least >= 2, `${least} limbs down at the least`);
  const dz = [];
  for (let i = 1; i < N * 0.6; i++) dz.push(zs[i] - zs[i - 1]);
  assert.ok(Math.max(...dz) < 0 && Math.max(...dz) / Math.min(...dz) > 0.9, 'a planted foot goes back at one speed');
  // one pose runs into the next
  const A = poseOf({ anim: 'sit', phase: 0, seed: 0 }, 0), B2 = poseOf({ anim: 'rise', phase: 0, seed: 0 }, 0);
  const h0 = A.hip[1];
  blendPose(A, B2, 0.5);
  assert.ok(A.hip[1] > h0 && A.hip[1] < B2.hip[1]);
});

test('quality scales with the hardware: finer sculpts, more hair and further on a better tier; three levels of detail', () => {
  assert.deepEqual(Object.keys(APE_TIERS), QUALITY_LEVELS);
  assert.deepEqual(Object.keys(FISH_TIERS), QUALITY_LEVELS);
  let last = null;
  for (const name of [...QUALITY_LEVELS].reverse()) {
    const t = APE_TIERS[name], f = FISH_TIERS[name];
    if (last) {
      assert.ok(t.cell < last.t.cell && t.shells > last.t.shells && t.lod[0] > last.t.lod[0] && t.far > last.t.far, name);
      assert.ok(f.far > last.f.far && f.frac >= last.f.frac, `${name}: more fish from further`);
    }
    last = { t, f };
  }
  const lo = apeTemplate('silverback', APE_TIERS.lowest), hi = apeTemplate('silverback', APE_TIERS.high);
  const tl = [0, 1, 2].map((l) => lo.sculptLod(l).triangles);
  assert.ok(tl[0] > tl[1] * 1.8 && tl[1] > tl[2], `the levels of detail (${tl})`);
  assert.ok(tl[2] < 5000, `the far one light (${tl[2]} triangles)`);
  const th = hi.sculptLod(1).triangles;
  assert.ok(th > tl[1] * 1.5, `a better tier a finer skin (${th} against ${tl[1]} at the middle level)`);
});

test('drawn: a draw an ape (and one for its hair near), by its distance; what it holds; the cost a frame bounded', () => {
  const g = new THREE.Group();
  const R = new ApeRenderer(g);
  R.setQuality({ name: 'lowest' });
  const roles = ['silverback', 'female', 'female', 'blackback', 'young', 'young'];
  const anims = ['walk', 'eat', 'groom', 'sit', 'climb', 'run'];
  const apes = roles.map((role, i) => ({ species: 'gorilla', role, size: role === 'young' ? 0.5 : role === 'female' ? 0.8 : 1, p: [i * 2, 0, 0], yaw: i, anim: anims[i], phase: 0.3, speed: 1, seed: i / 7, carry: i === 1 ? { kind: 'stems' } : null, look: [0, 1, 5] }));
  const w = { apes, apeThrown: [{ kind: 'branch', p: [1, 1, 1], rot: [0, 0, 0], size: 1, landed: false }] };
  const eye = new THREE.Vector3(5, 1.5, 60);
  R.update(w, 0, 1 / 60, eye);
  assert.equal(R.stats.apes, 6);
  assert.equal(R.stats.drawn, 6);
  const far = R.stats.triangles;
  assert.ok(far < 6 * 5000, `far off: ${far} triangles for six`);
  assert.equal(R.stats.calls, 7, 'a draw each, and the branch in the air');
  // near: finer, with their hair (sculpted one a frame at most), the stems in her hand
  eye.set(5, 1.5, 2);
  for (let i = 0; i < 40; i++) R.update(w, i / 60, 1 / 60, eye);
  assert.ok(R.stats.triangles > far * 3, `near: ${R.stats.triangles} triangles`);
  // (each near one its skin and its hair; the stems; the branch in the air)
  const furs = [...R.figs.values()].filter((f) => f.fur?.visible).length;
  assert.ok(furs >= 3, `hair on the near ones (${furs})`);
  // (WP-ANIMALHEADS3: each near one's close face too, its ten meshes at its two finer sculpt levels only, known-limitations;
  // far off none: the seven draws above)
  const close = [...R.figs.values()].reduce((s, f) => s + (f.root.visible && f.close?.face.on ? f.close.face.extras.length : 0), 0);
  assert.ok(close > 0 && close <= 10 * 6, `the near ones' close faces (${close})`);
  assert.equal(R.stats.calls, 6 + furs + 2 + close);
  const F = R.figs.get(apes[1]);
  assert.ok(F.held.visible && F.fur.geometry.userData.shells >= 1);
  // the budget: the nearest on high no more than ~120k triangles, its hair included
  const H = new ApeRenderer(new THREE.Group());
  const one = { apes: [{ species: 'gorilla', role: 'silverback', size: 1, p: [0, 0, 0], yaw: 0, anim: 'stand', phase: 0, seed: 0.1 }] };
  for (let i = 0; i < 3; i++) H.update(one, i / 60, 1 / 60, new THREE.Vector3(0, 1.3, 1.5));
  assert.equal([...H.figs.values()][0].lod, 0);
  assert.ok(H.stats.triangles > 40000 && H.stats.triangles < 120000, `the nearest silverback on high: ${H.stats.triangles} triangles`);
  for (const f of R.figs.values()) for (const b of f.bones) assert.ok(Number.isFinite(b.position.x + b.quaternion.w));
  g.updateMatrixWorld(true);
  const N = 300;
  const t0 = performance.now();
  for (let i = 0; i < N; i++) {
    for (const m of apes) m.phase = (m.phase + 0.01) % 1;
    R.update(w, i / 60, 1 / 60, eye);
  }
  const ms = (performance.now() - t0) / N;
  assert.ok(ms < 1.5, `${ms.toFixed(3)} ms a frame to pose six apes`);
  // past its far distance: not drawn; gone from the world: its figure gone
  eye.set(5, 1.5, 900);
  R.update(w, 9, 1 / 60, eye);
  assert.equal(R.stats.drawn, 0);
  w.apes = apes.slice(0, 2);
  w.apeThrown = [];
  eye.set(5, 1.5, 20);
  R.update(w, 9, 1 / 60, eye);
  assert.equal(R.figs.size, 2);
  assert.equal(R.thrown.size, 0);
  R.dispose();
  assert.equal(g.children.length, 0);
});

test('the apes and monkeys from their files (FEAT-200): every build a variant of its figure, its prims checked, the worker sent them', async () => {
  const { readFileSync } = await import('node:fs');
  const { readFigure, checkFigure } = await import('../src/objects/figureFile.js');
  const { checkSculptPrims } = await import('../src/objects/fileCheck.js');
  const { apeFigureOf, apeVariant } = await import('../src/render/apeAnatomy.js');
  const { MONKEY_SPECIES, monkeyFigureOf, MBONES } = await import('../src/render/monkeyAnatomy.js');
  const { sculptData, apeSculpt } = await import('../src/render/creatureSculpt.js');
  const read = (id) => new Uint8Array(readFileSync(new URL(`../public/library/objects/${id}/figure.glb`, import.meta.url)));
  for (const b of APE_BUILDS) {
    const F = readFigure(read(apeFigureOf(b)));
    assert.equal(F.data.kind, 'sculpt');
    assert.deepEqual(F.data.bones, BONES.map(([n]) => n), 'its bones the skeleton’s');
    assert.ok(F.data.variants[b], `${b}: a variant of ${apeFigureOf(b)}`);
    // (FEAT-233 T6: the variant, its teeth set resolved into it for the worker: the kind's, anatomy/teeth/ape)
    const D = sculptData('ape', b), V = apeVariant(b), noSet = (X) => ({ ...X, face: { ...X.face, teeth: { ...X.face.teeth, set: null } } });
    assert.deepEqual(noSet(D), noSet(V));
    assert.equal(D.face.teeth.set.id, 'anatomy/teeth/ape');
  }
  for (const b of MONKEY_SPECIES) assert.deepEqual(readFigure(read(monkeyFigureOf(b))).data.bones, MBONES.map(([n]) => n));
  for (const id of ['creatures/animals/gorilla-silverback', 'creatures/animals/chimpanzee', ...MONKEY_SPECIES.map(monkeyFigureOf)]) {
    const B = read(id);
    assert.deepEqual(checkFigure(B), [], id);
    assert.deepEqual(checkSculptPrims(readFigure(B).data), [], id);
  }
  // (a broken one caught: a prim of no type, a bone past the skeleton, a NaN)
  const D = readFigure(read('creatures/animals/monkey-langur')).data;
  D.variants.langur.prims.body[0].type = 'box';
  D.variants.langur.prims.head[1].bone = 99;
  D.variants.langur.prims.hands[0][0].a[1] = NaN;
  assert.equal(checkSculptPrims(D).length, 4);
  // (the sculpt is the data it is given: what the worker is sent)
  const V = structuredClone(apeVariant('young'));
  const a = apeSculpt('young', 4.2), b = apeSculpt('young', 4.2, V);
  assert.deepEqual([...b.position], [...a.position]);
  // (an unknown build: its figure's default)
  assert.equal(apeVariant('nonsense'), apeVariant('silverback'));
});
