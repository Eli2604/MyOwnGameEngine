import * as THREE from 'three';
import { GC, newContactImage, drawContacts, clearImage, shareLoads, snowPress, bekkerSink, effPressure, contactWidth } from '../sim/contactImage.js';
import { surfaceProps, SURFACE } from '../sim/groundContact.js';
import { MARK_GROUND } from '../sim/groundMarks.js';
import { mat } from '../render/materials.js';
import { normalizeGround } from './rigWorkbench.js';
import { loadTraceScene, stepTraceScene } from '../sim/traceRigs.js';

/**
 * The Rig's View › Ground (FEAT-246): a bed of soil under whatever is on the stage (snow, dust, mud,
 * sand, grass, wet ground: public/library/ground/contact.json `soils`, its depth set: the snow's
 * height, the mud's …), and the traces the thing leaves in it drawn live as its clips play, by the
 * same contact image and the same surfaces' rules as the scenes (sim/contactImage.js): its parts at
 * the ground found on the posed model each frame, its weight shared over them, the image applied to
 * the bed. Not for sky or underwater motions (rig/rigWorkbench.js groundWhyNot: a flyer in the air,
 * a fish, a boat; hidden while a flyer is airborne).
 *
 * Its parts at the ground, from the model, by no list of kinds (PosedContacts):
 *  - its rig file's ground contacts (rig.ground.contacts: a sole on its foot bone, at its offset;
 *    rigs/human.rig.json) where it has them;
 *  - else its bones' ends within the band of the bed (a paw, a hoof, a knee) as discs;
 *  - and its meshes' own vertices within the band (a wheel's tread, a crate's base, a ball's bottom), as
 *    points; a mesh turning about a level axis as fast as it goes rolls (a wheel, a ball), else it slides.
 * Each part's slip and motion by where it was the frame before.
 *
 *   const gv = new GroundView(scene);  gv.set({ soil: 'snow', depth: 0.3 });
 *   gv.step(root, { mass, rig, scale }, dt)    each frame while the view is on
 *   gv.set({ soil, depth, scene: 'horseCart' })   one of ground/traces.json's scenes played on the bed instead (a horse
 *                                              pulling a cart, a man and his football, a man pushing a crate, a rider),
 *                                              its bodies drawn as stand-ins (their look in the file), started again
 *                                              when it leaves the bed
 *   gv.hide(); gv.dispose(); gv.stats → { parts, texels, ms }
 */

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

/** The soil's surface as the rules read it (sim/groundContact.js surfaceProps by its kind and state). */
export function bedSurface(G) {
  const S0 = GC.soils[G.soil] ?? GC.soils.snow;
  const kind = S0.kind;
  const P = kind === 'snow' ? surfaceProps('snow', { rho: S0.fresh ?? 100 }) : surfaceProps(kind, { wet: S0.wet ?? 0, soak: S0.soak ?? 0 });
  // (surfaceProps blends by its wetness: the kind as the marks know it)
  const k = kind === 'soil' && (S0.wet ?? 0) > 0.5 ? 'soilWet' : kind;
  return { ...P, kind: k, snow: kind === 'snow' ? { fresh: S0.fresh ?? 100, depth: G.depth ?? S0.depth } : null, wet: S0.wet ?? 0, spray: (SURFACE[k] ?? SURFACE[kind])?.spray ?? [0.5, 0.45, 0.4] };
}

/**
 * The bed (pure: no three.js): n² texels of the image's cell round a middle, per texel the snow's depth
 * and density, or the soil's height off its top (− pressed, + heaped), grass laid flat; the contact
 * image applied to it by the rules the world uses (sim/groundMarks.js applyContactImage).
 */
