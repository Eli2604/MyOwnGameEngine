import { emitSound, wallLoss } from '../ai/perception.js';
import { voiceOf, vocalState } from '../audio/voice.js';
import { groundMaterial } from './impact.js';
import { sandAt } from './sand.js';
import { dustAt as dustVolumeAt, DUST } from './groundDust.js';
import { simRandom } from './rng.js';
import { weatherWind } from './wind.js';

/**
 * The senses dulled (PLAN3 DF): a man blinded by a flash or by dust, deafened and made dizzy by a
 * close bang, coughing in a dust cloud. One state per man (`e.dulled`, made when something first
 * dulls him) and the same pure rules for you (player/walk.js keeps its own state and steps it with
 * `stepDulledState`):
 *
 *  - **A flash** (a flashbang; `flashAt`): who has it in sight is blinded for up to DULL.flash.blind
 *    s, by how he faces it (in front all of it, to the side DULL.flash.side, behind only what the
 *    room throws back) and how near it is; close and facing it he is also stunned a moment (the old
 *    flashbang's stunnedUntil, kept).
 *  - **A bang** (a grenade, a charge, a shell, a flashbang; `bangAt`): its level at his ears (the
 *    source's dB at 1 m, less 20 log10 d, less the walls between: ai/perception.js wallLoss) over
 *    DULL.bang.deafDb deafens him (a temporary threshold shift: his ears ring, he hears less for
 *    seconds to half a minute, the louder the longer); over DULL.bang.dizzyDb his balance goes too
 *    (the inner ear: he sways and stumbles, his aim wanders).
 *  - **Dust** (`dustAt`): a blast on sand, soil or ash throws up a cloud (`w.dustClouds`: growing,
 *    drifting with the wind, settling in ~DULL.dust.life s); a sandstorm is the blowing sand of
 *    sim/sand.js (its flux where he stands) or a gale over a sandy ground. In it his eyes fill with
 *    grit (`eyes`, cleared over seconds once out of it: goggles or a mask keep it out) and he coughs
 *    (heard: ai/perception.js 'cough', as tear gas makes them).
 *
 * What it does (`dulledK`, cached on the state each step for the AI's senses to read):
 *  - sightK: × his sight range (ai/perception.js senses: blinded, he sees a few metres at most);
 *  - hearK: × how far he hears (ai/perception.js senses: deafened, only what is close and loud);
 *  - aim: radians of error added to his shots (sim/simulation.js fire, ai/enemies.js fireAt; your
 *    own aim's wander: player/walk.js);
 *  - sway: radians his body and view sway by (dizzy: a slow, uneven roll), stumble (0..1: the
 *    chance a second he stumbles, the AI's step slowed, your view lurching).
 *
 *   flashAt(sim, p, o)        blind who sees it; → the men it reached
 *   bangAt(sim, p, dB, o)     deafen (and make dizzy) who is close; → the men it reached
 *   flashOn(st, d, view, now) / bangOn(st, earDb, now) / dustOn(st, k, dt, goggles)   the rules on one state
 *   earDb(dB1m, d, walls)     the level at his ears
 *   dustCloud(w, p, E, ground) a blast's cloud; dustAt(w, p) the dust (0..1) at a point
 *   stepDulledState(st, dt)   decay; → the factors (dulledK)
 *   stepDulled(sim, dt)       every man's: dust round him, his coughs, the decay; nothing without any of it
 */
export const DULL = {
  flash: { range: 14, blind: 5, side: 0.35, behind: 0.08, fade: 1.5 },
  bang: { deafDb: 140, deafPerDb: 0.6, deafMax: 30, dizzyDb: 158, dizzyPerDb: 0.6, dizzyMax: 10, fade: 3 },
  dust: { life: 14, grow: 2.2, eyesK: 1.6, clear: 3.5, cough: 0.25, coughEvery: [1.2, 3], storm: 9, gale: 11 },
  aim: { blind: 0.12, dizzy: 0.09, dust: 0.04, cough: 0.05 },
  /** How far a blinded man still makes things out (m), however far he could see. */
  blindSight: 3,
};
/** The grounds a blast throws dust up from (× the cloud's density). */
export const DUSTY = { desertSand: 1, beachSand: 0.8, whiteSand: 0.8, blackSand: 0.9, quarrySand: 0.9, ash: 1, tephra: 0.9, soil: 0.6, pebbles: 0.25, mud: 0.1 };

