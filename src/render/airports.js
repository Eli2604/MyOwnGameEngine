import * as THREE from 'three';
import { objectFile, wantObjectFile } from './objectFiles.js';
import { mat } from './materials.js';
import { kindGeometry } from './routeTraffic.js';
import { routeGroundY } from './routeProps.js';
import { worldTransitRoutes } from '../models/transitRoutes.js';
import { routeStops } from '../world/transport/routes/routes.js';
import { airportLayout } from '../world/transport/air/layout.js';
import { aircraftOf } from '../world/transport/air/aircraft.js';
import { serviceVehicles } from '../world/transport/routes/service.js';

/**
 * Airports and flights drawn (FEAT-238 RT5; world/transport/air/): each airport of the scene's air routes laid out on
 * the ground (its runway with its threshold bars, its taxiways, its apron and stands, its terminal: air/layout.js), each
 * air route as a dashed line at its cruising height, and the service's flights (world/transport/routes/service.js; their
 * phases air/flights.js): near, each its library aircraft (the rules file's object for its kind: the airliner, the
 * helicopter; its file's coarsest level, its own size) turned to its heading and pitched; far (beyond `near` m), an
 * arrow icon of a constant size on the screen, pointing its way (the far LOD of the routes' traffic).
 * The ground is drawn in layers (apron, stands, taxiway edges, taxiways, runways, marks), each a mesh of its own over
 * the one below by its polygon offset; the taxiways rounded where they join and carried across to the runway's centre
 * line at its exits and holding points (WP-AIR2). A placed 📦 airport (models/transitRoutes.js placedAirportRoutes) is
 * drawn on the ground as any; its buildings are its object's, so no terminal box, and its route no dashed line.
 *
 *   const R = new AirportsRenderer(root);  R.update(world, camLocal);  R.dispose()
 */
const GROUND = { runway: 0x3a3d42, bar: 0xf2f2ee, taxiway: 0x5a5c60, edge: 0xd8b830, apron: 0x7a7c80, stand: 0x9a9ca0 };
const ROUTE_COLOUR = 0x7ad0ff;
const ICON = 0xffd84d;

/** A flat quad of four [x, z] corners at height y into position and colour arrays. */
function quad(pos, col, P, y, hex) {
  const c = new THREE.Color(hex);
  for (const i of [0, 1, 2, 0, 2, 3]) {
    pos.push(P[i][0], y, P[i][1]);
    col.push(c.r, c.g, c.b);
  }
}
/** A disc of radius r round c ([x, z]) at height y (a fan of n triangles): where taxiway lines join, rounded. */
function disc(pos, col, c, r, y, hex, n = 16) {
  const k = new THREE.Color(hex);
  for (let i = 0; i < n; i++) {
    const a0 = (i / n) * Math.PI * 2, a1 = ((i + 1) / n) * Math.PI * 2;
    // (wound as quad's: counter-clockwise seen from above, its face up)
    pos.push(c[0], y, c[1], c[0] + Math.cos(a1) * r, y, c[1] + Math.sin(a1) * r, c[0] + Math.cos(a0) * r, y, c[1] + Math.sin(a0) * r);
    for (let j = 0; j < 3; j++) col.push(k.r, k.g, k.b);
  }
}
/**
 * The ground's layers, bottom to top: each its own mesh, drawn in this order and lifted over the one below by its
 * polygon offset (not by a few millimetres of height, which the depth buffer cannot tell apart from afar: the
 * taxiways' edges and surfaces were blotchy where they met).
 */
const LAYERS = ['apron', 'stand', 'edge', 'taxiway', 'runway', 'mark'];

/** A strip of width w from a to b ([x, z]) as four corners. */
function strip(a, b, w) {
  const dx = b[0] - a[0], dz = b[1] - a[1];
  const l = Math.hypot(dx, dz) || 1;
  const nx = (-dz / l) * (w / 2), nz = (dx / l) * (w / 2);
  return [[a[0] + nx, a[1] + nz], [b[0] + nx, b[1] + nz], [b[0] - nx, b[1] - nz], [a[0] - nx, a[1] - nz]];
}

