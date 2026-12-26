import * as THREE from 'three';
import { material as pbrMaterial, PBR, PBR_LAYERS } from './pbr.js';
import { patchShader } from './shaderPatch.js';
import { SETTLE_UNIFORMS, SETTLE_GLSL } from './settleCover.js';

/**
 * One material library (PLAN3 EI; docs/engine/engine-audit.md §10): every lit surface made by hand
 * (props, vehicles, buildings, ships, weapons, furniture) takes its material from here, by what it is
 * made of, so the same stuff looks the same everywhere, takes the rain, the dirt and the wear the same
 * way, and costs one program per kind of program instead of one material per mesh.
 *
 *   import { mat } from './materials.js';
 *   const plank = mat('wood');                                   // shared, cached
 *   const hull  = mat('paint', { color: 0x2b4a6b, wear: 0.4 });  // painted steel, chipped
 *   const pane  = mat('glass', { opacity: 0.3 });
 *   const lamp  = mat('ceramic', { emissive: 0xfff2d0, emissiveIntensity: 2 });
 *   const mine  = matUnique('paint', { color });                 // one of its own (its colour changed later)
 *
 * mat(kind, opts) -> THREE.MeshStandardMaterial (MeshPhysicalMaterial for carPaint), shared by every
 * caller with the same kind and options: never change its fields afterwards (matUnique for one that
 * is changed: it still shares the program). Its dispose() does nothing (others draw it);
 * releaseMaterials() frees them all. opts:
 *   color        the albedo (hex, CSS, THREE.Color, [r, g, b] sRGB); default the kind's. Kept in the
 *                physical range: a dielectric's between charcoal (0.03) and fresh snow (0.92), a
 *                metal's no darker than 0.45 (a metal's colour is its reflectance)
 *   rough, metal the kind's by default
 *   wet          wet of its own 0..1 (a deck awash); the scene's rain adds to it on what is out in it
 *   rain         how much the scene's rain reaches it (default 1; 0 under cover)
 *   settle       how much of the scene's settled cover it takes (render/settleCover.js: dust, sand; the snow × rain);
 *                default 1, 0 for glass, a mirror, a screen and what glows
 *   dirt, wear   0..1: grime in blotches and low down; chips and scuffs showing what is under
 *                (paint: the metal; wood: paler wood; steel: brighter bare steel)
 *   vary         the colour and roughness wandering over the surface (default the kind's)
 *   emissive, emissiveIntensity
 *   sheen        0..1: a cloth's soft rim at grazing angles (wool, velvet, satin: MeshPhysicalMaterial's sheen, the
 *                Charlie lobe; its colour the albedo's square root, as a dyed fibre's), sheenRough its roughness
 *                (default 0.6); untextured only (a garment's own weave: operator/clothFigure.js clothMaterial)
 *   maps         false: never the PBR library's textures (the tier decides otherwise)
 *   scale        the texture's size (× the layer's tile)
 *   instMotion   true: drawn on instances packed anew each frame by their owner (the city's traffic: their last poses by
 *                id, render/velocity.js InstanceMotion; the define VEL_INST_PREV, one program per three.js variant still)
 *   side, transparent, opacity, depthWrite, flatShading, vertexColors, map, alphaTest, envMapIntensity,
 *   … any other MeshStandardMaterial field is passed on (and is part of the cache key)
 *
 * MATERIAL_KINDS            the kinds: base colour (sRGB), roughness, metalness, the PBR layer that
 *                           textures it (render/pbr.js), how porous (darker when wet), what wear shows
 * setMaterialWeather(weather, { indoor, dt })   each frame (render/view.js): the scene's wetness
 *                           rises with the rain, dries slowly after
 * setMaterialQuality(preset)  the tier (render/quality.js `materials`: maps, detail)
 * materialStats()           { made, shared, hits, unique, kinds }
 *
 * The one shader patch ('mat', render/shaderPatch.js): the wandering colour, the wear, the dirt and
 * the wetness, in uniforms (uMatA, uMatB, uMatUnder per material; uMatWx shared: the scene's wetness
 * and the detail on or off), so every material of the library shares one program per three.js
 * variant (one for the plain ones, one for the textured, one transparent…).
 */

