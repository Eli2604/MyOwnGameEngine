/**
 * OpenStreetMap's data for an island group (FEAT-474, WP-GEOISLANDS): the Overpass queries (the region's light one,
 * split into tiles; each focus area's detailed one) and their answers made features in the region's frame. OSM is ODbL:
 * whatever is made from it says "© OpenStreetMap contributors" (geoIslands.json sources.attribution). Pure: no DOM, no
 * node (the script asks and caches).
 *
 *   regionQuery(bbox, R)        the light query: places, ferry routes, harbours, main roads, coastline, land cover, water
 *   focusQuery(bbox, R)         the detailed one: buildings, every road and path, piers, quays, breakwaters, slipways,
 *                               harbours, parks (leisure=park, FEAT-479), land cover, water
 *   queryTiles(bbox, R)         the region's bounds cut into tiles no wider than the rules' maxTileKm
 *   farQuery(bbox, R)           a settlement's buildings outside the focus areas (its far houses' footprints; WP-ISLANDS3)
 *   osmFeatures(elements, F, R) Overpass JSON's elements (out geom) → { places, ferries, harbours, roads, coast, cover,
 *                               water, buildings, piers, breakwaters, slipways, parks } in metres (F: geoFrame makeFrame's);
 *                               a multipolygon's areas each its outer ring (poly) and the inner rings inside it (holes:
 *                               an island in a lake, a lake in a wood, a courtyard; WP-ISLANDS3)
 *   holeCount(feat)             how many holes the areas have
 *   mergeFeatures(a, b)         two sets joined (the same OSM element once)
 */
import { polygonArea, inPolygon } from './geoFrame.js';

const COVER_KEYS = ['natural', 'landuse', 'wetland'];
const bb = (b) => `(${b[0]},${b[1]},${b[2]},${b[3]})`;

/** The region's light query (a tile of it). */
export function regionQuery(bbox, R) {
  const B = bb(bbox);
  const far = R.streets.farClasses.join('|');
  return `[out:json][timeout:${R.sources.overpass.timeoutSec}];(
node["place"~"^(${R.focus.places.join('|')})$"]${B};
way["route"="ferry"]${B};
nwr["harbour"]${B};
nwr["leisure"="marina"]${B};
way["landuse"="harbour"]${B};
nwr["amenity"="ferry_terminal"]${B};
way["highway"~"^(${far})$"]${B};
way["natural"="coastline"]${B};
wr["natural"~"^(wood|scrub|heath|grassland|beach|sand|bare_rock|scree|stone|wetland|water|reef)$"]${B};
wr["landuse"~"^(forest|grass|meadow|farmland|farmyard|orchard|residential|commercial|industrial)$"]${B};
);out geom;`;
}

/** A focus area's detailed query. */
export function focusQuery(bbox, R) {
  const B = bb(bbox);
  return `[out:json][timeout:${R.sources.overpass.timeoutSec}];(
wr["building"]${B};
way["highway"]${B};
nwr["man_made"~"^(pier|quay|breakwater|groyne)$"]${B};
nwr["leisure"="slipway"]${B};
wr["leisure"="park"]${B};
nwr["harbour"]${B};
nwr["leisure"="marina"]${B};
way["landuse"="harbour"]${B};
nwr["amenity"="ferry_terminal"]${B};
node["place"]${B};
way["route"="ferry"]${B};
wr["natural"~"^(wood|scrub|heath|grassland|beach|sand|bare_rock|scree|stone|wetland|water|reef)$"]${B};
wr["landuse"~"^(forest|grass|meadow|farmland|farmyard|orchard|residential|commercial|industrial)$"]${B};
);out geom;`;
}

/** A settlement's buildings outside the focus areas (WP-ISLANDS3: its far houses from their footprints). */
export function farQuery(bbox, R) {
  return `[out:json][timeout:${R.sources.overpass.timeoutSec}];(
wr["building"]${bb(bbox)};
);out geom;`;
}

