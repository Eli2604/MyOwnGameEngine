/**
 * Insects and small fish schools as painted regions (PLAN3 HM part d, FEAT-208 d). Every other
 * creature is posed through its rig; these stay code-based: many, small, one phase each, posed in
 * the GPU (render/swarms.js: one instanced draw a species, the flight or the swim worked out in the
 * vertex shader from the time and each one's phase), and put down with the Terrain editor as a
 * population in a painted region (the Swarm brush, editor/terrainMode.js), as the reef's sea life
 * is (FEAT-207 b): its kind, its density and its species mix per region, laid out only near the eye.
 *
 *  - A region (kept in the terrain's brush layer, world/gen/terrain/terrainLayer.js D.swarms): { id, name,
 *    kind ('insects' | 'fish'), discs [[x, z, r], …] (the brush's dabs, the terrain's frame),
 *    density (groups per 100 m²: a butterfly, a cloud of midges, a school of minnows), mix
 *    { species: share }, seed, box [x0, z0, x1, z1], area (m²: for fish, the part under water),
 *    near (m) }. Fish only where there is water (a stroke on land is refused, as a reef's is);
 *    insects anywhere (over the water at its surface).
 *  - swarmLayout(region, ground, water): its groups laid out once when the terrain builds
 *    (deterministic by its seed): per species a Float32Array of instances, 12 floats each:
 *      home x, y, z, the group's phase | offset x, y, z in the group, its own phase (0..1) |
 *      wander radius (m), speed (m/s), size (m), near (m).
 *  - swarmsToWorld(world, list, toWorld, owner): into world.swarms (models/voxelizer.js, and
 *    world/gen/terrain/terrainRebuild.js after a stroke), the homes moved into the world.
 *  - swarmChunks(spawn) / stepSwarmChunks(spawn, eye, state): its instances in 16 m chunks; a chunk
 *    spawned when the eye comes within `near` of it, despawned past 1.3 × near (so it does not
 *    flicker at the edge; the shader shrinks them to nothing by `near`, so none pops in or out).
 */

export const SWARM_KINDS = ['insects', 'fish'];
/** Water this deep over the ground (m) at least for fish. */
export const SWARM_MIN_WATER = 0.3;
/** The chunks a region's instances are spawned and despawned by (m). */
export const SWARM_CHUNK = 16;
/** Past this × near a spawned chunk goes. */
export const SWARM_KEEP = 1.3;
/** Instances in one region at most. */
export const SWARM_CAP = 6000;

/**
 * The species: kind, label, group [min, max] (how many fly or swim together), len (m, the body),
 * speed (m/s), wander (m: the radius each group roams round its home), rise [lo, hi] (insects: m
 * over the ground or the water; fish: share of the water's depth), cloud (m: how far a group's
 * members are spread), flap (Hz: insects' wings, fish's tail beat), amp (rad: the wings' swing;
 * fish: the tail's sway, × its length), bob (m: insects' up and down), day (1: by day, 0: by night,
 * 0.5: both), colours [body, wing / fin] (0xRRGGBB).
 */
