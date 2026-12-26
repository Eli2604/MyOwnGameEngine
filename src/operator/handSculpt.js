/**
 * The hands sculpted on a figure (FEAT-378, WP-HANDSCULPT; his looks.hands: sim/handShape.js): laid over the baked bare
 * hands (sculpt.js handsBare, baked by WP-RIGFAST) after the bake, nothing re-sculpted:
 *
 *  - **The fingers' length and thickness**: the hands' mesh moved in its bind pose along each digit's chain (each bone
 *    longer by its length, the knuckle kept; the flesh round it wider by its thickness, fading in over the first bone's
 *    first third), blended between neighbouring digits by their distance (the webs stretch, not tear); the digit bones the
 *    same (shapedRig: a copy of his rig file's digits, joints moved and radii widened), so poses and grips close as before
 *    (a grip's curl is worked from the bones' lengths, rig/rigDetail.js gripCurl) and a fist is kept off the palm
 *    (clearPalm: a long finger's curl eased until its flesh is no deeper in the palm than the sculpt's own).
 *  - **The nails**: each nail's vertices marked (markNails: the uv's x .3 on its footprint, its slot 1..10 in the uv's y)
 *    for the shader (operator/handShader.js: a bare nail's bed and edge, a polish's colour and gloss); long nails a plate
 *    of their own past the fingertip (rounded, square or pointed; drooping a little), rigid on the last bone
 *    (figureDetail.js fineSkin reads userData.digitOwn).
 *  - **The fat**: his own (looks.hands.fat) inflates or thins the hand along its normals, faded out at the wrist; with
 *    the body's fat (none of his own) only the relief: what shows through the skin (render/skinRelief.js: the knuckles'
 *    bones, the tendons, the veins: uHd).
 *
 * One mesh a design (shapeKey), shared by every figure with those hands, at most hands.json cache.budget of them.
 *
 *   markNails(geo)                  the nails' marks in a bare hands' mesh (in place; once)
 *   handState(fig)                  his hands now (normalized, keys) and his material's uniforms (uHd, uNl) set when they change
 *   bareHands(fig)                  his hands the bare sculpt's (the gloves take none of it)
 *   shapedRig(R, h)                 the rig with his fingers (R when they are the sculpt's)
 *   clearPalm(R, id, curl, pose)    a pose's curl of a digit kept off the palm (a shaped rig's long fingers)
 *   handsMesh(fig, S, st, R)        his hands' mesh: the one shaped for his hands (figureDetail.js detailStep, each frame)
 *   shapedHands(geo, h, key)        the shaped mesh (cached), or null past the budget
 *   NAILS                           the nails' frames (figure space) by slot
 *   nailsOf(h, R)                   the nails' frames on his hands' shaped mesh (carried out along his longer fingers)
 *   HAND_COST                       meshes made and ms
 */
import * as THREE from 'three';
import { SC } from './sculpt.js';
import { HAND_FRAMES } from './skinShader.js';
import { prepared, digitPoints, poseCurl } from '../rig/rigDetail.js';
import { rigFile } from '../rig/rigFiles.js';
import { HAND_RULES, DIGIT_IDS, normalizeHands, fingerOf, shapeKey, handFat, nailUniform } from '../sim/handShape.js';
import { reliefOf } from '../render/skinRelief.js';

export const HAND_COST = { meshes: 0, ms: 0, refused: 0 };
const RR = SC.P.R;
const toFig = (q) => [0, 1, 2].map((k) => RR.o[k] + RR.x[k] * q[0] + RR.y[k] * q[1] + RR.z[k] * q[2]);
const dirFig = (v) => [0, 1, 2].map((k) => RR.x[k] * v[0] + RR.y[k] * v[1] + RR.z[k] * v[2]);
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const sm = (a, b, x) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const NR = HAND_RULES.nails;

