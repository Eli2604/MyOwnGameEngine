import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { BONES, BI, buildOf, restOf, buildNumbers, apeVariant, apeFiguresSettled, faceOf, primsOf } from './apeAnatomy.js';
import { sculptCreatureFace, sculptFaceFollow, creatureFaceLod, creatureFaceLight, creatureFaceMood, CREATURE_FACE } from './creatureFace.js';
import { poseOf, blendPose, solvePose } from './apePose.js';
import { LOD_K } from './creatureSculpt.js';
import { requestSculpt, sculptNow, SCULPT_WORKER } from './sculptClient.js';
import { ApeFace, apeFaceState } from './apeFace.js';
import { CREATURE_WX, COAT_WX_DECL, coatWeather } from './furShade.js';
import { COAT_VERT_DECL, COAT_VERTEX, COAT_FRAG_DECL, COAT_OFF, coatLook } from './furGroom.js';
import { patchShader } from './shaderPatch.js';
import { tiersOf } from './quality.js';
import { cullSkinned } from './culling.js';
import { flatRig, flatToLocal, localToFlat } from './boneRig.js';
import { clipOf, playClip } from '../rig/beastClips.js';
import { CoatCardRung, buildSculptCards, creatureRegions, coatsRead, dropCoatCards } from './coatCards.js';
import { COAT_RULES } from '../sim/coatCards.js';
import { FUR_RULES, hideRegions, hideGroom, kindFlows, beastGroom, ownGroomKey } from '../sim/kindGroom.js';
import { builtinGroomPresets, groomPresetOf } from '../sim/groomPresets.js';
import { resolveGroom } from '../sim/groom.js';
import { coatZones } from '../sim/coatZones.js';
import { furShadow, furShellDepth } from './furShadow.js';
import { furSelfShadow } from './furShade.js';

/**
 * The great apes drawn (sim/apes.js: w.apes; PLAN3 BY): sculpted, not put together
 * of tubes: each build's body one skin drawn round its anatomy (its figure's sculpt prims, a variant
 * a build: render/apeAnatomy.js; the scene waits for them, filesReady; the masses of its trunk, its muscles, its skull, its hands with their fingers; render/sculpt.js: melted
 * and meshed), over a skeleton of 37 bones posed by aims (render/apePose.js: the knuckles on the
 * ground, the hand to the mouth), eight of them its face's.
 *  - Its face moves (render/apeFace.js over operator/faceAnim.js, by the distance and the tier:
 *    faceNear, faceFar): it blinks (its upper lids turned down over its eyes), its brows go up and
 *    draw down, its lips part along the mouth's cut (render/creatureSculpt.js: the inside of the
 *    mouth, the teeth behind), drawn back off bared teeth in the display's threat, pushed out in
 *    a funnel to hoot, its lids heavy as it is groomed.
 *
 *  - Its coat: black hair in shells over the skin (longer on the arms, short on the crown, none
 *    on the face, the ears, the chest, the palms and the soles: bare black leathery skin with a
 *    sheen), a silverback's saddle of silver over his back and his haunches; each strand its own
 *    shade, dark at the root; the eyes wet and bright under the brow. Its coat zones (WP-APEFUR,
 *    FEAT-377: sim/coatZones.js, as the other creatures'): its species' coat in its entry
 *    (coats.<sp>.groom.zones) and an ape's own groom over it (m.groom), groomSculptFur.
 *  - Quality scales with the hardware (APE_TIERS by the quality preset: render/quality.js): the
 *    sculpt's grid (a finer skin, fingers apart and a face that reads on a better GPU), how many
 *    shells of hair, from how far the detail is kept. Three levels of detail by the distance, each
 *    its own sculpt of the same anatomy (the coarsest a few thousand triangles and no shells).
 *    Every level is sculpted off the main thread (render/sculptClient.js, a worker): all of a
 *    scene's builds asked for as soon as its apes are there, the coarsest first, so they are ready
 *    before one comes near; till a level has come the nearest one there is stands in (no hitch).
 *    Where there is no worker, made here, one a frame at most.
 *  - Two draws an ape near (its skin; its shells of hair, instanced, over the coarsest level: the
 *    nearest on high ~80k triangles in all), one more for what it carries (a
 *    branch, a handful of stems, a stone, held in its right hand) and for each thing thrown.
 *
 *   new ApeRenderer(parent); update(world, time, dt, eye); setQuality(preset); stats
 *   apeTemplate(build, tier)   the sculpt of a build (the tests)
 */
export const APE_TIERS = tiersOf('apes'); // (render/quality.js: the presets' `apes`)
const SPECIES_SIZE = { gorilla: 1, chimpanzee: 0.92 };

/* ───────────────────────────── the sculpts ───────────────────────────── */

const TEMPLATES = new Map();
/**
 * A build's sculpt at a tier: its rest, its levels of detail. Each level made off the main thread
 * (render/sculptClient.js: asked for as soon as an ape of the build is in the scene, coarsest
 * first: request(l), ready(l)); where there is no worker, made when first asked for (sculptLod).
 */
