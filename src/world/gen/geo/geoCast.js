/**
 * The cast of the movie's last scene (FEAT-475, WP-MOVIESCENE; docs/engine/world/movie-scene.md): an island region
 * scene (scripts/islandsFromPlace.mjs's, an ordinary scene file: a world of places) given its people, objects, groups
 * and storyline, all of them data the engine's own systems read: the people made from pictures as walkers with their
 * agents (library/models/clothWalker.json: his shell drawn as himself), the library's objects (imported), the groups'
 * files placed (library/models/agentGroup.json, their behaviour graphs with them), the camp and the pasture as terrain areas
 * (a home set-up file's camp), the Story's storyline with its places filled in, the walk-in start. Nothing here makes
 * a model: it only finds where things go on the scene's own ground (each zone's terrain layer) and writes the records.
 * Every number from src/files/rules/movieScene.json. Pure: no DOM, no node.
 *
 *   zonesOf(scene)                          the zones in the region's frame (their rects, datums, layers)
 *   groundAt(Zs, x, z)                      the ground there: { Z, h (m over the sea), lx, lz } or null
 *   readFocus(Zs, R)                        the focus areas: houses, boats, piers (region metres)
 *   pickFocus(areas, startZone, R)          the area the cast goes to
 *   findSpots(Zs, area, R)                  harbour, town, camp, pasture, shore, coast: { at, zone, fallback? }
 *   placePeople, placeObjects, castGroups, addAreas, resolveStory, checkStory, setWalkIn
 *   ferryStops(Zs, scene)                  the ferry lines' stops: { id, name, at, zone, lines } (region metres)
 */
import { decodeLayer } from '../terrain/terrainLayer.js';
import { normalizeGroup, groupParams, GROUP_SPECIES, routeText } from '../../../ai/groups.js';
import { checkFlow } from '../../../ai/groupFlow.js';
import { storylines, newRun, feed, nodeOf } from '../../../story/story.js';
import { r1, r2 } from './geoFrame.js';
import { pointAt } from '../../transport/routes/routes.js';

const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const inRect = (r, x, z) => x >= r[0] && x < r[2] && z >= r[1] && z < r[3];
const yawTo = (a, b) => Math.atan2(b[1] - a[1], b[0] - a[0]);
/** A turn about y in degrees (the scene's objects') that faces from a towards b (their +z forward). */
const degFacing = (a, b) => r1(((((Math.atan2(b[0] - a[0], b[1] - a[1]) * 180) / Math.PI) % 360) + 360) % 360);
export const slugOf = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'place';

/* ------------------------------------------------------------------ the zones and their ground */
/** The zones of a region scene in the region's frame: { key, zone, rect, datum, kind, focus, terrain }. */
export function zonesOf(scene) {
  const out = [];
  for (const [key, zone] of Object.entries(scene?.scene?.zones ?? {})) {
    const g = zone.geo;
    if (!g?.rect) continue;
    const terrain = zone.objects?.find((o) => o.type === 'terrain') ?? null;
    out.push({ key, zone, rect: g.rect, datum: g.datum ?? 0, kind: g.kind ?? 'far', focus: g.focus ?? null, terrain, D: undefined });
  }
  // (the focus zones first: they lie over the far ones' gaps)
  return indexZones(out.sort((a, b) => (a.kind === 'focus' ? 0 : 1) - (b.kind === 'focus' ? 0 : 1)));
}
/** The zones by a grid of cell m (zoneAt's quick way: a map's every pixel asks it). → Zs with its index. */
export function indexZones(Zs, cell = 600) {
  const idx = new Map();
  for (const Z of Zs)
    for (let k = Math.floor(Z.rect[1] / cell); k <= Math.floor((Z.rect[3] - 1e-6) / cell); k++)
      for (let i = Math.floor(Z.rect[0] / cell); i <= Math.floor((Z.rect[2] - 1e-6) / cell); i++) {
        const key = i + ',' + k;
        if (!idx.has(key)) idx.set(key, []);
        idx.get(key).push(Z);
      }
  Zs.index = { cell, idx };
  return Zs;
}
export function zoneAt(Zs, x, z) {
  const I = Zs.index;
  const L = I ? I.idx.get(Math.floor(x / I.cell) + ',' + Math.floor(z / I.cell)) ?? [] : Zs;
  return L.find((Z) => inRect(Z.rect, x, z)) ?? null;
}
const layerOf = (Z) => (Z.D === undefined ? (Z.D = decodeLayer(Z.terrain?.params?.layer) ?? null) : Z.D);
/** The ground at (x, z) of the region: its zone, its height over the sea (the layer's datum + dh), its zone-local place. */
export function groundAt(Zs, x, z) {
  const Z = zoneAt(Zs, x, z);
  if (!Z) return null;
  const lx = x - Z.rect[0], lz = z - Z.rect[1];
  const D = layerOf(Z);
  if (!D) return { Z, h: Z.datum, lx, lz };
  const i = Math.max(0, Math.min(D.nx - 1, Math.floor(lx / D.cell))), k = Math.max(0, Math.min(D.nz - 1, Math.floor(lz / D.cell)));
  return { Z, h: Z.datum + D.dh[i + D.nx * k], lx, lz };
}
const hAt = (Zs, x, z) => groundAt(Zs, x, z)?.h ?? NaN;
/** The rise over run there (the steepest of x and z, across a step of 2 cells). */
function slopeAt(Zs, x, z, d = 4) {
  const a = hAt(Zs, x - d, z), b = hAt(Zs, x + d, z), c = hAt(Zs, x, z - d), e = hAt(Zs, x, z + d);
  if ([a, b, c, e].some(Number.isNaN)) return Infinity;
  return Math.max(Math.abs(b - a), Math.abs(e - c)) / (2 * d);
}