/** The region's bounds cut into tiles no wider than maxTileKm (km) → [bbox, …]. */
export function queryTiles(bbox, R) {
  const [s, w, n, e] = bbox;
  const kmLat = 111.2, kmLon = 111.2 * Math.cos((((s + n) / 2) * Math.PI) / 180);
  const T = R.sources.overpass.maxTileKm;
  const ny = Math.max(1, Math.ceil(((n - s) * kmLat) / T)), nx = Math.max(1, Math.ceil(((e - w) * kmLon) / T));
  const out = [];
  for (let j = 0; j < ny; j++)
    for (let i = 0; i < nx; i++) out.push([s + ((n - s) * j) / ny, w + ((e - w) * i) / nx, s + ((n - s) * (j + 1)) / ny, w + ((e - w) * (i + 1)) / nx].map((v) => Math.round(v * 1e6) / 1e6));
  return out;
}

/** Does a tag set hold every key = value of want? */
const has = (tags, want) => Object.entries(want).every(([k, v]) => tags?.[k] === v);
/** The cover class OSM's tags say (the rules' cover.osm, the first that holds), or null. */
export function coverClass(tags, R) {
  if (!tags || !COVER_KEYS.some((k) => tags[k])) return null;
  return R.cover.osm.find((m) => has(tags, m.tags))?.class ?? null;
}

/** A relation's ways of a role (outer, inner) joined into rings ([[lat, lon], …] each). */
function rings(members, role = 'outer') {
  const parts = members.filter((m) => m.type === 'way' && (m.role || 'outer') === role && m.geometry?.length >= 2).map((m) => m.geometry.map((g) => [g.lat, g.lon]));
  const out = [];
  const same = (a, b) => Math.abs(a[0] - b[0]) < 1e-9 && Math.abs(a[1] - b[1]) < 1e-9;
  while (parts.length) {
    let ring = parts.shift();
    for (let grew = true; grew && !same(ring[0], ring.at(-1)); ) {
      grew = false;
      for (let i = 0; i < parts.length; i++) {
        const p = parts[i];
        if (same(ring.at(-1), p[0])) ring = ring.concat(p.slice(1));
        else if (same(ring.at(-1), p.at(-1))) ring = ring.concat(p.slice(0, -1).reverse());
        else if (same(ring[0], p.at(-1))) ring = p.concat(ring.slice(1));
        else if (same(ring[0], p[0])) ring = p.slice().reverse().concat(ring.slice(1));
        else continue;
        parts.splice(i, 1);
        grew = true;
        break;
      }
    }
    if (ring.length >= 4) out.push(ring);
  }
  return out;
}

/** An empty set of features. */
export const noFeatures = () => ({ places: [], ferries: [], harbours: [], roads: [], coast: [], cover: [], water: [], buildings: [], piers: [], breakwaters: [], slipways: [], parks: [], ids: new Set() });

