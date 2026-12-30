import { sideOf, PLAYER_SIDE } from './sides.js';
import { traceVoxels } from './sight.js';
import { MATERIALS } from '../sim/materials.js';
import { CLOTH_TEMPLATES } from '../sim/clothPattern.js';
import UNIFORM from '../files/rules/sideUniforms.json' with { type: 'json' };

/**
 * Who is whose, at a glance, and not shooting your own (the known limits: blue and red soldiers
 * looked the same; you could shoot the blue).
 *
 *  - TEAM: each side's colour over the camouflage of its men's uniforms (render/enemies.js: the
 *    figure's uCloth by teamLooks' team and teamAmount, unless the man has looks of his own), blue a blue-grey,
 *    red a rust brown, green an olive; teamLooks(m) is what the renderer gives the figure.
 *  - Friendly fire off (the default; a scene's or the world's friendlyFire: true turns it on):
 *    your rifle does not fire while one of your own side (a blue soldier) is in your line of fire
 *    before anything solid (friendlyInLine: a man's body a capsule 1.8 m tall, 0.35 m round it);
 *    you are told to check your fire.
 *
 *   friendlyInLine(w, from, dir, { side, range })   the first man of `side` the line meets, or null
 *   friendlyFireOn(sim)                             is it on
 *   teamLooks(m)                                    looks for his figure: his own, else his side's colour
 *   sideUniform(looks, side)                        his sculpt's uniform garments in his side's colour (WP-REBASE
 *                                                   stage 2, src/files/rules/sideUniforms.json): a soldier without
 *                                                   looks of his own wears his side's uniform as garments close up
 */
export const TEAM = { blue: '#3f5f86', red: '#8a4a32', green: '#5d6b35' };
export const TEAM_AMOUNT = 0.45;

// (one object per side: the renderer sets a figure's looks again only when the object changes)
const TEAM_LOOKS = Object.fromEntries(Object.entries(TEAM).map(([s, c]) => [s, Object.freeze({ team: c, teamAmount: TEAM_AMOUNT })]));
export function teamLooks(m) {
  if (m?.looks) return m.looks;
  return TEAM_LOOKS[sideOf(m)] ?? null;
}

/** (a '#rrggbb' mixed toward another by t, sRGB) */
function mixHex(a, b, t) {
  const p = (h) => [1, 3, 5].map((i) => parseInt(String(h).slice(i, i + 2), 16));
  const A = p(a), B = p(b);
  if (A.some((v) => !Number.isFinite(v)) || B.some((v) => !Number.isFinite(v))) return a;
  return '#' + A.map((v, i) => Math.round(v + (B[i] - v) * t).toString(16).padStart(2, '0')).join('');
}
/**
 * His side's uniform as garments (FEAT-274 WP-REBASE stage 2; the user's answer to 713-716: every person modelled from
 * the general human with his own clothes, not painted): the looks given (his sculpt's: render/people.js dressNow) with
 * their uniform garments (sideUniforms.json garments: the smock, the cargo trousers, the officer's jacket and trousers)
 * in his side's colour (TEAM) mixed into their own (amount; the camouflage's dark patches amount2). A side with no colour
 * (neutral, a beast) or looks without garments: as given. A fresh object; the garments' other fields kept.
 */
export function sideUniform(looks, side) {
  const c = TEAM[side];
  const g = looks?.cloth?.g;
  if (!c || !Array.isArray(g)) return looks;
  const G = g.map((x) => {
    if (!x || !UNIFORM.garments.includes(x.t)) return x;
    const T = CLOTH_TEMPLATES[x.t] ?? {};
    const o = { ...x };
    const c1 = x.col ?? T.col, c2 = x.col2 ?? T.col2;
    if (c1) o.col = mixHex(c1, c, UNIFORM.amount);
    if (c2) o.col2 = mixHex(c2, c, UNIFORM.amount2);
    return o;
  });
  return { ...looks, cloth: { ...looks.cloth, g: G } };
}

export function friendlyFireOn(sim) {
  return !!(sim?.friendlyFire ?? sim?.world?.friendlyFire);
}

export function friendlyInLine(w, from, dir, { side = PLAYER_SIDE, range = 200 } = {}) {
  const L = Math.hypot(dir[0], dir[1], dir[2]) || 1;
  const d = dir.map((v) => v / L);
  let best = null, bt = range;
  for (const m of w.enemies ?? []) {
    if (m.dead || !m.p || sideOf(m) !== side) continue;
    // (his body: the segment from his feet to his head, 0.35 m round it)
    const a = m.p, top = m.crawling || m.anim === 'prone' ? 0.4 : 1.8;
    const t = rayCapsule(from, d, a, [a[0], a[1] + top, a[2]], 0.35);
    if (t != null && t < bt) (bt = t), (best = m);
  }
  if (!best || !w.mat) return best;
  // (behind a wall: not in the line)
  const to = [from[0] + d[0] * bt, from[1] + d[1] * bt, from[2] + d[2] * bt];
  const wall = traceVoxels(w, from, to, (i) => i >= 0 && w.mat[i] && MATERIALS[w.mat[i]].fluidity < 0.95 && MATERIALS[w.mat[i]].name !== 'glass');
  return wall ? null : best;
}

/** Where the ray from o along unit d first comes within r of the segment a-b (its distance along it), or null. */
function rayCapsule(o, d, a, b, r) {
  // closest points between the ray and the segment
  const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const w0 = [o[0] - a[0], o[1] - a[1], o[2] - a[2]];
  const A = 1, B = d[0] * u[0] + d[1] * u[1] + d[2] * u[2], C = u[0] * u[0] + u[1] * u[1] + u[2] * u[2];
  const D = d[0] * w0[0] + d[1] * w0[1] + d[2] * w0[2], E = u[0] * w0[0] + u[1] * w0[1] + u[2] * w0[2];
  const den = A * C - B * B;
  let s = den > 1e-9 ? (B * E - C * D) / den : 0;
  let t = den > 1e-9 ? (A * E - B * D) / den : E / (C || 1);
  t = Math.max(0, Math.min(1, t));
  s = Math.max(0, (B * t - D) / A);
  const p = [o[0] + d[0] * s, o[1] + d[1] * s, o[2] + d[2] * s];
  const q = [a[0] + u[0] * t, a[1] + u[1] * t, a[2] + u[2] * t];
  return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) <= r ? s : null;
}
