import * as THREE from 'three';
import { CASES, MAGS } from '../sim/brass.js';

/**
 * Spent cases and dropped magazines (sim/brass.js) drawn instanced: one InstancedMesh of brass
 * cylinders (a 12-gauge shell red with a brass head: its colour per instance) and one of magazines.
 * Rebuilt only when the brass changes (w.brass.ver): nothing a frame while it all lies still. The
 * visible round of the bullet cam (sim/camRound.js) is a small bright slug with a short trail.
 *
 * How many may lie (by the quality tier, render/quality.js): BRASS_CAP; set on the world each frame
 * the tier changes (the sim drops the oldest past it).
 */
export const BRASS_CAP = { ultra: 320, high: 200, medium: 120, low: 60, lowest: 24 };
export const MAG_CAP = { ultra: 32, high: 20, medium: 12, low: 8, lowest: 4 };
const MAXC = 320, MAXM = 32;

export class BrassRenderer {
  constructor(scene) {
    this.group = new THREE.Group();
    this.group.name = 'brass';
    scene.add(this.group);
    // a case: a cylinder 1 long, 1 across (scaled per case), its axis along x
    const cg = new THREE.CylinderGeometry(0.5, 0.5, 1, 8, 1);
    cg.rotateZ(Math.PI / 2);
    const brass = new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 0.8, roughness: 0.3, emissive: 0x140e04 }); // (a faint glow of its own: a lit case reads at a few metres where there is no sky to reflect)
    this.cases = new THREE.InstancedMesh(cg, brass, MAXC);
    this.cases.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAXC * 3), 3);
    this.cases.count = 0;
    this.cases.frustumCulled = false;
    this.cases.castShadow = false;
    const mg = new THREE.BoxGeometry(1, 1, 1);
    this.mags = new THREE.InstancedMesh(mg, new THREE.MeshStandardMaterial({ color: 0x3a3c3e, metalness: 0.45, roughness: 0.55 }), MAXM);
    this.mags.count = 0;
    this.mags.frustumCulled = false;
    this.mags.castShadow = true;
    // the bullet cam's round: a pointed slug and a short streak behind it
    const slug = new THREE.CylinderGeometry(0.0025, 0.004, 0.03, 8);
    slug.rotateX(Math.PI / 2);
    this.round = new THREE.Mesh(slug, new THREE.MeshStandardMaterial({ color: 0xc8823c, metalness: 0.85, roughness: 0.25, emissive: 0x2a1406 }));
    this.round.visible = false;
    this.trailGeo = new THREE.BufferGeometry();
    this.trailPos = new Float32Array(2 * 3);
    this.trailGeo.setAttribute('position', new THREE.BufferAttribute(this.trailPos, 3));
    this.trail = new THREE.Line(this.trailGeo, new THREE.LineBasicMaterial({ color: 0xd8e4ff, transparent: true, opacity: 0.35, depthWrite: false }));
    this.trail.frustumCulled = false;
    this.trail.visible = false;
    this.group.add(this.cases, this.mags, this.round, this.trail);
    this.ver = -1;
    this.tier = null;
    this._m = new THREE.Matrix4();
    this._q = new THREE.Quaternion();
    this._e = new THREE.Euler();
    this._s = new THREE.Vector3();
    this._p = new THREE.Vector3();
    this._c = new THREE.Color();
  }
  setWorld(world) {
    this.world = world;
    this.ver = -1;
    this.tier = null;
  }
  /** Each frame: the caps by the tier (when it changes), the instances when the brass changed, the visible round. */
  update(tier = 'high') {
    const w = this.world;
    if (!w) return;
    if (w.brass && tier !== this.tier) {
      this.tier = tier;
      w.brass.cap = BRASS_CAP[tier] ?? BRASS_CAP.high;
      w.brass.magCap = MAG_CAP[tier] ?? MAG_CAP.high;
    }
    const B = w.brass;
    if (B && B.ver !== this.ver) {
      this.ver = B.ver;
      let nc = 0, nm = 0;
      for (const it of B.items) {
        if (it.kind === 'case') {
          if (nc >= MAXC) continue;
          const C = CASES[it.type];
          // (lying: on its side, rolled about its axis; in the air: tumbling)
          this._e.set(it.roll, it.yaw, it.rest ? 0 : it.roll * 0.7);
          this._q.setFromEuler(this._e);
          this._s.set(C.len, C.r * 2, C.r * 2);
          this._p.set(it.p[0], it.p[1], it.p[2]);
          this._m.compose(this._p, this._q, this._s);
          this.cases.setMatrixAt(nc, this._m);
          this._c.set(C.tone === 'shell' ? 0x9a1c18 : 0xd8a548);
          this.cases.setColorAt(nc, this._c);
          nc++;
        } else {
          if (nm >= MAXM) continue;
          const M = MAGS[it.type];
          // (lying flat on its side: its length along the ground, its thin side down, its centre half
          // its width up, where the sim rests it; falling: on end, turning over. It was turned so its
          // depth stood up from a centre at half its width, most of it under the ground)
          if (it.rest) {
            this._e.set(0, it.yaw, 0);
            this._s.set(M.size[0], M.size[1], M.size[2]);
          } else {
            this._e.set(it.yaw * 0.5, it.yaw, 0);
            this._s.set(M.size[1], M.size[0], M.size[2]);
          }
          this._q.setFromEuler(this._e);
          this._p.set(it.p[0], it.p[1], it.p[2]);
          this._m.compose(this._p, this._q, this._s);
          this.mags.setMatrixAt(nm, this._m);
          nm++;
        }
      }
      this.cases.count = nc;
      this.mags.count = nm;
      this.cases.instanceMatrix.needsUpdate = true;
      if (this.cases.instanceColor) this.cases.instanceColor.needsUpdate = true;
      this.mags.instanceMatrix.needsUpdate = true;
    }
    // the bullet cam's round in flight
    const r = (w.camRounds ?? []).find((x) => !x.arrived);
    this.round.visible = this.trail.visible = !!r;
    if (r) {
      this.round.position.set(r.p[0], r.p[1], r.p[2]);
      const v = this._p.set(r.v[0], r.v[1], r.v[2]);
      const sp = v.length() || 1;
      this.round.lookAt(r.p[0] + v.x / sp, r.p[1] + v.y / sp, r.p[2] + v.z / sp);
      const L = Math.min(1.2, sp * 0.0016);
      this.trailPos.set([r.p[0], r.p[1], r.p[2], r.p[0] - (v.x / sp) * L, r.p[1] - (v.y / sp) * L, r.p[2] - (v.z / sp) * L]);
      this.trailGeo.attributes.position.needsUpdate = true;
    }
  }
}
