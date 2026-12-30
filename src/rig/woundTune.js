/**
 * The Rig's ▸ Wounds (WP-WOUNDTUNE, FEAT-273; the user's answer 531, 2026-12-30: "can we adjust in the editor and via
 * agent?"): the hit marks' numbers (src/files/rules/hitMarks.json, sim/hitMarks.js) set live under Test physics › 💥 Hit
 * on a person, as the workbench's Tuning sets a rig file's: per weapon (or the Rig's force as one: a bullet the rifle)
 * its type's hole on the skin, its length, the hole and tear in the cloth, a bruise's radius, the blood put there (how
 * much, how wide) and the weapon's own size; the blood's colour (a colour picker) and how much more and wider it soaks
 * into cloth. A change plays at once: the next Hit it, and the marks already on him take their new sizes
 * (operator/hitMarksFig.js); the blood already painted stays. Kept in this browser (sim/hitMarks.js saveHitMarkEdits,
 * read when a page opens); 💾 Save to the project writes them into src/files/rules/hitMarks.json through the dev server
 * (WP-WOUNDSAVE, the user's "make uniform": files/rulesToProject.js saveWoundsToProject, POST /__dev/rules, as the
 * emotions' and the factions' are saved), the browser's edits then marked written; with no dev server (a built game,
 * npm run serve without --dev-save) it says so and they stay in this browser (WP-SAVEUNIFORM: one way everywhere,
 * ui/projectSave.js; no automatic download); ⇩ Export hands the file over, always there. ↺ the file's values. The assistant's tuneHitMarks (editor/assistantWounds.js) sets the same numbers (save: true writes them
 * the same way) and redraws this block (globalThis.__woundTune).
 *
 *   WOUND_TUNE                            the block's state: { weapon, open, status }
 *   woundRows(weapon)                     the weapon's rows: [{ path, label, unit, shown, file, min, max, step, edited }]
 *   paintRows()                           the blood's: cloth, spread (the colour: bloodColour())
 *   woundSummary(weapon)                  its mark at a full blow, in words (mm)
 *   setWound(path, shown, o)              a row's value as shown (mm, ×) set, kept → the value in the file's units
 *   setBloodColour(hex, o) / resetWounds(o) / saveWoundsFile(o) / exportWoundsFile(o)
 *   saveWoundsFile(o)                     💾: into the project (o.saveRules, tests') → 'saved' | 'kept' (no dev server:
 *                                         said so, kept in this browser) | 'failed' (the server refused); never a download
 *   exportWoundsFile(o)                   ⇩ Export: hitMarks.json handed over (o.save: ui/saveFile.js's) → 'exported' |
 *                                         'declined' | 'failed'
 *   woundTuneBlock(o)                     the block (o: { force, storage, saveRules, save, rerender, onChange })
 */
import { el } from '../ui/dom.js';
import { saveWoundsToProject } from '../files/rulesToProject.js';
import { SAVE_LABEL, EXPORT_LABEL, saveTitle, exportTitle, saveToProject, exportFile } from '../ui/projectSave.js';
import { HIT_MARKS, markOf, forceK, hitMarkFields, setHitMarkValue, resetHitMarks, saveHitMarkEdits, hitMarkEdits, hitMarksFileText, colourHex, bloodColour } from '../sim/hitMarks.js';

export const WOUND_WEAPONS = Object.keys(HIT_MARKS.weapons);
const TYPE_LABEL = { cut: 'a cut', stab: 'a stab', puncture: 'a puncture', bruise: 'a bruise' };
export const WOUND_TUNE = { weapon: null, open: false, status: '' };

const weaponOf = (w) => {
  const k = w === 'bullet' ? 'rifle' : w;
  return HIT_MARKS.weapons[k] ? k : HIT_MARKS.weapons[HIT_MARKS.rig[w]] ? HIT_MARKS.rig[w] : 'rifle';
};
const round = (x) => Math.round(x * 1000) / 1000;
const rowOf = (f) => ({ path: f.path, label: f.label, unit: f.unit, shown: round(f.value * (f.scale ?? 1)), file: round(f.file * (f.scale ?? 1)), min: round((f.min ?? 0) * (f.scale ?? 1)), max: round((f.max ?? 1) * (f.scale ?? 1)), step: f.step ?? 'any', edited: f.value !== f.file });

