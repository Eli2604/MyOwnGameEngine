/**
 * The movie scripts' end: the fly-through of their scene's town (FEAT-478, WP-FLYTHROUGH; tools/authoring/makeFlyThrough.mjs,
 * src/cinema/flyThrough.js) put into the scene as data, filmed in the page and its frame rate measured while it plays
 * (FEAT-477: scripts/fpsLog.mjs). Shared by scripts/islandsFromPlace.mjs and scripts/movieScene.mjs.
 *
 *   sceneFlight(file, zone, { parks })   the flight made for a place of a scene file and put into it → flightForZone's
 *   flightFrames(made, { fps, maxSec })  the camera at each frame (sampled from its keys as the 🎬 Movie plays it), in the
 *                                        place's frame: [{ t, cam, target }]
 *   shootFlight(shots, made, write)      each frame shot in the page (SceneShots.shot), written by write(i, png) → count
 *   playFlight(tab, made, maxSec)        the flight played live in the page (its Movie sequence: cinema/director.js
 *                                        playMovie) while the frame rate is measured → frameStats, or null
 *   shiftPark(plan, dx, dz)              a park plan moved into a place's frame (the region's → the place's)
 */
import { sampleKeys } from '../src/cinema/keyframes.js';
import { FLY_RULES } from '../src/cinema/flyThrough.js';
import { flightForZone } from '../tools/authoring/makeFlyThrough.mjs';
import { startProbe, FPS_RULES } from './fpsLog.mjs';

/** The flight made for a place of a scene file (its start place by default) and put into it. */
export function sceneFlight(file, zone = null, { parks = null } = {}) {
  const S = file.scene ?? file;
  return flightForZone(S, zone ?? S.startZone ?? Object.keys(S.zones ?? {})[0], { parks });
}

/** The camera at each frame of the flight (its keys sampled as the Movie plays them), in the place's frame. */
export function flightFrames(made, { fps = FLY_RULES.film.fps, maxSec = FLY_RULES.film.maxSec, worldH = 0 } = {}) {
  const C = made.camera;
  const o = [C.x ?? 0, worldH + (C.y ?? 0), C.z ?? 0];
  const dur = Math.min(made.flight.duration, maxSec);
  const n = Math.max(2, Math.round(dur * fps));
  const out = [];
  for (let i = 0; i < n; i++) {
    const t = (dur * i) / (n - 1);
    const k = sampleKeys(C.keys, t, { spline: C.params?.path !== 'linear' });
    out.push({ t, cam: k.pos.map((v, c) => Math.round((v + o[c]) * 100) / 100), target: k.target.map((v, c) => Math.round((v + o[c]) * 100) / 100) });
  }
  return out;
}

/** Each frame of the flight shot in the page (a SceneShots: shot(cam, target, frames)), written by write(i, png). */
export async function shootFlight(shots, made, write, opts = {}) {
  let i = 0;
  for (const f of flightFrames(made, opts)) await write(++i, await shots.shot(f.cam, f.target, 2), f);
  return i;
}

/**
 * The flight played live in the page (its place's Movie sequence, cinema/director.js playMovie: the world running, its
 * people and traffic, the LOD ladder bringing the near ones up) while the frame rate is measured; stopped after its
 * length (at most the rules' flightMaxSec). → frameStats, or null when it could not be played.
 */
export async function playFlight(tab, made, maxSec = FPS_RULES.flightMaxSec) {
  if (!tab?.evaluate) return null;
  const name = made.sequence.name;
  const ok = await tab.evaluate(`(async () => { const D = window.fire?.view?.cinema; if (!D) return false; await D.playMovie({ sequence: ${JSON.stringify(name)} }); return D.kind === 'movie'; })()`, 60e3).catch(() => false);
  if (!ok) return null;
  const stop = await startProbe(tab);
  await new Promise((r) => setTimeout(r, Math.min(made.flight.duration, maxSec) * 1000));
  const stats = await stop();
  await tab.evaluate('(() => { const D = window.fire?.view?.cinema; if (D?.active) D.stop(); return true; })()', 30e3).catch(() => {});
  return stats;
}

/** A park plan (src/world/gen/city/parks.js parkPlan) moved by (dx, dz): the region's frame into a place's. */
export function shiftPark(plan, dx, dz) {
  const P = ([x, z]) => [x + dx, z + dz];
  const L = (l) => (l ? { ...l, points: l.points.map(P) } : l);
  return {
    ...plan,
    rect: plan.rect ? [plan.rect[0] + dx, plan.rect[1] + dz, plan.rect[2] + dx, plan.rect[3] + dz] : plan.rect,
    centre: plan.centre ? P(plan.centre) : plan.centre,
    gates: (plan.gates ?? []).map(P),
    paths: (plan.paths ?? []).map(L),
    loops: Object.fromEntries(Object.entries(plan.loops ?? {}).map(([k, l]) => [k, L(l)])),
    play: (plan.play ?? []).map((q) => ({ ...q, c: P(q.c) })),
    water: (plan.water ?? []).map((q) => ({ ...q, c: P(q.c) })),
    areas: (plan.areas ?? []).map((q) => ({ ...q, c: P(q.c) })),
  };
}
