/**
 * An object's own lines and sails (WP-OBJCABLE, FEAT-450: "the cables are not only for scenes, but also
 * in the object editor: the frigate's hull, mast, linked through ropes and attached sails on it").
 *
 * Kept on the object's library entry (objects/modelLibrary.js normalizeEntry), in the object's own frame,
 * each end tied to one of its parts (objects/pieces.js: a piece's id) at a point on it:
 *
 *   lines: [{ id, name, kind ('rope' | 'stay' | 'shroud' | 'sheet' | 'chain' | 'wire'),
 *             nodes: [{ part, at: [x, y, z] } | { sail, corner: 'footL' | 'footR' | 'headL' | 'headR', at }],
 *             slack? (a share of its length: else its kind's), diameter? (m: else its kind's),
 *             hang? { slack, length, coil } (WP-CABLES3, FEAT-398: it hangs in its catenary between its tied nodes,
 *             or one end free straight down) }]
 *   a node's hook? (FEAT-407, the scene cable's: files/cableData.js normalizeCableHook): none or anchor: tied
 *             there; free: not tied (a hanging end, a guide); load: a weight of kg there, not tied
 *   sails: [{ id, name, part (the yard it is laced to), corners: { headL, headR, footL, footR },
 *             material? (sim/lines.js CLOTHS), spacing? (m), replaces?: [part names: the mesh's own
 *             sails it stands for, hidden where it is simulated] }]
 *
 * A line's nodes are tied where they are (every node a pin of the line solver at its distance along
 * it); a node on a sail's corner is the sail's sheet: the line's end and the sail's clew are tied at
 * that point together. A sail is cloth laced along its head to its yard (every point of its head
 * row pinned) and held at its clews by its sheets (src/files/rules/objectLines.json sail.clewStrength).
 *
 * Placed in a scene (library/models/imported.json build), every copy gets them as its own `built.lines` and
 * `built.cloths` (objectLinesBuilt): the one line simulation runs them in Play (sim/hangingCloth.js
 * addBuiltNets, sim/lines.js), drawn by render/ropes.js; past the rules' lod.solveWithin they are
 * not stepped, past lod.stripBeyond a line is drawn as a flat strip.
 *
 * Pure: no three.js, no DOM (the Objects editor's tool, objects/objCableTool.js, draws them).
 */
import RULES from '../files/rules/objectLines.json' with { type: 'json' };
import { cableKind } from '../models/cable.js';
import { polyLength } from './cablePick.js';
import { normalizeCableHook, normalizeHang } from '../files/cableData.js';
import { hangLayout, insertAt } from './cableShapes.js';

export const LINE_RULES = RULES;
/** The line kinds an object's line can be. */
export const OBJ_LINE_KINDS = Object.keys(RULES.kinds);
export const SAIL_CORNERS = ['headL', 'headR', 'footL', 'footR'];

const r4 = (v) => Math.round(+v * 1e4) / 1e4;
const vec3 = (a) => (Array.isArray(a) && a.length === 3 && a.every((v) => Number.isFinite(+v)) ? a.map(r4) : null);
const str = (v, n = 60) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, n) : null);
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (a) => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];

/** A line's node made whole: { part, at } or { sail, corner, at } (its point always kept), or null. */
export function normalizeLineNode(n) {
  const at = vec3(n?.at ?? n?.point);
  if (!at) return null;
  const sail = str(n.sail, 80);
  if (sail && SAIL_CORNERS.includes(n.corner)) return { sail, corner: n.corner, at, ...(str(n.part, 80) ? { part: str(n.part, 80) } : {}) };
  // (a hook, FEAT-407: anchor is the default, not kept; an object hook is an anchor here (its part ties it))
  const hk = normalizeCableHook(n.hook);
  const hook = hk && (hk.type === 'free' || hk.type === 'load') ? hk : null;
  return { part: str(n.part, 80), at, ...(hook ? { hook } : {}), ...(n.hookAdded && hook ? { hookAdded: true } : {}) };
}

