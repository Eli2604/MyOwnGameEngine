/**
 * A figure's muscle, fat, skin and brush sculpt (sim/bodyLayers.js, sim/bodySculpt.js: the
 * sculpting tool's phase 2), drawn on the shared operator sculpt (operator/rig.js OperatorFigure).
 *
 * **No program of his own, no per-man work a frame.** The layers and the sculpt are baked once per
 * design (his body's layers and sculpt: `fleshKey`) into his own copy of the body's meshes: new
 * positions (the bind pose moved along the normals by his muscle and fat, and by the sculpt's
 * offsets) and normals; every other attribute, the index, the material and the skeleton are the
 * shared ones, so it skins, animates and takes phase 1's proportions as the plain body does.
 *  - Near the camera (the full meshes, OperatorFigure.setDetail) the full bake; further off the
 *    coarse one (the 'low' meshes: a fifteenth of the vertices). Bakes are shared by every figure
 *    of a design (a squad of one agent: one bake) and kept within a budget (`FLESH_BUDGET`): past
 *    it a figure takes the average body's meshes, the far ones first.
 *  - The plate carrier over the shirt takes the same muscle and fat, and the sculpt read a little
 *    under it (on the body beneath).
 *  - What shows on the skin (veins, tendons, age, scars) and the weather's masks (wet, mud, snow,
 *    sweat per region of the body: `skinMasks`, for phase 5) are uniforms of his material
 *    (operator/skinShader.js), read by the one shared program. His scars' slots (`bodyScarsOn`, FEAT-462 WP-BODYSCARS):
 *    his body layer's own scars, then his looks' body scars (sim/bodyScars.js), then (operator/rig.js showBruises) his
 *    wounds and bruises.
 *
 * The Rig's sculpt mode (rig/sculptPanel.js) edits on a live copy (`startSculpt`): the brushes'
 * vertices moved in place, uploaded by range. `skinPositions` and `pickFigure`: his posed meshes on
 * the CPU (the brush under the mouse, in any clip and on any body), and back to the bind pose.
 */
import * as THREE from 'three';
import { REST } from './rig.js';
import { armFrames, surfaceValues, skinDetail, layersKey, MAX_SCARS } from '../sim/bodyLayers.js';
import { surfaceBasis, meshNormals, bakeSurface, decodeField, sculptKey, SculptDoc, SculptSession, makePart, anchorsOf, smoothDirs } from '../sim/bodySculpt.js';
import { workers } from '../ui/workers.js';
import { reliefAmounts, RELIEF_GROUPS } from '../render/skinRelief.js';
import { bodyHairOfBody, setBodyHair } from '../sim/bodyHair.js';
import { skinAgeOf } from '../sim/ageLook.js';
import { bodyScarSlots, bodyScarsKey, zoneRho, BODY_SCARS } from '../sim/bodyScars.js';
import { onSkin } from './hitMarksFig.js';

/** How many designs' bakes are kept at once (near: the full meshes; coarse: the 'low' ones). */
export const FLESH_BUDGET = { near: 12, coarse: 64 };
/** Where the sculpt is read under a garment's surface (m), when its mesh does not say (userData.skinDepth: sculpt.js). */
const INWARD = { carrier: 0.016 };

let FR = null;
/** The arms' frames in the bind pose (sim/bodyLayers.js armFrames from rig.js REST). */
export function bindFrames() {
  if (FR) return FR;
  const v = (n) => REST[n].toArray();
  return (FR = armFrames({ R: { S: v('upperArmR'), E: v('foreArmR'), W: v('handR') }, L: { S: v('upperArmL'), E: v('foreArmL'), W: v('handL') } }));
}

/** A design's key ('' the average body: nothing to bake). */
export function fleshKey(B) {
  if (!B || (!B.layers && !B.sculpt)) return '';
  const k = layersKey(B.layers) + '#' + sculptKey(B.sculpt);
  return k === '#' ? '' : k;
}

/* ---------- each base mesh's shares of the layers (once, shared by every body) ---------- */
const BASIS = new WeakMap();
/**
 * A base mesh made ready to bake: { base, nrm, index, W, meshN, aG, at }. A garment's vertices read his
 * sculpt and his muscle and fat on the bare body's skin under them (at: rig.js skinDepth), so his
 * clothes sit over the body he was sculpted as.
 */
