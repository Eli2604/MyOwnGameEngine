import * as THREE from 'three';
import { P, WEAPON_STYLE } from './rig.js';
import { mat } from '../render/materials.js';

/**
 * What is fitted to a figure's weapon (ai/attachments.js), drawn on it: the Rig's stage (rig/
 * attachPanel.js), your figure in third person (player/walk.js) and the soldiers (render/enemies.js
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

/**
 * Per gun: the muzzle (x), the bore's height, the top of the receiver, the handguard's span and underside.
 * The rifle is the sculpted one (operator/sculpt.js gFront, gReceiver): its bore at 0.045, the rail's
 * top at 0.1, the handguard from 0.48 to 0.77 with its underside at 0.01, the flash hider's end at 0.99.
 * It was given the box-built guns' frame (the bore at 0.02, the top at 0.068): the suppressor hung
 * under the barrel, the red dot sank into the rail, and the launcher lay a hand's breadth under the
 * handguard, behind the foregrip and the laser, where it could not be made out.
 */
export function frame(kind) {
  if (kind === 'rifle' || kind === 'mg') return { muzzle: kind === 'mg' ? 1.1 : 0.99, bore: 0.045, top: 0.1, hg: [0.48, 0.77], under: 0.01, sculpt: true };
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
  steel: mat('gunmetal', { color: 0x26292c, rough: 0.42, wear: 0.25 }),
  poly: mat('plasticMatte', { color: 0x1d1e1b, rough: 0.7 }),
  lens: mat('glass', { color: 0x101820, rough: 0.05, metal: 0.4, opacity: 1, transparent: false, emissive: 0x050a10 }),
  lamp: new THREE.MeshBasicMaterial({ color: 0xfff4d6 }),
  // (the launcher: anodised olive-grey, so it reads against the rifle's black and tan)
  gl: mat('gunmetal', { color: 0x484d3e, rough: 0.5, metal: 0.5, wear: 0.2 }),
});

/**
 * The meshes for what is fitted (a group in weapon-bone space). o.hollow: the red dot without its
 * glass (the first-person viewmodel looks through it: player/view/viewModel.js).
 */
export function attachGroup(attach = {}, kind = 'rifle', o = {}) {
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
    const o = F.sculpt ? -0.08 : 0; // (on the sculpted rifle: back off its laser box on the rail's front)
    put(tubeG(0.018, 0.018, 0.22 + o, 0.5 + o, y), M.steel);
    put(tubeG(0.018, 0.026, 0.5 + o, 0.58 + o, y), M.steel); // the objective's bell
    put(tubeG(0.021, 0.018, 0.15 + o, 0.22 + o, y), M.steel); // the eyepiece
    put(boxG(0.022, 0.04, 0.03, 0.28 + o, F.top + 0.02), M.steel); // the rings
    put(boxG(0.022, 0.04, 0.03, 0.44 + o, F.top + 0.02), M.steel);
    put(boxG(0.02, 0.014, 0.014, 0.36 + o, y + 0.026), M.steel); // the turrets
    put(boxG(0.02, 0.014, 0.014, 0.36 + o, y, 0.026), M.steel);
  } else if (attach.optic === 'reddot' && kind !== 'carbine') {
    // (a hood round the line of sight, open front and back: the base, the sides, the top; the glass)
    put(boxG(0.06, 0.006, 0.032, 0.33, F.top + 0.003), M.poly);
    put(boxG(0.06, 0.03, 0.004, 0.33, F.top + 0.02, 0.014), M.poly);
    put(boxG(0.06, 0.03, 0.004, 0.33, F.top + 0.02, -0.014), M.poly);
    put(boxG(0.06, 0.005, 0.032, 0.33, F.top + 0.036), M.poly);
    if (!o.hollow) put(boxG(0.003, 0.026, 0.024, 0.31, F.top + 0.02), M.lens);
  }
  if (attach.muzzle === 'suppressor') put(tubeG(0.019, 0.019, F.muzzle - 0.02, F.muzzle + 0.18, F.bore), M.steel);
  const [h0, h1] = F.hg;
  if (attach.under === 'gl') {
    // the 40 mm launcher (an M203's kind): its barrel (a 40 mm bore, ~55 mm across) hung close
    // under the handguard on a mount, the breech and receiver behind it with its own trigger and
    // guard, a ring at the muzzle; a leaf sight folded on the rail (its range by your pitch: player/view/scopeView.js)
    const r = 0.028, y = F.under - r - 0.006;
    put(tubeG(r, r, h0 - 0.01, h1 + 0.04, y, 0, 18), M.gl); // the barrel
    put(tubeG(r + 0.004, r + 0.004, h1 + 0.02, h1 + 0.045, y, 0, 18), M.poly); // the muzzle ring
    put(tubeG(0.0185, 0.0185, h1 + 0.044, h1 + 0.046, y, 0, 18), M.lens); // the bore's dark mouth
    put(boxG(h1 - h0 - 0.04, 0.012, 0.03, (h0 + h1) / 2, F.under - 0.004), M.steel); // the mount along the handguard
    put(boxG(0.09, 0.05, 0.05, h0 - 0.05, y - 0.004), M.gl); // the breech and receiver
    put(boxG(0.02, 0.045, 0.012, h0 - 0.075, y - 0.045, 0, 0.25), M.poly); // its trigger
    put(boxG(0.06, 0.006, 0.02, h0 - 0.065, y - 0.068), M.steel); // the trigger guard
    put(boxG(0.006, 0.03, 0.02, h0 - 0.035, y - 0.052), M.steel);
    put(boxG(0.03, 0.022, 0.026, F.sculpt ? 0.64 : h0 + 0.05, F.top + 0.01), M.steel); // the leaf sight, folded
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
