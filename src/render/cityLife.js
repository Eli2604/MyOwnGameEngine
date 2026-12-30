import * as THREE from 'three';
import { cullDynamic } from './culling.js';
import { buildCarMesh, CAR_OBJECT } from '../rig/vehicleMeshes.js';
import { objectFileReady, wantObjectFile } from './objectFiles.js';
import { lightOf } from '../world/gen/city/streets.js';
import { posNow } from '../world/life/life.js';
import { CrowdFigures, figureLook, seedOf } from './crowdFigures.js';
import { people, LEVEL } from './people.js';
import { SHUTTER, shutterDown } from '../world/life/riot.js';
import { carFamily, carFamilies, FAMILY_OF, FAMILY_SIZE } from './carBodies.js';
import { mat } from './materials.js';
import { InstanceMotion, ownGeometry, VEL_INST_DEFINE } from './velocity.js';
import { fileModel, cachedPieceGeometry } from './fileModels.js';
import { fileShape, loadFileShapes, drawsShapesFrom } from './fileShapes.js';

/**
 * The traffic lights are their file (FEAT-200, PLAN3 GZ): props/signs/traffic-signal's pole, back board, housing and
 * visors one instanced draw in their colours, its Red, Amber and Green Light one each, lit or dim by the junction.
 */
export const SIGNAL_FILE = 'props/signs/traffic-signal';
/** The buses' stops: a library file (WP-L: git e0001b44:scripts/renderFiles/cityLife.mjs), its post and its sign (turned square to the road in the file). */
export const BUS_STOP_FILE = 'props/signs/bus-stop';
drawsShapesFrom(BUS_STOP_FILE);
export const SIGNAL_LIGHTS = [['Red Light', 'red', 0xff2a20], ['Amber Light', 'amber', 0xffb020], ['Green Light', 'green', 0x20e060]];
let SIGNAL = null, SIGNAL_P = null;
/**
 * The signal's shapes, the pole at the origin (shared, never disposed; the city's lights and the routes', render/routeProps.js):
 * { body (pole, back board, housing, visors, coloured by vertex), lamps: [red, amber, green] } → a promise; signalShapesNow() once read.
 */
export function signalShapes() {
  return (SIGNAL_P ??= fileModel(SIGNAL_FILE).then((M) => {
    const pole = M.levels[0].regions.find((r) => r.name === 'Pole');
    let cz = 0;
    if (pole) {
      let lo = Infinity, hi = -Infinity;
      for (const j of pole.index) (lo = Math.min(lo, M.levels[0].pos[j * 3 + 2])), (hi = Math.max(hi, M.levels[0].pos[j * 3 + 2]));
      cz = (lo + hi) / 2;
    }
    const at = [0, 0, cz];
    SIGNAL = { body: cachedPieceGeometry(M, null, { at, except: SIGNAL_LIGHTS.map((L) => L[0]) }), lamps: SIGNAL_LIGHTS.map(([name]) => cachedPieceGeometry(M, null, { at, only: [name] })) };
    for (const g of [SIGNAL.body, ...SIGNAL.lamps]) g.userData.shared = true;
    return SIGNAL;
  }));
}
export const signalShapesNow = () => SIGNAL;

