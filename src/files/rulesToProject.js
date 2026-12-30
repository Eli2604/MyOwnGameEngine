/**
 * A rules file's part written into the project by the dev server (WP-FACEEDIT, the user's answer 384/387: "make uniform"):
 * the browser's side of scripts/devRules.mjs (POST /__dev/rules), as objects/projectLibrary.js saveToProject is
 * devObjects.mjs's. The face's emotions made or tweaked (sim/faceEmotions.js) are saved so by the editor's ✎ Emotions
 * (rig/emotionEditor.js 💾 Save to the project, on human.html and in the Rig alike) and by the assistant's defineEmotion
 * (save: true): into src/files/rules/faceEmotions.json, which every person, crowd and the assistant read by name at load.
 * WP-WOUNDSAVE (the same answer, every rules file's save one way): the wounds' numbers (the Rig's ▸ Wounds 💾 Save to
 * project, the assistant's tuneHitMarks save: true) into hitMarks.json, the factions (the Story's Factions pane) into
 * factions.json. WP-SAVEUNIFORM (the user's rule: saving works the same way everywhere): no editor hands a file over by
 * itself any more; without the dev server 💾 says to run it (DEV_SAVE_HINT) and the edits stay in this browser, ⇩ Export
 * (ui/projectSave.js exportFile) is the only download. The Rig's rig files (its Tuning, weights, events: rig/rigFiles.js)
 * are saved the same way (saveRigFileToProject: public/examples/rigs/<name>.rig.json, a file the project has).
 *
 *   saveRulesToProject(file, key, value, { fetch, endpoint }) → { written: [path], file, key }   (throws: no dev server's save)
 *   saveRulesToProject(file, { key: value, … }, null, o)      several keys of the file at once → { written, file, keys }
 *   saveEmotionsToProject({ fetch, storage })                   → the same, faceEmotions.json's emotions this browser has
 *                                                                  (sim/faceEmotions.js emotionsToSave), then marked saved
 *                                                                  (emotionsSaved: nothing more kept in the browser for them)
 *   saveWoundsToProject({ fetch, storage })                     hitMarks.json's types, size, paint as set (sim/hitMarks.js
 *                                                                  hitMarksToSave), then marked saved (hitMarksSaved) → + changed
 *   saveFactionsToProject({ fetch, storage })                   factions.json's factions, relations (ai/factions.js
 *                                                                  factionsToSave), then marked saved (factionsSaved)
 *   saveRigFileToProject(name, text, { fetch })                 (WP-SAVEUNIFORM) a rig file's text into public/examples/rigs/
 *                                                                  <name>.rig.json (only a file the project has) → { written, rig }
 *   NO_DEV_SAVE                                                 the errors' mark when it is the dev server that is missing
 *                                                                  (noDevServer(e): the editors then say so, ui/projectSave.js)
 *   DEV_SAVE_HINT                                               what to run for it, in the messages
 *
 * No DOM, no three.js.
 */
import { emotionsToSave, emotionsSaved } from '../sim/faceEmotions.js';

export const RULES_ENDPOINT = '/__dev/rules';
/** Marks the error thrown when no dev server saves (none answered, or this server has no /__dev/rules). */
export const NO_DEV_SAVE = 'noDevSave';
export const noDevServer = (e) => e?.code === NO_DEV_SAVE;
/** What to run so 💾 can write into the project. */
export const DEV_SAVE_HINT = 'npm run dev (or npm run serve -- --dev-save)';
const noDev = (msg) => Object.assign(new Error(msg), { code: NO_DEV_SAVE });

export async function saveRulesToProject(file, key, value, { fetch: F = globalThis.fetch, endpoint = RULES_ENDPOINT } = {}) {
  const body = key && typeof key === 'object' ? { file, parts: key } : { file, key, value };
  return post(body, { fetch: F, endpoint });
}

/** (WP-SAVEUNIFORM) A rig file's text (rig/rigFiles.js rigFileText) into public/examples/rigs/<name>.rig.json. → { written, rig }. */
export async function saveRigFileToProject(name, text, { fetch, endpoint = RULES_ENDPOINT } = {}) {
  return post({ rig: String(name), text: String(text) }, { fetch: fetch ?? globalThis.fetch, endpoint });
}

/** The POST to the dev server's endpoint; its errors marked when it is the dev server that is missing. */
async function post(body, { fetch: F, endpoint }) {
  let r;
  try {
    r = await F(endpoint, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  } catch (e) {
    throw noDev(`The dev server did not answer (${e?.message ?? e}): saving to the project needs ${DEV_SAVE_HINT}.`);
  }
  const j = await r.json().catch(() => ({}));
  if (r.status === 404) throw noDev(`This server does not save to the project: run ${DEV_SAVE_HINT}.`);
  if (!r.ok) throw new Error(`Saving to the project: ${j.error ?? r.status}`);
  // (a server that answers every path with its page: a built game, vite preview)
  if (!Array.isArray(j.written)) throw noDev(`This server does not save to the project: run ${DEV_SAVE_HINT}.`);
  return j;
}

/** The emotions made and tweaked here into src/files/rules/faceEmotions.json. → { written, file, key, names }. */
export async function saveEmotionsToProject({ fetch, storage, endpoint } = {}) {
  const value = emotionsToSave();
  const j = await saveRulesToProject('faceEmotions.json', 'emotions', value, { fetch, endpoint });
  emotionsSaved(value, { storage });
  return { ...j, names: Object.keys(value) };
}

/**
 * (WP-WOUNDSAVE) The wounds' numbers as set (the Rig's ▸ Wounds, the assistant's tuneHitMarks) into
 * src/files/rules/hitMarks.json (its types, size, paint; the rest of the file as it is). → { written, file, keys, changed }.
 */
export async function saveWoundsToProject({ fetch, storage, endpoint } = {}) {
  const H = await import('../sim/hitMarks.js');
  const changed = Object.keys(H.hitMarkEdits());
  const parts = H.hitMarksToSave();
  const j = await saveRulesToProject('hitMarks.json', parts, null, { fetch, endpoint });
  H.hitMarksSaved(parts, { storage });
  return { ...j, changed };
}

/** (WP-WOUNDSAVE) The factions as edited (the Story's Factions pane) into src/files/rules/factions.json. → { written, file, keys, factions }. */
export async function saveFactionsToProject({ fetch, storage, endpoint } = {}) {
  const A = await import('../ai/factions.js');
  const parts = A.factionsToSave();
  const j = await saveRulesToProject('factions.json', parts, null, { fetch, endpoint });
  A.factionsSaved(parts, { storage });
  return { ...j, factions: Object.keys(parts.factions) };
}
