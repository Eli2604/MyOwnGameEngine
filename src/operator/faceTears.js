/**
 * Crying's tears on the face (FEAT-347, WP-FACEEMO): each eye's lacrimal lake fills while he cries (FaceAnim L[2], the tears
 * 0..1) and spills a drop at the inner corner or along the lower lid's rim; the drop runs down his face by gravity along its
 * surface (his head's skin at rest as a heightfield, head-local: the head tilted, the tears run the way it hangs), sticks
 * when it is too small for the slope (a bead), leaves a wet trail that shines and then dries, follows an earlier wet trail
 * where it meets one, and hangs at the jaw or the chin until it falls: a drop of the engine's own (render/bodyDrips.js, the
 * drops off wet people), through the figure's tearOut list (drainTears). The close rung only (rig.js updateFace, level 2):
 * mid and far heads keep the painted track (garment.js, uFL.z) at no cost. Its numbers: src/files/rules/face.json tears.
 *
 * The shader reads one array (uTD, TEAR_SLOTS vec4s): [0] the header (nodes, beads), then the trail's nodes (x, y, z
 * head-local at rest; w its wetness, negative where a trail starts: no segment from the node before), then the beads
 * (x, y, z, radius: the wells, the moving drops, the stuck and the hanging ones). garment.js skinSurf paints them.
 *
 *   TEARS                               the numbers
 *   TEAR_SLOTS                          the uniform's length (vec4s)
 *   segPoint(px, py, ax, ay, bx, by, o) the nearest point of a segment: o.t (0..1), o.d (m)
 *   faceHeightfield(H, n, keep)         the face's front as a grid (head-local z by x, y) from head-local points
 *   heightfieldOf(fig)                  his own (his ICT head's skin at rest), cached by its geometry
 *   TearSim                             one face's tears: step(dt, tears, g), pack(out)
 *   tearStep(fig, dt)                   (rig.js) his sim stepped with the head's gravity; uTD written; drips queued (tearOut)
 *   drainTears(fig, drips, parent, y0)  his queued drips spawned as falling drops (render/bodyDrips.js)
 *   TEAR_GLSL                           the fragment's part (skinSurf: h, ax, sc, sr, sh in scope)
 */
import * as THREE from 'three';
import FACE_RULES from '../files/rules/face.json' with { type: 'json' };
import { SC } from './sculpt.js';

export const TEARS = FACE_RULES.tears;
export const TEAR_SLOTS = 1 + TEARS.nodes + TEARS.beads;

/** The nearest point of segment A-B to P (2D): o.t its parameter (0..1, 0 for a point), o.d the distance. */
export function segPoint(px, py, ax, ay, bx, by, out = {}) {
  const dx = bx - ax, dy = by - ay, d2 = dx * dx + dy * dy;
  const t = d2 === 0 ? 0 : Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / d2));
  out.t = t;
  out.d = Math.hypot(px - ax - t * dx, py - ay - t * dy);
  return out;
}

/**
 * The face's front as a grid: for each cell of the box (S.x, S.y, cell S.cell) the frontmost head-local z of the points kept
 * (H: head-local x, y, z each; keep(i): the skin's), holes filled from their neighbours. → { x0, y0, c, nx, ny, z (NaN: none) }.
 */
export function faceHeightfield(H, n, keep = null, S = TEARS.surface) {
  const c = S.cell, x0 = S.x[0], y0 = S.y[0];
  const nx = Math.round((S.x[1] - x0) / c) + 1, ny = Math.round((S.y[1] - y0) / c) + 1;
  let z = new Float32Array(nx * ny).fill(NaN);
  for (let i = 0; i < n; i++) {
    if (keep && !keep(i)) continue;
    const ix = Math.round((H[i * 3] - x0) / c), iy = Math.round((H[i * 3 + 1] - y0) / c), hz = H[i * 3 + 2];
    if (ix < 0 || iy < 0 || ix >= nx || iy >= ny || hz < 0) continue;
    const k = iy * nx + ix;
    if (!(z[k] >= hz)) z[k] = hz;
  }
  // (the holes between the mesh's vertices: their neighbours' mean, twice)
  for (let pass = 0; pass < 2; pass++) {
    const o = z.slice();
    for (let iy = 0; iy < ny; iy++)
      for (let ix = 0; ix < nx; ix++) {
        const k = iy * nx + ix;
        if (!Number.isNaN(z[k])) continue;
        let s = 0, m = 0;
        for (let dy = -1; dy <= 1; dy++)
          for (let dx = -1; dx <= 1; dx++) {
            const jx = ix + dx, jy = iy + dy;
            if (jx < 0 || jy < 0 || jx >= nx || jy >= ny) continue;
            const v = z[jy * nx + jx];
            if (!Number.isNaN(v)) (s += v), m++;
          }
        if (m >= 3) o[k] = s / m;
      }
    z = o;
  }
  return { x0, y0, c, nx, ny, z };
}

