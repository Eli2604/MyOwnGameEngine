import { groundY, THROUGH } from './ground.js';
import { airAt } from './airAt.js';
import { followPins } from './pinFollow.js';
import { tiersOf } from '../render/quality.js';

/**
 * One line simulation (PLAN3 EG; engine audit §14): every rope, cable, chain and cord, and the
 * hanging cloth, is a net of points held by distance constraints, stepped by the one solver here
 * (XPBD in small steps: each step split into `sub` substeps of one pass each, Macklin 2019).
 * Pure logic, no three.js: render/lines.js draws them (a tube with its lay, a chain's links, the
 * cloth's sheet), the tests run them on plain objects.
 *
 * A LINE (makeLine): a chain of points `seg` m apart along its length, each segment a
 * tension-only constraint (a rope does not push) of the kind's axial stiffness EA, and a bending
 * constraint over every two segments (a steel cable's stiffness, a chain's links that bend only so
 * far at their joints, almost none for a fibre rope). Per-kind parameters (LINE_KINDS): diameter,
 * mass a metre, breaking load, EA, bending, drag, what cuts it (CUTS by family: fibre, wire,
 * chain) and how heat takes it (a fibre rope burns or melts through, steel loses strength past
 * 300 °C, a chain's links glow).
 *  - pins (anchors to the world): a point that holds a particle where it is told (a fixed point, a
 *    voxel that must stay solid, a function: a rigid body, a vehicle, a person's hand or harness,
 *    a particle of another net): setPin / unpin; a `strength` (N) past which it lets go (a peg, a
 *    curtain ring, a bolt pulled out).
 *  - loads: extra mass on a point (a hook's load, the wash pegged on a line).
 *  - its tension (N) on every segment from the constraint's multiplier (T = −λ/h²): tensionAt,
 *    maxTension; past the segment's strength (breaking load × its damage left × its heat) it parts
 *    there: both ends recoil with the stored energy (a whip: v = T/√(EA·μ)); a wire rope frays.
 *  - cut (cutLine, cutNear, cutAlong): a tool's bite on the segment it meets (CUTS: a blade parts a
 *    fibre rope at once, does nothing to a chain, nicks a wire rope; bolt cutters, a cable cutter,
 *    a grinder, a torch take them all; a round is a share of the strands or a link).
 *  - collisions: the ground under each point (groundAt), voxels (a wall, a roof's edge: a point
 *    pushed back to where it was), the bodies' capsules (sim/bodies.js discs as upright capsules)
 *    for nets that touch (cloth; a chain on the ground).
 *  - wind: the air at the point (sim/airAt.js where the world has its air grid, else the weather's
 *    wind by height), a drag across the line.
 *
 * A CLOTH (makeCloth): a grid of points (the same solver): structural, shear and bending
 * constraints from the material (CLOTHS: areal mass, strength a metre of width, stiffness, how
 * wetness changes them). Bodies walking through push it aside (two-way: the reaction on them in
 * net.push), a blade cuts it along its stroke (cutAlong), a round holes it, a blast shreds it, a
 * strong pull or a snag tears it (a constraint past its strength breaks; the ones next to a break
 * weakened: a nick runs into a rip), a pin past its strength lets go (the curtain off its rail).
 * Its fire is the voxels' (sim/cloth.js): net.burnt(p) says where its cloth has burnt away.
 * (PLAN3 EX) Limbs and hands as capsules (env.capsules: a segment and a radius: a hand drawing a
 * curtain aside, a man's own limbs under his clothes), vehicles as upright boxes (env.boxes: a car
 * driving through a curtain or the wash), snags (env.snags: a nail, a branch, a vehicle's mirror:
 * a cloth point brushing past one is caught on it, nicked there, and rips when it is pulled on),
 * a blade's stroke as the surface its edge sweeps (sweepCut, strokeThroughLines: only what it
 * passes through is cut: a slit, not a swath), a round's hole kept where it went through
 * (net.holes, in the cloth's own grid), why each constraint went (net.why: cut, torn, burnt: the
 * drawn edge clean or frayed). A cloth of any mesh (makeMeshCloth: the clothes on the people,
 * sim/clothDrape.js LiveCloth): edges and bends given, its fixed points where the skin carries
 * them, each free point tethered to its place there.
 *
 * World: world.lines (every net: ropes, cables, chains, cords, cloth), stepped by stepLines(sim,
 * dt) after the men on the ropes (ai/rope.js keeps each world.ropes entry's line, rope.line, in
 * it). Cost: near the camera (world.eye) every net steps fully; past LINE_TIERS[tier].near they
 * step at a lower rate, past .far they freeze (unless something holds them: a rider, a moving
 * pin); a net that has come to rest sleeps until its pins move, a body comes near, it is cut or a
 * blast reaches it. Hanging cloth by its own distances and budget (CLOTH_TIERS: render/quality.js
 * hangCloth): simulated within `sim` m while the tier's `points` last (the nearest first), past
 * that it only sways (net.lod 'sway': not stepped, render/ropes.js moves it a little in the wind),
 * past `sway` m it is still ('still'); taut cloth (net.calm: a tent's wall, a tarpaulin) is only
 * simulated while something stirs it (a body, a cut, a round, a blast, a snag: net.stir).
 * A step has the tier's `ms`: past it the nets farther than 8 m wait (their time kept: they step
 * the longer for it), each coming forward by its wait so that none starves.
 * w.lineStats: { nets, awake, points, ms, cloths, clothSim, clothSway, clothStill, clothLate, clothPoints }.
 *
 * The static shapes (no simulation: long still lines, drawings): catenaryPoints (a hanging
 * line's exact catenary between two points for its length), sagPoints (the parabola of a line's
 * sag), sagOfTension (w·l²/8T), sagOfSlack (√(3·l·slack/8)), catenaryParam, elasticCatenary (a
 * cable on the bottom: vehicles/ship/anchors.js).
 */

const G = 9.81;
const GROUND_EVERY = 8;
const RHO_AIR = 1.2;

/** What cuts each family of line, and how much of the segment it takes at a bite (≥ 1: parted). */
export const CUTS = {
  fibre: { blade: 1, round: 0.55, shard: 0.6, cutter: 1, boltCutter: 1, grinder: 1, torch: 1, fire: 1, blow: 0.05 },
  wire: { blade: 0.04, round: 0.3, shard: 0, cutter: 1, boltCutter: 1, grinder: 1, torch: 1, fire: 0, blow: 0.08 },
  chain: { blade: 0, round: 0.5, shard: 0, cutter: 0.15, boltCutter: 1, grinder: 1, torch: 1, fire: 0, blow: 0.2 },
};

/**
 * The kinds of line (SI: d m, kgm kg/m, breakN N, EA N (axial stiffness: the stretch at load T is
 * T/EA), EI N·m² (bending), minR m (the least radius it bends round without harm: a sheave), seg m
 * (the simulation's segment), drag (its Cd across), family (CUTS), heat: { burn °C (a fibre burns
 * or melts through), weak °C (steel: from here it loses strength), glow }, look (render/lines.js:
 * 'laid' three strands, 'braid', 'kernmantle', 'wire' strands round a core, 'chain' links, 'cord'),
 * color.
 */
export const LINE_KINDS = {
  manila: { label: 'Manila rope (natural fibre, laid)', family: 'fibre', d: 0.024, kgm: 0.42, breakN: 48e3, EA: 1.2e5, EI: 0.004, seg: 0.25, drag: 1.2, heat: { burn: 260 }, look: 'laid', color: '#b49a6a' },
  hemp: { label: 'Hemp rope (natural fibre, laid)', family: 'fibre', d: 0.024, kgm: 0.45, breakN: 40e3, EA: 1.3e5, EI: 0.004, seg: 0.25, drag: 1.2, heat: { burn: 250 }, look: 'laid', color: '#9c8656' },
  nylon: { label: 'Nylon rope (stretches, stores energy)', family: 'fibre', d: 0.012, kgm: 0.09, breakN: 25e3, EA: 4.2e4, EI: 0.0008, seg: 0.25, drag: 1.2, heat: { burn: 220 }, look: 'braid', color: '#e6e2d6' },
  static: { label: 'Static climbing rope (low stretch, kernmantle)', family: 'fibre', d: 0.0105, kgm: 0.07, breakN: 30e3, EA: 4e4, EI: 0.0006, seg: 0.25, drag: 1.2, heat: { burn: 220 }, look: 'kernmantle', color: '#e8dcb8' },
  dynamic: { label: 'Dynamic climbing rope (stretches to catch a fall)', family: 'fibre', d: 0.0098, kgm: 0.062, breakN: 22e3, EA: 9.8e3, EI: 0.0005, seg: 0.25, drag: 1.2, heat: { burn: 220 }, look: 'kernmantle', color: '#d8462a' },
  dyneema: { label: 'Dyneema rope (very strong, little stretch)', family: 'fibre', d: 0.012, kgm: 0.09, breakN: 1.1e5, EA: 3.1e6, EI: 0.0008, seg: 0.25, drag: 1.1, heat: { burn: 150 }, look: 'braid', color: '#d8d8d0' },
  wire: { label: 'Steel wire rope (6×19 on a steel core)', family: 'wire', d: 0.01, kgm: 0.4, breakN: 6.5e4, EA: 3.9e6, EI: 6, minR: 0.2, kinkR: 0.03, seg: 0.3, drag: 1.1, heat: { weak: 300, glow: 550 }, look: 'wire', color: '#8a8f94', metal: true },
  cable: { label: 'Steel cable (12 mm: a zipline, a crane, a hoist)', family: 'wire', d: 0.012, kgm: 0.58, breakN: 9.3e4, EA: 5.6e6, EI: 12, minR: 0.24, kinkR: 0.036, seg: 0.4, drag: 1.1, heat: { weak: 300, glow: 550 }, look: 'wire', color: '#868b90', metal: true },
  chain: { label: 'Steel chain (10 mm links)', family: 'chain', d: 0.01, kgm: 2.2, breakN: 6.3e4, EA: 2e7, EI: 0, maxBend: 1.2, link: 0.03, seg: 0.12, drag: 0.6, heat: { weak: 400, glow: 550 }, look: 'chain', color: '#6d6f71', metal: true },
  ironChain: { label: 'Iron chain (rusted, 16 mm: an anchor cable)', family: 'chain', d: 0.016, kgm: 5.6, breakN: 1.2e5, EA: 4e7, EI: 0, maxBend: 1.2, link: 0.048, seg: 0.16, drag: 0.6, heat: { weak: 400, glow: 550 }, look: 'chain', color: '#6b4a34', metal: true },
  fastrope: { label: 'Fast rope (40 mm braided)', family: 'fibre', d: 0.04, kgm: 0.95, breakN: 1.2e5, EA: 6e5, EI: 0.02, seg: 0.35, drag: 1.2, heat: { burn: 220 }, look: 'braid', color: '#2b2a24' },
  cord: { label: 'Cord (paracord, 4 mm)', family: 'fibre', d: 0.004, kgm: 0.008, breakN: 2.5e3, EA: 8e3, EI: 0.00002, seg: 0.2, drag: 1.2, heat: { burn: 220 }, look: 'cord', color: '#4a5240' },
  clothesline: { label: 'Washing line (plastic-coated cord)', family: 'fibre', d: 0.004, kgm: 0.012, breakN: 1.5e3, EA: 1.5e4, EI: 0.00003, seg: 0.2, drag: 1.2, heat: { burn: 200 }, look: 'cord', color: '#d8d4c8' },
  wireThin: { label: 'Steel wire (2 mm, single)', family: 'wire', d: 0.002, kgm: 0.025, breakN: 1.2e3, EA: 6.3e5, EI: 0.157, minR: 0.02, kinkR: 0.004, seg: 0.2, drag: 1.1, heat: { weak: 300, glow: 550 }, look: 'cord', color: '#9aa0a6', metal: true },
};

/**
 * A sailing ship's rig in hemp (ENG-132): each line of it by its breaking load (N), laid up as thick
 * as that takes of the hemp above (its strength, weight, stretch and bending by its cross-section):
 * the standing rigging (shrouds ~6 cm across, stays), the running (halyards, sheets, braces, down to
 * the clewlines' and buntlines' small stuff). LINE_KINDS.hemp_<role> (hemp_shroud, hemp_sheet, …).
 */
export const RIG_HEMP = { shroud: 2.5e5, backstay: 2.2e5, stay: 3.0e5, futtock: 1.5e5, bobstay: 3e5, bowspritShroud: 1.5e5, jeers: 1.6e5, halyard: 9e4, sheet: 7e4, tack: 7e4, brace: 5e4, lift: 5e4, outhaul: 4e4, vang: 4e4, downhaul: 2e4, clewline: 2e4, buntline: 2e4, brail: 2e4 };
for (const [role, breakN] of Object.entries(RIG_HEMP)) {
  const H = LINE_KINDS.hemp, s = breakN / H.breakN;
  LINE_KINDS[`hemp_${role}`] = { ...H, label: `Hemp ${role} (${Math.round(H.d * Math.sqrt(s) * 1000)} mm)`, d: H.d * Math.sqrt(s), kgm: H.kgm * s, breakN, EA: H.EA * s, EI: H.EI * s * s, seg: 0.5 };
}

/**
 * Cloth materials: areal mass (kg/m²), strength (N per m of width), stiffness (N per m of width
 * at 100 % strain), tear (the stretch between two holds past which it rips: a hand hauling at it
 * against its rings, a snag: tearBetween), bending (N·m), drag, porous (the share of the wind that goes
 * through its weave: a loose linen lets 40 % by, a tarpaulin none), wetness (water per dry weight takes
 * it up: mass × (1 + wet), strength × (1 + wetStrength·min(1, wet))).
 */
export const CLOTHS = {
  cotton: { gsm: 0.15, strength: 6e3, stretch: 2e4, tear: 0.12, bend: 2e-5, drag: 1.3, porous: 0.35, wetStrength: 0.1, color: '#f2f1ec' },
  linen: { gsm: 0.18, strength: 8e3, stretch: 3e4, tear: 0.1, bend: 4e-5, drag: 1.3, porous: 0.4, wetStrength: 0.15, color: '#e8e2d0' },
  canvas: { gsm: 0.4, strength: 2e4, stretch: 6e4, tear: 0.12, bend: 4e-4, drag: 1.3, porous: 0.15, wetStrength: 0.1, color: '#c8b88a' },
  silk: { gsm: 0.06, strength: 4e3, stretch: 1e4, tear: 0.18, bend: 5e-6, drag: 1.2, porous: 0.2, wetStrength: -0.15, color: '#e8d8e0' },
  wool: { gsm: 0.3, strength: 4e3, stretch: 8e3, tear: 0.25, bend: 1e-4, drag: 1.3, porous: 0.4, wetStrength: -0.2, color: '#8a6a4a' },
  nylon: { gsm: 0.07, strength: 1e4, stretch: 1.5e4, tear: 0.28, bend: 8e-6, drag: 1.2, porous: 0.05, wetStrength: -0.1, color: '#4a6a8a' },
  polyester: { gsm: 0.12, strength: 7e3, stretch: 2e4, tear: 0.2, bend: 2e-5, drag: 1.3, porous: 0.15, wetStrength: 0, color: '#c84a3a' },
  leather: { gsm: 1.2, strength: 1.5e4, stretch: 5e4, tear: 0.18, bend: 3e-3, drag: 1.2, porous: 0, wetStrength: -0.1, color: '#6a4a2a' },
  pvc: { gsm: 0.65, strength: 1.2e4, stretch: 2e4, tear: 0.22, bend: 6e-4, drag: 1.2, porous: 0, wetStrength: 0, color: '#3a5a8a' }, // (a tarpaulin, a strip curtain)
  beads: { gsm: 1.1, strength: 5e3, stretch: 3e4, tear: 0.08, bend: 1e-6, drag: 0.5, porous: 0.6, wetStrength: 0, color: '#b0763a' }, // (strings of beads: a bead curtain's strands)
  sailcloth: { gsm: 0.65, strength: 3e4, stretch: 4e5, tear: 0.08, bend: 2e-3, drag: 1.3, porous: 0.05, wetStrength: 0.1, color: '#e6dcc0' }, // (flax canvas, a ship's sail: vehicles/ship/sails.js)
  denim: { gsm: 0.45, strength: 1.6e4, stretch: 5e4, tear: 0.12, bend: 3e-4, drag: 1.3, porous: 0.15, wetStrength: 0.1, color: '#34495e' },
};
/**
 * (PLAN3 GD) How a tear's tip holds out, by cloth: [tip, wetTip]. tip: the share of a thread's strength the
 * threads at the end of a tear hold out with (taken one at a time there, not the strip together: a woven
 * cloth's tongue tear against its strip strength, ~0.1–0.4); wetTip: how much less wet (its threads swollen
 * tight in the weave cannot bunch at the tip: × (1 + wetTip·wet)). Beads: a strand breaks whole.
 */
const TEAR_TIP = { cotton: [0.15, -0.4], linen: [0.16, -0.3], canvas: [0.2, -0.4], silk: [0.12, -0.3], wool: [0.25, -0.3], nylon: [0.3, -0.2], polyester: [0.26, -0.1], leather: [0.4, -0.3], pvc: [0.3, 0], beads: [1, 0], sailcloth: [0.16, -0.5], denim: [0.2, -0.3] };
for (const [k, [tip, wetTip]] of Object.entries(TEAR_TIP)) Object.assign(CLOTHS[k], { tip, wetTip });
/**
 * A tear that widens (PLAN3 GD; tearFront): speed (m/s the front runs for each unit its tip's load is over
 * what holds it), maxOver (no faster than that many units), seedDmg (a thread weakened this far, a round's
 * hole round it, is where a tear can start: a musket ball's hole in a sail is not, a round shot's is),
 * seedTip (a hole's own concentration of the load), seedLeft (a holed thread's strength counted no lower
 * than that share: its damage is the hole's whole cell, the cloth beside a hole is whole), tipK and
 * tipMax (a slit's: 1 + tipK·√(its threads gone), no more than tipMax: the longer the slit the harder its
 * ends are loaded, Griffith's √a).
 */
export const TEAR = { speed: 1.2, maxOver: 5, seedDmg: 0.3, seedTip: 1.4, seedLeft: 0.5, tipK: 0.5, tipMax: 3 };
/** What a cloth's cut takes per tool (1: through; a blade, a shard, fire: through any cloth; a round weakens the threads round its hole). */
const CLOTH_CUT = { blade: 1, shard: 1, round: 0.55, cutter: 1, boltCutter: 1, grinder: 1, torch: 1, fire: 1, blow: 0 };

/**
 * Budgets per quality tier: near (m: every net within steps fully), far (m: past it a net
 * freezes), slowEvery (steps between the steps of a net between near and far), ms (the most a
 * step spends: past it the farthest nets wait for the next step).
 */
