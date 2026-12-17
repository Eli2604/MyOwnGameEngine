/**
 * Helmets and other headgear as objects of pieces (extracted from code: HEADGEAR in
 * ai/agentKit.js — kg, stop chances and view — and operator/kitGear.js headModel).
 * +y up, the head's centre at the origin; sizes are for a head of ~0.22 m.
 */
import { HEADGEAR } from '../../ai/agentKit.js';
import * as THREE from 'three';
import { mergeAll, pbox, pcyl, psph, pcone, ptorus, ARMOUR, METAL, CLOTH, CLOTHSTILL, STEEL, DARKSTEEL } from './pieceHelpers.js';
import { gpiece } from './worn.js';
import { libraryId } from '../libraryIds.js';

/*
 * The hat, the cap and the nasal helm are worn (FEAT-198: operator/kitGear.js places these objects, no copy of its own):
 * each in the frame of the head's attach point (rig/attachPoints.js: the crown's seat, the head's frame moved to
 * [0, 0.064, -0.012]), their origin there (entry transform pivot 'origin').
 */
const HEAD_SEAT = { scale: 1, up: 'y', rot: [0, 0, 0], pivot: 'origin' };
/** A felt hat's brim (a lathe), its rim turned up a little. */
const brim = (r1, r0 = 0.1) => new THREE.LatheGeometry([[r0, -0.004], [r1 * 0.75, -0.003], [r1, 0.006], [r1, 0.012], [r1 * 0.75, 0.005], [r0, 0.004]].map(([x, y]) => new THREE.Vector2(x, y)), 40);
const cyl = (rt, rb, h, n, open, y, z = 0) => new THREE.CylinderGeometry(rt, rb, h, n, 1, open).translate(0, y, z);
const FELT = { kind: 'fabric', color: '#2a2420', rough: 0.95 };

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

/** The nasal helm (worn at the head point): a conical Dome turned on its profile, its Skirt band, the Nasal bar. */
export function nasalHelmMesh() {
  const prof = [[0.128, 0], [0.132, 0.04], [0.118, 0.1], [0.08, 0.16], [0.02, 0.2], [0, 0.205]].map(([r, y]) => new THREE.Vector2(r, y));
  const look = { kind: 'steel', color: '#a9adb2', rough: 0.3, metal: 1 };
  return mergeAll([
    gpiece('Dome', new THREE.LatheGeometry(prof, 28).translate(0, -0.044, 0.007), STEEL, 'steel', ARMOUR, look),
    gpiece('Skirt', cyl(0.133, 0.133, 0.022, 28, true, -0.034, 0.007), STEEL, 'steel', ARMOUR, look),
    gpiece('Nasal', new THREE.BoxGeometry(0.022, 0.11, 0.008).rotateX(0.08).translate(0, -0.074, 0.146), STEEL, 'steel', ARMOUR, look),
  ]);
}

/** The peaked cap (worn at the head point): Crown, Band and Peak. */
export function capMesh() {
  const look = { kind: 'fabric', color: '#3a3d42', rough: 0.9 };
  return mergeAll([
    gpiece('Crown', new THREE.SphereGeometry(0.112, 20, 10, 0, Math.PI * 2, 0, Math.PI * 0.5).scale(1, 0.75, 1.05).translate(0, 0.001, 0.004), '#3a3d42', 'fabric', CLOTHSTILL, look),
    gpiece('Band', cyl(0.114, 0.114, 0.03, 24, false, 0.006, 0.004), '#3a3d42', 'fabric', CLOTHSTILL, look),
    gpiece('Peak', new THREE.CylinderGeometry(0.1, 0.1, 0.008, 20, 1, false, -Math.PI / 2, Math.PI).scale(1, 1, 0.75).rotateX(0.12).translate(0, 0.001, 0.072), '#202226', 'fabric', CLOTHSTILL, { kind: 'fabric', color: '#202226', rough: 0.9 }),
  ]);
}

/** The felt hat (worn at the head point): Crown, Brim, Band. */
export function hatMesh() {
  return mergeAll([
    gpiece('Crown', cyl(0.1, 0.108, 0.1, 22, false, 0.046), '#2a2420', 'fabric', CLOTHSTILL, FELT),
    gpiece('Brim', brim(0.18), '#2a2420', 'fabric', CLOTHSTILL, FELT),
    gpiece('Band', cyl(0.109, 0.109, 0.022, 22, true, 0.011), '#120c08', 'fabric', CLOTHSTILL, { kind: 'leather', color: '#120c08', rough: 0.55 }),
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

/** (worn as they are: ai/agentKit.js KIT_OBJECTS head) */
const WORN_HEAD = new Set(['hat', 'cap', 'nasal']);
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
  ...HELMETS.map(([key, name, mesh, notes]) => ({ id: libraryId(key === 'greatHelm' ? 'great-helm' : key === 'nasal' ? 'nasal-helm' : key === 'military' ? 'military-helmet' : key), name, tags: ['garment', 'helmet', key === 'cap' || key === 'hat' || key === 'hood' ? 'cloth' : 'steel', ...(WORN_HEAD.has(key) ? ['worn:head'] : [])], kind: 'garment', kg: HEADGEAR[key]?.kg ?? 0, ...(WORN_HEAD.has(key) ? { transform: HEAD_SEAT } : {}), notes, mesh })),
  { id: 'kit/headgear/gas-mask', name: 'Gas mask', tags: ['garment', 'mask', 'gear', 'rubber'], kind: 'garment', kg: 0.7, notes: 'A gas mask as an object of pieces: Mask, two Filters and a Lens; facegear that leaves him ¾ of his view.', mesh: gasMaskMesh },
  { id: 'kit/headgear/ritual-mask', name: 'Ritual mask', tags: ['garment', 'mask', 'wood'], kind: 'garment', kg: 0.6, notes: 'A carved wooden ritual mask as an object of pieces: Mask, Eye slit and Mouth slit; it hides his face.', mesh: ritualMaskMesh },
];
