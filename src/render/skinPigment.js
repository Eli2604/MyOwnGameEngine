/**
 * The skin's colour from its pigments (WP-SKINTONE, FEAT-494 point 7; src/files/rules/skin.json pigment; docs/engine/people/age-and-skin.md
 * "The skin's colour from its pigments"). Written from the papers, no code copied:
 *
 *  - Donner and Jensen 2006, "A spectral BSSRDF for shading human skin" (EGSR): two layers, the epidermis's melanin (a blend of
 *    eumelanin and pheomelanin, by fraction) over the dermis's blood (haemoglobin, oxy and deoxy, by fraction), each with skin's
 *    own baseline absorption; the melanins' absorption as power laws of the wavelength;
 *  - Jimenez, Scully, Barbosa, Donner, Alvarez, Vieira, Matts, Orvalho, Gutierrez, Weyrich 2010, "A practical appearance model for
 *    dynamic facial color" (SIGGRAPH Asia): the colour of a face as melanin × haemoglobin, a small table of the two computed once,
 *    the blood's distribution over the face moving with its state (blushing, effort, fear) while the melanin stays.
 *
 * Here the two layers are combined by Kubelka and Munk's layer adding (a thin slab of epidermis over a semi-infinite dermis:
 * Kubelka 1954, "New contributions to the optics of intensely light-scattering materials, part II"), each layer's K = 2 μa,
 * S = 3/4 μs' − 1/4 μa (the usual diffusion conversion). The reflectance's spectrum (400..700 nm by 10 nm) is integrated under
 * D65 against CIE 1931's colour matching functions (the analytic fit of Wyman, Sloan and Shirley 2013, "Simple analytic
 * approximations to the CIE XYZ color matching functions", JCGT 2(2)) to linear sRGB, white-balanced so a perfect white
 * reflector is (1, 1, 1). Not per pixel: once at load, into a small table (pigmentTable: melanin across × haemoglobin down, two
 * blocks: the blood oxygenated and deoxygenated), which the figure's vertex stage reads (operator/skinA6.js A6_VERT: vPig).
 *
 * Published spectra used (cited at each table): Prahl 1999 (haemoglobin), Jacques 1998 (melanins, the skin's baseline), Jacques
 * 2013 (the reduced scattering), the CIE's D65, PhotochemCAD's β-carotene (Du, Fuh, Li, Corkan, Lindsey 1998) approximated.
 *
 *   reflectance(P)                → Float64Array (31: 400..700 nm) the skin's diffuse reflectance for pigments P
 *   albedoOf(P)                   → [r, g, b] linear sRGB (white 1) for P = { mel, hb, car?, oxy?, eu? }
 *   pigmentTable(R)               → { w, h, data: Float32Array w × 2h × 4 } melanin × haemoglobin (rows 0..h-1 oxygenated, h..2h-1 not)
 *   pigmentTexture()              → the table as a DataTexture (made once, linear, clamped)
 *   tableUV(mel, hb, oxy)         → [u, v0, v1] where the vertex reads it (the GLSL's own mapping)
 *   TONES                         the looks' skin tones (light, medium, tan, dark) as pigments (skin.json pigment.tones)
 *   toneOf(name)                  → the tone's pigments (medium for an unknown name)
 *   toneAlbedo(name)              → its albedo (linear) at its rest blood
 *   toneSrgb(name)                → its albedo as sRGB (the lite stand-in's uSkin, the far bake's tint)
 *   deltaE(a, b)                  → CIE76 ΔE between two linear sRGB colours
 *   deepRatio(mel)                → [r, g, b] the diffusion profile's deep share against medium's (skin.json pigment.scatter)
 *   scatterProfile(mel)           → the diffusion profile's gaussians reweighted for that melanin (each channel's sum kept)
 *   melStep(mel)                  → { k, mel } the pre-integrated table's melanin step (operator/skinA6.js preIntTexture)
 *   transmitCoef(P)               → { sigma, norm } the light through his thin parts (1/mm past thin[0]; its colour at thin[0])
 *   hbAt(h, st, hb0)              → { hb, ox } the blood and its oxygenation at a head-local point for states st (the GLSL's map in JS)
 *   pigmentUniform(tone, seed, o) → Float32Array(20) a figure's uHb (five vec4: tone, carotene tint, states, through sigma, norm)
 *   albedoAt(U, h, st) / restAlbedo(U) → linear albedo as the vertex works it out (the tests, uSkin)
 */
