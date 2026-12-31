/**
 * Objects made of pieces (request 2026-12-15): a piece is a named part of an object that is NOT
 * an object of the library. Its triangles are those of its `regions` (the mesh's painted
 * ownership: mesh.reg, a region per triangle) and/or its `faces` (triangle numbers: a triangle
 * can belong to more than one piece). A piece has its own sim material, physics (`phys`:
 * objects/partPhysics.js) and tags (e.g. 'gear', 'garment').
 *
 *   { id, name, regions: [region indices], faces: [triangle numbers] | null,
 *     material, phys, tags: ['gear' | 'garment' | …] }
 *
 * Kept on the object's entry as `pieces` (objects/modelLibrary.js normalizeEntry; objects/library.js).
 * No `pieces`: one piece per region (defaultPieces). Pieces can be promoted to library objects
 * (promotePiece) and library objects pulled in as a piece (absorbObject); an imported or
 * generated model can be proposed a split from its regions' names, materials and shape
 * (proposePieces: cloth, beard, eyes, knife, …). Pure functions: no three.js, no DOM.
 */
import { roleOfName, normalizePhys, ROLE_DEFAULTS, PART_USE_KEYS } from './partPhysics.js';
import { normalizeLight } from '../rig/pieceLights.js';
import { PART_MATERIAL_NAMES } from './partMaterials.js';
// (local copies: this module stays free of three.js and of the design module's imports)
const defaultRegion = (k = 0) => ({ name: k ? `Region ${k + 1}` : 'Body', color: ['#b8a58a', '#8a9db8', '#a8b88a', '#b88a8a', '#8ab8b0', '#b8b08a'][k % 6], material: 'wood' });
function weldMap(pos, q = 1e-5) {
  const n = pos.length / 3;
  const out = new Int32Array(n);
  const seen = new Map();
  for (let i = 0; i < n; i++) {
    const key = `${Math.round(pos[i * 3] / q)},${Math.round(pos[i * 3 + 1] / q)},${Math.round(pos[i * 3 + 2] / q)}`;
    const j = seen.get(key);
    if (j === undefined) seen.set(key, (out[i] = i));
    else out[i] = j;
  }
  return out;
}

/** Name clues: tag, sim material and physics defaults for what the piece is. */
const HINTS = [
  { re: /light\b|lamp\b|lantern|bulb\b|headlight|taillight|tail light|beacon|spotlight|torch|candle|flame|glow|emitter|signal\b/i, tags: ['light'], material: 'glass', phys: { role: 'glass', hit: 'weak' } },
  { re: /cloth|fabric|cape|cloak|coat|shirt|trouser|dress|garment|robe|skirt|sash|apron|hood|sleeve|scarf|boot|glove|hat\b|helmet|uniform|tabard|waistcoat|tunic|poncho|shawl|armou?r/i, tags: ['garment'], material: 'fabric', phys: { role: 'body' } },
  { re: /beard|moustache|mustache|eyebrow|hair\b|mane|fur\b|whisker/i, tags: ['creature part'], material: 'cotton', phys: { role: 'hair', wind: 'flutter', stiffness: 0.2, hit: 'normal' } },
  // (WP-FURBRUSH, the user's 649: the face's parts are skin, each its own region: the lids, the lips, the mouth, the nose; a box's
  // lid and an aircraft's nose are not: those two only by an eye's lid, a nostril or a snout, else when the piece is skin already)
  { re: /eye ?lids?/i, tags: ['creature part', 'skin', 'skin:lids'], material: 'skin', phys: { role: 'body' } },
  { re: /(?<![a-z])lips?(?![a-z])/i, tags: ['creature part', 'skin', 'skin:lips'], material: 'skin', phys: { role: 'body' } },
  { re: /(?<![a-z])mouth/i, tags: ['creature part', 'skin', 'skin:mouth'], material: 'skin', phys: { role: 'body' } },
  { re: /(?<![a-z])(nostrils?|snout)(?![a-z])/i, tags: ['creature part', 'skin', 'skin:nose'], material: 'skin', phys: { role: 'body' } },
  // (FEAT-213: eyes, teeth and a head tagged so objects/headFace.js finds them; tagged on the piece, not on the object)
  { re: /eye(s|ball|balls)?(?![a-z])|iris|pupil/i, tags: ['creature part', 'eyes'], material: 'glass', phys: { role: 'glass', hit: 'weak' } },
  { re: /eye|lens|glasses|goggle/i, tags: ['creature part'], material: 'glass', phys: { role: 'glass', hit: 'weak' } },
  { re: /knife|blade|sword|dagger|rifle|gun\b|pistol|axe|spear|bow\b|arrow|quiver|scabbard|magazine|gears?\b|tool\b/i, tags: ['gear'], material: 'steel', phys: { role: 'metal part', hit: 'armour' } },
  { re: /handle|grip|hilt|knob/i, tags: [], material: 'steel', phys: { role: 'handle' } },
  { re: /tooth|teeth|fangs?\b|tusks?\b/i, tags: ['creature part', 'teeth'], material: 'bone', phys: { role: 'body' } },
  { re: /skull|cranium/i, tags: ['creature part', 'skin', 'skin:head'], material: 'bone', phys: { role: 'body' } },
  { re: /claw|nail|horn|bone|skeleton/i, tags: ['creature part'], material: 'bone', phys: { role: 'body' } },
  { re: /leaf|leaves|frond|foliage|needle|petal/i, tags: [], material: 'cotton', phys: { role: 'leaves' } },
  { re: /trunk|bark|stem|branch|twig/i, tags: [], material: 'wood', phys: { role: 'trunk' } },
  { re: /wheel|tyre|tire|rim\b/i, tags: ['gear'], material: 'rubber', phys: { role: 'wheel' } },
  { re: /(?<![a-z])(head|face|jaw)(?![a-z])|forehead/i, tags: ['creature part', 'skin', 'skin:head'], material: 'skin', phys: { role: 'body' } },
  { re: /skin|flesh|arm\b|leg\b|hand\b|foot\b|tail\b|body\b|\b(dog|cat|horse|bird|fish|wolf|bear|cow|deer|human|person|agent|creature|monster|dragon|animal|beast|fox|rabbit)\b/i, tags: ['creature part'], material: 'skin', phys: { role: 'body' } },
];

