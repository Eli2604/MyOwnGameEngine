/**
 * Helmets and other headgear as objects of pieces (extracted from code: HEADGEAR in
 * ai/agentKit.js — kg, stop chances and view — and operator/kitGear.js headModel).
 * +y up, the head's centre at the origin; sizes are for a head of ~0.22 m.
 */
import { HEADGEAR } from '../../ai/agentKit.js';
import { mergeAll, pbox, pcyl, psph, pcone, ptorus, ARMOUR, METAL, CLOTH, CLOTHSTILL, STEEL, DARKSTEEL } from './pieceHelpers.js';

/** The military helmet: Dome, Brim, Chin strap. */
export function militaryHelmetMesh() {
  return mergeAll([
    psph('Dome', 0.27, 0.2, 0.3, 0, 0.02, 0, '#4a4d45', 'steel', ARMOUR),
    pcyl('Brim', 0.31, 0.31, 0.02, 0, -0.06, 0, '#4a4d45', 'steel', ARMOUR),
    pbox('Chin strap', 0.02, 0.14, 0.02, 0.135, -0.13, 0, '#2b2118', 'fabric', CLOTHSTILL),
    pbox('Chin strap', 0.02, 0.14, 0.02, -0.135, -0.13, 0, '#2b2118', 'fabric', CLOTHSTILL),
  ]);
}

/** The knight's great helm: a cylinder helm with a cross slit and a crest. */
export function greatHelmMesh() {
  return mergeAll([
    pcyl('Helm', 0.3, 0.3, 0.34, 0, 0, 0, STEEL, 'steel', ARMOUR),
    pbox('Sight slit', 0.16, 0.02, 0.01, 0, 0.07, 0.15, '#101214', 'steel', { role: 'glass', hit: 'weak' }),
    pbox('Cross slit', 0.02, 0.14, 0.01, 0, 0.02, 0.15, '#101214', 'steel', { role: 'glass', hit: 'weak' }),
    pbox('Crest', 0.02, 0.09, 0.3, 0, 0.22, 0, '#b3161b', 'fabric', CLOTH),
  ]);
}

/** The nasal helm: a conical dome with a nasal bar. */
export function nasalHelmMesh() {
  return mergeAll([
    pcone('Dome', 0.3, 0.3, 0.22, 0, 0.06, 0, STEEL, 'steel', ARMOUR),
    pcyl('Skirt', 0.3, 0.3, 0.08, 0, -0.05, 0, STEEL, 'steel', ARMOUR),
    pbox('Nasal', 0.025, 0.16, 0.012, 0, -0.05, 0.15, STEEL, 'steel', ARMOUR),
  ]);
}

/** The cap: Crown and Peak. */
export function capMesh() {
  return mergeAll([
    psph('Crown', 0.26, 0.13, 0.28, 0, 0.05, 0, '#26313d', 'fabric', CLOTHSTILL),
    pbox('Peak', 0.18, 0.015, 0.12, 0, 0.02, 0.19, '#26313d', 'fabric', CLOTHSTILL),
    pcyl('Band', 0.27, 0.27, 0.04, 0, -0.01, 0, '#1c232c', 'fabric', CLOTHSTILL),
  ]);
}

/** The felt hat: Crown, Brim, Band. */
export function hatMesh() {
  return mergeAll([
    pcyl('Crown', 0.24, 0.24, 0.14, 0, 0.07, 0, '#4a3a28', 'fabric', CLOTHSTILL),
    pcyl('Brim', 0.38, 0.38, 0.015, 0, 0.005, 0, '#4a3a28', 'fabric', CLOTHSTILL),
    pcyl('Band', 0.25, 0.25, 0.035, 0, 0.02, 0, '#2b2118', 'fabric', CLOTHSTILL),
  ]);
}

/** The hood: a cloth dome and a hanging cape piece. */
export function hoodMesh() {
  return mergeAll([
    psph('Hood', 0.3, 0.26, 0.32, 0, 0.03, -0.01, '#5a3a24', 'fabric', CLOTH),
    pbox('Capelet', 0.34, 0.2, 0.03, 0, -0.16, -0.12, '#5a3a24', 'fabric', CLOTH),
  ]);
}

