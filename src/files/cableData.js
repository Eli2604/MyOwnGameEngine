/**
 * The shared cable data model (FEAT-394): the pure part, with no three.js and no solver imports,
 * so the scene files (files/sceneFile.js) can normalize cables on save and load as models/cable.js
 * and the line simulation use them.
 *
 * A cable scene object:
 *   {
 *     type: 'cable',
 *     params: { name, kind, diameter, slack, colour },
 *     x, z, y, rotation,
 *     cable: {
 *       strands: [
 *         { id?, name?, kind?, diameter?, slack?, colour?,
 *           path: [ { point: [x, y, z], hook?: { type: 'anchor' | 'load' | 'object' | 'free', … } }, … ] }
 *       ]
 *     }
 *   }
 *
 * Points are in the object's own frame. A path node without a hook is pinned at that point (an
 * anchor). A hook `anchor` or `object` pins it (with its strength, voxel flag and optional target
 * object), a hook `load` puts extra mass there (kg, default 10) and does not pin it, and `free`
 * leaves the point unpinned. The model compiles each strand into one line of sim/lines.js
 * (models/cable.js).
 */

import { rotationMatrix } from '../models/composite.js';

export const CABLE_DEFAULT_COLOUR = '#868b90';
/** The line simulation's kinds a cable may be, without the ship rig's hemp roles (checked by test/cable.test.js). */
export const CABLE_KINDS = ['manila', 'hemp', 'nylon', 'static', 'dynamic', 'dyneema', 'wire', 'cable', 'chain', 'ironChain', 'fastrope', 'cord', 'clothesline', 'wireThin'];
export const CABLE_HOOK_TYPES = ['anchor', 'object', 'load', 'free'];
export const CABLE_PROFILES = ['round', 'flat', 'stranded', 'tube'];
export const CABLE_MATERIALS = ['auto', 'steel', 'iron', 'hemp', 'nylon', 'plastic'];
export const CABLE_NODE_KINDS = ['point', 'attach', 'curve', 'edges', 'surface'];
const HEX = /^#[0-9a-f]{6}$/i;

const r4 = (v) => Math.round(v * 1e4) / 1e4;
const finite = (v) => Number.isFinite(+v);
const vec3 = (v) => (Array.isArray(v) && v.length >= 3 && v.slice(0, 3).every(finite) ? v.slice(0, 3).map(Number) : null);
const hookType = (t) => {
  const s = String(t ?? '').toLowerCase();
  if (s === 'pin' || s === 'hook' || s === 'anchor') return 'anchor';
  if (s === 'object' || s === 'attach' || s === 'follow') return 'object';
  if (s === 'load' || s === 'weight') return 'load';
  if (s === 'free' || s === 'none' || s === 'off') return 'free';
  return null;
};

/** A hook normalized, or null when there is none (or it is unknown). */
export function normalizeCableHook(h) {
  if (h == null || h === false) return null;
  if (h === true) return { type: 'anchor' };
  let raw;
  if (typeof h === 'string') raw = { type: h };
  else if (typeof h === 'object' && !Array.isArray(h)) raw = h;
  else return null;
  const guessed = raw.load != null || raw.kg != null || raw.mass != null ? 'load' : 'anchor';
  const type = hookType(raw.type ?? raw.kind ?? guessed);
  if (!type) return null;
  if (type === 'free') return { type: 'free' };
  if (type === 'load') {
    const m = [raw.load, raw.kg, raw.mass].find((v) => finite(v) && +v >= 0);
    const load = m === undefined ? 10 : Math.min(1e6, +m);
    return { type: 'load', load };
  }
  // anchor or object: a pin
  const out = { type };
  if (type === 'object') {
    if (raw.object == null || raw.object === '') return { type: 'anchor' };
    out.object = typeof raw.object === 'number' ? raw.object : String(raw.object);
  }
  if (finite(raw.strength) && +raw.strength >= 0) out.strength = +raw.strength;
  if (raw.voxel) out.voxel = true;
  const at = vec3(raw.at);
  if (at) out.at = at;
  const local = vec3(raw.local);
  if (local) out.local = local;
  return out;
}

/**
 * A strand's hang made whole (WP-CABLES3, FEAT-398): { slack (a share of each span: else the rules'),
 * length (m: its whole length, one end free), coil (the rest coiled at its foot) }, or null (laid straight).
 */
export function normalizeHang(h) {
  if (h == null || h === false) return null;
  const raw = h === true ? {} : typeof h === 'object' && !Array.isArray(h) ? h : null;
  if (!raw) return null;
  const out = {};
  if (finite(raw.slack) && +raw.slack >= 0) out.slack = Math.min(2, r4(+raw.slack));
  if (finite(raw.length) && +raw.length > 0) out.length = Math.min(1000, r4(+raw.length));
  if (raw.coil) out.coil = true;
  return out;
}

