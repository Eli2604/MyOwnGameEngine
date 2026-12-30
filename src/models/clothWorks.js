/**
 * Cloth placed in scenes (PLAN3 EX): curtains on a rail (a pair, a single one, a strip curtain, a
 * bead curtain: in a doorway, a window, between two posts), a ridge tent (its walls and roof one
 * sheet over the ridge pole, staked down; gable ends, two door flaps), a market stall (its awning
 * and valance, a cloth at its back), a banner on its cross bar, a flag on its pole, a tarpaulin
 * lashed over a load. Each gives the world its cloth as nets of the one line simulation
 * (built.cloths, built.lines: sim/hangingCloth.js addBuiltNets → sim/lines.js makeCloth) and its
 * frame as voxels (posts, rails, poles: wood and steel): the wind blows it, bodies part it, a hand
 * draws a curtain along its rail, a blade slits it, a round holes it, a hard pull rips it or pulls
 * it off its rings and stakes (sim/clothCut.js; drawn by render/ropes.js with its look: stripes,
 * a banner's device, a flag's design, strips, beads). What catches cloth (built.snags: a nail in a
 * stall's post) goes to world.snags.
 *
 * Local frames: x across, y up, z through (a curtain hangs in the plane z = 0: you walk through it
 * along z).
 */
import { dressedAs } from '../ai/archetypes.js';
import { fullKit } from '../ai/loadout.js';

const CLOTH_MATS = ['cotton', 'linen', 'canvas', 'silk', 'wool', 'nylon', 'polyester', 'leather', 'pvc'];
const WOOD = { material: 'wood', color: [0.42, 0.32, 0.22], anchored: true };
const DARK_WOOD = { material: 'wood', color: [0.3, 0.22, 0.15], anchored: true };
const STEEL = { material: 'steel', color: [0.5, 0.5, 0.52], anchored: true };

