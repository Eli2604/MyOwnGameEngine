/**
 * The castle's great hall (PLAN3 BT), in the castle's frame (library/models/castle.json: origin the middle of
 * the courtyard on the ground, the gate to -x; put it where the castle is, turned as it is): a stone
 * hall along the inside of the castle's back wall (its own -z), from the gatehouse to the keep, 7.6 m
 * deep, its walls 6 m to the wall plate, a steep roof of shingles on hammer-beam trusses (drawn).
 *
 *  - tall lancet windows in its front wall (and through the curtain wall behind), a door to the
 *    courtyard by the dais end;
 *  - a great fireplace in its west end wall (a chimney breast, the hearth, its flue up through the
 *    roof: a woodpile lit in it burns, its smoke goes up the flue);
 *  - a raised dais at the east end: the high table across it, the king's throne behind it (a cloth of
 *    estate on the wall over it), seats for four of his nobles beside him;
 *  - two long tables down the hall with a bench each (the guests on the wall's side, facing the open
 *    floor between the tables, where the jester plays), their dishes;
 *  - tapestries on the walls (fabric: they burn), banners from the trusses (drawn);
 *  - the light: two iron chandeliers of candles, candles on the tables, torches in sconces (the
 *    fire simulation's candles and torches: heaters with their light).
 *
 * `standalone`: built on its own (the feast scene, ?scenario=feast): its back wall its own, not the
 * curtain wall's. The feast itself (who sits where, the servants' ways, the jester's floor, the
 * musicians): `feasts` (sim/feast.js). Stone anchored; the tables, benches, dais, throne and
 * tapestries are voxels that burn (hidden: drawn by render/greatHall.js, which also draws the
 * walls' faces inside, the floor, the roof's timbers, the fireplace's hood, the chandeliers).
 */
