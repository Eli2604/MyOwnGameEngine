/**
 * The harbour village's props (the Fantasy world, the Fantasy world's file): what stands about a
 * fishing village's square and landing. One model, by `kind`:
 *
 *   barrel    one to four barrels (oak staves, iron hoops), some with their lids off
 *   crate     a stack of slatted crates
 *   cart      a two-wheeled hand cart, its shafts down on the ground, sacks or hay on it
 *   well      a round well of stones under a little roof, a winch, its rope and bucket
 *   fence     split-rail fence on posts along x
 *   woodpile  split logs stacked between end posts, a chopping block with its axe
 *   sacks     a heap of grain sacks
 *   lantern   a lantern on a post with an iron arm
 *   stall     a market stall: a counter under a striped awning, baskets of produce
 *   forge     the smith's open-fronted forge: a stone back wall, a lean-to roof on posts, the
 *             hearth with its hood and chimney, the bellows, an anvil on its stump, the quench
 *             trough, tongs and hammers on the wall
 *   cobbles   a cobbled way: stones laid along a line (drawn only; the ground is the land's)
 *   hive      straw bee skeps (one to three) on a plank bench, their entrances to +z (its bees: sim/insects.js)
 *   dung      a heap of manure (the flies round it: sim/insects.js)
 *
 * Simulated as voxels of what they are made of (wood, steel, stone, fabric, straw), hidden: drawn
 * by render/villageProps.js from the same layout (`propLayout`) over them, following them as they
 * burn, char and fall (render/villageDrawing.js). Frame: origin at the middle of the footprint on
 * the ground.
 */

