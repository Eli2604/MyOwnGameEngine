import * as THREE from 'three';
import { objectFile, objectModel, wantObjectFile } from './objectFiles.js';
import { mat } from './materials.js';
import { material as pbrMaterial } from './pbr.js';
import { lod } from './lod.js';
import PAVED from '../files/rules/pavedGround.json' with { type: 'json' };
import { kindGeometry } from './routeTraffic.js';
import { routeGroundY } from './routeProps.js';
import { worldTransitRoutes } from '../world/transport/routes/transitRoutes.js';
import { routeStops } from '../world/transport/routes/routes.js';
import { airportLayout } from '../world/transport/air/layout.js';
import { aircraftOf } from '../world/transport/air/aircraft.js';
import { serviceVehicles } from '../world/transport/routes/service.js';

/**
 * Airports and flights drawn (FEAT-238 RT5; world/transport/air/): each airport of the scene's air routes laid out on
 * the ground (its runway with its threshold bars, its taxiways, its apron and stands, its terminal: air/layout.js), each
 * air route as a dashed line at its cruising height, and the service's flights (world/transport/routes/service.js; their
 * phases air/flights.js): near, each its library aircraft (the rules file's object for its kind: the airliner, the
 * detailed helicopter; its own size) at its rung of the object's ladder (its levels of detail by its size on the
 * screen, render/lod.js: the full mesh close up, its middle level further off, its coarsest far away; FEAT-302)
 * turned to its heading and pitched; far (beyond `near` m), an arrow icon of a constant size on the screen, pointing
 * its way (the far LOD of the routes' traffic).
 * The ground is drawn in layers (apron, stands, taxiways, runways, their paint), each a mesh of its own over the one
 * below by its polygon offset; the taxiways rounded where they join and carried across to the runway's centre line at
 * its exits and holding points (WP-AIR2). The paved layers in the material library's scanned concrete and asphalt
 * (render/pbr.js; which layer, its tint and size: src/files/rules/pavedGround.json), so close up they are concrete and
 * asphalt, from afar not a repeated tile (the library's detail by distance); the paint over them: a taxiway's yellow
 * centre line and its lead-in to each stand, a runway's threshold stripes, its dashed centre line, its side stripes and
 * its aiming points (FEAT-302). An airport laid out by its parameters stands the library's terminal
 * (pavedGround.json airport.terminal) on its terminal's footprint. A placed 📦 airport (world/transport/routes/transitRoutes.js
 * placedAirportRoutes) is drawn on the ground as any; its buildings are its object's, so no terminal, and its route no
 * dashed line.
 *
 *   const R = new AirportsRenderer(root);  R.update(world, camLocal);  R.dispose()
 */
const AP_RULES = PAVED.airport;
const ROUTE_COLOUR = 0x7ad0ff;
const ICON = 0xffd84d;

