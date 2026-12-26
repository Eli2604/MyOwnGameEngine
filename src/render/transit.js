import * as THREE from 'three';
import { routeGroundY } from './routeProps.js';
import { serviceVehicles } from '../world/transport/routes/service.js';
import { carPoses } from '../world/life/travellers.js';
import { VEHICLE_KINDS, pointAt } from '../world/transport/routes/routes.js';
import { carFamily, carFamilies, FAMILY_SIZE } from './carBodies.js';
import { buildTrain } from './railTrain.js';
import { TRAIN } from '../vehicles/train/trainData.js';
import { mat } from './materials.js';
import { InstanceMotion, ownGeometry } from './velocity.js';
import { kindGeometry } from './routeTraffic.js';
import { objectFile, objectModel, wantObjectFile } from './objectFiles.js';
import { tuningOf } from '../rig/rigTuning.js';
import { stationBoards } from '../world/transport/routes/routing.js';
import { boardPlaces, boardText, boardTuning } from '../world/transport/routes/boards.js';
import { vehicleFar, boardFar, otherFar, groundNear, landAt } from './farView.js';

/**
 * The scene's lines running (FEAT-238; world/transport/routes/service.js, stepped by sim/simulation.js stepTransit, or the
 * routing panel's preview of a time of day, world/transport/routes/routing.js previewService): each vehicle of the service
 * drawn where it is, turned along its way, on the ground (a road or rail one), on the sea (a ferry) or at its route's
 * height (a flight).
 *
 * Drawn from the library where the kind has an object (RT4; TRANSIT_LOOKS):
 *  - 'bus' (a bus, a coach): the city traffic's bus (render/carBodies.js, vehicles/road/city-bus: its paint, glass and
 *    detail, instanced; its paint the line's colour), scaled to the kind's size;
 *  - 'train' (a train, a metro): the Port city railway's unit (render/railTrain.js buildTrain, from its car files), as
 *    many cars as the kind's length takes, each car on the line behind the one before (round the curves);
 *  - 'tram': the library's tram section (vehicles/rail/tram), as many sections as its rig says (transit.rig.json, rig
 *    tram), each on the line behind the one before (WP-TR2);
 *  - 'ferry': the library's ferry (ships/ships/ferry), its keel its rig's draught under the sea (WP-TR2); afloat in the place
 *    that runs (a vehicle with a `pose`: world/transport/routes/ferryAfloat.js, WP-FERRY) in its float's pose, heaving,
 *    rolling and pitching on the waves; a boat line asking more places than the launch has is the ferry's too (the
 *    service's vehicle's `look`, WP-SEASTOP); a boat line the voyages' launches run is theirs (render/voyages.js:
 *    `voyage` set, left out here);
 *  - 'plain' (a boat, a ship, a plane, a helicopter: no library object yet), and any kind while its files are being
 *    read: a body of the kind's length in the line's colour, its windows a darker band.
 * Each station's departure board (WP-TR2): the library's board (props/signs/departure-board) stood beside its route
 * (world/transport/routes/boards.js boardPlaces), the station's next departures drawn on its two screens every few
 * seconds (routing.js stationBoards; the rig departureBoard's numbers).
 * An airport's travellers' cars (src/world/life/travellers.js, FEAT-272: up the road, into the parking tower, parked on
 * its decks, out again) are the city traffic's car (vehicles/road/city-sedan), instanced; the travellers near the camera
 * are told where it is (their focus: who of them are people of the world).
 * One instanced mesh each for the plain bodies, their bands and the buses' three pieces; a train a group of its cars.
 * A vehicle in another place of a world of places (the region, FEAT-272 WP-REGION2: every place's service runs every
 * line) stands on that place's ground: its own when it is built and near (world.beyondBuilt, main.js), else its land's
 * height (world.placeLands: render/farView.js placeLands); by its distance a plain body, or not drawn (farView.json
 * vehicles otherPlain, otherHide).
 */
