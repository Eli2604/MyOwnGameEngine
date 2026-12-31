/**
 * A group's home set up round its rally point (PLAN FEAT-251): a campfire, a military camp, or none. The
 * group's home is a terrain area (a Place, ai/placeAreas.js, FEAT-232); its rally point is a spot in it
 * (by default the area's middle). The set-up is the area's `setup`, saved with the scene in the terrain's
 * params:
 *
 *   area.setup = { preset: 'military-camp', at: [x, z], turn: 0, tweaks: { '2.1': { dx, dz, turn, off } } }
 *
 *   preset  a set-up file's id (public/library/setups/: its index lists them; read here when the module
 *           loads, FEAT-205: the files are the source). More (a hunters' lodge, a bandits' hideout) are files.
 *   at      the rally point, m from the area's middle in the area's own frame (it turns with the area)
 *   turn    the set-up turned about the rally point (°)
 *   tweaks  per placed piece (its key: the file's item index . its copy), moved (dx, dz m in the set-up's
 *           frame), turned (°), or left out (off)
 *
 * A set-up file: { id, name, fit: { maxSlope, clear, tries, step }, routine: { sleep, meals, evening, fire,
 * sentries, nightWatch, alarm, quiet, wake, fireCare (sim/homeCamp.js: the fire fed and doused) }, items: [{ role,
 * object (a library object id, or null: only spots), at [x, z] | polar [°, r] | ring { r, n, from °, span ° }, face
 * 'centre' | 'out' | 'none', turn, radius (its footprint, m), parts [{ object, at, turn }] (more library objects with
 * it, in its frame), sit { height, spots [[x, z]], foot (m in front of it: where he stands up) }, beds [[x, z, °]], door { out [x, z], in [x, z] } (a tent's: the
 * way in to its beds), post [x, z] (a sentry's spot, looking along its +z), fire [x, z] }] }. Angles: 0° is the
 * set-up's +z, as an object's turn (its +z then points that way).
 *
 * When the world is built (models/voxelizer.js buildScene): expandSetups puts each area's pieces in the scene
 * as library objects (`imported`, y 'auto': on the ground) fitted to it: a piece whose footprint is too steep,
 * in water, off the terrain or on a tree, a boulder, another object or a piece already placed is moved (round
 * the rally point, then in or out) until it fits, or left out; linkCamps then gathers the spots (the fire,
 * the seats, the beds, the posts) in world coordinates as world.homeCamps, which sim/homeCamp.js runs. A tent's
 * `door` ({ out: [x, z], in: [x, z] }: a spot outside its door and one just inside, in its frame) goes with each of
 * its beds: the way in (sim/homeCamp.js: by the paths to the spot outside, then straight in).
 *
 * Pure: no three.js, no DOM.
 */
import terrainModel, { terrainField, terrainAt, resolveArea, fromArea, toArea, SURFACES, DEFAULT_AREAS } from './terrain.js';
import { rotationMatrix } from '../../../models/composite.js';
import { readPublicJson } from '../../../files/publicFiles.js';
import { ringCopies } from '../../../rig/rigLayout.js';

const r2 = (v) => +(+v).toFixed(2);
const DEG = Math.PI / 180;

/** The set-ups' files (public/library/setups/index.json and its items), in the index's order. */
async function readSetups() {
  try {
    const index = await readPublicJson('library/setups/index.json');
    const L = await Promise.all((index?.items ?? []).map((it) => readPublicJson(`library/setups/${it.file}`).catch((e) => (console.warn(`[setups] ${it.file} not read:`, e?.message ?? e), null))));
    return L.filter((s) => s?.id && Array.isArray(s.items));
  } catch (e) {
    console.warn('[setups] library/setups/index.json not read:', e?.message ?? e);
    return [];
  }
}
/** The set-ups by id (the files'). */
export const HOME_SETUPS = Object.fromEntries((await readSetups()).map((s) => [s.id, s]));
/** The fit's numbers where a file leaves them out. */
export const FIT_DEFAULTS = { maxSlope: 0.3, clear: 0.4, tries: 10, step: 0.8 };
/** The routine's where a file leaves them out (hours; sim/homeCamp.js). */
export const ROUTINE_DEFAULTS = { sleep: [22, 6], meals: [[7, 7.75], [12, 12.75], [18.5, 19.25]], evening: [19.25, 22], fire: [[6.5, 8], [11.75, 13], [18, 23]], sentries: 0, wake: { noise: 40, sight: 22 } };

