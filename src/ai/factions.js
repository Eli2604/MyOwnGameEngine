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

const DEFAULT = RELATIONS.includes(FILE.relations?.default) ? FILE.relations.default : 'hostile';
const pairKey = (a, b) => (a < b ? `${a}|${b}` : `${b}|${a}`);
const PAIRS = new Map((FILE.relations?.pairs ?? []).filter((p) => isPlain(p) && RELATIONS.includes(p.is)).map((p) => [pairKey(String(p.a), String(p.b)), p.is]));
/** Set while the game runs (a story, a rule): over the file's pairs. */
const LIVE = new Map();

/** How a stands to b ('self', 'allied', 'neutral', 'hostile'). */
export function relationOf(a, b) {
  if (a === b) return 'self';
  if (FACTIONS[a]?.hostile || FACTIONS[b]?.hostile) return 'hostile';
  const k = pairKey(String(a), String(b));
  return LIVE.get(k) ?? PAIRS.get(k) ?? DEFAULT;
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
