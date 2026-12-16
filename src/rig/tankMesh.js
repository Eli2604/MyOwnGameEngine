import * as THREE from 'three';
import { RigPointLight } from '../render/lightRig.js';
import { mat } from '../render/materials.js';
import { rigOf } from './rigFiles.js';

/** The turret, the gun and its recoil: the rig file's joints (public/examples/rigs/tank.rig.json). */
const JOINTS = rigOf('tank').joints;

/**
 * A main battle tank's mesh (PLAN2 I, sim/tankDynamics.js; after the Leopard 2's class and
 * proportions, an original model, no markings): the hull with its sloped glacis and rear deck,
 * the armoured side skirts, seven road wheels a side between the rear sprocket and the front idler,
 * return rollers, the track (shoes that run round as the track moves), the turret with its
 * wedge-shaped front armour, the bustle, the sights and smoke dischargers, the 120 mm gun with its
 * thermal sleeve and fume extractor, the mantlet. The car's frame: x forward, y up, z right.
 *   m.animate(c, time): the turret round, the gun up, its recoil, the tracks and the wheels running.
 *
 * The turret (on its ring) and the gun (on its trunnions, in its mantlet, its barrel on its recoil
 * slide) are their own groups. The simulation steps the turret and the gun at their drives' rates
 * (sim/tankDynamics.js: 40°/s, 4°/s) but only every step (0.2 s on a coarse range: 8° at a time);
 * drawn, they go on towards the stepped angle at those same rates frame by frame, so they turn,
 * never jump. Each shot (c.td.fired) runs the barrel back 0.55 m and out again over ~0.4 s, its
 * flash at the muzzle for a few frames (on the screen's clock: a 0.2 s step would hide both).
 */
const TRACK = { y0: 0.08, top: 1.1, rear: -3.35, front: 3.2, rS: 0.38, rI: 0.33, wheels: 7, rW: 0.35, wheelY: 0.43, shoe: 0.16, gauge: 2.95, width: 0.635 };

