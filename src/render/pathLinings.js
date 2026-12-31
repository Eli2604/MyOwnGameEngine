import * as THREE from 'three';
import { mat } from './materials.js';
import { F_LIQUID } from '../sim/world.js';
import { LINING_RULES } from '../world/gen/terrain/waterPaths.js';

/**
 * A water path's stone or timber lining drawn as a mesh of its own (FEAT-325): its bed, its two walls, its copings (the
 * towpath at the bank height) and a skirt from each coping's edge down under the smooth ground beside it, along the path's
 * stations (sim/river.js's: world/gen/terrain/waterPaths.js pathRivers, in the world), with a closed end wall where it ends (open
 * where a flume takes its water: no wall across it, the channel's round end as the terrain paints it, a cap: its bed a
 * half disc, its wall, coping and skirt round it; WP-WATER4). Its voxels (the terrain's own in the lining's band: the ashlar or oak
 * and the earth under them, from below its bed up) are drawn apart (world.drawnApart, the render's alone: the simulation,
 * the sheet's water and the physics keep them as they are; render/worldSurface.js and render/voxels.js leave them out).
 * The smooth ground (render/worldSurface.js) smooths earth, grass and sand only: a lining was its 0.25 m cubes.
 * The water in its band (world.waterApart, its columns): its voxels never drawn, on every tier; the water's sheet
 * (render/waterSurface.js) is its surface there, as on the tiers that see through the water (render/voxels.js
 * drawnWaterTops). Not drawn apart, its voxels drew their sides along the walls where the water is not seen through.
 *
 * A path's cross-section at a station (its across offset a from the middle, its height y): the skirt from
 * (−(o + out), g − sink) up to the coping's edge (−o, top), the coping in to the wall (−half, top), the wall down to the
 * bed (−half, bed), the bed across, and the same up the other side; o = half + bankWidth · coping, top = the water's level
 * + the bank height, g the ground beside it. The numbers: src/files/rules/waterPaths.json lining.
 *
 *   liningRuns(world)              the lined runs: [{ river, lining, st }] (a pool's or the sea's stations break a run)
 *   liningFrames(world, run, R)    its sections along it (the closed ends' and the open ends' caps added): [{ c, n, prof, piece }]
 *   drawApart(world, run, frames)  its voxels drawn apart → their indices
 *   liningGeometry(frames, R)      its mesh (positions, normals, uv in metres / tile)
 *   PathLinings                    setWorld(world) / clear(): the meshes, a material a lining (the stone's, the wood's: the caps too)
 */
const R0 = LINING_RULES;
export const LINED = ['stone', 'timber'];

/** The lined runs of a world's water paths: consecutive stations of one lining, stone or timber (not a pool's, not the sea's). */
export function liningRuns(world) {
  const out = [];
  for (const river of world.rivers ?? []) {
    if (!river.path || !river.stations?.length) continue;
    let cur = null;
    for (const s of river.stations) {
      const ok = LINED.includes(s.lining) && s.kind !== 'pool' && s.kind !== 'sea';
      if (ok && cur && cur.lining === s.lining) cur.st.push(s);
      else {
        if (cur && cur.st.length >= 2) out.push(cur);
        cur = ok ? { river, lining: s.lining, st: [s] } : null;
      }
    }
    if (cur && cur.st.length >= 2) out.push(cur);
  }
  return out;
}

const across = (t) => {
  const l = Math.hypot(t[0], t[2]) || 1;
  return [t[0] / l, t[2] / l];
};

/** Is an end of a run (station s) at a flume's head (its water goes on into it: no wall across)? */
function openEnd(world, s, R) {
  for (const S of world.spouts ?? []) if (S.head && Math.hypot(S.head[0] - s.p[0], S.head[2] - s.p[2]) <= R.flumeReach && Math.abs(S.head[1] - s.p[1]) < 1.2) return true;
  return false;
}

/**
 * Its sections along it: each { c: [x, z], n: [x, z] (across, to the left of the way it runs), prof: 8 × [a, y] (the skirt's
 * foot, the coping's edge, the wall's top, its foot, the other foot, top, edge, foot; the skirts' feet NaN until the ground
 * is read: groundFeet), piece: the run of sections it is drawn with (an end's wall and coping their own: sharp edges),
 * ground: [a] where the skirts' feet read the ground }. A closed end: the bed carried on half its width past the last
 * station, a wall up to the coping (endStep thick), the coping on to the band's edge, a skirt down from it. An open end
 * (at a flume's head): its cap, a piece of capSides + 1 sections round the last station's middle (c the same, n the way
 * out from it, a half turn from one side to the other past the end), prof: 5 × [r, y] out from the middle (the bed's
 * middle, its foot, the wall's top, the coping's edge, the skirt's foot), cap: true, feet: [4].
 */