export const LINE_TIERS = tiersOf('lines');
/**
 * Hanging cloth by tier (render/quality.js TIER_SECTIONS.hangCloth): sim (m: simulated within),
 * sway (m: past sim it only sways, past this it is still), points (the most cloth points stepped a
 * step: the nearest first, the rest sway), fray (m: the frayed threads drawn within), holes (a
 * cloth's round holes kept), sub (its small steps a step: fewer, a little more give across it), hz (its
 * steps a second: under the world's, it steps the longer for it).
 */
export const CLOTH_TIERS = tiersOf('hangCloth');
/**
 * Soft bodies by tier (render/quality.js softBodies; sim/softBodies.js, PLAN3 FF): sim (m: simulated within, while the
 * points last), wobble (m: past sim not stepped, breathing as drawn; past this still), points (the most soft-body points
 * stepped a step, the nearest first), sub (its small steps a step at most), detail (its skin's mesh: 2 the finest).
 */
export const SOFT_TIERS = tiersOf('softBodies');
/** The steps a cloth takes to settle as it was hung: no pin lets go, nothing rips under load before. */
const SETTLE = 40;
/** How long (steps) a stirred cloth is simulated whatever its distance or calm. */
const STIR = 240;
/** Why a constraint went (net.why). */
export const WHY = { cut: 1, load: 2, fire: 3 };

let nextId = 1;

/* ------------------------------------------------------------------ nets */

function newNet(type, n, c) {
  return {
    id: `${type}-${nextId++}`,
    type,
    n,
    x: new Float64Array(n * 3),
    px: new Float64Array(n * 3),
    w0: new Float64Array(n), // inverse masses (free)
    w: new Float64Array(n), // this step's (0 where pinned)
    a: new Int32Array(c * 2), // the constraints' points
    rest: new Float64Array(c),
    comp: new Float64Array(c), // compliance (1/stiffness)
    flag: new Uint8Array(c), // 1 tension only, 2 push only (bending: never closer than rest)
    lam: new Float64Array(c),
    T: new Float64Array(c), // tension (N) at the last substep
    dmg: new Float32Array(c), // 0..1 of it gone (cuts, rounds, fire)
    heat: new Float32Array(c), // °C
    broken: new Uint8Array(c),
    why: new Uint8Array(c), // why it went (WHY: 1 cut, 2 torn, 3 burnt)
    strength: new Float64Array(c), // N (0: does not break)
    nc: c,
    pins: new Map(), // point -> { at, strength, voxel, F }
    sub: 10,
    damp: 0.4,
    asleep: false,
    still: 0,
    frozen: false,
    touch: false,
    voxels: false,
    sinceStep: 0,
    events: [],
    version: 0, // bumped when a constraint breaks (the renderer rebuilds)
    stir: 0, // steps it is simulated for whatever its distance (something touched it)
    lod: 'sim', // 'sim' | 'sway' | 'still' (cloth: stepLines)
  };
}

function setCon(N, c, i, j, rest, comp, flag, strength) {
  N.a[c * 2] = i;
  N.a[c * 2 + 1] = j;
  N.rest[c] = rest;
  N.comp[c] = comp;
  N.flag[c] = flag;
  N.strength[c] = strength;
}

/** The length of a polyline. */
function polyLen(pts) {
  let L = 0;
  for (let k = 1; k < pts.length; k++) L += Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1], pts[k][2] - pts[k - 1][2]);
  return L;
}
/** The point s m along a polyline (past its end: on along its last leg's direction, or `down` when given). */
function alongPoly(pts, s, down = null) {
  let acc = 0;
  for (let k = 1; k < pts.length; k++) {
    const a = pts[k - 1], b = pts[k];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    if (s <= acc + l || k === pts.length - 1) {
      let t = l > 1e-9 ? (s - acc) / l : 0;
      if (t > 1 && down) {
        const over = s - acc - l;
        return [b[0] + down[0] * over, b[1] + down[1] * over, b[2] + down[2] * over];
      }
      return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
    }
    acc += l;
  }
  return pts[0].slice();
}

/**
 * A line: { kind (LINE_KINDS key, or a kind object), points (its path as laid: [[x,y,z], ...]),
 * length (m; default the path's; longer: the rest on down from its end, or along `tail`), seg,
 * pins: [{ s (m from its start, or 'end'), at, strength, voxel }], loads: [{ s, kg }], touch,
 * voxels (collide with the voxels), name, owner } → the net (type 'line').
 */
export function makeLine(o = {}) {
  const K = typeof o.kind === 'object' ? o.kind : LINE_KINDS[o.kind ?? 'manila'] ?? LINE_KINDS.manila;
  const pts = o.points?.length >= 2 ? o.points : [o.from ?? [0, 2, 0], o.to ?? [0, 0, 0]];
  const L = Math.max(0.05, o.length ?? polyLen(pts));
  let seg = o.seg ?? K.seg;
  const maxN = o.maxPoints ?? 160;
  if (L / seg > maxN - 1) seg = L / (maxN - 1);
  const ns = Math.max(1, Math.round(L / seg));
  seg = L / ns;
  const n = ns + 1;
  // segments, and a bending constraint over every two
  const N = newNet('line', n, ns + Math.max(0, ns - 1));
  N.kind = K;
  N.kindName = typeof o.kind === 'string' ? o.kind : K.name ?? 'line';
  N.seg = seg;
  N.length = L;
  N.r = K.d / 2;
  N.name = o.name ?? K.label;
  N.owner = o.owner ?? null;
  N.touch = !!o.touch;
  N.voxels = !!o.voxels;
  N.sub = o.sub ?? (K.family === 'chain' || K.EA > 1e6 ? 14 : 10);
  N.damp = o.damp ?? 0.3;
  N.mu = K.family === 'chain' ? 0.5 : 0.7; // (friction on the ground)
  const down = o.tail ?? [0, -1, 0];
  for (let k = 0; k < n; k++) {
    const p = alongPoly(pts, k * seg, down);
    N.x.set(p, k * 3);
    N.px.set(p, k * 3);
  }
  const m = K.kgm * seg;
  for (let k = 0; k < n; k++) N.w0[k] = 1 / (m * (k === 0 || k === n - 1 ? 0.5 : 1));
  for (const ld of o.loads ?? []) addLoad(N, ld.s === 'end' ? L : ld.s, ld.kg);
  const comp = seg / K.EA;
  for (let k = 0; k < ns; k++) setCon(N, k, k, k + 1, seg, comp, 1, K.breakN);
  // bending: the points either side of each joint kept apart (never closer than rest: a push)
  for (let k = 0; k < ns - 1; k++) {
    let rest, bc;
    if (K.family === 'chain') {
      // (rigid links bend only so far at their joints: a hard limit, no stiffness below it)
      rest = 2 * seg * Math.cos((K.maxBend ?? 1.2) / 2);
      bc = 0;
    } else {
      // (EI: a beam's stiffness for the middle point's offset, k = 48·EI/(2·seg)³; a fibre rope's tiny)
      rest = 2 * seg;
      const kb = (48 * Math.max(K.EI ?? 0, 1e-7)) / Math.pow(2 * seg, 3);
      bc = 1 / kb;
    }
    setCon(N, ns + k, k, k + 2, rest, bc, 2, 0);
  }
  N.nSeg = ns;
  N.chains = [{ p: Int32Array.from({ length: n }, (_, k) => k), c: Int32Array.from({ length: ns }, (_, k) => k) }];
  N.inChain = new Uint8Array(N.nc);
  N.inChain.fill(1, 0, ns);
  for (const P of o.pins ?? []) setPin(N, P.s === 'end' ? L : P.s ?? 0, P.at, P);
  return N;
}

/** Extra mass at s m along a line (a load on a hook, the wash pegged to a line). */
export function addLoad(N, s, kg) {
  const k = pointOf(N, s);
  const m = 1 / N.w0[k] + kg;
  N.w0[k] = 1 / m;
}

/** The point nearest s m along a line. */
export const pointOf = (N, s) => Math.max(0, Math.min(N.n - 1, Math.round(s / (N.seg ?? 1))));

/**
 * Hold point i (a line: s m along it; a cloth: { i, j } or a point index) at `at`: [x, y, z] (fixed,
 * copied), a function () => [x, y, z] (a hand, a body, a vehicle, another net's point), or an
 * object with .p (followed). o: { strength (N: it lets go past it), voxel (the anchor's voxel must
 * stay solid: a bolt in a wall, a chimney), kind }.
 */
export function setPin(N, where, at, o = {}) {
  const i = N.type === 'line' ? pointOf(N, where) : typeof where === 'object' ? where.i + (where.j ?? 0) * N.cols : where;
  const fixed = Array.isArray(at) || ArrayBuffer.isView(at) ? Array.from(at) : null;
  N.pins.set(i, { at: fixed ?? at, fixed: !!fixed, strength: o.strength ?? 0, voxel: !!o.voxel, kind: o.kind ?? 'pin', F: 0, last: null });
  N.asleep = false;
  return i;
}
/** Let go of point i (s m along a line). */
export function unpin(N, where) {
  const i = N.type === 'line' ? pointOf(N, where) : where;
  N.pins.delete(i);
  N.asleep = false;
}
const pinPos = (P) => (P.fixed ? P.at : typeof P.at === 'function' ? P.at() : P.at?.p ?? null);

/**
 * A cloth: { material (CLOTHS key), origin (its top-left corner), u (across, unit), v (down, unit),
 * width, height, spacing (m between points; default ~0.08), wet (water per dry weight), pins:
 * [{ i, j, at, strength }] (or pinTop: 'all' | 'ends' | n (every n-th point of the top row), with
 * pinStrength), touch (bodies push it: default true), name, owner, color } → the net (type 'cloth').
 */
export function makeCloth(o = {}) {
  const M = CLOTHS[o.material ?? 'cotton'] ?? CLOTHS.cotton;
  const W = o.width ?? 1, H = o.height ?? 1;
  const sp = o.spacing ?? Math.max(0.05, Math.min(0.12, Math.max(W, H) / 14));
  const cols = Math.max(2, Math.round(W / sp) + 1), rows = Math.max(2, Math.round(H / sp) + 1);
  const dx = W / (cols - 1), dy = H / (rows - 1);
  const n = cols * rows;
  const nStruct = (cols - 1) * rows + cols * (rows - 1);
  const nShear = 2 * (cols - 1) * (rows - 1);
  const nBend = Math.max(0, cols - 2) * rows + cols * Math.max(0, rows - 2);
  const N = newNet('cloth', n, nStruct + nShear + nBend);
  N.cols = cols;
  N.rows = rows;
  N.dx = dx;
  N.dy = dy;
  N.material = o.material ?? 'cotton';
  N.M = M;
  N.wet = o.wet ?? 0;
  N.name = o.name ?? `${N.material} cloth`;
  N.owner = o.owner ?? null;
  N.color = o.color ?? M.color;
  N.touch = o.touch !== false;
  N.r = 0.012;
  N.sub = o.sub ?? 4; // (its columns solved directly: four small steps hold it)
  N.damp = o.damp ?? 0.6;
  N.mu = 0.8;
  N.burnt = o.burnt ?? null;
  const O = o.origin ?? [0, 2, 0], u = o.u ?? [1, 0, 0], v = o.v ?? [0, -1, 0];
  const wetK = 1 + Math.max(0, N.wet);
  const mass = M.gsm * wetK * dx * dy;
  const strK = 1 + (M.wetStrength ?? 0) * Math.min(1, N.wet);
  for (let j = 0; j < rows; j++)
    for (let i = 0; i < cols; i++) {
      const k = i + j * cols;
      const p = [O[0] + u[0] * i * dx + v[0] * j * dy, O[1] + u[1] * i * dx + v[1] * j * dy, O[2] + u[2] * i * dx + v[2] * j * dy];
      N.x.set(p, k * 3);
      N.px.set(p, k * 3);
      N.w0[k] = 1 / mass;
    }
  N.rest0 = new Float64Array(N.x); // (its flat shape: the renderer's uv, the fire's lookup)
  let c = 0;
  const kS = M.stretch; // (N per unit strain per m of width: a constraint dx long, dy wide is kS·dy/dx)
  // structural: across, then down
  N.structEnd = nStruct;
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols - 1; i++) setCon(N, c++, i + j * cols, i + 1 + j * cols, dx, dx / (kS * dy), 1, M.strength * strK * dy);
  N.downStart = c;
  for (let j = 0; j < rows - 1; j++) for (let i = 0; i < cols; i++) setCon(N, c++, i + j * cols, i + (j + 1) * cols, dy, dy / (kS * dx), 1, M.strength * strK * dx);
  // shear (diagonals: softer)
  const dg = Math.hypot(dx, dy);
  for (let j = 0; j < rows - 1; j++)
    for (let i = 0; i < cols - 1; i++) {
      setCon(N, c++, i + j * cols, i + 1 + (j + 1) * cols, dg, (10 * dg) / (kS * Math.min(dx, dy)), 0, M.strength * strK * 0.7 * Math.min(dx, dy));
      setCon(N, c++, i + 1 + j * cols, i + (j + 1) * cols, dg, (10 * dg) / (kS * Math.min(dx, dy)), 0, M.strength * strK * 0.7 * Math.min(dx, dy));
    }
  // bending (a push only: it folds, but not to nothing)
  const kb = (bdx) => (48 * M.bend) / Math.pow(2 * bdx, 3);
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols - 2; i++) setCon(N, c++, i + j * cols, i + 2 + j * cols, 2 * dx, 1 / (kb(dx) * dy), 2, 0);
  for (let j = 0; j < rows - 2; j++) for (let i = 0; i < cols; i++) setCon(N, c++, i + j * cols, i + (j + 2) * cols, 2 * dy, 1 / (kb(dy) * dx), 2, 0);
  N.nc = c;
  // the columns solved as chains (they carry its weight: no stretch down a long curtain)
  N.inChain = new Uint8Array(N.nc);
  N.chains = [];
  for (let i = 0; i < cols; i++) {
    const p = new Int32Array(rows), cc = new Int32Array(rows - 1);
    for (let j = 0; j < rows; j++) p[j] = i + j * cols;
    for (let j = 0; j < rows - 1; j++) (cc[j] = N.downStart + i + j * cols), (N.inChain[cc[j]] = 1);
    N.chains.push({ p, c: cc });
  }
  // pins along the top
  const pinStr = o.pinStrength ?? 0;
  if (o.pinTop === 'all') for (let i = 0; i < cols; i++) setPin(N, i, N.x.slice(i * 3, i * 3 + 3), { strength: pinStr });
  else if (o.pinTop === 'ends') for (const i of [0, cols - 1]) setPin(N, i, N.x.slice(i * 3, i * 3 + 3), { strength: pinStr });
  else if (Number.isFinite(o.pinTop)) for (let i = 0; i < cols; i += o.pinTop) setPin(N, i, N.x.slice(i * 3, i * 3 + 3), { strength: pinStr });
  for (const P of o.pins ?? []) setPin(N, P.i + (P.j ?? 0) * cols, P.at ?? N.x.slice((P.i + (P.j ?? 0) * cols) * 3, (P.i + (P.j ?? 0) * cols) * 3 + 3), P);
  N.calm = !!o.calm;
  N.wall = !!o.wall;
  sealCloth(N);
  return N;
}
/** What is cloth now is what it was cut as (net.cell0: its whole cells; after shaping it: sim/hangingCloth.js): what goes later was cut, torn or burnt away. */
export function sealCloth(N) {
  if (N.mesh) return N;
  const c0 = (N.cell0 = new Uint8Array((N.cols - 1) * (N.rows - 1)));
  for (let j = 0; j < N.rows - 1; j++) for (let i = 0; i < N.cols - 1; i++) c0[i + j * (N.cols - 1)] = cellWhole(N, i, j) ? 1 : 0;
  return N;
}

/**
 * A cloth of any mesh (the clothes on the people: sim/clothDrape.js LiveCloth): { pos (xyz of its
 * points), edges (pairs), rest (m), bends (pairs across each inner edge), bendRest, tris (its
 * triangles: the wind on its faces), material (CLOTHS key) or M ({ gsm, strength, stretch, bend,
 * drag }), free (per point: > 0 free, else held where it is put: net.x set by its owner), tears
 * (false: it does not tear under load; a blade still cuts it), sub, damp } → the net (type 'cloth',
 * net.mesh). Its edges hold their length hard when pulled, softly when pushed (it folds).
 */
export function makeMeshCloth(o = {}) {
  const pos = o.pos, n = pos.length / 3;
  const ne = o.rest.length, nb = o.bendRest?.length ?? 0;
  const M = o.M ?? CLOTHS[o.material ?? 'cotton'] ?? CLOTHS.cotton;
  const N = newNet('cloth', n, ne + nb);
  N.mesh = true;
  N.cols = N.rows = 0;
  N.tris = o.tris ?? null;
  N.material = o.material ?? 'cotton';
  N.M = M;
  N.wet = o.wet ?? 0;
  N.name = o.name ?? `${N.material} cloth`;
  N.owner = o.owner ?? null;
  N.color = o.color ?? M.color;
  N.touch = o.touch !== false;
  N.r = o.r ?? 0.006;
  N.sub = o.sub ?? 4;
  N.damp = o.damp ?? 0.9;
  N.mu = 0.8;
  N.burnt = null;
  N.x.set(pos);
  N.px.set(pos);
  let mean = 0;
  for (let e = 0; e < ne; e++) mean += o.rest[e];
  mean = ne ? mean / ne : 0.03;
  N.dx = N.dy = mean;
  // (a point's share of the cloth: about a rhombus of its edges)
  const mass = M.gsm * (1 + Math.max(0, N.wet)) * mean * mean * 0.87;
  for (let k = 0; k < n; k++) N.w0[k] = !o.free || o.free[k] > 0 ? 1 / mass : 0;
  const tears = o.tears !== false;
  let c = 0;
  for (let e = 0; e < ne; e++) setCon(N, c++, o.edges[e * 2], o.edges[e * 2 + 1], o.rest[e], 1 / M.stretch, 3, tears ? M.strength * o.rest[e] : 0);
  N.structEnd = N.downStart = c;
  const kb = (48 * M.bend) / Math.pow(2 * mean, 3);
  for (let e = 0; e < nb; e++) setCon(N, c++, o.bends[e * 2], o.bends[e * 2 + 1], o.bendRest[e], 1 / (kb * mean), 2, 0);
  N.nc = c;
  N.inChain = new Uint8Array(N.nc);
  N.chains = [];
  N.rest0 = new Float64Array(N.x);
  return N;
}
/**
 * (FEAT-2) Cords added to a net, solved with it (two-way: what pulls on its cloth pulls on the cord and on what
 * the cord holds): a parachute's suspension lines, risers and brake lines (sim/parachute.js). cords: [{ a (a
 * point of the net, or [x, y, z]: a new point there), b (the same), kind (LINE_KINDS key or a kind object;
 * default 'cord'), length (m; default the distance), segs (its segments; default 1), strut (true: it holds both ways,
 * pushed as pulled: a ram-air's ribs held out by its cells' air) }]. The net grows by
 * their new points (each with its share of the cord's mass) and their segments, tension-only constraints of
 * the kind's axial stiffness EA and breaking load, after all its own (net.cordStart: the first; a cloth's
 * tears, frontOf, never run into them). Its caches are dropped. → [{ c: [its constraints in order a → b], p:
 * [its points a … b] }], also in net.cords.
 */
