/**
 * A cable placed in the scene (FEAT-394): a generic cable of any kind of the line simulation
 * (sim/lines.js LINE_KINDS: steel cable, wire rope, chain, rope, cord), laid through points on the
 * geometry. The points are kept in the object's own frame (`cable.strands[k].path`, each a point
 * node `{ point: [x, y, z], hook? }`), so the cable follows the geometry it is attached to and sags
 * between its hooks. It has no voxels: render/ropes.js draws it from the line simulation
 * (world.lines), with a small marker at each hook.
 *
 * The data model is normalized in files/cableData.js (pure, shared with the scene files on save
 * and load). `compileCableLines` turns each strand into one line descriptor for sim/lines.js
 * (`addBuiltNets` in sim/hangingCloth.js calls makeLine, setPin and addLoad).
 *
 * Placed in Edit world with the 🔌 Cable tool (editor/cableTool.js: click the geometry for each
 * point, Enter to finish) or by the assistant's addCable (editor/assistantSceneTools.js).
 */
import { LINE_KINDS } from '../sim/lines.js';
import { CABLE_KINDS, CABLE_PROFILES, CABLE_MATERIALS, CABLE_DEFAULT_COLOUR, normalizeCableNode, normalizeCableParams, normalizeCableHook, normalizeCablePath, toCableLocal } from '../files/cableData.js';
import { resolveCableNode, cableFollowOf } from '../objects/cableSources.js';
import { hangLayout, segmentPins } from '../objects/cableShapes.js';

export { CABLE_KINDS, CABLE_PROFILES, CABLE_MATERIALS, normalizeCableNode, normalizeCableParams, normalizeCableHook, normalizeCablePath } from '../files/cableData.js';

const HEX = /^#[0-9a-f]{6}$/i;
const r4 = (v) => Math.round(v * 1e4) / 1e4;
const finite = (v) => Number.isFinite(+v);
const vec3 = (v) => (Array.isArray(v) && v.length >= 3 && v.slice(0, 3).every(finite) ? v.slice(0, 3).map(Number) : null);

/** The kind object of the line simulation for a cable's params: diameter scales the weight, strength and stiffness. */
export function cableKind(p = {}) {
  const K = LINE_KINDS[p.kind] ?? LINE_KINDS.cable;
  // (FEAT-403: width and diameter both size the cable; width is the drawn cross-section when given)
  const d = +p.width > 0 ? +p.width : +p.diameter > 0 ? +p.diameter : K.d;
  const s = d / K.d;
  const out = {
    ...K,
    name: p.kind in LINE_KINDS ? p.kind : 'cable',
    d,
    kgm: K.kgm * s * s,
    breakN: K.breakN * s * s,
    EA: K.EA * s * s,
    EI: (K.EI ?? 0) * s * s * s * s,
    profile: CABLE_PROFILES.includes(p.profile) ? p.profile : 'round',
    material: CABLE_MATERIALS.includes(p.material) ? p.material : 'auto',
  };
  if (out.material === 'steel' || out.material === 'iron') out.metal = true;
  else if (['hemp', 'nylon', 'plastic'].includes(out.material)) out.metal = false;
  if (out.profile === 'flat' && !K.look?.includes('chain')) out.look = out.look === 'wire' ? 'wire' : 'cord';
  if (out.profile === 'tube') out.look = 'cord';
  if (typeof p.colour === 'string' && HEX.test(p.colour)) out.color = p.colour;
  return out;
}

/** A cable's path length through its points (m). */
export function pathLength(pts) {
  let L = 0;
  for (let i = 1; i < pts.length; i++) L += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1], pts[i][2] - pts[i - 1][2]);
  return L;
}

/** A strand's own parameters: the cable's, overridden by the strand's fields where it has them. */
export function strandParams(params, strand) {
  const p = { ...normalizeCableParams(params) };
  if (strand) {
    for (const k of ['kind', 'diameter', 'slack', 'colour', 'width', 'profile', 'material']) if (strand[k] !== undefined) p[k] = strand[k];
    if (strand.name !== undefined) p.name = strand.name;
  }
  return normalizeCableParams(p);
}

/** The object's anchor in the scene and voxel-snapped origin (as placeObject in voxelizer.js gives it). */
function originOf(world, h) {
  const x = Math.round(world[0] * 100) / 100;
  const z = Math.round(world[2] * 100) / 100;
  const y = Math.round((world[1] - h) * 100) / 100;
  return {
    x,
    z,
    y,
    ox: (Math.floor(x / h) + 0.5) * h,
    oz: (Math.floor(z / h) + 0.5) * h,
    oy: h + y,
  };
}

/**
 * A cable scene object from strands of world points (metres). Each strand is an array of points
 * or `{ id?, name?, kind?, diameter?, slack?, colour?, path: [ [x, y, z] | { point, hook? }, … ] }`.
 * A hook's `at` in this input is a world point; it is stored in the object's frame. The object's
 * origin is snapped to the voxel centres as placeObject does, so the saved local points come back
 * at the exact world points given. opts: { rotation, kind, diameter, slack, colour, name }.
 */
