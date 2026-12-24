/**
 * The Rig's Test physics (FEAT-315): one pane for trying physics on the item (a hit, a push, a splat, going limp, a
 * force clip), apart from its Environment (gravity, buoyancy, wind, the weather). Where and how hard is chosen on the
 * stage: the hit zone under the cursor is lit, a click acts there, a drag from it aims (an arrow) and sets the
 * strength. The tools and the numbers are data (src/files/rules/rigLayout.json testPhysics).
 *
 *   TEST_TOOLS, TEST_TOOL_IDS, TP                      the tools [{ id, label, note }] and the rules
 *   gesture(down, up, rules?)                          → { drag, strength 0..1, screen: [dx, dy] } (px)
 *   dragDirection(screen, basis)                       → world [x, y, z] unit: along the drag in the view plane
 *                                                        (basis: { right, up, forward } of the camera, unit arrays);
 *                                                        no drag: the camera's forward (into the item)
 *   pickZoneByRay(zones, ray, worldOf, scale?)         → the zone nearest a ray within its reach, or null
 *                                                        (ray: { origin, dir }; worldOf(z) → [x, y, z])
 *   testAction({ tool, zone, point, dir, strength, force, clip }, rules?)
 *                                                      → what the tool does there: { tool, zone, force, blow, dv,
 *                                                        at, from, amount, clip }
 *
 * Pure: no three.js, no DOM (the stage and the workbench panel use it; the tests too).
 */
import NAV from '../files/rules/rigLayout.json' with { type: 'json' };

export const TP = NAV.testPhysics;
export const TEST_TOOLS = TP.tools;
export const TEST_TOOL_IDS = TEST_TOOLS.map((t) => t.id);

const clamp01 = (v) => Math.max(0, Math.min(1, v));
const lerp = (a, b, t) => a + (b - a) * t;
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const scale = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const unit = (a) => {
  const l = Math.hypot(a[0], a[1], a[2]);
  return l > 1e-9 ? scale(a, 1 / l) : [0, 0, 0];
};
const r3 = (v) => Math.round(v * 1000) / 1000;

/** A pointer's down and up (px) as a click or a drag, its strength by its length. */
export function gesture(down, up, rules = TP) {
  const dx = (up?.[0] ?? 0) - (down?.[0] ?? 0), dy = (up?.[1] ?? 0) - (down?.[1] ?? 0);
  const len = Math.hypot(dx, dy);
  const drag = len > rules.dragPx;
  return { drag, strength: drag ? clamp01(len / rules.fullPx) : rules.click, screen: [dx, dy] };
}

/** The drag on the screen as a direction in the world: right along +x of the screen, up along its −y. */
export function dragDirection(screen, { right, up, forward }) {
  const [dx, dy] = screen ?? [0, 0];
  if (Math.hypot(dx, dy) < 1e-6) return unit(forward);
  return unit([right[0] * dx - up[0] * dy, right[1] * dx - up[1] * dy, right[2] * dx - up[2] * dy]);
}

/**
 * The zone a ray points at: each zone's place (worldOf) against the ray, within its reach (half its largest size ×
 * scale, at least 12 cm, and a fifth more); the nearest by its reach, a smaller one on a tie.
 */
export function pickZoneByRay(zones, ray, worldOf, k = 1) {
  const d = unit(ray.dir);
  let best = null;
  for (const z of zones ?? []) {
    const p = worldOf(z);
    if (!p) continue;
    const v = sub(p, ray.origin);
    const t = Math.max(0, dot(v, d));
    const off = Math.hypot(...sub(v, scale(d, t)));
    const size = Math.max(...(z.size ?? [0.2]));
    const reach = Math.max(0.12, (size * k) / 2) * 1.2;
    const score = off / reach;
    if (score <= 1 && (!best || score < best.score - 1e-3 || (Math.abs(score - best.score) < 1e-3 && size < best.size))) best = { z, score, size };
  }
  return best?.z ?? null;
}

/** What the tool does at a point (the zone's), along dir, as hard as strength (0..1). */
export function testAction({ tool = TP.default, zone = null, point = null, dir = [0, 0, -1], strength = TP.click, force = 'bullet', clip = null } = {}, rules = TP) {
  const s = clamp01(+strength || 0);
  const u = unit(dir);
  switch (tool) {
    case 'hit':
      return { tool, zone: zone?.id ?? null, force, blow: r3(lerp(rules.hit.min, rules.hit.max, s)), dir: u.map(r3) };
    case 'push':
      return { tool, zone: zone?.id ?? null, at: point, dv: scale(u, s * rules.push.max).map(r3) };
    case 'splat': {
      const at = point ?? null;
      return { tool, zone: zone?.id ?? null, at, from: at ? sub(at, scale(u, rules.splat.from)).map(r3) : null, dir: u.map(r3), amount: r3(lerp(rules.splat.amountMin, rules.splat.amountMax, s)) };
    }
    case 'limp':
      return { tool, zone: zone?.id ?? null, dv: scale(u, s * rules.push.max * 0.5).map(r3) };
    case 'force':
      return { tool, clip };
    default:
      throw new Error(`No test tool “${tool}” (${TEST_TOOL_IDS.join(', ')})`);
  }
}
