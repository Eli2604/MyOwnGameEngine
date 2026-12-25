/**
 * Sea life (PLAN: the sea filled): what lives in the water round a coast, put down by an area
 * (`seaLife`) and laid out on the real sea bed when the world is built (sim/seaLife.js: only where
 * there is water deep enough for each), stepped by sim/seaLife.js and drawn by render/seaLife.js.
 *
 *  - Sharks (a reef shark): cruising the deeper water; a swimmer or a wader is circled, closer
 *    and closer, then bitten; a hard splash, a round into the water, fire held over it, a wound
 *    turn it away (sim/fear.js, as the big cats).
 *  - Fish in schools (sardines, snappers, damselfish; sim/fishSchool.js): every fish a boid, the
 *    school moving as one and turning together in its band of the depth; it splits and closes
 *    round a diver, a boat, a submarine, a torpedo, scatters from a splash, a shot, a shark's rush,
 *    and comes together again.
 *  - Single bigger fish near the rocks (a grouper, a wrasse).
 *  - An octopus on the bottom among the rocks: its colour going to the bed's, it jets away in a
 *    cloud of ink when disturbed.
 *  - Jellyfish drifting with the current, crabs on the sea floor and the shore, rays on the sand.
 *  - Bottlenose dolphins in pods (3–8): cruising a metre or three under the surface, up to blow
 *    every half minute to a minute and a half, now and then a leap clear of the water (a spin, a
 *    breach on the side), bow-riding a boat under way, curious about a swimmer, off from a shot.
 *  - A humpback whale (14 m) near them, further out in the deep water: up every few minutes for
 *    a few tall bushy blows, then a deep dive with its fluke up; now and then a breach, a pec slap,
 *    a tail slap (sim/cetaceans.js).
 *  - Plants: kelp in forests on deeper rock and sand (up towards the surface, swaying with the
 *    waves and the current), wrack on the rocks in the shallows, seagrass meadows on sandy bottoms,
 *    coral in shallow warm water.
 *
 * A coast for them: a terrain with the open sea and a reef painted over its shallows (models/reef.js
 * reefTerrain; the Terrain mode's Reef brush and area bring a reef's sea life with them, PLAN3 HG).
 */

