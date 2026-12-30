/**
 * Bandages drawn on a figure (FEAT-435, WP-BANDAGE; what they are: sim/bandages.js, the numbers: src/files/rules/bandages.json).
 * Each bandage of his looks (`bandages`: the Rig's Looks and Wounds, human.html, the assistant's bandage, a crowd's rules) and
 * of the simulation's treatment (fig.simBandages: render/bodyWeatherFx.js from sim/physiology.js's bandaged wounds) is a small
 * mesh of its own, not more of his shader:
 *
 *  - **Wrapped round him where it sits**: a band round an axis (a limb's bone, his trunk, a loop round his head, his palm),
 *    its radius at each bearing the taut hull of his own skin's vertices there (his body's mesh as built: his fat, his
 *    sculpt; his ICT head's skin for the head's, lifted over his scalp's hair: the head he wears now, near or far, made
 *    again when it changes), ring by ring along it (sim/bandages.js fitBand; its faces out); over his clothes (layer
 *    'over': their drapes too, sim/clothDrape.js's still vertices). A finger's plaster and wrap round its segment (his
 *    hands' own flesh there, his shaped digits' joints), a pad laid on his skin over a wound, a sling (WP-BANDAGE2: over
 *    his clothes, a cradle of cloth under the forearm open on top, a strap from it up his front, round the back of his
 *    neck over his collar and down to it, lying on him).
 *  - **Moving with him**: skinned to his bones (each vertex his nearest skin vertex's bones and weights; the head's on his
 *    head); a finger's on the finger's own joint bone while the close rung has made them (operator/figureDetail.js), in his
 *    hands' baked pose at the near rung, else on the hand's, through his body's map as his hands' skin is.
 *  - **States**: clean, bloodied (the stain spreading from the wound under it: vertex colours, sim/bandages.js bloodTint),
 *    dirty and wet (the material library's fabric with its dirt and wet: render/materials.js mat).
 *  - **By the ladder** (rules ladder; no Graphics switch): close up the turns' lapped edges, the ends' lips and the weave (a
 *    code-made picture, weaveTexture: its colour and its bump) with the cloth's sheen; near and as a figure a plain band of colour (a few bearings, no lips, no weave); none
 *    on the crowd's instanced figures. Small ones (a finger's) gone past the near rung.
 *  - A bandage on his skin (not 'over') under his garments' cover is hidden (his clothes over it).
 *
 *   bandagesStep(fig)                 (OperatorFigure.applyLadder, each frame) his list now (looks and simulation), made again
 *                                     when it, his body's mesh, his head or his clothes change; each one's rung shown
 *   followFingerBandages(fig)         (OperatorFigure.update, after the digits' step) a finger's on its joint bone or the hand's
 *   dropBandages(fig)                 none on him (their meshes let go)
 *   bandageList(fig)                  his entries now (his looks' and the simulation's)
 *   bandageSite(fig, e)               where one goes: { on, frame, half, bones, … } (bind pose)
 *   placeBandage(kind, at, o)         an entry from a click on him (at: { p, n } bind pose: pickBind) of a kind, o its look
 *   pickBind(fig, raycaster)          the first of his meshes the ray meets as a bind-pose point and normal, or null
 *   weaveTexture()                    the weave's picture (made by code, shared)
 */
import * as THREE from 'three';
import { mat } from '../render/materials.js';
import { RUNG_NAMES } from '../render/people.js';
import { REST, BI, BONES, rigLayout } from './rig.js';
import { rigFile } from '../rig/rigFiles.js';
import { prepared } from '../rig/rigDetail.js';
import { bindOfHit } from './traceFig.js';
import { skinEndOf, ictHeadReady } from './ictHead.js';
import { scalpMask } from './hairStrands.js';
import { toHead } from './hairBuild.js';
import { BANDAGES, DIGITS, normalizeBandages, normalizeBandage, bandageLook, fitBand, bandArrays, troughArrays, ribbonArrays, bloodTint } from '../sim/bandages.js';

const R = BANDAGES;
const FIT = R.fit;
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const crs = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const nrm = (a) => mul(a, 1 / (Math.hypot(a[0], a[1], a[2]) || 1));
const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const rest = (n) => REST[n]?.toArray() ?? null;
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);

/** A band's frame about an axis: u its front (bearing 0: the way he faces, else up), v a quarter turn on. */
function frameAbout(c, ax) {
  ax = nrm(ax);
  let f = [0, 0, 1];
  if (Math.abs(dot(f, ax)) > 0.9) f = [0, 1, 0];
  const u = nrm(sub(f, mul(ax, dot(f, ax))));
  return { c, ax, u, v: crs(ax, u) };
}
/**
 * The digits his hands are drawn with (prepared: their joints, radii, tips): his own shaped rig's where the close rung has
 * made it (operator/figureDetail.js fig.dd: his longer or thicker fingers, operator/handSculpt.js shapedRig), else the
 * human rig file's; null: none.
 */
function digitsOf(fig = null) {
  if (fig?.dd?.N?.digits) return fig.dd.N.digits;
  const Rg = rigFile('human')?.rigs?.human;
  return Rg ? prepared(Rg)?.digits ?? null : null;
}
/** Whether an entry is worn over his clothes: its own layer, or its kind's (a sling is). */
const overOf = (e) => e?.layer === 'over' || R.kinds[e?.kind]?.layer === 'over';
/** A finger's segment: { d (its digit), j (its joint), a, b (its ends), r (its radius) } or null. */
function fingerSeg(at, fig = null) {
  const m = /^(thumb|index|middle|ring|little)([LR])([123])$/.exec(at ?? '');
  const D = m ? digitsOf(fig)?.[m[1] + m[2]] : null;
  if (!D) return null;
  const k = Math.min(+m[3] - 1, D.joints.length - 1), j = D.joints[k];
  const b = D.joints[k + 1]?.at ?? D.tip, r = (j.r + (D.joints[k + 1]?.r ?? j.r)) / 2;
  return { D, j, a: j.at, b, r, side: m[2] };
}

/**
 * Where an entry goes (bind pose): { on, frame, half, fit (the bones whose skin it is fitted to), head (his head's skin),
 * cap, w (the wound under it, else its front), … }; a finger's its segment; a pad its place and normal; a sling its parts.
 */
