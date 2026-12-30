import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseIctHead, setIctHead, ictShape, ictCoeffs, skinEndOf, headToFigure } from '../src/operator/ictHead.js';
import { HAIR_RULES, strandArrays, scalpMask, ictSkull, bodyCapsules, insideCapsules } from '../src/operator/hairStrands.js';
import { SIM, chainRest, chainSkin, heightSkin, HairChainSim, depthIn, pushAll, wornColliders, bodyColliders, LOCK_BONES } from '../src/operator/hairChains.js';
import { fromHead } from '../src/operator/hairBuild.js';
import { resolveGroom, HAIR_STYLES } from '../src/sim/groom.js';
import { PERSON_RULES } from '../src/sim/personLooks.js';
import { LOOKS } from '../src/ai/agents.js';

// FEAT-289 (WP-HAIR3): long hair skinned head, neck and chest by height sheared over his shoulders as he turned his head; the
// round torso capsule held it ~3 cm off his flat back; his coat's collar was not in its way; no bun, braids or updo. Now the
// hair that hangs rides light chains that follow the head and rest on fitted colliders (a collar among them when worn), and
// the tied styles are styles.

const DIR = new URL('../public/library/objects/anatomy/heads/ict-face/', import.meta.url);
const META = JSON.parse(readFileSync(new URL('head.json', DIR), 'utf8'));
const BIN = readFileSync(new URL('head.bin', DIR));
const D = setIctHead(parseIctHead(META, BIN.buffer.slice(BIN.byteOffset, BIN.byteOffset + BIN.byteLength)));
const H = ictShape(D, ictCoeffs(D)), n = D.n, se = skinEndOf(D), I = D.idx;
const P = headToFigure(H, n);
const N = new Float32Array(n * 3);
for (let i = 0; i < n; i++) N[i * 3 + 1] = 1;
const RAG = JSON.parse(readFileSync(new URL('../public/examples/rigs/human.rig.json', import.meta.url), 'utf8')).rigs.human.ragdoll;
const caps = bodyCapsules(RAG);
const sm = (i) => scalpMask([H[i * 3], H[i * 3 + 1], H[i * 3 + 2]]);
const BONES = { head: 5, neck: 4, chest: 3, nFig: 22 };
const src = { P, N, I, H, tri: (a, b, c) => (a < se && b < se && c < se ? Math.min(sm(a), sm(b), sm(c)) : 0), skull: ictSkull(H, se), caps, bones: BONES };
const G = (style) => resolveGroom('human', { hair: style, hairColour: '#3b2a1a' }, null);
const built = {};
const hair = (style) => (built[style] ??= strandArrays(src, G(style), style, { seed: 3 }));
const guides = (style) => strandArrays(src, G(style), style, { seed: 3, guides: true });

// (column-major 4 × 4 helpers: a turn about the figure's vertical through a pivot; a turn about x)
const turnY = (a, c) => {
  const co = Math.cos(a), si = Math.sin(a);
  return [co, 0, -si, 0, 0, 1, 0, 0, si, 0, co, 0, c[0] - co * c[0] - si * c[2], 0, c[2] + si * c[0] - co * c[2], 1];
};
const mulP = (M, p) => [M[0] * p[0] + M[4] * p[1] + M[8] * p[2] + M[12], M[1] * p[0] + M[5] * p[1] + M[9] * p[2] + M[13], M[2] * p[0] + M[6] * p[1] + M[10] * p[2] + M[14]];
const ID = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
const NECK = [0, 1.47, 0.005];

