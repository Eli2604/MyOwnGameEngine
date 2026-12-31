/**
 * Areas with a character (PLAN3 CW, the Terrain editor): a terrain area (world/gen/terrain/terrain.js) can be
 * more than a height and a surface. Its `character`:
 *
 *  - volcanic: hot ground. A heat field over the area (its `heat`, °C, the hottest it gets, in
 *    patches: value noise, falling off to its edge with its slope): where it is hotter than ~1050 °C
 *    the ground sinks into a pool of lava (molten basalt, as the archipelago's volcano pours: it
 *    glows, flows and sets alight what it touches, held molten here), over ~250 °C bare basalt,
 *    cooler ash and cinders and black sand; steam vents (fumaroles, `vents` per 100 m²) where it is
 *    hot enough. The sim holds the ground at its heat and the vents breathe heat and steam into the
 *    air (sim/geothermal.js); no volcano object is needed.
 *  - eternalSnow: a snow line (`snowLine`, m above the base ground, a little ragged): above it snow
 *    lies (`snow` m deep) and never melts below that depth (sim/snow.js: the column's keep), and
 *    `glacier` m higher still the ground is glacier ice under it.
 *  - boulders: a boulder field: `boulders` per 100 m², `boulderSize` (m) the typical one and
 *    `boulderSpread` how much they vary (0 all alike .. 1 pebbles to giants: a heavy tail of big ones).
 *
 * The characters are applied after the areas and the brushes (they read the ground's final
 * height: the snow line), only where no brush painted a surface. The surfaces of the new grounds
 * are in world/gen/terrain/terrain.js SURFACES (white and black sand, pebbles, desert with its dunes, beaches,
 * sea grass, kelp, coral, seaweed, hot springs, glacier, hot ground).
 */

import { reefCell, REEF_DEFAULTS } from './reef.js';
import { duneField } from './dunes.js';
import { DUNE_DEFAULTS, DUNE_SURFACES, duneFieldOptions } from './dunePaint.js';

export const CHARACTERS = ['none', 'volcanic', 'eternalSnow', 'boulders', 'reef', 'dune', 'snow', 'avalanche', 'snowAvalanche', 'lava', 'lavaStream', 'lavaRiver'];

