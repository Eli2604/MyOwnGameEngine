import * as THREE from 'three';
import { drawsFrom } from './objectFiles.js';
import { VoxelShell } from './voxelShell.js';

/** The spaceship's file (FEAT-200): her hull, bulkheads, windows and fittings, made on her voxels as her place puts her. */
export const SPACESHIP_OBJECT = 'vehicles/air/spaceship';
drawsFrom(SPACESHIP_OBJECT);
/** Where her file's faces lie on the voxels: her origin at these, on a grid of H (her place: x 17.5, z 6.5; voxels of 0.2 m). */
const AT = [17.5, 0.2, 6.5];
const H = 0.2;

/**
 * The spaceship (library/models/spaceship.json) drawn from her file over her hidden voxels (render/voxelShell.js: where
 * she is holed, burnt or charred the file gives way to them). Her doors are drawn by render/doors.js. Elsewhere
 * than where her file was made (another size of voxel, another place on the grid, turned) she is her voxels.
 */
export class SpaceshipDrawing extends VoxelShell {
  constructor(pr, world) {
    const p = pr.p ?? [0, 0, 0];
    const on = (a) => Math.abs((p[a] - AT[a]) / H - Math.round((p[a] - AT[a]) / H)) < 1e-3;
    const fits = Math.abs(world.h - H) < 1e-6 && on(0) && on(1) && on(2) && Math.abs(Math.sin(pr.heading ?? 0)) < 1e-6 && Math.cos(pr.heading ?? 0) > 0;
    super(world, pr.owner, SPACESHIP_OBJECT, { at: p, heading: pr.heading ?? 0, fits });
    this.pr = pr;
  }

  build() {
    super.build();
    // (what is all inside her hull throws no shadow of the sun: her hull's does; ~a dozen draws fewer)
    const box = new THREE.Box3();
    this.group.traverse((o) => {
      if (!o.isMesh) return;
      box.setFromObject(o);
      if (box.min.x > -14.8 && box.max.x < 14.8 && box.min.z > -4.3 && box.max.z < 4.3 && box.min.y > 0.7 && box.max.y < 4.8) o.castShadow = false;
    });
  }
}