test('the colliders: the torso an elliptic section on his flat back (the round capsule held the hair ~3 cm off it), each on a bone; a coat adds its collar and its thickness', () => {
  const torso = caps.find((c) => c.name === 'torso');
  assert.equal(torso.bone, 'chest');
  assert.ok(torso.rz < torso.rx * 0.7, `deep ${torso.rz} across ${torso.rx}`);
  // his back (figure x = 0) as measured on the body (WP-HAIR3: 1.10 → -0.116 … 1.30 → -0.121 … 1.42 → -0.095 m)
  const back = [[1.14, -0.118], [1.22, -0.119], [1.3, -0.121], [1.38, -0.106], [1.42, -0.095]];
  const surf = (c, y) => {
    let lo = -0.3, hi = 0;
    for (let k = 0; k < 40; k++) {
      const z = (lo + hi) / 2;
      if (depthIn([0, y, z], c) > 0) hi = z;
      else lo = z;
    }
    return hi;
  };
  const round = { ...torso, a: RAG.parts.torso.a, b: RAG.parts.torso.b, rx: 0.15, rz: 0.15, ry: 0.15 };
  for (const [y, z] of back) {
    const gap = z - surf(torso, y);
    assert.ok(gap > -0.004 && gap < 0.014, `at ${y} m the collider ${(gap * 1000).toFixed(0)} mm behind his back`);
  }
  assert.ok(back[2][1] - surf(round, 1.3) > 0.025, 'the round capsule was ~3 cm off it');
  // what he wears
  for (const c of caps) assert.ok(['chest', 'neck', 'upperArmR', 'upperArmL'].includes(c.bone), c.name);
  const worn = wornColliders(['trousers', 'coat'], caps);
  const collar = worn.find((c) => c.name === 'collar');
  assert.ok(collar && !collar.cap && collar.bone === 'chest', 'the coat\'s collar, an open cylinder on the chest');
  assert.ok(worn.find((c) => c.name === 'torso').rz > torso.rz + 0.01, 'the coat\'s thickness on the torso');
  assert.equal(wornColliders(['trousers'], caps), caps, 'trousers alone change nothing');
  // a point on the back of his neck inside the collar is pushed out of it, above it nothing
  const p = [0, 1.49, -0.07];
  assert.ok(pushAll(p, [collar], 0.008) && depthIn(p, collar) <= 0, 'out of the collar');
  const q = [0, 1.6, -0.07];
  assert.ok(!pushAll(q, [collar], 0.008), 'none above it (open)');
  assert.deepEqual(bodyColliders(RAG).map((c) => c.name), caps.map((c) => c.name));
});

test('the chains: a ring round the neck from the nape down to the lowest tip; none where nothing hangs (a bun, an updo); at rest every link at its rest point', () => {
  for (const style of ['long', 'longWoman', 'curly', 'ponytail', 'braids']) {
    const ch = hair(style).userData.chains;
    assert.ok(ch && ch.K === SIM.chains && ch.N === SIM.links, style);
    assert.equal(ch.y0, SIM.rootY);
    assert.ok(ch.used.some((x) => x), `${style}: some links carry hair`);
    // (at rest nothing inside the colliders, the chains' rest points included)
    for (let k = 3; k < ch.pts.length; k += 3) if (k % ((ch.N + 1) * 3)) assert.ok(insideCapsules([ch.pts[k], ch.pts[k + 1], ch.pts[k + 2]], caps) < 0.0005, `${style}: a chain point in the body`);
  }
  // long hair at the back, none on the face
  const ch = hair('long').userData.chains;
  assert.ok(ch.used[6 * ch.N] && !ch.used[0], 'the back carries hair, the front none');
  for (const style of ['bun', 'updo']) assert.equal(hair(style).userData.chains, null, `${style}: nothing hangs (its coil on a lock of its own: WP-HAIRCHAINS)`);
  // at rest: the head in its bind, the links' matrices their rest points, every vertex where it was built
  const sim = new HairChainSim(ch);
  sim.step(1 / 60, ID, ID, caps, 'settle');
  const r = hair('long'), pos = r.attrs.position[0], si = r.attrs.skinIndex[0], sw = r.attrs.skinWeight[0];
  let worst = 0;
  for (let v = 0; v < pos.length / 3; v += 37) {
    const W = [0, 1, 2, 3].map((k) => [si[v * 4 + k], sw[v * 4 + k]]).filter((e) => e[1] > 0);
    const x = [pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]], y = sim.skinPoint(x, W, { 3: ID, 4: ID, 5: ID, nFig: 22 });
    worst = Math.max(worst, Math.hypot(y[0] - x[0], y[1] - x[1], y[2] - x[2]));
  }
  assert.ok(worst < 0.002, `at rest a vertex moved ${(worst * 1000).toFixed(1)} mm`);
});

test('the skin: the head, neck and chest by height above the chains\' root; below it at most four links (two chains by the angle round the neck, two links by height), summing to one', () => {
  const ch = hair('long').userData.chains;
  const r = hair('long'), pos = r.attrs.position[0], si = r.attrs.skinIndex[0], sw = r.attrs.skinWeight[0];
  let below = 0;
  for (let v = 0; v < pos.length / 3; v += 11) {
    const q = [pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]];
    const s = [0, 1, 2, 3].reduce((x, k) => x + sw[v * 4 + k], 0);
    assert.ok(Math.abs(s - 1) < 1e-5, 'weights sum to 1');
    if (q[1] >= ch.y0) assert.deepEqual(chainSkin(q, ch, BONES), heightSkin(q, BONES));
    else if (q[1] < ch.y0 - SIM.band) {
      below++;
      for (let k = 0; k < 4; k++) if (sw[v * 4 + k] > 0) assert.ok(si[v * 4 + k] >= 22, 'on the chains');
    }
  }
  assert.ok(below > 1000, `${below} vertices on the chains`);
});

