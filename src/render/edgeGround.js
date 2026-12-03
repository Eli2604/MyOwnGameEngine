import { LIVE } from './quality.js';
import { MATERIALS } from '../sim/materials.js';
import { pbrOfMaterial, material } from './pbr.js';
import { SNOW_COVER } from './archipelago.js';

/**
 * The land round a scene's box (render/view.js `ground`): the scene's own ground carried on past
 * its edge, at its height and in its material, fading into the haze towards the horizon (where it
 * was a flat brown plane under the box's edge: a band of a different ground at a step under the
 * grass, a hard line against the sky).
 *
 * edgeGround(world) -> { y (m: the ground's surface along the box's edge), layer (render/pbr.js),
 *   snow (m: the snow lying along the edge as the scene starts, sim/snow.js) }
 *   or null (no ground along its edge: a sea, a ship, a room, a box with nothing at its sides).
 * Snow lying in the scene lies on the land round it too: the edge's material whitens with the
 *   scene's snow cover as it is now (render/archipelago.js SNOW_COVER, from render/snow.js: it
 *   melts off out there as it melts in the scene), the plane raised by its depth (no step at the
 *   box's edge). EDGE_SNOW: the colour and how it settles (the shader's: for the tests).
 * (a scene's view.edge names another: grass round a range of beaten earth; render/view.js edgeLayer)
 * edgeMaterial(layer) -> the material library's material for it (cached), fading by distance to
 *   the fog's colour between uEdgeFade.x and .y metres (view-space depth; set per scene).
 */
export function edgeGround(world) {
  const { nx, ny, nz, mat } = world;
  if (!nx || !nz || !mat) return null;
  const step = Math.max(1, Math.round(Math.max(nx, nz) / 64));
  const tops = [];
  const count = new Map();
  let samples = 0;
  const probe = (x, z) => {
    samples++;
    for (let y = ny - 1; y >= 0; y--) {
      const m = mat[x + nx * (y + ny * z)];
      if (!m) continue;
      const M = MATERIALS[m];
      if (!M || M.fluidity >= 0.95) return; // (water at the edge: not a ground)
      tops.push(y);
      const layer = pbrOfMaterial(M.name);
      count.set(layer, (count.get(layer) ?? 0) + 1);
      return;
    }
  };
  for (let x = 0; x < nx; x += step) {
    probe(x, 0);
    probe(x, nz - 1);
  }
  for (let z = step; z < nz - 1; z += step) {
    probe(0, z);
    probe(nx - 1, z);
  }
  if (tops.length < samples * 0.6) return null;
  tops.sort((a, b) => a - b);
  // (the most common top along the edge: the ground's level, not a wall's top that reaches it)
  const yTop = tops[Math.floor(tops.length * 0.35)];
  let layer = 'soil';
  let best = 0;
  for (const [k, n] of count)
    if (n > best) {
      best = n;
      layer = k;
    }
  if (!GROUNDS.has(layer)) layer = layer === 'concrete' || layer === 'asphalt' || layer === 'paving' ? 'gravel' : 'soil';
  return { y: (yTop + 1) * world.h, layer, snow: edgeSnow(world) };
}

/** The mean depth (m) of the snow lying along the box's edge (0: none). */
export function edgeSnow(world) {
  const S = world.snow;
  if (!S?.depth?.length) return 0;
  let sum = 0, n = 0;
  const take = (j) => {
    if (!S.cover[j]) return;
    sum += S.depth[j];
    n++;
  };
  for (let x = 0; x < S.sx; x++) take(x), take(x + S.sx * (S.sz - 1));
  for (let z = 1; z < S.sz - 1; z++) take(S.sx * z), take(S.sx - 1 + S.sx * z);
  return n ? sum / n : 0;
}

/** The snow over the land round a scene: its colour (linear), its roughness; how much of the ground it hides for a cover (0..1) and a hollow's depth (0..1: the ground's height, render/pbr.js pbr.h). */
export const EDGE_SNOW = {
  color: [0.9, 0.92, 0.96],
  roughness: 0.78,
  amount: (cover, h = 0.5) => {
    const e = Math.max(0, Math.min(1, cover * 1.25 - 0.3 * (1 - h)));
    const t = Math.min(1, e / 0.35);
    return t * t * (3 - 2 * t);
  },
};

