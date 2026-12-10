import * as THREE from 'three';
import { cullDynamic } from './culling.js';
import { material } from './pbr.js';
import { mat } from './materials.js';
import { RigPointLight } from './lightRig.js';

/**
 * The furniture's bodies (sim/furniture.js): every part of every piece one instance of a box or a
 * cylinder (a draw call for each kind of part for the whole house: plain, upholstered, metal and wooden
 * boxes and round parts, glass; their materials render/materials.js's), at its body's pose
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
// the other parts by what they are made of (render/materials.js): upholstery matt cloth, the frames and fittings metal,
// the rest (plastic, ceramic, paper, glass panels) a satin finish; the part's colour per instance over each
const SOFT = new Set(['fabric', 'foam', 'cotton', 'polyester', 'books', 'pages', 'wick']);
const METAL = new Set(['steel', 'aluminium', 'copper', 'brass', 'cable', 'steelProfile', 'liion']);
const classOf = (q) => (SOFT.has(q.material) ? 'soft' : METAL.has(q.material) ? 'metal' : 'plain');

export class FurnitureRenderer {
  constructor(parent) {
    this.group = new THREE.Group();
    parent.add(this.group);
    const mk = (geo, mat) => {
      const m = new THREE.InstancedMesh(geo, mat, MAX);
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 3), 3);
      cullDynamic(m);
      m.castShadow = m.receiveShadow = true;
      m.count = 0;
      this.group.add(m);
      return m;
    };
    const boxG = new THREE.BoxGeometry(1, 1, 1), roundG = new THREE.CylinderGeometry(0.5, 0.5, 1, 16);
    // (white: the instance's colour is the part's; textured cloth on the tiers that texture it)
    const plain = mat('plasticMatte', { color: 0xffffff, rough: 0.6, rain: 0 });
    const soft = mat('fabric', { color: 0xffffff, rain: 0, dirt: 0.15 });
    const metal = mat('steel', { color: 0xffffff, rough: 0.4, rain: 0, maps: false });
    this.box = mk(boxG, plain);
    this.round = mk(roundG, plain);
    this.softBox = mk(boxG, soft);
    this.softRound = mk(roundG, soft);
    this.metalBox = mk(boxG, metal);
    this.metalRound = mk(roundG, metal);
    this.glass = mk(new THREE.CylinderGeometry(0.5, 0.42, 1, 16, 1, true), mat('glass', { opacity: 0.35, side: THREE.DoubleSide, rain: 0 }));
    this.glass.castShadow = false;
    // (the wooden parts, textured: render/pbr.js; made in the browser, a flat box in node)
    let wood = null;
    try {
      wood = material('timberPlanks', { scale: 0.35, space: 'object', dirt: 0.35, moss: 0 });
    } catch {
      wood = new THREE.MeshStandardMaterial({ roughness: 0.75 });
    }
    this.woodBox = mk(boxG, wood);
    this.woodRound = mk(roundG, wood);
    this.meshes = [this.box, this.round, this.softBox, this.softRound, this.metalBox, this.metalRound, this.glass, this.woodBox, this.woodRound];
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
    const n = new Map(this.meshes.map((m) => [m, 0]));
    for (const P of world.furniture ?? []) {
      P._slots = P.def.parts.map((q) => {
        const glass = q.material === 'glass' && q.round;
        const wood = isWood(q);
        const c = classOf(q);
        const mesh = glass ? this.glass : wood ? (q.round ? this.woodRound : this.woodBox) : c === 'soft' ? (q.round ? this.softRound : this.softBox) : c === 'metal' ? (q.round ? this.metalRound : this.metalBox) : q.round ? this.round : this.box;
        const i = n.get(mesh);
        n.set(mesh, i + 1);
        return { mesh, i, wood };
      });
      P._drawn = -1;
    }
    for (const m of this.meshes) m.count = Math.min(MAX, n.get(m));
    this.built = true;
  }

  update(world, camera) {
    if (!world?.furniture?.length || !world.furnitureReady) {
      if (this.world !== world) {
        this.world = world;
        for (const m of this.meshes) m.count = 0;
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
        // (a part drawn by its own renderer: a round bucket's staves, render/waterForce.js; the box its collision)
        if (q.hide) {
          slot.mesh.setMatrixAt(slot.i, this.zero);
          touched.add(slot.mesh);
          return;
        }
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
