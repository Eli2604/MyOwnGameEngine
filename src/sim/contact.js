import { MATERIALS, MAT, mechanics } from './materials.js';
import { contact as hertz } from '../audio/physics.js';
import { groundTop, surfaceAt } from './groundContact.js';
import { stampMark, soleSink, MARK_GROUND } from './groundMarks.js';

/**
 * One collision rule for every pair of things that meet (PLAN3 FD): from the two
 * materials (sim/materials.js: their mechanics, E, hardness, strength, brittleness, density, loss)
 * and the blow (the closing speed along the normal, the slide along it, or the energy), which of
 * the two breaks and how, which leaves a mark on the other and what mark, and the bounce and the
 * friction of the pair. Pure (no three.js, no Math.random): the callers apply what it decides.
 *
 *  - The pair (pairOf): friction μ = √(μa·μb) and restitution e = √(ea·eb) of the surfaces
 *    (surfaceOf: by the material's mechanics class, with measured overrides), and a few pairs
 *    measured as pairs (PAIR: steel on ice, rubber on ice, rubber on concrete). The rigid bodies'
 *    contacts (physics/world.js) take theirs from here (physics/materials.js re-exports these).
 *  - The energy: of what the blow brings (½ μ v², μ the reduced mass: the ground and a building's
 *    wall infinitely heavy), (1 − e²) is lost in the contact, and it is shared by the two by their
 *    compliance (1/E: the softer one gives, takes the work): a glass pane on mud gives the mud
 *    almost all of it (the mud takes a print, the pane is whole); on concrete the pane takes 30 %.
 *  - Breaking (BREAK, J per kg of the piece by its material, × the thing's `fragile`): what one
 *    takes past it, it breaks in its material's way: 'shatter' (glass, ceramic, tiles, ice: into
 *    shards), 'burst' (stone, brick, concrete, bone: into lumps and chips), 'splinter' (wood),
 *    'crumble' (plaster, soil, charcoal), 'tear' (cloth, leather: only to a great blow or an edge);
 *    'dent' (metal, plastic: it bends, never breaks to a blow: the dent's depth W/(σ·A·thin));
 *    'squash' (rubber, foam, a sandbag: it gives and comes back, or settles); 'none' (liquids).
 *    A thing of infinite mass (the ground, a wall's face) breaks only by `breakJ` given (the
 *    voxel's work: sim/crush.js breakWork), else it is marked.
 *  - The marks (on the one hit, by the other): the soft ground takes an 'imprint' (its depth the
 *    ground's own give, sim/groundMarks.js soleSink: Bekker, by the blow's force over its area;
 *    grass laid flat); metal a 'dent'; glass a 'crack' (starred) short of breaking; stone, brick and
 *    concrete a 'chip' from what is as hard; wood a 'dent' (a gouge); a slide along it a 'scrape'
 *    (paint, wood, stone); a hot thing a 'scorch'; flesh hard enough a 'blood' smear.
 *
 *   surfaceOf(m)                       { name, friction, restitution } of a material (name | id)
 *   combine(sa, sb)                    { friction, restitution } of two surfaces (PAIR by their names)
 *   pairOf(a, b)                       { friction, restitution, shareA } of two materials (cached)
 *   breakOf(m)                         { how, J } its way of breaking and the J/kg it takes
 *   resolveContact(A, B, o)            the outcome: { e, friction, energy, dissipated, force, a, b }
 *        A, B: { material, mass (kg; Infinity: the ground, a wall), fragile (× its J), thin (dent: a
 *              sheet's ×), temp (°C), area (m² of the contact), breakJ (J: a fixed thing's), ground }
 *        o: { speed (m/s, closing along the normal), slide (m/s along the face), energy (J, instead) }
 *        a, b: { material, how, taken (J), ratio (taken / what breaks it), breaks, pieces, dent (m),
 *                mark: { kind, size, depth? } | null (on this one, by the other) }
 *   voxelBlow(M, E, anchored)           a piece striking a voxel of what is built (physics/simPhysics.js
 *                                      fragmentHit, the debris): { outcome: 'shatter' | 'crack' | null, crack }
 *   applyMarks(sim, r, at)             the marks into the world: imprints into the ground's marks
 *                                      (sim/groundMarks.js stampStrip), the rest as decals (w.decals:
 *                                      render/blood.js) → how many
 *   CONTACT                            the budgets (marks a step) and the thresholds
 */