/** The choices for a picker: [[id, name]…], None first. */
export const setupOptions = (S = HOME_SETUPS) => [['none', 'None'], ...Object.values(S).map((s) => [s.id, s.name ?? s.id])];
/** A set-up's id by its id or its name (any case); null for none or not known. */
export function setupId(v, S = HOME_SETUPS) {
  const t = String(v ?? '').trim().toLowerCase();
  if (!t || t === 'none') return null;
  return Object.values(S).find((s) => s.id.toLowerCase() === t || String(s.name ?? '').toLowerCase() === t)?.id ?? null;
}

/** An area's set-up as kept (null: none): { preset, at, turn, tweaks }. */
export function normalizeSetup(s, S = HOME_SETUPS) {
  if (!s || typeof s !== 'object') return null;
  const preset = setupId(s.preset, S) ?? (s.preset && S[s.preset] ? s.preset : null);
  if (!preset) return null;
  const at = Array.isArray(s.at) && s.at.length >= 2 && s.at.every(Number.isFinite) ? [r2(s.at[0]), r2(s.at[1])] : [0, 0];
  const tweaks = {};
  for (const [k, t] of Object.entries(s.tweaks ?? {})) {
    if (!/^\d+\.\d+$/.test(k) || !t || typeof t !== 'object') continue;
    const q = {};
    for (const f of ['dx', 'dz', 'turn']) if (Number.isFinite(+t[f]) && +t[f] !== 0) q[f] = r2(+t[f]);
    if (t.off) q.off = true;
    if (Object.keys(q).length) tweaks[k] = q;
  }
  return { preset, at, turn: Number.isFinite(+s.turn) ? r2(+s.turn) : 0, tweaks };
}

/* ---------------- tweaks as text (the panel's field) ---------------- */

/** "2.1: 0.5 -1 30; 3.0: off" ↔ { '2.1': { dx: 0.5, dz: -1, turn: 30 }, '3.0': { off: true } }. */
export function tweaksToText(T = {}) {
  return Object.entries(T)
    .map(([k, t]) => `${k}: ${t.off ? 'off' : `${t.dx ?? 0} ${t.dz ?? 0}${t.turn ? ` ${t.turn}` : ''}`}`)
    .join('; ');
}
export function textToTweaks(s) {
  const out = {};
  for (const part of String(s ?? '').split(/[;\n]/)) {
    const m = part.trim().match(/^(\d+\.\d+)\s*:\s*(.*)$/);
    if (!m) continue;
    const rest = m[2].trim();
    if (/^off$/i.test(rest)) out[m[1]] = { off: true };
    else {
      const [dx = 0, dz = 0, turn = 0] = rest.split(/[\s,]+/).map(Number);
      const q = {};
      if (Number.isFinite(dx) && dx) q.dx = dx;
      if (Number.isFinite(dz) && dz) q.dz = dz;
      if (Number.isFinite(turn) && turn) q.turn = turn;
      if (Object.keys(q).length) out[m[1]] = q;
    }
  }
  return out;
}

/* ---------------- the layout ---------------- */

/** A point at an angle (° from +z) and a distance. */
const polar = (a, r) => [Math.sin(a * DEG) * r, Math.cos(a * DEG) * r];
/** An object's turn (°) for its +z to point along (x, z). */
const yawAlong = (x, z) => Math.atan2(x, z) / DEG;
/** (x, z) turned by t° as an object's turn does (world = R local). */
export function turnXZ(x, z, t) {
  const c = Math.cos(t * DEG), s = Math.sin(t * DEG);
  return [c * x + s * z, -s * x + c * z];
}

/**
 * A set-up's pieces where its file puts them, in its own frame (the rally point at 0, 0; before the
 * fit): [{ key ('i.j'), i, j, role, object, x, z, yaw (°), radius, parts, sit, beds, door, post, fire }].
 */
