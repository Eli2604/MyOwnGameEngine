/**
 * A soldier (OperatorFigure, operator/rig.js) going limp: his skeleton handed over to a ragdoll
 * (physics/ragdoll.js) in a PhysicsWorld, from the pose his animation has him in at that moment,
 * blended from the animation to the ragdoll over `blend` seconds (no pop).
 *
 *   const r = new FigureRagdoll(figure, physicsWorld, { blend: 0.3, velocity, impulse })
 *   ... each frame, after figure.update(dt):  r.apply(dt)     (the world is stepped by its owner)
 *   r.dispose()                                                (he gets up / the scene ends)
 *
 * The ragdoll's parts drive the bones they are on (hips, spine, neck, arms, thighs, shins) in the
 * world; the bones it has no part for go limp to their rest pose against their parent (chest, head,
 * hands, feet); the rest (the weapon, the pack) keep their animation. RAGDOLLS.on switches it for
 * the game (render/enemies.js: the guards and the squads when they die).
 */
import * as THREE from 'three';
import { BONES } from './rig.js';
import { createRagdoll, rigRagdoll } from '../physics/ragdoll.js';

export const RAGDOLLS = { on: true, blend: 0.3 };

/** The human's ragdoll: his rig file's (human.rig.json ragdoll; far off, lod 'far': an arm, a leg one capsule). */
export const HUMAN_RAGDOLL = rigRagdoll('human');
export const humanRagdoll = (lod = 'near') => rigRagdoll('human', { lod });
const LIMP = new Set(['chest', 'head', 'handR', 'handL', 'footR', 'footL']);
const IDENT = new THREE.Quaternion();
const _pq = new THREE.Quaternion(), _aq = new THREE.Quaternion(), _rq = new THREE.Quaternion();
const _ap = new THREE.Vector3(), _rp = new THREE.Vector3();

/**
 * A figure's bones set from a ragdoll's (B: Map bone → { position, quaternion } in the world, the
 * rig's rest pose the identity: physics/ragdoll.js Ragdoll.bones, or the sim's own bodies:
 * sim/bodyRagdoll.js m.body.bones through simBones), blended in by w (0 the animation, 1 the
 * ragdoll); the bones it has no part for limp to their rest pose against their parent.
 */
export function applyBones(figure, B, w = 1) {
  const bones = figure.bones;
  for (const [name] of BONES) {
    const bone = bones[name];
    const r = B.get(name);
    if (!r) {
      if (LIMP.has(name)) {
        bone.quaternion.slerp(IDENT, w);
        bone.updateMatrixWorld(true);
      }
      continue;
    }
    const pq = bone.parent.getWorldQuaternion(_pq);
    const aq = bone.getWorldQuaternion(_aq);
    aq.slerp(_rq.set(r.quaternion[0], r.quaternion[1], r.quaternion[2], r.quaternion[3]), w);
    bone.quaternion.copy(pq.invert().multiply(aq));
    if (name === 'hips') {
      const ap = bone.getWorldPosition(_ap);
      ap.lerp(_rp.set(r.position[0], r.position[1], r.position[2]), w);
      bone.parent.worldToLocal(ap);
      bone.position.copy(ap);
    }
    bone.updateMatrixWorld(true);
  }
  // (his live cloth stepped on these bones, not on the clip's under them: operator/clothFigure.js ClothRig.late)
  figure.cloth?.late?.();
}
/** The sim's body bones (sim/bodyRagdoll.js m.body.bones: { bone: { p, q } }) as applyBones takes them. */
export function simBones(b) {
  const M = new Map();
  for (const [k, v] of Object.entries(b)) M.set(k, { position: v.p, quaternion: v.q });
  return M;
}

export class FigureRagdoll {
  constructor(figure, physics, { blend = RAGDOLLS.blend, velocity = null, impulse = null, lod = 'near' } = {}) {
    this.figure = figure;
    this.blend = blend;
    this.t = 0;
    figure.group.updateMatrixWorld(true);
    const pose = (name) => {
      const b = figure.bones[name];
      const p = b.getWorldPosition(new THREE.Vector3());
      const q = b.getWorldQuaternion(new THREE.Quaternion());
      return { position: p.toArray(), quaternion: [q.x, q.y, q.z, q.w] };
    };
    this.rd = createRagdoll(physics, humanRagdoll(lod), { pose, velocity });
    if (impulse) this.rd.applyImpulse(impulse.bone ?? 'spine', impulse.J, impulse.point ?? null);
  }
  get ragdoll() {
    return this.rd;
  }
  /** After the figure's animation: its bones from the ragdoll, blended in. */
  apply(dt) {
    this.t += dt;
    const w = this.blend > 0 ? Math.min(1, this.t / this.blend) : 1;
    applyBones(this.figure, this.rd.bones(), w);
  }
  dispose() {
    this.rd.remove();
  }
}
