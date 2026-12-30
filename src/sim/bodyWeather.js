import { MATERIALS } from './materials.js';
import { mudAt } from './mud.js';
import { shedOf } from './coatShed.js';
import { sandAt } from './sand.js';
import { snowShare } from './snow.js';
import { waterAtFeet } from './wading.js';
import { airAt } from './airAt.js';
import { simRandom } from './rng.js';
import { timeOf } from './clock.js';
import { weatherWind, gustShare } from './wind.js';
import { createLips, lipWeatherStep } from './lipCracks.js';
import { showerOn, runoff } from './bodyWet.js';

/**
 * The weather on the body, fur and cloth (the sculpting tool's phase 5): per figure, per region of
 * the body (operator/sculptLayers.js WX_REGIONS, the same order), how wet, muddy, snowed on and
 * sweaty he is, stepped from the simulation's weather and the ground under him, a few times a
 * second (`BW.rate`, each figure at its own phase: staggered). What it drives:
 *
 *  - **Wet**: rain from above and from the wind's side (each region's share facing up and its side
 *    to the drops' slant), weighted by how open the sky is along that slant (`sampleEnv`: a roof
 *    blocks it, a tree's leaves let some through); wading or swimming up to the water line (the
 *    line's mark kept on him while it dries: `line`, `lineWet`); splashes from puddles he runs
 *    through, a car going by in a puddle, a wave breaking on him; drying by the air's temperature,
 *    humidity, wind and sun (the vapour's deficit: faster warm, dry, windy and sunny).
 *  - **Mud and dirt** by the ground's surface under his feet (mud, sand, dust, blood; snow goes to
 *    the snow): his feet and shins from walking (by the surface and his speed: running kicks it up
 *    the shins), the knees kneeling, the seat sitting, the front and hands crawling, a side and the
 *    front when he falls; the colour of what he picked up (one per figure: `mudCol`, mixed by
 *    amount); washed off wading and, slowly, by rain; drying paler (`mudDry`) and flaking off.
 *  - **Snow and frost**: snow settling on what faces up (head, shoulders, the back's top, a pack)
 *    when he stands in falling snow and it is cold; melting (into wet) in warmth and sun; shaken off
 *    by running; walked into the boots in snow lying; rime (`frost`) in a hard frost from his breath
 *    (a beard, the brows).
 *  - **Sweat** from exertion (running, carrying, climbing) and heat (`heat`: his body's warmth,
 *    rising with the effort and the air's heat, falling at rest): the back, chest, armpits, brow;
 *    drying at rest.
 *  - **Wind**: the local wind at him (`wind`: [x, z, gust]) for the hair, fur and live cloth, and a
 *    lean into it when it is strong (`lean`: [forward, left] radians in his frame).
 *  - **Drips** (`drip`: drops a second off him: soaked, in the rain, just out of the water) and his
 *    breath's rate (`breath`) for the view's particles.
 *
 * Creatures (dogs, animals): one value each of wet, snow and mud (`stepCreatureWeather`), with the
 * shake-off when they leave the water.
 *
 * All of it pure (no three.js): render/bodyWeatherFx.js samples the world and puts it on the
 * figures; the Rig's weather tab (rig/weatherPanel.js) drives it from its sliders.
 */

export const BW = {
  rate: 4, // Hz: the masks stepped a few times a second, each figure at its own phase
  farRate: 1, // Hz: who has no figure (the far crowd's stand-ins): kept going, more slowly
  wetK: 1 / 450, // wet a second per (mm/h × catch): 2 mm/h on a full catch soaks in ~5 min
  dryK: 1 / 260, // dry a second at a vapour deficit of 1 (20 °C, 0 % RH), still air, no sun
  snowK: 1 / 300, // snow a second per (mm/h of water × catch): 2 mm/h whitens his shoulders in minutes
  meltK: 1 / 900, // melt a second per °C above freezing
  rimeK: 1 / 150, // rime a second in a hard frost
  washK: 1 / 2400, // mud washed a second per (mm/h × catch)
  flake: 1 / 5400, // mud flaking off a second when caked dry (most of it in an hour or two)
  sweatK: 1 / 90, // sweat a second at full heat above its start
  lineDry: 0.7, // the water line's mark dries at this share of the legs' drying
  drawNear: 14, // m: within this the view gives him drips and particles
  shakeS: 1.1, // s: a dog's shake-off
};

/** The regions (operator/sculptLayers.js WX_REGIONS: the same order). */
export const BW_REGIONS = ['head', 'neck', 'chest', 'belly', 'back', 'seat', 'upperArmL', 'upperArmR', 'foreArmL', 'foreArmR', 'handL', 'handR', 'thighL', 'thighR', 'shinL', 'shinR', 'footL', 'footR'];
export const BW_CHANNELS = ['wet', 'mud', 'snow', 'sweat'];
const NR = BW_REGIONS.length;

/**
 * Each region standing: its heights (lo, hi: m over his soles, the bind pose's), the share facing
 * up (up; upP lying on his front), the way its side faces (face: f front, b back, L, R, a all
 * round) and how much of it (s), how fast it dries (dry: boots and seat slower, skin faster), the
 * sweat's share (sw).
 */
