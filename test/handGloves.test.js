import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installFakeDom } from './fakeDom.js';

// WP-HANDS3 (FEAT-378, round 244): the soldier's gloves over the sculpted hands (operator/handShapeBuild.js: moved along
// each digit as the bare flesh is, its fingertips out over the flesh and long nails), a design's mesh made in a worker
// (operator/handShape.worker.js; the main-thread path where there are none: the same arrays), the design cache past
// hands.json cache.budget (the least recently worn one idle for cache.idleMs let go; none: the sculpt's hands and bones).

const doc = installFakeDom();
const mk = doc.createElement.bind(doc);
const ctx = new Proxy({}, { get: () => () => ({ addColorStop() {} }) });
doc.createElement = (t) => Object.assign(mk(t), t === 'canvas' ? { getContext: () => ctx } : {});
globalThis.requestAnimationFrame ??= (f) => setTimeout(f, 0);
const rig = await import('../src/operator/rig.js');
const { stripKit } = await import('../src/render/bareFigure.js');
const Q = await import('../src/render/quality.js');
const { rigFile } = await import('../src/rig/rigFiles.js');
const HS = await import('../src/sim/handShape.js');
const HC = await import('../src/operator/handSculpt.js');

rig.LOD.low.handsBare = rig.LOD.game.handsBare;
const O = await rig.loadOperatorAssets({ lod: 'low', sync: true, distant: false });
const A = await rig.loadSailorAssets({ lod: 'low', sync: true });
Q.applyLive(Q.presetOf(Q.levelOf('high')));
const RIG = rigFile('human').rigs.human;
const GLOVE = O.person[3], BARE = A.person[3];

// (the worker script run on this thread: its self faked, each message a tick later, cloned as postMessage would)
let to = null;
globalThis.self = { postMessage: (d) => to.onmessage({ data: structuredClone(d) }) };
await import('../src/operator/handShape.worker.js');
const handler = globalThis.self.onmessage;
let sent = 0;
const fake = () => {
  const w = { postMessage: (m) => (sent++, setTimeout(() => ((to = w), handler({ data: structuredClone(m) })), 0)), terminate() {} };
  return w;
};
const tick = () => new Promise((r) => setTimeout(r, 0));

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const handsMeshOf = (fig) => fig.lod.find((r) => r[1] === 'person' && r[2] === 3)[0];
const copyOf = (g) => Object.assign(g.clone(), { userData: { ...g.userData } });
const arrays = (g) => Object.fromEntries([...Object.entries(g.attributes).map(([k, a]) => [k, Array.from(a.array)]), ['index', Array.from(g.index.array)]]);
const DIGITS = Object.entries(RIG.digits).filter(([id]) => HS.DIGIT_IDS.includes(id));

