/**
 * The shared cable commands (FEAT-394, FEAT-397, FEAT-406, FEAT-407, FEAT-400): one place for
 * the changes the editor and the assistant make to a cable scene object (models/cable.js,
 * files/cableData.js). Pure logic, no DOM: the assistant's plans and the tests use them.
 *
 *   createCableNode(args, h)            a new cable object from world points, strands and hooks
 *   editCableNode(node, args)           change params (or one strand's overrides)
 *   addPathNodesToCable(node, points, opts, h)   append world points to a strand's path
 *   addCableHook(node, args, h)         set a hook on a path node (by index or the nearest to a point)
 *   removeCableHook(node, args, h)      remove the explicit hook on a path node
 *   splitCableNode(node, args, h)       split a multi-strand cable into separate cables (or a path at a node)
 *   parseBlenderCables(data, opts)      read Blender cable paths (JSON: points in Blender coordinates)
 *   cableWorldPoints(node, h)           all a cable's points in world coordinates
 *   worldToCableLocal / cableLocalToWorld  the object's frame (snapped origin, rotation and tilt as placeObject)
 */
import { CABLE_KINDS, CABLE_PROFILES, CABLE_MATERIALS, normalizeCableNode, normalizeCableParams, normalizeCableHook, cableFrame, cableLocalToWorld, worldToCableLocal } from '../files/cableData.js';
import { cableObjectFromStrands, cableObject, strandParams } from '../models/cable.js';
import { findSceneObject, objectRef, worldToObject, attachNode, curveNode, curveStretchNodes } from '../objects/cableSources.js';
import { insertAt, hangDropEnd } from '../objects/cableShapes.js';
import { normalizeHang } from '../files/cableData.js';
export { cableFrame, cableLocalToWorld, worldToCableLocal };

const r4 = (v) => Math.round(v * 1e4) / 1e4;
const finite = (v) => Number.isFinite(+v);
const HEX = /^#[0-9a-f]{6}$/i;
const clone = (v) => JSON.parse(JSON.stringify(v));
const vec3 = (v) => (Array.isArray(v) && v.length >= 3 && v.slice(0, 3).every(finite) ? v.slice(0, 3).map(Number) : null);

function pointsOf(list, what = 'points') {
  const pts = [];
  for (const q of Array.isArray(list) ? list : []) {
    const p = vec3(Array.isArray(q) ? q : q?.point ?? q?.p);
    if (p) pts.push(p);
  }
  if (!pts.length) throw new Error(`${what}: at least two [x, y, z] world points (metres).`);
  return pts;
}

/** Validate the fields of a cable (or one strand) from a tool's arguments; returns only what is given. */
export function cableFieldPatch(a = {}, what = 'Cable') {
  const out = {};
  const name = a.rename !== undefined ? a.rename : a.name;
  if (name !== undefined) {
    const s = String(name).trim().slice(0, 120);
    if (!s) throw new Error('name must not be empty.');
    out.name = s;
  }
  if (a.kind !== undefined) {
    if (!CABLE_KINDS.includes(a.kind)) throw new Error(`kind must be one of ${CABLE_KINDS.join(', ')}.`);
    out.kind = a.kind;
  }
  if (a.diameter !== undefined) {
    if (!(finite(a.diameter) && +a.diameter >= 0 && +a.diameter <= 0.5)) throw new Error('diameter must be 0..0.5 m (0: the kind’s).');
    out.diameter = +a.diameter;
  }
  if (a.slack !== undefined) {
    if (!(finite(a.slack) && +a.slack >= 0 && +a.slack <= 50)) throw new Error('slack must be 0..50 m.');
    out.slack = +a.slack;
  }
  if (a.colour !== undefined) {
    if (!HEX.test(String(a.colour))) throw new Error('colour must be #rrggbb.');
    out.colour = String(a.colour);
  }
  if (a.width !== undefined) {
    if (!(finite(a.width) && +a.width >= 0 && +a.width <= 0.5)) throw new Error('width must be 0..0.5 m (0: the diameter or the kind’s).');
    out.width = +a.width;
  }
  if (a.profile !== undefined) {
    if (!CABLE_PROFILES.includes(a.profile)) throw new Error(`profile must be one of ${CABLE_PROFILES.join(', ')}.`);
    out.profile = a.profile;
  }
  if (a.material !== undefined) {
    if (!CABLE_MATERIALS.includes(a.material)) throw new Error(`material must be one of ${CABLE_MATERIALS.join(', ')}.`);
    out.material = a.material;
  }
  if (!Object.keys(out).length) throw new Error(`${what}: give name, kind, diameter, width, slack, colour, profile or material.`);
  return out;
}

/** World world points + optional hooks -> strands input for cableObjectFromStrands. */
function worldStrand(points, hooks, extra = {}) {
  const P = pointsOf(points);
  if (P.length < 2) throw new Error('Cable needs points: at least two [x, y, z] world points (metres).');
  const path = P.map((q, i) => {
    const hk = Array.isArray(hooks) ? hooks[i] : hooks && typeof hooks === 'object' ? hooks[i] ?? hooks[String(i)] : undefined;
    return { point: q, ...(hk !== undefined ? { hook: hk } : {}) };
  });
  return { ...extra, path };
}

