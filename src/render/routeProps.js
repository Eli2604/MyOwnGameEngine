/**
 * The showcase objects of the routes drawn in a world (models/routeNet.js: net.lights, net.stations,
 * net.showcase, net.roundabouts, net.crossings), as real meshes in the scene:
 *
 *  - streetlights along the routes (route.streetlight: right side or middle): a pole, an arm over
 *    the road and a glowing lantern head;
 *  - bus stops (a glass shelter, a bench and a stop sign) at the ends of a route with station 'bus';
 *  - train stations (a platform, a canopy, a station building and its named sign) at the ends of a
 *    route with station 'train';
 *  - crossing signs at a route's pedestrian crossings;
 *  - roundabout signs at a roundabout's island;
 *  - showcase objects (route.showcase, a free name): bus stop, train station, streetlight, sign,
 *    billboard, bench, fountain, statue, flag, kiosk, arch, planter, bin or, for any other name, a
 *    sign with that name on it (models/routeNet.js showcaseKind).
 *
 * The city's own network (net.city) is skipped: render/cityProps.js and render/cityMarks.js dress
 * its streets already. Built once per route network; rebuilt when the network changes.
 *
 *   const P = new RouteProps(parent); P.update(world)      (each frame)
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { worldRouteNet, showcaseKind } from '../models/routeNet.js';

const merge = (g) => (g.length === 1 ? g[0] : mergeGeometries(g, false));

/** The ground height at (x, z) in the world (its topmost solid voxel), else the fallback. */
export function routeGroundY(world, x, z, fallback = 0) {
  const h = world?.h, nx = world?.nx, nz = world?.nz, top = world?.colTop;
  if (h > 0 && nx > 0 && nz > 0 && top) {
    const cx = Math.floor(x / h), cz = Math.floor(z / h);
    if (cx >= 0 && cz >= 0 && cx < nx && cz < nz) {
      const t = top[cx + nx * cz];
      if (t != null && t >= 0) return (t + 1) * h;
    }
  }
  return fallback;
}

