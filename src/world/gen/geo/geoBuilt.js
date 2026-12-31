/**
 * What people built on an island group (FEAT-474, WP-GEOISLANDS): the towns (houses from OSM's building footprints as
 * the library's house files, or filled by rules where a settled place has none), the streets and roads (the terrain's
 * routes: the Terrain mode's Route tool), the harbours (piers and quays as decks on the terrain's routes, breakwaters
 * as ridges of rock painted into its layer, boats moored), and the boat routes between the islands (the engine's sea
 * routes with a port stop at each end, run by ferry lines). Everything is ordinary scene data: objects and the terrain
 * layer's routes, edited in the editor like any other. The numbers: src/files/rules/geoIslands.json. Pure.
 *
 *   placeAt(places, x, z)              the place (a land of geoLand.makePlaceLand) a point is in, or null
 *   heightAt(places, x, z)             the ground there (m over the sea; NaN outside every place)
 *   houseOf(b, lib, R)                 a footprint → { type, params, rotation, cx, cz, fit } or null
 *   makeTowns(feat, places, lib, R)    → { objects: [{ place, o }], counts }
 *   makeStreets(feat, places, far, R)  → { routes: [{ place, r }], counts }
 *   makePorts(feat, places, R)         → { objects, routes, harbours, counts }
 *   makeSeaRoutes(feat, harbours, places, far, R)  → { routes: [{ place, r }], lines, counts }
 *   makeParks(feat, places)            → { objects: [{ place, o }], plans, counts }   OSM's parks laid out (FEAT-479)
 *   houseFileOf(b, R, biome)           a footprint → its own house file's parameters (levels, roof, walls) and id, or
 *                                      null (WP-ISLANDS3: the house generator's, world/gen/building/houseParams.js)
 *   houseFilePlan(feat, places, R)     the focus tiles' footprints' house files: the most used kept (houseFiles.max)
 *   farHouseBox(P, cx, cz, w, d, rotation, storeys, R, k)   a house as its far rung's walls and gabled roof (the
 *                                      place's frame: [x, z, w, d, yaw°, wallH, roofH, y, wall colour, roof colour])
 *   makeFarHouses(feat, places, R)     the houses of the settlements outside the focus areas, at the far LOD: from
 *                                      their footprints, else filled round a settled place's middle (WP-ISLANDS3)
 */
import { orientedBox, polygonArea, clipLine, simplify, lineLength, nearestOnLine, sampleGrid, rng, r2, r1 } from './geoFrame.js';
import { placeHeight, distanceField } from './geoLand.js';
import { houseParams, houseFileId } from '../building/houseParams.js';
import { parkPlan, parkInPolygon, parkObjects, parkGround, inArea, yawTo, PARK_RULES } from '../city/parks.js';

const slug = (s) => String(s ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 32) || 'x';

/** The place a point is in (the focus tiles first: they are the finer). */
export function placeAt(places, x, z) {
  for (const P of places) if (P.kind === 'focus' && x >= P.rect[0] && x < P.rect[2] && z >= P.rect[1] && z < P.rect[3]) return P;
  for (const P of places) if (P.kind !== 'focus' && x >= P.rect[0] && x < P.rect[2] && z >= P.rect[1] && z < P.rect[3]) return P;
  return null;
}
/** The ground at a point (NaN outside every place). */
export function heightAt(places, x, z) {
  const P = placeAt(places, x, z);
  return P ? placeHeight(P, x, z) : NaN;
}
/** A point in a place's terrain frame (from its middle). */
export const terrainXZ = (P, x, z) => [r2(x - (P.rect[0] + P.rect[2]) / 2), r2(z - (P.rect[1] + P.rect[3]) / 2)];
/** A point in a place's own frame (from its corner: where its objects stand). */
export const placeXZ = (P, x, z) => [r2(x - P.rect[0]), r2(z - P.rect[1])];
/** The sea's level in a place's frame (its origin is datum − base under the sea's 0). */
export const seaY = (P) => r2(P.base - P.datum);

/**
 * A footprint made a house: the library house nearest its size (lib: { house: [{ id, w, d }], villageHouse: […],
 * big: { id: { w, d } } }, w the long side) when it fits (its area over the footprint's within towns.fit), else the
 * library building of its kind scaled to it. b: { poly, kind } (or { cx, cz, width, depth, angle, kind } made).
 */
