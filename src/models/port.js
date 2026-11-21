import { hexToRgb } from './util.js';

/**
 * The container terminal's equipment and the highway's furniture (src/portCity.js), after a
 * terminal like Antwerp's Deurganckdok: ship-to-shore gantry cranes, blocks of container stacks
 * (each container a box of steel, 20 or 40 ft, in the lines' colours), straddle carriers, a
 * container ship moored at the quay, a rail spur with its wagons, the gate's lanes under their
 * canopy, light masts, crash barriers, a bridge, a sign gantry, the terminal's buildings.
 *
 * Made for a coarse grid (a metre's voxel: the terminal is hundreds of metres across): solid
 * shapes, a container a box. Everything anchored (scenery: it stands where it is built).
 */

/** Containers (ISO): 40 and 20 ft long, 8 ft wide, 8 ft 6 in high (m). */
export const FT40 = 12.19;
export const FT20 = 6.06;
export const CW = 2.44;
export const CH = 2.59;
/** The lines' colours (a box each). */
export const LINE_COLOURS = ['#2f6fb0', '#c43c2c', '#d9a21b', '#2e7d4f', '#8c8f93', '#e06a1f', '#1d3f6e', '#7a2e2a', '#5b8fbf', '#d8d4c8', '#3f5f3a', '#b85c8a'];
const REEFER = '#e8eaec';
const steel = (color, o = {}) => ({ material: 'steel', color: hexToRgb(color), anchored: true, variation: 0.04, ...o });
const box = (min, max, color, o = {}) => ({ shape: 'box', min, max, ...steel(color, o) });

/** A container as a box (along x), its colour from the rng unless given. */
function containerPrim(x0, y0, z0, len, color) {
  return box([x0, y0, z0], [x0 + len, y0 + CH, z0 + CW], color);
}
const pick = (rng, list) => list[Math.floor(rng() * list.length) % list.length];

/**
 * A ship-to-shore gantry crane, its boom along +z (out over the water): four legs on the quay's
 * two rails (gauge apart, span apart along the quay), the portal's girders, the boom and its
 * backreach, the A-frame with its stays, the machinery house, the trolley with the spreader
 * (and a container on it) hanging at `lift` (0 down on the ship's deck … 1 up at the boom).
 */
