import * as THREE from 'three';
import { cullDynamic } from './culling.js';
import { stsCrane, straddleCarrier, FT40, CH, CW } from '../models/port.js';
import { TERMINAL, swayOf } from '../harbour/terminal.js';
import { mat } from './materials.js';
import { rigOf, compileJoints, jointsPose } from '../rig/rigFiles.js';

/** A machine's pose: its joints' nodes (plain: a position and a rotation each), set from its state by its rig file's joints. */
const node = () => ({ position: { x: 0, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0 } });
function machinePose(rig) {
  const nodes = Object.fromEntries(Object.keys(rig.joints).map((id) => [id, node()]));
  return { nodes, joints: compileJoints(rig.joints, nodes) };
}

/**
 * The container terminal at work drawn (src/harbour/terminal.js, world.terminal), batched: a few
 * instanced meshes for all of it, whatever moves.
 *
 *  - the gantry cranes: each crane's portal, boom and A-frame one geometry (its model's own prims,
 *    models/port.js stsCrane bare, with their colours) drawn as instances where their gantries
 *    have them; the trolleys with their cabs; the spreaders swinging on their ropes;
 *  - the straddle carriers: their frames (straddleCarrier bare) at their poses, their spreaders
 *    on their ropes at their hoists' heights;
 *  - the boxes: one instanced box, its ribbed steel (a texture of the corrugation) in each line's
 *    colour, on the ship's deck, in the working blocks, on the apron, on a spreader.
 *
 * Each machine is posed by its rig file's joints (public/examples/rigs/cranes.rig.json: a crane's gantry, trolley
 * and hoist, a carrier's travel, heading and hoist) from its state in the scheduler (src/harbour/terminal.js).
 *
 * Seven draw calls for three cranes, six carriers and a few hundred boxes.
 */
const MAXBOX = 600;
const CRANE = rigOf('cranes', 'stsCrane'), CARRIER = rigOf('cranes', 'straddleCarrier');

/** A geometry of a model's prims (boxes and cylinders), its colours per vertex. */
export function primsGeometry(prims) {
  const parts = [];
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), d = new THREE.Vector3();
  for (const P of prims) {
    if (P.mode === 'carve' || P.mode === 'replace') continue;
    let g = null;
    if (P.shape === 'box') {
      const sx = P.max[0] - P.min[0], sy = P.max[1] - P.min[1], sz = P.max[2] - P.min[2];
      g = new THREE.BoxGeometry(sx, sy, sz).translate((P.min[0] + P.max[0]) / 2, (P.min[1] + P.max[1]) / 2, (P.min[2] + P.max[2]) / 2);
    } else if (P.shape === 'cylinder') {
      d.set(P.b[0] - P.a[0], P.b[1] - P.a[1], P.b[2] - P.a[2]);
      const len = d.length();
      if (len < 1e-4) continue;
      g = new THREE.CylinderGeometry(P.r, P.r, len, 8);
      q.setFromUnitVectors(up, d.normalize());
      m.compose(new THREE.Vector3((P.a[0] + P.b[0]) / 2, (P.a[1] + P.b[1]) / 2, (P.a[2] + P.b[2]) / 2), q, new THREE.Vector3(1, 1, 1));
      g.applyMatrix4(m);
    } else continue;
    g = g.toNonIndexed();
    const n = g.attributes.position.count;
    const col = new Float32Array(n * 3);
    const c = P.color ?? [0.6, 0.6, 0.6];
    for (let i = 0; i < n; i++) col.set(c, i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.deleteAttribute('uv');
    parts.push(g);
  }
  return merge(parts);
}
function merge(parts) {
  let n = 0;
  for (const g of parts) n += g.attributes.position.count;
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), col = new Float32Array(n * 3);
  let o = 0;
  for (const g of parts) {
    pos.set(g.attributes.position.array, o * 3);
    nor.set(g.attributes.normal.array, o * 3);
    col.set(g.attributes.color.array, o * 3);
    o += g.attributes.position.count;
    g.dispose();
  }
  const G = new THREE.BufferGeometry();
  G.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  G.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  G.setAttribute('color', new THREE.BufferAttribute(col, 3));
  G.computeBoundingSphere();
  return G;
}
const defaults = (M, o = {}) => ({ ...Object.fromEntries(Object.entries(M.params).map(([k, v]) => [k, v.value])), ...o });
const fixedRng = () => 0.5;

