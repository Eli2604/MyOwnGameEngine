/**
 * The physics behind the sounds (no Web Audio here: pure numbers, tested in Node). Every sound
 * the SoundScape (audio/sound.js) makes takes its parameters from these, fed with the physical
 * state of its source, instead of hand-set constants:
 *
 *  - struck solids, modal synthesis: modes(material, size, shape) → the ringing partials of a
 *    struck body: frequencies from the material's stiffness and density (c = √(E/ρ)) and the
 *    body's size and shape (flexural f ∝ c·t/L², longitudinal f = c/2L), each decaying with the
 *    material's loss factor (τ = 1/(π f η)). contact() is Hertz contact between the two bodies:
 *    the contact time (hard on hard: tens of µs, a bright click; flesh on soil: tens of ms, a
 *    thud) sets how high the modes are excited. impactSound() puts them together for an impact
 *    of a given energy (sim/impact.js): the level (dB = 10·log10 of the radiated energy), the
 *    partials, the contact noise, bubbles for a splash, shards for glass, a ground boom for a
 *    very big one (a dragon landing, a jet crash).
 *  - flows: filtered turbulence noise. fireRoar() (combustion noise: its power ∝ the heat
 *    release, its spectrum lower the bigger the flame, puffing at 1.5/√D Hz), jetEngine() and
 *    decompression() (Lighthill's V⁸ law), windNoise() (Aeolian tones, Strouhal 0.2),
 *    wingBeat(), steamHiss().
 *  - bubbles: minnaert() (a bubble of radius r rings at 3.28/r Hz in water): splashes, rain on
 *    water, a waterfall.
 *  - pulse trains: crackle() (the pops of a burning fuel: steam and pyrolysis gas bursting out
 *    of it; how often from its moisture, resin and grain size), metalTick() (thermal expansion).
 *  - propagation: propagate() (inverse-square spreading, air absorption of the highs, the speed
 *    of sound delay, muffling through walls and under water).
 *  - CPU: aggregate() merges distant sources into few voices; lodFor() by distance.
 *
 * Levels are sound energy / power levels in dB re 1 pW (1e-12 W or J); gainOf() maps them to
 * a Web Audio gain (a compressed curve: +40 dB is ×10 in amplitude, so a dragon landing is
 * louder than a punch without the punch vanishing).
 */
import { mechanics } from '../sim/materials.js';

export const C_AIR = 343; // m/s
export const C_WATER = 1480;
export const RHO_AIR = 1.2;
export const P_ATM = 101325;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const mat = (m) => (m && typeof m === 'object' ? m : mechanics(m ?? 'soil'));

/** dB re 1 pW (or pJ) of an acoustic power (W) or energy (J). */
export const dbOf = (w) => 10 * Math.log10(Math.max(w, 1e-12) / 1e-12);
/** The Web Audio gain for a level (dB): 0 dB at `ref`, ×10 every 40 dB, at most `max`. */
export const gainOf = (db, ref = 125, max = 3) => clamp(10 ** ((db - ref) / 40), 0, max);

/* ---------------- struck solids: modal synthesis ---------------- */

/** Mode frequency ratios of each shape class (free-free bar; plate; shell: a drum, a bell; block; ...). */
export const MODE_RATIOS = {
  bar: [1, 2.756, 5.404, 8.933],
  plate: [1, 1.59, 2.14, 2.65, 3.16],
  shell: [1, 1.51, 2.0, 2.47, 3.01, 3.98],
  block: [1, 1.73, 2.0, 2.45],
  soft: [1, 1.62],
  granular: [1, 1.9],
  liquid: [1],
};
/** Thickness (or radius of gyration) as a fraction of the size, per shape: thin things ring low. */
const THICK = { bar: 0.08, plate: 0.03, shell: 0.012 };
const FLEX = { bar: 1.028, plate: 0.9, shell: 1.2 };

/** The speed of sound in a material (m/s): √(E/ρ). */
export const soundSpeed = (m) => {
  const M = mat(m);
  return Math.sqrt(M.E / M.density);
};

/**
 * The ringing modes of a body of material `m`, size L (m), shape (default: the material's own):
 * { f: Hz[], tau: s[], amp: [] }. Flexural shapes (bar, plate, shell): f₁ = k·c·t/L² with t the
 * thickness (a fraction of L); solid ones (block, soft, granular): f₁ = c/2L. Higher modes at the
 * shape's ratios, each ringing τ = 1/(π f η), weaker the higher.
 */
export function modes(m, size = 0.5, shape, thick, damp = 0) {
  const M = mat(m);
  const sh = shape ?? M.shape;
  const L = Math.max(0.005, size);
  const c = soundSpeed(M);
  // (thick: the thickness as a share of the size, when it is known: a sword's blade 5 mm over 0.84 m)
  const t = thick ?? THICK[sh];
  let f1;
  if (sh === 'liquid') f1 = minnaert(clamp(0.004 * Math.sqrt(L / 0.3), 0.0008, 0.02));
  else if (FLEX[sh]) f1 = (FLEX[sh] * c * t * L) / (L * L);
  else f1 = c / (2 * L);
  const R = MODE_RATIOS[sh] ?? MODE_RATIOS.block;
  const f = [], tau = [], amp = [];
  // (damp: loss added by what touches it: a hot work piece lying on an anvil, a hand on a bell)
  const eta = M.eta + Math.max(0, damp);
  R.forEach((r, n) => {
    const fn = f1 * r;
    if (fn > 18000) return;
    f.push(fn);
    tau.push(clamp(1 / (Math.PI * Math.max(fn, 1) * eta), 0.003, 8));
    amp.push(1 / Math.sqrt(n + 1));
  });
  return { f, tau, amp, f1, shape: sh };
}

