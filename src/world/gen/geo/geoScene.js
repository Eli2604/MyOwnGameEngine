/**
 * An island group written as a region scene (FEAT-474, WP-GEOISLANDS; docs/engine/world/islands-from-place.md): a world
 * of places side by side (group `geoIslands`, seen from afar as src/files/rules/farView.json says): the focus tiles at
 * full detail and the far places, each a terrain with its painted layer (heights, surfaces, vegetation, routes) and its
 * objects (houses, boats), the ferry lines in scene.transport, the data's attribution in scene.attribution and the
 * place's frame in scene.geo. Nothing is generated when it opens: it is an ordinary scene file the editor opens and
 * edits. Pure.
 *
 *   farField(P, R)                     its far rung's heightfield (the zone's proxy.field; WP-ISLANDS2)
 *   farHouses(P, R)                    its houses at the far LOD (the zone's proxy.houses; WP-ISLANDS3)
 *   zoneOf(P, key, name, R)            one place as a zone (origins from the region's corner, so none is negative)
 *   makeScene(run, R)                  → { scene (the .scene.json's), project (project.json's) }
 */
import { encodeLayer, encodeRle } from '../terrain/terrainLayer.js';
import { r2, sampleGrid } from './geoFrame.js';

export const GROUP = 'geoIslands';

/** The colour a place's far rung is drawn in: its most common class's (the sea's if mostly sea). */
function placeColour(P, B) {
  let best = null, n = -1;
  for (const [k, v] of Object.entries(P.stats.classes ?? {})) if (v > n && B.classes[k]) (best = k), (n = v);
  return P.stats.landShare < 0.3 ? '#3d6878' : B.classes[best]?.color ?? '#8a8a7a';
}

/**
 * A place's far rung as a heightfield (WP-ISLANDS2; render/farView.js farRung reads the zone's proxy.field): n vertices
 * along its longer side (geoIslands.json farField) over its whole box, each its ground's height in the place's own frame
 * (y: run-length text, dm) and its cover class's colour (c: an index into palette); sea: the sea's level in that frame
 * (null: none).
 */
export function farField(P, R) {
  const n = P.kind === 'focus' ? R.farField.focusN : R.farField.farN;
  const w = P.rect[2] - P.rect[0], d = P.rect[3] - P.rect[1];
  const nx = Math.max(2, Math.round(((n - 1) * w) / Math.max(w, d)) + 1), nz = Math.max(2, Math.round(((n - 1) * d) / Math.max(w, d)) + 1);
  const G = P.grid;
  const B = R.biomes[P.biome];
  const palette = P.classes.map((k) => B.classes[k]?.color ?? '#8a8a7a');
  const y = new Int32Array(nx * nz), c = new Int32Array(nx * nz);
  const gx1 = G.x0 + (G.nx - 1) * G.cell, gz1 = G.z0 + (G.nz - 1) * G.cell;
  for (let k = 0; k < nz; k++)
    for (let i = 0; i < nx; i++) {
      // (the box's edges are half a cell past a far place's outer nodes: held to its grid)
      const x = Math.max(G.x0, Math.min(gx1, P.rect[0] + (i / (nx - 1)) * w)), z = Math.max(G.z0, Math.min(gz1, P.rect[1] + (k / (nz - 1)) * d));
      const h = sampleGrid(G, x, z, P.h);
      y[i + nx * k] = Math.round((h - P.datum + P.base) * 10);
      const ni = Math.round((x - G.x0) / G.cell), nk = Math.round((z - G.z0) / G.cell);
      c[i + nx * k] = P.cls[Math.max(0, Math.min(G.nx - 1, ni)) + G.nx * Math.max(0, Math.min(G.nz - 1, nk))];
    }
  return { nx, nz, y: encodeRle(y), c: encodeRle(c), palette, sea: P.hasSea ? r2(P.base - P.datum) : null };
}

/**
 * A place's houses at the far LOD (WP-ISLANDS3; render/farView.js farRung reads the zone's proxy.houses): P.farHouses
 * (geoBuilt farHouseBox's boxes: a far place's settlements, a focus tile's placed houses) with the biome's colours they
 * index (geoIslands.json farHouses.colours). → { walls, roofs, b } or null.
 */
export function farHouses(P, R) {
  if (!P.farHouses?.length || !R.farHouses) return null;
  const C = R.farHouses.colours[P.biome] ?? R.farHouses.colours.default;
  return { walls: C.walls, roofs: C.roofs, b: P.farHouses };
}

