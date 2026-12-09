import * as THREE from 'three';
import { mat } from './materials.js';

/**
 * Close combat drawn (PLAN3 ES; sim/closeCombat.js): the knives and pistols lying loose on the floor
 * (struck or kicked out of a hand, kicked away across it), and the weapon in a fighter's hand that
 * the close-combat code says he holds (m.ccHeld: a fight pair's man, the one who took it) and the
 * pistol in his holster (m.ccHolster). Loose ones redrawn only when they change (w.ccLoose.ver).
 */
const steel = () => mat('steel', { color: '#9aa0a6', rough: 0.3, metal: 0.9 });
const dark = () => mat('gunmetal', { color: '#1d1f21', rough: 0.45, metal: 0.7 });
const grip = () => mat('rubber', { color: '#151515', rough: 0.85 });

/** A knife, its blade along +y out of the grip (the frame of the rig's knife in the fist), its flat in z. */
export function knifeMesh() {
  const g = new THREE.Group();
  g.name = 'ccKnife';
  const add = (geo, m, x, y, z = 0) => {
    const o = new THREE.Mesh(geo, m);
    o.position.set(x, y, z);
    o.castShadow = true;
    g.add(o);
    return o;
  };
  add(new THREE.BoxGeometry(0.026, 0.16, 0.004), steel(), 0.002, 0.14);
  add(new THREE.ConeGeometry(0.0135, 0.03, 4), steel(), 0.002, 0.235).scale.set(1, 1, 0.2);
  add(new THREE.BoxGeometry(0.055, 0.008, 0.017), dark(), 0, 0.058);
  add(new THREE.CylinderGeometry(0.0125, 0.0135, 0.11, 10), grip(), 0, 0);
  return g;
}
/** A pistol in the same frame: the grip along y in the fist, the slide and barrel forward along +x. */
export function pistolMesh() {
  const g = new THREE.Group();
  g.name = 'ccPistol';
  const add = (geo, m, x, y, z = 0) => {
    const o = new THREE.Mesh(geo, m);
    o.position.set(x, y, z);
    o.castShadow = true;
    g.add(o);
    return o;
  };
  add(new THREE.BoxGeometry(0.03, 0.11, 0.028), grip(), -0.008, 0).rotation.z = 0.25;
  add(new THREE.BoxGeometry(0.19, 0.032, 0.026), dark(), 0.06, 0.07);
  add(new THREE.BoxGeometry(0.05, 0.014, 0.02), dark(), 0.04, 0.045); // (the trigger guard)
  return g;
}

export class CloseCombatRenderer {
  constructor(scene) {
    this.group = new THREE.Group();
    this.group.name = 'closeCombat';
    scene.add(this.group);
    this.items = new Map(); // loose item id → its mesh
    this.ver = -1;
    this.world = null;
  }
  setWorld(w) {
    this.world = w;
    for (const m of this.items.values()) this.group.remove(m);
    this.items.clear();
    this.ver = -1;
  }
  /** The loose weapons where the sim has them (only on a change). */
  update(w = this.world) {
    const L = w?.ccLoose;
    if (!L || L.ver === this.ver) return;
    this.ver = L.ver;
    const seen = new Set();
    for (const it of L.items) {
      seen.add(it.id);
      let m = this.items.get(it.id);
      if (!m) {
        m = it.kind === 'pistol' ? pistolMesh() : knifeMesh();
        // (lying flat: its own z up; turned to its yaw about the vertical)
        m.rotation.order = 'YXZ';
        this.items.set(it.id, m);
        this.group.add(m);
      }
      m.position.set(it.p[0], it.p[1] + (it.kind === 'pistol' ? 0.013 : 0.004), it.p[2]);
      m.rotation.set(-Math.PI / 2, it.yaw, 0);
    }
    for (const [id, m] of this.items)
      if (!seen.has(id)) {
        this.group.remove(m);
        this.items.delete(id);
      }
  }
  dispose() {
    this.setWorld(null);
    this.group.parent?.remove(this.group);
  }
}

/**
 * The weapon a fighter holds as the close-combat code has it (e.ccHeld, e.ccHolster), on his figure
 * f (operator/rig.js OperatorFigure): the rig's own knife in his fist (holdKnife), a pistol in his
 * fist (in the knife's frame), the rig's sidearm pistol in its holster. Nothing for a man the code
 * does not hold a weapon for (undefined: the rig's own weapons, as the AI drives them).
 */
export function showHeld(f, e) {
  if (!f?.bones?.handR || (e.ccHeld === undefined && e.ccHolster === undefined)) return;
  const key = `${e.dead ? '' : e.ccHeld ?? ''}|${!!e.ccHolster}`;
  if (f.ccShown === key) return;
  f.ccShown = key;
  const held = e.dead ? null : e.ccHeld;
  // the knife: the rig's own, in his fist or (hidden) in its sheath
  const k = f.parts?.knife;
  if (k && !k.userData.pivot) {
    if (held === 'knife') {
      f.holdKnife?.(true);
      k.visible = true;
    } else if (k.parent === f.bones.handR) {
      f.holdKnife?.(false);
      k.visible = false;
    }
  }
  // a pistol in his fist
  if (held === 'pistol') {
    if (!f.ccPistol) {
      f.ccPistol = pistolMesh();
      const T = f.A?.knifeHand;
      if (T) {
        f.ccPistol.position.copy(T.p);
        f.ccPistol.quaternion.copy(T.q);
      }
    }
    if (f.ccPistol.parent !== f.bones.handR) f.bones.handR.add(f.ccPistol);
    f.ccPistol.visible = true;
  } else if (f.ccPistol) f.ccPistol.visible = false;
  // the one in his holster
  if (e.ccHolster && f.setSidearm) f.setSidearm('pistol');
  if (f.parts?.sidePistol && f.parts.sidePistol.parent === f.bones.hips) f.parts.sidePistol.visible = !!e.ccHolster;
}
