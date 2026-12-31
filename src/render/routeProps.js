/**
 * The showcase objects of the routes drawn in a world (world/transport/routes/routeNet.js: net.lights, net.stations,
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
 *    sign with that name on it (world/transport/routes/routeNet.js showcaseKind).
 *
 *  - a road's markings (FEAT-302; their numbers src/files/rules/pavedGround.json `road`): its dashed centre line between
 *    its two ways (two lanes or more), its edge lines a little in from its edges; paint over the terrain's scanned
 *    asphalt (render/worldSurface.js streetLayer), stopped short of a junction.
 *
 * The city's own network (net.city) is skipped: render/cityProps.js and render/cityMarks.js dress
 * its streets already. Built once per route network; rebuilt when the network changes.
 *
 * Their shapes are library files (WP-L: made by git e0001b44:scripts/makeRenderFiles.mjs from the code that made them here,
 * git e0001b44:scripts/renderFiles/routeProps.mjs), one object for one kind of thing: the streetlights, benches and bins are the
 * city's (props/city/lamp-post, bench, litter-bin: render/cityProps.js draws the same), the traffic lights the city's
 * signal (props/signs/traffic-signal: render/cityLife.js signalShapes); the bus shelter, train station, sign post,
 * fountain, statue, planter, kiosk, arch, billboard, flag and roundabout island their own (ROUTE_FILES). Each piece one
 * shared geometry (render/fileShapes.js); their looks drawn here. The bridge decks (their length the route's) and the
 * signs' lettering stay made here.
 *
 *   const P = new RouteProps(parent); P.update(world)      (each frame; built once its files are in: filesReady)
 */
import * as THREE from 'three';
import { worldRouteNet, showcaseKind } from '../world/transport/routes/routeNet.js';
import { fileShapes, fileShapesReady, drawsShapesFrom } from './fileShapes.js';
import { CITY_PROP_FILES } from './cityProps.js';
import { signalShapes, signalShapesNow } from './cityLife.js';
import { mat, matUnique } from './materials.js';
import PAVED from '../files/rules/pavedGround.json' with { type: 'json' };

export const ROUTE_FILES = {
  shelter: 'props/city/bus-shelter',
  station: 'props/city/train-station',
  sign: 'props/signs/sign-post',
  fountain: 'props/city/fountain',
  statue: 'props/city/statue',
  planter: 'props/city/planter',
  kiosk: 'props/city/kiosk',
  arch: 'props/city/arch',
  billboard: 'props/city/billboard',
  flag: 'props/city/flag',
  island: 'props/city/roundabout-island',
};
const FILES = [...Object.values(ROUTE_FILES), CITY_PROP_FILES.lamp, CITY_PROP_FILES.bench, CITY_PROP_FILES.bin];
drawsShapesFrom(FILES);

/** The ground height at (x, z) in the world (its topmost solid voxel), else the fallback. */
/**
 * A road edge's markings (pavedGround.json `road`: R) as strips { a, b, w } ([x, z] ends, width m): its centre line in
 * dashes (two lanes or more), an edge line each side `R.edge` m in from its edge, in pieces of at most `R.dash + R.gap` m
 * (so they follow the ground). trimA, trimB: metres left clear at its ends (a junction's).
 */
export function roadMarkStrips(E, R = PAVED.road, trimA = 0, trimB = 0) {
  const [a, b] = E.points;
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const out = [];
  if (!(len > trimA + trimB + 0.5) || !(E.width > 2)) return out;
  const d = [(b[0] - a[0]) / len, (b[1] - a[1]) / len], n = [-d[1], d[0]];
  const at = (s, off = 0) => [a[0] + d[0] * s + n[0] * off, a[1] + d[1] * s + n[1] * off];
  const s0 = trimA, s1 = len - trimB;
  if ((E.lanes ?? 2) >= 2 && !E.oneway) for (let s = s0; s < s1; s += R.dash + R.gap) out.push({ a: at(s), b: at(Math.min(s1, s + R.dash)), w: R.line });
  const off = E.width / 2 - R.edge - R.line / 2, step = R.dash + R.gap;
  for (const side of [-1, 1]) for (let s = s0; s < s1; s += step) out.push({ a: at(s, side * off), b: at(Math.min(s1, s + step), side * off), w: R.line });
  return out;
}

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