export const REGION_GEO = [
  { lo: 1.5, hi: 1.82, up: 0.6, upP: 0.5, face: 'a', s: 0.45, dry: 1.3, sw: 0.7 }, // head
  { lo: 1.4, hi: 1.52, up: 0.08, upP: 0.4, face: 'a', s: 0.3, dry: 1.2, sw: 0.6 }, // neck (and the face's lower half)
  { lo: 1.15, hi: 1.45, up: 0.16, upP: 0, face: 'f', s: 0.8, dry: 1, sw: 0.75 }, // chest
  { lo: 0.95, hi: 1.15, up: 0.02, upP: 0, face: 'f', s: 0.75, dry: 1, sw: 0.4 }, // belly
  { lo: 1.0, hi: 1.46, up: 0.26, upP: 0.95, face: 'b', s: 0.8, dry: 0.9, sw: 1 }, // back (the shoulders' top, a pack)
  { lo: 0.8, hi: 1.0, up: 0, upP: 0.8, face: 'b', s: 0.6, dry: 0.7, sw: 0.3 }, // seat
  { lo: 1.1, hi: 1.46, up: 0.36, upP: 0.45, face: 'L', s: 0.6, dry: 1, sw: 0.9 }, // upper arm L (the shoulder's top; the armpit)
  { lo: 1.1, hi: 1.46, up: 0.36, upP: 0.45, face: 'R', s: 0.6, dry: 1, sw: 0.9 },
  { lo: 0.85, hi: 1.1, up: 0.1, upP: 0.4, face: 'L', s: 0.6, dry: 1.1, sw: 0.25 }, // forearm
  { lo: 0.85, hi: 1.1, up: 0.1, upP: 0.4, face: 'R', s: 0.6, dry: 1.1, sw: 0.25 },
  { lo: 0.7, hi: 0.9, up: 0.12, upP: 0.35, face: 'a', s: 0.4, dry: 1.4, sw: 0.2 }, // hand
  { lo: 0.7, hi: 0.9, up: 0.12, upP: 0.35, face: 'a', s: 0.4, dry: 1.4, sw: 0.2 },
  { lo: 0.45, hi: 0.86, up: 0.05, upP: 0.7, face: 'a', s: 0.55, dry: 0.85, sw: 0.2 }, // thigh
  { lo: 0.45, hi: 0.86, up: 0.05, upP: 0.7, face: 'a', s: 0.55, dry: 0.85, sw: 0.2 },
  { lo: 0.1, hi: 0.47, up: 0.02, upP: 0.6, face: 'a', s: 0.55, dry: 0.85, sw: 0.05 }, // shin (and the knee)
  { lo: 0.1, hi: 0.47, up: 0.02, upP: 0.6, face: 'a', s: 0.55, dry: 0.85, sw: 0.05 },
  { lo: 0, hi: 0.12, up: 0.3, upP: 0.3, face: 'a', s: 0.45, dry: 0.55, sw: 0 }, // foot (the boot)
  { lo: 0, hi: 0.12, up: 0.3, upP: 0.3, face: 'a', s: 0.45, dry: 0.55, sw: 0 },
];
const R = Object.fromEntries(BW_REGIONS.map((r, i) => [r, i]));
/** A burnt body's crust (linear 0..1, as the mud's colours). */
const SOOT = [0.035, 0.028, 0.022];
/** Where he touches the ground: kneeling, crawling (his front), lying (his back), a fall's side. */
const KNEEL = [R.shinL, R.shinR, R.footL, R.footR];
const CRAWL = [R.chest, R.belly, R.thighL, R.thighR, R.shinL, R.shinR, R.foreArmL, R.foreArmR, R.handL, R.handR, R.footL, R.footR];
const LIE = [R.back, R.seat, R.head, R.upperArmL, R.upperArmR, R.thighL, R.thighR, R.shinL, R.shinR];
const FALL = { L: [R.chest, R.belly, R.upperArmL, R.foreArmL, R.handL, R.thighL, R.shinL], R: [R.chest, R.belly, R.upperArmR, R.foreArmR, R.handR, R.thighR, R.shinR] };

/** The ground's dirt: its colour (sRGB), how much sticks (sticky; wet sand more). */
export const DIRT = {
  mud: { col: [0.3, 0.22, 0.14], sticky: 1 },
  sand: { col: [0.74, 0.64, 0.46], sticky: 0.2, wet: 0.6 },
  dust: { col: [0.62, 0.54, 0.42], sticky: 0.12 },
  blood: { col: [0.36, 0.03, 0.02], sticky: 0.7 },
};
/** How much of his height the water reaches him at, by how he holds himself (the bind pose's heights over the water's depth). */
const STANCE_H = { stand: 1, crouch: 0.68, kneel: 0.56, sit: 0.5, prone: 0.12, lying: 0.12, swim: 0.05 };

/**
 * The chill on his skin (PLAN3 ET; 0..1: goosebumps from ~0.25): the air as it feels on him (T °C less the wind's chill,
 * ~0.7 °C a m/s to 10 m/s, and up to 6 °C more on wet skin) under ~14 °C, less his body's warmth (heat 0..1), eased
 * towards it over ~25 s (faster when it rises).
 */
export function chillOf(T, wind = 0, wet = 0, heat = 0) {
  const feel = T - 0.7 * Math.min(10, Math.max(0, wind)) - 6 * clamp01(wet);
  return clamp01(((14 - feel) / 16) * (1 - 0.85 * clamp01(heat)));
}
export function chillStep(c, T, wind, wet, heat, dt) {
  const want = chillOf(T, wind, wet, heat);
  return c + (want - c) * Math.min(1, dt / (want > c ? 12 : 30));
}
/** How wet his bare skin is, about (the arms and the head: the regions most often bare). */
const wetSkin = (m) => Math.max(m[R.foreArmL * 4], m[R.foreArmR * 4], m[R.head * 4]);

/** A figure's weather (phase: 0..1, its place in the update's round: staggered). */
export function createBodyWeather(phase = simRandom()) {
  return {
    m: new Float32Array(NR * 4),
    // (the stains' tint per region: sRGB, amount; what a trace map left when it was freed, FEAT-197: sim/traceMap.js)
    stain: new Float32Array(NR * 4),
    mudCol: DIRT.mud.col.slice(),
    mudDry: 0,
    line: 0,
    lineWet: 0,
    frost: 0,
    heat: 0,
    chill: 0,
    // (FEAT-373: his lips chapped by the cold, dry, windy air over time, healing indoors; moist when licked: sim/lipCracks.js)
    lips: createLips(),
    lean: [0, 0],
    wind: [0, 0, 0],
    drip: 0,
    breath: 0.28,
    inWater: 0,
    lastP: null,
    lastStance: 'stand',
    acc: (((phase % 1) + 1) % 1) / BW.rate,
    version: 0,
  };
}

