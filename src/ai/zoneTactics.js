import { whyNotSpell } from './magic.js';
import { sideOf } from './sides.js';
import { zoneRadius } from './zoneMagic.js';

/**
 * How a magician (ai/magicAI.js) uses the gravity and time spells (ai/zoneMagic.js) in a fight:
 * the first of these that fits, and that he can cast now (learnt, the focus, off cooldown):
 *
 *  1. a grenade coming down within GRENADE_R of him or his own: stasis on it (it hangs there, its
 *     fuse held, till the zone ends: time to get away);
 *  2. a zone of the enemy's (a spell's) over him or his own: dispelled;
 *  3. an enemy charging him (moving at him, within CHARGE_R): heavy gravity on him (pinned), or
 *     stasis;
 *  4. an enemy on a roof (ROOF m over him) or out of his sight behind cover (within COVER_R):
 *     lifted off it, out of it (lift);
 *  5. enemies in cover together (two or more within 4 m, unseen): a well in the open between them
 *     and him, dragging them out (a few metres on his side of them);
 *  6. three or more bunched (within BUNCH m): weightless on them (stranded, floating);
 *  7. three or more moving over open ground (in his sight, within SLOW_R): slow on them;
 *  8. his own team going in (two or more of his side within 8 m moving towards the enemy): haste
 *     round them;
 *  9. a fire spreading by him (fire within 8 m): stasis on it (its spread frozen while they pass).
 *
 * Returns { spell, o (castSpell's options), why, face } or null.
 */
export const GRENADE_R = 7;
export const CHARGE_R = 12;
export const ROOF = 2.5;
export const COVER_R = 25;
export const BUNCH = 4;
export const SLOW_R = 30;

const d3 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const d2 = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);
const mid = (list) => [0, 1, 2].map((k) => list.reduce((s, h) => s + h.p[k], 0) / list.length);

export function zoneTactics(sim, m, { foes = [], sees = () => true, fire = null, now = 0 } = {}) {
  const w = sim.world;
  const can = (s) => !whyNotSpell(m, s, now);
  const side = sideOf(m);
  const own = (w.enemies ?? []).filter((e) => e !== m && !e.dead && e.p && sideOf(e) === side);
  const mine = [m, ...own];
  // 1. a grenade coming in
  if (can('stasis'))
    for (const g of w.projectiles ?? []) {
      if ((g.type ?? 'grenade') !== 'grenade' || !(g.fuse > 0.3) || g.rate === 0) continue;
      if (g.by && sideOf(g.by) === side) continue;
      if (mine.some((e) => d3(e.p, g.p) < GRENADE_R)) return { spell: 'stasis', o: { at: g.p.slice() }, why: 'a grenade', face: g.p };
    }
  // 2. the enemy's zone over us
  if (can('dispel'))
    for (const q of w.zoneSpells ?? []) {
      if (q.dispelled || !q.by || sideOf(q.by) === side || q.by === m) continue;
      if (mine.some((e) => d3([e.p[0], e.p[1] + 1, e.p[2]], q.Z.c) < q.Z.params.width / 2 + 0.5)) return { spell: 'dispel', o: { at: q.Z.c.slice() }, why: 'their zone', face: q.Z.c };
    }
  const live = foes.filter((h) => h.p && !h.dead && !h.zoneFloat && !h.pinned && (h.timeRate ?? 1) > 0.05);
  // 3. a charge
  for (const h of live) {
    const d = d2(h.p, m.p);
    if (d > CHARGE_R || d < 1.5 || !h.moving) continue;
    const to = [m.p[0] - h.p[0], m.p[2] - h.p[2]];
    const L = Math.hypot(to[0], to[1]) || 1;
    if (Math.sin(h.yaw ?? 0) * (to[0] / L) + Math.cos(h.yaw ?? 0) * (to[1] / L) < 0.7) continue;
    const at = [h.p[0], h.p[1] + 1, h.p[2]];
    if (can('heavy')) return { spell: 'heavy', o: { at }, why: 'a charge', face: h.p };
    if (can('stasis')) return { spell: 'stasis', o: { at }, why: 'a charge', face: h.p };
  }
  // 4. on a roof, behind cover
  if (can('lift'))
    for (const h of live) {
      const d = d2(h.p, m.p);
      if (d > COVER_R) continue;
      if (h.p[1] > m.p[1] + ROOF || !sees(h)) return { spell: 'lift', o: { at: [h.p[0], h.p[1] + 0.8, h.p[2]] }, why: h.p[1] > m.p[1] + ROOF ? 'off the roof' : 'out of cover', face: h.p };
    }
  // 5. in cover together: a well in the open
  if (can('well')) {
    const hid = live.filter((h) => d2(h.p, m.p) < COVER_R && !sees(h));
    if (hid.length >= 2) {
      const c = mid(hid);
      if (hid.every((h) => d2(h.p, c) < 4)) {
        const to = [m.p[0] - c[0], 0, m.p[2] - c[2]];
        const L = Math.hypot(to[0], to[2]) || 1;
        const k = Math.min(L * 0.5, zoneRadius(m, 'well') * 0.8);
        return { spell: 'well', o: { at: [c[0] + (to[0] / L) * k, c[1] + 1, c[2] + (to[2] / L) * k] }, why: 'into the open', face: c };
      }
    }
  }
  // 6. bunched: weightless on them
  if (can('weightless') && live.length >= 3) {
    for (const h of live) {
      const near = live.filter((o) => d2(o.p, h.p) < BUNCH);
      if (near.length >= 3 && d2(h.p, m.p) < SLOW_R) {
        const c = mid(near);
        return { spell: 'weightless', o: { at: [c[0], c[1] + 1, c[2]] }, why: 'stranded', face: c };
      }
    }
  }
  // 7. crossing open ground: slow them
  if (can('slow')) {
    const open = live.filter((h) => h.moving && d2(h.p, m.p) < SLOW_R && sees(h));
    if (open.length >= 3) {
      const c = mid(open);
      return { spell: 'slow', o: { at: [c[0], c[1] + 1, c[2]] }, why: 'crossing open ground', face: c };
    }
  }
  // 8. his own going in: haste
  if (can('haste') && live.length) {
    const goers = own.filter((e) => d2(e.p, m.p) < 8 && e.moving);
    if (goers.length >= 2) {
      const c = mid(goers);
      return { spell: 'haste', o: { at: [c[0], c[1] + 1, c[2]] }, why: 'going in', face: c };
    }
  }
  // 9. a fire spreading by him: frozen
  if (fire && can('stasis') && d2(fire.p, m.p) < 8) return { spell: 'stasis', o: { at: fire.p.slice() }, why: 'the fire', face: fire.p };
  return null;
}
