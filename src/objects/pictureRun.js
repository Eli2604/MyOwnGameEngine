/**
 * A person from a picture, fixable by hand at every step (FEAT-478, WP-GOWN, the P0 part): what a run of
 * scripts/personFromPicture.mjs leaves so its result so far opens in 📦 Objects, is put right there by hand (its pieces
 * and regions painted, split, merged and retagged; the shell sculpted; the rig's joints moved in the Rig; a garment's
 * kind, cut, length and colour changed), and the script carries on from a step (`--from <step>` on the run's folder),
 * its later steps reading the edits. Also a picture imported as just the object (`--object-only`; 📦 Objects' "Just the
 * object"; the assistant's modelFromPhoto objectOnly), each later step started on demand. Three-free (node runs it; the
 * editor imports it too). The numbers: src/files/rules/personFromPicture.json run.
 *
 *   RUN_STEPS, stepIndex(id)            the steps by id in their order; --from's step checked
 *   regionKind(name)                    → { kind ('skin' | 'hair' | 'garment' | 'shoes' | 'other'), t (the garment's
 *                                         template, pictureSubject.json dress.templates) } from a region's or piece's name
 *   proposeRegions(P, idx, o)           → { regions: [{ name, kind, t, col }], tri (a region a triangle), counts }: the
 *                                         shell's triangles (P in the person's frame) as skin, hair, each garment, shoes
 *   personMatrix(size)                  → the size step's turn, scale and floor as a glTF node matrix (column-major)
 *   regionsGlb(glb, M, tri, regions, o) → the cleaned .glb split into a primitive a region (its own material named so,
 *                                         the texture kept), in the person's frame: what 📦 Objects opens
 *   readRegionsGlb(glb)                 → { M (readPlacedMesh's), tri, regions }: a .glb's regions by its materials' names
 *                                         (the editor's export: a region a piece)
 *   normalizeEdits(j)                   → the editor's edits made whole (edits.json), or null; throws on a wrong value
 *   dressedWith(dressed, edits, regions) → dressPerson's garments as the edits and the regions say
 *   fixAdvice(step, o)                  → { step, failed, what, where, open, then }: what to fix and where (fix.json)
 *   objectEntry(o, R)                   → a picture's object (--object-only) as the local library keeps it
 *   meshByPieces(mesh, pieces)          → the editor's mesh with a region a piece (Save for the script: its .glb)
 *   editsOf(rec, rig)                   → edits.json as 📦 Objects › Physics › Picture run writes it
 *   runOfGlb(glb, { fix, state })       → what 📦 Objects keeps of a run it opened (its folder, regions, garments, advice)
 */
import RULES from '../files/rules/personFromPicture.json' with { type: 'json' };
import SUBJECT from '../files/rules/pictureSubject.json' with { type: 'json' };
import { readGlb } from './glbRead.js';
import { readPlacedMesh, packGlb, boundsOf } from './pictureSteps.js';
import { normalizeHuman } from './humanFit.js';
import { posePoints, subjectBounds, parseSubject } from './pictureSubject.js';
import { pieceFaces } from './pieces.js';
import { gownStyle, GOWN_LENGTHS, GOWN_TOPS, GOWN_SILHOUETTES, GOWN_BODICES } from '../sim/clothPattern.js';
/** (FEAT-478: a gown's or a skirt's style as 📦 Objects' Picture run sets it) */
export { GOWN_TOPS, GOWN_SILHOUETTES, GOWN_BODICES };
import GARMENTS from '../files/rules/garments.json' with { type: 'json' };

export const RUN_RULES = RULES.run;

/** The steps a run goes through, by id, in order (a person's blank path: shape, dress; --shell: rig, dress, library). */
export const RUN_STEPS = ['picture', 'mesh', 'clean', 'subject', 'size', 'rig', 'shape', 'dress', 'library', 'animate'];

/** A step's place in RUN_STEPS (throws on an unknown one: --from's value). */
export function stepIndex(id) {
  const k = RUN_STEPS.indexOf(String(id ?? '').trim().toLowerCase());
  if (k < 0) throw new Error(`No step "${id}": one of ${RUN_STEPS.join(', ')}`);
  return k;
}

const r3 = (v) => Math.round(v * 1000) / 1000;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const hex = (c) => '#' + c.map((v) => Math.round(clamp(v, 0, 255)).toString(16).padStart(2, '0')).join('');
const rgbOf = (h) => {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(h ?? ''));
  if (!m) return null;
  const c = parseInt(m[1], 16);
  return [(c >> 16) & 255, (c >> 8) & 255, c & 255];
};
const dist3 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const TEMPLATES = SUBJECT.dress.templates;
/** The garments' templates (pictureSubject.json dress.templates: each kind's label, slot and library garment). */
export const GARMENT_TEMPLATES = TEMPLATES;

/* ------------------------------------------------------------------ regions: what a name is */

