/**
 * A top rope (docs/plans/history/PLAN1.md 5): a rock with an anchor over each lane at its top
 * (models/climbRock.js topRope), the rope from the climber's harness up through the anchor and
 * back down to his belayer at the foot, who takes it in as he climbs (SLACK left out). When he
 * comes off, the rope catches him: he falls the slack, then the rope stretches until it holds him
 * (a dynamic rope: a spring of stiffness EA / its length out, both strands), and he hangs on it
 * under the anchor against the face; after a moment he gets back on the rock where he hangs, or,
 * too pumped to, his belayer lowers him to the ground. Pure logic.
 *
 *   ropeCatch(anchor, hips, { slack, height, mass })   where the rope holds him: { drop, stretch,
 *                                                      force (N, at the harness), hang (where his
 *                                                      hips hang: under the anchor), out (m of rope) }
 *   anchorOf(spec, x)                                  the anchor over the lane at x (the rock's frame)
 */
export const ROPE = { slack: 0.3, EA: 25000, hang: 2.5, lower: 1.0, backOn: 0.75, off: 0.35 };

/** The anchor at the top over the lane at x (the rock's local frame: just over its top edge). */
export function anchorOf(spec, x) {
  const t = Math.tan(spec.lean ?? 0);
  return [x, spec.h + 0.25, spec.h * t - 0.1];
}

/**
 * The catch: he comes off with his hips at `hips`, the anchor over him at `anchor` (the same
 * frame: the rock's, its face looking along +z, faceAt(y) its z at height y), the rope out to the
 * belayer at the foot (height: the rock's), the slack left in it. He
 * falls the slack (and what he is out to the side swings him in under the anchor), then the rope
 * stretches s: ½ k s² = m g (h + s), k = EA / the rope out (both strands); the force at the harness
 * k s. Returns { drop (how far below where he came off he stops), stretch, force (N), hang (his
 * hips there: plumb under the anchor, off the face by ROPE.off), out }.
 */
export function ropeCatch(anchor, hips, { slack = ROPE.slack, height = anchor[1], mass = 80, faceAt = () => 0 } = {}) {
  const g = 9.81, W = mass * g;
  const up = Math.hypot(anchor[0] - hips[0], anchor[1] - hips[1], anchor[2] - hips[2]);
  const out = up + height + slack;
  const k = ROPE.EA / out;
  const h = slack;
  const stretch = (W + Math.sqrt(W * W + 2 * k * W * h)) / k;
  const len = up + slack + stretch; // (his side of it, from the anchor to his harness)
  const y = anchor[1] - len;
  // (plumb under the anchor, what he was out to the side swung in; off the face (faceAt(y): its z
  // there, the rock's frame, the face looking along +z) by ROPE.off: an overhang holds him out)
  const hang = [anchor[0], y, Math.max(anchor[2], faceAt(y)) + ROPE.off];
  return { drop: hips[1] - y, stretch, force: k * stretch, hang, out };
}
