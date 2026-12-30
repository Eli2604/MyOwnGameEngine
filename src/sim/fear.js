/**
 * What frightens animals besides men (sim/animals.js, sim/seaLife.js): fire, smoke, loud noises,
 * a man shouting at them, a splash, a shot into the water, being hurt.
 *
 *  - Fire: a flame source (w.heaters: a brazier, a burner, the fire torch in your hand, a burning
 *    splash of a dragon's breath), a man carrying a lit torch (an agent's m.torchLit or a torch he
 *    waves, m.waveTorch, till a time; you with the fire torch going: player.torch), and a burning
 *    area (the flame field of the air grid, sampled on a coarse ring round the animal: only when
 *    something burns at all, sim.stats.hrr). fireNear(sim, p, r) → { p, d, kind } or null.
 *  - Smoke: the smoke in the air cells round it (kg per cell; a haze is ~1e-6, thick smoke 1e-4).
 *  - Loudness at the animal (dB): the source's level at 1 m less the spreading over the distance,
 *    20 log10(d) (levelAt). A rifle's crack (157 dB) is ~131 dB at 20 m, ~113 dB at 150 m.
 *  - A man shouting (w.events 'shout', or a noise of kind 'shout'), the louder if he stands his
 *    ground (not moving) rather than running.
 *  - Splashes (sim/wading.js 'slosh' noises, a 'splash' noise or event, a round into the water:
 *    'shotWater', sim/wounds.js): what a shark and a school of fish shy from.
 *  - Being hurt: hurtAnimal (a round, a blow): its health down, where it came from, when.
 *
 * Results are kept a moment per coarse spot (4 m, a fifth of a second): animals near each other
 * share the look round them (it is the costly part with many of them).
 */
const FIRE_STEP = 1.5; // m between the samples of the flame field
const FLAME = 0.25; // flame presence counted as fire
const HOT = 150; // °C of air counted as fire

/** The sound level (dB) at p of noise n (its level at 1 m, spread over the distance). */
export const levelAt = (n, p) => (n.dB ?? 0) - 20 * Math.log10(Math.max(1, Math.hypot(n.p[0] - p[0], n.p[1] - p[1], n.p[2] - p[2])));

/** Is there a fire anywhere in the world now (anything burning, a flame source)? */
export function anyFire(sim) {
  const w = sim.world;
  if ((sim.stats?.hrr ?? 0) > 0 || (sim.stats?.burning ?? 0) > 0) return true;
  if (w.heaters?.some((h) => h.on !== false && (h.power ?? 0) >= 1000)) return true;
  if (sim.ai?.player?.torch) return true;
  return (w.enemies ?? []).some((m) => !m.dead && torchOf(m, w.time ?? 0));
}

/** Does a man carry fire now (a lit torch, a torch he waves)? */
export function torchOf(m, now) {
  return !!(m.torchLit || (m.waveTorch ?? -1) > now);
}

/**
 * The nearest fire within r of p: { p, d, kind: 'flame' | 'torch' | 'burning' } or null. Flame
 * sources and torches every time; the burning area (the air grid's flames and heat) only when
 * something burns, on a coarse disc of samples at two heights (kept a fifth of a second per 4 m
 * spot).
 */
export function fireNear(sim, p, r = 8) {
  const w = sim.world;
  const now = w.time ?? 0;
  let best = null;
  const take = (q, kind) => {
    const d = Math.hypot(q[0] - p[0], q[2] - p[2]);
    if (d < r && (!best || d < best.d)) best = { p: q.slice(), d, kind };
  };
  for (const h of w.heaters ?? []) if (h.on !== false && (h.power ?? 0) >= 1000 && (h.until == null || h.until > now) && Math.abs(h.pos[1] - p[1]) < 6) take(h.pos, 'flame');
  for (const m of w.enemies ?? []) if (!m.dead && torchOf(m, now)) take([m.p[0], m.p[1] + 1.2, m.p[2]], 'torch');
  const pl = sim.ai?.player;
  if (pl?.torch) take([pl.p[0], pl.p[1] + 1.2, pl.p[2]], 'torch');
  if ((sim.stats?.hrr ?? 0) > 0 && w.flame && sim.airCellAt) {
    const burn = burningNear(sim, p, r);
    if (burn && (!best || burn.d < best.d)) best = burn;
  }
  return best;
}

