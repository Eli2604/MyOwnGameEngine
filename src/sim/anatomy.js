/**
 * The body inside: segments as capsules in a man's own frame, each with its bone, its muscle, the
 * vessels through it and (the trunk, the head) the organs in it.
 *
 * Coordinates: metres, standing, his feet at the origin; +y up, +z the way he faces, +x his left.
 * A segment: { id, zone (the old six: head, torso, armL, armR, legL, legR), a, b (its axis), r
 * (its radius), bone { name, r, fracture (J) }, muscle { name, fn }, vessels [{ name, t: [t0, t1]
 * along a→b, ang (round the axis: 0 his front, +π/2 his left), off (from the axis, × r), r (m),
 * rate (L/min cut), tourniquet }], organs [{ name, c, r, rate (L/min), effect }] }.
 *
 * `stanceOf(e)` and `posed(e)` put the segments where his body is now: standing, crouched (folded
 * at the knees and hips), prone or crawling or down (lying along the way he faces). `hitAt(e, p)`:
 * the segment a world point is in; `wound path` (`pathThrough(e, seg, p, dir, depth)`): what a
 * round, a blade, a fragment going in at p along dir to `depth` m passes through.
 *
 * His own body (`e.body`, sim/body.js: the skeleton's proportions as designed in the Rig): SEGMENTS
 * are the average man's; for any other body `segmentsOf(B)` moves every joint where his bones put
 * it and scales each segment by its bone (its length along it, its width across): the bones, the
 * vessels (their place round the axis a fraction of the radius) and the organs (moved and scaled
 * with their segment) follow, and the stances fold him at his own knees and hips. Worked out once
 * per body (cached), so a hit test costs what it did.
 */
import { layout, axis3, diag3, uni3, vol3, bf, bodyKey, isAverage } from './body.js';
import { tissueOf } from './bodyLayers.js';

const L = 1; // (left: +x)
const R = -1;

const arm = (s) => {
  const tag = s === L ? 'L' : 'R';
  return [
    {
      id: 'upperArm' + tag, zone: 'arm' + tag, a: [s * 0.2, 1.42, 0], b: [s * 0.25, 1.15, 0], r: 0.058,
      bone: { name: 'humerus', r: 0.012, fracture: 220 }, muscle: { name: 'biceps and triceps', fn: 'arm' },
      vessels: [{ name: 'brachial artery', t: [0.1, 1], ang: s * 1.9, off: 0.45, r: 0.004, rate: 1.2, tourniquet: true }],
    },
    {
      id: 'foreArm' + tag, zone: 'arm' + tag, a: [s * 0.25, 1.15, 0], b: [s * 0.27, 0.9, 0.04], r: 0.05,
      bone: { name: 'radius and ulna', r: 0.011, fracture: 160 }, muscle: { name: 'forearm muscles', fn: 'grip' },
      vessels: [{ name: 'radial artery', t: [0.3, 1], ang: 0.4 * s, off: 0.6, r: 0.0025, rate: 0.4, tourniquet: true }],
    },
    {
      id: 'hand' + tag, zone: 'arm' + tag, a: [s * 0.27, 0.9, 0.04], b: [s * 0.28, 0.8, 0.06], r: 0.04,
      bone: { name: 'hand bones', r: 0.02, fracture: 60 }, muscle: { name: 'hand', fn: 'grip' }, vessels: [],
    },
  ];
};
const leg = (s) => {
  const tag = s === L ? 'L' : 'R';
  return [
    {
      id: 'thigh' + tag, zone: 'leg' + tag, a: [s * 0.1, 0.92, 0], b: [s * 0.11, 0.52, 0.02], r: 0.075,
      bone: { name: 'femur', r: 0.016, fracture: 600 }, muscle: { name: 'quadriceps and hamstrings', fn: 'walk' },
      vessels: [{ name: 'femoral artery', t: [0, 0.75], ang: -s * 0.6, off: 0.55, r: 0.005, rate: 2.5, tourniquet: true }],
    },
    {
      id: 'shin' + tag, zone: 'leg' + tag, a: [s * 0.11, 0.52, 0.02], b: [s * 0.12, 0.1, 0], r: 0.055,
      bone: { name: 'tibia and fibula', r: 0.014, fracture: 400 }, muscle: { name: 'calf', fn: 'walk' },
      vessels: [{ name: 'tibial arteries', t: [0, 0.9], ang: Math.PI, off: 0.4, r: 0.003, rate: 0.5, tourniquet: true }],
    },
    {
      id: 'foot' + tag, zone: 'leg' + tag, a: [s * 0.12, 0.1, 0], b: [s * 0.12, 0.04, 0.13], r: 0.05,
      bone: { name: 'foot bones', r: 0.025, fracture: 150 }, muscle: { name: 'foot', fn: 'walk' }, vessels: [],
    },
  ];
};