export const SWARM_SPECIES = {
  butterfly: { kind: 'insects', label: 'Butterflies', group: [1, 2], len: 0.03, speed: 0.9, wander: 3, rise: [0.3, 1.4], cloud: 0.6, flap: 7, amp: 1.1, bob: 0.25, day: 1, colors: [0x2a2420, 0xf0a030] },
  dragonfly: { kind: 'insects', label: 'Dragonflies', group: [1, 1], len: 0.07, speed: 3.2, wander: 5, rise: [0.4, 1.6], cloud: 0, flap: 28, amp: 0.35, bob: 0.15, day: 1, colors: [0x1f6fb0, 0xd8e8f0] },
  midge: { kind: 'insects', label: 'Midges (a cloud)', group: [16, 40], len: 0.012, speed: 0.4, wander: 0.5, rise: [0.9, 2.2], cloud: 0.45, flap: 120, amp: 0.6, bob: 0.1, day: 0.5, colors: [0x202020, 0x707070] },
  moth: { kind: 'insects', label: 'Moths (at night)', group: [1, 3], len: 0.025, speed: 1.2, wander: 1.5, rise: [0.5, 2.0], cloud: 0.8, flap: 14, amp: 0.9, bob: 0.2, day: 0, colors: [0x6a5a48, 0xb8a888] },
  minnow: { kind: 'fish', label: 'Minnows', group: [8, 20], len: 0.07, speed: 0.35, wander: 2.5, rise: [0.25, 0.75], cloud: 0.35, flap: 4, amp: 0.12, bob: 0, day: 0.5, colors: [0x8a9078, 0xc8c8b0] },
  stickleback: { kind: 'fish', label: 'Sticklebacks', group: [3, 8], len: 0.05, speed: 0.3, wander: 1.5, rise: [0.15, 0.6], cloud: 0.3, flap: 5, amp: 0.12, bob: 0, day: 0.5, colors: [0x5a6a40, 0xb04030] },
  sardine: { kind: 'fish', label: 'Sardines', group: [20, 40], len: 0.15, speed: 0.8, wander: 5, rise: [0.3, 0.8], cloud: 0.9, flap: 3, amp: 0.1, bob: 0, day: 0.5, colors: [0x4a6a88, 0xd0dce8] },
  damselfish: { kind: 'fish', label: 'Damselfish', group: [3, 8], len: 0.08, speed: 0.4, wander: 1.5, rise: [0.1, 0.5], cloud: 0.4, flap: 5, amp: 0.12, bob: 0, day: 0.5, colors: [0x1060e0, 0x40a0ff] },
  // (a reef's own, FEAT-207: a cloud of blue-green chromis hovering over the coral, orange anthias along the crest)
  chromis: { kind: 'fish', shape: 'damselfish', label: 'Chromis (reef)', group: [10, 24], len: 0.07, speed: 0.3, wander: 1.2, rise: [0.12, 0.45], cloud: 0.6, flap: 6, amp: 0.12, bob: 0, day: 0.5, colors: [0x3fb8a8, 0x9ae8dc] },
  anthias: { kind: 'fish', shape: 'damselfish', label: 'Anthias (reef)', group: [6, 16], len: 0.08, speed: 0.35, wander: 1.5, rise: [0.15, 0.55], cloud: 0.7, flap: 6, amp: 0.12, bob: 0, day: 0.5, colors: [0xe8603a, 0xf8b090] },
};
export const speciesOf = (kind) => Object.keys(SWARM_SPECIES).filter((k) => SWARM_SPECIES[k].kind === kind);

/** A region's settings by its kind: density (groups per 100 m²), mix, near (m). */
export const SWARM_DEFAULTS = {
  insects: { density: 1.2, mix: { butterfly: 1, dragonfly: 0.3, midge: 0.5, moth: 0.3 }, near: 40 },
  fish: { density: 0.8, mix: { minnow: 1, stickleback: 0.5, sardine: 0, damselfish: 0 }, near: 45 },
};
export const SWARM_LIMITS = { density: [0, 20], near: [10, 120] };

const clamp = (v, lo, hi, d) => Math.max(lo, Math.min(hi, Number.isFinite(+v) ? +v : d));
const r2 = (v) => Math.round(v * 100) / 100;

/** A species mix kept clean for a kind (unknown or other kinds' species dropped; none: the kind's default). */
export function normalizeMix(kind, mix) {
  const out = {};
  for (const k of speciesOf(kind)) {
    const v = clamp(mix?.[k], 0, 1, 0);
    if (v > 0) out[k] = r2(v);
  }
  return Object.keys(out).length ? out : Object.fromEntries(Object.entries(SWARM_DEFAULTS[kind].mix).filter(([, v]) => v > 0));
}

/** One region kept clean (as it is saved in the layer). */
export function normalizeSwarm(r = {}, k = 0) {
  const kind = SWARM_KINDS.includes(r.kind) ? r.kind : 'insects';
  const D = SWARM_DEFAULTS[kind];
  const discs = (Array.isArray(r.discs) ? r.discs : []).filter((d) => Array.isArray(d) && d.length >= 3 && d.every((v) => Number.isFinite(+v)) && +d[2] > 0).map((d) => [r2(+d[0]), r2(+d[1]), r2(+d[2])]);
  const name = String(r.name ?? `${kind === 'fish' ? 'Fish' : 'Insects'} ${k + 1}`).trim().slice(0, 60) || `Swarm ${k + 1}`;
  return {
    id: String(r.id ?? '').trim() || `swarm-${k + 1}`,
    name,
    kind,
    discs,
    density: r2(clamp(r.density, ...SWARM_LIMITS.density, D.density)),
    mix: normalizeMix(kind, r.mix),
    seed: (r.seed | 0) || 1,
    box: discsBox(discs),
    area: Math.max(0, Math.round(+r.area || 0)),
    near: r2(clamp(r.near, ...SWARM_LIMITS.near, D.near)),
  };
}
export const copySwarm = (r) => ({ ...r, discs: (r.discs ?? []).map((d) => d.slice()), box: (r.box ?? [0, 0, 0, 0]).slice(), mix: { ...(r.mix ?? {}) } });