/** A sign's face: its text on a coloured board (canvas texture), or null where there is no document. */
export function labelTexture(text, { bg = '#1e5fb4', fg = '#ffffff', w = 256, h = 128, font = 'bold 44px sans-serif' } = {}) {
  if (typeof document === 'undefined') return null;
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  const g = cv.getContext('2d');
  if (!g) return null;
  g.fillStyle = bg;
  g.fillRect(0, 0, w, h);
  g.strokeStyle = fg;
  g.lineWidth = Math.max(4, h * 0.05);
  g.strokeRect(g.lineWidth / 2, g.lineWidth / 2, w - g.lineWidth, h - g.lineWidth);
  g.fillStyle = fg;
  g.font = font;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const words = String(text ?? '').split(/\s+/).filter(Boolean);
  // (long names on two lines)
  const lines = words.length > 1 && String(text).length > 14 ? [words.slice(0, Math.ceil(words.length / 2)).join(' '), words.slice(Math.ceil(words.length / 2)).join(' ')] : [String(text ?? '')];
  lines.forEach((ln, i) => {
    let size = 44;
    g.font = `bold ${size}px sans-serif`;
    while (size > 14 && g.measureText(ln).width > w - 28) {
      size -= 2;
      g.font = `bold ${size}px sans-serif`;
    }
    g.fillText(ln, w / 2, h / 2 + (i - (lines.length - 1) / 2) * (size + 6));
  });
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/* ---- the shapes (metres, y up from the ground; local +x is the way the prop faces) ---- */

function streetlightPole() {
  return merge([
    new THREE.CylinderGeometry(0.16, 0.22, 0.6, 10).translate(0, 0.3, 0),
    new THREE.CylinderGeometry(0.07, 0.11, 5.4, 10).translate(0, 3.3, 0),
    new THREE.BoxGeometry(0.95, 0.09, 0.09).translate(0.5, 5.72, 0),
    new THREE.BoxGeometry(0.48, 0.14, 0.3).translate(1.0, 5.62, 0),
  ]);
}
function streetlightLamp() {
  return new THREE.BoxGeometry(0.38, 0.05, 0.2).translate(1.0, 5.52, 0);
}
function benchShape() {
  const g = [];
  g.push(new THREE.BoxGeometry(1.8, 0.08, 0.5).translate(0, 0.47, 0));
  g.push(new THREE.BoxGeometry(1.8, 0.42, 0.07).translate(0, 0.76, -0.25));
  for (const x of [-0.75, 0.75]) g.push(new THREE.BoxGeometry(0.08, 0.45, 0.48).translate(x, 0.23, 0));
  return merge(g);
}
function binShape() {
  return merge([
    new THREE.CylinderGeometry(0.26, 0.22, 0.85, 12).translate(0, 0.43, 0),
    new THREE.CylinderGeometry(0.21, 0.28, 0.08, 12).translate(0, 0.9, 0),
  ]);
}
function fountainBasin() {
  return merge([
    new THREE.CylinderGeometry(1.7, 1.9, 0.5, 20).translate(0, 0.25, 0),
    new THREE.CylinderGeometry(0.35, 0.45, 1.5, 12).translate(0, 1.0, 0),
    new THREE.CylinderGeometry(0.7, 0.35, 0.28, 16).translate(0, 1.9, 0),
  ]);
}
function fountainWater() {
  return merge([
    new THREE.CylinderGeometry(1.5, 1.5, 0.06, 20).translate(0, 0.48, 0),
    new THREE.SphereGeometry(0.22, 10, 8).translate(0, 2.15, 0),
  ]);
}
function statueShape() {
  return merge([
    new THREE.BoxGeometry(1.3, 1.0, 1.3).translate(0, 0.5, 0),
    new THREE.CylinderGeometry(0.28, 0.36, 1.5, 10).translate(0, 1.75, 0),
    new THREE.SphereGeometry(0.24, 12, 10).translate(0, 2.7, 0),
  ]);
}
function planterShape() {
  const g = [new THREE.BoxGeometry(1.7, 0.55, 0.9).translate(0, 0.27, 0)];
  for (const [x, s] of [[-0.45, 0.4], [0.1, 0.5], [0.55, 0.36]]) g.push(new THREE.SphereGeometry(s, 10, 8).translate(x, 0.55 + s * 0.8, 0));
  return merge(g);
}
function busShelter() {
  const g = [];
  g.push(new THREE.BoxGeometry(3.2, 0.12, 1.5).translate(0, 2.45, 0));
  for (const x of [-1.4, 1.4]) for (const z of [-0.55, 0.55]) g.push(new THREE.CylinderGeometry(0.06, 0.06, 2.4, 8).translate(x, 1.2, z));
  g.push(new THREE.BoxGeometry(2.7, 1.45, 0.06).translate(0, 1.35, -0.7));
  g.push(new THREE.BoxGeometry(2.2, 0.09, 0.42).translate(-0.2, 0.5, -0.38));
  for (const x of [-1.0, 0.6]) g.push(new THREE.BoxGeometry(0.08, 0.45, 0.4).translate(x, 0.23, -0.38));
  return merge(g);
}
function trainPlatform() {
  const g = [];
  g.push(new THREE.BoxGeometry(12, 0.35, 3.2).translate(0, 0.17, 0));
  for (const x of [-4.5, -1.5, 1.5, 4.5]) for (const z of [-0.9, 0.9]) g.push(new THREE.CylinderGeometry(0.08, 0.08, 3.0, 8).translate(x, 1.85, z));
  g.push(new THREE.BoxGeometry(10.5, 0.16, 2.5).translate(0, 3.4, 0));
  g.push(new THREE.BoxGeometry(6, 3.4, 2.8).translate(0, 1.7, -2.8));
  g.push(new THREE.BoxGeometry(6.6, 0.24, 3.4).translate(0, 3.55, -2.8));
  return merge(g);
}

export class RouteProps {
  constructor(parent) {
    this.parent = parent;
    this.group = new THREE.Group();
    this.group.name = 'routeProps';
    parent.add(this.group);
    this.built = null;
    this.split = null;
    this.trafficLights = [];
    this.mats = {
      metal: new THREE.MeshStandardMaterial({ color: 0x3d4246, roughness: 0.6, metalness: 0.4 }),
      pole: new THREE.MeshStandardMaterial({ color: 0x4a4f53, roughness: 0.55, metalness: 0.5 }),
      lamp: new THREE.MeshStandardMaterial({ color: 0xfff2c0, emissive: 0xffe08a, emissiveIntensity: 0.9, roughness: 0.3 }),
      concrete: new THREE.MeshStandardMaterial({ color: 0xb9b5ac, roughness: 0.9, metalness: 0.05 }),
      platform: new THREE.MeshStandardMaterial({ color: 0x8f8b84, roughness: 0.9, metalness: 0.05 }),
      station: new THREE.MeshStandardMaterial({ color: 0xd8cfbe, roughness: 0.85, metalness: 0.05 }),
      roof: new THREE.MeshStandardMaterial({ color: 0x9c4a3a, roughness: 0.8, metalness: 0.1 }),
      glass: new THREE.MeshStandardMaterial({ color: 0x9fc6d8, roughness: 0.2, metalness: 0.1, transparent: true, opacity: 0.55 }),
      wood: new THREE.MeshStandardMaterial({ color: 0x9a6f45, roughness: 0.85, metalness: 0.05 }),
      water: new THREE.MeshStandardMaterial({ color: 0x3f8fc0, roughness: 0.2, metalness: 0.2, transparent: true, opacity: 0.8 }),
      stone: new THREE.MeshStandardMaterial({ color: 0xa7a39a, roughness: 0.95, metalness: 0.02 }),
      green: new THREE.MeshStandardMaterial({ color: 0x4b8a3f, roughness: 0.95, metalness: 0.02 }),
      red: new THREE.MeshStandardMaterial({ color: 0xb83a30, roughness: 0.8, metalness: 0.05 }),
      white: new THREE.MeshStandardMaterial({ color: 0xf2f2ee, roughness: 0.7, metalness: 0.05, side: THREE.DoubleSide }),
      blue: new THREE.MeshStandardMaterial({ color: 0x2f6fc0, roughness: 0.7, metalness: 0.05, side: THREE.DoubleSide }),
    };
    this.geos = {
      pole: streetlightPole(),
      lamp: streetlightLamp(),
      bench: benchShape(),
      bin: binShape(),
      basin: fountainBasin(),
      water: fountainWater(),
      statue: statueShape(),
      planter: planterShape(),
      shelter: busShelter(),
      platform: trainPlatform(),
      signPole: new THREE.CylinderGeometry(0.055, 0.07, 2.6, 8).translate(0, 1.3, 0),
      board: new THREE.BoxGeometry(1.25, 0.62, 0.07).translate(0, 2.3, 0),
      bigBoard: new THREE.BoxGeometry(4.2, 2.1, 0.12).translate(0, 3.3, 0),
      bigPosts: merge([new THREE.BoxGeometry(0.14, 3.2, 0.14).translate(-1.5, 1.6, 0), new THREE.BoxGeometry(0.14, 3.2, 0.14).translate(1.5, 1.6, 0)]),
      kiosk: merge([
        new THREE.BoxGeometry(2.2, 2.3, 1.8).translate(0, 1.15, 0),
        new THREE.BoxGeometry(2.7, 0.16, 2.3).translate(0, 2.4, 0),
        new THREE.BoxGeometry(1.8, 0.5, 0.12).translate(0, 1.15, 0.95),
      ]),
      arch: merge([
        new THREE.BoxGeometry(0.7, 4.2, 0.7).translate(-2.1, 2.1, 0),
        new THREE.BoxGeometry(0.7, 4.2, 0.7).translate(2.1, 2.1, 0),
        new THREE.BoxGeometry(5.2, 0.8, 0.9).translate(0, 4.5, 0),
      ]),
      flagPole: new THREE.CylinderGeometry(0.06, 0.09, 6, 8).translate(0, 3, 0),
      flag: new THREE.BoxGeometry(1.5, 0.9, 0.04).translate(0.82, 5.25, 0),
      island: new THREE.CylinderGeometry(2.6, 2.8, 0.35, 24).translate(0, 0.17, 0),
    };
    this.sharedGeos = new Set(Object.values(this.geos));
  }

  /** Build the route showcase objects for the world's route network (once per network). */
  update(world) {
    const net = worldRouteNet(world);
    if (!net?.nodes?.length || net.city) {
      if (this.built !== net || this.group.children.length) {
        this.dispose();
        this.built = net ?? null;
      }
      return;
    }
    if (this.built === net) {
      this.animateTrafficLights();
      return;
    }
    this.build(world, net);
  }

  dispose() {
    this.trafficLights = [];
    for (const m of [...this.group.children]) {
      this.group.remove(m);
      m.traverse?.((o) => {
        if (o.isMesh && o.geometry && !this.sharedGeos.has(o.geometry)) o.geometry.dispose();
        if (o.isMesh && o.material && o.material.map && o.userData.ownMat) {
          o.material.map.dispose();
          o.material.dispose();
        }
      });
    }
    this.built = null;
  }

  /* ---- placing helpers ---- */
  ground(world, net, x, z, y = 0) {
    return routeGroundY(world, x, z, (net.baseY ?? 0) + y);
  }
  /** The yaw of a route edge at a point (its way) or 0. */
  edgeYaw(net, edge) {
    const E = net.edges?.[edge];
    if (!E?.points?.length || E.points.length < 2) return 0;
    const [a, b] = E.points;
    return Math.atan2(-(b[1] - a[1]), b[0] - a[0]);
  }
  /** A group of the given meshes at p, turned yaw, on the ground. */
  place(parts, x, y, z, yaw = 0) {
    const g = new THREE.Group();
    for (const m of parts) g.add(m);
    g.position.set(x, y, z);
    g.rotation.y = yaw;
    g.traverse((o) => {
      if (o.isMesh) {
        o.castShadow = true;
        o.receiveShadow = true;
      }
    });
    this.group.add(g);
    return g;
  }
  mesh(geo, mat) {
    return new THREE.Mesh(geo, mat);
  }
  label(text, w, h, opts = {}) {
    const tex = labelTexture(text, opts);
    if (!tex) return null;
    const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.7, metalness: 0.05, side: THREE.DoubleSide });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
    m.userData.ownMat = true;
    return m;
  }
  /** A sign post with a board: text on its face, board on its pole. */
  signPost(text, x, y, z, yaw, { bg = '#1e5fb4', boardW = 1.25, boardH = 0.62 } = {}) {
    const g = [this.mesh(this.geos.signPole, this.mats.pole), this.mesh(this.geos.board, this.mats.blue)];
    const lb = this.label(text, 1.15, 0.52, { bg, w: 256, h: 116 });
    if (lb) lb.position.set(0, 2.3, 0.042);
    if (lb) g.push(lb);
    const lb2 = this.label(text, 1.15, 0.52, { bg, w: 256, h: 116 });
    if (lb2) {
      lb2.position.set(0, 2.3, -0.042);
      lb2.rotation.y = Math.PI;
      g.push(lb2);
    }
    return this.place(g, x, y, z, yaw);
  }

  build(world, net) {
    this.dispose();
    this.built = net;
    const g = (x, z, y = 0) => this.ground(world, net, x, z, y);

    // ---- streetlights: the route's lamps, every ~24 m along its right side or middle ----
    const lights = net.lights ?? [];
    if (lights.length) {
      const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), one = new THREE.Vector3(1, 1, 1), p = new THREE.Vector3();
      const poles = new THREE.InstancedMesh(this.geos.pole, this.mats.pole, lights.length);
      const lamps = new THREE.InstancedMesh(this.geos.lamp, this.mats.lamp, lights.length);
      lights.forEach((l, i) => {
        const E = net.edges?.[l.edge];
        let yaw = this.edgeYaw(net, l.edge);
        if (l.side === 'right' && E?.points?.length >= 2) {
          // (the arm over the road: the lamp stands on the edge's right side, so local +x turns to the left)
          const [a, b] = E.points;
          yaw = Math.atan2(b[0] - a[0], b[1] - a[1]);
        }
        const y = g(l.x, l.z, l.y ?? 0);
        m4.compose(p.set(l.x, y, l.z), q.setFromAxisAngle(up, yaw), one);
        poles.setMatrixAt(i, m4);
        lamps.setMatrixAt(i, m4);
      });
      poles.name = 'routeProps.streetlights';
      lamps.name = 'routeProps.streetlightLamps';
      poles.castShadow = true;
      poles.receiveShadow = true;
      poles.computeBoundingSphere();
      lamps.computeBoundingSphere();
      this.group.add(poles, lamps);
    }

    // ---- stations: bus stops and train stations ----
    for (const st of net.stations ?? []) {
      const node = net.nodes?.find((n) => n.id === st.node);
      const yaw = this.edgeYaw(net, node?.edges?.[0]);
      const y = g(st.x, st.z, st.y ?? 0);
      if (st.kind === 'train') {
        this.place(
          [
            this.mesh(this.geos.platform, this.mats.platform),
            this.mesh(new THREE.BoxGeometry(6.2, 0.06, 2.9), this.mats.roof).translateY(3.56).translateZ(-2.8).rotateX(0),
            this.mesh(new THREE.BoxGeometry(4.4, 0.09, 0.09), this.mats.metal).translateY(3.2).translateZ(-1.2),
          ],
          st.x, y, st.z, yaw,
        );
        this.trainStationSign(st.name || 'Station', st.x, y, st.z, yaw);
      } else {
        this.place([this.mesh(this.geos.shelter, this.mats.concrete), this.mesh(new THREE.BoxGeometry(2.7, 1.45, 0.05), this.mats.glass).translateY(1.35).translateZ(-0.7)], st.x, y, st.z, yaw);
        this.signPost('Bus', st.x, y, st.z, yaw, { bg: '#1e5fb4', boardW: 0.9, boardH: 0.45 });
      }
    }

    // ---- showcase objects ----
    for (const s of net.showcase ?? []) {
      const kind = showcaseKind(s.type);
      const yaw = this.edgeYaw(net, net.edges?.find((e) => e.route === s.route)?.id);
      const y = g(s.x, s.z, s.y ?? 0);
      const name = s.type || 'Showcase';
      const add = (parts) => this.place(parts, s.x, y, s.z, yaw);
      if (kind === 'busStop') {
        add([this.mesh(this.geos.shelter, this.mats.concrete), this.mesh(new THREE.BoxGeometry(2.7, 1.45, 0.05), this.mats.glass).translateY(1.35).translateZ(-0.7)]);
        this.signPost('Bus', s.x, y, s.z, yaw, { bg: '#1e5fb4', boardW: 0.9, boardH: 0.45 });
      } else if (kind === 'trainStation') {
        add([this.mesh(this.geos.platform, this.mats.platform), this.mesh(new THREE.BoxGeometry(6.2, 0.06, 2.9), this.mats.roof).translateY(3.56).translateZ(-2.8)]);
        this.trainStationSign(name, s.x, y, s.z, yaw);
      } else if (kind === 'streetlight') {
        add([this.mesh(this.geos.pole, this.mats.pole), this.mesh(this.geos.lamp, this.mats.lamp)]);
      } else if (kind === 'bench') {
        add([this.mesh(this.geos.bench, this.mats.wood)]);
      } else if (kind === 'bin') {
        add([this.mesh(this.geos.bin, this.mats.metal)]);
      } else if (kind === 'fountain') {
        add([this.mesh(this.geos.basin, this.mats.stone), this.mesh(this.geos.water, this.mats.water)]);
      } else if (kind === 'statue') {
        add([this.mesh(this.geos.statue, this.mats.stone)]);
      } else if (kind === 'planter') {
        add([this.mesh(this.geos.planter, this.mats.green)]);
      } else if (kind === 'flag') {
        add([this.mesh(this.geos.flagPole, this.mats.pole), this.mesh(this.geos.flag, this.mats.red)]);
      } else if (kind === 'kiosk') {
        add([this.mesh(this.geos.kiosk, this.mats.station), this.mesh(this.geos.board, this.mats.blue).translateY(0.4).translateZ(0.96)]);
        this.signPost(name, s.x, y, s.z, yaw, { bg: '#7a4a2a' });
      } else if (kind === 'arch') {
        add([this.mesh(this.geos.arch, this.mats.stone)]);
        this.signPost(name, s.x, y, s.z, yaw, { bg: '#5a4632' });
      } else if (kind === 'billboard') {
        add([this.mesh(this.geos.bigPosts, this.mats.metal), this.mesh(this.geos.bigBoard, this.mats.blue)]);
        const lb = this.label(name, 4.0, 1.9, { bg: '#2a5f9c', w: 512, h: 256, font: 'bold 72px sans-serif' });
        if (lb) {
          lb.position.set(0, 3.3, 0.068);
          const grp = this.place([lb], s.x, y, s.z, yaw);
          grp.traverse((o) => { if (o.isMesh) { o.castShadow = false; o.receiveShadow = false; } });
        }
      } else {
        // a sign with the showcase's name on it
        this.signPost(name, s.x, y, s.z, yaw, { bg: '#2f4a5c' });
      }
    }

    // ---- bridge decks: routes raised above the ground (bridge routes) drawn as a separate slab,
    // so a lower route keeps its own level underneath them ----
    for (const r of net.routes ?? []) {
      if (!(r.height >= 0.5)) continue;
      const P = r.points ?? [];
      const w = Math.max(1, r.width ?? 3);
      for (let i = 1; i < P.length; i++) {
        const a = P[i - 1], b = P[i];
        const dx = b[0] - a[0], dz = b[1] - a[1];
        const len = Math.hypot(dx, dz);
        if (len < 0.05) continue;
        const yaw = Math.atan2(-dz, dx);
        const midX = (a[0] + b[0]) / 2, midZ = (a[1] + b[1]) / 2;
        const gy = (g(a[0], a[1], 0) + g(b[0], b[1], 0)) / 2;
        const y = gy + (r.height ?? 0);
        const seg = new THREE.Group();
        const deck = new THREE.Mesh(new THREE.BoxGeometry(w, 0.3, len), this.mats.concrete);
        seg.add(deck);
        for (const sx of [-w / 2 + 0.12, w / 2 - 0.12]) {
          const rail = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.9, len), this.mats.metal);
          rail.position.set(sx, 0.45 + 0.15, 0);
          seg.add(rail);
        }
        seg.position.set(midX, y, midZ);
        seg.rotation.y = yaw;
        seg.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
        this.group.add(seg);
      }
    }

    // ---- roundabouts: a small planted island with a sign ----
    for (const rb of net.roundabouts ?? []) {
      const y = g(rb.x, rb.z, rb.y ?? 0);
      this.place([this.mesh(this.geos.island, this.mats.green)], rb.x, y, rb.z, 0);
      this.signPost('Roundabout', rb.x, y + 0.3, rb.z, 0, { bg: '#1e5fb4', boardW: 1.0, boardH: 0.5 });
    }

    // ---- pedestrian crossings: a crossing sign ----
    for (const c of net.crossings ?? []) {
      const y = g(c.x, c.z, c.y ?? 0);
      this.signPost('Crossing', c.x, y, c.z, 0, { bg: '#1e5fb4', boardW: 1.0, boardH: 0.5 });
    }

    // ---- traffic lights at crossings that have them ----
    const tls = net.trafficLights ?? (net.crossings ?? []).filter((c) => c.trafficLights);
    for (const c of tls) {
      const y = g(c.x, c.z, c.y ?? 0);
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.12, 3.6, 8), this.mats.pole);
      pole.position.set(c.x, y + 1.8, c.z);
      this.group.add(pole);
      const box = new THREE.Mesh(new THREE.BoxGeometry(0.34, 1.0, 0.22), this.mats.metal);
      box.position.set(c.x, y + 3.3, c.z);
      this.group.add(box);
      const mkLamp = (col, yy) => {
        const mat = new THREE.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: 0.15 });
        const m = new THREE.Mesh(new THREE.SphereGeometry(0.11, 12, 10), mat);
        m.position.set(c.x, y + yy, c.z + 0.13);
        this.group.add(m);
        return { mesh: m, mat };
      };
      const red = mkLamp(0xff2222, 3.75);
      const yellow = mkLamp(0xffaa00, 3.45);
      const green = mkLamp(0x00cc55, 3.15);
      let ped = null;
      if (c.pedestrian) {
        const pmat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 0.15 });
        const pm = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.18, 0.06), pmat);
        pm.position.set(c.x + 0.6, y + 2.6, c.z);
        this.group.add(pm);
        ped = { mesh: pm, mat: pmat };
      }
      this.trafficLights.push({ red, yellow, green, ped, pedestrian: !!c.pedestrian, offset: this.trafficLights.length * 3.7 });
    }
  }

  /** Animate the traffic lights' lamps (green -> orange -> red), with a longer red phase when the crossing has a pedestrian crossover. */
  animateTrafficLights() {
    const now = (typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now()) / 1000;
    for (const tl of this.trafficLights) {
      const cycle = tl.pedestrian ? 14 : 10;
      const t = (now + tl.offset) % cycle;
      const greenDur = 5, yellowDur = 2;
      const redDur = cycle - greenDur - yellowDur;
      const gEnd = greenDur, yEnd = gEnd + yellowDur;
      const isGreen = t < gEnd;
      const isYellow = t >= gEnd && t < yEnd;
      const isRed = t >= yEnd;
      tl.green.mat.emissiveIntensity = isGreen ? 1.0 : 0.12;
      tl.green.mat.color.setHex(isGreen ? 0x00ff66 : 0x003311);
      tl.yellow.mat.emissiveIntensity = isYellow ? 1.0 : 0.12;
      tl.yellow.mat.color.setHex(isYellow ? 0xffaa00 : 0x332200);
      tl.red.mat.emissiveIntensity = isRed ? 1.0 : 0.12;
      tl.red.mat.color.setHex(isRed ? 0xff2222 : 0x330000);
      if (tl.ped) {
        tl.ped.mat.emissiveIntensity = isRed ? 1.0 : 0.12;
        tl.ped.mat.color.setHex(isRed ? 0x00ff66 : 0x330000);
      }
    }
  }

  /** A station building's name sign: a board on two posts over the canopy's front. */
  trainStationSign(name, x, y, z, yaw) {
    const lb = this.label(name || 'Station', 5.2, 0.95, { bg: '#214f86', w: 512, h: 96, font: 'bold 56px sans-serif' });
    const parts = [
      this.mesh(new THREE.BoxGeometry(0.12, 1.6, 0.12), this.mats.metal).translateX(-1.9).translateY(4.6),
      this.mesh(new THREE.BoxGeometry(0.12, 1.6, 0.12), this.mats.metal).translateX(1.9).translateY(4.6),
      this.mesh(new THREE.BoxGeometry(5.6, 1.15, 0.12), this.mats.blue).translateY(5.0),
    ];
    if (lb) {
      lb.position.set(0, 5.0, 0.07);
      parts.push(lb);
    }
    this.place(parts, x, y, z, yaw);
  }
}