/**
 * Is a step due (dt s since the last frame)? Returns the time to step by (s), or 0 when not yet:
 * a few times a second, the env sampled only then.
 */
export function tickDue(st, dt, rate = BW.rate) {
  st.acc += Math.max(0, dt);
  if (st.acc < 1 / rate) return 0;
  const t = Math.min(st.acc, 2);
  st.acc = 0;
  return t;
}

const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
/** Water vapour's saturation pressure (hPa) at T °C (Magnus). */
const es = (T) => 6.112 * Math.exp((17.62 * T) / (243.12 + T));

/**
 * How fast he dries (wet a second, before each region's own rate): the vapour's deficit at his
 * surface (a little warmer than the air: his body), by the wind and the sun.
 */
export function dryRate(env) {
  const T = env.T ?? 15, RH = clamp01(env.RH ?? 0.6);
  const Ts = T + 5; // (cloth and skin over a warm body: a few degrees over the air)
  const deficit = Math.max(0, es(Ts) - RH * es(T)) / es(20);
  const wind = Math.hypot(env.wind?.[0] ?? 0, env.wind?.[1] ?? 0);
  return BW.dryK * deficit * (1 + 0.32 * Math.min(wind, 20)) * (1 + (env.sun ?? 0) / 500);
}

/**
 * How much of the falling rain or snow each region catches (0..1): its share facing up by the
 * drops' fall over their speed, and its side by how much of their slant comes at it. vt: their
 * fall (m/s), wind [x, z] (m/s), yaw his heading, prone: lying on his front or back.
 */
export function catchOf(vt, wind, yaw, prone = false, out = new Float32Array(NR)) {
  const wx = wind?.[0] ?? 0, wz = wind?.[1] ?? 0;
  const v = Math.hypot(wx, wz, vt) || 1;
  const fx = Math.sin(yaw), fz = Math.cos(yaw), lx = Math.cos(yaw), lz = -Math.sin(yaw);
  for (let i = 0; i < NR; i++) {
    const G = REGION_GEO[i];
    const up = prone ? G.upP : G.up;
    let side = 0;
    if (!prone) {
      const n = G.face === 'f' ? [fx, fz] : G.face === 'b' ? [-fx, -fz] : G.face === 'L' ? [lx, lz] : G.face === 'R' ? [-lx, -lz] : null;
      side = n ? Math.max(0, -(n[0] * wx + n[1] * wz)) / v : (0.5 * Math.hypot(wx, wz)) / v;
      // (an arm round: half its sides face any way, as for 'a')
      if (G.face === 'L' || G.face === 'R') side = 0.5 * side + (0.25 * Math.hypot(wx, wz)) / v;
    }
    out[i] = clamp01(up * (vt / v) + G.s * side);
  }
  return out;
}

const _catch = new Float32Array(NR), _catchS = new Float32Array(NR);

/**
 * One step (dt s) of his weather. env: { T °C, RH 0..1, sun W/m² on him, rain mm/h (water falling
 * as rain), snow mm/h (as snow), wind [x, z] m/s at him, gust 0..1, open 0..1 (the sky along the
 * drops' slant), water m (deep at his feet), puddle m, ground { kind, amount 0..1, col, wet },
 * splash { amount 0..1, dir [x, z] (where it comes from) | null, mud 0..1 } | null, snowDepth m (lying) }.
 * act: { speed m/s, stance (stand, crouch, kneel, sit, prone, lying, swim), yaw, exert 0..1 (on top
 * of his pace: carrying, climbing), side ('L' | 'R': a fall's) }.
 */
