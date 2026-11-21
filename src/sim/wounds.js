import { headcamStrike } from '../ai/intel.js';
import { hitAt, pathThrough, PENETRATION, WOUND_TYPE, toLocal } from './anatomy.js';
import { projectileCandles } from './candleHits.js';
import { radioStrike } from '../ai/comms.js';
import { MATERIALS } from './materials.js';
import { emitSound, LOUDNESS } from '../ai/perception.js';
import { F_FALLING } from './world.js';
import { boatShot } from './boats.js';
import { cellsShot } from './batteries.js';
import { sideOf, hostile, PLAYER_SIDE } from '../ai/sides.js';
import { armourPen, armourDamageK } from '../ai/loadout.js';
import { rayAnimal, hurtAnimal } from './fear.js';
import { SPECIES } from '../models/animal.js';

/** What a round does to an animal (health points; a tiger has ~340, a shark ~250). */
const BEAST_DMG = { rifle: 30, carbine: 26, mg: 34, marksman: 45, shotgun: 40, pistol: 16, secondary: 24, arrow: 20 };
/** An animal's body for a round (m): a big cat's, a fox-sized one's; the small ones are too small to aim at. */
const beastR = (a) => {
  const kg = (SPECIES[a.species]?.kg ?? 0) * (a.size ?? 1) ** 3;
  return kg >= 8 ? 0.22 + 0.0016 * Math.min(kg, 250) : 0;
};
/** Where a round going d from `from` meets water (the sea, or water in the voxels) before maxT: { t, p } or null. */
function waterEntry(w, from, d, maxT) {
  const sea = w.sea && !w.vacuum && !w.sea.ship ? w.sea.level : -Infinity;
  for (let t = 0.3; t < maxT; t += 0.4) {
    const p = [from[0] + d[0] * t, from[1] + d[1] * t, from[2] + d[2] * t];
    if (p[1] < sea) return { t, p: [p[0], sea, p[2]] };
    const i = w.voxelAt(...p);
    if (i >= 0 && w.mat[i] && MATERIALS[w.mat[i]].name === 'water') return { t, p };
  }
  return null;
}

/**
 * Wounds, blood and bullets.
 *
 *  - Where a shot or an arrow lands on someone decides what it does: the head is
 *    usually fatal; the torso bleeds hard; an arm (the hands that hold the rifle)
 *    stops them firing; a leg makes them limp, both legs and they can only crawl.
 *  - A wound bleeds: health drains at a rate set by the wound, slowing as the
 *    bleeding clots. Blood drips from the wound (a trail where they go), sprays
 *    onto the wall or floor behind a hit, and soaks into their clothes there.
 *  - Bullets and arrows that hit a wall leave a hole (a decal); glass breaks.
 *  - What hits matters as much as where (WEAPONS): a rifle round, the gunner's heavier
 *    round, the compact secondary's pistol-calibre round, a knife, grenade fragments, an
 *    arrow each do their own damage and bleeding.
 *  - Body armour (e.armour: plates front and back; e.helmet: a helmet) stops most rounds to the torso (a
 *    bruise, no wound), the heavier ones less often; a knife cannot get through a plate.
 *    The helmet (unless knocked off) turns some rounds and most fragments.
 *
 * Blood on surfaces and bullet holes are decals (world.decals); falling drops are
 * world.drops, stepped here; the renderer draws both (render/blood.js).
 */
const ZONES = {
  // damage per hit (bullet / arrow), bleeding (health per second), what it does
  head: { bullet: 160, arrow: 120, bleed: 4 },
  torso: { bullet: 55, arrow: 45, bleed: 2.2 },
  armL: { bullet: 28, arrow: 22, bleed: 0.9 },
  armR: { bullet: 28, arrow: 22, bleed: 0.9 },
  legL: { bullet: 32, arrow: 26, bleed: 1.1 },
  legR: { bullet: 32, arrow: 26, bleed: 1.1 },
};

/**
 * Weapons, relative to a rifle round: damage, how often it gets through a plate (pen), how
 * often through the helmet (penHelmet), and how much the wound bleeds.
 */
