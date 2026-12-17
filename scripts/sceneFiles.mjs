/**
 * The scene files read in node (PLAN3 HE): src/editor/sceneKeys.js sceneFiles over
 * public/examples/scenes/ on disk, for the scripts (bench, headless, profile, trace, scenes) and the tests.
 *
 *   import { openScene } from './sceneFiles.mjs';
 *   const sc = (await openScene('greatForest')).scene;   // a variant: the Fantasy world at its place
 */
import { readFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { sceneFiles } from '../src/editor/sceneKeys.js';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
/** public/examples/scenes/ on disk. */
export const SCENES_PATH = join(ROOT, 'public', 'examples', 'scenes');

/** A file of public/examples/scenes/ by its path there → its text, or null. */
export const readSceneText = (path) => readFile(join(SCENES_PATH, decodeURIComponent(path)), 'utf8').catch(() => null);

let files = null;
/** The scene files on disk (each read once). */
export const diskScenes = () => (files ??= sceneFiles(readSceneText));
/** The scene a key opens: { key, id, scene, entry, base, zone, page } or null. */
export const openScene = (key) => diskScenes().open(key);
/** The scene a key opens, or a thrown error naming the key. */
export async function sceneOf(key) {
  const o = await openScene(key);
  if (!o) throw new Error(`no scene "${key}" in public/examples/scenes/ (node scripts/scenes.mjs list)`);
  return o.scene;
}