export class RouteProps {
  constructor(parent) {
    this.parent = parent;
    this.group = new THREE.Group();
    this.group.name = 'routeProps';
    parent.add(this.group);
    this.built = null;
    this.split = null;
    this.trafficLights = [];
    // (the library's materials, render/materials.js: shared, they take the rain, the dirt and the wear as every prop does)
    this.mats = {
      metal: mat('paint', { color: 0x3d4246, rough: 0.6, metal: 0.4 }),
      pole: mat('paint', { color: 0x4a4f53, rough: 0.55, metal: 0.5 }),
      lamp: mat('ceramic', { color: 0xfff2c0, emissive: 0xffe08a, emissiveIntensity: 0.9, rough: 0.3 }),
      concrete: mat('concrete', { color: 0xb9b5ac, rough: 0.9, metal: 0.05 }),
      platform: mat('concrete', { color: 0x8f8b84, rough: 0.9, metal: 0.05 }),
      station: mat('plaster', { color: 0xd8cfbe, rough: 0.85, metal: 0.05 }),
      roof: mat('terracotta', { color: 0x9c4a3a, rough: 0.8, metal: 0.1 }),
      glass: mat('glass', { color: 0x9fc6d8, rough: 0.2, metal: 0.1, opacity: 0.55 }),
      wood: mat('wood', { color: 0x9a6f45, rough: 0.85, metal: 0.05 }),
      water: mat('glass', { color: 0x3f8fc0, rough: 0.2, metal: 0.2, opacity: 0.8 }),
      stone: mat('stone', { color: 0xa7a39a, rough: 0.95, metal: 0.02 }),
      green: mat('organic', { color: 0x4b8a3f, rough: 0.95, metal: 0.02 }),
      red: mat('fabric', { color: 0xb83a30, rough: 0.8, metal: 0.05 }),
      white: mat('paint', { color: 0xf2f2ee, rough: 0.7, metal: 0.05, side: THREE.DoubleSide }),
      blue: mat('paint', { color: 0x2f6fc0, rough: 0.7, metal: 0.05, side: THREE.DoubleSide }),
      // (the city's traffic signal's paint: render/cityLife.js)
      signal: mat('paint', { color: 0xffffff, vertexColors: true, rough: 0.5, wear: 0.2, dirt: 0.2 }),
    };
    // (their shapes the files': asked for now, so the scene waits for them; set once they are in)
    this.geos = null;
    this.filesReady();
  }

  /** Its files read (render/fileShapes.js; the signal's, render/cityLife.js). */
  filesReady() {
    if (!signalShapesNow()) signalShapes();
    return fileShapesReady(FILES) && !!signalShapesNow();
  }

  /** Each shape a piece of a file (shared, never disposed). */
  shapes() {
    const F = (id) => fileShapes(id);
    const R = Object.fromEntries(Object.entries(ROUTE_FILES).map(([k, id]) => [k, F(id)]));
    const lamp = F(CITY_PROP_FILES.lamp), bench = F(CITY_PROP_FILES.bench), bin = F(CITY_PROP_FILES.bin);
    return {
      pole: lamp.get('Post'),
      lamp: lamp.get('Lens'),
      benchSlats: bench.get('Slats'),
      benchEnds: bench.get('Ends'),
      bin: bin.get('Bin'),
      basin: R.fountain.get('Basin'),
      water: R.fountain.get('Water'),
      statue: R.statue.get('Statue'),
      planter: R.planter.get('Planter'),
      shelter: R.shelter.get('Shelter'),
      shelterGlass: R.shelter.get('Glass'),
      platform: R.station.get('Platform'),
      platformRoof: R.station.get('Roof'),
      platformBeam: R.station.get('Beam'),
      stationPosts: R.station.get('Sign posts'),
      stationBoard: R.station.get('Sign board'),
      signPole: R.sign.get('Pole'),
      board: R.sign.get('Board'),
      bigBoard: R.billboard.get('Board'),
      bigPosts: R.billboard.get('Posts'),
      kiosk: R.kiosk.get('Kiosk'),
      kioskBoard: R.kiosk.get('Board'),
      arch: R.arch.get('Arch'),
      flagPole: R.flag.get('Pole'),
      flag: R.flag.get('Flag'),
      island: R.island.get('Island'),
      signal: signalShapesNow(),
    };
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
    if (!this.geos) {
      if (!this.filesReady()) return;
      this.geos = this.shapes();
    }
    this.build(world, net);
  }

  dispose() {
    this.trafficLights = [];
    for (const m of [...this.group.children]) {
      this.group.remove(m);
      m.traverse?.((o) => {
        if (o.isMesh && o.geometry && !o.geometry.userData.shared) o.geometry.dispose();
        if (o.isMesh && o.material && o.material.map && o.userData.ownMat) {
          o.material.map.dispose();
          o.material.dispose();
        }
      });
    }
    this.built = null;
  }

