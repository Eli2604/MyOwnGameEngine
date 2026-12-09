import * as THREE from 'three';
import { patchShader, copyPatches } from './shaderPatch.js';
import { particles } from './particles.js';
import { QUALITY_PRESETS } from './quality.js';
import { mat } from './materials.js';
import { tyreDraw } from '../sim/tyres.js';

/**
 * The tyres drawn as they are (PLAN3 EU; sim/tyres.js): close up, each wheel's tyre squashed where
 * it meets the ground (its contact patch flattened on the road, the sidewall bulging out over it, by
 * its load and its air: a little on a good tyre, a lot soft, down to the rim flat), and the sparks off
 * a rim on a hard road; the spike strips and nail boards on the road (w.tyreHazards; the glass is the
 * shards' own, render/shards.js).
 *
 * The squash is a vertex patch ('tyreDeform', render/shaderPatch.js) on the wheel's own mesh (the
 * tyre's, or a merged wheel's: the shaped cars', the bikes'), its material a copy for that wheel while
 * it is within the tier's `near` m of the eye (its own uniforms: the ground's plane, the hub, the axle
 * in the mesh's frame, how far it is flattened, the bulge); past it, the shared material again (no cost).
 * A car's wheel (sim/tyres.js tyreDraw lowerBy) is drawn down by its load's squash close up.
 *
 * By tier (render/quality.js TIER_SECTIONS.tyres): near (m: 0, none), sparks (× the rate thrown off a rim).
 *
 *   R = new TyreRenderer(root); R.setTier(name); R.update(dt, camera, carsRenderer, world)
 */
export const tyreTier = (name) => QUALITY_PRESETS[name]?.tyres ?? QUALITY_PRESETS.medium.tyres;

const VERT_HEAD = `
uniform vec4 uTyN;    // the ground's normal (xyz) and its plane's height along it (w), in the mesh's frame
uniform vec4 uTyHub;  // the hub (xyz) and the tyre's radius (w)
uniform vec4 uTyAx;   // the axle (xyz) and the half width (w)
uniform vec4 uTyB;    // the bulge (m), the zone over the ground it fades in (m), the rim's radius (m), on
`;
const VERT_BODY = `
  if (uTyB.w > 0.5) {
    vec3 tyRel = transformed - uTyHub.xyz;
    float tyAx = dot(tyRel, uTyAx.xyz);
    float tyR = length(tyRel - uTyAx.xyz * tyAx);
    if (tyR > uTyB.z) {
      // under the ground: flattened onto it (the contact patch)
      float tyPen = uTyN.w - dot(transformed, uTyN.xyz);
      if (tyPen > 0.0) transformed += uTyN.xyz * tyPen;
      // over it, near it: the sidewall bulging out along the axle (the more the lower, the further out)
      float tyH = dot(transformed, uTyN.xyz) - uTyN.w;
      float tyZone = 1.0 - smoothstep(0.0, uTyB.y, tyH);
      float tyOut = smoothstep(0.25 * uTyAx.w, uTyAx.w, abs(tyAx)) * smoothstep(uTyB.z, uTyB.z + 0.3 * (uTyHub.w - uTyB.z), tyR);
      transformed += uTyAx.xyz * sign(tyAx) * uTyB.x * tyZone * tyZone * tyOut;
    }
  }
`;
function patchTyre(shader) {
  Object.assign(shader.uniforms, this.userData.tyreU);
  shader.vertexShader = shader.vertexShader.replace('#include <common>', `#include <common>\n${VERT_HEAD}`).replace('#include <begin_vertex>', `#include <begin_vertex>\n${VERT_BODY}`);
}

const _m = new THREE.Matrix4(), _v = new THREE.Vector3(), _hub = new THREE.Vector3(), _ax = new THREE.Vector3(), _n = new THREE.Vector3(), _b = new THREE.Vector3(), _q = new THREE.Quaternion();
const UP = new THREE.Vector3(0, 1, 0);

export class TyreRenderer {
  constructor(root) {
    this.root = root;
    this.tier = tyreTier('medium');
    this.group = new THREE.Group();
    this.group.name = 'tyres';
    root.add(this.group);
    this.strips = new Map(); // hazard -> its mesh
    this.patched = new Set(); // meshes with their own tyre material now
    this.stats = { near: 0, patched: 0, sparks: 0, ms: 0 };
  }

  setTier(name) {
    this.tier = tyreTier(name);
  }

