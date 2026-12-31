import * as THREE from 'three';
import { docksLayout } from '../world/gen/port/docksLayout.js';
import { Parts, box, boxMinMax, beam, rod, lathe, hoop, ring, lump, mat4, tint, prism, chamferSection, frameAlong } from './villageKit.js';

/**
 * The docks and the shipyard modelled (world/gen/port/docksLayout.js: the layout, and what of it is voxels;
 * drawn through render/villageDrawing.js as the village's props are: merged per material, the
 * repeated pieces instanced, tied to its voxels where it has them: its timber chars and burns
 * with them): the quay's ashlar walls with their coping, the flagged apron, bollards, rope
 * fenders, the boat steps, lanterns, the sheers and the crane; the slip (ground ways, keel
 * blocks) with a hull in frame on the stocks (keel, stem and sternpost, frames, ribbands, the
 * first strakes of plank, shores) in its scaffolding; the sawpit with a log on it, the stacks of
 * plank, baulks and spars, the steam box and its boiler, the pitch pots on their fires, the rope
 * walk, the workshop with its bench and grindstone.
 *
 * And the pieces that come and go with a ship (`buildDockPiece`: drawn by
 * render/shipyardDrawing.js where the yard has them): the brow, a stage slung over her side, the
 * sheers on her deck and the spar they sway up, the hand cart with its load, the yard's launch.
 *
 * The model's frame (world/gen/port/docksLayout.js): x along the quay, z across it (0 its face), y up from the sea.
 */

const OAK = [0.85, 0.74, 0.62];
const PINE = [1.05, 0.95, 0.78];

