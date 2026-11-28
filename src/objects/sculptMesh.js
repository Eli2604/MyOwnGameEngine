/**
 * The body's sculpt brushes on any mesh (the 📦 Objects module's Sculpt): push, pull, smooth, inflate,
 * pinch, flatten, crease and grab, with the same falloffs and the same move for each vertex
 * (sim/bodySculpt.js brushMove), symmetry across x = 0, a mask painted on (and inverted, cleared),
 * regions painted (the Materials section: a part of its own, its sim material), undo and redo by
 * stroke. Where a stroke stretched its triangles, their long edges are split (objects/design.js
 * splitLongEdges) so the surface keeps its shape: the mesh gains faces where it is worked.
 *
 * Works on welded places (a uv seam's vertices move as one: design.js weldMap). Pure JS on the mesh's
 * arrays (node tests it); the stage (objects/stage.js) draws what it changed.
 *
 *   const S = new MeshSculpt(mesh);
 *   S.begin(); S.stroke({ kind: 'pull', radius: 0.1, strength: 0.5, mirror: true }, { p, n }); S.end();
 *   S.undo(); S.redo();
 */
import { brushMove, FALLOFFS, BRUSH_KEYS, BRUSHES } from '../sim/bodySculpt.js';
import { weldMap, cloneMesh, splitLongEdges, meanEdge } from './design.js';

export { BRUSHES, BRUSH_KEYS, FALLOFFS };
/** The brushes of an object: the body's, the mask's, and painting a region. */
export const OBJECT_BRUSHES = { ...BRUSHES, mask: { label: 'Mask', note: 'the brushes do not reach where it is' }, unmask: { label: 'Unmask', note: 'the mask taken off' }, paint: { label: 'Paint region', note: 'its faces made the region picked (its material)' } };

const HIST = 16;

export class MeshSculpt {
  constructor(mesh, { subdivide = true } = {}) {
    this.mesh = mesh;
    this.subdivide = subdivide;
    this.undoStack = [];
    this.redoStack = [];
    this.mask = null;
    this.maskInv = false;
    this.index();
    this.edge0 = meanEdge(mesh);
  }

