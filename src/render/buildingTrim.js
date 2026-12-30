import * as THREE from 'three';
import RULES from '../files/rules/buildingTrim.json' with { type: 'json' };
import { MAT, MATERIALS } from '../sim/materials.js';
import { F_HIDDEN } from '../sim/world.js';
import { WATER_UNIFORMS } from './waterSurface.js';
import { mat, matUnique } from './materials.js';
import { patchShader } from './shaderPatch.js';
import { cullDynamic } from './culling.js';
import { boxPiece, seamStrips, mergeStrips, EDGE_RULES } from '../objects/edgeDecals.js';
import { EdgeDecals } from './edgeDecals.js';

/**
 * The buildings' trim and the rooms behind their windows (FEAT-345, AAA A13; docs/engine/world/models.md#trim-and-windows;
 * numbers in src/files/rules/buildingTrim.json). The voxel buildings (the house generator's, the city's, the village's:
 * models/buildingFile.js) lose what is thinner than a voxel: a window is a hole with glass in it, a roof ends in a stair
 * of tiles. Read from the world's voxels by rule, so every building has them alike:
 *
 *   findPanes(world, rules)   the windows: flat runs of glass in a wall, their outside the side open to the sky
 *   findEaves(world, rules)   the roofs' lower edges: a roof voxel over air, open out and down
 *   trimBoxes(panes, h, rules) the boxes (sill, the frame's four members, a lintel on masonry) of each window, on the
 *                             wall's face, in the world's metres
 *   findGutters(world, eaves)  the gutters along the eaves' straight runs, a downpipe down the wall at their ends
 *   findQuoins(world)         the stone blocks on the masonry walls' outside corners
 *   streetOf(world, ...)      the street before a window (its ground, the facing building): the glass's box projection
 *   BuildingTrim              draws them: two instanced draws in the library's stone and paint (tinted by the wall's
 *                             material) and, on high and up, the rooms: one instanced quad a window just inside the glass,
 *                             the library's plaster with a named patch ('trim:interior'): a box room drawn by the eye's
 *                             ray through it (interior mapping, van Dongen 2008), on the window's glass cells only
 *                             (paneRects), lit as by day through the window (WP-ROOMS: the sky's and street's light and
 *                             the sun on its outside, render/probeGI.js through three's lights chunks, over a floor of
 *                             the sky's colour), a lamp in some by night
 *
 *   paneSeams(panes)          the seam decals where the trim meets the wall and its members meet each other (FEAT-366:
 *                             objects/edgeDecals.js seamStrips; drawn with the edge decals' tier, faded by distance)
 *
 * Built when the world is set and again when its shape changed (geomVersion, at most every rebuildS s).
 */
export const TRIM_RULES = RULES;
const TIERS = Object.fromEntries(Object.entries(RULES.tiers).filter(([k]) => k !== '_'));
export const TRIM_TIERS = TIERS;

const idsOf = (names) => new Set(names.map((n) => MAT[n]).filter((v) => v > 0));

/**
 * The windows of a world: [{ axis 'x'|'z' (the wall's normal), s (±1: the outside), plane (m: the glass's middle along
 * the axis), inner, outer (m: the glass's inside and outside faces), face (m: the wall's outside face), u0, u1 (m along the wall), v0, v1
 * (m up), wall (the wall's material name) }].
 */
