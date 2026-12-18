import { floorPlan, WT, IW, CORE_W } from '../city/plan.js';
import { furnishRoom } from '../city/furnish.js';
import { rng as seeded } from '../city/layout.js';
import { hexToRgb } from './util.js';
import { buildingPrims, buildingRig } from './buildingFile.js';
import { layoutPoints } from '../rig/rigLayout.js';
import { CITY_WALLS, cityBuildingFileId } from './cityBuildingDesign.js';

/**
 * A building of the city (src/city/layout.js puts them on its blocks; src/city/cityPlace.js
 * builds the city of them): apartments, offices, a shop, a terraced house, a school, a hospital,
 * a police or a fire station, of so many floors, built from its floor plan (src/city/plan.js),
 * in one of three details:
 *
 *  - 'full': every floor as it is: the floor slabs, the stair core (a dog-leg stair a storey,
 *    its half landings, a wall between the flights, a rail round the well at the top), the
 *    corridor, the units' walls (masonry between units and onto the corridor, plasterboard inside
 *    a flat), the doors (sim/doors.js: a flat's front door shut, the doors inside it open), the
 *    windows in the outer walls with their panes and frames and curtains, and the rooms furnished
 *    by their kind (src/city/furnish.js: beds, sofas, bookshelves of books, kitchens, bathrooms,
 *    desks, shelves of goods), their chairs and sofas seats (world.seats); what can be moved
 *    rigid bodies (bodies: sim/furniture.js, asleep until touched). Its interior is meant
 *    for a place of its own on a fine grid (0.2 m: the stairs' steps; cityPlace makes one a
 *    building, entered by its door).
 *  - 'shell': the outside as it is (walls, the windows where the rooms have them, the roof, the
 *    entrance doors) and its floors' slabs, hollow inside: the city's own coarse grid. Its main
 *    entrance is a portal into its full interior (`doorTo`).
 *  - 'box': walls and a roof, no openings: far off.
 *
 * Its fabric from its file when one is read for its parameters (FEAT-200, PLAN3 HI group 5:
 * models/cityBuildingDesign.js writes one a parameter set, its storeys' facades, slabs, insides and
 * stairs pieces stored once; scripts/makeBuildingFiles.mjs the library's): its band of floors, its
 * detail and its colour the file's ctx (fileCtx). Its furniture, its portals and what is in it
 * stay this code's, from the same plan; a set with no file is built here as before.
 *
 * Its frame: x along its front (width), z across (depth), the front with the entrance at +z, y
 * up from the ground (models/house.js's). The build returns, besides its prims, `city`: what is
 * in it (items: every bed, desk, bookshelf… with its room and floor; the plan's units and doors).
 */
const WALLS = CITY_WALLS;
const thinOf = (h) => (m) => Math.min(1, Math.max(0.004, m / h));

/**
 * The band of floors built inside (full detail): [lo, hi) of its F floors. floorTo 0 means "its top"
 * (a "0 means auto" param: read with > , never ??, PLAN3 DZ), floorFrom 0 the ground floor.
 */
export function floorBand(p, F) {
  const lo = Math.min(F - 1, Math.max(0, Math.round(p.floorFrom ?? 0)));
  const hi = p.floorTo > lo ? Math.min(F, Math.round(p.floorTo)) : F;
  return [lo, hi];
}

/**
 * Its file's id when one is read (node: on the disk; the page: read or made in memory, cityBuildingFileFor) for its
 * parameters, else null. A bare box is always the code's.
 */
export function cityFileOf(p) {
  if (p.detail === 'box') return null;
  const id = cityBuildingFileId(p);
  return buildingRig(id) ? id : null;
}

/** The ctx its file is built by: its band's storeys (f<k>, t<k> its top, y<k> where each stands), its detail, its colours. */
export function fileCtx(id, p, h, [lo, hi], wallCol, curtainCol) {
  // (its storeys' frames are in the file's frame: its origin, the ground floor's top, over the slab's underside)
  const y0 = layoutPoints(buildingRig(id), 'origin')[0]?.position[1] ?? 0;
  const H = p.floorH, full = p.detail === 'full';
  const ctx = { inside: full, coarse: !full && h >= 0.5, fine: h <= 0.3, roofed: hi === p.floors, yTop: y0 + (hi - lo) * H, colors: { 'Outer walls': wallCol, Parapet: wallCol, 'Gable walls': wallCol, Curtains: curtainCol } };
  for (let k = lo; k < hi; k++) Object.assign(ctx, { [`f${k}`]: true, [`y${k}`]: y0 + (k - lo) * H, ...(k === hi - 1 ? { [`t${k}`]: true } : {}) });
  return ctx;
}