/** A path node normalized: `{ point: [x, y, z], hook? }`, with any other fields kept. */
export function normalizeCablePathNode(n) {
  if (Array.isArray(n)) {
    const p = vec3(n);
    return p ? { point: p } : null;
  }
  if (!n || typeof n !== 'object') return null;
  const p = vec3(n.point ?? n.p ?? [n.x, n.y, n.z]);
  if (!p) return null;
  const out = { ...n, point: p };
  delete out.p;
  if ('hook' in n) {
    const hook = normalizeCableHook(n.hook);
    if (hook) out.hook = hook;
    else delete out.hook;
  }
  // A source node: point (none), attach, curve, edges or surface. The kind is kept for the picker
  // and resolution (objects/cableSources.js); the source's reference fields stay as given.
  if (n.source && typeof n.source === 'object' && !Array.isArray(n.source)) {
    const s = { ...n.source };
    s.type ??= s.curve !== undefined || s.t !== undefined ? 'curve' : s.edges !== undefined ? 'edges' : s.face !== undefined || s.bary !== undefined || s.plane !== undefined ? 'surface' : s.object !== undefined ? 'attach' : 'point';
    out.source = s;
  } else if ('source' in n) delete out.source;
  if (n.attach && typeof n.attach === 'object' && !Array.isArray(n.attach)) {
    const a = { ...n.attach };
    if (a.object !== undefined) a.object = typeof a.object === 'number' ? a.object : String(a.object);
    const lp = vec3(a.local);
    if (lp) a.local = lp;
    // (WP-CABLES4, FEAT-404 stage 2: a part of the object by its name (a mast, a door's leaf, a bone) and the point in
    // that part's frame; an older scene's number there (a voxel) is kept as it was and means the whole object)
    if (typeof a.part === 'string') {
      a.part = a.part.trim().slice(0, 120);
      if (!a.part) delete a.part;
    }
    if ('partLocal' in a) {
      const pl = vec3(a.partLocal);
      if (pl && typeof a.part === 'string') a.partLocal = pl;
      else delete a.partLocal;
    }
    out.attach = a;
  } else if ('attach' in n) delete out.attach;
  // (FEAT-404: the stretch from this node to the next held along the object it lies on)
  if ('segment' in n) {
    if (n.segment) out.segment = true;
    else delete out.segment;
  }
  return out;
}

/** A path normalized: valid nodes only, consecutive duplicates dropped. */
export function normalizeCablePath(path) {
  const out = [];
  for (const n of Array.isArray(path) ? path : []) {
    const q = normalizeCablePathNode(n);
    if (!q) continue;
    const a = out[out.length - 1]?.point;
    if (a && Math.hypot(q.point[0] - a[0], q.point[1] - a[1], q.point[2] - a[2]) < 1e-6) {
      // (the same point twice running: keep one, and its hook if it has one)
      if (q.hook && !out[out.length - 1].hook) out[out.length - 1] = q;
      continue;
    }
    out.push(q);
  }
  return out;
}

/** Cable parameters normalized, with other fields kept. */
export function normalizeCableParams(p = {}) {
  const src = p && typeof p === 'object' ? p : {};
  const name = typeof src.name === 'string' && src.name.trim() ? src.name.trim().slice(0, 120) : 'Cable';
  const kind = CABLE_KINDS.includes(src.kind) ? src.kind : 'cable';
  const diameter = finite(src.diameter) && +src.diameter > 0 ? +src.diameter : 0;
  const slack = finite(src.slack) && +src.slack > 0 ? +src.slack : 0;
  const colour = typeof src.colour === 'string' && HEX.test(src.colour) ? src.colour : CABLE_DEFAULT_COLOUR;
  const width = finite(src.width) && +src.width > 0 ? +src.width : 0;
  const profile = CABLE_PROFILES.includes(src.profile) ? src.profile : 'round';
  const material = CABLE_MATERIALS.includes(src.material) ? src.material : 'auto';
  return { ...src, name, kind, diameter, slack, colour, width, profile, material };
}