export function addCords(N, cords) {
  let addP = 0, addC = 0;
  for (const C of cords) {
    const s = Math.max(1, C.segs ?? 1);
    addP += s - 1 + (Array.isArray(C.a) ? 1 : 0) + (Array.isArray(C.b) ? 1 : 0);
    addC += s;
  }
  const n0 = N.n, c0 = N.nc, n1 = n0 + addP, c1 = c0 + addC;
  const grow = (A, len) => {
    const B = new A.constructor(len);
    B.set(A.subarray(0, Math.min(A.length, len)));
    return B;
  };
  for (const k of ['x', 'px', 'w0', 'w']) N[k] = grow(N[k], k === 'x' || k === 'px' ? n1 * 3 : n1);
  if (N.rest0) N.rest0 = grow(N.rest0, n1 * 3);
  N.a = grow(N.a, c1 * 2);
  for (const k of ['rest', 'comp', 'flag', 'lam', 'T', 'dmg', 'heat', 'broken', 'why', 'strength']) N[k] = grow(N[k], c1);
  if (N.inChain) N.inChain = grow(N.inChain, c1);
  let n = n0, c = c0;
  const at = (k) => [N.x[k * 3], N.x[k * 3 + 1], N.x[k * 3 + 2]];
  const put = (p, m) => {
    N.x.set(p, n * 3);
    N.px.set(p, n * 3);
    if (N.rest0) N.rest0.set(p, n * 3);
    N.w0[n] = 1 / Math.max(1e-6, m);
    return n++;
  };
  const out = [];
  for (const C of cords) {
    const K = typeof C.kind === 'object' ? C.kind : LINE_KINDS[C.kind ?? 'cord'] ?? LINE_KINDS.cord;
    const s = Math.max(1, C.segs ?? 1);
    const pa = Array.isArray(C.a) ? C.a : at(C.a), pb = Array.isArray(C.b) ? C.b : at(C.b);
    const L = C.length ?? Math.hypot(pb[0] - pa[0], pb[1] - pa[1], pb[2] - pa[2]);
    const seg = Math.max(1e-3, L / s), m = K.kgm * seg;
    const ia = Array.isArray(C.a) ? put(pa, m * 0.5) : C.a;
    const pts = [ia];
    for (let q = 1; q < s; q++) {
      const t = q / s;
      pts.push(put([pa[0] + (pb[0] - pa[0]) * t, pa[1] + (pb[1] - pa[1]) * t, pa[2] + (pb[2] - pa[2]) * t], m));
    }
    pts.push(Array.isArray(C.b) ? put(pb, m * 0.5) : C.b);
    const cs = [];
    for (let q = 0; q < s; q++) {
      setCon(N, c, pts[q], pts[q + 1], seg, seg / K.EA, C.strut ? 0 : 1, C.strut ? 0 : K.breakN);
      cs.push(c++);
    }
    out.push({ c: cs, p: pts, kind: K });
  }
  N.n = n;
  N.nc = c;
  N.cordStart ??= c0;
  (N.cords ??= []).push(...out);
  for (const k of ['_adj', '_nrm', '_wind', '_gy', '_front', '_box', '_Tp', '_tearP', '_chain']) delete N[k];
  N.asleep = false;
  return out;
}

/** A cloth's point (column i, row j) as [x, y, z]. */
export const clothPoint = (N, i, j) => {
  const k = (i + j * N.cols) * 3;
  return [N.x[k], N.x[k + 1], N.x[k + 2]];
};
/** Is the cell (i, j) of a cloth whole (its four sides there): the renderer's triangles. */
export function cellWhole(N, i, j) {
  const c = N.cols;
  const top = i + j * (c - 1), bot = i + (j + 1) * (c - 1);
  const left = N.downStart + i + j * c, right = N.downStart + i + 1 + j * c;
  return !N.broken[top] && !N.broken[bot] && !N.broken[left] && !N.broken[right];
}

/**
 * Which sides of cell (i, j) are there: bits 1 top, 2 bottom, 4 left, 8 right (15: whole), and in
 * bits 16.. how they went (16: one by fire: nothing of it is left to draw; 32: one torn; 64: one cut). A slit down a
 * cloth leaves its cells with their left and right sides: each half still hangs from its side
 * (render/ropes.js draws the halves, the cut between them of no width until it is pulled open).
 */
export function cellSides(N, i, j) {
  const c = N.cols;
  const top = i + j * (c - 1), bot = i + (j + 1) * (c - 1);
  const left = N.downStart + i + j * c, right = N.downStart + i + 1 + j * c;
  const B = N.broken, Y = N.why;
  let m = (B[top] ? 0 : 1) | (B[bot] ? 0 : 2) | (B[left] ? 0 : 4) | (B[right] ? 0 : 8);
  if ((B[top] && Y[top] === 3) || (B[bot] && Y[bot] === 3) || (B[left] && Y[left] === 3) || (B[right] && Y[right] === 3)) m |= 16;
  // (how it went: 32 when any of its sides was torn rather than cut: a ragged edge)
  if ((B[top] && Y[top] === 2) || (B[bot] && Y[bot] === 2) || (B[left] && Y[left] === 2) || (B[right] && Y[right] === 2)) m |= 32;
  // (64 when any was cut by a blade; neither: it was made so: a strip curtain's strips)
  if ((B[top] && Y[top] === 1) || (B[bot] && Y[bot] === 1) || (B[left] && Y[left] === 1) || (B[right] && Y[right] === 1)) m |= 64;
  return m;
}

/* ------------------------------------------------------------------ solver */

/** The world's wind at p into out [vx, vy, vz] (the air grid where it has one, else the weather's by height). */
function windInto(env, p, out) {
  out[0] = out[1] = out[2] = 0;
  if (!env.windOn) return out;
  if (env.windAt) return env.windAt(p, out); // (its owner's own: a man's clothes in the wind where he is)
  const w = env.w;
  let gx = 0, gy = 0, gz = 0, grid = false;
  if (w?.vx) {
    const A = airAt(w, p, env.air);
    if (A.inside) {
      // (indoors the air's own draughts are all there is)
      if (env.indoor) {
        out[0] = A.vx;
        out[1] = A.vy;
        out[2] = A.vz;
        return out;
      }
      gx = A.vx;
      gy = A.vy;
      gz = A.vz;
      grid = true;
    }
  }
  const prof = Math.min(1.3, Math.pow(Math.max(p[1] - (env.base ?? 0), 0.05) / 2, 0.2));
  // (gusts: a slow swell and a quicker flutter, not in step along the line)
  const t = env.t ?? 0;
  const gust = 1 + 0.35 * Math.sin(t * 0.7 + p[0] * 0.13 + p[2] * 0.11) + 0.15 * Math.sin(t * 2.3 + p[0] * 0.9);
  out[0] = env.wind[0] * prof * gust;
  out[2] = env.wind[2] * prof * gust;
  // (under the sky: the weather's wind at least, as the settled dust and the trees have it: sim/wind.js; where the air's
  // grid blows harder, a rotor's wash, a blast's wind, a fan, that)
  if (grid && gx * gx + gy * gy + gz * gz > out[0] * out[0] + out[2] * out[2]) (out[0] = gx), (out[1] = gy), (out[2] = gz);
  return out;
}

const _p = [0, 0, 0], _wv = [0, 0, 0];
const NONE = [];

/** The constraints at each point (not the bending ones): { at (n + 1 offsets), c (the constraints) }, worked out once. */
export function adjOf(N) {
  if (N._adj) return N._adj;
  const at = new Int32Array(N.n + 1);
  for (let c = 0; c < N.nc; c++) if (N.flag[c] !== 2) at[N.a[c * 2] + 1]++, at[N.a[c * 2 + 1] + 1]++;
  for (let k = 0; k < N.n; k++) at[k + 1] += at[k];
  const cs = new Int32Array(at[N.n]), fill = at.slice(0, N.n);
  for (let c = 0; c < N.nc; c++) if (N.flag[c] !== 2) (cs[fill[N.a[c * 2]]++] = c), (cs[fill[N.a[c * 2 + 1]]++] = c);
  return (N._adj = { at, c: cs });
}

/** A net's box [x0, y0, z0, x1, y1, z1] (kept until it next moves; fresh: worked out now). */
export function boxOf(N, fresh = false) {
  const B = (N._box ??= [0, 0, 0, 0, 0, 0]);
  if (!fresh && N._boxAt === (N._moved ?? 0)) return B;
  const x = N.x;
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (let k = 0; k < N.n; k++) {
    if (N.w0[k] === 0 && !N.pins.has(k) && !N.mesh) continue; // (a point cut out of its shape)
    const a = x[k * 3], b = x[k * 3 + 1], c = x[k * 3 + 2];
    if (a < x0) x0 = a;
    if (a > x1) x1 = a;
    if (b < y0) y0 = b;
    if (b > y1) y1 = b;
    if (c < z0) z0 = c;
    if (c > z1) z1 = c;
  }
  B[0] = x0; B[1] = y0; B[2] = z0; B[3] = x1; B[4] = y1; B[5] = z1;
  N._boxAt = N._moved ?? 0;
  return B;
}

/**
 * Snags (a nail, a branch, a vehicle's mirror: { p, r (m: its reach, default 0.05), v ([vx, vy, vz]
 * its own speed), strength (N: past it the cloth comes off it; 0: never), name }): a free point of
 * the cloth brushing past one within its reach (faster than a drift) is caught on it: held there
 * (a pin of kind 'snag' that follows it), the threads round it nicked, so a pull on it rips from
 * there. One point a snag and a cloth.
 */
function catchOn(N, snags, dt) {
  const x = N.x, px = N.px, h = dt / N.sub;
  for (const S of snags) {
    const held = (N.snagged ??= new Map());
    if (held.has(S)) {
      if (!N.pins.has(held.get(S))) held.delete(S); // (pulled off it, or torn free: it may catch again)
      continue;
    }
    const r = (S.r ?? 0.05) + N.r;
    let best = -1, bd = r * r;
    for (let k = 0; k < N.n; k++) {
      if (N.w0[k] === 0 || N.pins.has(k)) continue;
      const ex = x[k * 3] - S.p[0], ey = x[k * 3 + 1] - S.p[1], ez = x[k * 3 + 2] - S.p[2];
      const d2 = ex * ex + ey * ey + ez * ez;
      if (d2 < bd) (bd = d2), (best = k);
    }
    if (best < 0) continue;
    // (how fast it passes it: its own speed against the snag's)
    const sv = S.v ?? ZERO3;
    const vx = (x[best * 3] - px[best * 3]) / h - sv[0], vy = (x[best * 3 + 1] - px[best * 3 + 1]) / h - sv[1], vz = (x[best * 3 + 2] - px[best * 3 + 2]) / h - sv[2];
    if (vx * vx + vy * vy + vz * vz < (S.minV ?? 0.35) ** 2) continue;
    N.pins.set(best, { at: S, fixed: false, strength: S.strength ?? 0, voxel: false, kind: 'snag', F: 0, last: null });
    held.set(S, best);
    for (let c = 0; c < N.nc; c++) if (!N.broken[c] && N.flag[c] !== 2 && (N.a[c * 2] === best || N.a[c * 2 + 1] === best)) N.dmg[c] = Math.min(0.9, N.dmg[c] + 0.35);
    N.asleep = false;
    N.stir = STIR;
    N.events.push({ type: 'clothSnagged', i: best, pos: [S.p[0], S.p[1], S.p[2]], on: S.name ?? 'a snag' });
  }
}
const ZERO3 = [0, 0, 0];

/**
 * One step of a net (dt s) in env: { g (gravity m/s², default 9.81), ground(x, z, yFrom) → y | null,
 * solid(x, y, z) → bool, bodies: [{ p (feet), r, h (height), src }], capsules: [{ a, b, r, m, v:
 * [vx, vy, vz], src }] (limbs, a hand), boxes: [{ c (its middle), yaw, half: [along, up, across], m,
 * v: [vx, vz], src }] (vehicles), snags: [{ p, r, v, strength, name }] (what catches cloth), wind:
 * [vx, 0, vz] (the weather's at 2 m), windOn, windAt(p, out) (its own wind), w (the world: its air
 * grid), t, gv: [gx, gy, gz] (gravity as a vector, in place of g: a net in a tilted frame, a heeling ship's sails) }.
 * net.force (Float64Array n × 3, N): an outer force on each point, its owner's (the wind's pressure on a sail by
 * its angle: vehicles/ship/sails.js), added in every small step; a net with one does not fall asleep.
 */
