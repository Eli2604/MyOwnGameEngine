/**
 * A person's looks saved into an agent of the Rig's library (WP-FACEEDIT, FEAT-374, the user's answer 384/387: "make
 * uniform"): the one place a person's own edits are kept, as the Rig keeps them. The Rig's Groom tab (rig/groomPanel.js,
 * its 🧵 Strands) and Face tab save his groom (its strand edits, groom.guides) and his face (looks.face: the face's points
 * moved) into the agent edited, the library in this browser (ai/agents.js loadLibrary, putAgent, saveLibrary: the Agent
 * tab's autosave); human.html's 🧵 Strands and ✎ Emotions' Move points save into an agent of that library the same way
 * (rig/strandEditTab.js mountStrandPanel: 💾 Save to agent, 📂 From agent, &agent=<name>), so an edit made on either page
 * is read back on the other, and travels with the agent (its file, File › Save, editor/libraryFiles.js).
 *
 * No DOM, no three.js.
 *
 *   humanAgentNames(storage?)               → the library's people (humans) by name, as the Rig's picker lists them
 *   agentLooksOf(name, storage?)            → that agent's looks (a copy), or null (no such agent)
 *   saveLooksToAgent(name, patch, o?)       → { name, created, looks }: patch's keys put over his looks (undefined: taken
 *                                             away), the agent written to the library; o.create (default true) a new human
 *                                             of that name made (the blank person, ai/agents.js newAgent) when there is none;
 *                                             o.storage (default localStorage)
 *   agentSpeechOf(name, storage?)           → (WP-LIPSYNC2) his speech kept with him (agent.speech, a copy), or null
 *   saveSpeechToAgent(name, speech, o?)     → { name, created, speech }: his speech (audio/speechTake.js normalizeAgentSpeech:
 *                                             its sound as audio[sound], its words, mouth keys, emotion track) kept with him;
 *                                             null takes it away; o as saveLooksToAgent's
 */
import { ensureLibrary, loadLibrary, saveLibrary, putAgent, newAgent } from './agents.js';
import { normalizeAgentSpeech } from '../audio/speechTake.js';

const clone = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));
const store = (s) => s ?? globalThis.localStorage;

/** The library's people (humans) by name. */
export function humanAgentNames(storage) {
  return ensureLibrary(store(storage))
    .filter((a) => a.kind === 'human')
    .map((a) => a.name);
}

/** That agent's looks (a copy), or null. */
export function agentLooksOf(name, storage) {
  const a = loadLibrary(store(storage)).find((q) => q.name === name);
  return a ? clone(a.looks ?? {}) : null;
}

/** The patch put over the agent's looks and the agent written to the library. → { name, created, looks }. */
export function saveLooksToAgent(name0, patch = {}, { storage, create = true } = {}) {
  const S = store(storage);
  const name = String(name0 ?? '').trim().slice(0, 36);
  if (!name) throw new Error('An agent\'s name to save into.');
  const lib = loadLibrary(S);
  let a = lib.find((q) => q.name === name);
  let created = false;
  if (!a) {
    if (!create) throw new Error(`No agent "${name}" in the library.`);
    a = newAgent(lib, { name, kind: 'human' });
    created = true;
  }
  if (a.kind !== 'human') throw new Error(`${name} is not a person (${a.kind}).`);
  const looks = { ...(a.looks ?? {}) };
  for (const [k, v] of Object.entries(patch)) {
    if (v === undefined || v === null) delete looks[k];
    else looks[k] = clone(v);
  }
  putAgent(lib, { ...a, looks });
  if (!saveLibrary(lib, S)) throw new Error('This browser would not keep the library (storage off or full).');
  return { name: a.name, created, looks: agentLooksOf(a.name, S) };
}

/** (WP-LIPSYNC2) His speech kept with him (a copy), or null (none, or no such agent). */
export function agentSpeechOf(name, storage) {
  const a = loadLibrary(store(storage)).find((q) => q.name === name);
  return a?.speech ? clone(a.speech) : null;
}

/**
 * (WP-LIPSYNC2) His speech kept with him: the take (its sound as audio[sound], a data URL; its words, mouth keys, emotion
 * track) written into the agent of the library (a new person of that name made when o.create); null: taken away.
 * → { name, created, speech }.
 */
export function saveSpeechToAgent(name0, speech, { storage, create = true } = {}) {
  const S = store(storage);
  const name = String(name0 ?? '').trim().slice(0, 36);
  if (!name) throw new Error('An agent\'s name to save into.');
  const take = speech == null ? null : normalizeAgentSpeech(speech);
  if (speech != null && !take) throw new Error('No mouth keys in this speech (or its sound is too large to keep with a person).');
  if (take && speech.audio && !take.audio) throw new Error('Its sound is too large to keep with a person in this browser.');
  const lib = loadLibrary(S);
  let a = lib.find((q) => q.name === name);
  let created = false;
  if (!a) {
    if (!create) throw new Error(`No agent "${name}" in the library.`);
    a = newAgent(lib, { name, kind: 'human' });
    created = true;
  }
  if (a.kind !== 'human') throw new Error(`${name} is not a person (${a.kind}).`);
  const { speech: _old, ...rest } = a;
  putAgent(lib, take ? { ...rest, speech: take } : rest);
  if (!saveLibrary(lib, S)) throw new Error('This browser would not keep the library (storage off or full: a long recording may not fit).');
  return { name: a.name, created, speech: agentSpeechOf(a.name, S) };
}