/**
 * A city's life drawn (src/world/life/life.js, world.city): cheaply, as instances.
 *
 *  - Its residents out of doors who are not people of the world (those far off: the near ones
 *    are world.enemies records, drawn by render/enemies.js as civilians): the instanced low-poly
 *    human (render/crowdFigures.js) in their clothes and hair, walking along their ways (the
 *    legs and arms swinging in its vertex shader), a child smaller.
 *  - Its cars (and buses, fire engines, police cars): shaped bodies (render/carBodies.js: a sedan,
 *    a van, a bus; lofted, wheel arches, the glasshouse, wheels, lamps, plates), instanced per
 *    family (paint in their colours with a clear coat, glass, the rest: three draws a family); those under the world's dynamics near the player (src/world/transport/routes/traffic.js syncPhysics)
 *    as the car's own mesh (rig/vehicleMeshes.js), its wheels turning and steering.
 *  - The traffic lights: a lamp at each road's stop line into a junction with lights, red, amber
 *    or green as they are; the emergency services' lights flashing.
 *  - The police (src/world/life/police.js): its cars white with a blue band along each side and a light
 *    bar on the roof (dark on patrol; flashing blue on a call, red and blue with the siren on);
 *    the riot police's vans dark blue. The officers on foot, a riot's crowd, a shopkeeper
 *    (src/world/life/crowd.js agents) far off as the residents are (the near ones are people of the
 *    world), each in his outfit's colours: the officer's hi-vis vest and cap, the riot police in
 *    navy with helmet and shield, a rioter's hood up; lying when down. A car set on fire: burnt black.
 *  - Its focus of detail: the camera (when nobody walks: the near ones are near the camera).
 *
 *   const R = new CityLifeRenderer(parent); R.setWorld(world); R.update(dt, cameraPos)
 *   (opts: maxPeople, maxCars: at most these drawn; countAs: whose far people render/people.js counts them as.
 *   A neighbour city drawn in full is drawn by one of its own within the tier's budget: render/scenery.js neighbourLife)
 */
const MAX_P = 1500, MAX_C = 600;
/** The clips in which one goes somewhere (the far figures swing their legs and arms). */
const WALKS = { walk: 1, run: 1, stairsUp: 1, stairsDown: 1, boundWalk: 1, aimWalk: 1 };
const SITS = new Set(['sitChair', 'deskSit', 'sitBench', 'sit']);
const KIND = { car: [4.4, 1.8, 1.45], suv: [4.8, 1.95, 1.7], bus: [12, 2.5, 3.1], police: [4.8, 1.9, 1.5], van: [5.4, 2.0, 2.3], fire: [8.5, 2.5, 3.1], ambulance: [5.6, 2.0, 2.4] };