export class GroundBed {
  constructor(g = {}, n = GC.bed.size, cell = GC.image.cell) {
    this.n = n;
    this.cell = cell;
    const NN = n * n;
    this.depth = new Float32Array(NN);
    this.rho = new Float32Array(NN);
    this.dh = new Float32Array(NN);
    this.crush = new Uint8Array(NN);
    this.image = newContactImage(n, cell);
    this.version = 0;
    this.cx = 0;
    this.cz = 0;
    this.set(g);
  }
  /** Its soil and depth (rig/rigWorkbench.js normalizeGround), the bed made fresh. */
  set(g) {
    this.g = normalizeGround(g);
    this.S = bedSurface(this.g);
    this.reset();
    return this;
  }
  /** Fresh again, its middle at (x, z) (else where it was). */
  reset(x = this.cx, z = this.cz) {
    this.cx = x;
    this.cz = z;
    this.ox = Math.round(x / this.cell) - this.n / 2;
    this.oz = Math.round(z / this.cell) - this.n / 2;
    const snow = !!this.S.snow;
    this.depth.fill(snow ? this.g.depth : 0);
    this.rho.fill(snow ? this.S.snow.fresh : 0);
    this.dh.fill(0);
    this.crush.fill(0);
    this.version++;
  }
  /** The undisturbed top (m over the stage's floor): the snow's depth, the soil's floor. */
  get top() {
    return this.S.snow ? this.g.depth : 0;
  }
  /** The bed's surface at texel t (m over the floor). */
  heightAt(t) {
    return this.S.snow ? this.depth[t] : this.dh[t];
  }
  /** Is (x, z) on it? */
  holds(x, z) {
    const i = Math.floor(x / this.cell) - this.ox, j = Math.floor(z / this.cell) - this.oz;
    return i >= 2 && j >= 2 && i < this.n - 2 && j < this.n - 2;
  }
  /**
   * The parts drawn into its image (framed on it) and applied by the surfaces' rules: the snow packed
   * per texel towards the density its pressure gives (its mass kept: thinner), a sliding part ploughing a
   * share ahead; soft soil pressed to its Bekker sinkage, what is pressed heaped round it (more ahead of
   * a sliding part); grass laid flat. → { texels, changed }.
   */
  apply(contacts) {
    const I = this.image;
    for (const c of contacts) c.S = this.S;
    // (framed on the bed: the image's texels are its own)
    clearImage(I);
    I.ox = this.ox;
    I.oz = this.oz;
    drawContacts(I, contacts, { keep: true });
    const R = GC.surfaces, planted = GC.image.planted, n = this.n, S = this.S;
    let changed = 0;
    const G = MARK_GROUND[S.kind];
    const area = this.cell * this.cell;
    let heap = 0;
    const berm = (this._berm ??= new Float32Array(n * n));
    const bl = (this._bl ??= []);
    bl.length = 0;
    for (let k = 0; k < I.count; k++) {
      const t = I.list[k];
      const p = I.p[t];
      if (!(p > 0)) continue;
      const c = I.contacts[I.part[t] - 1];
      const pe = effPressure(p, I.tr[t]);
      const sl = I.slip[t] > planted && !c.rolling;
      const i = t % n, j = Math.floor(t / n);
      if (S.snow) {
        const d = this.depth[t];
        const P = d > 0.002 ? snowPress(d, this.rho[t], pe, !!c.print) : null;
        if (!P) continue;
        const target = P.rho;
        let nd = P.d;
        if (sl) {
          const vl = Math.hypot(I.vx[t], I.vz[t]) || 1;
          const q = i + Math.round(I.vx[t] / vl) + n * (j + Math.round(I.vz[t] / vl));
          if (q >= 0 && q < n * n && q !== t && !(I.p[q] > 0)) {
            const take = R.snow.plough * (d - nd);
            this.depth[q] += (take * target) / Math.max(1, this.rho[q]);
            nd -= take;
          }
        }
        this.depth[t] = nd;
        this.rho[t] = target;
        changed++;
        continue;
      }
      const d = S.bek ? bekkerSink(S.bek, pe, contactWidth(c), Math.min(R.soft.maxSink, this.g.depth)) : 0;
      const cr = G?.crush ? Math.min(1, pe / R.grass.crushPa) * 255 : 0;
      if (cr > this.crush[t]) (this.crush[t] = cr), changed++;
      const cur = -this.dh[t];
      if (d > cur + 1e-5) {
        this.dh[t] = -d;
        heap += (d - cur) * area * (G?.loose ?? 0.4) * R.soft.bermShare;
        changed++;
        const vl = Math.hypot(I.vx[t], I.vz[t]) || 1;
        for (let dz = -1; dz <= 1; dz++)
          for (let dx = -1; dx <= 1; dx++) {
            if (!dx && !dz) continue;
            const ii = i + dx, kk = j + dz;
            if (ii < 0 || kk < 0 || ii >= n || kk >= n) continue;
            const q = ii + n * kk;
            if (I.p[q] > 0) continue;
            let wq = 1;
            if (sl) wq += R.soft.plough * Math.max(0, (dx * I.vx[t] + dz * I.vz[t]) / (vl * Math.hypot(dx, dz)));
            if (!berm[q]) bl.push(q);
            berm[q] += wq;
          }
      }
    }
    if (heap > 0 && bl.length) {
      let sw = 0;
      for (const q of bl) sw += berm[q];
      for (const q of bl) {
        this.dh[q] = Math.min(0.2, this.dh[q] + (heap * berm[q]) / sw / area);
        berm[q] = 0;
      }
    } else for (const q of bl) berm[q] = 0;
    if (changed) this.version++;
    return { texels: I.count, changed };
  }
}