/** An aircraft of no file yet: a fuselage, wings and a tail (x forward). */
function plainAircraft(len = 18) {
  const parts = [
    new THREE.BoxGeometry(len, len * 0.11, len * 0.11).translate(0, len * 0.1, 0),
    new THREE.BoxGeometry(len * 0.22, len * 0.02, len * 0.8).translate(0, len * 0.1, 0),
    new THREE.BoxGeometry(len * 0.12, len * 0.18, len * 0.02).translate(-len * 0.44, len * 0.2, 0),
  ];
  const g = new THREE.BufferGeometry();
  const pos = [], nrm = [];
  for (const p of parts) {
    const q = p.toNonIndexed();
    pos.push(...q.attributes.position.array);
    nrm.push(...q.attributes.normal.array);
    p.dispose();
    q.dispose();
  }
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(pos.length).fill(0.85), 3));
  return g;
}

export class AirportsRenderer {
  constructor(root, { cap = 96, near = 3000 } = {}) {
    this.group = new THREE.Group();
    this.group.name = 'airports';
    root.add(this.group);
    this.cap = cap;
    this.near = near;
    this.key = null;
    this.statics = [];
    this.meshes = new Map(); // aircraft kind → InstancedMesh
    // (the library's materials, render/materials.js: shared, they take the rain, the dirt and the wear; their dispose() does nothing)
    this.material = mat('paint', { color: 0xffffff, vertexColors: true, rough: 0.5, metal: 0.3 });
    // the far icon: a flat arrow (x forward), drawn over what is under it
    const arrow = new THREE.BufferGeometry();
    arrow.setAttribute('position', new THREE.Float32BufferAttribute([1, 0, 0, -0.7, 0, 0.6, -0.4, 0, 0, 1, 0, 0, -0.4, 0, 0, -0.7, 0, -0.6], 3));
    this.icons = new THREE.InstancedMesh(arrow, new THREE.MeshBasicMaterial({ color: ICON, side: THREE.DoubleSide, depthTest: false, transparent: true, opacity: 0.95 }), cap);
    this.icons.count = 0;
    this.icons.frustumCulled = false;
    this.icons.renderOrder = 8;
    this.group.add(this.icons);
    this._m = new THREE.Matrix4();
    this._q = new THREE.Quaternion();
    this._qp = new THREE.Quaternion();
    this._p = new THREE.Vector3();
    this._s = new THREE.Vector3(1, 1, 1);
    this._up = new THREE.Vector3(0, 1, 0);
    this._z = new THREE.Vector3(0, 0, 1);
  }