/** A new cable scene object from assistant/tool arguments: points (one strand), or strands, and hooks. */
export function createCableNode(args = {}, h = 0.25) {
  const { points, nodes, hooks, strands, rotation, ...rest } = args;
  const ptsIn = points ?? nodes;
  const opts = {};
  if (rest.name !== undefined || rest.rename !== undefined) opts.name = cableFieldPatch({ name: rest.name, rename: rest.rename }).name;
  for (const k of ['kind', 'diameter', 'slack', 'colour', 'width', 'profile', 'material']) if (rest[k] !== undefined) opts[k] = cableFieldPatch({ [k]: rest[k] })[k];
  if (finite(rotation)) opts.rotation = +rotation;
  if (Array.isArray(strands) && strands.length) {
    const list = strands.map((s, k) => {
      if (!s || typeof s !== 'object') throw new Error(`strand ${k + 1}: an object with points (and optional hooks, name, kind, diameter, slack, colour).`);
      const extra = {};
      if (s.id !== undefined && String(s.id).trim()) extra.id = String(s.id).trim().slice(0, 80);
      if (s.name !== undefined) extra.name = cableFieldPatch({ name: s.name }, `strand ${k + 1}`).name;
      for (const f of ['kind', 'diameter', 'slack', 'colour', 'width', 'profile', 'material']) if (s[f] !== undefined) extra[f] = cableFieldPatch({ [f]: s[f] }, `strand ${k + 1}`)[f];
      return worldStrand(s.points ?? s.path, s.hooks, extra);
    });
    return cableObjectFromStrands(list, h, opts);
  }
  if (!Array.isArray(ptsIn)) throw new Error('Cable needs points: at least two [x, y, z] world points (metres), or strands.');
  // keep point-node fields (source, attach, extra hook data) when the caller gives node objects
  const pathNodes = ptsIn.map((q, i) => {
    if (Array.isArray(q)) {
      const p = vec3(q);
      const hk = Array.isArray(hooks) ? hooks[i] : hooks && typeof hooks === 'object' ? hooks[i] ?? hooks[String(i)] : undefined;
      return p ? { point: p, ...(hk != null ? { hook: hk } : {}) } : null;
    }
    if (q && typeof q === 'object') {
      const p = vec3(q.point ?? q.p);
      if (!p) return null;
      const hk = Array.isArray(hooks) ? hooks[i] : hooks && typeof hooks === 'object' ? hooks[i] ?? hooks[String(i)] : undefined;
      return { ...q, point: p, ...(hk != null ? { hook: hk } : {}) };
    }
    return null;
  }).filter(Boolean);
  if (pathNodes.length < 2) throw new Error('Cable needs points: at least two [x, y, z] world points (metres).');
  return cableObject(pathNodes, h, opts);
}


/** All of a cable's path points in world coordinates (for a ghost or a report). */
export function cableWorldPoints(node, h = 0.25) {
  const c = normalizeCableNode(node);
  const out = [];
  for (const S of c?.cable?.strands ?? []) for (const n of S.path) out.push(cableLocalToWorld(c, n.point, h));
  return out;
}

/** Copy a normalized cable back into the same node object (so scene references stay). */
function replaceNode(node, norm) {
  for (const k of Object.keys(node)) delete node[k];
  Object.assign(node, norm);
  return node;
}

/** Change a cable's params, or one strand's overrides (`strand`, `clear`). → changed descriptions. */
export function editCableNode(node, args = {}) {
  const before = normalizeCableNode(clone(node));
  if (!before || before.type !== 'cable') throw new Error('That object is not a cable.');
  const changed = [];
  if (args.strand !== undefined) {
    const k = Number(args.strand);
    const S = before.cable.strands[k];
    if (!Number.isInteger(k) || !S) throw new Error(`No strand ${args.strand} (the cable has ${before.cable.strands.length}).`);
    if (args.clear) {
      for (const f of ['name', 'kind', 'diameter', 'slack', 'colour', 'width', 'profile', 'material']) {
        if (S[f] !== undefined) {
          changed.push(`strand ${k + 1}: ${f} ${JSON.stringify(S[f])} → the cable’s`);
          delete S[f];
        }
      }
      if (!changed.length) throw new Error(`Strand ${k + 1} has no overrides to clear.`);
    } else {
      const patch = cableFieldPatch({ ...(args.rename !== undefined ? { rename: args.rename } : {}), ...(args.kind !== undefined ? { kind: args.kind } : {}), ...(args.diameter !== undefined ? { diameter: args.diameter } : {}), ...(args.slack !== undefined ? { slack: args.slack } : {}), ...(args.colour !== undefined ? { colour: args.colour } : {}), ...(args.width !== undefined ? { width: args.width } : {}), ...(args.profile !== undefined ? { profile: args.profile } : {}), ...(args.material !== undefined ? { material: args.material } : {}) }, `strand ${k + 1}`);
      for (const [f, v] of Object.entries(patch)) {
        const was = S[f];
        S[f] = v;
        changed.push(`strand ${k + 1}: ${f} ${JSON.stringify(was)} → ${JSON.stringify(v)}`);
      }
    }
  } else {
    const patch = cableFieldPatch({ ...(args.rename !== undefined ? { rename: args.rename } : {}), ...(args.kind !== undefined ? { kind: args.kind } : {}), ...(args.diameter !== undefined ? { diameter: args.diameter } : {}), ...(args.slack !== undefined ? { slack: args.slack } : {}), ...(args.colour !== undefined ? { colour: args.colour } : {}), ...(args.width !== undefined ? { width: args.width } : {}), ...(args.profile !== undefined ? { profile: args.profile } : {}), ...(args.material !== undefined ? { material: args.material } : {}), ...(args.name !== undefined ? { name: args.name } : {}) });
    for (const [f, v] of Object.entries(patch)) {
      const was = before.params[f];
      if (JSON.stringify(was) === JSON.stringify(v) && (f !== 'name' || args.name === undefined)) continue;
      before.params[f] = v;
      changed.push(`${f} ${JSON.stringify(was)} → ${JSON.stringify(v)}`);
    }
    if (!changed.length) throw new Error('Nothing to change: the values are already so.');
  }
  replaceNode(node, normalizeCableNode(before));
  return changed;
}

/**
 * Edit many cables at once (FEAT-403): width, profile, material, colour, diameter, kind, slack
 * (or rename) in one call. Each cable changes in place; bad values throw before any change.
 * → the list of changes (cable name: field ...), or throws when nothing differs.
 */
