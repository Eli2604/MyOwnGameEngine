/**
 * The flags ships sail under (src/ai/commanders/battle.js: ships of the same flag are friends, of different
 * flags they fight when they meet). Each: its name, the ensign (at the gaff's peak) and the
 * masthead's colours (a long pennant), as colour functions of the cloth's place on them: u along
 * it from the hoist (the mast or staff) to the fly, v down it from the top (0..1). The flags of the
 * 1780s.
 *
 * The flags are data: the shared factions file, src/files/rules/factions.json (FEAT-243; it was the frigate's tuning,
 * FEAT-206), its factions of kind 'nation' (each its name, adjective, hostile, and its ensign's and pennant's rules),
 * its colours and patterns (the union); the rules painted by src/ai/flagPaint.js flagColour. A new flag is an entry
 * there, no code; ai/factions.js setFaction edits one live. Who fights whom: ai/factions.js relationOf (different
 * flags hostile unless the file's pairs, or a story's relation action, say allied or neutral).
 *
 *   NATIONS[id]  { name, adjective, ensign(u, v) → [r, g, b], pennant(u, v) → [r, g, b] }
 *   nationOf(F)  the ship's (F.nation, its prop's `nation`, else 'spain')
 *   friends(a, b) not at war: the same flag, or allied, or neutral
 */
import { FACTIONS, FLAG_COLOURS, FLAG_PATTERNS, relationOf } from './factions.js';
import { flagColour } from './flagPaint.js';

const NT = FACTIONS;
const paint = (rules, u, v) => flagColour(rules ?? [], u, v, FLAG_COLOURS, FLAG_PATTERNS);

/** A nation as its file has it, read live: its name and adjective, hostile, its ensign and pennant as colour functions. */
function nation(id) {
  return {
    get name() { return NT[id]?.name; },
    get adjective() { return NT[id]?.adjective; },
    get hostile() { return NT[id]?.hostile; },
    ensign: (u, v) => paint(NT[id]?.ensign, u, v),
    pennant: (u, v) => paint(NT[id]?.pennant, u, v),
  };
}

export const NATIONS = Object.fromEntries(Object.keys(NT).filter((id) => (NT[id].kind ?? 'nation') === 'nation').map((id) => [id, nation(id)]));
export const NATION_IDS = Object.keys(NATIONS);

export const nationOf = (F) => F?.nation ?? F?.pr?.params?.nation ?? 'spain';
/** Not at war (pirates are friends only of pirates: every other flag is theirs to take): ai/factions.js relationOf. */
export const friends = (a, b) => relationOf(nationOf(a), nationOf(b)) !== 'hostile';
/** A pirate (a captain who boards rather than fights with his guns). */
export const piratical = (F) => !!NATIONS[nationOf(F)]?.hostile;
