/**
 * Action and reaction (PLAN3 DC): every shot pushes back on what fired it, by the round's momentum.
 *
 * A round leaving the muzzle carries p = m·v; the powder gases leaving after it carry about their
 * mass times ~1500 m/s more (a rifle's gases a third of its recoil, a tank's nearly half). What
 * fired it takes the same momentum back (Newton's third law: I = m_b·v + m_c·v_gas, N·s):
 *
 *  - a rifle (ai/recoil.js freeRecoil): the gun runs back at I / M_gun into the shoulder; the
 *    arms and shoulder that hold it (m_hold by the hold: shouldered, at the hip, on a bipod) take
 *    it as a kick at I / (M_gun + m_hold); the man as a whole a nudge of I / (M_gun + 85 kg). The
 *    muzzle's rise is ai/recoil.js riseFor (the AI's climb and your view's kick, one number);
 *  - a heavy machine gun on a pintle (ai/mountedGuns.js): each round's I into the mount (the
 *    vehicle's body, physics/carCore.js / boatCore.js: an impulse at the gun, so it shakes and
 *    rocks), a share of it into the gunner's grips (his lean back, gunnerPush);
 *  - a tank (sim/tankDynamics.js fireGun): its 120 mm round (23 kg HE at 1050 m/s, 8.4 kg APFSDS
 *    at 1700 m/s, ~8 kg of propellant) gives 26–35 kN·s; the recoil system spreads it over the
 *    gun's run back, the hull takes all of it: it surges back on its tracks (I / 62 t, ~0.5 m/s,
 *    held by the brakes in a few cm), nods back on its torsion bars (the trunnions ~1 m over its
 *    centre of mass: Δω = I·h / J_pitch) and, the turret turned, rolls away from the shot
 *    (Δω = I·h·sin(turret) / J_roll); hullKick;
 *  - an artillery piece on its trail (trailRecoil): the barrel runs back on its recoil system,
 *    the piece slides back by what its spade does not hold (the momentum after the recoil's own
 *    travel, against the spade's grip in the ground), and its wheels hop.
 *
 *   roundImpulse({ m, v, charge })            N·s
 *   ROUND_MASS                                 the rounds' masses and charges (kg) by name (live: their munitions')
 *   pushVehicle(v, J, at)                      an impulse (N·s, world) at a point on a vehicle's body
 *   hullKick(c, I, dir)                        the tank's hull rocked by a shot along dir
 *   gunnerPush(man, I, share)                  a share of a mounted gun's kick into its gunner
 *   trailRecoil(piece, I)                      the artillery piece's run back and slide
 */
import { liveMunitions, onRemunition } from '../rig/munitions.js';
export const V_GAS = 1500; // m/s: the powder gases leaving the muzzle (the rule of thumb)

/**
 * The rounds' masses (kg: the projectile, with its sabot) and their propellant (kg): the tank's 120 mm and the mounted
 * and door guns' from their munitions (tank.rig.json, heli.rig.json: mass, charge; FEAT-206 WP-MUN). Live (WP-MUN2): the
 * Rig workbench's Munitions edit sets each again in place (rig/munitions.js onRemunition).
 */
const RECOIL_RIGS = ['tank#tank', 'heli#heli'];
const ARTILLERY_RIG = 'artillery#artillery';
function roundMasses() {
  return {
    ...Object.fromEntries(
      RECOIL_RIGS.flatMap((r) => Object.entries(liveMunitions(r))).filter(([, M]) => M.charge != null).map(([k, M]) => [k, { m: M.mass, charge: M.charge }]),
    ),
    // the artillery (ai/artillery.js): a 120 mm mortar bomb, a 155 mm shell (artillery.rig.json's munitions, FEAT-243)
    ...Object.fromEntries(
      [['mortars', 'mortar'], ['howitzers', 'howitzer']].map(([k, id]) => [k, ((M) => ({ m: M.mass, charge: M.charge, v: M.v0 }))(liveMunitions(ARTILLERY_RIG)[id])]),
    ),
  };
}
export const ROUND_MASS = roundMasses();
const remass = () => {
  const next = roundMasses();
  for (const k of Object.keys(ROUND_MASS)) if (!(k in next)) delete ROUND_MASS[k];
  for (const [k, v] of Object.entries(next)) (ROUND_MASS[k] ? Object.assign(ROUND_MASS[k], v) : (ROUND_MASS[k] = v));
};
for (const r of [...RECOIL_RIGS, ARTILLERY_RIG]) onRemunition(r, remass);

/** One round's momentum and its gases': I (N·s) = m·v + charge·V_GAS. */
export const roundImpulse = ({ m = 0, v = 0, charge = 0 }) => m * v + charge * V_GAS;

/** A vehicle's mass (kg) as its body has it. */
const massOf = (v) => (v?.core?.body?.invMass ? 1 / v.core.body.invMass : v?.mass ?? v?.spec?.mass ?? 1500);

/**
 * An impulse J (N·s, world) at a point `at` (world) on a vehicle: its rigid body (a car's, a boat's:
 * physics/body.js applyImpulse: it moves and turns), else its velocity (the old models). Returns
 * the change of its speed (m/s).
 */