/* ------------------------------------------------------------------ the parts at the ground, from the posed model */

const V = new THREE.Vector3(), V2 = new THREE.Vector3(), Q = new THREE.Quaternion(), BOX = new THREE.Box3();
/**
 * A posed model's parts at the ground (FEAT-246), by no list of kinds: its rig file's ground contacts on
 * their bones; else its bones' ends within the band; and its meshes' vertices within the band (a
 * wheel, a crate's base, a ball). Each part's motion by where it was the frame before; a mesh turning
 * about a level axis as fast as it goes rolls. read(root, { top (the bed's top, m), band (m), scale,
 * ground (its rig file's ground block), dt }) → [part].
 */
export class PosedContacts {
  constructor() {
    this.prev = new Map();
    this.bones = null;
    this.root = null;
    this.verts = 0;
  }
  read(root, o = {}) {
    const out = [];
    if (!root) return out;
    root.updateMatrixWorld(true);
    if (this.root !== root) {
      this.root = root;
      this.prev.clear();
      this.bones = new Map();
      root.traverse((b) => b.isBone && b.name && this.bones.set(b.name, b));
    }
    const s = o.scale ?? 1;
    const lim = (o.top ?? 0) + (o.ground?.band ?? GC.image.band) * s;
    const dt = Math.max(1e-3, o.dt ?? 1 / 60);
    const yawOf = (obj) => {
      obj.getWorldDirection(V2);
      return Math.atan2(V2.x, V2.z);
    };
    const motion = (id, x, z, c) => {
      const p = this.prev.get(id);
      c.vx = p ? (x - p[0]) / dt : 0;
      c.vz = p ? (z - p[1]) / dt : 0;
      this.prev.set(id, [x, z]);
    };
    const K = o.ground?.contacts;
    let fromRig = false;
    if (K) {
      for (const [id, k] of Object.entries(K)) {
        const b = k.bone ? this.bones.get(k.bone) : null;
        if (!b) continue;
        fromRig = true;
        b.localToWorld(V.set(...(k.at ?? [0, 0, 0])));
        if (V.y > lim) {
          this.prev.delete(id);
          continue;
        }
        // (its heading: from its bone to its first child bone, else the model's)
        const ch = b.children.find((q) => q.isBone);
        let yaw = yawOf(root);
        if (ch) {
          b.getWorldPosition(V2);
          const cx = ch.getWorldPosition(new THREE.Vector3());
          if (Math.hypot(cx.x - V2.x, cx.z - V2.z) > 0.01) yaw = Math.atan2(cx.x - V2.x, cx.z - V2.z);
        }
        const size = k.size ?? [0.1, 0.25];
        const c = k.shape === 'disc' || k.shape === 'sphere' ? { shape: 'disc', r: size[0] * s } : { shape: 'ellipse', W: size[0] * s, L: (size[1] ?? size[0]) * s };
        Object.assign(c, { id, x: V.x, z: V.z, yaw, touch: true });
        motion(id, V.x, V.z, c);
        c.slip = Math.hypot(c.vx, c.vz);
        out.push(c);
      }
    }
    if (!fromRig && this.bones.size) {
      // its bones' ends within the band (a paw, a hoof, a knee down)
      for (const [name, b] of this.bones) {
        b.getWorldPosition(V);
        if (V.y > lim) {
          this.prev.delete(name);
          continue;
        }
        const c = { id: name, shape: 'disc', x: V.x, z: V.z, r: (GC.pose.boneRadius ?? 0.04) * s, touch: true };
        motion(name, V.x, V.z, c);
        c.slip = Math.hypot(c.vx, c.vz);
        out.push(c);
      }
    }
    // its meshes' own vertices within the band (not a skinned one: its bones say where it is)
    let budget = GC.pose.lowVertices ?? 20000;
    this.verts = 0;
    root.traverse((m) => {
      if (!m.isMesh || m.isSkinnedMesh || !m.visible || m.name?.startsWith('rigBench') || m.userData?.stageGround || m.userData?.groundBed) return;
      const pos = m.geometry?.attributes?.position;
      if (!pos || pos.count > budget) return;
      if (!m.geometry.boundingBox) m.geometry.computeBoundingBox();
      BOX.copy(m.geometry.boundingBox).applyMatrix4(m.matrixWorld);
      if (BOX.min.y > lim || !Number.isFinite(BOX.min.y)) return;
      budget -= pos.count;
      this.verts += pos.count;
      const pts = [];
      const e = m.matrixWorld.elements;
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
        const wy = e[1] * x + e[5] * y + e[9] * z + e[13];
        if (wy > lim) continue;
        pts.push(e[0] * x + e[4] * y + e[8] * z + e[12], e[2] * x + e[6] * y + e[10] * z + e[14]);
      }
      if (!pts.length) return;
      const id = m.uuid;
      BOX.getCenter(V);
      const c = { id, shape: 'points', pts, np: pts.length / 2, x: pts[0], z: pts[1], W: Math.max(0.05, Math.min(BOX.max.x - BOX.min.x, BOX.max.z - BOX.min.z)), touch: true, share: pts.length / 2 };
      motion(id, V.x, V.z, c);
      // (rolling: it turns about a level axis as fast as its middle goes over the ground, × its radius)
      m.getWorldQuaternion(Q);
      const q0 = this.prev.get(id + ':q');
      const sp = Math.hypot(c.vx, c.vz);
      c.rolling = false;
      if (q0 && sp > 0.05) {
        const dq = Q.clone().multiply(q0.clone().invert());
        const ang = 2 * Math.acos(clamp(Math.abs(dq.w), 0, 1));
        const ax = Math.hypot(dq.x, dq.y, dq.z) > 1e-6 ? Math.abs(dq.y) / Math.hypot(dq.x, dq.y, dq.z) : 1;
        const r = (BOX.max.y - BOX.min.y) / 2;
        const ratio = ((ang / dt) * r) / sp;
        c.rolling = ax < 0.5 && ratio > 0.5 && ratio < 1.6;
      }
      this.prev.set(id + ':q', Q.clone());
      c.slip = c.rolling ? 0 : sp;
      out.push(c);
    });
    return out;
  }
}