export function stepBodyWeather(st, env, act, dt) {
  if (!(dt > 0)) return st;
  const m = st.m;
  const stance = act.stance ?? 'stand';
  const prone = stance === 'prone' || stance === 'lying';
  const speed = Math.max(0, act.speed ?? 0);
  const yaw = act.yaw ?? 0;
  const T = env.T ?? 15;
  const open = clamp01(env.open ?? 1);
  const wind = env.wind ?? [0, 0];
  const rain = Math.max(0, env.rain ?? 0), snow = Math.max(0, env.snow ?? 0);
  const dist = speed * dt;
  // the drops' slant: rain falls ~6.5 m/s, snow ~1 m/s (the wind carries it far more aslant)
  if (rain > 0) catchOf(6.5, wind, yaw, prone, _catch);
  if (snow > 0) catchOf(1, wind, yaw, prone, _catchS);
  // the water: up to its line on him (the bind pose's height over his soles), its mark kept while it dries
  const water = Math.max(0, env.water ?? 0);
  const lineNow = stance === 'swim' ? 2 : water > 0.04 ? Math.min(2, water / (STANCE_H[stance] ?? 1)) : 0;
  if (lineNow > 0) {
    st.line = Math.max(st.line, lineNow);
    st.lineWet = 1;
  }
  const wasIn = st.inWater;
  st.inWater = lineNow;
  // the air drying him (none under water; little in the rain: the air at him saturated)
  const RH = rain > 0 && open > 0.3 ? Math.max(env.RH ?? 0.6, 0.97) : env.RH ?? 0.6;
  const dry = dryRate({ ...env, RH }) * (rain > 0 ? 1 - 0.9 * open * Math.min(1, rain / 0.5) : 1);
  // the ground's dirt
  const G = env.ground;
  const D = G?.kind ? DIRT[G.kind] : null;
  const sticky = D ? (G.wet && D.wet ? D.wet : D.sticky) * clamp01(G.amount ?? 0) : 0;
  let mudIn = 0;
  const addMud = (i, a) => {
    if (!(a > 0)) return;
    const was = m[i * 4 + 1];
    m[i * 4 + 1] = clamp01(was + a);
    mudIn += m[i * 4 + 1] - was;
  };
  const rainWash = rain * open * BW.washK * dt;
  // his warmth: up with the effort and the air's heat, down at rest
  const pace = speed < 0.2 ? 0 : speed < 2 ? 0.15 + 0.12 * speed : Math.min(1, 0.4 + 0.15 * (speed - 2));
  const effort = clamp01(pace + (act.exert ?? 0));
  const want = clamp01(effort * 0.85 + Math.max(0, (T - 21) / 14) + (env.sun ?? 0) / 2500 - Math.max(0, (8 - T) / 40));
  const tau = want > st.heat ? 70 : 200;
  st.heat += (want - st.heat) * Math.min(1, dt / tau);
  // his chill (PLAN3 ET, the goosebumps: render through operator/rig.js): the air as it feels (the wind's chill, wet skin
  // colder), less his warmth; eased over half a minute (a gust of cold, a wet arm at once more)
  st.chill = chillStep(st.chill ?? 0, T, Math.hypot(wind[0], wind[1]), wetSkin(m), st.heat, dt);
  // (FEAT-373) his lips: chapped out of doors in the cold, dry, windy air, healing indoors (sim/lipCracks.js)
  lipWeatherStep((st.lips ??= createLips()), env, dt);
  const sweatMake = Math.max(0, st.heat - 0.42) * BW.sweatK * (T < 5 ? 0.5 : 1);
  // snow: settles when it is cold; melts in warmth, sun and his body's heat (skin faster); shaken off running
  const melt = Math.max(0, T - 0.5) * BW.meltK * (1 + (env.sun ?? 0) / 350) + (rain > 0 ? rain * 0.004 * open : 0);
  const shakeOff = speed > 2.5 ? 0.03 * (speed - 2.5) : 0;

  for (let i = 0; i < NR; i++) {
    const g = REGION_GEO[i];
    const k = i * 4;
    // under the water's line: soaked, the mud washed off it, its snow gone
    const under = lineNow > 0 ? clamp01((lineNow - g.lo) / Math.max(0.01, g.hi - g.lo)) : 0;
    let wet = m[k], mud = m[k + 1], sn = m[k + 2], sw = m[k + 3];
    if (under > 0) {
      wet = Math.max(wet, under);
      mud *= Math.exp(-dt * 0.35 * under * (1 + speed));
      if (st.stain?.[k + 3] > 0) st.stain[k + 3] *= Math.exp(-dt * 0.12 * under * (1 + speed));
      sn *= 1 - under;
      sw *= 1 - under;
    }
    // rain
    if (rain > 0) {
      const c = _catch[i] * open;
      wet = Math.min(1, wet + BW.wetK * rain * c * dt);
      mud = Math.max(0, mud - rainWash * _catch[i] * (0.5 + mud));
      if (st.stain?.[k + 3] > 0) st.stain[k + 3] = Math.max(0, st.stain[k + 3] - rainWash * _catch[i] * 0.3);
    }
    // snow falling on him; melting into wet
    if (snow > 0 && T < 1.5) sn = Math.min(1, sn + BW.snowK * snow * _catchS[i] * open * dt * (1 - 0.6 * clamp01(sn)));
    if (sn > 0) {
      const body = g.sw > 0.5 || i === R.handL || i === R.handR ? 0.0004 : 0.0001; // (his warmth through it)
      const mlt = Math.min(sn, (melt + body + shakeOff) * dt);
      sn -= mlt;
      wet = Math.min(1, wet + mlt * (shakeOff > 0 ? 0.3 : 0.6));
    }
    // drying (not under the water)
    if (under < 1) wet = Math.max(0, wet - dry * g.dry * dt * (1 - under));
    // sweat: made by the effort and heat where he sweats; dries in the air (cloth slower)
    sw = clamp01(sw + sweatMake * g.sw * dt - dry * 0.5 * dt * (st.heat > 0.42 ? 0.15 : 1));
    m[k] = wet;
    m[k + 1] = mud;
    m[k + 2] = sn;
    m[k + 3] = sw;
  }
  // splashes: a puddle run through, a car through one beside him, a wave on him (env.splash)
  const pd = Math.max(0, env.puddle ?? 0);
  if (pd > 0.002 && speed > 0.6 && !prone) {
    const a = Math.min(1, pd / 0.01) * dt;
    for (const i of [R.footL, R.footR]) m[i * 4] = clamp01(m[i * 4] + a * speed * 0.35);
    if (speed > 2) for (const i of [R.shinL, R.shinR]) m[i * 4] = clamp01(m[i * 4] + a * (speed - 2) * 0.12);
  }
  const S = env.splash;
  if (S?.amount > 0) {
    const fx = Math.sin(yaw), fz = Math.cos(yaw), lx = Math.cos(yaw), lz = -Math.sin(yaw);
    for (let i = 0; i < NR; i++) {
      const g = REGION_GEO[i];
      let f = 0.5;
      if (S.dir) {
        const n = g.face === 'f' ? [fx, fz] : g.face === 'b' ? [-fx, -fz] : g.face === 'L' ? [lx, lz] : g.face === 'R' ? [-lx, -lz] : null;
        f = n ? Math.max(0, n[0] * S.dir[0] + n[1] * S.dir[1]) : 0.5;
      }
      // (a splash off the ground reaches his legs most)
      const low = S.low ? clamp01(1.2 - g.lo) : 1;
      m[i * 4] = clamp01(m[i * 4] + S.amount * f * low);
      if (S.mud) addMud(i, S.amount * f * low * S.mud * 0.5);
    }
  }
  // snow lying: walked into the boots, kicked up the shins; crawled through, his front
  const sd = Math.max(0, env.snowDepth ?? 0);
  if (sd > 0.02 && dist > 0) {
    const a = dist * 0.12 * Math.min(1, sd / 0.12);
    for (const i of [R.footL, R.footR]) m[i * 4 + 2] = clamp01(m[i * 4 + 2] + a);
    if (sd > 0.15 || speed > 2.5) for (const i of [R.shinL, R.shinR]) m[i * 4 + 2] = clamp01(m[i * 4 + 2] + a * 0.5);
    if (prone) for (const i of CRAWL) m[i * 4 + 2] = clamp01(m[i * 4 + 2] + a * 0.8);
  }
  // the ground's dirt: by the surface and his speed; kneeling, sitting, crawling, falling, lying in it
  if (sticky > 0) {
    if (!prone && stance !== 'swim' && dist > 0) {
      for (const i of [R.footL, R.footR]) addMud(i, dist * 0.12 * sticky);
      // (running kicks it up the shins; deep mud splashes there walking)
      const up = (speed > 1.6 ? 0.035 * Math.min(2.5, speed / 2.5) : 0) + ((G.amount ?? 0) > 0.5 ? 0.04 * ((G.amount ?? 0) - 0.4) : 0);
      if (up > 0) for (const i of [R.shinL, R.shinR]) addMud(i, dist * up * sticky);
      if (speed > 4 && (G.amount ?? 0) > 0.5) for (const i of [R.thighL, R.thighR]) addMud(i, dist * 0.0015 * sticky);
    }
    if (stance === 'kneel') for (const i of KNEEL) addMud(i, dt * 0.06 * sticky);
    if (stance === 'sit') addMud(R.seat, dt * 0.05 * sticky);
    if (stance === 'prone') for (const i of CRAWL) addMud(i, (dist * 0.25 + dt * 0.012) * sticky);
    if (stance === 'lying') for (const i of LIE) addMud(i, dt * 0.02 * sticky);
    if (act.fell) for (const i of FALL[act.side === 'L' ? 'L' : 'R']) addMud(i, 0.45 * sticky);
  }
  // crawling or lying in the wet: soaked where he touches
  if ((stance === 'prone' || stance === 'lying') && (pd > 0.002 || (G?.kind === 'mud' && (G.amount ?? 0) > 0.3)))
    for (const i of stance === 'prone' ? CRAWL : LIE) m[i * 4] = clamp01(m[i * 4] + dt * 0.08);
  // the mud's colour: what he picked up mixed into what he had, by amount; fresh mud wet, drying paler
  let mudSum = 0;
  for (let i = 0; i < NR; i++) mudSum += m[i * 4 + 1];
  if (mudIn > 0 && D) {
    const col = G.col ?? D.col;
    const f = mudIn / Math.max(1e-6, mudSum);
    for (let c = 0; c < 3; c++) st.mudCol[c] += (col[c] - st.mudCol[c]) * Math.min(1, f);
    st.mudDry = Math.max(0, st.mudDry - mudIn * 6);
  }
  if (mudSum > 0) {
    const soaked = lineNow > 0 || (rain > 0 && open > 0.3);
    st.mudDry = soaked ? Math.max(0, st.mudDry - dt * 0.05) : Math.min(1, st.mudDry + dry * dt * 0.6);
    // caked dry: it flakes off
    if (st.mudDry > 0.7) {
      const f = BW.flake * ((st.mudDry - 0.7) / 0.3) * dt * (1 + speed * 0.3);
      for (let i = 0; i < NR; i++) m[i * 4 + 1] = Math.max(0, m[i * 4 + 1] - f);
    }
  } else st.mudDry = 0;
  // the water line's mark dries as his legs do; gone, it is forgotten
  if (lineNow <= 0 && st.lineWet > 0) {
    st.lineWet = Math.max(0, st.lineWet - dry * BW.lineDry * dt);
    if (st.lineWet < 0.02) st.lineWet = st.line = 0;
  }
  // rime in a hard frost (his breath on a beard, the brows); thawing
  if (T < -5) st.frost = clamp01(st.frost + dt * BW.rimeK * clamp01((-T - 5) / 10) * (0.5 + 0.5 * clamp01(env.RH ?? 0.7)) * (1 + st.heat));
  else if (T > -1) st.frost = Math.max(0, st.frost - dt * 0.01 * (T + 2));
  // the wind at him, and a lean into it when it is strong (standing or walking)
  const ws = Math.hypot(wind[0], wind[1]) * (1 + 0.4 * (env.gust ?? 0));
  st.wind[0] = wind[0];
  st.wind[1] = wind[1];
  st.wind[2] = env.gust ?? 0;
  const lean = prone || stance === 'swim' || stance === 'sit' ? 0 : Math.min(0.2, Math.max(0, ws - 7) * 0.018);
  if (lean > 0) {
    const dx = -wind[0] / (ws || 1), dz = -wind[1] / (ws || 1);
    st.lean[0] = lean * (dx * Math.sin(yaw) + dz * Math.cos(yaw));
    st.lean[1] = lean * (dx * Math.cos(yaw) - dz * Math.sin(yaw));
  } else st.lean[0] = st.lean[1] = 0;
  // drips off him: soaked, in the rain, just out of the water
  let up = 0;
  for (const i of [R.head, R.upperArmL, R.upperArmR, R.handL, R.handR, R.chest, R.back]) up += m[i * 4];
  up /= 7;
  const outOfWater = wasIn > 0.3 && lineNow <= 0 ? 25 * Math.min(1, wasIn) : 0;
  st.drip = Math.max(st.drip * Math.exp(-dt / 2.5), up > 0.35 ? (up - 0.35) * 10 + rain * open * 0.4 : 0, outOfWater);
  // (FEAT-379 stage 2, sim/bodyWet.js: a shower's water from above; the water and the sweat over what the skin holds running
  // down, dripping off his chin, elbows and fingertips: st.dripAt)
  if (env.shower > 0) showerOn(st, env.shower, dt);
  runoff(st, dt);
  st.breath = 0.28 + 0.35 * st.heat;
  // charred (PLAN3 DF, sim/bodyHarm.js): a soot crust where he burnt, through the mud mask's channel
  // (the figure's skin and clothes read it: operator/bodyWeatherFig.js), its colour a burnt black-brown
  if (act.char) {
    let mx = 0;
    for (let i = 0; i < NR; i++) {
      const c = act.char[i] ?? 0;
      if (c > 0) m[i * 4 + 1] = Math.max(m[i * 4 + 1], Math.min(1, c * 1.6));
      mx = Math.max(mx, c);
    }
    if (mx > 0) {
      const k = Math.min(1, mx * 2);
      for (let c = 0; c < 3; c++) st.mudCol[c] += (SOOT[c] - st.mudCol[c]) * k;
      st.mudDry = Math.min(st.mudDry, 0.6);
    }
  }
  st.lastStance = stance;
  st.version++;
  return st;
}

