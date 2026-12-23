import * as THREE from 'three';
import { VillageDrawing, villageMaterial } from './villageDrawing.js';
import { partsFromDrawing } from './villageKit.js';
import { assembledDrawing } from '../models/buildingFile.js';
import { cityDoorPose } from '../world/gen/city/cityRig.js';

/**
 * A city building drawn as a model over its hidden voxels (render/villageDrawing.js: its parts follow the
 * voxels as they char, burn away or fall; the voxels stay the simulation and the colliders).
 *
 * On the city's metre grid a building's walls, windows and roofs were a staircase of 1 m voxels. Its file
 * holds the assembled mesh of its pieces (models/buildingFile.js assembledDrawing), so it is drawn as that,
 * a part of its own material each: concrete, brick, plaster, the windows' glass, the roof's tiles.
 *
 *   const d = new CityDrawing(pr, world)   (pr.type 'cityDrawing': its params { file, ctx })
 */
const KEY = {
  concrete: 'concrete',
  brick: 'brick',
  plaster: 'plaster',
  glass: 'glassPane',
  plastic: 'plastic',
  wood: 'wood',
  steel: 'steel',
  aluminium: 'aluminium',
  tiles: 'tile',
  tile: 'tile',
  stone: 'stone',
  ashlar: 'ashlar',
};

export class CityDrawing extends VillageDrawing {
  constructor(pr, world) {
    const D = pr.params?.file ? assembledDrawing(pr.params.file, pr.params.ctx ?? {}) : null;
    if (!D) console.warn(`city: no drawing for ${pr.params?.file}`);
    // (a palette key each part: its sim material's look; render/villageDrawing.js PALETTE)
    if (D) for (const q of D.pieces) q.key = KEY[q.key] ?? q.key;
    super({ ...pr, kind: 'cityBuilding' }, world, D ? { parts: partsFromDrawing(D) } : null);
    this.group.name = `city:${pr.params?.file ?? 'building'}`;
    // (its doors' leaves: a panel each, posed by the hinge the physics engine drives, src/world/gen/city/cityRig.js)
    this.leaves = [];
    const wood = villageMaterial('wood', false, (pr.p?.[1] ?? 0) + 0.02);
    for (const d of cityDoorPose(world?.cityRig, pr)) {
      const g = new THREE.BoxGeometry(d.half[0] * 2, d.half[1] * 2, d.half[2] * 2);
      const mesh = new THREE.Mesh(g, wood);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.group.add(mesh);
      this.leaves.push({ door: d.door, mesh });
    }
  }

  /** Its leaves at their hinges' poses (src/world/gen/city/cityRig.js: the door's body). */
  update(dt = 0) {
    super.update(dt);
    if (!this.leaves.length) return;
    const pose = cityDoorPose(this.world?.cityRig, this.pr);
    for (const leaf of this.leaves) {
      const p = pose.find((q) => q.door === leaf.door);
      if (!p) continue;
      leaf.mesh.position.set(p.position[0], p.position[1], p.position[2]);
      leaf.mesh.quaternion.set(p.quaternion[0], p.quaternion[1], p.quaternion[2], p.quaternion[3]);
      // (shut, the doorway's own voxels are the door: the leaf would only sit inside them)
      leaf.mesh.visible = Math.abs(p.angle) > 0.02;
    }
  }
}