export function findPanes(world, rules = RULES) {
  const R = rules.panes, { nx, ny, nz, h, mat } = world;
  // (hidden glass is drawn by its own object: none, but a placed window's (sim/windows.js), marked sim: no frame of ours)
  const flags = world.flags, owners = world.owner, simOwners = new Set((world.windows ?? []).map((W) => W.owner));
  const glass = MAT.glass;
  const seen = new Set(); // (the glass voxels visited: few, the world may be tens of millions)
  const out = [];
  const list = world.listDirty || !world.solids ? null : world.solids.subarray(0, world.solidCount);
  const at = (x, y, z) => (x >= 0 && y >= 0 && z >= 0 && x < nx && y < ny && z < nz ? mat[x + nx * (y + ny * z)] : 0);
  const skyOpen = (x, y, z) => {
    if (x < 0 || z < 0 || x >= nx || z >= nz) return true;
    for (let yy = Math.max(0, y); yy < ny; yy++) if (mat[x + nx * (yy + ny * z)]) return false;
    return true;
  };
  const stack = [], cells = [];
  const visit = (i0) => {
    stack.length = 0;
    cells.length = 0;
    stack.push(i0);
    seen.add(i0);
    let n = 0, x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -1, y1 = -1, z1 = -1;
    while (stack.length) {
      const i = stack.pop();
      n++;
      if (n <= R.maxVoxels) cells.push(i);
      const x = i % nx, y = Math.floor(i / nx) % ny, z = Math.floor(i / (nx * ny));
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
      if (z < z0) z0 = z;
      if (z > z1) z1 = z;
      if (n > R.maxVoxels) continue;
      for (const [dx, dy, dz] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) {
        const X = x + dx, Y = y + dy, Z = z + dz;
        if (X < 0 || Y < 0 || Z < 0 || X >= nx || Y >= ny || Z >= nz) continue;
        const j = X + nx * (Y + ny * Z);
        if (seen.has(j) || mat[j] !== glass) continue;
        seen.add(j);
        stack.push(j);
      }
    }
    return { n, x0, y0, z0, x1, y1, z1 };
  };
  const consider = (i) => {
    if (mat[i] !== glass || seen.has(i) || out.length >= R.maxPanes) return;
    const c = visit(i);
    if (c.n > R.maxVoxels) return;
    const sim = !!(flags && flags[i] & F_HIDDEN);
    if (sim && !(owners && simOwners.has(owners[i]))) return;
    const ex = c.x1 - c.x0 + 1, ey = c.y1 - c.y0 + 1, ez = c.z1 - c.z0 + 1;
    // (one or two voxels thick across x or z; not a skylight)
    const axis = ex <= 2 && ez > 2 ? 'x' : ez <= 2 && ex > 2 ? 'z' : null;
    if (!axis) return;
    const W = (axis === 'x' ? ez : ex) * h, H = ey * h;
    if (W < R.minM || H < R.minM || W > R.maxW || H > R.maxH) return;
    if (c.n / (ex * ey * ez) < R.fill) return;
    // the outside: the side open to the sky probeOut off the glass (at its middle, half way up), the other roofed
    const k = Math.max(2, Math.ceil(R.probeOut / h));
    const ym = Math.floor((c.y0 + c.y1) / 2);
    const um = axis === 'x' ? Math.floor((c.z0 + c.z1) / 2) : Math.floor((c.x0 + c.x1) / 2);
    const lo = axis === 'x' ? c.x0 : c.z0, hi = axis === 'x' ? c.x1 : c.z1;
    const cell = (a, u, y) => (axis === 'x' ? [a, y, u] : [u, y, a]);
    const openP = skyOpen(...cell(hi + k, um, ym)), openN = skyOpen(...cell(lo - k, um, ym));
    if (openP === openN) return;
    const s = openP ? 1 : -1;
    // the wall's face: from the glass out along the jamb beside it (half way up) to the air
    const u0v = axis === 'x' ? c.z0 : c.x0, u1v = axis === 'x' ? c.z1 : c.x1;
    let a = s > 0 ? hi : lo, steps = 0;
    const jamb = u0v - 1;
    const wallId = at(...cell(a, jamb, ym)) || at(...cell(a, u1v + 1, ym)) || at(...cell(a, um, c.y0 - 1));
    while (steps < k && at(...cell(a + s, jamb, ym)) && at(...cell(a + s, jamb, ym)) !== glass) {
      a += s;
      steps++;
    }
    const outerVox = s > 0 ? hi : lo;
    const face = (s > 0 ? a + 1 : a) * h;
    const glassOuter = (s > 0 ? outerVox + 1 : outerVox) * h;
    const inner = (s > 0 ? lo : hi + 1) * h;
    // (WP-ROOMS: which cells of its box, seen along the axis, are glass; its rooms drawn on those only, not on the wall
    // round an L or a band's joins that the box takes in)
    const nu = u1v - u0v + 1, mask = new Uint8Array(nu * ey);
    for (const i of cells) {
      const x = i % nx, y = Math.floor(i / nx) % ny, z = Math.floor(i / (nx * ny));
      mask[(y - c.y0) * nu + ((axis === 'x' ? z : x) - u0v)] = 1;
    }
    const rects = paneRects(mask, nu, ey).map((r) => ({ u0: (u0v + r.u0) * h, u1: (u0v + r.u1) * h, v0: (c.y0 + r.v0) * h, v1: (c.y0 + r.v1) * h }));
    out.push({
      axis, s,
      plane: (((axis === 'x' ? c.x0 + c.x1 : c.z0 + c.z1) + 1) / 2) * h,
      inner, outer: glassOuter, face,
      u0: u0v * h, u1: (u1v + 1) * h, v0: c.y0 * h, v1: (c.y1 + 1) * h,
      wall: MATERIALS[wallId]?.name ?? null,
      sim,
      rects,
    });
  };
  if (list) for (let k = 0; k < list.length; k++) consider(list[k]);
  else for (let i = 0; i < world.N; i++) if (mat[i] === glass) consider(i);
  return out;
}

/**
 * A window's glass cells as rectangles (WP-ROOMS): mask (nu × nv, row v by row, 1 where glass) cut into runs along u in
 * each row, a run merged up into the one under it of the same span. → [{ u0, u1, v0, v1 }] in cells (u1, v1 past the
 * end); together they cover the mask's ones and nothing else. A full mask: one, the whole box.
 */
export function paneRects(mask, nu, nv) {
  const out = [], open = new Map();
  for (let v = 0; v < nv; v++) {
    const next = new Map();
    for (let u = 0; u < nu; ) {
      if (!mask[v * nu + u]) {
        u++;
        continue;
      }
      let e = u;
      while (e < nu && mask[v * nu + e]) e++;
      const k = u * (nu + 1) + e, r = open.get(k);
      if (r) (r.v1 = v + 1), open.delete(k), next.set(k, r);
      else {
        const nr = { u0: u, u1: e, v0: v, v1: v + 1 };
        out.push(nr);
        next.set(k, nr);
      }
      u = e;
    }
    open.clear();
    for (const [k, r] of next) open.set(k, r);
  }
  return out;
}

/** The roofs' lower edges: [{ x, y, z (the voxel), dx, dz (the way out) }], at most rules.eaves.max. */
export function findEaves(world, rules = RULES) {
  const E = rules.eaves, roof = idsOf(E.materials), { nx, ny, nz, mat } = world;
  const out = [];
  const air = (x, y, z) => x < 0 || z < 0 || x >= nx || z >= nz || y < 0 || y >= ny || !mat[x + nx * (y + ny * z)];
  const scan = (i) => {
    if (!roof.has(mat[i]) || out.length >= E.max) return;
    const x = i % nx, y = Math.floor(i / nx) % ny, z = Math.floor(i / (nx * ny));
    if (y < 2 || !air(x, y - 1, z) || !air(x, y - 2, z)) return;
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]])
      if (air(x + dx, y, z + dz) && air(x + dx, y - 1, z + dz) && air(x + dx, y - 2, z + dz)) out.push({ x, y, z, dx, dz });
  };
  const list = world.listDirty || !world.solids ? null : world.solids.subarray(0, world.solidCount);
  if (list) for (let k = 0; k < list.length; k++) scan(list[k]);
  else for (let i = 0; i < world.N; i++) if (mat[i]) scan(i);
  return out;
}