/** What he is doing for his weather, from an agent (e: the sim's man): { speed, stance, yaw, exert, fell, side }. */
export function activityOf(e, st, dt) {
  const p = e.p ?? [0, 0, 0];
  let speed = 0;
  if (st.lastP && dt > 0) speed = Math.hypot(p[0] - st.lastP[0], p[2] - st.lastP[2]) / dt;
  if (speed > 15) speed = 0; // (a teleport)
  st.lastP = [p[0], p[1], p[2]];
  const a = String(e.anim ?? e.state ?? '');
  let stance = 'stand';
  if (e.swimming || /swim|tread|dive/i.test(a)) stance = 'swim';
  else if (e.dead || /die|dead|woundedDown|lie|lying|ragdoll|sleep/i.test(a)) stance = 'lying';
  else if (e.stance === 'prone' || e.crawl || /prone|crawl/i.test(a)) stance = 'prone';
  else if (/kneel|firstAid|placeCharge|placeBreaker/i.test(a)) stance = 'kneel';
  else if (/sit|Sit|bench|boatRow|boatPaddle/.test(a)) stance = 'sit';
  else if (e.stance === 'crouch' || /crouch/i.test(a)) stance = 'crouch';
  let exert = 0;
  if (e.carrying || e.carried?.length || /carry|drag|haul|lift/i.test(a)) exert += 0.45;
  if (/climb|mantle|ladder|rope|rappel|vault|parkour/i.test(a)) exert += 0.7;
  if (/fight|melee|stab|swing|punch|chop|dig/i.test(a)) exert += 0.4;
  if (speed > 0.5 && (e.kitKg ?? 0) > 20) exert += Math.min(0.3, ((e.kitKg ?? 0) - 20) / 60);
  const fell = stance === 'lying' && st.lastStance !== 'lying' && st.lastStance !== 'swim';
  const side = (Math.floor(((p[0] * 7.13 + p[2] * 3.7) % 2) + 2) % 2) ? 'L' : 'R';
  // (burnt: sim/bodyHarm.js e.burn.char per region, the soot crust; heat of the flames on him)
  if (e.burn?.lit) exert += 0.5;
  return { speed, stance, yaw: e.yaw ?? 0, exert: Math.min(1, exert), fell, side, char: e.burn?.char ?? null };
}