import * as THREE from 'three';
import SKIN from '../files/rules/skin.json' with { type: 'json' };

const PG = SKIN.pigment;
export const PIGMENT = PG;

/* ------------------------------------------------------------------ the spectra ------------------------------------------------------------------ */

/** The wavelengths: 400..700 nm by 10 nm. */
export const LAMBDA = Float64Array.from({ length: 31 }, (_, i) => 400 + 10 * i);

/**
 * Haemoglobin's molar extinction (cm^-1 / M), oxygenated and deoxygenated, 400..700 nm by 10 nm: S. Prahl, "Optical absorption of
 * hemoglobin", Oregon Medical Laser Center, 1999 (compiled from W. B. Gratzer and N. Kollias). μa = 2.303 e × 150 g/L / 64 500 g/mol.
 */
const HB_OXY = [266232, 466840, 480360, 246072, 102580, 62816, 44480, 33209.2, 26629.2, 23684.4, 20932.8, 20035.2, 24202.4, 39956.8, 53236, 43016, 32613.2, 44496, 50104, 14400.8, 3200, 1506, 942, 610, 442, 368, 319.6, 294, 277.6, 276, 290];
const HB_DEOXY = [223296, 303956, 407560, 528600, 413280, 103292, 23388.8, 16156.4, 14550, 16684, 20862, 25773.6, 31589.6, 39036.4, 46592, 53412, 53788, 45072, 37020, 28324.4, 14677.2, 9443.6, 6509.6, 5148.8, 4345.2, 3750.12, 3226.56, 2795.12, 2407.92, 2051.96, 1794.28];
/** (whole blood, 150 g/L: cm^-1 per molar extinction) */
const HB_K = (2.303 * 150) / 64500;

/**
 * β-carotene's molar extinction (cm^-1 / M) in hexane, 400..700 nm by 10 nm, approximated from PhotochemCAD's spectrum (Du, Fuh, Li,
 * Corkan and Lindsey 1998, "PhotochemCAD", Photochem. Photobiol. 68: its peaks 139 500 at 450 nm and ~125 000 at 478 nm, nothing
 * past 530 nm). The skin's carotene (in the epidermis and the fat under it) is a small concentration (pigment.carotene: M).
 */
const CAROTENE = [32000, 50000, 80000, 105000, 118000, 139500, 120000, 124000, 120000, 75000, 30000, 8000, 2000, 500, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];

/**
 * The CIE's standard illuminant D65's relative spectral power, 400..700 nm by 10 nm (CIE 15:2004, table T.1).
 */
const D65 = [82.75, 91.49, 93.43, 86.68, 104.86, 117.01, 117.81, 114.86, 115.92, 108.81, 109.35, 107.8, 104.79, 107.69, 104.41, 104.05, 100, 96.33, 95.79, 88.69, 90.01, 89.6, 87.7, 83.29, 83.7, 80.03, 80.21, 82.28, 78.28, 69.72, 71.61];

/** CIE 1931 2° colour matching functions, Wyman, Sloan and Shirley 2013's multi-lobe fit (their eq. 2, the piecewise Gaussians). */
function cmf(w) {
  const g = (x, m, s1, s2) => {
    const t = (x - m) * (x < m ? s1 : s2);
    return Math.exp(-0.5 * t * t);
  };
  return [
    1.056 * g(w, 599.8, 0.0264, 0.0323) + 0.362 * g(w, 442.0, 0.0624, 0.0374) - 0.065 * g(w, 501.1, 0.049, 0.0382),
    0.821 * g(w, 568.8, 0.0213, 0.0247) + 0.286 * g(w, 530.9, 0.0613, 0.0322),
    1.217 * g(w, 437.0, 0.0845, 0.0278) + 0.681 * g(w, 459.0, 0.0385, 0.0725),
  ];
}
/** XYZ (D65) → linear sRGB (IEC 61966-2-1). */
const XYZ2RGB = [3.2406, -1.5372, -0.4986, -0.9689, 1.8758, 0.0415, 0.0557, -0.204, 1.057];
/** The integration's weights: D65 × the matching functions, per band, as linear sRGB (the white's sum each channel 1). */
const BANDS = (() => {
  const out = [], white = [0, 0, 0];
  for (let i = 0; i < 31; i++) {
    const [x, y, z] = cmf(LAMBDA[i]).map((v) => v * D65[i]);
    const rgb = [0, 1, 2].map((c) => XYZ2RGB[c * 3] * x + XYZ2RGB[c * 3 + 1] * y + XYZ2RGB[c * 3 + 2] * z);
    out.push(rgb);
    for (let c = 0; c < 3; c++) white[c] += rgb[c];
  }
  return out.map((rgb) => rgb.map((v, c) => v / white[c]));
})();

