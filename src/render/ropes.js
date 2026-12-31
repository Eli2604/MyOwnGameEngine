import * as THREE from 'three';
import { ropePoint } from '../ai/rope.js';
import { lineAt } from '../sim/lines.js';
import { mat } from './materials.js';
import { ClothSheets } from './hangingCloth.js';
import { SurfaceTraceFx } from './surfaceTraceFx.js';
import { cullDynamic } from './culling.js';

/**
 * The world's lines and hanging cloth (world.lines: sim/lines.js, the one line simulation), drawn as
 * they are now, every frame:
 *  - a rope or a cable: a tube along its points with its lay in its shading (three strands of a
 *    laid rope twisting round it, a braid's crossing, a kernmantle's sheath flecks, a wire rope's
 *    strands), never thinner than about a pixel from the camera; parted where it has parted (a
 *    wire rope's ends splayed: frayed);
 *  - a chain: its links (an instanced torus, each turned a quarter to the one before), tinted by
 *    their heat (dull red to orange past the glow);
 *  - a cloth: its sheet by its look and its distance, what a cut or a tear left of it, its frayed
 *    edges, its holes (render/hangingCloth.js; PLAN3 EX);
 *  - a rappel rope's rigging: the sling and carabiner round its anchor (or the drilled bolt's
 *    hanger, the steel eye), the edge protector where it goes over the edge; a man on a rope
 *    holds it through his hands (operator/rig.js draws that stretch: here it is left out round
 *    his hold, ai/ropeLines.js R.lineS); a man on a zipline hangs from a pulley on the cable.
 * update(camera, { wind (m/s), t (s) }): the camera for the thinnest a line is drawn and how near a
 * cloth's loose threads show; the wind a cloth that is not simulated sways in; the world's world.lines.
 */
const UP = new THREE.Vector3(0, 1, 0);
const SIDES = 6;
const tmpC = new THREE.Color();
const HOT = new THREE.Color(1, 0.38, 0.08);

/** The shade of a line's surface at angle th round it, s m along it, by its look (its lay). */
export function layShade(look, th, s, d) {
  const lay = Math.max(0.02, d * 3.5); // (one twist of the strands every ~3.5 diameters)
  const tw = (s / lay) * 2 * Math.PI;
  switch (look) {
    case 'laid':
      return 0.68 + 0.32 * Math.pow(Math.abs(Math.cos(1.5 * (th - tw))), 0.6);
    case 'wire':
      return 0.7 + 0.3 * Math.abs(Math.cos(3 * (th - tw)));
    case 'braid':
      return 0.8 + 0.2 * Math.sign(Math.cos(4 * th + tw * 1.3) * Math.cos(4 * th - tw * 1.3));
    case 'kernmantle':
      return 0.84 + 0.16 * Math.cos(8 * th + tw * 2) * Math.cos(2 * th - tw * 0.5);
    default:
      return 0.9 + 0.1 * Math.cos(2 * th + tw);
  }
}

export class RopeRenderer {
  constructor(parent) {
    this.group = new THREE.Group();
    parent.add(this.group);
    this.lines = new Map(); // net -> { mesh, n, version }
    this.sheets = new ClothSheets(this.group); // hanging cloth: its sheets, frayed edges, holes (render/hangingCloth.js)
    this.traces = new SurfaceTraceFx(); // the near ones' wet, stains, mud, sand and snow (render/surfaceTraceFx.js, FEAT-197)
    this.linkGeo = new THREE.TorusGeometry(1, 0.28, 6, 12).scale(1, 1.45, 1);
    this.linkMat = mat('steel', { color: 0xffffff, rough: 0.45, dirt: 0.2, maps: false });
    this.links = null;
    this.pulleyGeo = new THREE.TorusGeometry(0.05, 0.018, 6, 12);
    this.pulleyMat = mat('gunmetal', { color: '#555b60', rough: 0.35 });
    this.pulleys = [];
    this.rigs = new Map(); // rope -> group (sling, carabiner, edge protector)
    this.gearMats = {
      steel: mat('steel', { color: '#9aa0a6', rough: 0.3, maps: false }),
      sling: mat('fabric', { color: '#2a4f8a', rough: 0.85, maps: false }),
      pad: mat('fabric', { color: '#202020', rough: 0.95, maps: false }),
    };
    this.cam = new THREE.Vector3();
    this.haveCam = false;
    this.pegGeo = new THREE.BoxGeometry(0.012, 0.07, 0.02);
    this.pegMat = mat('woodPale', { color: 0xb8925a, rough: 0.7, maps: false });
    this.pegs = null;
    // (a small steel marker at each cable hook: models/cable.js, sim/hangingCloth.js N.hooks)
    this.hookGeo = new THREE.SphereGeometry(0.032, 10, 8);
    this.hookMat = mat('steel', { color: '#b9bdc2', rough: 0.35, metal: 0.75, maps: false });
    this.hooks = null;
  }

