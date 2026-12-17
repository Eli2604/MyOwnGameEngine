/**
 * Armour and the garments worn over it, as objects of pieces (extracted from code:
 * ARMOUR_LAYERS and OVER in ai/agentKit.js — kg, zones, stop chances; the figures draw
 * them in operator/kitGear.js). +y up, the torso's centre at the origin (a figure
 * ~1.75 m: torso from y −0.35 to 0.35). Layers stack under to over; a piece's name
 * carries its tag ('garment' for cloth, 'armour' for plate) from objects/pieces.js hints.
 */
import { ARMOUR_LAYERS, OVER } from '../../ai/agentKit.js';
import { mergeAll, pbox, pcyl, psph, ARMOUR, CLOTH, CLOTHSTILL, STEEL, DARKSTEEL, BRASS } from './pieceHelpers.js';
import { libraryId } from '../libraryIds.js';

/** The gambeson (quilted): a padded torso with sleeves. */
export function gambesonMesh() {
  const parts = [psph('Gambeson', 0.52, 0.66, 0.36, 0, 0, 0, '#a89a7c', 'fabric', CLOTHSTILL)];
  for (const s of [1, -1]) parts.push(pcyl('Sleeve', 0.09, 0.09, 0.4, s * 0.3, 0.1, 0, '#a89a7c', 'fabric', CLOTHSTILL));
  return mergeAll(parts);
}

/** Mail (a hauberk): torso, skirt and sleeves of rings (steel, armour role). */
export function mailMesh() {
  const parts = [
    psph('Mail', 0.5, 0.62, 0.34, 0, 0.02, 0, '#7d838a', 'steel', ARMOUR),
    pcyl('Mail skirt', 0.5, 0.56, 0.22, 0, -0.38, 0, '#7d838a', 'steel', ARMOUR),
  ];
  for (const s of [1, -1]) parts.push(pcyl('Sleeve', 0.085, 0.085, 0.42, s * 0.29, 0.08, 0, '#7d838a', 'steel', ARMOUR));
  return mergeAll(parts);
}

/** Lamellar (laced plates): rows of small plates over the torso. */
export function lamellarMesh() {
  const parts = [];
  for (let r = 0; r < 4; r++) for (let c = 0; c < 5; c++) {
    const x = -0.2 + c * 0.1, y = 0.24 - r * 0.15;
    parts.push(pbox('Lamellar plate', 0.09, 0.13, 0.012, x, y, 0.17, '#6b5a3a', 'steel', ARMOUR));
    parts.push(pbox('Lamellar plate', 0.09, 0.13, 0.012, x, y, -0.17, '#6b5a3a', 'steel', ARMOUR, [0, Math.PI, 0]));
  }
  parts.push(pcyl('Torso lining', 0.46, 0.46, 0.3, 0, 0, 0, '#8a7a52', 'fabric', CLOTHSTILL));
  return mergeAll(parts);
}

/** The breastplate (and backplate): two curved plates. */
export function breastplateMesh() {
  return mergeAll([
    psph('Breastplate', 0.52, 0.6, 0.3, 0, 0.02, 0.05, STEEL, 'steel', ARMOUR),
    psph('Backplate', 0.5, 0.58, 0.28, 0, 0.02, -0.05, STEEL, 'steel', ARMOUR),
    pcyl('Fauld', 0.52, 0.52, 0.14, 0, -0.32, 0, STEEL, 'steel', ARMOUR),
  ]);
}

/** Plate arms: pauldrons, vambraces and gauntlets on both arms. */
export function plateArmsMesh() {
  const parts = [];
  for (const s of [1, -1]) {
    parts.push(psph('Pauldron', 0.2, 0.16, 0.2, s * 0.3, 0.3, 0, STEEL, 'steel', ARMOUR));
    parts.push(pcyl('Vambrace', 0.1, 0.1, 0.34, s * 0.31, 0.05, 0, STEEL, 'steel', ARMOUR));
    parts.push(pbox('Gauntlet', 0.1, 0.14, 0.05, s * 0.31, -0.2, 0, STEEL, 'steel', ARMOUR));
  }
  return mergeAll(parts);
}

/** Plate legs: cuisses, greaves and sabatons on both legs. */
export function plateLegsMesh() {
  const parts = [];
  for (const s of [1, -1]) {
    parts.push(pcyl('Cuisse', 0.13, 0.13, 0.4, s * 0.12, -0.2, 0, STEEL, 'steel', ARMOUR));
    parts.push(pcyl('Greave', 0.1, 0.1, 0.38, s * 0.12, -0.62, 0.01, STEEL, 'steel', ARMOUR));
    parts.push(pbox('Sabaton', 0.11, 0.07, 0.26, s * 0.12, -0.84, 0.08, STEEL, 'steel', ARMOUR));
  }
  return mergeAll(parts);
}

