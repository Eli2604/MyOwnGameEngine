import RULES from '../files/rules/failure.json' with { type: 'json' };
import { MATERIALS, mechanics } from './materials.js';
import { BALLISTIC, ballisticClass } from './ballistics.js';

/**
 * One failure rule for everything that is pushed, rammed, run into or shot (FEAT-363; the numbers:
 * src/files/rules/failure.json). A material's numbers come from one place: its tensile strength σt (Pa) from
 * sim/materials.js mechanics (a share of its crushing strength: wood half, masonry, concrete, plaster a tenth),
 * brittle or not; a cloth's from sim/lines.js CLOTHS (its line strength N/m, wet or dry, over its thickness).
 *
 *   Sheets (cloth, sails, skins; a voxel thinner than its cell: plasterboard, a 2 cm plaster partition, a board):
 *     line strength     s = σt · t                          (N/m; a cloth's own strength, wet or dry)
 *     holds?            q = F / rim  against s               (rim: the contact's, m)
 *     punched through   W = σt · ε · rim · t · band          (J: the band of it round the hole breaks up)
 *   Thick things (voxels):
 *     broken out        W = σt · ε · h³ · fill               (J: sim/crush.js breakWork, the energy of its volume)
 *   ε (workStrain, 0.06): the energy a cubic metre takes over its tensile strength; band: 0.15 m.
 *
 *   Rounds: a munition's penetration is given in mm of armour steel; in another material it goes
 *   steelEq = R_steel / R_material times as far (sim/ballistics.js BALLISTIC R, J/m: the same numbers
 *   resolveImpact spends the round's energy by): 7 mm of steel for a rifle round is ~8 cm of brick, ~34 cm of pine.
 *
 *   failureOf(m)                 a voxel material's { name, tensile (Pa), workStrain, brittle, sheet (can be one) }
 *   clothFailure(M, wet)         a cloth's (CLOTHS entry, or a net's M): { tensile, thickness, line (N/m), brittle: false }
 *   lineStrength(f, t)           σt · t (N/m); clothLine(M, wet): a cloth's own (CLOTHS strength × (1 + wetStrength · wet))
 *   sheetAnswer(F, rim, s)       { tears, q, strength, over } (the line load against the line strength)
 *   sheetWork(f, t, rim)         J to punch a sheet through round a rim
 *   voxelWork(f, h, fill)        J to break one voxel out (fill: its share of the cell)
 *   isSheet(w, i)                is the voxel a sheet (thinner than its cell: world.dens < sheet.maxFill)
 *   steelEquivalent(m)           mm of it a mm of armour steel stops as well (by its ballistic class)
 *   perforates(mmSteel, m, t)    does a round good for mmSteel of armour go through t m of it → { through, reach (m), left }
 *
 * Pure: no world writes, no three.js.
 */
export const FAILURE = RULES;
const WORK = RULES.workStrain;
const SHARE = RULES.tensileShare;

const nameOf = (m) => (typeof m === 'number' ? MATERIALS[m]?.name : typeof m === 'string' ? m : m?.name);
const CACHE = new Map();

/** A voxel material's numbers for the rule (by name, id or MATERIALS entry). */
export function failureOf(m) {
  const name = nameOf(m);
  let f = CACHE.get(name);
  if (f) return f;
  const M = typeof m === 'object' && m ? m : MATERIALS.find((x) => x.name === name);
  const mech = mechanics(name);
  const tensile = (M?.combustible ? SHARE.combustible : SHARE.other) * mech.strength;
  f = { name, tensile, workStrain: WORK, brittle: !!(mech.brittle || M?.brittle), glass: !!M && M.shatterTemp !== undefined && M.shatterTemp !== Infinity };
  CACHE.set(name, f);
  return f;
}

/** A cloth's own line strength (N/m) wet or dry: CLOTHS strength × (1 + wetStrength · wet). */
export function clothLine(M = {}, wet = 0) {
  const k = Math.min(1, Math.max(0, wet || 0));
  return (M.strength ?? 0) * (1 + (M.wetStrength ?? 0) * k);
}
/** A cloth as a sheet of the rule: its thickness from its areal mass, its tensile strength its line strength over it. */
export function clothFailure(M = {}, wet = 0) {
  const thickness = (M.gsm ?? 0.15) / RULES.cloth.fibreDensity;
  const line = clothLine(M, wet);
  return { name: M.name ?? 'cloth', tensile: line / thickness, thickness, line, workStrain: WORK, brittle: false };
}

/** A sheet's line strength (N/m): σt · t. */
export const lineStrength = (f, t) => f.tensile * t;

/** Does a sheet hold a contact's force F (N) pressed round its rim (m)? Its line load F / rim against its line strength. */
export function sheetAnswer(F, rim, strength) {
  const q = F / Math.max(1e-6, rim);
  return { tears: q > strength, q, strength, over: q / Math.max(1e-9, strength) };
}

/** The energy (J) to punch a sheet of thickness t through round a rim (m): the band round the hole breaks up. */
export const sheetWork = (f, t, rim) => f.tensile * f.workStrain * rim * t * RULES.sheet.band;

/** The energy (J) to break one voxel out of what it is built into (h its size, fill its share of the cell). */
export const voxelWork = (f, h, fill = 1) => f.tensile * h ** 3 * fill * f.workStrain;

/** Is voxel i a sheet: a thing thinner than its cell (a plasterboard, a board; its thickness h · dens)? */
export function isSheet(w, i) {
  const d = w.dens?.[i] ?? 1;
  return d < RULES.sheet.maxFill && (w.h ?? 1) * d <= RULES.sheet.maxThickness;
}

/** How many mm of it a mm of armour steel is worth against a round (by their resistances, J/m). */
export function steelEquivalent(m) {
  const cls = typeof m === 'string' && BALLISTIC[m] ? m : ballisticClass(typeof m === 'string' ? MATERIALS.find((x) => x.name === m) : m);
  const R = (BALLISTIC[cls] ?? BALLISTIC.soft).R;
  return BALLISTIC[RULES.bullets.steelClass].R / R;
}

/**
 * A round good for mmSteel mm of armour steel against t m of a material: does it go through? → { through,
 * reach (m of the material it could go through), left (the share of its energy left at the back, 0 when it stops) }.
 */
export function perforates(mmSteel, m, t) {
  const reach = (mmSteel / 1000) * steelEquivalent(m);
  const through = reach > t;
  return { through, reach, left: through ? 1 - t / reach : 0 };
}
