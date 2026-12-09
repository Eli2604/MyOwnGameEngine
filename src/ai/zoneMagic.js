import { proficiency } from './skills.js';
import { breakPass } from '../sim/passThrough.js';

/**
 * The gravity and time spells (the Magic branch, ai/skills.js; cast through ai/magic.js castSpell,
 * so their cost, cooldown, cast clip and the look of the cast are every spell's). Each makes a zone
 * for a while: a gravity zone (sim/gravity.js) or a time zone (sim/timeZones.js), a sphere round
 * the point he aims at (o.at, or along o.dir to the first solid within REACH) or round himself
 * (o.self). What is in it feels it as it feels any zone: the men float, are pinned or slowed,
 * grenades hang, fire stops spreading (sim/zoneBodies.js, sim/explosions.js, the voxels' rates).
 *
 *  - gravity: weightless (0), light (the moon's 1.6 m/s²), heavy (30: pinned to the ground), lift
 *    (7 m/s² up: off a roof, out of cover), well (a pull of 12 m/s² to its middle: dragged into
 *    the open), push (25 m/s² out from it: thrown back);
 *  - time: slow (a quarter), haste (twice), stasis (frozen);
 *  - dispel: the spell zone nearest where he aims (within its reach) ends.
 *
 * Its radius and how long it lasts grow with his skill (the share of the Magic branch he has:
 * skills.js proficiency): radius × (0.7 + 0.6 s), duration × (0.6 + 0.8 s): at none, 8–9 s for
 * a zone that lasts (weightless, light, heavy, well, slow, haste, stasis: long enough to see and use),
 * up to 20 s at the most; lift (a throw upwards) and push (a blast) are short. It comes on over FADE_IN
 * s and goes over FADE_OUT s (the zone's fade: no jump at its start or end), its look a shimmer at
 * its edge (render/zoneFx.js), the cast's flash and colour (render/spellFx.js).
 *
 *   ZONE_SPELLS
 *   castZone(host, m, spell, o)     → { ok, why, zone }
 *   stepZoneSpells(host, dt)        the zones' fade in and out, their end
 *   dispelAt(w, p, r)               end the spell zone nearest p within r (true if one)
 *   zoneRadius(m, spell), zoneDuration(m, spell)
 */
export const REACH = 30;
export const FADE_IN = 0.4;
export const FADE_OUT = 0.6;
export const ZONE_SPELLS = {
  weightless: { kind: 'gravity', label: 'Weightless (cost 30, 12 s)', cost: 30, cooldown: 12, r: 4, dur: 14, zone: { strength: 0 } },
  light: { kind: 'gravity', label: 'Light gravity (cost 20, 10 s)', cost: 20, cooldown: 10, r: 5, dur: 14, zone: { strength: 1.62, dirY: -1 } },
  heavy: { kind: 'gravity', label: 'Heavy gravity (cost 30, 12 s)', cost: 30, cooldown: 12, r: 3.5, dur: 14, zone: { strength: 30, dirY: -1 } },
  lift: { kind: 'gravity', label: 'Lift (cost 35, 14 s)', cost: 35, cooldown: 14, r: 3.5, dur: 4, zone: { strength: 7, dirY: 1 } },
  well: { kind: 'gravity', label: 'Gravity well (cost 40, 16 s)', cost: 40, cooldown: 16, r: 6, dur: 14, zone: { strength: 12, radial: 'in' } },
  push: { kind: 'gravity', label: 'Gravity push (cost 35, 14 s)', cost: 35, cooldown: 14, r: 5, dur: 1.5, zone: { strength: 25, radial: 'out' } },
  slow: { kind: 'time', label: 'Slow time (cost 35, 15 s)', cost: 35, cooldown: 15, r: 5, dur: 15, zone: { rate: 0.25 } },
  haste: { kind: 'time', label: 'Haste (cost 35, 18 s)', cost: 35, cooldown: 18, r: 4, dur: 14, zone: { rate: 2 } },
  stasis: { kind: 'time', label: 'Stasis (cost 50, 25 s)', cost: 50, cooldown: 25, r: 2.5, dur: 15, zone: { rate: 0 } },
  dispel: { kind: 'dispel', label: 'Dispel a zone (cost 15, 3 s)', cost: 15, cooldown: 3, r: 6 },
};

const skillOf = (m) => (m.magicSkill ?? proficiency(m, 'magic'));
export const zoneRadius = (m, spell) => ZONE_SPELLS[spell].r * (0.7 + 0.6 * skillOf(m));
export const zoneDuration = (m, spell) => (ZONE_SPELLS[spell].dur ?? 0) * (0.6 + 0.8 * skillOf(m));

