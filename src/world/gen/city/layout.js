import { floorPlan, planKind, CORE_W, coreDepth, WT, CORRIDOR, GENERATOR_RUNS } from './plan.js';
import { STATION, stationPlan } from '../../transport/rail/plan.js';
import { mulberry32 } from '../../../sim/rng.js';
import RULES from '../../../files/rules/cityRules.json' with { type: 'json' };
import { moreParkBlocks, parkPlan, parkSize, PARK_RULES } from './parks.js';

/**
 * The city's layout (no three.js, no DOM: the city place, its people and its traffic share it):
 * its roads, its blocks, the buildings on them and what is in them, from a seed. Pure and quick
 * (a few ms for a 400 m city), and the same for the same seed.
 *
 *   cityLayout({ seed, size: [w, d] }) -> {
 *     roads: { nodes: [{ id, p: [x, z] }], edges: [{ id, a, b, lanes, speed, kind, width }] },
 *     blocks: [{ id, poly: [[x, z]…], district, use }],
 *     buildings: [{ id, block, footprint: [[x, z]…], floors, floorH, kind, entrances: [{ p, floor,
 *                   road, kind }], units: [{ id, floor, kind, use, beds, desks, rooms }], …the
 *                   building's own: rect, x, z, width, depth, rotation, facing, mixed, district,
 *                   seed, height }],
 *     parking: [{ id, block, poly, spaces: [{ p, yaw }] }],
 *     parks: [{ id, block, poly, size, plan }]   (plan: its layout file laid on it, ./parks.js parkPlan: its walks,
 *                 areas, benches, lamps, objects, trees, the rounds its people walk and run; FEAT-479),
 *     entry: { p: [x, z], road },
 *     stations: [{ id, name, kind: 'station', rect, hall, trough, platforms: [{ id, track, rect,
 *                  edge }], entrances: [{ p, floor, road, kind }], spots: { hall, platform1, … },
 *                  plan }]   (with `rail`: the railway station, below)
 *   }
 *
 *   cityLayout({ …, rail: { from: 'e' | 'w', name }, centre: [x, z] }): a city on the railway
 *   (src/world/transport/rail/plan.js): the strip along its north edge kept clear of roads for the station and
 *   its tracks, its north street along the station's front (its entrance on that street's
 *   pavement); `centre` moves the centre district (Eastgate's by its station).
 *
 * All in the city place's own frame: metres from its corner, x east, z south. The road grid:
 * avenues (4 lanes, 50 km/h) and streets (2 lanes, 30 km/h) between blocks of varied sizes; the
 * main avenue runs along the middle (z = d/2) from the place's west edge, where the highway comes
 * in (`entry`). Each block is the space between its roads' pavements, its buildings along its
 * north and south roads (a row each when it is deep enough), their fronts and entrances to the
 * road. Districts: the centre (offices and shops at street level with flats above, a department
 * store), the residential rest (apartment blocks, rows of terraced houses, a corner shop);
 * among them a school, a hospital, a police and a fire station, car parks and a park (a city bigger
 * than a small town several: ./parks.js, src/files/rules/cityParks.json).
 *
 * A building's units (flats, offices, shops, wards, classrooms) are counted from its floor plan
 * (src/world/gen/city/plan.js), the plan its model is built from (library/models/cityBuilding.json).
 *
 * Its rules are data: src/files/rules/cityRules.json (the roads, the grid's spacing, the blocks' uses, the civic buildings,
 * the kinds by district, the buildings' widths, depths and storeys). It is the generator: tools/authoring/makeCity.mjs runs
 * it and writes the city into its scene's file (the scene's `city.layout`, its objects); a scene that opens reads that.
 */

/** The roads' kinds (src/files/rules/cityRules.json). */
export const ROADS = { avenue: RULES.roads.avenue, street: RULES.roads.street };
/** A road's speed (m/s, a tenth) for its limit (km/h): 50 → 13.9, 30 → 8.3. */
export const speedOfLimit = (kmh) => Math.round((kmh / 3.6) * 10) / 10;
/** Floor heights (m, slab to slab): multiples of 0.4 so the stairs' steps fall on a 0.2 m grid. */
export const FLOOR_H = RULES.floorH;
const GRID = RULES.roadGrid;
const EDGE = GRID.edge; // the outermost roads from the place's edge (m)
const BL = RULES.blocks, BU = RULES.buildings;
const CIVIC = Object.fromEntries(Object.entries(RULES.civic).filter(([k]) => k !== 'note'));

