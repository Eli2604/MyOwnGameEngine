import RULES from '../../../files/rules/cityParks.json' with { type: 'json' };
import { PARK_LAYOUTS } from '../../../files/parkLayouts.js';
import { mulberry32 } from '../../../sim/rng.js';

/**
 * The made city's parks (FEAT-479, WP-PARKS1): how many a city has, which blocks they take, and each one's layout file
 * (public/library/parks/<size>.park.json) laid on its block. The numbers: src/files/rules/cityParks.json. What a park
 * holds is its layout file's: this places it (fits the file's walks, areas and items to the block's size), it makes no
 * design of its own. Run as the city is made (src/world/gen/city/layout.js; tools/authoring/makeCity.mjs writes the result
 * into the scene's file: the layout's `parks[k].plan`), and for OpenStreetMap's parks (scripts/islandsFromPlace.mjs).
 *
 *   parkCount([w, d])                 how many parks a city of that size has
 *   parkSize(area)                    'small' | 'medium' | 'large' by a park's area (m²)
 *   moreParkBlocks(free, have, size, residential)   a city's further park blocks (beyond the generator's first)
 *   parkPlan({ id, rect, seed, poly? })  → the park laid out (all in the city's layout frame, metres from its corner):
 *       { id, size, layout, rect, centre, long,
 *         paths: [{ id, kind ('walk' | 'loop' | 'stroll' | 'jog'), width, surface, points: [[x, z]…], closed }],
 *         gates: [[x, z]…]               where a walk meets the park's edge (the pavement),
 *         areas: [{ id, role ('plaza' | 'pond' | 'lake' | 'playground' | 'pitch' | 'court' | 'lawn'), shape, c, half,
 *                   surface, dh }],
 *         benches: [{ x, z, facing: [fx, fz] (to the walk), path }], lamps: [{ x, z, side }], bins: [{ x, z, side }],
 *         objects: [{ object, x, z, rotation (deg), role }], trees: [{ species, x, z, height, crown, seed }],
 *         loops: { stroll: { points, closed } | null, jog: … | null },   the walking and running rounds
 *         play: [{ id, role, c, half }], water: [{ id, role, c, half }], life: the layout's shares }
 *   parkObjects(plan, y)              the scene objects of a plan (its library objects `imported`, its trees `tree`)
 *   parkGround(plan)                  what is painted on the ground, in order: [{ shape: 'rect' | 'ellipse' | 'line', … }]
 *   parkInPolygon(poly, o)            an OpenStreetMap park's outline → { rect, poly } its layout is laid on
 *
 * The life (src/world/life/life.js) reads a plan's benches, loops, play areas and water; the city's props
 * (render/cityProps.js) its lamps and bins; the bake (src/world/gen/city/cityBake.js) its ground; a fly-through (FEAT-478)
 * its centre and paths. Pure: no three.js, no DOM.
 */
export const PARK_RULES = RULES;
const r2 = (v) => Math.round(v * 100) / 100;
const DEG = 180 / Math.PI;

/** How many parks a city of size [w, d] has (one for a small town). */
export function parkCount([w, d], R = RULES) {
  const a = w * d, C = R.count;
  if (a < C.smallTown) return 1;
  return Math.max(C.least, Math.min(C.most, Math.round(a / C.perArea)));
}

/** A park's size by its area (m²): the last of the rules' sizes whose least it has. */
export function parkSize(area, R = RULES) {
  let s = R.sizes[0][0];
  for (const [name, least] of R.sizes) if (area >= least) s = name;
  return s;
}

const rectOf = (b) => b.rect ?? bbox(b.poly);
const areaOf = (r) => (r[2] - r[0]) * (r[3] - r[1]);
const midOf = (r) => [(r[0] + r[2]) / 2, (r[1] + r[3]) / 2];
export function bbox(poly) {
  const xs = poly.map((q) => q[0]), zs = poly.map((q) => q[1]);
  return [Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs)];
}