export function stepNet(N, dt, env = {}) {
  if (!(dt > 0)) return;
  const n = N.n, x = N.x, px = N.px, w = N.w;
  const sub = N.sub, h = dt / sub, h2 = h * h;
  const g = env.g ?? G;
  const damp = Math.max(0, 1 - N.damp * h);
  // pins: where they hold now; free points as free
  // (wetter than it was made: heavier)
  const wetK = N.wetNow != null ? (1 + Math.max(0, N.wet)) / (1 + Math.max(0, N.wetNow)) : 1;
  for (let k = 0; k < n; k++) w[k] = N.w0[k] * wetK;
  let pinMoved = false, holds = false;
  for (const [i, P] of N.pins) {
    const q = pinPos(P);
    if (!q) continue;
    if (P.voxel && env.solid && !env.solid(q[0], q[1], q[2]) && !env.solid(q[0], q[1] - 0.1, q[2])) {
      // (its anchor gone: the wall blown out, the chimney fallen)
      N.pins.delete(i);
      N.events.push({ type: 'lineAnchorGone', i, pos: q.slice() });
      continue;
    }
    if (P.last && (Math.abs(P.last[0] - q[0]) + Math.abs(P.last[1] - q[1]) + Math.abs(P.last[2] - q[2]) > 1e-5)) pinMoved = true;
    P.last = P.last ? ((P.last[0] = q[0]), (P.last[1] = q[1]), (P.last[2] = q[2]), P.last) : q.slice();
    P.q = q;
    w[i] = 0;
    if (!P.fixed && (P.kind === 'hand' || P.kind === 'snag')) holds = true;
  }
  if (pinMoved) N.asleep = false;
  // the wind at a few points (every 4th, shared with its neighbours)
  const wind = (N._wind ??= new Float64Array(n * 3));
  if (env.windOn) {
    for (let k = 0; k < n; k += 4) {
      _p[0] = x[k * 3];
      _p[1] = x[k * 3 + 1];
      _p[2] = x[k * 3 + 2];
      // (a soft body's own: sim/wind.js windAt where it is, with the gusts: sim/softBodies.js)
      if (N.windAt) N.windAt(_p, _wv);
      else windInto(env, _p, _wv);
      for (let q = k; q < Math.min(n, k + 4); q++) (wind[q * 3] = _wv[0]), (wind[q * 3 + 1] = _wv[1]), (wind[q * 3 + 2] = _wv[2]);
    }
  } else wind.fill(0);
  const bodies = N.touch ? env.bodies ?? NONE : NONE;
  const capsAll = N.touch ? env.capsules ?? NONE : NONE, boxesAll = N.touch ? env.boxes ?? NONE : NONE, snagsAll = N.touch && N.type === 'cloth' && !N.mesh ? env.snags ?? NONE : NONE;
  // (the bodies near it: its box grown by a body's reach)
  let near = bodies, caps = capsAll, boxes = boxesAll, snags = snagsAll;
  if (bodies.length || boxesAll.length || snagsAll.length || (capsAll.length && !N.mesh)) {
    const [x0, y0, z0, x1, y1, z1] = boxOf(N, true);
    near = bodies.filter((B) => B.p[0] > x0 - B.r - 0.1 && B.p[0] < x1 + B.r + 0.1 && B.p[2] > z0 - B.r - 0.1 && B.p[2] < z1 + B.r + 0.1 && B.p[1] < y1 + 0.1 && B.p[1] + (B.h ?? 1.8) > y0 - 0.1);
    if (capsAll.length) caps = capsAll.filter((C) => Math.max(C.a[0], C.b[0]) > x0 - C.r - 0.1 && Math.min(C.a[0], C.b[0]) < x1 + C.r + 0.1 && Math.max(C.a[1], C.b[1]) > y0 - C.r - 0.1 && Math.min(C.a[1], C.b[1]) < y1 + C.r + 0.1 && Math.max(C.a[2], C.b[2]) > z0 - C.r - 0.1 && Math.min(C.a[2], C.b[2]) < z1 + C.r + 0.1);
    if (boxesAll.length)
      boxes = boxesAll.filter((B) => {
        const R = Math.hypot(B.half[0], B.half[2]) + 0.1;
        return B.c[0] > x0 - R && B.c[0] < x1 + R && B.c[2] > z0 - R && B.c[2] < z1 + R && B.c[1] - B.half[1] < y1 + 0.1 && B.c[1] + B.half[1] > y0 - 0.1;
      });
    if (snagsAll.length) snags = snagsAll.filter((S) => S.p[0] > x0 - 0.2 && S.p[0] < x1 + 0.2 && S.p[1] > y0 - 0.2 && S.p[1] < y1 + 0.2 && S.p[2] > z0 - 0.2 && S.p[2] < z1 + 0.2);
    if (near.length || boxes.length || caps.length) N.asleep = false;
  }
  if (snags.length) catchOn(N, snags, dt);
  // (what it lies over: its own still boxes, a tarpaulin's load)
  if (N.boxes) boxes = boxes.length ? boxes.concat(N.boxes) : N.boxes;
  // (the body it is draped over, its own: an animal's lead and reins over its neck and back, sim/animalTack.js drapeOf;
  // only its own few capsules, whatever its touch: WP-TACK3)
  if (N.capsules?.length) caps = caps.length ? caps.concat(N.capsules) : N.capsules;
  // (asleep: woken by heat under it now and then, a fire lit by it)
  if (N.asleep && env.tempAt && (N._tick = (N._tick ?? 0) + 1) % 30 === 0) {
    for (const k of [0, N.n >> 1, N.n - 1]) {
      const T = env.tempAt([x[k * 3], x[k * 3 + 1], x[k * 3 + 2]]);
      if (T != null && T > (env.ambient ?? 20) + 60) (N.asleep = false), (N.still = 0);
    }
  }
  if (N.asleep) return;
  N.push = null;
  // ground under each point (once a step: a column read down from just over it)
  // (a column read is dear: each point's ground again every GROUND_EVERY steps, a few each step;
  // all of them on the first step and when it has been asleep)
  const fresh = !N._gy;
  const gy = (N._gy ??= new Float64Array(n));
  const gt = (N._gt = (N._gt ?? -1) + 1);
  const groundTop = N.groundTop ?? Infinity;
  const gEvery = N.type === 'cloth' ? GROUND_EVERY * 2 : GROUND_EVERY; // (a cloth's many points: each its ground half as often)
  for (let k = 0; k < n; k++) {
    if (!fresh && N.still < 2 && (k + gt) % gEvery) continue;
    if (N.w0[k] === 0 && !fresh) continue;
    // (a hung cloth: nothing above its own hem is ground to it: not its rail, not the bar it hangs from)
    if (!env.ground) {
      gy[k] = env.floor ?? -Infinity;
      continue;
    }
    const from = Math.min(x[k * 3 + 1] + 0.3, groundTop);
    const g = env.ground(x[k * 3], x[k * 3 + 2], from) ?? -Infinity;
    // (read from inside something solid, the coarse voxels of what it hangs by or lies over: not its ground; the lowest ground it has found stands in)
    if (g > from + 1e-6) gy[k] = N._glow ?? -Infinity;
    else {
      gy[k] = g;
      if (g > -Infinity && !(g > N._glow)) N._glow = g;
    }
  }
  const isLine = N.type === 'line';
  const K = N.kind;
  const dragK = isLine ? 0.5 * RHO_AIR * (K.drag ?? 1.2) * K.d * N.seg : 0.5 * RHO_AIR * (N.M?.drag ?? 1.3) * (1 - (N.M?.porous ?? 0)) * N.dx * N.dy;
  const lam = N.lam, a = N.a, rest = N.rest, comp = N.comp, flag = N.flag, broken = N.broken, inChain = N.inChain;
  const nc = N.nc;
  let moved = 0;
  const nrm = isLine ? null : clothNormals(N);
  const lift = N.lift ?? null;
  const gv = env.gv ?? null, force = N.force ?? null;
  for (let s = 0; s < sub; s++) {
    // predict
    for (let k = 0; k < n; k++) {
      const i3 = k * 3;
      if (w[k] === 0) {
        const P = N.pins.get(k);
        const q = P?.q;
        px[i3] = x[i3];
        px[i3 + 1] = x[i3 + 1];
        px[i3 + 2] = x[i3 + 2];
        if (q) {
          // (a moving pin: eased along its path over the substeps)
          const f = 1 / (sub - s);
          x[i3] += (q[0] - x[i3]) * f;
          x[i3 + 1] += (q[1] - x[i3 + 1]) * f;
          x[i3 + 2] += (q[2] - x[i3 + 2]) * f;
        }
        continue;
      }
      let vx = (x[i3] - px[i3]) * damp, vy = (x[i3 + 1] - px[i3 + 1]) * damp, vz = (x[i3 + 2] - px[i3 + 2]) * damp;
      px[i3] = x[i3];
      px[i3 + 1] = x[i3 + 1];
      px[i3 + 2] = x[i3 + 2];
      // drag (the air relative to it; across a line only)
      let rx = wind[i3] - vx / h, ry = wind[i3 + 1] - vy / h, rz = wind[i3 + 2] - vz / h;
      // (a soft body's lift: the air it displaces, shared over its skin: sim/softBodies.js)
      let ax = 0, ay = lift ? lift[k] - g : -g, az = 0;
      if (gv) (ax = gv[0]), (ay = gv[1] + (lift ? lift[k] : 0)), (az = gv[2]);
      if (force) (ax += force[i3] * w[k]), (ay += force[i3 + 1] * w[k]), (az += force[i3 + 2] * w[k]);
      const rs = rx * rx + ry * ry + rz * rz;
      if (rs > 1e-6) {
        let nx, ny, nz;
        if (isLine) {
          const k0 = k > 0 ? k - 1 : k, k1 = k < n - 1 ? k + 1 : k;
          let tx = x[k1 * 3] - x[k0 * 3], ty = x[k1 * 3 + 1] - x[k0 * 3 + 1], tz = x[k1 * 3 + 2] - x[k0 * 3 + 2];
          const tl = Math.hypot(tx, ty, tz) || 1;
          tx /= tl;
          ty /= tl;
          tz /= tl;
          const along = rx * tx + ry * ty + rz * tz;
          rx -= along * tx;
          ry -= along * ty;
          rz -= along * tz;
          const sp = Math.hypot(rx, ry, rz);
          ax += dragK * sp * rx * w[k];
          ay += dragK * sp * ry * w[k];
          az += dragK * sp * rz * w[k];
        } else {
          // (cloth: the wind on its face, by its normal: from its neighbours, once a step)
          nx = nrm[i3];
          ny = nrm[i3 + 1];
          nz = nrm[i3 + 2];
          const vn = rx * nx + ry * ny + rz * nz;
          let f = dragK * vn * Math.abs(vn) * w[k];
          // (never more than brings it to the air's own speed in the step: light cloth in a gale stays stable)
          const lim = Math.abs(vn) / h;
          if (f > lim) f = lim;
          else if (f < -lim) f = -lim;
          // (and a little along it: the flutter)
          ax += f * nx + 0.02 * dragK * rx * w[k] * Math.sqrt(rs);
          ay += f * ny;
          az += f * nz + 0.02 * dragK * rz * w[k] * Math.sqrt(rs);
        }
      }
      x[i3] += vx + ax * h2;
      x[i3 + 1] += vy + ay * h2;
      x[i3 + 2] += vz + az * h2;
    }
    // a line's segments: solved together (a direct solve along the chain: a heavy load on a light
    // rope, a stiff steel cable converge in one go); then the rest (bending, cloth) one pass each
    for (const ch of N.chains) solveChain(N, h2, ch.p, ch.c);
    const odd = !isLine && (s & 1) === 1;
    for (let c = 0; c < nc; c++) {
      if (broken[c] || inChain[c]) continue;
      // (a cloth's bending: every other pass holds its folds open as well)
      if (odd && flag[c] === 2) continue;
      const i = a[c * 2], j = a[c * 2 + 1];
      const wi = w[i], wj = w[j];
      const ws = wi + wj;
      if (ws === 0) {
        lam[c] = 0;
        continue;
      }
      const i3 = i * 3, j3 = j * 3;
      const dx = x[j3] - x[i3], dy = x[j3 + 1] - x[i3 + 1], dz = x[j3 + 2] - x[i3 + 2];
      const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
      const C = d - rest[c];
      const fl = flag[c];
      if ((fl === 1 && C <= 0) || (fl === 2 && C >= 0) || d < 1e-9) {
        lam[c] = 0;
        continue;
      }
      const at = comp[c] / h2;
      let dl = (-C) / (ws + at); // (λ from zero each substep: one pass)
      if (fl === 3 && C < 0) dl *= 0.3; // (a mesh's edge pushed: soft, it folds)
      lam[c] = dl;
      const sx = (dl * dx) / d, sy = (dl * dy) / d, sz = (dl * dz) / d;
      x[i3] -= wi * sx;
      x[i3 + 1] -= wi * sy;
      x[i3 + 2] -= wi * sz;
      x[j3] += wj * sx;
      x[j3 + 1] += wj * sy;
      x[j3 + 2] += wj * sz;
    }
    // a soft body's own: its volume, its shape (sim/softBodies.js), each substep
    if (N.inner) N.inner(N, h, h2, s, env);
    // collisions: the ground, the voxels, the bodies
    const rr = N.r, off = N.off ?? 0, tether = N.tether ?? null, home = N.home;
    // (a man's clothes: his limbs and the tether once a step, after its last pass; a soft body every substep)
    if (N.mesh && !N.soft && s < sub - 1) continue;
    const bounce = N.bounce ?? 0;
    for (let k = 0; k < n; k++) {
      if (w[k] === 0) continue;
      const i3 = k * 3;
      const gk = gy[k];
      if (x[i3 + 1] < gk + rr) {
        // (a soft body bounces by its pair's restitution: the one collision rule, sim/contact.js)
        const vin = x[i3 + 1] - px[i3 + 1];
        x[i3 + 1] = gk + rr;
        if (bounce && vin < 0) px[i3 + 1] = x[i3 + 1] + vin * bounce;
        // (friction: its slide along the ground slowed)
        px[i3] += (x[i3] - px[i3]) * N.mu;
        px[i3 + 2] += (x[i3 + 2] - px[i3 + 2]) * N.mu;
      }
      if (N.voxels && env.solid && env.solid(x[i3], x[i3 + 1], x[i3 + 2])) {
        if (!env.solid(px[i3], px[i3 + 1], px[i3 + 2])) {
          // (back to where it was: it lies against the wall, over the edge)
          x[i3] = px[i3];
          x[i3 + 1] = px[i3 + 1];
          x[i3 + 2] = px[i3 + 2];
        } else x[i3 + 1] += 0.05;
      }
      for (const B of near) {
        const bx = B.p[0], bz = B.p[2], R = B.r + rr;
        const y0 = B.p[1], y1 = B.p[1] + (B.h ?? 1.8);
        const y = x[i3 + 1];
        if (y < y0 || y > y1) continue;
        const ex = x[i3] - bx, ez = x[i3 + 2] - bz;
        const d2 = ex * ex + ez * ez;
        if (d2 >= R * R) continue;
        // (the round top of the capsule: less of a push over his shoulders)
        const top = y1 - B.r;
        let Ry = R;
        if (y > top) Ry = Math.sqrt(Math.max(0, R * R - (y - top) * (y - top)));
        if (d2 >= Ry * Ry) continue;
        const d = Math.sqrt(d2) || 1e-6;
        const push = Ry - d;
        let ux = ex / d, uz = ez / d;
        if (d2 < 1e-10) (ux = B.v?.[0] ? -Math.sign(B.v[0]) : 1), (uz = 0);
        // (two-way: what it takes to move the cloth there pushes back on him, by the masses)
        const wb = B.m ? 1 / B.m : 0, wp = w[k];
        const fp = wp / (wp + wb);
        x[i3] += ux * push * fp;
        x[i3 + 2] += uz * push * fp;
        // (he drags it along with him a little: the cloth slides over him)
        if (B.v) {
          px[i3] -= B.v[0] * h * 0.3;
          px[i3 + 2] -= B.v[1] * h * 0.3;
        }
        // (the force it took, N, felt by him: net.push)
        (N.push ??= new Map()).set(B, (N.push.get(B) ?? 0) + (wp > 0 ? (push * fp) / wp / h2 : 0) / sub);
      }
      // limbs and hands: capsules (a segment and a radius)
      for (let q = 0; q < caps.length; q++) {
        const C = caps[q];
        const ax = C.a[0], ay = C.a[1], az = C.a[2];
        const bx = C.b[0] - ax, by = C.b[1] - ay, bz = C.b[2] - az;
        const qx = x[i3] - ax, qy = x[i3 + 1] - ay, qz = x[i3 + 2] - az;
        const bb = bx * bx + by * by + bz * bz;
        let t = bb > 1e-12 ? (qx * bx + qy * by + qz * bz) / bb : 0;
        t = t < 0 ? 0 : t > 1 ? 1 : t;
        const ex = qx - bx * t, ey = qy - by * t, ez = qz - bz * t;
        const R = C.r + rr + off;
        const d2 = ex * ex + ey * ey + ez * ez;
        if (d2 >= R * R || d2 < 1e-12) continue;
        const d = Math.sqrt(d2);
        const wb = C.m ? 1 / C.m : 0, wp = w[k];
        const fp = wp / (wp + wb), push = ((R - d) / d) * fp;
        x[i3] += ex * push;
        x[i3 + 1] += ey * push;
        x[i3 + 2] += ez * push;
        if (C.v) {
          px[i3] -= C.v[0] * h * 0.3;
          px[i3 + 1] -= C.v[1] * h * 0.3;
          px[i3 + 2] -= C.v[2] * h * 0.3;
        }
        if (C.m) (N.push ??= new Map()).set(C.src ?? C, (N.push.get(C.src ?? C) ?? 0) + (wp > 0 ? ((R - d) * fp) / wp / h2 : 0) / sub);
      }
      // vehicles: upright boxes (out through the nearest face: ahead of its nose, then up over it)
      for (let q = 0; q < boxes.length; q++) {
        const B = boxes[q];
        const cs = Math.cos(B.yaw ?? 0), sn = Math.sin(B.yaw ?? 0);
        const ex = x[i3] - B.c[0], ey = x[i3 + 1] - B.c[1], ez = x[i3 + 2] - B.c[2];
        // (its frame: l along its heading (sin, cos of its yaw), s across)
        const l = ex * sn + ez * cs, sd = ex * cs - ez * sn;
        const hl = B.half[0] + rr, hu = B.half[1] + rr, hs = B.half[2] + rr;
        if (l <= -hl || l >= hl || ey <= -hu || ey >= hu || sd <= -hs || sd >= hs) continue;
        const pl = hl - Math.abs(l), pu = hu - ey, ps = hs - Math.abs(sd);
        if (pl <= pu && pl <= ps) {
          const k2 = Math.sign(l) || 1;
          x[i3] += sn * pl * k2;
          x[i3 + 2] += cs * pl * k2;
        } else if (ps <= pu) {
          const k2 = Math.sign(sd) || 1;
          x[i3] += cs * ps * k2;
          x[i3 + 2] -= sn * ps * k2;
        } else {
          x[i3 + 1] += pu;
          // (on its roof: carried along a little)
          px[i3] += (x[i3] - px[i3]) * 0.3;
          px[i3 + 2] += (x[i3 + 2] - px[i3 + 2]) * 0.3;
        }
        if (B.v) {
          px[i3] -= B.v[0] * h * 0.5;
          px[i3 + 2] -= B.v[1] * h * 0.5;
        }
        (N.push ??= new Map()).set(B.src ?? B, 1);
      }
      // tethered to where its owner carries it (a man's live clothes)
      if (tether) {
        const mx = tether[k];
        const ex = x[i3] - home[i3], ey = x[i3 + 1] - home[i3 + 1], ez = x[i3 + 2] - home[i3 + 2];
        const d = Math.sqrt(ex * ex + ey * ey + ez * ez);
        if (d > mx) {
          const f = mx / d;
          x[i3] = home[i3] + ex * f;
          x[i3 + 1] = home[i3 + 1] + ey * f;
          x[i3 + 2] = home[i3 + 2] + ez * f;
        }
      }
    }
  }
  // tension (N): the last substep's multipliers
  for (let c = 0; c < nc; c++) N.T[c] = broken[c] || flag[c] === 2 ? 0 : Math.max(0, -lam[c]) / h2;
  // the pins' loads, and the ones that let go
  const adj = adjOf(N);
  for (const [i, P] of N.pins) {
    let F = 0;
    for (let q = adj.at[i]; q < adj.at[i + 1]; q++) {
      const c = adj.c[q];
      if (c < (isLine ? N.nSeg : N.structEnd) && !broken[c] && N.T[c] > F) F = N.T[c];
    }
    P.F = F;
    // (cloth: its load over two steps, one step's jolt does not pull it off; nor while it settles as hung)
    const Fs = isLine ? F : 0.5 * (F + (P.Fp ?? F));
    P.Fp = F;
    if (P.strength > 0 && Fs > P.strength && (isLine || (N._moved ?? 0) > SETTLE)) {
      N.pins.delete(i);
      // (a hand that held it: it slips from his fingers, no more than that)
      if (P.kind !== 'hand') N.events.push({ type: N.type === 'cloth' ? (P.kind === 'snag' ? 'clothOffSnag' : 'clothPinPulled') : 'lineAnchorPulled', i, F, kind: P.kind, pos: P.q?.slice?.() ?? null });
    }
  }
  if (N.rail) slideRings(N);
  // (cloth only: a line held by a hand and a snag, a horse's reins in its rider's hands since WP-TACK2, has no cloth to rip)
  if (holds && !isLine && !N.mesh && N.M && (N._moved ?? 0) > SETTLE) tearBetween(N);
  // heat (the world's temperatures), damage by heat, and the breaks
  heatAndBreak(N, dt, env);
  N._moved = (N._moved ?? 0) + 1;
  // at rest: asleep (woken by a moving pin, a body, a cut, a blast)
  for (let k = 0; k < n * 3; k++) moved = Math.max(moved, Math.abs(x[k] - px[k]));
  // (not while it is hot: it heats and weakens; nor in the wind)
  let hot = 0;
  for (let c = 0; c < N.nc; c += 7) hot = Math.max(hot, N.heat[c]);
  // (a heavy soft body, a sandbag, the water bed, a jelly, sleeps in the wind: it does not stir it)
  if (moved < 2e-5 * sub && !(env.windOn && !(N.soft && N.mass > 1)) && !force && !pinMoved && hot < (env.ambient ?? 20) + 60) {
    if (++N.still > 90) N.asleep = true;
  } else N.still = 0;
}

/**
 * A curtain on its rail (net.rail: { a, u (the rail's start and unit direction), length, rings: [{ k
 * (its point), s (m along the rail), fixed }] in order along it, gap (the cloth between two rings, m) }):
 * each ring runs along the rail after the cloth hanging under it once that leans past what the ring's
 * friction holds (mu: drawn aside by a hand, pushed by a body: the curtain gathers and stays where
 * it was left; hanging in its pleats it stays), never past its neighbours, never farther from them
 * than the cloth between them reaches.
 */
