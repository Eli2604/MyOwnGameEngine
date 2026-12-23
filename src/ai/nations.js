/**
 * The flags ships sail under (src/ai/commanders/battle.js: ships of the same flag are friends, of different
 * flags they fight when they meet). Each: its name, the ensign (at the gaff's peak) and the
 * masthead's colours (a long pennant), as colour functions of the cloth's place on them: u along
 * it from the hoist (the mast or staff) to the fly, v down it from the top (0..1). The flags of the
 * 1780s.
 *
 * The flags are data (FEAT-206): public/examples/rigs/frigate.rig.json, rig frigate's tuning 'nation.<id>' (its name,
 * adjective, hostile, and its ensign's and pennant's rules), 'flag.colours' and 'flag.patterns' (the union); the
 * rules painted by src/ai/flagPaint.js flagColour. A new flag is an entry there, no code; an edit in the Rig
 * workbench's Tuning shows at once (the tables are live).
 *
 *   NATIONS[id]  { name, adjective, ensign(u, v) → [r, g, b], pennant(u, v) → [r, g, b] }
 *   nationOf(F)  the ship's (F.nation, its prop's `nation`, else 'spain')
 *   friends(a, b) same flag
 */
import { tuned } from '../rig/rigTuning.js';
import { flagColour } from './flagPaint.js';

// its numbers: public/examples/rigs/frigate.rig.json, rig frigate's tuning 'flag.*' and 'nation.*' (FEAT-206; live: the Rig workbench's Tuning)
const FLAG = tuned('frigate#frigate', {}, { group: 'flag' });
const NT = tuned('frigate#frigate', {}, { group: 'nation' });
const paint = (rules, u, v) => flagColour(rules ?? [], u, v, FLAG.colours ?? {}, FLAG.patterns ?? {});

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

export const NATIONS = Object.fromEntries(Object.keys(NT).map((id) => [id, nation(id)]));
export const NATION_IDS = Object.keys(NATIONS);

export const nationOf = (F) => F?.nation ?? F?.pr?.params?.nation ?? 'spain';
/** Same flag (pirates are friends only of pirates: every other flag is theirs to take). */
export const friends = (a, b) => nationOf(a) === nationOf(b);
/** A pirate (a captain who boards rather than fights with his guns). */
export const piratical = (F) => !!NATIONS[nationOf(F)]?.hostile;