function discsBox(discs) {
  if (!discs.length) return [0, 0, 0, 0];
  const B = [Infinity, Infinity, -Infinity, -Infinity];
  for (const [x, z, r] of discs) (B[0] = Math.min(B[0], x - r)), (B[1] = Math.min(B[1], z - r)), (B[2] = Math.max(B[2], x + r)), (B[3] = Math.max(B[3], z + r));
  return B.map(r2);
}
/** Is (x, z) inside a region's discs? */
export function inSwarm(R, x, z) {
  for (const [cx, cz, r] of R.discs) if ((x - cx) ** 2 + (z - cz) ** 2 <= r * r) return true;
  return false;
}

/** A region's area (m²) counted on a grid of `cell` m: inside its discs (fish: and under water). */
export function swarmArea(R, cell = 1, ground = null, water = null) {
  const [x0, z0, x1, z1] = R.box;
  let n = 0;
  for (let z = z0 + cell / 2; z < z1; z += cell)
    for (let x = x0 + cell / 2; x < x1; x += cell) {
      if (!inSwarm(R, x, z)) continue;
      if (R.kind === 'fish' && ground && water && !(water(x, z) > ground(x, z) + SWARM_MIN_WATER)) continue;
      n++;
    }
  return Math.round(n * cell * cell);
}

/**
 * The Swarm brush's stroke into the layer D (world/gen/terrain/terrainLayer.js applyStroke): its dabs along
 * the points (every half radius), fish's only where there is water. Grows the region of the same
 * kind it overlaps (its settings taken from the stroke), or makes a new one. s: { points, radius,
 * kind, density, mix, near, seed, name }. → { size: dabs kept, refused: 'land' (fish, all on land),
 * land: dabs left out, region }.
 */
export function applySwarm(D, s, ground, water) {
  const out = { size: 0, land: 0, refused: null, region: null };
  const pts = s.points ?? [];
  if (!pts.length) return out;
  const kind = SWARM_KINDS.includes(s.kind) ? s.kind : 'insects';
  const r = Math.max(0.5, +s.radius || 6);
  const dabs = [];
  pts.forEach((q, n) => {
    if (n === 0) return void dabs.push(q);
    const p0 = pts[n - 1];
    const L = Math.hypot(q[0] - p0[0], q[1] - p0[1]);
    const m = Math.max(1, Math.ceil(L / (r / 2)));
    for (let k = 1; k <= m; k++) dabs.push([p0[0] + ((q[0] - p0[0]) * k) / m, p0[1] + ((q[1] - p0[1]) * k) / m]);
  });
  const keep = [];
  for (const [x, z] of dabs) {
    if (kind === 'fish' && !(water && water(x, z) > ground(x, z) + SWARM_MIN_WATER)) {
      out.land++;
      continue;
    }
    // (thinned: a dab within a quarter radius of the last kept one adds nothing)
    const last = keep[keep.length - 1];
    if (last && Math.hypot(last[0] - x, last[1] - z) < r / 4) continue;
    keep.push([r2(x), r2(z), r2(r)]);
  }
  if (!keep.length) {
    out.refused = kind === 'fish' ? 'land' : 'empty';
    return out;
  }
  D.swarms ??= [];
  const B = discsBox(keep);
  let R = D.swarms.find((q) => q.kind === kind && !(q.box[2] < B[0] || q.box[0] > B[2] || q.box[3] < B[1] || q.box[1] > B[3]));
  const settings = { density: s.density, mix: s.mix, near: s.near };
  if (R) {
    const merged = normalizeSwarm({ ...R, ...Object.fromEntries(Object.entries(settings).filter(([, v]) => v != null)), discs: [...R.discs, ...keep].slice(-400) }, D.swarms.indexOf(R));
    Object.assign(R, merged);
  } else {
    const n = D.swarms.length;
    let j = n + 1;
    while (D.swarms.some((q) => q.id === `swarm-${j}`)) j++;
    R = normalizeSwarm({ id: s.id || `swarm-${j}`, name: s.name, kind, discs: keep, seed: s.seed, ...settings }, n);
    D.swarms.push(R);
  }
  R.area = swarmArea(R, Math.max(0.5, D.cell ?? 1), ground, water);
  out.size = keep.length;
  out.region = R;
  return out;
}

