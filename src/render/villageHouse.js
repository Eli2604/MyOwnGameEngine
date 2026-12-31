import * as THREE from 'three';
import { housePlan, wallPoint, SIDE_N } from '../world/gen/building/villageHousePlan.js';
import { Parts, box, boxMinMax, beam, rod, lathe, prism, mat4, tint, lump, clean } from './villageKit.js';

/**
 * A village house (library/models/villageHouse.json) modelled from its plan, part by part:
 *
 *  - the ground floor: stone (or plastered) walls of their real thickness, cut into pieces round
 *    the openings (piers, the wall under and over each window), a plinth course, dressed quoins
 *    at the corners, oak lintels and stone sills; or a timber frame like the upper storey;
 *  - the upper storey jettied out on joists: its timber frame (sill beam, wall plate, posts,
 *    rails, down braces, chamfered) proud of the plaster infill panels;
 *  - the gables framed and plastered up to the roof (a king post, a collar);
 *  - windows: oak frames with a mullion and a transom, dark glazing, shutters of boards and
 *    ledges on iron strap hinges (open at their own angles, painted), flower boxes;
 *  - the door's oak frame and its stone step (the door itself: render/doors.js);
 *  - the roof on its rafters, ridge beam and purlins (their ends out past the gables), barge
 *    boards along the verges; covered with clay tiles or wood shingles laid course by course
 *    (each its own instance, staggered, lifted, some missing, mossy ones on the shady side, the
 *    ridge sagging), ridge tiles, a gutter on brackets and a downpipe; or thatch: a thick, lumpy
 *    coat with ragged eaves, in panels, a ridge roll with its spars;
 *  - the chimney stack: stone courses, a corbelled band, a cap, clay pots;
 *  - inside: a table, a bench, a bed of straw.
 *
 * Seeded (params.seed with the house's own): the plaster's and the timber's colours, the shutters'
 * paint and angles, the tiles' tints and which are missing, the moss.
 */

const PLASTER = { cream: [0.96, 0.9, 0.76], ochre: [0.93, 0.78, 0.5], white: [1, 0.98, 0.94], pink: [0.95, 0.8, 0.74], grey: [0.82, 0.82, 0.8] };
const PAINT = [[0.45, 0.62, 0.5], [0.42, 0.52, 0.68], [0.75, 0.4, 0.32], [1, 1, 1], [0.6, 0.7, 0.55], [0.9, 0.8, 0.55]];
const FLOWERS = [[0.85, 0.12, 0.1], [0.95, 0.75, 0.15], [0.6, 0.25, 0.7], [0.95, 0.5, 0.6], [1, 1, 0.92]];

/** The house's u and n directions per side (along the wall, out of it). */
const U_DIR = { front: [1, 0, 0], back: [1, 0, 0], left: [0, 0, 1], right: [0, 0, 1] };