  /** Its places (welded), their neighbours, normals and a grid to find them by. */
  index() {
    const m = this.mesh;
    const n = m.pos.length / 3;
    const W = weldMap(m.pos);
    // the places: each a first vertex; its twins
    const placeOf = new Int32Array(n);
    const firsts = [];
    for (let i = 0; i < n; i++) {
      if (W[i] === i) {
        placeOf[i] = firsts.length;
        firsts.push(i);
      } else placeOf[i] = placeOf[W[i]];
    }
    const np = firsts.length;
    const twinsOff = new Int32Array(np + 1);
    for (let i = 0; i < n; i++) twinsOff[placeOf[i] + 1]++;
    for (let p = 0; p < np; p++) twinsOff[p + 1] += twinsOff[p];
    const twins = new Int32Array(n);
    const fill = twinsOff.slice(0, np);
    for (let i = 0; i < n; i++) twins[fill[placeOf[i]]++] = i;
    // neighbours of each place
    const nbS = Array.from({ length: np }, () => new Set());
    const I = m.idx;
    for (let t = 0; t < I.length; t += 3)
      for (let k = 0; k < 3; k++) {
        const a = placeOf[I[t + k]], b = placeOf[I[t + ((k + 1) % 3)]];
        if (a !== b) nbS[a].add(b), nbS[b].add(a);
      }
    const nbOff = new Int32Array(np + 1);
    for (let p = 0; p < np; p++) nbOff[p + 1] = nbOff[p] + nbS[p].size;
    const nb = new Int32Array(nbOff[np]);
    for (let p = 0; p < np; p++) nb.set([...nbS[p]], nbOff[p]);
    const pos = new Float32Array(np * 3);
    for (let p = 0; p < np; p++) pos.set(m.pos.subarray(firsts[p] * 3, firsts[p] * 3 + 3), p * 3);
    const oldMask = this.mask && this.P && this.P.np === np ? this.mask : null;
    this.P = { np, placeOf, firsts, twinsOff, twins, nbOff, nb, pos, nrm: new Float32Array(np * 3) };
    this.mask = oldMask ?? new Float32Array(np);
    this.normals();
    this.grid();
  }
  normals() {
    const { P, mesh: m } = this;
    const N = P.nrm.fill(0);
    const I = m.idx, p = P.pos, po = P.placeOf;
    for (let t = 0; t < I.length; t += 3) {
      const a = po[I[t]] * 3, b = po[I[t + 1]] * 3, c = po[I[t + 2]] * 3;
      const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2];
      const vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2];
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      for (const q of [a, b, c]) (N[q] += nx), (N[q + 1] += ny), (N[q + 2] += nz);
    }
    for (let i = 0; i < N.length; i += 3) {
      const l = Math.hypot(N[i], N[i + 1], N[i + 2]) || 1;
      N[i] /= l;
      N[i + 1] /= l;
      N[i + 2] /= l;
    }
  }
  grid() {
    const P = this.P;
    const G = Math.max(1e-3, meanEdge(this.mesh) * 3);
    const map = new Map();
    for (let p = 0; p < P.np; p++) {
      const k = this.cellKey(P.pos[p * 3], P.pos[p * 3 + 1], P.pos[p * 3 + 2], G);
      let a = map.get(k);
      if (!a) map.set(k, (a = []));
      a.push(p);
    }
    this.G = G;
    this.cells = map;
  }
  cellKey(x, y, z, G = this.G) {
    return `${Math.floor(x / G)},${Math.floor(y / G)},${Math.floor(z / G)}`;
  }
  /** The places within r of p: [[place, distance]]. */
  near(p, r) {
    const out = [];
    const G = this.G, P = this.P;
    const reach = r + G * 0.5;
    const x0 = Math.floor((p[0] - reach) / G), x1 = Math.floor((p[0] + reach) / G);
    const y0 = Math.floor((p[1] - reach) / G), y1 = Math.floor((p[1] + reach) / G);
    const z0 = Math.floor((p[2] - reach) / G), z1 = Math.floor((p[2] + reach) / G);
    // (a brush far bigger than the cells: every place, measured)
    if ((x1 - x0 + 1) * (y1 - y0 + 1) * (z1 - z0 + 1) > P.np) {
      for (let q = 0; q < P.np; q++) {
        const d = Math.hypot(P.pos[q * 3] - p[0], P.pos[q * 3 + 1] - p[1], P.pos[q * 3 + 2] - p[2]);
        if (d < r) out.push([q, d]);
      }
      return out;
    }
    for (let z = z0; z <= z1; z++)
      for (let y = y0; y <= y1; y++)
        for (let x = x0; x <= x1; x++) {
          const a = this.cells.get(`${x},${y},${z}`);
          if (!a) continue;
          for (const q of a) {
            const d = Math.hypot(P.pos[q * 3] - p[0], P.pos[q * 3 + 1] - p[1], P.pos[q * 3 + 2] - p[2]);
            if (d < r) out.push([q, d]);
          }
        }
    return out;
  }

  /** A stroke starts: what it changes can be undone as one. */
  begin() {
    this.undoStack.push({ mesh: cloneMesh(this.mesh), mask: this.mask.slice() });
    if (this.undoStack.length > HIST) this.undoStack.shift();
    this.redoStack.length = 0;
    this.grabbed = null;
    this.touched = new Set();
  }
  /** It ends: its stretched edges split (its faces where it worked), the places found again. → how many edges split. */
  end() {
    this.grabbed = null;
    let split = 0;
    if (this.subdivide && this.touched?.size) {
      const T = this.touched, P = this.P;
      const near = (i) => T.has(P.placeOf[i]);
      split = splitLongEdges(this.mesh, this.edge0 * 1.8, { near, maxTris: 300000 });
      if (split) this.index();
      else this.grid();
    } else this.grid();
    this.touched = null;
    return split;
  }
  undo() {
    const s = this.undoStack.pop();
    if (!s) return false;
    this.redoStack.push({ mesh: cloneMesh(this.mesh), mask: this.mask.slice() });
    this.restore(s);
    return true;
  }
  redo() {
    const s = this.redoStack.pop();
    if (!s) return false;
    this.undoStack.push({ mesh: cloneMesh(this.mesh), mask: this.mask.slice() });
    this.restore(s);
    return true;
  }
  restore(s) {
    Object.assign(this.mesh, cloneMesh(s.mesh));
    this.P = null;
    this.mask = null;
    this.index();
    if (s.mask.length === this.mask.length) this.mask.set(s.mask);
  }
  /** Replace the mesh (a boolean, a new start): undoable. */
  replace(mesh) {
    this.begin();
    Object.assign(this.mesh, mesh);
    this.mask = null;
    this.P = null;
    this.index();
    this.edge0 = meanEdge(this.mesh);
    this.touched = null;
  }
  invertMask() {
    for (let i = 0; i < this.mask.length; i++) this.mask[i] = 1 - this.mask[i];
  }
  clearMask() {
    this.mask.fill(0);
  }

  /** One dab (and its mirror across x = 0 with symmetry). hit: { p, n, d (grab: the move) }. → the vertices moved (a Set), or the triangles painted. */
  stroke(brush, hit) {
    const dabs = [hit];
    if (brush.mirror && Math.abs(hit.p[0]) > 1e-4) dabs.push({ p: [-hit.p[0], hit.p[1], hit.p[2]], n: [-hit.n[0], hit.n[1], hit.n[2]], d: hit.d ? [-hit.d[0], hit.d[1], hit.d[2]] : null });
    const changed = new Set();
    dabs.forEach((h, j) => this.dab(brush, h, changed, j));
    if (changed.size && brush.kind !== 'paint' && brush.kind !== 'mask' && brush.kind !== 'unmask') this.normals();
    return changed;
  }
  dab(brush, h, changed, which) {
    const P = this.P, m = this.mesh;
    const R = brush.radius, s = brush.strength ?? 0.5;
    const fall = FALLOFFS[brush.falloff] ?? FALLOFFS.smooth;
    const kind = brush.kind;
    if (kind === 'paint') {
      // the triangles under it: the region picked
      const r = Math.max(0, Math.min(255, brush.region ?? 0));
      const set = new Set(this.near(h.p, R).map(([q]) => q));
      for (let t = 0; t < m.idx.length; t += 3)
        if (set.has(P.placeOf[m.idx[t]]) || set.has(P.placeOf[m.idx[t + 1]]) || set.has(P.placeOf[m.idx[t + 2]])) {
          if (m.reg[t / 3] !== r) changed.add(t / 3);
          m.reg[t / 3] = r;
        }
      return;
    }
    let under;
    if (kind === 'grab') {
      this.grabbed ??= [];
      this.grabbed[which] ??= this.near(h.p, R).map(([q, d]) => [q, fall(d / R) * (1 - this.maskAt(q))]);
      under = this.grabbed[which];
    } else under = this.near(h.p, R).map(([q, d]) => [q, fall(d / R)]);
    if (kind === 'mask' || kind === 'unmask') {
      const want = (kind === 'mask') !== this.maskInv ? 1 : 0;
      for (const [q, w] of under) {
        this.mask[q] += (want - this.mask[q]) * Math.min(1, w * Math.max(0.2, s) * 2);
        changed.add(q);
      }
      return;
    }
    // the plane under it: the weighted middle and normal of what it covers
    const c = [0, 0, 0], N = [0, 0, 0];
    let ws = 0;
    for (const [q, w] of under) {
      for (let k = 0; k < 3; k++) (c[k] += P.pos[q * 3 + k] * w), (N[k] += P.nrm[q * 3 + k] * w);
      ws += w;
    }
    if (!ws) return;
    for (let k = 0; k < 3; k++) c[k] /= ws;
    const nl = Math.hypot(...N);
    const n = nl > 1e-6 ? N.map((v) => v / nl) : h.n;
    const step = R * 0.2 * s;
    const d = [0, 0, 0];
    const moves = [];
    for (const [q, w0] of under) {
      const w = kind === 'grab' ? w0 : w0 * (1 - this.maskAt(q));
      if (w <= 1e-4) continue;
      const o = q * 3;
      const v = [P.pos[o], P.pos[o + 1], P.pos[o + 2]];
      let avg = null;
      if (kind === 'smooth') {
        const a = P.nbOff[q], b = P.nbOff[q + 1];
        if (a === b) continue;
        avg = [0, 0, 0];
        for (let e = a; e < b; e++) for (let k = 0; k < 3; k++) avg[k] += P.pos[P.nb[e] * 3 + k];
        for (let k = 0; k < 3; k++) avg[k] /= b - a;
      }
      brushMove(kind, v, [P.nrm[o], P.nrm[o + 1], P.nrm[o + 2]], c, n, step, s, w, avg, h.d, d);
      if (d[0] || d[1] || d[2]) moves.push([q, d[0], d[1], d[2]]);
    }
    // (all at once: smoothing reads its neighbours as they were)
    for (const [q, dx, dy, dz] of moves) {
      const o = q * 3;
      P.pos[o] += dx;
      P.pos[o + 1] += dy;
      P.pos[o + 2] += dz;
      for (let e = P.twinsOff[q]; e < P.twinsOff[q + 1]; e++) m.pos.set(P.pos.subarray(o, o + 3), P.twins[e] * 3);
      changed.add(q);
      this.touched?.add(q);
    }
  }
  maskAt(q) {
    const v = this.mask[q] ?? 0;
    return this.maskInv ? 1 - v : v;
  }
}
