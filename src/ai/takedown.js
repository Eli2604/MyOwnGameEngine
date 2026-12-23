import { forwardOf, awarenessOf } from './perception.js';
import { knows } from './skills.js';

/**
 * The takedown from behind (ai/skills.js military: takedown, which needs the knife and sneaking):
 * up close behind a man who has not noticed him, a hand over his mouth and the knife across his
 * throat: he goes down without a sound worth the name.
 *  - `canTakedown(m, h)`: he has learnt it, has his knife, is on his feet; the other is within
 *    `REACH`, alive, standing, and m is behind him (more than `BEHIND` degrees off the way he faces:
 *    ai/perception.js forwardOf, his field of view: ~200°, not all round) and he has not noticed m
 *    (`awarenessOf` under `UNAWARE`).
 *  - The host's `takedown(m, h)` (sim/simulation.js) does it: the wound (the neck, from behind:
 *    the carotids; sim/anatomy.js), down at once, a sound of a few dB, a `takedown` event.
 * The AI does it in close combat (ai/soldier.js manage) before going for the knife fight; you do
 * it with G (player/walk.js) behind a guard who has not seen you.
 */
export const REACH = 1.3; // m
export const BEHIND = 120; // degrees off his facing
export const UNAWARE = 0.4;

/** Is m behind h (more than BEHIND° off the way h faces)? */
export function behind(m, h) {
  const [fx, fz] = forwardOf(h);
  const dx = m.p[0] - h.p[0];
  const dz = m.p[2] - h.p[2];
  const d = Math.hypot(dx, dz) || 1;
  const c = (dx * fx + dz * fz) / d;
  return Math.acos(Math.max(-1, Math.min(1, c))) * (180 / Math.PI) > BEHIND;
}

/** May m take h down from behind now? (m may be the player: { p, yaw, skills? }) */
export function canTakedown(m, h) {
  if (!m || !h || h.dead || h.down || h.crawling || m.crawling) return false;
  if (!knows(m, 'takedown') || m.noKnife) return false;
  const d = Math.hypot(h.p[0] - m.p[0], h.p[2] - m.p[2]);
  if (d > REACH || Math.abs((h.p[1] ?? 0) - (m.p[1] ?? 0)) > 0.8) return false;
  return behind(m, h) && awarenessOf(h, m) < UNAWARE;
}