export const WEAPONS = {
  rifle: { dmg: 1, pen: 0.3, penHelmet: 0.7, bleed: 1 }, // 5.56 mm
  mg: { dmg: 1.25, pen: 0.55, penHelmet: 0.8, bleed: 1.15 }, // the gunner's 7.62 mm
  marksman: { dmg: 1.3, pen: 0.55, penHelmet: 0.8, bleed: 1.15 }, // a marksman rifle's 7.62 mm (ai/loadout.js)
  carbine: { dmg: 0.7, pen: 0.05, penHelmet: 0.4, bleed: 0.9 }, // the compact secondary, pistol calibre
  shotgun: { dmg: 1.5, pen: 0.02, penHelmet: 0.15, bleed: 1.3 }, // 12 gauge buckshot: hard close in, no use against plates
  pistol: { dmg: 0.65, pen: 0.03, penHelmet: 0.35, bleed: 0.85 }, // 9 mm from a pistol
  knife: { dmg: 0.75, pen: 0, penHelmet: 0, bleed: 1.7 },
  // swords: a cut opens what it meets (no use against plates or a helmet; a limb, the neck: deep)
  longsword: { dmg: 0.95, pen: 0.04, penHelmet: 0.1, bleed: 2 },
  katana: { dmg: 1, pen: 0.02, penHelmet: 0.05, bleed: 2.3 },
  machete: { dmg: 0.85, pen: 0.01, penHelmet: 0.03, bleed: 1.9 }, // a broad, heavy blade: chops more than it slices
  fist: { dmg: 0.2, pen: 0, penHelmet: 0, bleed: 0.1 }, // hand-to-hand (ai/melee.js): bruises, no bleeding to speak of
  fragment: { dmg: 0.5, pen: 0.1, penHelmet: 0.25, bleed: 1 },
  arrow: { dmg: 1, pen: 0.05, penHelmet: 0.2, bleed: 1.2 },
};
const weaponOf = (kind) => WEAPONS[kind === 'bullet' ? 'rifle' : kind] ?? WEAPONS.rifle;

/** Did armour stop it? (torso: the plates; head: the helmet, if still on) */
export function armourStops(e, zone, kind, rand = Math.random) {
  const W = weaponOf(kind);
  // (a level from his loadout, ai/loadout.js ARMOUR: a soft vest, heavy armour with side plates and
  // shoulders; 'plates' or a plain e.armour: the plate carrier, the weapon's pen as it is)
  const lvl = e.armourLevel;
  if (lvl && lvl !== 'plates' && zone !== 'head') {
    const pen = armourPen(lvl, zone, kind, W.pen);
    return pen == null ? false : rand() > pen;
  }
  if (zone === 'torso' && e.armour) return rand() > W.pen;
  if (zone === 'head' && e.helmet && !e.helmetOff && kind !== 'knife') return rand() > W.penHelmet;
  return false;
}

/** Which part of a standing person at e (facing e.yaw) a point p is in, or null if it misses. */
export function hitZone(e, p) {
  // a man well under water (ai/dive.js): a rifle round loses its energy within a metre of water
  if (e.submerged > 0.9) return null;
  // the segment of his body the point is in, as he stands, crouches or lies (sim/anatomy.js);
  // its old zone: head, torso, armL / armR, legL / legR (his own left and right)
  return hitAt(e, p)?.seg.zone ?? null;
}

/**
 * Someone is hit in `zone` by a `kind` (a WEAPONS name; 'bullet' is a rifle round) coming
 * along dir. Stopped by armour: a bruise ({ stopped: true }), no wound.
 */