/** One strand normalized, or null when it has fewer than two distinct points. */
export function normalizeCableStrand(s) {
  if (Array.isArray(s)) s = { path: s };
  if (!s || typeof s !== 'object') return null;
  const path = normalizeCablePath(s.path ?? s.points);
  if (path.length < 2) return null;
  const out = { ...s, path };
  delete out.points;
  if (s.id != null && String(s.id).trim()) out.id = String(s.id).trim().slice(0, 80);
  else delete out.id;
  if (typeof s.name === 'string' && s.name.trim()) out.name = s.name.trim().slice(0, 120);
  else delete out.name;
  if (s.kind !== undefined) {
    if (CABLE_KINDS.includes(s.kind)) out.kind = s.kind;
    else delete out.kind;
  }
  if (s.diameter !== undefined) {
    if (finite(s.diameter) && +s.diameter >= 0) out.diameter = +s.diameter;
    else delete out.diameter;
  }
  if (s.slack !== undefined) {
    if (finite(s.slack) && +s.slack >= 0) out.slack = +s.slack;
    else delete out.slack;
  }
  if (s.colour !== undefined) {
    if (typeof s.colour === 'string' && HEX.test(s.colour)) out.colour = s.colour;
    else delete out.colour;
  }
  if (s.width !== undefined) {
    if (finite(s.width) && +s.width >= 0) out.width = +s.width;
    else delete out.width;
  }
  if (s.profile !== undefined) {
    if (CABLE_PROFILES.includes(s.profile)) out.profile = s.profile;
    else delete out.profile;
  }
  if (s.material !== undefined) {
    if (CABLE_MATERIALS.includes(s.material)) out.material = s.material;
    else delete out.material;
  }
  if (s.hang !== undefined) {
    const hg = normalizeHang(s.hang);
    if (hg) out.hang = hg;
    else delete out.hang;
  }
  return out;
}

/**
 * A cable scene object normalized: its params, its strands (each with its path nodes and hooks),
 * and its other fields kept. Accepts `cable.strands`, `strands`, or a single `cable.path`.
 */
export function normalizeCableNode(node) {
  if (!node || typeof node !== 'object' || node.type !== 'cable') return node;
  const raw = Array.isArray(node.cable?.strands)
    ? node.cable.strands
    : Array.isArray(node.strands)
      ? node.strands
      : Array.isArray(node.cable?.path)
        ? [{ path: node.cable.path }]
        : [];
  const strands = [];
  for (const s of raw) {
    const n = normalizeCableStrand(s);
    if (n) strands.push(n);
  }
  const out = { ...node, type: 'cable', params: normalizeCableParams(node.params), cable: { ...(node.cable ?? {}), strands } };
  if (!Array.isArray(node.cable?.strands)) delete out.cable.path;
  delete out.strands;
  if (node.rotation === undefined || !finite(node.rotation)) out.rotation = 0;
  return out;
}

/** Normalize every cable object in a scene (its objects and zones, children included), in place. */
export function normalizeCableNodesInScene(scene) {
  if (!scene || typeof scene !== 'object') return scene;
  const walk = (list) => {
    if (!Array.isArray(list)) return list;
    for (let i = 0; i < list.length; i++) {
      const o = list[i];
      if (!o || typeof o !== 'object') continue;
      let n = o;
      if (o.type === 'cable') n = normalizeCableNode(o);
      if (Array.isArray(n.children)) walk(n.children);
      list[i] = n;
    }
    return list;
  };
  walk(scene.objects);
  for (const z of Object.values(scene.zones ?? {})) if (z && typeof z === 'object') walk(z.objects);
  return scene;
}

/** A world point in the object's frame (for the cable helpers). */
export const toCableLocal = (p, o) => [r4(p[0] - o.ox), r4(p[1] - o.oy), r4(p[2] - o.oz)];

/** The object's origin in the world (as placeObject snaps it) and its turn matrix. */
export function cableFrame(node, h = 0.25) {
  const hh = h > 0 ? h : 0.25;
  const x = finite(node?.x) ? +node.x : 0;
  const z = finite(node?.z) ? +node.z : 0;
  return {
    ox: (Math.floor(x / hh) + 0.5) * hh,
    oz: (Math.floor(z / hh) + 0.5) * hh,
    oy: hh + (typeof node?.y === 'number' && finite(node.y) ? node.y : 0),
    R: rotationMatrix(node?.rotation, node?.tiltX, node?.tiltZ),
  };
}
export function cableLocalToWorld(node, local, h = 0.25) {
  const { ox, oy, oz, R } = cableFrame(node, h);
  return [r4(ox + R[0] * local[0] + R[1] * local[1] + R[2] * local[2]), r4(oy + R[3] * local[0] + R[4] * local[1] + R[5] * local[2]), r4(oz + R[6] * local[0] + R[7] * local[1] + R[8] * local[2])];
}
export function worldToCableLocal(node, p, h = 0.25) {
  const { ox, oy, oz, R } = cableFrame(node, h);
  const d = [p[0] - ox, p[1] - oy, p[2] - oz];
  return [r4(R[0] * d[0] + R[3] * d[1] + R[6] * d[2]), r4(R[1] * d[0] + R[4] * d[1] + R[7] * d[2]), r4(R[2] * d[0] + R[5] * d[1] + R[8] * d[2])];
}