/** The hint for a name (or null): { tags, material, phys }. */
export function hintForName(name) {
  const n = String(name ?? '');
  for (const h of HINTS) if (h.re.test(n)) return { tags: h.tags.slice(), material: h.material, phys: normalizePhys({ ...h.phys }) };
  return null;
}

/**
 * Skin by region (WP-FURBRUSH, the user's answer 649, 2026-12-30: "then 'head' isn't a proper tag but rather skin"): a head's
 * piece is skin, its region the head, with the face's parts kept apart as their own regions (the mouth, the lips, the nose, the
 * lids). Tagged `skin` and `skin:<region>`. Hair painting (objects/hairGroom.js: no hair on the lips, the mouth, the lids:
 * objectHair.json bareSkin) and the head hint (objects/headFace.js) read the skin's region, not a body part. An old file's
 * `head` tag reads as `skin`, `skin:head` (normalizePiece).
 */
export const SKIN_REGIONS = ['head', 'mouth', 'lips', 'nose', 'lids'];
export const skinTag = (r) => 'skin:' + r;
/**
 * Tags a piece has from its own name, not the object (FEAT-211, FEAT-213): its skin and its region (once `head`), its eyes and
 * teeth (objects/headFace.js headKindOfPiece reads them). An object is not tagged with them, nor are the pieces that only took
 * the object's name hint (a "Head" object's tunic is not a head).
 */
export const PIECE_TAGS = ['skin', ...SKIN_REGIONS.map(skinTag), 'eyes', 'teeth'];
const objectTags = (tags) => (tags ?? []).filter((t) => !PIECE_TAGS.includes(t) && t !== 'head');
/** A piece's skin region (SKIN_REGIONS), or null when it is not skin: its `skin:<region>` tag, else its `skin` (or old `head`) tag's region by its name (the head by default). */
export function skinRegionOf(p) {
  const tags = (p?.tags ?? []).map((t) => String(t).toLowerCase());
  for (const t of tags) if (t.startsWith('skin:') && SKIN_REGIONS.includes(t.slice(5))) return t.slice(5);
  if (!tags.includes('skin') && !tags.includes('head')) return null;
  const name = String(p?.name ?? '');
  for (const [re, r] of SKIN_NAMES) if (re.test(name)) return r;
  return 'head';
}
/** A skin piece's region by its name (it is skin already: its lid is an eye's, its nose a face's). */
const SKIN_NAMES = [
  [/lids?(?![a-z])|eyelid/i, 'lids'],
  [/(?<![a-z])lips?(?![a-z])/i, 'lips'],
  [/mouth/i, 'mouth'],
  [/nose|nostril|snout|muzzle/i, 'nose'],
];
/** Tags with the skin's region (an old `head` tag made `skin`, `skin:head`; a `skin` tag given its region by the name). */
function skinTags(tags, name) {
  if (!tags.includes('head') && !tags.includes('skin') && !tags.some((t) => t.startsWith('skin:'))) return tags;
  const r = skinRegionOf({ name, tags });
  return [...new Set([...tags.filter((t) => t !== 'head' && !(t.startsWith('skin:') && t !== skinTag(r))), 'skin', skinTag(r)])];
}

