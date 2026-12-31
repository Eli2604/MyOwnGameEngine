/**
 * A beast killed in play going limp (WP-BEASTLIMP, AAA-23): its drawn body handed over from its death clip to its
 * ragdoll (physics/ragdoll.js, from its rig file: public/examples/rigs/<species>.rig.json, WP-RAGDOLL5), as a man's
 * is when he dies (operator/ragdoll.js FigureRagdoll, render/enemies.js: drawn only, the sim keeps its own record).
 *
 *  - The hand-over: a beast that dies while it is drawn plays its death clip's first frames (rules clipDelay s,
 *    upright: render/animals.js), then its ragdoll is built from the pose its bones are in at that moment and moving
 *    as the hit pushed it (a.killHit, sim/fear.js hurtAnimal: where the blow came from and its damage); one hit hard
 *    (hardHit) goes limp at once, from the pose it was in alive.
 *  - Its bones follow the ragdoll's bodies: each of its figure's bones (or a parted figure's parts: the cat's) carried
 *    by the ragdoll bone the rules' map gives it, held as it was to that body at the hand-over (so there is no pop,
 *    and the rig file's rest and the figure's need not agree to the millimetre); the big cats, the rabbit and the
 *    squirrel (WP-RAGDOLL6: rigs/tiger, leopard, lion, rabbit, squirrel .rig.json) are carried by the parted map as
 *    the house cat is, a big cat's rig at its species' shoulder, the small ones' in metres; the bones the map leaves out (the
 *    jaw, the ears, the hooves, the tail's tip) keep their pose against their parent.
 *  - Come to rest it is frozen: its bones held where they lie, its bodies dropped from the physics world.
 *  - No more than the rules' max limp at once (a death clip waiting for its hand-over counts): the next keeps its
 *    death clip (laid on its side, as before), and so does one beyond range, one with no rig file (or no ragdoll in
 *    it), a body of the library (render/fittedBeast.js) and one dead when its scene began.
 *  - A working dog (WP-DOGLIMP: render/dogs.js, not in world.animals) goes limp the same way, on the dog's ragdoll
 *    (animals.rig.json dog) at its breed's withers × its size, its parts carried as a cat's (the parted map), and
 *    under the same cap: the dogs' renderer shares the animals' BeastLimp (DogRenderer.shareLimp). It has no death
 *    clip of its own (its species entry's clipDelay 0): limp at once from the pose it was in alive; its blow kept by
 *    sim/dogs.js hurtDog (d.killHit).
 *
 *   const L = new BeastLimp()        (render/animals.js AnimalRenderer: one per world)
 *   L.setWorld(world)                its physics world on the world's voxels (or { collider } given)
 *   L.built(F, species)              a figure just built: its rest frames kept (before it is first posed); a dog's: 'dog'
 *   L.of(F, a, d, dt) → null | 'clip' | 'limp' | 'frozen'      each frame, before it is posed (null: as it was)
 *   L.step(dt)                       after them all: the ragdolls stepped, the bones set, the still ones frozen
 *   L.drop(F)                        its figure gone
 *
 * Numbers: src/files/rules/beastLimp.json.
 */
import * as THREE from 'three';
import RULES from '../files/rules/beastLimp.json' with { type: 'json' };
import { PhysicsWorld, VoxelGridCollider } from '../physics/index.js';
import { createRagdoll, rigRagdoll } from '../physics/ragdoll.js';
import { SPECIES } from '../files/creatures.js';
import { BREEDS } from '../files/creatures.js';

export const BEAST_LIMP = RULES;

const _m = new THREE.Matrix4(), _n = new THREE.Matrix4(), _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _s = new THREE.Vector3();
const ONE = new THREE.Vector3(1, 1, 1);

/**
 * A beast's ragdoll spec (physics/ragdoll.js rigRagdoll, cached) for its species at its size; null: it keeps its death clip.
 * A dog's (species 'dog'): its breed's (library/models/dog.json BREEDS) withers × its size against the rig's (the entry's withers).
 */
export function limpSpecOf(species, size = 1, rules = RULES, breed = null) {
  const S = rules.species?.[species];
  if (!S?.rig) return null;
  const [file, id] = String(S.rig).split('#');
  // (a parted figure's rig is at its own shoulder: a cat drawn at its species' shoulder × its size; a dog at its breed's withers × its size)
  const k = S.shoulder ? ((SPECIES[species]?.shoulder ?? S.shoulder) * size) / S.shoulder : S.withers ? (((BREEDS[breed] ?? BREEDS.shepherd)?.withers ?? S.withers) * size) / S.withers : size;
  try {
    return rigRagdoll(file, { id: id || null, k: Math.round(k * 100) / 100 });
  } catch {
    return null;
  }
}