export function wound(sim, e, zone, kind, p, dir, opts = {}) {
  const w = sim.world;
  const Z = ZONES[zone];
  const W = weaponOf(kind);
  // through his radio (a handheld on his chest, a manpack in his pack: ai/comms.js): the set is
  // gone, and it took some of the round
  const radio = zone === 'torso' && kind !== 'knife' && kind !== 'fist' && radioStrike(e, p, dir);
  if (radio) w.events.push({ type: 'radioHit', pos: p.slice(), time: w.time, name: e.unit ?? '' });
  // through the camera on his headset (ai/intel.js): his view no longer reaches the command
  if (zone === 'head' && kind !== 'knife' && kind !== 'fist' && headcamStrike(e, p)) w.events.push({ type: 'radioHit', pos: p.slice(), time: w.time, name: 'headcam' });
  // (a blade put in where the armour is not: opts.underArmour)
  if (!opts.underArmour && armourStops(e, zone, kind, () => sim.rand())) {
    sim.ai?.damage(e, kind === 'knife' ? 2 : 6 * W.dmg);
    e.lastHitT = w.time;
    w.events.push({ type: 'armourHit', pos: p.slice(), time: w.time, name: zone === 'head' ? 'helmet' : 'plate' });
    return { stopped: true };
  }
  e.wounds ??= {};
  e.wounds[zone] = (e.wounds[zone] ?? 0) + 1;
  // what it went through (sim/anatomy.js): the segment, the bone, the vessels cut, the organs, at
  // the place it went in (in his own frame: where the wound is on him, wherever he goes)
  const rec = anatomyRecord(e, zone, kind, p, dir);
  if (rec) (e.woundList ??= []).push({ ...rec, t: w.time });
  e.bleed = (e.bleed ?? 0) + Z.bleed * W.bleed;
  e.lastHitT = w.time;
  e.stains ??= [];
  e.stains.push({ zone, at: [p[0] - e.p[0], p[1] - e.p[1], p[2] - e.p[2]], t: w.time });
  if (zone === 'armL' || zone === 'armR') e.canFire = false; // a hand that cannot hold the rifle
  const legs = (e.wounds.legL ?? 0) + (e.wounds.legR ?? 0);
  e.speedFactor = legs >= 2 || (e.wounds.legL && e.wounds.legR) ? 0.18 : legs ? 0.45 : 1;
  e.crawling = !!(e.wounds.legL && e.wounds.legR);
  // (what got through his armour there still does less: ai/loadout.js armourDamageK)
  sim.ai?.damage(e, (kind === 'arrow' ? Z.arrow : Z.bullet * W.dmg) * armourDamageK(e.armourLevel, zone) * (radio ? 0.6 : 1));
  // the spray behind the wound, onto whatever is there
  splatter(sim, p, dir, (zone === 'head' ? 2.2 : zone === 'torso' ? 1.6 : 1) * (kind === 'knife' ? 0.6 : 1));
  w.events.push({ type: 'enemyHit', pos: p.slice(), time: w.time, name: zone });
  return Z;
}

/** Blood thrown from p along dir: onto the first surfaces it meets, and drops falling to the floor. */
export function splatter(sim, p, dir, amount = 1) {
  const w = sim.world;
  const l = Math.hypot(...dir) || 1;
  const d = dir.map((v) => v / l);
  for (let k = 0; k < Math.round(6 * amount); k++) {
    // a cone of droplets behind the wound
    const s = [d[0] + (sim.rand() - 0.5) * 0.7, d[1] + (sim.rand() - 0.5) * 0.7 - 0.1, d[2] + (sim.rand() - 0.5) * 0.7];
    const hit = raySolid(w, p, s, 1.8);
    if (hit) addDecal(w, hit.p, hit.n, (0.04 + sim.rand() * 0.1) * Math.sqrt(amount), 'blood');
  }
  for (let k = 0; k < Math.round(5 * amount); k++)
    w.drops.push({ p: p.slice(), v: [d[0] * 2 + (sim.rand() - 0.5), d[1] * 2 + sim.rand(), d[2] * 2 + (sim.rand() - 0.5)], life: 3 });
}

/** A mark on a surface: blood, or a bullet / arrow hole. */
export function addDecal(w, p, n, r, kind, tone = null) {
  w.decals.push({ p: p.slice(), n: n.slice(), r, kind, t: w.time, seed: Math.random(), ...(tone ? { tone } : {}) });
  if (w.decals.length > 900) w.decals.splice(0, w.decals.length - 900);
  w.decalVersion = (w.decalVersion ?? 0) + 1;
}

/**
 * What each round leaves the muzzle with: speed (m/s) and energy (J). For the sound (the report,
 * the crack of a supersonic round going past: audio/physics.js gunshot, bulletPass) and for what
 * it does to what it hits (a ricochet off steel or stone).
 */
export const BALLISTICS = {
  rifle: { v: 910, E: 1750 },
  carbine: { v: 880, E: 1500 },
  mg: { v: 850, E: 3500 },
  marksman: { v: 830, E: 3300 },
  shotgun: { v: 400, E: 2800 },
  pistol: { v: 330, E: 450 }, // (a heavy 9 mm load: subsonic)
  arrow: { v: 60, E: 90 },
};