export function setupPieces(preset) {
  const out = [];
  (preset?.items ?? []).forEach((it, i) => {
    let at;
    if (it.ring) {
      // (the layout format's ring, one reading for both: rig/rigLayout.js ringCopies, FEAT-485; its angles these files')
      const { r = 3, n = 1, from = 0, span = 360 } = it.ring;
      at = ringCopies({ r, count: Math.max(1, n), from, span }).map((q) => [q.offset[0], q.offset[2]]);
    } else if (Array.isArray(it.polar)) at = [polar(it.polar[0], it.polar[1])];
    else at = [Array.isArray(it.at) ? it.at.slice(0, 2) : [0, 0]];
    at.forEach(([x, z], j) => out.push({ key: `${i}.${j}`, i, j, role: it.role ?? 'piece', object: it.object ?? null, x, z, yaw: 0, face: it.face ?? 'none', turn: it.turn ?? 0, radius: it.radius ?? 1, parts: it.parts ?? [], sit: it.sit ?? null, beds: it.beds ?? null, door: it.door ?? null, post: it.post ?? null, fire: it.fire ?? null }));
  });
  return out;
}
/** A piece's turn for where it stands (its face rule) and its own extra turn. */
function faceYaw(P, x, z) {
  const d = Math.hypot(x, z);
  const base = d < 0.05 || P.face === 'none' ? 0 : P.face === 'out' ? yawAlong(x, z) : yawAlong(-x, -z);
  return base + (P.turn ?? 0);
}

/**
 * A set-up laid out (its pieces fitted): ok(x, z, r) says whether a footprint of radius r at (x, z) of the
 * set-up's frame is free and flat enough (the caller's: the ground, the water, what stands there); the
 * pieces placed keep clear of each other by fit.clear. Each piece is tried where the file (and its tweak)
 * put it, then moved round the rally point and in or out, step by step (fit.tries). → { pieces (placed,
 * with x, z, yaw in the set-up's frame and `moved`), left (keys left out: no room), off (keys tweaked out) }.
 */
export function layoutSetup(preset, setup = {}, ok = () => true) {
  const fit = { ...FIT_DEFAULTS, ...(preset?.fit ?? {}) };
  const placed = [], left = [], off = [];
  const free = (x, z, r, P) => (P.object == null ? true : placed.every((q) => q.object == null || Math.hypot(q.x - x, q.z - z) >= q.radius + r + fit.clear)) && ok(x, z, r, P);
  for (const P0 of setupPieces(preset)) {
    const tw = setup.tweaks?.[P0.key] ?? {};
    if (tw.off) {
      off.push(P0.key);
      continue;
    }
    const P = { ...P0, x: P0.x + (tw.dx ?? 0), z: P0.z + (tw.dz ?? 0), turn: (P0.turn ?? 0) + (tw.turn ?? 0) };
    const d = Math.hypot(P.x, P.z), a = Math.atan2(P.x, P.z) / DEG;
    let spot = null, moved = false;
    for (let k = 0; k <= fit.tries && !spot; k++) {
      const C = [];
      if (k === 0) C.push([P.x, P.z]);
      else if (d < 0.5) for (const q of [0, 90, 180, 270]) C.push(polar(a + q, k * fit.step * 0.5));
      else {
        const da = (k * fit.step) / Math.max(1, d) / DEG;
        C.push(polar(a + da, d), polar(a - da, d), polar(a, d + k * fit.step), polar(a, Math.max(0, d - k * fit.step)));
      }
      for (const [x, z] of C)
        if (free(x, z, P.radius, P)) {
          spot = [x, z];
          moved = k > 0;
          break;
        }
    }
    if (!spot) {
      left.push(P.key);
      continue;
    }
    placed.push({ ...P, x: r2(spot[0]), z: r2(spot[1]), yaw: r2(faceYaw(P, spot[0], spot[1])), moved });
  }
  return { pieces: placed, left, off };
}

/* ---------------- in the world: the scene's records ---------------- */

/** Types that take no room a piece must keep clear of (agents move, zones and grounds are not in the way). */
const NOT_IN_THE_WAY = new Set(['terrain', 'vegetation', 'place', 'camera', 'weatherZone', 'timeZone', 'gravityZone', 'groundCover', 'grass', 'flowerBed', 'enemy', 'squad', 'campPatrol', 'agentGroup', 'animal', 'dog', 'actor', 'formation', 'monkeys', 'cavalry', 'seaLife', 'light', 'swarm', 'wind', 'windJet']);
/** How much room an object takes (m: a circle round its x, z). */
export function footprintOf(o) {
  const p = o.params ?? {};
  if (o.type === 'tree') return Math.max(0.6, (p.crownRadius ?? 2) * 0.45);
  if (o.type === 'boulder') return Math.max(0.4, (p.size ?? 1) * 0.6);
  if (o.type === 'deadWood') return Math.max(0.4, (p.length ?? 1) / 2);
  const w = Math.max(+p.width || 0, +p.depth || 0, +p.length || 0);
  if (w > 0) return Math.min(30, w / 2);
  if (+p.radius > 0) return Math.min(30, +p.radius);
  return 1;
}

