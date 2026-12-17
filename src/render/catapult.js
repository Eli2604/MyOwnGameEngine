import * as THREE from 'three';
import { cupAt } from '../sim/catapult.js';
import { RigPointLight } from './lightRig.js';
import { freeGeometry } from './rendererSet.js';
import { matUnique } from './materials.js';
import { drawsFrom, objectModel, objectFileReady, loadObjectFiles } from './objectFiles.js';
import { VoxelShell } from './voxelShell.js';

/**
 * The catapults as seen (sim/catapult.js): the throwing arm on its axle, turning with the shot
 * (hauled down, loosed, slamming into the crossbar), its cup, the bolt in it (its head glowing and
 * burning once lit), the windlass's rope to the arm while it is wound, a pile of bolts; and what the
 * crew carry: a bolt in the loader's hands, a torch in the torch man's.
 *
 * Drawn from their files (FEAT-200, PLAN3 GX): the arm, its cup and its axle (vehicles/siege/catapult-arm, made for an arm
 * of ARM_MADE m: its beam fitted to each catapult's length, its cup moved to its end), the bolt (vehicles/siege/catapult-bolt:
 * shaft, iron head and the tow behind it, one material for all the tow, lit together) and the torch's handle
 * (vehicles/siege/catapult-torch; its flame a glow of the fire's), and its frame over its hidden voxels (vehicles/siege/catapult-frame:
 * beams, wheels, uprights, crossbar, windlass; render/voxelShell.js: where they burn or are blown away the file gives way
 * to them); the pile of bolts as bolts. Before their files are read: nothing, then drawn.
 */

const ARM = 'vehicles/siege/catapult-arm';
const BOLT = 'vehicles/siege/catapult-bolt';
const TORCH = 'vehicles/siege/catapult-torch';
const FRAME = 'vehicles/siege/catapult-frame';
export const CATAPULT_OBJECTS = [ARM, BOLT, TORCH, FRAME];
drawsFrom(...CATAPULT_OBJECTS);
/** The arm's length its file is made at (from the axle to the cup; the beam runs on 0.4 m behind the axle). */
const ARM_MADE = 4;

/** The arm's beam for a length: its file's points along it stretched from its foot (0.4 behind the axle) to the cup. */
function armBeam(geo, len) {
  const g = geo.clone();
  const p = g.attributes.position;
  const k = (len + 0.4) / (ARM_MADE + 0.4);
  for (let i = 0; i < p.count; i++) p.setY(i, -0.4 + (p.getY(i) + 0.4) * k);
  g.computeBoundingSphere();
  g.computeBoundingBox();
  return g;
}

export class CatapultRenderer {
  constructor(parent) {
    this.group = new THREE.Group();
    parent.add(this.group);
    this.items = [];
    this.tow = null; // (the tow's material: one for every bolt drawn, lit with the shot)
  }

  bolt() {
    const M = objectModel(BOLT);
    const g = M.group;
    const tow = M.meshesOf('Tow');
    for (const m of tow) {
      const S = m.material.userData.matSrc;
      this.tow ??= S ? matUnique(S.kind, S.opts) : m.material.clone();
      m.material = this.tow;
    }
    g.userData.tow = tow[0];
    return g;
  }

