/**
 * The hands sculpted on a figure (FEAT-378, WP-HANDSCULPT; his body.hands and looks.hands merged: sim/handShape.js, WP-HANDSPLIT): laid over the baked bare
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
 *  - **The fat**: his body's (WP-HANDLOD, the user's answers 705, 706: no fat of the hand's own) read as a hand's inflates
 *    or thins the hand along its normals, faded out at the wrist (in steps: sim/handShape.js withBodyFat), and with his
 *    body's age and skin's stiffness (body.headSkin, sim/headCloth.js skinStiffOf: the skin's, the whole human's) sets the
 *    relief: what shows through the skin (render/skinRelief.js reliefOf: the knuckles' bones, the tendons, the veins: uHd).
 *
 *  - **Gloves over them** (WP-HANDS3): the soldier's gloved hands (and a gloves shell, drawn as them) shaped for his hands
 *    as the bare ones are: along each digit by its length, round its bones by its thickness (over the knuckle), out by the
 *    hand's fat; the fingertips carried out over the flesh and long nails (handShapeBuild.js; hands.json glove). His
 *    digit bones shaped with them.
 *
 * One mesh a design (shapeKey) and hands' mesh, shared by every figure with those hands, at most hands.json cache.budget of
 * them (the least recently worn one idle for cache.idleMs let go for a new one; none: the sculpt's hands and bones). Made in
 * a worker where there are workers (handShape.worker.js; the sculpt's meanwhile), on this thread where not: the same arrays
 * (handShapeBuild.js shapeHandArrays).
 *
 *   markNails(geo)                  the nails' marks in a bare hands' mesh (in place; once)
 *   handState(fig, rung)            his hands now (normalized, keys; by his rung: hands.json lod) and his material's uniforms (uHd, uNl) set when they change
 *   bareHands(fig)                  his hands the bare sculpt's (not gloves)
 *   glovedHands(geo)                is a hands' mesh gloves (the glove's id 4)?
 *   shapedRig(R, h)                 the rig with his fingers (R when they are the sculpt's)
 *   clearPalm(R, id, curl, pose)    a pose's curl of a digit kept off the palm (a shaped rig's long fingers)
 *   handsMesh(fig, S, st, R, o)     his hands' mesh: the one shaped for his hands (figureDetail.js detailStep, each frame) → { m, want, h }
 *   shapedHands(geo, h, key, R, o)  the shaped mesh (cached), null past the budget, undefined being made (o.later: in the worker)
 *   handCacheInfo(), handsPending() the cache now; HAND_WORKER { on, make }, HAND_CLOCK { now } (the tests set them)
 *   NAILS                           the nails' frames (figure space) by slot
 *   nailsOf(h, R)                   the nails' frames on his hands' shaped mesh (carried out along his longer fingers)
 *   HAND_COST                       meshes made, ms (on this thread), inWorker, workerMs, refused, evicted
 */
import * as THREE from 'three';
import { SC } from './sculpt.js';
import { HAND_FRAMES } from './skinShader.js';
import { prepared, digitPoints, poseCurl } from '../rig/rigDetail.js';
import { rigFile } from '../rig/rigFiles.js';
import { HAND_RULES, DIGIT_IDS, fingerOf, shapeKey, handFat, withBodyFat, nailUniform, mergeHands, handLod } from '../sim/handShape.js';
import { skinStiffOf } from '../sim/headCloth.js';
import { reliefOf } from '../render/skinRelief.js';
import { skinAgeOf } from '../sim/ageLook.js';
import { personOfLooks } from '../sim/personLooks.js';
import { workers } from '../ui/workers.js';
import { shapeHandArrays } from './handShapeBuild.js';