/**
 * A material as it is at T °C. Metals soften as they heat: the stiffness falls (E roughly
 * linearly towards the melting point: steel 200 GPa cold, ~120 GPa at forging heat), the internal
 * damping climbs steeply above ~400 °C (grain-boundary relaxation: hot steel does not ring, it
 * thuds), and the surface yields (hardness falls), so a blow on it is a longer, plastic contact
 * (Econtact: the stiffness the contact sees, the yield included). Non-metals are returned as
 * they are (their own changes with heat are not modelled here).
 */
export function atTemperature(m, T = 20) {
  const M = mat(m);
  const Tm = M.name && MELT[M.name];
  if (!Tm || !(T > 100)) return M;
  const x = clamp(T / Tm, 0, 0.98);
  const hot = clamp((T - 400) / (Tm - 400), 0, 1);
  const soft = clamp((T - 300) / (Tm - 300), 0, 1);
  const E = M.E * (1 - 0.5 * x);
  const hardness = M.hardness * (1 - 0.8 * soft);
  return { ...M, E, eta: M.eta + 0.08 * hot * hot, hardness, Econtact: E * (0.03 + 0.97 * (1 - soft) ** 3), T };
}
/** Melting points (°C) of the metals whose stiffness and damping change with heat (atTemperature). */
const MELT = { steel: 1450, deckSteel: 1450, steelProfile: 1450, cable: 1450, aluminium: 660, copper: 1085, brass: 930 };

/**
 * Hertz contact between bodies of materials a and b: the effective mass (kg), the closing speed
 * (m/s) and the radius of the contact (m). Returns { tc (s), cutoff (Hz, ~1/tc: how bright),
 * e (coefficient of restitution), Estar (Pa) }.
 */
export function contact(a, b, { mass = 1, speed = 1, radius = 0.05 } = {}) {
  const A = mat(a), B = mat(b);
  // (a hot metal yields under the blow: the contact sees less than its elastic stiffness)
  const Estar = 1 / ((1 - A.nu ** 2) / (A.Econtact ?? A.E) + (1 - B.nu ** 2) / (B.Econtact ?? B.E));
  const v = Math.max(0.01, speed);
  const tc = clamp(2.87 * ((mass * mass) / (Math.max(0.002, radius) * Estar * Estar * v)) ** 0.2, 4e-5, 0.4);
  const e = clamp(0.1 + 0.8 * Math.sqrt(A.hardness * B.hardness) * (1 - (A.eta + B.eta) / 2), 0.02, 0.95);
  return { tc, cutoff: clamp(1 / tc, 25, 16000), e, Estar };
}

/** A mode at f excited by a half-sine contact of duration tc: how strongly (1 below ~1/2tc, falling above). */
const excite = (f, tc) => 1 / (1 + (2 * f * tc) ** 2);

/**
 * The sound of an impact (sim/impact.js computes the physics). o: { materials: [striker, struck],
 * energy (J), mass (kg, effective), speed (m/s), radius (contact, m), size (the struck body, m),
 * sizeA (the striker, m), footprint (m: what moves the ground, for the boom), and optionally
 * temps: [°C, °C] (hot metal: softer, duller: atTemperature), shapes: [striker's, struck's],
 * thick: [t/L, t/L] (thickness shares when known), damp: [η, η] (loss added by what touches them) }.
 * Returns { db, gain, contact, partials: [{ f, tau, amp }], noise: { amp, cutoff, dur }, bubbles,
 * shards, boom, dur }.
 */
export function impactSound(o) {
  const [a, b] = o.materials ?? ['flesh', 'soil'];
  const A0 = mat(a), B0 = mat(b);
  const A = o.temps ? atTemperature(A0, o.temps[0]) : A0;
  const B = o.temps ? atTemperature(B0, o.temps[1]) : B0;
  const E = Math.max(1e-6, o.energy ?? 0.5 * (o.mass ?? 1) * (o.speed ?? 1) ** 2);
  // (a blow into soft hot metal goes into shaping it, not into sound)
  const plastic = o.temps ? (0.2 + 0.8 * (A.hardness * B.hardness) / Math.max(1e-6, A0.hardness * B0.hardness)) : 1;
  const rad = ((A.radiation + B.radiation) / 2) * plastic;
  const db = dbOf(E * rad);
  const gain = gainOf(db);
  const ct = contact(A, B, { mass: o.mass ?? 1, speed: o.speed ?? 1, radius: o.radius ?? 0.05 });
  const partials = [];
  const add = (M, size, w, k) => {
    const md = modes(M, size, o.shapes?.[k], o.thick?.[k], o.damp?.[k] ?? 0);
    if (md.shape === 'liquid' || md.shape === 'granular') return;
    md.f.forEach((f, i) => {
      const amp = w * md.amp[i] * excite(f, ct.tc);
      if (amp > 0.01) partials.push({ f, tau: md.tau[i], amp });
    });
  };
  add(B, o.size ?? 0.5, 1, 1);
  add(A, o.sizeA ?? 0.2, 0.6, 0);
  partials.sort((x, y) => y.amp - x.amp);
  partials.length = Math.min(partials.length, 8);
  // the contact itself: a noise burst as long as the contact, as bright as it is short; soft and
  // loose things (flesh, soil, sand) are mostly this, a thud with a hiss of grains
  const dull = A.shape === 'soft' || B.shape === 'soft' || B.shape === 'granular' || B.shape === 'liquid';
  const noise = { amp: dull ? 1 : 0.35, cutoff: ct.cutoff * (B.shape === 'granular' ? 3 : 1.5), dur: clamp(ct.tc * 4 + (B.shape === 'granular' ? 0.12 : 0.02), 0.01, 0.6) };
  // a splash: bubbles (Minnaert), more and bigger with the energy
  let bubbles = null;
  if (A.shape === 'liquid' || B.shape === 'liquid') {
    const n = Math.round(clamp(3 * Math.log10(1 + E), 1, 30));
    const r = clamp(0.0015 * (1 + Math.log10(1 + E) * 0.5), 0.001, 0.02);
    bubbles = { n, r, f: minnaert(r), spread: clamp(0.05 + Math.log10(1 + E) * 0.15, 0.05, 1.5) };
  }
  // glass, ceramic, ice: hit hard enough it shatters: shards, each a small high ringing piece
  let shards = null;
  const brittle = B.brittle ? B : A.brittle ? A : null;
  if (brittle && E > 4 + brittle.strength / 2e7) {
    const n = Math.round(clamp(2 * Math.log2(1 + E / 4), 2, 24));
    shards = { n, f: modes(brittle, 0.04).f1, tau: modes(brittle, 0.04).tau[0], spread: clamp(0.15 + Math.log10(1 + E) * 0.12, 0.15, 1.2) };
  }
  // the ground boom of a very big impact: the ground under it moving as one, ~ c/(2·footprint)
  let boom = null;
  if (E > 1e4) {
    const G = B.shape === 'granular' || B.shape === 'block' ? B : mechanics('soil');
    const fp = o.footprint ?? Math.max(0.5, Math.cbrt(E / 2e4));
    boom = { f: clamp(soundSpeed(G) / (2 * fp), 16, 80), amp: clamp(Math.log10(E / 1e4) * 0.6 + 0.3, 0.3, 2.5), dur: clamp(0.4 + Math.log10(E / 1e4) * 0.5, 0.4, 3) };
  }
  const ring = partials.length ? Math.max(...partials.map((p) => p.tau)) : 0;
  return { db, gain, contact: ct, partials, noise, bubbles, shards, boom, dur: Math.min(8, Math.max(noise.dur, ring * 3, boom?.dur ?? 0)) };
}