/** What a surface is to a round: 'metal', 'stone' (concrete, brick, rock), 'wood', 'glass', 'soft' (soil, cloth, foam). */
export function surfaceClass(M) {
  if (!M) return 'soft';
  if (M.shatterTemp !== undefined && M.shatterTemp !== Infinity) return 'glass';
  if (M.density > 4000) return 'metal';
  if (M.brittle || (M.density > 1600 && !M.combustible)) return 'stone';
  if (M.combustible && M.density > 300) return 'wood';
  return 'soft';
}

/** The colour of a bullet hole in each (the chipped ring round it: the bare stuff underneath). */
const HOLE_TONE = { metal: [0.1, 0.1, 0.11], stone: [0.03, 0.03, 0.03], wood: [0.08, 0.05, 0.03], soft: [0.04, 0.035, 0.03] };
const CHIP_TONE = { metal: [0.78, 0.78, 0.8], stone: [0.65, 0.65, 0.65], wood: [0.72, 0.56, 0.36] };

/** The first solid along a ray (≤ max m): the point on its surface and the face normal. */
export function raySolid(w, from, dir, max) {
  const l = Math.hypot(...dir) || 1;
  const d = dir.map((v) => v / l);
  const step = w.h * 0.35;
  let prev = from.slice();
  for (let t = step; t < max; t += step) {
    const p = [from[0] + d[0] * t, from[1] + d[1] * t, from[2] + d[2] * t];
    if (p[0] < 0 || p[1] < 0 || p[2] < 0 || p[0] >= w.size[0] || p[1] >= w.size[1] || p[2] >= w.size[2]) return null;
    const i = w.voxelAt(...p);
    if (i >= 0 && w.mat[i] && !(MATERIALS[w.mat[i]].fluidity >= 0.95)) {
      // which face was crossed: the axis on which the voxel changed
      const a = w.coords(i);
      const b = [Math.floor(prev[0] / w.h), Math.floor(prev[1] / w.h), Math.floor(prev[2] / w.h)];
      const n = [0, 0, 0];
      let ax = 0;
      for (let k = 0; k < 3; k++) if (a[k] !== b[k]) ax = k;
      n[ax] = Math.sign(b[ax] - a[ax]) || -Math.sign(d[ax]) || 1;
      // the surface point: on that face
      const q = prev.slice();
      q[ax] = (a[ax] + (n[ax] > 0 ? 1 : 0)) * w.h + n[ax] * 0.004;
      return { p: q, n, i, t };
    }
    prev = p;
  }
  return null;
}

/**
 * A shot (hitscan, a rifle bullet) from `from` along `dir`: hits the first person
 * (by hit zone) or wall in its way. `shooter` is not hit. Returns what it hit.
 */