export const HAND_COST = { meshes: 0, ms: 0, refused: 0, inWorker: 0, workerMs: 0, evicted: 0 };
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
/**
 * His hands now ({ h normalized: the design his mesh and bones are shaped by, null the sculpt's; all (his hands whole, at any
 * rung), key (the mesh's), fingerKey (the bones'), fat, lod }) and his material's uniforms set when they change. WP-HANDSPLIT:
 * the anatomy his looks' own where they have any (an old save's, human.html's lab), else his body's (body.hands), else the
 * person his looks take (sim/personLooks.js: build.hands; a body of his own without hands, or none); the nails and polish
 * his looks' (sim/handShape.js mergeHands). By his rung (hands.json lod, handLod): close up his own design and the
 * relief through the skin (the knuckles' bones, tendons, veins); far, the shared sculpt's hands and no relief (the polish kept).
 * WP-HANDLOD: the fat his body's (the design's mesh by it, withBodyFat; the relief by it), the relief's age his body's skin's
 * (body.layers.skin.age, else his looks' age, through ageLook.json's skin curve: FEAT-455) and its stiffness his skin's (skinStiffOf): no hand sliders of their own.
 */
export function handState(fig, rung = null) {
  const L = fig.looks, B = fig.body, raw = L?.hands ?? null, bh = B?.hands ?? null;
  const lod = handLod(rung);
  const st0 = fig.handSt;
  if (st0 && st0.L === L && st0.raw === raw && st0.bh === bh && st0.body === B && st0.age === L?.age && st0.lod.design === lod.design && st0.lod.relief === lod.relief && st0.lod.skin === lod.skin) return st0;
  const all = mergeHands(bh ?? personOfLooks(L)?.build?.hands ?? null, raw);
  const bodyFat = Number.isFinite(B?.layers?.fat?.total) ? B.layers.fat.total : null;
  const h = lod.design ? withBodyFat(all, bodyFat) : null;
  const F = handFat(null, bodyFat);
  const U = fig.mat?.userData;
  if (U?.uHd) {
    const on = lod.relief && (!!all || bodyFat != null);
    // (FEAT-455: the skin's ageing every part reads, sim/ageLook.js skinAgeOf: his body's skin age, else his looks', by ageLook.json's curve)
    const age = skinAgeOf(L, B);
    const r = reliefOf({ fat: F.fat, age, stiffness: skinStiffOf(B) });
    // (w: 1 the relief, 2 and the skin's fine relief too: the knuckles' wrinkles, the palm's lines, WP-HANDSKIN, hands.json lod.skin)
    U.uHd.value = on ? [r.veins, r.tendons, r.bones, lod.skin ? 2 : 1] : [0, 0, 0, 0];
  }
  if (U?.uNl) nailUniform(all, U.uNl.value);
  return (fig.handSt = { L, raw, bh, body: B, age: L?.age, lod, all, h, key: shapeKey(h), fingerKey: fingerKey(h), fat: F });
}
const fingerKey = (h) => DIGIT_IDS.map((id) => fingerOf(h, id)).some((f) => f.len !== 1 || f.thick !== 1) ? DIGIT_IDS.map((id) => {
  const f = fingerOf(h, id);
  return `${f.len.toFixed(2)}x${f.thick.toFixed(2)}`;
}).join(',') : '';

/** Are his hands the bare sculpt's (sculpt.js handsBare: their digits capsule chains; not the soldier's gloves, shaped as well: WP-HANDS3)? */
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
/** The hands' worker (operator/handShape.worker.js), where there are workers; off: made on this thread (node; the tests set it). */
export const HAND_WORKER = { on: typeof Worker !== 'undefined', make: () => new Worker(new URL('./handShape.worker.js', import.meta.url), { type: 'module' }) };
// (one of the page's workers, ui/workers.js; one at most; not the scene's: what it makes is kept by design)
workers.kind('hands', { make: () => HAND_WORKER.make(), on: () => HAND_WORKER.on, max: 1, perWorker: 1, scene: false });
/** The cache's clock (ms; the tests set it to let a design's mesh go idle). */
export const HAND_CLOCK = { now: () => performance.now() };
const SHAPED = new WeakMap(); // the sculpt's mesh → Map(key → entry { src, key, mesh, t (last worn) })
const ENTRY = new WeakMap(); // a shaped mesh → its entry
const LIVE = new Set(); // the entries kept (hands.json cache.budget, with those being made)
const PENDING = new WeakMap(); // the sculpt's mesh → Set(key) being made in the worker
let pendingN = 0;
/** How many designs' meshes are being made in the worker now. */
export const handsPending = () => pendingN;
/** The cache now: { kept, pending, budget, keys (least recently worn first) }. */
export const handCacheInfo = () => ({ kept: LIVE.size, pending: pendingN, budget: HAND_RULES.cache.budget, keys: [...LIVE].sort((a, b) => a.t - b.t).map((e) => e.key) });

