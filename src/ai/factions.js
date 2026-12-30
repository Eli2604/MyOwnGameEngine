/**
 * The factions (FEAT-243): one shared file, src/files/rules/factions.json, for every side that can be at war: the
 * nations ships sail under (their names, adjectives, flags: ai/nations.js reads them) and the armies' sides (blue,
 * red, green: ai/sides.js hostile), and how each two stand to each other. The strategy map (FEAT-237) reads it too.
 *
 *   FACTIONS[id]            { name, adjective, kind: 'nation' | 'side', hostile?, ensign?, pennant?, colour?, note }
 *   FACTION_IDS             their ids, in the file's order
 *   FLAG_COLOURS, FLAG_PATTERNS   the flags' colours and patterns (src/ai/flagPaint.js)
 *   RELATIONS               'allied' | 'neutral' | 'hostile'
 *   relationOf(a, b)        how a stands to b: 'self' (the same), then a hostile faction's (pirates: hostile to all),
 *                           then one set while the game runs (setRelation), then the file's pairs, then its default.
 *                           Unknown ids (a dragon's 'beast', the range's 'target') take the default
 *   setRelation(a, b, is, w?)   a relation set while the game runs (a story's or a rule's action { relation: { a, b, is } });
 *                           with a world, a 'relation' event in it. → the relation, or null when it is not one
 *   relationAction(w, r)    the action's host (story/runner.js doAction)
 *   resetRelations()        back to the file's
 *   setFaction(id, patch)   a faction edited (live: ai/nations.js reads the same objects)
 *   removeFaction(id)       a faction taken out (with its pairs)
 *   setPair(a, b, is)       the file's relation of a pair (the Story's Factions pane, the assistant's setFactions; is
 *                           null: the pair taken out, the default again). Not a live one: the start of every game
 *   filePairs()             the file's pairs as [{ a, b, is, note? }]
 *   factionsData()          the factions as their file (format fireSim.factions): what the Story's pane saves and exports
 *   applyFactionsData(d)    a file's data in place of the factions there (the same objects: their readers see it)
 *   loadFactions(storage)   the edits kept in the browser (the Story's Factions pane) put in place; → the data
 *   saveFactions(d, storage)   kept and put in place; resetFactions(storage): the file's again (FEAT-268)
 *   FACTIONS_KEY            the browser's key
 *   factionsToSave() / factionsSaved(parts, o)   (WP-WOUNDSAVE) the file's edited keys ({ factions, relations }: the
 *                           Story's Factions pane 💾 Save to the project, files/rulesToProject.js saveFactionsToProject),
 *                           and the file marked as written with them (the browser's copy dropped: nothing more kept)
 *
 * Pure: no three.js, no DOM.
 */
import FILE from '../files/rules/factions.json' with { type: 'json' };

const isPlain = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const clone = (v) => JSON.parse(JSON.stringify(v));

export const RELATIONS = ['allied', 'neutral', 'hostile'];
export const FACTIONS = clone(FILE.factions ?? {});
export const FACTION_IDS = Object.keys(FACTIONS);
export const FLAG_COLOURS = clone(FILE.colours ?? {});
export const FLAG_PATTERNS = clone(FILE.patterns ?? {});

let DEFAULT = RELATIONS.includes(FILE.relations?.default) ? FILE.relations.default : 'hostile';
const pairKey = (a, b) => (a < b ? `${a}|${b}` : `${b}|${a}`);
/** The file's pairs (the start of every game): key → { a, b, is, note? }. */
const PAIRS = new Map();
const readPairs = (list) => {
  PAIRS.clear();
  for (const p of list ?? []) if (isPlain(p) && RELATIONS.includes(p.is) && p.a != null && p.b != null && p.a !== p.b) PAIRS.set(pairKey(String(p.a), String(p.b)), { a: String(p.a), b: String(p.b), is: p.is, ...(p.note ? { note: String(p.note) } : {}) });
};
readPairs(FILE.relations?.pairs);
/** Set while the game runs (a story, a rule): over the file's pairs. */
const LIVE = new Map();

/** How a stands to b ('self', 'allied', 'neutral', 'hostile'). */
export function relationOf(a, b) {
  if (a === b) return 'self';
  if (FACTIONS[a]?.hostile || FACTIONS[b]?.hostile) return 'hostile';
  const k = pairKey(String(a), String(b));
  return LIVE.get(k) ?? PAIRS.get(k)?.is ?? DEFAULT;
}
export const atWar = (a, b) => relationOf(a, b) === 'hostile';

/** A relation set while the game runs. → the relation, or null when it is not one. */
export function setRelation(a, b, is, w = null) {
  if (!RELATIONS.includes(is) || a == null || b == null || a === b) return null;
  LIVE.set(pairKey(String(a), String(b)), is);
  if (w) {
    (w.relations ??= {})[pairKey(String(a), String(b))] = is;
    const N = (id) => FACTIONS[id]?.name ?? id;
    (w.events ??= []).push({ type: 'relation', a, b, is, time: w.time ?? 0, name: `${N(a)} and ${N(b)}: ${is}` });
  }
  return is;
}
/** A story's or a rule's action { relation: { a, b, is } } (or [ … ] of them). → how many set. */
export function relationAction(w, r) {
  let n = 0;
  for (const R of Array.isArray(r) ? r : [r]) if (isPlain(R) && setRelation(R.a, R.b, R.is, w)) n++;
  return n;
}
/** The relations the game set dropped: the file's again. */
export function resetRelations() {
  LIVE.clear();
}
/** A faction edited (its name, flag, hostile …): the same object, so its readers see it at once. */
export function setFaction(id, patch) {
  if (!isPlain(patch)) return null;
  if (!FACTIONS[id]) {
    FACTIONS[id] = {};
    FACTION_IDS.push(id);
  }
  return Object.assign(FACTIONS[id], clone(patch));
}