/** Each digit's chain for hands h (its bones each len × as long, the first joint kept) and radii (× thick). */
function chains(h) {
  return DIGITS.map(([id, d]) => {
    const f = HS.fingerOf(h, id);
    const P = [...d.joints.map((j) => j.at), d.tip];
    const Qc = [P[0]];
    for (let k = 0; k < 3; k++) Qc.push(Qc[k].map((x, i) => x + (P[k + 1][i] - P[k][i]) * f.len));
    const r = [...d.joints.map((j) => j.r), d.joints.at(-1).r * 0.85].map((x) => x * f.thick);
    return { id, Q: Qc, r };
  });
}
/** Each digit's reach past its (shaped) last bone's end (m): the farthest vertex nearest that bone, within 2 cm of its flesh (a long nail's plate). */
function reach(g, h) {
  const C = chains(h), P = g.attributes.position.array, n = g.attributes.position.count;
  const out = Object.fromEntries(C.map((c) => [c.id, -Infinity]));
  for (let i = 0; i < n; i++) {
    const p = [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]];
    let best = Infinity, bid = null, bk = 0, bt = 0, bL = 0;
    for (const c of C)
      for (let k = 0; k < 3; k++) {
        const a = c.Q[k], ab = sub(c.Q[k + 1], a), L2 = dot(ab, ab);
        const t = dot(sub(p, a), ab) / L2, tc = Math.max(0, Math.min(1, t));
        const e = Math.hypot(...sub(p, a.map((x, j) => x + ab[j] * tc))) - (c.r[k] + (c.r[k + 1] - c.r[k]) * tc);
        if (e < best) (best = e), (bid = c.id), (bk = k), (bt = t), (bL = Math.sqrt(L2));
      }
    if (best < 0.02 && bk === 2) out[bid] = Math.max(out[bid], (bt - 1) * bL);
  }
  return out;
}
/** The mean distance of a digit's middle phalanx's vertices from its (shaped) bone. */
function girth(g, h, id) {
  const c = chains(h).find((x) => x.id === id), P = g.attributes.position.array, n = g.attributes.position.count;
  const a = c.Q[1], ab = sub(c.Q[2], a), L2 = dot(ab, ab);
  let s = 0, m = 0;
  for (let i = 0; i < n; i++) {
    const p = [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]], t = dot(sub(p, a), ab) / L2;
    if (t < 0.3 || t > 0.7) continue;
    const d = Math.hypot(...sub(p, a.map((x, j) => x + ab[j] * t)));
    if (d > c.r[1] * 1.6) continue;
    s += d;
    m++;
  }
  return m ? s / m : 0;
}

const LONG = HS.normalizeHands({ fingers: { all: { len: 1.2 } }, nails: { len: 0.012, shape: 'pointed' } });
const THICK = HS.normalizeHands({ fingers: { all: { thick: 1.35 } }, fat: 0.95 });

test('the soldier\'s gloves are gloves; the bare hands are not', () => {
  assert.equal(HC.glovedHands(GLOVE), true);
  assert.equal(HC.glovedHands(BARE), false);
});

test('a glove over two designs: each its own shape, and nothing of the hand (its tips, its long nails) past the glove', () => {
  const gL = HC.shapedHands(GLOVE, LONG, HS.shapeKey(LONG), RIG), gT = HC.shapedHands(GLOVE, THICK, HS.shapeKey(THICK), RIG);
  assert.ok(gL && gT && gL !== GLOVE && gT !== GLOVE && gL !== gT, 'a glove a design');
  assert.equal(gL.userData.handGlove, true);
  assert.ok(!gL.userData.digitOwn, 'no nail plates on a glove');
  assert.equal(gL.attributes.position.count, GLOVE.attributes.position.count, 'the glove\'s own vertices, moved');
  const P0 = GLOVE.attributes.position.array, PL = gL.attributes.position.array, PT = gT.attributes.position.array;
  let dL = 0, dLT = 0;
  for (let i = 0; i < P0.length; i++) (dL = Math.max(dL, Math.abs(PL[i] - P0[i]))), (dLT = Math.max(dLT, Math.abs(PL[i] - PT[i])));
  assert.ok(dL > 0.004 && dLT > 0.004, `the glove moved (${(dL * 1000).toFixed(1)} mm), the two designs apart (${(dLT * 1000).toFixed(1)} mm)`);
  // (the long-fingered, long-nailed design: each glove fingertip reaches past the bare finger's tip and its nail's plate)
  const bL = HC.shapedHands(BARE, LONG, HS.shapeKey(LONG), RIG);
  const rg = reach(gL, LONG), rb = reach(bL, LONG);
  for (const [id] of DIGITS) {
    assert.ok(Number.isFinite(rg[id]) && Number.isFinite(rb[id]), `${id}: both reach past the bone`);
    assert.ok(rg[id] >= rb[id] - 0.0003, `${id}: the glove's tip ${(rg[id] * 1000).toFixed(1)} mm past the bone, the hand's with its nail ${(rb[id] * 1000).toFixed(1)} mm`);
  }
  // (the thick, plump design: the glove's fingers as much thicker as the flesh's)
  for (const id of ['indexR', 'middleL', 'ringR']) {
    const k = girth(gT, THICK, id) / girth(GLOVE, null, id);
    assert.ok(k > 1.2, `${id}: the glove's finger ×${k.toFixed(2)} round its bone (the hand's ×1.35)`);
  }
});