export function buildTankMesh(p = {}) {
  const group = new THREE.Group();
  const body = new THREE.Group(); // (the hull: on its suspension: render/cars.js tilts it)
  group.add(body);
  const paint = mat('paint', { color: new THREE.Color(p.bodyColor ?? '#5b6142'), rough: 0.75, dirt: 0.4, wear: 0.3 });
  const dark = mat('gunmetal', { color: 0x2b2c27, rough: 0.85, dirt: 0.5 });
  const steel = mat('iron', { color: 0x3a3c36, rough: 0.6, dirt: 0.4, wear: 0.3 });
  const glass = mat('glass', { color: 0x223040, rough: 0.1, opacity: 1, transparent: false });
  const box = (w, h, d, mat, x, y, z, parent = body) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    m.castShadow = m.receiveShadow = true;
    parent.add(m);
    return m;
  };
  // the hull: its side profile (glacis down to the nose, the rear deck) across its width
  const prof = new THREE.Shape();
  prof.moveTo(-3.85, 0.55);
  prof.lineTo(-3.85, 1.55);
  prof.lineTo(-3.6, 1.78);
  prof.lineTo(2.55, 1.78);
  prof.lineTo(3.85, 1.32);
  prof.lineTo(3.85, 0.95);
  prof.lineTo(3.35, 0.55);
  prof.lineTo(-3.85, 0.55);
  const hullGeo = new THREE.ExtrudeGeometry(prof, { depth: 2.4, bevelEnabled: false });
  hullGeo.translate(0, 0, -1.2);
  const hull = new THREE.Mesh(hullGeo, paint);
  hull.castShadow = hull.receiveShadow = true;
  body.add(hull);
  // the track guards over the tracks and the armoured skirts down their sides
  for (const s of [-1, 1]) {
    box(7.6, 0.06, 0.72, paint, -0.1, 1.5, s * 1.5);
    box(6.9, 0.62, 0.05, paint, -0.2, 1.17, s * 1.86);
    // the heavier front skirt plates
    box(1.6, 0.66, 0.08, paint, 2.6, 1.16, s * 1.88);
  }
  // the driver's hatch and periscopes on the glacis; the engine deck's grilles at the back
  box(0.7, 0.05, 0.6, steel, 2.3, 1.8, -0.55);
  box(1.8, 0.04, 1.9, dark, -2.7, 1.8, 0);
  // the running gear: wheels, sprockets, idlers, return rollers, both sides
  const wheelGeo = new THREE.CylinderGeometry(TRACK.rW, TRACK.rW, 0.24, 18);
  wheelGeo.rotateX(Math.PI / 2);
  const hubGeo = new THREE.CylinderGeometry(0.14, 0.14, 0.27, 10);
  hubGeo.rotateX(Math.PI / 2);
  const wheels = [];
  const spacing = (TRACK.front - TRACK.rear - 1.2) / (TRACK.wheels - 1);
  for (const s of [-1, 1]) {
    for (let k = 0; k < TRACK.wheels; k++) {
      const wg = new THREE.Group();
      wg.position.set(TRACK.rear + 0.6 + spacing * k, TRACK.wheelY, s * (TRACK.gauge / 2));
      const wm = new THREE.Mesh(wheelGeo, dark);
      const hub = new THREE.Mesh(hubGeo, steel);
      wg.add(wm, hub);
      wm.castShadow = true;
      group.add(wg);
      wheels.push({ g: wg, side: s, r: TRACK.rW });
    }
    // the sprocket (rear, toothed: a hub with teeth) and the idler (front)
    const sp = new THREE.Group();
    sp.position.set(TRACK.rear, 0.75, s * (TRACK.gauge / 2));
    const spr = new THREE.Mesh(new THREE.CylinderGeometry(TRACK.rS, TRACK.rS, 0.28, 12), steel);
    spr.rotation.x = Math.PI / 2;
    sp.add(spr);
    for (let t = 0; t < 12; t++) {
      const tooth = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.1, 0.3), steel);
      const a = (t / 12) * Math.PI * 2;
      tooth.position.set(Math.cos(a) * (TRACK.rS + 0.03), Math.sin(a) * (TRACK.rS + 0.03), 0);
      tooth.rotation.z = a;
      sp.add(tooth);
    }
    group.add(sp);
    wheels.push({ g: sp, side: s, r: TRACK.rS });
    const id = new THREE.Group();
    id.position.set(TRACK.front, 0.72, s * (TRACK.gauge / 2));
    const idm = new THREE.Mesh(new THREE.CylinderGeometry(TRACK.rI, TRACK.rI, 0.24, 14), dark);
    idm.rotation.x = Math.PI / 2;
    id.add(idm);
    group.add(id);
    wheels.push({ g: id, side: s, r: TRACK.rI });
    for (const x of [-1.6, 0, 1.6]) box(0.18, 0.18, 0.2, dark, x, TRACK.top - 0.12, s * (TRACK.gauge / 2), group);
  }
  // the tracks: shoes along their loop (render: run round as the track moves)
  const loop = trackLoop();
  const nShoe = Math.round(loop.L / TRACK.shoe);
  const shoes = new THREE.InstancedMesh(new THREE.BoxGeometry(TRACK.shoe * 0.92, 0.07, TRACK.width), dark, nShoe * 2);
  shoes.castShadow = shoes.receiveShadow = true;
  group.add(shoes);
  // the turret: on its ring behind the middle; its wedge armour at the front, its bustle at the back
  const turret = new THREE.Group();
  turret.position.set(...JOINTS.turret.pivot);
  body.add(turret);
  const top = new THREE.Shape();
  top.moveTo(-2.1, -1.55);
  top.lineTo(0.9, -1.7);
  top.lineTo(2.2, -0.55);
  top.lineTo(2.2, 0.55);
  top.lineTo(0.9, 1.7);
  top.lineTo(-2.1, 1.55);
  top.lineTo(-2.1, -1.55);
  const tGeo = new THREE.ExtrudeGeometry(top, { depth: 0.78, bevelEnabled: true, bevelSize: 0.04, bevelThickness: 0.04, bevelSegments: 1 });
  tGeo.rotateX(-Math.PI / 2);
  tGeo.translate(0, 0.02, 0);
  const tBody = new THREE.Mesh(tGeo, paint);
  tBody.castShadow = tBody.receiveShadow = true;
  turret.add(tBody);
  // the gunner's sight box, the commander's panoramic periscope, hatches, smoke dischargers, a stowage basket
  box(0.45, 0.32, 0.4, paint, 1.0, 0.95, 0.7, turret);
  box(0.12, 0.08, 0.3, glass, 1.24, 0.98, 0.7, turret);
  const peri = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.18, 0.42, 12), paint);
  peri.position.set(-0.5, 1.05, -0.65);
  turret.add(peri);
  box(0.2, 0.16, 0.24, glass, -0.38, 1.18, -0.65, turret);
  for (const s of [-1, 1]) {
    for (let k = 0; k < 4; k++) {
      const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.3, 8), steel);
      tube.rotation.z = Math.PI / 2 - 0.5;
      tube.position.set(-0.3 - k * 0.12, 0.7, s * 1.62);
      turret.add(tube);
    }
  }
  box(0.9, 0.35, 2.9, dark, -2.4, 0.45, 0, turret);
  // the gun: its mantlet, the barrel with its thermal sleeve, the fume extractor, the muzzle
  const gun = new THREE.Group();
  gun.position.set(...JOINTS.gun.pivot);
  turret.add(gun);
  const recoil = new THREE.Group();
  gun.add(recoil);
  box(0.6, 0.55, 0.8, paint, 0.2, 0, 0, recoil);
  const barrel = (r0, r1, len, x, mat = steel) => {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r1, r0, len, 16), mat);
    m.rotation.z = -Math.PI / 2;
    m.position.set(x + len / 2, 0, 0);
    m.castShadow = true;
    recoil.add(m);
    return m;
  };
  barrel(0.13, 0.12, 2.2, 0.4, paint); // the thermal sleeve
  barrel(0.16, 0.16, 0.7, 2.6, paint); // the fume extractor
  barrel(0.1, 0.095, 2.3, 3.3, paint);
  barrel(0.11, 0.11, 0.12, 5.55, steel); // the muzzle reference
  // a flash at the muzzle when it fires
  const flash = new THREE.Mesh(new THREE.SphereGeometry(0.5, 12, 8), new THREE.MeshBasicMaterial({ color: 0xffc070, transparent: true, opacity: 0, depthWrite: false }));
  flash.position.set(6.1, 0, 0);
  recoil.add(flash);
  // (a stand-in: the light rig lights it, in the world and on the editor's stage; no light added to the scene)
  const flashLight = new RigPointLight(0xffa050, 0, 30, 2);
  flashLight.position.copy(flash.position);
  recoil.add(flashLight);

  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), sc = new THREE.Vector3(1, 1, 1);
  // (what is drawn: the turret's and the gun's angles, the shot's run back and flash, on the screen's clock)
  const shown = { turret: null, el: null, fired: null, shotAt: -1e9, last: null };
  const TRAVERSE = JOINTS.turret.rate, ELEVATE = JOINTS.gun.rate;
  const tank = {
    group, body, turret, gun, recoil, shoes, wheels: [], doors: [], paint,
    dims: [7.7, 2.6, 3.7],
    animate(c, time) {
      const T = c.td ?? {};
      const now = (globalThis.performance?.now?.() ?? Date.now()) / 1000;
      const fdt = shown.last == null ? 0 : Math.min(0.25, Math.max(0, now - shown.last));
      shown.last = now;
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
      flash.scale.set(0.8 + 2.4 * fl, 0.6 + fl, 0.6 + fl);
      flashLight.intensity = fl * 60;
      // the wheels turn with their track; the shoes run round
      for (const wl of wheels) wl.g.rotation.z = -(T.track?.[wl.side < 0 ? 0 : 1] ?? 0) / wl.r;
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
      group.traverse((o) => {
        o.geometry?.dispose();
      });
    },
  };
  tank.trackWheels = wheels; // (its own: render/cars.js turns a car's wheels by tank.wheels, none here)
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