const tagList = (v) => (Array.isArray(v) ? [...new Set(v.map((s) => String(s).trim().toLowerCase()).filter(Boolean))] : []);
const intList = (v, max) => (Array.isArray(v) ? [...new Set(v.map((x) => Number(x)).filter((x) => Number.isInteger(x) && x >= 0 && (max == null || x < max)))] : []);

/** One piece kept whole: at least one region or face; its phys and tags made clean. */
export function normalizePiece(p = {}, k = 0) {
  const name = String(p.name ?? (k ? `Piece ${k + 1}` : 'Body')).trim().slice(0, 60) || 'Body';
  const regions = intList(p.regions, p._regionCount ?? null);
  const faces = p.faces ? intList(p.faces, p._faceCount ?? null) : null;
  const phys = normalizePhys(p.phys);
  return {
    id: String(p.id ?? `piece-${name.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 24) || k}-${k}`),
    name,
    regions,
    ...(faces && faces.length ? { faces } : {}),
    ...(p.material ? { material: String(p.material) } : {}),
    ...(phys ? { phys } : {}),
    ...(p.light && typeof p.light === 'object' ? { light: normalizeLight(p.light) } : {}),
    ...(normalizePieceRig(p.rig) ? { rig: normalizePieceRig(p.rig) } : {}),
    tags: skinTags(tagList(p.tags), name),
  };
}

/**
 * What a piece is for its rig (FEAT-181, objects/rigPrep.js): { use (partPhysics.js PART_USES), axis
 * ('x' | 'y' | 'z': a pivot's own, else from its shape), pin ('top' | 'bottom' | 'front' | 'back': where a
 * cloth is held) } or null (from its role and name).
 */
export function normalizePieceRig(r) {
  if (!r || typeof r !== 'object' || !PART_USE_KEYS.includes(r.use)) return null;
  return { use: r.use, ...(['x', 'y', 'z'].includes(r.axis) ? { axis: r.axis } : {}), ...(['top', 'bottom', 'front', 'back'].includes(r.pin) ? { pin: r.pin } : {}) };
}

/** Pieces as the entry keeps them (region/face numbers checked by the caller where known). */
export function normalizePieces(pieces) {
  if (!Array.isArray(pieces)) return [];
  return pieces.map((p, k) => normalizePiece(p, k));
}

/** One piece per region of the mesh (the default when an object has no pieces listed). */
export function defaultPieces(mesh, entry = null) {
  return (mesh?.regions ?? []).map((r, k) => {
    const hint = hintForName(r.name);
    const phys = normalizePhys(r.phys) ?? hint?.phys ?? null;
    const name = String(r.name || `Piece ${k + 1}`).replace(/^object \/ /, '');
    return {
      id: `piece-${k}`,
      name,
      regions: [k],
      material: hint?.material ?? r.material ?? 'wood',
      ...(phys ? { phys } : {}),
      ...(r.light && typeof r.light === 'object' ? { light: normalizeLight(r.light) } : {}),
      tags: tagList([...(entry?.tags ?? []).filter((t) => ['gear', 'garment', 'light'].includes(t) && hint), ...(hint?.tags ?? [])]),
    };
  });
}