export function slideRings(N) {
  const R = N.rail, x = N.x, c = N.cols, G = R.rings, n = G.length;
  const min = R.min ?? 0.012;
  const want = (R._want ??= new Float64Array(n));
  let any = false;
  for (let q = 0; q < n; q++) {
    const g = G[q];
    want[q] = g.s;
    if (g.fixed || !N.pins.has(g.k)) continue; // (tied to the rail's end; pulled off its ring)
    // (how the cloth under it leans along the rail, a few points down: past what the ring's friction holds, it runs after it)
    const down = Math.min(4, N.rows - 1), b = g.k + c * down;
    const d = (x[b * 3] - x[g.k * 3]) * R.u[0] + (x[b * 3 + 1] - x[g.k * 3 + 1]) * R.u[1] + (x[b * 3 + 2] - x[g.k * 3 + 2]) * R.u[2];
    const slack = (R.mu ?? 0.3) * down * N.dy;
    if (d > slack) (want[q] += (d - slack) * 0.5), (any = true);
    else if (d < -slack) (want[q] += (d + slack) * 0.5), (any = true);
  }
  if (!any) return false;
  // a ring run up against the next pushes it along (one tied to the rail stops them all)
  for (let q = n - 1; q >= 1; q--) if (want[q] < G[q].s - 1e-9 && want[q - 1] > want[q] - min && !G[q - 1].fixed) want[q - 1] = want[q] - min;
  for (let q = 0; q < n - 1; q++) if (want[q] > G[q].s + 1e-9 && want[q + 1] < want[q] + min && !G[q + 1].fixed) want[q + 1] = want[q] + min;
  // on the rail, in their order, a ring's width apart at least, the cloth between two at most
  for (let q = 0; q < n; q++) {
    let v = G[q].fixed ? G[q].s : Math.max(0, Math.min(R.length, want[q]));
    if (q > 0 && !G[q].fixed) v = Math.min(want[q - 1] + R.gap, Math.max(want[q - 1] + min, v));
    want[q] = v;
  }
  for (let q = n - 2; q >= 0; q--) if (!G[q].fixed) want[q] = Math.max(want[q + 1] - R.gap, Math.min(want[q + 1] - min, want[q]));
  let moved = false;
  for (let q = 0; q < n; q++) {
    const g = G[q], P = N.pins.get(g.k);
    if (Math.abs(want[q] - g.s) < 1e-5) continue;
    g.s = want[q];
    moved = true;
    if (!P) continue;
    P.at[0] = R.a[0] + R.u[0] * g.s;
    P.at[1] = R.a[1] + R.u[1] * g.s;
    P.at[2] = R.a[2] + R.u[2] * g.s;
  }
  if (moved) R.moved = (R.moved ?? 0) + 1;
  return moved;
}
/** How far a curtain on a rail is drawn open (0: spread over its rail as hung .. 1: gathered as far as its rings go). */
export function drawnOpen(N) {
  const R = N.rail;
  if (!R?.rings.length) return 0;
  const n = R.rings.length;
  const span = Math.abs(R.rings[n - 1].s - R.rings[0].s), full = R.span0 ?? span, least = (n - 1) * (R.min ?? 0.012);
  return Math.max(0, Math.min(1, (full - span) / Math.max(1e-6, full - least)));
}

/**
 * A cloth held by something that moves (a hand hauling at it, a snag carrying it off: a pin of kind
 * 'hand' or 'snag') and by its other pins: hauled farther from one of them than the cloth between
 * the two reaches (its cut length there × 1 + its material's `tear`), the weakest of the three
 * gives: the hold itself (a hand's grip that has a strength: it slips), the pin (a ring, a peg, a
 * stake that has one: off it comes, `clothPinPulled`), or the cloth: a rip opens at the hold, across
 * the pull, a thread more to each side every step while it is hauled (`clothTorn`: its edge ragged).
 * (The solver's own reading of a thread's load is the load that moves its points, not what a cloth
 * stretched between two holds bears: a hard pull never ripped it.)
 */
function tearBetween(N) {
  const M = N.M, tear = M.tear ?? 0.2, x = N.x, c = N.cols;
  const clothN = M.strength * 0.1 * (1 + (M.wetStrength ?? 0) * Math.min(1, N.wet ?? 0)); // (a hand's breadth of it)
  const R = N.rail ?? null;
  const free = R ? (R._free ??= new Set(R.rings.filter((g) => !g.fixed).map((g) => g.k))) : null;
  for (const [k, H] of N.pins) {
    if (H.fixed || (H.kind !== 'hand' && H.kind !== 'snag')) continue;
    const i = k % c, j = (k - i) / c;
    let worst = -1, wr = tear, wi = 0, wj = 0;
    for (const [k2, P] of N.pins) {
      if (k2 === k || (!P.fixed && P.kind === H.kind)) continue;
      const i2 = k2 % c, j2 = (k2 - i2) / c;
      let rest = Math.hypot((i - i2) * N.dx, (j - j2) * N.dy);
      if (rest < 1e-6) continue;
      let ex = x[k * 3] - x[k2 * 3], ey = x[k * 3 + 1] - x[k2 * 3 + 1], ez = x[k * 3 + 2] - x[k2 * 3 + 2];
      // (a ring that runs on its rail gives along it: only what hauls it down or out from the rail counts)
      if (R && P.kind === 'ring' && free.has(k2)) {
        const al = ex * R.u[0] + ey * R.u[1] + ez * R.u[2];
        ex -= al * R.u[0];
        ey -= al * R.u[1];
        ez -= al * R.u[2];
        rest = Math.max(N.dy, Math.abs(j - j2) * N.dy);
      }
      const r = Math.hypot(ex, ey, ez) / rest - 1;
      if (r > wr) (wr = r), (worst = k2), (wi = i2), (wj = j2);
    }
    if (worst < 0) continue;
    const P = N.pins.get(worst);
    const hs = H.strength > 0 ? H.strength : Infinity, ps = P.strength > 0 ? P.strength : Infinity;
    if (hs <= ps && hs <= clothN) {
      N.pins.delete(k); // (it slips from the hand)
      continue;
    }
    if (ps < clothN) {
      N.pins.delete(worst);
      N.events.push({ type: 'clothPinPulled', i: worst, F: ps, kind: P.kind, pos: [x[worst * 3], x[worst * 3 + 1], x[worst * 3 + 2]] });
      continue;
    }
    // the cloth rips: from the hold, across the pull, one thread more to each side (and what crosses it of the weave's bias)
    const r = (H.rip = (H.rip ?? 0) + 1) - 1;
    const S0 = N.structEnd, cw = c - 1;
    const bias = (ci, cj) => {
      if (ci < 0 || cj < 0 || ci >= cw || cj >= N.rows - 1) return;
      const s = S0 + 2 * (ci + cj * cw);
      if (!N.broken[s]) part(N, s, 'load');
      if (!N.broken[s + 1]) part(N, s + 1, 'load');
    };
    if (Math.abs(wj - j) >= Math.abs(wi - i)) {
      // (hauled along its columns: the rip runs along the row between the hold and the pin)
      const jr = wj < j ? j - 1 : j;
      if (jr < 0 || jr >= N.rows - 1) continue;
      for (const ii of r ? [i - r, i + r] : [i]) {
        if (ii < 0 || ii >= c) continue;
        const d = N.downStart + ii + jr * c;
        if (!N.broken[d]) part(N, d, 'load');
        bias(ii - 1, jr);
        bias(ii, jr);
      }
    } else {
      const ic = wi < i ? i - 1 : i;
      if (ic < 0 || ic >= cw) continue;
      for (const jj of r ? [j - r, j + r] : [j]) {
        if (jj < 0 || jj >= N.rows) continue;
        const d = ic + jj * cw;
        if (!N.broken[d]) part(N, d, 'load');
        bias(ic, jj - 1);
        bias(ic, jj);
      }
    }
  }
}

/** A cloth's normals (one a point, from its neighbours) into N._nrm. */
export function clothNormals(N) {
  const x = N.x, c = N.cols, r = N.rows;
  const out = (N._nrm ??= new Float64Array(N.n * 3));
  if (N.mesh) {
    // (a mesh: each point's the sum of its triangles')
    out.fill(0);
    const T = N.tris;
    if (!T) return out;
    for (let t = 0; t < T.length; t += 3) {
      const a = T[t] * 3, b = T[t + 1] * 3, d = T[t + 2] * 3;
      const ux = x[b] - x[a], uy = x[b + 1] - x[a + 1], uz = x[b + 2] - x[a + 2];
      const qx = x[d] - x[a], qy = x[d + 1] - x[a + 1], qz = x[d + 2] - x[a + 2];
      const nx = uy * qz - uz * qy, ny = uz * qx - ux * qz, nz = ux * qy - uy * qx;
      out[a] += nx; out[a + 1] += ny; out[a + 2] += nz;
      out[b] += nx; out[b + 1] += ny; out[b + 2] += nz;
      out[d] += nx; out[d + 1] += ny; out[d + 2] += nz;
    }
    for (let k = 0; k < N.n * 3; k += 3) {
      const l = Math.hypot(out[k], out[k + 1], out[k + 2]) || 1;
      out[k] /= l; out[k + 1] /= l; out[k + 2] /= l;
    }
    return out;
  }
  for (let j = 0; j < r; j++)
    for (let i = 0; i < c; i++) {
      const k = i + j * c;
      const kl = i > 0 ? k - 1 : k, kr = i < c - 1 ? k + 1 : k, ku = j > 0 ? k - c : k, kd = j < r - 1 ? k + c : k;
      const ux = x[kr * 3] - x[kl * 3], uy = x[kr * 3 + 1] - x[kl * 3 + 1], uz = x[kr * 3 + 2] - x[kl * 3 + 2];
      const qx = x[kd * 3] - x[ku * 3], qy = x[kd * 3 + 1] - x[ku * 3 + 1], qz = x[kd * 3 + 2] - x[ku * 3 + 2];
      let nx = uy * qz - uz * qy, ny = uz * qx - ux * qz, nz = ux * qy - uy * qx;
      const nl = Math.hypot(nx, ny, nz) || 1;
      out[k * 3] = nx / nl;
      out[k * 3 + 1] = ny / nl;
      out[k * 3 + 2] = nz / nl;
    }
  return out;
}

/**
 * A chain of constraints solved together, one substep (a line's segments; a cloth's columns): chain
 * k's points P[0..m] and constraints Cc[0..m−1] (Cc[q] between P[q] and P[q+1]). The tridiagonal
 * system (J·M⁻¹·Jᵀ + α̃)·Δλ = −C − α̃·λ solved directly (Thomas), twice (Deul et al. 2018, a direct
 * solver for rods): a heavy load on a light rope, a stiff steel cable, a long column of cloth
 * converge in one go. Slack ones (C ≤ 0: a rope does not push) and broken ones drop out. λ in N.lam.
 */
function solveChain(N, h2, P, Cc) {
  const ns = Cc.length, x = N.x, w = N.w, rest = N.rest, comp = N.comp, lam = N.lam, broken = N.broken;
  const S = (N._chain && N._chain.nx.length >= ns * 3) ? N._chain : (N._chain = { nx: new Float64Array(ns * 3), C: new Float64Array(ns), on: new Uint8Array(ns), dg: new Float64Array(ns), lo: new Float64Array(ns), rhs: new Float64Array(ns), cp: new Float64Array(ns), dp: new Float64Array(ns), l: new Float64Array(ns) });
  const nx = S.nx, C = S.C, on = S.on, dg = S.dg, lo = S.lo, rhs = S.rhs, cp = S.cp, dp = S.dp, L = S.l;
  for (let q = 0; q < ns; q++) L[q] = 0;
  for (let it = 0; it < 2; it++) {
    for (let q = 0; q < ns; q++) {
      const i3 = P[q] * 3, j3 = P[q + 1] * 3;
      const dx = x[j3] - x[i3], dy = x[j3 + 1] - x[i3 + 1], dz = x[j3 + 2] - x[i3 + 2];
      const d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-9;
      nx[q * 3] = dx / d;
      nx[q * 3 + 1] = dy / d;
      nx[q * 3 + 2] = dz / d;
      C[q] = d - rest[Cc[q]];
      on[q] = !broken[Cc[q]] && (C[q] > 0 || L[q] < 0) && w[P[q]] + w[P[q + 1]] > 0 ? 1 : 0;
    }
    for (let q = 0; q < ns; q++) {
      if (!on[q]) {
        dg[q] = 1;
        lo[q] = 0;
        rhs[q] = 0;
        continue;
      }
      const at = comp[Cc[q]] / h2;
      dg[q] = w[P[q]] + w[P[q + 1]] + at;
      rhs[q] = -C[q] - at * L[q];
      // (coupled to the one before through their shared point)
      lo[q] = q > 0 && on[q - 1] ? -w[P[q]] * (nx[q * 3] * nx[(q - 1) * 3] + nx[q * 3 + 1] * nx[(q - 1) * 3 + 1] + nx[q * 3 + 2] * nx[(q - 1) * 3 + 2]) : 0;
    }
    // Thomas: lo[q] is A[q][q−1] = A[q−1][q]
    cp[0] = ns > 1 ? lo[1] / dg[0] : 0;
    dp[0] = rhs[0] / dg[0];
    for (let q = 1; q < ns; q++) {
      const m = dg[q] - lo[q] * cp[q - 1];
      cp[q] = q < ns - 1 ? lo[q + 1] / m : 0;
      dp[q] = (rhs[q] - lo[q] * dp[q - 1]) / m;
    }
    for (let q = ns - 2; q >= 0; q--) dp[q] -= cp[q] * dp[q + 1];
    // the points moved: Δx = M⁻¹·Jᵀ·Δλ (λ kept ≤ 0: it pulls, never pushes)
    for (let q = 0; q < ns; q++) {
      if (!on[q]) continue;
      const nl = Math.min(0, L[q] + dp[q]);
      const d2 = nl - L[q];
      L[q] = nl;
      const i3 = P[q] * 3, j3 = P[q + 1] * 3, wi = w[P[q]], wj = w[P[q + 1]];
      x[i3] -= wi * nx[q * 3] * d2;
      x[i3 + 1] -= wi * nx[q * 3 + 1] * d2;
      x[i3 + 2] -= wi * nx[q * 3 + 2] * d2;
      x[j3] += wj * nx[q * 3] * d2;
      x[j3 + 1] += wj * nx[q * 3 + 1] * d2;
      x[j3 + 2] += wj * nx[q * 3 + 2] * d2;
    }
  }
  for (let q = 0; q < ns; q++) lam[Cc[q]] = L[q];
}

/** Heat on each segment (env.tempAt(p) °C), its harm, and the segments past their strength part. */
function heatAndBreak(N, dt, env) {
  const isLine = N.type === 'line';
  const K = N.kind, x = N.x, a = N.a;
  const H = isLine ? K.heat ?? {} : N.heatK ?? { burn: 300 };
  const amb = env.ambient ?? 20;
  let worst = -1, worstK = 1, rips = 0;
  const Tp = isLine ? null : (N._Tp ??= new Float32Array(N.nc));
  const settling = !isLine && (N._moved ?? 0) <= SETTLE;
  // (the air's heat read at each constraint in turn: a line's every 4th step, a cloth's (many more of them) every 16th)
  const every = isLine ? 3 : 15;
  const burnt = isLine ? null : N.burnt, burnEnd = isLine ? 0 : N.structEnd + 2 * (N.cols - 1) * (N.rows - 1);
  for (let c = 0; c < N.nc; c++) {
    if (N.broken[c] || N.flag[c] === 2) continue;
    const i3 = a[c * 2] * 3, j3 = a[c * 2 + 1] * 3;
    if (env.tempAt && (c & every) === (N._tick & every)) {
      _p[0] = (x[i3] + x[j3]) / 2;
      _p[1] = (x[i3 + 1] + x[j3 + 1]) / 2;
      _p[2] = (x[i3 + 2] + x[j3 + 2]) / 2;
      const T = env.tempAt(_p);
      // (heats towards the air round it in ~5 s; cools as slowly)
      N.heat[c] += ((T ?? amb) - N.heat[c]) * Math.min(1, (dt * (every + 1)) / 5);
    } else if (N.heat[c] === 0) N.heat[c] = amb;
    const hc = N.heat[c];
    if (H.burn && hc > H.burn) N.dmg[c] = Math.min(1, N.dmg[c] + dt * 0.5 * Math.min(3, (hc - H.burn) / 200 + 0.3));
    // cloth: the voxels burnt away under it (sim/cloth.js)
    // (each thread asked in turn, twice a second)
    if (burnt && (c & 31) === (N._tick & 31) && c < burnEnd) {
      const r = N.rest0;
      _p[0] = (r[i3] + r[j3]) / 2;
      _p[1] = (r[i3 + 1] + r[j3 + 1]) / 2;
      _p[2] = (r[i3 + 2] + r[j3 + 2]) / 2;
      if (burnt(_p)) N.dmg[c] = 1;
    }
    if (N.dmg[c] >= 1) {
      part(N, c, hc > (H.burn ?? 1e9) ? 'fire' : 'cut');
      continue;
    }
    const S = N.strength[c];
    if (!(S > 0)) continue;

    // (cloth: its load over two steps, a jolt of one step does not rip it; nor while it settles as hung)
    const Tc = isLine ? N.T[c] : 0.5 * (N.T[c] + Tp[c]);
    // (most bear nothing near their strength: no more asked of them)
    if (Tc <= S * (1 - N.dmg[c]) * 0.08) continue;
    const k = Tc / Math.max(1e-6, S * strengthLeft(N, c));
    if (k <= 1 || settling) continue;
    if (!isLine && rips < 3) (part(N, c, 'load'), rips++);
    else if (k > worstK) (worst = c), (worstK = k);
  }
  // (a line parts at its weakest point under the load, once: the load is off it then)
  if (isLine && worst >= 0) part(N, worst, 'load');
  // (a cloth's tears widen at their ends, thread by thread, under the load: PLAN3 GD)
  if (!isLine && !settling) tearFront(N, dt);
  if (Tp) Tp.set(N.T);
  N._tick = (N._tick ?? 0) + 1;
}

/**
 * How much of a segment's strength is left (0..1): its damage, its heat (steel past `weak` °C; cloth
 * scorched past 0.4 of its burning heat, charred towards it), the whole net weakened (net.weak 0..1:
 * old, rotten, sun-struck, burning: its owner's).
 */
export function strengthLeft(N, c) {
  let k = 1 - N.dmg[c];
  if (N.type === 'line') {
    const H = N.kind.heat ?? {};
    if (H.weak && N.heat[c] > H.weak) k *= Math.max(0.08, 1 - (N.heat[c] - H.weak) / 700);
  } else {
    const burn = N.heatK?.burn ?? 300;
    if (N.heat[c] > 0.4 * burn) k *= Math.max(0.15, 1 - (N.heat[c] - 0.4 * burn) / (0.6 * burn));
    if (N.weak > 0) k *= 1 - Math.min(0.95, N.weak);
  }
  return Math.max(0, k);
}

/* ------------------------------------------------------------------ a tear that widens (PLAN3 GD) */

/**
 * Threads of cloth (below net.structEnd: a grid's across and down threads, a mesh's edges) lying in line
 * with b across the way a tear through b runs: two hops from b's ends, near parallel to b, beside it (not
 * on past its ends: that is the same column, behind the tear). The cloth as it lies now (a grid or a mesh).
 */
