import * as THREE from 'three';
import { BONES, REST } from '../operator/rig.js';
import { ADJ_BONES, IK_TARGETS, evalKeys } from '../operator/animAdjust.js';

/**
 * The animation editor's pieces on the Rig's stage (rig/stage.js; editor/animEditor.js):
 *
 *  - AnimGhost: the clip as it is made, a see-through ghost over the adjusted figure (before and
 *    after). His body's skinned meshes on a skeleton of its own, posed each frame from the figure's
 *    bones as the mixer left them (operator/animAdjust.js AdjustLayer.saved: before the
 *    adjustments), so it shows the same moment of the clip without a second mixer.
 *  - IKGizmos: the four ends' targets as balls on the figure (orange: in use; grey: not yet), where
 *    the IK puts them; one is dragged with a TransformControls and the drag is the end's offset.
 *  - boneAt: the bone a ray passes nearest (a click on the figure picks it in the editor).
 */
export class AnimGhost {
  constructor(fig, scene, colour = '#7cc8ff', opacity = 0.3) {
    this.fig = fig;
    this.scene = scene;
    this.group = new THREE.Group();
    this.group.matrixAutoUpdate = false;
    const bones = {};
    for (const [n, par] of BONES) {
      const b = new THREE.Bone();
      b.name = n;
      b.position.copy(REST[n]).sub(par ? REST[par] : new THREE.Vector3());
      bones[n] = b;
      if (par) bones[par].add(b);
    }
    this.bones = bones;
    this.group.add(bones.root);
    this.mat = new THREE.MeshBasicMaterial({ color: colour, transparent: true, opacity, depthWrite: false });
    const meshes = [];
    fig.parts.person.traverse((m) => {
      if (m.isSkinnedMesh && m.visible) meshes.push(m);
    });
    this.group.updateMatrixWorld(true);
    for (const m of meshes) {
      const skel = new THREE.Skeleton(m.skeleton.bones.map((b) => bones[b.name]), m.skeleton.boneInverses);
      const g = new THREE.SkinnedMesh(m.geometry, this.mat);
      g.frustumCulled = false;
      g.renderOrder = 8;
      g.bind(skel, m.bindMatrix);
      this.group.add(g);
    }
    scene.add(this.group);
    this._q = new THREE.Quaternion();
  }
  set visible(v) {
    this.group.visible = v;
  }
  get visible() {
    return this.group.visible;
  }
  /** Posed as the clip has the figure now (before his adjustments). */
  sync() {
    const f = this.fig, L = f.adjLayer;
    for (const [n] of BONES) {
      this.bones[n].position.copy(f.bones[n].position);
      this.bones[n].quaternion.copy(f.bones[n].quaternion);
    }
    if (L?.active) {
      ADJ_BONES.forEach((n, i) => L.savedQuat(i, this.bones[n].quaternion));
      const o = ADJ_BONES.length * 4;
      this.bones.hips.position.set(L.saved[o], L.saved[o + 1], L.saved[o + 2]);
    }
    this.group.matrix.copy(f.group.matrixWorld);
    this.group.updateMatrixWorld(true);
  }
  /**
   * Posed as a custom clip c (ai/customAnims.js) has him at phase u (the onion skin: a key before,
   * a key after): its base clip's tracks there (clip: the mixer clip it plays on), then its keys.
   */
  poseAt(clip, c, u) {
    const f = this.fig;
    if (this.clipOf !== clip) {
      this.clipOf = clip;
      this.ints = clip.tracks
        .map((tr) => {
          const [b, prop] = tr.name.split('.');
          return { bone: this.bones[b], prop, it: tr.createInterpolant() };
        })
        .filter((x) => x.bone && (x.prop === 'quaternion' || x.prop === 'position'));
    }
    for (const [n] of BONES) this.bones[n].position.copy(f.bones[n].position);
    const t = Math.max(0, Math.min(1, u)) * clip.duration;
    for (const x of this.ints) {
      const v = x.it.evaluate(t);
      if (x.prop === 'quaternion') x.bone.quaternion.fromArray(v).normalize();
      else x.bone.position.fromArray(v);
    }
    const v = [0, 0, 0], r = [0, 0, 0, 0, 0, 0];
    for (const [b, B] of Object.entries(c.bones)) {
      if (!B.keys.length || !this.bones[b]) continue;
      evalKeys(B.keys, u, c.loop, v);
      this.bones[b].quaternion.multiply(this._q.setFromEuler(_E.set(v[0], v[1], v[2], 'XYZ')));
    }
    if (c.root.length) {
      evalKeys(c.root, u, c.loop, r);
      this.bones.hips.position.x += r[0];
      this.bones.hips.position.y += r[1];
      this.bones.hips.position.z += r[2];
      this.bones.hips.quaternion.premultiply(this._q.setFromEuler(_E.set(r[3], r[4], r[5], 'YXZ')));
    }
    this.group.matrix.copy(f.group.matrixWorld);
    this.group.updateMatrixWorld(true);
  }
  dispose() {
    this.group.removeFromParent();
    this.mat.dispose();
  }
}
const _E = new THREE.Euler();