/** The nails' frames in figure space by slot (0..9: DIGIT_IDS): o, along X, across Y, out of the finger's back Z; half length and width. */
export const NAILS = DIGIT_IDS.map((id, slot) => {
  const hi = id.endsWith('R') ? 0 : 1, role = id.slice(0, -1);
  const dg = SC.HANDS[hi].bare.digits.find((g) => g.role === role);
  const N = dg.nail;
  return { id, slot, o: toFig(N.F.o), X: dirFig(N.F.x), Y: dirFig(N.F.y), Z: dirFig(N.F.z), hx: N.hx, hy: N.hy };
});
/** The palms (0 right, 1 left): the palm's skin (a point on it, the palm's way out: the side the fingers curl to). */
const PALMS = SC.HANDS.map((H) => {
  const B = H.bare, pal = dirFig(B.pal);
  return { at: add(toFig(B.palmF.o), mul(pal, B.palm[2])), pal };
});

/** A point's place on a nail: { m (0..1 on it), near (by its last phalanx: its slot holds there) }. */
function onNail(N, x, y, z, nx, ny, nz) {
  const M = NR.mask;
  const q = [x - N.o[0], y - N.o[1], z - N.o[2]];
  const lx = Math.abs(dot(q, N.X)), ly = Math.abs(dot(q, N.Y)), lz = dot(q, N.Z);
  const near = lx < N.hx + 0.005 && ly < N.hy + 0.005 && lz > -0.014;
  if (!near || lz < -M.below) return { m: 0, near };
  // (its footprint a rounded box, as sculpt.js gHandBare cuts it: hx, hy, the corner's radius)
  const c = M.corner, qx = lx - N.hx + c, qy = ly - N.hy + c;
  const d = Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - c;
  const face = sm(M.facing[0], M.facing[1], nx * N.Z[0] + ny * N.Z[1] + nz * N.Z[2]);
  return { m: (1 - sm(-M.soft, M.soft * 0.4, d)) * face, near };
}
/** The nails marked in a bare hands' mesh (sculpt.js handsBare: userData.digitsRigid): the uv's x .3 × how much a vertex is on its nail, y its slot (1..10) by its last phalanx. In place, once. */
export function markNails(geo) {
  if (!geo?.userData?.digitsRigid || geo.userData.nailsMarked || !geo.attributes.aUV) return geo;
  const P = geo.attributes.position.array, Nm = geo.attributes.normal.array, U = geo.attributes.aUV.array, n = geo.attributes.position.count;
  for (let i = 0; i < n; i++) {
    const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2];
    for (const N of NAILS) {
      const o = onNail(N, x, y, z, Nm[i * 3], Nm[i * 3 + 1], Nm[i * 3 + 2]);
      if (!o.near) continue;
      U[i * 2] = 0.3 * o.m;
      U[i * 2 + 1] = N.slot + 1;
      break;
    }
  }
  geo.attributes.aUV.needsUpdate = true;
  geo.userData.nailsMarked = true;
  return geo;
}

/* ---------------------------------------------------------------- his hands' state and uniforms */
/** His hands now ({ h normalized, key (the mesh's), fingerKey (the bones'), fat }) and his material's uniforms set when they change. */
export function handState(fig) {
  const L = fig.looks, B = fig.body, raw = L?.hands ?? null;
  const st0 = fig.handSt;
  if (st0 && st0.raw === raw && st0.body === B && st0.age === L?.age) return st0;
  const h = normalizeHands(raw);
  const bodyFat = B?.layers?.fat?.total;
  const F = handFat(h, Number.isFinite(bodyFat) ? bodyFat : null);
  const U = fig.mat?.userData;
  if (U?.uHd) {
    const on = !!h || Number.isFinite(bodyFat);
    const r = reliefOf({ fat: F.fat, age: Number.isFinite(L?.age) ? L.age : 0 });
    U.uHd.value = on ? [r.veins, r.tendons, r.bones, 1] : [0, 0, 0, 0];
  }
  if (U?.uNl) nailUniform(h, U.uNl.value);
  return (fig.handSt = { raw, body: B, age: L?.age, h, key: shapeKey(h), fingerKey: fingerKey(h), fat: F });
}
const fingerKey = (h) => DIGIT_IDS.map((id) => fingerOf(h, id)).some((f) => f.len !== 1 || f.thick !== 1) ? DIGIT_IDS.map((id) => {
  const f = fingerOf(h, id);
  return `${f.len.toFixed(2)}x${f.thick.toFixed(2)}`;
}).join(',') : '';