/** The heightfield's z at (x, y) (bilinear; NaN off it or by a hole). */
export function hfZ(F, x, y) {
  const fx = (x - F.x0) / F.c, fy = (y - F.y0) / F.c;
  const ix = Math.floor(fx), iy = Math.floor(fy);
  if (ix < 0 || iy < 0 || ix >= F.nx - 1 || iy >= F.ny - 1) return NaN;
  const u = fx - ix, v = fy - iy, k = iy * F.nx + ix, Z = F.z;
  return (Z[k] * (1 - u) + Z[k + 1] * u) * (1 - v) + (Z[k + F.nx] * (1 - u) + Z[k + F.nx + 1] * u) * v;
}

/** A small seeded random (0..1). */
const rnd = (s) => {
  let a = s >>> 0 || 1;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

/**
 * One face's tears. step(dt, tears 0..1, g: gravity in the head's frame [x, y, z], unit) moves them; drips: the drops that fell
 * this step ([{ p: [x, y, z] head-local, vol }], taken by the caller); pack(out) writes the shader's array.
 */
export class TearSim {
  constructor(F, seed = 1, T = TEARS) {
    this.F = F;
    this.T = T;
    this.rand = rnd(seed * 7919 + 13);
    this.wells = [0, 0]; // (his left eye +x, his right)
    this.next = [T.well.release, T.well.release];
    this.drops = []; // { x, y, z, vol, track, state: 'run' | 'stuck' | 'hang', hangT, side }
    this.tracks = []; // { side, nodes: [{ x, y, z, w, brk }] }
    this.drips = [];
    this.t = 0;
    this._s = {};
  }
  get active() {
    return this.drops.length > 0 || this.tracks.length > 0 || this.wells[0] > 0.02 || this.wells[1] > 0.02;
  }
  /** (step's) the surface's normal at (x, y): from the heightfield's slope; null off it. */
  normal(x, y, out) {
    const F = this.F, e = F.c;
    const zx = (hfZ(F, x + e, y) - hfZ(F, x - e, y)) / (2 * e), zy = (hfZ(F, x, y + e) - hfZ(F, x, y - e)) / (2 * e);
    if (!Number.isFinite(zx) || !Number.isFinite(zy)) return null;
    const l = Math.hypot(zx, zy, 1);
    out[0] = -zx / l;
    out[1] = -zy / l;
    out[2] = 1 / l;
    return out;
  }
  nodeCount() {
    let n = 0;
    for (const t of this.tracks) n += t.nodes.length;
    return n;
  }
  addNode(track, x, y, z) {
    track.nodes.push({ x, y, z, w: 1, brk: false });
    // (over the shader's capacity: the driest node anywhere goes, its trail broken there)
    while (this.nodeCount() > this.T.nodes) {
      let best = null, bw = 2;
      for (const t of this.tracks) for (let i = 0; i < t.nodes.length; i++) if (t.nodes[i].w < bw && !(t === track && i === t.nodes.length - 1)) (bw = t.nodes[i].w), (best = [t, i]);
      if (!best) break;
      const [t, i] = best;
      t.nodes.splice(i, 1);
      if (t.nodes[i]) t.nodes[i].brk = true;
    }
  }
  spill(side) {
    const W = this.T.well, r = this.rand();
    let k = 0;
    for (let a = 0, i = 0; i < W.weights.length; i++) if (r < (a += W.weights[i])) {
      k = i;
      break;
    }
    const [ax, y] = W.at[k], x = side === 0 ? ax : -ax;
    const z = hfZ(this.F, x, y);
    if (!Number.isFinite(z)) return;
    const track = { side, nodes: [] };
    this.tracks.push(track);
    this.addNode(track, x, y, z);
    this.drops.push({ x, y, z, vol: W.release, track, state: 'run', hangT: 0, side, own: track, dir: [0, -1] });
  }
  /** (step's) the nearest wet trail of another track within follow: { track, i (its segment's lower node), t, d, cx, cy } or null. */
  nearTrail(d) {
    const fol = this.T.drop.follow, s = this._s;
    let best = null;
    for (const tr of this.tracks) {
      if (tr === d.track || tr.side !== d.side) continue;
      const N = tr.nodes;
      for (let i = 1; i < N.length; i++) {
        if (N[i].brk || N[i].w <= 0) continue;
        segPoint(d.x, d.y, N[i - 1].x, N[i - 1].y, N[i].x, N[i].y, s);
        if (s.d < fol && (!best || s.d < best.d)) best = { track: tr, i, t: s.t, d: s.d, cx: N[i - 1].x + (N[i].x - N[i - 1].x) * s.t, cy: N[i - 1].y + (N[i].y - N[i - 1].y) * s.t };
      }
    }
    return best;
  }
  step(dt, tears, g = [0, -1, 0]) {
    const T = this.T, Dr = T.drop, Tr = T.trail, Dp = T.drip;
    this.t += dt;
    // the lakes: filled while he cries, dried slowly when he stops
    for (let s = 0; s < 2; s++) {
      if (tears > 0.01) {
        this.wells[s] += T.well.rate * tears * dt * (0.8 + 0.4 * this.rand());
        if (this.wells[s] >= this.next[s]) {
          this.wells[s] = 0;
          this.next[s] = T.well.release * (1 + T.well.jitter * (2 * this.rand() - 1));
          this.spill(s);
        }
      } else this.wells[s] = Math.max(0, this.wells[s] - dt * 0.05);
    }
    // the drops
    const n = [0, 0, 1], sub = Math.max(1, Math.min(12, Math.ceil((Dr.speed * dt) / Dr.step)));
    for (let k = this.drops.length - 1; k >= 0; k--) {
      const d = this.drops[k];
      if (d.state === 'stuck') {
        d.vol -= dt / Tr.dry; // (a bead drying where it stopped)
        if (d.vol <= 0.02) this.drops.splice(k, 1);
        continue;
      }
      if (d.state === 'hang') {
        d.hangT -= dt;
        if (d.hangT <= 0 || d.vol >= Dp.maxVol) this.fall(k);
        continue;
      }
      for (let j = 0; j < sub && d.state === 'run'; j++) this.run(d, dt / sub, g, n);
      if (d.state === 'gone') this.fall(k);
    }
    // the stuck beads taken up by a drop running into them; a drop reaching a hanging one joins it
    for (const a of this.drops) {
      if (a.state !== 'run') continue;
      for (let k = this.drops.length - 1; k >= 0; k--) {
        const b = this.drops[k];
        if (b === a || b.side !== a.side || b.state === 'merged' || (b.state === 'run' && b.vol > a.vol)) continue;
        if (Math.hypot(a.x - b.x, a.y - b.y) < 0.0025 + T.bead.r * Math.cbrt(Math.max(b.vol, 0))) {
          if (b.state === 'hang') (b.vol += a.vol), (a.state = 'merged');
          else if (b.state === 'run') (a.vol += b.vol), (b.state = 'merged');
          else (a.vol += b.vol), this.drops.splice(k, 1);
          break;
        }
      }
    }
    for (let k = this.drops.length - 1; k >= 0; k--) if (this.drops[k].state === 'merged') this.drops.splice(k, 1);
    // the trails drying
    for (let i = this.tracks.length - 1; i >= 0; i--) {
      const t = this.tracks[i];
      for (let j = t.nodes.length - 1; j >= 0; j--) {
        const N = t.nodes[j];
        N.w -= dt / Tr.dry;
        if (N.w <= 0) {
          t.nodes.splice(j, 1);
          if (t.nodes[j]) t.nodes[j].brk = true;
        }
      }
      if (!t.nodes.length && !this.drops.some((d) => d.track === t)) this.tracks.splice(i, 1);
    }
  }
  /** (step's) a running drop moved one sub-step: by the slope's pull, down a wet trail it meets, laying its own. */
  run(d, dt, g, n) {
    const T = this.T, Dr = T.drop, Tr = T.trail, Dp = T.drip;
    if (!this.normal(d.x, d.y, n)) return void (d.state = 'gone');
    const gn = g[0] * n[0] + g[1] * n[1] + g[2] * n[2];
    // (facing down past hang: under the jaw or the chin: it hangs there and falls)
    const low = d.y < Dp.below;
    if (gn > Dp.hang && low) return void ((d.state = 'hang'), (d.hangT = Dp.hangT[0] + (Dp.hangT[1] - Dp.hangT[0]) * this.rand()));
    let tx = g[0] - gn * n[0], ty = g[1] - gn * n[1];
    // (above the mouth a down-facing patch (under the nose's wing) is run round: gravity's own way across it)
    if (!low && gn > Dp.hang) (tx = g[0]), (ty = g[1]);
    const pull = Math.hypot(tx, ty, g[2] - gn * n[2]);
    const tr = this.nearTrail(d);
    const pin = Dr.pin * (tr ? 0.5 : 1);
    if (pull * d.vol < pin + 1e-4) {
      d.state = 'stuck';
      return;
    }
    const sp = Dr.speed * Math.min(1, (pull * d.vol - pin) / Math.max(1e-6, 1 - pin));
    let l = Math.hypot(tx, ty) || 1;
    tx /= l;
    ty /= l;
    // its weave: the skin's own small relief turning it a little this way and that
    const wv = Dr.wander * Math.sin(this.t * 3.1 + d.side * 2 + d.x * 900) * 0.5;
    tx += -ty * wv;
    ty += tx * wv;
    if (tr) {
      // (down the trail it met: along its segment, drawn onto it, the trail wet again)
      const N = tr.track.nodes, A = N[tr.i - 1], B = N[tr.i];
      const sx = B.x - A.x, sy = B.y - A.y, sl = Math.hypot(sx, sy) || 1;
      tx = tx * 0.2 + (sx / sl) * 0.8;
      ty = ty * 0.2 + (sy / sl) * 0.8;
      d.x += (tr.cx - d.x) * 0.5;
      d.y += (tr.cy - d.y) * 0.5;
      A.w = B.w = 1;
      // (past the trail's end: it carries the trail on)
      if (tr.i === N.length - 1 && tr.t >= 0.999) {
        if (d.track !== tr.track && d.track.nodes.length <= 1) this.tracks.splice(this.tracks.indexOf(d.track), 1);
        d.track = tr.track;
      }
    }
    l = Math.hypot(tx, ty) || 1;
    const ds = sp * dt;
    const nx = d.x + (tx / l) * ds, ny = d.y + (ty / l) * ds, nz = hfZ(this.F, nx, ny);
    // (off the face, or over a cliff: the jaw's edge)
    if (!Number.isFinite(nz) || (low && (d.z - nz) / Math.max(ds, 1e-6) > Dp.cliff)) return void ((d.state = 'hang'), (d.hangT = Dp.hangT[0] * this.rand()));
    d.x = nx;
    d.y = ny;
    d.z = nz;
    d.vol -= Dr.loss * ds * (tr ? Dr.followK : 1);
    if (d.vol < Dr.minVol) d.state = 'stuck';
    // its trail: a node each spacing, or where it turns
    if (!tr || d.track === tr.track) {
      const N = d.track.nodes, L = N[N.length - 1];
      const dl = L ? Math.hypot(d.x - L.x, d.y - L.y) : Infinity;
      const pd = d.dir, turn = Math.abs(Math.atan2(pd[0] * ty - pd[1] * tx, pd[0] * tx + pd[1] * ty));
      if (dl > Tr.spacing || (dl > Tr.spacing * 0.4 && turn > Tr.turn)) {
        this.addNode(d.track, d.x, d.y, d.z);
        (pd[0] = tx / l), (pd[1] = ty / l);
      }
    }
  }
  /** (step's) a drop falls off his face: queued for the drops in the air (drips), its place the trail's last node. */
  fall(k) {
    const d = this.drops[k];
    this.drips.push({ p: [d.x, d.y, d.z], vol: Math.max(0.2, d.vol) });
    if (d.track.nodes.length) {
      const L = d.track.nodes[d.track.nodes.length - 1];
      if (Math.hypot(L.x - d.x, L.y - d.y) > 0.001) this.addNode(d.track, d.x, d.y, d.z);
    }
    this.drops.splice(k, 1);
  }
  /** The shader's array (TEAR_SLOTS vec4s): the header, the nodes (w < 0: a trail's start), the beads. */
  pack(out = new Float32Array(TEAR_SLOTS * 4)) {
    const T = this.T;
    out.fill(0);
    let i = 1;
    for (const t of this.tracks)
      t.nodes.forEach((N, j) => {
        if (i > T.nodes) return;
        // (FEAT-352: a node not a number left out: the shader's trail and its colour NaN with it)
        if (!Number.isFinite(N.x + N.y + N.z + N.w)) return;
        out.set([N.x, N.y, N.z, (j === 0 || N.brk ? -1 : 1) * Math.max(0.001, N.w)], i * 4);
        i++;
      });
    const nN = i - 1;
    let b = 0;
    const bead = (x, y, z, vol) => {
      if (b >= T.beads || !(vol > 0.02) || !Number.isFinite(x + y + z + vol)) return;
      out.set([x, y, z, T.bead.r * Math.cbrt(vol)], (1 + T.nodes + b) * 4);
      b++;
    };
    // (the wells first: the welling at the inner corner, his left eye +x)
    for (let s = 0; s < 2; s++) if (this.wells[s] > 0.15) {
      const [ax, y] = T.well.at[0], x = s === 0 ? ax : -ax, z = hfZ(this.F, x, y);
      if (Number.isFinite(z)) bead(x, y - 0.001, z, this.wells[s] * 0.8);
    }
    for (const d of this.drops) bead(d.x, d.y, d.z, d.vol);
    out[0] = nN;
    out[1] = b;
    return out;
  }
}

/* ---------- on a figure (rig.js) ---------- */

const HF = SC.P.H;
const HFS = new WeakMap();
/** His face's heightfield: his ICT head's skin at rest (aRest, the figure's bind place, taken to the head's frame; aId 1), cached. */
export function heightfieldOf(fig) {
  const g = fig.ictHead?.geometry ?? fig.ictMesh?.geometry ?? null;
  const R = g?.getAttribute?.('aRest')?.array, id = g?.getAttribute?.('aId')?.array;
  if (!R) return null;
  let F = HFS.get(g);
  if (!F) {
    const n = R.length / 3, H = new Float32Array(n * 3), o = HF.o, X = HF.x, Y = HF.y, Z = HF.z;
    for (let i = 0; i < n; i++) {
      const qx = R[i * 3] - o[0], qy = R[i * 3 + 1] - o[1], qz = R[i * 3 + 2] - o[2];
      H[i * 3] = qx * X[0] + qy * X[1] + qz * X[2];
      H[i * 3 + 1] = qx * Y[0] + qy * Y[1] + qz * Y[2];
      H[i * 3 + 2] = qx * Z[0] + qy * Z[1] + qz * Z[2];
    }
    F = faceHeightfield(H, n, id ? (i) => Math.round(id[i]) === 1 : null);
    HFS.set(g, F);
  }
  return F;
}

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _v = new THREE.Vector3(), _s = new THREE.Vector3(), _p = new THREE.Vector3();
/** (tearStep's) the head's skinning matrix (bind → world): his head bone's world matrix times its inverse at bind. */
function headSkin(fig, out) {
  const b = fig.bones?.head, S = fig.skel;
  const i = S ? S.bones.indexOf(b) : -1;
  if (!b || i < 0) return null;
  return out.multiplyMatrices(b.matrixWorld, S.boneInverses[i]);
}
/** A head-local point (at rest) in the world (his head's skinning): out. */
export function headToWorld(M, h, out) {
  const o = HF.o, X = HF.x, Y = HF.y, Z = HF.z;
  out.set(o[0] + h[0] * X[0] + h[1] * Y[0] + h[2] * Z[0], o[1] + h[0] * X[1] + h[1] * Y[1] + h[2] * Z[1], o[2] + h[0] * X[2] + h[1] * Y[2] + h[2] * Z[2]);
  return out.applyMatrix4(M);
}

/**
 * (rig.js updateFace, his face's level 2) his tears stepped: the sim made with his head's heightfield while he cries (or its
 * tears still run or dry), gravity taken into the head's frame, uTD written (the header's count 0 away from the close rung:
 * clearTears), the drops that fell queued in world space on fig.tearOut ([{ p, size }]: drainTears).
 */
export function tearStep(fig, dt) {
  const U = fig.mat?.userData?.garment?.uTD?.value;
  if (!U) return false;
  const tears = fig.face?.L?.[2] ?? 0;
  let S = fig.tearSim;
  if (!S) {
    if (tears < 0.05) return false;
    const F = heightfieldOf(fig);
    if (!F) return false;
    S = fig.tearSim = new TearSim(F, fig.face?.seed ?? 1);
  }
  const M = headSkin(fig, _m);
  let g = [0, -1, 0];
  if (M) {
    // (gravity in the head's frame: the world's down taken back through his head's turn into its bind place, then its axes)
    M.decompose(_p, _q, _s);
    _v.set(0, -1, 0).applyQuaternion(_q.invert());
    g = [_v.dot(_s.fromArray(HF.x)), _v.dot(_s.fromArray(HF.y)), _v.dot(_s.fromArray(HF.z))];
  }
  S.step(dt, tears, g);
  S.pack(U);
  if (S.drips.length) {
    const Q = (fig.tearOut ??= []);
    for (const d of S.drips) if (M && Q.length < 16) Q.push({ p: headToWorld(M, d.p, new THREE.Vector3()).toArray(), size: TEARS.drip.size * Math.cbrt(d.vol) });
    S.drips.length = 0;
  }
  if (!S.active && tears < 0.05) fig.tearSim = null;
  return true;
}
/** (rig.js, below the close rung) no tears drawn by the sim: the painted track again. */
export function clearTears(fig) {
  const U = fig.mat?.userData?.garment?.uTD?.value;
  if (U && U[0] !== 0) (U[0] = 0), (U[1] = 0);
}
/** His queued drips (tearOut) as falling drops (a render/bodyDrips.js BodyDrips) in parent's frame, to the floor at y0. */
export function drainTears(fig, drips, parent, y0 = 0) {
  const Q = fig?.tearOut;
  if (!Q?.length) return 0;
  const n = Q.length;
  for (const d of Q) {
    _v.fromArray(d.p);
    parent?.worldToLocal?.(_v);
    drips.spawn([_v.x, _v.y, _v.z], [0, -0.05, 0], y0, d.size, 1.4, 0.55);
  }
  Q.length = 0;
  return n;
}

/* ---------- the fragment ---------- */

const f = (v) => {
  const s = (+v).toFixed(6).replace(/0+$/, '');
  return s.endsWith('.') ? s + '0' : s;
};
const TT = TEARS.trail, TB = TEARS.bead;
/**
 * In skinSurf (h, ax, sc, sr, sh in scope), the close rung's tears from uTD: each trail's segments wet (darker, glossy) by their
 * wetness within width of them (and near their depth: not through the head), each bead a raised, glassy lens. → tw (0..1) set.
 */
export const TEAR_GLSL = `float tw=0.;
 if(uTD[0].x>.5&&h.z>.02&&ax<.085){
  int nN=int(uTD[0].x+.5),nB=int(uTD[0].y+.5);
  for(int i=2;i<=${TEARS.nodes};i++){if(i>nN)break;vec4 b=uTD[i];if(b.w<0.)continue;vec4 a=uTD[i-1];
   vec2 ab=b.xy-a.xy;float tt=clamp(dot(h.xy-a.xy,ab)/max(dot(ab,ab),1e-9),0.,1.);float td=length(h.xy-a.xy-ab*tt);
   float dz=abs(h.z-mix(a.z,b.z,tt));float w=mix(abs(a.w),b.w,tt)*(1.-smoothstep(${f(TT.width * 0.45)},${f(TT.width)},td))*(1.-smoothstep(.005,.009,dz));
   tw=max(tw,w);}
  sc*=1.-${f(TT.dark)}*tw;sr=mix(sr,${f(TT.shine)},smoothstep(0.,.35,tw));sh+=.00004*tw;
  for(int j=0;j<${TEARS.beads};j++){if(j>=nB)break;vec4 q=uTD[${1 + TEARS.nodes}+j];float rb=q.w;float db=length(h-q.xyz);
   if(db<rb){float u=db/rb;sh+=${f(TB.height / TB.r)}*rb*sqrt(1.-u*u);sr=mix(sr,.03,1.-u*u);sc*=1.-.12*(1.-u);tw=max(tw,1.);}}
 }`;

/* ---------- sweat on the forehead (distinct beads, reusing the tear heightfield) ---------- */

export const SWEAT = { ...TEARS, well: { ...TEARS.well, at: [[0, 0.075], [0.035, 0.068], [-0.035, 0.068]], weights: [0.4, 0.3, 0.3] }, drop: { ...TEARS.drop, pin: 0.05, speed: TEARS.drop.speed * 4 }, trail: { ...TEARS.trail, dry: 15 } };
export const SWEAT_SLOTS = TEAR_SLOTS;
export class SweatSim extends TearSim {
  constructor(F, seed = 1, T = SWEAT) { super(F, seed, T); }
}
export const SWEAT_GLSL = TEAR_GLSL.replace(/uTD/g, 'uSD');

/** (rig.js updateFace, his face's level 2) his forehead sweat stepped: the sim made with his head's heightfield while he sweats, gravity taken into the head's frame, uSD written; drips queued on fig.sweatOut. */
export function sweatStep(fig, dt) {
  const U = fig.mat?.userData?.garment?.uSD?.value ?? fig.mat?.userData?.garment?.uTD?.value;
  if (!U) return false;
  const sweat = fig.sweat ?? fig.face?.sweat ?? 0;
  let S = fig.sweatSim;
  if (!S) {
    if (sweat < 0.05) return false;
    const F = heightfieldOf(fig);
    if (!F) return false;
    S = fig.sweatSim = new SweatSim(F, fig.face?.seed ?? 1);
  }
  const M = headSkin(fig, _m);
  let g = [0, -1, 0];
  if (M) {
    M.decompose(_p, _q, _s);
    _v.set(0, -1, 0).applyQuaternion(_q.invert());
    g = [_v.dot(_s.fromArray(HF.x)), _v.dot(_s.fromArray(HF.y)), _v.dot(_s.fromArray(HF.z))];
  }
  S.step(dt, sweat, g);
  S.pack(U);
  if (S.drips.length) {
    const Q = (fig.sweatOut ??= []);
    for (const d of S.drips) if (M && Q.length < 16) Q.push({ p: headToWorld(M, d.p, new THREE.Vector3()).toArray(), size: TEARS.drip.size * Math.cbrt(d.vol) });
    S.drips.length = 0;
  }
  if (!S.active && sweat < 0.05) fig.sweatSim = null;
  return true;
}
/** (rig.js, below the close rung) no sweat drawn by the sim. */
export function clearSweat(fig) {
  const U = fig.mat?.userData?.garment?.uSD?.value ?? fig.mat?.userData?.garment?.uTD?.value;
  if (U && U[0] !== 0) (U[0] = 0), (U[1] = 0);
}
/** His queued sweat drips (sweatOut) as falling drops. */
export function drainSweat(fig, drips, parent, y0 = 0) {
  const Q = fig?.sweatOut;
  if (!Q?.length) return 0;
  const n = Q.length;
  for (const d of Q) {
    _v.fromArray(d.p);
    parent?.worldToLocal?.(_v);
    drips.spawn([_v.x, _v.y, _v.z], [0, -0.05, 0], y0, d.size, 1.4, 0.55);
  }
  Q.length = 0;
  return n;
}
