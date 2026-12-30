import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseIctHead, setIctHead, ictShape, ictCoeffs, skinEndOf, headToFigure, jawLine } from '../src/operator/ictHead.js';
import { strandArrays, scalpMask, ictSkull, bodyCapsules } from '../src/operator/hairStrands.js';
import { beardCardArrays, faceGuideArrays } from '../src/operator/hairCards.js';
import { fromHead, fromHeadDir, toHead } from '../src/operator/hairBuild.js';
import {
  LOCKS, RING_BONES, LOCK_BONES, BEARD_BONES, SIM, depthIn, headColliders, scalpLockGroups, beardLockGroups, lockRest, lockSkin, hairSkin, lockSims, lockBase, resampleFrom,
} from '../src/operator/hairChains.js';
import { SWING, swingLevel, swingReach } from '../src/sim/hairSwing.js';
import { QUALITY_PRESETS } from '../src/render/quality.js';
import { resolveGroom } from '../src/sim/groom.js';
import { withGuideEdit } from '../src/sim/hairGuideEdits.js';

// WP-HAIRCHAINS (FEAT-374, round 333; the lead's triage of the user's 728-730, 2026-12-30): a long beard, a fringe, a bob's
// sides and a bun or an updo swing on chains of their own at the close rungs, as long scalp hair does on its ring (with the
// head's motion, the wind and gravity, kept off the face, the neck, the chest and the shoulders); farther away the shader's
// bend. How far the hair swings fully and sways cheaply is the tier's (render/quality.js figureLadder.hairSwing, the numbers
// in hairSwing.json lod.steps).

const DIR = new URL('../public/library/objects/anatomy/heads/ict-face/', import.meta.url);
const META = JSON.parse(readFileSync(new URL('head.json', DIR), 'utf8'));
const BIN = readFileSync(new URL('head.bin', DIR));
const D = setIctHead(parseIctHead(META, BIN.buffer.slice(BIN.byteOffset, BIN.byteOffset + BIN.byteLength)));
const H = ictShape(D, ictCoeffs(D)), n = D.n, se = skinEndOf(D), I = D.idx;
const P = headToFigure(H, n);
// (the scalp's guides do not read the normals; the beard's do: the head's own, from its triangles)
const N = new Float32Array(n * 3);
for (let t = 0; t < I.length; t += 3) {
  const [a, b, c] = [I[t], I[t + 1], I[t + 2]];
  const e1 = [0, 1, 2].map((k) => P[b * 3 + k] - P[a * 3 + k]), e2 = [0, 1, 2].map((k) => P[c * 3 + k] - P[a * 3 + k]);
  const nn = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
  for (const v of [a, b, c]) for (let k = 0; k < 3; k++) N[v * 3 + k] += nn[k];
}
for (let i = 0; i < n; i++) {
  const l = Math.hypot(N[i * 3], N[i * 3 + 1], N[i * 3 + 2]) || 1;
  for (let k = 0; k < 3; k++) N[i * 3 + k] /= l;
}
const RAG = JSON.parse(readFileSync(new URL('../public/examples/rigs/human.rig.json', import.meta.url), 'utf8')).rigs.human.ragdoll;
const caps = bodyCapsules(RAG);
const headCols = headColliders(fromHead, fromHeadDir);
const allCols = [...caps, ...headCols];
const sm = (i) => scalpMask([H[i * 3], H[i * 3 + 1], H[i * 3 + 2]]);
const BONES = { head: 5, neck: 4, chest: 3, nFig: 22 };
const src = { P, N, I, H, tri: (a, b, c) => (a < se && b < se && c < se ? Math.min(sm(a), sm(b), sm(c)) : 0), skull: ictSkull(H, se), caps, bones: BONES };
const built = {};
const hair = (style) => (built[style] ??= strandArrays(src, resolveGroom('human', { hair: style, hairColour: '#3b2a1a' }, null), style, { seed: 3 }));
const ID = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
const NECK = [0, 1.47, 0.005];
/** A turn about the figure's x through a pivot (bowing forward for a > 0), column-major. */
const turnX = (a, c = NECK) => {
  const co = Math.cos(a), si = Math.sin(a);
  return [1, 0, 0, 0, 0, co, si, 0, 0, -si, co, 0, 0, c[1] - co * c[1] + si * c[2], c[2] - si * c[1] - co * c[2], 1];
};
/** A turn about the figure's vertical through a pivot. */
const turnY = (a, c = NECK) => {
  const co = Math.cos(a), si = Math.sin(a);
  return [co, 0, -si, 0, 0, 1, 0, 0, si, 0, co, 0, c[0] - co * c[0] - si * c[2], 0, c[2] + si * c[0] - co * c[2], 1];
};
const moved = (x) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, 0, 0, 1];
const env = (x, level = 'chain', style = 'bob') => ({ world: moved(x), wind: [0, 0, 0, 0], style, wet: 0, shelter: 1, level });