/** One line made whole (at least two nodes apart), or null. */
export function normalizeObjectLine(l, k = 0) {
  if (!l || typeof l !== 'object') return null;
  const nodes = (Array.isArray(l.nodes) ? l.nodes : []).map(normalizeLineNode).filter(Boolean);
  // (two nodes on one point: one)
  const kept = nodes.filter((n, i) => i === 0 || Math.hypot(...sub(n.at, nodes[i - 1].at)) > 1e-4);
  if (kept.length < 2) return null;
  const kind = OBJ_LINE_KINDS.includes(l.kind) ? l.kind : RULES.tool.kind;
  return {
    id: str(l.id, 60) ?? `line-${k + 1}`,
    name: str(l.name) ?? `${RULES.kinds[kind].label.split(' (')[0]} ${k + 1}`,
    kind,
    nodes: kept,
    ...(Number.isFinite(+l.slack) && +l.slack >= 0 && l.slack !== null && l.slack !== '' ? { slack: Math.min(1, r4(+l.slack)) } : {}),
    ...(Number.isFinite(+l.diameter) && +l.diameter > 0 ? { diameter: Math.min(0.5, r4(+l.diameter)) } : {}),
    ...(normalizeHang(l.hang) ? { hang: normalizeHang(l.hang) } : {}),
  };
}

/** The lines as the entry keeps them (ids unique), or null when there are none (old objects stay as they were). */
export function normalizeObjectLines(list) {
  if (!Array.isArray(list)) return null;
  const seen = new Set();
  const out = [];
  list.forEach((l, k) => {
    const L = normalizeObjectLine(l, k);
    if (!L) return;
    while (seen.has(L.id)) L.id = `${L.id}-${k}`;
    seen.add(L.id);
    out.push(L);
  });
  return out.length ? out : null;
}

/** One sail made whole (its four corners), or null. */
export function normalizeObjectSail(s, k = 0) {
  if (!s || typeof s !== 'object') return null;
  const C = s.corners ?? {};
  const corners = {};
  for (const c of SAIL_CORNERS) {
    corners[c] = vec3(C[c]);
    if (!corners[c]) return null;
  }
  if (Math.hypot(...sub(corners.headR, corners.headL)) < 1e-3) return null;
  const replaces = Array.isArray(s.replaces) ? [...new Set(s.replaces.map((p) => str(String(p).replace(/^object \/ /, ''))).filter(Boolean))] : [];
  return {
    id: str(s.id, 60) ?? `sail-${k + 1}`,
    name: str(s.name) ?? `Sail ${k + 1}`,
    part: str(s.part, 80),
    corners,
    ...(str(s.material, 40) ? { material: str(s.material, 40) } : {}),
    ...(Number.isFinite(+s.spacing) && +s.spacing > 0 ? { spacing: Math.max(0.05, r4(+s.spacing)) } : {}),
    ...(replaces.length ? { replaces } : {}),
  };
}

export function normalizeObjectSails(list) {
  if (!Array.isArray(list)) return null;
  const seen = new Set();
  const out = [];
  list.forEach((s, k) => {
    const S = normalizeObjectSail(s, k);
    if (!S) return;
    while (seen.has(S.id)) S.id = `${S.id}-${k}`;
    seen.add(S.id);
    out.push(S);
  });
  return out.length ? out : null;
}

/** A new id among those taken: `<prefix>-<n>`. */
export function freshId(prefix, taken = []) {
  const T = new Set(taken);
  let n = T.size + 1;
  while (T.has(`${prefix}-${n}`)) n++;
  return `${prefix}-${n}`;
}

/** A new line from picked nodes ({ part, at } or a sail's corner), its kind and settings: made whole, or null. */
export function newObjectLine(nodes, { kind = RULES.tool.kind, name = null, slack = null, diameter = 0, hang = null } = {}, existing = []) {
  const id = freshId('line', existing.map((l) => l.id));
  const n = existing.length;
  return normalizeObjectLine({ id, name: name ?? `${RULES.kinds[kind]?.label.split(' (')[0] ?? 'Line'} ${n + 1}`, kind, nodes, ...(slack != null && slack >= 0 ? { slack } : {}), ...(diameter > 0 ? { diameter } : {}), ...(hang ? { hang } : {}) }, n);
}

/**
 * A hook anywhere along an object's line (FEAT-407, as a scene cable's: objects/cableShapes.js insertAt): at the
 * point nearest p (the object's frame), a node put in (or the node there) with the hook (free or load; anchor:
 * tied there). → the line changed (a copy) and the node's index.
 */
