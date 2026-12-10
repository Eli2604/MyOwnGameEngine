import { CHAIR_KINDS } from './chair.js';
import { lcg } from '../sim/rng.js';

/**
 * The furniture and the things of a house as rigid bodies (PLAN2 K; sim/furniture.js steps them,
 * render/furniture.js draws them): each piece a few boxes of its materials, in its own frame, its
 * origin on the floor under its middle, x across it, y up, its front at +z (a chair's, a sofa's
 * seat faces +z; a bookshelf's open side, a TV's screen).
 *
 *   piece(kind, o) -> { kind, label, parts, seats?, bed?, light?, breaks?, items? }
 *
 *   parts   [{ c: [x, y, z] its middle, s: [hx, hy, hz] its half sizes, material, color, fill,
 *           round }]: fill the share of the box that is solid (a bookshelf's carcass boards stand
 *           for a box mostly air: its mass and what burns), round: a cylinder about y (drawn so;
 *           a hull of eight sides for its collisions: a vase rolls)
 *   seats   [{ p, facing }] where one sits on it (sim/acts.js), its frame
 *   bed     { head, foot, top } a bed's length (head to foot) and its mattress's top: one lies there
 *   light   { p, color, power (W), range (m) } a lamp's bulb: lit, it lights the room (it breaks)
 *   breaks  'glass' | 'china': it shatters when it hits something hard fast enough
 *   items   [{ kind, p, yaw, o }] what stands on it or in it as pieces of their own (books on a
 *           bookshelf's shelves, a vase on a table): placed with it, bodies of their own
 *
 * Masses come from the parts' materials (sim/materials.js densities) and volumes: a wooden chair
 * ~7 kg, a three-seat sofa ~70 kg (most of it foam), a bookshelf ~40 kg, a book ~0.6 kg.
 */

const box = (x0, y0, z0, x1, y1, z1, material, color, o = {}) => ({
  c: [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2],
  s: [Math.abs(x1 - x0) / 2, Math.abs(y1 - y0) / 2, Math.abs(z1 - z0) / 2],
  material, color, fill: o.fill ?? 1, round: !!o.round, ...(o.hide ? { hide: true } : {}),
});
const cyl = (x, y0, z, r, y1, material, color, o = {}) => box(x - r, y0, z - r, x + r, y1, z + r, material, color, { ...o, round: true });
const legs = (w, d, H, t, material, color, inset = 0.03) =>
  [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([sx, sz]) => box(sx * (w - inset) - t, 0, sz * (d - inset) - t, sx * (w - inset) + t, H, sz * (d - inset) + t, material, color));

/** A small seeded random source (the colours of books, a piece's own). */
export const rng = (seed = 1) => lcg((seed * 2654435761) >>> 0 || 1);

const BOOK_COLS = [[0.55, 0.15, 0.12], [0.15, 0.25, 0.45], [0.2, 0.38, 0.22], [0.75, 0.68, 0.5], [0.12, 0.12, 0.14], [0.6, 0.45, 0.2], [0.45, 0.2, 0.35], [0.85, 0.82, 0.75]];

