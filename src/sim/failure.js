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
 *   wallBoxOf(code), wallShapeOf(code), wallShapeCode(lo, hi)   two stud walls meeting in one cell (a corner, a T):
 *                                the box round both, kept in the same array (WP-STUDS5)
 *   wallCrossCode(free, lo, hi), wallCrossOf(code), wallBoxesOf(code)   four stud walls meeting in one cell (a cross):
 *                                its two arms; any code's boxes, one or two (WP-STUDS6)
 *   wallTurnOf(w, i)             a cell put back turned off the quarter turns with a lifted lump: its turn (WP-STUDS6)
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
/** A wall span's { a, lo, hi } (shares of the cell from its low side), or null (code 0, or a box: wallBoxOf). */
export function wallSpanOf(code) {
  if (!code || code >= WALL_BOX) return null;
  const c = code - 1, q = (c / 3) | 0;
  return { a: c % 3, lo: (q % (WALL_SPAN_STEPS + 1)) / WALL_SPAN_STEPS, hi: ((q / (WALL_SPAN_STEPS + 1)) | 0) / WALL_SPAN_STEPS };
}

/**
 * Two stud walls whose skins meet in one cell (WP-STUDS5: a corner, a T on a 25 cm grid; models/meshVoxels.js
 * claimGrid): the cell keeps the box round both walls there, so it is drawn at their whole thickness (one box a cell:
 * the instanced voxels draw one box a cell, render/thinVoxels.js). Along one axis (`free`, up for a wall standing) it
 * is whole; across each of the other two it reaches one side of the cell at least (the wall that runs on that way),
 * from the other wall's outer face: a range [lo, 1] or [0, hi] in WALL_SPAN_STEPS-ths, one of WALL_BOX_RANGES
 * numbers (0..31: [L, 1]; 33..63: [0, H] for H 1..31). In the same Uint16 as a span, from WALL_BOX up:
 * WALL_BOX + free + 3 · (r₁ + WALL_BOX_RANGES · r₂), r₁ the lower axis's range, r₂ the higher's.
 */
export const WALL_BOX = 4096;
const WALL_BOX_RANGES = 64;
const Sx = WALL_SPAN_STEPS;
/** A range [lo, hi] of the cell as a box range number, or -1 (it reaches neither side; whole: 0). */
function boxRange(lo, hi) {
  const L = Math.max(0, Math.floor(lo * Sx + 1e-6)), H = Math.min(Sx, Math.ceil(hi * Sx - 1e-6));
  if (H >= Sx) return L < Sx ? L : -1;
  if (L <= 0 && H >= 1) return Sx + H;
  return -1;
}
const rangeOf = (r) => (r <= Sx ? [r / Sx, 1] : [0, (r - Sx) / Sx]);
/** A box code's { free, lo: [3], hi: [3] } (shares of the cell from its low side each way), or null (not a box). */
export function wallBoxOf(code) {
  if (!(code >= WALL_BOX)) return null;
  const c = code - WALL_BOX, free = c % 3, q = (c / 3) | 0;
  const r1 = q % WALL_BOX_RANGES, r2 = (q / WALL_BOX_RANGES) | 0;
  if (free > 2 || r2 >= WALL_BOX_RANGES) return null;
  const lo = [0, 0, 0], hi = [1, 1, 1];
  const [b1, b2] = [0, 1, 2].filter((b) => b !== free);
  [lo[b1], hi[b1]] = rangeOf(r1);
  [lo[b2], hi[b2]] = rangeOf(r2);
  return { free, lo, hi };
}
/** Any code's shape as { lo: [3], hi: [3] } each way (a span: whole along its two other axes), or null (0, a cross). */
export function wallShapeOf(code) {
  const bx = wallBoxOf(code);
  if (bx) return { lo: bx.lo, hi: bx.hi };
  const sp = wallSpanOf(code);
  if (!sp) return null;
  const lo = [0, 0, 0], hi = [1, 1, 1];
  lo[sp.a] = sp.lo;
  hi[sp.a] = sp.hi;
  return { lo, hi };
}
/**
 * The code of a shape { lo: [3], hi: [3] } (shares of the cell): thin one way a span (wallSpanCode), two ways a box
 * (whole the third way, each range reaching a side), else 0 (whole, thin three ways, or a box that reaches no side).
 */