export const stsCrane = {
  label: 'Ship-to-shore gantry crane',
  params: {
    gauge: { value: 26, min: 10, max: 40, step: 0.5, label: 'Rail gauge (m, across the quay)' },
    span: { value: 16, min: 8, max: 30, step: 0.5, label: 'Legs apart along the quay (m)' },
    height: { value: 30, min: 12, max: 50, step: 0.5, label: 'Boom height (m)' },
    outreach: { value: 36, min: 10, max: 70, step: 0.5, label: 'Outreach past the waterside rail (m)' },
    backreach: { value: 12, min: 4, max: 30, step: 0.5, label: 'Backreach behind the landside rail (m)' },
    trolley: { value: 22, min: -20, max: 70, step: 0.5, label: 'Trolley position (m past the waterside rail)' },
    lift: { value: 0.55, min: 0, max: 1, step: 0.01, label: 'Spreader height (0 low … 1 at the boom)' },
    load: { value: true, label: 'A container on the spreader' },
    liftFloor: { value: 6, min: -10, max: 30, step: 0.5, label: 'Lowest the spreader goes (m above the quay)' },
    color: { value: '#3d78c2', color: true, label: 'Colour' },
    bare: { value: false, label: 'Without its trolley and spreader (drawn moving: src/harbour/terminal.js)' },
    seed: { value: 1, min: 1, max: 999, step: 1, label: 'Seed' },
  },
  build(p, { rng }) {
    const H = p.height;
    const g = p.gauge / 2;
    const s = p.span / 2;
    const zw = g; // waterside rail
    const zl = -g; // landside rail
    const zTip = zw + p.outreach;
    const zBack = zl - p.backreach;
    const c = p.color;
    const white = '#e6e7e8';
    const prims = [];
    // legs and their bogies on the rails
    for (const x of [-s, s])
      for (const z of [zw, zl]) {
        prims.push(box([x - 0.7, 1, z - 0.7], [x + 0.7, H, z + 0.7], c));
        prims.push(box([x - 2.5, 0, z - 0.6], [x + 2.5, 1.2, z + 0.6], '#3a3a3a'));
      }
    // the portal: girders along the quay at the top and the sill beams across at 12 m
    for (const z of [zw, zl]) prims.push(box([-s - 0.7, H - 2, z - 0.8], [s + 0.7, H, z + 0.8], c));
    for (const x of [-s, s]) prims.push(box([x - 0.6, 12, zl], [x + 0.6, 13.4, zw], c));
    // the boom: two box girders from the backreach to the tip, cross ties
    for (const x of [-3.2, 3.2]) prims.push(box([x - 0.7, H, zBack], [x + 0.7, H + 2.4, zTip], c));
    for (let z = zBack; z <= zTip; z += 8) prims.push(box([-3.2, H + 1.6, z - 0.4], [3.2, H + 2.4, z + 0.4], c));
    // the A-frame over the landside legs, its stays to the tip and the backreach
    const apex = [0, H + 13, zl + 4];
    for (const x of [-s, s]) {
      prims.push({ shape: 'cylinder', a: [x, H, zl], b: [x * 0.25, apex[1], apex[2]], r: 0.6, ...steel(c) });
      prims.push({ shape: 'cylinder', a: [x, H, zw], b: [x * 0.25, apex[1], apex[2]], r: 0.5, ...steel(c) });
    }
    prims.push(box([-s * 0.25 - 0.6, apex[1] - 1, apex[2] - 0.6], [s * 0.25 + 0.6, apex[1] + 0.4, apex[2] + 0.6], c));
    for (const x of [-3.2, 3.2]) {
      prims.push({ shape: 'cylinder', a: [x * 0.3, apex[1], apex[2]], b: [x, H + 2.4, zTip - 1], r: 0.15, ...steel('#555a60') });
      prims.push({ shape: 'cylinder', a: [x * 0.3, apex[1], apex[2]], b: [x, H + 2.4, zBack + 1], r: 0.15, ...steel('#555a60') });
    }
    // the machinery house on the backreach
    prims.push(box([-4, H + 2.4, zBack + 1], [4, H + 6.4, zl - 2], white));
    if (p.bare) return { prims };
    // the trolley on the boom, the operator's cab under it, the spreader on its ropes
    const zt = zw + p.trolley;
    prims.push(box([-3.6, H - 1, zt - 3], [3.6, H + 0.2, zt + 3], white));
    prims.push(box([1, H - 3.4, zt - 1.2], [3.2, H - 1, zt + 1.2], '#20303c'));
    const yLow = p.liftFloor;
    const ys = yLow + (H - 4 - yLow) * p.lift;
    for (const x of [-1.6, 1.6]) prims.push({ shape: 'cylinder', a: [x, ys + 0.6, zt], b: [x, H - 1, zt], r: 0.08, ...steel('#404040') });
    prims.push(box([-FT40 / 2, ys, zt - CW / 2], [FT40 / 2, ys + 0.6, zt + CW / 2], '#e0b52a'));
    if (p.load) prims.push(containerPrim(-FT40 / 2, ys - CH, zt - CW / 2, FT40, pick(rng, LINE_COLOURS)));
    // (along x: the spreader turned with the boxes on the ship, fore and aft: x is along the quay)
    return { prims };
  },
};

/**
 * A block of container stacks: `bays` bays of 40 ft along x (a share of them two 20 ft boxes
 * instead), `rows` rows along z with lanes between them for the straddle carriers' legs, stacked
 * up to `tiers` high (fill: how full the block is). Reefers: white boxes in a steel rack (posts
 * in the lanes, the walkway beams over them, the power trays). Its origin: the block's middle.
 */
