import { makeLine, setPin, unpin, throwCoil, addNet, removeNet, lineAt, pointOf } from '../sim/lines.js';
import { outward, groundBelow, FAST } from './rope.js';

/**
 * The world's ropes (world.ropes: ai/rope.js, ai/ropeTeam.js, ai/windowEntry.js, library/models/rope.json,
 * a helicopter's) as real lines of the one line simulation (sim/lines.js), each world.ropes entry's
 * rope.line (in world.lines too: stepped with every other net). Logic still reads a rope's top and
 * bottom (ai/rope.js); this keeps its line:
 *  - a rappel rope: from its ANCHOR on the roof (rope.anchor: a structure it is slung round, a
 *    chimney, a railing, a beam, a vent pipe, a heavy unit; else a bolt drilled into the roof; models
 *    and the player's: a steel eye back from the edge) along the roof to the EDGE (rope.top: over an
 *    edge protector, held there) and down the wall, the rest of the kit's length (rope.length,
 *    ROPE_KIT) piled at the foot. Lowered by a man (rope.lowered, ai/ropeTeam.js), it leaves his
 *    hands as a coil and falls and runs out by the simulation. A man on it: the rope held at his
 *    harness (his place on it, R.lineS m from the anchor: drawn through his hands by
 *    operator/rig.js, render/enemies.js ropeDrawEnds), taut above him, slack below. Left hanging
 *    after; pullDown lets go of it at the anchor (it slides over the edge and falls).
 *  - a fast rope: from its top (a helicopter's door: moving, it swings under it; a gantry's beam),
 *    the man held at his hands; cut loose (the helicopter's cutRopes), its top let go: it falls.
 *  - a zipline: a steel cable pinned at both ends, nearly taut; the man's pulley on it.
 * Kinds (sim/lines.js LINE_KINDS): rappel 'static' (kernmantle), fast rope 'fastrope' (a thick
 * braid), zipline 'cable'.
 */
/** A rope man's kit: a 30 m static rope (longer where the drop needs it). */
export const ROPE_KIT = 30;
/** The edge protector: the rope this far over the edge's corner. */
const PAD = 0.03;

const KIND_OF = { rappel: 'static', fastrope: 'fastrope', zipline: 'cable' };
/** A fast rope's bag kicked out of the door: out at kick m/s, down at down m/s (the rope runs out of it as it falls). */
export const PAY_OUT = { kick: 0.6, down: -0.5 };

/** A rappel rope's anchor: rope.anchor ({ p, kind }) or a steel eye on the roof 0.4 m back from its edge. */
export function anchorOf(sim, rope) {
  if (rope.anchor?.p) return rope.anchor;
  const n = outward(sim, rope);
  return (rope.anchor = { p: [rope.top[0] - n[0] * 0.4, rope.top[1] + 0.05, rope.top[2] - n[1] * 0.4], kind: 'eye' });
}

/** The line of a world.ropes entry (made on first sight). */
export function lineOfRope(sim, rope) {
  if (rope.line) return rope.line;
  const w = sim.world;
  let N;
  if (rope.kind === 'rappel') {
    const n = outward(sim, rope);
    const A = anchorOf(sim, rope);
    const E = rope.top;
    const edge = [E[0] + n[0] * PAD, E[1] + PAD, E[2] + n[1] * PAD];
    const g = groundBelow(sim, E[0] + n[0] * 0.1, E[1] - 0.3, E[2] + n[1] * 0.1, rope.bottom[1]);
    const foot = [E[0] + n[0] * 0.1, g, E[2] + n[1] * 0.1];
    const run = Math.hypot(edge[0] - A.p[0], edge[1] - A.p[1], edge[2] - A.p[2]);
    const L = rope.length ?? Math.max(ROPE_KIT, run + (E[1] - g) + 3);
    // (laid: along the roof, over the edge, down the wall; the rest coiled at the foot)
    N = makeLine({ kind: KIND_OF.rappel, points: [A.p, edge, foot], length: L, tail: [n[0], 0, n[1]], name: 'rappel rope', owner: rope, voxels: true });
    // (the stretch on the roof straight from the anchor to the edge, the edge on a point)
    const ke = Math.max(1, Math.round(run / N.seg));
    for (let k = 0; k <= ke; k++) {
      const t = k / ke, p = [A.p[0] + (edge[0] - A.p[0]) * t, A.p[1] + (edge[1] - A.p[1]) * t, A.p[2] + (edge[2] - A.p[2]) * t];
      N.x.set(p, k * 3);
      N.px.set(p, k * 3);
    }
    N.rest[ke - 1] = Math.max(N.rest[ke - 1], run - (ke - 1) * N.seg);
    setPin(N, 0, A.p, { voxel: A.kind !== 'eye' && A.kind !== 'bolt', kind: A.kind });
    N.edgeS = ke * N.seg;
    setPin(N, N.edgeS, edge, { kind: 'edge' });
    rope.edge = edge;
    rope.out ??= n;
    if (rope.lowered && rope.owner?.p) {
      // thrown: from his hands, out over the edge and down
      const m = rope.owner;
      const hand = [m.p[0] + n[0] * 0.3, m.p[1] + 1.3, m.p[2] + n[1] * 0.3];
      throwCoil(N, ke, hand, [n[0] * 2.6, 1.2, n[1] * 2.6]);
      N.thrownAt = w.time ?? 0;
    }
  } else if (rope.kind === 'fastrope') {
    const L = rope.length ?? Math.hypot(rope.bottom[0] - rope.top[0], rope.bottom[1] - rope.top[1], rope.bottom[2] - rope.top[2]);
    N = makeLine({ kind: KIND_OF.fastrope, points: [rope.top, [rope.top[0], rope.top[1] - L, rope.top[2]]], length: Math.max(1, L), name: 'fast rope', owner: rope });
    setPin(N, 0, () => rope.top, { kind: rope.attached ? 'helicopter' : 'beam' });
    // (thrown out of a helicopter's door, rope.payOut: its bag kicked out, the rope runs out of it and falls to the
    // ground under it, FEAT-242; it hung there whole from the first moment before, its foot in the air)
    if (rope.payOut) {
      const o = rope.out ?? [0, 0];
      throwCoil(N, 0, rope.top, [o[0] * PAY_OUT.kick, PAY_OUT.down, o[1] * PAY_OUT.kick]);
      N.thrownAt = w.time ?? 0;
    }
  } else {
    const L = Math.hypot(rope.bottom[0] - rope.top[0], rope.bottom[1] - rope.top[1], rope.bottom[2] - rope.top[2]);
    N = makeLine({ kind: KIND_OF.zipline, points: [rope.top, rope.bottom], length: L * 1.0004, name: 'zipline cable', owner: rope });
    setPin(N, 0, rope.top, { kind: 'pole' });
    setPin(N, N.length, rope.bottom, { kind: 'pole' });
  }
  rope.line = N;
  addNet(w, N);
  return N;
}

