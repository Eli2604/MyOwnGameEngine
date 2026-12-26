import { decodeLayer } from '../../../models/terrainLayer.js';
import { streetLines } from './cityBake.js';

/**
 * A baked city following the edits of its terrain (FEAT-269, WP-PORTCITY2): the city's ground is a terrain whose road
 * routes are its streets and whose areas are its blocks (src/world/gen/city/cityBake.js); edited in the editor (a
 * street's points moved in the 🚆 Routing pane or the Terrain mode, a block's area moved), the city follows, in place:
 *
 *  - a block's area moved: its buildings (the placed City buildings, their insides with them as their children) moved
 *    by as much, and the block and its buildings where the city's layout has them (their rects, entrances, units'
 *    rooms: what its people read, src/world/life), the zone's `city.blocks` the same;
 *  - a street's points moved: the junctions they are in the city's layout (its roads' nodes: where its residents walk
 *    and its cars drive) where the route has them now (a point moved of a junction two streets share: the junction
 *    goes, the other street's line with it).
 *
 * The frames: the layout's is the city's (metres from its corner), the terrain's areas and routes from its middle
 * (width / 2, depth / 2); the placed objects the layout's moved by `city.at` (a city baked where it was placed in the
 * editor: src/world/gen/city/cityMake.js bakePlacedCity). Not followed: an area turned or resized (its buildings stay as
 * they stand), the pavements painted along a street (its carriageway is the route's), the railway's tracks.
 *
 *   followCity(zone) → { blocks, buildings, nodes }: how many blocks moved, buildings moved with them, junctions moved
 *                      (null: not a baked city); the streets kept with the city (`city.streets`: each route's junctions and
 *                      points as followed last, by its name's end, `avenue-1` …). Run by the editor as it builds the scene again (editor/editor.js
 *                      rebuild).
 */
const EPS = 0.01, MOVED = 0.02;
const r2 = (v) => Math.round(v * 100) / 100;

export function followCity(zone) {
  const T = zone?.objects?.find((o) => o?.type === 'terrain' && o.baked === 'city');
  const C = zone?.city;
  const L = C?.layout;
  if (!T || !L?.roads || !L.buildings) return null;
  const W = T.params?.width ?? L.size?.[0] ?? 0, D = T.params?.depth ?? L.size?.[1] ?? 0;
  const [ax, az] = C.at ?? [0, 0];
  const out = { blocks: 0, buildings: 0, nodes: 0 };
  // ---- the blocks: their areas' middles against the layout's rects
  for (const a of T.params?.areas ?? []) {
    if (!a?.block) continue;
    const id = a.block.id;
    const B = L.blocks.find((q) => q.id === id);
    if (!B) continue;
    // (the areas' places are kept to the centimetre: a block not moved is within that of its rect's middle)
    const ex = a.x + W / 2 - (B.rect[0] + B.rect[2]) / 2, ez = a.z + D / 2 - (B.rect[1] + B.rect[3]) / 2;
    if (Math.abs(ex) < MOVED && Math.abs(ez) < MOVED) continue;
    const dx = r2(ex), dz = r2(ez);
    out.blocks++;
    shiftRect(B.rect, dx, dz);
    if (B.poly) B.poly = B.poly.map(([x, z]) => [r2(x + dx), r2(z + dz)]);
    const CB = C.blocks?.find((q) => q.id === id);
    if (CB) shiftRect(CB.rect, dx, dz);
    for (const b of L.buildings) {
      if (b.block !== id) continue;
      // (its placed object: where the layout had it, moved by the city's own offset)
      const o = zone.objects.find((q) => q?.type === 'cityBuilding' && Math.abs((q.x ?? 0) - (b.x + ax)) < EPS && Math.abs((q.z ?? 0) - (b.z + az)) < EPS);
      if (o) ((o.x = r2(o.x + dx)), (o.z = r2(o.z + dz)));
      shiftBuilding(b, dx, dz);
      out.buildings++;
    }
  }
  // ---- the streets: their routes' points against the layout's junctions
  const D0 = decodeLayer(T.params?.layer);
  const routes = (D0?.routes ?? []).filter((r) => r.kind === 'road');
  if (routes.length) {
    // (each street's junctions and its points as they were followed last: kept with the city, `city.streets`, the first
    // time it is followed (the layout as it was then: its lines found again from a layout whose junctions have moved would
    // not be the same); a point moved since moves its junction. Against the junction itself, a street through it not
    // moved would move it back)
    C.streets ??= Object.fromEntries(streetLines(L).map((l, n) => [`${l.kind}-${n + 1}`, { nodes: l.nodes.slice(), points: l.nodes.map((id) => [r2(L.roads.nodes[id].p[0] - W / 2), r2(L.roads.nodes[id].p[1] - D / 2)]) }]));
    for (const [name, S] of Object.entries(C.streets)) {
      const R = routes.find((r) => r.id.endsWith(`-${name}`));
      if (!R || R.points.length !== S.nodes.length) continue;
      S.nodes.forEach((id, i) => {
        const q = R.points[i];
        if (Math.abs(q[0] - S.points[i][0]) < MOVED && Math.abs(q[1] - S.points[i][1]) < MOVED) return;
        S.points[i] = [r2(q[0]), r2(q[1])];
        L.roads.nodes[id].p = [r2(q[0] + W / 2), r2(q[1] + D / 2)];
        out.nodes++;
      });
    }
  }
  return out;
}

function shiftRect(r, dx, dz) {
  r[0] = r2(r[0] + dx);
  r[1] = r2(r[1] + dz);
  r[2] = r2(r[2] + dx);
  r[3] = r2(r[3] + dz);
}

/** A layout building moved: where it stands, its footprint, its entrances, its units' rooms. */
function shiftBuilding(b, dx, dz) {
  b.x = r2(b.x + dx);
  b.z = r2(b.z + dz);
  if (b.rect) shiftRect(b.rect, dx, dz);
  if (b.footprint) b.footprint = b.footprint.map(([x, z]) => [r2(x + dx), r2(z + dz)]);
  for (const e of b.entrances ?? []) e.p = [r2(e.p[0] + dx), r2(e.p[1] + dz)];
  for (const u of b.units ?? []) for (const q of u.rooms ?? []) if (q.rect) shiftRect(q.rect, dx, dz);
}
