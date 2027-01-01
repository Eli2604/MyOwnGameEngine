import * as THREE from 'three';
import { normalizeCloth, layered, clothKey, CLOTH_MATERIALS, PRINTS, garmentKey, clothOpen, HIDES_HAIR } from '../sim/clothPattern.js';
import { drapeCloth, drapeGarment, LiveCloth, clothLod, bodyCapsules, kitCap, BONE_NAMES, bodyIndex, fitDrapes, coverOfDrapes, clothStrain } from '../sim/clothDrape.js';
import { layersKey } from '../sim/bodyLayers.js';
import { LIVE } from '../render/quality.js';
import { lod as LOD } from '../render/lod.js';
import { FUR_WIND } from '../render/furShade.js';
import { fleshFigure } from './sculptLayers.js';
import { REGION_GEO } from '../sim/bodyWeather.js';
import { patchShader } from '../render/shaderPatch.js';
import { workers } from '../ui/workers.js';
import { defineBuilder, cacheSlot, workerCached, keepCached, loadStat } from './figureCache.js';
import { rigLayout, REST } from './rig.js';
import { I3 } from '../sim/body.js';
import { matUnique } from '../render/materials.js';
import { TRACE_GLSL, traceUniformValues } from './traceFig.js';
import { tuned } from '../rig/rigTuning.js';
import { loadScans } from '../render/pbrScans.js';
import GARMENTS from '../files/rules/garments.json' with { type: 'json' };
import CLOTH_KINDS from '../files/rules/clothKinds.json' with { type: 'json' };
import { clothKindsFrame, clothKindsClear } from './clothPile.js';
import { fastenFrame, fastenClear } from './clothFasten.js';
import { CLOTH_SOFT_DECL, CLOTH_SOFT_VERT, clothSoftAttrs } from './jiggleShader.js';
import { JIG_N } from '../sim/bodyDesign.js';
import { clothFollow, bandOf } from '../sim/softSkin.js';
import { ictHeadReady, skinEndOf, bodyProfile, NECK_FOOT, HEAD as ICT_HEAD } from './ictHead.js';
import { fitKit, unfitKit, kitPieces, KIT_FIT_RULES, fitHair, unfitHair, hairPieces, HAIR_FIT } from './kitFit.js';
import { dqSkinMaterial, skinVertexAt, dqShadow } from './dqSkin.js';
import { FOLDS, HEM, SOLE, foldJoints, foldAttributes, hemNearness, jointBends, tierFolds, CLOTH_FOLD_VERT, CLOTH_FOLD_FRAG, CLOTH_FOLD_NORMAL } from './clothFolds.js';
// (FEAT-494, WP-GARMENTS2: the folds' and hems' declarations, operator/clothFolds.js's stages: the slots' depths as two vec4s)
const CLOTH_FOLD_DECL = '\nattribute vec4 aFold;attribute float aHem;uniform vec4 uFoldA;uniform vec4 uFoldB;uniform vec4 uFoldK;uniform vec4 uHemK;varying vec3 vFd;';
const CLOTH_FOLD_FRAG_DECL = '\nvarying vec3 vFd;uniform vec4 uFoldK;uniform vec4 uFoldF;uniform vec4 uHemF;float fdH,fdDx,fdDy;';

/**
 * Cloth by patterns on a figure (the sculpting tool's phase 4; the patterns sim/clothPattern.js, the
 * drape sim/clothDrape.js): his garments from his looks (`looks.cloth`) drawn over his bare body.
 *  - **The body under them**: the bare anatomical body (operator/rig.js loadAnatAssets, made once in
 *    workers when the first clothed man is seen, or ahead with the scene's figures: prefetchAnat; till
 *    then, and for whoever has no pattern, his old clothes painted on the soldier's body): his person's
 *    meshes (`fig.A`) swapped for the bare ones near the camera, and his far ('low') meshes for the bare
 *    body at the low spacing (FEAT-262): past the detail distance (render/people.js level 1) every garment
 *    stays on, baked, the same drape, so he is the same figure at either rung (the old painted clothes there
 *    were another shape and colour: a samurai's hakama came and went at the switch). Till his bare low body
 *    is in, his old painted low meshes with his loose garments (LOOSE: a robe, a coat, a cloak…) over them.
 *  - **The baked drape** (most of the time): each garment draped once per design (his clothes and his
 *    build: cached, shared by every figure of the same) and skinned to his skeleton as his body is
 *    (bound with his body's inverses, so phase 1's bone maps carry it). Nothing runs per frame for it.
 *    Draped in a worker (sim/clothDrape.worker.js; PLAN3 GK, ENG-81: 0.3–16 s a design on the main thread
 *    stood the view still after a group was placed): till it is in, he wears his old painted clothes; on
 *    this thread where there are no workers (node, the tests) or the worker fails.
 *  - **Live close up** (quality.js `cloth`, `clothNear`; sim/clothDrape.js clothLod): the panels marked
 *    live (a skirt, a cape, a coat's tails, a scarf's end) simulated on the CPU against capsules of his
 *    posed limbs, with the wind (render/furShade.js FUR_WIND) and his motion; drawn by a plain mesh
 *    in the skinned one's place. Ultra 8 iterations twice a frame within 10 m, high 5 within 7 m,
 *    medium 3 within 4 m, low and lowest never.
 *  - **Kit over cloth**: his plate carrier pushed out round his torso by what he wears under it
 *    (kitCap), his pack back by as much; the clothes under the carrier held to their own thickness
 *    (the drape's kit cap).
 *  - **The weather** (phase 5's hooks): each garment reads his weather masks (sculptLayers.js
 *    skinMasks) over the regions it covers: wet darkens, glosses, makes it heavier and clinging to
 *    him (pulled in towards his skin); snow lies white on what faces up. Close up his trace map
 *    (operator/traceFig.js, FEAT-197): the wet, mud, sand and stains where they touched (a stain soaked in
 *    and spread along the weave, darker dry), the cling and the live cloth's weight by its wet; at middle
 *    distance a stain as its region's tint (uWxS).
 *  - **Gloves**: his gloved hands (the soldier's), not a mesh of their own (shaped for his sculpted hands: operator/handSculpt.js, WP-HANDS3).
 *  - **Pulled at** (the Rig's ✋ Pull the cloth: setPull, grab, drag, letGo): every garment live close
 *    up (all but its pinned edges and the shoes), a vertex held by the mouse and the cloth round it
 *    following, tethered to his skin; let go, it falls back.
 *
 *   attachCloth(fig, looks, loadAnat) → fig.cloth (a ClothRig) or null
 *   prefetchAnat(loadAnat), anatReady()  the bare body sculpted ahead (the scene's figures loading)
 *   clothMaterial(g)          a garment's material (its colour, print, weave; wet and snow)
 *   drapedPiece(fig, g, opts) a single garment draped and skinned on a figure (the kit's
 *                             garments over his armour), cached by its design (an outfit's garments are his clothes since
 *                             WP-KITS: people/kit/outfits.js outfitDress)
 *   CLOTH_STATS               what was built (for the cost scripts)
 */

/**
 * The cloth across the ladder's rungs (human.rig.json tuning, group cloth; FEAT-262): out, the seconds the live cloth
 * takes to ease back onto the baked drape when he leaves the live distance; floor, how far under his figure's ground
 * the floor his live cloth lies on is while a ragdoll has him (m); press, how high over that floor his cloth is under him,
 * pressed to the ground by his weight and held where his skin carries it (m).
 */
export const CLOTH_EASE = tuned('human#human', { out: 0.4, floor: 0.03, press: 0.08 }, { group: 'cloth' });
/**
 * What his garments cover of his bare skin (FEAT-257; human.rig.json tuning, group cover): margin, how far inside a
 * garment's covered span his skin is cut away from (m); bearings, the bearings round a limb or his trunk the cloth must
 * lie at (all but one); band, the bands' height (m); armBand, along an arm (its place, an upper arm or forearm 1); gap,
 * the most bands between two covered ones still half covered that count (the inside of a bent elbow).
 */
export const COVER = tuned('human#human', { margin: 0.03, bearings: 12, band: 0.02, armBand: 0.05, gap: 8 }, { group: 'cover' });
/**
 * What his garments cover of his bare skin now (sim/clothDrape.js coverOfDrapes: { legs, arms, trunk, feet }), cut away
 * by the shader's coverCut: null where none is (no garments by patterns, his old painted clothes, the Rig's sculpt
 * with them put away, every garment pulled live).
 */
export function skinCover(fig) {
  const R = fig?.cloth;
  if (!R?.cover || !R.bare || !R.on || R.pull || !R.mode || R.mode === 'painted') return null;
  return R.cover;
}
/** Whether his bare skin at this place is cut away under his clothes (the shader's coverCut in JS: rg, t his aG, y his bind pose's). */
export function skinCovered(C, rg, t, y) {
  if (!C || rg > 2.5) return false;
  if (rg > 1.5) return y < C.feet || (y > C.legs[0] && y < C.legs[1]);
  if (rg > 0.5) return t > C.arms[0] && t < C.arms[1];
  return y > C.trunk[0] && y < C.trunk[1];
}
/**
 * His outfit's painted clothes (operator/garment.js, the uniform uGOn: the old clothed meshes' sleeves, breeches, gloves) on or
 * off: off on the bare body under his garments by patterns, so his bare arms and legs are his skin (FEAT-379 stage 2: a gym's
 * bare-chested man had his outfit's sleeves painted on his upper arms, inflated by his muscle); on again as his outfit has it.
 */
export function paintedOn(fig, on) {
  const U = fig.mat?.userData?.garment?.uGOn;
  if (!U) return;
  if (!on) fig.garmentOn ??= U.value.slice();
  U.value[0] = on ? (fig.garmentOn?.[0] ?? U.value[0]) : 0;
}
/** (the drapes shared by every figure of the same clothes and build: a few designs kept) */
const DRAPES = new Map();
const DRAPES_MAX = 12;
export const CLOTH_STATS = { drapes: 0, drapeMs: 0, inWorker: 0, workerMs: 0, fits: 0, fitMs: 0, kept: 0 };
/** The drape worker (sim/clothDrape.worker.js), where there are workers; off: on this thread (the tests set it). */
export const DRAPE_WORKER = { on: typeof Worker !== 'undefined', make: () => new Worker(new URL('../sim/clothDrape.worker.js', import.meta.url), { type: 'module' }) };
// (one of the page's workers, ui/workers.js; two at most, each keeps the body's field it sampled; not the scene's: a drape is kept by design)
workers.kind('drape', { make: () => DRAPE_WORKER.make(), on: () => DRAPE_WORKER.on, max: 2, perWorker: 1, scene: false });
/** (the drapes being made in a worker: key → the callbacks waiting for it) */
const PENDING = new Map();
/**
 * (WP-SCULPTCACHE2, FEAT-453) The drapes kept in this browser between opens (operator/figureCache.js, builder 'drape': the
 * drape worker's modules, sim/clothDrape.js and all it imports, the patterns' too): keyed by the worker's whole job (the
 * clothes, his build's layers, the kit), looked up before it is sent. Only here, at the cache's door: what drapes them is
 * untouched.
 */
// (the worker imports its drape by import(), not followed by the closure: named too; WP-DESIGNTHUMBS5)
defineBuilder('drape', { v: 1, sources: ['sim/clothDrape.worker.js', 'sim/clothDrape.js'] });
/**
 * The drapes of these clothes on this build: taken from the cache, or made. With ready (a function), where
 * there are workers, made in one and null returned: ready() is called when they are in (or made here, if the
 * worker fails). Without it, or with no worker, made on this thread.
 */
function drapesFor(cloth, L, kit, ready = null) {
  const key = clothKey(cloth) + '|' + (L ? layersKey(L) : 'avg') + (kit ? '|kit' : '');
  if (DRAPES.has(key)) {
    const v = DRAPES.get(key);
    DRAPES.delete(key);
    DRAPES.set(key, v);
    return v;
  }
  if (ready) {
    const P = PENDING.get(key);
    if (P) {
      P.push(ready);
      return null;
    }
    const waiting = [ready];
    const call = () => {
      PENDING.delete(key);
      for (const f of waiting) f();
    };
    const msg = { cloth, L, kit: !!kit };
    let slot = null;
    const send = () =>
      workers.send('drape', msg, [], {
        done: (r) => {
          CLOTH_STATS.inWorker++;
          CLOTH_STATS.workerMs += r.ms ?? 0;
          // (kept for the next open: WP-SCULPTCACHE2; a copy taken now)
          if (slot) keepCached(slot.key, slot.inH, r.D);
          keep(key, r.D);
          call();
        },
        // (the worker failed or could not take it: made here, a moment later; cancelled (the page hidden): asked again)
        fail: (err) => (err?.cancelled ? call() : setTimeout(() => (drapesFor(cloth, L, kit), call()), 0)),
      });
    // (WP-SCULPTCACHE2: as an earlier open's worker draped them for the same job, read first; the worker only if not)
    if (DRAPE_WORKER.on && cacheSlot('drape', 'x') !== null) {
      PENDING.set(key, waiting);
      const t0 = performance.now();
      workerCached('drape', msg)
        .catch(() => null)
        .then((S) => {
          if (S?.value) {
            CLOTH_STATS.kept++;
            keep(key, S.value);
            loadStat('drapeKept', performance.now() - t0);
            return call();
          }
          slot = S;
          if (!send()) setTimeout(() => (drapesFor(cloth, L, kit), call()), 0);
        });
      return null;
    }
    const id = send();
    if (id) {
      PENDING.set(key, waiting);
      return null;
    }
  }
  const t0 = performance.now();
  const D = drapeCloth(cloth, { L, kit });
  CLOTH_STATS.drapes++;
  CLOTH_STATS.drapeMs += performance.now() - t0;
  return keep(key, D);
}
/** A design's drapes into the cache (the oldest let go past DRAPES_MAX). */
function keep(key, D) {
  const v = { key, D, geo: new Map(), fit: new Map() };
  DRAPES.set(key, v);
  if (DRAPES.size > DRAPES_MAX) {
    const [k0, v0] = DRAPES.entries().next().value;
    DRAPES.delete(k0);
    disposeDrapes(v0);
  }
  return v;
}
function disposeDrapes(v) {
  for (const g of v.geo.values()) g.dispose();
  for (const F of v.fit.values()) for (const g of F.geo.values()) g.dispose();
}
/**
 * A design's drapes on the average body, as a person's are made (the cache's, or the worker's: WP-SHELLCLOTH, a person
 * whose body is a picture's shell, render/shellCloth.js fits them to it). → { gs (its garments in layer order), D (their
 * drapes, the same order) }; with ready and a worker, null while they are draped (ready() called when they are in).
 */
export function drapesOf(cloth, ready = null) {
  const C = normalizeCloth(cloth);
  if (!C) return { gs: [], D: [] };
  const V = drapesFor(C, null, false, ready);
  return V ? { gs: layered(C), D: V.D } : null;
}
/** Forget the drapes (a test, a scene change). */
export function clearDrapes() {
  for (const v of DRAPES.values()) disposeDrapes(v);
  DRAPES.clear();
}