  /** The airports and air routes of the world's terrains (built again when they change). */
  build(world) {
    // (a world of places with lines, the region's: its service's routes, every place's airports in this one's frame, FEAT-272)
    const routes = (world.transit?.routes ?? worldTransitRoutes(world)).filter((r) => r.mode === 'air' && r.points?.length >= 2);
    const key = JSON.stringify(routes.map((r) => [r.id, r.points, r.altitude, r.stops]));
    if (key === this.key) return;
    this.key = key;
    this.clearStatics();
    const G = Object.fromEntries(LAYERS.map((k) => [k, { pos: [], col: [] }]));
    for (const r of routes) {
      // the route at its height, dashed (a placed 📦 airport's own route is only its place: not drawn)
      if (r.placed) {
        this.airportsOf(world, r, G);
        continue;
      }
      const pts = r.points.map(([x, z]) => new THREE.Vector3(x, r.altitude, z));
      if (r.loop) pts.push(pts[0].clone());
      const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineDashedMaterial({ color: ROUTE_COLOUR, dashSize: 120, gapSize: 80, transparent: true, opacity: 0.7 }));
      line.computeLineDistances();
      line.frustumCulled = false;
      this.add(line);
      this.airportsOf(world, r, G);
    }
    LAYERS.forEach((k, i) => {
      const { pos, col } = G[k];
      if (!pos.length) return;
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      g.computeVertexNormals();
      const m = new THREE.Mesh(g, mat('concrete', { color: 0xffffff, vertexColors: true, maps: false, rough: 0.9, metal: 0, polygonOffset: true, polygonOffsetFactor: -1 - i, polygonOffsetUnits: -4 * (i + 1) }));
      m.name = `airport ${k}`;
      m.renderOrder = i;
      m.receiveShadow = true;
      this.add(m);
    });
  }

  /** A route's airports on the ground, into the layers G (their terminal a box, unless a placed 📦 airport's own buildings stand there). */
  airportsOf(world, r, G) {
    for (const q of routeStops(r)) {
      if (q.kind !== 'airport') continue;
      let AP;
      try {
        AP = airportLayout(q, r);
      } catch (e) {
        console.warn('airport layout', q.name, e?.message ?? e);
        continue;
      }
      const gy = routeGroundY(world, AP.place[0], AP.place[1], AP.elev) + 0.06;
      const L = (k) => G[k];
      // apron, stands, taxiways (their yellow edge under them, rounded where they join), runway and its marks
      quad(L('apron').pos, L('apron').col, AP.apron, gy, GROUND.apron);
      for (const g of AP.gates) quad(L('stand').pos, L('stand').col, strip(g.pushTo, g.at, 30), gy + 0.01, GROUND.stand);
      const used = new Set();
      const taxi = (A, B) => {
        quad(L('edge').pos, L('edge').col, strip(A, B, 21), gy + 0.015, GROUND.edge);
        quad(L('taxiway').pos, L('taxiway').col, strip(A, B, 18), gy + 0.02, GROUND.taxiway);
      };
      for (const [a, b] of AP.taxi.edges) {
        taxi(AP.taxi.nodes[a], AP.taxi.nodes[b]);
        used.add(a).add(b);
      }
      // (each runway's exits and holding points joined to it: a taxiway across to its centre line)
      for (const rw of AP.runways) {
        for (const n of new Set([...rw.exits.map((e) => e.node), rw.ends?.start, rw.ends?.end].filter(Boolean))) {
          const p = AP.taxi.nodes[n];
          if (!p) continue;
          const u = Math.max(0, Math.min(rw.length, (p[0] - rw.start[0]) * rw.dir[0] + (p[1] - rw.start[1]) * rw.dir[1]));
          taxi(p, [rw.start[0] + rw.dir[0] * u, rw.start[1] + rw.dir[1] * u]);
          used.add(n);
        }
      }
      for (const n of used) {
        const p = AP.taxi.nodes[n];
        disc(L('edge').pos, L('edge').col, p, 10.5, gy + 0.015, GROUND.edge);
        disc(L('taxiway').pos, L('taxiway').col, p, 9, gy + 0.02, GROUND.taxiway);
      }
      for (const rw of AP.runways) {
        quad(L('runway').pos, L('runway').col, strip(rw.start, rw.end, rw.width), gy + 0.03, GROUND.runway);
        for (const [end, sgn] of [[rw.start, 1], [rw.end, -1]]) {
          const a = [end[0] + rw.dir[0] * sgn * 8, end[1] + rw.dir[1] * sgn * 8], b = [end[0] + rw.dir[0] * sgn * 38, end[1] + rw.dir[1] * sgn * 38];
          quad(L('mark').pos, L('mark').col, strip(a, b, rw.width * 0.8), gy + 0.04, GROUND.bar);
        }
        // the centre line's dashes
        for (let s = 60; s < rw.length - 60; s += 60) {
          const a = [rw.start[0] + rw.dir[0] * s, rw.start[1] + rw.dir[1] * s], b = [a[0] + rw.dir[0] * 30, a[1] + rw.dir[1] * 30];
          quad(L('mark').pos, L('mark').col, strip(a, b, 0.9), gy + 0.045, GROUND.bar);
        }
      }
      // the terminal: a box over its footprint (a placed 📦 airport's are its object's own buildings)
      if (AP.layout?.object) continue;
      const T = AP.terminal;
      const cx = (T[0][0] + T[2][0]) / 2, cz = (T[0][1] + T[2][1]) / 2;
      const len = Math.hypot(T[1][0] - T[0][0], T[1][1] - T[0][1]), dep = Math.hypot(T[2][0] - T[1][0], T[2][1] - T[1][1]);
      const box = new THREE.Mesh(new THREE.BoxGeometry(len, 14, dep).translate(0, 7, 0), mat('paint', { color: 0xb8c4cc, rough: 0.3, metal: 0.4 }));
      box.position.set(cx, gy - 0.06, cz);
      box.rotation.y = -AP.heading;
      box.castShadow = box.receiveShadow = true;
      this.add(box);
    }
  }

  add(o) {
    this.group.add(o);
    this.statics.push(o);
  }

  clearStatics() {
    for (const o of this.statics) {
      o.removeFromParent();
      o.geometry?.dispose();
      o.material?.dispose();
    }
    this.statics = [];
  }

  /** The instanced aircraft of a kind (its library object once its file is in; a plain one till then). */
  meshOf(kind) {
    const have = this.meshes.get(kind);
    if (have && !have.userData.plain) return have;
    const A = aircraftOf(kind);
    let G = null;
    if (A.object) {
      if (objectFile(A.object)) G = kindGeometry({ object: A.object });
      else if (!this.wanted?.has(A.object)) {
        (this.wanted ??= new Set()).add(A.object);
        wantObjectFile(A.object).catch((e) => console.warn('aircraft file', A.object, e?.message ?? e));
      }
    }
    if (have && !G) return have;
    have?.removeFromParent();
    have?.geometry.dispose();
    const M = new THREE.InstancedMesh(G ?? plainAircraft(kind === 'helicopter' ? 15 : 18), this.material, this.cap);
    M.userData.plain = !G;
    M.count = 0;
    M.castShadow = true;
    M.frustumCulled = false;
    this.group.add(M);
    this.meshes.set(kind, M);
    return M;
  }

  update(world, cam) {
    const T = world?.transit;
    if (!world || !world.objectTree) {
      this.group.visible = false;
      return;
    }
    // (its airports and routes looked at again now and then: an edit in the Terrain editor rebuilds the world anyway)
    if ((this.tick = (this.tick ?? 0) + 1) % 60 === 1) this.build(world);
    this.group.visible = true;
    for (const M of this.meshes.values()) M.count = 0;
    this.icons.count = 0;
    const V = T?.svc ? serviceVehicles(T.svc) : [];
    for (const v of V) {
      if (v.y == null) continue;
      const g = routeGroundY(world, v.x, v.z, 0);
      const y = v.ground ? g : Math.max(v.y, g + 3);
      const d = cam ? Math.hypot(v.x - cam[0], y - cam[1], v.z - cam[2]) : 0;
      // (turned to its heading, atan2(dz, dx): a turn of −heading about y; then its pitch about its own z)
      this._q.setFromAxisAngle(this._up, -v.heading).multiply(this._qp.setFromAxisAngle(this._z, v.pitch ?? 0));
      if (d > this.near) {
        if (this.icons.count >= this.cap) continue;
        const k = d * 0.012;
        this._q.setFromAxisAngle(this._up, -v.heading);
        this._m.compose(this._p.set(v.x, y, v.z), this._q, this._s.set(k, k, k));
        this.icons.setMatrixAt(this.icons.count++, this._m);
        continue;
      }
      const M = this.meshOf(v.kind);
      if (!M || M.count >= this.cap) continue;
      this._m.compose(this._p.set(v.x, y, v.z), this._q, this._s.set(1, 1, 1));
      M.setMatrixAt(M.count++, this._m);
    }
    for (const M of [...this.meshes.values(), this.icons]) M.instanceMatrix.needsUpdate = true;
  }

  dispose() {
    this.clearStatics();
    this.key = null;
    this.tick = 0;
    for (const M of this.meshes.values()) {
      M.removeFromParent();
      M.geometry.dispose();
    }
    this.meshes.clear();
    this.icons.count = 0;
  }
}
