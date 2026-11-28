import * as THREE from 'three';

/**
 * Your arms and weapon in first person (walk/walk.js updateGun builds the gun; this fits what is on
 * it: ai/attachments.js). The gun's own frame: the barrel along −z, y up, the receiver at 0, the
 * muzzle at z ≈ −0.56. Made again only when what is fitted changes (walk.js keeps the key).
 *
 *  - the optic: the red dot's hood (the gun's own, shown or hidden), a telescopic sight on its rings
 *  - the suppressor on the muzzle (the flash moved out to its end)
 *  - the launcher's tube and trigger housing under the handguard, or a vertical foregrip
 *  - the bipod's legs folded along the handguard, a light and a laser on its sides
 *  - your sleeves and gloves on the grip and the handguard (once)
 */
const steel = () => new THREE.MeshStandardMaterial({ color: 0x24272b, roughness: 0.45, metalness: 0.7 });
const poly = () => new THREE.MeshStandardMaterial({ color: 0x33362e, roughness: 0.8, metalness: 0.1 });

function tube(r0, r1, z0, z1, x, y, mat, seg = 14) {
  const c = new THREE.CylinderGeometry(r1, r0, Math.abs(z1 - z0), seg);
  c.rotateX(-Math.PI / 2);
  const m = new THREE.Mesh(c, mat);
  m.position.set(x, y, (z0 + z1) / 2);
  return m;
}
function box(sx, sy, sz, x, y, z, mat, rx = 0) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), mat);
  m.position.set(x, y, z);
  m.rotation.x = rx;
  return m;
}

/** Your forearms and gloves holding it (added once). */
function fitArms(g) {
  if (g.userData.arms) return;
  const sleeve = new THREE.MeshStandardMaterial({ color: 0x4d5130, roughness: 0.92 });
  const glove = new THREE.MeshStandardMaterial({ color: 0x1b1b1a, roughness: 0.95 });
  const arms = new THREE.Group();
  arms.name = 'arms';
  // right: the hand round the pistol grip, the forearm back towards you
  const rf = box(0.075, 0.075, 0.32, 0.035, -0.135, 0.24, sleeve, -0.42);
  const rh = box(0.05, 0.07, 0.07, 0.004, -0.085, 0.085, glove, -0.35);
  // left: the hand under the handguard, the forearm down and out
  const lf = box(0.075, 0.075, 0.34, -0.085, -0.17, -0.12, sleeve, -0.55);
  lf.rotation.y = -0.45;
  const lh = box(0.06, 0.05, 0.08, -0.012, -0.06, -0.27, glove);
  arms.add(rf, rh, lf, lh);
  g.add(arms);
  g.userData.arms = arms;
}

/** Fit the attachments (ai/attachments.js normalized) on the first-person gun group g. */
export function fitViewModel(g, attach = {}, kind = 'rifle') {
  fitArms(g);
  for (const c of g.children.filter((c) => c.userData.att)) {
    g.remove(c);
    c.traverse?.((o) => o.geometry?.dispose());
  }
  const add = (m) => {
    m.userData.att = true;
    g.add(m);
    return m;
  };
  const S = steel(), Pm = poly();
  // the gun's own red dot (its hood, glass and dot sit above y 0.05): only with a red dot fitted
  for (const c of g.children) if (!c.userData.att && c !== g.userData.arms && c.position.y > 0.05) c.visible = attach.optic === 'reddot';
  if (attach.optic === 'scope') {
    add(tube(0.017, 0.017, 0.07, -0.17, 0, 0.082, S));
    add(tube(0.017, 0.025, -0.17, -0.24, 0, 0.082, S)); // the objective's bell
    add(tube(0.02, 0.017, 0.13, 0.07, 0, 0.082, S)); // the eyepiece
    add(box(0.03, 0.03, 0.022, 0, 0.055, 0.02, S)); // the rings
    add(box(0.03, 0.03, 0.022, 0, 0.055, -0.12, S));
    add(box(0.012, 0.012, 0.02, 0.022, 0.082, -0.05, S)); // the turret
    add(box(0.012, 0.012, 0.02, 0, 0.104, -0.05, S));
  }
  const muzzleZ = -0.57;
  const flash = g.userData.flash, fl = g.userData.flashLight;
  if (attach.muzzle === 'suppressor') {
    add(tube(0.017, 0.017, muzzleZ + 0.01, muzzleZ - 0.17, 0, 0.004, S));
    if (flash) flash.position.z = -0.84;
    if (fl) fl.position.z = -0.86;
  } else {
    if (flash) flash.position.z = -0.66;
    if (fl) fl.position.z = -0.7;
  }
  if (attach.under === 'gl') {
    add(tube(0.021, 0.021, -0.14, -0.42, 0, -0.058, S));
    add(box(0.03, 0.05, 0.06, 0, -0.072, -0.11, S)); // its trigger housing
    add(box(0.03, 0.012, 0.02, 0, -0.03, -0.29, S)); // the mount
  } else if (attach.under === 'foregrip') add(box(0.026, 0.085, 0.032, 0, -0.075, -0.3, Pm, 0.1));
  if (attach.bipod) {
    add(box(0.008, 0.008, 0.19, 0.011, -0.045, -0.44, S));
    add(box(0.008, 0.008, 0.19, -0.011, -0.045, -0.44, S));
    add(box(0.03, 0.016, 0.025, 0, -0.035, -0.35, S));
  }
  if (attach.light) {
    add(tube(0.012, 0.014, -0.3, -0.39, 0.036, 0.002, S));
    add(new THREE.Mesh(new THREE.CircleGeometry(0.012, 12), new THREE.MeshBasicMaterial({ color: 0xfff6d8 }))).position.set(0.036, 0.002, -0.391);
  }
  if (attach.laser) {
    add(box(0.018, 0.02, 0.05, -0.036, 0.0, -0.33, Pm));
  }
  // a marksman rifle's longer barrel
  if (kind === 'marksman') add(tube(0.0095, 0.0105, -0.56, -0.66, 0, 0.004, S));
  return g;
}
