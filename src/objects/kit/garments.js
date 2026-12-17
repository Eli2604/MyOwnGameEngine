/**
 * Garments, footwear and small accessories as objects of pieces (extracted from code:
 * the tunic that was inline in objects/examples.js, FOOTWEAR, ACCESSORIES and the
 * loadout's clothes in ai/agentKit.js and ai/loadout.js; the shader-drawn period
 * outfits of operator/garment.js stay as they are — these are the piece objects a
 * figure can wear by carry/absorb). +y up, a torso ~0.85 m.
 */
import { FOOTWEAR, ACCESSORIES } from '../../ai/agentKit.js';
import { mergeAll, pbox, pcyl, psph, pcaps, CLOTH, CLOTHSTILL, WOODPART } from './pieceHelpers.js';

/** The tunic (moved here unchanged: Cloth body, Belt). */
export function tunicMesh() {
  return mergeAll([
    pcyl('Cloth body', 0.5, 0.85, 0.3, 0, 0.425, 0, '#7c4a2a', 'cotton', { role: 'body', body: 'cloth', wind: 'flutter', stiffness: 0.4 }),
    pcyl('Belt', 0.52, 0.08, 0.32, 0, 0.45, 0, '#2b2118', 'fabric', { role: 'body', wind: 'none', stiffness: 0.8 }),
  ]);
}

/** A shirt: Cloth body and two sleeves. */
export function shirtMesh() {
  const parts = [pcyl('Cloth body', 0.46, 0.6, 0.28, 0, 0.3, 0, '#d8cfb8', 'cotton', CLOTH)];
  for (const s of [1, -1]) parts.push(pcyl('Sleeve', 0.07, 0.07, 0.3, s * 0.28, 0.42, 0, '#d8cfb8', 'cotton', CLOTH));
  return mergeAll(parts);
}

/** Trousers: two legs and a waistband. */
export function trousersMesh() {
  const parts = [pbox('Waistband', 0.42, 0.12, 0.26, 0, 0.55, 0, '#4a3a28', 'fabric', CLOTHSTILL)];
  for (const s of [1, -1]) parts.push(pcyl('Trouser leg', 0.11, 0.11, 0.55, s * 0.11, 0.24, 0, '#4a3a28', 'fabric', CLOTH));
  return mergeAll(parts);
}

/** A dress: a fitted bodice flaring to a skirt. */
export function dressMesh() {
  return mergeAll([
    pcyl('Bodice', 0.38, 0.35, 0.26, 0, 0.62, 0, '#7a1630', 'fabric', CLOTH),
    pcyl('Skirt', 0.62, 0.55, 0.42, 0, 0.2, 0, '#7a1630', 'fabric', CLOTH),
  ]);
}

/** Boots: two boots (leg, foot, sole). */
export function bootsMesh() {
  const parts = [];
  for (const s of [1, -1]) {
    parts.push(pcyl('Boot leg', 0.13, 0.13, 0.32, s * 0.11, 0.16, 0, '#2b2118', 'skin', CLOTHSTILL));
    parts.push(pbox('Boot foot', 0.13, 0.09, 0.3, s * 0.11, 0.04, 0.06, '#2b2118', 'skin', CLOTHSTILL));
    parts.push(pbox('Sole', 0.14, 0.03, 0.32, s * 0.11, 0.015, 0.06, '#1c1510', 'rubber', { role: 'body', hit: 'normal', body: 'soft' }));
  }
  return mergeAll(parts);
}

/** Sandals: a sole and straps per foot. */
export function sandalsMesh() {
  const parts = [];
  for (const s of [1, -1]) {
    parts.push(pbox('Sole', 0.11, 0.02, 0.27, s * 0.11, 0.01, 0.04, '#8a6a44', 'wood', WOODPART));
    parts.push(pbox('Strap', 0.11, 0.015, 0.04, s * 0.11, 0.045, 0.1, '#6b4a2b', 'fabric', { role: 'body', hit: 'weak', body: 'spring' }));
  }
  return mergeAll(parts);
}

/** Gloves: two hands (palm and cuff). */
export function glovesMesh() {
  const parts = [];
  for (const s of [1, -1]) {
    parts.push(pbox('Palm', 0.1, 0.16, 0.04, s * 0.09, 0, 0, '#5a4632', 'skin', CLOTHSTILL));
    parts.push(pcyl('Cuff', 0.07, 0.07, 0.08, s * 0.09, -0.11, 0, '#5a4632', 'skin', CLOTHSTILL));
  }
  return mergeAll(parts);
}

/** A scarf: a loop and a hanging end (cloth). */
export function scarfMesh() {
  return mergeAll([
    pcyl('Neck loop', 0.22, 0.22, 0.12, 0, 0, 0, '#b3161b', 'fabric', CLOTH),
    pbox('Scarf end', 0.14, 0.34, 0.02, 0.08, -0.2, 0.12, '#b3161b', 'fabric', CLOTH),
  ]);
}

