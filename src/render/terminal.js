import * as THREE from 'three';
import { cullDynamic } from './culling.js';
import { FT40, CH, CW } from '../world/transport/port/containers.js';
import { fileModel, pieceGeometry } from './fileModels.js';
import { TERMINAL, swayOf, terminalShipMotion, boxPose } from '../world/transport/port/terminal.js';
import { mat } from './materials.js';
import { rigOf, compileJoints, jointsPose } from '../rig/rigFiles.js';

/** A machine's pose: its joints' nodes (plain: a position and a rotation each), set from its state by its rig file's joints. */
const node = () => ({ position: { x: 0, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0 } });
function machinePose(rig) {
  const nodes = Object.fromEntries(Object.keys(rig.joints).map((id) => [id, node()]));
  return { nodes, joints: compileJoints(rig.joints, nodes) };
}

/**
 * The container terminal at work drawn (src/world/transport/port/terminal.js, world.terminal), batched: a few
 * instanced meshes for all of it, whatever moves.
 *
 *  - the gantry cranes: each crane's portal and boom one geometry, read from its 📦 object's file
 *    (public/library/objects/machines/harbour/sts-crane: its Portal and Boom pieces in their colours, FEAT-200),
 *    drawn as instances where their gantries have them; the trolleys with their cabs (its Trolley
 *    piece); the spreaders swinging on their ropes;
 *  - the straddle carriers: their frames and cabs (machines/harbour/straddle-carrier's Frame and Cab pieces)
 *    at their poses, their spreaders on their ropes at their hoists' heights;
 *  - the boxes: one instanced box, the container's 📦 object (props/containers/container-40, FEAT-243: its file's
 *    Container piece; till it is read a ribbed steel box) in each line's colour (its looks), on the ship's deck, in the
 *    working blocks, on the apron, on a spreader; the cranes' spreaders their file's Spreader piece (the hoist joint's
 *    pieces in cranes.rig.json), the carriers' plain boxes. The boxes on the ship's deck ride with her when she is
 *    afloat (sim/shipAfloat.js: her heave, roll and pitch; terminal.js boxPose; WP-PORTDECK).
 *
 * Each machine is posed by its rig file's joints (public/examples/rigs/cranes.rig.json: a crane's gantry, trolley
 * and hoist, a carrier's travel, heading and hoist) from its state in the scheduler (src/world/transport/port/terminal.js); its
 * rig's origin is where the machine's own origin (between its rails, on the quay) is in its object's frame. The
 * files are read when the terminal is first drawn (render/fileModels.js); the machines are drawn once they are in.
 *
 * Seven draw calls for three cranes, six carriers and a few hundred boxes.
 */
