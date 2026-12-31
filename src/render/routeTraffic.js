import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { objectFile, wantObjectFile } from './objectFiles.js';
import { mat } from './materials.js';
import { InstanceMotion } from './velocity.js';
import { worldRouteNet, passGround } from '../world/transport/routes/routeNet.js';
import { routeGroundY } from './routeProps.js';
import { attachRoadTraffic, vehiclePose } from '../world/transport/routes/flow.js';
import { trafficKinds, TRAFFIC_RULES } from '../world/transport/routes/flowSpec.js';

const BRIDGE_NEAR = TRAFFIC_RULES.draw?.bridgeNear ?? 1.5;

/**
 * The traffic on the routes drawn (FEAT-238 RT3: world/transport/routes/flow.js runs it, world.roadTraffic): each kind its 📦
 * library vehicle (its rig's object: the shaped sedan, van and truck, the city bus, the motorcycle, the bicycle),
 * one instanced draw a kind, its coarsest level merged into one geometry in its colours and fitted to the kind's size
 * (the rig's), each vehicle its own paint colour. Drawn: the near vehicles and the far ones within `far` m (a far one
 * on its last lane, so a link that goes near moves none of them but by its lane change, eased).
 *
 * The renderer also makes the world's traffic for its net (attachRoadTraffic: once a net; none when no road has
 * traffic) and tells it where the camera is (its LOD's focus).
 *
 * Each kind's slots are packed anew each frame: each vehicle's last pose kept by its id for the TAA (render/velocity.js
 * InstanceMotion, the material's instMotion; WP-TAA4).
 *
 *   const R = new RouteTrafficRenderer(root);  R.update(world, camLocal);  R.dispose()
 */
const COLOURS = ['#c8c8c8', '#1d1d1f', '#f2f2f0', '#7a1d1d', '#1f3d6b', '#4a4f55', '#2f5d3a', '#9a8a6a', '#b05a1a', '#3b3b6d'];

/**
 * A kind's vehicle as one geometry: its file's level `level` (default its coarsest), its regions' colours in its vertices,
 * fitted to len × h × w (no len: its own size; render/airports.js draws its aircraft so, each at its rung of the ladder).
 */
export function kindGeometry(K, level = null) {
  const F = K.object ? objectFile(K.object) : null;
  if (!F) return null;
  const lv = F.levels[Math.max(0, Math.min(F.levels.length - 1, level ?? F.levels.length - 1))];
  const list = [];
  let flat = false;
  for (const r of lv.regions) {
    const g = new THREE.BufferGeometry();
    const P = r.geometry.attributes.position;
    g.setAttribute('position', P);
    if (!r.geometry.attributes.normal) flat = true;
    g.setAttribute('normal', r.geometry.attributes.normal ?? new THREE.BufferAttribute(new Float32Array(P.count * 3), 3));
    let col = r.geometry.attributes.color;
    if (!col) {
      const c = new THREE.Color(r.color ?? '#999999');
      const a = new Float32Array(P.count * 3);
      for (let i = 0; i < P.count; i++) (a[i * 3] = c.r), (a[i * 3 + 1] = c.g), (a[i * 3 + 2] = c.b);
      col = new THREE.BufferAttribute(a, 3);
    }
    g.setAttribute('color', col);
    g.setIndex(new THREE.BufferAttribute(Uint32Array.from(r.geometry.index.array), 1));
    list.push(g);
  }
  if (!list.length) return null;
  const G = mergeGeometries(list, false);
  if (!G) return null;
  G.computeBoundingBox();
  const B = G.boundingBox, S = new THREE.Vector3();
  B.getSize(S);
  // (its frame: x forward, y up from the road; centred along and across, its base on the road)
  G.translate(-(B.min.x + B.max.x) / 2, -B.min.y, -(B.min.z + B.max.z) / 2);
  if (K.len) G.scale(K.len / Math.max(1e-3, S.x), K.h / Math.max(1e-3, S.y), K.w / Math.max(1e-3, S.z));
  if (flat) G.computeVertexNormals();
  G.computeBoundingSphere();
  return G;
}