export function lineWithHook(line, p, hook = { type: 'anchor' }, sails = []) {
  const L = normalizeObjectLine(line);
  if (!L) return null;
  const pts = linePoints(L, sails);
  const nodes = L.nodes.map((n, i) => ({ ...n, at: pts[i] }));
  const r = insertAt(nodes, p, (n) => n.at, (q) => ({ part: null, at: q, hookAdded: true }));
  if (!r) return null;
  const hk = normalizeCableHook(hook);
  const node = { ...r.path[r.index] };
  if (hk && (hk.type === 'free' || hk.type === 'load')) node.hook = hk;
  else delete node.hook;
  // (an anchor put in for its own sake: kept as a tied node)
  if (!node.hook) delete node.hookAdded;
  r.path[r.index] = node;
  const out = normalizeObjectLine({ ...L, nodes: r.path });
  return out ? { line: out, index: r.index, added: r.added } : null;
}

/** A hook taken off a line's node (FEAT-407): a node put in for its hook goes; else it is tied there again. */
export function lineWithoutHook(line, index) {
  const L = normalizeObjectLine(line);
  const n = L?.nodes[index];
  if (!n) return null;
  const inner = index > 0 && index < L.nodes.length - 1;
  const nodes = L.nodes.slice();
  if (n.hookAdded && inner) nodes.splice(index, 1);
  else if (L.hang && inner) nodes[index] = { ...n, hook: { type: 'free' } };
  else {
    const q = { ...n };
    delete q.hook;
    delete q.hookAdded;
    nodes[index] = q;
  }
  return normalizeObjectLine({ ...L, nodes });
}

/**
 * Many lines changed at once (FEAT-403, as the scene's Many cables): those with the ids given (all: null) take
 * the patch's kind, diameter (0: its kind's), slack (null: its kind's) and hang. → the whole list, changed.
 */
export function editObjectLines(lines, ids, patch = {}) {
  const L = normalizeObjectLines(lines) ?? [];
  const pick = ids ? new Set(ids) : null;
  return L.map((l) => {
    if (pick && !pick.has(l.id)) return l;
    const q = { ...l };
    if (patch.kind !== undefined && OBJ_LINE_KINDS.includes(patch.kind)) q.kind = patch.kind;
    if (patch.diameter !== undefined) {
      if (+patch.diameter > 0) q.diameter = +patch.diameter;
      else delete q.diameter;
    }
    if (patch.slack !== undefined) {
      if (patch.slack != null && +patch.slack >= 0) q.slack = +patch.slack;
      else delete q.slack;
    }
    if (patch.hang !== undefined) {
      if (patch.hang) q.hang = normalizeHang(patch.hang) ?? {};
      else delete q.hang;
    }
    return normalizeObjectLine(q);
  }).filter(Boolean);
}

/** The piece (objects/pieces.js) a region belongs to: its id, or null. */
export function pieceOfRegion(pieces, region) {
  const P = (pieces ?? []).find((p) => (p.regions ?? []).includes(region));
  return P?.id ?? null;
}

/** The region of the mesh's triangle nearest to p (a point near its surface): { region, distance } (brute force). */
export function nearestRegion(mesh, p) {
  const pos = mesh?.pos, idx = mesh?.idx;
  if (!pos || !idx) return { region: null, distance: Infinity };
  let best = Infinity, reg = null;
  const v = (i) => [pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]];
  for (let t = 0; t < idx.length / 3; t++) {
    const d = pointTriangle(p, v(idx[t * 3]), v(idx[t * 3 + 1]), v(idx[t * 3 + 2]));
    if (d < best) (best = d), (reg = mesh.reg?.[t] ?? 0);
  }
  return { region: reg, distance: Math.sqrt(best) };
}