export function bandageSite(fig, e) {
  const L = bandageLook(e), K = L.K, s = e.side ?? 'R', half = L.width / 2;
  if (K.on === 'limb') {
    const a = rest(K.bones[0] + s), b = rest(K.bones[1] + s);
    if (!a || !b) return null;
    const ab = sub(b, a), len = Math.hypot(...ab);
    let t = e.at ?? K.at;
    if (e.at == null && e.w) t = clamp(dot(sub(e.w, a), ab) / (len * len), 0, 1);
    t = clamp(t, half / len, 1 - half / len);
    return { on: 'band', frame: frameAbout(lerp(a, b, t), ab), half, fit: K.fit.map((n) => n + s), seg: [a, b], cap: FIT.cap.limb };
  }
  if (K.on === 'wrist') {
    const a = rest('foreArm' + s), b = rest('hand' + s);
    return { on: 'band', frame: frameAbout(b, sub(b, a)), half, fit: ['foreArm' + s, 'hand' + s], cap: FIT.cap.limb };
  }
  if (K.on === 'hand') {
    const h = rest('hand' + s), D = digitsOf(fig);
    const kn = ['index', 'middle', 'ring', 'little'].map((d) => D?.[d + s]?.joints?.[0]?.at).filter(Boolean);
    const k = kn.length ? mul(kn.reduce(add, [0, 0, 0]), 1 / kn.length) : add(h, mul(nrm(sub(h, rest('foreArm' + s))), 0.09));
    const ax = sub(k, h), len = Math.hypot(...ax);
    const hf = Math.min(half, len * 0.45);
    // (his knuckles' joints as round as they are: the palm's hull from them and his hand's skin)
    const extra = [];
    for (const d of ['index', 'middle', 'ring', 'little', 'thumb']) for (const j of (D?.[d + s]?.joints ?? []).slice(0, d === 'thumb' ? 1 : 2)) for (let q = 0; q < 14; q++) {
      const th = (q / 14) * 2 * Math.PI, ph = (q % 2 ? 0.5 : -0.5);
      extra.push(j.at[0] + j.r * Math.cos(th) * Math.cos(ph), j.at[1] + j.r * Math.sin(ph), j.at[2] + j.r * Math.sin(th) * Math.cos(ph));
    }
    return { on: 'band', frame: frameAbout(lerp(h, k, 0.5), ax), half: hf, fit: ['hand' + s], cap: FIT.cap.hand, extraP: new Float32Array(extra), palm: FIT.palm };
  }
  if (K.on === 'torso') {
    const [y0, y1] = K.range;
    let y = e.at ?? (e.w ? e.w[1] : K.at);
    y = clamp(y, y0 + half, y1 - half);
    return { on: 'band', frame: frameAbout([0, y, 0.01], [0, 1, 0]), half, fit: K.fit, cap: FIT.cap.torso };
  }
  if (K.on === 'head') {
    const h = rest('head'), m = s === 'L' && K.sided ? -1 : 1;
    const c = add(h, [K.centre[0] * m, K.centre[1], K.centre[2]]);
    return { on: 'band', frame: frameAbout(c, [K.axis[0] * m, K.axis[1], K.axis[2]]), half, head: true, fit: ['head', 'neck'], cap: FIT.cap.head };
  }
  if (K.on === 'finger') {
    const F = fingerSeg(e.at, fig);
    if (!F) return null;
    const len = Math.hypot(...sub(F.b, F.a));
    // (WP-BANDAGE2: fitted to his hands' own flesh round the segment, within cap of its axis: his drawn finger, not the bone's radius)
    return { on: 'finger', frame: frameAbout(lerp(F.a, F.b, 0.5), sub(F.b, F.a)), half: Math.min(half, len * 0.6), r: F.r, cap: F.r * FIT.fingerCap, seg: [F.a, F.b], digit: F.j.name, digitAt: F.j.at, hand: 'hand' + F.side };
  }
  if (K.on === 'pad') {
    let p = e.p ?? e.w ?? add(rest('chest'), [0.05, -0.05, 0.12]);
    let n = e.n;
    if (!n) n = nrm(sub(p, [0, p[1], 0]));
    return { on: 'pad', p, n: nrm(n), w: L.width / 2, h: (L.width / 2) * (K.aspect ?? 0.8) };
  }
  if (K.on === 'sling') {
    const a = rest('foreArm' + s), b = rest('hand' + s), ab = sub(b, a), len = Math.hypot(...ab);
    const [c0, c1] = K.cradle, N = K.neck;
    const nk = rest('neck');
    const cf = frameAbout(lerp(a, b, (c0 + c1) / 2), ab);
    // (WP-BANDAGE2: the cradle's bottom the way down from the forearm (bind pose; the sling's pose keeps the forearm across him))
    const down = Math.atan2(-cf.v[1], -cf.u[1]);
    return {
      on: 'sling', side: s, K,
      cradle: { frame: cf, half: ((c1 - c0) * len) / 2, fit: ['foreArm' + s, 'hand' + s, 'upperArm' + s], seg: [a, b], cap: K.cap ?? FIT.cap.limb, loose: K.loose, down },
      neck: { frame: frameAbout(add(nk, N.centre), N.axis), half: N.width / 2, fit: ['neck', 'chest'], cap: FIT.cap.limb },
      // (both arms' bones: their sleeves are not the trunk the strap lies on)
      arm: ['L', 'R'].flatMap((q) => [[rest('upperArm' + q), rest('foreArm' + q)], [rest('foreArm' + q), rest('hand' + q)]]),
    };
  }
  return null;
}

/* ---------- his skin's points ---------- */

const DOM = new WeakMap();
/** A skinned geometry's vertices' strongest bone (by index into his skeleton), once a geometry. */
function dominant(g) {
  let D = DOM.get(g);
  if (D) return D;
  const si = g.getAttribute('skinIndex'), sw = g.getAttribute('skinWeight'), n = g.getAttribute('position')?.count ?? 0;
  D = new Uint8Array(n).fill(255);
  if (si && sw) for (let i = 0; i < n; i++) {
    let b = 0;
    for (let k = 1; k < 4; k++) if (sw.getComponent(i, k) > sw.getComponent(i, b)) b = k;
    D[i] = si.getComponent(i, b);
  }
  DOM.set(g, D);
  return D;
}
/** His body's mesh (the full rung's: as built for him). */
const bodyMesh = (fig) => fig.lod?.[0]?.[0] ?? null;
/** A bone's own length at rest: its joint to its first child's (none: null). */
let CHILD = null; // (built on first use: rig.js imports this file, so BONES is not ready at load)
const boneSeg = (i) => {
  if (!CHILD) {
    CHILD = {};
    for (const [n, par] of BONES) if (par && !CHILD[par]) CHILD[par] = n;
  }
  const n = BONES[i]?.[0], c = n && CHILD[n];
  return n && c && REST[n] && REST[c] ? [REST[n].toArray(), REST[c].toArray()] : null;
};
/** A point's distance to the segment a → b. */
function segDist(p, a, b) {
  const ab = sub(b, a), t = clamp(dot(sub(p, a), ab) / (dot(ab, ab) || 1), 0, 1);
  return Math.hypot(...sub(p, lerp(a, b, t)));
}
/**
 * His skin's points whose strongest bone is one of `bones`: { P (flat xyz), idx (into his body's mesh), n }. seg (a limb's
 * band: its bone's a → b): a point of another bone kept only where it is as near that segment as its own bone's (a bent
 * elbow's upper arm is not taken into the forearm's wrap).
 */