  /** The wheels of a drawn vehicle: [{ i (its tyre), spin (the node that turns), steer (moved down by a car's squash), meshes, r }]. */
  wheelsOf(m) {
    if (m.tyreWheels) return m.tyreWheels;
    const list = [];
    const meshesIn = (node, r) => {
      const out = [];
      node.traverse((o) => {
        if (!o.isMesh || !o.geometry) return;
        if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere();
        const bs = o.geometry.boundingSphere;
        // (the tyre, or a whole wheel merged: as big as the wheel; not a spoke, the hub, the rim's face)
        if (bs.radius + bs.center.length() >= 0.85 * r) out.push(o);
      });
      return out;
    };
    if (m.tyreNodes) for (const q of m.tyreNodes) list.push({ i: q.i, spin: q.spin, steer: null, r: q.r, meshes: meshesIn(q.spin, q.r) });
    else for (const wl of m.wheels ?? []) if (wl.front !== undefined && wl.side !== undefined) list.push({ i: (wl.front ? 0 : 2) + (wl.side > 0 ? 1 : 0), spin: wl.spin, steer: wl.steer, r: wl.r, meshes: meshesIn(wl.spin, wl.r) });
    m.tyreWheels = list;
    return list;
  }

  /** A mesh's own tyre material (the shared one's copy with the patch), made once. */
  own(o) {
    const U = o.userData;
    if (!U.tyreMat) {
      const base = o.material;
      const mm = base.clone();
      copyPatches(base, mm);
      mm.userData.tyreU = { uTyN: { value: new THREE.Vector4() }, uTyHub: { value: new THREE.Vector4() }, uTyAx: { value: new THREE.Vector4() }, uTyB: { value: new THREE.Vector4() } };
      patchShader(mm, 'tyreDeform', patchTyre);
      U.tyreBase = base;
      U.tyreMat = mm;
    }
    if (o.material !== U.tyreMat) o.material = U.tyreMat;
    this.patched.add(o);
    return U.tyreMat.userData.tyreU;
  }

  release(o) {
    if (o.userData.tyreBase && o.material === o.userData.tyreMat) o.material = o.userData.tyreBase;
    this.patched.delete(o);
  }

  update(dt, camera, carsR, world) {
    const t0 = performance.now();
    this.stats.near = this.stats.sparks = 0;
    const near = this.tier.near ?? 0;
    const eye = camera?.position;
    const live = new Set();
    const fx = particles();
    for (const [c, m] of carsR?.items ?? []) {
      if (!c.spec || c.spec.tracked || !m.group?.visible) continue;
      const d = eye ? Math.hypot(c.x - eye.x, c.y - eye.y, c.z - eye.z) : Infinity;
      const close = near > 0 && d < near + Math.max(c.spec.L ?? 4, 2);
      const bike = c.spec.dyn === 'bike';
      if (bike && m.lodNear === false && !close) continue;
      const W = this.wheelsOf(m);
      if (!W.length) continue;
      if (close) this.stats.near++;
      for (const wl of W) {
        const D = tyreDraw(c, wl.i);
        // sparks off a rim on a hard road (thrown back and up from where it meets the road)
        if (D.sparks > 0 && fx && this.tier.sparks > 0 && d < 120) {
          const n = D.sparks * this.tier.sparks * 90 * dt;
          if (n > 0) {
            wl.spin.getWorldPosition(_hub);
            const cy = Math.cos(c.yaw), sy = Math.sin(c.yaw);
            const v = Math.hypot(c.vx, c.vz);
            const fwd = c.u >= 0 ? 1 : -1;
            fx.emit('spark', { pos: [_hub.x, _hub.y - wl.r + D.sink + 0.02, _hub.z], vel: [-cy * fwd * (0.4 * v + 2) + c.vx * 0.5, 1.2 + 0.08 * v, sy * fwd * (0.4 * v + 2) + c.vz * 0.5], count: n, jitter: 2.2, life: [0.15, 0.45], lod: true });
            this.stats.sparks += n;
          }
        }
        // a car's wheel down by its load's squash close up (render/cars.js put it at its spring's height, as a hard
        // wheel): its spinning node moved, nothing else sets its place
        const low = close && wl.steer && c.core?.wheels && !c.upturned ? D.lowerBy : 0;
        if (wl.spin.position.y !== -low) wl.spin.position.y = -low;
        if (!close || !wl.meshes.length) continue;
        wl.spin.updateWorldMatrix(true, false);
        wl.spin.getWorldPosition(_hub);
        // the axle: the spin node's z in the world; the ground's normal: up (a car's: its body's ground slope)
        _ax.set(0, 0, 1).applyQuaternion(wl.spin.getWorldQuaternion(_q)).normalize();
        if (bike) _n.copy(UP);
        else _n.set(0, 1, 0).applyQuaternion(m.group.getWorldQuaternion(_q)).normalize();
        // the round tyre's lowest point; the ground under it is `sink` over it (what is flattened)
        _b.copy(_n).addScaledVector(_ax, -_n.dot(_ax)).normalize();
        const bottom = _hub.clone().addScaledVector(_b, -wl.r);
        const bulge = Math.min(0.06, 0.32 * Math.max(D.sink, D.defl));
        for (const o of wl.meshes) {
          live.add(o);
          const U = this.own(o);
          // into the mesh's frame (no scale on a wheel's meshes)
          o.updateWorldMatrix(false, false);
          _m.copy(o.matrixWorld).invert();
          const hl = _v.copy(_hub).applyMatrix4(_m);
          U.uTyHub.value.set(hl.x, hl.y, hl.z, wl.r);
          const nl = _n.clone().transformDirection(_m);
          const pl = bottom.clone().addScaledVector(_n, Math.max(0, D.sink)).applyMatrix4(_m);
          U.uTyN.value.set(nl.x, nl.y, nl.z, nl.dot(pl));
          const al = _ax.clone().transformDirection(_m);
          const half = (bike ? (c.spec.bicycle ? 0.03 : 0.06) : c.spec.dyn === 'multibody' ? 0.1425 : 0.11);
          U.uTyAx.value.set(al.x, al.y, al.z, half);
          U.uTyB.value.set(bulge, 0.12 * wl.r + 0.6 * D.sink, Math.max(0.05, wl.r - D.wall * 1.15), 1);
        }
      }
    }
    // past near (or gone): the shared material again
    for (const o of [...this.patched]) if (!live.has(o)) this.release(o);
    this.stats.patched = this.patched.size;
    this.hazards(world);
    this.stats.ms = performance.now() - t0;
  }