/** A path of the rules' map on a figure ('b.hips', 'legs.LF.top', 'tail.0') → its Object3D, or null. */
function objectAt(F, path) {
  let o = F;
  for (const k of path.split('.')) o = o?.[k];
  return o?.isObject3D ? o : null;
}
/** The rules' map for a figure: skinned (render/beasts.js) or parted (the cat's); null for any other. */
const mapOf = (F, rules) => (F.beast && F.b ? rules.maps?.skinned : F.legs && F.body ? rules.maps?.parted : null) ?? null;
const depth = (o) => {
  let n = 0;
  for (let p = o.parent; p; p = p.parent) n++;
  return n;
};

export class BeastLimp {
  constructor({ rules = RULES, collider = null } = {}) {
    this.rules = rules;
    this.collider = collider;
    this.world = null;
    this.figs = new Set();
    this.active = 0;
    if (collider) this.setWorld(null);
  }
  /** Its physics world: on the scene's voxels and its ground (as the dead men's, render/enemies.js), or the collider given. */
  setWorld(world) {
    for (const F of [...this.figs]) this.drop(F);
    const collider = this.collider ?? (world?.mat ? VoxelGridCollider.fromWorld(world, { floors: true }) : new VoxelGridCollider({ h: 0.25, nx: 1, ny: 1, nz: 1, solid: () => false }));
    this.world = new PhysicsWorld({ collider, substeps: this.rules.physics?.substeps ?? 3 });
    this.of$ = world;
  }
  /** Limp ones now (a death clip waiting for its hand-over counts). */
  get count() {
    return this.active;
  }
  /** A figure just built, in its rest pose: each mapped bone's rest frame against its root kept. */
  built(F, species = F.species) {
    const map = mapOf(F, this.rules);
    if (!map || F.fitted || !this.rules.species?.[species]) return;
    F.root.updateMatrixWorld(true);
    const inv = _m.copy(F.root.matrixWorld).invert();
    const rest = new Map();
    for (const paths of Object.values(map))
      for (const path of paths) {
        const o = objectAt(F, path);
        if (o) rest.set(o, inv.clone().multiply(o.matrixWorld));
      }
    F.limpRest = rest;
  }
  /**
   * Its state this frame, before it is posed: null (alive, or dead the old way: its death clip on its side),
   * 'clip' (its death clip's first frames, upright), 'limp' (its bones the ragdoll's: not posed), 'frozen' (held).
   */
  of(F, a, d = 0, dt = 0) {
    const R = this.rules;
    // (its kind in the rules: a beast's species; a dog's figure says it is one, F.limpAs 'dog')
    const sp = F.limpAs ?? a.species ?? F.species;
    if (!a.dead) {
      F.limpSeen = true;
      if (F.limp) this.drop(F);
      return null;
    }
    let L = F.limp;
    if (!L) {
      const spec = R.on && F.limpSeen && F.limpRest && d <= (R.range ?? Infinity) && this.active < (R.max ?? 4) ? limpSpecOf(sp, a.size ?? 1, R, a.breed) : null;
      if (!spec || !this.world) {
        F.limp = { mode: 'old' };
        return null;
      }
      L = F.limp = { mode: 'clip', t: 0, spec, a, delay: R.species?.[sp]?.clipDelay ?? R.clipDelay ?? 0 };
      this.active++;
      this.figs.add(F);
      // (hit hard, or no death clip of its own (a dog's): at once, from the pose it was in alive)
      if ((a.killHit?.dmg ?? 0) >= (R.hardHit ?? Infinity) || !(L.delay > 0)) this.handOver(F, L);
      else return 'clip';
    }
    if (L.mode === 'old') return null;
    if (L.mode === 'clip') {
      L.t += dt;
      if (L.t >= L.delay) this.handOver(F, L);
      else return 'clip';
    }
    return L.mode;
  }
  /** The ragdoll built from the pose its bones are in now, pushed by the hit; its bones held to its bodies. */
  handOver(F, L) {
    const R = this.rules, spec = L.spec, a = L.a;
    const root = F.root;
    root.updateMatrixWorld(true);
    const map = mapOf(F, R);
    const k = root.scale.x || 1;
    // each ragdoll bone: the objects it carries, the first the one it is read from; D = its now × its rest⁻¹
    const D = new Map();
    const driven = [];
    for (const [bone, paths] of Object.entries(map)) {
      if (!spec.rest[bone]) continue; // (a bone its ragdoll has not: the elephant's trunk on a deer)
      for (const path of paths) {
        const o = objectAt(F, path);
        const rest = o && F.limpRest.get(o);
        if (!rest) continue;
        if (!D.has(bone)) D.set(bone, o.matrixWorld.clone().multiply(_n.copy(rest).invert()));
        driven.push({ o, bone });
      }
    }
    const parentOf = Object.fromEntries(spec.parts.map((p) => [p.bone, spec.parts.find((q) => q.name === p.parent)?.bone ?? null]));
    const Dof = (bone) => {
      for (let b = bone; b; b = parentOf[b]) if (D.has(b)) return D.get(b);
      return D.values().next().value ?? root.matrixWorld;
    };
    const frames = new Map();
    const pose = (bone) => {
      let f = frames.get(bone);
      if (f) return f;
      const M = Dof(bone);
      const r = spec.rest[bone] ?? [0, 0, 0];
      M.decompose(_p, _q, _s);
      const p = new THREE.Vector3(r[0] / k, r[1] / k, r[2] / k).applyMatrix4(M);
      f = { position: p.toArray(), quaternion: [_q.x, _q.y, _q.z, _q.w] };
      frames.set(bone, f);
      return f;
    };
    // (pushed: the hit's way along the ground, else towards its left; its upper parts nudged so it goes over)
    const H = a.killHit;
    const at = a.p ?? root.position.toArray();
    let dir = null;
    if (H?.from) {
      const dx = at[0] - H.from[0], dz = at[2] - H.from[2], l = Math.hypot(dx, dz);
      if (l > 1e-6) dir = [dx / l, 0, dz / l];
    }
    if (!dir) {
      const s = new THREE.Vector3(1, 0, 0).applyQuaternion(root.getWorldQuaternion(_q));
      dir = [s.x, 0, s.z];
    }
    const tall = Math.max(...Object.values(spec.rest).map((r) => r[1])) || 1;
    const nudge = R.nudge ?? 0;
    const rd = createRagdoll(this.world, spec, {
      pose,
      velocity: (bone) => ((spec.rest[bone]?.[1] ?? 0) > (R.top ?? 0.6) * tall ? [dir[0] * nudge, 0, dir[2] * nudge] : [0, 0, 0]),
    });
    if (H) {
      const K = R.kick ?? {};
      const dv = Math.min(K.max ?? 3, (H.dmg ?? 0) * (K.perDmg ?? 0));
      const J = dv * spec.mass * (K.share ?? 0.35);
      const up = K.up ?? 0;
      if (J > 0) rd.applyImpulse(K.bone ?? 'chest', [dir[0] * J, up * J, dir[2] * J]);
    }
    // its bones held to the bodies as they are now (the bodies' frames as posed: an unstuck one carries them out with it)
    for (const e of driven) {
      const f = pose(e.bone);
      _n.compose(_p.fromArray(f.position), _q.fromArray(f.quaternion), ONE).invert();
      e.O = _n.clone().multiply(e.o.matrixWorld);
      e.depth = depth(e.o);
    }
    driven.sort((x, y) => x.depth - y.depth);
    Object.assign(L, { mode: 'limp', t: 0, still: 0, rd, driven });
  }
  /** Its bones from its ragdoll's bodies (alpha: between the last two fixed steps). */
  apply(F, L, alpha) {
    const B = L.rd.bones(alpha);
    F.root.updateMatrixWorld(true);
    for (const e of L.driven) {
      const f = B.get(e.bone);
      if (!f) continue;
      _m.compose(_p.fromArray(f.position), _q.fromArray(f.quaternion), ONE).multiply(e.O);
      _n.copy(e.o.parent.matrixWorld).invert().multiply(_m);
      _n.decompose(e.o.position, e.o.quaternion, e.o.scale);
      e.o.updateMatrixWorld(true);
    }
  }
  /** Every frame after the figures: the ragdolls stepped, the bones set; the ones come to rest frozen, their bodies dropped. */
  step(dt) {
    if (!this.world || !this.figs.size) return;
    const S = this.rules.settle ?? {};
    let limp = false;
    for (const F of this.figs) if (F.limp?.mode === 'limp') limp = true;
    if (!limp) return;
    this.world.step(dt);
    for (const F of [...this.figs]) {
      const L = F.limp;
      if (L?.mode !== 'limp') continue;
      L.t += dt;
      L.still = L.rd.atRest() || L.rd.maxSpeed() < (S.speed ?? 0.12) ? L.still + dt : 0;
      if (L.still >= (S.time ?? 0.6) || L.t >= (S.maxAge ?? 8)) {
        this.apply(F, L, 1);
        this.freeze(F, L);
      } else this.apply(F, L);
    }
  }
  /** Held where it lies: its bodies dropped. */
  freeze(F, L) {
    L.rd.remove();
    L.rd = null;
    L.driven = null;
    L.mode = 'frozen';
    this.active--;
    this.figs.delete(F);
  }
  /** Its figure gone (or alive again): its ragdoll dropped. */
  drop(F) {
    const L = F.limp;
    if (!L) return;
    if (L.rd) L.rd.remove();
    if (L.mode === 'clip' || L.mode === 'limp') this.active--;
    this.figs.delete(F);
    F.limp = null;
  }
}
