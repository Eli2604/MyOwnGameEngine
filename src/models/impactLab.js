/**
 * The impact lab (PLAN3 FD; the one collision rule, sim/contact.js): four floors side by side (grass,
 * mud, concrete, a wooden deck), and over each a row of things of different stuff that are dropped
 * onto it one after another, then knocked and thrown against each other (sim/impactLab.js drives
 * it, again and again): a glass pane, a terracotta pot, a brick, a steel plate, a wooden crate, a car
 * door, a sandbag and a block of ice. What each does is the rule's: the pane, the pot and the ice
 * shatter on the concrete and the deck and lie whole in the mud and the grass; the brick bursts on
 * the concrete; the crate splinters; the door and the plate dent; the sandbag settles; the mud and
 * the grass take their prints, the concrete its chips and scrapes, the deck its dents.
 *
 * Its loose things (world.loose, drawn by render/loose.js, rigid bodies once knocked: physics/
 * simPhysics.js) carry their stuff and how they take a blow (material, mass, fragile, thin, how,
 * area) and their part in the run (lab: { t, v, w }).
 */
export const LAB_FLOORS = ['grass', 'mud', 'concrete', 'wood'];

/** The things (half sizes m, kg; fragile: a thin pane, a hollow pot, a crate of boards break sooner than a lump of their stuff). */
export const LAB_THINGS = [
  { kind: 'pane', label: 'a glass pane', look: 'glass', material: 'glass', box: [0.4, 0.006, 0.3], mass: 9.6, fragile: 2, area: 0.02 },
  { kind: 'pot', label: 'a terracotta pot', look: 'ceramic', material: 'ceramic', r: 0.14, half: 0.14, mass: 1.5, fragile: 3, area: 0.01 },
  { kind: 'brick', label: 'a brick', look: 'brick', material: 'brick', box: [0.11, 0.035, 0.055], mass: 2.3, area: 0.008 },
  { kind: 'plate', label: 'a steel plate', look: 'steel', material: 'steel', box: [0.25, 0.01, 0.25], mass: 39, thin: 0.05, area: 0.05 },
  { kind: 'crate', label: 'a wooden crate', look: 'wood', material: 'wood', box: [0.3, 0.3, 0.3], mass: 20, fragile: 2, area: 0.1 },
  { kind: 'door', label: 'a car door', look: 'carDoor', material: 'steel', box: [0.55, 0.03, 0.45], mass: 18, thin: 0.003, area: 0.05 },
  { kind: 'sandbag', label: 'a sandbag', look: 'sandbag', material: 'fabric', how: 'squash', box: [0.3, 0.1, 0.18], mass: 25, area: 0.1 },
  { kind: 'ice', label: 'a block of ice', look: 'ice', material: 'ice', box: [0.15, 0.15, 0.15], mass: 24.8, area: 0.02 },
];

export default {
  label: 'Impact lab (things of different stuff dropped and thrown on four floors)',
  params: {
    height: { value: 2.5, min: 0.5, max: 6, step: 0.1, label: 'Drop height (m)' },
    lane: { value: 4, min: 3, max: 8, step: 0.5, label: 'Floor width (m)' },
    spacing: { value: 1.25, min: 0.8, max: 3, step: 0.05, label: 'Between the things (m)' },
    every: { value: 45, min: 15, max: 240, step: 5, label: 'Run again every (s)' },
  },
  build(p) {
    const prims = [];
    const loose = [];
    const W = p.lane, n = LAB_THINGS.length, L = (n + 1) * p.spacing;
    const x0 = (-LAB_FLOORS.length * W) / 2;
    LAB_FLOORS.forEach((f, i) => {
      const a = x0 + i * W;
      // (a floor 0.3 m deep: the mud soft to its depth, the deck's planks on a bed of soil)
      prims.push({ shape: 'box', min: [a, 0, -L / 2], max: [a + W, f === 'wood' ? 0.2 : 0.3, L / 2], material: f === 'wood' ? 'soil' : f, anchored: true });
      if (f === 'wood') prims.push({ shape: 'box', min: [a, 0.2, -L / 2], max: [a + W, 0.3, L / 2], material: 'wood', anchored: true });
      LAB_THINGS.forEach((T, j) => {
        const z = -L / 2 + (j + 1) * p.spacing;
        const half = T.box ? T.box[1] : T.half;
        // dropped in turn, floor after floor (0.35 s apart), from `height` over the floor
        loose.push({ ...T, r: T.r ?? Math.max(T.box[0], T.box[2]), half, p: [a + W / 2, 0.3 + p.height + half, z], lab: { t: 1.5 + j * 1.1 + i * 0.35, floor: f, every: p.every } });
      });
      // the second act: a brick thrown down onto what lies there (the door, the plate, the pane), a steel
      // block skidded across the floor (a scrape), a crate thrown onto the pot
      const z = (j) => -L / 2 + (j + 1) * p.spacing;
      const after = 1.5 + n * 1.1 + 4;
      loose.push({ kind: 'brick', label: 'a brick thrown', look: 'brick', material: 'brick', box: [0.11, 0.035, 0.055], r: 0.11, half: 0.035, mass: 2.3, area: 0.008, p: [a + W / 2, 0.3 + 3.5, z(5)], lab: { t: after + i * 0.3, v: [0, -6, 0], floor: f, every: p.every } });
      loose.push({ kind: 'brick', label: 'a brick thrown', look: 'brick', material: 'brick', box: [0.11, 0.035, 0.055], r: 0.11, half: 0.035, mass: 2.3, area: 0.008, p: [a + W / 2, 0.3 + 3.5, z(3)], lab: { t: after + 1 + i * 0.3, v: [0, -6, 0], floor: f, every: p.every } });
      loose.push({ kind: 'block', label: 'a steel block', look: 'steel', material: 'steel', box: [0.08, 0.08, 0.08], r: 0.08, half: 0.08, mass: 32, area: 0.01, p: [a + W / 2, 0.3 + 2.5, z(0)], lab: { t: after + 2 + i * 0.3, v: [0, -4, 0], floor: f, every: p.every } });
      loose.push({ kind: 'block', label: 'a steel block skidded', look: 'steel', material: 'steel', box: [0.08, 0.08, 0.08], r: 0.08, half: 0.08, mass: 32, area: 0.01, p: [a + 0.4, 0.3 + 0.35, L / 2 - 0.3], lab: { t: after + 3 + i * 0.3, v: [2.5, -1, -7], floor: f, every: p.every } });
    });
    return { prims, loose };
  },
};
