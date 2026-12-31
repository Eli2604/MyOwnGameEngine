/**
 * A cenote, a terrain feature (PLAN3 EZ; FEAT-200 WP-MODELFILES: was models/cenote.js): a round sinkhole in the
 * limestone, open to the sky, with a clear pool at its foot and a flooded passage from the pool out under the land to
 * the sea, stamped into a land's ground when it is built. The feature is a record (the island's: tools/authoring/lands/island.js
 * cenoteFeature, from its scene's parameters); its shape's numbers are src/files/rules/cenote.json.
 *
 *  - The shaft: `radius` wide at its rim, `rim` m over the water; under a lip of rock it widens (a bell: the roof
 *    fell in long ago), so the rim overhangs the pool and what drips off it falls free into the water. The ground round
 *    it is a level table of bare limestone.
 *  - The pool: the sea's own water (one water body, the sea's level in it), `depth` m deep. Nothing of it is voxels:
 *    it is the sea standing over a bed lower than its level (sim/waterBody.js waterAt), so the tide moves it and the
 *    ocean's surface draws it.
 *  - A stair cut in the rock opposite the passage, from the rim down into the water: the way out.
 *  - The passage: a flooded cave `width` m wide from the pool's wall, its roof `roof` m under the sea's level, with a
 *    dog-leg in it (`bend` m aside: no light straight through), out to where the land's flank falls under the sea;
 *    from there an open gully in the sea bed goes on to the edge.
 *
 *   cenoteStamp(feature, { h, sea, W, D, ground })
 *      feature: { at: [x, z], radius, rim, depth, heading (degrees from +X to +Z: the passage's way), bend, seed }, in
 *      the land's own frame (metres, y up from its base); ground(x, z) its terrain without it; W, D its half sizes.
 *      → { shape(x, z, y): the terrain as the cenote shapes it, solid(x, z): where the rock is solid down to the base,
 *          rock(x, z): where it is bare limestone, prims: its carves (the bell, the passage), record: world.cenotes'
 *          (sim/cenote.js, render/cenote.js), exit: where its roof ends (m from its middle along its way) }
 *
 *   cenoteCarves(feature, { h, sea, W, D, exit })
 *      the carves and the record alone, from the feature and its exit (what a land file keeps: FEAT-200 stage 7, its
 *      ground baked into the file, src/world/gen/terrain/landFile.js): the same prims and record cenoteStamp makes.
 */
import CENOTE from '../../../files/rules/cenote.json' with { type: 'json' };

export { CENOTE };

const smooth = (t) => {
  const c = Math.max(0, Math.min(1, t));
  return c * c * (3 - 2 * c);
};
const hash3 = (x, y, z) => {
  const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453;
  return s - Math.floor(s);
};
/** A smooth noise 0..1 over (x, y, z) (the rock's roughness). */
function noise3(x, y, z) {
  const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z);
  const u = smooth(x - i), v = smooth(y - j), w = smooth(z - k);
  const L = (a, b, t) => a + (b - a) * t;
  return L(
    L(L(hash3(i, j, k), hash3(i + 1, j, k), u), L(hash3(i, j + 1, k), hash3(i + 1, j + 1, k), u), v),
    L(L(hash3(i, j, k + 1), hash3(i + 1, j, k + 1), u), L(hash3(i, j + 1, k + 1), hash3(i + 1, j + 1, k + 1), u), v),
    w,
  );
}