export function editCablesNodes(nodes, args = {}) {
  const list = (Array.isArray(nodes) ? nodes : []).filter((n) => n && n.type === 'cable');
  if (!list.length) throw new Error('No cables to edit.');
  const fields = ['kind', 'diameter', 'width', 'slack', 'colour', 'profile', 'material'];
  const patch = cableFieldPatch({ ...(args.rename !== undefined ? { rename: args.rename } : {}), ...(args.name !== undefined ? { name: args.name } : {}), ...Object.fromEntries(fields.filter((f) => args[f] !== undefined).map((f) => [f, args[f]])) });
  const changed = [];
  for (const node of list) {
    const before = normalizeCableNode(clone(node));
    if (!before || before.type !== 'cable') continue;
    let any = false;
    const label = before.params.name ?? 'Cable';
    for (const [f, v] of Object.entries(patch)) {
      const was = before.params[f];
      if (JSON.stringify(was) === JSON.stringify(v)) continue;
      before.params[f] = v;
      any = true;
      changed.push(`${label}: ${f} ${JSON.stringify(was)} → ${JSON.stringify(v)}`);
    }
    if (any) replaceNode(node, normalizeCableNode(before));
  }
  if (!changed.length) throw new Error('Nothing to change: the cables already have those values.');
  return changed;
}

/** Append world points (and optional hooks) to a strand's path. → { strand, added, path }. */
export function addPathNodesToCable(node, points, opts = {}, h = 0.25) {
  const norm = normalizeCableNode(clone(node));
  if (!norm || norm.type !== 'cable') throw new Error('That object is not a cable.');
  const k = opts.strand === undefined ? 0 : Number(opts.strand);
  if (!Number.isInteger(k) || k < 0) throw new Error('strand must be a path index 0, 1, …');
  let S = norm.cable.strands[k];
  if (!S) {
    if (k === norm.cable.strands.length) {
      S = { path: [] };
      norm.cable.strands.push(S);
    } else throw new Error(`No strand ${k} (the cable has ${norm.cable.strands.length}).`);
  }
  const raw = (Array.isArray(points) ? points : []).map((q) => (Array.isArray(q) ? { point: vec3(q) } : q && typeof q === 'object' ? { ...q, point: vec3(q.point ?? q.p) } : null)).filter((q) => q?.point);
  if (!raw.length) throw new Error('addPathNodes needs points: at least one [x, y, z] world point.');
  const hooks = opts.hooks;
  for (let i = 0; i < raw.length; i++) {
    const hkRaw = Array.isArray(hooks) ? hooks[i] : hooks && typeof hooks === 'object' ? hooks[i] ?? hooks[String(i)] : raw[i].hook;
    const local = worldToCableLocal(norm, raw[i].point, h);
    const item = { ...raw[i], point: local };
    if (hkRaw != null) {
      const hk = normalizeCableHook(hkRaw);
      if (!hk) throw new Error(`hook ${i + 1}: type must be anchor, object, load or free.`);
      if (hk.at) hk.at = worldToCableLocal(norm, hk.at, h);
      item.hook = hk;
    }
    S.path.push(item);
  }
  const out = normalizeCableNode(norm);
  replaceNode(node, out);
  return { strand: k, added: raw.length, path: out.cable.strands[k].path.length };
}

/** The path node of a command: by `point` index, or the one nearest to the world point `near`. */
function findPathNode(node, a, h) {
  const k = a.strand === undefined ? 0 : Number(a.strand);
  const S = node.cable.strands[k];
  if (!Number.isInteger(k) || !S) throw new Error(`No strand ${a.strand ?? 0} (the cable has ${node.cable.strands.length}).`);
  if (a.point !== undefined) {
    const i = Number(a.point);
    if (!Number.isInteger(i) || i < 0 || i >= S.path.length) throw new Error(`No path node ${a.point} on strand ${k} (it has ${S.path.length} points: 0 to ${S.path.length - 1}).`);
    return { k, S, i };
  }
  if (a.near !== undefined) {
    const p = vec3(a.near);
    if (!p) throw new Error('near must be [x, y, z] in world metres.');
    const q = worldToCableLocal(node, p, h);
    let best = 0, bd = Infinity;
    S.path.forEach((n, i) => {
      const d = Math.hypot(n.point[0] - q[0], n.point[1] - q[1], n.point[2] - q[2]);
      if (d < bd) { bd = d; best = i; }
    });
    return { k, S, i: best };
  }
  throw new Error('Give point (the path node index) or near ([x, y, z] world point).');
}

/** Add or change a hook on a path node: anchor, object, load or free. */
export function addCableHook(node, a = {}, h = 0.25) {
  const norm = normalizeCableNode(clone(node));
  if (!norm || norm.type !== 'cable') throw new Error('That object is not a cable.');
  const { k, S, i } = findPathNode(norm, a, h);
  const raw = { ...(a.hook && typeof a.hook === 'object' ? a.hook : {}) };
  for (const f of ['type', 'load', 'kg', 'mass', 'strength', 'voxel', 'object', 'at']) if (a[f] !== undefined) raw[f] = a[f];
  if (raw.type === undefined) raw.type = raw.load != null || raw.kg != null || raw.mass != null ? 'load' : 'anchor';
  if (String(raw.type).toLowerCase() === 'object' && (raw.object == null || raw.object === '')) throw new Error('An object hook needs object (the target object id or name).');
  const hk = normalizeCableHook(raw);
  if (!hk) throw new Error('hook type must be anchor, object, load or free.');
  if (hk.at) {
    if (!vec3(hk.at)) throw new Error('at must be [x, y, z] in world metres.');
    hk.at = worldToCableLocal(norm, hk.at, h);
  }
  S.path[i].hook = hk;
  const out = normalizeCableNode(norm);
  replaceNode(node, out);
  return { strand: k, index: i, hook: hk, path: out.cable.strands[k].path.length };
}

/** Remove the explicit hook on a path node (it becomes a plain anchored point again). */
export function removeCableHook(node, a = {}, h = 0.25) {
  const norm = normalizeCableNode(clone(node));
  if (!norm || norm.type !== 'cable') throw new Error('That object is not a cable.');
  const { k, S, i } = findPathNode(norm, a, h);
  const had = S.path[i].hook;
  if (!had) throw new Error(`No hook at path node ${i} on strand ${k} (it is a plain anchor).`);
  delete S.path[i].hook;
  const out = normalizeCableNode(norm);
  replaceNode(node, out);
  return { strand: k, index: i, removed: had, path: out.cable.strands[k].path.length };
}