test('the rules: the locks in hairStyles.json, their swing in hairSwing.json, the swing\'s reach by the tier (a step a tier: ultra farthest, then high, medium the 6 m and 20 m reference, low and lowest nearer)', () => {
  for (const k of ['links', 'max', 'beardMax', 'bins', 'from', 'minLen', 'minDrop', 'minGuides', 'fringeArc', 'reach', 'band']) assert.ok(LOCKS[k] != null, k);
  for (const c of ['fringe', 'lock', 'knot', 'beard']) assert.ok(LOCKS.classes[c].sim.follow, c);
  assert.ok(LOCKS.colliders.skull && LOCKS.colliders.chin, 'the skull and the chin\'s neck');
  assert.equal(RING_BONES, SIM.chains * SIM.links);
  assert.equal(LOCK_BONES, LOCKS.max * LOCKS.links);
  assert.equal(BEARD_BONES, LOCKS.beardMax * LOCKS.links);
  for (const s of ['fringe', 'knot', 'beard']) assert.ok(SWING.styles[s].k[0] >= SWING.styles[s].k[1], `${s}: its swing`);
  assert.ok(SWING.styles.knot.max[1] < SWING.styles.fringe.max[1] && SWING.styles.fringe.max[1] < SWING.styles.beard.max[1], 'a knot barely, a fringe a little, a beard more');
  // the tiers
  const reach = Object.fromEntries(['ultra', 'high', 'medium', 'low', 'lowest'].map((t) => [t, swingReach(QUALITY_PRESETS[t].figureLadder.hairSwing)]));
  assert.deepEqual(reach.medium, { chain: 6, sway: 20 }, 'medium: the reference');
  assert.ok(reach.high.chain > reach.medium.chain && reach.high.sway > reach.medium.sway, 'high farther than medium (a visible step a tier)');
  assert.ok(reach.ultra.chain > reach.high.chain && reach.ultra.sway > reach.high.sway, 'ultra farther than high');
  assert.ok(reach.low.chain < reach.medium.chain && reach.lowest.chain <= reach.low.chain && reach.lowest.sway < reach.low.sway, 'low and lowest nearer');
  assert.deepEqual(swingReach(undefined), swingReach(SWING.lod.steps.default), 'no tier: the default step');
  // the level by the reach
  assert.equal(swingLevel('dyn', 7, SWING, reach.ultra), 'chain', 'ultra swings fully at 7 m');
  assert.equal(swingLevel('dyn', 7, SWING, reach.medium), 'sway', 'medium sways at 7 m');
  assert.equal(swingLevel('settle', 2, SWING, reach.lowest), 'sway', 'lowest: no full swing');
  assert.equal(swingLevel('dyn', 25, SWING, reach.ultra), 'sway', 'ultra sways at 25 m');
  assert.equal(swingLevel('dyn', 25, SWING, reach.medium), 'none', 'medium: the shader\'s bend alone at 25 m');
  assert.equal(swingLevel('rigid', 1, SWING, reach.ultra), 'none', 'painted: none');
  // every tier has the step (no Graphics switch: the tier's ladder)
  for (const t of Object.keys(QUALITY_PRESETS)) if (QUALITY_PRESETS[t].figureLadder) assert.equal(typeof QUALITY_PRESETS[t].figureLadder.hairSwing, 'number', t);
});