const COLOURS = [0xd8a21a, 0x2f7fd0, 0xc8402e, 0x3a9a4a, 0x8a4ac0, 0xe07a20];
/** The travellers' cars' paints. */
const CAR_COLOURS = [0x8c8f94, 0x1f2a36, 0xe8e8e4, 0x7a1a1a, 0x2f4f7f, 0x3a3a3a, 0xb8b0a0];
const HEIGHT = { bus: 3.1, coach: 3.4, tram: 3.3, train: 3.8, metro: 3.6, ferry: 6, boat: 1.4, ship: 12, plane: 4, helicopter: 3.5 };
const WIDTH = { bus: 2.5, coach: 2.5, tram: 2.6, train: 2.9, metro: 2.9, ferry: 10, boat: 2.2, ship: 12, plane: 4, helicopter: 2.5 };
/** How each vehicle kind is drawn: 'bus' | 'train' (a library object) | 'plain' (none yet). */
export const TRANSIT_LOOKS = { bus: 'bus', coach: 'bus', tram: 'tram', train: 'train', metro: 'train', ferry: 'ferry', boat: 'plain', ship: 'plain', plane: 'plain', helicopter: 'plain' };
/** A train kind's cars: as many of the railway's as its length takes (2–4). */
export const trainCars = (kind) => Math.max(2, Math.min(4, Math.round((VEHICLE_KINDS[kind]?.length ?? 60) / TRAIN.pitch)));
const BUS_CAP = 64;
const CAR_CAP = 96;
/** The library looks' rigs (their object and numbers: public/examples/rigs/transit.rig.json). */
export const LOOK_RIGS = { tram: 'transit#tram', ferry: 'transit#ferry' };
const OBJ_CAP = 96;
const BOARD_OBJECT = 'props/signs/departure-board';
/** A look's numbers: its rig's tuning and its object (null: the rig does not read). */
export function lookOf(look) {
  const ref = LOOK_RIGS[look];
  if (!ref) return null;
  try {
    const T = tuningOf(ref, { sections: 1, length: 10, gap: 0, draught: 0 });
    const [file, id] = ref.split('#');
    return { ...T, object: { tram: 'vehicles/rail/tram', ferry: 'ships/ships/ferry' }[look], rig: `${file}#${id}` };
  } catch {
    return null;
  }
}

export class TransitRenderer {
  constructor(parent) {
    this.group = new THREE.Group();
    this.group.name = 'transit';
    parent.add(this.group);
    this.cap = 0;
    this.box = new THREE.BoxGeometry(1, 1, 1);
    this.box.translate(0, 0.5, 0);
    this.body = null;
    this.band = null;
    this.bus = null;
    this.sedan = null;
    this.trains = new Map(); // vehicle id → { kind, T: buildTrain's }
    this.objs = new Map(); // look → { M: InstancedMesh, L: lookOf } (the tram, the ferry)
    this.boards = new Map(); // station id → { group, faces, text }
    this.boardT = -Infinity;
    this.m4 = new THREE.Matrix4();
    this.q = new THREE.Quaternion();
    this.up = new THREE.Vector3(0, 1, 0);
    this.e = new THREE.Euler(0, 0, 0, 'YXZ');
    this.p = new THREE.Vector3();
    this.s = new THREE.Vector3();
    this.c = new THREE.Color();
  }

  setWorld(world) {
    this.world = world;
    this.make(0);
    this.dropTrains(new Set());
    this.dropBoards();
  }

  /** A library look's instanced mesh (its object's coarsest level), once its file is read; null till then. */
  objMesh(look) {
    const have = this.objs.get(look);
    if (have) return have;
    const L = lookOf(look);
    if (!L?.object) return null;
    if (!objectFile(L.object)) {
      if (!(this.wanted ??= new Set()).has(L.object)) (this.wanted.add(L.object), wantObjectFile(L.object).catch((e) => console.warn('transit file', L.object, e?.message ?? e)));
      return null;
    }
    const G = kindGeometry({ object: L.object });
    if (!G) return null;
    const M = new THREE.InstancedMesh(G, mat('paint', { color: 0xffffff, vertexColors: true, rough: 0.5, metal: 0.25 }), OBJ_CAP);
    M.castShadow = true;
    M.frustumCulled = false;
    M.count = 0;
    this.group.add(M);
    const o = { M, L, len: (G.boundingBox ?? (G.computeBoundingBox(), G.boundingBox)).max.x * 2 };
    this.objs.set(look, o);
    return o;
  }