/** A man's dulled senses (made on first use). */
export function dulledState() {
  return { blind: 0, blindK: 0, deaf: 0, deafK: 0, dizzy: 0, dizzyK: 0, eyes: 0, dust: 0, cough: 0, coughT: 0, ring: 0, sightK: 1, hearK: 1, aim: 0, sway: 0, stumble: 0 };
}
const st0 = (e) => (e.dulled ??= dulledState());
const clamp01 = (x) => Math.max(0, Math.min(1, x));

/** The level at his ears (dB) of a sound dB1m at 1 m, d m off, through walls (dB lost). */
export const earDb = (dB1m, d, walls = 0) => dB1m - 20 * Math.log10(Math.max(1, d)) - walls;

/** A flash on one state: d m off, view (1 facing it .. DULL.flash.behind behind him). Returns the s he is blind for. */
export function flashOn(st, d, view = 1) {
  const F = DULL.flash;
  const k = clamp01((F.range - d) / (F.range - 2)) * clamp01(view);
  const T = F.blind * k;
  if (T > st.blind) st.blind = T;
  st.blindK = Math.max(st.blindK, clamp01(0.6 + 0.4 * k));
  return T;
}
/** A bang on one state at earDb at his ears: { deaf, dizzy } seconds (0: not deafened). */
export function bangOn(st, Lear) {
  const B = DULL.bang;
  const deaf = Math.min(B.deafMax, Math.max(0, (Lear - B.deafDb) * B.deafPerDb));
  const dizzy = Math.min(B.dizzyMax, Math.max(0, (Lear - B.dizzyDb) * B.dizzyPerDb));
  if (deaf > 0) {
    st.deaf = Math.max(st.deaf, deaf);
    st.deafK = Math.max(st.deafK, clamp01((Lear - B.deafDb) / 25 + 0.25));
    st.ring = Math.max(st.ring, clamp01((Lear - B.deafDb) / 20));
  }
  if (dizzy > 0) {
    st.dizzy = Math.max(st.dizzy, dizzy);
    st.dizzyK = Math.max(st.dizzyK, clamp01((Lear - B.dizzyDb) / 12 + 0.3));
  }
  return { deaf, dizzy };
}
/** Dust k (0..1) in his face for dt s: his eyes fill with grit (none behind goggles or a mask). */
export function dustOn(st, k, dt, goggles = false) {
  const D = DULL.dust;
  st.dust = k;
  if (!goggles && k > 0.02) st.eyes = clamp01(st.eyes + k * D.eyesK * dt);
}

/** One step of a state: the timers run down, the factors (sightK, hearK, aim, sway, stumble). */
export function stepDulledState(st, dt) {
  const D = DULL;
  if (st.blind > 0) st.blind = Math.max(0, st.blind - dt);
  if (st.blind <= 0) st.blindK = 0;
  if (st.deaf > 0) st.deaf = Math.max(0, st.deaf - dt);
  if (st.deaf <= 0) st.deafK = 0;
  if (st.dizzy > 0) st.dizzy = Math.max(0, st.dizzy - dt);
  if (st.dizzy <= 0) st.dizzyK = 0;
  st.ring = st.deaf > 0 ? Math.min(st.ring, clamp01(st.deaf / 6)) : 0;
  // (out of the dust his eyes clear: watering, blinking it out)
  if (st.dust < 0.02 && st.eyes > 0) st.eyes = Math.max(0, st.eyes - dt / D.dust.clear);
  if (st.cough > 0) st.cough = Math.max(0, st.cough - dt);
  const blind = st.blindK * clamp01(st.blind / D.flash.fade);
  const deaf = st.deafK * clamp01(st.deaf / D.bang.fade);
  const dizzy = st.dizzyK * clamp01(st.dizzy / 2);
  const eyes = st.eyes * 0.9;
  st.sightK = Math.max(0.005, (1 - 0.985 * blind) * (1 - 0.9 * eyes) * (1 - 0.6 * clamp01(st.dust)));
  st.hearK = Math.max(0.04, 1 - 0.94 * deaf);
  st.aim = D.aim.blind * blind + D.aim.dizzy * dizzy + D.aim.dust * eyes + (st.cough > 0 ? D.aim.cough : 0);
  st.sway = 0.12 * dizzy;
  st.stumble = 0.5 * dizzy;
  st.blindNow = blind;
  st.deafNow = deaf;
  st.dizzyNow = dizzy;
  return st;
}
/** Is anything dulled still (else the state can go)? */
export const dulledIdle = (st) => !(st.blind > 0 || st.deaf > 0 || st.dizzy > 0 || st.eyes > 0.01 || st.dust > 0.02 || st.cough > 0);
/** The factors of a man (1s: nothing dulled). */
export const dulledK = (e) => e?.dulled ?? { sightK: 1, hearK: 1, aim: 0, sway: 0, stumble: 0 };

