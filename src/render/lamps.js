import * as THREE from 'three';
import { cullDynamic } from './culling.js';
import { makeLightBeam } from './lightBeams.js';
import { RigSpotLight } from './lightRig.js';
import { mat, matUnique } from './materials.js';
import { fileModel, cachedPieceGeometry } from './fileModels.js';

/** The lamps' and alarms' looks, the same for each: made once, shared. */
let PARTS = null;
function parts() {
  return (PARTS ??= {
    bodyMat: mat('gunmetal', { color: 0x55585c, metal: 0.6, rough: 0.4, dirt: 0.15 }),
    camMat: mat('plastic', { color: 0xe4e4e0, rough: 0.5, dirt: 0.15 }),
    camLensMat: mat('glass', { color: 0x101418, metal: 0.8, rough: 0.2, transparent: false, opacity: 1 }),
    domeMat: mat('brass', { color: 0xc9a24a, rough: 0.3, dirt: 0.2 }),
  });
}

/**
 * Their shapes are their files (FEAT-200, PLAN3 GZ): the flood light's Head and Lens (props/lights/flood-light-pole, level,
 * aimed along +z), the siren's Box and Beacon (props/city/alarm-siren), the bell's Dome, Box and Beacon
 * (props/city/alarm-bell), the gate camera the security camera's Body and Lens (props/city/cctv, its body a little
 * bigger), each region at its file's head pivot. The poles and brackets are the sim's (library/models/floodLight.json,
 * library/models/alarm.json). Shared, never disposed.
 */
export const LAMP_FILES = { lamp: 'props/lights/flood-light-pole', siren: 'props/city/alarm-siren', bell: 'props/city/alarm-bell', camera: 'props/city/cctv' };
const _shapes = {};
function lampShapes(kind) {
  return (_shapes[kind] ??= fileModel(LAMP_FILES[kind]).then((M) => {
    const at = [...(M.entry.rig?.pivots?.find((p) => p.name === 'head')?.at ?? [0, 0, 0])];
    if (kind === 'camera') at[2] -= 0.12; // (the gate camera drawn about its body's middle)
    return Object.fromEntries(M.levels[0].regions.map((r) => [r.name, Object.assign(cachedPieceGeometry(M, null, { only: [r.name], at }), { userData: { shared: true } })]));
  }));
}
/** A mesh whose shape comes in with its file. */
function fileMesh(kind, region, material) {
  const m = new THREE.Mesh(new THREE.BufferGeometry(), material);
  lampShapes(kind).then((S) => S[region] && (m.geometry = S[region]));
  return m;
}

/**
 * Flood lights and alarms as seen (sim/alarms.js). The lamps: a head aimed along its beam,
 * glowing when on, its beam in the air (render/lightBeams.js: seen in fog, rain, smoke and dust,
 * soft at its rim, thin in clear air), and a small pool of real
 * spot lights given to the lit lamps nearest the eye (a fixed number, made once: a light added
 * or removed would recompile every lit shader; render/flashlights.js does the same). The lit
 * lamps beyond that pool get a cheap stand-in for their light: a pool of light on what their beam
 * falls on (where its axis meets the first solid voxel, found again every few seconds), a soft
 * disc drawn additively in the lamp's colour, its size the cone's at that distance, fainter the
 * further it falls; all of them one instanced draw (LAMPS.fakeMax). The cars' headlights by night
 * (sim/lights.js w.carBeams) are lamps too: their beams in the air, the pool's lights or the stand-in
 * pools where they fall (a few cars, LAMPS.cars). The alarms:
 * a red siren box with a beacon that turns and flashes while it sounds, a bell, or a gate camera
 * looking down its road.
 */
export const LAMPS = { pool: 6, shadows: 2, intensity: 40, decay: 1.3, fakeMax: 256, fakeEvery: 3, cars: 8, carIntensity: 0.7, beamGain: 0.09 };

/**
 * Where a lamp's beam falls: its axis marched through the world's voxels to the first solid (or its
 * range); n the face it meets (the ground's up, a wall's side), p just off that face.
 */