export default {
  label: 'City building (flats, offices, shops; furnished floors)',
  params: {
    kind: { value: 'apartments', options: ['apartments', 'offices', 'shop', 'house', 'school', 'hospital', 'police', 'fire'], label: 'Kind' },
    width: { value: 20, min: 6, max: 44, step: 0.5, label: 'Width along its front (m)' },
    depth: { value: 14, min: 9, max: 22, step: 0.5, label: 'Depth (m)' },
    floors: { value: 3, min: 1, max: 14, step: 1, label: 'Floors' },
    floorH: { value: 2.8, min: 2.8, max: 4.4, step: 0.4, label: 'Floor height (m, slab to slab)' },
    mixed: { value: false, label: 'Shops on the ground floor' },
    detail: { value: 'full', options: ['full', 'shell', 'box'], label: 'Detail' },
    seed: { value: 1, min: 1, max: 999999, step: 1, label: 'Seed (its colours, its furniture)' },
    color: { value: '', color: true, label: 'Wall colour (empty: by its seed)' },
    doorTo: { value: '', label: 'Place its door leads into (its interior)' },
    exitTo: { value: '', label: 'Place its door leads out to (from its interior: ..)' },
    floorFrom: { value: 0, min: 0, max: 14, step: 1, label: 'Inside: from floor (a band of a tall one)' },
    floorTo: { value: 0, min: 0, max: 14, step: 1, label: 'Inside: up to floor (0: its top)' },
    upTo: { value: '', label: 'Place its stairs lead up to (the band above)' },
    downTo: { value: '', label: 'Place its stairs lead down to (the band below)' },
    bodies: { value: true, label: 'Inside: its furniture as bodies (they fall, tip, break, burn)' },
  },
  build(p, { h }) {
    const thin = thinOf(h);
    const P = floorPlan({ id: 'b', width: p.width, depth: p.depth, floors: p.floors, floorH: p.floorH, kind: p.kind, mixed: p.mixed, seed: p.seed });
    const { W, D, floorH: H, floors: F } = P;
    const R = seeded(p.seed * 31 + 5);
    const [wallMat, palette] = WALLS[p.kind] ?? WALLS.apartments;
    const wallCol = hexToRgb(p.color || palette[Math.floor(R() * palette.length) % palette.length]);
    const full = p.detail === 'full';
    const box = p.detail === 'box';
    const st = Math.max(h, 0.2); // slab
    // (in full detail a band of its floors, lo..hi-1, may be built alone, lo on the ground: a tall
    // building's inside in places of a few floors each, joined by their stairs)
    const [lo, hi] = full ? floorBand(p, F) : [0, F];
    const NF = hi - lo;
    const roofed = hi === F;
    const top = NF * H;
    const hx = W / 2, hz = D / 2;
    const prims = [];
    // (its fabric: these prims, or none when its file is its fabric)
    const B = (x0, y0, z0, x1, y1, z1, o) => fabric.push({ shape: 'box', min: [Math.min(x0, x1), y0, Math.min(z0, z1)], max: [Math.max(x0, x1), y1, Math.max(z0, z1)], ...o });
    const wall = { material: wallMat, color: wallCol, variation: 0.05, anchored: true };
    const slab = { material: 'concrete', color: [0.62, 0.62, 0.6], anchored: true };
    const flat = p.kind !== 'house';
    const fileId = cityFileOf({ ...p, floors: F, floorH: H });
    const fabric = fileId ? [] : prims;
    if (fileId) {
      const curtainCol = [[0.8, 0.75, 0.55], [0.6, 0.2, 0.2], [0.3, 0.4, 0.6], [0.85, 0.85, 0.82]][(p.seed ?? 1) % 4];
      prims.push(...buildingPrims(fileId, h, fileCtx(fileId, { ...p, floors: F, floorH: H }, h, [lo, hi], wallCol, curtainCol)));
    }

    // ---- the ground slab, the outer walls, the floors, the roof
    B(-hx, -h, -hz, hx, 0, hz, slab);
    B(-hx, 0, -hz, hx, top, -hz + WT, wall);
    B(-hx, 0, hz - WT, hx, top, hz, wall);
    B(-hx, 0, -hz, -hx + WT, top, hz, wall);
    B(hx - WT, 0, -hz, hx, top, hz, wall);
    const holes = full ? [P.core.rect] : [];
    // (a shell on a coarse grid, the city's: its roof only, no floors inside, fewer solids to
    // step; its floors are its inside's, a place of its own)
    const coarseShell = !full && h >= 0.5;
    for (let k = coarseShell ? NF : 1; k <= NF; k++) {
      // (the roof's slab whole: over the stairs too; and a band's ceiling)
      for (const r of rectMinus([-hx + WT, -hz + WT, hx - WT, hz - WT], k < NF ? holes : [])) B(r[0], k * H - st, r[1], r[2], k * H, r[3], slab);
    }
    if (!roofed) {
      // (the band above is a place of its own)
    } else if (flat) {
      // a parapet round a flat roof, its roofing felt under grey ballast gravel (render/worldSurface.js
      // draws it as the gravel layer)
      const pt = Math.max(h, 0.25);
      B(-hx, top, -hz, hx, top + 0.9, -hz + pt, wall);
      B(-hx, top, hz - pt, hx, top + 0.9, hz, wall);
      B(-hx, top, -hz, -hx + pt, top + 0.9, hz, wall);
      B(hx - pt, top, -hz, hx, top + 0.9, hz, wall);
      B(-hx + pt, top, -hz + pt, hx - pt, top + Math.max(h * 0.5, 0.02), hz - pt, { material: 'plastic', color: [0.42, 0.41, 0.39], density: thin(0.005), mode: 'fill' });
      if (!box && (p.kind === 'offices' || p.kind === 'hospital')) B(hx - 4, top, -hz + 1, hx - 1.5, top + 1.2, -hz + 2.6, { material: 'steel', color: [0.7, 0.72, 0.7], density: 0.15 });
    } else {
      // a terraced house's gable roof, its ridge along the street (its gable ends on its neighbours')
      const pitch = (38 * Math.PI) / 180, oh = 0.3, half = hz + oh, rise = half * Math.tan(pitch);
      const y0 = top - oh * Math.tan(pitch);
      fabric.push(
        { shape: 'gable', x0: -hx, x1: hx, y0, half, rise, shell: h * 2.2, material: 'wood', density: thin(0.03) },
        { shape: 'gable', x0: -hx, x1: hx, y0, half, rise, shell: h * 1.05, material: 'tiles', mode: 'replace', density: thin(0.024), color: [0.55, 0.25, 0.18] },
        { shape: 'gable', x0: -hx, x1: -hx + WT, y0: top, half: hz, rise: hz * Math.tan(pitch), material: 'brick', color: wallCol, mode: 'fill' },
        { shape: 'gable', x0: hx - WT, x1: hx, y0: top, half: hz, rise: hz * Math.tan(pitch), material: 'brick', color: wallCol, mode: 'fill' },
      );
    }
    if (box) return { prims, city: { plan: summary(P), items: [] } };

    // ---- windows, where the rooms are, and the doors out
    const frameMat = p.kind === 'house' || p.kind === 'apartments' ? ['wood', [0.92, 0.9, 0.86], 0.05] : ['aluminium', [0.55, 0.56, 0.58], 0.003];
    const outDoors = P.levels[0].doors.filter((d) => d.b === null);
    const curtains = [];
    const band = P.levels.filter((L) => L.floor >= lo && L.floor < hi);
    for (const L of band) {
      const f = (L.floor - lo) * H;
      for (const r of L.rooms) {
        for (const side of r.outer) {
          const alongX = side === 'z0' || side === 'z1';
          const [a0, a1] = alongX ? [r.rect[0], r.rect[2]] : [r.rect[1], r.rect[3]];
          const len = a1 - a0;
          const shopFront = r.kind === 'shop' && side === 'z1' && L.floor === 0;
          const wide = ['office', 'classroom', 'ward', 'meeting', 'shop', 'garage', 'dorm'].includes(r.kind);
          const ww = shopFront ? Math.min(3, len - 1) : r.kind === 'bathroom' ? 0.6 : wide ? 1.8 : 1.2;
          if (len < ww + 0.6 || r.kind === 'stairs' && side !== 'z0' && side !== 'z1') continue;
          const n = Math.max(1, Math.floor((len - 0.4) / (ww + (shopFront ? 0.4 : wide ? 0.6 : 1.4))));
          const sill = shopFront ? 0.3 : r.kind === 'bathroom' ? 1.5 : r.kind === 'stairs' ? 1.2 : 0.9;
          const head = Math.min(H - st - 0.35, shopFront ? 2.8 : 2.2);
          for (let k = 0; k < n; k++) {
            const c = a0 + (len * (k + 0.5)) / n;
            // (not where a door goes out)
            if (side === 'z1' && L.floor === 0 && outDoors.some((d) => Math.abs(d.p[0] - c) < (d.w + ww) / 2 + 0.25)) continue;
            windowIn(fabric, { side, c, w: ww, y0: f + sill, y1: f + head, hx, hz, h, thin, frame: frameMat });
            if (full && !fileId && (r.kind === 'living' || r.kind === 'bedroom')) curtains.push(curtainAt(side, c, ww, f + sill, f + head, hx, hz, h, R));
          }
        }
      }
    }
    let doorNo = 0;
    for (const d of lo === 0 ? outDoors : []) {
      const x = d.p[0], dw = d.w;
      const tall = d.kind === 'garage' ? Math.min(H - st - 0.2, 3.8) : 2.3;
      B(x - dw / 2, 0, hz - WT - 0.01, x + dw / 2, tall, hz + 0.01, { mode: 'carve' });
      const glass = d.kind === 'shop' || (d.kind === 'entrance' && ['offices', 'hospital', 'shop', 'school', 'police'].includes(p.kind));
      const leaf = d.kind === 'garage' ? { material: 'steel', color: [0.7, 0.15, 0.12], density: thin(0.002) } : glass ? { material: 'glass', color: [0.6, 0.7, 0.75], density: thin(0.01) } : { material: 'wood', color: [0.35, 0.2, 0.12], density: thin(0.045) };
      B(x - dw / 2, 0, hz - WT / 2 - h / 2, x + dw / 2, tall, hz - WT / 2 + h / 2, { ...leaf, door: `${d.kind === 'garage' ? 'bay door' : d.kind === 'shop' ? 'shop door' : 'front door'} ${++doorNo}` });
      // a canopy over the main entrance of a block (a thin slab: not at a coarse grid, where its one
      // voxel was a metre-thick grey lump over the door)
      if (d.kind === 'entrance' && flat && h <= 0.3) B(x - dw / 2 - 0.6, 2.8, hz, x + dw / 2 + 0.6, 2.8 + Math.max(h, 0.15), hz + 1.4, { ...slab, color: [0.5, 0.5, 0.48] });
    }
    const main = P.entrances[0];
    const portals = [];
    let spawn;
    if (main && lo === 0) {
      const ex = main.p[0];
      if (!full && p.doorTo) portals.push({ p: [ex, 0, hz + 0.7], r: 1.0, to: p.doorTo, label: `Door: into the ${LABEL[p.kind]}`, arrive: { p: [ex, 0, hz + 1.9], yaw: Math.PI / 2 } });
      if (full) {
        spawn = { p: [ex, 0, hz - WT - 1.4], yaw: -Math.PI / 2 };
        if (p.exitTo) portals.push({ p: [ex, 0, hz + 0.9], r: 0.9, to: p.exitTo, label: 'Door: out to the street', arrive: { p: [ex, 0, hz - WT - 1.4], yaw: -Math.PI / 2 } });
      }
    }
    if (!full) return { prims, portals, city: { plan: summary(P), items: [] } };
    // a band's stairs on to the bands above and below (portals at the stair core)
    {
      const { boxAB, at } = coreMap(P.core);
      void boxAB;
      const front = (y) => at(CORE_W / 2, -1.0, y);
      if (hi < F && p.upTo) portals.push({ p: at(FLIGHT / 2, 0.6, (NF - 1) * H), r: 0.9, to: p.upTo, label: `Stairs: up to floor ${hi}`, arrive: { p: front((NF - 1) * H), yaw: 0 } });
      if (lo > 0 && p.downTo) {
        const arrive = { p: front(0), yaw: 0 };
        portals.push({ p: at(FLIGHT + 0.2 + FLIGHT / 2, 0.6, 0), r: 0.9, to: p.downTo, label: `Stairs: down to floor ${lo - 1}`, arrive });
        spawn ??= arrive;
      }
    }

    // ---- inside: the walls, the doors, the stairs, the furniture, floor by floor
    const seats = [];
    const items = [];
    const furniture = [];
    let ignite = null;
    const brickIn = p.kind === 'house' || p.kind === 'apartments' || p.kind === 'school' || p.kind === 'police' || p.kind === 'fire';
    const party = { material: brickIn ? 'brick' : 'concrete', color: [0.85, 0.83, 0.78], anchored: true };
    const partition = { material: 'plaster', color: [0.92, 0.9, 0.86] };
    for (const L of band) {
      const f = (L.floor - lo) * H;
      const wtop = f + H - st;
      // walls on every room's inner sides (the corridor's are its neighbours'): masonry between
      // units and onto the common parts, plasterboard within a unit
      for (const r of L.rooms) {
        if (r.kind === 'corridor') continue;
        for (const side of ['x0', 'x1', 'z0', 'z1']) {
          if (r.outer.includes(side)) continue;
          const [x0, z0, x1, z1] = r.rect;
          const across = L.rooms.filter((q) => q !== r && touches(r.rect, q.rect, side));
          const same = r.unit && across.length && across.every((q) => q.unit === r.unit);
          const m = same ? partition : party;
          if (side === 'x0' || side === 'x1') {
            const x = side === 'x0' ? x0 : x1;
            B(x - IW / 2, f, z0 - IW / 2, x + IW / 2, wtop, z1 + IW / 2, m);
          } else {
            const z = side === 'z0' ? z0 : z1;
            B(x0 - IW / 2, f, z - IW / 2, x1 + IW / 2, wtop, z + IW / 2, m);
          }
        }
      }
      // the doors: their openings through the walls, and their leaves
      for (const d of L.doors) {
        if (d.b === null) continue;
        const [x, z] = d.p;
        const dh = d.kind === 'open' ? wtop - f : 2.1;
        const th = IW / 2 + 0.06;
        const [a0, a1, b0, b1] = d.axis === 'x' ? [x - d.w / 2, x + d.w / 2, z - th, z + th] : [x - th, x + th, z - d.w / 2, z + d.w / 2];
        B(a0, f, b0, a1, f + dh, b1, { mode: 'carve' });
        if (d.kind === 'open') continue;
        const ra = L.rooms.find((q) => q.id === d.a), rb = L.rooms.find((q) => q.id === d.b);
        // (a flat's front door shut, the doors inside it open)
        const front = (ra?.kind === 'corridor' || rb?.kind === 'corridor') && (ra?.unit || rb?.unit);
        const [c0, c1, e0, e1] = d.axis === 'x' ? [x - d.w / 2, x + d.w / 2, z - h / 2, z + h / 2] : [x - h / 2, x + h / 2, z - d.w / 2, z + d.w / 2];
        B(c0, f, e0, c1, f + 2.1, e1, { material: 'wood', color: front ? [0.4, 0.25, 0.15] : [0.9, 0.88, 0.82], density: thin(front ? 0.045 : 0.035), door: `door ${d.id}`, doorOpen: !front });
      }
      // the stairs up to the next floor; a rail round the well on the top floor
      if (L.floor < hi - 1) fabric.push(...stairPrims(P.core, f, H, h));
      fabric.push(...corePrims(P.core, f, H, st, L.floor === hi - 1));
      // the furniture, room by room (one style a unit)
      for (const r of L.rooms) {
        const rr = seeded(p.seed * 131 + hashStr(r.unit ?? r.id));
        const doors = L.doors.filter((d) => d.a === r.id || d.b === r.id);
        const fr = furnishRoom(r, { f, doors, rng: rr, bodies: p.bodies !== false });
        prims.push(...fr.prims);
        seats.push(...fr.seats);
        furniture.push(...fr.furniture);
        for (const it of fr.items) items.push({ ...it, room: r.id, floor: L.floor, unit: r.unit, kindOfRoom: r.kind });
        ignite ??= fr.ignite;
      }
    }
    prims.push(...curtains);
    return { prims, seats, furniture, portals, spawn, ignite: ignite ?? undefined, city: { plan: summary(P), items } };
  },
};

