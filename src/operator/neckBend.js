/**
 * The close head's neck answering its turn (FEAT-351, WP-NECKTURN): sim/neckTurn.js's correctives (the
 * sternocleidomastoid standing out on the side turned from, the skin folding on the side turned to and under the chin
 * looking down, the throat stretched looking up, the Adam's apple moving) on an IctHead's own copy (operator/ictHead.js),
 * on the CPU, only when the turn moved by more than the rules' step; the near rung's shared still copy and the far
 * meshes never (nothing new there). The neck's muscles and Adam's apple (sim/headShape.js, FEAT-349) scale theirs.
 *
 * The region: the head's skin below the rules' top (head-local), eased in under it, and in the figure's space none at
 * the neck's foot (NECK_FOOT.top + seamGap, eased in over seamFade): the foot is skinned as the body it goes into
 * (ictHead.js seamSkin), so the seam stays closed whatever the turn. Moves are head-local, turned to the figure's bind
 * space by each vertex's frame (ictHead.js headToFigure's); the normals by how the moved triangles' normals changed
 * (the rest's own kept exactly at rest).
 *
 *   new NeckBend(head)        head: an IctHead (H head-local, P0, geometry, skinEnd)
 *   .set(turn, vals)          the correctives at turn [yaw, pitch, roll] (→ whether the mesh changed)
 *   .reapply()                (IctHead.mix's) its moves again after the mesh was put back to rest
 *   .count                    how many vertices it may move
 */
import { NECK_TURN, neckPulls, neckDelta } from '../sim/neckTurn.js';
import { NECK_FOOT, neckFrameOf } from './ictHead.js';

const sm01 = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));

