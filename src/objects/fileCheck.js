/**
 * An object of the project library checked as a file (FEAT-200, PLAN3 GZ): once no code makes it, its folder
 * (public/library/objects/<id>/) is the source, and scripts/codeObjects.mjs --check checks that it is whole
 * instead of comparing it with code:
 *
 *   - its entry.json reads, its id is its folder's, its files are listed and there;
 *   - its main file is a .glb with a mesh (objects/glb.js' form: render/fileModels.js reads it), or another model file
 *     (an entry of data only, `main` null and no files, has none);
 *   - its pieces name regions the mesh has; its rig's pivots move pieces (or parts) it has;
 *   - a four-legged one's rig (objects/rigFit.js) in its mesh's frame: its skeleton where a fit to its mesh puts it, not
 *     moved off it (FEAT-215: the beasts' rigs were in their figures' frame, their object.glb centred, so placed as an
 *     animal its legs swung ahead of the mesh's and half the deer stayed behind: two deer drawn over each other);
 *   - its levels of detail (FEAT-199): each level's file there and a mesh, its thresholds as many as its levels;
 *   - a rig file that names it (rig/rigFiles.js: the kraken's) finds in it what it draws (its parts' regions),
 *     its frame a matrix, its weight the rig file's (body.mass);
 *   - a creature's figure (figure.glb, objects/figureFile.js) whole; one of sculpt prims (the apes', the monkeys':
 *     data.kind 'sculpt') its prims right too (checkSculptPrims);
 *   - its looks (entry.looks, '<id>#<look>': the frigate's flags) whole (checkObjectLooks);
 *   - it is in the index.
 *
 * checkObjectFiles(read, id, index) → [problems] (none: it is whole). read(id, name) → the file's bytes, or null.
 *
 * checkObjectLooks(read, entry) → [problems]: every object's with looks (made by code or a file): its default one of
 * them; each look's maps naming parts it has, their images (a PNG each) among its files and there.
 *
 * checkSculptPrims(data) → [problems]: a figure of sculpt prims (render/sculpt.js' prims, a variant a build): every
 * variant's rest a place for each of data.bones; each prim a known type (cap: a, b, ra; ell: c, r), its bones
 * (bone, boneB, [[bone, weight]]) among data.bones; every number in it finite.
 *
 * checkPartMaterials(entry) → [problems]: every object's (made by code or a file): a part or piece whose name says it
 * is a plant's or hair's (leaf, needle, grass, foliage, flower, moss, fur) made of wood, oak, pine, skin, plastic or a stone (stone, ashlar, marble, brick, concrete, ceramic, tiles)
 * (objects/partMaterials.js materialMismatch): placed in the world it would burn as timber, not as a fine fuel.
 */
import { readGlbMesh } from '../render/fileModels.js';
import { FIGURE_FILE, checkFigure, readFigure } from './figureFile.js';
import { materialMismatch } from './partMaterials.js';
import { fitQuadruped, normalizeRig, RIG_BONES } from './rigFit.js';

export function checkPartMaterials(E) {
  const bad = [];
  // (a part's name is its region's: 'object / Leaves', 'object / Leaves 2')
  for (const p of E?.parts ?? []) {
    const why = materialMismatch(String(p.name ?? '').split(' / ').pop(), p.material, E.tags ?? []);
    if (why) bad.push(`${E.id}: ${why}`);
  }
  for (const p of E?.pieces ?? []) {
    const why = p.material && materialMismatch(p.name, p.material, E.tags ?? []);
    if (why) bad.push(`${E.id}: its piece ${why.slice(4)}`);
  }
  return bad;
}