  /** The trams and ferries: each section (a ferry: one) where it is on its way, turned along it. */
  drawObjects(svc, list) {
    for (const [look, o] of this.objs) {
      const { M, L } = o;
      let n = 0;
      for (const v of list.filter((q) => (q.look ?? TRANSIT_LOOKS[q.kind]) === look)) {
        const u = svc.vehicles.find((q) => q.id === v.id);
        const path = u?.phase === 'run' ? u.leg?.path : null;
        const mode = VEHICLE_KINDS[v.kind]?.mode ?? 'road';
        const secs = look === 'tram' ? Math.max(1, Math.round(L.sections)) : 1;
        // (a ferry afloat: in its float's pose, its keel amidships where sim/buoyancy.js has it; R = Ry(yaw)·Rx(roll)·Rz(pitch))
        if (v.pose && n < OBJ_CAP) {
          const P = v.pose;
          this.q.setFromEuler(this.e.set(P.roll, P.yaw, P.pitch, 'YXZ'));
          this.m4.compose(this.p.set(P.p[0], P.p[1], P.p[2]), this.q, this.s.set(1, 1, 1));
          M.setMatrixAt(n++, this.m4);
          continue;
        }
        for (let k = 0; k < secs && n < OBJ_CAP; k++) {
          // (section k's middle this far behind the vehicle's place: on its leg while it runs, else straight back)
          const back = o.len / 2 + k * (o.len + (L.gap ?? 0));
          let x, z, h;
          if (path && u.s - back >= 0) {
            const p = pointAt(path, u.s - back);
            (x = p.x), (z = p.z), (h = p.heading);
          } else (x = v.x - Math.cos(v.heading) * back), (z = v.z - Math.sin(v.heading) * back), (h = v.heading);
          const y = this.yAt(mode, x, z) - (mode === 'sea' ? L.draught ?? 0 : 0);
          this.q.setFromAxisAngle(this.up, -h);
          this.m4.compose(this.p.set(x, y, z), this.q, this.s.set(1, 1, 1));
          M.setMatrixAt(n++, this.m4);
        }
      }
      M.count = n;
      M.instanceMatrix.needsUpdate = true;
    }
  }

  dropBoards() {
    for (const b of this.boards.values()) {
      this.group.remove(b.group);
      for (const f of b.faces) (f.material.map?.dispose(), f.material.dispose(), f.geometry.dispose());
    }
    this.boards.clear();
  }

