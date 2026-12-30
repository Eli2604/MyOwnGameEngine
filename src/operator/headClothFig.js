/**
 * The head's soft skin as cloth on a mesh (FEAT-377, WP-HEADCLOTH): sim/headCloth.js's net of nodes stepped each frame
 * by the head's matrix, its offsets put on the mesh's positions on the CPU (and its normals by how the moved triangles'
 * normals changed, as operator/neckBend.js does), incrementally: the last frame's offsets off, this one's on, so what
 * else moves the same positions (the ICT head's expression shapes, its neck's correctives) stays theirs.
 *
 *   new SkinCloth({ geometry, pos, n, keep, P, frames, scale, tri, rest, keepOut })
 *       geometry its positions and normals written; pos the head-local positions (the nodes and the binding; n of them,
 *       keep(i) the skin's); P the preset (rules presets.<id>); frames (9 a bound vertex: the head-local axes in the
 *       mesh's space; none: the same frame); scale(i) a vertex's share (the ICT neck's seam: none at its foot); tri the
 *       triangles (index array) for the normals; rest the mesh's rest positions (the normals' base); keepOut the teeth's
 *       keep-out (sim/headCloth.js teethKeepOut, head-local; none: the preset's teeth.fallback, WP-HEADCLOTH3); line the
 *       mouth's line (sim/headCloth.js mouthLineOf; none: the preset's lips.line): with a preset's lips (WP-HEADCLOTH4) the
 *       upper lip and the lower gathered, bound and pulled apart, the upper kept off the lower; jaw (WP-TEETHJAW) { rows (the
 *       lower teeth's vertex ranges), shapes (the jaw's expression shapes, { idx, d }), at (their indices in the weights
 *       .jaw is given) } with a keepOut of the rows apart (sim/headCloth.js teethRowsKeepOut): the lower row's carried by the jaw;
 *       eyes (WP-SKINCOLLIDE) the eyeballs' spheres ([{ c, r }], sim/headCloth.js eyeKeepOut; none: the preset's self.eyes.fallback):
 *       with a preset's self the skin kept off itself in its regions (setSelf: the rest normals from tri) and off the eyes
 *     .step(M, dt)   a frame: M the head-local → world matrix (THREE.Matrix4 or its 16 elements) → the largest offset (m)
 *     .grab(p) / .pull(p) / .letGo()   the mouse's pull at world point p
 *     .stiffness(s)  × the springs
 *     .collide(on)   the lips', the skin's self (WP-SKINCOLLIDE), the eyes' and the teeth's collisions on or off (the closest rung's alone)
 *     .jaw(W)        (WP-TEETHJAW) the jaw's pose: W the mesh's expression weights now (IctHead.weights); at the collide rung only
 *     .reapply()     its offsets again on a mesh put back to rest (IctHead.mix's)
 *     .dispose()     its offsets taken off
 *   new HeadClothOnFigure(fig, P)    the ICT head's own copy on an OperatorFigure (operator/ictHead.js; its face and the
 *       head and neck move, the eyes, teeth, gums and mouth's inside do not): .update(dt) after his update, before the
 *       frame is drawn; .shake(); .grab(p) etc. as SkinCloth's; his stiffness his body's (body.headSkin, WP-HEADCLOTH4:
 *       read again whenever his body's changes; .stiffness(s) sets it until then)
 *   headMatrix(fig, out)             his head-local → world matrix now (operator/rig.js headPoint's frame)
 *   headClothOf(fig, { manual })     his own HeadClothOnFigure (fig.headCloth, made when first asked); manual: a lab steps it
 *       (human.html: its .update(dt) after his update), so his own update leaves it alone
 *   figureSkinCloth(fig, dt, on, rung)   (operator/rig.js updateFace's, WP-HEADCLOTH2) the skin stepped on a game's or the
 *       Rig's figure: on while he wears his own moving ICT head at the close rung; the rules' game: a budget of figures a frame
 *       (those past it take turns), a still head's skin asleep; off the rung its moves taken off; the lips and the teeth
 *       collide at rung ≤ the rules' collide.rung only (WP-HEADCLOTH4; the skin's self and the eyes too, WP-SKINCOLLIDE). → the largest offset (m)
 *   SKIN_CLOTH_FRAME                 this frame's and last frame's counts (asking, stepped, slept, waiting): the tools, the tests
 */
