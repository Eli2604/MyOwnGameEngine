/**
 * The blast's law (PLAN3 EF; sim/blast.js is the blast itself, this its pure curve, without imports:
 * sim/shake.js, sim/vessels.js, sim/fragments.js and sim/bodyHarm.js read it from under the import
 * chains that cannot take blast.js's). See sim/blast.js for the note.
 */
export const TNT_J = 4.6e6;
export const P0 = 101325;
const C_AIR = 343;
export const tntOf = (E) => Math.max(1e-4, E / TNT_J);

// Swisdak's fits of Kingery–Bulmash, hemispherical surface burst: [Z from, Z to, c0..c4], ln y in kPa
// and kPa·ms / kg^⅓ against ln Z (Z in m / kg^⅓)
const KB_P = [
  [0.2, 2.9, 7.2106, -2.1069, -0.3229, 0.1117, 0.0685],
  [2.9, 23.8, 7.5938, -3.0523, 0.40977, 0.0261, -0.01267],
  [23.8, Infinity, 6.0536, -1.4066, 0, 0, 0],
];
const KB_I = [
  [0.2, 0.96, 5.522, 1.117, 0.6, -0.292, -0.087],
  [0.96, 2.38, 5.465, -0.308, -1.464, 1.362, -0.432],
  [2.38, 33.7, 5.2749, -0.4677, -0.2499, 0.0588, -0.00554],
  [33.7, Infinity, 5.9825, -1.062, 0, 0, 0],
];
function kb(T, Z) {
  const z = Math.max(0.2, Z);
  let r = T[T.length - 1];
  for (const x of T) if (z < x[1]) {
    r = x;
    break;
  }
  const u = Math.log(z);
  return Math.exp(r[2] + u * (r[3] + u * (r[4] + u * (r[5] + u * r[6]))));
}

/** The side-on overpressure (Pa) at scaled distance Z (m / kg^⅓) of a surface burst (Kingery–Bulmash). */
export const kbPressure = (Z) => 1000 * kb(KB_P, Z);
/** The side-on impulse (Pa·s per kg^⅓) at scaled distance Z of a surface burst (Kingery–Bulmash). */
export const kbImpulse = (Z) => kb(KB_I, Z);
/** The wind (m/s) behind a shock of overpressure dP (Pa): Rankine–Hugoniot. */
export const shockWind = (dP) => ((5 * dP) / (7 * P0)) * C_AIR / Math.sqrt(1 + (6 * dP) / (7 * P0));
/** The dynamic pressure (Pa) behind a shock of overpressure dP: q = 5 ΔP² / (2 (ΔP + 7 P₀)). */
export const dynamicPressure = (dP) => (5 * dP * dP) / (2 * (dP + 7 * P0));
/** The reflection coefficient of a shock of overpressure dP met face-on (2 … 8). */
export const reflectK = (dP) => 2 + (6 * dP) / (dP + 7 * P0);
const CD_BODY = 1.2;

/**
 * The blast of W kg of TNT at r m: { Z, dP (Pa side-on), I (Pa·s side-on), q (Pa dynamic), wind
 * (m/s), dPr, Ir (face-on on a wall), Ib (Pa·s on a body in the way: side-on plus its drag; inside
 * Z ≈ 1, where the fit's impulse dips (the fireball), held rising as Z^−1.3: what is that close is in it) }.
 * o: { free (a free-air burst: half the charge's worth) }.
 */
export function blastAt(W, r, o = {}) {
  const We = Math.max(1e-6, o.free ? W / 2 : W);
  const w3 = Math.cbrt(We);
  const Z = Math.max(0.05, r) / w3;
  const dP = kbPressure(Z);
  const I = kbImpulse(Z) * w3;
  const q = dynamicPressure(dP);
  const k = reflectK(dP);
  const In = Z < Z_PEAK ? kbImpulse(Z_PEAK) * w3 * (Z_PEAK / Z) ** 1.3 : I;
  return { Z, dP, I, q, wind: shockWind(dP), dPr: dP * k, Ir: I * k, Ib: In * (1 + (CD_BODY * q) / dP) };
}
const Z_PEAK = 0.96;

/** How far (m) from W kg of TNT the blast's key ('dP', 'Ib', …) still reaches v (0 if nowhere). o: blastAt's. */
export function blastReach(W, key, v, o = {}) {
  let lo = 0.05, hi = 2000;
  if (blastAt(W, lo, o)[key] < v) return 0;
  for (let k = 0; k < 40; k++) {
    const m = Math.sqrt(lo * hi);
    if (blastAt(W, m, o)[key] >= v) lo = m;
    else hi = m;
  }
  return lo;
}

/** How far (m) a blast of E J breaks and throws voxels (sim/explosions.js; a grenade ~3.7 m). */
export const blastRadius = (E, h = 0) => Math.max(3 * h, 0.4 * Math.cbrt(E / 1000));

/** sim/blast.js blast, for the modules under the cars' imports that cannot import blast.js (sim/vessels.js). */
export const BLAST_HOOK = { blast: null };
