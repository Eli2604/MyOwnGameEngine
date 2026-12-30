/**
 * One way to save everywhere (WP-SAVEUNIFORM, FEAT-273; the user's rule of 384/387 "make uniform", the lead's sorting of
 * 748, 755, 762, 771, 772, 2026-12-30): every editor block that edits a rules or data file of the project saves the same
 * way, through these helpers, not one of its own:
 *   - its edits are kept in this browser at once (the block's own store: sim/faceEmotions.js keepEmotions, sim/hitMarks.js
 *     saveHitMarkEdits, ai/factions.js saveFactions, rig/rigFiles.js keepRigFile …);
 *   - **💾 Save to the project** (SAVE_LABEL) writes the file in the repo through the dev server (files/rulesToProject.js:
 *     POST /__dev/rules; `npm run dev`, or `npm run serve -- --dev-save`). Without the dev server it says so (run
 *     npm run dev) and the edits stay in this browser: never a download in its place;
 *   - **⇩ Export** (EXPORT_LABEL) is always there: the file handed over (ui/saveFile.js), to put in the project by hand.
 * There are no automatic downloads.
 *
 *   SAVE_LABEL, EXPORT_LABEL                       the two buttons' labels, the same in every block
 *   saveTitle(path), exportTitle(name, dir)        their tooltips
 *   saveToProject(run, { file, detail })           💾: run() (files/rulesToProject.js's saveXToProject) → { out: 'saved' |
 *                                                  'kept' (no dev server) | 'failed' (the server refused: its reason),
 *                                                  msg (what to show), r (run's answer) }; never throws, never downloads
 *   exportFile(text, name, { save, dir })          ⇩: the file handed over (o.save: ui/saveFile.js's, tests give their own)
 *                                                  → { out: 'exported' | 'declined' | 'failed', msg }
 *
 * No DOM of its own (each block draws its two buttons in its own style with these labels).
 */
import { noDevServer, DEV_SAVE_HINT } from '../files/rulesToProject.js';

export const SAVE_LABEL = '💾 Save to the project';
export const EXPORT_LABEL = '⇩ Export';

/** 💾's tooltip: the file it writes. */
export const saveTitle = (path) => `Written into the project: ${path} (the dev server: ${DEV_SAVE_HINT}). Your edits are kept in this browser until then.`;
/** ⇩'s tooltip. */
export const exportTitle = (name, dir) => `${name} handed over as a file${dir ? ` (to put in ${dir})` : ''}`;

/**
 * 💾 Save to the project: run() writes the file through the dev server. → { out, msg, r }.
 * file: the path shown (src/files/rules/hitMarks.json); detail(r): a few words on what was written ('2 numbers changed').
 */
export async function saveToProject(run, { file = 'the file', detail = null } = {}) {
  try {
    const r = await run();
    const where = Array.isArray(r?.written) && r.written.length ? r.written.join(', ') : file;
    const d = detail ? detail(r) : '';
    return { out: 'saved', r, msg: `Saved to the project: ${where}${d ? ` (${d})` : ''}.` };
  } catch (e) {
    if (noDevServer(e)) return { out: 'kept', msg: `Kept in this browser, not in the project: no dev server writes ${file} here. Run ${DEV_SAVE_HINT} and press 💾 again, or ⇩ Export the file.` };
    return { out: 'failed', msg: `Not saved: ${e?.message ?? e} (kept in this browser).` };
  }
}

/** ⇩ Export: the file handed over (the save dialog of a shared page, else a download link). → { out, msg }. */
export async function exportFile(text, name, { save = null, dir = null } = {}) {
  try {
    const S = save ?? (await import('./saveFile.js')).saveFile;
    const r = await S(text, name);
    if (r === 'declined') return { out: 'declined', msg: `${name}: not exported.` };
    return { out: 'exported', msg: `${name} handed over${dir ? `: put it in ${dir}` : ''}.` };
  } catch (e) {
    return { out: 'failed', msg: `${name} not exported: ${e?.message ?? e}` };
  }
}
