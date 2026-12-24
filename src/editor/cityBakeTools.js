/**
 * Turning what a generator made into the scene's own objects (FEAT-269, WP-CITY), from the ⛰ Terrain panel:
 *
 *   🏙 Bake city into the scene      each city placed in the place (a City streets object: models/cityStreets.js, laid out
 *                                   from its seed as it opens) run through the generator once and written into the
 *                                   scene: its ground a terrain with its streets and railway as routes and its blocks as
 *                                   areas, its trees and buildings placed objects (src/world/gen/city/cityMake.js
 *                                   bakePlacedCity, src/world/gen/city/cityBake.js); the place's `city` its layout (what
 *                                   its people and traffic read). One undo step; saving the scene keeps it.
 *
 *   cityBakeRows(mode)             the panel's rows (none when there is nothing to bake)
 *   bakePlacedCities(ed)           → how many were baked
 *   placedCities(scene)            the city streets objects of the place being edited
 */
import { el } from '../ui/dom.js';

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
    // (the objects' array is the zone's own: changed in place)
    S.objects.splice(at, 1, ...objects);
    zd.city = city;
  }
  ed.rebuild();
  return list.length;
}

export function cityBakeRows(mode) {
  const ed = mode.ed;
  const n = placedCities(ed.ctx.scene).length;
  if (!n) return [];
  return [
    el(
      'div',
      { class: 'row' },
      el('button', { class: 'wide', title: 'Lay the placed city out once and write it into the scene: its ground a terrain with its streets and railway as routes (the 🚆 Routing pane lists them), its blocks as the terrain’s areas, its buildings and trees placed objects you can move. Saving the scene keeps it; nothing is generated as it opens.', onclick: async () => ((mode.cityBaked = `Baked ${await bakePlacedCities(ed)} city into the scene.`), mode.refresh()) }, `🏙 Bake city into the scene${n > 1 ? ` (${n})` : ''}`),
    ),
    ...(mode.cityBaked ? [el('p', { class: 'hint' }, mode.cityBaked)] : []),
  ];
}