/** Eumelanin's and pheomelanin's absorption (cm^-1, λ nm) in the melanosome: Jacques 1998 (as Donner and Jensen 2006 eq. 5, 6). */
const muEu = (w) => 6.6e11 * Math.pow(w, -3.33);
const muPheo = (w) => 2.9e15 * Math.pow(w, -4.75);
/** Skin's baseline absorption without its pigments (cm^-1): Jacques 1998, μa = 0.244 + 85.3 exp(−(λ − 154) / 66.2). */
const muBase = (w) => 0.244 + 85.3 * Math.exp(-(w - 154) / 66.2);
/** The reduced scattering (cm^-1): Jacques 2013, "Optical properties of biological tissues: a review", skin a' (λ / 500 nm)^-b. */
const muS = (w, a, b) => a * Math.pow(w / 500, -b);

/* ---------------------------------------------------------------- the two layers ---------------------------------------------------------------- */

/** Kubelka-Munk's K and S from μa, μs' (cm^-1). */
const kmKS = (ma, ms) => [2 * ma, Math.max(1e-6, 0.75 * ms - 0.25 * ma)];
/** A slab's reflectance and transmittance (Kubelka 1954): K, S per cm, d cm. */
function kmSlab(K, S, d) {
  const a = 1 + K / S, b = Math.sqrt(a * a - 1), x = b * S * d;
  const sh = Math.sinh(x), ch = Math.cosh(x), den = a * sh + b * ch;
  return [sh / den, b / den];
}
/** A semi-infinite layer's reflectance: R∞ = 1 + K/S − sqrt((K/S)² + 2 K/S). */
const kmInf = (K, S) => 1 + K / S - Math.sqrt((K / S) * (K / S) + (2 * K) / S);

/**
 * The eumelanin's share of the melanin by how much melanin (pigment.eu: [[mel, share], [mel, share]], straight in log melanin
 * between, flat past the ends): a fair skin's melanin more pheomelanin, a dark skin's nearly all eumelanin (Donner and Jensen
 * 2006 §5; the four tones' fit, pigment.tones).
 */
export function euOf(mel) {
  const [[m0, e0], [m1, e1]] = PG.eu;
  const t = Math.min(1, Math.max(0, Math.log(Math.max(mel, 1e-6) / m0) / Math.log(m1 / m0)));
  return e0 + (e1 - e0) * t;
}
/**
 * The layers' absorption (cm^-1) at band i for pigments P: { mel (the epidermis's melanin volume fraction), eu (its eumelanin share,
 * the rest pheomelanin), hb (the dermis's blood volume fraction), oxy (the blood's oxygen saturation), car (carotene, M) }.
 */
function absorption(P, i) {
  const w = LAMBDA[i], E = PG.layers;
  const eu = P.eu ?? euOf(P.mel), oxy = P.oxy ?? PG.oxy, car = (P.car ?? PG.car) * 2.303 * CAROTENE[i];
  const mel = P.mel * (eu * muEu(w) + (1 - eu) * muPheo(w));
  const epi = mel + (1 - P.mel) * muBase(w) + car;
  const blood = HB_K * (oxy * HB_OXY[i] + (1 - oxy) * HB_DEOXY[i]);
  const der = P.hb * blood + (1 - P.hb) * muBase(w) + car * E.carDermis;
  return [epi, der];
}