/** (each body mesh indexed once for the fit: its bind-pose vertices, normals and skin by BONE_NAMES) */
const BODY_IX = new WeakMap();
const FITS_PER_DESIGN = 4;
// (the live sculpt's position arrays by a number each: a stroke bumps its version, new muscle or fat a new array)
const ATTR_ID = new WeakMap();
let ATTR_N = 0;
/**
 * A design's drapes fitted to the body mesh he is drawn with (AAA-9; sim/clothDrape.js fitDrapes): his bake of the
 * bare body (his muscle, fat and brush sculpt as drawn), so no build's chest or belly stands through his shirt and
 * the cloth on his skin moves as his skin does. Once per design and body mesh (a few kept per design), on this
 * thread (about 0.1 s a garment set in the browser at the Rig's detail, at a change of build or dress, never a frame's;
 * the drape itself, seconds, is the worker's).
 */
function fittedFor(V, geo, skel, maps = null, stamp = '') {
  const mk = (maps?.key ?? '') + stamp;
  // (kept per body mesh and skeleton: figures of one bake on builds of their own, FEAT-349 WP-PERSONBODY, each keep theirs)
  const fk = geo.uuid + '|' + mk;
  let F = V.fit.get(fk);
  if (F) return (V.fit.delete(fk), V.fit.set(fk, F), F);
  const t0 = performance.now();
  let B = BODY_IX.get(geo);
  if (B?.mk !== mk) B = null;
  if (!B) {
    const si = geo.attributes.skinIndex?.array, sw = geo.attributes.skinWeight?.array;
    let bsi = null, bsw = null;
    if (si && sw) {
      const map = skel.bones.map((b) => BONE_NAMES.indexOf(b.name));
      bsi = new Uint8Array(si.length);
      bsw = new Float32Array(sw.length);
      for (let k = 0; k < si.length; k++) {
        const b = map[si[k]] ?? -1;
        bsi[k] = b < 0 ? 0 : b;
        bsw[k] = b < 0 ? 0 : sw[k];
      }
    }
    BODY_IX.set(geo, (B = bodyIndex(geo.attributes.position.array, geo.attributes.normal.array, geo.index.array, bsi, bsw, undefined, maps)));
    B.mk = mk;
  }
  F = { D: softOn(fitDrapes(V.D, B, maps), geo), geo: new Map(), mk };
  V.fit.set(fk, F);
  if (V.fit.size > FITS_PER_DESIGN) {
    const [g0, F0] = V.fit.entries().next().value;
    V.fit.delete(g0);
    for (const g of F0.geo.values()) g.dispose();
  }
  CLOTH_STATS.fits++;
  CLOTH_STATS.fitMs += performance.now() - t0;
  return F;
}
/**
 * The body his garments are fitted to with his ICT head's neck in it (FEAT-353): the collar was fitted to the bare
 * body's own neck, and the ICT head's covers it, up to 1.5 cm wider (operator/ictHead.js fitNeckToBody): its skin came
 * through the collar all round (the user's browser check, 2026-12-25: "around the neck there are issues"). The neck's
 * skin from just under the body's top (NECK_FOOT.full less NECK_ADD.below) to NECK_ADD.above over its cover, its
 * triangles appended to the body's (positions, normals, skin, aG, aId: as the head's rest has them), so the collar is
 * pushed out of it and skinned as it is; the body's own neck inside it left out (the nearest to the collar, it held it
 * in). One a body mesh and rest head (kept while both are).
 * head (FEAT-361, WP-PIRATEKIT: he wears a garment with a panel on his head, the bandana): the ICT head's whole skin over
 * its neck foot joined, and the bare body's own head over garments.json neckFit.head.from left out, so the head cloth is
 * fitted to the head he is drawn with (his seed's identity, his build), not the drape's ellipsoid; one of each kind.
 */
const NECK_ADD = GARMENTS.neckFit;
const WITH_NECK = new WeakMap();
export function bodyWithNeck(geo, R, head = false) {
  const D = ictHeadReady(), rg = R?.geometry;
  if (!D || !rg || !geo?.index) return geo;
  let M = WITH_NECK.get(geo);
  if (!M) WITH_NECK.set(geo, (M = new WeakMap()));
  let both = M.get(rg);
  if (!both) M.set(rg, (both = {}));
  const kind = head ? 'head' : 'neck';
  let out = both[kind];
  if (out) return out;
  const se = skinEndOf(D), HP = rg.getAttribute('position').array, y0 = NECK_FOOT.full - NECK_ADD.below, y1 = NECK_FOOT.top + ICT_HEAD.coverUp + NECK_ADD.above;
  const top = head ? Infinity : y1, from = head ? NECK_ADD.head.from : Infinity;
  const map = new Int32Array(se).fill(-1), list = [];
  for (let i = 0; i < se; i++) if (HP[i * 3 + 1] >= y0 && HP[i * 3 + 1] <= top) (map[i] = list.length), list.push(i);
  const HI = rg.index.array, tris = [];
  for (let t = 0; t < HI.length; t += 3) {
    const a = HI[t], b = HI[t + 1], c = HI[t + 2];
    if (a < se && b < se && c < se && map[a] >= 0 && map[b] >= 0 && map[c] >= 0) tris.push(map[a], map[b], map[c]);
  }
  if (!tris.length) return geo;
  const n0 = geo.attributes.position.count, n1 = list.length;
  // (the body's vertices inside the head's neck: over its top, within the neck's outline there)
  const prof = bodyProfile(HP.subarray(0, se * 3), { y0: NECK_FOOT.top, y1 }), BP = geo.attributes.position.array;
  const inNeck = new Uint8Array(n0);
  for (let i = 0; i < n0; i++) {
    const x = BP[i * 3], y = BP[i * 3 + 1], z = BP[i * 3 + 2];
    // (his own head under the ICT head's, with a head cloth on: FEAT-361)
    if (y >= from) {
      inNeck[i] = 1;
      continue;
    }
    if (y <= NECK_FOOT.top || y >= y1) continue;
    const r = prof.near(y, x, z);
    if (r > 0 && Math.hypot(x, z) < r + ICT_HEAD.cover) inNeck[i] = 1;
  }
  const g = new THREE.BufferGeometry();
  // (each attribute: the body's, then the neck's; a normal as floats either way)
  const join = (k, size, Type, from = (A, i, q) => A.getComponent(i, q)) => {
    const A = geo.getAttribute(k), H = rg.getAttribute(k);
    if (!A || !H) return;
    const o = new Type((n0 + n1) * size);
    for (let i = 0; i < n0; i++) for (let q = 0; q < size; q++) o[i * size + q] = from(A, i, q);
    for (let j = 0; j < n1; j++) for (let q = 0; q < size; q++) o[(n0 + j) * size + q] = from(H, list[j], q);
    g.setAttribute(k, new THREE.BufferAttribute(o, size));
  };
  join('position', 3, Float32Array);
  join('normal', 3, Float32Array, (A, i, q) => (A.normalized ? A.getComponent(i, q) : A.array[i * 3 + q]));
  join('skinIndex', 4, Uint16Array, (A, i, q) => A.array[i * 4 + q]);
  join('skinWeight', 4, Float32Array, (A, i, q) => A.getComponent(i, q));
  join('aG', 2, Float32Array, (A, i, q) => A.array[i * 2 + q]);
  join('aId', 1, Float32Array, (A, i) => A.array[i]);
  const BI0 = geo.index.array, keep = [];
  for (let t = 0; t < BI0.length; t += 3) if (!(inNeck[BI0[t]] && inNeck[BI0[t + 1]] && inNeck[BI0[t + 2]])) keep.push(BI0[t], BI0[t + 1], BI0[t + 2]);
  const idx = new Uint32Array(keep.length + tris.length);
  idx.set(keep);
  for (let t = 0; t < tris.length; t++) idx[keep.length + t] = tris[t] + n0;
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  g.userData.neckOf = geo;
  both[kind] = out = g;
  return out;
}

/**
 * The soft skin under each fitted drape (FEAT-24; operator/jiggleShader.js clothSoftAttrs): the lumps and the press of
 * the body mesh it was fitted to, by the body's own weights at its nearest point (the mesh's aG and aId: none on a
 * mesh without them).
 */
function softOn(Ds, geo) {
  const A = geo.attributes;
  if (!A.aG || !A.normal) return Ds;
  const body = { pos: A.position.array, nrm: A.normal.array, G: A.aG.array, id: A.aId?.array ?? null };
  for (const D of Ds) {
    if (!D?.near) continue;
    D.soft = clothSoftAttrs(D.near, body, D.live);
    delete D.near;
  }
  return Ds;
}
/**
 * His build's bone maps at rest (operator/rig.js setBody: a vertex of a bone goes to J' + M (v − J)) per bone of
 * BONE_NAMES, for the fit (sim/clothDrape.js mapPoints): the drape is made on the average skeleton and his body and
 * clothes are carried onto his by their skins, so a woman's lowered seat and wider hips came down through what hangs
 * from the thigh. null: the average skeleton's (nothing moved).
 */
export function bodyMaps(body) {
  if (!body) return null;
  const Lo = rigLayout(body);
  const M = new Float64Array(BONE_NAMES.length * 9), t = new Float64Array(BONE_NAMES.length * 3);
  let moved = false;
  BONE_NAMES.forEach((n, b) => {
    const m = Lo.M[n] ?? I3, J = Lo.J[n], R = REST[n];
    for (let q = 0; q < 9; q++) {
      M[b * 9 + q] = m[q];
      if (Math.abs(m[q] - I3[q]) > 1e-6) moved = true;
    }
    for (let q = 0; q < 3; q++) {
      t[b * 3 + q] = J[q] - (m[q * 3] * R.x + m[q * 3 + 1] * R.y + m[q * 3 + 2] * R.z);
      if (Math.abs(J[q] - R.getComponent(q)) > 1e-6) moved = true;
    }
  });
  if (!moved) return null;
  let h = 0;
  for (const a of [M, t]) for (let i = 0; i < a.length; i++) h = (Math.imul(h, 31) + Math.round(a[i] * 1e4)) | 0;
  return { M, t, key: 'm' + h };
}
/** Whether drapes are being made in a worker now (how many designs). */
export const drapesPending = () => PENDING.size;

/** A drape's geometry, skinned for a skeleton of these bones (its indices mapped by name). */
export function drapeGeometry(D, skel) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(D.pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(D.nrm, 3));
  const map = BONE_NAMES.map((n) => Math.max(0, skel.bones.findIndex((b) => b.name === n)));
  const si = new Uint16Array(D.n * 4);
  for (let i = 0; i < si.length; i++) si[i] = map[D.si[i]];
  g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4));
  g.setAttribute('skinWeight', new THREE.BufferAttribute(D.sw, 4));
  // (its pattern's place (m), how far it is from his skin, how live)
  const cl = new Float32Array(D.n * 4);
  for (let i = 0; i < D.n; i++) {
    cl[i * 4] = D.uv[i * 2] ?? 0;
    cl[i * 4 + 1] = D.uv[i * 2 + 1] ?? 0;
    cl[i * 4 + 2] = D.depth[i];
    cl[i * 4 + 3] = D.live[i];
  }
  g.setAttribute('aCl', new THREE.BufferAttribute(cl, 4));
  g.setAttribute('aSeam', new THREE.BufferAttribute((D.seamNear ??= seamNearness(D)), 1));
  // (how the drape squeezes its cloth, and which way: the wrinkles' normal; AAA-4. A shell's sweep is no pattern: none)
  g.setAttribute('aStr', new THREE.BufferAttribute((D.strain ??= D.shell ? new Float32Array(D.n * 3) : clothStrain(D, GARMENTS.wrinkle)), 3));
  weatherAttributes(g, D);
  // (the soft skin under it, FEAT-24: the lumps it follows and the press it takes; none where it was not fitted to his body)
  g.setAttribute('aJig', new THREE.BufferAttribute(D.soft?.jig ?? new Float32Array(D.n * 4), 4));
  g.setAttribute('aPr', new THREE.BufferAttribute(D.soft?.pr ?? new Float32Array(D.n * 3), 3));
  // (FEAT-494, WP-GARMENTS2: its folds at his bent joints and its open edges' rolled hems: operator/clothFolds.js; once a drape)
  g.setAttribute('aHem', new THREE.BufferAttribute((D.hemNear ??= hemNearness(D, HEM.reach)), 1));
  g.setAttribute('aFold', new THREE.BufferAttribute((D.folds ??= foldAttributes(D, foldJointsBind(), BONE_NAMES, D.shell ? null : hemNearness(D, FOLDS.break.reach))), 4));
  // (FEAT-495, WP-SCRIPTRUN5: a panel drawn as round cords (D.tubes: a halter's cord, its knot) not drawn as cloth; the drape keeps
  // its triangles, the cords' anchors: operator/clothFasten.js tube)
  g.setIndex(new THREE.BufferAttribute(D.tubes ? D.idx.filter((v, i) => !D.tubes[D.panel[D.idx[i - (i % 3)]]]) : D.idx, 1));
  g.computeBoundingSphere();
  g.userData.drape = D;
  return g;
}

/** The folds' joints in his bind pose (operator/clothFolds.js foldJoints, from the skeleton's rest places; once). */
let FOLD_JOINTS = null;
const foldJointsBind = () => (FOLD_JOINTS ??= foldJoints((n) => REST[n]?.toArray() ?? null));

/** (how far the seams' and hems' stitching reaches in: aSeam is 1 at a panel's edge, 0 from SEAM_REACH m in) */
export const SEAM_REACH = 0.03;
/**
 * Each vertex's nearness to its panel's edge (AAA-4): 1 − its distance (m, in the pattern) to the nearest border
 * segment of its own panel over SEAM_REACH, 0 past it. The border: the panel's triangle edges used once (a seam,
 * a hem, an opening). Linear over a triangle, so the shader's seam line (the fold into it, the stitching beside
 * it) is drawn by distance; 0 where the attribute is missing (no seam).
 */
