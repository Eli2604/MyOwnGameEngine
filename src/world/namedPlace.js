/**
 * A place of a scene by its name, for a link (main.js: ...&place=park; FEAT-292, the checks): the zone it is in
 * and a camera looking at it, in that zone's frame.
 *
 *   namedPlace(scene, 'park')     -> { zone, camera: [x, y, z], target: [x, y, z], what } | null
 *
 * Looked for, case aside, in this order:
 *  - a zone by its key, then by its label or name (the whole name, then a part of it): its own view;
 *  - in a city's layout (a zone's or the scene's `city.layout`, its frame the zone's): 'park' (or 'park0', a park's
 *    id, or 'park-large' / 'park-medium' / 'park-small': the first of that size, FEAT-479), 'station' (or its name), a building by its id ('b12') or its kind ('school', 'hospital', 'police',
 *    'fire', 'shop', 'offices'): the camera standing off it, up and to the south, looking at its middle.
 * Pure: no DOM, no three.js.
 */
const VIEW = { up: 22, back: 34, lookUp: 1.5 }; // (m: how high and how far south of it the camera stands)

const low = (s) => String(s ?? '').toLowerCase();
const mid = (pts) => {
  const xs = pts.map((q) => q[0]), zs = pts.map((q) => q[1]);
  return [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...zs) + Math.max(...zs)) / 2, Math.max(...xs) - Math.min(...xs), Math.max(...zs) - Math.min(...zs)];
};
const rectPts = (r) => [[r[0], r[1]], [r[2], r[3]]];

function lookAt(zone, [x, z, w, d], y, what) {
  const size = Math.max(w ?? 0, d ?? 0);
  const k = Math.max(1, size / 40);
  return { zone, what, camera: [x, y + VIEW.up * k, z + VIEW.back * k], target: [x, y + VIEW.lookUp, z] };
}

/** In a city's layout: its park, station or a building. */
function inCity(zone, L, name, y) {
  const parks = (L.parks ?? []).length ? L.parks : (L.blocks ?? []).filter((b) => b.use === 'park');
  // ('park-large', 'park-medium', 'park-small': the first park of that size, FEAT-479)
  for (const p of parks) if (name === 'park' || name === low(p.id) || (p.size && name === `park-${p.size}`)) return lookAt(zone, mid(p.poly ?? rectPts(p.rect)), y, `park ${p.id ?? ''}`.trim());
  for (const s of L.stations ?? []) {
    if (name !== 'station' && !low(s.name).includes(name)) continue;
    const r = s.rect ?? s.hall;
    if (r) return lookAt(zone, mid(rectPts(r)), y, s.name ?? 'station');
  }
  const kinds = { offices: 'offices', office: 'offices', school: 'school', hospital: 'hospital', police: 'police', fire: 'fire', shop: 'shop', house: 'house', apartments: 'apartments' };
  for (const b of L.buildings ?? []) {
    if (name !== low(b.id) && kinds[name] !== b.kind) continue;
    const pts = b.rect ? rectPts(b.rect) : b.footprint;
    if (pts) return lookAt(zone, mid(pts), y, `${b.kind ?? 'building'} ${b.id}`);
  }
  return null;
}

export function namedPlace(scene, raw) {
  const name = low(raw).trim();
  if (!name || !scene) return null;
  const zones = Object.entries(scene.zones ?? {});
  const view = (k, z) => ({ zone: k, what: z.label ?? z.name ?? k, camera: z.view?.camera ?? null, target: z.view?.target ?? null });
  for (const [k, z] of zones) if (low(k) === name) return view(k, z);
  for (const [k, z] of zones) if (low(z.label) === name || low(z.name) === name) return view(k, z);
  // (a city's places before a zone's name that holds the word: 'park' the city's park, not a 'car park')
  const cities = [...zones.filter(([, z]) => z.city?.layout).map(([k, z]) => [k, z.city.layout]), ...(scene.city?.layout ? [[null, scene.city.layout]] : [])];
  for (const [k, L] of cities) {
    const y = L.y ?? 1;
    const hit = inCity(k, L, name, y);
    if (hit) return hit;
  }
  for (const [k, z] of zones) if (low(z.label).includes(name) || low(z.name).includes(name)) return view(k, z);
  return null;
}
