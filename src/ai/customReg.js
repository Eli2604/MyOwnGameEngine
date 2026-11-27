/**
 * The custom animations as they are in use (ai/customAnims.js installs them here): a leaf module
 * the weapons' rules (ai/weapons.js), the animations' groups (editor/animations.js) and the figure
 * (operator/rig.js) read without importing the rest.
 *
 *   CUSTOM[id]   the clip's definition (ids start with 'c_')
 *   OVERRIDE[id] a built-in clip edited in the Rig and saved (its copy: keys laid over it, its
 *                base the built-in itself): played in its place wherever the built-in is
 *   HANDS        what a clip may need in his hands (its `needs.hands`)
 */
export const CUSTOM = {};
export const OVERRIDE = {};
export const CUSTOM_PREFIX = 'c_';
export const isCustomId = (id) => typeof id === 'string' && id.startsWith(CUSTOM_PREFIX);

export const HANDS = {
  any: 'Anything (or nothing)',
  none: 'Empty hands',
  rifle: 'A long gun (rifle, carbine, shotgun, MG)',
  pistol: 'A pistol',
  sword: 'A sword',
  knife: 'A knife',
  bow: 'A bow',
  spear: 'A spear',
  torch: 'The flame gun',
  handTorch: 'A hand torch',
};
/** The weapons' handling kinds (ai/weapons.js HANDLING) each need takes; bow and spear are kit, not handling: the agent's kit decides (kitAllows). */
const HANDLING_OF = { rifle: ['rifle', 'carbine', 'shotgun', 'mg', 'marksman'], pistol: ['pistol'], sword: ['sword'], knife: ['knife'], none: ['unarmed', 'none'], torch: ['torch'], handTorch: ['handTorch'] };
const KIT_OF = { rifle: ['rifle', 'carbine', 'mg', 'shotgun', 'marksman'], pistol: ['pistol'], sword: ['longsword', 'katana'], bow: ['bow'], spear: ['spear'], torch: ['flamer'], none: ['none'] };
/** May a man with this weapon in his hands (a handling kind) play a clip needing need? */
export function handsAllow(need, handling) {
  if (!need || need === 'any') return true;
  const L = HANDLING_OF[need];
  return !L || L.includes(handling);
}
/** May an agent with this primary (ai/loadout.js kit.primary) play a clip needing need? */
export function kitAllows(need, primary = 'rifle') {
  if (!need || need === 'any') return true;
  const L = KIT_OF[need];
  return !L || L.includes(primary);
}
