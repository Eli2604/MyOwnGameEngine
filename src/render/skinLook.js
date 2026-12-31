/**
 * The skin's look by region and by age (FEAT-455, WP-AGESKIN; src/files/rules/skinLook.json; docs/engine/people/age-and-skin.md):
 * what took the plastic off the skin. One set of numbers, written here into the WebGL program's text (operator/garment.js skinSurf,
 * operator/shader.js, operator/skinA6.js) and read by the WebGPU port (render/tslSkin.js skinLookBody, skinLookFace, skinDirect's
 * oil), so the two paths draw the same skin:
 *
 *  - the oil: the skin's specular × oil.base (skin's own F0, ~0.029, where three's dielectric is 0.04), the T-zone's × (1 + gain ×
 *    its weight), less with his skin's age (sOil: × the specular of each light, skinA6.js SPEC_A6);
 *  - the face's regions (eight gaussian ellipses, head-local, mirrored): oil (forehead, nose, chin: the old T-zone line's place),
 *    dry (cheeks, temples, ears), red (the cheeks, the nose and its wings, the ears: the flush's map, the seed's flush and
 *    blushing's, his age's redness in it), dark (under the eyes); the roughness by dry and oil, the under-eye darker with age;
 *  - the sheen broken at the 4 mm scale (tiers.breakup and up): the roughness's noise that still resolves at 0.5-4 m, where the
 *    pores and fine lines have faded (skin.json spotFade);
 *  - the skin's own uneven colour at the hand's scale (every tier);
 *  - the elbows and knees rougher and darker, more with age;
 *  - (FEAT-455 stage 2, WP-AGESKIN2) the old skin by the old ramp kO (old.ramp over his skin's age: 0 at 45 years and under, ~0.77
 *    at 75 and 1 at 90, WP-AGESKIN5): age spots, the colour more uneven, the under-eye and the temples darker, the thin skin (the temples, under the eyes,
 *    the backs of the hands) paler and bluish; the face's wrinkles read kO too (operator/faceWrinkles.js); and the sheen's
 *    brightness broken at a ~3 cm scale (breakup.oil) that still resolves at 4 m, where the 4 mm breakup does not.
 *
 * The regions' numbers go to the WebGL program as a uniform (uSkG: SKIN_LOOK_ROWS, three vec4 a region; WP-SHADERCOST: constants
 * in a uniform, not in the text, the figure's fragment at its size budget), so the text is the same from load to load (WP-SHADERCACHE).
 *
 *   SKIN_LOOK                    the rules
 *   SKIN_LOOK_ROWS               Float32Array (regions × 3 vec4: [cx, cy, rx, ry], [z, thin, 0, 0], [oil, dry, red, dark])
 *   faceRegionsAt(h)             → { oil, dry, red, dark } at a head-local point (the GLSL's skw, the tests')
 *   jointAt(rg, t)               → the elbow's or knee's weight (0..1) at a body region rg (vG.x) and t (vG.y)
 *   oilAt(w, age)                → the specular's factor for the regions' weights w and his skin's age
 *   oldOf(kA)                    → the old ramp kO (0..1) for his skin's age (uSkL.z)
 *   thinAt(h)                    → the thin skin's weight (0..1) at a head-local point (the regions' thin)
 *   SKIN_LOOK_DECL               GLSL: the regions' uniform
 *   SKIN_LOOK_COMMON             GLSL: skinSurf's base (the oil's base, the breakup, the mottling)
 *   SKIN_LOOK_BODY               GLSL: skinSurf's body (the joints), in place of its `if(!face)return;`
 *   SKIN_LOOK_FACE               GLSL: skinSurf's face (the regions; the flush's map), in place of the flush's own ellipses
 *   SKIN_LOOK_FLUSH_AGE          GLSL: his age's redness in the flush's amount (WP-SKINTONE: no longer drawn; the age's blood in skin.json pigment.map)
 */