export const SEGMENTS = [
  {
    id: 'head', zone: 'head', a: [0, 1.56, 0.01], b: [0, 1.76, 0.02], r: 0.1,
    bone: { name: 'skull', r: 0.09, fracture: 80 }, muscle: null, vessels: [],
    organs: [{ name: 'brain', c: [0, 1.69, 0.0], r: 0.075, rate: 0.5, effect: 'instant' }],
  },
  {
    id: 'neck', zone: 'head', a: [0, 1.45, 0], b: [0, 1.56, 0.01], r: 0.06,
    bone: { name: 'cervical spine', r: 0.015, fracture: 200, back: 0.025 }, muscle: { name: 'neck', fn: 'head' },
    vessels: [
      { name: 'left carotid artery', t: [0, 1], ang: 0.7, off: 0.55, r: 0.004, rate: 1.6, tourniquet: false },
      { name: 'right carotid artery', t: [0, 1], ang: -0.7, off: 0.55, r: 0.004, rate: 1.6, tourniquet: false },
      { name: 'left jugular vein', t: [0, 1], ang: 1.1, off: 0.65, r: 0.006, rate: 0.8, tourniquet: false },
      { name: 'right jugular vein', t: [0, 1], ang: -1.1, off: 0.65, r: 0.006, rate: 0.8, tourniquet: false },
    ],
  },
  {
    // (its axis ends low enough that its rounded top stops at the shoulders, not over the chin)
    id: 'chest', zone: 'torso', a: [0, 1.12, 0], b: [0, 1.3, 0], r: 0.17,
    bone: { name: 'spine', r: 0.02, fracture: 500, back: 0.11 }, muscle: { name: 'chest wall', fn: 'breathe' },
    vessels: [{ name: 'aorta', t: [0.2, 0.9], ang: Math.PI * 0.9, off: 0.35, r: 0.012, rate: 5, tourniquet: false }],
    organs: [
      { name: 'heart', c: [0.02, 1.28, 0.04], r: 0.055, rate: 4, effect: 'instant' },
      { name: 'left lung', c: [0.08, 1.3, 0], r: 0.07, rate: 0.6, effect: 'lung' },
      { name: 'right lung', c: [-0.08, 1.3, 0], r: 0.075, rate: 0.6, effect: 'lung' },
    ],
  },
  {
    id: 'abdomen', zone: 'torso', a: [0, 0.96, 0], b: [0, 1.12, 0], r: 0.15,
    bone: { name: 'lumbar spine', r: 0.02, fracture: 500, back: 0.1 }, muscle: { name: 'abdominal wall', fn: 'trunk' },
    vessels: [],
    organs: [
      { name: 'liver', c: [-0.06, 1.07, 0.03], r: 0.07, rate: 0.9, effect: 'bleed' },
      { name: 'spleen', c: [0.08, 1.06, -0.01], r: 0.04, rate: 0.7, effect: 'bleed' },
      { name: 'left kidney', c: [0.06, 1.03, -0.08], r: 0.035, rate: 0.5, effect: 'bleed' },
      { name: 'right kidney', c: [-0.06, 1.03, -0.08], r: 0.035, rate: 0.5, effect: 'bleed' },
      { name: 'bowel', c: [0, 0.99, 0.05], r: 0.08, rate: 0.15, effect: 'gut' },
    ],
  },
  {
    // (across the hips, so its rounded ends stop at the hip joints and do not reach over the thighs)
    id: 'pelvis', zone: 'torso', a: [-0.07, 0.9, 0], b: [0.07, 0.9, 0], r: 0.12,
    bone: { name: 'pelvis', r: 0.1, fracture: 900, ring: true }, muscle: { name: 'hips', fn: 'walk' },
    vessels: [
      { name: 'left iliac artery', t: [0, 1], ang: 0.5, off: 0.45, r: 0.006, rate: 2.5, tourniquet: false },
      { name: 'right iliac artery', t: [0, 1], ang: -0.5, off: 0.45, r: 0.006, rate: 2.5, tourniquet: false },
    ],
  },
  ...arm(L),
  ...arm(R),
  ...leg(L),
  ...leg(R),
];
export const SEGMENT = Object.fromEntries(SEGMENTS.map((s) => [s.id, s]));

