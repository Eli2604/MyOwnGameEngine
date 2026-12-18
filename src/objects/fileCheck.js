/**
 * An object of the project library checked as a file (FEAT-200, PLAN3 GZ): once no code makes it, its folder
 * (public/library/objects/<id>/) is the source, and scripts/codeObjects.mjs --check checks that it is whole
 * instead of comparing it with code:
 *
 *   - its entry.json reads, its id is its folder's, its files are listed and there;
 *   - its main file is a .glb with a mesh (objects/glb.js' form: render/fileModels.js reads it), or another model file;
 *   - its pieces name regions the mesh has; its rig's pivots move pieces (or parts) it has;
 *   - its levels of detail (FEAT-199): each level's file there and a mesh, its thresholds as many as its levels;
 *   - a rig file that names it (rig/rigFiles.js: the kraken's) finds in it what it draws (its parts' regions),
 *     its frame a matrix, its weight the rig file's (body.mass);
 *   - a creature's figure (figure.glb, objects/figureFile.js) whole;
 *   - its looks (entry.looks, '<id>#<look>': the frigate's flags) whole (checkObjectLooks);
 *   - it is in the index.
 *
 * checkObjectFiles(read, id, index) → [problems] (none: it is whole). read(id, name) → the file's bytes, or null.
 *
 * checkObjectLooks(read, entry) → [problems]: every object's with looks (made by code or a file): its default one of
 * them; each look's maps naming parts it has, their images (a PNG each) among its files and there.
 *
 * checkPartMaterials(entry) → [problems]: every object's (made by code or a file): a part or piece whose name says it
 * is a plant's or hair's (leaf, needle, grass, foliage, flower, moss, fur) made of wood, oak, pine, skin, plastic or a stone (stone, ashlar, marble, brick, concrete, ceramic, tiles)
 * (objects/partMaterials.js materialMismatch): placed in the world it would burn as timber, not as a fine fuel.
 */
import { readGlbMesh } from '../render/fileModels.js';
import { FIGURE_FILE, checkFigure } from './figureFile.js';
import { materialMismatch } from './partMaterials.js';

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
  const main = E.main ?? 'object.glb';
  const files = new Set((E.files ?? []).map((f) => f.name));
  if (!files.has(main)) bad.push(`${id}: its main file ${main} is not in its files`);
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
  }
  // (a pivot moves pieces, or parts: its regions by name, "object / Wheels" or "Wheels")
  const names = new Set([...(E.pieces ?? []).map((p) => p.name), ...(E.parts ?? []).map((p) => String(p.name).replace(/^object \/ /, '')), ...(mesh?.regions ?? []).map((r) => r.name)]);
  for (const pv of E.rig?.pivots ?? []) for (const n of pv.parts ?? []) if (names.size && !names.has(n) && !names.has(String(n).replace(/\s+\d+$/, ''))) bad.push(`${id}: its rig's ${pv.name} moves ${n}, not one of its pieces or parts`);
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
    if (b) for (const w of checkFigure(b)) bad.push(`${id}/${FIGURE_FILE}: ${w}`);
  }
  bad.push(...(await checkObjectLooks(read, E)));
  if (index && !index.items?.some((x) => x.id === id)) bad.push(`${id}: not in the index`);
  return bad;
}

/** Its looks whole: the default one of them; each look's maps on parts it has, each map's image a PNG among its files and there. */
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
    if (!maps.length) bad.push(`${id}#${k}: no maps`);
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
