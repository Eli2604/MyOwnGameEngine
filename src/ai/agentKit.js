/**
 * What an agent carries and wears beyond the soldier's loadout (PLAN3 EV): the Rig's Agent tab
 * chooses it, it is kept in his kit (ai/loadout.js `kit.gear`, so it goes wherever his kit goes: the agent library,
 * a squad's men, the scene files, the world's man) and his looks (the skin's marks), and it acts in the simulation
 * through the systems that were there: its weight through ai/loadout.js kitMass and mobility, its protection through
 * sim/wounds.js armourStops (ai/loadout.js armourPen takes the layers' zones), a shield through the one impact model
 * (sim/ballistics.js resolveImpact, as ai/formations.js shieldStrike does), the weapons through ai/loadout.js PRIMARY
 * (a hand weapon is a primary: the sword fight, ai/soldier.js) and sim/wounds.js WEAPONS. Pure data and logic (no
 * three.js): operator/kitGear.js draws it, rig/agentPanel.js edits it.
 *
 *   gear = {
 *     hand      'right' | 'left'     the hand his weapon is in (his primary's: ai/loadout.js PRIMARY)
 *     offhand   a weapon key | none  in the other hand (dual-wielding: two short swords, katana and wakizashi, sword and dagger)
 *     sheath    'hip' | 'back' | 'thigh'  where a blade is carried when it is not drawn; drawn: in his hand
 *     banner    a colour             a spear's banner (none: a bare spear)
 *     shield    SHIELD_KINDS key; shieldMat SHIELD_MATS key; shieldPaint, shieldPaint2 colours; shieldDesign DESIGNS key;
 *               shieldImage a data URL (a chosen picture painted on its face)
 *     tools     [{ id: TOOLS key, at: 'belt' | 'hand' }]
 *     armour    [ARMOUR_LAYERS keys] worn under to over (a gambeson under mail under a breastplate); metal ARMOUR_METALS key
 *     over      OVER key (a cloak, a mantle, a surcoat, a tabard over the armour); overColour
 *     feet      FOOTWEAR key ('auto': what he is deployed as wears)
 *     shoe      { L, W (m), tread TREADS key, groove (m) }: his own sole over his footwear's defaults
 *     wand      WANDS key; wandAt 'hand' | 'belt' | 'back'
 *     head      HEADGEAR key ('auto': his kit's helmet); face FACEGEAR key (unset: what he is deployed as wears, a
 *               soldier his sunglasses; 'none' kept: bare-faced)
 *     acc       [ACCESSORIES keys] (a belt, a pouch, a chalk bag, a harness, a watch, rings, a necklace, earrings)
 *     worn      [{ object, at, name, offset, rot, scale }] any 📦 library object worn at an attach point
 *               (rig/attachPoints.js; FEAT-198: dropped on him in the Rig)
 *     garments  [{ object, name }] a garment of another figure (FEAT-204: a 📦 object tagged as one, the pirate's hat or
 *               jacket): at its point if rigid, else fitted to him as cloth (operator/garmentWear.js)
 *     limbs     { armL, armR, legL, legR: 'ok' | 'weak' | 'paralysed' }; crutch true
 *   }
 * Every field is optional; normalizeGear keeps only what was chosen (null: nothing), so an old kit loads as it was.
 */
import { resolveImpact } from '../sim/ballistics.js';
import { SHIELDS as DRILL_SHIELDS } from './formations.js';

/* ---------------------------------------------------------------- the hand weapons */

/**
 * The hand weapons a man may hold, by kind, as the Agent tab lists them (each key a PRIMARY of ai/loadout.js:
 * one list of weapons). hands 1 or 2 (a two-handed weapon wants both: a paralysed arm takes it to a one-handed
 * grip, weaker), dual (fit to be held in the other hand too), throw (the skill tree's throwBlade lets him throw it).
 */
export const HAND_WEAPONS = {
  none: { group: 'None', label: 'Nothing in his hands' },
  dagger: { group: 'Knives', label: 'Dagger (a fighting knife)', hands: 1, dual: true, throw: true },
  shuriken: { group: 'Thrown', label: 'Shuriken (a throwing star)', hands: 1, dual: true, throw: true },
  machete: { group: 'Knives', label: 'Machete', hands: 1, dual: true },
  shortsword: { group: 'Swords', label: 'Short sword (an arming sword)', hands: 1, dual: true },
  gladius: { group: 'Swords', label: 'Gladius (and pilum)', hands: 1, dual: true },
  longsword: { group: 'Swords', label: 'Longsword (hand-and-a-half)', hands: 2 },
  twoHander: { group: 'Swords', label: 'Two-handed sword (zweihänder)', hands: 2 },
  sabre: { group: 'Swords', label: 'Sabre (curved, one-handed)', hands: 1, dual: true },
  rapier: { group: 'Swords', label: 'Rapier (a thrusting sword)', hands: 1 },
  katana: { group: 'Swords', label: 'Katana', hands: 2 },
  wakizashi: { group: 'Swords', label: 'Wakizashi (the short companion)', hands: 1, dual: true },
  handAxe: { group: 'Axes', label: 'Hand axe (a hatchet)', hands: 1, dual: true, throw: true },
  battleAxe: { group: 'Axes', label: 'Battle axe (bearded)', hands: 1 },
  warAxe: { group: 'Axes', label: 'War axe (a long-hafted Dane axe)', hands: 2 },
  spear: { group: 'Polearms', label: 'Spear', hands: 2, throw: true },
  bannerSpear: { group: 'Polearms', label: 'Spear with a banner', hands: 2 },
  pike: { group: 'Polearms', label: 'Pike (5.5 m)', hands: 2 },
  halberd: { group: 'Polearms', label: 'Halberd (axe, spike and hook)', hands: 2 },
  goedendag: { group: 'Polearms', label: 'Goedendag (a club with a spike)', hands: 2 },
  mace: { group: 'Maces and hammers', label: 'Flanged mace', hands: 1, dual: true },
  warHammer: { group: 'Maces and hammers', label: 'War hammer (beak and hammer)', hands: 1 },
  bow: { group: 'Bows', label: 'Bow (arrows)', hands: 2 },
  crossbow: { group: 'Bows', label: 'Crossbow (bolts)', hands: 2 },
  pistol: { group: 'Firearms', label: 'Pistol (9 mm)', hands: 1 },
  rifle: { group: 'Firearms', label: 'Rifle (5.56 mm)', hands: 2 },
  carbine: { group: 'Firearms', label: 'Carbine', hands: 2 },
  marksman: { group: 'Firearms', label: 'Marksman rifle (scoped)', hands: 2 },
  shotgun: { group: 'Firearms', label: 'Pump shotgun', hands: 2 },
  mg: { group: 'Firearms', label: 'Machine gun', hands: 2 },
};
export const WEAPON_GROUPS = [...new Set(Object.values(HAND_WEAPONS).map((W) => W.group))];
/** The pairs he can dual-wield (two of a one-handed kind, or these): his skill tree's dualWield lets him. */
export const DUAL_PAIRS = [['katana', 'wakizashi'], ['rapier', 'dagger'], ['longsword', 'dagger'], ['shortsword', 'dagger'], ['sabre', 'dagger']];
/** Can he hold these two together (main, off)? */
export function dualOk(main, off) {
  if (!off || off === 'none') return true;
  const A = HAND_WEAPONS[main], B = HAND_WEAPONS[off];
  if (!A || !B || !B.dual) return false;
  if (DUAL_PAIRS.some(([a, b]) => a === main && b === off)) return true;
  return A.hands === 1 && !['Firearms', 'Bows'].includes(A.group);
}

/* ---------------------------------------------------------------- shields */

/**
 * Shields: w × h (m), shape (operator/kitGear.js draws it), kg in wood (each material its own factor), how much
 * of him it covers held before him (cover: the chance a blow or a missile from his front meets it), block (the
 * chance he gets it in the way of a cut he sees coming). The scutum and the aspis are the formations' (ai/formations.js SHIELDS).
 */