/** What he is doing with his body: 'stand', 'crouch', 'lie'. */
export function stanceOf(e) {
  if (e.dead || e.down || e.crawling || e.prone) return 'lie';
  const a = e.anim ?? '';
  if (/^(prone|crawl|wounded|dragged|carried)/.test(a)) return 'lie';
  if (/^(crouch|kneel|peekWall)/i.test(a) || e.crouch) return 'crouch';
  return 'stand';
}

/**
 * A point of the standing body, put where it is in this stance (his own frame). G: his legs (the
 * body's: knee height, the hips' height over the average man's, the trunk's depth); none, the average man's.
 */
const G0 = { knee: 0.52, hk: 1, tk: 1 };
function pose(p, stance, G = G0) {
  if (stance === 'stand') return p;
  if (stance === 'crouch') {
    // folded at the knees and the hips: everything above the knees comes down ~0.4 m, the trunk leans forward
    if (p[1] <= G.knee) return [p[0], p[1] * 0.75, p[2] + (G.knee - p[1]) * 0.2];
    const y = p[1] - 0.42 * G.hk;
    return [p[0], y, p[2] + Math.max(0, y - 0.5 * G.hk) * 0.25];
  }
  // lying: along the way he faces, his head that way, a body's thickness off the ground
  return [p[0], 0.13 * G.tk + p[2] * 0.6, p[1] - 0.9 * G.hk];
}

/** A point of the standing body in a stance (his own frame); B: his body (sim/body.js; none: the average man's). */
export const posePoint = (p, stance, B = null) => pose(p, stance, isAverage(B) ? G0 : bodyOf(B).G);

/* ---------- his own body: the segments laid out by his bones (sim/body.js) ---------- */
const axisOf = (id) => {
  const s = SEGMENT[id];
  return [s.b[0] - s.a[0], s.b[1] - s.a[1], s.b[2] - s.a[2]];
};
const limbs = (tag) => {
  return [
    { id: 'upperArm' + tag, parent: 'chest', J: SEGMENT['upperArm' + tag].a, off: (B) => diag3(bf(B, 'shoulders'), bf(B, 'chest'), bf(B, 'torsoW')), M: (B) => axis3(axisOf('upperArm' + tag), bf(B, 'upperArm'), bf(B, 'upperArmW')), w: 'upperArmW' },
    { id: 'foreArm' + tag, parent: 'upperArm' + tag, J: SEGMENT['foreArm' + tag].a, M: (B) => axis3(axisOf('foreArm' + tag), bf(B, 'foreArm'), bf(B, 'foreArmW')), w: 'foreArmW' },
    { id: 'hand' + tag, parent: 'foreArm' + tag, J: SEGMENT['hand' + tag].a, M: (B) => uni3(bf(B, 'hand')), w: 'hand' },
    { id: 'thigh' + tag, parent: 'pelvis', J: SEGMENT['thigh' + tag].a, off: (B) => diag3(bf(B, 'hips'), bf(B, 'waist'), bf(B, 'torsoW')), M: (B) => axis3(axisOf('thigh' + tag), bf(B, 'thigh'), bf(B, 'thighW')), w: 'thighW' },
    { id: 'shin' + tag, parent: 'thigh' + tag, J: SEGMENT['shin' + tag].a, M: (B) => axis3(axisOf('shin' + tag), bf(B, 'shin'), bf(B, 'shinW')), w: 'shinW' },
    { id: 'foot' + tag, parent: 'shin' + tag, J: SEGMENT['foot' + tag].a, M: (B) => uni3(bf(B, 'foot')), w: 'foot' },
  ];
};
/**
 * The anatomy's joints (each segment's anchor: where it hangs from), their maps for a body. The
 * pelvis anchored at the hip joints' height, the rest off it; the whole put on his feet (the
 * ankle at its height over the ground).
 */