/** Each card's segments (figure space, bind) and their skins: [[x, W], …] a card. */
function segments(r, every = 9) {
  const pos = r.attrs.position[0], si = r.attrs.skinIndex[0], sw = r.attrs.skinWeight[0], per = (r.userData.perCard / 6 + 1) * 2, out = [];
  for (let k = 0; k < r.userData.cards; k += every) {
    const c = [];
    for (let s = 0; s < per / 2; s++) {
      const v = k * per + s * 2;
      c.push([[pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]], [0, 1, 2, 3].map((j) => [si[v * 4 + j], sw[v * 4 + j]]).filter((e) => e[1] > 0)]);
    }
    out.push(c);
  }
  return out;
}

test('his head turned 70°: the hair follows it on its chains, kept at its length and out of the body (skinned by height it stretched and sheared over the shoulders)', () => {
  const r = hair('long'), ch = r.userData.chains, sim = new HairChainSim(ch);
  const A = 1.2, head = turnY(A, NECK), half = turnY(A / 2, NECK);
  sim.step(1 / 60, head, ID, caps, 'settle');
  // the old skin: the head turned, the neck by half, the chest not
  const old = { 5: head, 4: half, 3: ID, nFig: 22 };
  const lbs = (x, W) => W.reduce((o, [b, w]) => mulP(old[b] ?? ID, x).map((v, k) => o[k] + v * w), [0, 0, 0]);
  let sOld = 0, sNew = 0, m = 0, inside = 0, pts = 0;
  for (const c of segments(r)) {
    for (let s = 1; s < c.length; s++) {
      const [a, Wa] = c[s - 1], [b, Wb] = c[s], ym = (a[1] + b[1]) / 2;
      if (ym > 1.56 || ym < 1.28) continue;
      const L = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
      if (L < 1e-4) continue;
      const na = sim.skinPoint(a, Wa, old), nb = sim.skinPoint(b, Wb, old), oa = lbs(a, Wa), ob = lbs(b, Wb);
      sNew += Math.abs(Math.hypot(nb[0] - na[0], nb[1] - na[1], nb[2] - na[2]) / L - 1);
      sOld += Math.abs(Math.hypot(ob[0] - oa[0], ob[1] - oa[1], ob[2] - oa[2]) / L - 1);
      m++;
      pts++;
      if (insideCapsules(nb, caps) > 0.004) inside++;
    }
  }
  sOld /= m;
  sNew /= m;
  assert.ok(sOld > 0.3, `skinned by height the hair under the nape stretched ${(sOld * 100).toFixed(0)} %`);
  assert.ok(sNew < sOld / 3 && sNew < 0.15, `on its chains ${(sNew * 100).toFixed(0)} % (by height ${(sOld * 100).toFixed(0)} %)`);
  assert.ok(inside < pts * 0.03, `${inside} of ${pts} points more than 4 mm in the body`);
  // the roots ride the head; every used chain's points out of the colliders; the links within sim.stretch
  const K = ch.K, Nn = ch.N;
  for (let i = 0; i < K; i++) {
    const o = i * (Nn + 1) * 3, root = mulP(head, [sim.r[o], sim.r[o + 1], sim.r[o + 2]]);
    assert.ok(Math.hypot(root[0] - sim.p[o], root[1] - sim.p[o + 1], root[2] - sim.p[o + 2]) < 1e-6, 'the root on the head');
    if (!ch.chainUsed[i]) continue;
    for (let j = 1; j <= Nn; j++) {
      const a = o + j * 3, p = [sim.p[a], sim.p[a + 1], sim.p[a + 2]];
      assert.ok(insideCapsules(p, caps) < 0.001, `chain ${i} link ${j} in the body`);
      const l = Math.hypot(p[0] - sim.p[a - 3], p[1] - sim.p[a - 2], p[2] - sim.p[a - 1]) / sim.len[i * Nn + j - 1];
      assert.ok(l < SIM.stretch + 1e-6 && l > 1 / SIM.stretch - 1e-6, `a link × ${l.toFixed(2)}`);
    }
  }
});

