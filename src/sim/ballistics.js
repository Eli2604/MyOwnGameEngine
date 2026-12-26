import { MATERIALS } from './materials.js';
import { simRandom } from './rng.js';

/**
 * What a bullet does to what it strikes (PLAN3 phase BN): it glances off (a ricochet), goes
 * through (penetration, with what it has left) or stops in it (embedded), by the stuff, the
 * angle it meets it at and how fast it goes. A simple physical model, not a dice roll:
 *
 *  - Ricochet. Each stuff has a critical grazing angle θc (degrees off the surface, at the
 *    reference speed of a rifle round, 900 m/s): below it the round glances off, above it it
 *    bites in. A slower round ricochets at steeper angles (θc · (900/v)^0.3: a pistol round off a
 *    steel plate at 30°), a harder stuff at steeper angles than a soft one (steel ~22°, concrete
 *    ~12°, brick ~9°, earth ~6°, water ~7°, wood ~3°: wood takes the round). The edge is not a
 *    cliff: within ~10% of θc the chance falls off smoothly (a logistic), so a round well under
 *    θc always glances and one well over never does. What it keeps of its speed: `keep` of the
 *    stuff, less the steeper it came in (keep · (1 − 0.4 θ/θc)); it leaves at `out` times its
 *    angle in (off steel flatter, off earth steeper: it digs and is thrown up), in a random cone
 *    of `cone` degrees round that (the deformed round's yaw), and tumbling (it whines, it tears
 *    more where it hits next, it goes less far).
 *  - Penetration. The round spends its energy on the stuff along its way: R J per metre for a
 *    rifle-calibre round (mild steel 2.4·10⁵: ~7 mm of plate stop a 5.56 mm round; concrete
 *    3.5·10⁴: ~5 cm; brick 2.2·10⁴; wood 5·10³: ~35 cm of pine; earth 3.5·10³; sand 7·10³: a
 *    sandbag's 30 cm stop it; water 3.5·10³: ~0.5 m; flesh 5·10³). The way is longer the flatter
 *    it comes in (thickness / cos i). Enough left at the back: through, at v·√(E_out/E); not:
 *    embedded at E/R.
 *  - Glass breaks (the pane goes, as before) and the round goes on through, a little slower.
 *  - What it leaves: the energy it gave up chips the stuff (a voxel's toll, J/m³: concrete
 *    ~2.6·10⁷, ~15 rifle rounds on one 10 cm block; brick fewer, wood more; steel dents, never
 *    breaks to a rifle); what is thrown out of it (impactFx): sparks off steel (and a few off the
 *    hard aggregate of concrete and stone), dust and chips off masonry, splinters off wood, a
 *    spurt of dirt off earth and sand, a column of water.
 *
 *   ballisticClass(M)                   steel | metal | concrete | stone | brick | wood | glass | earth | sand | water | flesh | soft (hide: a shield's face, never a voxel's)
 *   critAngle(cls, v)                   θc (rad) at speed v
 *   ricochetChance(cls, graze, v)       0..1 (graze: rad off the surface)
 *   resolveImpact({ cls, d, n, v, E, layer, rand })   the outcome
 *   impactFx(cls, outcome, E, graze)    what is thrown out ({ sparks, dust, chips, splinters, dirt, splash, shards, flash })
 */

