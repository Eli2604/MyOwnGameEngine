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
 * Its built: prims (the stalls, the board, the table, the shop: voxels), softs (sim/softBodies.js
 * addBuiltSofts), enemies (the man with the balloon), fairground: { points (in its frame: the thrower,
 * the gun, the drops), every } for sim/fairground.js.
 */
const WOOD = { material: 'wood', color: [0.45, 0.33, 0.21], anchored: true };
const PAINT = (c) => ({ material: 'wood', color: c, anchored: true });
const COLORS = ['#d8262c', '#2f6fb8', '#f2c230', '#2e9b4e', '#e8579a', '#8a4fc8', '#f07a1e', '#e8e8e8'];

export default {
  label: 'Fairground (balloons, darts, a ball, jelly, a water bed, sandbags: soft bodies)',
  params: {
    balloons: { value: 8, min: 2, max: 14, step: 1, label: "The seller's balloons" },
    board: { value: 12, min: 3, max: 16, step: 1, label: 'Balloons on the darts board' },
    dartEvery: { value: 3.5, min: 1, max: 20, step: 0.5, label: 'A dart thrown every (s)' },
    shotEvery: { value: 11, min: 3, max: 60, step: 1, label: 'A shot from the gallery every (s)' },
    letGoEvery: { value: 16, min: 4, max: 90, step: 1, label: 'A balloon let go every (s)' },
    carried: { value: true, label: 'A man walking his round with a balloon' },
  },
  build(p) {
    const prims = [], softs = [];
    // the ground's path: packed soil and a few boards
    prims.push({ shape: 'box', min: [-9, 0, -0.9], max: [12, 0.02, 0.9], material: 'soil', color: [0.45, 0.38, 0.28], anchored: true });

    // the balloon seller's cart and its pole (the bunch tied at its top)
    prims.push({ shape: 'box', min: [-7.4, 0.35, -0.45], max: [-5.8, 0.9, 0.45], ...PAINT([0.62, 0.16, 0.14]) });
    for (const [x, z] of [[-7.2, -0.5], [-7.2, 0.5], [-6.0, -0.5], [-6.0, 0.5]]) prims.push({ shape: 'cylinder', a: [x, 0.18, z - 0.04], b: [x, 0.18, z + 0.04], r: 0.18, material: 'wood', color: [0.2, 0.15, 0.1], anchored: true });
    prims.push({ shape: 'cylinder', a: [-6.6, 0.9, 0], b: [-6.6, 1.75, 0], r: 0.03, ...WOOD });
    const knot = [-6.6, 1.75, 0];
    const nb = Math.round(p.balloons);
    for (let k = 0; k < nb; k++) {
      const a = (k / nb) * Math.PI * 2, rr = 0.34 + (k % 3) * 0.14;
      const L = 1.0 + (k % 4) * 0.18;
      softs.push({ kind: 'balloon', gas: 'helium', at: [knot[0] + Math.cos(a) * rr, knot[1] + L + 0.18, knot[2] + Math.sin(a) * rr], color: COLORS[k % COLORS.length], string: { length: L, to: knot }, prop: 'bunch', key: `bunch${k}` });
    }

    // the darts stall: its board (its face to +z), a frame and a counter in front; balloons tied over the board
    prims.push({ shape: 'box', min: [-3.4, 0.5, -3.2], max: [-0.6, 2.4, -3.05], ...PAINT([0.86, 0.8, 0.62]) });
    for (const x of [-3.5, -0.5]) prims.push({ shape: 'box', min: [x - 0.06, 0, -3.25], max: [x + 0.06, 2.7, -3.0], ...WOOD });
    prims.push({ shape: 'box', min: [-3.56, 2.6, -3.25], max: [-0.44, 2.72, -3.0], ...PAINT([0.7, 0.14, 0.14]) });
    prims.push({ shape: 'box', min: [-3.4, 0, -1.6], max: [-0.6, 0.95, -1.35], ...PAINT([0.7, 0.14, 0.14]) });
    const nbd = Math.round(p.board), cols = 4;
    for (let k = 0; k < nbd; k++) {
      const i = k % cols, j = Math.floor(k / cols);
      const nail = [-3.0 + i * 0.66, 0.7 + j * 0.5, -3.0];
      softs.push({ kind: 'balloon', gas: 'helium', size: 0.75, at: [nail[0], nail[1] + 0.27, nail[2] + 0.13], color: COLORS[(k + 2) % COLORS.length], string: { length: 0.1, to: nail }, detail: 1, prop: 'board', key: `board${k}` });
    }

    // the table of jellies (on plates) by the path
    prims.push({ shape: 'box', min: [1.0, 0.74, -2.7], max: [3.2, 0.78, -1.7], ...PAINT([0.92, 0.9, 0.86]) });
    for (const [x, z] of [[1.1, -2.6], [3.1, -2.6], [1.1, -1.8], [3.1, -1.8]]) prims.push({ shape: 'box', min: [x - 0.03, 0, z - 0.03], max: [x + 0.03, 0.74, z + 0.03], ...WOOD });
    const jellies = [[1.5, '#c8203a'], [2.1, '#2e9b4e'], [2.7, '#f07a1e']];
    for (const [x, c] of jellies) {
      prims.push({ shape: 'cylinder', a: [x, 0.78, -2.2], b: [x, 0.79, -2.2], r: 0.15, material: 'ceramic', color: [0.95, 0.95, 0.93], anchored: true });
      // (let down onto its plate: it settles on the table as the voxels have it)
      softs.push({ kind: 'jelly', at: [x, 0.79 + 0.15, -2.2], color: c, prop: 'jelly', key: `jelly${x}` });
    }

    // the shop with the water bed: a floor, three walls and a roof, open to the path; the bed on its frame
    prims.push({ shape: 'box', min: [5, 0, -4.4], max: [9.6, 0.06, -1.2], material: 'wood', color: [0.55, 0.42, 0.3], anchored: true });
    prims.push({ shape: 'box', min: [5, 0, -4.6], max: [9.6, 2.8, -4.4], material: 'plaster', color: [0.86, 0.8, 0.7], anchored: true });
    for (const x of [4.8, 9.6]) prims.push({ shape: 'box', min: [x, 0, -4.6], max: [x + 0.2, 2.8, -1.2], material: 'plaster', color: [0.86, 0.8, 0.7], anchored: true });
    prims.push({ shape: 'box', min: [4.7, 2.8, -4.7], max: [9.9, 2.95, -1.0], ...PAINT([0.3, 0.42, 0.55]) });
    // (the frame: a low box with a lip round the bed)
    const bx0 = 6.2, bx1 = 8.4, bz0 = -3.6, bz1 = -1.9, by = 0.3;
    prims.push({ shape: 'box', min: [bx0, 0.06, bz0], max: [bx1, by, bz1], ...WOOD });
    prims.push({ shape: 'box', min: [bx0 - 0.08, by, bz0 - 0.08], max: [bx1 + 0.08, by + 0.12, bz0], ...WOOD });
    prims.push({ shape: 'box', min: [bx0 - 0.08, by, bz1], max: [bx1 + 0.08, by + 0.12, bz1 + 0.08], ...WOOD });
    prims.push({ shape: 'box', min: [bx0 - 0.08, by, bz0], max: [bx0, by + 0.12, bz1], ...WOOD });
    prims.push({ shape: 'box', min: [bx1, by, bz0], max: [bx1 + 0.08, by + 0.12, bz1], ...WOOD });
    prims.push({ shape: 'box', min: [bx0 - 0.1, by + 0.1, bz0 - 0.4], max: [bx1 + 0.1, by + 0.9, bz0 - 0.1], ...WOOD }); // (the headboard)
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
    return {
      prims,
      softs,
      enemies,
      fairground: {
        points: { thrower: [-2, 1.55, 2.2], gun: [7, 1.4, 3.5], ballDrop: [0.6, 2.2, 1.3], kick: [3.6, 0.3, 1.5], press: [7.3, 1.4, -2.75], knot },
        dartEvery: p.dartEvery,
        shotEvery: p.shotEvery,
        letGoEvery: p.letGoEvery,
      },
    };
  },
};