export class CityLifeRenderer {
  constructor(parent, { maxPeople = MAX_P, maxCars = MAX_C, countAs = 'city' } = {}) {
    this.group = new THREE.Group();
    parent.add(this.group);
    this.maxPeople = Math.min(MAX_P, maxPeople);
    this.maxCars = Math.min(MAX_C, maxCars);
    this.countAs = countAs;
    this.people = new CrowdFigures(this.maxPeople);
    this.group.add(this.people.mesh);
    this.looks = new WeakMap(); // person → { key, look } (figureLook, again when his outfit changes)
    // the cars' bodies: per family its paint (the instance's colour), glass and detail (render/carBodies.js)
    const paint = mat('carPaint', { color: 0xffffff, vertexColors: true, rough: 0.34, metal: 0.4, clearcoatRoughness: 0.08, rain: 1 });
    const glass = mat('glass', { color: 0x0e1418, rough: 0.05, metal: 0.85, transparent: false, opacity: 1 });
    const detail = mat('plastic', { color: 0xffffff, vertexColors: true, rough: 0.55, metal: 0.25, dirt: 0.15 });
    // (the instanced bodies: the same, with their last poses by car, packed anew each frame: render/velocity.js
    // InstanceMotion, WP-TAA4; the physics cars' own meshes take the plain ones)
    const inst = (m) => mat(m.userData.matSrc.kind, { ...m.userData.matSrc.opts, instMotion: true });
    const bodyMats = [inst(paint), inst(glass), inst(detail)];
    this.bodies = {};
    // (their shapes from the families' files, render/carBodies.js: once read; main.js reads them before a scene opens;
    // each mesh's geometry its own over the family's, for its own last poses' attribute)
    const shapes = (fam) => {
      const G = carFamily(fam);
      const B = this.bodies[fam];
      if (G) B.meshes.forEach((m, k) => (m.geometry = B.motion.attach(ownGeometry(G[['paint', 'glass', 'detail'][k]]))));
      return !!G;
    };
    for (const fam of Object.keys(FAMILY_SIZE)) {
      const cap = fam === 'sedan' ? MAX_C : fam === 'van' ? 160 : 96;
      const motion = new InstanceMotion(cap);
      this.bodies[fam] = { n: 0, cap, motion, meshes: [0, 1, 2].map((k) => new THREE.InstancedMesh(motion.attach(new THREE.BufferGeometry()), bodyMats[k], cap)) };
      this.bodies[fam].meshes[0].instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3).fill(1), 3);
      if (!shapes(fam)) carFamilies().then(() => shapes(fam));
    }
    this.bodyMeshes = Object.values(this.bodies).flatMap((b) => b.meshes);
    this.famMats = { paint, glass, detail };
    this.beaconMotion = new InstanceMotion(64);
    this.beacons = new THREE.InstancedMesh(this.beaconMotion.attach(new THREE.BoxGeometry(0.9, 0.15, 0.3)), Object.assign(new THREE.MeshBasicMaterial(), { defines: { [VEL_INST_DEFINE]: '' } }), 64);
    // the police cars' band (along each side)
    this.bands = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), mat('paint', { color: 0x1d4fb8, rough: 0.45 }), 128);
    this.lamps = SIGNAL_LIGHTS.map(() => new THREE.InstancedMesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial(), 512));
    // the buses' stops (a post with its sign) and their passengers (heads at the windows)
    // (their shapes the file's, shared: main.js reads it before a scene opens; an empty one till then)
    this.stopPosts = new THREE.InstancedMesh(fileShape(BUS_STOP_FILE, 'Post') ?? new THREE.BufferGeometry(), mat('steel', { color: 0x8a8d90, rough: 0.4, metal: 0.6, maps: false, dirt: 0.2 }), 64);
    this.stopSigns = new THREE.InstancedMesh(fileShape(BUS_STOP_FILE, 'Sign') ?? new THREE.BufferGeometry(), mat('paint', { color: 0xd8a21a, rough: 0.5, wear: 0.15 }), 64);
    if (!this.stopPosts.geometry.attributes.position)
      loadFileShapes(BUS_STOP_FILE).then(() => {
        this.stopPosts.geometry = fileShape(BUS_STOP_FILE, 'Post') ?? this.stopPosts.geometry;
        this.stopSigns.geometry = fileShape(BUS_STOP_FILE, 'Sign') ?? this.stopSigns.geometry;
      });
    this.heads = new THREE.InstancedMesh(new THREE.SphereGeometry(0.13, 8, 6), mat('organic', { color: 0x8a6a55, rough: 0.8 }), 512);
    // the shops' roller shutters (src/world/life/riot.js city.shutters): the slatted curtain, its box over the front
    this.shutters = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1).translate(0, -0.5, 0), mat('steel', { map: slatTexture(), color: 0xb8bcc0, metal: 0.6, rough: 0.45, dirt: 0.25 }), 128);
    this.shutterBoxes = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), mat('steel', { color: 0x8a8e92, metal: 0.6, rough: 0.4, maps: false, dirt: 0.2 }), 128);
    this.poles = new THREE.InstancedMesh(new THREE.BufferGeometry(), mat('paint', { color: 0xffffff, vertexColors: true, rough: 0.5, wear: 0.2, dirt: 0.2 }), 512);
    // (their shapes from the file, the pole at its place: shared, the instances placed as they come)
    signalShapes().then((S) => {
      this.poles.geometry = S.body;
      S.lamps.forEach((g, i) => (this.lamps[i].geometry = g));
    });
    for (const m of [...this.bodyMeshes, this.beacons, this.bands, ...this.lamps, this.poles, this.stopPosts, this.stopSigns, this.heads, this.shutters, this.shutterBoxes]) {
      m.count = 0;
      m.castShadow = !this.lamps.includes(m) && m !== this.beacons;
      cullDynamic(m);
      this.group.add(m);
    }
    this.meshes = new Map(); // physics car → its mesh
    this._m = new THREE.Matrix4();
    this._q = new THREE.Quaternion();
    this._e = new THREE.Euler();
    this._s = new THREE.Vector3();
    this._p = new THREE.Vector3();
    this._c = new THREE.Color();
  }

  setWorld(world) {
    this.world = world;
    for (const m of this.meshes.values()) {
      this.group.remove(m.group);
      m.dispose?.();
    }
    this.meshes.clear();
    this.lights = null;
  }

  /** A person's look (render/crowdFigures.js figureLook): kept until his outfit (or shield) changes. */
  lookOf(o, cloth = null) {
    const key = o.outfit ?? cloth;
    let c = this.looks.get(o);
    if (!c || c.key !== key || c.shield !== !!o.shield) {
      const look = cloth ? figureLook({ outfit: o.outfit ?? { id: 'civilian', cloth }, looks: o.looks, shield: o.shield }) : figureLook(o);
      c = { key, shield: !!o.shield, look };
      this.looks.set(o, c);
    }
    return c.look;
  }

  put(mesh, k, x, y, z, yaw, sx, sy, sz) {
    this._q.setFromEuler(this._e.set(0, yaw, 0));
    this._m.compose(this._p.set(x, y, z), this._q, this._s.set(sx, sy, sz));
    mesh.setMatrixAt(k, this._m);
  }

  update(dt = 0, cam = null) {
    const city = this.world?.city;
    // (inside one of its buildings, a place of its own: only its people there, render/enemies.js)
    this.group.visible = !!city && !city.view;
    if (!city || city.view) return;
    if (cam) city.focus = [cam.x ?? cam[0], cam.y ?? cam[1], cam.z ?? cam[2]];
    const t = city.t;
    // the residents far off, out of doors
    const P = this.people;
    P.begin();
    for (const r of city.residents) {
      if (r.near || r.dead || P.n >= this.maxPeople) continue;
      posNow(city, r, t);
      if (r.inside) continue;
      const L = r.trip?.legs[r.trip.li];
      const moving = WALKS[r.anim] && !r.waiting;
      // (sitting far off as near: on his bench, not stood up on it when the camera draws back, FEAT-292)
      P.add(r.p[0], r.p[1], r.p[2], r.yaw, this.lookOf(r, r.cloth), { id: r, speed: moving ? L?.speed ?? 1.3 : 0, run: r.anim === 'run', scale: r.age === 'child' ? 0.72 : 1, seed: seedOf(r.id), pose: !L && SITS.has(r.anim) ? 'sit' : undefined });
    }
    // the city's other people far off (officers on foot, a riot's crowd: src/world/life/crowd.js)
    for (const a of city.agents ?? []) {
      if (a.near || a.inCar || a.gone || P.n >= this.maxPeople) continue;
      const down = a.dead || a.downed || a.anim === 'downed';
      const moving = WALKS[a.act?.anim ?? a.anim];
      P.add(a.p[0], a.p[1], a.p[2], a.yaw, this.lookOf(a), { id: a, speed: moving ? a.speed ?? 1.4 : 0, run: a.anim === 'run', down, seed: seedOf(a.id) });
    }
    P.end(this.world.time ?? t);
    people.count(this.countAs, LEVEL.CROWD, P.n); // (the city's far people, counted with everyone's: render/people.js)
    // the cars
    const y0 = city.S.y;
    let c0 = 0, b = 0, bn = 0;
    for (const B of Object.values(this.bodies)) (B.n = 0), B.motion.begin();
    this.beaconMotion.begin();
    const flash = Math.floor((this.world.time ?? 0) * 3) % 2;
    const live = new Set();
    for (const c of city.cars) {
      if (c.phys) {
        live.add(c.phys);
        this.carMesh(c.phys, c, flash);
        continue;
      }
      if (c0 >= this.maxCars) break;
      const [L, W, H] = KIND[c.kind] ?? KIND.car;
      const yaw = c.yaw;
      const big = c.kind === 'bus' || c.kind === 'fire';
      // the body, on its wheels on the road
      const fam = FAMILY_OF[c.kind] ?? 'sedan';
      const B = this.bodies[fam];
      if (B.n >= B.cap) continue;
      const [L0, W0, H0] = FAMILY_SIZE[fam];
      for (const m of B.meshes) this.put(m, B.n, c.x, y0, c.z, yaw, L / L0, H / H0, W / W0);
      B.motion.put(B.n, c, c.x, y0, c.z, yaw);
      B.meshes[0].setColorAt(B.n, this._c.set(c.burning ? '#1a1612' : c.color));
      B.n++;
      c0++;
      const fx = Math.cos(yaw), fz = -Math.sin(yaw);
      const off = big ? 0 : -0.1 * L;
      // a police car's band along each side
      if (c.kind === 'police' && bn < 126) {
        const sx = Math.sin(yaw) * (W / 2 + 0.012), sz = Math.cos(yaw) * (W / 2 + 0.012);
        for (const sd of [1, -1]) this.put(this.bands, bn++, c.x + sx * sd, y0 + H * 0.5, c.z + sz * sd, yaw, L * 0.9, 0.16, 0.02);
      }
      // the light bar: on a call flashing (blue; red and blue with the siren on), dark on patrol
      if ((c.emergency && (c.state === 'drive' || c.state === 'scene') || c.kind === 'police' || c.kind === 'van') && b < 64) {
        this.put(this.beacons, b, c.x + fx * off, y0 + H + 0.07, c.z + fz * off, yaw, 1, 1, 1);
        this.beaconMotion.put(b, c, c.x + fx * off, y0 + H + 0.07, c.z + fz * off, yaw);
        const on = c.emergency && (c.state === 'drive' || c.state === 'scene');
        const col = !on ? 0x182040 : c.kind === 'fire' ? (flash ? 0xff2020 : 0xffffff) : c.siren ? (flash ? 0xff2020 : 0x2050ff) : flash ? 0x2050ff : 0x0a1030;
        this.beacons.setColorAt(b, this._c.set(col));
        b++;
      }
    }
    for (const B of Object.values(this.bodies)) {
      for (const m of B.meshes) m.count = B.n;
      B.motion.end(B.n);
    }
    this.beacons.count = b;
    this.beaconMotion.end(b);
    this.bands.count = bn;
    // the passengers in the buses: their heads at the windows, in seats along each side
    let hn = 0;
    for (const c of city.cars) {
      const n = c.riders?.size ?? 0;
      if (!n || c.phys) continue;
      const [L, W, H] = KIND.bus;
      const fx = Math.cos(c.yaw), fz = -Math.sin(c.yaw), sx = Math.sin(c.yaw), sz = Math.cos(c.yaw);
      for (let k = 0; k < Math.min(n, 36) && hn < 512; k++) {
        const along = -L / 2 + 2 + Math.floor(k / 2) * 0.55, side = (k % 2 ? 1 : -1) * W * 0.28;
        this.put(this.heads, hn++, c.x + fx * along + sx * side, y0 + 0.25 + H - 1.05, c.z + fz * along + sz * side, 0, 1, 1, 1);
      }
    }
    this.heads.count = hn;
    // the shutters: let down over the shop fronts (forced: half up, bent out at the foot)
    let sn2 = 0;
    for (const q of city.shutters ?? []) {
      if (sn2 >= 128) break;
      const dn = shutterDown(q, t);
      const yaw = Math.atan2(q.n[0], q.n[1]);
      const x = q.door[0] + q.n[0] * 0.18, z = q.door[1] + q.n[1] * 0.18, top = y0 + SHUTTER.height;
      this.put(this.shutterBoxes, sn2, x + q.n[0] * 0.1, top + 0.2, z + q.n[1] * 0.1, yaw, SHUTTER.width + 0.3, 0.42, 0.42);
      if (dn > 0.01) {
        this._q.setFromEuler(this._e.set(q.forced != null ? -0.35 : 0, yaw, 0, 'YXZ'));
        this._m.compose(this._p.set(x, top, z), this._q, this._s.set(SHUTTER.width, SHUTTER.height * dn, 0.05));
        this.shutters.setMatrixAt(sn2, this._m);
      } else this.put(this.shutters, sn2, x, top, z, yaw, 0, 0, 0);
      sn2++;
    }
    this.shutters.count = this.shutterBoxes.count = sn2;
    this.shutters.instanceMatrix.needsUpdate = this.shutterBoxes.instanceMatrix.needsUpdate = true;
    // the stops (once: where they are does not change)
    if (this.stopsOf !== city.busStops) {
      this.stopsOf = city.busStops;
      let sn = 0;
      for (const st of city.busStops ?? []) {
        if (sn >= 64) break;
        const yaw = Math.atan2(st.x - st.foot.x, st.z - st.foot.z);
        const px = st.foot.x + (st.x - st.foot.x) * 0.35, pz = st.foot.z + (st.z - st.foot.z) * 0.35;
        this.put(this.stopPosts, sn, px, y0, pz, yaw, 1, 1, 1);
        this.put(this.stopSigns, sn, px, y0, pz, yaw, 1, 1, 1);
        sn++;
      }
      this.stopPosts.count = this.stopSigns.count = sn;
      this.stopPosts.instanceMatrix.needsUpdate = this.stopSigns.instanceMatrix.needsUpdate = true;
    }
    for (const m of [...this.bodyMeshes, this.beacons, this.bands, this.heads]) {
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    }
    for (const [P, m] of this.meshes)
      if (!live.has(P)) {
        this.group.remove(m.group);
        m.dispose?.();
        this.meshes.delete(P);
      }
    this.trafficLights(city, t);
  }

  carMesh(P, c = null, flash = 0) {
    let m = this.meshes.get(P);
    if (!m) {
      // (its frame the plain car's, from its file: once it is read, FEAT-200; main.js reads it before a scene opens)
      if (!objectFileReady(CAR_OBJECT) || !carFamily(FAMILY_OF[c?.kind ?? 'car'] ?? 'sedan')) {
        wantObjectFile(CAR_OBJECT).catch((e) => console.warn('car file', e?.message ?? e));
        return;
      }
      m = buildCarMesh(P.params ?? {});
      m.group.rotation.order = 'YZX';
      m.body.rotation.order = 'ZXY';
      familyBody(m, c, this.famMats);
      if (c?.kind === 'police' || c?.kind === 'van') policeLivery(m, c.kind);
      this.group.add(m.group);
      this.meshes.set(P, m);
    }
    if (m.lightbar) {
      const on = c?.emergency && (c.state === 'drive' || c.state === 'scene');
      m.lightbar[0].material.color.set(on ? (flash ? 0x2050ff : 0x0a1030) : 0x182040);
      m.lightbar[1].material.color.set(on ? (flash ? (c.siren ? 0x0a1030 : 0x2050ff) : c.siren ? 0xff2020 : 0x0a1030) : 0x401818);
    }
    m.group.position.set(P.x, P.y, P.z);
    m.group.rotation.set(P.rollG ?? 0, P.yaw, P.pitchG ?? 0);
    m.body.rotation.set(P.rollS ?? 0, 0, P.pitchS ?? 0);
    // (FEAT-176: the plain car's wheels by its file's joints)
    if (m.pose) m.pose(P);
    else
      for (const wl of m.wheels ?? []) {
        wl.steer.rotation.y = wl.front ? P.steer : 0;
        wl.spin.rotation.z = -(wl.front ? P.spinF : P.spinR);
      }
  }

  trafficLights(city, t) {
    const S = city.S;
    if (!this.lights) {
      // a pole on the right of each road into a junction with lights, at its stop line
      this.lights = [];
      for (const N of S.nodes) {
        if (N.ctrl !== 'signal') continue;
        for (const e of N.edges) {
          const E = S.edges[e];
          const u = N.out.get(e); // (out of the junction; the cars come in along -u, their right is (u_z, -u_x)·-1)
          const d = N.trim.get(e) - 0.5, side = E.halfW + 0.6;
          const x = N.x + u[0] * d + u[1] * side, z = N.z + u[1] * d - u[0] * side;
          this.lights.push({ n: N.i, e, x, z, yaw: Math.atan2(u[0], u[1]) }); // (facing the cars that come in)
        }
      }
      this.lights.forEach((L, k) => {
        this.put(this.poles, k, L.x, S.y, L.z, L.yaw, 1, 1, 1);
        for (const m of this.lamps) this.put(m, k, L.x, S.y, L.z, L.yaw, 1, 1, 1);
      });
      for (const m of this.lamps) (m.count = this.lights.length), (m.instanceMatrix.needsUpdate = true);
      this.poles.count = this.lights.length;
      this.poles.instanceMatrix.needsUpdate = true;
    }
    // (the lit lamp its colour, the others dim glass)
    this.lights.forEach((L, k) => {
      const on = lightOf(S, L.n, L.e, t);
      SIGNAL_LIGHTS.forEach(([, state, colour], i) => this.lamps[i].setColorAt(k, this._c.set(colour).multiplyScalar(on === state ? 1 : 0.12)));
    });
    for (const m of this.lamps) if (m.instanceColor) m.instanceColor.needsUpdate = true;
  }
}

