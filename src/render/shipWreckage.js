import * as THREE from 'three';
import { cullDynamic } from './culling.js';
import { mat } from './materials.js';

/**
 * A ship's damage piece by piece drawn (PLAN3 DG; the simulation: src/vehicles/water/shipParts.js), over
 * render/frigate.js (which already hides a lost mast's spars, yards, sails and rigging and leaves
 * its stump) and render/frigateDamage.js (shot holes, torn sails, tatters):
 *  - a mast falling (ship.mastFall): its spar, its yards and the rags of its sails, pivoting over
 *    the side about the stump's break as it goes, faster and faster, into the sea; then lying
 *    there alongside, half under, its shrouds still to her chains, until it is cut away (then it
 *    drifts astern and sinks out of sight);
 *  - a sail burning (q.burn): flames over its cloth and a column of smoke going off with the wind,
 *    a glow at its heart (the fx's own puffs and glare: render/frigateSail.js);
 *  - a line parted (ship.parted): it hangs from its upper end, streaming to leeward
 *    (dangling, used by render/frigateSail.js on the drawing's lines).
 * One group in her frame, a few meshes per fallen mast (built once when it falls): cheap.
 *
 *   driveWreckage(d, F, dt, X)   each frame (render/frigateSail.js): d her drawing, X its fx
 *   dangling(pts, wind, k)       a parted line's polyline from its rest one
 */
const WOOD = mat('wood', { color: 0x6b5238, rough: 0.85, wear: 0.3, dirt: 0.3 });
const CANVAS = mat('canvas', { color: 0xcfc4ac, rough: 0.95, side: THREE.DoubleSide, opacity: 0.92 });
const CHAR = mat('canvas', { color: 0x2a241e, rough: 1, side: THREE.DoubleSide, opacity: 0.85 });
const ROPE = new THREE.LineBasicMaterial({ color: 0x2a2018 });

/** A fallen mast's meshes, in a pivot at the stump's break (mast along +y in the pivot). */
function buildMast(d, id, f) {
  const L = d.L;
  const M = L.masts.find((m) => m.id === id);
  const stump = d.stumps?.[id]?.top ?? 9;
  const top = f.top ?? M.parts[M.parts.length - 1].b[1];
  const len = Math.max(6, top - stump);
  const pivot = new THREE.Group();
  pivot.name = `wreck:${id}`;
  pivot.position.set(M.x, stump, 0);
  const r0 = (M.radius ?? 0.45) * 0.9;
  const spar = new THREE.Mesh(new THREE.CylinderGeometry(r0 * 0.45, r0, len, 10, 1), WOOD);
  spar.position.y = len / 2;
  spar.castShadow = true;
  pivot.add(spar);
  // its yards (across it) and the rags of its sails between them
  const ys = (M.yards ?? []).map((y) => (typeof y === "string" ? L.yards[y] : y)).filter(Boolean).filter((Y) => Y.y > stump);
  const yardY = [];
  for (const Y of ys) {
    const yl = Y.length ?? 14;
    const g = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, yl, 8, 1), WOOD);
    g.rotation.x = Math.PI / 2;
    g.position.y = Y.y - stump;
    pivot.add(g);
    yardY.push([Y.y - stump, yl]);
  }
  yardY.sort((a, b) => a[0] - b[0]);
  for (let k = 1; k < yardY.length; k++) {
    const [y0, l0] = yardY[k - 1], [y1, l1] = yardY[k];
    const w = Math.min(l0, l1) * 0.8, h = y1 - y0;
    const geo = new THREE.PlaneGeometry(w, h, 6, 4);
    // (rags: its edges ragged, a hole or two)
    const P = geo.attributes.position;
    for (let i = 0; i < P.count; i++) P.setZ(i, (Math.sin(i * 12.9898) * 43758.5453 % 1) * 0.5);
    geo.computeVertexNormals();
    const s = new THREE.Mesh(geo, f.burnt ? CHAR : CANVAS);
    s.rotation.y = Math.PI / 2;
    s.position.set(0.3, (y0 + y1) / 2, 0);
    pivot.add(s);
  }
  // its shrouds to her chains: lines from its head to the rail (updated as it falls)
  const lines = new THREE.LineSegments(new THREE.BufferGeometry(), ROPE);
  lines.geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(6 * 3 * 2), 3));
  cullDynamic(lines);
  return { pivot, lines, len, stump, x: M.x, t: 0, gone: 0 };
}

const ease = (u) => u * u;