/* ------------------------------------------------------------------ the surfaces (friction, bounce) */

// representative dry friction against like surfaces (engineering tables), by mechanics shape class
const BY_SHAPE = { shell: 0.45, plate: 0.45, bar: 0.45, block: 0.6, soft: 0.8, granular: 0.75, liquid: 0.05 };
const OVERRIDE = {
  steel: { friction: 0.5 }, deckSteel: { friction: 0.5 }, aluminium: { friction: 0.45 }, copper: { friction: 0.5 }, brass: { friction: 0.4 },
  glass: { friction: 0.4 }, ice: { friction: 0.05, restitution: 0.25 }, rubber: { friction: 1.0, restitution: 0.7 },
  wood: { friction: 0.5 }, oak: { friction: 0.5 }, pine: { friction: 0.5 }, concrete: { friction: 0.7 }, brick: { friction: 0.65 },
  stone: { friction: 0.6 }, soil: { friction: 0.7 }, mud: { friction: 0.35, restitution: 0.02 }, beachSand: { friction: 0.7 },
  quarrySand: { friction: 0.7 }, grass: { friction: 0.55 }, flesh: { friction: 0.8, restitution: 0.08 }, plastic: { friction: 0.35 },
  water: { friction: 0.02, restitution: 0 },
};
const DEFAULT = { name: 'default', friction: 0.55, restitution: 0.25 };
const surfCache = new Map();

/** A material's own surface (name or voxel id; null: the default): its friction against its like and its bounce. */
export function surfaceOf(m) {
  if (m === null || m === undefined || m === 0) return DEFAULT;
  if (surfCache.has(m)) return surfCache.get(m);
  const name = typeof m === 'number' ? MATERIALS[m]?.name : m;
  if (!name || (MAT[name] === undefined && !OVERRIDE[name] && !MECH_ONLY.has(name))) {
    surfCache.set(m, DEFAULT);
    return DEFAULT;
  }
  const M = mechanics(name);
  const friction = BY_SHAPE[M.shape] ?? 0.55;
  // a hard, little-damped material gives the energy back (steel ~0.6, wood ~0.3, soil ~0.1)
  const restitution = Math.max(0.02, Math.min(0.8, 0.1 + 0.5 * M.hardness * (1 - Math.min(1, M.eta * 5))));
  const s = { name, friction, restitution, ...OVERRIDE[name] };
  surfCache.set(m, s);
  return s;
}
// (what has mechanics but is not a voxel: a ceramic pot, a person, ice)
const MECH_ONLY = new Set(['ceramic', 'flesh', 'scales', 'feathers', 'plate', 'kevlar', 'ice', 'leather']);

/** Pairs measured as pairs (not the mean of their surfaces): { friction?, restitution? }, by 'a|b' sorted. */
export const PAIR = {
  'ice|steel': { friction: 0.03 }, // a skate's blade, a sledge's runner
  'ice|rubber': { friction: 0.15 },
  'concrete|rubber': { friction: 0.9 },
  'glacierIce|rubber': { friction: 0.15 },
  'rubber|steel': { friction: 0.7 },
};
const pairKey = (a, b) => (a < b ? `${a}|${b}` : `${b}|${a}`);

/** Two surfaces in contact: the pair's friction and bounce (√ of the two, or the pair's own). */
export function combine(a, b) {
  const P = a.name && b.name ? PAIR[pairKey(a.name, b.name)] : null;
  const f = Math.sqrt(a.friction * b.friction), e = Math.sqrt(a.restitution * b.restitution);
  return P ? { friction: P.friction ?? f, restitution: P.restitution ?? e } : { friction: f, restitution: e };
}

/* ------------------------------------------------------------------ how a material breaks */