/** Distance (m) from (x, z) to a polyline (one point: to it). */
function segDistance(P, x, z) {
  let d = Math.hypot(P[0][0] - x, P[0][1] - z);
  for (let n = 1; n < P.length; n++) {
    const [ax, az] = P[n - 1], [bx, bz] = P[n];
    const vx = bx - ax, vz = bz - az, L = vx * vx + vz * vz;
    const t = L > 0 ? Math.max(0, Math.min(1, ((x - ax) * vx + (z - az) * vz) / L)) : 0;
    d = Math.min(d, Math.hypot(ax + vx * t - x, az + vz * t - z));
  }
  return d;
}

/** An erase stroke over the regions: their dabs whose centre it covers taken away, a region with none left gone. */
export function eraseSwarms(D, points, radius) {
  if (!D.swarms?.length || !points?.length) return 0;
  let gone = 0;
  D.swarms = D.swarms.filter((R) => {
    const before = R.discs.length;
    R.discs = R.discs.filter(([x, z]) => !(segDistance(points, x, z) <= radius));
    gone += before - R.discs.length;
    if (before !== R.discs.length) {
      R.box = discsBox(R.discs);
      R.area = Math.round((R.area * R.discs.length) / Math.max(1, before));
    }
    return R.discs.length > 0;
  });
  return gone;
}

/** What a Swarm stroke did, said. */
export function swarmMessage(done, kind) {
  if (done?.refused === 'land') return '⚠ Fish go only in water: there is land here, nothing was painted (paint them where the sea, a lake or a pond is).';
  if (done?.refused) return 'Nothing painted.';
  const R = done?.region;
  const groups = R ? Math.round((R.density * R.area) / 100) : 0;
  return `${kind === 'fish' ? 'Fish' : 'Insects'} painted (${R?.name ?? ''}: ${R?.area ?? 0} m², about ${groups} ${kind === 'fish' ? 'schools' : 'swarms'}${done?.land ? `; ${done.land} dabs on land left out` : ''}): they come near the eye.`;
}

/* ---------------------------------------------------------------- layout */

/** A small deterministic stream (mulberry32). */
function stream(seed) {
  let a = seed >>> 0 || 1;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * A region's groups laid out (the terrain's frame). ground(x, z), water(x, z) (m; -Infinity: none).
 * → { kind, near, box, species: { name: Float32Array (12 floats an instance) }, groups, count }.
 */