/** The character fields of an area: defaults and how the editor shows them. */
export const CHARACTER_PARAMS = {
  character: { value: 'none', options: { 'None': 'none', 'Volcanic (hot ground, steam, lava where hot enough)': 'volcanic', 'Eternal snow (a snow line, glaciers)': 'eternalSnow', 'Boulder field': 'boulders', 'Reef (under water only: its bed, crest, slope, coral, sea grass, kelp and its sea life)': 'reef', 'Dunes (rows shaped by the wind: a blow-out, paths, marram grass, of sand or another material)': 'dune', 'Snow (a snow-covered area, with an avalanche / lawine potential)': 'snow', 'Avalanche (snow-covered, with a lawine potential)': 'avalanche', 'Lava stream (a stream of molten lava)': 'lava', 'Lava stream (flowing lava)': 'lavaStream' }, label: 'Character' },
  // dunes (world/gen/terrain/dunePaint.js, the Dunes scene's dunes): rows across the wind (along the area's width; the wind blows across its depth), their height, a blow-out, paths, marram, the material
  duneRows: { value: DUNE_DEFAULTS.rows, min: 1, max: 6, step: 1, label: 'Dunes: rows across the wind' },
  duneHeight: { value: DUNE_DEFAULTS.height, min: 0.2, max: 6, step: 0.1, label: 'Dunes: height (m)' },
  duneBlowout: { value: DUNE_DEFAULTS.blowout, label: 'Dunes: a blow-out through the first row' },
  dunePaths: { value: DUNE_DEFAULTS.paths, min: 0, max: 4, step: 1, label: 'Dunes: paths through them' },
  duneMarram: { value: DUNE_DEFAULTS.marram, min: 0, max: 1, step: 0.05, label: 'Dunes: marram grass (share)' },
  duneSurface: { value: DUNE_DEFAULTS.surface, options: DUNE_SURFACES, label: 'Dunes: their material' },
  // a reef (PLAN3 HG, world/gen/terrain/reef.js): only where there is water over the ground
  reefDepth: { value: REEF_DEFAULTS.depth, min: 0.6, max: 10, step: 0.1, label: 'Reef: its flat under the water (m)' },
  reefCrest: { value: REEF_DEFAULTS.crest, min: 0, max: 4, step: 0.05, label: 'Reef: its crest along the seaward edge (m)' },
  reefLife: { value: REEF_DEFAULTS.life, min: 0, max: 3, step: 0.1, label: 'Reef: its sea life (× a reef’s; 0: none)' },
  heat: { value: 400, min: 40, max: 1250, step: 10, label: 'Volcanic: hottest ground (°C; ≥ 1050 lava)' },
  vents: { value: 2, min: 0, max: 20, step: 0.25, label: 'Volcanic: steam vents per 100 m²' },
  snowLine: { value: 3, min: -5, max: 30, step: 0.1, label: 'Eternal snow: snow line (m above the base)' },
  glacier: { value: 2, min: 0, max: 20, step: 0.1, label: 'Eternal snow: glacier ice this far over the line (m)' },
  boulders: { value: 8, min: 0, max: 60, step: 0.5, label: 'Boulders per 100 m²' },
  boulderSize: { value: 1.2, min: 0.2, max: 5, step: 0.05, label: 'Boulder size (m, typical)' },
  boulderSpread: { value: 0.6, min: 0, max: 1, step: 0.05, label: 'Boulder sizes varied (0 alike .. 1 widely)' },
  // snow-covered areas with an avalanche (lawine) potential (0: stable, 1: ready to slide)
  avalanche: { value: 0.5, min: 0, max: 1, step: 0.05, label: 'Snow: avalanche (lawine) potential (0..1)' },
  avalanchePotential: { value: 0.5, min: 0, max: 1, step: 0.05, label: 'Snow: avalanche (lawine) potential (0..1)' },
  lawine: { value: 0.5, min: 0, max: 1, step: 0.05, label: 'Snow: avalanche (lawine) potential (0..1)' },
  lawinePotential: { value: 0.5, min: 0, max: 1, step: 0.05, label: 'Snow: avalanche (lawine) potential (0..1)' },
  // lava streams (a channel of molten lava)
  lavaFlow: { value: 8, min: 0.05, max: 1000, step: 0.5, label: 'Lava stream: flow (m³/s)' },
  lavaWidth: { value: 4, min: 0.5, max: 60, step: 0.5, label: 'Lava stream: width (m)' },
  lavaDepth: { value: 0.8, min: 0.2, max: 6, step: 0.1, label: 'Lava stream: depth (m)' },
  // the dunes of a desert surface, a beach's fall to its waterline
  dunes: { value: 1.2, min: 0, max: 8, step: 0.1, label: 'Desert: dune height (m)' },
  duneDir: { value: 0, min: 0, max: 360, step: 5, label: 'Desert: the wind that built them (towards, °)' },
  beachDrop: { value: 1.2, min: 0, max: 6, step: 0.05, label: 'Beach: fall to its waterline edge (m, across its depth)' },
};

/** Lava from this heat (°C); bare basalt from BASALT_AT. */
export const LAVA_AT = 1050;
const BASALT_AT = 250;

// value noise (as world/gen/terrain/terrain.js), 0..1
const hash2 = (i, k, s) => {
  let n = (Math.imul(i, 374761393) + Math.imul(k, 668265263) + Math.imul(s, 982451653)) | 0;
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
};
export function vnoise(x, z, s) {
  const i = Math.floor(x), k = Math.floor(z);
  let fx = x - i, fz = z - k;
  fx = fx * fx * (3 - 2 * fx);
  fz = fz * fz * (3 - 2 * fz);
  const a = hash2(i, k, s) + (hash2(i + 1, k, s) - hash2(i, k, s)) * fx;
  const b = hash2(i, k + 1, s) + (hash2(i + 1, k + 1, s) - hash2(i, k + 1, s)) * fx;
  return a + (b - a) * fz;
}
/** A cell's own random number (0..1). */
export const cellHash = (i, k, s) => hash2(i, k, s);

/**
 * The dunes' height (0..1 of their height) at a point: transverse ridges across the wind that
 * built them (dir: towards, degrees), the gentle windward slope and the steep lee face of a
 * barchan's profile, their crests wandering (noise) and their spacing ~12 m.
 */
export function duneProfile(x, z, dir = 0, seed = 1) {
  const r = (dir * Math.PI) / 180;
  const u = x * Math.cos(r) + z * Math.sin(r); // along the wind
  const v = -x * Math.sin(r) + z * Math.cos(r); // across it
  const L = 12;
  const t0 = u / L + (vnoise(v / 9, 0.5, seed) - 0.5) * 1.2;
  const t = t0 - Math.floor(t0); // (0..1 along a dune: windward rise, then the lee)
  const f = t < 0.78 ? t / 0.78 : 1 - (t - 0.78) / 0.22;
  const crest = 0.55 + 0.45 * vnoise(v / 7, u / 23, seed + 3); // (ridges higher in places)
  const s = f * f * (3 - 2 * f);
  return s * crest;
}