export function beamFall(world, L) {
  const h = world?.h ?? 0.25;
  const step = Math.max(0.1, h * 0.5);
  const R = L.range ?? 30;
  const d = L.dir;
  let px = L.p[0], py = L.p[1], pz = L.p[2];
  for (let s = step; s <= R; s += step) {
    const x = L.p[0] + d[0] * s, y = L.p[1] + d[1] * s, z = L.p[2] + d[2] * s;
    if (y < 0) return { p: [x, 0, z], n: [0, 1, 0], s, hit: true };
    const i = world?.voxelAt ? world.voxelAt(x, y, z) : -1;
    if (i >= 0 && world.mat[i]) {
      // (the face it came in through: the axis whose cell changed from the last step)
      const F = Math.floor;
      if (F(py / h) !== F(y / h) || (F(px / h) === F(x / h) && F(pz / h) === F(z / h))) return { p: [x, F(y / h) * h + (d[1] < 0 ? h : 0), z], n: [0, d[1] < 0 ? 1 : -1, 0], s, hit: true };
      if (F(px / h) !== F(x / h)) return { p: [F(x / h) * h + (d[0] < 0 ? h : 0), y, z], n: [d[0] < 0 ? 1 : -1, 0, 0], s, hit: true };
      return { p: [x, y, F(z / h) * h + (d[2] < 0 ? h : 0)], n: [0, 0, d[2] < 0 ? 1 : -1], s, hit: true };
    }
    (px = x), (py = y), (pz = z);
  }
  return { p: [L.p[0] + d[0] * R, L.p[1] + d[1] * R, L.p[2] + d[2] * R], n: [0, 1, 0], s: R, hit: false };
}
/** The stand-in pools of light: a disc on the face a beam falls on (its normal n), r its radius. */
const _up = new THREE.Vector3(0, 1, 0);
export function placePool(m, q, v, s, F, r) {
  q.setFromUnitVectors(_up, v.set(F.n?.[0] ?? 0, F.n?.[1] ?? 1, F.n?.[2] ?? 0));
  const n = F.n ?? [0, 1, 0];
  return m.compose(v.set(F.p[0] + n[0] * 0.04, F.p[1] + n[1] * 0.04, F.p[2] + n[2] * 0.04), q, s.set(r * 2, 1, r * 2));
}
/** A soft round pool of light (white in the middle, nothing at its rim). */
export function poolTexture() {
  if (typeof document === 'undefined') return null;
  const cv = document.createElement('canvas');
  cv.width = cv.height = 64;
  const g = cv.getContext('2d');
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,1)');
  gr.addColorStop(0.45, 'rgba(255,255,255,0.55)');
  gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr;
  g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(cv);
}

export class LampRenderer {
  constructor(parent) {
    this.parent = parent;
    this.group = new THREE.Group();
    parent.add(this.group);
    this.lights = [];
    this.items = [];
    this.alarmItems = [];
    // the stand-in light of the lamps beyond the pool: discs where their beams fall
    this.fakes = new THREE.InstancedMesh(
      new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ map: poolTexture(), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
      LAMPS.fakeMax,
    );
    this.fakes.count = 0;
    cullDynamic(this.fakes);
    this.fakes.renderOrder = 2;
    this.group.add(this.fakes);
    this._m = new THREE.Matrix4();
    this._q = new THREE.Quaternion();
    this._v = new THREE.Vector3();
    this._s = new THREE.Vector3();
    this._c = new THREE.Color();
  }

  /** The pool of spot lights: made the first time a world has lamps; hidden in one without. */
  pool(on) {
    if (on && !this.lights.length) this.makePool();
    for (const l of this.lights) l.visible = on;
  }

  makePool() {
    for (let i = 0; i < LAMPS.pool; i++) {
      const l = new RigSpotLight(0xffffff, 0, 30, 0.5, 0.45, LAMPS.decay);
      l.castShadow = i < LAMPS.shadows;
      if (l.castShadow) {
        l.shadow.mapSize.set(1024, 1024);
        l.shadow.camera.near = 0.3;
        l.shadow.bias = -0.0012;
      }
      this.group.add(l, l.target);
      this.lights.push(l);
    }
  }