export const SHIELD_KINDS = {
  none: { label: 'None' },
  round: { label: 'Round shield (a Viking’s, 0.85 m)', shape: 'round', w: 0.85, h: 0.85, kg: 5.5, cover: 0.55, block: 0.5, boss: 0.12 },
  kite: { label: 'Kite shield (Norman)', shape: 'kite', w: 0.6, h: 1.15, kg: 6, cover: 0.65, block: 0.5, boss: 0 },
  heater: { label: 'Heater shield (a knight’s)', shape: 'heater', w: 0.56, h: 0.72, kg: 3.5, cover: 0.45, block: 0.5, boss: 0 },
  tower: { label: 'Tower shield (a pavise, long)', shape: 'tower', w: 0.7, h: 1.4, kg: 11, cover: 0.85, block: 0.45, boss: 0 },
  buckler: { label: 'Buckler (a fist shield)', shape: 'round', w: 0.32, h: 0.32, kg: 1.4, cover: 0.12, block: 0.55, boss: 0.5 },
  riot: { label: 'Riot shield (clear)', shape: 'riot', w: 0.55, h: 0.95, kg: 4.5, cover: 0.7, block: 0.4, boss: 0, mat: 'polycarbonate' },
  scutum: { label: 'Scutum (a legionary’s)', shape: 'scutum', w: DRILL_SHIELDS.scutum.w, h: DRILL_SHIELDS.scutum.h, kg: DRILL_SHIELDS.scutum.kg, cover: 0.8, block: 0.45, boss: DRILL_SHIELDS.scutum.boss, mat: 'hide' },
  aspis: { label: 'Aspis (a hoplite’s round)', shape: 'round', w: DRILL_SHIELDS.aspis.w, h: DRILL_SHIELDS.aspis.h, kg: DRILL_SHIELDS.aspis.kg, cover: 0.7, block: 0.45, boss: 0, mat: 'bronze' },
};
/**
 * What a shield is made of: its face (sim/ballistics.js BALLISTIC class: a glance below its critical angle), the
 * plies a missile goes through ([class, m]), kg × the wooden one's, colour of the bare stuff.
 */
export const SHIELD_MATS = {
  wood: { label: 'Wood (planks)', face: 'wood', layers: [['wood', 0.012]], kgK: 1, colour: '#8a6a44' },
  hide: { label: 'Hide-covered wood', face: 'hide', layers: DRILL_SHIELDS.scutum.layers, kgK: 1.1, colour: '#9c7b55' },
  ironRim: { label: 'Wood, iron-rimmed and bossed', face: 'wood', layers: [['wood', 0.012]], kgK: 1.25, colour: '#7a5a3a', rim: true },
  bronze: { label: 'Bronze-faced wood', face: 'metal', layers: DRILL_SHIELDS.aspis.layers, kgK: 1.2, colour: '#b08a4a' },
  steel: { label: 'Steel (2 mm plate)', face: 'steel', layers: [['steel', 0.002], ['wood', 0.006]], kgK: 1.6, colour: '#9aa0a6' },
  polycarbonate: { label: 'Polycarbonate (clear)', face: 'polymer', layers: [['polymer', 0.006]], kgK: 0.7, colour: '#c8d8e8' },
};
/** The painted designs (operator/kitGear.js paints them; 'image': the chosen picture). */
export const DESIGNS = { plain: 'Plain', cross: 'A cross', saltire: 'A saltire', chevron: 'A chevron', quartered: 'Quartered', pale: 'Per pale (halved)', bend: 'A bend', star: 'A star', sun: 'A sun in splendour', rings: 'Rings (a target)', dragon: 'A dragon (a wyvern’s silhouette)', image: 'A picture (chosen)' };

/** A shield's kg, by its kind and material. */
export const shieldKg = (kind, mat) => (SHIELD_KINDS[kind]?.kg ?? 0) * (SHIELD_MATS[mat ?? SHIELD_KINDS[kind]?.mat ?? 'wood']?.kgK ?? 1);

/* ---------------------------------------------------------------- tools, armour, clothes over, feet, wands, the head */

/** Equipment on the belt or in the hand: kg, and what it lets him do (applyGear: on the man). */
export const TOOLS = {
  hammer: { label: 'Hammer', kg: 0.9, use: 'build' },
  pickaxe: { label: 'Pickaxe', kg: 2.7, use: 'dig', long: true },
  shovel: { label: 'Shovel', kg: 2.2, use: 'dig', long: true },
  crowbar: { label: 'Crowbar (a pry bar)', kg: 1.8, use: 'pry' },
  lantern: { label: 'Lantern (oil)', kg: 1.2, use: 'light' },
  torch: { label: 'Torch (a burning brand)', kg: 0.6, use: 'light' },
  rope: { label: 'Rope coil (30 m)', kg: 3.5, use: 'rope' },
  flask: { label: 'Water flask (1 l)', kg: 1.05, use: 'water' },
  pouch: { label: 'Pouch', kg: 0.3, use: 'carry' },
  radio: { label: 'Radio (handheld)', kg: 0.5, use: 'radio' },
};
/**
 * Armour layers, under to over: kg, the zones it covers (sim/wounds.js ZONES), and per damage class the share of
 * blows it stops (stop) and what one that gets through still does (dmg ×). Plate over mail over a gambeson: each
 * layer a chance to stop it.
 */
export const ARMOUR_LAYERS = {
  gambeson: { label: 'Gambeson (quilted, padded)', kg: 3.5, zones: ['torso', 'armL', 'armR'], stop: { cut: 0.45, pierce: 0.25, blunt: 0.2, arrow: 0.35, pistol: 0.04, rifle: 0, fragment: 0.3 }, dmg: 0.85, metal: false },
  mail: { label: 'Mail (a hauberk of riveted rings)', kg: 10, zones: ['torso', 'armL', 'armR', 'legL', 'legR'], stop: { cut: 0.9, pierce: 0.45, blunt: 0.1, arrow: 0.55, pistol: 0.06, rifle: 0, fragment: 0.5 }, dmg: 0.9, metal: true },
  lamellar: { label: 'Lamellar (laced plates)', kg: 8, zones: ['torso'], stop: { cut: 0.88, pierce: 0.6, blunt: 0.2, arrow: 0.75, pistol: 0.15, rifle: 0, fragment: 0.6 }, dmg: 0.85, metal: true },
  breastplate: { label: 'Breastplate (and backplate)', kg: 7, zones: ['torso'], stop: { cut: 0.98, pierce: 0.85, blunt: 0.35, arrow: 0.92, pistol: 0.55, rifle: 0.04, fragment: 0.85 }, dmg: 0.7, metal: true },
  plateArms: { label: 'Plate arms (pauldrons, vambraces, gauntlets)', kg: 4.5, zones: ['armL', 'armR'], stop: { cut: 0.97, pierce: 0.8, blunt: 0.3, arrow: 0.9, pistol: 0.45, rifle: 0.02, fragment: 0.8 }, dmg: 0.75, metal: true },
  plateLegs: { label: 'Plate legs (cuisses, greaves, sabatons)', kg: 6, zones: ['legL', 'legR'], stop: { cut: 0.97, pierce: 0.8, blunt: 0.3, arrow: 0.9, pistol: 0.45, rifle: 0.02, fragment: 0.8 }, dmg: 0.75, metal: true },
};
export const ARMOUR_ORDER = Object.keys(ARMOUR_LAYERS);
export const ARMOUR_METALS = { steel: { label: 'Bright steel', colour: '#a9adb2' }, iron: { label: 'Dark iron', colour: '#5f6266' }, blackened: { label: 'Blackened', colour: '#2a2b2e' }, bronze: { label: 'Bronze', colour: '#b08a4a' }, gilt: { label: 'Gilt', colour: '#c9a24a' } };
/** Over the armour (or his clothes): kg; loose (a silhouette far off: the crowd figure's coat). */
export const OVER = {
  none: { label: 'None', kg: 0 },
  cloak: { label: 'Cloak (to the calf, hooded)', kg: 2.2, loose: true },
  mantle: { label: 'Mantle (a short cape over the shoulders)', kg: 1.6, loose: true },
  surcoat: { label: 'Surcoat (sleeveless, to the knee)', kg: 1, loose: false },
  tabard: { label: 'Tabard (open sides)', kg: 0.8, loose: false },
};
/**
 * Tread patterns a sole leaves (sim/groundMarks.js treadAt; render/groundMarks.js sole), with the
 * depth (m) of their grooves: how far the pattern presses into the ground for a given weight.
 */
export const TREADS = {
  lugs: { label: 'Lugs (chevrons)', depth: 0.006 },
  blocks: { label: 'Small blocks', depth: 0.004 },
  ribs: { label: 'Ribs (across)', depth: 0.005 },
  knobby: { label: 'Knobby (deep lugs)', depth: 0.009 },
  smooth: { label: 'Smooth (no grooves)', depth: 0 },
};
/**
 * Footwear: kg (a pair; the uniform's boots are 1.6), noise (dB to his steps), grip (× on a climb), and
 * the sole it leaves in the ground: sole (SOLES key: boot, shoe, bare), L and W (m), A (area m²), tread
 * (TREADS key) and groove (m, the depth of its grooves).
 */
