/**
 * What a team has trained to do together (the squad's skill tree; a man's own is ai/skills.js).
 *
 * Nodes: the strategies (ai/strategy.js: suppress and flank, envelop, defend, withdraw, retreat;
 * ai/ambush.js the ambush), the drills (the room breach: ai/tactics.js; the team rope-down:
 * ai/ropeTeam.js; the tripwire in a retreat: ai/retreat.js; passing the word: ai/retreatRadio.js)
 * and how it talks (radio discipline, hand signals). Each a tier (1 basic … 4) and what it needs.
 *
 * `host.squadSkills` (the squad model's *Training*: a preset, or its own list): the node ids. A
 * team without one has trained everything (as before there were trees). The frontal bounding
 * assault is what any team does: it is not a node.
 * `squadKnows(sq, id)`; `squadLevel(ids)`: how drilled the team is (recruit … elite).
 */
export const SQUAD_TREE = {
  strategies: {
    label: 'Strategies',
    nodes: {
      defend: { label: 'Hold and defend', tier: 1 },
      withdraw: { label: 'Break contact', tier: 1 },
      suppressFlank: { label: 'Suppress and flank', tier: 2 },
      retreat: { label: 'Retreat under fire (peel back)', tier: 2, requires: ['withdraw'] },
      envelop: { label: 'Envelopment (both flanks)', tier: 3, requires: ['suppressFlank'] },
      highGround: { label: 'Take the high ground (climbers up a rock, overwatch from its top)', tier: 3, requires: ['suppressFlank'] },
      ambush: { label: 'Ambush (occupy, conceal, lure, spring)', tier: 3, requires: ['defend'] },
    },
  },
  drills: {
    label: 'Drills',
    nodes: {
      word: { label: 'Passing the word (shout, signal, relay)', tier: 1 },
      breach: { label: 'Room breach (stack, flash-bang, in)', tier: 2 },
      tripwire: { label: 'A wire on the door behind them', tier: 3, requires: ['retreat'] },
      ropeDown: { label: 'Team rope-down', tier: 3 },
      windowEntry: { label: 'Window entry off the roof (down the wall, the glass broken, in and clear)', tier: 4, requires: ['ropeDown', 'breach'] },
      counterAmbush: { label: 'Counter-ambush (caught in a kill zone: assault through it)', tier: 4, requires: ['suppressFlank'] },
    },
  },
  comms: {
    label: 'Comms',
    nodes: {
      handSignals: { label: 'Hand signals', tier: 1 },
      radioDiscipline: { label: 'Radio silence and discipline', tier: 2, requires: ['handSignals'] },
    },
  },
};

export const SQUAD_NODES = {};
for (const [g, G] of Object.entries(SQUAD_TREE)) for (const [id, N] of Object.entries(G.nodes)) SQUAD_NODES[id] = { id, group: g, ...N, requires: N.requires ?? [] };

const TIER = { recruit: 1, regular: 2, veteran: 3, elite: 4 };
/** The tree a team of a level has drilled: every node up to its tier (and what they need). */
export function squadPreset(level = 'regular') {
  const top = TIER[level] ?? 2;
  return closeSquadTree(Object.values(SQUAD_NODES).filter((N) => N.tier <= top).map((N) => N.id));
}
/** Nodes without what they need dropped. */
export function closeSquadTree(ids) {
  const have = new Set((ids ?? []).filter((id) => SQUAD_NODES[id]));
  let changed = true;
  while (changed) {
    changed = false;
    for (const id of [...have])
      if (!SQUAD_NODES[id].requires.every((r) => have.has(r))) {
        have.delete(id);
        changed = true;
      }
  }
  return [...have];
}
/** How drilled a team is from its tree: the highest level whose preset it has. */
export function squadLevel(ids) {
  const have = new Set(closeSquadTree(ids));
  let level = 'recruit';
  for (const L of Object.keys(TIER)) if (squadPreset(L).every((id) => have.has(id))) level = L;
  return level;
}
/** Has the team drilled it? (a team without a tree: everything; the bounding assault: always) */
export function squadKnows(sq, id) {
  if (id === 'bound') return true;
  const t = sq?.host?.squadSkills;
  if (!t) return true;
  if (sq._squadSkillsOf !== t) {
    sq._squadSkillsOf = t;
    sq._squadSkillSet = new Set(closeSquadTree(t));
  }
  return sq._squadSkillSet.has(id);
}
