/**
 * Hand tools, wands and staves as objects of pieces (extracted from code: TOOLS and
 * WANDS in ai/agentKit.js — kg and use; operator/kitGear.js toolModel draws them).
 * Pieces: Handle (a grip), Head/Blade parts in steel or wood, and Straps where quivered.
 */
import { TOOLS, WANDS } from '../../ai/agentKit.js';
import { mergeAll, pbox, pcyl, psph, ptorus, pcone, BLADE, METAL, GRIP, WOODPART, STEEL, DARKSTEEL, BRASS, WOOD } from './pieceHelpers.js';
import { libraryId } from '../libraryIds.js';

const R90 = [0, 0, Math.PI / 2];

/** The hammer: Head and Handle. */
export function hammerMesh() {
  return mergeAll([
    pbox('Hammer head', 0.13, 0.05, 0.05, 0.03, 0.18, 0, DARKSTEEL, 'steel', METAL),
    pcyl('Handle', 0.028, 0.028, 0.32, 0, 0, 0, WOOD, 'wood', GRIP),
  ]);
}

/** The pickaxe: Pick (two curved points approximated) and Handle. */
export function pickaxeMesh() {
  return mergeAll([
    pbox('Pick', 0.55, 0.035, 0.035, 0, 0.3, 0, DARKSTEEL, 'steel', METAL, [0, 0, 0.12]),
    pcone('Pick point', 0.03, 0.12, 0.03, 0.3, 0.26, 0, DARKSTEEL, 'steel', METAL, [0, 0, -Math.PI / 2 + 0.12]),
    pcyl('Handle', 0.03, 0.03, 0.6, 0, 0, 0, WOOD, 'wood', GRIP),
  ]);
}

/** The shovel: Blade and Handle. */
export function shovelMesh() {
  return mergeAll([
    pbox('Blade', 0.2, 0.28, 0.015, 0, -0.32, 0, STEEL, 'steel', BLADE),
    pcyl('Handle', 0.028, 0.028, 0.55, 0, 0.05, 0, WOOD, 'wood', GRIP),
    ptorus('Grip loop', 0.05, 0.05, 0.05, 0, 0.36, 0, WOOD, 'wood', GRIP),
  ]);
}

/** The crowbar: a bent bar (two pieces). */
export function crowbarMesh() {
  return mergeAll([
    pbox('Crowbar', 0.5, 0.025, 0.025, -0.18, 0, 0, STEEL, 'steel', METAL),
    pbox('Crowbar hook', 0.16, 0.025, 0.025, 0.12, 0.05, 0, STEEL, 'steel', METAL, [0, 0, 0.9]),
  ]);
}

/** The lantern (oil): Frame, Glass, Cap, Handle — and a Light piece (it is a light). */
export function lanternMesh() {
  return mergeAll([
    pbox('Frame top', 0.16, 0.03, 0.16, 0, 0.22, 0, DARKSTEEL, 'steel', METAL),
    pbox('Frame base', 0.16, 0.03, 0.16, 0, -0.18, 0, DARKSTEEL, 'steel', METAL),
    pcyl('Glass', 0.13, 0.13, 0.32, 0, 0.02, 0, '#ffd39a', 'glass', { role: 'glass', hit: 'weak' }),
    pbox('Light', 0.07, 0.09, 0.07, 0, 0.02, 0, '#ffca7a', 'wax', { role: 'body', hit: 'weak' }),
    ptorus('Handle', 0.07, 0.07, 0.07, 0, 0.3, 0, DARKSTEEL, 'steel', { role: 'handle', hit: 'normal' }, [0, Math.PI / 2, 0]),
  ]);
}

/** The torch: a shaft with pitch and a burning head (a Light piece). */
export function torchMesh() {
  return mergeAll([
    pcyl('Torch handle', 0.025, 0.025, 0.45, 0, -0.1, 0, WOOD, 'wood', GRIP),
    pcyl('Pitch head', 0.05, 0.05, 0.12, 0, 0.18, 0, '#3a2a18', 'pitch', { role: 'body', hit: 'weak' }),
    pbox('Light', 0.09, 0.14, 0.09, 0, 0.3, 0, '#ffb35a', 'wax', { role: 'body', hit: 'weak' }),
  ]);
}

/** The rope coil: a torus of rope. */
export function ropeMesh() {
  return mergeAll([
    ptorus('Rope coil', 0.16, 0.16, 0.16, 0, 0, 0, '#a8845a', 'fabric', { role: 'body', hit: 'normal', body: 'spring' }),
    ptorus('Rope coil', 0.14, 0.14, 0.14, 0, 0.05, 0, '#a8845a', 'fabric', { role: 'body', hit: 'normal', body: 'spring' }),
  ]);
}

