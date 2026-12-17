import * as THREE from 'three';
import { RigPointLight } from '../render/lightRig.js';
import { mat } from '../render/materials.js';
import { drawsFrom, objectModel } from '../render/objectFiles.js';
import { rigOf } from './rigFiles.js';

/** The tank's rig (public/examples/rigs/tank.rig.json): its object, the turret, the gun and its recoil, the paint, the muzzle. */
const RIG = rigOf('tank');
const JOINTS = RIG.joints;
export const TANK_OBJECT = RIG.object;
drawsFrom(TANK_OBJECT);

/**
 * A main battle tank's mesh (PLAN2 I, sim/tankDynamics.js; after the Leopard 2's class and
 * proportions, an original model, no markings), drawn from its library object (FEAT-200: public/library/
 * objects/vehicles/military/tank): the hull with its sloped glacis and rear deck, the armoured side skirts, seven
 * road wheels a side between the rear sprocket and the front idler, return rollers, the turret with its
 * wedge-shaped front armour, the bustle, the sights and smoke dischargers, the 120 mm gun with its
 * thermal sleeve and fume extractor, the mantlet; the file's pivots turn the turret, the gun and the wheels.
 * The track is drawn here: shoes that run round its loop as the track moves (near; the file's Tracks piece,
 * still, at its farther levels of detail). The car's frame: x forward, y up, z right.
 *   m.animate(c, time): the turret round, the gun up, its recoil, the tracks and the wheels running.
 *
 * The simulation steps the turret and the gun at their drives' rates (sim/tankDynamics.js: 40°/s, 4°/s)
 * but only every step (0.2 s on a coarse range: 8° at a time); drawn, they go on towards the stepped
 * angle at those same rates frame by frame, so they turn, never jump. Each shot (c.td.fired) runs the
 * barrel back 0.55 m and out again over ~0.4 s, its flash at the muzzle for a few frames (on the
 * screen's clock: a 0.2 s step would hide both). Throws when the file is not read yet (main.js reads it).
 */
const TRACK = { y0: 0.08, top: 1.1, rear: -3.35, front: 3.2, rS: 0.38, rI: 0.33, wheels: 7, rW: 0.35, wheelY: 0.43, shoe: 0.16, gauge: 2.95, width: 0.635 };

export function buildTankMesh(p = {}) {
  const color = p.bodyColor ?? RIG.paint?.color ?? '#5b6142';
  const tint = RIG.paint && color !== RIG.paint.color ? { kind: RIG.paint.kind, from: RIG.paint.color, to: color } : null;
  const model = objectModel(TANK_OBJECT, { tint });
  if (!model) throw new Error(`buildTankMesh: ${TANK_OBJECT}'s files are not read yet`);
  const group = new THREE.Group();
  const body = model.group; // (the hull: on its suspension: render/cars.js tilts it)
  group.add(body);
  // the running gear on the ground, not on the springs: the wheels, the return rollers, the track
  const wheels = [];
  for (const n of model.nodes.values()) {
    const m = /^(Roadwheel|Sprocket|Idler)([LR])/.exec(n.name);
    if (!m) continue;
    group.add(n);
    wheels.push({ g: n, side: m[2] === 'L' ? -1 : 1, r: m[1] === 'Sprocket' ? TRACK.rS : m[1] === 'Idler' ? TRACK.rI : TRACK.rW });
  }
  const still = model.pieces.get('Tracks');
  for (const name of ['Tracks', 'Running gear']) if (model.pieces.has(name)) group.add(model.pieces.get(name));
  const turret = model.nodes.get('turret'), gun = model.nodes.get('gun');
  // the barrel on its recoil slide, in the gun
  const recoil = new THREE.Group();
  gun.add(recoil);
  recoil.add(model.pieces.get('Gun'));
  const dark = mat(RIG.shoes.kind, RIG.shoes.draw);
  const paint = model.materials.find((m) => m.userData.matSrc?.kind === 'paint') ?? null;
  // the tracks: shoes along their loop (run round as the track moves)
  const loop = trackLoop();
  const nShoe = Math.round(loop.L / TRACK.shoe);
  const shoeGeo = new THREE.BoxGeometry(TRACK.shoe * 0.92, 0.07, TRACK.width);
  const shoes = new THREE.InstancedMesh(shoeGeo, dark, nShoe * 2);
  shoes.castShadow = shoes.receiveShadow = true;
  group.add(shoes);
  // a flash at the muzzle when it fires
  const flash = new THREE.Mesh(new THREE.SphereGeometry(0.5, 12, 8), new THREE.MeshBasicMaterial({ color: 0xffc070, transparent: true, opacity: 0, depthWrite: false }));
  flash.position.set(...RIG.anchors.muzzle);
  recoil.add(flash);
  // (a stand-in: the light rig lights it, in the world and on the editor's stage; no light added to the scene)
  const flashLight = new RigPointLight(0xffa050, 0, 30, 2);
  flashLight.position.copy(flash.position);
  recoil.add(flashLight);

  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), sc = new THREE.Vector3(1, 1, 1);
  // (what is drawn: the turret's and the gun's angles, the shot's run back and flash, on the screen's clock)
  const shown = { turret: null, el: null, fired: null, shotAt: -1e9, last: null, lodT: -Infinity };
  const TRAVERSE = JOINTS.turret.rate, ELEVATE = JOINTS.gun.rate;
  const tank = {
    group, body, turret, gun, recoil, shoes, wheels: [], doors: [], paint, model,
    dims: [7.7, 2.6, 3.7],
    animate(c, time) {
      const T = c.td ?? {};
      const now = (globalThis.performance?.now?.() ?? Date.now()) / 1000;
      const fdt = shown.last == null ? 0 : Math.min(0.25, Math.max(0, now - shown.last));
      shown.last = now;
      // (its level of detail, twice a second: near, the shoes run round; farther, the file's track, still)
      if (Math.abs(now - shown.lodT) > 0.5) {
        shown.lodT = now;
        const lv = c.x == null ? model.level : model.lodAt(c.x, c.y ?? 0, c.z);
        shoes.visible = lv === 0;
        if (still) still.visible = lv !== 0;
      }
      const yaw = T.turret ?? 0, el = T.gunEl ?? 0;
      if (shown.turret == null || fdt === 0) (shown.turret = yaw), (shown.el = el);
      else {
        // (on towards the stepped angle at the drive's rate; a little over it, so it keeps up between steps)
        let e = Math.atan2(Math.sin(yaw - shown.turret), Math.cos(yaw - shown.turret));
        if (Math.abs(e) > 0.6) shown.turret = yaw; // (set, not turned: the editor, a reset)
        else shown.turret += Math.max(-TRAVERSE * 1.15 * fdt, Math.min(TRAVERSE * 1.15 * fdt, e));
        shown.el += Math.max(-ELEVATE * 1.15 * fdt, Math.min(ELEVATE * 1.15 * fdt, el - shown.el));
      }
      turret.rotation.y = shown.turret;
      gun.rotation.z = shown.el;
      // a shot: the barrel back on its recoil and out again, the flash at the muzzle
      if (shown.fired == null) shown.fired = T.fired ?? 0;
      if ((T.fired ?? 0) !== shown.fired) {
        shown.fired = T.fired ?? 0;
        shown.shotAt = now;
        // (laid when it fired: the drawn angles onto the gun's)
        shown.turret = yaw;
        shown.el = el;
      }
      const ts = now - shown.shotAt;
      const back = ts < 0.06 ? ts / 0.06 : Math.max(0, 1 - (ts - 0.06) / 0.4);
      recoil.position.x = JOINTS.recoil.travel * back * (2 - back);
      const fl = ts < 0.12 ? 1 - ts / 0.12 : 0;
      flash.material.opacity = fl;
      flash.visible = fl > 0;
      flash.scale.set(0.8 + 2.4 * fl, 0.6 + fl, 0.6 + fl);
      flashLight.intensity = fl * 60;
      // the wheels turn with their track; the shoes run round
      for (const wl of wheels) wl.g.rotation.z = -(T.track?.[wl.side < 0 ? 0 : 1] ?? 0) / wl.r;
      if (!shoes.visible) return;
      let n = 0;
      for (const [si, s] of [[0, -1], [1, 1]]) {
        const off = (((T.track?.[si] ?? 0) % loop.L) + loop.L) % loop.L;
        for (let k = 0; k < nShoe; k++) {
          const P = loop.at((k * TRACK.shoe + off) % loop.L);
          v.set(P.x, P.y, s * (TRACK.gauge / 2));
          q.setFromAxisAngle(Z, P.a);
          m4.compose(v, q, sc);
          shoes.setMatrixAt(n++, m4);
        }
      }
      shoes.instanceMatrix.needsUpdate = true;
    },
    dispose() {
      model.dispose();
      shoeGeo.dispose();
      flash.geometry.dispose();
      flash.material.dispose();
    },
  };
  tank.trackWheels = wheels; // (its own: render/cars.js turns a car's wheels by tank.wheels, none here)
  if (still) still.visible = false;
  tank.animate({ td: {} }, 0); // (the shoes laid before its first frame)
  return tank;
}
const Z = new THREE.Vector3(0, 0, 1);