function planRng(seed) {
  let s = (seed * 2654435761) >>> 0 || 1;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/** The layout of a prop from its params (seeded): what the voxels and the drawing share. */
export function propLayout(kind, p) {
  const R = planRng((p.seed ?? 1) * 97 + 3);
  switch (kind) {
    case 'barrel': {
      const n = Math.max(1, Math.min(4, Math.round(p.count ?? 1)));
      const spots = [[0, 0], [0.66, 0.08], [0.3, 0.6], [-0.4, 0.55]];
      return { barrels: spots.slice(0, n).map(([x, z]) => ({ x: x + (R() - 0.5) * 0.06, z: z + (R() - 0.5) * 0.06, r: 0.27 + R() * 0.04, H: 0.78 + R() * 0.14, lid: R() < 0.75, turn: R() * 6.28 })) };
    }
    case 'crate': {
      const n = Math.max(1, Math.min(5, Math.round(p.count ?? 3)));
      const out = [];
      const base = [[0, 0], [0.68, 0.05], [0.15, 0.7]];
      for (let k = 0; k < n; k++) {
        const s = 0.5 + R() * 0.16;
        if (k < 3) out.push({ x: base[k][0], z: base[k][1], y: 0, s, turn: (R() - 0.5) * 0.25 });
        else out.push({ x: out[k - 3].x + (R() - 0.5) * 0.08, z: out[k - 3].z + (R() - 0.5) * 0.08, y: out[k - 3].s, s: Math.min(s, out[k - 3].s), turn: (R() - 0.5) * 0.3 });
      }
      return { crates: out };
    }
    case 'cart':
      return { L: 1.7, W: 1.05, bed: 0.62, wheelR: 0.56, load: p.load ?? (R() < 0.5 ? 'sacks' : 'hay'), tilt: 0.12 };
    case 'well':
      return { r: 0.78, ri: 0.52, H: 0.78, roofH: 2.3 };
    case 'fence': {
      const L = p.length ?? 4;
      const n = Math.max(1, Math.round(L / 1.25));
      const posts = Array.from({ length: n + 1 }, (_, k) => ({ x: -L / 2 + (L * k) / n + (k && k < n ? (R() - 0.5) * 0.12 : 0), lean: (R() - 0.5) * 0.08, h: 1.05 + R() * 0.12 }));
      const broken = n > 2 && R() < 0.4 ? 1 + Math.floor(R() * (n - 1)) : -1;
      return { L, posts, broken };
    }
    case 'woodpile':
      return { L: p.length ?? 1.8, H: 1.0, D: 0.5 };
    case 'sacks': {
      const n = Math.max(1, Math.min(6, Math.round(p.count ?? 4)));
      const spots = [[0, 0, 0], [0.5, 0.05, 0], [0.22, 0.45, 0], [0.25, 0.18, 0.4], [-0.45, 0.25, 0], [0.72, 0.5, 0]];
      return { sacks: spots.slice(0, n).map(([x, z, y]) => ({ x, z, y, turn: R() * 6.28, fat: 0.9 + R() * 0.25 })) };
    }
    case 'lantern':
      return { H: 2.4 };
    case 'stall':
      return { W: 2.2, D: 1.1, H: 2.2, counter: 0.9, stripes: R() < 0.5 ? 'red' : 'blue' };
    case 'forge':
      return { W: 3.8, D: 2.9, H: 2.5, back: 2.0 };
    case 'cobbles':
      return { pts: p.pts ?? [[-2, 0], [2, 0]], half: p.half ?? 1 };
    case 'hive': {
      // skeps of coiled straw on a plank bench, each with its entrance at the foot of its front (+z)
      const n = Math.max(1, Math.min(3, Math.round(p.count ?? 2)));
      const bench = 0.46;
      const skeps = Array.from({ length: n }, (_, k) => ({ x: (k - (n - 1) / 2) * 0.68 + (R() - 0.5) * 0.04, z: (R() - 0.5) * 0.04, r: 0.23 + R() * 0.03, H: 0.4 + R() * 0.06 }));
      return { L: 0.5 + 0.68 * n, D: 0.5, bench, skeps, entrances: skeps.map((s) => [s.x, bench + 0.04, s.z + s.r + 0.03]) };
    }
    case 'dung': {
      // (its size: the length, a metre or two across)
      const r = Math.max(0.4, Math.min(1.5, (p.length ?? 1.6) / 2));
      return { r, H: r * 0.5, lumps: Array.from({ length: 9 }, () => ({ a: R() * 6.28, d: Math.sqrt(R()) * 0.8, s: 0.2 + R() * 0.25 })) };
    }
    default:
      return {};
  }
}

export const PROP_KINDS = ['barrel', 'crate', 'cart', 'well', 'fence', 'woodpile', 'sacks', 'lantern', 'stall', 'forge', 'cobbles', 'hive', 'dung'];

export default {
  label: 'Village prop (barrels, crates, cart, well, fence, woodpile, sacks, lantern, stall, forge, cobbles, bee hive, dung heap)',
  params: {
    kind: { value: 'barrel', options: PROP_KINDS, label: 'What' },
    count: { value: 2, min: 1, max: 6, step: 1, label: 'How many (barrels, crates, sacks, the skeps of a hive)' },
    length: { value: 4, min: 1, max: 12, step: 0.25, label: 'Length (fence, woodpile, across a dung heap; m)' },
    load: { value: '', options: ['', 'sacks', 'hay'], label: 'Cart load' },
    pts: { value: [[-2, 0], [2, 0]], label: 'Cobbles: the way (points x, z)' },
    half: { value: 1, min: 0.3, max: 3, step: 0.05, label: 'Cobbles: half the width (m)' },
    seed: { value: 1, min: 1, max: 999, step: 1, label: 'Seed (its looks)' },
  },
  build(p, { h }) {
    const kind = p.kind;
    const Lo = propLayout(kind, p);
    const prims = [];
    const hid = { hidden: true };
    const thin = (m) => Math.min(1, Math.max(0.004, m / h));
    const box = (mn, mx, material, o = {}) => prims.push({ shape: 'box', min: mn, max: mx, material, ...hid, ...o });
    const cyl = (a, b, r, material, o = {}) => prims.push({ shape: 'cylinder', a, b, r, material, ...hid, ...o });
    switch (kind) {
      case 'barrel':
        for (const b of Lo.barrels) cyl([b.x, 0, b.z], [b.x, b.H, b.z], b.r, 'oak', { density: 0.35 });
        break;
      case 'crate':
        for (const c of Lo.crates) box([c.x - c.s / 2, c.y, c.z - c.s / 2], [c.x + c.s / 2, c.y + c.s, c.z + c.s / 2], 'wood', { density: 0.25 });
        break;
      case 'cart': {
        const { L, W, bed, wheelR } = Lo;
        box([-L / 2, bed - 0.05, -W / 2], [L / 2, bed + 0.05, W / 2], 'wood', { density: thin(0.04) });
        for (const s of [-1, 1]) {
          box([-L / 2, bed, s * W / 2 - 0.03], [L / 2, bed + 0.32, s * W / 2 + 0.03], 'wood', { density: thin(0.03) });
          cyl([0, wheelR, s * (W / 2 + 0.12)], [0, wheelR, s * (W / 2 + 0.2)], wheelR, 'wood', { density: 0.25 });
          cyl([L / 2, bed - 0.08, s * 0.4], [L / 2 + 1.25, 0.05, s * 0.35], 0.05, 'wood');
        }
        cyl([0, wheelR, -W / 2 - 0.2], [0, wheelR, W / 2 + 0.2], 0.05, 'wood');
        if (Lo.load === 'sacks') prims.push({ shape: 'ellipsoid', c: [-0.2, bed + 0.25, 0], r: [0.6, 0.25, 0.4], material: 'fabric', color: [0.7, 0.6, 0.45], ...hid });
        else prims.push({ shape: 'ellipsoid', c: [0, bed + 0.2, 0], r: [0.8, 0.35, 0.5], material: 'twigs', moisture: 0.06, color: [0.72, 0.62, 0.36], ...hid });
        break;
      }
      case 'well': {
        const { r, ri, H, roofH } = Lo;
        cyl([0, 0, 0], [0, H, 0], r, 'stone', { anchored: true });
        prims.push({ shape: 'cylinder', a: [0, 0.05, 0], b: [0, H + 0.1, 0], r: ri, mode: 'carve' });
        for (const s of [-1, 1]) box([s * (r - 0.05) - 0.07, 0, -0.07], [s * (r - 0.05) + 0.07, roofH, 0.07], 'oak', { anchored: true });
        cyl([-r, 1.25, 0], [r, 1.25, 0], 0.07, 'oak', { anchored: true });
        prims.push({ shape: 'gable', x0: -r - 0.15, x1: r + 0.15, y0: roofH - 0.05, half: 0.75, rise: 0.55, shell: h * 1.05, material: 'shingles', anchored: true, ...hid }); // (held up by the posts: anchored)
        break;
      }
      case 'fence':
        for (const q of Lo.posts) box([q.x - 0.06, 0, -0.06], [q.x + 0.06, q.h, 0.06], 'wood');
        for (let k = 1; k < Lo.posts.length; k++)
          for (const y of [0.42, 0.85]) {
            if (k === Lo.broken && y > 0.6) continue;
            box([Lo.posts[k - 1].x, y - 0.05, -0.05], [Lo.posts[k].x, y + 0.05, 0.05], 'wood', { density: 0.6 });
          }
        break;
      case 'woodpile': {
        const { L, H, D } = Lo;
        box([-L / 2, 0, -D / 2], [L / 2, H, D / 2], 'wood', { fill: 0.85, moisture: 0.12, density: 0.7 });
        for (const s of [-1, 1]) box([s * (L / 2 + 0.06) - 0.05, 0, -0.05], [s * (L / 2 + 0.06) + 0.05, H + 0.15, 0.05], 'wood');
        cyl([L / 2 + 0.55, 0, 0.25], [L / 2 + 0.55, 0.45, 0.25], 0.22, 'oak');
        break;
      }
      case 'sacks':
        for (const s of Lo.sacks) prims.push({ shape: 'ellipsoid', c: [s.x, s.y + 0.22, s.z], r: [0.26 * s.fat, 0.24, 0.2 * s.fat], material: 'fabric', color: [0.68, 0.58, 0.42], ...hid });
        break;
      case 'lantern':
        box([-0.06, 0, -0.06], [0.06, Lo.H, 0.06], 'oak');
        box([-0.1, Lo.H - 0.75, 0.25], [0.1, Lo.H - 0.4, 0.45], 'steel', { density: thin(0.003) });
        break;
      case 'stall': {
        const { W, D, H, counter } = Lo;
        for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) box([sx * W / 2 - 0.05, 0, sz * D / 2 - 0.05], [sx * W / 2 + 0.05, sz > 0 ? H - 0.25 : H, sz * D / 2 + 0.05], 'wood');
        box([-W / 2, counter - 0.05, -D / 2], [W / 2, counter, D / 2], 'wood', { density: thin(0.03) });
        box([-W / 2, 0.1, D / 2 - 0.03], [W / 2, counter, D / 2 + 0.03], 'wood', { density: thin(0.02) });
        prims.push({ shape: 'custom', bounds: [[-W / 2 - 0.15, H - 0.45, -D / 2 - 0.1], [W / 2 + 0.15, H + 0.08, D / 2 + 0.45]], test: (x, y, z) => Math.abs(y - (H - 0.02 - ((z + D / 2) / (D + 0.4)) * 0.45)) < h * 0.5 && z < D / 2 + 0.4, material: 'fabric', density: thin(0.002), color: [0.85, 0.3, 0.25], ...hid });
        prims.push({ shape: 'box', min: [-W / 2 + 0.15, counter, -0.3], max: [W / 2 - 0.15, counter + 0.18, 0.3], material: 'wood', density: 0.2, ...hid });
        break;
      }
      case 'forge': {
        const { W, D, H, back } = Lo;
        // the back and side walls of stone (open at the front, +z), posts at the front
        box([-W / 2, 0, -D / 2], [W / 2, H, -D / 2 + 0.4], 'stone', { anchored: true });
        for (const s of [-1, 1]) box([s * W / 2 - (s > 0 ? 0.35 : 0), 0, -D / 2], [s * W / 2 + (s < 0 ? 0.35 : 0), 1.1, D / 2 - 0.6], 'stone');
        for (const s of [-1, 1]) box([s * (W / 2 - 0.15) - 0.09, 0, D / 2 - 0.25], [s * (W / 2 - 0.15) + 0.09, back, D / 2 - 0.07], 'oak');
        // the lean-to roof: rafters and shingles from the back wall's top down to the front
        prims.push({ shape: 'custom', bounds: [[-W / 2 - 0.3, back - 0.3, -D / 2 - 0.2], [W / 2 + 0.3, H + 0.4, D / 2 + 0.4]], test: (x, y, z) => Math.abs(y - (H + 0.2 - ((z + D / 2 + 0.2) / (D + 0.6)) * (H + 0.2 - back))) < h * 0.6, material: 'shingles', density: thin(0.015), ...hid });
        // the hearth, its coal, the hood and the chimney up through the roof
        box([-W / 2 + 0.45, 0, -D / 2 + 0.4], [-W / 2 + 1.65, 0.8, -D / 2 + 1.25], 'stone');
        box([-W / 2 + 0.75, 0.8, -D / 2 + 0.55], [-W / 2 + 1.35, 0.9, -D / 2 + 1.05], 'charcoal');
        box([-W / 2 + 0.6, 1.6, -D / 2 + 0.4], [-W / 2 + 1.5, H + 1.4, -D / 2 + 1.0], 'brick');
        prims.push({ shape: 'box', min: [-W / 2 + 0.8, 1.6, -D / 2 + 0.55], max: [-W / 2 + 1.3, H + 1.4, -D / 2 + 0.85], mode: 'carve' });
        // the bellows, the anvil on its stump, the trough
        box([-W / 2 + 1.75, 0.6, -D / 2 + 0.45], [-W / 2 + 2.45, 1.0, -D / 2 + 1.15], 'fabric', { color: [0.35, 0.22, 0.15], density: 0.2 });
        cyl([0.55, 0, 0.1], [0.55, 0.5, 0.1], 0.25, 'oak');
        box([0.3, 0.5, 0.02], [0.85, 0.78, 0.18], 'steel');
        box([W / 2 - 0.95, 0, -D / 2 + 0.45], [W / 2 - 0.4, 0.55, -D / 2 + 1.55], 'wood', { density: 0.5 });
        break;
      }
      case 'hive': {
        const { L, D, bench, skeps } = Lo;
        box([-L / 2, bench - 0.05, -D / 2], [L / 2, bench, D / 2], 'wood', { density: thin(0.04) });
        for (const s of [-1, 1]) box([s * (L / 2 - 0.12) - 0.05, 0, -0.05], [s * (L / 2 - 0.12) + 0.05, bench - 0.05, 0.05], 'wood');
        // (the skeps: coiled straw, light and dry: they burn)
        for (const k of skeps) prims.push({ shape: 'ellipsoid', c: [k.x, bench, k.z], r: [k.r, k.H, k.r], material: 'twigs', moisture: 0.05, density: 0.35, color: [0.78, 0.66, 0.4], ...hid });
        break;
      }
      case 'dung':
        prims.push({ shape: 'ellipsoid', c: [0, 0, 0], r: [Lo.r, Lo.H, Lo.r * 0.85], material: 'soil', moisture: 0.4, color: [0.24, 0.17, 0.09], ...hid });
        break;
      default:
        break;
    }
    return { prims, props: [{ type: 'village', kind, params: { ...p, layout: Lo }, p: [0, 0, 0] }] };
  },
};