/* ---------- the world at him ---------- */
const LEAVES = new Set(['leaves', 'needles', 'twigs']);
/**
 * How open the sky is over a point (0 a roof, 1 open): up along the drops' slant (dir: their
 * velocity [x, y, z], y < 0) from y to 14 m above, solids (not water) stopping it, leaves letting
 * some through.
 */
export function skyOpen(w, p, dir = [0, -1, 0]) {
  if (!w?.mat || !w.h) return 1;
  const h = w.h;
  const v = Math.hypot(dir[0], dir[1], dir[2]) || 1;
  const ux = -dir[0] / v, uy = Math.max(0.15, -dir[1] / v), uz = -dir[2] / v;
  const step = Math.max(h, 0.2) / uy;
  const top = Math.min(14, (w.ny ?? 0) * h - p[1]);
  let t = 1;
  for (let s = 0; s * uy < top; s += step) {
    const x = p[0] + ux * s, y = p[1] + uy * s, z = p[2] + uz * s;
    const i = w.voxelAt(x, y, z);
    if (i < 0) {
      if (x < 0 || z < 0 || x >= w.nx * h || z >= w.nz * h) break;
      continue;
    }
    const mi = w.mat[i];
    if (!mi) continue;
    const M = MATERIALS[mi];
    if (!M || M.fluidity >= 0.95) continue;
    if (LEAVES.has(M.name)) {
      t *= 0.72;
      if (t < 0.15) return 0.15;
      continue;
    }
    return 0;
  }
  return t;
}

