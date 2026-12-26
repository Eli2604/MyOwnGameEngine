/**
 * A dog's head (FEAT-377, WP-HEADCLOTH): the head editor's dog preset (faces.html, ui/headClothLab.js). Its skull and
 * muzzle sculpted of masses (render/sculpt.js: the cranium, the stop, the brows, the cheeks, the muzzle and the lower jaw,
 * the flews (the upper lips) and their dark edges hanging over the jaw, the nose's leather with its nostrils, the eyes,
 * the dropped ears, the neck and the dewlap; the numbers and colours: src/files/rules/headCloth.json presets.dog),
 * drawn in the apes' coat (render/apes.js coatMaterial and skinGeometry: the skin and its shells of hair in one draw;
 * bare skin leathery, the nose and the eyes wet and glossy, the nose and the lips' edges dark). Its skin is cloth
 * (operator/headClothFig.js SkinCloth over sim/headCloth.js): the flews, jowls, ears and dewlap loose, so a shake of
 * the head throws them and a pull with the mouse stretches them.
 *
 *   dogHeadPrims(P)       → the sculpt's prims (mirrors laid out, colours by name, × its size)
 *   buildDogHead(P)       → { group, pivot, mesh, sculpt, skin (SkinCloth), shakeT, update(dt), shake() }
 *       group: put it where the head goes; pivot: what the shake turns (about P.pivot); update(dt) a frame (the
 *       shake, the skin), shake() starts one
 */
import * as THREE from 'three';
import { sculpt } from '../render/sculpt.js';
import { skinGeometry, coatMaterial } from '../render/apes.js';
import { HEAD_CLOTH, shakeAt } from '../sim/headCloth.js';
import { SkinCloth } from '../operator/headClothFig.js';

/** The sculpt's prims for preset P (rules presets.dog). */
export function dogHeadPrims(P = HEAD_CLOTH.presets.dog) {
  const s = P.size ?? 1, C = P.colours ?? {}, out = [];
  const v = (a) => (a ? a.map((x) => x * s) : undefined);
  const one = (q, m) => {
    const flip = (a) => (a && m ? [-a[0], a[1], a[2]] : a);
    const col = typeof q.col === 'string' ? C[q.col] : q.col;
    const p = { type: q.type, k: (q.k ?? 0.02) * s, carve: !!q.carve, bone: 0, col: col ?? C.coat, fur: (q.fur ?? 0) * s, bare: q.bare ?? 0 };
    if (q.type === 'cap') Object.assign(p, { a: v(flip(q.a)), b: v(flip(q.b)), ra: q.ra * s, rb: (q.rb ?? q.ra) * s });
    else Object.assign(p, { c: v(flip(q.c)), r: v(q.r), ...(q.ax ? { ax: flip(q.ax) } : {}), ...(q.ax2 ? { ax2: flip(q.ax2) } : {}) });
    return p;
  };
  // (carves after what they cut: render/sculpt.js melts in order)
  const list = [...P.prims.filter((q) => !q.carve), ...P.prims.filter((q) => q.carve)];
  for (const q of list) {
    out.push(one(q, false));
    if (q.mirror && (q.c?.[0] || q.a?.[0] || q.b?.[0])) out.push(one(q, true));
  }
  return out;
}

/** The dog's head built (sculpted now: a few hundred ms), its skin as cloth. */
export function buildDogHead(P = HEAD_CLOTH.presets.dog) {
  const M = sculpt(dogHeadPrims(P), { cell: P.sculptCell, pad: 0.02 });
  const g = skinGeometry(M, P.shells ?? 8, 0.4, false);
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, -0.03, 0), 0.3 * (P.size ?? 1));
  const mesh = new THREE.Mesh(g, coatMaterial());
  mesh.name = 'dogHead';
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  const group = new THREE.Group(), pivot = new THREE.Group();
  group.name = 'dogHeadPreset';
  const pv = P.pivot.map((x) => x * (P.size ?? 1));
  pivot.position.fromArray(pv);
  mesh.position.set(-pv[0], -pv[1], -pv[2]);
  pivot.add(mesh);
  group.add(pivot);
  const rest = M.position.slice();
  // (the mesh's own space is the head's frame: its positions are the cloth's head-local ones)
  const skin = new SkinCloth({ geometry: g, pos: rest, n: M.vertices, P, rest, tri: M.index });
  const axis = new THREE.Vector3().fromArray(P.shake.axis).normalize();
  const D = {
    group, pivot, mesh, sculpt: M, skin, shakeT: -1,
    shake() {
      D.shakeT = 0;
    },
    /** A frame: the shake on the pivot, then the skin by the mesh's matrix. → the largest offset (m). */
    update(dt) {
      let a = 0;
      if (D.shakeT >= 0) {
        D.shakeT += dt;
        a = shakeAt(D.shakeT, P.shake);
        if (D.shakeT > P.shake.time) D.shakeT = -1;
      }
      pivot.quaternion.setFromAxisAngle(axis, a);
      group.updateMatrixWorld(true);
      return skin.step(mesh.matrixWorld, dt);
    },
  };
  return D;
}