// (the order matters: a T-shirt before a shirt, a waistcoat before a coat, garments before the body's own words)
const KIND_WORDS = [
  ['hair', null, /\b(hair|wig|braid|ponytail|fringe|bun)\b/],
  // (FEAT-478, WP-GOWN2: sandals, heeled shoes, a gown, a corset or a bodice their own)
  ['shoes', 'sandals', /sandal/],
  ['shoes', 'heels', /(heel|pump|stiletto)/],
  ['shoes', 'boots', /(shoe|boot|sneaker|slipper|feet|foot)/],
  ['garment', 'tshirt', /\b(t-?shirt|tee)\b/],
  ['garment', 'corset', /(corset|bodice|bustier)/],
  ['garment', 'waistcoat', /(waistcoat|vest|sleeveless)/],
  ['garment', 'shirt', /(shirt|blouse|\btop\b)/],
  ['garment', 'coat', /(coat|jacket|tunic|cloak)/],
  ['garment', 'gown', /(gown|train)/],
  ['garment', 'dress', /dress/],
  ['garment', 'skirt', /skirt/],
  ['garment', 'breeches', /(breeches|shorts)/],
  ['garment', 'trousers', /(trouser|pants|jeans|legging)/],
  ['skin', null, /(skin|face|head|body|\barms?\b|\blegs?\b|hand|neck|flesh|shell)/],
];

/** A region's or a piece's name → { kind, t }: hair, shoes (made as boots), a garment (its template), skin, else other. */
export function regionKind(name) {
  const n = String(name ?? '').toLowerCase().split(' / ').pop().trim();
  for (const [kind, t, re] of KIND_WORDS) if (re.test(n)) return { kind, t };
  // (a template's own id or label: "waistcoat", "Sleeveless top")
  for (const [t, T] of Object.entries(TEMPLATES)) if (n === t || n === T.label.toLowerCase()) return { kind: T.slot === 'feet' ? 'shoes' : 'garment', t };
  return { kind: 'other', t: null };
}

/* ------------------------------------------------------------------ regions proposed from the step's reading */

/**
 * The landmarks' heights over the mesh (m, the person's frame, H its height) from the pose seen in the picture (px: the
 * subject's bounds its height in pixels; mx: the mesh's middle across, put on the subject's), else the average body's
 * (RUN_RULES.fallback). → { eyes, shoulders, hips, knees, ankles, toPicture (a point of the mesh → the picture's pixel, or
 * null) }.
 */
function heightsOf(H, mx, pose, px, F) {
  const fb = { eyes: F.eyes * H, shoulders: F.shoulders * H, hips: F.hips * H, knees: F.knees * H, ankles: F.ankles * H };
  const box = px ? subjectBounds(px, SUBJECT) : null;
  if (!box) return { ...fb, toPicture: null };
  const [x0, y0, x1, y1] = box;
  const k = (y1 - y0) / H; // pixels a metre
  const cx = (x0 + x1) / 2;
  const toPicture = (x, y) => [cx + (x - mx) * k, y1 - y * k];
  if (!pose?.lm) return { ...fb, toPicture };
  const P = posePoints(pose, px.w, px.h);
  const h = (p) => clamp((y1 - p[1]) / k, 0, H);
  return { eyes: h(P.eyeMid), shoulders: h(P.shoulderMid), hips: h(P.hipMid), knees: h(P.kneeMid), ankles: h(P.ankleMid), toPicture };
}

/** A garment's band of heights: [lo, hi] (m) from its slot and its length (dressPerson's: hip, knee, ankle; calf, floor). */
function bandOf(g, L, H) {
  const slot = TEMPLATES[g.t]?.slot ?? g.slot;
  const hem = { hip: L.hips - 0.03 * H, knee: L.knees - 0.02 * H, calf: (L.knees + L.ankles) / 2, ankle: L.ankles + 0.01 * H, floor: 0 }[g.length] ?? L.hips;
  if (slot === 'feet') return [0, L.ankles + 0.05 * H];
  if (slot === 'legs') return [hem, L.hips + 0.03 * H];
  return [hem, L.shoulders + 0.02 * H];
}

/**
 * The shell's triangles as regions (skin, hair, each garment, shoes), proposed from the step's reading: each triangle's
 * middle seen in the picture, its colour nearest the skin's, the hair's or a garment's among those its height allows;
 * off the subject or without pixels, by its height. P: the points in the person's frame (y up from 0, looking along +z);
 * o: { pose, px, shaped (shapePerson's: faceColour, looks), dressed (dressPerson's), R }. → { regions: [{ name, kind, t,
 * col, garment? }], tri (Uint8Array: a region a triangle), counts: { name: triangles } }.
 */
