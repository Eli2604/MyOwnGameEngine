/**
 * The sea colossus of the Fantasy world (the Fantasy world's file, its place `colossus`) and the way
 * out to it: a robed giant of carved stone on a rock in the sea, a causeway of stone blocks out
 * to it, awash, and the waystone on the beach where it starts.
 *
 *  - seaColossus: the rock (weathered, from the sea floor up out of the water; barnacles in a
 *    pale crust round the waterline, weed under it, dark and wet where the waves wash), a dressed
 *    stone pedestal on it with a ledge round the giant's feet, a landing on its landward side a
 *    quarter metre over the still sea and steps from it up to the ledge. On the pedestal the
 *    giant: a hooded figure in a long robe, its cloak down its back, its right arm raised with a
 *    torch whose bowl burns (a heater with its light: a beacon over the sea), its left hand on
 *    the pommel of a sword standing point down before it. Sandstone, weathered grey-green and
 *    stained green at its hem: it takes heat and soot, cracks and spalls, and pieces broken off
 *    it fall (only its lowest layer is held, as the scanned statue's: models/statue.js).
 *    Its frame: x, z from the giant's centre, facing +x (rotation turns it); y up from the
 *    place's floor; `sea` the still sea's level in that frame, `bed` the sea's depth round the
 *    rock. The rock and the pedestal are what the sea's waves break on (they stand in it).
 *  - causeway: blocks of stone along +x from its start (at the landing) for `length` metres,
 *    their tops a quarter metre under the still sea (`top`), every few a higher one that stays
 *    dry (the waves wash over it); a stone post now and then along its side to keep to at high
 *    water. Solid down to its frame's floor (the sea floor under it).
 *  - waystone: a carved standing stone with a fire burning in an iron basket on it (a heater
 *    with its light), where the way out starts; with `to`, a portal (as a signpost's: E there
 *    takes you on). Where you come ashore in its place (its walk-in start), a few steps inland of
 *    it, facing out along `facing`.
 */
const SANDSTONE = { material: 'sandstone', color: [0.56, 0.57, 0.5], variation: 0.14 };
const ROCK = { material: 'hillRock', color: [0.34, 0.33, 0.3], variation: 0.18, anchored: true };
const DRESSED = { material: 'ashlar', color: [0.58, 0.56, 0.5], variation: 0.1, anchored: true };

/** A smooth noise in 0..1 (a few sines: no state, the same every build). */
function wobble(x, y, z, s = 1) {
  return 0.5 + 0.22 * Math.sin(x * 0.9 * s + 1.3) * Math.cos(z * 0.7 * s - 0.4) + 0.16 * Math.sin(y * 0.8 * s + x * 0.3 * s) + 0.12 * Math.cos(z * 1.7 * s + y * 0.5 * s);
}