/** The creatures: body length (m), mass, speeds (m/s), courage (a predator), its bite, how deep the water must be under it. */
export const SEA_SPECIES = {
  shark: { label: 'Shark (a blacktip reef shark: it hunts in water no deeper than a man)', kind: 'shark', length: 1.7, kg: 30, cruise: 1.1, dash: 6.5, courage: 0.9, bite: 30, minDepth: 1.0, sight: 30, health: 120, radius: 0.25 },
  sardine: { label: 'Sardines (a school)', kind: 'fish', length: 0.18, school: true, speed: 0.7, burst: 3.5, back: [0.12, 0.22, 0.34], belly: [0.82, 0.85, 0.88], stripe: [0.08, 0.14, 0.22], spacing: 0.22 },
  snapper: { label: 'Yellowtail snappers (a school)', kind: 'fish', length: 0.32, school: true, speed: 0.6, burst: 3, back: [0.32, 0.36, 0.5], belly: [0.85, 0.8, 0.72], stripe: [1.0, 0.78, 0.05], spacing: 0.4 },
  damsel: { label: 'Sergeant majors (damselfish, a school)', kind: 'fish', length: 0.12, school: true, speed: 0.4, burst: 2.2, back: [0.55, 0.5, 0.12], belly: [0.66, 0.68, 0.66], stripe: [0.012, 0.012, 0.014], spacing: 0.14 },
  grouper: { label: 'Grouper', kind: 'fish', length: 0.9, kg: 12, speed: 0.4, burst: 2.5, back: [0.35, 0.28, 0.2], belly: [0.62, 0.55, 0.45], stripe: [0.2, 0.15, 0.1], radius: 0.18, health: 40 },
  wrasse: { label: 'Wrasse', kind: 'fish', length: 0.5, kg: 2, speed: 0.5, burst: 3, back: [0.15, 0.55, 0.45], belly: [0.7, 0.8, 0.5], stripe: [0.85, 0.35, 0.45], radius: 0.1, health: 15 },
  octopus: { label: 'Octopus', kind: 'octopus', length: 0.8, kg: 3, speed: 0.15, jet: 4.5, base: [0.55, 0.22, 0.14], radius: 0.15, health: 15 },
  jelly: { label: 'Jellyfish (moon jelly)', kind: 'jelly', length: 0.25, speed: 0.08 },
  crab: { label: 'Shore crab', kind: 'crab', length: 0.12, speed: 0.35, run: 1.2 },
  ray: { label: 'Stingray', kind: 'ray', length: 1.2, kg: 15, speed: 0.6, burst: 3, radius: 0.25, health: 40 },
  // (sim/cetaceans.js) depth: how far under the surface they cruise (m); breathe: s between breaths; leapV: the exit speed (m/s); leapH: how high (m)
  dolphin: { label: 'Bottlenose dolphins (a pod)', kind: 'dolphin', length: 2.6, kg: 200, cruise: 2.2, sprint: 7.5, depth: [1, 3], minDepth: 2.5, breathe: [30, 90], leapV: [6, 8], leapH: [1, 3], pod: [3, 8] },
  // dive: s down between surfacings; breaths at the surface, s between them; the blow's height (m)
  whale: { label: 'Humpback whale', kind: 'whale', length: 14, kg: 30000, cruise: 1.4, breachV: 8, depth: [2, 5], minDepth: 6, dive: [120, 240], breaths: [3, 5], blowEvery: [12, 20], blowH: [3, 4] },
};
/** The plants: kelp (m tall, by the depth), wrack, seagrass, coral. */
export const SEA_PLANTS = {
  kelp: { label: 'Kelp (giant kelp)', minDepth: 1.6, beds: ['rock', 'sand'] },
  wrack: { label: 'Wrack (bladder wrack on the rocks)', minDepth: 0.15, maxDepth: 3, beds: ['rock'] },
  seagrass: { label: 'Seagrass', minDepth: 0.3, maxDepth: 5, beds: ['sand'] },
  coral: { label: 'Coral (branching, brain, fan)', minDepth: 0.5, maxDepth: 7, beds: ['rock', 'sand'] },
};

const KINDS = {
  // what each kind of water holds (per 100 m² of water, or a count): a reef the most; a harbour sparse
  reef: { sharks: 1, schools: 6, bigFish: 4, octopi: 3, jellies: 6, crabs: 8, rays: 2, kelp: 1.2, wrack: 1.5, seagrass: 3, coral: 2.5 },
  coast: { sharks: 1, schools: 4, bigFish: 2, octopi: 2, jellies: 5, crabs: 6, rays: 1, kelp: 1, wrack: 1.2, seagrass: 2, coral: 0 },
  harbour: { sharks: 0, schools: 2, bigFish: 1, octopi: 1, jellies: 4, crabs: 6, rays: 0, kelp: 0.2, wrack: 1, seagrass: 0.5, coral: 0 },
  river: { sharks: 1, schools: 2, bigFish: 1, octopi: 0, jellies: 0, crabs: 3, rays: 1, kelp: 0, wrack: 0.3, seagrass: 0.6, coral: 0 },
  // the open sea, deep water: big schools of sardines in its upper water, jellyfish; nothing of the bed's
  open: { sharks: 0, schools: 3, bigFish: 0, octopi: 0, jellies: 4, crabs: 0, rays: 0, kelp: 0, wrack: 0, seagrass: 0, coral: 0 },
};

