import * as THREE from 'three';
import { matUnique } from '../render/materials.js';
import { patchShader } from '../render/shaderPatch.js';
import { FUR_VERT_DECL, furVertTan, FUR_FRAG_DECL, FUR_FRAG_COLOUR, furUniforms } from '../render/furShade.js';
import { TRACE_GLSL, traceUniformValues } from './traceFig.js';
import { CARD_RULES, bakeStrandAtlas } from './hairCards.js';

/**
 * The hair cards' one material (FEAT-342, AAA A7; the cards and the cap of operator/hairCards.js, the brow cards): the
 * material library's 'organic' (render/materials.js matUnique: no hand-made lit material), patched as 'hairCards:card'.
 * Kept apart from operator/hairGroom.js's own shell and card materials. Its numbers: src/files/rules/hairCards.json.
 *  - **The picture**: the strand atlas (hairCards.js bakeStrandAtlas, one DataTexture made at load, mipmapped), each card
 *    one of its slots; alpha × (1 + mipBoost × the mip level) so the strands do not thin to nothing far off; the tips fade.
 *    The cap: strands combed along it (~1 mm apart), opaque inside the hairline.
 *  - **The edges**: alpha to coverage where the target has samples (uHcMsaa 1: the editor stage's MSAA HDR target on high
 *    and ultra, an antialiased canvas); else a stable dither (interleaved gradient noise) against the alpha, so a card
 *    without MSAA is neither a hard slab nor a fragment drawn wherever its coverage is above 2 %.
 *  - **Two lobes** (Marschner-style, per directional light): R, white, shifted towards the root (shiftR), and TRT,
 *    tinted by the hair's colour (its absorption), shifted towards the tip (shiftTRT) and wider, both Gaussians in the
 *    longitudinal half angle along the strand's tangent; R by cos(φ/2) round it, TRT towards the light's side; the
 *    library's own direct specular taken out (a card is no plastic sheet); the backlight scatter through the strands.
 *  - **Self-shadow**: how deep a fragment is in the hair (its card's layer, 0 the scalp .. 1 the outer shell, and behind
 *    the atlas's front strand) as strands of opacity, less where the light reaches the hair's outside (the card's
 *    outward normal towards the light): exp(-depth × (1 - lit × light's side)) on the direct light; the indirect light
 *    darkened towards the inner layers (ao).
 *  - Wet and snow, rime (render/furShade.js FUR_FRAG_COLOUR), the wind's bend and flutter, the trace map (his trace
 *    chunks, given by hairGroom.js) as on the old cards.
 *
 *   hairCardMaterial({ trace, traceAfter })  → the material (userData.hair: its uniforms)
 *   cardMsaa(U, renderer)                   → U.uHcMsaa set by the target being drawn into (the meshes' onBeforeRender)
 *   strandAtlasTexture()                    → the atlas (shared, made once)
 */