export function buildHouse(params, seed = params.seed ?? 1) {
  const P = housePlan(params);
  const B = new Parts(seed * 31 + 7);
  const R = B.R;
  const { hx, hz, hzU, G, H, wt, ut, S } = P;
  const plaster = tint(R, 0.04, 0.02, PLASTER[P.plaster] ?? PLASTER.cream);
  const oak = R() < 0.5 ? [0.72, 0.62, 0.55] : [0.95, 0.88, 0.8]; // (dark-stained or weathered)
  const paint = R.pick(PAINT);
  const stoneTint = tint(R, 0.06, 0.03);
  const look = { plaster, oak, paint, stoneTint, roofTint: tint(R, 0.1, 0.05), moss: R.range(0.4, 1.4) };
  B.look = look;
  const groundMat = P.ground === 'stone' ? 'stone' : 'plaster';
  const groundTint = P.ground === 'stone' ? stoneTint : plaster;
  // a box on a wall: along it u0..u1, up y0..y1, out o0..o1 (from its outer face)
  const wbox = (side, st, u0, u1, y0, y1, o0, o1) => {
    const a = wallPoint(P, side, st, u0, y0, o0);
    const b = wallPoint(P, side, st, u1, y1, o1);
    return boxMinMax(a.map((v, k) => Math.min(v, b[k])), a.map((v, k) => Math.max(v, b[k])));
  };
  const wp = (side, st, u, y, o) => wallPoint(P, side, st, u, y, o);

  // ---------------------------------------------------------------- the ground floor
  const sides = ['front', 'back', 'left', 'right'];
  if (P.ground !== 'timber') {
    for (const side of sides) {
      const long = side === 'front' || side === 'back';
      // (the long walls run the full width, the end walls between them)
      const L0 = long ? -hx : -hz + wt;
      const L1 = long ? hx : hz - wt;
      const ops = P.openings.filter((o) => o.side === side && o.storey === 0).sort((a, b) => a.u - b.u);
      // the chimney breast on its gable: the wall there is the stack
      const ch = P.chimney && !long && (side === 'left') === P.chimney.side < 0 ? [P.chimney.z0, P.chimney.z1] : null;
      const cuts = [...ops.map((o) => [o.u - o.w / 2, o.u + o.w / 2, o]), ...(ch ? [[ch[0], ch[1], null]] : [])].sort((a, b) => a[0] - b[0]);
      let u = L0;
      const pier = (a, b) => {
        // (in pieces no wider than ~1.2 m: each burns, cracks and falls on its own)
        const n = Math.max(1, Math.ceil((b - a) / 1.2));
        for (let k = 0; k < n; k++) {
          const ua = a + ((b - a) * k) / n;
          const ub = a + ((b - a) * (k + 1)) / n;
          for (const [y0, y1] of [[0.3, G * 0.5], [G * 0.5, G]]) B.piece(groundMat, wbox(side, 0, ua, ub, y0, y1, -wt, 0), { tint: tint(R, 0.03, 0.01, groundTint), name: 'wall' });
        }
      };
      for (const [a, b, o] of cuts) {
        if (a > u + 0.02) pier(u, a);
        if (o) {
          if (o.y0 > 0.32) B.piece(groundMat, wbox(side, 0, a, b, 0.3, o.y0, -wt, 0), { tint: groundTint, name: 'wall' });
          B.piece(groundMat, wbox(side, 0, a, b, o.y1 + (P.ground === 'stone' ? 0.18 : 0), G, -wt, 0), { tint: groundTint, name: 'wall' });
        }
        u = Math.max(u, b);
      }
      if (L1 > u + 0.02) pier(u, L1);
      // the plinth: a course of larger stones, a little proud
      B.piece('ashlar', wbox(side, 0, long ? -hx - 0.05 : -hz - 0.05, long ? hx + 0.05 : hz + 0.05, 0, 0.3, -wt * 0.5, 0.05), { tint: tint(R, 0.04, 0.02, [0.85, 0.83, 0.8]), name: 'plinth' });
    }
    // the quoins: dressed blocks at the corners, long and short in turn
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      let k = 0;
      for (let y = 0.3; y < G - 0.1; y += 0.3, k++) {
        const hgt = Math.min(0.28, G - y - 0.02);
        const la = k % 2 ? 0.48 : 0.26;
        const lb = k % 2 ? 0.26 : 0.48;
        const x0 = sx * hx;
        const z0 = sz * hz;
        const g = boxMinMax([Math.min(x0, x0 - sx * la) - (sx > 0 ? 0 : 0.015), y, Math.min(z0, z0 - sz * lb) - (sz > 0 ? 0 : 0.015)], [Math.max(x0, x0 - sx * la) + (sx > 0 ? 0.015 : 0), y + hgt, Math.max(z0, z0 - sz * lb) + (sz > 0 ? 0.015 : 0)]);
        // (a quoin is an L of two faces: drawn as the block's corner, inset to the wall's thickness)
        B.piece('ashlar', g, { tint: tint(R, 0.05, 0.02, [0.92, 0.88, 0.82]), name: 'quoin', bind: [[x0 - 0.3, y, z0 - 0.3], [x0 + 0.3, y + hgt, z0 + 0.3]] });
      }
    }
  }

  // ---------------------------------------------------------------- timber frames and infill
  for (const F of P.frames) {
    const st = F.storey;
    const T = st === 0 ? wt : ut;
    const fy = (y) => y;
    for (const m of F.members) {
      if (m.kind === 'brace') {
        const a = wp(F.side, st, m.a[0], fy(m.a[1]), 0.0);
        const b = wp(F.side, st, m.b[0], fy(m.b[1]), 0.0);
        const n = SIDE_N[F.side];
        const g = beam(a, b, 0.05, 0.14, 0.012, { side: n });
        // (pushed in: its outer face flush with the frame's)
        g.translate(-n[0] * 0.0, 0, -n[2] * 0.0);
        B.piece('oak', g, { tint: tint(R, 0.06, 0.02, oak), name: 'brace' });
        continue;
      }
      const vertical = m.kind === 'post';
      const g = vertical
        ? beam(wp(F.side, st, (m.u0 + m.u1) / 2, m.y0, -T / 2 + 0.0175), wp(F.side, st, (m.u0 + m.u1) / 2, m.y1, -T / 2 + 0.0175), m.u1 - m.u0, T + 0.035, 0.015, { side: U_DIR[F.side] })
        : beam(wp(F.side, st, m.u0, (m.y0 + m.y1) / 2, -T / 2 + 0.0175), wp(F.side, st, m.u1, (m.y0 + m.y1) / 2, -T / 2 + 0.0175), T + 0.035, m.y1 - m.y0, 0.015);
      B.piece('oak', g, { tint: tint(R, 0.06, 0.02, oak), name: m.kind });
    }
    for (const pn of F.panels) {
      // the infill: lime plaster on wattle, a touch behind the timbers, its own shade
      B.piece('plaster', wbox(F.side, st, pn.u0, pn.u1, pn.y0, pn.y1, -T + 0.02, -0.005), { tint: tint(R, 0.035, 0.015, plaster), name: 'infill' });
    }
  }
  // the jetty: joist ends under the upper storey's overhang, the bracket at each corner
  if (S === 2 && P.J > 0) {
    for (const side of ['front', 'back']) {
      const sz = side === 'front' ? 1 : -1;
      for (let x = -hx + 0.2; x <= hx - 0.15; x += 0.42) {
        B.piece('oak', beam([x, G + 0.03, sz * (hz - 0.2)], [x, G + 0.03, sz * (hzU + 0.04)], 0.11, 0.15, 0.015), { tint: tint(R, 0.06, 0.02, oak), name: 'joist' });
      }
      for (const sx of [-1, 1]) B.piece('oak', beam([sx * (hx - 0.1), G - 0.75, sz * hz], [sx * (hx - 0.1), G - 0.04, sz * (hzU - 0.02)], 0.12, 0.1, 0.015, { side: [1, 0, 0] }), { tint: oak, name: 'bracket' });
    }
  }
  // the floor band of the upper storey over a stone ground floor (the joists' ends on the gables)
  if (S === 2) for (const side of ['left', 'right']) B.piece('oak', wbox(side, 1, -hzU, hzU, G - 0.04, G + 0.05, -ut, 0.04), { tint: oak, name: 'band' });

  // ---------------------------------------------------------------- the gables
  for (const side of ['left', 'right']) {
    const sx = side === 'left' ? -1 : 1;
    const top = hzU * P.tan;
    for (const half of [-1, 1]) {
      // a triangle of plaster each side of the king post
      const sec = half < 0 ? [[-hzU, 0], [0, 0], [0, top]] : [[0, 0], [hzU, 0], [0, top]];
      const g = prism(sec.map(([u, y]) => [u, y]), ut - 0.02);
      // (made in u, y and extruded along +z: turned to face the side)
      g.applyMatrix4(new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 0, sx > 0 ? 1 : -1), new THREE.Vector3(0, 1, 0), new THREE.Vector3(-sx, 0, 0)).setPosition(sx * (hx - 0.005), H, 0));
      // (the basis flips u for the right side: the triangle's u runs along -z there; it is symmetric)
      B.piece('plaster', g, { tint: tint(R, 0.03, 0.01, plaster), name: 'gable' });
    }
    const o = -ut / 2 + 0.035;
    const fx = sx * (hx + 0.035 - ut / 2);
    B.piece('oak', beam([fx, H, 0], [fx, H + top - 0.15, 0], 0.18, ut + 0.07, 0.015, { side: [0, 0, 1] }), { tint: oak, name: 'kingpost' });
    B.piece('oak', beam([fx, H + top * 0.45, -hzU * 0.55], [fx, H + top * 0.45, hzU * 0.55], ut + 0.07, 0.16, 0.015), { tint: oak, name: 'collar' });
    for (const s of [-1, 1]) B.piece('oak', beam([fx, H + 0.08, s * (hzU - 0.1)], [fx, H + top - 0.12, 0], 0.07, ut + 0.07, 0.012, { side: [0, 1, 0] }), { tint: oak, name: 'rafterBlade' });
    void o;
  }

  // ---------------------------------------------------------------- windows and the door
  for (const op of P.openings) {
    const st = Math.min(op.storey, 1);
    const T = op.storey === 0 ? wt : ut;
    const u0 = op.u - op.w / 2;
    const u1 = op.u + op.w / 2;
    const ot = tint(R, 0.05, 0.02, oak);
    if (op.kind === 'door') {
      // the frame: two posts and a head, heavier than a window's; the step stone
      const fw = 0.11;
      const fo = [-0.16, 0.03];
      const frame = B.part('oak', { tint: ot, name: 'doorFrame' });
      frame.add(wbox(op.side, 0, u0 - fw, u0, 0.18, op.y1, fo[0], fo[1]), wbox(op.side, 0, u1, u1 + fw, 0.18, op.y1, fo[0], fo[1]), wbox(op.side, 0, u0 - fw - 0.08, u1 + fw + 0.08, op.y1, op.y1 + 0.2, fo[0], fo[1] + 0.01));
      B.piece('ashlar', wbox(op.side, 0, u0 - 0.25, u1 + 0.25, 0, 0.18, -0.05, 0.42), { tint: tint(R, 0.05, 0.02, [0.8, 0.78, 0.74]), name: 'step' });
      if (P.ground === 'stone') B.piece('ashlar', wbox(op.side, 0, u0 - 0.35, u1 + 0.35, op.y1 + 0.2, op.y1 + 0.42, -wt, 0.015), { tint: [0.9, 0.86, 0.8], name: 'doorLintel' });
      B.mark('opening', wp(op.side, 0, u0, 0, 0), wp(op.side, 0, u1, 0, 0), SIDE_N[op.side], op.y1);
      continue;
    }
    const fw = 0.065;
    const fo = [-0.17, -0.04];
    const frame = B.part('oak', { tint: ot, name: 'windowFrame' });
    frame.add(
      wbox(op.side, st, u0, u0 + fw, op.y0, op.y1, fo[0], fo[1]),
      wbox(op.side, st, u1 - fw, u1, op.y0, op.y1, fo[0], fo[1]),
      wbox(op.side, st, u0, u1, op.y0, op.y0 + fw, fo[0], fo[1]),
      wbox(op.side, st, u0, u1, op.y1 - fw, op.y1, fo[0], fo[1]),
    );
    if (op.w >= 0.65) frame.add(wbox(op.side, st, op.u - 0.025, op.u + 0.025, op.y0, op.y1, fo[0] + 0.01, fo[1] - 0.005));
    if (op.y1 - op.y0 >= 0.85) frame.add(wbox(op.side, st, u0, u1, op.y0 + (op.y1 - op.y0) * 0.66 - 0.022, op.y0 + (op.y1 - op.y0) * 0.66 + 0.022, fo[0] + 0.01, fo[1] - 0.005));
    // the glass: small panes in lead (the cames as fine detail over a dark pane)
    B.piece('glass', wbox(op.side, st, u0 + fw * 0.5, u1 - fw * 0.5, op.y0 + fw * 0.5, op.y1 - fw * 0.5, -0.115, -0.105), { name: 'glass' });
    const lead = B.part('iron', { detail: true, follow: frame.id, tint: [0.6, 0.6, 0.6], name: 'came' });
    for (let y = op.y0 + 0.16; y < op.y1 - 0.08; y += 0.16) lead.add(wbox(op.side, st, u0 + fw, u1 - fw, y - 0.005, y + 0.005, -0.104, -0.098));
    for (let u = u0 + 0.13; u < u1 - 0.08; u += 0.13) if (Math.abs(u - op.u) > 0.05) lead.add(wbox(op.side, st, u - 0.005, u + 0.005, op.y0 + fw, op.y1 - fw, -0.104, -0.098));
    if (op.storey === 0 && P.ground === 'stone') {
      // the oak lintel over it, the stone sill under it
      B.piece('oak', wbox(op.side, 0, u0 - 0.16, u1 + 0.16, op.y1, op.y1 + 0.18, -wt, 0.012), { tint: ot, name: 'lintel' });
    }
    if (op.storey < 2) B.piece('ashlar', wbox(op.side, st, u0 - 0.06, u1 + 0.06, op.y0 - 0.07, op.y0, -T * 0.6, 0.07), { tint: tint(R, 0.04, 0.02, [0.86, 0.83, 0.78]), name: 'sill' });
    // (for the decals, render/decals.js: grime streaks down from the sill, soot over the head)
    B.mark('sill', wp(op.side, st, u0 - 0.06, 0, 0), wp(op.side, st, u1 + 0.06, 0, 0), SIDE_N[op.side], op.y0 - 0.07);
    B.mark('opening', wp(op.side, st, u0, 0, 0), wp(op.side, st, u1, 0, 0), SIDE_N[op.side], op.y1);
    // shutters, most windows: boards on ledges, hung on iron straps, open at their own angle
    if (op.storey < 2 && R() < 0.85) {
      const n = SIDE_N[op.side];
      const ud = U_DIR[op.side];
      const shut = R() < 0.12;
      for (const s of [-1, 1]) {
        const hu = s < 0 ? u0 : u1; // (the hinge, at the opening's side)
        const ang = shut ? 0.05 : R.range(1.9, 2.9); // (0: closed over the window; π: flat back on the wall)
        // the leaf's direction from its hinge: across the window when closed, out and back when open
        const d = [-s * ud[0] * Math.cos(ang) + n[0] * Math.sin(ang), 0, -s * ud[2] * Math.cos(ang) + n[2] * Math.sin(ang)];
        const lw = op.w / 2;
        const hp = wp(op.side, st, hu, 0, 0.03);
        const at = (t, y) => [hp[0] + d[0] * t, y, hp[2] + d[2] * t];
        const leaf = B.part('board', { tint: tint(R, 0.07, 0.03, paint), name: 'shutter', bind: null });
        const nb = 3;
        for (let k = 0; k < nb; k++) {
          const t = (lw * (k + 0.5)) / nb;
          leaf.add(beam(at(t, op.y0 + 0.01 + R.jit(0.01)), at(t, op.y1 - 0.01 + R.jit(0.01)), lw / nb - 0.008, 0.028, 0.006, { side: d }));
        }
        // (its voxels: the wall beside the window it is hung on)
        leaf.bind = (() => {
          const a = wp(op.side, st, hu - s * 0.25, op.y0, -T);
          const b = wp(op.side, st, hu + s * 0.05, op.y1, 0.05);
          return [a.map((v, k) => Math.min(v, b[k])), a.map((v, k) => Math.max(v, b[k]))];
        })();
        const ledge = B.part('board', { tint: tint(R, 0.05, 0.02, paint), follow: leaf.id, name: 'ledge' });
        const off = [-n[0] * 0.0, 0, -n[2] * 0.0];
        // (the ledges on the leaf's inner face: towards the window when closed)
        const inn = [d[2] * s * (op.side === 'front' || op.side === 'right' ? 1 : -1), 0, -d[0] * s * (op.side === 'front' || op.side === 'right' ? 1 : -1)];
        for (const y of [op.y0 + 0.15, op.y1 - 0.15]) {
          const a = at(0.02, y);
          const b = at(lw - 0.02, y);
          ledge.add(beam([a[0] + inn[0] * 0.025 + off[0], y, a[2] + inn[2] * 0.025 + off[2]], [b[0] + inn[0] * 0.025, y, b[2] + inn[2] * 0.025], 0.022, 0.08, 0.005, { side: [0, 1, 0] }));
        }
        const hinge = B.part('iron', { detail: true, follow: leaf.id, name: 'hinge' });
        for (const y of [op.y0 + 0.15, op.y1 - 0.15]) {
          const a = at(-0.03, y);
          const b = at(lw * 0.7, y);
          hinge.add(beam([a[0] - inn[0] * 0.018, y, a[2] - inn[2] * 0.018], [b[0] - inn[0] * 0.018, y, b[2] - inn[2] * 0.018], 0.006, 0.04, 0.002, { side: [0, 1, 0] }));
          hinge.add(rod([hp[0], y - 0.05, hp[2]], [hp[0], y + 0.05, hp[2]], 0.012, 0.012, 6));
        }
      }
    }
    // a flower box under some of the ground floor's front windows
    if (op.storey === 0 && op.side !== 'back' && R() < 0.6) {
      const bx = B.part('board', { tint: tint(R, 0.06, 0.02, paint), name: 'flowerBox' });
      bx.add(wbox(op.side, 0, u0 + 0.02, u1 - 0.02, op.y0 - 0.3, op.y0 - 0.1, 0.08, 0.28));
      const soil = B.part('soil', { follow: bx.id, detail: true, name: 'box soil' });
      soil.add(wbox(op.side, 0, u0 + 0.04, u1 - 0.04, op.y0 - 0.12, op.y0 - 0.09, 0.1, 0.26));
      const leaves = B.part('leaf', { follow: bx.id, detail: true, tint: tint(R, 0.12, 0.05) });
      const blooms = B.part('petal', { follow: bx.id, detail: true, tint: R.pick(FLOWERS) });
      for (let u = u0 + 0.08; u < u1 - 0.06; u += 0.07) {
        const p = wp(op.side, 0, u + R.jit(0.02), op.y0 - 0.08, 0.18 + R.jit(0.05));
        leaves.add(lump(0.06, [1, 0.8, 1], 0.4, R, 0).translate(p[0], p[1] + 0.03, p[2]));
        if (R() < 0.7) blooms.add(lump(0.028, [1, 0.7, 1], 0.3, R, 0).translate(p[0] + R.jit(0.03), p[1] + 0.09 + R.jit(0.03), p[2] + R.jit(0.03)));
      }
      const br = B.part('iron', { follow: bx.id, detail: true });
      for (const u of [u0 + 0.1, u1 - 0.1]) br.add(wbox(op.side, 0, u - 0.01, u + 0.01, op.y0 - 0.45, op.y0 - 0.28, 0, 0.26));
    }
  }

  // ---------------------------------------------------------------- the roof
  buildRoof(B, P, look);

  // ---------------------------------------------------------------- the chimney
  if (P.chimney) {
    const C = P.chimney;
    const sx = C.side;
    const ox = sx < 0 ? C.x0 : C.x1; // (its outer face)
    const xi = sx < 0 ? C.x1 : C.x0;
    const ch = [0.36, 0.34, 0.31];
    void ch;
    for (let y = 0.3; y < C.top - 0.4; y += 1.0) {
      const y1 = Math.min(C.top - 0.4, y + 1.0);
      // (the upper courses sooted)
      const soot = y1 > P.ridge ? 0.62 : 1;
      B.piece('stone', boxMinMax([Math.min(ox, xi), y, C.z0], [Math.max(ox, xi), y1, C.z1]), { tint: tint(R, 0.04, 0.02, stoneTint.map((c) => c * soot)), name: 'chimney' });
    }
    B.piece('ashlar', boxMinMax([Math.min(ox, xi) - 0.05, C.top - 0.4, C.z0 - 0.05], [Math.max(ox, xi) + 0.05, C.top - 0.26, C.z1 + 0.05]), { tint: [0.6, 0.57, 0.53], name: 'corbel' });
    B.piece('stone', boxMinMax([Math.min(ox, xi), C.top - 0.26, C.z0], [Math.max(ox, xi), C.top - 0.08, C.z1]), { tint: stoneTint.map((c) => c * 0.5), name: 'chimneyTop' });
    B.piece('ashlar', boxMinMax([Math.min(ox, xi) - 0.06, C.top - 0.08, C.z0 - 0.06], [Math.max(ox, xi) + 0.06, C.top, C.z1 + 0.06]), { tint: [0.55, 0.53, 0.5], name: 'cap' });
    // (its soot, render/decals.js: the top courses and the pots)
    B.mark('flue', [Math.min(ox, xi) - 0.06, 0, C.z0 - 0.06], [Math.max(ox, xi) + 0.06, 0, C.z1 + 0.06], null, C.top - 0.9);
    const cx = (ox + xi) / 2;
    const pots = R() < 0.5 ? 1 : 2;
    for (let k = 0; k < pots; k++) {
      const cz = (C.z0 + C.z1) / 2 + (pots === 2 ? (k - 0.5) * 0.36 : 0);
      B.piece('tile', lathe([[0.1, 0], [0.11, 0.02], [0.085, 0.08], [0.075, 0.28], [0.095, 0.3], [0.095, 0.33], [0.07, 0.33], [0.06, 0.05]], 10).translate(cx, C.top, cz), { tint: tint(R, 0.06, 0.03, [0.7, 0.55, 0.5]), name: 'pot', bind: [[cx - 0.2, C.top - 0.5, cz - 0.2], [cx + 0.2, C.top, cz + 0.2]] });
    }
  }

  // ---------------------------------------------------------------- inside
  if (params.furnished !== false) {
    const ix = hx - wt;
    const iz = hz - wt;
    const tx = P.chimney?.side < 0 ? ix - 0.9 : -ix + 0.9;
    const wood = tint(R, 0.08, 0.03, [0.85, 0.75, 0.65]);
    const table = B.part('board', { tint: wood, name: 'table' });
    table.add(box(1.1, 0.06, 0.8, tx, 0.75, 0));
    for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) table.add(beam([tx + a * 0.45, 0.25, b * 0.3], [tx + a * 0.45, 0.72, b * 0.3], 0.07, 0.07, 0.012));
    const bench = B.part('board', { tint: wood, name: 'bench' });
    bench.add(box(1.0, 0.05, 0.28, tx, 0.45, 0.7));
    for (const a of [-1, 1]) bench.add(box(0.05, 0.2, 0.24, tx + a * 0.4, 0.35, 0.7));
    const bed = B.part('board', { tint: wood, name: 'bed' });
    bed.add(box(1.8, 0.12, 0.9, 0, 0.36, -iz + 0.5));
    for (const a of [-1, 1]) bed.add(box(0.08, 0.5, 0.9, a * 0.88, 0.5, -iz + 0.5));
    const straw = B.part('straw', { tint: [0.95, 0.88, 0.7], name: 'mattress' });
    straw.add(lump(0.5, [1.7, 0.18, 0.85], 0.12, R, 2).translate(0, 0.5, -iz + 0.5));
  }
  return { parts: B, plan: P, look };
}

