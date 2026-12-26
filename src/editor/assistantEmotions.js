/**
 * The assistant's emotion tools (FEAT-375, WP-EMOTE; editor/assistantApi.js mixes them in, editor/assistantTools.js lists
 * EMOTION_TOOLS in its own 'emotions' group): the face's emotions by name (faceLife.json's and those made or tweaked,
 * sim/faceEmotions.js), listed with their pose; a new one made (from another, with its channels set), a built-in one
 * tweaked, or put back. Done when called and kept in this browser, as the editor's ✎ Emotions does (rig/emotionEditor.js);
 * a person's expression, a crowd's and the face test's take it by name at once. WP-EMOTE2: a pose's channels may have a
 * side of their own (browInL, cornerR, …: listEmotions' sides), on the ICT head one side only (a smirk, one brow raised).
 */
import { EMOTION_KEYS, EMOTION_RANGES, SIDE_KEYS, SIDE_RANGE, SIDED_KEYS, FACE_HANDLES, emotionName, emotionNames, emotionOf, defineEmotion as define, removeEmotion, isBuiltIn, isEdited } from '../sim/faceEmotions.js';

const str = (description, extra = {}) => ({ type: 'string', description, ...extra });
const obj = (properties = {}, required = [], description) => ({ type: 'object', ...(description ? { description } : {}), properties, required, additionalProperties: false });

export const EMOTION_TOOLS = [
  { name: 'listEmotions', kind: 'read', title: 'Face emotions', description: 'The face’s emotions (built-in, tweaked, new), their pose channels and ranges; one by name in full.', input: obj({ name: str('One emotion.') }) },
  { name: 'defineEmotion', kind: 'view', title: 'Make or tweak an emotion', description: 'A new face emotion (from another [calm]) or a built-in tweaked: pose channels, life, voice; remove: gone, or a built-in back.', input: obj({ name: str('Name.'), from: str('Start from.'), pose: { type: 'object', description: 'Channels (listEmotions).' }, life: { type: 'object', description: 'flare, flush, tears, red, blush 0..1.' }, voice: str('Speech emotion.'), remove: { type: 'boolean', description: 'Remove.' } }, ['name']) },
];
export const EMOTION_TOOL_NAMES = EMOTION_TOOLS.map((t) => t.name);

const summary = (n, full = false) => {
  const E = emotionOf(n);
  if (!E) return null;
  return { name: n, builtIn: isBuiltIn(n), edited: isEdited(n), pose: E.pose ?? {}, ...(full ? { life: E.life ?? null, shapes: E.shapes ?? {}, voice: E.voice ?? null } : {}) };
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
    if (a.remove) return { name, removed: removeEmotion(name), now: summary(name) };
    const base = emotionOf(name) ?? emotionOf(a.from ?? 'calm');
    if (!base) throw new Error(`from: one of ${emotionNames().join(', ')}.`);
    const pose = { ...(base.pose ?? {}) };
    for (const [k, v] of Object.entries(a.pose ?? {})) {
      if (!EMOTION_KEYS.includes(k) && !SIDED_KEYS.includes(k)) throw new Error(`pose: channels are ${EMOTION_KEYS.join(', ')} (and one side's own: ${SIDED_KEYS.join(', ')}).`);
      if (!Number.isFinite(+v)) throw new Error(`pose.${k}: a number.`);
      pose[k] = +v;
    }
    const { about, ...rest } = JSON.parse(JSON.stringify(base));
    define(name, { ...rest, pose, ...(a.life ? { life: { ...(base.life ?? {}), ...a.life } } : {}), ...(a.voice ? { voice: a.voice } : {}) });
    return { ...summary(name, true), kept: 'this browser (the editor’s ✎ Emotions ⇩ Export writes src/files/rules/faceEmotions.json)' };
  },
};