export async function checkObjectFiles(read, id, index = null) {
  const bad = [];
  const raw = await read(id, 'entry.json');
  if (!raw) return [`${id}: no entry.json`];
  let E;
  try {
    E = JSON.parse(new TextDecoder().decode(raw));
  } catch (e) {
    return [`${id}: entry.json does not read (${e.message})`];
  }
  if (E.id !== id) bad.push(`${id}: its entry's id is ${E.id}`);
  const files = new Set((E.files ?? []).map((f) => f.name));
  // (an entry of data only, no model: `main` null and no files: ships/parts/frigate-cabin-light, its pieces' light
  // schedule that render/frigate.js reads, models/pieceLightWorld.js entryLightOn)
  const dataOnly = E.main === null && !files.size;
  const main = E.main ?? 'object.glb';
  if (!dataOnly && !files.has(main)) bad.push(`${id}: its main file ${main} is not in its files`);
  for (const f of files) if (!(await read(id, f))) bad.push(`${id}: ${f} is missing`);
  let mesh = null;
  if (/\.glb$/i.test(main)) {
    const b = await read(id, main);
    mesh = b ? readGlbMesh(b) : null;
    // (a .glb not of objects/glb.js' form, an imported one: three.js reads it; its pieces then are not checked here)
    if (b && !mesh && new DataView(b.buffer, b.byteOffset, 4).getUint32(0, true) !== 0x46546c67) bad.push(`${id}: ${main} is not a .glb`);
  }
  if (mesh) {
    const nr = mesh.regions.length;
    if (!mesh.pos?.length) bad.push(`${id}: ${main} has no points`);
    for (const p of E.pieces ?? []) for (const r of p.regions ?? []) if (!(r >= 0 && r < nr)) bad.push(`${id}: piece ${p.name} names region ${r} (it has ${nr})`);
    // (a piece's region is not another piece's by name: a bake that lost a region shifts the rest,
    // and a piece's material lands on another's mesh, the cottage's thatch on its table: PLAN3 HI.
    // A piece may group regions of other names: a camera's body, lens and hood)
    const plain = (n) => String(n ?? '').replace(/^object \/ /, '').replace(/\s+\d+$/, '').trim().toLowerCase();
    const pieceNames = new Set((E.pieces ?? []).map((p) => plain(p.name)));
    for (const p of E.pieces ?? [])
      for (const r of p.regions ?? []) {
        const rn = r >= 0 && r < nr ? plain(mesh.regions[r].name) : '';
        if (rn && rn !== plain(p.name) && pieceNames.has(rn)) bad.push(`${id}: piece ${p.name}'s region ${r} is ${mesh.regions[r].name}'s in ${main} (its regions shifted?)`);
      }
  }
  // (a pivot moves pieces, or parts: its regions by name, "object / Wheels" or "Wheels")
  const names = new Set([...(E.pieces ?? []).map((p) => p.name), ...(E.parts ?? []).map((p) => String(p.name).replace(/^object \/ /, '')), ...(mesh?.regions ?? []).map((r) => r.name)]);
  for (const pv of E.rig?.pivots ?? []) for (const n of pv.parts ?? []) if (names.size && !names.has(n) && !names.has(String(n).replace(/\s+\d+$/, ''))) bad.push(`${id}: its rig's ${pv.name} moves ${n}, not one of its pieces or parts`);
  // (a four-legged one's skeleton on its mesh: render/fittedBeast.js skins the mesh to it by where each point is)
  if (mesh?.pos?.length && E.rig?.kind === 'quadruped') {
    const off = rigOffMesh(E.rig, mesh.pos);
    if (off) bad.push(`${id}: its rig is off its mesh by [${off.map((v) => v.toFixed(3)).join(', ')}] m (its skeleton in another frame: placed as an animal its mesh tears)`);
  }
  const levels = E.lod?.levels ?? [];
  for (const [k, l] of levels.entries()) {
    const b = l.file ? await read(id, l.file) : null;
    if (!b) bad.push(`${id}: level ${k + 1}'s file ${l.file} is missing`);
    else if (/\.glb$/i.test(l.file) && mesh && !readGlbMesh(b)) bad.push(`${id}: level ${k + 1} (${l.file}) has no mesh`);
  }
  if (levels.length && (E.lod?.thresholds ?? []).length < levels.length) bad.push(`${id}: ${levels.length} levels, ${(E.lod?.thresholds ?? []).length} thresholds`);
  // (a rig file naming it: what it draws from it there, where its own frame lies, its weight)
  const { BUILTIN_RIG_FILES } = await import('../rig/rigFiles.js');
  for (const [file, F] of Object.entries(BUILTIN_RIG_FILES))
    for (const [rid, r] of Object.entries(F.rigs ?? {})) {
      if (r.object !== id) continue;
      const at = `${file}.rig.json ${rid}`;
      if (mesh) for (const [what, list] of Object.entries(r.parts ?? {})) if (Array.isArray(list) && list.length && !list.some((n) => mesh.regions.some((q) => q.name === n))) bad.push(`${id}: none of ${at}'s ${what} (${list.join(', ')}) in ${main}`);
      if (r.frame && (r.frame.length !== 16 || !r.frame.every(Number.isFinite))) bad.push(`${at}: its frame is not a matrix`);
      if (r.body?.mass != null && r.body.mass !== E.kg) bad.push(`${id}: its weight ${E.kg} kg, ${at}'s ${r.body.mass}`);
    }
  // (a creature's figure, what the world draws it with: objects/figureFile.js, FEAT-200 GY)
  if (files.has(FIGURE_FILE)) {
    const b = await read(id, FIGURE_FILE);
    if (b) {
      const why = checkFigure(b);
      if (!why.length) {
        const D = readFigure(b).data;
        if (D.kind === 'sculpt') why.push(...checkSculptPrims(D));
      }
      for (const w of why) bad.push(`${id}/${FIGURE_FILE}: ${w}`);
    }
  }
  bad.push(...(await checkObjectLooks(read, E)));
  if (index && !index.items?.some((x) => x.id === id)) bad.push(`${id}: not in the index`);
  return bad;
}