function inLineOf(N, b, adj, out) {
  out.length = 0;
  const x = N.x, a = N.a, se = N.structEnd;
  const p = a[b * 2], q = a[b * 2 + 1];
  let ux = x[q * 3] - x[p * 3], uy = x[q * 3 + 1] - x[p * 3 + 1], uz = x[q * 3 + 2] - x[p * 3 + 2];
  const ul = Math.hypot(ux, uy, uz) || 1e-9;
  ux /= ul;
  uy /= ul;
  uz /= ul;
  const mx = (x[p * 3] + x[q * 3]) / 2, my = (x[p * 3 + 1] + x[q * 3 + 1]) / 2, mz = (x[p * 3 + 2] + x[q * 3 + 2]) / 2;
  for (const e of [p, q])
    for (let t = adj.at[e]; t < adj.at[e + 1]; t++) {
      const ct = adj.c[t];
      if (ct >= se || ct === b) continue;
      const r = a[ct * 2] === e ? a[ct * 2 + 1] : a[ct * 2];
      for (let v = adj.at[r]; v < adj.at[r + 1]; v++) {
        const u = adj.c[v];
        if (u >= se || u === b || u === ct || out.includes(u)) continue;
        const i = a[u * 2], j = a[u * 2 + 1];
        const vx = x[j * 3] - x[i * 3], vy = x[j * 3 + 1] - x[i * 3 + 1], vz = x[j * 3 + 2] - x[i * 3 + 2];
        const vl = Math.hypot(vx, vy, vz) || 1e-9;
        if (Math.abs(ux * vx + uy * vy + uz * vz) < 0.8 * vl) continue;
        const ox = (x[i * 3] + x[j * 3]) / 2 - mx, oy = (x[i * 3 + 1] + x[j * 3 + 1]) / 2 - my, oz = (x[i * 3 + 2] + x[j * 3 + 2]) / 2 - mz;
        if (Math.abs(ox * ux + oy * uy + oz * uz) > 0.35 * Math.max(ul, vl)) continue;
        out.push(u);
      }
    }
  return out;
}
const _inl = [];

/**
 * A cloth's tears and where each can run on (net._front: { c (the threads at their ends), tip (each one's
 * load concentrated: 1 + tipK * sqrt(its tear's threads gone)) }), worked out again when a thread goes (and
 * every 32nd step for the weakened ones: a round's hole). A tear is the threads gone (cut, torn, burnt: not
 * a strip curtain's gaps, made so) and the ones weakened past TEAR.seedDmg, joined where one lies in line
 * beside the next; its ends are the whole threads beside it in line. A thread marked tough Infinity (a
 * seam, a hem, a reef band, a bolt rope: net.tough, seamCloth) is never an end: a tear stops there, and
 * that thread gives only to its whole strength (heatAndBreak).
 */
export function frontOf(N) {
  if (N._front !== undefined && N._fv === N.version && ((N._tick ?? 0) & 31) !== 0) return N._front;
  N._fv = N.version;
  const se = N.structEnd, B = N.broken, Y = N.why, dmg = N.dmg, S = N.strength, tough = N.tough;
  const mem = [];
  for (let c = 0; c < se; c++) if (B[c] ? Y[c] > 0 : dmg[c] >= TEAR.seedDmg && S[c] > 0 && !(tough && tough[c] === Infinity)) mem.push(c);
  if (!mem.length) return (N._front = null);
  const adj = adjOf(N);
  const at = new Map();
  for (let k = 0; k < mem.length; k++) at.set(mem[k], k);
  const par = new Int32Array(mem.length).map((_, k) => k);
  const root = (k) => {
    while (par[k] !== k) k = par[k] = par[par[k]];
    return k;
  };
  const ends = new Map(); // a whole thread at an end -> the members beside it
  const endOf = (u, k) => (ends.get(u) ?? ends.set(u, []).get(u)).push(k);
  for (let k = 0; k < mem.length; k++) {
    const b = mem[k];
    if (!B[b]) endOf(b, k);
    for (const u of inLineOf(N, b, adj, _inl)) {
      const m = at.get(u);
      if (m !== undefined && B[u] && B[b]) par[root(m)] = root(k);
      if (B[u] || !(S[u] > 0) || (tough && tough[u] === Infinity)) continue;
      endOf(u, k);
    }
  }
  const size = new Float32Array(mem.length);
  for (let k = 0; k < mem.length; k++) size[root(k)] += B[mem[k]] ? 1 : 0.5;
  const c = new Int32Array(ends.size), tip = new Float32Array(ends.size);
  let q = 0;
  for (const [u, ks] of ends) {
    let t = !B[u] && dmg[u] >= TEAR.seedDmg ? TEAR.seedTip : 1;
    for (const k of ks) t = Math.max(t, Math.min(TEAR.tipMax, 1 + TEAR.tipK * Math.sqrt(size[root(k)])));
    c[q] = u;
    tip[q++] = t;
  }
  return (N._front = { c, tip, members: mem.length });
}

/**
 * The ends of a cloth's tears run on (PLAN3 GD), each step: at each end the thread's load (over two
 * steps), concentrated by its tear's length (frontOf), against what holds a tear's tip there (its
 * strength left x the cloth's tip share (CLOTHS tip) x wet (wetTip) x net.tough); past it the thread
 * gives over the time the front takes to cross it (TEAR.speed m/s a unit over), then parts ('load': a
 * ragged edge), and the tear is longer: faster in a gale, in wet, weak or scorched cloth; stopped by a
 * seam, a hem, a reef band, a bolt rope. net.tearing: threads parted so this step; net.fronts: ends running.
 */
export function tearFront(N, dt) {
  const F = frontOf(N);
  N.tearing = 0;
  if (!F) return (N.fronts = 0);
  const M = N.M ?? {};
  const wet = Math.min(1, Math.max(0, N.wetNow ?? N.wet ?? 0));
  const hold = (M.tip ?? 0.18) * Math.max(0.2, 1 + (M.wetTip ?? -0.3) * wet);
  const P = (N._tearP ??= new Float32Array(N.nc));
  const T = N.T, Tp = N._Tp, B = N.broken, S = N.strength, tough = N.tough;
  let live = 0;
  for (let k = 0; k < F.c.length; k++) {
    const c = F.c[k];
    if (B[c]) continue;
    const Tc = Tp ? 0.5 * (T[c] + Tp[c]) : T[c];
    const left = N.dmg[c] >= TEAR.seedDmg ? Math.max(TEAR.seedLeft * (1 - Math.min(0.95, N.weak || 0)), strengthLeft(N, c)) : strengthLeft(N, c);
    const r = (Tc * F.tip[k]) / Math.max(1e-6, S[c] * left * hold * (tough ? tough[c] || 1 : 1));
    if (r <= 1) {
      if (P[c] > 0) P[c] = Math.max(0, P[c] - dt * 0.05);
      continue;
    }
    live++;
    P[c] += (dt * TEAR.speed * Math.min(TEAR.maxOver, r - 1)) / Math.max(0.01, N.rest[c]);
    if (P[c] >= 1) {
      part(N, c, 'load', true);
      N.tearing++;
    }
  }
  N.fronts = live;
  return live;
}

/** How far each thread at a tear's end has given (0..1: the front's way across it), or 0. */
export const tearProgress = (N, c) => N._tearP?.[c] ?? 0;

/**
 * A seam, a hem, a reef band, a bolt rope across a cloth (PLAN3 GD): the threads along it are stronger
 * (x strength: its doubled cloth or its rope) and a tear stops there (net.tough Infinity: never a tear's
 * end; it gives only to its whole strength). o: { rows (grid rows: the across threads along each), cols
 * (columns: the down threads along each), edges (true: round its edges: a hem), threads (any: a mesh's
 * seams), strength (x its threads' strength: default 2), tough (a number instead of a stop: x what a
 * tear's tip there takes, a lighter seam that slows a tear) }.
 */
export function seamCloth(N, o = {}) {
  const tough = (N.tough ??= new Float32Array(N.nc));
  const k = o.strength ?? 2, t = o.tough ?? Infinity;
  const mark = (c) => {
    if (c < 0 || c >= N.structEnd) return;
    if (!tough[c] || tough[c] === 1) N.strength[c] *= k;
    tough[c] = t;
  };
  for (const c of o.threads ?? []) mark(c);
  if (!N.mesh && N.cols) {
    const C = N.cols, R = N.rows;
    const row = (j) => {
      for (let i = 0; i < C - 1; i++) mark(i + j * (C - 1));
    };
    const col = (i) => {
      for (let j = 0; j < R - 1; j++) mark(N.downStart + i + j * C);
    };
    for (const j of o.rows ?? []) row(j);
    for (const i of o.cols ?? []) col(i);
    if (o.edges) (row(0), row(R - 1), col(0), col(C - 1));
  }
  N._front = undefined;
  return N;
}

/**
 * What of a grid cloth still hangs from what holds it (PLAN3 GD): of its cells (as it was cut: net.cell0)
 * the whole ones, in pieces of whole cells side by side; those in a piece that holds a pin (held) and,
 * where it has tethered points too (a sail's clews on their sheets), in a piece with both (spanned: what
 * draws; spans: per cell). across: torn right across (no piece holds both). Worked out again when a
 * thread goes. → { cells, whole, held, spanned, spans, across } or null (a mesh).
 */
export function clothHeld(N) {
  if (N.mesh || !N.cols || !N.cell0) return null;
  let teth = 0;
  if (N.tether) for (let k = 0; k < N.n; k++) if (N.tether[k] < Infinity) teth++;
  const key = `${N.version}|${N.pins.size}|${teth}`;
  if (N._held && N._heldKey === key) return N._held;
  N._heldKey = key;
  // (the cloth itself, its whole cells side by side: a rope round its edge or a band along it does not
  // hold a sail split across from leech to leech together)
  const C = N.cols, cw = C - 1, nc = cw * (N.rows - 1);
  const whole = new Uint8Array(nc), par = new Int32Array(nc).map((_, k) => k);
  const root = (k) => {
    while (par[k] !== k) k = par[k] = par[par[k]];
    return k;
  };
  let cells = 0, nWhole = 0;
  for (let j = 0; j < N.rows - 1; j++)
    for (let i = 0; i < cw; i++) {
      const q = i + j * cw;
      if (!N.cell0[q]) continue;
      cells++;
      if (!cellWhole(N, i, j)) continue;
      whole[q] = 1;
      nWhole++;
      if (i > 0 && whole[q - 1]) par[root(q - 1)] = root(q);
      if (j > 0 && whole[q - cw]) par[root(q - cw)] = root(q);
    }
  const flag = new Uint8Array(nc);
  // (a held point's piece: the whole cells round it; none whole there (a hole at a clew), the next ring out)
  const mark = (k, f) => {
    const i = k % C, j = (k / C) | 0;
    for (let r = 1; r <= 2; r++) {
      let hit = false;
      for (let b = j - r; b < j + r; b++)
        for (let a = i - r; a < i + r; a++) if (a >= 0 && b >= 0 && a < cw && b < N.rows - 1 && whole[a + b * cw]) (flag[root(a + b * cw)] |= f), (hit = true);
      if (hit) return;
    }
  };
  for (const k of N.pins.keys()) mark(k, 1);
  if (teth) for (let k = 0; k < N.n; k++) if (N.tether[k] < Infinity) mark(k, 2);
  const want = teth ? 3 : 1;
  const spans = (N._spans ??= new Uint8Array(nc));
  let held = 0, spanned = 0;
  for (let q = 0; q < nc; q++) {
    spans[q] = 0;
    if (!whole[q]) continue;
    const f = flag[root(q)];
    if (f & 1) held++;
    if ((f & want) === want) (spanned++, (spans[q] = 1));
  }
  return (N._held = { cells, whole: nWhole, held, spanned, spans, across: !!(teth && N.pins.size) && spanned === 0 });
}

/**
 * Constraint c parts (why: 'load' | 'cut' | 'fire'): gone, and under load both ends recoil with the
 * stored energy (a whip, dangerous for a steel cable); a cloth's neighbours weakened (the rip runs).
 */
export function part(N, c, why = 'load', front = false) {
  if (N.broken[c]) return;
  N.broken[c] = 1;
  N.why[c] = WHY[why] ?? 1;
  N.version++;
  N.asleep = false;
  N.stir = STIR;
  const i = N.a[c * 2], j = N.a[c * 2 + 1];
  const T = N.T[c];
  const pos = [(N.x[i * 3] + N.x[j * 3]) / 2, (N.x[i * 3 + 1] + N.x[j * 3 + 1]) / 2, (N.x[i * 3 + 2] + N.x[j * 3 + 2]) / 2];
  if (N.type === 'line') {
    const K = N.kind;
    // (the bending constraints over the break go too)
    for (const b of [N.nSeg + c - 1, N.nSeg + c]) if (b >= N.nSeg && b < N.nc && (N.a[b * 2] === c - 1 || N.a[b * 2] === c)) N.broken[b] = 1;
    // the whip: each end's speed from the energy stored in it, v = T / √(EA·μ)
    const v = T / Math.sqrt(K.EA * K.kgm);
    const ux = N.x[j * 3] - N.x[i * 3], uy = N.x[j * 3 + 1] - N.x[i * 3 + 1], uz = N.x[j * 3 + 2] - N.x[i * 3 + 2];
    const ul = Math.hypot(ux, uy, uz) || 1;
    const sub = N.sub, dt = 1 / 60 / sub;
    for (let q = 0; q < 4; q++) {
      const f = v * dt * (1 - q / 4);
      const a = i - q, b = j + q;
      if (a >= 0 && N.w0[a] > 0) (N.px[a * 3] += (ux / ul) * f), (N.px[a * 3 + 1] += (uy / ul) * f), (N.px[a * 3 + 2] += (uz / ul) * f);
      if (b < N.n && N.w0[b] > 0) (N.px[b * 3] -= (ux / ul) * f), (N.px[b * 3 + 1] -= (uy / ul) * f), (N.px[b * 3 + 2] -= (uz / ul) * f);
    }
    N.parted = (N.parted ?? 0) + 1;
    N.events.push({ type: 'lineParted', kind: N.kindName, family: K.family, why, T, whip: v, danger: v > 12, fray: K.family === 'wire', s: c * N.seg, pos });
  } else {
    // a rip runs: the constraints round this one weakened (the stress at the end of a tear)
    // (not at a tear's running end: there the front is the stress itself: tearFront)
    const adj = adjOf(N);
    if (!front) for (const k of [i, j]) for (let q = adj.at[k]; q < adj.at[k + 1]; q++) if (!N.broken[adj.c[q]]) N.dmg[adj.c[q]] = Math.min(0.95, N.dmg[adj.c[q]] + (N.why[c] === 1 ? 0.12 : 0.45));
    N.torn = (N.torn ?? 0) + 1;
    // (a word of it for the first thread, then every eighth: a rip is one tear, not thirty)
    if (N.torn % 8 === 1 && !N.soft) N.events.push({ type: why === 'load' ? 'clothTorn' : why === 'fire' ? 'clothBurnt' : 'clothCut', T, pos });
  }
  // (a soft body's skin: a balloon bursts, the rest are holed: sim/softBodies.js)
  if (N.onPart) N.onPart(N, c, why);
}

/* ------------------------------------------------------------------ cutting */

function segSegDist(a, b, c, d) {
  // the least distance between segments ab and cd
  const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [d[0] - c[0], d[1] - c[1], d[2] - c[2]], w = [a[0] - c[0], a[1] - c[1], a[2] - c[2]];
  const A = u[0] * u[0] + u[1] * u[1] + u[2] * u[2], B = u[0] * v[0] + u[1] * v[1] + u[2] * v[2], C = v[0] * v[0] + v[1] * v[1] + v[2] * v[2];
  const D = u[0] * w[0] + u[1] * w[1] + u[2] * w[2], E = v[0] * w[0] + v[1] * w[1] + v[2] * w[2];
  if (C < 1e-14) {
    // (cd a point: the distance from it to ab)
    const s0 = A > 1e-14 ? Math.max(0, Math.min(1, -D / A)) : 0;
    return Math.hypot(w[0] + u[0] * s0, w[1] + u[1] * s0, w[2] + u[2] * s0);
  }
  const den = A * C - B * B;
  let s = den > 1e-12 ? (B * E - C * D) / den : 0;
  s = Math.max(0, Math.min(1, s));
  let t = C > 1e-12 ? (B * s + E) / C : 0;
  if (t < 0) (t = 0), (s = A > 1e-12 ? Math.max(0, Math.min(1, -D / A)) : 0);
  else if (t > 1) (t = 1), (s = A > 1e-12 ? Math.max(0, Math.min(1, (B - D) / A)) : 0);
  const px = w[0] + u[0] * s - v[0] * t, py = w[1] + u[1] * s - v[1] * t, pz = w[2] + u[2] * s - v[2] * t;
  return Math.hypot(px, py, pz);
}
const P3 = (N, i) => [N.x[i * 3], N.x[i * 3 + 1], N.x[i * 3 + 2]];

/** What a tool takes of a net's segment at a bite (CUTS; cloth: CLOTH_CUT). */
export function biteOf(N, tool) {
  if (N.type === 'cloth') return CLOTH_CUT[tool] ?? 0;
  if (N.type === 'soft') return N.cuts?.[tool] ?? CLOTH_CUT[tool] ?? 0;
  return CUTS[N.kind.family]?.[tool] ?? 0;
}

/** A bite of `tool` on constraint c: its damage; parted at 1. → true if it parted. */
export function cutLine(N, c, tool = 'blade', k = 1) {
  if (N.broken[c]) return false;
  const b = biteOf(N, tool) * k;
  if (b <= 0) {
    N.events.push({ type: 'lineCutFailed', tool, kind: N.kindName, pos: P3(N, N.a[c * 2]) });
    return false;
  }
  N.dmg[c] = Math.min(1, N.dmg[c] + b);
  N.asleep = false;
  N.stir = STIR;
  if (N.dmg[c] >= 0.999) {
    part(N, c, 'cut');
    return true;
  }
  return false;
}

/** The segment nearest p within r (a line's segments, a cloth's structural ones): its index, or -1. */
export function segNear(N, p, r = 0.05) {
  let best = -1, bd = r;
  const end = N.type === 'line' ? N.nSeg : N.structEnd + (N.nc - N.structEnd);
  for (let c = 0; c < end; c++) {
    if (N.broken[c] || N.flag[c] === 2) continue;
    const a = P3(N, N.a[c * 2]), b = P3(N, N.a[c * 2 + 1]);
    const d = segSegDist(a, b, p, p);
    if (d < bd) (bd = d), (best = c);
  }
  return best;
}
/** A tool at p (a cutter's jaws, a shot at a link, a torch's flame): the segment there bitten. → parted? */
export function cutNear(N, p, tool = 'blade', r = 0.05) {
  const c = segNear(N, p, r + (N.r ?? 0));
  return c >= 0 ? cutLine(N, c, tool) : false;
}
/**
 * A stroke from a to b (a blade's edge swept through it; a round's path; r: how wide it bites): every
 * constraint it crosses bitten (a line: the first one only). → how many parted.
 */