/** The corrugated side of a box: light and dark ribs (multiplied by its colour), a darker frame at its ends. */
function ribTexture() {
  if (typeof document === 'undefined') return null;
  const cv = document.createElement('canvas');
  cv.width = 256;
  cv.height = 32;
  const g = cv.getContext('2d');
  g.fillStyle = '#d8d8d8';
  g.fillRect(0, 0, 256, 32);
  for (let x = 6; x < 250; x += 6) {
    g.fillStyle = '#f4f4f4';
    g.fillRect(x, 0, 2, 32);
    g.fillStyle = '#a8a8a8';
    g.fillRect(x + 3, 0, 1.5, 32);
  }
  g.fillStyle = '#7a7a7a';
  g.fillRect(0, 0, 5, 32);
  g.fillRect(251, 0, 5, 32);
  g.fillRect(0, 0, 256, 2);
  g.fillRect(0, 30, 256, 2);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

export class TerminalRenderer {
  constructor(parent) {
    this.group = new THREE.Group();
    this.group.name = 'terminal';
    parent.add(this.group);
    this.made = false;
    this._m = new THREE.Matrix4();
    this._q = new THREE.Quaternion();
    this._e = new THREE.Euler();
    this._s = new THREE.Vector3();
    this._p = new THREE.Vector3();
    this._c = new THREE.Color();
    this._d = new THREE.Vector3();
  }

  make() {
    this.made = true;
    const C = TERMINAL.crane, K = TERMINAL.carrier;
    const vc = (o = {}) => mat('paint', { color: 0xffffff, vertexColors: true, rough: 0.55, metal: o.metalness ?? 0.45, wear: 0.2, dirt: 0.25 });
    const inst = (geo, mat, n, shadow = true) => {
      const m = new THREE.InstancedMesh(geo, mat, n);
      m.count = 0;
      m.castShadow = shadow;
      m.receiveShadow = true;
      cullDynamic(m);
      this.group.add(m);
      return m;
    };
    const crane = stsCrane.build(defaults(stsCrane, { bare: true }), { rng: fixedRng, h: 1 });
    this.cranes = inst(primsGeometry(crane.prims), vc(), 8);
    // the trolley and its cab (its frame: y up from the trolley's rail level, z along the boom)
    const H = C.height;
    this.trolleys = inst(primsGeometry([
      { shape: 'box', min: [-3.6, H - 1, -3], max: [3.6, H + 0.2, 3], color: [0.9, 0.9, 0.91] },
      { shape: 'box', min: [1, H - 3.4, -1.2], max: [3.2, H - 1, 1.2], color: [0.13, 0.19, 0.24] },
      { shape: 'box', min: [1.05, H - 3, 1.21], max: [3.15, H - 1.5, 1.25], color: [0.35, 0.5, 0.6] },
    ]), vc({ metalness: 0.3 }), 8);
    const car = straddleCarrier.build(defaults(straddleCarrier, { bare: true }), { rng: fixedRng, h: 1 });
    this.carriers = inst(primsGeometry(car.prims), vc(), 16);
    this.spreaders = inst(new THREE.BoxGeometry(1, 1, 1), mat('paint', { color: 0xe0b52a, rough: 0.5, metal: 0.4, wear: 0.25, dirt: 0.2 }), 32);
    this.ropes = inst(new THREE.CylinderGeometry(1, 1, 1, 5).translate(0, 0.5, 0), mat('iron', { color: 0x303030, rough: 0.6, metal: 0.6, maps: false }), 96, false);
    this.boxes = inst(new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), mat('paint', { color: 0xffffff, map: ribTexture(), rough: 0.62, metal: 0.35, wear: 0.2, dirt: 0.2 }), MAXBOX);
    void K;
  }

  setWorld(world) {
    this.world = world;
  }

  put(mesh, k, x, y, z, yaw, sx = 1, sy = 1, sz = 1) {
    this._q.setFromEuler(this._e.set(0, yaw, 0));
    this._m.compose(this._p.set(x, y, z), this._q, this._s.set(sx, sy, sz));
    mesh.setMatrixAt(k, this._m);
  }
  /** A rope from a to b (its thickness r). */
  rope(k, a, b, r = 0.05) {
    const d = this._d.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    const len = d.length();
    this._q.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
    this._m.compose(this._p.set(a[0], a[1], a[2]), this._q, this._s.set(r, len, r));
    this.ropes.setMatrixAt(k, this._m);
  }

  update() {
    const T = this.world?.terminal;
    this.group.visible = !!T;
    if (!T) return;
    if (!this.made) this.make();
    const C = TERMINAL.crane, K = TERMINAL.carrier;
    const G = T.L.G, cz = T.L.craneZ, H = C.height;
    let ro = 0, sp = 0;
    const CP = (this.cranePoses ??= []), KP = (this.carrierPoses ??= []);
    while (CP.length < T.cranes.length) CP.push(machinePose(CRANE));
    while (KP.length < T.carriers.length) KP.push(machinePose(CARRIER));
    T.cranes.forEach((cr, k) => {
      // (its rig's joints from its state: the gantry along its rails, the trolley along the boom, the hoist)
      const P = CP[k];
      jointsPose(P.joints, cr);
      const x = P.nodes.gantry.position.x, tz = P.nodes.trolley.position.z, ys = P.nodes.hoist.position.y;
      this.put(this.cranes, k, x, G, cz, 0);
      this.put(this.trolleys, k, x, G, tz, 0);
      const zs = tz + swayOf(T, cr);
      this.put(this.spreaders, sp++, x, ys + 0.3, zs, 0, FT40, 0.6, CW);
      for (const dx of [-1.6, 1.6]) for (const dz of [-0.6, 0.6]) this.rope(ro++, [x + dx, ys + 0.6, zs + dz], [x + dx, G + H - 1, tz + dz], 0.04);
    });
    this.cranes.count = this.trolleys.count = T.cranes.length;
    T.carriers.forEach((c, k) => {
      const P = KP[k];
      jointsPose(P.joints, c);
      const x = P.nodes.travelX.position.x, z = P.nodes.travelZ.position.z, yaw = P.nodes.heading.rotation.y;
      this.put(this.carriers, k, x, G, z, yaw);
      const y = G + P.nodes.hoist.position.y + CH;
      this.put(this.spreaders, sp++, x, y + 0.25, z, yaw, FT40 - 0.6, 0.5, CW);
      const fx = Math.cos(yaw), fz = -Math.sin(yaw);
      for (const s of [-3, 3]) this.rope(ro++, [x + fx * s, y + 0.5, z + fz * s], [x + fx * s, G + K.height - 1.4, z + fz * s], 0.035);
    });
    this.carriers.count = T.carriers.length;
    this.spreaders.count = sp;
    this.ropes.count = ro;
    let n = 0;
    for (const b of T.boxes) {
      if (n >= MAXBOX) break;
      this.put(this.boxes, n, b.x, b.y, b.z, b.yaw, FT40, CH, CW);
      this.boxes.setColorAt(n, this._c.set(b.color));
      n++;
    }
    this.boxes.count = n;
    for (const m of [this.cranes, this.trolleys, this.carriers, this.spreaders, this.ropes, this.boxes]) {
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    }
  }
}