const GLOVED = new WeakMap();
/** Is a hands' mesh gloves (the soldier's gloved hands: the glove's id 4; a gloves shell is drawn as them)? */
export function glovedHands(geo) {
  if (!geo?.attributes?.aId || geo.userData?.digitsRigid) return false;
  const src = geo.userData?.shapedFrom ?? geo;
  if (GLOVED.has(src)) return GLOVED.get(src);
  const a = src.attributes.aId.array;
  let g = false;
  for (let i = 0; i < a.length && !g; i++) g = a[i] === 4;
  GLOVED.set(src, g);
  return g;
}

/**
 * His hands' mesh for his hands (st: handState) on his hands' mesh: the one shaped for them (bare, or gloves over them:
 * WP-HANDS3), or the sculpt's (S: his figureDetail state: the mesh it took as its base, when it has swapped in its own).
 * → { m, want (the mesh to put on, null: as it is), h (the design of the mesh he wears after: his bones are shaped by it;
 * null the sculpt's: being made in the worker, past the budget) } or null (no hands' mesh). apply false: want not put on
 * (figureDetail.js detailStep puts it on after his digit bones are set up for h).
 */
export function handsMesh(fig, S, st, R = null, { apply = true } = {}) {
  setHandsRig(R);
  const m = fig.lod?.find((r) => r[1] === 'person' && r[2] === 3)?.[0];
  if (!m?.geometry) return null;
  const cur = m.geometry;
  const e = S?.meshes?.find((x) => x.m === m);
  const base = e && cur === e.cur && e.base ? e.base : cur;
  const ud = base.userData ?? {};
  if (!ud.digitsRigid && !glovedHands(base)) return { m, want: null, h: null };
  const en = ENTRY.get(base);
  if ((ud.handKey ?? '') === st.key && !en?.gone) {
    if (en) en.t = HAND_CLOCK.now();
    return { m, want: null, h: ud.handH ?? null };
  }
  const src = ud.shapedFrom ?? base;
  // (undefined: being made in the worker; null: past the budget: the sculpt's meanwhile, his bones the sculpt's with it)
  const want = (st.key ? shapedHands(src, st.h, st.key, null, { later: true }) : src) ?? src;
  const out = { m, want: want === base ? null : want, h: want === src ? null : st.h };
  if (apply && out.want && out.want !== cur) m.geometry = out.want;
  return out;
}

/** Room for one more design's mesh: under the budget, or the least recently worn one idle for idleMs let go. */
function room() {
  const C = HAND_RULES.cache;
  if (LIVE.size + pendingN < C.budget) return true;
  const now = HAND_CLOCK.now();
  let old = null;
  for (const e of LIVE) if (now - e.t >= C.idleMs && (!old || e.t < old.t)) old = e;
  if (!old) return false;
  letGo(old);
  return true;
}
/** A design's mesh let go: out of the cache, its own buffers freed (those it shares with the sculpt's kept: theirs). */
function letGo(e) {
  LIVE.delete(e);
  SHAPED.get(e.src)?.delete(e.key);
  e.gone = true;
  const g = e.mesh;
  for (const k of g.userData.handShared ?? []) g.deleteAttribute(k);
  if (g.userData.handSharedIndex) g.setIndex(null);
  g.dispose();
  HAND_COST.evicted++;
}
function keep(src, key, mesh) {
  let M = SHAPED.get(src);
  if (!M) SHAPED.set(src, (M = new Map()));
  const e = { src, key, mesh, t: HAND_CLOCK.now(), gone: false };
  M.set(key, e);
  ENTRY.set(mesh, e);
  LIVE.add(e);
  return mesh;
}
/** A design's job (handShapeBuild.js shapeHandArrays): the mesh's arrays, the rig's chains, the frames, the rules. */
/**
 * A mesh's normals as floats (FEAT-495, WP-SCRIPTRUN2): a figure's flesh bake (operator/sculptLayers.js makeBaked) keeps them as
 * bytes (normalized, -127..127); read as floats the shaping moved its hands' every vertex by up to 127 × its offset along them: a
 * woman with a fatness of her own (setFatness) drew her hands crumpled by 4-5 cm once the bake was in.
 */