export function shoot(sim, from, dir, { shooter = null, player = null, range = 80, ignore = null, weapon = 'rifle' } = {}) {
  const w = sim.world;
  const l = Math.hypot(...dir) || 1;
  const d = dir.map((v) => v / l);
  const wall = raySolid(w, from, d, range);
  const maxT = wall ? wall.t : range;
  // people along the ray before the wall
  let best = null;
  for (let t = 0.2; t < maxT; t += 0.05) {
    const p = [from[0] + d[0] * t, from[1] + d[1] * t, from[2] + d[2] * t];
    for (const e of w.enemies) {
      if (e === shooter || e.dead || ignore?.(e)) continue;
      if (Math.abs(p[0] - e.p[0]) > 0.4 || Math.abs(p[2] - e.p[2]) > 0.4) continue;
      const z = hitZone(e, p);
      if (z) {
        best = { enemy: e, zone: z, p };
        break;
      }
    }
    if (best) break;
    const bird = sim.phoenixAI?.hitAt(p);
    if (bird) {
      best = { phoenix: bird.f, zone: bird.k, mult: bird.zone.mult, p };
      break;
    }
    if (player) {
      const dx = p[0] - player.p[0];
      const dz = p[2] - player.p[2];
      const dy = p[1] - player.p[1];
      if (dx * dx + dz * dz < 0.07 && dy > 0 && dy < 1.8) {
        best = { player: true, zone: dy > 1.5 ? 'head' : dy > 0.95 ? 'torso' : 'legs', p };
        break;
      }
    }
  }
  // a dragon on the ray, nearer than whoever (or whatever) it would hit: its hit zones (ai/dragon.js)
  const tNear = best ? Math.hypot(best.p[0] - from[0], best.p[1] - from[1], best.p[2] - from[2]) : maxT;
  const dr = sim.dragonAI?.shot?.(from, d, tNear, 'bullet');
  if (dr) best = { dragon: dr.dragon, zone: dr.k, p: dr.p };
  // a helicopter's part nearer still (ai/helicopter.js: not the shooter's own)
  const tH = best ? Math.hypot(best.p[0] - from[0], best.p[1] - from[1], best.p[2] - from[2]) : maxT;
  const he = sim.heliAI?.shot?.(from, d, tH, weapon, shooter);
  if (he) best = { heli: he.heli, zone: he.k, p: he.p };
  // a boat's hull nearer still (sim/boats.js: the round holes its planking; its own voxels are
  // the wall it hit while it is at its berth)
  const tB = best ? Math.hypot(best.p[0] - from[0], best.p[1] - from[1], best.p[2] - from[2]) : wall ? wall.t + w.h : range;
  const bo = w.floats?.length ? boatShot(sim, from, d, tB, weapon) : null;
  if (bo) best = { boat: bo.boat, zone: 'hull', p: bo.p, holes: bo.holes };
  // a frigate's hull under way nearer still (src/ship/frigateWorld.js shipShot: her voxels are stashed, not the wall)
  const tF = best ? Math.hypot(best.p[0] - from[0], best.p[1] - from[1], best.p[2] - from[2]) : wall ? wall.t : range;
  const fr = sim.shipShot && w.frigates?.length ? sim.shipShot(from, d, tF, weapon) : null;
  if (fr) best = { ship: fr.F, zone: 'hull', p: fr.p };
  // into the water: a crack and a spout (what a shark and a school shy from: sim/fear.js); a round
  // goes no more than ~1.5 m on in the water
  const tW = best ? Math.hypot(best.p[0] - from[0], best.p[1] - from[1], best.p[2] - from[2]) : wall ? wall.t : range;
  const wet = (w.sea || w.marine) ? waterEntry(w, from, d, tW) : null;
  if (wet) {
    emitSound(w, { pos: wet.p, loudness_dB: 120, kind: 'shotWater', source: shooter ?? player ?? null });
    w.events.push({ type: 'splash', pos: wet.p.slice(), time: w.time, name: 'a round into the water', size: 0.12 });
  }
  // an animal nearer (a big cat, a shark, a big fish): hurt (it flees, a predator loses its nerve)
  {
    const tA = Math.min(tW, wet ? wet.t + 1.5 : Infinity);
    const an = w.animals?.length ? rayAnimal(w.animals, from, d, tA, beastR) : null;
    const sea = w.marine?.big?.length ? rayAnimal(w.marine.big, from, d, an ? an.t : tA, (a) => a.radius ?? 0) : null;
    const hit = sea ?? an;
    if (hit) {
      hurtAnimal(w, hit.a, BEAST_DMG[weapon] ?? 25, from);
      best = { animal: hit.a, p: hit.p, zone: 'body' };
    }
  }
  // the report (ai/perception.js): a rifle's crack carries kilometres (who hears it goes to look only nearer)
  emitSound(w, { pos: from, loudness_dB: LOUDNESS[weapon] ?? LOUDNESS.rifle, kind: shooter ? 'enemy' : 'gunshot', source: shooter ?? player ?? null });
  // the ones it cracks past (within ~1.5 m of the round's way, not hit): they know they are shot at
  // (ai/evade.js; ai/retreatRadio.js: pinned down) — the shooter's enemies (ai/sides.js: yours,
  // or a soldier's: the teams fight each other), not his own side
  const by = shooter ? sideOf(shooter) : PLAYER_SIDE;
  {
    const end = best ? best.p : wall ? wall.p : [from[0] + d[0] * range, from[1] + d[1] * range, from[2] + d[2] * range];
    const L = Math.hypot(end[0] - from[0], end[1] - from[1], end[2] - from[2]);
    for (const e of w.enemies) {
      if (e.dead || e === best?.enemy || e === shooter || !hostile(by, sideOf(e))) continue;
      const r = [e.p[0] - from[0], e.p[1] + 1.1 - from[1], e.p[2] - from[2]];
      const t = Math.max(0, Math.min(L, r[0] * d[0] + r[1] * d[1] + r[2] * d[2]));
      if (Math.hypot(r[0] - d[0] * t, r[1] - d[1] * t, r[2] - d[2] * t) < 1.5) e.shotAt = { time: w.time, from: from.slice(), dir: d.slice() };
    }
  }
  const end = best ? best.p : wall ? wall.p : [from[0] + d[0] * range, from[1] + d[1] * range, from[2] + d[2] * range];
  w.tracers.push({ a: from.slice(), b: end.slice(), t: w.time });
  if (w.tracers.length > 40) w.tracers.shift();
  // the shot, for the sound: the report from the muzzle, the crack of the round past whoever it
  // goes by (audio/sound.js; your own shots you hear from the walk-through)
  const B = BALLISTICS[weapon] ?? BALLISTICS.rifle;
  // a candle or a wall torch on its way is knocked off (sim/candleHits.js); the round goes on
  projectileCandles(sim, from, end);
  w.events.push({ type: 'shot', pos: from.slice(), end: end.slice(), weapon, speed: B.v, energy: B.E, by: shooter ? 'ai' : 'player', time: w.time });
  if (best?.enemy) {
    best.wound = wound(sim, best.enemy, best.zone, weapon, best.p, d);
    return best;
  }
  if (best?.dragon || best?.heli || best?.boat || best?.animal || best?.ship) return best;
  if (best?.player) {
    best.weapon = weapon;
    return best;
  }
  if (best?.phoenix) {
    sim.phoenixAI.wound(best.phoenix, 22 * (best.mult ?? 1)); // (by its hit zone: ai/phoenix.js PHOENIX_ZONES)
    return best;
  }
  if (wall) {
    bulletHole(sim, wall, 'hole', { dir: d, weapon, range: range - wall.t });
    // through a car's thin skin into its battery pack (sim/batteries.js: the cells it holes short and go into runaway)
    const cells = cellsShot(sim, wall.p, d);
    return cells ? { wall, cells } : { wall };
  }
  return null;
}

