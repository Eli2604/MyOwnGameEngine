/**
 * Turning what a generator made into the scene's own objects (FEAT-269, WP-CITY), from the ⛰ Terrain panel:
 *
 *   🏙 Bake city into the scene      each city placed in the place (a City streets object: library/models/cityStreets.json, laid out
 *                                   from its seed as it opens) run through the generator once and written into the
 *                                   scene: its ground a terrain with its streets and railway as routes and its blocks as
 *                                   areas, its trees and buildings placed objects (src/world/gen/city/cityMake.js
 *                                   bakePlacedCity, src/world/gen/city/cityBake.js); the place's `city` its layout (what
 *                                   its people and traffic read); each building's inside with it (its door a portal into
 *                                   it: places of their own, named apart from the scene's others, lifted as the world's
 *                                   zones; WP-PORTCITY2). One undo step; saving the scene keeps it.
 *
 *   ✈ Convert the airport into objects   each procedural airport on the place's terrains (a stop of kind airport on an
 *                                   air route, laid out by its parameters) made the scene's own (world/gen/airport/
 *                                   airportConvert.js): its layout kept as its own, its runways, taxiways and apron
 *                                   paved ground on the terrain, its terminal (check-in, gates, a shopping mall) and a
 *                                   parking tower placed library objects, a landside road with its bus stop and a rail
 *                                   link with its station. One undo step.
 *
 *   cityBakeRows(mode)             the panel's rows (none when there is nothing to bake or convert)
 *   convertPlacedAirports(ed)      → the airports' names converted
 *   bakePlacedCities(ed)           → how many were baked
 *   placedCities(scene)            the city streets objects of the place being edited
 */
import { el } from '../ui/dom.js';
import { uniquifyPlaces, placeKeys, liftPlaces } from '../models/composite.js';

export const placedCities = (scene) => (scene?.objects ?? []).filter((o) => o?.type === 'cityStreets');

export async function bakePlacedCities(ed) {
  const C = ed.ctx;
  const S = C.scene;
  const list = placedCities(S);
  if (!list.length) return 0;
  // (the generator, loaded only when asked for: the page itself never runs it)
  const { bakePlacedCity } = await import('../world/gen/city/cityMake.js');
  ed.snapshot();
  // (the place being edited: its zone in a world of places, else the scene)
  const zd = S.zones?.[S.zone] ?? S;
  for (const node of list) {
    const at = S.objects.indexOf(node);
    const { objects, city } = bakePlacedCity(node, { h: C.sim?.world?.h ?? S.world?.h ?? 1, key: S.zone ?? 'city' });
    // (its buildings' insides under names of their own: none the scene's others; their doors renamed with them)
    const taken = new Set(placeKeys(S));
    for (const o of objects) {
      if (!o.children?.length) continue;
      uniquifyPlaces(o, taken);
      for (const c of o.children) if (c.key) taken.add(c.key);
    }
    // (the objects' array is the zone's own: changed in place)
    S.objects.splice(at, 1, ...objects);
    zd.city = city;
  }
  // (the insides the world's zones, as a scene's file is lifted as it opens: their doors lead in at once)
  if (S.zones) liftPlaces(S);
  ed.rebuild();
  return list.length;
}

/** The procedural airports on the place's terrains: [{ node, route, stop }]. */
export async function airportsHere(scene) {
  const { airportsToConvert } = await import('../world/gen/airport/airportConvert.js');
  return (scene?.objects ?? []).filter((o) => o?.type === 'terrain').flatMap((node) => airportsToConvert(node).map((q) => ({ node, ...q })));
}

export async function convertPlacedAirports(ed) {
  const S = ed.ctx.scene;
  const { convertAirport } = await import('../world/gen/airport/airportConvert.js');
  const list = await airportsHere(S);
  if (!list.length) return [];
  ed.snapshot();
  const done = [];
  for (const { node, route, stop } of list) {
    const out = convertAirport(node, route.id, stop.id);
    if (!out) continue;
    // (the terrain node kept, its layer the converted one: one at a time, each over the one before)
    node.params = out.terrain.params;
    S.objects.push(...out.objects);
    done.push(stop.name);
  }
  ed.rebuild();
  return done;
}

export function cityBakeRows(mode) {
  const ed = mode.ed;
  const n = placedCities(ed.ctx.scene).length;
  // (the airports: looked for once a refresh, shown on the next)
  airportsHere(ed.ctx.scene).then((L) => {
    const k = L.length;
    if (k !== (mode.airportsHere ?? 0)) ((mode.airportsHere = k), mode.refresh());
  });
  const air = mode.airportsHere ?? 0;
  const rows = [];
  if (air)
    rows.push(
      el('div', { class: 'row' }, el('button', { class: 'wide', title: 'Make the procedural airport the scene’s own objects: its layout kept, its runways, taxiways and apron paved ground on the terrain, its terminal (check-in, gates, a shopping mall) and a parking tower library objects you can open and move, a landside road with a bus stop and a rail link with its station. Saving the scene keeps it.', onclick: async () => ((mode.airportsDone = `Converted ${(await convertPlacedAirports(ed)).join(', ') || 'nothing'} into objects.`), (mode.airportsHere = 0), mode.refresh()) }, `✈ Convert the airport into objects${air > 1 ? ` (${air})` : ''}`)),
    );
  if (mode.airportsDone) rows.push(el('p', { class: 'hint' }, mode.airportsDone));
  if (!n) return rows;
  return [
    ...rows,
    el(
      'div',
      { class: 'row' },
      el('button', { class: 'wide', title: 'Lay the placed city out once and write it into the scene: its ground a terrain with its streets and railway as routes (the 🚆 Routing pane lists them), its blocks as the terrain’s areas, its buildings and trees placed objects you can move. Saving the scene keeps it; nothing is generated as it opens.', onclick: async () => ((mode.cityBaked = `Baked ${await bakePlacedCities(ed)} city into the scene.`), mode.refresh()) }, `🏙 Bake city into the scene${n > 1 ? ` (${n})` : ''}`),
    ),
    ...(mode.cityBaked ? [el('p', { class: 'hint' }, mode.cityBaked)] : []),
  ];
}