function skinPoints(fig, bones, seg = null) {
  const m = bodyMesh(fig), g = m?.geometry, pos = g?.getAttribute('position');
  if (!pos) return { P: new Float32Array(0), idx: new Int32Array(0), n: 0 };
  const want = new Set(bones.map((b) => BI[b]).filter((i) => i != null));
  const D = dominant(g), P = [], idx = [];
  const own = seg ? BI[bones[0]] : null, segs = new Map();
  for (let i = 0; i < pos.count; i++) {
    if (!want.has(D[i])) continue;
    if (seg && D[i] !== own) {
      if (!segs.has(D[i])) segs.set(D[i], boneSeg(D[i]));
      const S = segs.get(D[i]), p = [pos.getX(i), pos.getY(i), pos.getZ(i)];
      if (S && segDist(p, seg[0], seg[1]) > segDist(p, S[0], S[1])) continue;
    }
    P.push(pos.getX(i), pos.getY(i), pos.getZ(i)), idx.push(i);
  }
  return { P: new Float32Array(P), idx: new Int32Array(idx), n: idx.length };
}
/**
 * The head he wears now (WP-BANDAGE2): his own ICT head or the near rung's shared copy (or the one put by a moment at the
 * far rung), else the far rung's decimated one (operator/ictFar.js); its bind-pose positions, normals and head-local shape.
 * → { key (what it is: a change makes his head's bandages again), P, N, H (head-local; null: from P), n } or null.
 */
function headNow(fig) {
  const I = fig?.ictHead ?? fig?.ictNear ?? fig?.ictNearKept;
  if (I?.P0?.length) {
    const D = ictHeadReady();
    return { key: I.P0, P: I.P0, N: I.N0 ?? null, H: I.H ?? null, n: Math.min(I.P0.length / 3, D ? skinEndOf(D) : Infinity) };
  }
  const G = fig?.ictFar?.geometry, p = G?.getAttribute?.('position');
  if (p?.count) return { key: G, P: p.array, N: G.getAttribute('normal')?.array ?? null, H: null, n: p.count };
  return null;
}
const HEAD_PTS = new WeakMap();
/**
 * His head's skin at rest (bind pose: the face and the back of the head and neck, not the eyes, teeth or lashes), lifted
 * over his scalp's hair (where hair grows on it: operator/hairStrands.js scalpMask, out along its normal by fit.hairLift),
 * so a band round his head lies over his hair, not under it; or null (no head yet: his body's skin is used meanwhile).
 */
function headPoints(fig) {
  const h = headNow(fig);
  if (!h) return null;
  let out = HEAD_PTS.get(h.key);
  if (out) return out;
  const n = h.n, P = new Float32Array(n * 3), lift = FIT.hairLift ?? 0;
  for (let i = 0; i < n; i++) {
    const x = h.P[i * 3], y = h.P[i * 3 + 1], z = h.P[i * 3 + 2];
    let m = 0;
    if (lift > 0 && h.N) m = scalpMask(h.H ? [h.H[i * 3], h.H[i * 3 + 1], h.H[i * 3 + 2]] : toHead(x, y, z));
    P[i * 3] = x + (m ? h.N[i * 3] * lift * m : 0);
    P[i * 3 + 1] = y + (m ? h.N[i * 3 + 1] * lift * m : 0);
    P[i * 3 + 2] = z + (m ? h.N[i * 3 + 2] * lift * m : 0);
  }
  HEAD_PTS.set(h.key, (out = { P, n }));
  return out;
}
/** His hands' mesh in the bind pose (the person's fourth: his shaped hands' where he has them, not the near rung's baked pose), or null. */
function handsGeometry(fig) {
  const m = fig?.lod?.find(([, k, i]) => k === 'person' && i === 3)?.[0];
  if (!m) return null;
  const e = fig.dd?.meshes?.find((x) => x.m === m);
  return e?.base ?? m.geometry ?? null;
}
/** His hands' flesh round a finger's segment (bind pose, within 4 cm of its middle): { P, n } (none: n 0). */
function fingerPoints(fig, site) {
  const g = handsGeometry(fig), pos = g?.getAttribute?.('position');
  if (!pos?.count) return { P: new Float32Array(0), n: 0 };
  const c = site.frame.c, A = pos.array, out = [];
  for (let i = 0; i < pos.count; i++) {
    const dx = A[i * 3] - c[0], dy = A[i * 3 + 1] - c[1], dz = A[i * 3 + 2] - c[2];
    if (dx * dx + dy * dy + dz * dz < 0.0016) out.push(A[i * 3], A[i * 3 + 1], A[i * 3 + 2]);
  }
  return { P: new Float32Array(out), n: out.length / 3 };
}
/** His clothes' surface (their drapes' still vertices, bind pose) and their half thickness. */
function clothPoints(fig) {
  const out = [];
  for (const it of fig?.cloth?.items ?? []) {
    const D = it.D, g = it.g;
    if (!D?.pos || it.cutter || g?.shell) continue;
    out.push({ P: D.pos, n: D.pos.length / 3, add: (g?.thick ?? 1) / 2000 });
  }
  return out;
}
/** Whether any of his clothes' points lie in a band's slab round its axis (within cap): a band on his skin under them. */
function clothOver(cloth, site) {
  const { c, ax, u, v } = site.frame;
  for (const S of cloth)
    for (let k = 0; k < S.n; k += 3) {
      const d = [S.P[k * 3] - c[0], S.P[k * 3 + 1] - c[1], S.P[k * 3 + 2] - c[2]];
      if (Math.abs(dot(d, ax)) > site.half) continue;
      const pu = dot(d, u), pv = dot(d, v);
      if (pu * pu + pv * pv < site.cap * site.cap) return true;
    }
  return false;
}

/* ---------- the meshes ---------- */