/** One place as a zone. P: geoLand's land (with P.objects, P.D.routes filled); corner: the region's [x0, z0]. */
export function zoneOf(P, key, name, corner, R) {
  const B = R.biomes[P.biome];
  const w = r2(P.rect[2] - P.rect[0]), d = r2(P.rect[3] - P.rect[1]);
  const h = P.kind === 'focus' ? R.focus.h : R.far.h;
  const relief = Math.max(0, P.stats.maxH - P.datum);
  const houses = farHouses(P, R);
  const sizeY = Math.max(12, Math.ceil(P.base + relief + 12));
  const terrain = {
    type: 'terrain',
    x: w / 2,
    z: d / 2,
    params: {
      name,
      width: w,
      depth: d,
      base: P.base,
      surface: P.hasSea ? 'sand' : 'grass',
      moisture: 0.4,
      areas: P.areas,
      ...(P.hasSea ? { sea: true, level: 0, tideRange: R.sea.tideRange } : {}),
      layer: encodeLayer(P.D),
    },
  };
  return {
    name,
    label: name,
    group: GROUP,
    origin: [r2(P.rect[0] - corner[0]), r2(P.datum - P.base), r2(P.rect[1] - corner[1])],
    world: { size: [w, sizeY, d], h, ground: 'soil' },
    view: { camera: [r2(w / 2), r2(P.base + relief + Math.max(60, w * 0.25)), r2(d * 1.15)], walk: P.kind === 'focus' },
    proxy: { color: placeColour(P, B), height: P.base, ...(P.hasSea ? { sea: r2(P.base - P.datum) } : {}), ...(R.farField ? { field: farField(P, R) } : {}), ...(houses ? { houses } : {}) },
    geo: { kind: P.kind, rect: P.rect, datum: P.datum, cell: P.cell, landShare: P.stats.landShare, ...(P.focusName ? { focus: P.focusName } : {}) },
    objects: [terrain, ...(P.objects ?? [])],
  };
}

/**
 * The scene's archipelago (world/gen/terrain/archipelago.js; WP-ISLANDS2): the region's sea bed (geoLand seaBedField) drawn
 * round the place you are in out to seaBed.extent m, its depth the sea's colour; each focus tile with sea a shelf from its
 * voxel floor (its origin under the sea) at its edge.
 */
function archipelagoOf(run, corner, R) {
  const { x0, z0, cell, nx, nz, h } = run.seaBed;
  const zones = run.places.filter((P) => P.kind === 'focus' && P.hasSea).map((P) => ({ box: [r2(P.rect[0] - corner[0]), r2(P.rect[1] - corner[1]), r2(P.rect[2] - corner[0]), r2(P.rect[3] - corner[1])], floor: r2(P.datum - P.base) }));
  return { seed: R.seaBed.seed, extent: R.seaBed.extent, field: { x0, z0, cell, nx, nz, h }, zones };
}

/**
 * The scene and its project. run: { place (geoFrame placeOf's), frame, places (the lands, each with key, name,
 * objects), lines, start (the start place's key), sources (what the data came from), mock, seaBed (geoLand seaBedField's:
 * the region's sea bed round the place you are in, the scene's archipelago; WP-ISLANDS2) }.
 */
export function makeScene(run, R) {
  const B = R.biomes[run.place.biome];
  const corner = [run.frame.bounds[0], run.frame.bounds[1]];
  const zones = {};
  for (const P of run.places) zones[P.key] = zoneOf(P, P.key, P.name, corner, R);
  const south = run.frame.lat0 < 0;
  const attribution = [...R.sources.attribution, ...(run.mock ? ['The --mock run: a made-up island group (test/fixtures/islandsFromPlace/mock-islands.json), no real data'] : [])];
  const title = run.place.title + (run.mock ? ' (mock)' : '');
  const description = `${title}: made from its place on Earth in one go by scripts/islandsFromPlace.mjs (FEAT-474): the real heights and sea bed with procedural detail on top in ${run.places.filter((p) => p.kind === 'focus').length} focus tiles round its towns and harbours, the ${B.label} cover, houses from the footprints, streets, piers and boats, and ${run.lines.length} ferry lines between the islands. ${attribution.join('. ')}.`;
  const id = R.out.sceneId;
  const scene = {
    format: 'fireSim.scene',
    version: 1,
    id,
    name: title,
    description,
    start: { as: 'environment' },
    scene: {
      name: title,
      description,
      weather: { ambient: B.ambient, humidity: B.humidity, windSpeed: 6, windDir: B.wind, rain: 0, sunshine: 0.6, clouds: 0.4, cloudKind: 'cumulus', season: B.season, day: south ? 15 : 170, year: 2026, time: 11, latitude: r2(run.frame.lat0), clock: 'running', timeSpeed: 1 },
      timeScale: 1,
      walkKit: 'civilian',
      startZone: run.start,
      places: true,
      transport: { lines: run.lines },
      ...(run.seaBed ? { archipelago: archipelagoOf(run, corner, R) } : {}),
      attribution,
      geo: { place: run.place.name, title: run.place.title, biome: run.place.biome, bbox: run.frame.bbox, lat0: run.frame.lat0, lon0: run.frame.lon0, corner: corner.map(r2), frame: 'x east, z south, metres; a zone\'s origin from the region\'s north-west corner (the frame\'s bounds[0], bounds[1])', sources: run.sources, made: run.made ?? null },
      zones,
    },
  };
  const project = { format: 'fireSim.project', version: 1, id, title, description, category: 'Other examples', start: { scene: `${id}.scene.json`, as: 'environment' }, scenes: [`${id}.scene.json`] };
  return { scene, project };
}