/** Where an aimed zone goes: o.at, or along o.dir from his eyes to the first solid (or REACH). */
function aimPoint(host, m, o) {
  if (o.at) return o.at.slice();
  const eye = [m.p[0], m.p[1] + 1.5, m.p[2]];
  const d = o.dir ?? [Math.sin(m.yaw ?? 0), 0, Math.cos(m.yaw ?? 0)];
  const solid = host.solid ?? (() => false);
  for (let t = 1; t <= REACH; t += 0.25) {
    const q = [eye[0] + d[0] * t, eye[1] + d[1] * t, eye[2] + d[2] * t];
    if (solid(q[0], q[1], q[2])) return [eye[0] + d[0] * (t - 0.3), eye[1] + d[1] * (t - 0.3), eye[2] + d[2] * (t - 0.3)];
  }
  return [eye[0] + d[0] * REACH, eye[1] + d[1] * REACH, eye[2] + d[2] * REACH];
}

/** Start a zone spell (ai/magic.js castSpell has checked he can, and takes its cost). */
export function castZone(host, m, spell, o = {}) {
  const S = ZONE_SPELLS[spell];
  const w = host.world;
  const now = w.time ?? 0;
  if (!S) return { ok: false, why: 'no such spell' };
  const c = o.self ? [m.p[0], m.p[1] + 1, m.p[2]] : aimPoint(host, m, o);
  if (S.kind === 'dispel') {
    const r = o.r ?? zoneRadius(m, spell);
    if (!dispelAt(w, c, r, now)) return { ok: false, why: 'no spell there to dispel' };
    return { ok: true, at: c };
  }
  // (aimed with a circle of his own (o.r: ai/magic.js spellAim): as wide as he made it)
  const r = o.r ?? zoneRadius(m, spell);
  const params = { shape: 'sphere', width: 2 * r, height: 2 * r, depth: 2 * r, edge: Math.min(r * 0.5, 0.6 + 0.15 * r), dirX: 0, dirY: -1, dirZ: 0, strength: 9.81, ...S.zone };
  // (a push reaches past its circle by half its soft edge: on the circle's line it is at half strength, not
  // faded to nothing a metre inside it; its pull falls off from the middle: sim/gravity.js PUSH_CORE)
  if (S.zone.radial === 'out') {
    params.circle = r;
    params.width = params.height = params.depth = 2 * r + params.edge;
  }
  const Z = { params, c, across: [1, 0, 0], fade: 0, spell, by: m };
  const list = S.kind === 'time' ? 'timeZones' : 'gravityZones';
  (w[list] ??= []).push(Z);
  const dur = zoneDuration(m, spell);
  (w.zoneSpells ??= []).push({ spell, kind: S.kind, Z, list, t0: now, until: now + FADE_IN + dur + FADE_OUT, by: m });
  (w.events ??= []).push({ type: 'zoneSpell', name: spell, pos: c.slice(), r, time: now, until: now + dur });
  return { ok: true, at: c, zone: Z };
}

/** End the spell zone nearest p within r (fading out at once). */
export function dispelAt(w, p, r = 6, now = w.time ?? 0) {
  let best = null, bd = Infinity;
  for (const q of w.zoneSpells ?? []) {
    if (q.dispelled) continue;
    const d = Math.hypot(q.Z.c[0] - p[0], q.Z.c[1] - p[1], q.Z.c[2] - p[2]) - q.Z.params.width / 2;
    if (d < r && d < bd) (bd = d), (best = q);
  }
  // (a wall made fluid nearer than any zone: broken, sim/passThrough.js: it sets at once, whoever is in it hurt)
  if (w.passAreas?.length) {
    const near = w.passAreas.filter((A) => A.state === 'open' && !A.broken).map((A) => Math.hypot(A.c[0] - p[0], A.c[1] + 1 - p[1], A.c[2] - p[2]) - A.sHalf);
    if (near.length && Math.min(...near) < Math.min(r, bd) && breakPass(w, p, r)) return true;
  }
  if (!best) return false;
  best.dispelled = true;
  best.until = Math.min(best.until, now + FADE_OUT * 0.5);
  (w.events ??= []).push({ type: 'dispel', name: best.spell, pos: best.Z.c.slice(), time: now });
  return true;
}

/** Each step: the spell zones fading in and out, gone at their end (the lists left empty: none at all, the fast path). */
export function stepZoneSpells(host, dt) {
  const w = host.world;
  const Q = w.zoneSpells;
  if (!Q?.length) return;
  const now = w.time ?? 0;
  const keep = [];
  for (const q of Q) {
    const u = Math.min(1, (now - q.t0) / FADE_IN);
    const out = Math.min(1, Math.max(0, (q.until - now) / (q.dispelled ? FADE_OUT * 0.5 : FADE_OUT)));
    const f = Math.min(u, out);
    q.Z.fade = f * f * (3 - 2 * f);
    if (now < q.until) {
      keep.push(q);
      continue;
    }
    const L = w[q.list];
    const i = L ? L.indexOf(q.Z) : -1;
    if (i >= 0) L.splice(i, 1);
    if (L && !L.length) w[q.list] = undefined;
    (w.events ??= []).push({ type: 'zoneSpellEnd', name: q.spell, pos: q.Z.c.slice(), time: now });
  }
  w.zoneSpells = keep;
  void dt;
}
