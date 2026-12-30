import { headcamStrike } from '../ai/intel.js';
import { voiceOf, vocalState } from '../audio/voice.js';
import { hitAt, pathThrough, PENETRATION, WOUND_TYPE, toLocal } from './anatomy.js';
import { projectileCandles } from './candleHits.js';
import { radioStrike } from '../ai/comms.js';
import { MATERIALS } from './materials.js';
import { emitSound, LOUDNESS } from '../ai/perception.js';
import { F_FALLING, F_ANCHOR } from './world.js';
import { BALLISTIC, ballisticClass, resolveImpact, impactFx, ricochetChance } from './ballistics.js';
import { boatShot } from './boats.js';
import { cellsShot } from './batteries.js';
import { sideOf, hostile, PLAYER_SIDE } from '../ai/sides.js';
import { armourPen, armourDamageK } from '../ai/loadout.js';
import { headPen, shieldStrike } from '../ai/agentKit.js';
import { GEAR_MUNITIONS, munitionE } from '../ai/gearRigs.js';
import { bleedIntoWater, BLOOD } from './bloodWater.js';
import { waterSurfaceAt } from './stirrers.js';
import { rayAnimal, hurtAnimal } from './fear.js';
import { dogHitBody, hurtDog } from './dogs.js';
import { SPECIES } from '../models/animal.js';
import { creatureZoneAt } from '../models/creatureZones.js';
import { zoneScale, userZone, extraZoneAt, itemZoneSet, toItemFrame, strikeZone } from './itemZones.js';
import { HUMAN_SEG_ZONE, humanSimZone } from '../models/humanZones.js';
import { setOnFire } from './bodyHarm.js';
import { timeRateAt } from './timeZones.js';
import { markDamaged } from './collapse.js';
import { PASS, roundThrough, passRipple } from './passThrough.js';
import { simRandom } from './rng.js';
import { walkCells } from './raycast.js';
import { roundThroughLines } from './lines.js';
import { tyreShot, holeTyre } from './tyres.js';
import { FAILURE, failureOf, studShareAt } from './failure.js';
import { raiseDust } from './groundDust.js';
import { markHit } from './hitMarks.js';

/** A round's way into a time zone slower than this: it crawls through it as a projectile (sim/explosions.js 'round'). */
export const CRAWL_RATE = 0.6;

/**
 * Where a round's way (from, unit d, up to max m) first goes into a slow time zone (rate under
 * CRAWL_RATE: sim/timeZones.js), or null. Looked along in quarter metres (only with zones about).
 */
export function slowZoneOnRay(w, from, d, max) {
  if (!w.timeZones?.length) return null;
  const p = [0, 0, 0];
  for (let t = 0; t <= max; t += 0.25) {
    p[0] = from[0] + d[0] * t;
    p[1] = from[1] + d[1] * t;
    p[2] = from[2] + d[2] * t;
    if (timeRateAt(w, p) < CRAWL_RATE) return { t, p: p.slice() };
  }
  return null;
}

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
  const st = Math.min(0.4, Math.max(0.1, w.h * 2));
  for (let t = 0.3; t < maxT; t += st) {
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
  hail: { dmg: 0.02, pen: 0, penHelmet: 0, bleed: 0 }, // a hailstone (sim/hail.js: × its energy in J, the hit's dmgK)
  glass: { dmg: 0.2, pen: 0, penHelmet: 0, bleed: 0.9 },
  sting: { dmg: 0.02, pen: 0, penHelmet: 0, bleed: 0 }, // a bee's sting (sim/insects.js: a guard's at a man by its hive): a smart, a swelling
  shard: { dmg: 0.55, pen: 0, penHelmet: 0, bleed: 1.5 }, // a shard of glass held as a knife (sim/glassHurt.js shardStab: × its size, dmgK) // a deep cut by broken glass (sim/glassHurt.js: × what got through, dmgK)
  fragment: { dmg: 0.5, pen: 0.1, penHelmet: 0.25, bleed: 1 },
  arrow: { dmg: 1, pen: 0.05, penHelmet: 0.2, bleed: 1.2 },
  // the hand weapons of the Agent tab (ai/agentKit.js HAND_WEAPONS; PLAN3 EV): blades cut and bleed, points go
  // deep, axes chop, maces and hammers bruise and break through plate as a blow (their pen), bolts as arrows harder
  dagger: { dmg: 0.8, pen: 0.04, penHelmet: 0.02, bleed: 1.8 },
  shortsword: { dmg: 0.9, pen: 0.03, penHelmet: 0.06, bleed: 1.9 },
  twoHander: { dmg: 1.2, pen: 0.06, penHelmet: 0.15, bleed: 2.2 },
  sabre: { dmg: 0.9, pen: 0.02, penHelmet: 0.05, bleed: 2.1 },
  rapier: { dmg: 0.85, pen: 0.05, penHelmet: 0.03, bleed: 1.6 },
  wakizashi: { dmg: 0.85, pen: 0.02, penHelmet: 0.04, bleed: 2 },
  gladius: { dmg: 0.95, pen: 0.04, penHelmet: 0.05, bleed: 2 },
  spear: { dmg: 1, pen: 0.08, penHelmet: 0.08, bleed: 1.9 },
  bannerSpear: { dmg: 1, pen: 0.08, penHelmet: 0.08, bleed: 1.9 },
  pike: { dmg: 1.05, pen: 0.1, penHelmet: 0.1, bleed: 1.9 },
  halberd: { dmg: 1.3, pen: 0.2, penHelmet: 0.3, bleed: 2 },
  handAxe: { dmg: 0.9, pen: 0.05, penHelmet: 0.12, bleed: 1.8 },
  battleAxe: { dmg: 1.15, pen: 0.1, penHelmet: 0.22, bleed: 2 },
  warAxe: { dmg: 1.35, pen: 0.18, penHelmet: 0.35, bleed: 2.2 },
  goedendag: { dmg: 1.2, pen: 0.3, penHelmet: 0.4, bleed: 1.1 },
  mace: { dmg: 1.05, pen: 0.35, penHelmet: 0.45, bleed: 0.7 },
  warHammer: { dmg: 1.1, pen: 0.45, penHelmet: 0.55, bleed: 0.8 },
  bolt: { dmg: 1.2, pen: 0.12, penHelmet: 0.3, bleed: 1.3 },
  shuriken: { dmg: 0.5, pen: 0.1, penHelmet: 0.05, bleed: 1.6 }, // a thrown star: light and fast, cuts as it spins
  };
const weaponOf = (kind) => WEAPONS[kind === 'bullet' ? 'rifle' : kind] ?? WEAPONS.rifle;

/**
 * Did armour stop it? (torso: the plates; head: the helmet, if still on.) First his armour layers and his headgear
 * as the Agent tab chose them (ai/agentKit.js: m.gearArmour, the chance a blow of the kind gets through every layer
 * at the zone; m.headgear's), then his loadout's.
 */
