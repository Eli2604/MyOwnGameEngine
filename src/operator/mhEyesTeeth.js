/**
 * MakeHuman's CC0 eyes and teeth on the ICT head (FEAT-337, AAA A5): the other set beside the head's own eyeballs and teeth,
 * chosen in faces.html (`mhEyes=1`, `mhTeeth=1`; the head then read without its own: ictHead.js parseIctHead hide).
 * Their files: public/library/objects/anatomy/heads/ict-face/mh/ (MakeHuman's .obj, .mhmat and the eyes' texture as they
 * came, CC0: LICENSE.txt; eyesTeeth.json written by tools/authoring/mhEyesTeeth.mjs from fit.json's numbers).
 *  - the eyes: each vertex its eye's middle as the head is drawn now (the ICT eyeball's) plus its offset turned by his
 *    gaze (faceAnim.js G: as faceRig.js turns the head's own eyeballs), skinned as the eyeball;
 *  - the teeth: each vertex the ICT tooth vertex it hangs on as drawn now plus its offset (the lower row with the jaw),
 *    skinned as it, the colour of fit.json's (the face's teeth shade not painted on them yet).
 *
 *   loadMhEyesTeeth()                       → Promise of the fitted sets (the eyes' texture loaded); null when not found
 *   eyeVertices(S, centre, axes, gaze, out, aim) → the eyes' places (pure: the tests use it); aim each eye's own over the gaze
 *   new MhEyesTeethOnFigure(fig, M, { eyes, teeth })  .update() each frame after the figure's, .dispose()
 *
 * (FEAT-348) each eye its own aim over the gaze (the figure's EyeLife: the vergence, a lazy eye; operator/eyeLife.js), the
 * pupil by the light and tiredness on the texture (operator/eyeShade.js EYE_MH: uEyP the figure's material's).
 */
import * as THREE from 'three';
import { headToFigure, ictHeadReady } from './ictHead.js';
import { MH_URL } from './mhBrowsLashes.js';
import { matUnique } from '../render/materials.js';
import { patchShader } from '../render/shaderPatch.js';
import { mhEyeShader } from './skinA6.js';

let LOADING = null;
export function loadMhEyesTeeth({ fetch: F = globalThis.fetch, base = MH_URL } = {}) {
  return (LOADING ??= (async () => {
    const r = await F(base + 'eyesTeeth.json');
    if (!r.ok) return null;
    const file = await r.json();
    if (file?.format !== 'mhEyesTeeth') return null;
    const E = file.sets.eyes;
    if (E?.texture) {
      E.map = await new THREE.TextureLoader().loadAsync(base + E.texture);
      E.map.colorSpace = THREE.SRGBColorSpace;
      E.map.anisotropy = 4;
    }
    return file.sets;
  })().catch(() => null));
}

/**
 * The eyes' places: S the eyes' set (side, local), centre [his left eye's xyz, his right's] (the space drawn in), axes per
 * side { x, y, z } (the head's frame there in that space), gaze [x (rad, + to his left), y (rad, + up)], aim (null, or [his
 * left's x, y, his right's x, y] added to the gaze: uEyA's). → out (flat xyz).
 */
export function eyeVertices(S, centre, axes, gaze = [0, 0], out = new Float32Array(S.n * 3), aim = null) {
  const T = [0, 1].map((s) => {
    const gx = gaze[0] + (aim?.[s * 2] ?? 0), gy = gaze[1] + (aim?.[s * 2 + 1] ?? 0);
    return [Math.cos(gy), Math.sin(gy), Math.cos(gx), Math.sin(gx)];
  });
  for (let i = 0; i < S.n; i++) {
    const s = S.side[i], C = centre[s], A = axes[s], [cp, sp, cy, sy] = T[s];
    const x = S.local[i * 3], y = S.local[i * 3 + 1], z = S.local[i * 3 + 2];
    // (faceRig.js's eyeball: pitched by the gaze's y, then turned by its x)
    const y1 = y * cp + z * sp, z1 = -y * sp + z * cp, x2 = x * cy + z1 * sy, z2 = -x * sy + z1 * cy;
    for (let k = 0; k < 3; k++) out[i * 3 + k] = C[k] + A.x[k] * x2 + A.y[k] * y1 + A.z[k] * z2;
  }
  return out;
}

/** A set's offsets in the figure's bind space (the head's frame at each anchor: headToFigure), as mhBrowsLashes.js's. */
function bindOffsets(D, S) {
  const n = S.n, H0 = new Float32Array(n * 3), H1 = new Float32Array(n * 3);
  for (let i = 0; i < n; i++)
    for (let k = 0; k < 3; k++) {
      H0[i * 3 + k] = D.pos[S.anchor[i] * 3 + k];
      H1[i * 3 + k] = H0[i * 3 + k] + S.off[i * 3 + k];
    }
  const a = headToFigure(H0, n), b = headToFigure(H1, n);
  for (let i = 0; i < n * 3; i++) b[i] -= a[i];
  return b;
}
/** The head's frame (bind space) at head-local point c: its x, y, z axes (headToFigure is linear above the jaw line). */
function frameAt(c) {
  const H = Float32Array.from([...c, c[0] + 1, c[1], c[2], c[0], c[1] + 1, c[2], c[0], c[1], c[2] + 1]), F = headToFigure(H, 4);
  const ax = (j) => [0, 1, 2].map((k) => F[j * 3 + k] - F[k]);
  return { x: ax(1), y: ax(2), z: ax(3) };
}
const partOf = (D, name) => D.parts.find((p) => p.name === name);
/** An eyeball's middle: its box's (the fit's: tools/authoring/mhEyesTeeth.mjs). */
const midOf = (P, p) => {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let i = p.s; i < p.s + p.c; i++) for (let k = 0; k < 3; k++) (lo[k] = Math.min(lo[k], P[i * 3 + k])), (hi[k] = Math.max(hi[k], P[i * 3 + k]));
  return lo.map((v, k) => (v + hi[k]) / 2);
};

