/**
 * A climber (a showcase of ai/climbAI.js): a man who climbs a lane of the climbing rock nearest
 * him (models/climbRock.js) — his hands and feet on its holds, a move at a time, his forearms
 * pumping — tops out, rests, abseils back down its face and starts again (sim/climbers.js).
 * Put him by a rock's foot. Dressed as a climber (ai/archetypes.js dressedAs: light trousers, a bright
 * T-shirt, climbing shoes; no soldier's kit), each level his own colours.
 */
import { dressedAs } from '../ai/archetypes.js';

export default {
  label: 'Climber (climbs the nearest rock, over and over)',
  params: {
    lane: { value: -1, min: -1, max: 4, step: 1, label: 'Lane (−1: the one nearest him)' },
    level: { value: 'elite', options: ['regular', 'veteran', 'elite'], label: 'How well he climbs' },
    rest: { value: 4, min: 0, max: 30, step: 0.5, label: 'Rest at the top (s)' },
  },
  build(p) {
    const skills = { regular: ['vault', 'mantle', 'climbJump', 'rockClimb'], veteran: ['vault', 'mantle', 'climbJump', 'rockClimb', 'crimping'], elite: ['vault', 'mantle', 'climbJump', 'rockClimb', 'crimping', 'overhangs', 'dyno'] }[p.level] ?? null;
    const k = ['regular', 'veteran', 'elite'].indexOf(p.level) + Math.max(0, p.lane);
    // (a climber, not a soldier: ai/archetypes.js climber, FEAT-456)
    return { prims: [], enemies: [{ p: [0, 0, 0], climber: { lane: p.lane, rest: p.rest }, guardCtl: true, skills, loadout: 'unarmed', archetype: 'climber', ...dressedAs('climber', k) }] };
  },
};
