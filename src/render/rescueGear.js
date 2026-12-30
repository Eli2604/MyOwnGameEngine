import * as THREE from 'three';
import { mat } from './materials.js';
import { fileShapeAt, fileShapesReady, drawsShapesFrom } from './fileShapes.js';
import { RESCUE, bedLow } from '../sim/rescueGear.js';
import { agentPos } from '../world/life/crowd.js';
import { hoseSpray } from '../world/life/fireCrew.js';

/**
 * The rescue gear drawn (FEAT-467, WP-RESCUEGEAR): the ambulances' stretchers (world.city.ambulances, J.st: carried
 * between the two paramedics, set down by the hurt, on the van's floor; world/life/ambulance.js) as the library's
 * props/rescue/stretcher (made by scripts/bakeRescueGear.mjs), and the fire crews' hoses where they are not a line of the
 * line simulation (world.city.fireCrews, J.path: laid on the ground far from the focus, and while it is laid; near and
 * charged it is a world line that render/ropes.js draws).
 *
 * Detail by distance from the eye (src/files/rules/rescueGear.json lod; no Graphics switch): a stretcher within lod.near
 * m its close level (object.glb: its straps and legs too), within lod.far its far level (lod1.glb), further none; a
 * hose's plain path within lod.hoseFar; the water's drops (hoseSprays, for render/spray.js) within lod.water.
 *
 *   const R = new RescueGear(parent); R.update(world, eye)   (each frame; eye [x, y, z]: the world's frame)
 *   hoseSprays(world, eye)   the fire crews' water as render/spray.js draws it
 */
export const RESCUE_FILES = { stretcher: 'props/rescue/stretcher' };
drawsShapesFrom(Object.values(RESCUE_FILES));

const LOD = RESCUE.lod, LOOKS = RESCUE.stretcher.looks;
const small = (name) => /\(small\)$/.test(name);
/** A stretcher's rung d m from the eye: 0 close (every piece, level 0), 1 far (level 1), 2 none. */
export const stretcherRung = (d) => (d < LOD.near ? 0 : d < LOD.far ? 1 : 2);
const pieceNames = () => Object.keys(LOOKS).filter((k) => k !== '_');

/** The fire crews' water within lod.water m of the eye (render/spray.js's sprays: { agent: 'hose', nozzle, target }). */
export function hoseSprays(world, eye) {
  const city = world?.city;
  const out = [];
  for (const J of city?.fireCrews ?? []) {
    const s = hoseSpray(city, J);
    if (!s) continue;
    if (eye && Math.hypot(s.nozzle[0] - eye[0], s.nozzle[1] - eye[1], s.nozzle[2] - eye[2]) > LOD.water) continue;
    out.push(s);
  }
  return out;
}

export class RescueGear {
  constructor(parent) {
    this.group = new THREE.Group();
    this.group.name = 'rescueGear';
    parent.add(this.group);
    this.mats = Object.fromEntries(pieceNames().map((k) => [k, mat(LOOKS[k].kind, { color: LOOKS[k].color })]));
    this.hoseMat = mat('canvas', { color: RESCUE.hose.kind.color });
    this.stretchers = []; // { group, rung: [Group, Group] }
    this.hoses = new Map(); // job → { mesh, key }
  }

  /** A stretcher's two levels, each its pieces (the small ones at the close level only). */
  makeStretcher() {
    const group = new THREE.Group();
    const rung = [0, 1].map((lv) => {
      const g = new THREE.Group();
      for (const name of pieceNames()) {
        if (lv > 0 && small(name)) continue;
        const geo = fileShapeAt(RESCUE_FILES.stretcher, name, lv);
        if (!geo) continue;
        const m = new THREE.Mesh(geo, this.mats[name]);
        m.castShadow = true;
        m.receiveShadow = true;
        g.add(m);
      }
      group.add(g);
      return g;
    });
    this.group.add(group);
    return { group, rung };
  }

  update(world, eye = null) {
    const city = world?.city;
    if (!city?.S) {
      this.group.visible = false;
      return;
    }
    this.group.visible = true;
    // the stretchers (its files read first)
    const sts = (city.ambulances ?? []).map((J) => J.st).filter(Boolean);
    if (sts.length && fileShapesReady(RESCUE_FILES.stretcher)) {
      while (this.stretchers.length < sts.length) this.stretchers.push(this.makeStretcher());
    }
    const vy = city.view?.yaw ?? 0;
    this.stretchers.forEach((S, i) => {
      const st = sts[i];
      if (!st) {
        S.group.visible = false;
        return;
      }
      // (its canvas at st.h: the object's own stands on its legs)
      const p = agentPos(city, [st.p[0], city.S.y + st.h - bedLow(), st.p[1]]);
      const d = eye ? Math.hypot(p[0] - eye[0], p[1] - eye[1], p[2] - eye[2]) : 0;
      const r = stretcherRung(d);
      S.group.visible = r < 2;
      S.rung[0].visible = r === 0;
      S.rung[1].visible = r === 1;
      S.group.position.set(p[0], p[1], p[2]);
      S.group.rotation.y = st.yaw + vy;
    });
    // the hoses' plain paths (not a line of the world's: far, or while being laid)
    const live = new Set();
    for (const J of city.fireCrews ?? []) {
      if (J.net || !(J.path?.length >= 2)) continue;
      const pts = J.path.map((q) => agentPos(city, q));
      // (by its nearest of its ends and middle)
      if (eye && Math.min(...[pts[0], pts[pts.length >> 1], pts.at(-1)].map((m) => Math.hypot(m[0] - eye[0], m[1] - eye[1], m[2] - eye[2]))) > LOD.hoseFar) continue;
      live.add(J);
      const key = `${pts.length}|${pts.at(-1).map((v) => v.toFixed(2)).join(',')}`;
      let H = this.hoses.get(J);
      if (H?.key === key) continue;
      const curve = new THREE.CurvePath();
      for (let k = 1; k < pts.length; k++) curve.add(new THREE.LineCurve3(new THREE.Vector3(...pts[k - 1]), new THREE.Vector3(...pts[k])));
      const geo = new THREE.TubeGeometry(curve, Math.max(2, (pts.length - 1) * 2), RESCUE.hose.kind.d / 2, 5, false);
      if (H) {
        H.mesh.geometry.dispose();
        H.mesh.geometry = geo;
        H.key = key;
      } else {
        const mesh = new THREE.Mesh(geo, this.hoseMat);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        mesh.name = 'rescueGear.hose';
        this.group.add(mesh);
        this.hoses.set(J, (H = { mesh, key }));
      }
    }
    for (const [J, H] of this.hoses) {
      if (live.has(J)) continue;
      this.group.remove(H.mesh);
      H.mesh.geometry.dispose();
      this.hoses.delete(J);
    }
  }

  dispose() {
    for (const [, H] of this.hoses) H.mesh.geometry.dispose();
    this.hoses.clear();
    this.group.clear();
    this.stretchers = [];
  }
}