/* ------------------------------------------------------------------ the focus areas */
/** The focus areas (geo.focus): their zones, houses, moored boats and pier lines, in the region's metres. */
export function readFocus(Zs, R) {
  const F = R.focus;
  const M = new Map();
  for (const Z of Zs) {
    if (Z.kind !== 'focus' || !Z.focus) continue;
    if (!M.has(Z.focus)) M.set(Z.focus, { name: Z.focus, zones: [], houses: [], boats: [], piers: [] });
    const A = M.get(Z.focus);
    A.zones.push(Z.key);
    for (const o of Z.zone.objects ?? []) {
      if (o.type === 'terrain' || !Number.isFinite(o.x)) continue;
      const at = [o.x + Z.rect[0], o.z + Z.rect[1]];
      if (o.name === F.boatName) A.boats.push(at);
      else if (F.houseTypes.includes(o.type)) A.houses.push(at);
    }
    const cx = (Z.rect[0] + Z.rect[2]) / 2, cz = (Z.rect[1] + Z.rect[3]) / 2;
    for (const r of Z.terrain?.params?.layer?.routes ?? []) if (F.pierNames.includes(r.name) && r.points?.length >= 2) A.piers.push(r.points.map(([x, z]) => [x + cx, z + cz]));
  }
  return [...M.values()];
}
/** The area the cast goes to: the start zone's when it has what the rules need, else the first that has, else the most houses. */
export function pickFocus(areas, startZone, R) {
  const has = (A, k) => (k === 'harbour' ? A.piers.length + A.boats.length > 0 : k === 'town' ? A.houses.length > 0 : true);
  const full = (A) => R.focus.need.every((k) => has(A, k));
  const start = areas.find((A) => A.zones.includes(startZone));
  if (start && full(start)) return start;
  return areas.find(full) ?? [...areas].sort((a, b) => b.houses.length - a.houses.length)[0] ?? null;
}

/* ------------------------------------------------------------------ the spots */
/**
 * Where the cast stands: harbour, town, camp, pasture, shore, coast (the rules' spots), each on free dry land of the
 * focus area's zones, all of its radius in its zone. → { spots: { name: { at, zone, h, fallback? } }, missing: [] }.
 */