import RULES from '../files/rules/skinLook.json' with { type: 'json' };

export const SKIN_LOOK = RULES;
const F = RULES.face, J = RULES.joints, O = RULES.oil, BU = RULES.breakup, MO = RULES.mottle, T = RULES.tiers, OL = RULES.old;
/** The regions' count: the GLSL's loop is uOpN × 2 (8). */
export const SKIN_LOOK_N = F.regions.length;
if (SKIN_LOOK_N !== 8) throw new Error('skinLook.json face.regions: eight (the GLSL loop of uOpN × 2)');

/** The regions as the uniform's rows (three vec4 each). */
export const SKIN_LOOK_ROWS = Float32Array.from(F.regions.flatMap((R) => [R.c[0], R.c[1], R.r[0], R.r[1], R.z, R.thin ?? 0, 0, 0, R.oil, R.dry, R.red, R.dark]));

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
/** The regions' weights at a head-local point h ([x, y, z]): each region's gaussian (at |x|) × its weights, summed, at most 1 (the GLSL's skw). */
export function faceRegionsAt(h) {
  const w = { oil: 0, dry: 0, red: 0, dark: 0 };
  for (const R of F.regions) {
    if (h[2] < R.z) continue;
    const qx = (Math.abs(h[0]) - R.c[0]) / R.r[0], qy = (h[1] - R.c[1]) / R.r[1];
    const e = Math.exp(-(qx * qx + qy * qy));
    for (const k of ['oil', 'dry', 'red', 'dark']) w[k] += e * R[k];
  }
  for (const k of Object.keys(w)) w[k] = Math.min(1, w[k]);
  return w;
}
/** The thin skin's weight at a head-local point h (each region's gaussian × its thin, summed, at most 1: the GLSL's skt). */
export function thinAt(h) {
  let t = 0;
  for (const R of F.regions) {
    if (h[2] < R.z || !R.thin) continue;
    const qx = (Math.abs(h[0]) - R.c[0]) / R.r[0], qy = (h[1] - R.c[1]) / R.r[1];
    t += Math.exp(-(qx * qx + qy * qy)) * R.thin;
  }
  return Math.min(1, t);
}
/** The old ramp kO for his skin's age (the GLSL's smoothstep(old.ramp, kA)): 0 at 45 years and under, ~0.77 at 75, 1 at 90 (WP-AGESKIN5). */
export function oldOf(kA) {
  const t = clamp((Math.min(kA, 1) - OL.ramp[0]) / (OL.ramp[1] - OL.ramp[0]), 0, 1);
  return t * t * (3 - 2 * t);
}
/** The elbow's or the knee's weight (the arms' rg 1, the legs' 2; t along the limb: 1 the joint). */
export const jointAt = (rg, t) => (Math.abs(rg - 1.5) < 1 ? Math.exp(-(((t - J.t) / J.wd) ** 2)) : 0);
/** The specular's factor: the base × (1 + gain × the oil weight × (1 - ageLoss × his skin's age (≤ 1))). */
export const oilAt = (w, age = 0) => O.base * (1 + O.gain * Math.min(w?.oil ?? 0, 1) * (1 - O.ageLoss * clamp(age, 0, 1)));

/* ---------------------------------------------------------------- the GLSL */

// (short literals: a dot always, no trailing zeros)
const g = (x) => {
  const t = (+x).toFixed(5).replace(/0+$/, '').replace(/^(-?)0\./, '$1.');
  return t === '-.' || t === '.' ? '0.' : t;
};
const v3 = (a) => `vec3(${a.map(g).join(',')})`;
/** (a tint as what it takes off: 1 - tint, so the GLSL's sc*=1.-x*that) */
const off = (a) => v3(a.map((x) => 1 - x));