export const ANATOMY_NODES = [
  { id: 'pelvis', parent: null, J: [0, 0.92, 0], M: (B) => diag3(bf(B, 'hips'), bf(B, 'waist'), bf(B, 'torsoW')), w: 'torsoW' },
  { id: 'abdomen', parent: 'pelvis', J: [0, 0.96, 0], M: (B) => diag3(bf(B, 'torsoW'), bf(B, 'waist'), bf(B, 'torsoW')), w: 'torsoW' },
  { id: 'chest', parent: 'abdomen', J: [0, 1.12, 0], M: (B) => diag3(bf(B, 'torsoW'), bf(B, 'chest'), bf(B, 'torsoW')), w: 'torsoW' },
  { id: 'neck', parent: 'chest', J: [0, 1.45, 0], M: (B) => axis3(axisOf('neck'), bf(B, 'neck'), bf(B, 'neckW')), w: 'neckW' },
  { id: 'head', parent: 'neck', J: [0, 1.56, 0.01], M: (B) => uni3(bf(B, 'head')), w: 'head' },
  ...limbs('L'),
  ...limbs('R'),
];
const ANATOMY_GROUND = { node: 'footL', y: (B) => SEGMENT.footL.a[1] * bf(B, 'foot'), under: ANATOMY_NODES.map((n) => n.id) };
/** The anatomy's layout for a body (sim/body.js layout): { J, M, map(segId, p) }. */
export const anatomyLayout = (B) => layout(ANATOMY_NODES, B, ANATOMY_GROUND);

/** A segment for a body: its axis where his bones put it, its radius, bone, vessels and organs scaled with it. */
function scaleSegment(seg, Lo, B) {
  const node = ANATOMY_NODES.find((n) => n.id === seg.id);
  const w = bf(B, node.w);
  const map = (p) => Lo.map(seg.id, p);
  const v = vol3(Lo.M[seg.id]);
  return {
    ...seg,
    a: map(seg.a),
    b: map(seg.b),
    r: seg.r * w,
    bone: { ...seg.bone, r: seg.bone.r * w, fracture: Math.round(seg.bone.fracture * w * w), ...(seg.bone.back ? { back: seg.bone.back * w } : {}) },
    vessels: (seg.vessels ?? []).map((x) => ({ ...x, r: x.r * w })),
    ...(seg.organs ? { organs: seg.organs.map((o) => ({ ...o, c: map(o.c), r: o.r * v })) } : {}),
  };
}
/**
 * A segment under his muscle and fat (sim/bodyLayers.js tissueOf): its radius grown or shrunk by how
 * much more or less of each he has there than the average man; the vessels kept where they run
 * (their place round the bone, deep in the muscle: half its growth over them), so the depth from the
 * skin to an artery is his; the organs where they are (a heavy belly's fat is over them). `tissue`:
 * { skin, fat, muscle } (m) over it.
 */
function withTissue(seg, L) {
  const T = tissueOf(L, seg.id);
  if (!L) return { ...seg, tissue: T };
  const r0 = seg.r;
  const r = Math.max(seg.bone.r * 1.5 + 0.008, r0 + T.dMuscle + T.dFat);
  return { ...seg, r, tissue: T, vessels: (seg.vessels ?? []).map((v) => ({ ...v, off: Math.min(0.95, (v.off * r0 + 0.5 * T.dMuscle) / r) })) };
}
/** The tissue over a segment of his (sim/bodyLayers.js tissueOf: { skin, fat, muscle }, m). */
export const tissueAt = (B, id) => segmentOf(B, id)?.tissue ?? tissueOf(B?.layers ?? null, id);
const BODIES = new Map(); // bodyKey → { segs, seg, G, Lo }
const BY_OBJ = new WeakMap();
const AVG_BODY = { segs: null, seg: null, G: G0, Lo: null };
/** What follows from a body for the anatomy (cached): { segs (his SEGMENTS), seg (by id), G (his legs, for the stances), Lo (the layout) }. */
function bodyOf(B) {
  if (isAverage(B)) return AVG_BODY;
  let o = BY_OBJ.get(B);
  if (o) return o;
  const k = bodyKey(B);
  o = BODIES.get(k);
  if (!o) {
    const Lo = anatomyLayout(B);
    const segs = SEGMENTS.map((s) => withTissue(scaleSegment(s, Lo, B), B.layers ?? null));
    o = { segs, seg: Object.fromEntries(segs.map((s) => [s.id, s])), G: { knee: Lo.J.shinL[1], hk: Lo.J.thighL[1] / 0.92, tk: bf(B, 'torsoW') }, Lo };
    if (BODIES.size > 256) BODIES.clear();
    BODIES.set(k, o);
  }
  BY_OBJ.set(B, o);
  return o;
}
/** His segments (sim/body.js body; none or the average man's: SEGMENTS itself). */
export function segmentsOf(B) {
  return bodyOf(B).segs ?? SEGMENTS;
}
/** One of his segments by id. */
export function segmentOf(B, id) {
  return (bodyOf(B).seg ?? SEGMENT)[id];
}
/** A point of the average man's body that belongs to segment `id`, where it is in this body (standing). */
export function bodyPoint(B, id, p) {
  const o = bodyOf(B);
  return o.Lo ? o.Lo.map(id, p) : p.slice();
}