/**
 * The gutters and their downpipes (WP-TRIM2): the eaves (findEaves) in straight runs, one height and one way out along
 * a line of voxels, at least rules.gutters.minRun m (a verge's steps are short); a gutter hung on each run's fascia; a
 * downpipe at its end (both ends past bothOver m) down the wall found within reach m in under the eave, to the ground.
 * → { gutters: [box], pipes: [box] } (box: { kind, c, s }, world m).
 */
export function findGutters(world, eaves, rules = RULES) {
  const G = rules.gutters, P = rules.downpipes, [, ft] = rules.eaves.fascia;
  const { nx, ny, nz, h, mat } = world;
  const solid = (x, y, z) => x >= 0 && y >= 0 && z >= 0 && x < nx && y < ny && z < nz && mat[x + nx * (y + ny * z)] > 0;
  const runs = new Map();
  for (const e of eaves) {
    const k = `${e.y},${e.dx},${e.dz},${e.dx ? e.x : e.z}`;
    let r = runs.get(k);
    if (!r) runs.set(k, (r = []));
    r.push(e.dx ? e.z : e.x);
  }
  const gutters = [], pipes = [];
  for (const [k, list] of runs) {
    const [y, dx, dz, line] = k.split(',').map(Number);
    list.sort((a, b) => a - b);
    for (let i = 0; i < list.length; ) {
      let j = i;
      while (j + 1 < list.length && list[j + 1] === list[j] + 1) j++;
      const a0 = list[i], a1 = list[j];
      i = j + 1;
      const L = (a1 - a0 + 1) * h;
      if (L < G.minRun) continue;
      const d = dx || dz;
      // (in the run's frame: n out from the edge's face, a along it; back to x, z)
      const edge = (line + (d > 0 ? 1 : 0)) * h;
      const xz = (n, a, sn, sa) => (dx ? { c: [n, 0, a], s: [sn, 0, sa] } : { c: [a, 0, n], s: [sa, 0, sn] });
      const top = (y + 1) * h - G.drop, gc = edge + d * (ft + G.width / 2);
      const gb = xz(gc, ((a0 + a1 + 1) / 2) * h, G.width, L);
      gb.c[1] = top - G.height / 2;
      gb.s[1] = G.height;
      gutters.push({ kind: 'gutter', ...gb });
      const ends = L > P.bothOver ? [0, 1] : [(a0 + y + line) % 2];
      for (const end of ends) {
        const aE = end ? (a1 + 1) * h - P.inset : a0 * h + P.inset, av = Math.floor(aE / h);
        // the wall under the eave: in from the edge's voxel, two under the roof
        let wv = null;
        for (let st = 1; st <= Math.ceil(P.reach / h); st++) {
          const n = line - d * st, yy = y - 2;
          if (dx ? solid(n, yy, av) : solid(av, yy, n)) {
            wv = n;
            break;
          }
        }
        if (wv === null) continue;
        const face = (wv + (d > 0 ? 1 : 0)) * h;
        let g = null;
        for (let yy = y - 2; yy >= 0; yy--) if (dx ? solid(wv + d, yy, av) : solid(av, yy, wv + d)) {
          g = (yy + 1) * h;
          break;
        }
        const bottom = top - G.height;
        g ??= 0;
        if (bottom - P.size - g < P.minLength) continue;
        const pc = face + d * (P.off + P.size / 2);
        const pipe = xz(pc, aE, P.size, P.size);
        pipe.c[1] = (g + bottom - P.size) / 2;
        pipe.s[1] = bottom - P.size - g;
        pipes.push({ kind: 'pipe', ...pipe });
        // the neck: out from the pipe's top to under the gutter
        const n0 = Math.min(pc, gc) - P.size / 2, n1 = Math.max(pc, gc) + P.size / 2;
        const neck = xz((n0 + n1) / 2, aE, n1 - n0, P.size);
        neck.c[1] = bottom - P.size / 2;
        neck.s[1] = P.size;
        pipes.push({ kind: 'neck', ...neck });
      }
    }
  }
  return { gutters, pipes };
}

/**
 * The quoins (WP-TRIM2): the masonry walls' outside corners (a wall voxel of rules.quoins.walls with air out on two sides
 * and between them, its column of them at least minH m high, the sky open out past it), stone blocks a course high up
 * them, alternately long and short along each face. → [{ kind 'quoin', wall, c, s }] (world m), at most max.
 */
