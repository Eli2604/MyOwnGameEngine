import candle from './candle.js';
import { webSpec } from './spiderWeb.js';

/**
 * A stone temple: a long hall on a podium, a portico of columns before its great double door,
 * two rows of columns inside, an altar with candles at the far end under three high slits and a
 * small back door, candles in niches in the side walls, and incense braziers by the entrance.
 *
 * It is built to show the air: with the pressure solve (scene world.airPressure:
 * sim/airPressure.js) the wind outside comes in only where it can get through and out again.
 * The great door shut, the hall has openings on one side only (the back door, the slits): the
 * air inside hardly moves and the candles burn still. The great door open with the wind on it,
 * a draught runs the length of the hall to the back: the candles in its way lean, flicker and go
 * out (sim/flameWind.js), those in the niches, out of it, stay lit; the incense smoke shows the
 * stream.
 *
 * Local frame: origin on the ground at the middle of the hall; the hall along x, the great door
 * at −x (into the wind, the scene's wind blowing towards +x), the altar at +x.
 * The walls are two voxels thick or more, so they close the air grid's faces.
 */
export default {
  label: 'Temple (stone hall, great door, candles)',
  params: {
    length: { value: 16, min: 10, max: 24, step: 0.5, label: 'Hall length (m)' },
    width: { value: 9, min: 6, max: 14, step: 0.5, label: 'Hall width (m)' },
    height: { value: 6, min: 4, max: 9, step: 0.25, label: 'Wall height (m)' },
    doorWidth: { value: 2.8, min: 1.4, max: 4, step: 0.1, label: 'Great door width (m)' },
    doorHeight: { value: 3.8, min: 2.2, max: 5, step: 0.1, label: 'Great door height (m)' },
    mainDoorOpen: { value: false, label: 'Great door open at the start' },
    backDoorOpen: { value: true, label: 'Back door open at the start' },
    slits: { value: true, label: 'High slits over the altar (always open)' },
    altarCandles: { value: 7, min: 0, max: 11, step: 1, label: 'Candles on the altar' },
    niches: { value: 2, min: 0, max: 3, step: 1, label: 'Candle niches per side wall' },
    naveStands: { value: true, label: 'Candle stands in the nave' },
    braziers: { value: true, label: 'Incense braziers by the door' },
    cobwebs: { value: true, label: 'Spider webs (the corners; across the back doorway and the slits)' },
  },
  build(p, { h }) {
    const L = p.length / 2;
    const W = p.width / 2;
    const T = Math.max(0.6, 3 * h); // wall thickness (the side walls are thicker: niches)
    const TS = Math.max(1.2, 6 * h);
    const F = 0.6; // the hall's floor: the top of the podium
    const H = F + p.height;
    // (laid stone, not anchored: it stands on what is under it, so a blast can bring a column or a
    // wall down: sim/simulation.js checkSupport, masonry cannot hang; only the podium is fixed)
    const stone = { material: 'ashlar', color: [0.83, 0.79, 0.7], variation: 0.05 };
    const dark = { ...stone, color: [0.62, 0.58, 0.5] };
    const base = { ...dark, anchored: true };
    const oak = { material: 'oak', color: [0.33, 0.22, 0.13], density: 0.7 };
    const bronze = { material: 'brass', color: [0.55, 0.4, 0.2], anchored: true };
    const prims = [];
    const heaters = [];

    // the podium (with steps up to the portico) and the hall's floor
    const PX = 3.2; // the portico's depth in front of the great door
    prims.push({ shape: 'box', min: [-L - T - PX, 0, -W - TS - 0.4], max: [L + T + 0.4, F, W + TS + 0.4], ...base });
    for (let k = 0; k < 3; k++) prims.push({ shape: 'box', min: [-L - T - PX - 0.4 * (k + 1), 0, -W - 0.4], max: [-L - T - PX, F - 0.2 * (k + 1), W + 0.4], ...base });

    // the walls
    prims.push({ shape: 'box', min: [-L - T, F, -W - TS], max: [L + T, H, -W], ...stone }); // side
    prims.push({ shape: 'box', min: [-L - T, F, W], max: [L + T, H, W + TS], ...stone }); // side
    prims.push({ shape: 'box', min: [-L - T, F, -W], max: [-L, H, W], ...stone }); // front (the great door)
    prims.push({ shape: 'box', min: [L, F, -W], max: [L + T, H, W], ...stone }); // back
    // the roof: a slab, and a stepped gable over it along the hall
    prims.push({ shape: 'box', min: [-L - T - PX, H, -W - TS - 0.3], max: [L + T + 0.3, H + 0.6, W + TS + 0.3], ...dark });
    for (let k = 1; k <= 4; k++) {
      const inset = (W + TS) * (k / 5);
      prims.push({ shape: 'box', min: [-L - T - PX, H + 0.6 * k, -W - TS + inset], max: [L + T + 0.3, H + 0.6 * (k + 1), W + TS - inset], ...dark });
    }

    // the great door: a doorway through the front wall, and the two leaves in it (one door that opens as one)
    const dw = p.doorWidth / 2;
    prims.push({ shape: 'box', min: [-L - T - 0.01, F, -dw], max: [-L + 0.01, F + p.doorHeight, dw], mode: 'carve' });
    const leaf = Math.max(2 * h, 0.2);
    prims.push({ shape: 'box', min: [-L - T / 2 - leaf / 2, F, -dw], max: [-L - T / 2 + leaf / 2, F + p.doorHeight, dw], ...oak, door: 'great door', doorOpen: p.mainDoorOpen });
    // bronze studs on the leaves (drawn with them)
    for (const z of [-dw * 0.5, dw * 0.5]) prims.push({ shape: 'box', min: [-L - T / 2 - leaf / 2 - 0.02, F + p.doorHeight * 0.45, z - 0.15], max: [-L - T / 2 - leaf / 2, F + p.doorHeight * 0.55, z + 0.15], ...bronze, anchored: false, door: 'great door' });

    // the back door, and the slits high over the altar
    prims.push({ shape: 'box', min: [L - 0.01, F, W * 0.45], max: [L + T + 0.01, F + 2.2, W * 0.45 + 1.0], mode: 'carve' });
    prims.push({ shape: 'box', min: [L + T / 2 - leaf / 2, F, W * 0.45], max: [L + T / 2 + leaf / 2, F + 2.2, W * 0.45 + 1.0], ...oak, door: 'back door', doorOpen: p.backDoorOpen });
    if (p.slits)
      for (const z of [-1.4, 0, 1.4]) prims.push({ shape: 'box', min: [L - 0.01, H - 2.6, z - 0.2], max: [L + T + 0.01, H - 0.8, z + 0.2], mode: 'carve' });

    // the portico's columns, and the columns inside
    const column = (x, z, y0, y1, r) => {
      prims.push({ shape: 'cylinder', a: [x, y0, z], b: [x, y1, z], r, ...stone });
      prims.push({ shape: 'box', min: [x - r - 0.12, y1 - 0.25, z - r - 0.12], max: [x + r + 0.12, y1, z + r + 0.12], ...stone }); // capital
      prims.push({ shape: 'box', min: [x - r - 0.1, y0, z - r - 0.1], max: [x + r + 0.1, y0 + 0.2, z + r + 0.1], ...stone }); // base
    };
    const nP = 6;
    for (let k = 0; k < nP; k++) column(-L - T - PX + 0.6, -W + 0.4 + ((2 * W - 0.8) * k) / (nP - 1), F, H, 0.35);
    const rows = Math.max(2, Math.round(p.length / 3.5));
    for (let k = 0; k < rows; k++) {
      const x = -L + 2.2 + ((2 * L - 4.4) * k) / (rows - 1);
      for (const s of [-1, 1]) column(x, s * (W - 1.6), F, H, 0.3);
    }

    // a candle (models/candle.js, a small flame in a scene this coarse) with its foot at `at`
    const addCandle = (at, height = 0.24, radius = 0.03) => {
      const c = candle.build({ height, radius, wax: 'beeswax', color: '#efe3c4', wickLength: 0.012, holder: true }, { h });
      for (const ht of c.heaters ?? []) heaters.push({ ...ht, pos: [at[0] + ht.pos[0], at[1] + ht.pos[1], at[2] + ht.pos[2]] });
    };

    // the altar on a dais, a cloth on it, its candles in a row
    const ax = L - 2.2;
    prims.push({ shape: 'box', min: [ax - 1.6, F, -2.4], max: [L, F + 0.3, 2.4], ...stone });
    prims.push({ shape: 'box', min: [ax - 0.55, F + 0.3, -1.4], max: [ax + 0.55, F + 1.3, 1.4], ...stone });
    prims.push({ shape: 'box', min: [ax - 0.6, F + 1.3, -1.45], max: [ax + 0.6, F + 1.3 + h * 0.5, 1.45], material: 'fabric', color: [0.62, 0.12, 0.1], density: 0.2, anchored: true });
    const n = p.altarCandles;
    for (let k = 0; k < n; k++) addCandle([ax, F + 1.3 + h * 0.5, n > 1 ? -1.2 + (2.4 * k) / (n - 1) : 0], k % 2 ? 0.2 : 0.28);
    // tall stands either side of the altar, a candle on each
    for (const s of [-1, 1]) {
      prims.push({ shape: 'cylinder', a: [ax - 1.2, F + 0.3, s * 1.9], b: [ax - 1.2, F + 1.5, s * 1.9], r: 0.06, ...bronze });
      prims.push({ shape: 'cylinder', a: [ax - 1.2, F + 1.5, s * 1.9], b: [ax - 1.2, F + 1.55, s * 1.9], r: 0.14, ...bronze });
      addCandle([ax - 1.2, F + 1.55, s * 1.9], 0.34, 0.035);
    }
    // candle stands down the middle of the nave
    if (p.naveStands)
      for (const x of [-L * 0.45, 0, L * 0.45])
        for (const s of [-1, 1]) {
          prims.push({ shape: 'cylinder', a: [x, F, s * 1.0], b: [x, F + 1.1, s * 1.0], r: 0.05, ...bronze });
          prims.push({ shape: 'cylinder', a: [x, F + 1.1, s * 1.0], b: [x, F + 1.15, s * 1.0], r: 0.12, ...bronze });
          addCandle([x, F + 1.15, s * 1.0]);
        }
    // niches in the side walls (0.8 m deep, out of the draught), a candle in each
    const nn = p.niches;
    for (let k = 0; k < nn; k++) {
      const x = -L + (2 * L * (k + 1)) / (nn + 1) + 1.1; // (between the columns)
      for (const s of [-1, 1]) {
        const inner = s * W;
        const back = s * (W + 0.8);
        prims.push({ shape: 'box', min: [x - 0.5, F + 1.0, Math.min(inner, back) - 0.01], max: [x + 0.5, F + 2.2, Math.max(inner, back) + 0.01], mode: 'carve' });
        addCandle([x, F + 1.0, s * (W + 0.55)], 0.22);
      }
    }
    // incense braziers inside the great door: bronze bowls on legs, a slow smoky fire
    if (p.braziers)
      for (const s of [-1, 1]) {
        const bx = -L + 1.6;
        const bz = s * (dw + 0.9);
        for (const [lx, lz] of [[0.2, 0], [-0.1, 0.17], [-0.1, -0.17]]) prims.push({ shape: 'cylinder', a: [bx + lx, F, bz + lz], b: [bx + lx * 0.4, F + 0.75, bz + lz * 0.4], r: 0.03, ...bronze });
        prims.push({ shape: 'cylinder', a: [bx, F + 0.75, bz], b: [bx, F + 0.95, bz], r: 0.3, ...bronze });
        prims.push({ shape: 'cylinder', a: [bx, F + 0.8, bz], b: [bx, F + 0.95, bz], r: 0.24, material: 'charcoal', mode: 'carve' });
        heaters.push({ pos: [bx, F + 0.9, bz], power: 2500, radius: 0.18, height: 0.25, light: false, label: 'brazier', kind: 'brazier', smokeYield: 0.6 });
      }
    // spider webs: tangles in the hall's upper corners, orb webs across the openings at the back
    const webs = [];
    if (p.cobwebs) {
      let seed = 3;
      for (const sx of [-1, 1])
        for (const sz of [-1, 1])
          webs.push(webSpec({ kind: 'tangle', radius: 0.4, radials: 14, facing: (Math.atan2(-sz, -sx) * 180) / Math.PI, seed: seed++ }, [sx * (L - 0.16), H - 0.22, sz * (W - 0.16)]));
      // orb webs strung across the openings the air leaves by: the back doorway and the high slits
      // (a draught from the great door goes out through them)
      webs.push(webSpec({ kind: 'orb', radius: 0.42, radials: 20, turns: 24, facing: 0, seed: seed++ }, [L + T / 2, F + 1.75, W * 0.45 + 0.5]));
      if (p.slits) for (const z of [-1.4, 0, 1.4]) webs.push(webSpec({ kind: 'orb', radius: 0.17, radials: 14, turns: 12, facing: 0, seed: seed++ }, [L + T / 2, H - 1.7, z]));
    }
    return { prims, heaters, webs };
  },
};