test('the scalp\'s locks: a bob on locks alone (a fringe and its sides), a bun and an updo on their knot, long hair on its ring alone', () => {
  const bob = hair('bob').userData;
  assert.equal(bob.chains, null, 'a bob has no ring (sim.ring false)');
  assert.ok(bob.locks, 'a bob hangs on locks');
  const cls = bob.locks.sets.map((s) => s.cls);
  assert.ok(cls.includes('fringe') && cls.includes('lock'), cls.join(','));
  assert.ok(bob.locks.K <= LOCKS.max && bob.locks.N === LOCKS.links);
  for (const style of ['bun', 'updo']) {
    const L = hair(style).userData.locks;
    assert.ok(L && L.sets.length === 1 && L.sets[0].cls === 'knot' && L.K === 1, `${style}: one knot`);
  }
  for (const style of ['long', 'longWoman', 'ponytail', 'braids']) assert.equal(hair(style).userData.locks, null, `${style}: all of it on the ring`);
  // the fringe in front, the sides to the sides (figure +z in front)
  const c = fromHead([0, 0, 0]);
  const F = bob.locks.sets.find((s) => s.cls === 'fringe').ch, Ls = bob.locks.sets.find((s) => s.cls === 'lock').ch;
  for (let i = 0; i < F.K; i++) assert.ok(F.pts[i * (F.N + 1) * 3 + 2] > c[2], 'a fringe\'s root in front of the head\'s middle');
  assert.ok(Array.from({ length: Ls.K }, (_, i) => Math.abs(Ls.pts[i * (Ls.N + 1) * 3] - c[0])).some((x) => x > 0.06), 'a lock at the side');
  // each lock's tip below its root (it hangs)
  for (const s of bob.locks.sets) for (let i = 0; i < s.ch.K; i++) assert.ok(s.ch.pts[(i * (s.ch.N + 1) + s.ch.N) * 3 + 1] < s.ch.pts[i * (s.ch.N + 1) * 3 + 1], `${s.cls} ${i} hangs`);
  // at rest out of the colliders (the body's, the skull's, the chin's)
  for (const s of bob.locks.sets)
    for (let k = 0; k < s.ch.K * (s.ch.N + 1); k++) {
      if (k % (s.ch.N + 1) === 0) continue;
      const p = [s.ch.pts[k * 3], s.ch.pts[k * 3 + 1], s.ch.pts[k * 3 + 2]];
      for (const col of allCols) assert.ok(depthIn(p, col) < 0.0005, `${s.cls}: a rest point in ${col.name}`);
    }
});