export function pushVehicle(v, J, at = null) {
  const B = v?.core?.body;
  if (B && B.invMass) {
    B.applyImpulse(J, at);
    return Math.hypot(J[0], J[1], J[2]) * B.invMass;
  }
  const m = massOf(v);
  if (Number.isFinite(v?.vx)) v.vx += J[0] / m;
  if (Number.isFinite(v?.vz)) v.vz += J[2] / m;
  // (the old models: a kick of their body on its springs, drawn: c.pitchS / c.rollS)
  v.kickV = (v.kickV ?? 0) + Math.hypot(J[0], J[2]) / m;
  return Math.hypot(J[0], J[1], J[2]) / m;
}

/** The tank's hull: its moments of inertia (kg·m²: a box of its mass), the trunnions over its centre of mass (m). */
export function hullInertia(m, L, W, H) {
  return { pitch: (m * (L * L + H * H)) / 12, roll: (m * (W * W + H * H)) / 12 };
}
export const TRUNNION_OVER_CG = 1.0;

/**
 * The tank's hull rocked by a shot of impulse I (N·s) along the gun (world dir; c.td.turret the
 * turret's angle on the hull): its surge back on its tracks (c.vx, c.vz), its nod (c.td.rockV,
 * rad/s, about its pitch axis) and its roll (c.td.rollV). Returns { surge (m/s), pitchRate,
 * rollRate (rad/s) }.
 */
export function hullKick(c, I, dir, mass = 62000, dims = { L: 7.7, W: 3.7, H: 2.5 }) {
  const T = c.td;
  const J = hullInertia(mass, dims.L, dims.W, dims.H);
  const horiz = Math.hypot(dir[0], dir[2]);
  // the horizontal push at the trunnions: along the hull (cos turret) it nods it, across (sin) it rolls it
  const along = horiz * Math.cos(T.turret ?? 0), across = horiz * Math.sin(T.turret ?? 0);
  const pitchRate = (I * along * TRUNNION_OVER_CG) / J.pitch;
  const rollRate = (I * across * TRUNNION_OVER_CG) / J.roll;
  T.rockV = (T.rockV ?? 0) + pitchRate;
  T.rollV = (T.rollV ?? 0) + rollRate;
  // the surge: the whole hull pushed back along the shot (the tracks and brakes take it out)
  const surge = I / mass;
  if (Number.isFinite(c.vx)) {
    c.vx -= dir[0] * surge;
    c.vz -= dir[2] * surge;
  }
  T.kick = { I, surge, pitchRate, rollRate, t: c.t ?? 0 };
  return { surge, pitchRate, rollRate };
}

/**
 * A share of a mounted gun's round (I, N·s) into its gunner's grips: his lean back (man.recoilLean,
 * rad, eased back by the step: stepGunnerPush) and the push (man.recoilPush, m/s of his upper body).
 */
export function gunnerPush(man, I, share = 0.3) {
  if (!man) return 0;
  const J = I * share;
  // (his upper body and arms, ~35 kg, take it; he leans into it)
  const dv = J / 35;
  man.recoilPush = (man.recoilPush ?? 0) + dv;
  man.recoilLean = Math.min(0.25, (man.recoilLean ?? 0) + dv * 0.12);
  return dv;
}
/** The gunner's lean back eases off (he leans into the gun again). */
export function stepGunnerPush(man, dt) {
  if (!man?.recoilLean && !man?.recoilPush) return;
  man.recoilLean *= Math.exp(-dt / 0.25);
  man.recoilPush *= Math.exp(-dt / 0.08);
  if (man.recoilLean < 1e-4) man.recoilLean = 0;
  if (man.recoilPush < 1e-4) man.recoilPush = 0;
}

/**
 * An artillery piece fires a round of impulse I (N·s): the barrel (piece.recoilMass, kg) runs back
 * at I / m_r, braked over its recoil length (piece.stroke, m); what the brake passes into the
 * carriage over its stroke (the recoil force F = m_r v² / 2s) the spade holds up to its grip
 * (piece.spadeGrip, N: the ground's); past it the piece slides back. Returns { runBack (m/s),
 * force (N), slide (m), hop (m/s up at the wheels) } and adds the slide to piece.slid.
 */
export function trailRecoil(piece, I) {
  const mr = piece.recoilMass ?? 2500, M = piece.mass ?? 6000, s = piece.stroke ?? 1.1;
  const vr = I / mr;
  const F = (mr * vr * vr) / (2 * s);
  const grip = piece.spadeGrip ?? 1.5e5;
  // the momentum the spade does not hold over the stroke's time slides the whole piece back
  const tStroke = (2 * s) / Math.max(0.1, vr);
  const excess = Math.max(0, F - grip) * tStroke;
  const vSlide = excess / M;
  const slide = (vSlide * vSlide) / (2 * 9.81 * 0.6); // (it slides to a stop on its spade and wheels: μ ≈ 0.6)
  piece.slid = (piece.slid ?? 0) + slide;
  piece.runBack = vr;
  // the trail's spade a lever: the force over the trunnions' height lifts the wheels a little
  const hop = Math.min(1.5, (F * (piece.trunnionH ?? 1.2)) / (M * 9.81 * (piece.trail ?? 4)) - 0.5);
  return { runBack: vr, force: F, slide, hop: Math.max(0, hop), tStroke };
}