/** A faction taken out (and its pairs; a live relation of it too). → whether it was there. */
export function removeFaction(id) {
  if (!FACTIONS[id]) return false;
  delete FACTIONS[id];
  const i = FACTION_IDS.indexOf(id);
  if (i >= 0) FACTION_IDS.splice(i, 1);
  for (const M of [PAIRS, LIVE]) for (const k of [...M.keys()]) if (k.split('|').includes(id)) M.delete(k);
  return true;
}
/** The file's relation of a pair (is null: taken out, the default again). → the relation, or null. */
export function setPair(a, b, is, note) {
  if (a == null || b == null || a === b) return null;
  const k = pairKey(String(a), String(b));
  if (is == null) return PAIRS.delete(k), null;
  if (!RELATIONS.includes(is)) return null;
  const was = PAIRS.get(k);
  PAIRS.set(k, { a: String(a), b: String(b), is, ...((note ?? was?.note) ? { note: String(note ?? was.note) } : {}) });
  return is;
}
/** The file's pairs: [{ a, b, is, note? }]. */
export const filePairs = () => [...PAIRS.values()].map((p) => ({ ...p }));
/** The relation two factions start every game with (the file's pair, else its default). */
export const fileRelationOf = (a, b) => (a === b ? 'self' : FACTIONS[a]?.hostile || FACTIONS[b]?.hostile ? 'hostile' : PAIRS.get(pairKey(String(a), String(b)))?.is ?? DEFAULT);

/** The factions as their file (format fireSim.factions). */
export function factionsData() {
  return {
    format: FILE.format ?? 'fireSim.factions',
    version: FILE.version ?? 1,
    note: FILE.note,
    colours: clone(FLAG_COLOURS),
    colourNote: FILE.colourNote,
    patterns: clone(FLAG_PATTERNS),
    patternNote: FILE.patternNote,
    factions: Object.fromEntries(FACTION_IDS.map((id) => [id, clone(FACTIONS[id])])),
    relations: { default: DEFAULT, note: FILE.relations?.note, pairs: filePairs() },
  };
}
/** A file's data in place of the factions there (the same objects, so their readers see it). → the data. */
export function applyFactionsData(d) {
  if (!isPlain(d) || !isPlain(d.factions)) return null;
  for (const id of Object.keys(FACTIONS)) if (!d.factions[id]) delete FACTIONS[id];
  for (const [id, F] of Object.entries(d.factions)) {
    if (!isPlain(F)) continue;
    const T = FACTIONS[id] ?? {};
    for (const k of Object.keys(T)) delete T[k];
    FACTIONS[id] = Object.assign(T, clone(F));
  }
  FACTION_IDS.splice(0, FACTION_IDS.length, ...Object.keys(d.factions).filter((id) => FACTIONS[id]));
  if (isPlain(d.colours)) Object.assign(FLAG_COLOURS, clone(d.colours));
  if (isPlain(d.patterns)) Object.assign(FLAG_PATTERNS, clone(d.patterns));
  if (RELATIONS.includes(d.relations?.default)) DEFAULT = d.relations.default;
  readPairs(d.relations?.pairs);
  return d;
}

/** The browser's key for the factions edited in the Story's Factions pane. */
export const FACTIONS_KEY = 'fireSim.factions';
const store = (s) => s ?? globalThis.localStorage ?? null;
/** The edits kept in the browser put in place (none: the file's). → the factions' data. */
export function loadFactions(storage) {
  try {
    const t = store(storage)?.getItem(FACTIONS_KEY);
    if (t) applyFactionsData(JSON.parse(t));
  } catch {
    /* (a broken copy: the file's) */
  }
  return factionsData();
}
/** The factions' data kept in the browser and put in place. */
export function saveFactions(d, storage) {
  applyFactionsData(d);
  try {
    store(storage)?.setItem(FACTIONS_KEY, JSON.stringify(factionsData()));
  } catch {
    /* (no storage) */
  }
  return factionsData();
}
/** The browser's edits dropped: the file's factions again. */
export function resetFactions(storage) {
  try {
    store(storage)?.removeItem(FACTIONS_KEY);
  } catch {
    /* (no storage) */
  }
  for (const id of Object.keys(FACTIONS)) if (!FILE.factions?.[id]) delete FACTIONS[id];
  return applyFactionsData(clone(FILE)) && factionsData();
}
/** (WP-WOUNDSAVE) The keys the Story's Factions pane edits, as they are now: what is written into src/files/rules/factions.json. */
export function factionsToSave() {
  const d = factionsData();
  return { factions: d.factions, relations: d.relations.note == null ? { default: d.relations.default, pairs: d.relations.pairs } : d.relations };
}
/** (WP-WOUNDSAVE) The file written with these (factionsToSave's): the file as loaded has them, the browser's copy dropped. */
export function factionsSaved(parts = factionsToSave(), o = {}) {
  if (isPlain(parts?.factions)) FILE.factions = clone(parts.factions);
  if (isPlain(parts?.relations)) FILE.relations = clone(parts.relations);
  try {
    store(o.storage)?.removeItem(FACTIONS_KEY);
  } catch {
    /* (no storage) */
  }
  return Object.keys(FILE.factions ?? {});
}
// (in a page: the edits the Story's Factions pane kept put in place before anything reads the factions)
if (typeof window !== 'undefined' && typeof document !== 'undefined') loadFactions();
