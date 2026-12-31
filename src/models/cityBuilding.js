import { WT, CORE_W } from '../world/gen/city/plan.js';
import { furnishRoom, furnishFrom, roomRng } from '../world/gen/city/furnish.js';
import { rng as seeded } from '../world/gen/city/layout.js';
import { hexToRgb } from './util.js';
import { buildingPrims, buildingRig, loadBuildingFiles } from './buildingFile.js';
import { layoutPoints } from '../rig/rigLayout.js';
import CB from '../files/rules/cityBuilding.json' with { type: 'json' };
import { CITY_WALLS, cityBuildingFileId } from '../world/gen/city/cityBuildingIds.js';
// (the generator, cityBuildingDesign.js, imports three: loaded only when a file is to be made, so the prebuild worker's graph
// stays three-free, sim/prebuild.worker.js)
const cityBuildingFileFor = async (p) => (await import('../world/gen/city/cityBuildingDesign.js')).cityBuildingFileFor(p);

/**
 * A building of the city (src/world/gen/city/layout.js puts them on its blocks; src/world/gen/city/cityPlace.js
 * builds the city of them): apartments, offices, a shop, a terraced house, a school, a hospital,
 * a police or a fire station, of so many floors, built from its floor plan (src/world/gen/city/plan.js),
 * in one of three details:
 *
 *  - 'full': every floor as it is: the floor slabs, the stair core (a dog-leg stair a storey,
 *    its half landings, a wall between the flights, a rail round the well at the top), the
 *    corridor, the units' walls (masonry between units and onto the corridor, plasterboard inside
 *    a flat), the doors (sim/doors.js: a flat's front door shut, the doors inside it open), the
 *    windows in the outer walls with their panes and frames and curtains, and the rooms furnished
 *    by their kind (src/world/gen/city/furnish.js: beds, sofas, bookshelves of books, kitchens, bathrooms,
 *    desks, shelves of goods), their chairs and sofas seats (world.seats); what can be moved
 *    rigid bodies (bodies: sim/furniture.js, asleep until touched). Its interior is meant
 *    for a place of its own on a fine grid (0.2 m: the stairs' steps; cityPlace makes one a
 *    building, entered by its door).
 *  - 'shell': the outside as it is (walls, the windows where the rooms have them, the roof, the
 *    entrance doors) and its floors' slabs, hollow inside: the city's own coarse grid. Its main
 *    entrance is a portal into its full interior (`doorTo`).
 *
 * Its fabric and its plan are its file's (FEAT-200, FEAT-205, PLAN3 HI: world/gen/city/cityBuildingDesign.js writes one a
 * parameter set, its storeys' facades, slabs, insides, stairs and windows pieces shared in buildings/city/parts/;
 * tools/authoring/makeCity.mjs writes the scenes'): its band of floors, its detail and its colour the file's ctx (fileCtx), its
 * rooms, doors, stair core and entrances its entry's `plan`. Its furniture, its portals and what is in it are this
 * code's, from that plan. A set with no file is not built (node: an error; the page: made in memory first,
 * loadCityFiles, as the scene opens; one asked for later is made and the scene rebuilt: onCityFile).
 *
 * Its frame: x along its front (width), z across (depth), the front with the entrance at +z, y
 * up from the ground (the house model's). The build returns, besides its prims, `city`: what is
 * in it (items: every bed, desk, bookshelf… with its room and floor; the plan's units and doors).
 *
 * Kept in code (FEAT-200 WP-MODELFILES3, docs/plans/history/code-to-files.md): its fabric is its file already; what
 * stays is a generator of what is in it: each room furnished by its kind and the placement's seed (world/gen/city/
 * furnish.js: hundreds of pieces a building, a different set a seed), its portals and stairs between bands of floors,
 * and a file made in memory for a parameter set the library has not got (the editor's buildings, the city's 583
 * placements share a few dozen files). It is also the city's API (cityPlanOf, floorBand, loadCityFiles, cityBuildingsOf:
 * main.js, sim/createSimulation.js, the prebuild worker, tools/authoring/makeCity.mjs). Its numbers (labels, curtain
 * colours, portal offsets) go to a rules file in stage 8.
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
 * The file, seed and band of floors a building's stored `furniture` is of (world/gen/city/citySaved.js writes it as the editor
 * saves the scene, FEAT-220): furniture of others (its seed or floors changed since) is not read. Furniture without one
 * is read (tools/authoring/makeCity.mjs).
 */