export function seamNearness(D) {
  const n = D.n, uv = D.uv, idx = D.idx, P = D.panel;
  const out = new Float32Array(n);
  if (!uv || !idx) return out;
  const pan = (i) => (P ? P[i] : 0);
  const count = new Map();
  for (let t = 0; t < idx.length; t += 3) {
    for (let k = 0; k < 3; k++) {
      const a = idx[t + k], b = idx[t + ((k + 1) % 3)];
      const key = a < b ? a * n + b : b * n + a;
      count.set(key, (count.get(key) ?? 0) + 1);
    }
  }
  // the border segments bucketed by panel and a grid of SEAM_REACH cells (each vertex looks in its 3 × 3)
  const R = SEAM_REACH, grid = new Map();
  const cellKey = (p, cx, cy) => `${p}|${cx}|${cy}`;
  for (const [key, c] of count) {
    if (c !== 1) continue;
    const a = Math.floor(key / n), b = key - a * n;
    if (pan(a) !== pan(b)) continue;
    const x0 = Math.floor(Math.min(uv[a * 2], uv[b * 2]) / R), x1 = Math.floor(Math.max(uv[a * 2], uv[b * 2]) / R);
    const y0 = Math.floor(Math.min(uv[a * 2 + 1], uv[b * 2 + 1]) / R), y1 = Math.floor(Math.max(uv[a * 2 + 1], uv[b * 2 + 1]) / R);
    for (let cx = x0; cx <= x1; cx++)
      for (let cy = y0; cy <= y1; cy++) {
        const k = cellKey(pan(a), cx, cy);
        let L = grid.get(k);
        if (!L) grid.set(k, (L = []));
        L.push(a, b);
      }
  }
  for (let i = 0; i < n; i++) {
    const px = uv[i * 2], py = uv[i * 2 + 1];
    const cx = Math.floor(px / R), cy = Math.floor(py / R);
    let best = R;
    for (let dx = -1; dx <= 1; dx++)
      for (let dy = -1; dy <= 1; dy++) {
        const L = grid.get(cellKey(pan(i), cx + dx, cy + dy));
        if (!L) continue;
        for (let s = 0; s < L.length; s += 2) {
          const a = L[s], b = L[s + 1];
          const ax = uv[a * 2], ay = uv[a * 2 + 1], ex = uv[b * 2] - ax, ey = uv[b * 2 + 1] - ay;
          const l2 = ex * ex + ey * ey;
          const t = l2 > 0 ? Math.max(0, Math.min(1, ((px - ax) * ex + (py - ay) * ey) / l2)) : 0;
          const d = Math.hypot(px - ax - ex * t, py - ay - ey * t);
          if (d < best) best = d;
        }
      }
    out[i] = 1 - best / R;
  }
  return out;
}

/**
 * The weather's region of a point of his clothes (sculptLayers.js WX_REGIONS' index) by the bone that
 * carries it most and where it is in the bind pose (the torso's front or back, chest or belly).
 */
export function wxRegionOf(bone, p) {
  const back = p[2] < -0.02;
  switch (bone) {
    case 'head': return 0;
    case 'neck': return 1;
    case 'chest': return back ? 4 : p[1] > 1.16 ? 2 : 3;
    case 'spine': return back ? 4 : p[1] > 1.18 ? 2 : 3;
    case 'hips': case 'root': return back ? 5 : 3;
    case 'upperArmL': return 6;
    case 'upperArmR': return 7;
    case 'foreArmL': return 8;
    case 'foreArmR': return 9;
    case 'handL': return 10;
    case 'handR': return 11;
    case 'thighL': return 12;
    case 'thighR': return 13;
    case 'shinL': return 14;
    case 'shinR': return 15;
    case 'footL': return 16;
    case 'footR': return 17;
    default: return p[1] > 1.16 ? 2 : p[1] > 0.9 ? 3 : p[1] > 0.45 ? (p[0] >= 0 ? 12 : 13) : p[1] > 0.1 ? (p[0] >= 0 ? 14 : 15) : p[0] >= 0 ? 16 : 17;
  }
}
/** Each vertex's weather region (aWxR) and its bind-pose place (aBind: the water line, the sweat's patches, the mud's noise). */
function weatherAttributes(g, D) {
  const r = new Float32Array(D.n);
  for (let i = 0; i < D.n; i++) {
    let best = 0;
    for (let k = 1; k < 4; k++) if (D.sw[i * 4 + k] > D.sw[i * 4 + best]) best = k;
    r[i] = wxRegionOf(BONE_NAMES[D.si[i * 4 + best]], [D.pos[i * 3], D.pos[i * 3 + 1], D.pos[i * 3 + 2]]);
  }
  g.setAttribute('aWxR', new THREE.BufferAttribute(r, 1));
  g.setAttribute('aBind', g.attributes.position);
}

const hexRGB = (h) => {
  const v = parseInt(String(h ?? '#888888').slice(1), 16) || 0;
  return new THREE.Color(((v >> 16) & 255) / 255, ((v >> 8) & 255) / 255, (v & 255) / 255).convertSRGBToLinear();
};
/**
 * Each cloth's fabric (AAA-4; drawn by FABRIC_GLSL): its weave (FABRIC_WEAVES: 0 leather's grain, 1 plain, 2 twill,
 * 3 knit, 4 ripstop, 5 canvas, 6 satin), the weave's period (m: a thread and its gap; a knit's loop), its relief
 * (the threads' height over the period), its streaks (the yarn's slubs and heather, along the warp), the stitching's
 * thread (null: the cloth's own, darker; a colour: contrast stitching, denim's gold) and its stitch (m), the sheen
 * (render/materials.js `sheen`: × the cloth's) and the sheen's roughness. Wool is knitted in a T-shirt, a scarf, a
 * hood or gloves, woven as a twill (a tweed, a melton) in anything else.
 */
export const FABRIC_WEAVES = ['leather', 'plain', 'twill', 'knit', 'ripstop', 'canvas', 'satin'];
export const FABRICS = {
  cotton: { weave: 'plain', period: 0.0011, relief: 0.07, streak: 0.1, stitch: 0.0032, sheen: 0.45, sheenRough: 0.65 },
  denim: { weave: 'twill', period: 0.0016, relief: 0.14, streak: 0.32, thread: '#c99a4a', stitch: 0.0034, sheen: 0.35, sheenRough: 0.6 },
  wool: { weave: 'twill', period: 0.002, relief: 0.12, streak: 0.3, stitch: 0.004, sheen: 0.8, sheenRough: 0.75 },
  woolKnit: { weave: 'knit', period: 0.0034, relief: 0.24, streak: 0.12, stitch: 0.004, sheen: 0.8, sheenRough: 0.75 },
  canvas: { weave: 'canvas', period: 0.0018, relief: 0.16, streak: 0.15, stitch: 0.0038, sheen: 0.3, sheenRough: 0.7 },
  nylon: { weave: 'ripstop', period: 0.0006, relief: 0.06, streak: 0.04, stitch: 0.003, sheen: 0.55, sheenRough: 0.4 },
  silk: { weave: 'satin', period: 0.0005, relief: 0.05, streak: 0.06, stitch: 0.0026, sheen: 1, sheenRough: 0.3 },
  leather: { weave: 'leather', period: 0.0013, relief: 0.22, streak: 0, stitch: 0.0042, sheen: 0.12, sheenRough: 0.5 },
  // (FEAT-408: glitter's flecks (a satin weave, a rough sheen; the flecks' sparkle is in clothMaterial, garments.json
  // glitter) and the faux fur (a long knit, a pile's backing; the pile itself is in fabW, garments.json fur))
  glitter: { weave: 'satin', period: 0.0004, relief: 0.03, streak: 0.5, stitch: 0.0024, sheen: 1, sheenRough: 0.18 },
  fauxFur: { weave: 'knit', period: 0.006, relief: 0.5, streak: 0.4, stitch: 0.005, sheen: 1, sheenRough: 0.9 },
};
// (the sheer cloths' own: src/files/rules/garments.json sheer.cloths)
for (const [k, c] of Object.entries(GARMENTS.sheer.cloths)) FABRICS[k] = c.fabric;
// (the hair-like cloths' own, FEAT-408 WP-CLOTHMAT: src/files/rules/clothKinds.json hairy.cloths)
for (const [k, c] of Object.entries(CLOTH_KINDS.hairy.cloths)) FABRICS[k] = c.fabric;
/** A cloth's pile in the fragment (fabW's uFur, uFur2): faux fur's (garments.json fur) or a hair-like cloth's (clothKinds.json); null: none. */
export const pileLook = (mat) => (mat === 'fauxFur' ? GARMENTS.fur : CLOTH_KINDS.hairy.cloths[mat]?.pile ?? null);
const KNITTED = new Set(['tshirt', 'scarf', 'hood', 'gloves']);
/** A garment's fabric (FABRICS) by its cloth and its template. */
export const fabricKeyOf = (g) => (g.mat === 'wool' && KNITTED.has(g.t) ? 'woolKnit' : FABRICS[g.mat] ? g.mat : 'cotton');
export const fabricOf = (g) => FABRICS[fabricKeyOf(g)];
/**
 * A fabric's scanned CC0 set (src/files/rules/garments.json scans.set: assets/textures/<set>/, render/pbrScans.js
 * loadScans): a promise of { albedo, nh, tile, mean } or null (none named, none there: node, ?scans=0, a failed load).
 * Loaded once a set; every garment of the fabric shares its textures.
 */
const SUN_LIGHT = new WeakMap();
const SUN_FALLBACK = new THREE.Vector3(0.4, 0.8, 0.3);
const ZERO3 = new THREE.Vector3();
const SCANS = new Map();
let scansLoading = 0;
export function fabricScan(key) {
  const set = GARMENTS.scans.set[key];
  if (!set) return Promise.resolve(null);
  if (!SCANS.has(set)) {
    scansLoading++;
    SCANS.set(set, loadScans([set]).then((m) => m.get(set) ?? null).catch(() => null).finally(() => scansLoading--));
  }
  return SCANS.get(set);
}
/** How many fabric scan sets are still loading (the look bench waits for them: dressedNow). */
export const fabricScansLoading = () => scansLoading;
/** What the scans did: sets asked, garments given one. */
export const FABRIC_SCAN_STATS = { garments: 0 };

/**
 * The fabric in the fragment (AAA-4): fabW(q (the pattern's m), fw (the pixel's footprint, m), sd (m from the panel's
 * edge), sg (sd's gradient in the pattern), det (the material library's detail, uMatWx.y)) → the albedo's factor; fabG the relief's slope in the pattern (the normal
 * bent by it where the normals are made), fabR the roughness's change, fabS the stitching's colour and cover. Each
 * part band-limited to the pixel (faded to its mean where its cells are under ~2 pixels: no moiré, nothing to pay for
 * far off) and off where the library's detail is (the low and lowest tiers).
 */
const FABRIC_GLSL = `
uniform vec4 uFab;uniform vec4 uFab2;varying float vSeam;vec2 fabG,fabD1,fabD2;float fabR;vec4 fabS;
uniform sampler2D uScA,uScN;uniform vec4 uScan;uniform vec3 uScM;uniform float uScF;uniform vec4 uWr;varying vec3 vStr;
float fabGl;uniform vec3 uGltSun;uniform vec4 uGlt;uniform vec4 uGlt2;uniform vec2 uGlt3;uniform vec4 uFur;uniform vec2 uFur2;
float fabW(vec2 q,float fw,float sd,vec2 sg,float det){
 int k=int(uFab.x+.5);float p=uFab.y,A=uFab.z,S=uFab.w;
 const float TP=6.2831853;
 fabG=vec2(0.);fabR=0.;fabS=vec4(0.);float al=1.;
 float a=(1.-smoothstep(.3,.7,fw/p))*det;
 // the fabric's scan (garments.json scans): its light and dark over its mean (the garment's colour kept) and its
 // normal's slope, in the pattern's metres at its real size; its mips band-limit the texels, but a mip's averaged
 // normal still turns the light where its threads are under a pixel (FEAT-353: the moiré), so its relief and its light
 // and dark fade by the pixel's footprint against its finest detail (garments.json scans.fine); then no procedural weave
 if(uScan.x>.5){vec2 tq=q*uScan.y;vec3 sa=texture2D(uScA,tq).rgb;vec3 sn=texture2D(uScN,tq).rgb;const vec3 LU=vec3(.2126,.7152,.0722);
  float sca=(1.-smoothstep(.3,.7,fw/uScF))*det;
  al*=mix(1.,dot(sa,LU)/max(.002,dot(uScM,LU)),uScan.z*mix(.35,1.,sca)*det);
  vec2 nx=sn.xy*2.-1.;fabG=sca*uScan.w*(-nx/sqrt(max(.05,1.-dot(nx,nx))));fabR=.06*sca*(sn.z-.5);a=0.;S=0.;k=-1;}
 if(a>0.){vec2 s=q*(TP/p);float h=0.;vec2 g=vec2(0.);
  if(k==1||k==4||k==5||k==6){float su=sin(s.x),cu=cos(s.x),sv=sin(s.y),cv=cos(s.y);
   // plain: the warp over the weft, then under (a checker of crossings), each thread's rounded back
   if(k==6){su=sin(s.x*.25);cu=.25*cos(s.x*.25);}
   h=.5*su*sv+.25*(abs(su)+abs(sv))-.25;g=vec2(.5*cu*sv+.25*sign(su)*cu,.5*su*cv+.25*sign(sv)*cv);}
  else if(k==2){float d=s.x+s.y;
   // twill: diagonal wales, the weft's ribs across them
   h=.7*sin(d)+.3*sin(2.*s.x);g=vec2(.7*cos(d)+.6*cos(2.*s.x),.7*cos(d));}
  else if(k==3){float cu=fract(q.x/p)-.5;float ph=TP*(q.y/(.8*p)+abs(cu)*1.4);
   // knit (jersey): columns of V-shaped loops, a groove between the columns
   h=.5*cos(ph)-.3*cos(s.x);g=vec2(-.7*sin(ph)*sign(cu)+.3*sin(s.x),-.625*sin(ph));}
  else{vec2 t=q/p;float n0=clN(t),n1=clN(t+vec2(.25,0.)),n2=clN(t+vec2(0.,.25));
   // leather: the grain's pebbles (a slope of its noise, not its waves)
   h=n0-.5;g=vec2(n1-n0,n2-n0)*4./TP;}
  fabG=.4*A*TP*a*g;al+=.3*A*a*h;fabR=.06*a*h;}
 // the wrinkles from the cloth's strain (aStr; garments.json wrinkle): ridges across the way it is squeezed, their
 // spacing by its stiffness (uWr.x), wandering (uWr.z), in and out along their length; faded under ~2 pixels. Four
 // waves of fixed ways (0, 45, 90, 135 degrees), each blended by how near the squeeze's way is to it: one wave of the
 // squeeze's own way (the phase dot(q, d) with d turning over the garment) packed its ridges far tighter than their
 // spacing where d turned (q·∇d, q up to a panel's metre), past the pixel and the fade: the zigzag and chevron moiré
 // over the chest and sleeves, and the glossy streaks where those ridges caught the light (FEAT-353)
 if(vStr.x>.01&&uWr.y>0.){float L=uWr.x,aw=(1.-smoothstep(.3,.7,fw/L))*det;
  if(aw>0.){vec2 e=vStr.yz/max(1e-4,length(vStr.yz));
   float wn=uWr.z*TP*(clN(q/(L*2.5)+3.7)-.5);float env=smoothstep(.15,.65,clN(q/(L*4.)+vec2(9.1,1.3)));
   float W=min(vStr.x,1.)*uWr.y*aw*env;
   vec4 wt=max(vec4(e.x,e.y,-e.x,-e.y),0.);wt*=wt;wt/=max(1e-4,wt.x+wt.y+wt.z+wt.w);
   const float R2=.70710678;
   for(int i=0;i<4;i++){vec2 d=i==0?vec2(1.,0.):i==1?vec2(R2,R2):i==2?vec2(0.,1.):vec2(-R2,R2);
    float ph=TP*dot(q,d)/L+wn;fabG+=W*wt[i]*cos(ph)*d;al*=1.+.1*W*wt[i]*sin(ph);}}}
 // ripstop: the grid of heavier threads every 5.5 mm, raised
 if(k==4){float G=.0055;float ag=(1.-smoothstep(.3,.7,fw/(G*.18)))*det;
  if(ag>0.){vec2 e=fract(q/G+.5)-.5;vec2 b=exp(-e*e/.0016);fabG+=ag*.012*vec2(-2.*e.x/.0016*b.x,-2.*e.y/.0016*b.y);al*=1.+.06*ag*(b.x+b.y);}}
 // the yarn's slubs and heather: streaks along the warp, fine (a thread or two wide) and coarse (a finger's width)
 if(S>0.){float a1=(1.-smoothstep(.3,.7,fw/(p*1.6)))*det,a2=(1.-smoothstep(.3,.7,fw*140.))*det;
  float st=a1>0.?clN(vec2(q.x/(p*1.6),q.y*22.)):.5,st2=a2>0.?clN(vec2(q.x*140.,q.y*7.)+9.):.5;
  al*=1.+S*((st-.5)*a1+(st2-.5)*.7*a2);}
 // the cloth's soft crumple (a few cm across: a fabric never lies flat) and its mottling
 {vec2 cq=q*24.;float c0=clN(cq),c1=clN(cq+vec2(.2,0.)),c2=clN(cq+vec2(0.,.2));
  fabG+=det*.003*24.*vec2(c1-c0,c2-c0)/.2;al*=1.+.08*(c0-.5);}
 // the seam: the cloth turned in over its last 5 mm (darker, a fold), the allowance under it a welt beside it, and a
 // row of stitches through the welt
 float gl=length(sg);
 if(sd<.014&&gl>.2){vec2 tn=sg/gl;
  float x=clamp(sd/.005,0.,1.);float fo=1.-x*x*(3.-2.*x);
  float rw=(sd-.0085)/.0028;float rg=exp(-rw*rw);
  fabG+=det*(.0008*6.*x*(1.-x)/.005-.0004*2.*rw/.0028*rg)*tn;al*=(1.-.36*fo)*(1.+.07*rg);fabR+=.06*fo;
  float sa=(1.-smoothstep(.0007,.002,fw))*det;
  float dl=(sd-.0068)/.00055;float th=exp(-dl*dl);
  if(sa>0.){float ds=fract(dot(q,vec2(-tn.y,tn.x))/uFab2.w);float dash=smoothstep(0.,.1,ds)*(1.-smoothstep(.7,.82,ds));
   fabS=vec4(uFab2.rgb,th*dash*sa);fabG+=sa*dash*.0003*(-2.*dl/.00055)*th*tn;}
  // (too fine to see: the stitch line's shade only)
  al*=1.-.15*th*(1.-sa)*smoothstep(.0006,.004,fw)*(1.-smoothstep(.004,.012,fw));}
 // faux fur (FEAT-408): a pile of hairs in clumps; each clump leans one way, each hair a little its own way; the
 // strands and the clumps lighter and darker, the lean bending the normal; faded where a strand is under ~2 pixels
 if(uFur.x>0.){float FL=uFur.x,FC=uFur.y;
  float af=(1.-smoothstep(.3,.7,fw/(FL*.3)))*det;
  if(af>0.){float ca=clN(q/FC+3.3)*TP,ha=clN(q/(FL*.7)+11.1)*TP;
   vec2 hd=normalize(mix(vec2(cos(ca),sin(ca)),vec2(cos(ha),sin(ha)),.55));vec2 pd=vec2(-hd.y,hd.x);
   float s=clN(vec2(dot(q,pd)/(FL*.3),dot(q,hd)/(FL*2.))+31.),cl=clN(q/(FC*.9)+5.7);
   al*=1.+uFur2.x*af*((s-.5)*1.6+(cl-.5)*1.);
   fabG+=af*uFur2.y*hd*(s-.4)*(.45+.55*cl);fabR+=.3*af*(.25+.75*cl);}}
 return al;}`;