export function buildDocks(p, ctx = {}) {
  const Lo = p.layout ?? docksLayout(p);
  const B = new Parts((p.seed ?? 1) * 71 + 5);
  const R = B.R;
  const lv = Lo.level;
  const { L, D } = Lo;
  // (stone has no voxels of the model's own but the bollards: tied to the first of them, which never burns)
  const b0 = Lo.bollards[0];
  const STONE = [[b0[0] - 0.3, lv, b0[1] - 0.3], [b0[0] + 0.3, lv + 0.7, b0[1] + 0.3]];
  const stone = (mat, geos, o = {}) => B.piece(mat, geos, { bind: STONE, ...o });
  const wood = (base = OAK) => tint(R, 0.07, 0.03, base);

  // ---------------------------------------------------------------- the quay: walls, coping, paving
  const deep = -4.5;
  const gate = [-9.2, -3.6]; // (the causeway comes in at the east end between these)
  stone('ashlar', [
    boxMinMax([-0.4, deep, 0], [L + 0.4, lv - 0.1, 0.4]), // the berth's wall
    boxMinMax([-0.4, deep, -D - 0.4], [L + 0.4, lv - 0.1, -D]), // the sea wall behind the yard
    boxMinMax([-0.4, deep, -D], [0, lv - 0.1, 0]), // the west end
    boxMinMax([L, deep, gate[1]], [L + 0.4, lv - 0.1, 0]),
    boxMinMax([L, deep, -D], [L + 0.4, lv - 0.1, gate[0]]),
  ], { tint: [0.86, 0.84, 0.8], name: 'quayWall' });
  // the weed and barnacles at the waterline
  stone('weed', [boxMinMax([-0.42, -0.9, 0.38], [L + 0.42, 0.25, 0.43]), boxMinMax([-0.43, -0.9, -D], [-0.38, 0.25, 0.42])], { tint: [0.7, 0.8, 0.6], name: 'weed' });
  // the coping: long stones along every edge
  const cope = () => box(1, 0.22, 0.62);
  const copeAt = (x, z, turn, len) => B.inst('cope', cope, 'ashlar', mat4(x, lv + 0.01, z, 0, turn, 0, [len, 1, 1]), { tint: tint(R, 0.07, 0.02, [0.95, 0.93, 0.88]), bind: STONE, name: 'coping' });
  for (let x = 0.6; x < L; x += 1.3) {
    if (!(x > Lo.stairs.x0 - 0.4 && x < Lo.stairs.x1 + 0.5)) copeAt(x, 0.1, 0, 1.27);
    copeAt(x, -D - 0.1, 0, 1.27);
  }
  for (let z = -D + 0.6; z < 0; z += 1.3) {
    if (!(z > Lo.slip.z - 2.2 && z < Lo.slip.z + 2.2)) copeAt(-0.1, z, Math.PI / 2, 1.27);
    if (z < gate[0] || z > gate[1]) copeAt(L + 0.1, z, Math.PI / 2, 1.27);
  }
  // the apron's flagstones (over the ground's voxels: a finger's breadth proud of them)
  const flag = () => box(1, 0.05, 1);
  for (let z = -4.55; z < -0.3; ) {
    const dz = 0.75 + R() * 0.35;
    for (let x = 0.25; x < L - 0.3; ) {
      const dx = Math.min(L - 0.25 - x, 0.9 + R() * 0.7);
      B.inst('flag', flag, 'ashlar', mat4(x + dx / 2, lv + 0.005 + R() * 0.012, z + dz / 2, 0, 0, 0, [dx - 0.025, 1, Math.min(dz, -0.3 - z) - 0.025]), { tint: tint(R, 0.1, 0.03, [0.8, 0.78, 0.74]), bind: STONE, name: 'flag' });
      x += dx;
    }
    z += dz;
  }
  // bollards (stone, worn round by the hawsers), an iron ring let into the coping by each
  const boll = () => lathe([[0.19, 0], [0.2, 0.1], [0.16, 0.18], [0.15, 0.42], [0.2, 0.52], [0.22, 0.6], [0.2, 0.68], [0.1, 0.74], [0.001, 0.75]], 12);
  for (const [x, z] of Lo.bollards) {
    B.inst('bollard', boll, 'stone', mat4(x, lv, z, 0, R() * 6, 0, 1), { tint: tint(R, 0.08, 0.02, [0.72, 0.7, 0.66]), name: 'bollard' });
    B.part('iron', { detail: true, bind: STONE, tint: [0.6, 0.55, 0.5] }).add(ring(0.09, 0.014, 10, 5).rotateX(Math.PI / 2).translate(x + 0.55, lv + 0.16, 0.42));
  }
  // rope fenders hung down the berth's wall
  const fender = () => lathe([[0.001, -0.42], [0.1, -0.36], [0.15, -0.2], [0.16, 0], [0.15, 0.2], [0.1, 0.36], [0.001, 0.42]], 8);
  for (let x = 5; x < L - 2; x += 5.2) {
    if (x > Lo.stairs.x0 - 1 && x < Lo.stairs.x1 + 1) continue;
    B.inst('fender', fender, 'rope', mat4(x, lv - 0.75, 0.55, 0, 0, 0, 1), { tint: tint(R, 0.1, 0.03, [0.8, 0.72, 0.6]), bind: STONE, name: 'fender' });
    B.part('rope', { detail: true, bind: STONE }).add(rod([x, lv - 0.35, 0.55], [x, lv + 0.12, 0.3], 0.015, 0.015, 4));
  }
  // the boat steps down the face (west end), a ring at their foot
  {
    const S = Lo.stairs;
    const n = 8;
    const geos = [];
    for (let k = 0; k < n; k++) {
      const x1 = S.x1 - (k * (S.x1 - S.x0)) / n;
      geos.push(boxMinMax([S.x0 - 0.2, deep, 0.4], [x1, lv - ((k + 1) * (lv + 0.1)) / n, 0.4 + S.w]));
    }
    stone('ashlar', geos, { tint: [0.8, 0.79, 0.74], name: 'boatSteps' });
    stone('weed', [boxMinMax([S.x0 - 0.2, -0.6, 0.4 + S.w], [S.x1, 0.2, 0.44 + S.w])], { tint: [0.65, 0.8, 0.55] });
  }
  // lanterns on posts
  for (const [x, z] of Lo.lanterns) {
    const post = B.piece('oak', [beam([x, lv, z], [x, lv + 2.6, z], 0.13, 0.13, 0.02), beam([x, lv + 2.45, z], [x + 0.5, lv + 2.45, z], 0.07, 0.07, 0.01), beam([x, lv + 1.95, z], [x + 0.4, lv + 2.4, z], 0.05, 0.05, 0.01)], { tint: wood(), name: 'lanternPost' });
    B.part('iron', { follow: post.id, tint: [0.5, 0.48, 0.46] }).add(box(0.2, 0.03, 0.2, x + 0.5, lv + 2.36, z), box(0.22, 0.03, 0.22, x + 0.5, lv + 2.06, z), lathe([[0.13, 0], [0.02, 0.1]], 4, Math.PI / 4).translate(x + 0.5, lv + 2.37, z), ...[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([a, b]) => box(0.015, 0.3, 0.015, x + 0.5 + a * 0.09, lv + 2.21, z + b * 0.09)));
    B.part('glass', { follow: post.id, lit: 0.5, tint: [1.6, 1.3, 0.8] }).add(box(0.16, 0.26, 0.16, x + 0.5, lv + 2.21, z));
  }

  // ---------------------------------------------------------------- the sheers and the crane on the apron
  {
    const [sx, sz] = Lo.sheers.at;
    const head = [sx, lv + Lo.sheers.h, sz + 1.1 + Lo.sheers.reach];
    const legs = B.piece('oak', [rod([sx - 1.9, lv, sz], [head[0] - 0.12, head[1], head[2]], 0.15, 0.1, 10), rod([sx + 1.9, lv, sz], [head[0] + 0.12, head[1], head[2]], 0.15, 0.1, 10)], { tint: wood(PINE), name: 'sheers' });
    const rig = B.part('rope', { follow: legs.id, tint: [0.75, 0.66, 0.52], name: 'sheersRig' });
    rig.add(ring(0.2, 0.05, 12, 6).rotateZ(Math.PI / 2).translate(head[0], head[1] - 0.1, head[2])); // the head lashing
    rig.add(rod(head, [sx - 2.2, lv + 0.1, sz - 3.2], 0.02, 0.02, 5), rod(head, [sx + 2.2, lv + 0.1, sz - 3.2], 0.02, 0.02, 5)); // the back guys
    for (const dx of [-0.05, 0.05]) rig.add(rod([head[0] + dx, head[1] - 0.5, head[2]], [head[0] + dx, lv + 2.4, head[2]], 0.012, 0.012, 4)); // the fall
    rig.add(rod([head[0] + 0.05, lv + 2.4, head[2]], [sx + 1.2, lv + 0.9, sz - 0.2], 0.012, 0.012, 4));
    const blocks = B.part('oak', { follow: legs.id, tint: [0.6, 0.5, 0.4] });
    blocks.add(lump(0.14, [0.6, 1.2, 1], 0.05, R, 0).translate(head[0], head[1] - 0.5, head[2]), lump(0.13, [0.6, 1.2, 1], 0.05, R, 0).translate(head[0], lv + 2.4, head[2]));
    B.part('iron', { follow: legs.id, tint: [0.5, 0.48, 0.46] }).add(ring(0.07, 0.016, 8, 5).rotateZ(Math.PI / 2).translate(head[0], lv + 2.18, head[2]), box(0.5, 0.1, 0.5, sx - 2.2, lv + 0.05, sz - 3.2), box(0.5, 0.1, 0.5, sx + 2.2, lv + 0.05, sz - 3.2));
    // its windlass by the heels
    B.piece('oak', [beam([sx + 0.7, lv, sz - 0.5], [sx + 0.7, lv + 1.0, sz - 0.5], 0.14, 0.14), beam([sx + 1.7, lv, sz - 0.5], [sx + 1.7, lv + 1.0, sz - 0.5], 0.14, 0.14), rod([sx + 0.6, lv + 0.85, sz - 0.5], [sx + 1.8, lv + 0.85, sz - 0.5], 0.11, 0.11, 10), rod([sx + 1.2, lv + 0.45, sz - 0.5], [sx + 1.2, lv + 1.25, sz - 0.5], 0.025, 0.025, 5)], { tint: wood(), name: 'windlass' });
  }
  {
    const C = Lo.crane;
    const [cx, cz] = C.at;
    const top = lv + C.h;
    const post = B.piece('oak', [beam([cx, lv, cz], [cx, top, cz], 0.3, 0.3, 0.03), beam([cx, top - 0.25, cz - 1.0], [cx, top + 0.35, cz + C.jib], 0.2, 0.24, 0.02), beam([cx, top - 2.2, cz + 0.1], [cx, top + 0.05, cz + C.jib * 0.62], 0.16, 0.16, 0.02), beam([cx - 1.0, lv + 0.12, cz], [cx + 1.0, lv + 0.12, cz], 0.24, 0.24), beam([cx, lv + 0.12, cz - 1.0], [cx, lv + 0.12, cz + 0.6], 0.24, 0.24), beam([cx - 0.9, lv + 0.2, cz], [cx, lv + 1.5, cz], 0.12, 0.12), beam([cx + 0.9, lv + 0.2, cz], [cx, lv + 1.5, cz], 0.12, 0.12), rod([cx - 0.45, lv + 1.1, cz - 0.35], [cx + 0.45, lv + 1.1, cz - 0.35], 0.13, 0.13, 10)], { tint: wood(), name: 'crane' });
    const tip = [cx, top + 0.3, cz + C.jib - 0.15];
    B.part('rope', { follow: post.id, tint: [0.75, 0.66, 0.52] }).add(rod(tip, [tip[0], lv + 1.7, tip[2]], 0.014, 0.014, 4), rod(tip, [cx, top - 0.1, cz - 0.3], 0.014, 0.014, 4), rod([cx, top - 0.1, cz - 0.3], [cx, lv + 1.1, cz - 0.35], 0.014, 0.014, 4));
    B.part('iron', { follow: post.id, tint: [0.5, 0.48, 0.46] }).add(ring(0.08, 0.018, 8, 5).rotateZ(Math.PI / 2).translate(tip[0], lv + 1.6, tip[2]), rod([cx + 0.45, lv + 1.1, cz - 0.35], [cx + 0.75, lv + 1.1, cz - 0.35], 0.018, 0.018, 5), rod([cx + 0.75, lv + 1.1, cz - 0.35], [cx + 0.75, lv + 0.75, cz - 0.35], 0.018, 0.018, 5));
  }

  // ---------------------------------------------------------------- the slip: the ways, the blocks, the hull in frame
  {
    const S = Lo.slip;
    const F = Lo.frames;
    const ways = B.part('oak', { tint: wood([0.7, 0.62, 0.52]), name: 'groundWays' });
    for (const s of [-1, 1]) {
      const z = S.z + s * 1.15;
      ways.add(beam([0, lv + 0.11, z], [S.x1 + 1, lv + 0.11, z], 0.34, 0.22, 0.02), beam([-6.5, -1.6, z], [0.02, lv + 0.11, z], 0.34, 0.22, 0.02));
    }
    for (let x = -5.5; x < S.x1 + 1; x += 1.6) ways.add(beam([x, (x < 0 ? lv + 0.11 + (x / 6.5) * (lv + 1.71) : lv + 0.11) - 0.14, S.z - 1.6], [x, (x < 0 ? lv + 0.11 + (x / 6.5) * (lv + 1.71) : lv + 0.11) - 0.14, S.z + 1.6], 0.22, 0.16, 0));
    stone('weed', [boxMinMax([-4.6, -0.35, S.z - 1.4], [-2.6, -0.3, S.z + 1.4])], { tint: [0.6, 0.8, 0.5] });
    // the keel on its blocks
    const kx0 = S.x0 + 0.6, kx1 = S.x1 - 1.3;
    const ky = (x) => lv + S.keel0 + ((S.keel1 - S.keel0) * (x - S.x0)) / (S.x1 - S.x0);
    const block = () => box(0.55, 1, 0.5);
    for (let x = kx0 + 0.4; x < kx1; x += 1.45) B.inst('keelBlock', block, 'oak', mat4(x, lv + (ky(x) - lv) / 2, S.z, 0, 0, 0, [1, ky(x) - lv, 1]), { tint: wood([0.62, 0.55, 0.47]), name: 'keelBlock' });
    // the hull in frame (world/gen/port/docksLayout.js `slipHull` false: the yard's drawing has it, as far as it has got: render/shipyardDrawing.js)
    if (p.slipHull !== false) slipHull(B, Lo, R, wood);
    // the scaffolding: standards, ledgers, a stage of planks each side, a ladder
    const sc = B.part('bark', { tint: wood([0.85, 0.76, 0.62]), name: 'scaffold' });
    const stage = B.part('board', { tint: wood([0.9, 0.8, 0.66]), name: 'scaffoldStage' });
    const top = lv + 3.9;
    const sy = lv + 2.25;
    for (const s of [-1, 1]) {
      const z0 = S.z + s * (S.half + 0.35), z1 = S.z + s * (S.half + 1.25);
      for (let x = S.x0 + 1; x <= S.x1 - 2.4; x += 3.1) {
        sc.add(rod([x, lv, z1], [x, top, z1], 0.055, 0.045, 6), rod([x, lv, z0], [x, sy + 1.1, z0], 0.05, 0.045, 6), rod([x, sy - 0.08, z0 - s * 0.15], [x, sy - 0.08, z1 + s * 0.15], 0.04, 0.04, 5));
      }
      sc.add(rod([S.x0 + 0.6, sy + 1.0, z1], [S.x1 - 2.2, sy + 1.0, z1], 0.035, 0.035, 5), rod([S.x0 + 0.6, sy - 0.14, z1], [S.x1 - 2.2, sy - 0.14, z1], 0.04, 0.04, 5));
      for (let i = 0; i < 3; i++) stage.add(box(S.x1 - S.x0 - 3.2, 0.045, 0.27, (S.x0 + S.x1) / 2 - 0.9, sy, z0 + s * (0.16 + i * 0.29)));
    }
    const lad = B.part('wood', { tint: wood(PINE), name: 'ladder' });
    const lx = S.x1 - 4.2, lz = S.z + S.half + 1.45;
    for (const dx of [-0.2, 0.2]) lad.add(beam([lx + dx, lv, lz + 0.7], [lx + dx, sy + 0.5, lz], 0.05, 0.06, 0));
    for (let k = 1; k < 9; k++) lad.add(beam([lx - 0.2, lv + (k / 9) * (sy + 0.3 - lv), lz + 0.7 * (1 - k / 9 * 0.97)], [lx + 0.2, lv + (k / 9) * (sy + 0.3 - lv), lz + 0.7 * (1 - k / 9 * 0.97)], 0.035, 0.035, 0));
    // chips and shavings under her
    const chips = B.part('straw', { detail: true, tint: [1.1, 1.0, 0.8], name: 'chips' });
    for (let k = 0; k < 26; k++) chips.add(lump(0.1 + R() * 0.12, [1, 0.12, 1], 0.4, R, 0).translate(R.range(S.x0, S.x1), lv + 0.02, S.z + R.jit(S.half + 1.6)));
  }

  // ---------------------------------------------------------------- the sawpit
  {
    const P = Lo.pit;
    const y0 = lv - P.depth;
    const lining = B.part('board', { tint: wood([0.7, 0.62, 0.52]), name: 'pitLining' });
    lining.add(boxMinMax([P.x0, y0, P.z0 - 0.02], [P.x1, lv + 0.04, P.z0 + 0.05]), boxMinMax([P.x0, y0, P.z1 - 0.05], [P.x1, lv + 0.04, P.z1 + 0.02]), boxMinMax([P.x0 - 0.02, y0, P.z0], [P.x0 + 0.05, lv + 0.04, P.z1]), boxMinMax([P.x1 - 0.05, y0, P.z0], [P.x1 + 0.02, lv + 0.04, P.z1]));
    const zc = (P.z0 + P.z1) / 2;
    const sills = B.piece('oak', [beam([P.x0 + 0.9, lv + 0.1, P.z0 - 0.35], [P.x0 + 0.9, lv + 0.1, P.z1 + 0.35], 0.22, 0.2), beam([P.x1 - 0.9, lv + 0.1, P.z0 - 0.35], [P.x1 - 0.9, lv + 0.1, P.z1 + 0.35], 0.22, 0.2), beam([P.x0 - 0.2, lv + 0.3, zc - 0.5], [P.x1 + 0.2, lv + 0.3, zc - 0.5], 0.14, 0.14), beam([P.x0 - 0.2, lv + 0.3, zc + 0.5], [P.x1 + 0.2, lv + 0.3, zc + 0.5], 0.14, 0.14)], { tint: wood(), name: 'pitSills' });
    const log = B.piece('bark', rod([P.x0 - 0.7, P.log - 0.19, zc], [P.x1 + 0.9, P.log - 0.19, zc], 0.2, 0.18, 12), { tint: wood([0.9, 0.82, 0.7]), name: 'sawLog' });
    B.part('endgrain', { follow: log.id, tint: [0.85, 0.75, 0.55] }).add(lathe([[0.19, 0], [0.001, 0]], 12).rotateZ(Math.PI / 2).translate(P.x0 - 0.705, P.log - 0.19, zc), lathe([[0.17, 0], [0.001, 0]], 12).rotateZ(-Math.PI / 2).translate(P.x1 + 0.905, P.log - 0.19, zc));
    B.part('board', { follow: log.id, tint: wood(PINE) }).add(box(1.6, 0.36, 0.02, P.x0 + 0.2, P.log - 0.19, zc + 0.012)); // (the kerf already sawn: a pale cut)
    B.part('iron', { follow: sills.id, detail: true, tint: [0.5, 0.48, 0.46] }).add(box(0.3, 0.04, 0.02, P.x1 - 0.9, lv + 0.42, zc + 0.19), box(0.3, 0.04, 0.02, P.x0 + 0.9, lv + 0.42, zc - 0.19));
    const dust = B.part('straw', { tint: [1.15, 1.02, 0.8], name: 'sawdust' });
    dust.add(lump(0.7, [1.4, 0.25, 0.8], 0.2, R, 1).translate((P.x0 + P.x1) / 2 - 0.4, y0 + 0.03, zc), lump(0.4, [1.2, 0.3, 1], 0.2, R, 1).translate(P.x1 + 0.9, lv + 0.02, P.z1 + 0.5));
    // steps down into it
    const steps = B.part('board', { tint: wood(), name: 'pitSteps' });
    for (let k = 0; k < 3; k++) steps.add(box(0.5, 0.05, 0.3, P.x1 - 0.3, y0 + 0.25 + k * 0.25, P.z0 + 0.25 + k * 0.02));
  }

  // ---------------------------------------------------------------- timber
  for (const T of Lo.stacks) {
    const len = T.x1 - T.x0;
    const zc = (T.z0 + T.z1) / 2;
    if (T.kind === 'planks') {
      const plank = () => box(1, 0.05, 0.27);
      const stick = () => box(0.06, 0.03, 1);
      const layers = Math.floor(T.h / 0.08);
      for (let j = 0; j < layers; j++) {
        const y = lv + 0.1 + j * 0.08;
        for (let i = 0; i < 4; i++) {
          if (j === layers - 1 && i > 1) continue;
          B.inst('plank', plank, 'board', mat4(T.x0 + len / 2 + R.jit(0.08), y, T.z0 + 0.16 + i * 0.29, 0, R.jit(0.006), 0, [len - R() * 0.25, 1, 1]), { tint: tint(R, 0.09, 0.04, PINE), name: 'stackPlank' });
        }
        if (j < layers - 1) for (const u of [0.12, 0.5, 0.88]) B.inst('sticker', stick, 'wood', mat4(T.x0 + len * u, y + 0.04, zc, 0, 0, 0, [1, 1, T.z1 - T.z0]), { tint: wood(), detail: true, name: 'sticker' });
      }
      for (const u of [0.12, 0.88]) B.piece('oak', beam([T.x0 + len * u, lv + 0.04, T.z0 - 0.1], [T.x0 + len * u, lv + 0.04, T.z1 + 0.1], 0.14, 0.09, 0), { tint: wood(), name: 'bearer' });
    } else if (T.kind === 'baulks') {
      const baulk = () => beam([0, 0, 0], [1, 0, 0], 0.33, 0.33, 0.025);
      const spots = [[0, 0], [1, 0], [2, 0], [0.5, 1], [1.5, 1]];
      for (const [i, j] of spots) B.inst('baulk', baulk, 'oak', mat4(T.x0 + R.jit(0.15), lv + 0.25 + j * 0.34, T.z0 + 0.2 + i * 0.4, 0, R.jit(0.01), 0, [len - R() * 0.4, 1, 1]), { tint: tint(R, 0.08, 0.04, OAK), name: 'baulk' });
      for (const u of [0.15, 0.85]) B.piece('oak', beam([T.x0 + len * u, lv + 0.04, T.z0 - 0.1], [T.x0 + len * u, lv + 0.04, T.z1 + 0.1], 0.14, 0.09, 0), { tint: wood(), name: 'bearer' });
    } else {
      // spars: round sticks for masts and yards, on bearers
      const sp = B.part('bark', { tint: wood([1.0, 0.9, 0.74]), name: 'spars' });
      const eg = B.part('endgrain', { follow: sp.id, tint: [0.85, 0.75, 0.55] });
      const rows = [[0, 0, 0.19], [0.4, 0, 0.17], [0.8, 0, 0.15], [0.2, 0.3, 0.14], [0.6, 0.29, 0.12]];
      for (const [dz, dy, r] of rows) {
        const z = T.z0 + 0.1 + dz, y = lv + 0.1 + r + dy;
        const x1 = T.x1 - R() * 0.8;
        sp.add(rod([T.x0, y, z], [x1, y, z], r, r * 0.72, 10));
        eg.add(lathe([[r * 0.98, 0], [0.001, 0]], 10).rotateZ(Math.PI / 2).translate(T.x0 - 0.004, y, z));
      }
      for (const u of [0.1, 0.5, 0.9]) B.piece('oak', beam([T.x0 + len * u, lv + 0.05, T.z0 - 0.15], [T.x0 + len * u, lv + 0.05, T.z1 + 0.25], 0.14, 0.1, 0), { tint: wood(), name: 'bearer' });
    }
  }

  // ---------------------------------------------------------------- the steam box and its boiler; the pitch pots
  {
    const S = Lo.steamBox;
    const bx = B.part('board', { tint: wood([0.72, 0.62, 0.5]), name: 'steamBox' });
    const y = S.y;
    bx.add(boxMinMax([S.x0, y - 0.05, S.z - 0.3], [S.x1, y, S.z + 0.3]), boxMinMax([S.x0, y, S.z - 0.3], [S.x1, y + 0.4, S.z - 0.25]), boxMinMax([S.x0, y, S.z + 0.25], [S.x1, y + 0.4, S.z + 0.3]), boxMinMax([S.x0, y + 0.4, S.z - 0.3], [S.x1, y + 0.45, S.z + 0.3]), boxMinMax([S.x1 - 0.05, y, S.z - 0.25], [S.x1, y + 0.4, S.z + 0.25]));
    B.part('iron', { follow: bx.id, tint: [0.5, 0.47, 0.44] }).add(...[0.12, 0.38, 0.64, 0.9].map((u) => boxMinMax([S.x0 + (S.x1 - S.x0) * u - 0.03, y - 0.06, S.z - 0.31], [S.x0 + (S.x1 - S.x0) * u + 0.03, y + 0.46, S.z + 0.31])));
    // planks in it, their ends out of its open end (a rag stuffed round them)
    B.part('board', { follow: bx.id, tint: wood(PINE) }).add(box(1.6, 0.05, 0.22, S.x0 - 0.3, y + 0.12, S.z - 0.05), box(1.3, 0.05, 0.22, S.x0 - 0.2, y + 0.2, S.z + 0.04));
    B.part('sack', { follow: bx.id, tint: [0.8, 0.78, 0.7] }).add(lump(0.2, [0.4, 1, 1.4], 0.3, R, 1).translate(S.x0 + 0.02, y + 0.2, S.z));
    const tr = B.part('oak', { tint: wood(), name: 'steamTrestles' });
    for (const u of [0.1, 0.5, 0.9]) {
      const x = S.x0 + (S.x1 - S.x0) * u;
      tr.add(beam([x, y - 0.12, S.z - 0.5], [x, y - 0.12, S.z + 0.5], 0.12, 0.12), beam([x, lv, S.z - 0.6], [x, y - 0.12, S.z - 0.3], 0.1, 0.1), beam([x, lv, S.z + 0.6], [x, y - 0.12, S.z + 0.3], 0.1, 0.1));
    }
    const [fx, fz] = S.boiler;
    const fur = B.piece('brick', [boxMinMax([fx - 0.5, lv, fz - 0.5], [fx + 0.5, lv + 0.8, fz + 0.5]), boxMinMax([fx + 0.2, lv + 0.8, fz - 0.45], [fx + 0.5, lv + 2.3, fz - 0.15])], { tint: tint(R, 0.05, 0.02), name: 'furnace' });
    B.part('coal', { follow: fur.id, lit: 0.7 }).add(box(0.4, 0.3, 0.06, fx - 0.05, lv + 0.3, fz + 0.5));
    B.part('iron', { follow: fur.id, tint: [0.55, 0.42, 0.3] }).add(lathe([[0.36, 0], [0.42, 0.25], [0.38, 0.5], [0.2, 0.62], [0.001, 0.64]], 14).translate(fx - 0.08, lv + 0.8, fz + 0.05), rod([fx - 0.3, lv + 1.3, fz + 0.05], [S.x1 - 0.02, y + 0.3, S.z], 0.04, 0.04, 6));
  }
  for (const [x, z] of Lo.tar) {
    const pot = B.piece('iron', lathe([[0.001, 0.32], [0.2, 0.34], [0.31, 0.5], [0.33, 0.7], [0.3, 0.78], [0.27, 0.78], [0.29, 0.7], [0.27, 0.52], [0.18, 0.4], [0.001, 0.38]], 14).translate(x, lv, z), { tint: [0.3, 0.29, 0.28], name: 'pitchPot' });
    B.part('iron', { follow: pot.id, tint: [0.35, 0.33, 0.32] }).add(...[0, 2.1, 4.2].map((a) => rod([x + Math.cos(a) * 0.36, lv, z + Math.sin(a) * 0.36], [x + Math.cos(a) * 0.2, lv + 0.42, z + Math.sin(a) * 0.2], 0.02, 0.02, 4)));
    B.part('coal', { follow: pot.id, tint: [0.2, 0.19, 0.18] }).add(lathe([[0.27, 0.71], [0.001, 0.71]], 12).translate(x, lv, z)); // the pitch
    const fire = B.part('coal', { lit: 0.8, name: 'potFire', bind: [[x - 0.3, lv, z - 0.3], [x + 0.3, lv + 0.3, z + 0.3]] });
    for (let k = 0; k < 9; k++) fire.add(lump(0.05 + R() * 0.03, [1, 0.7, 1], 0.3, R, 0).translate(x + R.jit(0.2), lv + 0.05, z + R.jit(0.2)));
    B.part('wood', { follow: pot.id, tint: [0.4, 0.3, 0.2] }).add(rod([x + 0.1, lv + 0.6, z], [x + 0.55, lv + 1.25, z + 0.2], 0.018, 0.018, 5));
  }

  // ---------------------------------------------------------------- the rope walk
  {
    const W = Lo.ropeWalk;
    const n = 6;
    const dx = (W.x1 - W.x0) / n;
    const frame = B.part('oak', { tint: wood(), name: 'ropeWalkFrame' });
    for (let k = 0; k <= n; k++) {
      const x = W.x0 + k * dx;
      for (const s of [-1, 1]) frame.add(beam([x, lv, W.z + s * W.half], [x, lv + W.h, W.z + s * W.half], 0.14, 0.14, 0.015));
      frame.add(beam([x, lv + W.h, W.z - W.half - 0.1], [x, lv + W.h, W.z + W.half + 0.1], 0.12, 0.12), beam([x, lv + W.h, W.z - W.half], [x, lv + W.h + 0.55, W.z], 0.09, 0.09), beam([x, lv + W.h, W.z + W.half], [x, lv + W.h + 0.55, W.z], 0.09, 0.09));
      // the bearers the strands lie over
      if (k > 0 && k < n) frame.add(beam([x, lv + 1.0, W.z - 0.35], [x, lv + 1.0, W.z + 0.35], 0.06, 0.06, 0), beam([x, lv, W.z], [x, lv + 1.0, W.z], 0.08, 0.08, 0));
    }
    for (const s of [-1, 1]) frame.add(beam([W.x0 - 0.1, lv + W.h + 0.06, W.z + s * W.half], [W.x1 + 0.1, lv + W.h + 0.06, W.z + s * W.half], 0.12, 0.12));
    frame.add(beam([W.x0 - 0.2, lv + W.h + 0.56, W.z], [W.x1 + 0.2, lv + W.h + 0.56, W.z], 0.1, 0.1));
    const roof = B.part('shingle', { tint: [0.8, 0.74, 0.66], name: 'ropeWalkRoof', follow: frame.id });
    for (const s of [-1, 1]) roof.add(beam([W.x0 - 0.3, lv + W.h + 0.34, W.z + s * (W.half + 0.12) * 0.5], [W.x1 + 0.3, lv + W.h + 0.34, W.z + s * (W.half + 0.12) * 0.5], 1.05, 0.05, 0, { roll: s * 0.62 }));
    // the strands laid along it, the wheel at the east end, the top's sledge and a coil of new rope at the west
    const rp = B.part('rope', { tint: [0.86, 0.76, 0.58], name: 'strands', follow: frame.id });
    for (const dz of [-0.2, 0, 0.2]) rp.add(rod([W.x0 + 2.2, lv + 1.05, W.z + dz * 0.3], [W.x1 - 0.9, lv + 1.05, W.z + dz], 0.016, 0.016, 5));
    rp.add(rod([W.x0 + 0.4, lv + 0.85, W.z], [W.x0 + 2.2, lv + 1.05, W.z], 0.034, 0.034, 6));
    for (let k = 0; k < 5; k++) rp.add(ring(0.34 - k * 0.012, 0.034, 16, 6).translate(W.x0 - 0.9, lv + 0.05 + k * 0.066, W.z + 0.15));
    const wheel = B.part('oak', { tint: wood(), name: 'ropeWheel', follow: frame.id });
    const wx = W.x1 - 0.6;
    wheel.add(ring(0.62, 0.045, 20, 6).rotateZ(Math.PI / 2).translate(wx, lv + 1.1, W.z), beam([wx - 0.05, lv, W.z - 0.4], [wx - 0.05, lv + 1.75, W.z - 0.25], 0.1, 0.1), beam([wx - 0.05, lv, W.z + 0.4], [wx - 0.05, lv + 1.75, W.z + 0.25], 0.1, 0.1), beam([wx - 0.05, lv + 1.7, W.z - 0.4], [wx - 0.05, lv + 1.7, W.z + 0.4], 0.1, 0.16));
    for (let k = 0; k < 4; k++) wheel.add(rod([wx, lv + 1.1 - Math.cos((k * Math.PI) / 4) * 0.6, W.z - Math.sin((k * Math.PI) / 4) * 0.6], [wx, lv + 1.1 + Math.cos((k * Math.PI) / 4) * 0.6, W.z + Math.sin((k * Math.PI) / 4) * 0.6], 0.02, 0.02, 4));
    wheel.add(box(0.5, 0.3, 0.45, W.x0 + 2.2, lv + 0.9, W.z), box(0.7, 0.1, 0.6, W.x0 + 2.2, lv + 0.7, W.z));
  }

  // ---------------------------------------------------------------- the workshop
  {
    const W = Lo.shed;
    const h = W.h;
    const post = B.part('oak', { tint: wood(), name: 'shedFrame' });
    for (const x of [W.x0 + 0.1, (W.x0 + W.x1) / 2, W.x1 - 0.1]) post.add(beam([x, lv, W.z1 - 0.1], [x, lv + h - 0.4, W.z1 - 0.1], 0.18, 0.18, 0.02), beam([x, lv + h + 0.35, W.z0 + 0.1], [x, lv + h - 0.42, W.z1 + 0.3], 0.12, 0.16, 0.015));
    post.add(beam([W.x0 - 0.1, lv + h - 0.36, W.z1 - 0.1], [W.x1 + 0.1, lv + h - 0.36, W.z1 - 0.1], 0.16, 0.2), beam([W.x0 - 0.1, lv + h + 0.3, W.z0 + 0.12], [W.x1 + 0.1, lv + h + 0.3, W.z0 + 0.12], 0.16, 0.16));
    for (const x of [W.x0 + 0.1, (W.x0 + W.x1) / 2, W.x1 - 0.1]) post.add(beam([x, lv + h - 1.0, W.z1 - 0.1], [x + (x > (W.x0 + W.x1) / 2 ? -0.6 : 0.6), lv + h - 0.4, W.z1 - 0.1], 0.08, 0.08));
    const plankV = () => box(0.24, 1, 0.03);
    for (let x = W.x0 + 0.12; x < W.x1; x += 0.25) B.inst('wallPlank', plankV, 'board', mat4(x, lv + (h + 0.3) / 2, W.z0 + 0.12, 0, 0, 0, [1, h + 0.3, 1]), { tint: tint(R, 0.1, 0.04, [0.66, 0.58, 0.48]), name: 'shedBack' });
    for (const x of [W.x0 + 0.1, W.x1 - 0.1]) for (let z = W.z0 + 0.25; z < W.z1 - 0.6; z += 0.25) B.inst('wallPlank', plankV, 'board', mat4(x, lv + (h + 0.3 - (z - W.z0) * 0.2) / 2, z, 0, Math.PI / 2, 0, [1, h + 0.3 - (z - W.z0) * 0.2, 1]), { tint: tint(R, 0.1, 0.04, [0.66, 0.58, 0.48]), name: 'shedSide' });
    // the roof: boards under shingles, sloping to the front
    const zr0 = W.z0 - 0.25, zr1 = W.z1 + 0.5;
    B.piece('shingle', beam([(W.x0 + W.x1) / 2, lv + h + 0.52, zr0], [(W.x0 + W.x1) / 2, lv + h - 0.28, zr1], W.x1 - W.x0 + 0.7, 0.07, 0), { tint: [0.8, 0.74, 0.66], name: 'shedRoof', follow: post.id });
    // the bench along the back wall: a thick top on trestle legs, a vice, planks on it; tools on the wall
    const bz = W.z0 + 0.62;
    const bench = B.piece('oak', [box(W.x1 - W.x0 - 1.4, 0.09, 0.7, (W.x0 + W.x1) / 2, lv + 0.86, bz), ...[W.x0 + 1.1, (W.x0 + W.x1) / 2, W.x1 - 1.1].flatMap((x) => [beam([x, lv, bz - 0.25], [x, lv + 0.82, bz - 0.25], 0.09, 0.09), beam([x, lv, bz + 0.25], [x, lv + 0.82, bz + 0.25], 0.09, 0.09), beam([x, lv + 0.3, bz - 0.25], [x, lv + 0.3, bz + 0.25], 0.06, 0.06)])], { tint: wood(), name: 'bench' });
    B.part('board', { follow: bench.id, tint: wood(PINE) }).add(box(2.2, 0.045, 0.2, W.x0 + 3.5, lv + 0.93, bz + 0.05), box(1.8, 0.045, 0.2, W.x1 - 2.0, lv + 0.93, bz - 0.1));
    const rail = B.piece('oak', box(W.x1 - W.x0 - 1.6, 0.07, 0.04, (W.x0 + W.x1) / 2, lv + 1.75, W.z0 + 0.16), { tint: wood(), name: 'toolRail' });
    const tools = B.part('iron', { follow: rail.id, tint: [0.52, 0.5, 0.5], name: 'tools' });
    const hafts = B.part('wood', { follow: rail.id, tint: [0.7, 0.55, 0.38] });
    for (let k = 0; k < 9; k++) {
      const x = W.x0 + 1.2 + k * 0.58, z = W.z0 + 0.2;
      if (k % 3 === 0) (hafts.add(rod([x, lv + 1.72, z], [x, lv + 1.0, z], 0.016, 0.016, 5)), tools.add(box(0.2, 0.05, 0.03, x + 0.06, lv + 1.0, z)));
      else if (k % 3 === 1) (hafts.add(box(0.12, 0.1, 0.03, x, lv + 1.62, z)), tools.add(box(0.11, 0.62, 0.006, x + 0.02, lv + 1.28, z)));
      else (hafts.add(rod([x, lv + 1.72, z], [x, lv + 1.38, z], 0.014, 0.014, 5)), hafts.add(rod([x - 0.09, lv + 1.36, z], [x + 0.09, lv + 1.36, z], 0.045, 0.045, 8)));
    }
    // a grindstone in its trough by the front post, a chopping block
    const gx = W.x0 - 0.9, gz = W.z1 - 0.4;
    const gr = B.piece('oak', [beam([gx - 0.35, lv, gz - 0.3], [gx - 0.35, lv + 0.7, gz - 0.3], 0.08, 0.08), beam([gx + 0.35, lv, gz - 0.3], [gx + 0.35, lv + 0.7, gz - 0.3], 0.08, 0.08), beam([gx - 0.35, lv, gz + 0.3], [gx - 0.35, lv + 0.7, gz + 0.3], 0.08, 0.08), beam([gx + 0.35, lv, gz + 0.3], [gx + 0.35, lv + 0.7, gz + 0.3], 0.08, 0.08), box(0.85, 0.3, 0.2, gx, lv + 0.52, gz - 0.2), box(0.85, 0.3, 0.2, gx, lv + 0.52, gz + 0.2)], { tint: wood(), name: 'grindstoneFrame' });
    B.part('stone', { follow: gr.id, tint: [0.8, 0.78, 0.72] }).add(lathe([[0.001, -0.06], [0.33, -0.06], [0.33, 0.06], [0.001, 0.06]], 20).rotateX(Math.PI / 2).translate(gx, lv + 0.72, gz));
    B.part('iron', { follow: gr.id, tint: [0.5, 0.48, 0.46] }).add(rod([gx, lv + 0.72, gz - 0.32], [gx, lv + 0.72, gz + 0.5], 0.015, 0.015, 5), rod([gx, lv + 0.72, gz + 0.5], [gx, lv + 0.5, gz + 0.5], 0.015, 0.015, 5));
  }
  void ctx;
  return { parts: B };
}