export const furnitureOf = (p, file, [lo, hi]) => `${file}:${p.seed ?? 1}:${lo}-${hi}`;

/** Does a file's set (its generator's params) make the fabric of these parameters? */
const madeOf = (E, p) => {
  const g = E?.generator?.params;
  return !!g && g.kind === p.kind && g.width === +p.width && g.depth === +p.depth && g.floors === Math.max(1, Math.round(p.floors)) && g.floorH === +p.floorH && g.mixed === !!p.mixed;
};

/** Its file's id: the one its scene names (`file`, tools/authoring/makeCity.mjs) while it is still of its set, else its parameters'. */
export const cityFileIdOf = (p) => (p.file && madeOf(buildingRig(p.file), p) ? p.file : cityBuildingFileId(p));

/**
 * Its file's id when one is read (node: on the disk; the page: read or made in memory, cityBuildingFileFor) for its
 * parameters, else null.
 */
export function cityFileOf(p) {
  const id = cityFileIdOf(p);
  return buildingRig(id) ? id : null;
}

/**
 * A layout's building's plan from its file (its `file`: tools/authoring/makeCity.mjs), its units named as the layout names them
 * (`<id>-f<k>-u<n>`): what its people walk (src/world/gen/city/indoor.js). null: no file.
 */
const plans = new Map();
export function cityPlanOf(b) {
  const P = b?.file ? buildingRig(b.file)?.plan : null;
  if (!P) return null;
  const k = `${b.id}|${b.file}`;
  if (!plans.has(k)) plans.set(k, JSON.parse(JSON.stringify(P).replaceAll('"b-f', `"${b.id}-f`)));
  return plans.get(k);
}

/** Every city building's params in a scene (its places', its buildings' insides', at any depth). */
export function cityBuildingsOf(scene) {
  const out = [];
  const seen = new Set();
  const walk = (o) => {
    if (!o || typeof o !== 'object' || seen.has(o) || ArrayBuffer.isView(o)) return;
    seen.add(o);
    if (Array.isArray(o)) return o.forEach(walk);
    if (o.type === 'cityBuilding' && o.params) out.push(o.params);
    for (const v of Object.values(o)) walk(v);
  };
  walk(scene);
  return out;
}

/** The files a scene's city buildings are built from (their ids). */
export const cityFilesOf = (scene) => [...new Set(cityBuildingsOf(scene).map((p) => (p.file ? p.file : cityBuildingFileId({ ...MODEL_DEFAULTS(), ...p }))))];

/** Are a scene's city buildings' files all read? (asked often by the page: its answer kept once it is yes) */
const readyOf = new WeakMap();
export function cityFilesReady(scene) {
  if (!scene || typeof scene !== 'object') return true;
  if (readyOf.get(scene)) return true;
  const ok = cityFilesOf(scene).every((id) => !!buildingRig(id));
  if (ok) readyOf.set(scene, true);
  return ok;
}

/**
 * Read a scene's city buildings' files before it is built (the page: main.js, as it opens; prebuild's worker), their
 * pieces with them; a set the library does not have made in memory (the generator: cityBuildingFileFor).
 */
export async function loadCityFiles(scene) {
  const ids = cityFilesOf(scene).filter((id) => !buildingRig(id));
  if (!ids.length) return;
  await Promise.all(ids.map((id) => loadBuildingFiles([id]).catch(() => {})));
  for (const p of cityBuildingsOf(scene)) if (!cityFileOf({ ...MODEL_DEFAULTS(), ...p })) await cityBuildingFileFor({ ...MODEL_DEFAULTS(), ...p });
}