export function basisOf(geo, kind = 'person') {
  let M = BASIS.get(geo);
  if (M) return M;
  const base = geo.attributes.position.array, nrm = geo.attributes.normal.array;
  const index = geo.index.array;
  const aG = geo.attributes.aG?.array ?? null;
  const at = anchorsOf(base, nrm, geo.userData?.skinDepth ?? null, geo.userData?.skinDepth ? 0 : (INWARD[kind] ?? 0));
  M = { base, nrm, index, aG, at, dn: smoothDirs(nrm, index), W: surfaceBasis(at, nrm, aG, bindFrames(), index), meshN: meshNormals(base, index) };
  BASIS.set(geo, M);
  return M;
}

/**
 * The basis worked out in a worker (operator/fleshBasis.worker.js; PLAN3 GK, ENG-81): the first figure with a
 * build of his own on a base mesh took 0.7–1.9 s of one frame for it. Meanwhile he wears the average body's
 * mesh; when it is in, every figure waiting on it takes his bake. On this thread where there are no workers.
 */
export const BASIS_WORKER = { on: typeof Worker !== 'undefined', make: () => new Worker(new URL('./fleshBasis.worker.js', import.meta.url), { type: 'module' }) };
workers.kind('fleshBasis', { make: () => BASIS_WORKER.make(), on: () => BASIS_WORKER.on, max: 1, perWorker: 1, scene: false });
const BASIS_WAIT = new Map(); // base geometry → the figures waiting on its basis
/** Whether bases are being worked out in the worker now (how many). */
export const basisPending = () => BASIS_WAIT.size;
/** (the figures waiting on a base mesh's basis: their meshes taken again) */
function basisIn(geo) {
  const W = BASIS_WAIT.get(geo);
  BASIS_WAIT.delete(geo);
  for (const fig of W ?? []) if (fig.flesh && fig.lod && !fig.fleshLive) fleshDetail(fig, fig.detail);
}
/** A base mesh's basis asked of the worker for this figure: true (he waits for it), false (no worker: make it here). */
function basisLater(geo, kind, fig) {
  const W = BASIS_WAIT.get(geo);
  if (W) return W.add(fig), true;
  const A = geo.attributes;
  const depth = geo.userData?.skinDepth ?? null;
  // (copies: a mesh's arrays may be views of a whole model's buffer)
  const base = A.position.array, nrm = A.normal.array, index = geo.index.array, aG = A.aG?.array ?? null;
  const msg = { base: base.slice(), nrm: nrm.slice(), index: index.slice(), aG: aG ? aG.slice() : null, depth: depth ? Float32Array.from(depth) : null, inward: depth ? 0 : (INWARD[kind] ?? 0), F: bindFrames() };
  const id = workers.send('fleshBasis', msg, [msg.base.buffer, msg.nrm.buffer, msg.index.buffer, ...(msg.aG ? [msg.aG.buffer] : []), ...(msg.depth ? [msg.depth.buffer] : [])], {
    done: (r) => {
      if (!BASIS.has(geo)) BASIS.set(geo, { base, nrm, index, aG, at: r.at ?? base, dn: r.dn, W: r.W, meshN: r.meshN });
      basisIn(geo);
    },
    fail: () => setTimeout(() => (basisOf(geo, kind), basisIn(geo)), 0),
  });
  if (!id) return false;
  BASIS_WAIT.set(geo, new Set([fig]));
  return true;
}

/* ---------- decoded sculpt layers (a few kept) ---------- */
const FIELDS = new Map();
function fieldOf(s) {
  let f = FIELDS.get(s);
  if (f) return f;
  f = decodeField(s);
  if (FIELDS.size > 32) FIELDS.delete(FIELDS.keys().next().value);
  FIELDS.set(s, f);
  return f;
}
const layersOfSculpt = (S) => (S ? S.layers.filter((l) => l.d && l.k).map((l) => ({ k: l.k, field: fieldOf(l.d) })) : null);

