/**
 * Shields as objects of pieces (extracted from code: SHIELD_KINDS in ai/agentKit.js,
 * their w/h/kg and shapes operator/kitGear.js shieldModel draws). Face in the xy plane,
 * +z out. Pieces: Shield face (its material is the shield's face material), Rim, Boss,
 * Grip and a Plank piece for the planked backs. Facing is the shield's own; a figure
 * holds it on his left arm before him (ai/agentKit.js shieldStrike).
 */
import { shieldKg } from '../../ai/agentKit.js';
import { mergeAll, pbox, pcyl, ptorus, METAL, WOODPART, STEEL, DARKSTEEL } from './pieceHelpers.js';

/** A flat shield body: face box (+z out), rim torus scaled to it, boss hemisphere approximated by a scaled sphere piece. */
function shieldBody({ w, h, face, rim = null, boss = 0, mat = 'wood' }) {
  const parts = [pbox('Shield face', w, h, 0.018, 0, 0, 0, face, mat, { role: 'armour', hit: 'armour' })];
  if (rim) parts.push(ptorus('Rim', w / 2, h / 2, w / 2, 0, 0, 0.01, rim, 'steel', METAL, [0, 0, 0]));
  if (boss > 0) parts.push(pcyl('Boss', boss, boss, boss * 0.9, 0, 0, 0.02, STEEL, 'steel', METAL, [Math.PI / 2, 0, 0]));
  parts.push(pcyl('Grip', 0.012, 0.012, 0.18, 0, 0, -0.025, '#3a2418', 'wood', { role: 'handle', hit: 'normal' }, [Math.PI / 2, 0, 0]));
  const nplank = Math.max(2, Math.round(w / 0.12));
  for (let i = 0; i < nplank; i++) {
    const x = -w / 2 + (w * (i + 0.5)) / nplank;
    parts.push(pbox('Plank', w / nplank - 0.004, h - 0.01, 0.008, x, 0, -0.013, '#6b4a2b', 'wood', WOODPART));
  }
  return parts;
}

/** The round Viking shield (0.85 m): Shield face, Rim, Boss, Grip, Plank ×7. */
export function roundShieldMesh() { return mergeAll(shieldBody({ w: 0.85, h: 0.85, face: '#8a6a44', rim: DARKSTEEL, boss: 0.12 })); }

/** The heater (knight's) shield: a tall face tapering to a point, cross painted by material pieces. */
export function heaterShieldMesh() {
  const face = '#f2efe6';
  return mergeAll([
    pbox('Shield face', 0.56, 0.42, 0.018, 0, 0.14, 0, face, 'wood', { role: 'armour', hit: 'armour' }),
    pbox('Shield face', 0.56, 0.3, 0.018, 0, -0.22, 0, face, 'wood', { role: 'armour', hit: 'armour' }),
    pbox('Shield face', 0.2, 0.3, 0.018, 0, -0.5, 0, face, 'wood', { role: 'armour', hit: 'armour' }),
    pbox('Cross', 0.1, 0.62, 0.006, 0, 0.1, 0.012, '#b3161b', 'fabric', { role: 'body', hit: 'weak' }),
    pbox('Cross', 0.44, 0.1, 0.006, 0, 0.24, 0.012, '#b3161b', 'fabric', { role: 'body', hit: 'weak' }),
    pcyl('Boss', 0.05, 0.05, 0.05, 0, 0.24, 0.02, STEEL, 'steel', METAL, [Math.PI / 2, 0, 0]),
  ]);
}

/** The tower (pavise) shield: a tall face with planks and a rim. */
export function towerShieldMesh() { return mergeAll(shieldBody({ w: 0.7, h: 1.4, face: '#6b1f1f', rim: DARKSTEEL })); }

/** The buckler (fist shield): a small round face and a big boss. */
export function bucklerMesh() { return mergeAll(shieldBody({ w: 0.32, h: 0.32, face: '#3a3d42', rim: STEEL, boss: 0.09, mat: 'steel' })); }

/** The riot shield (clear polycarbonate): face, rim, grip. */
export function riotShieldMesh() {
  return mergeAll([
    pbox('Shield face', 0.55, 0.95, 0.012, 0, 0, 0, '#c8d8e8', 'plastic', { role: 'glass', hit: 'weak' }),
    pbox('Rim', 0.57, 0.03, 0.016, 0, 0.475, 0, '#2a2c2f', 'plastic', { role: 'body', hit: 'normal' }),
    pbox('Rim', 0.57, 0.03, 0.016, 0, -0.475, 0, '#2a2c2f', 'plastic', { role: 'body', hit: 'normal' }),
    pcyl('Grip', 0.012, 0.012, 0.2, 0, 0, -0.03, '#2a2c2f', 'plastic', { role: 'handle', hit: 'normal' }, [Math.PI / 2, 0, 0]),
  ]);
}

/** The kite shield (Norman): tall face narrowing to a point. */
export function kiteShieldMesh() {
  return mergeAll([
    pbox('Shield face', 0.6, 0.6, 0.018, 0, 0.27, 0, '#9c7b55', 'wood', { role: 'armour', hit: 'armour' }),
    pbox('Shield face', 0.6, 0.45, 0.018, 0, -0.22, 0, '#9c7b55', 'wood', { role: 'armour', hit: 'armour' }),
    pbox('Shield face', 0.24, 0.3, 0.018, 0, -0.58, 0, '#9c7b55', 'wood', { role: 'armour', hit: 'armour' }),
    pcyl('Boss', 0.06, 0.06, 0.06, 0, 0.35, 0.02, STEEL, 'steel', METAL, [Math.PI / 2, 0, 0]),
  ]);
}