function hexRgb(hex) {
  const n = parseInt(String(hex).slice(1), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}
/** The cloth's own voxels (hidden, about half a millimetre: where they burn, the cloth goes: sim/cloth.js). */
function clothVoxels(prims, h, min, max, color, moisture = 0.08) {
  const thin = Math.min(1, 0.0006 / h);
  prims.push({ shape: 'box', min, max, material: 'cotton', density: thin, moisture, color: hexRgb(color), hidden: true });
}
/** Does this cloth burn as voxels (the woven ones: not PVC, not leather, not beads)? */
const burns = (m) => m !== 'pvc' && m !== 'leather' && m !== 'beads';

export const curtain = {
  label: 'Curtain on a rail (a pair, one, strips, beads)',
  params: {
    kind: { value: 'pair', options: ['pair', 'single', 'strips', 'beads'], label: 'Kind (a pair meeting in the middle, a single curtain, a strip curtain, a bead curtain)' },
    width: { value: 1.6, min: 0.6, max: 5, step: 0.1, label: 'Width of the opening (m)' },
    height: { value: 2.1, min: 0.5, max: 4, step: 0.05, label: 'Drop of the cloth (m)' },
    sill: { value: 0.03, min: 0, max: 2, step: 0.01, label: 'Its hem above the floor (m; a window: its sill)' },
    material: { value: 'linen', options: CLOTH_MATS, label: 'Cloth (sim/lines.js CLOTHS)' },
    color: { value: '#8c2f2b', color: true, label: 'Colour' },
    color2: { value: '#d9c9a3', color: true, label: 'Second colour (stripes; none: the same)' },
    pattern: { value: 'plain', options: ['plain', 'stripes', 'bands'], label: 'Pattern' },
    fullness: { value: 1.6, min: 1, max: 2.5, step: 0.1, label: 'Fullness (cloth to rail: its pleats)' },
    frame: { value: 'posts', options: ['posts', 'rail'], label: 'Frame (two posts and the rail; the rail only: in a doorway or a window)' },
    ringStrength: { value: 90, min: 0, max: 600, step: 10, label: 'What a ring holds (N; 0: never off its rail)' },
    wet: { value: 0, min: 0, max: 1.5, step: 0.05, label: 'Water in the cloth (per dry weight)' },
  },
  build(p, { h }) {
    const W = p.width, H = p.height, y0 = p.sill, top = y0 + H;
    const prims = [];
    // the rail on its brackets (or between its posts)
    const ry = top + 0.035;
    prims.push({ shape: 'cylinder', a: [-W / 2 - 0.06, ry, 0], b: [W / 2 + 0.06, ry, 0], r: Math.max(0.012, h * 0.3), ...STEEL });
    if (p.frame === 'posts') {
      for (const sx of [-1, 1]) prims.push({ shape: 'cylinder', a: [sx * (W / 2 + 0.09), 0, 0], b: [sx * (W / 2 + 0.09), ry + 0.08, 0], r: 0.04, ...WOOD });
    }
    const look = { kind: p.kind === 'strips' ? 'strips' : p.kind === 'beads' ? 'beads' : p.pattern, color2: p.color2 };
    const base = { material: p.material, wet: p.wet, color: p.color, u: [1, 0, 0], v: [0, -1, 0], height: H, look, hung: 'rail', pinStrength: p.ringStrength };
    const cloths = [];
    if (p.kind === 'pair' || p.kind === 'single') {
      const f = p.fullness;
      const sp = Math.max(0.07, Math.min(0.1, H / 22));
      const rail = { rail: true, railFrom: [-W / 2, top, 0], railLength: W };
      if (p.kind === 'pair') {
        cloths.push({ ...base, ...rail, name: 'the left curtain', origin: [-W / 2, top, 0], width: W / 2, fullness: f, spacing: sp, railFix: 'left' });
        cloths.push({ ...base, ...rail, name: 'the right curtain', origin: [0, top, 0.004], width: W / 2, fullness: f, spacing: sp, railFix: 'right' });
      } else cloths.push({ ...base, ...rail, name: 'the curtain', origin: [-W / 2, top, 0], width: W, fullness: f, spacing: sp, railFix: 'left' });
      if (burns(p.material)) clothVoxels(prims, h, [-W / 2, y0, -h * 0.5], [W / 2, top, h * 0.5], p.color, Math.max(0.08, p.wet));
    } else if (p.kind === 'strips') {
      // PVC strips, each 0.2 m wide, from a header band
      const sw = 0.2;
      const slits = [];
      for (let x = sw; x < W - 0.05; x += sw) slits.push(x);
      cloths.push({ ...base, material: 'pvc', name: 'the strip curtain', origin: [-W / 2, top, 0], width: W, spacing: sw / 2, pinTop: 'all', pinStrength: 0, slits, slitFrom: 0.1, voxels: false });
    } else {
      // strings of beads, each its own strand
      const sp = 0.055;
      const n = Math.max(2, Math.round(W / sp));
      const slits = [];
      for (let i = 0; i < n; i++) slits.push(((i + 0.5) * W) / n);
      cloths.push({ ...base, material: 'beads', name: 'the bead curtain', origin: [-W / 2, top, 0], width: W, spacing: W / n, pinTop: 'all', pinStrength: 25, slits, slitFrom: 0, voxels: false });
    }
    return { prims, cloths };
  },
};

export const banner = {
  label: 'Banner on a cross bar',
  params: {
    width: { value: 0.9, min: 0.4, max: 3, step: 0.05, label: 'Width (m)' },
    height: { value: 2.2, min: 0.6, max: 6, step: 0.1, label: 'Drop (m)' },
    pole: { value: 3.6, min: 1.5, max: 12, step: 0.1, label: 'Pole height (m)' },
    material: { value: 'linen', options: CLOTH_MATS, label: 'Cloth' },
    color: { value: '#1f3f7a', color: true, label: 'Field' },
    color2: { value: '#d8b24a', color: true, label: 'Device' },
    device: { value: 'chevron', options: ['plain', 'pale', 'fess', 'cross', 'chevron', 'saltire', 'roundel'], label: 'Device (a stripe down, a band across, a cross, a chevron, a saltire, a disc)' },
    tail: { value: 'swallow', options: ['straight', 'swallow', 'point'], label: 'Its foot (straight, a swallowtail, a point)' },
  },
  build(p, { h }) {
    const W = p.width, H = p.height, top = p.pole - 0.12;
    const prims = [
      { shape: 'cylinder', a: [0, 0, 0], b: [0, p.pole, 0], r: 0.035, ...DARK_WOOD },
      { shape: 'cylinder', a: [-W / 2 - 0.06, top + 0.02, 0.06], b: [W / 2 + 0.06, top + 0.02, 0.06], r: Math.max(0.018, h * 0.3), ...DARK_WOOD },
    ];
    const t = Math.min(H * 0.25, W * 0.6);
    const outline = p.tail === 'swallow' ? [[0, 0], [W, 0], [W, H], [W / 2, H - t], [0, H]] : p.tail === 'point' ? [[0, 0], [W, 0], [W, H - t], [W / 2, H], [0, H - t]] : null;
    const cloths = [{ material: p.material, color: p.color, name: 'the banner', origin: [-W / 2, top, 0.06], u: [1, 0, 0], v: [0, -1, 0], width: W, height: H, spacing: Math.max(0.05, Math.min(0.075, W / 14)), pinTop: 'all', pinStrength: 0, outline, look: { kind: 'banner', device: p.device, color2: p.color2 }, hung: 'bar', draw: false }];
    if (burns(p.material)) clothVoxels(prims, h, [-W / 2, top - H, 0.06 - h * 0.5], [W / 2, top, 0.06 + h * 0.5], p.color);
    return { prims, cloths };
  },
};

export const flag = {
  label: 'Flag on a pole',
  params: {
    pole: { value: 5, min: 2, max: 20, step: 0.5, label: 'Pole height (m)' },
    fly: { value: 1.5, min: 0.5, max: 5, step: 0.1, label: 'Fly: its length from the pole (m)' },
    hoist: { value: 0.95, min: 0.3, max: 3, step: 0.05, label: 'Hoist: its height (m)' },
    material: { value: 'nylon', options: CLOTH_MATS, label: 'Cloth' },
    design: { value: 'tricolour', options: ['plain', 'bicolour', 'tricolour', 'bands', 'cross', 'canton'], label: 'Design (bars from the hoist, bands across, a cross, a canton)' },
    color: { value: '#b3202a', color: true, label: 'First colour' },
    color2: { value: '#f2f0e6', color: true, label: 'Second colour' },
    color3: { value: '#1e3f8f', color: true, label: 'Third colour' },
  },
  build(p) {
    const top = p.pole - 0.08;
    const prims = [
      { shape: 'cylinder', a: [0, 0, 0], b: [0, p.pole, 0], r: 0.03, material: 'steel', color: [0.82, 0.82, 0.8], anchored: true },
      { shape: 'sphere', c: [0, p.pole + 0.03, 0], r: 0.05, material: 'steel', color: [0.85, 0.7, 0.3], anchored: true },
    ];
    const sp = Math.max(0.07, Math.min(0.11, p.fly / 14));
    const cloths = [{ material: p.material, color: p.color, name: 'the flag', origin: [0.035, top, 0], u: [1, 0, 0], v: [0, -1, 0], width: p.fly, height: p.hoist, spacing: sp, pinLeft: 'all', pinStrength: 0, look: { kind: 'flag', design: p.design, color2: p.color2, color3: p.color3 }, hung: 'halyard', draw: false, voxels: false, seams: { edges: true, strength: 1.5 } }];
    return { prims, cloths };
  },
};

export const marketStall = {
  label: 'Market stall (awning, valance, a cloth at its back)',
  params: {
    width: { value: 2.6, min: 1.5, max: 5, step: 0.1, label: 'Width (m)' },
    depth: { value: 1.8, min: 1.2, max: 3, step: 0.1, label: 'Depth (m)' },
    color: { value: '#a8322c', color: true, label: 'Awning' },
    color2: { value: '#e8dcc0', color: true, label: 'Its stripes' },
    backColor: { value: '#6d7f5c', color: true, label: 'The cloth at its back' },
    back: { value: true, label: 'A cloth hung across its back (walk through it)' },
    goods: { value: 'fruit', options: ['none', 'fruit', 'cloth', 'pots'], label: 'On the counter' },
    seed: { value: 1, min: 1, max: 999, step: 1, label: 'Random seed' },
  },
  build(p, { h }) {
    const W = p.width, D = p.depth;
    const yb = 2.32, yf = 2.02;
    const prims = [];
    for (const sx of [-1, 1]) {
      prims.push({ shape: 'cylinder', a: [sx * W / 2, 0, -D / 2], b: [sx * W / 2, yb, -D / 2], r: 0.04, ...WOOD });
      prims.push({ shape: 'cylinder', a: [sx * W / 2, 0, D / 2], b: [sx * W / 2, yf, D / 2], r: 0.04, ...WOOD });
      prims.push({ shape: 'cylinder', a: [sx * W / 2, yb, -D / 2], b: [sx * W / 2, yf, D / 2], r: 0.03, ...WOOD });
    }
    prims.push({ shape: 'cylinder', a: [-W / 2, yb, -D / 2], b: [W / 2, yb, -D / 2], r: 0.03, ...WOOD });
    prims.push({ shape: 'cylinder', a: [-W / 2, yf, D / 2], b: [W / 2, yf, D / 2], r: 0.03, ...WOOD });
    // the counter: a board on trestles, towards the front
    const cz0 = D / 2 - 0.75, cz1 = D / 2 - 0.1;
    prims.push({ shape: 'box', min: [-W / 2 + 0.12, 0.78, cz0], max: [W / 2 - 0.12, 0.83, cz1], ...WOOD });
    for (const sx of [-1, 1]) prims.push({ shape: 'box', min: [sx * (W / 2 - 0.3) - 0.03, 0, cz0 + 0.05], max: [sx * (W / 2 - 0.3) + 0.03, 0.78, cz1 - 0.05], ...DARK_WOOD });
    // what is sold
    let r = (p.seed * 9301 + 49297) % 233280;
    const rnd = () => ((r = (r * 9301 + 49297) % 233280), r / 233280);
    if (p.goods === 'fruit') {
      const cols = [[0.82, 0.2, 0.14], [0.9, 0.55, 0.1], [0.55, 0.68, 0.2], [0.86, 0.76, 0.2]];
      for (let k = 0; k < 4; k++) {
        const x0 = -W / 2 + 0.25 + (k * (W - 0.5)) / 4;
        prims.push({ shape: 'box', min: [x0, 0.83, cz0 + 0.08], max: [x0 + (W - 0.7) / 4, 0.93, cz1 - 0.08], ...WOOD });
        for (let q = 0; q < 9; q++) prims.push({ shape: 'sphere', c: [x0 + 0.06 + rnd() * ((W - 0.7) / 4 - 0.12), 0.96 + rnd() * 0.03, cz0 + 0.14 + rnd() * (cz1 - cz0 - 0.28)], r: 0.04, material: 'wood', color: cols[k], anchored: true });
      }
    } else if (p.goods === 'cloth') {
      const cols = [[0.55, 0.15, 0.2], [0.15, 0.3, 0.5], [0.8, 0.7, 0.4], [0.2, 0.4, 0.25], [0.85, 0.85, 0.8]];
      for (let k = 0; k < 5; k++) {
        const x0 = -W / 2 + 0.22 + (k * (W - 0.44)) / 5;
        for (let q = 0; q < 2 + Math.floor(rnd() * 3); q++) prims.push({ shape: 'box', min: [x0, 0.83 + q * 0.05, cz0 + 0.1], max: [x0 + (W - 0.7) / 5, 0.88 + q * 0.05, cz1 - 0.1], material: 'cotton', color: cols[(k + q) % 5], moisture: 0.08 });
      }
    } else if (p.goods === 'pots') {
      for (let k = 0; k < 6; k++) {
        const x = -W / 2 + 0.3 + (k * (W - 0.6)) / 5;
        prims.push({ shape: 'cylinder', a: [x, 0.83, (cz0 + cz1) / 2], b: [x, 0.83 + 0.14 + rnd() * 0.12, (cz0 + cz1) / 2], r: 0.07 + rnd() * 0.03, material: 'ceramic', color: [0.62, 0.36, 0.24], anchored: true });
      }
    }
    // the awning: from the back bar down its slope, out over the front bar, its valance hanging
    const over = 0.18, val = 0.3;
    const slope = Math.hypot(yb - yf, D), k = (D + over) / D;
    const prof = [[0, 0, 0], [0, -(yb - yf) * k, D + over], [0, -(yb - yf) * k - val, D + over]];
    const sp = 0.13;
    const pins = [];
    for (let x = 0; x <= W + 0.2 + 1e-6; x += sp * 3) pins.push({ x, y: slope, kind: 'lacing', strength: 0 });
    pins.push({ x: W + 0.2, y: slope, kind: 'lacing', strength: 0 });
    const cloths = [{ material: 'canvas', color: p.color, name: "the stall's awning", origin: [-W / 2 - 0.1, yb + 0.035, -D / 2], u: [1, 0, 0], v: [0, 0, 1], width: W + 0.2, height: slope * k + val, spacing: sp, profile: prof, pinTop: 'all', pinStrength: 0, pins, slack: 0.02, calm: true, swayK: 1, look: { kind: 'stripes', color2: p.color2, stripe: 0.26 }, hung: 'frame', draw: false, voxels: false, seams: { edges: true, strength: 1.5 } }];
    if (p.back) cloths.push({ material: 'linen', color: p.backColor, name: "the cloth at the stall's back", origin: [-W / 2 + 0.05, yb - 0.04, -D / 2 + 0.05], u: [1, 0, 0], v: [0, -1, 0], width: W - 0.1, height: yb - 0.1, spacing: 0.1, fullness: 1.3, rings: 4, pinStrength: 120, look: { kind: 'plain' }, hung: 'rings', voxels: false });
    // a nail left in the front post: what brushes it at speed catches
    const snags = [{ p: [W / 2 + 0.045, 1.35, D / 2], r: 0.05, name: "a nail in the stall's post" }];
    return { prims, cloths, snags };
  },
};

export const tent = {
  label: 'Ridge tent (canvas: walls, gable ends, door flaps)',
  params: {
    length: { value: 3.6, min: 2, max: 8, step: 0.1, label: 'Length along the ridge (m)' },
    width: { value: 3, min: 1.6, max: 5, step: 0.1, label: 'Width (m)' },
    wall: { value: 1.7, min: 0, max: 2.2, step: 0.05, label: 'Wall height at the eaves (m; 0: an A tent)' },
    ridge: { value: 2.6, min: 1.2, max: 3.8, step: 0.05, label: 'Ridge height (m)' },
    material: { value: 'canvas', options: ['canvas', 'linen', 'cotton', 'nylon', 'leather'], label: 'Cloth' },
    color: { value: '#cdbf9a', color: true, label: 'Colour' },
    stakes: { value: 180, min: 40, max: 800, step: 10, label: 'What a stake holds (N)' },
    furnish: { value: true, label: 'A cot and a chest inside' },
  },
  build(p) {
    const L = p.length, W = p.width, wall = Math.min(p.wall, p.ridge - 0.4), R = p.ridge;
    const prims = [];
    // the two uprights and the ridge pole
    for (const sx of [-1, 1]) prims.push({ shape: 'cylinder', a: [sx * (L / 2 - 0.06), 0, 0], b: [sx * (L / 2 - 0.06), R - 0.02, 0], r: 0.04, ...WOOD });
    prims.push({ shape: 'cylinder', a: [-L / 2 - 0.08, R - 0.03, 0], b: [L / 2 + 0.08, R - 0.03, 0], r: 0.03, ...WOOD });
    if (p.furnish) {
      prims.push({ shape: 'box', min: [-L / 2 + 0.3, 0.28, -W / 2 + 0.25], max: [-L / 2 + 2.2, 0.34, -W / 2 + 0.95], material: 'cotton', color: [0.5, 0.46, 0.38], moisture: 0.08 });
      for (const x of [-L / 2 + 0.35, -L / 2 + 2.1]) prims.push({ shape: 'box', min: [x, 0, -W / 2 + 0.28], max: [x + 0.05, 0.28, -W / 2 + 0.92], ...DARK_WOOD });
      prims.push({ shape: 'box', min: [-L / 2 + 0.4, 0, W / 2 - 0.85], max: [-L / 2 + 1.15, 0.42, W / 2 - 0.35], ...DARK_WOOD });
    }
    const slope = Math.hypot(W / 2, R - wall);
    const sp = Math.max(0.14, Math.min(0.18, L / 22));
    const look = { kind: 'canvas' };
    const base = { material: p.material, color: p.color, look, hung: 'stakes', stakeStrength: p.stakes, voxels: false };
    // the body: one sheet from the foot of one wall, over the ridge, to the foot of the other
    const prof = [[0, 0, 0], [0, wall, 0], [0, R, W / 2], [0, wall, W], [0, 0, W]];
    const len = 2 * (wall + slope);
    const pins = [];
    const cols = Math.round(L / sp) + 1;
    for (let i = 0; i < cols; i++) pins.push({ x: (i * L) / (cols - 1), y: wall + slope, kind: 'lacing', strength: 0 }); // (the ridge)
    if (wall > 0.05) for (let i = 0; i < cols; i += 3) for (const y of [wall, wall + 2 * slope]) pins.push({ x: (i * L) / (cols - 1), y, kind: 'guy', strength: 700 }); // (the eaves on their guy lines)
    const cloths = [{ ...base, name: "the tent's wall", origin: [-L / 2, 0.02, -W / 2], u: [1, 0, 0], v: [0, 0, 1], width: L, height: len, spacing: sp, profile: prof, pins, pinTop: 3, pinKind: 'stake', pinStrength: p.stakes, pinBottom: 3, slack: 0.03, calm: true, wall: true, swayK: 0.25 }];
    // the back gable: laced to the roof along its top, staked along its foot
    const gable = [[W / 2, 0], [W, R - wall], [W, R], [0, R], [0, R - wall]];
    cloths.push({ ...base, name: "the tent's back wall", origin: [-L / 2 + 0.015, R, -W / 2], u: [0, 0, 1], v: [0, -1, 0], width: W, height: R - 0.02, spacing: sp, outline: gable, pinTop: 'shape', pinStrength: 0, pinBottom: 3, pinLeft: 'all', pinRight: 'all', calm: true, wall: true, swayK: 0.25 });
    // the door: two flaps laced to the roof and to their corners, loose down the middle and along the foot
    const fsp = 0.11;
    cloths.push({ ...base, name: "the tent's door flap", origin: [L / 2 - 0.015, R, -W / 2], u: [0, 0, 1], v: [0, -1, 0], width: W / 2 + 0.03, height: R - 0.04, spacing: fsp, outline: [[W / 2 + 0.03, 0], [W / 2 + 0.03, R], [0, R], [0, R - wall]], pinTop: 'shape', pinStrength: 0, pinLeft: 'all', look, hung: 'lacing' });
    cloths.push({ ...base, name: "the tent's door flap", origin: [L / 2 + 0.005, R, -0.03], u: [0, 0, 1], v: [0, -1, 0], width: W / 2 + 0.03, height: R - 0.04, spacing: fsp, outline: [[0, 0], [W / 2 + 0.03, R - wall], [W / 2 + 0.03, R], [0, R]], pinTop: 'shape', pinStrength: 0, pinRight: 'all', look, hung: 'lacing' });
    // guy lines from the eaves and the ridge's ends to their stakes
    const lines = [];
    const guy = (a, b) => lines.push({ kind: 'cord', points: [a, b], length: Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) * 1.002, pins: [{ s: 0, at: a }, { s: 'end', at: b }], name: 'a guy line' });
    if (wall > 0.05) for (const x of [-L / 2, 0, L / 2]) for (const sz of [-1, 1]) guy([x, wall + 0.02, sz * W / 2], [x, 0.03, sz * (W / 2 + 0.8)]);
    for (const sx of [-1, 1]) guy([sx * (L / 2 + 0.08), R - 0.03, 0], [sx * (L / 2 + 1.5), 0.03, 0]);
    return { prims, cloths, lines };
  },
};

