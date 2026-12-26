import * as THREE from 'three';
import { normalizeProps } from './carryProps.js';

/**
 * An agent carrying objects of the 📦 Objects library (objects/carryProps.js says what and how): each
 * drawn from its library mesh on a socket of his figure as the kit is (a group on the bone: the right
 * or left hand, the chest for the back and the shoulder, the hips for the belt), at its offset and
 * turn. On the chest it follows his back as it bends with the kit (operator/kitFollow.js moves all
 * the chest carries). The grip is laid over the clip each frame after the pose (carryPose, from
 * operator/rig.js update): two hands, the object held before his chest and each hand on its side
 * (its own x: turn it to hold it another way); over the shoulder, the object on the right shoulder
 * and the hand on its front end (a two-bone reach of the arm).
 *
 *   await carryOn(fig, props, { load })   (load(id) → a promise of the object's model: the world's
 *                                          render/importedModels.js loadImportedModel by default)
 *   carryPose(fig)                         the hands on what they hold (after the pose)
 *   carriedOf(fig)                         the groups on him
 */
/** Where each socket hangs the object by default (its bone's frame), before the prop's own offset. */
export const SOCKET = {
  // (the palm: where it was before the wrist moved back to a man's 8 cm behind the knuckles, FEAT-284 WP-HANDS3; human.rig.json attach handR, handL)
  handR: { bone: 'handR', at: [0.0138, -0.0866, 0.0296] },
  handL: { bone: 'handL', at: [0.0248, -0.082, 0.0328] },
  back: { bone: 'chest', at: [0, 0.02, -0.2] },
  belt: { bone: 'hips', at: [-0.2, -0.05, 0] },
  // (in two hands: before his chest; over the shoulder: on the chest, at the right shoulder)
  two: { bone: 'chest', at: [0, -0.24, 0.27] },
  shoulder: { bone: 'chest', at: [-0.15, 0.24, -0.04] },
};

const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _t = new THREE.Vector3(), _p = new THREE.Vector3();
const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _q3 = new THREE.Quaternion();

/** The groups he carries. */
export const carriedOf = (fig) => fig?.carried ?? [];

/** The socket a carried object hangs on: { bone (the figure's), at (its default place) }. */
export function socketOf(fig, p) {
  const S = p.grip === 'shoulder' ? SOCKET.shoulder : p.grip === 'two' ? SOCKET.two : SOCKET[p.at] ?? SOCKET.handR;
  return { bone: fig.bones?.[S.bone] ?? null, at: S.at };
}

/**
 * (where the hands go on an object, in its holder's frame: the ends of its long axis (over the
 * shoulder: the hand on the front one) and its two sides along its own x (two hands))
 */
function grips(holder, model) {
  // (its box in the holder's frame: the figure's matrices brought up to date first)
  holder.updateWorldMatrix(true, true);
  const box = new THREE.Box3().setFromObject(model);
  if (box.isEmpty()) return null;
  box.applyMatrix4(holder.matrixWorld.clone().invert());
  const c = box.getCenter(new THREE.Vector3()), s = box.getSize(new THREE.Vector3());
  const k = s.x >= s.y && s.x >= s.z ? 'x' : s.y >= s.z ? 'y' : 'z';
  const a = c.clone(), b = c.clone();
  a[k] -= 0.35 * s[k];
  b[k] += 0.35 * s[k];
  const l = c.clone(), r = c.clone();
  l.x += 0.46 * s.x;
  r.x -= 0.46 * s.x;
  return { ends: [a, b], sides: [l, r] };
}

/** A holder's place on its socket: the socket's default, the prop's offset, its turn and scale. */
export function placeHolder(holder, p, at) {
  holder.position.set(at[0] + p.offset[0], at[1] + p.offset[1], at[2] + p.offset[2]);
  holder.rotation.set((p.rot[0] * Math.PI) / 180, (p.rot[1] * Math.PI) / 180, (p.rot[2] * Math.PI) / 180);
  holder.scale.setScalar(p.scale);
}

/** What he carried taken off. */
export function carryOff(fig) {
  for (const h of carriedOf(fig)) h.parent?.remove(h);
  fig.carried = [];
}

/**
 * Objects put on him as props says (what was on him first taken off). Each is drawn when its model has
 * loaded (a missing one is left off). → a promise of the groups.
 */
export async function carryOn(fig, props0, { load = null } = {}) {
  const props = normalizeProps(props0) ?? [];
  carryOff(fig);
  fig.carryOf = props0 ?? null;
  const token = (fig.carryToken = (fig.carryToken ?? 0) + 1);
  if (!props.length || !fig.bones) return [];
  load ??= (id) => import('../render/importedModels.js').then((M) => M.loadImportedModel(id));
  const out = [];
  for (const p of props) {
    const { bone, at } = socketOf(fig, p);
    if (!bone) continue;
    const holder = new THREE.Group();
    holder.name = `carry:${p.name || p.object}`;
    holder.userData.carry = p;
    placeHolder(holder, p, at);
    bone.add(holder);
    out.push(holder);
  }
  fig.carried = out;
  await Promise.all(
    out.map(async (holder) => {
      const p = holder.userData.carry;
      const model = await Promise.resolve(load(p.object)).catch(() => null);
      if (!model || fig.carryToken !== token) return;
      const m = model.clone(true);
      m.traverse((o) => {
        if (o.isMesh) o.castShadow = o.receiveShadow = true;
      });
      holder.add(m);
      Object.assign(holder.userData, grips(holder, m));
    }),
  );
  return fig.carryToken === token ? out : [];
}