export default {
  label: 'Great hall (feasting hall: hammer-beam roof, fireplace, dais and throne, long tables, tapestries)',
  params: {
    width: { value: 24, min: 14, max: 40, step: 0.5, label: "The castle's outer width along X (m)" },
    depth: { value: 26, min: 12, max: 36, step: 0.5, label: "The castle's outer depth along Z (m)" },
    wallThickness: { value: 1.2, min: 0.6, max: 3, step: 0.1, label: 'Its wall thickness (m)' },
    plate: { value: 6, min: 4, max: 9, step: 0.1, label: 'Wall plate height (m)' },
    standalone: { value: false, label: 'On its own (its own back wall: not in a castle)' },
    benchSeats: { value: 5, min: 2, max: 8, step: 1, label: 'Guests on each bench' },
  },
  build(p, { h }) {
    const W = p.width / 2, D = p.depth / 2, T = p.wallThickness;
    const wt = 0.6;
    const H = p.plate;
    // its inside: from the gatehouse's inner face to the keep, from the curtain wall to its front wall
    const x0 = -W + T + 1.2 + wt, x1 = W - T - 7.5 - 0.3 - wt, z0 = -D + T, z1 = z0 + 7.6;
    const zm = (z0 + z1) / 2;
    const ridge = H + (z1 - z0) / 2 * 0.95;
    const prims = [];
    const stone = { material: 'stone', color: [0.56, 0.54, 0.5], variation: 0.12, anchored: true };
    const oak = { material: 'oak', color: [0.38, 0.26, 0.16], variation: 0.06, anchored: true, hidden: true };
    const cloth = (color) => ({ material: 'fabric', color, variation: 0.08, anchored: true, hidden: true, moisture: 0.02 });
    const box = (a0, b0, c0, a1, b1, c1, spec) => prims.push({ shape: 'box', min: [Math.min(a0, a1), Math.min(b0, b1), Math.min(c0, c1)], max: [Math.max(a0, a1), Math.max(b0, b1), Math.max(c0, c1)], ...spec });
    const carve = (a0, b0, c0, a1, b1, c1) => box(a0, b0, c0, a1, b1, c1, { mode: 'carve' });
    const base = -1.0;
    // ---- the floor (flags on the ground), the walls, the gables, the roof
    box(x0, -0.3, z0, x1, 0, z1, stone);
    carve(x0, 0, z0, x1, ridge, z1); // (the courtyard's ground out of it)
    box(x0 - wt, base, z0 - (p.standalone ? wt : 0), x0, H, z1 + wt, stone); // west
    box(x1, base, z0 - (p.standalone ? wt : 0), x1 + wt, H, z1 + wt, stone); // east
    box(x0 - wt, base, z1, x1 + wt, H, z1 + wt, stone); // front
    if (p.standalone) box(x0 - wt, base, z0 - wt, x1 + wt, H, z0, stone); // back
    const slope = (z) => ridge - ((ridge - H) * Math.abs(z - zm)) / ((z1 - z0) / 2 + wt);
    prims.push({ shape: 'custom', bounds: [[x0 - wt, H, z0 - wt], [x1 + wt, ridge, z1 + wt]], test: (x, y, z) => (x <= x0 || x >= x1) && y >= H && y <= slope(z) - 0.05, ...stone }); // the gables
    prims.push({ shape: 'custom', bounds: [[x0 - wt - 0.4, H - 0.3, z0 - wt - 0.5], [x1 + wt + 0.4, ridge + 0.4, z1 + wt + 0.6]], test: (x, y, z) => x >= x0 - wt - 0.4 && x <= x1 + wt + 0.4 && z >= z0 - wt - 0.5 && z <= z1 + wt + 0.6 && y >= slope(z) - 0.08 && y <= slope(z) + 0.18, material: 'shingles', color: [0.3, 0.24, 0.2], variation: 0.08, anchored: true });
    // ---- windows: tall lancets in the front wall, two through the back; the door by the dais end
    const doorX = x1 - 2.75;
    const front = [x0 + 1.4, x0 + 3.0, x1 - 4.8, x1 - 1.0];
    for (const x of front) carve(x - 0.35, 2.2, z1 - 0.01, x + 0.35, 5.2, z1 + wt + 0.01);
    const back = [x0 + 2.5, x1 - 3.9];
    for (const x of back) carve(x - 0.35, 3.0, z0 - T - wt - 0.01, x + 0.35, 5.4, z0 + 0.01);
    carve(doorX - 0.75, 0, z1 - 0.01, doorX + 0.75, 3.0, z1 + wt + 0.01);
    // ---- the fireplace in the west end: its breast, the hearth, the flue up through the roof
    box(x0, 0, zm - 1.5, x0 + 0.8, H, zm + 1.5, stone);
    carve(x0 - 0.01, 0, zm - 0.9, x0 + 0.85, 1.6, zm + 0.9);
    carve(x0 + 0.1, 1.5, zm - 0.3, x0 + 0.6, ridge + 1, zm + 0.3);
    const hearth = [x0 + 0.42, 0, zm];
    // ---- the dais, the high table, the throne, the cloth of estate
    const dx0 = doorX + 0.85, dY = 0.45;
    box(dx0, 0, z0, x1, dY, z1, oak);
    box(dx0 + 0.3, dY, z0 + 1.2, dx0 + 0.95, dY + 0.75, z1 - 1.2, oak);
    const throneX = x1 - 0.5;
    box(x1 - 0.3, dY, zm - 0.38, x1 - 0.05, dY + 1.9, zm + 0.38, oak);
    box(x1 - 0.25, 1.3, zm - 1.1, x1 - 0.01, 4.4, zm + 1.1, cloth([0.55, 0.06, 0.08]));
    // ---- the long tables and their benches
    const tx0 = x0 + 1.75, tx1 = doorX - 1.0;
    const tN = [z0 + 1.05, z0 + 1.85], tS = [z1 - 1.85, z1 - 1.05];
    box(tx0, 0, tN[0], tx1, 0.75, tN[1], oak);
    box(tx0, 0, tS[0], tx1, 0.75, tS[1], oak);
    box(tx0, 0, z0 + 0.3, tx1, 0.45, z0 + 0.62, oak);
    box(tx0, 0, z1 - 0.62, tx1, 0.45, z1 - 0.3, oak);
    // ---- tapestries (fabric: they burn): on the back wall between its windows, by the fireplace
    const tapestries = [];
    const tap = (a, b, side, y0 = 1.6, y1 = 4.6, color = [0.3, 0.38, 0.22]) => {
      tapestries.push({ a, b, side, y0, y1 });
      if (side === 'back') box(a, y0, z0, b, y1, z0 + 0.25, cloth(color));
      else box(x0 + 0.8, y0, a, x0 + 1.02, y1, b, cloth(color));
    };
    tap(x0 + 0.5, back[0] - 0.55, 'back', 1.6, 4.6, [0.28, 0.36, 0.22]);
    tap(back[0] + 0.55, back[1] - 0.55, 'back', 1.4, 4.8, [0.5, 0.16, 0.12]);
    tap(back[1] + 0.55, dx0 - 0.2, 'back', 1.6, 4.6, [0.2, 0.26, 0.42]);
    // ---- the light: two chandeliers of candles, candles on the tables, torches in sconces
    const heaters = [];
    const candle = (x, y, z, height = 0.2) => heaters.push({ pos: [x, y, z], power: 80, radius: 0.01, height: 0.05, light: true, label: 'candle', kind: 'candle', candle: { height, radius: 0.028, wick: 0.012, color: '#efe4c4', holder: false } });
    const chandeliers = [];
    for (const cx of [x0 + (x1 - x0) * 0.3, x0 + (x1 - x0) * 0.62]) {
      chandeliers.push({ c: [cx, 4.3, zm], r: 0.75, n: 8 });
      for (let k = 0; k < 8; k++) candle(cx + Math.cos((k / 8) * Math.PI * 2) * 0.75, 4.3 + 0.2 + 0.012, zm + Math.sin((k / 8) * Math.PI * 2) * 0.75);
    }
    const tableCandles = [];
    for (const [za, zb] of [tN, tS])
      for (const u of [0.2, 0.5, 0.8]) {
        const q = [tx0 + (tx1 - tx0) * u, 0.75 + 0.1, (za + zb) / 2];
        tableCandles.push(q);
        candle(q[0], q[1] + 0.2 + 0.012, q[2]);
      }
    for (const z of [z0 + 1.6, zm, z1 - 1.6]) {
      const q = [dx0 + 0.62, dY + 0.75 + 0.1, z];
      tableCandles.push(q);
      candle(q[0], q[1] + 0.2 + 0.012, q[2]);
    }
    for (const q of [[x0 + 0.15, 2.6, z0 + 0.9], [x0 + 0.15, 2.6, z1 - 0.9], [x0 + 5.2, 2.6, z1 - 0.15], [x1 - 0.15, 2.8, z1 - 0.8]]) heaters.push({ pos: q, power: 1500, radius: 0.05, height: 0.35, light: true, label: 'torch' });
    // ---- the feast: its seats (by role), the jester's floor, the servants' door and ways, the musicians
    const seats = [];
    seats.push({ p: [throneX, dY + 0.47, zm], facing: [-1, 0, 0], role: 'king' });
    for (const dz of [-1.7, -0.85, 0.85, 1.7]) seats.push({ p: [dx0 + 1.45, dY + 0.47, zm + dz], facing: [-1, 0, 0], role: 'high' });
    const n = p.benchSeats;
    for (let k = 0; k < n; k++) {
      const x = tx0 + 0.6 + ((tx1 - tx0 - 1.2) * k) / Math.max(1, n - 1);
      seats.push({ p: [x, 0.47, z0 + 0.46], facing: [0, 0, 1], role: 'bench', table: 0 });
      seats.push({ p: [x, 0.47, z1 - 0.46], facing: [0, 0, -1], role: 'bench', table: 1 });
    }
    const feasts = [{
      name: 'feast',
      hall: { x0, x1, z0, z1, plate: H, ridge, floor: 0, dais: dx0, daisY: dY },
      seats,
      jester: { p: [x0 + (dx0 - x0) * 0.45, 0, zm], facing: [1, 0, 0] },
      door: [doorX, 0, z1 - 0.4],
      aisle: [doorX, 0, zm],
      serve: seats.filter((s) => s.role === 'bench').map((s) => [s.p[0], 0, s.table === 0 ? tN[1] + 0.45 : tS[0] - 0.45, 0, s.table === 0 ? -1 : 1]),
      musicians: [[x0 + 0.55, 0, z0 + 0.65, 1, 0.4], [x0 + 0.55, 0, z1 - 0.65, 1, -0.4]],
      hearth,
      tapestries: tapestries.map((t) => ({ ...t })),
    }];
    const props = [{ type: 'greatHall', p: [0, 0, 0], params: { ...p, x0, x1, z0, z1, zm, H, ridge, wt, doorX, front, back, dx0, dY, throneX, tx0, tx1, tN, tS, hearth, chandeliers, tableCandles, tapestries, T } }];
    return { prims, heaters, props, feasts };
  },
};