export class NeckBend {
  constructor(head, R = NECK_TURN) {
    this.R = R;
    this.head = head;
    const H = head.H, P = head.P0, G = R.correct.region, end = head.skinEnd;
    const idx = [], wt = [];
    for (let i = 0; i < end; i++) {
      const y = H[i * 3 + 1];
      if (y >= G.top) continue;
      const w = sm01((G.top - y) / G.ease) * sm01((P[i * 3 + 1] - NECK_FOOT.top - G.seamGap) / G.seamFade);
      if (w <= 0) continue;
      idx.push(i);
      wt.push(w);
    }
    this.idx = Uint32Array.from(idx);
    this.w = Float32Array.from(wt);
    this.count = idx.length;
    // each vertex's frame (head-local to bind): the head's turned back to the body's down the neck
    const F = (this.F = new Float32Array(idx.length * 9)), f = {};
    for (let j = 0; j < idx.length; j++) {
      const i = idx[j];
      neckFrameOf(H[i * 3 + 1], H[i * 3 + 2], f);
      F.set(f.x, j * 9), F.set(f.y, j * 9 + 3), F.set(f.z, j * 9 + 6);
    }
    // the triangles touching it, and the rest's face normals summed at its vertices
    const at = new Int32Array(head.D.n).fill(-1);
    idx.forEach((i, j) => (at[i] = j));
    const I = head.D.idx, tri = [];
    for (let t = 0; t < I.length; t += 3) if (at[I[t]] >= 0 || at[I[t + 1]] >= 0 || at[I[t + 2]] >= 0) tri.push(I[t], I[t + 1], I[t + 2]);
    this.tri = Uint32Array.from(tri);
    this.at = at;
    this.Nr = this.normals(null);
    this.d = new Float32Array(idx.length * 3);
    this.dn = new Float32Array(idx.length * 3);
    this.turn = [0, 0, 0];
    this.vals = null;
    this.on = false;
  }
  /** Its vertices' summed face normals (area-weighted, as three's computeVertexNormals) with moves d (null: at rest). */
  normals(d) {
    const P = this.head.P0, at = this.at, T = this.tri, N = new Float32Array(this.idx.length * 3);
    const p = (v, k) => P[v * 3 + k] + (d && at[v] >= 0 ? d[at[v] * 3 + k] : 0);
    for (let t = 0; t < T.length; t += 3) {
      const a = T[t], b = T[t + 1], c = T[t + 2];
      const ux = p(b, 0) - p(a, 0), uy = p(b, 1) - p(a, 1), uz = p(b, 2) - p(a, 2);
      const vx = p(c, 0) - p(a, 0), vy = p(c, 1) - p(a, 1), vz = p(c, 2) - p(a, 2);
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      for (const v of [a, b, c]) {
        const j = at[v];
        if (j < 0) continue;
        N[j * 3] += nx;
        N[j * 3 + 1] += ny;
        N[j * 3 + 2] += nz;
      }
    }
    for (let j = 0; j < N.length; j += 3) {
      const l = Math.hypot(N[j], N[j + 1], N[j + 2]) || 1;
      N[j] /= l;
      N[j + 1] /= l;
      N[j + 2] /= l;
    }
    return N;
  }
  /** The correctives at turn (→ whether the mesh changed: only when it moved by more than the rules' step, or the values changed). */
  set(turn, vals = null) {
    const step = this.R.correct.step, T = this.turn;
    const same = vals === this.vals || JSON.stringify(vals) === JSON.stringify(this.vals);
    if (same && Math.abs(turn[0] - T[0]) < step && Math.abs(turn[1] - T[1]) < step && Math.abs(turn[2] - T[2]) < step) return false;
    const Q = neckPulls(turn, vals ?? {}, this.R);
    if (!Q.length && !this.on) {
      T[0] = turn[0], T[1] = turn[1], T[2] = turn[2];
      this.vals = vals;
      return false;
    }
    const g = this.head.geometry, p = g.getAttribute('position').array, nn = g.getAttribute('normal').array;
    const H = this.head.H, idx = this.idx, F = this.F, W = this.w;
    const d = new Float32Array(this.d.length), m = [0, 0, 0], tmp = [0, 0, 0];
    if (Q.length) for (let j = 0; j < idx.length; j++) {
      const i = idx[j];
      m[0] = m[1] = m[2] = 0;
      neckDelta(H[i * 3], H[i * 3 + 1], H[i * 3 + 2], Q, m, tmp);
      if (!m[0] && !m[1] && !m[2]) continue;
      const w = W[j], o = j * 9;
      for (let k = 0; k < 3; k++) d[j * 3 + k] = w * (F[o + k] * m[0] + F[o + 3 + k] * m[1] + F[o + 6 + k] * m[2]);
    }
    const Nd = Q.length ? this.normals(d) : this.Nr, Nr = this.Nr, dn = new Float32Array(d.length);
    for (let k = 0; k < dn.length; k++) dn[k] = Nd[k] - Nr[k];
    // (the last moves off, the new on)
    let lo = Infinity, hi = -1;
    for (let j = 0; j < idx.length; j++) {
      const i = idx[j] * 3;
      for (let k = 0; k < 3; k++) {
        p[i + k] += d[j * 3 + k] - this.d[j * 3 + k];
        nn[i + k] += dn[j * 3 + k] - this.dn[j * 3 + k];
      }
      lo = Math.min(lo, idx[j]);
      hi = Math.max(hi, idx[j]);
    }
    this.d = d;
    this.dn = dn;
    T[0] = turn[0], T[1] = turn[1], T[2] = turn[2];
    this.vals = vals;
    this.on = Q.length > 0;
    if (hi >= lo) for (const A of [g.getAttribute('position'), g.getAttribute('normal')]) {
      A.addUpdateRange?.(lo * 3, (hi - lo + 1) * 3);
      A.needsUpdate = true;
    }
    return true;
  }
  /** Its moves again on a mesh put back to rest (IctHead.mix's). */
  reapply() {
    if (!this.on) return;
    const g = this.head.geometry, p = g.getAttribute('position').array, nn = g.getAttribute('normal').array;
    for (let j = 0; j < this.idx.length; j++) {
      const i = this.idx[j] * 3;
      for (let k = 0; k < 3; k++) (p[i + k] += this.d[j * 3 + k]), (nn[i + k] += this.dn[j * 3 + k]);
    }
  }
}