/**
 * A loaded rope's length between the edge and the man, as a share of the way it runs (a static rope under a man's
 * weight stretches a little: the line drawn a hair short of it, so it is drawn taut).
 */
export const ROPE_LOADED = 0.995;
/**
 * The way a rappel rope runs from its edge e to a man's harness p: straight, while he is out in front of the wall;
 * once he is behind its face (swung in through a window), down the face to the head of the opening over him (the
 * first solid above him in the wall: the lintel) and in under it to him.
 */
export function loadedRun(sim, rope, e, p) {
  const straight = Math.hypot(p[0] - e[0], p[1] - e[1], p[2] - e[2]);
  const n = rope.out ?? outward(sim, rope);
  const T = rope.top;
  const inside = (p[0] - T[0]) * n[0] + (p[2] - T[2]) * n[1];
  if (inside > -0.05) return straight;
  const solid = sim.solid ?? (sim.ai?.solidAt ? (x, y, z) => sim.ai.solidAt(x, y, z) : null);
  if (!solid) return straight;
  // (on the face, where he is along it: the wall a little in from it)
  const f = [p[0] - n[0] * inside, p[2] - n[1] * inside];
  let y = p[1] + 0.1;
  while (y < e[1] - 0.05 && !solid(f[0] - n[0] * 0.08, y, f[1] - n[1] * 0.08)) y += 0.05;
  if (y >= e[1] - 0.05) return straight; // (no wall over him: open to the edge)
  const q = [f[0] + n[0] * 0.03, y, f[1] + n[1] * 0.03];
  return Math.hypot(q[0] - e[0], q[1] - e[1], q[2] - e[2]) + Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
}
/**
 * Held taut from s0 to s1 m along line N (a loaded rope: its points between them that whole length and no more): the
 * segments between them given s1 − s0 shared out, not the line's own spacing, so the man's point on it is not a
 * segment's rounding off where he is (up to half a segment of slack, a loop hanging under a man who hangs on it).
 * Undone the next step (syncRopeLines). Returns his point's index.
 */
