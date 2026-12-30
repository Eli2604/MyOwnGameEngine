/**
 * The Rig's rig file in its sub navigation's 📁 Import/Export (FEAT-381; FEAT-314 had it in the 🦴 Rig ▾ picker), where
 * 📦 Objects keeps its Import/Export: the rig file of the item on the stage (rig/rigFiles.js: public/examples/rigs/<name>.rig.json)
 * loaded, saved, exported, imported and reverted there (rig/rigWorkbenchPanel.js's io section), no longer as buttons
 * inside the workbench's Animations.
 *
 *   rigFileActions(P, { pick })  → { title, file, items: [{ id, label, title, run() }] }
 *       P      the workbench panel (rig/rigWorkbenchPanel.js: fileOf, loadFromFile, saveToFile, importRigFile, revertRigFile)
 *       pick   () → Promise<{ name, text } | null>: a .rig.json chosen (the page's file picker by default)
 *
 * WP-SAVEUNIFORM (one way to save everywhere): Save keeps it in this browser and writes it into the project through the
 * dev server (ui/projectSave.js; none: said so); Export hands it over; nothing downloaded by itself.
 * An item without a rig file: only Import (its rig made a file of its own: kept in this browser under its id).
 */
import { RIG_FILE_EXT, keptRigFile } from './rigFiles.js';
import { SAVE_LABEL, EXPORT_LABEL, saveTitle, exportTitle } from '../ui/projectSave.js';

/** The page's file picker: one .rig.json, its text. */
export function pickRigFile() {
  if (typeof document === 'undefined') return Promise.resolve(null);
  return new Promise((done) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = `${RIG_FILE_EXT},.json,application/json`;
    input.onchange = async () => {
      const f = input.files?.[0];
      done(f ? { name: f.name, text: await f.text() } : null);
    };
    input.click();
  });
}

export function rigFileActions(P, { pick = pickRigFile } = {}) {
  const F = P?.fileOf?.() ?? null;
  const name = F ? `${F.file}${RIG_FILE_EXT}` : null;
  const items = [];
  if (F) {
    items.push(
      { id: 'load', label: `📂 Load ${name}`, title: `Its animations, events, zones, joints and numbers from ${name} (${F.id})`, run: () => P.loadFromFile() },
      { id: 'save', label: `${SAVE_LABEL} (${name})`, title: `The changes made here into the rig file: kept in this browser (played from the next load), ${saveTitle(`public/examples/rigs/${name}`)}`, run: () => P.saveToFile({ project: true }) },
      { id: 'export', label: `${EXPORT_LABEL} ${name}…`, title: exportTitle(name, 'public/examples/rigs/'), run: () => P.saveToFile({ download: true }) },
    );
  }
  items.push({
    id: 'import',
    label: 'Import rig file…',
    title: F ? `A ${RIG_FILE_EXT} in place of ${name} (kept in this browser), its rig loaded` : `A ${RIG_FILE_EXT} for this item (kept in this browser), its rig loaded`,
    run: async () => {
      const f = await pick();
      return f ? P.importRigFile(f.text, f.name) : null;
    },
  });
  if (F && keptRigFile(F.file, P.storage ?? undefined)) items.push({ id: 'revert', label: `↺ The built-in ${name}`, title: 'Your copy in this browser forgotten: the repo’s file again', run: () => P.revertRigFile() });
  return { title: 'File · Rig file', file: name, items };
}