/** Are his hands the bare sculpt's (sculpt.js handsBare: their digits capsule chains; the soldier's gloves take none of his hands' shape)? */
export function bareHands(fig) {
  const m = fig.lod?.find((r) => r[1] === 'person' && r[2] === 3)?.[0];
  return !!m?.geometry?.userData?.digitsRigid;
}

/* ---------------------------------------------------------------- the digit bones */
const RIGS = new WeakMap(); // base rig → Map(fingerKey → rig)
/** The points of a digit's chain (its joints and tip) with its bones each len × as long, the first joint kept. */
function lengthened(d, len) {
  const P = [...d.joints.map((j) => j.at), d.tip];
  const Q = [P[0].slice()];
  for (let k = 0; k < P.length - 1; k++) Q.push(add(Q[k], mul(sub(P[k + 1], P[k]), len)));
  return Q;
}
/** His rig file's rig with his fingers: each digit's joints moved along its chain and its radii widened (R itself when they are the sculpt's). */
export function shapedRig(R, h) {
  const key = fingerKey(h);
  if (!R || !key || !R.digits) return R;
  let M = RIGS.get(R);
  if (!M) RIGS.set(R, (M = new Map()));
  if (M.has(key)) return M.get(key);
  const D = {};
  for (const [id, d] of Object.entries(R.digits)) {
    const f = DIGIT_IDS.includes(id) ? fingerOf(h, id) : null;
    if (!f || (f.len === 1 && f.thick === 1) || !d.joints?.length) {
      D[id] = d;
      continue;
    }
    const Q = lengthened(d, f.len);
    D[id] = { ...d, joints: d.joints.map((j, k) => ({ ...j, at: Q[k], r: +(j.r * f.thick).toFixed(5) })), tip: Q[Q.length - 1] };
  }
  const out = { ...R, id: `${R.id ?? 'rig'}~hands:${key}`, digits: D };
  Object.defineProperty(out, 'handBase', { value: R, enumerable: false });
  M.set(key, out);
  return out;
}
/** How deep a digit's flesh lies in its palm in a curl (m: the least of its last joint's and its tip's height over the palm's skin, less their radii). */
function palmDepth(d, curl) {
  const pl = PALMS[d.side === 'L' ? 1 : 0];
  const P = digitPoints(d, curl);
  let m = Infinity;
  for (const k of [2, 3]) {
    const r = (d.joints[Math.min(k, d.joints.length - 1)].r ?? 0.01) * (k === 3 ? 0.75 : 0.9);
    m = Math.min(m, dot(sub(P[k], pl.at), pl.pal) - r);
  }
  return m;
}
/**
 * A pose's curl of a digit on a shaped rig (shapedRig: R.handBase) kept off his palm: a long finger curled as the sculpt's
 * would sink deeper into it, so its curl is eased (all its joints by one factor, at most to half) until its flesh is no
 * deeper than the sculpt's own finger's in that pose (or the palm's skin). A grip's curl, a thumb's, the sculpt's own rig: as given.
 */
export function clearPalm(R, id, curl, pose) {
  const base = R?.handBase;
  if (!base || !curl?.length) return curl;
  const name = String(pose).split(':')[0];
  if (name === 'grip' || name === 'mesh') return curl;
  const N = prepared(R), d = N.digits[id];
  if (!d || d.kind !== 'finger' || d.joints.length < 3) return curl;
  const d0 = prepared(base).digits[id];
  const c0 = poseCurl(base, name, id);
  const allow = Math.min(0, c0.length ? palmDepth(d0, c0) : 0) - 0.0005;
  const n = d.joints.length, at = (f) => curl.map((v, k) => (k < n ? v * f : v));
  if (palmDepth(d, curl) >= allow) return curl;
  let lo = 0.5, hi = 1;
  for (let it = 0; it < 18; it++) {
    const m = (lo + hi) / 2;
    if (palmDepth(d, at(m)) >= allow) lo = m;
    else hi = m;
  }
  return at(lo);
}

/* ---------------------------------------------------------------- the mesh */
const SHAPED = new WeakMap(); // the sculpt's mesh → Map(key → shaped mesh)
let shapedCount = 0;
/**
 * His hands' mesh for his hands (st: handState) on his hands' mesh m: the one shaped for them, or the sculpt's (S: his
 * figureDetail state: the mesh it took as its base, when it has swapped in its own).
 */