export function armourStops(e, zone, kind, rand = simRandom) {
  const W = weaponOf(kind);
  const G = e.gearArmour?.[zone];
  if (G && rand() > (G.pen[kind === 'bullet' ? 'rifle' : kind] ?? G.pen.rifle ?? 1)) return true;
  if (zone === 'head' && e.headgear && !e.helmetOff) {
    // (an object on his head protects by what it is made of when its kit item has no table: FEAT-198 e)
    const p = headPen(e.headgear, kind, e.headStop ?? null);
    if (p != null) return rand() > p;
  }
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
  // (a round with little left, off a wall or through one: a plate or a helmet stops it as a pistol round)
  let dmgK = opts.dmgK ?? 1;
  // his shield (ai/agentKit.js shieldStrike, PLAN3 EV): a missile from his front meets it by its angle and its stuff
  // (sim/ballistics.js resolveImpact): it glances, sticks, or comes through with what it has left
  if (e.shield?.kind && dir && !opts.underArmour && !opts.noShield) {
    const S = shieldStrike(e, zone, kind, dir, { v: opts.v ?? null, E: opts.E ?? null, rand: () => sim.rand() });
    if (S && S.outcome !== 'through') {
      e.lastHitT = w.time;
      w.events.push({ type: 'shieldHit', pos: p.slice(), time: w.time, name: e.shield.kind, outcome: S.outcome, kind });
      return { stopped: true, shield: S.outcome };
    }
    if (S) dmgK *= Math.max(0.1, Math.min(1, S.k ?? 1));
  }
  // (his armour layers meet a cut too: mail where the plates are not; the takedown's knife at the neck goes past them)
  const layered = opts.underArmour && !opts.bare && e.gearArmour?.[zone];
  if ((!opts.underArmour || layered) && armourStops(e, zone, dmgK < 0.5 && kind !== 'knife' ? 'pistol' : kind, () => sim.rand())) {
    sim.ai?.damage(e, kind === 'knife' ? 2 : 6 * W.dmg);
    e.lastHitT = w.time;
    w.events.push({ type: 'armourHit', pos: p.slice(), time: w.time, name: zone === 'head' ? 'helmet' : e.gearArmour?.[zone] ? e.gearArmour[zone].layers.at(-1) : 'plate' });
    return { stopped: true };
  }
  // the user's zone there (the Rig's, FEAT-172): its × over the table's, its hit points and effect
  const uz = opts.userZone ?? (itemZoneSet('human') ? userZone('human', HUMAN_SEG_ZONE[hitAt(e, p)?.seg.id] ?? null) : null);
  dmgK *= opts.userZone ? opts.userZone.multiplier : uz ? zoneScale('human', uz.id) : 1;
  e.wounds ??= {};
  e.wounds[zone] = (e.wounds[zone] ?? 0) + 1;
  // what it went through (sim/anatomy.js): the segment, the bone, the vessels cut, the organs, at
  // the place it went in (in his own frame: where the wound is on him, wherever he goes)
  const rec = anatomyRecord(e, zone, kind, p, dir);
  if (rec) (e.woundList ??= []).push({ ...rec, t: w.time });
  // (what it leaves on him where it struck: the wound on his skin, the blood, the hole in his clothes; FEAT-273, sim/hitMarks.js)
  markHit(e, p, kind, { dir, dmg: W.dmg * dmgK, t: w.time });
  e.bleed = (e.bleed ?? 0) + Z.bleed * W.bleed;
  e.lastHitT = w.time;
  e.stains ??= [];
  e.stains.push({ zone, at: [p[0] - e.p[0], p[1] - e.p[1], p[2] - e.p[2]], t: w.time });
  if (zone === 'armL' || zone === 'armR') e.canFire = false; // a hand that cannot hold the rifle
  const legs = (e.wounds.legL ?? 0) + (e.wounds.legR ?? 0);
  e.speedFactor = legs >= 2 || (e.wounds.legL && e.wounds.legR) ? 0.18 : legs ? 0.45 : 1;
  e.crawling = !!(e.wounds.legL && e.wounds.legR) || !!e.limbs?.crawl;
  // (what got through his armour there still does less: ai/loadout.js armourDamageK; his layers' padding too)
  sim.ai?.damage(e, (kind === 'arrow' || kind === 'bolt' ? Z.arrow * (kind === 'bolt' ? 1.2 : 1) : Z.bullet * W.dmg) * armourDamageK(e.armourLevel, zone) * (e.gearArmour?.[zone]?.dmg ?? 1) * (radio ? 0.6 : 1) * dmgK);
  // the spray behind the wound, onto whatever is there
  splatter(sim, p, dir, (zone === 'head' ? 2.2 : zone === 'torso' ? 1.6 : 1) * (kind === 'knife' ? 0.6 : 1));
  w.events.push({ type: 'enemyHit', pos: p.slice(), time: w.time, name: zone, ...(e.isPlayer ? {} : { voice: voiceOf(e), vs: vocalState(e) }) });
  if (uz?.custom) zoneEffect(sim, e, 'human', strikeZone(e, uz, Z.bullet * W.dmg * dmgK), p, dir);
  return Z;
}

/**
 * A user's zone broken in the simulation (FEAT-172, sim/itemZones.js strikeZone): its effect on
 * the one hit, with its amount, and a 'zoneEffect' event (the renderer and the Rig's readout):
 * bleed (health per second, blood thrown), leak (oil or fuel), fire (his clothes catch), smoke,
 * break (the part off: an arm useless), slow (its speed down by amount %), kill.
 */
export function zoneEffect(sim, e, item, r, p, dir = [0, 0, 1]) {
  if (!r || r.effect === 'none') return r;
  const w = sim.world;
  const a = r.amount || 1;
  if (r.effect === 'bleed') {
    e.bleed = (e.bleed ?? 0) + a;
    splatter(sim, p, dir, Math.min(3, 0.5 + a * 0.3));
  } else if (r.effect === 'fire') {
    if (item === 'human') setOnFire(e, undefined, w.time);
    else e.onFire = Math.max(e.onFire ?? 0, 1);
  } else if (r.effect === 'slow') e.speedFactor = Math.max(0.05, (e.speedFactor ?? 1) * (1 - Math.min(95, a <= 1 ? a * 100 : a) / 100));
  else if (r.effect === 'break') {
    (e.broken ??= []).push(r.zone.linkedPart || r.zone.id);
    if (/arm/i.test(r.zone.linkedPart + r.zone.id)) e.canFire = false;
  } else if (r.effect === 'kill') {
    if (item === 'animal') hurtAnimal(w, e, 1e6);
    else sim.ai?.damage(e, 1e6);
  }
  w.events.push({ type: 'zoneEffect', pos: p.slice(), time: w.time, item, zone: r.zone.id, name: r.zone.name, effect: r.effect, amount: r.amount, ...(r.fluid ? { fluid: r.fluid } : {}) });
  return r;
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
  w.decals.push({ p: p.slice(), n: n.slice(), r, kind, t: w.time, seed: simRandom(), ...(tone ? { tone } : {}) });
  if (w.decals.length > 900) w.decals.splice(0, w.decals.length - 900);
  w.decalVersion = (w.decalVersion ?? 0) + 1;
}

/**
 * What each round leaves the muzzle with: speed (m/s) and energy (J). For the sound (the report,
 * the crack of a supersonic round going past: audio/physics.js gunshot, bulletPass) and for what
 * it does to what it hits (a ricochet off steel or stone). By the weapon's (or the missile's) name: the munitions of
 * the weapons' rig files (WP-W: firearms.rig.json's rounds, bows.rig.json's arrow …; ai/gearRigs.js), v0 and energy.
 */