export const rng = (seed) => mulberry32(seed >>> 0 || 1);
const r2 = (v) => Math.round(v * 100) / 100;

/** Road lines from lo to hi, spaced 55..110 m (the rules' gap; one of them through `through`, if given). */
function lines(R, lo, hi, through) {
  const gap = () => GRID.gap[0] + R() * (GRID.gap[1] - GRID.gap[0]);
  const run = (from, to, dir) => {
    // from `from` on towards `to`: the last one at `to` itself, or none closer than 45 m to it
    const out = [];
    let x = from;
    for (;;) {
      const g = gap();
      if (dir * (to - (x + dir * g)) < GRID.lastWithin) {
        if (dir * (to - x) >= GRID.lastAtLeast) out.push(to);
        break;
      }
      x += dir * g;
      out.push(x);
    }
    return out;
  };
  const out = through == null ? [lo, ...run(lo, hi, 1)] : [...run(through, lo, -1).reverse(), through, ...run(through, hi, 1)];
  return out.map(r2);
}

export function cityLayout({ seed = 1, size = [400, 400], rail = null, centre: centreAt = null } = {}) {
  GENERATOR_RUNS.layouts++;
  const [w, d] = size;
  const R = rng(seed * 9973 + 7);
  // ---- the road grid
  const xs = lines(R, EDGE, w - EDGE);
  let zs = lines(R, EDGE, d - EDGE, d / 2);
  // (a railway station along the north edge: its strip clear of roads, the north street along its front)
  if (rail) zs = [STATION.street, ...zs.filter((z) => z > STATION.street + 40)];
  const midX = xs.reduce((a, x) => (Math.abs(x - w / 2) < Math.abs(a - w / 2) ? x : a), xs[0]);
  const xKind = xs.map((x, i) => (x === midX || i === 0 || i === xs.length - 1 ? 'avenue' : 'street'));
  const zKind = zs.map((z) => (Math.abs(z - d / 2) < 1e-6 ? 'avenue' : 'street'));
  const nodes = [];
  const edges = [];
  const nodeAt = new Map();
  const node = (x, z) => {
    const k = `${r2(x)},${r2(z)}`;
    if (!nodeAt.has(k)) {
      nodeAt.set(k, nodes.length);
      nodes.push({ id: nodes.length, p: [r2(x), r2(z)] });
    }
    return nodeAt.get(k);
  };
  const edge = (a, b, kind) => {
    const K = ROADS[kind];
    // (its speed m/s from its kind's limit, km/h: the one source of both, its signs' too; FEAT-412)
    edges.push({ id: edges.length, a, b, lanes: K.lanes, speed: speedOfLimit(K.limit), kind, width: K.width });
    return edges.length - 1;
  };
  for (const x of xs) for (const z of zs) node(x, z);
  // (along each line of constant z, then each of constant x)
  const zEdges = zs.map(() => []);
  const xEdges = xs.map(() => []);
  zs.forEach((z, j) => {
    for (let i = 0; i + 1 < xs.length; i++) zEdges[j].push({ x0: xs[i], x1: xs[i + 1], id: edge(node(xs[i], z), node(xs[i + 1], z), zKind[j]) });
  });
  xs.forEach((x, i) => {
    for (let j = 0; j + 1 < zs.length; j++) xEdges[i].push({ z0: zs[j], z1: zs[j + 1], id: edge(node(x, zs[j]), node(x, zs[j + 1]), xKind[i]) });
  });
  // the highway comes in at the west edge, on the main avenue
  const zMid = zs.findIndex((z) => Math.abs(z - d / 2) < 1e-6);
  const entryEdge = edge(node(0, d / 2), node(xs[0], d / 2), 'avenue');
  const half = (kind) => ROADS[kind].width / 2 + ROADS[kind].pavement;

  // ---- the blocks, their districts and uses
  // (the centre: the middle, or where the city wants it: Eastgate's by its station)
  const cx = centreAt?.[0] ?? w / 2, cz = centreAt?.[1] ?? d / 2;
  const blocks = [];
  for (let i = 0; i + 1 < xs.length; i++)
    for (let j = 0; j + 1 < zs.length; j++) {
      const x0 = xs[i] + half(xKind[i]), x1 = xs[i + 1] - half(xKind[i + 1]);
      const z0 = zs[j] + half(zKind[j]), z1 = zs[j + 1] - half(zKind[j + 1]);
      if (x1 - x0 < BL.least[0] || z1 - z0 < BL.least[1]) continue;
      const mx = (x0 + x1) / 2, mz = (z0 + z1) / 2;
      const centre = Math.hypot((mx - cx) / w, (mz - cz) / d) < BL.centreWithin;
      blocks.push({ id: blocks.length, poly: [[x0, z0], [x1, z0], [x1, z1], [x0, z1]].map((q) => q.map(r2)), rect: [r2(x0), r2(z0), r2(x1), r2(z1)], district: centre ? 'centre' : 'residential', use: 'buildings', i, j });
    }
  if (!blocks.some((b) => b.district === 'centre') && blocks.length) {
    const near = blocks.reduce((a, b) => (Math.hypot(b.rect[0] - cx, b.rect[1] - cz) < Math.hypot(a.rect[0] - cx, a.rect[1] - cz) ? b : a));
    near.district = 'centre';
  }
  // the civic buildings, the car parks and a park on residential blocks (a shuffled order)
  const res = blocks.filter((b) => b.district === 'residential').sort((a, b) => a.id - b.id);
  for (let k = res.length - 1; k > 0; k--) {
    const m = Math.floor(R() * (k + 1));
    [res[k], res[m]] = [res[m], res[k]];
  }
  const area = (b) => (b.rect[2] - b.rect[0]) * (b.rect[3] - b.rect[1]);
  const civic = {};
  const take = (pred) => {
    const k = res.findIndex(pred);
    return k < 0 ? null : res.splice(k, 1)[0];
  };
  for (const [kind, need] of Object.entries(CIVIC).map(([k, c]) => [k, c.block])) {
    const b = take((q) => q.rect[2] - q.rect[0] >= need[0] && q.rect[3] - q.rect[1] >= need[1]);
    if (b) civic[kind] = b;
  }
  const parkBlock = res.length > 3 ? take((q) => area(q) < BL.parkUnder) ?? take(() => true) : null;
  if (parkBlock) parkBlock.use = 'park';
  const centreBlocks = blocks.filter((b) => b.district === 'centre');
  const parkingBlocks = [];
  if (res.length > 4) {
    const b = take(() => true);
    if (b) parkingBlocks.push(b);
  }
  for (const b of parkingBlocks) b.use = 'parking';
  // (a city, not a small town: its further parks, the largest block first, then spread out; FEAT-479: ./parks.js,
  // src/files/rules/cityParks.json. A small town keeps the one above: its blocks, and so its buildings, as they were.)
  if (w * d >= PARK_RULES.count.smallTown) {
    const resAll = blocks.filter((b) => b.district === 'residential').length;
    for (const b of moreParkBlocks(res, parkBlock ? [parkBlock] : [], size, resAll)) {
      b.use = 'park';
      res.splice(res.indexOf(b), 1);
    }
  }

  // ---- the buildings: rows along the blocks' north and south roads
  const buildings = [];
  const parking = [];
  const roadOn = (side, b, x) => {
    // the road edge along a block's side under the point x (or z) of it
    if (side === 'n' || side === 's') {
      const j = side === 'n' ? b.j : b.j + 1;
      return zEdges[j].find((e) => x >= e.x0 - 1e-6 && x <= e.x1 + 1e-6)?.id ?? zEdges[j][0].id;
    }
    const i = side === 'w' ? b.i : b.i + 1;
    return xEdges[i].find((e) => x >= e.z0 - 1e-6 && x <= e.z1 + 1e-6)?.id ?? xEdges[i][0].id;
  };
  const addBuilding = (blk, kind, rect, facing, o = {}) => {
    const [x0, z0, x1, z1] = rect;
    const along = facing === 'n' || facing === 's';
    const width = r2(along ? x1 - x0 : z1 - z0);
    const depth = r2(along ? z1 - z0 : x1 - x0);
    const floors = o.floors;
    const floorH = o.floorH ?? FLOOR_H[o.mixed && kind === 'apartments' ? 'mixed' : kind];
    const rotation = { s: 0, e: 90, n: 180, w: 270 }[facing];
    const id = `b${buildings.length}`;
    const bseed = Math.floor(R() * 1e6);
    const x = r2((x0 + x1) / 2), z = r2((z0 + z1) / 2);
    const plan = floorPlan({ id, width, depth, floors, floorH, kind, mixed: !!o.mixed, seed: bseed });
    const toPlace = local(x, z, rotation);
    const entrances = plan.entrances.map((e) => {
      const p = toPlace(e.p[0], e.p[1] + WT / 2 + 0.05);
      return { p, floor: 0, road: roadOn(facing, blk, along ? p[0] : p[1]), kind: e.kind, ...(e.unit ? { unit: e.unit } : {}) };
    });
    const units = plan.units.map((u) => {
      const L = plan.levels[u.floor];
      const rooms = u.rooms.map((rid) => {
        const r = L.rooms.find((q) => q.id === rid) ?? plan.levels.flatMap((l) => l.rooms).find((q) => q.id === rid);
        const a = toPlace(r.rect[0], r.rect[1]), c = toPlace(r.rect[2], r.rect[3]);
        return { id: rid, kind: r.kind, floor: Number(rid.split(':')[0]), beds: r.beds, desks: r.desks, rect: [Math.min(a[0], c[0]), Math.min(a[1], c[1]), Math.max(a[0], c[0]), Math.max(a[1], c[1])] };
      });
      // (a house's unit is all its floors: its rooms on each)
      if (u.floors) for (const L2 of plan.levels.slice(1)) for (const r of L2.rooms) if (r.unit === u.id && !rooms.some((q) => q.id === r.id)) {
        const a = toPlace(r.rect[0], r.rect[1]), c = toPlace(r.rect[2], r.rect[3]);
        rooms.push({ id: r.id, kind: r.kind, floor: L2.floor, beds: r.beds, desks: r.desks, rect: [Math.min(a[0], c[0]), Math.min(a[1], c[1]), Math.max(a[0], c[0]), Math.max(a[1], c[1])] });
      }
      return { id: u.id, floor: u.floor, kind: u.kind, use: u.use, beds: u.beds, desks: u.desks, rooms, ...(u.floors ? { floors: u.floors } : {}) };
    });
    buildings.push({
      id,
      block: blk.id,
      footprint: [[x0, z0], [x1, z0], [x1, z1], [x0, z1]].map((q) => q.map(r2)),
      rect: rect.map(r2),
      x, z, width, depth, rotation, facing,
      floors, floorH, height: r2(floors * floorH),
      kind,
      mixed: !!o.mixed,
      district: blk.district,
      seed: bseed,
      entrances,
      units,
    });
  };

  for (const blk of blocks) {
    const [bx0, bz0, bx1, bz1] = blk.rect;
    const bw = bx1 - bx0, bd = bz1 - bz0;
    if (blk.use === 'park') continue;
    if (blk.use === 'parking') {
      parking.push(carPark(parking.length, blk, blk.rect, roadOn));
      continue;
    }
    const twoRows = bd >= BL.twoRowsFrom;
    const rows = twoRows ? [{ facing: 'n', z0: bz0, z1: bz0 + bd / 2 }, { facing: 's', z0: bz0 + bd / 2, z1: bz1 }] : [{ facing: 'n', z0: bz0, z1: bz1 }];
    let civicKind = Object.keys(civic).find((k) => civic[k] === blk);
    for (const row of rows) {
      const rowD = row.z1 - row.z0;
      let x = bx0;
      // a civic building first in its block's first row
      if (civicKind) {
        const [cw, cd0, fl] = [...CIVIC[civicKind].size, CIVIC[civicKind].floors];
        const cd = Math.min(cd0, rowD - 1);
        place(blk, civicKind, x, x + Math.min(cw, bw), row, cd, { floors: fl });
        x += Math.min(cw, bw) + 2;
        civicKind = null;
      }
      while (bx1 - x >= 7) {
        const kind = pickKind(R, blk.district);
        if (kind === 'house') {
          // a terrace of houses of one width, touching
          const T = BU.terrace;
          const hw = T.width[0] + Math.round(R() * T.width[1]) * T.width[2];
          const n = Math.min(Math.floor((bx1 - x) / hw), T.count[0] + Math.floor(R() * T.count[1]));
          if (n < 1) break;
          const fl = 2 + (R() < T.thirdFloor ? 1 : 0);
          const hd = Math.min(T.deepest, rowD - 4);
          for (let k = 0; k < n; k++) place(blk, 'house', x + k * hw, x + (k + 1) * hw, row, hd, { floors: fl, setback: T.setback });
          x += n * hw + T.gap;
          continue;
        }
        const W0 = BU.width[kind];
        let bwid = Math.round(W0[0] + R() * (W0[1] - W0[0]));
        const left = bx1 - x;
        if (left < W0[0]) {
          if (left < BU.leastLeft) break;
          bwid = left;
        } else if (left - bwid < BU.leastLeft) bwid = left;
        bwid = Math.min(bwid, BU.widest);
        const DP = BU.depth[kind] ?? BU.depth.apartments;
        const depth = Math.min(rowD - 1, DP[0] + Math.round(R() * DP[1]));
        if (depth < minDepth(kind)) break;
        const FL = BU.floors[kind === 'offices' ? 'offices' : blk.district];
        const floors = kind === 'shop' ? BU.floors.shop[0] + (R() < BU.floors.shop[1] ? 1 : 0) : FL[0] + Math.floor(R() * FL[1]);
        const mixed = blk.district === 'centre' && kind !== 'shop' && R() < BU.mixedInCentre;
        place(blk, kind, x, x + bwid, row, depth, { floors, mixed, setback: BU.setback[blk.district] });
        x += bwid + BU.gap[blk.district];
      }
    }
    // a courtyard car park behind a single row in a deep enough block
    if (!twoRows && bd >= BL.courtyardParkingFrom) parking.push(carPark(parking.length, blk, [bx0 + 2, bz0 + 22, bx1 - 2, bz1 - 2], roadOn, 's'));
  }

  function place(blk, kind, x0, x1, row, depth, o = {}) {
    const sb = o.setback ?? 0;
    const rect = row.facing === 'n' ? [x0, row.z0 + sb, x1, row.z0 + sb + depth] : [x0, row.z1 - sb - depth, x1, row.z1 - sb];
    addBuilding(blk, kind, rect, row.facing, o);
  }

  // (each park its layout file laid on its block, by its size: ./parks.js parkPlan; its own seed, not the city's draws)
  const parks = blocks.filter((b) => b.use === 'park').map((b, k) => {
    const id = `park${k}`;
    return { id, block: b.id, poly: b.poly, size: parkSize((b.rect[2] - b.rect[0]) * (b.rect[3] - b.rect[1])), plan: parkPlan({ id, rect: b.rect, seed: seed * 131 + b.id }) };
  });
  return {
    seed,
    size: [w, d],
    roads: { nodes, edges, xs, zs, xKind, zKind },
    blocks: blocks.map(({ i, j, ...b }) => b),
    buildings,
    parking,
    parks,
    entry: { p: [0, r2(d / 2)], road: entryEdge },
    centreBlocks: centreBlocks.map((b) => b.id),
    stations: rail ? [railStation(rail, w, zEdges[0])] : [],
  };
}

