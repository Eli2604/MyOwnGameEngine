import * as THREE from 'three';
import { tiersOf } from './quality.js';

/**
 * Levels of detail for what covers the ground in great numbers (PLAN3 HG, FEAT-207 (f)): the land's
 * grass (render/groundCover.js) and the sea's plants (render/underseaDressing.js). By the distance
 * from the eye, three bands, their ranges and how many of the items are kept in each by the quality
 * tier (render/quality.js: the presets' `grassLod` and `seabed`, more and further on a better GPU):
 *
 *   near (d < near)   every item, its full mesh (the blades of a tuft, a ribbon of six rows);
 *   mid  (d < mid)    midFrac of them, a simpler mesh (a few blades, a ribbon of two rows), each wider;
 *   far  (d < far)    farFrac of them, a card (two crossed quads; a ribbon of one row), wider still
 *                     and lower: the colour carried on, so a meadow or a sea-grass bed does not end at
 *                     a line where the full tufts stop;
 *   past far          nothing but the ground's own tint (the turf's, the bed's).
 *
 * Which items are kept is by each item's own random number h (0..1, fixed: the same ones every
 * frame, so nothing flickers); an item shrinks away over the last 15 % of its own reach.
 */
export const GRASS_TIERS = tiersOf('grassLod');
export const SEABED_TIERS = tiersOf('seabed');

/** The band of a distance: 0 near, 1 mid, 2 far, -1 past them. */
export function coverBand(d, T) {
  return d < T.near ? 0 : d < T.mid ? 1 : d < T.far ? 2 : -1;
}

/** How far (m) an item of random number h is drawn: the far band's end if it is one of the far ones, the mid's if one of those, else the near's. */
export const coverReach = (h, T) => (h < T.farFrac ? T.far : h < T.midFrac ? T.mid : T.near);

/**
 * An item at distance d (m), its random number h: → null (not drawn) or { band (0 near, 1 mid,
 * 2 far: which mesh), scale (its shrink at the end of its reach, 0..1), widen (× its width: the
 * fewer of them, the wider each), low (× its height) }.
 */
export function coverLod(d, h, T) {
  const reach = coverReach(h, T);
  if (!(d < reach)) return null;
  const band = coverBand(d, T);
  if (band < 0) return null;
  const scale = Math.min(1, (reach - d) / (reach * 0.15));
  if (band === 0) return { band, scale, widen: 1, low: 1 };
  if (band === 1) return { band, scale, widen: Math.min(1.6, 1 / Math.sqrt(Math.max(0.05, T.midFrac))) * 0.95, low: 1 };
  return { band, scale, widen: Math.min(3, 1 / Math.sqrt(Math.max(0.02, T.farFrac))) * 0.8, low: 0.8 };
}

/** The share of n items a band keeps (for the counts: tests, the stats). */
export const keptIn = (n, band, T) => Math.round(n * (band === 0 ? 1 : band === 1 ? T.midFrac : T.farFrac));