export function proposeRegions(P, idx, { pose = null, px = null, shaped = null, dressed = null, R = RULES } = {}) {
  const U = R.run;
  const b = boundsOf(P);
  const H = Math.max(1e-6, b.mx[1]);
  const L = heightsOf(H, (b.mn[0] + b.mx[0]) / 2, pose, px, U.fallback);
  const regions = [];
  const add = (name, kind, t, col, garment = null) => regions.push({ name, kind, t, col, ...(garment ? { garment } : {}) }) - 1;
  const skinCol = shaped?.faceColour ? hex(shaped.faceColour) : U.colours.skin;
  const SKIN = add('skin', 'skin', null, skinCol);
  const bald = shaped?.looks?.hair === 'none';
  const HAIR = bald ? -1 : add('hair', 'hair', null, shaped?.looks?.hairColour ?? U.colours.hair);
  const worn = (dressed?.garments ?? []).map((g) => {
    const shoes = (TEMPLATES[g.t]?.slot ?? g.slot) === 'feet';
    const r = add(shoes ? 'shoes' : String(g.n ?? TEMPLATES[g.t]?.label ?? g.t).toLowerCase(), shoes ? 'shoes' : 'garment', g.t, g.col ?? (shoes ? U.colours.shoes : U.colours.garment), { t: g.t, col: g.col, cut: g.cut ?? 'fitted', length: g.length ?? 'hip', ease: g.ease ?? 0 });
    return { r, band: bandOf(g, L, H), col: rgbOf(g.col), shoes, legs: (TEMPLATES[g.t]?.slot ?? g.slot) === 'legs' };
  });
  const SHOES = worn.find((w) => w.shoes)?.r ?? -1;
  const skinRgb = rgbOf(skinCol), hairRgb = HAIR >= 0 ? rgbOf(regions[HAIR].col) : null;
  const m = U.margin * H, foot = U.footTop * H;
  const tri = new Uint8Array(idx.length / 3);
  const at = (x, y) => {
    if (!px || !L.toPicture) return null;
    const [u, v] = L.toPicture(x, y);
    const X = Math.round(u), Y = Math.round(v);
    if (X < 0 || Y < 0 || X >= px.w || Y >= px.h) return null;
    const k = (Y * px.w + X) * 4;
    const B = SUBJECT.background;
    // (the picture's background round the subject, as pictureSubject.js reads it: not a colour of it)
    if (px.data[k + 3] <= B.alphaMax) return null;
    const c = [px.data[k], px.data[k + 1], px.data[k + 2]];
    if (Math.min(c[0], c[1], c[2]) >= 255 - B.whiteTol) return null;
    return c;
  };
  for (let t = 0; t < tri.length; t++) {
    const a = idx[t * 3] * 3, b2 = idx[t * 3 + 1] * 3, c2 = idx[t * 3 + 2] * 3;
    const x = (P[a] + P[b2] + P[c2]) / 3, y = (P[a + 1] + P[b2 + 1] + P[c2 + 1]) / 3;
    // the candidates its height allows, and the one by height alone
    const cand = [[SKIN, skinRgb]];
    let byHeight = SKIN;
    if (y >= L.shoulders - m && HAIR >= 0) {
      cand.push([HAIR, hairRgb]);
      if (y >= L.eyes + 0.02 * H) byHeight = HAIR;
    }
    if (y <= foot && SHOES >= 0) cand.push([SHOES, worn.find((w) => w.r === SHOES).col]), (byHeight = SHOES);
    else
      for (const w of worn) {
        if (w.shoes || y < w.band[0] - m || y > w.band[1] + m) continue;
        cand.push([w.r, w.col]);
        if (byHeight === SKIN && y >= w.band[0] && y <= w.band[1]) byHeight = w.r;
      }
    const c = cand.length > 1 ? at(x, y) : null;
    if (!c) {
      tri[t] = byHeight;
      continue;
    }
    let best = byHeight, bd = Infinity;
    for (const [r, rgb] of cand) {
      if (!rgb) continue;
      const d = dist3(rgb, c);
      if (d < bd) (bd = d), (best = r);
    }
    tri[t] = best;
  }
  const counts = Object.fromEntries(regions.map((r) => [r.name, 0]));
  for (let t = 0; t < tri.length; t++) counts[regions[tri[t]].name] = (counts[regions[tri[t]].name] ?? 0) + 1;
  return { regions, tri, counts, heights: { eyes: r3(L.eyes), shoulders: r3(L.shoulders), hips: r3(L.hips), knees: r3(L.knees), ankles: r3(L.ankles), from: pose?.lm && L.toPicture ? 'the pose' : 'the average body' } };
}

/* ------------------------------------------------------------------ the regions' .glb */

/** The size step's turn (yaw), scale and floor as a glTF node matrix: the TRELLIS mesh into the person's frame. */
export function personMatrix(size) {
  const c = Math.cos(size.yaw ?? 0), s = Math.sin(size.yaw ?? 0), k = size.scale ?? 1, f = size.floor ?? 0;
  // (objects/humanFit.js toHumanFrame: turned about y, then y − floor, then × scale)
  return [k * c, 0, -k * s, 0, 0, k, 0, 0, k * s, 0, k * c, 0, 0, -k * f, 0, 1];
}