/** The skin's diffuse reflectance at each band (31) for pigments P (see absorption). */
export function reflectance(P) {
  const E = PG.layers, out = new Float64Array(31);
  for (let i = 0; i < 31; i++) {
    const w = LAMBDA[i], [ae, ad] = absorption(P, i);
    const [Ke, Se] = kmKS(ae, muS(w, E.epiS[0], E.epiS[1]));
    const [Kd, Sd] = kmKS(ad, muS(w, E.derS[0], E.derS[1]));
    const [Re, Te] = kmSlab(Ke, Se, E.epi / 10);
    const Rd = kmInf(Kd, Sd);
    out[i] = Re + (Te * Te * Rd) / (1 - Re * Rd);
  }
  return out;
}
/** Linear sRGB (white 1) for pigments P (see absorption); × pigment.gain (the diffuse share the colour is drawn with). */
export function albedoOf(P) {
  const R = reflectance(P), c = [0, 0, 0];
  for (let i = 0; i < 31; i++) for (let k = 0; k < 3; k++) c[k] += BANDS[i][k] * R[i];
  return c.map((v, k) => Math.max(0, v * PG.gain[k]));
}

/* ------------------------------------------------------------------ the table ------------------------------------------------------------------ */

const TB = PG.table;
/** A melanin fraction's place across the table (0..1): its square root over the range's (finer where the light skins are). */
export const melU = (m) => Math.sqrt(Math.min(1, Math.max(0, (m - TB.mel[0]) / (TB.mel[1] - TB.mel[0]))));
/** A blood fraction's place down a block (0..1): linear over the range. */
export const hbV = (h) => Math.min(1, Math.max(0, (h - TB.hb[0]) / (TB.hb[1] - TB.hb[0])));
const melOf = (u) => TB.mel[0] + u * u * (TB.mel[1] - TB.mel[0]);
const hbOf = (v) => TB.hb[0] + v * (TB.hb[1] - TB.hb[0]);

/**
 * The table: melanin across (w texels, melU), blood down (h texels each block, hbV); rows 0..h-1 the blood at oxy[0] (oxygenated),
 * h..2h-1 at oxy[1] (the deoxygenated: the cold's blue lips, the shock's grey). RGBA float (a 1), linear sRGB.
 */
export function pigmentTable(T = TB) {
  const w = T.w, h = T.h, data = new Float32Array(w * h * 2 * 4);
  for (let b = 0; b < 2; b++)
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const c = albedoOf({ mel: melOf(x / (w - 1)), hb: hbOf(y / (h - 1)), oxy: T.oxy[b], car: 0 });
        const o = ((b * h + y) * w + x) * 4;
        data[o] = c[0];
        data[o + 1] = c[1];
        data[o + 2] = c[2];
        data[o + 3] = 1;
      }
  return { w, h, data };
}
/** Where the vertex reads (mel, hb) at oxygenation share o (1 the oxygenated block, 0 the other): [u, v oxygenated, v not]. */
export function tableUV(mel, hb) {
  const w = TB.w, h = TB.h, H = 2 * h;
  const u = (melU(mel) * (w - 1) + 0.5) / w, y = hbV(hb) * (h - 1) + 0.5;
  return [u, y / H, (y + h) / H];
}
/** The table read in JS as the GPU does (bilinear between texels in each block, mixed by the oxygenation share k: 1 oxygenated). */
export function tableAt(tab, mel, hb, k = 1) {
  const { w, h, data } = tab;
  const fx = melU(mel) * (w - 1), fy = hbV(hb) * (h - 1);
  const x0 = Math.floor(fx), y0 = Math.floor(fy), x1 = Math.min(w - 1, x0 + 1), y1 = Math.min(h - 1, y0 + 1), tx = fx - x0, ty = fy - y0;
  const at = (b, x, y, c) => data[((b * h + y) * w + x) * 4 + c];
  const bil = (b, c) => (at(b, x0, y0, c) * (1 - tx) + at(b, x1, y0, c) * tx) * (1 - ty) + (at(b, x0, y1, c) * (1 - tx) + at(b, x1, y1, c) * tx) * ty;
  return [0, 1, 2].map((c) => bil(0, c) * k + bil(1, c) * (1 - k));
}

let TEX = null, TAB = null;
/** The table (made once). */
export const pigmentTab = () => (TAB ??= pigmentTable());
/** The table as a texture (RGBA half float, linear filtering, clamped; shared by every figure). */
export function pigmentTexture() {
  if (TEX) return TEX;
  const { w, h, data } = pigmentTab();
  const half = new Uint16Array(data.length);
  for (let i = 0; i < data.length; i++) half[i] = THREE.DataUtils.toHalfFloat(data[i]);
  const t = new THREE.DataTexture(half, w, 2 * h, THREE.RGBAFormat, THREE.HalfFloatType);
  t.magFilter = t.minFilter = THREE.LinearFilter;
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  t.generateMipmaps = false;
  t.colorSpace = THREE.NoColorSpace;
  t.name = 'skin:pigment';
  t.needsUpdate = true;
  return (TEX = t);
}

