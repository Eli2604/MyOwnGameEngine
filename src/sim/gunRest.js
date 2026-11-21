import { shoot } from './wounds.js';

/**
 * The firing points on a range (models/gunRest.js; w.gunRests): each fires a round at its next
 * aim point every `every` s (a little scatter: `spread` rad), from its muzzle 1.3 m over the
 * bench. What the round does is sim/ballistics.js's. The shot's events (the report, the strike,
 * a ricochet's whine) are the ordinary ones: the sound and the impact effects follow.
 */
export function stepGunRests(sim, dt) {
  const w = sim.world;
  for (const G of w.gunRests ?? []) {
    if (!(G.every > 0) || !G.aims?.length) continue;
    G.t = (G.t ?? -1.5) + dt;
    if (G.t < G.every) continue;
    G.t = 0;
    const k = (G.next = ((G.next ?? -1) + 1) % G.aims.length);
    const a = G.aims[k];
    const d = [a[0] - G.p[0], a[1] - G.p[1], a[2] - G.p[2]];
    const l = Math.hypot(d[0], d[1], d[2]) || 1;
    const s = G.spread ?? 0;
    const dir = [d[0] / l + (sim.rand() - 0.5) * 2 * s, d[1] / l + (sim.rand() - 0.5) * 2 * s, d[2] / l + (sim.rand() - 0.5) * 2 * s];
    // (out of the muzzle, past the bench's own voxels)
    const from = [G.p[0] + (dir[0] * 0.75) / 1, G.p[1] + dir[1] * 0.75, G.p[2] + dir[2] * 0.75];
    G.last = shoot(sim, from, dir, { weapon: G.weapon ?? 'rifle', range: 120 });
    G.shots = (G.shots ?? 0) + 1;
  }
}