/** The squared distance from p to triangle abc (Ericson's closest point). */
function pointTriangle(p, a, b, c) {
  const ab = sub(b, a), ac = sub(c, a), ap = sub(p, a);
  const d1 = dot(ab, ap), d2 = dot(ac, ap);
  const sq = (q) => dot(sub(p, q), sub(p, q));
  if (d1 <= 0 && d2 <= 0) return sq(a);
  const bp = sub(p, b), d3 = dot(ab, bp), d4 = dot(ac, bp);
  if (d3 >= 0 && d4 <= d3) return sq(b);
  const vc = d1 * d4 - d3 * d2;
  if (vc <= 0 && d1 >= 0 && d3 <= 0) return sq(add(a, ab, d1 / (d1 - d3)));
  const cp = sub(p, c), d5 = dot(ab, cp), d6 = dot(ac, cp);
  if (d6 >= 0 && d5 <= d6) return sq(c);
  const vb = d5 * d2 - d1 * d6;
  if (vb <= 0 && d2 >= 0 && d6 <= 0) return sq(add(a, ac, d2 / (d2 - d6)));
  const va = d3 * d6 - d5 * d4;
  if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) return sq(add(b, sub(c, b), (d4 - d3) / (d4 - d3 + (d5 - d6))));
  const den = 1 / (va + vb + vc);
  return sq(add(add(a, ab, vb * den), ac, vc * den));
}

/** The box round a piece's triangles: { min, max } or null. */
export function pieceBox(mesh, piece) {
  if (!mesh?.pos || !mesh.idx || !piece) return null;
  const R = new Set(piece.regions ?? []), F = new Set(piece.faces ?? []);
  const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
  let any = false;
  for (let t = 0; t < mesh.idx.length / 3; t++) {
    if (!R.has(mesh.reg?.[t] ?? 0) && !F.has(t)) continue;
    any = true;
    for (let q = 0; q < 3; q++) {
      const i = mesh.idx[t * 3 + q];
      for (let a = 0; a < 3; a++) (mn[a] = Math.min(mn[a], mesh.pos[i * 3 + a])), (mx[a] = Math.max(mx[a], mesh.pos[i * 3 + a]));
    }
  }
  return any ? { min: mn, max: mx } : null;
}

/**
 * A sail hung from a part (its yard): its head along the part's longest level side, just under it, its
 * foot `drop` m below (clamped above the object's floor). The head is inset 3 % at each end.
 */
export function sailOnBox(box, { drop = RULES.tool.sailDrop, floor = -Infinity, id = 'sail-1', name = 'Sail', part = null, replaces = null } = {}) {
  if (!box) return null;
  const sx = box.max[0] - box.min[0], sz = box.max[2] - box.min[2];
  const along = sz >= sx ? 2 : 0, across = along === 2 ? 0 : 2;
  const c = (box.min[across] + box.max[across]) / 2;
  const y = box.min[1];
  const inset = 0.03 * (box.max[along] - box.min[along]);
  const at = (t, yy) => {
    const p = [0, yy, 0];
    p[along] = t;
    p[across] = c;
    return p.map(r4);
  };
  const a = box.max[along] - inset, b = box.min[along] + inset;
  const yf = Math.max(floor, y - Math.max(0.05, drop));
  return normalizeObjectSail({ id, name, part, corners: { headL: at(a, y), headR: at(b, y), footL: at(a, yf), footR: at(b, yf) }, ...(replaces ? { replaces } : {}) });
}

/** A sail's corner (scaled by k). */
export const sailCorner = (S, corner, k = 1) => S.corners[corner].map((v) => v * k);

/** A sail's cloth frame: { origin, u, v, width, height, x(c), y(c) } (x across from its origin, y down). */
export function sailFrame(S, k = 1) {
  const C = Object.fromEntries(SAIL_CORNERS.map((c) => [c, sailCorner(S, c, k)]));
  const u = unit(sub(C.headR, C.headL));
  const d = sub(mid(C.footL, C.footR), mid(C.headL, C.headR));
  let v = sub(d, [u[0] * dot(d, u), u[1] * dot(d, u), u[2] * dot(d, u)]);
  if (Math.hypot(...v) < 1e-6) v = [0, -1, 0];
  v = unit(v);
  const xs = SAIL_CORNERS.map((c) => dot(sub(C[c], C.headL), u));
  const ys = SAIL_CORNERS.map((c) => dot(sub(C[c], C.headL), v));
  const x0 = Math.min(0, ...xs), x1 = Math.max(...xs);
  const y1 = Math.max(0.05, ...ys);
  const origin = add(C.headL, u, x0);
  const xy = (c) => [dot(sub(C[c], origin), u), Math.max(0, dot(sub(C[c], origin), v))];
  return { origin, u, v, width: Math.max(0.05, x1 - x0), height: y1, xy, C };
}

/**
 * A sail as a built cloth (sim/hangingCloth.js addBuiltNets): cut to its four corners (its outline), laced
 * along its head to its yard, held at its clews where its sheets are tied. Scaled by k.
 */