/**
 * What a world's sea life will draw, from its areas (w.seaSpawns), laid out or not yet (a near-only area, a painted reef's,
 * is laid out only when the eye comes near: sim/seaLife.js spawnNear). The renderers ask for those files at once and the
 * scene's readiness waits on them (render/seaLife.js, render/cetaceans.js filesReady): asked only once the life was laid,
 * the reef and the harbour said ready, then files: false when the eye came near (FEAT-223).
 * → { fish (schools or single fish), creatures (sharks, octopuses, jellyfish, crabs, rays), dolphins, whales }.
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

export default {
  label: 'Sea life (sharks, fish schools, octopus, jellyfish, crabs, rays; kelp, seagrass, coral)',
  about: 'Laid out on the sea bed where the water is deep enough for each (sim/seaLife.js)',
  params: {
    width: { value: 60, min: 4, max: 400, step: 1, label: 'Width X (m)' },
    depth: { value: 60, min: 4, max: 400, step: 1, label: 'Depth Z (m)' },
    kind: { value: 'reef', options: Object.keys(KINDS), label: 'Water (reef: the most and coral; coast; harbour: sparse; river mouth; open: the deep sea, big schools)' },
    density: { value: 1, min: 0, max: 3, step: 0.1, label: 'How much (× its kind’s)' },
    sharks: { value: -1, min: -1, max: 6, step: 1, label: 'Sharks (−1: its kind’s)' },
    hunts: { value: true, label: 'Sharks go for swimmers and waders' },
    hunger: { value: 0.5, min: 0, max: 1, step: 0.05, label: 'The sharks’ hunger (the hungrier, the bolder)' },
    schools: { value: -1, min: -1, max: 30, step: 1, label: 'Fish schools (−1: its kind’s)' },
    fishPerSchool: { value: 40, min: 5, max: 600, step: 1, label: 'Fish in a school (each a boid: sim/fishSchool.js; drawn instanced, how many of them by the quality)' },
    // (FEAT-281: the reef's two schools of the open water kept to 12 m round where they were put, one in the scene's far corner)
    schoolRoam: { value: 0, min: 0, max: 100, step: 1, label: 'How far its schools wander from where they start (m; 0: 12)' },
    octopi: { value: -1, min: -1, max: 12, step: 1, label: 'Octopuses (−1: its kind’s)' },
    dolphins: { value: -1, min: -1, max: 6, step: 1, label: 'Dolphin pods (−1: none unless asked)' },
    podSize: { value: 0, min: 0, max: 8, step: 1, label: 'Dolphins in a pod (0: 3–8)' },
    whales: { value: 0, min: 0, max: 3, step: 1, label: 'Humpback whales (further out, in the deep water)' },
    roam: { value: 40, min: 0, max: 200, step: 5, label: 'How far out past the area the dolphins and whales go (m)' },
    coral: { value: -1, min: -1, max: 6, step: 0.1, label: 'Coral (per 100 m²; −1: its kind’s: only a reef)' },
    kelp: { value: -1, min: -1, max: 6, step: 0.1, label: 'Kelp (per 100 m²; −1: its kind’s)' },
    seed: { value: 1, min: 1, max: 999, step: 1, label: 'Random seed' },
  },
  build(p) {
    const K = KINDS[p.kind] ?? KINDS.reef;
    const k = p.density ?? 1;
    const pick = (v, d) => (v != null && v >= 0 ? v : d);
    const W = p.width / 2, D = p.depth / 2;
    const area = (p.width * p.depth) / 100;
    const spec = {
      box: [-W, -D, W, D],
      kind: p.kind,
      seed: p.seed ?? 1,
      hunts: p.hunts !== false,
      hunger: p.hunger ?? 0.5,
      sharks: Math.round(pick(p.sharks, K.sharks * Math.min(1, k))),
      schools: Math.round(pick(p.schools, K.schools * k * Math.min(2, area / 36))),
      fishPerSchool: p.fishPerSchool ?? 40,
      schoolRoam: p.schoolRoam ?? 0,
      bigFish: Math.round(K.bigFish * k * Math.min(2, area / 36)),
      octopi: Math.round(pick(p.octopi, K.octopi * k * Math.min(2, area / 36))),
      jellies: Math.round(K.jellies * k * Math.min(2, area / 36)),
      crabs: Math.round(K.crabs * k * Math.min(2, area / 36)),
      rays: Math.round(K.rays * k * Math.min(2, area / 36)),
      dolphins: Math.round(pick(p.dolphins, K.dolphins ?? 0)),
      podSize: p.podSize ?? 0,
      whales: Math.round(p.whales ?? 0),
      roam: p.roam ?? 40,
      // plants per 100 m² of water deep enough for them
      kelp: pick(p.kelp, K.kelp) * k,
      wrack: K.wrack * k,
      seagrass: K.seagrass * k,
      coral: pick(p.coral, K.coral) * k,
    };
    return { prims: [], seaLife: [spec] };
  },
};