let WEAVE = null;
/** The weave's picture: threads over and under with gaps between (made by code, greyscale; the material's map). */
export function weaveTexture() {
  if (WEAVE) return WEAVE;
  const W = R.detail.weave, N = W.size, T = W.threads, data = new Uint8Array(N * N * 4);
  const cell = N / T;
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const fx = (x % cell) / cell, fy = (y % cell) / cell;
      const gx = Math.abs(fx - 0.5) * 2, gy = Math.abs(fy - 0.5) * 2;
      // (a thread across where |fy - .5| is small, one along where |fx - .5| is; the gaps between them darker)
      const along = 1 - gx, across = 1 - gy;
      const over = (Math.floor(x / cell) + Math.floor(y / cell)) % 2 ? along : across;
      const thread = Math.max(along, across) > W.gap ? 0.78 + 0.22 * over : 0.55;
      const v = Math.round(255 * thread);
      const i = (y * N + x) * 4;
      data[i] = data[i + 1] = data[i + 2] = v;
      data[i + 3] = 255;
    }
  WEAVE = new THREE.DataTexture(data, N, N);
  WEAVE.wrapS = WEAVE.wrapT = THREE.RepeatWrapping;
  WEAVE.colorSpace = THREE.SRGBColorSpace;
  WEAVE.magFilter = THREE.LinearFilter;
  WEAVE.minFilter = THREE.LinearMipmapLinearFilter;
  WEAVE.generateMipmaps = true;
  WEAVE.needsUpdate = true;
  return WEAVE;
}
/**
 * The material of a state and colour at a level: the material library's fabric (shared). Close up the weave as its picture
 * and its relief (bumpMap: the threads over and under; three's own bump, on WebGPU too), the cloth's soft rim (the library's
 * sheen; rules detail); a plain colour further off.
 */
function bandMaterial(L, level) {
  const S = L.S, colour = S.colour ?? R.colours[L.K.colour] ?? R.colours.gauze, D = R.detail;
  const near = level === 'full' ? { map: weaveTexture(), bumpMap: weaveTexture(), bumpScale: D.bumpScale ?? 0.5, sheen: D.sheen ?? 0, sheenRough: D.sheenRough ?? 0.7 } : { maps: false };
  return mat('fabric', { color: colour, vertexColors: true, dirt: S.dirt ?? 0, wet: S.wet ?? 0, ...near });
}
/**
 * Each vertex's bones: his nearest skin vertex's (within the weight set: its points' indices into his body's mesh), else
 * on the bone `fallback` wholly.
 */
/** Points (flat xyz, n of them) hashed by place in cells of size c: each(x, y, z, fn) calls fn(k) for those in the 27 cells round it. */
function gridOf(P, n, c) {
  const H = new Map(), key = (x, y, z) => ((Math.floor(x / c) + 2048) * 4096 + (Math.floor(y / c) + 2048)) * 4096 + (Math.floor(z / c) + 2048);
  for (let k = 0; k < n; k++) {
    const q = key(P[k * 3], P[k * 3 + 1], P[k * 3 + 2]);
    const L = H.get(q);
    if (L) L.push(k);
    else H.set(q, [k]);
  }
  return (x, y, z, fn) => {
    const cx = Math.floor(x / c), cy = Math.floor(y / c), cz = Math.floor(z / c);
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let d = -1; d <= 1; d++) {
      const L = H.get(((cx + a + 2048) * 4096 + (cy + b + 2048)) * 4096 + (cz + d + 2048));
      if (L) for (const k of L) fn(k);
    }
  };
}
function skinOf(fig, pos, set, fallback) {
  const n = pos.length / 3, si = new Uint16Array(n * 4), sw = new Float32Array(n * 4);
  const g = bodyMesh(fig)?.geometry, A = g?.getAttribute('skinIndex'), B = g?.getAttribute('skinWeight');
  const fb = BI[fallback] ?? 0;
  const near = set && A && B && set.n ? gridOf(set.P, set.n, FIT.weightReach) : null;
  for (let i = 0; i < n; i++) {
    let best = -1, bd = FIT.weightReach * FIT.weightReach;
    const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2];
    near?.(x, y, z, (k) => {
      const d = (set.P[k * 3] - x) ** 2 + (set.P[k * 3 + 1] - y) ** 2 + (set.P[k * 3 + 2] - z) ** 2;
      if (d < bd) (bd = d), (best = set.idx[k]);
    });
    if (best < 0) {
      si[i * 4] = fb;
      sw[i * 4] = 1;
      continue;
    }
    for (let k = 0; k < 4; k++) (si[i * 4 + k] = A.getComponent(best, k)), (sw[i * 4 + k] = B.getComponent(best, k));
  }
  return { si, sw };
}
/** A geometry from flat arrays (normals made), its blood's tint, skinned when si given. */
function geometryOf(A, tint, sk) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(A.pos, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(A.uv, 2));
  g.setAttribute('color', new THREE.BufferAttribute(tint, 3));
  if (sk) (g.setAttribute('skinIndex', new THREE.BufferAttribute(sk.si, 4)), g.setAttribute('skinWeight', new THREE.BufferAttribute(sk.sw, 4)));
  g.setIndex(A.idx);
  g.computeVertexNormals();
  g.computeBoundingSphere();
  return g;
}
/** The wound under it (bind pose): its own, else the band's front at its middle. */
const woundOf = (e, site, Rr, bear) => e.w ?? (site.frame ? add(site.frame.c, mul(site.frame.u, Rr?.[(Math.floor((Rr.length / bear) / 2)) * bear] ?? 0.05)) : site.p ?? null);

/**
 * A finger's band's radii (WP-BANDAGE2): the hull of his hands' own flesh round the segment (within its cap: not the next
 * finger's), the digit's radius where too little of it is there (his hands not made yet, a test's figure).
 */
