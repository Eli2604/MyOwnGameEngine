import * as THREE from 'three';
import { mat } from './materials.js';
import { cullStatic, cullDynamic } from './culling.js';

/**
 * Water with weight and force, drawn (sim/waterForce.js; PLAN3 FL):
 *
 *  - the containers' own: a round bucket's or water butt's staves and hoops (the furniture renderer
 *    draws the boxes of the rest: a tipping trough), and the water standing in each at its level
 *    (level with the world as the container tilts, shifted to its low side, narrower), hidden
 *    tipped past its lip;
 *  - the streams: each spout's from its mouth along its arc to where it lands (a round jet a tube,
 *    a culvert's or a flume's a sheet across its width), a container's pour over its lip, in the
 *    waterfall's falling-water look (render/waterworks.js: its streaks rushing at the stream's speed,
 *    glassy at the mouth, white and torn further down);
 *  - a sluice gate's leaf once it is let go (shut, its voxels are it), swinging on its hinge bar.
 *
 * The overshot wheels' buckets and the water in them are render/waterworks.js's (the mills).
 * Culling: the bodies' meshes by their own spheres (render/culling.js cullStatic), the streams'
 * rebuilt geometry by cullDynamic.
 */
const UP = new THREE.Vector3(0, 1, 0);
const TUBE = 6;

export class WaterForceRenderer {
  /** ww: the view's WaterworksRenderer (its falling-water material and clock). */
  constructor(parent, ww = null) {
    this.group = new THREE.Group();
    parent.add(this.group);
    this.ww = ww;
    this.wood = mat('wood', { color: [0.5, 0.37, 0.24], wear: 0.3, dirt: 0.25 });
    this.woodIn = mat('woodDark', { color: [0.33, 0.24, 0.16], wet: 0.8, side: THREE.DoubleSide });
    this.iron = mat('iron', { color: [0.26, 0.25, 0.25], wear: 0.3 });
    this.leafMat = mat('woodDark', { color: [0.36, 0.26, 0.17], wet: 0.7 });
    this.water = mat('glass', { color: [0.16, 0.27, 0.29], opacity: 0.82, rough: 0.04, side: THREE.DoubleSide });
    this.items = [];
    this.streams = new Map();
    this.gates = [];
    this.world = null;
  }

  setWorld(w) {
    this.key = null;
    this.clear();
    this.world = w;
  }

  clear() {
    for (const o of [...this.group.children]) {
      this.group.remove(o);
      o.traverse((q) => q.geometry?.dispose());
    }
    this.items = [];
    this.streams.clear();
    this.gates = [];
    this.built = false;
  }