  /** The roads' markings (roadMarkStrips), one mesh of the library's paint over their asphalt, on the ground. */
  roadMarks(net, g) {
    const R = PAVED.road;
    const pos = [];
    const deg = (id) => net.nodes?.[id]?.degree ?? net.nodes?.find((n) => n.id === id)?.degree ?? 0;
    for (const E of net.edges ?? []) {
      if (E.kind !== 'road' || E.underground || E.painted) continue; // (painted: its lines the ground's own)
      // (stopped short of a junction of three ways or more: the widest road's half there)
      const trim = (id) => (deg(id) >= 3 ? E.width / 2 + 1 : 0);
      for (const { a, b, w } of roadMarkStrips(E, R, trim(E.a), trim(E.b))) {
        const dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1;
        const nx = (-dz / l) * (w / 2), nz = (dx / l) * (w / 2);
        const ya = g(a[0], a[1], E.height ?? 0) + 0.03, yb = g(b[0], b[1], E.height ?? 0) + 0.03;
        const P = [[a[0] + nx, ya, a[1] + nz], [b[0] + nx, yb, b[1] + nz], [b[0] - nx, yb, b[1] - nz], [a[0] - nx, ya, a[1] - nz]];
        // (wound counter-clockwise seen from above whichever way the edge runs)
        const up = (P[1][0] - P[0][0]) * (P[2][2] - P[0][2]) - (P[1][2] - P[0][2]) * (P[2][0] - P[0][0]) < 0;
        for (const i of up ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]) pos.push(...P[i]);
      }
    }
    if (!pos.length) return;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, mat('paint', { color: R.colour, rough: R.rough, metal: 0, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }));
    m.name = 'routeProps.roadMarks';
    m.receiveShadow = true;
    this.group.add(m);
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
    const own = matUnique('plastic', { map: tex, rough: 0.7, metal: 0.05, side: THREE.DoubleSide });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), own);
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
        // (the city's lamp post: its arm out along -x, turned round)
        m4.compose(p.set(l.x, y, l.z), q.setFromAxisAngle(up, yaw + Math.PI), one);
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

    this.roadMarks(net, g);

    // ---- stations: bus stops and train stations ----
    for (const st of net.stations ?? []) {
      const node = net.nodes?.find((n) => n.id === st.node);
      const yaw = this.edgeYaw(net, node?.edges?.[0]);
      const y = g(st.x, st.z, st.y ?? 0);
      if (st.kind === 'train') {
        this.place(
          [
            this.mesh(this.geos.platform, this.mats.platform),
            this.mesh(this.geos.platformRoof, this.mats.roof),
            this.mesh(this.geos.platformBeam, this.mats.metal),
          ],
          st.x, y, st.z, yaw,
        );
        this.trainStationSign(st.name || 'Station', st.x, y, st.z, yaw);
      } else {
        this.place([this.mesh(this.geos.shelter, this.mats.concrete), this.mesh(this.geos.shelterGlass, this.mats.glass)], st.x, y, st.z, yaw);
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
        add([this.mesh(this.geos.shelter, this.mats.concrete), this.mesh(this.geos.shelterGlass, this.mats.glass)]);
        this.signPost('Bus', s.x, y, s.z, yaw, { bg: '#1e5fb4', boardW: 0.9, boardH: 0.45 });
      } else if (kind === 'trainStation') {
        add([this.mesh(this.geos.platform, this.mats.platform), this.mesh(this.geos.platformRoof, this.mats.roof)]);
        this.trainStationSign(name, s.x, y, s.z, yaw);
      } else if (kind === 'streetlight') {
        // (the city's lamp post: its arm out along -x)
        this.place([this.mesh(this.geos.pole, this.mats.pole), this.mesh(this.geos.lamp, this.mats.lamp)], s.x, y, s.z, yaw + Math.PI);
      } else if (kind === 'bench') {
        // (the city's bench: along z, its seat facing -x)
        this.place([this.mesh(this.geos.benchSlats, this.mats.wood), this.mesh(this.geos.benchEnds, this.mats.metal)], s.x, y, s.z, yaw + Math.PI / 2);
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
        add([this.mesh(this.geos.kiosk, this.mats.station), this.mesh(this.geos.kioskBoard, this.mats.blue)]);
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
      // (the city's signal, props/signs/traffic-signal: its pole, housing and visors, its three lamps each its own light)
      const S = this.geos.signal;
      const body = new THREE.Mesh(S.body, this.mats.signal);
      body.position.set(c.x, y, c.z);
      this.group.add(body);
      const mkLamp = (col, k) => {
        // (one of its own: its colour and glow change as the light changes)
        const lit = matUnique('plastic', { color: col, emissive: col, emissiveIntensity: 0.15, maps: false });
        const m = new THREE.Mesh(S.lamps[k], lit);
        m.position.set(c.x, y, c.z);
        this.group.add(m);
        return { mesh: m, mat: lit };
      };
      const red = mkLamp(0xff2222, 0);
      const yellow = mkLamp(0xffaa00, 1);
      const green = mkLamp(0x00cc55, 2);
      let ped = null;
      if (c.pedestrian) {
        const pmat = matUnique('plastic', { color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 0.15, maps: false });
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
      this.mesh(this.geos.stationPosts, this.mats.metal),
      this.mesh(this.geos.stationBoard, this.mats.blue),
    ];
    if (lb) {
      lb.position.set(0, 5.0, 0.07);
      parts.push(lb);
    }
    this.place(parts, x, y, z, yaw);
  }
}