test('close up with inertia: the head shaken for ten seconds, the chains stay on it, out of the body (but where wedged between two colliders), with no jump between frames', () => {
  const ch = hair('longWoman').userData.chains, sim = new HairChainSim(ch);
  let jump = 0, worst = -1, wedged = 0;
  const last = new Float64Array(sim.p.length);
  for (let t = 0; t < 600; t++) {
    const head = turnY(Math.sin(t * 0.02) * 1.2, NECK);
    sim.step(1 / 60, head, ID, caps, 'dyn');
    for (let i = 0; i < ch.K; i++) {
      if (!ch.chainUsed[i]) continue;
      for (let j = 1; j <= ch.N; j++) {
        const a = (i * (ch.N + 1) + j) * 3;
        if (t) jump = Math.max(jump, Math.hypot(sim.p[a] - last[a], sim.p[a + 1] - last[a + 1], sim.p[a + 2] - last[a + 2]));
        // (in the crease where an arm meets the torso the two push it either way: a little in one there)
        const p = [sim.p[a], sim.p[a + 1], sim.p[a + 2]], d = caps.map((c) => depthIn(p, c)).sort((x, y) => y - x);
        if (d[0] > 0.002 && d[1] > -0.012) wedged = Math.max(wedged, d[0]);
        else worst = Math.max(worst, d[0]);
      }
    }
    last.set(sim.p);
  }
  assert.ok(jump < 0.02, `the most a link moved in a frame ${(jump * 1000).toFixed(0)} mm`);
  assert.ok(worst < 0.002, `the deepest a link went into the body ${(worst * 1000).toFixed(1)} mm`);
  assert.ok(wedged < 0.012, `wedged between two colliders ${(wedged * 1000).toFixed(1)} mm`);
  assert.ok(Number.isFinite(sim.mats[0]) && sim.steps === 600);
});

test('a bun, two braids and an updo: styles in the data file (the Looks and the groom list them, a woman may get them); a bun and an updo coiled on their ties, the braids plaited either side', () => {
  for (const k of ['bun', 'braids', 'updo']) {
    assert.ok(HAIR_RULES.styles[k] && HAIR_STYLES[k], k);
    assert.ok(LOOKS.hair.options.includes(k), `the Looks list ${k}`);
    assert.ok(PERSON_RULES.hair.woman[k] > 0, `a woman may get ${k}`);
  }
  // the knot: the hair past its tie on a dome round its middle; none hangs past the nape
  for (const style of ['bun', 'updo']) {
    const g = guides(style), K = HAIR_RULES.styles[style].cards.knot, T = HAIR_RULES.styles[style].cards.tie;
    const a = (() => {
      const l = Math.hypot(...K.axis);
      return K.axis.map((x) => x / l);
    })();
    let on = 0, all = 0, low = Infinity;
    for (const L of g.guides) {
      const tip = L.pts.at(-1), mid = T.map((x, k) => x + a[k] * K.out + (K.rollDir[k] / Math.hypot(...K.rollDir)) * K.roll);
      all++;
      if (Math.hypot(tip[0] - mid[0], tip[1] - mid[1], tip[2] - mid[2]) < K.r + K.roll + 0.012) on++;
      for (const p of L.pts) low = Math.min(low, fromHead(p)[1]);
    }
    assert.ok(on > all * 0.85, `${style}: ${on} of ${all} tips on the knot`);
    assert.ok(low > 1.5, `${style}: nothing hangs below ${low.toFixed(3)} m`);
  }
  // the braids: two plaits, each narrow (its strands' spread at chest height), where loose long hair spreads wide
  const spread = (style, side) => {
    const xs = [];
    for (const L of guides(style).guides) {
      const F = L.pts.map((p) => fromHead(p));
      for (let s = 1; s < F.length; s++)
        if ((F[s - 1][1] - 1.34) * (F[s][1] - 1.34) <= 0 && Math.sign(F[s][0]) === side) {
          xs.push([F[s][0], F[s][2]]);
          break;
        }
    }
    const mx = xs.reduce((o, p) => o + p[0], 0) / xs.length, mz = xs.reduce((o, p) => o + p[1], 0) / xs.length;
    return { n: xs.length, r: Math.sqrt(xs.reduce((o, p) => o + (p[0] - mx) ** 2 + (p[1] - mz) ** 2, 0) / xs.length), x: mx };
  };
  const L = spread('braids', 1), R = spread('braids', -1), W = spread('longWoman', 1);
  assert.ok(L.n > 100 && R.n > 100, 'both plaits reach the chest');
  assert.ok(L.x - R.x > 0.1, `the plaits ${((L.x - R.x) * 100).toFixed(0)} cm apart`);
  assert.ok(L.r < 0.02 && R.r < 0.02 && W.r > 2 * L.r, `a plait ${(L.r * 1000).toFixed(0)} mm round its middle, loose hair ${(W.r * 1000).toFixed(0)}`);
});