/** The resonance of a gas bubble of radius r (m) in water (Minnaert): ≈ 3.28 / r Hz. */
export function minnaert(r, P = P_ATM, rho = 1000, gamma = 1.4) {
  return Math.sqrt((3 * gamma * P) / rho) / (2 * Math.PI * Math.max(1e-5, r));
}

/* ---------------- flows: turbulence noise ---------------- */

/** Heskestad's mean flame height (m) for a fire of Q W and diameter D m. */
export const flameHeight = (Q, D) => Math.max(0, 0.235 * Math.max(0, Q / 1000) ** 0.4 - 1.02 * D);
/** The diameter (m) of a fire of Q W at a typical ~400 kW/m² over its burning area. */
export const fireDiameter = (Q) => Math.max(0.03, Math.sqrt((4 * Math.max(0, Q)) / (Math.PI * 4e5)));

/**
 * The roar of a fire: { db (sound power), gain, peak (Hz), cutoff (Hz), flicker (Hz), height (m) }.
 * Turbulent combustion noise radiates a small fixed fraction of the heat release (thermoacoustic
 * efficiency ~2e-6), more in wind (more turbulence). Its spectrum peaks lower the bigger the
 * flame (~160/√D Hz: a big fire rumbles, a small one hisses), and the flame puffs at 1.5/√D Hz.
 */
export function fireRoar({ hrr = 0, diameter, wind = 0 } = {}) {
  const D = diameter ?? fireDiameter(hrr);
  const P = 2e-6 * Math.max(0, hrr) * (1 + 0.12 * Math.max(0, wind));
  const db = dbOf(P);
  const peak = clamp((160 / Math.sqrt(Math.max(0.03, D))) * (1 + 0.04 * Math.max(0, wind)), 35, 1400);
  return { db, gain: hrr > 0 ? gainOf(db, 122, 2) : 0, peak, cutoff: clamp(peak * 4, 150, 6000), flicker: clamp(1.5 / Math.sqrt(Math.max(0.03, D)), 0.3, 9), height: flameHeight(hrr, D), power: P };
}

/**
 * The pops of burning fuel: steam and pyrolysis gas bursting out of it. o: { material, moisture
 * (kg/kg), count (burning pieces / voxels), temp }. Returns { rate (pops/s), amp (each, 0..1),
 * band (Hz), kind ('crackle' | 'hiss' | 'flutter' | 'smoulder' | 'whoosh'), hiss (0..1) }.
 * The rate rises with the moisture (more steam pockets bursting) up to ~20 %, then falls (too wet:
 * it steams and smoulders); resin pops (pine > oak); fine fuel (grass, needles) crackles fast and
 * small, logs seldom and loud.
 */
export function crackle({ material = 'wood', moisture = 0.1, count = 1, temp = 600 } = {}) {
  const M = mat(material);
  const ms = 0.2;
  const g = (moisture / ms) * Math.exp(1 - moisture / ms);
  const grain = Math.max(0.0008, M.grain);
  const kind = M.burnSound;
  const per = (kind === 'smoulder' ? 0.2 : kind === 'whoosh' ? 0.1 : 1) * M.pop * (0.25 + g) * Math.sqrt(0.004 / grain) * 1.2;
  const hot = clamp((temp - 250) / 400, 0.2, 1.2);
  const rate = clamp(per * Math.sqrt(Math.max(0, count)) * 6 * hot, 0, 400);
  return {
    rate,
    amp: clamp(0.25 * Math.sqrt(grain / 0.01) * (0.5 + M.pop), 0.03, 1),
    band: clamp(2200 * Math.sqrt(0.05 / grain), 900, 9000),
    kind,
    hiss: kind === 'hiss' || kind === 'whoosh' ? clamp(0.2 + 0.1 * Math.log10(1 + count), 0.2, 0.8) : 0,
  };
}