export function findQuoins(world, rules = RULES) {
  const Q = rules.quoins, walls = idsOf(Q.walls), { nx, ny, nz, h, mat } = world;
  const air = (x, y, z) => x < 0 || z < 0 || x >= nx || z >= nz || !mat[x + nx * (y + ny * z)];
  const corners = new Map();
  const scan = (i) => {
    if (!walls.has(mat[i])) return;
    const x = i % nx, y = Math.floor(i / nx) % ny, z = Math.floor(i / (nx * ny));
    for (const dx of [-1, 1]) for (const dz of [-1, 1]) {
      if (!air(x + dx, y, z) || !air(x, y, z + dz) || !air(x + dx, y, z + dz)) continue;
      const k = x + nx * z + nx * nz * ((dx > 0 ? 1 : 0) + (dz > 0 ? 2 : 0));
      let c = corners.get(k);
      if (!c) corners.set(k, (c = { x, z, dx, dz, m: mat[i], ys: [] }));
      c.ys.push(y);
    }
  };
  const list = world.listDirty || !world.solids ? null : world.solids.subarray(0, world.solidCount);
  if (list) for (let k = 0; k < list.length; k++) scan(list[k]);
  else for (let i = 0; i < world.N; i++) if (mat[i]) scan(i);
  const out = [], k0 = Math.max(2, Math.ceil(rules.panes.probeOut / h));
  const skyOpen = (x, y, z) => {
    if (x < 0 || z < 0 || x >= nx || z >= nz) return true;
    for (let yy = Math.max(0, y); yy < ny; yy++) if (mat[x + nx * (yy + ny * z)]) return false;
    return true;
  };
  for (const c of corners.values()) {
    c.ys.sort((a, b) => a - b);
    for (let i = 0; i < c.ys.length; ) {
      let j = i;
      while (j + 1 < c.ys.length && c.ys[j + 1] === c.ys[j] + 1) j++;
      const y0 = c.ys[i] * h, y1 = (c.ys[j] + 1) * h, yTop = c.ys[j];
      i = j + 1;
      if (y1 - y0 < Q.minH || !skyOpen(c.x + c.dx * k0, yTop, c.z + c.dz * k0)) continue;
      const X = (c.x + (c.dx > 0 ? 1 : 0)) * h, Z = (c.z + (c.dz > 0 ? 1 : 0)) * h, wall = MATERIALS[c.m]?.name ?? null;
      const n = Math.floor((y1 - y0) / Q.course);
      for (let q = 0; q < n && out.length < Q.max; q++) {
        const lx = q % 2 ? Q.short : Q.long, lz = q % 2 ? Q.long : Q.short;
        const xa = X - c.dx * lx, xb = X + c.dx * Q.project, za = Z - c.dz * lz, zb = Z + c.dz * Q.project;
        out.push({
          kind: 'quoin', wall,
          c: [(xa + xb) / 2, y0 + (q + 0.5) * Q.course, (za + zb) / 2],
          s: [Math.abs(xb - xa), Q.course - Q.gap, Math.abs(zb - za)],
        });
      }
    }
  }
  return out;
}

/**
 * The street before a window, for its glass's box projection (WP-TRIM2): from (x, y, z) (m, on the wall's face) out
 * along (ox, oz): the ground under it (m), the facing building (depth m to it, negative maxDepth when none) and that
 * building's top (m).
 */
export function streetOf(world, x, y, z, ox, oz, rules = RULES) {
  const R = rules.reflect, { nx, ny, nz, h, mat } = world;
  const solid = (X, Y, Z) => X >= 0 && Y >= 0 && Z >= 0 && X < nx && Y < ny && Z < nz && mat[X + nx * (Y + ny * Z)] > 0;
  const vy = Math.floor(y / h), k0 = Math.max(2, Math.ceil(rules.panes.probeOut / h));
  const at = (st) => [Math.floor(x / h + ox * st), Math.floor(z / h + oz * st)];
  let ground = 0;
  const [gx, gz] = at(k0);
  for (let yy = vy; yy >= 0; yy--) if (solid(gx, yy, gz)) {
    ground = (yy + 1) * h;
    break;
  }
  let depth = -R.maxDepth, top = ground;
  for (let st = k0; st * h <= R.maxDepth; st++) {
    const [X, Z] = at(st);
    if (X < 0 || Z < 0 || X >= nx || Z >= nz) break;
    if (!solid(X, vy, Z)) continue;
    depth = st * h;
    let yy = vy;
    while (yy + 1 < ny && solid(X, yy + 1, Z)) yy++;
    top = (yy + 1) * h;
    break;
  }
  return { ground, depth, top };
}

/**
 * The trim's boxes of the windows (world metres): [{ kind 'sill'|'frame'|'lintel', c [x, y, z] its centre, s [x, y, z]
 * its size, wall }].
 */
export function trimBoxes(panes, rules = RULES) {
  const S = rules.sill, F = rules.frame, L = rules.lintel, masonry = new Set(L.walls);
  const out = [];
  for (const p of panes) {
    const W = p.u1 - p.u0, um = (p.u0 + p.u1) / 2;
    // (a box given along the wall (u), up (v) and out from the face (n0 .. n1, m outward of it))
    const box = (kind, u, v, du, dv, n0, n1) => {
      const a0 = p.face + p.s * n0, a1 = p.face + p.s * n1, ac = (a0 + a1) / 2, da = Math.abs(a1 - a0);
      out.push({ kind, wall: p.wall, c: p.axis === 'x' ? [ac, v, u] : [u, v, ac], s: p.axis === 'x' ? [da, dv, du] : [du, dv, da] });
    };
    // the sill: under the opening, from the glass out past the face
    box('sill', um, p.v0 - S.thick / 2, W + 2 * S.ext, S.thick, -Math.abs(p.face - p.outer), S.project);
    // the frame round the opening on the face: two jambs, a head (the sill is its foot)
    const fw = F.width;
    if (!p.sim) for (const sd of [-1, 1]) box('frame', um + sd * (W / 2 + fw / 2), (p.v0 + p.v1) / 2, fw, p.v1 - p.v0, 0, F.project);
    if (!p.sim) box('frame', um, p.v1 + fw / 2, W + 2 * fw, fw, 0, F.project);
    if (masonry.has(p.wall)) box('lintel', um, p.v1 + fw + L.height / 2, W + 2 * L.ext, L.height, 0, L.project);
  }
  return out;
}

/**
 * The seams of each window's trim (FEAT-366): its boxes and the wall's face round the opening (four boxes, margin m past
 * the trim, the opening left open: no seam over the glass) as pieces; a grime line where a frame or a lintel stands on
 * the wall, a joint line where a jamb meets the head. → strips merged (objects/edgeDecals.js), or null.
 */
