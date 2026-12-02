import { toWorld, updateMass } from './buoyancy.js';
import { row, rower, sfx } from './boats.js';

/**
 * An open boat's people in a seaway (sim/boats.js stepDrift calls stepSeaway each step): what a
 * boat's crew does when the seas get big for her (her beam against their height, and how many of
 * them break):
 *
 *   steering  the one at the oars or the tiller keeps her bow (or, under power running before it,
 *             her stern) within SEAWAY.safe of the seas, not beam on to them: on his way to where he
 *             is going if that lies inside it, else on the edge of it nearest his way (a seaman's
 *             zigzag across a gale), with no way to go, head to the sea; enough way on to steer.
 *   bracing   the others' weight moved to the high side as she rolls (out to SEAWAY.brace from where
 *             they sit, at a man's pace: the boat's centre of mass with them), against the roll.
 *   bailing   in a seaway every man aboard not at the oars bails (SEAWAY.bail m³/s each: a bucket of ~10 l every
 *             2.5 s over the side); alone in her, the rower ships his oars to bail once she has a
 *             good deal of water in her (SEAWAY.alone of what she holds).
 *   capsized  past SEAWAY.capsize of roll she is over (f.seaway.capsized, a 'capsize' sound and an
 *             event); back under SEAWAY.righted she is up again (on her tanks: sim/buoyancy.js).
 *
 * f.seaway: { danger 0..1, from (rad: where the seas come from, the world's x, z), rel (rad: the
 * seas off her bow, 0 dead ahead, π astern), steer ('head' | 'run' | 'goal' | null), bailing (men),
 * brace (−1..1: her +z side up), capsized, capsizes (how many times) }. f.seamanship = false: her people
 * do none of it (a boat lying ahull as she lies; the capsize is still noted).
 */
export const SEAWAY = { safe: 0.75, drogue: 0.45, bail: 0.004, alone: 0.3, brace: 0.4, braceRate: 0.8, capsize: 1.3, righted: 0.6, on: 0.25 };

const clamp = (v, a = -1, b = 1) => (v < a ? a : v > b ? b : v);
const smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

/** How dangerous the seas are for this boat (0..1): their height against her beam, more when they break (the whitecaps of the wind). */
export function seaDanger(f, spec) {
  if (!spec?.Hs) return 0;
  const B = f.body.hull.B ?? 2;
  const breaking = 0.7 * smooth(9, 22, spec.U ?? 0);
  return smooth(0.8 * B, 1.6 * B, spec.Hs) * (0.3 + 0.7 * smooth(0.04, 0.25, breaking));
}

/** Her heading (rad, the world's: bow along (cos h, sin h) in x, z) from her yaw (sim/boats.js: bow along (cos yaw, −sin yaw)). */
const headingOf = (b) => -b.yaw;