/* ---------- bakes ---------- */
const BAKES = new Map(); // base geometry → Map(key → { geo, users: Set, bytes, near })
let STATS = { bakes: 0, ms: 0 };
/** What the bakes hold now: { designs, bytes (their positions and normals), near, coarse, bakes (made so far), ms (spent making them) }. */
export function fleshMemory() {
  let bytes = 0, near = 0, coarse = 0;
  const designs = new Set();
  for (const m of BAKES.values())
    for (const [k, e] of m) {
      bytes += e.bytes;
      designs.add(k);
      e.near ? near++ : coarse++;
    }
  return { designs: designs.size, bytes, near, coarse, bakes: STATS.bakes, ms: +STATS.ms.toFixed(1) };
}
/** Every bake let go (tests; a scene unloaded). */
export function clearFlesh() {
  for (const m of BAKES.values()) for (const e of m.values()) e.geo.dispose();
  BAKES.clear();
  STATS = { bakes: 0, ms: 0 };
}
/** His body's surface on a base mesh: { pos, nrm } (bind space). */
export function bakeBody(geo, B, kind = 'person') {
  const M = basisOf(geo, kind);
  return bakeSurface(M, surfaceValues(B?.layers ?? null), layersOfSculpt(B?.sculpt));
}
function makeBaked(base, B, kind) {
  const t0 = performance.now();
  const { pos, nrm } = bakeBody(base, B, kind);
  const g = new THREE.BufferGeometry();
  for (const [k, a] of Object.entries(base.attributes)) if (k !== 'position' && k !== 'normal') g.setAttribute(k, a);
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  // (the normals as bytes: a quarter of the floats, as fine as the shading needs)
  const n8 = new Int8Array(nrm.length);
  for (let i = 0; i < nrm.length; i++) n8[i] = Math.round(nrm[i] * 127);
  g.setAttribute('normal', new THREE.BufferAttribute(n8, 3, true));
  g.setIndex(base.index);
  for (const gr of base.groups) g.addGroup(gr.start, gr.count, gr.materialIndex);
  if (base.boundingSphere) (g.boundingSphere = base.boundingSphere.clone()), (g.boundingSphere.radius += 0.12);
  // (what the base mesh says of itself kept on its bake, WP-FIXPEOPLE: the hands' digitsRigid and their nails' own bones
  // (digitOwn), its skin depth; an aged figure's hands were baked without them: neither shaped for his hands nor skinned to
  // his digit bones (operator/handSculpt.js handsMesh, figureDetail.js fineSkin), his nails on the finger's middle bone)
  g.userData = { ...base.userData, fleshOf: base };
  STATS.bakes++;
  STATS.ms += performance.now() - t0;
  return { geo: g, bytes: pos.byteLength + n8.byteLength };
}
/** (a figure lets go of the bakes it held) */
function release(fig) {
  for (const e of fig.fleshHeld ?? []) e.users.delete(fig);
  fig.fleshHeld = new Set();
}
/**
 * (WP-FIXPEOPLE) A figure gone (OperatorFigure.dispose) lets go of his bakes: a design nobody wears may go when the budget is
 * reached. Before, a disposed figure held his for good: past FLESH_BUDGET designs ever made (every aged step of every build
 * since FEAT-468) each new figure drew the average body's meshes.
 */
export const fleshRelease = release;
function evict(near) {
  const cap = near ? FLESH_BUDGET.near : FLESH_BUDGET.coarse;
  const all = [];
  for (const [base, m] of BAKES) for (const [k, e] of m) if (e.near === near) all.push([base, k, e]);
  const designs = new Set(all.map((x) => x[1]));
  if (designs.size < cap) return true;
  // (a design nobody wears any more goes)
  for (const [base, k, e] of all)
    if (!e.users.size) {
      e.geo.dispose();
      BAKES.get(base).delete(k);
      designs.delete(k);
      if (![...BAKES.get(base).values()].length) BAKES.delete(base);
    }
  return new Set([...BAKES.values()].flatMap((m) => [...m].filter(([, e]) => e.near === near).map(([k]) => k))).size < cap;
}

/**
 * The mesh a figure draws for a base mesh of his (OperatorFigure.setDetail, fleshFigure): his bake
 * of it when he has a design and it is a body's mesh ('person', 'carrier'), else the base.
 */
export function fleshGeometry(fig, base, kind) {
  // (the Rig's sculpt mode has his live copy in its place: whatever his body is set to meanwhile, even the
  // average man's (no design: no flesh), it stays; else a build switched to average put his clothed meshes back)
  const live = base && fig.fleshLive?.get(base);
  if (live) return live;
  const F = fig.flesh;
  if (!F || !base || (kind !== 'person' && kind !== 'carrier') || !base.attributes?.aG || !base.index) return base;
  let m = BAKES.get(base);
  let e = m?.get(F.key);
  if (!e) {
    if (!BASIS.has(base) && basisLater(base, kind, fig)) return base;
    const near = base.attributes.position.count > 12000;
    if (!evict(near)) return base; // (past the budget: the average body)
    if (!m) BAKES.set(base, (m = new Map()));
    e = { ...makeBaked(base, F.B, kind), users: new Set(), near };
    m.set(F.key, e);
  }
  e.users.add(fig);
  (fig.fleshHeld ??= new Set()).add(e);
  return e.geo;
}

