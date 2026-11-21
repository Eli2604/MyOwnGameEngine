/**
 * What a human (ai/human.js) is deployed as: a soldier, a knight, a magician, a kung-fu fighter, a
 * samurai. An archetype is a preset of:
 *  - `kit`: the loadout it starts with (ai/loadout.js fields: the knight's longsword, the samurai's
 *    katana: ai/soldier.js swordFight);
 *  - `outfit`: how the figure looks (operator/rig.js setOutfit: accessories on the bones over the
 *    one sculpt, the uniform recoloured: `cloth` rgb, how much of the camouflage it replaces);
 *  - `skills`: the skill tree it starts with (ai/skills.js: disciplines and their acts), and
 *    `extra`: single nodes of other disciplines (the knife, until the swords come);
 *  - `style`: how it fights (keeps its distance, closes in).
 * Everything here is plain data: the editor, the rig and the AI read it.
 */
export const ARCHETYPES = {
  soldier: {
    label: 'Soldier',
    kit: {},
    outfit: { id: 'soldier', cloth: null },
    skills: ['military', 'cloak', 'swim', 'jump', 'parkour', 'equipment', 'vehicles'],
    style: { range: 'firearm' },
  },
  knight: {
    label: 'Knight',
    kit: { primary: 'longsword', sidearm: 'none', armour: 'soft', helmet: false, pack: 'none', radio: 'none', nvg: false, frag: 0, smoke: 0, flash: 0, knife: true, torch: false },
    outfit: { id: 'knight', cloth: [0.18, 0.2, 0.42], mix: 1, metal: [0.62, 0.63, 0.66] },
    skills: ['kendo', 'grappling', 'equipment', 'jump'],
    extra: ['knife', 'horse'],
    style: { range: 'melee' },
  },
  // a king (sim/mounts.js: in his war elephant's howdah): a crown, a crimson robe over gilt armour; a knight's sword
  king: {
    label: 'King',
    kit: { primary: 'longsword', sidearm: 'none', armour: 'soft', helmet: false, pack: 'none', radio: 'none', nvg: false, frag: 0, smoke: 0, flash: 0, knife: true, torch: false },
    outfit: { id: 'king', cloth: [0.45, 0.06, 0.1], mix: 1, metal: [0.82, 0.66, 0.26], trim: [0.95, 0.93, 0.88] },
    skills: ['kendo', 'equipment'],
    extra: ['knife', 'horse'],
    style: { range: 'melee' },
  },
  magician: {
    label: 'Magician',
    kit: { primary: 'none', sidearm: 'none', armour: 'none', helmet: false, pack: 'none', radio: 'none', nvg: false, frag: 0, smoke: 0, flash: 0, knife: false, torch: false },
    outfit: { id: 'magician', cloth: [0.22, 0.1, 0.32], mix: 1, trim: [0.78, 0.62, 0.22] },
    skills: ['magic', 'cloak'],
    style: { range: 'spell' },
  },
  kungfu: {
    label: 'Kung-fu fighter',
    kit: { primary: 'none', sidearm: 'none', armour: 'none', helmet: false, pack: 'none', radio: 'none', nvg: false, frag: 0, smoke: 0, flash: 0, knife: false, torch: false },
    outfit: { id: 'kungfu', cloth: [0.12, 0.11, 0.1], mix: 1, trim: [0.72, 0.12, 0.08] },
    skills: ['kungfu', 'grappling', 'parkour', 'jump'],
    style: { range: 'melee' },
  },
  samurai: {
    label: 'Samurai',
    kit: { primary: 'katana', sidearm: 'none', armour: 'soft', helmet: false, pack: 'none', radio: 'none', nvg: false, frag: 0, smoke: 0, flash: 0, knife: true, torch: false },
    outfit: { id: 'samurai', cloth: [0.12, 0.13, 0.2], mix: 1, lacquer: [0.42, 0.08, 0.06], trim: [0.7, 0.58, 0.25] },
    skills: ['kendo', 'grappling', 'jump', 'cloak'],
    extra: ['knife'],
    style: { range: 'melee' },
  },
};

export const ARCHETYPE_KEYS = Object.keys(ARCHETYPES);

/** The archetype of a man (or a key), the soldier if he has none or an unknown one. */
export function archetypeOf(m) {
  const k = typeof m === 'string' ? m : m?.archetype;
  return ARCHETYPES[k] ?? ARCHETYPES.soldier;
}

/** A kit for an archetype: its preset over the role's kit, then the man's own fields over that. */
export function archetypeKit(key, own = {}) {
  return { ...(ARCHETYPES[key]?.kit ?? {}), ...own };
}