const L = (name) => PBR_LAYERS[PBR[name]];
// K(base sRGB, rough, metal, { layer (the PBR library's), lr (that layer's mean roughness), porous (0..1: darker when wet),
//   under [r, g, b, metal] (what wear shows; default the base paler), vary (0..1), maps (1: textured from the
//   medium tier up, 2: from high up), glass, physical })
const K = (base, rough, metal, o = {}) => ({ base, rough, metal, layer: o.layer ?? null, lr: o.lr ?? 0.85, porous: o.porous ?? 0.2, under: o.under ?? null, vary: o.vary ?? 0.5, maps: o.maps ?? 1, glass: !!o.glass, physical: o.physical ?? null });
const BARE_STEEL = [0.62, 0.63, 0.64, 1];
export const MATERIAL_KINDS = {
  // wood: sawn and weathered, dark (oak, stained), pale (pine, ply), varnished (furniture)
  wood: K([0.47, 0.33, 0.2], 0.72, 0, { layer: 'timberPlanks', lr: 0.8, porous: 0.6, under: [0.66, 0.52, 0.36, 0] }),
  woodDark: K([0.26, 0.17, 0.1], 0.62, 0, { layer: 'timberBeam', lr: 0.8, porous: 0.5, under: [0.5, 0.36, 0.22, 0] }),
  woodPale: K([0.7, 0.56, 0.38], 0.66, 0, { layer: 'timberPlanks', lr: 0.8, porous: 0.6, under: [0.82, 0.7, 0.52, 0] }),
  varnish: K([0.4, 0.25, 0.14], 0.32, 0, { layer: 'timberPlanks', lr: 0.8, porous: 0.1, under: [0.6, 0.45, 0.3, 0], maps: 2 }),
  // metals (a metal's colour is its reflectance: never dark; dark iron is its scale, half metal)
  steel: K([0.62, 0.63, 0.65], 0.35, 1, { layer: 'steel', lr: 0.33, porous: 0, under: [0.75, 0.76, 0.77, 1], maps: 2 }),
  iron: K([0.24, 0.24, 0.25], 0.6, 0.55, { layer: 'wroughtIron', lr: 0.6, porous: 0.05, under: [0.55, 0.55, 0.56, 1] }),
  // blued, parkerised or anodised (a gun's steel, a launcher, black hardware): the coat dark, half metal
  gunmetal: K([0.17, 0.18, 0.19], 0.45, 0.6, { porous: 0, under: [0.6, 0.61, 0.62, 1], vary: 0.3 }),
  rust: K([0.42, 0.22, 0.11], 0.86, 0.2, { layer: 'iron', lr: 0.6, porous: 0.3, under: [0.3, 0.29, 0.29, 0.8] }),
  brass: K([0.86, 0.7, 0.4], 0.3, 1, { porous: 0, under: [0.95, 0.82, 0.55, 1], vary: 0.6 }),
  bronze: K([0.66, 0.46, 0.28], 0.38, 1, { porous: 0, under: [0.85, 0.64, 0.4, 1], vary: 0.7 }),
  copper: K([0.93, 0.62, 0.5], 0.3, 1, { porous: 0, under: [0.98, 0.72, 0.6, 1], vary: 0.6 }),
  gold: K([1.0, 0.8, 0.42], 0.22, 1, { porous: 0, vary: 0.3 }),
  silver: K([0.96, 0.95, 0.92], 0.2, 1, { porous: 0, vary: 0.3 }),
  pewter: K([0.66, 0.66, 0.64], 0.42, 1, { porous: 0, vary: 0.6 }),
  aluminium: K([0.9, 0.91, 0.92], 0.38, 1, { porous: 0, vary: 0.4 }),
  chrome: K([0.8, 0.81, 0.82], 0.07, 1, { porous: 0, vary: 0.1 }),
  // masonry
  stone: K([0.56, 0.53, 0.48], 0.86, 0, { layer: 'stoneAshlar', lr: 0.85, porous: 0.5 }),
  rock: K([0.48, 0.46, 0.42], 0.9, 0, { layer: 'rock', lr: 0.9, porous: 0.45 }),
  brick: K([0.55, 0.3, 0.22], 0.88, 0, { layer: 'brick', lr: 0.9, porous: 0.55 }),
  concrete: K([0.57, 0.56, 0.53], 0.9, 0, { layer: 'concrete', lr: 0.9, porous: 0.5 }),
  plaster: K([0.82, 0.8, 0.74], 0.9, 0, { layer: 'plaster', lr: 0.9, porous: 0.4 }),
  terracotta: K([0.66, 0.37, 0.24], 0.8, 0, { layer: 'clay', lr: 0.6, porous: 0.5 }),
  // glazed and glass
  ceramic: K([0.86, 0.84, 0.8], 0.14, 0, { porous: 0, vary: 0.2 }),
  glass: K([0.86, 0.9, 0.92], 0.04, 0, { porous: 0, vary: 0, glass: true }),
  // silvered glass (a mirror seen without a reflection of its own: the sky's light in it, render/reflections.js)
  mirror: K([0.9, 0.92, 0.93], 0.03, 1, { porous: 0, vary: 0.05 }),
  // man-made
  plastic: K([0.5, 0.5, 0.5], 0.42, 0, { porous: 0, under: null, vary: 0.3 }),
  plasticMatte: K([0.5, 0.5, 0.5], 0.72, 0, { porous: 0.05, vary: 0.35 }),
  rubber: K([0.07, 0.07, 0.07], 0.88, 0, { porous: 0.1, vary: 0.4 }),
  paint: K([0.6, 0.6, 0.6], 0.45, 0, { porous: 0.05, under: BARE_STEEL, vary: 0.35 }),
  carPaint: K([0.5, 0.5, 0.5], 0.38, 0, { porous: 0, under: BARE_STEEL, vary: 0.1, physical: { clearcoat: 1, clearcoatRoughness: 0.06 } }),
  screen: K([0.03, 0.035, 0.04], 0.15, 0, { porous: 0, vary: 0 }),
  // soft
  fabric: K([0.5, 0.46, 0.4], 0.95, 0, { layer: 'cloth', lr: 0.95, porous: 0.9, vary: 0.5, maps: 2 }),
  canvas: K([0.7, 0.64, 0.52], 0.92, 0, { layer: 'burlap', lr: 0.92, porous: 0.9, maps: 2 }),
  leather: K([0.32, 0.19, 0.11], 0.55, 0, { layer: 'leather', lr: 0.55, porous: 0.5, under: [0.5, 0.34, 0.2, 0], maps: 2 }),
  rope: K([0.62, 0.52, 0.36], 0.92, 0, { layer: 'rope', lr: 0.9, porous: 0.8, maps: 2 }),
  straw: K([0.74, 0.6, 0.32], 0.9, 0, { layer: 'straw', lr: 0.9, porous: 0.7 }),
  paper: K([0.86, 0.85, 0.8], 0.9, 0, { porous: 0.8, vary: 0.3 }),
  // organic
  bone: K([0.82, 0.77, 0.64], 0.55, 0, { porous: 0.3, vary: 0.6 }),
  organic: K([0.5, 0.35, 0.2], 0.6, 0, { porous: 0.3, vary: 0.6 }), // food, wax, horn, what grows
  foliage: K([0.22, 0.32, 0.12], 0.7, 0, { porous: 0.2, vary: 0.6 }),
  soot: K([0.04, 0.035, 0.03], 0.95, 0, { porous: 0.3, vary: 0.5 }),
};
export const MATERIAL_KIND_NAMES = Object.keys(MATERIAL_KINDS);