export class RouteTrafficRenderer {
  constructor(root, { cap = 800, far = 900 } = {}) {
    this.group = new THREE.Group();
    this.group.name = 'routeTraffic';
    root.add(this.group);
    this.cap = cap;
    this.far = far;
    this.meshes = new Map(); // kind → InstancedMesh
    // (the library's, render/materials.js: shared; the colour per car in the instances)
    this.material = mat('paint', { color: 0xffffff, vertexColors: true, rough: 0.55, metal: 0.25, instMotion: true });
    this._m = new THREE.Matrix4();
    this._q = new THREE.Quaternion();
    this._p = new THREE.Vector3();
    this._s = new THREE.Vector3(1, 1, 1);
    this._c = new THREE.Color();
    this._up = new THREE.Vector3(0, 1, 0);
    this._pose = {};
  }

  meshOf(kind) {
    if (this.meshes.has(kind)) return this.meshes.get(kind);
    const K = trafficKinds()[kind];
    if (!K) return null;
    if (K.object && !objectFile(K.object)) {
      wantObjectFile(K.object).catch((e) => console.warn('road traffic vehicle file', K.object, e?.message ?? e));
      return null;
    }
    const G = kindGeometry(K) ?? new THREE.BoxGeometry(K.len, K.h, K.w).translate(0, K.h / 2, 0);
    const motion = new InstanceMotion(this.cap);
    const M = new THREE.InstancedMesh(motion.attach(G), this.material, this.cap);
    M.userData.motion = motion;
    M.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(this.cap * 3).fill(1), 3);
    M.count = 0;
    M.castShadow = true;
    M.receiveShadow = true;
    M.frustumCulled = false;
    this.group.add(M);
    this.meshes.set(kind, M);
    return M;
  }

  /** The world's traffic made for its net, its focus the camera, its vehicles drawn. */
  update(world, cam) {
    const net = world ? worldRouteNet(world) : null;
    const T = world && net && !net.city ? attachRoadTraffic(world, net) : null;
    if (!T) {
      this.group.visible = false;
      return;
    }
    this.group.visible = true;
    if (cam) T.focus = [cam[0], cam[2]];
    for (const M of this.meshes.values()) (M.count = 0), M.userData.motion.begin();
    const base = net.baseY ?? 0;
    const far2 = this.far * this.far;
    const P = this._pose;
    for (const c of T.vehs) {
      if (!c.link.near && cam) {
        vehiclePose(T, c, P);
        if ((P.x - cam[0]) ** 2 + (P.z - cam[2]) ** 2 > far2) continue;
      } else vehiclePose(T, c, P);
      const M = this.meshOf(c.kind);
      if (!M || M.count >= this.cap) continue;
      // (under a bridge: the ground found just beyond it along the road, not the deck over it; WP-PORTROUTES)
      const g = Math.abs(P.y) > 0.5 ? null : passGround(net, c.link.edge, P.x, P.z, BRIDGE_NEAR);
      const y = Math.abs(P.y) > 0.5 ? base + P.y : g ? routeGroundY(world, g[0], g[1], base + P.y) : routeGroundY(world, P.x, P.z, base + P.y);
      this._p.set(P.x, y, P.z);
      this._q.setFromAxisAngle(this._up, P.yaw);
      this._m.compose(this._p, this._q, this._s);
      M.setMatrixAt(M.count, this._m);
      M.userData.motion.put(M.count, c.id, P.x, y, P.z, P.yaw);
      M.setColorAt(M.count, this._c.set(COLOURS[(c.id * 7) % COLOURS.length]));
      M.count++;
    }
    for (const M of this.meshes.values()) {
      M.instanceMatrix.needsUpdate = true;
      if (M.instanceColor) M.instanceColor.needsUpdate = true;
      M.userData.motion.end(M.count);
    }
  }

  dispose() {
    for (const M of this.meshes.values()) {
      M.removeFromParent();
      M.geometry.dispose();
    }
    this.meshes.clear();
  }
}