function fingerRadii(fig, site, rings, bear) {
  const F = fingerPoints(fig, site);
  if (F.n < 6) return new Float32Array(rings * bear).fill(site.r);
  return fitBand(F.P, site.frame, { n: F.n, half: site.half, rings, bear, slab: FIT.fingerSlab, cap: site.cap, fallback: site.r, smooth: FIT.smooth });
}
/** One band (a wrap round his limb, trunk, palm or head) at a level: its geometry (bind pose). */
function bandGeometry(fig, e, L, site, level, src) {
  const detail = level === 'full', bear = detail ? FIT.bear : FIT.bearFar;
  const rings = detail ? Math.max(FIT.ringsMin, Math.ceil(L.turns * FIT.ringsPerTurn) + 1) : 2;
  const fb = site.r ?? (site.cap ?? 0.1) * 0.5;
  const Rr = site.r != null
    ? fingerRadii(fig, site, rings, bear)
    : fitBand(src.P, site.frame, { n: src.n, half: site.half, rings, bear, slab: FIT.slab, cap: site.cap, fallback: fb, smooth: FIT.smooth, extra: src.extra });
  if (site.palm) for (let i = 0; i < Rr.length; i++) Rr[i] = Math.max(Rr[i], site.palm);
  const A = bandArrays(site.frame, Rr, { half: site.half, bear, thick: R.thick + FIT.clear, turns: L.turns, detail, ridge: R.detail.ridge, lip: R.detail.lip, tile: L.K.tile ?? R.detail.weave.tile, sub: 2 });
  const tint = bloodTint(A.pos, woundOf(e, site, Rr, bear), { amount: L.blood, base: L.S.colour ?? R.colours[L.K.colour] });
  return { A, tint };
}
/** A pad laid on his skin: a grid on its tangent plane, each point at his skin under it, puffed in its middle. */
function padArrays(site, src, L, detail) {
  const [gx, gy] = detail ? L.K.grid ?? [6, 3] : [2, 1];
  const n = site.n;
  let t1 = crs(n, [0, 1, 0]);
  if (Math.hypot(...t1) < 0.2) t1 = crs(n, [1, 0, 0]);
  t1 = nrm(t1);
  const t2 = crs(n, t1);
  const nx = gx * 2 + 1, ny = gy * 2 + 1;
  const near = gridOf(src.P, src.n, 0.06);
  const pos = new Float32Array(nx * ny * 3), uv = new Float32Array(nx * ny * 2);
  for (let j = 0; j < ny; j++)
    for (let i = 0; i < nx; i++) {
      const a = (i / (nx - 1) - 0.5) * 2 * site.w, b = (j / (ny - 1) - 0.5) * 2 * site.h;
      const q = add(add(site.p, mul(t1, a)), mul(t2, b));
      // (his skin under it: the highest of his points within reach of the line through q along n)
      let hgt = null;
      near(q[0], q[1], q[2], (k) => {
        const d = [src.P[k * 3] - q[0], src.P[k * 3 + 1] - q[1], src.P[k * 3 + 2] - q[2]];
        const h = dot(d, n), lat = dot(d, d) - h * h;
        if (lat < 0.012 * 0.012 && Math.abs(h) < 0.06 && (hgt == null || h > hgt)) hgt = h;
      });
      const ea = 1 - (a / site.w) ** 2, eb = 1 - (b / site.h) ** 2;
      const puff = detail ? R.thick * (L.K.puff ?? 2) * Math.max(0, ea * eb) : 0;
      const off = (hgt ?? 0) + R.thick + FIT.clear + puff;
      const p = add(q, mul(n, off));
      pos.set(p, (j * nx + i) * 3);
      uv.set([(a + site.w) / R.detail.weave.tile, (b + site.h) / R.detail.weave.tile], (j * nx + i) * 2);
    }
  const idx = [];
  for (let j = 0; j < ny - 1; j++)
    for (let i = 0; i < nx - 1; i++) {
      const p0 = j * nx + i, p1 = p0 + 1, q0 = p0 + nx, q1 = q0 + 1;
      idx.push(p0, p1, q0, p1, q1, q0);
    }
  return { pos, uv, idx };
}
/** The distance from p to the segment a b. */
const toSeg = (p, a, b) => segDist(p, a, b);
/**
 * The sling's strap's way (WP-BANDAGE2), each point kept on his surface, not through it: q (m, bind pose) pushed out from
 * his trunk's axis (x 0, z 0.01) till clear of the points of sets ({ P, n, add }: his trunk's skin, his clothes but his
 * sleeves) under it (within the strap's slab of its height, within window m of it round the trunk).
 * → [q', the way out].
 */
function onSurface(q, sets, S) {
  const cz = 0.01, dx = q[0], dz = q[2] - cz, rq = Math.hypot(dx, dz) || 1e-6, th = Math.atan2(dx, dz);
  let need = 0;
  for (const T of sets)
    for (let k = 0; k < T.n; k++) {
      const y = T.P[k * 3 + 1];
      if (Math.abs(y - q[1]) > S.slab) continue;
      const px = T.P[k * 3], pz = T.P[k * 3 + 2] - cz, rp = Math.hypot(px, pz);
      let d = Math.atan2(px, pz) - th;
      d -= Math.round(d / (2 * Math.PI)) * 2 * Math.PI;
      if (Math.abs(d) * rp > S.window) continue;
      need = Math.max(need, rp + (T.add ?? 0) + S.clear + R.thick / 2);
    }
  const out = [dx / rq, 0, dz / rq];
  return [need > rq ? add(q, mul(out, need - rq)) : q, out];
}
/** Bone weights (skinOf's: { si, sw }, four a vertex) blended: a's × (1 − t) and b's × t, the four strongest kept. */
function blendW(a, ia, b, ib, t) {
  const W = new Map();
  for (let k = 0; k < 4; k++) {
    W.set(a.si[ia * 4 + k], (W.get(a.si[ia * 4 + k]) ?? 0) + a.sw[ia * 4 + k] * (1 - t));
    W.set(b.si[ib * 4 + k], (W.get(b.si[ib * 4 + k]) ?? 0) + b.sw[ib * 4 + k] * t);
  }
  const top = [...W.entries()].filter(([, w]) => w > 0).sort((x, y) => y[1] - x[1]).slice(0, 4);
  const tot = top.reduce((s, [, w]) => s + w, 0) || 1;
  return top.map(([bi, w]) => [bi, w / tot]);
}
/**
 * A sling at a level (WP-BANDAGE2): its cradle, a trough of cloth under the forearm, open on top (sim/bandages.js
 * troughArrays: over his sleeve, loose, sagging at its middle); and its strap, one ribbon (ribbonArrays) from the cradle's
 * wrist end up his front to his neck on the other side, round the back of his neck over his collar and down his front on
 * the sling's side to the cradle's elbow end, lying on his trunk and clothes (onSurface) and his neck (the neck's loop
 * fitted round them). Worn over his clothes (its kind's layer). → its parts.
 */
