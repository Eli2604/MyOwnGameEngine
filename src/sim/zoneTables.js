/**
 * The fixed hit-zone tables as the defaults of the user's zones (FEAT-172), and the user's zones
 * put into them so every part of the simulation that reads a table hits the user's zones:
 *
 *   defaultZones('car')              the car's table (models/vehicleZones.js) as zones
 *                                    (models/hitZones.js format) to seed the Rig's from
 *   applyItemZones('car', zones)     the table becomes the user's: each zone's ×, hit points,
 *                                    box (moved or resized: one box) and effect; a zone added
 *                                    is a new part (rayZone, hitPart, integrity find it); a zone
 *                                    removed is gone. null: the table as it was.
 *   applyStoredZones(storage)        every rig item's zones saved with it (its rig definition)
 *
 * The tables: a person's (models/humanZones.js; sim/wounds.js scales a wound by zoneScale), a
 * four-legged animal's (models/creatureZones.js), the dragon's (ai/dragon.js DRAGON_ZONES), the
 * phoenix's (ai/phoenix.js PHOENIX_ZONES) and the vehicles' (models/vehicleZones.js VEHICLE_ZONES:
 * car, jet, boat, rowBoat, helicopter). A dragon's or phoenix's zone runs along its body (posed
 * every frame): its size scales the zone's radius; one removed takes no damage (× 0).
 */
import { VEHICLE_ZONES } from '../models/vehicleZones.js';
import { CREATURE_ZONES, CREATURE_ZONE } from '../models/creatureZones.js';
import { DRAGON_ZONES } from '../ai/dragon.js';
import { PHOENIX_ZONES } from '../ai/phoenix.js';
import { HUMAN_ZONES } from '../models/humanZones.js';
import { normalizeZones, ZONE_EFFECTS } from '../models/hitZones.js';
import { setItemZones, clearItemZones, storedItemZones } from './itemZones.js';

/** The items with a fixed table, and what each is. */
export const ZONE_TABLE_ITEMS = {
  human: 'A person (operator/rig.js ZONES, sim/wounds.js)',
  animal: 'A four-legged animal (models/creatureZones.js)',
  dog: 'A dog (models/creatureZones.js)',
  dragon: 'The dragon (ai/dragon.js DRAGON_ZONES)',
  phoenix: 'The phoenix (ai/phoenix.js PHOENIX_ZONES)',
  car: 'A car (models/vehicleZones.js)',
  jet: 'A jet (models/vehicleZones.js)',
  boat: 'A motor boat (models/vehicleZones.js)',
  rowBoat: 'A rowing boat (models/vehicleZones.js)',
  helicopter: 'The helicopter (models/vehicleZones.js)',
};
/** The rig kinds that share a table (a dog is an animal; jetFlight, pilot are the jet). */
export const tableOf = (item) => ({ dog: 'animal', jetFlight: 'jet', pilot: 'jet' }[item] ?? item);

/** What a table's words say a zone does, as an effect. */
function effectFrom(text = '', k = '') {
  const t = `${text} ${k}`.toLowerCase();
  if (/drops it|kills|dies|brain/.test(t)) return 'kill';
  if (/catches fire|burns|fire/.test(t)) return /leak/.test(t) ? 'leak' : 'fire';
  if (/leak/.test(t)) return 'leak';
  if (/torn off|shot away|fly off|broken|comes apart|shatter|goes flat|bent/.test(t)) return 'break';
  if (/limp|slow|sluggish|less|stalls|stops/.test(t)) return 'slow';
  if (/bleed|hit|pilot|crew|occupant|rower|men/.test(t)) return 'bleed';
  return 'none';
}
const r3 = (v) => Math.round(v * 1000) / 1000;
function unionBox(boxes) {
  const lo = [0, 1, 2].map((i) => Math.min(...boxes.map((b) => b.c[i] - b.h[i])));
  const hi = [0, 1, 2].map((i) => Math.max(...boxes.map((b) => b.c[i] + b.h[i])));
  return { center: lo.map((v, i) => r3((v + hi[i]) / 2)), size: lo.map((v, i) => r3(hi[i] - v)) };
}

const SNAP = new Map();
/** The table as it was before any user zones (a deep copy, the first time). */
function original(table) {
  if (!SNAP.has(table)) {
    const t = { human: HUMAN_ZONES, animal: CREATURE_ZONES, dragon: DRAGON_ZONES, phoenix: PHOENIX_ZONES }[table] ?? VEHICLE_ZONES[table];
    if (!t) return null;
    SNAP.set(table, JSON.parse(JSON.stringify(t)));
  }
  return SNAP.get(table);
}

