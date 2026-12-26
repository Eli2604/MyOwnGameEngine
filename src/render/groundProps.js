import * as THREE from 'three';
import { objectModel, objectFileReady, wantObjectFile } from './objectFiles.js';
import { propGround, ballShape, ballSoft } from '../sim/groundProps.js';
import { deformPoint } from '../sim/softBall.js';
import { rigOf } from '../rig/rigFiles.js';

/**
 * The carts, balls and crates that move over the ground drawn (FEAT-258; sim/groundProps.js w.groundProps): each from
 * its 📦 object's file (render/objectFiles.js objectModel: props/village/cart, props/ball, props/containers/crate), as
 * its rig file says (public/examples/rigs/ground-props.rig.json: `draw` — a cart's wheels on their axle's pivot, turned
 * as it rolls; the pieces not drawn; `model.yaw` its object's turn to face along its shafts), where the sim has it:
 * on the packed snow's top or the ground, a ball rolled about the axle across its way (its turn by the way it went),
 * up in the air after a lofted kick; a ball's own mesh squashed where its soft shell is (WP-BALL, sim/softBall.js: its patches
 * flattened, its sides out, its ring after a hit; its middle lowered by its patch on the ground). One drawing for the props of one scene object (render/props.js 'groundProp').
 */

const D2R = Math.PI / 180;
/** A prop's look: its rig's draw block and model numbers. */
function lookOf(ref) {
  const [file, id] = ref.split('#');
  const R = rigOf(file, id);
  return { draw: R.draw ?? {}, P: propGround(ref) };
}

class PropDrawing {
  constructor(gp, world) {
    this.world = world;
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
  /**
   * A ball's mesh squashed (WP-BALL): each of its meshes' points moved from its round by the soft shell's shape now
   * (sim/softBall.js deformPoint: the patches' axes turned into the rolled ball's), its own copy of its geometry made the
   * first time; put back round when the squash is gone (nothing done at rest).
   */
  squash(shape) {
    const deep = shape.depth > 1e-4;
    if (!deep && !this.squashed) return;
    this.meshes ??= this.ballMeshes();
    const S = ballSoft(this.gp).S;
    const qi = this.spinner.quaternion.clone().invert();
    const turn = (u) => { const v = new THREE.Vector3(u[0], u[1], u[2]).applyQuaternion(qi); return [v.x, v.y, v.z]; };
    const local = { patches: shape.patches.map((q) => ({ ...q, u: turn(q.u) })), ring: shape.ring ? { ...shape.ring, u: turn(shape.ring.u) } : null };
    const v = new THREE.Vector3();
    for (const m of this.meshes) {
      const pos = m.mesh.geometry.attributes.position, a = pos.array, b = m.base;
      if (!deep) a.set(b);
      else
        for (let i = 0; i < b.length; i += 3) {
          v.set(b[i], b[i + 1], b[i + 2]).applyMatrix4(m.toBall);
          const p = deformPoint([v.x, v.y, v.z], local, S);
          v.set(p[0], p[1], p[2]).applyMatrix4(m.fromBall);
          a[i] = v.x;
          a[i + 1] = v.y;
          a[i + 2] = v.z;
        }
      pos.needsUpdate = true;
    }
    this.squashed = deep;
  }
  /** The ball's meshes, each with its own geometry, its points as made and its frame to and from the ball's middle (the spinner's). */
  ballMeshes() {
    const out = [];
    this.M.group.traverse((c) => {
      if (!c.isMesh || !c.geometry?.attributes?.position) return;
      c.geometry = c.geometry.clone();
      // (its points as plain floats: a quantised or interleaved position read out once)
      const P = c.geometry.attributes.position;
      if (!(P.array instanceof Float32Array) || P.isInterleavedBufferAttribute || P.normalized) {
        const f = new Float32Array(P.count * 3);
        for (let i = 0; i < P.count; i++) (f[i * 3] = P.getX(i)), (f[i * 3 + 1] = P.getY(i)), (f[i * 3 + 2] = P.getZ(i));
        c.geometry.setAttribute('position', new THREE.BufferAttribute(f, 3));
      }
      const toBall = new THREE.Matrix4();
      for (let o = c; o && o !== this.spinner; o = o.parent) {
        o.updateMatrix();
        toBall.premultiply(o.matrix);
      }
      out.push({ mesh: c, base: c.geometry.attributes.position.array.slice(), toBall, fromBall: toBall.clone().invert() });
    });
    return out;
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
      if (d > 1e-5 && d < 3) this.spinner.quaternion.premultiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(dz / d, 0, -dx / d), d / R));
      const shape = ballShape(gp, this.world?.time ?? 0);
      this.outer.position.set(gp.p[0], y + R - shape.drop, gp.p[2]);
      this.squash(shape);
      return;
    }
    this.outer.position.set(gp.p[0], y, gp.p[2]);
    // (a world's own prop of another size than its rig's: a scene's crate; sim/groundProps.js addGroundProp scale)
    this.outer.scale.setScalar(gp.scale ?? 1);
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
          D = new PropDrawing(gp, world);
          drawn.set(gp, D);
          group.add(D.outer);
        }
        D.update();
      }
    },
    dispose() {
      for (const D of drawn.values()) {
        for (const m of D.meshes ?? []) m.mesh.geometry.dispose();
        D.M?.dispose?.();
      }
      drawn.clear();
    },
  };
}