// the tier (render/quality.js `materials`): maps 0 none, 1 the large surfaces' (kinds maps 1), 2 all; detail the wandering, dirt and wear
const Q = { maps: 2, detail: 1 };
/** The shared uniforms: x the scene's wetness (0..1), y the detail on (1) or off (0). */
export const MAT_GLOBAL = { uMatWx: { value: new THREE.Vector4(0, 1, 0, 0) } };

export function setMaterialQuality(P) {
  const m = P?.materials ?? P ?? {};
  Q.maps = m.maps ?? 2;
  Q.detail = m.detail ?? 1;
  MAT_GLOBAL.uMatWx.value.y = Q.detail;
}

/**
 * The scene's wetness (render/view.js, each frame): towards the rain's (sim weather.rain mm/h; 6 and
 * more: soaked) in about half a minute, drying in some minutes after it; none indoors or in snow.
 */
export function setMaterialWeather(weather = {}, { indoor = false, dt = 1 / 30 } = {}) {
  const v = MAT_GLOBAL.uMatWx.value;
  // (weather.ambient: the air's degrees C; under 0.5 it snows, as render/view.js reads it)
  const cold = (weather.ambient ?? 15) < 0.5;
  const target = indoor || cold ? 0 : Math.min(1, Math.max(0, weather.rain ?? 0) / 6);
  const k = target > v.x ? 0.1 : 0.01; // (per second: wet in half a minute, dry over minutes)
  v.x += (target - v.x) * Math.min(1, k * Math.max(0, dt));
  if (weather.wet != null) v.x = Math.max(0, Math.min(1, weather.wet));
  return v.x;
}

