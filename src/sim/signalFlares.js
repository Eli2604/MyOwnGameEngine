import { emitSound } from '../ai/perception.js';
import { sideOf } from '../ai/sides.js';
import { periodMan } from '../ai/comms.js';
import { groundAt } from './ground.js';
import { weatherWind } from './wind.js';
import { chuteDrift, steadyGlide, airDensity } from './parachute.js';

/**
 * The flare gun (pure logic, no three.js): a signal flare to call for help, an illumination
 * flare to light the ground at night.
 *
 *  - The shot (fireFlare): a star fired steeply up from a man's raised hand (FLARE[kind].v0 m/s,
 *    a pop heard a long way), lit a moment after it leaves the barrel. It rises against gravity
 *    and the air, and at the top of its climb its small parachute opens: it then falls slowly
 *    and drifts with the wind while it burns (FLARE[kind].burn s): its chute the shared air law's
 *    far form (FEAT-2: sim/parachute.js chuteDrift; its kind, src/files/rules/chutes.json signalFlare,
 *    illumFlare: no fixed fall speed, the drag of its canopy on its star's weight in the air's density
 *    and the wind; FLARE[kind].fall, ~4.2 and ~2.4 m/s, is what that comes to at sea level). A signal
 *    star is red or green; an illumination flare white, bigger, burning longer under a bigger
 *    parachute. Fired under a roof it strikes it and falls from there.
 *  - Its light: a moving light (render/signalFlares.js draws the star, its glow, its smoke and its
 *    parachute, and lights the scene from it), and for the eyes of the AI a wide beam straight
 *    down from where it is (w.flareBeams, in ai/perception.js beamsIn): what is under it is seen
 *    in the dark as under a flood light, its own side's men as well as the enemy's.
 *  - Where it lands still burning it is a source of heat and ignition: what is dry enough to burn
 *    there catches (sim.ignite, a small radius, as an ember does), again and again until it has
 *    burnt out; a flareLanded event.
 *  - Seen and answered (a signal flare): every team with a man who has it in sight (a line of
 *    sight to the star, within FLARE.seen m by day and further by night, less in fog) sees it,
 *    once. A friendly team not in a fight of its own comes: it answers on the radio and moves to
 *    where the flare went up (ai/squad.js applyOrder: its goal). An enemy team sees it too, and
 *    goes to look at where it came from (investigate). An illumination flare calls nobody, but an
 *    enemy who sees it knows someone is there.
 *  - Who fires one (considerFlares, each second for each team; only men who carry a flare gun:
 *    m.flares signal cartridges, m.illumFlares illumination ones; the squad model's Flare gun):
 *    for help, when the team is in a fight and badly off (half of it down, or with no working
 *    radio to call on); to light the ground, at night with the enemy known but not seen.
 *
 * w.signalFlares: [{ kind, colour, p, v, t, burning, chute, landed, out, by, side, origin, range }].
 *
 *   fireFlare(sim, m, { kind, colour, dir, sq })   a flare fired by m (null: none left, or a man before flare guns)
 *   stepSignalFlares(sim, dt)                       every step: their flight, light, landing; who sees them
 *   considerFlares(sim, squads)                     the teams' own decisions to fire one
 *   flareLight(w, p)                                how much the flares light p (0..1)
 */
export const FLARE = {
  // v0 (m/s), the delay before the star lights (s), its burn (s), its fall under the parachute (m/s),
  // how far its light is useful on the ground (m), the lamp it is (cd, for the renderer)
  signal: { v0: 46, lit: 0.35, burn: 9, fall: steadyGlide('signalFlare', undefined, undefined, 0).sink, chute: 'signalFlare', range: 110, candela: 30000, colour: 'red' },
  illum: { v0: 58, lit: 0.5, burn: 38, fall: steadyGlide('illumFlare', undefined, undefined, 0).sink, chute: 'illumFlare', range: 240, candela: 250000, colour: 'white' },
  /** How far a burning flare is seen (m): by day, by night. */
  seen: { day: 900, night: 2500 },
  drag: 0.012, // 1/m (the star on its way up)
  ember: 0.35, // m: the radius it lights where it lies
  emberEvery: 0.5, // s
  hand: 2.15, // m above his feet: the gun held up
};
export const FLARE_COLOURS = { red: [1, 0.12, 0.08], green: [0.15, 1, 0.25], white: [1, 0.96, 0.86] };
const G = 9.81;
const d2 = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);
const _wind = [0, 0, 0];
const BEARING = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];
const windOf = (sim) => {
  const v = weatherWind(sim.weather);
  return [v[0], v[2]];
};
/** Has he a flare of that kind to fire? (a man of an age before them: no) */
export function hasFlare(m, kind = 'signal', era = null) {
  if (!m || m.dead || m.down || periodMan(m, era)) return false;
  return ((kind === 'illum' ? m.illumFlares : m.flares) ?? 0) > 0;
}