export const tarpaulin = {
  label: 'Tarpaulin lashed over a load',
  params: {
    length: { value: 2.2, min: 1, max: 6, step: 0.1, label: 'Load length (m)' },
    width: { value: 1.3, min: 0.6, max: 3, step: 0.1, label: 'Load width (m)' },
    height: { value: 1.0, min: 0.3, max: 2.5, step: 0.05, label: 'Load height (m)' },
    material: { value: 'pvc', options: ['pvc', 'canvas', 'nylon'], label: 'Tarpaulin' },
    color: { value: '#3d5c46', color: true, label: 'Colour' },
    lashing: { value: 250, min: 40, max: 1500, step: 10, label: 'What a lashing holds (N)' },
  },
  build(p) {
    const L = p.length, W = p.width, H = p.height;
    const prims = [];
    // the load: crates on a pallet
    prims.push({ shape: 'box', min: [-L / 2, 0, -W / 2], max: [L / 2, 0.1, W / 2], ...DARK_WOOD });
    const nx = Math.max(1, Math.round(L / 0.75)), nz = Math.max(1, Math.round(W / 0.65));
    for (let i = 0; i < nx; i++)
      for (let k = 0; k < nz; k++) {
        const x0 = -L / 2 + (i * L) / nx, z0 = -W / 2 + (k * W) / nz;
        prims.push({ shape: 'box', min: [x0 + 0.02, 0.1, z0 + 0.02], max: [x0 + L / nx - 0.02, H - ((i + k) % 2 ? 0.02 : 0.12), z0 + W / nz - 0.02], material: 'wood', color: (i + k) % 2 ? [0.5, 0.39, 0.25] : [0.44, 0.33, 0.21], anchored: true });
      }
    // the sheet: up one long side, over the top, down the other; its ends hanging over
    const g = 0.05, foot = 0.14, end = 0.4;
    const prof = [[0, 0, 0], [0, H + g - foot, 0], [0, H + g - foot, W + 2 * g], [0, 0, W + 2 * g]];
    const sp = 0.13;
    const cloths = [{ material: p.material, color: p.color, name: 'the tarpaulin', origin: [-L / 2 - end, foot, -W / 2 - g], u: [1, 0, 0], v: [0, 0, 1], width: L + 2 * end, height: 2 * (H + g - foot) + W + 2 * g, spacing: sp, profile: prof, pinTop: 3, pinStrength: p.lashing, pinBottom: 3, stakeStrength: p.lashing, slack: 0.04, calm: true, swayK: 0.2, look: { kind: p.material === 'pvc' ? 'tarp' : 'canvas' }, hung: 'lashings', draw: false, voxels: false, boxes: [{ c: [0, H / 2, 0], half: [L / 2 + 0.01, H / 2 + 0.012, W / 2 + 0.01] }] }];
    return { prims, cloths };
  },
};

