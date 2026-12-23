import * as THREE from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';

/**
 * The shard you hold out round a corner (player/walk.js stepLean: Z / X with a shard picked up, sim/
 * glassHurt.js pickShard), drawn as a real mirror: the scene drawn again from your eye mirrored in
 * the shard's plane (three's Reflector, as the placed mirrors of render/surveil.js), so what you see
 * in it is what is round the corner from where the shard is, your head still in cover.
 *
 * It hangs off the camera (the camera's frame: x right, y up, the view along −z) at arm's length
 * out to the side you lean to, a little low, tilted so that a ray from your eye to it goes on along
 * your view past the corner: its normal halfway between the way back to your eye and the way ahead
 * (n ∝ f − d, d the unit way from the eye to it, f ahead). An irregular sliver of float glass the
 * size of the one you picked up, its edges catching the light.
 *
 * With the view's reflections (render/reflections.js, PLAN3 EQ) it is one of their surfaces: held at
 * your face it is always the biggest on the screen and takes the planar budget first, its texels by
 * its size there and the tier; without them (node) a Reflector of its own at `res`.
 *
 *   const S = new ShardMirror(camera, reflections?)
 *   S.update(out, size, res)   out: m to the side (0: put away); size: the shard's (m); res: texels a side (without reflections)
 *   S.dispose()
 */
// (at arm's length, ~0.8 m: out to the side and ahead, so it is in your view, low)
export const SHARD_HOLD = { down: 0.12, ahead: 0.6, out: 0.55, min: 0.12 };

/** The shard's outline: a sliver of broken float glass about `size` across (its plane: x, y). Seeded. */
export function shardShape(size, seed = 1) {
  let s = seed * 9301 + 49297;
  const rnd = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
  const n = 6;
  const pts = [];
  for (let k = 0; k < n; k++) {
    const a = (k / n) * Math.PI * 2 + (rnd() - 0.5) * 0.6;
    // (longer one way: a shard is seldom round)
    const r = (size / 2) * (0.6 + 0.5 * rnd()) * (k % 3 === 0 ? 1.25 : 1);
    pts.push(new THREE.Vector2(Math.cos(a) * r * 0.75, Math.sin(a) * r));
  }
  return pts;
}

/** The mirror's normal (the camera's frame) for a shard at p: a ray from the eye (0) to it goes on along f (default ahead, −z). */
export function shardNormal(p, f = [0, 0, -1]) {
  const l = Math.hypot(p[0], p[1], p[2]) || 1;
  const n = [f[0] - p[0] / l, f[1] - p[1] / l, f[2] - p[2] / l];
  const m = Math.hypot(n[0], n[1], n[2]) || 1;
  return [n[0] / m, n[1] / m, n[2] / m];
}

export class ShardMirror {
  constructor(camera, reflections = null) {
    this.camera = camera;
    this.reflections = reflections;
    this.surface = null;
    this.group = new THREE.Group();
    this.group.name = 'shardMirror';
    this.group.visible = false;
    camera.add(this.group);
    this.key = '';
    this.mirror = null;
    this.edge = null;
  }

  build(size, res) {
    this.drop();
    const shape = new THREE.Shape(shardShape(size, Math.round(size * 1000)));
    const geo = new THREE.ShapeGeometry(shape);
    // (glass: a slightly green-grey silvering of the scene, the Fresnel's own; its texels the tier's)
    if (this.reflections) {
      this.mirror = new THREE.Group();
      this.mirror.name = 'shardMirror:glass';
      this.surface = this.reflections.add({ root: this.mirror, geometry: geo, w: size, h: size, tint: 0xb9c4c0, max: 'planar', prio: 8, kind: 'shard' });
    } else {
      this.mirror = new Reflector(geo, { textureWidth: res, textureHeight: res, color: 0xb9c4c0, clipBias: 0.002, multisample: 0 });
      this.mirror.name = 'shardMirror:glass';
    }
    // (its broken edge: a thin pale-green rim, the glass seen edge-on)
    const ring = new THREE.Shape(shardShape(size * 1.06, Math.round(size * 1000)));
    ring.holes.push(new THREE.Path(shardShape(size, Math.round(size * 1000))));
    this.edge = new THREE.Mesh(new THREE.ShapeGeometry(ring), new THREE.MeshStandardMaterial({ color: 0x9fc2b4, roughness: 0.15, metalness: 0, transparent: true, opacity: 0.85, side: THREE.DoubleSide }));
    this.edge.position.z = -0.001;
    this.group.add(this.mirror, this.edge);
    this.key = this.reflections ? `${size}` : `${size}:${res}`;
  }

  /** Held out `out` m to the side (signed: + right), or put away (|out| small). */
  update(out, size = 0.08, res = 256) {
    const show = Math.abs(out) > SHARD_HOLD.min;
    this.group.visible = show;
    if (!show) return false;
    if (this.key !== (this.reflections ? `${size}` : `${size}:${res}`)) this.build(size, res);
    const p = [out, -SHARD_HOLD.down, -SHARD_HOLD.ahead];
    const n = shardNormal(p);
    this.group.position.set(p[0], p[1], p[2]);
    this.group.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(n[0], n[1], n[2]));
    return true;
  }

  drop() {
    if (this.surface) {
      this.reflections.remove(this.surface);
      this.surface.geometry.dispose();
      this.group.remove(this.mirror);
      this.surface = null;
    } else if (this.mirror) {
      this.group.remove(this.mirror);
      this.mirror.dispose?.();
      this.mirror.geometry.dispose();
    }
    if (this.edge) {
      this.group.remove(this.edge);
      this.edge.geometry.dispose();
      this.edge.material.dispose();
    }
    this.mirror = this.edge = null;
    this.key = '';
  }

  dispose() {
    this.drop();
    this.camera.remove(this.group);
  }
}