export function paneSeams(panes, rules = RULES, E = EDGE_RULES.seam) {
  const F = rules.frame, L = rules.lintel, S = rules.sill, M = E.margin, masonry = new Set(L.walls);
  // (a window's seams made once for its kind (its wall's axis and side, size, masonry or not, its glass's depth) at the
  // origin, then moved to each window of that kind: a city's windows are few kinds)
  const kinds = new Map();
  const r3 = (v) => Math.round(v * 1000) / 1000;
  const list = [];
  for (const p of panes) {
    const W = p.u1 - p.u0, H = p.v1 - p.v0, mas = masonry.has(p.wall);
    const key = [p.axis, p.s, r3(W), r3(H), mas, r3(p.face - p.outer), r3(p.face - p.inner), !!p.sim].join(',');
    let K = kinds.get(key);
    if (K === undefined) {
      const q = { ...p, u0: 0, u1: W, v0: 0, v1: H, face: 0, outer: p.outer - p.face, inner: p.inner - p.face, plane: p.plane - p.face };
      const boxes = trimBoxes([q], rules).filter((b) => b.kind !== 'sill');
      const pieces = boxes.map((b) => boxPiece(b.c.map((v, k) => v - b.s[k] / 2), b.c.map((v, k) => v + b.s[k] / 2)));
      // the wall's face round the opening: a box from the face 0.1 m into the wall, given along it (u), up (v)
      const top = H + F.width + (mas ? L.height : 0) + M, bot = -S.thick - M;
      const U0 = -F.width - M, U1 = W + F.width + M;
      const a0 = 0, a1 = -q.s * 0.1;
      const wall = (u0, u1, v0, v1) => {
        const lo = [Math.min(a0, a1), v0, u0], hi = [Math.max(a0, a1), v1, u1];
        const pc = q.axis === 'x' ? boxPiece(lo, hi) : boxPiece([lo[2], lo[1], lo[0]], [hi[2], hi[1], hi[0]]);
        pc.group = 'wall';
        return pc;
      };
      pieces.push(wall(U0, 0, bot, top), wall(W, U1, bot, top), wall(0, W, bot, 0), wall(0, W, H, top));
      K = seamStrips(pieces);
      kinds.set(key, K);
    }
    if (!K) continue;
    // moved to this window (its wall's face, along it, up), its atlas shifted by its place (not all alike)
    const off = p.axis === 'x' ? [p.face, p.v0, p.u0] : [p.u0, p.v0, p.face];
    const pos = K.pos.slice(), uv = K.uv.slice();
    for (let i = 0; i < pos.length; i += 3) (pos[i] += off[0]), (pos[i + 1] += off[1]), (pos[i + 2] += off[2]);
    const du = Math.round(((Math.sin(p.u0 * 12.9898 + p.v0 * 78.233 + p.face * 37.719) * 43758.5453) % 1) * 8) / 4;
    for (let i = 0; i < uv.length; i += 2) uv[i] += du;
    list.push({ ...K, pos, uv });
  }
  return mergeStrips(list);
}

/**
 * The rooms' quads of the windows (WP-ROOMS): a window per rectangle of its glass cells (paneRects), the window's other
 * fields kept; a window without rects (made by hand) its whole box.
 */
export function roomCells(panes) {
  const out = [];
  for (const p of panes) for (const r of p.rects ?? [p]) out.push({ ...p, u0: r.u0, u1: r.u1, v0: r.v0, v1: r.v1 });
  return out;
}

const hex = (s) => new THREE.Color(s ?? '#ffffff');
const colourOf = (wall, k) => hex((RULES.colours[wall] ?? RULES.colours._default)[k]);

// a seeded random 0..1 from a window's place (the same room each time)
const rand = (a, b, c, k = 0) => {
  let h = Math.imul(Math.round(a * 97) ^ Math.imul(Math.round(b * 131), 2654435761) ^ Math.imul(Math.round(c * 61) + k, 40503), 2246822519);
  h ^= h >>> 15;
  h = Math.imul(h, 3266489917);
  h ^= h >>> 13;
  return (h >>> 0) / 4294967296;
};

/**
 * The glass's reflection box-projected (WP-TRIM2), shared by the rooms' patch and the placed windows' glass
 * (render/windows.js): P the glass's point, R the reflected ray, n the window's outward normal, c its middle (world m);
 * the street before it a box from the ground g up, out D m to the facing building (D < 0: none, |D| the box) whose top
 * is top; the probe's eye in the box's middle eye m over the ground. trimEnv samples the sky's environment map
 * (scene.environment: three's PMREM cube) that way, or the sky's colour without one.
 */
export const BOX_REFLECT_GLSL = `
vec3 trimBoxDir( vec3 P, vec3 R, vec3 n, vec3 c, vec4 st, float eye, out float onFacade ) {
  float Dp = abs( st.y );
  float tO = ( Dp - dot( P - c, n ) ) / max( dot( R, n ), 1e-4 );
  float tF = R.y < -1e-4 ? ( st.x - P.y ) / R.y : 1e9;
  float t = max( min( tO, tF ), 0.0 );
  vec3 hit = P + R * t;
  onFacade = st.y > 0.0 && tO < tF && hit.y < st.z ? 1.0 : 0.0;
  // (over the facing building's top, or no building: the sky, far)
  if ( tO < tF && onFacade < 0.5 ) return R;
  vec3 C = c + n * ( Dp * 0.5 );
  C.y = st.x + eye;
  return normalize( hit - C );
}
vec3 trimEnv( vec3 dir, float rough, vec3 sky ) {
#ifdef ENVMAP_TYPE_PMREM
  return textureLod( envMap, envMapRotation * dir, roughnessToMip( rough ) ).rgb * envMapIntensity;
#else
  return sky;
#endif
}
`;

/**
 * The room's patch: a box behind the glass by the eye's ray (its local frame: x, y the quad's, −z into the room), a card
 * or two of furniture standing in it, and (aGlass.w: a voxel window, whose quad is its glass) the street reflected in
 * the glass box-projected, by Fresnel.
 */