  setWorld(world) {
    this.world = world;
    for (const L of this.lines.values()) this.group.remove(L.mesh);
    for (const g of this.rigs.values()) this.group.remove(g);
    this.lines.clear();
    this.traces.clear();
    this.sheets.clear();
    this.rigs.clear();
  }
  /** The tier's hanging cloth (render/quality.js hangCloth: how near its loose threads show, its holes, its normals' rate). */
  setTier(T) {
    this.sheets.setTier(T);
  }

  update(camera = null, o = {}) {
    const w = this.world;
    if (camera) {
      camera.getWorldPosition(this.cam);
      this.haveCam = true;
    }
    const nets = w?.lines ?? [];
    const riders = [...(w?.enemies ?? []), ...(w?.ropeRiders ?? [])].filter((e) => e.rope);
    // gone from the world: their meshes go too
    for (const [N, L] of this.lines)
      if (!nets.includes(N)) {
        this.group.remove(L.mesh);
        L.mesh.geometry.dispose();
        this.lines.delete(N);
      }
    this.sheets.prune(nets);
    this.sheets.begin();
    const chains = [], pegs = [];
    const co = { cam: this.haveCam ? this.cam : null, wind: o.wind ?? 0, t: o.t ?? 0 };
    for (const N of nets) {
      if (N.type === 'soft') continue; // (render/softBodies.js)
      if (N.type === 'cloth') {
        for (const [k, P] of N.pins) if (P.kind === 'peg') pegs.push([N.x[k * 3], N.x[k * 3 + 1], N.x[k * 3 + 2]]);
        this.sheets.draw(N, co);
      } else if (N.kind?.look === 'chain') chains.push(N);
      else this.drawLine(N, riders);
    }
    this.sheets.end();
    // (o.dt and o.weather given: the near cloths' traces stepped)
    if (o.dt > 0) this.traces.update(this.sheets, { dt: o.dt, cam: this.haveCam ? this.cam : null, world: w, weather: o.weather });
    this.drawChains(chains);
    this.drawPegs(pegs);
    this.drawHooks(nets);
    this.drawRigging(w);
    this.drawPulleys(riders);
  }