export class IKGizmos {
  constructor(scene) {
    this.group = new THREE.Group();
    this.balls = {};
    const geo = new THREE.SphereGeometry(0.035, 16, 12);
    for (const t in IK_TARGETS) {
      const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: '#9aa0a6', transparent: true, opacity: 0.55, depthTest: false }));
      m.renderOrder = 9;
      m.userData.ik = t;
      this.balls[t] = m;
      this.group.add(m);
    }
    // the selected bone: a ring round it
    this.mark = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.008, 8, 24), new THREE.MeshBasicMaterial({ color: '#ffd27a', depthTest: false }));
    this.mark.renderOrder = 9;
    this.mark.visible = false;
    this.group.add(this.mark);
    scene.add(this.group);
    this.dragging = null;
  }
  /** At the targets (layer: the figure's AdjustLayer, watching), in use or not (on: { handL: bool, ... }). */
  place(layer, on, camera) {
    for (const t in this.balls) {
      const m = this.balls[t];
      if (this.dragging !== t) m.position.copy(layer.targets[t]);
      m.material.color.set(on[t] ? '#e8673a' : '#9aa0a6');
      m.material.opacity = on[t] ? 0.95 : 0.5;
    }
    if (camera && this.mark.visible) this.mark.quaternion.copy(camera.quaternion);
  }
  set visible(v) {
    for (const t in this.balls) this.balls[t].visible = v;
  }
  dispose() {
    this.group.removeFromParent();
  }
}

const SEG = {
  hips: ['hips', 'spine'], spine: ['spine', 'chest'], chest: ['chest', 'neck'], neck: ['neck', 'head'], head: ['head', null, [0, 0.2, 0]],
  upperArmR: ['upperArmR', 'foreArmR'], foreArmR: ['foreArmR', 'handR'], handR: ['handR', null, [-0.09, 0, 0]],
  upperArmL: ['upperArmL', 'foreArmL'], foreArmL: ['foreArmL', 'handL'], handL: ['handL', null, [0.09, 0, 0]],
  thighR: ['thighR', 'shinR'], shinR: ['shinR', 'footR'], footR: ['footR', null, [0, -0.06, 0.12]],
  thighL: ['thighL', 'shinL'], shinL: ['shinL', 'footL'], footL: ['footL', null, [0, -0.06, 0.12]],
};
const _a = new THREE.Vector3(), _b = new THREE.Vector3();
/** The bone of fig a ray passes nearest (within max m of it), or null: each bone as the segment to its child. */
export function boneAt(fig, ray, max = 0.09) {
  let best = null, bd = max * max;
  for (const n of ADJ_BONES) {
    const [a, b, off] = SEG[n];
    fig.bones[a].getWorldPosition(_a);
    if (b) fig.bones[b].getWorldPosition(_b);
    else fig.bones[a].localToWorld(_b.set(off[0], off[1], off[2]));
    const d = ray.distanceSqToSegment(_a, _b);
    if (d < bd) {
      bd = d;
      best = n;
    }
  }
  return best;
}