function slingParts(fig, e, L, site, level, cloth) {
  const K = site.K, detail = level === 'full', base = L.S.colour ?? R.colours[K.colour], tile = K.tile ?? R.detail.weave.tile;
  const s = site.side, sx = s === 'L' ? 1 : -1, parts = [];
  // (the cradle: round the forearm's sleeve (or skin), the bottom part of a turn)
  const C = site.cradle, csk = skinPoints(fig, C.fit, C.seg);
  const bear = detail ? FIT.bear : FIT.bearFar, rings = detail ? FIT.ringsMin + 2 : 2;
  const CR = fitBand(csk.P, C.frame, { n: csk.n, half: C.half, rings, bear, slab: FIT.slab, cap: C.cap, fallback: C.cap * 0.5, smooth: FIT.smooth, extra: cloth });
  const T = troughArrays(C.frame, CR, { half: C.half, bear, down: C.down, arc: ((K.arc ?? 220) * Math.PI) / 180, loose: C.loose, thick: R.thick, sag: K.sag ?? 0, sub: detail ? 2 : 1, tile });
  const cw = skinOf(fig, T.pos, csk, C.fit[0]);
  parts.push({ geometry: geometryOf(T, bloodTint(T.pos, e.w ?? null, { amount: L.blood, base }), cw), skinned: true });
  // (the cradle's ends: their top, where the strap is tied)
  const up = [-(C.frame.u[0] * Math.cos(C.down) + C.frame.v[0] * Math.sin(C.down)), -(C.frame.u[1] * Math.cos(C.down) + C.frame.v[1] * Math.sin(C.down)), -(C.frame.u[2] * Math.cos(C.down) + C.frame.v[2] * Math.sin(C.down))];
  const endTop = (sgn) => {
    const ring = sgn < 0 ? 0 : rings - 1;
    let r = 0;
    for (let j = 0; j < bear; j++) r = Math.max(r, CR[ring * bear + j]);
    return add(add(C.frame.c, mul(C.frame.ax, sgn * C.half)), mul(up, r * C.loose * (K.rim ?? 1) + R.thick));
  };
  const wristEnd = endTop(1), elbowEnd = endTop(-1);
  // (the neck's loop: round his neck and collar at its foot, from the front on the other side round the back to the front on his side)
  const N = site.neck, NK = K.neck, nsk = skinPoints(fig, N.fit);
  const nb = 36, NR = fitBand(nsk.P, N.frame, { n: nsk.n, half: N.half, rings: 2, bear: nb, slab: FIT.slab, cap: N.cap, fallback: 0.06, smooth: FIT.smooth, extra: cloth });
  const rAt = (ph) => {
    const b = ((ph / (2 * Math.PI)) % 1 + 1) % 1 * nb, j0 = Math.floor(b) % nb, j1 = (j0 + 1) % nb, w = b - Math.floor(b);
    return ((NR[j0] + NR[nb + j0]) / 2) * (1 - w) + ((NR[j1] + NR[nb + j1]) / 2) * w;
  };
  const ph0 = ((NK.around ?? 38) * Math.PI) / 180, phOpp = -sx * ph0, dir = Math.sign(phOpp);
  const loopN = detail ? NK.steps ?? 18 : Math.max(6, Math.round((NK.steps ?? 18) / 3));
  const loop = [];
  for (let k = 0; k <= loopN; k++) {
    const ph = phOpp + dir * (k / loopN) * (2 * Math.PI - 2 * ph0);
    const o = add(mul(N.frame.u, Math.cos(ph)), mul(N.frame.v, Math.sin(ph)));
    loop.push({ q: add(N.frame.c, mul(o, rAt(ph) + R.thick / 2 + FIT.clear)), o });
  }
  // (down his front: his trunk's skin and his clothes (not his sleeves) under it)
  const S = K.strap, trunk = skinPoints(fig, ['hips', 'spine', 'chest', 'neck']);
  const armOff = (p) => site.arm.every(([a, b]) => toSeg(p, a, b) > S.armClear);
  const cl = cloth.map((c) => {
    const P = [];
    for (let k = 0; k < c.n; k++) {
      const p = [c.P[k * 3], c.P[k * 3 + 1], c.P[k * 3 + 2]];
      if (armOff(p)) P.push(...p);
    }
    return { P: new Float32Array(P), n: P.length / 3, add: c.add };
  });
  const sets = [{ P: trunk.P, n: trunk.n, add: 0 }, ...cl];
  const steps = detail ? S.steps : S.stepsFar ?? 5;
  const hang = (from, to) => {
    const out = [];
    for (let k = 1; k < steps; k++) {
      const t = k / steps, [q, o] = onSurface(lerp(from, to, t), sets, S);
      out.push({ q, o: nrm(lerp(o, up, Math.max(0, (to === loop[0].q ? 1 - t : t) - 0.6) / 0.4)), t });
    }
    return out;
  };
  const a = hang(wristEnd, loop[0].q), b = hang(loop[loopN].q, elbowEnd);
  const path = [{ q: wristEnd, o: up, end: 'w' }, ...a.map((p) => ({ ...p, seg: 'a' })), ...loop.map((p) => ({ ...p, seg: 'n' })), ...b.map((p) => ({ ...p, seg: 'b' })), { q: elbowEnd, o: up, end: 'e' }];
  const Q = new Float32Array(path.flatMap((p) => p.q)), O = new Float32Array(path.flatMap((p) => p.o));
  const A = ribbonArrays(Q, O, { width: S.width, thick: R.thick, tile });
  // (its bones: the neck's loop on his neck and chest; each hanging length blended from its top on him to the cradle's end on the forearm)
  const nw = skinOf(fig, Q, nsk, 'neck'), fw = skinOf(fig, new Float32Array([...wristEnd, ...elbowEnd]), csk, C.fit[0]);
  const m = path.length, iA = 1 + a.length, iB = iA + loopN;
  const wOf = (k) => {
    const p = path[k];
    if (p.end === 'w') return blendW(fw, 0, fw, 0, 0);
    if (p.end === 'e') return blendW(fw, 1, fw, 1, 0);
    if (p.seg === 'a') return blendW(fw, 0, nw, iA, p.t);
    if (p.seg === 'b') return blendW(nw, iB, fw, 1, p.t);
    return blendW(nw, k, nw, k, 0);
  };
  const n = A.pos.length / 3, si = new Uint16Array(n * 4), sw = new Float32Array(n * 4);
  for (let k = 0; k < m; k++) {
    const W = wOf(k);
    for (const i of [k * 2, k * 2 + 1, m * 2 + k * 2, m * 2 + k * 2 + 1]) W.forEach(([bi, w], q) => ((si[i * 4 + q] = bi), (sw[i * 4 + q] = w)));
  }
  parts.push({ geometry: geometryOf(A, bloodTint(A.pos, e.w ?? null, { amount: L.blood, base }), { si, sw }), skinned: true });
  return parts;
}

/**
 * One entry's parts at a level ('full' | 'band'): [{ geometry, skinned, host (a finger's), origin }], and whether his clothes
 * cover it (a band on his skin under them).
 */
function entryParts(fig, e, level, cloth) {
  const L = bandageLook(e), site = bandageSite(fig, e);
  if (!site) return { parts: [], covered: false };
  const over = overOf(e);
  const parts = [];
  let covered = false;
  const sourceFor = (S) => {
    const sk = skinPoints(fig, S.fit ?? [], S.seg ?? null);
    const H = S.head ? headPoints(fig) : null;
    const P = H ? H.P : sk.P, n = H ? H.n : sk.n;
    const extra = [...(S.extraP ? [{ P: S.extraP, n: S.extraP.length / 3, add: 0 }] : []), ...(over ? cloth : [])];
    return { src: { P, n, extra }, set: sk };
  };
  if (site.on === 'band') {
    const { src, set } = sourceFor(site);
    if (!over && cloth.length && !site.head) covered = clothOver(cloth, site);
    const { A, tint } = bandGeometry(fig, e, L, site, level, src);
    const sk = site.head ? skinOf(fig, A.pos, null, 'head') : skinOf(fig, A.pos, set, site.fit?.[0] ?? 'chest');
    parts.push({ geometry: geometryOf(A, tint, sk), skinned: true });
  } else if (site.on === 'finger') {
    const { A, tint } = bandGeometry(fig, e, L, site, level, null);
    parts.push({ geometry: geometryOf(A, tint, null), skinned: false, digit: site.digit, digitAt: site.digitAt, hand: site.hand });
  } else if (site.on === 'pad') {
    // (his skin near it: every bone's (a pad goes anywhere), his head's too near his head)
    const set = skinPoints(fig, Object.keys(BI));
    const H = headPoints(fig);
    const src = H && site.p[1] > (rest('neck')?.[1] ?? 1.45) ? H : set;
    const A = padArrays(site, src, L, level === 'full');
    const tint = bloodTint(A.pos, e.w ?? site.p, { amount: L.blood, base: L.S.colour ?? R.colours[L.K.colour] });
    const sk = src === H ? skinOf(fig, A.pos, null, 'head') : skinOf(fig, A.pos, set, 'chest');
    parts.push({ geometry: geometryOf(A, tint, sk), skinned: true });
  } else if (site.on === 'sling') {
    parts.push(...slingParts(fig, e, L, site, level, over ? cloth : []));
  }
  return { parts, covered };
}