const LABEL = { apartments: 'apartment block', offices: 'office block', shop: 'shop', house: 'house', school: 'school', hospital: 'hospital', police: 'police station', fire: 'fire station' };

/** What a building's plan holds (its floors' rooms and doors, its units, its stair core). */
function summary(P) {
  return { W: P.W, D: P.D, floorH: P.floorH, floors: P.floors, plan: P.plan, core: P.core, levels: P.levels, units: P.units, entrances: P.entrances };
}

const hashStr = (s) => {
  let x = 7;
  for (let k = 0; k < s.length; k++) x = (x * 31 + s.charCodeAt(k)) >>> 0;
  return x % 100003;
};

/** Does room rect b lie across side `side` of rect a (sharing some of that wall)? */
function touches(a, b, side) {
  const e = 0.02;
  if (side === 'x0') return Math.abs(b[2] - a[0]) < e && b[1] < a[3] - e && b[3] > a[1] + e;
  if (side === 'x1') return Math.abs(b[0] - a[2]) < e && b[1] < a[3] - e && b[3] > a[1] + e;
  if (side === 'z0') return Math.abs(b[3] - a[1]) < e && b[0] < a[2] - e && b[2] > a[0] + e;
  return Math.abs(b[1] - a[3]) < e && b[0] < a[2] - e && b[2] > a[0] + e;
}