/**
 * A garment's folds, hems and sole (FEAT-494, WP-GARMENTS2; garments.json folds, hem, sole; operator/clothFolds.js):
 * uFoldA, uFoldB the eight slots' depths (set each frame by ClothRig.update), uFoldK (the
 * ridges' wave m, the convex side's share, the puff m, the quality's share), uFoldF (the ridges' relief m, their ao),
 * uHemK.x the open edge's lift (m: + its thickness × liftK), uHemF (the lip's width m, relief m, the groove's darkening,
 * the inside's colour ×), uSole (a boot shell's sole: its height m, the groove's width m, the laces' relief m, on).
 */
function foldUniforms(g) {
  const sole = g.shell === 'feet';
  const sc = hexRGB(SOLE.color);
  return {
    uFoldA: { value: new THREE.Vector4() },
    uFoldB: { value: new THREE.Vector4() },
    uFoldK: { value: new THREE.Vector4(FOLDS.wave, FOLDS.convex, FOLDS.puff, 1) },
    uFoldF: { value: new THREE.Vector4(FOLDS.relief, FOLDS.ao, 0, 0) },
    uHemK: { value: new THREE.Vector4(HEM.lift + ((g.thick ?? 1) / 1000) * HEM.liftK, 0, 0, 0) },
    uHemF: { value: new THREE.Vector4(HEM.width, HEM.relief, HEM.groove, HEM.inside) },
    uSole: { value: new THREE.Vector4(SOLE.height, SOLE.groove, SOLE.laces, sole ? 1 : 0) },
    uSoleC: { value: new THREE.Vector3(sc.r, sc.g, sc.b) },
  };
}

/**
 * A garment's material: the material library's (render/materials.js matUnique: its cloth's kind, untextured, the
 * fibres' sheen; leather and canvas their own kinds, the rest 'fabric') with its print drawn by the pattern's own
 * coordinates (stripes, check, camo, dots, herringbone: they follow the cut, not the world), the fabric's weave,
 * streaks, seams and stitching (FABRICS, FABRIC_GLSL), wet (darker, glossier, clinging), snow on what faces up.
 * userData.cloth: its uniforms (uCol2, uPrint, uWx (wet, snow, regions on), uOff; uWxR, uWxE: his
 * weather masks and their extras, the figure's own arrays, read per region of each vertex (aWxR):
 * wet to the water line, mud in the ground's colour drying paler, sweat's dark patches on the back,
 * the chest's middle and the armpits, snow on what faces up; uFab, uFab2: the fabric).
 */
