import * as THREE from 'three';
import { material } from './pbr.js';
import { RigPointLight } from './lightRig.js';

/**
 * The furniture's bodies (sim/furniture.js): every part of every piece one instance of a box or a
 * cylinder (three draw calls for the whole house: boxes, round parts, glass), at its body's pose
 * between the last two physics steps. Its colour darkens with its char and glows a little where it
 * burns (the flames themselves are the fire's: render/flames.js from the air's flames); a lit
 * lamp's shade glows and the nearest few lamps light the room (point lights); a cracked TV's
 * screen shows grey. Broken and collapsed pieces are gone (their shards: render/windows.js; their
 * embers: voxels). Only the awake bodies' matrices are written each frame.
 */
const MAX = 4000;
const LIGHTS = 6;
const CHAR = [0.05, 0.04, 0.035];
/**
 * Wooden parts (a table's top and legs, a wooden chair): the library's wood (render/pbr.js
 * timberPlanks: its grain and boards) instead of a flat colour; the part's colour over it as the
 * texture's own colour scaled to it (WOOD_REF: the texture's colour, sRGB), so a dark table stays dark.
 */
export const WOOD_REF = [0.6, 0.45, 0.32];
export function woodTint(c) {
  return [0, 1, 2].map((i) => Math.min(2, (c[i] / WOOD_REF[i]) ** 2));
}
const isWood = (q) => q.material === 'wood';