export function apeTemplate(build, tier = APE_TIERS.high) {
  const key = `${build}|${tier.cell}|${tier.shells}`;
  let T = TEMPLATES.get(key);
  if (T) return T;
  const B = buildNumbers(build);
  const rest = restOf(build);
  T = { build, B, rest, tier, lods: [null, null, null], furs: [null, null, null], data: [null, null, null], pending: [false, false, false], radius: 1.4 };
  T.sculptLod = (l) => (T.data[l] ??= sculptNow('ape', build, tier.cell * LOD_K[l]));
  T.ready = (l) => !!T.data[l];
  /** Asked of the worker (once); false: there is none (sculptLod makes it here). */
  T.request = (l) => {
    if (T.data[l] || T.pending[l]) return true;
    T.pending[l] = requestSculpt('ape', build, tier.cell * LOD_K[l], (M) => {
      T.pending[l] = false;
      T.data[l] ??= M;
    });
    return T.pending[l];
  };
  T.geometry = (l) => {
    if (T.lods[l]) return T.lods[l];
    return (T.lods[l] = skinGeometry(T.sculptLod(l), 0, 1.6));
  };
  /** The hair over level l: shells over the coarsest sculpt (cheap: its outline and its depth need no finer skin), fewer a level out, none at the far one. */
  T.furGeometry = (l) => {
    const n = l === 0 ? tier.shells : l === 1 ? Math.max(2, Math.ceil(tier.shells / 2)) : 0;
    if (!n || !T.data[2]) return null;
    return (T.furs[l] ??= skinGeometry(T.data[2], n, 1.6, true));
  };
  TEMPLATES.set(key, T);
  return T;
}

/**
 * A sculpt (render/creatureSculpt.js) as the skin's geometry (n 0), or as n shells of hair over it
 * (shells: true; instanced, aShell 1/n .. 1), its bones' weights, its hair (aHair: its length, how
 * bare). r: the bounding sphere's radius (m, round the middle of the body). render/monkeys.js too.
 */
export function skinGeometry(M, n, r = 1.6, shells = false) {
  {
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(M.position, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(M.normal, 3));
    g.setAttribute('color', new THREE.BufferAttribute(M.color, 3));
    g.setAttribute('skinIndex', new THREE.BufferAttribute(M.skinIndex, 4));
    g.setAttribute('skinWeight', new THREE.BufferAttribute(M.skinWeight, 4));
    const hair = new Float32Array(M.vertices * 2);
    for (let v = 0; v < M.vertices; v++) (hair[v * 2] = M.fur[v]), (hair[v * 2 + 1] = M.bare[v]);
    g.setAttribute('aHair', new THREE.BufferAttribute(hair, 2));
    // (its kind's groom over the hair, WP-FUR: neutral till its coat is read, groomSculptFur)
    g.setAttribute('aKindG', new THREE.BufferAttribute(Float32Array.from({ length: M.vertices * 4 }, (_, i) => (i % 4 === 3 ? 0 : 1)), 4));
    g.setAttribute('aKindF', new THREE.BufferAttribute(new Float32Array(M.vertices * 3), 3));
    g.setIndex(new THREE.BufferAttribute(M.index, 1));
    const sh = shells ? Float32Array.from({ length: n }, (_, i) => (i + 1) / n) : Float32Array.from({ length: n + 1 }, (_, i) => (n ? i / n : 0));
    g.setAttribute('aShell', new THREE.InstancedBufferAttribute(sh, 1));
    g.instanceCount = sh.length;
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, r / 2, 0), r);
    g.userData.triangles = M.triangles * sh.length;
    g.userData.shells = n;
    g.userData.face = !!M.face;
    return g;
  }
}

/* ───────────────────────────── the coat ───────────────────────────── */

/**
 * The hair's place (the colour pass's and the fur's shadow's, render/furShadow.js): out along the normal and along its kind's
 * flow (rules fur.json hide.lean), its length the groom's (aKindG.x), lying down a little; none over bare skin.
 */
export const APE_HAIR_OFFSET = `// (the shells out along the normal and the coat's flow, the hair lying down a little; none over bare skin)
float apeFur = aHair.x * aKindG.x * (1.0 - smoothstep(0.3, 0.7, aHair.y));
transformed += (normal + aKindF * ${FUR_RULES.hide.lean.toFixed(3)}) * aShell * apeFur;
transformed.y -= aShell * aShell * apeFur * 0.4;`;
let APE_DEPTH = null;
/** The hair's shells' depth (render/furShadow.js; an ape's and a monkey's): shared. */
const apeShellDepth = () => (APE_DEPTH ??= furShellDepth({ key: 'ape', decl: 'attribute float aShell;\nattribute vec2 aHair;\nattribute vec4 aKindG;\nattribute vec3 aKindF;', vertex: APE_HAIR_OFFSET }));

/** A species' coat groom as drawn (its kept preset, the Rig's, else its entry's): its object (a new one when it changes). */
const sculptCoat = (sp) => groomPresetOf(sp, sp) ?? builtinGroomPresets()[`${sp}/${sp}`]?.groom ?? null;
/** The zones a sculpt's coat reads (WP-APEFUR): an ape's own groom's when it has some, else its species' coat's in its entry. */
export const sculptZones = (K, own = null) => (own?.zones && typeof own.zones === 'object' && Object.keys(own.zones).length ? own.zones : K?.zones ?? null);
let GROOM_SEQ = 0;
/**
 * A sculpt's groom (the coarsest level's vertices, M): its species' coat K (its entry's, or its kept preset), an ape's own
 * groom over it (own: its regions field by field and its flow, sim/kindGroom.js beastGroom; its zones instead of the coat's),
 * the zones at each vertex's rest point (the sculpt's own frame: x its left, y up, z its nose). → { sp, flows, groom, flow,
 * paint, R (its regions), Z (its zones, sim/coatZones.js coatZones, or null), color (the shells' colours under the zones' paint,
 * or null), key }.
 */