/** The layers a land round a scene can be (anything else: earth, or gravel round a paved yard). */
const GROUNDS = new Set(['soil', 'grass', 'sand', 'gravel', 'rock', 'moss', 'leafLitter', 'needleLitter', 'snow']);

const mats = new Map();
export function edgeMaterial(layer) {
  if (mats.has(layer)) return mats.get(layer);
  const m = material(layer, { scale: 1 });
  m.polygonOffset = true;
  m.polygonOffsetFactor = 2;
  m.polygonOffsetUnits = 4;
  // (the library's compile assigns its uniforms, this one with them)
  m.userData.pbrUniforms.uEdgeFade = { value: [200, 1200] };
  // (the scene's snow cover, live: the land round it under the same snow)
  m.userData.pbrUniforms.uEdgeSnow = SNOW_COVER.uSnowCover;
  const base = m.onBeforeCompile;
  const C = EDGE_SNOW.color.map((v) => v.toFixed(3)).join(', ');
  m.onBeforeCompile = function (sh, r) {
    base.call(this, sh, r);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec2 uEdgeFade;\nuniform float uEdgeSnow;')
      .replace(
        '#include <lights_physical_fragment>',
        `{
  // snow over the ground: in its hollows first, all of it as the cover is whole; bright, a little
  // blue, matt, its surface smoother than the ground under it (EDGE_SNOW)
  float eN = fract(sin(dot(floor(vPbrP.xz * 3.0), vec2(12.9898, 78.233))) * 43758.5453);
  float eSnow = smoothstep(0.0, 0.35, clamp(uEdgeSnow * 1.25 - 0.3 * (1.0 - pbr.h) - 0.08 * eN, 0.0, 1.0));
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(${C}) * (0.95 + 0.05 * eN), eSnow);
  roughnessFactor = mix(roughnessFactor, ${EDGE_SNOW.roughness.toFixed(2)}, eSnow);
  metalnessFactor = mix(metalnessFactor, 0.0, eSnow);
  normal = normalize(mix(normal, nonPerturbedNormal, eSnow * 0.85));
}
#include <lights_physical_fragment>`,
      )
      .replace(
        '#include <fog_fragment>',
        `#include <fog_fragment>
        #ifdef USE_FOG
        gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, smoothstep(uEdgeFade.x, uEdgeFade.y, vFogDepth));
        #endif`,
      );
  };
  m.customProgramCacheKey = () => 'pbr|world|false|edgeGround|snow';
  mats.set(layer, m);
  return m;
}

/** The fade's distances (m) for a scene of this diagonal: from twice its size to the plane's edge. */
export function setEdgeFade(m, diag) {
  m.userData.pbrUniforms.uEdgeFade.value = [Math.max(60, diag * 1.5), Math.max(400, diag * 10) * LIVE.viewReach];
}

/** The distances (m) out from a side the shore's skirt has its rows at (the last ones in the haze). */
export const SKIRT_ROWS = [0, 1, 3, 7, 15, 30, 60, 120, 240, 480, 960];

/**
 * A shore's land carried on past the box (a beach, its dunes: the sea on one side, land on the
 * others; render/view.js `skirt`): where the edge ground's one level cannot stand for it, each side
 * that is mostly land above the sea gets its own cross-section carried straight out (the dunes
 * and the strand run on along the coast), smoothing out and rolling a little the further it goes,
 * into the haze. The sea's side is left to the ocean (its floor falls away there). The sides along
 * x run on past the corners, so no notch shows there.
 *
 * shoreSkirt(world) -> { pos: [x, y, z, ...], idx: [...], layer, sides: [x0, x1, z0, z1] (1: that side carried
 * on: the sea's depth and its shore go on with it there, render/ocean.js uSkirt) } in the world's frame, or null
 * (no sea, a ship's box at sea, the open sea, or no side of land).
 */