export const FOOTWEAR = {
  auto: { label: 'What he is deployed as wears', kg: 1.6, noise: 0, grip: 1, sole: 'boot', L: 0.3, W: 0.11, A: 0.026, tread: 'lugs', groove: 0.006 },
  combat: { label: 'Combat boots', kg: 1.6, noise: 0, grip: 1, sole: 'boot', L: 0.3, W: 0.11, A: 0.026, tread: 'lugs', groove: 0.006 },
  riding: { label: 'Riding boots (to the knee)', kg: 2, noise: 0.5, grip: 0.95, sole: 'boot', L: 0.31, W: 0.11, A: 0.028, tread: 'ribs', groove: 0.007 },
  sandals: { label: 'Sandals', kg: 0.5, noise: -2, grip: 0.9, sole: 'shoe', L: 0.26, W: 0.1, A: 0.021, tread: 'ribs', groove: 0.003 },
  climbing: { label: 'Climbing shoes', kg: 0.5, noise: -1.5, grip: 1.2, sole: 'shoe', L: 0.27, W: 0.095, A: 0.022, tread: 'blocks', groove: 0.004 },
  barefoot: { label: 'Barefoot', kg: 0, noise: -4, grip: 1.05, sole: 'bare', L: 0.25, W: 0.095, A: 0.016, tread: 'smooth', groove: 0 },
};
/** A magician's wand or staff: kg, and the focus it gives his spells (ai/magic.js reads m.wand). */
export const WANDS = { none: { label: 'None', kg: 0 }, wand: { label: 'Wand', kg: 0.1, focus: 1.1 }, staff: { label: 'Staff (with its stone)', kg: 1.8, focus: 1.2 } };
/**
 * Headgear: kg, and per damage class the share it stops (a helmet), what of his view it leaves (view: × his field of
 * view, ai/perception.js m.fovK), and whether it hides his hair (the hair drawn under it: none).
 */
export const HEADGEAR = {
  auto: { label: 'His kit’s helmet (or none)', kg: 0 },
  none: { label: 'None (bare-headed)', kg: 0 },
  military: { label: 'Military helmet', kg: 1.5, stop: { cut: 0.95, pierce: 0.8, blunt: 0.4, arrow: 0.9, pistol: 0.65, rifle: 0.3, fragment: 0.75 }, metal: true, hides: true },
  greatHelm: { label: 'Knight’s great helm', kg: 3, stop: { cut: 0.99, pierce: 0.9, blunt: 0.45, arrow: 0.95, pistol: 0.5, rifle: 0.05, fragment: 0.85 }, view: 0.45, metal: true, hides: true },
  nasal: { label: 'Nasal helm (a conical one)', kg: 1.8, stop: { cut: 0.92, pierce: 0.7, blunt: 0.3, arrow: 0.8, pistol: 0.2, rifle: 0, fragment: 0.6 }, metal: true, hides: true },
  cap: { label: 'Cap (a peaked one)', kg: 0.15 },
  hat: { label: 'Hat (a felt one, brimmed)', kg: 0.3 },
  hood: { label: 'Hood', kg: 0.3, hides: true },
};
export const FACEGEAR = {
  auto: { label: 'What he is deployed as wears (a soldier: his sunglasses)', kg: 0 },
  none: { label: 'None (bare-faced)', kg: 0 },
  gasMask: { label: 'Gas mask (worn)', kg: 0.7, gas: true, view: 0.75 },
  balaclava: { label: 'Balaclava', kg: 0.1, hidesFace: true },
  carnival: { label: 'Carnival mask (Venetian, over the eyes)', kg: 0.15 },
  ritual: { label: 'Ritual mask (carved wood, the whole face)', kg: 0.6, view: 0.8, hidesFace: true },
  // (clear glasses: hard, non-porous; what is thrown at him beads and runs on them, FEAT-197)
  glasses: { label: 'Glasses (clear)', kg: 0.03, glasses: true },
  sunglasses: { label: 'Sunglasses', kg: 0.03, glasses: true },
  reading: { label: 'Reading glasses (half-moons)', kg: 0.02, glasses: true },
};
/** An animal's cloth (over its back) and bags: what it carries (ai/agents.js kit.gear). */
export const ANIMAL_CLOTH = { none: { label: 'None' }, blanket: { label: 'A blanket' }, coat: { label: 'A dog coat' }, harness: { label: 'A harness' } };
export const ANIMAL_BAGS = { none: { label: 'None' }, saddlebags: { label: 'Saddle bags (a pair over its back)' }, pack: { label: 'A pack' }, pouches: { label: 'Pouches (on a strap)' } };
/** Accessories (small kit: dropped far off, PLAN3 ET's ladder). */
export const ACCESSORIES = {
  belt: { label: 'A belt with its buckle', kg: 0.3 }, pouch: { label: 'Belt pouches', kg: 0.4 }, chalkBag: { label: 'A chalk bag', kg: 0.15 }, harness: { label: 'A climbing harness', kg: 0.45 },
  watch: { label: 'A wristwatch (left wrist)', kg: 0.08 }, ringL: { label: 'A ring (left hand)', kg: 0.01 }, ringR: { label: 'A ring (right hand)', kg: 0.01 },
  necklace: { label: 'A necklace with a pendant', kg: 0.03 }, earrings: { label: 'Earrings (gold hoops)', kg: 0.01 },
};
/**
 * The kit's items that are 📦 library objects (FEAT-198: one copy; operator/kitGear.js places the object, its file
 * in public/library/objects its source, FEAT-200: objects/kit/index.js): by table and key,
 * { object (its id), at (the attach point, rig/attachPoints.js; 'body': fitted, each piece on the bone its name says,
 * operator/kitGear.js wornPiece), small (drawn close up only: the ladder) }. The shields are kitGear's SHIELD_OBJECTS,
 * the hand weapons its WEAPON_OBJECTS, the tools and wands their kit/tools and kit/weapons files; what is not listed
 * anywhere is still drawn from code (operator/kitGear.js: the cloth over him cut by a pattern, the balaclava, the
 * carnival and ritual masks, the riding and climbing footwear, the scabbard, the crutch).
 */
export const KIT_OBJECTS = {
  head: { hat: { object: 'kit/headgear/hat', at: 'head' }, cap: { object: 'kit/headgear/cap', at: 'head' }, nasal: { object: 'kit/headgear/nasal-helm', at: 'head' }, greatHelm: { object: 'kit/headgear/great-helm', at: 'head' } },
  armour: {
    gambeson: { object: 'kit/armour/gambeson', at: 'body' }, mail: { object: 'kit/armour/mail', at: 'body' }, lamellar: { object: 'kit/armour/lamellar', at: 'body' },
    breastplate: { object: 'kit/armour/breastplate', at: 'body' }, plateArms: { object: 'kit/armour/plate-arms', at: 'body' }, plateLegs: { object: 'kit/armour/plate-legs', at: 'body' },
  },
  mask: { gasMask: { object: 'kit/headgear/gas-mask', at: 'face' } },
  face: { glasses: { object: 'kit/headgear/glasses', at: 'eyes', small: true }, sunglasses: { object: 'kit/headgear/sunglasses', at: 'eyes', small: true }, reading: { object: 'kit/headgear/reading-glasses', at: 'eyes', small: true } },
  acc: {
    belt: { object: 'kit/garments/belt', at: 'body' }, harness: { object: 'kit/tools/harness', at: 'body' }, chalkBag: { object: 'kit/tools/chalk-bag', at: 'body' },
    watch: { object: 'kit/jewellery/watch', at: 'wristL', small: true }, ringL: { object: 'kit/jewellery/ring', at: 'fingerL', small: true }, ringR: { object: 'kit/jewellery/ring', at: 'fingerR', small: true },
    necklace: { object: 'kit/jewellery/necklace', at: 'neck', small: true }, earrings: { object: 'kit/jewellery/earrings', at: 'ears', small: true },
  },
};
/**
 * The kit's cloth and helmet as 📦 library garments (WP-D: once pattern cloth draped in code and his sculpt), worn through
 * the garment fit (operator/garmentWear.js wearGarment): the cloth over his armour (OVER; overPlate: the same draped
 * over a breastplate, its shape hanging off the plate), the hood; the military helmet (his own, operator/rig.js: its
 * file's levels are his helmet's sculpt).
 */