export function liningFrames(world, run, R = R0) {
  const st = run.st, bw = run.river.path?.bankWidth ?? 1;
  const sec = (x, z, t, half, bed, top) => {
    const o = half + bw * R.coping, so = o + R.skirt.out;
    return { c: [x, z], n: [-t[1], t[0]], half, outer: o, top, bed, prof: [[-so, NaN], [-o, top], [-half, top], [-half, bed], [half, bed], [half, top], [o, top], [so, NaN]] };
  };
  const body = st.map((s) => sec(s.p[0], s.p[2], across(s.t), s.half, s.bed, s.p[1] + (s.bank ?? 0)));
  const ends = [];
  for (const [k, dir] of [[0, -1], [st.length - 1, 1]]) {
    const s = st[k], B = body[k];
    if (openEnd(world, s, R)) {
      ends.push({ cap: capFrames(B, across(s.t), dir, R) });
      continue;
    }
    const t = across(s.t), at = (d) => [B.c[0] + t[0] * d * dir, B.c[1] + t[1] * d * dir];
    const shut = (F) => F.prof.map(([a, y], j) => [a, j >= 2 && j <= 5 ? F.top : y]);
    const E = { ...sec(...at(B.half), t, B.half, B.prof[3][1], B.top) };
    const E2 = { ...E, c: at(B.half + R.endStep) };
    E2.prof = shut(E);
    const E3 = { ...E2, c: at(B.outer + R.endStep) };
    const E4 = { ...E3, c: at(B.outer + R.endStep + R.skirt.out), prof: E3.prof.map(([a]) => [a, NaN]), foot: true };
    ends.push([E, E2, E3, E4]);
  }
  // (the pieces: the body with its ends' first sections; each end's wall, coping and skirt its own)
  const out = [];
  const add = (list, piece) => list.forEach((F) => out.push({ ...F, piece }));
  const [c0, c1] = ends.map((e) => (e?.cap ? e.cap : null));
  const [s0, s1] = ends.map((e) => (e?.cap ? null : e));
  let piece = 0;
  if (c0) add(c0, piece++);
  if (s0) {
    const [E, E2, E3, E4] = s0;
    add([E4, E3], piece++);
    add([E3, E2], piece++);
    add([E2, E], piece++);
  }
  add([...(s0 ? [s0[0]] : []), ...body, ...(s1 ? [s1[0]] : [])], piece++);
  if (s1) {
    const [E, E2, E3, E4] = s1;
    add([E, E2], piece++);
    add([E2, E3], piece++);
    add([E3, E4], piece++);
  }
  if (c1) add(c1, piece++);
  return out;
}

/**
 * An open end's cap round section B (t: the way the path runs, dir: −1 its first end, 1 its last): the section's
 * profile turned about its middle from its one side through the way out to its other (n at the first: the side whose
 * strips run the body's way round, so its faces look the same way as the body's).
 */
function capFrames(B, t, dir, R) {
  const N = Math.max(2, Math.round(R.capSides ?? 12));
  const n0 = B.n, so = B.outer + R.skirt.out;
  const prof = [[0, B.bed], [B.half, B.bed], [B.half, B.top], [B.outer, B.top], [so, NaN]];
  const out = [];
  for (let k = 0; k <= N; k++) {
    const a = (Math.PI * k) / N, cs = Math.cos(a), sn = Math.sin(a);
    const n = [dir * (n0[0] * cs + t[0] * sn), dir * (n0[1] * cs + t[1] * sn)];
    out.push({ c: B.c.slice(), n, half: B.half, outer: B.outer, top: B.top, bed: B.bed, prof: prof.map((p) => p.slice()), cap: true, feet: [4] });
  }
  return out;
}

/** The top of the ground at (x, z) under y0 (m): the first solid voxel not drawn apart and not water; NaN: none down to y1. */
export function groundTop(world, x, z, y0, y1) {
  const h = world.h;
  const cx = Math.floor(x / h), cz = Math.floor(z / h);
  if (cx < 0 || cz < 0 || cx >= world.nx || cz >= world.nz) return NaN;
  const apart = world.drawnApart;
  for (let y = Math.min(world.ny - 1, Math.floor(y0 / h)); y >= Math.max(0, Math.floor(y1 / h)); y--) {
    const i = world.idx(cx, y, cz);
    if (world.mat[i] && !(world.flags[i] & F_LIQUID) && !(apart && apart[i])) return (y + 1) * h;
  }
  return NaN;
}

