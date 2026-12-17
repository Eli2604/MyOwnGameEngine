/**
 * Melee and polearm kit weapons as objects of pieces (extracted from code: the shapes
 * operator/kitGear.js weaponModel draws for HAND_WEAPONS in ai/agentKit.js, and the kg
 * ai/loadout.js PRIMARY keeps). One file per group under objects/kit/; objects/examples.js
 * spreads these into OBJECT_EXAMPLES. Axes are metres, lengths along +x unless a piece
 * says otherwise; y is up. Pieces get their tag ('gear') from the hint of their name
 * (objects/pieces.js HINTS) and their physics from the region's phys.
 */
import { mergeAll, pbox, pcyl, psph, pcone, pcaps, BLADE, METAL, GRIP, WOODPART, STEEL, DARKSTEEL, BRASS, WOOD } from './pieceHelpers.js';

const R90 = [0, 0, Math.PI / 2]; // turn +y (a cylinder's axis) onto +x
const r2 = (v) => Math.round(v * 100) / 100;

/** The arming (short) sword: Blade, Guard, Grip, Pommel. */
export function shortSwordMesh() {
  return mergeAll([
    pbox('Blade', 0.52, 0.045, 0.008, 0.33, 0, 0, STEEL, 'steel', BLADE),
    pcone('Blade tip', 0.09, 0.045, 0.008, 0.635, 0, 0, STEEL, 'steel', BLADE, [0, 0, -Math.PI / 2]),
    pbox('Crossguard', 0.03, 0.2, 0.02, 0.055, 0, 0, BRASS, 'brass', METAL),
    pcaps('Grip', 0.025, 0.11, 0.025, -0.045, 0, 0, '#3a2418', 'wood', GRIP, R90),
    psph('Pommel', 0.035, 0.035, 0.035, -0.115, 0, 0, BRASS, 'brass', METAL),
  ]);
}

/** The longsword (hand-and-a-half): a longer blade and grip. */
export function longswordMesh() {
  return mergeAll([
    pbox('Blade', 0.78, 0.055, 0.01, 0.45, 0, 0, STEEL, 'steel', BLADE),
    pcone('Blade tip', 0.11, 0.055, 0.01, 0.895, 0, 0, STEEL, 'steel', BLADE, [0, 0, -Math.PI / 2]),
    pbox('Crossguard', 0.035, 0.24, 0.025, 0.05, 0, 0, BRASS, 'brass', METAL),
    pcaps('Grip', 0.028, 0.2, 0.028, -0.07, 0, 0, '#3a2418', 'wood', GRIP, R90),
    psph('Pommel', 0.04, 0.04, 0.04, -0.19, 0, 0, BRASS, 'brass', METAL),
  ]);
}

/** The dagger (a fighting knife): short blade, grip, pommel. */
export function daggerMesh() {
  return mergeAll([
    pbox('Blade', 0.2, 0.035, 0.007, 0.14, 0, 0, STEEL, 'steel', BLADE),
    pcone('Blade tip', 0.06, 0.035, 0.007, 0.27, 0, 0, STEEL, 'steel', BLADE, [0, 0, -Math.PI / 2]),
    pbox('Crossguard', 0.02, 0.09, 0.015, 0.03, 0, 0, BRASS, 'brass', METAL),
    pcaps('Grip', 0.022, 0.1, 0.022, -0.035, 0, 0, '#3a2418', 'wood', GRIP, R90),
    psph('Pommel', 0.028, 0.028, 0.028, -0.095, 0, 0, BRASS, 'brass', METAL),
  ]);
}

/** The katana: a curved blade (three segments), round guard, wrapped grip. */
export function katanaMesh() {
  const tilt = 0.09;
  return mergeAll([
    pbox('Blade', 0.34, 0.03, 0.006, 0.24, 0.015, 0, STEEL, 'steel', BLADE, [0, 0, tilt]),
    pbox('Blade', 0.34, 0.03, 0.006, 0.56, 0.05, 0, STEEL, 'steel', BLADE, [0, 0, tilt * 2.2]),
    pbox('Blade', 0.26, 0.03, 0.006, 0.84, 0.11, 0, STEEL, 'steel', BLADE, [0, 0, tilt * 3.4]),
    pcyl('Tsuba', 0.075, 0.075, 0.008, 0.06, 0, 0, '#2b2118', 'wood', METAL, R90),
    pcaps('Grip', 0.026, 0.24, 0.026, -0.06, 0, 0, '#26313d', 'fabric', GRIP, R90),
    psph('Pommel', 0.032, 0.032, 0.032, -0.19, 0, 0, BRASS, 'brass', METAL),
  ]);
}