/** Called when a building's file is made after it was asked for (the page: main.js rebuilds the scene). */
export const cityFiles = { onMade: null };
const asked = new Set();
/** A building whose file is not read: node, an error; the page, its file made now and the scene told when it is. */
function missing(p) {
  const id = cityFileIdOf(p);
  if (typeof window === 'undefined') throw new Error(`cityBuilding: no file for ${id} (write it: node tools/authoring/makeCity.mjs buildings; or await cityBuildingFileFor(params))`);
  if (!asked.has(id)) {
    asked.add(id);
    console.warn(`cityBuilding: ${id} not read: made now`);
    cityBuildingFileFor(p).then(() => cityFiles.onMade?.(id), (e) => console.warn('cityBuilding', e));
  }
  return { prims: [], city: { plan: null, items: [] } };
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

const MODEL = {
  label: 'City building (flats, offices, shops; furnished floors)',
  params: {
    kind: { value: 'apartments', options: ['apartments', 'offices', 'shop', 'house', 'school', 'hospital', 'police', 'fire'], label: 'Kind' },
    width: { value: 20, min: 6, max: 44, step: 0.5, label: 'Width along its front (m)' },
    depth: { value: 14, min: 9, max: 22, step: 0.5, label: 'Depth (m)' },
    floors: { value: 3, min: 1, max: 14, step: 1, label: 'Floors' },
    floorH: { value: 2.8, min: 2.8, max: 4.4, step: 0.4, label: 'Floor height (m, slab to slab)' },
    mixed: { value: false, label: 'Shops on the ground floor' },
    detail: { value: 'full', options: ['full', 'shell'], label: 'Detail' },
    seed: { value: 1, min: 1, max: 999999, step: 1, label: 'Seed (its colours, its furniture)' },
    color: { value: '', color: true, label: 'Wall colour (empty: by its seed)' },
    doorTo: { value: '', label: 'Place its door leads into (its interior)' },
    exitTo: { value: '', label: 'Place its door leads out to (from its interior: ..)' },
    floorFrom: { value: 0, min: 0, max: 14, step: 1, label: 'Inside: from floor (a band of a tall one)' },
    floorTo: { value: 0, min: 0, max: 14, step: 1, label: 'Inside: up to floor (0: its top)' },
    upTo: { value: '', label: 'Place its stairs lead up to (the band above)' },
    downTo: { value: '', label: 'Place its stairs lead down to (the band below)' },
    bodies: { value: true, label: 'Inside: its furniture as bodies (they fall, tip, break, burn)' },
    file: { value: '', label: 'Its file (tools/authoring/makeCity.mjs; empty: its parameters’ set)' },
    furniture: { value: null, list: true, label: 'Inside: its furniture, where it stands room by room (tools/authoring/makeCity.mjs; none: furnished by its rooms’ kinds)' },
  },
  build(p, { h }) {
    // (an old scene's far 'box' is a shell: its fabric its file's)
    if (p.detail === 'box') p = { ...p, detail: 'shell' };
    const fileId = cityFileOf(p);
    if (!fileId) return missing(p);
    const P = buildingRig(fileId).plan;
    const { D, floorH: H, floors: F } = P;
    const R = seeded(p.seed * 31 + 5);
    const [, palette] = WALLS[p.kind] ?? WALLS.apartments;
    const wallCol = hexToRgb(p.color || palette[Math.floor(R() * palette.length) % palette.length]);
    const full = p.detail === 'full';
    // (in full detail a band of its floors, lo..hi-1, may be built alone, lo on the ground: a tall
    // building's inside in places of a few floors each, joined by their stairs)
    const [lo, hi] = full ? floorBand(p, F) : [0, F];
    const NF = hi - lo;
    const hz = D / 2;
    const curtainCol = CB.curtains[(p.seed ?? 1) % CB.curtains.length].slice();
    const fctx = fileCtx(fileId, { ...p, floors: F, floorH: H }, h, [lo, hi], wallCol, curtainCol);
    const prims = buildingPrims(fileId, h, fctx);
    // (its outside drawn as its file's mesh over the hidden voxels on the city's coarse grid: a metre's
    // voxels were a staircase of walls and windows, render/cityDrawing.js; its inside stays voxels)
    const props = !full && h >= 0.4 ? [{ type: 'cityDrawing', kind: 'cityBuilding', params: { file: fileId, ctx: fctx }, p: [0, 0, 0] }] : [];

    const main = P.entrances[0];
    const portals = [];
    let spawn;
    if (main && lo === 0) {
      const ex = main.p[0];
      if (!full && p.doorTo) portals.push({ p: [ex, 0, hz + CB.door.into.z], r: CB.door.into.r, to: p.doorTo, label: `Door: into the ${LABEL[p.kind]}`, arrive: { p: [ex, 0, hz + CB.door.into.arrive], yaw: Math.PI / 2 } });
      if (full) {
        spawn = { p: [ex, 0, hz - WT - CB.door.inside], yaw: -Math.PI / 2 };
        if (p.exitTo) portals.push({ p: [ex, 0, hz + CB.door.out.z], r: CB.door.out.r, to: p.exitTo, label: 'Door: out to the street', arrive: { p: [ex, 0, hz - WT - CB.door.inside], yaw: -Math.PI / 2 } });
      }
    }
    if (!full) return { prims, portals, props, city: { plan: summary(P), items: [] } };
    // a band's stairs on to the bands above and below (portals at the stair core)
    {
      const { at } = coreMap(P.core);
      const ST = CB.stairs, front = (y) => at(CORE_W / 2, ST.front, y);
      if (hi < F && p.upTo) portals.push({ p: at(FLIGHT / 2, ST.across, (NF - 1) * H), r: ST.r, to: p.upTo, label: `Stairs: up to floor ${hi}`, arrive: { p: front((NF - 1) * H), yaw: 0 } });
      if (lo > 0 && p.downTo) {
        const arrive = { p: front(0), yaw: 0 };
        portals.push({ p: at(FLIGHT + ST.gap + FLIGHT / 2, ST.across, 0), r: ST.r, to: p.downTo, label: `Stairs: down to floor ${lo - 1}`, arrive });
        spawn ??= arrive;
      }
    }

    // ---- inside: the walls, the doors, the stairs, the furniture, floor by floor
    const seats = [];
    const items = [];
    const furniture = [];
    let ignite = null;
    const band = P.levels.filter((L) => L.floor >= lo && L.floor < hi);
    const data = p.furniture && typeof p.furniture === 'object' && p.furniture.rooms && (!p.furniture.of || p.furniture.of === furnitureOf(p, fileId, [lo, hi])) ? p.furniture : null;
    for (const L of band) {
      const f = (L.floor - lo) * H;
      // the furniture, room by room: where its scene's file put it (`furniture`: tools/authoring/makeCity.mjs), else furnished
      // now by its rooms' kinds (one style a unit: a building placed in the editor)
      for (const r of L.rooms) {
        let fr;
        if (data) {
          fr = furnishFrom(data.rooms?.[r.id], { f, bodies: p.bodies !== false });
          const ig = data.ignite;
          if (ig?.[0] === r.id) fr.ignite = { p: [ig[1], ig[2] + f, ig[3]], radius: CB.ignite.radius, materials: CB.ignite.materials.slice(), power: CB.ignite.power };
        } else {
          const doors = L.doors.filter((d) => d.a === r.id || d.b === r.id);
          fr = furnishRoom(r, { f, doors, rng: roomRng(p.seed, r), bodies: p.bodies !== false });
        }
        prims.push(...fr.prims);
        seats.push(...fr.seats);
        furniture.push(...fr.furniture);
        for (const it of fr.items) items.push({ ...it, room: r.id, floor: L.floor, unit: r.unit, kindOfRoom: r.kind });
        ignite ??= fr.ignite;
      }
    }
    return { prims, seats, furniture, portals, spawn, ignite: ignite ?? undefined, city: { plan: summary(P), items } };
  },
};
export default MODEL;

const LABEL = CB.labels;

/** What a building's plan holds (its floors' rooms and doors, its units, its stair core). */
function summary(P) {
  return { W: P.W, D: P.D, floorH: P.floorH, floors: P.floors, plan: P.plan, core: P.core, levels: P.levels, units: P.units, entrances: P.entrances };
}

/** A point of the stair core: a along its entry side (0..CORE_W), b in from it. */
function coreMap(core) {
  const [x0, z0, , z1] = core.rect;
  const map = core.entry === 'u0' ? (a, b) => [x0 + b, z0 + a] : (a, b) => [x0 + a, z1 - b];
  const at = (a, b, y) => {
    const [x, z] = map(a, b);
    return [x, y, z];
  };
  return { at };
}

const FLIGHT = (CORE_W - 0.2) / 2; // a flight's width

/** Its parameters' defaults (a scene's object may leave some out). */
export const MODEL_DEFAULTS = () => Object.fromEntries(Object.entries(MODEL.params).map(([k, v]) => [k, v.value]));
