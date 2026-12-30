/**
 * A rules file's part written into the project by the dev server (WP-FACEEDIT, the user's answer 384/387: "make uniform"):
 * the browser's side of scripts/devRules.mjs (POST /__dev/rules), as objects/projectLibrary.js saveToProject is
 * devObjects.mjs's. The face's emotions made or tweaked (sim/faceEmotions.js) are saved so by the editor's ✎ Emotions
 * (rig/emotionEditor.js 💾 Save to the project, on human.html and in the Rig alike) and by the assistant's defineEmotion
 * (save: true): into src/files/rules/faceEmotions.json, which every person, crowd and the assistant read by name at load.
 *
 *   saveRulesToProject(file, key, value, { fetch, endpoint }) → { written: [path], file, key }   (throws: no dev server's save)
 *   saveEmotionsToProject({ fetch, storage })                   → the same, faceEmotions.json's emotions this browser has
 *                                                                  (sim/faceEmotions.js emotionsToSave), then marked saved
 *                                                                  (emotionsSaved: nothing more kept in the browser for them)
 *
 * No DOM, no three.js.
 */
import { emotionsToSave, emotionsSaved } from '../sim/faceEmotions.js';

export const RULES_ENDPOINT = '/__dev/rules';

export async function saveRulesToProject(file, key, value, { fetch: F = globalThis.fetch, endpoint = RULES_ENDPOINT } = {}) {
  let r;
  try {
    r = await F(endpoint, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ file, key, value }) });
  } catch (e) {
    throw new Error(`The dev server did not answer (${e?.message ?? e}): saving to the project needs npm run dev (or npm run serve -- --dev-save).`);
  }
  const j = await r.json().catch(() => ({}));
  if (r.status === 404) throw new Error('This server does not save to the project: run npm run dev (or npm run serve -- --dev-save).');
  if (!r.ok) throw new Error(`Saving to the project: ${j.error ?? r.status}`);
  return j;
}

/** The emotions made and tweaked here into src/files/rules/faceEmotions.json. → { written, file, key, names }. */
export async function saveEmotionsToProject({ fetch, storage, endpoint } = {}) {
  const value = emotionsToSave();
  const j = await saveRulesToProject('faceEmotions.json', 'emotions', value, { fetch, endpoint });
  emotionsSaved(value, { storage });
  return { ...j, names: Object.keys(value) };
}
