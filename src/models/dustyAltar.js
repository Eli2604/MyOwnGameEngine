/**
 * An altar crypt in the catacombs, untouched for centuries (PLAN3 EW; the catacomb scene `catacombAltar`):
 * a gallery cut into the limestone (as models/catacombs.js cuts them, torches on its walls) opening into a
 * square chamber, three steps up to a dais, a stone altar on it under a slab top, stone candle stands either
 * side. Everything that faces up lies under thick dust (a patch of the settled layer, sim/dustLayer.js: the
 * floor, the steps, the altar's top; a thinner one in the gallery), and on the altar's top, under the dust,
 * a treasure map (`dustMap`: drawn by render/dustLayer.js; it shows as the dust is blown or wiped off it).
 * Cobwebs across the corners, the candle stands and the steps (models/spiderWeb.js tangles).
 *
 * Local frame: the origin on the floor in the middle of the chamber, the altar towards +z, the gallery
 * leaving towards −z for `gallery` metres (its mouth open at its far end).
 */
import { webSpec } from './spiderWeb.js';

export default {
  label: 'Altar crypt under the dust (catacombs)',
  params: {
    size: { value: 6, min: 4, max: 10, step: 0.5, label: 'Chamber size (m)' },
    height: { value: 2.8, min: 2.2, max: 4, step: 0.1, label: 'Chamber height (m)' },
    gallery: { value: 6, min: 0, max: 12, step: 0.5, label: 'Gallery to the chamber (m)' },
    dust: { value: 2.4, min: 0, max: 8, step: 0.1, label: 'Dust in the chamber (mm)' },
    galleryDust: { value: 0.7, min: 0, max: 4, step: 0.1, label: 'Dust in the gallery (mm)' },
    map: { value: true, label: 'A treasure map under the dust on the altar' },
    webs: { value: true, label: 'Cobwebs across the corners, the candle stands and the steps' },
    torches: { value: true, label: 'Torches burning on the walls' },
  },
  build(p, { h }) {
    const S = p.size / 2;
    const H = p.height;
    const G = p.gallery;
    const cw = 0.9; // the gallery's half width
    const T = Math.max(2 * h, 0.35); // the rock round it
    const rock = { material: 'bedrock', anchored: true, variation: 0.02 };
    const stone = { material: 'ashlar', anchored: true, color: [0.74, 0.7, 0.62], variation: 0.04 };
    const prims = [
      // the rock it is cut into, the chamber and the gallery carved out of it (the floor's layer kept)
      { shape: 'box', min: [-S - T, 0, -S - G - T], max: [S + T, H + T, S + T], ...rock, mode: 'fill' },
      { shape: 'box', min: [-S, h * 0.5, -S], max: [S, H, S], mode: 'carve' },
      { shape: 'box', min: [-cw, h * 0.5, -S - G - T - 0.01], max: [cw, 2.3, -S + 0.01], mode: 'carve' },
    ];
    // three steps up to the dais (a rise of 0.2 each), the dais to the back wall
    const RISE = Math.max(0.2, Math.round(0.2 / h) * h);
    const zd = S - 2.2; // the dais's front edge
    for (let k = 0; k < 2; k++) prims.push({ shape: 'box', min: [-S + 0.6, 0, zd - 0.8 + k * 0.4], max: [S - 0.6, RISE * (k + 1), S], ...stone });
    const top0 = RISE * 2; // the dais's top
    prims.push({ shape: 'box', min: [-S + 0.6, 0, zd], max: [S - 0.6, top0 + RISE, S], ...stone });
    const dais = top0 + RISE;
    // the altar: a body and a slab top overhanging it (its top at ~1 m over the dais)
    const az = zd + 1.0; // the altar's middle, along z
    const at = dais + Math.round(1.0 / h) * h; // its top
    prims.push({ shape: 'box', min: [-0.8, dais, az - 0.35], max: [0.8, at - Math.max(h, 0.1), az + 0.35], ...stone, color: [0.7, 0.66, 0.58] });
    prims.push({ shape: 'box', min: [-1.0, at - Math.max(h, 0.1), az - 0.5], max: [1.0, at, az + 0.5], ...stone, color: [0.78, 0.74, 0.66] });
    // stone candle stands either side of it
    const sx = 1.55, sh = dais + Math.round(1.1 / h) * h;
    for (const s of [-1, 1]) prims.push({ shape: 'box', min: [s * sx - 0.15, dais, az - 0.15], max: [s * sx + 0.15, sh, az + 0.15], ...stone });
    // torches on the walls (drawn by render/torches.js, as the catacombs' are): two in the gallery, two in the chamber
    const heaters = [];
    const torch = (base, out) => {
      const tip = [base[0] + out[0] * 0.28, base[1] + 0.32, base[2] + out[2] * 0.28];
      const bw = Math.max(h, 0.08);
      prims.push(
        { shape: 'box', min: [base[0] - bw / 2, base[1] - 0.12, base[2] - bw / 2], max: [base[0] + bw / 2, base[1] + 0.04, base[2] + bw / 2], material: 'steel', color: [0.12, 0.11, 0.1], anchored: true, hidden: true },
        { shape: 'capsule', a: base, b: tip, r: Math.max(0.025, h * 0.6), material: 'wood', density: 0.6, color: [0.3, 0.2, 0.12], anchored: true, hidden: true },
        { shape: 'sphere', c: tip, r: Math.max(0.06, h * 0.8), material: 'wood', density: 0.9, moisture: 0, color: [0.12, 0.07, 0.04], anchored: true, hidden: true },
      );
      heaters.push({ pos: [tip[0], tip[1] + 0.05, tip[2]], power: 1500, radius: 0.05, height: 0.35, light: true, label: 'torch' });
    };
    if (p.torches) {
      if (G > 2) torch([-cw + 0.02, 1.5, -S - G * 0.55], [1, 0, 0]);
      torch([S - 0.02, 1.55, -S + 1.2], [-1, 0, 0]);
      torch([-S + 0.02, 1.55, zd - 0.3], [1, 0, 0]);
    }
    // cobwebs: tangles in the upper corners, between a candle stand and the back wall, at the foot of the steps
    const webs = [];
    if (p.webs) {
      const tangle = (at, facing, radius, seed, tilt = 0) => webs.push(webSpec({ kind: 'tangle', radius, radials: 14, turns: 10, dew: 'none', facing, tilt, seed }, at));
      tangle([S - 0.22, H - 0.22, S - 0.22], 45, 0.38, 3);
      tangle([-S + 0.22, H - 0.22, S - 0.22], -45, 0.38, 5);
      tangle([S - 0.22, H - 0.22, -S + 0.22], -45, 0.3, 7);
      tangle([-S + 0.22, H - 0.22, -S + 0.22], 45, 0.32, 9);
      // from the candle stands to the back wall, and over the altar's back edge
      tangle([sx, sh - 0.2, (az + 0.15 + S) / 2], 0, 0.42, 11);
      tangle([-sx, sh - 0.2, (az + 0.15 + S) / 2], 0, 0.42, 13);
      // in the corners of the steps where they meet the side walls
      tangle([-S + 0.75, RISE * 1.2, zd - 0.6], 45, 0.2, 15);
      tangle([S - 0.75, RISE * 1.2, zd - 0.6], -45, 0.2, 17);
      // a big one across the chamber's mouth, high in the gallery's end
      if (G > 0) webs.push(webSpec({ kind: 'orb', radius: 0.45, radials: 22, turns: 26, dew: 'none', facing: 90, seed: 21 }, [0, 1.75, -S - 0.3]));
    }
    // the dust: thick in the chamber (the floor, the steps, the dais, the altar's top), thinner in the gallery
    const mapW = 0.62, mapL = 0.44;
    const dustCovers = [
      {
        label: 'the crypt', kind: 'dust', mm: p.dust, color: [0.58, 0.54, 0.47], rate: 0.008, seed: 7,
        min: [-S, -S], max: [S, S], y0: 0, y1: at + 0.05,
        under: p.map ? [{ label: 'A treasure map', min: [-mapW / 2, az - mapL / 2], max: [mapW / 2, az + mapL / 2] }] : [],
      },
    ];
    if (G > 0.5 && p.galleryDust > 0) dustCovers.push({ label: 'the gallery', kind: 'dust', mm: p.galleryDust, color: [0.56, 0.52, 0.45], rate: 0.004, seed: 3, min: [-cw, -S - G], max: [cw, -S], y0: 0, y1: 1 });
    const props = p.map ? [{ type: 'dustMap', p: [0, at, az], w: mapW, l: mapL, seed: 17 }] : [];
    // everything else that faces up under a fine grey film (the scene's baked cover: render/settleCover.js)
    const settle = { kind: 'dust', amount: Math.min(0.85, 0.25 + p.dust * 0.22), color: [0.58, 0.54, 0.47] };
    return { prims, heaters, webs, dustCovers, settle, props, altarTop: at };
  },
};