export const seaColossus = {
  label: 'Sea colossus (a stone giant on a rock in the sea)',
  params: {
    sea: { value: 9.25, min: 0, max: 30, step: 0.05, label: "The sea's level (its frame, m)" },
    bed: { value: 7.5, min: 2, max: 20, step: 0.1, label: "The sea's depth round the rock (m)" },
    rock: { value: 9.5, min: 5, max: 16, step: 0.1, label: 'The rock: radius (m)' },
    ledge: { value: 3.25, min: 1, max: 8, step: 0.05, label: 'The ledge at its feet: over the sea (m)' },
    scale: { value: 1.1, min: 0.3, max: 1.6, step: 0.05, label: 'The giant: scale (1 = 22 m to the crown)' },
    lit: { value: true, label: 'Its torch burning' },
  },
  build(p, { h }) {
    const sea = p.sea;
    const floor = Math.max(0, sea - p.bed - 1); // (the rock's foot: under the sea floor)
    const L = sea + p.ledge; // the ledge's top: the giant's feet
    const R = p.rock;
    const ped = 6.5; // the pedestal's radius (the ledge round the giant's robe)
    const stairHalf = 1.75;
    const stepRise = 0.5;
    const nSteps = Math.max(1, Math.round((p.ledge - 0.25) / stepRise));
    const tread = 0.75;
    const landX0 = ped + nSteps * tread; // (the landing: from the foot of the steps out to the rock's edge and beyond)
    const landX1 = Math.max(R + 1, landX0 + 3);
    const prims = [];
    // ---- the rock: a craggy mass from the sea floor up out of the water (its top 1–2 m over the
    // still sea, higher to seaward), narrowing upwards; cut away where the landing and the steps are
    const rockTop = (x, z) => sea + 1.0 + 1.2 * wobble(x, 0, z, 0.6) + Math.max(0, -x / R) * 0.8;
    const rockR = (x, y, z) => R * (1.08 - 0.14 * Math.min(1, Math.max(0, (y - floor) / (sea + 2 - floor)))) * (0.88 + 0.24 * wobble(x, y, z, 0.45));
    const inRock = (x, y, z) => {
      if (y > rockTop(x, z)) return false;
      if (Math.hypot(x, z) > rockR(x, y, z)) return false;
      // (the stair's cut: on the landward side, between the pedestal and the landing's end)
      if (x > ped - 0.5 && Math.abs(z) < stairHalf + 0.75 && y > sea - 0.75) return false;
      return true;
    };
    const rb = R * 1.4;
    prims.push({ shape: 'custom', bounds: [[-rb, floor, -rb], [rb, sea + 3.2, rb]], test: inRock, ...ROCK });
    // its skin at the waterline: dark and wet where the waves wash (up to 2 m over the sea), a pale
    // crust of barnacles round the still level, weed (dark olive) under it
    const band = (lo, hi, color, fill, variation) => ({
      shape: 'custom',
      bounds: [[-rb, sea + lo, -rb], [rb, sea + hi, rb]],
      test: (x, y, z) => inRock(x, y, z) && Math.hypot(x, z) > rockR(x, y, z) - 1.2,
      mode: 'replace',
      material: 'hillRock',
      color,
      fill,
      variation,
      anchored: true,
    });
    prims.push(band(0.75, 2.2, [0.22, 0.21, 0.19], 1, 0.2));
    prims.push(band(-1.0, 0.75, [0.74, 0.72, 0.66], 0.6, 0.3));
    prims.push(band(-2.75, -0.75, [0.2, 0.24, 0.1], 0.55, 0.3));
    // ---- the pedestal: dressed stone from under the water up to the ledge
    prims.push({ shape: 'cylinder', a: [0, sea - 1.5, 0], b: [0, L, 0], r: ped, ...DRESSED });
    // a moulding round its top, a plinth course round its foot
    prims.push({ shape: 'cylinder', a: [0, L - 0.5, 0], b: [0, L, 0], r: ped + 0.35, ...DRESSED, color: [0.62, 0.6, 0.53] });
    // ---- the landing and the steps up to the ledge (landward, +x)
    prims.push({ shape: 'box', min: [landX0, floor, -stairHalf - 0.75], max: [landX1, sea + 0.25, stairHalf + 0.75], ...DRESSED });
    for (let k = 1; k <= nSteps; k++) {
      const x0 = ped + (k - 1) * tread;
      prims.push({ shape: 'box', min: [x0 - 0.5, floor, -stairHalf], max: [x0 + tread, L - k * stepRise + stepRise, stairHalf], ...DRESSED });
    }
    // green slime on the dressed stone the sea reaches (the landing, the lowest steps, the pedestal's foot)
    prims.push({
      shape: 'custom',
      bounds: [[-ped - 1, sea - 2.5, -ped - 1], [landX1 + 0.5, sea + 0.75, ped + 1]],
      test: (x, y, z) => Math.hypot(x, z) <= ped + 0.4 || (x > ped - 0.5 && Math.abs(z) < stairHalf + 0.75),
      mode: 'replace',
      material: 'ashlar',
      color: [0.3, 0.36, 0.2],
      fill: 0.7,
      variation: 0.25,
      anchored: true,
    });
    // ---- the giant (k: its scale; heights over the ledge)
    const k = p.scale;
    const S = (x, y, z) => [x * k, L + y * k, z * k];
    const fig = [];
    const add = (q) => fig.push({ ...SANDSTONE, ...q });
    // the robe: wide at the hem, narrowing to the waist; folds down it
    for (let i = 0; i < 11; i++) add({ shape: 'cylinder', a: S(0, i, 0), b: S(0, i + 1, 0), r: (3.35 - 0.09 * i) * k });
    for (let a = 0; a < 10; a++) {
      const t = (a / 10) * Math.PI * 2 + 0.3;
      add({ shape: 'capsule', a: S(Math.cos(t) * 3.3, 0.3, Math.sin(t) * 3.3), b: S(Math.cos(t) * 2.35, 10.6, Math.sin(t) * 2.35), r: 0.32 * k });
    }
    // the feet showing under its hem
    for (const s of [-1, 1]) add({ shape: 'ellipsoid', c: S(3.2, 0.35, s * 0.95), r: [0.85 * k, 0.4 * k, 0.55 * k] });
    // the belt, the body, the shoulders, the cloak down the back
    add({ shape: 'cylinder', a: S(0, 10.6, 0), b: S(0, 11.3, 0), r: 2.5 * k });
    add({ shape: 'ellipsoid', c: S(0, 14.4, 0), r: [1.9 * k, 4.0 * k, 2.55 * k] });
    add({ shape: 'ellipsoid', c: S(-0.1, 17.9, 0), r: [1.7 * k, 1.25 * k, 3.05 * k] });
    add({ shape: 'ellipsoid', c: S(-1.25, 13.5, 0), r: [1.15 * k, 7.0 * k, 2.7 * k] });
    // the neck, the head (its face to the front), the hood over it
    add({ shape: 'cylinder', a: S(0, 18.4, 0), b: S(0, 19.8, 0), r: 0.85 * k });
    add({ shape: 'ellipsoid', c: S(0.15, 20.8, 0), r: [1.1 * k, 1.4 * k, 1.0 * k] });
    add({ shape: 'ellipsoid', c: S(-0.4, 21.0, 0), r: [1.35 * k, 1.65 * k, 1.35 * k] });
    // the right arm (+z) raised, the sleeve falling back from it, the torch in its fist
    add({ shape: 'capsule', a: S(0, 18.0, 2.6), b: S(0.3, 21.3, 3.4), r: 0.8 * k });
    add({ shape: 'capsule', a: S(0.3, 21.3, 3.4), b: S(0.5, 24.4, 3.0), r: 0.65 * k });
    add({ shape: 'ellipsoid', c: S(0.1, 20.4, 3.55), r: [0.9 * k, 1.6 * k, 0.7 * k] });
    add({ shape: 'sphere', c: S(0.5, 24.6, 3.0), r: 0.62 * k });
    add({ shape: 'cylinder', a: S(0.5, 23.6, 3.0), b: S(0.5, 26.4, 3.0), r: 0.36 * k });
    add({ shape: 'cylinder', a: S(0.5, 26.4, 3.0), b: S(0.5, 27.2, 3.0), r: 0.95 * k });
    // the left arm (-z) down to the pommel of the sword standing point down before it
    add({ shape: 'capsule', a: S(0, 18.0, -2.6), b: S(0.9, 14.8, -3.05), r: 0.75 * k });
    add({ shape: 'capsule', a: S(0.9, 14.8, -3.05), b: S(3.7, 12.9, -1.3), r: 0.62 * k });
    add({ shape: 'sphere', c: S(3.95, 12.85, -1.2), r: 0.62 * k });
    add({ shape: 'sphere', c: S(4.0, 13.45, -1.2), r: 0.4 * k }); // (the pommel)
    add({ shape: 'cylinder', a: S(4.0, 11.4, -1.2), b: S(4.0, 13.1, -1.2), r: 0.22 * k }); // (the grip)
    add({ shape: 'box', min: S(3.75, 11.0, -2.3), max: S(4.25, 11.4, -0.1) }); // (the cross-guard)
    add({ shape: 'box', min: S(3.85, 0.4, -1.6), max: S(4.15, 11.0, -0.8) }); // (the blade)
    add({ shape: 'box', min: S(3.85, 0, -1.4), max: S(4.15, 0.4, -1.0) }); // (its point)
    // (its figure drawn as a smooth mesh of these same shapes (render/colossusFigure.js, the
    // 'colossusFigure' prop): its voxels, half a metre each, simulated under it but not drawn: as
    // cubes it was a blocky voxel statue)
    for (const q of fig) q.hidden = true;
    // it stands on the ledge: its lowest layer held (the rest by it)
    const base = L + h * 1.5;
    for (const q of fig) {
      const lo = q.shape === 'box' ? q.min[1] : q.shape === 'cylinder' || q.shape === 'capsule' ? Math.min(q.a[1], q.b[1]) - (q.shape === 'capsule' ? q.r : 0) : q.c[1] - (Array.isArray(q.r) ? q.r[1] : q.r);
      if (lo < base) q.anchored = true;
    }
    prims.push(...fig);
    // weathering: green stains at its hem and on the folds (spray and weed), soot-dark under the arms
    const stain = (y0, y1, color, fill) => ({
      shape: 'custom',
      bounds: [S(-4, Math.max(y0, 0.15), -4.5), S(4.5, y1, 4.5)],
      test: () => true,
      mode: 'replace',
      material: 'sandstone',
      color,
      fill,
      variation: 0.2,
      hidden: true, // (the figure's: drawn as its mesh)
    });
    prims.push(stain(0, 1.6, [0.34, 0.4, 0.27], 0.75));
    prims.push(stain(1.6, 5, [0.43, 0.47, 0.38], 0.3));
    // the torch's fire: in its bowl, a beacon over the sea
    const fire = S(0.5, 27.3, 3.0);
    const heaters = p.lit ? [{ pos: fire, power: 25000, radius: 0.6 * k, height: 1.4 * k, light: true, label: 'beacon', kind: 'brazier', smokeYield: 0.3 }] : [];
    const shapes = fig.map(({ shape, a, b, c, r, min, max }) => ({ shape, a, b, c, r, min, max }));
    return { prims, heaters, props: [{ type: 'colossusFigure', params: { shapes, color: SANDSTONE.color }, p: [0, 0, 0] }] };
  },
};