/**
 * How each material breaks, and the energy (J per kg of the piece, of what it takes of the blow)
 * that breaks it: glass from a waist-high drop onto stone, a brick from ~3 m onto concrete, a crate
 * from ~4 m; metal dents (J: what makes a dent worth drawing), never breaks to a blow.
 */
export const BREAK = {
  glass: { how: 'shatter', J: 2 }, ceramic: { how: 'shatter', J: 3 }, tiles: { how: 'shatter', J: 5 },
  ice: { how: 'shatter', J: 3 }, glacierIce: { how: 'shatter', J: 4 }, coral: { how: 'burst', J: 10 }, sinter: { how: 'burst', J: 8 },
  brick: { how: 'burst', J: 12 }, concrete: { how: 'burst', J: 20 }, stone: { how: 'burst', J: 30 }, ashlar: { how: 'burst', J: 30 },
  basalt: { how: 'burst', J: 40 }, bedrock: { how: 'burst', J: 40 }, hillRock: { how: 'burst', J: 30 }, sandstone: { how: 'burst', J: 15 },
  bone: { how: 'burst', J: 25 }, ossuary: { how: 'burst', J: 15 }, plate: { how: 'shatter', J: 60 },
  plaster: { how: 'crumble', J: 6 }, ceilingTile: { how: 'crumble', J: 2 }, charcoal: { how: 'crumble', J: 4 }, forgeCoal: { how: 'crumble', J: 4 },
  soil: { how: 'crumble', J: 2 }, mud: { how: 'squash', J: Infinity }, ash: { how: 'crumble', J: 0.5 }, tephra: { how: 'crumble', J: 1 },
  wood: { how: 'splinter', J: 20 }, pine: { how: 'splinter', J: 20 }, oak: { how: 'splinter', J: 35 }, willow: { how: 'splinter', J: 15 },
  bark: { how: 'splinter', J: 20 }, deadWood: { how: 'splinter', J: 10 }, twigs: { how: 'splinter', J: 5 }, shingles: { how: 'splinter', J: 8 },
  steel: { how: 'dent', J: 4 }, deckSteel: { how: 'dent', J: 6 }, steelProfile: { how: 'dent', J: 8 }, aluminium: { how: 'dent', J: 2 },
  copper: { how: 'dent', J: 2.5 }, brass: { how: 'dent', J: 3 }, plastic: { how: 'dent', J: 6 }, liion: { how: 'dent', J: 6 }, scales: { how: 'dent', J: 10 },
  fabric: { how: 'tear', J: 300 }, cotton: { how: 'tear', J: 300 }, polyester: { how: 'tear', J: 300 }, kevlar: { how: 'tear', J: 3000 }, leather: { how: 'tear', J: 500 },
  paper: { how: 'tear', J: 30 }, pages: { how: 'tear', J: 30 },
  rubber: { how: 'squash', J: Infinity }, foam: { how: 'squash', J: Infinity }, flesh: { how: 'squash', J: Infinity }, feathers: { how: 'squash', J: Infinity },
};
const breakCache = new Map();

/** A material's way of breaking (name | id): { name, how, J } (the J/kg; Infinity: it never breaks to a blow). */
export function breakOf(m) {
  const name = typeof m === 'number' ? MATERIALS[m]?.name : m;
  if (breakCache.has(name)) return breakCache.get(name);
  const def = name && MAT[name] !== undefined ? MATERIALS[MAT[name]] : null;
  const M = mechanics(name ?? 'unknown');
  let B = BREAK[name];
  if (!B) {
    if (M.shape === 'liquid' || def?.fluidity >= 0.95) B = { how: 'none', J: Infinity };
    else if (M.brittle || (def && def.shatterTemp !== Infinity)) B = { how: 'shatter', J: 4 };
    else if (M.shape === 'granular' || def?.granular) B = { how: 'crumble', J: 1 };
    else if (M.shape === 'soft') B = { how: 'squash', J: Infinity };
    else if ((def?.density ?? M.density) > 4000) B = { how: 'dent', J: 4 };
    else if (def?.combustible) B = { how: 'splinter', J: 15 };
    else B = { how: 'burst', J: 20 };
  }
  const out = { name: name ?? 'unknown', ...B };
  breakCache.set(name, out);
  return out;
}