export const KIT_GARMENTS = {
  over: { cloak: 'kit/garments/cloak', mantle: 'kit/garments/mantle', surcoat: 'kit/garments/surcoat', tabard: 'kit/garments/tabard' },
  overPlate: { cloak: 'kit/garments/cloak-over-plate', mantle: 'kit/garments/mantle-over-plate', surcoat: 'kit/garments/surcoat-over-plate', tabard: 'kit/garments/tabard-over-plate' },
  head: { hood: 'kit/headgear/hood' },
  helmet: 'kit/headgear/military-helmet',
  pack: 'kit/tools/backpack',
};
/** The face a figure deployed as a soldier wears when none is chosen (his sculpted head's were these). */
export const DEFAULT_FACE = 'sunglasses';
/** How many library objects he may wear besides the kit's (gear.worn). */
export const MAX_WORN = 8;
/** How many garments of other figures he may wear (gear.garments). */
export const MAX_GARMENTS = 8;
export const LIMB_STATES = ['ok', 'weak', 'paralysed'];
export const LIMBS = { armL: 'Left arm', armR: 'Right arm', legL: 'Left leg', legR: 'Right leg' };

/* ---------------------------------------------------------------- the skin's marks (his looks) */

/** Where a tattoo or a scar may go (operator/kitGear.js: the bone and the band round it). */
export const MARK_SPOTS = {
  foreArmL: 'Left forearm', foreArmR: 'Right forearm', upperArmL: 'Left upper arm', upperArmR: 'Right upper arm',
  chest: 'Chest', back: 'Back', neck: 'Neck', thighL: 'Left thigh', thighR: 'Right thigh', calfL: 'Left calf', calfR: 'Right calf',
};
/**
 * Each spot on the figure's bind pose (operator/rig.js REST; x his left, y up, z ahead): the limb's axis a → b, the
 * spot t of the way along it, its radius r (m), the side it faces (dir), a picture's size at scale 1 (m).
 */
export const SPOT_GEO = {
  foreArmL: { a: [0.272, 1.159, 0.133], b: [0.099, 1.029, 0.295], t: 0.45, r: 0.042, dir: [0.2, 1, 0], size: 0.08 },
  foreArmR: { a: [-0.349, 1.183, 0.11], b: [-0.123, 1.202, 0.258], t: 0.45, r: 0.042, dir: [-0.2, 1, 0], size: 0.08 },
  upperArmL: { a: [0.215, 1.42, 0.02], b: [0.272, 1.159, 0.133], t: 0.5, r: 0.05, dir: [1, 0, 0], size: 0.09 },
  upperArmR: { a: [-0.215, 1.42, 0.01], b: [-0.349, 1.183, 0.11], t: 0.5, r: 0.05, dir: [-1, 0, 0], size: 0.09 },
  chest: { a: [0, 1.46, 0.005], b: [0, 1.1, 0.005], t: 0.4, r: 0.12, dir: [0, 0, 1], size: 0.16 },
  back: { a: [0, 1.46, 0.005], b: [0, 1.1, 0.005], t: 0.35, r: 0.12, dir: [0, 0, -1], size: 0.2 },
  neck: { a: [0, 1.42, 0.005], b: [0, 1.58, 0.01], t: 0.4, r: 0.055, dir: [1, 0, -0.4], size: 0.06 },
  thighL: { a: [0.1, 0.95, 0], b: [0.115, 0.52, 0.045], t: 0.4, r: 0.075, dir: [0.6, 0, 1], size: 0.11 },
  thighR: { a: [-0.1, 0.95, 0], b: [-0.115, 0.52, 0.045], t: 0.4, r: 0.075, dir: [-0.6, 0, 1], size: 0.11 },
  calfL: { a: [0.115, 0.52, 0.045], b: [0.125, 0.1, 0], t: 0.35, r: 0.052, dir: [0.7, 0, -1], size: 0.08 },
  calfR: { a: [-0.115, 0.52, 0.045], b: [-0.125, 0.1, 0], t: 0.35, r: 0.052, dir: [-0.7, 0, -1], size: 0.08 },
};
/**
 * A scar at a spot, as his body's skin layer keeps them (sim/bodyLayers.js skin.scars: a segment on the skin in the bind
 * pose and its width): along the limb, length (m) and width (m) by size 0..1.
 */
export function scarAt(spot, size = 0.5, seed = 0) {
  const S = SPOT_GEO[spot];
  if (!S) return null;
  const a = S.a, b = S.b;
  const ax = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const la = Math.hypot(...ax) || 1;
  const u = ax.map((v) => v / la);
  const d0 = S.dir;
  const dd = d0[0] * u[0] + d0[1] * u[1] + d0[2] * u[2];
  const n = [d0[0] - dd * u[0], d0[1] - dd * u[1], d0[2] - dd * u[2]];
  const ln = Math.hypot(...n) || 1;
  const t = Math.max(0.1, Math.min(0.9, S.t + 0.15 * Math.sin(seed * 2.3)));
  const c = [0, 1, 2].map((k) => a[k] + ax[k] * t + (n[k] / ln) * S.r);
  const L = 0.03 + 0.09 * size;
  // (a little slanted across the limb)
  const cr = [u[1] * n[2] - u[2] * n[1], u[2] * n[0] - u[0] * n[2], u[0] * n[1] - u[1] * n[0]].map((v) => v / ln);
  const dir = u.map((v, k) => v * 0.85 + cr[k] * 0.5 * Math.cos(seed));
  const r4 = (x) => Math.round(x * 10000) / 10000;
  return [...c.map((v, k) => r4(v - (dir[k] * L) / 2)), ...c.map((v, k) => r4(v + (dir[k] * L) / 2)), r4(0.003 + 0.01 * size)];
}
/** The tattoo designs drawn without a picture (operator/kitGear.js tattooTexture). */
export const TATTOOS = { anchor: 'An anchor', rose: 'A rose', tribal: 'Tribal bands', skull: 'A skull', dragon: 'A dragon', script: 'A word', stars: 'Stars', image: 'A picture (chosen)' };
/** Piercings and jewellery (his looks' jewellery: operator/rig.js jewelMeshes draws them at the close rung). */
export const JEWELLERY = { necklace: 'Necklace', chain: 'Chain', earrings: 'Earrings (hoops)', studs: 'Studs', ring: 'Ring (left)', ringR: 'Ring (right)', bracelet: 'Bracelet', nose: 'Nose ring', brow: 'Brow bar', lip: 'Lip ring' };

/**
 * What a soldier wears that goes on and off at a word (FEAT-204, the Rig's Kit › On him, the assistant's kitItem):
 * his glasses (a library object at his eyes: FEAT-198's kit/headgear/sunglasses; off: bare-faced) and his pack (on his
 * back: the assault pack, the library's kit/tools/backpack, WP-D; off: none). His headset's ear cups and his scarf are part of his sculpted head and body,
 * not pieces (operator/sculpt.js: the sailor's bare set is the same body without them). → { item: { label, on(kit) } }.
 */
export const KIT_ITEMS = {
  glasses: { label: 'Glasses', words: /glass|shades|sunglass|goggle|spectacle/i, on: (k) => (k?.gear?.face ?? 'auto') !== 'none' },
  pack: { label: 'Backpack', words: /pack|ruck|bag/i, on: (k) => (k?.pack ?? 'assault') !== 'none' },
  headset: { label: 'Headset', words: /head ?set|ear ?(cup|defender|muff|phone)|earpiece|comms/i, on: (k) => k?.gear?.headset !== false },
  scarf: { label: 'Scarf', words: /scarf|shemagh|keffiyeh|neck ?(wrap|cloth)/i, on: (k) => k?.gear?.scarf !== false },
};
/** The item a word names ("his glasses", "the backpack"). → key or null. */
export function kitItemOf(word) {
  if (KIT_ITEMS[word]) return word;
  for (const [k, I] of Object.entries(KIT_ITEMS)) if (I.words.test(String(word ?? ''))) return k;
  return null;
}
/** His kit with an item put on or taken off (on: true/false; the pack he had back on, else the assault pack). → kit. */
export function setKitItem(kit, item, on) {
  const k = { ...(kit ?? {}) };
  const gear = { ...(k.gear ?? {}) };
  if (item === 'glasses') {
    if (on) gear.face = gear.face && gear.face !== 'none' ? gear.face : undefined;
    else gear.face = 'none';
    k.gear = normalizeGear(gear) ?? undefined;
  } else if (item === 'pack') {
    if (on) {
      k.pack = gear.packWas && gear.packWas !== 'none' ? gear.packWas : 'assault';
      delete gear.packWas;
    } else {
      if ((k.pack ?? 'assault') !== 'none') gear.packWas = k.pack ?? 'assault';
      k.pack = 'none';
    }
    k.gear = normalizeGear(gear) ?? undefined;
  } else if (item === 'headset' || item === 'scarf') {
    if (on) delete gear[item];
    else gear[item] = false;
    k.gear = normalizeGear(gear) ?? undefined;
  } else throw new Error(`No item "${item}" (${Object.keys(KIT_ITEMS).join(', ')}).`);
  if (!k.gear) delete k.gear;
  return k;
}