/** How a man faces p (1 in front .. DULL.flash.behind behind: the room's light thrown back). */
export function facing(e, p) {
  const eye = [e.p[0], e.p[1] + 1.6, e.p[2]];
  const v = [p[0] - eye[0], p[2] - eye[2]];
  const L = Math.hypot(v[0], v[1]) || 1;
  const yaw = e.yaw ?? 0;
  const c = (v[0] / L) * Math.sin(yaw) + (v[1] / L) * Math.cos(yaw);
  return c > 0.5 ? 1 : c > -0.2 ? DULL.flash.side : DULL.flash.behind;
}

/**
 * A flash at p: everyone in range who has it in sight (sim.ai.sees) is blinded by how he faces it.
 * o: { by (a unit spared: the team that threw it), sees(eye, at) }. → [{ e, d, blind }].
 */
export function flashAt(sim, p, o = {}) {
  const w = sim.world;
  const out = [];
  const sees = o.sees ?? (sim.ai?.sees ? (a, b) => sim.ai.sees(a, b) : null);
  for (const e of w.enemies ?? []) {
    if (!e?.p || e.dead || (o.by && e.unit === o.by)) continue;
    const d = Math.hypot(e.p[0] - p[0], e.p[1] + 1.5 - p[1], e.p[2] - p[2]);
    if (d > DULL.flash.range) continue;
    if (sees && !sees([e.p[0], e.p[1] + 1.6, e.p[2]], [p[0], p[1] + 0.2, p[2]])) continue;
    const blind = flashOn(st0(e), d, facing(e, p));
    stepDulledState(e.dulled, 0);
    out.push({ e, d, blind });
  }
  return out;
}

/**
 * A bang of dB (at 1 m) at p: who is close enough is deafened, the nearest made dizzy. o: { solid
 * (walls between: the world's voxels if not given), walls: false }. Only within the range it can
 * deafen at (~100 m for a big charge). → [{ e, d, ear, deaf, dizzy }].
 */
export function bangAt(sim, p, dB, o = {}) {
  const w = sim.world;
  const out = [];
  const R = 10 ** ((dB - DULL.bang.deafDb) / 20);
  if (!(R > 1)) return out;
  const solid = o.walls === false ? null : o.solid ?? (w.voxelAt ? (x, y, z) => {
    const i = w.voxelAt(x, y, z);
    return i >= 0 && w.mat[i] > 0;
  } : null);
  for (const e of w.enemies ?? []) {
    if (!e?.p || e.dead) continue;
    const ear = [e.p[0], e.p[1] + 1.6, e.p[2]];
    const d = Math.hypot(ear[0] - p[0], ear[1] - p[1], ear[2] - p[2]);
    if (d > R) continue;
    const L = earDb(dB, d, solid && d > 1 ? wallLoss(p, ear, solid) : 0) - (e.kit?.earPro || e.earPro ? 25 : 0);
    const r = bangOn(st0(e), L);
    if (!r.deaf && !r.dizzy) continue;
    stepDulledState(e.dulled, 0);
    out.push({ e, d, ear: L, ...r });
  }
  return out;
}

/** A blast of E J at p on the ground there: a cloud of dust if the ground is dusty (w.dustClouds). */
export function dustCloud(w, p, E, ground = null) {
  const g = ground ?? groundMaterial(w, [p[0], p[1] + 0.3, p[2]]);
  const k = DUSTY[g] ?? 0;
  if (!k || !(E > 0)) return null;
  const blastR = Math.max(0.5, 0.4 * Math.cbrt(E / 1000));
  const c = { p: [p[0], p[1] + 0.6, p[2]], r0: blastR * 1.2, r: blastR * 1.2, rMax: blastR * 3.2, k, k0: k, t0: w.time ?? 0, life: DULL.dust.life * Math.min(2, 0.6 + Math.cbrt(E / 8e5) * 0.4), ground: g };
  (w.dustClouds ??= []).push(c);
  if (w.dustClouds.length > 16) w.dustClouds.shift();
  w.events?.push({ type: 'dustCloud', pos: c.p.slice(), time: c.t0, r: c.rMax, name: `a cloud of ${g} dust` });
  return c;
}