export function wallShapeCode(lo, hi) {
  const thin = [0, 1, 2].filter((b) => Math.floor(lo[b] * Sx + 1e-6) > 0 || Math.ceil(hi[b] * Sx - 1e-6) < Sx);
  if (thin.length === 1) return wallSpanCode(thin[0], lo[thin[0]], hi[thin[0]]);
  if (thin.length !== 2) return 0;
  const free = 3 - thin[0] - thin[1];
  const r1 = boxRange(lo[thin[0]], hi[thin[0]]), r2 = boxRange(lo[thin[1]], hi[thin[1]]);
  if (r1 < 0 || r2 < 0) return 0;
  return WALL_BOX + free + 3 * (r1 + WALL_BOX_RANGES * r2);
}
/**
 * Four stud walls meeting in one cell (WP-STUDS6: a cross on a 25 cm grid; models/meshVoxels.js wallSpans): the cell
 * keeps both walls' arms, a plus: whole along `free` (up for walls standing); across each of the other two axes b the
 * arm thin across b (the wall running along the third axis), from lo[b] to hi[b], whole along it. Two boxes (render/
 * thinVoxels.js thinCell draws both: the cell's one extra instance). Each range reaches neither side of the cell (one
 * that does is no cross: none, drawn as before), in WALL_CROSS_STEPS-ths rounded outward (16ths: the Uint16 has room
 * for 105 pairs 1 ≤ L < H ≤ 15 an axis, three ways for free, not 32nds' 465): a pair number p (L by L, H by H), from
 * WALL_CROSS up: WALL_CROSS + free + 3 · (p₁ + 105 · p₂), p₁ the lower axis's. 16384 to 49458.
 */
export const WALL_CROSS = WALL_BOX + 3 * WALL_BOX_RANGES * WALL_BOX_RANGES;
export const WALL_CROSS_STEPS = 16;
const CX = WALL_CROSS_STEPS;
const CROSS_PAIRS = [];
const CROSS_PAIR = new Int16Array((CX + 1) * (CX + 1)).fill(-1);
for (let L = 1; L < CX; L++) for (let H = L + 1; H < CX; H++) (CROSS_PAIR[L * (CX + 1) + H] = CROSS_PAIRS.length), CROSS_PAIRS.push([L, H]);
const NP = CROSS_PAIRS.length;
/** A range [lo, hi] of the cell as a cross pair number, rounded outward, or -1 (it reaches a side). */
function crossPair(lo, hi) {
  const L = Math.max(0, Math.floor(lo * CX + 1e-6)), H = Math.min(CX, Math.max(L + 1, Math.ceil(hi * CX - 1e-6)));
  return L >= 1 && H <= CX - 1 ? CROSS_PAIR[L * (CX + 1) + H] : -1;
}
/** The code of a cross whole along free, its arms' ranges lo[b]..hi[b] across the other two axes; 0 when none fits. */
export function wallCrossCode(free, lo, hi) {
  if (!(free >= 0 && free <= 2)) return 0;
  const [b1, b2] = [0, 1, 2].filter((b) => b !== free);
  const p1 = crossPair(lo[b1], hi[b1]), p2 = crossPair(lo[b2], hi[b2]);
  if (p1 < 0 || p2 < 0) return 0;
  return WALL_CROSS + free + 3 * (p1 + NP * p2);
}
/** A cross code's { free, lo: [3], hi: [3] } (free whole; each other axis its arm's range), or null (not a cross). */
export function wallCrossOf(code) {
  if (!(code >= WALL_CROSS)) return null;
  const c = code - WALL_CROSS, free = c % 3, q = (c / 3) | 0, p1 = q % NP, p2 = (q / NP) | 0;
  if (p2 >= NP) return null;
  const lo = [0, 0, 0], hi = [1, 1, 1];
  const [b1, b2] = [0, 1, 2].filter((b) => b !== free);
  [lo[b1], hi[b1]] = CROSS_PAIRS[p1].map((v) => v / CX);
  [lo[b2], hi[b2]] = CROSS_PAIRS[p2].map((v) => v / CX);
  return { free, lo, hi };
}
/**
 * Any code's boxes, [{ lo: [3], hi: [3] }] (shares of the cell): a span or a box one, a cross its two arms (each whole
 * along its wall and up, across it its range), or null (0).
 */