/** A rect less the holes in it (each hole inside it): up to four rects round each. */
export function rectMinus(r, holes) {
  let out = [r];
  for (const hl of holes) {
    const next = [];
    for (const q of out) {
      if (hl[0] >= q[2] || hl[2] <= q[0] || hl[1] >= q[3] || hl[3] <= q[1]) {
        next.push(q);
        continue;
      }
      const x0 = Math.max(q[0], hl[0]), x1 = Math.min(q[2], hl[2]);
      if (hl[1] > q[1]) next.push([q[0], q[1], q[2], hl[1]]);
      if (hl[3] < q[3]) next.push([q[0], hl[3], q[2], q[3]]);
      const z0 = Math.max(q[1], hl[1]), z1 = Math.min(q[3], hl[3]);
      if (x0 > q[0]) next.push([q[0], z0, x0, z1]);
      if (x1 < q[2]) next.push([x1, z0, q[2], z1]);
    }
    out = next;
  }
  return out;
}

/** A point of the stair core: a along its entry side (0..CORE_W), b in from it. */
function coreMap(core) {
  const [x0, z0, x1, z1] = core.rect;
  const depth = core.entry === 'u0' ? x1 - x0 : z1 - z0;
  const map = core.entry === 'u0' ? (a, b) => [x0 + b, z0 + a] : (a, b) => [x0 + a, z1 - b];
  const boxAB = (a0, b0, a1, b1, y0, y1, o) => {
    const [p, q] = map(a0, b0), [r, s] = map(a1, b1);
    return { shape: 'box', min: [Math.min(p, r), y0, Math.min(q, s)], max: [Math.max(p, r), y1, Math.max(q, s)], ...o };
  };
  const at = (a, b, y) => {
    const [x, z] = map(a, b);
    return [x, y, z];
  };
  return { depth, boxAB, at };
}