/** The scutum (legionary's curved shield): a face curved by segments, boss and grip. */
export function scutumMesh() {
  const parts = [];
  const tilt = 0.2;
  for (const [x, rz] of [[-0.24, tilt], [-0.08, tilt / 2], [0.08, -tilt / 2], [0.24, -tilt]]) {
    parts.push(pbox('Shield face', 0.17, 1.1, 0.015, x, 0, Math.abs(x) * -0.18, '#9c7b55', 'wood', { role: 'armour', hit: 'armour' }, [0, rz, 0]));
  }
  parts.push(ptorus('Rim', 0.16, 0.55, 0.16, 0, 0, 0.01, STEEL, 'steel', METAL));
  parts.push(pcyl('Boss', 0.07, 0.07, 0.07, 0, 0, 0.03, STEEL, 'steel', METAL, [Math.PI / 2, 0, 0]));
  parts.push(pcyl('Grip', 0.012, 0.012, 0.18, 0, 0, -0.03, '#3a2418', 'wood', { role: 'handle', hit: 'normal' }, [Math.PI / 2, 0, 0]));
  return mergeAll(parts);
}

/** The aspis (hoplite's round shield): a broad bronze face and rim. */
export function aspisMesh() {
  return mergeAll([
    pbox('Shield face', 0.9, 0.9, 0.015, 0, 0, 0, '#b08a4a', 'brass', { role: 'armour', hit: 'armour' }),
    ptorus('Rim', 0.45, 0.45, 0.45, 0, 0, 0.012, '#8a6a34', 'brass', METAL),
    pcyl('Boss', 0.08, 0.08, 0.08, 0, 0, 0.025, '#b08a4a', 'brass', METAL, [Math.PI / 2, 0, 0]),
    pcyl('Grip', 0.012, 0.012, 0.2, 0, 0, -0.03, '#3a2418', 'wood', { role: 'handle', hit: 'normal' }, [Math.PI / 2, 0, 0]),
  ]);
}

/** The recipes (SHIELD_KINDS / SHIELD_MATS in ai/agentKit.js: shape, size, kg). */
export const SHIELD_EXAMPLES = [
  { id: 'kit/shields/round-shield', name: 'Round shield', tags: ['gear', 'shield', 'wood', 'viking'], kind: 'gear', kg: shieldKg('round', 'ironRim'), notes: 'A Viking round shield as an object of pieces: Shield face, Rim, Boss, Grip and Plank pieces (wood, iron-rimmed). Held before its man: SHIELD_KINDS round.', mesh: roundShieldMesh },
  { id: 'kit/shields/heater-shield', name: 'Heater shield', tags: ['gear', 'shield', 'knight'], kind: 'gear', kg: shieldKg('heater', 'wood'), notes: 'A knight’s heater shield as an object of pieces, with a painted Cross (fabric) over its wooden face.', mesh: heaterShieldMesh },
  { id: 'kit/shields/tower-shield', name: 'Tower shield', tags: ['gear', 'shield', 'pavise'], kind: 'gear', kg: shieldKg('tower', 'wood'), notes: 'A pavise tower shield as an object of pieces: a tall Shield face, Rim, Grip and Plank pieces; it covers nearly all of its man (cover 0.85).', mesh: towerShieldMesh },
  { id: 'kit/shields/buckler', name: 'Buckler', tags: ['gear', 'shield', 'steel'], kind: 'gear', kg: shieldKg('buckler', 'steel'), notes: 'A steel buckler as an object of pieces: Shield face, Rim and a large Boss; a fist shield that blocks cuts.', mesh: bucklerMesh },
  { id: 'kit/shields/riot-shield', name: 'Riot shield', tags: ['gear', 'shield', 'police', 'clear'], kind: 'gear', kg: shieldKg('riot', 'polycarbonate'), notes: 'A clear riot shield as an object of pieces: a polycarbonate Shield face (glass role: it crazes, never bends), Rim and Grip.', mesh: riotShieldMesh },
  { id: 'kit/shields/kite-shield', name: 'Kite shield', tags: ['gear', 'shield', 'norman'], kind: 'gear', kg: shieldKg('kite', 'hide'), notes: 'A Norman kite shield as an object of pieces: a tall Shield face narrowing to a point, with a Boss.', mesh: kiteShieldMesh },
  { id: 'kit/shields/scutum', name: 'Scutum', tags: ['gear', 'shield', 'roman', 'legionary'], kind: 'gear', kg: shieldKg('scutum'), notes: 'A legionary’s scutum as an object of pieces: a curved Shield face in four pieces, Rim, Boss and Grip.', mesh: scutumMesh },
  { id: 'kit/shields/aspis', name: 'Aspis', tags: ['gear', 'shield', 'hoplite', 'bronze'], kind: 'gear', kg: shieldKg('aspis'), notes: 'A hoplite’s aspis as an object of pieces: a broad bronze Shield face, Rim, Boss and Grip.', mesh: aspisMesh },
];