export function findSpots(Zs, A, R) {
  const S = R.spots;
  const taken = [];
  const ok = (x, z, o) => {
    const g = groundAt(Zs, x, z);
    if (!g || g.Z.kind !== 'focus') return false;
    const rad = o.radius ?? 0, m = rad + S.edge;
    if (x - m < g.Z.rect[0] || x + m > g.Z.rect[2] || z - m < g.Z.rect[1] || z + m > g.Z.rect[3]) return false;
    if (!(g.h >= S.landMin)) return false;
    if (slopeAt(Zs, x, z) > (o.flat ?? S.maxSlope)) return false;
    // (dry all round half its radius)
    for (let a = 0; a < 8; a++) {
      const t = (a * Math.PI) / 4, h = hAt(Zs, x + Math.cos(t) * rad * 0.5, z + Math.sin(t) * rad * 0.5);
      if (!(h >= S.landMin * 0.5)) return false;
    }
    if (A.houses.some((p) => dist(p, [x, z]) < rad + S.houseClear)) return false;
    if (A.boats.some((p) => dist(p, [x, z]) < rad + S.boatClear)) return false;
    if (taken.some((p) => dist(p, [x, z]) < S.spotClear)) return false;
    if (o.seaWithin) {
      let sea = false;
      for (let r = S.step; r <= o.seaWithin && !sea; r += S.step)
        for (let a = 0; a < 12 && !sea; a++) sea = hAt(Zs, x + Math.cos((a * Math.PI) / 6) * r, z + Math.sin((a * Math.PI) / 6) * r) <= 0;
      if (!sea) return false;
    }
    return true;
  };
  /** The free spot from c: the nearest (rings outward from r0), or on the ring [r0, r1] the one nearest its middle (score). */
  const search = (c, r0, r1, o, score = null) => {
    let best = null, bestS = Infinity;
    for (let r = r0; r <= r1; r += S.step) {
      const n = r < 1 ? 1 : Math.max(8, Math.ceil((2 * Math.PI * r) / S.step));
      for (let a = 0; a < n; a++) {
        const t = (a / n) * 2 * Math.PI, x = c[0] + Math.cos(t) * r, z = c[1] + Math.sin(t) * r;
        if (!ok(x, z, o)) continue;
        if (!score) return [x, z];
        const s = score([x, z], r);
        if (s < bestS) (bestS = s), (best = [x, z]);
      }
    }
    return best;
  };
  const spots = {}, missing = [];
  const keep = (name, at, fallback = null) => {
    const g = groundAt(Zs, at[0], at[1]);
    spots[name] = { at: [r2(at[0]), r2(at[1])], zone: g?.Z.key ?? null, h: r2(g?.h ?? 0), ...(fallback ? { fallback } : {}) };
    taken.push(at);
  };
  // the harbour: the land end of a pier or quay, then inland along it; else the moored boats' middle
  let quay = null, inward = null;
  for (const L of A.piers) {
    const pts = [];
    for (let i = 1; i < L.length; i++) {
      const l = dist(L[i - 1], L[i]);
      for (let s = 0; s <= l; s += 2) pts.push([L[i - 1][0] + ((L[i][0] - L[i - 1][0]) * s) / Math.max(l, 1e-6), L[i - 1][1] + ((L[i][1] - L[i - 1][1]) * s) / Math.max(l, 1e-6)]);
    }
    const land = pts.map((p) => hAt(Zs, p[0], p[1]) >= S.landMin);
    // (the land point next to the sea along it, and the way inland)
    for (let i = 1; i < pts.length && !quay; i++) {
      if (land[i] && !land[i - 1]) (quay = pts[i]), (inward = [pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]]);
      else if (!land[i] && land[i - 1]) (quay = pts[i - 1]), (inward = [pts[i - 1][0] - pts[i][0], pts[i - 1][1] - pts[i][1]]);
    }
  }
  // (no pier reaching the land in this area's zones, its piece over the sea only: its shallower end, inland from the deeper)
  if (!quay)
    for (const L of A.piers) {
      const a0 = L[0], a1 = L.at(-1), h0 = hAt(Zs, a0[0], a0[1]), h1 = hAt(Zs, a1[0], a1[1]);
      const [q, d] = (Number.isNaN(h1) ? -Infinity : h1) > (Number.isNaN(h0) ? -Infinity : h0) ? [a1, a0] : [a0, a1];
      if (!quay || hAt(Zs, q[0], q[1]) > hAt(Zs, quay[0], quay[1])) (quay = q), (inward = [q[0] - d[0], q[1] - d[1]]);
    }
  const H = S.harbour;
  if (quay) {
    const l = Math.hypot(...inward) || 1;
    const from = [quay[0] + (inward[0] / l) * H.inland, quay[1] + (inward[1] / l) * H.inland];
    const at = search(from, 0, S.searchR, H);
    if (at) keep('harbour', at);
  }
  if (!spots.harbour && A.boats.length) {
    const mid = [A.boats.reduce((s, p) => s + p[0], 0) / A.boats.length, A.boats.reduce((s, p) => s + p[1], 0) / A.boats.length];
    const at = search(mid, 0, S.searchR, H);
    if (at) keep('harbour', at);
  }
  // the town: an open place by the houses' middle
  if (A.houses.length) {
    const mid = [A.houses.reduce((s, p) => s + p[0], 0) / A.houses.length, A.houses.reduce((s, p) => s + p[1], 0) / A.houses.length];
    const at = search(mid, 0, S.searchR, S.town);
    if (at) keep('town', at);
  }
  if (!spots.harbour && spots.town) keep('harbour', spots.town.at, 'town');
  if (!spots.town && spots.harbour) {
    const at = search(spots.harbour.at, S.spotClear, S.searchR, S.town);
    keep('town', at ?? spots.harbour.at, at ? null : 'harbour');
  }
  if (!spots.harbour) return { spots, missing: ['harbour', 'town'] };
  // the others: on their rings
  for (const name of S.order) {
    if (spots[name]) continue;
    const o = S[name];
    const from = spots[o.from]?.at ?? spots.town.at;
    const mid = (o.ring[0] + o.ring[1]) / 2, span = Math.max(1, o.ring[1] - o.ring[0]);
    const away = o.awayFrom && spots[o.awayFrom] ? spots[o.awayFrom].at : null;
    const spread = (p) => Math.min(o.ring[1], ...taken.map((q) => dist(p, q))) / (o.ring[1] * 4);
    const at = search(from, o.ring[0], o.ring[1], o, (p, r) => Math.abs(r - mid) / span - (away ? dist(p, away) / (o.ring[1] * 4) : 0) - spread(p));
    if (at) keep(name, at);
    else {
      missing.push(name);
      // (none on its ring as asked: on its ring without the sea or the flat asked for; else the nearest free round what it is from; else where that is)
      const loose = { ...o, seaWithin: null, flat: null };
      const near = search(from, o.ring[0], o.ring[1], loose, (p, r) => Math.abs(r - mid) / span - spread(p)) ?? search(from, S.spotClear, S.searchR, loose);
      keep(name, near ?? from, o.from ?? 'town');
    }
  }
  return { spots, missing };
}