test('the groups: a guide on the ring is no lock, a short or flat one neither; a bin of too few guides none', () => {
  const y0 = SIM.rootY;
  const hang = (x, z, top, bottom) => Array.from({ length: 9 }, (_, j) => [x, top - ((top - bottom) * j) / 8, z]);
  const front = [hang(0.01, 0.1, 1.72, 1.6), hang(0.015, 0.1, 1.72, 1.61), hang(0.02, 0.1, 1.72, 1.6)];
  assert.equal(scalpLockGroups(front, { centre: [0, 0] }).length, 1, 'three hanging guides in front: a fringe');
  assert.equal(scalpLockGroups(front, { centre: [0, 0] })[0].cls, 'fringe');
  assert.equal(scalpLockGroups([front[0]], { centre: [0, 0] }).length, 0, 'one guide: too few');
  const ringed = front.map((P) => P.concat([[P[0][0], y0 - 0.2, 0.1]]));
  assert.equal(scalpLockGroups(ringed, { centre: [0, 0] }).length, 0, 'on the ring: none');
  assert.equal(scalpLockGroups(ringed, { centre: [0, 0], ring: false }).length, 1, 'without a ring: a lock');
  const flat = front.map((P) => P.map((p, j) => [p[0], 1.72, 0.1 - j * 0.015]));
  assert.equal(scalpLockGroups(flat, { centre: [0, 0] }).length, 0, 'lying flat: none');
  const short = front.map((P) => resampleFrom(P, 0, 8).map((p) => [p[0], 1.72 - (1.72 - p[1]) * 0.3, p[2]]));
  assert.equal(scalpLockGroups(short, { centre: [0, 0] }).length, 0, 'shorter than minLen: none');
  // a side lock (its tip above the ring's reach: sim.rootY − sim.minDrop)
  const side = [hang(0.1, 0, 1.66, y0 - SIM.minDrop + 0.01), hang(0.1, 0.01, 1.66, y0 - SIM.minDrop + 0.01)];
  assert.equal(scalpLockGroups(side, { centre: [0, 0] })[0].cls, 'lock');
  assert.equal(resampleFrom(side[0], 0.5, 4).length, 5);
});

test('the skin: a vertex near a lock on its links past the root\'s band, the head above; weights sum to one, the lock bones after the ring\'s; at rest nothing moves', () => {
  const r = hair('bob'), L = r.userData.locks, pos = r.attrs.position[0], si = r.attrs.skinIndex[0], sw = r.attrs.skinWeight[0];
  const b0 = lockBase(BONES);
  assert.equal(b0, BONES.nFig + RING_BONES);
  let on = 0;
  for (let v = 0; v < pos.length / 3; v++) {
    const s = sw[v * 4] + sw[v * 4 + 1] + sw[v * 4 + 2] + sw[v * 4 + 3];
    assert.ok(Math.abs(s - 1) < 1e-4, 'weights sum to 1');
    for (let k = 0; k < 4; k++) if (sw[v * 4 + k] > 0) assert.ok(si[v * 4 + k] < BONES.nFig || (si[v * 4 + k] >= b0 && si[v * 4 + k] < b0 + LOCK_BONES), 'his bones or the locks\'');
    if ([0, 1, 2, 3].some((k) => si[v * 4 + k] >= b0 && sw[v * 4 + k] > 0.5)) on++;
  }
  assert.ok(on > pos.length / 3 / 5, `${on} of ${pos.length / 3} vertices mostly on the locks`);
  // a lock's root: the head; past its band: its links
  const s = L.sets[0], ch = s.ch, root = [ch.pts[0], ch.pts[1], ch.pts[2]], tip = [ch.pts[ch.N * 3], ch.pts[ch.N * 3 + 1], ch.pts[ch.N * 3 + 2]];
  assert.ok(lockSkin(root, L, BONES).every(([b]) => b < BONES.nFig), 'at the root: his bones');
  assert.ok(lockSkin(tip, L, BONES).some(([b, w]) => b >= b0 && w > 0.9), 'at the tip: the links');
  const far = [root[0], root[1] + 0.3, root[2]];
  assert.deepEqual(hairSkin(far, null, L, BONES), lockSkin(far, null, BONES), 'out of reach: by height');
  // at rest: every lock's link at its rest point, every vertex where it was built
  const sims = lockSims(L);
  for (const { sim } of sims) sim.step(1 / 60, ID, ID, allCols, 'settle');
  const figSkin = { 3: ID, 4: ID, 5: ID, nFig: 0 };
  let worst = 0;
  for (let v = 0; v < pos.length / 3; v += 23) {
    const x = [pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]], y = [0, 0, 0];
    for (let k = 0; k < 4; k++) {
      const b = si[v * 4 + k], w = sw[v * 4 + k];
      if (!(w > 0)) continue;
      let q = x;
      if (b >= b0) {
        const c = Math.floor((b - b0) / LOCKS.links), j = (b - b0) % LOCKS.links, S = sims.find((e) => c >= e.off && c < e.off + e.sim.ch.K);
        q = S.sim.skinPoint(x, [[(c - S.off) * LOCKS.links + j, 1]], figSkin);
      }
      for (let m = 0; m < 3; m++) y[m] += q[m] * w;
    }
    worst = Math.max(worst, Math.hypot(y[0] - x[0], y[1] - x[1], y[2] - x[2]));
  }
  assert.ok(worst < 0.002, `at rest a vertex moved ${(worst * 1000).toFixed(1)} mm`);
});