/** Water flashing to steam on a hot surface (kg/s): the hiss. { db, gain, band }. */
export function steamHiss(rate) {
  // the steam jets out of the boundary layer at ~20-40 m/s; ~1e-4 of its kinetic power is heard
  const P = 1e-4 * 0.5 * Math.max(0, rate) * 30 ** 2;
  const db = dbOf(P);
  return { db, gain: rate > 0 ? gainOf(db, 100, 1.5) : 0, band: clamp(3500 + 400 * Math.log10(1 + rate * 100), 3000, 7000) };
}

/** Metal heating or cooling at dTdt K/s (count voxels / pieces): ticks and pings from thermal strain. */
export function metalTick({ material = 'steel', dTdt = 0, count = 1, size = 0.3 } = {}) {
  const M = mat(material);
  const strainRate = M.alpha * Math.abs(dTdt);
  const md = modes(M, size);
  return { rate: clamp((strainRate / 2e-6) * Math.sqrt(Math.max(0, count)), 0, 25), f: md.f.slice(0, 3), tau: md.tau.slice(0, 3) };
}

/** Lighthill: the acoustic power (W) of a jet of velocity V (m/s), diameter D (m), density rho. */
export const lighthill = (V, D, rho = RHO_AIR) => 3e-5 * rho * V ** 8 * D * D / C_AIR ** 5;

/**
 * A jet engine from its thrust (N): the exhaust velocity from T = ρ A V² (a hot jet, lighter
 * with the afterburner), its noise by Lighthill (V⁸), peaking at Strouhal 0.2 V/D; the turbine
 * whine from the spool speed (∝ √thrust). { db, gain, V, peak, cutoff, whine }.
 */
export function jetEngine({ thrust = 0, afterburner = false, nozzle = 0.8, maxThrust = 80e3 } = {}) {
  const A = Math.PI * (nozzle / 2) ** 2;
  const rho = afterburner ? 0.3 : 0.6;
  const V = Math.sqrt(Math.max(0, thrust) / (rho * A));
  const P = lighthill(V, nozzle, rho);
  const db = dbOf(P);
  const spool = Math.sqrt(clamp(thrust / maxThrust, 0, 1.6));
  return { db, gain: thrust > 0 ? gainOf(db, 150, 1.2) : 0, V, peak: clamp((0.2 * V) / nozzle, 20, 2000), cutoff: clamp((1.2 * V) / nozzle, 200, 9000), whine: 180 + 1600 * spool };
}

/** A gas or air jet out of a hole (dP Pa across it, hole area m²): the hiss / whistle. */
export function decompression({ dP = P_ATM, area = 0.01 } = {}) {
  const V = Math.min(C_AIR, Math.sqrt((2 * Math.max(0, dP)) / RHO_AIR));
  const d = Math.sqrt(Math.max(1e-6, area));
  const db = dbOf(lighthill(V, d));
  return { db, gain: gainOf(db, 120, 1.6), V, whistle: clamp((0.2 * V) / d, 200, 9000), cutoff: clamp((2 * V) / d, 400, 12000) };
}

/** Wind at speed v (m/s): the rush (dipole noise ∝ v⁶) and the Aeolian tone of twigs, wires (0.2 v/d). */
export function windNoise(v, d = 0.01) {
  const s = Math.max(0, v);
  const db = 60 * Math.log10(Math.max(0.1, s)) + 40;
  return { db, gain: s > 0.3 ? gainOf(db, 125, 0.8) : 0, tone: clamp((0.2 * s) / d, 60, 4000), cutoff: clamp(150 + 60 * s, 150, 2500) };
}

/** A beat of a wing (area m², span m, flap Hz, stroke amplitude rad): the whoosh. */
export function wingBeat({ area = 40, span = 15, flapHz = 1, amplitude = 1 } = {}) {
  const v = 2 * amplitude * flapHz * span * 0.5; // the mean speed of the wing (half span out)
  const P = 1e-5 * 0.5 * RHO_AIR * area * v ** 3;
  const db = dbOf(P);
  return { db, gain: gainOf(db, 112, 1.4), v, peak: clamp((0.2 * v) / 0.01, 80, 1500), dur: clamp(0.5 / Math.max(0.2, flapHz), 0.12, 0.9) };
}

/** Rain at mm/h: drops a second per m² and the bubble each makes (~1 mm: Minnaert). */
export function rainSound(rate, onWater = false) {
  const r = Math.max(0, rate);
  const drops = r * 30; // per m² per s (~2 mm drops)
  const db = dbOf(1e-7 * drops * 10);
  return { db, gain: r > 0 ? gainOf(db, 95, 0.8) : 0, drops, bubble: minnaert(onWater ? 0.0012 : 0.003), cutoff: onWater ? 9000 : 5000 };
}

/** A gunshot from the cartridge's muzzle energy (J): the blast (~1 % heard), the supersonic crack. */
export function gunshot({ energy = 1700, velocity = 900 } = {}) {
  const db = dbOf(0.01 * energy);
  return { db, gain: gainOf(db, 120, 2), crack: velocity > C_AIR, cutoff: clamp(1200 + energy, 1500, 6000), boom: clamp(120 - energy / 100, 50, 120) };
}

/**
 * A round going past the listener (`from` → `end`, at `speed` m/s): where it passed nearest
 * (`at`, `dmin` m), and when, from the shot, the listener hears what:
 *  - supersonic: the crack (the round's shock wave, the Mach cone: it reaches the listener from
 *    where the round was when its cone swept over him, before the shot's own report arrives from
 *    the muzzle) at `tCrack`, its level falling slowly with the distance (an N-wave: ~d^−3/4);
 *  - subsonic: a whizz (the round's wake, Doppler-shifted, falling in pitch as it passes) at
 *    the time it passes, heard only close (a few metres).
 * `tReport`: the report from the muzzle. Null if it never came nearer than `maxD` m, or was
 * past the listener's side the shot came from (no crack heard behind the muzzle).
 */