/**
 * His body's layers and sculpt on his figure (OperatorFigure.setBody): his meshes re-taken (the bake
 * of his design, at the detail he shows), his skin's detail and scars on his material.
 */
export function fleshFigure(fig, B) {
  const key = fleshKey(B);
  if ((fig.flesh?.key ?? '') === key && fig.flesh?.B === B) return applySkin(fig, B);
  release(fig);
  fig.flesh = key ? { key, B } : null;
  if (fig.lod) {
    const src = fig.detail || !fig.A.lo ? fig.A : fig.A.lo;
    for (const [m, k, i] of fig.lod) m.geometry = fleshGeometry(fig, i < 0 ? src[k] : src[k][i], k);
  }
  return applySkin(fig, B);
}
/** (setDetail's: the meshes of the detail he now shows, his bake of each) */
export function fleshDetail(fig, hi) {
  if (!fig.flesh || !fig.lod) return;
  release(fig);
  const src = hi || !fig.A.lo ? fig.A : fig.A.lo;
  for (const [m, k, i] of fig.lod) m.geometry = fleshGeometry(fig, i < 0 ? src[k] : src[k][i], k);
}
/**
 * (FEAT-455, WP-AGESKIN) His age on his skin's uniforms: the skin's ageing (uSkL.z, sim/ageLook.js skinAgeOf: his body's own skin
 * age, else his looks' age, through src/files/rules/ageLook.json's skin curve; the body, the neck, the face (his head's material
 * shares the uniform) and the hands read it), the bones and veins showing by it (uSkR), his body hair by his age (uBH). Before it
 * the body's skin read only the Body tab's own skin age: his looks' age (human.html's, the Face tab's) never reached it. → the
 * relief's amounts (null: no layers).
 */
function applyAge(fig, B, U = fig.mat?.userData) {
  if (!U?.uSkL) return null;
  const age = skinAgeOf(fig.looks, B);
  U.uSkL.value[2] = age;
  // (FEAT-379: the bones and veins through his skin, render/skinRelief.js: by his fat, muscle, age, and the effort and heat
  // set on him (reliefOn); his arms' and neck's veins too, unless his layers give them)
  const R = B?.layers ? reliefAmounts(B.layers, { ...(fig.reliefLive ?? {}), age }) : null;
  if (U.uSkR) RELIEF_GROUPS.forEach((g, i) => (U.uSkR.value[i] = R ? R[g] : 0));
  // (FEAT-379 stage 2: his body hair by his sex, age and its growth, sim/bodyHair.js; drawn by render/bodySkin.js)
  if (U.uBH) {
    const H = bodyHairOfBody(B, fig.looks?.age);
    for (let i = 0; i < 4; i++) (U.uBH.value[i] = H[i]), (U.uBH2.value[i] = H[4 + i]);
  }
  return R;
}
/**
 * (FEAT-455) His age put on his skin again (OperatorFigure.setLooks: his looks' age changed): the uniforms only; his scars' slots
 * kept unless his looks' body scars changed (FEAT-462: then put again, bodyScarsOn).
 */
export function skinAgeOn(fig) {
  const B = fig.flesh?.B ?? fig.body ?? null;
  applyAge(fig, B);
  if (scarsKey(fig, B) !== fig.scarsKey) bodyScarsOn(fig);
  return fig;
}
const scarsKey = (fig, B) => JSON.stringify(B?.layers?.skin?.scars ?? []) + '|' + bodyScarsKey(fig.looks?.bodyScars) + '|' + (fig.flesh?.key ?? '');
/**
 * (FEAT-462, WP-BODYSCARS) His scars into his material's slots (operator/skinShader.js uScA, uScB; render/tslBody.js on WebGPU):
 * his body layer's own (sim/bodyLayers.js skin.scars: segments, their line pale) then his looks' body scars (sim/bodyScars.js:
 * each in its zone, aged), at most the four slots (MAX_SCARS) together; uSkM.x and scarBase their count, so his wounds and
 * bruises go after them (operator/rig.js showBruises, put again at his next ladder step). A body scar's middle moved to his skin
 * (the nearest vertex of his body as he is built, onSkin) where it lies further than the rules' snap off it.
 */
