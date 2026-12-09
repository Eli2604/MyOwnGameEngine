import * as THREE from 'three';
import { mat } from './materials.js';

/**
 * Loose things a dragon can snatch up and throw (world.loose, ai/dragonAir.js): a steel drum, a
 * gas cylinder, a wooden crate, the rig's straw training dummy; and things of their own size and
 * stuff (o.box, o.look: a pane, a brick, a steel plate, a car door, a sandbag, a block of ice; a pot:
 * the impact lab, sim/impactLab.js). Drawn at their middle (o.p) and turned by o.rot (Euler, YXZ). A
 * burst cylinder is drawn split; a broken crate flattened; a dented thing pressed in where it was
 * struck (o.dents, physics/simPhysics.js contactOutcome: the one collision rule); a sandbag settled.
 */
// (what each look is drawn with: render/materials.js)
const LOOK = {
  glass: ['glass', { color: 0xcfe6ea, rough: 0.05 }], ice: ['glass', { color: 0xdcecf6, rough: 0.18 }],
  ceramic: ['terracotta', { color: 0xb0603c }], brick: ['brick', {}], concrete: ['concrete', {}], stone: ['stone', {}],
  steel: ['steel', { rough: 0.45, wear: 0.3 }], carDoor: ['carPaint', { color: 0x8a1f1c }], wood: ['wood', { color: 0x9a7448, wear: 0.2 }],
  sandbag: ['canvas', { color: 0x8a7a55, dirt: 0.3 }],
};
export class LooseRenderer {
  constructor(parent) {
    this.group = new THREE.Group();
    parent.add(this.group);
    this.items = new Map();
    // (by what each is: painted steel drums and bottles, a steel valve, a crate's boards, straw, a sack's burlap: render/materials.js)
    this.m = {
      drum: mat('paint', { color: 0x2f5a8a, rough: 0.45, wear: 0.35, dirt: 0.25 }),
      cylinder: mat('paint', { color: 0xb8322a, rough: 0.4, wear: 0.25, dirt: 0.15 }),
      valve: mat('steel', { color: 0x9a9ea2, rough: 0.3, maps: false }),
      crate: mat('wood', { color: 0x9a7448, rough: 0.85, wear: 0.2, dirt: 0.2 }),
      straw: mat('straw', { color: 0xc9a85e }),
      sack: mat('canvas', { color: 0x8a6e44, rough: 0.9, dirt: 0.2 }),
      post: mat('woodDark', { color: 0x5a4128, rough: 0.8, dirt: 0.3 }),
    };
  }

  build(o) {
    const g = new THREE.Group();
    const add = (geo, mat, x = 0, y = 0, z = 0, rx = 0, rz = 0) => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z);
      m.rotation.set(rx, 0, rz);
      m.castShadow = m.receiveShadow = true;
      g.add(m);
      return m;
    };
    if (o.kind === 'drum') {
      add(new THREE.CylinderGeometry(o.r, o.r, o.half * 2, 20), this.m.drum);
      for (const y of [-0.15, 0.15]) add(new THREE.TorusGeometry(o.r, 0.012, 6, 24), this.m.drum, 0, y * o.half * 2, 0, Math.PI / 2);
    } else if (o.kind === 'cylinder') {
      add(new THREE.CylinderGeometry(o.r, o.r, o.half * 1.6, 16), this.m.cylinder, 0, -o.half * 0.2);
      add(new THREE.SphereGeometry(o.r, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), this.m.cylinder, 0, o.half * 0.6);
      g.userData.valve = add(new THREE.CylinderGeometry(0.03, 0.04, 0.12, 8), this.m.valve, 0, o.half * 0.6 + o.r + 0.04);
    } else if (o.box) {
      // (segmented so a dent can press it in)
      const L = LOOK[o.look] ?? LOOK.wood;
      const seg = (s) => Math.max(1, Math.min(10, Math.round(s / 0.05)));
      const geo = new THREE.BoxGeometry(o.box[0] * 2, o.box[1] * 2, o.box[2] * 2, seg(o.box[0] * 2), seg(o.box[1] * 2), seg(o.box[2] * 2));
      g.userData.dentable = add(geo, mat(L[0], L[1]));
    } else if (o.kind === 'pot') {
      // a flower pot: wider at the rim, a lip
      const pts = [[0.001, -o.half], [o.r * 0.72, -o.half], [o.r * 0.92, o.half * 0.8], [o.r, o.half * 0.82], [o.r, o.half], [o.r * 0.9, o.half], [o.r * 0.82, -o.half * 0.8]].map(([x, y]) => new THREE.Vector2(x, y));
      g.userData.dentable = add(new THREE.LatheGeometry(pts, 20), mat(...(LOOK[o.look] ?? LOOK.ceramic)));
    } else if (o.kind === 'crate') {
      add(new THREE.BoxGeometry(o.r * 2, o.half * 2, o.r * 2), this.m.crate);
    } else {
      // the training dummy: a sack body on a post, a head, arms out stiff
      add(new THREE.CylinderGeometry(0.2, 0.17, 0.75, 12), this.m.sack, 0, 0.2);
      add(new THREE.SphereGeometry(0.14, 12, 10), this.m.sack, 0, 0.72);
      add(new THREE.CylinderGeometry(0.05, 0.05, 1.1, 8), this.m.straw, 0, 0.28, 0, 0, Math.PI / 2);
      add(new THREE.CylinderGeometry(0.035, 0.035, 0.9, 8), this.m.post, 0, -0.45);
    }
    this.group.add(g);
    return g;
  }

  update(world) {
    const list = world?.loose ?? [];
    const seen = new Set();
    for (const o of list) {
      seen.add(o);
      let g = this.items.get(o);
      if (!g) this.items.set(o, (g = this.build(o)));
      g.visible = !o.gone;
      g.position.set(o.p[0], o.p[1], o.p[2]);
      g.rotation.set(o.rot[0], o.rot[1], o.rot[2], 'YXZ');
      g.scale.set(1, o.broken ? 0.35 : 1 - (o.squash ?? 0), 1);
      if (o.dentVer && g.userData.dentVer !== o.dentVer && g.userData.dentable) dent(g.userData.dentable, o.dents), (g.userData.dentVer = o.dentVer);
      if (g.userData.valve) g.userData.valve.visible = !o.burst;
      if (o.burst) g.children[0].material = this.m.post; // (blackened, split)
    }
    for (const [o, g] of this.items)
      if (!seen.has(o)) {
        this.group.remove(g);
        g.traverse((m) => m.isMesh && m.geometry.dispose());
        this.items.delete(o);
      }
  }
}

/** The dents pressed into a thing's mesh (its own frame: each { at, depth, r }), from its shape as made. */
function dent(mesh, dents) {
  const pos = mesh.geometry.attributes.position;
  const base = (mesh.userData.base ??= pos.array.slice());
  const a = pos.array;
  a.set(base);
  for (const D of dents ?? []) {
    const l = Math.hypot(D.at[0], D.at[1], D.at[2]) || 1;
    const u = [-D.at[0] / l, -D.at[1] / l, -D.at[2] / l];
    for (let i = 0; i < a.length; i += 3) {
      const d = Math.hypot(base[i] - D.at[0], base[i + 1] - D.at[1], base[i + 2] - D.at[2]);
      if (d >= D.r * 1.6) continue;
      const k = D.depth * (1 - d / (D.r * 1.6)) ** 2;
      a[i] += u[0] * k;
      a[i + 1] += u[1] * k;
      a[i + 2] += u[2] * k;
    }
  }
  pos.needsUpdate = true;
  mesh.geometry.computeVertexNormals();
}
