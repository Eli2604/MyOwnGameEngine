/**
 * The guards' kit and fields as a placement of enemies makes them (FEAT-200, WP-MODELFILES4B: were models/enemy.js's;
 * the placement is a model file, public/library/models/enemy.json, whose hooks name these):
 *
 *   guardKit(p, w)          a guard's kit (ai/loadout.js) from the Loadout params (loadout 'custom'), w his weapon
 *   guardWeapon(w, k)       the k-th guard's weapon (undefined: a rifle; mixed: every third a shotgun, the next a pistol)
 *   trackSpecOf(p)          the scene's tracking order for them: { trackSpec: { who, after, run } }, or {} (no one)
 *   guardAgentFields(m)     a guard's own fields from an agent as designed in the Rig (agentToMan's man), or {}
 *
 * Pure: no three.js, no DOM.
 */
import { fullKit, PRIMARY } from './loadout.js';
import { sculptKeyOf, sculptedLooks, sculptBody } from './archetypes.js';

/**
 * A guard's kit (ai/loadout.js) from the Loadout params (loadout 'custom'; 'default': none given,
 * the AI's old defaults: a rifle, no armour, a rifleman's pace). w: his weapon (the Weapon param's).
 */
export function guardKit(p, w) {
  const primary = w === 'unarmed' ? 'none' : w && w !== 'rifle' && w !== 'mixed' ? w : 'rifle';
  return fullKit('rifleman', { primary, mags: p.mags, pack: p.pack, armour: p.armour, helmet: p.helmet, nvg: p.nvg, radio: p.radio, frag: p.frag, flash: p.flash, smoke: 0, water: p.water, rope: false });
}

/** The k-th guard's weapon (undefined: a rifle). */
export const guardWeapon = (w, k) => (w === 'mixed' ? [undefined, 'shotgun', 'pistol'][k % 3] : w && w !== 'rifle' ? w : undefined);

/** The scene's tracking order for them (trackWho: whom; none: nothing): { trackSpec: { who, after, run } }. */
export function trackSpecOf(p) {
  const who = typeof p.trackWho === 'string' ? p.trackWho.trim() : '';
  return who ? { trackSpec: { who, after: Math.max(0, +p.trackAfter || 0), run: !!p.trackRun } } : {};
}

/** A guard's own fields from an agent (agentToMan's man), over the model's: none without one. */
export function guardAgentFields(m) {
  if (!m || typeof m !== 'object') return {};
  // (one who is no soldier, a magician, a knight, with no looks of his own: his archetype's sculpt, ai/archetypes.js
  // SCULPTS: its build, groom and clothes by patterns, as a squad's man of it is drawn (ai/squadMen.js); else he
  // wore the archetype's plain outfit, a magician a low-poly cone of a robe, the whole time)
  const sk = !m.looks && m.archetype && m.archetype !== 'soldier' ? sculptKeyOf({ archetype: m.archetype, role: m.role }) : null;
  const looks = m.looks ?? (sk ? sculptedLooks(sk) : null);
  const body = m.body ?? (sk ? sculptBody(sk) : null);
  return {
    ...(m.name ? { name: m.name } : {}),
    archetype: m.archetype ?? 'soldier',
    ...(m.skill ? { skill: m.skill } : {}),
    ...(m.skills ? { skills: m.skills } : {}),
    // (his own tracking, over his tree's: the Rig's agent panel, sim/tracking.js signSkill)
    ...(m.tracking ? { tracking: { ...m.tracking } } : {}),
    ...(looks ? { looks } : {}),
    ...(body ? { body } : {}),
    ...(m.anim ? { animAdjust: m.anim } : {}),
    ...(m.nodeClips ? { nodeClips: m.nodeClips } : {}),
    // (his companion at heel: spawned with him, models/voxelizer.js)
    ...(m.companion?.kind === 'dog' || m.companion?.kind === 'animal' ? { companion: m.companion } : {}),
    ...(m.kit ? { kit: fullKit(m.role, m.kit), loadout: PRIMARY[fullKit(m.role, m.kit).primary]?.loadout ?? 'rifle' } : {}),
  };
}