export function bodyScarsOn(fig, B = fig.flesh?.B ?? fig.body ?? null) {
  const U = fig.mat?.userData;
  if (!U?.uScA) return fig;
  const own = (B?.layers?.skin?.scars ?? []).slice(0, MAX_SCARS);
  const a = U.uScA.value, b = U.uScB.value;
  a.fill(0);
  b.fill(0);
  own.forEach((s, i) => {
    a.set([s[0], s[1], s[2], s[6]], i * 4);
    b.set([s[3], s[4], s[5], 0], i * 4);
  });
  const list = fig.looks?.bodyScars;
  // (each one's skin found once per list and body: onSkin scans his mesh)
  const rk = bodyScarsKey(list) + '|' + (fig.flesh?.key ?? '') + '|' + !!fig.detail;
  if (fig.scarRho?.key !== rk) fig.scarRho = { key: rk, v: [] };
  const rho = (s, i) => {
    const V = fig.scarRho.v;
    if (V[i] === undefined) {
      const p = [s.x, s.y, s.z], r0 = zoneRho(s.zone, p), r1 = zoneRho(s.zone, onSkin(fig, p));
      V[i] = r0 != null && r1 != null && Math.abs(r1 - r0) > BODY_SCARS.snap ? r1 : null;
    }
    return V[i];
  };
  const n = own.length + (Array.isArray(list) && list.length ? bodyScarSlots(list, own.length, a, b, MAX_SCARS - own.length, rho) : 0);
  U.uSkM.value[0] = n;
  // (how many are his own: the wounds and bruises go in the slots after them, operator/rig.js showBruises: shown again)
  U.scarBase = n;
  fig.bruisesShown = {};
  fig.scarsKey = scarsKey(fig, B);
  return fig;
}
function applySkin(fig, B) {
  const U = fig.mat?.userData;
  if (!U?.uSkL) return fig;
  const S = skinDetail(B?.layers ?? null);
  const v = U.uSkL.value;
  const R = applyAge(fig, B, U);
  v[0] = B?.layers ? (B.layers.skin?.veins == null ? Math.max(S.veins, R.veins) : S.veins) : 0;
  v[1] = B?.layers ? S.tendons : 0;
  // (his scars: his body layer's and his looks' body scars, FEAT-462)
  bodyScarsOn(fig, B);
  return fig;
}
/**
 * The effort and heat on him (0..1 each: working, hot; FEAT-379): his veins filled, drawn through his skin as his body lets
 * them show (render/skinRelief.js reliefAmounts). Kept on the figure (fig.reliefLive) for his next body.
 */
export function reliefOn(fig, { effort = 0, heat = 0 } = {}) {
  fig.reliefLive = effort || heat ? { effort, heat } : null;
  return applySkin(fig, fig.flesh?.B ?? fig.body ?? null);
}
/**
 * His body hair's growth set (0..1; null: his sex's own; FEAT-379 stage 2): kept with his body (its layers' skin), so it is
 * saved with it; his meshes' bake is the same (the growth is the skin's, not the shape's).
 */
export function bodyHairOn(fig, growth) {
  // (FEAT-468: the body he was given, not the one drawn at his age: rig.js bodyAt)
  const B = setBodyHair((fig.bodyGiven !== undefined ? fig.bodyGiven : fig.body) ?? null, growth);
  if (fig.setBody) fig.setBody(B);
  else applySkin(fig, B);
  return B;
}
/** The sculpt view: his clothes drawn as his skin (the body sculpted bare), or back; on 2: his skin drawn as the muscle under it (the Body section's muscle view, PLAN3 FH). */
export function skinView(fig, on) {
  const v = fig.mat?.userData.uSkL?.value;
  if (v) v[3] = on === 2 ? 2 : on ? 1 : 0;
}

/* ---------- the weather on his skin: per-region masks (phase 5's: wet, mud, snow, sweat) ---------- */
/** The body's regions the weather is kept by (operator/skinShader.js wxRegion: the same order). */
export const WX_REGIONS = ['head', 'neck', 'chest', 'belly', 'back', 'seat', 'upperArmL', 'upperArmR', 'foreArmL', 'foreArmR', 'handL', 'handR', 'thighL', 'thighR', 'shinL', 'shinR', 'footL', 'footR'];
export const WX_CHANNELS = ['wet', 'mud', 'snow', 'sweat'];
/**
 * His weather masks: { set(region, channel, v 0..1), get(region, channel), each(channel, v),
 * clear(), mud(M) (sim/mud.js's { boots, legs, body, wet }: the coarse mud uniform kept, and its
 * regions), regions, channels }. A region may be a name or an index; the masks are uniforms of his
 * material (no texture, no program change): the one shared shader reads them.
 */
