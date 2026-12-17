/**
 * An object of the project library checked as a file (FEAT-200, PLAN3 GZ): once no code makes it, its folder
 * (public/library/objects/<id>/) is the source, and scripts/codeObjects.mjs --check checks that it is whole
 * instead of comparing it with code:
 *
 *   - its entry.json reads, its id is its folder's, its files are listed and there;
 *   - its main file is a .glb with a mesh (objects/glb.js' form: render/fileModels.js reads it), or another model file;
 *   - its pieces name regions the mesh has; its rig's pivots move pieces (or parts) it has;
 *   - its levels of detail (FEAT-199): each level's file there and a mesh, its thresholds as many as its levels;
 *   - a creature's figure (figure.glb, objects/figureFile.js) whole;
 *   - it is in the index.
 *
 * checkObjectFiles(read, id, index) → [problems] (none: it is whole). read(id, name) → the file's bytes, or null.
 */
import { readGlbMesh } from '../render/fileModels.js';
import { FIGURE_FILE, checkFigure } from './figureFile.js';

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
  // (a creature's figure, what the world draws it with: objects/figureFile.js, FEAT-200 GY)
  if (files.has(FIGURE_FILE)) {
    const b = await read(id, FIGURE_FILE);
    if (b) for (const w of checkFigure(b)) bad.push(`${id}/${FIGURE_FILE}: ${w}`);
  }
  if (index && !index.items?.some((x) => x.id === id)) bad.push(`${id}: not in the index`);
  return bad;
}