/* ---------- shared by everyone built alike ---------- */

const SHARED = new WeakMap(), HEAD_ID = new WeakMap();
let headIds = 0;
/**
 * An entry's parts at a level, shared by every figure on the same body's mesh and head (a crowd's class bodies: one build
 * for all of them; at most 256 a mesh, the oldest forgotten, not freed: a figure may still draw it). One wrapped over his
 * clothes is his own. Whether his clothes cover it, his own.
 */
function sharedParts(fig, e, level, cloth) {
  const g = bodyMesh(fig)?.geometry;
  if (!g || (overOf(e) && cloth.length)) return entryParts(fig, e, level, cloth);
  // (his head and, for a finger's, his hands and digits: built again when they change)
  const head = headNow(fig)?.key ?? null;
  if (head && !HEAD_ID.has(head)) HEAD_ID.set(head, ++headIds);
  const hands = R.kinds[e.kind]?.on === 'finger' ? [handsGeometry(fig), fig.dd?.R ?? null] : [];
  for (const o of hands) if (o && !HEAD_ID.has(o)) HEAD_ID.set(o, ++headIds);
  let M = SHARED.get(g);
  if (!M) SHARED.set(g, (M = new Map()));
  const key = `${level}|${head ? HEAD_ID.get(head) : 0}|${hands.map((o) => (o ? HEAD_ID.get(o) : 0)).join(',')}|${JSON.stringify(e)}`;
  let hit = M.get(key);
  if (!hit) {
    hit = entryParts(fig, e, level, []);
    for (const p of hit.parts) p.geometry.userData.shared = true;
    if (M.size >= 256) M.delete(M.keys().next().value);
    M.set(key, hit);
  }
  let covered = false;
  if (cloth.length && !overOf(e)) {
    const site = bandageSite(fig, e);
    covered = site?.on === 'band' && !site.head ? clothOver(cloth, site) : false;
  }
  return { parts: hit.parts, covered };
}

/* ---------- on the figure ---------- */

/** His entries now: his looks' bandages and the simulation's (fig.simBandages), or null. */
export function bandageList(fig) {
  const a = fig?.looks?.bandages, b = fig?.simBandages;
  if (!a?.length && !b?.length) return null;
  return normalizeBandages([...(a ?? []), ...(b ?? [])]);
}
/** None on him: every mesh taken off and freed (the materials are the library's, shared). */
export function dropBandages(fig) {
  const B = fig?.bandages;
  if (!B) return;
  for (const p of B.parts) for (const m of [p.full, p.band]) if (m) (m.parent?.remove(m), m.geometry.userData.shared || m.geometry.dispose());
  fig.bandages = null;
}
/** One mesh of a part at a level on him. */
function meshOn(fig, P, material) {
  if (P.skinned) {
    const body = bodyMesh(fig);
    if (!fig.skel || !body?.parent) return null;
    const m = new THREE.SkinnedMesh(P.geometry, material);
    m.name = 'bandage';
    m.frustumCulled = false;
    m.castShadow = false;
    m.receiveShadow = true;
    body.parent.add(m);
    m.bind(fig.skel, new THREE.Matrix4());
    return m;
  }
  const m = new THREE.Mesh(P.geometry, material);
  m.name = 'bandage';
  m.castShadow = false;
  m.receiveShadow = true;
  m.userData.digit = { bone: P.digit, at: P.digitAt, hand: P.hand };
  if (!fig.bones?.[P.hand]) return null;
  placeFinger(fig, m);
  return m;
}
/** His bandages made: each entry's parts at both levels, shown by his rung. */
function wear(fig, list, key) {
  dropBandages(fig);
  if (!list?.length) return null;
  const cloth = clothPoints(fig);
  const B = { key, parts: [], fingers: false };
  for (const e of list) {
    const L = bandageLook(e);
    const small = !!L.K.small;
    const full = sharedParts(fig, e, 'full', cloth), band = sharedParts(fig, e, 'band', cloth);
    const mf = bandMaterial(L, 'full'), mb = bandMaterial(L, 'band');
    full.parts.forEach((P, i) => {
      const m1 = meshOn(fig, P, mf), Q = band.parts[i], m2 = Q ? meshOn(fig, Q, mb) : null;
      if (!m1 && !m2) return;
      if (!P.skinned) B.fingers = true;
      B.parts.push({ entry: e, full: m1, band: m2, small, covered: full.covered });
    });
  }
  fig.bandages = B;
  B.rung = -1;
  return B;
}
/** The level a rung draws for a part (rules ladder; small ones their own). */
const levelAt = (rung, small) => (small ? R.ladder.small : R.ladder)[RUNG_NAMES[rung] ?? 'crowd'] ?? 'none';

/**
 * (OperatorFigure.applyLadder, each frame) his bandages now: made again when his list, his body's mesh, his head or his
 * clothes change; each part's level by his rung (fig.rung). Nothing done for one with none.
 */
export function bandagesStep(fig) {
  const a = fig?.looks?.bandages ?? null, b = fig?.simBandages ?? null;
  if (!a && !b && !fig?.bandages) return;
  // (WP-BANDAGE2: made again when his head changes (the ICT head's arrival, the far rung's and back), his hands' mesh or
  // his digits (his shaped hands made), not only his list, body or clothes)
  const body = bodyMesh(fig)?.geometry ?? null, head = headNow(fig)?.key ?? null, cloth = fig.cloth?.items ?? null;
  const hands = handsGeometry(fig), dig = fig.dd?.R ?? null;
  const K = fig.bandageKey;
  if (!K || K.a !== a || K.b !== b || K.body !== body || K.head !== head || K.cloth !== cloth || K.hands !== hands || K.dig !== dig) {
    fig.bandageKey = { a, b, body, head, cloth, hands, dig };
    wear(fig, bandageList(fig), fig.bandageKey);
  }
  const B = fig.bandages;
  if (!B) return;
  const rung = fig.rung ?? 1;
  if (B.rung === rung) return;
  B.rung = rung;
  for (const p of B.parts) {
    const lv = p.covered ? 'none' : levelAt(rung, p.small);
    if (p.full) p.full.visible = lv === 'full';
    if (p.band) p.band.visible = lv === 'band' || (lv === 'full' && !p.full);
  }
  if (B.fingers) followFingerBandages(fig);
}

