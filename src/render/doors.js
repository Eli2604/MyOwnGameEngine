import * as THREE from 'three';
import { MATERIALS } from '../sim/materials.js';
import { F_HIDDEN } from '../sim/world.js';
import { doorGlassBroken } from '../sim/doors.js';
import { raycastDrawn, nearestOf, toSim } from './pickThings.js';
import { mergeByMaterial } from './mergeStatic.js';
import { doorRigOf, doorSwing } from '../rig/rigParts.js';
import { mat } from './materials.js';

/**
 * Doors drawn as doors. A door is simulated as voxels (they burn, char, break,
 * block the air and the people); those voxels are hidden and this draws the door
 * itself in their place, by what it is made of:
 *
 *  - wood:      a plank door: vertical boards with gaps, wrought-iron straps with
 *               rivet heads, strap hinges, a ring pull and a keyhole plate
 *  - wood with a glass panel: an office door with a lever handle and a vision panel
 *  - steel:     a ship's watertight door: rounded panel, a raised stiffening frame,
 *               dog levers round the edge, hinge knuckles
 *  - aluminium with glass: a framed glass door with a push bar
 *  - style 'security' (a prim's doorStyle): a painted steel door, pressed panels, kick plate,
 *               butt hinges, a lever with a key cylinder, a closer, a hazard sign (the office's lab)
 *  - bars (`doorBars`): a dungeon gate of wrought-iron bars riveted to flat straps,
 *               with a heavy lock box (you see, and shoot, through it)
 *
 * A double door (a prim's doorRig 'double': rig/rigParts.js doorDouble) is two leaves, each half its width, hinged at
 * its two sides and swinging open together to the same side (FEAT-456 WP-DOORS2: sim/doorWalk.js opens it by both).
 *
 * It swings open on its hinge when the simulation opens it, darkens as its voxels
 * char, loses its glass when that breaks, and gives way to the voxels (what is left
 * of them) once it has burnt or been blown away for the most part.
 */
let woodTex = null;