export function bulletPass({ from, end, speed = 900, listener, maxD = 30 }) {
  const d = [end[0] - from[0], end[1] - from[1], end[2] - from[2]];
  const len = Math.hypot(d[0], d[1], d[2]);
  if (!(len > 0.5) || !listener) return null;
  for (let i = 0; i < 3; i++) d[i] /= len;
  const r = [listener[0] - from[0], listener[1] - from[1], listener[2] - from[2]];
  const along = r[0] * d[0] + r[1] * d[1] + r[2] * d[2];
  if (along < 1.5) return null; // behind the muzzle, or by it: the report, not the round
  const t = Math.min(len, along);
  const at = [from[0] + d[0] * t, from[1] + d[1] * t, from[2] + d[2] * t];
  const dmin = Math.hypot(listener[0] - at[0], listener[1] - at[1], listener[2] - at[2]);
  if (dmin > maxD || (along > len + 2 && dmin > 2)) return null; // (stopped short of him, not near where it hit)
  const tReport = Math.hypot(r[0], r[1], r[2]) / C_AIR;
  const supersonic = speed > C_AIR * 1.05;
  if (supersonic) {
    // the cone's half-angle θ (sin θ = c/v) trails the round: it sweeps over him when the round
    // is dmin / tan θ past the point nearest him
    const sinT = C_AIR / speed;
    const tanT = sinT / Math.sqrt(1 - sinT * sinT);
    const tCrack = (t + dmin / tanT) / speed;
    return { at, dmin, supersonic, tCrack: Math.min(tCrack, tReport), tReport, gain: Math.min(1.4, 1.2 * Math.pow(Math.max(0.5, dmin), -0.75)) };
  }
  if (dmin > 6) return null; // a subsonic round is heard only close by
  return { at, dmin, supersonic, tWhizz: t / speed, tReport, gain: Math.min(0.8, 0.6 / Math.max(0.5, dmin)) };
}


/**
 * A ricochet's whine as it goes past (PLAN3 BN): a tumbling, deformed round sings at a tone set
 * by its spin (fs ≈ 1.5–3.5 kHz, higher the faster it goes), shifted by the Doppler effect: f =
 * fs / (1 − v_r/c) as it comes (v_r: its speed towards the listener; clamped at 0.6 c, where a
 * supersonic round's tone is lost in its crack), falling through fs as it passes to fs / (1 +
 * v/c) going away. Returns null where it is too far off to hear (maxD), or { at (the point
 * nearest the listener), dmin, t0 (s after it left the face: the start of what is heard, the
 * sound's own delay included), dur, curve: [[t, f], ...] (s from t0, Hz), gain }.
 */
export function ricochetWhine({ from, end, speed = 500, listener, maxD = 40, fs = null }) {
  const d = [end[0] - from[0], end[1] - from[1], end[2] - from[2]];
  const len = Math.hypot(d[0], d[1], d[2]);
  if (!(len > 0.3) || !listener || !(speed > 1)) return null;
  for (let i = 0; i < 3; i++) d[i] /= len;
  const r = [listener[0] - from[0], listener[1] - from[1], listener[2] - from[2]];
  const along = r[0] * d[0] + r[1] * d[1] + r[2] * d[2];
  const t = clamp(along, 0, len);
  const at = [from[0] + d[0] * t, from[1] + d[1] * t, from[2] + d[2] * t];
  const dmin = Math.hypot(listener[0] - at[0], listener[1] - at[1], listener[2] - at[2]);
  if (dmin > maxD) return null;
  const f0 = fs ?? clamp(1200 + 3.2 * speed, 1500, 3800);
  // along its way (s = 0 .. len): the time it is there, and the tone heard from there (arriving later by the distance / c)
  const curve = [];
  const n = 10;
  let tFirst = Infinity, tLast = 0;
  for (let k = 0; k <= n; k++) {
    const s = (len * k) / n;
    const p = [from[0] + d[0] * s, from[1] + d[1] * s, from[2] + d[2] * s];
    const q = [listener[0] - p[0], listener[1] - p[1], listener[2] - p[2]];
    const dist = Math.hypot(q[0], q[1], q[2]) || 1e-3;
    const vr = (speed * (q[0] * d[0] + q[1] * d[1] + q[2] * d[2])) / dist; // towards the listener
    const f = f0 / (1 - clamp(vr / C_AIR, -0.6, 0.6));
    const ta = s / speed + dist / C_AIR;
    curve.push([ta, f, dist]);
    tFirst = Math.min(tFirst, ta);
    tLast = Math.max(tLast, ta);
  }
  curve.sort((a, b) => a[0] - b[0]);
  return {
    at,
    dmin,
    t0: tFirst,
    dur: Math.max(0.08, Math.min(1.2, tLast - tFirst)),
    curve: curve.map(([ta, f]) => [ta - tFirst, f]),
    gain: Math.min(0.9, 0.7 * Math.pow(Math.max(0.6, dmin), -0.8)),
  };
}

/**
 * What a round striking a stuff sounds like (PLAN3 BN; sim/ballistics.js classes), by its energy
 * and what it did: { ping (a ringing mode: f Hz, decay s, level), clang (a lower, inharmonic
 * mode), crack (a broadband snap: f, dur, level), thud (a dull low knock: f, dur, level),
 * patter (debris landing: count, level) }. Steel pings and clangs (a ricochet pings higher and
 * longer: the round only touched it), concrete and stone crack and patter, brick cracks duller,
 * wood thuds with the crack of its fibres, earth and sand thump, water plops, glass shatters.
 */