/** The chosen sets on one figure's ICT head (fig: rig.js OperatorFigure; M: loadMhEyesTeeth's; which: { eyes, teeth }). */
export class MhEyesTeethOnFigure {
  constructor(fig, M, which = {}) {
    this.fig = fig;
    this.sets = Object.entries(M ?? {})
      .filter(([k]) => which[k])
      .map(([k, S]) => {
        const g = new THREE.BufferGeometry();
        g.setIndex(S.idx);
        g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(S.n * 3), 3));
        g.setAttribute('uv', new THREE.BufferAttribute(Float32Array.from(S.uv), 2));
        g.setAttribute('skinIndex', new THREE.BufferAttribute(new Uint16Array(S.n * 4), 4));
        g.setAttribute('skinWeight', new THREE.BufferAttribute(new Float32Array(S.n * 4), 4));
        const m = S.material ?? {};
        // (the material library's, one of its own; no wandering colour, dirt or settled cover on it)
        const mat = matUnique('organic', { ...(S.map ? { map: S.map } : {}), color: m.tint ?? '#ffffff', rough: m.roughness ?? 0.4, metal: 0, vary: 0, settle: 0 });
        // (FEAT-341, AAA A6: the eye's shading on its own material: the cornea shell left out, the iris refracted, the
        // cornea's highlight, the limbal ring by angle; operator/skinA6.js mhEyeShader, by the tier's eyeShade)
        if (k === 'eyes' && S.map) {
          // (FEAT-348: the pupil by the light and tiredness: his own material's uEyP, operator/eyeShade.js EYE_MH)
          const uEyP = fig.mat?.userData?.uEyP;
          // (and on the material, for the WebGPU path's port: render/tslLook.js eyeNode)
          if (uEyP) mat.userData.uEyP = uEyP;
          patchShader(mat, 'mhEye:a6', (sh) => {
            mhEyeShader(sh);
            if (uEyP) sh.uniforms.uEyP = uEyP;
          });
        }
        const mesh = new THREE.SkinnedMesh(g, mat);
        mesh.name = 'mh-' + k;
        mesh.frustumCulled = false;
        mesh.castShadow = false;
        mesh.receiveShadow = true;
        mesh.visible = false;
        return { key: k, S, mesh, geo: null, ver: -1, gaze: null, R: null };
      });
  }
  /** The sets placed on the head as drawn now, the eyes turned by his gaze; shown with the head. */
  update() {
    const f = this.fig, head = f.ictMesh, D = ictHeadReady();
    for (const o of this.sets) {
      const on = !!(D && head && f.ictOn && head.visible);
      o.mesh.visible = on;
      if (!on) continue;
      if (o.mesh.parent !== head.parent) {
        head.parent.add(o.mesh);
        o.mesh.bind(head.skeleton, head.bindMatrix);
      }
      const src = head.geometry, P = src.getAttribute('position'), S = o.S;
      // (FEAT-348: each eye its own aim over the gaze, operator/eyeAim.js)
      const G = f.face?.G ?? [0, 0], aim = f.eyeLife?.aim ?? [0, 0, 0, 0], gaze = o.key === 'eyes' ? [G[0], G[1], ...aim] : null;
      if (o.geo === src && o.ver === P.version && (!gaze || (o.gaze && gaze.every((v, j) => o.gaze[j] === v)))) continue;
      const parts = o.key === 'eyes' ? [partOf(D, 'eyeL'), partOf(D, 'eyeR')] : null;
      if (o.geo !== src) {
        // (skinned as the head vertex each hangs on: the eyes as their eyeball's first vertex)
        const SI = src.getAttribute('skinIndex').array, SW = src.getAttribute('skinWeight').array;
        const si = o.mesh.geometry.getAttribute('skinIndex'), sw = o.mesh.geometry.getAttribute('skinWeight');
        for (let i = 0; i < S.n; i++) {
          const a = parts ? parts[S.side[i]].s : S.anchor[i];
          for (let k = 0; k < 4; k++) (si.array[i * 4 + k] = SI[a * 4 + k]), (sw.array[i * 4 + k] = SW[a * 4 + k]);
        }
        si.needsUpdate = sw.needsUpdate = true;
      }
      const p = o.mesh.geometry.getAttribute('position'), a = p.array;
      if (parts) {
        o.R ??= parts.map((q) => frameAt(midOf(D.pos, q)));
        eyeVertices(S, parts.map((q) => midOf(P.array, q)), o.R, gaze, a, aim);
      } else {
        o.R ??= bindOffsets(D, S);
        for (let i = 0; i < S.n; i++) for (let k = 0; k < 3; k++) a[i * 3 + k] = P.array[S.anchor[i] * 3 + k] + o.R[i * 3 + k];
      }
      p.needsUpdate = true;
      o.mesh.geometry.computeVertexNormals();
      o.geo = src;
      o.ver = P.version;
      o.gaze = gaze;
    }
  }
  dispose() {
    for (const o of this.sets) {
      o.mesh.parent?.remove(o.mesh);
      o.mesh.geometry.dispose();
      o.mesh.material.dispose();
    }
    this.sets = [];
  }
}