export const containerBlock = {
  label: 'Container stacks (a block)',
  params: {
    bays: { value: 3, min: 1, max: 12, step: 1, label: 'Bays (40 ft) along X' },
    rows: { value: 5, min: 1, max: 12, step: 1, label: 'Rows along Z' },
    tiers: { value: 3, min: 1, max: 6, step: 1, label: 'Tiers (highest)' },
    fill: { value: 0.7, min: 0, max: 1, step: 0.05, label: 'How full' },
    twenty: { value: 0.3, min: 0, max: 1, step: 0.05, label: 'Share of 20 ft boxes' },
    rowGap: { value: 1.6, min: 0.2, max: 4, step: 0.1, label: 'Lane between rows (m)' },
    bayGap: { value: 0.4, min: 0, max: 3, step: 0.1, label: 'Gap between bays (m)' },
    reefer: { value: false, label: 'Reefers in a rack' },
    seed: { value: 1, min: 1, max: 999, step: 1, label: 'Seed' },
  },
  build(p, { rng }) {
    const pitchX = FT40 + p.bayGap;
    const pitchZ = CW + p.rowGap;
    const X0 = -(p.bays * pitchX - p.bayGap) / 2;
    const Z0 = -(p.rows * pitchZ - p.rowGap) / 2;
    const prims = [];
    for (let b = 0; b < p.bays; b++)
      for (let r = 0; r < p.rows; r++) {
        // (how high this stack is: the block's fill, a little ragged)
        const t = Math.max(0, Math.min(p.tiers, Math.round(p.tiers * p.fill + (rng() - 0.5) * 2.2)));
        const x0 = X0 + b * pitchX;
        const z0 = Z0 + r * pitchZ;
        const twenty = rng() < p.twenty;
        for (let k = 0; k < t; k++) {
          const y0 = k * CH;
          if (twenty) {
            prims.push(containerPrim(x0, y0, z0, FT20, p.reefer ? REEFER : pick(rng, LINE_COLOURS)));
            if (rng() < 0.85) prims.push(containerPrim(x0 + FT40 - FT20, y0, z0, FT20, p.reefer ? REEFER : pick(rng, LINE_COLOURS)));
          } else prims.push(containerPrim(x0, y0, z0, FT40, p.reefer ? REEFER : pick(rng, LINE_COLOURS)));
        }
      }
    if (p.reefer) {
      // the rack: posts at the bays' ends in every lane, the walkway beams along the lanes over the
      // top tier, the power trays across
      const top = p.tiers * CH + 0.4;
      const len = p.bays * pitchX;
      for (let r = 0; r <= p.rows; r++) {
        const z = Z0 + r * pitchZ - p.rowGap / 2;
        for (let b = 0; b <= p.bays; b++) prims.push(box([X0 + b * pitchX - 0.2 - p.bayGap / 2, 0, z - 0.2], [X0 + b * pitchX + 0.2 - p.bayGap / 2, top + 1.1, z + 0.2], '#c9a227'));
        prims.push(box([X0 - p.bayGap / 2, top, z - 0.5], [X0 + len - p.bayGap / 2, top + 0.3, z + 0.5], '#8a8d90'));
      }
      for (let b = 0; b <= p.bays; b++) prims.push(box([X0 + b * pitchX - 0.3 - p.bayGap / 2, top + 0.8, Z0 - p.rowGap / 2], [X0 + b * pitchX + 0.3 - p.bayGap / 2, top + 1.1, Z0 + p.rows * pitchZ - p.rowGap / 2], '#555a60'));
    }
    return { prims };
  },
};

/**
 * Where a container ship (below) stows its boxes on deck, in its own frame (x along it from
 * amidships, z across, y up from the keel): its bays' starts along x (each a 40 ft box long), the
 * rows' starts across, the first tier's floor (on the hatch covers). Shared with the terminal's
 * work (src/harbour/terminal.js), which draws the boxes of a ship it works.
 */
export function shipStowage(p) {
  const L = p.length / 2;
  const bow = Math.min(22, p.length * 0.15);
  const bays = [];
  for (let x = -L + 24; x + FT40 <= L - bow - 8; x += FT40 + 1.2) bays.push(x);
  const n = Math.max(1, Math.floor((p.beam - 2) / (CW + 0.1)));
  const z0 = -(n * (CW + 0.1)) / 2;
  return { bays, rows: Array.from({ length: n }, (_, r) => z0 + r * (CW + 0.1)), floor: p.depth + 0.8 };
}

/**
 * A container ship moored alongside (along x, its bow to +x, its port side to −z: the quay): the
 * hull (red below the waterline, dark above), the deck's bays of boxes stacked over the hatches,
 * the accommodation and the bridge aft with its wings, the funnel, the mooring lines to the
 * bollards on the quay (quayHeight above its keel, quayGap off its side). Its origin: the keel,
 * amidships. Hollow (a shell of plating, the deck).
 */