/** The spear: head (point, socket), shaft and butt cap. */
export function spearMesh() {
  return mergeAll([
    pcone('Spearhead', 0.075, 0.28, 0.02, 2.02, 0, 0, STEEL, 'steel', BLADE, [0, 0, -Math.PI / 2]),
    pcyl('Socket', 0.035, 0.035, 0.2, 1.8, 0, 0, DARKSTEEL, 'steel', METAL, R90),
    pcyl('Shaft', 0.028, 0.028, 1.7, 0.9, 0, 0, WOOD, 'wood', WOODPART, R90),
    pcyl('Butt cap', 0.032, 0.032, 0.1, 0.02, 0, 0, DARKSTEEL, 'steel', METAL, R90),
  ]);
}

/** The halberd: axe blade, spike and beak on a long shaft. */
export function halberdMesh() {
  return mergeAll([
    pbox('Axe blade', 0.3, 0.34, 0.01, -0.28, 0.1, 0, STEEL, 'steel', BLADE),
    pcone('Spike', 0.035, 0.45, 0.035, 0.28, 0, 0, STEEL, 'steel', BLADE, [0, 0, -Math.PI / 2]),
    pbox('Beak', 0.24, 0.04, 0.012, -0.24, 0.1, 0, STEEL, 'steel', BLADE),
    pcyl('Shaft', 0.032, 0.032, 2.0, -0.15, -0.1, 0, WOOD, 'wood', WOODPART, R90),
    pcyl('Butt cap', 0.036, 0.036, 0.1, -1.12, -0.1, 0, DARKSTEEL, 'steel', METAL, R90),
  ]);
}

/** The hand axe: head (bit, eye, poll) on a short haft. */
export function handAxeMesh() {
  return mergeAll([
    pbox('Axe bit', 0.2, 0.16, 0.03, 0.14, 0.12, 0, STEEL, 'steel', BLADE),
    pbox('Axe eye', 0.09, 0.09, 0.045, 0, 0.12, 0, DARKSTEEL, 'steel', METAL),
    pbox('Poll', 0.08, 0.07, 0.04, -0.08, 0.12, 0, DARKSTEEL, 'steel', METAL),
    pcyl('Haft', 0.03, 0.03, 0.45, 0, -0.12, 0, WOOD, 'wood', WOODPART),
  ]);
}

/** The flanged mace: head with flanges on a haft. */
export function maceMesh() {
  return mergeAll([
    pcyl('Mace head', 0.055, 0.055, 0.16, 0, 0.28, 0, DARKSTEEL, 'steel', { role: 'metal part', hit: 'armour' }),
    psph('Mace cap', 0.06, 0.06, 0.06, 0, 0.38, 0, STEEL, 'steel', METAL),
    pcyl('Haft', 0.026, 0.026, 0.35, 0, 0.02, 0, '#3a2418', 'wood', GRIP),
  ]);
}

/** The bow: limbs (two curved pieces), grip and string. */
export function bowMesh() {
  const parts = [pcaps('Grip', 0.035, 0.035, 0.18, 0, 0, 0, '#3a2418', 'wood', GRIP)];
  for (const s of [1, -1]) {
    parts.push(pcaps('Bow limb', 0.03, 0.03, 0.62, -0.14, s * 0.38, 0, WOOD, 'wood', WOODPART, [0, 0, s * 0.42]));
    parts.push(pbox('Bowstring', 0.008, 0.008, 0.012, -0.27, s * 0.34, 0, '#d9d5cc', 'cotton', { role: 'body', hit: 'weak', body: 'spring' }));
  }
  return mergeAll(parts);
}