export function cableObjectFromStrands(strands, h = 0.25, opts = {}) {
  if (!(h > 0)) h = 0.25;
  const raw = (Array.isArray(strands) ? strands : []).map((s) => (Array.isArray(s) ? { path: s } : s)).filter((s) => s && typeof s === 'object');
  // world path nodes: point array or { point, hook }
  const world = raw.map((s) => {
    const path = Array.isArray(s.path) ? s.path : Array.isArray(s.points) ? s.points : [];
    const nodes = [];
    for (const q of path) {
      if (Array.isArray(q)) {
        const p = vec3(q);
        if (p) nodes.push({ point: p });
      } else if (q && typeof q === 'object') {
        const p = vec3(q.point ?? q.p ?? [q.x, q.y, q.z]);
        if (p) nodes.push({ ...q, point: p });
      }
    }
    return { ...s, path: nodes };
  });
  let first = null;
  for (const s of world) if (s.path.length) { first = s.path[0].point; break; }
  if (!first) throw new Error('A cable needs at least two points [x, y, z].');
  const o = originOf(first, h);
  const localStrands = world.map((s) => {
    const path = s.path.map((n) => {
      const local = toCableLocal(n.point, o);
      const node = { ...n, point: local };
      if (n.hook !== undefined) {
        const hk = normalizeCableHook(n.hook);
        if (!hk) delete node.hook;
        else {
          if (hk.at) hk.at = toCableLocal(hk.at, o);
          node.hook = hk;
        }
      }
      return node;
    });
    return { ...s, path };
  });
  if (opts.profile !== undefined && !CABLE_PROFILES.includes(opts.profile)) throw new Error(`profile must be one of ${CABLE_PROFILES.join(', ')}.`);
  const node = {
    type: 'cable',
    params: {
      name: opts.name ?? 'Cable',
      kind: opts.kind ?? 'cable',
      diameter: opts.diameter ?? 0,
      slack: opts.slack ?? 0,
      colour: opts.colour ?? CABLE_DEFAULT_COLOUR,
      ...(opts.width !== undefined ? { width: opts.width } : {}),
      ...(opts.profile !== undefined ? { profile: opts.profile } : {}),
      ...(opts.material !== undefined ? { material: opts.material } : {}),
    },
    x: o.x,
    z: o.z,
    y: o.y,
    rotation: finite(opts.rotation) ? +opts.rotation : 0,
    cable: { strands: localStrands },
  };
  const out = normalizeCableNode(node);
  if (!out.cable.strands.length) throw new Error('A cable needs at least two points [x, y, z].');
  return out;
}

/**
 * A cable scene object through world points (metres, at least two: [[x, y, z], ...]).
 * opts: { kind, diameter, slack, colour, name, rotation, hooks } where hooks (optional) align
 * with the points: a hook for each point (see normalizeCableHook), or a sparse map { 0: hook }.
 */
export function cableObject(points, h = 0.25, opts = {}) {
  const { hooks, ...rest } = opts ?? {};
  const path = (Array.isArray(points) ? points : []).map((q, i) => {
    const hk = Array.isArray(hooks) ? hooks[i] : hooks && typeof hooks === 'object' ? hooks[i] ?? hooks[String(i)] : undefined;
    if (Array.isArray(q)) return { point: q, ...(hk !== undefined ? { hook: hk } : {}) };
    if (q && typeof q === 'object') return { ...q, ...(hk !== undefined ? { hook: hk } : {}) };
    return null;
  }).filter(Boolean);
  return cableObjectFromStrands([{ path }], h, rest);
}

/**
 * Compile a cable scene object into line descriptors for sim/lines.js (one per strand).
 * Each: { id, strand, kind (LINE_KINDS object), points (local), length (path + slack), seg, voxels,
 * pins: [{ s, at, kind, strength, voxel, follow? }], loads?: [{ s, kg }], hooks?: [{ s, type, … }], name }.
 * A pin on an object (an attach node, an object hook, an edges or surface node on one) carries `follow`: the object
 * and, for a part of it, the part's name (objects/cableSources.js cableFollowOf), so it follows it in Play
 * (sim/pinFollow.js; WP-CABLES4). A segment between two nodes on the same object follows it too.
 * Path nodes without a hook are anchored; anchor/object hooks pin (with strength, voxel, optional
 * `at`); load hooks add mass and do not pin; free hooks leave the point unpinned.
 */