export function houseOf(b, lib, R, pick = 0) {
  const T = R.towns;
  const ob = b.poly ? orientedBox(b.poly) : b;
  const area = b.poly ? polygonArea(b.poly).area : ob.width * ob.depth;
  if (area < T.minArea) return null;
  let kind = T.kinds[b.kind] ?? T.kinds.yes;
  if (!kind.startsWith('big:') && area > T.bigArea) kind = T.bigDefault;
  const long = Math.max(ob.width, ob.depth), short = Math.min(ob.width, ob.depth);
  const turn = ob.width >= ob.depth ? 0 : 90;
  if (kind.startsWith('big:')) {
    const id = kind.slice(4);
    const S = lib.big?.[id];
    if (!S) return null;
    const scale = Math.max(0.25, Math.min(T.maxScale, Math.sqrt(area / (S.w * S.d))));
    return { type: 'imported', params: { id, scale: r2(scale) }, cx: ob.cx, cz: ob.cz, rotation: r1((ob.angle + turn + (S.w >= S.d ? 0 : 90)) % 360), fit: r2((S.w * S.d * scale * scale) / area) };
  }
  const list = kind === 'village' ? lib.villageHouse : lib.house;
  if (!list?.length) return null;
  const type = kind === 'village' ? 'villageHouse' : 'house';
  const scored = list.map((c) => ({ c, e: Math.abs(Math.log((c.w * c.d) / area)) + 0.5 * Math.abs(Math.log(c.w / Math.max(c.d, 0.1) / (long / Math.max(short, 0.1)))) })).sort((p, q) => p.e - q.e);
  // (among the near ones (within 0.25 of the best), one by pick: a street of the same size not all one house)
  const near = scored.filter((s) => s.e <= scored[0].e + 0.25);
  const c = near[pick % near.length].c;
  const fit = (c.w * c.d) / area;
  if (fit >= T.fit[0] && fit <= T.fit[1]) return { type, params: { file: c.id }, cx: ob.cx, cz: ob.cz, rotation: r1((ob.angle + turn) % 360), fit: r2(fit) };
  // (out of fit: the nearest house as a library object, scaled to the footprint)
  const scale = Math.max(1 / T.maxScale, Math.min(T.maxScale, Math.sqrt(area / (c.w * c.d))));
  return { type: 'imported', params: { id: c.id, scale: r2(scale) }, cx: ob.cx, cz: ob.cz, rotation: r1((ob.angle + turn) % 360), fit: r2((c.w * c.d * scale * scale) / area) };
}

/** A grid of points for spacing (a hash of cells s m). */
function spacer(s) {
  const m = new Map();
  const key = (x, z) => `${Math.floor(x / s)},${Math.floor(z / s)}`;
  return {
    near(x, z, d) {
      for (let a = -1; a <= 1; a++)
        for (let b = -1; b <= 1; b++) for (const p of m.get(`${Math.floor(x / s) + a},${Math.floor(z / s) + b}`) ?? []) if (Math.hypot(p[0] - x, p[1] - z) < d) return true;
      return false;
    },
    add(x, z) {
      const k = key(x, z);
      if (!m.has(k)) m.set(k, []);
      m.get(k).push([x, z]);
    },
  };
}

/**
 * The towns: every OSM building in a focus tile made a house (houseOf); every settled place with fewer than fillMin
 * buildings within its radius filled along its roads (both sides, every spacing m, setback m off), else round its
 * middle, on dry ground no steeper than maxSlope. lib: the library's houses with their footprints. → { objects: [{
 * place, o }], counts }.
 */
export function makeTowns(feat, places, lib, R) {
  const T = R.towns;
  const out = [];
  const counts = { fromOsm: 0, skipped: 0, filled: 0, filledPlaces: 0, imported: 0 };
  const sp = spacer(T.spacing);
  const put = (h, name) => {
    const P = placeAt(places, h.cx, h.cz);
    if (!P || P.kind !== 'focus') return false;
    if (!(heightAt(places, h.cx, h.cz) > 0)) return false;
    const [x, z] = placeXZ(P, h.cx, h.cz);
    out.push({ place: P, o: { type: h.type, params: h.params, x, z, rotation: h.rotation, ...(name ? { name } : {}) } });
    sp.add(h.cx, h.cz);
    if (h.type === 'imported') counts.imported++;
    return true;
  };
  let k = 0;
  counts.generated = 0;
  for (const b of feat.buildings) {
    if (out.length >= T.maxHouses) break;
    // (a footprint of the house generator's sizes: its own house file, its levels and roof, where the plan kept it,
    // WP-ISLANDS3; else the library house nearest its size)
    const P0 = lib.files?.size ? placeAt(places, ...polygonArea(b.poly).centroid) : null;
    const g = P0?.kind === 'focus' ? houseFileOf(b, R, P0.biome) : null;
    const own = g && lib.files.has(g.id) ? { type: 'house', params: { file: g.id }, cx: g.cx, cz: g.cz, rotation: g.rotation } : null;
    const h = own ?? houseOf(b, lib, R, k++);
    if (h && put(h, b.name)) (counts.fromOsm++, own && counts.generated++);
    else counts.skipped++;
  }
  // (settled places with (almost) no buildings: filled by the rules)
  const slopeAt = (x, z) => {
    const e = 3;
    const gx = (heightAt(places, x + e, z) - heightAt(places, x - e, z)) / (2 * e), gz = (heightAt(places, x, z + e) - heightAt(places, x, z - e)) / (2 * e);
    return (Math.atan(Math.hypot(gx, gz)) * 180) / Math.PI;
  };
  const onRoad = (x, z) => feat.roads.some((r) => nearestOnLine(r.line, x, z).d < T.setback - 2);
  for (const pl of feat.places) {
    const rad = T.radius[pl.kind] ?? 200;
    const have = feat.buildings.filter((b) => {
      const c = polygonArea(b.poly).centroid;
      return Math.hypot(c[0] - pl.at[0], c[1] - pl.at[1]) < rad;
    }).length;
    if (have >= T.fillMin) continue;
    const P = placeAt(places, pl.at[0], pl.at[1]);
    if (!P || P.kind !== 'focus') continue;
    const rand = rng(Number.parseInt(slug(pl.id).replace(/\D/g, '').slice(0, 9) || '7', 10) + 474);
    const spots = [];
    for (const r of feat.roads) {
      const L = r.line;
      if (!L.some((p) => Math.hypot(p[0] - pl.at[0], p[1] - pl.at[1]) < rad)) continue;
      let s0 = 0;
      for (let i = 1; i < L.length; i++) {
        const [ax, az] = L[i - 1], [bx, bz] = L[i];
        const len = Math.hypot(bx - ax, bz - az);
        if (len < 1e-6) continue;
        const ux = (bx - ax) / len, uz = (bz - az) / len;
        for (let s = (T.spacing - (s0 % T.spacing)) % T.spacing; s < len; s += T.spacing) {
          const x = ax + ux * s, z = az + uz * s;
          if (Math.hypot(x - pl.at[0], z - pl.at[1]) > rad) continue;
          for (const side of [1, -1]) spots.push({ x: x - uz * T.setback * side, z: z + ux * T.setback * side, angle: (-Math.atan2(uz, ux) * 180) / Math.PI });
        }
        s0 += len;
      }
    }
    if (!spots.length)
      // (no road: a loose cluster round its middle, on a spiral)
      for (let i = 0; i < (T.fill[pl.kind] ?? 20) * 4; i++) {
        const a = i * 2.39996, d = T.spacing * 0.9 * Math.sqrt(i + 1);
        if (d > rad) break;
        spots.push({ x: pl.at[0] + Math.cos(a) * d, z: pl.at[1] + Math.sin(a) * d, angle: rand() * 180 });
      }
    let n = 0;
    const most = T.fill[pl.kind] ?? 20;
    for (const q of spots) {
      if (n >= most) break;
      const g = heightAt(places, q.x, q.z);
      if (!(g > R.sea.minLand + 0.2) || slopeAt(q.x, q.z) > T.maxSlope || sp.near(q.x, q.z, T.spacing * 0.7) || onRoad(q.x, q.z)) continue;
      const c = lib.house[Math.floor(rand() * lib.house.length)];
      if (put({ type: 'house', params: { file: c.id }, cx: q.x, cz: q.z, rotation: r1(((q.angle % 360) + 360) % 360) }, null)) n++;
    }
    if (n) (counts.filled += n), counts.filledPlaces++;
  }
  return { objects: out, counts };
}