/**
 * Split a cable: several strands -> one cable each (the original replaced unless keepBundle);
 * one strand -> two cables at path node `at` (a path with 3 or more points, 1 ≤ at ≤ n-2).
 * → { nodes, split: 'strands' | 'path', keepOriginal }.
 */
/** Append one or more strands to a cable. spec: a strand object or array of them, or { points, hooks, ...overrides } (also strands). Returns { strand, added, path, strands } (or strands: [...] for several). */
export function addStrandToCable(node, spec = {}, opts = {}, h = 0.25) {
  if (Array.isArray(spec)) spec = { points: spec, ...(opts && typeof opts === 'object' && !Array.isArray(opts) ? opts : {}) };
  if (typeof opts === 'number') { h = opts; opts = {}; }
  if (!(h > 0)) h = 0.25;
  if (!opts || typeof opts !== 'object' || Array.isArray(opts)) opts = {};
  const norm = normalizeCableNode(clone(node));
  if (!norm || norm.type !== 'cable') throw new Error('That object is not a cable.');
  const structural = new Set(['points', 'path', 'nodes', 'hooks', 'strands', 'insert', 'strand']);
  const baseOverrides = {};
  for (const [k, v] of Object.entries(spec ?? {})) if (!structural.has(k)) baseOverrides[k] = v;
  const rawSpecs = Array.isArray(spec?.strands) ? spec.strands : [spec ?? {}];
  const added = [];
  for (const raw of rawSpecs) {
    const s = (raw && typeof raw === 'object' ? { ...baseOverrides, ...raw } : { ...baseOverrides });
    const ptsIn = s.points ?? s.path ?? s.nodes;
    const hooks = s.hooks ?? spec?.hooks ?? opts.hooks;
    if (!Array.isArray(ptsIn)) throw new Error('A strand needs points: at least two [x, y, z] world points (metres).');
    const rawNodes = ptsIn.map((q, i) => {
      if (Array.isArray(q)) {
        const p = vec3(q);
        const hk = Array.isArray(hooks) ? hooks[i] : hooks && typeof hooks === 'object' ? hooks[i] ?? hooks[String(i)] : undefined;
        return p ? { point: p, ...(hk != null ? { hook: hk } : {}) } : null;
      }
      if (q && typeof q === 'object') {
        const p = vec3(q.point ?? q.p ?? [q.x, q.y, q.z]);
        if (!p) return null;
        const hk = q.hook !== undefined ? q.hook : (Array.isArray(hooks) ? hooks[i] : hooks && typeof hooks === 'object' ? hooks[i] ?? hooks[String(i)] : undefined);
        return { ...q, point: p, ...(hk != null ? { hook: hk } : {}) };
      }
      return null;
    }).filter((q) => q?.point);
    if (rawNodes.length < 2) throw new Error('A strand needs points: at least two [x, y, z] world points (metres).');
    const path = rawNodes.map((n) => {
      const local = worldToCableLocal(norm, n.point, h);
      const item = { ...n, point: local };
      if (n.hook != null) {
        const hk = normalizeCableHook(n.hook);
        if (!hk) delete item.hook;
        else {
          if (hk.at) hk.at = worldToCableLocal(norm, hk.at, h);
          item.hook = hk;
        }
      } else delete item.hook;
      return item;
    });
    // overrides
    const extra = {};
    if (s.id !== undefined && String(s.id).trim()) extra.id = String(s.id).trim().slice(0, 80);
    const fieldArgs = { ...s };
    if (s.rename !== undefined) fieldArgs.name = s.rename;
    if (s.strandName !== undefined) fieldArgs.name = s.strandName;
    const fieldEntries = Object.entries(fieldArgs).filter(([k]) => ['name', 'rename', 'kind', 'diameter', 'slack', 'colour', 'width', 'profile', 'material'].includes(k));
    const overrides = {};
    if (fieldEntries.length) {
      Object.assign(overrides, cableFieldPatch(Object.fromEntries(fieldEntries), 'Strand'));
    }
    delete overrides.rename;
    const strand = { ...overrides, path };
    if (extra.id) strand.id = extra.id;
    const idxRaw = s.insert ?? spec?.insert ?? opts.insert;
    const idx = idxRaw === undefined ? norm.cable.strands.length : Number(idxRaw);
    if (!Number.isInteger(idx) || idx < 0 || idx > norm.cable.strands.length) throw new Error(`insert must be 0 to ${norm.cable.strands.length}.`);
    norm.cable.strands.splice(idx, 0, strand);
    added.push({ strand: idx, path: path.length });
  }
  const out = normalizeCableNode(norm);
  replaceNode(node, out);
  const indices = added.map((a) => a.strand);
  if (added.length === 1) return { strand: indices[0], added: added[0].path, path: added[0].path, strands: out.cable.strands.length, strandIndices: indices };
  return { strand: indices[indices.length - 1], strandIndices: indices, added: added.reduce((n, a) => n + a.path, 0), path: added.reduce((n, a) => n + a.path, 0), strands: out.cable.strands.length };
}

/** Remove a strand from a cable by index. */
export function removeStrandFromCable(node, index = 0, h = 0.25) {
  let idx = index;
  if (idx && typeof idx === 'object' && !Array.isArray(idx)) idx = idx.strand ?? idx.index ?? idx.id ?? 0;
  const norm = normalizeCableNode(clone(node));
  if (!norm || norm.type !== 'cable') throw new Error('That object is not a cable.');
  const k = Number(idx);
  if (!Number.isInteger(k) || k < 0 || k >= norm.cable.strands.length) throw new Error(`No strand ${idx} (the cable has ${norm.cable.strands.length}).`);
  if (norm.cable.strands.length <= 1) throw new Error('A cable needs at least one strand.');
  const removed = norm.cable.strands.splice(k, 1)[0];
  const out = normalizeCableNode(norm);
  replaceNode(node, out);
  return { strand: k, removed: true, strands: out.cable.strands.length, name: removed?.name };
}