export function swarmLayout(R0, ground, water = () => -Infinity) {
  const R = normalizeSwarm(R0);
  const rnd = stream(R.seed * 7919 + 17);
  const mix = Object.entries(R.mix).filter(([, w]) => w > 0);
  const total = mix.reduce((s, [, w]) => s + w, 0);
  const out = { kind: R.kind, near: R.near, box: R.box.slice(), species: {}, groups: 0, count: 0, name: R.name, id: R.id };
  if (!R.discs.length || !(total > 0) || !(R.density > 0)) return out;
  const want = Math.round((R.density * Math.max(0, R.area || swarmArea(R, 1, ground, water))) / 100);
  const areaW = R.discs.map(([, , r]) => r * r);
  const areaT = areaW.reduce((s, v) => s + v, 0);
  const lists = {};
  const pick = () => {
    let u = rnd() * total;
    for (const [k, w] of mix) if ((u -= w) <= 0) return k;
    return mix[mix.length - 1][0];
  };
  const spot = () => {
    // (a disc by its area, a point in it; fish: one with water enough over it, a few tries)
    for (let t = 0; t < 10; t++) {
      let u = rnd() * areaT, j = 0;
      while (j < areaW.length - 1 && (u -= areaW[j]) > 0) j++;
      const [cx, cz, r] = R.discs[j];
      const a = rnd() * Math.PI * 2, d = Math.sqrt(rnd()) * r;
      const x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d;
      const g = ground(x, z), lv = water(x, z);
      if (R.kind === 'fish' && !(lv > g + SWARM_MIN_WATER)) continue;
      return [x, z, g, lv];
    }
    return null;
  };
  for (let n = 0; n < want && out.count < SWARM_CAP; n++) {
    const sp = pick();
    const S = SWARM_SPECIES[sp];
    const at = spot();
    if (!at) continue;
    const [x, z, g, lv] = at;
    const size = Math.round(S.group[0] + rnd() * (S.group[1] - S.group[0]));
    let y;
    if (R.kind === 'fish') {
      const deep = lv - g;
      y = g + deep * (S.rise[0] + rnd() * (S.rise[1] - S.rise[0]));
      y = Math.min(lv - 0.12, Math.max(g + 0.1, y));
    } else y = Math.max(g, Number.isFinite(lv) ? lv : -Infinity) + S.rise[0] + rnd() * (S.rise[1] - S.rise[0]);
    const gp = rnd() * Math.PI * 2;
    const wander = S.wander * (0.7 + 0.6 * rnd());
    const speed = S.speed * (0.8 + 0.4 * rnd());
    const L = (lists[sp] ??= []);
    for (let m = 0; m < size && out.count < SWARM_CAP; m++) {
      // (spread in a ball round the group's home: a school flattened, a cloud of midges round)
      let ox = 0, oy = 0, oz = 0;
      if (size > 1 || S.cloud > 0) {
        const u = rnd() * 2 - 1, a = rnd() * Math.PI * 2, rr = Math.cbrt(rnd()) * S.cloud;
        const s1 = Math.sqrt(1 - u * u);
        (ox = s1 * Math.cos(a) * rr), (oy = u * rr * (R.kind === 'fish' ? 0.35 : 0.8)), (oz = s1 * Math.sin(a) * rr);
      }
      if (R.kind === 'fish') oy = Math.min(lv - 0.08 - y, Math.max(g + 0.06 - y, oy));
      L.push(x, y, z, gp, ox, oy, oz, rnd(), wander, speed, S.len * (0.8 + 0.4 * rnd()), R.near);
      out.count++;
    }
    out.groups++;
  }
  for (const [k, L] of Object.entries(lists)) out.species[k] = new Float32Array(L);
  return out;
}

/**
 * A terrain's swarm regions laid out (its brush layer's D.swarms; world/gen/terrain/terrain.js build), with
 * its field F (ground and water). decode: the layer decoder. → [layout, …] (the terrain's frame).
 */
export function terrainSwarmLayouts(regions, F, p) {
  if (!regions?.length) return [];
  const sea = p?.sea ? (p.base ?? 1) + (p.level ?? -0.2) : -Infinity;
  const ground = (x, z) => {
    const fx = Math.max(0, Math.min(F.nx - 1, x / F.h + F.hx));
    const fz = Math.max(0, Math.min(F.nz - 1, z / F.h + F.hz));
    const i = Math.min(F.nx - 2, Math.floor(fx)), k = Math.min(F.nz - 2, Math.floor(fz));
    if (i < 0 || k < 0) return F.ground[0];
    const tx = fx - i, tz = fz - k;
    const g = (a, b) => F.ground[a + F.nx * b];
    const top = g(i, k) + (g(i + 1, k) - g(i, k)) * tx;
    const bot = g(i, k + 1) + (g(i + 1, k + 1) - g(i, k + 1)) * tx;
    return top + (bot - top) * tz;
  };
  const water = (x, z) => {
    const i = Math.max(0, Math.min(F.nx - 1, Math.round(x / F.h) + F.hx));
    const k = Math.max(0, Math.min(F.nz - 1, Math.round(z / F.h) + F.hz));
    const f = F.fluid?.[i + F.nx * k];
    return Number.isFinite(f) ? f : sea;
  };
  return regions.map((R) => swarmLayout(R, ground, water)).filter((L) => L.count > 0);
}

/**
 * Layouts (the object's frame) into world.swarms for an owner, its earlier ones replaced (a terrain
 * laid again after a stroke). toWorld(x, y, z) → [x, y, z]; dir(d) → d turned (offsets).
 */