/** Overpass's elements (out geom) → features in the frame F (metres). */
export function osmFeatures(elements, F, R, into = noFeatures()) {
  const xy = (lat, lon) => F.toXZ(lat, lon).map((v) => Math.round(v * 100) / 100);
  const line = (g) => g.map((p) => xy(p.lat, p.lon));
  const closed = (L) => L.length >= 4 && Math.hypot(L[0][0] - L.at(-1)[0], L[0][1] - L.at(-1)[1]) < 0.05;
  for (const el of elements ?? []) {
    const key = `${el.type}/${el.id}`;
    if (into.ids.has(key)) continue;
    into.ids.add(key);
    const t = el.tags ?? {};
    // (its shape: a point, a line, or polygons)
    let point = null, L = null, polys = [], holes = [];
    if (el.type === 'node') point = xy(el.lat, el.lon);
    else if (el.type === 'way' && el.geometry?.length) {
      L = line(el.geometry);
      if (closed(L)) polys = [L];
    } else if (el.type === 'relation' && el.members) {
      // (a multipolygon: each outer ring with the inner rings inside it, WP-ISLANDS3)
      polys = rings(el.members).map((r) => r.map(([la, lo]) => xy(la, lo)));
      holes = polys.map(() => []);
      for (const r of rings(el.members, 'inner').map((q) => q.map(([la, lo]) => xy(la, lo)))) {
        const k = polys.findIndex((o) => inPolygon(o, r[0][0], r[0][1]));
        if (k >= 0) holes[k].push(r);
      }
    }
    const withHoles = (i) => (holes[i]?.length ? { holes: holes[i] } : {});
    const at = point ?? (polys[0] ? polygonArea(polys[0]).centroid : L ? L[Math.floor(L.length / 2)] : null);
    if (!at) continue;
    const name = t.name ?? t['name:en'] ?? null;
    const id = key;
    if (t.place && R.focus.places.includes(t.place) && point) into.places.push({ id, name: name ?? t.place, kind: t.place, at: point });
    if (t.route === 'ferry' && L) into.ferries.push({ id, name: name ?? 'Ferry', line: L });
    if (t.harbour || t.leisure === 'marina' || t.landuse === 'harbour' || t.amenity === 'ferry_terminal') into.harbours.push({ id, name: name ?? (t.leisure === 'marina' ? 'Marina' : 'Harbour'), at, kind: t.leisure === 'marina' ? 'marina' : t.amenity === 'ferry_terminal' ? 'terminal' : 'harbour', poly: polys[0] ?? null });
    if (t.highway && L && R.streets.classes[t.highway]) into.roads.push({ id, name, cls: t.highway, line: L, bridge: t.bridge === 'yes', width: Number.parseFloat(t.width) || null });
    if (t.natural === 'coastline' && L) into.coast.push({ id, line: L });
    if (t.building && polys.length)
      for (const [i, p] of polys.entries())
        into.buildings.push({ id, kind: t.building, poly: p, ...withHoles(i), levels: Number.parseFloat(t['building:levels']) || null, name, ...buildingTags(t) });
    if ((t.man_made === 'pier' || t.man_made === 'quay') && (L || polys.length)) into.piers.push({ id, kind: t.man_made, line: L ?? polys[0], width: Number.parseFloat(t.width) || null, area: !!polys.length && t.area !== 'no' });
    if ((t.man_made === 'breakwater' || t.man_made === 'groyne') && L) into.breakwaters.push({ id, line: L });
    if (t.leisure === 'slipway') into.slipways.push({ id, at });
    // (the parks: laid out by the city's park layouts, src/world/gen/geo/geoBuilt.js makeParks; FEAT-479)
    if (t.leisure === 'park' && polys.length) for (const [i, p] of polys.entries()) into.parks.push({ id, name, poly: p, ...withHoles(i) });
    if (t.natural === 'water' && polys.length) for (const [i, p] of polys.entries()) into.water.push({ id, kind: t.water ?? 'lake', poly: p, ...withHoles(i), name });
    const cls = t.natural === 'water' ? null : coverClass(t, R);
    if (cls && polys.length) for (const [i, p] of polys.entries()) into.cover.push({ id, cls, poly: p, ...withHoles(i) });
    if (cls === 'reef' && L && !polys.length) into.cover.push({ id, cls, line: L });
  }
  return into;
}

/**
 * A building's own tags for its house file (WP-ISLANDS3): height (m), roof (its shape, material, angle and levels),
 * material (its walls'); only those it has.
 */
function buildingTags(t) {
  const out = {};
  const num = (k) => Number.parseFloat(String(t[k] ?? '').replace(',', '.'));
  if (num('height') > 0) out.height = num('height');
  const roof = {};
  if (t['roof:shape']) roof.shape = t['roof:shape'];
  if (t['roof:material']) roof.material = t['roof:material'];
  if (num('roof:angle') > 0) roof.angle = num('roof:angle');
  if (num('roof:levels') >= 0) roof.levels = num('roof:levels');
  if (Object.keys(roof).length) out.roof = roof;
  if (t['building:material']) out.material = t['building:material'];
  return out;
}

/** How many holes (inner rings) the features' areas have (WP-ISLANDS3). */
export const holeCount = (f) => ['water', 'cover', 'buildings', 'parks'].reduce((s, k) => s + (f[k] ?? []).reduce((q, a) => q + (a.holes?.length ?? 0), 0), 0);

/** Two sets of features joined (an element in both once). */
export function mergeFeatures(a, b) {
  const out = noFeatures();
  for (const S of [a, b])
    for (const k of Object.keys(out)) {
      if (k === 'ids') continue;
      for (const f of S[k] ?? []) {
        const tag = `${k}:${f.id}:${f.poly ? f.poly.length : ''}`;
        if (out.ids.has(tag)) continue;
        out.ids.add(tag);
        out[k].push(f);
      }
    }
  return out;
}

/** How many of each (the step's numbers). */
export const featureCounts = (f) => Object.fromEntries(Object.entries(f).filter(([k]) => k !== 'ids').map(([k, v]) => [k, v.length]));
