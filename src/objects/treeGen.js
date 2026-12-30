/** Procedural trees from the vendored threejs-tree-gen module (src/vendor/threejs-tree-gen, MIT). */
import { fromObject3D } from './design.js';

const DEFAULTS = { species: 'English Oak', seed: 334, height: 10, detail: 'balanced', resolution: 128 };

/** Lazily load the vendored module (so scenes without trees load nothing extra). */
async function mod() {
  return import('../vendor/threejs-tree-gen/src/index.js');
}

/** Build a tree as a Three.js object (with updateWind). */
export async function generateTreeGroup(opts = {}) {
  const M = await mod();
  const tree = M.createTree({ ...DEFAULTS, ...opts });
  return tree;
}

/** Build a tree as a design mesh (for the Objects module). */
export async function generateTreeMesh(opts = {}) {
  const tree = await generateTreeGroup(opts);
  const mesh = fromObject3D(tree);
  // (one region per material slot is already there; name the first region)
  if (mesh.regions?.length) mesh.regions[0].name = mesh.regions[0].name || 'Tree';
  return mesh;
}

/** Live trees whose wind is updated every frame. */
const LIVE_TREES = new Set();
export function registerTreeWind(root) {
  if (root && typeof root.updateWind === 'function') LIVE_TREES.add(root);
}
export function updateTreeWinds(seconds, amount = 0.5) {
  for (const t of LIVE_TREES) {
    try { t.updateWind(seconds, amount); } catch (e) { /* ignore */ }
  }
}
/** Wind update helper for a placed tree object. */
export async function updateTreeWind(group, seconds, amount = 0.5) {
  if (group && typeof group.updateWind === 'function') group.updateWind(seconds, amount);
}

export { DEFAULTS as TREE_DEFAULTS };