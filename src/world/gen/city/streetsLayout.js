import { cityLayout } from './layout.js';

/**
 * A city's streets as a layout (WP-MODELFILES6B, from models/cityStreets.js): which layout a City streets object
 * (library/models/cityStreets.json) lays: its scene's own (`layout`: what of the city's layout its streets draw,
 * streetsData; tools/authoring/makeCity.mjs writes it with the city, world/gen/city/citySaved.js as the editor saves) when it is of
 * its params, else laid out from its seed (the generator, src/world/gen/city/layout.js). Read by the streets' model file
 * (models/shapeModel.js makers), the city's place (cityPlace.js), its making (cityMake.js) and the saved city.
 *
 *   layoutOf(seed, w, d, o?)   the generator's layout (kept: a few)
 *   streetsData(L)             what of a layout its streets draw (roads, car parks, park, station's ground)
 *   streetsOf(p)               the params a stored layout is of
 *   layoutOpts(p)              a City streets object's params → the layout's options (its station, its centre)
 *   streetsLayout(p)           the layout a City streets object lays: its own when it is of its params, else its seed's
 *
 * Pure: no three.js, no DOM.
 */
const memo = new Map();
export function layoutOf(seed, w, d, o = {}) {
  // (o: a city on the railway, its station: { rail: { from, name }, centre: [x, z] }: src/world/gen/city/layout.js)
  const k = `${seed}:${w}:${d}:${o.rail ? `${o.rail.from}/${o.rail.name ?? ''}` : ''}:${o.centre ?? ''}`;
  if (!memo.has(k)) {
    if (memo.size > 8) memo.clear();
    memo.set(k, cityLayout({ seed, size: [w, d], ...(o.rail ? { rail: o.rail } : {}), ...(o.centre ? { centre: o.centre } : {}) }));
  }
  return memo.get(k);
}
/** What of a city's layout its streets draw (its roads, car parks, park, station's ground): the object's `layout`. */
export function streetsData(L) {
  return {
    roads: { nodes: L.roads.nodes.map((n) => ({ id: n.id, p: n.p })), edges: L.roads.edges.map((e) => ({ id: e.id, a: e.a, b: e.b, kind: e.kind })) },
    parking: L.parking.map((pk) => ({ id: pk.id, rect: pk.rect, spaces: pk.spaces.map((q) => ({ p: q.p })) })),
    parks: L.parks.map((pk) => ({ id: pk.id, poly: pk.poly })),
    stations: (L.stations ?? []).map((st) => ({ id: st.id, trough: st.trough, hall: st.hall, rect: st.rect, platforms: st.platforms.map((pl) => ({ id: pl.id, rect: pl.rect })) })),
  };
}

/**
 * The params a city streets object's stored `layout` is of (world/gen/city/citySaved.js writes it with its layout as the editor
 * saves the scene, FEAT-220): one of other params (its seed changed since) is not read. A layout without one is read
 * (tools/authoring/makeCity.mjs).
 */
export const streetsOf = (p) => `${p.seed ?? 1}:${p.width ?? 400}:${p.depth ?? 400}:${p.rail ?? ''}/${p.station ?? ''}:${p.centreX ?? 0},${p.centreZ ?? 0}`;

/** A city streets object's params → the layout's options (its station, its centre). */
export function layoutOpts(p) {
  return { ...(p.rail ? { rail: { from: p.rail, name: p.station || undefined } } : {}), ...(p.centreX || p.centreZ ? { centre: [p.centreX, p.centreZ] } : {}) };
}


/** The layout a City streets object lays: its scene's own (`layout`) when it is of these params (or of none), else its seed's. */
export function streetsLayout(p) {
  return p.layout?.roads && (!p.layout.of || p.layout.of === streetsOf(p)) ? p.layout : layoutOf(p.seed, p.width, p.depth, layoutOpts(p));
}