const MAT_GLSL = /* glsl */ `
uniform vec4 uMatA;     // x wet (own), y dirt, z wear, w vary
uniform vec4 uMatB;     // x porous, y takes the rain, z the kind's roughness, w takes the settled cover
uniform vec4 uMatUnder; // what wear shows: rgb (linear), metalness
uniform vec4 uMatWx;    // x the scene's wetness, y detail
varying vec3 vMatO;
varying vec3 vMatN;
varying vec3 vMatW;
float matH(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float matN(vec3 x) {
  vec3 i = floor(x), f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(matH(i), matH(i + vec3(1, 0, 0)), f.x), mix(matH(i + vec3(0, 1, 0)), matH(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(matH(i + vec3(0, 0, 1)), matH(i + vec3(1, 0, 1)), f.x), mix(matH(i + vec3(0, 1, 1)), matH(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}`;

const MAT_FRAG = /* glsl */ `
{
  vec3 mNw = normalize(vMatN);
  float mDet = uMatWx.y;
  float mN1 = 0.5, mN2 = 0.5;
  if (mDet > 0.5 && uMatA.w + uMatA.y + uMatA.z > 0.0) {
    mN1 = matN(vMatO * 1.7);
    mN2 = matN(vMatO * 7.3 + 17.0);
  }
  float mN = mN1 * 0.65 + mN2 * 0.35;
  // the colour and the roughness wander (a flat colour reads as plastic)
  diffuseColor.rgb *= 1.0 + uMatA.w * (mN - 0.5) * 0.45;
  roughnessFactor = clamp(roughnessFactor * (1.0 + uMatA.w * (mN2 - 0.5) * 0.4), 0.03, 1.0);
  // wear: chips and scuffs show what is under
  float mWr = uMatA.z * mDet * smoothstep(0.66, 0.8, mN2 * 0.75 + mN1 * 0.4);
  diffuseColor.rgb = mix(diffuseColor.rgb, uMatUnder.rgb, mWr);
  metalnessFactor = mix(metalnessFactor, uMatUnder.w, mWr);
  roughnessFactor = mix(roughnessFactor, 0.45, mWr * 0.5);
  // dirt: darker, browner and duller in blotches and on what faces sideways and down
  float mDk = uMatA.y * smoothstep(0.3, 0.8, mN1 + 0.25 * (0.5 - 0.5 * mNw.y)) * mix(0.6, 1.0, mDet);
  diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.52, 0.47, 0.4), mDk);
  roughnessFactor = mix(roughnessFactor, 0.95, mDk * 0.6);
  metalnessFactor *= 1.0 - 0.5 * mDk;
  // wet: the scene's rain on what faces up and out (streaked), the material's own; the porous darker
  float mUp = smoothstep(-0.2, 0.9, mNw.y);
  float mWt = clamp(uMatA.x + uMatWx.x * uMatB.y * mix(0.4, 1.0, mUp) * (0.7 + 0.6 * mN2), 0.0, 1.0);
  diffuseColor.rgb *= 1.0 - 0.55 * uMatB.x * mWt;
  roughnessFactor = mix(roughnessFactor, mix(0.06, 0.2, mN2), mWt * 0.85);
  // the settled layer (render/settleCover.js: dust, sand, the snow on what is out in it), on what faces up
  settleCover(diffuseColor.rgb, roughnessFactor, metalnessFactor, vMatW, mNw, uMatB.w * (uSetK.x > 1.5 ? uMatB.y : 1.0), 0.0);
}`;