export function handsMesh(fig, S, st, R = null) {
  setHandsRig(R);
  const m = fig.lod?.find((r) => r[1] === 'person' && r[2] === 3)?.[0];
  if (!m?.geometry) return;
  const cur = m.geometry;
  const e = S?.meshes?.find((x) => x.m === m);
  const base = e && cur === e.cur && e.base ? e.base : cur;
  const ud = base.userData ?? {};
  if (!ud.digitsRigid || (ud.handKey ?? '') === st.key) return;
  const src = ud.shapedFrom ?? base;
  const want = st.key ? shapedHands(src, st.h, st.key) ?? src : src;
  if (want !== cur) m.geometry = want;
}
/** The shaped mesh of a bare hands' mesh for hands h (key: shapeKey(h)), cached; null past the budget. */
export function shapedHands(geo, h, key = shapeKey(h), R = null) {
  if (!key) return geo;
  setHandsRig(R);
  let M = SHAPED.get(geo);
  if (M?.has(key)) return M.get(key);
  if (shapedCount >= HAND_RULES.cache.budget) return HAND_COST.refused++, null;
  const t0 = performance.now();
  markNails(geo);
  const out = shapeGeometry(geo, h, key);
  if (!M) SHAPED.set(geo, (M = new Map()));
  M.set(key, out);
  shapedCount++;
  HAND_COST.meshes++;
  HAND_COST.ms += performance.now() - t0;
  return out;
}

/** The digits' chains (figure space) as the rig file lays them, with his: { id, slot, P, Q, r, len, thick, last }. */
let CHAINS = null;
function chainsOf(h, R) {
  CHAINS ??= Object.entries(R.digits).filter(([id]) => DIGIT_IDS.includes(id));
  return CHAINS.map(([id, d]) => {
    const f = fingerOf(h, id);
    const P = [...d.joints.map((j) => j.at), d.tip];
    const r = [...d.joints.map((j) => j.r), d.joints.at(-1).r * 0.85];
    return { id, slot: DIGIT_IDS.indexOf(id), P, Q: lengthened(d, f.len), r, len: f.len, thick: f.thick, last: d.joints.at(-1).name };
  });
}
/**
 * The nails' frames on the mesh shaped for hands h (FEAT-291, WP-PERSONFIX): each moved as shapeGeometry moves its finger's
 * flesh (its place on the last bone carried to his lengthened chain, its offset from the bone × his thickness), its half
 * length × his finger's length and its half width × its thickness. NAILS (the sculpt's) when his fingers are the sculpt's.
 * A person's longer finger (len 1.06) carried his nail 2 mm out along it, onto the last bone, as the bones (shapedRig): read
 * at the sculpt's frame it lay over the last joint (WP-PERSON2's 15 of 20 on the last bone).
 */
export function nailsOf(h, R = null) {
  setHandsRig(R);
  const RR = (rigOfHands ??= rigFile('human')?.rigs?.human ?? null);
  if (!RR || !fingerKey(h)) return NAILS;
  const C = chainsOf(h, RR);
  return NAILS.map((N) => {
    const c = C.find((x) => x.slot === N.slot);
    if (!c || (c.len === 1 && c.thick === 1)) return N;
    const k = c.P.length - 2, a = c.P[k], b = c.P[k + 1], ab = sub(b, a);
    const tc = Math.max(0, Math.min(1, dot(sub(N.o, a), ab) / (dot(ab, ab) || 1)));
    const pc = add(a, mul(ab, tc)), qc = add(c.Q[k], mul(sub(c.Q[k + 1], c.Q[k]), tc));
    return { ...N, o: add(qc, mul(sub(N.o, pc), c.thick)), hx: N.hx * c.len, hy: N.hy * c.thick };
  });
}
let rigOfHands = null;
/** The rig the hands' digits are laid on (figureDetail.js sets it: his rig file's human). */
export function setHandsRig(R) {
  if (R && R !== rigOfHands) (rigOfHands = R), (CHAINS = null);
}

