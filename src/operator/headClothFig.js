/**
 * The head's soft skin as cloth on a mesh (FEAT-377, WP-HEADCLOTH): sim/headCloth.js's net of nodes stepped each frame
 * by the head's matrix, its offsets put on the mesh's positions on the CPU (and its normals by how the moved triangles'
 * normals changed, as operator/neckBend.js does), incrementally: the last frame's offsets off, this one's on, so what
 * else moves the same positions (the ICT head's expression shapes, its neck's correctives) stays theirs.
 *
 *   new SkinCloth({ geometry, pos, n, keep, P, frames, scale, tri, rest })
 *       geometry its positions and normals written; pos the head-local positions (the nodes and the binding; n of them,
 *       keep(i) the skin's); P the preset (rules presets.<id>); frames (9 a bound vertex: the head-local axes in the
 *       mesh's space; none: the same frame); scale(i) a vertex's share (the ICT neck's seam: none at its foot); tri the
 *       triangles (index array) for the normals; rest the mesh's rest positions (the normals' base)
 *     .step(M, dt)   a frame: M the head-local → world matrix (THREE.Matrix4 or its 16 elements) → the largest offset (m)
 *     .grab(p) / .pull(p) / .letGo()   the mouse's pull at world point p
 *     .stiffness(s)  × the springs
 *     .reapply()     its offsets again on a mesh put back to rest (IctHead.mix's)
 *     .dispose()     its offsets taken off
 *   new HeadClothOnFigure(fig, P)    the ICT head's own copy on an OperatorFigure (operator/ictHead.js; its face and the
 *       head and neck move, the eyes, teeth, gums and mouth's inside do not): .update(dt) after his update, before the
 *       frame is drawn; .shake(); .grab(p) etc. as SkinCloth's
 *   headMatrix(fig, out)             his head-local → world matrix now (operator/rig.js headPoint's frame)
 */
import * as THREE from 'three';
import { HEAD_CLOTH, clothNodes, makeHeadCloth, stepHeadCloth, nodeOffsets, bindSkin, skinOffsets, grabNode, pullTo, letGo, setStiffness, shakeAt } from '../sim/headCloth.js';
import { neckFrameOf, NECK_FOOT } from './ictHead.js';
import { SC } from './sculpt.js';

const sm01 = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));

