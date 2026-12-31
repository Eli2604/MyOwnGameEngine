import * as THREE from 'three';
import { matUnique } from '../render/materials.js';
import { patchShader } from '../render/shaderPatch.js';
import { FUR_VERT_DECL, furVertTan, FUR_FRAG_DECL, FUR_FRAG_COLOUR, furUniforms, wetGloss } from '../render/furShade.js';
import { TRACE_GLSL, traceUniformValues } from './traceFig.js';
import { CARD_RULES, bakeStrandAtlas } from './hairCards.js';
import { DOM_U } from '../render/hairOpacity.js';
import { figureCloseShadow } from '../render/figureShadow.js';
import { velocityWriting, isVelocityTarget } from '../render/velocity.js';
import { LIVE } from '../render/quality.js';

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
 *  - **The deep opacity map** (FEAT-346, WP-HAIRSHADOW; render/hairOpacity.js, high and ultra): where it holds the hair
 *    near the camera, the sun's light through exp(-k × the hair's opacity in front of the fragment towards the sun) in
 *    place of the layer's guess (the strand behind the atlas's front one as before). One texture read a fragment, behind
 *    a uniform (uHcDom.x: off on medium and below, no program of its own); the brows (single strands with a share of the
 *    highlights below 1) neither in it nor shaded by it.
 *  - **WP-HAIR2** (AAA-10: "a smooth brown helmet"): each card its own value (cardVary: lock against lock) and each
 *    strand its own (strandVary, the atlas's id, which holds its lock's shade); the highlights broken up along the strands
 *    (shiftJitter by the strand's and the card's id); the roots darker (rootDark); the shading normal the card's outward
 *    one on both faces (no back face lit from inside); the flyaways (aLay.z 2) one strand down the middle of a thin card
 *    (its share of the two highlights aLay.w: a flyaway's 1, a brow hair's hairCards.json brows.spec, WP-BROWFIX2: every
 *    hair of a brow lies the same way, so a highlight along all of one brow and none along the other drew two colours);
 *    the cap's hairline broken into hairs (each strand of the cap its own threshold: alpha.hairline), its stripes fading
 *    where finer than a pixel; the solid level (low: uHcSolid.x) cut hard into opaque clumps, no dither; with the TAA on
 *    (VEL_OUT) the dither moves each frame (uHcFrame) so the history averages it into soft strands (and the cards write
 *    a low reactive value, alpha.reactive, so the history is kept).
 *  - **The edge without sparkle** (WP-AGESKIN2; hairCards.json alpha.edge): the lobes widened by how much the strand's tangent
 *    turns across a pixel (specular anti-aliasing), the highlights scaled by the fragment's own coverage (a strand's faint edge
 *    not lit as a whole strand), each strand's highlight shift faded out where the strands are finer than a pixel, and without
 *    the TAA the coverage sharpened before the still dither (fewer lone pixels along the fringe and the hairline).
 *  - **The edge without speckle** (WP-AGESKIN3; alpha.edge.crisp): with MSAA (human.html's canvas, the skin SSS's target) the
 *    cards' coverage went to alpha to coverage as it was, and the GPU dithers a partial coverage over a fixed pattern: the grey
 *    (or brown) hairline a still salt-and-pepper of single pixels. The coverage is sharpened to its own pixel first ((a − mid) /
 *    fwidth(a) + 0.5: 0 or 1 inside and between the strands, a one-pixel ramp across each strand's edge), with MSAA always
 *    and without it where there is no TAA (before the still dither: the dither then on the edges only).
 *  - **Soft strands again** (WP-HAIRSOFT; crisp.soft): sharpened whole, a card's soft see-through inside (strands finer than a
 *    pixel, the atlas's mips averaging them) went all in or all out at mid: hard white shards of short grey hair. A card's ramp is
 *    now at least crisp.soft of alpha wide (a resolved strand's edge, its alpha changing faster, still the pixel's own), so its
 *    inside stays partly covered and its faint edge (under mid − soft/2) still empty; the cap and the single strands as before.
 *  - **Blended where no TAA averages it** (WP-SCALPHAIR2; hairCards.json alpha.blend): alpha to coverage on D3D11 through ANGLE
 *    (the lead's Radeon 780M) resolves a partial coverage over a fixed screen pattern, and without MSAA the still dither does
 *    the same: the hairline, the fringe and a card's soft inside a speckle of lone pixels however the coverage was tuned before it
 *    (WP-AGESKIN3, WP-HAIRSOFT). On WebGL2 where the TAA does not write the velocity (the editor stage: human.html, the Rig, the
 *    labs; the game with the TAA off) each draw is blended by its coverage instead (uHcMsaa 2: no sharpening, no dither, no
 *    alpha to coverage; depth written), after the opaque things (the meshes' renderOrder, alpha.blend.order); the shells and
 *    the fine strand cards (operator/hairGroom.js) the same way. With the TAA writing the velocity, and on WebGPU, as before.
 *    The cap's strands (their threshold, value and shift) fade where a strand covers fewer than cap.fine pixels, and the TRT lobe
 *    is tinted by the hair's colour to shade.trtTint (1: as dark as the hair; it was its square root, a pale tan plate on a dark
 *    card facing the key light).
 *  - Wet and snow, rime (render/furShade.js FUR_FRAG_COLOUR), the wind's bend and flutter, the trace map (his trace
 *    chunks, given by hairGroom.js) as on the old cards.
 *  - **Body hair in the cold and wet** (WP-HAIRCOLD, FEAT-421; operator/bodyHairFig.js sets them, 0 elsewhere): a single strand's
 *    (aLay.z 2) aLay.y its wet group and length (operator/bodyHairCards.js cardLayY); uBhWet the four groups' wet (trunk, arms,
 *    legs, hands): the card as wet as its own part of him (into the trace's wet, vTrW.x: no new varying); uBhUp (x the chill's
 *    goose bumps, y the lift at full chill, rad: bodyHair.json cards.coldTilt − tilt): the hair turned about its root, off the
 *    skin, by y × max(0, x − its wet), before skinning. The brows and flyaways have both 0: unchanged.
 *
 *   hairCardMaterial({ trace, traceAfter })  → the material (userData.hair: its uniforms)
 *   cardMsaa(U, renderer)                   → U.uHcMsaa set by the target being drawn into (2: blended, WP-SCALPHAIR2), U.uHcFrame the
 *                                            frame, the material's edge state (edgeDraw) for the draw (the meshes' onBeforeRender)
 *   blendsEdges(renderer)                   → whether this draw blends the hair's edges (WebGL2, the velocity not being written)
 *   edgeDraw(material, blend)               the material's blending and alpha to coverage for one draw (the shells' too)
 *   HAIR_ORDER                              the meshes' renderOrder ({ cards, shells }: hairCards.json alpha.blend.order)
 *   strandAtlasTexture()                    → the atlas (shared, made once)
 *   strandDraw(U, renderer)                 (WP-HAIRSTRANDS) the close rung's strands' draw: opaque, never blended, no alpha to
 *                                            coverage; uHcMsaa by the target's samples (the meshes' onBeforeRender)
 *
 * **Strands from the guides** (WP-HAIRSTRANDS, round 386; FEAT-463 stage 1; operator/scalpStrands.js, hairCards.json strands):
 * aLay.z 3, a strand on a thin ribbon: opaque across it (its edges the geometry's, resolved by the frame's MSAA samples: the
 * stage's canvas or its 4-sample SSS target, never a coverage the GPU dithers over a fixed pattern, nor blended), its tip thinned
 * by a hash cut along its own length (uHcStrand.x from where, .y cuts along it: in the strand's space, not the screen's), root to
 * tip in its colours, the roots darker (rootDark), its value by its seed (cardVary), a whole share of the highlights; and the
 * cap under the strands darkened by uHcStrand.w × its cover (its opacity: the groom's density in the hairline) and its share of
 * the highlights by the same, so no pale scalp shows between them (0 where no strands are drawn: the cards' cap as before).
 * **The cap as the strands' mass** (WP-HAIRSTRANDS2, round 401; hairCards.json strands.capUnder): drawn as the innermost roots
 * (their colour × (1 − rootDark) × (1 − cover 0.55), the deepest self-shadow) the cap the strands half cover at 0.5 m read as a
 * black sheet, its edge the scalp mask's per-vertex step (the ICT head's triangles: hard and jagged). Under the strands
 * (uHcStrand.z 1, set with .w where they are drawn) it is their mass: towards their tip's colour (capUnder.tip; the cap's aTip
 * now the groom's tip), shaded as a strand capUnder.depth out, capUnder.spec of the two highlights along its comb, cover 0.15;
 * its edge at capUnder.mid ± a two-octave value noise on its own place (hcVN, capUnder.noise, .scale) over ± capUnder.soft.
 * **The hairline in metres** (WP-HAIRLINE, round 409): that edge was ~1.3 mm of height along the head's triangles, a hard line at
 * 0.5-1 m. The cap's aCard.x is now the metres inside the hairline (operator/hairline.js hairlineDist, as the strands' roots), and
 * under the strands its coverage smoothstep(capUnder.band, that + two finer noises), broken into streaks along its comb
 * (capUnder.streak, faded to the plain ramp where a streak is under px pixels): a ~12 mm band thinning out to the skin.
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

/** (WP-SCALPHAIR2) The hair meshes' draw order: after the opaque things they blend over (hairCards.json alpha.blend.order). */
// (WP-HAIRSTRANDS: strands, the close rung's opaque strands from the guides: hairCards.json strands.order)
export const HAIR_ORDER = Object.freeze({ cards: 1, shells: 2, strands: CARD_RULES.strands?.order ?? 0, ...(CARD_RULES.alpha.blend?.order ?? {}) });

/**
 * (WP-SCALPHAIR2) Whether this draw blends the hair's edges by their coverage: on WebGL2 unless the TAA is writing the velocity
 * into the target (render/velocity.js: then its moving dither, averaged by the history). Not on WebGPU (its own port, the dither).
 */
export function blendsEdges(r) {
  if (!r?.isWebGLRenderer) return false;
  return !(velocityWriting() && isVelocityTarget(r.getRenderTarget?.()));
}

/**
 * (WP-SCALPHAIR2) A hair material's edge for one draw (set in the mesh's onBeforeRender, which three runs before it sets the
 * material's state): blended (src alpha over, the alpha kept as coverage), no alpha to coverage; else as it was made (alpha to
 * coverage, no blending). Neither is in the program's key (three's needsProgramChange), so no program is made again.
 */
export function edgeDraw(m, blend) {
  if (!m) return;
  m.blending = blend ? THREE.CustomBlending : THREE.NormalBlending;
  m.blendEquation = THREE.AddEquation;
  m.blendSrc = THREE.SrcAlphaFactor;
  m.blendDst = THREE.OneMinusSrcAlphaFactor;
  m.blendSrcAlpha = THREE.OneFactor;
  m.blendDstAlpha = THREE.OneMinusSrcAlphaFactor;
  m.alphaToCoverage = !blend;
}

/** (WP-SCALPHAIR2) each hair card material by its uniforms (cardMsaa is given the uniforms; the depth passes swap the mesh's material). */
const MAT_OF = new WeakMap();

/**
 * Alpha to coverage where the target being drawn into has samples (else the dither): set before each draw. WP-SCALPHAIR2: where
 * the edges blend (blendsEdges) uHcMsaa 2 and the material blended for the draw.
 */
export function cardMsaa(U, r) {
  const t = r?.getRenderTarget?.();
  const on = t ? (t.samples ?? 0) > 0 : !!r?.getContext?.()?.getContextAttributes?.()?.antialias;
  const blend = blendsEdges(r);
  U.uHcMsaa.value = blend ? 2 : on ? 1 : 0;
  const m = MAT_OF.get(U);
  if (m && r?.isWebGLRenderer) edgeDraw(m, blend);
  if (U.uHcFrame) U.uHcFrame.value = (r?.info?.render?.frame ?? 0) % 64;
}

/**
 * (WP-HAIRSTRANDS) The close rung's strands (operator/scalpStrands.js) for one draw: opaque (their alpha is 0 or 1: the tip's
 * hash cut), never blended (WP-SCALPHAIR2's blend is for the cards' partial coverage), no alpha to coverage (nothing for the GPU
 * to dither over its fixed pattern): their edges are the triangles', resolved by the target's MSAA samples. uHcMsaa by those
 * samples (1: the sharpening, a no-op on 0 or 1; 0: the dither, which never cuts an alpha of 1). Set in the mesh's onBeforeRender.
 */
export function strandDraw(U, r) {
  const t = r?.getRenderTarget?.();
  const on = t ? (t.samples ?? 0) > 0 : !!r?.getContext?.()?.getContextAttributes?.()?.antialias;
  U.uHcMsaa.value = on ? 1 : 0;
  const m = MAT_OF.get(U);
  if (m && r?.isWebGLRenderer) edgeDraw(m, false);
  if (m) m.alphaToCoverage = false;
  if (U.uHcFrame) U.uHcFrame.value = (r?.info?.render?.frame ?? 0) % 64;
}

/** (WP-AGESKIN3) The edge's sharpening's ramp, pixels (hairCards.json alpha.edge.crisp.px), written into the program. */
const CRISP_PX = CARD_RULES.alpha.edge.crisp.px.toFixed(3);
/** (WP-SCALPHAIR) The cap's strands a metre across its comb (hairCards.json cap.stripes; was 900), written into the program. */
const CAP_STRIPES = (CARD_RULES.cap.stripes ?? 900).toFixed(1);
/** (WP-SCALPHAIR2) The pixels a cap strand covers where its own threshold, value and shift fade in (hairCards.json cap.fine). */
const CAP_FINE = (CARD_RULES.cap.fine ?? [1.5, 4]).map((x) => x.toFixed(3));
/** (WP-SCALPHAIR2) The TRT lobe's tint: the hair's colour to this power (hairCards.json shade.trtTint; was 0.5). */
const TRT_TINT = (CARD_RULES.shade.trtTint ?? 0.5).toFixed(3);

/* ------------------------------------------------- WP-HAIRSCATTER: TT and dual scattering ------------------------------------------------- */

/** (WP-HAIRSCATTER, FEAT-477) The light through and between the strands (hairCards.json scatter). */
export const SCATTER = CARD_RULES.scatter ?? { tiers: {}, tt: 0, ttTint: 0.75, ttAzim: 6, ttWidth: 0.5, fwd: 0, df: 0, db: 0, strands: 1, spread: 0.15 };
/** ∫ f(cos φ) dφ round the strand (midpoint rule). */
function ringInt(f, n = 720) {
  let s = 0;
  for (let i = 0; i < n; i++) s += f(Math.cos(-Math.PI + ((i + 0.5) * 2 * Math.PI) / n));
  return (s * 2 * Math.PI) / n;
}
/** The TRT azimuth's integral round the strand (its energy a unit strength): exp(3.65 cos φ − 3.98). */
export const TRT_RING = ringInt((c) => Math.exp(3.65 * c - 3.98));
/** The TT azimuth's normaliser: exp(−k (1 + cos φ)) × this integrates to 1 round the strand. */
export const TT_NORM = 1 / ringInt((c) => Math.exp(-SCATTER.ttAzim * (1 + c)));
/** The weight of the scattering for a tier's figureLadder (render/quality.js LIVE): scatter.tiers by its hairCards step, 0 off. */
export function hairScatterWeight(ladder = LIVE.figureLadder) {
  const w = SCATTER.tiers?.[String(ladder?.hairCards ?? 0)];
  return Math.max(0, Math.min(1, +w || 0));
}
/** The scattering's uniforms (one set a material): uHcTT, uHcMs from the rules; uHcMs2.w the tier's weight, read at each upload. */
function scatterUniforms() {
  const S = SCATTER;
  const ms2 = new THREE.Vector4(S.spread, TRT_RING, S.ttWidth, 0);
  return {
    uHcTT: { value: new THREE.Vector4(S.tt, S.ttTint, S.ttAzim, TT_NORM) },
    uHcMs: { value: new THREE.Vector4(S.fwd, S.df, S.db, S.strands) },
    // (a getter: the tier's weight each frame, the program the same on every tier)
    uHcMs2: {
      get value() {
        ms2.w = hairScatterWeight();
        return ms2;
      },
      set value(v) {
        if (v && v !== ms2) ms2.copy(v);
      },
    },
  };
}
const gauss = (d, b) => Math.exp(-0.5 * (d / b) ** 2) / (b * 2.5066283);
/**
 * (WP-HAIRSCATTER) The cards' lobes for one directional light, per channel, as the shader (HAIR_CARD_LIGHT) computes them: for the
 * tests and the docs. thH the longitudinal half angle, cosPhi the azimuth's cosine, back dot(−L, V), sh the self-shadow (the
 * light's direct fraction), dc the hair's linear colour [r, g, b], out how far out along the card, w the tier's weight (0: the old
 * shading exactly). → { spec: the lobes (× the light, cos θL and the share of the highlights in the shader), scat: the old backlight
 * term (× the light; the diffuse side) }.
 */
export function hairLobes({ thH = 0, cosPhi = 1, back = 0, sh = 1, dc = [0.5, 0.5, 0.5], out = 1, gloss = 1, wet = 0, aa = 0, jit = 0, w = 0, shade = CARD_RULES.shade, S = SCATTER } = {}) {
  const bR = Math.sqrt((shade.betaR / (1 + wet)) ** 2 + aa * aa);
  const bT = Math.sqrt((shade.betaTRT / (1 + 0.5 * wet)) ** 2 + aa * aa);
  const wetMax = shade.wetMax ?? 1.6;
  const mR = gauss(thH - shade.shiftR - jit, bR) * Math.min(1, wetMax / Math.max((1 + wet) * gloss, 1e-3));
  const mT = gauss(thH - shade.shiftTRT - jit * 1.5, bT) * Math.min(1, wetMax / (1 + 0.5 * wet));
  const nR = 0.25 * Math.sqrt(Math.min(1, Math.max(0, 0.5 + 0.5 * cosPhi)));
  const trtTint = shade.trtTint ?? 0.5;
  const bs = Math.max(0, Math.min(1, back)) ** 4 * shade.scatter * (0.25 + 0.75 * out);
  const spec = [0, 0, 0], scat = [0, 0, 0];
  // (one scale for the three channels, the least: the hue kept; TRT, TT and the backscatter of the reddest channel set it)
  const kTof = () => {
    let k = 1;
    for (let c = 0; c < 3; c++) {
      const d = Math.max(dc[c], 1e-4), tTT = d ** S.ttTint;
      const eR = Math.min(shade.specR * gloss, 0.95), eTT = S.tt * tTT, eTRT = shade.specTRT * TRT_RING * d ** trtTint;
      const af = Math.min(S.fwd * tTT, 0.8), ab = Math.min(eTRT, 0.95), af2 = af * af, q = 1 / (1 - af2);
      const eB = S.db * ab * af2 * q * (1 + ab * ab * q * q);
      k = Math.min(k, (1 - eR) / Math.max(eTT + eTRT + eB, 1e-4));
    }
    return k;
  };
  for (let c = 0; c < 3; c++) {
    const d = Math.max(dc[c], 1e-4);
    const lobeTRT = d ** trtTint * Math.exp(3.65 * cosPhi - 3.98);
    let lobe = mR * nR * shade.specR * gloss + mT * shade.specTRT * lobeTRT;
    let ms = 0, bsK = 1;
    if (w > 0) {
      const tTT = d ** S.ttTint;
      const eR = Math.min(shade.specR * gloss, 0.95);
      const eTT = S.tt * tTT;
      const eTRT = shade.specTRT * TRT_RING * d ** trtTint;
      const af = Math.min(S.fwd * tTT, 0.8), ab = Math.min(eTRT, 0.95);
      const af2 = af * af, q = 1 / (1 - af2);
      const eB = S.db * ab * af2 * q * (1 + ab * ab * q * q);
      const kT = kTof(c);
      const bTT = Math.sqrt(((shade.betaR * S.ttWidth) / (1 + wet)) ** 2 + aa * aa);
      const mTT = gauss(thH + 0.5 * shade.shiftR - jit, bTT);
      const nTT = Math.exp(-S.ttAzim * (1 + cosPhi)) * TT_NORM;
      const bB = Math.sqrt(bR * bR + bT * bT);
      const thB = thH - 0.5 * (shade.shiftR + shade.shiftTRT);
      const mB = gauss(thB, bB), nB = Math.max(cosPhi, 0) * 0.5;
      const lobeNew = mR * nR * shade.specR * gloss + kT * (mT * shade.specTRT * lobeTRT + mTT * nTT * eTT + mB * nB * eB);
      const nS = -Math.log(Math.max(sh, 1e-4)) * S.strands;
      const Tsc = Math.max(S.df * af ** nS - sh, 0);
      const mS = gauss(thB, Math.sqrt(bB * bB + nS * S.spread * S.spread));
      const fS = mS * ((eR + kT * (eTT + eTRT)) / (2 * Math.PI) + kT * eB * nB);
      lobe = lobe * (1 - w) + lobeNew * w;
      ms = w * Tsc * fS;
      bsK = 1 - w;
    }
    spec[c] = sh * lobe + ms;
    scat[c] = d * bs * bsK * sh;
  }
  return { spec, scat };
}
/** (WP-HAIRSTRANDS2) The cap under the close rung's strands: the strands' own mass (hairCards.json strands.capUnder). */
export const CU = CARD_RULES.strands?.capUnder ?? { tip: 0, depth: 0, spec: CARD_RULES.cap.spec ?? 0.3, band: [-0.0025, 0.009], noise: [0, 0], scale: [110, 360], streak: { across: 700, along: 45, soft: 0.22, px: [1.5, 3] } };
/** (WP-HAIRLINE) The close cap's hairline numbers written into the program (strands.capUnder: band, noise, scale, streak). */
const CUF = (x) => (+x).toFixed(5);
const CUS = CU.streak ?? { across: 700, along: 45, soft: 0.22, px: [1.5, 3] };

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
uniform vec2 uBhUp;
uniform vec4 uBhWet;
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
varying float vHcId;
uniform mat4 uHcDomMat;
varying vec3 vHcDomC;
${FUR_VERT_DECL}`;

export const HAIR_CARD_FRAG = `uniform sampler2D uHairAtlas;
uniform vec4 uHcAtlas;
uniform vec4 uHcAlpha;
uniform float uHcMsaa;
uniform vec4 uHcShade;
uniform vec4 uHcSpec;
uniform vec4 uHcSelf;
uniform vec4 uHcTT;
uniform vec4 uHcMs;
uniform vec4 uHcMs2;
uniform vec4 uHcVary;
uniform vec4 uHcSolid;
uniform float uHcFrame;
uniform float uHcReact;
uniform vec4 uHcEdge;
uniform vec4 uHcFade;
uniform vec4 uHcStrand;
uniform sampler2D uHcDomMap;
uniform vec4 uHcDom;
uniform vec4 uHcDomB;
uniform vec3 uHcDomDir;
varying vec3 vHcDomC;
varying float vHcId;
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
float hcSid = 0.5;
float hcSpecK = 1.0;
float hcStrandSh = 0.0;
float hcDomO = 0.0;
float hcDomW = 0.0;
// (WP-HAIRSPECKS: how far the cap under the strands is out in its hairline band, 0 inside: its layer, as its darkening, towards the outer one)
float hcOpen = 0.0;
// (the deep opacity map, render/hairOpacity.js: the hair's opacity in front of c towards the sun, piecewise linear
// between the slices' ends; and how far the map holds here, fading at its border)
vec2 hcDomOpacity(vec3 c) {
  vec4 o = textureLod(uHcDomMap, clamp(c.xy, 0.0, 1.0), 0.0);
  float t = c.z - o.a - uHcDom.y;
  vec3 B = uHcDomB.xyz;
  float O = o.r * clamp(t / B.x, 0.0, 1.0) + (o.g - o.r) * clamp((t - B.x) / (B.y - B.x), 0.0, 1.0) + (o.b - o.g) * clamp((t - B.y) / (B.z - B.y), 0.0, 1.0);
  vec2 e = smoothstep(vec2(0.0), vec2(uHcDom.w), c.xy) * smoothstep(vec2(0.0), vec2(uHcDom.w), 1.0 - c.xy);
  return vec2(max(O, 0.0), e.x * e.y * step(0.0, c.z) * step(c.z, 1.0));
}
float hcHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
// (WP-HAIRSTRANDS2: a smooth value noise in [0, 1]: the cap's uneven edge under the strands)
float hcH3(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
float hcVN(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hcH3(i), hcH3(i + vec3(1.0, 0.0, 0.0)), f.x), mix(hcH3(i + vec3(0.0, 1.0, 0.0)), hcH3(i + vec3(1.0, 1.0, 0.0)), f.x), f.y),
    mix(mix(hcH3(i + vec3(0.0, 0.0, 1.0)), hcH3(i + vec3(1.0, 0.0, 1.0)), f.x), mix(hcH3(i + vec3(0.0, 1.0, 1.0)), hcH3(i + vec3(1.0, 1.0, 1.0)), f.x), f.y), f.z);
}
// (interleaved gradient noise: a dither that holds still on the screen)
float hcIgn(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }`;

/** After color_fragment: the card's picture from the atlas (or the cap's combed strands), its edge, its depth in the hair. */
export const HAIR_CARD_COLOUR = `float furOut = vOut;
{
  float hcA = 1.0;
  vec3 hcC = vec3(0.0);
  if (vLay.z > 0.5 && vLay.z < 1.5) {
    // the cap: strands combed along it, about half a millimetre apart (cap.stripes); opaque inside the hairline, its edge broken
    // into hairs (each strand its own threshold); the stripes' contrast gone where they are finer than a pixel
    // (WP-SCALPHAIR2: by the pixels a strand covers, cap.fine: at 0.6 m ~1.4, each pixel's own cut and shift was the speckle)
    vec3 hcS = vCapS / max(length(vCapS), 1e-6);
    float hcX = dot(vCapP, hcS) * ${CAP_STRIPES};
    float hcK = floor(hcX);
    float hcFine = smoothstep(${CAP_FINE[0]}, ${CAP_FINE[1]}, 1.0 / max(fwidth(hcX), 1e-4));
    float hcR = hcHash(vec2(hcK, 3.1));
    float hcTh = 0.5 + (hcR - 0.5) * 2.0 * uHcSolid.w * hcFine;
    hcA = smoothstep(hcTh - 0.12, hcTh + 0.12, clamp(vLay.w, 0.0, 1.0));
    hcC = pow(vRoot, vec3(2.2)) * (0.87 + 0.3 * (hcR - 0.5) * hcFine) * (1.0 - uHcVary.w);
    hcDepth = 0.0;
    // (WP-SCALPHAIR: the roots under the cards, not a shiny shell: its share of the highlights (cap.spec, uHcAlpha.w), each of its
    // strands its own shift; whole, its R lobe was a broad even sheen between the cards that read as a pale bare scalp)
    hcSid = mix(0.5, hcR, hcFine);
    hcSpecK = uHcAlpha.w;
    // (WP-HAIRSTRANDS2: under the close rung's strands (uHcStrand.z 1) the strands' own mass, not the innermost roots: its colour
    // towards the tip (capUnder.tip), shaded as a strand that far out (capUnder.depth), the light along its comb (capUnder.spec);
    // its edge uneven (a value noise on its own place, two octaves) and soft (blended: the skin through), not the head's triangles)
    float hcOn = uHcStrand.z;
    // (WP-HAIRLINE: by the metres inside the hairline (the cap's aCard.x, here vCard.y: operator/hairline.js, the strands' roots'
    // own), two finer noises on it, over capUnder.band (~12 mm: the skin through it where blended); broken into streaks along the
    // comb (a value noise squeezed across it, capUnder.streak), each its own threshold within ± soft, so the sharpened paths (WebGPU's
    // dither, WebGL's MSAA) thin out in hair-like streaks, not a line; the plain ramp where a streak is under px pixels)
    float hcDn = vCard.y + (hcVN(vCapP * ${CUF(CU.scale[0])}) - 0.5) * ${CUF(2 * CU.noise[0])} + (hcVN(vCapP * ${CUF(CU.scale[1])}) - 0.5) * ${CUF(2 * CU.noise[1])};
    float hcRa = smoothstep(${CUF(CU.band[0])}, ${CUF(CU.band[1])}, hcDn);
    float hcXs = dot(vCapP, hcS);
    float hcSt = hcVN(vCapP * ${CUF(CUS.along)} + hcS * (hcXs * ${CUF(CUS.across - CUS.along)}));
    float hcSf = smoothstep(${CUF(CUS.px[0])}, ${CUF(CUS.px[1])}, 1.0 / max(fwidth(hcXs * ${CUF(CUS.across)}), 1e-4));
    float hcTe = mix(${CUF(CUS.soft)}, ${CUF(1 - CUS.soft)}, hcSt);
    hcA = mix(hcA, mix(hcRa, smoothstep(hcTe - ${CUF(CUS.soft)}, hcTe + ${CUF(CUS.soft)}, hcRa), hcSf), hcOn);
    // (WP-HAIRSPECKS: its darkening (the roots', the cover's, the strands' self-shadow and the inner layer's) fading with its coverage
    // across the band, so where the strands thin out it is the hair's own colour over the skin, not a full head's dark mass)
    hcOpen = (1.0 - hcRa) * hcOn;
    hcC = mix(hcC, pow(mix(vRoot, vTip, ${CU.tip.toFixed(3)}), vec3(2.2)) * (0.87 + 0.3 * (hcR - 0.5) * hcFine) * (1.0 - uHcVary.w * hcRa), hcOn);
    hcDepth = mix(1.0, ${CU.depth.toFixed(3)}, hcRa) * hcOn;
    hcSpecK = mix(hcSpecK, ${CU.spec.toFixed(3)}, hcOn);
    // (WP-HAIRSTRANDS: under the close rung's strands darker by the hair's cover, its opacity here, and its sheen with it)
    hcC *= 1.0 - uHcStrand.w * clamp(vLay.w, 0.0, 1.0) * (1.0 - hcOpen);
    hcSpecK *= 1.0 - uHcStrand.w;
  } else if (vLay.z > 1.5) {
    if (vLay.z > 2.5) {
      // (WP-HAIRSTRANDS) a strand grown from a guide: opaque across its ribbon (its edges the geometry's, resolved by the MSAA
      // samples), its tip thinned by a hash cut along its own length (not the screen's: no speckle), root to tip, the roots darker
      hcA = step(hcHash(vec2(vHcId * 97.3, floor(vCard.y * uHcStrand.y))), 1.0 - smoothstep(uHcStrand.x, 1.0, vCard.y));
      // (WP-HAIRSPECKS: a vellus hair's root (aLay.w under 1) not darker: scalpStrands.js)
      hcC = mix(pow(vRoot, vec3(2.2)), pow(vTip, vec3(2.2)), smoothstep(0.0, 1.0, vCard.y)) * (1.0 - uHcVary.w * step(0.999, vLay.w) * (1.0 - smoothstep(0.0, 0.3, vCard.y)));
    } else {
    // a flyaway: one strand down the middle of its thin card, fading at its tip
    hcA = (1.0 - smoothstep(0.12, 0.5, abs(vCard.x - 0.5))) * (1.0 - smoothstep(0.6, 1.0, vCard.y));
    hcC = mix(pow(vRoot, vec3(2.2)), pow(vTip, vec3(2.2)), 0.5 + 0.5 * vCard.y);
    }
    hcDepth = 1.0;
    hcSid = vHcId;
    // (its share of the two highlights, aLay.w: a flyaway's 1, a brow hair's brows.spec; WP-BROWFIX2)
    hcSpecK = clamp(vLay.w, 0.0, 1.0);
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
    // (WP-AGESKIN2: the strand's own highlight shift faded to the lock's mean where the strands are finer than a pixel)
    hcSid = mix(hcT.a, 0.5, smoothstep(uHcFade.x, uHcFade.y, max(hcD.x, hcD.y)));
    // (each strand its own value, its lock's shade in it; each card its own; the roots darker, deeper in)
    hcC *= 1.0 + (hcT.a - 0.5) * uHcVary.y;
    hcC *= 1.0 - uHcVary.w * (1.0 - smoothstep(0.0, 0.3, vCard.y));
  }
  hcC *= 1.0 + (vHcId - 0.5) * 2.0 * uHcVary.x;
  // (WP-AGESKIN3: the coverage's change across the pixel, taken here outside the branches and before any discard: the edge's
  // sharpening below, hairCards.json alpha.edge.crisp)
  float hcAw = max(fwidth(hcA) * ${CRISP_PX}, 1e-4);
  // (WP-AGESKIN2: the highlights by the fragment's own coverage: a strand's faint edge not lit as a whole strand)
  hcSpecK *= smoothstep(uHcEdge.y, uHcEdge.z, hcA);
  // (the trace map: stained or matted, sand caught in it, this strand's wet)
  hcC = mix(hcC, vTrS.rgb * 0.7 + hcC * 0.45, clamp(vTrS.w * 1.2, 0.0, 1.0));
  if (hcHash(vec2(vLay.y + vCard.x * 40.0, floor(vCard.y * 40.0))) < vTrW.y * 0.5) hcC = vec3(0.5, 0.42, 0.28);
  furWetL = vTrW.x;
  // the edge: the solid level cut hard into opaque clumps; else by coverage where there are samples, else a dither
  // against the alpha: still, or with the TAA on moving each frame so the history averages it into soft strands
  if (uHcSolid.x > 0.5) {
    hcA = smoothstep(uHcSolid.y, uHcSolid.z, hcA);
    if (hcA < 0.5) discard;
    hcA = 1.0;
  }
  if (hcA < uHcAlpha.x) discard;
  float hcTaa = 0.0;
#ifdef VEL_OUT
  hcTaa = 1.0;
  velReactive = uHcReact; // (the TAA's reactive mask, low: the history kept, the moving dither averaged; render/velocity.js)
#endif
  // (WP-AGESKIN3: the coverage sharpened to its own pixel (crisp.mid, uHcEdge.w): 0 or 1 inside and between the strands, a
  // pixel's ramp across each strand's edge; with MSAA always (alpha to coverage's own dither is the GPU's, still on the screen:
  // the hairline's salt-and-pepper speckle), without it where there is no TAA to average the dither below)
  // (WP-HAIRSOFT: a card's ramp at least crisp.soft wide (uHcAlpha.z): its own strands' resolved edges still the pixel's, the
  // soft see-through inside a card (strands finer than a pixel, averaged) kept partly covered, not cut whole or empty at mid;
  // the cap and the single strands (flyaways, brows) as sharp as before: their faint hairline is the speckle)
  // (WP-SCALPHAIR2: blended (uHcMsaa 2, cardMsaa: no TAA averaging it) the coverage is the alpha as it is: no sharpening, no dither)
  if (uHcMsaa < 1.5) {
  if (uHcMsaa > 0.5 || hcTaa < 0.5) hcA = clamp((hcA - uHcEdge.w) / max(hcAw, uHcAlpha.z * step(vLay.z, 0.5)) + 0.5, 0.0, 1.0);
  if (uHcMsaa < 0.5) {
    // (WP-AGESKIN2: without the TAA the coverage sharpened before the still dither: fewer lone pixels along the edge)
    if (hcTaa < 0.5) hcA = smoothstep(uHcFade.z, uHcFade.w, hcA);
    if (hcA < hcIgn(gl_FragCoord.xy + uHcFrame * 5.588238 * hcTaa)) discard;
    hcA = 1.0;
  }
  }
  diffuseColor.rgb = hcC;
  diffuseColor.a = hcA;
  // how deep in the hair, in strands of opacity: its card's layer, and behind the atlas's front strand
  hcStrandSh = (1.0 - hcDepth) * uHcSelf.y;
  hcThick = (1.0 - mix(clamp(vLay.x, 0.0, 1.0), 1.0, hcOpen)) * uHcSelf.x + hcStrandSh;
  // (the deep opacity map where it is on; not the brows: single strands, their share of the highlights below 1)
  if (uHcDom.x > 0.5) {
    vec2 hcDo = hcDomOpacity(vHcDomC);
    hcDomO = hcDo.x;
    hcDomW = hcDo.y * (1.0 - step(1.5, vLay.z) * step(vLay.w, 0.999));
  }
}
${FUR_FRAG_COLOUR}`;

/**
 * After lights_fragment_end: the two lobes (R and TRT) along the strand, shifted along the tangent; the self-shadow on
 * the direct light; the scatter from behind; the indirect light darker in the inner layers.
 */
/** (FEAT-357) The wet R lobe's cap (hairCards.json shade.wetMax): its peak at most this × the dry one, the beard's and the head hair's. */
const WET_MAX = (CARD_RULES.shade.wetMax ?? 1.6).toFixed(3);
/**
 * (FEAT-357) How much brighter the cards' R highlight peaks wet than dry (the shader's: the gloss, furShade.js wetGloss, ×
 * the lobe's narrowing 1 + wet), capped at shade.wetMax. Dry 1.
 */
export function cardWetPeak(wet = 0) {
  const w = Math.max(0, Math.min(1, wet));
  const raw = wetGloss(w) * (1 + w);
  return Math.min(raw, Math.max(1, CARD_RULES.shade.wetMax ?? 1.6));
}
export const HAIR_CARD_LIGHT = `{
  float hcAo = mix(uHcSelf.w, 1.0, clamp(mix(vLay.x, 1.0, hcOpen) + 0.35 * hcDepth, 0.0, 1.0));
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
  // (the sun's way in view space: the deep opacity map shades the light coming from it)
  vec3 hcDomL = normalize((viewMatrix * vec4(uHcDomDir, 0.0)).xyz);
  // (WP-AGESKIN2: specular anti-aliasing: the lobes wider by how much the strand turns across a pixel)
  vec3 hcTw = fwidth(hcTn);
  float hcAa = uHcEdge.x * length(hcTw);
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
    bR = sqrt(bR * bR + hcAa * hcAa);
    bT = sqrt(bT * bT + hcAa * hcAa);
    float hcJ = ((hcSid - 0.5) * 2.0 + (vHcId - 0.5)) * uHcVary.z;
    float dR = (thH - uHcShade.x - hcJ) / bR;
    float dT = (thH - uHcShade.y - hcJ * 1.5) / bT;
    // (FEAT-357: wet, each lobe's peak (its gloss × its narrowing) at most shade.wetMax × the dry one: was up to ~3.2 ×)
    float mR = exp(-0.5 * dR * dR) / (bR * 2.5066283) * min(1.0, ${WET_MAX} / max((1.0 + hcWet) * furGloss, 1e-3));
    float mT = exp(-0.5 * dT * dT) / (bT * 2.5066283) * min(1.0, ${WET_MAX} / (1.0 + 0.5 * hcWet));
    float nR = 0.25 * sqrt(clamp(0.5 + 0.5 * cosPhi, 0.0, 1.0));
    // (TRT: through the strand and back, tinted by what it absorbs; strongest towards the light's side; WP-SCALPHAIR2: absorbed
    // twice, the hair's colour to shade.trtTint (1), not its square root: a dark brown's was 20 × its diffuse, a pale tan plate)
    vec3 lobeTRT = pow(max(diffuseColor.rgb, vec3(1e-4)), vec3(${TRT_TINT})) * exp(3.65 * cosPhi - 3.98);
    float cosL = sqrt(max(0.0, 1.0 - sinL * sinL));
    // the self-shadow by this light: deeper in is darker, less where the light reaches the hair's outside
    float lit = clamp(dot(hcOut, hcL) * 0.5 + 0.5, 0.0, 1.0);
    float sh = exp(-hcThick * (1.0 - uHcSelf.z * lit));
    // (the sun's light where the deep opacity map holds: through the hair in front of it, the strand behind the front one as before)
    sh = mix(sh, exp(-hcStrandSh - uHcDom.z * hcDomO), hcDomW * smoothstep(0.995, 0.9995, dot(hcL, hcDomL)));
    hcShSum += sh;
    vec3 hcLobe = mR * nR * uHcSpec.x * furGloss + mT * uHcSpec.y * lobeTRT;
    vec3 hcMsL = vec3(0.0);
    float hcBsK = 1.0;
    // (WP-HAIRSCATTER, FEAT-477: the light through and between the strands, hairCards.json scatter; uHcMs2.w the tier's weight, 0:
    // the old shading exactly. hcTt: once through the strand, the hair's colour to ttTint. Energies a lobe (its azimuth's integral
    // × its strength): R white, TT, TRT; a_f, a_b the strand's forward and backward albedo; Zinke's local backscatter A_b × db;
    // the transmitted ones scaled to 1 − R where over it. TT replaces the old backlight scatter. hairLobes is its JS twin.)
    if (uHcMs2.w > 0.0) {
      vec3 hcDc = max(diffuseColor.rgb, vec3(1e-4));
      vec3 hcTt = pow(hcDc, vec3(uHcTT.y));
      float eR = min(uHcSpec.x * furGloss, 0.95);
      vec3 eTT = uHcTT.x * hcTt;
      vec3 eTRT = uHcSpec.y * uHcMs2.y * pow(hcDc, vec3(${TRT_TINT}));
      vec3 hcAf = min(uHcMs.x * hcTt, vec3(0.8));
      vec3 hcAb = min(eTRT, vec3(0.95));
      vec3 hcAf2 = hcAf * hcAf;
      vec3 hcQ = 1.0 / (1.0 - hcAf2);
      vec3 eB = uHcMs.z * hcAb * hcAf2 * hcQ * (1.0 + hcAb * hcAb * hcQ * hcQ);
      // (one scale for the three channels, the least: the hue kept)
      vec3 hcK3 = (1.0 - eR) / max(eTT + eTRT + eB, vec3(1e-4));
      float kT = min(1.0, min(hcK3.r, min(hcK3.g, hcK3.b)));
      // TT: shifted -shiftR / 2, narrower (ttWidth × betaR), straight from behind in azimuth (normalised round the strand)
      float bTT = uHcShade.z * uHcMs2.z / (1.0 + hcWet);
      bTT = sqrt(bTT * bTT + hcAa * hcAa);
      float dTT = (thH + 0.5 * uHcShade.x - hcJ) / bTT;
      float mTT = exp(-0.5 * dTT * dTT) / (bTT * 2.5066283);
      float nTT = exp(-uHcTT.z * (1.0 + cosPhi)) * uHcTT.w;
      // the local backscatter: the back half of the azimuth, as wide as R and TRT together
      float bB = sqrt(bR * bR + bT * bT);
      float thB = thH - 0.5 * (uHcShade.x + uHcShade.y);
      float mB = exp(-0.5 * thB * thB / (bB * bB)) / (bB * 2.5066283);
      float nB = max(cosPhi, 0.0) * 0.5;
      vec3 hcNew = mR * nR * uHcSpec.x * furGloss + kT * (mT * uHcSpec.y * lobeTRT + mTT * nTT * eTT + mB * nB * eB);
      // the global multiple scattering: n strands crossed (the self-shadow's depth), forward transmittance df a_f^n less the
      // direct light, round the strand, its lobes widened by spread² × n
      float nS = -log(max(sh, 1e-4)) * uHcMs.w;
      vec3 hcTsc = max(uHcMs.y * pow(hcAf, vec3(nS)) - sh, vec3(0.0));
      float bS = sqrt(bB * bB + nS * uHcMs2.x * uHcMs2.x);
      float mS = exp(-0.5 * thB * thB / (bS * bS)) / (bS * 2.5066283);
      vec3 hcFs = mS * ((eR + kT * (eTT + eTRT)) * 0.15915494 + kT * eB * nB);
      hcLobe = hcLobe * (1.0 - uHcMs2.w) + hcNew * uHcMs2.w;
      hcMsL = uHcMs2.w * hcTsc * hcFs;
      hcBsK = 1.0 - uHcMs2.w;
    }
    hcSpec += hcLc * sh * cosL * hcSpecK * hcLobe + hcLc * cosL * hcSpecK * hcMsL;
    // the light through the strands from behind, towards the eye (a rim round the head against the sun; WP-HAIRSCATTER: the TT
    // lobe in its place where the scattering is on)
    float bs = pow(clamp(dot(-hcL, hcV), 0.0, 1.0), 4.0) * uHcSpec.z * (0.25 + 0.75 * furOut) * hcBsK;
    hcScat += hcLc * diffuseColor.rgb * bs * sh;
  }
  reflectedLight.directDiffuse = reflectedLight.directDiffuse * uHcSpec.w * (hcShSum / float(NUM_DIR_LIGHTS)) + hcScat;
  reflectedLight.directSpecular += hcSpec * (0.35 + 0.65 * max(furOut, 0.3));