/* ------------------------------------------------------------------ the tones ------------------------------------------------------------------ */

/** The looks' skin tones as pigments (skin.json pigment.tones: mel, hb, car; each fitted to the old RGB base, its ΔE noted there). */
export const TONES = PG.tones;
export const toneOf = (name) => TONES[name] ?? TONES.medium;
/** The carotene's tint (its albedo over the table's, which has none) for a tone: the vertex multiplies the table by it (uHb[1].xyz). */
export function caroteneTint(P) {
  if (!(P.car > 0)) return [1, 1, 1];
  const a = albedoOf(P), b = albedoOf({ ...P, car: 0 });
  return a.map((v, i) => (b[i] > 1e-6 ? v / b[i] : 1));
}
export const toneAlbedo = (name) => albedoOf(toneOf(name));
const srgb1 = (v) => Math.pow(Math.max(0, Math.min(1, v)), 1 / 2.2);
/** A tone's albedo as the old RGB bases were written (sRGB by the engine's 2.2 power: garment.js lin1), for uSkin. */
export const toneSrgb = (name) => toneAlbedo(name).map(srgb1);

/**
 * Pigments for a skin colour seen (FEAT-495, WP-SCRIPTRUN2): rgb an sRGB colour (0..255, as lit in a picture: its lit side,
 * not its shade); the melanin and blood (skin.json pigment.fit's grid) whose albedo is nearest it (CIE76 ΔE), the carotene
 * the nearest tone's. → { mel, hb, car, dE, tone } (tone: the looks' skin name nearest).
 */
export function pigmentFor(rgb, F = PG.fit) {
  const lin = rgb.map((v) => Math.pow(Math.max(0, Math.min(255, v)) / 255, 2.2));
  let tone = 'medium', td = Infinity;
  for (const [k, P] of Object.entries(TONES)) {
    const d = deltaE(albedoOf(P), lin);
    if (d < td) (td = d), (tone = k);
  }
  const car = TONES[tone].car ?? 0;
  let best = { mel: TONES[tone].mel, hb: TONES[tone].hb, car, dE: td, tone };
  const u0 = Math.sqrt(F.mel[0]), u1 = Math.sqrt(F.mel[1]);
  for (let i = 0; i <= F.melSteps; i++) {
    const u = u0 + ((u1 - u0) * i) / F.melSteps, mel = u * u;
    for (let j = 0; j <= F.hbSteps; j++) {
      const hb = F.hb[0] + ((F.hb[1] - F.hb[0]) * j) / F.hbSteps;
      const d = deltaE(albedoOf({ mel, hb, car }), lin);
      if (d < best.dE) best = { mel: Math.round(mel * 1e5) / 1e5, hb: Math.round(hb * 1e5) / 1e5, car, dE: d, tone };
    }
  }
  best.dE = Math.round(best.dE * 100) / 100;
  return best;
}

/** CIE76 ΔE between two linear sRGB colours (D65). */
export function deltaE(a, b) {
  const lab = (c) => {
    const X = (0.4124 * c[0] + 0.3576 * c[1] + 0.1805 * c[2]) / 0.95047, Y = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2], Z = (0.0193 * c[0] + 0.1192 * c[1] + 0.9505 * c[2]) / 1.08883;
    const f = (t) => (t > 216 / 24389 ? Math.cbrt(t) : (24389 / 27 * t + 16) / 116);
    return [116 * f(Y) - 16, 500 * (f(X) - f(Y)), 200 * (f(Y) - f(Z))];
  };
  const p = lab(a), q = lab(b);
  return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
}

/* -------------------------------------------------------------- the scatter by tone -------------------------------------------------------------- */