export function skinMasks(fig) {
  const U = fig.mat?.userData;
  const A = U?.uWx?.value ?? new Float32Array(WX_REGIONS.length * 4);
  const on = () => {
    if (U?.uSkM) U.uSkM.value[1] = A.some((x) => x > 0) ? 1 : 0;
  };
  const ri = (r) => (typeof r === 'number' ? r : WX_REGIONS.indexOf(r));
  const ci = (c) => (typeof c === 'number' ? c : WX_CHANNELS.indexOf(c));
  const api = {
    regions: WX_REGIONS,
    channels: WX_CHANNELS,
    array: A,
    set(r, c, v) {
      const i = ri(r), j = ci(c);
      if (i < 0 || j < 0) return api;
      A[i * 4 + j] = Math.max(0, Math.min(1, v));
      on();
      return api;
    },
    get: (r, c) => A[ri(r) * 4 + ci(c)] ?? 0,
    each(c, v) {
      for (let i = 0; i < WX_REGIONS.length; i++) A[i * 4 + ci(c)] = Math.max(0, Math.min(1, v));
      on();
      return api;
    },
    clear() {
      A.fill(0);
      on();
      return api;
    },
    /** The mud on him (sim/mud.js: boots, legs, body, how wet): the coarse uniform as it was, and the regions' mud (the feet, the legs, the rest). */
    mud(M) {
      const u = U?.uMud;
      if (u) u.value = [M.boots, M.legs, M.body, M.wet];
      WX_REGIONS.forEach((r, i) => (A[i * 4 + 1] = Math.max(0, Math.min(1, /^foot/.test(r) ? M.boots : /^(shin|thigh)/.test(r) ? M.legs : M.body))));
      on();
      return api;
    },
  };
  return api;
}

/* ---------- his posed meshes on the CPU (the brush under the mouse) ---------- */
const _m = new THREE.Matrix4();
/**
 * The posed (world) positions of a skinned mesh's vertices, into out (Float32Array n × 3): each the
 * sum of its bones' (skeleton.boneMatrices: the bone's world over its inverse) by its weights.
 */
export function skinPositions(mesh, out = new Float32Array(mesh.geometry.attributes.position.count * 3)) {
  const g = mesh.geometry, P = g.attributes.position.array, SI = g.attributes.skinIndex.array, SW = g.attributes.skinWeight.array;
  const BM = mesh.skeleton.boneMatrices;
  const n = g.attributes.position.count;
  for (let i = 0; i < n; i++) {
    const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2];
    let ox = 0, oy = 0, oz = 0;
    for (let k = 0; k < 4; k++) {
      const w = SW[i * 4 + k];
      if (!w) continue;
      const e = SI[i * 4 + k] * 16;
      ox += w * (BM[e] * x + BM[e + 4] * y + BM[e + 8] * z + BM[e + 12]);
      oy += w * (BM[e + 1] * x + BM[e + 5] * y + BM[e + 9] * z + BM[e + 13]);
      oz += w * (BM[e + 2] * x + BM[e + 6] * y + BM[e + 10] * z + BM[e + 14]);
    }
    out[i * 3] = ox;
    out[i * 3 + 1] = oy;
    out[i * 3 + 2] = oz;
  }
  return out;
}
/** A world direction at a vertex of a skinned mesh, back into the bind pose (its main bone's inverse). */
export function toBindDir(mesh, i, d) {
  const g = mesh.geometry, SI = g.attributes.skinIndex.array, SW = g.attributes.skinWeight.array;
  let best = 0;
  for (let k = 1; k < 4; k++) if (SW[i * 4 + k] > SW[i * 4 + best]) best = k;
  _m.fromArray(mesh.skeleton.boneMatrices, SI[i * 4 + best] * 16).invert();
  return new THREE.Vector3(...d).transformDirection(_m).multiplyScalar(Math.hypot(...d)).toArray();
}
/**
 * The point of his body's meshes a ray meets (world: origin, unit dir): { mesh, i (the nearest
 * vertex), p and n (bind space, on the displayed surface), g ([region, along] there), world (the
 * point), dist } or null. meshes: [{ mesh, posed (skinPositions') }]. The vertices near the ray
 * found first, then only their triangles tested.
 */