  setWorld(world) {
    this.world = world;
    // (the last world's: their own parts let go (the lens's and beacon's glow, the beam), the shared ones kept)
    const P = parts();
    const shared = new Set(Object.values(P));
    for (const it of [...this.items, ...this.alarmItems, ...(this.carItems ?? [])]) {
      it.g.traverse((o) => {
        if (o.geometry && !o.geometry.userData.shared && o.userData.len === undefined) o.geometry.dispose(); // (a beam's cone: lightBeams.js keeps it)
        if (o.material && !shared.has(o.material)) o.material.dispose();
      });
      this.group.remove(it.g);
    }
    this.items = [];
    this.carItems = [];
    this.alarmItems = [];
    this.pool(!!world?.lamps?.length);
    for (const L of world?.lamps ?? []) {
      const g = new THREE.Group();
      g.position.set(...L.p);
      g.lookAt(L.p[0] + L.dir[0], L.p[1] + L.dir[1], L.p[2] + L.dir[2]);
      const body = fileMesh('lamp', 'Head', P.bodyMat);
      const lens = fileMesh('lamp', 'Lens', matUnique('glass', { color: 0x222222, emissive: new THREE.Color(L.colour ?? '#fff1d6'), emissiveIntensity: 0, transparent: false, opacity: 1 }));
      // (the beam in the air: its tip at the lamp, along the lamp's +z)
      const cone = this.beam(L);
      g.add(body, lens, cone);
      this.group.add(g);
      this.items.push({ L, g, lens, cone });
    }
    for (const A of world?.alarms ?? []) {
      const g = new THREE.Group();
      g.position.set(...A.p);
      g.lookAt(A.p[0] + A.face[0], A.p[1], A.p[2] + A.face[2]);
      let beacon = null;
      if (A.trigger === 'camera') {
        const cam = new THREE.Group();
        cam.rotation.x = 0.25;
        cam.scale.set(0.16 / 0.12, 0.14 / 0.11, 0.38 / 0.32);
        cam.add(fileMesh('camera', 'Body', P.camMat), fileMesh('camera', 'Lens', P.camLensMat));
        g.add(cam);
      } else {
        const kind = A.sound === 'bell' ? 'bell' : 'siren';
        const box = fileMesh(kind, 'Box', mat('paint', { color: A.sound === 'bell' ? 0xb8221a : 0x9a1712, rough: 0.6, wear: 0.15 }));
        if (A.sound === 'bell') g.add(fileMesh('bell', 'Dome', P.domeMat));
        beacon = fileMesh(kind, 'Beacon', matUnique('plastic', { color: 0x661010, emissive: 0xff2010, emissiveIntensity: 0, opacity: 0.9 }));
        g.add(box, beacon);
      }
      this.group.add(g);
      this.alarmItems.push({ A, g, beacon });
    }
  }

  /** A lamp's beam in the air (render/lightBeams.js): along +z from its tip, its cone, its reach. */
  beam(L) {
    const len = Math.min(L.range ?? 30, 30);
    const cone = makeLightBeam({ half: Math.min(1.3, L.cone ?? 0.4), color: L.colour ?? '#fff1d6', gain: LAMPS.beamGain * (L.intensity ?? 1), len });
    cone.rotation.x = Math.PI / 2; // (its +y along the lamp's +z)
    cone.scale.setScalar(len);
    return cone;
  }