/**
 * A footprint's own house file (WP-ISLANDS3; geoIslands.json houseFiles): its oriented box (the long side the house's
 * width, rounded to step m) within the house generator's sizes, its storeys from OSM's building:levels (else its height
 * over storeyH, else the kind's), its roof's pitch from roof:angle (else roof:shape's, else the biome's), its roof's and
 * walls' materials from roof:material and building:material (else the biome's), windows by its width. Only the kinds
 * the rules name (a house, a cottage); a church or a shed stays the library's building. → { params, id, cx, cz,
 * rotation, storeys } or null.
 */
export function houseFileOf(b, R, biome) {
  const HF = R.houseFiles;
  if (!HF || !b?.poly) return null;
  const kind = R.towns.kinds[b.kind] ?? R.towns.kinds.yes;
  if (!HF.kinds.includes(kind)) return null;
  if (polygonArea(b.poly).area < R.towns.minArea) return null;
  const ob = orientedBox(b.poly);
  const q = (v, s) => Math.round(v / s) * s;
  const long = r2(q(Math.max(ob.width, ob.depth), HF.step)), short = r2(q(Math.min(ob.width, ob.depth), HF.step));
  if (long < HF.width[0] || long > HF.width[1] || short < HF.depth[0] || short > HF.depth[1]) return null;
  const turn = ob.width >= ob.depth ? 0 : 90;
  const roof = b.roof ?? {};
  const B = HF.biomes[biome] ?? HF.biomes.default;
  const flat = HF.flatRoofs.includes(roof.shape);
  const levels = b.levels ?? (b.height ? (b.height - (flat ? 0 : HF.roofRise)) / HF.storeyH : null) ?? HF.levels[b.kind] ?? HF.levels.default;
  const storeys = Math.max(1, Math.min(HF.maxStoreys, Math.round(levels)));
  const pitch = Math.max(HF.pitch[0], Math.min(HF.pitch[1], q(roof.angle ?? HF.roofShapes[roof.shape] ?? B.pitch, HF.pitchStep)));
  const params = houseParams({
    width: long,
    depth: short,
    storeys,
    roofPitch: pitch,
    roofMaterial: HF.roofMaterials[roof.material] ?? B.roof,
    wallMaterial: HF.wallMaterials[b.material] ?? B.wall,
    windowsPerSide: Math.max(1, Math.min(HF.windowsMax, Math.round(long / HF.windowEvery))),
  });
  return { params, id: houseFileId(params), cx: ob.cx, cz: ob.cz, rotation: r1((ob.angle + turn) % 360), storeys };
}

/**
 * The house files the focus tiles' footprints want (WP-ISLANDS3): each footprint in a focus tile its houseFileOf, the
 * same parameters one file; the most used kept, at most houseFiles.max (the rest the library's nearest house).
 * → { files: Map(id → { params, n }), keep: Set(id), wanted (footprints), dropped (files not kept) }.
 */
