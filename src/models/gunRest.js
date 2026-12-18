/**
 * A firing point on a range (PLAN3 phase BN, ?scenario=ricochet): a bench with a rifle on its
 * rest that fires by itself every `every` s at its aim points in turn (world x, y, z; ';' between
 * them), a round each (sim/wounds.js shoot: what it does to each target is the target's stuff,
 * sim/ballistics.js). Its muzzle is 1.3 m up over the bench's far end.
 */
import { tuningOf } from '../rig/rigTuning.js';

export default {
  label: 'Firing point (a rifle on a rest, firing at its aim points)',
  // (its numbers: its rig file's tuning, public/examples/rigs/gun-rest.rig.json; a scene object may name another rig)
  rig: 'gun-rest#gunRest',
  params: {
    every: { value: 0.8, min: 0, max: 30, step: 0.1, label: 'A round every (s; 0: never)' },
    weapon: { value: 'rifle', options: ['rifle', 'mg', 'marksman', 'pistol', 'carbine'], label: 'Weapon' },
    aims: { value: '', label: 'Aim points (world x, y, z; ";" between them)' },
    spread: { value: 0.004, min: 0, max: 0.05, step: 0.001, label: 'Spread (rad)' },
  },
  build(p, { rig } = {}) {
    const T = tuningOf(rig?.rig, tuningOf('gun-rest#gunRest'));
    const wood = { material: 'pine', color: [0.55, 0.42, 0.28] };
    return {
      prims: [
        { shape: 'box', min: [-0.6, 0, -0.3], max: [-0.5, 0.75, 0.3], ...wood },
        { shape: 'box', min: [0.5, 0, -0.3], max: [0.6, 0.75, 0.3], ...wood },
        { shape: 'box', min: [-0.7, 0.75, -0.35], max: [0.7, 0.85, 0.35], ...wood },
      ],
      gunRest: { p: [0, T.muzzleHeight, 0], every: p.every, weapon: p.weapon, spread: p.spread, aims: parseAims(p.aims), tune: { muzzleOut: T.muzzleOut, firstShot: T.firstShot, range: T.range }, ...(rig?.rig?.events && rig.file !== 'gun-rest' ? { events: rig.rig.events } : {}) },
    };
  },
};

/** "x,y,z; x,y,z" → [[x, y, z], ...] */
export function parseAims(s) {
  return String(s ?? '')
    .split(';')
    .map((q) => q.split(',').map(Number))
    .filter((q) => q.length === 3 && q.every(Number.isFinite));
}