export const containerShip = {
  label: 'Container ship (moored)',
  params: {
    length: { value: 160, min: 40, max: 400, step: 1, label: 'Length (m)' },
    beam: { value: 24, min: 8, max: 60, step: 0.5, label: 'Beam (m)' },
    depth: { value: 14, min: 5, max: 30, step: 0.5, label: 'Keel to main deck (m)' },
    draft: { value: 9, min: 2, max: 20, step: 0.5, label: 'Draft (m)' },
    tiers: { value: 4, min: 0, max: 8, step: 1, label: 'Tiers on deck (highest)' },
    fill: { value: 0.75, min: 0, max: 1, step: 0.05, label: 'How loaded' },
    quayHeight: { value: 13, min: 0, max: 40, step: 0.5, label: 'Quay above the keel (m: its mooring lines)' },
    quayGap: { value: 2, min: 0, max: 20, step: 0.5, label: 'Off the quay (m)' },
    hullColor: { value: '#26364a', color: true, label: 'Hull colour' },
    seed: { value: 1, min: 1, max: 999, step: 1, label: 'Seed' },
  },
  build(p, { rng, h }) {
    const L = p.length / 2;
    const B = p.beam / 2;
    const D = p.depth;
    const bow = Math.min(22, p.length * 0.15);
    const hull = [[-L, -B], [L - bow, -B], [L, 0], [L - bow, B], [-L, B]];
    const inner = [[-L + 1.2, -B + 1.2], [L - bow, -B + 1.2], [L - 2.5, 0], [L - bow, B - 1.2], [-L + 1.2, B - 1.2]];
    const wl = p.draft;
    const prims = [
      { shape: 'prism', poly: hull, y0: 0, y1: wl - 0.5, ...steel('#8a2a22') },
      { shape: 'prism', poly: hull, y0: wl - 0.5, y1: D, ...steel(p.hullColor) },
      { shape: 'prism', poly: inner, y0: 1.2, y1: D - Math.max(1.2, h), mode: 'carve' },
      // a white sheer line, the forecastle
      { shape: 'prism', poly: hull, y0: D - 0.4, y1: D, ...steel('#d8d8d4') },
      { shape: 'prism', poly: [[L - bow - 8, -B], [L - bow, -B], [L, 0], [L - bow, B], [L - bow - 8, B]], y0: D, y1: D + 2.5, ...steel(p.hullColor) },
    ];
    // the accommodation aft: its decks, the bridge and its wings on top, the funnel behind it
    const ax0 = -L + 9;
    const ax1 = -L + 21;
    prims.push(box([ax0, D, -B + 3], [ax1, D + 14, B - 3], '#ecebe6'));
    for (let y = D + 2; y < D + 14; y += 2.8) prims.push(box([ax1 - 0.3, y, -B + 3.5], [ax1 + 0.05, y + 1, B - 3.5], '#1d2a33'));
    prims.push(box([ax0 + 2, D + 14, -B], [ax1, D + 16.5, B], '#ecebe6'));
    prims.push(box([ax1 - 0.3, D + 15, -B + 0.5], [ax1 + 0.05, D + 16.2, B - 0.5], '#1d2a33'));
    prims.push(box([-L + 3, D, -2.5], [-L + 8.5, D + 18, 2.5], '#2b2b2b'));
    prims.push(box([-L + 3, D + 13, -2.6], [-L + 8.5, D + 15, 2.6], '#c43c2c'));
    // the boxes on deck: bays from the accommodation to the forecastle, rows across, stacked
    const S = shipStowage(p);
    for (const x of S.bays) {
      // (a hatch cover under each bay)
      prims.push(box([x - 0.3, D, -B + 1], [x + FT40 + 0.3, D + 0.8, B - 1], '#3f4a52'));
      for (const z of S.rows) {
        const t = Math.max(0, Math.min(p.tiers, Math.round(p.tiers * p.fill + (rng() - 0.5) * 2.5)));
        for (let k = 0; k < t; k++) prims.push(containerPrim(x, S.floor + k * CH, z, FT40, pick(rng, LINE_COLOURS)));
      }
    }
    // the mooring lines: head and stern lines, springs, to the bollards on the quay
    const yq = p.quayHeight;
    const zq = -B - p.quayGap - 1.5;
    for (const [xa, xb] of [[L - bow - 4, L + 14], [L - bow - 10, L - bow - 30], [-L + 4, -L - 14], [-L + 10, -L + 30]]) {
      prims.push({ shape: 'cylinder', a: [xa, D + 0.5, -B], b: [xb, yq, zq], r: 0.08, material: 'polyester', color: [0.85, 0.82, 0.7], anchored: true });
      prims.push({ shape: 'cylinder', a: [xb, yq, zq], b: [xb, yq + 0.8, zq], r: 0.35, ...steel('#2a2a2a') });
    }
    return { prims };
  },
};