/** The water flask: a body, a neck and a cap (a strap). */
export function flaskMesh() {
  return mergeAll([
    pcyl('Flask body', 0.09, 0.09, 0.18, 0, 0, 0, '#5a6e7a', 'plastic', { role: 'body', hit: 'normal' }),
    pcyl('Neck', 0.035, 0.035, 0.06, 0, 0.12, 0, '#5a6e7a', 'plastic', METAL),
    pcyl('Cap', 0.045, 0.045, 0.04, 0, 0.17, 0, '#3a3d42', 'plastic', METAL),
    ptorus('Strap', 0.11, 0.11, 0.11, 0, 0.08, 0, '#2b2118', 'fabric', { role: 'body', hit: 'weak', body: 'spring' }),
  ]);
}

/** The radio: Body, Antenna, Speaker. */
export function radioMesh() {
  return mergeAll([
    pbox('Radio body', 0.07, 0.16, 0.035, 0, 0, 0, '#26313d', 'plastic', { role: 'body', hit: 'normal' }),
    pcyl('Antenna', 0.006, 0.006, 0.22, 0.025, 0.18, 0, DARKSTEEL, 'steel', METAL),
    pbox('Speaker', 0.05, 0.05, 0.01, 0, 0.04, 0.02, '#1c232c', 'plastic', { role: 'body', hit: 'weak' }),
  ]);
}

/** The pouch: a cloth bag with a flap and a strap. */
export function pouchMesh() {
  return mergeAll([
    pbox('Pouch body', 0.16, 0.18, 0.08, 0, 0, 0, '#5a4632', 'fabric', { role: 'body', body: 'cloth', wind: 'none', stiffness: 0.5, hit: 'weak' }),
    pbox('Flap', 0.16, 0.08, 0.09, 0, 0.1, 0.01, '#4a3826', 'fabric', { role: 'body', body: 'cloth', wind: 'flutter', stiffness: 0.3, hit: 'weak' }),
    ptorus('Strap', 0.12, 0.12, 0.12, 0, 0.16, 0, '#2b2118', 'fabric', { role: 'body', hit: 'weak', body: 'spring' }),
  ]);
}

/** The wand: a tapered shaft with a crystal tip. */
export function wandMesh() {
  return mergeAll([
    pcyl('Wand', 0.012, 0.012, 0.3, 0, 0, 0, WOOD, 'wood', GRIP, R90),
    psph('Crystal', 0.03, 0.03, 0.03, 0.17, 0, 0, '#7ac8e8', 'glass', { role: 'glass', hit: 'weak' }),
  ]);
}

/** The staff: a long shaft with a glowing stone. */
export function staffMesh() {
  return mergeAll([
    pcyl('Staff shaft', 0.022, 0.022, 1.5, 0, 0, 0, WOOD, 'wood', GRIP),
    psph('Stone', 0.06, 0.06, 0.06, 0, 0.82, 0, '#b48ce8', 'glass', { role: 'glass', hit: 'weak' }),
    pcyl('Stone band', 0.035, 0.035, 0.06, 0, 0.74, 0, BRASS, 'brass', METAL),
  ]);
}

/** Scabbard (sheath) for a blade: body and a throat; a blade's case when sheathed. */
export function scabbardMesh() {
  return mergeAll([
    pbox('Scabbard', 0.62, 0.06, 0.02, 0.05, 0, 0, '#4a3220', 'wood', WOODPART),
    pbox('Throat', 0.08, 0.07, 0.03, -0.28, 0, 0, BRASS, 'brass', METAL),
  ]);
}

/** The recipes (TOOLS / WANDS in ai/agentKit.js). */
const TOOL_MESH = { hammer: hammerMesh, pickaxe: pickaxeMesh, shovel: shovelMesh, crowbar: crowbarMesh, lantern: lanternMesh, torch: torchMesh, rope: ropeMesh, flask: flaskMesh, pouch: pouchMesh, radio: radioMesh };
export const TOOL_EXAMPLES = [
  ...Object.keys(TOOLS).map((k) => ({
    id: libraryId(k), name: TOOLS[k].label.replace(/ \(.*\)$/, ''), tags: ['gear', 'tool', k], kind: 'gear', kg: TOOLS[k].kg,
    notes: `${TOOLS[k].label} as an object of pieces (TOOLS ${k}: ${TOOLS[k].use}).${k === 'lantern' || k === 'torch' ? ' Its Light piece is a light (rig/pieceLights.js).' : ''}`,
    mesh: TOOL_MESH[k],
  })),
  { id: 'kit/weapons/wand', name: 'Wand', tags: ['gear', 'wand', 'magic'], kind: 'gear', kg: WANDS.wand.kg, notes: 'A magician’s wand as an object of pieces: a Wand shaft and a Crystal. It gives his spells focus (ai/magic.js).', mesh: wandMesh },
  { id: 'kit/weapons/staff', name: 'Staff', tags: ['gear', 'staff', 'magic'], kind: 'gear', kg: WANDS.staff.kg, notes: 'A magician’s staff as an object of pieces: Staff shaft, a glowing Stone and its band.', mesh: staffMesh },
  { id: 'kit/weapons/scabbard', name: 'Scabbard', tags: ['gear', 'scabbard', 'sword'], kind: 'gear', kg: 0.4, notes: 'A blade’s scabbard as an object of pieces: Scabbard and Throat; a sheathed sword rides in it on the hip, back or thigh (gear.sheath).', mesh: scabbardMesh },
];
