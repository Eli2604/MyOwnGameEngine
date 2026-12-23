/**
 * A fairground (PLAN3 FF; the soft bodies of sim/softBodies.js): a balloon seller's cart with a bunch
 * of helium balloons tied to its pole, a darts stall with balloons tied over its board, a table of
 * jellies, a small shop with a water bed on its frame, a bouncy ball and a beach ball by the path, a
 * pile of sandbags, and a man walking his round with a balloon on a string in his hand. Its run
 * (sim/fairground.js, again and again): darts thrown at the board's balloons (they burst and are tied
 * again), a shot from the shooting gallery now and then at the bunch, a balloon let go that rises
 * and drifts off on the wind (sim/wind.js windAt) and a new one tied, the ball dropped and the beach
 * ball kicked, the table knocked (the jellies wobble), a hand pressing the water bed (it bulges
 * round it), the sandbags dropped onto the pile in turn (they slump). The rest is the solver's: the
 * wind, the bodies walking by, the shots you fire, what you cut.
 *
 * Its built: prims (the path, the cart, the stall and its board, the table, the shop and the bed's frame: voxels, a
 * library file now: FEAT-200, WP-E, generated/fairground/<hash>-h<cm>, what its builder laid at e381db53;
 * tools/authoring/primFiles.mjs fairground, read by models/primFile.js: no parameter shapes it), softs (sim/softBodies.js
 * addBuiltSofts), enemies (the man with the balloon), fairground: { points (in its frame: the thrower, the gun, the
 * drops), every } for sim/fairground.js: those its pass's, from the placement's parameters.
 */
import { primModel } from './primFile.js';
import { tuningTable } from '../rig/rigTuning.js';

// its run's times: the placement's defaults and ranges are its rig file's (public/examples/rigs/fairground.rig.json,
// tuning 'dart.every', 'shot.every', 'letGo.every'; FEAT-206)
const RUN = tuningTable('fairground#fairground');
const every = (key, label) => ({ value: RUN[key].value, min: RUN[key].min, max: RUN[key].max, step: RUN[key].step, label });

const COLORS = ['#d8262c', '#2f6fb8', '#f2c230', '#2e9b4e', '#e8579a', '#8a4fc8', '#f07a1e', '#e8e8e8'];

export default primModel('fairground', {
  label: 'Fairground (balloons, darts, a ball, jelly, a water bed, sandbags: soft bodies)',
  // (its soft bodies, its man and its run do not shape it: its stalls are the file's)
  free: ['balloons', 'board', 'dartEvery', 'shotEvery', 'letGoEvery', 'carried'],
  pass(out, p) {
    const softs = [];
    // the bunch tied at the top of the seller's cart's pole
    const knot = [-6.6, 1.75, 0];
    const nb = Math.round(p.balloons);
    for (let k = 0; k < nb; k++) {
      const a = (k / nb) * Math.PI * 2, rr = 0.34 + (k % 3) * 0.14;
      const L = 1.0 + (k % 4) * 0.18;
      softs.push({ kind: 'balloon', gas: 'helium', at: [knot[0] + Math.cos(a) * rr, knot[1] + L + 0.18, knot[2] + Math.sin(a) * rr], color: COLORS[k % COLORS.length], string: { length: L, to: knot }, prop: 'bunch', key: `bunch${k}` });
    }
    // balloons tied over the darts stall's board (its face to +z)
    const nbd = Math.round(p.board), cols = 4;
    for (let k = 0; k < nbd; k++) {
      const i = k % cols, j = Math.floor(k / cols);
      const nail = [-3.0 + i * 0.66, 0.7 + j * 0.5, -3.0];
      softs.push({ kind: 'balloon', gas: 'helium', size: 0.75, at: [nail[0], nail[1] + 0.27, nail[2] + 0.13], color: COLORS[(k + 2) % COLORS.length], string: { length: 0.1, to: nail }, detail: 1, prop: 'board', key: `board${k}` });
    }
    // the jellies on their plates on the table (let down onto a plate: each settles as the voxels have it)
    for (const [x, c] of [[1.5, '#c8203a'], [2.1, '#2e9b4e'], [2.7, '#f07a1e']]) softs.push({ kind: 'jelly', at: [x, 0.79 + 0.15, -2.2], color: c, prop: 'jelly', key: `jelly${x}` });
    // the water bed on its frame in the shop (inside its lip)
    const bx0 = 6.2, bx1 = 8.4, bz0 = -3.6, bz1 = -1.9, by = 0.3;
    softs.push({ kind: 'waterBed', at: [(bx0 + bx1) / 2, by + 0.14, (bz0 + bz1) / 2], size: [((bx1 - bx0) / 2 - 0.02) / 0.95, 1, ((bz1 - bz0) / 2 - 0.02) / 0.75], prop: 'bed', key: 'bed' });
    // the balls by the path
    softs.push({ kind: 'ball', at: [0.6, 2.2, 1.3], color: '#2f6fb8', prop: 'ball', key: 'ball' });
    softs.push({ kind: 'beachBall', at: [3.6, 0.3, 1.5], prop: 'beachBall', key: 'beachBall' });
    // the sandbags: a low wall of them and three more dropped onto it in turn
    for (let k = 0; k < 3; k++) softs.push({ kind: 'sandbag', at: [10 + k * 0.64, 0.12, -1.6], prop: 'sandbag', key: `sandbase${k}` });
    for (let k = 0; k < 3; k++) softs.push({ kind: 'sandbag', at: [10.3 + k * 0.5, 0.9 + k * 0.45, -1.6 + (k - 1) * 0.08], prop: 'sandDrop', key: `sanddrop${k}` });

    const enemies = [];
    if (p.carried) {
      const route = [[10, 0.4, 2], [-4, 0.3, 2]];
      enemies.push({ p: [-4, 0, 0.3], yaw: Math.PI / 2, clothWalk: { route, pace: 1.1, wait: 1, loop: true, blade: false }, guardCtl: true, loadout: 'unarmed', kit: { primary: 'none' }, name: 'the man with the balloon', key: 'balloonMan' });
    }
    out.softs = softs;
    out.enemies = enemies;
    out.fairground = {
      points: { thrower: [-2, 1.55, 2.2], gun: [7, 1.4, 3.5], ballDrop: [0.6, 2.2, 1.3], kick: [3.6, 0.3, 1.5], press: [7.3, 1.4, -2.75], knot },
      dartEvery: p.dartEvery,
      shotEvery: p.shotEvery,
      letGoEvery: p.letGoEvery,
    };
    return out;
  },
  params: {
    balloons: { value: 8, min: 2, max: 14, step: 1, label: "The seller's balloons" },
    board: { value: 12, min: 3, max: 16, step: 1, label: 'Balloons on the darts board' },
    dartEvery: every('dart.every', 'A dart thrown every (s)'),
    shotEvery: every('shot.every', 'A shot from the gallery every (s)'),
    letGoEvery: every('letGo.every', 'A balloon let go every (s)'),
    carried: { value: true, label: 'A man walking his round with a balloon' },
  },
});
