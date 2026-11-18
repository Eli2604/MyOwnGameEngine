/**
 * Wild and not so wild animals (cats and their kin, squirrels, rabbits): creatures, not voxels, as
 * the working dog is (models/dog.js). sim/animals.js gives them their senses, their fears and their
 * days (wandering, grazing, resting, grooming; fleeing a man, up a tree, to cover; a tiger set to
 * hunt stalks from downwind); render/animals.js draws them in fur with their gaits.
 *  species    house cat, tiger, leopard, lion, red/grey squirrel, rabbit
 *  coat       the cat's (tabby, black, ginger, white) or the squirrel's (red, grey); auto: the
 *             species' own (a tiger's orange with black stripes and a white belly)
 *  count      how many, scattered round where the object stands
 *  range      the radius (m) they wander in
 *  hunts      (the big cats) stalks and takes a man: from downwind, a charge, a pounce, a bite
 */
// the coats: base, stripe (or spot), belly; pattern 0 plain, 1 tabby (mackerel), 2 tiger stripes, 3 rosettes
export const COATS = {
  tabby: { base: [0.48, 0.4, 0.3], stripe: [0.12, 0.1, 0.08], belly: [0.75, 0.68, 0.56], pattern: 1 },
  black: { base: [0.04, 0.04, 0.045], stripe: [0.03, 0.03, 0.035], belly: [0.06, 0.06, 0.06], pattern: 0 },
  ginger: { base: [0.78, 0.45, 0.18], stripe: [0.6, 0.3, 0.1], belly: [0.92, 0.75, 0.52], pattern: 1 },
  white: { base: [0.92, 0.91, 0.88], stripe: [0.9, 0.89, 0.86], belly: [0.95, 0.94, 0.92], pattern: 0 },
  tiger: { base: [0.86, 0.45, 0.12], stripe: [0.04, 0.03, 0.03], belly: [0.95, 0.93, 0.88], pattern: 2 },
  leopard: { base: [0.84, 0.64, 0.3], stripe: [0.08, 0.06, 0.04], belly: [0.94, 0.9, 0.8], pattern: 3 },
  lion: { base: [0.76, 0.58, 0.32], stripe: [0.4, 0.26, 0.12], belly: [0.86, 0.75, 0.56], pattern: 0, mane: [0.36, 0.22, 0.1] },
  red: { base: [0.66, 0.26, 0.08], stripe: [0.5, 0.2, 0.06], belly: [0.94, 0.9, 0.84], pattern: 0 },
  grey: { base: [0.5, 0.48, 0.45], stripe: [0.45, 0.33, 0.22], belly: [0.93, 0.92, 0.9], pattern: 0 },
  agouti: { base: [0.48, 0.38, 0.27], stripe: [0.3, 0.24, 0.17], belly: [0.88, 0.85, 0.8], pattern: 0, tail: [0.96, 0.96, 0.95] },
};
/**
 * The species: kind (feline, squirrel, rabbit: its body and its gaits), shoulder height (m), mass,
 * fur length (m), gaits (m/s: walk, trot, run), its senses (sight m, hearing × a man's, nose 0..1
 * for smellRange), at what distance from a man it flees (fleeAt; alertAt it has noticed him) and
 * how (hide: a cat keeps its distance or hides; tree: a squirrel goes up one; cover: a rabbit
 * zigzags to it; away: it just goes), how high it can jump up onto something (m).
 */