export function pickMeshes(meshes, origin, dir) {
  let best = null;
  const o = origin, d = dir;
  for (const { mesh, posed, triOf } of meshes) {
    const g = mesh.geometry, I = g.index.array, n = posed.length / 3;
    const cand = new Set();
    for (let i = 0; i < n; i++) {
      const x = posed[i * 3] - o[0], y = posed[i * 3 + 1] - o[1], z = posed[i * 3 + 2] - o[2];
      const t = x * d[0] + y * d[1] + z * d[2];
      if (t < 0) continue;
      const q = x * x + y * y + z * z - t * t;
      if (q < 0.0004) cand.add(i);
    }
    if (!cand.size) continue;
    const tris = new Set();
    for (const i of cand) for (let e = triOf.off[i]; e < triOf.off[i + 1]; e++) tris.add(triOf.tri[e]);
    for (const t of tris) {
      const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3;
      const r = rayTri(o, d, posed, a, b, c);
      if (r && (!best || r.t < best.dist)) best = { mesh, tri: t, bary: r.bary, dist: r.t };
    }
  }
  if (!best) return null;
  const g = best.mesh.geometry, I = g.index.array;
  const ids = [I[best.tri], I[best.tri + 1], I[best.tri + 2]];
  const P = g.attributes.position.array, N = g.attributes.normal;
  const p = [0, 0, 0], nn = [0, 0, 0];
  ids.forEach((v, k) => {
    for (let j = 0; j < 3; j++) (p[j] += P[v * 3 + j] * best.bary[k]), (nn[j] += N.getComponent(v, j) * best.bary[k]);
  });
  const l = Math.hypot(...nn) || 1;
  const i = ids[best.bary.indexOf(Math.max(...best.bary))];
  const aG = g.attributes.aG?.array;
  return { mesh: best.mesh, i, p, n: nn.map((x) => x / l), g: aG ? [aG[i * 2], aG[i * 2 + 1]] : [0, 0], world: [o[0] + d[0] * best.dist, o[1] + d[1] * best.dist, o[2] + d[2] * best.dist], dist: best.dist };
}
function rayTri(o, d, P, a, b, c) {
  const e1 = [P[b] - P[a], P[b + 1] - P[a + 1], P[b + 2] - P[a + 2]], e2 = [P[c] - P[a], P[c + 1] - P[a + 1], P[c + 2] - P[a + 2]];
  const h = [d[1] * e2[2] - d[2] * e2[1], d[2] * e2[0] - d[0] * e2[2], d[0] * e2[1] - d[1] * e2[0]];
  const det = e1[0] * h[0] + e1[1] * h[1] + e1[2] * h[2];
  if (Math.abs(det) < 1e-12) return null;
  const f = 1 / det, s = [o[0] - P[a], o[1] - P[a + 1], o[2] - P[a + 2]];
  const u = f * (s[0] * h[0] + s[1] * h[1] + s[2] * h[2]);
  if (u < 0 || u > 1) return null;
  const q = [s[1] * e1[2] - s[2] * e1[1], s[2] * e1[0] - s[0] * e1[2], s[0] * e1[1] - s[1] * e1[0]];
  const v = f * (d[0] * q[0] + d[1] * q[1] + d[2] * q[2]);
  if (v < 0 || u + v > 1) return null;
  const t = f * (e2[0] * q[0] + e2[1] * q[1] + e2[2] * q[2]);
  return t > 1e-4 ? { t, bary: [1 - u - v, u, v] } : null;
}

/* ---------- the Rig's sculpt mode: a live copy edited in place ---------- */
/**
 * Sculpting on a figure: his body's meshes (the full ones) replaced by live copies whose positions
 * and normals the brushes move in place. With `anat` (operator/rig.js loadAnatAssets: the bare body,
 * head and hands) he is sculpted bare: his person's meshes show the bare body instead (the legs' mesh
 * hidden: the bare body has its own), the sculpt kept on the skin, where his clothes read it after. → { doc (SculptDoc), session (SculptSession), meshes
 * ([{ mesh, part }]), stroke(brush, hit) (one dab, uploaded), setLayers(L) (muscle and fat changed:
 * re-baked live), begin() and end() (a stroke), undo(), redo(), pick(ray origin, dir) (the brush
 * under the mouse), body() (his body with the sculpt as it is now), close() (the live copies let go:
 * set his body after it) }.
 */