export function cutAlong(N, a, b, tool = 'blade', r = 0.02) {
  let parted = 0;
  const end = N.type === 'line' ? N.nSeg : N.nc;
  for (let c = 0; c < end; c++) {
    if (N.broken[c] || N.flag[c] === 2) continue;
    const p = P3(N, N.a[c * 2]), q = P3(N, N.a[c * 2 + 1]);
    if (segSegDist(p, q, a, b) < r + (N.r ?? 0)) {
      if (cutLine(N, c, tool)) parted++;
      if (N.type === 'line') break;
    }
  }
  return parted;
}

/** Does segment pq pass through triangle abc (Möller–Trumbore)? */
function segTri(p, q, a, b, c) {
  const dx = q[0] - p[0], dy = q[1] - p[1], dz = q[2] - p[2];
  const e1x = b[0] - a[0], e1y = b[1] - a[1], e1z = b[2] - a[2];
  const e2x = c[0] - a[0], e2y = c[1] - a[1], e2z = c[2] - a[2];
  const hx = dy * e2z - dz * e2y, hy = dz * e2x - dx * e2z, hz = dx * e2y - dy * e2x;
  const det = e1x * hx + e1y * hy + e1z * hz;
  if (det > -1e-12 && det < 1e-12) return -1;
  const f = 1 / det;
  const sx = p[0] - a[0], sy = p[1] - a[1], sz = p[2] - a[2];
  const u = f * (sx * hx + sy * hy + sz * hz);
  if (u < -1e-9 || u > 1 + 1e-9) return -1;
  const qx = sy * e1z - sz * e1y, qy = sz * e1x - sx * e1z, qz = sx * e1y - sy * e1x;
  const v = f * (dx * qx + dy * qy + dz * qz);
  if (v < -1e-9 || u + v > 1 + 1e-9) return -1;
  const t = f * (e2x * qx + e2y * qy + e2z * qz);
  return t >= 0 && t <= 1 ? t : -1;
}
/** Does segment pq pass through the surface a blade's edge sweeps from (a0 → b0) to (a1 → b1): hilt a, tip b? */
export function crossesSweep(p, q, a0, b0, a1, b1) {
  return segTri(p, q, a0, b0, b1) >= 0 || segTri(p, q, a0, b1, a1) >= 0;
}
/**
 * A blade's stroke through a net: its edge from a0 (by the hilt) to b0 (its tip) swept to a1 → b1:
 * every constraint that passes through the surface it sweeps is bitten (a line: the first only).
 * A cloth: a slit along the stroke, no wider than the blade (cutAlong takes all within a radius).
 * → how many parted.
 */
export function sweepCut(N, a0, b0, a1, b1, tool = 'blade') {
  if (biteOf(N, tool) <= 0) {
    // (a blade on a chain: only if it meets it)
    if (N.type !== 'line') return 0;
  }
  let parted = 0;
  const end = N.type === 'line' ? N.nSeg : N.nc;
  const x = N.x, p = [0, 0, 0], q = [0, 0, 0];
  for (let c = 0; c < end; c++) {
    if (N.broken[c] || N.flag[c] === 2) continue;
    const i = N.a[c * 2] * 3, j = N.a[c * 2 + 1] * 3;
    p[0] = x[i]; p[1] = x[i + 1]; p[2] = x[i + 2];
    q[0] = x[j]; q[1] = x[j + 1]; q[2] = x[j + 2];
    if (!crossesSweep(p, q, a0, b0, a1, b1)) continue;
    if (cutLine(N, c, tool)) parted++;
    if (N.type === 'line') break;
  }
  return parted;
}
/**
 * A blade's stroke through the world's nets (a sword's cut, a knife's slash, a shard's: sim/clothCut.js
 * bladeStroke): each net whose box the stroke reaches (quiet: no word of it: one stretch of a longer
 * cut). → { cut (constraints parted), nets: [net] }.
 */
export function strokeThroughLines(w, a0, b0, a1, b1, tool = 'blade', quiet = false) {
  const out = { cut: 0, nets: [] };
  if (!w.lines?.length) return out;
  const lo = [0, 0, 0], hi = [0, 0, 0];
  for (let q = 0; q < 3; q++) (lo[q] = Math.min(a0[q], b0[q], a1[q], b1[q]) - 0.05), (hi[q] = Math.max(a0[q], b0[q], a1[q], b1[q]) + 0.05);
  for (const N of w.lines) {
    const B = boxOf(N);
    if (B[0] > hi[0] || B[3] < lo[0] || B[1] > hi[1] || B[4] < lo[1] || B[2] > hi[2] || B[5] < lo[2]) continue;
    const n = sweepCut(N, a0, b0, a1, b1, tool);
    if (!n) continue;
    out.cut += n;
    out.nets.push(N);
    if (N.type === 'cloth' && !quiet) N.events.push({ type: 'clothSlit', n, pos: [(a0[0] + b1[0]) / 2, (a0[1] + b1[1]) / 2, (a0[2] + b1[2]) / 2], tool });
  }
  return out;
}

/**
 * Where a path from `from` to `to` goes through a cloth (its whole cells, as two triangles each):
 * { i, j (the cell), u, v (0..1 across and down it), t (0..1 along the path), pos }, the first it
 * meets, or null.
 */
export function clothHit(N, from, to) {
  if (N.type !== 'cloth' || N.mesh) return null;
  const B = boxOf(N);
  for (let q = 0; q < 3; q++) if (Math.min(from[q], to[q]) > B[q + 3] + 0.02 || Math.max(from[q], to[q]) < B[q] - 0.02) return null;
  const x = N.x, c = N.cols;
  let best = null;
  const P = (k) => [x[k * 3], x[k * 3 + 1], x[k * 3 + 2]];
  for (let j = 0; j < N.rows - 1; j++)
    for (let i = 0; i < c - 1; i++) {
      if (!cellWhole(N, i, j)) continue;
      const a = P(i + j * c), b = P(i + 1 + j * c), d = P(i + (j + 1) * c), e = P(i + 1 + (j + 1) * c);
      let t = segTri(from, to, a, b, d);
      if (t < 0) t = segTri(from, to, b, e, d);
      if (t < 0 || (best && t >= best.t)) continue;
      const pos = [from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t, from[2] + (to[2] - from[2]) * t];
      // (where in the cell: along its top and its left side)
      const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2];
      const rx = pos[0] - a[0], ry = pos[1] - a[1], rz = pos[2] - a[2];
      const u = Math.max(0, Math.min(1, (rx * ux + ry * uy + rz * uz) / (ux * ux + uy * uy + uz * uz || 1)));
      const v = Math.max(0, Math.min(1, (rx * vx + ry * vy + rz * vz) / (vx * vx + vy * vy + vz * vz || 1)));
      best = { i, j, u, v, t, pos };
    }
  return best;
}

/* ------------------------------------------------------------------ the world's nets */

/** The bodies that touch nets (the men, the player, the dogs; world.lineBodies) as capsules { p, r, h, m, v, src }. */
export function bodiesOf(sim) {
  const w = sim.world;
  const out = [];
  for (const e of w.enemies ?? []) {
    if (!e?.p || e.dead) continue;
    const crouch = e.crawling ? 0.5 : e.anim === 'crouch' || e.crouch ? 1.2 : 1.8;
    const v = e.solid?.v ?? [0, 0];
    out.push({ p: e.p, r: e.solid?.r ?? 0.27, h: crouch, m: e.solid?.m ?? 80, v, src: e });
  }
  const pl = sim.ai?.player;
  if (pl?.p && !pl.inCar && !pl.noBody) out.push({ p: pl.p, r: 0.27, h: 1.8, m: pl.mass ?? 90, v: pl.v ?? [0, 0], src: pl });
  for (const d of w.dogs ?? []) if (d?.p && !d.dead) out.push({ p: d.p, r: 0.22, h: 0.6, m: 30, v: [0, 0], src: d });
  // (capsules of anything else that pushes cloth: a tool's, a test's)
  for (const b of w.lineBodies ?? []) if (b?.p) out.push(b);
  return out;
}

/** The environment of the world's nets for one step. */
export function envOf(sim) {
  const w = sim.world;
  const W = sim.weather ?? w.weather ?? {};
  const rad = ((W.windDir ?? 0) * Math.PI) / 180, U = W.windSpeed ?? 0;
  const hasGrid = !!(w.mat && w.h > 0);
  const solid = sim.ai?.solidAt ? (x, y, z) => sim.ai.solidAt(x, y, z) : sim.solid ?? null;
  return {
    w,
    t: w.time ?? 0,
    g: w.gravity ?? G,
    ground: hasGrid ? (x, z, from) => groundY(w, x, z, { from, through: THROUGH.all }, null) : (x, z) => w.groundLevel ?? 0,
    solid,
    bodies: bodiesOf(sim),
    // (hands and limbs, vehicles, what catches cloth: sim/clothCut.js fills them each step; a model's own snags: world.snags)
    capsules: w.lineCapsules ?? NONE,
    boxes: w.lineBoxes ?? NONE,
    snags: w.lineSnags?.length ? (w.snags?.length ? w.snags.concat(w.lineSnags) : w.lineSnags) : w.snags ?? NONE,
    wind: [Math.cos(rad) * U, 0, Math.sin(rad) * U],
    windOn: U > 0.05 || !!w.vx,
    indoor: !!w.indoor,
    base: w.groundLevel ?? 0,
    air: {},
    ambient: w.ambient ?? 20,
    tempAt: hasGrid && w.temp ? (p) => {
      const i = w.voxelAt(p[0], p[1], p[2]);
      return i >= 0 ? (w.mat[i] ? null : w.temp[i]) : null;
    } : null,
  };
}

/** A net put into the world (world.lines); returns it. */
export function addNet(w, N) {
  (w.lines ??= []).push(N);
  // (a cloth just hung: it settles into how it hangs, however far it is)
  if (N.type === 'cloth') N.stir = Math.max(N.stir ?? 0, 90);
  return N;
}
/** A net out of the world. */
export function removeNet(w, N) {
  const k = w.lines?.indexOf(N) ?? -1;
  if (k >= 0) w.lines.splice(k, 1);
}

/** The point nearest the camera (m), of a net's ends and middle. */
function distTo(N, eye) {
  if (!eye) return 0;
  let d = Infinity;
  for (const k of [0, N.n >> 1, N.n - 1]) d = Math.min(d, Math.hypot(N.x[k * 3] - eye[0], N.x[k * 3 + 1] - eye[1], N.x[k * 3 + 2] - eye[2]));
  return d;
}

/**
 * Every net of the world, one step (sim/simulation.js, after the men on the ropes): near the camera
 * fully, farther at a lower rate, far frozen (LINE_TIERS by world.lineTier), within the tier's ms.
 * Their events (parted, cut, torn, an anchor gone) go to world.events.
 */
export function stepLines(sim, dt) {
  const w = sim.world;
  const nets = w.lines;
  if (!nets?.length) return;
  const t0 = typeof performance !== 'undefined' ? performance.now() : 0;
  const Tier = LINE_TIERS[w.lineTier] ?? LINE_TIERS.high;
  const env = envOf(sim);
  const eye = w.eye ?? null;
  // (the nearest first; one that has waited its turn out of the step's time comes forward by its wait, so none starves)
  const order = nets.map((N) => ({ N, d: distTo(N, eye) })).sort((p, q) => p.d - (p.N.waited ?? 0) * 3 - (q.d - (q.N.waited ?? 0) * 3));
  let awake = 0, points = 0;
  const CT = CLOTH_TIERS[w.lineTier] ?? CLOTH_TIERS.high;
  const cs = { cloths: 0, clothSim: 0, clothSway: 0, clothStill: 0, clothLate: 0, clothPoints: 0 };
  const ST = SOFT_TIERS[w.lineTier] ?? SOFT_TIERS.high;
  const ss = { softs: 0, softSim: 0, softWobble: 0, softStill: 0, softPoints: 0, softMs: 0 };
  w._lineTick = (w._lineTick ?? 0) + 1;
  // (pins on an object or a part of it put where it is now: a cable tied to a mast, a door, a car; sim/pinFollow.js, WP-CABLES4)
  for (const N of nets) if (N.follows) followPins(w, N);
  for (const { N, d } of order) {
    let held = false;
    for (const P of N.pins.values()) if (!P.fixed && P.kind !== 'peg') { held = true; break; }
    if (N.type === 'soft') {
      // soft bodies (sim/softBodies.js): simulated near while the tier's points last, breathing (not stepped; a free one
      // drifting as one) farther, still far off; something done to it steps it wherever it is
      ss.softs++;
      const stirred = N.stir > 0;
      const lod = stirred || (d <= ST.sim && ss.softPoints + N.n <= ST.points) ? 'sim' : d > ST.wobble && !N.flying ? 'still' : 'wobble';
      N.lod = lod;
      N.frozen = lod === 'still';
      if (lod !== 'sim') {
        lod === 'wobble' ? ss.softWobble++ : ss.softStill++;
        if (lod === 'wobble' && N.drift) N.drift(N, dt, env);
        N.sinceStep = 0;
        continue;
      }
      ss.softSim++;
      ss.softPoints += N.n;
      if (!N.subOwn) N.sub = Math.min(N.K?.sub ?? 8, ST.sub);
      if (N.stir > 0) N.stir = Math.max(0, N.stir - 1);
    } else if (N.type === 'cloth') {
      // hanging cloth: simulated near while the points last, swaying past that, still far off
      cs.cloths++;
      const stirred = N.stir > 0 || held;
      let lod = stirred ? 'sim' : d > CT.sway ? 'still' : d > CT.sim || N.calm || cs.clothPoints + N.n > CT.points ? 'sway' : 'sim';
      // (an object's own sail, objects/objectLines.js: past its own distance not stepped, whatever the tier's)
      if (!stirred && N.solveWithin > 0 && d > N.solveWithin) lod = 'still';
      // (somebody at a cloth that only sways: it is his to part, for as long as he is at it and a second more; while
      // there is room for it: twice the tier's points at most)
      if (lod === 'sway' && (env.bodies.length || env.boxes.length) && cs.clothPoints + N.n <= 2 * CT.points && ((N.touched = touchedBy(N, env) ? 60 : Math.max(0, (N.touched ?? 0) - 1)) > 0)) lod = 'sim';
      N.lod = lod;
      N.frozen = lod === 'still';
      if (lod !== 'sim') {
        lod === 'sway' ? cs.clothSway++ : cs.clothStill++;
        N.sinceStep = 0;
        continue;
      }
      // (what is simulated counts against the tier's points, whether this step is its turn or not)
      cs.clothSim++;
      if (!N.asleep) cs.clothPoints += N.n;
    } else {
      // (an object's own line, objects/objectLines.js: frozen past its own distance too, src/files/rules/objectLines.json)
      if ((d > Tier.far || (N.solveWithin > 0 && d > N.solveWithin)) && !held) {
        N.frozen = true;
        continue;
      }
      N.frozen = false;
      if (d > Tier.near && !held && w._lineTick % Tier.slowEvery) {
        N.sinceStep += dt;
        continue;
      }
    }
    N.sinceStep += dt;
    // (a cloth steps at its tier's rate, its time kept: a hand on it, or just cut, every step)
    if (N.type === 'cloth' && !held && !(N.stir > STIR - 20) && N.sinceStep < 1 / CT.hz - 1e-6) continue;
    if (t0 && performance.now() - t0 > Tier.ms && d > (N.type === 'cloth' ? 4 : 8)) {
      N.late = true; // (past the budget: next step)
      N.waited = (N.waited ?? 0) + 1;
      if (N.type === 'cloth') cs.clothLate++;
      continue;
    }
    N.late = false;
    N.waited = 0;
    const step = Math.min(N.sinceStep, 0.1);
    N.sinceStep = 0;
    if (N.type === 'cloth') {
      if (!N.mesh && !N.subOwn) N.sub = CT.sub;
      if (N.stir > 0) N.stir = Math.max(0, N.stir - Math.max(1, Math.round(step * 60)));
    }
    const ts = N.type === 'soft' && t0 ? performance.now() : 0;
    stepNet(N, step, env);
    if (ts) ss.softMs += performance.now() - ts;
    if (!N.asleep) awake++;
    points += N.n;
    if (N.events.length) {
      for (const e of N.events) w.events?.push({ ...e, time: w.time, net: N.id, name: e.name ?? eventName(N, e) });
      N.events.length = 0;
    }
  }
  w.lineStats = { nets: nets.length, awake, points, ms: t0 ? performance.now() - t0 : 0, ...cs, ...ss };
}
/** Is a body or a vehicle at a net (its box as it last was; a taut cloth, a tent round a man: a point of it within reach of him)? */
function touchedBy(N, env) {
  const B = boxOf(N);
  for (const b of env.bodies) {
    if (!(b.p[0] > B[0] - b.r - 0.3 && b.p[0] < B[3] + b.r + 0.3 && b.p[2] > B[2] - b.r - 0.3 && b.p[2] < B[5] + b.r + 0.3 && b.p[1] < B[4] + 0.1 && b.p[1] + (b.h ?? 1.8) > B[1] - 0.1)) continue;
    if (!N.calm) return true;
    const R2 = (b.r + 0.3) ** 2, y0 = b.p[1], y1 = b.p[1] + (b.h ?? 1.8), x = N.x;
    for (let k = 0; k < N.n; k++) {
      const dx = x[k * 3] - b.p[0], dz = x[k * 3 + 2] - b.p[2];
      if (dx * dx + dz * dz < R2 && x[k * 3 + 1] > y0 && x[k * 3 + 1] < y1) return true;
    }
  }
  for (const b of env.boxes) {
    const R = Math.hypot(b.half[0], b.half[2]) + 0.4;
    if (b.c[0] > B[0] - R && b.c[0] < B[3] + R && b.c[2] > B[2] - R && b.c[2] < B[5] + R && b.c[1] - b.half[1] < B[4] && b.c[1] + b.half[1] > B[1]) return true;
  }
  return false;
}
function eventName(N, e) {
  switch (e.type) {
    case 'lineParted':
      return `${N.name} parted${e.why === 'load' ? ' under load' : e.why === 'fire' ? ' (burnt through)' : ''}${e.danger ? ': the ends whip back' : ''}`;
    case 'lineCutFailed':
      return `the ${e.tool} does not cut the ${N.kindName}`;
    case 'clothTorn':
      return `${N.name} tears`;
    case 'clothCut':
      return `${N.name} cut`;
    case 'clothPinPulled':
      return `${N.name} pulled off its ${N.hung ?? 'line'}`;
    case 'clothOffSnag':
      return `${N.name} pulled free of what caught it`;
    case 'clothSnagged':
      return `${N.name} caught on ${e.on}`;
    case 'clothSlit':
      return `${N.name} slit by a ${e.tool === 'shard' ? 'shard' : 'blade'}`;
    case 'clothHoled':
      return `a round through ${N.name}`;
    default:
      return N.name;
  }
}