export const BALLISTICS = Object.fromEntries(Object.entries(GEAR_MUNITIONS).map(([k, M]) => [k, { v: M.v0, E: munitionE(M) }]));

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
const HOLE = FAILURE.bullets.hole, SPALL = FAILURE.bullets.spall;
/** A round's hole's radius (m) by its calibre and the surface (failure.json bullets.hole), or `none` with no calibre. */
export function holeRadius(cal, cls, exit = false, none = null) {
  const k = (exit ? HOLE.exitOfCalibre : HOLE.entryOfCalibre)[cls];
  return cal > 0 && k ? (cal / 2) * k : none;
}
/**
 * The cone a round stopped in masonry chips off its far side (spall: failure.json bullets.spall): when it got
 * `share` of the way through the layer (T m, depth m in) and the far side is open: → its radius (m), else 0.
 */
export function spallRadius(cal, T, depth) {
  if (!(T > 0) || !(depth >= SPALL.share * T) || depth >= T) return 0;
  return Math.min(SPALL.max, Math.max((SPALL.minOfCalibre * (cal || 0.006)) / 2, (T - depth) * SPALL.coneTan));
}

/**
 * The first solid along a ray (≤ max m): the point on its surface and the face normal (the face
 * it went in by: the voxels stepped through one by one, sim/raycast.js walkCells, so a ray past a
 * corner does not slip through it or take the wrong face).
 */
export function raySolid(w, from, dir, max) {
  const l = Math.hypot(dir[0], dir[1], dir[2]) || 1;
  const d = [dir[0] / l, dir[1] / l, dir[2] / l];
  const h = w.h;
  if (!w.size) return null; // (no grid: a bare world of agents, the tests')
  if (from[0] < 0 || from[1] < 0 || from[2] < 0 || from[0] >= w.size[0] || from[1] >= w.size[1] || from[2] >= w.size[2]) return null;
  const { nx, ny, nz, mat } = w;
  let out = null;
  walkCells(h, from, d, max, (x, y, z, t, t1, axis) => {
    if (x < 0 || y < 0 || z < 0 || x >= nx || y >= ny || z >= nz) return true;
    const i = x + nx * (y + ny * z);
    const m = mat[i];
    if (!m || MATERIALS[m].fluidity >= 0.95) return false;
    // (the face it went in by; in the voxel it starts in, the one across its main direction)
    const ax = axis >= 0 ? axis : Math.abs(d[0]) >= Math.abs(d[1]) && Math.abs(d[0]) >= Math.abs(d[2]) ? 0 : Math.abs(d[1]) >= Math.abs(d[2]) ? 1 : 2;
    const n = [0, 0, 0];
    n[ax] = d[ax] > 1e-12 ? -1 : 1;
    const q = [from[0] + d[0] * t, from[1] + d[1] * t, from[2] + d[2] * t];
    if (t > 0) q[ax] = ((ax === 0 ? x : ax === 1 ? y : z) + (n[ax] > 0 ? 1 : 0)) * h + n[ax] * 0.004;
    out = { p: q, n, i, t };
    return true;
  });
  return out;
}

/**
 * A shot (hitscan, a rifle bullet) from `from` along `dir`: hits the first person
 * (by hit zone) or wall in its way. `shooter` is not hit. Returns what it hit.
 *
 * What it does to a wall is the round's (sim/ballistics.js, bulletHole): it glances off, goes
 * through or stops in it; glancing off or through, it flies on from there as a live round
 * (a ricochet: slower, tumbling; out of the back of a wall: with what it has left) and can hit
 * someone, the shooter and his own side among them (no `ignore` for it: a ricochet does not
 * know whose it is). The continuation's result is the first one's `next`. `seg` (internal): how
 * many surfaces it has met already (at most MAX_SEG), `E`, `v` what it has left, `tumble`.
 */