  build(w) {
    this.built = true;
    for (const C of w.containers ?? []) {
      const P = C.P, L = P.def.look, S = C.spec;
      const root = new THREE.Group();
      if (L) {
        // a round one: staves (a little bulged for a butt), its floor, its hoops
        const g = new THREE.CylinderGeometry(L.R, L.R * (1 - (L.bulge ?? 0)), L.H, 20, 3, true);
        if (L.bulge) {
          const p = g.attributes.position;
          for (let i = 0; i < p.count; i++) {
            const y = p.getY(i) / L.H;
            const k = 1 + L.bulge * (1 - 4 * y * y);
            p.setX(i, p.getX(i) * k);
            p.setZ(i, p.getZ(i) * k);
          }
          g.computeVertexNormals();
        }
        const staves = new THREE.Mesh(g, this.wood);
        staves.position.y = L.H / 2;
        const inner = new THREE.Mesh(new THREE.CylinderGeometry(L.R * 0.94, L.R * 0.94, L.H * 0.98, 20, 1, true), this.woodIn);
        inner.position.y = L.H / 2;
        const floor = new THREE.Mesh(new THREE.CircleGeometry(L.R * 0.95, 20).rotateX(-Math.PI / 2), this.woodIn);
        floor.position.y = S.y0;
        root.add(staves, inner, floor);
        for (let k = 0; k < (L.hoops ?? 2); k++) {
          const y = L.H * (0.15 + (0.7 * k) / Math.max(1, (L.hoops ?? 2) - 1));
          const hoop = new THREE.Mesh(new THREE.CylinderGeometry(L.R * (1 + (L.bulge ?? 0) * (1 - 4 * (y / L.H - 0.5) ** 2)) + 0.004, L.R + 0.004, 0.035, 20, 1, true), this.iron);
          hoop.position.y = y;
          root.add(hoop);
        }
        root.traverse((o) => o.isMesh && ((o.castShadow = o.receiveShadow = true), cullStatic(o)));
        this.group.add(root);
      }
      // the water in it: a disc or a box's top, placed each frame
      const surf = new THREE.Mesh(S.R != null ? new THREE.CircleGeometry(S.R * 0.99, 24).rotateX(-Math.PI / 2) : new THREE.PlaneGeometry(2 * S.hw * 0.99, 2 * S.hd * 0.99).rotateX(-Math.PI / 2), this.water);
      surf.receiveShadow = true;
      cullStatic(surf);
      surf.visible = false;
      this.group.add(surf);
      this.items.push({ C, root: L ? root : null, surf, pose: { position: [0, 0, 0], quaternion: [0, 0, 0, 1] } });
    }
    for (const S of w.sluices ?? []) {
      // the hinge bar between the gate's posts, and its leaf (drawn once it is let go)
      const n = new THREE.Vector3(...S.n), ax = new THREE.Vector3(...S.axis);
      const basis = new THREE.Matrix4().makeBasis(n, UP, ax);
      const pivot = new THREE.Group();
      pivot.position.set(...S.p);
      pivot.quaternion.setFromRotationMatrix(basis);
      const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, S.width + 0.5, 10).rotateX(Math.PI / 2), this.iron);
      const swing = new THREE.Group();
      const T = 0.12;
      const leaf = new THREE.Group();
      const nb = Math.max(3, Math.round(S.height / 0.22));
      for (let k = 0; k < nb; k++) {
        const plank = new THREE.Mesh(new THREE.BoxGeometry(T, S.height / nb - 0.012, S.width), this.leafMat);
        plank.position.set(0, -((k + 0.5) * S.height) / nb, 0);
        leaf.add(plank);
      }
      for (const z of [-S.width * 0.35, S.width * 0.35]) {
        const strap = new THREE.Mesh(new THREE.BoxGeometry(0.02, S.height, 0.08), this.iron);
        strap.position.set(T / 2 + 0.01, -S.height / 2, z);
        leaf.add(strap);
      }
      leaf.visible = false;
      swing.add(leaf);
      pivot.add(bar, swing);
      pivot.traverse((o) => o.isMesh && ((o.castShadow = o.receiveShadow = true), cullStatic(o)));
      this.group.add(pivot);
      this.gates.push({ S, swing, leaf });
    }
  }

  /** A stream along path (world points): a tube of radius r, or (spread > 0) a sheet that wide across `across`. */
  streamGeometry(g, path, r, speed, spread = 0, across = [0, 0, 1]) {
    const pos = [], flow = [], ice = [], idx = [];
    let along = 0;
    const n = path.length;
    const t = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
    const ring = spread > 0 ? 2 : TUBE + 1;
    for (let j = 0; j < n; j++) {
      const p = path[j], q = path[Math.min(n - 1, j + 1)], o = path[Math.max(0, j - 1)];
      t.set(q[0] - o[0], q[1] - o[1], q[2] - o[2]).normalize();
      if (j > 0) along += Math.hypot(p[0] - path[j - 1][0], p[1] - path[j - 1][1], p[2] - path[j - 1][2]);
      const fall = Math.min(1, j / Math.max(1, n - 1));
      if (spread > 0) {
        c.set(...across);
        for (const s of [-0.5, 0.5]) {
          const w = spread * (1 + 0.15 * fall);
          pos.push(p[0] + c.x * s * w, p[1] + c.y * s * w, p[2] + c.z * s * w);
          flow.push(along, s * w, speed, Math.min(1, fall * 1.3));
          ice.push(0);
        }
      } else {
        a.crossVectors(t, Math.abs(t.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : UP).normalize();
        b.crossVectors(t, a).normalize();
        // (it thins as it speeds up falling, and frays: wider and whiter low down)
        const rr = r * (1 - 0.35 * fall) * (1 + 0.6 * fall * fall);
        for (let k = 0; k <= TUBE; k++) {
          const ang = (k / TUBE) * Math.PI * 2;
          c.copy(a).multiplyScalar(Math.cos(ang) * rr).addScaledVector(b, Math.sin(ang) * rr);
          pos.push(p[0] + c.x, p[1] + c.y, p[2] + c.z);
          flow.push(along, (k / TUBE) * Math.PI * 2 * r, speed, Math.min(1, fall * 1.4));
          ice.push(0);
        }
      }
    }
    for (let j = 1; j < n; j++)
      for (let k = 0; k < ring - 1; k++) {
        const i0 = (j - 1) * ring + k, i1 = j * ring + k;
        idx.push(i0, i1, i0 + 1, i0 + 1, i1, i1 + 1);
      }
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('aFlow', new THREE.Float32BufferAttribute(flow, 4));
    g.setAttribute('aIce', new THREE.Float32BufferAttribute(ice, 1));
    g.setIndex(idx);
    g.computeBoundingSphere();
  }

  streamMesh(key) {
    let it = this.streams.get(key);
    if (!it) {
      const m = new THREE.Mesh(new THREE.BufferGeometry(), this.ww?.sheetMat ?? this.water);
      m.renderOrder = 2;
      cullDynamic(m);
      this.group.add(m);
      it = { m, ver: null };
      this.streams.set(key, it);
    }
    it.seen = true;
    return it;
  }

  update(dt) {
    const w = this.world;
    if (!w) return;
    // (made again when the containers are known: sim/waterForce.js finds them on its first step)
    const key = `${w.containers ? w.containers.length : -1}:${w.sluices?.length ?? 0}`;
    if (key !== this.key && (w.containers || w.sluices || w.spouts)) {
      this.clear();
      this.key = key;
      this.build(w);
    }
    for (const it of this.streams.values()) it.seen = false;
    const alpha = w._physicsWorld?.alpha ?? 1;
    // the containers and their water
    for (const it of this.items) {
      const C = it.C, b = C.P.body, S = C.spec;
      const gone = C.P.state && C.P.state !== 'ok';
      b.interpolated(alpha, it.pose);
      const T = it.pose.position, Q = it.pose.quaternion;
      if (it.root) {
        it.root.visible = !gone;
        it.root.position.set(T[0], T[1], T[2]); // (the shape's frame: body.interpolated)
        it.root.quaternion.set(...Q);
      }
      const up = b.R[4];
      const fill = C.V / Math.max(1e-6, (S.R != null ? Math.PI * S.R * S.R : 4 * S.hw * S.hd) * S.H);
      it.surf.visible = !gone && C.V > 2e-4 && up > 0.55;
      if (!it.surf.visible) continue;
      const lp = [S.c?.[0] ?? 0, S.y0 + Math.min(S.H, S.H * fill) - 0.004, S.c?.[2] ?? 0];
      const wp = b.shapeToWorld(lp, [0, 0, 0]);
      // level with the world, turned with it about the vertical, a little narrower as it tilts, the slosh
      it.surf.position.set(wp[0] + C.s[0] * 0.3, wp[1], wp[2] + C.s[1] * 0.3);
      it.surf.quaternion.setFromAxisAngle(UP, Math.atan2(-b.R[6], b.R[0]));
      it.surf.scale.set(Math.max(0.3, up), 1, Math.max(0.3, up));
    }
    // the spouts' streams
    for (const S of w.spouts ?? []) {
      if (!S.flowing || !S.stream) continue;
      const k = this.streamMesh(S);
      if (k.ver !== S.streamT) {
        k.ver = S.streamT;
        const v = Math.hypot(...S.v) || 0.3;
        const r = Math.max(0.008, Math.min(0.25, Math.sqrt(S.Q / (Math.PI * Math.max(0.5, v)))));
        this.streamGeometry(k.m.geometry, S.stream.path, r, Math.max(0.6, v), S.spread > 0.3 ? S.spread : 0, S.across ?? [0, 0, 1]);
      }
    }
    // a container's pour over its lip: a short arc down from it
    for (const it of this.items) {
      const C = it.C;
      if (!C.pour || (w.time ?? 0) - C.pour.t > 0.25 || !(C.pour.Q > 1e-5)) continue;
      const k = this.streamMesh(C);
      const p0 = C.pour.p, b = C.P.body;
      const out = [p0[0] - b.pos[0], 0, p0[2] - b.pos[2]];
      const L = Math.hypot(out[0], out[2]) || 1;
      const v0 = 0.4 + Math.min(1.2, C.pour.Q * 30);
      const path = [];
      for (let j = 0; j <= 10; j++) {
        const t = j * 0.05;
        const p = [p0[0] + (out[0] / L) * v0 * t, p0[1] - 4.9 * t * t, p0[2] + (out[2] / L) * v0 * t];
        path.push(p);
        if (p[1] < (C.P.p?.[1] ?? 0) - 1.5) break;
      }
      const r = Math.max(0.01, Math.min(0.08, Math.sqrt(C.pour.Q / (Math.PI * v0)) * 1.5));
      this.streamGeometry(k.m.geometry, path, r, 1.2);
    }
    for (const [key, it] of this.streams) {
      it.m.visible = it.seen;
      if (!it.seen && (key.flowing === false)) it.ver = null;
    }
    // the gates let go
    for (const G of this.gates) {
      G.leaf.visible = !!G.S.open;
      G.swing.rotation.z = G.S.angle ?? 0;
    }
  }

  dispose() {
    this.clear();
    this.group.parent?.remove(this.group);
  }
}