export function clothMaterial(g) {
  const M = CLOTH_MATERIALS[g.mat] ?? CLOTH_MATERIALS.cotton;
  const F = fabricOf(g);
  const kind = g.mat === 'leather' ? 'leather' : g.mat === 'canvas' ? 'canvas' : 'fabric';
  // (no wandering, rain or settled dust of the library's: the garment's own weather draws them, by his masks)
  const open = clothOpen(g.mat);
  // (a sheer cloth blended over what is under it: his skin, the garments under it; AAA-4)
  const sheer = open > 0 ? { transparent: true, depthWrite: true } : {};
  const mat = matUnique(kind, { color: hexRGB(g.col), rough: M.rough, metal: 0, side: THREE.DoubleSide, maps: false, vary: 0, rain: 0, settle: 0, sheen: Math.min(1, (M.sheen ?? 0.3) * F.sheen * 1.6), sheenRough: F.sheenRough, ...sheer });
  const WR = GARMENTS.wrinkle;
  // (a fitted, lined garment (the waistcoat) folds softly, not in ridges: garments.json wrinkle.fitted, FEAT-361)
  // (and a garment cut tight is stretched smooth, its pull no ridges: garments.json wrinkle.tight, FEAT-495 WP-SCRIPTRUN2)
  const FIT_WR = WR.fitted?.[g.t] ?? ((g.ease ?? 0) <= WR.tight.ease ? WR.tight : null);
  const thread = F.thread ? hexRGB(F.thread) : hexRGB(g.col).multiplyScalar(g.mat === 'leather' ? 1.25 : 0.72);
  // (FEAT-408: the glitter's flecks: its gain (0 on every other cloth), fleck size m, each facet's tilt, the glint's
  // sharpness; garments.json glitter. uGltSun: towards the sun in view space, set as the mesh draws (onBeforeRender))
  const GLT = GARMENTS.glitter;
  // (FEAT-408: the faux fur's pile: hair length m, clump size m, the rim's strength, the extra dark of wet fur, the
  // strands' light and dark, the lean's slope; garments.json fur. uFur.x and uFur.w are 0 on every other cloth: its wet the cloths' own .45 and no more, WP-MAINFIX)
  // (WP-CLOTHMAT: the hair-like cloths' pile the same, their own numbers: clothKinds.json hairy.cloths' pile; pileLook)
  const PL = pileLook(g.mat), FUR = PL ?? GARMENTS.fur;
  // (WP-CLOTHMAT: uGlt2, the glitter by tier and distance: x the share of the sequins that glint, y the dust's gain, z its
  // flecks' size × the sequins', w the share of them that glint (uGlt3: their tilt and sharpness); set each frame by operator/clothPile.js clothKindsFrame.
  // Where nothing sets it (a worn library garment, the node tests): every sequin, no dust, the look before)
  const GD = CLOTH_KINDS.glitter;
  const U = { uGlt: { value: new THREE.Vector4(g.mat === 'glitter' ? GLT.gain : 0, GLT.fleck, GLT.tilt, GLT.sharp) }, uGlt2: { value: new THREE.Vector4(1, 0, GD.dustSize, GD.dustShare) }, uGlt3: { value: new THREE.Vector2(GLT.tilt * GD.dustTilt, GLT.sharp * GD.dustSharp) }, uGltSun: { value: new THREE.Vector3(0.4, 0.8, 0.3).normalize() }, uFur: { value: new THREE.Vector4(PL ? FUR.hair : 0, FUR.clump, FUR.rim, PL ? FUR.wet : 0) }, uFur2: { value: new THREE.Vector2(FUR.dark, FUR.tip) }, uCol2: { value: hexRGB(g.col2) }, uPrint: { value: Math.max(0, PRINTS.indexOf(g.print)) }, uWx: { value: new THREE.Vector3(0, 0, 0) }, uWxR: { value: new Float32Array(72) }, uWxE: { value: new Float32Array(8) }, uWxS: { value: new Float32Array(72) }, ...traceUniformValues(), uHoA: { value: new Float32Array(16) }, uHoB: { value: new Float32Array(16) }, uHoN: { value: new Float32Array(16) }, uOff: { value: (g.thick ?? 1) / 2000 + 0.002 }, uFab: { value: new THREE.Vector4(FABRIC_WEAVES.indexOf(F.weave), F.period, F.relief, F.streak) }, uFab2: { value: new THREE.Vector4(thread.r, thread.g, thread.b, F.stitch) }, uScA: { value: null }, uScN: { value: null }, uScan: { value: new THREE.Vector4() }, uScF: { value: GARMENTS.scans.fine }, uSAA: { value: new THREE.Vector2(GARMENTS.specAA.variance, GARMENTS.specAA.max) }, uScM: { value: new THREE.Vector3(0.5, 0.5, 0.5) }, uWr: { value: new THREE.Vector4((WR.waveSoft + (WR.waveStiff - WR.waveSoft) * (M.bend ?? 0.2)) * (FIT_WR?.wave ?? 1), WR.depth * (FIT_WR?.depth ?? 1), WR.warp, 0) }, uOpen: { value: new THREE.Vector2(open, GARMENTS.sheer.grazing) }, uJig: { value: new Float32Array(JIG_N * 4) }, uPress: { value: new Float32Array(8) }, uFol: { value: new THREE.Vector3(...clothFollow(g.mat)) }, ...foldUniforms(g) };
  // its fabric's scan, when it is in (the procedural weave meanwhile, and where there is none)
  fabricScan(fabricKeyOf(g)).then((S) => {
    if (!S) return;
    const C = GARMENTS.scans;
    U.uScA.value = S.albedo;
    U.uScN.value = S.nh;
    // (the cloth seen across: sharper than the mips' isotropic blur along the slant)
    for (const t of [S.albedo, S.nh]) if (t.anisotropy !== C.aniso) (t.anisotropy = C.aniso), (t.needsUpdate = true);
    U.uScM.value.fromArray(S.mean ?? [0.5, 0.5, 0.5]);
    U.uScan.value.set(1, 1 / Math.max(0.01, (S.tile ?? 0.27) * C.scale), C.albedo, C.relief);
    FABRIC_SCAN_STATS.garments++;
  });
  mat.userData.cloth = U;
  // (FEAT-494: skinned as his body is, keeping its volume where his skeleton says so: operator/dqSkin.js)
  dqSkinMaterial(mat);
  patchShader(mat, 'clothFigure:157', (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 aCl;\nattribute vec3 aBind;\nattribute float aWxR;\nattribute float aSeam;\nattribute vec3 aStr;\nvarying vec3 vStr;\nvarying vec4 vCl;\nvarying vec3 vBP;\nflat varying float vWxR;\nvarying float vUp;\nvarying float vSeam;\nuniform vec3 uWx;\nuniform float uOff;' + TRACE_GLSL + CLOTH_SOFT_DECL + CLOTH_FOLD_DECL)
      // (wet: clinging, pulled in towards his skin by what stood off it)
      .replace('#include <begin_vertex>', 'float clTw = uWx.x;if(uTrOn.x>.5)clTw=max(clTw,trA(trUV(aBind,int(aWxR+.5)),1.).x);\nvec3 transformed = vec3(position) - normal * (clTw * clamp(aCl.z - uOff, 0., .025) * .7);\nvCl = aCl;vBP = aBind;vWxR = aWxR;vSeam = aSeam;vStr = aStr;' + CLOTH_SOFT_VERT + CLOTH_FOLD_VERT)
      .replace('#include <defaultnormal_vertex>', '#include <defaultnormal_vertex>\nvUp = normalize(mat3(modelMatrix) * objectNormal).y;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
varying vec4 vCl;varying vec3 vBP;flat varying float vWxR;varying float vUp;uniform vec2 uOpen;uniform vec2 uSAA;uniform vec3 uCol2;uniform float uPrint;uniform vec3 uWx;uniform vec4 uWxR[18];uniform vec4 uWxE[2];uniform vec4 uWxS[18];vec4 clW;uniform vec4 uHoA[4];uniform vec4 uHoB[4];uniform vec4 uHoN[4];
${TRACE_GLSL}${CLOTH_FOLD_FRAG_DECL}
uniform vec4 uSole;uniform vec3 uSoleC;
float clH(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float clN(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(clH(i),clH(i+vec2(1,0)),f.x),mix(clH(i+vec2(0,1)),clH(i+vec2(1,1)),f.x),f.y);}
${FABRIC_GLSL}`)
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
 // (the pattern's derivatives, outside any branch: the fabric's footprint, the seam's way, the normal's frame)
 fabD1=dFdx(vCl.xy);fabD2=dFdy(vCl.xy);
 float fabSd=(1.-clamp(vSeam,0.,1.))*${SEAM_REACH.toFixed(3)};vec2 fabSg=vec2(0.);
 {float sx=dFdx(fabSd),sy=dFdy(fabSd);float dt=fabD1.x*fabD2.y-fabD1.y*fabD2.x;if(abs(dt)>1e-14)fabSg=vec2(fabD2.y*sx-fabD1.y*sy,-fabD2.x*sx+fabD1.x*sy)/dt;}
 float fabFw=max(length(fabD1),length(fabD2));
 // (FEAT-273: a hole where a round or a blade went through, operator/hitMarksFig.js: its line a→b across his surface (its normal
 // uHoN), its half width uHoA.w; every layer over it, its edge frayed and dark)
 for(int i=0;i<4;i++){vec4 A=uHoA[i];if(A.w<=0.)break;vec3 n=uHoN[i].xyz,q=vBP-A.xyz;float z=dot(q,n);q-=n*z;vec3 ab=uHoB[i].xyz-A.xyz;
  float d=length(q-ab*clamp(dot(q,ab)/max(dot(ab,ab),1e-8),0.,1.))/A.w,r=.75+.5*clH(floor(vBP.xy*900.));
  if(z>-.02&&z<.09){if(d<r)discard;diffuseColor.rgb*=1.-.55*(1.-smoothstep(r,r+.7,d));}}
 {vec2 q=vCl.xy;float m=0.;int pr=int(uPrint+.5);
  if(pr==1)m=step(.5,fract(q.y*14.));
  else if(pr==2)m=max(step(.5,fract(q.x*10.)),step(.5,fract(q.y*10.)))*.6+step(.5,fract(q.x*10.))*step(.5,fract(q.y*10.))*.4;
  else if(pr==3){float n=clN(q*9.)*.6+clN(q*23.+3.)*.4;m=smoothstep(.48,.52,n)+smoothstep(.62,.66,clN(q*14.+7.))*.6;m=min(m,1.);}
  else if(pr==4){vec2 c=fract(q*16.)-.5;m=1.-smoothstep(.18,.24,length(c));}
  else if(pr==5){float b=fract(q.x*18.);float z=fract(q.y*36.+(b<.5?b:1.-b)*2.);m=step(.5,z)*.5;}
  else if(pr==6){m=max(step(abs(q.x),.032)*step(.1,q.y)*step(q.y,.72),step(abs(q.y-.3),.032)*step(abs(q.x),.13));}
  diffuseColor.rgb=mix(diffuseColor.rgb,uCol2,m);
  // the fabric (AAA-4): its weave's relief and shade, the yarn's streaks, the seams and their stitching
  diffuseColor.rgb*=fabW(q,fabFw,fabSd,fabSg,uMatWx.y)+.04*(clN(q*120.)-.5)*(1.-smoothstep(.3,.7,fabFw*120.));
  diffuseColor.rgb=mix(diffuseColor.rgb,fabS.rgb,fabS.a);
  // the weather: his masks by the region under this point (phase 5: sim/bodyWeather.js), or the garment's most
  clW=vec4(uWx.x,0.,uWx.y,0.);
  if(uWx.z>.5){clW=uWxR[int(vWxR+.5)];
   // wet to the water line's mark
   if(uWxE[1].y>0.)clW.x=max(clW.x,uWxE[1].y*(1.-smoothstep(uWxE[1].x-.025,uWxE[1].x+.012,vBP.y+.01*clN(vBP.xz*40.))));}
  vec2 bq=vec2(vBP.x+vBP.z*.7,vBP.y);
  // sweat: dark patches spreading from the back's middle, the chest's middle and the armpits
  if(clW.w>0.){float ax=abs(vBP.x);
   float pit=1.-smoothstep(.0,.07,length(vec2(ax-.17,(vBP.y-1.3)*.8)));
   float bk=step(vBP.z,-.02)*(1.-smoothstep(.04,.2,ax))*smoothstep(.95,1.1,vBP.y)*(1.-smoothstep(1.4,1.48,vBP.y));
   float ch=step(-.02,vBP.z)*(1.-smoothstep(.02,.09,ax))*smoothstep(1.12,1.2,vBP.y)*(1.-smoothstep(1.38,1.44,vBP.y));
   float pt=max(max(pit,bk),ch)*(.75+.5*clN(bq*30.));pt=smoothstep(1.-clW.w,1.15-clW.w*.9,pt);
   diffuseColor.rgb*=1.-.33*pt;clW.x=max(clW.x,pt*.6);}
  // wet: darker (faux fur mats and holds the water: darker still, uFur.w more; 0 on every other cloth: WP-MAINFIX)
  diffuseColor.rgb*=1.-(.45+uFur.w)*clW.x;
  // mud: blotches in the ground's colour (uWxE[0]), paler as it dries
  if(clW.y>0.){float mn=clN(bq*20.)*.6+clN(bq*55.+5.)*.4;float mf=smoothstep(.35,.75,clW.y*(.55+.9*mn));
   vec3 mc=uWxE[0].x+uWxE[0].y+uWxE[0].z>0.?pow(uWxE[0].rgb,vec3(2.2)):vec3(.15,.1,.06);float dr=uWxE[0].w;
   mc=mix(mc*.72,mc*1.4,dr);diffuseColor.rgb=mix(diffuseColor.rgb,mc*(.85+.3*mn),mf);clW.x=max(clW.x,mf*(1.-dr)*.7);}
  // the traces close up (FEAT-197: his map): wet, mud, the stains soaked in, sand; far off a stain as its region's tint
  float clSn=0.;
  if(uTrOn.x>.5){vec4 ta,tc;vec2 tuv=trUV(vBP,int(vWxR+.5));trBody(tuv,ta,tc);float tn=.6+.8*clN(bq*90.);
   // (the snow lying where it fell on him: the map's extras)
   clSn=clamp(trX(tuv).x*1.3,0.,1.)*(.8+.2*clN(bq*40.));
   float tw=smoothstep(.05,.6,ta.x*tn);if(tw>clW.x){diffuseColor.rgb*=1.-.45*(tw-clW.x);clW.x=tw;}
   // (mud: dark while wet, drying to a pale caked crust that shows on dark cloth too, flaking where it broke off)
   // (the map's own mud, earth brown: not the ground's colour where he stands, a stone terrace's grey on black cloth)
   float tm=smoothstep(.06,.4,ta.y*tn);if(tm>0.){float dm=1.-smoothstep(.1,.5,ta.x);
    vec3 mc=mix(vec3(.11,.072,.04),vec3(.33,.27,.19),dm)*(.8+.4*clN(bq*55.));tm*=1.-dm*.45*step(.72,clN(bq*24.));diffuseColor.rgb=mix(diffuseColor.rgb,mc,tm);}
   diffuseColor.rgb=trStain(diffuseColor.rgb,tc,clamp(ta.w*tn,0.,1.));
   if(ta.z>.01)diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.66,.55,.38)*(.75+.5*clH(floor(vBP.xy*900.))),trGrain(vBP,min(1.,ta.z*2.)));}
  else if(uWx.z>.5){vec4 ws=uWxS[int(vWxR+.5)];if(ws.w>.01)diffuseColor.rgb=trStain(diffuseColor.rgb,vec4(pow(ws.rgb,vec3(2.2)),1.),ws.w*.7*smoothstep(.3,.6,clN(bq*22.)));}
  // snow on what faces up
  diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.92,.94,.97),max(clW.z*smoothstep(.25,.75,vUp),clSn*smoothstep(-.15,.35,vUp)));}
  // (FEAT-494, WP-GARMENTS2: a boot's sole of its own, its welt's groove, the laces up its front at near range: garments.json sole)
  float fdS=0.;
  if(uSole.w>.5){float sy=vBP.y;diffuseColor.rgb=mix(diffuseColor.rgb,uSoleC,1.-smoothstep(uSole.x-.002,uSole.x,sy));
   diffuseColor.rgb*=1.-.4*exp(-pow((sy-uSole.x)/uSole.y,2.));
   float lx=abs(abs(vBP.x)-.125);float L=step(.03,vBP.z)*step(.07,sy)*step(sy,.2)*(1.-smoothstep(.016,.022,lx))*step(.62,fract(sy*75.+lx*40.));
   diffuseColor.rgb*=1.-.3*L;fdS=L*uSole.z*(1.-smoothstep(.3,.7,fabFw/.004));}
  // (and the folds where the cloth bunches at his bent joints, the hems' rolled lips: operator/clothFolds.js)${CLOTH_FOLD_FRAG('fabFw', 'fdS')}`,
      )
      .replace('#include <opaque_fragment>', '#include <opaque_fragment>\n gl_FragColor.rgb+=fabGl*uGlt.x*(diffuseColor.rgb*.8+vec3(.35));')
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n roughnessFactor=clamp(roughnessFactor*(1.-.55*clW.x)+fabR*(1.-clW.x),.03,1.);')
      // the fabric's relief on the normal (a surface gradient: the pattern's metres to the screen's, Mikkelsen's
      // bump; no tangents needed), flattened when soaked
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
 {vec3 fp1=dFdx(-vViewPosition),fp2=dFdy(-vViewPosition);vec3 r1=cross(fp2,normal),r2=cross(normal,fp1);float fdt=dot(fp1,r1);
  vec2 fg=fabG*(1.-.7*clW.x);vec3 sgv=sign(fdt)*(r1*(fabD1.x*fg.x+fabD1.y*fg.y)+r2*(fabD2.x*fg.x+fabD2.y*fg.y));
  if(abs(fdt)>0.)normal=normalize(abs(fdt)*normal-sgv);}${CLOTH_FOLD_NORMAL}
 // faux fur's rim: where the cloth turns away, the pile's hairs stand above its edge (a soft rim of its own colour,
 // flattened where wet)
 if(uFur.x>0.){float fgv=1.-abs(dot(normal,normalize(vViewPosition)));
  float fr=smoothstep(.5,.95,fgv)*(1.-.85*clW.x)*uFur.z*(.55+.45*clN(vCl.xy/(uFur.y*1.5)+2.1));
  diffuseColor.rgb*=1.+fr;}
 // the glitter (FEAT-408): a sequinned cloth is many small facets, each turned a little of its own way; a fleck glints
 // where the light off that facet reaches the eye (a mirror's highlight, sharp), by the light's way and the view's, so
 // it moves as he turns and as the sun moves; the flecks are fixed in the pattern's metres (no swimming), and fade
 // under ~2 pixels, so far off it is only the cloth's sheen, never a firefly
 fabGl=0.;
 if(uGlt.x>0.){float af=1.-smoothstep(.35,.8,fabFw/uGlt.y);
  vec3 t1=normalize(cross(normal,abs(normal.y)<.9?vec3(0.,1.,0.):vec3(1.,0.,0.)));vec3 t2=cross(normal,t1);
  vec3 H=normalize(uGltSun+normalize(vViewPosition));
  if(af>.001){vec2 cell=floor(vCl.xy/uGlt.y);float h1=clH(cell),h2=clH(cell+19.7),h3=clH(cell+53.1);
   float ta=6.2831853*h2;vec3 nf=normalize(normal+(t1*cos(ta)+t2*sin(ta))*uGlt.z*(.5+.5*h3));
   float gl=pow(max(dot(nf,H),0.),uGlt.w)*(.35+.65*h1);
   // (WP-CLOTHMAT: the tier's and the distance's share of the sequins that glint, uGlt2.x: the rest the satin's sheen)
   fabGl=af*gl*step(clH(cell+87.3),uGlt2.x);}
  // the glitter dust (WP-CLOTHMAT): finer flecks between the sequins, tilted further, sharper, a share of them, close up on
  // the higher tiers (uGlt2.y; clothKinds.json glitter, tiers dust); faded under ~2 pixels as the sequins
  float fd=uGlt.y*uGlt2.z;float ad=(1.-smoothstep(.35,.8,fabFw/fd))*uGlt2.y;
  if(ad>.001){vec2 c2=floor(vCl.xy/fd+7.3);float d1=clH(c2+3.1),d2=clH(c2+41.9);
   float da=6.2831853*d2;vec3 nd=normalize(normal+(t1*cos(da)+t2*sin(da))*uGlt3.x*d1);
   fabGl+=ad*pow(max(dot(nd,H),0.),uGlt3.y)*step(d1,uGlt2.w);}}
 // (the relief under a pixel widens the highlight rather than flickering in streaks: Kaplanyan's specular AA,
 // garments.json specAA)
 {vec3 ndx=dFdx(normal),ndy=dFdy(normal);float kv=min(uSAA.x*(dot(ndx,ndx)+dot(ndy,ndy)),uSAA.y);
  roughnessFactor=min(1.,sqrt(roughnessFactor*roughnessFactor+kv));}
 // a sheer cloth (AAA-4): the light through its weave, less at a grazing angle (open ^ (1 / cos)); wet, it clings and
 // shows more
 if(uOpen.x>0.){float cs=max(uOpen.y,abs(dot(normal,normalize(vViewPosition))));diffuseColor.a*=1.-pow(min(.95,uOpen.x*(1.+.35*clW.x)),1./cs);}`,
      );
  });
  // (the sun's way in view space, as each mesh of it draws: the glitter's flecks glint by it and the view's; the scene's
  // first directional light at any depth: the editor's stage keeps its key in its studio group, WP-MAINFIX)
  if (g.mat === 'glitter') {
    mat.onBeforeRender = (r, scene, cam) => {
      let L = SUN_LIGHT.get(scene);
      if (L === undefined || (L && !L.parent)) L = (SUN_LIGHT.set(scene, scene.getObjectByProperty('isDirectionalLight', true) ?? null).get(scene));
      const p = L ? L.position : SUN_FALLBACK, t = L ? L.target?.position ?? ZERO3 : ZERO3;
      const X = p.x - t.x, Y = p.y - t.y, Z = p.z - t.z;
      const e = cam.matrixWorldInverse.elements, W = U.uGltSun.value;
      W.set(e[0] * X + e[4] * Y + e[8] * Z, e[1] * X + e[5] * Y + e[9] * Z, e[2] * X + e[6] * Y + e[10] * Z).normalize();
    };
  }
  mat.customProgramCacheKey = () => 'cloth-v9';
  // (a copy is a garment's material again, its patch and uniforms its own: the library's clone would drop them)
  mat.clone = () => clothMaterial(g);
  return mat;
}

/** Each weather region's lowest point (m over his soles: sim/bodyWeather.js REGION_GEO), for the water line's weight. */
const WX_LO = REGION_GEO.map((g) => g.lo);
/** The weather's regions (sculptLayers.js WX_REGIONS) a part of the body covers. */
const PART_WX = { torso: [2, 3, 4, 5], neck: [1], head: [0], armL: [6, 8], armR: [7, 9], legL: [12, 14], legR: [13, 15], feet: [16, 17] };

const IDENT = new THREE.Matrix4();
// (the legs' slot under the bare body, which has legs of its own: nothing drawn, with every attribute the figure's
// material reads, aG too: WP-GPUSWITCH5, the WebGPU path's node build warned 'Vertex attribute "aG" not found' for it)
const EMPTY = (() => {
  const g = new THREE.BufferGeometry();
  for (const [k, n] of [['position', 3], ['normal', 3], ['skinIndex', 4], ['skinWeight', 4], ['aId', 1], ['aUV', 2], ['aAO', 1], ['aG', 2]]) g.setAttribute(k, new THREE.BufferAttribute(new Float32Array(0), n));
  g.setIndex([]);
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 0.01);
  return g;
})();
const _v = new THREE.Vector3(), _m = new THREE.Matrix4(), _inv = new THREE.Matrix4(), _hp = new THREE.Vector3();
/** (the anatomical body for whoever wears patterns: loaded once, shared; and its low meshes, for the figure rung) */
let ANAT = null, ANAT_P = null, ANAT_LO = null, ANAT_LO_P = null;
/** A set over another: these keys its own, the rest read from it (WP-FIXPEOPLE). */
const over = (base, own) => Object.create(base, Object.fromEntries(Object.entries(own).map(([k, value]) => [k, { value, writable: true, enumerable: true, configurable: true }])));
/**
 * The garments that make his silhouette (a robe, a coat, a cloak, a hood, a skirt, a tabard, an apron, a smock): past the
 * detail distance (render/people.js level 1) these stay on, baked, over his old painted low meshes, until his bare low
 * body is in; then every garment he wears stays on there, over it (FEAT-262: the painted clothes were another shape and
 * colour, a samurai's wide hakama gone at the switch).
 */
export const LOOSE = new Set(['dress', 'coat', 'cloak', 'hood', 'skirt', 'tabard', 'apron', 'smock']);
/**
 * The bare body sculpted ahead (render/enemies.js: a scene whose people wear clothes by patterns starts it with
 * the soldier's, so the garments are on when the figures come in: PLAN3 ED); → Promise. ready(): whether it is in.
 */
export function prefetchAnat(loadAnat, lod = 'game') {
  if (!ANAT_P && loadAnat) {
    ANAT_P = Promise.resolve(loadAnat({ lod, sync: typeof Worker === 'undefined' })).then((A) => (ANAT = A));
    // (his bare body at the low meshes' spacing too: his far meshes under the same garments, FEAT-262)
    ANAT_LO_P = lod === 'low' ? ANAT_P.then((A) => (ANAT_LO = A)) : Promise.resolve(loadAnat({ lod: 'low', sync: typeof Worker === 'undefined' })).then((A) => (ANAT_LO = A));
  }
  return ANAT_P.then(() => ANAT_LO_P);
}
export const anatReady = () => !!ANAT && !!ANAT_LO;

/**
 * A figure's clothes by patterns (fig.cloth). set(looks.cloth, body), update(dt) each frame (after
 * the pose), seen(camera), dispose(); stats().
 */
export class ClothRig {
  constructor(fig, loadAnat = null) {
    this.fig = fig;
    this.loadAnat = loadAnat;
    this.cloth = null;
    this.items = []; // { g, D, mesh (skinned), liveMesh, sim, mat, wx }
    this.key = '';
    this.mode = 'painted';
    this.eye = null;
    this.force = null; // a fixed distance (the Rig's close-ups, a test)
    this.gloves = false;
    this.kit = 0; // m: how far his carrier is pushed out
    this.on = true; // (the Rig's sculpt mode hides them on its Body tab)
    this.pull = false; // (the Rig's ✋ Pull the cloth: every garment live, close up)
    this.tier = null; // (a fixed rung of the cloth's ladder: the Rig's pull; else the quality's)
    this.grabbed = null;
    this.lateDt = null; // (a frame's live step waiting for his late pose: late)
  }
  /** Every garment live close up, to be pulled at (the Rig), or back to the quality's ladder. */
  setPull(on) {
    on = !!on;
    if (on === this.pull) return this;
    this.letGo();
    this.pull = on;
    this.tier = on ? 2 : null;
    this.force = on ? 0 : null;
    for (const it of this.items) {
      if (it.liveMesh) it.liveMesh.visible = false;
      it.sim = it.cutter ?? (it.D.live.some((x) => x > 0) || (on && !it.g.shell) ? null : false);
      it.simOn = false;
      it.ease = null;
    }
    this.mode = null;
    return this;
  }
  /**
   * Whether a cloth of his on his head that hides his hair is drawn now (FEAT-361, WP-PIRATEKIT: the bandana; garments.json
   * headCloth.hidesHair): operator/rig.js leaves his scalp's hair out while it is (operator/kitGear.js clothHair).
   */
  get hidesHair() {
    if (!this.on || !this.bare) return false;
    // (by the mode it is drawn in, not by which of its two meshes shows this frame: a refit (his ICT head in, a new
    // build) drops the live mesh and the plain one is still hidden till the next step, and the hair came back for that
    // frame (its level of detail looked at afresh); WP-PIRATEKIT2. Far off ('far', 'painted') it is not drawn: his hair)
    const drawn = this.mode === 'baked' || this.mode === 'live';
    return this.items.some((it) => HIDES_HAIR.has(it.g.t) && (drawn || it.mesh.visible || !!it.liveMesh?.visible));
  }
  /** The live cloth nearest a world ray (o, d: [x, y, z], d unit) → a handle { it, v, t } or null. */
  grab(o, d, r = 0.06) {
    let best = null;
    for (const it of this.items) {
      if (!it.sim || !it.liveMesh?.visible) continue;
      const h = it.sim.nearest(o, d, r);
      if (h && (!best || h.t < best.t)) best = { it, v: h.v, t: h.t };
    }
    if (best) {
      const P = best.it.sim.pos;
      best.it.sim.hold(best.v, [P[best.v * 3], P[best.v * 3 + 1], P[best.v * 3 + 2]]);
      this.grabbed = best;
    }
    return best;
  }
  /** The held cloth to p (world). */
  drag(p, h = this.grabbed) {
    h?.it.sim?.hold(h.v, p);
  }
  /** Let go of what is held. */
  letGo() {
    const h = this.grabbed;
    this.grabbed = null;
    h?.it.sim?.release?.(h.v);
  }
  /** His clothes (normalized) on his build (his body's layers): drapes taken or made, meshes made. */
  set(cloth, B = null) {
    const C = normalizeCloth(cloth);
    const L = B?.layers ?? this.fig.flesh?.B?.layers ?? null;
    const armour = !!this.fig.armour && !!this.fig.lod?.find(([m, k]) => k === 'carrier' && m.visible);
    // (a fastening's kind is not in the drape's key, the pattern being the same for a zip and buttons: FEAT-409)
    const key = C ? clothKey(C) + '|' + (L ? layersKey(L) : 'avg') + (armour ? '|kit' : '') + '|' + JSON.stringify(C.g.map((g) => [g.col, g.col2, g.print, ...(g.fasten ? [g.fasten] : [])])) : '';
    if (key === this.key) return this;
    this.clear();
    this.key = key;
    this.cloth = C;
    this.waitDrape = false;
    if (!C) {
      this.bareOff();
      return this;
    }
    const gs = layered(C);
    this.gloves = gs.some((g) => g.shell === 'hands');
    // (made in a worker: his old painted clothes till then, then set again if he still wants these)
    const V = drapesFor(C, L, armour, () => {
      if (this.key !== key || this.items.length) return;
      this.key = '';
      this.set(C, B);
    });
    if (!V) {
      this.bareOff();
      this.waitDrape = true;
      return this;
    }
    this.waitDrape = false;
    this.kit = armour ? Math.max(0, kitCap(gs) - 0.008) : 0;
    gs.forEach((g, i) => {
      const D = V.D[i];
      if (!D) return;
      let geo = V.geo.get(i);
      if (!geo) V.geo.set(i, (geo = drapeGeometry(D, this.fig.skel)));
      const mat = clothMaterial(g);
      const m = new THREE.SkinnedMesh(geo, mat);
      m.frustumCulled = false;
      m.castShadow = m.receiveShadow = true;
      // (its shadow skinned as it is drawn: operator/dqSkin.js, WP-DQGPU)
      dqShadow(m);
      m.userData.cloth = g.t;
      m.name = 'cloth:' + g.t;
      this.person()?.add(m);
      m.bind(this.fig.skel, IDENT);
      const parts = new Set(g.shell ? ['feet'] : g.panels.map((p) => p.part));
      const wx = [...new Set([...parts].flatMap((p) => PART_WX[p] ?? []))];
      this.items.push({ g, D, i, mesh: m, liveMesh: null, sim: D.live.some((x) => x > 0) || (this.pull && !g.shell) ? null : false, mat, wx });
    });
    this.V = V;
    this.fitOn = null;
    this.bandNow();
    this.coverNow();
    this.bareOn();
    this.mode = null;
    this.update(0);
    return this;
  }
  person() {
    return this.fig.lod?.find(([, k, i]) => k === 'person' && i === 0)?.[0]?.parent ?? null;
  }
  /** The bare body under his clothes (once it is made: until then his old ones). */
  bareOn() {
    const fig = this.fig;
    if (!this.items.length) return;
    if (!ANAT) {
      if (!ANAT_P && this.loadAnat) prefetchAnat(this.loadAnat, fig.A?.lod ?? 'game');
      ANAT_P?.then(() => this.items.length && this.bareOn());
      return;
    }
    if (!ANAT_LO) ANAT_LO_P?.then(() => this.items.length && this.bare && !fig.A.lo?.clothLo && this.bareOn());
    const A0 = fig.A.clothBase ?? fig.A;
    // far, his low meshes: his bare low body under the same garments (FEAT-262: one figure at every rung); till it is in,
    // his old painted ones with the loose garments over them (update)
    // (over his own set, not a copy of its own keys: a set with his bare head or body (rig.js setBare) holds only those
    // and the rest by its prototype, his weapons' and kit's meshes; WP-FIXPEOPLE)
    const lo = A0.lo && ANAT_LO ? over(A0.lo, { person: [ANAT_LO[0], EMPTY, ANAT_LO[2], this.gloves ? A0.lo.person[3] : ANAT_LO[3]], clothLo: true }) : A0.lo;
    fig.A = over(A0, { person: [ANAT[0], EMPTY, ANAT[2], this.gloves ? A0.person[3] : ANAT[3]], lo, clothBase: A0 });
    paintedOn(fig, false);
    this.retake();
  }
  bareOff() {
    const fig = this.fig;
    if (!fig.A?.clothBase) return;
    unfitKit(fig);
    unfitHair(fig);
    this.kitKey = this.hairKey = null;
    // (his kit fitted again to the body he is drawn with now: operator/kitFit.js kitBare)
    fig.kitBareKey = null;
    fig.A = fig.A.clothBase;
    paintedOn(fig, true);
    this.retake();
  }
  /** His meshes taken again from fig.A (the bare body or his old one), his flesh baked on them. */
  retake() {
    const fig = this.fig;
    const src = fig.detail || !fig.A.lo ? fig.A : fig.A.lo;
    // (not while the Rig's sculpt mode has his live meshes: it puts fig.A's back when it closes)
    if (!fig.fleshLive) for (const [m, k, i] of fig.lod ?? []) if (k === 'person') m.geometry = i < 0 ? src[k] : src[k][i];
    if (fig.flesh && fig.flesh.key !== 'live') {
      const B = fig.flesh.B;
      fig.flesh = null;
      fleshFigure(fig, B);
    }
    fig.hair?.rebuild?.();
    this.carrier(true);
    this.fit();
    this.mode = null;
  }
  /**
   * His garments fitted to the body he is drawn with now (AAA-9: fittedFor): when he is bare under them and near
   * (his bake of the bare body), again whenever that mesh changes (his build's bake in, his sculpt closed, a new
   * build); in the Rig's sculpt mode to his live copy, once a stroke or a slider has rested a moment (its
   * positions' version the key); not a garment a blade has cut.
   */
  fit() {
    const fig = this.fig;
    if (!this.V || !this.items.length || !this.bare || !fig.detail || !ANAT) return;
    let geo = fig.lod?.find(([, k, i]) => k === 'person' && i === 0)?.[0]?.geometry;
    if (!geo?.index) return;
    // (close up his meshes are skinned to his digits' bones as well (operator/figureDetail.js): the same positions, the
    // bare body's; fitted to that, else never again once he came near, nor with his ICT head's neck: FEAT-353)
    if (geo !== ANAT[0] && geo.attributes.position === ANAT[0].attributes.position) geo = ANAT[0];
    let stamp = '';
    const live = fig.fleshLive && [...fig.fleshLive.values()].includes(geo);
    if (live) {
      if (geo.attributes.position.count !== ANAT[0].attributes.position.count) return; // (his clothed meshes sculpted: no bare body to fit to)
      const p = geo.attributes.position;
      if (!ATTR_ID.has(p)) ATTR_ID.set(p, ++ATTR_N);
      stamp = `|${ATTR_ID.get(p)}.${p.version}`;
      const now = performance.now();
      if (stamp !== this.liveStamp) (this.liveStamp = stamp), (this.liveAt = now);
      if (now - this.liveAt < 300) return;
    } else if (!(geo === ANAT[0] || geo.userData?.fleshOf === ANAT[0])) return;
    // (his ICT head's neck in the body he is fitted to, when it shows: FEAT-353)
    const R = fig.ictOn ? fig.ictHead?.rest ?? fig.ictNear ?? null : null;
    // (and his whole ICT head when he wears a cloth on it: the bandana fitted to it, FEAT-361 WP-PIRATEKIT)
    const fitGeo = R ? bodyWithNeck(geo, R, this.items.some((it) => it.g.panels?.some((p) => p.part === 'head'))) : geo;
    if (geo === this.fitOn && fitGeo === this.fitGeo && fig.body === this.fitBody && stamp === (this.fitStamp ?? '')) return;
    this.fitOn = geo;
    this.fitGeo = fitGeo;
    this.fitStamp = stamp;
    if (fig.body !== this.fitBody) (this.fitBody = fig.body), (this.maps = bodyMaps(fig.body));
    const F = fittedFor(this.V, fitGeo, fig.skel, this.maps, stamp);
    let refit = false;
    for (const it of this.items) {
      const D = F.D[it.i];
      if (!D || D === it.D || it.cutter) continue;
      let g = F.geo.get(it.i);
      if (!g) F.geo.set(it.i, (g = drapeGeometry(D, fig.skel)));
      it.D = D;
      it.mesh.geometry = g;
      refit = true;
      // (its live cloth made again from the fitted drape, its plain mesh's attributes the fitted geometry's)
      if (it.sim) it.sim = null;
      it.ease = null;
      if (it.liveMesh) {
        it.liveMesh.parent?.remove(it.liveMesh);
        it.liveMesh.geometry.dispose();
        it.liveMesh = null;
      }
    }
    if (refit) this.coverNow(), this.bandNow(), (this.kitKey = null);
  }
  /**
   * His kit fitted to his body as drawn and his garments (operator/kitFit.js, FEAT-257): whenever his garments are
   * fitted again or the pieces he wears change (looked at every kitFit.every frames while he is near and bare).
   */
  kitNow() {
    const fig = this.fig;
    if (!this.bare || !fig.detail || !this.fitOn) return;
    if (this.kitKey != null && (this.kitTick = (this.kitTick ?? 0) + 1) % KIT_FIT_RULES.every) return;
    const body = fig.lod?.find(([, k, i]) => k === 'person' && i === 0)?.[0];
    if (!body) return;
    const surf = [body, ...this.items.map((it) => it.mesh)];
    // (his ICT head is his mesh fig.ictMesh: WP-FIT5, this read fig.ictHead.mesh, which there is none of; kitFit.js takes of
    // it only what is skinned to his neck and head, kitFit.json ictBones: the foot of its neck lies inside his chest, and a
    // necklace's chain nearest it there was read as outside him)
    const ict = fig.ictOn ? fig.ictMesh : null;
    if (ict?.visible) surf.push(ict);
    this.hairNow();
    const pieces = kitPieces(fig, surf);
    const key = pieces.map((m) => m.id).join(',') + '|' + surf.map((m) => m.geometry.id).join(',');
    if (key === this.kitKey) return;
    this.kitKey = key;
    this.kitFit = fitKit(fig, surf, pieces);
  }
  /**
   * His hanging hair and long beard laid on his garments as drawn (operator/kitFit.js fitHair, WP-FIT5): at the rungs
   * up to kitFit.json hair.rung, whenever his garments are fitted again or his hair's meshes change.
   */
  hairNow() {
    const fig = this.fig;
    if ((fig.rung ?? 0) > HAIR_FIT.rung) return;
    const garments = this.items.filter((it) => it.mesh.visible).map((it) => it.mesh);
    const hair = hairPieces(fig);
    // (a fitted mesh keyed by the geometry it was fitted from: its own is the fit's)
    const src = (m) => (m.userData.hairFit?.geo === m.geometry ? m.userData.hairFit.src ?? m.geometry : m.geometry);
    const key = hair.map((m) => m.id + ':' + src(m).id).join(',') + '|' + garments.map((m) => m.geometry.id).join(',');
    if (key === this.hairKey) return;
    this.hairKey = key;
    this.hairFit = fitHair(fig, garments, hair);
  }
  /** The tight band among his garments (sim/softSkin.js bandOf: FEAT-24), pressed into his flesh by operator/rig.js pressStep. */
  bandNow() {
    this.band = bandOf(this.items.map((it) => it.g), this.items.map((it) => it.D));
  }
  /**
   * Whether his garments follow the jiggle under them now (FEAT-24): 0 not (not fitted to his bare body, hidden), 'live'
   * where a garment is simulated close up (its plain mesh does not), else 1.
   */
  get follows() {
    if (!this.on || !this.items.length || !this.bare || !this.fitOn) return 0;
    return this.items.some((it) => it.liveMesh?.visible) ? 'live' : 1;
  }
  /** What his garments cover of his bare skin (skinCover), from their drapes as they are now: not one a blade has cut. */
  coverNow() {
    this.cover = this.items.length ? coverOfDrapes(this.items.filter((it) => !it.cutter).map((it) => ({ g: it.g, D: it.D })), { ...COVER, join: GARMENTS.skinMask }) : null;
    this.coverKey = null;
  }
  /** His skin's cover on his material (the shader's uSkC), when it changed. */
  coverSet() {
    const U = this.fig.mat?.userData;
    if (!U?.uSkinCover) return;
    const C = skinCover(this.fig);
    const key = C ? C : null;
    if (key === this.coverKey && U.uSkinCover2.value.w === (C ? 1 : 0)) return;
    this.coverKey = key;
    if (!C) return U.uSkinCover2.value.set(0, 0, 0, 0);
    U.uSkinCover.value.set(C.legs[0], C.legs[1], C.arms[0], C.arms[1]);
    U.uSkinCover2.value.set(C.trunk[0], C.trunk[1], C.feet, 1);
  }
  /**
   * Whether his garments are still coming (FEAT-313: shown only once dressed, render/enemies.js through
   * operator/dressing.js): their drapes in a worker, or his bare body under them being made (his old painted clothes
   * meanwhile, then the garments: piece by piece in view).
   */
  get dressing() {
    if (!this.on) return false;
    return !!this.waitDrape || (this.items.length > 0 && !this.bare && !ANAT && !!ANAT_P);
  }
  /** Whether he is drawn bare under his garments now. */
  get bare() {
    return !!this.fig.A?.clothBase;
  }
  /** His carrier pushed out round his torso (and his pack back) by what he wears under it. */
  carrier(force = false) {
    const fig = this.fig;
    const c = fig.lod?.find(([, k]) => k === 'carrier')?.[0];
    // (a carrier worn as a library object is a group, not one mesh: nothing of its own to push out)
    if (!c?.geometry) return;
    // (near, and far over his bare low body under the same garments)
    const want = this.bare && this.on && (fig.detail || fig.A?.lo?.clothLo) ? this.kit : 0;
    const base = c.geometry.userData.clothBase ?? c.geometry;
    if (!force && (c.geometry.userData.clothKit ?? 0) === want && (c.geometry.userData.clothBase ?? c.geometry) === base) return;
    c.geometry = want > 0 ? inflated(base, want) : base;
    const pack = fig.parts?.pack;
    if (pack) {
      pack.userData.clothZ ??= pack.position.z;
      pack.position.z = pack.userData.clothZ - want;
    }
  }
  clear() {
    this.grabbed = null;
    clothKindsClear(this);
    fastenClear(this);
    for (const it of this.items) {
      it.mesh.parent?.remove(it.mesh);
      it.liveMesh?.parent?.remove(it.liveMesh);
      it.liveMesh?.geometry.dispose();
      it.mat.dispose();
    }
    this.items = [];
    this.cloth = null;
    this.cover = null;
    this.band = null;
    this.coverSet();
  }
  dispose() {
    this.clear();
    this.key = '';
    this.kit = 0;
    this.bareOff();
    this.carrier(true);
  }
  seen(cam) {
    (this.eye ??= new THREE.Vector3()).setFromMatrixPosition(cam.matrixWorld);
  }
  distance() {
    if (this.force != null) return this.force;
    const b = this.fig.bones?.chest;
    if (!b) return 0;
    b.getWorldPosition(_hp);
    if (this.eye) return LOD.equivalentDistance ? LOD.equivalentDistance(_hp.distanceTo(this.eye)) : _hp.distanceTo(this.eye);
    if (LOD.cam) return Math.hypot(_hp.x - LOD.cam[0], _hp.y - LOD.cam[1], _hp.z - LOD.cam[2]);
    return 0;
  }
  /** Each frame: painted (far), baked or live; the live cloth stepped; the weather on each garment. */
  update(dt) {
    if (!this.items.length) return;
    const fig = this.fig;
    const bare = this.bare;
    // (posed late last frame (a ragdoll) but nothing came for its step: let go of him; his cloth steps here again)
    if (this.lateDt != null) (fig.lateBones = false), (this.lateDt = null);
    // (his meshes put back by someone else while he is bare (the sculpt mode closing, a bake): taken again)
    if (bare && fig.detail && !fig.fleshLive) {
      const legs = (this.legs ??= fig.lod?.find(([, k, i]) => k === 'person' && i === 1)?.[0]);
      // (his flesh bake of it is his too: an aged or built body draws each mesh as its bake, userData.fleshOf its base;
      // FEAT-468 WP-AGEBIND: compared raw, every aged bare figure took his meshes again every frame)
      if (legs && (legs.geometry?.userData?.fleshOf ?? legs.geometry) !== fig.A.person[1]) this.retake();
      else this.fit();
    } else if (bare && fig.detail) this.fit();
    if (bare && fig.detail) this.kitNow();
    // not yet bare: his old painted clothes, no garments; far (his low meshes, render/people.js level 1): the painted
    // clothes and his loose garments baked over them ('far': a robe stays a robe, it was the outfit's low-poly cone)
    // (capped by his rung of the ladder, render/people.js rungAllows: simulated at the close rung only, skinned past it)
    const dist = this.distance();
    const L = clothLod(this.tier ?? Math.min(LIVE.cloth ?? 1, fig.rungAllows?.cloth ?? 3), dist, LIVE.clothNear ?? 4);
    const loBare = !!fig.A?.lo?.clothLo;
    const mode = !bare || !this.on ? 'painted' : !fig.detail ? (loBare || this.items.some((it) => LOOSE.has(it.g.t)) ? 'far' : 'painted') : L.mode;
    this.loBare = loBare;
    if (mode !== this.mode) {
      this.mode = mode;
      for (const it of this.items) {
        it.mesh.castShadow = mode !== 'far'; // (far off: the painted body's shadow is his, the robe's skirt a draw more for little)
        // (simulated a moment ago and baked now, on the same body (the near rung): eased back onto the drape over
        // CLOTH_EASE.out, not snapped; FEAT-262. Live again meanwhile: it goes on from where it is drawn)
        if (mode === 'baked' && it.simOn && it.liveMesh?.visible && CLOTH_EASE.out > 0) {
          if (it.ease == null) this.easeFrom(it);
          continue;
        }
        if (mode === 'live' && it.ease != null && it.liveMesh?.visible) continue;
        it.ease = null;
        it.mesh.visible = mode === 'baked' || (mode === 'far' && (loBare || LOOSE.has(it.g.t))) || (mode === 'live' && !it.liveMesh?.visible);
        if (it.liveMesh) it.liveMesh.visible = false;
        if (mode !== 'live' && it.simOn) it.simOn = false;
      }
      this.carrier();
    }
    // (his skin cut away under what covers it all round: FEAT-257)
    this.coverSet();
    // (the jiggle and the press his skin moves by, the figure's own arrays: his garments on it follow them; FEAT-24)
    const FU = fig.mat?.userData;
    if (FU?.uJig) for (const it of this.items) {
      const C = it.mat.userData.cloth;
      C.uJig.value = FU.uJig.value;
      if (FU.uPress) C.uPress.value = FU.uPress.value;
    }
    // (FEAT-494, WP-GARMENTS2: the folds' depths by his joints' bends now, one array for all his garments, and the quality's
    // share; operator/clothFolds.js. Not while nothing of them is drawn)
    if (this.mode !== 'painted') this.foldsNow();
    const W = fig.mat?.userData?.uWx?.value, WE = fig.mat?.userData?.uWxE?.value;
    for (const it of this.items) {
      // the weather over the regions it covers (the most of each: its weight and cling), and his masks
      // themselves read per region of each point (the figure's own arrays: nothing copied)
      if (W) {
        let wet = 0, snow = 0;
        for (const r of it.wx) (wet = Math.max(wet, W[r * 4])), (snow = Math.max(snow, W[r * 4 + 2]));
        // (wading: the water line over what it covers)
        if (WE && WE[5] > 0) for (const r of it.wx) if (WX_LO[r] < WE[4]) wet = Math.max(wet, WE[5] * Math.min(1, (WE[4] - WX_LO[r]) / 0.3));
        const C = it.mat.userData.cloth;
        C.uWx.value.set(wet, snow, 1);
        C.uWxR.value = W;
        if (WE) C.uWxE.value = WE;
        if (fig.mat.userData.uWxS) C.uWxS.value = fig.mat.userData.uWxS.value;
        // (close up, his trace map's wet over what it covers: operator/traceFig.js stepTraces)
        it.wet = Math.max(wet, it.traceWet ?? 0);
      }
    }
    // the cloths beyond the weaves by the tier and his distance (FEAT-408, WP-CLOTHMAT: the glitter's sequins and dust, the
    // piles' shells; operator/clothPile.js)
    clothKindsFrame(this, dist, LIVE.name);
    // the live cloth and what is easing back onto the drape, stepped on his bones as they are now; where something
    // poses him after his update (a ragdoll: operator/ragdoll.js applyBones), on those (late), not on his clip's
    if (dt > 0) {
      if (fig.lateBones) (this.lateDt = dt), (this.lateL = L);
      else this.step(dt, L);
    }
    // (its fastenings and pockets by the rung for his distance, on the cloth as it was just stepped: FEAT-409,
    // operator/clothFasten.js; again after a late step)
    this.fastenDist = dist;
    // (WP-CLOTHCOST: where the step waits for late(), placed there once, on the cloth as stepped; not here as well)
    if (this.lateDt == null) fastenFrame(this, dist, LIVE.name);
  }
  /**
   * The folds' depths by his joints' bends now (operator/clothFolds.js jointBends: eight numbers from his bones' places)
   * into his garments' uFoldA and uFoldB, and the quality's share (folds.tiers) into their uFoldK.w.
   */
  foldsNow() {
    const fig = this.fig, B = fig.bones;
    const F = (this.foldD ??= new Float32Array(8));
    if (B) {
      const at = (this.foldAt ??= {});
      jointBends((n) => {
        const b = B[n];
        if (!b) return null;
        const e = b.matrixWorld.elements;
        const p = (at[n] ??= [0, 0, 0]);
        p[0] = e[12];
        p[1] = e[13];
        p[2] = e[14];
        return p;
      }, F);
    } else F.fill(0);
    const k = tierFolds(LIVE.name);
    for (const it of this.items) {
      const C = it.mat.userData.cloth;
      if (!C?.uFoldA) continue;
      C.uFoldA.value.set(F[0], F[1], F[2], F[3]);
      C.uFoldB.value.set(F[4], F[5], F[6], F[7]);
      C.uFoldK.value.w = k;
    }
    return F;
  }
  /** His live cloth for dt (L: clothLod's): the garments simulated now stepped, those easing back onto the drape eased. */
  step(dt, L) {
    for (const it of this.items) {
      if (this.mode === 'live' && it.sim !== false) this.stepLive(it, dt, L);
      else if (it.ease != null) this.easeStep(it, dt);
    }
  }
  /**
   * Posed again after his update (a ragdoll laid his bones on the ground: operator/ragdoll.js applyBones): his live
   * cloth stepped now, on these bones, not on the clip's under them (a dead man's cloak floated where his clip
   * stood him: FEAT-262). Until a frame comes with no late pose, his cloth waits for it each frame.
   */
  late() {
    this.fig.lateBones = true;
    const dt = this.lateDt;
    if (dt == null) return;
    this.lateDt = null;
    this.step(dt, this.lateL);
    fastenFrame(this, this.fastenDist ?? 0, LIVE.name);
  }
  /** Where his skin carries each vertex of a garment now (world, into it.skinned): his programs' skinning (operator/dqSkin.js skinVertexAt). */
  skinNow(it) {
    const fig = this.fig, D = it.D;
    if (!it.skinned || it.skinned.length !== D.n * 3) it.skinned = new Float32Array(D.n * 3);
    fig.skel.update();
    const bm = fig.skel.boneMatrices;
    const S = it.skinned, P = D.pos, si = it.mesh.geometry.attributes.skinIndex.array, sw = D.sw, na = it.mesh.geometry.attributes.normal?.array;
    for (let i = 0; i < D.n; i++) skinVertexAt(bm, si, sw, P, na, i, S);
    return S;
  }
  /** A garment's live mesh drawn at pos (world). */
  drawLive(it, pos) {
    const m = it.liveMesh, D = it.D;
    _inv.copy(m.parent.matrixWorld).invert();
    const pa = m.geometry.attributes.position;
    const e = _inv.elements;
    for (let i = 0; i < D.n; i++) {
      const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2];
      pa.array[i * 3] = e[0] * x + e[4] * y + e[8] * z + e[12];
      pa.array[i * 3 + 1] = e[1] * x + e[5] * y + e[9] * z + e[13];
      pa.array[i * 3 + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
    }
    pa.needsUpdate = true;
    m.geometry.computeVertexNormals();
    m.matrix.identity();
    m.updateMatrixWorld(true);
    m.visible = true;
    it.mesh.visible = false;
  }
  /** Easing back onto the drape begins: how far the cloth stands off where his skin carried it at its last step. */
  easeFrom(it) {
    const P = it.sim.pos, S = it.skinned;
    it.easeOff = Float32Array.from(P, (v, i) => v - S[i]);
    it.ease = 0;
  }
  /** One step of a garment easing back onto the drape: his skin's place now plus what is left of its offset. */
  easeStep(it, dt) {
    const S = this.skinNow(it), O = it.easeOff;
    it.ease = Math.min(1, it.ease + dt / CLOTH_EASE.out);
    const k = 1 - it.ease * it.ease * (3 - 2 * it.ease);
    const E = (it.eased ??= new Float32Array(it.D.n * 3));
    for (let i = 0; i < E.length; i++) E[i] = S[i] + O[i] * k;
    this.drawLive(it, E);
    if (it.ease >= 1) {
      it.ease = null;
      it.liveMesh.visible = false;
      it.mesh.visible = this.mode === 'baked';
      it.simOn = false;
    }
  }
  /** A garment's live cloth for this frame: its skinned place on the CPU, the simulation, drawn by its plain mesh. */
  stepLive(it, dt, L) {
    const fig = this.fig;
    const D = it.D;
    if (!it.sim) it.sim = it.cutter ?? new LiveCloth(D, { all: this.pull && !it.g.shell }); // (one that a blade has already been through: sim/clothCut.js)
    if (!it.liveMesh) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(D.n * 3), 3));
      g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(D.n * 3), 3));
      g.setAttribute('aCl', it.mesh.geometry.attributes.aCl);
      if (it.mesh.geometry.attributes.aSeam) g.setAttribute('aSeam', it.mesh.geometry.attributes.aSeam);
      // (its strain its own: the wrinkles as it is simulated now, liveStrain)
      if (it.mesh.geometry.attributes.aStr) g.setAttribute('aStr', new THREE.BufferAttribute(Float32Array.from(it.mesh.geometry.attributes.aStr.array), 3));
      // (the weather read by the bind pose's place and region, as the baked drape's)
      if (it.mesh.geometry.attributes.aWxR) g.setAttribute('aWxR', it.mesh.geometry.attributes.aWxR);
      if (it.mesh.geometry.attributes.aBind) g.setAttribute('aBind', it.mesh.geometry.attributes.aBind);
      // (its folds and hems as the baked drape's: FEAT-494, WP-GARMENTS2)
      for (const k of ['aFold', 'aHem']) if (it.mesh.geometry.attributes[k]) g.setAttribute(k, it.mesh.geometry.attributes[k]);
      g.setIndex(it.mesh.geometry.index); // (the drape's, or what a blade left of it: applyClothCuts)
      const m = new THREE.Mesh(g, it.mat);
      m.frustumCulled = false;
      m.castShadow = m.receiveShadow = true;
      m.userData.cloth = it.g.t;
      m.matrixAutoUpdate = false;
      it.mesh.parent.add(m);
      it.liveMesh = m;
    }
    // his skin's place for every vertex (world): the skinned mesh's own sum
    const S = this.skinNow(it);
    const bm = fig.skel.boneMatrices;
    // (come live from the baked drape: from where the drape is on him as he is posed now, not from where it was last
    // simulated (he stood there, then: a dead man's cloak floated over him); from where it is drawn, if it was easing
    // back onto the drape. FEAT-262)
    if (!it.simOn) it.sim.reset(S);
    else if (it.ease != null) it.sim.reset(it.eased);
    it.ease = null;
    // his limbs' capsules where they are now (the bind pose's through the bones' matrices)
    const caps = (this.caps ??= bodyCapsules(fig.flesh?.B?.layers ?? null).map((c) => ({ ...c, bi: fig.skel.bones.findIndex((b) => b.name === c.bone), A: c.a, B: c.b, a: [0, 0, 0], b: [0, 0, 0] })));
    for (const c of caps) {
      if (c.bi < 0) continue;
      _m.fromArray(bm, c.bi * 16);
      _v.fromArray(c.A).applyMatrix4(_m).toArray(c.a);
      _v.fromArray(c.B).applyMatrix4(_m).toArray(c.b);
    }
    // (the wind at him: his own (render/bodyWeatherFx.js, sheltered or gusting where he is), else the view's)
    const Wd = fig.windLocal ?? FUR_WIND.value;
    // (lying where a ragdoll laid him: the ground under him a floor his cloth spreads on)
    // (standing where a floor is known (the bench: clothFloor, world y): a gown to the floor pools on it, not through it; WP-GOWN3)
    const floor = fig.lateBones && fig.group ? fig.group.getWorldPosition(_hp).y - CLOTH_EASE.floor : fig.clothFloor;
    const pos = it.sim.step(dt, S, caps, [Wd.x, Wd.y, Wd.z, Wd.w], { iters: L.iters, sub: L.sub, mat: CLOTH_MATERIALS[it.g.mat], wet: it.wet ?? 0, floor, press: floor + CLOTH_EASE.press });
    // into the mesh's space (its parent's), its normals
    this.drawLive(it, pos);
    liveStrain(it, pos, dt);
    it.simOn = true;
  }
  /** What is drawn now: { mode, garments, live (simulated garments), verts, bare }. */
  stats() {
    return {
      mode: this.mode,
      garments: this.items.length,
      live: this.items.filter((it) => it.liveMesh?.visible).length,
      verts: this.items.reduce((s, it) => s + it.D.n, 0),
      bare: this.bare,
      kit: this.kit,
    };
  }
}

/**
 * The wrinkles of a simulated garment as it lies now (AAA-4): its strain (sim/clothDrape.js clothStrain) from the
 * simulated places, every garments.json wrinkle.liveEvery s (a few thousand triangles: well under a millisecond).
 */
export function liveStrain(it, pos, dt) {
  const A = it.liveMesh?.geometry?.attributes?.aStr;
  if (!A || !pos) return false;
  it.strainT = (it.strainT ?? Infinity) + dt;
  if (it.strainT < GARMENTS.wrinkle.liveEvery) return false;
  it.strainT = 0;
  const idx = it.liveMesh.geometry.index?.array ?? it.D.idx;
  A.array.set(clothStrain({ n: it.D.n, uv: it.D.uv, idx, pos }, GARMENTS.wrinkle));
  A.needsUpdate = true;
  return true;
}

/**
 * Whether a figure is dressed as he will be drawn (the look bench waits for it before its shot, ui/lookBench.js): no
 * garments by pattern (or put away: the sculpt mode's Body tab), or all of them in (their drapes made, his bare body
 * under them, fitted) and drawn, not his old painted clothes meanwhile, their fabrics' scans loaded. A Rig close-up
 * taken while the drapes were still in the worker showed his painted outfit, no garment (the rig-garment shot).
 */
export function dressedNow(fig) {
  const C = fig?.cloth;
  if (!C || !C.on || !C.cloth) return true;
  if (C.dressing || !C.items.length || !C.bare || !C.mode || C.mode === 'painted') return false;
  if (scansLoading > 0) return false;
  return C.items.some((it) => it.mesh.visible || it.liveMesh?.visible);
}

/** A carrier's geometry pushed out from his torso's axis by k (m), cached per base. */
const INFL = new WeakMap();
function inflated(base, k) {
  let M = INFL.get(base);
  if (!M) INFL.set(base, (M = new Map()));
  const kk = Math.round(k * 1000);
  if (M.has(kk)) return M.get(kk);
  const g = new THREE.BufferGeometry();
  for (const [n, a] of Object.entries(base.attributes)) if (n !== 'position') g.setAttribute(n, a);
  const P = base.attributes.position.array.slice();
  for (let i = 0; i < P.length; i += 3) {
    const x = P[i], z = P[i + 2] + 0.005;
    const r = Math.hypot(x, z) || 1;
    P[i] += (x / r) * (kk / 1000);
    P[i + 2] += (z / r) * (kk / 1000);
  }
  g.setAttribute('position', new THREE.BufferAttribute(P, 3));
  g.setIndex(base.index);
  g.boundingSphere = base.boundingSphere?.clone() ?? null;
  g.userData = { ...base.userData, clothBase: base, clothKit: kk / 1000 };
  M.set(kk, g);
  return g;
}

/**
 * His clothes by patterns from his looks (fig.cloth): null when he has none (his old painted clothes,
 * as ever). loadAnat: operator/rig.js loadAnatAssets (the bare body under them).
 */
export function attachCloth(fig, looks, loadAnat = null) {
  const C = normalizeCloth(looks?.cloth ?? null);
  if (!C || !fig.skel) {
    fig.cloth?.dispose();
    fig.cloth = null;
    return null;
  }
  const R = fig.cloth ?? new ClothRig(fig, loadAnat);
  R.loadAnat ??= loadAnat;
  R.set(C, fig.flesh?.B ?? null);
  fig.cloth = R;
  const body = fig.lod?.find(([, k, i]) => k === 'person' && i === 0)?.[0];
  if (body && !body.userData.clothHook) {
    const prev = body.onBeforeRender;
    body.onBeforeRender = function (r, s, cam, ...rest) {
      prev?.call(this, r, s, cam, ...rest);
      fig.cloth?.seen(cam);
    };
    body.userData.clothHook = true;
  }
  return R;
}

/** (single pieces draped once per design: a period outfit's apron or skirt, a knight's tabard) */
const PIECES = new Map();
/**
 * A garment draped on its own and skinned on this figure (a SkinnedMesh with its material), over
 * whatever the figure wears (opts.off: m out from the bare skin; opts.extra: p → distance of what it
 * hangs over, a breastplate).
 */
export function drapedPiece(fig, g, opts = {}) {
  const key = garmentKey(g) + '|' + (opts.off ?? '') + '|' + (opts.tag ?? '');
  let D = PIECES.get(key);
  if (!D) PIECES.set(key, (D = drapeGarment(g, { off: opts.off, extra: opts.extra, h: opts.h ?? 0.03, steps: opts.steps ?? 60 })));
  if (!fig.skel) {
    // (a figure with no skeleton: a stand-in of the tests; the drape as it hangs, on his hips)
    const g2 = new THREE.BufferGeometry();
    g2.setAttribute('position', new THREE.BufferAttribute(D.pos, 3));
    g2.setIndex(new THREE.BufferAttribute(D.idx, 1));
    const m = new THREE.Mesh(g2, clothMaterial(g));
    m.userData.cloth = g.t;
    (fig.bones?.hips ?? fig.group)?.add(m);
    return m;
  }
  // (every operator figure has the same bones in the same order: one geometry per piece)
  const geo = (D.geo ??= drapeGeometry(D, fig.skel));
  const m = new THREE.SkinnedMesh(geo, clothMaterial(g));
  m.frustumCulled = false;
  m.castShadow = m.receiveShadow = true;
  dqShadow(m);
  m.userData.cloth = g.t;
  m.name = 'cloth:' + g.t;
  (fig.group.children.find((c) => c.name === 'person') ?? fig.group).add(m);
  m.bind(fig.skel, IDENT);
  return m;
}

/** A geometry of its own for a mesh whose garment has been cut: the drape's attributes shared, its own index (the triangles left). */
function cutGeometry(geo, index) {
  const g = new THREE.BufferGeometry();
  for (const [k, a] of Object.entries(geo.attributes)) g.setAttribute(k, a);
  g.setIndex(index);
  g.boundingSphere = geo.boundingSphere;
  g.boundingBox = geo.boundingBox;
  g.userData.drape = geo.userData.drape;
  g.userData.cut = true;
  return g;
}
/**
 * The blade strokes that landed on a man taken into his clothes (PLAN3 EX; e.clothCuts: strokes in his
 * own frame, the garments' bind frame, from sim/clothCut.js bladeStroke; e.clothCutN counts them): each
 * garment by a pattern he wears (fig.cloth's: shirt, coat, cloak, skirt) and each draped piece on him (a
 * kit's cloak or mantle, a tabard, an apron: drapedPiece) loses the triangles the stroke passed through,
 * and its live net (sim/clothDrape.js LiveCloth, a net of the one line simulation) the edges it crossed:
 * the cloth either side of the gash hangs and moves free. → how many garments were cut.
 */
export function applyClothCuts(fig, e) {
  const n = e.clothCutN ?? 0, had = fig.clothCutN ?? 0;
  if (n === had) return 0;
  fig.clothCutN = n;
  const fresh = (e.clothCuts ?? []).slice(-Math.max(0, n - had));
  let cut = 0;
  for (const S of fresh) {
    for (const it of fig.cloth?.items ?? []) {
      if (!it.D?.idx) continue;
      const L = (it.cutter ??= it.sim || new LiveCloth(it.D));
      if (!L.cut(S.a0, S.b0, S.a1, S.b1, it.D.pos)) continue;
      const index = new THREE.BufferAttribute(Uint32Array.from(L.index()), 1);
      it.mesh.geometry = it.mesh.geometry.userData.cut ? (it.mesh.geometry.setIndex(index), it.mesh.geometry) : cutGeometry(it.mesh.geometry, index);
      it.liveMesh?.geometry.setIndex(index);
      // (its live net is the one that was cut)
      if (!it.sim && it.sim !== false) it.sim = L;
      cut++;
    }
    // the draped pieces on him: a kit's cloak, a tabard, an apron
    fig.group?.traverse?.((m) => {
      const D = m.geometry?.userData?.drape;
      if (!m.isSkinnedMesh || !D?.idx || !m.userData.cloth || fig.cloth?.items?.some((it) => it.mesh === m || it.liveMesh === m)) return;
      const L = (m.userData.cutter ??= new LiveCloth(D));
      if (!L.cut(S.a0, S.b0, S.a1, S.b1, D.pos)) return;
      const index = new THREE.BufferAttribute(Uint32Array.from(L.index()), 1);
      m.geometry = m.geometry.userData.cut ? (m.geometry.setIndex(index), m.geometry) : cutGeometry(m.geometry, index);
      cut++;
    });
  }
  fig.clothCutGarments = (fig.clothCutGarments ?? 0) + cut;
  // (his skin no longer cut away under a garment a blade went through: the gash shows him)
  if (cut) fig.cloth?.coverNow();
  return cut;
}
