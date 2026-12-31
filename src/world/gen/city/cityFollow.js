import { decodeLayer, encodeLayer, surfaceId, vegId, BARE, polylineNearest } from '../terrain/terrainLayer.js';
import { streetLines, BAKE } from './cityBake.js';
import { ROADS } from './layout.js';

/**
 * A baked city following the edits of its terrain (FEAT-269, WP-PORTCITY2, WP-PORTROUTES): the city's ground is a
 * terrain whose road routes are its streets, whose railway routes are its tracks and whose areas are its blocks
 * (src/world/gen/city/cityBake.js); edited in the editor (a street's points moved in the 🚆 Routing pane or the Terrain
 * mode, a block's area moved, turned or resized), the city follows, in place:
 *
 *  - a block's area moved, turned or resized: its buildings (the placed City buildings, their insides with them as their
 *    children) where they stood in it (each kept where it was across and along the block: a block made wider spreads
 *    them, none made bigger), turned with it (their own turn by as much), and the block and its buildings where the
 *    city's layout has them (their rects, footprints, entrances, units' rooms: what its people read, src/world/life),
 *    the zone's `city.blocks` the same; the block's turn and size kept with it (`rot`, `size`);
 *  - a street's points moved: the junctions they are in the city's layout (its roads' nodes: where its residents walk
 *    and its cars drive) where the route has them now (a point moved of a junction two streets share: the junction
 *    goes, the other street's line with it); its pavements painted again along its new line (its old carriageway and
 *    pavements back to the ground, the pavements of the streets near it then their carriageways painted again over
 *    them, so the junctions are road); the trees along it (an avenue's, on its pavements, within `follow.treeReach` m
 *    beyond them) kept where they stood along it and off it;
 *  - a railway route's points moved (the station's tracks, `<key>-rail-A` / `-B`): the scene's line (`railways.portLine`,
 *    given as o.railways) in this place, its tracks and crossovers kept where they ran along and off the route, so the
 *    trains run the line as it is drawn (src/world/transport/rail/line.js setRailLine; the copy `scenes.mjs export`
 *    writes is the scene's again once exported).
 *
 * The frames: the layout's is the city's (metres from its corner), the terrain's areas and routes from its middle
 * (width / 2, depth / 2); the placed objects the layout's moved by `city.at` (a city baked where it was placed in the
 * editor: src/world/gen/city/cityMake.js bakePlacedCity); the line's tracks the world's (the zone's `origin` added).
 * Numbers: src/files/rules/cityRules.json `bake.follow`.
 *
 *   followCity(zone, o?) → { blocks, buildings, nodes, turned, pavements, trees, tracks }: how many blocks moved,
 *                      buildings moved with them, junctions moved, blocks turned or resized, streets painted again,
 *                      trees moved, track points moved (null: not a baked city); the streets kept with the city
 *                      (`city.streets`: each route's junctions and points as followed last, by its name's end,
 *                      `avenue-1` …), the railway's routes too (`city.rails`). o: { railways (the scene's), key (the
 *                      zone's: the line's place) }. Run by the editor as it builds the scene again (editor/editor.js
 *                      rebuild).
 */
const EPS = 0.01, MOVED = 0.02;
const F = BAKE.follow ?? { treeReach: 1, turned: 0.05 };
const r2 = (v) => Math.round(v * 100) / 100;
const rad = (deg) => (deg * Math.PI) / 180;
/** Turned by `deg` (the voxelizer's turn about y, as an area's and an object's: world/gen/terrain/terrain.js fromArea). */
const turn = ([x, z], deg) => {
  const c = Math.cos(rad(deg)), s = Math.sin(rad(deg));
  return [c * x + s * z, -s * x + c * z];
};