/* ------------------------------------------------------------------ putting things in */
/** A record put into the zone holding at (region metres): its zone-local x, z. → the zone's key, or null. */
export function putAt(Zs, at, ob) {
  const Z = zoneAt(Zs, at[0], at[1]);
  if (!Z) return null;
  Z.zone.objects.push({ ...ob, x: r2(at[0] - Z.rect[0]), z: r2(at[1] - Z.rect[1]) });
  return Z.key;
}
/** Is the way from a to b all dry land of focus zones (every step m along it)? */
export function overLand(Zs, a, b, R, step = R.spots.step) {
  const n = Math.max(1, Math.ceil(dist(a, b) / step));
  for (let k = 0; k <= n; k++) {
    const g = groundAt(Zs, a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n);
    if (!g || g.Z.kind !== 'focus' || !(g.h >= R.spots.landMin)) return false;
  }
  return true;
}
/** A point held inside a zone's rect, m from its edges. */
const keepIn = (Z, p, m) => [Math.max(Z.rect[0] + m, Math.min(Z.rect[2] - m, p[0])), Math.max(Z.rect[1] + m, Math.min(Z.rect[3] - m, p[1]))];

/**
 * The people made from pictures: each a walker with his agent (library/models/clothWalker.json's agent: his shell
 * drawn as himself, render/shellFigure.js), in turn on the rules' slots. people: [{ agent }]. → { placed: [{ name,
 * shell, zone, slot, at }], greeter }.
 */
export function placePeople(Zs, spots, people, R) {
  const P = R.people;
  const placed = [];
  const onSlot = new Map();
  people.forEach(({ agent }, k) => {
    const slot = P.slots[k % P.slots.length];
    const n = onSlot.get(slot) ?? 0;
    onSlot.set(slot, n + 1);
    const base = spots[slot.at]?.at;
    if (!base) return;
    const Z = zoneAt(Zs, base[0], base[1]);
    const at = keepIn(Z, [base[0] + n * P.spread, base[1] + (n % 2 ? P.spread : 0)], R.spots.edge);
    // (his round: to a spot, or by the slot's own offset; at most maxRound, in his zone)
    let to = slot.to && spots[slot.to] ? spots[slot.to].at : [at[0] + (slot.round?.[0] ?? 0), at[1] + (slot.round?.[1] ?? 0)];
    const d = dist(at, to);
    if (d > P.maxRound) to = [at[0] + ((to[0] - at[0]) * P.maxRound) / d, at[1] + ((to[1] - at[1]) * P.maxRound) / d];
    to = keepIn(Z, to, R.spots.edge);
    const zone = putAt(Zs, at, {
      type: 'clothWalker',
      name: agent.name,
      params: { stops: 1, x1: r2(to[0] - at[0]), z1: r2(to[1] - at[1]), then: 'back', pace: slot.pace, wait: slot.wait, delay: slot.delay, blade: false, dress: 'home', seed: k + 1, agent },
      rotation: degFacing(at, to),
    });
    placed.push({ name: agent.name, shell: agent.looks?.shell ?? null, zone, slot: slot.role, at: [r2(at[0]), r2(at[1])], to: [r2(to[0]), r2(to[1])] });
  });
  const greeter = placed.find((p) => p.slot === 'greeter')?.name ?? null;
  return { placed, greeter };
}

/**
 * The library's objects round the spots (the rules' list): count of each on its ring, moved to free dry land within
 * nudge, clear of each other. has(id): is it in the library. → { placed: [{ id, at, zone }], missing: [ids], short }.
 */