/** Steps of temperature a prim is laid at (°C): a hot ground's cells grouped into these. */
export const HEAT_BANDS = [40, 60, 80, 100, 150, 200, 300, 450, 650, 850, 1050, 1180];
/** The band a heat falls in (its temperature, or 0: not hot). */
export function heatBand(T) {
  if (!(T >= HEAT_BANDS[0])) return 0;
  let b = HEAT_BANDS[0];
  for (const t of HEAT_BANDS) if (T >= t) b = t;
  return b;
}

/**
 * The characters of a terrain's areas over its field (after the areas and the brushes): F the field
 * (world/gen/terrain/terrain.js terrainField: ground, surf, fluid, snow, heat, keep, painted, vents), areas
 * resolved, S: { SURFACES, SURFACE_KEYS, areaInside, areaWeight }.
 */
export function applyCharacters(F, p, areas, S) {
  const { nx, nz, hx, hz, h, ground, surf, fluid, snow, heat, keep } = F;
  const base = p.base ?? 1;
  const SK = S.SURFACE_KEYS;
  const id = (k) => SK.indexOf(k);
  const I = { lava: id('lava'), volcanic: id('volcanic'), ash: id('ash'), blackSand: id('blackSand'), snow: id('snow'), glacier: id('glacier') };
  areas.forEach((a, n) => {
    if (!a || a.enabled === false || !a.character || a.character === 'none' || a.character === 'boulders') return;
    const R = S.areaRadius(a) + h;
    const i0 = Math.max(0, Math.floor((a.x - R) / h) + hx), i1 = Math.min(nx - 1, Math.ceil((a.x + R) / h) + hx);
    const k0 = Math.max(0, Math.floor((a.z - R) / h) + hz), k1 = Math.min(nz - 1, Math.ceil((a.z + R) / h) + hz);
    const seed = (p.seed ?? 1) * 131 + n * 17 + 5;
    // (a reef: the cells under water it shaped, its box; its land cells left as they were)
    const reef = a.character === 'reef' ? { wet: 0, land: 0, box: [Infinity, Infinity, -Infinity, -Infinity] } : null;
    for (let k = k0; k <= k1; k++)
      for (let i = i0; i <= i1; i++) {
        const x = (i - hx) * h, z = (k - hz) * h;
        const d = S.areaInside(a, x, z);
        if (d <= 0) continue;
        const c = i + nx * k;
        if (F.painted?.[c]) continue;
        const w = S.areaWeight(a, d);
        if (a.character === 'dune') {
          // (the Dunes scene's dunes: rows across the wind, along the area's width; the wind blows across its depth)
          const [lx, lz] = S.toArea(a, x, z);
          const o = duneFieldOptions({ depth: a.depth, rows: a.duneRows, height: a.duneHeight, blowout: a.duneBlowout, paths: a.dunePaths, seed, half: a.width / 2 });
          const dune = duneField(lz + a.depth / 2, lx, o);
          if (dune.y > 0) ground[c] += dune.y * w;
          const di = a.duneSurface ? SK.indexOf(a.duneSurface) : -1;
          if (di >= 0) {
            surf[c] = di;
            if (F.spec) F.spec[c] = 0;
          }
          continue;
        }
        if (reef) {
          // under water only (its own water, or the terrain's sea): world/gen/terrain/reef.js
          const lv = Number.isFinite(fluid[c]) ? fluid[c] : F.sea ?? -Infinity;
          const r = reefCell({ x, z, g: ground[c], lv, w, depth: a.reefDepth, crest: a.reefCrest, seed });
          if (!r) {
            reef.land++;
            continue;
          }
          ground[c] = r.y;
          if (r.paint) {
            const si = SK.indexOf(r.surface);
            if (si >= 0) surf[c] = si;
          }
          fluid[c] = lv;
          snow[c] = 0;
          heat[c] = 0;
          keep[c] = 0;
          if (F.spec) F.spec[c] = 0;
          reef.wet++;
          const B = reef.box;
          (B[0] = Math.min(B[0], x)), (B[1] = Math.min(B[1], z)), (B[2] = Math.max(B[2], x)), (B[3] = Math.max(B[3], z));
          continue;
        }
        const isSnow = a.character === 'eternalSnow' || a.character === 'snow' || a.character === 'avalanche' || a.character === 'snowAvalanche';
        const isLavaStream = a.character === 'lava' || a.character === 'lavaStream' || a.character === 'lavaRiver';
        if (a.character === 'volcanic') {
          // patches of heat: hot spots ~4 m across in cooler ground, all of it warm
          const patch = Math.min(1, Math.max(0, (vnoise(x / 4, z / 4, seed) - 0.25) * 1.6));
          const T = 20 + (a.heat - 20) * w * (0.15 + 0.85 * patch * patch);
          if (T > heat[c]) heat[c] = T;
          if (T >= LAVA_AT) {
            // a pool of lava: the ground sunk under where it stood, filled to it with molten basalt
            surf[c] = I.lava;
            fluid[c] = ground[c];
            ground[c] = Math.max(0, ground[c] - Math.max(0.3, 2 * h));
          } else {
            surf[c] = T >= BASALT_AT ? I.volcanic : vnoise(x / 2.5, z / 2.5, seed + 9) < 0.45 ? I.blackSand : I.ash;
            fluid[c] = -Infinity;
          }
          snow[c] = 0;
          if (F.spec) F.spec[c] = 0;
        } else if (isSnow) {
          // the snow line, a little ragged (± 40 cm), and the glacier over it
                     const line = base + (a.snowLine ?? 3) + (vnoise(x / 5, z / 5, seed) - 0.5) * 0.8;
          const g = ground[c];
          if (g < line || fluid[c] > g) continue;
                     const glacier = g >= line + (a.glacier ?? 2) && I.glacier >= 0;
          surf[c] = glacier ? I.glacier : I.snow;
          const depth = (a.snow ?? 0.3) * Math.min(1, 0.4 + 0.6 * w);
          snow[c] = depth;
          keep[c] = depth;
                     heat[c] = 0;
           fluid[c] = -Infinity;
           if (F.spec) F.spec[c] = 0;
         } else if (isLavaStream) {
           // a stream of lava: the ground sunk into a channel, filled with molten basalt
           surf[c] = I.lava;
           fluid[c] = Math.max(ground[c], (base ?? 1) + (a.level ?? -0.2));
           ground[c] = Math.max(0, ground[c] - Math.max(0.3, 2 * h));
           heat[c] = Math.max(heat[c], 1180);
           snow[c] = 0;
           keep[c] = 0;
           if (F.spec) F.spec[c] = 0;
         }
       }
    if (reef) {
      // (its life: world/gen/terrain/reef.js reefLife, over the cells it shaped; F.reefs.land: those it could not, on land)
      if (reef.wet) F.reefs?.push({ box: [reef.box[0] - h / 2, reef.box[1] - h / 2, reef.box[2] + h / 2, reef.box[3] + h / 2], area: Math.round(reef.wet * h * h), life: a.reefLife ?? 1, seed: seed % 997, name: a.name });
      if (reef.land && F.reefs) F.reefs.land = (F.reefs.land ?? 0) + reef.land;
    }
    // steam vents (fumaroles) where it is hot enough: on a jittered grid at their density
    if (a.character === 'volcanic' && a.vents > 0) {
      const cell = Math.sqrt(100 / a.vents);
      for (let gz = a.z - R; gz < a.z + R; gz += cell)
        for (let gx = a.x - R; gx < a.x + R; gx += cell) {
          const ii = Math.floor(gx / cell), kk = Math.floor(gz / cell);
          const x = gx + cellHash(ii, kk, seed + 21) * cell, z = gz + cellHash(ii, kk, seed + 22) * cell;
          const i = Math.round(x / h) + hx, k = Math.round(z / h) + hz;
          if (i < 0 || k < 0 || i >= nx || k >= nz) continue;
          const c = i + nx * k;
          if (S.areaInside(a, x, z) <= 0 || heat[c] < 80 || heat[c] >= LAVA_AT || F.painted?.[c]) continue;
          F.vents.push([x, z, Math.round(Math.max(100, Math.min(heat[c], 400)))]);
        }
    }
  });
}