/**
 * The cleaned .glb split into a primitive a region (FEAT-478): each region's triangles with their own index list over
 * the same points (uv, normals, the TRELLIS texture as they were), their material a copy of the source's named as the
 * region (its colour in extras.color, as the editor's regions keep it; its kind and template in extras.pictureRegion);
 * o.matrix: a root node over the file's (personMatrix: the person's frame). M: readPlacedMesh(glb); tri: a region a
 * triangle of M.idx. → bytes.
 */
export function regionsGlb(glb, M, tri, regions, { matrix = null, extras = null } = {}) {
  const G = readGlb(glb);
  if (!G?.bin) throw new Error('Not a .glb with a binary chunk.');
  const J = structuredClone(G.json);
  J.materials ??= [];
  const parts = [G.bin];
  let len = G.bin.length;
  const pad = () => {
    const n = (4 - (len % 4)) % 4;
    if (n) parts.push(new Uint8Array(n)), (len += n);
  };
  const mats = new Map();
  const matFor = (src, r) => {
    const key = `${src ?? -1}:${r}`;
    if (mats.has(key)) return mats.get(key);
    const R0 = regions[r];
    const base = src != null && J.materials[src] ? structuredClone(J.materials[src]) : { pbrMetallicRoughness: { metallicFactor: 0, roughnessFactor: 0.8 } };
    base.name = R0.name;
    base.extras = { ...(base.extras ?? {}), color: R0.col, pictureRegion: { kind: R0.kind, ...(R0.t ? { t: R0.t } : {}) } };
    // (no texture: the region's colour, so the pieces tell apart)
    if (!base.pbrMetallicRoughness?.baseColorTexture) {
      const c = rgbOf(R0.col) ?? [180, 180, 180];
      base.pbrMetallicRoughness = { ...(base.pbrMetallicRoughness ?? {}), baseColorFactor: [...c.map((v) => (v / 255) ** 2.2), 1] };
    }
    J.materials.push(base);
    mats.set(key, J.materials.length - 1);
    return J.materials.length - 1;
  };
  const rep = new Map();
  let t0 = 0;
  for (const p of M.prims) {
    const n = p.idx.length / 3;
    const src = J.meshes[p.mesh].primitives[p.prim];
    const by = regions.map(() => []);
    for (let k = 0; k < n; k++) by[tri[t0 + k]].push(p.idx[k * 3], p.idx[k * 3 + 1], p.idx[k * 3 + 2]);
    t0 += n;
    const out = [];
    by.forEach((ix, r) => {
      if (!ix.length) return;
      pad();
      const small = p.count <= 65535;
      const data = small ? Uint16Array.from(ix) : Uint32Array.from(ix);
      const bytes = new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
      J.bufferViews.push({ buffer: 0, byteOffset: len, byteLength: bytes.length, target: 34963 });
      J.accessors.push({ bufferView: J.bufferViews.length - 1, componentType: small ? 5123 : 5125, count: ix.length, type: 'SCALAR' });
      parts.push(bytes);
      len += bytes.length;
      out.push({ ...structuredClone(src), indices: J.accessors.length - 1, material: matFor(src.material, r) });
    });
    rep.set(`${p.mesh}:${p.prim}`, out);
  }
  for (const [m, mesh] of J.meshes.entries()) mesh.primitives = mesh.primitives.flatMap((q, k) => rep.get(`${m}:${k}`) ?? [q]);
  if (matrix) {
    const sc = J.scene ?? 0;
    let roots = J.scenes?.[sc]?.nodes;
    if (!roots) {
      const child = new Set((J.nodes ?? []).flatMap((N) => N.children ?? []));
      roots = (J.nodes ?? []).map((_, i) => i).filter((i) => !child.has(i));
    }
    J.nodes ??= [];
    J.nodes.push({ name: 'person frame', matrix: matrix.map((v) => Math.round(v * 1e7) / 1e7), children: roots });
    J.scenes ??= [];
    J.scenes[sc] = { ...(J.scenes[sc] ?? {}), nodes: [J.nodes.length - 1] };
    J.scene = sc;
  }
  pad();
  J.buffers[0].byteLength = len;
  J.asset = { ...J.asset, extras: { ...(J.asset?.extras ?? {}), personFromPicture: { ...(J.asset?.extras?.personFromPicture ?? {}), regions: regions.map((r) => ({ name: r.name, kind: r.kind, ...(r.t ? { t: r.t } : {}), col: r.col, ...(r.garment ? { garment: r.garment } : {}) })), ...(extras ?? {}) } } };
  return packGlb(J, parts, len);
}

/**
 * A .glb's regions by its materials' names (regionsGlb's, or the editor's export of it: a region a piece, its name and
 * colour; a region named anew read by regionKind). → { M (readPlacedMesh's), tri (a region a triangle of M.idx),
 * regions: [{ name, kind, t, col, garment? }] }.
 */
