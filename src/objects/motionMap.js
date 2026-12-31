/**
 * The motion map of an object (FEAT-165): what it physically is, in one model per object.
 *
 *   motion: { model, parts: [{ name, phys }] }   kept on the entry (objects/modelLibrary.js)
 *
 * The models:
 *   rigid      as now (a thing, a vehicle, a building: the parts say what each part is and do)
 *   plant      trunk, branch, leaves, fruit bending, swaying and fluttering in the wind
 *   quadruped  four legs, a skeleton fitted to it (objects/rigFit.js)
 *   humanoid   a person's skeleton fitted to it (FEAT-166)
 *   creature   any skeleton fitted to it (quadruped, humanoid, the octopus, pivots)
 *   soft       a jelly, a sack, a balloon (sim/softBodies.js)
 *   cloth      hanging (sim/hangingCloth.js)
 *
 * `rig` and `wind` (objects/modelLibrary.js, objects/rigFit.js, objects/wind.js) are read into it:
 * normalizeMotion makes the one field from them, and keeps the old fields in step when it is made,
 * so the readers that still look at `rig` and `wind` see the same object. A part is mapped by its
 * name, or its phys (objects/partPhysics.js): setPartPhys / setPartsPhys below are the one place
 * that writes a part's physics, on `parts` (its regions) and `pieces` alike.
 *
 * Painted mapping (FEAT-165): a part's vertices can be painted too, not only its faces.
 * `motion.vertices` holds one vertex group per part, as runs: [{ part, runs: [[start, n], ...] }]
 * (vertex k is in the running group's part) — see paintVertexGroup / vertexGroupOf. A rig's weights can
 * be painted the same way: `motion.weights` is one sparse override per vertex,
 * [{ vertex, bone, weight }] (paintWeight / paintedWeights, summed with rigWeights' weights, the
 * override taking the vertex's whole share: sum to 1). setBonePos is its joints' handle data
 * (jointHandles) written back: the Rig shows the handles (rig/boneHandles.js shows the same drag
 * handles for a designed body), this file keeps what is dragged.
 *
 * Soft and cloth (FEAT-165): a part whose phys body is soft or cloth gets a net spec from the
 * part's box (softSpecOf / clothSpecOf): motion.softs / motion.cloths, in the object's own frame.
 * A built model hands them to the world exactly as a model's own `built.softs` / `built.cloths`
 * do (sim/softBodies.js addBuiltSofts, sim/hangingCloth.js addBuiltNets, at models/voxelizer.js):
 * specsOfMotionParts returns { softs, cloths } to merge into a built. Motion model 'soft' / 'cloth'
 * maps a part with that body to that net even when its role does not say so (softNetOf below).
 */
import { normalizeRig, rigBoneList } from './rigFit.js';
import { parentFrameOf } from '../rig/rigSkeleton.js';
import { normalizeWind, leafColour } from './wind.js';
import { normalizePhys, normalizeKind, partWindOf, roleOfName, movesByParts, OBJECT_KINDS } from './partPhysics.js';

export const MOTION_MODELS = {
  rigid: { label: 'Rigid (a thing, a vehicle, a building)', note: 'Stands still, breaks, burns; its parts say what they are' },
  plant: { label: 'Plant (trunk, branches, leaves in the wind)', note: 'Bends, sways and flutters in the wind, part by part' },
  quadruped: { label: 'Four-legged animal (a fitted skeleton)', note: 'Walks, runs and lies as its kind does (objects/rigFit.js)' },
  humanoid: { label: 'A person (a fitted skeleton)', note: 'Its joints fit its body; its clips play on it (FEAT-166)' },
  creature: { label: 'A creature (a fitted skeleton)', note: 'An octopus, pivots, or any skeleton fitted elsewhere' },
  soft: { label: 'Soft body (a jelly, a sack, a balloon)', note: 'Squashes and wobbles (sim/softBodies.js)' },
  cloth: { label: 'Cloth (hanging)', note: 'Hangs and flutters (sim/hangingCloth.js)' },
};
export const MOTION_KEYS = Object.keys(MOTION_MODELS);
/** The old rig kinds, as motion models. */
export const RIG_MODELS = { quadruped: 'quadruped', octopus: 'creature', pivots: 'creature' };

const KINDS_BY_MODEL = { plant: 'plant', creature: 'creature', quadruped: 'creature', humanoid: 'creature' };

/** A part mapped whole: its name (clean) and its phys, the same phys its part carries. */
export function normalizeMotionPart(part = {}) {
  const name = typeof part === 'string' ? part : String(part.name ?? 'part').trim().replace(/^object \/ /, '').slice(0, 60);
  let phys = null;
  if (typeof part !== 'string') {
    if (part.phys) phys = normalizePhys(part.phys);
    else if (part.wind === 'trunk' || part.wind === 'leaves') phys = normalizePhys({ role: part.wind });
    else if (part.wind) phys = normalizePhys({ wind: part.wind });
  }
  return { name, ...(phys ? { phys } : {}) };
}

/**
 * A plant's own parts: its foliage. A trunk or a branch alone makes no plant: a fence post's bark, a forge's stump, a
 * hand cart's straw or a thatched roof are mapped so by their names (objects/partPhysics.js roleOfName).
 */
export const FOLIAGE_ROLES = ['leaves', 'fruit', 'flowers'];

/** The motion a part's role implies (a plant's leaves, a vehicle's glass…), or null. */
function modelOfRoles(roles) {
  if (!roles.length) return null;
  if (roles.some((r) => FOLIAGE_ROLES.includes(r))) return 'plant';
  if (roles.some((r) => ['body', 'glass', 'door', 'engine', 'fuel tank', 'wheel', 'wall', 'roof', 'window', 'column'].includes(r))) return 'rigid';
  return null;
}

/**
 * The one motion field, made whole from an entry (or a motion plus the old fields), or null:
 * its model (a set `motion.model` first, else its rig's kind, else a plant's parts, else the
 * kind's or its parts' implied one) and its mapped parts (`motion.parts`, else each part that has
 * physics (objects/partPhysics.js) under its name).
 */
export function normalizeMotion(source = {}) {
  const m = source.motion && typeof source.motion === 'object' ? source.motion : null;
  const rig = normalizeRig(source.rig ?? m?.rig);
  const wind = normalizeWind(source.wind ?? m?.wind);
  const partsIn = Array.isArray(m?.parts) && m.parts.length ? m.parts : (source.parts ?? []);
  const parts = partsIn.map(normalizeMotionPart).filter((p) => p.phys || p.name !== 'part');
  const listed = Array.isArray(m?.parts) && m.parts.length;
  const fromParts = (source.parts ?? []).map(normalizeMotionPart).filter((p) => p.phys);
  const fromPieces = (source.pieces ?? []).map(normalizeMotionPart).filter((p) => p.phys);
  const mapped = listed ? parts : [...fromParts, ...fromPieces.filter((q) => !fromParts.some((p) => p.name === q.name))];
  const roles = mapped.map((p) => p.phys?.role).filter(Boolean);
  const kindModel = KINDS_BY_MODEL[normalizeKind(source.kind)];
  const rigModel = rig ? RIG_MODELS[rig.kind] ?? 'creature' : null;
  const e = m?.model;
  // (a 'plant' set on a thing that is none: not a plant's kind, no plant's wind, parts mapped and none of them its
  // foliage — the forge, the beehive, the hand cart, the dung heap, a fence post — is what its parts say instead)
  const noPlant = e === 'plant' && kindModel !== 'plant' && !wind && mapped.length > 0 && !roles.some((r) => FOLIAGE_ROLES.includes(r));
  const model = MOTION_MODELS[e] && !noPlant ? e : rigModel ?? kindModel ?? modelOfRoles(roles) ?? (wind ? 'plant' : null);
  const want = parts.length ? mapped : [];
  const vertices = normalizeVertexGroups(m?.vertices);
  const weights = normalizePaintedWeights(m?.weights);
  const softs = normalizeNetSpecs(m?.softs, 'soft');
  const cloths = normalizeNetSpecs(m?.cloths, 'cloth');
  // (its rig file, when a prepared rig was read into it: 'file#rig', FEAT-165 ⇄ FEAT-181)
  const rigFile = typeof m?.rigFile === 'string' && m.rigFile.trim() ? m.rigFile.trim().slice(0, 120) : null;
  if (!model && !want.length && !rig && !wind && !vertices?.length && !weights?.length && !softs?.length && !cloths?.length && !rigFile) return null;
  return {
    ...(model ? { model } : {}),
    ...(want.length ? { parts: want } : {}),
    ...(rig ? { rig } : {}),
    ...(wind ? { wind } : {}),
    ...(vertices?.length ? { vertices } : {}),
    ...(weights?.length ? { weights } : {}),
    ...(softs?.length ? { softs } : {}),
    ...(cloths?.length ? { cloths } : {}),
    ...(rigFile ? { rigFile } : {}),
  };
}