const MAT_PATCH = function (shader) {
  const U = this.userData.matU;
  shader.uniforms.uMatA = U.uMatA;
  shader.uniforms.uMatB = U.uMatB;
  shader.uniforms.uMatUnder = U.uMatUnder;
  shader.uniforms.uMatWx = MAT_GLOBAL.uMatWx;
  Object.assign(shader.uniforms, SETTLE_UNIFORMS);
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\nvarying vec3 vMatO;\nvarying vec3 vMatN;\nvarying vec3 vMatW;')
    .replace(
      '#include <project_vertex>',
      `#include <project_vertex>
{
  vec4 mP = vec4(transformed, 1.0);
  vec3 mNo = objectNormal;
  #ifdef USE_INSTANCING
  mP = instanceMatrix * mP;
  mNo = mat3(instanceMatrix) * mNo;
  #endif
  // (the object's own metres: its pattern moves with it, the same size however it is scaled)
  vMatO = mP.xyz * vec3(length(modelMatrix[0].xyz), length(modelMatrix[1].xyz), length(modelMatrix[2].xyz));
  vMatN = mat3(modelMatrix) * mNo;
  vMatW = (modelMatrix * mP).xyz;
}`,
    );
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', `#include <common>\n${MAT_GLSL}\n${SETTLE_GLSL}`)
    .replace('#include <lights_physical_fragment>', `${MAT_FRAG}\n#include <lights_physical_fragment>`);
};

const toColor = (c, fallback) => {
  if (c == null) return new THREE.Color().setRGB(fallback[0], fallback[1], fallback[2], THREE.SRGBColorSpace);
  if (c.isColor) return c.clone();
  if (Array.isArray(c)) return new THREE.Color().setRGB(c[0], c[1], c[2], THREE.SRGBColorSpace);
  return new THREE.Color(c);
};
const lum = (c) => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b; // (linear)
/** A colour (linear, THREE.Color) kept in the physical range for a metalness. */
export function physicalAlbedo(c, metal) {
  const out = c.clone();
  const l = lum(out);
  if (metal >= 0.9) {
    // a metal no darker than ~0.45 sRGB (0.17 linear)
    if (l < 0.17) {
      if (l < 1e-4) out.setRGB(0.17, 0.17, 0.17);
      else out.multiplyScalar(0.17 / l);
    }
  } else {
    // a dielectric between charcoal (0.03 sRGB ~ 0.0023 linear: ~0.002) and fresh snow (0.92 sRGB ~ 0.83 linear)
    const lo = 0.0025;
    if (l < lo) {
      if (l < 1e-5) out.setRGB(lo, lo, lo);
      else out.multiplyScalar(lo / l);
    }
    const mx = Math.max(out.r, out.g, out.b);
    if (mx > 0.83) out.multiplyScalar(0.83 / mx);
  }
  if (Math.max(out.r, out.g, out.b) > 1) out.multiplyScalar(1 / Math.max(out.r, out.g, out.b));
  return out;
}