/**
 * A four-legged rig's skeleton against its mesh (FEAT-215): how far, on average over its bones, it lies from where
 * objects/rigFit.js fitQuadruped puts it on the mesh (pos: the entry's frame, as its main file has it). A fit's own
 * spread is a fraction of a per cent of the length; a skeleton in another frame is off all together, by its shift.
 * → the shift [x, y, z] (m) when it is over 2 % of its length, else null.
 */
export function rigOffMesh(rig, pos) {
  const R = normalizeRig(rig);
  if (R?.kind !== 'quadruped' || !(pos?.length >= 24)) return null;
  const f = fitQuadruped(pos, { forward: R.forward, like: R.like });
  const m = [0, 0, 0];
  for (const b of RIG_BONES) for (let c = 0; c < 3; c++) m[c] += (R.bones[b][c] - f.bones[b][c]) / RIG_BONES.length;
  return Math.hypot(...m) > 0.02 * Math.max(0.05, R.length ?? f.length) ? m : null;
}

/** The prims a sculpt is made of (render/sculpt.js), as a figure keeps them (FEAT-200, PLAN3 GY): known, on its bones, finite. */
const PRIM_TYPES = { cap: ['a', 'b', 'ra'], ell: ['c', 'r'] };
const PRIM_VECTORS = ['a', 'b', 'c', 'r', 'ax', 'ax2', 'col'];
export function checkSculptPrims(data) {
  const bad = [];
  const nb = Array.isArray(data?.bones) ? data.bones.length : 0;
  if (!nb) return ['no bones (data.bones)'];
  const vec3 = (v) => Array.isArray(v) && v.length === 3 && v.every(Number.isFinite);
  const boneOk = (i) => Number.isInteger(i) && i >= 0 && i < nb;
  // (every number anywhere in it finite: a NaN melts the whole field)
  const finite = (v, at) => {
    if (typeof v === 'number') {
      if (!Number.isFinite(v)) bad.push(`${at}: ${v}`);
    } else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) finite(x, `${at}.${k}`);
  };
  for (const [key, V] of Object.entries(data.variants ?? {})) {
    if (V?.as) continue;
    finite(V, key);
    if (!Array.isArray(V?.rest) || V.rest.length !== nb || !V.rest.every(vec3)) bad.push(`${key}: its rest not a place for each of its ${nb} bones`);
    const P = V?.prims;
    if (!P || !Array.isArray(P.body) || !Array.isArray(P.head)) {
      bad.push(`${key}: no prims (body, head)`);
      continue;
    }
    const lists = [['body', P.body], ['head', P.head], ...(P.hands ?? []).map((l, i) => [`hands[${i}]`, l]), ...(P.feet ?? []).map((l, i) => [`feet[${i}]`, l])];
    for (const [part, list] of lists) {
      if (!Array.isArray(list) || !list.length) {
        bad.push(`${key}.${part}: no prims`);
        continue;
      }
      list.forEach((q, i) => {
        const at = `${key}.${part}[${i}]`;
        const need = PRIM_TYPES[q?.type];
        if (!need) return bad.push(`${at}: a prim of no known type (${q?.type})`);
        for (const f of need) if (q[f] == null) bad.push(`${at}: no ${f}`);
        for (const f of PRIM_VECTORS) if (q[f] != null && !vec3(q[f])) bad.push(`${at}.${f}: not three numbers`);
        if (q.type === 'ell' && q.r && !q.r.every((x) => x > 0)) bad.push(`${at}.r: not all over 0`);
        if (q.type === 'cap' && !(q.ra > 0)) bad.push(`${at}.ra: not over 0`);
        const bones = Array.isArray(q.bone) ? q.bone.map((x) => x?.[0]) : q.bone != null ? [q.bone] : [];
        if (Array.isArray(q.bone) && !q.bone.every((x) => Array.isArray(x) && x.length === 2 && Number.isFinite(x[1]))) bad.push(`${at}.bone: not [[bone, weight]]`);
        if (q.boneB != null) bones.push(q.boneB);
        for (const b of bones) if (!boneOk(b)) bad.push(`${at}: bone ${b} not among its ${nb}`);
      });
    }
  }
  return bad;
}