export function houseFilePlan(feat, places, R) {
  const files = new Map();
  let wanted = 0;
  if (!R.houseFiles?.enabled) return { files, keep: new Set(), wanted, dropped: 0 };
  for (const b of feat.buildings) {
    const P = placeAt(places, ...polygonArea(b.poly).centroid);
    if (P?.kind !== 'focus') continue;
    const g = houseFileOf(b, R, P.biome);
    if (!g) continue;
    wanted++;
    const f = files.get(g.id) ?? files.set(g.id, { params: g.params, n: 0 }).get(g.id);
    f.n++;
  }
  const order = [...files.entries()].sort((a, b) => b[1].n - a[1].n || a[0].localeCompare(b[0]));
  const keep = new Set(order.slice(0, R.houseFiles.max).map(([id]) => id));
  return { files, keep, wanted, dropped: files.size - keep.size };
}

/**
 * A house as its far rung's stand-in (WP-ISLANDS3; render/farView.js farRung reads the zone's proxy.houses): its walls a
 * box storeys × storeyH m high, its roof a gable over it (the ridge along its width, farHouses.pitch), in the place's
 * frame (x, z from its corner; y its ground's height there in the place's frame), its colours picked from the biome's
 * lists by k. → [x, z, w, d, yaw°, wallH, roofH, y, wall, roof] (numbers, r1) or null where there is no ground.
 */
export function farHouseBox(P, cx, cz, w, d, rotation, storeys, R, k = 0) {
  const FH = R.farHouses;
  const g = placeHeight(P, cx, cz);
  if (!(g > 0)) return null;
  const C = FH.colours[P.biome] ?? FH.colours.default;
  const wallH = Math.max(1, storeys) * FH.storeyH;
  const roofH = (Math.min(w, d) / 2) * Math.tan((FH.pitch * Math.PI) / 180);
  const [x, z] = placeXZ(P, cx, cz);
  const ki = Math.abs(Math.round(k));
  return [r1(x), r1(z), r1(w), r1(d), r1(((rotation % 360) + 360) % 360), r1(wallH), r1(roofH), r1(g - P.datum + P.base), ki % C.walls.length, (ki * 7 + 3) % C.roofs.length];
}

/**
 * The houses of the settlements outside the focus areas at the far LOD (WP-ISLANDS3; geoIslands.json farHouses): each
 * OSM footprint whose middle is in a far place (the region's light query has none: the script asks for the buildings
 * round each settlement outside the focus areas, farQuery) a box of its size and levels; each settled place in a far
 * place with fewer than towns.fillMin footprints round it filled (fill[its kind] houses of size, on a spiral round its
 * middle, on dry land); at most maxPerPlace a place (the footprints first). Cheap: they are drawn as the place's far
 * rung (one instanced mesh of walls, one of roofs), never as objects. → { byPlace: Map(key → boxes), counts }.
 */
export function makeFarHouses(feat, places, R) {
  const FH = R.farHouses;
  const byPlace = new Map();
  const counts = { fromOsm: 0, filled: 0, filledPlaces: 0, capped: 0 };
  if (!FH) return { byPlace, counts };
  let k = 0;
  const add = (P, box) => {
    if (!box) return false;
    const L = byPlace.get(P.key) ?? byPlace.set(P.key, []).get(P.key);
    if (L.length >= FH.maxPerPlace) return counts.capped++, false;
    L.push(box);
    return true;
  };
  const near = [];
  for (const b of feat.buildings) {
    const area = polygonArea(b.poly).area;
    if (area < R.towns.minArea) continue;
    const ob = orientedBox(b.poly);
    near.push([ob.cx, ob.cz]);
    const P = placeAt(places, ob.cx, ob.cz);
    if (!P || P.kind === 'focus') continue;
    const turn = ob.width >= ob.depth ? 0 : 90;
    const levels = b.levels ?? (b.height ? b.height / FH.storeyH : FH.levels);
    const storeys = Math.max(1, Math.min(FH.maxStoreys, Math.round(levels)));
    if (add(P, farHouseBox(P, ob.cx, ob.cz, Math.max(ob.width, ob.depth), Math.min(ob.width, ob.depth), ob.angle + turn, storeys, R, k++))) counts.fromOsm++;
  }
  for (const pl of feat.places) {
    const P = placeAt(places, pl.at[0], pl.at[1]);
    if (!P || P.kind === 'focus') continue;
    const rad = R.towns.radius[pl.kind] ?? 200;
    if (near.filter(([x, z]) => Math.hypot(x - pl.at[0], z - pl.at[1]) < rad).length >= R.towns.fillMin) continue;
    const rand = rng(Number.parseInt(slug(pl.id).replace(/D/g, '').slice(0, 9) || '7', 10) + 518);
    const most = FH.fill[pl.kind] ?? 0;
    let n = 0;
    for (let i = 0; n < most && i < most * 4; i++) {
      const a = i * 2.39996, dd = FH.spacing * Math.sqrt(i + 0.5);
      if (dd > rad) break;
      const x = pl.at[0] + Math.cos(a) * dd, z = pl.at[1] + Math.sin(a) * dd;
      const Q = placeAt(places, x, z);
      if (!Q || Q.kind === 'focus' || !(placeHeight(Q, x, z) > R.sea.minLand)) continue;
      const w = FH.size[0] * (1 - FH.jitter + rand() * 2 * FH.jitter), d = FH.size[1] * (1 - FH.jitter + rand() * 2 * FH.jitter);
      if (add(Q, farHouseBox(Q, x, z, w, d, rand() * 180, 1 + (rand() < FH.twoStoreys ? 1 : 0), R, k++))) n++;
    }
    if (n) (counts.filled += n), counts.filledPlaces++;
  }
  return { byPlace, counts };
}

