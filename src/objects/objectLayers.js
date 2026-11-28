/**
 * Sculpt layers for an object (the 📦 Objects module's Sculpt), as the body's sculpt has them
 * (sim/bodySculpt.js): named layers, each with a strength (0 off, 1 as sculpted, up to 2), the
 * surface the base plus each layer's offsets × its strength. The same mechanism: each layer a sparse
 * lattice of offsets (bodySculpt's Field, kept by its codec encodeField / decodeField, its layers
 * and their undo by its SculptDoc), a vertex taking the lattice's value where its base is
 * (trilinear). The offsets belong to places on the object, not to its vertices, so a stroke that
 * splits faces, or a subdivision, keeps them.
 *
 * The object's frame is fitted into the body's lattice (LAT): its middle at the lattice's, scaled
 * so a cell is about half the object's mean edge (its whole box, with room round it, inside). A
 * brush's change of a vertex is spread over the cells round its base (as far as the faces are
 * apart, so a point between vertices reads what they did), each cell the weighted mean.
 *
 *   const L = new ObjectLayers(mesh, { saved, edge })   mesh.base made (its surface without layers)
 *   L.offsetAt(x, y, z, out)    the layers' offset at a base point
 *   L.write(moves, baseOf)      a dab's moves into the active layer
 *   L.toJSON()                  { frame, active, layers: [{ name, k, d }] } (an entry's design.layers)
 */
import { Field, LAT, SculptDoc, encodeField, decodeField } from '../sim/bodySculpt.js';

const LC = [LAT.O[0] + (LAT.NX * LAT.H) / 2, LAT.O[1] + (LAT.NY * LAT.H) / 2, LAT.O[2] + (LAT.NZ * LAT.H) / 2];
export const MAX_OBJECT_LAYERS = 8;

/** The object's frame in the lattice: { c (its middle), s (lattice m per object m) } for a mesh and its mean edge. */
export function layerFrame(pos, edge) {
  const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < pos.length; i += 3) for (let k = 0; k < 3; k++) (mn[k] = Math.min(mn[k], pos[i + k])), (mx[k] = Math.max(mx[k], pos[i + k]));
  if (!(mn[0] <= mx[0])) return { c: [0, 0, 0], s: 1 };
  const size = mx.map((v, k) => v - mn[k]);
  const L = Math.max(...size, 0.01);
  const ext = size.map((v) => v + L * 0.6 + 0.02);
  // (a cell about half its mean edge; coarser where the whole would not fit)
  const H = Math.max(edge * 0.5, ext[0] / (LAT.NX - 6), ext[1] / (LAT.NY - 6), ext[2] / (LAT.NZ - 6), 1e-4);
  return { c: mx.map((v, k) => (v + mn[k]) / 2), s: LAT.H / H };
}

export class ObjectLayers {
  /** saved: an entry's design.layers (or null: one new layer); edge: the mesh's mean edge (m). */
  constructor(mesh, { saved = null, edge = 0.03 } = {}) {
    this.frame = saved?.frame?.c && saved.frame.s > 0 ? { c: saved.frame.c.slice(0, 3), s: saved.frame.s } : layerFrame(mesh.base ?? mesh.pos, edge);
    this.doc = new SculptDoc(null);
    if (saved?.layers?.length) this.doc.layers = saved.layers.slice(0, MAX_OBJECT_LAYERS).map((l, i) => ({ name: String(l.name ?? `Layer ${i + 1}`).slice(0, 40), k: Math.max(0, Math.min(2, Number.isFinite(l.k) ? l.k : 1)), field: decodeField(l.d ?? '') }));
    this.active = Number.isInteger(saved?.active) ? Math.max(-1, Math.min(this.doc.layers.length - 1, saved.active)) : this.doc.layers.length - 1;
    if (!mesh.base || mesh.base.length !== mesh.pos.length) mesh.base = mesh.pos.slice();
    this.reach = Math.max(edge * 0.75, (LAT.H / this.frame.s) * 1.5);
  }
  get layers() {
    return this.doc.layers;
  }
  /** (a base point in the lattice) */
  lat(x, y, z, o) {
    const F = this.frame;
    o[0] = LC[0] + (x - F.c[0]) * F.s;
    o[1] = LC[1] + (y - F.c[1]) * F.s;
    o[2] = LC[2] + (z - F.c[2]) * F.s;
    return o;
  }
  /** The layers' offset (Σ strength × offsets) at a base point, added into out at o. */
  offsetAt(x, y, z, out, o = 0) {
    const q = this.lat(x, y, z, (this._q ??= [0, 0, 0]));
    for (const l of this.doc.layers) if (l.k) l.field.sample(q[0], q[1], q[2], out, o, l.k);
  }
  /**
   * A dab's moves (each [base x, y, z, dx, dy, dz]) into the active layer: spread over the cells round
   * each base point, each cell moved by the weighted mean of what its vertices asked (÷ the layer's
   * strength: what shows is × it). → false when no layer is active or its strength is 0.
   */
  write(moves) {
    const L = this.doc.layers[this.active];
    if (!L || !L.k) return false;
    const acc = new Map();
    const q = [0, 0, 0];
    const R = this.reach * this.frame.s; // (in the lattice)
    const r = Math.ceil(R / LAT.H);
    for (const [x, y, z, dx, dy, dz] of moves) {
      this.lat(x, y, z, q);
      const fx = (q[0] - LAT.O[0]) / LAT.H, fy = (q[1] - LAT.O[1]) / LAT.H, fz = (q[2] - LAT.O[2]) / LAT.H;
      const ix = Math.round(fx), iy = Math.round(fy), iz = Math.round(fz);
      for (let c = iz - r; c <= iz + r; c++)
        for (let b = iy - r; b <= iy + r; b++)
          for (let a = ix - r; a <= ix + r; a++) {
            if (a < 0 || b < 0 || c < 0 || a >= LAT.NX || b >= LAT.NY || c >= LAT.NZ) continue;
            const d = Math.hypot(a - fx, b - fy, c - fz) * LAT.H;
            if (d >= R) continue;
            const w = (1 - d / R) ** 2;
            const key = Field.key(a, b, c);
            let s = acc.get(key);
            if (!s) acc.set(key, (s = [0, 0, 0, 0]));
            s[0] += w * dx;
            s[1] += w * dy;
            s[2] += w * dz;
            s[3] += w;
          }
    }
    for (const [key, s] of acc) {
      this.doc.touch(L.field, key);
      const v = L.field.cellAt(key, true);
      for (let k = 0; k < 3; k++) v[k] += s[k] / s[3] / L.k;
    }
    return acc.size > 0;
  }
  /** As kept on its entry (design.layers). */
  toJSON() {
    return { frame: { c: this.frame.c.map((v) => +v.toFixed(6)), s: +this.frame.s.toFixed(6) }, active: this.active, layers: this.doc.layers.map((l) => ({ name: l.name, k: l.k, d: encodeField(l.field) })) };
  }
}
