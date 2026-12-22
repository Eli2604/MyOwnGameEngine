import { MATERIALS } from './materials.js';
import { STORE } from './rainPuddles.js';
import { emitSound } from '../ai/perception.js';

/**
 * Mud after rain (PLAN3 S). Soil and grass ground that the rain has soaked (the puddles' field,
 * sim/rainPuddles.js: the top's room for water used up, or water standing on it) turns to mud
 * over minutes: faster where it is trodden (the turf broken: sim/trails.js), slower under turf
 * whose roots hold it. It dries back over hours once the rain stops and the ground drains.
 *
 * w.mud: { m: per column 0 (firm) … 1 (deep, sticky mud), top: the column's ground voxel, cap: its
 * room for water (m), version }. What it does:
 *  - walking: slower (the feet sink and slip): × (1 − 0.45 m);
 *  - the step: a squelch and the suck of the boot pulling out (audio/footsteps.js 'mud'),
 *    louder than on firm ground; footprints left (w.footprints, render/groundMarks.js) that fill
 *    and fade as it dries;
 *  - filth (stepIn): the boots, then the trousers (deeper mud, splashing), the whole of a man who
 *    crawls or falls in it take mud on, wet and dark, drying paler; wading washes it off
 *    (operator/shader.js uMud, the player's HUD).
 */
const GROUNDS = new Set(['soil', 'grass', 'mud']);
export const MUD = { form: 1 / 600, dryS: 3 * 3600, slow: 0.45, printEvery: 0.75 };
const MAX_PRINTS = 1500;

function mudOf(w) {
  const P = w.puddles;
  if (!P) return null;
  if (!w.mud || w.mud.layoutV !== P.seenGeom) {
    const n = P.top.length;
    const M = (w.mud ??= { m: new Float32Array(n), acc: 0, version: 0 });
    M.top = P.top;
    M.cap = new Float32Array(n);
    M.ground = new Uint8Array(n);
    M.grass = new Uint8Array(n);
    for (let c = 0; c < n; c++) {
      const i = P.top[c];
      if (i < 0 || !w.mat[i]) continue;
      const name = MATERIALS[w.mat[i]].name;
      if (!GROUNDS.has(name)) continue;
      M.ground[c] = 1;
      M.grass[c] = name === 'grass' ? 1 : 0;
      M.cap[c] = (STORE[name] ?? 8) / 1000;
    }
    M.layoutV = P.seenGeom;
  }
  return w.mud;
}

/** Every step: soaked ground turning to mud, mud drying (once a second). */
export function stepMud(sim, dt) {
  const w = sim.world;
  if (!w.puddles && !w.mud) return;
  const M = mudOf(w);
  if (!M) return;
  M.acc += dt;
  if (M.acc < 1) return;
  const t = M.acc;
  M.acc = 0;
  const P = w.puddles;
  const T = w.trails;
  const raining = (sim.weather?.rain ?? 0) > 0;
  let any = false;
  for (let c = 0; c < M.m.length; c++) {
    if (!M.ground[c]) continue;
    const sat = M.cap[c] > 0 ? 1 - P.store[c] / M.cap[c] : 1;
    const wet = P.depth[c] > 0.0005 || sat > 0.97;
    let m = M.m[c];
    if (wet) {
      // (turf holds it together; trodden turf no longer: sim/trails.js)
      const k = M.grass[c] ? 0.35 + 0.65 * Math.min(1, (T?.press[c] ?? 0) * 1.5) : 1;
      m = Math.min(1, m + MUD.form * k * t * (P.depth[c] > 0.002 ? 1.5 : 1));
    } else if (m > 0 && !raining) m = Math.max(0, m - t / MUD.dryS);
    if (m !== M.m[c]) any = true;
    M.m[c] = m;
  }
  if (any) M.version++;
  // the footprints filling in and fading as it dries
  const F = w.footprints;
  if (F?.length && (w.time ?? 0) - F[0].t > 1800) w.footprints = F.filter((f) => (w.time ?? 0) - f.t < 1800);
}

