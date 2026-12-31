/**
 * What a world's sea life will draw, from its areas (w.seaSpawns), laid out or not yet (a near-only area, a painted reef's,
 * is laid out only when the eye comes near: sim/seaLife.js spawnNear). The renderers ask for those files at once and the
 * scene's readiness waits on them (render/seaLife.js, render/cetaceans.js filesReady): asked only once the life was laid,
 * the reef and the harbour said ready, then files: false when the eye came near (FEAT-223). (Was library/models/seaLife.json's:
 * the sea life's placement is a model file, library/models/seaLife.json, FEAT-200 WP-MODELFILES4B.)
 * → { fish (schools or single fish), creatures (sharks, octopuses, jellyfish, crabs, rays), dolphins, whales }.
 * Pure: no three.js, no DOM.
 */
export function seaFilesWanted(w) {
  const out = { fish: false, creatures: false, dolphins: false, whales: false };
  for (const sp of w?.seaSpawns ?? []) {
    if ((sp.schools ?? 0) > 0 || (sp.bigFish ?? 0) > 0) out.fish = true;
    if ((sp.sharks ?? 0) > 0 || (sp.octopi ?? 0) > 0 || (sp.jellies ?? 0) > 0 || (sp.crabs ?? 0) > 0 || (sp.rays ?? 0) > 0) out.creatures = true;
    if ((sp.dolphins ?? 0) > 0) out.dolphins = true;
    if ((sp.whales ?? 0) > 0) out.whales = true;
  }
  return out;
}