/** (a bone turned in the world from direction u to v) */
function turnWorld(bone, u, v) {
  if (u.lengthSq() < 1e-12 || v.lengthSq() < 1e-12) return;
  _q.setFromUnitVectors(u.normalize(), v.normalize());
  bone.getWorldQuaternion(_q2);
  bone.parent.getWorldQuaternion(_q3);
  bone.quaternion.copy(_q3.invert().multiply(_q.multiply(_q2)));
  bone.updateMatrixWorld(true);
}
/** Two bones (upper arm, forearm) so the hand reaches T, the elbow towards pole (world). */
export function reach(upper, fore, hand, T, pole) {
  const S = upper.getWorldPosition(new THREE.Vector3()), E = fore.getWorldPosition(new THREE.Vector3()), W = hand.getWorldPosition(new THREE.Vector3());
  const a = S.distanceTo(E), b = E.distanceTo(W);
  const d0 = _t.copy(T).sub(S);
  const d = Math.max(1e-4, Math.min(a + b - 1e-4, d0.length()));
  const dir = d0.normalize();
  const cosA = Math.max(-1, Math.min(1, (a * a + d * d - b * b) / (2 * a * d)));
  const side = _p.copy(pole).addScaledVector(dir, -pole.dot(dir));
  if (side.lengthSq() < 1e-8) side.set(0, -1, 0);
  side.normalize();
  const E1 = S.clone().addScaledVector(dir, a * cosA).addScaledVector(side, a * Math.sqrt(1 - cosA * cosA));
  turnWorld(upper, E.clone().sub(S), E1.sub(S));
  const W1 = hand.getWorldPosition(_a), E2 = fore.getWorldPosition(_b);
  turnWorld(fore, W1.sub(E2), _c.copy(T).sub(E2));
}

/** (an arm's hand to a world point, the elbow out and down; the Rig's objects on the bench too: rig/benchPropsStage.js) */
export function armTo(fig, s, T) {
  const B = fig.bones, g = fig.group;
  const up = B['upperArm' + s], fo = B['foreArm' + s], ha = B['hand' + s];
  if (!up || !fo || !ha) return;
  const pole = new THREE.Vector3(s === 'L' ? 0.8 : -0.8, -0.6, -0.2).transformDirection(g.matrixWorld);
  reach(up, fo, ha, T, pole);
}

/** The weapon bone (the rifle, the carbine on it) put on his back, slung (the figure's assets: operator/rig.js slung2Pos). */
export function slingWeapon(fig) {
  const W = fig.bones?.weapon, A = fig.A;
  if (!W || !A?.slung2Pos || fig.loadout === 'unarmed') return false;
  W.position.copy(A.slung2Pos);
  W.quaternion.copy(A.slung2Q);
  W.updateMatrixWorld(true);
  return true;
}

/**
 * The grips laid over his pose (after it is final: operator/rig.js update): for each object held in two
 * hands, each hand on its side (the left on the side towards his left); over the shoulder, the right
 * hand on its front end.
 */
export function carryPose(fig) {
  const C = fig.carried;
  if (!C?.length || !fig.bones) return;
  const g = fig.group;
  // (both hands on a load, or one on it over the shoulder: the long gun slung on his back first, where
  // it rides when the carbine is in his hands; it stayed where the clip held it and the load went through it)
  if (C.some((h) => h.parent && (h.userData.carry?.grip === 'two' || h.userData.carry?.grip === 'shoulder'))) slingWeapon(fig);
  for (const h of C) {
    const p = h.userData.carry;
    if (!h.parent || p.grip === 'one' || !h.userData.ends) continue;
    h.updateMatrixWorld(true);
    if (p.grip === 'two') {
      const [l, r] = h.userData.sides;
      const wl = h.localToWorld(_a.copy(l)).clone(), wr = h.localToWorld(_b.copy(r)).clone();
      const left = new THREE.Vector3(1, 0, 0).transformDirection(g.matrixWorld);
      const [L, R] = wl.dot(left) >= wr.dot(left) ? [wl, wr] : [wr, wl];
      armTo(fig, 'L', L);
      armTo(fig, 'R', R);
    } else {
      // (over the shoulder: the right hand on the end before him)
      const [a, b] = h.userData.ends;
      const w0 = h.localToWorld(_a.copy(a)).clone(), w1 = h.localToWorld(_b.copy(b)).clone();
      const fwd = new THREE.Vector3(0, 0, 1).transformDirection(g.matrixWorld);
      armTo(fig, 'R', w0.dot(fwd) > w1.dot(fwd) ? w0 : w1);
    }
  }
}