/* ---------------------------------------------------------------- normalized */

const hexOk = (c) => (typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c) ? c.toLowerCase() : null);
/** A picture the user chose (a data URL of an image), at most MAX_IMAGE characters (else dropped: the UI scales it down first). */
export const MAX_IMAGE = 120000;
export const imageOk = (s) => (typeof s === 'string' && /^data:image\/(png|jpeg|webp|gif);base64,/.test(s) && s.length <= MAX_IMAGE ? s : null);
const pick = (v, table, d = null) => (typeof v === 'string' && table[v] ? v : d);

/** A gear set kept compact: only what was chosen (null: nothing). */
export function normalizeGear(g) {
  if (!g || typeof g !== 'object') return null;
  const o = {};
  if (g.hand === 'left') o.hand = 'left';
  const off = pick(g.offhand, HAND_WEAPONS);
  if (off && off !== 'none' && HAND_WEAPONS[off].dual) o.offhand = off;
  if (['hip', 'back', 'thigh'].includes(g.sheath)) o.sheath = g.sheath;
  if (g.drawn === false) o.drawn = false;
  const banner = hexOk(g.banner);
  if (banner) o.banner = banner;
  const sh = pick(g.shield, SHIELD_KINDS);
  if (sh && sh !== 'none') {
    o.shield = sh;
    const m = pick(g.shieldMat, SHIELD_MATS);
    if (m) o.shieldMat = m;
    for (const k of ['shieldPaint', 'shieldPaint2']) if (hexOk(g[k])) o[k] = hexOk(g[k]);
    const d = pick(g.shieldDesign, DESIGNS);
    if (d && d !== 'plain') o.shieldDesign = d;
    const img = imageOk(g.shieldImage);
    if (img) o.shieldImage = img;
  }
  const tools = (Array.isArray(g.tools) ? g.tools : [])
    .map((t) => (typeof t === 'string' ? { id: t } : t))
    .filter((t) => t && TOOLS[t.id])
    .map((t) => ({ id: t.id, at: t.at === 'hand' ? 'hand' : 'belt' }))
    .filter((t, i, A) => A.findIndex((q) => q.id === t.id) === i)
    .slice(0, 6);
  if (tools.length) o.tools = tools;
  const arm = ARMOUR_ORDER.filter((k) => Array.isArray(g.armour) && g.armour.includes(k));
  if (arm.length) o.armour = arm;
  if (pick(g.metal, ARMOUR_METALS)) o.metal = g.metal;
  const over = pick(g.over, OVER);
  if (over && over !== 'none') {
    o.over = over;
    if (hexOk(g.overColour)) o.overColour = hexOk(g.overColour);
  }
  // (an animal's cloth and bags)
  const cloth = pick(g.cloth, ANIMAL_CLOTH);
  if (cloth && cloth !== 'none') {
    o.cloth = cloth;
    if (hexOk(g.clothColour)) o.clothColour = hexOk(g.clothColour);
  }
  const bags = pick(g.bags, ANIMAL_BAGS);
  if (bags && bags !== 'none') o.bags = bags;
  const feet = pick(g.feet, FOOTWEAR);
  if (feet && feet !== 'auto') o.feet = feet;
  const shoe = normalizeShoe(g.shoe);
  if (shoe) o.shoe = shoe;
  const wand = pick(g.wand, WANDS);
  if (wand && wand !== 'none') {
    o.wand = wand;
    if (['belt', 'back'].includes(g.wandAt)) o.wandAt = g.wandAt;
  }
  const head = pick(g.head, HEADGEAR);
  if (head && head !== 'auto') o.head = head;
  const face = pick(g.face, FACEGEAR);
  if (face && face !== 'auto') o.face = face;
  const acc = Object.keys(ACCESSORIES).filter((k) => Array.isArray(g.acc) && g.acc.includes(k));
  if (acc.length) o.acc = acc;
  const worn = normalizeWorn(g.worn);
  if (worn) o.worn = worn;
  const garments = normalizeGarments(g.garments);
  if (garments) o.garments = garments;
  // (his headset and his scarf taken off: his head and body drawn bare, operator/rig.js setBare)
  if (g.headset === false) o.headset = false;
  if (g.scarf === false) o.scarf = false;
  // (the pack he took off: put back on as it was, setKitItem)
  if (g.packWas === 'assault' || g.packWas === 'rucksack') o.packWas = g.packWas;
  const limbs = {};
  for (const k of Object.keys(LIMBS)) if (g.limbs?.[k] === 'weak' || g.limbs?.[k] === 'paralysed') limbs[k] = g.limbs[k];
  if (Object.keys(limbs).length) o.limbs = limbs;
  if (g.crutch && (limbs.legL || limbs.legR)) o.crutch = true;
  return Object.keys(o).length ? o : null;
}

const nm = (v, d, lo, hi) => (Number.isFinite(+v) && v !== null && v !== '' ? Math.max(lo, Math.min(hi, +v)) : d);
/** His own sole over his footwear's defaults: { L, W (m), tread (TREADS key), groove (m) } (null: none). */
function normalizeShoe(s) {
  if (!s || typeof s !== 'object') return null;
  const o = {};
  const L = nm(s.L, null, 0.18, 0.42), W = nm(s.W, null, 0.06, 0.22), groove = nm(s.groove, null, 0, 0.02);
  if (L != null) o.L = +L.toFixed(3);
  if (W != null) o.W = +W.toFixed(3);
  if (typeof s.tread === 'string' && TREADS[s.tread]) o.tread = s.tread;
  if (groove != null) o.groove = +groove.toFixed(4);
  return Object.keys(o).length ? o : null;
}
/**
 * The sole an agent leaves in the ground: his footwear type (FOOTWEAR key, 'auto' the uniform's boots)
 * with his own shoe overrides (gear.shoe): { type, sole ('boot'|'shoe'|'bare'), L, W (m), A (m²),
 * tread (TREADS key), groove (m) }. His weight is separate (ai/loadout.js kitMass).
 */
export function footSpecOf(gear) {
  const G = normalizeGear(gear);
  const type = G?.feet && FOOTWEAR[G.feet] ? G.feet : 'auto';
  const F = FOOTWEAR[type];
  const S = G?.shoe ?? {};
  const L = S.L ?? F.L, W = S.W ?? F.W;
  // (the area follows the sole's size: the type's own area × the lengths' scales, no thinner than half)
  const A = (F.A ?? 0.024) * Math.max(0.5, (L / F.L) * (W / F.W));
  const tread = S.tread ?? F.tread ?? 'lugs';
  const groove = S.groove ?? (tread === 'smooth' ? 0 : TREADS[tread]?.depth ?? F.groove ?? 0.005);
  return { type, sole: F.sole ?? 'boot', L, W, A: +A.toFixed(4), tread, groove };
}
/** One library object worn at a point (null: not one): { object, at, name, offset [m], rot [deg], scale }. */
export function normalizeWornItem(w) {
  if (!w || typeof w !== 'object' || !w.object) return null;
  const o = { object: String(w.object).slice(0, 80), at: /^[\w-]{1,32}$/.test(w.at ?? '') ? w.at : 'chest' };
  if (w.name) o.name = String(w.name).slice(0, 60);
  const off = [0, 1, 2].map((k) => +nm(w.offset?.[k], 0, -1, 1).toFixed(4));
  if (off.some((v) => v)) o.offset = off;
  const rot = [0, 1, 2].map((k) => +nm(w.rot?.[k], 0, -360, 360).toFixed(1));
  if (rot.some((v) => v)) o.rot = rot;
  const sc = +nm(w.scale, 1, 0.05, 10).toFixed(3);
  if (sc !== 1) o.scale = sc;
  return o;
}
/** The list (at most MAX_WORN), or null. */
export function normalizeWorn(list) {
  const L = (Array.isArray(list) ? list : []).map(normalizeWornItem).filter(Boolean).slice(0, MAX_WORN);
  return L.length ? L : null;
}
/** His garments of other figures (FEAT-204): [{ object, name }], one an object, at most MAX_GARMENTS, or null. */
export function normalizeGarments(list) {
  const L = (Array.isArray(list) ? list : [])
    .map((w) => (typeof w === 'string' ? { object: w } : w))
    .filter((w) => w && typeof w === 'object' && w.object)
    .map((w) => ({ object: String(w.object).slice(0, 80), ...(w.name ? { name: String(w.name).slice(0, 60) } : {}) }))
    .filter((w, i, A) => A.findIndex((q) => q.object === w.object) === i)
    .slice(0, MAX_GARMENTS);
  return L.length ? L : null;
}