export function followCity(zone, o = {}) {
  const T = zone?.objects?.find((q) => q?.type === 'terrain' && q.baked === 'city');
  const C = zone?.city;
  const L = C?.layout;
  if (!T || !L?.roads || !L.buildings) return null;
  const W = T.params?.width ?? L.size?.[0] ?? 0, D = T.params?.depth ?? L.size?.[1] ?? 0;
  const [ax, az] = C.at ?? [0, 0];
  const out = { blocks: 0, buildings: 0, nodes: 0, turned: 0, pavements: 0, trees: 0, tracks: 0 };
  followBlocks(zone, T, C, L, W, D, ax, az, out);
  // ---- the streets: their routes' points against the layout's junctions
  const D0 = decodeLayer(T.params?.layer);
  const routes = (D0?.routes ?? []).filter((r) => r.kind === 'road');
  const moved = [];
  if (routes.length) {
    // (each street's junctions and its points as they were followed last: kept with the city, `city.streets`, the first
    // time it is followed (the layout as it was then: its lines found again from a layout whose junctions have moved would
    // not be the same); a point moved since moves its junction. Against the junction itself, a street through it not
    // moved would move it back)
    C.streets ??= Object.fromEntries(streetLines(L).map((l, n) => [`${l.kind}-${n + 1}`, { nodes: l.nodes.slice(), points: l.nodes.map((id) => [r2(L.roads.nodes[id].p[0] - W / 2), r2(L.roads.nodes[id].p[1] - D / 2)]) }]));
    for (const [name, S] of Object.entries(C.streets)) {
      const R = routes.find((r) => r.id.endsWith(`-${name}`));
      if (!R || R.points.length !== S.nodes.length) continue;
      const was = S.points.map((q) => q.slice());
      let any = false;
      S.nodes.forEach((id, i) => {
        const q = R.points[i];
        if (Math.abs(q[0] - S.points[i][0]) < MOVED && Math.abs(q[1] - S.points[i][1]) < MOVED) return;
        S.points[i] = [r2(q[0]), r2(q[1])];
        L.roads.nodes[id].p = [r2(q[0] + W / 2), r2(q[1] + D / 2)];
        out.nodes++;
        any = true;
      });
      if (any) moved.push({ name, kind: name.split('-')[0], was, now: S.points.map((q) => q.slice()) });
    }
  }
  if (moved.length && D0) {
    out.pavements = repaint(D0, moved, C.streets);
    T.params.layer = encodeLayer(D0);
    out.trees = followTrees(zone, moved, C.streets, W, D, ax, az);
  }
  // ---- the railway: its routes' points against those kept, the scene's line's tracks in this place with them
  const rails = (D0?.routes ?? []).filter((r) => r.kind === 'railway' && /-rail-[A-Z]$/.test(r.id));
  if (rails.length) {
    C.rails ??= Object.fromEntries(rails.map((r) => [r.id.slice(-1), r.points.map((q) => [r2(q[0]), r2(q[1])])]));
    const lines = [];
    for (const r of rails) {
      const was = C.rails[r.id.slice(-1)];
      if (!was || was.length !== r.points.length) continue;
      const now = r.points.map((q) => [r2(q[0]), r2(q[1])]);
      lines.push({ was, now, moved: now.some((q, i) => Math.abs(q[0] - was[i][0]) >= MOVED || Math.abs(q[1] - was[i][1]) >= MOVED) });
    }
    if (lines.some((l) => l.moved)) {
      const line = o.railways?.portLine;
      const key = o.key ?? zone.key;
      const org = zone.origin ?? [0, 0, 0];
      // (a track's point, world, in the terrain's frame and back)
      const ox = org[0] + ax + (T.x ?? W / 2), oz = org[2] + az + (T.z ?? D / 2);
      for (const t of line && key ? line.tracks.filter((q) => q.place === key) : []) {
        t.points = t.points.map((p) => {
          const q = alongLines(lines, [p[0] - ox, p[2] - oz]);
          if (!q) return p;
          out.tracks++;
          return [r2(q[0] + ox), p[1], r2(q[1] + oz)];
        });
      }
      for (const l of lines) for (const [i, q] of l.now.entries()) l.was[i] = q.slice();
    }
  }
  return out;
}