/* ------------------------------------------------------------------ the pair */

/** The ground's kinds (they take a print, they do not break: a foot does not stamp a hole in the island). */
export const GROUND = new Set(['soil', 'grass', 'mud', 'beachSand', 'quarrySand', 'tephra', 'ash', 'whiteSand', 'blackSand', 'desertSand', 'pebbles', 'snow']);
const pairCache = new Map();

/** Two materials (names | ids): { friction, restitution, shareA (of the energy lost, A's: its compliance's share) }. */
export function pairOf(a, b) {
  const na = typeof a === 'number' ? MATERIALS[a]?.name : a, nb = typeof b === 'number' ? MATERIALS[b]?.name : b;
  const k = `${na}|${nb}`;
  let P = pairCache.get(k);
  if (P) return P;
  const s = combine(surfaceOf(na), surfaceOf(nb));
  const cA = 1 / Math.max(1e5, mechanics(na ?? 'unknown').E), cB = 1 / Math.max(1e5, mechanics(nb ?? 'unknown').E);
  P = { friction: s.friction, restitution: s.restitution, shareA: cA / (cA + cB) };
  pairCache.set(k, P);
  return P;
}

/** The thresholds and budgets. */
export const CONTACT = {
  minEnergy: 2, // J: below it, no outcome worth a mark
  marksPerStep: 12, // marks written a simulation step at most (a pile of debris settling)
  chipRatio: 0.25, // of what breaks it: a chip out of stone, brick, concrete (from something as hard)
  crackRatio: 0.3, // of what breaks it: a starred crack in glass, a tile
  dentMin: 0.002, // m: the least dent drawn
  scrapeSlide: 1, // m/s along the face
  bloodJ: 150, // J of a body's blow: a smear of blood where it struck
  scorchC: 300, // °C: a thing this hot scorches what it lies on or hits
  chipMass: 3, // kg: the piece of a fixed thing's face (a wall, the floor) a blow works on
  // a piece striking a voxel of what is built (physics/simPhysics.js fragmentHit; as sim/vessels.js did)
  voxelGlassJ: 5, voxelBrittleJ: 20, voxelCrackJ: 400,
};

function side(X, P, taken, other, Q, ground) {
  const B0 = breakOf(P.name);
  // (a thing may break its own way: a sandbag squashes, it does not tear)
  const B = X.how ? { how: X.how, J: X.J ?? B0.J } : B0;
  const fixed = !Number.isFinite(X.mass);
  // what breaks it: its own mass × its J (÷ fragile), or (fixed) the voxel's work given; else (a fixed face) it is only
  // marked, by the share of a piece of its face's (chipMass) it takes
  const need = fixed ? (X.breakJ ?? (ground ? Infinity : CONTACT.chipMass * B.J)) : Math.max(1e-6, X.mass) * B.J / (X.fragile ?? 1);
  const ratio = Number.isFinite(need) && need > 0 ? taken / need : 0;
  const out = { material: P.name, how: B.how, taken, ratio, breaks: false, pieces: 0, dent: 0, mark: null };
  if (ground) return out;
  if (B.how === 'dent') {
    // bent: its plastic work W = σ·A·d·thin (a sheet bends far before it is crushed)
    // (its `thin` the thing's own: a car door's skin, a drum's wall; a lump of metal 1)
    const thin = X.thin ?? 1;
    const A = Math.max(0.002, X.area ?? 0.01);
    out.dent = Math.min(0.3, taken / (P.strength * A * thin));
    return out;
  }
  if (ratio >= 1 && B.how !== 'squash' && B.how !== 'none' && (!fixed || X.breakJ !== undefined)) {
    out.breaks = true;
    const l = Math.log2(ratio);
    out.pieces = B.how === 'shatter' ? Math.min(40, Math.round(6 + 8 * l)) : B.how === 'burst' ? Math.min(10, Math.round(2 + 2 * l)) : B.how === 'splinter' ? Math.min(10, Math.round(3 + 2 * l)) : B.how === 'crumble' ? Math.min(12, Math.round(3 + 3 * l)) : 1;
  }
  return out;
}