test('the soldier wearing his gloves over a design: the gloves shaped for it, his digit bones with them', () => {
  const fig = new rig.OperatorFigure(O, { zones: false, loadout: 'unarmed' });
  fig.autoDetail = false;
  fig.setLooks({ skin: 'light', hair: 'short', seed: 7, person: false, hands: LONG });
  fig.play('idle', { fade: 0 });
  for (let i = 0; i < 20; i++) (fig.update(1 / 60), fig.group.updateMatrixWorld(true));
  const g = handsMeshOf(fig).geometry;
  const base = g.userData.handKey ? g : fig.dd?.meshes?.find((e) => e.m === handsMeshOf(fig))?.base;
  assert.equal(base?.userData.handKey, HS.shapeKey(LONG), 'his gloves the design\'s');
  assert.equal(base.userData.handGlove, true);
  assert.match(fig.dd?.R?.id ?? '', /~hands:/, 'his digit bones shaped');
});

test('made in a worker: the sculpt\'s hands and bones meanwhile, one task a design, then the same mesh as made on this thread', async () => {
  const was = { ...HC.HAND_WORKER };
  try {
    const h = HS.normalizeHands({ fingers: { index: { len: 1.15, thick: 1.2 } }, nails: { len: 0.006, shape: 'square' }, fat: 0.7 });
    const key = HS.shapeKey(h);
    for (const src of [BARE, GLOVE]) {
      HC.HAND_WORKER.on = false;
      const here = HC.shapedHands(copyOf(src), h, key, RIG, { later: true });
      Object.assign(HC.HAND_WORKER, { on: true, make: fake });
      sent = 0;
      const s2 = copyOf(src);
      assert.equal(HC.shapedHands(s2, h, key, RIG, { later: true }), undefined, 'being made');
      assert.equal(HC.shapedHands(s2, h, key, RIG, { later: true }), undefined, 'still');
      assert.equal(HC.handsPending(), 1);
      for (let i = 0; i < 200 && HC.handsPending(); i++) await tick();
      assert.equal(HC.handsPending(), 0);
      const there = HC.shapedHands(s2, h, key, RIG, { later: true });
      assert.equal(sent, 1, 'one task');
      assert.ok(there && there !== s2);
      assert.deepEqual(arrays(there), arrays(here), `${src === GLOVE ? 'gloves' : 'bare'}: the same arrays as made here`);
      assert.deepEqual([...(there.userData.digitOwn ?? new Map())], [...(here.userData.digitOwn ?? new Map())], 'the nails\' plates on the same bones');
    }
    // (a figure: the sculpt's mesh and bones until his design's mesh is in, then both his)
    const A2 = { ...A, person: A.person.map((g) => (g ? copyOf(g) : g)) };
    const fig = new rig.OperatorFigure(A2, { zones: false, loadout: 'unarmed' });
    fig.autoDetail = false;
    stripKit(fig, A2);
    fig.setLooks({ skin: 'light', hair: 'short', seed: 7, person: false, hands: h });
    fig.play('idle', { fade: 0 });
    for (let i = 0; i < 3; i++) (fig.update(1 / 60), fig.group.updateMatrixWorld(true));
    assert.ok(!(fig.dd?.R?.id ?? '').includes('~hands:'), 'the sculpt\'s bones meanwhile');
    for (let i = 0; i < 200 && HC.handsPending(); i++) await tick();
    for (let i = 0; i < 3; i++) (fig.update(1 / 60), fig.group.updateMatrixWorld(true));
    assert.match(fig.dd?.R?.id ?? '', /~hands:/, 'his bones once his mesh is in');
  } finally {
    Object.assign(HC.HAND_WORKER, was);
  }
});