/** The nearest burning air (flames, or air over 150 °C) within r of p, on a disc of samples: { p, d, kind: 'burning' } or null. */
function burningNear(sim, p, r) {
  const w = sim.world;
  const now = w.time ?? 0;
  const key = `${Math.floor(p[0] / 4)},${Math.floor(p[1] / 4)},${Math.floor(p[2] / 4)},${Math.round(r)}`;
  const C = (w.fireLook ??= { t: -1, map: new Map() });
  if (now - C.t > 0.2 || now < C.t) {
    C.t = now;
    C.map.clear();
  }
  if (C.map.has(key)) {
    const c = C.map.get(key);
    return c && { ...c, d: Math.hypot(c.p[0] - p[0], c.p[2] - p[2]) };
  }
  let best = null;
  const n = Math.ceil(r / FIRE_STEP);
  for (let i = -n; i <= n; i++)
    for (let k = -n; k <= n; k++) {
      const dx = i * FIRE_STEP, dz = k * FIRE_STEP;
      const d = Math.hypot(dx, dz);
      if (d > r || (best && d >= best.d)) continue;
      for (const dy of [0.6, 1.8]) {
        const a = sim.airCellAt(p[0] + dx, p[1] + dy, p[2] + dz);
        if (a < 0) continue;
        if (w.flame[a] > FLAME || w.airT[a] > HOT) {
          best = { p: [p[0] + dx, p[1] + dy, p[2] + dz], d, kind: 'burning' };
          break;
        }
      }
    }
  C.map.set(key, best);
  return best;
}

/** The smoke round p (kg in the air cell at its head, the most of a few round it). */
export function smokeAt(sim, p, h = 0.5) {
  const w = sim.world;
  if (!w.smoke || !sim.airCellAt || !((sim.stats?.smoke ?? 1) > 0)) return 0;
  let s = 0;
  for (const [dx, dz] of [[0, 0], [1.5, 0], [-1.5, 0], [0, 1.5], [0, -1.5]]) {
    const a = sim.airCellAt(p[0] + dx, p[1] + h, p[2] + dz);
    if (a >= 0) s = Math.max(s, w.smoke[a]);
  }
  return s;
}
/** Smoke an animal flees (kg per air cell: thick enough to see and smell). */
export const SMOKE_FLEE = 2e-5;

/** The loudest noise at p in the last half second (not its own): { p, level dB at p, kind } or null. Roars and growls of its kind aside. */
export function loudestAt(w, p, self = null, since = 0.5) {
  let best = null;
  const now = w.time ?? 0;
  for (const n of w.noises ?? []) {
    if (now - n.time > since || n.source === self || n.kind === 'roar' || n.kind === 'snarl') continue;
    const L = levelAt(n, p);
    if (!best || L > best.level) best = { p: n.p, level: L, kind: n.kind, source: n.source };
  }
  return best;
}

/** A man shouting near p in the last second (an event or a noise): { p, man, d } or null. */
export function shoutNear(sim, p, r = 25) {
  const w = sim.world;
  const now = w.time ?? 0;
  let best = null;
  const take = (q, man) => {
    const d = Math.hypot(q[0] - p[0], q[2] - p[2]);
    if (d < r && (!best || d < best.d)) best = { p: q, man, d };
  };
  for (const n of w.noises ?? []) if (now - n.time < 1 && (n.kind === 'shout' || n.kind === 'yell')) take(n.p, n.source?.p ? n.source : null);
  const ev = w.events ?? [];
  for (let k = ev.length - 1; k >= 0 && k >= ev.length - 60; k--) {
    const e = ev[k];
    if (e.type === 'shout' && now - (e.time ?? -9) < 1 && e.pos) take(e.pos, null);
  }
  return best;
}

/** A splash or a round into the water within r of p in the last second: { p, level, kind } or null. */
export function splashNear(w, p, r = 14) {
  const now = w.time ?? 0;
  let best = null;
  for (const n of w.noises ?? []) {
    if (now - n.time > 1) continue;
    const k = n.kind;
    if (k !== 'splash' && k !== 'shotWater' && !(k === 'slosh' && (n.dB ?? 0) >= 68)) continue;
    const d = Math.hypot(n.p[0] - p[0], n.p[2] - p[2]);
    if (d > r * (k === 'shotWater' ? 2 : 1)) continue;
    const level = levelAt(n, p) + (k === 'shotWater' ? 30 : 0); // (a round's crack through the water: it carries)
    if (!best || level > best.level) best = { p: n.p, level, kind: k, d, source: n.source ?? null };
  }
  for (const e of w.events ?? []) if (e.type === 'splash' && now - (e.time ?? -9) < 1 && e.pos && Math.hypot(e.pos[0] - p[0], e.pos[2] - p[2]) < r * 2) best ??= { p: e.pos, level: 120, kind: 'splash', d: Math.hypot(e.pos[0] - p[0], e.pos[2] - p[2]) };
  return best;
}

/**
 * An animal hurt (a round, a blow, a blade): its health down; where it came from and when (it
 * flees, a predator loses its nerve: sim/animals.js, sim/seaLife.js). Dead at 0.
 */
export function hurtAnimal(w, a, dmg, from = null) {
  if (!a || a.dead) return;
  a.maxHealth ??= a.health ?? 100;
  a.health = (a.health ?? a.maxHealth) - dmg;
  a.hurtT = w.time ?? 0;
  a.hurtFrom = from ? from.slice() : a.hurtFrom ?? null;
  if (a.health <= 0) {
    a.health = 0;
    a.dead = true;
    a.anim = 'lie';
    a.speed = 0;
    // (the killing blow: where it came from and how hard, for its fall: render/beastLimp.js, WP-BEASTLIMP)
    a.killHit = { from: from ? from.slice() : null, dmg, t: w.time ?? 0 };
    (w.events ??= []).push({ type: 'animalDown', pos: a.p.slice(), time: w.time ?? 0, name: a.species });
  }
}