export const clothWalker = {
  label: 'Walker through cloth (a man on his round: draws curtains aside, cuts through canvas)',
  params: {
    stops: { value: 1, min: 1, max: 4, step: 1, label: 'Points of his round (after where he stands)' },
    x1: { value: 0, min: -60, max: 60, step: 0.1, label: 'Point 1: x (m, from where he stands)' },
    z1: { value: 5, min: -60, max: 60, step: 0.1, label: 'Point 1: z' },
    x2: { value: 0, min: -60, max: 60, step: 0.1, label: 'Point 2: x' },
    z2: { value: 0, min: -60, max: 60, step: 0.1, label: 'Point 2: z' },
    x3: { value: 0, min: -60, max: 60, step: 0.1, label: 'Point 3: x' },
    z3: { value: 0, min: -60, max: 60, step: 0.1, label: 'Point 3: z' },
    x4: { value: 0, min: -60, max: 60, step: 0.1, label: 'Point 4: x' },
    z4: { value: 0, min: -60, max: 60, step: 0.1, label: 'Point 4: z' },
    then: { value: 'back', options: ['back', 'loop', 'once'], label: 'Then (back the way he came, round to the start, or he stays)' },
    pace: { value: 1.3, min: 0.5, max: 4.5, step: 0.1, label: 'Pace (m/s; a run from 2.3: he barges through instead of drawing a curtain aside)' },
    wait: { value: 2, min: 0, max: 60, step: 0.5, label: 'He stands at each end (s)' },
    delay: { value: 0, min: 0, max: 120, step: 0.5, label: 'He sets off after (s)' },
    blade: { value: true, label: 'A knife on him (a tent wall in his way: he cuts through it)' },
    dress: { value: 'traveller', options: ['traveller', 'home', 'winter', 'soldier'], label: 'Dressed as (a cloak over his clothes, his own clothes, a coat and scarf, a soldier in kit)' },
    seed: { value: 1, min: 1, max: 999, step: 1, label: 'Who he is (his looks)' },
    // (WP-SHELLWORLD: an agent as designed in the Rig, ai/agents.js agentToMan's man, instead of the dress: his name, looks,
    // clothes and kit's gear (bare-handed on his round); a person made from a picture walks as his shell, render/shellFigure.js)
    agent: { value: null, list: true, label: 'As designed in the Rig (an agent of the library: his looks, clothes and kit; instead of Dressed as)' },
  },
  build(p) {
    const pts = [[0, 0]];
    for (let k = 1; k <= Math.round(p.stops); k++) pts.push([p['x' + k], p['z' + k]]);
    const last = pts.length - 1;
    const route = p.then === 'back' ? [...pts.slice(1, last), [...pts[last], p.wait], ...pts.slice(1, last).reverse(), [...pts[0], p.wait]] : [...pts.slice(1, last), [...pts[last], p.wait], ...(p.then === 'loop' ? [[...pts[0], p.wait]] : [])];
    const dress = p.dress === 'soldier' ? null : dressedAs(p.dress, Math.round(p.seed));
    const yaw = Math.atan2(pts[1][0], pts[1][1]);
    const A = p.agent && typeof p.agent === 'object' ? p.agent : null;
    // (an agent of the library: as he was designed, bare-handed on his round)
    const own = A
      ? { name: A.name || 'the man', archetype: A.archetype ?? 'soldier', ...(A.looks ? { looks: { ...A.looks } } : {}), ...(A.body ? { body: { ...A.body } } : {}), ...(A.voice ? { voice: { ...A.voice } } : {}), ...(A.skills ? { skills: A.skills.slice() } : {}), kit: fullKit(A.role, { ...(A.kit ?? {}), primary: 'none' }) }
      : null;
    return {
      prims: [],
      enemies: [{ p: [0, 0, 0], yaw, clothWalk: { route, pace: p.pace, wait: p.delay, loop: p.then !== 'once', blade: !!p.blade }, guardCtl: true, loadout: 'unarmed', kit: { primary: 'none' }, ...(own ? own : dress ? { ...dress, kit: { ...dress.kit, primary: 'none' }, name: 'the man' } : { name: p.dress === 'soldier' ? 'the soldier' : 'the man' }) }],
    };
  },
};

export const CLOTH_WORKS = { curtain, banner, flag, marketStall, tent, tarpaulin, clothWalker };