/** Its looks whole: the default one of them; each look's maps (or colours) on parts it has, each map's image a PNG among its files and there. */
export async function checkObjectLooks(read, E) {
  const L = E?.looks;
  if (!L) return [];
  const id = E.id, bad = [];
  const V = L.variants ?? {};
  if (!Object.keys(V).length) return [`${id}: looks, but none in them`];
  if (!V[L.default]) bad.push(`${id}: its default look ${L.default} is not one of its looks`);
  const parts = new Set((E.parts ?? []).map((p) => String(p.name).replace(/^object \/ /, '')));
  const files = new Set((E.files ?? []).map((f) => f.name));
  for (const [k, v] of Object.entries(V)) {
    const maps = Object.entries(v.maps ?? {});
    // (a look of colours alone: a container's line, FEAT-243; each on a part it has)
    const cols = Object.keys(v.colors ?? {});
    if (!maps.length && !cols.length) bad.push(`${id}#${k}: no maps or colours`);
    for (const part of cols) if (!parts.has(part)) bad.push(`${id}#${k}: its colour is for ${part}, not one of its parts`);
    for (const [part, file] of maps) {
      if (!parts.has(part)) bad.push(`${id}#${k}: its map is for ${part}, not one of its parts`);
      if (!files.has(file)) bad.push(`${id}#${k}: ${part}'s image ${file} is not among its files`);
      const b = await read(id, file);
      if (!b) bad.push(`${id}#${k}: ${part}'s image ${file} is missing`);
      else if (!(b[0] === 137 && b[1] === 80 && b[2] === 78 && b[3] === 71)) bad.push(`${id}#${k}: ${part}'s image ${file} is not a PNG`);
    }
  }
  return bad;
}