export class FurnitureRenderer {
  constructor(parent) {
    this.group = new THREE.Group();
    parent.add(this.group);
    const mk = (geo, mat) => {
      const m = new THREE.InstancedMesh(geo, mat, MAX);
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 3), 3);
      m.frustumCulled = false;
      m.castShadow = m.receiveShadow = true;
      m.count = 0;
      this.group.add(m);
      return m;
    };
    this.box = mk(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ roughness: 0.75, metalness: 0.05 }));
    this.round = mk(new THREE.CylinderGeometry(0.5, 0.5, 1, 16), new THREE.MeshStandardMaterial({ roughness: 0.55, metalness: 0.05 }));
    this.glass = mk(new THREE.CylinderGeometry(0.5, 0.42, 1, 16, 1, true), new THREE.MeshStandardMaterial({ roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.35, side: THREE.DoubleSide, depthWrite: false }));
    this.glass.castShadow = false;
    // (the wooden parts, textured: render/pbr.js; made in the browser, a flat box in node)
    let wood = null;
    try {
      wood = material('timberPlanks', { scale: 0.35, space: 'object', dirt: 0.35, moss: 0 });
    } catch {
      wood = new THREE.MeshStandardMaterial({ roughness: 0.75 });
    }
    this.woodBox = mk(new THREE.BoxGeometry(1, 1, 1), wood);
    this.woodRound = mk(new THREE.CylinderGeometry(0.5, 0.5, 1, 16), wood);
    this.lights = [];
    for (let k = 0; k < LIGHTS; k++) {
      const L = new RigPointLight(0xffd8a0, 0, 6, 1.6);
      L.visible = false;
      this.group.add(L);
      this.lights.push(L);
    }
    this.world = null;
    this.m = new THREE.Matrix4();
    this.pm = new THREE.Matrix4();
    this.q = new THREE.Quaternion();
    this.v = new THREE.Vector3();
    this.s = new THREE.Vector3();
    this.zero = new THREE.Matrix4().makeScale(0, 0, 0);
    this.pose = { position: [0, 0, 0], quaternion: [0, 0, 0, 1] };
  }

  /** Each part to its mesh and slot (once a world's furniture is made). */
  build(world) {
    this.world = world;
    this.slots = [];
    let nb = 0, nr = 0, ng = 0, nwb = 0, nwr = 0;
    for (const P of world.furniture ?? []) {
      P._slots = P.def.parts.map((q) => {
        const glass = q.material === 'glass' && q.round;
        const wood = isWood(q);
        const mesh = glass ? this.glass : wood ? (q.round ? this.woodRound : this.woodBox) : q.round ? this.round : this.box;
        const i = glass ? ng++ : wood ? (q.round ? nwr++ : nwb++) : q.round ? nr++ : nb++;
        return { mesh, i, wood };
      });
      P._drawn = -1;
    }
    this.box.count = Math.min(MAX, nb);
    this.round.count = Math.min(MAX, nr);
    this.glass.count = Math.min(MAX, ng);
    this.woodBox.count = Math.min(MAX, nwb);
    this.woodRound.count = Math.min(MAX, nwr);
    this.built = true;
  }

  update(world, camera) {
    if (!world?.furniture?.length || !world.furnitureReady) {
      if (this.world !== world) {
        this.world = world;
        this.box.count = this.round.count = this.glass.count = this.woodBox.count = this.woodRound.count = 0;
        for (const L of this.lights) L.visible = false;
      }
      return;
    }
    if (this.world !== world || !this.built || world.furniture[0]._slots === undefined) this.build(world);
    const alpha = world._physicsWorld?.alpha ?? 1;
    const touched = new Set();
    for (const P of world.furniture) {
      const b = P.body;
      // (an asleep, unchanged piece keeps its matrices and colours)
      const key = P.state === 'ok' ? (b.sleeping ? 1 : 2) + (P.maxT > 60 || P.burning ? 4 : 0) + (P.lit ? 8 : 0) + (P.cracked ? 16 : 0) : -9;
      if (key === P._drawn && (b.sleeping || P.state !== 'ok') && !(key & 4)) continue;
      P._drawn = key;
      if (P.state !== 'ok') {
        for (const s of P._slots) {
          if (s.i >= MAX) continue;
          s.mesh.setMatrixAt(s.i, this.zero);
          touched.add(s.mesh);
        }
        continue;
      }
      b.interpolated(alpha, this.pose);
      const T = this.pose.position, Q = this.pose.quaternion;
      this.pm.compose(this.v.set(T[0], T[1], T[2]), this.q.set(Q[0], Q[1], Q[2], Q[3]), this.s.set(1, 1, 1));
      P.def.parts.forEach((q, k) => {
        const slot = P._slots[k];
        if (slot.i >= MAX) return;
        const S = P.parts[k];
        this.m.makeScale(Math.max(1e-3, q.s[0] * 2), Math.max(1e-3, q.s[1] * 2), Math.max(1e-3, q.s[2] * 2));
        this.m.setPosition(q.c[0], q.c[1], q.c[2]);
        this.m.premultiply(this.pm);
        slot.mesh.setMatrixAt(slot.i, this.m);
        // its colour: its own, charred towards black, glowing where it burns; a lit shade bright
        const c = q.color ?? [0.6, 0.6, 0.6];
        const ch = Math.min(1, S.char * 0.92);
        // (wood: the texture carries its colour; the part's scales it)
        const L = slot.wood ? woodTint(c) : [c[0] ** 2, c[1] ** 2, c[2] ** 2];
        let r = L[0] * (1 - ch) + CHAR[0] * ch, g = L[1] * (1 - ch) + CHAR[1] * ch, bl = L[2] * (1 - ch) + CHAR[2] * ch;
        if (S.burning) {
          const f = 0.6 + 0.4 * Math.sin((world.time ?? 0) * 9 + k);
          r += 0.9 * f;
          g += 0.25 * f;
        }
        if (P.lit && q.material === 'fabric' && P.def.light) (r = r * 2.2 + 0.4), (g = g * 2.2 + 0.32), (bl = bl * 2.2 + 0.18);
        if (P.cracked && k === P.def.screen) (r = 0.25), (g = 0.27), (bl = 0.3);
        const a = slot.mesh.instanceColor.array;
        a[slot.i * 3] = r;
        a[slot.i * 3 + 1] = g;
        a[slot.i * 3 + 2] = bl;
        touched.add(slot.mesh);
      });
    }
    for (const mesh of touched) {
      mesh.instanceMatrix.needsUpdate = true;
      mesh.instanceColor.needsUpdate = true;
    }
    // the lamps lit nearest the camera light the room
    const cam = camera?.position;
    const lit = world.furniture.filter((P) => P.lit && P.state === 'ok' && P.lightAt);
    if (cam) lit.sort((a, b) => (a.lightAt[0] - cam.x) ** 2 + (a.lightAt[1] - cam.y) ** 2 + (a.lightAt[2] - cam.z) ** 2 - ((b.lightAt[0] - cam.x) ** 2 + (b.lightAt[1] - cam.y) ** 2 + (b.lightAt[2] - cam.z) ** 2));
    this.lights.forEach((L, k) => {
      const P = lit[k];
      L.visible = !!P;
      if (!P) return;
      const D = P.def.light;
      L.position.set(P.lightAt[0], P.lightAt[1], P.lightAt[2]);
      L.color.setRGB(D.color[0], D.color[1], D.color[2]);
      L.intensity = D.power / 12;
      L.distance = D.range;
    });
  }
}