function sculptGroom(M, sp, boneNames, K, own = null) {
  const B = beastGroom(K, builtinGroomPresets()[`${sp}/${sp}`]?.flow ?? null, own);
  const R = resolveGroom('animal', { species: sp, coat: sp }, B.groom, {}).regions;
  const flows = kindFlows(B.flow);
  const src = { count: M.vertices, normal: M.normal, skinIndex: M.skinIndex, skinWeight: M.skinWeight, own: (i) => M.fur[i] };
  const Z = coatZones(sculptZones(K, own));
  const P = M.position;
  if (Z) (src.zones = Z), (src.rest = (i) => [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]]);
  const names = hideRegions(src, boneNames, R, (i) => M.bare[i] > 0.5 || !(M.fur[i] > 0));
  const G = hideGroom(src, names, R, flows);
  let color = null;
  if (G.paint) {
    color = Float32Array.from(M.color);
    for (let i = 0; i < M.vertices; i++) {
      const w = G.paint[i * 4 + 3];
      if (w > 0) for (let k = 0; k < 3; k++) color[i * 3 + k] += (G.paint[i * 4 + k] - color[i * 3 + k]) * w;
    }
  }
  return { sp, flows, ...G, R, Z, color, key: ++GROOM_SEQ };
}
/** A sculpt's groom put on a shell geometry of its (its colours too: the zones' own, else the sculpt's). */
function putSculptGroom(g, G, M) {
  g.attributes.aKindG.array.set(G.groom);
  g.attributes.aKindF.array.set(G.flow);
  g.attributes.aKindG.needsUpdate = g.attributes.aKindF.needsUpdate = true;
  const C = g.attributes.color;
  if (G.color) {
    if (C.array === M.color || C.array.length !== G.color.length) g.setAttribute('color', new THREE.BufferAttribute(Float32Array.from(G.color), 3));
    else (C.array.set(G.color), (C.needsUpdate = true));
  } else if (C.array !== M.color) g.setAttribute('color', new THREE.BufferAttribute(M.color, 3));
  g.userData.kindSp = G.sp;
  g.userData.kindKey = G.key;
}
/**
 * Its kind's groom over a template's hair (WP-FUR; sim/kindGroom.js): its species' coat in its entry (the cards' too,
 * read once: coatsRead), each vertex's region by its bone, bare where the sculpt is (the face, the palms); its length
 * by region over the sculpt's own, its density, its tip, the way it lies. Put on every shell geometry of the template
 * (T.furs) as they are made. sp its species, boneNames the sculpt's bones. → whether it is on.
 * WP-APEFUR (FEAT-377): the coat zones (sim/coatZones.js) as on the other creatures: its species' coat's (coats.<sp>.groom.zones
 * in its entry, painted in the Rig's ✂ Groom on its stand-in: rig/groomPanel.js openPrimateGroom) on the template, made again
 * when the coat changes; F given (the figure), its own groom (F.m.groom: its regions, flow and zones over its kind's) on shell
 * geometries of its own (F.furOwn, kept on the template by its key: sim/kindGroom.js ownGroomKey, rules fur.json own.cache
 * of them), and its coat cards made again with its zones (dropCoatCards) when they change.
 */
export function groomSculptFur(T, sp, boneNames, F = null) {
  const M = T?.data?.[2];
  if (!M || !coatsRead()) return false;
  const K = sculptCoat(sp);
  if (T.kindGroom?.sp !== sp || T.kindGroom.src !== K) {
    T.kindGroom = { ...sculptGroom(M, sp, boneNames, K), src: K };
    T.own?.clear();
  }
  for (const g of T.furs) if (g && g.userData.kindKey !== T.kindGroom.key) putSculptGroom(g, T.kindGroom, M);
  if (F) sculptFurOwn(F, T, sp, boneNames, K, M);
  return true;
}
/** (WP-APEFUR) A figure's own groom (F.m.groom) on shells of its own: F.furOwn { G, furs } or null (its kind's). */
function sculptFurOwn(F, T, sp, boneNames, K, M) {
  const own = F.m?.groom ?? null;
  const key = own ? ownGroomKey(own) : '';
  const kk = T.kindGroom.key;
  if (key === (F.furOwnKey ?? '') && F.furKind === kk) return;
  F.furOwnKey = key;
  F.furKind = kk;
  let O = null;
  if (key) {
    T.own ??= new Map();
    O = T.own.get(key);
    if (!O) {
      O = { G: sculptGroom(M, sp, boneNames, K, own), furs: [null, null, null] };
      T.own.set(key, O);
      // (past the rules' count the oldest dropped: its figures keep their geometries)
      while (T.own.size > Math.max(1, FUR_RULES.own?.cache ?? 24)) T.own.delete(T.own.keys().next().value);
    }
  }
  F.furOwn = O;
  // (its cards made again by its rung with the zones it reads now)
  if (F.coatCards && F.cardZ !== (O?.G ?? T.kindGroom).Z) dropCoatCards(F);
}
/** (WP-APEFUR) The shells a figure draws at level l (dressFur; the tests): its own groom's (sharing the template's but for its groom and colours), else the template's. */
export function sculptFurOf(F, l) {
  const g0 = F.T.furGeometry(l);
  const O = F.furOwn;
  if (!g0 || !O) return g0;
  let g = O.furs[l];
  if (g && g.userData.base === g0) return g;
  g = new THREE.InstancedBufferGeometry();
  for (const [k, v] of Object.entries(g0.attributes)) g.setAttribute(k, v);
  g.setAttribute('aKindG', new THREE.BufferAttribute(new Float32Array(g0.attributes.aKindG.array.length), 4));
  g.setAttribute('aKindF', new THREE.BufferAttribute(new Float32Array(g0.attributes.aKindF.array.length), 3));
  g.setIndex(g0.index);
  g.instanceCount = g0.instanceCount;
  g.boundingSphere = g0.boundingSphere;
  Object.assign(g.userData, g0.userData, { base: g0, ownGroom: F.furOwnKey });
  putSculptGroom(g, O.G, F.T.data[2]);
  return (O.furs[l] = g);
}
/**
 * (WP-APEFUR) An ape's or a monkey's coat cards (render/coatCards.js buildSculptCards) by the groom it is drawn with: its own
 * (F.furOwn) or its kind's, their regions and zones (no card where its coat is shaved). render/monkeys.js too.
 */