/** One step of her people's seamanship (see the top). env: stepDrift's (waves or seaSpec: the sea's spectrum; t). */
export function stepSeaway(f, dt, env = {}) {
  const b = f.body;
  const S = (f.seaway ??= { danger: 0, from: 0, rel: 0, steer: null, bailing: 0, brace: 0, capsized: false, capsizes: 0 });
  // over, and up again
  const roll = Math.abs(wrap(b.roll ?? 0));
  if (!S.capsized && roll > SEAWAY.capsize) {
    S.capsized = true;
    S.capsizes++;
    S.at = env.t ?? b.t ?? 0;
    sfx(f, 'capsize', 1);
    f.events?.push({ type: 'capsize', t: S.at });
  } else if (S.capsized && roll < SEAWAY.righted) S.capsized = false;
  const spec = env.waves?.Hs > 0 ? env.waves : env.seaSpec?.Hs > 0 ? env.seaSpec : null;
  S.danger = spec ? seaDanger(f, spec) : 0;
  S.steer = null;
  S.bailing = 0;
  // the seas: they travel along the wind's way (sim/buoyancy.js waveSpectrum), so come from the other
  // (where they come from off her bow kept whether or not her people do anything about it: lying ahull too)
  if (spec) {
    S.from = spec.dir + Math.PI;
    S.rel = Math.abs(wrap(S.from - headingOf(b)));
  }
  if (b.sunk || S.capsized || f.seamanship === false) return S;
  const people = (b.loads ?? []).filter((L) => L.label === 'person' && !L.who?.down && !L.who?.dead);
  if (!people.length) return S;
  const helm = rower(f);
  const driveL = helm ? people.find((L) => L.who === helm) : null;
  const motor = !!f.motor?.running;
  const water = b.water ?? 0, cap = b.Vcap ?? 1;
  // alone in her and filling: he ships his oars and bails
  const aloneBails = people.length === 1 && driveL && water > SEAWAY.alone * cap && S.danger > 0.1;
  // ---- steering: her bow (or her stern, running under power) to the seas
  if (spec && S.danger > SEAWAY.on && helm && !helm.player && !aloneBails && (f.kind === 'row' || f.kind === 'motor')) {
    const head = S.from;
    const run = S.from + Math.PI;
    const goal = f.row?.goal?.p;
    const way = goal ? Math.atan2((goal.length === 2 ? goal[1] : goal[2]) - b.Z, goal[0] - b.X) : null;
    const cones = motor ? [['head', head], ['run', run]] : [['head', head]];
    let want = head, kind = 'head';
    if (way != null) {
      const inside = cones.find(([, c]) => Math.abs(wrap(way - c)) <= SEAWAY.safe);
      if (inside) (want = way), (kind = 'goal');
      else {
        // (the edge of the nearest cone, a little inside it)
        let best = Infinity;
        for (const [k, c] of cones)
          for (const sd of [-1, 1]) {
            const h = c + sd * SEAWAY.safe * 0.8;
            const d = Math.abs(wrap(way - h));
            if (d < best) (best = d), (want = h), (kind = k);
          }
      }
    }
    // (as rowToward turns: the angle to it in her frame, > 0 to starboard)
    const a = wrap(want - headingOf(b));
    const turn = clamp(1.6 * a + 1.2 * (b.wy ?? 0));
    // (lying to with nowhere to go: the sea anchor streamed from the stem holds her head to the seas,
    // sim/boats.js f.drogue; the oars only keep her straight on it)
    const lying = way == null && !motor;
    if (lying && !f.drogue?.out) {
      f.drogue = { out: true, A: SEAWAY.drogue, tension: 0 };
      sfx(f, 'drogue', 1);
    }
    const pull = lying ? 0 : Math.abs(a) > 1.0 ? (motor ? 0.25 : 0) : Math.max(motor ? 0.35 : 0.3, Math.cos(a) * (kind === 'goal' ? 0.8 : 0.5));
    row(f, pull, lying ? clamp(turn * 0.6) : turn);
    S.steer = kind;
  }
  // (the sea anchor in again once the sea has gone down, or under way)
  if (f.drogue?.out && (S.danger < SEAWAY.on * 0.6 || f.row?.goal || f.motor?.running || S.capsized)) f.drogue.out = false;
  if (aloneBails) row(f, 0, 0);
  // ---- bailing
  const bailers = people.filter((L) => L !== driveL || aloneBails).length;
  // (in a seaway: what the seas put aboard; a boat holed in calm water is not bailed, she fills as she did)
  if (water > 0.005 && bailers && S.danger > 0.1) {
    b.water = Math.max(0, water - bailers * SEAWAY.bail * dt);
    S.bailing = bailers;
  }
  // ---- bracing: the others' weight to her high side (not a sailing dinghy's: they hike, sim/boats.js hikeCrew)
  if (f.kind !== 'sail') {
    const hi = toWorld(b, [0, 0, 1])[1] - toWorld(b, [0, 0, -1])[1];
    const want = S.danger > 0.1 || roll > 0.15 ? clamp(hi / 0.35) : 0;
    S.brace += clamp(want - S.brace, -2 * dt, 2 * dt);
    if (!b.ownLoads) {
      b.loads = b.loads.map((L) => ({ ...L }));
      b.ownLoads = true;
    }
    const half = (x) => Math.max(0, (b.hull.half?.(x, b.hull.sheer?.(x) ?? 0.5) ?? 1) - 0.3);
    let moved = false;
    for (const L of b.loads) {
      if (L.label !== 'person' || L.who?.down || L.who?.dead) continue;
      if (driveL && L.who === driveL.who && !aloneBails) continue;
      L.base ??= L.p.slice();
      const lim = half(L.base[0]);
      const z = clamp(L.base[2] + S.brace * SEAWAY.brace, -lim, lim);
      const zz = clamp(z, L.p[2] - SEAWAY.braceRate * dt, L.p[2] + SEAWAY.braceRate * dt);
      if (Math.abs(zz - L.p[2]) > 0.004) {
        L.p = [L.p[0], L.p[1], zz];
        moved = true;
      }
    }
    if (moved) updateMass(b);
  }
  return S;
}