export function readRegionsGlb(glb) {
  const M = readPlacedMesh(glb);
  const J = readGlb(glb).json;
  const meta = J.asset?.extras?.personFromPicture?.regions ?? [];
  const regions = [], byName = new Map();
  const tri = new Uint8Array(M.triangles);
  let t0 = 0;
  for (const p of M.prims) {
    const q = J.meshes[p.mesh].primitives[p.prim];
    const mat = q.material != null ? J.materials?.[q.material] : null;
    // (the editor names an imported region '<its node> / <its material>': the material's name is the region's)
    const name = String(mat?.name ?? '').split(' / ').pop().trim() || 'skin';
    let r = byName.get(name.toLowerCase());
    if (r == null) {
      if (regions.length >= 255) throw new Error('More than 255 regions: merge some pieces first.');
      const m = meta.find((x) => String(x.name).toLowerCase() === name.toLowerCase());
      const own = mat?.extras?.pictureRegion;
      const k = own?.kind ? own : m?.kind ? m : regionKind(name);
      const f = mat?.pbrMetallicRoughness?.baseColorFactor;
      const col = mat?.extras?.color ?? m?.col ?? (f ? hex(f.slice(0, 3).map((v) => 255 * v ** (1 / 2.2))) : null);
      r = regions.length;
      regions.push({ name, kind: k.kind, t: k.t ?? null, col: typeof col === 'string' ? col : null, ...(m?.garment ? { garment: m.garment } : {}) });
      byName.set(name.toLowerCase(), r);
    }
    const n = p.idx.length / 3;
    tri.fill(r, t0, t0 + n);
    t0 += n;
  }
  return { M, tri, regions };
}

/* ------------------------------------------------------------------ the editor's edits */

export const CUTS = ['tight', 'fitted', 'loose'];
export const LENGTHS = ['hip', 'knee', 'calf', 'ankle', 'floor'];
const SAFE_FILE = /^[A-Za-z0-9][A-Za-z0-9 ._()-]{0,120}$/;

/**
 * A garment as the edits give it → dressPerson's { slot, t, object, n, col, ease, cut, length, style?, heel? } (throws on
 * a wrong one). FEAT-478: a gown's or a skirt's style (sim/clothPattern.js gownStyle: top, silhouette, length, slit, train,
 * bodice; given as style or as its own fields), a heeled shoe's or a sandal's heel (m).
 */
export function garmentOf(g) {
  const t = String(g?.t ?? g?.kind ?? '').trim();
  const T = TEMPLATES[t];
  if (!T) throw new Error(`garment "${t}": one of ${Object.keys(TEMPLATES).join(', ')}`);
  const col = rgbOf(g.col ?? g.colour) ? `#${String(g.col ?? g.colour).replace(/^#/, '').toLowerCase()}` : '#808080';
  const cut = CUTS.includes(g.cut) ? g.cut : 'fitted';
  const length = LENGTHS.includes(g.length) ? g.length : T.slot === 'legs' ? 'ankle' : T.slot === 'feet' ? 'ankle' : t === 'dress' ? 'ankle' : t === 'coat' ? 'knee' : 'hip';
  const ease = Number.isFinite(+g.ease) ? clamp(+g.ease, -0.1, 0.5) : cut === 'tight' ? -0.05 : cut === 'loose' ? 0.2 : 0;
  const out = { slot: T.slot, t, object: T.object, n: T.label, col, ease: r3(ease), cut, length };
  if (t === 'gown' || t === 'skirt') {
    const given = { ...(g.style ?? {}) };
    for (const k of ['top', 'silhouette', 'slit', 'train', 'bodice']) if (g[k] !== undefined && given[k] === undefined) given[k] = g[k];
    if (given.length === undefined && GOWN_LENGTHS.includes(length) && LENGTHS.includes(g.length)) given.length = length;
    out.style = gownStyle(given, t === 'skirt');
    out.length = out.style.length;
  }
  if (t === 'heels' || t === 'sandals') {
    const H = GARMENTS.gown.heels;
    out.heel = r3(clamp(Number.isFinite(+g.heel) ? +g.heel : t === 'heels' ? H.heel : H.sandalHeel, 0, H.max));
  }
  return out;
}

/**
 * The editor's edits (edits.json, written by 📦 Objects' "Save for the script" or by hand) made whole: { format,
 * version, mesh (its file in the edits folder, or null), frame ('person': the regions file's frame; 'trellis'), subject,
 * height, sex, age, rig (objects/humanFit.js normalizeHuman's, or null), garments ([garmentOf's] or null), notes }. null:
 * none. Throws when a value is wrong (the script says which).
 */