const FLIGHT = (CORE_W - 0.2) / 2; // a flight's width

/** One storey's stair from floor height f: up the first flight, the half landing, up the second. */
function stairPrims(core, f, H, h) {
  const { n, rise, run } = core.stair;
  const T = run / n;
  const { depth, boxAB } = coreMap(core);
  const conc = { material: 'concrete', color: [0.7, 0.69, 0.66], anchored: true };
  const out = [];
  const thick = Math.max(0.3, 2 * h);
  for (let i = 1; i <= n; i++) {
    const y = f + i * rise;
    out.push(boxAB(0, (i - 1) * T, FLIGHT, i * T, y - thick, y, conc));
    const y2 = f + H / 2 + i * rise;
    out.push(boxAB(FLIGHT + 0.2, run - i * T, CORE_W, run - (i - 1) * T, y2 - thick, y2, conc));
  }
  out.push(boxAB(0, run, CORE_W, depth, f + H / 2 - Math.max(0.2, h), f + H / 2, conc));
  return out;
}

/** The wall between the flights on a floor (and the rail round the well at the top). */
function corePrims(core, f, H, st, topFloor) {
  const { run } = core.stair;
  const { boxAB } = coreMap(core);
  const w = { material: 'concrete', color: [0.8, 0.79, 0.76], anchored: true };
  const out = [boxAB(FLIGHT, 0, FLIGHT + 0.2, run, f, f + H - st, w)];
  if (topFloor) out.push(boxAB(0, 0, FLIGHT, 0.1, f, f + 1.0, { material: 'steel', color: [0.3, 0.3, 0.32], density: 0.3, anchored: true }));
  return out;
}