#endif
}`;

/** After normal_fragment_maps: the card's outward normal on both its faces (a back face is not lit from inside the hair). */
export const HAIR_CARD_NORMAL = `normal = normalize(vHcOut);`;

/** The material: one per figure's hair (its wind, weather and trace map its own); chunks: his trace map's (hairGroom.js). */
export function hairCardMaterial({ trace = null, traceAfter = '' } = {}) {
  const R = CARD_RULES, A = R.atlas, SH = R.shade, SF = R.self;
  const U = {
    uFlow: { value: new THREE.Vector3() },
    uTime: { value: 0 },
    uCardW: { value: 1 },
    // (WP-HAIRCOLD: body hair's lift in the cold and its wet groups; operator/bodyHairFig.js, 0 for the head's hair and the brows)
    uBhUp: { value: new THREE.Vector2(0, 0) },
    uBhWet: { value: new THREE.Vector4(0, 0, 0, 0) },
    ...furUniforms([80, 0.2, 0.25, 0.7]),
    ...traceUniformValues(),
    uHairAtlas: { value: strandAtlasTexture() },
    uHcAtlas: { value: new THREE.Vector4(A.slots, A.w, A.h, R.alpha.mipBoost) },
    // (z: WP-HAIRSOFT's least ramp of a card's coverage, alpha.edge.crisp.soft; w: WP-SCALPHAIR's the cap's share of the highlights, cap.spec)
    uHcAlpha: { value: new THREE.Vector4(R.alpha.cut, R.alpha.tipFade, R.alpha.edge.crisp.soft, R.cap.spec ?? 1) },
    uHcMsaa: { value: 1 },
    uHcShade: { value: new THREE.Vector4(SH.shiftR, SH.shiftTRT, SH.betaR, SH.betaTRT) },
    uHcSpec: { value: new THREE.Vector4(SH.specR, SH.specTRT, SH.scatter, SH.diffuse) },
    uHcSelf: { value: new THREE.Vector4(SF.layer, SF.strand, SF.lit, SF.ao) },
    // (WP-HAIRSCATTER: the TT lobe and the dual scattering, hairCards.json scatter; uHcMs2.w the tier's weight)
    ...scatterUniforms(),
    uHcVary: { value: new THREE.Vector4(SH.cardVary, SH.strandVary, SH.shiftJitter, SH.rootDark) },
    uHcSolid: { value: new THREE.Vector4(0, R.alpha.solid[0], R.alpha.solid[1], R.alpha.hairline) },
    uHcFrame: { value: 0 },
    uHcReact: { value: R.alpha.reactive },
    // (WP-AGESKIN2: the edge without sparkle, alpha.edge)
    // (WP-AGESKIN3: w the coverage's sharpening's mid, alpha.edge.crisp)
    uHcEdge: { value: new THREE.Vector4(R.alpha.edge.aa, R.alpha.edge.spec[0], R.alpha.edge.spec[1], R.alpha.edge.crisp.mid) },
    uHcFade: { value: new THREE.Vector4(R.alpha.edge.fade[0], R.alpha.edge.fade[1], R.alpha.edge.sharp[0], R.alpha.edge.sharp[1]) },
    // (WP-HAIRSTRANDS: the strands' tip cut, x from where along, y cuts along it, hairCards.json strands.tip; w the cap's darkening
    // under the strands, strands.cover where they are drawn (operator/hairGroom.js), else 0; WP-HAIRSTRANDS2: z 1 where they are
    // drawn, the cap their mass (strands.capUnder), else 0)
    uHcStrand: { value: new THREE.Vector4(R.strands?.tip?.[0] ?? 0.6, R.strands?.tip?.[1] ?? 28, 0, 0) },
    // (the deep opacity map's, shared: render/hairOpacity.js)
    ...DOM_U,
  };
  // (the library's organic: no colour of its own wandering, no dirt or settled cover; both sides; edges by coverage)
  const m = matUnique('organic', { color: 0xffffff, rough: 0.9, metal: 0, vary: 0, settle: 0, maps: false, side: THREE.DoubleSide });
  m.alphaToCoverage = true;
  m.userData.hair = U;
  // (WP-SCALPHAIR2: found by its uniforms in cardMsaa, its edge blended or by coverage for each draw)
  MAT_OF.set(U, m);
  const tr = trace ? trace.replace(/TR_OUT/g, 'ct') : NO_TRACE;
  patchShader(m, 'hairCards:card', (sh) => {
    // (WP-SCALPHAIR: the program's key bumped with the cap's strands and highlights, cap.stripes and cap.spec)
    // (WP-SCALPHAIR2: and again with the blended edge (uHcMsaa 2), the cap's strands by cap.fine, the TRT by shade.trtTint)
    // (WP-HAIRSTRANDS: and again with the strands from the guides (aLay.z 3, uHcStrand) and the cap darkened under them)
    // (WP-HAIRSTRANDS2: and again with the cap as the strands' mass under them, uHcStrand.z, its uneven soft edge hcVN)
    // (WP-HAIRLINE: and again with the cap's hairline in metres (aCard.x), its band, finer noises and streaks along the comb)
    // (WP-HAIRSPECKS: and again with the cap's darkening fading across its band (hcOpen) and a vellus hair's root not darker)
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\n${HAIR_CARD_VERT}`)
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
float ct = aCard.x;
${tr}
// (WP-HAIRCOLD, FEAT-421: body hair, a single strand: as wet as its own part of him (uBhWet by its group, aLay.y), lifted about its
// root by the chill less that wet (uBhUp), as long as it is (aLay.y's fraction × 0.1 m) along its lie, before skinning)
if (aLay.z > 1.5) {
  float hcBw = dot(uBhWet, 1.0 - min(abs(floor(aLay.y) - vec4(0.0, 1.0, 2.0, 3.0)), 1.0));
  trWet = max(trWet, hcBw);
  vTrW.x = max(vTrW.x, hcBw);
  float hcUp = uBhUp.y * max(0.0, uBhUp.x - hcBw);
  transformed += (normal * sin(hcUp) - normalize(cross(normal, aSide) + vec3(1e-6)) * (1.0 - cos(hcUp))) * ct * fract(aLay.y) * 0.1;
}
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
vHcId = aCard.z;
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
// (where it is in the deep opacity map: render/hairOpacity.js)
vHcDomC = (uHcDomMat * modelMatrix * vec4(transformed, 1.0)).xyz;
#include <project_vertex>`,
      );
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\n${HAIR_CARD_FRAG}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n${HAIR_CARD_COLOUR}\n${traceAfter}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${HAIR_CARD_NORMAL}`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>\n${HAIR_CARD_LIGHT}`);
  });
  // (WP-FACELIGHT: the key's close map round the nearest head, render/figureShadow.js)
  figureCloseShadow(m);

  return m;
}
