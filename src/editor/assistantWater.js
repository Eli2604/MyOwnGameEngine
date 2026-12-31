/**
 * The assistant's water path tools (FEAT-235 W4; editor/assistantApi.js mixes them in, editor/assistantTools.js lists
 * WATER_TOOLS in its 'terrain' group):
 *
 *   layWaterPath   a water path along waypoints (the Terrain editor's 〰 River tool, world/gen/terrain/waterPaths.js): its kind,
 *                  width, depth, banks, lining, level and fall, flow and source, mouth. The same name: laid again, the
 *                  old channel filled where the new one does not run (world/gen/terrain/terrainLayer.js applyRiver's `was`)
 *   putOnPath      a structure put on a path at a waypoint or m along it (world/gen/terrain/pathStructures.js): a sluice gate, a
 *                  weir, a water wheel, a lock, a culvert linked to it (on its bed, its width the channel's, following
 *                  it); a spout or a tipping trough stood on its bank there, pouring into it (linked by its side:
 *                  it follows the path too, WP-W5)
 *   operateWater   a gate held or let go, a lock's keeper set to work or stopped: in Play the running world's
 *                  (sim/waterForce.js stepSluices, sim/pathReaches.js keeper), else the placement's times (saved)
 *
 * layWaterPath and putOnPath are edits (previewed, applied as one undo step, the world built again); operateWater is
 * done at once (in Play nothing is saved; in the editor one undo step).
 */
import { MODELS, defaultParams } from '../models/index.js';
import { decodeLayer } from '../world/gen/terrain/terrainLayer.js';
import { PATH_KINDS, PATH_LININGS, PATH_SOURCES, pathProfile, pathFlow, pathSpeeds } from '../world/gen/terrain/waterPaths.js';
import { PATH_STRUCTURES, BANK_STRUCTURES, pathPlace, followPaths } from '../world/gen/terrain/pathStructures.js';

const str = (description, extra = {}) => ({ type: 'string', description, ...extra });
const num = (description, extra = {}) => ({ type: 'number', description, ...extra });
const obj = (properties = {}, required = []) => ({ type: 'object', properties, required, additionalProperties: false });
const POINT = { type: 'array', items: { type: 'number' }, minItems: 2, maxItems: 2, description: '[x, z] m' };
/** What goes on a path: the linked structures (world/gen/terrain/pathStructures.js), then what stands on its bank. */
const ON_BANK = Object.keys(BANK_STRUCTURES);
const ON_PATH = [...Object.keys(PATH_STRUCTURES), ...ON_BANK];
const r2 = (v) => Math.round(v * 100) / 100;

/** The tool table's entries (editor/assistantTools.js TOOLS). */
export const WATER_TOOLS = [
  { name: 'layWaterPath', kind: 'edit', title: 'Lay a water path', description: 'A water path dug along waypoints. Same name: laid again.', input: obj({ points: { type: 'array', items: POINT, minItems: 2, description: 'Waypoints (world).' }, name: str('Name.'), kind: str('[stream].', { enum: PATH_KINDS }), width: num('m [4].'), depth: num('m [0.8].'), lining: str('[the kind’s].', { enum: PATH_LININGS }), level: num('Start level (m).'), fall: num('m to its end.'), flow: num('m³/s (0: by fall) [8].'), source: str('[spring].', { enum: PATH_SOURCES }), id: { type: 'integer', minimum: 0, description: 'Terrain id.' } }, ['points']) },
  { name: 'putOnPath', kind: 'edit', title: 'Put a structure on a water path', description: 'A structure on a path, sized to it and following it; a spout or tipFrame (tipping trough) on its bank.', input: obj({ type: str('Type.', { enum: ON_PATH }), path: str('Path [the first].'), waypoint: { type: 'integer', minimum: 1, description: 'At waypoint n.' }, at: num('Or m along it.'), params: { type: 'object', description: 'Its params.' } }, ['type']) },
  { name: 'operateWater', kind: 'view', title: 'Work a gate or lock', description: 'Hold or release a sluice; cycle or stop a lock. Live in Play, else saved.', input: obj({ id: { type: 'integer', minimum: 0, description: 'Object id [the first].' }, action: str('Action.', { enum: ['hold', 'release', 'cycle', 'stop'] }), seconds: num('cycle: gate open s [30]; release: at s [1].', { minimum: 0 }) }, ['action']) },
];
export const WATER_TOOL_NAMES = WATER_TOOLS.map((t) => t.name);

/** A terrain's path by name or id (else its first): { r, terrain } with every path's terrain searched. */
function findPath(api, scene, key) {
  const all = api.terrainsIn(scene).flatMap((t) => (decodeLayer(t.node.params?.layer)?.rivers ?? []).map((r) => ({ r, terrain: t })));
  if (!all.length) throw new Error('No water path yet: layWaterPath lays one.');
  if (key == null) return all[0];
  const k = String(key).trim().toLowerCase();
  const hit = all.find((q) => q.r.id.toLowerCase() === k || q.r.name.toLowerCase() === k);
  if (!hit) throw new Error(`No water path "${key}": ${all.map((q) => q.r.name).join(', ')}.`);
  return hit;
}

