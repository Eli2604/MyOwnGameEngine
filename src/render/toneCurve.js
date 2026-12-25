/**
 * The tone curve (FEAT-371, WP-TONE): which of three's curves maps the frame's linear HDR to the screen, ACES filmic (the
 * default, as ever), AgX or Khronos PBR Neutral, and the exposure factor each needs so that mid-grey (0.18) comes out as
 * ACES puts it (src/files/rules/tone.json). Without three.js: the curves here are three r187's shaders written out in JS
 * (renderers/shaders/ShaderChunk/tonemapping_pars_fragment.glsl.js), so the factors can be worked out and checked in Node.
 *
 * Who chooses (the first that names a known curve wins):
 *   url       ?tone=aces|agx|neutral (one visit; the look bench's --tone)
 *   look      a film look's `tone` (cinema/filmStyles.js LOOKS' Tone group; a world camera's `tone` param): while a
 *             camera is looked through or Play's view option has the look
 *   settings  Graphics › Tone curve (ui/settings.js graphics.tone; 'auto': the rules' default)
 *   default   the rules' (aces)
 * The renderers: render/view.js (the world's, both paths: WebGL's OutputPass and the WebGPU node chain's renderOutput
 * read the renderer's toneMapping) and render/stage.js (the editor's stage, the Rig's close-ups).
 */
import RULES from '../files/rules/tone.json' with { type: 'json' };

export const TONE = RULES;
/** The curves' names, in the rules' order. */
export const TONE_CURVES = Object.keys(RULES.curves);

/** A known curve's name, or null. */
export const toneName = (v) => (typeof v === 'string' && Object.hasOwn(RULES.curves, v.trim().toLowerCase()) ? v.trim().toLowerCase() : null);

/**
 * The curve in force: { curve, from: 'url'|'look'|'settings'|'default', exposure (its mid-grey factor), three (the three.js
 * constant's name) }. url: the page's search string or a URLSearchParams; look: the film look's tone; settings: the
 * Graphics setting ('auto' or '': none).
 */
export function resolveTone({ url = null, look = null, settings = null } = {}, rules = RULES) {
  const q = url == null ? null : typeof url === 'string' ? new URLSearchParams(url) : url;
  const known = (v) => (typeof v === 'string' && Object.hasOwn(rules.curves, v.trim().toLowerCase()) ? v.trim().toLowerCase() : null);
  const pick = [
    ['url', known(q?.get?.('tone'))],
    ['look', known(look)],
    ['settings', known(settings)],
  ].find(([, c]) => c);
  const [from, curve] = pick ?? ['default', known(rules.default) ?? 'aces'];
  const C = rules.curves[curve];
  return { curve, from, exposure: C.exposure, three: C.three };
}

/* ---------------- the curves (three r187's, per channel; input linear sRGB, output linear sRGB 0..1) ---------------- */

const sat = (x) => Math.min(1, Math.max(0, x));
// (GLSL mat3(c0, c1, c2) is column-major: out[i] = c0[i] x + c1[i] y + c2[i] z)
const mul = (cols, v) => [0, 1, 2].map((i) => cols[0][i] * v[0] + cols[1][i] * v[1] + cols[2][i] * v[2]);

const ACES_IN = [[0.59719, 0.076, 0.0284], [0.35458, 0.90834, 0.13383], [0.04823, 0.01566, 0.83777]];
const ACES_OUT = [[1.60475, -0.10208, -0.00327], [-0.53108, 1.10813, -0.07276], [-0.07367, -0.00605, 1.07602]];
const rrt = (v) => (v * (v + 0.0245786) - 0.000090537) / (v * (0.983729 * v + 0.432951) + 0.238081);

/** three's ACESFilmicToneMapping (with its 1/0.6 brightening). */
export function aces(rgb, exposure = 1) {
  let c = rgb.map((x) => (x * exposure) / 0.6);
  c = mul(ACES_IN, c).map(rrt);
  return mul(ACES_OUT, c).map(sat);
}

const SRGB_TO_2020 = [[0.6274, 0.0691, 0.0164], [0.3293, 0.9195, 0.088], [0.0433, 0.0113, 0.8956]];
const REC2020_TO_SRGB = [[1.6605, -0.1246, -0.0182], [-0.5876, 1.1329, -0.1006], [-0.0728, -0.0083, 1.1187]];
const AGX_INSET = [[0.856627153315983, 0.137318972929847, 0.11189821299995], [0.0951212405381588, 0.761241990602591, 0.0767994186031903], [0.0482516061458583, 0.101439036467562, 0.811302368396859]];
const AGX_OUTSET = [[1.1271005818144368, -0.1413297634984383, -0.14132976349843826], [-0.11060664309660323, 1.157823702216272, -0.11060664309660294], [-0.016493938717834573, -0.016493938717834257, 1.2519364065950405]];
const AGX_MIN = -12.47393, AGX_MAX = 4.026069;
const agxSig = (x) => {
  const x2 = x * x, x4 = x2 * x2;
  return 15.5 * x4 * x2 - 40.14 * x4 * x + 31.96 * x4 - 6.868 * x2 * x + 0.4298 * x2 + 0.1191 * x - 0.00232;
};

/** three's AgXToneMapping (Filament's, Blender's base look). */
export function agx(rgb, exposure = 1) {
  let c = rgb.map((x) => x * exposure);
  c = mul(AGX_INSET, mul(SRGB_TO_2020, c));
  c = c.map((x) => sat((Math.log2(Math.max(x, 1e-10)) - AGX_MIN) / (AGX_MAX - AGX_MIN))).map(agxSig);
  c = mul(AGX_OUTSET, c).map((x) => Math.max(0, x) ** 2.2);
  return mul(REC2020_TO_SRGB, c).map(sat);
}

/** three's NeutralToneMapping (Khronos PBR Neutral). */
export function neutral(rgb, exposure = 1) {
  const start = 0.8 - 0.04, desat = 0.15;
  let c = rgb.map((v) => v * exposure);
  const x = Math.min(...c);
  const off = x < 0.08 ? x - 6.25 * x * x : 0.04;
  c = c.map((v) => v - off);
  const peak = Math.max(...c);
  if (peak < start) return c;
  const d = 1 - start;
  const np = 1 - (d * d) / (peak + d - start);
  c = c.map((v) => (v * np) / peak);
  const g = 1 - 1 / (desat * (peak - np) + 1);
  return c.map((v) => v + (np - v) * g);
}

export const CURVES = { aces, agx, neutral };

/** A curve's output for a grey (its first channel). */
export const greyOut = (curve, v, exposure = 1) => CURVES[curve]([v, v, v], exposure)[0];

/**
 * The exposure factor that makes a curve put mid-grey (rules.midGrey) where the reference curve (rules.reference) puts it
 * at exposure 1: found by bisection on a log scale (every curve rises with the exposure).
 */
export function midGreyFactor(curve, rules = RULES) {
  const g = rules.midGrey ?? 0.18;
  const want = greyOut(rules.reference ?? 'aces', g, 1);
  let lo = Math.log(1 / 16), hi = Math.log(16);
  for (let i = 0; i < 80; i++) {
    const m = (lo + hi) / 2;
    if (greyOut(curve, g, Math.exp(m)) < want) lo = m;
    else hi = m;
  }
  return Math.exp((lo + hi) / 2);
}