export class SkinCloth {
  constructor({ geometry, pos, n, keep = null, P, frames = null, scale = null, tri = null, rest = null, stiffness = HEAD_CLOTH.stiffness.value }) {
    this.geometry = geometry;
    this.P = P;
    this.nodes = clothNodes(pos, n, P, keep);
    this.C = makeHeadCloth(this.nodes, { stiffness });
    this.B = bindSkin(this.nodes, pos, n, P, keep);
    const idx = this.B.idx, m = this.B.count;
    this.F = frames ? frames(idx) : null;
    this.s = scale ? Float32Array.from(idx, (i) => scale(i)) : null;
    this.off = new Float32Array(this.C.n * 3);
    this.local = new Float32Array(m * 3);
    this.d = new Float32Array(m * 3);
    this.dn = new Float32Array(m * 3);
    this.rest = rest ?? geometry.getAttribute('position').array.slice();
    this.lo = m ? idx[0] : 0;
    this.hi = m ? idx[m - 1] : -1;
    // (the triangles touching it, for its normals)
    if (tri) {
      const at = new Int32Array(this.rest.length / 3).fill(-1);
      idx.forEach((i, j) => (at[i] = j));
      const T = [];
      for (let t = 0; t < tri.length; t += 3) if (at[tri[t]] >= 0 || at[tri[t + 1]] >= 0 || at[tri[t + 2]] >= 0) T.push(tri[t], tri[t + 1], tri[t + 2]);
      this.tri = Uint32Array.from(T);
      this.at = at;
      this.Nr = this.normals(null);
    }
    this.on = false;
    this.max = 0;
  }
  /** Its vertices' summed face normals (area-weighted) with moves d (null: at rest). */
  normals(d) {
    const P = this.rest, at = this.at, T = this.tri, N = new Float32Array(this.B.count * 3), Q = (this._Q ??= new Float32Array(P.length));
    Q.set(P);
    if (d) for (let j = 0, I = this.B.idx; j < I.length; j++) (Q[I[j] * 3] += d[j * 3]), (Q[I[j] * 3 + 1] += d[j * 3 + 1]), (Q[I[j] * 3 + 2] += d[j * 3 + 2]);
    for (let t = 0; t < T.length; t += 3) {
      const a = T[t] * 3, b = T[t + 1] * 3, c = T[t + 2] * 3;
      const ux = Q[b] - Q[a], uy = Q[b + 1] - Q[a + 1], uz = Q[b + 2] - Q[a + 2];
      const vx = Q[c] - Q[a], vy = Q[c + 1] - Q[a + 1], vz = Q[c + 2] - Q[a + 2];
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      let j = at[T[t]];
      if (j >= 0) (N[j * 3] += nx), (N[j * 3 + 1] += ny), (N[j * 3 + 2] += nz);
      j = at[T[t + 1]];
      if (j >= 0) (N[j * 3] += nx), (N[j * 3 + 1] += ny), (N[j * 3 + 2] += nz);
      j = at[T[t + 2]];
      if (j >= 0) (N[j * 3] += nx), (N[j * 3 + 1] += ny), (N[j * 3 + 2] += nz);
    }
    for (let j = 0; j < N.length; j += 3) {
      const l = Math.hypot(N[j], N[j + 1], N[j + 2]) || 1;
      N[j] /= l, N[j + 1] /= l, N[j + 2] /= l;
    }
    return N;
  }
  stiffness(s) {
    setStiffness(this.C, s);
  }
  /** A frame of dt s with the head's matrix M (head-local → world). → the largest offset (m). */
  step(M, dt) {
    stepHeadCloth(this.C, M.elements ?? M, dt);
    nodeOffsets(this.C, this.off);
    skinOffsets(this.B, this.off, this.local);
    const idx = this.B.idx, L = this.local, F = this.F, S = this.s, m = this.B.count, d = new Float32Array(m * 3);
    let max = 0;
    for (let j = 0; j < m; j++) {
      const w = S ? S[j] : 1, x = L[j * 3] * w, y = L[j * 3 + 1] * w, z = L[j * 3 + 2] * w;
      if (F) {
        const o = j * 9;
        for (let k = 0; k < 3; k++) d[j * 3 + k] = F[o + k] * x + F[o + 3 + k] * y + F[o + 6 + k] * z;
      } else (d[j * 3] = x), (d[j * 3 + 1] = y), (d[j * 3 + 2] = z);
      const a = Math.abs(x) + Math.abs(y) + Math.abs(z);
      if (a > max) max = a;
    }
    // (still and at rest: nothing to write, the last moves already off)
    const moving = max > 2e-5;
    if (!moving && !this.on) return (this.max = 0);
    const g = this.geometry, P = g.getAttribute('position'), Nn = g.getAttribute('normal'), p = P.array, nn = Nn?.array;
    let dn = this.dn;
    if (this.tri && nn) {
      dn = new Float32Array(m * 3);
      if (moving) {
        const Nd = this.normals(d), Nr = this.Nr;
        for (let k = 0; k < dn.length; k++) dn[k] = Nd[k] - Nr[k];
      }
    }
    for (let j = 0; j < m; j++) {
      const i = idx[j] * 3;
      for (let k = 0; k < 3; k++) {
        p[i + k] += d[j * 3 + k] - this.d[j * 3 + k];
        if (nn && this.tri) nn[i + k] += dn[j * 3 + k] - this.dn[j * 3 + k];
      }
    }
    this.d = d;
    if (this.tri) this.dn = dn;
    this.on = moving;
    for (const A of nn && this.tri ? [P, Nn] : [P]) {
      A.addUpdateRange?.(this.lo * 3, (this.hi - this.lo + 1) * 3);
      A.needsUpdate = true;
    }
    return (this.max = max);
  }
  /** The node nearest world point p grabbed (→ its index, -1 none), pulled to p as it moves; let go. */
  grab(p) {
    this.grabbed = grabNode(this.C, p.toArray ? p.toArray() : p);
    if (this.grabbed >= 0) pullTo(this.C, this.grabbed, p.toArray ? p.toArray() : p);
    return this.grabbed;
  }
  pull(p) {
    if (this.grabbed >= 0) pullTo(this.C, this.grabbed, p.toArray ? p.toArray() : p);
  }
  letGo() {
    this.grabbed = -1;
    letGo(this.C);
  }
  /** Where the grabbed node sits on the skull now (world; for the drag's plane), or null. */
  grabbedAt(out = new THREE.Vector3()) {
    const i = this.grabbed;
    return i >= 0 ? out.fromArray(this.C.A, i * 3) : null;
  }
  /** Its offsets again on a mesh put back to rest. */
  reapply() {
    if (!this.on) return;
    const g = this.geometry, p = g.getAttribute('position').array, nn = g.getAttribute('normal')?.array;
    for (let j = 0; j < this.B.count; j++) {
      const i = this.B.idx[j] * 3;
      for (let k = 0; k < 3; k++) {
        p[i + k] += this.d[j * 3 + k];
        if (nn && this.tri) nn[i + k] += this.dn[j * 3 + k];
      }
    }
  }
  /** Its offsets taken off the mesh. */
  dispose() {
    if (!this.on) return;
    const g = this.geometry, p = g.getAttribute('position'), nn = g.getAttribute('normal');
    for (let j = 0; j < this.B.count; j++) {
      const i = this.B.idx[j] * 3;
      for (let k = 0; k < 3; k++) {
        p.array[i + k] -= this.d[j * 3 + k];
        if (nn && this.tri) nn.array[i + k] -= this.dn[j * 3 + k];
      }
    }
    this.d.fill(0), this.dn.fill(0);
    this.on = false;
    p.needsUpdate = true;
    if (nn) nn.needsUpdate = true;
  }
}