async function figure(looks) {
  const { faceView } = await import('../src/operator/faceAnim.js');
  const { loadSailorAssets, OperatorFigure } = await import('../src/operator/rig.js');
  const doc = globalThis.document;
  const ctx = new Proxy({}, { get: () => () => ({ addColorStop() {} }) });
  globalThis.document ??= { createElement: () => ({ getContext: () => ctx }) };
  try {
    const S = await loadSailorAssets({ lod: 'low', sync: true });
    faceView.on = false;
    const f = new OperatorFigure(S, { zones: false, loadout: 'unarmed' });
    f.setLooks(looks);
    f.hair.force = 0.5;
    for (let i = 0; i < 4; i++) f.update(1 / 60);
    return f;
  } finally {
    globalThis.document = doc;
  }
}

test('on the figure: his long hair\'s cards bound to his bones and its chains, stepped by the level of detail; turned, the hair under his nape keeps its length; a coat\'s collar in the way', async () => {
  const THREE = await import('three');
  const f = await figure({ skin: 'tan', hair: 'long', cloth: { v: 1, g: [{ t: 'trousers' }, { t: 'coat' }] } });
  const R = f.hair, m = R.clump;
  assert.ok(f.ictOn && m, 'the clump cards on the ICT head');
  // (WP-HAIRCHAINS: then the locks' bones, always as many)
  assert.equal(m.skeleton.bones.length, f.skel.bones.length + SIM.chains * SIM.links + LOCK_BONES, 'his bones, the chains\' links and the locks\'');
  assert.ok(m.geometry.userData.chains, 'grown with chains');
  const st = R.stats();
  assert.ok(st.chains.length >= 1 && st.chains.every((c) => SIM.modes[st.mode] === c.mode || c.mode === null), JSON.stringify(st));
  const cols = R.chainColliders();
  assert.ok(cols.find((c) => c.name === 'collar'), 'his coat\'s collar among the colliders');
  f.setHeadPose([1.2, 0, 0]);
  for (let i = 0; i < 40; i++) f.update(1 / 60);
  f.group.updateMatrixWorld(true);
  // the cards' segments under the nape: their length kept (by height they stretched by about half)
  const g = m.geometry, pos = g.attributes.position, per = (g.userData.perCard / 6 + 1) * 2;
  const first = Math.min(...Array.from(g.index.array.subarray(g.userData.capIndex, g.userData.capIndex + 6)));
  let s = 0, k = 0, inside = 0, pts = 0;
  const now = R.chainColliders();
  for (let c = 0; c < 300; c++)
    for (let j = 0; j + 1 < per / 2; j++) {
      const i0 = first + c * per + j * 2, i1 = i0 + 2;
      if (i1 >= pos.count) break;
      const a = new THREE.Vector3().fromBufferAttribute(pos, i0), b = new THREE.Vector3().fromBufferAttribute(pos, i1);
      if ((a.y + b.y) / 2 > 1.56 || (a.y + b.y) / 2 < 1.3) continue;
      const L = a.distanceTo(b);
      if (L < 1e-4) continue;
      m.applyBoneTransform(i0, a);
      m.applyBoneTransform(i1, b);
      s += Math.abs(a.distanceTo(b) / L - 1);
      k++;
      pts++;
      let d = -1;
      for (const col of now) d = Math.max(d, depthIn([b.x, b.y, b.z], col));
      if (d > 0.004) inside++;
    }
  assert.ok(k > 500 && s / k < 0.25, `${k} segments, ${((s / k) * 100).toFixed(0)} % stretched`);
  assert.ok(inside < pts * 0.05, `${inside} of ${pts} points more than 4 mm in him or his coat`);
  // the chains' points in the collar's height outside it
  const collar = now.find((c) => c.name === 'collar');
  for (const C of R.chainRigs.values()) {
    if (!C.sim) continue;
    for (let i = 0; i < C.ch.K; i++)
      if (C.ch.chainUsed[i])
        for (let j = 1; j <= C.ch.N; j++) {
          const a = (i * (C.ch.N + 1) + j) * 3;
          assert.ok(depthIn([C.sim.p[a], C.sim.p[a + 1], C.sim.p[a + 2]], collar) < 0.001, 'a chain in his collar');
        }
  }
  // taken off: the chains' bones go with his hair
  R.clear();
  assert.equal(R.chainRigs, null);
});