/** A route of the terrain (normalizeRoute's fields) from a road class's rules. */
function routeOf(id, name, cls, points, extra = {}) {
  return { id, name, kind: cls.kind, points, width: cls.width, shoulder: cls.kind === 'path' ? 0.5 : 1, surface: cls.surface, depth: 0.8, lanes: cls.lanes, height: 0, station: 'none', mode: 'road', vehicles: cls.kind === 'road' ? ['car', 'bus'] : [], stops: [], loop: false, altitude: 0, ...extra };
}

/**
 * The streets and roads: each OSM road (in a focus tile any class the rules know, in a far place only farClasses)
 * cut into the places it crosses, each piece a route of that place's terrain (the network joins ends within 12 m);
 * where a settled place has no road near it, a road made to the nearest other one on the same land (straight, over
 * land only). far: the far grid. → { routes: [{ place, r }], fill: [lines], counts }.
 */
export function makeStreets(feat, places, far, R) {
  const S = R.streets;
  const out = [];
  const counts = { roads: 0, paths: 0, pieces: 0, made: 0 };
  const cut = (line, id, name, cls) => {
    for (const P of places) {
      if (P.kind !== 'focus' && !S.farClasses.includes(cls.key)) continue;
      for (const piece of clipLine(line, P.rect)) {
        const pts = simplify(piece, P.kind === 'focus' ? S.simplify : S.farSimplify);
        if (lineLength(pts) < S.minLength) continue;
        out.push({ place: P, r: routeOf(`${id}-${out.length}`, name, cls, pts.map(([x, z]) => terrainXZ(P, x, z))) });
        counts.pieces++;
      }
    }
  };
  for (const r of feat.roads) {
    const cls = { ...S.classes[r.cls], key: r.cls };
    if (r.width) cls.width = Math.max(1, Math.min(30, r.width));
    if (cls.kind === 'path') counts.paths++;
    else counts.roads++;
    cut(r.line, `road-${slug(r.id)}`, r.name ?? `${r.cls} road`, cls);
  }
  // (settled places with no road near: a road to the nearest other place on the same land)
  const fill = [];
  const near = (p) => feat.roads.some((r) => nearestOnLine(r.line, p[0], p[1]).d < S.roadNear);
  const overLand = (a, b) => {
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const n = Math.max(2, Math.ceil(L / S.fillStep));
    for (let i = 0; i <= n; i++) if (!(sampleGrid(far, a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n) > 0)) return false;
    return true;
  };
  for (const p of feat.places) {
    if (near(p.at)) continue;
    const other = feat.places.filter((q) => q !== p).map((q) => ({ q, d: Math.hypot(q.at[0] - p.at[0], q.at[1] - p.at[1]) })).filter((o) => o.d < S.fillMaxKm * 1000 && overLand(p.at, o.q.at)).sort((a, b) => a.d - b.d)[0];
    if (!other) continue;
    const line = [p.at, other.q.at];
    fill.push(line);
    counts.made++;
    cut(line, `road-made-${slug(p.name)}`, `${p.name} – ${other.q.name} road`, { ...S.fillRoad, key: 'unclassified' });
  }
  return { routes: out, fill, counts };
}

/** Each layer cell of a place within w/2 of a line (region frame) → cb(cell index, distance). */
function cellsAlong(P, line, w, cb) {
  const D = P.D;
  const hx = (P.rect[0] + P.rect[2]) / 2, hz = (P.rect[1] + P.rect[3]) / 2;
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  for (const [x, z] of line) (x0 = Math.min(x0, x)), (z0 = Math.min(z0, z)), (x1 = Math.max(x1, x)), (z1 = Math.max(z1, z));
  const i0 = Math.max(0, Math.floor((x0 - w - hx - D.x0) / D.cell)), i1 = Math.min(D.nx - 1, Math.ceil((x1 + w - hx - D.x0) / D.cell));
  const k0 = Math.max(0, Math.floor((z0 - w - hz - D.z0) / D.cell)), k1 = Math.min(D.nz - 1, Math.ceil((z1 + w - hz - D.z0) / D.cell));
  for (let k = k0; k <= k1; k++)
    for (let i = i0; i <= i1; i++) {
      const x = hx + D.x0 + (i + 0.5) * D.cell, z = hz + D.z0 + (k + 0.5) * D.cell;
      const d = nearestOnLine(line, x, z).d;
      if (d <= w / 2) cb(i + D.nx * k, d);
    }
}

/**
 * The harbours: piers and quays (OSM's lines, or a polygon's long middle line) as decks deck m over the sea on the
 * routes of the tiles they cross; breakwaters a ridge of rock painted into the layer; boats moored along each pier
 * over the water; a harbour with no pier within 150 m gets one pierLength m out to its deepest side. → { objects:
 * [{ place, o }], routes: [{ place, r }], harbours: [{ id, name, at, kind }], piers: [lines], counts }.
 */