export function startSculpt(fig, B, { anat = null } = {}) {
  const doc = new SculptDoc(B?.sculpt ?? null);
  let L = B?.layers ?? null;
  if (fig.A.lo) fig.setDetail(true);
  fig.autoDetailWas = fig.autoDetail;
  fig.autoDetail = false;
  const hidden = [];
  const entries = [];
  for (const [m, k, i] of fig.lod) {
    if (k !== 'person') continue;
    const base = anat ? anat[i] : fig.A[k][i];
    // (keyed by his own base mesh: a setBody while sculpting (fleshFigure) finds the live copy in its place)
    if (base) entries.push({ m, base, key: fig.A[k][i], kind: k, was: m.geometry });
    else if (anat) hidden.push([m, m.visible, m.geometry]), (m.visible = false);
  }
  fig.fleshLive = new Map();
  const meshes = [];
  const bake = () => {
    for (const E of entries) {
      const M = basisOf(E.base, E.kind);
      const bk = bakeSurface(M, surfaceValues(L), doc);
      if (!E.geo) {
        const g = new THREE.BufferGeometry();
        for (const [k, a] of Object.entries(E.base.attributes)) if (k !== 'position' && k !== 'normal') g.setAttribute(k, a);
        g.setIndex(E.base.index);
        g.boundingSphere = E.base.boundingSphere?.clone() ?? null;
        E.geo = g;
        fig.fleshLive.set(E.key, g);
      }
      E.part = makePart(M, bk);
      E.geo.setAttribute('position', new THREE.BufferAttribute(E.part.pos, 3));
      E.geo.setAttribute('normal', new THREE.BufferAttribute(E.part.nrm, 3));
      E.m.geometry = E.geo;
    }
    meshes.length = 0;
    for (const E of entries) meshes.push({ mesh: E.m, part: E.part, triOf: { off: E.part.triOff, tri: E.part.tri } });
  };
  // (a fresh flesh: so the live copies are what he draws)
  fig.flesh = { key: 'live', B };
  bake();
  let session = new SculptSession(doc, entries.map((E) => E.part), bindFrames());
  const upload = (changed) => {
    changed.forEach((set, pi) => {
      if (!set.size) return;
      const g = entries[pi].geo;
      let lo = Infinity, hi = -1;
      for (const i of set) (lo = Math.min(lo, i)), (hi = Math.max(hi, i));
      for (const k of ['position', 'normal']) {
        const a = g.attributes[k];
        a.clearUpdateRanges?.();
        a.addUpdateRange?.(lo * 3, (hi - lo + 1) * 3);
        a.needsUpdate = true;
      }
    });
  };
  const all = () => entries.map((E) => new Set(Array.from({ length: E.part.n }, (_, i) => i)));
  const api = {
    doc,
    get session() {
      return session;
    },
    meshes,
    begin: () => session.begin(),
    end: () => session.end(),
    stroke(brush, hit) {
      const ch = session.stroke(brush, hit);
      upload(ch);
      return ch;
    },
    /** Muscle and fat changed: the live copies baked again (the sculpt kept). */
    setLayers(L2) {
      L = L2;
      bake();
      session = new SculptSession(doc, entries.map((E) => E.part), bindFrames());
      upload(all());
    },
    undo() {
      const e = doc.undo();
      if (e) upload(session.refreshCells(e.cells));
      return e;
    },
    redo() {
      const e = doc.redo();
      if (e) upload(session.refreshCells(e.cells));
      return e;
    },
    /** A layer's strength, added or removed layer: every vertex re-read. */
    refreshAll() {
      upload(session.refresh(null));
    },
    pick(origin, dir) {
      fig.group.updateMatrixWorld(true);
      fig.skel.update();
      for (const M of meshes) M.posed = skinPositions(M.mesh, M.posed);
      const h = pickMeshes(meshes, origin, dir);
      if (h) h.part = meshes.findIndex((M) => M.mesh === h.mesh);
      return h;
    },
    /** A world move at a picked vertex, in the bind pose (the grab brush). */
    toBind: (h, d) => toBindDir(h.mesh, h.i, d),
    body: () => ({ ...(B ?? {}), layers: L, sculpt: doc.toJSON() }),
    /** Sculpting the bare body (anat given), or his clothed meshes. */
    bare: !!anat,
    close() {
      fig.fleshLive = null;
      fig.flesh = null;
      for (const E of entries) {
        E.geo.dispose();
        E.m.geometry = fig.A[E.kind][fig.lod.find(([m]) => m === E.m)[2]] ?? E.was;
      }
      for (const [m, v, g] of hidden) (m.visible = v), (m.geometry = g);
      fig.autoDetail = fig.autoDetailWas ?? true;
    },
  };
  return api;
}