const _o = new THREE.Vector3(), _a = new THREE.Vector3();
/** His head-local → world matrix now (his head bone's, through the head's frame: operator/rig.js headPoint). */
export function headMatrix(fig, out = new THREE.Matrix4()) {
  fig.headPoint(0, 0, 0, _o);
  const e = out.elements;
  for (let c = 0; c < 3; c++) {
    fig.headPoint(c === 0 ? 1 : 0, c === 1 ? 1 : 0, c === 2 ? 1 : 0, _a).sub(_o);
    (e[c * 4] = _a.x), (e[c * 4 + 1] = _a.y), (e[c * 4 + 2] = _a.z), (e[c * 4 + 3] = 0);
  }
  (e[12] = _o.x), (e[13] = _o.y), (e[14] = _o.z), (e[15] = 1);
  return out;
}

/** The ICT head's parts that move as skin: its face and its head and neck (operator/ictHead.js ICT_PARTS' first two). */
const skinPart = (I) => I.skinEnd;

/**
 * The cloth on an OperatorFigure's own ICT head (his close rung). Its offsets are the head's frame's turned to the
 * figure's bind space by each vertex's frame down the neck (ictHead.js neckFrameOf), none at the neck's foot (it is
 * skinned as the body it goes into: the seam stays closed).
 */
export class HeadClothOnFigure {
  constructor(fig, P = HEAD_CLOTH.presets.human) {
    this.fig = fig;
    this.P = P;
    this.M = new THREE.Matrix4();
    this.sc = null;
    this.I = null;
    this.k = HEAD_CLOTH.stiffness.value;
    this.shakeT = -1;
    this.q = new THREE.Quaternion();
  }
  /** (update's) bound to his own head as it is now (made again when it is rebuilt: a new face, a new copy). */
  bind() {
    const I = this.fig.ictHead;
    if (I === this.I && I?.P0 === this.P0) return this.sc;
    if (this.I?.skinCloth === this.sc && this.I) this.I.skinCloth = null;
    this.I = I;
    this.P0 = I?.P0 ?? null;
    this.sc = null;
    if (!I) return null;
    const H = I.H, end = skinPart(I), P0 = I.P0;
    this.sc = new SkinCloth({
      geometry: I.geometry, pos: H, n: end, P: this.P, rest: P0, tri: I.D.idx, stiffness: this.k,
      frames: (idx) => {
        const F = new Float32Array(idx.length * 9), f = {};
        idx.forEach((i, j) => (neckFrameOf(H[i * 3 + 1], H[i * 3 + 2], f), F.set(f.x, j * 9), F.set(f.y, j * 9 + 3), F.set(f.z, j * 9 + 6)));
        return F;
      },
      scale: (i) => sm01((P0[i * 3 + 1] - NECK_FOOT.top - 0.004) / 0.03),
    });
    // (IctHead.mix puts the mesh back to rest now and then: its moves again then, as the neck's correctives)
    I.skinCloth = this.sc;
    return this.sc;
  }
  stiffness(s) {
    this.k = s;
    this.sc?.stiffness(s);
  }
  /** His head shaken (the preset's shake: about its axis, eased in and out). */
  shake() {
    this.shakeT = 0;
  }
  /** (update's) the shake on his head bone over the clip's pose (his own update put it there; when he is still, the last shake taken off first). */
  shakeStep(dt) {
    const b = this.fig.bones?.head;
    if (!b) return;
    if (this.lastQ && b.quaternion.equals(this.lastQ)) b.quaternion.copy(this.baseQ);
    this.lastQ = null;
    if (this.shakeT < 0) return;
    this.shakeT += dt;
    const S = this.P.shake, a = shakeAt(this.shakeT, S);
    if (this.shakeT > S.time) return void (this.shakeT = -1);
    // (the head's own axis in the bone's frame: the bone's frame is the figure's bind space, the head's is turned in it: sculpt.js P.H)
    const H = SC.P.H, ax = S.axis;
    const v = new THREE.Vector3(H.x[0] * ax[0] + H.y[0] * ax[1] + H.z[0] * ax[2], H.x[1] * ax[0] + H.y[1] * ax[1] + H.z[1] * ax[2], H.x[2] * ax[0] + H.y[2] * ax[1] + H.z[2] * ax[2]).normalize();
    this.baseQ = b.quaternion.clone();
    b.quaternion.multiply(this.q.setFromAxisAngle(v, a));
    this.lastQ = b.quaternion.clone();
  }
  /** A frame (after his update, before the frame is drawn): the shake, then the skin. → the largest offset (m). */
  update(dt) {
    const f = this.fig;
    this.shakeStep(dt);
    if (!f.ictOn || f.ictMesh?.geometry !== f.ictHead?.geometry) return 0;
    const sc = this.bind();
    if (!sc) return 0;
    f.group.updateMatrixWorld(true);
    return sc.step(headMatrix(f, this.M), dt);
  }
  grab(p) {
    return this.sc ? this.sc.grab(p) : -1;
  }
  pull(p) {
    this.sc?.pull(p);
  }
  letGo() {
    this.sc?.letGo();
  }
  grabbedAt(out) {
    return this.sc?.grabbedAt(out) ?? null;
  }
  dispose() {
    this.sc?.dispose();
    if (this.I) this.I.skinCloth = null;
    this.sc = this.I = null;
  }
}