/** An item's own random number (0..1) from its place: fixed, the same every frame and build. */
export function itemHash(x, z, k = 0) {
  let h = Math.imul(Math.floor(x * 97.13) | 0, 374761393) + Math.imul(Math.floor(z * 89.71) | 0, 668265263) + Math.imul(k, 2147483647);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/**
 * Scales a placed item's matrix (16 floats at A[off]) for its band: its width (the x and z columns)
 * × widen·scale, its height (the y column) × low·scale.
 */
export function lodMatrix(A, off, L) {
  const s = L.widen * L.scale, u = L.low * L.scale;
  if (s !== 1) for (const k of [0, 1, 2, 8, 9, 10]) A[off + k] *= s;
  if (u !== 1) for (const k of [4, 5, 6]) A[off + k] *= u;
}

// ---- the simpler meshes (shared by every kind: 1 m tall, coloured base dark to tip light, × the kind's tint per instance) ----

function blade(pos, col, az, lean, L, W, segs, base, tip) {
  const side = [Math.cos(az + Math.PI / 2), Math.sin(az + Math.PI / 2)];
  const dir = [Math.cos(az), Math.sin(az)];
  const pt = (t) => [dir[0] * lean * t * t, L * t, dir[1] * lean * t * t];
  for (let k = 0; k < segs; k++) {
    const t0 = k / segs, t1 = (k + 1) / segs;
    const w0 = (W / 2) * (1 - t0 * 0.85), w1 = (W / 2) * (1 - t1 * 0.85);
    const A = pt(t0), B = pt(t1);
    const a0 = [A[0] - side[0] * w0, A[1], A[2] - side[1] * w0], a1 = [A[0] + side[0] * w0, A[1], A[2] + side[1] * w0];
    const b0 = [B[0] - side[0] * w1, B[1], B[2] - side[1] * w1], b1 = [B[0] + side[0] * w1, B[1], B[2] + side[1] * w1];
    pos.push(...a0, ...a1, ...b1, ...a0, ...b1, ...b0);
    const c0 = base + (tip - base) * t0, c1 = base + (tip - base) * t1;
    col.push(c0, c0, c0, c0, c0, c0, c1, c1, c1, c0, c0, c0, c1, c1, c1, c1, c1, c1);
  }
}
function geometryOf(pos, col) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  // (the normals of a stand-in seen from anywhere: up-ish, so it is lit as the turf under it is)
  const n = new Float32Array(pos.length);
  for (let i = 0; i < n.length; i += 3) n[i + 1] = 1;
  g.setAttribute('normal', new THREE.BufferAttribute(n, 3));
  g.computeBoundingSphere();
  return g;
}
/** The middle band's tuft: seven blades of two rows each (28 triangles), 1 m tall, its spread ~0.5 m. */
export function midTuft() {
  const pos = [], col = [];
  for (let k = 0; k < 7; k++) blade(pos, col, k * 2.39996 + 0.3, 0.18 + 0.08 * (k % 3), 0.8 + 0.1 * ((k * 5) % 3), 0.11, 2, 0.5, 1);
  return geometryOf(pos, col);
}
/** The far band's card: two crossed quads (4 triangles), 1 m tall and 1 m wide, darker at its foot. */
export function crossCard() {
  const pos = [], col = [];
  for (const az of [0.4, 0.4 + Math.PI / 2]) {
    const c = [Math.cos(az) * 0.5, Math.sin(az) * 0.5];
    pos.push(-c[0], 0, -c[1], c[0], 0, c[1], c[0] * 0.8, 1, c[1] * 0.8, -c[0], 0, -c[1], c[0] * 0.8, 1, c[1] * 0.8, -c[0] * 0.8, 1, -c[1] * 0.8);
    col.push(0.55, 0.55, 0.55, 0.55, 0.55, 0.55, 0.95, 0.95, 0.95, 0.55, 0.55, 0.55, 0.95, 0.95, 0.95, 0.95, 0.95, 0.95);
  }
  return geometryOf(pos, col);
}
/** A full mesh's own height (m), spread (its radius, m) and tint (the mean colour of its upper part): what its stand-ins are scaled and tinted by. */
export function meshLook(g) {
  const P = g.attributes.position, C = g.attributes.color;
  let top = 0, r = 0;
  for (let i = 0; i < P.count; i++) (top = Math.max(top, P.getY(i))), (r = Math.max(r, Math.hypot(P.getX(i), P.getZ(i))));
  const tint = [0, 0, 0];
  let n = 0;
  if (C)
    for (let i = 0; i < P.count; i++)
      if (P.getY(i) > top * 0.4) (tint[0] += C.getX(i)), (tint[1] += C.getY(i)), (tint[2] += C.getZ(i)), n++;
  return { h: top || 1, r: r || 0.2, tint: n ? tint.map((v) => v / n) : [0.4, 0.55, 0.2] };
}
