import * as THREE from 'three';
import { objectModel, wantObjectFile } from './objectFiles.js';

/**
 * A blowpipe's darts drawn (FEAT-240; sim/darts.js flies them): the library's dart (kit/weapons/blowdart: a needle
 * 14 cm from its fluff tail at the origin to its tip up +y), a copy of its file's model each (its materials the
 * library's, shared), its tip along the dart's heading:
 *
 *   in flight   w.darts: the tip at d.p, along d.v
 *   stuck       w.dartsDone: in the ground or a wall (d.stuck, along d.dir) or in a man (d.hit: his feet + d.hit.off,
 *               so it goes with him; 'player': where the player is), its tip DART_SINK into it
 *
 *   new DartRenderer(scene)   update(world)   (render/markers.js MarkerRenderer keeps one with its projectiles)
 *   dartFrame(d, world, out)  where one is drawn: { at (its tail, the model's origin), dir } or null (pure, for tests)
 */
export const DART_OBJECT = 'kit/weapons/blowdart';
/** The dart's length (m, its file's: tail to tip) and how far its tip sinks into what it hit. */
export const DART_LEN = 0.14, DART_SINK = 0.03;
const MAX = 32;

const UP = new THREE.Vector3(0, 1, 0);

/** Where dart d is drawn: { at: its tail (the model's origin), dir: its heading (unit) }, or null (nowhere to draw it). */
export function dartFrame(d, world = null, out = { at: [0, 0, 0], dir: [0, 0, 1] }) {
  let tip, v;
  if (!d.gone) (tip = d.p), (v = d.v);
  else if (d.hit) {
    const who = d.hit.who === 'player' ? world?.playerDart ?? null : d.hit.who;
    const base = who?.p ?? null;
    tip = base && d.hit.off ? [base[0] + d.hit.off[0], base[1] + d.hit.off[1], base[2] + d.hit.off[2]] : d.hit.at;
    v = d.dir ?? d.v;
  } else if (d.stuck) (tip = d.stuck), (v = d.dir ?? d.v);
  else return null;
  if (!tip || !v) return null;
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  const u = [v[0] / l, v[1] / l, v[2] / l];
  const back = d.gone ? DART_LEN - DART_SINK : DART_LEN;
  out.at[0] = tip[0] - u[0] * back;
  out.at[1] = tip[1] - u[1] * back;
  out.at[2] = tip[2] - u[2] * back;
  out.dir[0] = u[0];
  out.dir[1] = u[1];
  out.dir[2] = u[2];
  return out;
}

export class DartRenderer {
  constructor(scene) {
    this.group = new THREE.Group();
    this.group.name = 'darts';
    scene.add(this.group);
    this.pool = [];
    this.ready = !!objectModel(DART_OBJECT);
    if (!this.ready)
      wantObjectFile(DART_OBJECT)
        .then(() => (this.ready = true))
        .catch((e) => console.warn('dart file', e?.message ?? e));
    this.F = { at: [0, 0, 0], dir: [0, 0, 1] };
    this.v = new THREE.Vector3();
  }
  /** A copy of the dart (its file's model), made when first needed. */
  one(i) {
    if (this.pool[i]) return this.pool[i];
    const M = objectModel(DART_OBJECT, { shadows: false });
    if (!M) return null;
    this.group.add(M.group);
    return (this.pool[i] = M.group);
  }
  update(world) {
    let n = 0;
    if (this.ready && world) {
      for (const L of [world.darts, world.dartsDone])
        for (const d of L ?? []) {
          if (n >= MAX) break;
          const F = dartFrame(d, world, this.F);
          if (!F) continue;
          const g = this.one(n);
          if (!g) break;
          g.visible = true;
          g.position.set(F.at[0], F.at[1], F.at[2]);
          g.quaternion.setFromUnitVectors(UP, this.v.set(F.dir[0], F.dir[1], F.dir[2]));
          n++;
        }
    }
    for (let i = n; i < this.pool.length; i++) if (this.pool[i]) this.pool[i].visible = false;
    this.count = n;
  }
}