export function normalizeEdits(j) {
  if (!j || typeof j !== 'object') return null;
  const E = { format: 'fireSim.pictureRunEdits', version: 1, mesh: null, frame: 'person', subject: null, height: null, sex: null, age: null, rig: null, garments: null, notes: '' };
  if (j.mesh != null) {
    if (!SAFE_FILE.test(String(j.mesh)) || String(j.mesh).includes('..')) throw new Error(`edits mesh: "${j.mesh}" is not a plain file name in the edits folder`);
    E.mesh = String(j.mesh);
  }
  if (j.frame != null) E.frame = j.frame === 'trellis' ? 'trellis' : 'person';
  if (j.subject != null) {
    parseSubject(String(j.subject));
    E.subject = String(j.subject);
  }
  if (j.height != null) {
    const h = Number(j.height);
    if (!(h >= 0.5 && h <= 3)) throw new Error('edits height: metres, 0.5 to 3');
    E.height = h;
  }
  if (j.sex != null) {
    if (!['male', 'female'].includes(j.sex)) throw new Error('edits sex: male or female');
    E.sex = j.sex;
  }
  if (j.age != null) {
    const a = Number(j.age);
    if (!(Number.isInteger(a) && a >= 0 && a <= 150)) throw new Error('edits age: whole years, 0 to 150');
    E.age = a;
  }
  if (j.rig != null) {
    E.rig = normalizeHuman(j.rig);
    if (!E.rig) throw new Error('edits rig: a person\'s rig (kind human, every bone placed: objects/humanFit.js)');
  }
  if (j.garments != null) {
    if (!Array.isArray(j.garments)) throw new Error('edits garments: a list');
    E.garments = j.garments.map(garmentOf);
  }
  if (j.notes) E.notes = String(j.notes).slice(0, 500);
  return E;
}

/** The summary fields dressPerson gives (top, sleeves, hem, legs, feet) from a list of garments. */
function summaryOf(garments, was = {}) {
  const top = garments.find((g) => g.slot === 'body');
  const legs = garments.find((g) => g.slot === 'legs');
  const feet = garments.find((g) => g.slot === 'feet');
  return { top: top?.t ?? 'none', sleeves: top ? was.sleeves ?? 'none' : 'none', hem: top?.length ?? 'none', legs: legs?.t ?? 'none', feet: feet ? feet.t : 'bare' };
}

/**
 * dressPerson's reading as the edits say (FEAT-478): the garments the editor gave, as they are; else the regions of the
 * edited mesh (readRegionsGlb's): a garment kept while a region of its template (or its shoes) is left, dropped when its
 * region was painted away, one added for a garment region the reading had not (its colour the region's). → a new
 * dressed (its regions as read), with changed: [what the edits changed].
 */
export function dressedWith(dressed, { garments = null, regions = null } = {}) {
  const was = dressed ?? { garments: [], regions: {} };
  if (garments) return { ...was, garments: garments.map(garmentOf), ...summaryOf(garments.map(garmentOf), was), changed: ['the garments as the editor gave them'] };
  if (!regions?.length) return { ...was, changed: [] };
  const want = new Map();
  for (const r of regions) {
    if (r.kind === 'shoes') want.set('feet', { t: r.t ?? 'boots', col: r.col, garment: r.garment });
    else if (r.kind === 'garment' && r.t) want.set(r.t, { t: r.t, col: r.col, garment: r.garment });
  }
  const out = [], changed = [];
  for (const g of was.garments) {
    const key = g.slot === 'feet' ? 'feet' : g.t;
    if (want.has(key)) out.push(g), want.delete(key);
    else changed.push(`${g.t} dropped (its region gone)`);
  }
  for (const [, w] of want) {
    const g = garmentOf({ ...(w.garment ?? {}), t: w.t, col: w.col ?? w.garment?.col });
    out.push(g);
    changed.push(`${g.t} added (a region of it)`);
  }
  return { ...was, garments: out, ...summaryOf(out, was), changed };
}

/**
 * Whether her legs are under a long skirt or a gown (FEAT-478): a gown or a skirt to the calf, the ankle or the floor in
 * a dressed reading (dressPerson's or dressedWith's). → { heel (m: her shoes'), length } | null.
 */
export function skirtOf(dressed) {
  const g = (dressed?.garments ?? []).find((x) => (x.t === 'gown' || x.t === 'skirt' || x.t === 'dress') && ['calf', 'ankle', 'floor'].includes(x.style?.length ?? x.length));
  if (!g) return null;
  return { heel: Math.max(0, ...(dressed.garments ?? []).map((x) => +x.heel || 0)), length: g.style?.length ?? g.length };
}

/* ------------------------------------------------------------------ what to fix, and where */

/**
 * What to fix after a step failed (or was wrong), where in the editor, and how to carry on (fix.json). step: the
 * step's record ({ id, title, checks }); o: { dir (the run's folder), regions (its regions file there, or null), shell
 * (a --shell run) }. → { step, title, failed: [check names], what, where, open (the file to open in 📦 Objects), then
 * (the command that carries on) }.
 */