/** The fixed table of an item as zones (models/hitZones.js format): the defaults the user's are seeded from. */
export function defaultZones(item) {
  const T = tableOf(item);
  const O = original(T);
  if (!O) return [];
  let out;
  if (T === 'human') {
    out = O.map((z) => ({ id: z.k, name: z.label, shape: 'box', center: z.center, size: z.size, multiplier: z.mult, hp: z.k === 'head' ? 40 : z.k === 'torso' || z.k === 'pelvis' ? 120 : 80, effect: 'none', linkedPart: z.bone }));
  } else if (T === 'animal') {
    // (its frame in shoulder heights: x its side, y up, z ahead; scaled by its shoulder in the simulation)
    out = O.map((z) => ({ id: z.k, name: z.label, shape: 'sphere', center: [0, z.c[1], z.c[0]], size: [2 * z.r, 2 * z.r, 2 * z.r], multiplier: z.mult, hp: z.vital ? 40 : 100, effect: effectFrom(z.effect, z.k), amount: 1, linkedPart: z.k }));
  } else if (T === 'dragon') {
    out = Object.entries(O).map(([k, z]) => ({ id: k, name: z.label, shape: 'sphere', center: [0, 0, 0], size: [z.r, z.r, z.r], multiplier: z.mult, hp: 300, effect: 'bleed', amount: z.bleed, linkedPart: k }));
  } else if (T === 'phoenix') {
    out = Object.entries(O).map(([k, z]) => ({ id: k, name: z.label, shape: 'sphere', center: [0, 0, 0], size: [2 * z.r, 2 * z.r, 2 * z.r], multiplier: z.mult, hp: 60, effect: 'none', linkedPart: k }));
  } else {
    out = O.map((z) => {
      const effect = effectFrom(z.effect, z.k);
      return { id: z.k, name: z.label, shape: 'box', ...unionBox(z.boxes), multiplier: z.mult, hp: z.hp, effect, ...(effect === 'leak' ? { fluid: /fuel/.test(z.k + z.label) ? 'fuel' : 'oil' } : {}), amount: effect === 'none' ? 0 : 1, linkedPart: z.sim ?? z.k };
    });
  }
  return normalizeZones(out);
}

/**
 * The user's zones put into the item's table (and kept in sim/itemZones.js for the parts the
 * table has no word for: a person's wounds, the zones added, the effects). null: the table back
 * as it was. → the set in force, or null.
 */
export function applyItemZones(item, zones) {
  const T = tableOf(item);
  const O = original(T);
  const D = defaultZones(T);
  restore(T, O);
  if (!zones) {
    clearItemZones(T);
    return null;
  }
  const set = setItemZones(T, zones, D);
  if (!O) return set;
  const userEffect = (z) => (z.effect === 'none' ? 'no effect' : `${ZONE_EFFECTS[z.effect].toLowerCase()}${z.amount ? ` (${z.amount})` : ''}`);
  if (T === 'dragon' || T === 'phoenix') {
    const live = T === 'dragon' ? DRAGON_ZONES : PHOENIX_ZONES;
    for (const k of Object.keys(live)) {
      const z = set.byId.get(k);
      const d = D.find((q) => q.id === k);
      if (!z) {
        live[k].mult = 0; // (removed: it takes no damage)
        continue;
      }
      live[k].mult = z.multiplier;
      live[k].label = z.name;
      if (z.geom) live[k].r = O[k].r * (z.size[0] / Math.max(1e-6, d.size[0]));
      if (T === 'dragon' && z.effect === 'bleed') live[k].bleed = z.amount;
    }
    return set;
  }
  if (T === 'human') return set; // (a person's wounds are scaled in sim/wounds.js)
  const live = T === 'animal' ? CREATURE_ZONES : VEHICLE_ZONES[T];
  const rows = [];
  for (const z of set.zones) {
    const o = O.find((q) => q.k === z.id);
    if (T === 'animal') {
      const row = o ? JSON.parse(JSON.stringify(o)) : { k: z.id, color: '#ff66cc', user: true };
      Object.assign(row, { label: z.name, mult: z.multiplier, effect: o && !z.custom ? o.effect : userEffect(z) });
      if (z.geom || !o) {
        row.c = [z.center[2], z.center[1]];
        row.r = Math.max(...z.size) / 2;
        delete row.spread;
      }
      rows.push(row);
    } else {
      const row = o ? JSON.parse(JSON.stringify(o)) : { k: z.id, color: '#ff66cc', size: 1, len: 1, user: true };
      Object.assign(row, { label: z.name, mult: z.multiplier, hp: z.hpMax, effect: o && !z.custom ? o.effect : userEffect(z) });
      if (z.custom || !o) row.userEffect = z.effect;
      if (z.geom || !o) {
        row.boxes = [{ c: z.center.slice(), h: z.size.map((v) => v / 2) }];
        delete row.shape;
        delete row.axis;
        row.size = 1;
        row.len = 1;
      }
      rows.push(row);
    }
  }
  live.length = 0;
  live.push(...rows);
  if (T === 'animal') {
    for (const k of Object.keys(CREATURE_ZONE)) delete CREATURE_ZONE[k];
    for (const r of rows) CREATURE_ZONE[r.k] = r;
  }
  return set;
}

/** The table back as it was (in place: every module holding it sees it). */
function restore(T, O) {
  if (!O) return;
  const copy = JSON.parse(JSON.stringify(O));
  if (T === 'dragon' || T === 'phoenix') {
    const live = T === 'dragon' ? DRAGON_ZONES : PHOENIX_ZONES;
    for (const k of Object.keys(copy)) Object.assign(live[k], copy[k]);
    return;
  }
  if (T === 'human') return;
  const live = T === 'animal' ? CREATURE_ZONES : VEHICLE_ZONES[T];
  live.length = 0;
  live.push(...copy);
  if (T === 'animal') {
    for (const k of Object.keys(CREATURE_ZONE)) delete CREATURE_ZONE[k];
    for (const r of live) CREATURE_ZONE[r.k] = r;
  }
}

/** Every rig item's saved zones put into its table (the scene's start; the Rig's save). → the items applied. */
export function applyStoredZones(storage = globalThis.localStorage) {
  const all = storedItemZones(storage);
  const done = [];
  for (const [item, zones] of Object.entries(all)) {
    if (!original(tableOf(item)) && !['tank'].includes(item)) {
      setItemZones(item, zones, []);
      done.push(item);
      continue;
    }
    applyItemZones(item, zones);
    done.push(item);
  }
  return done;
}