/** The object's pieces: its entry's, kept to the mesh's regions and faces; else one per region. */
export function piecesOf(entry, mesh) {
  const nr = mesh?.regions?.length ?? 0;
  const nt = (mesh?.idx?.length ?? 0) / 3;
  const listed = Array.isArray(entry?.pieces) ? entry.pieces : null;
  if (!listed?.length) return defaultPieces(mesh, entry);
  const out = listed.map((p, k) => {
    const Q = normalizePiece({ ...p, regions: intList(p.regions, nr), faces: p.faces ? intList(p.faces, nt) : null }, k);
    return Q;
  }).filter((p) => p.regions.length || p.faces?.length);
  return out.length ? out : defaultPieces(mesh, entry);
}

/** The triangles a piece owns: a Set of triangle numbers (its faces, and its regions' triangles). */
export function pieceFaces(mesh, piece) {
  const out = new Set(piece.faces ?? []);
  const R = new Set(piece.regions ?? []);
  if (R.size) for (let t = 0; t < mesh.reg.length; t++) if (R.has(mesh.reg[t])) out.add(t);
  return out;
}

/** A piece picked by index, id or name (throws when none). */
export function findPiece(pieces, ref) {
  if (Number.isInteger(ref) && pieces[ref]) return [pieces[ref], ref];
  const w = String(ref ?? '').trim().toLowerCase();
  let k = pieces.findIndex((p) => p.id === ref || p.name.toLowerCase() === w);
  if (k < 0) k = pieces.findIndex((p) => p.name.toLowerCase().includes(w));
  if (k < 0) throw new Error(`No piece "${ref}" (its pieces: ${pieces.map((p, i) => `${i}: ${p.name}`).join(', ')}).`);
  return [pieces[k], k];
}

/** The connected pieces of a mesh (welded vertices): [{ faces, tris, center }] over `minTris` triangles. */
export function connectedPieces(mesh, minTris = 4) {
  const nt = (mesh.idx.length / 3) | 0;
  const W = weldMap(mesh.pos, 1e-4);
  const parent = new Int32Array(mesh.pos.length / 3);
  for (let i = 0; i < parent.length; i++) parent[i] = i;
  const find = (a) => {
    while (parent[a] !== a) (parent[a] = parent[parent[a]]), (a = parent[a]);
    return a;
  };
  const union = (a, b) => {
    a = find(a);
    b = find(b);
    if (a !== b) parent[b] = a;
  };
  for (let t = 0; t < nt; t++) {
    const a = W[mesh.idx[t * 3]], b = W[mesh.idx[t * 3 + 1]], c = W[mesh.idx[t * 3 + 2]];
    union(a, b), union(b, c);
  }
  const by = new Map();
  for (let t = 0; t < nt; t++) {
    const r = find(W[mesh.idx[t * 3]]);
    if (!by.has(r)) by.set(r, []);
    by.get(r).push(t);
  }
  const out = [];
  const P = mesh.pos;
  for (const faces of by.values()) {
    if (faces.length < minTris) continue;
    const c = [0, 0, 0];
    for (const t of faces) for (let q = 0; q < 3; q++) for (let k = 0; k < 3; k++) c[k] += P[mesh.idx[t * 3 + q] * 3 + k] / (faces.length * 3);
    out.push({ faces, tris: faces.length, center: c });
  }
  return out.sort((a, b) => b.tris - a.tris);
}

/**
 * A proposed split of an object into pieces, from what the agent sees in the picture or the
 * model: its regions' names (cloth, beard, eyes, knife, handle, trunk, leaves, wheel…) and
 * their sim materials, and for a merged mesh (one region) its connected parts. Each piece gets
 * its material and physics defaults; the object gets the tags its parts call for (gear, garment,
 * creature part). → { pieces, tags, note }.
 */