const madd3 = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
/** The direction across a plank lying on the frames between two points of a section (for the beam's width). */
const sideOf = (a, b) => {
  const d = [0, b[1] - a[1], b[2] - a[2]];
  const l = Math.hypot(d[1], d[2]) || 1;
  // (the plank's face normal: across the section's line, in its plane)
  return [0, -d[2] / l, d[1] / l];
};

/** Strakes of plank from the keel to the frames' heads, all planked (the hull on the stocks). */
const STRAKES = 11;

/**
 * The hull on the stocks (the slip of world/gen/port/docksLayout.js): its keel, stem and sternpost, its frames, the
 * ribbands holding them fair, its planking, the shores under her bilges and the cross spalls over.
 * o.frames: how many of its frames are up (from the stern; all by default); o.planks: the share of
 * its strakes planked (0..1, the whole length; none given: the first strakes low down aft, as the
 * docks are drawn at rest). In the docks' frame.
 */
export function slipHull(B, Lo, R, wood, o = {}) {
  const lv = Lo.level;
  const S = Lo.slip;
  const F = Lo.frames;
  const nf = Math.max(0, Math.min(F.length, o.frames ?? F.length));
  const kx0 = S.x0 + 0.6, kx1 = S.x1 - 1.3;
  const ky = (x) => lv + S.keel0 + ((S.keel1 - S.keel0) * (x - S.x0)) / (S.x1 - S.x0);
  const keel = B.piece('oak', [beam([kx0, ky(kx0) + 0.18, S.z], [kx1, ky(kx1) + 0.18, S.z], 0.3, 0.36, 0.02), beam([kx0 + 0.5, ky(kx0) + 0.5, S.z], [kx1 - 0.4, ky(kx1) + 0.5, S.z], 0.24, 0.26, 0.02)], { tint: wood(), name: 'keel' });
  // the stem (curved up and forward) and the sternpost (raked aft)
  const st = [];
  for (let k = 0; k < 6; k++) {
    const a0 = (k / 6) * 1.25, a1 = ((k + 1) / 6) * 1.25;
    const pt = (a) => [kx1 - 0.3 + Math.sin(a) * 2.3, ky(kx1) + 0.2 + (1 - Math.cos(a)) * 3.0 + a * 0.9, S.z];
    st.push(beam(pt(a0), pt(a1), 0.26, 0.32, 0.02, { side: [0, 0, 1] }));
  }
  B.part('oak', { tint: wood(), name: 'stem', follow: keel.id }).add(...st);
  B.part('oak', { tint: wood(), name: 'sternpost', follow: keel.id }).add(beam([kx0 + 0.2, ky(kx0) + 0.2, S.z], [kx0 - 0.55, ky(kx0) + S.depth + 0.9, S.z], 0.26, 0.34, 0.02, { side: [0, 0, 1] }), beam([kx0 - 0.5, ky(kx0) + S.depth * 0.72, S.z - 1.5], [kx0 - 0.5, ky(kx0) + S.depth * 0.72, S.z + 1.5], 0.2, 0.26, 0.02));
  // the frames: each a rib of futtocks either side of the keel, their heads free
  const NV = 6;
  const sect = (f, v) => [f.y + v * f.h, f.b * Math.min(1, 0.25 + 0.75 * Math.sqrt(Math.max(0, 1 - Math.abs(1 - v) ** 2.2)))];
  const at = (f, v, s) => {
    const [y, b] = sect(f, v);
    return [f.x, y, S.z + s * b];
  };
  F.forEach((f, k) => {
    if (k >= nf) return;
    const rib = B.part('oak', { tint: wood(), name: `frame${k}` });
    // (floor timber across the keel, then the futtocks up each side)
    rib.add(beam(at(f, 0, -1), at(f, 0, 1), 0.2, 0.22, 0.015));
    for (const s of [-1, 1]) for (let i = 0; i < NV; i++) rib.add(beam(at(f, i / NV, s), at(f, (i + 1) / NV + (i === NV - 1 ? 0.04 * R() : 0), s), 0.17, 0.2, 0.015, { side: [1, 0, 0] }));
  });
  // ribbands holding the frames fair, the first strakes of plank low down aft
  const rb = B.part('wood', { tint: wood(PINE), name: 'ribbands' });
  const pl = B.part('board', { tint: wood([0.95, 0.84, 0.68]), name: 'planking' });
  for (let k = 1; k < F.length; k++) {
    const a = F[k - 1], b = F[k];
    for (const s of [-1, 1]) {
      if (k < nf) for (const v of [0.42, 0.74, 1.0]) rb.add(beam(madd3(at(a, v, s), [0, 0, s * 0.12]), madd3(at(b, v, s), [0, 0, s * 0.12]), 0.09, 0.07, 0));
      const ns = o.planks == null ? (k < F.length * 0.62 ? 3 - (k > F.length * 0.4 ? 1 : 0) - (s > 0 && k > 5 ? 1 : 0) : 0) : k < nf ? Math.round(o.planks * STRAKES) : 0;
      for (let i = 0; i < ns; i++) {
        const v0 = 0.02 + i * 0.085, v1 = v0 + 0.08;
        const m0 = mid(at(a, v0, s), at(a, v1, s)), m1 = mid(at(b, v0, s), at(b, v1, s));
        pl.add(beam(madd3(m0, [0, 0, s * 0.11]), madd3(m1, [0, 0, s * 0.11]), 0.05, Math.hypot(at(a, v1, s)[1] - at(a, v0, s)[1], at(a, v1, s)[2] - at(a, v0, s)[2]) * 0.96, 0, { side: sideOf(at(a, v0, s), at(a, v1, s)) }));
      }
    }
  }
  // shores under her bilges, cross spalls holding the frames' heads
  const sh = B.part('bark', { tint: wood([0.8, 0.72, 0.62]), name: 'shores' });
  for (let k = 1; k < Math.min(nf, F.length - 1); k += 3) for (const s of [-1, 1]) sh.add(rod([F[k].x, lv, S.z + s * (F[k].b + 1.5)], at(F[k], 0.55, s), 0.07, 0.055, 6));
  const sp = B.part('wood', { tint: wood(PINE), name: 'crossSpalls' });
  for (let k = 2; k < Math.min(nf, F.length - 1); k += 3) sp.add(beam(at(F[k], 0.97, -1), at(F[k], 0.97, 1), 0.1, 0.06, 0));
  return B;
}