function interiorPatch(U) {
  return function interior(sh) {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 aRoom;\nattribute vec4 aGlass;\nvarying vec4 vRoom;\nvarying vec4 vGlass;\nvarying vec3 vRoomO;\nvarying vec3 vRoomD;\nvarying vec3 vRoomW;\nvarying vec4 vRoomC;\nvarying vec4 vRoomN;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
  {
    mat4 roomM = modelMatrix;
    #ifdef USE_INSTANCING
      roomM = modelMatrix * instanceMatrix;
    #endif
    vec3 roomCam = ( inverse( roomM ) * vec4( cameraPosition, 1.0 ) ).xyz;
    vRoom = aRoom;
    vGlass = aGlass;
    vRoomO = position;
    vRoomD = position - roomCam;
    vRoomW = ( roomM * vec4( position, 1.0 ) ).xyz;
    // (its middle and width, its outward normal and height, world)
    vRoomC = vec4( ( roomM * vec4( 0.0, 0.0, 0.0, 1.0 ) ).xyz, length( roomM[ 0 ].xyz ) );
    vRoomN = vec4( normalize( roomM[ 2 ].xyz ), length( roomM[ 1 ].xyz ) );
  }`,
      );
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uRoomWall;\nuniform vec3 uRoomFloor;\nuniform vec4 uRoomK;\nuniform vec4 uRoomL;\nuniform vec4 uRoomF;\nuniform vec4 uRoomR;\nuniform vec4 uRoomFacade;\nuniform vec4 uRoomA;\nuniform vec3 uWSky;\nvarying vec4 vRoom;\nvarying vec4 vGlass;\nvarying vec3 vRoomO;\nvarying vec3 vRoomD;\nvarying vec3 vRoomW;\nvarying vec4 vRoomC;\nvarying vec4 vRoomN;')
      .replace('void main() {', `${BOX_REFLECT_GLSL}\nvoid main() {`)
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
  {
    // the room: x, y in −0.5 .. 0.5, z from 0 (the glass) to −1 (its back wall)
    vec3 rd = vRoomD;
    rd.x = abs( rd.x ) < 1e-5 ? 1e-5 : rd.x;
    rd.y = abs( rd.y ) < 1e-5 ? 1e-5 : rd.y;
    rd.z = min( rd.z, -1e-5 );
    float tx = ( sign( rd.x ) * 0.5 - vRoomO.x ) / rd.x;
    float ty = ( sign( rd.y ) * 0.5 - vRoomO.y ) / rd.y;
    float tz = ( -1.0 - vRoomO.z ) / rd.z;
    float t = min( min( tx, ty ), tz );
    vec3 p = vRoomO + rd * t;
    vec3 wallC = uRoomWall * mix( vec3( 0.86, 0.9, 1.0 ), vec3( 1.06, 1.0, 0.9 ), vRoom.x );
    vec3 alb = wallC;
    if ( t == tz ) {
      alb *= uRoomL.y;
      // (a doorway in the back wall, darker, where the seed puts it)
      float dx = mix( -0.3, 0.3, fract( vRoom.x * 7.13 ) );
      if ( abs( p.x - dx ) < 0.12 && p.y < 0.25 ) alb *= 0.45;
    } else if ( t == ty ) alb = rd.y < 0.0 ? uRoomFloor * mix( 0.8, 1.15, vRoom.z ) : uRoomWall * uRoomL.x;
    // the furniture: up to two cards standing across the room (a table, a lamp, a shelf; a person), in metres of a
    // room uRoomL.z high, the floor at 0
    float kM = vRoomN.w / uRoomL.z;
    for ( int c = 0; c < 2; c++ ) {
      float sd = fract( vRoom.w * ( 17.31 + 9.7 * float( c ) ) + 0.37 * float( c ) );
      if ( sd > uRoomF.x ) continue;
      float tc = ( -mix( uRoomF.z, uRoomF.w, fract( sd * 9.17 ) ) - vRoomO.z ) / rd.z;
      if ( tc <= 0.0 || tc >= t ) continue;
      vec3 q = vRoomO + rd * tc;
      vec2 m = vec2( ( q.x - mix( -0.28, 0.28, fract( sd * 5.31 ) ) ) * vRoomC.w, ( q.y + 0.5 ) * vRoomN.w ) / kM;
      float ax = abs( m.x ), kind = fract( sd * 3.71 );
      bool on;
      if ( fract( sd * 11.3 ) < uRoomF.y ) // a person: legs, a body, a head
        on = ( abs( ax - 0.1 ) < 0.07 && m.y < 0.9 ) || length( vec2( m.x, max( abs( m.y - 1.18 ) - 0.27, 0.0 ) ) ) < 0.2 || length( m - vec2( 0.0, 1.62 ) ) < 0.11;
      else if ( kind < 0.4 ) // a table
        on = ( ax < 0.6 && abs( m.y - 0.73 ) < 0.03 ) || ( abs( ax - 0.52 ) < 0.03 && m.y < 0.73 );
      else if ( kind < 0.7 ) // a standard lamp
        on = ( ax < 0.15 && m.y < 0.03 ) || ( ax < 0.015 && m.y < 1.4 ) || ( m.y > 1.35 && m.y < 1.65 && ax < mix( 0.22, 0.13, ( m.y - 1.35 ) / 0.3 ) );
      else // a shelf
        on = ax < 0.45 && m.y < 1.9;
      if ( !on ) continue;
      t = tc;
      p = q;
      alb = uRoomFloor * uRoomR.w * mix( 0.7, 1.1, fract( sd * 17.0 ) ) * ( kind >= 0.7 && fract( m.y / 0.38 ) < 0.08 ? 1.5 : 1.0 );
    }
    alb *= mix( 1.0, 0.55, clamp( -p.z, 0.0, 1.0 ) );
    diffuseColor.rgb = alb;
  }`,
      )
      .replace(
        '#include <opaque_fragment>',
        `// (WP-ROOMS) the room lit as by day through its window: three's lights on the window's outside (its normal out, so
  // the irradiance probe looked up outside the glass, in the street's light, not in the dark of a solid or closed
  // building): the sky's and the street's light let in (uRoomA.x), the sun on the window (y); a floor under them, the
  // sky's colour (z) and a constant (w), never black; a lamp in some by night
  outgoingLight = reflectedLight.indirectDiffuse * uRoomA.x + reflectedLight.directDiffuse * uRoomA.y
    + diffuseColor.rgb * ( uWSky * uRoomA.z + uRoomA.w ) + diffuseColor.rgb * vRoom.y * uRoomK.z * uRoomK.w;
  {
    // (faded out near, dithered: a real room's inside seen there)
    float roomFade = smoothstep( uRoomK.x, uRoomK.y, length( vViewPosition ) );
    if ( fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) ) > roomFade ) discard;
  }
  if ( vGlass.w > 0.5 ) {
    // the glass (a voxel window's: this quad is it): the street reflected box-projected, by Fresnel
    vec3 gn = vRoomN.xyz, gV = normalize( vRoomW - cameraPosition );
    float onF;
    vec3 gEnv = trimEnv( trimBoxDir( vRoomW, reflect( gV, gn ), gn, vRoomC.xyz, vGlass, uRoomR.z, onF ), uRoomL.w, uWSky );
    gEnv = mix( gEnv, uRoomFacade.rgb * max( gEnv.r, max( gEnv.g, gEnv.b ) ), onF * uRoomFacade.w );
    float gFr = uRoomR.x + ( 1.0 - uRoomR.x ) * pow( 1.0 - abs( dot( gV, gn ) ), 5.0 );
    outgoingLight = mix( outgoingLight, gEnv, clamp( gFr * uRoomR.y, 0.0, 1.0 ) );
    #ifdef VEL_MAT
      // (WP-SSR2: the screen-space reflections trace this quad as the glass it is, not as the room's plaster: render/ssr.js)
      velRough = uRoomL.w; velMetal = 0.0; velDet = vec2( 0.0 );
    #endif
  }
#include <opaque_fragment>`,
      );
  };
}