  /** Each station's board stood by its route, its screens drawn again every `refresh` s (none without a service). */
  drawBoards(svc, cam = null) {
    if (!svc || typeof document === 'undefined') {
      for (const b of this.boards.values()) b.group.visible = false;
      return;
    }
    const B = (this.boardTune ??= boardTuning());
    const fresh = Math.abs(svc.t - this.boardT) >= B.refresh;
    if (!fresh && this.boards.size) return;
    if (!objectFile(BOARD_OBJECT)) {
      if (!this.boardAsked) (this.boardAsked = true), wantObjectFile(BOARD_OBJECT).catch(() => {});
      return;
    }
    this.boardT = svc.t;
    const rows = new Map(stationBoards(svc, svc.t, Math.round(B.rows)).map((q) => [q.station, q]));
    const keep = new Set();
    for (const P of boardPlaces(svc, B)) {
      // (a board far from the camera neither made nor painted: render/farView.js, FEAT-318; the region's 17 stations
      // were each a board of the library's and two screens painted every few seconds, seen from anywhere)
      if (cam && boardFar(Math.hypot(P.x - cam[0], cam[1], P.z - cam[2]))) continue;
      keep.add(P.station);
      let b = this.boards.get(P.station);
      if (!b) {
        const group = new THREE.Group();
        group.name = `board:${P.name}`;
        const obj = objectModel(BOARD_OBJECT);
        if (obj) group.add(obj.group ?? obj);
        const faces = [1, -1].map((s) => {
          const cv = document.createElement('canvas');
          cv.width = 512;
          cv.height = Math.round((512 * B.screenH) / B.screenW);
          const tex = new THREE.CanvasTexture(cv);
          tex.colorSpace = THREE.SRGBColorSpace;
          const m = new THREE.Mesh(new THREE.PlaneGeometry(B.screenW, B.screenH), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }));
          m.position.set(s * (B.screenX + 0.004), B.screenY, 0);
          m.rotation.y = (s * Math.PI) / 2;
          m.userData.canvas = cv;
          group.add(m);
          return m;
        });
        this.group.add(group);
        this.boards.set(P.station, (b = { group, faces }));
      }
      b.group.visible = true;
      b.group.position.set(P.x, this.yAt(P.mode === 'sea' ? 'road' : P.mode, P.x, P.z), P.z);
      b.group.rotation.set(0, P.yaw, 0);
      const text = boardText(rows.get(P.station), svc.t);
      for (const f of b.faces) paintBoard(f.userData.canvas, text), (f.material.map.needsUpdate = true);
    }
    for (const [id, b] of this.boards) if (!keep.has(id)) b.group.visible = false;
  }

  /** Room for n plain vehicles (the meshes made again, larger, when there are more). */
  make(n) {
    for (const m of [this.body, this.band]) if (m) this.group.remove(m);
    this.body?.dispose();
    this.band?.dispose();
    this.body = this.band = null;
    this.cap = n;
    if (!n) return;
    this.body = new THREE.InstancedMesh(this.box, mat('paint', { color: 0xffffff, rough: 0.55, metal: 0.2 }), n);
    this.band = new THREE.InstancedMesh(this.box, mat('paint', { color: 0x1c2630, rough: 0.2, metal: 0.4 }), n);
    for (const m of [this.body, this.band]) {
      m.castShadow = true;
      m.frustumCulled = false;
      this.group.add(m);
    }
  }

  /** The buses' three instanced pieces (render/carBodies.js 'bus'), once its file is read; null till then. */
  buses() {
    if (this.bus) return this.bus;
    const G = carFamily('bus');
    if (!G) {
      if (!this.asked) (this.asked = true), carFamilies().catch(() => {});
      return null;
    }
    // (instanced, packed anew each frame: each one's last pose by its id, render/velocity.js InstanceMotion; WP-TAA4)
    const paint = mat('carPaint', { color: 0xffffff, vertexColors: true, rough: 0.34, metal: 0.4, clearcoatRoughness: 0.08, rain: 1, instMotion: true });
    const glass = mat('glass', { color: 0x0e1418, rough: 0.05, metal: 0.85, transparent: false, opacity: 1, instMotion: true });
    const detail = mat('plastic', { color: 0xffffff, vertexColors: true, rough: 0.55, metal: 0.25, dirt: 0.15, instMotion: true });
    const motion = new InstanceMotion(BUS_CAP);
    const meshes = [[G.paint, paint], [G.glass, glass], [G.detail, detail]].map(([g, m]) => {
      const M = new THREE.InstancedMesh(motion.attach(ownGeometry(g)), m, BUS_CAP);
      M.userData.motion = motion;
      M.castShadow = true;
      M.frustumCulled = false;
      M.count = 0;
      this.group.add(M);
      return M;
    });
    meshes[0].instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(BUS_CAP * 3).fill(1), 3);
    return (this.bus = meshes);
  }

  /** The travellers' cars' three instanced pieces (render/carBodies.js 'sedan'), once its file is read; null till then. */
  sedans() {
    if (this.sedan) return this.sedan;
    const G = carFamily('sedan');
    if (!G) {
      if (!this.asked) (this.asked = true), carFamilies().catch(() => {});
      return null;
    }
    // (instanced, packed anew each frame: each one's last pose by its id, render/velocity.js InstanceMotion; WP-TAA4)
    const paint = mat('carPaint', { color: 0xffffff, vertexColors: true, rough: 0.34, metal: 0.4, clearcoatRoughness: 0.08, rain: 1, instMotion: true });
    const glass = mat('glass', { color: 0x0e1418, rough: 0.05, metal: 0.85, transparent: false, opacity: 1, instMotion: true });
    const detail = mat('plastic', { color: 0xffffff, vertexColors: true, rough: 0.55, metal: 0.25, dirt: 0.15, instMotion: true });
    const motion = new InstanceMotion(CAR_CAP);
    const meshes = [[G.paint, paint], [G.glass, glass], [G.detail, detail]].map(([g, m]) => {
      const M = new THREE.InstancedMesh(motion.attach(ownGeometry(g)), m, CAR_CAP);
      M.userData.motion = motion;
      M.castShadow = true;
      M.frustumCulled = false;
      M.count = 0;
      this.group.add(M);
      return M;
    });
    meshes[0].instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(CAR_CAP * 3).fill(1), 3);
    return (this.sedan = meshes);
  }

  /** An airport's travellers' cars where they are (on the road, the ramps, parked on a deck), each its own colour. */
  drawCars(T) {
    const list = T ? carPoses(T).slice(0, Math.min(CAR_CAP, T.R?.maxCars ?? CAR_CAP)) : [];
    const M = list.length || this.sedan ? this.sedans() : null;
    if (!M) return;
    let n = 0;
    const IM = M[0].userData.motion;
    IM.begin();
    for (const c of list) {
      this.q.setFromAxisAngle(this.up, -c.heading);
      this.m4.compose(this.p.set(c.x, c.y, c.z), this.q, this.s.set(1, 1, 1));
      for (const m of M) m.setMatrixAt(n, this.m4);
      IM.put(n, c.id, c.x, c.y, c.z, -c.heading);
      M[0].setColorAt(n, this.c.setHex(CAR_COLOURS[[...String(c.id)].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) >>> 0, 7) % CAR_COLOURS.length]));
      n++;
    }
    for (const m of M) {
      m.count = n;
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    }
    IM.end(n);
  }

  /** The trains no longer in the service taken away (their materials and geometry the library's: shared). */
  dropTrains(keep) {
    for (const [id, t] of this.trains) {
      if (keep.has(id)) continue;
      this.group.remove(t.T.group);
      this.trains.delete(id);
    }
  }

  /** Whether (x, z) lies outside this world's box (in another place of a world of places). */
  outside(x, z) {
    const W = this.world;
    return W?.nx > 0 && (x < 0 || z < 0 || x > W.nx * W.h || z > W.nz * W.h);
  }

  /** The height a vehicle of mode `mode` stands at, at (x, z). */
  yAt(mode, x, z) {
    if (mode === 'air') return this.world.transit?.routes?.find((r) => r.mode === 'air')?.altitude ?? 300;
    const W = this.world;
    if (this.outside(x, z)) {
      // (a vehicle in another place (the region, WP-REGION2): on that place's ground, its own when it is built and near
      // the camera, else its land's (or its sea's) height; no longer the ground at this world's edge nearest it)
      const land = W.placeLands ? landAt(W.placeLands, x, z, mode) : null;
      const cam = this.cam;
      if (mode !== 'sea' && W.beyondBuilt && (!cam || groundNear(Math.hypot(x - cam[0], z - cam[2])))) {
        const B = W.beyondBuilt(x, z);
        if (B?.world) return routeGroundY(B.world, x - B.d[0], z - B.d[2], land != null ? land - B.d[1] : 0) + B.d[1];
      }
      if (land != null) return land;
    }
    if (mode === 'sea') return W.sea?.level ?? 0;
    // (outside every place: the ground at this world's edge nearest it)
    const e = (W?.h ?? 1) * 0.5;
    if (W?.nx > 0) (x = Math.max(e, Math.min(W.nx * W.h - e, x))), (z = Math.max(e, Math.min(W.nz * W.h - e, z)));
    return routeGroundY(W, x, z, 0);
  }

  update(world = this.world, cam = null) {
    if (world !== this.world) this.setWorld(world);
    this.cam = cam;
    // (an airport's travellers: the camera their focus, their cars drawn)
    const T = this.world?.travellers;
    if (T && cam) T.focus = [cam[0], cam[1], cam[2]];
    this.drawCars(T);
    const svc = this.world?.transit?.svc;
    const V = svc ? serviceVehicles(svc) : [];
    const lines = new Map();
    const colour = (line) => (lines.has(line) ? lines.get(line) : (lines.set(line, COLOURS[lines.size % COLOURS.length]), lines.get(line)));
    const plain = [], buses = [], keep = new Set();
    const objs = [];
    for (const v of V) {
      const look = v.look ?? TRANSIT_LOOKS[v.kind] ?? 'plain';
      colour(v.line);
      // (a ferry line's boats are the voyages': render/voyages.js draws them)
      if (v.voyage) continue;
      // (a vehicle in another place: by its distance from the camera a plain body, or not drawn; WP-REGION2)
      const far = cam && this.outside(v.x, v.z) ? otherFar(Math.hypot(v.x - cam[0], cam[1] - (v.y ?? 0), v.z - cam[2])) : null;
      if (far === 'hide') continue;
      if (far === 'plain') plain.push(v);
      else if (look === 'bus' && this.buses() && buses.length < BUS_CAP) buses.push(v);
      else if ((look === 'tram' || look === 'ferry') && v.y == null && this.objMesh(look)) objs.push(v);
      // (a train far from the camera a plain body, one instanced mesh for all: its cars' models were each several
      // draws, a dozen trains on the region's lines seen from anywhere; render/farView.js, FEAT-318)
      else if (look === 'train' && !(cam && vehicleFar(Math.hypot(v.x - cam[0], cam[1], v.z - cam[2]))) && this.train(svc, v)) keep.add(v.id);
      else plain.push(v);
    }
    this.dropTrains(keep);
    this.drawBuses(buses, colour);
    this.drawPlain(plain, colour);
    this.drawObjects(svc, objs);
    this.drawBoards(svc, cam);
  }

  /** A train kind's unit placed car by car along its way (false: its files not read yet: drawn plain). */
  train(svc, v) {
    let t = this.trains.get(v.id);
    if (!t) {
      const T = buildTrain(trainCars(v.kind));
      if (!T) return false;
      T.setLights?.(false);
      this.group.add(T.group);
      this.trains.set(v.id, (t = { kind: v.kind, T }));
    }
    const u = svc.vehicles.find((q) => q.id === v.id);
    const path = u?.phase === 'run' ? u.leg?.path : null;
    const y = this.yAt(VEHICLE_KINDS[v.kind]?.mode ?? 'rail', v.x, v.z);
    for (const c of t.T.cars) {
      // (car k's middle −c.x behind the head: on the leg's line while it runs, else straight back from where it stands)
      const back = -c.x;
      let x, z, h;
      if (path && u.s - back >= 0) {
        const p = pointAt(path, u.s - back);
        (x = p.x), (z = p.z), (h = p.heading);
      } else {
        (x = v.x - Math.cos(v.heading) * back), (z = v.z - Math.sin(v.heading) * back), (h = v.heading);
      }
      c.group.position.set(x, y, z);
      c.group.rotation.set(0, -h, 0);
    }
    return true;
  }

  drawBuses(list, colour) {
    const M = this.bus;
    if (!M) return;
    const [L0, W0, H0] = FAMILY_SIZE.bus;
    let n = 0;
    const IM = M[0].userData.motion;
    IM.begin();
    for (const v of list) {
      const K = VEHICLE_KINDS[v.kind] ?? VEHICLE_KINDS.bus;
      const y = this.yAt(K.mode, v.x, v.z);
      this.q.setFromAxisAngle(this.up, -v.heading);
      this.m4.compose(this.p.set(v.x, y, v.z), this.q, this.s.set(K.length / L0, (HEIGHT[v.kind] ?? H0) / H0, (WIDTH[v.kind] ?? W0) / W0));
      for (const m of M) m.setMatrixAt(n, this.m4);
      IM.put(n, v.id, v.x, y, v.z, -v.heading);
      M[0].setColorAt(n, this.c.setHex(colour(v.line)));
      n++;
    }
    for (const m of M) {
      m.count = n;
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    }
    IM.end(n);
  }

  drawPlain(V, colour) {
    if (V.length > this.cap) this.make(Math.max(8, V.length * 2));
    if (!this.body) return;
    let n = 0;
    for (const v of V) {
      // (a flight: drawn by render/airports.js, its phases and its aircraft)
      if (v.y != null) continue;
      const K = VEHICLE_KINDS[v.kind] ?? VEHICLE_KINDS.bus;
      const len = K.length, h = HEIGHT[v.kind] ?? 3, w = WIDTH[v.kind] ?? 2.5;
      const y = this.yAt(K.mode, v.x, v.z);
      // (its length along its way: the box's x turned to the heading, atan2(dz, dx) → a turn of −heading about y)
      this.q.setFromAxisAngle(this.up, -v.heading);
      this.m4.compose(this.p.set(v.x, y, v.z), this.q, this.s.set(len, h, w));
      this.body.setMatrixAt(n, this.m4);
      this.body.setColorAt(n, this.c.setHex(colour(v.line)));
      this.m4.compose(this.p.set(v.x, y + h * 0.55, v.z), this.q, this.s.set(len * 0.94, h * 0.25, w * 1.02));
      this.band.setMatrixAt(n, this.m4);
      n++;
    }
    for (const m of [this.body, this.band]) {
      m.count = n;
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    }
  }

  dispose() {
    this.make(0);
    this.dropTrains(new Set());
    this.dropBoards();
    for (const o of this.objs.values()) (this.group.remove(o.M), o.M.dispose());
    this.objs.clear();
    for (const m of this.bus ?? []) (this.group.remove(m), m.dispose());
    this.bus = null;
    for (const m of this.sedan ?? []) (this.group.remove(m), m.dispose());
    this.sedan = null;
    this.box.dispose();
    this.group.parent?.remove(this.group);
  }
}

