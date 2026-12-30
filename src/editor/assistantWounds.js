/**
 * The assistant's wound tool (WP-WOUNDTUNE, FEAT-273; the user's answer 531: "can we adjust in the editor and via
 * agent?"; editor/assistantApi.js mixes it in, editor/assistantTools.js lists WOUND_TOOLS in the 'tuning' group): read
 * and set the hit marks' numbers (src/files/rules/hitMarks.json, sim/hitMarks.js) the Rig's Test physics › 💥 Hit ›
 * ▸ Wounds sets (rig/woundTune.js): a type's hole on the skin (width), its length, the hole and tear in the cloth, a
 * bruise's radius, the blood put there (blood, bloodR, along), a weapon's size, the blood's colour and how it soaks into
 * cloth. Metres and factors as the file has them. Done when called (as the Rig's own controls are): live at once (the
 * next mark, the marks shown take their sizes), kept in this browser. save: true writes them into the project's
 * src/files/rules/hitMarks.json (WP-WOUNDSAVE: the dev server, files/rulesToProject.js saveWoundsToProject, as the Rig's
 * ▸ Wounds 💾 Save to the project and defineEmotion's save do): { saved }, or kept in this browser with notSaved (no dev server).
 *
 *   tuneHitMarks({ weapon, values: { path: value }, colour, reset, save })   → { weapon, mark, values, set, saved | notSaved }
 */
import { saveWoundsToProject } from '../files/rulesToProject.js';
import { HIT_MARKS, hitMarkFields, setHitMarkValue, resetHitMarks, saveHitMarkEdits, hitMarkEdits, colourHex, bloodColour } from '../sim/hitMarks.js';

const str = (description, extra = {}) => ({ type: 'string', description, ...extra });
const obj = (properties = {}, required = [], description) => ({ type: 'object', ...(description ? { description } : {}), properties, required, additionalProperties: false });

/** The tool table's entries (editor/assistantTools.js TOOLS). */
export const WOUND_TOOLS = [
  { name: 'tuneHitMarks', kind: 'view', title: 'Wound sizes, blood colour', description: 'Read or set the hit marks’ numbers (the Rig’s Test physics › Wounds): per type (cut, stab, puncture, bruise) width (skin hole), len, hole (cloth), tear, radius (bruise), blood, bloodR, along; size.<weapon>; paint.col, paint.cloth, paint.spread. Metres. Live, kept.', input: obj({ weapon: str('Weapon (rifle, knife, fist…) [rifle].'), values: { type: 'object', description: '{ "puncture.hole": 0.008, "size.rifle": 1.2, "rifle.width": 0.005 }' }, colour: str('Blood colour #rrggbb.'), reset: { type: 'boolean', description: 'true: the file’s values.' }, save: { type: 'boolean', description: 'To the project file.' } }) },
];
export const WOUND_TOOL_NAMES = WOUND_TOOLS.map((t) => t.name);

export const woundMethods = {
  async tuneHitMarks(a = {}) {
    const w = a.weapon == null ? 'rifle' : String(a.weapon) === 'bullet' ? 'rifle' : String(a.weapon);
    const type = HIT_MARKS.weapons[w];
    if (!type) throw new Error(`weapon: one of ${Object.keys(HIT_MARKS.weapons).join(', ')}.`);
    const storage = this?.o?.storage ?? globalThis.localStorage;
    const set = [];
    let kept = null;
    try {
      if (a.reset) (resetHitMarks(), set.push('reset'));
      if (a.values && typeof a.values === 'object') {
        for (const [p, v] of Object.entries(a.values)) {
          setHitMarkValue(p, v); // (throws on an unknown path or a bad value: the error names the paths)
          set.push(p);
        }
      }
      if (a.colour != null) (setHitMarkValue('paint.col', a.colour), set.push('paint.col'));
    } finally {
      // (what was set before a bad one kept too, and the Rig's block redrawn)
      if (set.length) (kept = saveHitMarkEdits(storage)), globalThis.__woundTune?.redraw?.();
    }
    // (WP-WOUNDSAVE) into src/files/rules/hitMarks.json (the dev server); none: kept in this browser, said so
    let save = null;
    if (a.save) {
      save = await saveWoundsToProject({ storage }).then((r) => ({ saved: r.written }), (e) => ({ kept: 'this browser', notSaved: String(e?.message ?? e) }));
      globalThis.__woundTune?.redraw?.();
    }
    const F = hitMarkFields();
    const mine = F.filter((f) => f.path.startsWith(`${type}.`) || f.path === `size.${w}` || f.path.startsWith('paint.'));
    return {
      weapon: w, mark: type,
      values: Object.fromEntries(mine.map((f) => [f.path, f.field === 'col' ? colourHex(f.value) : f.value])),
      ...(set.length ? { set, kept: !!kept, note: 'Live (the next mark; the marks shown take their sizes). save: true writes src/files/rules/hitMarks.json.' } : {}),
      ...(save ?? {}),
      edited: Object.keys(hitMarkEdits()),
      blood: colourHex(bloodColour()),
    };
  },
};