/**
 * The geothermal sources of a terrain's field (in its frame; sim/geothermal.js holds them): the
 * steam vents; the hot ground (tiles of ~2 m: its heat held, a little heat into the air); the hot
 * springs (their water held hot, heat and steam into the air); the lava pools (held molten).
 * → [{ kind: 'vent' | 'ground' | 'spring' | 'lava', p: [x, y, z], r (m), T (°C), heat (W), steam (kg/s) }].
 */
export function geothermalSources(F, S, max = 600) {
  const { nx, nz, hx, hz, h, ground, surf, fluid, heat } = F;
  const out = [];
  const q = (v) => Math.round(v / h) * h;
  for (const [x, z, T] of F.vents ?? []) {
    const i = Math.round(x / h) + hx, k = Math.round(z / h) + hz;
    // (a fumarole: ~30 kW of heat and 10 g/s of steam out of a vent half a metre across)
    out.push({ kind: 'vent', p: [x, q(ground[i + nx * k]), z], r: Math.max(0.35, h), T, heat: 30e3, steam: 0.01 });
  }
  // tiles: the cells of each kind together, about 2 m a side (more if they are many)
  const SK = S.SURFACE_KEYS;
  const springId = SK.indexOf('hotSpring'), lavaId = SK.indexOf('lava');
  let tile = Math.max(h, 2);
  for (let pass = 0; pass < 4; pass++) {
    const n = Math.max(1, Math.round(tile / h));
    const tiles = new Map();
    for (let k = 0; k < nz; k++)
      for (let i = 0; i < nx; i++) {
        const c = i + nx * k;
        const T = heat[c];
        if (!(T >= 30)) continue;
        const kind = surf[c] === springId ? 'spring' : surf[c] === lavaId ? 'lava' : 'ground';
        const key = `${kind}|${Math.floor(i / n)}|${Math.floor(k / n)}`;
        let t = tiles.get(key);
        if (!t) tiles.set(key, (t = { kind, sx: 0, sz: 0, sy: 0, sT: 0, m: 0, top: -Infinity }));
        t.sx += (i - hx) * h;
        t.sz += (k - hz) * h;
        t.sy += q(ground[c]);
        t.top = Math.max(t.top, fluid[c] > ground[c] ? q(fluid[c]) : q(ground[c]));
        t.sT += T;
        t.m++;
      }
    if (tiles.size + out.length > max && pass < 3) {
      tile *= 2;
      continue;
    }
    for (const t of tiles.values()) {
      const A = t.m * h * h;
      const T = t.sT / t.m;
      const src = { kind: t.kind, p: [t.sx / t.m, t.kind === 'ground' ? t.sy / t.m : t.top, t.sz / t.m], r: (n * h) / Math.SQRT2 + h * 0.5, T: Math.round(T), area: +A.toFixed(2) };
      if (t.kind === 'spring') {
        // a hot pool loses ~1.5 kW/m² at 70 °C (most of it its evaporation): ~0.6 g/s/m² of steam
        src.heat = 1500 * A * Math.max(0, (T - 15) / 55);
        src.steam = 6e-4 * A * Math.max(0, (T - 15) / 55);
      } else if (t.kind === 'ground') {
        // warm ground into the air (~8 W/m²K), a little steam off it where it is hot (wet ground under it)
        src.heat = 8 * Math.max(0, T - 15) * A;
        src.steam = T >= 80 ? 2e-5 * A : 0;
      } else {
        // lava: held molten; its voxels radiate their own heat
        src.heat = 0;
        src.steam = 0;
      }
      out.push(src);
    }
    break;
  }
  return out.slice(0, max * 2);
}