/** A window in an outer wall: its opening, its pane, its frame (where the grid can show one). */
function windowIn(prims, { side, c, w, y0, y1, hx, hz, h, thin, frame }) {
  const n = side === 'x0' ? -hx : side === 'x1' ? hx : side === 'z0' ? -hz : hz;
  const s = side === 'x0' || side === 'z0' ? 1 : -1; // (into the building)
  const mid = n + (s * WT) / 2;
  const B = (u0, u1, v0, v1, a, b, o) =>
    prims.push(side === 'z0' || side === 'z1' ? { shape: 'box', min: [u0, v0, Math.min(a, b)], max: [u1, v1, Math.max(a, b)], ...o } : { shape: 'box', min: [Math.min(a, b), v0, u0], max: [Math.max(a, b), v1, u1], ...o });
  const u0 = c - w / 2, u1 = c + w / 2;
  B(u0, u1, y0, y1, n - s * 0.01, n + s * (WT + 0.01), { mode: 'carve' });
  B(u0, u1, y0, y1, mid - h / 2, mid + h / 2, { material: 'glass', color: [0.55, 0.65, 0.7], density: thin(0.006) });
  const fw = Math.max(0.06, h * 0.75);
  if (w - 2 * fw >= 2 * h) {
    const [m, col, th] = frame;
    const o = { material: m, color: col, density: thin(th) };
    B(u0, u0 + fw, y0, y1, mid - h / 2, mid + h / 2, o);
    B(u1 - fw, u1, y0, y1, mid - h / 2, mid + h / 2, o);
    B(u0, u1, y0, y0 + fw, mid - h / 2, mid + h / 2, o);
    B(u0, u1, y1 - fw, y1, mid - h / 2, mid + h / 2, o);
  }
}

/** A curtain inside a window, half drawn to one side. */
function curtainAt(side, c, w, y0, y1, hx, hz, h, R) {
  const n = side === 'x0' ? -hx : side === 'x1' ? hx : side === 'z0' ? -hz : hz;
  const s = side === 'x0' || side === 'z0' ? 1 : -1;
  const a = n + s * (WT + h * 0.6), b = n + s * (WT + h * 1.4);
  const u0 = c - w / 2 - 0.15, u1 = c - w / 2 + Math.max(0.3, w * 0.35);
  const col = [[0.8, 0.75, 0.55], [0.6, 0.2, 0.2], [0.3, 0.4, 0.6], [0.85, 0.85, 0.82]][Math.floor(R() * 4) % 4];
  const o = { material: 'fabric', color: col, density: Math.min(1, Math.max(0.004, 0.003 / h)) };
  return side === 'z0' || side === 'z1'
    ? { shape: 'box', min: [u0, y0 - 0.2, Math.min(a, b)], max: [u1, y1 + 0.2, Math.max(a, b)], ...o }
    : { shape: 'box', min: [Math.min(a, b), y0 - 0.2, u0], max: [Math.max(a, b), y1 + 0.2, u1], ...o };
}