/** The cloak (hooded, to the calf): a Hood and a Cloth body hanging behind. */
export function cloakMesh() {
  return mergeAll([
    psph('Hood', 0.3, 0.26, 0.32, 0, 0.32, -0.02, '#5a3a24', 'fabric', CLOTH),
    pbox('Cloth body', 0.52, 0.95, 0.05, 0, -0.25, -0.22, '#5a3a24', 'fabric', CLOTH),
  ]);
}

/** The mantle (a short cape over the shoulders). */
export function mantleMesh() {
  return mergeAll([
    pbox('Mantle', 0.56, 0.4, 0.04, 0, 0.12, -0.2, '#3d3a33', 'fabric', CLOTH),
    pcyl('Mantle collar', 0.3, 0.3, 0.08, 0, 0.3, 0, '#3d3a33', 'fabric', CLOTHSTILL),
  ]);
}

/** The surcoat (sleeveless, to the knee). */
export function surcoatMesh() {
  return mergeAll([
    psph('Surcoat', 0.54, 0.7, 0.38, 0, 0, 0, '#f2efe6', 'fabric', CLOTHSTILL),
    pbox('Surcoat skirt', 0.56, 0.3, 0.4, 0, -0.45, 0, '#f2efe6', 'fabric', CLOTH),
  ]);
}

/** The tabard (open sides, front and back panels). */
export function tabardMesh() {
  return mergeAll([
    pbox('Tabard front', 0.44, 0.8, 0.02, 0, 0, 0.19, '#2c4a8a', 'fabric', CLOTH),
    pbox('Tabard back', 0.44, 0.8, 0.02, 0, 0, -0.19, '#2c4a8a', 'fabric', CLOTH),
  ]);
}

const LAYER_NOTES = {
  gambeson: 'A quilted gambeson as an object of pieces: a padded torso and two sleeves (cloth). Under everything else: it stops cuts and arrows, not bullets.',
  mail: 'A mail hauberk as an object of pieces: Mail torso, a Mail skirt and sleeves of steel rings. It stops cuts and arrows; a spear point slips some rings.',
  lamellar: 'Lamellar armour as an object of pieces: rows of Lamellar plates laced over a Torso lining. Strong against arrows and cuts.',
  breastplate: 'A breastplate and backplate as an object of pieces: Breastplate, Backplate and a Fauld of steel. Plate over mail over a gambeson.',
  plateArms: 'Plate arms as an object of pieces: Pauldrons, Vambraces and Gauntlets for both arms.',
  plateLegs: 'Plate legs as an object of pieces: Cuisses, Greaves and Sabatons for both legs.',
};
const OVER_NOTES = {
  cloak: 'A hooded cloak as an object of pieces: a Hood and a Cloth body hanging behind (cloth body type: it flutters).',
  mantle: 'A mantle as an object of pieces: a short cape over the shoulders and its collar.',
  surcoat: 'A surcoat as an object of pieces: a sleeveless cloth Surcoat over the armour, with a skirt.',
  tabard: 'A tabard as an object of pieces: Tabard front and back panels, open at the sides.',
};
const LAYER_MESH = { gambeson: gambesonMesh, mail: mailMesh, lamellar: lamellarMesh, breastplate: breastplateMesh, plateArms: plateArmsMesh, plateLegs: plateLegsMesh };
const OVER_MESH = { cloak: cloakMesh, mantle: mantleMesh, surcoat: surcoatMesh, tabard: tabardMesh };

export const ARMOUR_EXAMPLES = [
  ...Object.keys(ARMOUR_LAYERS).map((k) => ({
    id: libraryId(k), name: ARMOUR_LAYERS[k].label.replace(/ \(.*\)$/, ''), tags: ['garment', 'armour', k], kind: 'garment', kg: ARMOUR_LAYERS[k].kg,
    notes: LAYER_NOTES[k], mesh: LAYER_MESH[k],
  })),
  ...Object.keys(OVER_MESH).map((k) => ({
    id: libraryId(k), name: OVER[k].label.replace(/ \(.*\)$/, ''), tags: ['garment', 'cloth', k], kind: 'garment', kg: OVER[k].kg,
    notes: OVER_NOTES[k], mesh: OVER_MESH[k],
  })),
];
