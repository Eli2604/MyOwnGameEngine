import { ARCHETYPES, archetypeKit } from '../ai/archetypes.js';
import { fullKit } from '../ai/loadout.js';

/**
 * Mounted men (PLAN3 Z; sim/mounts.js rides them): knights on barded horses, or war elephants as
 * Hannibal's, a howdah on each with its men (the first the king, in his crown and robe).
 *  kind       knights: armoured knights (helm, plate, surcoat; lance, sword, shield) on horses in
 *             their colours' barding; elephants: war elephants with a howdah, the king and archers in it
 *  cloth      (knights) their horses' cloth over the kit's saddle, bridle and reins (FEAT-465, sim/animalTack.js): barding
 *             (to the knees) or a caparison (over the neck, near the ground), in the knight's colours
 *  count      how many horses or elephants
 *  route      where they ride: 'x,z; x,z; ...' (m from where the object stands); one point: they stand
 *  side       their side (men of another side they charge)
 *  hostile    they charge you too
 *  archers    (elephants) how many archers in each howdah besides the king's place
 */
export default {
  label: 'Cavalry (knights on horses; war elephants with a king)',
  params: {
    kind: { value: 'knights', options: ['knights', 'elephants'], label: 'Kind (knights on barded horses; war elephants with a howdah)' },
    cloth: { value: 'barding', options: ['barding', 'caparison'], label: 'Horse cloth (knights: barding to the knees, or a caparison over the neck)' },
    count: { value: 4, min: 1, max: 12, step: 1, label: 'How many (horses, elephants)' },
    route: { value: '0,0; 30,0; 30,20; 0,20', label: 'Route (x,z; ... m from here; one point: they stand)' },
    side: { value: 'blue', options: ['blue', 'red'], label: 'Side (they charge men of the other)' },
    hostile: { value: false, label: 'Hostile (they charge you)' },
    king: { value: true, label: 'The king in the first howdah (elephants)' },
    archers: { value: 2, min: 0, max: 3, step: 1, label: 'Archers in each howdah (elephants)' },
    seed: { value: 1, min: 1, max: 99, step: 1, label: 'Seed' },
  },
  build(p) {
    const n = Math.max(1, Math.round(p.count ?? 4));
    const elephants = p.kind === 'elephants';
    const route = String(p.route ?? '0,0')
      .split(';')
      .map((s) => s.split(',').map(Number))
      .filter((q) => q.length === 2 && q.every(Number.isFinite));
    const key = `cav${p.seed ?? 1}:${p.kind}:${p.side}`;
    const cav = { key, kind: elephants ? 'elephants' : 'knights', route, side: p.side ?? 'blue', hostile: !!p.hostile };
    const animals = [], enemies = [];
    const COATS = ['bay', 'blackHorse', 'dappleGrey', 'chestnut'];
    const knightKit = fullKit('rifleman', archetypeKit('knight'));
    for (let k = 0; k < n; k++) {
      // in their column, the first at the head (facing +z)
      const z = -k * (elephants ? 7.5 : 1.9), x = elephants ? 0 : k % 2 ? 0.9 : -0.9;
      const id = `${key}#${k}`;
      animals.push({ p: [x, 0, z], home: [0, 0, 0], yaw: 0, species: elephants ? 'elephant' : 'horse', coat: elephants ? 'elephant' : COATS[k % COATS.length], size: 1, range: 30, health: elephants ? 900 : 300, kg: elephants ? 4500 : 500, seed: ((k * 0.37 + (p.seed ?? 1) * 0.11) % 1), mountId: id, cav, cavIndex: k, ...(elephants ? { howdah: true } : { tack: 'barding', ...(p.cloth === 'caparison' ? { gear: { cloth: 'caparison' } } : {}) }) });
      if (!elephants) {
        enemies.push({ p: [x, 0, z], archetype: 'knight', kit: knightKit, rides: id, seat: 0, side: cav.side, name: `Knight ${k + 1}`, skills: ['kendo', 'grappling', 'equipment', 'jump', 'horse'] });
        continue;
      }
      // the howdah's men: the king (the first elephant's) at its front left, archers
      if (k === 0 && p.king !== false) enemies.push({ p: [0, 0, z], archetype: 'king', kit: fullKit('rifleman', archetypeKit('king')), rides: id, seat: 0, side: cav.side, name: 'The king' });
      const A = Math.min(3, Math.round(p.archers ?? 2));
      for (let j = 0; j < A; j++) enemies.push({ p: [0, 0, z], archetype: 'soldier', kit: fullKit('rifleman', { primary: 'bow', armour: 'soft', helmet: true, pack: 'none', radio: 'none', frag: 0, smoke: 0, flash: 0 }), rides: id, seat: k === 0 && p.king !== false ? j + 1 : j, side: cav.side, archer: true, name: `Archer ${k + 1}.${j + 1}` });
    }
    return { prims: [], animals, enemies };
  },
};
export { ARCHETYPES };