/**
 * A straddle carrier (stacks 1 over 3): its legs either side of a row of boxes, on wheel bogies
 * along x (it drives along the rows), the frame on top, the cab high on a corner, the spreader
 * on its ropes (a box on it, or none). Its origin: the middle of its footprint.
 */
export const straddleCarrier = {
  label: 'Straddle carrier',
  params: {
    height: { value: 14, min: 6, max: 20, step: 0.5, label: 'Height (m)' },
    load: { value: true, label: 'A container on the spreader' },
    lift: { value: 0.3, min: 0, max: 1, step: 0.01, label: 'Spreader height (0 down … 1 up)' },
    color: { value: '#d9a21b', color: true, label: 'Colour' },
    bare: { value: false, label: 'Without its spreader (drawn moving: src/harbour/terminal.js)' },
    seed: { value: 1, min: 1, max: 999, step: 1, label: 'Seed' },
  },
  build(p, { rng }) {
    const H = p.height;
    const W = 2.15; // the legs either side of the box (z)
    const Lx = 4.6;
    const c = p.color;
    const prims = [];
    for (const z of [-W, W]) {
      prims.push(box([-Lx - 0.6, 0, z - 0.4], [Lx + 0.6, 1.2, z + 0.4], '#2c2c2c'));
      for (const x of [-Lx, Lx]) prims.push(box([x - 0.4, 1.2, z - 0.4], [x + 0.4, H - 1, z + 0.4], c));
      prims.push(box([-Lx - 0.5, H - 1.6, z - 0.5], [Lx + 0.5, H, z + 0.5], c));
    }
    for (const x of [-Lx, Lx]) prims.push(box([x - 0.5, H - 1.4, -W], [x + 0.5, H, W], c));
    prims.push(box([-2.5, H, -W], [1, H + 1.5, W], '#e6e7e8')); // engine house
    prims.push(box([Lx - 1.6, H - 3.2, W - 0.6], [Lx + 0.6, H - 1, W + 1.4], '#23303a')); // cab
    if (p.bare) return { prims };
    const ys = 0.5 + (H - 4.5) * p.lift;
    prims.push(box([-FT40 / 2 + 0.3, ys + CH, -CW / 2], [FT40 / 2 - 0.3, ys + CH + 0.5, CW / 2], '#e0b52a'));
    for (const x of [-3, 3]) prims.push({ shape: 'cylinder', a: [x, ys + CH + 0.5, 0], b: [x, H - 1.4, 0], r: 0.07, ...steel('#404040') });
    if (p.load) prims.push(containerPrim(-FT40 / 2, ys, -CW / 2, FT40, pick(rng, LINE_COLOURS)));
    return { prims };
  },
};

/**
 * A train on the terminal's rail spur: a diesel locomotive and flat wagons (along x, from its
 * origin on), a 40 ft box or two 20 ft on each wagon (or none).
 */