/** The blocks: their areas against the layout's rects (and the turn and size kept with each). */
function followBlocks(zone, T, C, L, W, D, ax, az, out) {
  for (const a of T.params?.areas ?? []) {
    if (!a?.block) continue;
    const id = a.block.id;
    const B = L.blocks.find((q) => q.id === id);
    if (!B) continue;
    const c0 = [(B.rect[0] + B.rect[2]) / 2, (B.rect[1] + B.rect[3]) / 2];
    const rot0 = B.rot ?? 0, size0 = B.size ?? [B.rect[2] - B.rect[0], B.rect[3] - B.rect[1]];
    const c1 = [a.x + W / 2, a.z + D / 2], rot1 = a.rotation ?? 0, size1 = [a.width ?? size0[0], a.depth ?? size0[1]];
    // (the areas' places are kept to the centimetre: a block not moved is within that of its rect's middle)
    const ex = c1[0] - c0[0], ez = c1[1] - c0[1];
    const dr = (((rot1 - rot0) % 360) + 540) % 360 - 180;
    const shaped = Math.abs(dr) > F.turned || Math.abs(size1[0] - size0[0]) >= MOVED || Math.abs(size1[1] - size0[1]) >= MOVED;
    if (Math.abs(ex) < MOVED && Math.abs(ez) < MOVED && !shaped) continue;
    out.blocks++;
    if (shaped) out.turned++;
    // (a point of the block where it is now: from the block's own frame as it was, its size to the new, turned)
    const k = [size0[0] > 0 ? size1[0] / size0[0] : 1, size0[1] > 0 ? size1[1] / size0[1] : 1];
    const at = ([x, z]) => {
      const l = turn([x - c0[0], z - c0[1]], -rot0);
      const q = turn([l[0] * k[0], l[1] * k[1]], rot1);
      return [r2(c1[0] + q[0]), r2(c1[1] + q[1])];
    };
    const corners0 = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([sx, sz]) => {
      const q = turn([(sx * size0[0]) / 2, (sz * size0[1]) / 2], rot0);
      return [c0[0] + q[0], c0[1] + q[1]];
    });
    const rect = bboxOf(corners0.map(at));
    if (B.poly) B.poly = B.poly.map(at);
    B.rect = rect;
    if (shaped || B.rot !== undefined) ((B.rot = rot1), (B.size = size1.slice()));
    const CB = C.blocks?.find((q) => q.id === id);
    if (CB) CB.rect = rect.slice();
    for (const b of L.buildings) {
      if (b.block !== id) continue;
      // (its placed object: where the layout had it, moved by the city's own offset)
      const ob = zone.objects.find((q) => q?.type === 'cityBuilding' && Math.abs((q.x ?? 0) - (b.x + ax)) < EPS && Math.abs((q.z ?? 0) - (b.z + az)) < EPS);
      const p = at([b.x, b.z]);
      const dx = p[0] - b.x, dz = p[1] - b.z;
      if (ob) {
        ob.x = r2(ob.x + dx);
        ob.z = r2(ob.z + dz);
        if (Math.abs(dr) > F.turned) ob.rotation = r2((((ob.rotation ?? 0) + dr) % 360 + 360) % 360);
      }
      moveBuilding(b, dx, dz, Math.abs(dr) > F.turned ? dr : 0);
      out.buildings++;
    }
  }
}

const bboxOf = (P) => {
  const xs = P.map((q) => q[0]), zs = P.map((q) => q[1]);
  return [r2(Math.min(...xs)), r2(Math.min(...zs)), r2(Math.max(...xs)), r2(Math.max(...zs))];
};

/** A layout building moved (and turned by dr° about where it stands): its footprint, entrances, units' rooms. */
function moveBuilding(b, dx, dz, dr) {
  const cx = b.x, cz = b.z;
  const f = ([x, z]) => {
    const q = dr ? turn([x - cx, z - cz], dr) : [x - cx, z - cz];
    return [r2(cx + dx + q[0]), r2(cz + dz + q[1])];
  };
  const rectOf = (r) => bboxOf([[r[0], r[1]], [r[2], r[1]], [r[2], r[3]], [r[0], r[3]]].map(f));
  if (b.footprint) b.footprint = b.footprint.map(f);
  if (b.rect) b.rect = b.footprint ? bboxOf(b.footprint) : rectOf(b.rect);
  for (const e of b.entrances ?? []) e.p = f(e.p);
  for (const u of b.units ?? []) for (const q of u.rooms ?? []) if (q.rect) q.rect = rectOf(q.rect);
  if (dr) b.rotation = r2((((b.rotation ?? 0) + dr) % 360 + 360) % 360);
  b.x = r2(cx + dx);
  b.z = r2(cz + dz);
}

/** A street's pavement reach: its half width and its pavement (src/files/rules/cityRules.json roads). */
const reach = (kind) => (ROADS[kind]?.width ?? 8) / 2 + (ROADS[kind]?.pavement ?? 3);

/**
 * The streets moved painted again (terrain frame): each one's old carriageway and pavements back to the ground (the
 * layer's own surface, its own vegetation), then the pavements of every street near what was cleared and the new
 * lines, then their carriageways over them. → how many streets moved.
 */