/** The rifle (moved here unchanged: Stock, Barrel, Magazine). */
export function rifleMesh() {
  return mergeAll([
    pbox('Stock', 0.28, 0.14, 0.05, -0.2, 0.02, 0, '#7a4a28', 'wood', { role: 'body', hit: 'weak' }),
    pcyl('Barrel', 0.04, 0.55, 0.04, 0.22, 0.08, 0, '#3a3d42', 'steel', { role: 'metal part', hit: 'armour' }),
    pbox('Magazine', 0.05, 0.14, 0.035, 0.05, -0.06, 0, '#2e3034', 'steel', { role: 'metal part', hit: 'normal' }),
  ]);
}

/** The pistol: Slide, Frame, Grip, Magazine. */
export function pistolMesh() {
  return mergeAll([
    pbox('Slide', 0.19, 0.035, 0.03, 0.02, 0.055, 0, DARKSTEEL, 'steel', METAL),
    pbox('Frame', 0.16, 0.03, 0.028, 0, 0.02, 0, '#2e3034', 'steel', METAL),
    pbox('Grip', 0.04, 0.11, 0.032, -0.05, -0.045, 0, '#241a12', 'plastic', { role: 'handle', hit: 'normal' }),
    pbox('Magazine', 0.035, 0.05, 0.024, -0.05, -0.115, 0, STEEL, 'steel', METAL),
  ]);
}

/** The crossbow: prod (arms), tiller, stirrup and bolt groove. */
export function crossbowMesh() {
  return mergeAll([
    pbox('Prod', 0.9, 0.035, 0.03, 0.3, 0, 0, '#3a2418', 'wood', WOODPART),
    pbox('Tiller', 0.55, 0.045, 0.045, -0.05, 0, 0, WOOD, 'wood', WOODPART),
    pbox('Stirrup', 0.03, 0.12, 0.1, 0.28, -0.07, 0, DARKSTEEL, 'steel', METAL),
    pbox('Bolt groove', 0.4, 0.012, 0.02, 0.05, 0.028, 0, '#2b2118', 'wood', WOODPART),
  ]);
}

/** The shuriken: a four-point throwing star, flat steel with a hole in the middle. */
export function shurikenMesh() {
  const parts = [];
  for (let k = 0; k < 4; k++) {
    const a = (k * Math.PI) / 2;
    parts.push(pcone('Shuriken point', 0.11, 0.028, 0.012, Math.cos(a) * 0.045, Math.sin(a) * 0.045, 0, STEEL, 'steel', BLADE, [0, 0, a - Math.PI / 2]));
  }
  parts.push(pcyl('Shuriken hub', 0.05, 0.05, 0.012, 0, 0, 0, STEEL, 'steel', METAL));
  return mergeAll(parts);
}

/** kg per weapon (PRIMARY ai/loadout.js / OFFHAND_KG ai/agentKit.js). */
export const WEAPON_KG = { shortsword: 1.0, longsword: 1.4, dagger: 0.4, shuriken: 0.15, katana: 1.3, spear: 2.0, halberd: 3.2, handAxe: 0.9, mace: 1.4, bow: 0.7, rifle: 4.2, pistol: 1.0, crossbow: 3.0 };