/** The mark the one (X, its side s) takes from the other (Y, its props Q). */
function markOn(X, P, s, Y, Q, o, E, ground, otherBroke) {
  if (s.breaks) return null;
  const size = Math.sqrt(Math.max(0.0004, Y.area ?? X.area ?? 0.01));
  if (ground) return { kind: 'imprint', size, crush: P.name === 'grass' ? 1 : 0 };
  if ((Y.temp ?? 0) >= CONTACT.scorchC) return { kind: 'scorch', size: size * 1.2 };
  if (Q.name === 'flesh' && E >= CONTACT.bloodJ) return { kind: 'blood', size: Math.min(0.6, 0.15 + E / 4000) };
  // (what broke spent the blow on breaking: a pane bursting on the floor does not chip it)
  if (otherBroke) return null;
  if (s.how === 'dent' && s.dent >= CONTACT.dentMin && Q.hardness >= 0.15) return { kind: 'dent', size, depth: s.dent };
  if (s.how === 'shatter' && s.ratio >= CONTACT.crackRatio) return { kind: 'crack', size: size * (0.6 + s.ratio) };
  if ((s.how === 'burst' || s.how === 'crumble') && s.ratio >= CONTACT.chipRatio && Q.hardness >= 0.8 * P.hardness) return { kind: 'chip', size: size * Math.min(1.5, 0.5 + s.ratio) };
  if ((o.slide ?? 0) >= CONTACT.scrapeSlide && Q.hardness >= 0.6 * P.hardness && s.taken > 1 && s.how !== 'squash' && s.how !== 'none') return { kind: 'scrape', size: size * Math.min(3, 1 + (o.slide ?? 0) * 0.2) };
  if (s.how === 'splinter' && s.ratio >= CONTACT.chipRatio && Q.hardness >= 0.5 * P.hardness) return { kind: 'dent', size: size * 0.8, depth: 0.004 };
  return null;
}

/**
 * The outcome of A meeting B (see the file's head). B is the one struck (the ground, a wall, a
 * body); A the one moving into it: the rule is the same both ways, the energy shared by the pair.
 */
export function resolveContact(A, B, o = {}) {
  const PA = mechanics(A.material ?? 'unknown'), PB = mechanics(B.material ?? 'unknown');
  const P = pairOf(PA.name, PB.name);
  const ma = A.mass ?? Infinity, mb = B.mass ?? Infinity;
  const mu = Number.isFinite(ma) && Number.isFinite(mb) ? (ma * mb) / (ma + mb) : Number.isFinite(ma) ? ma : Number.isFinite(mb) ? mb : 1;
  const v = Math.abs(o.speed ?? 0);
  const e = o.restitution ?? P.restitution;
  const energy = o.energy ?? 0.5 * mu * v * v;
  const dissipated = energy * (1 - e * e);
  const gA = !!A.ground || (GROUND.has(PA.name) && !Number.isFinite(ma)), gB = !!B.ground || (GROUND.has(PB.name) && !Number.isFinite(mb));
  // (a sheet gives by bending, far before its material does: its stiffness × thin)
  const shareA = A.thin || B.thin ? 1 / (1 + (PA.E * (A.thin ?? 1)) / (PB.E * (B.thin ?? 1))) : P.shareA;
  const a = side(A, PA, dissipated * shareA, B, PB, gA);
  const b = side(B, PB, dissipated * (1 - shareA), A, PA, gB);
  if (dissipated >= CONTACT.minEnergy) {
    a.mark = markOn(A, PA, a, B, PB, o, energy, gA, b.breaks);
    b.mark = markOn(B, PB, b, A, PA, o, energy, gB, a.breaks);
  }
  // the blow's mean force (Hertz contact time of the pair: audio/physics.js contact, as sim/impact.js has it)
  const tc = o.contactTime ?? hertz(PA.name, PB.name, { mass: mu, speed: Math.max(0.01, v || Math.sqrt((2 * energy) / mu)), radius: Math.sqrt(Math.max(1e-4, A.area ?? B.area ?? 0.01)) / 2 }).tc;
  const impulse = mu * (1 + e) * (v || Math.sqrt((2 * energy) / mu));
  return { e, friction: P.friction, energy, dissipated, impulse, force: impulse / Math.max(1e-4, tc), contactTime: tc, mu, a, b };
}