function floatNormals(a) {
  if (a.array instanceof Float32Array && !a.normalized) return a.array;
  const out = new Float32Array(a.count * 3);
  for (let i = 0; i < a.count; i++) (out[i * 3] = a.getX(i)), (out[i * 3 + 1] = a.getY(i)), (out[i * 3 + 2] = a.getZ(i));
  return out;
}
function handJob(geo, h) {
  const R = (rigOfHands ??= rigFile('human')?.rigs?.human ?? null);
  const glove = !geo.userData?.digitsRigid;
  if (!glove) markNails(geo);
  const A = geo.attributes;
  return {
    P0: A.position.array,
    N0: floatNormals(A.normal),
    U: !glove && A.aUV ? A.aUV.array : null,
    n: A.position.count,
    chains: R ? chainsOf(h, R) : [],
    nails: NAILS,
    frames: HAND_FRAMES.map((H) => ({ W: H.W, Km: H.Km, L: H.L })),
    rules: HAND_RULES,
    h,
    fat: handFat(h),
    glove,
  };
}
/**
 * The shaped mesh of a hands' mesh (the bare sculpt's, or the soldier's gloves) for hands h (key: shapeKey(h)), cached.
 * null past the budget (the sculpt's then); later (and a worker): made in the worker, undefined until it is (asked again,
 * from the cache then).
 */
export function shapedHands(geo, h, key = shapeKey(h), R = null, { later = false } = {}) {
  if (!key) return geo;
  setHandsRig(R);
  const e = SHAPED.get(geo)?.get(key);
  if (e) return (e.t = HAND_CLOCK.now()), e.mesh;
  if (PENDING.get(geo)?.has(key)) return undefined;
  if (!room()) return HAND_COST.refused++, null;
  const job = handJob(geo, h);
  if (later && HAND_WORKER.on) {
    let W = PENDING.get(geo);
    if (!W) PENDING.set(geo, (W = new Set()));
    const done = () => W.delete(key) && pendingN--;
    W.add(key);
    pendingN++;
    let id = 0;
    try {
      id = workers.send('hands', job, [], {
        done: (msg) => {
          done();
          HAND_COST.meshes++;
          HAND_COST.inWorker++;
          HAND_COST.workerMs += msg.ms ?? 0;
          keep(geo, key, assemble(geo, msg.r, key, h, job.glove));
        },
        // (failed or cancelled: asked again when he is next drawn; the kind given up: made on this thread then)
        fail: done,
      });
    } catch {
      id = 0; // (the job could not be copied: made here)
    }
    if (id) return undefined;
    done();
  }
  const t0 = performance.now();
  const out = keep(geo, key, assemble(geo, shapeHandArrays(job), key, h, job.glove));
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

/** A design's mesh from its arrays (handShapeBuild.js: the moved positions, a bare hand's long nails' plates) over the sculpt's g. */
function assemble(g, r, key, h, glove) {
  const A = g.attributes, n = A.position.count, P = r.P, nails = r.plates;
  const out = new THREE.BufferGeometry();
  const shared = [];
  if (!nails) {
    for (const [k, a] of Object.entries(A)) if (k !== 'position') out.setAttribute(k, a), shared.push(k);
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
  out.userData = { ...g.userData, handKey: key, handH: h, shapedFrom: g, handShared: shared, handSharedIndex: !nails, ...(glove ? { handGlove: true } : {}), ...(own.size ? { digitOwn: own } : {}) };
  out.name = `${g.name || 'hands'}~${key}`;
  return out;
}
