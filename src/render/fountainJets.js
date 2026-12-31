import * as THREE from 'three';
import { mat } from './materials.js';
import { fileShape, loadFileShapes, drawsShapesFrom } from './fileShapes.js';

/**
 * The garden fountains (library/models/waterJet.json, w.waterJets: the gravity lab's, the time lab's) drawn from the library's
 * props/city/garden-fountain (that model at its defaults: a basin of 1 m and a stone rim of 0.15 m, FILE_R its outer
 * radius) over their voxels, which the model hides (simulated still: the basin holds its water, a blast breaks it):
 * its stone basin and its bronze nozzle, at the jet's size across (FEAT-261: they were drawn as their voxels, a
 * stair-stepped ring). The water is the water's (render/waterSurface.js basinsOf: one round sheet across the pull),
 * its drops and globes render/zoneFx.js's.
 */
export const FOUNTAIN_FILE = { id: 'props/city/garden-fountain', r: 1.15, pieces: { Basin: 'stone', Nozzle: 'brass' } };
drawsShapesFrom(FOUNTAIN_FILE.id);

export class FountainJetRenderer {
  constructor(parent) {
    this.group = new THREE.Group();
    this.group.name = 'fountainJets';
    parent.add(this.group);
    this.m = { stone: mat('stone', {}), brass: mat('brass', {}) };
    this.items = new Map();
  }

  build(J) {
    const B = J.basin;
    const g = new THREE.Group();
    const s = (B.r + (B.lining ?? 0.15)) / FOUNTAIN_FILE.r;
    for (const [piece, look] of Object.entries(FOUNTAIN_FILE.pieces)) {
      const m = new THREE.Mesh(fileShape(FOUNTAIN_FILE.id, piece) ?? new THREE.BufferGeometry(), this.m[look]);
      m.scale.set(s, 1, s);
      m.castShadow = m.receiveShadow = true;
      m.userData.shared = true;
      if (!m.geometry.attributes.position) loadFileShapes(FOUNTAIN_FILE.id).then(() => (m.geometry = fileShape(FOUNTAIN_FILE.id, piece) ?? m.geometry));
      g.add(m);
    }
    g.position.set(B.c[0], B.c[1] - (B.base ?? 0), B.c[2]);
    this.group.add(g);
    return g;
  }

  update(world) {
    const seen = new Set();
    for (const J of world?.waterJets ?? []) {
      if (!J.basin?.depth) continue; // (a jet of another model: drawn by its own)
      seen.add(J);
      if (!this.items.has(J)) this.items.set(J, this.build(J));
    }
    for (const [J, g] of this.items)
      if (!seen.has(J)) {
        this.group.remove(g);
        this.items.delete(J);
      }
  }
}