/** How hurt it is: 0 whole .. 1 dead. */
export const hurtOf = (a) => (a.maxHealth ? 1 - (a.health ?? a.maxHealth) / a.maxHealth : 0);

/**
 * A predator's nerve: what it takes to turn it from its prey. Its species' courage, bolder the
 * hungrier it is (hunger 0..1), less the more it is hurt.
 */
export const courageOf = (a, S) => (S.courage ?? 1) + 0.6 * (a.hunger ?? 0.5) - 1.5 * hurtOf(a);

/**
 * What threatens a predator now, weighed (to set against its courage): { score, from, kind } or
 * null. Each part:
 *  - fire: a flame or a burning area near it (2.6 at 3 m, nothing past 12 m), a torch carried (by
 *    its prey or anyone: 2.4 at 3 m, nothing past 15 m);
 *  - a loud noise at it (a shot, a blast): (level − 95 dB) / 20, a rifle at 20 m ~1.8, at 150 m ~0.9;
 *  - a wound just taken: 1.5, and more the worse it is hurt;
 *  - a man shouting at it: 0.7, 1.2 if its prey stands his ground (not running) while he does;
 *  - men together: 0.3 for each one more within 5 m of its prey;
 *  - extra (a shark: a splash, a round into the water): what the caller adds.
 * water: it is under water (a shark): noises from the air reach it much weaker.
 * The strongest one is where it backs off from.
 */
export function predatorThreat(sim, a, prey, men = [], extra = null, { water = false } = {}) {
  const w = sim.world;
  const now = w.time ?? 0;
  let score = 0, from = null, kind = null, top = 0;
  const add = (s, p, k) => {
    if (!(s > 0)) return;
    score += s;
    if (s > top) (top = s), (from = p), (kind = k);
  };
  const f = fireNear(sim, a.p, 15);
  if (f) add(f.kind === 'torch' ? 2.4 * clamp01(1 - (f.d - 3) / 12) : 2.6 * clamp01(1 - (f.d - 3) / 9), f.p, f.kind === 'torch' ? 'torch' : 'fire');
  const L = loudestAt(w, a.p, a);
  // (under water a sound from the air comes through ~30 dB weaker; a round into the water, a blast, at full)
  if (L && water && !['shotWater', 'explosion', 'grenade', 'rocket'].includes(L.kind)) L.level -= 30;
  if (L && L.level > 95) add((L.level - 95) / 20, L.p, L.kind === 'explosion' || L.kind === 'grenade' ? 'blast' : 'shot');
  if (a.hurtT != null && now - a.hurtT < 4) add(1.5 + 2 * hurtOf(a), a.hurtFrom ?? prey?.p ?? a.p, 'hurt');
  const sh = shoutNear(sim, a.p, 20);
  if (sh) {
    const firm = prey && !prey.moving && Math.hypot(sh.p[0] - prey.p[0], sh.p[2] - prey.p[2]) < 12;
    add(firm ? 1.2 : 0.7, sh.p, 'shout');
  }
  if (prey) {
    let n = 0;
    for (const m of men) if (m !== prey && !m.dead && Math.hypot(m.p[0] - prey.p[0], m.p[2] - prey.p[2]) < 5) n++;
    if (n) add(0.3 * n, prey.p, 'men');
  }
  if (extra) add(extra.score, extra.p, extra.kind);
  return score > 0 ? { score, from: from ?? a.p, kind } : null;
}
const clamp01 = (x) => Math.max(0, Math.min(1, x));

/**
 * Where a ray (from, unit dir, up to maxT) passes within an animal's body: the nearest { a, t, p } of the list, or null.
 * centreOf(a, r): its body's centre, when not a.bodyC nor r × 0.9 over its feet (a dog's: sim/dogs.js dogHitBody).
 */
export function rayAnimal(list, from, d, maxT, radiusOf, centreOf = null) {
  let best = null;
  for (const a of list ?? []) {
    if (a.dead || a.hidden) continue;
    const r = radiusOf(a);
    if (!r) continue;
    const c = a.bodyC ?? centreOf?.(a, r) ?? [a.p[0], a.p[1] + r * 0.9, a.p[2]];
    const ox = c[0] - from[0], oy = c[1] - from[1], oz = c[2] - from[2];
    const t = ox * d[0] + oy * d[1] + oz * d[2];
    if (t < 0.2 || t > maxT || (best && t > best.t)) continue;
    const qx = ox - d[0] * t, qy = oy - d[1] * t, qz = oz - d[2] * t;
    if (qx * qx + qy * qy + qz * qz < r * r) best = { a, t, p: [from[0] + d[0] * t, from[1] + d[1] * t, from[2] + d[2] * t] };
  }
  return best;
}
