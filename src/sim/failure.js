import RULES from '../files/rules/failure.json' with { type: 'json' };
import { MATERIALS, mechanics } from './materials.js';
import { BALLISTIC, ballisticClass } from './ballistics.js';

/**
 * One failure rule for everything that is pushed, rammed, run into or shot (FEAT-363; the numbers:
 * src/files/rules/failure.json). A material's numbers come from one place: its tensile strength σt (Pa) from
 * sim/materials.js mechanics (a share of its crushing strength: wood half, masonry, concrete, plaster, glass a tenth,
 * metals their whole), and its kind: brittle (plaster, brick, tiles), tough (wood, metal sheets) or glass;
 * a cloth's from sim/lines.js CLOTHS (its line strength N/m, wet or dry, over its thickness).
 *
 *   Sheets (cloth, sails, skins; a voxel thinner than its cell: plasterboard, a 2 cm plaster partition, a board):
 *     line strength     s = σt · t                          (N/m; a cloth's own strength, wet or dry)
 *     holds?            q = F / rim  against s               (rim: the contact's, m)
 *     punched through   W = σt · ε · rim · t · band          (J: the band of it round the hole breaks up; ε and band
 *                                                             its kind's: brittle 0.06 · 0.15 m, tough 0.12 · 0.1 m,
 *                                                             glass 0.01 · 0.08 m: failure.json kinds)
 *   Thick things (voxels):
 *     broken out        W = σt · ε · h³ · fill               (J: sim/crush.js breakWork, the energy of its volume)
 *   ε (workStrain, 0.06): the energy a cubic metre takes over its tensile strength; band: 0.15 m.
 *
 *   Rounds: a munition's penetration is given in mm of armour steel; in another material it goes
 *   steelEq = R_steel / R_material times as far (failureOf(m).R, J/m: its ballistic class's sim/ballistics.js
 *   BALLISTIC R, for masonry, concrete and stone times its own crushing strength over its class's reference's,
 *   failure.json bullets.byStrength: the one table the rule's σt is a share of too; resolveImpact spends the round's
 *   energy by the same R): 7 mm of steel for a rifle round is ~8 cm of brick, ~34 cm of pine, ~38 cm of plaster.
 *
 *   Wet: a material that goes soft soaked (sim/materials.js wetFail: plasterboard) is weaker wet (failure.json wet):
 *   wetShare(M, moist) of its strength, 1 dry down to wet.least at wetFail; cellShare(w, i) a voxel's (that and its
 *   cracks), read by sim/crush.js for a sheet's punch and line strength, a voxel's work and a barge.
 *   Studs in a skin (FEAT-363 WP-STUDS): a stud wall's skin cell where the gap has no voxel of its own holds that
 *   share of its cell as the stud's wood (world.stud, models/meshVoxels.js layStuds); studWork(w, i) breaks it, and its
 *   weight is in the cell's mass (cellMass). Where the gap has a voxel at a stud (world.studVoxel) that voxel is the
 *   stud's own: never a sheet, however little of the cell it fills (it is thin along the wall, not across it).
 *
 *   failureOf(m)                 a voxel material's { name, tensile (Pa), workStrain, brittle, glass, metal, kind,
 *                                sheetStrain, band, cls, R (J/m against a round) } (kind: 'brittle' | 'tough' |
 *                                'glass': its sheet's ε and band)
 *   wetShare(M, moist)           the share of its strength a material keeps at that moisture (kg/kg)
 *   studShareAt(w, i)            the share of voxel i that is a stud's wood (0: none)
 *   studWork(w, i)               J to break the stud's wood in voxel i (the rule's voxel work for its volume)
 *   isStudVoxel(w, i)            is voxel i a stud's own, in the gap (world.studVoxel): never a sheet (WP-STUDS2)
 *   wallSpanCode(a, lo, hi), wallSpanOf(code), wallSpanTurned(code, R)   a stud wall's two skins in one cell: its whole
 *                                thickness kept with the cell (world.wallSpan; drawn, not read by the rule; WP-STUDS4)
 *   cellMass(w, i)               kg of voxel i: its material over its fill and a stud's wood in it (world.stud)
 *   studDensity()                kg/m³ of a stud's wood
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
const KINDS = RULES.kinds;

const nameOf = (m) => (typeof m === 'number' ? MATERIALS[m]?.name : typeof m === 'string' ? m : m?.name);
const CACHE = new Map();

/** A voxel material's numbers for the rule (by name, id or MATERIALS entry). */
export function failureOf(m) {
  const name = nameOf(m);
  let f = CACHE.get(name);
  if (f) return f;
  const M = typeof m === 'object' && m ? m : MATERIALS.find((x) => x.name === name);
  const mech = mechanics(name);
  const cls = M ? ballisticClass(M) : null;
  const metal = cls === 'steel' || cls === 'metal';
  const tensile = (M?.combustible ? SHARE.combustible : metal ? SHARE.metal ?? SHARE.other : SHARE.other) * mech.strength;
  const glass = !!M && M.shatterTemp !== undefined && M.shatterTemp !== Infinity;
  const brittle = !!(mech.brittle || M?.brittle);
  // (its sheet's kind: a pane shatters, plaster and brick crumble, a board, a sheet of metal or plastic bends and tears)
  const kind = glass ? 'glass' : brittle && !metal ? 'brittle' : 'tough';
  const K = KINDS[kind] ?? KINDS.brittle;
  const bc = M ? cls : 'soft';
  f = { name, tensile, workStrain: WORK, brittle, glass, metal, kind, sheetStrain: K.workStrain, band: K.band, cls: bc, R: resistance(M, bc, mech.strength) };
  CACHE.set(name, f);
  return f;
}

