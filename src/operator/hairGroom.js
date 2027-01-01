import * as THREE from 'three';
import { resolveGroom, hairLod } from '../sim/groom.js';
import { LIVE } from '../render/quality.js';
import { lod as LOD } from '../render/lod.js';
import { FUR_VERT_DECL, furVertTan, FUR_FRAG_DECL, FUR_FRAG_COLOUR, FUR_FRAG_LIGHT, furUniforms, FurSpring, FUR_WIND } from '../render/furShade.js';
import { shellArrays, cardArrays, faceRegions, bodyRegions, toHead, fromHead, fromHeadDir, toHeadDir, shortGuideArrays, moustacheStyleOf } from './hairBuild.js';
import { workers } from '../ui/workers.js';
export { browY, browMask, TIE, SHELL_MAX, CARD_SEG, faceRegions, bodyRegions } from './hairBuild.js';
import { patchShader } from '../render/shaderPatch.js';
import { TRACE_GLSL, traceUniformValues } from './traceFig.js';
import { fittedHair, ictHeadReady, skinEndOf, jawLine } from './ictHead.js';
import { strandStyle, strandArrays, scalpMask, skullField, ictSkull, bodyCapsules, ictBeardArrays } from './hairStrands.js';
import { rigFile } from '../rig/rigFiles.js';
import { HairChainSim, wornColliders, movedCollider, heightSkin, SIM as CHAIN_SIM, LOCKS, movedColliderInto, lockSims, lockSkin, lockRest, beardLockGroups, headColliders } from './hairChains.js';
import { swingLevel, swingReach, SWING } from '../sim/hairSwing.js';
import { clumpCardArrays, browCardArrays, browTint, beardCardArrays, beardFollow, faceGuideArrays, cardLevel, levelRules, CARD_RULES } from './hairCards.js';
import { ownZoneNames } from './hairZones.js';
import { zonesKey, HAIR_MASK } from '../sim/hairMask.js';
import { cardsShown } from '../sim/crowdHair.js';
import { hairCardMaterial, cardMsaa, blendsEdges, edgeDraw, strandDraw, HAIR_ORDER } from './hairCardMaterial.js';
import { scalpStrandArrays, strandsPerGuide, strandWidthK, STRANDS, vellusSkin } from './scalpStrands.js';
import { browShare, browPaintUnder } from './browPaint.js';
import { hairCardDepth, cardShadow } from '../render/cardShadows.js';
import { hairDomCaster } from '../render/hairOpacity.js';
import { defineBuilder, cacheSlot, inputHash, describe, takeCached, keepCached, workerCached, loadStat } from './figureCache.js';
import { pressGroom, tieScale } from '../sim/hairAccessories.js';

/**
 * A man's hair, beard, brows and body hair drawn from his groom (sim/groom.js; the sculpting tool's
 * phase 3), by tier and distance (groom.js hairLod, the quality principle):
 *  - **shells** over the skin where it grows (his face's scalp, id 19; the beard, faceRig.js
 *    beardMask; the brows' arch; on his bare body the body hair): the hair-bearing triangles of his
 *    head's own mesh drawn again further out each time (one instanced draw, the count by tier: 4 at
 *    medium, 6–12 above), each strand a cell of the surface laid along the groom's comb, longer
 *    along it than across (so the streaks run as combed), clumped into locks and waved by its
 *    fields, thinning to its tip; the colour root to tip; nothing drawn past the painted scalp far off;
 *  - **cards** for what grows long (long hair, a ponytail, whatever the grow brush made longer than
 *    6 cm): locks as ribbons from roots on the scalp, laid along the comb then hanging under gravity
 *    round his head and shoulders (an ellipsoid and a torso kept out of), waved by the curl, the
 *    ponytail's gathered at its tie and hanging from it; their strands an alpha test across each
 *    ribbon. All on ultra, 60 % on high, a quarter at medium, an eighth far off (the silhouette),
 *    wider as there are fewer, a prefix of one random order (one draw, no rebuild);
 *  - the shading (render/furShade.js): an anisotropic highlight in two lobes along the strand,
 *    backlight scatter; wet (his head's weather mask, operator/sculptLayers.js skinMasks: clumped,
 *    flattened, darker, glossier) and snow (white on top), so phase 5 only sets the masks; close up his
 *    trace map's hair layer (operator/traceFig.js, FEAT-197) per strand: wet where the rain or the splash
 *    reached it (clumping into locks there, darker, glossier, hanging straighter and swinging less),
 *    drying from the roots (the ends wet longest); mud and blood matting it, a stain's colour, sand in it;
 *  - **motion and wind**: one spring per figure (furShade.js FurSpring: the wind less his head's
 *    velocity) bends the shells and the cards by the square of how far out along the strand, and a
 *    flutter per lock by the wind's strength.
 * Both skinned to his skeleton as his face is (his body's bone maps carry them); the geometry cached
 * per face mesh and groom (shared by every man of the same looks), built only when first drawn.
 *
 * attachHair(fig, looks) → the figure's HairRig (fig.hair), or null when nothing grows / the
 * figure's face has no regions (a stand-in: the old meshes, operator/rig.js setLooks).
 */
/* ---------- the geometry (its arrays made in operator/hairBuild.js, here or in a worker) ---------- */
/** A geometry of hairBuild's arrays (shellArrays, cardArrays). */
function geometryOf(r, instanced) {
  if (!r) return null;
  const g = instanced ? new THREE.InstancedBufferGeometry() : new THREE.BufferGeometry();
  for (const [k, [a, w, n]] of Object.entries(r.attrs)) g.setAttribute(k, new THREE.BufferAttribute(a, w, n));
  g.setIndex(new THREE.BufferAttribute(r.index, 1));
  Object.assign(g.userData, r.userData);
  if (instanced) {
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1, 0), 2.4);
    g.instanceCount = 4;
  } else g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1.2, 0), 2.4);
  return g;
}
/**
 * The shells' geometry: the hair-bearing triangles of a mesh (figure space, skinned: its own
 * skinIndex and weights), each vertex its region's and the groom's fields. regionOf(i, h) →
 * [region, weight] (h head-local). null where nothing grows.
 */
export function shellGeometry(geo, G, regionOf, style, X = null) {
  return geometryOf(shellArrays(geo, G, regionOf, style, X), true);
}
/**
 * The cards' geometry: locks from roots on the scalp where the hair is long (> 6 cm), each a
 * ribbon of CARD_SEG segments; in a random order (drawn as a prefix: the LOD). null where none.
 */
export function cardGeometry(geo, G, style, full = 720, seed = 1) {
  return geometryOf(cardArrays(geo, G, style, full, seed), false);
}

/* ---------- the materials ---------- */
// (the trace map's hair layer per vertex: vTrW its wet (by how far out: dried from the roots) and sand, vTrS the stain's or mud's colour and amount)
// (and its extras: vTrX the snow lying on it and the frizz where it dried after a wetting)
const TRACE_HAIR = `float trWet = 0.0;vec4 trS = vec4(0.0);float trSd = 0.0;vec2 trXs = vec2(0.0);
if (uTrOn.x > 0.5) {
  vec2 tuv = trUV(position, 0);vec4 ta = trA(tuv, 2.0);vec4 tb = trB(tuv, 2.0);
  // (what is on the skin it grows from wets it too: the forehead under a fringe, the chin under a beard)
  vec4 ts = trA(tuv, 0.0);ta.x = max(ta.x, ts.x * 0.9);ta.y = max(ta.y, ts.y * 0.7);if (ts.w * 0.9 > ta.w) { ta.w = ts.w * 0.9; tb = trB(tuv, 0.0); }
  trWet = clamp(ta.x * 1.6 - (1.0 - TR_OUT) * (1.0 - ta.x) * 1.4 + ta.y * 0.4, 0.0, 1.0);
  vec3 sc = pow(tb.rgb * tb.rgb, vec3(2.2)) * mix(1.0, 0.55, tb.w);
  trS = ta.y > ta.w ? vec4(vec3(0.16, 0.11, 0.07), ta.y) : vec4(sc, ta.w);
  trSd = ta.z;
  trXs = trX(tuv).xy;
}
vTrW = vec2(trWet, trSd);vTrS = trS;vTrX = trXs;
float frz = trXs.y * (1.0 - trWet);`;
/**
 * After the fur's colour chunk (FUR_FRAG_COLOUR): the trace map's snow lying on the strands that face up
 * (the top of his head, a hood's crown: where it fell, not the whole head) and the frizz (drier, duller,
 * a little lighter: the strands apart, catching the light each its own way).
 */
