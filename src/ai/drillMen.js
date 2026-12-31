/**
 * The men of a historic formation as its placement makes them (FEAT-200, WP-MODELFILES4B: were models/formation.js's;
 * the placement is a model file, public/library/models/formation.json, whose hooks name these; ai/formations.js its
 * drill, sim/formations.js runs it):
 *
 *   drillTree(arch, kind, skill)   the skill tree of a man of an archetype in a formation at a skill (raw, regular,
 *                                  veteran): the horse archers' riding and their loop always; raw men no drill of the
 *                                  locked ranks
 *   drillOf(kind)                  the formation's drill (ai/formations.js DRILLS), or null
 *   drillName(kind)                its men's name (its label without what is in brackets: 'Testudo')
 *   pointXZ(s)                     'x,z' (m) as [x, 0, z], or null (empty, or not two numbers)
 *
 * Pure: no three.js, no DOM.
 */
import { DRILLS } from './formations.js';
import { presetTree, closeTree } from './skills.js';

/** The skill levels of a formation's men by its drill (raw men are recruits). */
const LEVEL = { raw: 'recruit', regular: 'regular', veteran: 'veteran' };

/** The tree of a man of a kind at a skill (the horse archers' riding and their loop always). */
export function drillTree(arch, kind, skill) {
  const t = presetTree(arch, LEVEL[skill] ?? 'regular');
  if (kind === 'cantabrian') t.push('horse', 'bow', 'closeOrder', ...(skill === 'raw' ? [] : ['horseArchery']));
  if (skill === 'raw') return closeTree(t.filter((id) => !['shieldWall', 'testudo', 'pikeSquare', 'pilum', 'pikeDrill', 'volley'].includes(id)));
  return closeTree(t);
}

/** The formation's drill (ai/formations.js DRILLS), or null. */
export const drillOf = (kind) => DRILLS[kind] ?? null;

/** Its men's name: its label without what is in brackets. */
export const drillName = (kind) => (DRILLS[kind]?.label ?? '').replace(/ \(.*/, '');

/** 'x,z' (m) as [x, 0, z]; null when it is not two numbers (empty: the nearest enemy). */
export function pointXZ(s) {
  const t = String(s ?? '').split(',').map(Number);
  return t.length === 2 && t.every(Number.isFinite) ? [t[0], 0, t[1]] : null;
}