/** A piece (a fragment, a lump of debris) striking a voxel of what is built with E J: { outcome, crack }. */
export function voxelBlow(M, E, anchored = false) {
  if (anchored || !M) return { outcome: null, crack: 0 };
  if (M.shatterTemp !== Infinity && E > CONTACT.voxelGlassJ) return { outcome: 'shatter', crack: 1 };
  if ((M.brittle || M.wetFail !== Infinity) && E > CONTACT.voxelBrittleJ) return { outcome: 'crack', crack: E / CONTACT.voxelCrackJ };
  return { outcome: null, crack: 0 };
}

/* ------------------------------------------------------------------ the marks into the world */

const TONE = {
  dent: [0.18, 0.18, 0.19], scrape: [0.72, 0.7, 0.66], chip: [0.68, 0.66, 0.62],
};

/** Of the world's ground at p (x, z): a print pressed by force F (N) over a patch of radius r (m). → m deep, or 0. */
export function markGround(w, p, r, F, crush = 0) {
  if (!w?.mat) return 0;
  const g = groundTop(w, p[0], p[2], p[1] + 0.5);
  if (!g || Math.abs(g.y - p[1]) > 0.6) return 0;
  const S = surfaceAt(w, g, p[0], p[2]);
  if (S.snow || S.ice || !MARK_GROUND[S.kind]) return 0;
  const R = Math.max(0.04, r);
  const d = soleSink(S, F / (Math.PI * R * R) / 1000, 2 * R);
  if (!(d > 0.002) && !crush) return 0;
  stampMark(w, { kind: 'scuff', by: 'contact', surface: S, ax: p[0], az: p[2], r: R, y0: S.y, press: d, crush: crush || (MARK_GROUND[S.kind]?.crush ? 1 : 0), bermW: Math.max(0.05, R * 0.4) });
  return d;
}

/**
 * The marks of an outcome into the world: at.point, at.normal (out of B, at A), at.marksA (also
 * draw A's mark where it is: a fixed A only), the ground's print by the blow's force. → how many.
 * Budgeted (CONTACT.marksPerStep a step: w.contactMarks counts them, reset when the time moves).
 */
export function applyMarks(sim, r, at) {
  const w = sim?.world ?? sim;
  if (!w || !at?.point) return 0;
  const t = w.time ?? 0;
  if (w.contactMarksT !== t) (w.contactMarksT = t), (w.contactMarks = 0);
  let n = 0;
  const n0 = at.normal ?? [0, 1, 0];
  for (const [s, nrm, fixed] of [[r.b, n0, true], [r.a, n0.map((c) => -c), !!at.marksA]]) {
    const m = s.mark;
    if (!m || !fixed || w.contactMarks >= CONTACT.marksPerStep) continue;
    if (m.kind === 'imprint') {
      if (markGround(w, at.point, m.size / 2, r.force, m.crush) > 0 || m.crush) (n++, w.contactMarks++);
      continue;
    }
    if (!w.decals) continue;
    const p = [at.point[0] + nrm[0] * 0.002, at.point[1] + nrm[1] * 0.002, at.point[2] + nrm[2] * 0.002];
    const rad = Math.max(0.03, Math.min(0.6, m.size / 2));
    // (its turn from where it is, not the shared random stream: a mark does not shift what else happens)
    const seed = (Math.abs(Math.sin(p[0] * 12.9898 + p[1] * 78.233 + p[2] * 37.719) * 43758.5453) % 1);
    w.decals.push({ p, n: nrm.slice(), r: rad, kind: m.kind, t, seed, ...(TONE[m.kind] ? { tone: TONE[m.kind] } : {}), ...(m.depth ? { depth: m.depth } : {}) });
    if (w.decals.length > 900) w.decals.splice(0, w.decals.length - 900);
    w.decalVersion = (w.decalVersion ?? 0) + 1;
    n++;
    w.contactMarks++;
  }
  return n;
}