/* ------------------------------------------------------------------ drawn on the stage */

/** The bed's colour at a texel: its soil's, the pressed soil darker and damp, the heaped paler, the packed snow greyer, grass laid flat paler. */
function texelColour(bed, t, out) {
  const S = bed.S, c = S.spray;
  if (S.snow) {
    const k = clamp((bed.rho[t] - S.snow.fresh) / 450, 0, 1);
    out[0] = c[0] - 0.16 * k;
    out[1] = c[1] - 0.13 * k;
    out[2] = c[2] - 0.08 * k;
    return out;
  }
  const d = bed.dh[t];
  let f = d < 0 ? 1 - Math.min(0.45, -d * 6) : 1 + Math.min(0.25, d * 8);
  if (S.wet > 0.5 && d < -0.004) f *= 0.8;
  const cr = bed.crush[t] / 255;
  out[0] = clamp(c[0] * f + cr * 0.12, 0, 1);
  out[1] = clamp(c[1] * f + cr * 0.1, 0, 1);
  out[2] = clamp(c[2] * f + (S.wet > 0.5 && d < -0.004 ? 0.06 : 0), 0, 1);
  return out;
}

/**
 * View › Ground on the stage: the bed's mesh (a grid of its texels, their heights and colours; its rim
 * sloped down to the stage's floor, which is lowered under a soil bed while it shows), the parts read
 * off the posed model each frame and their weight shared, the bed pressed by them.
 */