/** The skirts' feet: under the smooth ground beside the coping (sink m under its top), or sink under the coping where none. */
export function groundFeet(world, frames, R = R0) {
  for (const F of frames) {
    for (const j of F.feet ?? (F.foot ? [0, 1, 2, 3, 4, 5, 6, 7] : [0, 7])) {
      const a = F.prof[j][0];
      const g = groundTop(world, F.c[0] + F.n[0] * a, F.c[1] + F.n[1] * a, F.top + 3, F.top - 6);
      F.prof[j] = [a, (Number.isFinite(g) ? Math.min(g, F.top + 2) : F.top) - R.skirt.sink];
    }
  }
  return frames;
}

/**
 * Its voxels drawn apart: the terrain's own (its owner's: not a structure standing in it), solid and not water, in the
 * columns of its band (within its coping's edge and the margin of its middle, from its first section to its last; a
 * closed end's band to its skirt's foot; an open end's cap within its coping's edge and the margin of its middle) from
 * `below` layers under its bed up. → their indices; the columns (cols, if given, gets them) are its water's
 * (world.waterApart: its voxels not drawn, the sheet its surface).
 */
export function drawApart(world, run, frames, R = R0, cols = null) {
  const h = world.h, out = [];
  const apart = (world.drawnApart ??= new Uint8Array(world.mat.length));
  const wa = (world.waterApart ??= new Uint8Array(world.nx * world.nz));
  const caps = frames.filter((f, k) => f.cap && !(frames[k - 1]?.cap && frames[k - 1].piece === f.piece));
  const owner = run.river.owner;
  const segs = [];
  // (the band: the body's and the closed ends' sections out to the skirts' feet, margin past the copings' edges)
  const F = frames;
  for (let k = 0; k + 1 < F.length; k++) {
    const a = F[k], b = F[k + 1];
    const dx = b.c[0] - a.c[0], dz = b.c[1] - a.c[1], L = Math.hypot(dx, dz);
    if (L < 1e-6) continue;
    segs.push({ a, b, dx: dx / L, dz: dz / L, L, o: Math.max(a.outer, b.outer) + R.margin, bed: Math.min(a.bed, b.bed) });
  }
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  const pad = (f) => f.outer + R.margin;
  for (const f of F) (x0 = Math.min(x0, f.c[0] - pad(f))), (x1 = Math.max(x1, f.c[0] + pad(f))), (z0 = Math.min(z0, f.c[1] - pad(f))), (z1 = Math.max(z1, f.c[1] + pad(f)));
  for (let cz = Math.max(0, Math.floor(z0 / h)); cz <= Math.min(world.nz - 1, Math.floor(z1 / h)); cz++)
    for (let cx = Math.max(0, Math.floor(x0 / h)); cx <= Math.min(world.nx - 1, Math.floor(x1 / h)); cx++) {
      const x = (cx + 0.5) * h, z = (cz + 0.5) * h;
      let bed = Infinity;
      for (const s of segs) {
        const u = (x - s.a.c[0]) * s.dx + (z - s.a.c[1]) * s.dz;
        if (u < -1e-6 || u > s.L + 1e-6) continue;
        const v = Math.abs((x - s.a.c[0]) * -s.dz + (z - s.a.c[1]) * s.dx);
        if (v <= s.o) bed = Math.min(bed, s.bed);
      }
      for (const f of caps) if (Math.hypot(x - f.c[0], z - f.c[1]) <= f.outer + R.margin) bed = Math.min(bed, f.bed);
      if (bed === Infinity) continue;
      const col = cx + world.nx * cz;
      if (!wa[col]) {
        wa[col] = 1;
        cols?.push(col);
      }
      for (let y = Math.max(0, Math.floor(bed / h) - R.below); y < world.ny; y++) {
        const i = world.idx(cx, y, cz);
        if (!world.mat[i] || world.flags[i] & F_LIQUID || (owner != null && world.owner[i] !== owner) || apart[i]) continue;
        apart[i] = 1;
        out.push(i);
      }
    }
  return out;
}

/**
 * Its mesh: each piece's sections joined, a strip a side of the cross-section (sharp edges between them), the faces out
 * of the stone (into the channel, up off the coping, out of the skirt). → THREE.BufferGeometry (position, normal, uv: m
 * along it and round its section, / tile).
 */