function repaint(Dl, moved, streets) {
  const pave = surfaceId(Dl, BAKE.surfaces.pavement), road = surfaceId(Dl, BAKE.surfaces.road), bare = vegId(Dl, BARE);
  const box = (P, r) => {
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    for (const [x, z] of P) (x0 = Math.min(x0, x - r)), (z0 = Math.min(z0, z - r)), (x1 = Math.max(x1, x + r)), (z1 = Math.max(z1, z + r));
    return [x0, z0, x1, z1];
  };
  const cells = (P, inner, outer, fn) => {
    const [x0, z0, x1, z1] = box(P, outer);
    const i0 = Math.max(0, Math.floor((x0 - Dl.x0) / Dl.cell)), i1 = Math.min(Dl.nx - 1, Math.floor((x1 - Dl.x0) / Dl.cell));
    const k0 = Math.max(0, Math.floor((z0 - Dl.z0) / Dl.cell)), k1 = Math.min(Dl.nz - 1, Math.floor((z1 - Dl.z0) / Dl.cell));
    for (let k = k0; k <= k1; k++)
      for (let i = i0; i <= i1; i++) {
        const { d } = polylineNearest(P, Dl.x0 + (i + 0.5) * Dl.cell, Dl.z0 + (k + 0.5) * Dl.cell);
        if (d >= inner && d < outer) fn(i + Dl.nx * k);
      }
  };
  const boxes = [];
  for (const m of moved) {
    const r = reach(m.kind);
    cells(m.was, 0, r, (c) => ((Dl.surf[c] = 0), (Dl.veg[c] = 0)));
    boxes.push(box(m.was, r), box(m.now, r));
  }
  const hit = (b) => boxes.some((q) => b[0] < q[2] && b[2] > q[0] && b[1] < q[3] && b[3] > q[1]);
  const near = Object.entries(streets).map(([name, S]) => ({ kind: name.split('-')[0], P: S.points })).filter((s) => hit(box(s.P, reach(s.kind))));
  for (const s of near) cells(s.P, 0, reach(s.kind), (c) => ((Dl.surf[c] = pave), (Dl.veg[c] = bare)));
  for (const s of near) cells(s.P, 0, (ROADS[s.kind]?.width ?? 8) / 2, (c) => ((Dl.surf[c] = road), (Dl.veg[c] = bare)));
  return moved.length;
}

/** Where a point (terrain frame) is on the line it is nearest of `lines` ({ was, now }: as they were, as they are): there on its line now, or null (off them all). */
function alongLines(lines, p, within = Infinity) {
  let best = null;
  for (const l of lines) {
    const q = alongLine(l.was, l.now, p);
    if (q && q.d <= within && (!best || q.d < best.d)) best = q;
  }
  return best ? best.p : null;
}
/** A point (x, z) on polyline `was` (its nearest segment, how far along it, how far off it to its left) put the same on `now` (as many points). */
function alongLine(was, now, [x, z]) {
  let best = null;
  for (let n = 1; n < was.length; n++) {
    const [ax, az] = was[n - 1], [bx, bz] = was[n];
    const ex = bx - ax, ez = bz - az, L2 = ex * ex + ez * ez;
    if (!(L2 > 1e-9)) continue;
    const t = Math.max(0, Math.min(1, ((x - ax) * ex + (z - az) * ez) / L2));
    const d = Math.hypot(x - ax - ex * t, z - az - ez * t);
    if (best && d >= best.d) continue;
    const L = Math.sqrt(L2);
    // (along past its ends kept as it was: a point beyond the first or last waypoint)
    const s = ((x - ax) * ex + (z - az) * ez) / L, off = ((x - ax) * -ez + (z - az) * ex) / L;
    best = { d, n, s: n === 1 || n === was.length - 1 ? s : t * L, frac: t, off, L };
  }
  if (!best) return null;
  const [ax, az] = now[best.n - 1], [bx, bz] = now[best.n];
  const ex = bx - ax, ez = bz - az, L = Math.hypot(ex, ez);
  if (!(L > 1e-6)) return null;
  // (along the segment by the same share of it; off it by as much, to the same side)
  const s = best.s >= 0 && best.s <= best.L ? best.frac * L : best.s < 0 ? best.s : L + (best.s - best.L);
  const ux = ex / L, uz = ez / L;
  return { d: best.d, p: [ax + ux * s - uz * best.off, az + uz * s + ux * best.off] };
}

/**
 * The trees along the streets moved (each within its pavements and `treeReach` m beyond them, and nearer it than any
 * street not moved): where they stood along it and off it, on its line now. → how many moved.
 */
function followTrees(zone, moved, streets, W, D, ax, az) {
  const still = Object.entries(streets).filter(([name]) => !moved.some((m) => m.name === name)).map(([name, S]) => ({ kind: name.split('-')[0], P: S.points }));
  let n = 0;
  for (const o of zone.objects) {
    if (o?.type !== 'tree') continue;
    const p = [(o.x ?? 0) - ax - W / 2, (o.z ?? 0) - az - D / 2];
    let best = null;
    for (const m of moved) {
      const { d } = polylineNearest(m.was, p[0], p[1]);
      if (d <= reach(m.kind) + F.treeReach && (!best || d < best.d)) best = { d, m };
    }
    if (!best || still.some((t) => polylineNearest(t.P, p[0], p[1]).d < best.d)) continue;
    const q = alongLine(best.m.was, best.m.now, p);
    if (!q) continue;
    const x = r2(q.p[0] + ax + W / 2), z = r2(q.p[1] + az + D / 2);
    if (Math.abs(x - o.x) < EPS && Math.abs(z - o.z) < EPS) continue;
    o.x = x;
    o.z = z;
    n++;
  }
  return n;
}