export function makePorts(feat, places, R) {
  const PR = R.ports;
  const objects = [], routes = [], piers = [];
  const counts = { piers: 0, quays: 0, made: 0, breakwaters: 0, boats: 0, harbours: 0 };
  const deckOf = (p) => {
    if (p.area || !p.line) {
      const ob = orientedBox(p.line);
      const a = (-ob.angle * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
      return { line: [[ob.cx - (c * ob.width) / 2, ob.cz - (s * ob.width) / 2], [ob.cx + (c * ob.width) / 2, ob.cz + (s * ob.width) / 2]], width: Math.max(2, Math.min(40, ob.depth)) };
    }
    return { line: p.line, width: p.width ?? (p.kind === 'quay' ? PR.quayWidth : PR.pierWidth) };
  };
  const all = feat.piers.map((p) => ({ ...deckOf(p), kind: p.kind, id: p.id }));
  // (a harbour with no pier near: one made out to its deepest side)
  for (const hb of feat.harbours) {
    if (all.some((p) => nearestOnLine(p.line, hb.at[0], hb.at[1]).d < PR.pierNear)) continue;
    let best = null;
    for (let a = 0; a < 16; a++) {
      const ux = Math.cos((a * Math.PI) / 8), uz = Math.sin((a * Math.PI) / 8);
      const g = heightAt(places, hb.at[0] + ux * PR.pierLength, hb.at[1] + uz * PR.pierLength);
      if (Number.isFinite(g) && (!best || g < best.g)) best = { g, ux, uz };
    }
    if (!best || best.g >= 0) continue;
    // (from the shore: along the line from the harbour's point to where the ground meets the sea)
    let s = -PR.pierLength;
    while (s < PR.pierLength && heightAt(places, hb.at[0] + best.ux * s, hb.at[1] + best.uz * s) > 0.3) s += 2;
    const a0 = [hb.at[0] + best.ux * (s - 6), hb.at[1] + best.uz * (s - 6)];
    all.push({ line: [a0, [a0[0] + best.ux * PR.pierLength, a0[1] + best.uz * PR.pierLength]], width: PR.pierWidth, kind: 'pier', id: `made-${hb.id}` });
    counts.made++;
  }
  let boatK = 0;
  for (const p of all) {
    if (p.kind === 'quay') counts.quays++;
    else counts.piers++;
    piers.push(p.line);
    for (const P of places) {
      if (P.kind !== 'focus') continue;
      for (const piece of clipLine(p.line, P.rect)) {
        if (lineLength(piece) < 2) continue;
        routes.push({ place: P, r: routeOf(`pier-${slug(p.id)}-${routes.length}`, p.kind === 'quay' ? 'Quay' : 'Pier', { kind: 'road', width: r1(p.width), lanes: 1, surface: 'paving' }, piece.map(([x, z]) => terrainXZ(P, x, z)), { height: r2(PR.deck - P.datum), vehicles: [], shoulder: 0 }) });
      }
    }
    // (boats along it, over the water, either side)
    const L = p.line, len = lineLength(L);
    for (let s = PR.boatEvery / 2; s < len && counts.boats < PR.maxBoats; s += PR.boatEvery)
      for (const side of [1, -1]) {
        let acc = 0, at = null;
        for (let i = 1; i < L.length && !at; i++) {
          const l = Math.hypot(L[i][0] - L[i - 1][0], L[i][1] - L[i - 1][1]);
          if (acc + l >= s) {
            const t = (s - acc) / l, ux = (L[i][0] - L[i - 1][0]) / l, uz = (L[i][1] - L[i - 1][1]) / l;
            const off = p.width / 2 + PR.boatOffset;
            at = { x: L[i - 1][0] + ux * l * t - uz * off * side, z: L[i - 1][1] + uz * l * t + ux * off * side, angle: (-Math.atan2(uz, ux) * 180) / Math.PI };
          }
          acc += l;
        }
        if (!at || !(heightAt(places, at.x, at.z) < -0.8)) continue;
        const P = placeAt(places, at.x, at.z);
        if (!P || P.kind !== 'focus') continue;
        const [x, z] = placeXZ(P, at.x, at.z);
        objects.push({ place: P, o: { type: 'imported', params: { id: PR.boats[boatK++ % PR.boats.length], scale: 1 }, x, z, y: seaY(P), rotation: r1(((at.angle % 360) + 360) % 360), name: 'Moored boat' } });
        counts.boats++;
      }
  }
  // (breakwaters: a ridge of rock painted into the layer)
  for (const b of feat.breakwaters) {
    counts.breakwaters++;
    for (const P of places) {
      if (P.kind !== 'focus') continue;
      const rk = P.D.surfaces.indexOf('rock') + 1 || (P.D.surfaces.push('rock'), P.D.surfaces.length);
      cellsAlong(P, b.line, PR.breakwater.width, (c, d) => {
        const top = PR.breakwater.top - P.datum - (d / (PR.breakwater.width / 2)) * 1.5;
        if (top > P.D.dh[c]) P.D.dh[c] = top;
        P.D.surf[c] = rk;
        P.D.veg[c] = 0;
      });
    }
  }
  const harbours = feat.harbours.map((h) => ({ id: h.id, name: h.name, at: h.at, kind: h.kind }));
  counts.harbours = harbours.length;
  return { objects, routes, harbours, piers, counts };
}

/** The islands of the far grid: a label for each land node (4-connected), → { label: Int32Array, count }. */
export function islandsOf(far) {
  const N = far.nx * far.nz;
  const label = new Int32Array(N).fill(-1);
  let count = 0;
  const st = [];
  for (let c0 = 0; c0 < N; c0++) {
    if (label[c0] >= 0 || !(far.h[c0] > 0)) continue;
    label[c0] = count;
    st.push(c0);
    while (st.length) {
      const c = st.pop();
      const i = c % far.nx, k = Math.floor(c / far.nx);
      for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const ii = i + a, kk = k + b;
        if (ii < 0 || kk < 0 || ii >= far.nx || kk >= far.nz) continue;
        const q = ii + far.nx * kk;
        if (label[q] < 0 && far.h[q] > 0) (label[q] = count), st.push(q);
      }
    }
    count++;
  }
  return { label, count };
}