/** Per stuff: crit (°), keep (speed share), out (angle out / angle in), cone (°), R (J/m), toll (J/m³; 0 never breaks), the fx factors. */
export const BALLISTIC = {
  steel: { crit: 22, keep: 0.8, out: 0.5, cone: 3, R: 2.4e5, toll: 0, sparks: 1, flash: 1 },
  metal: { crit: 14, keep: 0.7, out: 0.6, cone: 5, R: 8e4, toll: 0, sparks: 0.6, flash: 0.6 },
  concrete: { crit: 12, keep: 0.6, out: 0.7, cone: 9, R: 3.5e4, toll: 2.6e7, sparks: 0.3, dust: 1, chips: 1 },
  stone: { crit: 14, keep: 0.65, out: 0.65, cone: 8, R: 5e4, toll: 4e7, sparks: 0.45, dust: 0.8, chips: 1 },
  brick: { crit: 9, keep: 0.5, out: 0.8, cone: 11, R: 2.2e4, toll: 1.4e7, dust: 1.3, chips: 0.9 },
  wood: { crit: 3, keep: 0.45, out: 0.9, cone: 12, R: 5e3, toll: 1.8e7, splinters: 1, dust: 0.3 },
  glass: { crit: 0, keep: 0.9, out: 1, cone: 2, R: 600, toll: 0, shards: 1 },
  earth: { crit: 6, keep: 0.45, out: 1.4, cone: 12, R: 3.5e3, toll: 0, dirt: 1, dust: 0.6 },
  sand: { crit: 5, keep: 0.4, out: 1.5, cone: 14, R: 7e3, toll: 0, dirt: 1, dust: 0.8 },
  water: { crit: 7, keep: 0.55, out: 1.2, cone: 6, R: 3.5e3, toll: 0, splash: 1 },
  // (a heavy ball on the sea, round shot: a sphere far denser than the water skips under a critical
  // angle of its own, ~18°/√(ρ_ball/ρ_water) (Johnson's rule: ~6.5° for iron; 7° here, sharp), whatever its speed; it
  // keeps more of it than a bullet, and leaves flatter)
  waterShot: { crit: 7, fixed: true, edge: 0.05, keep: 0.85, out: 0.75, cone: 2, R: 3.5e3, toll: 0, splash: 1 },
  flesh: { crit: 0, keep: 0.5, out: 1, cone: 10, R: 5e3, toll: 0 },
  soft: { crit: 0, keep: 0.5, out: 1, cone: 10, R: 1.5e3, toll: 0, dust: 0.3 },
  // (rawhide over wood: a shield's face, PLAN3 EM ai/formations.js; an arrow skids off it below ~27°)
  hide: { crit: 15, keep: 0.55, out: 0.8, cone: 10, R: 8e3, toll: 0, dust: 0.2 },
  // (polycarbonate: a riot shield's, PLAN3 EV ai/agentKit.js; tough, it dents and holds a stone, a bottle, a baton, not a bullet)
  polymer: { crit: 10, keep: 0.5, out: 0.8, cone: 8, R: 2.5e4, toll: 0 },
};
export const V_REF = 900; // m/s: the speed the critical angles are given at
export const E_REF = 1750; // J: a 5.56 mm rifle round's (the fx scale with √(E/E_REF))
const DEG = Math.PI / 180;

const BY_NAME = {
  steel: 'steel', deckSteel: 'steel', steelProfile: 'steel', cable: 'steel',
  aluminium: 'metal', copper: 'metal', brass: 'metal', liion: 'metal',
  concrete: 'concrete', ceramic: 'concrete', tiles: 'concrete',
  stone: 'stone', basalt: 'stone', bedrock: 'stone', hillRock: 'stone', ashlar: 'stone', sandstone: 'stone', bone: 'stone', ossuary: 'stone',
  brick: 'brick', plaster: 'brick', ceilingTile: 'soft',
  glass: 'glass',
  soil: 'earth', grass: 'earth', mud: 'earth', tephra: 'earth', ash: 'earth',
  quarrySand: 'sand', beachSand: 'sand',
  water: 'water',
};

/** The class of a material (a MATERIALS entry, or its id). */
export function ballisticClass(M) {
  if (typeof M === 'number') M = MATERIALS[M];
  if (!M) return 'soft';
  const c = BY_NAME[M.name];
  if (c) return c;
  if (M.shatterTemp !== undefined && M.shatterTemp !== Infinity) return 'glass';
  if (M.fluidity >= 0.95) return 'water';
  if (M.density > 6500) return 'steel';
  if (M.density > 2600 && !M.combustible) return 'metal';
  if (M.brittle || (M.density > 1600 && !M.combustible)) return 'concrete';
  if (M.combustible && M.density > 300) return 'wood';
  return 'soft';
}

/** The critical grazing angle (rad) of a stuff for a round at v m/s. */
export function critAngle(cls, v = V_REF) {
  const B = BALLISTIC[cls] ?? BALLISTIC.soft;
  if (!B.crit) return 0;
  if (B.fixed) return B.crit * DEG;
  return Math.min(45, B.crit * Math.min(2, (V_REF / Math.max(120, v)) ** 0.3)) * DEG;
}