/** The terrain's params as the model resolves them. */
const terrainParams = (o) => {
  const out = {};
  for (const [k, spec] of Object.entries(terrainModel.params)) out[k] = o.params?.[k] ?? spec.value;
  return out;
};

/**
 * Every terrain's areas' set-ups as library objects (y 'auto') for the world's build, fitted to the
 * ground and clear of the objects given (the scene's and the vegetation's). → { records, reports: [{ ref,
 * area, terrain, preset, placed, moved, left, off }] }. Each record's `setup`: { camp (the area's ref),
 * preset, key, role, rally (world [x, z]), and its spots in its own frame: sit, beds, post, fire }.
 */
export function expandSetups(objects = [], h = 0.25, { size = [60, 14, 60], S = HOME_SETUPS } = {}) {
  const records = [], reports = [];
  for (const o of objects ?? []) {
    if (o?.type !== 'terrain' || !Array.isArray(o.params?.areas) || !o.params.areas.some((a) => a?.setup)) continue;
    const p = terrainParams(o);
    if (o.params?.heightmap) continue;
    let F = null;
    const field = () => (F ??= terrainField(p, h));
    const rot = o.rotation ?? 0;
    const ox = (Math.floor((o.x ?? size[0] / 2) / h) + 0.5) * h, oz = (Math.floor((o.z ?? size[2] / 2) / h) + 0.5) * h;
    const toWorld = (x, z) => {
      const [wx, wz] = turnXZ(x, z, rot);
      return [ox + wx, oz + wz];
    };
    const toLocal = (x, z) => turnXZ(x - ox, z - oz, -rot);
    // (what stands near: the scene's objects and the vegetation, and what other set-ups put down)
    const near = [];
    for (const q of [...objects, ...records]) {
      if (!q || q === o || NOT_IN_THE_WAY.has(q.type) || q.x == null || q.z == null) continue;
      const [lx, lz] = toLocal(q.x, q.z);
      near.push({ x: lx, z: lz, r: q.setup ? q.setup.radius ?? 1 : footprintOf(q) });
    }
    for (const a0 of o.params.areas) {
      const set = normalizeSetup(a0?.setup, S);
      if (!set || a0.enabled === false) continue;
      const a = resolveArea(a0);
      const preset = S[set.preset];
      const ref = a.id || a.name || '';
      const fit = { ...FIT_DEFAULTS, ...(preset.fit ?? {}) };
      // the set-up's frame → the terrain's: turned, at the rally point, in the area's frame
      const toTerrain = (x, z) => {
        const [sx, sz] = turnXZ(x, z, set.turn);
        return fromArea(a, set.at[0] + sx, set.at[1] + sz);
      };
      const W = p.width / 2, D = p.depth / 2;
      const ok = (x, z, r, P) => {
        if (P.object == null && !P.beds) return true;
        const [tx, tz] = toTerrain(x, z);
        if (Math.abs(tx) > W - r || Math.abs(tz) > D - r) return false;
        const pts = [[tx, tz], [tx + r, tz], [tx - r, tz], [tx, tz + r], [tx, tz - r]];
        let lo = Infinity, hi = -Infinity;
        for (const [qx, qz] of pts) {
          const g = terrainAt(p, h, qx, qz, field());
          if (g.fluid > 0 || SURFACES[g.surface]?.fluid) return false;
          lo = Math.min(lo, g.y);
          hi = Math.max(hi, g.y);
        }
        if ((hi - lo) / Math.max(0.5, 2 * r) > fit.maxSlope) return false;
        if (P.object == null) return true;
        return near.every((q) => Math.hypot(q.x - tx, q.z - tz) >= q.r + r + fit.clear);
      };
      const L = layoutSetup(preset, set, ok);
      const [rx, rz] = toWorld(...toTerrain(0, 0));
      const turnAll = set.turn + (a.rotation ?? 0) + rot;
      for (const P of L.pieces) {
        const [tx, tz] = toTerrain(P.x, P.z);
        const [wx, wz] = toWorld(tx, tz);
        const yaw = r2(P.yaw + turnAll);
        const meta = { camp: ref, area: a.name ?? '', preset: preset.id, key: P.key, role: P.role, rally: [r2(rx), r2(rz)], radius: P.radius, ...(P.sit ? { sit: P.sit } : {}), ...(P.beds ? { beds: P.beds } : {}), ...(P.door ? { door: P.door } : {}), ...(P.post ? { post: P.post } : {}), ...(P.fire ? { fire: P.fire } : {}) };
        if (P.object) records.push({ type: 'imported', params: { id: P.object }, x: r2(wx), z: r2(wz), y: 'auto', rotation: yaw, generated: true, ignite: false, setup: meta });
        // (spots only, no object: a marker the world keeps for its spots, not built)
        else records.push({ type: 'place', spotsOnly: true, x: r2(wx), z: r2(wz), y: 'auto', rotation: yaw, generated: true, setup: meta, params: {} });
        for (const q of P.parts ?? []) {
          const [px, pz] = turnXZ(q.at?.[0] ?? 0, q.at?.[1] ?? 0, yaw);
          records.push({ type: 'imported', params: { id: q.object }, x: r2(wx + px), z: r2(wz + pz), y: 'auto', rotation: r2(yaw + (q.turn ?? 0)), generated: true, ignite: false, setup: { camp: ref, preset: preset.id, key: P.key, role: `${P.role}Part`, rally: [r2(rx), r2(rz)], radius: 0.5 } });
        }
        if (P.object) near.push({ x: tx, z: tz, r: P.radius });
      }
      reports.push({ ref, area: a.name ?? 'Area', terrain: o.params?.name || 'Terrain', preset: preset.id, placed: L.pieces.length, moved: L.pieces.filter((q) => q.moved).map((q) => q.key), left: L.left, off: L.off });
    }
  }
  // (the spots-only markers are not objects of the world: kept apart for linkCamps)
  return { records: records.filter((r) => !r.spotsOnly), spots: records.filter((r) => r.spotsOnly), reports };
}