/** smoothstep's short name in this GLSL and the wrinkles' (operator/faceWrinkles.js): operator/garment.js #defines it before skinSurf (WP-AGESKIN2: the figure's program at its size budget, test/bodyFix.test.js). */
export const SMS = 'smS';
/** The regions' uniform (SKIN_LOOK_ROWS). */
export const SKIN_LOOK_DECL = `uniform vec4 uSkG[${SKIN_LOOK_N * 3}];`;
/**
 * skinSurf's base (after the pores; p, sc, sr in scope): his skin's age (kA) and its old ramp (kO), the oil's base broken at ~3 cm, the
 * breakup (tiers.breakup), the mottling (more uneven old), the age spots (WP-AGESKIN5: small, soft and many, by the band-limited
 * vA, so none where they are under ~3 pixels; more and larger with kO: old.spots.more).
 */
export const SKIN_LOOK_COMMON = `float kA=min(uSkL.z,1.),kO=${SMS}(${g(OL.ramp[0])},${g(OL.ramp[1])},kA);sOil=${g(O.base)}*(1.+${g(BU.oil.k)}*(vn(p*${g(BU.oil.f)})-.5));if(uA6.x>${g(T.breakup - 0.5)})sr+=${g(BU.k)}*(vA(p,${g(BU.f)})-.5);sc*=1.+${SMS}(${g(MO.e[0])},${g(MO.e[1])},vn(p*${g(MO.f)}))*(1.+${g(MO.old)}*kO)*${v3(MO.tint.map((x) => MO.k * (x - 1)))}-kO*${SMS}(${g(OL.spots.e[0])}-${g(OL.spots.more ?? 0)}*kO,${g(OL.spots.e[1])},vA(p,${g(OL.spots.f)}))*${off(OL.spots.tint)};`;
/** skinSurf's body (in place of `if(!face)return;`): the elbows and knees rougher and darker, more with age; the backs of the hands thin old (kO). */
export const SKIN_LOOK_BODY = `if(!face){float ek=abs(vG.x-1.5)<1.?exp(-sq((vG.y-${g(J.t)})/${g(J.wd)})):0.;sr+=ek*(${g(J.rough)}+${g(J.age)}*kA);sc*=1.-ek*(${g(J.dark)}+${g(J.ageDark)}*kA)*${off(J.tint)}-kO*step(abs(vG.x-4.),.5)*${off(OL.thin.hand)};return;}`;
/**
 * skinSurf's face (in place of the flush's own map; h head-local in scope): the regions' weights skw (oil, dry, red, dark; each at most
 * 1: faceRegionsAt; a loop of uOpN (4) × 6, eight regions of three rows, a bound the compiler cannot see), the flush's map their red,
 * the roughness and oil by them (WP-SKINTONE: their red no longer the flush's map: the blood's, skin.json pigment.map, in the vertex's pigments), the under-eye darker with his skin's age (and old, kO); the thin skin's weight skt (thinAt: the
 * temples, under the eyes) paler and bluish old.
 */
export const SKIN_LOOK_FACE = `vec4 skw=vec4(0.);float skt=0.;for(int i=0;i<uOpN*6;i+=3){vec4 A=uSkG[i],Z=uSkG[i+1];vec2 q=(vec2(ax,h.y)-A.xy)/A.zw;float e=exp(-dot(q,q))*step(Z.x,h.z);skw+=uSkG[i+2]*e;skt+=Z.y*e;}skw=min(skw,1.);sr+=${g(F.rough.dry)}*skw.y-${g(F.rough.oil)}*skw.x;sOil*=1.+${g(O.gain)}*skw.x*(1.-${g(O.ageLoss)}*kA);sc*=1.-skw.w*(${g(F.dark.k)}+${g(F.dark.age)}*kA+${g(F.dark.old)}*kO)*${off(F.dark.tint)}-kO*min(skt,1.)*${off(OL.thin.tint)};`;
/** In the flush's amount, his age's redness (WP-SKINTONE: kept for the tests; the figure draws the age's blood from the pigments' map). */
export const SKIN_LOOK_FLUSH_AGE = `+${g(F.red.age)}*kA`;
