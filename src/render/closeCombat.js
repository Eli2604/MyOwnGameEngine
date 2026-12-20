import * as THREE from 'three';
import { objectModel, wantObjectFile, drawsFrom } from './objectFiles.js';

/**
 * Close combat drawn (PLAN3 ES; sim/closeCombat.js): the knives and pistols lying loose on the floor
 * (struck or kicked out of a hand, kicked away across it), and the weapon in a fighter's hand that
 * the close-combat code says he holds (m.ccHeld) and the pistol in his holster (m.ccHolster).
 *
 * The weapons are the library's models (FEAT-200): kit/weapons/dagger (the fighting knife) and
 * kit/weapons/pistol, drawn from their files in the grip's frame (the fist round the origin, the
 * blade or the barrel out of it, up +y). The loose ones are redrawn only when they change
 * (w.ccLoose.ver). What a man holds is his rig's (operator/rig.js setCloseCombatWeapon): the knife
 * out of its sheath into his fist, the pistol in his fist, the sidearm in its holster, and the
 * clips that go with them (knifeReady, stab, pistolHold).
 */
export const CC_KNIFE = 'kit/weapons/dagger';
export const CC_PISTOL = 'kit/weapons/pistol';
drawsFrom(CC_KNIFE, CC_PISTOL);

/** Where the fist closes on the pistol in its file's frame (the middle of the grip; the barrel along +x, up +y). */
const PISTOL_GRIP = [0.05, 0.045, 0];

/** A library object as a group in the grip's frame: at once where its file is read (node), else when its file comes. */
function gripModel(id, place = null) {
  const g = new THREE.Group();
  const put = (M) => {
    if (!M) return;
    const inner = new THREE.Group();
    inner.add(M.group);
    place?.(inner);
    inner.traverse((m) => {
      if (m.isMesh) (m.castShadow = true), (m.receiveShadow = false);
    });
    g.add(inner);
  };
  const M = objectModel(id);
  if (M) put(M);
  else wantObjectFile(id).then(() => put(objectModel(id))).catch((e) => console.warn('close-combat model', id, e?.message ?? e));
  return g;
}

/** A knife in the grip's frame: the fist round the origin, the blade up +y out of the fist, an edge +x (kit/weapons/dagger). */
export function knifeModel() {
  const g = gripModel(CC_KNIFE);
  g.name = 'ccKnife';
  return g;
}

/** A pistol in the same frame: the fist round the grip at the origin, the slide and barrel along +x (kit/weapons/pistol). */
export function pistolModel() {
  const g = gripModel(CC_PISTOL, (inner) => inner.position.set(PISTOL_GRIP[0], PISTOL_GRIP[1], PISTOL_GRIP[2]));
  g.name = 'ccPistol';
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
        m = it.kind === 'pistol' ? pistolModel() : knifeModel();
        // (lying flat: its own z up; turned to its yaw about the vertical)
        m.rotation.order = 'YXZ';
        this.items.set(it.id, m);
        this.group.add(m);
      }
      m.position.set(it.p[0], it.p[1] + (it.kind === 'pistol' ? 0.016 : 0.004), it.p[2]);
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
 * f (operator/rig.js OperatorFigure): its rig sets the weapon in his hand (the knife out of its
 * sheath, the pistol from its library model) or in its holster, and the clips that go with it.
 * Nothing for a man the code does not hold a weapon for (undefined: the rig's own weapons, as the
 * AI drives them).
 */
export function showHeld(f, e) {
  if (!f?.bones?.handR || (e.ccHeld === undefined && e.ccHolster === undefined)) return;
  const held = e.dead ? null : e.ccHeld ?? null;
  const holster = !!e.ccHolster;
  const key = `${held ?? ''}|${holster}`;
  if (f.ccShown === key) return;
  f.ccShown = key;
  f.setCloseCombatWeapon?.(held, holster);
}