export class GroundView {
  constructor(scene) {
    this.scene = scene;
    this.bed = new GroundBed({});
    this.parts = new PosedContacts();
    this.stats = { parts: 0, texels: 0, ms: 0, verts: 0 };
    this.mesh = null;
    this.drawn = -1;
    this.floor = null;
  }
  set(g) {
    const G = normalizeGround(g);
    const n = G.scene ? GC.bed.sceneSize ?? GC.bed.size : GC.bed.size;
    if (n !== this.bed.n) {
      // (a scene's bed is larger: the grid made again)
      this.bed = new GroundBed(G, n);
      if (this.mesh) {
        this.scene.remove(this.mesh);
        this.mesh.geometry.dispose();
        this.mesh = null;
      }
    } else this.bed.set(G);
    if (G.scene !== this.sceneName) this.endScene();
    this.sceneName = G.scene ?? null;
    this.placed = false;
    this.drawn = -1;
  }
  /** The scene stopped, its stand-ins gone. */
  endScene() {
    this.scn = null;
    this.loading = null;
    if (this.props) {
      this.scene.remove(this.props);
      this.props.traverse((o) => o.geometry?.dispose());
      this.props = null;
    }
  }
  /** A scene of ground/traces.json played on the bed: moved, its parts pressing the bed by the same rules; its stand-ins. */
  stepScene(dt) {
    const bed = this.bed;
    if (!this.scn) {
      if (this.loading) return;
      const name = this.sceneName;
      // (it starts at the bed's west edge, going east along its middle)
      const half = (bed.n * bed.cell) / 2;
      this.loading = loadTraceScene(name, { x: bed.cx - half + 4.2, y: 0, z: bed.cz, yaw: Math.PI / 2 }).then((scn) => {
        if (this.sceneName !== name) return;
        this.scn = scn;
        this.loading = null;
        this.makeProps(scn);
      }, (e) => console.warn('ground view: the scene not read', e));
      return;
    }
    const r = stepTraceScene(null, this.scn, Math.min(dt, 1 / 20), { surface: () => bed.S, apply: (live) => bed.apply(live) });
    this.stats.texels = r.texels ?? 0;
    this.stats.parts = this.scn.bodies.reduce((a, B) => a + B.parts.filter((c) => c.touch).length, 0);
    this.moveProps(this.scn);
    // (off the bed: the bed fresh and the scene from its start again)
    if (this.scn.bodies.some((B) => !bed.holds(B.p[0], B.p[2])) || this.scn.t > 60) {
      bed.reset();
      this.endScene();
    }
  }
  /** Its bodies' stand-ins (their look in ground/traces.json: a box, a sphere, a cart's wheels). */
  makeProps(scn) {
    this.props = new THREE.Group();
    this.props.name = 'rigBench.groundScene';
    for (const B of scn.bodies) {
      const L = B.def.look ?? { box: [0.4, 0.4, 0.4] };
      const g = new THREE.Group();
      const m = mat(B.def.rig ? 'plasticMatte' : B.def.ball ? 'rubber' : 'wood', B.def.rig ? { color: [0.55, 0.5, 0.45] } : {});
      if (L.sphere) g.add(new THREE.Mesh(new THREE.SphereGeometry(L.sphere, 20, 14), mat('plasticMatte', { color: [0.9, 0.9, 0.88] })));
      else {
        const box = new THREE.Mesh(new THREE.BoxGeometry(...L.box), m);
        box.position.y = (L.lift ?? 0) + L.box[1] / 2;
        g.add(box);
      }
      if (L.wheels) for (const c of B.parts) {
        const w = new THREE.Mesh(new THREE.CylinderGeometry(L.wheels, L.wheels, 0.07, 20), mat('wood'));
        w.rotation.z = Math.PI / 2;
        w.position.set(c.across ?? 0, L.wheels, c.along ?? 0);
        w.userData.wheel = L.wheels;
        g.add(w);
      }
      g.userData.body = B.id;
      g.userData.look = L;
      g.traverse((o) => o.isMesh && (o.castShadow = true));
      this.props.add(g);
    }
    this.scene.add(this.props);
  }
  moveProps(scn) {
    if (!this.props) return;
    const top = this.bed.top;
    for (const g of this.props.children) {
      const B = scn.by[g.userData.body];
      const L = g.userData.look;
      g.position.set(B.p[0], top + (L.sphere ?? 0), B.p[2]);
      g.rotation.y = B.yaw;
      // (the wheels and the ball turning as they roll)
      for (const w of g.children) if (w.userData.wheel) w.rotation.x = B.walked / w.userData.wheel;
      if (L.sphere) g.children[0].rotation.x = B.walked / L.sphere;
    }
  }
  /** Each frame: its parts at the ground found, the image applied, the mesh drawn again when it changed. T: { root, mass, ground (rig file's ground block), scale }. */
  step(root, T = {}, dt = 1 / 60) {
    const t0 = performance.now();
    this.show(true);
    const bed = this.bed;
    if (this.sceneName) {
      if (root && !this.placed) {
        root.getWorldPosition(V);
        this.placed = true;
        bed.reset(V.x, V.z);
      }
      this.stepScene(dt);
    } else {
      if (root) {
        root.getWorldPosition(V);
        // (it walked off the bed: the bed made fresh round it)
        if (!bed.holds(V.x, V.z) || !this.placed) (this.placed = true), bed.reset(V.x, V.z);
      }
      const parts = this.parts.read(root, { top: bed.top, scale: T.scale ?? 1, ground: T.ground, dt });
      if (parts.length) {
        shareLoads([{ id: 'it', mass: T.mass ?? 80, contacts: parts }]);
        const r = bed.apply(parts.filter((c) => c.load > 0));
        this.stats.texels = r.texels;
      } else this.stats.texels = 0;
      this.stats.parts = parts.length;
      this.stats.verts = this.parts.verts;
    }
    // (drawn again when it changed, at most 20 times a second: the grid's normals are the cost)
    this.since = (this.since ?? 1) + dt;
    if (bed.version !== this.drawn && (this.since >= 0.05 || this.drawn < 0)) (this.since = 0), this.draw();
    this.stats.ms = this.stats.ms * 0.9 + (performance.now() - t0) * 0.1;
  }
  draw() {
    const bed = this.bed, n = bed.n, cell = bed.cell;
    if (!this.mesh) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * n * 3), 3));
      g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * n * 3), 3));
      const idx = new Uint32Array((n - 1) * (n - 1) * 6);
      let k = 0;
      for (let j = 0; j < n - 1; j++)
        for (let i = 0; i < n - 1; i++) {
          const a = i + n * j, b = a + 1, c = a + n, d = c + 1;
          idx.set([a, c, b, b, c, d], k);
          k += 6;
        }
      g.setIndex(new THREE.BufferAttribute(idx, 1));
      this.mesh = new THREE.Mesh(g, mat('plasticMatte', { color: [0.92, 0.92, 0.92], rough: 0.96, vertexColors: true, maps: false }));
      this.mesh.name = 'rigBench.groundBed';
      this.mesh.userData.groundBed = true;
      this.mesh.receiveShadow = true;
      this.mesh.frustumCulled = false;
      this.scene.add(this.mesh);
    }
    const P = this.mesh.geometry.attributes.position.array, C = this.mesh.geometry.attributes.color.array;
    const col = [0, 0, 0];
    const floorY = this.floorY();
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        const t = i + n * j;
        const rim = i === 0 || j === 0 || i === n - 1 || j === n - 1;
        P[t * 3] = (bed.ox + i + 0.5) * cell;
        P[t * 3 + 1] = rim ? floorY : bed.heightAt(t) + 0.002;
        P[t * 3 + 2] = (bed.oz + j + 0.5) * cell;
        texelColour(bed, t, col);
        C.set(col, t * 3);
      }
    const g = this.mesh.geometry;
    g.attributes.position.needsUpdate = true;
    g.attributes.color.needsUpdate = true;
    g.computeVertexNormals();
    this.drawn = bed.version;
  }
  /** The stage's floor's height while the bed shows: under a soil bed lowered so its prints show. */
  floorY() {
    return this.bed.S.snow ? 0 : -(GC.surfaces.soft.maxSink + 0.05);
  }
  show(on) {
    if (this.mesh) this.mesh.visible = on;
    if (this.props) this.props.visible = on;
    this.floor ??= this.scene.children.find((o) => o.userData?.stageGround) ?? null;
    if (this.floor) {
      if (this.floor.userData.groundY0 === undefined) this.floor.userData.groundY0 = this.floor.position.y;
      this.floor.position.y = this.floor.userData.groundY0 + (on ? this.floorY() : 0);
    }
  }
  hide() {
    this.show(false);
  }
  /** What the readout says: its soil, depth, parts and cost. */
  text() {
    const G = this.bed.g, S = GC.soils[G.soil];
    return `${S?.label ?? G.soil} ${(G.depth * 100).toFixed(0)} cm${this.scn ? ` · ${this.scn.def.label}` : ''} · ${this.stats.parts} parts at the ground · ${this.stats.texels} texels · ${this.stats.ms.toFixed(2)} ms`;
  }
  dispose() {
    this.hide();
    this.endScene();
    if (this.mesh) {
      this.scene.remove(this.mesh);
      this.mesh.geometry.dispose();
      this.mesh = null;
    }
  }
}
