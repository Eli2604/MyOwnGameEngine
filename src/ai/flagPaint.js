/**
 * A flag painted from its rules (FEAT-206: the nations' flags are data, public/examples/rigs/frigate.rig.json, rig
 * frigate's tuning 'nation.<id>', 'flag.colours', 'flag.patterns'; src/ai/nations.js reads them).
 *
 *   flagColour(rules, u, v, colours, patterns) → [r, g, b]: the first rule whose conditions all hold ([0, 0, 0] when none)
 *     u along the flag from the hoist to the fly, v down it from the top (0..1)
 *   A rule's conditions (each optional; a rule with none always holds):
 *     'u<', 'u>', 'v<', 'v>': n            u (v) under or over n
 *     cross: [a, b]                         |u − ½| < a or |v − ½| < b (an upright cross)
 *     saltire: d                            within d of a diagonal
 *     disc: { at: [cu, cv], stretch, off: [ox, oy], r }   x = (u − cu)·stretch, y = v − cv: within r of off
 *     bones: { at, stretch, mid, slope, half }            x = (u − at)·stretch, s = (v − mid)·slope: |x ∓ s| < half
 *   Its result: then (rules, the same u, v), pattern (a name in patterns, at u / scale[0], v / scale[1]), or colour (a
 *   name in colours, or [r, g, b]).
 *
 * Written by the local model (qwen2.5-coder:7b, WP-F206) from its spec, after one round of feedback; reviewed.
 */
export function flagColour(rules, u, v, colours, patterns) {
  for (const rule of rules) {
    if (rule['u<'] !== undefined && !(u < rule['u<'])) continue;
    if (rule['u>'] !== undefined && !(u > rule['u>'])) continue;
    if (rule['v<'] !== undefined && !(v < rule['v<'])) continue;
    if (rule['v>'] !== undefined && !(v > rule['v>'])) continue;
    if (rule.cross !== undefined && !(Math.abs(u - 0.5) < rule.cross[0] || Math.abs(v - 0.5) < rule.cross[1])) continue;
    if (rule.saltire !== undefined && !(Math.min(Math.abs(u - v), Math.abs(u - (1 - v))) < rule.saltire)) continue;
    if (rule.disc !== undefined) {
      const { at: [cu, cv], stretch, off: [ox, oy] = [0, 0], r } = rule.disc;
      const x = (u - cu) * stretch;
      const y = v - cv;
      if (!(Math.hypot(x - ox, y - oy) < r)) continue;
    }
    if (rule.bones !== undefined) {
      const { at, stretch, mid, slope, half } = rule.bones;
      const x = (u - at) * stretch;
      const s = (v - mid) * slope;
      if (!(Math.abs(x - s) < half || Math.abs(x + s) < half)) continue;
    }
    if (rule.then !== undefined) return flagColour(rule.then, u, v, colours, patterns);
    if (rule.pattern !== undefined) {
      const [sx, sy] = rule.scale ?? [1, 1];
      return flagColour(patterns[rule.pattern], u / sx, v / sy, colours, patterns);
    }
    const colour = rule.colour;
    return typeof colour === 'string' ? colours[colour] : colour;
  }
  return [0, 0, 0];
}