/** The least depth a kind's plan takes (a corridor plan: two strips, the corridor, the stair core). */
function minDepth(kind) {
  if (planKind(kind) === 'hall') return 2 * WT + coreDepth(FLOOR_H[kind]) + 6;
  return 2 * WT + CORRIDOR + 2 * Math.max(4.6, coreDepth(FLOOR_H.offices));
}

function pickKind(R, district) {
  const r = R();
  const K = RULES.kinds[district] ?? RULES.kinds.residential;
  return (K.find(([, p]) => r < p) ?? K[K.length - 1])[0];
}

/** A building's frame to the place's: (x, z) of it, turned by `rotation` (as the voxelizer turns it) about its middle. */
export function local(cx, cz, rotation) {
  const a = (rotation * Math.PI) / 180;
  const c = Math.round(Math.cos(a) * 1e9) / 1e9, s = Math.round(Math.sin(a) * 1e9) / 1e9;
  // (R_y: x' = c x + s z, z' = -s x + c z: models/composite.js rotationMatrix)
  return (x, z) => [r2(cx + c * x + s * z), r2(cz - s * x + c * z)];
}

/** A car park on a rect of a block: bays 2.5 × 5 m in rows either side of 6 m aisles, its way in off the road beside it. */
function carPark(k, blk, rect, roadOn, side = 'n') {
  const [x0, z0, x1, z1] = rect;
  const spaces = [];
  for (let z = z0 + 1; z + 16 <= z1; z += 16) {
    for (let x = x0 + 1; x + 2.5 <= x1 - 1; x += 2.5) {
      spaces.push({ p: [r2(x + 1.25), r2(z + 2.5)], yaw: 0 });
      spaces.push({ p: [r2(x + 1.25), r2(z + 13.5)], yaw: 180 });
    }
  }
  return { id: `park-lot${k}`, block: blk.id, poly: [[x0, z0], [x1, z0], [x1, z1], [x0, z1]], rect, spaces, road: roadOn(side, blk, (x0 + x1) / 2) };
}