/** A flat quad of four [x, z] corners at height y into position and colour arrays. */
function quad(pos, col, P, y, hex = 0xffffff) {
  const c = new THREE.Color(hex);
  for (const i of [0, 1, 2, 0, 2, 3]) {
    pos.push(P[i][0], y, P[i][1]);
    col.push(c.r, c.g, c.b);
  }
}
/** A disc of radius r round c ([x, z]) at height y (a fan of n triangles): where taxiway lines join, rounded. */
function disc(pos, col, c, r, y, hex = 0xffffff, n = 16) {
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
const LAYERS = ['apron', 'stand', 'taxiway', 'runway', 'mark'];
/** The paved layers' looks (src/files/rules/pavedGround.json airport.surfaces): the material library's layer, its tint, its size. */
export const AIRPORT_SURFACES = AP_RULES.surfaces;

/** A strip of width w from a to b ([x, z]) as four corners; off: its middle moved so far to its left. */
function strip(a, b, w, off = 0) {
  const dx = b[0] - a[0], dz = b[1] - a[1];
  const l = Math.hypot(dx, dz) || 1;
  const ux = -dz / l, uz = dx / l;
  const nx = ux * (w / 2), nz = uz * (w / 2);
  const ox = ux * off, oz = uz * off;
  return [[a[0] + ox + nx, a[1] + oz + nz], [b[0] + ox + nx, b[1] + oz + nz], [b[0] + ox - nx, b[1] + oz - nz], [a[0] + ox - nx, a[1] + oz - nz]];
}

/**
 * A runway's paint (FEAT-302; its numbers pavedGround.json airport.runway) as quads [corners, colour]: at each end its
 * threshold stripes (piano keys across it) and its aiming points, its dashed centre line, its side stripes.
 * rw: air/layout.js's runway ({ start, end, dir, length, width }); R: the rules (default the file's).
 */
export function runwayPaint(rw, R = AP_RULES.runway, white = AP_RULES.paint.white) {
  const out = [];
  const at = (s) => [rw.start[0] + rw.dir[0] * s, rw.start[1] + rw.dir[1] * s];
  const T = R.threshold, pitch = (rw.width * 0.8) / T.stripes;
  for (const [s0, sgn] of [[0, 1], [rw.length, -1]]) {
    const a = at(s0 + sgn * T.from), b = at(s0 + sgn * (T.from + T.length));
    for (let i = 0; i < T.stripes; i++) out.push([strip(a, b, T.stripe, -rw.width * 0.4 + pitch * (i + 0.5)), white]);
    const A = R.aiming;
    if (rw.length > 2 * (A.at + A.length)) {
      const p = at(s0 + sgn * A.at), q = at(s0 + sgn * (A.at + A.length));
      for (const side of [-1, 1]) out.push([strip(p, q, A.width, side * (A.apart / 2 + A.width / 2)), white]);
    }
  }
  const C = R.centre;
  for (let s = C.margin; s + C.dash <= rw.length - C.margin; s += C.dash + C.gap) out.push([strip(at(s), at(s + C.dash), C.width), white]);
  for (const side of [-1, 1]) out.push([strip(rw.start, rw.end, R.edge.width, side * (rw.width / 2 - R.edge.width / 2)), white]);
  return out;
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
      const m = new THREE.Mesh(g, this.layerMaterial(k, i));
      m.name = `airport ${k}`;
      m.renderOrder = i;
      m.receiveShadow = true;
      this.add(m);
    });
  }

  /**
   * A layer's material, lifted over the one below by its polygon offset: a paved one the material library's scanned layer
   * (pavedGround.json airport.surfaces: concrete, asphalt), the paint the library's (its colours in the vertices).
   */
  layerMaterial(k, i) {
    const off = { polygonOffset: true, polygonOffsetFactor: -1 - i, polygonOffsetUnits: -4 * (i + 1) };
    const S = AIRPORT_SURFACES[k];
    if (!S) return mat('paint', { color: 0xffffff, vertexColors: true, rough: AP_RULES.paint.rough, metal: 0, ...off });
    const m = pbrMaterial(S.layer, { color: S.tint, scale: S.scale ?? 1 });
    Object.assign(m, off);
    return m;
  }

  /** A route's airports on the ground, into the layers G (their terminal the library's, unless a placed 📦 airport's own buildings stand there). */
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
      // apron, stands (each its yellow lead-in), taxiways (rounded where they join, their yellow centre line), runway and its paint
      const TW = AP_RULES.taxiway, yellow = AP_RULES.paint.yellow, white = AP_RULES.paint.white;
      const M = L('mark');
      quad(L('apron').pos, L('apron').col, AP.apron, gy);
      for (const g of AP.gates) {
        quad(L('stand').pos, L('stand').col, strip(g.pushTo, g.at, AP_RULES.stand.width), gy + 0.01);
        quad(M.pos, M.col, strip(g.pushTo, g.at, AP_RULES.stand.leadIn), gy + 0.04, yellow);
      }
      const used = new Set();
      const taxi = (A, B) => {
        quad(L('taxiway').pos, L('taxiway').col, strip(A, B, TW.width), gy + 0.02);
        quad(M.pos, M.col, strip(A, B, TW.centre), gy + 0.04, yellow);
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
        disc(L('taxiway').pos, L('taxiway').col, p, TW.join, gy + 0.02);
        disc(M.pos, M.col, p, TW.centre / 2, gy + 0.04, yellow, 8);
      }
      for (const rw of AP.runways) {
        quad(L('runway').pos, L('runway').col, strip(rw.start, rw.end, rw.width), gy + 0.03);
        for (const [P, c] of runwayPaint(rw, AP_RULES.runway, white)) quad(M.pos, M.col, P, gy + 0.045, c);
      }
      // the terminal: the library's, on its footprint (a placed 📦 airport's are its object's own buildings)
      if (AP.layout?.object) continue;
      const T = AP.terminal;
      const cx = (T[0][0] + T[2][0]) / 2, cz = (T[0][1] + T[2][1]) / 2;
      this.terminal(cx, gy - 0.06, cz, -AP.heading);
    }
  }

  /** The library's terminal (pavedGround.json airport.terminal) stood at x, y, z turned yaw; once its file is read (then built again). */
  terminal(x, y, z, yaw) {
    const id = AP_RULES.terminal;
    const M = objectModel(id);
    if (!M) {
      wantObjectFile(id)
        .then(() => (this.key = null))
        .catch((e) => console.warn('airport terminal file', id, e?.message ?? e));
      return;
    }
    M.group.position.set(x, y, z);
    M.group.rotation.y = yaw;
    M.group.traverse((o) => o.isMesh && (o.castShadow = o.receiveShadow = true));
    M.group.userData.objectModel = M;
    this.add(M.group);
  }

  add(o) {
    this.group.add(o);
    this.statics.push(o);
  }

  clearStatics() {
    for (const o of this.statics) {
      o.removeFromParent();
      // (a library object's geometry and materials are its file's: shared, not disposed)
      if (o.userData.objectModel) continue;
      o.geometry?.dispose();
      o.material?.dispose();
    }
    this.statics = [];
  }

  /** The instanced aircraft of a kind at level lv of its object's ladder (its library object once its file is in; a plain one till then). */
  meshOf(kind, lv = 0) {
    const key = `${kind}:${lv}`;
    const have = this.meshes.get(key);
    if (have && !have.userData.plain) return have;
    const A = aircraftOf(kind);
    let G = null;
    if (A.object) {
      if (objectFile(A.object)) G = kindGeometry({ object: A.object }, lv);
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
    this.meshes.set(key, M);
    return M;
  }

  /** The rung of its object's ladder a flight is drawn at (its size on the screen, render/lod.js; 0 till its file is read). */
  levelOf(v, y) {
    const F = objectFile(aircraftOf(v.kind).object ?? '');
    const T = F?.entry?.lod?.thresholds;
    if (!F || !T?.length) return 0;
    this.lodState ??= new Map();
    let s = this.lodState.get(v.id);
    if (!s) this.lodState.set(v.id, (s = {}));
    return Math.min(F.levels.length - 1, lod.level(s, v.x, y, v.z, F.radius, T));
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
      const M = this.meshOf(v.kind, this.levelOf(v, y));
      if (!M || M.count >= this.cap) continue;
      this._m.compose(this._p.set(v.x, y, v.z), this._q, this._s.set(1, 1, 1));
      M.setMatrixAt(M.count++, this._m);
    }
    for (const M of [...this.meshes.values(), this.icons]) M.instanceMatrix.needsUpdate = true;
    // (the terminals at their rung of their ladder)
    for (const o of this.statics) o.userData.objectModel?.lodAt(o.position.x, o.position.y, o.position.z);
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
    this.lodState?.clear();
    this.icons.count = 0;
  }
}