const TRACE_HAIR_AFTER = `{
  float sn = vTrX.x * smoothstep(0.1, 0.55, vFurUp) * smoothstep(0.2, 0.9, furOut + 0.3);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.9, 0.92, 0.95), sn);
  furGloss *= 1.0 - 0.8 * sn;
  float fz = vTrX.y * (1.0 - vTrW.x);
  furGloss *= 1.0 - 0.55 * fz;
  diffuseColor.rgb *= 1.0 + 0.1 * fz;
}`;
const VERT_COMMON = `#include <common>
${TRACE_GLSL}
varying vec2 vTrW;
varying vec2 vTrX;
varying vec4 vTrS;
uniform vec3 uFlow;
uniform float uTime;
uniform vec2 uFurWx;
attribute vec3 aRoot;
attribute vec3 aTip;
varying vec3 vRoot;
varying vec3 vTip;
varying float vOut;
${FUR_VERT_DECL}`;
const FRAG_COMMON = `#include <common>
varying vec2 vTrW;
varying vec2 vTrX;
varying vec4 vTrS;
varying vec3 vRoot;
varying vec3 vTip;
varying float vOut;
float hh(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
${FUR_FRAG_DECL}`;
/** (exported for the tests: the WebGPU path's port, render/tslGroom.js groomShellNode, reads the same uniforms) */
export function shellMaterial() {
  // (the lobes: hairCards.json shellLight, FEAT-495 WP-SCRIPTRUN5)
  const U = { uFlow: { value: new THREE.Vector3() }, uTime: { value: 0 }, uShells: { value: 4 }, ...furUniforms(CARD_RULES.shellLight?.kk ?? [70, 0.06, 0.22, 0.55]), ...traceUniformValues() };
  // (alpha to coverage, FEAT-284: a strand's edge by its cover of the pixel, sharp, neither blurred nor shimmering)
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.62, metalness: 0, alphaToCoverage: true });
  m.userData.hair = U;
  patchShader(m, 'hairGroom:409', (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `${VERT_COMMON}
uniform float uShells;
attribute vec4 aHairA;
attribute vec4 aHairDir;
varying vec4 vHA;
varying vec3 vSP;
varying float vPat;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
// (the shells from just off the skin to the tip: the skin's own paint is the root)
float hs = (float(gl_InstanceID) + 1.0) / max(1.0, uShells);
${TRACE_HAIR.replace('TR_OUT', 'hs')}
float wet = max(clamp(uFurWx.x, 0.0, 1.0), trWet);
float hL = aHairA.x * (1.0 - 0.25 * wet) * (1.0 + 0.2 * frz);
vec3 hDir = normalize(aHairDir.xyz + normal * (0.05 * (1.0 - wet) + 0.4 * frz) - vec3(0.0, 0.6 * wet, 0.0) * step(0.02, hL));
transformed += hDir * hs * hL + normal * 0.0003;
transformed.y -= hs * hs * hL * (0.15 + 0.4 * wet);
vec3 hT = normalize(hDir - normal * dot(hDir, normal) + 1e-5);
vec3 hB = cross(normal, hT);
// (along the comb in strand lengths: a strand one cell long, as long as it is; across ~1.6 mm)
vSP = vec3(dot(position, hT) / max(0.0012, hL * 0.9), dot(position, hB), dot(position, normal));
vHA = aHairA;
vHA.z = clamp(vHA.z + 0.6 * wet - 0.5 * frz, 0.0, 1.0);
vHA.w += 0.8 * frz;
vPat = aHairDir.w;
vOut = hs;
vRoot = aRoot;
vTip = aTip;
${furVertTan('hDir')}`)
      .replace('#include <project_vertex>', `transformed += uFlow * hs * hs * hL * 1.5;
#include <project_vertex>`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `${FRAG_COMMON}
varying vec4 vHA;
varying vec3 vSP;
varying float vPat;`)
      .replace('#include <color_fragment>', `#include <color_fragment>
float furOut = vOut;
#ifdef VEL_OUT
velReactive = VEL_R_HAIR; // (the TAA's reactive mask: less history on a card's thin strands, render/velocity.js)
#endif
{
  // the strands: cells across the comb (~1.6 mm), long along it; never finer than a pixel or two
  float acr = 620.0;
  float px = length(fwidth(vSP.y * acr));
  float sc = exp2(max(0.0, ceil(log2(max(px * 0.8, 1e-4)))));
  float A = acr / sc;
  vec2 sp = vSP.xy;
  // a wave by the curl (across the strand, as it rises)
  sp.x += hh(vec2(floor(sp.y * A), 1.7));
  sp.y += sin(vOut * 7.0 + hh(floor(vec2(sp.x, sp.y * A * 0.2))) * 6.28) * vHA.w * 0.003;
  // clumps: the strands of a lock (5 across) drawn in towards its middle as they rise
  vec2 cc = (floor(sp * vec2(1.0, A / 5.0)) + 0.5) / vec2(1.0, A / 5.0);
  float ck = max(0.22, 1.0 - vHA.z * vOut * 0.85);
  sp = cc + (sp - cc) / vec2(1.0, ck);
  vec2 q = floor(sp * vec2(1.0, A));
  float r = hh(q);
  float lenR = 0.45 + 0.55 * hh(q + 5.3);
  float fx = fract(sp.y * A) - 0.5;
  float thin = (1.0 - vOut / lenR * 0.75) * 0.48;
  float fine = 1.0 - smoothstep(0.6, 1.6, px);
  float cov = mix(1.0, clamp((thin - abs(fx)) / max(px / sc, 1e-4) + 0.5, 0.0, 1.0), fine);
  if (r > vHA.y || vOut > lenR || cov < 0.02) discard;
  diffuseColor.a = cov;
  vec3 c = mix(pow(vRoot, vec3(2.2)), pow(vTip, vec3(2.2)), smoothstep(0.0, 1.0, vOut / lenR));
  c *= mix(1.0, (0.82 + 0.32 * hh(q + 3.7)), fine) * (0.62 + 0.38 * vOut);
  // the pattern painted in: darker spots (a region's markings)
  if (vPat > 0.01) c *= 1.0 - 0.55 * vPat * step(0.55, hh(floor(vSP.xy * 60.0)));
  // (the trace map: stained or matted with mud, sand caught in it, this strand's wet)
  c = mix(c, vTrS.rgb * 0.7 + c * 0.45, clamp(vTrS.w * 1.2, 0.0, 1.0));
  if (hh(q + 11.3) < vTrW.y * 0.5) c = vec3(0.5, 0.42, 0.28);
  furWetL = vTrW.x;
  diffuseColor.rgb = c;
}
${FUR_FRAG_COLOUR}
${TRACE_HAIR_AFTER}`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
${FUR_FRAG_LIGHT}`);
  });
  m.customProgramCacheKey = () => 'hair-shells-v6';
  return m;
}
/** (exported for the tests: render/tslGroom.js groomLockNode) */
export function cardMaterial() {
  const U = { uFlow: { value: new THREE.Vector3() }, uTime: { value: 0 }, uCardW: { value: 1 }, uStrands: { value: 14 }, ...furUniforms([80, 0.2, 0.25, 0.7]), ...traceUniformValues() };
  // (alpha to coverage, FEAT-284: each strand's edge by how much of the pixel it covers, so a strand stays sharp close up and
  // thins (not blurs, not shimmers) further out; where the target has no samples a fragment is drawn or not at its alpha's 2 %)
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.72, metalness: 0, side: THREE.DoubleSide, alphaToCoverage: true });
  m.userData.hair = U;
  patchShader(m, 'hairGroom:485', (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `${VERT_COMMON}
uniform float uCardW;
uniform float uStrands;
attribute vec3 aSide;
attribute vec4 aCard;
varying vec2 vCard;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
float ct = aCard.x;
${TRACE_HAIR.replace('TR_OUT', 'ct')}
float wet = max(clamp(uFurWx.x, 0.0, 1.0), trWet);
// (wider as there are fewer; wet: narrower, clumped, hanging straighter)
transformed += aSide * (aCard.y - 0.5) * uCardW * (1.0 - 0.45 * wet) * (1.0 + 0.5 * frz);
transformed += normal * frz * ct * 0.012;
vCard = vec2(aCard.y, ct);
vOut = ct;
vRoot = aRoot;
vTip = aTip;
${furVertTan('normalize(cross(normal, aSide))')}`)
      .replace('#include <project_vertex>', `{
  float bend = ct * ct * aCard.w;
  transformed += uFlow * bend * 1.2 * (1.0 - 0.5 * wet);
  // a flutter per lock by the wind's strength
  float fl = length(uFlow);
  transformed += normal * sin(uTime * 7.0 + aCard.z * 61.0 + ct * 5.0) * fl * ct * 0.012;
}
#include <project_vertex>`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `${FRAG_COMMON}
uniform float uStrands;
varying vec2 vCard;`)
      .replace('#include <color_fragment>', `#include <color_fragment>
float furOut = vOut;
#ifdef VEL_OUT
velReactive = VEL_R_HAIR; // (the TAA's reactive mask: less history on a card's thin strands, render/velocity.js)
#endif
{
  // its strands across the card (uStrands: 14 on a wide lock, a few on a fine card), each its own length, thinning to the tip
  float u = vCard.x * uStrands;
  float px = max(fwidth(u), 1e-4);
  float k = floor(u);
  float len = uStrands > 8.0 ? 0.7 + 0.3 * hh(vec2(k, 2.3)) : 0.82 + 0.18 * hh(vec2(k, 2.3));
  float fx = fract(u) - 0.5;
  float fine = 1.0 - smoothstep(0.6, 1.4, px);
  float hw = 0.42 * (1.0 - 0.65 * vCard.y / len);
  // (how much of this pixel the strand covers: its edge over the pixel's footprint; finer than a pixel, its share of it)
  float cov = clamp((hw - abs(fx)) / px + 0.5, 0.0, 1.0);
  float a = mix(2.0 * hw, cov, fine);
  a *= 1.0 - smoothstep(0.8 * len, len, vCard.y);
  if (vCard.y > len || a < 0.02) discard;
  diffuseColor.a = a;
  vec3 c = mix(pow(vRoot, vec3(2.2)), pow(vTip, vec3(2.2)), smoothstep(0.0, 1.0, vCard.y));
  c *= mix(1.0, 0.82 + 0.34 * hh(vec2(k, 7.1)), fine) * (0.7 + 0.3 * vCard.y);
  c = mix(c, vTrS.rgb * 0.7 + c * 0.45, clamp(vTrS.w * 1.2, 0.0, 1.0));
  if (hh(vec2(k, floor(vCard.y * 40.0))) < vTrW.y * 0.5) c = vec3(0.5, 0.42, 0.28);
  furWetL = vTrW.x;
  diffuseColor.rgb = c;
}
${FUR_FRAG_COLOUR}
${TRACE_HAIR_AFTER}`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
${FUR_FRAG_LIGHT}`);
  });
  m.customProgramCacheKey = () => 'hair-cards-v5';
  return m;
}

/**
 * A brush's dab mirrored (the Groom tab's symmetry): on his head by its own frame (the head is
 * sculpted turned to its aim: its middle is not the figure's x = 0), elsewhere across x.
 */
export function mirrorGroomHit(hit) {
  const p = hit.p, n = hit.n ?? [0, 1, 0], d = hit.d;
  const h = toHead(p[0], p[1], p[2]);
  if (Math.hypot(...h) < 0.22) {
    const m = (v) => fromHeadDir(((q) => [-q[0], q[1], q[2]])(toHeadDir(v)));
    return { ...hit, p: fromHead([-h[0], h[1], h[2]]), n: m(n), ...(d ? { d: m(d) } : {}) };
  }
  return { ...hit, p: [-p[0], p[1], p[2]], n: [-n[0], n[1], n[2]], ...(d ? { d: [-d[0], d[1], d[2]] } : {}) };
}

/* ---------- the cache: per face mesh and groom ---------- */
const CACHE = new WeakMap();
const CACHE_MAX = 16;
function cached(geo, key, make) {
  let M = CACHE.get(geo);
  if (!M) CACHE.set(geo, (M = new Map()));
  if (M.has(key)) {
    const v = M.get(key);
    M.delete(key);
    M.set(key, v);
    return v;
  }
  const v = make();
  M.set(key, v);
  if (M.size > CACHE_MAX) {
    const [k0, g0] = M.entries().next().value;
    M.delete(k0);
    g0?.dispose?.();
  }
  return v;
}
/** The hair worker (operator/hairBuild.worker.js), where there are workers; off: on this thread (the tests set it). */
export const HAIR_WORKER = { on: typeof Worker !== 'undefined', make: () => new Worker(new URL('./hairBuild.worker.js', import.meta.url), { type: 'module' }) };
// (one of the page's workers, ui/workers.js; two at most; not the scene's: what it makes is kept by face and groom)
workers.kind('hair', { make: () => HAIR_WORKER.make(), on: () => HAIR_WORKER.on, max: 2, perWorker: 1, scene: false });
export const HAIR_STATS = { built: 0, inWorker: 0, workerMs: 0, chainSteps: 0, kept: 0 };
/**
 * (WP-SCULPTCACHE2, FEAT-453) The hair kept in this browser between opens (operator/figureCache.js): the worker's shells and
 * cards ('hairW': the worker's modules; keyed by its whole job, the face's arrays and his looks, looked up before it is
 * sent), and what grows on the ICT head on this thread ('hairIct': hairStrands.js, hairCards.js and all they import, and
 * these functions; keyed by the rest head's own inputs (ictHead.js ictRest's inH), the ICT head's code, the groom, the
 * style, seed and bones, the body's capsules). A groom painted by the brush (its grid: G.doc) is built as before.
 */
// (the worker imports hairBuild.js by import(), not followed by the closure: named too; WP-DESIGNTHUMBS5)
defineBuilder('hairW', { v: 1, sources: ['operator/hairBuild.worker.js', 'operator/hairBuild.js'] });
defineBuilder('hairIct', { v: 1, sources: ['operator/hairStrands.js', 'operator/hairCards.js', 'operator/scalpStrands.js'], parts: [geometryOf, ictSrc, keptOnIct, clumpOnIct, browsOnIct, strandsOnIct, beardCardsOnIct, ictBeard, scalpStrandsOnIct] });
const nowMs = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
/** (what is being made in a worker: face mesh → key → the callbacks waiting for it) */
const PENDING = new WeakMap();
let pendingN = 0;
/** How many of the hair's geometries are being made in a worker now. */
export const hairPending = () => pendingN;
/** A face mesh's arrays for the worker (copied: the mesh keeps its own). */
function faceArrays(geo) {
  const a = geo.attributes;
  return { position: a.position.array, normal: a.normal.array, index: geo.index.array, aId: a.aId.array, skinIndex: a.skinIndex?.array, skinWeight: a.skinWeight?.array, skinWeightN: !!a.skinWeight?.normalized, normalN: !!a.normal.normalized };
}
/**
 * From the cache, or made: with job (the worker's: hairBuild.js hairArrays) and ready, where there are
 * workers, made in one and undefined returned (ready() called when it is in the cache; made here if
 * the worker fails). Without them, or no worker, made on this thread (make), as `cached` does.
 */
function cachedLater(geo, key, make, job, ready, instanced) {
  const here = () => (ready?.unsent?.(), cached(geo, key, () => (HAIR_STATS.built++, make())));
  if (CACHE.get(geo)?.has(key) || !job || !ready) return here();
  let W = PENDING.get(geo);
  const P = W?.get(key);
  if (P) {
    P.push(ready);
    return undefined;
  }
  const waiting = [ready];
  const call = () => {
    if (PENDING.get(geo)?.get(key) !== waiting) return;
    PENDING.get(geo).delete(key);
    pendingN--;
    for (const f of waiting) f();
  };
  const msg = { ...job, geo: faceArrays(geo) };
  let slot = null;
  const later = () => setTimeout(() => (cached(geo, key, () => (HAIR_STATS.built++, make())), call()), 0);
  const send = () => {
    try {
      return workers.send('hair', msg, [], {
        done: (m) => {
          HAIR_STATS.inWorker++;
          HAIR_STATS.workerMs += m.ms ?? 0;
          // (kept for the next open: WP-SCULPTCACHE2; a copy taken now)
          if (slot) keepCached(slot.key, slot.inH, m.r);
          cached(geo, key, () => geometryOf(m.r, instanced));
          call();
        },
        // (the worker failed or could not take it: made here, a moment later; cancelled: asked again when wanted)
        fail: (err) => (err?.cancelled ? call() : later()),
      });
    } catch {
      return 0; // (what is sent could not be copied: made here)
    }
  };
  // (WP-SCULPTCACHE2: where it is kept, as an earlier open's worker made it for the same face and job: read first, the
  // worker only if not)
  if (HAIR_WORKER.on && cacheSlot('hairW', 'x') !== null) {
    if (!W) PENDING.set(geo, (W = new Map()));
    W.set(key, waiting);
    pendingN++;
    const t0 = nowMs();
    const { geo: A, ...rest } = msg;
    workerCached('hairW', { ...rest, skinWeightN: A.skinWeightN, normalN: A.normalN }, [A.position, A.normal, A.index, A.aId, A.skinIndex, A.skinWeight])
      .catch(() => null)
      .then((S) => {
        if (S?.value) {
          HAIR_STATS.kept++;
          cached(geo, key, () => geometryOf(S.value, instanced));
          loadStat('hairWKept', nowMs() - t0);
          return call();
        }
        slot = S;
        if (!send()) later();
      });
    return undefined;
  }
  const id = send();
  if (!id) return here();
  if (!W) PENDING.set(geo, (W = new Map()));
  W.set(key, waiting);
  pendingN++;
  return undefined;
}