/**
 * Its resistance to a round (J/m): its ballistic class's R (sim/ballistics.js BALLISTIC), for the classes in failure.json
 * bullets.byStrength times its crushing strength over the class's reference material's (to the exponent, between least
 * and most): one table with the rule's σt (plaster a fifth of brick's).
 */
const BY_STRENGTH = RULES.bullets.byStrength;
function resistance(M, cls, strength) {
  const R = (BALLISTIC[cls] ?? BALLISTIC.soft).R;
  if (!M || M.granular || !BY_STRENGTH?.classes.includes(cls)) return R;
  const ref = mechanics(cls).strength;
  if (!(ref > 0) || !(strength > 0)) return R;
  const k = Math.min(BY_STRENGTH.most, Math.max(BY_STRENGTH.least, (strength / ref) ** BY_STRENGTH.exponent));
  return R * k;
}

/** The share of its strength a material keeps at moisture moist (kg/kg): 1 dry, down to failure.json wet.least at its wetFail. */
export function wetShare(M, moist) {
  if (!M || !(M.wetFail < Infinity) || !(moist > 0)) return 1;
  const dry = Math.min(M.moisture ?? 0, M.wetFail * 0.9);
  const x = Math.min(1, Math.max(0, (moist - dry) / (M.wetFail - dry)));
  return 1 - (1 - RULES.wet.least) * x;
}
/** The share of its strength voxel i has: wet (wetShare) and cracked (world.crack) as it is. */
export function cellShare(w, i) {
  return wetShare(MATERIALS[w.mat[i]], w.moist?.[i] ?? 0) * Math.max(0, 1 - Math.min(1, w.crack?.[i] ?? 0));
}

const STUD = RULES.studWall.stud;
/** The share of voxel i that is a stud's wood (a stud wall's skin cell where the gap has no voxel: world.stud). */
export const studShareAt = (w, i) => w.stud?.[i] ?? 0;
/** The energy (J) to break the stud's wood in voxel i: the rule's voxel work for its volume. */
export const studWork = (w, i) => voxelWork(failureOf(STUD.material), w.h ?? 1, studShareAt(w, i));
/** Is voxel i a stud's own (the gap's cell at a stud, world.studVoxel: models/meshVoxels.js layStuds)? Never a sheet. */
export const isStudVoxel = (w, i) => !!w.studVoxel?.[i];

/**
 * A stud wall with both skins in one cell (WP-STUDS4; every stud wall at 25 cm: a 15-20 cm partition in a 25 cm cell)
 * keeps the wall's whole thickness with the cell (world.wallSpan, models/meshVoxels.js claimGrid): its axis across
 * (0 x, 1 y, 2 z) and its two skins' outer faces from the cell's low side in WALL_SPAN_STEPS-ths of the cell, so it is
 * drawn from one outer face to the other (render/thinVoxels.js thinCell, thinCode), the gap hidden. The rule does not
 * read it: the cell's fill is both skins already. One number a cell: 0 none, else 1 + axis + 3 · (lo + 33 · hi).
 */