/**
 * The track's loop in the side view (x along, y up): the bottom run on the ground under the road
 * wheels, up round the sprocket at the back, the top run over the return rollers, down round the
 * idler at the front. at(s): the point s m along it and the shoe's angle there.
 */
function trackLoop() {
  const segs = [];
  const add = (a, b) => segs.push({ a, b, L: Math.hypot(b[0] - a[0], b[1] - a[1]) });
  const yb = TRACK.y0, yt = TRACK.top;
  const sx = TRACK.rear, ix = TRACK.front, sy = 0.75, iy = 0.72;
  // (round the sprocket and the idler: arcs as short straight steps)
  const arc = (cx, cy, r, a0, a1, n = 8) => {
    let prev = [cx + Math.cos(a0) * r, cy + Math.sin(a0) * r];
    for (let k = 1; k <= n; k++) {
      const a = a0 + ((a1 - a0) * k) / n;
      const p = [cx + Math.cos(a) * r, cy + Math.sin(a) * r];
      add(prev, p);
      prev = p;
    }
  };
  add([ix - 0.5, yb], [sx + 0.5, yb]); // the bottom run, front to back (the track moving back under it)
  add([sx + 0.5, yb], [sx, sy - TRACK.rS - 0.04]);
  arc(sx, sy, TRACK.rS + 0.04, -Math.PI / 2, -Math.PI * 1.5);
  add([sx, sy + TRACK.rS + 0.04], [ix, yt]);
  arc(ix, iy, TRACK.rI + 0.04, Math.PI / 2, -Math.PI / 2);
  add([ix, iy - TRACK.rI - 0.04], [ix - 0.5, yb]);
  const L = segs.reduce((s, q) => s + q.L, 0);
  return {
    L,
    at(s) {
      let t = ((s % L) + L) % L;
      for (const q of segs) {
        if (t <= q.L) {
          const u = q.L ? t / q.L : 0;
          return { x: q.a[0] + (q.b[0] - q.a[0]) * u, y: q.a[1] + (q.b[1] - q.a[1]) * u, a: Math.atan2(q.b[1] - q.a[1], q.b[0] - q.a[0]) };
        }
        t -= q.L;
      }
      return { x: segs[0].a[0], y: segs[0].a[1], a: 0 };
    },
  };
}