/* ---------------- the camps in the built world ---------------- */

/**
 * The camps of a built world (world.objectTree's set-up pieces, where the voxelizer put them: world.origins;
 * the spots-only pieces at the ground's height there, groundY(x, z)): world.homeCamps = [{ ref, preset,
 * routine, rally [x, y, z], fire [x, y, z] | null, woodpile [x, y, z] | null, seats [{ p, yaw }], beds [{ p, yaw,
 * tent, door: { out, in } (a tent's: [x, y, z] each) }], posts [{ p, yaw }] }], yaw the men's (radians: facing (sin, cos)).
 */
export function linkCamps(world, spots = [], groundY = null, S = HOME_SETUPS) {
  const camps = new Map();
  const campOf = (m) => {
    if (!camps.has(m.camp)) {
      const P = S[m.preset];
      camps.set(m.camp, { ref: m.camp, areaName: m.area ?? '', preset: m.preset, name: P?.name ?? m.preset, routine: { ...ROUTINE_DEFAULTS, ...(P?.routine ?? {}) }, rally: [m.rally[0], null, m.rally[1]], fire: null, woodpile: null, seats: [], beds: [], posts: [] });
    }
    return camps.get(m.camp);
  };
  const add = (m, o, rotation) => {
    const C = campOf(m);
    const R = rotationMatrix(rotation ?? 0);
    const at = (x, z, y = 0) => [r2(o[0] + R[0] * x + R[2] * z), r2(o[1] + y), r2(o[2] + R[6] * x + R[8] * z)];
    // (a piece's +z in the world: (R[2], R[8]); a man's yaw faces (sin, cos))
    const yawOf = (deg = 0) => Math.atan2(R[2] * Math.cos(deg * DEG) + R[0] * Math.sin(deg * DEG), R[8] * Math.cos(deg * DEG) + R[6] * Math.sin(deg * DEG));
    if (m.fire) C.fire = at(m.fire[0], m.fire[1]);
    if (m.role === 'fire' && C.rally[1] == null) C.rally[1] = o[1];
    // (a seat's foot: where he stands in front of it, sitting down and getting up: sit.foot m ahead of it)
    for (const s of m.sit?.spots ?? []) C.seats.push({ p: at(s[0], s[1], m.sit.height ?? 0.5), yaw: yawOf(0), height: m.sit.height ?? 0.5, ...(m.sit.foot ? { foot: at(s[0], s[1] + m.sit.foot) } : {}) });
    if (m.role === 'woodpile' && !C.woodpile) C.woodpile = at(0, 0);
    const door = m.door?.out && m.door?.in ? { out: at(m.door.out[0], m.door.out[1]), in: at(m.door.in[0], m.door.in[1]) } : null;
    for (const b of m.beds ?? []) C.beds.push({ p: at(b[0], b[1]), yaw: yawOf(b[2] ?? 0), tent: m.role === 'tent', ...(door ? { door } : {}) });
    if (m.post) C.posts.push({ p: at(m.post[0], m.post[1]), yaw: yawOf(0) });
  };
  (world.objectTree ?? []).forEach((e, k) => {
    const m = e?.rec?.setup;
    const o = world.origins?.[k];
    if (m && o) add(m, o, e.rec.rotation);
  });
  for (const s of spots) {
    const y = groundY?.(s.x, s.z) ?? 0;
    add(s.setup, [s.x, y, s.z], s.rotation);
  }
  for (const C of camps.values()) if (C.rally[1] == null) C.rally[1] = C.fire?.[1] ?? C.seats[0]?.p[1] ?? 0;
  world.homeCamps = [...camps.values()];
  return world.homeCamps;
}

