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
 * And `reefCoast`: a stretch of coast for them (the land along its north (−z) edge, a beach, the
 * shallows with rocky outcrops and a reef, the bottom falling away to the deep water in the south).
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

/* ───────────────────────────── a stretch of coast for them ───────────────────────────── */

const hash2 = (i, k, s) => {
  let n = (Math.imul(i, 374761393) + Math.imul(k, 668265263) + Math.imul(s, 982451653)) | 0;
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
};
/** Smooth value noise (0..1) at x, z (cells of 1). */
function vnoise(x, z, s) {
  const i = Math.floor(x), k = Math.floor(z);
  const fx = x - i, fz = z - k;
  const u = fx * fx * (3 - 2 * fx), v = fz * fz * (3 - 2 * fz);
  const a = hash2(i, k, s), b = hash2(i + 1, k, s), c = hash2(i, k + 1, s), d = hash2(i + 1, k + 1, s);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

/**
 * The reef coast's ground (its frame: x along the shore, z from the land (−) to the sea (+), y
 * from its base): { y, rock } at x, z. The land behind the beach, the beach to the waterline,
 * the sandy shallows (a few metres of water), rocky outcrops and a reef crest across them, then
 * the bottom falling away to `deep` metres in the south.
 */
export function reefGround(p, x, z) {
  const D = p.depth / 2;
  const sea = p.seaLevel;
  const shore = -D + p.land + 0.12 * (vnoise(x / 9, 0.5, p.seed) - 0.5) * 8; // (the waterline, wandering)
  const s = z - shore; // m out from the waterline
  let y;
  if (s < 0) y = sea + Math.min(2.2, -s * 0.12) + 0.6 * vnoise(x / 7, z / 7, p.seed + 3) * Math.min(1, -s / 6);
  else if (s < p.shallows) y = sea - 0.1 - s * 0.09 - 0.6 * (vnoise(x / 6, z / 6, p.seed + 5) - 0.3) * Math.min(1, s / 4);
  else y = sea - 0.1 - p.shallows * 0.09 - (p.deep - p.shallows * 0.09) * smoothstep((s - p.shallows) / p.slope);
  // rocky outcrops in the shallows, and the reef crest along their seaward edge
  const n = vnoise(x / 5, z / 5, p.seed + 7) * 0.7 + vnoise(x / 1.8, z / 1.8, p.seed + 9) * 0.3;
  const crest = Math.exp(-(((s - p.shallows * 0.85) / 2.5) ** 2)) * (0.6 + 0.6 * vnoise(x / 4, 0.2, p.seed + 11));
  let rock = false;
  if (s > 1.5) {
    const out = Math.max(0, n - 0.58) * 6 + crest;
    if (out > 0.15) {
      y += Math.min(out, sea - 0.25 - y > 0 ? sea - 0.35 - y + 0.2 : 0.2);
      rock = true;
    }
  }
  // (rocks at the foot of the land too)
  if (s > -2 && s < 1.5 && n > 0.72) {
    y += (n - 0.72) * 3;
    rock = true;
  }
  return { y, rock, s };
}
const smoothstep = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));

export const reefCoast = {
  label: 'Reef coast (land, a beach, shallows with rocks and a reef, deep water beyond; the sea to its +Z)',
  about: 'A stretch of coast to swim along: put sea life (seaLife) over it',
  params: {
    width: { value: 90, min: 20, max: 300, step: 1, label: 'Length along the shore, X (m)' },
    depth: { value: 80, min: 20, max: 300, step: 1, label: 'From the land to the sea, Z (m)' },
    seaLevel: { value: 9, min: 2, max: 30, step: 0.1, label: 'Sea level (m over its base)' },
    land: { value: 16, min: 4, max: 100, step: 1, label: 'Land and beach (m from the north edge to the waterline)' },
    shallows: { value: 26, min: 4, max: 120, step: 1, label: 'Shallows (m out from the waterline)' },
    deep: { value: 8, min: 2, max: 28, step: 0.5, label: 'Deep water (m)' },
    slope: { value: 14, min: 2, max: 60, step: 1, label: 'The drop-off (m wide)' },
    seed: { value: 3, min: 1, max: 999, step: 1, label: 'Random seed' },
  },
  build(p, { h }) {
    const cell = h;
    const nx = Math.round(p.width / cell), nz = Math.round(p.depth / cell);
    const x0 = -p.width / 2, z0 = -p.depth / 2;
    const N = nx * nz;
    const mk = () => ({ lo: new Float32Array(N), hi: new Float32Array(N) });
    const sand = mk(), rock = mk(), soil = mk(), grass = mk();
    const Y = new Float32Array(N);
    const R = new Uint8Array(N);
    for (let k = 0; k < nz; k++)
      for (let i = 0; i < nx; i++) {
        const g = reefGround(p, x0 + (i + 0.5) * cell, z0 + (k + 0.5) * cell);
        Y[i + nx * k] = Math.max(h, Math.round(g.y / h) * h);
        R[i + nx * k] = g.rock ? 1 : g.s < 0 && g.y > p.seaLevel + 1.2 ? 2 : 0; // (rock; 2 grass on soil inland)
      }
    for (let k = 0; k < nz; k++)
      for (let i = 0; i < nx; i++) {
        const c = i + nx * k;
        const y = Y[c];
        // down at least to its lowest neighbour (no gap where the ground steps down), 0.6 m of it at least
        let nb = y;
        if (i > 0) nb = Math.min(nb, Y[c - 1]);
        if (i < nx - 1) nb = Math.min(nb, Y[c + 1]);
        if (k > 0) nb = Math.min(nb, Y[c - nx]);
        if (k < nz - 1) nb = Math.min(nb, Y[c + nx]);
        const lo = Math.max(0, Math.min(y - 0.6, nb - h));
        const M = R[c] === 1 ? rock : R[c] === 2 ? soil : sand;
        M.lo[c] = lo;
        M.hi[c] = R[c] === 2 ? y - h : y;
        if (R[c] === 2) (grass.lo[c] = y - h), (grass.hi[c] = y);
      }
    const col = (o, material, color, extra = {}) => ({ shape: 'columns', x0, z0, cell, nx, nz, lo: o.lo, hi: o.hi, material, color, variation: 0.06, anchored: true, ...extra });
    const prims = [col(sand, 'beachSand', [0.78, 0.7, 0.52]), col(rock, 'hillRock', [0.4, 0.37, 0.33], { variation: 0.1 }), col(soil, 'soil', [0.3, 0.24, 0.16]), col(grass, 'grass', [0.32, 0.42, 0.2], { moisture: 0.3 })];
    return { prims, sea: { level: p.seaLevel, box: [0, 0, 0, 0] } };
  },
};
