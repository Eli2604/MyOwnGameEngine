/**
 * The assistant's reading and setting of a rig file's numbers (FEAT-247 (3): `sail.gustPeak` and any rig number,
 * adjustable in the Rig's workbench › Tuning and by the assistant): getRigTuning / setRigTuning, on the same store the
 * workbench edits (rig/rigEvents.js, by its item id: what it keeps is saved with the rig, its file on 💾), live at once
 * (rig/rigTuning.js retune: the drivers' tables set again).
 *
 *   rigTuningMethods.getRigTuning({ rig, group, query })   the item's tuning rows (as edited, else its file's)
 *   rigTuningPlans.setRigTuning({ rig, key, value | values, reset, save }, T)   one or more values set (within their ranges);
 *                                         save: true (WP-SAVEUNIFORM) its rig file written into the project as the Rig's 💾
 *                                         Save to the project does (kept in this browser, the dev server; none: said so)
 *
 * A rig is named by its workbench item id ('frigate'), by 'file#rig', or by its file ('frigate': its first rig);
 * none: the workbench's item.
 */
import { rigFileOfItem, rigRef, ITEM_RIG_FILES, rigFile, withRigEdits, keepRigFile, rigFileText } from './rigFiles.js';
import { tuningTable, tuningRows, setTuningValue, retune } from './rigTuning.js';
import { loadRigEvents } from './rigEvents.js';

/** The library the plan edits (editor/assistantApi.js LIBRARY_TOOLS). */
export const RIG_TUNING_LIBRARY = { setRigTuning: 'rigEvents' };

/** { key (the workbench's item id, its store's key), file, id (the rig in the file), rig } or null. */
export function tuningTarget(rig) {
  const name = String(rig ?? globalThis.__rigWorkbenchPanel?.id ?? '').trim();
  if (!name) return null;
  const F = name.includes('#') ? null : rigFileOfItem(name);
  if (F) return { key: name, file: F.file, id: F.id, rig: F.rig };
  const R = rigRef(name);
  if (!R?.file) return null;
  const item = Object.entries(ITEM_RIG_FILES).find(([, [f, i]]) => f === R.file && i === R.id)?.[0];
  return { key: item ?? `${R.file}#${R.id}`, file: R.file, id: R.id, rig: R.rig };
}
const need = (rig) => {
  const t = tuningTarget(rig);
  if (!t) throw new Error(`No rig “${rig ?? ''}”: a Rig item id (frigate, stsCrane…), "file#rig" or a rig file's name (public/examples/rigs/).`);
  return t;
};
/** Its table: as edited in the store, else its file's. */
const tableOf = (t, lib) => (lib?.[t.key]?.tuning ? tuningTable({ tuning: lib[t.key].tuning }) : tuningTable(t.rig));

export const rigTuningMethods = {
  getRigTuning({ rig, group, query } = {}) {
    const t = need(rig);
    const lib = this?.lib ?? loadRigEvents(this?.o?.storage ?? globalThis.localStorage);
    const T = tableOf(t, lib);
    const q = String(query ?? '').toLowerCase();
    const rows = tuningRows(T)
      .filter((r) => !group || r.key.startsWith(`${group}.`))
      .filter((r) => !q || r.key.toLowerCase().includes(q) || (r.note ?? '').toLowerCase().includes(q));
    return { rig: t.key, file: `${t.file}#${t.id}`, edited: !!lib?.[t.key]?.tuning, count: rows.length, rows: rows.map(({ number, ...r }) => r) };
  },
};

export const rigTuningPlans = {
  setRigTuning(a, T) {
    const t = need(a.rig);
    const pairs = a.values && typeof a.values === 'object' ? Object.entries(a.values) : a.key != null ? [[a.key, a.value]] : [];
    if (!a.reset && !pairs.length) throw new Error('key and value (getRigTuning lists them), values { key: value }, or reset: true.');
    const cur = T.lib[t.key] ?? {};
    let table;
    if (a.reset) {
      const { tuning, ...rest } = cur;
      T.lib[t.key] = rest;
      table = tuningTable(t.rig);
    } else {
      table = tableOf(t, T.lib);
      for (const [k, v] of pairs) table = setTuningValue(table, k, v);
      T.lib[t.key] = { ...cur, tuning: table };
    }
    const said = a.reset ? 'its file’s values again' : pairs.map(([k]) => `${k} = ${JSON.stringify(table[k].value)}${table[k].unit ? ` ${table[k].unit}` : ''}`).join(', ');
    const result = { rig: t.key, values: Object.fromEntries((a.reset ? Object.keys(table) : pairs.map(([k]) => k)).map((k) => [k, table[k].value])) };
    const storage = this?.o?.storage;
    return {
      summary: `Rig “${t.key}” tuning: ${said} (live; ${a.save ? 'its rig file to the project: saved, or notSaved and kept in this browser' : 'save: true, or the Rig’s 💾 Save to the project, writes its rig file'}).`,
      result,
      // (live at once: the workbench's copy of the store and the drivers' tables; WP-SAVEUNIFORM save: its rig file kept in
      // this browser and written into public/examples/rigs/ through the dev server, as the Rig's 💾 does)
      afterApply: async () => {
        if (a.save && T.live !== false) {
          const { saveRigFileToProject } = await import('../files/rulesToProject.js');
          const tun = T.lib[t.key]?.tuning;
          const file = tun ? withRigEdits(rigFile(t.file), { [t.id]: { tuning: tun } }) : rigFile(t.file);
          keepRigFile(t.file, file, storage ?? undefined);
          Object.assign(result, await saveRigFileToProject(t.file, rigFileText(file)).then((r) => ({ saved: r.written }), (e) => ({ kept: 'this browser', notSaved: String(e?.message ?? e) })));
        }
        const W = globalThis.__rigWorkbenchPanel;
        if (W?.rigs) {
          W.rigs[t.key] = T.lib[t.key];
          if (W.id === t.key && W.retuneLive) W.retuneLive(table);
          else retune(`${t.file}#${t.id}`, table);
          W.render?.();
        } else retune(`${t.file}#${t.id}`, table);
      },
    };
  },
};