/** The roof: its timbers, then its covering (tiles, shingles or thatch), ridge, gutters. */
function buildRoof(B, P, look) {
  const R = B.R;
  const { hx, y0, half, tan, gx } = P;
  const x0 = -hx - gx;
  const x1 = hx + gx;
  const cos = Math.cos(P.pitch);
  const sin = Math.sin(P.pitch);
  const surf = (z) => y0 + P.rise * (1 - Math.abs(z) / half); // the covering's top (the voxel shell's)
  const coverT = P.roof === 'thatch' ? 0.36 : 0.06; // its thickness, square to the slope
  const sag = (x, f) => -P.sag * Math.sin((Math.PI * (x - x0)) / (x1 - x0)) * f;
  const oak = look.oak;
  // under the covering: boards (or laths), the rafters, the ridge beam and purlins
  const under = (z, d) => surf(z) - (coverT + d) / cos; // a point d below the covering's underside, vertically
  for (let x = -hx + 0.1, k = 0; x <= hx - 0.05; x += 0.55, k++) {
    for (const s of [-1, 1]) {
      const a = [x, under(s * (half - 0.02), 0.08), s * (half - 0.02)];
      const b = [x, under(0, 0.08), 0];
      B.piece('oak', beam(a, b, 0.08, 0.13, 0.012), { tint: tint(R, 0.06, 0.02, oak), name: 'rafter' });
    }
  }
  B.piece('oak', beam([x0 - 0.12, under(0, 0.12) - 0.04, 0], [x1 + 0.12, under(0, 0.12) - 0.04, 0], 0.16, 0.2, 0.015), { tint: oak, name: 'ridgeBeam' });
  for (const s of [-1, 1]) {
    const z = s * half * 0.5;
    B.piece('oak', beam([x0 - 0.1, under(z, 0.2), z], [x1 + 0.1, under(z, 0.2), z], 0.14, 0.16, 0.015, { roll: s * P.pitch }), { tint: oak, name: 'purlin' });
  }
  // barge boards along the verges (tiles and shingles: thatch wraps its own verges)
  if (P.roof !== 'thatch')
    for (const xe of [x0 + 0.02, x1 - 0.02])
      for (const s of [-1, 1]) {
        const a = [xe, surf(s * half) - 0.12, s * half];
        const b = [xe, surf(0) - 0.12, 0];
        B.piece('board', beam(a, b, 0.035, 0.24, 0.006, { side: [1, 0, 0] }), { tint: tint(R, 0.05, 0.02, oak), name: 'barge' });
      }
  if (P.roof === 'thatch') return thatch(B, P, look, { x0, x1, surf, sag, cos, sin });
  // ---- tiles or shingles, course by course from the eaves up
  const tiles = P.roof === 'tiles';
  const tw = tiles ? 0.25 : 0.19; // width
  const tl = tiles ? 0.36 : 0.4; // length down the slope
  const tt = tiles ? 0.018 : 0.014; // thickness
  const gauge = tiles ? 0.2 : 0.15; // the course spacing (each laps over the one below)
  const Ls = half / cos; // eaves to ridge, along the slope
  const key = tiles ? 'tile' : 'shingle';
  // (a shingle: a unit box, scaled per instance; a clay tile: made at its size, curved, only its
  // width scaled: the verges' cut ones)
  const make = () => (tiles ? pantile(tw, tt, tl) : box(1, 1, 1));
  const base = look.roofTint;
  const roofCol = tiles ? [0.98 * base[0], 0.92 * base[1], 0.9 * base[2]] : [0.9 * base[0], 0.88 * base[1], 0.84 * base[2]];
  for (const s of [-1, 1]) {
    const shady = s < 0; // (the north slope: mossier)
    let row = 0;
    for (let d = tl / 2 - 0.04; d < Ls - gauge * 0.4; d += gauge, row++) {
      const stagger = row % 2 ? tw / 2 : 0;
      for (let x = x0 + stagger - (row % 2 ? tw : 0) + tw / 2; x < x1 + 1e-3; x += tw) {
        let xa = Math.max(x0 + 0.005, x - tw / 2);
        let xb = Math.min(x1 - 0.005, x + tw / 2);
        if (xb - xa < tw * 0.35) continue;
        // a few missing, more near the verges and eaves (the wind's)
        const edge = Math.min(x - x0, x1 - x) < 0.5 || row < 2 ? 2 : 1;
        if (R() < 0.012 * edge) continue;
        const w = (xb - xa) * (tiles ? 0.985 : R.range(0.85, 0.98));
        const xm = (xa + xb) / 2;
        const len = tiles ? tl : tl * R.range(0.9, 1.05);
        // its centre along the slope (from the eaves), lifted onto the course under it
        const z = s * (half - (d + 0.0) * cos);
        const lift = tt * 0.5 + (row > 0 ? tt * 0.8 : 0);
        const f = d / Ls;
        const y = surf(z) + lift / cos + sag(xm, f) + R.jit(0.004);
        // tilted a little steeper than the roof (lying on the next course's head), turned a hair
        const tilt = P.pitch + (row > 0 ? 0.035 : 0.01) + R.jit(0.012);
        const m = mat4(xm, y, z, s * tilt, R.jit(0.02), R.jit(0.015), tiles ? [w / tw, 1, 1] : [w, tt, len]);
        let t = tint(R, tiles ? 0.12 : 0.15, tiles ? 0.05 : 0.03, roofCol);
        if (tiles) {
          // every tile its own firing: some flashed dark in the kiln, some pale, some browner
          const f = R();
          if (f < 0.14) t = [t[0] * 0.7, t[1] * 0.6, t[2] * 0.58];
          else if (f < 0.24) t = [t[0] * 1.1, t[1] * 1.08, t[2] * 1.02];
          else if (f < 0.34) t = [t[0] * 0.92, t[1] * 0.86, t[2] * 0.74];
        }
        // moss and lichen: on the shady slope, low down and in the laps; weathered grey shingles
        const mossy = shady ? R() < 0.25 * look.moss * (1.2 - f) : R() < 0.05 * look.moss;
        if (mossy) t = [t[0] * 0.62, t[1] * 0.78, t[2] * 0.45];
        if (!tiles && R() < 0.3) t = [t[0] * 0.8, t[1] * 0.82, t[2] * 0.86];
        B.inst(key, make, tiles ? 'tile' : 'shingle', m, { tint: t, name: key });
        void xa;
        void xb;
      }
    }
  }
  // the ridge: half-round ridge tiles (or a wooden capping board pair)
  const rl = tiles ? 0.4 : 0.5;
  for (let x = x0 + rl / 2, k = 0; x < x1; x += rl * 0.92, k++) {
    const y = surf(0) + sag(x, 1) + 0.02;
    if (tiles) {
      const m = mat4(x, y, 0);
      B.inst('ridgeTile', () => halfPipe(0.12, rl, 0.022), 'tile', m, { tint: tint(R, 0.1, 0.05, roofCol.map((c) => c * 0.92)), name: 'ridgeTile' });
    } else {
      for (const s of [-1, 1]) {
        const m = mat4(x, y - 0.01, s * 0.06, s * P.pitch, 0, 0, [rl, 0.025, 0.2]);
        B.inst('ridgeBoard', () => box(1, 1, 1), 'shingle', m, { tint: tint(R, 0.1, 0.03, roofCol.map((c) => c * 0.8)), name: 'ridgeBoard' });
      }
    }
  }
  // the gutters along the eaves on their brackets, a downpipe at one corner
  const gutterY = y0 - 0.1;
  for (const s of [-1, 1]) {
    const z = s * (half + 0.05);
    // (the wall under the eaves streaked: render/decals.js; both storeys' faces, a jetty between)
    for (const zf of new Set([P.hz, P.hzU])) B.mark('eaves', [x0, 0, s * zf], [x1, 0, s * zf], [0, 0, s], gutterY);
    const gut = B.part('iron', { tint: [0.75, 0.72, 0.7], name: 'gutter', bind: [[x0, gutterY - 0.3, Math.min(z + s * 0.1, z - s * 0.35)], [x1, gutterY + 0.2, Math.max(z + s * 0.1, z - s * 0.35)]] });
    const g = clean(new THREE.CylinderGeometry(0.07, 0.07, x1 - x0 - 0.1, 10, 1, true, Math.PI / 2, Math.PI)).rotateZ(Math.PI / 2);
    // (open side up; both faces drawn: its own inside too)
    const inner = g.clone();
    const pn = inner.attributes.normal;
    for (let k = 0; k < pn.count; k++) pn.setXYZ(k, -pn.getX(k), -pn.getY(k), -pn.getZ(k));
    const idx = inner.attributes.position;
    for (let k = 0; k < idx.count; k += 3) {
      // (reversed winding for the inside)
      const ax = idx.getX(k), ay = idx.getY(k), az = idx.getZ(k);
      idx.setXYZ(k, idx.getX(k + 1), idx.getY(k + 1), idx.getZ(k + 1));
      idx.setXYZ(k + 1, ax, ay, az);
      const nx = pn.getX(k), ny = pn.getY(k), nz = pn.getZ(k);
      pn.setXYZ(k, pn.getX(k + 1), pn.getY(k + 1), pn.getZ(k + 1));
      pn.setXYZ(k + 1, nx, ny, nz);
    }
    gut.add(g.translate((x0 + x1) / 2, gutterY, z), inner.translate((x0 + x1) / 2, gutterY, z));
    const br = B.part('iron', { detail: true, follow: gut.id, name: 'bracket' });
    for (let x = x0 + 0.3; x < x1 - 0.2; x += 0.8) br.add(beam([x, gutterY - 0.075, z - s * 0.15], [x, gutterY - 0.075, z + s * 0.08], 0.02, 0.008, 0.002));
    if (s > 0) {
      const xp = R() < 0.5 ? x0 + 0.35 : x1 - 0.35;
      const pipe = B.part('iron', { tint: [0.75, 0.72, 0.7], follow: gut.id, name: 'downpipe' });
      pipe.add(rod([xp, gutterY - 0.02, z], [xp, gutterY - 0.3, z - 0.1 * s], 0.035, 0.035, 8));
      pipe.add(rod([xp, gutterY - 0.3, P.hzU + 0.07], [xp, 0.12, P.hzU + 0.07], 0.035, 0.035, 8));
      pipe.add(rod([xp, gutterY - 0.3, z - 0.1 * s], [xp, gutterY - 0.3, P.hzU + 0.07], 0.035, 0.035, 8));
      pipe.add(rod([xp, 0.15, P.hzU + 0.07], [xp, 0.06, P.hzU + 0.25], 0.035, 0.04, 8));
      B.mark('pipe', [xp, 0, P.hz], null, [0, 0, 1]);
    }
  }
}