/**
 * A city's further park blocks: from `free` (its residential blocks with nothing on them yet), given the parks it has
 * (`have`), its size, and how many residential blocks it has in all. The largest first (its central park), then the
 * farthest from the parks there; at most so many that the rules' keepBlocks of them keep their buildings. → [block].
 */
export function moreParkBlocks(free, have, size, residential, R = RULES) {
  const want = parkCount(size, R) - have.length;
  const most = Math.max(1, Math.floor(residential * (1 - R.count.keepBlocks)));
  const pool = free.slice().sort((a, b) => a.id - b.id);
  const centres = have.map((b) => midOf(rectOf(b)));
  const out = [];
  while (out.length < want && have.length + out.length < most && pool.length) {
    let k;
    if (R.pick.largestFirst && !out.length) k = pool.reduce((best, b, i) => (areaOf(rectOf(b)) > areaOf(rectOf(pool[best])) ? i : best), 0);
    else {
      const far = (b) => (centres.length ? Math.min(...centres.map((c) => Math.hypot(midOf(rectOf(b))[0] - c[0], midOf(rectOf(b))[1] - c[1]))) : Infinity);
      // (the farthest; one past the spacing preferred to a nearer, larger one)
      k = pool.reduce((best, b, i) => (far(b) > far(pool[best]) ? i : best), 0);
    }
    const b = pool.splice(k, 1)[0];
    out.push(b);
    centres.push(midOf(rectOf(b)));
  }
  return out;
}

/* ------------------------------------------------------------------ geometry */

/** The nearest distance from (x, z) to a polyline (closed: its last point joined to its first). */
export function lineDist(pts, x, z, closed = false) {
  let best = Infinity;
  const n = pts.length;
  for (let i = 0; i + 1 < n + (closed ? 1 : 0); i++) {
    const [ax, az] = pts[i], [bx, bz] = pts[(i + 1) % n];
    const dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz;
    const t = L2 > 0 ? Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / L2)) : 0;
    best = Math.min(best, Math.hypot(x - ax - t * dx, z - az - t * dz));
  }
  return best;
}
/** Is (x, z) inside an area grown by pad m (a rect or an ellipse, its middle c, its half sizes)? */
export function inArea(A, x, z, pad = 0) {
  const dx = x - A.c[0], dz = z - A.c[1];
  if (A.shape === 'ellipse') {
    const ax = A.half[0] + pad, az = A.half[1] + pad;
    return (dx * dx) / (ax * ax) + (dz * dz) / (az * az) <= 1;
  }
  return Math.abs(dx) <= A.half[0] + pad && Math.abs(dz) <= A.half[1] + pad;
}
/** Is a point inside a polygon? */
export function inPoly(poly, x, z) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i], [xj, zj] = poly[j];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}
/** A polyline's points every `step` m (its corners kept). */
function dense(pts, closed, step = 1) {
  const out = [];
  const n = pts.length;
  for (let i = 0; i + 1 < n + (closed ? 1 : 0); i++) {
    const [ax, az] = pts[i], [bx, bz] = pts[(i + 1) % n];
    const L = Math.hypot(bx - ax, bz - az), k = Math.max(1, Math.ceil(L / step));
    for (let j = 0; j < k; j++) out.push([ax + ((bx - ax) * j) / k, az + ((bz - az) * j) / k]);
  }
  if (!closed) out.push(pts[n - 1]);
  return out;
}
/** A scene object's rotation (degrees) that turns its +x to (dx, dz) (models/composite.js: x' = c x + s z, z' = −s x + c z). */
export const yawTo = (dx, dz) => r2(Math.atan2(-dz, dx) * DEG);

/* ------------------------------------------------------------------ a park laid out */

/**
 * A park's layout file laid on its rect (the layout's frame). seed: its own (its trees and the rest drawn from it);
 * size: its size's name (else by its area); poly: an outline its planting keeps within (an OSM park's), outer: the box
 * its planting is scattered over (the outline's); skip: the roles of areas left out (an OSM park's water: the map's own);
 * layouts: the files.
 */
