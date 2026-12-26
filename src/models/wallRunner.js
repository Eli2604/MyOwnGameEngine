/**
 * A runner on a parkour course (PLAN3 FB: ai/wallMoves.js, its world sim/wallMoves.js
 * stepWallRunners): from his mark he runs along his heading and does the wall move the wall and
 * the ground ahead allow him, again and again: a wall run over a gap, a cat leap to a ledge, a
 * tic-tac off a side wall up to a high ledge, a wall flip. The walls, the platforms and the gaps are
 * the scene's own (models/wall.js): he finds them by the voxels, and the grip by their material.
 * Whether it works: his experience, his speed, the wall's grip (a wall hosed down: `wet`). When it
 * does not he falls as a body (sim/flung.js), gets up and walks back for the next.
 */
export const WALL_MOVES = ['wallRun', 'wallFlip', 'ticTac', 'catLeap'];
const LEVELS = ['recruit', 'regular', 'veteran', 'elite'];

export default {
  label: 'Wall runner (parkour: wall run, wall flip, tic-tac, cat leap)',
  params: {
    move: { value: 'wallRun', options: [...WALL_MOVES, 'barge'], label: 'His move (barge: straight on through a thin wall, FEAT-363)' },
    level: { value: 'veteran', options: LEVELS, label: 'Experience' },
    heading: { value: 0, min: 0, max: 359, step: 1, label: 'He runs towards (°: 0 +z, 90 +x)' },
    speed: { value: 5, min: 1, max: 7, step: 0.1, label: 'His run (m/s; a walk ~1.4)' },
    up: { value: 0, min: 0, max: 4, step: 0.05, label: 'His mark is this high (m: on a platform)' },
    every: { value: 3, min: 0.5, max: 30, step: 0.5, label: 'Between runs (s)' },
    delay: { value: 1.5, min: 0, max: 30, step: 0.5, label: 'The first run after (s)' },
    wet: { value: 0, min: 0, max: 1, step: 0.1, label: 'The wall hosed down (0 dry .. 1 running wet)' },
    dare: { value: false, label: 'He tries it whatever the odds' },
    lane: { value: 1.6, min: 0.6, max: 5, step: 0.1, label: 'His way back: this far beside his run (m)' },
    laneSide: { value: 'left', options: ['left', 'right'], label: 'His way back: on his' },
  },
  build(p) {
    return {
      prims: [],
      enemies: [{
        p: [0, p.up ?? 0, 0],
        wallRunner: { move: p.move, heading: p.heading, speed: p.speed, every: p.every, delay: p.delay, wet: p.wet, dare: !!p.dare, lane: p.lane, laneSide: p.laneSide === 'right' ? 1 : -1 },
        guardCtl: true,
        loadout: 'unarmed',
        kit: { primary: 'none' },
        skill: p.level,
        skills: ['jump', 'drop', 'dropRoll', 'vault', 'roll', 'mantle', 'climbJump', 'wallRun', 'wallFlip', 'ticTac', 'catLeap'],
        name: 'Runner',
      }],
    };
  },
};