export function fixAdvice(step, { dir = '.', regions = null, shell = false, script = 'node scripts/personFromPicture.mjs' } = {}) {
  const id = step?.id ?? 'picture';
  const failed = (step?.checks ?? []).filter((c) => !c.ok).map((c) => c.name);
  const U = RUN_RULES;
  const edits = `${U.editsDir}/${U.editsFile}`;
  const carry = (from) => `${script} --from ${from} --out "${dir}"${shell ? ' --shell' : ''}`;
  const openRun = regions ? `📦 Objects › Import… › Open a picture run… (this folder: ${regions} opens with its pieces: skin, hair, each garment, shoes)` : '📦 Objects › Import… › 3D files… (step03-clean.glb)';
  const A = {
    picture: { what: 'The picture is not one TRELLIS takes (too small, a strip, not a PNG or JPEG).', where: 'Another picture: --picture <file> (the subject whole, on a plain background).', open: null, from: null },
    mesh: { what: 'TRELLIS made no mesh, or one of too few or too many triangles.', where: 'Run TRELLIS again (another seed or detail in the rules), or open step02-mesh.glb in 📦 Objects and mend it (Edit: delete, fill holes; Model: remesh), then Save for the script.', open: 'step02-mesh.glb', from: 'subject' },
    clean: { what: 'Cleaning dropped too much, or left floaters.', where: `${openRun}: delete the floaters (Edit), fill holes; then 📦 Objects › Physics › Picture run › Save for the script.`, open: regions ?? 'step03-clean.glb', from: 'subject' },
    subject: { what: 'What the picture shows was not found as wanted (no whole person seen, or another species: made as an animal or an object).', where: `📦 Objects › Physics › What the picture shows: switch it to a person (or ${openRun}: Physics › Picture run › What it shows), then carry on; or --from subject --subject person (animal:<species>, object).`, open: regions, from: 'subject' },
    size: { what: 'Sized wrong: lying down, too wide or too deep for a person (a floater, a prop, a train or a wide gown).', where: `${openRun}: delete what is not the person (Edit), or set Height in Physics › Picture run (or --height); a gown's width is its own: the size step's proportions are only checked.`, open: regions, from: 'size' },
    rig: { what: 'The skeleton sits wrong on the shell (hips, knees or feet off: legs under a skirt).', where: `${openRun}: 🧍 Rig as a person, then move the joints in the 🦴 Rig (Skeleton & IK); back in 📦 Objects › Physics › Picture run › Save for the script (the rig goes with it).`, open: regions, from: 'rig' },
    shape: { what: 'The blank person could not be shaped (no pose read: the picture needs the browser) or came out wrong.', where: `${openRun}: Physics › Picture run: Height, Sex, Age; or run with pictures (no --no-shots) so the pose is read.`, open: regions, from: 'shape' },
    dress: { what: 'The garments read are wrong (a kind, cut, length or colour; one missed or one too many).', where: `${openRun}: paint the regions (pieces: split, merge, rename one "dress", "skirt", "shoes"…), or set each garment's kind, cut, length and colour in Physics › Picture run; Save for the script.`, open: regions, from: 'dress' },
    library: { what: 'The shell could not be kept in the local library.', where: 'Check local-assets/library/ is writable (or --library <folder>), then carry on.', open: null, from: 'library' },
    animate: { what: 'The frames or clips did not move as they should.', where: `${openRun}: the rig (🦴 Rig) and the weights; Save for the script.`, open: regions, from: shell ? 'rig' : 'shape' },
    animal: { what: 'The animal made is wrong (species or coat).', where: '--subject animal:<species>, or Physics › Picture run › What it shows.', open: regions, from: 'subject' },
  };
  const a = A[id] ?? A.picture;
  return { step: id, title: step?.title ?? id, failed, what: a.what, where: a.where, open: a.open, edits, then: a.from ? carry(a.from) : null };
}

/* ------------------------------------------------------------------ just the object */

/**
 * A picture's object kept as it is (--object-only, FEAT-478): its cleaned shell in the person's (or its own) frame, sized,
 * its regions proposed (a person's), no rig, no clothes; the steps after started on demand (📦 Objects, the assistant,
 * `--from`). o: { id, name, size (bytes), picture, kind, run (the run's folder), at }. → the local library's entry.
 */
export function objectEntry(o, R = RULES) {
  const L = R.library;
  return {
    id: o.id,
    name: o.name,
    tags: [...L.tags.filter((t) => t !== 'shell'), 'object-only'],
    notes: `Made from a picture (${o.picture || 'a picture'}) by TRELLIS, cleaned and sized only (scripts/personFromPicture.mjs --object-only, ${new Date(o.at ?? 0).toISOString().slice(0, 10)}): ${o.kind === 'person' ? 'its regions proposed (skin, hair, each garment, shoes), ' : ''}not rigged, not dressed. The steps after are started on demand: in 📦 Objects (🧍 Rig as a person, What the picture shows › Make it, Picture run), by asking the assistant, or with --from <step> --out "${o.run ?? '<the run>'}". Local-only (${L.dir}/, git-ignored).`,
    source: 'photo',
    created: o.at ?? 0,
    files: [{ name: 'object.glb', type: 'model/gltf-binary', size: o.size }],
    main: 'object.glb',
    transform: { scale: 1, height: null, up: 'y', rot: [0, 0, 0], pivot: 'origin' },
    collision: { mode: 'box', cell: 0.06 },
    category: L.category,
    design: { from: 'photo', by: 'scripts/personFromPicture.mjs --object-only', picture: o.picture ?? null, license: L.licence, localOnly: true, pictureRun: { dir: o.run ?? null, kind: o.kind ?? 'object' } },
    rev: 1,
  };
}