const MAXBOX = 600;
const CRANE = rigOf('cranes', 'stsCrane'), CARRIER = rigOf('cranes', 'straddleCarrier');
/** The boxes' 📦 object (a 40 ft container; its looks the lines' colours: world/transport/port/containers.js LINE_COLOURS). */
const BOX_OBJECT = 'props/containers/container-40';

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
    // (the machines from their files, once read: the same three instanced meshes)
    const none = new THREE.BufferGeometry();
    this.cranes = inst(none, vc(), 8);
    this.trolleys = inst(none, vc({ metalness: 0.3 }), 8);
    this.carriers = inst(none, vc(), 16);
    this.craneSpreaders = inst(none, vc({ metalness: 0.4 }), 8);
    for (const m of [this.cranes, this.trolleys, this.carriers, this.craneSpreaders]) m.visible = false;
    this.machines = Promise.all([fileModel(CRANE.object), fileModel(CARRIER.object), fileModel(BOX_OBJECT)])
      .then(([crane, car, box]) => {
        const o = CRANE.origin ?? [0, 0, 0];
        this.cranes.geometry = pieceGeometry(crane, ['Portal', 'Boom'], { at: o });
        // (the trolley at its rest along the boom put at its joint's origin: the scheduler's tz is where it is)
        const T = pieceGeometry(crane, 'Trolley');
        T.computeBoundingBox();
        this.trolleys.geometry = pieceGeometry(crane, 'Trolley', { at: [o[0], o[1], (T.boundingBox.min.z + T.boundingBox.max.z) / 2] });
        T.dispose();
        this.carriers.geometry = pieceGeometry(car, ['Frame', 'Cab'], { at: CARRIER.origin ?? [0, 0, 0] });
        // (FEAT-243: the cranes' spreaders their file's Spreader piece (its hoist joint's), its top at the hoist's point)
        const S = pieceGeometry(crane, CRANE.joints?.hoist?.pieces ?? 'Spreader');
        S.computeBoundingBox();
        const sb = S.boundingBox;
        if (S.attributes.position.count) this.craneSpreaders.geometry = pieceGeometry(crane, CRANE.joints?.hoist?.pieces ?? 'Spreader', { at: [(sb.min.x + sb.max.x) / 2, sb.max.y - 0.6, (sb.min.z + sb.max.z) / 2] });
        S.dispose();
        // (the boxes: the container's 📦 object, its colour its line's look: an instance's colour over a white box)
        const B = pieceGeometry(box, 'Container');
        if (B.attributes.position.count) {
          B.deleteAttribute('color');
          this.boxes.geometry.dispose();
          this.boxes.geometry = B;
          this.boxScale = 1;
          // (the ribs its own: the plain box's texture only where the file's box has its uv)
          if (!B.attributes.uv && this.boxes.material.map) (this.boxes.material.map = null), (this.boxes.material.needsUpdate = true);
        }
        for (const m of [this.cranes, this.trolleys, this.carriers, this.craneSpreaders]) m.visible = true;
        none.dispose();
      })
      .catch((e) => console.warn('terminal: its machines’ files', e));
    this.spreaders = inst(new THREE.BoxGeometry(1, 1, 1), mat('paint', { color: 0xe0b52a, rough: 0.5, metal: 0.4, wear: 0.25, dirt: 0.2 }), 32);
    this.ropes = inst(new THREE.CylinderGeometry(1, 1, 1, 5).translate(0, 0.5, 0), mat('iron', { color: 0x303030, rough: 0.6, metal: 0.6, maps: false }), 96, false);
    this.boxes = inst(new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), mat('paint', { color: 0xffffff, map: ribTexture(), rough: 0.62, metal: 0.35, wear: 0.2, dirt: 0.2 }), MAXBOX);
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
      this.put(this.craneSpreaders, k, x, ys, zs, 0);
      for (const dx of [-1.6, 1.6]) for (const dz of [-0.6, 0.6]) this.rope(ro++, [x + dx, ys + 0.6, zs + dz], [x + dx, G + H - 1, tz + dz], 0.04);
    });
    this.cranes.count = this.trolleys.count = this.craneSpreaders.count = T.cranes.length;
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
    // (the ship at the berth afloat: her deck's boxes carried by how she has moved)
    const M = terminalShipMotion(T, this.world);
    const BP = (this._bp ??= { p: [0, 0, 0], R: [1, 0, 0, 0, 1, 0, 0, 0, 1] });
    for (const b of T.boxes) {
      if (n >= MAXBOX) break;
      const k = this.boxScale ?? 0;
      // (the file's box at its own size; a plain one scaled to a 40 ft box till it is read)
      if (M && b.at?.k === 'ship') {
        const { p, R } = boxPose(b, M, BP);
        this._m.set(R[0], R[1], R[2], p[0], R[3], R[4], R[5], p[1], R[6], R[7], R[8], p[2], 0, 0, 0, 1);
        if (!k) this._m.scale(this._s.set(FT40, CH, CW));
        this.boxes.setMatrixAt(n, this._m);
      } else this.put(this.boxes, n, b.x, b.y, b.z, b.yaw, k ? 1 : FT40, k ? 1 : CH, k ? 1 : CW);
      this.boxes.setColorAt(n, this._c.set(b.color));
      n++;
    }
    this.boxes.count = n;
    for (const m of [this.cranes, this.trolleys, this.craneSpreaders, this.carriers, this.spreaders, this.ropes, this.boxes]) {
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    }
  }
}