/** The chance a round at v glances off a stuff it meets `graze` rad off its surface. */
export function ricochetChance(cls, graze, v = V_REF) {
  const c = critAngle(cls, v);
  if (c <= 0) return 0;
  // (how soft the edge between glancing off and going in: by the critical angle, or the stuff's own, `edge`°)
  const edge = (BALLISTIC[cls] ?? BALLISTIC.soft).edge;
  const width = edge != null ? edge * DEG : 0.08 * c + 0.2 * DEG;
  const x = (graze - c) / width;
  return x > 12 ? 0 : 1 / (1 + Math.exp(x));
}

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (a) => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

/** `d` turned by a random angle of up to `half` rad round itself (uniform over the cone's disc). */
export function cone(d, half, rand = simRandom) {
  if (half <= 0) return d.slice();
  const a = Math.abs(d[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
  const u = unit([d[1] * a[2] - d[2] * a[1], d[2] * a[0] - d[0] * a[2], d[0] * a[1] - d[1] * a[0]]);
  const w = [d[1] * u[2] - d[2] * u[1], d[2] * u[0] - d[0] * u[2], d[0] * u[1] - d[1] * u[0]];
  const r = half * Math.sqrt(rand());
  const th = rand() * Math.PI * 2;
  const s = Math.tan(r);
  return unit([d[0] + (u[0] * Math.cos(th) + w[0] * Math.sin(th)) * s, d[1] + (u[1] * Math.cos(th) + w[1] * Math.sin(th)) * s, d[2] + (u[2] * Math.cos(th) + w[2] * Math.sin(th)) * s]);
}

/**
 * A round meets a surface. cls: the stuff struck; d: its direction (unit); n: the face's normal
 * (unit, out of the stuff); v (m/s), E (J); layer: what lies along its way in from the surface
 * ([[cls, length m, R (J/m, optional: the material's own, sim/failure.js failureOf R)], ...]) and whether it comes out the back (layer.open: true; else the solid
 * goes on further than it could ever go); rand: the simulation's.
 *
 * Returns { outcome: 'ricochet' | 'penetrate' | 'shatter' | 'embed', graze (rad off the surface),
 * dir (where it goes on, unit; null embedded), v, E (what it goes on with), absorbed (J given to
 * the stuff), depth (m in, embedded), tumble, fx }.
 */
export function resolveImpact({ cls, d, n, v = V_REF, E = E_REF, layer = null, rand = simRandom, tumble = false }) {
  const B = BALLISTIC[cls] ?? BALLISTIC.soft;
  const cosI = Math.max(0, Math.min(1, -dot(d, n)));
  const graze = Math.asin(cosI); // the angle off the surface (90° square on)
  const base = { cls, graze, tumble };
  // (a tumbling round bites in more readily: its side meets the surface)
  const pR = ricochetChance(cls, graze * (tumble ? 1.3 : 1), v);
  if (pR > 0 && (pR >= 1 - 1e-9 || rand() < pR)) {
    const c = critAngle(cls, v) || 1;
    const keep = Math.max(0.1, B.keep * (1 - 0.4 * Math.min(1, graze / c)));
    const gOut = Math.min(40 * DEG, Math.max(0.5 * DEG, graze * B.out));
    // the way along the surface, lifted off it at gOut, then the deformed round's scatter
    const tan = unit([d[0] + cosI * n[0], d[1] + cosI * n[1], d[2] + cosI * n[2]]);
    let dir = unit([tan[0] * Math.cos(gOut) + n[0] * Math.sin(gOut), tan[1] * Math.cos(gOut) + n[1] * Math.sin(gOut), tan[2] * Math.cos(gOut) + n[2] * Math.sin(gOut)]);
    dir = cone(dir, B.cone * DEG, rand);
    // (never back into the face it glanced off)
    const dn = dot(dir, n);
    if (dn < 0.02) dir = unit([dir[0] + n[0] * (0.02 - dn), dir[1] + n[1] * (0.02 - dn), dir[2] + n[2] * (0.02 - dn)]);
    const vOut = v * keep;
    const Eout = E * keep * keep;
    return { ...base, outcome: 'ricochet', dir, v: vOut, E: Eout, absorbed: E - Eout, depth: 0, tumble: true, fx: impactFx(cls, 'ricochet', E, graze) };
  }
  // in: its energy spent along the way (each stuff's R; a tumbling round broadside spends more)
  const segs = layer ?? [[cls, Infinity]];
  const open = !!layer?.open;
  const tumbleK = tumble ? 1.6 : 1;
  let left = E;
  let depth = 0;
  let through = open;
  for (const [c, len, own] of segs) {
    // (a material's own resistance where the layer has it: sim/failure.js failureOf R, FEAT-363; else its class's)
    const R = (own ?? (BALLISTIC[c] ?? BALLISTIC.soft).R) * tumbleK;
    const need = R * len;
    if (need >= left) {
      depth += left / R;
      left = 0;
      through = false;
      break;
    }
    left -= need;
    depth += len;
  }
  if (cls === 'glass' && left > 0) {
    // the pane breaks; the round goes on (slowed by what else was behind it, if anything)
    const dir = cone(d, B.cone * DEG, rand);
    return { ...base, outcome: 'shatter', dir, v: v * Math.sqrt(left / E), E: left, absorbed: E - left, depth, fx: impactFx(cls, 'shatter', E, graze) };
  }
  if (through && left > 1) {
    // out the back, a little off its line (more the slower it comes out)
    const keepV = Math.sqrt(left / E);
    const dir = cone(d, (2 + 6 * (1 - keepV)) * DEG, rand);
    return { ...base, outcome: 'penetrate', dir, v: v * keepV, E: left, absorbed: E - left, depth, tumble: tumble || keepV < 0.6, fx: impactFx(cls, 'penetrate', E, graze) };
  }
  return { ...base, outcome: 'embed', dir: null, v: 0, E: 0, absorbed: E, depth, fx: impactFx(cls, 'embed', E, graze) };
}

/**
 * What a strike throws out of what it strikes (counts, for the renderer: render/impactFx.js),
 * scaled with √(E/E_REF). Sparks: steel (most), soft metals, a few off concrete's and stone's
 * hard aggregate; none off wood, earth, glass or water.
 */
export function impactFx(cls, outcome, E = E_REF, graze = Math.PI / 2) {
  const B = BALLISTIC[cls] ?? BALLISTIC.soft;
  const k = Math.sqrt(Math.max(0, E) / E_REF);
  const rc = outcome === 'ricochet';
  // (a glancing strike throws less of the face out, more along the way it goes)
  const face = rc ? 0.5 : 1;
  const r = (x) => Math.max(0, Math.round(x));
  const fx = {
    sparks: r((B.sparks ?? 0) * (rc ? 16 : 24) * k * (cls === 'steel' || cls === 'metal' ? 1 : 0.35)),
    flash: B.flash ? Math.min(1.5, B.flash * k) : 0,
    dust: r((B.dust ?? 0) * 5 * k * face),
    chips: r((B.chips ?? 0) * 9 * k * face),
    splinters: r((B.splinters ?? 0) * 11 * k * (outcome === 'penetrate' ? 1.4 : 1)),
    dirt: r((B.dirt ?? 0) * 16 * k * (rc ? 0.6 : 1)),
    splash: r((B.splash ?? 0) * 26 * k * (rc ? 0.6 : 1)),
    shards: r((B.shards ?? 0) * 16),
  };
  // (a concrete or stone face struck square on does not always strike a spark: only off its aggregate)
  if ((cls === 'concrete' || cls === 'stone') && graze > 1.2 && E < 2500) fx.sparks = Math.min(fx.sparks, 2);
  return fx;
}

/* ───────────────────────── hail: ice as the projectile (PLAN3 phase BQ) ───────────────────────── */

/** Ice and air: the hailstone's density, the air's, its drag coefficient (a rough sphere). */
export const ICE = { rho: 900, rhoAir: 1.2, cd: 0.6 };

/**
 * A hailstone of diameter D (m): its mass (kg), its terminal velocity (m/s: v = √(4 g D ρ_ice /
 * (3 C_d ρ_air)): 9 m/s for a 5 mm pellet, 29 for a 45 mm golf ball, 40 for a 10 cm one) and the
 * energy it strikes with (J: 0.003 J, 16 J, 385 J).
 */
export function hailstone(D) {
  const d = Math.max(0.001, D);
  const m = (ICE.rho * Math.PI * d * d * d) / 6;
  const v = Math.sqrt((4 * 9.81 * d * ICE.rho) / (3 * ICE.cd * ICE.rhoAir));
  return { D: d, m, v, E: 0.5 * m * v * v };
}

/**
 * What a hailstone of energy E does to what it strikes. A blunt projectile: below a stuff's
 * threshold it only bounces (its share of speed back: the ballistic class's `keep`, less for
 * soft stuff), above it it does what the stuff suffers (J; the energy per strike that does it):
 *  - glass breaks (4 mm float glass ~5 J: a golf ball breaks a window, a grape-sized stone does not);
 *  - roof tiles and slates crack (~10 J), plaster and ceiling board (~6 J);
 *  - steel and metal dent (~8 J: a car's skin; never broken through);
 *  - thin wood is split by what is over ~12 J (its voxel's crack builds up: a plank's toll ~600 J);
 *  - leaves, needles, twigs and the blades of grass and crops are shredded (~0.3 J: even a pellet
 *    strips leaves, the chance growing with E);
 *  - brick, concrete and stone are not hurt by any hail (it bursts on them, a scuff at most);
 *  - earth and sand: it thuds in (no bounce to speak of).
 * Returns { outcome: 'bounce' | 'break' | 'crack' | 'dent' | 'shred' | 'thud', p (chance this
 * strike does it), crack (crack added to the voxel when 'crack'), keep (speed share it bounces
 * with), burst (the stone bursts into ice), fx (what flies: impactFx counts) }.
 */
export const HAIL_HURT = {
  glass: { E: 5, does: 'break' },
  tiles: { E: 10, does: 'break' },
  shingles: { E: 14, does: 'crack', toll: 200 },
  ceramic: { E: 10, does: 'break' },
  plaster: { E: 6, does: 'crack', toll: 60 },
  ceilingTile: { E: 3, does: 'break' },
  leaves: { E: 0.3, does: 'shred' },
  needles: { E: 0.5, does: 'shred' },
  twigs: { E: 3, does: 'shred' },
  grass: { E: 0.4, does: 'shred' },
  steel: { E: 8, does: 'dent' },
  metal: { E: 6, does: 'dent' },
  wood: { E: 12, does: 'crack', toll: 600 },
  plastic: { E: 10, does: 'crack', toll: 120 },
  fabric: { E: 30, does: 'crack', toll: 400 },
};

export function hailStrike(cls, name, E, rand = simRandom) {
  const H = HAIL_HURT[name] ?? HAIL_HURT[cls] ?? null;
  const B = BALLISTIC[cls] ?? BALLISTIC.soft;
  const soft = cls === 'earth' || cls === 'sand' || cls === 'soft' || cls === 'water';
  const keep = soft ? 0.08 : Math.min(0.6, B.keep * 0.6);
  // (a big stone bursts on a hard face: ice flying)
  const burst = !soft && E > 4;
  const k = Math.sqrt(Math.max(0, E) / 16);
  const fx = { sparks: 0, flash: 0, dust: 0, chips: 0, splinters: 0, dirt: 0, splash: 0, shards: burst ? Math.min(14, Math.round(4 + 6 * k)) : 0 };
  if (cls === 'water') fx.splash = Math.min(20, Math.round(6 * k + 2));
  if (soft && cls !== 'water') fx.dirt = Math.min(10, Math.round(3 * k));
  const base = { keep, burst, fx, crack: 0 };
  if (!H || E < H.E) return { ...base, outcome: soft ? 'thud' : 'bounce', p: 1 };
  // above the threshold: likelier the further over (a stone at 1.5× it breaks a pane most times)
  const over = E / H.E;
  const p = H.does === 'shred' ? Math.min(1, 0.35 * over) : Math.min(1, 1 - Math.exp(-1.6 * (over - 1)) + 0.15);
  if (H.does === 'crack') return { ...base, outcome: 'crack', p: 1, crack: (E - H.E) / H.toll, fx: { ...fx, splinters: cls === 'wood' ? Math.round(3 + 3 * k) : 0, dust: cls !== 'wood' ? Math.round(2 + 2 * k) : 0 } };
  if (H.does === 'break') return { ...base, outcome: rand() < p ? 'break' : 'bounce', p, fx: { ...fx, shards: fx.shards + (name === 'glass' ? 14 : 0), chips: name !== 'glass' ? Math.round(5 + 4 * k) : 0, dust: name !== 'glass' ? 3 : 0 } };
  if (H.does === 'dent') return { ...base, outcome: 'dent', p: 1 };
  return { ...base, outcome: rand() < p ? 'shred' : 'bounce', p, burst: false, fx: { ...fx, shards: 0, splinters: Math.round(2 + 2 * k) } };
}