export function swarmsToWorld(world, layouts, toWorld, owner = -1, dir = (d) => d) {
  const keep = (world.swarms ?? []).filter((s) => s.owner !== owner);
  for (const L of layouts ?? []) {
    const species = {};
    for (const [k, A0] of Object.entries(L.species)) {
      const A = new Float32Array(A0);
      for (let o = 0; o < A.length; o += 12) {
        const P = toWorld(A[o], A[o + 1], A[o + 2]);
        const O = dir([A[o + 4], A[o + 5], A[o + 6]]);
        (A[o] = P[0]), (A[o + 1] = P[1]), (A[o + 2] = P[2]);
        (A[o + 4] = O[0]), (A[o + 5] = O[1]), (A[o + 6] = O[2]);
      }
      species[k] = A;
    }
    const [x0, z0, x1, z1] = L.box;
    const cs = [toWorld(x0, 0, z0), toWorld(x1, 0, z0), toWorld(x0, 0, z1), toWorld(x1, 0, z1)];
    const box = [Math.min(...cs.map((c) => c[0])), Math.min(...cs.map((c) => c[2])), Math.max(...cs.map((c) => c[0])), Math.max(...cs.map((c) => c[2]))];
    keep.push({ id: L.id, name: L.name, kind: L.kind, near: L.near, box, species, groups: L.groups, count: L.count, owner });
  }
  world.swarms = keep;
  return keep;
}

/* ---------------------------------------------------------------- near the eye */

const CHUNKS = new WeakMap();
/**
 * A spawn's instances by chunk (SWARM_CHUNK m, in the world): [{ cx, cz, x0, z0, x1, z1, idx:
 * { species: [instance index, …] } }] (kept off the world).
 */
export function swarmChunks(sp) {
  let C = CHUNKS.get(sp);
  if (C) return C;
  const by = new Map();
  for (const [k, A] of Object.entries(sp.species ?? {}))
    for (let o = 0, n = 0; o < A.length; o += 12, n++) {
      const i = Math.floor(A[o] / SWARM_CHUNK), j = Math.floor(A[o + 2] / SWARM_CHUNK);
      const key = `${i},${j}`;
      let ch = by.get(key);
      if (!ch) by.set(key, (ch = { i, j, x0: i * SWARM_CHUNK, z0: j * SWARM_CHUNK, x1: (i + 1) * SWARM_CHUNK, z1: (j + 1) * SWARM_CHUNK, idx: {} }));
      (ch.idx[k] ??= []).push(n);
    }
  C = [...by.values()];
  CHUNKS.set(sp, C);
  return C;
}

/** Distance (m, flat) from (x, z) to a chunk's square. */
const toRect = (c, x, z) => Math.hypot(Math.max(c.x0 - x, 0, x - c.x1), Math.max(c.z0 - z, 0, z - c.z1));

/**
 * The chunks of a spawn on now: a chunk comes on within `near` of the eye (flat distance to its
 * square) and goes past SWARM_KEEP × near. state: a Set of the chunks on (kept by the caller);
 * near: its own (sp.near) unless given (the renderer's tier scales it).
 * → { changed, on, spawned, despawned }.
 */
export function stepSwarmChunks(sp, eye, state, near = sp.near ?? 40) {
  let spawned = 0, despawned = 0;
  for (const c of swarmChunks(sp)) {
    const d = toRect(c, eye[0], eye[2]);
    if (state.has(c)) {
      if (d > near * SWARM_KEEP) (state.delete(c), despawned++);
    } else if (d < near) (state.add(c), spawned++);
  }
  return { changed: spawned + despawned > 0, on: state.size, spawned, despawned };
}

/**
 * The share of a species out now (0..1): w the day's weather for insects (sim/insects.js
 * insectWeather: flying, the season, T, elevation); fish always. A night species (day 0) by the
 * dark, a day species by the light, either by both.
 */
export function swarmShare(species, w) {
  const S = SWARM_SPECIES[species];
  if (!S || S.kind === 'fish' || !w) return 1;
  const season = { spring: 0.7, summer: 1, autumn: 0.4, winter: 0 }[w.season] ?? 1;
  const warm = Math.max(0, Math.min(1, ((w.T ?? 15) - 8) / 8));
  const light = Math.max(0, Math.min(1, ((w.elevation ?? 30) + 2) / 10));
  const when = S.day === 1 ? light : S.day === 0 ? 1 - light : 1;
  return Math.max(0, Math.min(1, season * warm * when * (w.flying ?? 1)));
}