/**
 * The boat routes: OSM's ferry routes (else routes made between harbours on different islands: a tree of the nearest
 * legs, straight, over the sea), each a sea route of the place its first point is in (its points may run beyond it:
 * every place's service gets the routes of all its places), a port stop at each end (the nearest harbour, else place,
 * within stopNear m), and a ferry line on it. → { routes: [{ place, r }], lines, legs: [{ line, name, made }], counts }.
 */
export function makeSeaRoutes(feat, harbours, places, far, R) {
  const RR = R.routes;
  const legs = [];
  for (const f of feat.ferries) legs.push({ line: simplify(f.line, RR.simplify), name: f.name, made: false, id: f.id });
  if (!legs.length) {
    // (none in OSM: between harbours (else places) on different islands, a tree of the nearest)
    const I = islandsOf(far);
    const ends = (harbours.length ? harbours : feat.places.map((p) => ({ id: p.id, name: p.name, at: p.at }))).map((h) => {
      // (its island: the label at it, or the nearest land within a few cells)
      let isl = -1;
      for (let r = 0; r <= 4 && isl < 0; r++)
        for (let a = -r; a <= r && isl < 0; a++)
          for (let b = -r; b <= r && isl < 0; b++) {
            const i = Math.round((h.at[0] - far.x0) / far.cell) + a, k = Math.round((h.at[1] - far.z0) / far.cell) + b;
            if (i >= 0 && k >= 0 && i < far.nx && k < far.nz) isl = I.label[i + far.nx * k];
          }
      return { ...h, isl };
    }).filter((h) => h.isl >= 0);
    const pairs = [];
    for (let a = 0; a < ends.length; a++)
      for (let b = a + 1; b < ends.length; b++) {
        if (ends[a].isl === ends[b].isl) continue;
        const d = Math.hypot(ends[a].at[0] - ends[b].at[0], ends[a].at[1] - ends[b].at[1]);
        if (d > RR.maxLegKm * 1000) continue;
        const n = Math.max(4, Math.ceil(d / far.cell));
        let land = 0;
        for (let i = 1; i < n; i++) if (sampleGrid(far, ends[a].at[0] + ((ends[b].at[0] - ends[a].at[0]) * i) / n, ends[a].at[1] + ((ends[b].at[1] - ends[a].at[1]) * i) / n) > 0) land++;
        if (land / n <= RR.maxLandShare) pairs.push({ a, b, d });
      }
    pairs.sort((p, q) => p.d - q.d);
    const set = new Map();
    const root = (i) => (set.get(i) === undefined || set.get(i) === i ? i : root(set.get(i)));
    for (const p of pairs) {
      const ia = root(ends[p.a].isl), ib = root(ends[p.b].isl);
      if (ia === ib) continue;
      set.set(ia, ib);
      legs.push({ line: [ends[p.a].at, ends[p.b].at], name: `${ends[p.a].name} – ${ends[p.b].name}`, made: true, id: `made-${legs.length}` });
    }
  }
  const stopOf = (pt) => {
    const cands = [...harbours.map((h) => ({ ...h, w: 0 })), ...feat.places.map((p) => ({ id: p.id, name: p.name, at: p.at, w: 200 }))];
    const best = cands.map((c) => ({ c, d: Math.hypot(c.at[0] - pt[0], c.at[1] - pt[1]) + c.w })).sort((a, b) => a.d - b.d)[0];
    return best && best.d < RR.stopNear + best.c.w ? best.c : null;
  };
  const routes = [], lines = [];
  const counts = { osm: 0, made: 0, stops: 0, lines: 0 };
  for (const [n, leg] of legs.entries()) {
    const L = leg.line;
    const P = placeAt(places, L[0][0], L[0][1]) ?? places.slice().sort((p, q) => Math.hypot((p.rect[0] + p.rect[2]) / 2 - L[0][0], (p.rect[1] + p.rect[3]) / 2 - L[0][1]) - Math.hypot((q.rect[0] + q.rect[2]) / 2 - L[0][0], (q.rect[1] + q.rect[3]) / 2 - L[0][1]))[0];
    if (!P) continue;
    const len = lineLength(L);
    const stops = [];
    for (const [end, s] of [[L[0], 0], [L.at(-1), len]]) {
      const st = stopOf(end);
      const name = st ? st.name : `${leg.name} ${s ? 'end' : 'start'}`;
      const id = `stop-${slug(st ? `${st.name}-${st.id}` : `${leg.id}-${s}`)}-port`;
      if (!stops.some((q) => q.id === id)) stops.push({ id, name, kind: 'port', s: r1(s), lat: 0, platforms: R.ports.stop.platforms, dwell: R.ports.stop.dwell });
    }
    counts.stops += stops.length;
    if (leg.made) counts.made++;
    else counts.osm++;
    const id = `sea-${slug(leg.name)}-${n}`;
    routes.push({ place: P, r: { id, name: leg.name, kind: 'sea', points: L.map(([x, z]) => terrainXZ(P, x, z)), loop: false, vessel: RR.vessel, draught: RR.draught, width: RR.width, surface: 'water', mode: 'sea', vehicles: ['ferry'], stops, altitude: 0 } });
    if (stops.length >= 2) {
      lines.push({ id: `line-${slug(leg.name)}-${n}`, name: leg.name, mode: 'sea', vehicle: { kind: 'ferry' }, stops: stops.map((s) => ({ station: s.id })), pattern: 'there-and-back', schedules: [{ days: 'daily', every: RR.every, first: RR.first, last: RR.last }], demand: 20 });
      counts.lines++;
    }
  }
  return { routes, lines, legs, counts };
}

