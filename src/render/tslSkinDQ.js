import * as THREE from 'three';
import { NodeMaterial } from 'three/webgpu';
import {
  Fn, If, float, int, ivec2, vec3, vec4, mat3, mat4, add, texture, textureSize, attribute, reference, materialReference,
  positionLocal, positionGeometry, positionPrevious, normalLocal, normalGeometry, tangentLocal, morphReference, batch,
  instancedMesh, subBuild, OnObjectUpdate, cross, dot, normalize, length, sqrt, max, min, clamp, cos, sin, mix, select, transpose,
} from 'three/tsl';
import { DQ_MAGIC, JOINT_TEXELS } from '../operator/dqSkin.js';

/**
 * The figure's volume-keeping skinning on the WebGPU path (FEAT-494 WP-DQGPU): operator/dqSkin.js's GLSL (dqTwist,
 * dqBlend, dqApply and the normal's turn) in TSL, reading the same state from the same bone texture (the switch, the
 * blend, the bone→joint table and each joint's four texels after the bones: dqSkin.js writeSkinState), so his programs on
 * both paths and every CPU skinning of his (skinPoint, getVertexPosition, his cloth's anchors, his hit marks) agree.
 *
 * three's own WebGPU skinning (r187 accessors/Skinning.js) reads the bones from a uniform array sized to the bones (or
 * its bone texture past the uniform limit): it cannot see the texels after them. Here the bones and the state are both
 * read from the skeleton's bone texture (made with room by dqSkin.js dqRoom, uploaded with the bones each frame), as
 * three's own fallback reads it. NodeMaterial.setupPosition is three's with the skinning swapped for this one where the
 * object's skeleton carries the state (skel.dqJoints: dqSkin.js dqSkeleton); every other skinned mesh keeps three's.
 * Being the prototype's, it is also what three's shadow pass and every per-material wrapper of setupPosition (the mouth's
 * light, the neck's move, the hair cards' width) run. The previous frame's (positionPrevious, for the velocity the TAA
 * reads) the same way from three's previousBoneTexture (a whole copy of the bone texture, the state with it).
 *
 *   dqSkinNodes(T, si, sw, p, n)       → { M (the 4 influences' matrices, twisted), r, d, K, a, off, on } (inside an Fn)
 *   dqSkinPosition(B, sw, p, bm, bmi)  → vec3: the point (object space) as dqSkin.js skinPoint (bind × p in)
 *   dqSkinning(object)                 the void Fn the patched setupPosition calls in place of three's skinning
 *   installDqSkinning()                the patch (once; on import)
 */

/** Texel j of the bone texture node T (s: its width). */
const texel = (T, s, j) => {
  const jj = int(j).toVar();
  const y = jj.div(s);
  return T.load(ivec2(jj.sub(y.mul(s)), y)).setUpdateMatrix(false);
};

/** dqSkin.js dqQuat: the quaternion of an orthonormal 3×3 (its columns), Shepperd's branches. */
const dqQuat = /*@__PURE__*/ Fn(([R]) => {
  const c0 = R.element(0), c1 = R.element(1), c2 = R.element(2);
  const tr = c0.x.add(c1.y).add(c2.z).toVar();
  const q = vec4(0).toVar(), s = float(0).toVar();
  If(tr.greaterThan(0), () => {
    s.assign(sqrt(tr.add(1)).mul(2));
    q.assign(vec4(c1.z.sub(c2.y), c2.x.sub(c0.z), c0.y.sub(c1.x), s.mul(s).mul(0.25)).div(s));
  })
    .ElseIf(c0.x.greaterThan(c1.y).and(c0.x.greaterThan(c2.z)), () => {
      s.assign(sqrt(float(1).add(c0.x).sub(c1.y).sub(c2.z)).mul(2));
      q.assign(vec4(s.mul(s).mul(0.25), c1.x.add(c0.y), c2.x.add(c0.z), c1.z.sub(c2.y)).div(s));
    })
    .ElseIf(c1.y.greaterThan(c2.z), () => {
      s.assign(sqrt(float(1).add(c1.y).sub(c0.x).sub(c2.z)).mul(2));
      q.assign(vec4(c1.x.add(c0.y), s.mul(s).mul(0.25), c2.y.add(c1.z), c2.x.sub(c0.z)).div(s));
    })
    .Else(() => {
      s.assign(sqrt(float(1).add(c2.z).sub(c0.x).sub(c1.y)).mul(2));
      q.assign(vec4(c2.x.add(c0.z), c2.y.add(c1.z), s.mul(s).mul(0.25), c0.y.sub(c1.x)).div(s));
    });
  return q;
}).setLayout({ name: 'tsl_dqQuat', type: 'vec4', inputs: [{ name: 'R', type: 'mat3' }] });