test('the head bowed and turned: the fringe and the bob\'s sides go with it, hanging towards gravity, kept off the skull, the face, the neck and the shoulders', () => {
  const L = hair('bob').userData.locks;
  for (const head of [turnX(0.6), turnX(-0.5), turnY(1.1), turnY(-1.1)]) {
    // (the skull's collider rides the head, the chin's the neck: here the neck turns with the head)
    const moveCol = (c) => {
      const M = c.bone === 'head' || c.bone === 'neck' ? head : ID;
      const P = (p) => [M[0] * p[0] + M[4] * p[1] + M[8] * p[2] + M[12], M[1] * p[0] + M[5] * p[1] + M[9] * p[2] + M[13], M[2] * p[0] + M[6] * p[1] + M[10] * p[2] + M[14]];
      const Dd = (v) => [M[0] * v[0] + M[4] * v[1] + M[8] * v[2], M[1] * v[0] + M[5] * v[1] + M[9] * v[2], M[2] * v[0] + M[6] * v[1] + M[10] * v[2]];
      return { ...c, a: P(c.a), b: P(c.b), u: Dd(c.u), ex: Dd(c.ex), ez: Dd(c.ez) };
    };
    const now = allCols.map(moveCol);
    for (const { sim } of lockSims(L)) {
      for (let f = 0; f < 60; f++) sim.step(1 / 60, head, ID, now, 'dyn');
      const ch = sim.ch, rootNow = [head[12] + head[0] * ch.pts[0] + head[4] * ch.pts[1] + head[8] * ch.pts[2], 0, 0];
      assert.ok(Math.abs(sim.p[0] - rootNow[0]) < 1e-6, `${ch.cls}: its root on the head`);
      for (let k = 0; k < ch.K * (ch.N + 1); k++) {
        if (k % (ch.N + 1) === 0) continue;
        const p = [sim.p[k * 3], sim.p[k * 3 + 1], sim.p[k * 3 + 2]];
        for (const col of now) assert.ok(depthIn(p, col) < 0.003, `${ch.cls}: a link ${(depthIn(p, col) * 1000).toFixed(1)} mm in ${col.name}`);
      }
      // (its links kept near their length)
      for (let i = 0; i < ch.K; i++)
        for (let j = 1; j <= ch.N; j++) {
          const a = (i * (ch.N + 1) + j) * 3, l = Math.hypot(sim.p[a] - sim.p[a - 3], sim.p[a + 1] - sim.p[a - 2], sim.p[a + 2] - sim.p[a - 1]), l0 = sim.len[i * ch.N + j - 1];
          assert.ok(l > l0 / SIM.stretch - 1e-6 && l < l0 * SIM.stretch + 1e-6, `${ch.cls}: a link ${(l / l0).toFixed(2)} × its length`);
        }
    }
  }
  // bowed forward the fringe's tip hangs more than the head turned it (its tip keeps part of gravity: follow < 1 at the tip)
  const F = lockSims(L).find((s) => s.cls === 'fringe').sim, head = turnX(0.6);
  for (let f = 0; f < 30; f++) F.step(1 / 60, head, ID, [], 'settle');
  const t = F.ch.N * 3, rigid = [0, 1, 2].map((r) => head[r] * F.r[t] + head[4 + r] * F.r[t + 1] + head[8 + r] * F.r[t + 2] + head[12 + r]);
  assert.ok(F.p[t + 1] < rigid[1] - 0.002 || Math.hypot(F.p[t] - rigid[0], F.p[t + 2] - rigid[2]) > 0.002, 'the fringe\'s tip not stuck to the head as it bows');
});