const _t = new THREE.Matrix4(), _M = new THREE.Matrix4();
const MAPS = new WeakMap();
/** His body's map on a bone (sim/body.js, rig.js rigLayout: a vertex goes to J' + M (v − J)), a 3 × 3 row-major, or null (the average man's). */
function bodyMap(fig, bone) {
  const B = fig?.body;
  if (!B) return null;
  let Lo = MAPS.get(B);
  if (!Lo) MAPS.set(B, (Lo = rigLayout(B)));
  return Lo?.M?.[bone] ?? null;
}
/**
 * (WP-BANDAGE2) A finger's bandage put where his finger is drawn: on the finger's own joint bone while the close rung has
 * made them (operator/figureDetail.js fig.dd), else on his hand's bone, in the near rung's baked pose of his hand where he
 * is drawn so (figureDetail.js S.wholeMatrix: the same matrix that moved the skin), else where it was put in the bind
 * pose; through his body's map on his hand as his hands' skin is (his bones' inverses: rig.js setBody). Its matrix set
 * (not from position, turn and size: a map may shear); its position, turn and size as near as they go, for the tools.
 */
function placeFinger(fig, m) {
  const g = m.userData.digit, S = fig.dd;
  const D = S?.attached ? S.bones?.[g.bone] : null;
  const W = D ? null : S?.wholeMatrix?.(g.bone) ?? null;
  const host = D ?? fig.bones?.[g.hand];
  if (!host) return;
  const key = D ? 'digit' : W ? 'whole:' + (S.wholeMx?.key ?? '') : 'hand';
  const P = m.userData.placed;
  if (m.parent === host && P?.key === key && P.body === fig.body) return;
  if (m.parent !== host) host.add(m);
  m.userData.placed = { key, body: fig.body };
  const o = D ? g.at : REST[g.hand].toArray(), M = bodyMap(fig, g.hand);
  _t.makeTranslation(-o[0], -o[1], -o[2]);
  if (M) _t.premultiply(_M.set(M[0], M[1], M[2], 0, M[3], M[4], M[5], 0, M[6], M[7], M[8], 0, 0, 0, 0, 1));
  if (W) _t.multiply(W);
  m.matrixAutoUpdate = false;
  m.matrix.copy(_t);
  _t.decompose(m.position, m.quaternion, m.scale);
  m.matrixWorldNeedsUpdate = true;
}
/**
 * (OperatorFigure.update, after the digits' step) a finger's bandage on its finger's joint bone while the close rung has
 * made them, else on the hand's: in his hands' baked pose at the near rung, else where it was put in the bind pose (placeFinger).
 */
export function followFingerBandages(fig) {
  const B = fig.bandages;
  if (!B?.fingers) return;
  for (const p of B.parts) for (const m of [p.full, p.band]) if (m?.userData?.digit) placeFinger(fig, m);
}

/* ---------- placed by a click ---------- */

/**
 * An entry of a kind from a click on him (at: { p, n } bind pose: pickBind), o { width, turns, state, blood, layer }: its
 * side from the click (his left +x), a limb's place along its bone, the torso's height, a finger's segment (the nearest),
 * a pad's place and normal; the wound under it the click. → the entry (normalized) or null.
 */
export function placeBandage(kind, at, o = {}) {
  const K = R.kinds[kind];
  if (!K || !at?.p) return null;
  const p = at.p, side = p[0] >= 0 ? 'L' : 'R';
  const e = { kind, side, w: p, ...o };
  if (K.on === 'limb') {
    const a = rest(K.bones[0] + side), b = rest(K.bones[1] + side);
    if (a && b) {
      const ab = sub(b, a);
      e.at = clamp(dot(sub(p, a), ab) / dot(ab, ab), 0, 1);
    }
  } else if (K.on === 'torso') e.at = p[1];
  else if (K.on === 'pad') (e.p = p), (e.n = at.n ?? null);
  else if (K.on === 'finger') {
    const D = digitsOf();
    let best = null, bd = Infinity;
    for (const [id, d] of Object.entries(D ?? {})) {
      const m = /^(thumb|index|middle|ring|little)([LR])$/.exec(id);
      if (!m) continue;
      d.joints.forEach((j, k) => {
        if (k > 2) return;
        const a = j.at, b = d.joints[k + 1]?.at ?? d.tip, ab = sub(b, a);
        const t = clamp(dot(sub(p, a), ab) / (dot(ab, ab) || 1), 0, 1);
        const q = lerp(a, b, t), dd = Math.hypot(...sub(p, q));
        if (dd < bd) (bd = dd), (best = `${m[1]}${m[2]}${k + 1}`);
      });
    }
    if (best) e.at = best;
    else e.at = `index${side}2`;
    delete e.side;
  }
  return normalizeBandage(e);
}

const _inv = new THREE.Matrix4(), _p = new THREE.Vector3(), _n = new THREE.Vector3(), _m3 = new THREE.Matrix3();
/**
 * The first of his meshes (shown, not a bandage) a ray meets, as a bind-pose point and its normal: a skinned one through
 * its bones at that face (operator/traceFig.js bindOfHit); a rigid one through the bone it hangs on. → { p, n } or null.
 */
export function pickBind(fig, rc) {
  const meshes = [];
  fig?.group?.traverse((o) => {
    if (!o.isMesh || o.name === 'bandage' || o.isInstancedMesh) return;
    for (let q = o; q; q = q.parent) if (q.visible === false) return;
    meshes.push(o);
  });
  const hit = rc.intersectObjects(meshes, false)[0];
  if (!hit) return null;
  const m = hit.object;
  if (m.isSkinnedMesh && m.geometry.getAttribute('skinIndex') && m.skeleton) {
    const B = bindOfHit(m, hit, rc.ray.direction);
    // (its normal: back along the ray in the bind pose, towards the one who clicked; a pad lies square to it)
    return { p: B.p, n: nrm(sub(B.from, B.p)) };
  }
  let bone = null;
  for (let q = m.parent; q; q = q.parent) if (q.isBone) (bone = q), (q = null);
  const name = bone?.name;
  if (!bone || !REST[name]) return null;
  _inv.copy(bone.matrixWorld).invert();
  _p.copy(hit.point).applyMatrix4(_inv).add(REST[name]);
  const n = hit.face ? _n.copy(hit.face.normal).applyMatrix3(_m3.getNormalMatrix(m.matrixWorld)).transformDirection(_inv).toArray() : [0, 0, 1];
  return { p: _p.toArray(), n: nrm(n) };
}
export { DIGITS };
