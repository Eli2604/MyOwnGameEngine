import { periodMan, hasRadio } from '../ai/comms.js';
import { PRIMARY } from '../ai/loadout.js';

/**
 * A scene's ambience from what is in it (PLAN3 DX): what the place can sound like, read off the
 * world, not set per scene. Nothing military where there is nothing military: gunfire only where
 * there are guns, radio traffic only where someone carries a set, engines only where there are
 * vehicles; the walk-through's firefighter kit (its breathing set, its hiss and clicks) not in a
 * place of a time before it (the arena's knights, the samurai, the docks of the 1780s).
 *
 * sceneAmbience(w, o): { period (every man of a time before radio, or the place's era < 1900),
 * guns, radios, engines, outdoors, birds (outdoors, by day, something growing, no shot or blast
 * for a while, no songbirds of its own: sim/forestLife.js), crowd (the people near the listener:
 * the murmur of a street, a market), city }. Cheap (a pass over the men, the cars, the city's
 * agents near): the walk recomputes it every couple of seconds (walk/walk.js).
 * sceneKit(w): 'civilian' for a place of a time before the firefighter's kit, else null (the
 * scene's own walkKit decides).
 */
export function sceneAmbience(w, o = {}) {
  const men = (w.enemies ?? []).filter((e) => !e.dead);
  const era = w.era ?? null;
  const period = (era != null && era < 1900) || (men.length > 0 && men.every((e) => periodMan(e, era)));
  const guns = !period && (men.some((e) => isGun(e.kit?.primary ?? 'rifle') || isGun(e.kit?.sidearm)) || !!w.mountedGuns?.length || !!o.playerGun);
  const radios = !period && men.some(hasRadio);
  const engines = !!(w.cars?.length || w.helis?.length || (w.floats ?? []).some((f) => f.motor || f.row?.motor) || w.rail || w.terminal);
  const outdoors = !o.indoors && !w.vacuum && o.exposure !== 'indoor';
  const hour = o.hour ?? 12;
  const day = hour > 5.5 && hour < 20.5;
  const growing = !!(w.trees?.length || /grass|leaves|soil|mud|needles|twigs/.test(o.ground ?? '') || w.foliage);
  const quiet = (w.time ?? 0) - lastLoud(w) > 25;
  const birds = outdoors && day && growing && quiet && !w.songbirds && !(o.rain > 0.3) && !(o.wind > 12);
  let crowd = 0;
  const lp = o.listener;
  if (w.city?.agents && lp && !w.city.view) {
    for (const a of w.city.agents) if (!a.gone && !a.inCar && a.p && Math.abs(a.p[0] - lp[0]) < 25 && Math.abs(a.p[2] - lp[2]) < 25) crowd++;
  }
  if (lp) for (const e of men) if (!e.squad && Math.abs(e.p[0] - lp[0]) < 15 && Math.abs(e.p[2] - lp[2]) < 15) crowd += 0.5;
  return { period, guns, radios, engines, outdoors, birds, crowd: Math.round(crowd), city: !!w.city };
}

const isGun = (k) => {
  if (!k || k === 'none') return false;
  const P = PRIMARY[k];
  return P ? !P.sword && !!P.mag : /pistol|rifle|carbine|smg|\bmg\b|shotgun|sniper/.test(k);
};

/** The time of the last shot or blast heard in the world (birds go quiet after it). */
function lastLoud(w) {
  const E = w.events ?? [];
  if ((w._loudSeen ?? 0) > E.length) w._loudSeen = 0;
  for (let i = w._loudSeen ?? 0; i < E.length; i++) if (E[i].type === 'shot' || E[i].type === 'explosion' || E[i].type === 'cannon') w._loudT = E[i].time ?? w.time;
  w._loudSeen = E.length;
  return w._loudT ?? -Infinity;
}

/** The walk-through's kit in a place: 'civilian' where every man is of a time before it (or the place's era is), else null. */
export function sceneKit(w) {
  if (!w) return null;
  if (w.era != null && w.era < 1900) return 'civilian';
  const men = (w.enemies ?? []).filter((e) => !e.dead && (e.squad || e.outfit));
  return men.length && men.every((e) => periodMan(e, w.era ?? null)) ? 'civilian' : null;
}