let ATLAS = null;
export function strandAtlasTexture() {
  if (ATLAS) return ATLAS;
  const T = bakeStrandAtlas(CARD_RULES.atlas);
  const t = new THREE.DataTexture(T.data, T.w, T.h, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  t.generateMipmaps = true;
  t.colorSpace = THREE.NoColorSpace;
  t.name = 'hairStrandAtlas';
  t.needsUpdate = true;
  return (ATLAS = t);
}

/** Alpha to coverage where the target being drawn into has samples (else the dither): set before each draw. */
export function cardMsaa(U, r) {
  const t = r?.getRenderTarget?.();
  const on = t ? (t.samples ?? 0) > 0 : !!r?.getContext?.()?.getContextAttributes?.()?.antialias;
  U.uHcMsaa.value = on ? 1 : 0;
}

/** (no trace map given: nothing wet, stained or frizzed by it) */
const NO_TRACE = 'float trWet = 0.0;float frz = 0.0;vTrW = vec2(0.0);vTrS = vec4(0.0);vTrX = vec2(0.0);';

export const HAIR_CARD_VERT = `${TRACE_GLSL}
varying vec2 vTrW;
varying vec2 vTrX;
varying vec4 vTrS;
uniform vec3 uFlow;
uniform float uTime;
uniform vec2 uFurWx;
uniform float uCardW;
attribute vec3 aRoot;
attribute vec3 aTip;
attribute vec3 aSide;
attribute vec4 aCard;
attribute vec4 aLay;
varying vec3 vRoot;
varying vec3 vTip;
varying float vOut;
varying vec2 vCard;
varying vec4 vLay;
varying vec3 vCapP;
varying vec3 vCapS;
varying vec3 vHcOut;
${FUR_VERT_DECL}`;

export const HAIR_CARD_FRAG = `uniform sampler2D uHairAtlas;
uniform vec4 uHcAtlas;
uniform vec4 uHcAlpha;
uniform float uHcMsaa;
uniform vec4 uHcShade;
uniform vec4 uHcSpec;
uniform vec4 uHcSelf;
varying vec2 vTrW;
varying vec2 vTrX;
varying vec4 vTrS;
varying vec3 vRoot;
varying vec3 vTip;
varying float vOut;
varying vec2 vCard;
varying vec4 vLay;
varying vec3 vCapP;
varying vec3 vCapS;
varying vec3 vHcOut;
${FUR_FRAG_DECL}
float hcDepth = 1.0;
float hcThick = 0.0;
float hcHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
// (interleaved gradient noise: a dither that holds still on the screen)
float hcIgn(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }`;

/** After color_fragment: the card's picture from the atlas (or the cap's combed strands), its edge, its depth in the hair. */
export const HAIR_CARD_COLOUR = `float furOut = vOut;
{
  float hcA = 1.0;
  vec3 hcC = vec3(0.0);
  if (vLay.z > 0.5) {
    // the cap: strands combed along it, about a millimetre apart; opaque inside the hairline, soft at it
    vec3 hcS = vCapS / max(length(vCapS), 1e-6);
    float hcK = floor(dot(vCapP, hcS) * 900.0);
    hcA = clamp(vLay.w, 0.0, 1.0);
    hcC = pow(vRoot, vec3(2.2)) * (0.72 + 0.3 * hcHash(vec2(hcK, 3.1)));
    hcDepth = 0.0;
  } else {
    // the card: its slot of the strand atlas (alpha, depth, root-tip, id)
    float hcU = clamp(vCard.x, 0.03, 0.97);
    vec2 hcUv = vec2((vLay.y + hcU) / uHcAtlas.x, clamp(vCard.y, 0.0, 1.0));
    vec4 hcT = texture2D(uHairAtlas, hcUv);
    vec2 hcD = fwidth(hcUv * uHcAtlas.yz);
    float hcMip = max(0.0, log2(max(max(hcD.x, hcD.y), 1e-4)));
    hcA = clamp(hcT.r * (1.0 + uHcAtlas.w * hcMip), 0.0, 1.0);
    hcA *= 1.0 - smoothstep(uHcAlpha.y, 1.0, vCard.y);
    hcDepth = hcT.g;
    hcC = mix(pow(vRoot, vec3(2.2)), pow(vTip, vec3(2.2)), smoothstep(0.0, 1.0, vCard.y * 0.75 + hcT.b * 0.25));
    hcC *= 0.84 + 0.32 * hcT.a;
  }
  // (the trace map: stained or matted, sand caught in it, this strand's wet)
  hcC = mix(hcC, vTrS.rgb * 0.7 + hcC * 0.45, clamp(vTrS.w * 1.2, 0.0, 1.0));
  if (hcHash(vec2(vLay.y + vCard.x * 40.0, floor(vCard.y * 40.0))) < vTrW.y * 0.5) hcC = vec3(0.5, 0.42, 0.28);
  furWetL = vTrW.x;
  // the edge: by coverage where there are samples, else a still dither against the alpha
  if (hcA < uHcAlpha.x) discard;
  if (uHcMsaa < 0.5) {
    if (hcA < hcIgn(gl_FragCoord.xy)) discard;
    hcA = 1.0;
  }
  diffuseColor.rgb = hcC;
  diffuseColor.a = hcA;
  // how deep in the hair, in strands of opacity: its card's layer, and behind the atlas's front strand
  hcThick = (1.0 - clamp(vLay.x, 0.0, 1.0)) * uHcSelf.x + (1.0 - hcDepth) * uHcSelf.y;
}
${FUR_FRAG_COLOUR}`;

/**
 * After lights_fragment_end: the two lobes (R and TRT) along the strand, shifted along the tangent; the self-shadow on
 * the direct light; the scatter from behind; the indirect light darker in the inner layers.
 */
export const HAIR_CARD_LIGHT = `{
  float hcAo = mix(uHcSelf.w, 1.0, clamp(vLay.x + 0.35 * hcDepth, 0.0, 1.0));
  reflectedLight.indirectDiffuse *= hcAo;
  reflectedLight.indirectSpecular *= hcAo;
  // (a card is no plastic sheet: the library's direct specular out, the strands' own lobes in)
  reflectedLight.directSpecular = vec3(0.0);
#if NUM_DIR_LIGHTS > 0
  vec3 hcV = normalize(vViewPosition);
  vec3 hcTn = normalize(vFurTan);
  vec3 hcOut = normalize(vHcOut);
  float hcWet = max(clamp(uFurWx.x, 0.0, 1.0), furWetL);
  vec3 hcSpec = vec3(0.0);
  vec3 hcScat = vec3(0.0);
  float hcShSum = 0.0;
  for (int hi = 0; hi < NUM_DIR_LIGHTS; hi++) {
    vec3 hcL = directionalLights[hi].direction;
    vec3 hcLc = directionalLights[hi].color;
    float sinL = clamp(dot(hcTn, hcL), -1.0, 1.0);
    float sinV = clamp(dot(hcTn, hcV), -1.0, 1.0);
    // the longitudinal half angle, and the azimuth round the strand
    float thH = 0.5 * (asin(sinL) + asin(sinV));
    vec3 hcLp = hcL - hcTn * sinL;
    vec3 hcVp = hcV - hcTn * sinV;
    float cosPhi = dot(hcLp, hcVp) * inversesqrt(max(dot(hcLp, hcLp) * dot(hcVp, hcVp), 1e-6));
    // R (shiftR, towards the root) and TRT (shiftTRT, towards the tip): Gaussian lobes, sharper when wet
    float bR = uHcShade.z / (1.0 + hcWet);
    float bT = uHcShade.w / (1.0 + 0.5 * hcWet);
    float dR = (thH - uHcShade.x) / bR;
    float dT = (thH - uHcShade.y) / bT;
    float mR = exp(-0.5 * dR * dR) / (bR * 2.5066283);
    float mT = exp(-0.5 * dT * dT) / (bT * 2.5066283);
    float nR = 0.25 * sqrt(clamp(0.5 + 0.5 * cosPhi, 0.0, 1.0));
    // (TRT: through the strand and back, tinted by what it absorbs; strongest towards the light's side)
    vec3 lobeTRT = sqrt(max(diffuseColor.rgb, vec3(1e-4))) * exp(3.65 * cosPhi - 3.98);
    float cosL = sqrt(max(0.0, 1.0 - sinL * sinL));
    // the self-shadow by this light: deeper in is darker, less where the light reaches the hair's outside
    float lit = clamp(dot(hcOut, hcL) * 0.5 + 0.5, 0.0, 1.0);
    float sh = exp(-hcThick * (1.0 - uHcSelf.z * lit));
    hcShSum += sh;
    hcSpec += hcLc * sh * cosL * (mR * nR * uHcSpec.x * furGloss + mT * uHcSpec.y * lobeTRT);
    // the light through the strands from behind, towards the eye (a rim round the head against the sun)
    float bs = pow(clamp(dot(-hcL, hcV), 0.0, 1.0), 4.0) * uHcSpec.z * (0.25 + 0.75 * furOut);
    hcScat += hcLc * diffuseColor.rgb * bs * sh;
  }
  reflectedLight.directDiffuse = reflectedLight.directDiffuse * uHcSpec.w * (hcShSum / float(NUM_DIR_LIGHTS)) + hcScat;
  reflectedLight.directSpecular += hcSpec * (0.35 + 0.65 * max(furOut, 0.3));
#endif
}`;

/** The material: one per figure's hair (its wind, weather and trace map its own); chunks: his trace map's (hairGroom.js). */
export function hairCardMaterial({ trace = null, traceAfter = '' } = {}) {
  const R = CARD_RULES, A = R.atlas, SH = R.shade, SF = R.self;
  const U = {
    uFlow: { value: new THREE.Vector3() },
    uTime: { value: 0 },
    uCardW: { value: 1 },
    ...furUniforms([80, 0.2, 0.25, 0.7]),
    ...traceUniformValues(),
    uHairAtlas: { value: strandAtlasTexture() },
    uHcAtlas: { value: new THREE.Vector4(A.slots, A.w, A.h, R.alpha.mipBoost) },
    uHcAlpha: { value: new THREE.Vector4(R.alpha.cut, R.alpha.tipFade, 0, 0) },
    uHcMsaa: { value: 1 },
    uHcShade: { value: new THREE.Vector4(SH.shiftR, SH.shiftTRT, SH.betaR, SH.betaTRT) },
    uHcSpec: { value: new THREE.Vector4(SH.specR, SH.specTRT, SH.scatter, SH.diffuse) },
    uHcSelf: { value: new THREE.Vector4(SF.layer, SF.strand, SF.lit, SF.ao) },
  };
  // (the library's organic: no colour of its own wandering, no dirt or settled cover; both sides; edges by coverage)
  const m = matUnique('organic', { color: 0xffffff, rough: 0.9, metal: 0, vary: 0, settle: 0, maps: false, side: THREE.DoubleSide });
  m.alphaToCoverage = true;
  m.userData.hair = U;
  const tr = trace ? trace.replace(/TR_OUT/g, 'ct') : NO_TRACE;
  patchShader(m, 'hairCards:card', (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\n${HAIR_CARD_VERT}`)
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
float ct = aCard.x;
${tr}
float wet = max(clamp(uFurWx.x, 0.0, 1.0), trWet);
// (its width across the lock, wider when fewer; wet: narrower, clumped)
transformed += aSide * (aCard.y - 0.5) * uCardW * (1.0 - 0.4 * wet) * (1.0 + 0.4 * frz);
vCard = vec2(aCard.y, ct);
vOut = ct;
vRoot = aRoot;
vTip = aTip;
vLay = aLay;
vCapP = position;
vCapS = aSide * 1000.0;
vHcOut = normalize(transformedNormal);
${furVertTan('normalize(cross(normal, aSide) + vec3(1e-6))')}`,
      )
      .replace(
        '#include <project_vertex>',
        `{
  // the wind's bend by the square of how far along, a flutter per card (the brows and the cap: none, aCard.w 0)
  float hcBend = ct * ct * min(1.0, aCard.w * 4.0);
  transformed += uFlow * hcBend * 1.2 * (1.0 - 0.5 * wet);
  transformed += normal * sin(uTime * 7.0 + aCard.z * 61.0 + ct * 5.0) * length(uFlow) * hcBend * 0.012;
}
#include <project_vertex>`,
      );
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\n${HAIR_CARD_FRAG}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n${HAIR_CARD_COLOUR}\n${traceAfter}`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>\n${HAIR_CARD_LIGHT}`);
  });
  return m;
}