// the options handled here; any other is a MeshStandardMaterial field passed on
const OWN = new Set(['color', 'rough', 'roughness', 'metal', 'metalness', 'wet', 'rain', 'settle', 'dirt', 'wear', 'vary', 'maps', 'scale', 'emissive', 'emissiveIntensity', 'side', 'transparent', 'opacity', 'depthWrite', 'name', 'sheen', 'sheenRough', 'instMotion']);
const keyVal = (v) => (v == null ? '' : v.isTexture ? `T${v.uuid}` : v.isColor ? v.getHexString() : typeof v === 'object' ? JSON.stringify(v) : String(v));
const CACHE = new Map();
const STATS = { made: 0, shared: 0, hits: 0, unique: 0, kinds: {} };
const noDispose = function () {};

function resolve(kind, o) {
  const k = MATERIAL_KINDS[kind];
  if (!k) throw new Error(`materials.mat: no kind '${kind}' (one of: ${MATERIAL_KIND_NAMES.join(', ')})`);
  const metal = o.metal ?? o.metalness ?? k.metal;
  const color = physicalAlbedo(toColor(o.color, k.base), metal);
  const rough = Math.max(0.02, Math.min(1, o.rough ?? o.roughness ?? k.rough));
  const glass = k.glass;
  const transparent = o.transparent ?? (glass || (o.opacity != null && o.opacity < 1));
  const extra = {};
  for (const [f, v] of Object.entries(o)) if (!OWN.has(f) && v !== undefined) extra[f] = v;
  const textured = !!k.layer && o.maps !== false && !extra.map && !extra.vertexColors && Q.maps >= k.maps && !transparent;
  return {
    k, kind, metal, color, rough, glass, transparent, textured, extra,
    opacity: o.opacity ?? (glass ? 0.25 : 1),
    side: o.side ?? THREE.FrontSide,
    depthWrite: o.depthWrite ?? !transparent,
    wet: o.wet ?? 0,
    rain: o.rain ?? 1,
    // (the settled cover: glass, a mirror, a screen and what glows shed it, or are wiped)
    settle: o.settle ?? (k.glass || kind === 'mirror' || kind === 'screen' || o.emissive != null ? 0 : 1),
    dirt: o.dirt ?? 0,
    wear: o.wear ?? 0,
    vary: o.vary ?? (textured ? 0 : k.vary),
    scale: o.scale ?? 1,
    sheen: textured ? 0 : Math.max(0, Math.min(1, o.sheen ?? 0)),
    sheenRough: Math.max(0.05, Math.min(1, o.sheenRough ?? 0.6)),
    emissive: o.emissive != null ? new THREE.Color(o.emissive) : null,
    emissiveIntensity: o.emissiveIntensity ?? 1,
    instMotion: !!o.instMotion,
  };
}

function keyOf(r) {
  const parts = [r.kind, r.color.getHexString(), r.rough.toFixed(3), (+r.metal).toFixed(3), r.transparent ? 1 : 0, r.opacity.toFixed(3), r.side, r.depthWrite ? 1 : 0, r.wet.toFixed(2), r.rain.toFixed(2), r.settle.toFixed(2), r.dirt.toFixed(2), r.wear.toFixed(2), r.vary.toFixed(2), r.scale.toFixed(3), r.textured ? 1 : 0, r.emissive ? r.emissive.getHexString() : '', r.emissive ? r.emissiveIntensity.toFixed(3) : '', r.sheen ? `s${r.sheen.toFixed(2)}/${r.sheenRough.toFixed(2)}` : ''];
  if (r.instMotion) parts.push('inst');
  for (const f of Object.keys(r.extra).sort()) parts.push(`${f}=${keyVal(r.extra[f])}`);
  return parts.join('|');
}