/* ---------------- set on a scene (the assistant's setHomeSetup, placeGroup { setup }) ---------------- */

/**
 * A terrain area of a scene's objects set up as a home (or none): place its id or name (ai/placeAreas.js finds it the
 * same way); setup a set-up's id or name, or 'none'; x, z the rally point in the world (m; none: as it was, else
 * the area's middle); turn (°); tweaks { key: { dx, dz, turn, off } }. A terrain still on the model's default areas
 * gets its own copy first. → { area, terrain, setup (as kept, null: none) }; throws when the place or the set-up is
 * not known.
 */
export function applyHomeSetup(objects, place, { setup, x, z, turn, tweaks } = {}, h = 0.25, S = HOME_SETUPS) {
  const want = String(place ?? '').trim();
  const lo = want.toLowerCase();
  const found = [];
  const walk = (L) => {
    for (const o of L ?? []) {
      if (o?.type === 'terrain') (Array.isArray(o.params?.areas) ? o.params.areas : DEFAULT_AREAS).forEach((a, k) => a && found.push({ o, a, k }));
      if (o?.children) walk(o.children);
    }
  };
  walk(objects);
  const hit = found.find((q) => q.a.id && q.a.id === want) ?? found.find((q) => q.a.name === want) ?? found.find((q) => String(q.a.name ?? '').toLowerCase() === lo);
  if (!hit) throw new Error(`No terrain area "${want}" in the scene${found.length ? ` (${found.map((q) => q.a.name).join(', ')})` : ''}.`);
  const id = setup == null ? normalizeSetup(hit.a.setup, S)?.preset ?? null : setupId(setup, S);
  if (setup != null && !id && String(setup).trim().toLowerCase() !== 'none') throw new Error(`No set-up "${setup}" (${Object.keys(S).join(', ')} or none).`);
  const { o } = hit;
  if (!Array.isArray(o.params.areas)) o.params.areas = JSON.parse(JSON.stringify(DEFAULT_AREAS));
  const a = o.params.areas[hit.k];
  if (!id) {
    delete a.setup;
    return { area: a, terrain: o, setup: null };
  }
  const was = normalizeSetup(a.setup, S) ?? { at: [0, 0], turn: 0, tweaks: {} };
  let at = was.at;
  if (Number.isFinite(x) && Number.isFinite(z)) {
    // the world's point → the terrain's frame (its origin as the build puts it) → the area's
    const ox = (Math.floor((o.x ?? 0) / h) + 0.5) * h, oz = (Math.floor((o.z ?? 0) / h) + 0.5) * h;
    const [lx, lz] = turnXZ(x - ox, z - oz, -(o.rotation ?? 0));
    const r = resolveArea(a);
    at = toArea(r, lx, lz).map(r2);
  }
  const next = normalizeSetup({ preset: id, at, turn: Number.isFinite(turn) ? turn : was.turn, tweaks: tweaks ?? was.tweaks }, S);
  a.setup = { preset: next.preset, ...(next.at[0] || next.at[1] ? { at: next.at } : {}), ...(next.turn ? { turn: next.turn } : {}), ...(Object.keys(next.tweaks).length ? { tweaks: next.tweaks } : {}) };
  return { area: a, terrain: o, setup: next };
}