export function parkPlan({ id = 'park0', rect, seed = 1, size = null, poly = null, outer = null, skip = [] }, R = RULES, layouts = PARK_LAYOUTS) {
  const [x0, z0, x1, z1] = rect;
  const W = x1 - x0, D = z1 - z0;
  const tier = size ?? parkSize(W * D, R);
  const LF = layouts[tier] ?? layouts.small ?? Object.values(layouts)[0];
  const long = W >= D;
  const A = long ? W : D, B = long ? D : W;
  // (u along the park's long side, v across it; a size along/across → x, z)
  const at = (u, v) => (long ? [x0 + u * W, z0 + v * D] : [x0 + v * W, z0 + u * D]);
  const vec = (a, b) => (long ? [a, b] : [b, a]);
  const rnd = mulberry32(((seed >>> 0) * 2654435761 + 977) >>> 0 || 1);
  const surf = (s) => R.surfaces[s] ?? s;
  const inPark = (x, z, pad = 0) => x >= x0 + pad && x <= x1 - pad && z >= z0 + pad && z <= z1 - pad && (!poly || inPoly(poly, x, z));

  // the walks
  const paths = [];
  for (const P of LF.paths ?? []) {
    let points, closed = false;
    if (P.inset != null) {
      const i = P.inset + P.width / 2;
      if (W - 2 * i < 8 || D - 2 * i < 8) continue;
      points = [[x0 + i, z0 + i], [x1 - i, z0 + i], [x1 - i, z1 - i], [x0 + i, z1 - i]];
      closed = true;
    } else points = P.points.map(([u, v]) => at(u, v));
    paths.push({ id: P.id, kind: P.kind ?? 'walk', width: P.width, surface: surf(P.surface ?? 'parkPath'), points: points.map((q) => q.map(r2)), closed });
  }
  const gates = [];
  for (const P of paths) if (!P.closed) for (const q of [P.points[0], P.points.at(-1)]) if (Math.abs(q[0] - x0) < 0.01 || Math.abs(q[0] - x1) < 0.01 || Math.abs(q[1] - z0) < 0.01 || Math.abs(q[1] - z1) < 0.01) gates.push(q.slice());
  const pathDist = (x, z, skip = null) => {
    let best = Infinity;
    for (const P of paths) if (P !== skip) best = Math.min(best, lineDist(P.points, x, z, P.closed) - P.width / 2);
    return best;
  };

  // the areas: their size the file's (at most its share of the park), shrunk until clear of the walks
  const areas = [];
  for (const Ar of LF.areas ?? []) {
    if (skip.includes(Ar.role)) continue;
    let [a, b] = Ar.m ?? [8, 8];
    if (Ar.most) (a = Math.min(a, Ar.most[0] * A)), (b = Math.min(b, Ar.most[1] * B));
    a = Math.min(a, A - 4);
    b = Math.min(b, B - 4);
    const c = at(...Ar.c);
    const area = { id: Ar.id, role: Ar.role, shape: Ar.shape ?? 'rect', c: c.map(r2), half: vec(a / 2, b / 2).map(r2), surface: surf(Ar.surface ?? 'grass'), ...(Ar.dh ? { dh: Ar.dh } : {}) };
    if (!Ar.keep) {
      const clear = (Q) => paths.every((P) => dense(P.points, P.closed).every(([x, z]) => !inArea(Q, x, z, P.width / 2 + 1))) && inPark(Q.c[0] - Q.half[0], Q.c[1] - Q.half[1], 1) && inPark(Q.c[0] + Q.half[0], Q.c[1] + Q.half[1], 1);
      let k = 0;
      while (!clear(area) && k++ < 16) area.half = area.half.map((h) => r2(h * 0.9));
      if (!clear(area) || Math.min(...area.half) < 2) continue;
    }
    areas.push(area);
  }
  const areaById = Object.fromEntries(areas.map((q) => [q.id, q]));
  const inAnyArea = (x, z, pad = 0, roles = null) => areas.some((q) => (!roles || roles.includes(q.role)) && inArea(q, x, z, pad));

  // the items
  const occ = [];
  const free = (x, z, r) => occ.every((q) => Math.hypot(q.x - x, q.z - z) >= q.r + r);
  const benches = [], lamps = [], bins = [], objects = [], trees = [];
  const pick = (L) => L[Math.floor(rnd() * L.length) % L.length];
  const span = (v, d) => (Array.isArray(v) ? v[0] + rnd() * (v[1] - v[0]) : v ?? d);
  const tree = (I, x, z) => {
    trees.push({ species: pick(I.species ?? ['oak']), x: r2(x), z: r2(z), height: r2(span(I.height, 9)), crown: r2(span(I.crown, 3)), seed: 1 + Math.floor(rnd() * 900) });
    occ.push({ x, z, r: (I.gap ?? 5) / 2 });
  };
  const object = (I, x, z, rotation) => {
    objects.push({ object: I.object, role: I.role, x: r2(x), z: r2(z), rotation: r2(rotation) });
    occ.push({ x, z, r: I.r ?? 1 });
  };
  const areaPoint = (Q, a, b) => {
    // (a, b in −0.5 .. 0.5 of the area's long and short sizes; the area's long side the park's)
    const [la, lb] = long ? [Q.half[0] * 2, Q.half[1] * 2] : [Q.half[1] * 2, Q.half[0] * 2];
    const [dx, dz] = vec(a * la, b * lb);
    return [Q.c[0] + dx, Q.c[1] + dz];
  };
  for (const I of LF.items ?? []) {
    if (I.along) {
      for (const pid of I.along) {
        const P = paths.find((q) => q.id === pid);
        if (!P) continue;
        const n = P.points.length;
        let s0 = 0;
        for (let i = 0; i + 1 < n + (P.closed ? 1 : 0); i++) {
          const [ax, az] = P.points[i], [bx, bz] = P.points[(i + 1) % n];
          const L = Math.hypot(bx - ax, bz - az);
          if (L < 1e-6) continue;
          const ux = (bx - ax) / L, uz = (bz - az) / L;
          // (the stations along the walk from its start, every `every` m, the first at `start`)
          const st = I.start ?? 0;
          for (let S = st + Math.max(0, Math.ceil((s0 - st) / I.every)) * I.every; S < s0 + L; S += I.every) {
            const s = S - s0;
            for (const side of I.sides ?? [1]) {
              const nx = -uz * side, nz = ux * side;
              const o = P.width / 2 + (I.off ?? 0.8);
              const x = ax + ux * s + nx * o, z = az + uz * s + nz * o;
              const r = I.role === 'bench' ? 1 : 0.4;
              if (!inPark(x, z, 0.5)) continue;
              if (lineDist(P.points, x, z, P.closed) < o - 0.05) continue; // (round a corner of its own walk)
              if (pathDist(x, z, P) < (I.clear ?? 2)) continue;
              if (inAnyArea(x, z, 0.6, ['pond', 'lake', 'pitch', 'court', 'playground', 'plaza'])) continue;
              if (!free(x, z, r)) continue;
              occ.push({ x, z, r });
              if (I.role === 'bench') benches.push({ x: r2(x), z: r2(z), facing: [r2(-nx), r2(-nz)], path: P.id });
              else if (I.role === 'lamp') lamps.push({ x: r2(x), z: r2(z), side: [r2(nx), r2(nz)] });
              else if (I.role === 'bin') bins.push({ x: r2(x), z: r2(z), side: [r2(nx), r2(nz)] });
              else if (I.object) object(I, x, z, yawTo(-nx, -nz));
            }
          }
          s0 += L;
        }
      }
    } else if (I.on) {
      const Q = areaById[I.on];
      if (!Q) continue;
      const [x, z] = areaPoint(Q, ...(I.at ?? [0, 0]));
      const f = I.face ? vec(...I.face) : [1, 0];
      object(I, x, z, yawTo(f[0], f[1]));
    } else if (I.beside) {
      const Q = areaById[I.beside];
      if (!Q) continue;
      let left = I.n ?? 1;
      for (let k = 0; k < 12 && left > 0; k++) {
        const a = (k * 2 * Math.PI) / 12 + 0.3;
        const x = Q.c[0] + Math.cos(a) * (Q.half[0] + I.out), z = Q.c[1] + Math.sin(a) * (Q.half[1] + I.out);
        const r = I.r ?? 1.3;
        if (!inPark(x, z, r) || pathDist(x, z) < r + 0.5 || inAnyArea(x, z, r) || !free(x, z, r)) continue;
        object(I, x, z, r2(rnd() * 360));
        left--;
      }
    } else if (I.near) {
      const Q = I.near === 'cross' ? null : areaById[I.near];
      const c = Q ? Q.c : midOf(rect);
      const hx = Q ? Q.half[0] : 0, hz = Q ? Q.half[1] : 0;
      for (const [sx, sz] of [[1, 1], [-1, 1], [-1, -1], [1, -1]]) {
        const x = c[0] + sx * (hx + I.out), z = c[1] + sz * (hz + I.out);
        const r = I.r ?? 1;
        if (!inPark(x, z, r) || pathDist(x, z) < r + 0.3 || inAnyArea(x, z, r, ['pond', 'lake', 'pitch', 'court', 'playground']) || !free(x, z, r)) continue;
        object(I, x, z, 0);
      }
    } else if (I.ring) {
      const Q = areaById[I.ring];
      if (!Q) continue;
      const ax = Q.half[0] + I.out, az = Q.half[1] + I.out;
      const per = Math.PI * (3 * (ax + az) - Math.sqrt((3 * ax + az) * (ax + 3 * az)));
      const n = Math.max(3, Math.floor(per / I.every));
      const a0 = rnd() * Math.PI * 2;
      for (let k = 0; k < n; k++) {
        const a = a0 + (k * 2 * Math.PI) / n;
        const x = Q.c[0] + Math.cos(a) * ax, z = Q.c[1] + Math.sin(a) * az;
        if (!inPark(x, z, 1) || pathDist(x, z) < 2 || areas.some((q) => q !== Q && inArea(q, x, z, 1.5)) || !free(x, z, 1)) continue;
        if (I.role === 'tree') tree(I, x, z);
        else if (I.object) object(I, x, z, r2(rnd() * 360));
      }
    } else if (I.scatter) {
      const [ox0, oz0, ox1, oz1] = outer ?? rect;
      const n = Math.round(((I.perHa ?? 50) * (ox1 - ox0) * (oz1 - oz0)) / 10000);
      const band = I.scatter === 'edge' ? I.band ?? 2.5 : Infinity;
      let placed = 0;
      for (let k = 0; k < n * 15 && placed < n; k++) {
        const x = ox0 + 0.8 + rnd() * (ox1 - ox0 - 1.6), z = oz0 + 0.8 + rnd() * (oz1 - oz0 - 1.6);
        const edge = Math.min(x - ox0, ox1 - x, z - oz0, oz1 - z);
        if (edge > band) continue;
        if (poly ? !inPoly(poly, x, z) : !inPark(x, z, 0.8)) continue;
        if (pathDist(x, z) < (I.clear ?? 2)) continue;
        if (inAnyArea(x, z, I.clear ?? 2)) continue;
        const r = I.role === 'tree' ? (I.gap ?? 6) / 2 : I.r ?? 0.8;
        if (!free(x, z, r)) continue;
        if (I.role === 'tree') tree(I, x, z);
        else {
          object({ ...I, r: Math.max(r, (I.gap ?? 2) / 2) }, x, z, r2(rnd() * 360));
        }
        placed++;
      }
    }
  }

  // the rounds walked and run, the play areas, the water
  const loopOf = (L) => {
    const P = L && paths.find((q) => q.id === L.path);
    return P ? { path: P.id, points: P.points.map((q) => q.slice()), closed: L.closed ?? P.closed } : null;
  };
  const loops = { stroll: loopOf(LF.loops?.stroll), jog: loopOf(LF.loops?.jog) };
  if (!loops.stroll && paths.length) loops.stroll = { path: paths[0].id, points: paths[0].points.map((q) => q.slice()), closed: paths[0].closed };
  const play = areas.filter((q) => ['pitch', 'court', 'playground'].includes(q.role)).map(({ id, role, c, half }) => ({ id, role, c, half }));
  const water = areas.filter((q) => q.role === 'pond' || q.role === 'lake').map(({ id, role, c, half }) => ({ id, role, c, half }));
  return {
    id,
    size: tier,
    layout: LF.id,
    rect: rect.map(r2),
    centre: midOf(rect).map(r2),
    long,
    paths,
    gates,
    areas,
    benches,
    lamps,
    bins,
    objects,
    trees,
    loops,
    play,
    water,
    life: { sit: 1, stroll: 1, jog: 0, play: 0, pond: 0, ...LF.life },
  };
}