function build(r) {
  const { k } = r;
  let m;
  if (r.textured) {
    // the PBR library's textured surface, tinted to this colour and roughness (the tint: the colour
    // over the layer's own mean; the pattern in the object's metres, however it is scaled)
    const base = L(k.layer).base;
    const lin = (x) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4);
    const tint = new THREE.Color(Math.min(3, r.color.r / lin(base[0])), Math.min(3, r.color.g / lin(base[1])), Math.min(3, r.color.b / lin(base[2])));
    m = pbrMaterial(k.layer, { color: tint, roughness: r.rough / k.lr, metalness: r.metal, space: 'scaled', scale: r.scale, dirt: 0.3 + r.dirt, moss: 0, decal: 0, side: r.side });
  } else if (k.physical || r.sheen > 0) {
    m = new THREE.MeshPhysicalMaterial({ color: r.color, roughness: r.rough, metalness: r.metal, ...k.physical });
    if (r.sheen > 0) {
      // (the fibres' soft rim, tinted as a dyed fibre's: the albedo's square root)
      m.sheen = r.sheen;
      m.sheenColor.setRGB(Math.sqrt(r.color.r), Math.sqrt(r.color.g), Math.sqrt(r.color.b));
      m.sheenRoughness = r.sheenRough;
    }
  } else {
    m = new THREE.MeshStandardMaterial({ color: r.color, roughness: r.rough, metalness: r.metal });
  }
  m.transparent = r.transparent;
  m.opacity = r.opacity;
  m.side = r.side;
  m.depthWrite = r.depthWrite;
  if (r.emissive) {
    m.emissive.copy(r.emissive);
    m.emissiveIntensity = r.emissiveIntensity;
  }
  if (Object.keys(r.extra).length) m.setValues(r.extra);
  // (instances re-packed each frame: their last poses by their owner, read by the velocity's chunk; WP-TAA4)
  if (r.instMotion) m.defines = { ...(m.defines ?? {}), VEL_INST_PREV: '' };
  m.name = `mat:${r.kind}`;
  m.userData.matKind = r.kind;
  const under = k.under ? toColor(k.under.slice(0, 3)) : r.color.clone().multiplyScalar(1.35);
  m.userData.matU = {
    uMatA: { value: new THREE.Vector4(r.wet, r.dirt, r.wear, r.vary) },
    // (a textured one takes the cover in the PBR library's own patch: not twice)
    uMatB: { value: new THREE.Vector4(k.porous, r.rain, r.rough, r.textured ? 0 : r.settle) },
    uMatUnder: { value: new THREE.Vector4(under.r, under.g, under.b, k.under ? k.under[3] : r.metal) },
  };
  patchShader(m, 'mat', MAT_PATCH);
  STATS.made++;
  STATS.kinds[r.kind] = (STATS.kinds[r.kind] ?? 0) + 1;
  return m;
}

/** A material of the library, shared: see the top of this file. */
export function mat(kind, opts = {}) {
  const r = resolve(kind, opts);
  const key = keyOf(r);
  let m = CACHE.get(key);
  if (m) {
    STATS.hits++;
    return m;
  }
  m = build(r);
  m.userData.matSrc = { kind, opts };
  m.userData.matShared = true;
  m.dispose = noDispose;
  // (a clone is one of its own, with the patch: three's clone drops the patch)
  m.clone = () => matUnique(kind, opts);
  CACHE.set(key, m);
  STATS.shared++;
  return m;
}

/** One of its own (its fields changed later: a colour by team, a flicker), the same program as mat()'s. */
export function matUnique(kind, opts = {}) {
  const m = build(resolve(kind, opts));
  // (what it was made from: a builder's mesh baked into a library file keeps its look, objects/bakedObjects.js; FEAT-200)
  m.userData.matSrc = { kind, opts };
  m.clone = () => matUnique(kind, opts);
  STATS.unique++;
  return m;
}

/** Is it one of the library's shared materials (not to be changed or disposed of)? */
export const isSharedMaterial = (m) => !!m?.userData?.matShared;

/** Every shared material freed (their programs released) and the cache emptied. */
export function releaseMaterials() {
  for (const m of CACHE.values()) THREE.Material.prototype.dispose.call(m);
  CACHE.clear();
}

export function materialStats() {
  return { ...STATS, cached: CACHE.size, kinds: { ...STATS.kinds } };
}
