#!/usr/bin/env node
/**
 * The project's shipped animations (src/files/clips.js) from the command line.
 *
 *   node scripts/clips.mjs list
 *   node scripts/clips.mjs merge <file.json> [--only id,id]   an exported library (the Rig's
 *        ⤓ Export, or the clips.json "⇪ To the project" downloads) put into it: its new
 *        animations and its overrides of built-in clips, over what is there
 *   node scripts/clips.mjs remove <id> [<id> …]              a clip or an override taken out
 *
 * Each clip is checked as the game loads it (ai/customAnims.js normalizeLibrary) before it is written.
 */
import { readFile } from 'node:fs/promises';
import { readClips, writeClips, libraryOf, mergeInto, CLIPS_FILE } from './clipData.mjs';

const [cmd, ...args] = process.argv.slice(2);
const flag = (name) => {
  const i = args.indexOf(name);
  return i >= 0 ? args.splice(i, 2)[1] : null;
};
async function normalize(lib) {
  const { normalizeLibrary } = await import('../src/ai/customAnims.js');
  return normalizeLibrary(lib);
}
const count = (L) => `${Object.keys(L.clips).length} animations, ${Object.keys(L.overrides).length} overrides, ${Object.keys(L.disciplines).length} disciplines`;

if (cmd === 'list') {
  const L = await readClips();
  console.log(`${CLIPS_FILE}: ${count(L)}`);
  for (const [k, c] of Object.entries(L.overrides)) console.log(`  override ${k}: ${c.label ?? k}`);
  for (const [k, c] of Object.entries(L.clips)) console.log(`  clip ${k}: ${c.label ?? k} (${c.group ?? 'Other'})`);
} else if (cmd === 'merge' && args[0]) {
  const only = flag('--only')?.split(',').filter(Boolean) ?? null;
  const add = libraryOf(await readFile(args[0], 'utf8'));
  const L = await normalize(mergeInto(await readClips(), add, { only }));
  await writeClips(CLIPS_FILE, L);
  console.log(`Written ${CLIPS_FILE}: ${count(L)}`);
} else if (cmd === 'remove' && args.length) {
  const L = await normalize(mergeInto(await readClips(), {}, { remove: args }));
  await writeClips(CLIPS_FILE, L);
  console.log(`Written ${CLIPS_FILE}: ${count(L)}`);
} else {
  console.log('node scripts/clips.mjs list | merge <file.json> [--only id,id] | remove <id> …');
  process.exitCode = cmd ? 1 : 0;
}