/** The parameters given kept to the model's own (the others named back). */
function paramsFor(type, given = {}) {
  const M = MODELS[type];
  const P = defaultParams(type);
  const bad = [];
  for (const [k, v] of Object.entries(given ?? {})) {
    if (!(k in (M.params ?? {}))) bad.push(k);
    else P[k] = v;
  }
  return { P, bad };
}

export const waterPlans = {
  async layWaterPath(a, T) {
    const terrain = this.terrainIn(T.scene, a.id);
    const node = terrain.node;
    const P = (a.points ?? []).map(([x, z]) => this.toTerrain(node, x, z));
    if (P.length < 2) throw new Error('At least two waypoints.');
    const name = String(a.name ?? '').trim().slice(0, 60) || undefined;
    // (laid again by its name: its id kept, so what stands on it still finds it; its old channel filled)
    const L0 = decodeLayer(node.params?.layer);
    const was = name ? (L0?.rivers ?? []).find((r) => r.name === name) : null;
    // (laid again: what is not given as it was)
    const fields = { flow: 8 };
    for (const k of ['kind', 'width', 'depth', 'bankHeight', 'lining', 'level', 'fall', 'flow', 'source', 'sourceArea', 'mouth', 'mouthArea', 'bank']) {
      if (a[k] !== undefined) fields[k] = a[k];
      else if (was?.[k] != null) fields[k] = was[k];
    }
    await this.strokeOn(node, { tool: 'river', points: P, ...fields, ...(name ? { name } : {}), ...(was ? { id: was.id, was } : {}), base: node.params?.base ?? 1 });
    const L = decodeLayer(node.params.layer);
    const r = (was && L.rivers.find((q) => q.id === was.id)) || (name && L.rivers.find((q) => q.name === name)) || L.rivers[L.rivers.length - 1];
    const prof = pathProfile(r, L.water ?? -0.2);
    const len = r2(prof[prof.length - 1].s);
    const Q = pathFlow(r, L.water ?? -0.2);
    const v = pathSpeeds(r, L.water ?? -0.2)[0] ?? 0;
    const on = T.scene.objects.filter((o) => o?.onPath?.path === r.id).length;
    return {
      summary: `${was ? 'Water path laid again' : 'Water path laid'}: ${r.kind} “${r.name}” on terrain ${terrain.k}, ${P.length} waypoints, ${len} m, ${r.width} m wide, ${r.depth} m deep, ${r.lining}, ${r2(Q * 1000)} l/s (${r2(v)} m/s)${on ? `; ${on} structure(s) on it follow it` : ''}`,
      ghost: { rings: (a.points ?? []).map((q) => [q[0], q[1], Math.max(1, r.width / 2)]) },
      select: node,
      result: { terrainId: terrain.k, path: r.id, name: r.name, kind: r.kind, length: len, flow: r2(Q), speed: r2(v), lining: r.lining },
    };
  },

  async putOnPath(a, T) {
    const type = a.type;
    if (!ON_PATH.includes(type) || !MODELS[type]) throw new Error(`type: one of ${ON_PATH.join(', ')}.`);
    const { r, terrain } = findPath(this, T.scene, a.path);
    const L = decodeLayer(terrain.node.params.layer);
    const prof = pathProfile(r, L.water ?? -0.2);
    const len = prof[prof.length - 1].s;
    let s;
    if (a.waypoint != null) {
      if (a.waypoint > prof.length) throw new Error(`“${r.name}” has ${prof.length} waypoints.`);
      s = prof[a.waypoint - 1].s;
    } else s = a.at != null ? Math.max(0, Math.min(len, +a.at)) : len / 2;
    s = Math.round(s * 1000) / 1000;
    const { P, bad } = paramsFor(type, a.params);
    const h = T.scene.world?.h ?? 0.1;
    const o = { type, params: P, rotation: 0, ignite: false };
    let where;
    if (PATH_STRUCTURES[type]) {
      const ti = T.scene.objects.indexOf(terrain.node);
      o.onPath = { path: r.id, s, ...(ti >= 0 ? { terrain: ti } : {}) };
      T.scene.objects.push(o);
      followPaths(T.scene.objects, h);
      where = `on “${r.name}” ${s} m along it: on its bed, its width the path’s, following it`;
    } else {
      // (on its left bank, turned to pour across into it: its x (the way its water goes) to the path's right)
      const half = (pathPlace(terrain.node, { path: r.id, s }, h)?.q.width ?? r.width) / 2;
      const lat = Math.max(half + 0.3, type === 'spout' ? +P.reach || 0 : half + 1);
      const at = pathPlace(terrain.node, { path: r.id, s, lat }, h);
      if (!at) throw new Error(`“${r.name}” has no place ${s} m along it.`);
      // (linked by its side: it follows the path when the path moves, world/gen/terrain/pathStructures.js BANK_STRUCTURES)
      const ti = T.scene.objects.indexOf(terrain.node);
      o.onPath = { path: r.id, s, lat: Math.round(lat * 1000) / 1000, ...(ti >= 0 ? { terrain: ti } : {}) };
      T.scene.objects.push(o);
      followPaths(T.scene.objects, h);
      where = `on the bank of “${r.name}” ${s} m along it, pouring into it (following it)`;
    }
    const id = T.scene.objects.length - 1;
    const label = PATH_STRUCTURES[type]?.label ?? BANK_STRUCTURES[type]?.label ?? MODELS[type].label ?? type;
    return {
      summary: `${label} ${where}${bad.length ? ` (not its parameters: ${bad.join(', ')})` : ''}`,
      ghost: o.x != null ? { rings: [[o.x, o.z, 1.5]] } : null,
      select: o,
      result: { id, type, path: r.id, s, x: o.x, z: o.z, ...(o.onPath ? { onPath: o.onPath } : {}), params: Object.fromEntries(['gateWidth', 'width', 'height', 'wallHeight', 'axleHeight'].filter((k) => o.params[k] != null).map((k) => [k, o.params[k]])) },
    };
  },
};

