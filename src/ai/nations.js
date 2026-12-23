/**
 * The flags ships sail under (src/ai/commanders/battle.js: ships of the same flag are friends, of different
 * flags they fight when they meet). Each: its name, the ensign (at the gaff's peak) and the
 * masthead's colours (a long pennant), as colour functions of the cloth's place on them: u along
 * it from the hoist (the mast or staff) to the fly, v down it from the top (0..1). The flags of the
 * 1780s.
 *
 *   NATIONS[id]  { name, adjective, ensign(u, v) → [r, g, b], pennant(u, v) → [r, g, b] }
 *   nationOf(F)  the ship's (F.nation, its prop's `nation`, else 'spain')
 *   friends(a, b) same flag
 */
const BLACK = [0.04, 0.04, 0.04];
const RED = [0.72, 0.09, 0.08], GOLD = [0.95, 0.76, 0.15], WHITE = [0.93, 0.92, 0.88], BLUE = [0.1, 0.16, 0.42], ORANGE = [0.92, 0.45, 0.1];

/** The Union flag of 1707 (St George's cross over St Andrew's saltire) at (u, v) of its own field. */
function union(u, v) {
  const a = Math.abs(u - 0.5), b = Math.abs(v - 0.5);
  if (a < 0.09 || b < 0.11) return RED;
  if (a < 0.15 || b < 0.18) return WHITE;
  // the saltire: the diagonals
  const d = Math.min(Math.abs(u - v), Math.abs(u - (1 - v)));
  return d < 0.09 ? WHITE : BLUE;
}

export const NATIONS = {
  spain: {
    name: 'Spain', adjective: 'Spanish',
    // red, yellow (twice as broad), red: the navy's of 1785
    ensign: (u, v) => (v < 0.25 || v > 0.75 ? RED : GOLD),
    pennant: (u, v) => (v < 0.5 ? RED : GOLD),
  },
  britain: {
    name: 'Great Britain', adjective: 'British',
    // the red ensign: the union in its upper hoist quarter
    ensign: (u, v) => (u < 0.45 && v < 0.5 ? union(u / 0.45, v / 0.5) : RED),
    pennant: (u, v) => (u < 0.15 ? union(u / 0.15, v) : RED),
  },
  france: {
    name: 'France', adjective: 'French',
    // the white ensign of the royal navy (the Bourbon white)
    ensign: () => WHITE,
    pennant: (u) => (u < 0.2 ? BLUE : WHITE),
  },
  pirates: {
    name: 'pirates', adjective: 'pirate',
    // black, a white skull over crossed bones (hostile to every flag; their captains board rather than fight with the guns)
    ensign: (u, v) => {
      const x = (u - 0.5) * 1.5, y = v - 0.42;
      if (Math.hypot(x, y) < 0.16) return Math.hypot(x + 0.06, y + 0.02) < 0.04 || Math.hypot(x - 0.06, y + 0.02) < 0.04 ? BLACK : WHITE;
      if (v > 0.6 && v < 0.78 && (Math.abs(x - (v - 0.69) * 2.2) < 0.05 || Math.abs(x + (v - 0.69) * 2.2) < 0.05)) return WHITE;
      return BLACK;
    },
    pennant: () => BLACK,
    hostile: true,
  },
  netherlands: {
    name: 'the Dutch Republic', adjective: 'Dutch',
    // the States' flag: red (orange once), white, blue
    ensign: (u, v) => (v < 1 / 3 ? RED : v < 2 / 3 ? WHITE : BLUE),
    pennant: (u, v) => (v < 1 / 3 ? ORANGE : v < 2 / 3 ? WHITE : BLUE),
  },
};
export const NATION_IDS = Object.keys(NATIONS);

export const nationOf = (F) => F?.nation ?? F?.pr?.params?.nation ?? 'spain';
/** Same flag (pirates are friends only of pirates: every other flag is theirs to take). */
export const friends = (a, b) => nationOf(a) === nationOf(b);
/** A pirate (a captain who boards rather than fights with his guns). */
export const piratical = (F) => !!NATIONS[nationOf(F)]?.hostile;