/** The cenote's frame and levels (no ground needed). */
function cenoteFrame(f, { h, sea, W, D }) {
  const up = (y) => Math.ceil(y / h - 1e-6) * h;
  const dn = (y) => Math.floor(y / h + 1e-6) * h;
  const C = [f.at[0], f.at[1]];
  const R = f.radius;
  const rimY = up(sea + f.rim);
  const floorY = dn(sea - f.depth);
  const roofY = dn(sea - CENOTE.roof);
  const th = (f.heading * Math.PI) / 180;
  const u = [Math.cos(th), Math.sin(th)]; // the passage's way, out to the sea
  const v = [-u[1], u[0]];
  const hw = CENOTE.width / 2;
  const frame = (x, z) => {
    const dx = x - C[0], dz = z - C[1];
    return [dx * u[0] + dz * u[1], dx * v[0] + dz * v[1]];
  };
  const at = (a, b) => [C[0] + u[0] * a + v[0] * b, C[1] + u[1] * a + v[1] * b];
  const inBox = (x, z) => Math.abs(x) < W && Math.abs(z) < D;
  // the table round the shaft: level limestone (as far out as the stair's head), the island's own ground blended in beyond it
  const flat = R + Math.max(CENOTE.tableMin, rimY - sea + CENOTE.tableOver);
  const table = (x, z, y) => {
    const d = Math.hypot(x - C[0], z - C[1]);
    if (d >= flat + CENOTE.tableBlend) return y;
    return rimY + (y - rimY) * smooth((d - flat) / CENOTE.tableBlend);
  };
  return { up, dn, C, R, rimY, floorY, roofY, u, v, hw, frame, at, inBox, table };
}

export function cenoteStamp(f, { h, sea, W, D, ground }) {
  const G = cenoteFrame(f, { h, sea, W, D });
  const { C, R, roofY, at, inBox, table } = G;
  // where the island's flank (with the table) goes under the sea along the passage's way: its roof ends there
  let sExit = R + 4;
  for (let s = R + 2; s < CENOTE.exitSearch; s += 0.25) {
    const [x, z] = at(s, 0);
    if (!inBox(x, z)) break;
    sExit = s;
    if (table(x, z, ground(x, z)) < roofY + CENOTE.exitClear) break;
  }
  const K = cenoteCarves(f, { h, sea, W, D, exit: sExit }, G);
  const { floorY, rimY, frame, hw, off, stairY } = K;
  const shape = (x, z, y0) => {
    let y = table(x, z, y0);
    const d = Math.hypot(x - C[0], z - C[1]);
    const [a, b] = frame(x, z);
    const st = stairY(a, b);
    if (d < R) y = floorY;
    if (st != null && (d < R || st < y)) y = st;
    // the passage where the rock over it would be thin, and on out to sea: an open cut down to its floor
    if (a > R - 0.5) {
      const dp = Math.abs(b - off(a));
      if (dp < hw + 3 && y < roofY + CENOTE.exitClear) y = Math.min(y, floorY + Math.max(0, dp - hw) * CENOTE.cutSlope);
    }
    return y;
  };
  const solid = (x, z) => {
    const d = Math.hypot(x - C[0], z - C[1]);
    if (d < R + CENOTE.under + CENOTE.wall) return true;
    const [a, b] = frame(x, z);
    return a > 0 && a < sExit + 3 && Math.abs(b - off(a)) < hw + CENOTE.wall;
  };
  const rock = (x, z) => {
    const d = Math.hypot(x - C[0], z - C[1]);
    if (d < R + 1.8 + 0.5 * noise3(x * 0.7, 0, z * 0.7)) return true;
    const [a, b] = frame(x, z);
    if (stairY(a, b) != null || (Math.abs(b) < CENOTE.stair / 2 + 0.5 && a < 0 && a > -(R + f.rim + 1))) return true;
    return a > R && Math.abs(b - off(a)) < hw + 2 && table(x, z, ground(x, z)) < sea + 0.6;
  };
  return { shape, solid, rock, prims: K.prims, record: K.record, exit: sExit };
}