export const PIECES = {
  /** A chair of models/chair.js's kinds (wooden, office, armchair), facing +z. */
  chair(o = {}) {
    const kind = CHAIR_KINDS[o.kind] ? o.kind : 'wooden';
    const K = CHAIR_KINDS[kind];
    const col = o.color ?? K.color;
    const H = K.seatH;
    const arms = !!K.arms;
    const W = arms ? 0.38 : 0.22, D = arms ? 0.38 : 0.22;
    const fc = K.frame === 'steel' ? [0.3, 0.31, 0.33] : col;
    const parts = [];
    if (kind === 'office') {
      // a five-star base (a flat star: a low box across it), its column
      parts.push(box(-0.3, 0, -0.3, 0.3, 0.06, 0.3, 'steel', fc, { fill: 0.025 }), box(-0.03, 0.06, -0.03, 0.03, H - 0.06, 0.03, 'steel', fc, { fill: 0.15 }));
    } else if (arms) parts.push(...legs(W, D, 0.12, 0.03, 'wood', [0.3, 0.2, 0.12], 0.05), box(-W, 0.12, -D, W, H - 0.1, D, 'wood', [0.35, 0.24, 0.15], { fill: 0.4 }));
    else parts.push(...legs(W, D, H - 0.04, 0.02, K.frame, fc));
    // the seat, its back (at -z), an armchair's arms
    const pad = K.seat === 'foam';
    parts.push(box(-W, H - (arms ? 0.1 : 0.04), -D, W, H + (pad ? 0.06 : 0), D, K.seat, col));
    parts.push(box(-W, H + (pad ? 0.06 : 0), -D, W, K.back, -D + (arms ? 0.16 : 0.04), K.seat, col, { fill: arms ? 1 : 0.7 }));
    if (arms) for (const s of [-1, 1]) parts.push(box(s > 0 ? W - 0.1 : -W, H + 0.06, -D + 0.16, s > 0 ? W : -W + 0.1, H + 0.26, D, 'foam', col));
    return { kind: 'chair', label: K.label, parts, seats: [{ p: [0, H + (pad ? 0.08 : 0.02), arms ? 0.06 : 0.02], facing: [0, 0, 1] }] };
  },
  armchair(o = {}) {
    return { ...PIECES.chair({ ...o, kind: 'armchair' }), kind: 'armchair' };
  },
  /** An upholstered sofa (models/couch.js's build): a wooden frame on short legs, foam under a cover, its seats along it. */
  sofa(o = {}) {
    const W = (o.width ?? 2.0) / 2, D = 0.45;
    const cover = o.color ?? [0.3, 0.42, 0.55];
    const cush = o.cushions ?? cover.map((v) => Math.min(1, v * 1.15));
    const parts = [
      box(-W, 0, -D, W, 0.22, D, 'wood', [0.3, 0.2, 0.12], { fill: 0.15 }),
      box(-W, 0.22, -D, W, 0.36, D, 'foam', cover),
      box(-W, 0.22, -D, W, 0.82, -D + 0.22, 'foam', cover),
      box(-W, 0.36, -D + 0.22, -W + 0.18, 0.6, D, 'foam', cover),
      box(W - 0.18, 0.36, -D + 0.22, W, 0.6, D, 'foam', cover),
      box(-W + 0.18, 0.36, -D + 0.22, W - 0.18, 0.47, D - 0.02, 'foam', cush),
    ];
    if (o.plaid !== false) parts.push(box(-W - 0.02, 0.6, -D + 0.24, -W + 0.2, 0.64, D - 0.05, 'fabric', o.plaid ?? [0.6, 0.18, 0.16]));
    const n = W > 0.8 ? 3 : 2;
    const inner = W - 0.18;
    const seats = [];
    for (let k = 0; k < n; k++) seats.push({ p: [-inner + ((k + 0.5) * 2 * inner) / n, 0.49, 0.1], facing: [0, 0, 1] });
    return { kind: 'sofa', label: 'Sofa', parts, seats };
  },
  coffeeTable(o = {}) {
    const col = o.color ?? [0.4, 0.28, 0.18];
    return { kind: 'coffeeTable', label: 'Coffee table', parts: [box(-0.5, 0.38, -0.28, 0.5, 0.42, 0.28, 'wood', col), ...legs(0.5, 0.28, 0.38, 0.025, 'wood', col, 0.05)] };
  },
  diningTable(o = {}) {
    const W = (o.width ?? 1.4) / 2, D = (o.depth ?? 0.85) / 2;
    const col = o.color ?? [0.5, 0.36, 0.22];
    return { kind: 'diningTable', label: 'Dining table', parts: [box(-W, 0.72, -D, W, 0.76, D, 'wood', col), ...legs(W, D, 0.72, 0.03, 'wood', col, 0.07)] };
  },
  /** models/sideTable.js's oak side table: a round top on a pedestal and a cross foot. */
  sideTable(o = {}) {
    const H = o.height ?? 0.55, R = o.radius ?? 0.25;
    const oak = [0.42, 0.28, 0.16];
    return { kind: 'sideTable', label: 'Side table', parts: [box(-R * 0.8, 0, -R * 0.8, R * 0.8, 0.04, R * 0.8, 'wood', oak, { fill: 0.3 }), cyl(0, 0.04, 0, 0.035, H - 0.03, 'wood', oak), cyl(0, H - 0.03, 0, R, H, 'wood', oak)] };
  },
  nightstand(o = {}) {
    const col = o.color ?? [0.5, 0.36, 0.24];
    return { kind: 'nightstand', label: 'Nightstand', parts: [box(-0.22, 0, -0.2, 0.22, 0.5, 0.2, 'wood', col, { fill: 0.3 })] };
  },
  /** A floor lamp: a weighted steel foot, the pole, a fabric shade over its bulb. */
  floorLamp(o = {}) {
    return {
      kind: 'floorLamp', label: 'Floor lamp',
      parts: [cyl(0, 0, 0, 0.16, 0.03, 'steel', [0.2, 0.2, 0.21], { fill: 0.35 }), cyl(0, 0.03, 0, 0.015, 1.4, 'steel', [0.25, 0.25, 0.26], { fill: 0.3 }), cyl(0, 1.38, 0, 0.2, 1.68, 'fabric', o.shade ?? [0.92, 0.86, 0.7], { fill: 0.08 })],
      light: { p: [0, 1.5, 0], color: [1, 0.82, 0.6], power: 60, range: 6 },
    };
  },
  /** A table lamp: a china foot (it breaks), a fabric shade. */
  tableLamp(o = {}) {
    return {
      kind: 'tableLamp', label: 'Table lamp',
      parts: [cyl(0, 0, 0, 0.07, 0.24, 'ceramic', o.color ?? [0.25, 0.45, 0.5], { fill: 0.45 }), cyl(0, 0.24, 0, 0.14, 0.42, 'fabric', [0.95, 0.9, 0.78], { fill: 0.06 })],
      light: { p: [0, 0.3, 0], color: [1, 0.8, 0.55], power: 40, range: 4 },
      breaks: 'china',
    };
  },
  /** A bookshelf: its sides, back, top and shelves (wood), books standing on its shelves (bodies of their own). */
  bookshelf(o = {}) {
    const W = (o.width ?? 0.9) / 2, H = o.height ?? 1.8, D = 0.15;
    const col = o.color ?? [0.42, 0.3, 0.2];
    const t = 0.018;
    const shelves = o.shelves ?? 4;
    const parts = [
      box(-W, 0, -D, -W + t, H, D, 'wood', col),
      box(W - t, 0, -D, W, H, D, 'wood', col),
      box(-W, 0, -D, W, H, -D + 0.008, 'wood', col),
      box(-W + t, H - t, -D, W - t, H, D, 'wood', col),
    ];
    const items = [];
    const R = rng(o.seed ?? 3);
    const pitch = (H - 0.06) / shelves;
    for (let k = 0; k < shelves; k++) {
      const y = 0.04 + k * pitch;
      parts.push(box(-W + t, y - t, -D + 0.008, W - t, y, D, 'wood', col));
      if (o.books === false) continue;
      // a row of books standing on it, from the left, a gap here and there (not every shelf full)
      let x = -W + t + 0.01;
      const end = -W + t + (2 * W - 2 * t) * (k % 2 ? 0.55 : 0.7);
      if (o.rows) {
        // (the cheaper kind, the city's: the shelf's books one body, a row of them)
        const hh = Math.min(pitch - 0.05, 0.24);
        items.push({ kind: 'bookRow', p: [(x + end) / 2, y + 0.001, 0.005], yaw: 0, o: { w: end - x, h: hh, d: 0.19, color: BOOK_COLS[Math.floor(R() * BOOK_COLS.length)] } });
        continue;
      }
      while (true) {
        const th = 0.025 + R() * 0.035, hh = Math.min(pitch - 0.05, 0.19 + R() * 0.1), dd = 0.15 + R() * 0.07;
        if (x + th > end) break;
        items.push({ kind: 'book', p: [x + th / 2, y + 0.001, 0.005], yaw: 0, o: { t: th, h: hh, d: dd, color: BOOK_COLS[Math.floor(R() * BOOK_COLS.length)] } });
        x += th + 0.002 + (R() < 0.12 ? 0.04 : 0);
      }
    }
    return { kind: 'bookshelf', label: 'Bookshelf', parts, items };
  },
  /** A book: bound paper (a board-like block: it chars slowly, its edges first). Standing: its spine to +z. */
  book(o = {}) {
    const t = o.t ?? 0.035, h = o.h ?? 0.23, d = o.d ?? 0.17;
    return { kind: 'book', label: 'Book', parts: [box(-t / 2, 0, -d / 2, t / 2, h, d / 2, 'books', o.color ?? [0.5, 0.2, 0.15])] };
  },
  /** A row of books on a shelf as one body (a city flat's bookshelf: models/cityBuilding.js). */
  bookRow(o = {}) {
    const w = o.w ?? 0.5, h = o.h ?? 0.23, d = o.d ?? 0.19;
    return { kind: 'bookRow', label: 'Books', parts: [box(-w / 2, 0, -d / 2, w / 2, h, d / 2, 'books', o.color ?? [0.5, 0.3, 0.25], { fill: 0.9 })] };
  },
  /** A china vase (with a few flowers in it): it breaks. */
  vase(o = {}) {
    const H = o.height ?? 0.3, r = o.radius ?? 0.08;
    const parts = [cyl(0, 0, 0, r, H, 'ceramic', o.color ?? [0.85, 0.85, 0.9], { fill: 0.3 })];
    if (o.flowers !== false) parts.push(cyl(0, H, 0, r * 0.35, H + 0.12, 'leaves', [0.25, 0.45, 0.2], { fill: 0.3 }), cyl(0, H + 0.12, 0, r * 1.1, H + 0.2, 'leaves', o.flowerColor ?? [0.75, 0.25, 0.3], { fill: 0.15 }));
    return { kind: 'vase', label: 'Vase', parts, breaks: 'china' };
  },
  /** A potted plant: a clay pot of soil, the plant's leaves over it. */
  plant(o = {}) {
    const s = o.size ?? 1;
    return {
      kind: 'plant', label: 'Potted plant',
      parts: [cyl(0, 0, 0, 0.17 * s, 0.36 * s, 'ceramic', [0.62, 0.36, 0.24], { fill: 0.25 }), cyl(0, 0.04 * s, 0, 0.15 * s, 0.34 * s, 'soil', [0.3, 0.22, 0.15], { fill: 0.45 }), cyl(0, 0.36 * s, 0, 0.3 * s, 1.05 * s, 'leaves', [0.22, 0.45, 0.2], { fill: 0.12 })],
      breaks: 'china',
    };
  },
  /** A flat-screen TV on its foot: plastic, its screen glass (a hard knock cracks it). */
  tv(o = {}) {
    const W = (o.width ?? 1.1) / 2;
    return {
      kind: 'tv', label: 'TV',
      parts: [box(-0.2, 0, -0.1, 0.2, 0.02, 0.1, 'steel', [0.1, 0.1, 0.11], { fill: 0.3 }), box(-0.03, 0.02, -0.04, 0.03, 0.1, 0.0, 'plastic', [0.08, 0.08, 0.09]), box(-W, 0.1, -0.03, W, 0.1 + W * 1.15, 0.0, 'plastic', [0.06, 0.06, 0.07], { fill: 0.4 }), box(-W + 0.02, 0.12, 0.0, W - 0.02, 0.08 + W * 1.15, 0.008, 'glass', [0.05, 0.06, 0.08], { fill: 0.5 })],
      screen: 3,
    };
  },
  tvStand(o = {}) {
    const W = (o.width ?? 1.4) / 2;
    return { kind: 'tvStand', label: 'TV stand', parts: [box(-W, 0.05, -0.22, W, 0.48, 0.22, 'wood', o.color ?? [0.25, 0.22, 0.2], { fill: 0.2 }), ...legs(W, 0.22, 0.05, 0.02, 'steel', [0.2, 0.2, 0.2], 0.04)] };
  },
  /** A bed (single or double): a wooden frame, a foam mattress, a duvet and a pillow; its head at -z. */
  bed(o = {}) {
    const W = (o.width ?? 1.6) / 2, L = 2.05;
    const col = o.color ?? [0.45, 0.32, 0.2];
    const parts = [
      box(-W, 0, -L / 2, W, 0.3, L / 2, 'wood', col, { fill: 0.1 }),
      box(-W, 0.3, -L / 2, W, 0.95, -L / 2 + 0.06, 'wood', col),
      box(-W + 0.04, 0.3, -L / 2 + 0.07, W - 0.04, 0.52, L / 2 - 0.03, 'foam', [0.92, 0.92, 0.9]),
      box(-W + 0.04, 0.52, -L / 2 + 0.55, W - 0.04, 0.58, L / 2 - 0.03, 'fabric', o.duvet ?? [0.4, 0.45, 0.6], { fill: 0.5 }),
      box(-W + 0.12, 0.52, -L / 2 + 0.1, W - 0.12, 0.62, -L / 2 + 0.45, 'fabric', [0.95, 0.95, 0.93], { fill: 0.4 }),
    ];
    return { kind: 'bed', label: W > 0.6 ? 'Double bed' : 'Bed', parts, bed: { head: [0, 0.58, -L / 2 + 0.25], foot: [0, 0.58, L / 2 - 0.1], top: 0.58, width: W * 2 } };
  },
  wardrobe(o = {}) {
    const W = (o.width ?? 1.2) / 2;
    return { kind: 'wardrobe', label: 'Wardrobe', parts: [box(-W, 0, -0.3, W, 2.0, 0.3, 'wood', o.color ?? [0.5, 0.36, 0.24], { fill: 0.1 }), box(-W + 0.05, 0.8, -0.25, W - 0.05, 1.8, 0.2, 'fabric', [0.5, 0.4, 0.45], { fill: 0.3 })] };
  },
  desk(o = {}) {
    const W = (o.width ?? 1.2) / 2, D = (o.depth ?? 0.6) / 2;
    const col = o.color ?? [0.55, 0.4, 0.26];
    return { kind: 'desk', label: 'Desk', parts: [box(-W, 0.71, -D, W, 0.75, D, 'wood', col), box(-W, 0, -D, -W + 0.04, 0.71, D, 'wood', col), box(W - 0.4, 0, -D, W, 0.71, D, 'wood', col, { fill: 0.3 })] };
  },
  /* ---- the kitchen's things ---- */
  pot(o = {}) {
    const r = o.radius ?? 0.11;
    return { kind: 'pot', label: 'Pot', parts: [cyl(0, 0, 0, r, 0.15, 'steel', [0.75, 0.76, 0.78], { fill: 0.06 }), cyl(0, 0.15, 0, r * 1.02, 0.17, 'steel', [0.7, 0.71, 0.73], { fill: 0.3 })] };
  },
  plate(o = {}) {
    return { kind: 'plate', label: 'Plate', parts: [cyl(0, 0, 0, o.radius ?? 0.12, 0.018, 'ceramic', o.color ?? [0.96, 0.96, 0.94], { fill: 0.5 })], breaks: 'china' };
  },
  /** A stack of plates as one body (it breaks into many pieces). */
  plates(o = {}) {
    const n = o.n ?? 5;
    return { kind: 'plates', label: 'Plates', parts: [cyl(0, 0, 0, 0.12, 0.016 * n, 'ceramic', [0.96, 0.96, 0.94], { fill: 0.5 })], breaks: 'china' };
  },
  glass(o = {}) {
    return { kind: 'glass', label: 'Drinking glass', parts: [cyl(0, 0, 0, 0.035, 0.11, 'glass', [0.8, 0.9, 0.95], { fill: 0.15 })], breaks: 'glass' };
  },
  mug(o = {}) {
    return { kind: 'mug', label: 'Mug', parts: [cyl(0, 0, 0, 0.045, 0.1, 'ceramic', o.color ?? [0.7, 0.2, 0.2], { fill: 0.3 })], breaks: 'china' };
  },
  kettle(o = {}) {
    return { kind: 'kettle', label: 'Kettle', parts: [cyl(0, 0, 0, 0.09, 0.2, 'plastic', o.color ?? [0.92, 0.92, 0.9], { fill: 0.12 }), box(-0.02, 0.2, -0.07, 0.02, 0.25, 0.07, 'plastic', [0.2, 0.2, 0.2])] };
  },
  bowl(o = {}) {
    return { kind: 'bowl', label: 'Bowl', parts: [cyl(0, 0, 0, 0.09, 0.06, 'ceramic', o.color ?? [0.85, 0.8, 0.65], { fill: 0.3 })], breaks: 'china' };
  },
  /* ---- a laboratory's things (the office movie's lab: src/office/) ---- */
  /**
   * Glassware with a liquid in it: a round flask, a beaker, a reagent bottle. It breaks as glass does,
   * and what was in it spills (sim/furniture.js breakPiece: a stain where it lands, `liquid` its colour).
   */
  flask(o = {}) {
    const liq = o.liquid ?? [0.35, 0.8, 0.3];
    return { kind: 'flask', label: 'Flask', parts: [cyl(0, 0, 0, 0.06, 0.12, 'glass', [0.82, 0.9, 0.95], { fill: 0.12 }), cyl(0, 0.01, 0, 0.05, 0.08, 'water', liq, { fill: 0.7 }), cyl(0, 0.12, 0, 0.015, 0.22, 'glass', [0.82, 0.9, 0.95], { fill: 0.2 })], breaks: 'glass', liquid: liq };
  },
  beaker(o = {}) {
    const liq = o.liquid ?? [0.85, 0.6, 0.15];
    return { kind: 'beaker', label: 'Beaker', parts: [cyl(0, 0, 0, 0.045, 0.12, 'glass', [0.85, 0.9, 0.95], { fill: 0.12 }), cyl(0, 0.005, 0, 0.04, 0.07, 'water', liq, { fill: 0.8 })], breaks: 'glass', liquid: liq };
  },
  reagent(o = {}) {
    const liq = o.liquid ?? [0.5, 0.25, 0.1];
    return { kind: 'reagent', label: 'Reagent bottle', parts: [cyl(0, 0, 0, 0.04, 0.17, 'glass', o.glass ?? [0.45, 0.3, 0.15], { fill: 0.2 }), cyl(0, 0.17, 0, 0.018, 0.21, 'plastic', [0.15, 0.15, 0.17])], breaks: 'glass', liquid: liq };
  },
  /** A flat screen on a desk (an office's, the lab's instruments'): its screen cracks in a hard knock. */
  monitor(o = {}) {
    const W = (o.width ?? 0.55) / 2;
    return {
      kind: 'monitor', label: 'Monitor',
      parts: [box(-0.1, 0, -0.08, 0.1, 0.015, 0.08, 'plastic', [0.12, 0.12, 0.13], { fill: 0.5 }), box(-0.02, 0.015, -0.03, 0.02, 0.1, 0.0, 'plastic', [0.1, 0.1, 0.11]), box(-W, 0.1, -0.03, W, 0.1 + W * 1.2, 0.0, 'plastic', [0.07, 0.07, 0.08], { fill: 0.4 }), box(-W + 0.015, 0.115, 0.0, W - 0.015, 0.085 + W * 1.2, 0.006, 'glass', o.glow ?? [0.12, 0.3, 0.42], { fill: 0.5 })],
      screen: 3,
    };
  },
  /** A lab bench: a steel frame and a dark resin top, a cupboard under one end. */
  labBench(o = {}) {
    const W = (o.width ?? 2.4) / 2, D = (o.depth ?? 0.75) / 2;
    return { kind: 'labBench', label: 'Lab bench', parts: [box(-W, 0.86, -D, W, 0.9, D, 'plastic', [0.12, 0.13, 0.14]), ...legs(W, D, 0.86, 0.025, 'steel', [0.55, 0.57, 0.6], 0.04), box(W - 0.7, 0.05, -D + 0.03, W - 0.05, 0.84, D - 0.03, 'steel', [0.78, 0.8, 0.8], { fill: 0.15 })] };
  },
  /** A steel shelf of chemicals: reagent bottles and flasks on its shelves (bodies of their own: they fall and break). */
  labShelf(o = {}) {
    const W = (o.width ?? 1.0) / 2, H = o.height ?? 1.8, D = 0.2;
    const col = [0.6, 0.62, 0.65];
    const parts = [box(-W, 0, -D, -W + 0.03, H, D, 'steel', col, { fill: 0.3 }), box(W - 0.03, 0, -D, W, H, D, 'steel', col, { fill: 0.3 })];
    const items = [];
    const R = rng(o.seed ?? 5);
    const LIQ = [[0.35, 0.8, 0.3], [0.85, 0.6, 0.15], [0.2, 0.45, 0.85], [0.75, 0.2, 0.25], [0.9, 0.9, 0.3]];
    for (let k = 0; k < 4; k++) {
      const y = 0.08 + k * ((H - 0.1) / 4);
      parts.push(box(-W + 0.03, y - 0.02, -D, W - 0.03, y, D, 'steel', col, { fill: 0.5 }));
      if (k === 0) continue;
      for (let x = -W + 0.12; x < W - 0.1; x += 0.16 + R() * 0.06) items.push({ kind: R() < 0.6 ? 'reagent' : 'flask', p: [x, y + 0.001, (R() - 0.5) * 0.12], yaw: R() * 6, o: { liquid: LIQ[Math.floor(R() * LIQ.length)] } });
    }
    return { kind: 'labShelf', label: 'Chemicals shelf', parts, items };
  },
  /* ---- water works' things (PLAN3 FL: sim/waterForce.js) ---- */
  /** A wooden packing crate (hollow: it floats; a flood carries it). */
  crate(o = {}) {
    const s = (o.width ?? 0.6) / 2;
    return { kind: 'crate', label: 'Crate', parts: [box(-s, 0, -s, s, 2 * s, s, 'wood', o.color ?? [0.62, 0.48, 0.3], { fill: 0.16 })] };
  },
  /**
   * Containers: open on top, they hold water (`holds`: R its inner radius or hw, hd a box's half
   * sizes, H its inner depth, y0 its inner floor; sim/waterForce.js fills them, weighs them, tips them
   * out). A round one's staves are drawn by render/waterForce.js (`hide`: the boxes are its collision).
   */
  bucket(o = {}) {
    const R = o.radius ?? 0.16, H = o.height ?? 0.3, t = 0.018;
    const wood = o.color ?? [0.55, 0.4, 0.25];
    const hide = { hide: true };
    const parts = [
      cyl(0, 0, 0, R, t, 'wood', wood, hide),
      box(-R, t, -R, -R + t, H, R, 'wood', wood, hide), box(R - t, t, -R, R, H, R, 'wood', wood, hide),
      box(-R + t, t, -R, R - t, H, -R + t, 'wood', wood, hide), box(-R + t, t, R - t, R - t, H, R, 'wood', wood, hide),
    ];
    return { kind: 'bucket', label: 'Bucket', parts, holds: { R: R - t, H: H - t, y0: t }, look: { R, H, hoops: 2, color: wood, bulge: 0 } };
  },
  /** A water butt: an open barrel that catches the rain or a spout. */
  waterButt(o = {}) {
    const R = o.radius ?? 0.32, H = o.height ?? 0.9, color = o.color ?? [0.45, 0.32, 0.2];
    return { ...PIECES.bucket({ radius: R, height: H, color }), kind: 'waterButt', label: 'Water butt', look: { R, H, hoops: 3, color, bulge: 0.04 } };
  },
  /**
   * A tipping trough on its axle (a splash bucket): its axle low and off to one side (−x), an iron
   * counterweight hung below and behind it holds it against its stop empty; filled past about half,
   * the water's weight over the axle beats it, it goes over (the further it turns the more the water
   * leans on it), pours out against its far stop and the counterweight swings it back.
   * hinge: its axle (its frame), held to the world by sim/waterForce.js.
   */
  tipTrough(o = {}) {
    const hw = (o.width ?? 0.42) / 2, hd = (o.depth ?? 0.8) / 2, H = o.height ?? 0.45, t = 0.03, f = 0.05;
    const wood = o.color ?? [0.5, 0.36, 0.22], iron = [0.22, 0.22, 0.24];
    const ax = -hw + 0.11; // (the axle's x: off to the counterweight's side)
    const cw = o.counterweight ?? 0.05; // (m: the counterweight's length along the axle, each end)
    const parts = [
      box(-hw, 0, -hd, hw, f, hd, 'wood', wood),
      box(-hw, f, -hd, -hw + t, H, hd, 'wood', wood), box(hw - t, f, -hd, hw, H, hd, 'wood', wood),
      box(-hw + t, f, -hd, hw - t, H, -hd + t, 'wood', wood), box(-hw + t, f, hd - t, hw - t, H, hd, 'wood', wood),
      // the counterweight's straps and its iron weight, below and behind the axle (at both ends)
      ...[-1, 1].flatMap((s) => [
        box(ax - 0.24, -0.2, s * hd - 0.012, ax - 0.02, 0.02, s * hd + 0.012, 'steel', iron, { fill: 0.25 }),
        box(ax - 0.3, -0.24, s * hd - cw, ax - 0.18, -0.12, s * hd + cw, 'steel', iron),
      ]),
    ];
    return { kind: 'tipTrough', label: 'Tipping trough', parts, holds: { hw: hw - t, hd: hd - t, H: H - f, y0: f, hinge: { p: [ax, f + 0.02, 0], axis: [0, 0, 1], lower: o.lower ?? 0, upper: o.upper ?? 1.95, friction: o.friction ?? 3 } } };
  },
};