/**
 * The railway station of a city with a line (cityLayout's `rail`: { from: 'e' | 'w', name }): in
 * the strip along the north edge (src/world/transport/rail/plan.js), its building fronting the north street.
 * For the city's life: its entrance on the street's pavement (as a building's, with its road),
 * the spots inside (the ticket hall, the platforms, where one waits), and the rects of its parts.
 */
function railStation(rail, w, northEdges) {
  const P = stationPlan(w, rail.from);
  const S = STATION;
  const mid = P.mid;
  const road = northEdges.find((e) => mid >= e.x0 - 1e-6 && mid <= e.x1 + 1e-6)?.id ?? northEdges[0].id;
  const [x0, x1] = [Math.min(P.trough[0], P.plat[0]), Math.max(P.trough[1], P.plat[1])];
  return {
    id: 'station',
    name: rail.name ?? 'Station',
    kind: 'station',
    from: rail.from,
    plan: P,
    rect: [r2(x0), 0, r2(x1), S.forecourt[1]],
    trough: [r2(P.trough[0]), S.trough[0], r2(P.trough[1]), S.trough[1]],
    hall: [r2(P.hall[0]), S.hall[0], r2(P.hall[1]), S.hall[1]],
    platforms: [
      { id: 1, track: 'B', rect: [P.plat[0], S.platS[0], P.plat[1], S.platS[1]], edge: S.platS[0] },
      { id: 2, track: 'A', rect: [P.plat[0], S.platN[0], P.plat[1], S.platN[1]], edge: S.platN[1] },
    ],
    // its way in from the street (the forecourt's edge on the pavement), as a building's entrance
    entrances: [{ p: [r2(mid), r2(S.forecourt[1] + 0.5)], floor: 0, road, kind: 'main' }],
    // where people go in it: the ticket hall, the platforms (waiting), the footbridge's ends
    spots: {
      hall: [r2(mid), r2((S.hall[0] + S.hall[1]) / 2)],
      platform1: [r2(mid), r2((S.platS[0] + S.platS[1]) / 2)],
      platform2: [r2(mid), r2((S.platN[0] + S.platN[1]) / 2)],
      bridge1: [r2(P.footbridge - P.stairDir * 13.5), S.platS[1] - 2],
      bridge2: [r2(P.footbridge - P.stairDir * 13.5), S.platN[0] + 2],
    },
  };
}