test('the cache past its budget: the least recently worn idle design let go for a new one; none idle: the sculpt\'s, then his', () => {
  const was = HC.HAND_CLOCK.now;
  let now = 1e9;
  HC.HAND_CLOCK.now = () => now;
  try {
    const B = HS.HAND_RULES.cache.budget, idle = HS.HAND_RULES.cache.idleMs;
    const design = (i) => HS.normalizeHands({ fingers: { all: { len: +(1.01 + 0.01 * i).toFixed(2) } } }); // (1.01 .. 1.25: none the sculpt's)
    // (B designs, each a moment apart: the older entries (the real clock's, long idle) let go for them)
    const D = [];
    for (let i = 0; i < B; i++) {
      now = 1e9 + i;
      const h = design(i);
      D.push(h);
      assert.ok(HC.shapedHands(BARE, h, HS.shapeKey(h), RIG), `design ${i} made`);
    }
    let info = HC.handCacheInfo();
    assert.equal(info.kept, B, 'the budget\'s worth kept');
    assert.deepEqual(new Set(info.keys), new Set(D.map((h) => HS.shapeKey(h))), 'only the new ones');
    // (one more, none idle: refused, the sculpt's)
    now = 1e9 + 100;
    assert.equal(HC.shapedHands(BARE, D[0], HS.shapeKey(D[0]), RIG), HC.shapedHands(BARE, D[0], HS.shapeKey(D[0]), RIG), 'design 0 worn again (from the cache)');
    const X = design(B), kx = HS.shapeKey(X);
    const refused = HC.HAND_COST.refused;
    assert.equal(HC.shapedHands(BARE, X, kx, RIG), null, 'none idle: refused');
    assert.equal(HC.HAND_COST.refused, refused + 1);
    // (a figure asking for it meanwhile: the sculpt's hands and bones)
    const fig = new rig.OperatorFigure(A, { zones: false, loadout: 'unarmed' });
    fig.autoDetail = false;
    stripKit(fig, A);
    fig.setLooks({ skin: 'light', hair: 'short', seed: 7, person: false, hands: X });
    fig.play('idle', { fade: 0 });
    for (let i = 0; i < 3; i++) (fig.update(1 / 60), fig.group.updateMatrixWorld(true));
    const keyOn = () => {
      const m = handsMeshOf(fig), e = fig.dd?.meshes?.find((x) => x.m === m);
      return (e?.base ?? m.geometry).userData.handKey ?? '';
    };
    assert.equal(keyOn(), '', 'the sculpt\'s mesh');
    assert.ok(!(fig.dd?.R?.id ?? '').includes('~hands:'), 'the sculpt\'s bones with it');
    // (time on: design 1 (the least recently worn) let go for his, design 0 (worn since) kept)
    now = 1e9 + 1 + idle;
    const evicted = HC.HAND_COST.evicted;
    for (let i = 0; i < 3; i++) (fig.update(1 / 60), fig.group.updateMatrixWorld(true));
    assert.equal(keyOn(), kx, 'his design\'s mesh now');
    assert.match(fig.dd?.R?.id ?? '', /~hands:/, 'his bones with it');
    assert.equal(HC.HAND_COST.evicted, evicted + 1, 'one let go');
    info = HC.handCacheInfo();
    assert.equal(info.kept, B, 'still the budget\'s worth');
    assert.ok(!info.keys.includes(HS.shapeKey(D[1])), 'design 1 let go');
    assert.ok(info.keys.includes(HS.shapeKey(D[0])), 'design 0 kept (worn since)');
    assert.ok(info.keys.includes(kx));
  } finally {
    HC.HAND_CLOCK.now = was;
  }
});