/** Per channel, the light the epidermis sends back on its own and the whole (band-weighted, linear sRGB): { shallow, total }. */
export function layerShares(P) {
  const E = PG.layers, sh = [0, 0, 0], tot = [0, 0, 0];
  for (let i = 0; i < 31; i++) {
    const w = LAMBDA[i], [ae, ad] = absorption(P, i);
    const [Ke, Se] = kmKS(ae, muS(w, E.epiS[0], E.epiS[1]));
    const [Kd, Sd] = kmKS(ad, muS(w, E.derS[0], E.derS[1]));
    const [Re, Te] = kmSlab(Ke, Se, E.epi / 10);
    const Rd = kmInf(Kd, Sd), R = Re + (Te * Te * Rd) / (1 - Re * Rd);
    for (let c = 0; c < 3; c++) (sh[c] += Math.max(0, BANDS[i][c]) * Re), (tot[c] += Math.max(0, BANDS[i][c]) * R);
  }
  return { shallow: sh, total: tot };
}
const SC = PG.scatter;
const deepOf = (mel) => {
  const { shallow, total } = layerShares({ mel, hb: TONES.medium.hb, car: 0 });
  return total.map((t, c) => (t > 1e-9 ? 1 - shallow[c] / t : 1));
};
let DEEP_REF = null;
/** The deep share's ratio to the reference tone's (per channel, at most scatter.kMax): < 1 a darker skin, its light less deep. */
export function deepRatio(mel) {
  DEEP_REF ??= deepOf(SC.ref);
  const d = deepOf(mel);
  return d.map((v, c) => Math.min(SC.kMax, Math.max(SC.kMin ?? 0, v / Math.max(1e-6, DEEP_REF[c]))));
}
/** A melanin's step (0..steps-1) and the melanin it stands for: the figures' pre-integrated tables shared by step (melU spacing). */
export function melStep(mel) {
  const n = SC.steps, k = Math.round(melU(mel) * (n - 1));
  return { k, mel: melOf(k / (n - 1)) };
}
/**
 * The diffusion profile for a melanin (skin.json profile.gaussians reweighted): the first scatter.shallow gaussians × the shallow
 * share's change, the rest × the deep share's ratio (deepRatio, at least scatter.kMin), each channel's sum kept: a darker skin's red less far.
 */
export function scatterProfile(mel, G = SKIN.profile.gaussians) {
  const r = deepRatio(mel), n = SC.shallow;
  const out = G.map((g) => ({ v: g.v, rgb: g.rgb.slice() }));
  for (let c = 0; c < 3; c++) {
    let S = 0, D = 0;
    G.forEach((g, i) => (i < n ? (S += g.rgb[c]) : (D += g.rgb[c])));
    const D2 = Math.min(S + D, D * r[c]), k = S > 1e-9 ? (S + D - D2) / S : 1;
    out.forEach((g, i) => (g.rgb[c] = i < n ? G[i].rgb[c] * k : G[i].rgb[c] * (D > 1e-9 ? D2 / D : 0)));
  }
  return out;
}

/* ----------------------------------------------------------- the light through thin parts ----------------------------------------------------------- */

const TR = SKIN.transmission;
/** The light through d mm of his skin, per channel (band-weighted): his dermis's σ_tr = sqrt(3 μa (μa + μs')) along d × path, his epidermis twice. */
function throughAt(P, d) {
  const E = PG.layers, out = [0, 0, 0];
  for (let i = 0; i < 31; i++) {
    const w = LAMBDA[i], [ae, ad] = absorption(P, i), ms = muS(w, E.derS[0], E.derS[1]);
    const st = Math.sqrt(3 * ad * (ad + ms)) / 10; // (1/mm)
    const T = Math.exp(-st * d * TR.path - (2 * ae * E.epi) / 10);
    for (let c = 0; c < 3; c++) out[c] += Math.max(0, BANDS[i][c]) * T;
  }
  return out;
}
let TR_REF = null;
/**
 * The light through his thin parts by his pigments (skin.json transmission path): { sigma (1/mm per channel: the fall-off from
 * thin[0] to thin[1]), norm (per channel at thin[0], scale over the medium tone's red there) }. The vertex: weight × norm ×
 * exp(−sigma × (d − thin[0] mm)).
 */
export function transmitCoef(P) {
  const d0 = TR.thin[0] * 1000, d1 = TR.thin[1] * 1000;
  TR_REF ??= throughAt({ ...TONES.medium }, d0)[0];
  const a = throughAt(P, d0), b = throughAt(P, d1);
  return {
    sigma: a.map((v, c) => Math.max(0, Math.log(Math.max(v, 1e-12) / Math.max(b[c], 1e-12)) / (d1 - d0))),
    norm: a.map((v) => (TR.scale * v) / Math.max(TR_REF, 1e-12)),
  };
}