export const SPECIES = {
  cat: { label: 'House cat', kind: 'feline', shoulder: 0.25, kg: 4.5, fur: 0.01, coats: ['tabby', 'black', 'ginger', 'white'], gaits: { walk: 0.9, trot: 2.2, run: 8 }, sight: 30, hear: 1.6, nose: 0.5, alertAt: 14, fleeAt: 7, flee: 'hide', jump: 1.5, calm: 20 },
  tiger: { label: 'Tiger', kind: 'feline', shoulder: 1.0, kg: 220, fur: 0.014, coats: ['tiger'], gaits: { walk: 1.6, trot: 4.5, run: 15 }, sight: 50, hear: 1.6, nose: 0.7, alertAt: 30, fleeAt: 15, flee: 'away', jump: 0.9, calm: 30, bite: 45 },
  leopard: { label: 'Leopard', kind: 'feline', shoulder: 0.65, kg: 60, fur: 0.01, coats: ['leopard'], gaits: { walk: 1.4, trot: 4, run: 16 }, sight: 50, hear: 1.6, nose: 0.7, alertAt: 30, fleeAt: 15, flee: 'away', jump: 1.2, calm: 30, bite: 30 },
  lion: { label: 'Lion (male, maned)', kind: 'feline', shoulder: 1.1, kg: 190, fur: 0.012, coats: ['lion'], gaits: { walk: 1.6, trot: 4.5, run: 14 }, sight: 50, hear: 1.5, nose: 0.6, alertAt: 30, fleeAt: 15, flee: 'away', jump: 0.9, calm: 30, bite: 45 },
  squirrel: { label: 'Squirrel', kind: 'squirrel', shoulder: 0.09, kg: 0.3, fur: 0.008, coats: ['red', 'grey'], gaits: { walk: 0.6, trot: 1.5, run: 5 }, sight: 25, hear: 1.4, nose: 0.4, alertAt: 16, fleeAt: 10, flee: 'tree', jump: 0.5, calm: 18 },
  rabbit: { label: 'Rabbit', kind: 'rabbit', shoulder: 0.16, kg: 1.8, fur: 0.01, coats: ['agouti'], gaits: { walk: 0.8, trot: 2, run: 9 }, sight: 35, hear: 1.8, nose: 0.6, alertAt: 22, fleeAt: 12, flee: 'cover', jump: 0.3, calm: 25 },
};
const COAT_OPTIONS = ['auto', 'tabby', 'black', 'ginger', 'white', 'red', 'grey'];

function rng(seed) {
  let s = Math.floor(seed * 9973) % 2147483647 || 1;
  return () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
}

export default {
  label: 'Animal (cats, squirrels, rabbits)',
  params: {
    species: { value: 'cat', options: Object.keys(SPECIES), label: 'Species' },
    coat: { value: 'auto', options: COAT_OPTIONS, label: 'Coat (a cat’s: tabby, black, ginger, white; a squirrel’s: red, grey)' },
    count: { value: 1, min: 1, max: 12, step: 1, label: 'How many' },
    range: { value: 12, min: 2, max: 60, step: 1, label: 'Range (m: the radius they wander in)' },
    size: { value: 1, min: 0.7, max: 1.3, step: 0.05, label: 'Size (× the species’)' },
    hunts: { value: false, label: 'Hunts (tiger, leopard, lion: stalks a man from downwind and takes him)' },
    seed: { value: 1, min: 1, max: 99, step: 1, label: 'Seed (where they start)' },
  },
  build(p) {
    const sp = SPECIES[p.species] ? p.species : 'cat';
    const S = SPECIES[sp];
    const R = rng(p.seed ?? 1);
    const n = Math.max(1, Math.round(p.count ?? 1));
    const range = p.range ?? 12;
    const animals = [];
    for (let k = 0; k < n; k++) {
      // the first where the object stands; the rest scattered within a third of the range
      const a = R() * Math.PI * 2, r = k === 0 ? 0 : (0.3 + 0.7 * R()) * range * 0.35;
      const coat = p.coat && p.coat !== 'auto' && S.coats.includes(p.coat) ? p.coat : S.coats[k === 0 ? 0 : Math.floor(R() * S.coats.length)];
      const size = (p.size ?? 1) * (0.92 + 0.16 * R());
      animals.push({ p: [Math.cos(a) * r, 0, Math.sin(a) * r], home: [0, 0, 0], yaw: R() * Math.PI * 2, species: sp, coat, size, range, hunts: !!p.hunts && S.kind === 'feline' && sp !== 'cat', health: Math.round(10 + S.kg * 1.5), kg: S.kg * size ** 3, seed: R() });
    }
    return { prims: [], animals };
  },
};