export function shoreSkirt(world) {
  const { nx, ny, nz, mat, h } = world;
  const sea = world.sea;
  if (!sea || sea.deep || !nx || !nz || !mat) return null;
  if (sea.box && sea.box[2] - sea.box[0] > 0.01) return null;
  const level = sea.level ?? 0;
  // (the tide's reach: the mean level, half the spring range either side; the sand's band up to a
  // little over its high water)
  const mean = sea.level0 ?? level, half = Math.max(0, sea.tideRange ?? 0) / 2;
  const low = Math.min(level, mean - half), high = Math.max(level, mean + half);
  const W = nx * h, D = nz * h;
  // the column's top (m) at (x, z): its highest solid that is not a liquid; null: none
  const top = (x, z) => {
    for (let y = ny - 1; y >= 0; y--) {
      const m = mat[x + nx * (y + ny * z)];
      if (!m) continue;
      const M = MATERIALS[m];
      if (!M || M.fluidity >= 0.5) continue;
      return { y: (y + 1) * h, layer: pbrOfMaterial(M.name) };
    }
    return null;
  };
  const sides = [
    { n: nz, at: (k) => [0, k], out: [-1, 0], along: [0, 1], o: [0, 0], len: D, run: true },
    { n: nz, at: (k) => [nx - 1, k], out: [1, 0], along: [0, 1], o: [W, 0], len: D, run: true },
    { n: nx, at: (k) => [k, 0], out: [0, -1], along: [1, 0], o: [0, 0], len: W, run: false },
    { n: nx, at: (k) => [k, nz - 1], out: [0, 1], along: [1, 0], o: [0, D], len: W, run: false },
  ];
  const pos = [], land = [], sand = [];
  const count = new Map();
  const hash = (a, b) => {
    const s = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453;
    return s - Math.floor(s);
  };
  const vnoise = (a, b) => {
    const ia = Math.floor(a), ib = Math.floor(b), fa = a - ia, fb = b - ib;
    const ua = fa * fa * (3 - 2 * fa), ub = fb * fb * (3 - 2 * fb);
    const p = hash(ia, ib), q = hash(ia + 1, ib), r = hash(ia, ib + 1), t = hash(ia + 1, ib + 1);
    return p + (q - p) * ua + (r - p) * ub + (p - q - r + t) * ua * ub;
  };
  const carried = [0, 0, 0, 0];
  for (const [si, S] of sides.entries()) {
    const prof = [];
    let dry = 0;
    for (let k = 0; k < S.n; k++) {
      const [x, z] = S.at(k);
      const t = top(x, z);
      prof.push(t ? t.y : null);
      if (t && t.y > level - 0.05) {
        dry++;
        count.set(t.layer, (count.get(t.layer) ?? 0) + 1);
      }
    }
    if (dry < S.n * 0.3) continue;
    carried[si] = 1;
    // (gaps (water, nothing) filled from their neighbours; then smoothed a little and, wider, a lot)
    let last = prof.find((v) => v != null) ?? level - 1;
    for (let k = 0; k < S.n; k++) prof[k] = prof[k] ?? last, (last = prof[k]);
    const smooth = (r) => prof.map((_, k) => {
      let s = 0, c = 0;
      for (let j = Math.max(0, k - r); j <= Math.min(S.n - 1, k + r); j++) (s += prof[j]), c++;
      return s / c;
    });
    const near = smooth(1), far = smooth(Math.max(2, Math.round(6 / h)));
    // the points along it: every column (a step of ~0.5 m at most), past the corners for the sides along z
    const along = [];
    const step = Math.max(1, Math.round(0.5 / h));
    if (S.run) for (const d of SKIRT_ROWS.slice(1).reverse()) along.push(-d);
    for (let k = 0; k < S.n; k += step) along.push((k + 0.5) * h);
    along.push(S.len);
    if (S.run) for (const d of SKIRT_ROWS.slice(1)) along.push(S.len + d);
    const base = pos.length / 3;
    for (const a of along) {
      const k = Math.max(0, Math.min(S.n - 1, Math.floor(a / h)));
      for (const d of SKIRT_ROWS) {
        const f = Math.min(1, d / 40);
        // (a gentle roll along the coast and out from it, growing with the distance)
        const roll = (vnoise(a / 37, d / 53) - 0.5) * Math.min(1.2, d * 0.012);
        const b = near[k] + (far[k] - near[k]) * f;
        let y = b + roll - 0.03;
        // the sea's floor stays under the sea (no roll lifting it out as a meadow), and past the
        // corner on the sea's end it falls away as the ocean's floor does (it ran on at the
        // shore's height to the horizon: the sea a canal between meadows at low tide)
        if (b < high + 0.3) y = Math.min(y, b - 0.03);
        const over = a < 0 ? -a : a > S.len ? a - S.len : 0;
        if (over > 0 && b < high + 0.3) y = Math.min(y, b - 0.03 - 0.06 * over);
        pos.push(S.o[0] + S.along[0] * a + S.out[0] * d, y, S.o[1] + S.along[1] * a + S.out[1] * d);
      }
    }
    const R = SKIRT_ROWS.length;
    for (let i = 0; i < along.length - 1; i++)
      for (let r = 0; r < R - 1; r++) {
        const p = base + i * R + r, q = p + R;
        // (wound to face up whichever way the side looks)
        // (the normal's y has the sign of along × out's: z·x − x·z)
        const t = S.along[1] * S.out[0] - S.along[0] * S.out[1] > 0 ? [p, q, q + 1, p, q + 1, p + 1] : [p, q + 1, q, p, p + 1, q + 1];
        // (the strand: what lies within the tide's reach and a little over, sand; inland the land's own)
        for (let j = 0; j < 6; j += 3) {
          const top = Math.max(pos[t[j] * 3 + 1], pos[t[j + 1] * 3 + 1], pos[t[j + 2] * 3 + 1]);
          (top < high + 0.9 ? sand : land).push(t[j], t[j + 1], t[j + 2]);
        }
      }
  }
  if (!land.length && !sand.length) return null;
  let layer = 'sand', best = 0;
  for (const [k, n] of count) if (n > best) (best = n), (layer = k);
  if (!GROUNDS.has(layer)) layer = 'sand';
  // idx: the land's triangles, then the strand's (groups: each with its layer; one when the land is sand)
  const idx = land.concat(sand);
  const groups = layer === 'sand' ? [{ start: 0, count: idx.length, layer }] : [{ start: 0, count: land.length, layer }, { start: land.length, count: sand.length, layer: 'sand' }].filter((g) => g.count);
  return { pos, idx, layer, groups, sides: carried };
}

/**
 * The land round the box as a ring (render/view.js `ground` with an edge): a square `half` metres
 * out from the box's middle each way, the box's own footprint (sx × sz m) left open. Inside the box
 * the scene draws its own ground; a plane through it (as it was) lay over whatever is lower than
 * the edge: a gully, a pit, a road under the snow's level once the plane was raised by the snow
 * along the edge (the winter pass: its whole road and bridge deck drawn as the land round it).
 * -> { pos: [x, y, z, ...] (y 0, about the box's middle), idx: [...] } (8 triangles).
 */
export function edgeRing(sx, sz, half) {
  const a = sx / 2, b = sz / 2, H = Math.max(half, a + 1, b + 1);
  // outer 0..3, inner 4..7 (corners in the same order)
  const pos = [-H, 0, -H, H, 0, -H, H, 0, H, -H, 0, H, -a, 0, -b, a, 0, -b, a, 0, b, -a, 0, b];
  const idx = [];
  // (each side: outer k, k+1 and inner k, k+1; counter-clockwise seen from above: faces up)
  for (let k = 0; k < 4; k++) {
    const k1 = (k + 1) % 4;
    idx.push(k, 4 + k, k1, k1, 4 + k, 4 + k1);
  }
  return { pos, idx };
}