export function bulletStrike(cls, E = 1750, outcome = 'embed') {
  const k = Math.sqrt(Math.max(0, E) / 1750);
  const L = clamp(0.35 + 0.65 * k, 0.1, 1.4);
  const rc = outcome === 'ricochet';
  const S = { ping: null, clang: null, crack: null, thud: null, patter: 0, plop: null, shatter: false };
  switch (cls) {
    case 'steel':
      S.ping = { f: rc ? 3600 : 2700, decay: rc ? 0.55 : 0.35, level: 0.7 * L };
      S.clang = { f: rc ? 1150 : 780, decay: rc ? 0.25 : 0.4, level: (rc ? 0.3 : 0.6) * L };
      S.crack = { f: 6000, dur: 0.012, level: 0.5 * L };
      break;
    case 'metal':
      S.ping = { f: rc ? 2900 : 2100, decay: 0.2, level: 0.5 * L };
      S.clang = { f: 620, decay: 0.18, level: 0.45 * L };
      S.crack = { f: 5000, dur: 0.012, level: 0.4 * L };
      break;
    case 'concrete':
    case 'stone':
      S.crack = { f: rc ? 4200 : 3000, dur: 0.035, level: 0.8 * L };
      S.thud = { f: 220, dur: 0.06, level: 0.25 * L };
      S.patter = rc ? 2 : 6;
      if (rc) S.ping = { f: 3200, decay: 0.08, level: 0.2 * L };
      break;
    case 'brick':
      S.crack = { f: 2200, dur: 0.04, level: 0.7 * L };
      S.thud = { f: 180, dur: 0.07, level: 0.3 * L };
      S.patter = 5;
      break;
    case 'wood':
      S.thud = { f: 320, dur: 0.09, level: 0.75 * L };
      S.crack = { f: 1600, dur: 0.03, level: 0.45 * L };
      S.patter = outcome === 'penetrate' ? 3 : 1;
      break;
    case 'earth':
    case 'sand':
      S.thud = { f: 120, dur: 0.12, level: 0.55 * L };
      S.crack = { f: 900, dur: 0.05, level: 0.2 * L };
      S.patter = 4;
      break;
    case 'water':
      S.plop = { f: rc ? 900 : 600, dur: 0.12, level: 0.6 * L };
      S.patter = 6;
      break;
    case 'glass':
      S.crack = { f: 5200, dur: 0.02, level: 0.8 * L };
      S.shatter = true;
      break;
    default:
      S.thud = { f: 200, dur: 0.06, level: 0.4 * L };
  }
  return S;
}
/** An explosion of E J: its level and how low it is (a bigger charge, a longer pulse, a lower boom). */
export function explosion(E) {
  const db = dbOf(0.01 * Math.max(0, E));
  return { db, gain: gainOf(db, 140, 2.4), peak: clamp(60 * (1e6 / Math.max(1, E)) ** (1 / 3), 12, 200), dur: clamp(0.8 + Math.cbrt(E / 1e6), 0.8, 6) };
}

/* ---------------- propagation ---------------- */

/** Air absorption (dB/m) at f Hz (≈ ISO 9613-1, 20 °C, 50 % humidity). */
export const airAbsorption = (f) => 1e-6 * f + 2.2e-9 * f * f;

/**
 * From a source to the listener at distance d (m): { gain (amplitude: inverse-square intensity,
 * 1 at `ref`), delay (s: the speed of sound), cutoff (Hz: above it the air has taken more than
 * 3 dB), lossDb }. o: { occluded (a wall between: −15 dB, only the lows get through), underwater
 * (the listener under water and the source in the air: −20 dB, muffled), bothUnderwater }.
 */
export function propagate(d, o = {}) {
  const ref = o.ref ?? 1;
  const r = Math.max(ref, d);
  let gain = ref / r;
  const a = 2.2e-9, b = 1e-6, c = 3 / r;
  let cutoff = clamp((-b + Math.sqrt(b * b + 4 * a * c)) / (2 * a), 200, 20000);
  let delay = r / C_AIR;
  if (o.occluded) {
    gain *= 0.18;
    cutoff = Math.min(cutoff, 350);
  }
  if (o.bothUnderwater) {
    delay = r / C_WATER;
    cutoff = Math.min(cutoff, 4000);
  } else if (o.underwater) {
    gain *= 0.1;
    cutoff = Math.min(cutoff, 450);
  }
  return { gain, delay, cutoff, lossDb: -20 * Math.log10(Math.max(1e-9, gain)) };
}

/** Level of detail by distance: 'near' (everything), 'mid' (no small pops), 'far' (rumble only), 'off'. */
export function lodFor(d, loud = 1) {
  const k = Math.sqrt(Math.max(0.01, loud));
  return d < 15 * k ? 'near' : d < 60 * k ? 'mid' : d < 300 * k ? 'far' : 'off';
}

/**
 * Merge sources ({ pos, power, ...}) into at most `max` voices for the listener at `lp`: the loudest
 * (power / d²) stay their own, the rest become one voice at their power-weighted middle with their
 * summed power (and `members`). Keeps CPU bounded with any number of fires.
 */
export function aggregate(sources, lp, max = 3) {
  const s = sources
    .map((x) => ({ ...x, heard: x.power / Math.max(1, (x.pos[0] - lp[0]) ** 2 + (x.pos[1] - lp[1]) ** 2 + (x.pos[2] - lp[2]) ** 2) }))
    .sort((a, b) => b.heard - a.heard);
  if (s.length <= max) return s.map((x) => ({ ...x, members: 1 }));
  const keep = s.slice(0, max - 1).map((x) => ({ ...x, members: 1 }));
  const rest = s.slice(max - 1);
  const P = rest.reduce((a, x) => a + x.power, 0) || 1e-9;
  const pos = [0, 1, 2].map((c) => rest.reduce((a, x) => a + x.pos[c] * x.power, 0) / P);
  const merged = { ...rest[0], pos, power: P, members: rest.length, heard: rest.reduce((a, x) => a + x.heard, 0) };
  for (const k of ['hrr', 'count', 'steam', 'ticks']) if (rest[0][k] !== undefined) merged[k] = rest.reduce((a, x) => a + (x[k] ?? 0), 0);
  return [...keep, merged];
}