/**
 * m fires a flare: kind 'signal' (colour 'red' | 'green') or 'illum' (white), along dir ([dx, dy,
 * dz]; default: steeply up, a little forward of where he faces; an illumination flare towards
 * `over`, a point to light). One cartridge spent. The flare, or null.
 */
export function fireFlare(sim, m, { kind = 'signal', colour = null, dir = null, over = null, sq = null, free = false } = {}) {
  const w = sim.world;
  const K = FLARE[kind];
  if (!K || !m || m.dead) return null;
  if (!free) {
    if (!hasFlare(m, kind, w.era ?? null)) return null;
    if (kind === 'illum') m.illumFlares--;
    else m.flares--;
  }
  const yaw = m.yaw ?? 0;
  const from = [m.p[0] + Math.sin(yaw) * 0.25, m.p[1] + FLARE.hand, m.p[2] + Math.cos(yaw) * 0.25];
  let d = dir;
  if (!d && over) {
    // towards the point to light: so that it hangs over it (the nearer, the steeper)
    const L = d2(over, from), h = [(over[0] - from[0]) / (L || 1), (over[2] - from[2]) / (L || 1)];
    const el = Math.max(0.9, Math.min(1.45, Math.atan2(110, L * 1.1)));
    d = [h[0] * Math.cos(el), Math.sin(el), h[1] * Math.cos(el)];
  }
  d ??= [Math.sin(yaw) * 0.14, 0.99, Math.cos(yaw) * 0.14];
  const n = Math.hypot(d[0], d[1], d[2]) || 1;
  const F = {
    kind, colour: kind === 'illum' ? 'white' : colour ?? K.colour, rgb: FLARE_COLOURS[kind === 'illum' ? 'white' : colour ?? K.colour] ?? FLARE_COLOURS.red,
    p: from.slice(), v: [(d[0] / n) * K.v0, (d[1] / n) * K.v0, (d[2] / n) * K.v0], t: 0, t0: w.time ?? 0,
    burning: false, chute: false, landed: false, out: false, by: m, side: sideOf(m), unit: sq?.unit ?? m.unit ?? null, origin: m.p.slice(),
    range: K.range, candela: K.candela, seenBy: new Set(), beam: null, emberT: 0, apex: from[1],
  };
  (w.signalFlares ??= []).push(F);
  m.flareFiredT = w.time ?? 0;
  m.signal = { text: kind === 'illum' ? 'ILLUM UP' : 'FLARE', until: (w.time ?? 0) + 2 };
  emitSound(w, { pos: from, loudness_dB: 118, kind: 'flare', source: m });
  (w.events ??= []).push({ type: 'flareFired', pos: from.slice(), time: w.time ?? 0, name: F.unit ?? '', kind, colour: F.colour });
  return F;
}

/** The floor under (x, z) at or below y (sim/ground.js: where it falls it lies, a roof, a car, a bough, the water's top; a bare world: y = 0). */
function groundY(sim, x, z, y) {
  const w = sim.world;
  if (w?.mat) {
    const g = groundAt(w, x, z, { from: y + 0.3, through: 'plants', liquid: true });
    return g ? g.y : -Infinity;
  }
  if (sim.groundAt) return sim.groundAt(x, z, y);
  return 0;
}
const solidAt = (sim, x, y, z) => (sim.ai?.solidAt ? sim.ai.solidAt(x, y, z) : sim.solid ? sim.solid(x, y, z) : false);

/** How much the burning flares light p (0..1): as a lamp, by the square of the distance, to nothing at its range. */
export function flareLight(w, p) {
  let lit = 0;
  for (const F of w.signalFlares ?? []) {
    if (!F.burning) continue;
    const d = Math.hypot(p[0] - F.p[0], p[1] - F.p[1], p[2] - F.p[2]);
    if (d > F.range) continue;
    lit = Math.max(lit, Math.min(1, (F.range / Math.max(d, 1)) ** 2 / 25 + 0.5 * (1 - d / F.range)));
  }
  return lit;
}

