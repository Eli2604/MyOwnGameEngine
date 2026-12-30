/**
 * An island group written as a region scene (FEAT-474, WP-GEOISLANDS; docs/engine/world/islands-from-place.md): a world
 * of places side by side (group `geoIslands`, seen from afar as src/files/rules/farView.json says): the focus tiles at
 * full detail and the far places, each a terrain with its painted layer (heights, surfaces, vegetation, routes) and its
 * objects (houses, boats), the ferry lines in scene.transport, the data's attribution in scene.attribution and the
 * place's frame in scene.geo. Nothing is generated when it opens: it is an ordinary scene file the editor opens and
 * edits. Pure.
 *
 *   zoneOf(P, key, name, R)            one place as a zone (origins from the region's corner, so none is negative)
 *   makeScene(run, R)                  → { scene (the .scene.json's), project (project.json's) }
 */
import { encodeLayer } from '../../../models/terrainLayer.js';
import { r2 } from './geoFrame.js';

export const GROUP = 'geoIslands';

/** The colour a place's far rung is drawn in: its most common class's (the sea's if mostly sea). */
function placeColour(P, B) {
  let best = null, n = -1;
  for (const [k, v] of Object.entries(P.stats.classes ?? {})) if (v > n && B.classes[k]) (best = k), (n = v);
  return P.stats.landShare < 0.3 ? '#3d6878' : B.classes[best]?.color ?? '#8a8a7a';
}

/** One place as a zone. P: geoLand's land (with P.objects, P.D.routes filled); corner: the region's [x0, z0]. */
export function zoneOf(P, key, name, corner, R) {
  const B = R.biomes[P.biome];
  const w = r2(P.rect[2] - P.rect[0]), d = r2(P.rect[3] - P.rect[1]);
  const h = P.kind === 'focus' ? R.focus.h : R.far.h;
  const relief = Math.max(0, P.stats.maxH - P.datum);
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
    proxy: { color: placeColour(P, B), height: P.base },
    geo: { kind: P.kind, rect: P.rect, datum: P.datum, cell: P.cell, landShare: P.stats.landShare, ...(P.focusName ? { focus: P.focusName } : {}) },
    objects: [terrain, ...(P.objects ?? [])],
  };
}

/**
 * The scene and its project. run: { place (geoFrame placeOf's), frame, places (the lands, each with key, name,
 * objects), lines, start (the start place's key), sources (what the data came from), mock }.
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
      attribution,
      geo: { place: run.place.name, title: run.place.title, biome: run.place.biome, bbox: run.frame.bbox, lat0: run.frame.lat0, lon0: run.frame.lon0, corner: corner.map(r2), frame: 'x east, z south, metres; a zone\'s origin from the region\'s north-west corner (the frame\'s bounds[0], bounds[1])', sources: run.sources, made: run.made ?? null },
      zones,
    },
  };
  const project = { format: 'fireSim.project', version: 1, id, title, description, category: 'Other examples', start: { scene: `${id}.scene.json`, as: 'environment' }, scenes: [`${id}.scene.json`] };
  return { scene, project };
}