/* ---------------------------------------------------------------- what an object is made of (FEAT-198 e) */

/**
 * Per damage class the share a layer of a stuff stops (a helmet's shell, a worn plate): the default for what an
 * object's parts are made of when its kit item has no table of its own.
 */
export const STUFF_STOP = {
  metal: { cut: 0.93, pierce: 0.75, blunt: 0.35, arrow: 0.85, pistol: 0.35, rifle: 0.04, fragment: 0.7 },
  wood: { cut: 0.5, pierce: 0.35, blunt: 0.2, arrow: 0.5, pistol: 0.05, rifle: 0, fragment: 0.3 },
  hard: { cut: 0.35, pierce: 0.2, blunt: 0.1, arrow: 0.3, pistol: 0.02, rifle: 0, fragment: 0.25 },
  soft: { cut: 0.15, pierce: 0.05, blunt: 0.1, arrow: 0.1, pistol: 0, rifle: 0, fragment: 0.1 },
};
const STUFF_OF = { steel: 'metal', aluminium: 'metal', copper: 'metal', brass: 'metal', wood: 'wood', oak: 'wood', pine: 'wood', plastic: 'hard', ceramic: 'hard', glass: 'hard', stone: 'hard', bone: 'hard', rubber: 'soft', foam: 'soft', fabric: 'soft', cotton: 'soft', polyester: 'soft', paper: 'soft', wax: 'soft' };
/**
 * What a library entry says of itself as worn gear: { kg (its own, else mass: its solid mass, passed in; else null),
 * stop (by its armour parts' stuff: role or hit 'armour'; else its parts' hardest unless all soft), metal, glass (a
 * lens), materials }; null without parts.
 */
export function objectStats(entry, { mass = null } = {}) {
  const parts = entry?.parts ?? [];
  if (!parts.length) return null;
  const mats = parts.map((p) => p.material ?? 'wood');
  const armour = parts.filter((p) => p.phys?.role === 'armour' || p.phys?.hit === 'armour');
  const rank = { metal: 3, wood: 2, hard: 1, soft: 0 };
  const stuffs = (armour.length ? armour : parts).map((p) => STUFF_OF[p.material] ?? 'soft');
  const best = stuffs.reduce((a, b) => (rank[b] > rank[a] ? b : a), 'soft');
  const kg = Number.isFinite(+entry.kg) && entry.kg !== null && entry.kg > 0 ? +entry.kg : Number.isFinite(mass) && mass > 0 ? +mass.toFixed(3) : null;
  return { kg, stop: armour.length ? { ...STUFF_STOP[best] } : null, metal: best === 'metal', glass: mats.includes('glass'), materials: [...new Set(mats)] };
}
/**
 * Where the kit reads a library object's stats (set by operator/wornObjects.js in the page: the registry's entry and
 * its solid mass); null: the tables only.
 */
export const OBJECT_INFO = { of: null };
export const objectInfo = (id) => {
  try {
    return id && OBJECT_INFO.of ? OBJECT_INFO.of(id) : null;
  } catch {
    return null;
  }
};
/** A kit item's object (KIT_OBJECTS) by table and key, or null. */
export const kitObject = (table, key) => KIT_OBJECTS[table]?.[key] ?? null;
/** A kit item's kg: its object's own when it says (FEAT-198 e), else the table's. */
const itemKg = (table, key, kg) => objectInfo(kitObject(table, key)?.object)?.kg ?? kg;

/** His looks' marks on the skin: tattoos placed and scaled [{ at, design, image, scale, rot, colour }] (null: none). */
export function normalizeMarks(list) {
  if (!Array.isArray(list)) return null;
  const out = list
    .filter((t) => t && MARK_SPOTS[t.at] && (TATTOOS[t.design] || imageOk(t.image)))
    .slice(0, 8)
    .map((t) => ({
      at: t.at,
      design: TATTOOS[t.design] ? t.design : 'image',
      ...(imageOk(t.image) ? { image: imageOk(t.image) } : {}),
      scale: Math.max(0.3, Math.min(2.5, Number.isFinite(+t.scale) ? +t.scale : 1)),
      rot: Math.max(-180, Math.min(180, Number.isFinite(+t.rot) ? +t.rot : 0)),
      ...(hexOk(t.colour) ? { colour: hexOk(t.colour) } : {}),
      ...(t.text ? { text: String(t.text).slice(0, 16) } : {}),
    }));
  return out.length ? out : null;
}

/* ---------------------------------------------------------------- what it weighs, what it does */

/** The gear's items and their weight: [[label, kg]]. */
export function gearItems(g) {
  const G = normalizeGear(g);
  if (!G) return [];
  const out = [];
  const add = (label, kg) => kg > 0 && out.push([label, +kg.toFixed(2)]);
  if (G.offhand) add(`${HAND_WEAPONS[G.offhand].label} (other hand)`, OFFHAND_KG[G.offhand] ?? 1);
  if (G.shield) add(`${SHIELD_KINDS[G.shield].label}, ${SHIELD_MATS[G.shieldMat ?? SHIELD_KINDS[G.shield].mat ?? 'wood'].label.toLowerCase()}`, shieldKg(G.shield, G.shieldMat));
  for (const t of G.tools ?? []) add(`${TOOLS[t.id].label} (${t.at === 'hand' ? 'in the hand' : 'on the belt'})`, TOOLS[t.id].kg);
  for (const a of G.armour ?? []) add(ARMOUR_LAYERS[a].label, ARMOUR_LAYERS[a].kg);
  if (G.over) add(OVER[G.over].label, OVER[G.over].kg);
  if (G.feet) add(`${FOOTWEAR[G.feet].label} (for the boots)`, FOOTWEAR[G.feet].kg - FOOTWEAR.auto.kg);
  if (G.wand) add(WANDS[G.wand].label, WANDS[G.wand].kg);
  if (G.head) add(HEADGEAR[G.head].label, itemKg('head', G.head, HEADGEAR[G.head].kg));
  if (G.face) add(FACEGEAR[G.face].label, itemKg('face', G.face, FACEGEAR[G.face].kg));
  for (const a of G.acc ?? []) add(ACCESSORIES[a].label, itemKg('acc', a, ACCESSORIES[a].kg));
  for (const w of G.worn ?? []) add(`${w.name ?? w.object} (worn: ${w.at})`, objectInfo(w.object)?.kg ?? 0.2);
  for (const w of G.garments ?? []) add(`${w.name ?? w.object} (a garment)`, objectInfo(w.object)?.kg ?? 0.6);
  if (G.crutch) add('A crutch', 1.2);
  // (barefoot or sandals: less than the uniform's boots, a negative item)
  if (G.feet && FOOTWEAR[G.feet].kg < FOOTWEAR.auto.kg) out.push([`${FOOTWEAR[G.feet].label} (for the boots)`, +(FOOTWEAR[G.feet].kg - FOOTWEAR.auto.kg).toFixed(2)]);
  return out;
}
/** A second weapon's kg (ai/loadout.js PRIMARY's, kept here as numbers: no import back). */
export const OFFHAND_KG = { dagger: 0.4, shuriken: 0.15, machete: 0.6, shortsword: 1.0, gladius: 0.9, sabre: 1.0, wakizashi: 0.7, handAxe: 0.9, mace: 1.4 };

/** The damage class of a weapon kind (sim/wounds.js WEAPONS key; 'bullet' a rifle round). */
export const WEAPON_CLASS = {
  knife: 'cut', dagger: 'pierce', shard: 'cut', glass: 'cut', machete: 'cut', longsword: 'cut', katana: 'cut', sabre: 'cut', shortsword: 'cut', twoHander: 'cut', wakizashi: 'cut', handAxe: 'cut', battleAxe: 'cut', warAxe: 'cut', halberd: 'cut',
  rapier: 'pierce', spear: 'pierce', pike: 'pierce', gladius: 'pierce', bannerSpear: 'pierce', shuriken: 'pierce',
  goedendag: 'blunt', mace: 'blunt', warHammer: 'blunt', fist: 'blunt', hail: 'blunt',
  arrow: 'arrow', bolt: 'arrow', pistol: 'pistol', carbine: 'pistol', shotgun: 'pistol', rifle: 'rifle', bullet: 'rifle', mg: 'rifle', marksman: 'rifle', fragment: 'fragment',
};
export const classOf = (kind) => WEAPON_CLASS[kind] ?? 'rifle';

/**
 * His armour layers as zones (ai/loadout.js armourPen reads them as an armour level of its own): { zone: { pen:
 * { kind: the chance a blow of it gets through every layer there }, dmg } } or null (no layer).
 */