/* ------------------------------------------------------------------ the editor's side: Save for the script */

/**
 * The editor's mesh with a region a piece (FEAT-478: 📦 Objects' pieces as painted, split, merged and renamed): each
 * piece's triangles (objects/pieces.js pieceFaces) a region named as the piece (its first region's colour and maps
 * kept), a triangle in no piece its own region as it was; unused regions dropped. mesh: { idx, reg, regions, … }. → a mesh
 * for objects/glb.js writeGlb, whose materials readRegionsGlb reads back.
 */
export function meshByPieces(mesh, pieces = []) {
  const regions = mesh.regions.map((r) => ({ ...r }));
  const reg = Uint8Array.from(mesh.reg);
  for (const p of pieces) {
    const F = pieceFaces(mesh, p);
    if (!F.size) continue;
    if (regions.length >= 255) throw new Error('More than 255 pieces and regions: merge some pieces first.');
    const first = F.values().next().value;
    const src = mesh.regions[p.regions?.[0] ?? mesh.reg[first]] ?? {};
    regions.push({ ...src, name: String(p.name) });
    const k = regions.length - 1;
    for (const t of F) reg[t] = k;
  }
  const used = [...new Set(reg)].sort((a, b) => a - b);
  const map = new Map(used.map((r, k) => [r, k]));
  return { ...mesh, reg: Uint8Array.from(reg, (r) => map.get(r)), regions: used.map((r) => regions[r]) };
}

/**
 * The edits as 📦 Objects › Physics › Picture run writes them (edits.json): rec: { subject, height, sex, age, garments
 * (the list as changed by hand, or null: the painted regions say), notes }; rig: the object's person rig (the 🦴 Rig's,
 * objects/humanFit.js), or null. → normalizeEdits's input.
 */
export function editsOf(rec = {}, rig = null) {
  return {
    format: 'fireSim.pictureRunEdits',
    version: 1,
    mesh: RUN_RULES.editedFile,
    frame: 'person',
    ...(rec.subject ? { subject: rec.subject } : {}),
    ...(rec.height ? { height: rec.height } : {}),
    ...(rec.sex ? { sex: rec.sex } : {}),
    ...(Number.isInteger(rec.age) ? { age: rec.age } : {}),
    ...(rig?.kind === 'human' ? { rig } : {}),
    ...(rec.garmentsEdited && Array.isArray(rec.garments) ? { garments: rec.garments.map((g) => ({ t: g.t, col: g.col, cut: g.cut, length: g.length, ...(g.style ? { style: g.style } : {}), ...(g.heel != null ? { heel: g.heel } : {}) })) } : {}),
    ...(rec.notes ? { notes: String(rec.notes) } : {}),
    saved: new Date().toISOString(),
  };
}

/**
 * What 📦 Objects keeps of a run it opened (FEAT-478): the regions' .glb's own record (its asset extras: the run's folder,
 * its regions) with the run's fix.json and state.json when they were picked with it. → { dir, kind, regions, garments
 * ([{ t, col, cut, length }] from the garment and shoe regions), fix, subject, height, step (where to carry on from) }.
 */
export function runOfGlb(glb, { fix = null, state = null } = {}) {
  const X = readGlb(glb)?.json?.asset?.extras?.personFromPicture ?? {};
  const regions = Array.isArray(X.regions) ? X.regions : [];
  const garments = regions.filter((r) => r.garment || r.kind === 'garment' || r.kind === 'shoes').map((r) => {
    try {
      const g = garmentOf({ ...(r.garment ?? {}), t: r.garment?.t ?? r.t ?? 'boots', col: r.garment?.col ?? r.col });
      return { t: g.t, col: g.col, cut: g.cut, length: g.length, ...(g.style ? { style: g.style } : {}), ...(g.heel != null ? { heel: g.heel } : {}) };
    } catch {
      return null;
    }
  }).filter(Boolean);
  const S0 = state?.subject;
  return {
    dir: typeof X.run === 'string' ? X.run : null,
    kind: X.kind ?? S0?.kind ?? null,
    regions,
    garments,
    fix: fix && typeof fix === 'object' ? fix : null,
    subject: S0 ? (S0.kind === 'animal' ? `animal:${S0.species}` : S0.kind) : X.kind ?? null,
    height: Number.isFinite(state?.height) ? state.height : null,
    step: fix?.then ? /--from (\w+)/.exec(fix.then)?.[1] ?? 'dress' : 'dress',
  };
}