const MAX_SEG = 3;
export function shoot(sim, from, dir, opts = {}) {
  const { player = null, range = 80, weapon = 'rifle', seg = 0, tumble = false } = opts;
  // (a ricochet or a round through a wall: anyone in its way, the shooter too)
  const shooter = seg ? null : opts.shooter ?? null;
  const ignore = seg ? null : opts.ignore ?? null;
  const firer = opts.firer ?? opts.shooter ?? null;
  const w = sim.world;
  const l = Math.hypot(...dir) || 1;
  const d = dir.map((v) => v / l);
  const B0 = BALLISTICS[weapon] ?? BALLISTICS.rifle;
  const E = opts.E ?? B0.E;
  const v = opts.v ?? B0.v * (opts.velK ?? 1); // (a suppressor: a little slower, ai/attachments.js velK)
  const wall = raySolid(w, from, d, range);
  // a wall made fluid on its way (sim/passThrough.js): the shot up to it, a ring where it goes in
  // and comes out, the water's resistance by its length in it, then on from its far side
  if (w.passCells && !opts.noFluid && wall && w.passCells.has(wall.i)) {
    const fl = roundThrough(w, from, d, Math.min(range, wall.t + PASS.maxThick + w.h));
    if (fl) {
      const before = fl.t > 0.05 ? shoot(sim, from, d, { ...opts, range: fl.t - 1e-3, noFluid: true }) : null;
      if (before && (before.enemy || before.player || before.dragon || before.heli || before.boat || before.animal || before.ship || before.phoenix || before.wall || before.water)) return before;
      passRipple(w, fl.p, 0.45);
      const E2 = E - PASS.waterR * fl.len;
      (w.events ??= []).push({ type: 'passRound', pos: fl.p.slice(), time: w.time, name: E2 > 20 ? 'through' : 'stopped in it', len: fl.len });
      if (E2 <= 20 || seg + 1 > MAX_SEG) return { fluid: fl.p };
      passRipple(w, fl.exit, 0.35);
      const left = range - fl.tOut;
      return { fluid: fl.p, through: true, next: left > 0.5 ? shoot(sim, fl.exit, d, { shooter: null, firer, player, weapon, seg: seg + 1, range: left, E: E2, v: v * Math.sqrt(E2 / E), tumble }) : null };
    }
  }
  // a slow time zone on its way (sim/timeZones.js): the shot up to its edge, then the round crawls
  // on through it, a projectile seen in flight (sim/explosions.js 'round'), hung in stasis
  if (w.timeZones?.length && !opts.inZone) {
    const z = slowZoneOnRay(w, from, d, wall ? wall.t : range);
    if (z) {
      const before = z.t > 0.05 ? shoot(sim, from, d, { ...opts, range: z.t, inZone: true, toZone: true }) : null;
      if (before && (before.enemy || before.player || before.dragon || before.heli || before.boat || before.animal || before.ship || before.phoenix || before.wall || before.water)) return before;
      (w.projectiles ??= []).push({ type: 'round', p: z.p, v: d.map((x) => x * v), left: range - z.t, weapon, E, opts: { player, shooter, firer, weapon, seg, tumble, E, v }, age: 0 });
      return { crawl: true, at: z.p };
    }
  }
  const maxT = wall ? wall.t : range;
  // ropes, cables, chains and cloth on its way (sim/lines.js): a strand or a link taken, a hole
  if (w.lines?.length && !opts.inZone) roundThroughLines(w, from, d, maxT);
  // people along the ray before the wall
  let best = null;
  for (let t = opts.crawling || opts.quiet ? 0 : seg ? 0.03 : 0.2; t < maxT; t += 0.05) {
    const p = [from[0] + d[0] * t, from[1] + d[1] * t, from[2] + d[2] * t];
    for (const e of w.enemies) {
      if (e === shooter || e.dead || ignore?.(e)) continue;
      if (Math.abs(p[0] - e.p[0]) > 0.4 || Math.abs(p[2] - e.p[2]) > 0.4) continue;
      // (a zone the user added to a person in the Rig, FEAT-172: it takes the round first)
      const ez = itemZoneSet('human')?.extras.length ? extraZoneAt('human', toItemFrame(p, e.p, e.yaw ?? 0, 'z')) : null;
      const z = ez ? humanSimZone(ez.linkedPart) : hitZone(e, p);
      if (z) {
        best = { enemy: e, zone: z, p, ...(ez ? { userZone: ez } : {}) };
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
  // a frigate's hull under way nearer still (src/vehicles/ship/frigateWorld.js shipShot: her voxels are stashed, not the wall)
  const tF = best ? Math.hypot(best.p[0] - from[0], best.p[1] - from[1], best.p[2] - from[2]) : wall ? wall.t : range;
  const fr = sim.shipShot && w.frigates?.length ? sim.shipShot(from, d, tF, weapon) : null;
  if (fr) best = { ship: fr.F, zone: 'hull', p: fr.p };
  // a vehicle's tyre nearer still (sim/tyres.js: holed, it goes down by its hole; the round stops in the wheel)
  const tT = best ? Math.hypot(best.p[0] - from[0], best.p[1] - from[1], best.p[2] - from[2]) : wall ? wall.t + w.h : range;
  const ty = w.cars?.length ? tyreShot(w, from, d, tT) : null;
  if (ty) best = { car: ty.c, tyre: ty.i, zone: 'tyre', p: ty.p };
  // into the water: a crack and a spout (what a shark and a school shy from: sim/fear.js); a round
  // goes no more than ~1.5 m on in the water (or, flat enough, it skips off it: a ricochet)
  const tW = best ? Math.hypot(best.p[0] - from[0], best.p[1] - from[1], best.p[2] - from[2]) : wall ? wall.t : range;
  const wet = waterEntry(w, from, d, tW);
  let skip = null;
  if (wet) {
    emitSound(w, { pos: wet.p, loudness_dB: 120, kind: 'shotWater', source: firer ?? (player && !seg ? player : null) });
    w.events.push({ type: 'splash', pos: wet.p.slice(), time: w.time, name: 'a round into the water', size: 0.12 });
    const R = resolveImpact({ cls: 'water', d, n: [0, 1, 0], v, E, rand: () => sim.rand(), tumble });
    w.events.push({ type: 'bulletImpact', pos: wet.p.slice(), n: [0, 1, 0], dir: d.slice(), out: R.dir, material: 'water', surface: 'water', cls: 'water', outcome: R.outcome, graze: R.graze, ricochet: R.outcome === 'ricochet', energy: E, speed: v, fx: R.fx, kind: 'hole', time: w.time });
    if (R.outcome === 'ricochet') skip = R;
  }
  // an animal nearer (a big cat, a shark, a big fish): hurt (it flees, a predator loses its nerve)
  {
    const tA = Math.min(tW, wet ? wet.t + (skip ? 0 : 1.5) : Infinity);
    const an = w.animals?.length ? rayAnimal(w.animals, from, d, tA, beastR) : null;
    // (a working dog nearer, sim/dogs.js: its body by its withers; not the shooter's own side's on his own round, WP-DOGLIMP)
    const sideK = shooter && !seg ? sideOf(shooter) : null;
    const dog = w.dogs?.length ? rayAnimal(w.dogs, from, d, an ? an.t : tA, (x) => (x === shooter || ignore?.(x) || (sideK && x.side && x.side === sideK) ? 0 : dogHitBody(x).r), (x) => dogHitBody(x).c) : null;
    const sea = w.marine?.big?.length ? rayAnimal(w.marine.big, from, d, (dog ?? an)?.t ?? tA, (a) => a.radius ?? 0) : null;
    // (a monster of the forest nearer still: a giant spider, sim/giantSpider.js; its own onHit)
    const big = w.bigBeasts?.length ? rayAnimal(w.bigBeasts, from, d, (sea ?? dog ?? an)?.t ?? tA, (a) => a.hitR ?? 0) : null;
    const hit = big ?? sea ?? dog ?? an;
    if (hit && hit === dog) {
      // (a dog: the round's damage to a beast; dead, its blow kept for its fall: sim/dogs.js hurtDog, render/beastLimp.js)
      hurtDog(w, hit.a, (BEAST_DMG[weapon] ?? 25) * Math.min(1.2, E / B0.E), from);
      best = { animal: hit.a, dog: true, p: hit.p, zone: 'body' };
      skip = null;
    } else if (hit?.a.onHit) {
      hit.a.onHit(w, (BEAST_DMG[weapon] ?? 25) * Math.min(1.2, E / B0.E), from);
      best = { animal: hit.a, p: hit.p, zone: 'body' };
    } else if (hit) {
      // (a land animal: where it was hit, its zone's ×: models/creatureZones.js; the head drops it, a leg makes it limp)
      const sh = hit === an ? (SPECIES[hit.a.species]?.shoulder ?? 0) * (hit.a.size ?? 1) : 0;
      // (the user's zones of an animal, FEAT-172: the table is theirs, sim/zoneTables.js; one added is tried first)
      const ez = sh && itemZoneSet('animal')?.extras.length ? extraZoneAt('animal', toItemFrame(hit.p, hit.a.p, hit.a.yaw ?? 0, 'z').map((v) => v / sh)) : null;
      const Z = ez ? { k: ez.id, mult: ez.multiplier } : sh ? creatureZoneAt(hit.p, hit.a.p, hit.a.yaw, sh) : null;
      const dmgA = (BEAST_DMG[weapon] ?? 25) * Math.min(1.2, E / B0.E) * (Z?.mult ?? 1);
      hurtAnimal(w, hit.a, dmgA, from);
      const uzA = Z ? ez ?? userZone('animal', Z.k) : null;
      if (uzA?.custom) zoneEffect(sim, hit.a, 'animal', strikeZone(hit.a, uzA, dmgA), hit.p, d);
      if (Z?.k === 'legs') hit.a.limp = Math.max(hit.a.limp ?? 0, 0.5);
      best = { animal: hit.a, p: hit.p, zone: Z?.k ?? 'body' };
      skip = null;
    }
  }
  // the water took it (struck nothing it could reach), or it skipped
  // (water takes a rifle round's energy within half a metre: BALLISTIC.water.R; what it reaches under the water it reaches with what is left)
  const wetLeft = wet && wall && !skip ? E - BALLISTIC.water.R * (wall.t - wet.t) : E;
  const stopWet = wet && !best && (skip || !wall || wetLeft <= 20);
  // the report (ai/perception.js): a rifle's crack carries kilometres (who hears it goes to look only nearer)
  // (a suppressor, ai/attachments.js: opts.dB off the report, so heard over a much shorter range)
  if (!seg && !opts.crawling && !opts.quiet) emitSound(w, { pos: from, loudness_dB: (LOUDNESS[weapon] ?? LOUDNESS.rifle) + (opts.dB ?? 0), kind: shooter ? 'enemy' : 'gunshot', source: shooter ?? player ?? null, ...(opts.suppressed ? { suppressed: true } : {}) });
  // the ones it cracks past (within ~1.5 m of the round's way, not hit): they know they are shot at
  // (ai/evade.js; ai/retreatRadio.js: pinned down) — the shooter's enemies (ai/sides.js: yours,
  // or a soldier's: the teams fight each other), not his own side; a ricochet's whine past a man
  // is a round at him whoever fired it (he knows they hurt: ai/evade.js takes cover from it)
  const by = firer ? sideOf(firer) : PLAYER_SIDE;
  const end = best ? best.p : stopWet ? wet.p : wall ? wall.p : [from[0] + d[0] * range, from[1] + d[1] * range, from[2] + d[2] * range];
  {
    const L = Math.hypot(end[0] - from[0], end[1] - from[1], end[2] - from[2]);
    for (const e of w.enemies) {
      if (e.dead || e === best?.enemy || e === shooter || (!seg && !hostile(by, sideOf(e)))) continue;
      const r = [e.p[0] - from[0], e.p[1] + 1.1 - from[1], e.p[2] - from[2]];
      const t = Math.max(0, Math.min(L, r[0] * d[0] + r[1] * d[1] + r[2] * d[2]));
      if (Math.hypot(r[0] - d[0] * t, r[1] - d[1] * t, r[2] - d[2] * t) < 1.5) e.shotAt = { time: w.time, from: from.slice(), dir: d.slice(), ...(seg ? { ricochet: true } : {}) };
    }
  }
  if (!opts.crawling) {
    w.tracers.push({ a: from.slice(), b: end.slice(), t: w.time, ...(seg ? { seg } : {}) });
    if (w.tracers.length > 40) w.tracers.shift();
  }
  // a candle or a wall torch on its way is knocked off (sim/candleHits.js); the round goes on
  projectileCandles(sim, from, end);
  // the shot, for the sound: the report from the muzzle, the crack of the round past whoever it
  // goes by (audio/sound.js; your own shots you hear from the walk-through); a ricochet whines
  if (!opts.crawling) w.events.push({ type: 'shot', pos: from.slice(), end: end.slice(), weapon, speed: v, energy: E, by: seg ? (tumble ? 'ricochet' : 'through') : shooter ? 'ai' : 'player', ...(opts.suppressed && !seg ? { suppressed: true } : {}), time: w.time });
  // (a round with what it has left: its wound is that much less, a tumbling one tears more)
  const dmgK = seg ? Math.min(1.25, (E / B0.E) * (tumble ? 1.3 : 1)) : 1;
  if (best?.enemy) {
    best.wound = wound(sim, best.enemy, best.zone, weapon, best.p, d, { ...(seg ? { dmgK } : {}), ...(best.userZone ? { userZone: best.userZone } : {}) });
    if (seg) best.enemy.ricochetHit = w.time;
    return best;
  }
  if (best?.tyre != null) {
    holeTyre(best.car, best.tyre, 'bullet', { p: best.p });
    return best;
  }
  if (best?.dragon || best?.heli || best?.boat || best?.animal || best?.ship) return best;
  if (best?.player) {
    best.weapon = weapon;
    // (a round that came off a wall at you: the one who fired it does not see it hit; it hurts all the same)
    if (seg) {
      best.dmgK = dmgK;
      w.playerHits?.push({ zone: best.zone, time: w.time, from: from.slice(), weapon, dmgK, ricochet: true });
    }
    return best;
  }
  if (best?.phoenix) {
    sim.phoenixAI.wound(best.phoenix, 22 * (best.mult ?? 1) * dmgK); // (by its hit zone: ai/phoenix.js PHOENIX_ZONES)
    return best;
  }
  const more = { shooter: null, firer, player, weapon, seg: seg + 1 };
  if (stopWet) {
    if (!skip || seg + 1 > MAX_SEG) return { water: wet.p };
    const left = Math.min(range - wet.t, 150 * (skip.v / v));
    const p = [wet.p[0], wet.p[1] + 0.02, wet.p[2]];
    return { water: wet.p, ricochet: true, next: left > 1 ? shoot(sim, p, skip.dir, { ...more, range: left, E: skip.E, v: skip.v, tumble: true }) : null };
  }
  if (wall) {
    const Ew = wet && !best ? wetLeft : E;
    const R = bulletHole(sim, wall, 'hole', { dir: d, weapon, range: range - wall.t, E: Ew, v: v * Math.sqrt(Ew / E), tumble, wet: !!(wet && !best) });
    // through a car's thin skin into its battery pack (sim/batteries.js: the cells it holes short and go into runaway)
    const cells = cellsShot(sim, wall.p, d);
    const out = cells ? { wall, cells } : { wall };
    if (R?.go && seg + 1 <= MAX_SEG) {
      const G = R.go;
      // (a tumbling round loses its speed fast: it goes no more than ~150 m at what it has left)
      const left = Math.min(range - wall.t - G.depth, (G.tumble ? 150 : 400) * (G.v / v));
      out.outcome = R.outcome;
      out.ricochet = R.outcome === 'ricochet';
      if (left > 0.5 && G.E > 15) out.next = shoot(sim, G.from, G.dir, { ...more, range: left, E: G.E, v: G.v, tumble: G.tumble });
    } else if (R) out.outcome = R.outcome;
    return out;
  }
  return null;
}

/**
 * What a round's way into a solid from its surface point p along d meets: [[class, length], ...]
 * with `open` (it comes out within `max` m: `exit` the point it comes out at) and the voxels it
 * goes through (`cells`, in order, with the length in each): the voxels walked one by one
 * (sim/raycast.js walkCells), each the exact length of the way through it.
 */
export function layerAlong(w, p, d, max = 1.2) {
  const segs = [];
  const cells = [];
  let cls = null;
  const { nx, ny, nz, mat, dens } = w;
  // (where it comes out: a little past the face, inside the open voxel beyond)
  const out = (t) => {
    const e = t + w.h * 0.1;
    segs.open = true;
    segs.exit = [p[0] + d[0] * e, p[1] + d[1] * e, p[2] + d[2] * e];
    return true;
  };
  walkCells(w.h, p, d, max, (x, y, z, t0, t1) => {
    if (x < 0 || y < 0 || z < 0 || x >= nx || y >= ny || z >= nz) return out(t0);
    const i = x + nx * (y + ny * z);
    const m = mat[i];
    if (!m || MATERIALS[m].fluidity >= 0.95) return segs.length ? out(t0) : false;
    // (a voxel only part full, a car's thin skin: that much of it in the way)
    // (its own resistance: sim/failure.js failureOf R, one table with the rule's strength; plaster a fifth of brick's)
    const F = failureOf(MATERIALS[m]);
    const c = F.cls, R = F.R;
    const len = (t1 - t0) * Math.min(1, dens?.[i] || 1);
    if (len <= 0) return false;
    const last = segs[segs.length - 1];
    if (c === cls && last && last[2] === R) last[1] += len;
    else segs.push([c, len, R]);
    cls = c;
    cells.push([i, len]);
    // (a stud in a skin cell, where the gap has no voxel of its own: that share of the way through it is wood, FEAT-363)
    const st = studShareAt(w, i);
    if (st > 0) {
      const S = failureOf(FAILURE.studWall.stud.material);
      segs.push([S.cls, (t1 - t0) * st, S.R]);
      cls = S.cls;
    }
    return false;
  });
  segs.cells = cells;
  return segs;
}

/**
 * A bullet (or an arrow) in a wall: what the round does there (sim/ballistics.js: glances off,
 * goes through, stops in it; glass breaks), the mark it leaves (a hole, a pit, a dent, the
 * bright scar of a ricochet), the energy it gave up chipping the voxel (enough of it, rounds on
 * the same block, and the block breaks out), the event the renderer and the sound read.
 * Returns null (it stopped there, or no model: an arrow, no direction) or { outcome, go: { from,
 * dir, v, E, tumble, depth } } for the shot to fly on (shoot does).
 */
export function bulletHole(sim, hit, kind = 'hole', o = {}) {
  const w = sim.world;
  const M = MATERIALS[w.mat[hit.i]];
  // (the wall shot through carries its load on what is left: sim/collapse.js looks at it)
  if (M?.brittle || M?.name === 'concrete') markDamaged(w, hit.i);
  const cls = surfaceClass(M);
  const bc = ballisticClass(M);
  const B = BALLISTICS[o.weapon ?? (kind === 'arrow' ? 'arrow' : 'rifle')] ?? BALLISTICS.rifle;
  // (its calibre: its hole's size, the spall's least, FEAT-363 stage 3)
  const cal = (GEAR_MUNITIONS[o.weapon ?? 'rifle'] ?? GEAR_MUNITIONS.rifle)?.calibre;
  const d = o.dir;
  if (kind !== 'hole' || !d) {
    // (an arrow, a fragment, a round with no direction: the old way, a mark; glass breaks)
    if (cls === 'glass') return breakGlass(sim, hit.i), null;
    w.events.push({ type: 'bulletImpact', pos: hit.p.slice(), n: hit.n.slice(), material: M.name, surface: cls, cls: bc, outcome: 'embed', energy: B.E, speed: B.v, ricochet: false, kind, fx: impactFx(bc, 'embed', kind === 'arrow' ? 200 : B.E), time: w.time });
    addDecal(w, hit.p, hit.n, kind === 'arrow' ? 0.02 : 0.013, kind, kind === 'hole' ? HOLE_TONE[cls] : null);
    return null;
  }
  const E = o.E ?? B.E;
  const v = o.v ?? B.v;
  const layer = bc === 'steel' || bc === 'metal' || bc === 'glass' || bc === 'wood' || bc === 'brick' || bc === 'concrete' || bc === 'stone' || bc === 'soft' ? layerAlong(w, hit.p, d) : null;
  // (the face as it lies, not the voxel's step: a plate turned 15° is a staircase of voxel faces)
  const sn = surfaceNormal(w, hit, d);
  const R = resolveImpact({ cls: bc, d, n: sn, v, E, layer, rand: () => sim.rand(), tumble: !!o.tumble });
  // (under water: no spark, no flash)
  if (o.wet) (R.fx.sparks = 0), (R.fx.flash = 0);
  const ricochet = R.outcome === 'ricochet';
  w.events.push({ type: 'bulletImpact', pos: hit.p.slice(), n: sn, dir: d.slice(), out: R.dir, material: M.name, surface: cls, cls: bc, outcome: R.outcome, graze: R.graze, energy: E, speed: v, ricochet, kind, fx: R.fx, time: w.time });
  if (cls === 'glass') breakGlass(sim, hit.i);
  // the mark: a ricochet's bright scar; a dent in steel (bright round a dark middle); a pit in
  // masonry, its chipped ring; a hole in wood, splintered round it
  if (ricochet) addDecal(w, hit.p, hit.n, 0.02, 'chip', CHIP_TONE[cls]);
  else if (cls !== 'glass') {
    // (its size the round's calibre's, FEAT-363 stage 3: failure.json bullets.hole)
    addDecal(w, hit.p, hit.n, holeRadius(cal, cls, false, bc === 'steel' || bc === 'metal' ? 0.01 : 0.013), kind, HOLE_TONE[cls]);
    const chip = cls === 'stone' ? (M.brittle ? 0.6 : 0.4) : cls === 'wood' ? 0.6 : cls === 'metal' ? 1 : 0;
    if (sim.rand() < chip) addDecal(w, hit.p, hit.n, cls === 'metal' ? 0.022 : 0.035, 'chip', CHIP_TONE[cls]);
  }
  // the energy it gave up, into the voxels it went into (their toll: enough and the block breaks out)
  voxelToll(sim, hit, R, layer);
  // stopped in masonry most of the way through it: a cone chipped off its far side (spall, FEAT-363 stage 3)
  if (R.outcome === 'embed' && (bc === 'brick' || bc === 'concrete' || bc === 'stone') && layer?.open && layer[0]?.[0] === bc) spall(sim, layer, d, R.depth, cal, M);
  if (R.outcome === 'embed') return { outcome: 'embed' };
  // on: off the face (a ricochet) or out of the back (through), or on through the broken pane
  let from;
  if (ricochet) from = [hit.p[0] + hit.n[0] * 0.012 + sn[0] * 0.01, hit.p[1] + hit.n[1] * 0.012 + sn[1] * 0.01, hit.p[2] + hit.n[2] * 0.012 + sn[2] * 0.01];
  else if (layer?.exit) from = layer.exit;
  else from = [hit.p[0] + d[0] * (w.h * 1.05), hit.p[1] + d[1] * (w.h * 1.05), hit.p[2] + d[2] * (w.h * 1.05)];
  if (!ricochet && R.outcome === 'penetrate' && layer?.exit) {
    // out of the back: a ragged exit (spall off masonry, splinters off wood: its own event, the fx of the back face)
    const nb = d.map((x) => -x);
    w.events.push({ type: 'bulletImpact', pos: from.slice(), n: d.slice(), dir: d.slice(), material: M.name, surface: cls, cls: bc, outcome: 'exit', graze: Math.PI / 2, energy: R.E, speed: R.v, ricochet: false, kind, fx: impactFx(bc, 'penetrate', (E - R.E) * 0.6), time: w.time });
    const back = raySolid(w, from, nb, w.h * 3);
    if (back && bc !== 'steel' && bc !== 'metal') addDecal(w, back.p, back.n, holeRadius(cal, cls, true, 0.02), kind, HOLE_TONE[cls]);
  }
  return { outcome: R.outcome, go: { from, dir: R.dir, v: R.v, E: R.E, tumble: R.tumble, depth: R.depth } };
}

/** The chipped cone off a masonry wall's far side (a round stopped most of the way through it): its scar, its dust. */
function spall(sim, layer, d, depth, cal, M) {
  const w = sim.world;
  const r = spallRadius(cal, layer[0][1], depth);
  if (!r) return;
  const back = raySolid(w, layer.exit, d.map((x) => -x), w.h * 3);
  if (!back) return;
  addDecal(w, back.p, back.n, r, 'chip', CHIP_TONE.stone);
  raiseDust(w, back.p, SPALL.dust * r, { color: M.color ?? [0.6, 0.5, 0.45], v: [d[0] * 2, 0.3, d[2] * 2], r: Math.max(0.2, r * 2) });
  w.events.push({ type: 'spall', pos: back.p.slice(), n: back.n.slice(), r, material: M.name, time: w.time });
}

/** The pane breaks (it falls: render/glassRain.js, shards). */
function breakGlass(sim, i) {
  const w = sim.world;
  w.flags[i] |= F_FALLING;
  w.structureDirty = true;
  sim.glassNoise?.(i);
}

/**
 * The energy a round gave up, chipping the voxels it went into (BALLISTIC toll, J/m³ of the
 * voxel: w.crack, 1 breaks it out; the anchored ground never). A block shot at enough comes
 * apart (it falls as broken glass does: its own weight, the world's support check).
 */
function voxelToll(sim, hit, R, layer) {
  const w = sim.world;
  if (!(R.absorbed > 0)) return;
  const vol = w.h * w.h * w.h;
  // (what it went into: as deep as it got, the cells along its way; a ricochet, only the face it struck)
  let cells = [[hit.i, 1]];
  if (R.outcome !== 'ricochet' && layer?.cells?.length) {
    cells = [];
    let left = R.outcome === 'embed' ? Math.max(R.depth, 1e-3) : Infinity;
    for (const [i, len] of layer.cells) {
      if (left <= 0) break;
      cells.push([i, Math.min(len, left)]);
      left -= len;
    }
  }
  const total = cells.reduce((s, c) => s + c[1], 0) || 1;
  for (const [i, len] of cells.slice(0, 4)) {
    const m = w.mat[i];
    if (!m || w.flags[i] & F_ANCHOR) continue;
    const toll = BALLISTIC[ballisticClass(MATERIALS[m])]?.toll;
    if (!toll) continue;
    w.crack[i] += (R.absorbed * (len / total)) / (toll * vol);
    if (w.crack[i] >= 1) {
      w.flags[i] |= F_FALLING;
      w.structureDirty = true;
    }
  }
}


/**
 * A wound's anatomy (sim/anatomy.js): { seg, zone, kind, type (penetrating, stab, cut, blunt),
 * at (where it went in, his own frame), dir, bone, boneName, bones, cartilage, vessels, organs,
 * muscles, effects, bleed (L/min of what is cut), junctional (an artery cut where no limb tourniquet
 * reaches it: packing), depth, depths (how deep under his skin each was met), tissue (his fat and
 * muscle over the segment: sim/bodyLayers.js) }. Null where no segment of him is there.
 */
export function anatomyRecord(e, zone, kind, p, dir) {
  if (!p) return null;
  const P = hitAt(e, p);
  if (!P) return null;
  const d = dir && Math.hypot(...dir) > 0 ? dir : [0, 0, 1];
  const depth = PENETRATION[kind] ?? 0.3;
  const path = depth > 0 ? pathThrough(e, P, p, d, depth) : { bone: false, bones: [], cartilage: [], vessels: [], organs: [], muscles: [], bleed: 0, effects: [], junctional: false, depthIn: 0 };
  return { seg: P.seg.id, zone, kind, type: WOUND_TYPE[kind] ?? 'penetrating', at: toLocal(e, p), dir: d.slice(), depth: path.depthIn, bone: path.bone, boneName: path.boneName ?? null, bones: path.bones ?? [], cartilage: path.cartilage ?? [], vessels: path.vessels, organs: path.organs, muscles: path.muscles ?? [], effects: path.effects, bleed: path.bleed, junctional: !!path.junctional, depths: path.depths ?? {}, tissue: path.tissue ?? null };
}

/** The bone of his ragdoll (sim/bodyRagdoll.js m.body.bones) a wound to each zone bleeds from. */
const ZONE_BONE = { head: 'neck', torso: 'spine', armL: 'foreArmL', armR: 'foreArmR', legL: 'shinL', legR: 'shinR' };
/** A man lying (dead, down, knocked down, crawling, prone, thrown): his wounds this high over where he lies (m). */
export const LYING_WOUND = 0.22;
/**
 * Where a wound s of his (its `at`: where it went in, from his feet as he stood) bleeds from now: on his ragdoll's
 * bone for its zone while he has one; lying (no ragdoll), its height laid down near the floor under where it was; else
 * where it went in. (FEAT-242: the office raid's men bled from the height they were shot at, standing, after they went
 * down: drops starting in the air over a body on the floor.)
 */
export function woundPoint(e, s) {
  if (!s) return [e.p[0], e.p[1] + (lying(e) ? LYING_WOUND : 1), e.p[2]];
  const B = e.body?.bones?.[ZONE_BONE[s.zone] ?? 'spine'];
  if (B?.p) return B.p.slice();
  if (lying(e)) return [e.p[0] + s.at[0], e.p[1] + Math.min(s.at[1], LYING_WOUND), e.p[2] + s.at[2]];
  return [e.p[0] + s.at[0], e.p[1] + s.at[1], e.p[2] + s.at[2]];
}
const lying = (e) => !!(e.dead || e.down || e.crawling || e.prone || e.thrown || e.anim === 'woundedDown' || e.anim === 'die' || e.anim === 'proneAim');

/** Every step: wounds bleed (health drains, drops fall), drops land as stains. */
export function stepWounds(sim, dt) {
  const w = sim.world;
  for (const e of w.enemies) {
    if (!e.bleed || e.bleed <= 0.01) continue;
    if (!e.dead) sim.ai?.damage(e, e.bleed * dt);
    // a wound clots slowly; a dead body stops bleeding soon
    e.bleed *= Math.exp(-dt / (e.dead ? 8 : 60));
    if (sim.rand() < dt * Math.min(6, e.bleed * 1.5)) {
      const from = woundPoint(e, e.stains?.[e.stains.length - 1]);
      // a wound under the water (wading, swimming, a body in it): the blood goes into the water (sim/bloodWater.js)
      const sw = waterSurfaceAt(w, from[0], from[2], from[1] + 0.5);
      if (sw != null && from[1] < sw && bleedIntoWater(w, from[0], from[2], BLOOD.drop)) continue;
      w.drops.push({ p: from, v: [(sim.rand() - 0.5) * 0.3, 0, (sim.rand() - 0.5) * 0.3], life: 3, who: e }); // (whose blood: a tracker reads it, sim/tracking.js)
    }
  }
  const keep = [];
  for (const d of w.drops) {
    d.v[1] -= 9.81 * dt;
    const to = [d.p[0] + d.v[0] * dt, d.p[1] + d.v[1] * dt, d.p[2] + d.v[2] * dt];
    const hit = raySolid(w, d.p, [to[0] - d.p[0], to[1] - d.p[1], to[2] - d.p[2]], Math.hypot(to[0] - d.p[0], to[1] - d.p[1], to[2] - d.p[2]) + w.h * 0.4);
    d.life -= dt;
    // a drop of blood falling into the water: a cloud of it there (not the wine or the oil some drops are)
    if (!d.colour && !hit) {
      const sw = waterSurfaceAt(w, to[0], to[2], d.p[1]);
      if (sw != null && to[1] < sw && d.p[1] >= sw - 0.3 && bleedIntoWater(w, to[0], to[2], BLOOD.drop)) continue;
    }
    if (hit) {
      addDecal(w, hit.p, hit.n, 0.018 + simRandom() * 0.03, 'blood');
      if (d.who) w.decals[w.decals.length - 1].who = d.who;
    }
    else if (d.life > 0 && to[1] > 0) {
      d.p = to;
      keep.push(d);
    }
  }
  w.drops = keep;
}

/**
 * The normal of the surface a round struck (unit, out of it), as the surface lies, not the
 * voxel's step (a plate turned 15° is a staircase of voxel faces): a plane fitted to the solid
 * voxels round the point (a sphere of 3 cells; the same object's only, so the floor under a
 * plate does not tilt it): the direction they vary least in, turned out of their mass. The voxel
 * face's own where that is unclear (a lone voxel, a corner) or would face away from the round.
 */
export function surfaceNormal(w, hit, d) {
  const h = w.h;
  const q = [hit.p[0] + hit.n[0] * h * 0.5, hit.p[1] + hit.n[1] * h * 0.5, hit.p[2] + hit.n[2] * h * 0.5];
  const cx = Math.floor(q[0] / h), cy = Math.floor(q[1] / h), cz = Math.floor(q[2] / h);
  const own = w.owner ? w.owner[hit.i] : -1;
  let n = 0, mx = 0, my = 0, mz = 0;
  let xx = 0, xy = 0, xz = 0, yy = 0, yz = 0, zz = 0;
  const R = 3;
  for (let dz = -R; dz <= R; dz++)
    for (let dy = -R; dy <= R; dy++)
      for (let dx = -R; dx <= R; dx++) {
        if (dx * dx + dy * dy + dz * dz > R * R + 1) continue;
        const x = cx + dx, y = cy + dy, z = cz + dz;
        if (x < 0 || y < 0 || z < 0 || x >= w.nx || y >= w.ny || z >= w.nz) continue;
        const i = w.idx(x, y, z);
        const m = w.mat[i];
        if (!m || MATERIALS[m].fluidity >= 0.95 || (own >= 0 && w.owner[i] !== own)) continue;
        const ox = (x + 0.5) * h - q[0], oy = (y + 0.5) * h - q[1], oz = (z + 0.5) * h - q[2];
        n++;
        mx += ox;
        my += oy;
        mz += oz;
        xx += ox * ox;
        xy += ox * oy;
        xz += ox * oz;
        yy += oy * oy;
        yz += oy * oz;
        zz += oz * oz;
      }
  if (n < 4) return hit.n.slice();
  mx /= n;
  my /= n;
  mz /= n;
  const C = [xx / n - mx * mx, xy / n - mx * my, xz / n - mx * mz, yy / n - my * my, yz / n - my * mz, zz / n - mz * mz];
  let s = smallestEigen(C);
  if (!s) return hit.n.slice();
  // (out of the mass: away from the voxels' middle, as seen from the point)
  if (s[0] * mx + s[1] * my + s[2] * mz > 0) s = [-s[0], -s[1], -s[2]];
  // (it must face the way the round came from, and not stray too far from the face it crossed)
  if (d && s[0] * d[0] + s[1] * d[1] + s[2] * d[2] >= -0.02) return hit.n.slice();
  if (s[0] * hit.n[0] + s[1] * hit.n[1] + s[2] * hit.n[2] < 0.25) return hit.n.slice();
  return s;
}

/** The unit eigenvector of a symmetric 3×3 matrix [a, b, c, d, e, f] (rows a b c / b d e / c e f) of its smallest eigenvalue. */
function smallestEigen([a, b, c, d, e, f]) {
  const p1 = b * b + c * c + e * e;
  let lam;
  if (p1 < 1e-18) lam = Math.min(a, d, f);
  else {
    const q = (a + d + f) / 3;
    const p2 = (a - q) ** 2 + (d - q) ** 2 + (f - q) ** 2 + 2 * p1;
    const p = Math.sqrt(p2 / 6);
    if (p < 1e-15) return null;
    const B = [(a - q) / p, b / p, c / p, (d - q) / p, e / p, (f - q) / p];
    const detB = B[0] * (B[3] * B[5] - B[4] * B[4]) - B[1] * (B[1] * B[5] - B[4] * B[2]) + B[2] * (B[1] * B[4] - B[3] * B[2]);
    const r = Math.max(-1, Math.min(1, detB / 2));
    const phi = Math.acos(r) / 3;
    lam = q + 2 * p * Math.cos(phi + (2 * Math.PI) / 3);
  }
  // the null space of (M − λI): the largest cross product of two of its rows
  const r0 = [a - lam, b, c], r1 = [b, d - lam, e], r2 = [c, e, f - lam];
  const cr = (u, v) => [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
  let best = null, bl = 0;
  for (const v of [cr(r0, r1), cr(r0, r2), cr(r1, r2)]) {
    const l = Math.hypot(v[0], v[1], v[2]);
    if (l > bl) (bl = l), (best = v);
  }
  if (!best || bl < 1e-20) return null;
  return [best[0] / bl, best[1] / bl, best[2] / bl];
}

/**
 * Would a round fired from `from` along `dir` glance off what it meets and go past one of
 * `friends` (PLAN3 BN: a soldier knows a ricochet hurts whoever it finds)? The round's way to
 * the first solid (no one standing in it), the chance it glances off there (sim/ballistics.js,
 * the face as it lies), its likely way off the face (the mirror at a flatter angle) and whether
 * that passes within `near` m of a friend's body. Returns the risk 0..1 (the chance it glances ×
 * near enough), 0 where it would not glance or no friend is near its way.
 */
export function ricochetRisk(sim, from, dir, friends, { range = 80, near = 1.2, weapon = 'rifle' } = {}) {
  if (!friends?.length) return 0;
  const w = sim.world;
  const l = Math.hypot(...dir) || 1;
  const d = dir.map((v) => v / l);
  const hit = raySolid(w, from, d, range);
  if (!hit) return 0;
  const cls = ballisticClass(MATERIALS[w.mat[hit.i]]);
  const n = surfaceNormal(w, hit, d);
  const B = BALLISTICS[weapon] ?? BALLISTICS.rifle;
  const cosI = Math.max(0, -(d[0] * n[0] + d[1] * n[1] + d[2] * n[2]));
  const p = ricochetChance(cls, Math.asin(cosI), B.v);
  if (p < 0.05) return 0;
  // the way off it (the mirror, flatter: the model's mean way, without its scatter)
  const r = [d[0] + 2 * cosI * n[0], d[1] + 2 * cosI * n[1], d[2] + 2 * cosI * n[2]];
  const rl = Math.hypot(...r) || 1;
  const L = Math.min(60, range - hit.t);
  let worst = 0;
  for (const f of friends) {
    const q = [f.p[0] - hit.p[0], f.p[1] + 1.1 - hit.p[1], f.p[2] - hit.p[2]];
    const t = (q[0] * r[0] + q[1] * r[1] + q[2] * r[2]) / rl;
    if (t < 0 || t > L) continue;
    const off = Math.hypot(q[0] - (r[0] / rl) * t, q[1] - (r[1] / rl) * t, q[2] - (r[2] / rl) * t);
    // (the cone widens with the distance: ~8° of scatter)
    const reach = near + 0.14 * t;
    if (off < reach) worst = Math.max(worst, p * (1 - off / reach) * 0.5 + p * 0.5);
  }
  return worst;
}