/* ---------------- plants pushed through (PLAN3 O: sim/undergrowth.js) ---------------- */

/**
 * Leaves rubbing past a body: many small plates scraping and flapping. The power of that
 * friction noise grows with the number moved and the cube of the speed (each leaf's flap ∝ v³),
 * so creeping through at 0.3 m/s is some 20 dB quieter than walking through at 1.4.
 * Returns { lw (power level, dB re 1 pW), dB (at 1 m), centre (Hz), gain }.
 */
export function leafRustle({ n = 0, speed = 0 } = {}) {
  const W = 9.6e-9 * Math.max(0, n) * Math.max(0, speed) ** 3;
  const lw = dbOf(W);
  return { lw, dB: lw - 11, centre: clamp(2600 + 900 * speed, 2600, 6000), gain: W > 1e-11 ? gainOf(lw, 100, 1.2) : 0 };
}

/**
 * A twig breaking (diameter d m, bent at `speed` m/s, its moisture): the strain energy a twig of
 * that size holds when it breaks (σ²/2E over the outer fibres of a piece ~15 d long), of which a
 * dry, brittle one radiates far more, in a few ms (a sharp crack), than a green, tough one, which
 * tears slowly (a soft creak). The pitch: the bending mode of the broken piece (0.56 c k / L²,
 * k = d/4) — the thinner and the drier, the higher. Returns { lw, dB (at 1 m), pitch (Hz), dur (s), dry }.
 */
export function twigSnap({ d = 0.005, speed = 1, moist = 0.15 } = {}) {
  const dry = clamp((0.45 - moist) / 0.35, 0, 1); // 1: dead and dry; 0: green and full of sap
  const sigma = 50e6 + 50e6 * dry, E = 7e9 + 3e9 * dry, rho = 900 - 400 * dry;
  const L = 15 * d;
  const U = ((sigma * sigma) / (2 * E)) * ((Math.PI * d * d) / 4) * L / 9;
  const eta = 1e-5 * 10 ** dry; // the share radiated (brittle cracks ring, green fibres tear)
  const dur = 0.06 - 0.055 * dry;
  const k = clamp(0.5 + speed / 1.5, 0.5, 2.5); // bent faster, it lets go more abruptly
  const lw = dbOf((eta * U * k) / dur);
  const pitch = clamp((0.56 * Math.sqrt(E / rho) * (d / 4)) / (L * L), 150, 9000);
  return { lw, dB: lw - 11, pitch, dur, dry, gain: gainOf(lw, 100, 1.5) };
}

/**
 * A branch springing back (its tip at v m/s, its twigs d m thick): the whoosh of air past it
 * (dipole noise ∝ v⁶ over its leaves) with the Aeolian tone of its twigs (0.2 v / d).
 */
export function branchSwish({ v = 1, d = 0.006, leaves = 20 } = {}) {
  const W = 2e-11 * Math.max(1, leaves) * Math.max(0, v) ** 6;
  const lw = dbOf(W);
  return { lw, dB: lw - 11, tone: clamp((0.2 * v) / d, 80, 5000), dur: 0.25, gain: W > 1e-11 ? gainOf(lw, 100, 1) : 0 };
}

/** A machete (steel) striking a stem d m thick at v m/s: the chop, a struck blade ringing (impactSound). */
export function macheteChop({ d = 0.02, v = 12, green = true } = {}) {
  const s = impactSound({ materials: ['steel', green ? 'twigs' : 'wood'], mass: 0.5, speed: v, energy: 0.5 * 0.5 * v * v * 0.04, size: Math.max(0.2, d * 10), sizeA: 0.45, radius: Math.max(0.005, d / 2) });
  return { ...s, dB: s.db - 11 };
}

/**
 * A wave breaking on a face (sim/waveSpray.js: its impact energy J, the spray thrown kg, its
 * run-up m): { boom, hiss, wash }. The boom: the slam and the air pocket it traps (~1 % of the
 * energy as sound, its pitch lower the bigger the wave: the pocket's Minnaert-like ring at ~R⁻¹,
 * 30–160 Hz); the hiss: the spray falling back and tearing (broadband, bright, as long as the drops
 * are up: ~2·√(2R/g)); the wash: the water running back down the face and off it (low, a few
 * seconds, from ~half a second on).
 */
export function waveImpactSound({ energy = 0, spray = 0, runup = 0 } = {}) {
  const E = Math.max(0, energy);
  const db = dbOf(0.01 * E);
  const air = runup > 0 ? 2 * Math.sqrt((2 * runup) / 9.81) : 0;
  const boom = { db, gain: gainOf(db, 150, 2.2), cutoff: clamp(220 / Math.cbrt(Math.max(1, E / 1e4)), 30, 220), dur: clamp(0.4 + 0.25 * Math.log10(1 + E / 1e3), 0.4, 2.2) };
  const hdb = spray > 0 ? dbOf(2e-4 * spray * Math.sqrt(2 * 9.81 * runup)) : 0;
  const hiss = { db: hdb, gain: spray > 0 ? gainOf(hdb, 125, 1.2) : 0, dur: clamp(air + 0.5, 0.5, 6), delay: clamp(0.1 * air, 0.05, 0.6), band: 5200 };
  const wdb = dbOf(0.003 * E);
  const wash = { db: wdb, gain: gainOf(wdb, 145, 1.4), dur: clamp(1 + 0.4 * Math.sqrt(runup), 1, 4), delay: clamp(0.3 + 0.35 * air, 0.3, 3), cutoff: 700 };
  return { boom, hiss, wash };
}