/** v turned by the unit quaternion q (dqSkin.js dqRot). */
const dqRot = (q, v) => v.add(cross(q.xyz, cross(q.xyz, v).add(v.mul(q.w))).mul(2));

const COMP = ['x', 'y', 'z', 'w'];

/**
 * The vertex's blend from the bone texture node T (dqSkin.js dqTwist then dqBlend): si its bone indices (uvec4), sw its
 * weights, p its bind place (the twist's t), n its rest normal (the corrective). Inside an Fn's stack. → the nodes.
 */
export function dqSkinNodes(T, si, sw, p, n) {
  const s = int(textureSize(T).x).toVar();
  const tx = (j) => texel(T, s, j);
  const NT = s.mul(s).toVar();
  const h = tx(NT.sub(1)).toVar();
  const on = h.w.equal(DQ_MAGIC).and(h.x.greaterThan(0)).and(min(min(sw.x, sw.y), min(sw.z, sw.w)).greaterThanEqual(0)).toVar();
  const J0 = NT.sub(2).sub(int(h.z)).toVar();
  const bi = COMP.map((c) => int(si[c]).toVar());
  const w = COMP.map((c) => sw[c]);
  const M = bi.map((b) => {
    const o = b.mul(4);
    return mat4(tx(o), tx(o.add(1)), tx(o.add(2)), tx(o.add(3))).toVar();
  });
  // (the bone→joint table: the joint each bone is the child of, -1 none)
  const jt = bi.map((b) => {
    const tb = tx(NT.sub(2).sub(b.div(4))).toVar(), c = b.sub(b.div(4).mul(4));
    return select(c.equal(0), tb.x, select(c.equal(1), tb.y, select(c.equal(2), tb.z, tb.w))).toVar();
  });
  const r = vec4(0).toVar(), d = vec4(0).toVar(), K = mat3(vec3(0), vec3(0), vec3(0)).toVar(), off = vec3(0).toVar();
  const q0 = vec4(0).toVar(), cMax = float(0).toVar(), jb = float(0).toVar(), a = float(0).toVar();
  If(on, () => {
    // (the twist spread along the limbs: each influence turned about its joint's segment by α + β·t)
    for (let k = 0; k < 4; k++) {
      If(w[k].greaterThan(0).and(jt[k].greaterThanEqual(0)), () => {
        const j = int(jt[k].add(0.5)).mul(JOINT_TEXELS);
        const c = tx(J0.sub(j).sub(2)).toVar(), dd = tx(J0.sub(j).sub(3)).toVar();
        const f = c.w.add(dd.w.mul(clamp(dot(p.sub(c.xyz), dd.xyz), 0, 1))).toVar();
        If(f.notEqual(0), () => {
          const ax = normalize(dd.xyz).toVar(), co = cos(f).toVar(), sn = sin(f).toVar(), u = float(1).sub(co);
          const R = mat3(co, 0, 0, 0, co, 0, 0, 0, co)
            .add(mat3(0, ax.z, ax.y.negate(), ax.z.negate(), 0, ax.x, ax.y, ax.x.negate(), 0).mul(sn))
            .add(mat3(ax.mul(ax.x), ax.mul(ax.y), ax.mul(ax.z)).mul(u))
            .toVar();
          const X = mat4(vec4(R.element(0), 0), vec4(R.element(1), 0), vec4(R.element(2), 0), vec4(c.xyz.sub(R.mul(c.xyz)), 1));
          M[k].assign(M[k].mul(X));
        });
      });
    }
    // (the blend: each influence's turn and shift a unit dual quaternion, to the first one's hemisphere, its stretch)
    for (let k = 0; k < 4; k++) {
      If(w[k].greaterThan(0), () => {
        const A = mat3(M[k]).toVar();
        const c0 = normalize(A.element(0)).toVar();
        const c1 = normalize(A.element(1).sub(c0.mul(dot(A.element(1), c0)))).toVar();
        const R = mat3(c0, c1, cross(c0, c1)).toVar();
        const q = dqQuat(R).toVar();
        If(dot(q0, q0).equal(0), () => {
          q0.assign(q);
        });
        const sg = select(dot(q, q0).lessThan(0), w[k].negate(), w[k]).toVar();
        const tt = M[k].element(3).xyz.toVar();
        r.addAssign(q.mul(sg));
        d.addAssign(vec4(tt.mul(q.w).add(cross(tt, q.xyz)), dot(tt, q.xyz).negate()).mul(sg.mul(0.5)));
        K.addAssign(transpose(R).mul(A).mul(w[k]));
        // (the corrective of the joint this bone is the child of)
        If(jt[k].greaterThanEqual(0), () => {
          const j = int(jt[k].add(0.5)).mul(JOINT_TEXELS);
          const jA = tx(J0.sub(j)).toVar(), jB = tx(J0.sub(j).sub(1)).toVar();
          const wp = add(...bi.map((b, m) => select(float(b).equal(jB.w), w[m], 0)));
          const cc = min(1, w[k].mul(4).mul(wp)).toVar();
          If(cc.greaterThan(0), () => {
            If(cc.greaterThan(cMax), () => {
              cMax.assign(cc);
              jb.assign(jB.z);
            });
            const sd = dot(n, jA.xyz).toVar();
            off.addAssign(n.mul(cc.mul(jA.w).mul(select(sd.greaterThan(0), jB.x.mul(sd), jB.y.negate().mul(sd)))));
          });
        });
      });
    }
    const l = max(length(r), 1e-8).toVar();
    r.divAssign(l);
    d.divAssign(l);
    a.assign(mix(h.y, jb, cMax));
  });
  return { M, r, d, K, a, off, on };
}