/** Does the entry have a motion map (a rig, a wind, or a mapped part)? */
export const hasMotion = (E) => !!normalizeMotion(E);

/**
 * Its motion and the old fields in step: `{ motion, rig, wind, kind, parts }` to save on the entry
 * (its `parts` are the same parts, with their phys written). `patch.model` sets the model;
 * `patch.rig` / `patch.wind` set or clear those fields (null clears).
 */
export function motionFields(E = {}, patch = {}) {
  const srcMotion = patch.motion ?? E.motion;
  const motionPatch = { ...(srcMotion && typeof srcMotion === 'object' ? srcMotion : {}) };
  if (patch.model) motionPatch.model = patch.model;
  if ('rig' in patch) { if (patch.rig) motionPatch.rig = patch.rig; else delete motionPatch.rig; }
  if ('wind' in patch) { if (patch.wind) motionPatch.wind = patch.wind; else delete motionPatch.wind; }
  const src = { ...E, ...patch, motion: Object.keys(motionPatch).length ? motionPatch : undefined };
  if ('rig' in patch && !patch.rig) delete src.rig;
  if ('wind' in patch && !patch.wind) delete src.wind;
  const motion = normalizeMotion(src);
  const parts = (E.parts ?? []).map((p) => {
    const mp = motion?.parts?.find((q) => q.name === p.name || q.name === String(p.name).replace(/^object \/ /, '') || String(p.name).replace(/^object \/ /, '') === q.name);
    if (!mp) return p;
    const { phys: _old, ...rest } = p;
    return mp.phys ? { ...rest, phys: mp.phys } : rest;
  });
  const kind = normalizeKind(patch.kind) ?? normalizeKind(E.kind) ?? (motion?.model === 'plant' ? 'plant' : motion?.model === 'creature' || motion?.model === 'quadruped' || motion?.model === 'humanoid' ? 'creature' : undefined);
  return {
    ...(motion ? { motion } : {}),
    ...(motion?.rig ? { rig: motion.rig } : {}),
    ...(motion?.wind ? { wind: motion.wind } : {}),
    ...(kind ? { kind } : {}),
    parts,
  };
}

/** The wind it moves by (its `motion.wind`, else its old `wind`, else its parts' as parts). */
export function motionWindOf(E) {
  const wind = normalizeWind(E?.motion?.wind) ?? normalizeWind(E?.wind);
  if (wind) return wind;
  return movesByParts(E) ? normalizeWind({ leaves: 'parts' }) : null;
}

/** Its parts that move in the wind (objects/partPhysics.js partWindOf), by material name. */
export function motionPartWind(E) {
  const byPart = Object.fromEntries((E?.parts ?? []).filter((p) => partWindOf(p)).map((p) => [String(p.name).replace(/^object \/ /, ''), partWindOf(p)]));
  for (const p of E?.pieces ?? []) {
    const pw = partWindOf(p);
    const key = String(p.name).replace(/^object \/ /, '');
    if (pw && !(key in byPart)) byPart[key] = pw;
  }
  return byPart;
}

/** Give one part its physics (one step of the undo by the caller): its role, forces or none. */
export function setPartPhys(part, phys) {
  const { phys: _old, wind: _w, ...rest } = part;
  const P = normalizePhys(typeof phys === 'string' ? (phys === 'none' ? null : { role: phys }) : phys);
  return P ? { ...rest, phys: P } : rest;
}

/**
 * What a part is mapped to from its name (auto-suggest, FEAT-165): its role where its name says so
 * (objects/partPhysics.js roleOfName), else its physics where they are set, else the fitted rig's
 * weights where they are given (`weights`: a part's share, objects/rigFit.js rigWeights). Returns
 * [{ name, phys, by }] for every part; the caller keeps the ones it wants.
 */
export function suggestParts(entry, weights = null) {
  const list = entry?.parts ?? [];
  const out = list.map((p) => {
    const name = String(p.name).replace(/^object \/ /, '');
    if (p.phys) return { name, phys: normalizePhys(p.phys), by: 'its physics' };
    const role = roleOfName(name);
    if (role) return { name, phys: normalizePhys({ role }), by: `its name (${role})` };
    const w = weights?.[name] ?? weights?.[p.name];
    if (w) {
      const top = Object.entries(w).sort((a, b) => b[1] - a[1])[0];
      if (top && top[1] > 0) return { name, phys: normalizePhys({ role: 'body' }), by: `its weights (${top[0]} ${Math.round(top[1] * 100)} %)` };
    }
    return { name, phys: null, by: 'nothing says what it is' };
  });
  return out;
}

/**
 * Fill its parts' physics where it has none: from their names, and optionally one part given
 * explicitly (`map`: { part name: role | phys | 'none' }). → { entry fields, suggested, filled }:
 * `fields` is motionFields' for the new entry, `suggested` every part's mapping, `filled` the
 * names just given a role.
 */
export function fillPartsPhys(entry, map = {}, weights = null, rules = []) {
  const suggested = suggestParts(entry, weights);
  const ruleList = (Array.isArray(rules) ? rules : []).map((r) => (typeof r === 'object' ? normalizeMotionRule(r) : null)).filter(Boolean);
  const filled = [];
  const parts = (entry?.parts ?? []).map((p) => {
    const name = String(p.name).replace(/^object \/ /, '');
    const given = map[name] ?? map[p.name];
    if (given !== undefined) {
      const q = setPartPhys(p, given === null ? 'none' : given);
      if (q.phys && !p.phys) filled.push(name);
      return q;
    }
    if (p.phys) return p;
    const s = suggested.find((q) => q.name === name);
    if (s?.phys) {
      filled.push(name);
      return { ...p, phys: s.phys };
    }
    const rule = ruleList.find((r) => partMatchesRule(p, r, {}));
    if (rule?.phys) {
      filled.push(name);
      return setPartPhys(p, rule.phys);
    }
    return p;
  });
  const base = { ...(entry ?? {}), parts };
  const fields = motionFields(base, {});
  return { fields, parts, suggested, filled, entry: { ...(entry ?? {}), parts, ...fields, motion: fields.motion } };
}

/**
 * Give picked faces to a part (FEAT-165: faces picked in Edit and assigned). The part keeps its
 * faces on its piece (`pieces[].faces`, objects/pieces.js `paintPiece`), or on its part when it
 * has no piece (`parts[].faces`, kept by normalizeEntry). → { entry, piece, part, faces }:
 * `piece` is the piece given the faces (or null), `part` its entry part, `faces` its faces now
 * (sorted, in range). A face now held by another piece is taken from it.
 */