export function sculptCards(F, sp, boneNames) {
  const G = F.furOwn?.G ?? F.T.kindGroom;
  F.cardZ = G?.Z ?? null;
  return buildSculptCards(F, F.T, F.T.data[2], boneNames, G?.R ?? apeRegions(sp), F.cardZ, G?.color ?? null);
}

const COATS = new Map();
/**
 * The coat: the skin and its shells of hair in one draw; bare skin leathery with a sheen; the eyes wet.
 * The hair takes the scene's light as hair does (a physical material's sheen: a soft glow along its
 * outline against the sun, and its share of the sky's and the ground's light from all round), so a
 * black coat reads as a dark coat in the light and not as a hole; its strands close in shade (each its
 * own, the difference fading as they come under a pixel: smooth fur, no salt and pepper).
 * On the WebGPU path its TSL port draws it (render/tslApeShell.js, gpuPath.json 'apes:144' tsl:ape, WP-APESHELL): the
 * same uniforms and attributes, its numbers fur.json apeShell (the GLSL's below as written; the sheen read from there).
 */
export const COAT_SHEEN = FUR_RULES.apeShell.sheen;
/** The sheen's colour for a hair's colour (linear rgb; as the shader has it: for the tests). */
export function hairSheen(c) {
  return c.map((v) => Math.min(COAT_SHEEN.max, v * COAT_SHEEN.k + COAT_SHEEN.add));
}
/** How a strand's shade differs from the coat's (min, max ×; the shader's: for the tests). */
export const STRAND_SHADE = [0.85 * 0.8, 1.15 * 1.1];
const SHEEN_GLSL = `min(diffuseColor.rgb * ${COAT_SHEEN.k.toFixed(3)} + ${COAT_SHEEN.add.toFixed(3)}, vec3(${COAT_SHEEN.max.toFixed(3)}))`;
export function coatMaterial(density = 440) {
  if (COATS.has(density)) return COATS.get(density);
  const m = new THREE.MeshPhysicalMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.6, metalness: 0, sheen: 1, sheenRoughness: COAT_SHEEN.roughness, sheenColor: 0xffffff });
  // (the weather on it: render/furShade.js CREATURE_WX, phase 5's)
  const U = { uDensity: { value: density }, uCoatWx: CREATURE_WX };
  // (a near one's own copy of it while its coat has a map: its own uCt, uCtOn in its userData.coatU, render/coatTraceFx.js; FEAT-243)
  patchShader(m, 'apes:144', function (sh) {
    Object.assign(sh.uniforms, U, this?.userData?.coatU ?? COAT_OFF);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aShell;\nattribute vec2 aHair;\nattribute vec4 aKindG;\nattribute vec3 aKindF;\nvarying float vShell;\nvarying vec3 vFP;\nvarying vec2 vHair;\nvarying vec4 vKindG;\n' + COAT_VERT_DECL)
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
${COAT_VERTEX}
vShell = aShell;
vFP = position;
vHair = aHair;
vKindG = aKindG;
${APE_HAIR_OFFSET}`,
      );
    sh.fragmentShader = sh.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
uniform float uDensity;
varying float vShell;
varying vec3 vFP;
varying vec2 vHair;
varying vec4 vKindG;
vec3 apeSheen = vec3(0.0);
float apeCover = 0.0;
float apeH(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
float apeN(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(apeH(i), apeH(i + vec3(1, 0, 0)), f.x), mix(apeH(i + vec3(0, 1, 0)), apeH(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(apeH(i + vec3(0, 0, 1)), apeH(i + vec3(1, 0, 1)), f.x), mix(apeH(i + vec3(0, 1, 1)), apeH(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
vec3 apeBump(vec3 sp, vec3 sn, vec2 dH, float fd) {
  vec3 sx = dFdx(sp), sy = dFdy(sp);
  vec3 r1 = cross(sy, sn), r2 = cross(sn, sx);
  float det = dot(sx, r1) * fd;
  vec3 g = sign(det) * (dH.x * r1 + dH.y * r2);
  return normalize(abs(det) * sn - g);
}`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
{
  float bareK = clamp(vHair.y, 0.0, 1.0);
  // the hair in tufts: as fine as strands close to, and from further off each a lock of them (twice as
  // broad at each step, never finer than a pixel or two: the coat stays shaggy at its edge at any distance)
  float px = length(fwidth(vFP));
  float sc = exp2(max(0.0, ceil(log2(max(px * uDensity * 0.75, 1e-4)))));
  vec3 cp = vFP * (uDensity / sc);
  vec3 q = floor(cp);
  if (vShell > 0.001) {
    if (bareK > 0.5 || vHair.x < 0.002) discard;
    float len = 0.35 + 0.65 * apeH(q);
    // (each a thin cone, anywhere in its cell: thinner to its tip; the shorter ones end below the outer shells; the dark skin shows between them)
    vec3 f = fract(cp) - 0.5 - (vec3(apeH(q + 1.3), apeH(q + 5.1), apeH(q + 8.7)) - 0.5) * 0.45;
    if (len < vShell || dot(f, f) > 0.16 * (1.0 - 0.8 * vShell / len)) discard;
    // (its kind's groom, WP-FUR: fewer strands where it is thin; its tip's shade)
    if (apeH(q + 9.1) > vKindG.y) discard;
    // each its own shade, a little lighter to its tip; the difference fading as the strands come
    // under a pixel (where it would flicker as salt and pepper): the coat's own colour there
    float grain = 1.0 - smoothstep(0.35, 1.5, px * uDensity);
    diffuseColor.rgb *= mix(1.0, (0.85 + 0.3 * apeH(q + 3.7)) * (0.8 + 0.3 * vShell), grain);
    diffuseColor.rgb *= mix(1.0, vKindG.z, vShell * grain);
    apeCover = grain;
    apeSheen = ${SHEEN_GLSL};
  } else if (vHair.y > 2.9) {
    // an eye (render/creatureSculpt.js: bare 3 + how far from its axis): the black pupil, the iris round it
    // (its fibres, darker at its rim), the white beyond (dark in an ape: vHair.x of the iris's colour)
    float r = vHair.y - 3.0;
    vec3 iris = diffuseColor.rgb * (0.75 + 0.5 * apeN(vFP * 2500.0));
    vec3 c = mix(vec3(0.003), iris, smoothstep(0.17, 0.21, r));
    c *= 1.0 - 0.5 * smoothstep(0.34, 0.44, r);
    diffuseColor.rgb = mix(c, diffuseColor.rgb * vHair.x, smoothstep(0.43, 0.49, r));
  } else if (vHair.y < 1.5) {
    // the skin: under the hair its roots, a shade darker than the strands; the hair's sheen on it
    diffuseColor.rgb *= mix(0.78, 1.0, bareK);
    apeSheen = ${SHEEN_GLSL} * (1.0 - bareK);
  }
}`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
if (vShell < 0.001 && vHair.y > 0.3 && vHair.y < 1.5) {
  // bare skin: leathery, creased (finer than a pixel: left smooth)
  float fpx = length(fwidth(vFP));
  // (fine creases, mostly across: the ridges of a ridged noise stretched sideways, faint; no lumps)
  float cr = 1.0 - abs(2.0 * apeN(vFP * vec3(60.0, 170.0, 60.0) + vec3(0.0, 3.0 * apeN(vFP * 25.0), 0.0)) - 1.0);
  float h = 0.00012 * cr * cr * (1.0 - smoothstep(0.1, 0.35, fpx * 170.0)) + 0.00004 * apeN(vFP * 900.0) * (1.0 - smoothstep(0.2, 0.6, fpx * 900.0));
  normal = apeBump(-vViewPosition, normal, vec2(dFdx(h), dFdy(h)) * 10.0 * clamp(vHair.y, 0.0, 1.0), faceDirection);
}`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
// (an eye wet; bare skin with a sheen; hair matt but for its tips)
// (an eye glassy; the mouth's inside wet; the teeth dull; bare skin leathery, a soft sheen; hair matt but for its tips)
roughnessFactor = vHair.y > 2.9 ? 0.04 : vHair.y > 2.1 ? 0.4 : vHair.y > 1.5 ? 0.22 : mix(0.75 - 0.3 * vShell, 0.55, clamp(vHair.y, 0.0, 1.0));`,
      )
      .replace(
        '#include <lights_physical_fragment>',
        `#include <lights_physical_fragment>
// (the hair's sheen; none on bare skin, an eye, the mouth)
material.sheenColor = apeSheen;`,
      )
      .replace('#include <common>', '#include <common>\n' + COAT_WX_DECL + '\n' + COAT_FRAG_DECL)
      // (close up its own coat's map: its one value off, the map's wet, mud, stains, sand and snow: FEAT-243)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n' + coatWeather('vShell', 'uCtOn.x') + '\n' + coatLook('vFP'))
      // (the coat's own shade, WP-FUR: its strands deep in it on its side away from the sun darker; render/furShade.js)
      .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\n' + furSelfShadow('vShell', 'apeCover'));
  });
  m.customProgramCacheKey = () => 'ape-coat-v8';
  m.userData.U = U;
  COATS.set(density, m);
  return m;
}

/* ───────────────────────────── what it holds ───────────────────────────── */

let HELD = null;
/** A branch torn off (its twigs, its leaves), a handful of stems, a stone: each a small mesh, its colours by vertex. */
function heldGeometries() {
  if (HELD) return HELD;
  const paint = (g, c) => {
    const n = g.attributes.position.count;
    const col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) col.set(c, i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    return g.index ? g.toNonIndexed() : g;
  };
  const bark = [0.12, 0.075, 0.04], leaf = [0.07, 0.17, 0.035], stem = [0.16, 0.26, 0.07], stone = [0.2, 0.19, 0.18];
  const M4 = (p, r, s = [1, 1, 1]) => new THREE.Matrix4().compose(new THREE.Vector3(...p), new THREE.Quaternion().setFromEuler(new THREE.Euler(...r)), new THREE.Vector3(...s));
  const parts = [paint(new THREE.CylinderGeometry(0.012, 0.022, 0.95, 7, 4).applyMatrix4(M4([0, 0.3, 0], [0, 0, 0.08])), bark)];
  for (const [y, a, L] of [[0.35, 0.9, 0.4], [0.5, -0.8, 0.36], [0.62, 0.5, 0.3], [0.7, -0.4, 0.26]]) {
    parts.push(paint(new THREE.CylinderGeometry(0.005, 0.01, L, 5).applyMatrix4(M4([Math.sin(a) * L * 0.42, y + Math.cos(a) * L * 0.42, 0.02 * a], [0, a * 2, -a])), bark));
    for (let k = 0; k < 5; k++) {
      const u = 0.35 + 0.16 * k, s = k % 2 ? 1 : -1;
      parts.push(paint(new THREE.SphereGeometry(0.06, 5, 3).applyMatrix4(M4([Math.sin(a) * L * u + 0.03 * s, y + Math.cos(a) * L * u, 0.04 * s], [0.6 * s, k, a], [1, 0.12, 0.5])), leaf));
    }
  }
  const branch = mergeGeometries(parts);
  const sp = [];
  for (let k = 0; k < 6; k++) {
    const a = k * 1.05, r = 0.012;
    sp.push(paint(new THREE.CylinderGeometry(0.004, 0.008, 0.5 + 0.06 * (k % 3), 5).applyMatrix4(M4([Math.cos(a) * r, 0.16, Math.sin(a) * r], [0.1 * Math.sin(a), 0, 0.1 * Math.cos(a)])), stem));
    sp.push(paint(new THREE.SphereGeometry(0.05, 5, 3).applyMatrix4(M4([Math.cos(a) * 0.04, 0.4 + 0.03 * (k % 3), Math.sin(a) * 0.04], [a, a * 2, 0.5], [1, 0.1, 0.4])), leaf));
  }
  const stems = mergeGeometries(sp);
  const rock = paint(new THREE.IcosahedronGeometry(0.085, 1), stone);
  const rp = rock.attributes.position;
  for (let i = 0; i < rp.count; i++) {
    const h = Math.sin(rp.getX(i) * 71 + rp.getY(i) * 37 + rp.getZ(i) * 53) * 0.5 + 0.5;
    rp.setXYZ(i, rp.getX(i) * (0.85 + 0.3 * h) * 1.2, rp.getY(i) * (0.8 + 0.3 * h) * 0.8, rp.getZ(i) * (0.85 + 0.3 * h));
  }
  rock.computeVertexNormals();
  return (HELD = { branch, stems, rock, mat: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, side: THREE.DoubleSide }) });
}

/* ───────────────────────────── one of them ───────────────────────────── */

/**
 * A clip by keys over its solved pose (FEAT-208, PLAN3 HM; rig/beastClips.js playClip): one saved under its species for
 * its act (m.anim), a cyclic one (walk, run …) by the sim's phase (m.phase), replacing, layered over or added to the
 * solve by its weight; each bone turned under its parent (render/boneRig.js flatRig). → whether one played. The
 * monkeys' too (render/monkeys.js).
 */
export function keyedOver(F, m, time) {
  F.phase = m.phase ?? 0;
  F.gait = m.anim === 'walk' || m.anim === 'run' ? m.anim : null;
  const K = clipOf(F, m.anim);
  if (!K) return false;
  flatToLocal(F.R, F.bones);
  playClip(F, K, time, null);
  localToFlat(F.R, F.bones);
  return true;
}

/** One ape's figure: its bones (each set in the ape's own frame by the pose's solve), its skin (once a level of its sculpt is there), what it holds, its face. */
function buildApe(m, tier) {
  const T = apeTemplate(buildOf(m.species, m.role), tier);
  const root = new THREE.Group();
  const bones = BONES.map(([n]) => {
    const o = new THREE.Bone();
    o.name = n;
    root.add(o);
    return o;
  });
  const inv = T.rest.map((p) => new THREE.Matrix4().makeTranslation(-p[0], -p[1], -p[2]));
  const skeleton = new THREE.Skeleton(bones, inv);
  const H = heldGeometries();
  const held = new THREE.Mesh(H.stems, H.mat);
  held.visible = false;
  held.castShadow = true;
  bones[BI.handR].add(held);
  // (keyable: its bones as a hierarchy for a clip by keys over the solve, kept under its species: FEAT-208)
  const R = flatRig(BONES.map(([n]) => n), (n) => BONES[BI[n]][1]);
  const F = { root, bones, skeleton, mesh: null, T, lod: -1, ape: true, held, heldKind: null, P: null, S: null, m, face: new ApeFace(m.seed), R, b: R.b, clipKey: `species:${m.species ?? 'gorilla'}`, phase: 0, gait: null };
  // (its face close up, WP-ANIMALHEADS3: human-like eyes with their whites, round pupils by the light, nostrils, lips; at
  // the close levels only: render/creatureFace.js, rules creatureFace.json under its species)
  const build = buildOf(m.species, m.role);
  F.close = sculptCreatureFace(F, m.species ?? 'gorilla', faceOf(build), T.rest, primsOf(build)?.head, BI);
  return F;
}

/** Its skin at level l (made now, or the worker's come). */
function skinApe(F, l) {
  const g = F.T.geometry(l);
  if (!F.mesh) {
    F.mesh = new THREE.SkinnedMesh(g, F.coatMat ?? coatMaterial());
    F.mesh.bind(F.skeleton, new THREE.Matrix4());
    F.mesh.receiveShadow = true;
    F.root.add(F.mesh);
    cullSkinned(F.mesh, { pad: 0.1 }); // (by its bones: render/culling.js)
  } else F.mesh.geometry = g;
  F.lod = l;
  F.mesh.castShadow = l < 2;
}

/**
 * Its hair (a second draw over the same skeleton): the shells over the coarsest level, for the
 * level its skin is at (none at the far one). → its triangles. render/monkeys.js too.
 */
export function dressFur(F, material) {
  // (its own copy of the coat while it has a map: render/coatTraceFx.js)
  if (F.coatMat) material = F.coatMat;
  // (WP-APEFUR: its own groom's shells when it has one)
  const g = F.lod >= 0 ? sculptFurOf(F, F.lod) : null;
  if (!g) {
    if (F.fur) F.fur.visible = false;
    return 0;
  }
  if (!F.fur) {
    F.fur = new THREE.SkinnedMesh(g, material);
    F.fur.bind(F.skeleton, new THREE.Matrix4());
    cullSkinned(F.fur, { pad: 0.05, hair: { attr: 'aHair', k: 1 } }); // (the shells stand off the skin by the hair's length)
    F.fur.castShadow = false;
    F.fur.receiveShadow = true;
    // (its hair's shadow as drawn on the tiers that cast the fur's, none below: render/furShadow.js, WP-FUR)
    furShadow(F.fur, apeShellDepth(), { own: true });
    F.root.add(F.fur);
  } else if (F.fur.geometry !== g) F.fur.geometry = g;
  if (F.fur.material !== material) F.fur.material = material;
  F.fur.visible = true;
  return g.userData.triangles ?? 0;
}

const Q = new THREE.Quaternion();

const APE_BONE_NAMES = BONES.map((b) => b[0]);
/** An ape's or a monkey's coat by region: its species' coat in its entry (render/coatCards.js). */
export const apeRegions = (sp) => creatureRegions('animal', { species: sp, coat: sp }, null, {});

export class ApeRenderer {
  constructor(parent) {
    this.parent = parent;
    this.group = new THREE.Group();
    this.group.name = 'apes';
    parent.add(this.group);
    this.figs = new Map();
    this.thrown = new Map();
    this.tier = APE_TIERS.high;
    this.world = null;
    this.stats = { apes: 0, drawn: 0, calls: 0, triangles: 0, ms: 0, sculptMs: 0, waiting: 0, faces: 0 };
    // their coats' guard-hair cards close up by the tier (render/coatCards.js; FEAT-334): their share of its budget
    this.coatCards = new CoatCardRung(COAT_RULES.share.apes);
  }

  /** The quality tier (render/view.js setQuality): the sculpts and the shells of another tier (the figures made again). */
  setQuality(preset) {
    this.coatCards.setTier(preset?.name);
    const t = APE_TIERS[preset?.name] ?? APE_TIERS.high;
    if (t === this.tier) return;
    this.tier = t;
    this.clear();
  }

  clear() {
    for (const F of this.figs.values()) {
      this.group.remove(F.root);
      F.skeleton.dispose();
    }
    this.figs.clear();
    for (const o of this.thrown.values()) this.group.remove(o);
    this.thrown.clear();
    this.asked = null;
  }

  /** The scene ready once its apes' figures (their builds' prims) are in, or given up on (render/sceneReady.js). */
  filesReady(world) {
    // (and a troop placed but not yet made: sim/apes.js makes it at the first step: FEAT-223)
    const builds = (world?.apes ?? []).map((m) => buildOf(m.species, m.role));
    for (const pr of world?.props ?? []) if (pr.type === 'apes' && !pr.troop) builds.push(buildOf(pr.params?.species === 'chimpanzee' ? 'chimpanzee' : 'gorilla', null));
    return !builds.length || apeFiguresSettled(builds);
  }

  /**
   * Every build of the scene's apes asked of the worker at once, each level from the coarsest
   * (render/sculptClient.js): ready by the time one comes near. Once per world (and tier).
   */
  prefetch(list) {
    this.asked ??= new Set();
    for (const m of list) {
      const b = buildOf(m.species, m.role);
      if (this.asked.has(b)) continue;
      this.asked.add(b);
      const T = apeTemplate(b, this.tier);
      for (const l of [2, 1, 0]) T.request(l);
    }
  }

  update(world, time, dt, eye) {
    const t0 = typeof performance !== 'undefined' ? performance.now() : 0;
    if (world !== this.world) {
      this.world = world;
      this.clear();
    }
    const list = world?.apes ?? [];
    const st = this.stats;
    st.apes = list.length;
    st.drawn = st.calls = st.triangles = st.waiting = st.faces = 0;
    st.sculptMs = 0;
    if (!list.length && !this.figs.size && !world?.apeThrown?.length) return;
    // (drawn once their builds' figures are read: the prims the sculpts are made of, render/apeAnatomy.js)
    for (const m of list) if (!apeVariant(buildOf(m.species, m.role))) return;
    const tier = this.tier;
    if (SCULPT_WORKER.on) this.prefetch(list);
    let sculpted = false;
    const live = new Set(list);
    for (const [m, F] of this.figs)
      if (!live.has(m)) {
        this.group.remove(F.root);
        F.skeleton.dispose();
        this.figs.delete(m);
      }
    const k = Math.min(1, Math.max(0, dt || 0.016) * 9);
    // (the finest level for the nearest few only: a troop all round the camera stays within the tier's means)
    const dist = (m) => (eye ? Math.hypot(eye.x - m.p[0], eye.y - m.p[1], eye.z - m.p[2]) : 0);
    let nearCut = Infinity;
    if (list.length > tier.near) {
      const ds = (this._ds ??= []);
      ds.length = 0;
      for (const m of list) ds.push(dist(m));
      ds.sort((a, b) => a - b);
      nearCut = ds[tier.near - 1];
    }
    const coatNear = [];
    for (const m of list) {
      const d = dist(m);
      let F = this.figs.get(m);
      if (m.hidden || d > tier.far) {
        if (F) F.root.visible = false;
        continue;
      }
      if (!F) {
        F = buildApe(m, tier);
        this.figs.set(m, F);
        this.group.add(F.root);
      }
      // its level of detail by the distance (bigger: from further): the one wanted once it is made
      // (off the main thread: till then the nearest one there is); with no worker, made here, one a frame at most
      const sz = (m.size ?? 1) * (SPECIES_SIZE[m.species] ?? 1);
      const want = d < tier.lod[0] * sz && d <= nearCut ? 0 : d < tier.lod[1] * sz ? 1 : 2;
      if (want !== F.lod) {
        const T = F.T;
        let l = -1;
        if (T.ready(want) || T.lods[want]) l = want;
        else if (T.request(want)) {
          // (the worker is at it: the nearest level that is there meanwhile, finer first)
          st.waiting++;
          for (const c of want === 0 ? [1, 2] : want === 1 ? [0, 2] : [1, 0]) if (l < 0 && T.ready(c)) l = c;
          if (l < 0) l = F.lod;
        } else if (!sculpted || F.lod < 0) {
          // (no worker: the coarsest first, there at once; the finer ones as it comes near)
          const tg = F.lod < 0 && !T.lods[want] ? 2 : want;
          const s0 = typeof performance !== 'undefined' ? performance.now() : 0;
          if (!T.lods[tg]) sculpted = true;
          T.geometry(tg);
          st.sculptMs += (typeof performance !== 'undefined' ? performance.now() : 0) - s0;
          l = tg;
        } else l = F.lod;
        if (l >= 0 && l !== F.lod) skinApe(F, l);
      }
      F.root.visible = !!F.mesh;
      if (!F.mesh) continue;
      // where it stands; its pose eased from the last to this one, solved, its bones set
      F.root.position.set(m.p[0], m.p[1], m.p[2]);
      F.root.rotation.set(0, m.yaw ?? 0, 0, 'YXZ');
      F.root.scale.setScalar(sz);
      const aim = poseOf(m, time);
      const cyclic = m.anim === 'walk' || m.anim === 'run' || m.anim === 'carry' || m.anim === 'climb';
      if (!F.P || F.anim === m.anim && cyclic) F.P = F.P && F.anim === m.anim ? blendPose(F.P, aim, Math.min(1, k * 3)) : aim;
      else blendPose(F.P, aim, k);
      F.anim = m.anim;
      // its face (operator/faceAnim.js through render/apeFace.js): by the distance and the tier; not on the coarsest level
      const jaw0 = F.P.jaw;
      const fc = F.lod < 2 && F.T.data[F.lod]?.face ? F.face.update(m, time, dt || 0.016, d, F.T.B.head * sz) : null;
      F.P.face = fc ? fc.bones : null;
      if (fc) (F.P.jaw = jaw0 + fc.jaw), st.faces++;
      F.S = solvePose(F.T.rest, F.P, F.S);
      F.P.jaw = jaw0;
      if (F.P.rootRoll) F.root.rotation.z = F.P.rootRoll;
      for (let i = 0; i < F.bones.length; i++) {
        const b = F.bones[i], p = F.S.pos[i], q = F.S.quat[i];
        b.position.set(p[0], p[1], p[2]);
        b.quaternion.set(q[0], q[1], q[2], q[3]);
      }
      keyedOver(F, m, time);
      // (its face close up on its eyes' bones as posed, at the close levels only; its pupils by the light: WP-ANIMALHEADS3)
      if (F.close) {
        creatureFaceLod(F.close, F.lod);
        sculptFaceFollow(F.close);
        // (WP-ANIMALFACE2: its pupils by its expression's mood too: creatureFace.json mood.expressions)
        creatureFaceMood(F.close, { mood: CREATURE_FACE.mood?.expressions?.[apeFaceState(m, time)] ?? null }, dt || 0);
        creatureFaceLight(F.close, dt || 0);
        if (F.close.face.on) st.calls += F.close.face.extras.length;
      }
      // what it holds, in its right hand
      const kind = m.carry?.kind ?? null;
      if (kind !== F.heldKind) {
        F.heldKind = kind;
        if (kind) {
          F.held.geometry = heldGeometries()[kind] ?? heldGeometries().stems;
          // (across the palm, its butt out of the fist)
          const r = F.T.rest;
          F.held.position.set(r[BI.fingAR][0] - r[BI.handR][0] + 0.02, r[BI.fingAR][1] - r[BI.handR][1], 0.0);
          F.held.rotation.set(Math.PI / 2 - 0.3, 0, 0.3);
        }
      }
      F.held.visible = !!kind && d < tier.lod[1] * 2;
      st.drawn++;
      coatNear.push({ F, m, d, size: 1, length: 1.4 });
      const furT = dressFur(F, coatMaterial());
      groomSculptFur(F.T, m.species ?? 'gorilla', APE_BONE_NAMES, F);
      st.calls += 1 + (furT ? 1 : 0) + (F.held.visible ? 1 : 0);
      st.triangles += (F.mesh.geometry.userData.triangles ?? 0) + furT;
    }
    // (the near ones' coat cards over the coarsest sculpt: by its species' coat in its entry, FEAT-334)
    this.coatStats = this.coatCards.apply(coatNear, (F, e) => coatsRead() && sculptCards(F, e.m.species ?? 'gorilla', APE_BONE_NAMES));
    // what was thrown: in the air, and where it lies
    const flying = world?.apeThrown ?? [];
    const seen = new Set(flying);
    for (const [T, o] of this.thrown)
      if (!seen.has(T)) {
        this.group.remove(o);
        this.thrown.delete(T);
      }
    for (const T of flying) {
      let o = this.thrown.get(T);
      if (!o) {
        const H = heldGeometries();
        o = new THREE.Mesh(H[T.kind] ?? H.branch, H.mat);
        o.castShadow = true;
        o.scale.setScalar(T.size ?? 1);
        this.thrown.set(T, o);
        this.group.add(o);
      }
      o.position.set(T.p[0], T.p[1], T.p[2]);
      o.rotation.set(T.rot[0], T.rot[1], T.landed ? Math.PI / 2 : T.rot[2]);
      st.calls++;
    }
    st.ms = (typeof performance !== 'undefined' ? performance.now() : 0) - t0;
    void Q;
  }

  dispose() {
    this.clear();
    this.parent.remove(this.group);
  }
}