/** The ground's dirt under his feet: { kind, amount, col, wet } or null (hard floors, grass). */
export function groundDirt(w, p, o = {}) {
  if (!w?.mat || !w.h) return null;
  const x = p[0], z = p[2];
  // blood on the floor at his feet (sim/wounds.js decals: fresh, under him)
  const B = o.blood;
  if (B?.length) for (const d of B) if (Math.abs(d.p[0] - x) < d.r + 0.3 && Math.abs(d.p[2] - z) < d.r + 0.3 && Math.abs(d.p[1] - p[1]) < 0.4) return { kind: 'blood', amount: 0.8, col: DIRT.blood.col };
  const m = mudAt(w, x, z);
  if (m > 0.15) return { kind: 'mud', amount: m, col: DIRT.mud.col };
  const i = w.voxelAt(x, p[1] - w.h * 0.5, z);
  const name = i >= 0 && w.mat[i] ? MATERIALS[w.mat[i]]?.name : null;
  const col = name ? MATERIALS[w.mat[i]].color : null;
  if (name && /sand/i.test(name)) {
    const S = sandAt(w, x, z);
    return { kind: 'sand', amount: 0.6, wet: !!S?.wet, col: col ? mix(col, DIRT.sand.col, 0.4) : DIRT.sand.col };
  }
  if (name === 'mud') return { kind: 'mud', amount: 0.8, col: col ?? DIRT.mud.col };
  if (name === 'soil' || name === 'ash' || name === 'tephra') {
    // (soil wet from the rain but not yet mud: a little; dry on a dry day: dust)
    const P = w.puddles;
    const c = Math.floor(x / w.h) + w.nx * Math.floor(z / w.h);
    const damp = (P?.depth?.[c] ?? 0) > 0.0005 || (o.rain ?? 0) > 0;
    if (damp) return { kind: 'mud', amount: 0.25, col: col ? mix(col, DIRT.mud.col, 0.5) : DIRT.mud.col };
    if ((o.RH ?? 0.5) < 0.65) return { kind: 'dust', amount: name === 'ash' ? 0.8 : 0.45, col: col ? mix(col, DIRT.dust.col, 0.5) : DIRT.dust.col };
  }
  return null;
}
const mix = (a, b, t) => [0, 1, 2].map((k) => a[k] + (b[k] - a[k]) * t);

/**
 * The weather at a man at p (his feet), heading yaw: the env for stepBodyWeather from the world (w)
 * and the scene's weather settings (sim/weather.js). o: { blood (the floor's fresh blood decals,
 * gathered once a round), impacts (recent wave impacts), cars }.
 */
export function sampleEnv(w, weather = {}, p, o = {}) {
  const Tamb = weather.ambient ?? w?.ambient ?? 15;
  let T = Tamb;
  let wind = [0, 0];
  // (WP-HAIRWIND: whether his wind is the air's grid's (its own gusts) or the weather's (render/bodyWeatherFx.js puts the
  // weather's gusts on it each frame: sim/wind.js gustAt, as the scenes' flags and flames have them))
  let fromAir = false;
  const wv = weatherWind(weather);
  const W0 = [wv[0], wv[2]];
  // (the air's own where it has run (sim/air.js w.windNow): sheltered by walls, round corners; else the weather's)
  if (w?.vx && w.anx && w.windNow) {
    const A = airAt(w, [p[0], p[1] + 1.2, p[2]], o._air ?? (o._air = {}));
    if (A.inside) {
      T = Number.isFinite(A.T) ? A.T : Tamb;
      wind = [A.vx, A.vz];
      fromAir = true;
    } else wind = W0;
  } else wind = W0;
  if (o.indoor) wind = [0, 0];
  const precip = Math.max(0, weather.rain ?? 0);
  const share = weather.freezingRain ? 0 : snowShare(Tamb);
  const rain = precip * (1 - share), snow = precip * share;
  const RH = Math.min(1, Math.max(weather.humidity ?? 0.5, precip > 0 ? 0.85 : 0, (weather.fog ?? 0) * 0.98));
  // the drops' slant (rain ~6.5 m/s, snow ~1 m/s: with the wind)
  const vt = share > 0.5 ? 1 : 6.5;
  const open = o.indoor ? 0 : skyOpen(w, [p[0], p[1] + 1.85, p[2]], [wind[0], -vt, wind[1]]);
  // the sun on him: by day, as clear as the sky is, not in the shade of a roof
  // (the sun's height by the sky's clock, sim/clock.js: full at 50° and over; no clock: noon)
  const clk = timeOf(weather);
  const day = clk.known ? Math.max(0, Math.min(1, Math.sin((clk.elevation * Math.PI) / 180) / 0.766)) : 1;
  const sun = (weather.sunshine ?? 1) * 750 * day * (1 - 0.85 * Math.min(1, precip / 4)) * (1 - 0.8 * (weather.fog ?? 0)) * (open > 0.5 ? 1 : 0.15);
  let water = 0;
  try {
    water = w?.mat ? waterAtFeet(w, p[0], p[2], p[1])?.depth ?? 0 : 0;
  } catch {
    water = 0;
  }
  let puddle = 0, snowDepth = 0;
  if (w?.h && w.nx) {
    const cx = Math.floor(p[0] / w.h), cz = Math.floor(p[2] / w.h);
    if (cx >= 0 && cz >= 0 && cx < w.nx && cz < w.nz) puddle = w.puddles?.depth?.[cx + w.nx * cz] ?? 0;
    snowDepth = w.snow?.depthAt ? w.snow.depthAt(p[0], p[2]) : 0;
  }
  const ground = groundDirt(w, p, { blood: o.blood, rain: rain * open, RH });
  // splashes: a wave breaking near him; a car going by fast through a puddle or water
  let splash = null;
  for (const I of o.impacts ?? []) {
    const d = Math.hypot(I.p[0] - p[0], I.p[2] - p[2]);
    if (d > (I.r ?? 0.5) + 1.5) continue;
    const a = Math.min(1, (I.spray ?? 1) / 8) * (1 - d / ((I.r ?? 0.5) + 1.5));
    if (!splash || a > splash.amount) splash = { amount: a, dir: d > 0.1 ? [(I.p[0] - p[0]) / d, (I.p[2] - p[2]) / d] : null };
  }
  for (const c of o.cars ?? []) {
    const cx = c.x ?? c.p?.[0], cz = c.z ?? c.p?.[2];
    if (cx == null) continue;
    const d = Math.hypot(cx - p[0], cz - p[2]);
    const v = Math.hypot(c.u ?? 0, c.v ?? 0) || Math.hypot(c.vel?.[0] ?? 0, c.vel?.[2] ?? 0);
    if (d > 4 || v < 4 || !w?.h) continue;
    const ci = Math.floor(cx / w.h) + w.nx * Math.floor(cz / w.h);
    const wetRoad = (w.puddles?.depth?.[ci] ?? 0) > 0.002 || mudAt(w, cx, cz) > 0.4;
    if (!wetRoad) continue;
    const a = Math.min(1, (v - 4) / 10) * (1 - d / 4) * 0.6;
    if (!splash || a > splash.amount) splash = { amount: a, dir: d > 0.1 ? [(cx - p[0]) / d, (cz - p[2]) / d] : null, low: true, mud: mudAt(w, cx, cz) };
  }
  return { indoor: !!o.indoor, T, RH, sun, rain, snow, wind, gust: gustShare(weather, Math.hypot(wind[0], wind[1])), fromAir, open, water, puddle, snowDepth, ground, splash };
}

