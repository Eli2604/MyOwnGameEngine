import * as THREE from 'three';
import { P, WEAPON_STYLE } from './rig.js';

/**
 * What is fitted to a figure's weapon (ai/attachments.js), drawn on it: the Rig's stage (rig/
 * attachPanel.js), your figure in third person (walk/walk.js) and the soldiers (render/enemies.js
 * with e.kit.attach). Small meshes in the rifle's own frame (x along the barrel from the weapon
 * bone, y up: operator/rig.js gunKit), put on the figure's rifle part (its weapon-bone space) and
 * made again only when what is fitted changes (fig.attachKey).
 *
 *  - optic: a red dot's housing, or a telescopic sight on its rings (the marksman rifle has its own)
 *  - muzzle: the suppressor's can out past the muzzle
 *  - under: a vertical foregrip, or the 40 mm launcher's tube and trigger housing
 *  - bipod (the marksman rifle and the MG have their own), light, laser
 */
const rl = (x, y, z) => new THREE.Vector3(...[0, 1, 2].map((k) => P.R.x[k] * x + P.R.y[k] * y + P.R.z[k] * z));

/** Per gun: the muzzle (x), the bore's height, the top of the receiver, the handguard's span and underside. */
function frame(kind) {
  const muzzle = kind === 'carbine' ? 0.84 : WEAPON_STYLE[kind]?.muzzle ?? 1.03;
  const hg = kind === 'carbine' ? [0.5, 0.7] : kind === 'pistol' ? [0.12, 0.2] : [0.55, Math.min(0.85, muzzle - 0.2)];
  return { muzzle, bore: kind === 'pistol' ? 0.03 : 0.02, top: kind === 'pistol' ? 0.055 : 0.068, hg, under: kind === 'pistol' ? 0 : -0.03 };
}

/** A geometry in rifle-local terms (a cylinder along x, or a box), baked into the weapon bone's. */
function bake(geo) {
  const p = geo.attributes.position, v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    p.setXYZ(i, ...rl(v.x, v.y, v.z).toArray());
  }
  geo.computeVertexNormals();
  return geo;
}
const tubeG = (r0, r1, x0, x1, y, z = 0, seg = 12) => {
  const c = new THREE.CylinderGeometry(r1, r0, x1 - x0, seg);
  c.rotateZ(-Math.PI / 2);
  c.translate((x0 + x1) / 2, y, z);
  return bake(c);
};
const boxG = (w, h, d, x, y, z = 0, rz = 0) => {
  const b = new THREE.BoxGeometry(w, h, d);
  b.rotateZ(rz);
  b.translate(x, y, z);
  return bake(b);
};

let MATS = null;
const mats = () => (MATS ??= {
  steel: new THREE.MeshStandardMaterial({ color: 0x26292c, roughness: 0.42, metalness: 0.8 }),
  poly: new THREE.MeshStandardMaterial({ color: 0x1d1e1b, roughness: 0.7, metalness: 0.1 }),
  lens: new THREE.MeshStandardMaterial({ color: 0x101820, roughness: 0.05, metalness: 0.4, emissive: 0x050a10 }),
  lamp: new THREE.MeshBasicMaterial({ color: 0xfff4d6 }),
});

/** The meshes for what is fitted (a group in weapon-bone space). */
export function attachGroup(attach = {}, kind = 'rifle') {
  const M = mats();
  const F = frame(kind);
  const g = new THREE.Group();
  g.name = 'attachments';
  const put = (geo, mat) => {
    const m = new THREE.Mesh(geo, mat);
    m.castShadow = true;
    g.add(m);
    return m;
  };
  if (attach.optic === 'scope' && kind !== 'marksman') {
    const y = F.top + 0.045;
    put(tubeG(0.018, 0.018, 0.22, 0.5, y), M.steel);
    put(tubeG(0.018, 0.026, 0.5, 0.58, y), M.steel); // the objective's bell
    put(tubeG(0.021, 0.018, 0.15, 0.22, y), M.steel); // the eyepiece
    put(boxG(0.022, 0.04, 0.03, 0.28, F.top + 0.02), M.steel); // the rings
    put(boxG(0.022, 0.04, 0.03, 0.44, F.top + 0.02), M.steel);
    put(boxG(0.02, 0.014, 0.014, 0.36, y + 0.026), M.steel); // the turrets
    put(boxG(0.02, 0.014, 0.014, 0.36, y, 0.026), M.steel);
  } else if (attach.optic === 'reddot' && kind !== 'carbine') {
    put(boxG(0.06, 0.035, 0.032, 0.33, F.top + 0.012), M.poly);
    put(boxG(0.004, 0.024, 0.022, 0.3, F.top + 0.016), M.lens);
  }
  if (attach.muzzle === 'suppressor') put(tubeG(0.019, 0.019, F.muzzle - 0.02, F.muzzle + 0.18, F.bore), M.steel);
  const [h0, h1] = F.hg;
  if (attach.under === 'gl') {
    put(tubeG(0.023, 0.023, h0 - 0.02, h1 + 0.03, F.under - 0.03), M.steel);
    put(boxG(0.07, 0.055, 0.034, h0 - 0.04, F.under - 0.045), M.steel); // its trigger housing
  } else if (attach.under === 'foregrip') put(boxG(0.032, 0.085, 0.03, (h0 + h1) / 2, F.under - 0.045, 0, 0.1), M.poly);
  if (attach.bipod && kind !== 'marksman' && kind !== 'mg') {
    put(boxG(0.03, 0.02, 0.04, h1 - 0.02, F.under - 0.008), M.steel);
    put(boxG(0.2, 0.01, 0.01, h1 + 0.08, F.under - 0.018, 0.014), M.steel);
    put(boxG(0.2, 0.01, 0.01, h1 + 0.08, F.under - 0.018, -0.014), M.steel);
  }
  if (attach.light) {
    put(tubeG(0.013, 0.015, h1 - 0.12, h1 - 0.03, F.bore - 0.005, 0.035), M.steel);
    put(tubeG(0.011, 0.011, h1 - 0.03, h1 - 0.028, F.bore - 0.005, 0.035), M.lamp);
  }
  if (attach.laser) put(boxG(0.06, 0.02, 0.018, h1 - 0.08, F.bore - 0.005, -0.035), M.poly);
  return g;
}

/**
 * Fit a figure's weapon (operator/rig.js OperatorFigure: its rifle part, its primary's own mesh a
 * child of it) with what is fitted. Returns the group, or null (no weapon).
 */
export function attachToFigure(fig, attach = {}, kind = fig?.primaryKind ?? 'rifle') {
  const host = fig?.parts?.rifle;
  if (!host) return null;
  const old = host.getObjectByName('attachments');
  if (old) {
    host.remove(old);
    old.traverse((o) => o.geometry?.dispose());
  }
  const g = attachGroup(attach, kind);
  host.add(g);
  fig.attachKey ??= '';
  return g;
}