/** dqSkin.js dqApply: the blend's dual quaternion on p (after its stretch). */
const dqApply = (B, p) => dqRot(B.r, B.K.mul(p)).add(B.r.xyz.mul(B.d.w).negate().add(B.d.xyz.mul(B.r.w)).add(cross(B.r.xyz, B.d.xyz)).mul(2));

/**
 * The point skinned (object space): three's linear sum with the influences' (twisted) matrices of p moved by the
 * corrective, mixed with the dual quaternion's by the blend's share (exactly three's sum where the share is 0).
 */
export function dqSkinPosition(B, sw, p, bindMatrix, bindMatrixInverse) {
  const pc = p.add(B.off);
  const v = bindMatrix.mul(vec4(pc, 1)).toVar();
  const [X, Y, Z, W] = B.M;
  const lin = bindMatrixInverse.mul(add(X.mul(sw.x).mul(v), Y.mul(sw.y).mul(v), Z.mul(sw.z).mul(v), W.mul(sw.w).mul(v))).xyz;
  const dq = bindMatrixInverse.mul(vec4(dqApply(B, v.xyz), 1)).xyz;
  return select(B.a.greaterThan(0), mix(lin, dq, B.a), lin);
}

const UPDATED = new WeakMap();
/** three's setupPreviousBoneData (accessors/Skinning.js, not exported): last frame's bones, the whole texture's copy. */
function previousBones(skel) {
  if (skel.previousBoneMatrices === null || skel.previousBoneMatrices === undefined) {
    skel.update();
    skel.previousBoneMatrices = new Float32Array(skel.boneMatrices);
  }
  if (!skel.previousBoneTexture && skel.boneTexture) {
    const { width, height } = skel.boneTexture.image;
    skel.previousBoneTexture = new THREE.DataTexture(skel.previousBoneMatrices, width, height, THREE.RGBAFormat, THREE.FloatType);
    skel.previousBoneTexture.needsUpdate = true;
  }
}

/**
 * three's skinning (r187 accessors/Skinning.js `skinning`) with the volume-keeping blend: positionLocal, normalLocal and
 * tangentLocal skinned in place, positionPrevious by last frame's bones where the velocity is drawn; the skeleton
 * updated once a frame (last frame's copied first), as three's.
 */