const _c = [0, 0, 0];
function shapeGeometry(g, h, key) {
  const R = (rigOfHands ??= rigFile('human')?.rigs?.human ?? null);
  const A = g.attributes, n = A.position.count;
  const P0 = A.position.array, N0 = A.normal.array;
  const P = new Float32Array(P0);
  const C = R ? chainsOf(h, R) : [];
  const moved = C.filter((c) => c.len !== 1 || c.thick !== 1);
  const F = handFat(h);
  const inflate = F.geo ? (F.fat - HAND_RULES.fat.neutral) * HAND_RULES.fat.inflate : 0;
  const SIG = 0.0015;
  const best = C.map(() => ({ e: 0, k: 0, t: 0 }));
  for (let i = 0; i < n; i++) {
    const p = [P0[i * 3], P0[i * 3 + 1], P0[i * 3 + 2]];
    let dx = 0, dy = 0, dz = 0;
    if (moved.length) {
      // (each digit's nearest bone: its distance to the flesh's surface there (e), the bone, how far along it)
      let emin = Infinity;
      C.forEach((c, j) => {
        let be = Infinity, bk = 0, bt = 0;
        for (let k = 0; k < 3; k++) {
          const a = c.P[k], b = c.P[k + 1], ab = sub(b, a), L2 = dot(ab, ab) || 1;
          const t = dot(sub(p, a), ab) / L2, tc = Math.max(0, Math.min(1, t));
          _c[0] = a[0] + ab[0] * tc;
          _c[1] = a[1] + ab[1] * tc;
          _c[2] = a[2] + ab[2] * tc;
          const e = Math.hypot(p[0] - _c[0], p[1] - _c[1], p[2] - _c[2]) - (c.r[k] + (c.r[k + 1] - c.r[k]) * tc);
          if (e < be) (be = e), (bk = k), (bt = t);
        }
        best[j].e = be;
        best[j].k = bk;
        best[j].t = bt;
        if (be < emin) emin = be;
      });
      // (blended between the digits by their distance: the webs stretch with them, not torn at an edge)
      let ws = 0;
      C.forEach((c, j) => {
        const B = best[j];
        const w = Math.exp(-(B.e - emin) / SIG);
        if (w < 1e-4) return;
        ws += w;
        if (c.len === 1 && c.thick === 1) return;
        const k = B.k, t = B.t, tc = Math.max(0, Math.min(1, t));
        const a = c.P[k], b = c.P[k + 1], a1 = c.Q[k], b1 = c.Q[k + 1];
        const cx = a[0] + (b[0] - a[0]) * tc, cy = a[1] + (b[1] - a[1]) * tc, cz = a[2] + (b[2] - a[2]) * tc;
        const qx = a1[0] + (b1[0] - a1[0]) * tc, qy = a1[1] + (b1[1] - a1[1]) * tc, qz = a1[2] + (b1[2] - a1[2]) * tc;
        // (thicker round the bone; on the first bone fading in over its first third: the knuckle kept)
        const s = k === 0 ? 1 + (c.thick - 1) * sm(0, 0.35, t) : c.thick;
        dx += w * (qx + (p[0] - cx) * s - p[0]);
        dy += w * (qy + (p[1] - cy) * s - p[1]);
        dz += w * (qz + (p[2] - cz) * s - p[2]);
      });
      // (the palm and the back of the hand away from every finger: kept)
      const far = 1 - sm(0.006, 0.016, emin);
      const k = ws > 0 ? far / ws : 0;
      dx *= k;
      dy *= k;
      dz *= k;
    }
    if (inflate) {
      // (the fat along the skin's normal, faded out at the wrist)
      const H = HAND_FRAMES[Math.hypot(...sub(p, HAND_FRAMES[0].W)) < Math.hypot(...sub(p, HAND_FRAMES[1].W)) ? 0 : 1];
      const al = sub(H.Km, H.W), u = dot(sub(p, H.W), al) / (H.L * H.L);
      const f = inflate * sm(HAND_RULES.fat.wrist[0], HAND_RULES.fat.wrist[1], u);
      dx += N0[i * 3] * f;
      dy += N0[i * 3 + 1] * f;
      dz += N0[i * 3 + 2] * f;
    }
    P[i * 3] += dx;
    P[i * 3 + 1] += dy;
    P[i * 3 + 2] += dz;
  }
  const out = new THREE.BufferGeometry();
  const nails = h?.nails?.len > 0 ? nailPlates(g, P, h) : null;
  if (!nails) {
    for (const [k, a] of Object.entries(A)) out.setAttribute(k, a);
    out.setAttribute('position', new THREE.BufferAttribute(P, 3));
    out.setIndex(g.index);
  } else {
    const m = nails.count;
    for (const [k, a] of Object.entries(A)) {
      const s = a.itemSize, arr = new a.array.constructor((n + m) * s);
      arr.set(k === 'position' ? P : a.array);
      for (let v = 0; v < m; v++) {
        const src = nails.src[v];
        for (let q = 0; q < s; q++) arr[(n + v) * s + q] = a.array[src * s + q];
      }
      if (nails.attr[k]) arr.set(nails.attr[k], n * s);
      out.setAttribute(k, new THREE.BufferAttribute(arr, s, a.normalized));
    }
    const I0 = g.index.array, I = new Uint32Array(I0.length + nails.index.length);
    I.set(I0);
    for (let t = 0; t < nails.index.length; t++) I[I0.length + t] = nails.index[t] + n;
    out.setIndex(new THREE.BufferAttribute(I, 1));
  }
  for (const gr of g.groups) out.addGroup(gr.start, gr.count, gr.materialIndex);
  out.computeBoundingSphere();
  const own = new Map();
  if (nails) nails.own.forEach((name, v) => own.set(n + v, name));
  out.userData = { ...g.userData, handKey: key, shapedFrom: g, ...(own.size ? { digitOwn: own } : {}) };
  out.name = `${g.name || 'hands'}~${key}`;
  return out;
}