export const causeway = {
  label: 'Causeway (stone blocks out through the sea, awash)',
  params: {
    length: { value: 80, min: 4, max: 200, step: 0.5, label: 'Length (m, along +x)' },
    width: { value: 3, min: 1, max: 6, step: 0.1, label: 'Width (m)' },
    sea: { value: 9.25, min: 0, max: 30, step: 0.05, label: "The sea's level (its frame, m)" },
    top: { value: -0.25, min: -1, max: 1, step: 0.05, label: 'Its top: over the still sea (m)' },
    dry: { value: 4, min: 0, max: 20, step: 1, label: 'Every so many blocks a dry one (0: none)' },
    posts: { value: 12, min: 0, max: 50, step: 1, label: 'A post along its side every (m; 0: none)' },
    seed: { value: 3, min: 1, max: 999, step: 1, label: 'Seed' },
  },
  build(p, { h }) {
    const prims = [];
    const W = p.width / 2;
    let x = 0;
    let n = 0;
    let r = p.seed * 9301 + 49297;
    const rnd = () => ((r = (r * 9301 + 49297) % 233280) / 233280);
    while (x < p.length - 1e-6) {
      const len = Math.min(p.length - x, 1.8 + rnd() * 1.6);
      const dry = p.dry > 0 && n % p.dry === p.dry - 1 && x > 2 && x + len < p.length - 2;
      const top = p.sea + p.top + (dry ? 0.5 : 0);
      const off = (rnd() - 0.5) * 0.4;
      const wob = (rnd() - 0.5) * 0.4;
      // weathered stone, darker and greener the more of it the sea covers
      const tint = dry ? [0.5, 0.49, 0.44] : [0.36 + rnd() * 0.06, 0.38 + rnd() * 0.06, 0.3];
      prims.push({ shape: 'box', min: [x, 0, -W + off - wob * 0.5], max: [x + len, top, W + off + wob * 0.5], material: 'stone', color: tint, variation: 0.18, anchored: true });
      x += len;
      n++;
    }
    // weed on its flanks under the water
    prims.push({
      shape: 'custom',
      bounds: [[0, p.sea - 3, -W - 0.6], [p.length, p.sea + p.top - h * 0.5, W + 0.6]],
      test: (x, y, z) => Math.abs(z) > W - 0.6,
      mode: 'replace',
      material: 'stone',
      color: [0.2, 0.26, 0.11],
      fill: 0.6,
      variation: 0.3,
      anchored: true,
    });
    // posts along its seaward (north, -z) side to keep to when the water is over it
    if (p.posts > 0)
      for (let px = p.posts / 2; px < p.length - 1; px += p.posts)
        prims.push({ shape: 'box', min: [px - 0.25, 0, -W - 0.5], max: [px + 0.25, p.sea + 1.6, -W], material: 'stone', color: [0.48, 0.47, 0.42], variation: 0.15, anchored: true });
    return { prims };
  },
};

