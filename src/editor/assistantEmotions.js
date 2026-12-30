/**
 * The assistant's emotion tools (FEAT-375, WP-EMOTE; editor/assistantApi.js mixes them in, editor/assistantTools.js lists
 * EMOTION_TOOLS in its own 'emotions' group): the face's emotions by name (faceLife.json's and those made or tweaked,
 * sim/faceEmotions.js), listed with their pose; a new one made (from another, with its channels set), a built-in one
 * tweaked, or put back. Done when called and kept in this browser, as the editor's ✎ Emotions does (rig/emotionEditor.js);
 * a person's expression, a crowd's and the face test's take it by name at once. WP-EMOTE2: a pose's channels may have a
 * side of their own (browInL, cornerR, …: listEmotions' sides), on the ICT head one side only (a smirk, one brow raised).
 * WP-FACEEDIT (the user's answer 389: one side only "has to be stated specifically to agent or enabled by user, the default
 * is both sides"): defineEmotion edits both sides (its pose's channels, those both sides have) unless the call says
 * side: 'left' | 'right' (his left, his right): then each channel given that has a side (SIDE_KEYS) is set on that side
 * only (<channel>L or R, over the shared one), those without one (jaw, funnel, lookY) both; a side's own key (cornerL, …) is
 * taken only with its side named. save: true writes the emotions into the project's src/files/rules/faceEmotions.json as
 * the editor's 💾 Save to the project does (files/rulesToProject.js, the dev server); else kept in this browser.
 * WP-TONGUESNEEZE (FEAT-457): an emotion listed with once: true when it plays once and goes back (the sneeze); in full its
 * tongue (sticking out the tongue, teasing: out, up, side), its head turn (teasing's tilt) and its keys' count and length.
 */
import { EMOTION_KEYS, EMOTION_RANGES, SIDE_KEYS, SIDE_RANGE, SIDED_KEYS, FACE_HANDLES, emotionName, emotionNames, emotionOf, defineEmotion as define, removeEmotion, isBuiltIn, isEdited, sideKey } from '../sim/faceEmotions.js';
import { saveEmotionsToProject } from '../files/rulesToProject.js';

const str = (description, extra = {}) => ({ type: 'string', description, ...extra });
const obj = (properties = {}, required = [], description) => ({ type: 'object', ...(description ? { description } : {}), properties, required, additionalProperties: false });

export const EMOTION_TOOLS = [
  { name: 'listEmotions', kind: 'read', title: 'Face emotions', description: 'The face’s emotions (built-in, tweaked, new), their pose channels and ranges; one by name in full.', input: obj({ name: str('One emotion.') }) },
  { name: 'defineEmotion', kind: 'view', title: 'Make or tweak an emotion', description: 'A new face emotion (from another [calm]) or a built-in tweaked: pose channels, life, voice; remove: gone, or a built-in back.', input: obj({ name: str('Name.'), from: str('Start from.'), pose: { type: 'object', description: 'Channels (listEmotions).' }, life: { type: 'object', description: 'flare, flush, tears, red, blush 0..1.' }, voice: str('Speech emotion.'), side: str('One side only; default both.', { enum: ['left', 'right'] }), save: { type: 'boolean', description: 'To the project file.' }, remove: { type: 'boolean', description: 'Remove.' } }, ['name']) },
];
export const EMOTION_TOOL_NAMES = EMOTION_TOOLS.map((t) => t.name);

const summary = (n, full = false) => {
  const E = emotionOf(n);
  if (!E) return null;
  return { name: n, builtIn: isBuiltIn(n), edited: isEdited(n), pose: E.pose ?? {}, ...(E.once ? { once: true } : {}), ...(full ? { life: E.life ?? null, shapes: E.shapes ?? {}, voice: E.voice ?? null, tongue: E.tongue ?? null, head: E.head ?? null, ...(E.once ? { onceKeys: E.once.keys.length, dur: E.once.dur ?? E.once.keys.at(-1).t } : {}) } : {}) };
};

export const emotionMethods = {
  listEmotions(a = {}) {
    if (a.name) {
      const s = summary(a.name, true);
      if (!s) throw new Error(`No emotion "${a.name}": ${emotionNames().join(', ')}.`);
      return s;
    }
    return { emotions: emotionNames().map((n) => summary(n)), channels: EMOTION_RANGES, sides: { channels: SIDE_KEYS, keys: '<channel>L his left, <channel>R his right, added on that side only', range: SIDE_RANGE }, handles: FACE_HANDLES.map((H) => H.id) };
  },
  defineEmotion(a = {}) {
    const name = emotionName(a.name);
    if (!name) throw new Error('name: a letter, then letters and digits.');
    if (a.side != null && a.side !== 'left' && a.side !== 'right') throw new Error("side: 'left' or 'right' (his), or none for both sides.");
    if (a.remove) return saved(a, { name, removed: removeEmotion(name), now: summary(name) });
    const base = emotionOf(name) ?? emotionOf(a.from ?? 'calm');
    if (!base) throw new Error(`from: one of ${emotionNames().join(', ')}.`);
    const pose = { ...(base.pose ?? {}) };
    const s = a.side === 'left' ? 1 : a.side === 'right' ? -1 : 0, own = s > 0 ? 'L' : 'R';
    const bothSides = [];
    for (const [k, v] of Object.entries(a.pose ?? {})) {
      if (!EMOTION_KEYS.includes(k) && !SIDED_KEYS.includes(k)) throw new Error(`pose: channels are ${EMOTION_KEYS.join(', ')} (and one side's own: ${SIDED_KEYS.join(', ')}).`);
      if (!Number.isFinite(+v)) throw new Error(`pose.${k}: a number.`);
      // (WP-FACEEDIT: one side only when the call says so)
      if (SIDED_KEYS.includes(k) && (!s || !k.endsWith(own))) throw new Error(`pose.${k}: one side's own, only with side: '${k.endsWith('L') ? 'left' : 'right'}' (both sides by default).`);
      const key = (s && sideKey(k, s)) || k;
      if (s && key === k && !SIDED_KEYS.includes(k)) bothSides.push(k);
      pose[key] = +v;
    }
    const { about, ...rest } = JSON.parse(JSON.stringify(base));
    define(name, { ...rest, pose, ...(a.life ? { life: { ...(base.life ?? {}), ...a.life } } : {}), ...(a.voice ? { voice: a.voice } : {}) });
    return saved(a, { ...summary(name, true), side: a.side ?? 'both', ...(bothSides.length ? { bothSides } : {}) });
  },
};

/**
 * (WP-FACEEDIT) The answer: with save, a promise of it once written into the project's file (the dev server: { saved }), or
 * kept in this browser when it cannot be ({ kept, notSaved }); without, at once (kept in this browser).
 */
function saved(a, out) {
  if (!a.save) return { ...out, kept: 'this browser (save: true, or the editor’s ✎ Emotions 💾 Save to the project, writes src/files/rules/faceEmotions.json)' };
  return saveEmotionsToProject().then((r) => ({ ...out, saved: r.written }), (e) => ({ ...out, kept: 'this browser', notSaved: String(e?.message ?? e) }));
}