/** Each frame: the falling masts, the burning sails' flames and smoke. */
export function driveWreckage(d, F, dt, X) {
  const ship = F.ship;
  const W = (d._wreck ??= { group: null, masts: {} });
  if (!W.group) {
    W.group = new THREE.Group();
    W.group.name = 'frigate:wreckage';
    d.group.add(W.group);
  }
  // the masts going over the side, and lying alongside
  for (const [id, f] of Object.entries(ship.mastFall ?? {})) {
    let m = W.masts[id];
    if (!m) {
      m = W.masts[id] = buildMast(d, id, f);
      W.group.add(m.pivot, m.lines);
    }
    const lie = Math.PI / 2 + Math.atan2(m.stump, m.len) * 0.9;
    const u = Math.min(1, f.t / (f.dur ?? 3.2));
    // (it goes over slowly, then faster: a body toppling about its foot)
    const th = lie * ease(u);
    // (falling to her side f.side: +z port: about her fore-and-aft axis)
    m.pivot.rotation.set(-f.side * th, 0, 0);
    // cut away: it drifts astern and settles out of sight
    const Wr = (F.wreckage ?? []).find((x) => x.mast === id);
    if (Wr && !Wr.attached) {
      m.gone += dt;
      m.pivot.position.x = m.x - 1.8 * m.gone;
      m.pivot.position.y = m.stump - 0.25 * m.gone * m.gone;
      m.lines.visible = false;
      if (m.gone > 14) m.pivot.visible = false;
    }
    // its shrouds: from its head and its hounds to her chains on that side
    if (m.lines.visible) {
      const a = m.pivot.position, P = m.lines.geometry.attributes.position.array;
      const head = new THREE.Vector3(0, m.len, 0).applyEuler(m.pivot.rotation).add(a);
      const mid = new THREE.Vector3(0, m.len * 0.55, 0).applyEuler(m.pivot.rotation).add(a);
      const z = f.side * 5.4;
      const ends = [[m.x - 1.5, 6.6, z], [m.x, 6.6, z], [m.x + 1.5, 6.6, z]];
      let k = 0;
      for (const [j, e] of ends.entries()) {
        const s = j === 1 ? head : mid;
        P.set([s.x, s.y, s.z, e[0], e[1], e[2]], k);
        k += 6;
        P.set([head.x, head.y, head.z, e[0] - 3, 5.8, z * 1.04], k);
        k += 6;
      }
      m.lines.geometry.attributes.position.needsUpdate = true;
    }
  }
  // (a mast stepped again: its wreckage gone from the drawing)
  for (const id of Object.keys(W.masts)) if (!ship.mastFall?.[id]) {
    W.group.remove(W.masts[id].pivot, W.masts[id].lines);
    delete W.masts[id];
  }
  // the sails burning: flames over their cloth, the smoke away with the wind
  if (!X) return;
  const wind = ship.trueWind(12);
  for (const q of Object.values(ship.sails)) {
    if (!(q.burn > 0) || q.lost) continue;
    q._fxT = (q._fxT ?? 0) - dt;
    if (q._fxT > 0) continue;
    q._fxT = 0.07;
    const C = Object.values(q.def.corners);
    // (a point of the cloth: between two of its corners, a little up the burnt part)
    const a = C[Math.floor(Math.random() * C.length)], b = C[Math.floor(Math.random() * C.length)];
    const t = Math.random();
    const s = 0.5 + 0.5 * Math.random();
    const p = new THREE.Vector3(...ship.toWorld([(a[0] + (b[0] - a[0]) * t) * 0.5 + q.ce[0] * 0.5, (a[1] + (b[1] - a[1]) * t) * 0.5 + q.ce[1] * 0.5, (a[2] + (b[2] - a[2]) * t) * 0.5 + q.ce[2] * 0.5]));
    const size = 1.2 + 3 * q.burn * s;
    X.puffs.emit(p, 'fire', size, new THREE.Vector3(wind[0] * 0.2, 2.5 + size, wind[2] * 0.2), 0.6);
    X.puffs.emit(p.clone().add(new THREE.Vector3(0, 0.6, 0)), 'fire', size * 0.7, new THREE.Vector3(wind[0] * 0.25, 3.5, wind[2] * 0.25), 0.45);
    X.smoke(p.clone().add(new THREE.Vector3(0, size, 0)), 1.5 + 2 * q.burn, new THREE.Vector3(wind[0] * 0.4, 2.5, wind[2] * 0.4), 8 + 4 * q.burn, '#2e2a26');
    X.glare(p, 2.5 + 3 * q.burn, 0.12);
  }
}

/** A parted line (rest polyline pts, her frame) hanging from its highest point, streaming with the wind (her frame) k: how far down (0..1 of its length). */
export function dangling(pts, wind = [0, 0, 0], k = 0.4) {
  let hi = pts[0];
  for (const p of pts) if (p[1] > hi[1]) hi = p;
  let len = 0;
  for (let i = 1; i < pts.length; i++) len += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1], pts[i][2] - pts[i - 1][2]);
  const L = Math.min(len * k, Math.max(1, hi[1] - 4));
  const w = Math.hypot(wind[0], wind[2]) || 1;
  const sx = (wind[0] / w) * Math.min(0.6, w / 25), sz = (wind[2] / w) * Math.min(0.6, w / 25);
  const out = [];
  for (let j = 0; j <= 4; j++) {
    const u = j / 4;
    out.push([hi[0] + sx * L * u * u, hi[1] - L * u * (1 - 0.3 * Math.abs(sx + sz)), hi[2] + sz * L * u * u]);
  }
  return out;
}