// aliases
/** Remove one path node from a strand (a strand keeps at least two points). */
export function removePathNodeFromCable(node, strand = 0, index = 0, h = 0.25) {
  if (typeof strand === 'object' && strand !== null) {
    index = strand.index ?? strand.point ?? index;
    strand = strand.strand ?? 0;
  }
  const norm = normalizeCableNode(clone(node));
  if (!norm || norm.type !== 'cable') throw new Error('That object is not a cable.');
  const k = Number(strand);
  const S = norm.cable.strands[k];
  if (!S) throw new Error(`No strand ${strand} (the cable has ${norm.cable.strands.length}).`);
  const i = Number(index);
  if (!Number.isInteger(i) || i < 0 || i >= S.path.length) throw new Error(`No path node ${index} (strand ${k + 1} has ${S.path.length}).`);
  if (S.path.length <= 2) throw new Error('A strand needs at least two points.');
  S.path.splice(i, 1);
  const out = normalizeCableNode(norm);
  replaceNode(node, out);
  return { strand: k, index: i, removed: true, path: out.cable.strands[k].path.length };
}

export const addCableStrand = addStrandToCable;
export const removeCableStrand = removeStrandFromCable;

export function splitCableNode(node, a = {}) {
  const norm = normalizeCableNode(clone(node));
  if (!norm || norm.type !== 'cable') throw new Error('That object is not a cable.');
  const strands = norm.cable.strands;
  const keepOriginal = a.keepBundle === true;
  if (strands.length > 1) {
    const nodes = strands.map((S, k) => {
      const params = normalizeCableParams(strandParams(norm.params, S));
      const name = S.name ?? (strands.length > 1 ? `${norm.params.name} ${k + 1}` : norm.params.name);
      return normalizeCableNode({
        ...clone({ ...norm, cable: undefined }),
        type: 'cable',
        params: { ...params, name },
        cable: {
          strands: [
            {
              ...(S.id !== undefined ? { id: S.id } : {}),
              ...(S.name !== undefined ? { name: S.name } : {}),
              path: clone(S.path),
            },
          ],
        },
      });
    });
    return { nodes, split: 'strands', keepOriginal };
  }
  if (!strands.length) throw new Error('The cable has no strands.');
  const S = strands[0];
  const at = a.at === undefined ? a.point : a.at;
  if (at === undefined || at === null) throw new Error('A one-strand cable splits at a path node: give at (path node index, 1 to points − 2). Or split a cable with several strands.');
  const i = Number(at);
  if (!Number.isInteger(i) || i < 1 || i > S.path.length - 2) throw new Error(`at must be a path node index from 1 to ${S.path.length - 2} (the cable has ${S.path.length} points; both pieces need two points).`);
  const mk = (path, suffix) => {
    const name = `${norm.params.name} ${suffix}`;
    return normalizeCableNode({
      ...clone({ ...norm, cable: undefined }),
      type: 'cable',
      params: { ...norm.params, name },
      cable: { strands: [{ ...(S.id !== undefined ? { id: `${S.id}-${suffix}` } : {}), path: clone(path) }] },
    });
  };
  return { nodes: [mk(S.path.slice(0, i + 1), 1), mk(S.path.slice(i), 2)], split: 'path', keepOriginal };
}