/* ---------- creatures: one value each ---------- */
/** A dog's or an animal's weather. */
export function createCreatureWeather(phase = simRandom()) {
  return { wet: 0, snow: 0, mud: 0, mudCol: DIRT.mud.col.slice(), inWater: 0, shake: 0, shakeFrom: 0, acc: (((phase % 1) + 1) % 1) / BW.rate, version: 0, drip: 0, wx: { wet: 0, snow: 0 } };
}

/**
 * One step of a creature's weather (env as stepBodyWeather's; act: { speed, height (m, its
 * back's), dt }); its shake-off when it leaves the water soaked (or is heavy with snow), `shake`
 * the seconds of it left. Its fur's values (wx: { wet, snow }: the mud clotting it as wet does).
 * st.covering (sim/coatShed.js coveringOf: fur when none): how fast it sheds its wet and mud (WP-FEATHERMUD:
 * feathers faster than fur, a waterfowl's water fastest; rules/coverings.json).
 */
export function stepCreatureWeather(st, env, act, dt) {
  if (!(dt > 0)) return st;
  const h = Math.max(0.15, act.height ?? 0.5);
  const T = env.T ?? 15, open = clamp01(env.open ?? 1);
  const water = Math.max(0, env.water ?? 0);
  const inNow = act.swim ? 1 : water > 0.04 ? Math.min(1, water / h) : 0;
  const rain = env.rain ?? 0, snow = env.snow ?? 0;
  const sh = shedOf(st.covering);
  // in the water: soaked to the line, the mud washed off
  if (inNow > 0) {
    st.wet = Math.max(st.wet, inNow * sh.soak);
    st.mud *= Math.exp(-dt * 0.4 * inNow);
    st.snow *= 1 - inNow;
  }
  st.wet = Math.min(1, st.wet + BW.wetK * rain * 0.55 * open * dt * sh.soak);
  if (snow > 0 && T < 1.5) st.snow = Math.min(1, st.snow + BW.snowK * snow * 0.5 * open * dt);
  const melt = Math.min(st.snow, (Math.max(0, T - 0.5) * BW.meltK * (1 + (env.sun ?? 0) / 350) + 0.0002) * dt);
  st.snow -= melt;
  st.wet = Math.min(1, st.wet + melt * 0.5);
  if (inNow <= 0) st.wet = Math.max(0, st.wet - dryRate(env) * 0.8 * dt * sh.dry);
  // the shake-off: out of the water soaked, or snowed on heavily
  if (st.shake <= 0 && ((st.inWater > 0.25 && inNow <= 0 && st.wet > 0.4) || st.snow > 0.55)) {
    st.shake = BW.shakeS;
    st.shakeFrom = st.wet;
    st.shakeSnow = st.snow;
    st.drip = 40;
  }
  if (st.shake > 0) {
    const k = Math.min(st.shake, dt) / BW.shakeS;
    st.wet = Math.max(0, st.wet - st.shakeFrom * 0.6 * k);
    st.snow = Math.max(0, st.snow - (st.shakeSnow ?? 0) * 0.9 * k);
    st.mud = Math.max(0, st.mud - st.mud * 0.1 * k);
    st.shake = Math.max(0, st.shake - dt);
  }
  // the ground: its paws and legs, clotting its coat
  const G = env.ground, D = G?.kind ? DIRT[G.kind] : null;
  const speed = act.speed ?? 0;
  if (D && speed > 0) {
    const a = speed * dt * 0.05 * (G.wet && D.wet ? D.wet : D.sticky) * clamp01(G.amount ?? 0) * (0.6 / h);
    if (a > 0) {
      for (let c = 0; c < 3; c++) st.mudCol[c] += ((G.col ?? D.col)[c] - st.mudCol[c]) * Math.min(1, a / Math.max(0.01, st.mud + a));
      st.mud = Math.min(1, st.mud + a);
    }
  }
  if (st.mud > 0 && inNow <= 0) st.mud = Math.max(0, st.mud - rain * open * BW.washK * dt * sh.flake - BW.flake * 0.2 * dt * sh.flake);
  // (preening, the vane's smooth surface: feathers lose their mud whatever their wet; fur none)
  if (st.mud > 0 && sh.preen > 0) st.mud *= Math.exp(-sh.preen * dt);
  st.inWater = inNow;
  st.drip = Math.max(st.drip * Math.exp(-dt / 1.5), st.wet > 0.5 ? (st.wet - 0.5) * 8 : 0);
  st.wx.wet = Math.max(st.wet, 0.7 * st.mud);
  st.wx.snow = st.snow;
  st.version++;
  return st;
}