/**
 * The room's light (WP-ROOMS; rules.interior.light): [sky, sun, floor, min], the shares of the window's outside
 * irradiance (sky and street, the probe outside the glass) and of the sun on it let into the room, and its floor: the
 * sky's colour times floor plus min, so a room is never black whatever the probes hold.
 */
export function roomLight(L = RULES.interior.light) {
  return [L.sky, L.sun, L.floor, L.min];
}

export class BuildingTrim {
  constructor(parent) {
    this.group = new THREE.Group();
    this.group.name = 'building trim';
    parent.add(this.group);
    this.tier = TIERS.high;
    this.world = null;
    this.version = -1;
    this.builtAt = -Infinity;
    this.meshes = [];
    const I = RULES.interior, Fu = I.furniture, Rf = RULES.reflect;
    const plaster = mat('plaster', { maps: false }).color, wood = mat('wood', { maps: false }).color;
    this.U = {
      uRoomWall: { value: plaster.clone() },
      uRoomFloor: { value: wood.clone() },
      uRoomK: { value: new THREE.Vector4(I.fade[0], I.fade[1], I.lamp, 0) },
      uRoomL: { value: new THREE.Vector4(I.ceiling, I.back, Fu.roomH, Rf.rough) },
      // (the furniture cards: their chance, a person's, their depths; the reflection: f0, strength, the eye, the cards' tone)
      uRoomF: { value: new THREE.Vector4(Fu.chance, Fu.person, Fu.depth[0], Fu.depth[1]) },
      uRoomR: { value: new THREE.Vector4(Rf.f0, Rf.strength, Rf.eye, Fu.tone) },
      uRoomFacade: { value: new THREE.Vector4(...hex(Rf.facadeColour).toArray(), Rf.facade) },
      // (the room's light, WP-ROOMS: the sky's let in, the sun's, the floor's sky colour and constant)
      uRoomA: { value: new THREE.Vector4(...roomLight(I.light)) },
      uWSky: WATER_UNIFORMS.uWSky,
    };
    this.stoneM = mat('stone', { rain: 1 });
    this.paintM = mat('paint', { color: 0xffffff });
    this.roomM = matUnique('plaster', { maps: false, rain: 0, settle: 0 });
    patchShader(this.roomM, 'trim:interior', interiorPatch(this.U));
    this.panes = [];
    this.eaves = [];
    this.gutters = { gutters: [], pipes: [] };
    this.quoins = [];
  }

  /** The quality's preset (render/quality.js TIER_SECTIONS.buildingTrim). */
  configure(P) {
    const T = P?.buildingTrim ?? TIERS.high;
    const was = this.tier;
    this.tier = T;
    if (!was || was.trim !== T.trim || was.interior !== T.interior) this.version = -1;
    // (the trim's seam decals: on by the edge decals' tier, FEAT-366)
    const seams = !!(P?.edgeDecals ?? EDGE_RULES.tiers.high).on;
    if (seams !== this.seams) (this.seams = seams), (this.version = -1);
  }

  setWorld(world) {
    this.world = world;
    this.version = -1;
    this.clear();
  }

  clear() {
    for (const m of this.meshes) {
      this.group.remove(m);
      m.geometry?.dispose();
      m.dispose?.();
    }
    this.meshes = [];
  }

  /** Each frame: built again when the world's shape changed (at most every rebuildS s); the night's lamps (night 0..1). */
  update(time = 0, night = 0) {
    this.U.uRoomK.value.w = night;
    const w = this.world;
    if (!w) return;
    const v = w.geomVersion ?? 0;
    if (v === this.version) return;
    if (this.version !== -1 && time - this.builtAt < RULES.rebuildS) return;
    this.version = v;
    this.builtAt = time;
    this.build();
  }