export function wallBoxesOf(code) {
  const X = wallCrossOf(code);
  if (!X) {
    const S = wallShapeOf(code);
    return S ? [S] : null;
  }
  const [b1, b2] = [0, 1, 2].filter((b) => b !== X.free);
  const arm = (b) => {
    const lo = [0, 0, 0], hi = [1, 1, 1];
    (lo[b] = X.lo[b]), (hi[b] = X.hi[b]);
    return { lo, hi };
  };
  return [arm(b1), arm(b2)];
}
/**
 * A cell put back turned off the quarter turns with a lifted lump (WP-STUDS6; sim/movingBody.js restamp): its code in
 * world.wallSpan is in the lump's build frame, world.wallTurn[i] (1-based) names its turn in world.wallTurns: 12 numbers,
 * M (row-major) and t, a world point c (m) in the build frame at M · c + t (the build cell it falls in: floor of that
 * over h). → that entry, or null (an unturned cell: its code in the world's frame).
 */
export const wallTurnOf = (w, i) => (w.wallTurn?.[i] ? w.wallTurns?.[w.wallTurn[i] - 1] ?? null : null);
/** The most turns a world keeps (world.wallTurn is a Uint16 a cell); a lump put back past it is drawn as its fill. */
export const WALL_TURNS_MAX = 65535;
// (how near a quarter turn a turned wall must be for its cells to keep their drawn thickness: failure.json)
const TURN_COS = Math.cos(((RULES.studWall.spanTurnDeg ?? 0) * Math.PI) / 180) - 1e-6;
/**
 * A wall span or box laid in its file's frame put in the world's (R: the voxelizer's rotation, row-major, local = Rᵀ ·
 * world; a lifted lump's turn, sim/movingBody.js): each axis the world axis the local one turns onto, its faces swapped
 * when it turns onto the negative way; 0 when the turn is not within studWall.spanTurnDeg of a quarter turn (a lifted
 * lump keeps its build frame's code then, with its turn: wallTurnOf; WP-STUDS6). A cross turned so too (WP-STUDS6).
 */
export function wallSpanTurned(code, R) {
  if (!code || !R) return code;
  const sp = wallSpanOf(code);
  if (sp) {
    for (let b = 0; b < 3; b++) {
      const c = R[3 * b + sp.a];
      if (Math.abs(c) < TURN_COS) continue;
      return c > 0 ? wallSpanCode(b, sp.lo, sp.hi) : wallSpanCode(b, 1 - sp.hi, 1 - sp.lo);
    }
    return 0;
  }
  const X = wallCrossOf(code);
  const S = X ?? wallShapeOf(code);
  if (!S) return 0;
  const lo = [0, 0, 0], hi = [1, 1, 1], used = [false, false, false];
  let free = -1;
  for (let a = 0; a < 3; a++) {
    let ok = false;
    for (let b = 0; b < 3 && !ok; b++) {
      const c = R[3 * b + a];
      if (used[b] || Math.abs(c) < TURN_COS) continue;
      if (c > 0) (lo[b] = S.lo[a]), (hi[b] = S.hi[a]);
      else (lo[b] = 1 - S.hi[a]), (hi[b] = 1 - S.lo[a]);
      if (X && a === X.free) free = b;
      used[b] = ok = true;
    }
    if (!ok) return 0;
  }
  return X ? wallCrossCode(free, lo, hi) : wallShapeCode(lo, hi);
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