export function proposePieces(entry, mesh) {
  const tags = new Set(entry?.tags ?? []);
  const regions = mesh?.regions ?? [];
  const pieces = [];
  const note = [];
  if (regions.length === 1) {
    // (a merged model: its connected parts, if they separate; named from what the object is)
    const com = connectedPieces(mesh, 4);
    const hint = hintForName(entry?.name ?? '');
    if (com.length > 1 && com.length <= 24) {
      const base = String(entry?.name ?? 'Part').replace(/\s+(model|mesh)$/i, '');
      com.forEach((C, k) => {
        const r = regions[0];
        pieces.push({
          id: `piece-comp-${k}`,
          name: com.length === 2 ? (k === 0 ? `${base}: main part` : `${base}: second part`) : `${base}: part ${k + 1}`,
          regions: [0],
          faces: C.faces,
          material: hint?.material ?? r.material,
          ...(hint?.phys ? { phys: hint.phys } : {}),
          ...(r.light && typeof r.light === 'object' ? { light: normalizeLight(r.light) } : {}),
          tags: objectTags(hint?.tags),
        });
      });
      for (const t of objectTags(hint?.tags)) tags.add(t);
      note.push(`${com.length} connected parts of one mesh`);
    } else {
      const r = regions[0];
      pieces.push({ id: 'piece-0', name: hint ? r.name || 'Body' : r.name || 'Body', regions: [0], material: hint?.material ?? r.material, ...(hint?.phys ? { phys: hint.phys } : {}), ...(r.light && typeof r.light === 'object' ? { light: normalizeLight(r.light) } : {}), tags: hint?.tags ?? [] });
      for (const t of objectTags(hint?.tags)) tags.add(t);
    }
    return { pieces: normalizePieces(pieces), tags: [...tags], note: note.join('; ') || 'one piece' };
  }
  regions.forEach((r, k) => {
    const own = hintForName(r.name);
    const hint = own ?? hintForName(entry?.name ?? '');
    const phys = normalizePhys(r.phys) ?? hint?.phys ?? null;
    const name = String(r.name || `Piece ${k + 1}`).replace(/^object \/ /, '');
    pieces.push({
      id: `piece-${k}`,
      name,
      regions: [k],
      material: hint?.material ?? r.material ?? 'wood',
      ...(phys ? { phys } : {}),
      ...(r.light && typeof r.light === 'object' ? { light: normalizeLight(r.light) } : {}),
      tags: own ? own.tags : objectTags(hint?.tags),
    });
    for (const t of objectTags(hint?.tags)) tags.add(t);
  });
  return { pieces: normalizePieces(pieces), tags: [...tags], note: `${regions.length} regions` };
}

/**
 * The material, physics and tags a seen label calls for: the label's own name first
 * (beard → hair fluttering, eye → glass, knife → steel gear), then the model's given material
 * and physics, then the region the part came from. A material not in the valid list
 * (objects/partMaterials.js, pure) falls
 * back to the hint's material, then the region's, then 'wood'.
 */
const SEEN_MATERIALS = PART_MATERIAL_NAMES;
function seenPhysFor(label = {}, hint = null, region = null) {
  const given = normalizePhys(label.phys);
  // (a role the model named: keep it, with that role's defaults under it)
  const base = given?.role ? { ...(ROLE_DEFAULTS[given.role] ?? {}), ...given } : null;
  const phys = base ?? normalizePhys(region?.phys) ?? hint?.phys;
  return phys ? normalizePhys(phys) : null;
}
/**
 * A proposed split from what the agent sees in the picture/model: the model names each
 * part it sees (a region index, or a connected part index for a merged mesh) with a label
 * (name, material, physics, tags, isLight) — this maps the labels back onto the mesh's
 * regions and connected parts, validates each material and physics, and falls back to
 * proposePieces hints for parts the model did not name. → { pieces, tags, note }.
 *
 * seen: [{ region | part: index, name, material, phys: { role, body, wind, stiffness, hit, kg,
 *          bounce, friction, damping, breakForce }, tags, light }]
 */
