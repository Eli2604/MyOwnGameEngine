import * as THREE from 'three';
import { CASES, MAGS } from '../sim/brass.js';
import { tiersOf } from './quality.js';

/**
 * Spent cases and dropped magazines (sim/brass.js) drawn instanced: one InstancedMesh of brass
 * cylinders (a 12-gauge shell red with a brass head: its colour per instance) and one of magazines.
 * Rebuilt only when the brass changes (w.brass.ver): nothing a frame while it all lies still. The
 * visible round of the bullet cam (sim/camRound.js) is a small bright slug with a short trail.
 *
 * How many may lie (by the quality tier, render/quality.js): BRASS_CAP; set on the world each frame
 * the tier changes (the sim drops the oldest past it).
 */
export const BRASS_CAP = tiersOf('brass'); // (render/quality.js: the presets' `brass`)
export const MAG_CAP = tiersOf('mags'); // (render/quality.js: the presets' `mags`)
const MAXC = 320, MAXM = 32;
/** The bullet cam's round by weapon (m: across, long): 5.56 mm, 7.62 mm, 9 mm. */
export const ROUND_SIZE = { rifle: { d: 0.0057, len: 0.023 }, carbine: { d: 0.0057, len: 0.023 }, marksman: { d: 0.0078, len: 0.029 }, mg: { d: 0.0078, len: 0.029 }, pistol: { d: 0.009, len: 0.015 }, secondary: { d: 0.009, len: 0.015 } };

/** A jacketed spitzer round, 1 across and 1 long along +z (the tip at +z, the base at 0). */
export function roundGeometry() {
  // its profile (radius, along): the boat tail, the bearing surface, the ogive to a point
  const P = [[0, 0], [0.36, 0], [0.5, 0.12], [0.5, 0.45]];
  for (let k = 1; k <= 8; k++) {
    const u = k / 8;
    P.push([0.5 * Math.sqrt(Math.max(0, 1 - u * u)) * (1 - 0.06 * u), 0.45 + 0.55 * u]);
  }
  const g = new THREE.LatheGeometry(P.map(([r, y]) => new THREE.Vector2(r, y)), 14);
  g.rotateX(Math.PI / 2); // (its axis along +z)
  g.computeVertexNormals();
  return g;
}
/** The trail: a cone 1 across at the round's base, 1 long behind it (along −z), bright to dark. */
export function trailGeometry() {
  const g = new THREE.ConeGeometry(0.5, 1, 10, 1, true);
  g.rotateX(-Math.PI / 2); // (its point along −z)
  g.translate(0, 0, -0.5);
  const pos = g.attributes.position, col = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const k = Math.max(0, 1 + pos.getZ(i)) ** 2 * 0.14;
    col.set([k * 0.85, k * 0.9, k], i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}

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
    // the bullet cam's round (roundGeometry: a jacketed spitzer, its ogive, bearing surface and boat
    // tail, 1 long along +z, the tip at +z; scaled to the calibre) and a faint trail of disturbed air
    // behind it: a thin cone, bright at the round, gone at its end (vertex colours, additive)
    this.round = new THREE.Mesh(roundGeometry(), new THREE.MeshStandardMaterial({ color: 0xc8823c, metalness: 0.9, roughness: 0.22, emissive: 0x2a1406 }));
    this.round.visible = false;
    this.round.frustumCulled = false;
    this.trail = new THREE.Mesh(trailGeometry(), new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }));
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
    // the bullet cam's round in flight, along its way; its trail stretched by its speed
    const r = (w.camRounds ?? []).find((x) => !x.arrived);
    this.round.visible = this.trail.visible = !!r;
    if (r) {
      const C = ROUND_SIZE[r.weapon] ?? ROUND_SIZE.rifle;
      const v = this._p.set(r.v[0], r.v[1], r.v[2]);
      const sp = v.length() || 1;
      this.round.position.set(r.p[0], r.p[1], r.p[2]);
      this.round.lookAt(r.p[0] + v.x / sp, r.p[1] + v.y / sp, r.p[2] + v.z / sp);
      this.round.scale.set(C.d, C.d, C.len);
      this.trail.position.copy(this.round.position);
      this.trail.quaternion.copy(this.round.quaternion);
      this.trail.scale.set(C.d * 0.7, C.d * 0.7, Math.min(0.14, 0.05 + sp * 0.0001));
    }
  }
}