/**
 * A body going into (or out of) the sea (sim/cetaceans.js splashAt: a dolphin's leap, a whale's
 * breach; v m/s, L its length m, flat 2.5 coming down on its side): { boom, crash, hiss, bubbles }.
 * Its kinetic energy ½·m·v² (m ≈ 11·L³ kg) of which ~5·10⁻⁴ goes to sound. The boom: the slap and
 * the cavity of air it drags down collapsing, its pitch lower the bigger the body (~900·L^−0.8 Hz:
 * a dolphin's ~400 Hz thump, a whale's ~110 Hz whump), louder flat; the crash: the sheet tearing
 * (broadband round 1.5–2 kHz); the hiss: the drops falling back (bright, as long as they are up:
 * 2·v_up/g); the bubbles: ringing at their Minnaert frequency (3.26 / R Hz·m: 1–5 mm, 0.6–3 kHz).
 */
export function cetaceanSplashSound({ v = 5, L = 2.5, flat = 1 } = {}) {
  const m = 11.4 * L ** 3;
  const E = 0.5 * m * v * v * flat;
  const db = dbOf(5e-4 * E);
  const up = (1.2 + 0.42 * v) * (L > 5 ? 1.45 : 1);
  return {
    db,
    boom: { gain: gainOf(db, 138, 2), cutoff: clamp(900 * L ** -0.8 / Math.sqrt(flat), 45, 600), dur: clamp(0.2 + 0.07 * L * Math.sqrt(flat), 0.2, 1.6) },
    crash: { gain: gainOf(db - 4, 134, 1.6), band: clamp(2400 / L ** 0.25, 900, 2400), dur: clamp(0.25 + 0.04 * L * flat, 0.25, 1.2) },
    hiss: { gain: gainOf(db - 10, 128, 1.2), delay: clamp(0.4 * up / 9.81, 0.05, 0.6), dur: clamp((2 * up) / 9.81, 0.4, 2.5), band: 5200 },
    bubbles: { n: Math.round(clamp(4 + E / 2000, 4, 24)), fLo: 650, fHi: 3300, spread: clamp(0.3 + 0.05 * L, 0.3, 1.2) },
  };
}

/**
 * A dolphin's or a whale's blow (sim/cetaceans.js blowAt: L its length, h the column m): { out, in }.
 * The breath out: air forced through the blowhole (a dolphin's sharp chuff ~0.25 s round 1.4 kHz; a
 * whale's roaring whoosh ~1.5 s, lower, its lungs' 2000 L through a slit), the breath in after it,
 * quieter and higher.
 */
export function blowSound({ L = 2.5, h = 1 } = {}) {
  const big = L > 5;
  const db = 70 + 12 * Math.log10(L) + 3 * Math.log10(1 + h);
  return {
    db,
    out: { gain: gainOf(db, 80, 1.4), dur: big ? 1.5 : 0.25, band: big ? 700 : 1400, Q: big ? 0.5 : 0.9, low: big ? 260 : 0 },
    in: { gain: gainOf(db - 9, 80, 1), delay: big ? 1.8 : 0.45, dur: big ? 1.1 : 0.3, band: big ? 1300 : 2300 },
  };
}

/**
 * A hailstone striking (PLAN3 phase BQ; sim/hail.js): what is heard by what it strikes and its
 * energy E (J): { f (Hz, the band of the knock), dur (s), level, ring (a struck mode: { f, decay }
 * or null) }. Sheet metal (a car's roof, a tin roof) pings and drums; tiles and slates click;
 * glass tinks; wood knocks; turf, soil and leaves thud and rustle; water plops. A bigger stone
 * louder and lower (∝ E^0.3, the knock's band down by the stone's size).
 */
export function hailKnock(surface, E = 0.01, D = 0.01) {
  const L = clamp(0.12 * Math.pow(Math.max(1e-4, E), 0.3), 0.01, 1.2);
  const low = clamp(Math.pow(0.01 / Math.max(0.002, D), 0.35), 0.4, 1.6);
  switch (surface) {
    case 'metal':
      return { f: 3400 * low, dur: 0.03, level: L * 1.2, ring: { f: 1900 * low, decay: 0.12 + 0.1 * (1 - low * 0.5) } };
    case 'tiles':
      return { f: 2200 * low, dur: 0.025, level: L, ring: { f: 1400 * low, decay: 0.04 } };
    case 'glass':
      return { f: 5200 * low, dur: 0.02, level: L * 0.9, ring: { f: 3800 * low, decay: 0.09 } };
    case 'wood':
      return { f: 900 * low, dur: 0.035, level: L, ring: { f: 420 * low, decay: 0.05 } };
    case 'stone':
      return { f: 2600 * low, dur: 0.02, level: L * 0.8, ring: null };
    case 'water':
      return { f: 700 * low, dur: 0.06, level: L * 0.6, ring: { f: 900, decay: 0.05 } };
    case 'leaves':
      return { f: 4000, dur: 0.06, level: L * 0.5, ring: null };
    default:
      return { f: 450 * low, dur: 0.05, level: L * 0.7, ring: null };
  }
}

/** What surface a voxel material sounds as under hail (hailKnock's). */
export function hailSurface(name, density = 1000) {
  if (!name) return 'ground';
  if (name === 'glass') return 'glass';
  if (name === 'tiles' || name === 'shingles' || name === 'ceramic') return 'tiles';
  if (name === 'water') return 'water';
  if (name === 'leaves' || name === 'needles' || name === 'twigs') return 'leaves';
  if (density > 2600 && /steel|alumin|copper|brass|metal|cable/.test(name)) return 'metal';
  if (/pine|oak|wood|willow|bark|plank|deadWood/.test(name)) return 'wood';
  if (/concrete|stone|brick|basalt|rock|ashlar|plaster/.test(name)) return 'stone';
  return 'ground';
}
