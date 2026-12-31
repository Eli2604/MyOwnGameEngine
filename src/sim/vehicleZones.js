/**
 * The hit parts of the vehicles (car, jet, boat): where a hit lands on each and what it does there.
 * The rig's Car / Jet / Boat objects (rig/vehicles.js) show and edit these tables; the simulation
 * does not use them yet (a car burns from its voxels, the jet's flight model in player/flight.js keeps
 * its own five parts: `sim` names the one each zone stands for), so they are here for it to take up.
 *
 * Frame of each vehicle (as its model / mesh): front towards +x, left -z, up +y; the car and jet
 * stand on y = 0, the boat floats with its waterline at y = 0. Every zone is one or more boxes
 * ({ c: centre, h: half extents }, in metres for the vehicle's default size, VEHICLE_DIMS); a
 * `shape: 'cyl'` zone is a cylinder along its `axis` inside each box (tyres, engines). Editable
 * like the soldier's ZONES: `size` scales the cross-section, `len` the long axis, `mult` the damage.
 *
 *   const Z = vehicleZones('car');                // resolved boxes (a scaled car: pass its dims)
 *   zoneAt('car', [1.4, 0.6, 0])?.k               // 'engine'
 *   rayZone('jet', from, dir)                     // { k, zone, t, p } of the first part hit, or null
 *   rayZone('helicopter', from, dir, 80, null, new Set(['rotor']))  // ... going on past the parts in `skip`
 *   hitPart(dmg, 'boat', 'hull', 120)             // the hull 60% gone: { k, amount, value, destroyed }
 */
import RULES from '../files/rules/vehicleZones.json' with { type: 'json' };

/** Length (x), height (y) and width (z) of each vehicle as the tables are drawn for. */
export const VEHICLE_DIMS = RULES.dims;

/**
 * Per vehicle, its parts. Order matters: a point inside two zones belongs to the first
 * (the fuel tank before the cabin it sits under). `hp`: how much it takes to destroy the part
 * (bullet 25, rocket 350 before `mult`); `effect`: what the part does when it goes. The tables: src/files/rules/vehicleZones.json
 * (WP-MODELFILES8). The rowing boat's (vehicles/boat/rowBoat.js, sim/buoyancy.js): a hole in its planking below the
 * waterline lets the water in and it settles and swamps; the oars come first. The helicopter's (ai/helicopter.js takes them
 * up: `sim` is what each part does when it goes): skids on y = 0, the mast at x = 0, nose +x, the tail rotor on the right of
 * the fin; the rotors are discs (a round meets a blade only now and then: HELI.bladeChance); parts inside others come first.
 */
export const VEHICLE_ZONES = RULES.zones;
for (const zs of Object.values(VEHICLE_ZONES)) for (const z of zs) {
    z.size ??= 1;
    z.len ??= 1;
  }

/** The weapons a hit part can be struck with, and their base damage. */
export const VEHICLE_WEAPONS = RULES.weapons;

const LONG = (h) => (h[0] >= h[1] && h[0] >= h[2] ? 0 : h[1] >= h[2] ? 1 : 2);

/**
 * The zones of a vehicle as boxes in its frame, with their `size` / `len` applied, scaled to
 * `dims` ([length, height, width]; default: the size the table is drawn for).
 * @returns {{ k: string, zone: object, shape: string, axis?: string, boxes: { c: number[], h: number[] }[] }[]}
 */
export function vehicleZones(kind, dims = VEHICLE_DIMS[kind]) {
  const base = VEHICLE_DIMS[kind];
  const zs = VEHICLE_ZONES[kind];
  if (!zs) return [];
  const s = [0, 1, 2].map((i) => (dims?.[i] ?? base[i]) / base[i]);
  return zs.map((z) => {
    const boxes = z.boxes.map((b) => {
      const l = z.shape === 'cyl' ? 'xyz'.indexOf(z.axis) : LONG(b.h);
      return { c: b.c.map((v, i) => v * s[i]), h: b.h.map((v, i) => v * s[i] * (i === l ? z.len : z.size)) };
    });
    return { k: z.k, zone: z, shape: z.shape ?? 'box', axis: z.axis, boxes };
  });
}