/** A bullet (or an arrow) in a wall: a hole, chips of a brittle wall, glass breaks. */
export function bulletHole(sim, hit, kind = 'hole', o = {}) {
  const w = sim.world;
  const M = MATERIALS[w.mat[hit.i]];
  const cls = surfaceClass(M);
  if (cls === 'glass') {
    w.flags[hit.i] |= F_FALLING; // glass: the pane breaks
    w.structureDirty = true;
    sim.glassNoise?.(hit.i);
    return null;
  }
  const B = BALLISTICS[o.weapon ?? (kind === 'arrow' ? 'arrow' : 'rifle')] ?? BALLISTICS.rifle;
  // a round that meets steel or stone at a grazing angle glances off (a ricochet): no hole, a
  // bright scar, and it goes on with what it has left
  const d = o.dir;
  const cosI = d ? -(d[0] * hit.n[0] + d[1] * hit.n[1] + d[2] * hit.n[2]) : 1;
  const ricochet = kind === 'hole' && d && (cls === 'metal' || cls === 'stone') && cosI < 0.26 && sim.rand() < (cls === 'metal' ? 0.85 : 0.6);
  w.events.push({ type: 'bulletImpact', pos: hit.p.slice(), n: hit.n.slice(), material: M.name, surface: cls, energy: B.E, speed: B.v, ricochet, kind, time: w.time });
  if (ricochet) {
    addDecal(w, hit.p, hit.n, 0.02, 'chip', CHIP_TONE[cls]);
    const r = [d[0] + 2 * cosI * hit.n[0], d[1] + 2 * cosI * hit.n[1], d[2] + 2 * cosI * hit.n[2]];
    // (a little off the mirror direction, and lower: it tumbles)
    for (let k = 0; k < 3; k++) r[k] += (sim.rand() - 0.5) * 0.25;
    const left = Math.max(0, (o.range ?? 40) * 0.5);
    const from = [hit.p[0] + hit.n[0] * 0.01, hit.p[1] + hit.n[1] * 0.01, hit.p[2] + hit.n[2] * 0.01];
    const next = left > 1 ? raySolid(w, from, r, left) : null;
    const end = next ? next.p : [from[0] + r[0] * left, from[1] + r[1] * left, from[2] + r[2] * left];
    w.tracers.push({ a: from, b: end.slice(), t: w.time });
    if (w.tracers.length > 40) w.tracers.shift();
    // (its whine as it goes: audio/sound.js; slower now, tumbling)
    w.events.push({ type: 'shot', pos: from, end: end.slice(), weapon: o.weapon ?? 'rifle', speed: B.v * 0.6, energy: B.E * 0.3, by: 'ricochet', time: w.time });
    if (next && (o.bounces ?? 0) < 1) bulletHole(sim, next, 'hole', { ...o, dir: r.map((v) => v / Math.hypot(...r)), range: left - next.t, bounces: (o.bounces ?? 0) + 1 });
    return { ricochet: true };
  }
  addDecal(w, hit.p, hit.n, kind === 'arrow' ? 0.02 : 0.013, kind, kind === 'hole' ? HOLE_TONE[cls] : null);
  // spalled round the hole (stone), splinters (wood), the bright bare steel round a dent (metal)
  const chip = cls === 'stone' ? (M.brittle ? 0.5 : 0.3) : cls === 'wood' ? 0.6 : cls === 'metal' ? 0.9 : 0;
  if (kind === 'hole' && sim.rand() < chip) addDecal(w, hit.p, hit.n, cls === 'metal' ? 0.02 : 0.035, 'chip', CHIP_TONE[cls]);
  return null;
}