// ------------------------------------------------------------------ the pieces that come and go with a ship

/**
 * A piece by kind (each in a frame of its own, as the yard's drawing places it):
 *   brow    { a, b, width }: the gangplank from a (its foot on the quay) up to b, cleats, stanchions and man-ropes
 *   stage   { len, drop }: planks slung on ropes, the ropes up `drop` m to the rail (origin: the middle of the planks)
 *   sheers  { h }: two spars from heels ±2.3 m either side to a lashed head h up, a tackle hanging from it
 *   spar    { len }: a mast, lying along +x from its heel at the origin
 *   cart    { load }: a hand cart (its shafts along +x), load { planks, canvas, spar }
 *   launch  {}: the yard's boat (bow +z), thwarts, oars
 *   line    {}: a hawser, a unit long along +y (scaled between its ends)
 */
export function buildDockPiece(kind, p = {}) {
  const B = new Parts((p.seed ?? 1) * 31 + kind.length * 7);
  const R = B.R;
  const wood = (base = OAK) => tint(R, 0.07, 0.03, base);
  switch (kind) {
    case 'slipHull':
      // (the hull on the stocks as far as it has got: { layout, frames, planks })
      slipHull(B, p.layout ?? docksLayout(p), R, wood, { frames: p.frames, planks: p.planks ?? 0 });
      break;
    case 'brow':
      // (its shapes made here, as its file has them: buildings/docks/brow, render/shipyardDrawing.js lays the file's)
      return layBrow(shapesOf(browShapes(p.width ?? 0.9, p.seed)), p);
    case 'stage': {
      const len = p.len ?? 3.6, drop = p.drop ?? 5.3;
      const pl = B.part('board', { tint: wood([0.92, 0.82, 0.66]), name: 'stage' });
      for (const z of [-0.2, 0.08]) pl.add(box(len, 0.05, 0.27, 0, -0.025, z));
      const bars = B.part('oak', { tint: wood(), follow: pl.id });
      const rp = B.part('rope', { tint: [0.82, 0.72, 0.56], follow: pl.id });
      for (const x of [-len / 2 + 0.3, len / 2 - 0.3]) {
        bars.add(beam([x, -0.08, -0.45], [x, -0.08, 0.3], 0.07, 0.06, 0));
        // (the ropes up to her rail: inboard as the side tumbles home)
        rp.add(rod([x, -0.08, -0.42], [x, drop, p.inboard ?? 0.5], 0.014, 0.014, 4), rod([x, -0.08, 0.27], [x, drop, p.inboard ?? 0.5], 0.014, 0.014, 4));
      }
      // a pitch bucket and a pile of oakum on it
      B.part('wood', { follow: pl.id, tint: [0.5, 0.4, 0.3] }).add(lathe([[0.001, 0], [0.1, 0], [0.12, 0.2], [0.1, 0.2], [0.09, 0.02]], 10).translate(len / 2 - 0.7, 0, -0.1));
      B.part('straw', { follow: pl.id, tint: [0.75, 0.62, 0.42] }).add(lump(0.12, [1.2, 0.5, 1], 0.3, R, 1).translate(-len / 2 + 0.7, 0.04, -0.1));
      break;
    }
    case 'sheers': {
      const h = p.h ?? 13;
      const legs = B.part('bark', { tint: wood([1.0, 0.9, 0.74]), name: 'sheers' });
      for (const s of [-1, 1]) legs.add(rod([0, 0, s * 2.3], [0, h, s * 0.1], 0.14, 0.09, 10));
      const rp = B.part('rope', { tint: [0.82, 0.72, 0.56], follow: legs.id });
      rp.add(ring(0.18, 0.045, 12, 6).translate(0, h - 0.25, 0), rod([0, h - 0.1, 0], [9, 0.4, 0], 0.02, 0.02, 5), rod([0, h - 0.1, 0], [-9, 0.4, 0], 0.02, 0.02, 5));
      for (const dz of [-0.04, 0.04]) rp.add(rod([0.25, h - 0.7, dz], [0.25, 2.2, dz], 0.012, 0.012, 4));
      B.part('oak', { tint: [0.6, 0.5, 0.4], follow: legs.id }).add(lump(0.15, [0.6, 1.2, 1], 0.05, R, 0).translate(0.25, h - 0.7, 0), lump(0.14, [0.6, 1.2, 1], 0.05, R, 0).translate(0.25, 2.2, 0));
      break;
    }
    case 'spar': {
      const len = p.len ?? 14;
      const sp = B.piece('bark', rod([0, 0, 0], [len, 0, 0], 0.3, 0.2, 14), { tint: wood([1.02, 0.92, 0.74]), name: 'spar' });
      B.part('iron', { follow: sp.id, tint: [0.4, 0.38, 0.36] }).add(...[0.12, 0.4, 0.68, 0.94].map((u) => hoop(0.3 - 0.1 * u + 0.004, 0, 0.07, 0.008, 14).rotateZ(-Math.PI / 2).translate(len * u, 0, 0)));
      B.part('rope', { follow: sp.id, tint: [0.82, 0.72, 0.56] }).add(ring(0.27, 0.03, 12, 6).rotateZ(Math.PI / 2).translate(len * 0.62, 0, 0));
      break;
    }
    case 'cart': {
      const L = 2.0, W = 1.05, bed = 0.66, wr = 0.56;
      const body = B.part('board', { tint: wood([0.74, 0.64, 0.5]), name: 'cart' });
      body.add(box(L, 0.05, W, 0, bed, 0), box(L, 0.22, 0.04, 0, bed + 0.13, -W / 2), box(L, 0.22, 0.04, 0, bed + 0.13, W / 2), box(0.04, 0.22, W, -L / 2, bed + 0.13, 0));
      const fr = B.part('oak', { tint: wood(), follow: body.id });
      for (const s of [-1, 1]) fr.add(beam([-L / 2, bed - 0.07, s * 0.42], [L / 2 + 1.3, bed + 0.02, s * 0.36], 0.07, 0.07), ring(wr, 0.04, 20, 6).rotateX(Math.PI / 2).translate(0, wr, s * (W / 2 + 0.12)), rod([0, wr, s * (W / 2 + 0.04)], [0, wr, s * (W / 2 + 0.2)], 0.08, 0.08, 8));
      for (const s of [-1, 1]) for (let k = 0; k < 4; k++) fr.add(rod([-Math.cos((k * Math.PI) / 4) * wr, wr - Math.sin((k * Math.PI) / 4) * wr, s * (W / 2 + 0.12)], [Math.cos((k * Math.PI) / 4) * wr, wr + Math.sin((k * Math.PI) / 4) * wr, s * (W / 2 + 0.12)], 0.022, 0.022, 4));
      fr.add(rod([0, wr, -W / 2 - 0.2], [0, wr, W / 2 + 0.2], 0.045, 0.045, 6), beam([L / 2 + 1.25, bed + 0.02, -0.4], [L / 2 + 1.25, bed + 0.02, 0.4], 0.05, 0.05), beam([L / 2 - 0.1, 0, 0], [L / 2 - 0.1, bed - 0.05, 0], 0.07, 0.07));
      const ld = p.load ?? {};
      if (ld.planks) {
        const pk = B.part('board', { tint: wood(PINE), name: 'cartPlanks', follow: body.id });
        for (let k = 0; k < 6; k++) pk.add(box(2.6 + R() * 0.3, 0.045, 0.24, 0.2 + R.jit(0.08), bed + 0.06 + Math.floor(k / 2) * 0.05, -0.14 + (k % 2) * 0.27 + (ld.canvas ? -0.12 : 0)));
        B.part('iron', { follow: body.id, tint: [0.3, 0.29, 0.28] }).add(lathe([[0.001, 0], [0.13, 0], [0.15, 0.26], [0.13, 0.26], [0.12, 0.02]], 10).translate(-0.75, bed + 0.03, 0.3)); // a pitch kettle
        B.part('straw', { follow: body.id, tint: [0.75, 0.62, 0.42] }).add(lump(0.18, [1.3, 0.6, 1], 0.3, R, 1).translate(-0.7, bed + 0.12, -0.25)); // oakum
        for (const q of B.list.slice(pk.id)) q.when = 'planks';
      }
      if (ld.canvas) B.part('cloth', { tint: [1.05, 1.0, 0.86], name: 'cartCanvas', follow: body.id }).add(rod([-0.9, bed + 0.3, 0.3], [0.95, bed + 0.3, 0.3], 0.17, 0.17, 10), rod([-0.8, bed + 0.58, 0.18], [0.85, bed + 0.58, 0.18], 0.15, 0.15, 10)).when = 'canvas';
      // (`when`: its file draws the load when the yard's ctx says so: world/gen/building/docksDesign.js, render/shipyardDrawing.js)
      break;
    }
    case 'launch': {
      // a yard boat: flat-floored, her sides flared, a transom; thwarts and a pair of oars along them
      const Lb = 5.2, Bm = 1.7, Dp = 0.62;
      const hull = B.part('board', { tint: wood([0.5, 0.46, 0.4]), name: 'launch' });
      const N = 8;
      const half = (u) => (Bm / 2) * Math.min(1, 0.34 + 1.5 * Math.sqrt(Math.max(0, u * (1.02 - u))) * (u > 0.5 ? 1 : 1.25));
      const zAt = (u) => -Lb / 2 + u * Lb;
      for (let k = 0; k < N; k++) {
        const u0 = k / N, u1 = (k + 1) / N;
        for (const s of [-1, 1]) {
          const a0 = [s * half(u0) * 0.7, 0.02 + (u0 > 0.8 ? (u0 - 0.8) * 1.1 : 0), zAt(u0)], a1 = [s * half(u1) * 0.7, 0.02 + (u1 > 0.8 ? (u1 - 0.8) * 1.1 : 0), zAt(u1)];
          const t0 = [s * half(u0), Dp + (u0 > 0.8 ? (u0 - 0.8) * 0.5 : 0), zAt(u0)], t1 = [s * half(u1), Dp + (u1 > 0.8 ? (u1 - 0.8) * 0.5 : 0), zAt(u1)];
          hull.add(quad(a0, a1, t1, t0, s > 0), quad(a0, a1, t1, t0, s < 0));
        }
        const b0 = [half(u0) * 0.7, 0.02 + (u0 > 0.8 ? (u0 - 0.8) * 1.1 : 0), zAt(u0)], b1 = [half(u1) * 0.7, 0.02 + (u1 > 0.8 ? (u1 - 0.8) * 1.1 : 0), zAt(u1)];
        hull.add(quad([-b0[0], b0[1], b0[2]], [b0[0], b0[1], b0[2]], [b1[0], b1[1], b1[2]], [-b1[0], b1[1], b1[2]], true), quad([-b0[0], b0[1], b0[2]], [b0[0], b0[1], b0[2]], [b1[0], b1[1], b1[2]], [-b1[0], b1[1], b1[2]], false));
      }
      hull.add(quad([-half(0) * 0.7, 0.02, zAt(0)], [half(0) * 0.7, 0.02, zAt(0)], [half(0), Dp, zAt(0)], [-half(0), Dp, zAt(0)], false), quad([-half(0) * 0.7, 0.02, zAt(0)], [half(0) * 0.7, 0.02, zAt(0)], [half(0), Dp, zAt(0)], [-half(0), Dp, zAt(0)], true));
      const in2 = B.part('oak', { tint: wood(), follow: hull.id, name: 'thwarts' });
      for (const u of [0.2, 0.42, 0.62, 0.8]) in2.add(box(half(u) * 2 - 0.06, 0.04, 0.24, 0, Dp - 0.2, zAt(u)));
      for (const s of [-1, 1]) in2.add(rod([s * 0.3, Dp - 0.12, -1.9], [s * 0.36, Dp - 0.1, 1.7], 0.025, 0.02, 5), box(0.12, 0.02, 0.5, s * 0.3, Dp - 0.12, -2.0));
      B.part('rope', { follow: hull.id, tint: [0.82, 0.72, 0.56] }).add(ring(0.22, 0.03, 12, 5).translate(0, 0.08, Lb / 2 - 0.9));
      break;
    }
    case 'line':
    default:
      B.piece('rope', rod([0, 0, 0], [0, 1, 0], 1, 1, 6, false), { tint: [0.8, 0.7, 0.54], name: 'hawser' });
      break;
  }
  return { parts: B };
}