export function sailCloth(S, k = 1, rules = RULES) {
  const SR = rules.sail;
  const F = sailFrame(S, k);
  // (its points' spacing: the rules', no finer than a 60th of its size, no coarser than minPoints across it)
  const sp = Math.min(Math.max(S.spacing ?? SR.spacing, Math.max(F.width, F.height) / 60), Math.min(F.width, F.height) / Math.max(1, (SR.minPoints ?? 3) - 1));
  // (the grid makeCloth will cut with it, sim/lines.js: its points across and down)
  const cols = Math.max(2, Math.round(F.width / sp) + 1), rows = Math.max(2, Math.round(F.height / sp) + 1);
  const dx = F.width / (cols - 1), dy = F.height / (rows - 1);
  const hl = F.xy('headL'), hr = F.xy('headR'), fl = F.xy('footL'), fr = F.xy('footR');
  const pins = [];
  // (its head laced to the yard: the top-most point of each column between the head's ends)
  const step = Math.max(1, SR.lacingEvery ?? 1);
  const i0 = Math.ceil(Math.min(hl[0], hr[0]) / dx - 1e-6), i1 = Math.floor(Math.max(hl[0], hr[0]) / dx + 1e-6);
  for (let i = i0; i <= i1; i += step) pins.push({ x: i * dx, y: 'top', kind: 'lacing', strength: 0 });
  if ((i1 - i0) % step) pins.push({ x: i1 * dx, y: 'top', kind: 'lacing', strength: 0 });
  // (its clews: the grid point at each foot corner, taken towards the middle so it is cloth)
  const xm = (hl[0] + hr[0] + fl[0] + fr[0]) / 4;
  const toward = (x) => (Math.abs(x - xm) < dx ? x : x + Math.sign(xm - x) * Math.min(0.49 * dx, Math.abs(x - xm)));
  for (const [c, q] of [['footL', fl], ['footR', fr]]) pins.push({ x: toward(q[0]), y: Math.max(0, q[1] - 0.49 * dy), to: F.C[c], kind: 'sheet', strength: SR.clewStrength ?? 0 });
  const r = (v) => Math.round(v * 1e4) / 1e4;
  return {
    name: S.name,
    sail: S.id,
    material: S.material ?? SR.material,
    origin: F.origin.map(r),
    u: F.u.map(r),
    v: F.v.map(r),
    width: r(F.width),
    height: r(F.height),
    spacing: sp,
    outline: [hl, hr, fr, fl].map(([x, y]) => [r(x), r(y)]),
    pins,
    hung: 'yard',
    draw: false,
    solveWithin: rules.lod.solveWithin,
  };
}

/** A line's points (scaled by k): its nodes', a sail corner's from its sail. */
export function linePoints(line, sails = [], k = 1) {
  const byId = new Map((sails ?? []).map((s) => [s.id, s]));
  return line.nodes.map((n) => {
    const S = n.sail ? byId.get(n.sail) : null;
    return (S ? S.corners[n.corner] : n.at).map((v) => v * k);
  });
}

/**
 * The object's lines and sails for a placed copy (library/models/imported.json build; scaled by k): built.lines
 * (each node a pin of the line, its kind's rope, its slack, drawn as a strip far off and not stepped past
 * the rules' distances) and built.cloths (each sail), and the parts its sails stand for (hidden where they
 * are simulated: render/statue.js).
 */