export function placeObjects(Zs, spots, R, has = () => true) {
  const O = R.objects;
  const placed = [], missing = [];
  let short = 0;
  const free = (p) => {
    const g = groundAt(Zs, p[0], p[1]);
    return g && g.Z.kind === 'focus' && g.h >= R.spots.landMin && slopeAt(Zs, p[0], p[1], 2) <= R.spots.maxSlope * 1.5 && !placed.some((q) => dist(q.at, p) < O.clear);
  };
  for (const it of O.list) {
    if (!has(it.id)) {
      missing.push(it.id);
      continue;
    }
    const c = spots[it.at]?.at;
    if (!c) continue;
    for (let k = 0; k < it.count; k++) {
      const t = ((it.from + (360 * k) / it.count) * Math.PI) / 180, r = k % 2 ? it.r[1] : it.r[0];
      const want = [c[0] + Math.cos(t) * r, c[1] + Math.sin(t) * r];
      let at = free(want) ? want : null;
      for (let d = 1; !at && d <= O.nudge; d++)
        for (let a = 0; a < 8 && !at; a++) {
          const p = [want[0] + Math.cos((a * Math.PI) / 4) * d, want[1] + Math.sin((a * Math.PI) / 4) * d];
          if (free(p)) at = p;
        }
      // (no room there: the same ring at other turns)
      for (let s = 1; !at && s < O.turns; s++) {
        const u = t + (s * 2 * Math.PI) / O.turns, p = [c[0] + Math.cos(u) * r, c[1] + Math.sin(u) * r];
        if (free(p)) at = p;
      }
      if (!at) {
        short++;
        continue;
      }
      const face = it.face === 'centre' ? c : it.face === 'out' ? [2 * at[0] - c[0], 2 * at[1] - c[1]] : spots[it.face]?.at ?? c;
      const zone = putAt(Zs, at, { type: 'imported', name: it.id.split('/').at(-1), params: { id: it.id, scale: 1 }, rotation: degFacing(at, face) });
      placed.push({ id: it.id, at: [r2(at[0]), r2(at[1])], zone });
    }
  }
  return { placed, missing, short };
}

/** The camp's and the pasture's areas on their zones' terrains (height 0, the surface kept: nothing of the ground changed). → { name: { id, zone } }. */
export function addAreas(Zs, spots, R) {
  const out = {};
  for (const [name, a] of Object.entries(R.areas)) {
    if (name === '_' || !spots[name]) continue;
    const at = spots[name].at;
    const Z = zoneAt(Zs, at[0], at[1]);
    if (!Z?.terrain) continue;
    const w = Z.rect[2] - Z.rect[0], d = Z.rect[3] - Z.rect[1];
    const look = spots[R.walkIn.lookAt]?.at ?? spots.town?.at ?? at;
    const area = { id: a.id, name: a.name, enabled: true, shape: a.shape, x: r2(at[0] - Z.rect[0] - w / 2), z: r2(at[1] - Z.rect[1] - d / 2), width: a.size[0], depth: a.size[1], rotation: 0, height: 0, mode: 'add', slope: 0, noise: 0, surface: 'keep' };
    if (a.setup) area.setup = { preset: a.setup, at: [0, 0], turn: degFacing(at, name === 'camp' ? spots.town?.at ?? look : look) };
    (Z.terrain.params.areas ??= []).push(area);
    out[name] = { id: a.id, zone: Z.key, setup: a.setup ?? null };
  }
  return out;
}

/**
 * The groups cast (the rules' cast and the biome's animals): each group of the groups' file at its spot, its route and
 * home filled in, its agents' definitions copied in (groupParams), as one agentGroup object of its zone. files: the
 * groups' file's groups; agents: the library's agents (their definitions); areas: addAreas's. → { placed: [{ id, name,
 * kind, side, zone, members, route, zones (those its route runs through), crosses, home, graph }], left: [{ group, why }],
 * defs: [the groups as placed] }. A cast's cross: its route may run on into the next zone (overLand).
 */
