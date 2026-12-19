/**
 * The light the eyes see by (ai/perception.js ambientLight): each step the sky's light
 * (w.skyLight: the sun's height, the moon and its phase, the cloud cover; underground none), and
 * a few times a second the local lights (w.lightPts: { p, I, s, indoor }, a point light, and
 * w.carBeams, the headlights):
 *  - fires: the burning voxels, sampled by the burn pass (sim.fireSamples), gathered in 3 m cells;
 *  - the wall torches, braziers and candles (w.heaters with light, lit);
 *  - the lamps (furniture with a light, lit and whole); the flood lights and the flares come as
 *    beams (w.lampBeams: sim/alarms.js, out with the power: sim/surveil.js; w.flareBeams); a flood
 *    light under a ceiling lights its room too (a point light: what the walls throw back);
 *  - muzzle flashes (the shot events of the last moment; a suppressed weapon's, faint);
 *  - the cars with the engine running, by night: their headlights ahead;
 *  - a lit room's windows: a glow just outside them (a dark yard by a lit window is not dark).
 * Pure but for the world; cheap (a few dozen lights, rebuilt every LIGHTS_DT).
 */
import { skyLightOf, indoorsOf, localLight, LIGHT } from '../ai/perception.js';
import { cloudCover } from './clouds.js';
import { lightCtxOf } from '../models/lightWhen.js';
import { carLampOn } from '../models/pieceLightWorld.js';

const { max, min, sqrt } = Math;
/** How often the local lights are gathered again (s). */
export const LIGHTS_DT = 0.25;
/** At most this many fire lights (the largest). */
const MAX_FIRES = 48;
/** How long a muzzle flash lights (s), how far back the events are read. */
export const FLASH_T = 0.3;

/** The sky's light now (0..1): underground none, an indoor world lit, else by the sky (perception skyLightOf). */
export function skyLight(sim) {
  const w = sim.world;
  if (w.dark) return LIGHT.underground;
  const S = sim.sky;
  if (!S) return 1;
  return skyLightOf(S, cloudCover(sim.weather ?? {}));
}

/** A wall torch's, a brazier's, a candle's light by its power (W). */
export function flameLight(power = 1500) {
  const k = sqrt(max(0, power) / 1500);
  return { I: min(1, 0.55 + 0.45 * k), s: min(4, 0.6 + 2 * k) };
}

/** The fires as lights: the sampled burning voxels (x, y, z voxel triples) in 3 m cells. */
export function fireLights(w, samples) {
  if (!samples?.length) return [];
  const h = w.h ?? 0.1, C = 3;
  const cells = new Map();
  for (let k = 0; k + 2 < samples.length; k += 3) {
    const x = (samples[k] + 0.5) * h, y = (samples[k + 1] + 0.5) * h, z = (samples[k + 2] + 0.5) * h;
    const key = `${Math.floor(x / C)},${Math.floor(y / C)},${Math.floor(z / C)}`;
    const c = cells.get(key) ?? cells.set(key, [0, 0, 0, 0]).get(key);
    c[0] += x;
    c[1] += y;
    c[2] += z;
    c[3]++;
  }
  // (each sample stands for SAMPLE burning voxels; a cell's fire the bigger the more of them)
  const out = [];
  for (const c of cells.values()) {
    const n = c[3] * FIRE_SAMPLE;
    out.push({ p: [c[0] / c[3], c[1] / c[3] + 0.4, c[2] / c[3]], I: min(1, 0.6 + 0.05 * sqrt(n)), s: min(8, 1.5 + 0.35 * sqrt(n)), kind: 'fire' });
  }
  out.sort((a, b) => b.s - a.s);
  return out.slice(0, MAX_FIRES);
}
/** One burning voxel in this many is sampled for the fires' light (sim/simulation.js). */
export const FIRE_SAMPLE = 8;

/** The headlights of a car with its engine running: a beam ahead (yaw 0 faces +x). */
export function headlights(c) {
  const L = c.spec?.length ?? 4.4, yaw = c.yaw ?? 0;
  const f = [Math.cos(yaw), 0, -Math.sin(yaw)];
  return { from: [c.x + f[0] * L * 0.5, (c.y ?? 0) + 0.7, c.z + f[2] * L * 0.5], dir: [f[0] * 0.995, -0.1, f[2] * 0.995], range: 45, cone: 0.38, owner: c };
}