/** The carves and the record from the feature and its exit (sExit: cenoteStamp works it out from the ground). */
export function cenoteCarves(f, { h, sea, W, D, exit: sExit }, G = cenoteFrame(f, { h, sea, W, D })) {
  const { up, C, R, rimY, floorY, roofY, u, v, hw, frame, at, inBox } = G;
  // the dog-leg: the passage's middle `cenoteBend` m aside of the straight line
  const bend = f.bend ?? 3;
  const off = (a) => (a <= R || a >= sExit ? 0 : bend * Math.sin((Math.PI * (a - R)) / (sExit - R)));
  // the stair: opposite the passage, from the rim down into the water (steps a voxel high)
  const stairLow = sea - CENOTE.stairLow;
  const stairY = (a, b) => {
    if (Math.abs(b) > CENOTE.stair / 2 || a > -(R - 2.25)) return null;
    const y = up(sea + 0.25 + (-a - R));
    return y >= rimY ? null : Math.max(floorY, y);
  };
  // the shaft's radius at a height and a bearing: the lip, the bell under it, the rock's roughness
  const shaftR = (y, x, z) => {
    const [a, b] = frame(x, z);
    const inStair = a < 0 && Math.abs(b) < CENOTE.stair / 2 + 0.75;
    const bell = inStair ? 0 : CENOTE.under * smooth((rimY - CENOTE.lip - y) / 2);
    const ang = Math.atan2(z - C[1], x - C[0]);
    const n = noise3(Math.cos(ang) * 2.2 + 7, y * 0.55, Math.sin(ang) * 2.2 + 3) - 0.5;
    return R + bell + n * 0.5 * Math.min(1, (rimY - y) / 1.5 + 0.25);
  };
  const prims = [
    {
      shape: 'custom',
      mode: 'carve',
      bounds: [[C[0] - R - 2.5, floorY, C[1] - R - 2.5], [C[0] + R + 2.5, rimY + 1, C[1] + R + 2.5]],
      test: (x, y, z) => {
        if (y < floorY) return false;
        const [a, b] = frame(x, z);
        const st = stairY(a, b);
        if (st != null && y < st) return false;
        return Math.hypot(x - C[0], z - C[1]) < shaftR(y, x, z);
      },
    },
  ];
  // the passage: an arched cave, rough, a little wider and narrower along its way
  {
    const pts = [];
    for (let s = R - 1.5; s <= sExit + 3.01; s += 0.5) pts.push(at(s, off(s)));
    const xs = pts.map((q) => q[0]), zs = pts.map((q) => q[1]);
    prims.push({
      shape: 'custom',
      mode: 'carve',
      bounds: [[Math.min(...xs) - hw - 1, floorY, Math.min(...zs) - hw - 1], [Math.max(...xs) + hw + 1, roofY, Math.max(...zs) + hw + 1]],
      test: (x, y, z) => {
        if (y < floorY || y > roofY) return false;
        const [a, b] = frame(x, z);
        if (a < R - 1.5 || a > sExit + 3) return false;
        const wide = hw * (0.85 + 0.35 * noise3(a * 0.45, 1.5, 0.5));
        const q = Math.abs(b - off(a)) / wide;
        if (q >= 1) return false;
        return y < roofY - 0.9 * q * q - 0.35 * noise3(x * 0.8, 4.2, z * 0.8) * q;
      },
    });
  }
  // its middle line, from the pool's middle out past the exit: what a diver follows (sim/cenote.js)
  const yMid = (floorY + roofY) / 2;
  const path = [];
  for (let s = 0; s <= sExit + 6.01; s += 1) {
    const [x, z] = at(s, off(s));
    if (!inBox(x, z)) break;
    path.push([x, yMid, z]);
  }
  const P = (q, y) => [q[0], y, q[1]];
  const rise = rimY - (sea + 0.25);
  const record = {
    c: P(C, sea),
    r: R,
    rBelow: R + CENOTE.under,
    rim: rimY,
    floor: floorY,
    roof: roofY,
    sea,
    width: CENOTE.width,
    dir: [u[0], 0, u[1]],
    path,
    mouth: P(at(R + CENOTE.under, off(R + CENOTE.under)), yMid), // where the passage leaves the pool
    middle: P(at((R + sExit) / 2, off((R + sExit) / 2)), yMid), // its darkest place
    exit: P(at(sExit, 0), yMid), // where its roof ends, under the sea
    length: sExit - R,
    // the rim where one jumps from (beside the passage's way: the pool's middle before him), and where he lands
    jump: P(at(0, R + 0.45), rimY),
    stairTop: P(at(-(R + rise + 0.6), 0), rimY),
    stairFoot: P(at(-(R - 0.5), 0), sea - 0.25),
    stairLow: P(at(-(R - 2), 0), stairLow),
    seed: f.seed ?? 1,
  };
  return { prims, record, floorY, rimY, frame, hw, off, stairY };
}