/** The dust (0..1) at a point: the blasts' clouds and a sandstorm's blowing sand. */
export function dustAt(w, p, wind = 0) {
  let k = 0;
  for (const c of w.dustClouds ?? []) {
    const d = Math.hypot(p[0] - c.p[0], (p[1] - c.p[1]) * 1.4, p[2] - c.p[2]);
    if (d < c.r) k = Math.max(k, c.k * (1 - (d / c.r) ** 2));
  }
  // (and the dust raised off the ground in the air there: a bike's plume, a tank's, sim/groundDust.js: its optical depth over a metre)
  if (w.groundDust?.rho && !w.groundDust.empty) k = Math.max(k, Math.min(1, dustVolumeAt(w, [p[0], p[1] + 1.5, p[2]], DV).rho * DUST.K));
  return Math.min(1, k + stormDust(w, p, wind));
}
const DV = {};
/**
 * A sandstorm at p (0..1): the blowing sand where it moves (sim/sand.js: its flux at his column,
 * kg/m/s; the dust it lifts rises to his eyes in a gale), or the weather's gale over a sandy ground.
 */
export function stormDust(w, p, u = 0) {
  const S = w.sand ? sandAt(w, p[0], p[2]) : null;
  if (S && !S.wet && S.q > 0) return clamp01(S.q / 0.04);
  if (u > DULL.dust.gale && S && !S.wet) return clamp01((u - DULL.dust.gale) / 10);
  return 0;
}

/** The clouds grow, drift with the wind, thin and settle. */
function stepClouds(w, dt, wind) {
  const L = w.dustClouds;
  if (!L?.length) return;
  const now = w.time ?? 0;
  for (const c of L) {
    const u = clamp01((now - c.t0) / c.life);
    c.r = c.r0 + (c.rMax - c.r0) * Math.min(1, (now - c.t0) / DULL.dust.grow);
    c.k = c.k0 * (1 - u) * (1 - 0.5 * u);
    c.p[0] += wind[0] * dt * 0.8;
    c.p[2] += wind[1] * dt * 0.8;
  }
  w.dustClouds = L.filter((c) => now - c.t0 < c.life);
}

/**
 * Every step: the dust clouds, and each man's dulled senses (the dust in his face looked at
 * DUST_EVERY s apart, staggered; his coughs heard). Nothing without a cloud, a storm or anyone dulled.
 */
const DUST_EVERY = 0.25;
export function stepDulled(sim, dt) {
  const w = sim.world;
  const W = sim.weather ?? {};
  const u = W.windSpeed ?? 0;
  const wv = weatherWind(W);
  const wind = [wv[0], wv[2]];
  stepClouds(w, dt, wind);
  const dusty = !!w.dustClouds?.length || (u > DULL.dust.storm && !!w.sand && !w.sand.none) || (!!w.groundDust?.rho && !w.groundDust.empty);
  if (!dusty && !w.enemies?.some((e) => e.dulled)) return;
  const now = w.time ?? 0;
  for (const e of w.enemies ?? []) {
    if (!e?.p || e.dead) {
      if (e?.dulled) e.dulled = undefined;
      continue;
    }
    if (dusty && (e._dustT = (e._dustT ?? simRandom() * DUST_EVERY) - dt) <= 0) {
      e._dustT = DUST_EVERY;
      const face = [e.p[0], e.p[1] + (e.crawling || e.prone ? 0.3 : 1.55), e.p[2]];
      const k = dustAt(w, face, u);
      if (k > 0.02 || e.dulled) dustOn(st0(e), k, DUST_EVERY, !!(e.maskOn || e.kit?.goggles));
    }
    const st = e.dulled;
    if (!st) continue;
    // a cough in the dust (heard: it gives him away; his aim jolts)
    if (st.dust > DULL.dust.cough && !e.maskOn && (e.coughAt ?? 0) <= now) {
      e.coughAt = now + DULL.dust.coughEvery[0] + simRandom() * (DULL.dust.coughEvery[1] - DULL.dust.coughEvery[0]);
      st.cough = 0.6;
      const face = [e.p[0], e.p[1] + 1.55, e.p[2]];
      emitSound(w, { pos: face, loudness_dB: 62, kind: 'cough', source: e });
      w.events?.push({ type: 'cough', pos: face, time: now, name: 'dust', voice: voiceOf(e), vs: vocalState(e) });
    }
    stepDulledState(st, dt);
    // blinded close to the flash or reeling: a stumble now and then (his step slowed a moment)
    if (st.stumble > 0 && simRandom() < st.stumble * dt) {
      e.stumbleUntil = now + 0.6;
      w.events?.push({ type: 'stumble', pos: e.p.slice(), time: now, name: e.name ?? 'a man' });
    }
    if (dulledIdle(st)) e.dulled = undefined;
  }
}