/** The far grid's distance fields to the sea and to land (m). */
export function farDistances(far) {
  return { sea: distanceField(far, (c) => !(far.h[c] > 0)).d, land: distanceField(far, (c) => far.h[c] > 0).d };
}

/**
 * The parks (FEAT-479): OpenStreetMap's (leisure=park, feat.parks) whose middle is in a focus tile, of at least the
 * rules' least area, the largest first (at most `most`): each laid out by the made city's park layouts
 * (src/world/gen/city/parks.js parkPlan on the largest rectangle about its middle inside its outline, parkInPolygon; its
 * planting over the whole outline; its water left to the map's own lakes): its walks, squares, pitches and playground
 * painted into the place's layer, its benches, lamps, bins, kit and trees placed as objects on the ground. The numbers:
 * src/files/rules/cityParks.json (osm, surfaces). → { objects: [{ place, o }], plans: [{ place, plan }], counts }.
 */
export function makeParks(feat, places, PR = PARK_RULES) {
  const objects = [], plans = [];
  const counts = { parks: 0, skipped: 0, objects: 0 };
  const list = (feat.parks ?? []).map((p) => ({ p, a: polygonArea(p.poly).area })).filter((q) => q.a >= PR.osm.least).sort((a, b) => b.a - a.a).slice(0, PR.osm.most);
  for (const [k, { p }] of list.entries()) {
    const c = polygonArea(p.poly).centroid;
    const P = placeAt(places, c[0], c[1]);
    const fit = P?.kind === 'focus' ? parkInPolygon(p.poly, PR) : null;
    if (!fit) {
      counts.skipped++;
      continue;
    }
    const plan = parkPlan({ id: `osm-park-${k}`, rect: fit.rect, poly: p.poly, outer: fit.outer, seed: 479 + k * 31, skip: ['pond', 'lake'] }, PR);
    plan.name = p.name ?? null;
    plans.push({ place: P, plan });
    counts.parks++;
    // (its ground: the layer's cells, its surfaces added as the layer names them)
    const D = P.D;
    const sid = (name) => D.surfaces.indexOf(name) + 1 || (D.surfaces.push(name), D.surfaces.length);
    const hx = (P.rect[0] + P.rect[2]) / 2, hz = (P.rect[1] + P.rect[3]) / 2;
    const paint = (test, box, s) => {
      const i0 = Math.max(0, Math.floor((box[0] - hx - D.x0) / D.cell)), i1 = Math.min(D.nx - 1, Math.ceil((box[2] - hx - D.x0) / D.cell));
      const k0 = Math.max(0, Math.floor((box[1] - hz - D.z0) / D.cell)), k1 = Math.min(D.nz - 1, Math.ceil((box[3] - hz - D.z0) / D.cell));
      for (let kk = k0; kk <= k1; kk++)
        for (let i = i0; i <= i1; i++) {
          const x = hx + D.x0 + (i + 0.5) * D.cell, z = hz + D.z0 + (kk + 0.5) * D.cell;
          if (!test(x, z)) continue;
          D.surf[i + D.nx * kk] = s;
          D.veg[i + D.nx * kk] = 0;
        }
    };
    for (const g of parkGround(plan).slice(1)) {
      const s = sid(g.surface);
      if (g.shape === 'line') cellsAlong(P, g.closed ? [...g.points, g.points[0]] : g.points, g.width, (cell) => ((D.surf[cell] = s), (D.veg[cell] = 0)));
      else paint((x, z) => inArea(g, x, z), [g.c[0] - g.half[0], g.c[1] - g.half[1], g.c[0] + g.half[0], g.c[1] + g.half[1]], s);
    }
    // (its objects in the place's frame, on the ground: the benches (their seat faces their −x), lamps and bins the city's)
    const put = (o) => {
      if (!(heightAt(places, o.x, o.z) > 0)) return;
      const [x, z] = placeXZ(P, o.x, o.z);
      objects.push({ place: P, o: { ...o, x, z } });
      counts.objects++;
    };
    for (const b of plan.benches) put({ type: 'imported', params: { id: 'props/city/bench' }, x: b.x, z: b.z, rotation: yawTo(-b.facing[0], -b.facing[1]), park: plan.id });
    for (const l of plan.lamps) put({ type: 'imported', params: { id: 'props/city/lamp-post' }, x: l.x, z: l.z, rotation: yawTo(-l.side[0], -l.side[1]), park: plan.id });
    for (const l of plan.bins) put({ type: 'imported', params: { id: 'props/city/litter-bin' }, x: l.x, z: l.z, rotation: yawTo(-l.side[0], -l.side[1]), park: plan.id });
    for (const o of parkObjects(plan)) {
      const { y: _y, ...rest } = o;
      put(rest);
    }
  }
  return { objects, plans, counts };
}