/** One piece (its kind's build, with o). */
export function piece(kind, o = {}) {
  const f = PIECES[kind];
  if (!f) throw new Error(`furniture: no piece '${kind}'`);
  return f(o);
}

/** The kinds a scene can place (models/furniturePiece.js). */
export const PIECE_KINDS = Object.keys(PIECES);

/** A piece's height (its parts' top). */
export function pieceTop(pc) {
  return Math.max(...pc.parts.map((q) => q.c[1] + q.s[1]));
}

/**
 * A piece placed in a frame (p: its origin there, yaw about y), with what is on it as pieces of
 * their own, flattened: [{ kind, def, p, yaw }], the first the piece itself. Specs as a model's
 * build returns them (built.furniture): sim/furniture.js makes the bodies.
 */
export function placed(kind, p, yaw = 0, o = {}) {
  const def = piece(kind, o);
  const out = [{ kind, def, p: p.slice(), yaw }];
  const c = Math.cos(yaw), s = Math.sin(yaw);
  for (const it of def.items ?? []) {
    // (the item's point in the piece's frame turned by yaw about y: x' = c x + s z, z' = -s x + c z)
    const q = [p[0] + c * it.p[0] + s * it.p[2], p[1] + it.p[1], p[2] - s * it.p[0] + c * it.p[2]];
    out.push(...placed(it.kind, q, yaw + (it.yaw ?? 0), it.o ?? {}));
  }
  delete def.items;
  return out;
}

/**
 * A placed piece's seats and bed in the world, made when the world is built (models/voxelizer.js:
 * world.seats, world.beds hold them from the start; sim/furniture.js moves them with the body):
 * spec { def, p, yaw, owner }. → { seats: [{ p, facing, local, piece, owner, by, usable }], bed }
 */
export function spotsOf(f) {
  const c = Math.cos(f.yaw), s = Math.sin(f.yaw);
  const at = (q) => [f.p[0] + c * q[0] + s * q[2], f.p[1] + q[1], f.p[2] - s * q[0] + c * q[2]];
  const seats = (f.def.seats ?? []).map((st) => ({
    p: at(st.p), facing: [c * st.facing[0] + s * st.facing[2], 0, -s * st.facing[0] + c * st.facing[2]],
    local: st, piece: f, owner: f.owner ?? -1, by: null, usable: true,
  }));
  let bed = null;
  if (f.def.bed) {
    const head = at(f.def.bed.head), foot = at(f.def.bed.foot);
    bed = { p: head, yaw: Math.atan2(foot[0] - head[0], foot[2] - head[2]), piece: f, owner: f.owner ?? -1, by: null, usable: true };
  }
  return { seats, bed };
}