export function assignFacesToPart(entry, partRef, faces) {
  const list = Array.isArray(faces) ? faces : [];
  const picked = [...new Set(list.map((n) => Number(n)).filter((n) => Number.isInteger(n) && n >= 0))].sort((a, b) => a - b);
  const clean = String(partRef ?? '').trim().replace(/^object \/ /, '');
  const pieces = (entry?.pieces ?? []).map((p) => ({ ...p }));
  const piece = pieces.find((p) => p.name === clean || p.name.toLowerCase() === clean.toLowerCase()) ?? null;
  const outPieces = pieces.map((p) => {
    if (p === piece) return p;
    if (!p.faces?.length) return p;
    const keep = p.faces.filter((f) => !picked.includes(f));
    return keep.length === p.faces.length ? p : { ...p, faces: keep };
  });
  if (piece) {
    const cur = new Set([...(piece.faces ?? []), ...picked]);
    piece.faces = [...cur].sort((a, b) => a - b);
  }
  const parts = (entry?.parts ?? []).map((p) => {
    const name = String(p.name).replace(/^object \/ /, '');
    if (name !== clean && name.toLowerCase() !== clean.toLowerCase()) return p;
    const rest = (outPieces ?? []).find((q) => q.name.replace(/^object \/ /, '') === name);
    return { ...p, ...(!piece ? { faces: [...new Set([...(p.faces ?? []), ...picked])].sort((a, b) => a - b) } : {}), ...(rest?.faces ? {} : {}) };
  });
  const part = parts.find((p) => String(p.name).replace(/^object \/ /, '') === clean) ?? parts.find((p) => String(p.name).replace(/^object \/ /, '').toLowerCase() === clean.toLowerCase());
  const out = { ...(entry ?? {}), parts, ...(outPieces.length ? { pieces: outPieces } : {}) };
  return { entry: out, piece, part, faces: piece ? piece.faces : (part?.faces ?? picked) };
}

/** The faces a motion part owns: its piece's `faces` (objects/pieces.js), else its part's. */
export function facesOfMotionPart(entry, partRef) {
  const clean = String(partRef ?? '').trim().replace(/^object \/ /, '');
  const piece = (entry?.pieces ?? []).find((p) => String(p.name).replace(/^object \/ /, '') === clean);
  if (piece?.faces?.length) return [...piece.faces];
  const part = (entry?.parts ?? []).find((p) => String(p.name).replace(/^object \/ /, '') === clean);
  return part?.faces ? [...part.faces] : [];
}

export { OBJECT_KINDS };

/* ---------------- mapping by a rule (FEAT-165) ----------------
 *
 * A part is mapped by a rule when its name says nothing: by its colour (green is leaves),
 * by a band of its height (the top of a plant is its leaves), or by its material part
 * (glass is glass). One rule, one match:
 *
 *   { by: 'colour',   role: 'leaves' }
 *   { by: 'height',   from: 0.6, to: 1, role: 'leaves' }   (from/to: a share of its height)
 *   { by: 'material', material: 'glass', role: 'glass' }
 *
 * `phys` may stand for `role` (objects/partPhysics.js normalizePhys). A part already mapped
 * keeps its physics unless the rule says `force: true`.
 */

export const MOTION_RULE_BYS = {
  colour: 'By colour (green is leaves)',
  height: 'By a band of its height',
  material: 'By its material part',
};

const clamp01 = (v, d) => (Number.isFinite(+v) ? Math.min(1, Math.max(0, +v)) : d);