test('the swing: shaken side to side the bob\'s sides lag and swing back, a fringe less, a knot barely; still air and a still head nothing', () => {
  const run = (style, cls, shake) => {
    const L = hair(style).userData.locks, S = lockSims(L).find((s) => s.cls === cls).sim;
    let most = 0;
    for (let f = 0; f <= 120; f++) {
      const x = shake ? 0.06 * Math.sin((f / 60) * 2 * Math.PI * 2) : 0;
      S.step(1 / 60, ID, ID, allCols, 'dyn', env(x, 'chain', style));
      const t = S.ch.N * 3;
      most = Math.max(most, Math.hypot(S.p[t] - S.r[t], S.p[t + 1] - S.r[t + 1], S.p[t + 2] - S.r[t + 2]));
    }
    return most;
  };
  const side = run('bob', 'lock', true), fringe = run('bob', 'fringe', true), knot = run('bun', 'knot', true);
  assert.ok(side > 0.004, `the bob's side swung ${(side * 1000).toFixed(1)} mm`);
  assert.ok(knot < side && knot < 0.015, `the knot ${(knot * 1000).toFixed(1)} mm (less than the side's ${(side * 1000).toFixed(1)})`);
  assert.ok(fringe > 0.0005, `the fringe ${(fringe * 1000).toFixed(1)} mm`);
  assert.ok(run('bob', 'lock', false) < 1e-4, 'still: nothing swings');
  // the class's own swing (hairSwing.json styles) on a fringe, a knot; the bob's sides by the bob's
  const sims = lockSims(hair('bob').userData.locks);
  assert.equal(sims.find((s) => s.cls === 'fringe').sim.swingStyle, 'fringe');
  assert.equal(sims.find((s) => s.cls === 'lock').sim.swingStyle, null);
  assert.equal(lockSims(hair('bun').userData.locks)[0].sim.swingStyle, 'knot');
});