/** A board's screen: the station's name and the clock on its top line, its next departures below (amber on black). */
export function paintBoard(cv, text) {
  const g = cv.getContext?.('2d');
  if (!g) return;
  const W = cv.width, H = cv.height;
  g.fillStyle = '#05080a';
  g.fillRect(0, 0, W, H);
  const n = Math.max(1, text.rows.length || 1);
  const lh = H / (n + 1.3);
  g.font = `bold ${Math.round(lh * 0.62)}px sans-serif`;
  g.textBaseline = 'middle';
  g.fillStyle = '#f0f0f0';
  g.fillText(text.title.slice(0, 28), W * 0.03, lh * 0.6);
  g.textAlign = 'right';
  g.fillText(text.clock, W * 0.97, lh * 0.6);
  g.textAlign = 'left';
  g.font = `${Math.round(lh * 0.56)}px monospace`;
  if (!text.rows.length) {
    g.fillStyle = '#ffb020';
    g.fillText('No departures', W * 0.03, lh * 1.9);
  }
  text.rows.forEach((r, k) => {
    const y = lh * (1.9 + k);
    g.fillStyle = '#ffb020';
    g.fillText(`${r.time} ${r.line.slice(0, 10).padEnd(10)} ${r.to.slice(0, 16)}`, W * 0.03, y);
    g.textAlign = 'right';
    g.fillStyle = r.late ? '#ff5040' : '#7fdc6a';
    g.fillText(r.status, W * 0.97, y);
    g.textAlign = 'left';
  });
}