  /** A rope or a cable: its tube. */
  drawLine(N, riders) {
    let L = this.lines.get(N);
    const n = N.n, K = N.kind;
    if (!L || L.n !== n) {
      if (L) this.group.remove(L.mesh);
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * SIDES * 3), 3).setUsage(THREE.DynamicDrawUsage));
      geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(n * SIDES * 3), 3).setUsage(THREE.DynamicDrawUsage));
      const col = new Float32Array(n * SIDES * 3);
      const base = new THREE.Color(K.color ?? '#888888');
      for (let k = 0; k < n; k++)
        for (let j = 0; j < SIDES; j++) {
          const f = layShade(K.look, (j / SIDES) * 2 * Math.PI, k * N.seg, K.d);
          col.set([base.r * f, base.g * f, base.b * f], (k * SIDES + j) * 3);
        }
      geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
      const lineMat = mat(K.metal ? 'steel' : 'rope', { color: 0xffffff, vertexColors: true, rough: K.metal ? 0.38 : 0.88, metal: K.metal ? 0.75 : 0 });
      const mesh = new THREE.Mesh(geo, lineMat);
      mesh.castShadow = true;
      cullDynamic(mesh, { pad: 0.05 }); // (the line's tube written as it moves: the sphere round it, render/culling.js)
      this.group.add(mesh);
      L = { mesh, n, version: -1 };
      this.lines.set(N, L);
    }
    const geo = L.mesh.geometry;
    const x0 = N.x;
    const dMid = this.haveCam ? Math.hypot(x0[(n >> 1) * 3] - this.cam.x, x0[(n >> 1) * 3 + 1] - this.cam.y, x0[(n >> 1) * 3 + 2] - this.cam.z) : 0;
    // (an object's own line far off, objects/objectLines.js: a flat strip facing the eye, two triangles a segment, not a tube)
    const strip = N.stripBeyond > 0 && this.haveCam && dMid > N.stripBeyond;
    if (L.version !== N.version || L.strip !== strip) {
      // the quads of the unbroken segments
      const idx = [];
      for (let c = 0; c < n - 1; c++) {
        if (N.broken[c]) continue;
        if (strip) {
          const a = c * SIDES, b = c * SIDES + (SIDES >> 1);
          // (both windings: it faces the eye whichever way round its ends are)
          idx.push(a, a + SIDES, b, b, a + SIDES, b + SIDES, a, b, a + SIDES, b, b + SIDES, a + SIDES);
          continue;
        }
        for (let j = 0; j < SIDES; j++) {
          const a = c * SIDES + j, b = c * SIDES + ((j + 1) % SIDES), d = a + SIDES, e = b + SIDES;
          idx.push(a, d, b, b, d, e);
        }
      }
      geo.setIndex(idx);
      L.version = N.version;
      L.strip = strip;
    }
    if (strip) return this.drawStrip(N, geo, dMid);
    // the stretch a man holds through his hands is the figure's (operator/rig.js)
    let h0 = Infinity, h1 = -Infinity;
    for (const e of riders)
      if (e.rope.rope?.line === N && e.rope.lineS != null && e.rope.kind !== 'zipline') {
        h0 = Math.min(h0, e.rope.lineS - 0.9);
        h1 = Math.max(h1, e.rope.lineS + 1.4);
      }
    const P = geo.attributes.position.array, Nn = geo.attributes.normal.array, x = N.x;
    let r0 = K.d / 2;
    if (this.haveCam) {
      // (no thinner than about a pixel from the camera: a 1 cm rope 10 m off breaks into dots)
      const m = n >> 1;
      const dist = Math.hypot(x[m * 3] - this.cam.x, x[m * 3 + 1] - this.cam.y, x[m * 3 + 2] - this.cam.z);
      r0 = Math.max(r0, 0.0006 * dist);
    }
    const flat = K.profile === 'flat' ? 0.22 : 1; // (a flat cable or ribbon: its cross-section is thin along one axis)
    let px = 1, py = 0, pz = 0; // (the frame carried along: no twist from one ring to the next)
    for (let k = 0; k < n; k++) {
      const a = Math.max(0, k - 1), b = Math.min(n - 1, k + 1);
      let tx = x[b * 3] - x[a * 3], ty = x[b * 3 + 1] - x[a * 3 + 1], tz = x[b * 3 + 2] - x[a * 3 + 2];
      const tl = Math.hypot(tx, ty, tz) || 1;
      tx /= tl;
      ty /= tl;
      tz /= tl;
      const d = px * tx + py * ty + pz * tz;
      let sx = px - d * tx, sy = py - d * ty, sz = pz - d * tz;
      let sl = Math.hypot(sx, sy, sz);
      if (sl < 1e-4) {
        sx = Math.abs(ty) < 0.9 ? -tz : 0;
        sy = Math.abs(ty) < 0.9 ? 0 : tz;
        sz = Math.abs(ty) < 0.9 ? tx : -ty;
        sl = Math.hypot(sx, sy, sz) || 1;
      }
      sx /= sl;
      sy /= sl;
      sz /= sl;
      px = sx;
      py = sy;
      pz = sz;
      const ux = ty * sz - tz * sy, uy = tz * sx - tx * sz, uz = tx * sy - ty * sx;
      const s = k * N.seg;
      const hid = s > h0 && s < h1;
      const end = (k > 0 && N.broken[k - 1]) || (k < n - 1 && N.broken[k]);
      const r = hid ? 0 : end && K.family === 'wire' ? r0 * 1.8 : r0;
      for (let j = 0; j < SIDES; j++) {
        const th = (j / SIDES) * 2 * Math.PI, c = Math.cos(th), si = Math.sin(th) * flat;
        const nx = sx * c + ux * si, ny = sy * c + uy * si, nz = sz * c + uz * si;
        const nl = Math.hypot(nx, ny, nz) || 1;
        const v = (k * SIDES + j) * 3;
        P[v] = x[k * 3] + nx * r;
        P[v + 1] = x[k * 3 + 1] + ny * r;
        P[v + 2] = x[k * 3 + 2] + nz * r;
        Nn[v] = nx / nl;
        Nn[v + 1] = ny / nl;
        Nn[v + 2] = nz / nl;
      }
    }
    geo.attributes.position.needsUpdate = true;
    geo.attributes.normal.needsUpdate = true;
  }

  /** A line far off as a flat strip (its two rim points a ring, across it as the eye sees it): no thinner than about a pixel. */
  drawStrip(N, geo, dist) {
    const P = geo.attributes.position.array, Nn = geo.attributes.normal.array, x = N.x, n = N.n;
    const r = Math.max(N.kind.d / 2, 0.0006 * dist);
    const B = SIDES >> 1;
    for (let k = 0; k < n; k++) {
      const a = Math.max(0, k - 1), b = Math.min(n - 1, k + 1);
      const tx = x[b * 3] - x[a * 3], ty = x[b * 3 + 1] - x[a * 3 + 1], tz = x[b * 3 + 2] - x[a * 3 + 2];
      const ex = this.cam.x - x[k * 3], ey = this.cam.y - x[k * 3 + 1], ez = this.cam.z - x[k * 3 + 2];
      let sx = ty * ez - tz * ey, sy = tz * ex - tx * ez, sz = tx * ey - ty * ex;
      const sl = Math.hypot(sx, sy, sz) || 1;
      sx /= sl;
      sy /= sl;
      sz /= sl;
      const el = Math.hypot(ex, ey, ez) || 1;
      for (const [j, s] of [[0, 1], [B, -1]]) {
        const v = (k * SIDES + j) * 3;
        P[v] = x[k * 3] + sx * r * s;
        P[v + 1] = x[k * 3 + 1] + sy * r * s;
        P[v + 2] = x[k * 3 + 2] + sz * r * s;
        Nn[v] = ex / el;
        Nn[v + 1] = ey / el;
        Nn[v + 2] = ez / el;
      }
    }
    geo.attributes.position.needsUpdate = true;
    geo.attributes.normal.needsUpdate = true;
  }

  /** Every chain's links: one instanced torus. */
  drawChains(chains) {
    let count = 0;
    for (const N of chains) count += Math.ceil(N.length / (N.kind.link ?? 0.03)) + 1;
    if (!count) {
      if (this.links) this.links.visible = false;
      return;
    }
    if (!this.links || this.links.instanceMatrix.count < count) {
      if (this.links) this.group.remove(this.links);
      this.links = new THREE.InstancedMesh(this.linkGeo, this.linkMat, Math.max(256, Math.ceil(count * 1.5)));
      this.links.castShadow = true;
      cullDynamic(this.links, { pad: 0.05 });
      this.group.add(this.links);
    }
    const I = this.links;
    const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), Q2 = new THREE.Quaternion(), S = new THREE.Vector3(), T = new THREE.Vector3(), D = new THREE.Vector3();
    const p = [0, 0, 0], q = [0, 0, 0];
    let k = 0;
    for (const N of chains) {
      const K = N.kind, pitch = K.link ?? 0.03, d = K.d;
      const base = new THREE.Color(K.color);
      const nl = Math.floor(N.length / pitch);
      for (let i = 0; i < nl && k < I.instanceMatrix.count; i++) {
        const s0 = i * pitch, s1 = s0 + pitch;
        const c = Math.min(N.nSeg - 1, Math.floor(s0 / N.seg));
        if (N.broken[c]) continue;
        lineAt(N, s0, p);
        lineAt(N, s1, q);
        D.set(q[0] - p[0], q[1] - p[1], q[2] - p[2]);
        const l = D.length() || 1;
        D.multiplyScalar(1 / l);
        Q.setFromUnitVectors(UP, D);
        // (each link a quarter turn on the one before, round the chain's line)
        Q2.setFromAxisAngle(UP, i % 2 ? Math.PI / 2 : 0);
        Q.multiply(Q2);
        T.set((p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2);
        // (a link: outer length ~5 d, outer width ~3.5 d)
        S.set(d * 1.25, (pitch * 0.82) / 1.45 + d * 0.2, d * 1.25);
        M.compose(T, Q, S);
        I.setMatrixAt(k, M);
        const g = Math.max(0, Math.min(1, ((N.heat[c] || 20) - (K.heat?.glow ?? 550) + 150) / 500));
        I.setColorAt(k, tmpC.copy(base).lerp(HOT, g));
        k++;
      }
    }
    I.count = k;
    I.visible = k > 0;
    I.instanceMatrix.needsUpdate = true;
    if (I.instanceColor) I.instanceColor.needsUpdate = true;
  }

  /** The pegs holding the wash on its line. */
  drawPegs(pegs) {
    if (!pegs.length) {
      if (this.pegs) this.pegs.visible = false;
      return;
    }
    if (!this.pegs || this.pegs.instanceMatrix.count < pegs.length) {
      if (this.pegs) this.group.remove(this.pegs);
      this.pegs = new THREE.InstancedMesh(this.pegGeo, this.pegMat, Math.max(64, pegs.length * 2));
      this.pegs.castShadow = true;
      cullDynamic(this.pegs, { pad: 0.05 });
      this.group.add(this.pegs);
    }
    const M = new THREE.Matrix4();
    pegs.forEach((p, k) => this.pegs.setMatrixAt(k, M.makeTranslation(p[0], p[1] + 0.012, p[2])));
    this.pegs.count = pegs.length;
    this.pegs.visible = true;
    this.pegs.instanceMatrix.needsUpdate = true;
  }

  /** A small steel marker at each hook of a cable (anchor, object or load hook; N.hooks, sim/hangingCloth.js). */
  drawHooks(nets) {
    const marks = [];
    for (const N of nets) if (N.type === 'line' && N.hooks?.length) for (const h of N.hooks) marks.push([N, h]);
    if (!marks.length) {
      if (this.hooks) this.hooks.visible = false;
      return;
    }
    if (!this.hooks || this.hooks.instanceMatrix.count < marks.length) {
      if (this.hooks) this.group.remove(this.hooks);
      this.hooks = new THREE.InstancedMesh(this.hookGeo, this.hookMat, Math.max(64, Math.ceil(marks.length * 1.5)));
      this.hooks.castShadow = true;
      cullDynamic(this.hooks, { pad: 0.05 });
      this.group.add(this.hooks);
    }
    const I = this.hooks, M = new THREE.Matrix4(), p = [0, 0, 0];
    let k = 0;
    for (const [N, h] of marks) {
      if (k >= I.instanceMatrix.count) break;
      lineAt(N, h.s === 'end' ? N.length : h.s, p);
      const sc = h.type === 'load' ? 1.5 : 1;
      M.makeTranslation(p[0], p[1], p[2]);
      if (sc !== 1) {
        M.elements[0] = sc;
        M.elements[5] = sc;
        M.elements[10] = sc;
      }
      I.setMatrixAt(k++, M);
    }
    I.count = k;
    I.visible = k > 0;
    I.instanceMatrix.needsUpdate = true;
  }

  /** A rappel rope's rigging: the sling and carabiner round the anchor (or the bolt's hanger, the eye), the edge protector. */
  drawRigging(w) {
    const ropes = (w?.ropes ?? []).filter((r) => r.kind === 'rappel' && r.line);
    for (const [r, g] of this.rigs)
      if (!ropes.includes(r)) {
        this.group.remove(g);
        this.rigs.delete(r);
      }
    for (const r of ropes) {
      if (this.rigs.has(r)) continue;
      const g = new THREE.Group();
      const A = r.anchor ?? { p: r.top, kind: 'eye' };
      const n = r.out ?? [0, 1];
      const yaw = Math.atan2(n[0], n[1]);
      // the carabiner (an oval of steel) where the rope is clipped
      const biner = new THREE.Mesh(new THREE.TorusGeometry(0.035, 0.006, 6, 14).scale(0.7, 1.15, 1), this.gearMats.steel);
      biner.position.set(A.p[0] + n[0] * 0.06, A.p[1], A.p[2] + n[1] * 0.06);
      biner.rotation.set(Math.PI / 2, 0, yaw);
      g.add(biner);
      if (A.sling) {
        // a sling round the structure (a chimney, a railing, a beam, a vent pipe, a heavy unit)
        const sl = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.012, 5, 18), this.gearMats.sling);
        sl.position.set(A.p[0] - n[0] * 0.1, A.p[1], A.p[2] - n[1] * 0.1);
        sl.rotation.set(Math.PI / 2, 0, 0);
        sl.scale.set(1, 0.6, 1);
        g.add(sl);
      } else {
        // a bolt's hanger (drilled) or the eye: a small steel plate on the roof
        const pl = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.012, 0.08), this.gearMats.steel);
        pl.position.set(A.p[0], A.p[1] - 0.03, A.p[2]);
        pl.rotation.y = yaw;
        g.add(pl);
      }
      if (r.edge) {
        // the edge protector over the corner, the rope through it
        const pad = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.012, 0.3), this.gearMats.pad);
        pad.position.set(r.edge[0] - n[0] * 0.05, r.edge[1] - 0.012, r.edge[2] - n[1] * 0.05);
        pad.rotation.y = yaw;
        g.add(pad);
        const lip = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.2, 0.012), this.gearMats.pad);
        lip.position.set(r.edge[0] + n[0] * 0.005, r.edge[1] - 0.11, r.edge[2] + n[1] * 0.005);
        lip.rotation.y = yaw;
        g.add(lip);
      }
      this.group.add(g);
      this.rigs.set(r, g);
    }
  }

  /** The pulleys over the men on a zipline. */
  drawPulleys(riders) {
    const zip = riders.filter((e) => e.rope.kind === 'zipline' && e.rope.phase !== 'fall');
    while (this.pulleys.length < zip.length) {
      const p = new THREE.Mesh(this.pulleyGeo, this.pulleyMat);
      this.pulleys.push(p);
      this.group.add(p);
    }
    const q = [0, 0, 0];
    this.pulleys.forEach((p, k) => {
      const e = zip[k];
      p.visible = !!e;
      if (!e) return;
      const N = e.rope.rope.line;
      if (N && e.rope.lineS != null) lineAt(N, e.rope.lineS, q);
      else q.splice(0, 3, ...ropePoint(e.rope.rope, e.rope.s));
      p.position.set(q[0], q[1] + 0.02, q[2]);
      p.rotation.set(0, e.yaw ?? 0, 0);
      p.rotateY(Math.PI / 2);
    });
  }
}