  /** The cars' headlights by night (w.carBeams): a beam each, in a few groups made as they are first needed. */
  carLamps() {
    const B = (this.world?.carBeams ?? []).slice(0, LAMPS.cars);
    this.carItems ??= [];
    while (this.carItems.length < B.length) {
      const L = { p: [0, 0, 0], dir: [1, 0, 0], cone: 0.38, range: 45, colour: '#fff6e6', intensity: LAMPS.carIntensity, on: true, car: true };
      const g = new THREE.Group();
      const cone = this.beam(L);
      g.add(cone);
      this.group.add(g);
      this.carItems.push({ L, g, cone, lens: null });
    }
    const on = [];
    this.carItems.forEach((it, k) => {
      const b = B[k];
      it.g.visible = it.L.on = !!b;
      if (!b) return;
      it.L.p = b.from;
      it.L.dir = b.dir;
      it.L.range = b.range ?? 45;
      it.g.position.set(b.from[0], b.from[1], b.from[2]);
      it.g.lookAt(b.from[0] + b.dir[0], b.from[1] + b.dir[1], b.from[2] + b.dir[2]);
      on.push(it);
    });
    return on;
  }

  update(time, camera) {
    if (!this.world) return;
    // the lamps: their heads, their beams; the pool of spot lights to the nearest that are on
    const eye = camera.position;
    const lit = [];
    for (const it of this.items) {
      const on = !!it.L.on;
      it.lens.material.emissiveIntensity = on ? 3 * (it.L.intensity ?? 1) : 0;
      it.cone.visible = on;
      if (on) lit.push({ it, d: eye.distanceToSquared(it.g.position) });
    }
    // (the headlights: the pool made the first time there are any)
    for (const it of this.carLamps()) lit.push({ it, d: eye.distanceToSquared(it.g.position) });
    if (lit.length && !this.lights[0]?.visible) this.pool(true);
    lit.sort((a, b) => a.d - b.d);
    this.fakeLights(lit, time);
    this.lights.forEach((l, i) => {
      const r = lit[i];
      if (!r) {
        l.intensity = 0;
        return;
      }
      const L = r.it.L;
      l.color.set(L.colour ?? '#fff1d6');
      l.intensity = LAMPS.intensity * (L.intensity ?? 1);
      l.distance = L.range * 1.4;
      l.angle = Math.min(1.5, L.cone);
      if (l.castShadow) l.shadow.camera.far = L.range * 1.4;
      l.position.set(...L.p);
      l.target.position.set(L.p[0] + L.dir[0] * 10, L.p[1] + L.dir[1] * 10, L.p[2] + L.dir[2] * 10);
      l.target.updateMatrixWorld();
    });
    this.updateAlarms(time);
  }

  /** The lit lamps after the pool's: their stand-in pools of light, where their beams fall. */
  fakeLights(lit, time) {
    let n = 0;
    for (let i = LAMPS.pool; i < lit.length && n < LAMPS.fakeMax; i++) {
      const it = lit[i].it, L = it.L;
      if (!it.fall || time - (it.fallT ?? -1e9) > LAMPS.fakeEvery || time < it.fallT) {
        it.fall = beamFall(this.world, L);
        it.fallT = time;
      }
      const F = it.fall;
      if (!F.hit) continue;
      // (its cone's radius there; fainter the further it falls, and as the light itself is)
      const r = Math.max(0.5, Math.tan(Math.min(1.3, L.cone)) * F.s * 1.15);
      const k = Math.min(1, (L.intensity ?? 1) * 0.55 * Math.max(0, 1 - F.s / ((L.range ?? 30) * 1.4)));
      this.fakes.setMatrixAt(n, placePool(this._m, this._q, this._v, this._s, F, r));
      this.fakes.setColorAt(n, this._c.set(L.colour ?? '#fff1d6').multiplyScalar(k));
      n++;
    }
    this.fakes.count = n;
    this.fakes.visible = n > 0;
    this.fakes.instanceMatrix.needsUpdate = true;
    if (this.fakes.instanceColor) this.fakes.instanceColor.needsUpdate = true;
  }

  updateAlarms(time) {
    // the alarms: the beacon turning, flashing
    for (const it of this.alarmItems) {
      if (!it.beacon) continue;
      const on = it.A.active;
      it.beacon.material.emissiveIntensity = on ? 2 + 2 * Math.max(0, Math.sin(time * 9)) : 0;
      it.beacon.rotation.y = on ? time * 6 : 0;
    }
  }
}