export const railWagons = {
  label: 'Container train (wagons on a rail spur)',
  params: {
    wagons: { value: 5, min: 1, max: 20, step: 1, label: 'Wagons' },
    fill: { value: 0.8, min: 0, max: 1, step: 0.05, label: 'How loaded' },
    loco: { value: true, label: 'A locomotive at its head' },
    seed: { value: 1, min: 1, max: 999, step: 1, label: 'Seed' },
  },
  build(p, { rng }) {
    const prims = [];
    const wl = 14.5;
    let x = 0;
    if (p.loco) {
      prims.push(box([x, 0.2, -0.8], [x + 4, 1.1, 0.8], '#2a2a2a'));
      prims.push(box([x + 13, 0.2, -0.8], [x + 17, 1.1, 0.8], '#2a2a2a'));
      prims.push(box([x, 1.1, -1.5], [x + 17, 1.6, 1.5], '#2a2a2a'));
      prims.push(box([x + 0.5, 1.6, -1.4], [x + 13.5, 4.2, 1.4], '#1f4e8c'));
      prims.push(box([x + 13.5, 1.6, -1.5], [x + 16.8, 4.3, 1.5], '#e8c21e'));
      x += 18;
    }
    for (let k = 0; k < p.wagons; k++) {
      prims.push(box([x + 0.5, 0.2, -0.8], [x + 3, 1.0, 0.8], '#2a2a2a'));
      prims.push(box([x + wl - 3, 0.2, -0.8], [x + wl - 0.5, 1.0, 0.8], '#2a2a2a'));
      prims.push(box([x, 1.0, -1.35], [x + wl, 1.35, 1.35], '#6b3b2a'));
      if (rng() < p.fill) {
        if (rng() < 0.6) prims.push(containerPrim(x + (wl - FT40) / 2, 1.35, -CW / 2, FT40, pick(rng, LINE_COLOURS)));
        else for (const dx of [0.5, FT20 + 1.2]) prims.push(containerPrim(x + dx, 1.35, -CW / 2, FT20, pick(rng, LINE_COLOURS)));
      }
      x += wl + 1;
    }
    return { prims };
  },
};

/**
 * The terminal's gate: its lanes across z (traffic along x), a booth on each island between them
 * (the check-in: a pedestal and a window), the canopy over all of them on its columns, the OCR
 * portal before it that reads the boxes' numbers.
 */
export const terminalGate = {
  label: 'Terminal gate (lanes, booths, canopy)',
  params: {
    lanes: { value: 4, min: 1, max: 12, step: 1, label: 'Lanes' },
    laneWidth: { value: 6.25, min: 3, max: 8, step: 0.25, label: 'Lane width (m)' },
    length: { value: 12, min: 4, max: 30, step: 0.5, label: 'Canopy length along X (m)' },
    height: { value: 6.5, min: 4, max: 10, step: 0.25, label: 'Canopy height (m)' },
    color: { value: '#d0d4d8', color: true, label: 'Canopy colour' },
  },
  build(p) {
    const W = (p.lanes * p.laneWidth) / 2;
    const Lh = p.length / 2;
    const prims = [];
    for (let k = 0; k <= p.lanes; k++) {
      const z = -W + k * p.laneWidth;
      prims.push(box([-2, 0, z - 0.45], [2, 0.3, z + 0.45], '#c9c4b0')); // the island
      prims.push(box([-1.2, 0.3, z - 0.45], [1.2, 2.8, z + 0.45], '#e8e8e0')); // the booth
      prims.push(box([-1.25, 1.4, z - 0.5], [1.25, 2.3, z + 0.5], '#24333d')); // its window band
      for (const x of [-Lh + 0.5, Lh - 0.5]) prims.push(box([x - 0.3, 0, z - 0.3], [x + 0.3, p.height, z + 0.3], '#8a8d90'));
    }
    prims.push(box([-Lh, p.height, -W - 0.5], [Lh, p.height + 0.9, W + 0.5], p.color));
    prims.push(box([-Lh - 0.2, p.height + 0.2, -W - 0.6], [Lh + 0.2, p.height + 0.7, W + 0.6], '#1f4e8c'));
    // the OCR portal upstream (−x): two posts and the beam with its cameras
    const xo = -Lh - 14;
    for (const z of [-W - 0.6, W + 0.6]) prims.push(box([xo - 0.3, 0, z - 0.3], [xo + 0.3, 7.4, z + 0.3], '#8a8d90'));
    prims.push(box([xo - 0.4, 6.8, -W - 0.6], [xo + 0.4, 7.6, W + 0.6], '#8a8d90'));
    return { prims };
  },
};