/** A boulder field's boulders over an area's outline (as models/vegetation.js scatter: inside, box, at). */
export function boulderField(a, inside, box, at) {
  const out = [];
  if (!(a.boulders > 0)) return out;
  const [x0, z0, x1, z1] = box;
  let s = Math.floor((a.vegSeed ?? 1) * 7919 + 13) % 2147483647 || 1;
  const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const cell = Math.sqrt(100 / a.boulders);
  const spread = Math.max(0, Math.min(1, a.boulderSpread ?? 0.6));
  for (let z = z0 + cell / 2; z < z1; z += cell)
    for (let x = x0 + cell / 2; x < x1; x += cell) {
      const px = x + (r() - 0.5) * cell * 0.9, pz = z + (r() - 0.5) * cell * 0.9;
      const u = r(), turn = r(), sd = r();
      if (!inside(px, pz) || out.length >= 3000) continue;
      // sizes: a log-normal-ish spread round the typical one (a heavy tail of big ones)
      const size = Math.min(4, Math.max(0.15, a.boulderSize * Math.exp(spread * 1.1 * (u - 0.5) * 2 + spread * 0.6 * u ** 6)));
      const p = at(px, pz);
      out.push({ type: 'boulder', params: { size: +size.toFixed(2), seed: Math.floor(sd * 9999) + 1 }, x: p.x, z: p.z, y: 'auto', rotation: Math.floor(turn * 360), generated: true });
    }
  return out;
}
