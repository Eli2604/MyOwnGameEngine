/**
 * The project's shipped animations (src/files/clips.js), read and written (node only): the dev
 * server's save (scripts/serve.mjs --dev-save, POST /__dev/clips) and scripts/clips.mjs use it.
 *
 * The file is a module the browser and node import as it is: a comment, then one line
 * `export default <JSON>;`. Nothing else is ever written by these tools, and only this file.
 *
 *   readClips(file)            → { kind, version, clips, disciplines, overrides }
 *   writeClips(file, lib)      the library written (normalized by the caller), the comment kept
 *   libraryOf(json)            what an exported file holds: the Rig's library export
 *                              ({ kind: 'fireSim.library', custom }), a clips file, or a bare
 *                              { clips, overrides, disciplines }
 *   mergeInto(base, add, o)    add's clips, overrides and disciplines over base's (o.only: ids;
 *                              o.remove: ids taken out)
 */
import { readFile, writeFile, rename } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';

export const CLIPS_FILE = resolve(fileURLToPath(new URL('../src/files/clips.js', import.meta.url)));
const MARK = 'export default ';
const HEADER = `/**
 * The animations shipped with the game: built-in clips edited in the Rig and saved (overrides)
 * and new animations (clips, disciplines), as ai/customAnims.js keeps its library. The boot
 * (main.js installCustom) installs them under the browser's own library (an edit there wins).
 *
 * Written by tools, not by hand: the Rig's "⇪ To the project" (scripts/serve.mjs --dev-save:
 * POST /__dev/clips writes this file only), or \`node scripts/clips.mjs merge <export.json>\`.
 * The line after this comment is \`export default <JSON>;\` (scripts/clipData.mjs reads it back).
 */
`;
export const emptyClips = () => ({ kind: 'fireSim.clips', version: 1, clips: {}, disciplines: {}, overrides: {} });

/** The file's library (an empty one if it is not there). */
export async function readClips(file = CLIPS_FILE) {
  let text;
  try {
    text = await readFile(file, 'utf8');
  } catch {
    return emptyClips();
  }
  return parseClips(text);
}
export function parseClips(text) {
  const i = text.lastIndexOf(MARK);
  if (i < 0) throw new Error('clips file: no `export default` line');
  const json = text.slice(i + MARK.length).trim().replace(/;\s*$/, '');
  return { ...emptyClips(), ...JSON.parse(json) };
}
export function formatClips(lib) {
  const L = { kind: 'fireSim.clips', version: 1, clips: lib.clips ?? {}, disciplines: lib.disciplines ?? {}, overrides: lib.overrides ?? {} };
  return HEADER + MARK + JSON.stringify(L) + ';\n';
}
/** Written through a temporary file (never half a file). */
export async function writeClips(file = CLIPS_FILE, lib) {
  const tmp = file + '.tmp';
  await writeFile(tmp, formatClips(lib), 'utf8');
  await rename(tmp, file);
  return file;
}
/** The library in an exported JSON (the Rig's ⤓ Export, "⇪ To the project"'s download, a clips file). */
export function libraryOf(J) {
  if (typeof J === 'string') J = JSON.parse(J);
  if (J?.kind === 'fireSim.library') return { clips: J.custom?.clips ?? {}, disciplines: J.custom?.disciplines ?? {}, overrides: J.custom?.overrides ?? {} };
  return { clips: J?.clips ?? {}, disciplines: J?.disciplines ?? {}, overrides: J?.overrides ?? {} };
}
/** add over base (o.only: just these ids added; o.remove: these ids taken out). */
export function mergeInto(base, add = {}, o = {}) {
  const keep = o.only ? new Set(o.only) : null;
  const pick = (m) => Object.fromEntries(Object.entries(m ?? {}).filter(([k]) => !keep || keep.has(k)));
  const out = { ...emptyClips(), clips: { ...base.clips, ...pick(add.clips) }, disciplines: { ...base.disciplines, ...(add.disciplines ?? {}) }, overrides: { ...base.overrides, ...pick(add.overrides) } };
  for (const k of o.remove ?? []) {
    delete out.clips[k];
    delete out.overrides[k];
  }
  return out;
}