/* ------------------------------------------------------------- the blood by region ------------------------------------------------------------- */

const MAP = PG.map, GL = PG.global;
/** The map's regions as the vertex's uniform rows (uHbM: three vec4 a region: [cx, cy, rx, ry], [z, rest, blush, exert], [cold, anger, age, deox]). */
export const HB_MAP_N = MAP.length;
export const HB_MAP_ROWS = Float32Array.from(MAP.flatMap((R) => [R.c[0], R.c[1], R.r[0], R.r[1], R.z, R.rest, R.blush, R.exert, R.cold, R.anger, R.age, R.deox]));
/** The oxygenated block's share at the blood's rest saturation (pigment.oxy between the table's two). */
export const OXY_SHARE = (PG.oxy - TB.oxy[1]) / (TB.oxy[0] - TB.oxy[1]);

/**
 * The blood (volume fraction) and the oxygenated block's share at a head-local point h ([x, y, z]) for his rest blood hb0 and a
 * state st { blush, exert, cold, anger, fear, age } (0..1 each): the GLSL's (skinA6.js A6_VERT) and the WGSL's (tslFigure.js) map.
 */
export function hbAt(h, st = {}, hb0 = TONES.medium.hb) {
  const s = { blush: 0, exert: 0, cold: 0, anger: 0, fear: 0, age: 0, ...st };
  let hb = hb0, ox = OXY_SHARE, fl = 0;
  for (const R of MAP) {
    if (h[2] < R.z) continue;
    const qx = (Math.abs(h[0]) - R.c[0]) / R.r[0], qy = (h[1] - R.c[1]) / R.r[1], e = Math.exp(-(qx * qx + qy * qy));
    const f = e * (R.blush * s.blush + R.exert * s.exert + R.anger * s.anger);
    hb += e * (R.rest + R.cold * s.cold + R.age * s.age) + f;
    fl += f;
    ox -= e * R.deox * s.cold;
  }
  hb *= (1 + GL.exert * s.exert + GL.anger * s.anger) * (1 - GL.cold * s.cold) * (1 - GL.fear * s.fear);
  ox += (1 - ox) * GL.flushOxy * Math.min(1, fl / GL.flushRef);
  ox -= GL.fearDeox * s.fear + GL.coldDeox * s.cold;
  return { hb: Math.max(0, hb), ox: Math.min(1, Math.max(0, ox)) };
}

/**
 * A figure's pigment uniform (uHb: five vec4): [0] (his melanin's place across the table, his rest blood, the oxygenated block's
 * share at rest, 0), [1] (the carotene's tint), [2] the states (exert, cold, anger, fear: operator/rig.js updateFace writes them),
 * [3] (the light through's sigma, 0), [4] (its norm, 0). tone: a looks' skin name (or pigments { mel, hb, car }); seed: his flush
 * seed (garment.js faceOf face2.z, 0..1; 0.5 none). Into out (a Float32Array(20)) when given, the states kept.
 */
export function pigmentUniform(tone = 'medium', seed = 0.5, out = new Float32Array(20)) {
  const P = typeof tone === 'string' ? toneOf(tone) : { ...TONES.medium, ...tone };
  const hb = P.hb * (1 + PG.ruddy * ((Number.isFinite(seed) ? seed : 0.5) - 0.5));
  const ct = caroteneTint({ mel: P.mel, hb, car: P.car ?? 0 });
  const T = transmitCoef({ mel: P.mel, hb, car: P.car ?? 0 });
  out.set([melU(P.mel), hb, OXY_SHARE, 0], 0);
  out.set([...ct, 0], 4);
  out.set([...T.sigma, 0], 12);
  out.set([...T.norm, 0], 16);
  return out;
}
/** His albedo (linear) as the vertex works it out at a point (hbAt) from his uniform U (pigmentUniform's): the table × the carotene's tint. */
export function albedoAt(U, h, st = {}) {
  const { hb, ox } = hbAt(h, st, U[1]);
  const u = U[0], mel = TB.mel[0] + u * u * (TB.mel[1] - TB.mel[0]);
  return tableAt(pigmentTab(), mel, hb, ox).map((v, c) => v * U[4 + c]);
}
/** His rest albedo (linear: the body's, no region) for uSkin and the far paths. */
export const restAlbedo = (U) => albedoAt(U, [0, -2, -9]);
