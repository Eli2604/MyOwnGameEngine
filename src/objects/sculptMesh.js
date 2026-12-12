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
 *
 * Layers (objects/objectLayers.js, the body's mechanism): S.layersOn() starts them (the surface so far
 * the base); then a stroke goes into the active layer (S.setActive(i); -1: the base itself), each
 * layer's strength dials it (S.setStrength(i, k)), S.addLayer / removeLayer / renameLayer, and
 * S.bakeLayers() folds them into the base. Every one of these is a step of the undo.
 */
import { brushMove, FALLOFFS, BRUSH_KEYS, BRUSHES } from '../sim/bodySculpt.js';
import { weldMap, cloneMesh, splitLongEdges, meanEdge } from './design.js';
import { ObjectLayers, MAX_OBJECT_LAYERS } from './objectLayers.js';

export { BRUSHES, BRUSH_KEYS, FALLOFFS };
/** The brushes of an object: the body's, the mask's, and painting a region. */
export const OBJECT_BRUSHES = { ...BRUSHES, mask: { label: 'Mask', note: 'the brushes do not reach where it is' }, unmask: { label: 'Unmask', note: 'the mask taken off' }, paint: { label: 'Paint region', note: 'its faces made the region picked (its material)' } };

const HIST = 16;

/** The order of every undo step (the mesh's here, an object's settings: objects/panel.js): Ctrl+Z takes the latest of either. */
let UNDO_SEQ = 0;
export const nextUndoSeq = () => ++UNDO_SEQ;

export class MeshSculpt {
  constructor(mesh, { subdivide = true, layers = null } = {}) {
    this.mesh = mesh;
    this.subdivide = subdivide;
    this.undoStack = [];
    this.redoStack = [];
    this.mask = null;
    this.maskInv = false;
    this.edge0 = meanEdge(mesh);
    // (its layers as its entry kept them: design.layers, its base in the .glb)
    this.layers = layers?.layers?.length && mesh.base?.length === mesh.pos.length ? new ObjectLayers(mesh, { saved: layers, edge: this.edge0 }) : null;
    if (!this.layers) delete mesh.base;
    this.index();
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
    let base = null;
    if (this.layers && m.base) {
      base = new Float32Array(np * 3);
      for (let p = 0; p < np; p++) base.set(m.base.subarray(firsts[p] * 3, firsts[p] * 3 + 3), p * 3);
    }
    const oldMask = this.mask && this.P && this.P.np === np ? this.mask : null;
    this.P = { np, placeOf, firsts, twinsOff, twins, nbOff, nb, pos, base, nrm: new Float32Array(np * 3) };
    this.mask = oldMask ?? new Float32Array(np);
    this.normals();
    this.grid();
  }
  /** (layers) The places given (all: null) read again: each its base plus the layers' offset there, its twins with it. */
  refresh(places = null) {
    const P = this.P, m = this.mesh, L = this.layers;
    if (!L || !P.base) return;
    const off = [0, 0, 0];
    const one = (q) => {
      const o = q * 3;
      off[0] = off[1] = off[2] = 0;
      L.offsetAt(P.base[o], P.base[o + 1], P.base[o + 2], off, 0);
      for (let k = 0; k < 3; k++) P.pos[o + k] = P.base[o + k] + off[k];
      for (let e = P.twinsOff[q]; e < P.twinsOff[q + 1]; e++) {
        const v = P.twins[e] * 3;
        m.pos.set(P.pos.subarray(o, o + 3), v);
        m.base.set(P.base.subarray(o, o + 3), v);
      }
    };
    if (places) for (const q of places) one(q);
    else for (let q = 0; q < P.np; q++) one(q);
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
    this.push();
    this.layers?.doc.begin();
    this.grabbed = null;
    this.touched = new Set();
    this.refined = [];
  }
  /** (a step of the undo: the mesh, the mask and the layers as they are; doc: the layers' own step with it) */
  push(doc = false, kind = '') {
    this.undoStack.push({ mesh: cloneMesh(this.mesh), mask: this.mask.slice(), layers: this.layers, doc, kind, seq: nextUndoSeq() });
    if (this.undoStack.length > HIST) this.undoStack.shift();
    this.redoStack.length = 0;
  }
  /** It ends: its stretched edges split (its faces where it worked), the places found again. → how many edges split. */
  end() {
    this.grabbed = null;
    const top = this.undoStack[this.undoStack.length - 1];
    if (this.layers && top) top.doc = this.layers.doc.end();
    let split = 0;
    if (this.subdivide && this.touched?.size) {
      const T = this.touched, P = this.P;
      const near = (i) => T.has(P.placeOf[i]);
      split = splitLongEdges(this.mesh, this.edge0 * 1.8, { near, maxTris: 300000 });
      if (split) {
        this.index();
        // (the new vertices read the layers where their base is)
        if (this.layers) (this.refresh(), this.normals());
      } else this.grid();
    } else this.grid();
    this.touched = null;
    return split;
  }
  undo() {
    const s = this.undoStack.pop();
    if (!s) return false;
    this.redoStack.push({ mesh: cloneMesh(this.mesh), mask: this.mask.slice(), layers: this.layers, doc: s.doc, kind: s.kind, seq: s.seq });
    if (s.doc) s.layers?.doc.undo();
    this.restore(s);
    return true;
  }
  redo() {
    const s = this.redoStack.pop();
    if (!s) return false;
    this.undoStack.push({ mesh: cloneMesh(this.mesh), mask: this.mask.slice(), layers: this.layers, doc: s.doc, kind: s.kind, seq: s.seq });
    if (s.doc) s.layers?.doc.redo();
    this.restore(s);
    return true;
  }
  restore(s) {
    Object.assign(this.mesh, cloneMesh(s.mesh));
    if (!s.mesh.base) delete this.mesh.base;
    if (s.layers !== undefined) this.layers = s.layers;
    this.P = null;
    this.mask = null;
    this.index();
    if (s.mask.length === this.mask.length) this.mask.set(s.mask);
  }
  /** Replace the mesh (a boolean, a new start): undoable. Its layers are folded into it (undo brings them back). */
  replace(mesh) {
    this.begin();
    this.layers?.doc.end();
    this.layers = null;
    Object.assign(this.mesh, mesh);
    if (!mesh.base) delete this.mesh.base;
    this.mask = null;
    this.P = null;
    this.index();
    this.edge0 = meanEdge(this.mesh);
    this.touched = null;
  }