export const waystone = {
  label: 'Waystone (a carved standing stone with a fire on it)',
  params: {
    height: { value: 2.4, min: 1, max: 5, step: 0.1, label: 'Height (m)' },
    lit: { value: true, label: 'Its fire burning' },
    to: { value: '', label: 'Place it takes you to (none: a marker)' },
    label: { value: 'Waystone', label: 'What it says (its hint)' },
    start: { value: true, label: 'Where you come ashore in its place (walk-in start)' },
    facing: { value: 180, min: -180, max: 180, step: 5, label: 'Coming ashore: facing (degrees)' },
  },
  build(p, { h }) {
    const H = p.height;
    const stone = { material: 'stone', color: [0.6, 0.58, 0.52], variation: 0.12, anchored: true };
    const prims = [
      // its foot sunk in the sand, the stone tapering up, a carved band (an arrow out to sea) on it
      { shape: 'box', min: [-0.55, -0.4, -0.4], max: [0.55, 0.3, 0.4], ...stone },
      { shape: 'box', min: [-0.4, 0.3, -0.3], max: [0.4, H, 0.3], ...stone },
      { shape: 'box', min: [-0.45, H * 0.55, -0.32], max: [0.45, H * 0.7, 0.32], ...stone, color: [0.42, 0.4, 0.36], mode: 'replace' },
      // the iron basket on its top
      { shape: 'cylinder', a: [0, H, 0], b: [0, H + 0.3, 0], r: 0.35, material: 'steel', color: [0.18, 0.17, 0.16], anchored: true },
    ];
    const heaters = p.lit ? [{ pos: [0, H + 0.35, 0], power: 1800, radius: 0.12, height: 0.45, light: true, label: 'torch' }] : [];
    const portals = p.to ? [{ p: [0, 0, 0], r: Math.max(1.2, h * 3), to: p.to, label: p.label, kind: 'road', arrive: { p: [1.6, 0, 0], yaw: 0 } }] : [];
    const yaw = (p.facing * Math.PI) / 180;
    return { prims, heaters, portals, ...(p.start ? { spawn: { p: [1.8, 0.5, 0.6], yaw } } : {}) };
  },
};