export function castGroups(Zs, spots, files, agents, areas, biome, R) {
  const G = R.groups;
  const list = [...G.cast, ...(G.animals[biome] ?? [])];
  const placed = [], left = [], defs = [];
  for (const c of list) {
    const src = files.find((g) => g.id === c.group);
    if (!src) {
      left.push({ group: c.group, why: 'not in the groups\' file' });
      continue;
    }
    const def = normalizeGroup(JSON.parse(JSON.stringify(src)));
    def.id = src.id;
    if (c.species) {
      const sp = c.species.find((s) => GROUP_SPECIES[s]);
      if (!sp) {
        left.push({ group: c.group, why: `none of ${c.species.join(', ')} in the library` });
        continue;
      }
      def.members[0] = { ...def.members[0], species: sp };
    }
    const missingAgents = def.members.filter((m) => m.agent && !agents.some((a) => a.name === m.agent)).map((m) => m.agent);
    if (missingAgents.length) {
      left.push({ group: c.group, why: `agents not in the library: ${missingAgents.join(', ')}` });
      continue;
    }
    const base = spots[c.at]?.at;
    if (!base) {
      left.push({ group: c.group, why: `no spot ${c.at}` });
      continue;
    }
    const Z0 = zoneAt(Zs, base[0], base[1]);
    const m = R.spots.edge + (def.home?.r ?? 0) * 0.5;
    const at = keepIn(Z0, [base[0] + (c.offset?.[0] ?? 0), base[1] + (c.offset?.[1] ?? 0)], m);
    const Z = zoneAt(Zs, at[0], at[1]);
    // (its route, in its own frame, all of it in its zone; a crossing one's way on into the next: c.cross)
    let route = [];
    if (c.route === 'ring') {
      for (let k = 0; k < c.n; k++) {
        const t = (k / c.n) * 2 * Math.PI;
        const p = keepIn(Z, [at[0] + Math.cos(t) * c.routeR, at[1] + Math.sin(t) * c.routeR], R.spots.edge);
        route.push({ x: r1(p[0] - at[0]), z: r1(p[1] - at[1]), wait: k % 2 ? 0 : c.wait, ...(k % 2 ? {} : { post: true }) });
      }
    } else if (c.route === 'toward' && spots[c.to]) {
      const to = spots[c.to].at, d = dist(at, to), l = Math.min(c.routeLen, d);
      const want = [at[0] + ((to[0] - at[0]) * l) / Math.max(d, 1e-6), at[1] + ((to[1] - at[1]) * l) / Math.max(d, 1e-6)];
      // (a group that crosses zones, c.cross (WP-FALKLANDS2): its route on into the next zone of the focus area when the
      // way there is all dry land of focus zones, its members handed over at the border as they walk it: sim/groupCrossing.js;
      // else kept in its own zone)
      const p = c.cross && overLand(Zs, at, want, R) ? want : keepIn(Z, want, R.spots.edge);
      route = [{ x: 0, z: 0, wait: c.wait, post: true }, { x: r1((p[0] - at[0]) / 2), z: r1((p[1] - at[1]) / 2), wait: 0 }, { x: r1(p[0] - at[0]), z: r1(p[1] - at[1]), wait: c.wait, post: true }];
    }
    def.behaviour.route = route;
    // (the zones its route runs through: more than its own when it crosses)
    const through = [...new Set([Z.key, ...route.map((q) => zoneAt(Zs, at[0] + q.x, at[1] + q.z)?.key).filter(Boolean)])];
    const home = c.home && areas[c.home] && areas[c.home].zone === Z.key ? areas[c.home].id : null;
    if (home) def.home = { ...def.home, area: home };
    const params = groupParams(def, agents);
    if (home) params.homeArea = home;
    if (route.length) params.patrolPath = routeText(route);
    const look = spots.town?.at ?? at;
    putAt(Zs, at, { type: 'agentGroup', name: def.name, params, rotation: degFacing(at, look) });
    const graph = def.behaviour.graph ? checkFlow(def.behaviour.graph) : null;
    placed.push({ id: def.id, name: def.name, kind: def.kind, side: def.side, zone: Z.key, at: [r2(at[0]), r2(at[1])], members: def.members.reduce((s, q) => s + (q.count ?? 1), 0), agents: def.members.filter((q) => q.agent).map((q) => q.agent), species: def.members.filter((q) => q.species).map((q) => q.species), route: route.map((q) => [r2(at[0] + q.x), r2(at[1] + q.z)]), zones: through, crosses: through.length > 1, home, graph: def.behaviour.graph ? (graph.length ? graph : 'sound') : null });
    defs.push(params.def);
  }
  return { placed, left, defs };
}

/* ------------------------------------------------------------------ the storyline */
/** The story's template filled in: '@role' strings by their values, {name} in the texts by the names. → a story. */
export function resolveStory(template, values, names) {
  const fill = (v) => {
    if (typeof v === 'string') {
      if (v.startsWith('@') && v in values) return values[v];
      return v.replace(/\{(\w+)\}/g, (all, k) => names[k] ?? all);
    }
    if (Array.isArray(v)) return v.map(fill);
    if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, fill(x)]));
    return v;
  };
  return fill(JSON.parse(JSON.stringify(template)));
}
/** Every string of a value that still starts with '@' (a role not filled in). */
export function unfilled(v, out = []) {
  if (typeof v === 'string') {
    if (v.startsWith('@')) out.push(v);
  } else if (Array.isArray(v)) v.forEach((x) => unfilled(x, out));
  else if (v && typeof v === 'object') Object.values(v).forEach((x) => unfilled(x, out));
  return out;
}
/** What a condition names by key (story/story.js holds: { group }, { reach }, a condition's zone), all through all / any / not. */
function named(c, key, out = []) {
  if (!c || typeof c !== 'object') return out;
  if (c[key]) out.push(c[key]);
  for (const q of c.all ?? c.any ?? []) named(q, key, out);
  if (c.not) named(c.not, key, out);
  return out;
}
/**
 * The storyline checked: its storylines (start to an ending), its scene nodes on this scene and its zones, the groups
 * its conditions name and the characters its actions name in the cast, and a dry run (story/story.js feed: every place
 * reached, a group down after downAfter s) that comes to an ending. ctx: { sceneId, zones (keys), groups (names),
 * agents (names), dry }. → { lines, endings, ending (the dry run's), path, problems: [] }.
 */