/** A part's colour as [r, g, b] 0–255, or null: '#rrggbb', [r, g, b] (0–1 or 0–255). */
export function partColour(part) {
  const c = part?.color ?? part?.colour;
  if (typeof c === 'string') {
    const m = /^#?([0-9a-f]{6})$/i.exec(c.trim());
    if (!m) return null;
    const n = parseInt(m[1], 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  if (Array.isArray(c) && c.length >= 3 && c.slice(0, 3).every(Number.isFinite)) {
    const k = Math.max(c[0], c[1], c[2]) <= 1 ? 255 : 1;
    return c.slice(0, 3).map((v) => Math.min(255, Math.max(0, v * k)));
  }
  return null;
}

/** A rule made whole, or null: a known `by` and a role (or phys) to give its parts. */
export function normalizeMotionRule(r = {}) {
  if (!r || typeof r !== 'object' || !MOTION_RULE_BYS[r.by]) return null;
  const phys = normalizePhys(r.phys) ?? normalizePhys(typeof r.role === 'string' ? { role: r.role } : null);
  if (!phys) return null;
  const num = (v, lo, hi, d) => (Number.isFinite(+v) ? Math.min(hi, Math.max(lo, +v)) : d);
  return {
    by: r.by,
    phys,
    ...(r.by === 'colour' ? { threshold: clamp01(r.threshold, 0.5) } : {}),
    ...(r.by === 'height' ? { from: clamp01(r.from, 0.6), to: clamp01(r.to, 1) } : {}),
    ...(r.by === 'material' ? { material: String(r.material ?? '').trim().toLowerCase(), ...(Number.isFinite(num(r.maxShare, 0, 1, 1)) ? {} : {}) } : {}),
    ...(r.force ? { force: true } : {}),
  };
}

/**
 * Where a part sits in its height (0 at its foot, 1 at its top), or null when it is not known:
 * from its own y (`y0`/`y1`, `minY`/`maxY`, a middle `y`/`centerY`), from a caller's stats
 * (`stats`: { part name: { y0, y1 } }, with the whole `y0`/`y1`), or a share it already carries
 * (`frac`/`heightFrac`/`t`).
 */
export function partHeightFrac(part, ctx = {}) {
  const frac = part?.frac ?? part?.heightFrac ?? part?.t;
  if (Number.isFinite(+frac)) return clamp01(frac, 0);
  const clean = String(part?.name ?? '').replace(/^object \/ /, '');
  const st = ctx.stats?.[part?.name] ?? ctx.stats?.[clean];
  const y0 = [part?.y0, part?.minY, st?.y0, ctx.y0].find(Number.isFinite);
  const y1 = [part?.y1, part?.maxY, st?.y1, ctx.y1].find(Number.isFinite);
  const mid = [part?.y, part?.centerY, part?.midY].find(Number.isFinite);
  if (mid != null && y0 != null && y1 != null && y1 > y0) return clamp01((mid - y0) / (y1 - y0), 0);
  const lo = [part?.y0, part?.minY, st?.y0].find(Number.isFinite);
  const hi = [part?.y1, part?.maxY, st?.y1].find(Number.isFinite);
  const wholeY0 = [ctx.stats?.y0, ctx.y0, part?.y0, part?.minY, st?.y0].find(Number.isFinite);
  const wholeY1 = [ctx.stats?.y1, ctx.y1, part?.y1, part?.maxY, st?.y1].find(Number.isFinite);
  if (lo != null && hi != null && wholeY0 != null && wholeY1 != null && wholeY1 > wholeY0) return clamp01((((lo + hi) / 2) - wholeY0) / (wholeY1 - wholeY0), 0);
  return null;
}

/** Does this part match this rule? `ctx`: { y0, y1, stats } as partHeightFrac. */
export function partMatchesRule(part, rule, ctx = {}) {
  const R = normalizeMotionRule(rule);
  if (!R || !part) return false;
  if (R.by === 'material') return !!R.material && String(part.material ?? '').trim().toLowerCase() === R.material;
  if (R.by === 'colour') {
    const c = partColour(part);
    return !!c && leafColour(c[0], c[1], c[2]) >= R.threshold;
  }
  const t = partHeightFrac(part, ctx);
  return t != null && t >= Math.min(R.from, R.to) && t <= Math.max(R.from, R.to);
}

/**
 * Map its parts by rules (FEAT-165): every part a rule matches gets that rule's phys, first rule
 * first. A part already mapped keeps its phys unless its rule says `force`. → { entry, fields,
 * parts, mapped } (`mapped`: the names just given a role, in part order).
 */
export function applyMotionRules(entry, rules = [], ctx = {}) {
  const list = (Array.isArray(rules) ? rules : []).map(normalizeMotionRule).filter(Boolean);
  const mapped = [];
  const parts = (entry?.parts ?? []).map((p) => {
    const name = String(p.name).replace(/^object \/ /, '');
    const rule = list.find((r) => partMatchesRule(p, r, ctx));
    if (!rule || (p.phys && !rule.force)) return p;
    if (!p.phys) mapped.push(name);
    return setPartPhys(p, rule.phys);
  });
  // (an entry made whole carries its motion map, objects/modelLibrary.js normalizeEntry: its listed parts
  // take the parts just mapped, and its model, when it was only the one its old parts implied, is
  // implied again by the new: green leaves make it a plant; a model chosen otherwise is kept)
  let motion = entry?.motion;
  if (motion && typeof motion === 'object') {
    const changed = parts.filter((p, i) => p !== entry.parts[i]).map((p) => normalizeMotionPart(p));
    const was = (q) => changed.some((c) => c.name === normalizeMotionPart(q).name);
    const { model, ...rest } = motion;
    const implied = normalizeMotion({ ...entry, motion: { ...rest } })?.model;
    motion = { ...rest, ...(model && model !== implied ? { model } : {}) };
    if (Array.isArray(rest.parts) && rest.parts.length) motion.parts = [...rest.parts.filter((q) => !was(q)), ...changed];
  }
  const base = { ...(entry ?? {}), parts, ...(motion ? { motion } : {}) };
  const fields = motionFields(base, {});
  return { fields, parts, mapped, entry: { ...(entry ?? {}), parts, ...fields, motion: fields.motion } };
}

/** The rules a plant's parts suggest themselves by: green as leaves, the top band as leaves. */
export const plantRules = [
  normalizeMotionRule({ by: 'colour', role: 'leaves' }),
  normalizeMotionRule({ by: 'height', from: 0.6, to: 1, role: 'leaves' }),
];

/* ---------------- painted vertex groups and weights (FEAT-165) ----------------
 *
 * `motion.vertices`: one vertex group per part, as runs of vertex indices:
 *   [{ part, runs: [[start, n], ...] }]
 * (vertex k is in the running group's part; a painted vertex's old group loses it, as a picked
 * face is taken from the piece that had it). `motion.weights`: one sparse override per vertex,
 * [{ vertex, bone, weight }] (the vertex's whole share: it overrides rigWeights, and paintedWeights
 * sums them clean into a { index, weight } pair in rigWeights' order).
 */

/** A painted vertex group made whole, or null: its part (clean) and its runs (sorted, merged). */
export function normalizeVertexGroup(g = {}) {
  const part = String(g.part ?? '').trim().replace(/^object \/ /, '').slice(0, 60);
  if (!part || !Array.isArray(g.runs)) return null;
  const runs = g.runs
    .map((r) => [Number(r?.[0]), Number(r?.[1])])
    .filter(([s, n]) => Number.isInteger(s) && s >= 0 && Number.isInteger(n) && n > 0)
    .sort((a, b) => a[0] - b[0]);
  const merged = [];
  for (const [s, n] of runs) {
    const last = merged[merged.length - 1];
    if (last && s <= last[0] + last[1]) last[1] = Math.max(last[0] + last[1], s + n) - last[0];
    else merged.push([s, n]);
  }
  return merged.length ? { part, runs: merged } : null;
}

export function normalizeVertexGroups(list) {
  if (!Array.isArray(list)) return null;
  const groups = list.map(normalizeVertexGroup).filter(Boolean);
  return groups.length ? groups : null;
}

/** One painted weight override made whole, or null. */
export function normalizePaintedWeight(w = {}) {
  const vertex = Number(w.vertex);
  const bone = String(w.bone ?? '').trim().slice(0, 60);
  const weight = Number(w.weight);
  if (!Number.isInteger(vertex) || vertex < 0 || !bone || !Number.isFinite(weight) || weight < 0 || weight > 1) return null;
  return { vertex, bone, weight };
}

export function normalizePaintedWeights(list) {
  if (!Array.isArray(list)) return null;
  const out = list.map(normalizePaintedWeight).filter(Boolean);
  return out.length ? out : null;
}

/** The painted groups of an entry (its `motion.vertices`), made whole: [] when none. */
export const vertexGroupsOf = (E) => normalizeVertexGroups(E?.motion?.vertices) ?? [];

/** The vertices of a painted group (sorted), or [] when it has none. */
export function vertexGroupOf(E, partRef) {
  const clean = String(partRef ?? '').trim().replace(/^object \/ /, '');
  const g = vertexGroupsOf(E).find((q) => q.part === clean);
  if (!g) return [];
  const out = [];
  for (const [s, n] of g.runs) for (let k = s; k < s + n; k++) out.push(k);
  return out;
}

/** Runs from a list of vertex indices (sorted, merged): [[start, n], ...]. */
function runsOf(list) {
  const vs = [...new Set((Array.isArray(list) ? list : []).map(Number).filter((n) => Number.isInteger(n) && n >= 0))].sort((a, b) => a - b);
  const runs = [];
  for (const v of vs) {
    const last = runs[runs.length - 1];
    if (last && v === last[0] + last[1]) last[1]++;
    else runs.push([v, 1]);
  }
  return runs;
}

/** A group's runs with `vertices` taken out (the group keeps what is left; [] when it held nothing else). */
function runsWithout(runs, taken) {
  const set = new Set(taken);
  const out = [];
  for (const [s, n] of runs ?? []) {
    let cur = null;
    for (let k = s; k < s + n; k++) {
      if (set.has(k)) cur = null;
      else if (cur) cur[1]++;
      else out.push((cur = [k, 1]));
    }
  }
  return out;
}

/**
 * Paint vertices into a part's vertex group (FEAT-165): a painted vertex is taken from the group
 * that had it (one group a vertex). → { entry, group, vertices } (`group` its new group or null,
 * `vertices` its sorted vertices now). A part given vertices nowhere new keeps its group.
 */
export function paintVertexGroup(entry, partRef, vertices) {
  const clean = String(partRef ?? '').trim().replace(/^object \/ /, '').slice(0, 60);
  const picked = [...new Set((Array.isArray(vertices) ? vertices : []).map(Number).filter((n) => Number.isInteger(n) && n >= 0))].sort((a, b) => a - b);
  const groups = vertexGroupsOf(entry).map((g) => ({ ...g, runs: g.runs.map((r) => [...r]) }));
  let mine = groups.find((g) => g.part === clean);
  if (!clean) return { entry, group: mine ?? null, vertices: picked };
  for (const g of groups) {
    if (g === mine) continue;
    g.runs = runsWithout(g.runs, picked);
  }
  if (!mine) {
    mine = { part: clean, runs: [] };
    groups.push(mine);
  }
  mine.runs = runsOf([...vertexGroupOf(entry, clean), ...picked]);
  const out = groups.map((g) => normalizeVertexGroup(g)).filter(Boolean);
  const outEntry = { ...(entry ?? {}), motion: { ...(entry?.motion ?? {}), ...(out.length ? { vertices: out } : { vertices: undefined }) } };
  return { entry: outEntry, group: out.find((g) => g.part === clean) ?? null, vertices: mine.runs.length ? vertexGroupOf(outEntry, clean) : [] };
}

/**
 * Paint a vertex's weight to a bone (FEAT-165): replaces any override for that vertex on that
 * bone; a weight of 0 paints it back off. → { entry, weight } (the override made whole, or null).
 */
export function paintWeight(entry, vertex, bone, weight) {
  const w = normalizePaintedWeight({ vertex, bone, weight });
  const rest = normalizePaintedWeights(entry?.motion?.weights) ?? [];
  if (!w) return { entry, weight: null };
  const kept = rest.filter((q) => !(q.vertex === w.vertex && q.bone === w.bone));
  const list = w.weight > 0 ? [...kept, w] : kept;
  const out = { ...(entry ?? {}), motion: { ...(entry?.motion ?? {}), ...(list.length ? { weights: list } : { weights: undefined }) } };
  return { entry: out, weight: w.weight > 0 ? w : null };
}

/**
 * A vertex's painted weight: its override's share for `bone` (its fitted weight where there is
 * no override), or null when neither says. `base`: a rigWeights-style { index, weight } (its
 * per-vertex bone slots), or a plain { bone name: share } map.
 */
export function paintedWeightOf(entry, vertex, bone, base = null) {
  const own = (normalizePaintedWeights(entry?.motion?.weights) ?? []).find((q) => q.vertex === vertex && q.bone === bone);
  if (own) return own.weight;
  if (!base) return null;
  if (base.index && base.weight) {
    const rig = normalizeRig(entry?.motion?.rig ?? entry?.rig);
    const bones = rig ? rigBoneList(rig).map((b) => b.name) : [];
    const per = Math.max(1, Math.round(base.index.length / Math.max(1, base.index.length / 4)));
    for (let s = 0; s < per; s++) if (bones[base.index[vertex * per + s]] === bone) return base.weight[vertex * per + s];
    return null;
  }
  return Number.isFinite(base[bone]) ? base[bone] : null;
}

/**
 * Its skinned weights with its painted overrides (FEAT-165): `base` is rigWeights' { index,
 * weight } (4 a vertex, in rigBoneList order); a painted vertex takes its overrides' shares
 * alone (missing bones in such a vertex count 0), every other keeps `base`'s. → a new { index,
 * weight }, each vertex's shares still summing to 1 where they summed to 1 before. An unknown
 * painted bone is ignored.
 */
export function paintedWeights(entry, base) {
  const rig = normalizeRig(entry?.motion?.rig ?? entry?.rig);
  if (!rig || !base?.index || !base?.weight || !base.index.length) return base;
  const bones = rigBoneList(rig).map((b) => b.name);
  const per = Math.max(1, Math.round(base.index.length / Math.max(1, base.index.length / 4)));
  const index = new base.index.constructor(base.index);
  const weight = new base.weight.constructor(base.weight);
  const byVertex = new Map();
  for (const w of normalizePaintedWeights(entry?.motion?.weights) ?? []) {
    if (!bones.includes(w.bone)) continue;
    if (!byVertex.has(w.vertex)) byVertex.set(w.vertex, []);
    byVertex.get(w.vertex).push(w);
  }
  // (nothing painted: the fit itself, not a copy of it)
  if (!byVertex.size) return base;
  for (const [vertex, list] of byVertex) {
    if (vertex < 0 || (vertex + 1) * per > index.length) continue;
    const top = [...list].sort((a, b) => b.weight - a.weight).slice(0, per);
    const sum = top.reduce((s, q) => s + q.weight, 0);
    for (let s = 0; s < per; s++) {
      const q = top[s];
      index[vertex * per + s] = q ? bones.indexOf(q.bone) : 0;
      weight[vertex * per + s] = q && sum > 0 ? q.weight / sum : 0;
    }
  }
  return { index, weight };
}

/* ---------------- the skeleton's joints as handles (FEAT-165) ----------------
 *
 * jointHandles gives a rig's joints as handle data — { name, parent, pos } in the bones' frame
 * (rigBoneList), the same data the Rig's boneHandles draws on a designed body and drags. Here
 * only the data: setBonePos writes a dragged joint back into its rig (a quadruped's bones, an
 * octopus's, a pivot's `at`), so the fit is fixed where it is wrong and saved in the entry.
 */

/** A rig's joints as handles: [{ name, parent, pos }] (its bones' frame), parents first. */
export function jointHandles(entryOrRig) {
  const rig = normalizeRig(entryOrRig?.motion?.rig ?? entryOrRig?.rig ?? entryOrRig);
  if (!rig) return [];
  return rigBoneList(rig).map((b) => ({ name: b.name, parent: b.parent ?? null, pos: [...(b.pos ?? [0, 0, 0])] }));
}

/**
 * A rig with one joint moved to `pos` (its bones' frame): a quadruped's / octopus's bone, or a
 * pivot's `at` (its object-frame place). → a new rig made whole, or null when the joint is not
 * in it / pos is not a place. The entry is not changed.
 */
export function setBonePos(rig, name, pos) {
  const R = normalizeRig(rig);
  if (!R || !Array.isArray(pos) || pos.length !== 3 || !pos.every(Number.isFinite)) return null;
  const p = pos.map((v) => +v);
  const clone = JSON.parse(JSON.stringify(R));
  if (clone.kind === 'pivots') {
    if (name === 'body') clone.body = p;
    else {
      const q = (clone.pivots ?? []).find((x) => x.name === name);
      if (!q) return null;
      q.at = p;
    }
    return normalizeRig(clone);
  }
  if (!clone.bones || !(name in clone.bones)) return null;
  clone.bones[name] = p;
  return normalizeRig(clone);
}

/**
 * An entry with one rig joint moved (FEAT-165: a handle dragged on the object, rig/objects
 * stages): the new rig in step on `rig` and `motion.rig` (motionFields). → { entry, rig }:
 * `rig` the new rig whole, or null when the entry has none / the joint is not in it.
 */
export function moveJoint(entry, name, pos) {
  const rig = normalizeRig(entry?.motion?.rig ?? entry?.rig);
  const next = setBonePos(rig, name, pos);
  if (!next) return { entry, rig: null };
  const fields = motionFields({ ...(entry ?? {}), rig: next }, { rig: next });
  return { entry: { ...(entry ?? {}), ...fields }, rig: next };
}

/* ---------------- soft and cloth parts (FEAT-165) ----------------
 *
 * A part whose phys body is soft or cloth (objects/partPhysics.js BODY_TYPES) is a net in the
 * world's one line simulation. Its spec is made from the part's box (its own frame): a soft
 * body's middle and size (sim/softBodies.js makeSoft's { kind, at, size, ... }), a cloth's origin,
 * across and down and width and height (sim/lines.js makeCloth's opts, as sim/hangingCloth.js
 * addBuiltNets reads a built cloth). specsOfMotionParts returns them for a built to take as its
 * own `built.softs` / `built.cloths` (models/voxelizer.js calls addBuiltSofts / addBuiltNets on a
 * built's), so a mapped object behaves as a model that declared them.
 *
 *   motion.softs:  [{ part, kind, at, size, color?, gas?, fill?, detail?, name?, string? }]
 *   motion.cloths: [{ part, material, origin, u, v, width, height, spacing?, wet?, color?, name?, wall? }]
 */

const cleanPartName = (n) => String(n ?? '').trim().replace(/^object \/ /, '').slice(0, 60);
const cleanVec = (v, d = null) => (Array.isArray(v) && v.length === 3 && v.every(Number.isFinite) ? v.map(Number) : d);

/** A soft/cloth net spec made whole from a saved one (in the object's own frame), or null. */
export function normalizeNetSpec(spec = {}, kind) {
  if (!spec || typeof spec !== 'object') return null;
  const part = cleanPartName(spec.part ?? spec.name);
  if (kind === 'soft') {
    const at = cleanVec(spec.at);
    if (!at) return null;
    const size = Array.isArray(spec.size) && spec.size.every(Number.isFinite) ? spec.size.slice(0, 3) : (Number.isFinite(+spec.size) && +spec.size > 0 ? +spec.size : 1);
    return {
      ...(part ? { part } : {}),
      kind: String(spec.kind ?? 'ball').trim().slice(0, 40) || 'ball',
      at,
      size,
      ...(spec.color != null ? { color: spec.color } : {}),
      ...(spec.gas ? { gas: String(spec.gas) } : {}),
      ...(Number.isFinite(+spec.fill) ? { fill: Math.min(2, Math.max(0, +spec.fill)) } : {}),
      ...(Number.isFinite(+spec.detail) ? { detail: Math.min(2, Math.max(0, Math.round(+spec.detail))) } : {}),
      ...(spec.name ? { name: String(spec.name).slice(0, 60) } : {}),
      ...(spec.string && typeof spec.string === 'object' ? { string: { ...(Number.isFinite(+spec.string.length) ? { length: Math.max(0, +spec.string.length) } : {}), ...(cleanVec(spec.string.to) ? { to: cleanVec(spec.string.to) } : {}), ...(Number.isFinite(+spec.string.seg) ? { seg: Math.max(1, Math.round(+spec.string.seg)) } : {}) } } : {}),
    };
  }
  const origin = cleanVec(spec.origin ?? spec.at);
  if (!origin) return null;
  const width = Number.isFinite(+spec.width) && +spec.width > 0 ? +spec.width : null;
  const height = Number.isFinite(+spec.height) && +spec.height > 0 ? +spec.height : null;
  if (!width || !height) return null;
  return {
    ...(part ? { part } : {}),
    material: String(spec.material ?? 'cotton').trim().slice(0, 40) || 'cotton',
    origin,
    u: cleanVec(spec.u, [1, 0, 0]),
    v: cleanVec(spec.v, [0, -1, 0]),
    width,
    height,
    ...(Number.isFinite(+spec.spacing) && +spec.spacing > 0 ? { spacing: +spec.spacing } : {}),
    ...(Number.isFinite(+spec.wet) ? { wet: Math.min(4, Math.max(0, +spec.wet)) } : {}),
    ...(spec.color != null ? { color: spec.color } : {}),
    ...(spec.name ? { name: String(spec.name).slice(0, 60) } : {}),
    ...(spec.wall ? { wall: true } : {}),
  };
}

export function normalizeNetSpecs(list, kind) {
  if (!Array.isArray(list)) return null;
  const out = list.map((s) => normalizeNetSpec(s, kind)).filter(Boolean);
  return out.length ? out : null;
}

/**
 * The net a part gets (FEAT-165): 'soft' | 'cloth' | null. By its phys body first, else by the
 * motion model when it is soft or cloth (the whole object is that net: its parts that are not
 * rigid are its skin).
 */
export function softNetOf(part, model = null) {
  const body = normalizePhys(part?.phys)?.body;
  if (body === 'soft' || body === 'cloth') return body;
  if (model === 'soft' || model === 'cloth') {
    const role = normalizePhys(part?.phys)?.role;
    if (!role || role === 'body' || role === 'skin' || role === 'flesh') return model;
  }
  return null;
}

/** Its box ({ min: [x,y,z], max: [x,y,z] } / centre `c` + `size`), from a part or a caller's stat. */
function partBox(part, st = null) {
  const b = part?.box ?? st?.box;
  if (b && Array.isArray(b.min) && Array.isArray(b.max)) return { min: b.min.map(Number), max: b.max.map(Number) };
  const c = cleanVec(part?.c ?? part?.center ?? st?.c ?? st?.center);
  const s = Array.isArray(part?.size ?? st?.size) ? (part?.size ?? st?.size).map(Number) : null;
  if (c && s) return { min: c.map((v, i) => v - s[i] / 2), max: c.map((v, i) => v + s[i] / 2) };
  const lo = [part?.x0 ?? st?.x0, part?.y0 ?? st?.y0, part?.z0 ?? st?.z0];
  const hi = [part?.x1 ?? st?.x1, part?.y1 ?? st?.y1, part?.z1 ?? st?.z1];
  if (lo.every(Number.isFinite) && hi.every(Number.isFinite)) return { min: lo.map(Number), max: hi.map(Number) };
  return null;
}

const boxSize = (b) => [b.max[0] - b.min[0], b.max[1] - b.min[1], b.max[2] - b.min[2]];
const boxCentre = (b) => [(b.min[0] + b.max[0]) / 2, (b.min[1] + b.max[1]) / 2, (b.min[2] + b.max[2]) / 2];

/**
 * A soft part's net spec from its box (FEAT-165): its middle and a size (its box's mean edge
 * over a kind's, so a part keeps about its own size). `opts`: { kind, gas, fill, detail, color,
 * string } overrides. → { part, kind, at, size, ... } or null when no box is known.
 */
export function softSpecOf(part, opts = {}) {
  const b = partBox(part, opts.stat);
  if (!b) return null;
  const s = boxSize(b);
  const mean = Math.max(0.01, (s[0] + s[1] + s[2]) / 3);
  return normalizeNetSpec({
    part: part?.name,
    kind: opts.kind ?? 'ball',
    at: boxCentre(b),
    size: opts.size ?? mean / 0.3,
    color: opts.color ?? part?.color ?? part?.colour,
    gas: opts.gas,
    fill: opts.fill,
    detail: opts.detail,
    name: opts.name ?? part?.name,
    string: opts.string,
  }, 'soft');
}

/**
 * A cloth part's net spec from its box (FEAT-165): hung from its top, across in x, down in y
 * (the part's own frame). `opts`: { material, u, v, spacing, wet, wall } overrides. A flat part
 * (thin in z) is how it is cut; a part tall in y hangs that tall. → spec or null.
 */
export function clothSpecOf(part, opts = {}) {
  const b = partBox(part, opts.stat);
  if (!b) return null;
  const s = boxSize(b);
  return normalizeNetSpec({
    part: part?.name,
    material: opts.material ?? part?.material ?? 'cotton',
    origin: [b.min[0], b.max[1], boxCentre(b)[2]],
    u: opts.u ?? [1, 0, 0],
    v: opts.v ?? [0, -1, 0],
    width: Math.max(0.01, s[0]),
    height: Math.max(0.01, s[1]),
    spacing: opts.spacing,
    wet: opts.wet,
    color: opts.color ?? part?.color ?? part?.colour,
    name: opts.name ?? part?.name,
    wall: opts.wall,
  }, 'cloth');
}

/**
 * The soft and cloth specs of its mapped parts (FEAT-165): one net per soft/cloth part, from a
 * caller's stats (`stats`: { part name: { box / c / size / x0.. } }), merged with any spec a part
 * already carries (`motion.softs` / `motion.cloths`, or a part's own `soft` / `cloth` spec). A
 * part with no box and no saved spec gets none. → { softs, cloths } (each part's spec, its `part`
 * naming it).
 */
export function specsOfMotionParts(entry, { stats = {}, model = null } = {}) {
  const motion = normalizeMotion(entry) ?? {};
  const parts = motion.parts ?? [];
  const savedSoft = new Map((motion.softs ?? []).map((s) => [s.part, s]));
  const savedCloth = new Map((motion.cloths ?? []).map((s) => [s.part, s]));
  const softs = [], cloths = [];
  for (const p of parts) {
    const name = cleanPartName(p.name);
    const src = (entry?.parts ?? []).find((q) => cleanPartName(q.name) === name) ?? p;
    const net = softNetOf(src, model ?? motion.model);
    if (!net) continue;
    const st = stats[name] ?? stats[p.name];
    if (net === 'soft') {
      const made = savedSoft.get(name) ?? normalizeNetSpec(src.soft, 'soft') ?? softSpecOf(src, { stat: st });
      if (made) softs.push(made);
    } else {
      const made = savedCloth.get(name) ?? normalizeNetSpec(src.cloth, 'cloth') ?? clothSpecOf(src, { stat: st });
      if (made) cloths.push(made);
    }
  }
  return { softs, cloths };
}

/**
 * Give a part its net spec by hand (FEAT-165): a saved soft/cloth spec on its motion, by the
 * part's name. → { entry, spec } (the spec made whole, or null when it is not a spec).
 */
export function setPartNetSpec(entry, partRef, spec, kind) {
  const k = kind === 'cloth' ? 'cloth' : 'soft';
  const made = normalizeNetSpec({ ...(spec ?? {}), part: cleanPartName(partRef) }, k);
  if (!made) return { entry, spec: null };
  const key = k === 'soft' ? 'softs' : 'cloths';
  const list = [...((entry?.motion?.[key] ?? [])), made].filter((s, i, a) => a.findIndex((q) => cleanPartName(q.part) === cleanPartName(s.part)) === i);
  const out = { ...(entry ?? {}), motion: { ...(entry?.motion ?? {}), [key]: normalizeNetSpecs(list, k) ?? undefined } };
  return { entry: out, spec: made };
}

/* ---------------- the parts' forces: plant dynamics (FEAT-165) ----------------
 *
 * Each mapped part sways as a damped spring driven by the wind's drag: its phys (objects/partPhysics.js) gives its
 * wind response (none, bend, flutter), its stiffness (0–1: its natural frequency and how far it gives), its damping
 * (0–1) and its mass (kg; else its role's). A gale bends a trunk more than a breeze, a stiffer one less; a heavier
 * one answers slower; more damping settles it sooner. Leaves flutter on top, by their give. No three.js: the Rig's
 * mapped figure (render/riggedObject.js) and the tests step it the same way.
 *
 *   swayParams(phys) → { response, give, omega, zeta, mass, maxBend }
 *   stepSway(state, parts, wind, dt, t) → state: { [part]: { x (bend, rad), v, flutter (rad) } }
 *     parts: [{ name, phys }]; wind: { speed (m/s), gust (0–1), push ({ [part] | '*': impulse, rad/s }) }
 */

/** A role's mass when the part has none (kg, a few metres' plant or a vehicle's part). */
export const ROLE_MASS = { trunk: 120, branch: 25, leaves: 2, fruit: 1.5, flowers: 0.3, mast: 400, sail: 30, flag: 2, line: 3, yard: 80, hair: 0.2, mane: 0.5, tail: 2, awning: 6, garment: 1.5 };
/** The wind (m/s) at which a part gives fully (its maxBend × its give). */
export const SWAY_FULL_WIND = 25;

/** A part's sway from its phys: its response, give (0–1), natural pulse (rad/s), damping ratio, mass, its largest bend. */
export function swayParams(phys) {
  const P = normalizePhys(phys) ?? { wind: 'none', stiffness: 1, damping: 0 };
  const response = P.wind ?? 'none';
  const give = response === 'none' ? 0 : 1 - 0.85 * (P.stiffness ?? 1);
  const mass = P.kg ?? ROLE_MASS[P.role] ?? 10;
  // (its natural frequency by its stiffness, slower by its mass: a 120 kg trunk about 1 Hz at 0.6, a 2 kg frond about 0.8 Hz)
  const f0 = 0.35 + 2.4 * (P.stiffness ?? 1);
  const m = Math.min(20, Math.max(0.25, Math.pow(mass / 10, 0.25)));
  const omega = (2 * Math.PI * f0) / m;
  const zeta = 0.15 + 0.75 * (P.damping ?? 0);
  return { response, give, omega, zeta, mass, maxBend: response === 'flutter' ? 0.35 : 0.3 };
}

/** The wind as it blows at t (m/s): its speed with its gusts (0–1: how gusty), out of step by phase ph. */
export function gustAt(speed, gust, t, ph = 0) {
  const g = Math.max(0, Math.min(1, gust ?? 0));
  return Math.max(0, speed * (1 + g * (0.5 * Math.sin(0.7 * t + ph) + 0.3 * Math.sin(1.9 * t + 2 * ph) + 0.2 * Math.sin(4.3 * t + 3 * ph))));
}

/**
 * One step of every mapped part's sway (dt s, at time t): each part's bend x driven towards the wind's push on it
 * (maxBend × give × (v / SWAY_FULL_WIND)², a drag) through its spring and damper; a flutter on top of a fluttering
 * part. A `push` (a hit) adds to its bend's speed. Substeps of at most 1/120 s. → state (changed in place).
 */
export function stepSway(state, parts, wind = {}, dt = 0, t = 0) {
  const S = state ?? {};
  const speed = Math.max(0, +wind.speed || 0);
  for (const [i, p] of (parts ?? []).entries()) {
    const name = cleanPartName(p.name);
    const K = p.params ?? swayParams(p.phys);
    const s = (S[name] ??= { x: 0, v: 0, flutter: 0 });
    const imp = wind.push?.[name] ?? wind.push?.['*'] ?? 0;
    if (imp) s.v += imp / Math.max(0.25, Math.pow(K.mass / 10, 0.25));
    const n = Math.max(1, Math.ceil(dt * 120));
    const h = dt / n;
    for (let k = 0; k < n; k++) {
      const tt = t + k * h;
      const v = gustAt(speed, wind.gust, tt, i * 1.7);
      const target = K.maxBend * K.give * Math.min(1.3, (v / SWAY_FULL_WIND) ** 2);
      const a = K.omega * K.omega * (target - s.x) - 2 * K.zeta * K.omega * s.v;
      s.v += a * h;
      s.x += s.v * h;
    }
    s.x = Math.max(-1.2, Math.min(1.2, s.x));
    s.flutter = K.response === 'flutter' ? K.give * Math.min(1.2, speed / SWAY_FULL_WIND) * 0.15 * Math.sin(2 * Math.PI * (3 + 2 * K.give) * t + i * 2.3) : 0;
  }
  return S;
}

/* ---------------- the motion map from a rig file (FEAT-165 ⇄ FEAT-181) ----------------
 *
 * A rig prepared from an object's parts (objects/rigPrep.js prepareRig, saved as a rig file: rig/rigFiles.js) is read
 * into its motion map: `motion.rigFile` names it ('file#rig': its skeleton), and each of its parts is mapped with the
 * physics its use implies (bends: a trunk or a mast; flutters: leaves; hangs: fruit; on a pivot: by its name; cloth:
 * a sail; a line). The parts' forces are then edited on the map (setMotionPartPhys), in 📦 Objects or the Rig.
 */

/** A rig file's part use as a role (when its name says none). */
const ROLE_OF_USE = { bend: 'trunk', flutter: 'leaves', hang: 'fruit', cloth: 'sail', line: 'line', garment: 'garment', gear: 'gear', pivot: null, rigid: null };

/** A rig part (prepareRig's: { name, use }) as a motion part: { name, phys }. */
export function motionPartOfRigPart(rp) {
  const name = cleanPartName(rp?.name);
  const named = roleOfName(name);
  const role = rp?.use === 'bend' && /mast|pole/i.test(name) ? 'mast' : named ?? ROLE_OF_USE[rp?.use] ?? (rp?.use === 'pivot' ? 'metal part' : 'body');
  return { name, phys: normalizePhys({ role }) };
}

/**
 * The motion fields of an entry with its prepared rig read into it (prep, or a rig file's rig: { skeleton, parts }):
 * `motion.rigFile` set (ref: 'file#rig'), its parts mapped by their use (those already mapped keep their phys), its
 * model a plant when what bends carries leaves (or the entry is one), else the model it had, else rigid. → motionFields'.
 */
export function motionFromRig(entry, rig, { ref = null } = {}) {
  const E = entry ?? {};
  const had = normalizeMotion(E);
  const old = new Map((had?.parts ?? []).map((p) => [p.name, p]));
  const parts = (rig?.parts ?? []).map((rp) => old.get(cleanPartName(rp.name)) ?? motionPartOfRigPart(rp));
  for (const p of had?.parts ?? []) if (!parts.some((q) => q.name === p.name)) parts.push(p);
  const uses = new Set((rig?.parts ?? []).map((p) => p.use));
  const plant = normalizeKind(E.kind) === 'plant' || (uses.has('bend') && (uses.has('flutter') || uses.has('hang')) && !uses.has('pivot'));
  const model = plant ? 'plant' : had?.model && had.model !== 'creature' ? had.model : had?.rig ? had.model : 'rigid';
  const motion = { ...(E.motion && typeof E.motion === 'object' ? E.motion : {}), model, parts, ...(ref ? { rigFile: String(ref).slice(0, 120) } : {}) };
  return motionFields({ ...E, motion }, {});
}

/** An entry's motion part's physics set (by its name): → motionFields' (a part not mapped yet is added). */
export function setMotionPartPhys(entry, name, phys) {
  const E = entry ?? {};
  const M = normalizeMotion(E) ?? {};
  const key = cleanPartName(name);
  const parts = (M.parts ?? []).slice();
  const k = parts.findIndex((p) => p.name === key);
  const next = setPartPhys(k >= 0 ? parts[k] : { name: key }, phys);
  if (k >= 0) parts[k] = next;
  else parts.push(next);
  return motionFields({ ...E, motion: { ...(E.motion ?? {}), ...(M.model ? { model: M.model } : {}), parts } }, {});
}

/**
 * Auto-suggest first (FEAT-165): its parts mapped by their names, else by the plant's rules (green leaves, the top
 * band) when it is a plant (its kind, its model or its wind), else left for the user; a rig given (its prepared rig
 * or rig file's) read in too. → fillPartsPhys' answer, with `fields` the entry's motion fields.
 */
export function autoMotion(entry, { weights = null, rig = null, ref = null } = {}) {
  const E = entry ?? {};
  const M = normalizeMotion(E);
  const plant = normalizeKind(E.kind) === 'plant' || M?.model === 'plant' || !!M?.wind;
  const r = fillPartsPhys(E, {}, weights, plant ? plantRules : []);
  if (!rig) return r;
  const fields = motionFromRig(r.entry, rig, { ref });
  return { ...r, fields, entry: { ...r.entry, ...fields } };
}

/* ---------------- a mapped object in the Rig (FEAT-169) ----------------
 *
 * An object of the library with a motion map that no fitted rig plays (a plant, soft, cloth, a person's map, or one
 * whose rig file names it) is listed in the Rig beside its agents, animals and vehicles: render/riggedObject.js
 * builds it on a skeleton — its rig file's (motion.rigFile, else the first that names the object), else one made
 * from its shape (mappedSkeleton) — and sways each bone by its part's forces (stepSway) in the Rig's weather.
 */

/** Is it a plant (its kind, a plant's wind, its foliage mapped, or its motion map's model), not a building? */
export function isPlantEntry(E) {
  if (!E || normalizeKind(E.kind) === 'building') return false;
  if (normalizeKind(E.kind) === 'plant' || normalizeWind(E.wind ?? E.motion?.wind)) return true;
  const M = normalizeMotion(E);
  return M?.model === 'plant' || !!M?.parts?.some((p) => FOLIAGE_ROLES.includes(p.phys?.role));
}

/**
 * Is it a mapped object the Rig lists (FEAT-169)? Not a fitted rig's (those are listed as they were), not a building.
 * A plant always is: it is shown only by its motion map, never as "rigged by its own skeleton" (its rig file's
 * skeleton is the one its map sways).
 */
export function mappedInRig(E, { rigFile = false } = {}) {
  const M = normalizeMotion(E);
  if (!M) return false;
  if (normalizeKind(E?.kind) === 'building') return false;
  if (isPlantEntry(E)) return true;
  if (M.rig) return false;
  if (M.rigFile || rigFile) return true;
  return ['plant', 'soft', 'cloth', 'humanoid'].includes(M.model);
}

/**
 * The skeleton a mapped object shows when its rig file gives none: from its shape (its entry's `shape` min/max, or
 * `bounds`). A plant: a root at its base, a trunk of four bones up its axis to its crown (its wind's leafFrom share
 * of its height, else 0.55), a crown bone carrying its leaves; anything else: a root and a top bone that sways.
 * → { bones: [{ name, parent, pivot (in its parent's frame, as every skeleton's: rig/rigSkeleton.js), axis, parts? }],
 * ik: [] (a target: a point of the object), made: true }.
 */
export function mappedSkeleton(E, bounds = null) {
  const b = bounds ?? E?.shape ?? { min: [-0.5, 0, -0.5], max: [0.5, 1, 0.5] };
  const min = cleanVec(b.min, [-0.5, 0, -0.5]), max = cleanVec(b.max, [0.5, 1, 0.5]);
  const cx = (min[0] + max[0]) / 2, cz = (min[2] + max[2]) / 2, H = Math.max(1e-3, max[1] - min[1]);
  const R = (v) => Math.round(v * 1000) / 1000 + 0;
  const M = normalizeMotion(E);
  // (placed in the object's frame, kept in the parent frame)
  const made = (s) => {
    const P = parentFrameOf(s);
    P.bones = P.bones.map((B) => ({ ...B, pivot: B.pivot.map(R) }));
    return P;
  };
  const bones = [{ name: 'body', parent: null, pivot: [R(cx), R(min[1]), R(cz)], axis: 'y' }];
  if (M?.model === 'plant') {
    const crown = Math.min(0.9, Math.max(0.2, M.wind?.leafFrom ?? 0.55));
    const trunk = (M.parts ?? []).filter((p) => p.phys?.wind === 'bend').map((p) => p.name);
    const leaves = (M.parts ?? []).filter((p) => p.phys?.wind === 'flutter').map((p) => p.name);
    for (let k = 0; k < 4; k++) bones.push({ name: `trunk_${k}`, parent: k ? `trunk_${k - 1}` : 'body', pivot: [R(cx), R(min[1] + (H * crown * k) / 4), R(cz)], axis: 'z', ...(k === 0 ? { parts: trunk.length ? trunk : ['Trunk'] } : {}) });
    bones.push({ name: 'crown', parent: 'trunk_3', pivot: [R(cx), R(min[1] + H * crown), R(cz)], axis: 'x', parts: leaves.length ? leaves : ['Leaves'] });
    return made({ bones, ik: [{ id: 'ik-trunk', label: 'Trunk (tip)', chain: ['trunk_0', 'trunk_1', 'trunk_2'], end: 'trunk_3', target: [R(cx), R(min[1] + H * crown), R(cz)] }], made: true });
  }
  bones.push({ name: 'top', parent: 'body', pivot: [R(cx), R(min[1] + H * 0.5), R(cz)], axis: 'z', parts: (M?.parts ?? []).map((p) => p.name) });
  return made({ bones, ik: [], made: true });
}

/**
 * Which mapped part sways each bone, and its share of the part's bend (a chain shares it): a bone's own parts first
 * (by name among the map's parts, else its role by name), else its parent's (a trunk's upper bones), else by its
 * name (trunk, frond, leaf, crown, branch, mast, sail). → { [bone]: { part, phys, share } } (a bone of none: left out).
 */
export function boneSway(skeleton, motion) {
  const bones = skeleton?.bones ?? [];
  const mapped = new Map((motion?.parts ?? []).map((p) => [p.name, p]));
  const out = {};
  const byName = (n) => {
    const role = roleOfName(n) ?? (/frond|crown|leaf/i.test(n) ? 'leaves' : null);
    return role ? { part: n, phys: normalizePhys({ role }) } : null;
  };
  for (const B of bones) {
    if (!B.parent) continue;
    let hit = null;
    for (const n of B.parts ?? []) {
      const p = mapped.get(cleanPartName(n));
      if (p?.phys) { hit = { part: p.name, phys: p.phys }; break; }
      hit ??= byName(cleanPartName(n));
    }
    if (!hit && out[B.parent] && !(B.parts ?? []).length && /_\d+$/.test(B.name) && B.name.replace(/_\d+$/, '') === B.parent.replace(/_\d+$/, '')) hit = { part: out[B.parent].part, phys: out[B.parent].phys };
    hit ??= byName(B.name) ?? byName(String(B.label ?? ''));
    if (hit) out[B.name] = { ...hit, share: 1 };
  }
  const count = {};
  for (const v of Object.values(out)) count[v.part] = (count[v.part] ?? 0) + 1;
  for (const v of Object.values(out)) v.share = 1 / count[v.part];
  return out;
}

/** The winds of a mapped object's clips (RIG_CLIPS.mapped): m/s and how gusty; `weather` the Rig's own. */
export const MAPPED_WINDS = { stand: { speed: 0, gust: 0 }, breeze: { speed: 5, gust: 0.2 }, wind: { speed: 12, gust: 0.35 }, gale: { speed: 24, gust: 0.6 }, hit: { speed: 0, gust: 0 } };
/**
 * The wind a mapped object's clip blows on it: { speed (m/s), dir (rad: towards, 0 +x, π/2 +z), gust }. 'weather' is
 * the Rig's weather (rig/weatherPanel.js rigWeather: { speed, dir }); the others take its direction, else +x.
 */
export function mappedWind(anim, weather = null) {
  const dir = Number.isFinite(weather?.dir) ? weather.dir : 0;
  if (anim === 'weather') {
    const speed = Math.max(0, +weather?.speed || 0);
    return { speed, dir, gust: Number.isFinite(weather?.gust) ? weather.gust : Math.min(1, speed / 14) * 0.6 };
  }
  const W = MAPPED_WINDS[anim] ?? MAPPED_WINDS.stand;
  return { speed: W.speed, dir, gust: W.gust };
}