export function gearZones(g) {
  const L = normalizeGear(g)?.armour;
  if (!L) return null;
  const Z = {};
  for (const zone of ['torso', 'armL', 'armR', 'legL', 'legR']) {
    const on = L.filter((k) => ARMOUR_LAYERS[k].zones.includes(zone));
    if (!on.length) continue;
    const pen = {};
    for (const kind of Object.keys(WEAPON_CLASS)) pen[kind] = +on.reduce((p, k) => p * (1 - (ARMOUR_LAYERS[k].stop[classOf(kind)] ?? 0)), 1).toFixed(4);
    Z[zone] = { pen, dmg: +on.reduce((d, k) => d * ARMOUR_LAYERS[k].dmg, 1).toFixed(3), layers: on };
  }
  return Object.keys(Z).length ? Z : null;
}
/** The chance a blow of `kind` gets through his headgear (null: nothing on his head that protects). */
export function headPen(head, kind, own = null) {
  const S = own ?? HEADGEAR[head]?.stop;
  return S ? 1 - (S[classOf(kind)] ?? 0) : null;
}

/**
 * What his limbs leave him: { speed (× his paces), climb (can he climb: two working arms), ropes, twoHands (both
 * hands on a weapon), oneHand ('L' | 'R' | null: the only hand that works), grip (× a weapon's handling), crawl, label }.
 */
export function limbEffects(g) {
  const L = normalizeGear(g)?.limbs ?? {};
  const crutch = !!normalizeGear(g)?.crutch;
  const v = (k) => (L[k] === 'paralysed' ? 1 : L[k] === 'weak' ? 0.4 : 0);
  const legs = v('legL') + v('legR');
  const arms = v('armL') + v('armR');
  let speed = legs >= 2 ? 0.12 : legs >= 1 ? (crutch ? 0.55 : 0.38) : legs > 0 ? 0.75 + 0.1 * (1 - legs) : 1;
  if (legs > 0 && legs < 1 && crutch) speed = Math.min(1, speed + 0.08);
  const deadArm = L.armL === 'paralysed' ? 'L' : L.armR === 'paralysed' ? 'R' : null;
  const both = L.armL === 'paralysed' && L.armR === 'paralysed';
  const parts = Object.entries(L).map(([k, s]) => `${LIMBS[k].toLowerCase()} ${s}`);
  return {
    speed: +speed.toFixed(3),
    climb: arms === 0 && legs < 1,
    ropes: arms === 0 && legs <= 0.4,
    twoHands: !deadArm,
    oneHand: both ? null : deadArm ? (deadArm === 'L' ? 'R' : 'L') : null,
    noHands: both,
    // (a weak arm: a weaker grip, the weapon's handling worse)
    grip: +(1 - 0.35 * arms).toFixed(3),
    crawl: legs >= 2,
    crutch,
    label: parts.length ? `${parts.join(', ')}${crutch ? ', on a crutch' : ''}` : 'every limb sound',
  };
}

/**
 * Put the gear's effects on a man of the world (ai/loadout.js applyKit calls it with his complete kit): his armour's
 * zones (m.gearArmour), his headgear (m.headgear, m.helmet when it protects), his shield (m.shield: what the shared
 * hit reads), his limbs (m.limbs: his paces and his climbing), his tools (m.tools: what they let him do; a lantern or
 * a torch a light, a rope a coil, a crowbar a way through a door), his wand, his view (m.fovK). Returns m.
 */
export function applyGear(m, kit) {
  const G = normalizeGear(kit?.gear);
  m.gearArmour = gearZones(G);
  m.headgear = G?.head ?? null;
  // (what protects his head: the table's, else what the object on it is made of (its armour parts' stuff, FEAT-198 e))
  const headObj = (G?.head && kitObject('head', G.head)?.object) || (G?.worn ?? []).find((w) => w.at === 'head')?.object || null;
  const headStop = HEADGEAR[G?.head]?.stop ? null : objectInfo(headObj)?.stop ?? null;
  if (headStop) m.headStop = headStop;
  else delete m.headStop;
  if (G?.head && (HEADGEAR[G.head].stop || headStop)) m.helmet = true;
  else if (G?.head === 'none' || G?.head === 'cap' || G?.head === 'hat' || G?.head === 'hood') m.helmet = false;
  m.facegear = G?.face ?? null;
  if (G?.face === 'gasMask') m.maskOn ??= true;
  // (glasses: a splash in his eyes stopped by the lenses)
  if (FACEGEAR[G?.face]?.glasses) m.eyesShielded = true;
  else delete m.eyesShielded;
  const view = (HEADGEAR[G?.head]?.view ?? 1) * (FACEGEAR[G?.face]?.view ?? 1);
  if (view < 1) m.fovK = view;
  else delete m.fovK;
  if (G?.shield) {
    const S = SHIELD_KINDS[G.shield];
    m.shield = { kind: G.shield, mat: G.shieldMat ?? S.mat ?? 'wood', w: S.w, h: S.h, cover: S.cover, block: S.block, boss: S.boss };
  } else if (m.shield && typeof m.shield === 'object' && m.shield.kind) delete m.shield;
  const X = limbEffects(G);
  if (G?.limbs) {
    m.limbs = X;
    m.limbK = X.speed;
    if (m.paceK) m.paceK = { walk: m.paceK.walk * X.speed, run: m.paceK.run * X.speed };
    else m.paceK = { walk: X.speed, run: X.speed };
    if (m.mob) m.mob = { ...m.mob, walk: m.mob.walk * X.speed, run: m.mob.run * X.speed, sprint: m.mob.sprint * X.speed, climb: X.climb ? m.mob.climb : 0, ropeClimb: m.mob.ropeClimb && X.ropes };
    if (X.crawl) m.crawling = true;
  } else delete m.limbs;
  const tools = G?.tools ?? [];
  if (tools.length) {
    m.tools = Object.fromEntries(tools.map((t) => [t.id, t.at]));
    if (m.tools.lantern || m.tools.torch) m.light ??= true;
    if (m.tools.rope) m.ropes ??= 1;
    if (m.tools.crowbar) m.pry = true;
    if (m.tools.pickaxe || m.tools.shovel) m.dig = true;
  } else delete m.tools;
  if (G?.wand) (m.wand = G.wand), (m.spellFocus = WANDS[G.wand].focus);
  else delete m.wand;
  if (G?.feet) m.footNoise = FOOTWEAR[G.feet].noise;
  // (his footwear on the ground: the sole's size, shape, tread and grooves, sim/groundMarks.js)
  m.foot = footSpecOf(G);
  m.sole = m.foot.sole;
  if (G?.offhand) m.offhand = G.offhand;
  else delete m.offhand;
  return m;
}

/* ---------------------------------------------------------------- the shield in the way */

const unit = (v) => {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};
/**
 * Does his shield take a hit coming along dir (unit, world) at the zone? It is on his left arm before him: what comes
 * from his front half (the left side more) and at a zone it covers (a buckler little, a tower shield nearly all of him)
 * meets it. A missile (kind bullet, arrow, bolt, fragment...: v m/s, E J) goes through the one impact model
 * (sim/ballistics.js resolveImpact) by the shield's face and plies, longer the slanter; a blade or a blow is blocked by
 * his block chance (his skill: skillK). → { outcome: 'glance' | 'stuck' | 'through' | 'blocked', E, dir } or null
 * (the shield is not in its way).
 */