export function checkStory(S, ctx) {
  const problems = [];
  const lines = storylines(S);
  const ends = lines.filter((L) => nodeOf(S, L.at(-1))?.kind === 'ending');
  if (!lines.length) problems.push('no storyline from the start');
  if (ends.length < lines.length) problems.push(`${lines.length - ends.length} storylines end nowhere`);
  for (const n of S.nodes) {
    if (n.kind === 'scene' && n.scene !== ctx.sceneId) problems.push(`${n.label}: its scene ${n.scene}, not ${ctx.sceneId}`);
    if (n.place && !ctx.zones.includes(n.place)) problems.push(`${n.label}: its place ${n.place} is no zone of the scene`);
  }
  for (const e of S.edges) {
    for (const g of named(e.when, 'group')) if (!ctx.groups.includes(g)) problems.push(`${e.label}: the group ${g} is not cast`);
    for (const z of named(e.when, 'reach')) if (!ctx.zones.includes(z)) problems.push(`${e.label}: its place ${z} is no zone of the scene`);
    // (a condition read in one zone, an action done in another: story/zoneMemory.js, WP-FALKLANDS2)
    for (const z of named(e.when, 'zone')) if (!ctx.zones.includes(z)) problems.push(`${e.label}: its condition's zone ${z} is no zone of the scene`);
    if (e.action?.zone && !ctx.zones.includes(e.action.zone)) problems.push(`${e.label}: its action's zone ${e.action.zone} is no zone of the scene`);
    if (e.action?.agent && !ctx.agents.some((a) => a.toLowerCase().includes(String(e.action.agent).toLowerCase()))) problems.push(`${e.label}: nobody called ${e.action.agent}`);
    if (!nodeOf(S, e.from) || !nodeOf(S, e.to)) problems.push(`${e.id}: a choice between nodes that are not there`);
  }
  for (const c of S.conversations ?? []) if (c.place && !ctx.zones.includes(c.place)) problems.push(`${c.name}: its place ${c.place} is no zone`);
  const left = unfilled(S);
  if (left.length) problems.push(`not filled in: ${[...new Set(left)].join(', ')}`);
  // (the dry run)
  const D = ctx.dry;
  const run = newRun(S);
  const reached = ctx.zones.map((z) => ({ type: 'placeReached', place: z }));
  let t = 0;
  for (; t < D.sec && !run.done; t += D.dt) feed(S, run, reached, D.dt, { group: () => ({ members: 3, down: t >= D.downAfter ? 3 : 0, dead: 0, alive: 3, alerted: 0, seen: 0, asleep: 0, fled: 0, joined: 0 }) });
  const ending = run.done ? nodeOf(S, run.at)?.label : null;
  if (!ending) problems.push(`the dry run came to no ending in ${D.sec} s (stuck at ${nodeOf(S, run.at)?.label})`);
  return { lines: lines.length, endings: ends.length, ending, sec: t, path: run.path.filter((p) => p.edge).map((p) => nodeOf(S, p.to)?.label ?? p.to), problems };
}

/**
 * The ferry lines' stops (scene.transport's sea lines of ferries, their stations on the sea routes of the zones' terrain
 * layers): where each lies (its route's point at its s, region metres), its zone, the lines calling there.
 */
export function ferryStops(Zs, scene) {
  const lines = (scene?.scene?.transport?.lines ?? scene?.transport?.lines ?? []).filter((L) => L.mode === 'sea' && (L.vehicle?.kind ?? 'ferry') === 'ferry');
  const out = [];
  for (const Z of Zs) {
    const cx = (Z.rect[0] + Z.rect[2]) / 2, cz = (Z.rect[1] + Z.rect[3]) / 2;
    for (const r of Z.terrain?.params?.layer?.routes ?? []) {
      if (r.mode !== 'sea' || !r.points?.length || !r.stops?.length) continue;
      const route = { ...r, points: r.points.map(([x, z]) => [x + cx, z + cz]) };
      for (const st of r.stops) {
        const by = lines.filter((L) => L.stops?.some((q) => q.station === st.id)).map((L) => L.id);
        if (!by.length || out.some((q) => q.id === st.id)) continue;
        const p = pointAt(route, st.s ?? 0);
        out.push({ id: st.id, name: st.name ?? st.id, at: [r2(p.x), r2(p.z)], zone: zoneAt(Zs, p.x, p.z)?.key ?? null, lines: by });
      }
    }
  }
  return out;
}