  setWorld(world) {
    this.world = world;
    for (const it of this.items) freeGeometry(it.g); // (its own geometry let go: the arm's beam; the files' shared)
    this.items = [];
    if (!world?.catapults?.length) return;
    if (!CATAPULT_OBJECTS.every(objectFileReady)) {
      loadObjectFiles(CATAPULT_OBJECTS).then(() => this.world === world && this.setWorld(world));
      return;
    }
    for (const C of world.catapults) {
      const g = new THREE.Group();
      // the arm: on a pivot at its axle, its length up the arm's y; the cup at its end
      const A = objectModel(ARM);
      const pivot = A.group;
      pivot.position.set(...C.pivot);
      pivot.rotation.order = 'YXZ'; // (turned to face its way, then the arm tilted about the axle)
      pivot.rotation.y = Math.atan2(C.fwd[0], C.fwd[2]);
      for (const m of A.meshesOf('Arm')) m.geometry = armBeam(m.geometry, C.arm);
      A.pieces.get('Cup').position.y += C.arm - ARM_MADE;
      const bolt = this.bolt();
      bolt.position.y = C.arm + 0.05;
      bolt.rotation.x = -Math.PI / 2;
      pivot.add(bolt);
      // the windlass's rope to the arm
      const rope = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]), new THREE.LineBasicMaterial({ color: 0x9a8560 }));
      // the pile of bolts
      const pile = new THREE.Group();
      for (let k = 0; k < 7; k++) {
        const b = this.bolt();
        b.position.set(C.pile[0] + C.across[0] * ((k % 4) - 1.5) * 0.18, C.pile[1] + 0.05 + Math.floor(k / 4) * 0.06, C.pile[2] + C.across[2] * ((k % 4) - 1.5) * 0.18);
        b.rotation.y = Math.atan2(C.fwd[0], C.fwd[2]);
        pile.add(b);
      }
      // a light for the burning head
      const glow = new RigPointLight(0xff7a30, 0, 6, 2);
      // its frame: its origin under the axle, 0.5 m behind it
      const heading = Math.atan2(C.fwd[0], C.fwd[2]);
      const at = [C.pivot[0] + C.fwd[0] * 0.5, C.pivot[1] - 1.5, C.pivot[2] + C.fwd[2] * 0.5];
      const frame = new VoxelShell(world, C.owner, FRAME, { at, heading });
      frame.group.position.set(...at);
      frame.group.rotation.y = heading;
      g.add(pivot, rope, pile, glow, frame.group);
      this.group.add(g);
      this.items.push({ C, g, pivot, bolt, rope, glow, frame, carried: new Map() });
    }
  }

  update(time) {
    const w = this.world;
    if (!w) return;
    const dt = Math.min(1, Math.max(0, time - (this.time ?? time)));
    this.time = time;
    for (const it of this.items) {
      const C = it.C;
      it.frame.update(dt);
      const th = ((C.theta ?? 30) * Math.PI) / 180;
      it.pivot.rotation.x = th;
      // the bolt in the cup: from its loading to its loosing
      const inCup = C.loaded && !C.released && C.state !== 'rest';
      it.bolt.visible = !!inCup;
      const lit = inCup && C.lit;
      if (this.tow) this.tow.emissiveIntensity = lit ? 2.5 + Math.sin(time * 17) * 0.6 : 0;
      it.glow.intensity = lit ? 2.5 : 0;
      if (lit) it.glow.position.set(...cupAt(C, C.theta));
      // the rope from the windlass to the arm's end while it is wound down
      const wound = C.state === 'wind' || C.state === 'light' || C.state === 'call';
      it.rope.visible = wound;
      if (wound) {
        const a = it.rope.geometry.attributes.position;
        const tip = cupAt(C, C.theta);
        a.setXYZ(0, ...C.windlass);
        a.setXYZ(1, tip[0], tip[1] - 0.1, tip[2]);
        a.needsUpdate = true;
      }
      // what the crew carry
      for (const e of w.enemies ?? []) {
        if (!e.catapultCrew) continue;
        let m = it.carried.get(e);
        const what = e.carrying;
        if (!what) {
          if (m) m.visible = false;
          continue;
        }
        if (!m || m.userData.what !== what) {
          if (m) it.g.remove(m);
          m = what === 'bolt' ? this.bolt() : objectModel(TORCH).group;
          if (what === 'torch') {
            // (its flame: a glow of the fire's, not a model)
            const fl = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffa040 }));
            fl.position.y = 0.33;
            m.add(fl);
          }
          m.userData.what = what;
          it.g.add(m);
          it.carried.set(e, m);
        }
        m.visible = true;
        // (in his hands in front of him)
        const yaw = e.yaw ?? 0;
        m.position.set(e.p[0] + Math.sin(yaw) * 0.35, e.p[1] + 1.05, e.p[2] + Math.cos(yaw) * 0.35);
        m.rotation.set(0, yaw + Math.PI / 2, what === 'torch' ? 0.3 : 0);
      }
    }
  }
}