function tautTo(N, s0, s1) {
  const k0 = pointOf(N, s0);
  const n = Math.max(1, Math.round((s1 - s0) / N.seg));
  const k = Math.min(N.n - 1, k0 + n);
  if (k <= k0) return k;
  const per = (s1 - s0) / (k - k0);
  const T = (N.tautRest ??= []);
  for (let c = k0; c < k; c++) T.push([c, N.rest[c]]), (N.rest[c] = per);
  // (the bending pairs over them: never pushed further apart than two of the shorter segments)
  for (let c = k0; c < k - 1; c++) T.push([N.nSeg + c, N.rest[N.nSeg + c]]), (N.rest[N.nSeg + c] = 2 * per);
  return k;
}
/** A man on the rope: where his harness (rappel), his hands (fast rope), the pulley (zipline) holds it, and his place on it (m from its start). */
function riderHold(sim, m, R, N) {
  const rope = R.rope;
  if (rope.kind === 'rappel') {
    if (R.phase === 'hook' || R.phase === 'over' || R.phase === 'fall' || R.phase === 'off') return null;
    const p = [m.p[0], m.p[1] + 0.95, m.p[2]];
    const e = rope.edge ?? rope.top;
    // his weight on it: taut from the edge to his harness (FEAT-242: it was the length he had come down, R.s, more
    // than the straight way, a loop of slack hanging under a man who hangs on it); swung in through a window, over
    // its head (the rope down the facade and in under the lintel, not through the wall)
    return { p, s: (N.edgeS ?? 0) + loadedRun(sim, rope, e, p) * ROPE_LOADED, taut: N.edgeS ?? 0 };
  }
  if (rope.kind === 'fastrope') {
    if (R.phase !== 'slide' && R.phase !== 'mount' && R.phase !== 'grip') return null;
    const p = [m.p[0], m.p[1] + FAST.grip, m.p[2]];
    const s = Math.max(0.2, Math.hypot(p[0] - rope.top[0], p[1] - rope.top[1], p[2] - rope.top[2]));
    return { p, s };
  }
  if (R.phase === 'fall' || R.phase === 'land') return null;
  const L = Math.hypot(rope.bottom[0] - rope.top[0], rope.bottom[1] - rope.top[1], rope.bottom[2] - rope.top[2]) || 1;
  const t = Math.max(0, Math.min(1, (R.s ?? 0) / L));
  return { p: [rope.top[0] + (rope.bottom[0] - rope.top[0]) * t, rope.top[1] + (rope.bottom[1] - rope.top[1]) * t, rope.top[2] + (rope.bottom[2] - rope.top[2]) * t], s: t * N.length };
}

/**
 * Every world.ropes entry's line kept (ai/rope.js stepRopes, after the men are moved): made, its
 * riders held, a cut-loose fast rope let go, the lines of ropes gone from the world taken out.
 */
export function syncRopeLines(sim, riders) {
  const w = sim.world;
  const ropes = w.ropes ?? [];
  for (const rope of ropes) {
    const N = lineOfRope(sim, rope);
    // (a helicopter's rope cut loose: its top let go)
    if (rope.kind === 'fastrope' && rope.cutAt != null && !rope.attached && N.pins.has(0)) unpin(N, 0);
    // last step's riders let go, the stretch a loaded rope was held to undone
    for (const k of N.riderPins ?? []) N.pins.delete(k);
    N.riderPins = [];
    if (N.tautRest) for (const [c, r] of N.tautRest) N.rest[c] = r;
    N.tautRest = null;
  }
  for (const m of riders) {
    const R = m.rope;
    const N = R.rope.line;
    if (!N) continue;
    const H = riderHold(sim, m, R, N);
    R.lineS = H ? H.s : null;
    if (!H) continue;
    let k = pointOf(N, H.s);
    if (H.taut != null) k = tautTo(N, H.taut, H.s);
    if (N.pins.has(k)) continue;
    setPin(N, k * N.seg, H.p, { kind: 'rider' });
    N.riderPins.push(k);
  }
  // the lines of ropes no longer in the world (a helicopter's, gone): out of it too
  if (w.lines?.length)
    for (const N of w.lines.slice()) if (N.owner && N.owner.kind && KIND_OF[N.owner.kind] && !ropes.includes(N.owner) && !N.owner.pulled) removeNet(w, N);
}

/** Let go of a rappel rope at its anchor (a pull-down): it slides over the edge and falls; out of world.ropes (its line stays where it lands). */
export function pullDown(sim, rope) {
  const N = rope.line ?? lineOfRope(sim, rope);
  N.pins.clear();
  N.asleep = false;
  // (pulled from below: the top end drawn over the edge)
  for (let k = 0; k < Math.min(N.n, 6); k++) N.px[k * 3 + 1] += 0.02;
  rope.pulled = true;
  const w = sim.world;
  const i = w.ropes?.indexOf(rope) ?? -1;
  if (i >= 0) w.ropes.splice(i, 1);
  w.events?.push({ type: 'ropePulled', pos: rope.top.slice(), time: w.time, name: 'rope pulled down' });
  return N;
}

/**
 * The rope as the figure draws it through his hands (render/enemies.js → operator/rig.js ropeTop,
 * ropeTail): a little above his hold on the line and a little below; no line yet: its top and bottom.
 */
export function ropeDrawEnds(e, rope) {
  const N = rope.line, s = e.rope?.lineS;
  if (!N) return [rope.top, rope.bottom];
  // (not held on it yet: going over the edge, from the edge to a little below it)
  if (s == null) return [rope.edge ?? rope.top, lineAt(N, Math.min(N.length, (N.edgeS ?? 0) + 2.5))];
  return [lineAt(N, Math.max(0, s - 0.9)), lineAt(N, Math.min(N.length, s + 1.4))];
}