/**
 * The walk-in start at a spot (its zone's walkStart: y the ground's), back m away from what he looks at, facing it; the
 * scene starts there; with walkIn.aboard, aboard the ferry coming in to the harbour's stop when there is one (its own
 * zone's within aboard.near m, else the nearest in another zone within that: the walk-in moved to dry land by that stop,
 * in its zone, moved: the zone it left). → { zone, p, yaw, at, aboard: { station, name, d, lines, moved? } | null }.
 */
export function setWalkIn(scene, Zs, spots, R) {
  const W = R.walkIn;
  const at = spots[W.at]?.at, look = spots[W.lookAt]?.at;
  if (!at) return null;
  const Z = zoneAt(Zs, at[0], at[1]);
  const yaw = look ? yawTo(at, look) : 0;
  // (back from the spot, unless that is lower than dry land: then on the spot)
  let p0 = keepIn(Z, [at[0] - Math.cos(yaw) * W.back, at[1] - Math.sin(yaw) * W.back], R.spots.edge);
  const g = groundAt(Zs, p0[0], p0[1]);
  if (!g || g.Z !== Z || !(g.h >= R.spots.landMin)) p0 = at;
  const p = [r2(p0[0] - Z.rect[0]), null, r2(p0[1] - Z.rect[1])];
  Z.zone.walkStart = { p, yaw: Math.round(yaw * 1000) / 1000 };
  scene.scene.startZone = Z.key;
  // (the start aboard the ferry coming in, WP-FALKLANDS2: a ferry line's stop by the harbour in this zone, within
  // aboard.near m, else the nearest in another zone within that, the walk-in moved to dry land by it in its zone; the
  // engine's ferry start brings one in there with you on its deck: world/transport/routes/ferryArrival.js)
  let aboard = null;
  if (W.aboard?.on) {
    const near = ferryStops(Zs, scene).filter((q) => q.zone).map((q) => ({ ...q, d: dist(q.at, p0) })).filter((q) => q.d <= W.aboard.near).sort((a, b) => (a.zone === Z.key ? 0 : 1) - (b.zone === Z.key ? 0 : 1) || a.d - b.d);
    const st = near[0];
    const Z2 = st && Zs.find((z) => z.key === st.zone);
    if (st && Z2 && Z2 !== Z) {
      const dry = dryBy(Zs, Z2, st.at, R.spots, W.aboard.dryWithin ?? 120);
      if (dry) {
        delete Z.zone.walkStart;
        const y2 = look ? yawTo(dry, look) : yaw;
        const p2 = [r2(dry[0] - Z2.rect[0]), null, r2(dry[1] - Z2.rect[1])];
        Z2.zone.walkStart = { p: p2, yaw: Math.round(y2 * 1000) / 1000, aboard: { station: st.id, secs: W.aboard.secs } };
        scene.scene.startZone = Z2.key;
        aboard = { station: st.id, name: st.name, d: r1(st.d), lines: st.lines, moved: Z.key };
        return { zone: Z2.key, p: p2, yaw: Z2.zone.walkStart.yaw, at: [r2(dry[0]), r2(dry[1])], aboard };
      }
    } else if (st && Z2) {
      aboard = { station: st.id, name: st.name, d: r1(st.d), lines: st.lines };
      Z.zone.walkStart.aboard = { station: st.id, secs: W.aboard.secs };
    }
  }
  return { zone: Z.key, p, yaw: Z.zone.walkStart.yaw, at: [r2(p0[0]), r2(p0[1])], aboard };
}

/** Dry land in zone Z nearest a (region metres), within r m (rings of 5 m, 16 ways), edge m inside its box; or null. */
function dryBy(Zs, Z, a, S, r) {
  for (let d = 0; d <= r; d += 5) {
    const n = d ? 16 : 1;
    for (let i = 0; i < n; i++) {
      const q = keepIn(Z, [a[0] + Math.cos((i / n) * Math.PI * 2) * d, a[1] + Math.sin((i / n) * Math.PI * 2) * d], S.edge);
      const g = groundAt(Zs, q[0], q[1]);
      if (g && g.Z === Z && g.h >= S.landMin) return q;
    }
  }
  return null;
}