/** Every step: each flare's flight (up, the parachute, the fall with the wind), its light, its landing and what it sets alight; who sees it. */
export function stepSignalFlares(sim, dt) {
  const w = sim.world;
  const L = w.signalFlares;
  if (!L?.length) {
    if (w.flareBeams?.length) w.flareBeams = [];
    return;
  }
  const wind = windOf(sim);
  const now = w.time ?? 0;
  for (const F of L) {
    if (F.out) continue;
    const K = FLARE[F.kind];
    F.t += dt;
    if (!F.burning && !F.spent && F.t >= K.lit) F.burning = true;
    if (F.burning && F.t >= K.lit + K.burn) {
      F.burning = false;
      F.spent = true;
      (w.events ??= []).push({ type: 'flareOut', pos: F.p.slice(), time: now, kind: F.kind });
    }
    if (!F.landed) {
      if (!F.chute) {
        // the climb: gravity and the air
        const sp = Math.hypot(F.v[0], F.v[1], F.v[2]);
        const k = FLARE.drag * sp * dt;
        for (let e = 0; e < 3; e++) F.v[e] -= F.v[e] * Math.min(0.5, k);
        F.v[1] -= G * dt;
        if (F.v[1] <= 0) {
          F.chute = true; // the top of its climb: the parachute opens
          F.apex = F.p[1];
          F.chuteT = F.t;
          (w.events ??= []).push({ type: 'flareChute', pos: F.p.slice(), time: now, kind: F.kind });
        }
      } else {
        // under the parachute: its weight against its canopy's drag in the air, sideways with the wind (sim/parachute.js)
        _wind[0] = wind[0];
        _wind[2] = wind[1];
        chuteDrift(F.v, K.chute, null, dt, _wind, airDensity(F.p[1]));
      }
      const q = [F.p[0] + F.v[0] * dt, F.p[1] + F.v[1] * dt, F.p[2] + F.v[2] * dt];
      // into a roof or a wall: it stops there and falls
      if (F.v[1] > 0 && solidAt(sim, q[0], q[1], q[2])) {
        F.v = [0, 0, 0];
        F.chute = true;
        F.apex = F.p[1];
        F.struck = true;
      } else if (solidAt(sim, q[0], F.p[1], q[2])) {
        F.v[0] = F.v[2] = 0;
        F.p[1] = q[1];
      } else F.p = q;
      const g = groundY(sim, F.p[0], F.p[2], F.p[1]);
      if (F.v[1] <= 0 && F.p[1] <= g + 0.03) {
        F.p[1] = g + 0.03;
        F.v = [0, 0, 0];
        F.landed = true;
        F.landT = F.t;
        (w.events ??= []).push({ type: 'flareLanded', pos: F.p.slice(), time: now, kind: F.kind, burning: F.burning });
      }
    }
    // on the ground and still burning: heat and fire to what lies there
    if (F.landed && F.burning) {
      F.emberT -= dt;
      if (F.emberT <= 0) {
        F.emberT = FLARE.emberEvery;
        const n = sim.ignite?.(F.p, FLARE.ember, null, true);
        F.lit = (F.lit ?? 0) + (n > 0 ? n : 0);
        F.embers = (F.embers ?? 0) + 1;
      }
    }
    if (F.spent && (F.landed || F.t > K.lit + K.burn + 60)) F.out = F.landed || F.t > K.lit + K.burn + 60;
    if (F.burning) seen(sim, F);
  }
  // their light for the AI's eyes: a wide beam straight down from each burning one
  w.flareBeams = L.filter((F) => F.burning).map((F) => (F.beam ??= { from: F.p, dir: [0, -1, 0], range: F.range, cone: 1.5, flare: F }, (F.beam.from = F.p), F.beam));
  if (L.some((F) => F.out)) w.signalFlares = L.filter((F) => !F.out);
}