// ------------------------------------------------------------------ the brow: its shapes once, laid to its length

/**
 * The brow's shapes (FEAT-200, PLAN3 GW: its file buildings/docks/brow, world/gen/building/docksDesign.js), each made once along
 * its own axis, a unit long: the stringers, the deck's planks (a third of its width each), a cleat, a stanchion, the
 * man-ropes (upper and lower), a step and the steps' side, the trestle's leg and its cap; each part its look and tint.
 * layBrow lays them to the brow's length: how long a thing is is its parameters', the file holds its shapes once.
 */
export function browShapes(w = 0.9, seed = 1) {
  const B = new Parts((seed ?? 1) * 31 + 'brow'.length * 7);
  const R = B.R;
  const wood = (base = OAK) => tint(R, 0.07, 0.03, base);
  // (the tints drawn in the order the brow's parts were made: its deck, cleats, stanchions, steps, trestle)
  const deck = wood([0.8, 0.7, 0.58]), cleat = wood(PINE), post = wood(), step = wood([0.8, 0.7, 0.58]), trestle = wood();
  const rope = [0.82, 0.72, 0.56];
  const unit = (sec) => prism(sec, 1); // (a beam's section along +z, a unit long: frameAlong lays it)
  B.piece('board', unit(chamferSection(0.1, 0.16, 0.01)), { tint: deck, name: 'stringer' });
  B.piece('board', unit(chamferSection(w / 3 - 0.012, 0.045, 0)), { tint: deck, name: 'plank' });
  B.piece('wood', unit(chamferSection(0.045, 0.03, 0)), { tint: cleat, name: 'cleat' });
  B.piece('oak', rod([0, 0, 0], [0, 1, 0], 0.022, 0.018, 5), { tint: post, name: 'stanchion' });
  B.piece('rope', rod([0, 0, 0], [0, 1, 0], 0.013, 0.013, 4), { tint: rope, name: 'manRope' });
  B.piece('rope', rod([0, 0, 0], [0, 1, 0], 0.01, 0.01, 4), { tint: rope, name: 'lowerRope' });
  B.piece('board', box(w, 0.045, 0.27), { tint: step, name: 'step' });
  B.piece('board', unit(chamferSection(0.04, 0.2, 0)), { tint: step, name: 'stepSide' });
  B.piece('oak', unit(chamferSection(0.1, 0.1, 0.012)), { tint: trestle, name: 'trestleLeg' });
  B.piece('oak', unit(chamferSection(0.12, 0.12, 0.012)), { tint: trestle, name: 'trestleCap' });
  return B;
}