/**
 * A wound's anatomy (sim/anatomy.js): { seg, zone, kind, type (penetrating, stab, cut, blunt),
 * at (where it went in, his own frame), dir, bone, boneName, vessels, organs, effects, bleed
 * (L/min of what is cut), depth }. Null where no segment of him is there.
 */
export function anatomyRecord(e, zone, kind, p, dir) {
  if (!p) return null;
  const P = hitAt(e, p);
  if (!P) return null;
  const d = dir && Math.hypot(...dir) > 0 ? dir : [0, 0, 1];
  const depth = PENETRATION[kind] ?? 0.3;
  const path = depth > 0 ? pathThrough(e, P, p, d, depth) : { bone: false, vessels: [], organs: [], bleed: 0, effects: [], depthIn: 0 };
  return { seg: P.seg.id, zone, kind, type: WOUND_TYPE[kind] ?? 'penetrating', at: toLocal(e, p), dir: d.slice(), depth: path.depthIn, bone: path.bone, boneName: path.boneName ?? null, vessels: path.vessels, organs: path.organs, effects: path.effects, bleed: path.bleed };
}

/** Every step: wounds bleed (health drains, drops fall), drops land as stains. */
export function stepWounds(sim, dt) {
  const w = sim.world;
  for (const e of w.enemies) {
    if (!e.bleed || e.bleed <= 0.01) continue;
    if (!e.dead) sim.ai?.damage(e, e.bleed * dt);
    // a wound clots slowly; a dead body stops bleeding soon
    e.bleed *= Math.exp(-dt / (e.dead ? 8 : 60));
    if (sim.rand() < dt * Math.min(6, e.bleed * 1.5)) {
      const s = e.stains?.[e.stains.length - 1];
      const from = s ? [e.p[0] + s.at[0], e.p[1] + s.at[1], e.p[2] + s.at[2]] : [e.p[0], e.p[1] + 1, e.p[2]];
      w.drops.push({ p: from, v: [(sim.rand() - 0.5) * 0.3, 0, (sim.rand() - 0.5) * 0.3], life: 3 });
    }
  }
  const keep = [];
  for (const d of w.drops) {
    d.v[1] -= 9.81 * dt;
    const to = [d.p[0] + d.v[0] * dt, d.p[1] + d.v[1] * dt, d.p[2] + d.v[2] * dt];
    const hit = raySolid(w, d.p, [to[0] - d.p[0], to[1] - d.p[1], to[2] - d.p[2]], Math.hypot(to[0] - d.p[0], to[1] - d.p[1], to[2] - d.p[2]) + w.h * 0.4);
    d.life -= dt;
    if (hit) addDecal(w, hit.p, hit.n, 0.018 + Math.random() * 0.03, 'blood');
    else if (d.life > 0 && to[1] > 0) {
      d.p = to;
      keep.push(d);
    }
  }
  w.drops = keep;
}