/** A light mast: a pole with lamps on a head ring (the yard's, tall) or two arms over a road. */
export const lightMast = {
  label: 'Light mast',
  params: {
    height: { value: 30, min: 4, max: 50, step: 0.5, label: 'Height (m)' },
    kind: { value: 'yard', options: ['yard', 'road'], label: 'Kind (a head of lamps, or two arms)' },
    arm: { value: 2.5, min: 0.5, max: 6, step: 0.1, label: 'Arm (road: m out each side along Z)' },
  },
  build(p) {
    const H = p.height;
    const prims = [{ shape: 'cylinder', a: [0, 0, 0], b: [0, H, 0], r: p.kind === 'yard' ? 0.45 : 0.15, ...steel('#9a9ea2') }];
    if (p.kind === 'yard') {
      prims.push(box([-1.8, H - 0.4, -1.8], [1.8, H + 0.4, 1.8], '#6a6e72'));
      for (const [x, z] of [[-1.6, 0], [1.6, 0], [0, -1.6], [0, 1.6]]) prims.push(box([x - 0.5, H - 1.2, z - 0.5], [x + 0.5, H - 0.4, z + 0.5], '#f4f0d8', { material: 'glass' }));
    } else {
      for (const s of [-1, 1]) {
        prims.push({ shape: 'cylinder', a: [0, H - 0.2, 0], b: [0, H, s * p.arm], r: 0.1, ...steel('#9a9ea2') });
        prims.push(box([-0.3, H - 0.25, s * p.arm - 0.5], [0.3, H, s * p.arm + 0.5], '#f4f0d8', { material: 'glass' }));
      }
    }
    return { prims };
  },
};

/** A crash barrier along x: a steel guard rail on posts, or a concrete step barrier (the median's). */
export const crashBarrier = {
  label: 'Crash barrier',
  params: {
    length: { value: 40, min: 2, max: 400, step: 0.5, label: 'Length along X (m)' },
    kind: { value: 'steel', options: ['steel', 'concrete'], label: 'Kind' },
  },
  build(p) {
    const L = p.length / 2;
    if (p.kind === 'concrete') return { prims: [{ shape: 'box', min: [-L, 0, -0.3], max: [L, 0.9, 0.3], material: 'concrete', color: [0.72, 0.71, 0.68], anchored: true }] };
    const prims = [box([-L, 0.45, -0.1], [L, 0.8, 0.1], '#b8bcc0')];
    for (let x = -L; x <= L; x += 4) prims.push(box([x - 0.08, 0, -0.08], [x + 0.08, 0.75, 0.08], '#8a8d90'));
    return { prims };
  },
};

/**
 * A road bridge along x (its deck `length` long, `width` wide): the deck with its parapets, piers
 * under it (at `piers`: x of each, comma separated) down `drop` metres to the ground below.
 * Its origin: the deck's top, in its middle.
 */
export const roadBridge = {
  label: 'Road bridge (deck, parapets, piers)',
  params: {
    length: { value: 36, min: 4, max: 200, step: 0.5, label: 'Length along X (m)' },
    width: { value: 14, min: 3, max: 40, step: 0.5, label: 'Width along Z (m)' },
    drop: { value: 6, min: 1, max: 40, step: 0.5, label: 'Deck above the ground below (m)' },
    piers: { value: '0', label: 'Piers at (x, m)' },
  },
  build(p) {
    const L = p.length / 2;
    const W = p.width / 2;
    const conc = { material: 'concrete', anchored: true };
    const prims = [
      { shape: 'box', min: [-L, -1, -W], max: [L, 0, W], ...conc, color: [0.62, 0.61, 0.58] },
      { shape: 'box', min: [-L, -1, -W + 1], max: [L, 0, W - 1], ...conc, color: [0.2, 0.2, 0.21], mode: 'replace' },
    ];
    for (const z of [-W + 0.3, W - 0.3]) prims.push({ shape: 'box', min: [-L, 0, z - 0.3], max: [L, 1.1, z + 0.3], ...conc, color: [0.7, 0.69, 0.66] });
    for (const s of String(p.piers).split(',').map(Number).filter(Number.isFinite)) prims.push({ shape: 'box', min: [s - 0.5, -p.drop, -W + 1.5], max: [s + 0.5, -1, W - 1.5], ...conc, color: [0.6, 0.59, 0.56] });
    return { prims };
  },
};

