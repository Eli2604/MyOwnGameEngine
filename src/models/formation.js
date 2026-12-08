import { DRILLS, DRILL_KEYS, ORDER_KEYS, drillSlots, slotWorld } from '../ai/formations.js';
import { archetypeKit, sculptedLooks, sculptBody } from '../ai/archetypes.js';
import { fullKit } from '../ai/loadout.js';
import { presetTree, closeTree } from '../ai/skills.js';

/**
 * A historic formation placed in a scene (PLAN3 EM; ai/formations.js its drill, sim/formations.js runs
 * it): a Roman cohort in testudo or a shield wall, a phalanx or a pike square, a troop of horse
 * archers riding their loop (their horses with them), a line of archers loosing volleys.
 *  kind      the formation (ai/formations.js DRILLS)
 *  count     how many men (or riders)
 *  files     men abreast (0: the kind's own)
 *  side      blue or red (the formations of the other side are its enemy)
 *  skill     raw (they break), regular, veteran (they hold), mixed
 *  heading   where its front faces (° yaw: 0 is +z)
 *  order     its first order (form, advance, halt, wheel, close, open, charge, retreat)
 *  then      its next order, `after` s on (advance, charge: to the target)
 *  target    'x,z' m from here: where it advances, what its archers shoot at (empty: the nearest enemy formation)
 * Its men are taken from their own AI while it holds (e.drill): broken, they run (their AI again).
 */
export const DRILL_ARCHETYPE = { testudo: 'legionary', shieldWall: 'legionary', phalanx: 'phalangite', pikeSquare: 'phalangite', cantabrian: 'horseArcher', volleyLine: 'horseArcher' };
const LEVEL = { raw: 'recruit', regular: 'regular', veteran: 'veteran' };
const HAIR = ['#2a1e14', '#1a120c', '#4a3220', '#6a4a2a', '#3a2a1a', '#8a6a40'];

/** The tree of a man of a kind at a skill (the horse archers' riding and their loop always). */
export function drillTree(arch, kind, skill) {
  const t = presetTree(arch, LEVEL[skill] ?? 'regular');
  if (kind === 'cantabrian') t.push('horse', 'bow', 'closeOrder', ...(skill === 'raw' ? [] : ['horseArchery']));
  if (skill === 'raw') return closeTree(t.filter((id) => !['shieldWall', 'testudo', 'pikeSquare', 'pilum', 'pikeDrill', 'volley'].includes(id)));
  return closeTree(t);
}

export default {
  label: 'Formation (a cohort in testudo, a phalanx, a pike square, horse archers, archers)',
  about: 'A body of men in a historic formation and its drill: shields locked against arrows, pikes levelled against horse, horse archers circling; morale, gaps filled, the front relieved. ai/formations.js, sim/formations.js.',
  params: {
    kind: { value: 'testudo', options: DRILL_KEYS, label: 'Formation' },
    count: { value: 24, min: 1, max: 120, step: 1, label: 'Men (or riders)' },
    files: { value: 0, min: 0, max: 30, step: 1, label: 'Men abreast (0: the formation’s own)' },
    side: { value: 'red', options: ['blue', 'red'], label: 'Side' },
    skill: { value: 'veteran', options: ['raw', 'regular', 'veteran', 'mixed'], label: 'Drill (raw men break; veterans hold)' },
    heading: { value: 0, min: -180, max: 180, step: 5, label: 'Facing (°, 0: +z)' },
    order: { value: 'form', options: ORDER_KEYS, label: 'First order' },
    then: { value: 'advance', options: ORDER_KEYS, label: 'Then' },
    after: { value: 4, min: 0, max: 600, step: 1, label: 'After (s)' },
    target: { value: '', label: 'Target (x,z m from here; empty: the nearest enemy)' },
    seed: { value: 1, min: 1, max: 99, step: 1, label: 'Seed' },
  },
  build(p) {
    const kind = DRILLS[p.kind] ? p.kind : 'testudo';
    const D = DRILLS[kind];
    const n = Math.max(1, Math.min(120, Math.round(p.count ?? 24)));
    const arch = DRILL_ARCHETYPE[kind];
    const heading = ((p.heading ?? 0) * Math.PI) / 180;
    const slots = drillSlots(kind, n, D.spacing, p.files ? { files: p.files } : {});
    const F = { c: [0, 0], heading, slots, open: 1 };
    const t = String(p.target ?? '').split(',').map(Number);
    const target = t.length === 2 && t.every(Number.isFinite) ? [t[0], 0, t[1]] : null;
    const key = `fm${p.seed ?? 1}:${kind}:${p.side ?? 'red'}`;
    const mounted = !D.foot;
    const enemies = [], animals = [];
    for (let k = 0; k < n; k++) {
      const W = slotWorld(F, k);
      const skill = p.skill === 'mixed' ? ['raw', 'regular', 'veteran'][k % 3] : p.skill ?? 'veteran';
      const kit = fullKit('rifleman', archetypeKit(arch));
      const looks = sculptedLooks(arch, { hairColour: HAIR[(k * 7 + (p.seed ?? 1)) % HAIR.length] });
      const drill = { key, kind, slot: k, order: p.order ?? 'form', then: p.then ?? 'advance', after: p.after ?? 4, heading, at: [0, 0, 0], ...(target ? { target } : {}) };
      const man = { p: [W.p[0], 0, W.p[1]], archetype: arch, kit, looks, body: sculptBody(arch), skills: drillTree(arch, kind, skill), side: p.side ?? 'red', name: `${D.label.replace(/ \(.*/, '')} ${k + 1}`, drill };
      if (mounted) {
        const id = `${key}#${k}`;
        animals.push({ p: [W.p[0], 0, W.p[1]], home: [0, 0, 0], yaw: W.yaw, species: 'horse', coat: ['bay', 'chestnut', 'dappleGrey', 'blackHorse'][k % 4], size: 0.92, range: 30, health: 300, kg: 420, seed: (k * 0.37 + (p.seed ?? 1) * 0.11) % 1, mountId: id, tack: 'saddle', cav: { key, kind: 'horseArchers', route: [], side: p.side ?? 'red', drill: true }, cavIndex: k });
        Object.assign(man, { rides: id, seat: 0, archer: true });
      }
      enemies.push(man);
    }
    return { prims: [], enemies, animals };
  },
};