  /* ---------------- layers (objects/objectLayers.js) ---------------- */
  /** Layers started: the surface so far is the base, a first layer active. */
  layersOn(name = 'Layer 1') {
    if (this.layers) return this.layers;
    this.push(false, 'layersOn');
    this.mesh.base = this.mesh.pos.slice();
    this.layers = new ObjectLayers(this.mesh, { edge: this.edge0 });
    this.layers.layers[0].name = name;
    this.index();
    return this.layers;
  }
  /** A new layer on top, active (layers started if they were not). → it, or null (8 already). */
  addLayer(name = null) {
    if (!this.layers) return this.layersOn(name ?? 'Layer 1').layers[0];
    const D = this.layers.doc;
    if (D.layers.length >= MAX_OBJECT_LAYERS) return null;
    const L = D.addLayer(name ?? `Layer ${D.layers.length + 1}`);
    this.push(true, 'layer');
    this.layers.active = D.layers.length - 1;
    return L;
  }
  removeLayer(i) {
    const D = this.layers?.doc;
    if (!D || D.layers.length <= 1 || !D.layers[i]) return false;
    D.removeLayer(i);
    // (the step's mesh: as it was before; the surface then read without the layer)
    this.push(true, 'layer');
    this.layers.active = Math.min(this.layers.active, D.layers.length - 1);
    this.refresh();
    this.normals();
    return true;
  }
  /** A layer's strength (0 off, 1 as sculpted, up to 2): one slider drag is one step. */
  setStrength(i, k) {
    const D = this.layers?.doc;
    if (!D?.layers[i]) return;
    const top = this.undoStack[this.undoStack.length - 1];
    const was = D.undoStack[D.undoStack.length - 1];
    D.setStrength(i, k);
    if (!(top?.kind === 'k' + i && was === D.undoStack[D.undoStack.length - 1])) this.push(true, 'k' + i);
    this.refresh();
    this.normals();
  }
  renameLayer(i, name) {
    this.layers?.doc.renameLayer(i, name);
  }
  /** The layer a stroke goes into (-1: the base). */
  setActive(i) {
    if (this.layers) this.layers.active = Math.max(-1, Math.min(this.layers.layers.length - 1, i));
  }
  /** The layers folded into the base (the surface as it shows); no layers after. */
  bakeLayers() {
    if (!this.layers) return false;
    this.push(false, 'bake');
    this.layers = null;
    delete this.mesh.base;
    this.index();
    return true;
  }
  /** As kept on its entry (design.layers), or null. */
  layersJSON() {
    return this.layers ? this.layers.toJSON() : null;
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
    const moving = brush.kind !== 'paint' && brush.kind !== 'mask' && brush.kind !== 'unmask';
    if (moving && brush.kind !== 'grab') for (const h of dabs) this.refineUnder(h.p, brush.radius);
    dabs.forEach((h, j) => this.dab(brush, h, changed, j));
    if (changed.size && moving) this.normals();
    return changed;
  }
  /**
   * The faces under a brush made fine enough for it before it moves them: on a coarse mesh (a box of
   * a few faces a side, an imported low-poly model) a dab moved the few vertices it covered and the
   * dent came out in facets, its triangles folded over (torn). Edges near p longer than a quarter of
   * the radius split (not below a quarter of the mesh's own edge: two halvings at most). Not while a
   * mask is painted (its places would be numbered anew) or when splitting is off. → edges split.
   */
  refineUnder(p, R) {
    if (!this.subdivide || !(R > 0)) return 0;
    for (let i = 0; i < this.mask.length; i++) if (this.mask[i] > 0) return 0;
    // (once per spot of a stroke: the next dabs there find nothing to split)
    this.refined ??= [];
    if (this.refined.some((q) => Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]) < R * 0.5)) return 0;
    this.refined.push(p.slice());
    if (this.refined.length > 64) this.refined.shift();
    const target = Math.max(R / 4, this.edge0 / 4);
    const m = this.mesh;
    const reach = R * 1.5 + target * 4;
    const near = (i) => Math.hypot(m.pos[i * 3] - p[0], m.pos[i * 3 + 1] - p[1], m.pos[i * 3 + 2] - p[2]) < reach;
    // (the places the stroke touched so far, by a vertex of each: splitting adds vertices, numbered after
    // the old ones, but the places are numbered anew)
    const keep = this.touched?.size ? [...this.touched].map((q) => this.P.firsts[q]) : null;
    const split = splitLongEdges(m, target, { near, maxTris: 300000 });
    if (split) {
      this.index();
      if (this.layers) (this.refresh(), this.normals());
      if (keep) this.touched = new Set(keep.map((v) => this.P.placeOf[v]));
    }
    return split;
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
    if (this.layers && P.base) return this.layered(moves, changed, h, R);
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
  /** (layers) A dab's moves: into the active layer's lattice, or the base itself; the surface round it read again. */
  layered(moves, changed, h, R) {
    const P = this.P, L = this.layers;
    if (!moves.length) return;
    let around;
    if (L.active >= 0) {
      if (!L.write(moves.map(([q, dx, dy, dz]) => [P.base[q * 3], P.base[q * 3 + 1], P.base[q * 3 + 2], dx, dy, dz]))) return;
      // (what the lattice's cells reach: the brush and as far again as a stroke spreads)
      around = this.near(h.p, R + L.reach * 2).map(([q]) => q);
      for (const [q] of moves) around.push(q);
    } else {
      for (const [q, dx, dy, dz] of moves) (P.base[q * 3] += dx), (P.base[q * 3 + 1] += dy), (P.base[q * 3 + 2] += dz);
      around = moves.map(([q]) => q);
    }
    this.refresh(around);
    for (const q of around) (changed.add(q), this.touched?.add(q));
  }
  maskAt(q) {
    const v = this.mask[q] ?? 0;
    return this.maskInv ? 1 - v : v;
  }
}