export const WALL_SPAN_STEPS = 32;
/** The code of a wall span across axis a from lo to hi (shares of the cell from its low side); 0 when it is no span. */
export function wallSpanCode(a, lo, hi) {
  const L = Math.max(0, Math.floor(lo * WALL_SPAN_STEPS + 1e-6));
  const H = Math.min(WALL_SPAN_STEPS, Math.max(L + 1, Math.ceil(hi * WALL_SPAN_STEPS - 1e-6)));
  if (!(a >= 0 && a <= 2) || L >= WALL_SPAN_STEPS) return 0;
  return 1 + a + 3 * (L + (WALL_SPAN_STEPS + 1) * H);
}
/** A wall span's { a, lo, hi } (shares of the cell from its low side), or null (code 0). */
export function wallSpanOf(code) {
  if (!code) return null;
  const c = code - 1, q = (c / 3) | 0;
  return { a: c % 3, lo: (q % (WALL_SPAN_STEPS + 1)) / WALL_SPAN_STEPS, hi: ((q / (WALL_SPAN_STEPS + 1)) | 0) / WALL_SPAN_STEPS };
}
/**
 * A wall span laid in its file's frame put in the world's (R: the voxelizer's rotation, row-major, local = Rᵀ · world):
 * its axis the world axis the local one turns onto, its faces swapped when it turns onto the negative way; 0 when the
 * turn is not a quarter turn (no world axis is it).
 */
export function wallSpanTurned(code, R) {
  if (!code || !R) return code;
  const sp = wallSpanOf(code);
  for (let b = 0; b < 3; b++) {
    const c = R[3 * b + sp.a];
    if (Math.abs(c) < 1 - 1e-6) continue;
    return c > 0 ? wallSpanCode(b, sp.lo, sp.hi) : wallSpanCode(b, 1 - sp.hi, 1 - sp.lo);
  }
  return 0;
}
const STUD_RHO = MATERIALS.find((x) => x?.name === STUD.material)?.density ?? 500;
/** The density (kg/m³) of a stud's wood (failure.json studWall.stud.material's). */
export const studDensity = () => STUD_RHO;
/**
 * The mass (kg) of voxel i: its material over its fill (world.dens) and a stud's wood in it (world.stud: a stud wall's
 * skin where the gap has no voxel; WP-STUDS2), from the materials' densities.
 */
export function cellMass(w, i) {
  const M = MATERIALS[w.mat[i]];
  if (!M) return 0;
  return (M.density * Math.min(1, w.dens?.[i] ?? 1) + STUD_RHO * studShareAt(w, i)) * (w.h ?? 1) ** 3;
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
export const sheetWork = (f, t, rim) => f.tensile * (f.sheetStrain ?? f.workStrain) * rim * t * (f.band ?? RULES.sheet.band);

/** The energy (J) to break one voxel out of what it is built into (h its size, fill its share of the cell). */
export const voxelWork = (f, h, fill = 1) => f.tensile * h ** 3 * fill * f.workStrain;

/** Is voxel i a sheet: a thing thinner than its cell (a plasterboard, a board; its thickness h · dens)? */
export function isSheet(w, i) {
  // (a stud's own voxel in a wall's gap is thin along the wall, not across it: a stud, broken by its volume; WP-STUDS2)
  if (w.studVoxel?.[i]) return false;
  const d = w.dens?.[i] ?? 1;
  return d < RULES.sheet.maxFill && (w.h ?? 1) * d <= RULES.sheet.maxThickness;
}

/** How many mm of it a mm of armour steel is worth against a round (by their resistances, J/m). */
export function steelEquivalent(m) {
  // (a material by its own resistance, failureOf R; a ballistic class that is no material's name by its class's)
  const M = typeof m === 'string' ? MATERIALS.find((x) => x?.name === m) : typeof m === 'number' ? MATERIALS[m] : m;
  const R = M ? failureOf(M).R : (BALLISTIC[m] ?? BALLISTIC.soft).R;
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