/** A round from `from` along unit d over maxT m through the world's nets: what it meets bitten (a rope's strands, a link, a hole in cloth). → how many hit. */
export function roundThroughLines(w, from, d, maxT, tool = 'round') {
  if (!w.lines?.length) return 0;
  const to = [from[0] + d[0] * maxT, from[1] + d[1] * maxT, from[2] + d[2] * maxT];
  let hits = 0;
  for (const N of w.lines) {
    // (its box first)
    const r = N.type === 'cloth' ? 0.015 : 0.006;
    if (N.type === 'soft') {
      // (a soft body: where it meets its skin, bitten there: a balloon bursts, a ball is holed: sim/softBodies.js)
      if (N.struck?.(N, from, to, d, tool)) hits++;
      continue;
    }
    if (N.type === 'cloth') {
      const H = clothHit(N, from, to);
      if (!H && N.mesh !== true) continue;
      const cut = cutAlong(N, from, to, tool, r);
      if (H) {
        // (its hole, in the cloth's own grid: render/ropes.js draws it there as the cloth moves)
        const holes = (N.holes ??= []);
        holes.push({ i: H.i + H.u, j: H.j + H.v, r: tool === 'round' ? 0.006 : 0.012 });
        const keep = (CLOTH_TIERS[w.lineTier] ?? CLOTH_TIERS.high).holes;
        while (holes.length > keep) holes.shift();
        // (and a twitch where it went through)
        const c = N.cols;
        for (const k of [H.i + H.j * c, H.i + 1 + H.j * c, H.i + (H.j + 1) * c, H.i + 1 + (H.j + 1) * c]) if (N.w0[k] > 0 && !N.pins.has(k)) for (let q = 0; q < 3; q++) N.px[k * 3 + q] -= d[q] * 0.004;
        N.version++;
        N.asleep = false;
        N.stir = STIR;
        N.events.push({ type: 'clothHoled', pos: H.pos });
      }
      hits += H || cut ? 1 : 0;
    } else {
      const c = (() => {
        for (let k = 0; k < N.nSeg; k++) if (!N.broken[k] && segSegDist(P3(N, k), P3(N, k + 1), from, to) < r + N.r) return k;
        return -1;
      })();
      if (c >= 0) {
        cutLine(N, c, tool);
        hits++;
      }
    }
  }
  return hits;
}

/**
 * A line hauled on (ENG-132: a ship's sheet by its sail's clew, a shroud by its mast, near the eye):
 * `length` m of `kind` laid straight, its standing end pinned, its hauled end carrying `mass` kg (what
 * it holds: the sail's clew) and pulled by pullLine. Its tension is the solver's; it parts where it is
 * weakest (its damage: chafe, a shot's nick; its heat) once the pull passes what is left of its
 * breaking load. → the net.
 */
export function haulLine({ kind = 'hemp', length = 4, mass = 40, points = 5, damp = 12 } = {}) {
  const K = LINE_KINDS[kind] ?? LINE_KINDS.hemp;
  const N = makeLine({ kind, from: [0, 0, 0], to: [length, 0, 0], seg: length / Math.max(1, points - 1), pins: [{ s: 0, at: [0, 0, 0] }], damp });
  addLoad(N, length, mass);
  N.force = new Float64Array(N.n * 3);
  N.pull = 0;
  N.kindK = K;
  return N;
}

/**
 * Pull a hauled line (haulLine) with F N along it for dt (the pull comes on over ~0.2 s, as a sail
 * fills: no blow of a load that is already there); wear: 0..1 of its strength gone on its weakest
 * segment. Steps it by the one solver (no gravity: the pull is all). Returns true once it has parted.
 */
export function pullLine(N, F, dt, wear = 0) {
  if (N.parted) return true;
  N.pull += (Math.max(0, F) - N.pull) * Math.min(1, dt / 0.2);
  const end = (N.n - 1) * 3;
  N.force[end] = N.pull;
  if (wear > 0) {
    const c = Math.floor(N.nSeg / 2);
    N.dmg[c] = Math.max(N.dmg[c], Math.min(0.95, wear));
  }
  stepNet(N, dt, { g: 0 });
  return !!N.parted;
}

/* ------------------------------------------------------------------ a cloth's own fire (ENG-133) */

/**
 * Fire on a cloth by its net (a sail in a rigging fire, an awning, a flag: cloth off the voxels,
 * where sim/cloth.js's voxel fire does not reach). Per point: its heat (N.fireHeat, 0 → 1: alight)
 * and how far it has burnt (N.flame, 0 → 1, 0 not alight). A burning point heats the points it is
 * joined to, flames running up the cloth (`up`: its own frame's up, or the net's rows: row 0 the
 * top) three times as fast as across, a third as fast down; the wind fans it. Its threads go where
 * both ends have burnt past half (part, why 'fire'): the cloth burns through; a piece let go burning
 * falls as a burning scrap (an event: { type: 'burningScrap', pos }), a fire where it lands.
 *   igniteNet(N, i)                    point i alight (a fire arrow's, the flames from under it)
 *   stepNetFire(N, dt, { rate, wind }) rate: the share of the cloth a second it burns at (the whole
 *                                      cloth in ~1/rate s), wind (m/s) fanning it → { burning, burnt }
 *   netBurnt(N)                        the share of its points burnt through
 */
export function igniteNet(N, i) {
  N.fireHeat ??= new Float32Array(N.n);
  N.flame ??= new Float32Array(N.n);
  if (i < 0 || i >= N.n || N.flame[i] > 0) return false;
  N.flame[i] = 1e-3;
  N.fireHeat[i] = 1;
  N.asleep = false;
  return true;
}

export function netBurnt(N) {
  if (!N.flame) return 0;
  let s = 0;
  for (let k = 0; k < N.n; k++) if (N.flame[k] >= 1) s++;
  return s / N.n;
}

export function stepNetFire(N, dt, { rate = 0.02, wind = 0 } = {}) {
  if (!N.flame || !(dt > 0)) return { burning: 0, burnt: netBurnt(N) };
  const F = N.flame, H = N.fireHeat;
  const cols = N.cols ?? 0;
  const fan = 1 + Math.min(2, Math.max(0, wind) / 8);
  // (a point's own burning, twice the rate; the flames' run to the next point, ~ a row's worth)
  const own = rate * 2 * fan * dt;
  const run = rate * Math.max(4, cols) * 0.6 * fan * dt;
  const adj = adjOf(N);
  let burning = 0;
  const lit = [];
  for (let k = 0; k < N.n; k++) {
    if (!(F[k] > 0) || F[k] >= 1) continue;
    burning++;
    F[k] = Math.min(1, F[k] + own);
    const rk = cols ? Math.floor(k / cols) : 0;
    for (let q = adj.at[k]; q < adj.at[k + 1]; q++) {
      const c = adj.c[q];
      if (N.broken[c]) continue;
      const j = N.a[c * 2] === k ? N.a[c * 2 + 1] : N.a[c * 2];
      if (F[j] > 0) continue;
      // (up the cloth: a lower row index; along it; down)
      const rj = cols ? Math.floor(j / cols) : 0;
      const dir = rj < rk ? 3 : rj > rk ? 0.3 : 1;
      H[j] += run * dir;
      if (H[j] >= 1) lit.push(j);
    }
  }
  for (const j of lit) if (!(F[j] > 0)) F[j] = 1e-3;
  // its threads burnt through: both ends past half
  let parted = 0;
  for (let c = 0; c < N.nc; c++) {
    if (N.broken[c] || N.flag[c] === 2) continue;
    const i = N.a[c * 2], j = N.a[c * 2 + 1];
    if (F[i] > 0.5 && F[j] > 0.5) {
      part(N, c, 'fire');
      parted++;
      // (a burning scrap let go: every sixteenth thread burnt through drops one)
      N._scrap = (N._scrap ?? 0) + 1;
      if (N._scrap % 16 === 1) N.events.push({ type: 'burningScrap', pos: [(N.x[i * 3] + N.x[j * 3]) / 2, (N.x[i * 3 + 1] + N.x[j * 3 + 1]) / 2, (N.x[i * 3 + 2] + N.x[j * 3 + 2]) / 2] });
    }
  }
  if (parted) N.version++;
  return { burning, burnt: netBurnt(N) };
}

/** A blast at p (E J, R m its reach): every net within pushed out from it, cloth shredded near, ropes frayed. */
export function blastLines(w, p, E, R) {
  for (const N of w.lines ?? []) {
    let any = false;
    for (let k = 0; k < N.n; k++) {
      if (N.w0[k] === 0) continue;
      const dx = N.x[k * 3] - p[0], dy = N.x[k * 3 + 1] - p[1], dz = N.x[k * 3 + 2] - p[2];
      const d = Math.hypot(dx, dy, dz);
      if (d > R * 2) continue;
      any = true;
      // (a push: the blast wind's impulse on it, as a speed)
      const v = Math.min(40, (Math.sqrt(E) / 30) / (1 + d * d));
      const f = v / 60 / (d || 1);
      N.px[k * 3] -= dx * f;
      N.px[k * 3 + 1] -= dy * f - 0.002;
      N.px[k * 3 + 2] -= dz * f;
    }
    if (!any) continue;
    N.asleep = false;
    N.stir = STIR;
    // close: cloth shredded, fibre frayed
    const near = R * 0.5;
    for (let c = 0; c < N.nc; c++) {
      if (N.broken[c] || N.flag[c] === 2) continue;
      const i = N.a[c * 2];
      const d = Math.hypot(N.x[i * 3] - p[0], N.x[i * 3 + 1] - p[1], N.x[i * 3 + 2] - p[2]);
      if (d < near) cutLine(N, c, N.type === 'cloth' ? 'blade' : 'blow', (1 - d / near) * (N.type === 'cloth' ? 1.2 : 1));
    }
  }
}

/* ------------------------------------------------------------------ readings */

/** A line's tension (N) at s m along it. */
export const tensionAt = (N, s) => N.T[Math.max(0, Math.min(N.nSeg - 1, Math.floor(s / N.seg)))];
/** Its greatest tension (N). */
export function maxTension(N) {
  let m = 0;
  for (let c = 0; c < (N.type === 'line' ? N.nSeg : N.nc); c++) if (N.T[c] > m) m = N.T[c];
  return m;
}
/** The point s m along a line now (between its points). */
export function lineAt(N, s, out = [0, 0, 0]) {
  const f = Math.max(0, Math.min(N.n - 1, s / N.seg));
  const k = Math.min(N.n - 2, Math.floor(f)), t = f - k;
  for (let q = 0; q < 3; q++) out[q] = N.x[k * 3 + q] + (N.x[(k + 1) * 3 + q] - N.x[k * 3 + q]) * t;
  return out;
}
/** Its length now (m), stretched as it is: the sum of its unbroken segments. */
export function lengthNow(N) {
  let L = 0;
  for (let c = 0; c < N.nSeg; c++) {
    const i = N.a[c * 2] * 3, j = N.a[c * 2 + 1] * 3;
    L += Math.hypot(N.x[j] - N.x[i], N.x[j + 1] - N.x[i + 1], N.x[j + 2] - N.x[i + 2]);
  }
  return L;
}
/** The pieces of a line between its breaks: [[k0, k1], ...] (point index ranges). */
export function piecesOf(N) {
  const out = [];
  let k0 = 0;
  for (let c = 0; c < N.nSeg; c++)
    if (N.broken[c]) {
      out.push([k0, c]);
      k0 = c + 1;
    }
  out.push([k0, N.n - 1]);
  return out;
}

/**
 * Throw the free part of a line (past point `from`: the anchored part stays) as a coil at p, moving
 * at vel (m/s): it falls and runs out by the simulation (a rope thrown down from a roof).
 */
export function throwCoil(N, from, p, vel = [0, 0, 0], dt = 1 / 60) {
  const k0 = Math.max(0, Math.min(N.n - 1, from));
  const R = 0.17, per = Math.max(4, Math.round((2 * Math.PI * R) / N.seg));
  for (let k = k0 + 1; k < N.n; k++) {
    const q = k - k0, a = (q / per) * 2 * Math.PI;
    const x = p[0] + Math.cos(a) * R, y = p[1] - Math.floor(q / per) * 0.012, z = p[2] + Math.sin(a) * R;
    N.x[k * 3] = x;
    N.x[k * 3 + 1] = y;
    N.x[k * 3 + 2] = z;
    // (the inner turns go first, the outer follow: each a little slower)
    const lag = 1 - 0.35 * (q / (N.n - k0));
    N.px[k * 3] = x - vel[0] * dt * lag;
    N.px[k * 3 + 1] = y - vel[1] * dt * lag;
    N.px[k * 3 + 2] = z - vel[2] * dt * lag;
  }
  N.asleep = false;
  N.still = 0;
}

/* ------------------------------------------------------------------ the static shapes */

/**
 * The catenary's parameter a (m) of a line of length L hung between two points `span` m apart
 * horizontally and h m apart in height (L > √(span² + h²)): solves √(L² − h²) = 2a·sinh(span/2a).
 */
export function catenaryParam(span, h, L) {
  const q = Math.sqrt(Math.max(1e-9, L * L - h * h));
  if (q <= span * (1 + 1e-9)) return Infinity; // (taut)
  let lo = 1e-4, hi = 1e7;
  for (let k = 0; k < 100; k++) {
    const a = Math.sqrt(lo * hi);
    if (2 * a * Math.sinh(span / (2 * a)) > q) lo = a;
    else hi = a;
  }
  return Math.sqrt(lo * hi);
}

/**
 * n + 1 points of a line of length L hanging from a to b (its exact catenary; taut: straight;
 * longer than the drop with a and b one over the other: down and back up). Gravity down -y.
 */
export function catenaryPoints(a, b, L, n = 16) {
  const dx = b[0] - a[0], dz = b[2] - a[2], h = b[1] - a[1];
  const span = Math.hypot(dx, dz);
  const out = [];
  const A = catenaryParam(Math.max(span, 1e-4), h, L);
  if (!Number.isFinite(A) || span < 1e-4) {
    if (span < 1e-4 && L > Math.abs(h)) {
      // (one over the other: a bight hanging down between them)
      const low = Math.min(a[1], b[1]) - (L - Math.abs(h)) / 2;
      for (let k = 0; k <= n; k++) {
        const t = k / n;
        const y = t < 0.5 ? a[1] + (low - a[1]) * (t * 2) : low + (b[1] - low) * ((t - 0.5) * 2);
        out.push([a[0], y, a[2]]);
      }
      return out;
    }
    for (let k = 0; k <= n; k++) out.push([a[0] + dx * (k / n), a[1] + h * (k / n), a[2] + dz * (k / n)]);
    return out;
  }
  // y = A cosh((x − x0)/A) + c through (0, 0) and (span, h)
  const x0 = span / 2 - A * Math.asinh(h / (2 * A * Math.sinh(span / (2 * A))));
  const c = -A * Math.cosh(-x0 / A);
  const ux = dx / span, uz = dz / span;
  for (let k = 0; k <= n; k++) {
    const s = (span * k) / n;
    const y = A * Math.cosh((s - x0) / A) + c;
    out.push([a[0] + ux * s, a[1] + y, a[2] + uz * s]);
  }
  return out;
}

/** The sag (m) of a span l (m) of a line weighing wl N/m under tension T (N): w·l²/(8T). */
export const sagOfTension = (wl, l, T) => (wl * l * l) / (8 * Math.max(T, 1e-6));
/** The sag (m) of a span l (m) with `slack` m more line than the span: √(3·l·slack/8). */
export const sagOfSlack = (l, slack) => Math.sqrt(Math.max(0, (3 * l * slack) / 8));

/**
 * n + 1 points from a to b sagging `sag` m at the middle (a parabola, 4·sag·t·(1 − t)) along dir
 * (default down: [0, −1, 0]); side: [dx, dy, dz] × sin(πt) more (a line blown aside).
 */
export function sagPoints(a, b, sag, n = 8, dir = null, side = null) {
  const out = [];
  for (let k = 0; k <= n; k++) out.push(sagAt(a, b, sag, k / n, dir, side));
  return out;
}
/** The point t (0..1) of the way from a to b on a line sagging `sag` m at the middle (sagPoints'). */
export function sagAt(a, b, sag, t, dir = null, side = null, out = [0, 0, 0]) {
  const D = dir ?? DOWN, s = 4 * sag * t * (1 - t), q = side ? Math.sin(Math.PI * t) : 0;
  for (let i = 0; i < 3; i++) out[i] = a[i] + (b[i] - a[i]) * t + D[i] * s + (side ? side[i] * q : 0);
  return out;
}
const DOWN = [0, -1, 0];

/**
 * An elastic catenary lying on the bottom (vehicles/ship/anchors.js catenary: an anchor's cable): horizontal distance X from the hawse to the anchor, the hawse's height h
 * over it, S cable out, w its weight a metre in water → { H (N, horizontal pull), s (m hanging),
 * T (N at the hawse), taut, lying (m on the bottom) }.
 */
export function elasticCatenary(X, h, S, w, EA) {
  h = Math.max(0.05, h);
  const straight = Math.hypot(X, h);
  if (S <= h) {
    // (shorter than the depth: up and down, the anchor hanging or being lifted)
    const st = Math.max(0, straight - S);
    const T = w * S + (EA / Math.max(1, S)) * st;
    return { H: X > 0 ? (T * X) / straight : 0, s: S, T, V: w * S + (EA / Math.max(1, S)) * st * (h / straight), taut: true, lying: 0 };
  }
  const xAt = (H) => {
    const a = H / w;
    const s = Math.min(S, Math.sqrt(h * h + 2 * h * a));
    return S - s + a * Math.asinh(s / a);
  };
  const Hmax = (w * (S * S - h * h)) / (2 * h);
  const xMax = xAt(Hmax);
  if (X >= xMax) {
    // every metre of it off the bottom: then it stretches
    const T0 = Math.hypot(Hmax, w * S);
    const ext = X - xMax;
    const k = EA / S;
    const H = Hmax + k * ext * (X / Math.max(straight, 1e-3));
    return { H, s: S, T: Math.hypot(H, w * S), V: w * S, taut: true, lying: 0, T0 };
  }
  if (X <= S - h) {
    // slack: most of it lies on the bottom, the rest hangs from the hawse nearly straight down
    const H = w * 0.02;
    return { H, s: h, T: Math.hypot(H, w * h), V: w * h, taut: false, lying: S - h };
  }
  let lo = 1e-3, hi = Hmax;
  for (let k = 0; k < 50; k++) {
    const m = Math.sqrt(lo * hi);
    if (xAt(m) < X) lo = m;
    else hi = m;
  }
  const H = Math.sqrt(lo * hi);
  const s = Math.min(S, Math.sqrt(h * h + 2 * h * (H / w)));
  return { H, s, T: Math.hypot(H, w * s), V: w * s, taut: false, lying: S - s };
}
