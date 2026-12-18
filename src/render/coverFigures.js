import * as THREE from 'three';
import { partFigure, partFigureSettled } from '../objects/figureCache.js';

/**
 * The ground cover's and the web spider's shapes from their files (FEAT-200, PLAN3 HN): figure.glb beside their 📦
 * objects (objects/figureFile.js), a geometry a kind as the renderers instance it (position, normal, color, its
 * triangles; metres, standing on y 0), made by scripts/creatureFigures/makeGroundCover.mjs from the code that built
 * them (render/groundCoverMeshes.js, deleted) and held to it to the bit:
 *
 *   nature/plants/mushrooms     flyAgaric, porcini, chanterelle, honey, champignon, bracket (render/groundCover.js; the
 *                               honey fungus round a tree's foot: render/treeDetail.js)
 *   nature/plants/grass-tufts   tussock, seedHeads, sedge, fescue
 *   nature/plants/flower-bed    daisy, poppy, cornflower, buttercup, bluebell, clover, foxglove; data.refH: each one's
 *                               height as made (an instance is scaled by its height over it)
 *   nature/spider-web-orb       spider: a garden spider head down in its web (render/webs.js)
 *   nature/sea/sea-bed          what lies on a painted reef's bed (render/underseaDressing.js; PLAN3 HG): cowrie, conch,
 *                               clam, scallop, urchinTest, rubble, sponge, stone, each a unit long; data.bed: each kind's
 *                               { id, label, material (its sim material), size [min, max] (m), colours, zones (how much of
 *                               it lies in each of a reef's zones) }, in that order
 *
 * Node reads them at once; a page asks for them and has them a frame or more later (the scene waits:
 * coverFilesReady).
 *
 *   coverFigure(key)              → the figure read ('mushrooms' | 'grass' | 'flowers' | 'spider' | 'seabed'), or null while it is coming
 *   seabedKinds()                 → the reef bed's kinds (data.bed), or null while its file is coming
 *   coverGeometry(key, name)      → a kind's geometry (its arrays the file's, shared), or null while it is coming
 *   coverFilesReady(world)        → whether the figures the world's ground cover, trees and webs want are read (or given up on)
 */
export const COVER_FIGURES = { mushrooms: 'nature/plants/mushrooms', grass: 'nature/plants/grass-tufts', flowers: 'nature/plants/flower-bed', spider: 'nature/spider-web-orb', seabed: 'nature/sea/sea-bed' };

export const coverFigure = (key) => partFigure(COVER_FIGURES[key]);
export const seabedKinds = () => coverFigure('seabed')?.data.bed ?? null;

export function coverGeometry(key, name) {
  const G = coverFigure(key)?.geometries[name];
  if (!G) return null;
  const g = new THREE.BufferGeometry();
  for (const [n, A] of Object.entries(G.attributes)) g.setAttribute(n, new THREE.BufferAttribute(A.array, A.itemSize, A.normalized));
  if (G.index) g.setIndex(new THREE.BufferAttribute(G.index.array, 1));
  return g;
}

export function coverFilesReady(world) {
  if (!world) return true;
  const want = [];
  if (world.mushrooms?.length || world.trees?.length || world.deadWood?.length) want.push('mushrooms');
  if (world.grassTufts?.length) want.push('grass');
  if (world.flowers?.some((f) => f.k != null)) want.push('flowers');
  if (world.webs?.some((w) => w.spider)) want.push('spider');
  if (world.seaSpawns?.some((s) => s.bed && s.box)) want.push('seabed');
  return want.every((k) => (coverFigure(k), partFigureSettled(COVER_FIGURES[k])));
}