/**
 * A clay pantile, made at its size: w across (x), t thick, len down the slope (z), centred. Its
 * section an S: a wide shallow pan, then a roll standing up a little over 4 cm that the next
 * tile's pan edge tucks under; both edges at the same height, so a course reads as waves. Its top
 * smooth-shaded (the light rolls over the curve), the underside and the lower end closed, the
 * upper end (under the next course) left open.
 */
export function pantile(w, t, len, A = 0.042) {
  const us = [0, 0.175, 0.35, 0.525, 0.7, 0.8, 0.9, 1];
  const c = (u) => (u <= 0.7 ? A * 0.35 * (1 - Math.sin((Math.PI * u) / 0.7)) : A * (0.35 + 0.65 * Math.sin((Math.PI * (u - 0.7)) / 0.3)));
  const dc = (u) => (u <= 0.7 ? (-A * 0.35 * Math.PI * Math.cos((Math.PI * u) / 0.7)) / 0.7 : (A * 0.65 * Math.PI * Math.cos((Math.PI * (u - 0.7)) / 0.3)) / 0.3);
  const P = [];
  const N = [];
  const v = (x, y, z, n) => {
    P.push(x, y, z);
    N.push(n[0], n[1], n[2]);
  };
  const z0 = -len / 2;
  const z1 = len / 2;
  const pt = us.map((u) => {
    const x = (u - 0.5) * w;
    const y = c(u);
    // (the slope across: dy/dx)
    const s = dc(u) / w;
    const l = Math.hypot(s, 1);
    return { x, y, n: [-s / l, 1 / l, 0] };
  });
  for (let k = 0; k < pt.length - 1; k++) {
    const a = pt[k], b = pt[k + 1];
    const ta = a.y + t / 2, tb = b.y + t / 2, ba = a.y - t / 2, bb = b.y - t / 2;
    const na = a.n, nb = b.n, da = na.map((q) => -q), db = nb.map((q) => -q);
    // the top (towards +y), the underside, the lower end (at -z: the eaves' side, towards -z)
    v(a.x, ta, z0, na); v(b.x, tb, z1, nb); v(b.x, tb, z0, nb);
    v(a.x, ta, z0, na); v(a.x, ta, z1, na); v(b.x, tb, z1, nb);
    v(a.x, ba, z0, da); v(b.x, bb, z0, db); v(b.x, bb, z1, db);
    v(a.x, ba, z0, da); v(b.x, bb, z1, db); v(a.x, ba, z1, da);
    const e = [0, 0, -1];
    v(a.x, ba, z0, e); v(b.x, tb, z0, e); v(b.x, bb, z0, e);
    v(a.x, ba, z0, e); v(a.x, ta, z0, e); v(b.x, tb, z0, e);
  }
  // the two long edges
  for (const [q, sx] of [[pt[0], -1], [pt[pt.length - 1], 1]]) {
    const n = [sx, 0, 0];
    const lo = q.y - t / 2, hi = q.y + t / 2;
    if (sx < 0) {
      v(q.x, lo, z0, n); v(q.x, lo, z1, n); v(q.x, hi, z1, n);
      v(q.x, lo, z0, n); v(q.x, hi, z1, n); v(q.x, hi, z0, n);
    } else {
      v(q.x, lo, z0, n); v(q.x, hi, z1, n); v(q.x, lo, z1, n);
      v(q.x, lo, z0, n); v(q.x, hi, z0, n); v(q.x, hi, z1, n);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
  return g;
}

/** A half-round pipe along x (a ridge tile): radius r, length l, wall t, open side down. */
function halfPipe(r, l, t) {
  const sec = [];
  const n = 8;
  for (let k = 0; k <= n; k++) {
    const a = Math.PI - (Math.PI * k) / n;
    sec.push([Math.cos(a) * r, Math.sin(a) * r]);
  }
  for (let k = n; k >= 0; k--) {
    const a = Math.PI - (Math.PI * k) / n;
    sec.push([Math.cos(a) * (r - t), Math.sin(a) * (r - t)]);
  }
  // (a non-convex section: built as quads of an extruded strip, its two ends left open under the ridge)
  const P = [];
  const N = [];
  const add = (p, q) => {
    P.push(...p);
    N.push(...q);
  };
  for (let k = 0; k < n; k++) {
    for (const [rr, sgn] of [[r, 1], [r - t, -1]]) {
      const a0 = Math.PI - (Math.PI * k) / n;
      const a1 = Math.PI - (Math.PI * (k + 1)) / n;
      const p0 = [Math.cos(a0) * rr, Math.sin(a0) * rr];
      const p1 = [Math.cos(a1) * rr, Math.sin(a1) * rr];
      const n0 = [Math.cos(a0) * sgn, Math.sin(a0) * sgn, 0];
      const n1 = [Math.cos(a1) * sgn, Math.sin(a1) * sgn, 0];
      const A = [p0[0], p0[1], -l / 2], Bq = [p1[0], p1[1], -l / 2], C = [p1[0], p1[1], l / 2], D = [p0[0], p0[1], l / 2];
      if (sgn > 0) {
        add(A, n0); add(D, n0); add(C, n1);
        add(A, n0); add(C, n1); add(Bq, n1);
      } else {
        add(A, n0); add(C, n1); add(D, n0);
        add(A, n0); add(Bq, n1); add(C, n1);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
  // (made along z: turned along x by its matrix's roll; here along z → x)
  return g.rotateY(Math.PI / 2);
}

/**
 * Thatch: a thick coat of straw in panels (about a metre along the ridge, a third of the slope
 * down), each a lumpy surface over the roof, the eaves cut ragged and showing their thickness,
 * the verges rolled over; a ridge roll on top pinned with hazel spars.
 */
function thatch(B, P, look, { x0, x1, surf, sag, cos }) {
  const R = B.R;
  const { half } = P;
  const T = 0.36;
  const Ls = half / cos;
  const nx = Math.max(2, Math.round((x1 - x0) / 1.1));
  const nd = 3;
  const col = [1.0 * look.roofTint[0], 0.95 * look.roofTint[1], 0.88 * look.roofTint[2]];
  const noise = (x, d) => 0.035 * Math.sin(x * 7.1 + d * 3.3) * Math.cos(d * 5.7 - x * 2.1) + 0.02 * Math.sin(x * 19 + d * 13);
  for (const s of [-1, 1]) {
    for (let i = 0; i < nx; i++)
      for (let j = 0; j < nd; j++) {
        const xa = x0 + ((x1 - x0) * i) / nx;
        const xb = x0 + ((x1 - x0) * (i + 1)) / nx;
        const da = (Ls * j) / nd;
        const db = (Ls * (j + 1)) / nd;
        const eave = j === 0;
        const nu = 8;
        const nv = 6;
        const pos = [];
        const idx = [];
        const pt = (x, d, out) => {
          // d from the eaves up the slope; out: above the roof's surface (square to it, roughly)
          const z = s * (half - d * cos);
          return [x, surf(z) + sag(x, d / Ls) + out / cos, z];
        };
        // the top: a grid over the panel, lumpy
        for (let v = 0; v <= nv; v++)
          for (let u = 0; u <= nu; u++) {
            const x = xa + ((xb - xa) * u) / nu;
            const d = da + ((db - da) * v) / nv;
            let out = 0.04 + noise(x, d) + (eave && v === 0 ? -0.02 : 0);
            // (rolled down over the verges)
            const ex = Math.min(x - x0, x1 - x);
            if (ex < 0.25) out -= (0.25 - ex) * 0.5;
            const p = pt(x + (u > 0 && u < nu ? R.jit(0.01) : 0), d, out);
            pos.push(...p);
          }
        const row = nu + 1;
        for (let v = 0; v < nv; v++)
          for (let u = 0; u < nu; u++) {
            const a = v * row + u;
            const b = a + 1;
            const c = a + row;
            const dd = c + 1;
            if (s > 0) idx.push(a, b, dd, a, dd, c);
            else idx.push(a, dd, b, a, c, dd);
          }
        // the eaves: the coat's cut ends, ragged, and its underside back to the wall
        if (eave) {
          const base = pos.length / 3;
          for (let u = 0; u <= nu; u++) {
            const x = xa + ((xb - xa) * u) / nu;
            const p = pt(x, 0, 0.02 + noise(x, 0));
            const drop = T * R.range(0.85, 1.25);
            pos.push(...p, p[0], p[1] - drop, p[2] - s * 0.04 + R.jit(0.03), p[0], p[1] - drop * 0.8, p[2] - s * (0.55 + R.jit(0.04)));
          }
          for (let u = 0; u < nu; u++) {
            const a = base + u * 3;
            const b = a + 3;
            // (the top's front edge to the ragged lip, then the lip back under the eaves)
            const ta = u;
            const tb = u + 1;
            if (s > 0) idx.push(ta, a + 1, b + 1, ta, b + 1, tb, a + 1, a + 2, b + 2, a + 1, b + 2, b + 1);
            else idx.push(ta, b + 1, a + 1, ta, tb, b + 1, a + 1, b + 2, a + 2, a + 1, b + 1, b + 2);
          }
        }
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        g.setIndex(idx);
        g.computeVertexNormals();
        B.piece('thatch', clean(g), { tint: tint(R, 0.06, 0.03, j === 0 ? col.map((c) => c * 0.92) : col), name: 'thatch' });
      }
  }
  // the ridge roll, and the spars (liggers) along it pinning it down
  const yr = surf(0) + 0.04;
  for (let i = 0; i < nx; i++) {
    const xa = x0 + 0.05 + ((x1 - x0 - 0.1) * i) / nx;
    const xb = x0 + 0.05 + ((x1 - x0 - 0.1) * (i + 1)) / nx;
    const roll = B.part('thatch', { tint: col.map((c) => c * 0.85), name: 'ridgeRoll' });
    roll.add(rod([xa, yr + sag(xa, 1), 0], [xb, yr + sag(xb, 1), 0], 0.2, 0.2, 10));
    const spars = B.part('bark', { detail: true, follow: roll.id, tint: [0.9, 0.85, 0.75] });
    for (const s of [-1, 1]) {
      spars.add(rod([xa, yr + sag(xa, 1) + 0.04, s * 0.17], [xb, yr + sag(xb, 1) + 0.04, s * 0.17], 0.012, 0.012, 5));
      for (let x = xa + 0.12; x < xb; x += 0.25) spars.add(rod([x, yr + 0.04 + sag(x, 1), s * 0.17], [x + 0.12, yr + 0.15 + sag(x, 1), s * 0.06], 0.01, 0.01, 4));
    }
  }
}