export function objectLinesBuilt(entry, k = 1, rules = RULES) {
  const lines = normalizeObjectLines(entry?.lines) ?? [];
  const sails = normalizeObjectSails(entry?.sails) ?? [];
  const out = { lines: [], cloths: [], hideParts: [] };
  for (const L of lines) {
    const K = rules.kinds[L.kind] ?? rules.kinds.rope;
    const pts = linePoints(L, sails, k);
    const L0 = polyLength(pts);
    if (!(L0 > 1e-3)) continue;
    const slack = L.slack ?? K.slack ?? 0;
    const kind = cableKind({ kind: K.line, diameter: (L.diameter ?? 0) * k });
    // (its segment under half the shortest stretch between two nodes: no two nodes on one point of it)
    let gap = Infinity;
    for (let i = 1; i < pts.length; i++) gap = Math.min(gap, Math.hypot(...sub(pts[i], pts[i - 1])));
    const seg = Math.max(0.02, Math.min(kind.seg ?? 0.25, gap / 2));
    // (a node's hook, FEAT-407: free not tied, load a weight; a hanging line, FEAT-398: laid in its catenary
    // between its tied nodes, the scene cable's way: objects/cableShapes.js hangLayout)
    const tied = L.nodes.map((n) => !n.hook || n.hook.type === 'anchor' || n.hook.type === 'object');
    let laid = pts, length, sAt;
    if (L.hang) {
      const H = hangLayout(pts, tied, { ...L.hang, ...(L.hang.length ? { length: L.hang.length * k } : {}) });
      laid = H.points;
      length = H.length;
      sAt = H.s;
    } else {
      sAt = [0];
      for (let i = 1; i < pts.length; i++) sAt.push(sAt[i - 1] + Math.hypot(...sub(pts[i], pts[i - 1])) * (1 + slack));
      length = L0 * (1 + slack);
    }
    const pins = [], loads = [];
    pts.forEach((p, i) => {
      const hk = L.nodes[i].hook;
      if (hk?.type === 'load') loads.push({ s: sAt[i], kg: hk.load ?? 10 });
      if (!tied[i]) return;
      pins.push({ s: i === pts.length - 1 && !L.hang ? 'end' : sAt[i], at: p, kind: 'tie', strength: 0 });
    });
    out.lines.push({ id: `objline:${L.id}`, name: L.name, kind, points: laid, length, seg, pins, ...(loads.length ? { loads } : {}), voxels: false, stripBeyond: rules.lod.stripBeyond, solveWithin: rules.lod.solveWithin });
  }
  for (const S of sails) {
    out.cloths.push(sailCloth(S, k, rules));
    for (const p of S.replaces ?? []) if (!out.hideParts.includes(p)) out.hideParts.push(p);
  }
  return out;
}

/**
 * The lines and sails a scene's copy of the object keeps (library/models/imported.json embedDef): all of them while they are
 * small (the rules' embedMax characters), else none (the library's own are used where it has the object).
 */
export function embeddedLines(E, rules = RULES) {
  const o = { ...(E?.lines?.length ? { lines: E.lines } : {}), ...(E?.sails?.length ? { sails: E.sails } : {}) };
  return Object.keys(o).length && JSON.stringify(o).length <= (rules.embedMax ?? 0) ? o : {};
}

/** The lines' and sails' summary for a hint: "3 lines (2 shrouds, 1 stay), 1 sail". */
export function linesSummary(entry) {
  const L = normalizeObjectLines(entry?.lines) ?? [], S = normalizeObjectSails(entry?.sails) ?? [];
  const by = {};
  for (const l of L) by[l.kind] = (by[l.kind] ?? 0) + 1;
  const kinds = Object.entries(by).map(([k, n]) => `${n} ${k}${n === 1 ? '' : 's'}`).join(', ');
  return `${L.length} line${L.length === 1 ? '' : 's'}${kinds ? ` (${kinds})` : ''}, ${S.length} sail${S.length === 1 ? '' : 's'}`;
}

/**
 * The object's frame from its editor mesh's (as it is placed, models/meshTools.js entryMatrix with its pivot at
 * its base: centred in x and z on its box, its base on y = 0, × its scale): { off, s, toObject(p), toMesh(q) }.
 * Its lines and sails are kept in the object's frame, so a copy placed in a scene has them where they were drawn.
 */
export function objectFrameOf(bounds, transform = {}) {
  const b = bounds ?? { min: [0, 0, 0], max: [0, 0, 0] };
  const origin = transform.pivot === 'origin';
  const off = origin ? [0, 0, 0] : [(b.min[0] + b.max[0]) / 2, b.min[1], (b.min[2] + b.max[2]) / 2];
  const hy = b.max[1] - b.min[1];
  const s = transform.height > 0 && hy > 0 ? transform.height / hy : transform.scale > 0 ? transform.scale : 1;
  return {
    off,
    s,
    toObject: (p) => [(p[0] - off[0]) * s, (p[1] - off[1]) * s, (p[2] - off[2]) * s].map(r4),
    toMesh: (q) => [q[0] / s + off[0], q[1] / s + off[1], q[2] / s + off[2]],
  };
}