/** A sign gantry over a carriageway (across z, the signs facing −x): posts, the truss, green signs. */
export const signGantry = {
  label: 'Sign gantry',
  params: {
    span: { value: 14, min: 4, max: 40, step: 0.5, label: 'Span along Z (m)' },
    height: { value: 6.5, min: 5, max: 10, step: 0.25, label: 'Clearance (m)' },
    signs: { value: 2, min: 1, max: 4, step: 1, label: 'Signs' },
  },
  build(p) {
    const W = p.span / 2;
    const prims = [];
    for (const z of [-W, W]) prims.push(box([-0.3, 0, z - 0.3], [0.3, p.height + 1.2, z + 0.3], '#9a9ea2'));
    prims.push(box([-0.4, p.height + 0.6, -W], [0.4, p.height + 1.2, W], '#9a9ea2'));
    const sw = (p.span - 2) / p.signs;
    for (let k = 0; k < p.signs; k++) {
      const z0 = -W + 1 + k * sw;
      prims.push(box([-0.75, p.height, z0 + 0.3], [-0.45, p.height + 2.6, z0 + sw - 0.3], k === p.signs - 1 ? '#1f5fa8' : '#1f7a3e'));
      prims.push(box([-0.8, p.height + 0.9, z0 + 1], [-0.7, p.height + 1.3, z0 + sw - 1], '#f0f0f0'));
    }
    return { prims };
  },
};

/**
 * One of the terminal's buildings: offices (floors with window bands, hollow) or a shed (the
 * container freight station: steel cladding, a low gable, roller doors along its side).
 */
export const terminalBuilding = {
  label: "Terminal building (offices or a shed)",
  params: {
    style: { value: 'office', options: ['office', 'shed'], label: 'Kind' },
    width: { value: 30, min: 4, max: 120, step: 0.5, label: 'Width along X (m)' },
    depth: { value: 14, min: 4, max: 60, step: 0.5, label: 'Depth along Z (m)' },
    floors: { value: 3, min: 1, max: 12, step: 1, label: 'Floors (offices)' },
    height: { value: 10, min: 3, max: 30, step: 0.5, label: 'Eaves height (shed, m)' },
    color: { value: '#d8d4ca', color: true, label: 'Walls' },
  },
  build(p) {
    const X = p.width / 2;
    const Z = p.depth / 2;
    const prims = [];
    if (p.style === 'office') {
      const H = p.floors * 3.5;
      prims.push({ shape: 'box', min: [-X, 0, -Z], max: [X, H, Z], material: 'plaster', color: hexToRgb(p.color), anchored: true });
      prims.push({ shape: 'box', min: [-X + 1, 0, -Z + 1], max: [X - 1, H - 1, Z - 1], mode: 'carve' });
      for (let f = 0; f < p.floors; f++) {
        const y = f * 3.5 + 1.1;
        prims.push({ shape: 'box', min: [-X, y, -Z], max: [X, y + 1.4, Z], material: 'glass', color: [0.15, 0.22, 0.28], anchored: true, mode: 'replace' });
      }
      prims.push({ shape: 'box', min: [-X, H, -Z], max: [X, H + 0.6, Z], material: 'concrete', color: [0.5, 0.5, 0.5], anchored: true });
    } else {
      const H = p.height;
      prims.push(box([-X, 0, -Z], [X, H, Z], p.color));
      prims.push({ shape: 'box', min: [-X + 1, 0, -Z + 1], max: [X - 1, H - 1, Z - 1], mode: 'carve' });
      prims.push({ shape: 'gable', x0: -X, x1: X, y0: H, half: Z + 0.3, rise: 2.5, shell: 1, ...steel('#7d8a94') });
      for (let x = -X + 4; x < X - 4; x += 8) prims.push(box([x, 0, Z - 0.2], [x + 4.5, 4.5, Z + 0.05], '#4f5a62'));
    }
    return { prims };
  },
};

export const PORT_MODELS = { stsCrane, containerBlock, containerShip, straddleCarrier, railWagons, terminalGate, lightMast, crashBarrier, roadBridge, signGantry, terminalBuilding };
