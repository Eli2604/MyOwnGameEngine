import * as THREE from 'three';
import { objectModel, objectFileReady, wantObjectFile } from './objectFiles.js';
import { propGround } from '../sim/groundProps.js';
import { rigOf } from '../rig/rigFiles.js';

/**
 * The carts, balls and crates that move over the ground drawn (FEAT-258; sim/groundProps.js w.groundProps): each from
 * its 📦 object's file (render/objectFiles.js objectModel: props/village/cart, props/ball, props/containers/crate), as
 * its rig file says (public/examples/rigs/ground-props.rig.json: `draw` — a cart's wheels on their axle's pivot, turned
 * as it rolls; the pieces not drawn; `model.yaw` its object's turn to face along its shafts), where the sim has it:
 * on the packed snow's top or the ground, a ball rolled about the axle across its way (its turn by the way it went),
 * up in the air after a lofted kick. One drawing for the props of one scene object (render/props.js 'groundProp').
 */

const D2R = Math.PI / 180;
/** A prop's look: its rig's draw block and model numbers. */
function lookOf(ref) {
  const [file, id] = ref.split('#');
  const R = rigOf(file, id);
  return { draw: R.draw ?? {}, P: propGround(ref) };
}

class PropDrawing {
  constructor(gp) {
    this.gp = gp;
    this.outer = new THREE.Group();
    this.spinner = new THREE.Group();
    this.outer.add(this.spinner);
    this.M = null;
    this.last = gp.p.slice();
    this.spun = 0;
    const { draw, P } = lookOf(gp.ref);
    this.draw = draw;
    this.P = P;
  }
  /** Its object's copy, once its file is in (asked for once). */
  model() {
    if (this.M) return this.M;
    const id = this.gp.object;
    // (node reads its file at once; a page once it is in: asked for once)
    this.M = objectFileReady(id) || typeof window === 'undefined' ? objectModel(id, { joints: this.draw.joints ?? {} }) : null;
    if (!this.M) {
      this.asked ??= wantObjectFile(id).catch((e) => console.warn(`ground prop ${id}: its file`, e));
      return null;
    }
    for (const name of this.draw.hide ?? []) {
      const g = this.M.pieces?.get(name);
      if (g) g.visible = false;
    }
    const g = this.M.group;
    g.traverse((c) => c.isMesh && ((c.castShadow = true), (c.receiveShadow = true)));
    if (this.gp.kind === 'ball') g.position.y = -(this.P.T.radius ?? 0.11);
    this.spinner.add(g);
    return this.M;
  }
  update() {
    const gp = this.gp;
    const M = this.model();
    this.outer.visible = !gp.gone && !!M;
    if (!M || gp.gone) return;
    const y = (gp.top ?? gp.p[1]) + (gp.y ?? 0);
    const dx = gp.p[0] - this.last[0], dz = gp.p[2] - this.last[2];
    const d = Math.hypot(dx, dz);
    this.last = gp.p.slice();
    if (gp.kind === 'ball') {
      // rolled: about the axle across the way it went, by how far over its radius
      const R = this.P.T.radius ?? 0.11;
      this.outer.position.set(gp.p[0], y + R, gp.p[2]);
      if (d > 1e-5 && d < 3) this.spinner.quaternion.premultiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(dz / d, 0, -dx / d), d / R));
      return;
    }
    this.outer.position.set(gp.p[0], y, gp.p[2]);
    this.outer.rotation.y = gp.yaw + (this.P.model.yaw ?? 0) * D2R;
    // a cart's wheels turned as it goes: forward (along its shafts) turns them back over their tops
    const S = this.draw.spin;
    const node = S ? M.nodes?.get(S.joint) : null;
    if (node && d > 1e-5 && d < 3) {
      const fwd = dx * Math.sin(gp.yaw) + dz * Math.cos(gp.yaw);
      this.spun -= fwd / (this.P.T.wheelR ?? 0.55);
      node.rotation[S.axis ?? 'z'] = this.spun;
    }
  }
}

/** The drawing of one groundProp object's props (render/props.js): their copies kept, placed each frame. */
export function groundPropsDrawing(pr, world) {
  const group = new THREE.Group();
  const drawn = new Map();
  return {
    group,
    pr,
    update() {
      // (the props group is placed at the object's place by render/props.js; these are drawn where the world has them)
      group.position.set(0, 0, 0);
      group.rotation.set(0, 0, 0);
      for (const gp of world?.groundProps ?? []) {
        if (gp.owner !== pr.owner) continue;
        let D = drawn.get(gp);
        if (!D) {
          D = new PropDrawing(gp);
          drawn.set(gp, D);
          group.add(D.outer);
        }
        D.update();
      }
    },
    dispose() {
      for (const D of drawn.values()) D.M?.dispose?.();
      drawn.clear();
    },
  };
}