/** Gather the local lights (w.lightPts, w.carBeams) and the sky's light; o.force: now. */
export function stepLights(sim, dt, o = {}) {
  const w = sim.world;
  w.skyLight = skyLight(sim);
  const ctx = lightCtxOf({ sky: sim.sky, weather: sim.weather, dark: w.dark });
  w.lightCtx = ctx;
  const t = w.time ?? 0;
  if (!o.force && t - (w.lightsT ?? -Infinity) < LIGHTS_DT) return;
  w.lightsT = t;
  const pts = [];
  const ins = (p) => indoorsOf(w, p);
  // fires
  for (const q of fireLights(w, sim.fireSamples)) pts.push({ ...q, indoor: ins(q.p) });
  // wall torches, braziers, candles
  for (const ht of w.heaters ?? []) {
    if (!ht.light || ht.on === false || !(ht.power > 0) || !ht.pos) continue;
    pts.push({ p: ht.pos, ...flameLight(ht.power), indoor: ins(ht.pos), kind: ht.kind ?? 'torch' });
  }
  // lamps (a lamp, a chandelier: lit and whole)
  for (const P of w.furniture ?? []) {
    if (!P.lit || P.state !== 'ok' || !P.lightAt) continue;
    const r = P.def?.light?.range ?? 6;
    pts.push({ p: P.lightAt, I: 0.9, s: r / 2.5, indoor: ins(P.lightAt), kind: 'lamp' });
  }
  // a flood light under a ceiling (a room's light, sim/alarms.js; out with its power): its beam lights
  // what is in it, and the room round it by what its walls and ceiling throw back. Counted as a beam
  // only, a guard at the monitors in the lit guard room was in the dark: he put his light on, and
  // through the glazed front the team saw it from 40 m in the first second (surveilPost, PLAN3 DI)
  for (const L of w.lamps ?? []) {
    if (!L.on || !L.p || !ins(L.p)) continue;
    pts.push({ p: L.p, I: min(1, 0.6 + 0.3 * (L.intensity ?? 1)), s: max(2, (L.range ?? 4) / 1.5), indoor: true, kind: 'room' });
  }
  // muzzle flashes (the events of the last moment, newest last)
  const ev = w.events ?? [];
  for (let k = ev.length - 1, n = 0; k >= 0 && n < 400; k--, n++) {
    const e = ev[k];
    if (!(e.time >= t - FLASH_T)) break;
    if (e.type !== 'shot' || !e.pos || e.by === 'ricochet' || e.by === 'through') continue;
    const quiet = /suppress|bow/.test(e.weapon ?? '');
    pts.push({ p: e.pos, I: quiet ? 0.35 : 1, s: quiet ? 1 : 4, indoor: ins(e.pos), kind: 'flash' });
  }
  // a lit room's windows: a glow outside them (from the lights in the room)
  if (pts.length && w.windows?.length && w.skyLight < 0.3) {
    const inside = pts.filter((q) => q.indoor);
    if (inside.length) {
      const room = { lightPts: inside };
      for (const W of w.windows) {
        const P = W.params ?? {}, g = W.glass ?? {};
        if ((g.curtain ?? P.curtain ?? 0) >= 0.9 || (g.blind ?? P.blind ?? 0) >= 0.95) continue;
        const c = [W.origin[0], W.origin[1] + (P.height ?? 1.4) / 2, W.origin[2]];
        const back = [c[0] - W.out[0] * 1.2, c[1], c[2] - W.out[2] * 1.2];
        const Lin = localLight(room, back, true);
        if (Lin < 0.15) continue;
        const out = [c[0] + W.out[0] * 0.6, c[1], c[2] + W.out[2] * 0.6];
        pts.push({ p: out, I: 0.6 * Lin, s: 1 + 0.6 * (P.width ?? 1.2), indoor: false, kind: 'window' });
      }
    }
  }
  w.lightPts = pts;
  // headlights: the cars with the engine running whose lamp schedule is on now (models/pieceLightWorld.js)
  const beams = [];
  for (const c of w.cars ?? []) if (c.running && !c.wreck && Number.isFinite(c.x) && carLampOn(c, 'head', ctx)) beams.push(headlights(c));
  w.carBeams = beams;
}