/** The weapon's rows: its type's fields (shared by every weapon of that type), then its own size. */
export function woundRows(weapon) {
  const w = weaponOf(weapon), type = HIT_MARKS.weapons[w];
  const F = hitMarkFields();
  return [...F.filter((f) => f.path.startsWith(`${type}.`)), F.find((f) => f.path === `size.${w}`)].filter(Boolean).map(rowOf);
}
/** The blood's own rows: on cloth, how much more and how much wider. */
export const paintRows = () => hitMarkFields().filter((f) => f.path === 'paint.cloth' || f.path === 'paint.spread').map(rowOf);

/** Its mark at a full blow (the damage factor 1), in words. */
export function woundSummary(weapon) {
  const w = weaponOf(weapon), M = markOf(w);
  if (!M) return '';
  const T = M.T, k = forceK(1) * M.size, mm = (x) => `${Math.round(x * 10000) / 10}`;
  const same = WOUND_WEAPONS.filter((x) => x !== w && HIT_MARKS.weapons[x] === M.type);
  const what = M.type === 'bruise'
    ? `a bruise of ${mm((T.radius ?? 0) * k)} mm radius`
    : `on the skin ${M.type === 'puncture' ? `a hole ${mm((T.width ?? 0) * Math.sqrt(k))} mm` : `${mm((T.len ?? 0) * k)} mm long, ${mm((T.width ?? 0) * Math.sqrt(k))} mm wide`}; in the cloth ${T.hole ? `a hole ${mm(T.hole * k)} mm${T.tear ? `, torn ${mm((T.len ?? 0) * k * T.tear)} mm` : ''}` : 'none'}`;
  return `${w}: ${TYPE_LABEL[M.type]}${same.length ? ` (its numbers shared with ${same.slice(0, 5).join(', ')}${same.length > 5 ? ' …' : ''})` : ''}; at a full blow ${what}.`;
}

function kept(o, what) {
  const ok = saveHitMarkEdits(o.storage);
  const n = Object.keys(hitMarkEdits()).length;
  WOUND_TUNE.status = `${what} (live${ok ? ', kept in this browser' : ''}; 💾 Save to the project writes it into the file${n ? `; ${n} changed` : ''}).`;
  o.onChange?.();
}
/** A row's value as shown (its unit: mm, ×) set, within its range, kept. → the value in the file's units. */
export function setWound(path, shown, o = {}) {
  const f = hitMarkFields().find((x) => x.path === path);
  if (!f) throw new Error(`No wound number “${path}”.`);
  const v = setHitMarkValue(path, +shown / (f.scale ?? 1));
  kept(o, `${f.label} = ${round(v * (f.scale ?? 1))}${f.unit ? ` ${f.unit}` : ''}`);
  return v;
}
/** The blood's colour ('#rrggbb', the picker's) set, kept. → sRGB. */
export function setBloodColour(hex, o = {}) {
  const v = setHitMarkValue('paint.col', hex);
  kept(o, `the blood's colour ${colourHex(v)}`);
  return v;
}
/** The file's values again (the edits kept in this browser dropped). */
export function resetWounds(o = {}) {
  resetHitMarks();
  saveHitMarkEdits(o.storage);
  WOUND_TUNE.status = 'Wounds: the file’s values (src/files/rules/hitMarks.json).';
  o.onChange?.();
}
/**
 * (WP-WOUNDSAVE, WP-SAVEUNIFORM) The numbers as set written into src/files/rules/hitMarks.json through the dev server
 * (o.saveRules: tests'), the browser's edits then marked written; no dev server: said so, kept in this browser (never a
 * download in its place: ⇩ Export does that). → 'saved' | 'kept' | 'failed'.
 */
export async function saveWoundsFile(o = {}) {
  const R = await saveToProject(o.saveRules ?? (() => saveWoundsToProject({ storage: o.storage })), {
    file: 'src/files/rules/hitMarks.json',
    detail: (r) => {
      const n = r?.changed?.length ?? 0;
      return n ? `${n} number${n === 1 ? '' : 's'} changed` : 'the numbers as set';
    },
  });
  WOUND_TUNE.status = R.msg;
  o.rerender?.();
  return R.out;
}
/** (WP-SAVEUNIFORM) ⇩ Export: hitMarks.json as set handed over (o.save: ui/saveFile.js's). → 'exported' | 'declined' | 'failed'. */
export async function exportWoundsFile(o = {}) {
  const R = await exportFile(hitMarksFileText(), 'hitMarks.json', { save: o.save, dir: 'src/files/rules/' });
  WOUND_TUNE.status = R.msg;
  o.rerender?.();
  return R.out;
}