/** The gas mask (facegear): Mask, Filters, Lens. */
export function gasMaskMesh() {
  return mergeAll([
    psph('Mask', 0.24, 0.28, 0.26, 0, 0, 0.03, '#4a4d45', 'rubber', { role: 'body', hit: 'weak', body: 'soft' }),
    pcyl('Filter', 0.05, 0.05, 0.08, 0.09, -0.08, 0.14, DARKSTEEL, 'steel', METAL, [Math.PI / 2, 0, 0]),
    pcyl('Filter', 0.05, 0.05, 0.08, -0.09, -0.08, 0.14, DARKSTEEL, 'steel', METAL, [Math.PI / 2, 0, 0]),
    pbox('Lens', 0.2, 0.07, 0.01, 0, 0.05, 0.16, '#9fd8e8', 'glass', { role: 'glass', hit: 'weak' }),
  ]);
}

/** The ritual mask: a carved wooden face. */
export function ritualMaskMesh() {
  return mergeAll([
    psph('Mask', 0.22, 0.3, 0.14, 0, 0, 0, '#8a5a34', 'wood', { role: 'body', hit: 'normal' }),
    pbox('Eye slit', 0.14, 0.02, 0.01, 0, 0.06, 0.075, '#101214', 'wood', { role: 'body', hit: 'weak' }),
    pbox('Mouth slit', 0.08, 0.015, 0.01, 0, -0.08, 0.075, '#101214', 'wood', { role: 'body', hit: 'weak' }),
  ]);
}

/** The recipes (HEADGEAR / FACEGEAR in ai/agentKit.js). */
const HELMETS = [
  ['military', 'Military helmet', militaryHelmetMesh, 'A modern steel helmet as an object of pieces: Dome, Brim and a Chin strap on each side. It hides his hair and stops most cuts, arrows and pistol rounds (HEADGEAR military).'],
  ['greatHelm', 'Knight’s great helm', greatHelmMesh, 'A knight’s great helm as an object of pieces: Helm, Sight slit, Cross slit and a cloth Crest. It stops nearly every cut but leaves him half his view.'],
  ['nasal', 'Nasal helm', nasalHelmMesh, 'A conical nasal helm as an object of pieces: Dome, Skirt and a Nasal bar down the face.'],
  ['cap', 'Cap', capMesh, 'A peaked cap as an object of pieces: Crown, Peak and Band (cloth, no protection).'],
  ['hat', 'Felt hat', hatMesh, 'A brimmed felt hat as an object of pieces: Crown, Brim and Band.'],
  ['hood', 'Hood', hoodMesh, 'A hood as an object of pieces: a cloth Hood and Capelet; it hides his hair.'],
];
export const HEADGEAR_EXAMPLES = [
  ...HELMETS.map(([key, name, mesh, notes]) => ({ id: `example-${key === 'greatHelm' ? 'great-helm' : key === 'nasal' ? 'nasal-helm' : key === 'military' ? 'military-helmet' : key}`, name, tags: ['garment', 'helmet', key === 'cap' || key === 'hat' || key === 'hood' ? 'cloth' : 'steel'], kind: 'garment', kg: HEADGEAR[key]?.kg ?? 0, notes, mesh })),
  { id: 'example-gas-mask', name: 'Gas mask', tags: ['garment', 'mask', 'gear', 'rubber'], kind: 'garment', kg: 0.7, notes: 'A gas mask as an object of pieces: Mask, two Filters and a Lens; facegear that leaves him ¾ of his view.', mesh: gasMaskMesh },
  { id: 'example-ritual-mask', name: 'Ritual mask', tags: ['garment', 'mask', 'wood'], kind: 'garment', kg: 0.6, notes: 'A carved wooden ritual mask as an object of pieces: Mask, Eye slit and Mouth slit; it hides his face.', mesh: ritualMaskMesh },
];