export function liningGeometry(frames, R = R0) {
  const pos = [], uv = [], idx = [];
  const pieces = new Map();
  for (const F of frames) (pieces.get(F.piece) ?? pieces.set(F.piece, []).get(F.piece)).push(F);
  const P = (F, j) => [F.c[0] + F.n[0] * F.prof[j][0], F.prof[j][1], F.c[1] + F.n[1] * F.prof[j][0]];
  const tile = R.tile || 1;
  for (const list of pieces.values()) {
    if (list.length < 2) continue;
    // (m along it: u)
    const along = [0];
    // (round a cap, its middle still: m round its wall)
    for (let k = 1; k < list.length; k++) {
      const d = Math.hypot(list[k].c[0] - list[k - 1].c[0], list[k].c[1] - list[k - 1].c[1]);
      const a = P(list[k], 1), b = P(list[k - 1], 1);
      along.push(along[k - 1] + (d > 1e-6 ? d : Math.hypot(a[0] - b[0], a[2] - b[2])));
    }
    for (let j = 0; j + 1 < list[0].prof.length; j++) {
      const base = pos.length / 3;
      for (let k = 0; k < list.length; k++) {
        const F = list[k];
        // (m round its section to this side's start: v)
        let v = 0;
        for (let q = 0; q < j; q++) v += Math.hypot(F.prof[q + 1][0] - F.prof[q][0], F.prof[q + 1][1] - F.prof[q][1]);
        const vb = v + Math.hypot(F.prof[j + 1][0] - F.prof[j][0], F.prof[j + 1][1] - F.prof[j][1]);
        pos.push(...P(F, j), ...P(F, j + 1));
        uv.push(along[k] / tile, v / tile, along[k] / tile, vb / tile);
      }
      for (let k = 0; k + 1 < list.length; k++) {
        const a = base + 2 * k, b = a + 1, c = a + 2, d = a + 3;
        idx.push(a, b, c, b, d, c);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  // (the faces' way: the bed's must look up; if the first one looks down, all are turned)
  const first = frames.find((F, k) => frames[k + 1] && frames[k + 1].piece === F.piece && F.prof[3][1] === F.prof[4][1] && !F.foot && !F.cap);
  if (first) {
    const k = frames.indexOf(first), F2 = frames[k + 1];
    const A = new THREE.Vector3(...P(first, 3)), B = new THREE.Vector3(...P(first, 4)), C = new THREE.Vector3(...P(F2, 3));
    // (the order the strip's first triangle takes: a, b, c = this foot, the other foot, the next section's foot)
    const nrm = new THREE.Vector3().subVectors(B, A).cross(new THREE.Vector3().subVectors(C, A));
    if (nrm.y < 0) for (let q = 0; q < idx.length; q += 3) [idx[q + 1], idx[q + 2]] = [idx[q + 2], idx[q + 1]];
    g.setIndex(idx);
  }
  g.computeVertexNormals();
  // (a cap's middle: only its bed's thin triangles there, none in its first section's: up, as the bed)
  const nr = g.attributes.normal;
  for (let k = 0; k < nr.count; k++) if (Math.hypot(nr.getX(k), nr.getY(k), nr.getZ(k)) < 0.5) nr.setXYZ(k, 0, 1, 0);
  g.computeBoundingBox();
  g.computeBoundingSphere();
  return g;
}

/** The paths' linings of a world, drawn: a mesh a lining (stone, timber), their voxels drawn apart while they are. */
export class PathLinings {
  constructor(parent, R = R0) {
    this.group = new THREE.Group();
    this.group.name = 'path linings';
    parent.add(this.group);
    this.R = R;
    this.meshes = [];
    this.apart = [];
    this.cols = [];
    this.world = null;
  }

  setWorld(world) {
    this.clear();
    this.world = world;
    const runs = liningRuns(world);
    if (!runs.length) return;
    const R = this.R;
    const byLining = new Map();
    // (all their voxels drawn apart first: the skirts' feet read the ground beside them)
    const framed = runs.map((run) => ({ run, frames: liningFrames(world, run, R) }));
    for (const { run, frames } of framed) this.apart.push(...drawApart(world, run, frames, R, this.cols));
    for (const { run, frames } of framed) (byLining.get(run.lining) ?? byLining.set(run.lining, []).get(run.lining)).push(...groundFeet(world, frames, R).map((F) => ({ ...F, piece: `${run.river.id}|${run.st[0].p.join(',')}|${F.piece}` })));
    for (const [lining, frames] of byLining) {
      const L = R.looks[lining] ?? R.looks.stone;
      const m = new THREE.Mesh(liningGeometry(frames, R), mat(L.kind, { color: L.color }));
      m.name = `${lining} lining`;
      m.castShadow = true;
      m.receiveShadow = true;
      this.group.add(m);
      this.meshes.push(m);
    }
    world.geomVersion = (world.geomVersion ?? 0) + 1;
  }

  clear() {
    for (const m of this.meshes) {
      this.group.remove(m);
      m.geometry.dispose();
    }
    this.meshes = [];
    const w = this.world;
    if (w?.drawnApart && this.apart.length) for (const i of this.apart) w.drawnApart[i] = 0;
    if (w?.waterApart) for (const c of this.cols) w.waterApart[c] = 0;
    if (w && (this.apart.length || this.cols.length)) w.geomVersion = (w.geomVersion ?? 0) + 1;
    this.apart = [];
    this.cols = [];
    this.world = null;
  }
}