export function compileCableLines(node, params, opts = {}) {
  let c = normalizeCableNode(node);
  // (source nodes and object hooks follow their objects when the scene is known: FEAT-395..398)
  if (opts.scene) c = resolveCableNode(c, opts.scene, opts.h ?? 0.25);
  const base = normalizeCableParams(params ?? c?.params ?? {});
  const strands = c?.type === 'cable' ? c.cable.strands : [];
  const out = [];
  for (let k = 0; k < strands.length; k++) {
    const S = strands[k];
    const nodes = S.path;
    if (nodes.length < 2) continue;
    const pts = nodes.map((n) => n.point);
    let s = [0];
    for (let i = 1; i < pts.length; i++) s.push(s[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1], pts[i][2] - pts[i - 1][2]));
    let len = s[s.length - 1];
    if (!(len > 1e-3)) continue;
    const P = strandParams(base, S);
    const K = cableKind(P);
    // (a hanging strand, FEAT-398: laid in its catenary between its pinned nodes, a free end straight down
    // (coiled at its foot), its length its hang's; its nodes' places along it from there: objects/cableShapes.js)
    let laid = pts;
    let hungLength = 0;
    if (S.hang) {
      const pinned = nodes.map((n) => !n.hook || n.hook.type === 'anchor' || n.hook.type === 'object');
      const H = hangLayout(pts, pinned, S.hang);
      laid = H.points;
      s = H.s;
      hungLength = H.length;
      len = H.length;
    }
    let minGap = len;
    for (let i = 1; i < pts.length; i++) minGap = Math.min(minGap, Math.max(1e-3, s[i] - s[i - 1]));
    const seg = Math.max(0.02, Math.min(K.seg, minGap * 0.5, len / 8));
    const pins = [];
    const loads = [];
    const hooks = [];
    const follows = nodes.map((n) => cableFollowOf(n, opts.scene ?? null));
    for (let i = 0; i < nodes.length; i++) {
      const hk = nodes[i].hook;
      const fw = follows[i] ? { follow: follows[i] } : {};
      if (!hk) {
        pins.push({ s: s[i], at: pts[i], kind: 'anchor', strength: 0, voxel: false, ...fw });
        continue;
      }
      if (hk.type === 'load') {
        const kg = hk.load ?? 10;
        loads.push({ s: s[i], kg });
        hooks.push({ s: s[i], type: 'load', load: kg });
      } else if (hk.type === 'free') {
        // (no pin, no load)
      } else {
        const pin = { s: s[i], at: hk.at ?? pts[i], kind: hk.type === 'object' ? 'hook' : 'anchor', strength: hk.strength ?? 0, voxel: !!hk.voxel, ...fw };
        pins.push(pin);
        hooks.push({ s: s[i], type: hk.type, ...(hk.object !== undefined ? { object: hk.object } : {}), ...(hk.strength ? { strength: hk.strength } : {}), ...(hk.voxel ? { voxel: true } : {}) });
      }
    }
    // (FEAT-404: a stretch held along the object it lies on: pinned every so often between its two nodes)
    if (!S.hang)
      for (let i = 0; i + 1 < nodes.length; i++) {
        if (!nodes[i].segment) continue;
        // (both its ends on the same object: the stretch follows that object, WP-CABLES4)
        const a = follows[i], b = follows[i + 1];
        const fw = a && b && String(a.object) === String(b.object) ? { follow: { object: a.object, ...(a.name ? { name: a.name } : {}) } } : {};
        for (const q of segmentPins(pts, s[i], s[i + 1])) pins.push({ s: q.s, at: q.at, kind: 'segment', strength: 0, voxel: false, ...fw });
      }
    const slack = S.hang ? 0 : Math.max(0, +P.slack || 0);
    const baseName = P.name || 'Cable';
    const name = S.name || (strands.length > 1 && k > 0 ? `${baseName} ${k + 1}` : baseName);
    out.push({
      id: `cable:${S.id ?? k}`,
      strand: k,
      kind: K,
      points: laid,
      length: (S.hang ? hungLength : len) + slack,
      ...(S.hang ? { hang: true } : {}),
      seg,
      voxels: true,
      pins,
      ...(loads.length ? { loads } : {}),
      ...(hooks.length ? { hooks } : {}),
      name,
    });
  }
  return out;
}

export default {
  label: 'Cable (through points)',
  about: 'A cable of the line simulation (steel cable, wire, chain, rope) laid through points on the geometry: pinned at its hooks, it sags and swings in Play. Place it with the 🔌 Cable tool',
  inert: true,
  params: {
    name: { value: 'Cable', label: 'Name' },
    kind: { value: 'cable', options: CABLE_KINDS, label: 'Kind (sim/lines.js LINE_KINDS)' },
    diameter: { value: 0, min: 0, max: 0.1, step: 0.001, label: 'Diameter (m; 0: the kind’s)' },
    slack: { value: 0, min: 0, max: 20, step: 0.05, label: 'Extra length (slack, m)' },
    colour: { value: CABLE_DEFAULT_COLOUR, color: true, label: 'Colour' },
    width: { value: 0, min: 0, max: 0.1, step: 0.001, label: 'Width (m; 0: diameter or the kind’s)' },
    profile: { value: 'round', options: CABLE_PROFILES, label: 'Drawn profile' },
    material: { value: 'auto', options: CABLE_MATERIALS, label: 'Material' },
  },
  build(p, ctx = {}) {
    return { prims: [], lines: compileCableLines(ctx.obj, p, { scene: ctx.scene, h: ctx.h }) };
  },
};
