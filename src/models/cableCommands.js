/**
 * The shared cable commands (FEAT-394, FEAT-397, FEAT-406, FEAT-407, FEAT-400): one place for
 * the changes the editor and the assistant make to a cable scene object (models/cable.js,
 * models/cableData.js). Pure logic, no DOM: the assistant's plans and the tests use them.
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
import { CABLE_KINDS, CABLE_PROFILES, CABLE_MATERIALS, normalizeCableNode, normalizeCableParams, normalizeCableHook, cableFrame, cableLocalToWorld, worldToCableLocal } from './cableData.js';
import { cableObjectFromStrands, cableObject, strandParams } from './cable.js';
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