export function proposePiecesFromSeen(entry, mesh, seen = []) {
  const tags = new Set(entry?.tags ?? []);
  const regions = mesh?.regions ?? [];
  const labels = Array.isArray(seen) ? seen.filter((s) => s && typeof s === 'object') : [];
  const base = proposePieces(entry, mesh);
  const byRegion = new Map();
  const byPart = new Map();
  for (const s of labels) {
    if (Number.isInteger(s.region) && s.region >= 0 && s.region < regions.length) byRegion.set(s.region, s);
    else if (Number.isInteger(s.part) && s.part >= 0) byPart.set(s.part, s);
  }
  const applyLabel = (piece, s, region) => {
    const hint = hintForName(s.name ?? '') ?? hintForName(region?.name ?? '') ?? hintForName(entry?.name ?? '');
    const rawMaterial = String(s.material ?? '').trim().toLowerCase();
    const material = SEEN_MATERIALS.includes(rawMaterial) ? rawMaterial : hint?.material ?? region?.material ?? piece.material ?? 'wood';
    const phys = seenPhysFor(s, hint, region);
    const stags = tagList([...(s.tags ?? []), ...(hint?.tags ?? [])]);
    // (a light the model saw: keep the region's light settings, else a plain one)
    const light = s.light && typeof s.light === 'object' ? normalizeLight(s.light) : s.light === true ? normalizeLight(region?.light ?? {}) : piece.light;
    for (const t of objectTags(stags)) tags.add(t);
    return {
      ...piece,
      name: String(s.name ?? piece.name).trim().slice(0, 60) || piece.name,
      material,
      ...(phys ? { phys } : {}),
      ...(light ? { light } : {}),
      tags: tagList([...stags, ...(piece.tags ?? []).filter((t) => !stags.includes(t))]),
    };
  };
  if (regions.length === 1) {
    // (a merged mesh: the labels name its connected parts — byPart index is the connected order)
    const com = connectedPieces(mesh, 4);
    if (com.length > 1 && com.length <= 24 && byPart.size) {
      const pieces = com.map((C, k) => {
        const piece = base.pieces[k] ?? { id: `piece-comp-${k}`, name: `Part ${k + 1}`, regions: [0], faces: C.faces, tags: [] };
        const s = byPart.get(k);
        return s ? applyLabel({ ...piece, faces: C.faces }, s, regions[0]) : piece;
      });
      for (const t of base.tags) tags.add(t);
      return { pieces: normalizePieces(pieces), tags: [...tags], note: `${com.length} connected parts; ${byPart.size} named from the picture` };
    }
  }
  const pieces = regions.map((r, k) => {
    const piece = base.pieces[k] ?? { id: `piece-${k}`, name: r.name || `Piece ${k + 1}`, regions: [k], tags: [] };
    const s = byRegion.get(k) ?? (regions.length === 1 ? byPart.get(0) : null);
    return s ? applyLabel(piece, s, r) : piece;
  });
  for (const t of base.tags) tags.add(t);
  return { pieces: normalizePieces(pieces), tags: [...tags], note: byRegion.size ? `${byRegion.size} of ${regions.length} regions named from the picture` : `${regions.length} regions` };
}

/** Add faces to a piece's ownership (material painting's tool on the mesh: triangles given to a piece). */
export function paintPiece(pieces, pieceRef, mesh, faces, { remove = false } = {}) {
  const [piece] = findPiece(pieces, pieceRef);
  const cur = pieceFaces(mesh, piece);
  const F = Array.isArray(faces) ? faces : [...faces];
  if (remove) for (const t of F) cur.delete(t);
  else for (const t of F) cur.add(t);
  piece.faces = [...cur].sort((a, b) => a - b);
  return piece;
}

/** A piece's triangles as a mesh of their own (a new region per its source region, its colours, uv and texture kept). */
export function meshOfPiece(mesh, piece) {
  const oldToNew = new Map();
  const pos = [], uv = mesh.uv ? [] : null, col = mesh.col ? [] : null, idx = [], reg = [];
  const remap = new Map();
  const regions = [];
  const regionFor = (k) => {
    if (!remap.has(k)) {
      remap.set(k, regions.length);
      regions.push({ ...(mesh.regions[k] ?? defaultRegion(k)), ...(piece.phys ? { phys: piece.phys } : {}), ...(piece.material ? { material: piece.material } : {}) });
    }
    return remap.get(k);
  };
  for (const t of [...pieceFaces(mesh, piece)].sort((a, b) => a - b)) {
    if (t >= (mesh.idx.length / 3 | 0)) continue;
    for (let q = 0; q < 3; q++) {
      const oldV = mesh.idx[t * 3 + q];
      let nv = oldToNew.get(oldV);
      if (nv == null) {
        nv = pos.length / 3;
        oldToNew.set(oldV, nv);
        pos.push(mesh.pos[oldV * 3], mesh.pos[oldV * 3 + 1], mesh.pos[oldV * 3 + 2]);
        if (uv) uv.push(mesh.uv[oldV * 2], mesh.uv[oldV * 2 + 1]);
        if (col) col.push(mesh.col[oldV * 3], mesh.col[oldV * 3 + 1], mesh.col[oldV * 3 + 2]);
      }
      idx.push(nv);
    }
    reg.push(regionFor(mesh.reg[t]));
  }
  if (!idx.length) throw new Error(`The piece "${piece.name}" has no faces.`);
  const out = {
    pos: Float32Array.from(pos),
    idx: Uint32Array.from(idx),
    reg: Uint8Array.from(reg),
    regions,
    col: col ? Float32Array.from(col) : null,
    uv: uv ? Float32Array.from(uv) : null,
    texture: mesh.texture ?? null,
  };
  if (piece.material) out.regions = out.regions.map((r) => ({ ...r, material: piece.material, ...(piece.phys ? { phys: piece.phys } : {}) }));
  return out;
}