/** The block (Test physics › 💥 Hit on a person): ▸ Wounds folded, open: the weapon's rows, the blood's, ↺ and 💾. */
export function woundTuneBlock(o = {}) {
  WOUND_TUNE.weapon = weaponOf(WOUND_TUNE.weapon ?? HIT_MARKS.rig[o.force] ?? 'rifle');
  const redraw = () => o.rerender?.();
  const oo = { ...o, onChange: () => (o.onChange?.(), redraw()) };
  globalThis.__woundTune = { redraw, state: WOUND_TUNE };
  const B = el('div', { 'data-id': 'wbWounds', style: 'display:grid;gap:4px' });
  B.append(el('button', { 'data-id': 'wbWoundsToggle', class: WOUND_TUNE.open ? 'on' : '', title: 'The hit marks’ numbers: the holes on the skin and in the cloth, a bruise’s size, the blood’s colour and amount (src/files/rules/hitMarks.json), live', onclick: () => ((WOUND_TUNE.open = !WOUND_TUNE.open), redraw()) }, WOUND_TUNE.open ? '▾ Wounds' : '▸ Wounds'));
  if (!WOUND_TUNE.open) return B;
  const w = WOUND_TUNE.weapon;
  const sel = el('select', { 'data-id': 'wbWoundWeapon', title: 'The weapon whose mark is set (its type’s numbers are shared by every weapon of that type; its size is its own)', onchange: (e) => ((WOUND_TUNE.weapon = e.target.value), redraw()) },
    ...WOUND_WEAPONS.map((k) => el('option', { value: k, selected: k === w }, `${k} (${HIT_MARKS.weapons[k]})`)));
  B.append(el('div', { class: 'wbRow' }, el('strong', {}, 'Wounds'), sel,
    el('button', { 'data-id': 'wbWoundsReset', title: 'The file’s values again (src/files/rules/hitMarks.json); the edits kept in this browser dropped', onclick: () => resetWounds(oo) }, '↺ File’s values'),
    el('button', { 'data-id': 'wbWoundsSave', title: saveTitle('src/files/rules/hitMarks.json'), onclick: () => void saveWoundsFile(oo) }, SAVE_LABEL),
    el('button', { 'data-id': 'wbWoundsExport', title: exportTitle('hitMarks.json', 'src/files/rules/'), onclick: () => void exportWoundsFile(oo) }, EXPORT_LABEL)));
  B.append(el('p', { class: 'wbSmall', 'data-id': 'wbWoundSummary' }, woundSummary(w)));
  const row = (r) => el('div', { class: 'wbRow', 'data-wound': r.path },
    el('span', { style: 'width:150px', title: r.path }, r.label),
    el('input', { type: 'number', value: r.shown, step: r.step, min: r.min, max: r.max, title: `${r.path} (the file: ${r.file}${r.unit ? ` ${r.unit}` : ''})`, onchange: (e) => setWound(r.path, e.target.value, oo) }),
    el('span', { class: 'wbSmall' }, `${r.unit}${r.edited ? ` (file ${r.file})` : ''}`));
  B.append(...woundRows(w).map(row));
  const col = bloodColour();
  B.append(el('div', { class: 'wbRow', 'data-wound': 'paint.col' }, el('span', { style: 'width:150px' }, 'blood: colour'),
    el('input', { type: 'color', 'data-id': 'wbBloodColour', value: colourHex(col), title: 'The blood’s colour (fresh; it dries to a darker brown): on his skin, his clothes and the tint further off', onchange: (e) => setBloodColour(e.target.value, oo) }),
    el('span', { class: 'wbSmall' }, colourHex(col))));
  B.append(...paintRows().map(row));
  B.append(el('p', { class: 'wbOut', 'data-id': 'wbWoundsOut' }, WOUND_TUNE.status || 'Live: the next 💥 Hit, and the marks already on him (their sizes; the blood painted stays). Kept in this browser; 💾 Save to the project writes them into hitMarks.json.'));
  return B;
}
