/**
 * MakeHuman's CC0 eyebrows and eyelashes on the ICT head (FEAT-268 (1)): the other set to compare with the head's own
 * (its lash cards, ictHead.js ictLashes, and his groomed brows), chosen in human.html (`brows=own|mh`, `lashes=own|mh`).
 * Their files: public/library/objects/anatomy/heads/ict-face/mh/ (MakeHuman's .obj, .png and .mhmat as they came, CC0:
 * LICENSE.txt; fitted.json written by tools/authoring/mhBrowsLashes.mjs from fit.json's numbers). Each set a mesh of
 * its own beside the figure's ICT head (on the same skeleton, each vertex skinned as the head vertex it hangs on), drawn
 * with its texture's alpha (the asset's own material: its .mhmat says transparent, two-sided, no shadow cast), each
 * vertex its anchor's place on the head as drawn now plus its offset: the sets follow his identity, his expressions
 * and his blinks.
 *
 *   loadMhBrowsLashes()          → Promise of the fitted sets with their textures (cached); null when not found
 *   new MhOnFigure(fig, M, { brows, lashes })  .update() each frame after the figure's (the head as drawn now),
 *                                .dispose()
 */
import * as THREE from 'three';
import { ICT_URL, headToFigure, ictHeadReady } from './ictHead.js';
import { matUnique } from '../render/materials.js';
import { MAKEUP } from '../sim/faceMakeup.js';

export const MH_URL = ICT_URL + 'mh/';

let LOADING = null;
export function loadMhBrowsLashes({ fetch: F = globalThis.fetch, base = MH_URL } = {}) {
  return (LOADING ??= (async () => {
    const r = await F(base + 'fitted.json');
    if (!r.ok) return null;
    const file = await r.json();
    if (file?.format !== 'mhBrowsLashes') return null;
    const tl = new THREE.TextureLoader();
    for (const S of Object.values(file.sets)) {
      S.map = await tl.loadAsync(base + S.texture);
      S.map.colorSpace = THREE.SRGBColorSpace;
      S.map.anisotropy = 4;
    }
    return file.sets;
  })().catch(() => null));
}

/** A set's offsets in the figure's bind space (the head's frame at each anchor: ictHead.js headToFigure). */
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

/** The chosen sets on one figure's ICT head (fig: rig.js OperatorFigure; M: loadMhBrowsLashes's; which: { brows, lashes } true to draw). */
export class MhOnFigure {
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
        // (the material library's, one of its own: disposed with the hair; no wandering colour, dirt or settled cover on it)
        const mat = matUnique('organic', { map: S.map, color: m.tint ?? '#ffffff', rough: m.roughness ?? 0.8, metal: 0, alphaTest: m.alphaTest ?? 0.3, side: THREE.DoubleSide, vary: 0, settle: 0 });
        const mesh = new THREE.SkinnedMesh(g, mat);
        mesh.name = 'mh-' + k;
        mesh.frustumCulled = false;
        mesh.castShadow = false;
        mesh.receiveShadow = true;
        mesh.visible = false;
        return { key: k, S, mesh, geo: null, ver: -1, R: null, base: { color: mat.color.clone(), alphaTest: mat.alphaTest }, mk: 0 };
      });
  }
  /** The sets placed on the head as drawn now (its own moving copy or the near rung's), shown with it. */
  update() {
    const f = this.fig, head = f.ictMesh, D = ictHeadReady();
    for (const o of this.sets) {
      const on = !!(D && head && f.ictOn && head.visible && !head.geometry?.userData?.ictFar); // (none on the far rung: WP-NOSCULPTHEAD)
      o.mesh.visible = on;
      if (!on) continue;
      // (FEAT-350: mascara on the lashes: darker, the alpha test lower so more of each lash shows; src/files/rules/makeup.json mascara.mh)
      const mk = o.key === 'lashes' ? (f.mascaraNow ?? 0) : 0;
      if (mk !== o.mk) {
        const M = MAKEUP.mascara.mh, m = o.mesh.material;
        m.color.copy(o.base.color).multiplyScalar(1 - M.tint * mk);
        m.alphaTest = o.base.alphaTest + (Math.min(o.base.alphaTest, M.alphaTest) - o.base.alphaTest) * mk;
        o.mk = mk;
      }
      if (o.mesh.parent !== head.parent) {
        head.parent.add(o.mesh);
        o.mesh.bind(head.skeleton, head.bindMatrix);
      }
      const src = head.geometry, P = src.getAttribute('position');
      if (o.geo === src && o.ver === P.version) continue;
      const S = o.S, p = o.mesh.geometry.getAttribute('position'), a = p.array;
      o.R ??= bindOffsets(D, S);
      if (o.geo !== src) {
        // (skinned as the head vertex each hangs on)
        const SI = src.getAttribute('skinIndex').array, SW = src.getAttribute('skinWeight').array;
        const si = o.mesh.geometry.getAttribute('skinIndex'), sw = o.mesh.geometry.getAttribute('skinWeight');
        for (let i = 0; i < S.n; i++) for (let k = 0; k < 4; k++) (si.array[i * 4 + k] = SI[S.anchor[i] * 4 + k]), (sw.array[i * 4 + k] = SW[S.anchor[i] * 4 + k]);
        si.needsUpdate = sw.needsUpdate = true;
      }
      for (let i = 0; i < S.n; i++) for (let k = 0; k < 3; k++) a[i * 3 + k] = P.array[S.anchor[i] * 3 + k] + o.R[i * 3 + k];
      p.needsUpdate = true;
      o.mesh.geometry.computeVertexNormals();
      o.geo = src;
      o.ver = P.version;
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