/** Is p (vehicle frame) inside box b of a zone of this shape? */
function inside(p, b, shape, axis) {
  const d = [0, 1, 2].map((i) => (p[i] - b.c[i]) / b.h[i]);
  if (d.some((v) => Math.abs(v) > 1)) return false;
  if (shape !== 'cyl') return true;
  const a = 'xyz'.indexOf(axis);
  const [u, v] = [0, 1, 2].filter((i) => i !== a);
  return d[u] * d[u] + d[v] * d[v] <= 1;
}

/** The part at point p (vehicle frame), or null. */
export function zoneAt(kind, p, dims) {
  for (const Z of vehicleZones(kind, dims)) if (Z.boxes.some((b) => inside(p, b, Z.shape, Z.axis))) return { k: Z.k, zone: Z.zone };
  return null;
}

/**
 * The first part a ray hits (vehicle frame): { k, zone, t, p } or null. A cylinder is tested as
 * its box, then the point is checked inside it (a ray past the round edge goes on to the next).
 */
export function rayZone(kind, from, dir, maxT = 1000, dims, skip = null) {
  let best = null;
  for (const Z of vehicleZones(kind, dims))
    for (const b of skip?.has(Z.k) ? [] : Z.boxes) {
      let t0 = 0;
      let t1 = maxT;
      for (let i = 0; i < 3 && t0 <= t1; i++) {
        const lo = b.c[i] - b.h[i];
        const hi = b.c[i] + b.h[i];
        if (Math.abs(dir[i]) < 1e-12) {
          if (from[i] < lo || from[i] > hi) t0 = Infinity;
          continue;
        }
        let a = (lo - from[i]) / dir[i];
        let c = (hi - from[i]) / dir[i];
        if (a > c) [a, c] = [c, a];
        t0 = Math.max(t0, a);
        t1 = Math.min(t1, c);
      }
      if (t0 > t1 || (best && t0 >= best.t)) continue;
      // a cylinder: march through the box to the first point inside the round
      let t = t0;
      if (Z.shape === 'cyl') {
        const n = 24;
        t = null;
        for (let j = 0; j <= n; j++) {
          const tt = t0 + ((t1 - t0) * j) / n;
          if (inside(from.map((v, i) => v + dir[i] * tt), { c: b.c, h: b.h.map((v) => v * 1.0001) }, 'cyl', Z.axis)) {
            t = tt;
            break;
          }
        }
        if (t == null) continue;
      }
      if (!best || t < best.t) best = { k: Z.k, zone: Z.zone, t, p: from.map((v, i) => v + dir[i] * t) };
    }
  return best;
}

/**
 * A hit of `amount` (base damage) on part k: dmg[k] (0 whole … 1 destroyed) goes up by
 * amount × mult / hp. Returns what happened.
 */
export function hitPart(dmg, kind, k, amount) {
  const zone = VEHICLE_ZONES[kind]?.find((z) => z.k === k);
  if (!zone) return null;
  const before = dmg[k] ?? 0;
  const value = Math.min(1, before + (amount * zone.mult) / zone.hp);
  dmg[k] = value;
  // (a part the user made or changed in the Rig, FEAT-172: its own effect, sim/zoneTables.js)
  return { k, zone, amount: amount * zone.mult, value, destroyed: before < 1 && value >= 1, ...(zone.userEffect && before < 1 && value >= 1 ? { effect: zone.userEffect } : {}) };
}

/** How whole the vehicle is (1 … 0): its parts' damage weighted by their hit points. */
export function integrity(dmg, kind) {
  const zs = VEHICLE_ZONES[kind] ?? [];
  const all = zs.reduce((a, z) => a + z.hp, 0);
  return all ? 1 - zs.reduce((a, z) => a + z.hp * (dmg[z.k] ?? 0), 0) / all : 1;
}