  /** The spike strips and nail boards on the road (made once each). */
  hazards(w) {
    const H = w?.tyreHazards ?? [];
    for (const [h, g] of this.strips)
      if (!H.includes(h)) {
        this.group.remove(g);
        g.traverse((o) => o.geometry?.dispose?.());
        this.strips.delete(h);
      }
    for (const h of H) if (!this.strips.has(h)) this.strips.set(h, this.build(h));
  }

  build(h) {
    const g = new THREE.Group();
    g.name = `tyreHazard:${h.kind}`;
    g.position.set(h.c[0], h.c[1], h.c[2]);
    g.rotation.y = Math.atan2(-h.u[1], h.u[0]);
    const nails = h.kind === 'nails';
    const base = new THREE.Mesh(new THREE.BoxGeometry(h.len, nails ? 0.025 : 0.018, Math.min(h.width, nails ? 0.2 : 0.09)), nails ? mat('wood', { color: 0x8a6a45 }) : mat('plastic', { color: 0x1c1c1c, rough: 0.7 }));
    base.position.y = nails ? 0.0125 : 0.009;
    base.receiveShadow = base.castShadow = true;
    g.add(base);
    if (!nails) {
      // the hinged plastic strip's yellow segments between the black, every 0.3 m
      const seg = new THREE.InstancedMesh(new THREE.BoxGeometry(0.06, 0.02, 0.092), mat('plastic', { color: 0xd8b010, rough: 0.6 }), Math.max(1, Math.floor(h.len / 0.3)));
      for (let k = 0; k < seg.count; k++) seg.setMatrixAt(k, new THREE.Matrix4().makeTranslation(-h.len / 2 + 0.15 + k * 0.3, 0.01, 0));
      g.add(seg);
    }
    // the spikes (hollow steel, raked forward and back) or the nails, in rows along it
    const pitch = nails ? 0.06 : 0.075;
    const rows = nails ? [-0.06, 0, 0.06] : [-0.025, 0.025];
    const n = Math.max(1, Math.floor(h.len / pitch)) * rows.length;
    const spike = new THREE.InstancedMesh(new THREE.ConeGeometry(nails ? 0.002 : 0.0045, nails ? 0.035 : 0.042, 5), mat('steel', { color: 0xb8bcc0, rough: 0.35 }), n);
    const M = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
    let k = 0;
    for (let j = 0; j < n / rows.length; j++)
      rows.forEach((z, r) => {
        e.set((r % 2 ? 1 : -1) * (nails ? 0.05 : 0.35), 0, 0);
        q.setFromEuler(e);
        M.compose(new THREE.Vector3(-h.len / 2 + pitch / 2 + j * pitch, (nails ? 0.025 : 0.018) + 0.018, z), q, new THREE.Vector3(1, 1, 1));
        spike.setMatrixAt(k++, M);
      });
    g.add(spike);
    this.group.add(g);
    return g;
  }

  clear() {
    for (const o of [...this.patched]) this.release(o);
    for (const g of this.strips.values()) {
      this.group.remove(g);
      g.traverse((o) => o.geometry?.dispose?.());
    }
    this.strips.clear();
  }

  dispose() {
    this.clear();
    for (const o of this.patched) o.userData.tyreMat?.dispose?.();
    this.root.remove(this.group);
  }
}