/** The recipes (id, name, tags, kind, kg, notes, mesh) for objects/examples.js to spread. */
export const WEAPON_EXAMPLES = [
  { id: 'kit/weapons/short-sword', name: 'Short sword', tags: ['gear', 'weapon', 'sword', 'steel'], kind: 'gear', kg: WEAPON_KG.shortsword, notes: 'Gear as an object of pieces: Blade, Blade tip, Crossguard, Grip and Pommel (each with its material and hit physics); a hand weapon an agent holds, carries on his hip or in the other hand.', mesh: shortSwordMesh },
  { id: 'kit/weapons/longsword', name: 'Longsword', tags: ['gear', 'weapon', 'sword', 'steel'], kind: 'gear', kg: WEAPON_KG.longsword, notes: 'A two-handed longsword as an object of pieces: Blade, Blade tip, Crossguard, Grip and Pommel. The hand-and-a-half sword of HAND_WEAPONS.', mesh: longswordMesh },
  { id: 'kit/weapons/dagger', name: 'Dagger', tags: ['gear', 'weapon', 'knife', 'steel'], kind: 'gear', kg: WEAPON_KG.dagger, notes: 'A fighting knife as an object of pieces: Blade, Blade tip, Crossguard, Grip and Pommel; thrown or held in the offhand.', mesh: daggerMesh },
  { id: 'kit/weapons/katana', name: 'Katana', tags: ['gear', 'weapon', 'sword', 'steel'], kind: 'gear', kg: WEAPON_KG.katana, notes: 'A katana as an object of pieces: a curved Blade in three pieces, Tsuba, Grip and Pommel; the companion wakizashi is a second hand weapon (DUAL_PAIRS).', mesh: katanaMesh },
  { id: 'kit/weapons/sword-grip', name: 'Sword grip', tags: ['gear', 'grip', 'sword'], kind: 'gear', kg: 0.1, notes: 'A sword or dagger grip as its own piece object: a wrapped Grip (Capsule) you can absorb into any sword (objects/pieces.js absorbObject pattern); its material decides what its leather does in fire and wear.', mesh: () => mergeAll([pcaps('Grip', 0.028, 0.028, 0.14, 0, 0, 0, '#3a2418', 'wood', GRIP)]) },
  { id: 'kit/weapons/spear', name: 'Spear', tags: ['gear', 'weapon', 'spear', 'polearm'], kind: 'gear', kg: WEAPON_KG.spear, notes: 'A spear as an object of pieces: Spearhead, Socket, Shaft and Butt cap; a thrown or two-handed polearm. The banner spear adds a Banner piece in these pieces (cloth).', mesh: spearMesh },
  { id: 'kit/weapons/halberd', name: 'Halberd', tags: ['gear', 'weapon', 'polearm', 'axe'], kind: 'gear', kg: WEAPON_KG.halberd, notes: 'A halberd as an object of pieces: Axe blade, Spike, Beak, Shaft and Butt cap: axe, spike and hook on one haft.', mesh: halberdMesh },
  { id: 'kit/weapons/hand-axe', name: 'Hand axe', tags: ['gear', 'weapon', 'axe', 'tool'], kind: 'gear', kg: WEAPON_KG.handAxe, notes: 'A hand axe (hatchet) as an object of pieces: Axe bit, Axe eye, Poll and Haft; a dual-wielded, throwable hand weapon.', mesh: handAxeMesh },
  { id: 'kit/weapons/mace', name: 'Flanged mace', tags: ['gear', 'weapon', 'mace'], kind: 'gear', kg: WEAPON_KG.mace, notes: 'A flanged mace as an object of pieces: Mace head, Mace cap and Haft; a blunt one-handed weapon.', mesh: maceMesh },
  { id: 'kit/weapons/bow', name: 'Bow', tags: ['gear', 'weapon', 'bow', 'wood'], kind: 'gear', kg: WEAPON_KG.bow, notes: 'A bow as an object of pieces: two Bow limbs, a Grip and a Bowstring; arrows fly from it (HAND_WEAPONS bow).', mesh: bowMesh },
  { id: 'kit/weapons/rifle', name: 'Rifle', tags: ['gear', 'rifle', 'weapon', 'wood', 'steel'], kind: 'gear', kg: WEAPON_KG.rifle, notes: 'Gear as an object of pieces: the stock, the barrel and the magazine (each with its material and hit physics); it can be rigged as a piece of a figure (hand).', mesh: rifleMesh },
  { id: 'kit/weapons/pistol', name: 'Pistol', tags: ['gear', 'weapon', 'pistol', 'steel'], kind: 'gear', kg: WEAPON_KG.pistol, notes: 'A 9 mm pistol as an object of pieces: Slide, Frame, Grip and Magazine; a one-handed firearm.', mesh: pistolMesh },
  { id: 'kit/weapons/crossbow', name: 'Crossbow', tags: ['gear', 'weapon', 'crossbow', 'wood'], kind: 'gear', kg: WEAPON_KG.crossbow, notes: 'A crossbow as an object of pieces: Prod, Tiller, Stirrup and Bolt groove; it shoots bolts.', mesh: crossbowMesh },
  { id: 'kit/weapons/shuriken', name: 'Shuriken (throwing star)', tags: ['gear', 'weapon', 'ninja', 'steel'], kind: 'gear', kg: WEAPON_KG.shuriken, notes: 'A shuriken as an object of pieces: four Shuriken points round a hub, with a hole in the middle; thrown again and again by a ninja (HAND_WEAPONS shuriken).', mesh: shurikenMesh },
];