/** A roller shutter's slats: light and dark bands across (its colour multiplied in). */
function slatTexture() {
  if (typeof document === 'undefined') return null;
  const cv = document.createElement('canvas');
  cv.width = 16;
  cv.height = 128;
  const g = cv.getContext('2d');
  for (let y = 0; y < 128; y += 4) {
    g.fillStyle = '#e8e8e8';
    g.fillRect(0, y, 16, 3);
    g.fillStyle = '#7a7a7a';
    g.fillRect(0, y + 3, 16, 1);
  }
  const tx = new THREE.CanvasTexture(cv);
  tx.colorSpace = THREE.SRGBColorSpace;
  tx.wrapT = THREE.RepeatWrapping;
  tx.repeat.set(1, 6);
  return tx;
}

/**
 * The car under the world's dynamics drawn with the same shaped body as the traffic round it
 * (render/carBodies.js: its family's paint, glass and detail, at its kind's size) instead of the
 * car model's boxes (rig/vehicleMeshes.js): a moving car looked boxier than the parked ones. Its
 * body sways on its springs as before; the family's wheels go with it (the model's are hidden).
 */
export function familyBody(m, c, mats) {
  const kind = c?.kind ?? 'car';
  const fam = FAMILY_OF[kind] ?? 'sedan';
  const G = carFamily(fam);
  const [L, W, H] = KIND[kind] ?? KIND.car;
  const [L0, W0, H0] = FAMILY_SIZE[fam];
  for (const o of m.body.children) o.visible = false;
  for (const wl of m.wheels ?? []) wl.steer.visible = false;
  const paint = mats.paint.clone();
  paint.vertexColors = true;
  paint.color.set(c?.burning ? '#1a1612' : c?.color ?? m.params?.bodyColor ?? '#808080');
  const fb = new THREE.Group();
  fb.name = 'city:car body';
  for (const [g, mat] of [[G.paint, paint], [G.glass, mats.glass], [G.detail, mats.detail]]) {
    const mesh = new THREE.Mesh(g, mat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    fb.add(mesh);
  }
  fb.scale.set(L / L0, H / H0, W / W0);
  m.body.add(fb);
  m.familyBody = fb;
  return fb;
}

/** A police car's livery on the car's own mesh (rig/vehicleMeshes.js): a blue band along each side, a light bar on the roof. */
function policeLivery(m, kind) {
  const [L, H, W] = m.dims;
  const band = mat('paint', { color: 0x1d4fb8, rough: 0.45 });
  if (kind === 'police') for (const s of [1, -1]) {
    const b = new THREE.Mesh(new THREE.BoxGeometry(L * 0.94, 0.14, 0.02), band);
    b.position.set(0, 0.62, s * (W / 2 + 0.03));
    m.body.add(b);
  }
  const bar = [0, 1].map((k) => {
    const q = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.1, 0.5), new THREE.MeshBasicMaterial({ color: 0x182040 }));
    q.position.set(-0.1 * L, H + 0.05, (k ? -1 : 1) * 0.27);
    m.body.add(q);
    return q;
  });
  m.lightbar = bar;
}
