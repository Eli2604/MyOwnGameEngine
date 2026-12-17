/**
 * The kit as real objects (extracted from code, 2026-12-15): gear, garments, helmets and
 * weapons that used to live only as data in ai/agentKit.js (HAND_WEAPONS, SHIELD_KINDS,
 * HEADGEAR, ARMOUR_LAYERS, OVER, FOOTWEAR, TOOLS, WANDS) drawn by operator/kitGear.js,
 * and only two of them (the rifle and the tunic) as piece objects in
 * objects/examples.js. Now every group is an object of pieces here, one file per group:
 *
 *   weapons.js    hand weapons: swords, dagger, katana, spear, halberd, axe, mace, bow, rifle, pistol, crossbow, sword grip
 *   shields.js    round, heater, tower, buckler, riot, kite, scutum, aspis
 *   headgear.js   military helmet, great helm, nasal helm, cap, hat, hood, gas mask, ritual mask
 *   armour.js     gambeson, mail, lamellar, breastplate, plate arms, plate legs; cloak, mantle, surcoat, tabard
 *   garments.js   tunic, shirt, trousers, dress, boots, sandals, gloves, scarf, belt with pouches, harness
 *   tools.js      hammer, pickaxe, shovel, crowbar, lantern, torch, rope, flask, pouch, radio; wand, staff, scabbard
 *   worn.js       worn at an attach point (FEAT-198): glasses (clear, sun, reading), a watch, a ring, a necklace, earrings
 *
 * pieces live in /* objects/pieces.js terms: each painted region becomes a piece with its
 * material, physics (phys) and tags (hintForName: gear/garment/light). The kit data in
 * ai/agentKit.js and its drawing in operator/kitGear.js are unchanged — a figure's kit
 * still works as before; these objects are the same things as placeable, editable,
 * riggable pieces (carry, absorb, promote: objects/library.js, objects/rigProps.js).
 * objects/examples.js spreads KIT_EXAMPLES into OBJECT_EXAMPLES, so they appear in the
 * 📦 Objects picker (categoryOf: their category, else source heading).
 */
export { WEAPON_EXAMPLES, WEAPON_KG } from './weapons.js';
export { SHIELD_EXAMPLES } from './shields.js';
export { HEADGEAR_EXAMPLES } from './headgear.js';
export { ARMOUR_EXAMPLES } from './armour.js';
export { GARMENT_EXAMPLES } from './garments.js';
export { TOOL_EXAMPLES } from './tools.js';
export { WORN_EXAMPLES } from './worn.js';
import { WEAPON_EXAMPLES } from './weapons.js';
import { SHIELD_EXAMPLES } from './shields.js';
import { HEADGEAR_EXAMPLES } from './headgear.js';
import { ARMOUR_EXAMPLES } from './armour.js';
import { GARMENT_EXAMPLES } from './garments.js';
import { TOOL_EXAMPLES } from './tools.js';
import { WORN_EXAMPLES } from './worn.js';

/** Every kit recipe, in picker order: weapons, shields, headgear, armour, garments, tools. */
export const KIT_EXAMPLES = [
  ...WEAPON_EXAMPLES,
  ...SHIELD_EXAMPLES,
  ...HEADGEAR_EXAMPLES,
  ...ARMOUR_EXAMPLES,
  ...GARMENT_EXAMPLES,
  ...TOOL_EXAMPLES,
  ...WORN_EXAMPLES,
];

/** Its heading in the 📦 Objects picker. */
export const KIT_CATEGORY = 'Kit (gear, garments, helmets, weapons)';