import * as THREE from 'three';
import { HEAD_CLOTH, clothNodes, makeHeadCloth, stepHeadCloth, nodeOffsets, bindSkin, skinOffsets, grabNode, pullTo, letGo, setStiffness, shakeAt, teethKeepOut, teethRowsKeepOut, setKeepOut, lipSides, mouthLineOf, setLips, setCollide, collideAt, skinStiffOf, jawFit, setJaw, jawPose, jawDelta, nodeNormals, eyeKeepOut, setSelf } from '../sim/headCloth.js';
import { neckFrameOf, NECK_FOOT, ICT_LANDMARKS } from './ictHead.js';
import { SC } from './sculpt.js';
import { lod } from '../render/lod.js';

const sm01 = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
const _jd = [0, 0, 0];

export class SkinCloth {
  constructor({ geometry, pos, n, keep = null, P, frames = null, scale = null, tri = null, rest = null, stiffness = HEAD_CLOTH.stiffness.value, keepOut = null, line = null, jaw = null, eyes = null }) {
    this.geometry = geometry;
    this.P = P;
    // (WP-HEADCLOTH4: the upper lip and the lower apart: gathered, bound and pulled each on its own)
    const sides = P.lips ? lipSides(pos, n, P.lips, line, keep) : null;
    this.nodes = clothNodes(pos, n, P, keep, sides);
    this.C = makeHeadCloth(this.nodes, { stiffness });
    // (WP-HEADCLOTH3: the lips and cheeks kept off the teeth)
    if (P.teeth) setKeepOut(this.C, keepOut ?? P.teeth.fallback ?? null, P.teeth);
    // (WP-TEETHJAW: the lower teeth's keep-out carried by the jaw: its shapes fitted once, its pose each frame by .jaw)
    if (jaw?.shapes?.length && this.C.keep?.low) {
      setJaw(this.C, jawFit(pos, jaw.rows, jaw.shapes, this.nodes), P.teeth?.jaw);
      this.jawAt = Int32Array.from(jaw.at ?? jaw.shapes.map((_, k) => k));
      this.jawW = new Float32Array(this.jawAt.length);
    }
    // (WP-HEADCLOTH4: the upper lip kept off the lower)
    if (P.lips) setLips(this.C, P.lips);
    // (WP-SKINCOLLIDE: the skin off itself where it can fold (a cheek over the nose, the lids, the chin over the neck, the ears) and off the eyes)
    if (P.self) setSelf(this.C, P.self, { normals: tri ? nodeNormals(pos, tri, this.nodes) : null, eyes: eyes ?? P.self.eyes?.fallback ?? null });
    this.B = bindSkin(this.nodes, pos, n, P, keep, sides);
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
  /** The lips' and the teeth's collisions on or off (WP-HEADCLOTH4: the closest rung's alone). */
  collide(on) {
    setCollide(this.C, on);
  }
  /** (WP-TEETHJAW) the jaw's pose: W the mesh's expression weights now (its jaw's shapes' read at .jawAt); none past the collide rung. → whether it did work. */
  jaw(W) {
    if (!this.jawAt || !W) return false;
    for (let k = 0; k < this.jawAt.length; k++) this.jawW[k] = W[this.jawAt[k]] ?? 0;
    return jawPose(this.C, this.jawW);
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
    if (!(i >= 0)) return null;
    out.fromArray(this.C.A, i * 3);
    // (WP-TEETHJAW: with the jaw open, where the mesh shows it: its shapes' move, by the head's matrix)
    if (this.C.jaw?.on) {
      const d = jawDelta(this.C, i, _jd), M = this.C.M;
      out.x += M[0] * d[0] + M[4] * d[1] + M[8] * d[2], out.y += M[1] * d[0] + M[5] * d[1] + M[9] * d[2], out.z += M[2] * d[0] + M[6] * d[1] + M[10] * d[2];
    }
    return out;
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
    // (WP-HEADCLOTH4: his body's head skin's stiffness, read again when it changes: bodyStiff)
    this.bodyK = null;
    this.shakeT = -1;
    this.q = new THREE.Quaternion();
    this.vmax = Infinity;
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
    const H = I.H, end = skinPart(I), P0 = I.P0, T = this.P.teeth, tp = T ? I.D.parts.find((p) => p.name === T.part) : null;
    // (WP-TEETHJAW: the jaw's shapes his head has, by the rules' names)
    const J = T?.jaw && I.D.teeth?.length ? (T.jaw.shapes ?? []).map((nm) => I.D.byName?.[nm]).filter((e) => e != null) : null;
    const K = !tp ? null : J?.length ? teethRowsKeepOut(H, I.D.teeth, T.jaw.row, T) : teethKeepOut(H, tp.s, tp.c, T);
    this.sc = new SkinCloth({
      geometry: I.geometry, pos: H, n: end, P: this.P, rest: P0, tri: I.D.idx, stiffness: this.k,
      // (WP-HEADCLOTH3: his own teeth's keep-out, read off his head's teeth as built; WP-TEETHJAW: the rows apart, the lower's on the jaw)
      keepOut: K,
      jaw: K?.lower && J ? { rows: K.rows, shapes: J.map((e) => I.D.exprs[e]), at: J } : null,
      // (WP-HEADCLOTH4: his own mouth's line, from his head's landmarks)
      line: mouthLineOf(H, ICT_LANDMARKS),
      // (WP-SKINCOLLIDE: his own eyeballs' spheres, read off his head as built)
      eyes: this.eyesOf(I, H),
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
  /** (bind's, WP-SKINCOLLIDE) his eyeballs' keep-outs from his head's eye parts (the rules' self.eyes.parts), null without them. */
  eyesOf(I, H) {
    const E = this.P.self?.eyes;
    if (!E?.parts) return null;
    const out = E.parts.map((nm) => I.D.parts.find((p) => p.name === nm)).filter(Boolean).map((p) => eyeKeepOut(H, p.s, p.c, E.pad ?? 0)).filter(Boolean);
    return out.length ? out : null;
  }
  stiffness(s) {
    this.k = s;
    this.sc?.stiffness(s);
  }
  /** (update's, gameStep's) his body's head skin's stiffness (body.headSkin), when his body's has changed since it was last read. */
  bodyStiff() {
    const k = skinStiffOf(this.fig.body);
    if (k !== this.bodyK) (this.bodyK = k), this.stiffness(k);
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
  /**
   * (figureSkinCloth's) a game's frame of dt s: the shake, then the skin, his matrices brought up to date along his head's
   * chain only (headPoint: the bone and its parents, not his whole tree as update's); asleep (the rules' game.sleep) while his
   * head is still and his skin settled. → the largest offset (m).
   */
  gameStep(dt, rung = 0) {
    const f = this.fig, Z = HEAD_CLOTH.game.sleep;
    this.shakeStep(dt);
    this.bodyStiff();
    const sc = this.bind();
    if (!sc) return 0;
    // (WP-HEADCLOTH4: the lips and the teeth collide at the closest rung only, WP-SKINCOLLIDE the skin's self and the eyes with them; WP-TEETHJAW: the lower teeth's keep-out on his jaw there)
    sc.collide(collideAt(rung));
    sc.jaw(this.I?.weights);
    const M = headMatrix(f, this.M).elements, C = sc.C;
    if (C.has && this.shakeT < 0 && !C.pull && this.vmax < Z.speed) {
      // (how far his head moved since the skin's last step: the place, and each axis at a head's radius)
      const P = C.M;
      let mv = Math.abs(M[12] - P[12]) + Math.abs(M[13] - P[13]) + Math.abs(M[14] - P[14]);
      for (let k = 0; k < 11; k++) if (k % 4 !== 3) mv = Math.max(mv, Math.abs(M[k] - P[k]) * 0.1);
      if ((this.still = (this.still ?? 0) + 1) >= Z.frames && mv <= Z.move) return (this.slept = true), 0;
    } else this.still = 0;
    this.slept = false;
    const max = sc.step(M, dt), v = C.v;
    // (its fastest node: settled under the rules' speed, it may sleep; its sag under gravity kept as it is)
    let vm = 0;
    for (let k = 0; k < v.length; k++) if (Math.abs(v[k]) > vm) vm = Math.abs(v[k]);
    this.vmax = vm;
    return max;
  }
  /** (figureSkinCloth's) his skin's moves taken off and its net put back on the skull (off the close rung: none while away). */
  rest() {
    if (!this.sc) return;
    this.sc.dispose();
    this.sc.max = 0;
    this.sc.C.has = false;
    this.sc.C.pull = null;
    this.still = 0;
    this.vmax = Infinity;
  }
  /** A frame (after his update, before the frame is drawn): the shake, then the skin. → the largest offset (m). */
  update(dt) {
    const f = this.fig;
    this.shakeStep(dt);
    if (!f.ictOn || f.ictMesh?.geometry !== f.ictHead?.geometry) return 0;
    this.bodyStiff();
    const sc = this.bind();
    if (!sc) return 0;
    // (a lab's close-up: the closest rung's collisions; WP-TEETHJAW: the lower teeth's keep-out on his jaw)
    sc.collide(true);
    sc.jaw(this.I?.weights);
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

/** This frame's and last frame's counts of figureSkinCloth (asking: figures at the close rung wanting it, past the held; stepped (the held too); slept; waiting their turn; held in a close-up). */
export const SKIN_CLOTH_FRAME = { serial: 0, lodFrame: -1, asking: 0, stepped: 0, slept: 0, waiting: 0, held: 0, next: 0, last: { asking: 0, stepped: 0, slept: 0, waiting: 0, held: 0 } };

/** His own HeadClothOnFigure (made when first asked); manual: a lab steps it, his own update does not. */
export function headClothOf(fig, { manual } = {}) {
  const hc = (fig.headCloth ??= new HeadClothOnFigure(fig));
  if (manual != null) hc.manual = !!manual;
  return hc;
}

/** (figureSkinCloth's) a new frame: lod's frame moved (the view's), or a figure asked twice in one (a lab, a test: no view). */
function beginFrame(F) {
  F.last = { asking: F.asking, stepped: F.stepped, slept: F.slept, waiting: F.waiting, held: F.held };
  F.asking = F.stepped = F.slept = F.waiting = F.held = 0;
  F.serial++;
  F.lodFrame = lod.frame;
}

/**
 * (operator/rig.js updateFace's, WP-HEADCLOTH2) the head's skin as cloth on a game's or the Rig's figure this frame: on while
 * he wears his own moving ICT head at the close rung (the near rung's head is a still copy shared by every figure of his
 * face; the far rungs' the sculpted head). The rules' game: off, none; a budget of figures stepped a frame, those past it
 * stepped by turns (every ceil(asking ÷ budget) frames, with the time since their last step); one held in a close-up
 * (faceCloseUp: the Rig's sculpt mode) or pulled (the Rig's pull) every frame, uncounted; a lab's (manual) left to the lab. Off the rung, his skin's
 * moves taken off. A figure that never had it pays a property read. rung (render/people.js RUNG): his lips and teeth collide at
 * the rules' collide.rung or closer (WP-HEADCLOTH4; held in a close-up or pulled: the closest). → the largest offset (m).
 */
export function figureSkinCloth(fig, dt, on, rung = 0) {
  let hc = fig.headCloth;
  const G = HEAD_CLOTH.game;
  if (!on || !G?.on) {
    if (hc && !hc.manual && hc.sc?.C.has) hc.rest();
    return 0;
  }
  if (hc?.manual) return 0;
  hc ??= headClothOf(fig);
  const F = SKIN_CLOTH_FRAME;
  if (F.lodFrame !== lod.frame || hc.seen === F.serial) beginFrame(F);
  hc.seen = F.serial;
  hc.owed = (hc.owed ?? 0) + dt;
  // (a figure whose skin is pulled (the Rig's pull, WP-HEADCLOTH3) held as a close-up is: every frame)
  if (fig.faceCloseUp || hc.sc?.C.pull) F.held++;
  else {
    hc.turn ??= F.next++;
    F.asking++;
    const every = Math.max(1, Math.ceil(F.last.asking / Math.max(1, G.budget)));
    if ((F.serial + hc.turn) % every !== 0) return F.waiting++, fig.headCloth.sc?.max ?? 0;
  }
  const t = Math.min(hc.owed, 0.1);
  hc.owed = 0;
  const max = hc.gameStep(t, fig.faceCloseUp || hc.sc?.C.pull ? 0 : rung);
  if (hc.slept) F.slept++;
  else F.stepped++;
  return max;
}