/** A Parts list's shapes by name: { name: { mat, tint, geo() } } (a geometry of its own each time). */
export function shapesOf(B) {
  return Object.fromEntries(B.list.map((q) => [q.name, { mat: q.mat, tint: q.tint, geo: () => q.geos[0].clone() }]));
}

const _S = new THREE.Matrix4(), _Q = new THREE.Quaternion(), _Yv = new THREE.Vector3(0, 1, 0);
/** A unit beam (its shape along +z) laid from a to b (frameAlong: its side, its roll). */
function laid(S, a, b, side = null) {
  const { m, len } = frameAlong(a, b, 0, side);
  return S.geo().applyMatrix4(m.clone().multiply(_S.makeScale(1, 1, len)));
}
/** A unit rod (from its foot up y a unit) stood from a to b. */
function stood(S, a, b) {
  const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  const L = d.length();
  _Q.setFromUnitVectors(_Yv, d.normalize());
  return S.geo().applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(a[0], a[1], a[2]), _Q, new THREE.Vector3(1, L, 1)));
}

/**
 * The brow laid from its shapes (browShapes, or its file's: render/shipyardDrawing.js) to its parameters: { a (its foot
 * on the quay), b (its head on her rail), width, steps (down inboard from its head to her deck), deck, trestle (where
 * it leaves the quay's edge), ground }. Its planks and stringers as long as it is, a cleat every 0.36 m, a stanchion
 * every ~1.9 m with its man-ropes between their heads. → { parts }.
 */