test('a long beard: its hanging cards on locks of their own across the chin, skinned to them below the chin, at rest unmoved; bowed and swung, kept off the neck and the chest', () => {
  const groomOf = (stored = null) => resolveGroom('human', { hair: 'short', beard: 'full', hairColour: '#3b2a1a' }, stored);
  const A = faceGuideArrays(H, P, N, I, se, groomOf(), { jawLine, caps });
  let E = [];
  for (const g of A.guides.filter((x) => x.face === 'beard')) E = withGuideEdit(E, g, (e) => ({ ...e, k: 12 }));
  const B = beardCardArrays(H, P, N, I, se, groomOf({ v: 1, guides: E }), { jawLine, caps });
  assert.ok(B.userData.hangs, 'it hangs');
  const groups = beardLockGroups(B, (q) => toHead(q[0], q[1], q[2])[0]);
  assert.ok(groups.length >= 3 && groups.every((g) => g.cls === 'beard'), `${groups.length} locks across the chin`);
  assert.equal(beardLockGroups(beardCardArrays(H, P, N, I, se, groomOf(), { jawLine, caps })).length, 0, 'a beard not lengthened: none');
  const L = lockRest(groups, allCols, { max: LOCKS.beardMax });
  assert.ok(L && L.K <= LOCKS.beardMax && L.sets.length === 1);
  // skinned: the hanging vertices mostly on the locks (their bones right after his: lockBase)
  const BI = { ...BONES, lockBase: BONES.nFig }, pos = B.attrs.position[0];
  let hv = 0, on = 0;
  for (let v = 0; v < B.hang.length; v++) {
    if (!(B.hang[v] > 0.5)) continue;
    hv++;
    const W = lockSkin([pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]], L, BI);
    assert.ok(W.every(([b]) => b < BONES.nFig || (b >= BONES.nFig && b < BONES.nFig + BEARD_BONES)));
    if (W.some(([b, w]) => b >= BONES.nFig && w > 0.3)) on++;
  }
  assert.ok(on > hv * 0.5, `${on} of ${hv} hanging vertices on its locks`);
  // at rest unmoved; bowed and shaken, out of the chin's neck and the torso
  const S = lockSims(L)[0].sim;
  S.step(1 / 60, ID, ID, allCols, 'settle');
  let mv = 0;
  for (let k = 0; k < S.p.length; k++) mv = Math.max(mv, Math.abs(S.p[k] - S.r[k]));
  assert.ok(mv < 1e-4, `at rest ${(mv * 1000).toFixed(2)} mm`);
  assert.equal(S.swingStyle, 'beard');
  const head = turnX(0.45);
  const now = allCols.map((c) => {
    if (c.bone !== 'head' && c.bone !== 'neck') return c;
    const M = head, Pm = (p) => [M[0] * p[0] + M[4] * p[1] + M[8] * p[2] + M[12], M[1] * p[0] + M[5] * p[1] + M[9] * p[2] + M[13], M[2] * p[0] + M[6] * p[1] + M[10] * p[2] + M[14]];
    const Dd = (v) => [M[0] * v[0] + M[4] * v[1] + M[8] * v[2], M[1] * v[0] + M[5] * v[1] + M[9] * v[2], M[2] * v[0] + M[6] * v[1] + M[10] * v[2]];
    return { ...c, a: Pm(c.a), b: Pm(c.b), u: Dd(c.u), ex: Dd(c.ex), ez: Dd(c.ez) };
  });
  for (let f = 0; f <= 120; f++) S.step(1 / 60, head, ID, now, 'dyn', env(0.05 * Math.sin((f / 60) * 2 * Math.PI * 1.5), 'chain', 'short'));
  for (let k = 0; k < S.ch.K * (S.ch.N + 1); k++) {
    if (k % (S.ch.N + 1) === 0) continue;
    const p = [S.p[k * 3], S.p[k * 3 + 1], S.p[k * 3 + 2]];
    for (const col of now.filter((c) => ['chin', 'torso'].includes(c.name))) assert.ok(depthIn(p, col) < 0.003, `a beard link ${(depthIn(p, col) * 1000).toFixed(1)} mm in ${col.name}`);
  }
});

test('on the figure: a bob\'s cards and a bun\'s on a rig of a fixed bone count (his, the ring\'s, the locks\'), its locks stepped and listed', async () => {
  const { faceView } = await import('../src/operator/faceAnim.js');
  const { loadSailorAssets, OperatorFigure } = await import('../src/operator/rig.js');
  const doc = globalThis.document;
  const ctx = new Proxy({}, { get: () => () => ({ addColorStop() {} }) });
  globalThis.document ??= { createElement: () => ({ getContext: () => ctx }) };
  try {
    const S = await loadSailorAssets({ lod: 'low', sync: true });
    faceView.on = false;
    for (const [style, cls] of [['bob', 'fringe'], ['bun', 'knot']]) {
      const f = new OperatorFigure(S, { zones: false, loadout: 'unarmed' });
      f.setLooks({ skin: 'tan', hair: style });
      f.hair.force = 0.5;
      for (let i = 0; i < 4; i++) f.update(1 / 60);
      const m = f.hair.clump;
      assert.ok(m?.geometry.userData.locks, `${style}: grown with locks`);
      assert.equal(m.skeleton.bones.length, f.skel.bones.length + RING_BONES + LOCK_BONES, `${style}: his bones, the ring's and the locks'`);
      f.setHeadPose([1.0, 0, 0]);
      for (let i = 0; i < 20; i++) f.update(1 / 60);
      const st = f.hair.stats().chains;
      assert.ok(st.some((c) => c.locks.some((x) => x.startsWith(cls)) && c.swingSteps > 0), `${style}: ${JSON.stringify(st)}`);
      f.hair.clear();
      assert.equal(f.hair.chainRigs, null);
    }
  } finally {
    globalThis.document = doc;
  }
});