function woodTexture() {
  if (woodTex !== null) return woodTex;
  if (typeof document === 'undefined' || typeof document.createElement('canvas').getContext !== 'function') return (woodTex = undefined);
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 512;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#6b4a2c';
  ctx.fillRect(0, 0, c.width, c.height);
  for (let k = 0; k < 90; k++) {
    ctx.strokeStyle = `rgba(${35 + Math.random() * 35},${20 + Math.random() * 18},8,${0.2 + Math.random() * 0.35})`;
    ctx.lineWidth = 0.6 + Math.random() * 2;
    const x = Math.random() * c.width;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    for (let y = 0; y <= c.height; y += 32) ctx.lineTo(x + Math.sin(y * 0.02 + x) * 4, y);
    ctx.stroke();
  }
  for (let k = 0; k < 4; k++) {
    // knots
    const x = Math.random() * c.width;
    const y = Math.random() * c.height;
    const g = ctx.createRadialGradient(x, y, 1, x, y, 9);
    g.addColorStop(0, 'rgba(30,16,6,0.9)');
    g.addColorStop(1, 'rgba(30,16,6,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - 10, y - 10, 20, 20);
  }
  woodTex = new THREE.CanvasTexture(c);
  woodTex.colorSpace = THREE.SRGBColorSpace;
  woodTex.wrapS = woodTex.wrapT = THREE.RepeatWrapping;
  return woodTex;
}

/** The size (m) of the cells the shut doors standing in one are drawn together in (DoorRenderer.batch). */
export const DOOR_CELL = 96;
/** A layer no camera draws: a batched door's own meshes there, still found by a click. */
export const HIDDEN_LAYER = 30;
const WHITE = new THREE.Color(1, 1, 1);

/** Materials alike enough to draw together (their colour taken into the vertices). */
function templateKey(m) {
  return [m.type, m.userData?.matKind ?? '-', m.userData?.pbr ?? '-', m.map?.source?.uuid ?? '-', m.roughness, m.metalness, m.transparent ? m.opacity : 1, m.side, m.emissive?.getHexString() ?? ''].join('|');
}

export class DoorRenderer {
  constructor(scene) {
    this.group = new THREE.Group();
    scene.add(this.group);
    this.items = [];
    // (render/materials.js; untextured: the doors' parts are merged into one mesh per look, templateKey)
    const std = (kind, color, rough, o = {}) => mat(kind, { color, rough, maps: false, ...o });
    this.m = {
      iron: std('iron', 0x4a4642, 0.5, { wear: 0.3 }),
      steel: std('paint', 0x7c8287, 0.5, { metal: 0.45, wear: 0.2 }),
      steelDark: std('paint', 0x4f5459, 0.55, { metal: 0.5, wear: 0.2 }),
      alu: std('aluminium', 0xb8bcc0, 0.35),
      brass: std('brass', 0xb08d4a, 0.35, { wear: 0.2 }),
      veneer: std('varnish', 0x8a6440, 0.5),
      glass: mat('glass', { color: 0x9fb8c4, rough: 0.05, metal: 0.1, opacity: 0.3, depthWrite: true }),
    };
  }

  setWorld(world) {
    for (const b of this.batches?.values() ?? []) b.mesh.geometry.dispose();
    this.group.clear();
    this.items = [];
    this.world = world;
    world.doors.forEach((d, k) => {
      if (d.name?.startsWith('drawbridge')) return; // (drawn turning on its hinge: render/castleCourt.js)
      const it = this.build(world, d, k);
      if (it) this.items.push(it);
    });
    this.batch();
  }

  /**
   * The doors that stand shut and whole drawn together: per cell of DOOR_CELL m (96) and per kind of
   * material, one mesh of all of them (each door's colour in its vertices). A city's hundreds of
   * doors were each a few draws (forty, before their parts were merged), twice over with the sun's
   * shadow. A door that opens, chars, loses its glass or goes leaves its batch (its vertices
   * collapsed there) and is drawn by itself; its own meshes, kept on a layer no camera draws, are
   * what a click finds.
   */
  batch() {
    this.batches = new Map();
    this.group.updateMatrixWorld(true);
    const inv = new THREE.Matrix4().copy(this.group.matrixWorld).invert();
    const rel = new THREE.Matrix4();
    const nm = new THREE.Matrix3();
    const v = new THREE.Vector3();
    const parts = new Map(); // key -> [{ it, mesh }]
    for (const it of this.items) {
      if (it.d.open || it.gone) continue;
      it.batched = [];
      const c = it.pivot.position;
      const cell = `${Math.floor(c.x / DOOR_CELL)},${Math.floor(c.z / DOOR_CELL)}`;
      it.pivot.traverse((m) => {
        if (!m.isMesh || m.isInstancedMesh || !m.visible || Array.isArray(m.material)) return;
        const key = cell + '|' + templateKey(m.material);
        (parts.get(key) ?? parts.set(key, []).get(key)).push({ it, m });
      });
    }
    for (const [key, list] of parts) {
      let nv = 0;
      let ni = 0;
      for (const { m } of list) {
        nv += m.geometry.attributes.position.count;
        ni += m.geometry.index ? m.geometry.index.count : m.geometry.attributes.position.count;
      }
      const pos = new Float32Array(nv * 3);
      const nrm = new Float32Array(nv * 3);
      const uv = new Float32Array(nv * 2);
      const col = new Float32Array(nv * 3);
      const idx = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni);
      let v0 = 0;
      let i0 = 0;
      const ranges = [];
      for (const { it, m } of list) {
        const g = m.geometry;
        const P = g.attributes.position, N = g.attributes.normal, T = g.attributes.uv, C = g.attributes.color;
        rel.multiplyMatrices(inv, m.matrixWorld);
        nm.getNormalMatrix(rel);
        const mc = m.material.color ?? WHITE;
        for (let k = 0; k < P.count; k++) {
          const o = v0 + k;
          v.fromBufferAttribute(P, k).applyMatrix4(rel);
          pos.set([v.x, v.y, v.z], o * 3);
          if (N) {
            v.fromBufferAttribute(N, k).applyMatrix3(nm).normalize();
            nrm.set([v.x, v.y, v.z], o * 3);
          }
          if (T) uv.set([T.getX(k), T.getY(k)], o * 2);
          col.set([mc.r * (C ? C.getX(k) : 1), mc.g * (C ? C.getY(k) : 1), mc.b * (C ? C.getZ(k) : 1)], o * 3);
        }
        const flip = rel.determinant() < 0;
        if (g.index) {
          const I = g.index.array;
          for (let k = 0; k < g.index.count; k += 3) {
            idx[i0 + k] = I[k] + v0;
            idx[i0 + k + 1] = I[k + (flip ? 2 : 1)] + v0;
            idx[i0 + k + 2] = I[k + (flip ? 1 : 2)] + v0;
          }
          i0 += g.index.count;
        } else {
          for (let k = 0; k < P.count; k++) idx[i0 + k] = v0 + k;
          i0 += P.count;
        }
        ranges.push({ it, start: v0, count: P.count });
        v0 += P.count;
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      geo.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
      geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
      geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
      geo.setIndex(new THREE.BufferAttribute(idx, 1));
      geo.computeBoundingSphere();
      const src = list[0].m.material;
      const mat = src.clone();
      mat.vertexColors = true;
      mat.color?.setRGB(1, 1, 1);
      const mesh = new THREE.Mesh(geo, mat);
      mesh.castShadow = list.some(({ m }) => m.castShadow);
      mesh.receiveShadow = true;
      mesh.matrixAutoUpdate = false;
      mesh.matrixWorldNeedsUpdate = true;
      mesh.userData.doorBatch = true;
      this.group.add(mesh);
      const b = { key, mesh, ranges };
      this.batches.set(key, b);
      for (const r of ranges) r.it.batched.push({ b, start: r.start, count: r.count });
      for (const { m } of list) m.layers.set(HIDDEN_LAYER);
    }
  }

  /** A door out of its batch: its vertices there collapsed, its own meshes drawn again. */
  unbatch(it) {
    if (!it.batched) return;
    for (const { b, start, count } of it.batched) {
      const P = b.mesh.geometry.attributes.position;
      P.array.fill(0, start * 3, (start + count) * 3);
      P.needsUpdate = true;
    }
    it.batched = null;
    it.pivot.traverse((m) => m.isMesh && m.layers.set(0));
  }

  /** The door's box, the axis it is thin along, what it is made of. */
  measure(w, d) {
    const vox = d.open && d.saved ? d.saved.map((s) => s.i) : d.voxels;
    if (!vox.length) return null;
    const lo = [Infinity, Infinity, Infinity];
    const hi = [-Infinity, -Infinity, -Infinity];
    const count = {};
    for (const i of vox) {
      const c = w.coords(i);
      for (let a = 0; a < 3; a++) {
        lo[a] = Math.min(lo[a], c[a]);
        hi[a] = Math.max(hi[a], c[a]);
      }
      const m = MATERIALS[w.mat[i]]?.name ?? 'wood';
      count[m] = (count[m] ?? 0) + 1;
    }
    const h = w.h;
    const size = [0, 1, 2].map((a) => (hi[a] - lo[a] + 1) * h);
    const thinAxis = size[0] < size[2] ? 0 : 2;
    const main = Object.entries(count).filter(([m]) => m !== 'glass').sort((a, b) => b[1] - a[1])[0]?.[0] ?? 'wood';
    const glass = d.glass.length > 0;
    let glassBox = null;
    if (glass) {
      const gl = [Infinity, Infinity, Infinity];
      const gh = [-Infinity, -Infinity, -Infinity];
      for (const i of d.glass) {
        const c = w.coords(i);
        for (let a = 0; a < 3; a++) {
          gl[a] = Math.min(gl[a], c[a]);
          gh[a] = Math.max(gh[a], c[a]);
        }
      }
      glassBox = { lo: gl.map((v) => v * h), hi: gh.map((v) => (v + 1) * h) };
    }
    return { lo: lo.map((v) => v * h), hi: hi.map((v, a) => (v + 1) * h), size, thinAxis, main, glassBox };
  }

  build(w, d, k) {
    const geo = this.measure(w, d);
    if (!geo) return null;
    const { lo, hi, size, thinAxis, main, glassBox } = geo;
    const wide = thinAxis === 0 ? 2 : 0; // the axis the door is wide along
    const W = size[wide];
    const H = size[1];
    const T = Math.max(0.045, Math.min(0.09, size[thinAxis]));
    // the pivot: at the hinge edge (low end of the wide axis), mid-thickness, on the floor
    const pivot = new THREE.Group();
    const mid = (lo[thinAxis] + hi[thinAxis]) / 2;
    if (wide === 0) pivot.position.set(lo[0], lo[1], mid);
    else pivot.position.set(mid, lo[1], lo[2]);
    pivot.rotation.y = wide === 0 ? 0 : -Math.PI / 2; // local +x along the door's width
    const leaf = new THREE.Group();
    pivot.add(leaf);
    const type = d.bars ? 'bars' : d.style === 'security' ? 'security' : main === 'steel' ? 'steel' : main === 'aluminium' ? 'glass' : glassBox ? 'office' : 'plank';
    // (a double: two leaves of half its width, the second hinged at the far side, turned round to face the same way:
    // its local +x back along the width, its swing mirrored; a vision panel's place is the single leaf's, so none)
    const double = doorRigOf(d) === 'doorDouble';
    const Wl = double ? W / 2 : W;
    const parts = this[type](leaf, Wl, H, T, double ? null : glassBox, lo, wide);
    let leaf2 = null;
    if (double) {
      const pivot2 = new THREE.Group();
      pivot2.position.x = W;
      pivot2.rotation.y = Math.PI;
      leaf2 = new THREE.Group();
      pivot2.add(leaf2);
      pivot.add(pivot2);
      const p2 = this[type](leaf2, Wl, H, T, null, lo, wide);
      if (parts && p2) {
        parts.glass = [...(parts.glass ?? []), ...(p2.glass ?? [])];
        parts.mats = [...(parts.mats ?? []), ...(p2.mats ?? [])];
      }
    }
    for (const L of [leaf, leaf2])
      L?.traverse((o) => {
        if (o.isMesh) {
          o.castShadow = true;
          o.receiveShadow = true;
        }
      });
    // (its boards, straps, rivets and hinges one mesh per material: ~40 draws were a door; the
    // glass kept apart, it goes when it breaks)
    mergeByMaterial(leaf, new Set(parts?.glass ?? []));
    if (leaf2) mergeByMaterial(leaf2, new Set(parts?.glass ?? []));
    this.group.add(pivot);
    // hide the voxels it stands for
    for (const i of d.voxels) w.flags[i] |= F_HIDDEN;
    w.geomVersion++;
    return { d, k, pivot, leaf, leaf2, W, Wl, angle: 0, n0: d.voxels.length, glassMeshes: parts?.glass ?? [], mats: parts?.mats ?? [], gone: false };
  }

  box(parent, mat, w, h, t, x, y, z) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, t), mat);
    m.position.set(x, y, z);
    parent.add(m);
    return m;
  }

  /** A dungeon gate: round wrought-iron bars through flat straps, hinges, a lock box. */
  bars(leaf, W, H) {
    const iron = this.m.iron.clone();
    iron.color.setHex(0x3a3633);
    iron.roughness = 0.65;
    const n = Math.max(4, Math.round(W / 0.13));
    const bar = new THREE.CylinderGeometry(0.014, 0.014, H - 0.02, 8);
    for (let k = 0; k < n; k++) {
      const m = new THREE.Mesh(bar, iron);
      m.position.set((W * (k + 0.5)) / n, H / 2, 0);
      leaf.add(m);
      // a spike where the bar comes through the top strap
      const tip = new THREE.Mesh(new THREE.ConeGeometry(0.02, 0.06, 6), iron);
      tip.position.set((W * (k + 0.5)) / n, H - 0.03, 0);
      leaf.add(tip);
    }
    for (const y of [0.08, H * 0.45, H - 0.12]) {
      this.box(leaf, iron, W, 0.05, 0.022, W / 2, y, 0);
      for (let k = 0; k < n; k++) {
        const r = new THREE.Mesh(new THREE.SphereGeometry(0.01, 6, 4), iron);
        r.position.set((W * (k + 0.5)) / n, y, 0.014);
        leaf.add(r);
      }
    }
    // hinge knuckles on the hinge side, the frame stile on both edges
    this.box(leaf, iron, 0.04, H, 0.04, 0.02, H / 2, 0);
    this.box(leaf, iron, 0.04, H, 0.04, W - 0.02, H / 2, 0);
    for (const y of [0.2, H - 0.25]) {
      const knuckle = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.14, 10), iron);
      knuckle.position.set(0, y, 0);
      leaf.add(knuckle);
    }
    // the lock: a box on the strap at hand height, a keyhole, a hasp
    this.box(leaf, iron, 0.14, 0.18, 0.07, W - 0.12, H * 0.45, 0.02);
    this.box(leaf, new THREE.MeshBasicMaterial({ color: 0x050403 }), 0.012, 0.035, 0.005, W - 0.12, H * 0.45 - 0.02, 0.058);
    return { mats: [iron] };
  }

  /** A plank door with iron straps (catacombs, cellars). */
  plank(leaf, W, H, T) {
    const tex = woodTexture();
    const n = Math.max(3, Math.round(W / 0.15));
    const pw = W / n;
    // (one material for all its planks: each plank's tone in its vertex colours, its own piece
    // of the grain in its UVs; a material and a texture each made every plank a draw of its own)
    const planks = mat('wood', { map: tex ?? null, color: 0xffffff, vertexColors: true, rough: 0.85, wear: 0.25, dirt: 0.2 });
    const mats = [planks];
    for (let k = 0; k < n; k++) {
      const tone = 0.78 + 0.3 * Math.random();
      const m = this.box(leaf, planks, pw - 0.008, H - 0.01, T * (0.92 + Math.random() * 0.1), pw * (k + 0.5), H / 2, 0);
      const g = m.geometry;
      const cols = new Float32Array(g.attributes.position.count * 3);
      for (let i = 0; i < cols.length; i += 3) cols.set([0.82 * tone, 0.72 * tone, 0.62 * tone], i);
      g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
      const ou = Math.random(), ov = Math.random();
      const uv = g.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 0.4 + ou, uv.getY(i) * (H / 2) + ov);
    }
    // wrought-iron straps across, with rivets; strap hinges on the hinge side
    for (const y of [0.25, H * 0.5, H - 0.25]) {
      this.box(leaf, this.m.iron, W * 0.96, 0.075, 0.014, W / 2, y, T / 2 + 0.007);
      for (let x = 0.07; x < W - 0.04; x += 0.15) {
        const r = new THREE.Mesh(new THREE.SphereGeometry(0.011, 6, 4), this.m.iron);
        r.position.set(x, y, T / 2 + 0.013);
        leaf.add(r);
      }
      const knuckle = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.12, 8), this.m.iron);
      knuckle.position.set(0, y, 0);
      leaf.add(knuckle);
    }
    // ring pull and keyhole plate
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.05, 0.008, 6, 16), this.m.iron);
    ring.position.set(W - 0.14, H * 0.47, T / 2 + 0.02);
    leaf.add(ring);
    this.box(leaf, this.m.iron, 0.05, 0.1, 0.01, W - 0.14, H * 0.55, T / 2 + 0.006);
    return { mats };
  }

  /** An office door: veneer, frame lines, lever handle, a vision panel. */
  office(leaf, W, H, T, gb, lo, wide) {
    const mat = this.m.veneer.clone();
    const glass = [];
    if (gb) {
      // the panel's place in the door (local x from the hinge side)
      const g0 = gb.lo[wide] - lo[wide];
      const g1 = gb.hi[wide] - lo[wide];
      const y0 = gb.lo[1] - lo[1];
      const y1 = gb.hi[1] - lo[1];
      this.box(leaf, mat, W, y0, T, W / 2, y0 / 2, 0);
      this.box(leaf, mat, W, H - y1, T, W / 2, (y1 + H) / 2, 0);
      this.box(leaf, mat, g0, y1 - y0, T, g0 / 2, (y0 + y1) / 2, 0);
      this.box(leaf, mat, W - g1, y1 - y0, T, (g1 + W) / 2, (y0 + y1) / 2, 0);
      glass.push(this.box(leaf, this.m.glass, g1 - g0, y1 - y0, 0.008, (g0 + g1) / 2, (y0 + y1) / 2, 0));
      // the glazing bead
      for (const [w2, h2, x, y] of [[g1 - g0 + 0.04, 0.02, (g0 + g1) / 2, y0], [g1 - g0 + 0.04, 0.02, (g0 + g1) / 2, y1], [0.02, y1 - y0, g0, (y0 + y1) / 2], [0.02, y1 - y0, g1, (y0 + y1) / 2]])
        this.box(leaf, this.m.steelDark, w2, h2, T + 0.01, x, y, 0);
    } else this.box(leaf, mat, W, H, T, W / 2, H / 2, 0);
    // lever handles both sides, an escutcheon
    for (const s of [-1, 1]) {
      this.box(leaf, this.m.alu, 0.03, 0.14, 0.012, W - 0.09, 1.0, s * (T / 2 + 0.006));
      this.box(leaf, this.m.alu, 0.13, 0.018, 0.018, W - 0.13, 1.03, s * (T / 2 + 0.04));
    }
    return { mats: [mat], glass };
  }

  /** A ship's watertight door. */
  steel(leaf, W, H, T) {
    const mat = this.m.steel.clone();
    this.box(leaf, mat, W, H, T, W / 2, H / 2, 0);
    // a raised stiffening frame and a cross stiffener
    for (const [w2, h2, x, y] of [[W - 0.08, 0.05, W / 2, 0.08], [W - 0.08, 0.05, W / 2, H - 0.08], [0.05, H - 0.16, 0.08, H / 2], [0.05, H - 0.16, W - 0.08, H / 2], [W - 0.16, 0.04, W / 2, H / 2]])
      this.box(leaf, this.m.steelDark, w2, h2, 0.03, x, y, T / 2 + 0.015);
    // dog levers round the edge (closing the door tight on its gasket)
    for (const [x, y, a] of [[W - 0.05, 0.35, 0], [W - 0.05, H / 2, 0], [W - 0.05, H - 0.35, 0], [W / 2, H - 0.05, Math.PI / 2], [W / 2, 0.05, Math.PI / 2], [0.05, H / 2, 0]]) {
      const lever = this.box(leaf, this.m.steelDark, 0.03, 0.16, 0.03, x, y, T / 2 + 0.03);
      lever.rotation.z = a + 0.4;
    }
    for (const y of [0.3, H - 0.3]) {
      const k = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.16, 10), this.m.steelDark);
      k.position.set(0, y, 0);
      leaf.add(k);
    }
    return { mats: [mat] };
  }

  /**
   * A steel security door (a lab's, a plant room's: the door style 'security'): a painted leaf
   * pressed with two recessed panels, a stainless kick plate, three butt hinges, a lever handle on
   * a long backplate with a key cylinder each side, an overhead closer's arm, a hazard sign.
   */
  security(leaf, W, H, T) {
    const paint = mat('paint', { color: 0x6c7774, rough: 0.5, metal: 0.35, wear: 0.25, maps: false });
    const recess = mat('paint', { color: 0x5b6562, rough: 0.55, metal: 0.35, wear: 0.15, maps: false });
    const sign = mat('paint', { color: 0xe2b21c, rough: 0.6, maps: false });
    const ink = mat('paint', { color: 0x111111, rough: 0.7, maps: false });
    this.box(leaf, paint, W, H, T, W / 2, H / 2, 0);
    for (const s of [-1, 1]) {
      const z = s * (T / 2);
      // two pressed panels: each a recess with a raised lip round it
      for (const [y0, y1] of [[0.32, 1.0], [1.12, H - 0.16]]) {
        const pw = W - 0.24, ph = y1 - y0, cy = (y0 + y1) / 2;
        this.box(leaf, recess, pw, ph, 0.004, W / 2, cy, z + s * 0.001);
        for (const [w2, h2, x, y] of [[pw + 0.03, 0.015, W / 2, y0], [pw + 0.03, 0.015, W / 2, y1], [0.015, ph, W / 2 - pw / 2, cy], [0.015, ph, W / 2 + pw / 2, cy]])
          this.box(leaf, paint, w2, h2, 0.012, x, y, z + s * 0.004);
      }
      // the kick plate, the lever on its backplate, the key cylinder under it
      this.box(leaf, this.m.alu, W - 0.06, 0.25, 0.003, W / 2, 0.14, z + s * 0.002);
      this.box(leaf, this.m.alu, 0.045, 0.26, 0.008, W - 0.1, 1.02, z + s * 0.004);
      const rose = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.03, 12).rotateX(Math.PI / 2), this.m.alu);
      rose.position.set(W - 0.1, 1.08, z + s * 0.02);
      leaf.add(rose);
      this.box(leaf, this.m.alu, 0.15, 0.022, 0.022, W - 0.16, 1.08, z + s * 0.04);
      const cyl = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.014, 10).rotateX(Math.PI / 2), this.m.brass);
      cyl.position.set(W - 0.1, 0.94, z + s * 0.012);
      leaf.add(cyl);
      // the sign at eye height: a yellow plate, a black band across it
      this.box(leaf, sign, 0.26, 0.18, 0.003, W / 2, 1.55, z + s * 0.006);
      this.box(leaf, ink, 0.2, 0.03, 0.002, W / 2, 1.58, z + s * 0.008);
      this.box(leaf, ink, 0.12, 0.016, 0.002, W / 2, 1.52, z + s * 0.008);
    }
    // three butt hinges on the hinge edge, the closer's body and arm at the head (one side)
    for (const y of [0.25, H / 2 + 0.1, H - 0.25]) {
      const k = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.11, 8), this.m.steelDark);
      k.position.set(-0.004, y, T / 2);
      leaf.add(k);
    }
    this.box(leaf, this.m.steelDark, 0.3, 0.06, 0.05, 0.32, H - 0.1, -T / 2 - 0.03);
    this.box(leaf, this.m.steelDark, 0.26, 0.015, 0.015, 0.5, H - 0.04, -T / 2 - 0.06);
    return { mats: [paint, recess] };
  }

  /** A framed glass door. */
  glass(leaf, W, H, T) {
    const f = 0.05;
    const glass = [this.box(leaf, this.m.glass, W - 2 * f, H - 2 * f, 0.01, W / 2, H / 2, 0)];
    for (const [w2, h2, x, y] of [[W, f, W / 2, f / 2], [W, f, W / 2, H - f / 2], [f, H, f / 2, H / 2], [f, H, W - f / 2, H / 2]]) this.box(leaf, this.m.alu, w2, h2, T, x, y, 0);
    for (const s of [-1, 1]) this.box(leaf, this.m.alu, W * 0.7, 0.03, 0.03, W / 2, 1.0, s * (T / 2 + 0.04));
    return { glass };
  }

  /**
   * A click on a door (render/pick.js): its leaf as drawn, shut or swung open. Shut, the door is
   * its hidden voxels (the one nearest the hit); open, they are out of the grid (sim/doors.js
   * keeps them): no voxel, the door itself. { distance, point, normal, voxel, thing: { kind:
   * 'door', k } } or null.
   */
  pick(ray, root) {
    const w = this.world;
    let best = null;
    for (const it of this.items) {
      if (it.gone) continue;
      const h = raycastDrawn(ray, it.pivot);
      if (h && (!best || h.distance < best.distance)) best = { ...h, it };
    }
    if (!best) return null;
    const { d, k } = best.it;
    const voxel = d.open ? -1 : nearestOf(w, d.voxels, toSim(root, best.point), (i) => w.mat[i] && w.doorTag[i] === k + 1);
    return { distance: best.distance, point: best.point, normal: best.normal, voxel, thing: { kind: 'door', k } };
  }

  update(dt) {
    const w = this.world;
    if (!w) return;
    for (const it of this.items) {
      if (it.gone) continue;
      const d = it.d;
      // open / shut by its clip (rig/rigParts.js: the Rig's door clips, their creak and all): a
      // hinged leaf swung on its hinge, a sliding one run along its width
      const k = doorRigOf(d), u = doorSwing((it.swing ??= {}), k, d.open, dt, d.center);
      if (k === 'doorSliding') {
        it.leaf.position.x = -u * (it.W ?? 1) * 0.95;
        it.angle = u * -1e-3;
      } else {
        it.angle = -1.55 * u;
        it.leaf.rotation.y = it.angle;
        // (a double's other leaf: turned round at the far side, so its swing the other way round)
        if (it.leaf2) it.leaf2.rotation.y = -it.angle;
      }
      // (the leaf as drawn, for a hand on it as it swings: sim/handContacts.js doorLeaf, followDoor; AAA-23 stage 4)
      // (a double's: its first leaf, half the width; sim/doorWalk.js takes both by the clip's grips)
      const L = (d.leafDrawn ??= { pivot: [0, 0, 0], yaw: 0, slide: 0, W: it.Wl ?? it.W });
      it.pivot.position.toArray(L.pivot);
      L.yaw = it.pivot.rotation.y + (k === 'doorSliding' ? 0 : it.angle);
      L.slide = k === 'doorSliding' ? -it.leaf.position.x : 0;
      // (swinging: drawn by itself from now on)
      if (it.batched && (d.open || Math.abs(it.angle) > 1e-4)) this.unbatch(it);
      // burnt or blown away for the most part: show what is left of the voxels instead
      if (!d.open) {
        // (a door that was shut again has its voxels back: drawn by this, not as voxels)
        if (d.voxels.some((i) => w.mat[i] && !(w.flags[i] & F_HIDDEN))) {
          for (const i of d.voxels) if (w.mat[i]) w.flags[i] |= F_HIDDEN;
          w.geomVersion++;
        }
        let left = 0;
        let ch = 0;
        for (const i of d.voxels)
          if (w.mat[i] && w.doorTag[i] === it.k + 1) {
            left++;
            ch += w.char[i];
          }
        if (left < it.n0 * 0.75) {
          this.unbatch(it);
          it.gone = true;
          it.pivot.visible = false;
          for (const i of d.voxels) if (w.mat[i]) w.flags[i] &= ~F_HIDDEN;
          w.geomVersion++;
          continue;
        }
        const dark = 1 - 0.8 * (left ? ch / left : 0);
        const broken = it.glassMeshes.length > 0 && doorGlassBroken(w, it.k);
        // (charring or its glass gone: drawn by itself, its own colour, from now on)
        if (it.batched && (dark < 0.995 || broken)) this.unbatch(it);
        for (const m of it.mats) {
          m.userData.base ??= m.color.clone();
          m.color.copy(m.userData.base).multiplyScalar(dark);
        }
        for (const g of it.glassMeshes) g.visible = !broken;
      }
    }
  }
}