export function layBrow(S, p = {}) {
  const B = new Parts(1);
  const a = p.a, b = p.b, w = p.width ?? 0.9;
  const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const len = Math.hypot(d[0], d[1], d[2]);
  const u = d.map((v) => v / len);
  const side = norm3([u[2], 0, -u[0]]);
  const up = norm3([-u[0] * u[1], u[0] * u[0] + u[2] * u[2], -u[2] * u[1]]);
  const at = (s, x, y) => [a[0] + u[0] * s + side[0] * x + up[0] * y, a[1] + u[1] * s + side[1] * x + up[1] * y, a[2] + u[2] * s + side[2] * x + up[2] * y];
  const deck = B.part(S.plank.mat, { tint: S.plank.tint, name: 'brow' });
  for (const x of [-w / 2 + 0.06, w / 2 - 0.06]) deck.add(laid(S.stringer, at(-0.2, x, -0.09), at(len + 0.2, x, -0.09), side));
  for (let i = 0; i < 3; i++) deck.add(laid(S.plank, at(-0.25, (i - 1) * (w / 3), 0), at(len + 0.25, (i - 1) * (w / 3), 0), side));
  const cl = B.part(S.cleat.mat, { tint: S.cleat.tint, name: 'cleats', follow: deck.id });
  for (let s = 0.35; s < len; s += 0.36) cl.add(laid(S.cleat, at(s, -w / 2 + 0.05, 0.04), at(s, w / 2 - 0.05, 0.04), u));
  const st = B.part(S.stanchion.mat, { tint: S.stanchion.tint, name: 'stanchions', follow: deck.id });
  const rp = B.part(S.manRope.mat, { tint: S.manRope.tint, name: 'manRopes', follow: deck.id });
  const n = Math.max(2, Math.round(len / 1.9));
  for (const x of [-w / 2 - 0.02, w / 2 + 0.02]) {
    let prev = null;
    for (let k = 0; k <= n; k++) {
      const s = 0.15 + ((len - 0.3) * k) / n;
      const foot = at(s, x, -0.05);
      const head = [foot[0], foot[1] + 1.0, foot[2]];
      st.add(stood(S.stanchion, foot, head));
      if (prev) rp.add(stood(S.manRope, prev, head), stood(S.lowerRope, [prev[0], prev[1] - 0.45, prev[2]], [head[0], head[1] - 0.45, head[2]]));
      prev = head;
    }
  }
  // the steps down inboard from its head (over her rail) to her deck
  if (p.steps) {
    const sp = B.part(S.step.mat, { tint: S.step.tint, name: 'browSteps', follow: deck.id });
    for (let k = 0; k < p.steps; k++) sp.add(S.step.geo().translate(b[0], b[1] - (k + 1) * 0.25, b[2] + 0.25 + k * 0.25));
    for (const x of [-w / 2 + 0.03, w / 2 - 0.03]) sp.add(laid(S.stepSide, [b[0] + x, b[1] - 0.05, b[2] + 0.05], [b[0] + x, p.deck ?? b[1] - 1, b[2] + 0.2 + p.steps * 0.25]));
  }
  // a trestle under it where it leaves the quay's edge
  if (p.trestle) {
    const [tx, ty, tz] = p.trestle;
    const g = p.ground ?? a[1];
    const tr = B.part(S.trestleLeg.mat, { tint: S.trestleLeg.tint, name: 'browTrestle' });
    tr.add(laid(S.trestleLeg, [tx - side[0] * 0.75, g, tz - side[2] * 0.75], [tx - side[0] * 0.45, ty - 0.2, tz - side[2] * 0.45]), laid(S.trestleLeg, [tx + side[0] * 0.75, g, tz + side[2] * 0.75], [tx + side[0] * 0.45, ty - 0.2, tz + side[2] * 0.45]), laid(S.trestleCap, [tx - side[0] * 0.6, ty - 0.22, tz - side[2] * 0.6], [tx + side[0] * 0.6, ty - 0.22, tz + side[2] * 0.6]));
  }
  return { parts: B };
}

const norm3 = (a) => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
/** A flat four-cornered face (two triangles, one normal), wound a → b → c → d or the other way. */
function quad(a, b, c, d, flip = false) {
  const P = flip ? [a, c, b, a, d, c] : [a, b, c, a, c, d];
  const e1 = [P[1][0] - P[0][0], P[1][1] - P[0][1], P[1][2] - P[0][2]];
  const e2 = [P[2][0] - P[0][0], P[2][1] - P[0][1], P[2][2] - P[0][2]];
  const n = norm3([e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P.flat(), 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(P.flatMap(() => n), 3));
  return g;
}
