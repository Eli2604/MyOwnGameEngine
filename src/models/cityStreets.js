import { cityLayout, ROADS } from '../city/layout.js';

/**
 * The streets of a city (src/city/cityPlace.js lays one in its place): from its layout
 * (src/city/layout.js, by its seed and size) the city's level: one layer of voxels over the whole
 * place on the world's ground (objects cannot change the ground layer itself), lawn in the blocks,
 * and in it, at that one level (a car never meets a step: kerbs are a surface, not a step), the
 * road surfaces of its avenues and streets, their pavements, the lane markings and the zebra
 * crossings over the avenues at the junctions (on a grid fine enough to show them), street
 * lights along the pavements, the car parks with their bays, the park's lawn and paths.
 *
 * Its frame is the city place's own: the object stands at the middle of the place (x = w/2,
 * z = d/2) and draws everything at the layout's coordinates (metres from the place's corner),
 * allowing for its origin being put on a voxel's middle.
 */
const memo = new Map();
export function layoutOf(seed, w, d) {
  const k = `${seed}:${w}:${d}`;
  if (!memo.has(k)) {
    if (memo.size > 8) memo.clear();
    memo.set(k, cityLayout({ seed, size: [w, d] }));
  }
  return memo.get(k);
}

export default {
  label: 'City streets (roads, pavements, lights, car parks)',
  params: {
    seed: { value: 1, min: 1, max: 9999, step: 1, label: 'City seed' },
    width: { value: 400, min: 100, max: 1000, step: 10, label: 'City width X (m)' },
    depth: { value: 400, min: 100, max: 1000, step: 10, label: 'City depth Z (m)' },
    lights: { value: true, label: 'Street lights' },
  },
  build(p, { h }) {
    const L = layoutOf(p.seed, p.width, p.depth);
    // (the origin went to a voxel's middle: the layout's coordinates from the place's corner)
    const ox = (Math.floor(p.width / 2 / h) + 0.5) * h, oz = (Math.floor(p.depth / 2 / h) + 0.5) * h;
    const prims = [];
    const fine = h <= 0.5;
    const G = (x0, z0, x1, z1, o) => prims.push({ shape: 'box', min: [Math.min(x0, x1) - ox, 0, Math.min(z0, z1) - oz], max: [Math.max(x0, x1) - ox, h, Math.max(z0, z1) - oz], anchored: true, ...o });
    // the level of the whole city: lawn and soil in the blocks (paved over where it is a road, a car park, a building)
    G(0, 0, p.width, p.depth, { material: 'soil', color: [0.36, 0.42, 0.26], variation: 0.12 });
    const asphalt = { material: 'concrete', color: [0.2, 0.2, 0.22], variation: 0.03 };
    const pave = { material: 'concrete', color: [0.6, 0.58, 0.55], variation: 0.05 };
    const white = { material: 'concrete', color: [0.92, 0.92, 0.88] };
    const N = L.roads.nodes;
    // the pavements first, the carriageways over them (so the junctions are road)
    for (const pass of ['pave', 'road', 'marks']) {
      for (const e of L.roads.edges) {
        const K = ROADS[e.kind];
        const [ax, az] = N[e.a].p, [bx, bz] = N[e.b].p;
        const alongX = Math.abs(bz - az) < 1e-6;
        const hw = K.width / 2, pw = K.pavement;
        const ext = pass === 'road' ? hw : hw + pw;
        if (alongX) {
          const x0 = Math.min(ax, bx), x1 = Math.max(ax, bx);
          if (pass === 'pave') G(x0, az - hw - pw, x1, az + hw + pw, pave);
          if (pass === 'road') G(x0 - (x0 > 0 ? ext : 0), az - hw, x1 + ext, az + hw, asphalt);
          if (pass === 'marks' && fine) marks(G, white, x0 + hw + pw, x1 - hw - pw, az, e.kind, true);
        } else {
          const z0 = Math.min(az, bz), z1 = Math.max(az, bz);
          if (pass === 'pave') G(ax - hw - pw, z0, ax + hw + pw, z1, pave);
          if (pass === 'road') G(ax - hw, z0 - ext, ax + hw, z1 + ext, asphalt);
          if (pass === 'marks' && fine) marks(G, white, z0 + hw + pw, z1 - hw - pw, ax, e.kind, false);
        }
      }
    }
    // zebra crossings over the avenues, at each end of a block's side
    if (fine)
      for (const e of L.roads.edges) {
        if (e.kind !== 'avenue') continue;
        const [ax, az] = N[e.a].p, [bx, bz] = N[e.b].p;
        const alongX = Math.abs(bz - az) < 1e-6;
        const hw = e.width / 2;
        for (const [x, z, s] of [[ax, az, 1], [bx, bz, -1]]) {
          if (x <= 0) continue;
          const at = (alongX ? x : z) + s * 12;
          for (let k = -hw + 0.5; k < hw - 0.5; k += 1.0) {
            if (alongX) G(at - 1.5, z + k, at + 1.5, z + k + 0.5, white);
            else G(x + k, at - 1.5, x + k + 0.5, at + 1.5, white);
          }
        }
      }
    // the car parks: their surface, the bays' lines
    for (const pk of L.parking) {
      const [x0, z0, x1, z1] = pk.rect;
      G(x0, z0, x1, z1, asphalt);
      if (fine) for (const s of pk.spaces) G(s.p[0] - 1.25, s.p[1] - 2.5, s.p[0] - 1.15, s.p[1] + 2.5, white);
    }
    // the park: a lawn, paths across it
    for (const pk of L.parks) {
      const xs = pk.poly.map((q) => q[0]), zs = pk.poly.map((q) => q[1]);
      const [x0, x1, z0, z1] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)];
      G(x0, z0, x1, z1, { material: 'grass', color: [0.3, 0.5, 0.22], variation: 0.1 });
      const mx = (x0 + x1) / 2, mz = (z0 + z1) / 2;
      G(x0, mz - 1.5, x1, mz + 1.5, { material: 'quarrySand', color: [0.75, 0.68, 0.55] });
      G(mx - 1.5, z0, mx + 1.5, z1, { material: 'quarrySand', color: [0.75, 0.68, 0.55] });
    }
    // street lights along the pavements (one side, every ~30 m)
    if (p.lights)
      for (const e of L.roads.edges) {
        const [ax, az] = N[e.a].p, [bx, bz] = N[e.b].p;
        const alongX = Math.abs(bz - az) < 1e-6;
        const off = e.width / 2 + 0.6;
        const len = Math.hypot(bx - ax, bz - az);
        const n = Math.floor(len / 30);
        for (let k = 1; k < n; k++) {
          const t = k / n;
          const x = ax + (bx - ax) * t + (alongX ? 0 : off), z = az + (bz - az) * t + (alongX ? off : 0);
          const lx = x - ox, lz = z - oz;
          const dx = alongX ? 0 : -1.2, dz = alongX ? -1.2 : 0;
          prims.push(
            { shape: 'cylinder', a: [lx, h, lz], b: [lx, 6 + h, lz], r: 0.08, material: 'steel', color: [0.3, 0.32, 0.33], anchored: true },
            { shape: 'cylinder', a: [lx, 6 + h, lz], b: [lx + dx, 6 + h, lz + dz], r: 0.05, material: 'steel', color: [0.3, 0.32, 0.33], anchored: true },
            { shape: 'box', min: [lx + dx - 0.25, 5.8 + h, lz + dz - 0.15], max: [lx + dx + 0.25, 5.95 + h, lz + dz + 0.15], material: 'glass', color: [0.95, 0.92, 0.75], density: 0.2, anchored: true },
          );
        }
      }
    return { prims };
  },
};

/** Lane markings of a road from a to b at c across: a dashed centre line (a street), a double one (an avenue). */
function marks(G, white, a, b, c, kind, alongX) {
  if (b <= a) return;
  const lines = kind === 'avenue' ? [-0.2, 0.2] : [0];
  for (const o of lines)
    for (let s = a; s < b; s += kind === 'avenue' ? b - a : 4) {
      const e = kind === 'avenue' ? b : Math.min(b, s + 2);
      if (alongX) G(s, c + o - 0.06, e, c + o + 0.06, white);
      else G(c + o - 0.06, s, c + o + 0.06, e, white);
    }
}