/**
 * A gate held or let go, a lock's keeper set to work or stopped, in a running world (in place). w: the sim's world,
 * id: the placement's index (its sluices', its lock's owner). → what was done, a line.
 */
export function operateLive(w, id, type, action, seconds) {
  const gates = (w.sluices ?? []).filter((S) => S.owner === id);
  if (type === 'canalLock') {
    const cycle = action === 'cycle' ? seconds ?? 30 : 0;
    const keepers = [...(w.locks ?? []), ...(w.rivers ?? []).flatMap((r) => r.reach?.locks ?? [])].filter((L) => L.owner === id);
    for (const L of keepers) {
      L.cycle = cycle;
      if (cycle > 0 && (L.stage === 'idle' || L.stage == null) && L.up) (L.stage = 'start'), (L.t = 0);
    }
    return cycle > 0 ? `its keeper works it: each gate open ${cycle} s, the chamber filled and emptied between` : 'its keeper stopped: the gates stay as they stand';
  }
  if (!gates.length) throw new Error(`Object ${id} has no gate in the running world.`);
  for (const S of gates) {
    if (action === 'release') {
      if (!S.open) S.release = true;
    } else if (S.open) {
      if (!S.path && !S.keeper) throw new Error('A gate with a pond of its own, once open, shuts only when its pond is down (its reclose).');
      S.shutNow = true;
    } else S.openAt = null;
  }
  return action === 'release' ? 'let go: the water through under its leaf' : 'held: shut, the water rising behind it';
}

export const waterMethods = {
  async operateWater(a = {}) {
    const ed = this.ed;
    const C = ed.ctx;
    const objs = C.scene?.objects ?? [];
    const gateOrLock = (o) => o?.type === 'sluice' || o?.type === 'canalLock';
    const id = a.id ?? objs.findIndex(gateOrLock);
    const o = objs[id];
    if (!o) throw new Error(a.id != null ? `No object ${a.id}.` : 'No sluice gate or lock in the scene: putOnPath puts one on a water path.');
    if (!gateOrLock(o)) throw new Error(`Object ${id} is a ${o.type}: only a sluice or a canalLock is worked.`);
    const lock = o.type === 'canalLock';
    if (lock !== ['cycle', 'stop'].includes(a.action)) throw new Error(lock ? 'A lock: cycle or stop.' : 'A gate: hold or release.');
    const W = C.state?.running ? C.sim?.world : null;
    if (W) {
      const did = operateLive(W, id, o.type, a.action, a.seconds);
      return { live: true, id, summary: `${lock ? 'Lock' : 'Gate'} ${id}: ${did} (in Play: not saved).` };
    }
    // (outside Play: its saved times, one undo step)
    ed.snapshot();
    const p = (o.params ??= {});
    let did;
    if (lock) {
      p.cycle = a.action === 'cycle' ? Math.max(5, Math.min(600, a.seconds ?? 30)) : 0;
      did = p.cycle ? `its keeper works it from the start, each gate open ${p.cycle} s` : 'no keeper: its gates by their times';
    } else {
      p.openAt = a.action === 'release' ? Math.max(1, Math.min(3600, a.seconds ?? 1)) : 0;
      did = p.openAt ? `let go ${p.openAt} s into Play` : 'held by its latch';
    }
    ed.rebuild();
    ed.files?.changed?.();
    return { live: false, id, params: lock ? { cycle: p.cycle } : { openAt: p.openAt }, summary: `${lock ? 'Lock' : 'Gate'} ${id}: ${did} (saved; one undo step).` };
  },
};
