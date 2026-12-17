/**
 * The creatures from their files (FEAT-200, PLAN3 GY): their 📦 library objects (public/library/objects/<id>/: entry.json,
 * object.glb, its levels lod1.glb …) and their figures (figure.glb beside them: what the world draws, read by
 * render/beasts.js through objects/figureFile.js) are the source; no code builds them. scripts/codeObjects.mjs checks
 * them instead of making them; objects/examples.js lists them as their files have them. (The same shape as the ships'
 * objects/seaFiles.js, GW: one loader for both later.)
 *
 *   CREATURE_FILE_OBJECTS        [{ id, notes }]: the creatures whose files are the source
 *   creatureObjectFiles(id)      → { entry, files: [{ name, data }] } (its entry's files: main, figure, levels);
 *                                node reads the repository's; a page its 📦 library's copy when it was edited there
 *                                (newer than the project's), else the project's
 *   checkCreatureFile(id)        → [problems] (node: scripts/codeObjects.mjs --check)
 */
import { FIGURE_FILE, checkFigure } from './figureFile.js';

const BEAST = (sp, name) => ({
  id: `example-${sp}`,
  notes: `The ${name} as the world draws it (render/beasts.js): its figure file (figure.glb) its hide and plain parts skinned to its skeleton, each coat, sex and tack a variant; its object the figure's default at rest, its parts as pieces, a four-legged skeleton fitted to it, part physics and head, body and leg hit zones, its levels.`,
});
export const CREATURE_FILE_OBJECTS = [
  BEAST('horse', 'horse'),
  BEAST('deer', 'red deer'),
  BEAST('cattle', 'cow'),
  BEAST('sheep', 'sheep'),
  BEAST('boar', 'wild boar'),
  BEAST('fox', 'red fox'),
  BEAST('elephant', 'elephant'),
];

const DIR = 'library/objects/';
const inNode = () => typeof process !== 'undefined' && !!process.versions?.node && typeof process.getBuiltinModule === 'function';
const repoFile = async (id, name) => {
  const { readFile } = await import('node:fs/promises');
  return new Uint8Array(await readFile(new URL(`../../public/${DIR}${id}/${name}`, import.meta.url)));
};

/** Its entry and its files (as its entry lists them). */
export async function creatureObjectFiles(id) {
  if (inNode()) {
    const entry = JSON.parse(new TextDecoder().decode(await repoFile(id, 'entry.json')));
    return { entry, files: await Promise.all(entry.files.map(async (f) => ({ name: f.name, data: await repoFile(id, f.name) }))) };
  }
  const base = new URL(`${DIR}${id}/`, location.href);
  const entry = await (await fetch(new URL('entry.json', base), { cache: 'no-cache' })).json();
  try {
    const { modelStore } = await import('../editor/modelStore.js');
    const S = modelStore();
    const mine = await S.get(id);
    if (mine && ((mine.rev ?? 0) > (entry.rev ?? 0) || (mine.savedAt ?? '') > (entry.savedAt ?? ''))) {
      const files = await S.files(id);
      if (files.length) return { entry: mine, files };
    }
  } catch {
    // (no library in this page: the project's)
  }
  const files = await Promise.all(
    entry.files.map(async (f) => {
      const r = await fetch(new URL(f.name, base));
      if (!r.ok) throw new Error(`${id}/${f.name}: ${r.status}`);
      return { name: f.name, data: new Uint8Array(await r.arrayBuffer()) };
    }),
  );
  return { entry, files };
}

/**
 * Its files checked (node): its entry (its id, parts, rig, levels), its main file and its levels there and read as
 * .glb, its figure whole (objects/figureFile.js checkFigure), all of them in the index. → [problems] (none: it is good).
 */
export async function checkCreatureFile(id) {
  const bad = [];
  let entry, files;
  try {
    ({ entry, files } = await creatureObjectFiles(id));
  } catch (e) {
    return [`${id}: its files do not read (${e.message})`];
  }
  const { readGlb } = await import('./glb.js');
  const byName = new Map(files.map((f) => [f.name, f.data]));
  if (entry.id !== id) bad.push(`${id}: its entry's id is ${entry.id}`);
  if (!Array.isArray(entry.parts) || !entry.parts.length) bad.push(`${id}: no parts`);
  const levels = [entry.main ?? 'object.glb', ...(entry.lod?.levels ?? []).map((l) => l.file).filter(Boolean)];
  if (levels.length < 2) bad.push(`${id}: no levels of detail (FEAT-199)`);
  for (const n of levels) if (!byName.has(n) || !readGlb(byName.get(n))?.json?.meshes?.length) bad.push(`${id}: ${n} is not there or not a model`);
  if (!byName.has(FIGURE_FILE)) bad.push(`${id}: no ${FIGURE_FILE}`);
  else for (const w of checkFigure(byName.get(FIGURE_FILE))) bad.push(`${id}/${FIGURE_FILE}: ${w}`);
  if (entry.rig) {
    const { normalizeRig } = await import('./rigFit.js');
    if (!normalizeRig(JSON.parse(JSON.stringify(entry.rig)))) bad.push(`${id}: its rig is broken`);
  }
  try {
    const { readFile } = await import('node:fs/promises');
    const I = JSON.parse(await readFile(new URL(`../../public/${DIR}index.json`, import.meta.url), 'utf8'));
    const it = I.items?.find((x) => x.id === id);
    if (!it) bad.push(`${id}: not in the index`);
    else for (const f of entry.files) if (!it.files?.includes(f.name)) bad.push(`${id}: the index does not list ${f.name}`);
  } catch (e) {
    bad.push(`the index does not read (${e.message})`);
  }
  return bad;
}