  build() {
    this.clear();
    const w = this.world, T = this.tier ?? TIERS.high;
    if (!w || !(T.trim || T.interior)) return;
    this.panes = findPanes(w);
    this.eaves = T.trim ? findEaves(w) : [];
    this.gutters = T.trim ? findGutters(w, this.eaves) : { gutters: [], pipes: [] };
    this.quoins = T.trim ? findQuoins(w) : [];
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), pos = new THREE.Vector3(), sc = new THREE.Vector3();
    const add = (geo, material, items, place, name) => {
      if (!items.length) return null;
      const M = new THREE.InstancedMesh(geo, material, items.length);
      M.name = name;
      items.forEach((it, k) => place(it, k, M));
      M.instanceMatrix.needsUpdate = true;
      if (M.instanceColor) M.instanceColor.needsUpdate = true;
      M.computeBoundingSphere();
      M.castShadow = name !== 'trim:rooms';
      M.receiveShadow = true;
      cullDynamic(M, { pad: 0.2 });
      this.group.add(M);
      this.meshes.push(M);
      return M;
    };
    if (T.trim) {
      const boxes = trimBoxes(this.panes);
      // (the quoins in the stone's draw, the gutters and downpipes in the paint's: no draw or program more)
      const stone = [...boxes.filter((b) => b.kind !== 'frame'), ...this.quoins], paint = boxes.filter((b) => b.kind === 'frame');
      const placeBox = (b, k, M) => {
        M.setMatrixAt(k, m4.compose(pos.fromArray(b.c), q.identity(), sc.fromArray(b.s)));
        M.setColorAt(k, colourOf(b.wall, b.kind === 'frame' ? 'frame' : b.kind === 'quoin' ? 'quoin' : 'sill'));
      };
      add(new THREE.BoxGeometry(1, 1, 1), this.stoneM, stone, placeBox, 'trim:stone');
      // the fascia boards: on each roof edge voxel's outer face, hanging from its top
      const h = w.h, [fh, ft] = RULES.eaves.fascia;
      const fascia = this.eaves.map((e) => {
        const cx = (e.x + 0.5) * h + e.dx * (h / 2 + ft / 2), cz = (e.z + 0.5) * h + e.dz * (h / 2 + ft / 2), cy = (e.y + 1) * h - fh / 2;
        return { kind: 'fascia', wall: null, c: [cx, cy, cz], s: e.dx ? [ft, fh, h] : [h, fh, ft] };
      });
      const gutterC = hex(RULES.gutters.colour), pipeC = hex(RULES.downpipes.colour);
      add(new THREE.BoxGeometry(1, 1, 1), this.paintM, [...paint, ...fascia, ...this.gutters.gutters, ...this.gutters.pipes], (b, k, M) => {
        M.setMatrixAt(k, m4.compose(pos.fromArray(b.c), q.identity(), sc.fromArray(b.s)));
        M.setColorAt(k, b.kind === 'gutter' ? gutterC : b.kind === 'pipe' || b.kind === 'neck' ? pipeC : colourOf(b.wall, 'frame'));
      }, 'trim:paint');
      // the seams where the trim meets the wall and its members meet (FEAT-366): one merged mesh, faded by distance
      const S = this.seams !== false ? paneSeams(this.panes) : null;
      if (S) {
        const D = new EdgeDecals(S, { always: true });
        D.name = 'trim:seams';
        this.group.add(D);
        this.meshes.push(D);
      }
    }
    if (T.interior && this.panes.length) {
      // (one room a rectangle of a window's glass cells (paneRects): a full window one, its whole opening)
      const cells = roomCells(this.panes);
      const I = RULES.interior, room = new Float32Array(cells.length * 4), glass = new Float32Array(cells.length * 4);
      const geo = new THREE.PlaneGeometry(1, 1);
      geo.setAttribute('aRoom', new THREE.InstancedBufferAttribute(room, 4));
      geo.setAttribute('aGlass', new THREE.InstancedBufferAttribute(glass, 4));
      const up = new THREE.Vector3(0, 1, 0);
      add(geo, this.roomM, cells, (p, k, M) => {
        // (a voxel window: the quad just outside its glass (the voxels' glass is opaque: the quad is the glass and the room
        // behind, the street reflected in it); a placed window's: just inside, behind its own translucent pane)
        const um = (p.u0 + p.u1) / 2, vm = (p.v0 + p.v1) / 2, a = p.sim ? p.inner - p.s * I.inset : p.outer + p.s * I.proud;
        const r0 = rand(p.axis === 'x' ? a : um, vm, p.axis === 'x' ? um : a);
        const depth = I.depth[0] + (I.depth[1] - I.depth[0]) * rand(um, vm, a, 1);
        // (the quad faces out of the house: +z its outside, −z into the room)
        q.setFromAxisAngle(up, Math.atan2(p.axis === 'x' ? p.s : 0, p.axis === 'z' ? p.s : 0));
        pos.set(p.axis === 'x' ? a : um, vm, p.axis === 'x' ? um : a);
        M.setMatrixAt(k, m4.compose(pos, q, sc.set(p.u1 - p.u0, p.v1 - p.v0, depth)));
        room.set([r0, rand(um, vm, a, 2) < I.lit ? 1 : 0, rand(um, vm, a, 3), rand(um, vm, a, 4)], k * 4);
        const ox = p.axis === 'x' ? p.s : 0, oz = p.axis === 'z' ? p.s : 0;
        const st = streetOf(w, p.axis === 'x' ? p.face : um, vm, p.axis === 'x' ? um : p.face, ox, oz);
        glass.set([st.ground, st.depth, st.top, p.sim ? 0 : 1], k * 4);
      }, 'trim:rooms');
    }
  }

  dispose() {
    this.clear();
    this.group.parent?.remove(this.group);
    this.roomM.dispose();
  }
}