export function shieldStrike(m, zone, kind, dir, { v = null, E = null, rand = Math.random, skillK = 1, melee = false } = {}) {
  const S = m?.shield;
  if (!S || m.dead || m.shieldDown) return null;
  const yaw = m.yaw ?? 0;
  const f = [Math.sin(yaw), 0, Math.cos(yaw)];
  const d = unit(dir);
  // (towards him from his front: −d along his facing; from his left (+x of his frame: the shield arm) more)
  const facing = -(d[0] * f[0] + d[2] * f[2]);
  const left = [Math.cos(yaw), 0, -Math.sin(yaw)];
  const side = -(d[0] * left[0] + d[2] * left[2]);
  const cosA = facing + 0.35 * side;
  if (cosA < 0.25) return null;
  const covers = { torso: 1, armL: 1, head: S.h >= 1 ? 0.7 : 0.35, armR: 0.25, legL: S.h >= 0.9 ? 0.8 : 0.3, legR: S.h >= 0.9 ? 0.6 : 0.2 }[zone] ?? 0.3;
  if (melee) {
    const p = Math.min(0.92, S.block * skillK * covers * Math.min(1, cosA + 0.2));
    return rand() < p ? { outcome: 'blocked', E: 0, dir: null } : null;
  }
  if (rand() > Math.min(0.97, S.cover * covers * Math.min(1, cosA * 1.25))) return null;
  const M = SHIELD_MATS[S.mat] ?? SHIELD_MATS.wood;
  const boss = rand() < (S.boss ?? 0);
  const n = [f[0] * 0.95 + left[0] * 0.3, 0, f[2] * 0.95 + left[2] * 0.3];
  const N = unit(n);
  const cos = Math.max(0.15, -(d[0] * N[0] + d[1] * N[1] + d[2] * N[2]));
  const layer = Object.assign(M.layers.map(([c, t]) => [c, (t * (boss ? 2 : 1)) / cos]), { open: true });
  const vv = v ?? MISSILE_V[kind] ?? 900;
  const EE = E ?? MISSILE_E[kind] ?? 1750;
  const R = resolveImpact({ cls: boss ? 'metal' : M.face, d, n: N, v: vv, E: EE, layer, rand });
  if (R.outcome === 'ricochet') return { outcome: 'glance', E: R.E, dir: R.dir };
  if (R.outcome === 'penetrate' && R.E > 20) return { outcome: 'through', E: R.E, dir: R.dir, k: R.E / EE };
  return { outcome: 'stuck', E: 0, dir: null };
}
/** A missile's speed (m/s) and energy (J) by its kind, when the hit does not say (sim/wounds.js shoot's kinds). */
export const MISSILE_V = { rifle: 900, bullet: 900, mg: 820, marksman: 800, carbine: 400, pistol: 360, shotgun: 400, arrow: 50, bolt: 60, fragment: 600, stone: 30, hail: 25, shuriken: 22 };
export const MISSILE_E = { rifle: 1750, bullet: 1750, mg: 3300, marksman: 3400, carbine: 550, pistol: 500, shotgun: 2500, arrow: 80, bolt: 120, fragment: 150, stone: 22, hail: 3, shuriken: 36 };

/* ---------------------------------------------------------------- examples */

/**
 * Kitted agents to start from (the showcase `armoury`, the agent presets): a kit's primary and gear, the
 * archetype he is deployed as, a few looks.
 */
export const KIT_EXAMPLES = {
  crusader: { name: 'Crusader', archetype: 'knight', kit: { primary: 'longsword', armour: 'none', helmet: false, gear: { armour: ['gambeson', 'mail', 'breastplate', 'plateArms', 'plateLegs'], head: 'greatHelm', shield: 'heater', shieldMat: 'ironRim', shieldPaint: '#f2efe6', shieldPaint2: '#b3161b', shieldDesign: 'cross', over: 'surcoat', overColour: '#f2efe6', sheath: 'hip', acc: ['belt'] } }, looks: { beard: 'full' } },
  viking: { name: 'Viking', archetype: 'knight', kit: { primary: 'battleAxe', armour: 'none', helmet: false, gear: { armour: ['gambeson', 'mail'], metal: 'iron', head: 'nasal', shield: 'round', shieldMat: 'ironRim', shieldPaint: '#1f3d7a', shieldPaint2: '#d9c27a', shieldDesign: 'quartered', over: 'cloak', overColour: '#5a3a24', tools: [{ id: 'flask' }], feet: 'riding', acc: ['belt', 'pouch'] } }, looks: { hair: 'long', beard: 'full', hairColour: '#b5651d' } },
  samuraiPair: { name: 'Two-sword samurai', archetype: 'samurai', kit: { primary: 'katana', gear: { offhand: 'wakizashi', armour: ['lamellar'], metal: 'blackened', sheath: 'hip', feet: 'sandals' } } },
  halberdier: { name: 'Halberdier', archetype: 'knight', kit: { primary: 'halberd', armour: 'none', helmet: false, gear: { armour: ['gambeson', 'breastplate'], head: 'nasal', over: 'tabard', overColour: '#2c4a8a', feet: 'combat' } } },
  flemish: { name: 'Flemish militiaman', archetype: 'knight', kit: { primary: 'goedendag', armour: 'none', helmet: false, gear: { armour: ['gambeson'], head: 'cap', over: 'tabard', overColour: '#c9a227', shield: 'buckler', shieldMat: 'steel', tools: [{ id: 'pouch' }] } } },
  crossbowman: { name: 'Crossbowman', archetype: 'knight', kit: { primary: 'crossbow', armour: 'none', helmet: false, gear: { armour: ['gambeson'], head: 'nasal', shield: 'tower', shieldMat: 'wood', shieldPaint: '#6b1f1f', shieldPaint2: '#e8d7a5', shieldDesign: 'chevron', sheath: 'hip', offhand: 'dagger', tools: [{ id: 'pouch' }] } } },
  riot: { name: 'Riot officer', archetype: 'soldier', kit: { primary: 'pistol', sidearm: 'none', armour: 'soft', helmet: true, pack: 'none', gear: { shield: 'riot', face: 'gasMask', tools: [{ id: 'radio' }], acc: ['belt'] } } },
  miner: { name: 'Miner', archetype: 'soldier', kit: { primary: 'none', sidearm: 'none', armour: 'none', helmet: false, pack: 'none', radio: 'none', knife: false, gear: { head: 'cap', tools: [{ id: 'pickaxe', at: 'hand' }, { id: 'lantern' }, { id: 'shovel' }, { id: 'flask' }, { id: 'rope' }], feet: 'combat', acc: ['belt'] } } },
  wizard: { name: 'Wizard', archetype: 'magician', kit: { primary: 'none', gear: { wand: 'staff', over: 'cloak', overColour: '#2b1f4a', acc: ['pouch'], feet: 'sandals' } }, looks: { beard: 'full', age: 0.9, hairColour: '#d8d8d8', jewellery: ['ring', 'necklace'] } },
  veteran: { name: 'Veteran (one arm, a limp)', archetype: 'soldier', kit: { primary: 'pistol', sidearm: 'none', armour: 'none', helmet: false, pack: 'none', gear: { limbs: { armL: 'paralysed', legR: 'weak' }, crutch: true, head: 'hat', over: 'mantle', overColour: '#3d3a33' } }, looks: { age: 0.75, marks: [{ at: 'foreArmR', design: 'anchor', scale: 1.2 }, { at: 'neck', design: 'stars', scale: 0.8 }] } },
  reveller: { name: 'Carnival reveller', archetype: 'soldier', kit: { primary: 'rapier', sidearm: 'none', armour: 'none', helmet: false, pack: 'none', gear: { offhand: 'dagger', face: 'carnival', head: 'hat', over: 'mantle', overColour: '#7a1630', feet: 'riding' } }, looks: { jewellery: ['earrings', 'nose', 'brow', 'bracelet'], freckles: 0.6 } },
  shaman: { name: 'Shaman', archetype: 'magician', kit: { primary: 'none', gear: { wand: 'wand', face: 'ritual', tools: [{ id: 'torch', at: 'hand' }], feet: 'barefoot', acc: ['pouch'] } }, looks: { marks: [{ at: 'chest', design: 'tribal', scale: 1.6 }, { at: 'upperArmL', design: 'tribal', scale: 1 }, { at: 'upperArmR', design: 'tribal', scale: 1 }] } },
  raider: { name: 'Raider (dual axes)', archetype: 'knight', kit: { primary: 'handAxe', armour: 'none', helmet: false, gear: { offhand: 'handAxe', face: 'balaclava', armour: ['gambeson'], feet: 'combat', acc: ['belt', 'pouch'] } } },
  standard: { name: 'Standard-bearer', archetype: 'knight', kit: { primary: 'bannerSpear', armour: 'none', helmet: false, gear: { banner: '#b3161b', armour: ['mail'], head: 'nasal', shield: 'kite', shieldMat: 'hide', shieldPaint: '#b3161b', shieldPaint2: '#e9c95a', shieldDesign: 'dragon', over: 'surcoat', overColour: '#b3161b' } } },
  climber: { name: 'Climber', archetype: 'soldier', kit: { primary: 'none', sidearm: 'none', armour: 'none', helmet: false, pack: 'none', radio: 'none', knife: false, gear: { feet: 'climbing', acc: ['harness', 'chalkBag'], tools: [{ id: 'rope' }] } }, looks: { freckles: 0.4, jewellery: ['studs'] } },
  ninja: { name: 'Ninja', archetype: 'ninja', kit: { primary: 'shuriken', sidearm: 'none', armour: 'none', helmet: false, pack: 'none', radio: 'none', nvg: false, frag: 0, smoke: 0, flash: 0, knife: false, torch: false, gear: { head: 'hood', face: 'balaclava', tools: [{ id: 'rope' }, { id: 'pouch' }], feet: 'climbing', acc: ['belt', 'pouch'] } } },
};