/** The half width of a nail's free edge at s (0 the nail's end .. 1 its tip) for its shape. */
function nailWidth(shape, s) {
  if (shape === 'square') return s < 0.8 ? 1 : Math.sqrt(Math.max(0, 1 - ((s - 0.8) / 0.2) ** 2)) * 0.7 + 0.3 * (1 - (s - 0.8) / 0.2);
  if (shape === 'pointed') return Math.pow(Math.max(0, 1 - s), 0.85);
  return Math.sqrt(Math.max(0, 1 - s * s));
}
/**
 * The nails' free edges (hands.len > 0): a plate on each, from under the nail's end out past the fingertip (its shape's
 * outline, curved across as the nail is, drooping), laid on the shaped mesh's nail (P). → { count, src (the vertex each
 * copies its other attributes from), attr { position, normal, aUV, aAO }, index, own (each vertex's last joint) }.
 */
function nailPlates(g, P, h) {
  const len = h.nails.len, shape = h.nails.shape ?? NR.shape, PL = NR.plate;
  const U = g.attributes.aUV.array, n = g.attributes.position.count;
  const C = rigOfHands ? chainsOf(h, rigOfHands) : [];
  const pos = [], nrm = [], uv = [], ao = [], src = [], own = [], idx = [];
  for (const N of NAILS) {
    // (its vertices: where it is marked)
    const vs = [];
    for (let i = 0; i < n; i++) if (U[i * 2 + 1] === N.slot + 1 && U[i * 2] > 0.2) vs.push(i);
    if (vs.length < 6) continue;
    let o = [0, 0, 0];
    for (const i of vs) o = add(o, [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]]);
    o = mul(o, 1 / vs.length);
    const L = vs.map((i) => {
      const q = sub([P[i * 3], P[i * 3 + 1], P[i * 3 + 2]], o);
      return [dot(q, N.X), dot(q, N.Y), dot(q, N.Z)];
    });
    const a1 = Math.max(...L.map((q) => q[0]));
    const hw = Math.max(...L.map((q) => Math.abs(q[1]))) * 0.95;
    const tipSet = L.filter((q) => q[0] > a1 - 0.0018);
    const mid = tipSet.filter((q) => Math.abs(q[1]) < hw * 0.35), side = tipSet.filter((q) => Math.abs(q[1]) > hw * 0.65);
    const z0 = Math.max(...(mid.length ? mid : tipSet).map((q) => q[2]));
    const ze = side.length ? side.reduce((a, q) => a + q[2], 0) / side.length : z0 - PL.curve;
    const cv = Math.max(0, Math.min(PL.curve * 2, z0 - ze)) / Math.max(1e-6, hw * hw * 0.72);
    const s0 = vs.reduce((b, i, k) => (Math.abs(L[k][1]) + Math.abs(L[k][0] - a1 * 0.5) < Math.abs(L[b.k][1]) + Math.abs(L[b.k][0] - a1 * 0.5) ? { i, k } : b), { i: vs[0], k: 0 }).i;
    const last = C.find((c) => c.slot === N.slot)?.last ?? null;
    const Nr = PL.rows, Nc = PL.cols, x0 = a1 - PL.rootIn, x1 = a1 + len;
    const base = pos.length / 3;
    const at = (x, y, z) => add(add(add(o, mul(N.X, x)), mul(N.Y, y)), mul(N.Z, z));
    // (top then bottom: (Nr + 1) × (Nc + 1) each)
    for (const top of [1, 0])
      for (let r = 0; r <= Nr; r++) {
        const x = x0 + ((x1 - x0) * r) / Nr, b = Math.max(0, x - a1), s = len > 0 ? b / len : 0;
        const w = hw * (x <= a1 ? 1 : Math.max(0.02, nailWidth(shape, s)));
        for (let c = 0; c <= Nc; c++) {
          const y = w * ((2 * c) / Nc - 1);
          const zt = z0 + PL.lift - cv * y * y - PL.droop * (b / 0.01) * (b / 0.01);
          const z = top ? zt : zt - PL.thick;
          pos.push(...at(x, y, z));
          // (its normal: out of the nail, tilted by the curve across it and the droop; the underside's the other way)
          const ny = 2 * cv * y, nx = (2 * PL.droop * b) / 1e-4;
          const nn = add(add(N.Z, mul(N.Y, ny)), mul(N.X, nx)), l = Math.hypot(...nn) || 1;
          nrm.push(...mul(nn, (top ? 1 : -1) / l));
          uv.push(x > a1 + 0.0006 ? 0.45 : 0.3, N.slot + 1);
          ao.push(top ? 1 : 0.6);
          src.push(s0);
          own.push(last);
        }
      }
    const V = (top, r, c) => base + (top ? 0 : (Nr + 1) * (Nc + 1)) + r * (Nc + 1) + c;
    const quad = (a, b, c, d, out) => {
      // (wound to face out: against the quad's intended way)
      const pa = pos.slice(a * 3, a * 3 + 3), pb = pos.slice(b * 3, b * 3 + 3), pc = pos.slice(c * 3, c * 3 + 3);
      const f = [(pb[1] - pa[1]) * (pc[2] - pa[2]) - (pb[2] - pa[2]) * (pc[1] - pa[1]), (pb[2] - pa[2]) * (pc[0] - pa[0]) - (pb[0] - pa[0]) * (pc[2] - pa[2]), (pb[0] - pa[0]) * (pc[1] - pa[1]) - (pb[1] - pa[1]) * (pc[0] - pa[0])];
      if (dot(f, out) >= 0) idx.push(a, b, c, a, c, d);
      else idx.push(a, c, b, a, d, c);
    };
    for (let r = 0; r < Nr; r++)
      for (let c = 0; c < Nc; c++) {
        quad(V(1, r, c), V(1, r + 1, c), V(1, r + 1, c + 1), V(1, r, c + 1), N.Z);
        quad(V(0, r, c), V(0, r + 1, c), V(0, r + 1, c + 1), V(0, r, c + 1), mul(N.Z, -1));
      }
    // (its sides and its tip: the top's edge to the bottom's)
    for (let r = 0; r < Nr; r++) {
      quad(V(1, r, 0), V(1, r + 1, 0), V(0, r + 1, 0), V(0, r, 0), mul(N.Y, -1));
      quad(V(1, r, Nc), V(1, r + 1, Nc), V(0, r + 1, Nc), V(0, r, Nc), N.Y);
    }
    for (let c = 0; c < Nc; c++) quad(V(1, Nr, c), V(1, Nr, c + 1), V(0, Nr, c + 1), V(0, Nr, c), N.X);
  }
  if (!pos.length) return null;
  return { count: pos.length / 3, src, own, index: idx, attr: { position: pos, normal: nrm, aUV: uv, aAO: ao } };
}