/** Decode a base64 data URL or raw base64 text (browser atob, Node's atob). */
function decodeText(src) {
  const text = String(src ?? '').trim();
  const m = /^data:([^;,]*)(;base64)?,([\s\S]*)$/i.exec(text);
  const raw = m ? m[3] : text;
  const isB64 = m ? !!m[2] : !/^[\[{\s]/.test(raw);
  if (!isB64) return { text: m ? decodeURIComponent(raw) : raw, mime: m?.[1] ?? null };
  let s;
  if (typeof atob === 'function') {
    const bin = atob(raw.replace(/\s+/g, ''));
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    s = new TextDecoder().decode(bytes);
  } else s = '';
  return { text: s, mime: m?.[1] ?? null, decoded: true };
}

function mapBlenderPoint(p, axis, scale) {
  const q = vec3(p);
  if (!q) return null;
  const s = scale > 0 ? scale : 1;
  if (axis === 'engine' || axis === 'none') return [q[0] * s, q[1] * s, q[2] * s];
  // Blender is Z-up (x right, y away, z up); the engine is Y-up (x east, y up, z south).
  return [q[0] * s, q[2] * s, -q[1] * s];
}

function mapBlenderHook(hk, axis, scale) {
  if (!hk || typeof hk !== 'object' || Array.isArray(hk)) return hk;
  const out = { ...hk };
  if (out.at !== undefined) {
    const p = mapBlenderPoint(out.at, axis, scale);
    if (p) out.at = p;
  }
  return out;
}

/**
 * Read Blender cable paths (baked curves): JSON `{ cables: [...] }` (or an array), each cable
 * `{ name, kind, diameter, slack, colour, points/hooks }` or `{ … , strands: [{ name?, kind?,
 * diameter?, slack?, colour?, points, hooks? }] }`. Points are [x, y, z] in Blender's Z-up
 * coordinates by default (axis 'blender': engine [x, z, −y]); axis 'engine' keeps them as they
 * are. `scale` multiplies the coordinates. → cable args for createCableNode.
 */
export function parseBlenderCables(data, opts = {}) {
  const axis = opts.axis === undefined ? 'blender' : String(opts.axis);
  if (!['blender', 'engine', 'none'].includes(axis)) throw new Error('axis must be blender or engine.');
  const scale = opts.scale === undefined ? 1 : +opts.scale;
  if (!(Number.isFinite(scale) && scale > 0 && scale <= 10000)) throw new Error('scale must be a positive number.');
  let raw = data;
  if (typeof raw === 'string') {
    try {
      raw = JSON.parse(raw);
    } catch (e) {
      throw new Error(`Blender import data is not JSON: ${e.message}`);
    }
  }
  const list = Array.isArray(raw) ? raw : Array.isArray(raw?.cables) ? raw.cables : raw?.type === 'cable' || Array.isArray(raw?.points) || Array.isArray(raw?.strands) ? [raw] : Array.isArray(raw?.objects) ? raw.objects.filter((o) => o?.type === 'cable' || Array.isArray(o?.points) || Array.isArray(o?.strands)) : [];
  if (!list.length) throw new Error('No cables in the Blender import data: give { cables: [{ name, points, … }] } (points in [x, y, z]).');
  const convPath = (s) => {
    const hooks = s.hooks;
    const rawPath = Array.isArray(s.points) ? s.points : Array.isArray(s.path) ? s.path : [];
    const path = [];
    for (let i = 0; i < rawPath.length; i++) {
      const q = rawPath[i];
      const src = Array.isArray(q) ? q : q?.point ?? q?.p;
      const p = mapBlenderPoint(src, axis, scale);
      if (!p) continue;
      const node = { point: p };
      const hkSrc = q && typeof q === 'object' && !Array.isArray(q) ? q.hook : Array.isArray(hooks) ? hooks[i] : hooks && typeof hooks === 'object' ? hooks[i] ?? hooks[String(i)] : undefined;
      if (hkSrc !== undefined) {
        const hk = mapBlenderHook(normalizeCableHook(hkSrc), axis, scale);
        if (hk) node.hook = hk;
      }
      path.push(node);
    }
    return path;
  };
  const out = [];
  for (let k = 0; k < list.length; k++) {
    const e = list[k];
    if (!e || typeof e !== 'object') continue;
    const src = { ...(e.params ?? {}), ...e };
    const base = {
      name: src.name ? String(src.name) : `Blender cable ${k + 1}`,
      ...(src.kind !== undefined ? { kind: src.kind } : {}),
      ...(src.diameter !== undefined ? { diameter: src.diameter } : {}),
      ...(src.slack !== undefined ? { slack: src.slack } : {}),
      ...(src.colour !== undefined ? { colour: src.colour } : {}),
      ...(src.rotation !== undefined ? { rotation: src.rotation } : {}),
    };
    const strandList = Array.isArray(e.strands) ? e.strands : Array.isArray(e.cable?.strands) ? e.cable.strands : null;
    if (strandList) {
      const strands = strandList.map((s, j) => {
        const path = convPath(s);
        if (path.length < 2) return null;
        const d = { name: s.name ?? `${base.name} ${j + 1}`, points: path.map((n) => n.point) };
        if (path.some((n) => n.hook)) d.hooks = path.map((n) => n.hook ?? null);
        for (const f of ['id', 'kind', 'diameter', 'slack', 'colour']) if (s[f] !== undefined) d[f] = s[f];
        return d;
      }).filter(Boolean);
      if (!strands.length) throw new Error(`Cable ${k + 1} (${base.name}) has no strand with at least two points.`);
      out.push({ ...base, strands });
    } else {
      const path = convPath({ points: e.points ?? e.path, hooks: e.hooks });
      if (path.length < 2) throw new Error(`Cable ${k + 1} (${base.name}) needs at least two points.`);
      out.push({ ...base, points: path.map((n) => n.point), ...(path.some((n) => n.hook) ? { hooks: path.map((n) => n.hook ?? null) } : {}) });
    }
  }
  if (!out.length) throw new Error('No valid cables in the Blender import data.');
  return out;
}

/** Blender import from a tool's arguments: `cables` (already parsed), or `data` (JSON text, data URL or base64). */
export function blenderImportArgs(a = {}) {
  const opts = { axis: a.axis, scale: a.scale };
  if (Array.isArray(a.cables)) return parseBlenderCables({ cables: a.cables }, opts);
  if (typeof a.data === 'string' && a.data.trim()) {
    const s = a.data.trim();
    if (/^[\[{]/.test(s)) return parseBlenderCables(s, opts);
    // a data URL or base64 of a .blend/.glb is not a cable JSON export
    const mime = /^data:([^;,]*)/i.exec(s)?.[1] ?? '';
    if (/\.blend$/i.test(String(a.fileName ?? '')) || /blend/i.test(mime)) {
      throw new Error('importBlenderCables reads a Blender cable JSON export (curves as points), not a .blend file. Export the curves’ points in Blender to JSON first, or pass cables [{ points }].');
    }
    const { text } = decodeText(s);
    if (!/^[\[{]/.test(text.trim())) throw new Error('importBlenderCables data is not a cable JSON export.');
    return parseBlenderCables(text, opts);
  }
  throw new Error('Give cables (a list of { name, points, … }) or data (the JSON export from Blender, as text, a data URL or base64); through MCP, file (a path on this machine).');
}

/* ---------------- WP-CABLES3: curves, edges, hanging, attach, segments, hooks anywhere ---------------- */

const kindsOnly = (a = {}) => {
  const opts = {};
  if (a.name !== undefined) opts.name = cableFieldPatch({ name: a.name }).name;
  for (const k of ['kind', 'diameter', 'slack', 'colour', 'width', 'profile', 'material']) if (a[k] !== undefined) opts[k] = cableFieldPatch({ [k]: a[k] })[k];
  return opts;
};

/**
 * A cable along a curve (FEAT-395): from t0 to t1 (0..1 along it; default its whole length) of a curve object
 * (a curve, a path, a patrol path, a lap: objects/cableSources.js curveOf), every node a curve node, so the
 * cable follows the curve when its points move. Or between two curves: `to` { curve, t } for its other end.
 */
export function cableFromCurve(scene, a = {}, h = 0.25) {
  const ref = a.curve ?? a.object ?? a.id;
  if (ref == null) throw new Error('Give curve: the curve object (its id or name).');
  if (!findSceneObject(scene, ref)) throw new Error(`No object ${String(ref)} in the scene.`);
  const t0 = finite(a.t0) ? Math.max(0, Math.min(1, +a.t0)) : 0;
  const t1 = finite(a.t1) ? Math.max(0, Math.min(1, +a.t1)) : 1;
  if (Math.abs(t1 - t0) < 1e-4 && a.to == null) throw new Error('t0 and t1 are the same point: give two points of the curve.');
  let nodes;
  if (a.to != null) {
    const to = a.to;
    if (!findSceneObject(scene, to.curve ?? to.object)) throw new Error(`No curve ${String(to.curve ?? to.object)} for the other end.`);
    nodes = [curveNode(scene, ref, t0, h), curveNode(scene, to.curve ?? to.object, finite(to.t) ? +to.t : 0, h)];
    if (a.hang) return createHangingCable(scene, { ...a, anchors: nodes }, h);
  } else nodes = curveStretchNodes(scene, ref, t0, t1, h);
  return cableObjectFromStrands([{ path: nodes }], h, { name: 'Cable on a curve', ...kindsOnly(a) });
}

/**
 * A cable laid along mesh edges (FEAT-397): its points (world) in order, each a node on the object they are
 * on (an edges node: it follows the object when it moves; no object, a plain point), pinned at each vertex
 * and its ends; closed: back to its first point (a loop).
 */
export function cableFromEdgePoints(scene, objRef, points, a = {}, h = 0.25) {
  const pts = pointsOf(points, 'edges');
  if (pts.length < 2) throw new Error('A cable along edges needs at least two vertices.');
  if (a.closed) pts.push(pts[0].slice());
  return cableObjectFromStrands([{ path: edgePointNodes(scene, objRef, pts, h) }], h, { name: 'Cable along edges', ...kindsOnly(a) });
}

/** An edge chain's vertices (world) as path nodes on the object they are on (each follows it), or plain points with none. */
export function edgePointNodes(scene, objRef, pts, h = 0.25, extra = {}) {
  const target = objRef != null ? findSceneObject(scene, objRef) : null;
  const ref = target ? objectRef(scene, target) : null;
  return pts.map((p, i) => {
    const n = target ? { point: p.slice(), source: { type: 'edges', object: ref, edges: [i], local: worldToObject(target, p, h) } } : { point: p.slice() };
    const hk = typeof extra.hook === 'function' ? extra.hook(i, pts.length) : extra.hook;
    if (hk != null) {
      const q = normalizeCableHook(hk);
      if (q) n.hook = q;
    }
    return n;
  });
}

/**
 * A hanging cable (FEAT-398) from one or more anchors: each { point (world), object? (it is hooked to that
 * object and follows it) } or a path node already made. Two or more: it hangs between them in its catenary
 * (hang.slack: a share of each span, the rules' by default); one: it hangs straight down `drop` m from it to a
 * free end (length: its whole length; coil: the rest coiled at its foot).
 */
export function createHangingCable(scene, a = {}, h = 0.25) {
  const list = Array.isArray(a.anchors) ? a.anchors : Array.isArray(a.points) ? a.points.map((p) => ({ point: p })) : [];
  if (!list.length) throw new Error('A hanging cable needs one anchor at least: anchors [{ point [x, y, z], object? }].');
  const nodes = list.map((q, i) => {
    const raw = Array.isArray(q) ? { point: q } : q;
    if (raw?.source || raw?.attach || raw?.hook) return clone(raw);
    const p = vec3(raw?.point ?? raw?.p);
    if (!p) throw new Error(`anchor ${i + 1}: point [x, y, z] (world metres).`);
    if (raw.object != null && scene) return attachNode(scene, p, raw.object, h);
    return { point: p };
  });
  const hang = normalizeHang({ slack: a.hangSlack ?? a.sag, length: a.length, coil: a.coil }) ?? {};
  if (nodes.length === 1) nodes.push({ point: hangDropEnd(nodes[0].point, a.drop), hook: { type: 'free' } });
  return cableObjectFromStrands([{ path: nodes, hang }], h, { name: 'Hanging cable', ...kindsOnly(a) });
}

/** A node's index on a strand by `point`, `end` ('start' | 'end') or `near` (a world point). */
function nodeIndex(norm, a, h) {
  const k = a.strand === undefined ? 0 : Number(a.strand);
  const S = norm.cable.strands[k];
  if (!Number.isInteger(k) || !S) throw new Error(`No strand ${a.strand ?? 0} (the cable has ${norm.cable.strands.length}).`);
  if (a.end === 'start' || a.end === 0) return { k, S, i: 0 };
  if (a.end === 'end' || a.end === 1) return { k, S, i: S.path.length - 1 };
  return findPathNode(norm, a, h);
}

/**
 * Attach a point of a cable to an object (FEAT-404): its end (`end`: start | end), a node (`point`) or the node
 * nearest `near`; at the world point `at` on the object (default where the node is). The node then follows
 * the object (attach + an object hook), and is drawn where the object takes it. `part` (WP-CABLES4): the name of a
 * part of the object (a mast, a yard, a door's leaf, a bone) it is on: followed in Play (sim/pinFollow.js).
 */
export function attachCablePoint(node, scene, a = {}, h = 0.25) {
  const norm = normalizeCableNode(clone(node));
  if (!norm || norm.type !== 'cable') throw new Error('That object is not a cable.');
  if (a.object == null) throw new Error('Give object: the object (its id or name) to attach the point to.');
  if (!findSceneObject(scene, a.object)) throw new Error(`No object ${String(a.object)} in the scene.`);
  const { k, S, i } = nodeIndex(norm, a, h);
  const world = vec3(a.at) ?? cableLocalToWorld(norm, S.path[i].point, h);
  // (a part of it by name, WP-CABLES4: followed in Play; partLocal, the point in the part's frame, when the editor picked it)
  const made = attachNode(scene, world, a.object, h, typeof a.part === 'string' && a.part.trim() ? { part: a.part, ...(a.partLocal ? { partLocal: a.partLocal } : {}) } : {});
  const hk = made.hook;
  S.path[i] = { ...S.path[i], point: worldToCableLocal(norm, world, h), attach: made.attach, source: made.source, hook: { ...hk, ...(hk.at ? { at: worldToCableLocal(norm, hk.at, h) } : {}) } };
  const out = normalizeCableNode(norm);
  replaceNode(node, out);
  return { strand: k, index: i, object: made.attach.object, ...(made.attach.part ? { part: made.attach.part } : {}) };
}

/** Let a point go of the object it is attached to (FEAT-404): a plain anchored point where it is. */
export function detachCablePoint(node, a = {}, h = 0.25) {
  const norm = normalizeCableNode(clone(node));
  if (!norm || norm.type !== 'cable') throw new Error('That object is not a cable.');
  const { k, S, i } = nodeIndex(norm, a, h);
  const n = S.path[i];
  if (!n.attach && n.hook?.type !== 'object' && n.source?.type !== 'attach') throw new Error(`Path node ${i} is not attached to an object.`);
  delete n.attach;
  delete n.source;
  if (n.hook?.type === 'object') delete n.hook;
  replaceNode(node, normalizeCableNode(norm));
  return { strand: k, index: i };
}

/** Hold the stretch from a node to the next along what it lies on (FEAT-404: a straight segment; several running: bent), or let it go (on false). */
export function setCableSegment(node, a = {}, h = 0.25) {
  const norm = normalizeCableNode(clone(node));
  if (!norm || norm.type !== 'cable') throw new Error('That object is not a cable.');
  const { k, S, i } = nodeIndex(norm, a, h);
  if (i >= S.path.length - 1) throw new Error('A segment runs from a node to the next: not from the last node.');
  const on = a.on !== false;
  if (on) S.path[i].segment = true;
  else delete S.path[i].segment;
  replaceNode(node, normalizeCableNode(norm));
  return { strand: k, from: i, to: i + 1, on };
}

/**
 * A hook anywhere along a cable (FEAT-407): at the point of the strand nearest the world point `near` (or `s` m
 * along it): a node put in there (or the node already there) given the hook (anchor, load kg, object, free).
 */
export function insertCableHook(node, a = {}, h = 0.25) {
  const norm = normalizeCableNode(clone(node));
  if (!norm || norm.type !== 'cable') throw new Error('That object is not a cable.');
  const k = a.strand === undefined ? 0 : Number(a.strand);
  const S = norm.cable.strands[k];
  if (!Number.isInteger(k) || !S) throw new Error(`No strand ${a.strand ?? 0} (the cable has ${norm.cable.strands.length}).`);
  let p;
  if (vec3(a.near)) p = worldToCableLocal(norm, vec3(a.near), h);
  else if (finite(a.s)) {
    const pts = S.path.map((n) => n.point);
    let acc = 0;
    p = pts[pts.length - 1];
    for (let i = 1; i < pts.length; i++) {
      const L = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1], pts[i][2] - pts[i - 1][2]);
      if (acc + L >= +a.s) {
        const u = L > 0 ? (+a.s - acc) / L : 0;
        p = pts[i - 1].map((v, q) => r4(v + (pts[i][q] - v) * u));
        break;
      }
      acc += L;
    }
  } else throw new Error('Give near ([x, y, z] world point on the cable) or s (m along it).');
  const raw = { type: a.type ?? (a.load != null ? 'load' : 'anchor') };
  for (const f of ['load', 'strength', 'voxel', 'object']) if (a[f] !== undefined) raw[f] = a[f];
  if (raw.type === 'object' && raw.object == null) throw new Error('An object hook needs object (the target object id or name).');
  const hk = normalizeCableHook(raw);
  if (!hk) throw new Error('hook type must be anchor, object, load or free.');
  const r = insertAt(S.path, p, (n) => n.point, (q) => ({ point: q, hookAdded: true }));
  S.path = r.path;
  S.path[r.index] = { ...S.path[r.index], hook: hk };
  const out = normalizeCableNode(norm);
  replaceNode(node, out);
  return { strand: k, index: r.index, added: r.added, hook: hk, path: out.cable.strands[k].path.length };
}

/**
 * A hook taken off (FEAT-407): a node that was put in for its hook goes with it; on a hanging strand an inner
 * node is let hang free; elsewhere the node is a plain anchor again (removeCableHook).
 */
export function removeCableHookAt(node, a = {}, h = 0.25) {
  const norm = normalizeCableNode(clone(node));
  if (!norm || norm.type !== 'cable') throw new Error('That object is not a cable.');
  const { k, S, i } = findPathNode(norm, a, h);
  const n = S.path[i];
  const inner = i > 0 && i < S.path.length - 1;
  let what;
  if (n.hookAdded && inner) {
    S.path.splice(i, 1);
    what = 'node';
  } else if (S.hang && inner) {
    if (n.hook?.type === 'free') throw new Error(`No hook at path node ${i}: it hangs free.`);
    n.hook = { type: 'free' };
    what = 'free';
  } else {
    if (!n.hook) throw new Error(`No hook at path node ${i} on strand ${k} (it is a plain anchor).`);
    delete n.hook;
    what = 'anchor';
  }
  const out = normalizeCableNode(norm);
  replaceNode(node, out);
  return { strand: k, index: i, removed: what, path: out.cable.strands[k].path.length };
}

/** Change how a strand hangs (FEAT-398): hang { slack, length, coil }, or false to lay it straight again. */
export function setCableHang(node, a = {}) {
  const norm = normalizeCableNode(clone(node));
  if (!norm || norm.type !== 'cable') throw new Error('That object is not a cable.');
  const k = a.strand === undefined ? 0 : Number(a.strand);
  const S = norm.cable.strands[k];
  if (!S) throw new Error(`No strand ${a.strand ?? 0}.`);
  if (a.hang === false) delete S.hang;
  else S.hang = normalizeHang({ ...(S.hang ?? {}), ...(a.hang ?? {}) }) ?? {};
  replaceNode(node, normalizeCableNode(norm));
  return { strand: k, hang: S.hang ?? null };
}