/* ---------- the strands and the ICT head's beard (FEAT-289: operator/hairStrands.js) ---------- */
let CAPS = null;
/** The body's capsules the hair rests on (human.rig.json's ragdoll; read once). */
const hairCapsules = () => (CAPS ??= bodyCapsules(rigFile('human')?.rigs?.human?.ragdoll));
/** An instanced geometry with nothing in it (his shells where only the ICT head's beard grows). */
function emptyShells() {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(3), 3));
  g.setIndex(new THREE.BufferAttribute(new Uint16Array(0), 1));
  g.userData.verts = 0;
  g.instanceCount = 1;
  return g;
}
/** A geometry made of others' attributes freed without them (they stay their owners'). */
function dropShared(g) {
  for (const k of g.userData.shared ?? []) g.deleteAttribute(k);
  g.setIndex(null);
  g.dispose();
}
/** The sculpted head as the strands and cards grow on it: its scalp (id 19), its skull; skin (FEAT-418 stage 2b): where a painted scalp zone may grow (its skin and scalp). */
function sculptSrc(face, bones) {
  const P = face.attributes.position.array, id = face.attributes.aId.array, n = P.length / 3;
  const H = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) H.set(toHead(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]), i * 3);
  const skull = skullField(H, (i) => id[i] < 19.5 || id[i] > 23.5);
  return { P, N: face.attributes.normal.array, I: face.index.array, H, tri: (a, b, c) => (id[a] === 19 && id[b] === 19 && id[c] === 19 ? 1 : 0), mask: (i) => (id[i] === 19 ? 1 : 0), skin: (i) => id[i] === 19 || id[i] === 1 || id[i] === 2, skull, caps: hairCapsules(), bones };
}
/** The strands on the sculpted head: rooted on its scalp (id 19), over its skull. */
function strandsOnSculpt(face, G, style, seed, bones) {
  return geometryOf(strandArrays(sculptSrc(face, bones), G, style, { seed }), false);
}
/** The ICT rest head as the strands and cards grow on it: its own skin within the hairline, its skull; skin (FEAT-418 stage 2b): its skin's vertices (a painted scalp zone grows on no eye or tooth). */
function ictSrc(R, D, bones) {
  const se = skinEndOf(D), H = R.H;
  R.hairSkull ??= ictSkull(H, se);
  const sm = (i) => scalpMask([H[i * 3], H[i * 3 + 1], H[i * 3 + 2]]);
  return { P: R.P0, N: R.N0, I: R.geometry.index.array, H, tri: (a, b, c) => (a < se && b < se && c < se ? Math.min(sm(a), sm(b), sm(c)) : 0), mask: (i) => (i < se ? sm(i) : 0), skin: (i) => i < se, skull: R.hairSkull, caps: hairCapsules(), bones };
}
/**
 * (WP-SCULPTCACHE2) What grows on an ICT rest head (kind: 'clump', 'strands', 'brows', 'beardCards', 'beard'; more: the
 * rest of its inputs) as an earlier open made it (its arrays), else make() kept. Not kept: a rest head not keyed (the cache
 * off), a groom with a grid of its own (painted, or being brushed).
 */
function keptOnIct(kind, R, G, more, make) {
  const t0 = nowMs();
  let inH = null;
  if (R?.inH && !G?.doc && cacheSlot('hairIct', 'x')) {
    try {
      // (the rest head by its own inputs and the ICT head's code: cacheSlot('ict', …) names its version)
      inH = inputHash([], describe([kind, R.inH, cacheSlot('ict', 'x'), G.key, G.shapeKey, G.seedKey, G.faceEditKey ?? '', G.regions, G.guides, G.zones, more, hairCapsules()]));
    } catch {
      inH = null;
    }
  }
  const slot = inH ? cacheSlot('hairIct', inH) : null;
  const hit = slot ? takeCached(slot, inH) : null;
  if (hit) {
    HAIR_STATS.kept++;
    loadStat('hairIctKept', nowMs() - t0);
    return hit.r;
  }
  const r = make();
  loadStat('hairIct', nowMs() - t0);
  if (slot) keepCached(slot, inH, { r });
  return r;
}
/* ---------- the cards from the guides (FEAT-342, AAA A7: operator/hairCards.js, their material hairCardMaterial.js) ---------- */
/** The clump cards and the scalp's cap on the sculpted head (cached as its strands are). */
function clumpOnSculpt(face, G, style, seed, bones) {
  return geometryOf(clumpCardArrays(sculptSrc(face, bones), G, style, { seed }), false);
}
/** The clump cards and the cap on an ICT rest head, kept with it (freed with it, R.hairOwn). */
function clumpOnIct(R, D, G, style, key, seed, bones) {
  const M = (R.hairClump ??= new Map());
  if (M.has(key)) return M.get(key);
  const g = geometryOf(keptOnIct('clump', R, G, [style, seed, bones], () => (HAIR_STATS.built++, clumpCardArrays(ictSrc(R, D, bones), G, style, { seed }))), false);
  M.set(key, g);
  if (g) (R.hairOwn ??= []).push(g);
  return g;
}
/**
 * (FEAT-352) The face regions his shells leave out on the ICT head, which grows them itself: the beard (fitBeard) where he
 * has one, the brows (fitBrows: brow cards over its painted brows) where he has them and some level draws brow cards
 * (hairCards.json levels' brows). One pair of brows, not the sculpted head's moved over the ICT head's own. → ['beard', 'brows'] or fewer.
 * FEAT-418: the user's painted face zones too (a goatee, sideburns: the sculpted head's shells name them, faceRegions), after
 * their base's name; a beard or brows grown only from such a zone counts as there.
 */
export function ictShellDrop(G, levels = CARD_RULES.levels) {
  const has = (r) => (G?.regions?.[r]?.len ?? 0) > 0 && (G?.regions?.[r]?.dens ?? 0) > 0;
  const browCards = Object.values(levels ?? {}).some((l) => (l.brows ?? 0) > 0);
  const zb = ownZoneNames(G, 'beard'), zw = ownZoneNames(G, 'brows');
  return [...(has('beard') || zb.length ? ['beard', ...zb] : []), ...((has('brows') || zw.length) && browCards ? ['brows', ...zw] : [])];
}
/** The brow cards' arrays on an ICT rest head for a groom (the most any level draws; shared by every figure wearing both). */
function browsOnIct(R, D, G) {
  const M = (R.hairBrowCards ??= new Map());
  // (FEAT-374: not made again for the scalp's guides edited by hand; WP-BEARDGROOM: made again for the brows' own)
  const key = (G.shapeKey ?? G.key) + (G.faceEditKey ?? '');
  if (M.has(key)) return M.get(key);
  const most = Math.max(...Object.values(CARD_RULES.levels).map((l) => l.brows ?? 0));
  const r = most > 0 ? keptOnIct('brows', R, G, [most], () => browCardArrays(R.H, R.P0, R.N0, R.geometry.index.array, skinEndOf(D), G, most)) : null;
  M.set(key, r);
  return r;
}
/**
 * The strands on an ICT rest head (FEAT-289): rooted on its own skin within the hairline (hairStrands.js scalpMask), over its
 * own skull; kept with the rest head (freed with it: ictHead.js ictRelease, R.hairOwn).
 */
function strandsOnIct(R, D, G, style, key, seed, bones) {
  const M = (R.hairStrands ??= new Map());
  if (M.has(key)) return M.get(key);
  const g = geometryOf(keptOnIct('strands', R, G, [style, seed, bones], () => (HAIR_STATS.built++, strandArrays(ictSrc(R, D, bones), G, style, { seed }))), false);
  M.set(key, g);
  if (g) (R.hairOwn ??= []).push(g);
  return g;
}
/**
 * (WP-HAIRSTRANDS) The close rung's scalp strands on an ICT rest head (operator/scalpStrands.js: short hair as strands from its
 * guides), kept with the rest head (freed with it, R.hairOwn) and between opens (keptOnIct).
 */
/**
 * (WP-HAIRSPECKS) The strands' geometry with its vellus hairs drawn to a skin's colour (scalpStrands.js vellusSkin; sRGB, w > 0): a
 * geometry of its own sharing every other attribute, kept with the shared one by the skin (freed with it); the shared one where
 * no skin is known or it has no vellus hairs.
 */
function vellusSkinGeometry(g, skin) {
  const s = skin && typeof skin === 'object' && !Array.isArray(skin) ? [skin.x, skin.y, skin.z, skin.w] : skin;
  if (!s || !(s[3] > 0)) return g;
  const key = s.slice(0, 3).map((x) => Math.round(x * 255)).join(',');
  const M = (g.userData.vellusSkin ??= new Map());
  if (M.has(key)) return M.get(key);
  const vs = vellusSkin(g.getAttribute('aRoot')?.array, g.getAttribute('aTip')?.array, g.getAttribute('aLay')?.array, s);
  let out = g;
  if (vs) {
    out = new THREE.BufferGeometry();
    for (const [k, a] of Object.entries(g.attributes)) out.setAttribute(k, a);
    for (const k of ['aRoot', 'aTip']) out.setAttribute(k, new THREE.BufferAttribute(vs[k], 3, true));
    out.setIndex(g.index);
    Object.assign(out.userData, g.userData);
    delete out.userData.vellusSkin;
    out.boundingSphere = g.boundingSphere?.clone() ?? null;
    const dispose = g.dispose.bind(g);
    g.dispose = () => (out.dispose(), dispose());
  }
  M.set(key, out);
  return out;
}
function scalpStrandsOnIct(R, D, G, style, key, seed, bones) {
  const M = (R.hairScalpStrands ??= new Map());
  if (M.has(key)) return M.get(key);
  const g = geometryOf(keptOnIct('scalpStrands', R, G, [style, seed, bones], () => (HAIR_STATS.built++, scalpStrandArrays(ictSrc(R, D, bones), G, style, { seed }))), false);
  M.set(key, g);
  if (g) (R.hairOwn ??= []).push(g);
  return g;
}
/** (FEAT-357) The beard's cards and strands on an ICT rest head for a groom (hairCards.js beardCardArrays; shared by every figure wearing both). */
function beardCardsOnIct(R, D, G) {
  const M = (R.hairBeardCards ??= new Map());
  // (WP-BEARDGROOM: made again for the beard's guides edited by hand; a long beard rests on the chest's collider)
  const key = (G.shapeKey ?? G.key) + (G.faceEditKey ?? '');
  if (M.has(key)) return M.get(key);
  // (WP-MOUSTACHE: a moustache of its own may hang (a walrus's, a Fu Manchu's tails): it rests on the chest's collider too)
  const hc = !!G.faceEditKey || !!G.regions?.moustache || !!moustacheStyleOf(G.regions?.beard?.zone);
  const r = keptOnIct('beardCards', R, G, [hc], () => (HAIR_STATS.built++, beardCardArrays(R.H, R.P0, R.N0, R.geometry.index.array, skinEndOf(D), G, { jawLine, caps: hc ? hairCapsules() : null })));
  M.set(key, r);
  return r;
}
/** The beard's fields on an ICT rest head for a groom (its attributes and index, shared by every figure wearing both). */
function ictBeard(R, D, G) {
  const M = (R.hairBeard ??= new Map());
  const key = G.shapeKey ?? G.key;
  if (M.has(key)) return M.get(key);
  const r = keptOnIct('beard', R, G, [D.n], () => ictBeardArrays(R.H, R.P0, R.N0, R.geometry.index.array, D.n, skinEndOf(D), G, { jawLine }));
  let B = null;
  if (r) {
    B = { attrs: {}, index: new THREE.BufferAttribute(r.index, 1), verts: r.userData.verts };
    for (const [k, [a, w, nz]] of Object.entries(r.attrs)) B.attrs[k] = new THREE.BufferAttribute(a, w, nz);
    (R.hairOwnAttrs ??= []).push(B);
  }
  M.set(key, B);
  return B;
}

/**
 * (WP-BEARDGROOM) A long beard's hanging vertices (B.hang, 0..1) skinned by that share by their height (hairChains.js
 * heightSkin: head, neck, chest of skel), the rest by their triangle's corner (si, sw: written); the four largest kept.
 * WP-HAIRCHAINS: with the beard's locks (hairChains.js lockRest, beardLockGroups) that share on its locks' links where it is
 * near them (lockSkin: their bones after his nFig ones), by height elsewhere.
 */
function hangSkin(B, si, sw, skel, locks = null, nFig = 0) {
  const names = skel?.bones?.map((b) => b.name) ?? [];
  const BI = { head: Math.max(0, names.indexOf('head')), neck: Math.max(0, names.indexOf('neck')), chest: Math.max(0, names.indexOf('chest')), nFig, lockBase: nFig };
  const P = B.attrs.position[0], H = B.hang;
  for (let v = 0; v < H.length; v++) {
    const hv = H[v];
    if (!(hv > 0)) continue;
    const W = new Map();
    for (let k = 0; k < 4; k++) if (sw[v * 4 + k] > 0) W.set(si[v * 4 + k], (W.get(si[v * 4 + k]) ?? 0) + sw[v * 4 + k] * (1 - hv));
    const q = [P[v * 3], P[v * 3 + 1], P[v * 3 + 2]];
    for (const [b, w] of locks ? lockSkin(q, locks, BI) : heightSkin(q, BI)) W.set(b, (W.get(b) ?? 0) + w * hv);
    const top = [...W].sort((x, y) => y[1] - x[1]).slice(0, 4), tot = top.reduce((x, e) => x + e[1], 0) || 1;
    for (let k = 0; k < 4; k++) (si[v * 4 + k] = top[k]?.[0] ?? 0), (sw[v * 4 + k] = (top[k]?.[1] ?? 0) / tot);
  }
}
/** (FEAT-357) The highest level the beard's rules have. */
const MAX_BEARD_LEVEL = Math.max(...Object.keys(CARD_RULES.beard.levels).map(Number));