/** His segments where they are now (his own frame): [{ seg, a, b }]. */
export function posed(e) {
  const st = stanceOf(e);
  const o = bodyOf(e.body);
  // (a part cut off him is not there: sim/bodyHarm.js e.severed)
  const S = e.severed;
  return (o.segs ?? SEGMENTS).filter((seg) => !S?.[seg.id]).map((seg) => ({ seg, a: pose(seg.a, st, o.G), b: pose(seg.b, st, o.G), stance: st }));
}

/** A world point in his frame (his feet at the origin, +z his front, +x his left). */
export function toLocal(e, p) {
  const s = Math.sin(e.yaw ?? 0);
  const c = Math.cos(e.yaw ?? 0);
  const dx = p[0] - e.p[0];
  const dz = p[2] - e.p[2];
  return [dx * c - dz * s, p[1] - e.p[1], dx * s + dz * c];
}
/** A world direction in his frame. */
export function dirToLocal(e, d) {
  const s = Math.sin(e.yaw ?? 0);
  const c = Math.cos(e.yaw ?? 0);
  return [d[0] * c - d[2] * s, d[1], d[0] * s + d[2] * c];
}
/** A point of his frame in the world. */
export function toWorld(e, q) {
  const s = Math.sin(e.yaw ?? 0);
  const c = Math.cos(e.yaw ?? 0);
  return [e.p[0] + q[0] * c + q[2] * s, e.p[1] + q[1], e.p[2] - q[0] * s + q[2] * c];
}

/** Closest point of segment a-b to q: { t (0..1), d (distance) }. */
function segClosest(a, b, q) {
  const ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const L2 = ab[0] * ab[0] + ab[1] * ab[1] + ab[2] * ab[2] || 1e-9;
  let t = ((q[0] - a[0]) * ab[0] + (q[1] - a[1]) * ab[1] + (q[2] - a[2]) * ab[2]) / L2;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  const x = a[0] + ab[0] * t - q[0];
  const y = a[1] + ab[1] * t - q[1];
  const z = a[2] + ab[2] * t - q[2];
  return { t, d: Math.hypot(x, y, z) };
}

/** The segment a world point is in (the nearest one whose capsule holds it), or null: { seg, a, b, t, d }. */
export function hitAt(e, p) {
  const q = toLocal(e, p);
  let best = null;
  for (const P of posed(e)) {
    const c = segClosest(P.a, P.b, q);
    if (c.d <= P.seg.r && (!best || c.d / P.seg.r < best.d / best.seg.r)) best = { ...P, ...c };
  }
  return best;
}

/**
 * What a wound going in at p (world) along dir, `depth` m deep, passes through in segment P (from
 * hitAt): { bone (true: the bone hit), boneName, vessels [names], organs [names], bleed (L/min,
 * what is cut), effects [organ effects], depthIn (m), depths ({ name: m under his skin where it met
 * that bone, vessel or organ }), tissue (what was over the segment it went in at: { skin, fat,
 * muscle }, m: his own, sim/bodyLayers.js) }. Organs are looked for in the trunk and
 * head segments it passes (a round through the chest can reach the abdomen's organs too).
 */