/** The teams that have it in sight, each once: friends come to a signal flare, enemies go to look where it went up. */
function seen(sim, F) {
  const w = sim.world;
  const squads = sim.squads ?? [];
  if (!squads.length) return;
  // (looked at a few times a second)
  if ((w.time ?? 0) < (F.lookT ?? -1)) return;
  F.lookT = (w.time ?? 0) + 0.3;
  for (const sq of squads) {
    if (F.seenBy.has(sq)) continue;
    const al = sq.members().filter((m) => !m.dead && !m.down);
    if (!al.length) continue;
    const mine = al.includes(F.by) || (F.unit != null && sq.unit === F.unit && sideOf(sq) === F.side);
    if (mine) {
      F.seenBy.add(sq);
      continue;
    }
    const dark = sq.host.dark?.() ?? false;
    const fog = Math.min(1, (sq.host.visibility?.() ?? 600) / 600);
    const R = (dark ? FLARE.seen.night : FLARE.seen.day) * Math.max(0.15, dark ? Math.max(fog, 0.4) : fog);
    const who = al.find((m) => {
      const eye = [m.p[0], m.p[1] + 1.6, m.p[2]];
      if (Math.hypot(F.p[0] - eye[0], F.p[1] - eye[1], F.p[2] - eye[2]) > R) return false;
      const H = sq.host;
      if (H.sightLine) {
        const r = H.sightLine(eye, F.p);
        return typeof r === 'object' ? !!r.clear : !!r;
      }
      return H.skyLine ? H.skyLine(eye, F.p) : true;
    });
    if (!who) continue;
    F.seenBy.add(sq);
    const friendly = sideOf(sq) === F.side;
    const b = BEARING[((Math.round(Math.atan2(F.origin[0] - who.p[0], -(F.origin[2] - who.p[2])) / (Math.PI / 4)) % 8) + 8) % 8];
    const dist = Math.round(d2(F.origin, who.p) / 10) * 10;
    let answer = 'seen';
    if (F.kind === 'signal' && friendly) {
      // a call for help from their own side: they come, unless they are in a fight of their own
      const fighting = !!sq.threat && (sq.seen ?? []).some((h) => !h.dead);
      if (!fighting && !sq.retreating) {
        answer = 'coming';
        sq.flareCall = { p: F.origin.slice(), t: sq.time ?? 0, colour: F.colour };
        sq.applyOrder?.({ kind: 'flank', to: F.origin.slice() });
        sq.say?.(sq.radioMan?.() ?? who, `${sq.unit}: ${F.colour} flare, ${dist} metres ${b}, moving to it`, 'order');
      } else {
        answer = 'engaged';
        sq.say?.(sq.radioMan?.() ?? who, `${sq.unit}: ${F.colour} flare, ${dist} metres ${b}, in contact, cannot move`, 'intel');
      }
    } else if (!friendly) {
      // the enemy sees it too: someone is there
      answer = 'investigating';
      if (!(sq.threat && (sq.seen ?? []).some((h) => !h.dead))) sq.investigate?.(F.origin.slice(), F.kind === 'illum' ? 'illumination flare' : 'flare', { urgent: true });
    }
    (w.events ??= []).push({ type: 'flareSeen', pos: who.p.slice(), time: w.time ?? 0, name: sq.unit, friendly, answer, kind: F.kind, colour: F.colour });
  }
}

/**
 * The teams' own flares (each second a team): a man with a flare gun fires
 *  - a signal flare for help: the team in a fight (a threat, and hit in the last 20 s or an enemy in
 *    sight) and either at half strength or less, or with no working radio to call on; once a fight
 *    (again after FLARE_AGAIN s);
 *  - an illumination flare over the enemy: at night, a threat known within 150 m and nobody of
 *    them in sight; again when the last one has burnt out.
 */
export const FLARE_AGAIN = 90;
export function considerFlares(sim, squads) {
  const w = sim.world, now = w.time ?? 0;
  for (const sq of squads ?? []) {
    if (now < (sq.flareLookT ?? 0)) continue;
    sq.flareLookT = now + 1;
    const all = sq.members();
    const al = all.filter((m) => !m.dead && !m.down);
    if (!al.length || !sq.threat) continue;
    const era = sq.host.era?.() ?? w.era ?? null;
    const seenNow = (sq.seen ?? []).some((h) => !h.dead);
    const hit = all.some((m) => m.lastHitT != null && now - m.lastHitT < 20);
    // for help
    const gun = al.find((m) => hasFlare(m, 'signal', era));
    if (gun && (seenNow || hit) && now - (sq.flareHelpT ?? -Infinity) > FLARE_AGAIN) {
      const weak = al.length <= all.length / 2;
      const noRadio = !al.some((m) => !m.radioBroken && (m.kit?.radio ?? 'handheld') !== 'none');
      if (weak || noRadio) {
        const F = fireFlare(sim, gun, { kind: 'signal', colour: sq.host.flareColour ?? 'red', sq });
        if (F) {
          sq.flareHelpT = now;
          sq.status = `Flare: a ${F.colour} star for help (${weak ? 'half the team down' : 'no radio'}).`;
          continue;
        }
      }
    }
    // light on the enemy at night
    const lamp = al.find((m) => hasFlare(m, 'illum', era));
    if (lamp && (sq.host.dark?.() ?? false) && !seenNow && d2(sq.threat, lamp.p) < 150 && d2(sq.threat, lamp.p) > 15) {
      if ((w.signalFlares ?? []).some((F) => F.kind === 'illum' && !F.spent && F.side === sideOf(sq))) continue;
      if (now - (sq.flareIllumT ?? -Infinity) < 20) continue;
      const F = fireFlare(sim, lamp, { kind: 'illum', over: sq.threat, sq });
      if (F) {
        sq.flareIllumT = now;
        sq.status = 'Flare: illumination over the enemy.';
      }
    }
  }
}