/* ---------- a figure's hair ---------- */
const IDENT = new THREE.Matrix4();
/** (the step's colliders where it takes none: 'rigid') */
const NO_COLS = Object.freeze([]);
/** (WP-BARBER) A groom whose live grid has a stroke open (the Rig's Groom tab mid-stroke): always drawn again. */
const G_OPEN = (G) => !!G?.doc?.cur;
const _hp = new THREE.Vector3(), _q = new THREE.Quaternion(), _e = new THREE.Vector3(), _fm = new THREE.Matrix4();
const _tw = new THREE.Matrix4(), _tb = new THREE.Matrix4(), _tp = new THREE.Matrix4(), _tx = new THREE.Vector3(), _ty = new THREE.Vector3(), _tz = new THREE.Vector3(), _ts = new THREE.Vector3();
/**
 * (FEAT-459) A hair tie drawn where the hair is tied (its mesh's onBeforeRender, after the frame's bones): its place's skin (the
 * hair's own bones there, blended by their weights as the cards' vertices are) × its place at the bind, scaled across to the
 * hair's radius there.
 */
function tieDraw() {
  const T = this.userData.tieOn, sk = T?.mesh?.skeleton;
  if (!sk) return;
  const e = _tw.elements.fill(0);
  for (const [i, w] of T.t.W) {
    const b = sk.bones[i];
    if (!b) continue;
    _tb.multiplyMatrices(b.matrixWorld, sk.boneInverses[i]);
    for (let k = 0; k < 16; k++) e[k] += _tb.elements[k] * w;
  }
  const t = T.t;
  _tp.makeBasis(_tx.fromArray(t.x), _ty.fromArray(t.y), _tz.fromArray(t.z)).scale(_ts.set(T.s, T.s, 1)).setPosition(t.p[0], t.p[1], t.p[2]);
  this.matrixWorld.multiplyMatrices(_tw, _tp);
  if (this.parent) this.matrix.copy(this.parent.matrixWorld).invert().multiply(this.matrixWorld);
}
export class HairRig {
  constructor(fig) {
    this.fig = fig;
    this.spring = new FurSpring();
    this.shells = null; // { mesh, kind: 'face' | 'body' }[]
    this.meshes = [];
    this.cards = null;
    this.G = null;
    this.style = 'short';
    this.lodNow = null;
    this.eye = null; // (the camera, seen last frame: its world position)
    this.force = null; // a fixed distance (the Rig's close-ups, a test)
    this.body = false; // body hair (on the bare body: the sculpt mode)
    this.looks = null; // (his looks, as set: what the worker resolves his groom from; null: made here)
    this.waiting = 0; // (his shells or cards being made in a worker)
    this.clump = null; // (FEAT-342) the cards from the guides and the scalp's cap: a mesh, false where none, null not made yet
    this.browCards = null; // (FEAT-342) the brow cards on his ICT head: { mesh, B (the arrays), geo, ver }
    this.beardCards = null; // (FEAT-357) the beard's cards on his ICT head: { mesh, B, R, drawn, ver, n }; false: none for this head and groom
    this.level = 0; // (FEAT-342) the cards' level drawn now (render/quality.js figureLadder.hairCards, hairCards.js cardLevel)
    this.chainRigs = null; // (WP-HAIR3) the long hair's chains: key → { ch, sim, bones, skel, group, mode }
    this.chainTick = 0;
    this.scalpStrands = null; // (WP-HAIRSTRANDS) the close rung's strands from the guides on his ICT head: a mesh, false where none, null not made yet
    this.strandNear = false; // (WP-HAIRSTRANDS) whether they are drawn now
  }
  /** His looks (ai/agents.js LOOKS, with `groom`): the groom resolved, the meshes made again where it changed. */
  set(looks) {
    const L = looks ?? {};
    this.style = L.hair ?? 'short';
    // (FEAT-459: his hair accessories pressing it)
    this.G = pressGroom(resolveGroom('human', L, L.groom ?? null), L.jewellery);
    this.looks = L;
    // (WP-CROWDHAIR: a crowd person's class (sim/crowdHair.js crowdHairLooks) where he has face zones of the crowd's: his beard's
    // cards only at the cards class within the tier's cardsNear; anyone else as before)
    this.crowdCls = L.crowdHair && Object.entries(L.groom?.zones ?? {}).some(([n, z]) => (HAIR_MASK.builtIn[n] ?? z?.base) !== 'body') ? L.crowdHair : null;
    this.mode = 'set';
    // (WP-BARBER, the user's 669: what his hair is made from as it was last made, and drawn: nothing made again)
    if (this.unchanged()) return this;
    this.rebuild();
    return this;
  }
  /**
   * (WP-BARBER, the user's 669) What his hair's meshes are made from: the groom's keys (its body zones left out: his body hair is
   * operator/bodyHairFig.js's, keyed there), the style, his face as sculpted, the body hair's switch, the meshes it hangs on, the
   * brows' tint, set or live. The same as when last made: the meshes stay.
   */
  drawKey() {
    const G = this.G;
    if (!G) return '';
    const Z = G.zones, body = ([n, z]) => (HAIR_MASK.builtIn[n] ?? z?.base) === 'body';
    let key = G.key;
    if (Z && Object.entries(Z).some(body)) {
      const head = Object.fromEntries(Object.entries(Z).filter((e) => !body(e)));
      key = key.replace(JSON.stringify(zonesKey(Z)), JSON.stringify(Object.keys(head).length ? zonesKey(head) : ''));
    }
    const face = this.faceGeo(), bodyM = this.bodyMesh();
    return [this.mode, key, G.seedKey, G.faceEditKey, this.style, this.fig.faceKeyNow ?? '', this.body ? 1 : 0, face?.uuid, bodyM?.uuid, bodyM?.parent?.uuid, JSON.stringify((this.looks ?? this.fig.looks)?.face?.brows ?? null)].join('|');
  }
  /** (WP-BARBER) Whether the meshes made last are of this groom still (and there are some: none made yet, made). */
  unchanged() {
    if (this.disposed || G_OPEN(this.G)) return false;
    return !!this.builtKey && this.builtKey === this.drawKey() && (this.meshes.length > 0 || this.waiting > 0);
  }
  /**
   * The groom being brushed (the Rig's Groom tab): its regions and live grid (sim/groom.js GroomDoc),
   * drawn at once (built again, not cached: the doc's version is in the key).
   */
  live(looks, regions, doc, guides = looks?.groom?.guides ?? null) {
    this.style = looks?.hair ?? this.style;
    // (FEAT-374: the guides edited by hand kept with it; FEAT-419: and the hair growth zones his looks' groom has, so a brush of
    // the groom's does not drop the zones painted in the Rig's 🌱 block while it is drawn live)
    const zones = looks?.groom?.zones ?? null;
    this.G = pressGroom(resolveGroom('human', looks ?? {}, regions || guides || zones ? { regions: regions ?? undefined, guides: guides ?? undefined, zones: zones ?? undefined } : null, {}, doc), looks?.jewellery);
    this.looks = null;
    this.mode = 'live';
    // (WP-BARBER: a brush's stroke still open is drawn as it goes; else only when it changed what is made)
    if (this.unchanged()) return this;
    this.rebuild();
    return this;
  }
  /** His face's mesh as drawn now (the clothed or the bare one: the sculpt mode swaps it). */
  faceGeo() {
    return this.fig.lod?.find(([, k, i]) => k === 'person' && i === 2)?.[0]?.geometry ?? null;
  }
  bodyMesh() {
    return this.fig.lod?.find(([, k, i]) => k === 'person' && i === 0)?.[0] ?? null;
  }
  rebuild() {
    this.clear();
    this.builtKey = this.drawKey();
    const face = this.faceGeo(), bodyM = this.bodyMesh();
    if (!face?.attributes?.aId || !bodyM?.parent) return;
    // (his face as sculpted, operator/rig.js applyFace: the shells follow it; cached by it)
    const X = this.fig.faceKeyNow ? this.fig.faceFX : null;
    this.faceKey = this.fig.faceKeyNow ?? '';
    // (FEAT-374: the shells by the groom without its guides edited by hand, the cards by it all; the strands' seed by the style
    // base alone, as a groom stored or none had it: brushed or edited, the same guides grown again)
    const G = this.G, key = (G.shapeKey ?? G.key) + '|' + this.style + (X ? '|' + this.fig.faceKeyNow : '');
    const sm = (this.shellMat ??= shellMaterial());
    const add = (geo, mat, kind) => {
      if (!geo) return null;
      const m = new THREE.SkinnedMesh(geo, mat);
      m.frustumCulled = false;
      // (no shadow: the shadow pass draws without the shells' and cards' own displacement)
      m.castShadow = false;
      m.receiveShadow = true;
      m.userData.hair = kind;
      // (WP-SCALPHAIR2: blended by coverage where no TAA averages them, after the skin and the cards: hairCardMaterial.js edgeDraw)
      m.renderOrder = HAIR_ORDER.shells;
      m.onBeforeRender = (r) => edgeDraw(mat, blendsEdges(r));
      bodyM.parent.add(m);
      // (his skeleton's inverses kept: his body's, as the beard is bound)
      m.bind(this.fig.skel, IDENT);
      this.meshes.push(m);
      return m;
    };
    // (made in a worker the first time this face and groom meet, if there is one: none drawn till then; PLAN3 GL)
    const fg = cachedLater(face, 'shells|' + key, () => shellGeometry(face, G, faceRegions(face, X, G), this.style, X), this.job('shells', X), this.when(face, key, () => this.rebuild()), true);
    this.shells = [];
    const fs = add(fg, sm, 'shells');
    if (fs) this.shells.push(fs);
    if (this.body && G.regions.body.dens > 0.01) {
      const bg = bodyM.geometry;
      const names = this.fig.skel.bones.map((b) => b.name);
      const g = cached(bg, 'body|' + key, () => shellGeometry(bg, G, bodyRegions(bg, names), 'body'));
      const bs = add(g, sm, 'shells');
      if (bs) this.shells.push(bs);
    }
    // the long locks: built when first drawn (the cards: a few hundred ribbons)
    this.seedKey = (G.seedKey ?? G.key) + '|' + this.style + (X ? '|' + this.fig.faceKeyNow : '');
    this.cardKey = key + (G.shapeKey && G.key !== G.shapeKey ? G.key.slice(G.shapeKey.length) : '');
    this.cardFace = face;
    this.lodNow = null;
    this.update(0);
  }
  /** (the strands') the seed of his cards: his groom's and style's key. */
  cardSeed() {
    return [...(this.seedKey ?? this.cardKey)].reduce((s, c) => Math.imul(s ^ c.charCodeAt(0), 16777619), 2166136261) >>> 0;
  }
  /** (the strands') his skeleton's head, neck and chest (the cards' bones by height). */
  boneIdx() {
    const b = this.fig.skel.bones.map((x) => x.name);
    // (WP-HAIR3: nFig, the figure's bones: the hair's chains' bones after them, hairChains.js chainSkin)
    return { head: Math.max(0, b.indexOf('head')), neck: Math.max(0, b.indexOf('neck')), chest: Math.max(0, b.indexOf('chest')), nFig: b.length };
  }
  /**
   * (WP-HAIR3) A card mesh bound to the skeleton its geometry's skin wants: his own, or his bones and the chains its hair that
   * hangs is skinned to (geometry.userData.chains, hairChains.js chainRest): one rig of chain bones a chain set (the strands'
   * and the clump cards' are the same guides, so the same chains), its bones under his person group, set each frame by chainStep.
   * A geometry without chains stays on his own skeleton: no rig, no bones, nothing a frame (a figure without hair that hangs
   * costs what it did). Only a mesh already on chains whose geometry loses them (the head he wears swapped) gets a rig whose
   * links stay still and weigh nothing, so its skinning's size never changes.
   */
  chainBind(m) {
    const U = m?.geometry?.userData, ch = U?.chains ?? null, lk = U?.locks ?? null;
    const skel = ch || lk || m.skeleton !== this.fig.skel ? (this.chainRig(ch, lk)?.skel ?? this.fig.skel) : this.fig.skel;
    if (m.skeleton !== skel) m.bind(skel, IDENT);
  }
  /**
   * (WP-HAIR3) The rig of a chain set: his bones, then the ring's (sim.chains × sim.links), then (WP-HAIRCHAINS) the locks'
   * (always locks.max chains of locks.links: a rig's bone count never changes; the bones of no lock stay still and weigh
   * nothing). o.beard: a long beard's rig (his bones, then locks.beardMax chains of the beard's locks; no ring).
   */
  chainRig(ch, lk = null, o = {}) {
    this.chainRigs ??= new Map();
    const beard = !!o.beard, key = (beard ? 'beard|' : '') + (ch?.key ?? 'none') + (lk ? '|' + lk.key : '');
    let R = this.chainRigs.get(key);
    if (R) return R;
    const parent = this.bodyMesh()?.parent;
    if (!parent) return null;
    const sim = ch && !beard ? new HairChainSim(ch) : null, locks = lockSims(lk), group = new THREE.Group(), bones = [], inv = [];
    const add = (name, mats, o16, restInv) => {
      const b = new THREE.Bone();
      b.name = name;
      b.matrixAutoUpdate = false;
      // (WP-CLOTHCOST: a bone no chain moves (the ring's of a style without one, the locks' past its own) weighs nothing: kept
      // in the skeleton, so its size never changes, but not under his group, so no frame works out its world matrix or walks
      // past it. A knot's one lock cost 124 bones in every world-matrix pass of his figure, several a frame)
      if (mats) (b.matrix.fromArray(mats, o16), group.add(b));
      bones.push(b);
      inv.push(restInv ? new THREE.Matrix4().fromArray(restInv) : new THREE.Matrix4());
    };
    const K = CHAIN_SIM.chains, N = CHAIN_SIM.links;
    group.name = beard ? 'beardChains' : 'hairChains';
    if (!beard) for (let i = 0; i < K; i++) for (let j = 0; j < N; j++) add('hairChain' + i + '_' + j, sim?.mats, (i * N + j) * 16, sim?.restInverse(i, j));
    const NL = LOCKS.links, cap = beard ? LOCKS.beardMax : LOCKS.max;
    for (let c = 0; c < cap; c++) {
      const L = locks.find((x) => c >= x.off && c < x.off + x.sim.ch.K), i = L ? c - L.off : 0;
      for (let j = 0; j < NL; j++) add('hairLock' + c + '_' + j, L?.sim.mats, (i * NL + j) * 16, L?.sim.restInverse(i, j));
    }
    parent.add(group);
    const skel = new THREE.Skeleton([...this.fig.skel.bones, ...bones], [...this.fig.skel.boneInverses, ...inv]);
    R = { ch, lk, sim, locks, bones, lockAt: beard ? 0 : K * N, skel, group, mode: null, beard };
    this.chainRigs.set(key, R);
    return R;
  }
  /** (WP-HAIRCHAINS) The skull's and the chin's colliders (hairStyles.json locks.colliders, figure space at the bind), made once. */
  headCols() {
    return (this.headC ??= headColliders(fromHead, fromHeadDir));
  }
  /** (WP-HAIRCHAINS) The colliders at the bind his locks rest against: the body's, what he wears, the skull's and the chin's. */
  bindColliders() {
    const c = this.fig.cloth, T = c && c.on !== false && c.cloth?.g ? c.cloth.g.map((g) => g.t) : [];
    return [...wornColliders(T, hairCapsules()), ...this.headCols()];
  }
  /** (WP-HAIR3) a bone's matrix in his figure's frame (its locals up to his group), and its skinning matrix (× its bind's inverse). */
  figSkin(name, out = undefined) {
    const bones = this.fig.skel.bones, i = (this.boneAt ??= Object.fromEntries(bones.map((b, k) => [b.name, k])))[name];
    if (i == null) return null;
    const b = bones[i];
    b.updateMatrix();
    const M = _fm.copy(b.matrix);
    for (let p = b.parent; p && p !== this.fig.group && p.isObject3D; p = p.parent) {
      p.updateMatrix();
      M.premultiply(p.matrix);
    }
    return M.multiply(this.fig.skel.boneInverses[i]).toArray(out);
  }
  /** (WP-HAIR3) the colliders his hair rests on now: the body's, with what he wears (a collar, a coat's thickness), moved to his pose. */
  chainColliders(S = {}) {
    const c = this.fig.cloth, T = c && c.on !== false && c.cloth?.g ? c.cloth.g.map((g) => g.t) : [];
    const key = T.join(',');
    if (this.wornKey !== key) (this.wornKey = key), (this.worn = wornColliders(T, hairCapsules()));
    return this.worn.map((k) => movedCollider(k, (S[k.bone] ??= this.figSkin(k.bone) ?? IDENT.elements)));
  }
  /**
   * (WP-CLOTHCOST) chainColliders for the step each frame, and with the skull's and the chin's (head: the locks'): the same
   * colliders, moved into ones kept from the last step (hairChains.js movedColliderInto), the bones' skins into kept arrays:
   * nothing made a frame. Their lists are only the step's (chainColliders gives new ones to whoever keeps them).
   */
  stepColliders(S, head = false) {
    if (!head) {
      const c = this.fig.cloth, T = c && c.on !== false && c.cloth?.g ? c.cloth.g.map((g) => g.t) : [];
      const key = T.join(',');
      if (this.wornKey !== key) (this.wornKey = key), (this.worn = wornColliders(T, hairCapsules()));
    }
    const src = head ? this.headCols() : this.worn;
    const P = head ? (this.stepHeadC ??= { of: null, list: [] }) : (this.stepWornC ??= { of: null, list: [] });
    if (P.of !== src) (P.of = src), (P.list = []);
    for (let i = 0; i < src.length; i++) {
      const k = src[i];
      P.list[i] = movedColliderInto(P.list[i], k, (S[k.bone] ??= this.skinNow(k.bone)));
    }
    return P.list;
  }
  /** (WP-CLOTHCOST) figSkin into an array kept for the bone (read again each step), or the identity. */
  skinNow(name) {
    const K = (this.skinKept ??= {});
    return this.figSkin(name, (K[name] ??= new Array(16))) ?? IDENT.elements;
  }
  /**
   * (WP-HAIR3) Each frame: the chains of the card meshes drawn now stepped (hairChains.js HairChainSim) by his head's pose and
   * the colliders, by the level of detail (sim.modes: inertia close up, the pose and the colliders further, the pose alone
   * far), their bones set. Nothing when none is drawn (no bone read, no collider built or moved).
   */
  chainStep(dt, mode) {
    if (!this.chainRigs?.size) return (this.swingNow = null);
    let drawn = null;
    // (WP-HAIRCHAINS: and a long beard's cards on their locks)
    for (const m of [this.clump, this.cards, this.beardCards?.mesh])
      if (m && m.visible && m.skeleton !== this.fig.skel)
        for (const R of this.chainRigs.values()) if ((R.sim || R.locks.length) && R.skel === m.skeleton) (drawn ??= new Set()).add(R.skel);
    if (!drawn) return (this.swingNow = null);
    const md = CHAIN_SIM.modes[mode] ?? 'settle';
    // (far off, every so many frames: sim.every)
    this.chainDt = (this.chainDt ?? 0) + dt;
    if (++this.chainTick < (CHAIN_SIM.every?.[md] ?? 1) && this.chainMode === md) return;
    this.chainTick = 0;
    this.chainMode = md;
    const step = this.chainDt;
    this.chainDt = 0;
    // (WP-CLOTHCOST: into kept arrays, and the colliders below moved into kept ones: nothing made a frame)
    const K = (this.skinKept ??= {}), head = this.figSkin('head', (K.head ??= new Array(16)));
    if (!head) return;
    const chest = this.figSkin('chest', (K.chest ??= new Array(16)));
    // (the bones' skinning matrices read once this step: figSkin reuses one matrix, so each is kept as an array)
    this.boneSk = { chest, head };
    const cols = md === 'rigid' ? NO_COLS : this.stepColliders(this.boneSk);
    // (WP-HAIRSWING: his motion through the world and the wind, by the level of detail: every link close up, one spring for
    // all on the middle rungs, none far off; sim/hairSwing.js)
    const env = this.swingEnv(md);
    // (WP-HAIRCHAINS: the shader's bend shared out on the scalp's cards only when the scalp's own hair swings; a beard keeps it)
    this.swingNow = 'none';
    let lockCols = null;
    for (const R of this.chainRigs.values()) {
      if (!(R.sim || R.locks.length) || !drawn.has(R.skel)) continue;
      // (from a far pose back near: no inertia carried over)
      if (R.mode !== md && md === 'dyn') for (const s of [R.sim, ...R.locks.map((L) => L.sim)]) if (s) s.fresh = true;
      R.mode = md;
      if (!R.beard) this.swingNow = env.level;
      if (R.sim) {
        const M = R.sim.step(step, head, chest, cols, md, env);
        HAIR_STATS.chainSteps++;
        for (let l = 0; l < R.lockAt; l++) {
          R.bones[l].matrix.fromArray(M, l * 16);
          R.bones[l].matrixWorldNeedsUpdate = true;
        }
      }
      // (WP-HAIRCHAINS: the locks (a fringe, a bob's sides, a knot, a long beard) on the head, kept off the skull and the chin too)
      if (R.locks.length) {
        if (!lockCols) {
          lockCols = md === 'rigid' ? NO_COLS : (this.stepLockC ??= []);
          if (md !== 'rigid') {
            const hc = this.stepColliders(this.boneSk, true);
            lockCols.length = 0;
            for (let i = 0; i < cols.length; i++) lockCols.push(cols[i]);
            for (let i = 0; i < hc.length; i++) lockCols.push(hc[i]);
          }
        }
        const NL = LOCKS.links;
        for (const L of R.locks) {
          const M = L.sim.step(step, head, chest, lockCols, md, env);
          HAIR_STATS.chainSteps++;
          const b0 = R.lockAt + L.off * NL;
          for (let l = 0; l < L.sim.ch.K * NL; l++) {
            R.bones[b0 + l].matrix.fromArray(M, l * 16);
            R.bones[b0 + l].matrixWorldNeedsUpdate = true;
          }
        }
      }
    }
  }
  /**
   * (WP-HAIRSWING) What swings his hair now: his figure's world matrix, the wind at him (his own, sheltered or gusting where
   * he is: render/bodyWeatherFx.js windLocal, else the view's FUR_WIND; the same as his cloth's), his style, his hair's
   * wetness (heavier, stiffer), a hat's, hood's or helmet's shelter, and the swing's level (sim/hairSwing.js swingLevel by
   * the chains' mode and his distance).
   */
  swingEnv(md) {
    const E = (this.swingE ??= { world: new Float64Array(16), wind: [0, 0, 0, 0], style: null, wet: 0, shelter: 1, level: 'none' });
    // (WP-HAIRCHAINS: how far it swings fully and sways cheaply by the tier: render/quality.js figureLadder.hairSwing, hairSwing.json lod.steps)
    E.level = swingLevel(md, this.distance(), SWING, swingReach(LIVE.figureLadder?.hairSwing));
    if (E.level === 'none') return E;
    const g = this.fig.group;
    g.updateWorldMatrix(true, false);
    E.world.set(g.matrixWorld.elements);
    const Wd = this.fig.windLocal ?? FUR_WIND.value;
    E.wind[0] = Wd.x;
    E.wind[1] = Wd.y;
    E.wind[2] = Wd.z;
    E.wind[3] = Wd.w;
    E.style = this.style;
    const W = this.fig.mat?.userData?.uWx?.value;
    E.wet = W ? Math.max(W[0], W[4], W[3] * 0.5) : 0;
    E.shelter = this.fig.kitGear?.coverHead || this.fig.parts?.helmet?.visible ? SWING.wind.shelter : 1;
    return E;
  }
  ensureCards() {
    if (this.cards !== null || !this.cardFace) return this.cards;
    const seed = this.cardSeed();
    const full = this.style === 'ponytail' ? 420 : 720;
    const X = this.fig.faceKeyNow ? this.fig.faceFX : null;
    // (a style that hangs as strands, FEAT-289: many fine cards grown here on the head as sculpted; on the ICT head,
    // fitIct grows them on its own skin. Else the groom's locks, in a worker as the shells are: drawn from the frame after
    // it is in, the level of detail looked at again)
    const g = strandStyle(this.style)
      ? cached(this.cardFace, 'strands|' + this.cardKey, () => (HAIR_STATS.built++, strandsOnSculpt(this.cardFace, this.G, this.style, seed, this.boneIdx())))
      : cachedLater(this.cardFace, 'cards|' + this.cardKey, () => cardGeometry(this.cardFace, this.G, this.style, full, seed), this.job('cards', X, { full, seed }), this.when(this.cardFace, this.cardKey, () => (this.lodNow = null)), false);
    if (g === undefined) return null;
    if (!g) return (this.cards = false);
    const bodyM = this.bodyMesh();
    const cm = (this.cardMat ??= cardMaterial());
    const m = new THREE.SkinnedMesh(g, cm);
    m.frustumCulled = false;
    m.castShadow = false;
    m.receiveShadow = true;
    m.userData.hair = 'cards';
    // (WP-SCALPHAIR2: blended by coverage where no TAA averages them, over the clump cards: hairCardMaterial.js edgeDraw)
    m.renderOrder = HAIR_ORDER.shells;
    m.onBeforeRender = (r) => edgeDraw(cm, blendsEdges(r));
    bodyM.parent.add(m);
    m.bind(this.fig.skel, IDENT);
    this.chainBind(m);
    this.meshes.push(m);
    this.cards = m;
    // (fitted to his ICT head, if he wears it: fitIct, the next frame)
    this.ictR = undefined;
    return m;
  }
  /**
   * (WP-HAIRSTRANDS, FEAT-463 stage 1) short hair's strands from its guides on his ICT head (operator/scalpStrands.js), the hair
   * cards' material in its strand branch (its own instance: its width floored to the pixels by distance), opaque, never blended
   * (hairCardMaterial.js strandDraw: its edges the MSAA samples'), casting its shadow by the cards' depth (cardShadows.js), in the
   * deep opacity map; made when first drawn; null while his ICT head is not ready (asked again when it is: fitIct).
   */
  ensureScalpStrands() {
    if (this.scalpStrands !== null) return this.scalpStrands;
    const R = this.ictRest(), D = R ? ictHeadReady() : null, bodyM = this.bodyMesh();
    if (!R || !D || !this.cardFace || !bodyM?.parent || !this.G) return null;
    const g0 = scalpStrandsOnIct(R, D, this.G, this.style, this.cardKey, this.cardSeed(), this.boneIdx());
    if (!g0) return (this.scalpStrands = false);
    const g = vellusSkinGeometry(g0, this.fig.ictMat?.userData?.U?.skin?.value);
    const mat = (this.strandMat ??= hairCardMaterial({ trace: TRACE_HAIR, traceAfter: TRACE_HAIR_AFTER }));
    const U = mat.userData.hair;
    const m = new THREE.SkinnedMesh(g, mat);
    m.frustumCulled = false;
    m.receiveShadow = true;
    m.customDepthMaterial = this.strandDepth ??= hairCardDepth(U);
    cardShadow(m);
    hairDomCaster(m);
    m.userData.hair = 'strands';
    m.onBeforeRender = (r) => strandDraw(U, r);
    m.renderOrder = HAIR_ORDER.strands;
    bodyM.parent.add(m);
    m.bind(this.fig.skel, IDENT);
    this.meshes.push(m);
    this.scalpStrands = m;
    return m;
  }
  /** (WP-HAIRSTRANDS) the strands' mesh taken off (the head he wears changed): made again when next drawn. */
  dropScalpStrands() {
    const m = this.scalpStrands;
    if (m) {
      m.parent?.remove(m);
      this.meshes = this.meshes.filter((x) => x !== m);
    }
    this.scalpStrands = null;
    this.strandNear = false;
  }
  /**
   * (WP-HAIRSTRANDS) Whether the close rung's strands are drawn now: within strands.near (m, the reference view's), a hair-card level
   * with strands (medium's 2 and up: medium's groom is at shells there, its level 2 the cards' and cap's; the tier sets how many, the
   * distance whether), short hair (a style that hangs keeps its cards), on his ICT head. mode: the groom's level of detail (painted: none).
   */
  strandsWanted(mode, level) {
    if (mode === 'painted' || strandsPerGuide(level) <= 0 || strandStyle(this.style) || this.scalpStrands === false) return false;
    if (!(this.distance() < STRANDS.near)) return false;
    return !!(this.ictRest() && ictHeadReady());
  }
  /** (FEAT-342) the ICT rest head he wears now (his own or the near rung's shared one), or null. */
  ictRest() {
    const f = this.fig;
    return f.ictOn ? (f.ictHead && f.ictMesh?.geometry === f.ictHead.geometry ? f.ictHead.rest : f.ictNear) ?? null : null;
  }
  /**
   * (FEAT-374) his guide strands as grown on the head he wears now (the ICT head's own scalp, else the sculpted head's), the
   * edits by hand on them: { guides (head-local: pts, len, r.h the root, raw and base where edited), collide, style } or
   * null (no hair on his scalp, his face not made yet). WP-HAIRSTRAND2: short hair's too (hairBuild.js shortGuideArrays: its
   * edits comb and lengthen the shells round them). WP-BEARDGROOM: on the ICT head the face's too, after the scalp's
   * (hairCards.js faceGuideArrays: the beard's and its painted zones', the brows'; each its zone as face, its own collide and
   * grow), their edits read by the beard's and the brows' cards; { …, face: how many }.
   */
  guideSet() {
    if (!this.cardFace) return null;
    const R = this.ictRest(), D = R ? ictHeadReady() : null;
    const src = R && D ? ictSrc(R, D, this.boneIdx()) : sculptSrc(this.cardFace, this.boneIdx());
    const g = strandStyle(this.style) ? strandArrays(src, this.G, this.style, { seed: this.cardSeed(), guides: true }) : shortGuideArrays(src, this.G, this.style, { seed: this.cardSeed() });
    const fg = R && D ? faceGuideArrays(R.H, R.P0, R.N0, R.geometry.index.array, skinEndOf(D), this.G, { jawLine, caps: hairCapsules() }) : null;
    const guides = [...(g?.guides ?? []), ...(fg?.guides ?? [])];
    return guides.length ? { guides, collide: g?.collide ?? fg.collide, style: this.style, ict: !!(R && D), face: fg?.guides.length ?? 0 } : null;
  }
  /** (FEAT-374) his guides edited by hand: the groom's `guides` (sim/hairGuideEdits.js) set, his strands and cards grown again. */
  setGuides(edits) {
    const L = this.looks ?? this.fig.looks ?? {};
    const g = { ...(L.groom ?? { v: 1 }) };
    if (edits?.length) g.guides = edits;
    else delete g.guides;
    const looks = { ...L, groom: g };
    if (this.fig.looks) this.fig.looks = looks;
    // (a groom being brushed, the Rig's Groom tab: kept live)
    if (!this.looks && this.G?.doc) return this.live(looks, L.groom?.regions ?? null, this.G.doc, edits);
    return this.set(looks);
  }
  /** (FEAT-342) the clump cards' geometry for the head he wears now: grown on the ICT head's own scalp, else the sculpted head's. */
  clumpGeo(R = this.ictRest(), D = R ? ictHeadReady() : null) {
    if (R && D) return clumpOnIct(R, D, this.G, this.style, this.cardKey, this.cardSeed(), this.boneIdx());
    return cached(this.cardFace, 'clump|' + this.cardKey, () => (HAIR_STATS.built++, clumpOnSculpt(this.cardFace, this.G, this.style, this.cardSeed(), this.boneIdx())));
  }
  /**
   * (FEAT-342, AAA A7) the cards from the guides and the scalp's cap: made when first drawn (on this thread, as the
   * strands are), its material hairCardMaterial.js's (alpha to coverage where the target has samples, else a dither).
   */
  ensureClump() {
    if (this.clump !== null || !this.cardFace) return this.clump;
    const g = this.clumpGeo();
    if (!g) return (this.clump = false);
    const bodyM = this.bodyMesh();
    const mat = (this.clumpMat ??= hairCardMaterial({ trace: TRACE_HAIR, traceAfter: TRACE_HAIR_AFTER }));
    const m = new THREE.SkinnedMesh(g, mat);
    m.frustumCulled = false;
    m.receiveShadow = true;
    // (FEAT-346, AAA A12: its opacity shadow, the pool on the neck and shoulders, on the tiers with the near cascades: render/cardShadows.js)
    m.customDepthMaterial = this.clumpDepth ??= hairCardDepth(mat.userData.hair);
    cardShadow(m);
    // (WP-HAIRSHADOW: drawn into the hair's deep opacity map on high and ultra, render/hairOpacity.js)
    hairDomCaster(m);
    m.userData.hair = 'clump';
    m.userData.src = g;
    const U = mat.userData.hair;
    m.onBeforeRender = (r) => cardMsaa(U, r);
    // (WP-SCALPHAIR2: after the skin it blends over, the cap first in its index: hairCards.json alpha.blend.order)
    m.renderOrder = HAIR_ORDER.cards;
    bodyM.parent.add(m);
    m.bind(this.fig.skel, IDENT);
    this.chainBind(m);
    this.meshes.push(m);
    this.clump = m;
    this.ictR = undefined;
    return m;
  }
  /**
   * (FEAT-342) his brow cards on the ICT head: each vertex its anchor's place on the head as drawn now plus its offset
   * (so they follow his identity and his brows' shapes), skinned as its anchor; made when his ICT head is shown.
   */
  fitBrows(R, D, drawn) {
    const B0 = this.browCards;
    if (B0 && (B0.R !== R || B0.drawn !== drawn)) {
      B0.mesh.parent?.remove(B0.mesh);
      this.meshes = this.meshes.filter((x) => x !== B0.mesh);
      B0.mesh.geometry.dispose();
      this.browCards = null;
    }
    if (this.browCards || !R || !D || !drawn || !this.fig.ictMesh) return;
    const B = browsOnIct(R, D, this.G);
    if (!B) return;
    const g = new THREE.BufferGeometry();
    for (const [k, [a, w, nz]] of Object.entries(B.attrs)) g.setAttribute(k, new THREE.BufferAttribute(k === 'position' || k === 'skinIndex' || k === 'skinWeight' ? a.slice() : a, w, nz));
    g.setIndex(new THREE.BufferAttribute(B.index, 1));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1.6, 0), 0.5);
    // (skinned as the head vertex each hangs on)
    // (WP-BROWFIX: his face's own brow colour, where set, over the groom's: the painted brows and the shells take it too)
    const tint = browTint(this.looks ?? this.fig.looks);
    if (tint) {
      const c = Uint8Array.from(tint, (x) => Math.round(Math.max(0, Math.min(1, x)) * 255));
      for (const k of ['aRoot', 'aTip']) {
        const a = new Uint8Array(B.anchor.length * 3);
        for (let i = 0; i < B.anchor.length; i++) a.set(c, i * 3);
        g.setAttribute(k, new THREE.BufferAttribute(a, 3, true));
      }
    }
    const SI = drawn.getAttribute('skinIndex')?.array, SW = drawn.getAttribute('skinWeight')?.array;
    if (SI && SW) {
      const si = g.getAttribute('skinIndex').array, sw = g.getAttribute('skinWeight').array;
      for (let i = 0; i < B.anchor.length; i++) for (let k = 0; k < 4; k++) (si[i * 4 + k] = SI[B.anchor[i] * 4 + k]), (sw[i * 4 + k] = SW[B.anchor[i] * 4 + k]);
    }
    const head = this.fig.ictMesh;
    const mat = (this.clumpMat ??= hairCardMaterial({ trace: TRACE_HAIR, traceAfter: TRACE_HAIR_AFTER }));
    const m = new THREE.SkinnedMesh(g, mat);
    m.frustumCulled = false;
    m.castShadow = false;
    m.receiveShadow = true;
    m.userData.hair = 'brows';
    m.visible = false;
    const U = mat.userData.hair;
    // (WP-HAIRSPECKS: drawn without writing the depth, the material's own put back after: a hair a pixel wide standing up to 3 mm
    // off the skin (an old man's wiry strays) was a step in the depth the screen's AO (GTAO, its normals from the depth) read as a
    // deep crease, a near-black dash on and round the hair; now the AO is the skin's under it, the strays lit as the brow cards.
    // Set in onBeforeRender, which three runs before it sets the material's state, as cardMsaa's blending)
    let dw = true;
    m.onBeforeRender = (r) => {
      cardMsaa(U, r);
      dw = mat.depthWrite;
      mat.depthWrite = false;
    };
    m.onAfterRender = () => {
      mat.depthWrite = dw;
    };
    // (WP-SCALPHAIR2: after the skin it blends over, the cap first in its index: hairCards.json alpha.blend.order)
    m.renderOrder = HAIR_ORDER.cards;
    head.parent?.add(m);
    m.bind(head.skeleton ?? this.fig.skel, head.bindMatrix ?? IDENT);
    this.meshes.push(m);
    this.browCards = { mesh: m, B, R, drawn, ver: -1 };
  }
  /**
   * (WP-BROWHAIRS, round 423) The painted brows on his ICT head's skin under his brow cards: faint while they are drawn (on), his
   * face's own when not (operator/browPaint.js browPaintUnder: his ICT material's own uFX slots, no shader change). Written each
   * frame while on (rig.js applyFace sets his face's slots again when it changes); once when it goes off.
   */
  browPaint(on) {
    const M = this.fig?.ictMat, X = M?.userData?.uFX?.value;
    if (!X || (!on && !this.browPaintOn)) return;
    const U = M.userData.U ?? {};
    browPaintUnder(X, this.fig.faceFX, { skin: U.skin?.value, hair: U.uHair?.value, build: U.uBuild?.value }, on);
    this.browPaintOn = on;
  }
  /** (FEAT-342) the brow cards moved to the head as drawn now (when its positions changed). */
  browsFollow() {
    const C = this.browCards;
    if (!C?.mesh.visible) return;
    const P = C.drawn.getAttribute('position');
    if (!P || P.version === C.ver) return;
    const a = C.mesh.geometry.getAttribute('position'), A = a.array, an = C.B.anchor, off = C.B.offset;
    for (let i = 0; i < an.length; i++) for (let k = 0; k < 3; k++) A[i * 3 + k] = P.array[an[i] * 3 + k] + off[i * 3 + k];
    a.needsUpdate = true;
    C.ver = P.version;
  }
  /**
   * (FEAT-357) his beard's cards on the ICT head, made the first time a level draws them (ensureBeardCards): each card hung
   * on its root's triangle of the head as drawn (beardFollow: the roots on the skin, turning with the jaw and the lips),
   * skinned as that triangle's nearest corner; the hair cards' material (the head hair's: one look, one wet cap).
   */
  fitBeardCards(R, D, drawn) {
    const C = this.beardCards, gk = this.G ? this.G.key + (this.G.faceEditKey ?? '') : null;
    if (C?.mesh && (C.R !== R || C.drawn !== drawn || C.Gkey !== gk)) {
      C.mesh.parent?.remove(C.mesh);
      // (WP-HAIRCHAINS: its locks' rig with it)
      if (C.rig) {
        C.rig.group.parent?.remove(C.rig.group);
        for (const [k, v] of this.chainRigs ?? []) if (v === C.rig) this.chainRigs.delete(k);
      }
      this.meshes = this.meshes.filter((x) => x !== C.mesh);
      C.mesh.geometry.dispose();
    }
    if (C === null || C?.R !== R || C?.drawn !== drawn || C?.Gkey !== gk) this.beardCards = R && D && drawn ? { R, D, drawn, mesh: null, Gkey: gk } : null;
  }
  ensureBeardCards() {
    const C = this.beardCards;
    if (!C || C.mesh || C.none || !this.fig.ictMesh) return C?.mesh ?? null;
    const B = beardCardsOnIct(C.R, C.D, this.G);
    if (!B) return ((C.none = true), null);
    const g = new THREE.BufferGeometry();
    const own = new Set(['position', 'normal', 'aSide', 'skinIndex', 'skinWeight']);
    for (const [k, [a, w, nz]] of Object.entries(B.attrs)) g.setAttribute(k, new THREE.BufferAttribute(own.has(k) ? a.slice() : a, w, nz));
    g.setIndex(new THREE.BufferAttribute(B.index, 1));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1.6, 0), 0.5);
    // (skinned as the corner of its triangle its root is nearest)
    const SI = C.drawn.getAttribute('skinIndex')?.array, SW = C.drawn.getAttribute('skinWeight')?.array;
    if (SI && SW) {
      const si = g.getAttribute('skinIndex').array, sw = g.getAttribute('skinWeight').array, perV = B.userData.perV;
      for (let c = 0; c < B.sgn.length; c++) {
        const w = [B.bary[c * 3], B.bary[c * 3 + 1], B.bary[c * 3 + 2]];
        const a = B.tri[c * 3 + w.indexOf(Math.max(...w))];
        for (let v = c * perV; v < (c + 1) * perV; v++) for (let k = 0; k < 4; k++) (si[v * 4 + k] = SI[a * 4 + k]), (sw[v * 4 + k] = SW[a * 4 + k]);
      }
      // (WP-BEARDGROOM: a long beard's hanging vertices skinned further to the neck and the chest by their height, as the long
      // hair's cards are: hairChains.js heightSkin; so it follows the neck when he bows his head)
      // (WP-HAIRCHAINS: and, where it hangs in locks, on the beard's own chains: swinging with his head, the wind and gravity
      // at the close rungs, kept off the chin's neck, the chest and the shoulders; hairChains.js beardLockGroups, lockRest)
      if (B.userData.hangs) {
        const lk = lockRest(beardLockGroups(B, (q) => toHead(q[0], q[1], q[2])[0]), this.bindColliders(), { max: LOCKS.beardMax });
        C.rig = lk ? this.chainRig(null, lk, { beard: true }) : null;
        hangSkin(B, si, sw, C.rig?.skel ?? this.fig.ictMesh?.skeleton ?? this.fig.skel, lk, this.fig.skel.bones.length);
      }
    }
    const head = this.fig.ictMesh;
    const mat = (this.clumpMat ??= hairCardMaterial({ trace: TRACE_HAIR, traceAfter: TRACE_HAIR_AFTER }));
    const m = new THREE.SkinnedMesh(g, mat);
    m.frustumCulled = false;
    m.receiveShadow = true;
    // (WP-HAIRSHADOW: the beard's shadow pool on the neck as the hair's, render/cardShadows.js, and in the deep opacity map)
    m.customDepthMaterial = this.clumpDepth ??= hairCardDepth(mat.userData.hair);
    cardShadow(m);
    hairDomCaster(m);
    m.userData.hair = 'beardCards';
    m.visible = false;
    const U = mat.userData.hair;
    m.onBeforeRender = (r) => cardMsaa(U, r);
    // (WP-SCALPHAIR2: after the skin it blends over, the cap first in its index: hairCards.json alpha.blend.order)
    m.renderOrder = HAIR_ORDER.cards;
    head.parent?.add(m);
    m.bind(C.rig?.skel ?? head.skeleton ?? this.fig.skel, head.bindMatrix ?? IDENT);
    this.meshes.push(m);
    Object.assign(C, { mesh: m, B, ver: -1, n: 0 });
    return m;
  }
  /** (FEAT-357) the beard's cards drawn at a level (none at 0): its prefix, on the head as drawn now. */
  beardCardsAt(level) {
    const C = this.beardCards;
    const m = level > 0 && this.fig.ictMesh?.visible ? this.ensureBeardCards() : C?.mesh;
    if (!m) return;
    const B = C.B, cnt = level > 0 ? B.userData.byLevel[Math.min(level, MAX_BEARD_LEVEL)] ?? 0 : 0;
    m.visible = cnt > 0 && !!this.fig.ictMesh?.visible;
    if (!m.visible) return;
    m.geometry.setDrawRange(0, cnt);
    const n = Math.round(cnt / B.userData.perCard);
    const P = C.drawn.getAttribute('position');
    if (!P || (P.version === C.ver && n <= C.n)) return;
    const g = m.geometry, pos = g.getAttribute('position'), nrm = g.getAttribute('normal'), side = g.getAttribute('aSide');
    beardFollow(B, P.array, pos.array, nrm.array, side.array, n);
    // (laid on his clothes where it hangs over them, WP-FIT5: operator/kitFit.js fitHair's push, its bind pose's, after it)
    const off = m.userData.hairFit?.off;
    if (off && m.userData.hairFit.geo === g) for (let i = 0, e = Math.min(off.length, n * B.userData.perV * 3); i < e; i++) pos.array[i] += off[i];
    pos.needsUpdate = nrm.needsUpdate = side.needsUpdate = true;
    C.ver = P.version;
    C.n = n;
  }
  /** The worker's job for his shells or cards (null: made here; a live groom, his looks not set). */
  job(kind, X, more = {}) {
    if (!this.looks) return null;
    let looks = null;
    try {
      looks = JSON.parse(JSON.stringify(this.looks));
    } catch {
      return null;
    }
    return { kind, looks, style: this.style, X: X ? Array.from(X) : null, ...more };
  }
  /** A worker's result is in: fn() if he still wants it (the same face and groom, his hair still this). */
  when(face, key, fn) {
    this.waiting++;
    let done = false;
    const ready = () => {
      if (done) return;
      done = true;
      this.waiting = Math.max(0, this.waiting - 1);
      if (this.fig.hair === this && !this.disposed && this.cardFace === face && this.cardKey === key) fn();
    };
    // (not sent after all: made at once, nothing waits)
    ready.unsent = () => {
      if (!done) (done = true), (this.waiting = Math.max(0, this.waiting - 1));
    };
    return ready;
  }
  clear() {
    for (const m of this.meshes) m.parent?.remove(m);
    for (const R of this.chainRigs?.values() ?? []) R.group.parent?.remove(R.group);
    this.chainRigs = null;
    if (this.beardIct) dropShared(this.beardIct.geometry);
    this.beardIct = null;
    this.browCards?.mesh.geometry.dispose();
    this.browCards = null;
    // (WP-BROWHAIRS: no cards, the painted brows his face's own again)
    this.browPaint(false);
    this.beardCards?.mesh?.geometry.dispose();
    this.beardCards = null;
    this.meshes = [];
    this.ictR = undefined;
    this.ictGKey = undefined;
    this.shells = null;
    this.cards = null;
    this.clump = null;
    this.scalpStrands = null;
    this.strandNear = false;
  }
  /** Taken off (looks none, the figure disposed): the materials freed (the geometry is the cache's). */
  dispose() {
    this.disposed = true;
    this.clear();
    this.shellMat?.dispose();
    this.cardMat?.dispose();
    this.clumpMat?.dispose();
    this.strandMat?.dispose();
    this.strandDepth?.dispose();
  }
  /** The camera, as it draws him (operator/rig.js: before his body is drawn): his distance next frame. */
  seen(cam) {
    (this.eye ??= new THREE.Vector3()).setFromMatrixPosition(cam.matrixWorld);
  }
  /** The distance (m, the reference view's) to his head; 0 without a camera (the Rig's stage, a test). */
  distance() {
    if (this.force != null) return this.force;
    const head = this.fig.bones?.head;
    if (!head) return 0;
    head.getWorldPosition(_hp);
    if (this.eye) return LOD.equivalentDistance(_hp.distanceTo(this.eye));
    if (LOD.cam) return LOD.equivalentDistance(Math.hypot(_hp.x - LOD.cam[0], _hp.y - LOD.cam[1], _hp.z - LOD.cam[2]));
    return 0;
  }
  /** Each frame: the level of detail, the spring of the wind and his motion, the weather from his head's mask. */
  /**
   * (update's) his hair, brows and beard on the head he wears now (FEAT-254): grown on the sculpted head, moved onto his
   * ICT head's skull when that is shown (ictHead.js fittedHair: his own head's rest shape or the near rung's shared copy),
   * back on the sculpted head's when not.
   */
  fitIct() {
    const f = this.fig, face = this.faceGeo();
    const R = this.ictRest();
    const drawn = R ? f.ictMesh?.geometry ?? null : null;
    // (WP-BEARDGROOM: the face's edits too: the beard's and the brows' cards made again for them)
    const gk = this.G ? this.G.key + (this.G.faceEditKey ?? '') : null;
    if (R === this.ictR && face === this.ictFace && drawn === this.ictDrawn && this.ictGKey === gk) return;
    this.ictR = R;
    this.ictFace = face;
    this.ictDrawn = drawn;
    this.ictGKey = gk;
    const D = R ? ictHeadReady() : null;
    // (WP-HAIRSTRANDS: the strands grown on the head he wore: made again on this one when next drawn)
    this.dropScalpStrands();
    for (const m of this.meshes) {
      if (m === this.beardIct || m === this.browCards?.mesh || m === this.beardCards?.mesh) continue;
      const src = (m.userData.src ??= m.geometry);
      // (FEAT-342: the cards from the guides grown on the head he wears, as the strands are)
      if (m === this.clump) m.geometry = (R && face && D ? this.clumpGeo(R, D) : this.clumpGeo(null, null)) ?? src;
      else if (!R || !face) m.geometry = src;
      // (the strands grown on the ICT head's own scalp, FEAT-289: not moved from the sculpted head's)
      else if (m === this.cards && strandStyle(this.style) && D) m.geometry = strandsOnIct(R, D, this.G, this.style, this.cardKey, this.cardSeed(), this.boneIdx()) ?? src;
      // (his scalp moved onto it; the beard grown on its own skin below, so not the sculpted head's; FEAT-352: nor his brows
      // where the ICT head grows its own brow cards over its painted brows (fitBrows): the sculpted head's brows moved
      // onto this skull sat ~6 mm above those, a second pair over the first, the user's "eyebrows shown twice")
      else if (m === this.shells?.[0] && D) {
        const drop = ictShellDrop(this.G);
        m.geometry = fittedHair(drop.length ? this.withoutRegions(face, src, drop) : src, face, R);
      } else m.geometry = fittedHair(src, face, R);
      if (m === this.clump || m === this.cards) this.chainBind(m);
    }
    this.fitBeard(R, D, drawn);
    this.fitBrows(R, D, drawn);
    this.fitBeardCards(R, D, drawn);
    this.lodNow = null;
  }
  /** (fitIct's) his face's shells without the regions the ICT head grows itself (ictShellDrop: the beard, the brows): cached as the shells are; an empty one where only those grow. */
  withoutRegions(face, src, drop) {
    const X = this.fig.faceKeyNow ? this.fig.faceFX : null;
    const key = 'shells|' + (this.G.shapeKey ?? this.G.key) + '|' + this.style + (X ? '|' + this.fig.faceKeyNow : '') + '|no' + drop.join('+');
    return (
      cached(face, key, () => {
        const reg = faceRegions(face, X, this.G);
        return shellGeometry(face, this.G, reg && ((i, h) => ((r) => (r && drop.includes(r[0]) ? null : r))(reg(i, h))), this.style, X) ?? emptyShells();
      }) ?? src
    );
  }
  /**
   * (fitIct's) his beard on the ICT head (FEAT-289): shells over the head's own vertices where the beard grows (jaw, chin,
   * cheeks, upper lip; clear of the lips, ending before the ears), sharing the drawn head's positions and normals, so it
   * opens with the jaw and moves with every shape. One per rest head and groom (its fields); a light geometry a figure.
   */
  fitBeard(R, D, drawn) {
    if (this.beardIct) {
      const m = this.beardIct;
      m.parent?.remove(m);
      this.meshes = this.meshes.filter((x) => x !== m);
      if (this.shells) this.shells = this.shells.filter((x) => x !== m);
      dropShared(m.geometry);
      this.beardIct = null;
    }
    if (!R || !D || !drawn || !this.shells) return;
    const B = ictBeard(R, D, this.G);
    if (!B) return;
    const g = new THREE.InstancedBufferGeometry();
    for (const k of ['position', 'normal', 'skinIndex', 'skinWeight']) if (drawn.attributes[k]) g.setAttribute(k, drawn.attributes[k]);
    for (const [k, a] of Object.entries(B.attrs)) g.setAttribute(k, a);
    g.setIndex(B.index);
    g.userData.verts = B.verts;
    // (the head's own attributes kept when this is freed; the beard's fields go with it, uploaded again by whoever draws them next)
    g.userData.shared = ['position', 'normal', 'skinIndex', 'skinWeight'];
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1, 0), 2.4);
    g.instanceCount = 4;
    const body = this.bodyMesh();
    if (!body?.parent) return;
    const sm = (this.shellMat ??= shellMaterial());
    const m = new THREE.SkinnedMesh(g, sm);
    m.frustumCulled = false;
    m.castShadow = false;
    m.receiveShadow = true;
    m.userData.hair = 'beard';
    // (WP-SCALPHAIR2: as the head's shells)
    m.renderOrder = HAIR_ORDER.shells;
    m.onBeforeRender = (r) => edgeDraw(sm, blendsEdges(r));
    body.parent.add(m);
    m.bind(this.fig.skel, IDENT);
    this.meshes.push(m);
    this.shells.push(m);
    this.beardIct = m;
  }
  update(dt) {
    if (!this.shells) return;
    this.fitIct();
    // (capped by his rung of the ladder, render/people.js rungAllows: the strands at the close rung only, shells near, painted past)
    const L = hairLod(Math.min(LIVE.hair ?? 1, this.fig.rungAllows?.hair ?? 3), this.distance(), LIVE.hairNear ?? 3);
    // (FEAT-342, AAA A7: the cards from the guides and the scalp's cap at the tier's level, render/quality.js figureLadder.hairCards)
    // (WP-HAIR2: low's level 1, opaque cards, near him in the painted reach too: hairCards.json lowNear × hairNear)
    const near = this.distance() < (LIVE.hairNear ?? 3) * CARD_RULES.lowNear;
    const level = cardLevel(LIVE.figureLadder?.hairCards ?? 0, L.mode, near), LR = levelRules(level);
    // (WP-HAIRSTRANDS: the close rung's strands from the guides, by distance within the strands' mode)
    const sNear = this.strandsWanted(L.mode, level);
    if (!this.lodNow || this.lodNow.mode !== L.mode || this.lodNow.shells !== L.shells || this.level !== level || this.strandNear !== sNear) {
      this.lodNow = L;
      this.level = level;
      for (const m of this.shells) {
        m.visible = L.shells > 0;
        m.geometry.instanceCount = Math.max(1, L.shells - 1);
      }
      if (this.shellMat) this.shellMat.userData.hair.uShells.value = Math.max(1, L.shells - 1);
      const k = LR ? this.ensureClump() : this.clump;
      if (k) {
        k.visible = !!LR;
        if (LR) {
          k.geometry.setDrawRange(0, k.geometry.userData.byLevel?.[level] ?? Infinity);
          this.clumpMat.userData.hair.uCardW.value = LR.widthK;
          this.clumpMat.userData.hair.uHcSolid.value.x = LR.solid ?? 0;
        }
      }
      // (the hair that hangs as strands: with the cards drawn, only ultra's share of the fine strands over them, as flyaways)
      const share = LR && k && strandStyle(this.style) ? LR.strands : null;
      const want = share == null ? L.cards : share;
      const c = want > 0 ? this.ensureCards() : this.cards;
      if (c) {
        const n = Math.max(1, Math.round(c.geometry.userData.cards * want));
        c.geometry.setDrawRange(0, n * c.geometry.userData.perCard);
        c.visible = want > 0;
        this.cardMat.userData.hair.uStrands.value = c.geometry.userData.strands ?? 14;
        this.cardMat.userData.hair.uCardW.value = Math.min(3, 1 / Math.sqrt(Math.max(0.05, want)));
      }
      // (WP-HAIRSTRANDS, FEAT-463 stage 1: close up short hair as strands from its guides (a prefix by level), over the cap darkened
      // under them (uHcStrand.w); its short cards (the clump past the cap) and the scalp's shells not drawn there; further as before)
      const st = sNear ? this.ensureScalpStrands() : this.scalpStrands;
      const on = !!st && sNear;
      this.strandNear = on;
      if (st) {
        st.visible = on;
        if (on) st.geometry.setDrawRange(0, st.geometry.userData.byLevel?.[level] ?? Infinity);
      }
      if (on && k && LR) k.geometry.setDrawRange(0, k.geometry.userData.capIndex ?? Infinity);
      if (this.clumpMat) this.clumpMat.userData.hair.uHcStrand.value.w = on ? STRANDS.cover : 0;
      // (WP-HAIRSTRANDS2: the cap under them their own mass, its edge uneven and soft: strands.capUnder; further the cap as before)
      if (this.clumpMat) this.clumpMat.userData.hair.uHcStrand.value.z = on ? 1 : 0;
      if (on && this.shells?.[0] && this.shells[0] !== this.beardIct) this.shells[0].visible = false;
    }
    // (WP-HAIRSTRANDS: the strands never thinner than strands.minPx pixels of the reference view: the samples see each one)
    if (this.strandNear && this.strandMat) this.strandMat.userData.hair.uCardW.value = strandWidthK(this.distance());
    // (WP-HAIR3: the long hair's chains, following his head and resting on his body and what he wears)
    this.chainStep(dt, L.mode);
    // (FEAT-342: the brow cards at the close rung on high and ultra, following his face's shapes)
    // (WP-BROWHAIRS: as many as his brows' thinning keeps (browShare); while they are drawn the painted band under them faint)
    if (this.browCards) {
      const nb = LR && L.mode === 'strands' ? Math.round((LR.brows ?? 0) * browShare(this.G)) : 0;
      const m = this.browCards.mesh;
      m.visible = nb > 0 && !!this.fig.ictMesh?.visible;
      if (m.visible) m.geometry.setDrawRange(0, Math.min(this.browCards.B.userData.cards, nb * 2) * this.browCards.B.userData.perCard);
      this.browsFollow();
      this.browPaint(m.visible);
    } else this.browPaint(false);
    // (FEAT-357: the beard's cards and strands at the cards' level, over its shells; following his jaw and lips)
    if (this.beardCards) this.beardCardsAt(cardsShown(this.crowdCls, this.distance(), LIVE.crowdHair) ? level : 0);
    // the wind and his head's motion, sprung; in his frame
    const head = this.fig.bones?.head;
    if (head && dt > 0) {
      head.getWorldPosition(_hp);
      this.fig.group.getWorldQuaternion(_q).invert();
      const k = this.fig.group.getWorldScale(_e).x || 1;
      // (the wind where he stands, when the weather gives him his own: render/bodyWeatherFx.js windLocal)
      const o = this.spring.update(_hp.divideScalar(k), dt, _q, this.fig.windLocal ?? null);
      // (WP-HAIRSWING: the cards on swinging chains keep only a share of the shader's bend: the chains carry the rest, kept out of the body)
      const kc = this.swingNow && this.swingNow !== 'none' ? SWING.flowOnChains : 1;
      for (const M of [this.shellMat, this.cardMat, this.clumpMat, this.strandMat]) if (M) (M.userData.hair.uFlow.value.copy(o).multiplyScalar(M === this.shellMat ? 1 : kc), (M.userData.hair.uTime.value = this.spring.t));
    }
    // the weather: his head's mask (sculptLayers.js skinMasks: head is region 0, the face's lower half
    // (the beard) 1; wet, mud, snow, sweat; a sweating brow damp), the rime (uWxE: sim/bodyWeather.js frost)
    const W = this.fig.mat?.userData?.uWx?.value, E = this.fig.mat?.userData?.uWxE?.value;
    if (W)
      for (const M of [this.shellMat, this.cardMat, this.clumpMat, this.strandMat]) {
        if (!M) continue;
        M.userData.hair.uFurWx.value.set(Math.max(W[0], W[4], W[3] * 0.5), W[2]);
        if (M.userData.hair.uFurRime) M.userData.hair.uFurRime.value = E?.[6] ?? 0;
      }
    // (FEAT-459: his hair ties where his hair is tied)
    this.placeTies();
  }
  /**
   * (FEAT-459, WP-HAIRACC) His hair ties (his jewellery's meshes of a tie model: operator/headJewels.js) hung where his hair is
   * tied: the tie places of the cards' mesh drawn (hairStrands.js strandArrays userData.ties: a ponytail's tie, a bun's base,
   * each braid's end), each tie's mesh under that mesh's parent, drawn by tieDraw (the hair's own bones there: the head's, the
   * chains', the knot's lock). A style with no tie, or none made yet: the tie not drawn (userData.unplaced).
   */
  placeTies() {
    const J = this.fig.jewels, parts = J?.userData?.parts;
    if (!parts?.length) return;
    let hm = null;
    for (const m of parts) {
      const u = m.userData.hairAcc;
      if (u?.kind !== 'tie') continue;
      hm ??= [this.clump, this.cards].find((x) => x?.geometry?.userData?.ties?.length && x.parent) ?? false;
      const t = hm ? hm.geometry.userData.ties[u.slot] : null;
      const was = !!m.userData.unplaced;
      if (!t) {
        m.userData.unplaced = true;
        m.userData.tieOn = null;
      } else {
        m.userData.unplaced = false;
        if (m.userData.tieOn?.t !== t || m.userData.tieOn.mesh !== hm) m.userData.tieOn = { mesh: hm, t, s: tieScale(t, u.hair) };
        if (m.parent !== hm.parent) hm.parent.add(m);
        m.matrixAutoUpdate = false;
        m.frustumCulled = false;
        m.onBeforeRender = tieDraw;
      }
      if (was !== !!m.userData.unplaced) m.visible = J.shownOf ? J.shownOf(m) : !m.userData.unplaced;
    }
  }
  /** What is drawn now: { mode, shells, cards (how many), draws }. */
  stats() {
    const L = this.lodNow ?? { mode: 'painted', shells: 0, cards: 0 };
    const draws = this.meshes.filter((m) => m.visible).length;
    const cards = this.cards ? Math.round(this.cards.geometry.drawRange.count / this.cards.geometry.userData.perCard) : 0;
    // (FEAT-342: the cards from the guides drawn now, the cap not counted; level the figureLadder.hairCards step drawn)
    const k = this.clump?.visible ? this.clump.geometry : null, ku = k?.userData;
    const clump = ku?.perCard ? Math.max(0, Math.round((Math.min(k.drawRange.count, k.index.count) - ku.capIndex) / ku.perCard)) : 0;
    const brows = this.browCards?.mesh.visible ? Math.round(this.browCards.mesh.geometry.drawRange.count / this.browCards.B.userData.perCard) : 0;
    const bm = this.beardCards?.mesh, beard = bm?.visible ? Math.round(bm.geometry.drawRange.count / this.beardCards.B.userData.perCard) : 0;
    // (WP-HAIR3: the chains' rigs and how they were stepped last)
    // (WP-HAIRSWING: and the swing's level, how many steps it took)
    // (WP-HAIRCHAINS: and the locks' chains, by class)
    const chains = [...(this.chainRigs?.values() ?? [])].filter((R) => R.sim || R.locks.length).map((R) => {
      const s = R.sim ?? R.locks[0].sim;
      return { links: (R.sim ? R.ch.K * R.ch.N : 0) + R.locks.reduce((x, L) => x + L.sim.ch.K * L.sim.ch.N, 0), locks: R.locks.map((L) => L.cls + ':' + L.sim.ch.K), beard: !!R.beard, mode: R.mode, swing: s.swingLevel ?? 'none', swingSteps: s.swing?.steps ?? 0 };
    });
    // (WP-HAIRSTRANDS: the close rung's strands from the guides drawn now)
    const sg = this.scalpStrands?.visible ? this.scalpStrands.geometry : null;
    const strands = sg ? Math.round((Math.min(sg.drawRange.count, sg.index.count) / Math.max(1, sg.index.count)) * sg.userData.strands) : 0;
    return { mode: L.mode, shells: L.shells, cards: (this.cards?.visible ? cards : 0) + clump, draws, level: this.level, clump, cap: !!k && ku.capIndex > 0, brows, beard, chains, strands };
  }
}

/**
 * His hair drawn from his looks and groom (fig.hair): null when his face has no regions (a stand-in)
 * or no hair, beard or brows grow.
 */
export function attachHair(fig, looks) {
  const face = fig.lod?.find(([, k, i]) => k === 'person' && i === 2)?.[0]?.geometry;
  if (!face?.attributes?.aId || !face.index) {
    fig.hair?.dispose();
    fig.hair = null;
    return null;
  }
  const R = fig.hair ?? new HairRig(fig);
  R.set(looks);
  // (his hair being made in a worker: kept, drawn when it is in)
  if (!R.meshes.length && !R.waiting) {
    R.dispose();
    fig.hair = null;
    return null;
  }
  fig.hair = R;
  // (the camera that draws his body: his distance for the next frame; hooked once)
  const body = R.bodyMesh();
  if (body && !body.userData.hairHook) {
    const prev = body.onBeforeRender;
    body.onBeforeRender = function (r, s, cam, ...rest) {
      prev?.call(this, r, s, cam, ...rest);
      fig.hair?.seen(cam);
    };
    body.userData.hairHook = true;
  }
  return R;
}