export function pathThrough(e, P, p, dir, depth) {
  const q0 = toLocal(e, p);
  const d0 = dirToLocal(e, dir);
  const l = Math.hypot(...d0) || 1;
  const d = d0.map((v) => v / l);
  const out = { bone: false, boneName: null, vessels: [], organs: [], bleed: 0, effects: [], depthIn: 0, depths: {}, tissue: null };
  let entry = -1;
  const seen = new Set();
  const all = posed(e);
  const G = bodyOf(e.body).G;
  const steps = Math.max(1, Math.ceil(depth / 0.01));
  for (let k = 0; k <= steps; k++) {
    const s = (k / steps) * depth;
    const q = [q0[0] + d[0] * s, q0[1] + d[1] * s, q0[2] + d[2] * s];
    // which segment is it in now (it may pass from one to the next)
    let cur = null;
    for (const X of all) {
      const c = segClosest(X.a, X.b, q);
      if (c.d <= X.seg.r && (!cur || c.d / X.seg.r < cur.d / cur.seg.r)) cur = { ...X, ...c };
    }
    if (!cur) continue;
    out.depthIn = s;
    const seg = cur.seg;
    if (entry < 0) (entry = s), (out.tissue = seg.tissue ?? tissueOf(null, seg.id));
    const under = +(s - entry).toFixed(3);
    // the bone (a ring of bone for the pelvis and the skull: hit near the surface)
    const bd = seg.bone ? (seg.bone.ring ? Math.abs(cur.d - seg.bone.r * 0.9) : seg.bone.back ? backDist(cur, seg, q) : cur.d) : Infinity;
    if (seg.bone && bd < Math.max(seg.bone.r * (seg.bone.ring ? 0.25 : 1), 0.006) && !seen.has('bone:' + seg.id)) {
      seen.add('bone:' + seg.id);
      out.bone = true;
      out.boneName = out.boneName ?? seg.bone.name;
      out.boneSeg = out.boneSeg ?? seg.id;
      out.depths[seg.bone.name] = under;
    }
    // the vessels: their line through the segment (at an angle round the axis, off it)
    for (const v of seg.vessels ?? []) {
      if (seen.has(v.name) || cur.t < v.t[0] || cur.t > v.t[1]) continue;
      const vp = vesselPoint(cur, seg, v);
      if (Math.hypot(vp[0] - q[0], vp[1] - q[1], vp[2] - q[2]) < v.r + 0.008) {
        seen.add(v.name);
        out.vessels.push(v.name);
        out.depths[v.name] = under;
        out.bleed += v.rate;
      }
    }
    for (const o of seg.organs ?? []) {
      if (seen.has(o.name)) continue;
      const c = pose(o.c, cur.stance, G);
      if (Math.hypot(c[0] - q[0], c[1] - q[1], c[2] - q[2]) < o.r) {
        seen.add(o.name);
        out.organs.push(o.name);
        out.depths[o.name] = under;
        out.bleed += o.rate;
        out.effects.push(o.effect);
      }
    }
  }
  return out;
}

/** A spine: behind the trunk's axis (seg.bone.back m towards his back). */
function backDist(cur, seg, q) {
  const ax = [cur.a[0] + (cur.b[0] - cur.a[0]) * cur.t, cur.a[1] + (cur.b[1] - cur.a[1]) * cur.t, cur.a[2] + (cur.b[2] - cur.a[2]) * cur.t];
  // (lying, his back is up: +y; standing or crouched: −z)
  const sp = cur.stance === 'lie' ? [ax[0], ax[1] + seg.bone.back, ax[2]] : [ax[0], ax[1], ax[2] - seg.bone.back];
  return Math.hypot(sp[0] - q[0], sp[1] - q[1], sp[2] - q[2]);
}

/** Where a vessel runs at the point of the axis the wound is at. */
function vesselPoint(cur, seg, v) {
  const ax = [cur.a[0] + (cur.b[0] - cur.a[0]) * cur.t, cur.a[1] + (cur.b[1] - cur.a[1]) * cur.t, cur.a[2] + (cur.b[2] - cur.a[2]) * cur.t];
  // round the axis: his front (+z) at ang 0, his left (+x) at +π/2 (lying: his front is −y)
  const rr = v.off * seg.r;
  const fx = Math.sin(v.ang) * rr;
  const fz = Math.cos(v.ang) * rr;
  return cur.stance === 'lie' ? [ax[0] + fx, ax[1] - fz, ax[2]] : [ax[0] + fx, ax[1], ax[2] + fz];
}

/** How deep each kind of wound goes (m): a rifle round through a man, a fragment a few cm, a fist none. */
export const PENETRATION = { longsword: 0.22, katana: 0.18, machete: 0.12, rifle: 0.45, carbine: 0.4, mg: 0.5, marksman: 0.5, shotgun: 0.15, pistol: 0.25, knife: 0.12, arrow: 0.2, fragment: 0.08, fist: 0, sword: 0.2, bullet: 0.45 };
/** The kind of wound each weapon makes. */
export const WOUND_TYPE = { knife: 'stab', sword: 'cut', longsword: 'cut', katana: 'cut', machete: 'cut', fist: 'blunt', fragment: 'penetrating', arrow: 'penetrating' };