export const dqSkinning = /*@__PURE__*/ Fn(([object], builder) => {
  const skel = object.skeleton;
  if (!skel.boneTexture) skel.computeBoneTexture();
  const si = attribute('skinIndex', 'uvec4'), sw = attribute('skinWeight', 'vec4');
  const bindMatrix = reference('bindMatrix', 'mat4'), bindMatrixInverse = reference('bindMatrixInverse', 'mat4');
  // (texels by their place, no uv transform: as three's own bone texture's reads)
  const T = texture(skel.boneTexture).setUpdateMatrix(false);
  const prev = builder.needsPreviousData();
  if (prev) previousBones(skel);
  const PT = prev ? texture(skel.previousBoneTexture).setUpdateMatrix(false) : null;
  OnObjectUpdate(({ object: o, frameId }) => {
    const sk = o.skeleton;
    if (!sk.boneTexture) sk.computeBoneTexture();
    if (prev) previousBones(sk);
    if (UPDATED.get(sk) !== frameId) {
      UPDATED.set(sk, frameId);
      if (sk.previousBoneMatrices) {
        sk.previousBoneMatrices.set(sk.boneMatrices);
        if (sk.previousBoneTexture) sk.previousBoneTexture.needsUpdate = true;
      }
      sk.update();
    }
    T.value = sk.boneTexture;
    if (PT && sk.previousBoneTexture) PT.value = sk.previousBoneTexture;
  });
  const hasN = builder.hasGeometryAttribute('normal');
  const n0 = hasN ? normalGeometry : vec3(0);
  const pb = bindMatrix.mul(vec4(positionGeometry, 1)).xyz.toVar();
  if (prev) {
    const P = dqSkinNodes(PT, si, sw, pb, n0);
    positionPrevious.assign(dqSkinPosition(P, sw, positionPrevious, bindMatrix, bindMatrixInverse));
  }
  const B = dqSkinNodes(T, si, sw, pb, n0);
  const nl = normalLocal.toVar(), tl = builder.hasGeometryAttribute('tangent') ? tangentLocal.toVar() : null;
  positionLocal.assign(dqSkinPosition(B, sw, positionLocal, bindMatrix, bindMatrixInverse));
  if (hasN) {
    // (three's: the weighted sum of the matrices between the bind and its inverse, its 3×3; then turned by the blend)
    const [X, Y, Z, W] = B.M;
    const S = mat3(bindMatrixInverse.mul(add(X.mul(sw.x), Y.mul(sw.y), Z.mul(sw.z), W.mul(sw.w))).mul(bindMatrix)).toVar();
    const bm3 = mat3(bindMatrix), bi3 = mat3(bindMatrixInverse);
    const turn = (v0) => select(B.a.greaterThan(0), mix(S.mul(v0), bi3.mul(dqRot(B.r, bm3.mul(v0))), B.a), S.mul(v0));
    normalLocal.assign(turn(nl));
    if (tl) tangentLocal.assign(turn(tl));
  }
}, 'void');

let INSTALLED = false;
/** NodeMaterial.setupPosition: three's (r187), its skinning this one where the skeleton carries the state. Once. */
export function installDqSkinning() {
  if (INSTALLED) return false;
  INSTALLED = true;
  const base = NodeMaterial.prototype.setupPosition;
  NodeMaterial.prototype.setupPosition = function (builder) {
    const { object, geometry } = builder;
    if (!(object?.isSkinnedMesh && object.skeleton?.dqJoints)) return base.call(this, builder);
    if (geometry.morphAttributes.position || geometry.morphAttributes.normal || geometry.morphAttributes.color) morphReference(object);
    dqSkinning(object);
    if (this.displacementMap) {
      const map = materialReference('displacementMap', 'texture');
      const scale = materialReference('displacementScale', 'float'), bias = materialReference('displacementBias', 'float');
      positionLocal.addAssign(normalLocal.normalize().mul(map.x.mul(scale).add(bias)));
    }
    if (object.isBatchedMesh) batch(object);
    if (object.isInstancedMesh && object.instanceMatrix && object.instanceMatrix.isInstancedBufferAttribute === true) instancedMesh(object);
    if (this.positionNode !== null) positionLocal.assign(subBuild(this.positionNode, 'POSITION', 'vec3'));
    return positionLocal;
  };
  NodeMaterial.prototype.setupPosition.dq = true;
  return true;
}
installDqSkinning();