/** A plan's scene objects (the layout's frame; y the city's level): its library objects, its trees. */
export function parkObjects(plan, y = 0) {
  const out = [];
  for (const o of plan.objects) out.push({ type: 'imported', params: { id: o.object }, x: o.x, z: o.z, y, rotation: o.rotation, name: `Park ${plan.id}: ${o.role}`, park: plan.id });
  for (const t of plan.trees) out.push({ type: 'tree', params: { species: t.species, height: t.height, crownRadius: t.crown, seed: t.seed, varied: 1 }, x: t.x, z: t.z, y });
  return out;
}

/** What a plan paints on the ground, in order (its lawn, its areas, its walks, its squares over them). */
export function parkGround(plan, lawn = RULES.surfaces.grass) {
  const ops = [{ shape: 'rect', rect: plan.rect, surface: lawn }];
  // (a rect area its rect too, [x0, z0, x1, z1], as the lawn's: the bake paints rects by it, cityBake.js; a medium or a large
  // park's pitches and courts had none and the bake stopped on them, WP-PARKS2)
  const area = (q) => ({ shape: q.shape, c: q.c, half: q.half, ...(q.shape === 'rect' ? { rect: [r2(q.c[0] - q.half[0]), r2(q.c[1] - q.half[1]), r2(q.c[0] + q.half[0]), r2(q.c[1] + q.half[1])] } : {}), surface: q.surface, ...(q.dh ? { dh: q.dh } : {}) });
  for (const q of plan.areas) if (q.role !== 'plaza' && q.role !== 'lawn') ops.push(area(q));
  for (const P of plan.paths) ops.push({ shape: 'line', points: P.points, closed: P.closed, width: P.width, surface: P.surface });
  for (const q of plan.areas) if (q.role === 'plaza') ops.push(area(q));
  return ops;
}

/**
 * An OpenStreetMap park's outline (a polygon, metres) → the rect its layout is laid on: its bounding box shrunk about
 * its middle (by the rules' shrinkStep) until its corners are inside the outline. null: none fits (too thin).
 */
export function parkInPolygon(poly, R = RULES) {
  const B = bbox(poly);
  const c = midOf(B);
  let hx = (B[2] - B[0]) / 2, hz = (B[3] - B[1]) / 2;
  for (let k = 0; k < 60; k++) {
    const r = [c[0] - hx, c[1] - hz, c[0] + hx, c[1] + hz];
    if ([[r[0], r[1]], [r[2], r[1]], [r[2], r[3]], [r[0], r[3]]].every(([x, z]) => inPoly(poly, x, z))) return hx > 6 && hz > 6 ? { rect: r.map(r2), outer: B.map(r2) } : null;
    hx *= R.osm.shrinkStep;
    hz *= R.osm.shrinkStep;
  }
  return null;
}