/** A belt with pouches (ACCESSORIES belt + pouch): Belt, Buckle, Pouch ×2. */
export function beltMesh() {
  return mergeAll([
    pcyl('Belt', 0.46, 0.06, 0.3, 0, 0, 0, '#2b2118', 'fabric', { role: 'body', wind: 'none', stiffness: 0.8 }),
    pbox('Buckle', 0.07, 0.05, 0.015, 0, 0, 0.16, '#c9a24a', 'brass', { role: 'metal part', hit: 'armour' }),
    pbox('Pouch', 0.13, 0.15, 0.06, 0.2, -0.06, 0.1, '#5a4632', 'fabric', CLOTHSTILL),
    pbox('Pouch', 0.13, 0.15, 0.06, -0.2, -0.06, 0.1, '#5a4632', 'fabric', CLOTHSTILL),
  ]);
}

/** A harness: straps and a buckle ring (climbing). */
export function harnessMesh() {
  return mergeAll([
    pbox('Waist strap', 0.44, 0.05, 0.3, 0, 0.1, 0, '#26313d', 'fabric', CLOTHSTILL),
    pbox('Leg loop', 0.16, 0.04, 0.16, 0.12, -0.1, 0, '#26313d', 'fabric', CLOTHSTILL),
    pbox('Leg loop', 0.16, 0.04, 0.16, -0.12, -0.1, 0, '#26313d', 'fabric', CLOTHSTILL),
    pcyl('Buckle ring', 0.05, 0.05, 0.015, 0, -0.02, 0.16, '#9aa0a6', 'steel', { role: 'metal part', hit: 'armour' }, [Math.PI / 2, 0, 0]),
  ]);
}

/** The recipes (tunic unchanged; FOOTWEAR / ACCESSORIES in ai/agentKit.js). */
export const GARMENT_EXAMPLES = [
  { id: 'kit/garments/tunic', name: 'Tunic', tags: ['garment', 'cloth', 'fabric'], kind: 'garment', notes: 'A garment as an object of pieces: the cloth body and the belt (cloth flaps in the wind as the physics of a garment part).', mesh: tunicMesh },
  { id: 'kit/garments/shirt', name: 'Shirt', tags: ['garment', 'cloth', 'shirt'], kind: 'garment', kg: 0.3, notes: 'A shirt as an object of pieces: a Cloth body and two Sleeves.', mesh: shirtMesh },
  { id: 'kit/garments/trousers', name: 'Trousers', tags: ['garment', 'cloth', 'trousers'], kind: 'garment', kg: 0.5, notes: 'Trousers as an object of pieces: two Trouser legs and a Waistband.', mesh: trousersMesh },
  { id: 'kit/garments/dress', name: 'Dress', tags: ['garment', 'cloth', 'dress'], kind: 'garment', kg: 0.5, notes: 'A dress as an object of pieces: a Bodice and a flaring Skirt (cloth, fluttering).', mesh: dressMesh },
  { id: 'kit/garments/boots', name: 'Boots', tags: ['garment', 'boots', 'footwear'], kind: 'garment', kg: FOOTWEAR.combat.kg, notes: 'Combat boots as an object of pieces: Boot leg, Boot foot and Sole for each foot; the sole is soft rubber.', mesh: bootsMesh },
  { id: 'kit/garments/sandals', name: 'Sandals', tags: ['garment', 'sandals', 'footwear'], kind: 'garment', kg: FOOTWEAR.sandals.kg, notes: 'Sandals as an object of pieces: a wooden Sole and a Strap for each foot; quiet and light (FOOTWEAR sandals).', mesh: sandalsMesh },
  { id: 'kit/garments/gloves', name: 'Gloves', tags: ['garment', 'gloves', 'cloth'], kind: 'garment', kg: 0.2, notes: 'Gloves as an object of pieces: a Palm and a Cuff for each hand.', mesh: glovesMesh },
  { id: 'kit/garments/scarf', name: 'Scarf', tags: ['garment', 'scarf', 'cloth'], kind: 'garment', kg: 0.15, notes: 'A scarf as an object of pieces: a Neck loop and a hanging Scarf end (cloth).', mesh: scarfMesh },
  { id: 'kit/garments/belt', name: 'Belt with pouches', tags: ['garment', 'belt', 'pouch', 'gear'], kind: 'garment', kg: ACCESSORIES.belt.kg + ACCESSORIES.pouch.kg, notes: 'A belt with its buckle and two pouches as an object of pieces: Belt, Buckle and Pouch ×2.', mesh: beltMesh },
  { id: 'kit/tools/harness', name: 'Climbing harness', tags: ['gear', 'harness', 'climbing'], kind: 'gear', kg: ACCESSORIES.harness.kg, notes: 'A climbing harness as an object of pieces: Waist strap, two Leg loops and a Buckle ring.', mesh: harnessMesh },
];