/**
 * The mesh drawn exploded: each piece's triangles moved out from the object's middle along the
 * line from the middle to the piece's middle, by `amount` × the object's radius. Returns a copy
 * (the mesh itself is not changed); vertices shared by pieces are split.
 */
export function explodedMesh(mesh, pieces, amount = 0) {
  const nt = (mesh.idx.length / 3) | 0;
  if (!(amount > 0) || !pieces?.length) return mesh;
  // (the object's bounds)
  let mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < mesh.pos.length; i += 3) for (let k = 0; k < 3; k++) (mn[k] = Math.min(mn[k], mesh.pos[i + k])), (mx[k] = Math.max(mx[k], mesh.pos[i + k]));
  const cen = mn.map((v, k) => (v + mx[k]) / 2);
  const radius = Math.max(1e-4, Math.hypot(mx[0] - mn[0], mx[1] - mn[1], mx[2] - mn[2]) / 2);
  // (each triangle's piece: the first that owns it, else its region's piece)
  const owner = new Int32Array(nt).fill(-1);
  const faceSets = pieces.map((p) => pieceFaces(mesh, p));
  pieces.forEach((p, k) => {
    for (const t of faceSets[k]) if (t < nt && owner[t] < 0) owner[t] = k;
  });
  for (let t = 0; t < nt; t++) if (owner[t] < 0) owner[t] = Math.min(pieces.length - 1, mesh.reg[t]);
  // (each piece's middle)
  const pc = pieces.map(() => [0, 0, 0, 0]);
  for (let t = 0; t < nt; t++) {
    const C = pc[owner[t]];
    for (let q = 0; q < 3; q++) for (let k = 0; k < 3; k++) C[k] += mesh.pos[mesh.idx[t * 3 + q] * 3 + k];
    C[3] += 3;
  }
  const off = pc.map((C) => {
    const d = C.slice(0, 3).map((v, k) => v / Math.max(1, C[3]) - cen[k]);
    const l = Math.hypot(...d);
    return l > 1e-6 ? d.map((v) => (v / l) * amount * radius) : [0, 0, 0];
  });
  const nv = nt * 3;
  const pos = new Float32Array(nv * 3);
  const idx = new Uint32Array(nv);
  const reg = new Uint8Array(nt);
  const uv = mesh.uv ? new Float32Array(nv * 2) : null;
  const col = mesh.col ? new Float32Array(nv * 3) : null;
  // (its normals, per drawn vertex too: the old ones are shorter than the split vertices, and the
  // faces past them were drawn black or not at all)
  const nrm = mesh.nrm ? new Float32Array(nv * 3) : null;
  for (let t = 0; t < nt; t++) {
    const o = off[owner[t]];
    reg[t] = mesh.reg[t];
    for (let q = 0; q < 3; q++) {
      const v = mesh.idx[t * 3 + q];
      const j = t * 3 + q;
      idx[j] = j;
      for (let k = 0; k < 3; k++) pos[j * 3 + k] = mesh.pos[v * 3 + k] + o[k];
      if (uv) uv[j * 2] = mesh.uv[v * 2], (uv[j * 2 + 1] = mesh.uv[v * 2 + 1]);
      if (col) col[j * 3] = mesh.col[v * 3], (col[j * 3 + 1] = mesh.col[v * 3 + 1]), (col[j * 3 + 2] = mesh.col[v * 3 + 2]);
      if (nrm) nrm[j * 3] = mesh.nrm[v * 3], (nrm[j * 3 + 1] = mesh.nrm[v * 3 + 1]), (nrm[j * 3 + 2] = mesh.nrm[v * 3 + 2]);
    }
  }
  const out = { ...mesh, pos, idx, reg, regions: mesh.regions, uv, col, src: null };
  if (nrm) out.nrm = nrm;
  else delete out.nrm;
  return out;
}

export { ROLE_DEFAULTS, roleOfName };