/** How muddy it is at (x, z) (0..1). */
export function mudAt(w, x, z) {
  const M = w.mud;
  if (!M) return 0;
  const cx = Math.floor(x / w.h), cz = Math.floor(z / w.h);
  if (cx < 0 || cz < 0 || cx >= w.nx || cz >= w.nz) return 0;
  return M.m[cx + w.nx * cz];
}

/** The pace in mud: × this. */
export const mudSlow = (m) => 1 - MUD.slow * Math.min(1, Math.max(0, m));

/**
 * A man walking dist m at p (feet), facing yaw, this step (b: { mud: his state, crawl, wading
 * depth, slide (0..1: sliding on the ground: his seat and legs drag, his cloth soils more) }):
 * his footprints in the mud, the mud on him, washed off in water, drying. Returns his state
 * { boots, legs, body, wet, stride, side }.
 */
export function stepIn(w, b, p, yaw, dist, dt) {
  const st = (b.mud ??= { boots: 0, legs: 0, body: 0, wet: 1, stride: 0, side: 1 });
  const m = mudAt(w, p[0], p[2]);
  // washed off wading; drying (paler), flaking off over hours
  const wade = b.wading ?? 0;
  if (wade > 0.1) {
    const k = Math.min(1, dt * 0.5 * Math.min(1, wade / 0.3) * (1 + dist * 4));
    st.boots *= 1 - k;
    if (wade > 0.5) st.legs *= 1 - k;
    if (wade > 1) st.body *= 1 - k;
  }
  st.wet = Math.max(0, st.wet - dt / 1800);
  const flake = dt / (4 * 3600);
  st.boots = Math.max(0, st.boots - flake);
  st.legs = Math.max(0, st.legs - flake);
  st.body = Math.max(0, st.body - flake);
  if (m > 0.15 && dist > 0) {
    st.boots = Math.min(1, st.boots + dist * 0.12 * m);
    if (m > 0.5) st.legs = Math.min(1, st.legs + dist * 0.05 * (m - 0.4) * (1 + (b.speed ?? 1) / 3));
    if (b.crawl) st.body = Math.min(1, st.body + dist * 0.2 * m);
    // sliding: his seat, legs and boots drag through the mud, his cloth soils more
    const slide = Math.max(0, Math.min(1, b.slide ?? 0));
    if (slide > 0) {
      const k = dist * m * slide * (1 + (b.speed ?? 1) / 4);
      st.boots = Math.min(1, st.boots + 0.2 * k);
      st.legs = Math.min(1, st.legs + 0.16 * k);
      st.body = Math.min(1, st.body + (b.crawl ? 0.2 : 0.14) * k);
    }
    st.wet = 1;
    // footprints, left and right, a stride apart (sliding: a smear of his boots and seat)
    st.stride += dist;
    if (st.stride >= (b.crawl ? 0.5 : slide > 0 ? 0.3 : MUD.printEvery)) {
      st.stride = 0;
      st.side = slide > 0 ? 0 : -st.side;
      const c = Math.cos(yaw), s = Math.sin(yaw);
      const F = (w.footprints ??= []);
      F.push({ p: [p[0] + c * 0.11 * st.side, p[1], p[2] - s * 0.11 * st.side], yaw, t: w.time ?? 0, depth: m, crawl: !!b.crawl, ...(slide > 0 ? { slide: 1 } : {}) });
      if (F.length > MAX_PRINTS) F.shift();
      w.footprintsV = (w.footprintsV ?? 0) + 1;
      // the squelch (heard by the guards: louder than a step on firm soil)
      const dB = 40 + 12 * m + 8 * Math.min(1, (b.speed ?? 1) / 3);
      if (b.emit !== false) emitSound(w, { pos: [p[0], p[1], p[2]], loudness_dB: dB, kind: 'footstep', source: b.source ?? null });
      st.squelch = dB;
    }
  } else st.stride = 0;
  return st;
}
