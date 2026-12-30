import { MAT, MATERIALS } from './materials.js';
import { toggleDoor } from './doors.js';
import { ring } from './wading.js';
import { cursor, eventsOf } from './events.js';
import { simRandom } from './rng.js';
import { tuned } from '../rig/rigTuning.js';

/**
 * The castle's court (library/models/castleCourt.json, PLAN3 BR): its fountain and its drawbridge. Pure
 * logic, no three.js (render/castleCourt.js draws them).
 *
 * The fountain (w.fountains): lion heads on a carved wall jetting arcs of water into a pond of
 * voxel water. Each spout pours `rate` kg/s on a ballistic arc (its mouth, its velocity: where it
 * comes down, how long it is in the air: jetPath); its pump draws the same from the pond. The
 * water is the simulation's: the pond's voxels hold it (a stone-lined basin), it ripples where the
 * jets come down (sim/wading.js rings), it puts out a fire, the hose fills it. Its surface is
 * kept: what comes in and goes out of the pond moves the mass of its top layer (levelled across
 * it at once, as a pond levels), never a voxel appearing or going, so the surface stays flat:
 *  - the jets: drawn from the pond, in the air for their flight time, back into it (F.inFlight);
 *  - a spring behind the wall: what the pond lacks of its level (boiled off by a fire, scooped)
 *    it tops up, up to the spouts' rate (F.spring: all that has come in so);
 *  - the overflow: water over its level (rain, the hose, voxels of run-off standing on it) goes
 *    over the weir (F.overflow: all that has gone out so).
 * So: the pond's water + in flight - spring + overflow stays what it was (pondBudget).
 *
 * The drawbridge (w.drawbridges): an oak deck on a hinge at the gate's sill, raised and lowered
 * on chains by a windlass (RAISE_T s up or down). Down, its deck is in the grid (the door 'drawbridge
 * deck': voxels you walk and drive on, that burn); up, it stands across the gate (the door
 * 'drawbridge raised': it shuts the way, as a door shut does); between, out of the grid, a walk
 * body (sim/walkBodies.js, its rotation R) turning on the hinge: you stand on it, it lifts you,
 * stops you. Raised and lowered:
 *  - by hand: E at the windlass (player/walk.js useDrawbridge);
 *  - by a story's edge (story/runner.js: action { drawbridge: 'up' | 'down' | 'toggle' }) or the
 *    director (cinema/director.js drawbridge(up));
 *  - by the guards on an alarm: an alarm sounding, a guard's shout (he has seen an enemy), within
 *    ALARM_R of it, and a fit guard within GUARD_R of the windlass: after ALARM_DELAY s (he runs to
 *    it) it goes up, and stays up while the alarm lasts.
 * Burnt (its deck's voxels mostly gone): it is gone (no walk body, it neither rises nor falls).
 * Its log (B.log): 'raising:hand', 'up', 'lowering:story', 'down', 'alarm:guards', 'burnt', ...;
 * w.events { type: 'drawbridge', what, by, pos } (the creak and the chains: audio/sound.js).
 */
/**
 * The drawbridge's numbers: its rig's tuning (public/examples/rigs/doors.rig.json, rig drawbridge; PLAN3 HH, FEAT-206
 * WP-5), live: raiseT (s the windlass takes), alarmR, guardR, alarmDelay, shoutHold, alarmHold.
 */
export const DRAWBRIDGE = tuned('doors#drawbridge');
/** (the file's values as the module read them: the names it had) */
export const RAISE_T = DRAWBRIDGE.raiseT;
export const ALARM_R = DRAWBRIDGE.alarmR;
export const GUARD_R = DRAWBRIDGE.guardR;
export const ALARM_DELAY = DRAWBRIDGE.alarmDelay;
const FILL = 0.88; // (the pond's top layer: how full its voxels are kept, under the brim)
const G = 9.81;

/** A spout's jet: where it comes down (the water's level y), its flight time, points along it. */
export function jetPath(s, level, n = 12) {
  const [x0, y0, z0] = s.p;
  const [vx, vy, vz] = s.v;
  // y0 + vy t - g t²/2 = level
  const dy = y0 - level;
  const T = (vy + Math.sqrt(Math.max(0, vy * vy + 2 * G * dy))) / G;
  const pts = [];
  for (let k = 0; k <= n; k++) {
    const t = (T * k) / n;
    pts.push([x0 + vx * t, y0 + vy * t - 0.5 * G * t * t, z0 + vz * t]);
  }
  return { T, land: pts[n], pts };
}

// ---------------------------------------------------------------- the fountain

/** The pond's voxels: its water cells (by column, top first), its top layer. */
function pondCells(w, F) {
  const { c, r, depth } = F.pond;
  const h = w.h;
  const cols = [];
  const x0 = Math.max(0, Math.floor((c[0] - r - h) / h)), x1 = Math.min(w.nx - 1, Math.floor((c[0] + r + h) / h));
  const z0 = Math.max(0, Math.floor((c[2] - r - h) / h)), z1 = Math.min(w.nz - 1, Math.floor((c[2] + r + h) / h));
  const y0 = Math.max(0, Math.floor((c[1] - depth - 0.5) / h)), y1 = Math.min(w.ny - 1, Math.floor((c[1] + 1.2) / h));
  for (let z = z0; z <= z1; z++)
    for (let x = x0; x <= x1; x++) {
      if (Math.hypot((x + 0.5) * h - c[0], (z + 0.5) * h - c[2]) > r + 0.02) continue;
      const cells = [];
      for (let y = y0; y <= y1; y++) cells.push(w.idx(x, y, z));
      cols.push(cells);
    }
  return cols;
}

/** kg of water in the pond now (its voxels: their mass is their fill). */
export function pondWater(w, F) {
  const V = 1000 * w.h ** 3;
  let m = 0;
  for (const col of (F.cols ??= pondCells(w, F))) for (const i of col) if (w.mat[i] === MAT.water) m += Math.max(0, w.fuel[i]) * V;
  return m;
}

/** kg the pond's lining (the stone round its water) has taken up since it was filled. */
export function liningSoaked(w, F) {
  let m = 0;
  for (let k = 0; k < (F.lining?.length ?? 0); k++) {
    const j = F.lining[k];
    const M = MATERIALS[w.mat[j]];
    if (!M) continue;
    m += (w.moist[j] - F.moist0[k]) * M.density * w.dens[j] * w.h ** 3 + (w.waterIn?.[j] ?? 0);
  }
  return m;
}

/**
 * What the pond had at the start, against what it has now with what came in and went out:
 * { start, now, inFlight, soaked (into its stone), spring, overflow, balance } (balance ~0: no water
 * made, none lost).
 */
export function pondBudget(w, F) {
  const now = pondWater(w, F);
  const soaked = liningSoaked(w, F);
  const balance = now + F.inFlight + soaked - F.spring + F.overflow - F.start;
  return { start: F.start, now, inFlight: F.inFlight, soaked, spring: F.spring, overflow: F.overflow, balance };
}

function initFountain(w, F) {
  F.ready = true;
  F.on ??= true;
  F.cols = pondCells(w, F);
  F.inFlight = 0;
  F.spring = 0;
  F.overflow = 0;
  F.t = 0;
  // its top layer: the highest water voxel of each column (its level, its cells), kept FILL full
  let top = -1;
  for (const col of F.cols) for (let k = col.length - 1; k >= 0; k--) if (w.mat[col[k]] === MAT.water) {
    top = Math.max(top, k);
    break;
  }
  F.topK = top;
  F.level = top >= 0 ? (w.coords(F.cols[0][top])[1] + FILL) * w.h : F.pond.c[1];
  for (const col of F.cols) if (top >= 0 && w.mat[col[top]] === MAT.water) w.fuel[col[top]] = FILL;
  F.start = pondWater(w, F);
  // its lining: the solids its water touches (what they take up is the pond's water still)
  const lin = new Set();
  for (const col of F.cols)
    for (const i of col) {
      if (w.mat[i] !== MAT.water) continue;
      const [x, y, z] = w.coords(i);
      for (const [dx, dy, dz] of [[1, 0, 0], [-1, 0, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) {
        const j = w.idx(x + dx, y + dy, z + dz);
        if (w.mat[j] && w.mat[j] !== MAT.water) lin.add(j);
      }
    }
  F.lining = Int32Array.from(lin);
  F.moist0 = Float32Array.from(F.lining, (j) => w.moist[j] + 0);
  // each spout's jet: where it comes down on the water, how long it flies
  for (const s of F.spouts) {
    const J = jetPath(s, F.level);
    s.T = J.T;
    s.land = J.land;
    s.ringT = simRandom() * 0.8;
  }
}

/**
 * The water into (m > 0) or out of (m < 0) the pond's top layer, spread over it (a pond levels at
 * once): what will not fit under the brim goes over the weir; what the layer lacks below empty is
 * what could not be taken. Returns the kg moved.
 */
function toTopLayer(w, F, m) {
  if (F.topK < 0) return 0;
  const V = 1000 * w.h ** 3;
  const cells = [];
  let held = 0;
  for (const col of F.cols) {
    const i = col[F.topK];
    if (w.mat[i] !== MAT.water) continue;
    cells.push(i);
    held += w.fuel[i] * V;
  }
  if (!cells.length) return 0;
  // (the weir: water over its level goes over it)
  const cap = cells.length * V * FILL;
  const want = held + m;
  const now = Math.max(0.06 * cap, Math.min(cap, want));
  const f = (now / cap) * FILL;
  for (const i of cells) w.fuel[i] = f;
  if (want > cap) F.overflow += want - cap;
  return now - held;
}

function stepFountain(sim, F, dt) {
  const w = sim.world;
  if (!F.ready) initFountain(w, F);
  F.t += dt;
  const V = 1000 * w.h ** 3;
  // water standing on the pond (run-off made into voxels, the hose's): over the weir, into the top layer
  if (F.topK >= 0 && F.topK + 1 < F.cols[0].length)
    for (const col of F.cols)
      for (let k = F.topK + 1; k < col.length; k++) {
        const i = col[k];
        if (w.mat[i] !== MAT.water) continue;
        const m = Math.max(0, w.fuel[i]) * V;
        w.clearVoxel(i);
        toTopLayer(w, F, m);
      }
  // the jets: the pump draws from the pond, the water flies, comes down into it
  let rate = 0;
  for (const s of F.spouts) rate += F.on ? s.rate : 0;
  const drawn = rate > 0 ? -toTopLayer(w, F, -rate * dt) : 0;
  F.inFlight += drawn;
  let land = 0;
  for (const s of F.spouts) {
    if (!F.on || F.t < s.T) continue;
    land += s.rate * dt;
    // where it comes down, rings spread
    s.ringT -= dt;
    if (s.ringT <= 0) {
      s.ringT = 0.7 + simRandom() * 0.25;
      ring(w, [s.land[0], F.level, s.land[2]], 0.012);
    }
  }
  land = Math.min(land, F.inFlight);
  F.inFlight -= land;
  // the spring tops up what the pond has lost (a fire boiling it, a bucket), up to the jets' rate
  // (what the pond should hold: what it had, less what is in the air)
  const lack = F.start - F.inFlight - pondWater(w, F) - land;
  let topUp = 0;
  if (lack > 0.5) {
    topUp = Math.min(lack, Math.max(5 * rate, 2) * dt);
    F.spring += topUp;
  }
  toTopLayer(w, F, land + topUp);
}

/** The fountain whose pond or wall is within r of p, or null. */
export function fountainNear(w, p, r = 25) {
  let best = null, bd = r;
  for (const F of w.fountains ?? []) {
    const d = Math.hypot(F.pond.c[0] - p[0], F.pond.c[2] - p[2]);
    if (d < bd) (bd = d), (best = F);
  }
  return best;
}

// ---------------------------------------------------------------- the drawbridge

const doorIndex = (w, name, owner) => (w.doors ?? []).findIndex((d) => d.name === name && d.owner === owner);

function initBridge(w, B, k) {
  B.ready = true;
  B.index = k;
  B.id ??= `drawbridge-${B.owner ?? k}`;
  B.deck = doorIndex(w, B.deckDoor, B.owner);
  B.upd = doorIndex(w, B.upDoor, B.owner);
  B.angle = B.raised ? Math.PI / 2 : 0;
  B.state = B.raised ? 'up' : 'down';
  B.log = [];
  cursor(B, 'alarm', { from: 'now' }).reset(eventsOf(w));
  B.alarmAt = null;
  B.n0 = Math.max(1, w.doors?.[B.deck]?.voxels.length ?? 1);
  B.yaw = Math.atan2(-B.out[2], B.out[0]); // (its walk body's frame: x out along the deck)
  B.body = { boxes: [{ min: [0, -B.thick + 0.06, -B.width / 2], max: [B.length, 0.06, B.width / 2], kind: 'drawbridge' }], origin: B.hinge.slice(), yaw: B.yaw, R: null, drawbridge: B.id };
  (w.walkBodies ??= []).push(B.body);
  poseBody(B);
}

/** Its walk body turned to its angle: x along the deck (out, rising with the angle), y its normal, z across. */
function poseBody(B) {
  const o = B.out, a = B.across, c = Math.cos(B.angle), s = Math.sin(B.angle);
  const ex = [o[0] * c, s, o[2] * c];
  const ey = [-o[0] * s, c, -o[2] * s];
  // (z across: right-handed with x and y)
  const ez = [ex[1] * ey[2] - ex[2] * ey[1], ex[2] * ey[0] - ex[0] * ey[2], ex[0] * ey[1] - ex[1] * ey[0]];
  void a;
  B.body.R = [ex[0], ey[0], ez[0], ex[1], ey[1], ez[1], ex[2], ey[2], ez[2]];
  if (B.state === 'burnt') B.body.boxes = [];
}

/** The world's drawbridges made ready (once; new ones as they come). */
export function initDrawbridges(w) {
  const bs = w.drawbridges ?? [];
  bs.forEach((B, k) => B.ready || initBridge(w, B, k));
  return bs;
}

/** Where its outer end is now (the world), for the chains. */
export function bridgeTip(B) {
  const c = Math.cos(B.angle), s = Math.sin(B.angle), L = B.length - 0.25;
  return [B.hinge[0] + B.out[0] * c * L, B.hinge[1] + s * L + 0.06 * c, B.hinge[2] + B.out[2] * c * L];
}

function note(w, B, what, by) {
  B.log.push(by ? `${what}:${by}` : what);
  w.events.push({ type: 'drawbridge', what, by: by ?? null, pos: bridgeTip(B), time: w.time, name: 'drawbridge' });
  w.noises?.push({ p: B.hinge.slice(), loud: 14, time: w.time, kind: 'drawbridge' });
}

/**
 * Raise (up true) or let down (false) a drawbridge (the first, or B), by whom ('hand', 'story',
 * 'director', 'guards'). Returns what it does now: 'raising', 'lowering', 'up', 'down', 'burnt'.
 */
export function setDrawbridge(w, up, by = 'hand', B = null) {
  B ??= initDrawbridges(w)[0];
  if (!B) return null;
  if (!B.ready) initBridge(w, B, (w.drawbridges ?? []).indexOf(B));
  if (B.state === 'burnt') return 'burnt';
  if (up === 'toggle' || up == null) up = !(B.state === 'up' || B.state === 'raising');
  if (up && (B.state === 'up' || B.state === 'raising')) return B.state;
  if (!up && (B.state === 'down' || B.state === 'lowering')) return B.state;
  const sim = { world: w };
  if (up) {
    // off its bearings: the deck out of the grid (the walk body carries what stands on it)
    if (B.deck >= 0 && !w.doors[B.deck].open) toggleDoor(sim, B.deck, true);
    B.state = 'raising';
  } else {
    if (B.upd >= 0 && !w.doors[B.upd].open) toggleDoor(sim, B.upd, true);
    B.state = 'lowering';
  }
  B.by = by;
  note(w, B, B.state, by);
  return B.state;
}

/** The drawbridge whose windlass is within r of p, or null. */
export function drawbridgeNear(w, p, r = 1.6) {
  for (const B of initDrawbridges(w)) if (Math.hypot(B.lever[0] - p[0], B.lever[1] - p[1], B.lever[2] - p[2]) < r) return B;
  return null;
}

/** E at the windlass: what you are told. */
export function useDrawbridge(w, B) {
  const s = setDrawbridge(w, !(B.state === 'up' || B.state === 'raising'), 'hand', B);
  return {
    raising: 'You heave on the windlass: the drawbridge rises on its chains',
    lowering: 'You let the windlass run: the drawbridge comes down',
    burnt: 'The drawbridge has burnt away',
  }[s] ?? `The drawbridge is ${s}`;
}

const fit = (m) => m && !m.dead && !m.down && !(m.health != null && m.health <= 0) && m.aboard == null;

/** An alarm near it: an alarm sounding, a guard's shout (he has seen an enemy), new since it last looked. */
function alarmed(w, B) {
  let hit = false;
  for (const e of cursor(B, 'alarm', { from: 'now' }).read(w)) {
    if ((e.type === 'alarm' || e.type === 'shout') && e.pos && Math.hypot(e.pos[0] - B.hinge[0], e.pos[2] - B.hinge[2]) < DRAWBRIDGE.alarmR) hit = true;
  }
  if (hit) B.alarmUntil = w.time + DRAWBRIDGE.shoutHold;
  if ((w.alarms ?? []).some((A) => A.active && Math.hypot(A.p[0] - B.hinge[0], A.p[2] - B.hinge[2]) < DRAWBRIDGE.alarmR)) B.alarmUntil = w.time + DRAWBRIDGE.alarmHold;
  return (B.alarmUntil ?? -1) > w.time;
}

function stepBridge(sim, B, dt) {
  const w = sim.world;
  // burnt: its deck (down) or its standing leaf (up) mostly gone
  if (B.state !== 'burnt') {
    const d = w.doors?.[B.state === 'up' ? B.upd : B.deck];
    if (d && !d.open) {
      let left = 0;
      for (const i of d.voxels) if (w.mat[i] && w.doorTag[i] === (B.state === 'up' ? B.upd : B.deck) + 1) left++;
      if (left < d.voxels.length * 0.4) {
        B.state = 'burnt';
        note(w, B, 'burnt');
        poseBody(B);
        return;
      }
    }
  }
  if (B.state === 'burnt') return;
  // the guards on an alarm: one runs to the windlass, it goes up
  if (alarmed(w, B)) {
    if (B.state === 'down' || B.state === 'lowering') {
      if (B.alarmAt == null) {
        const guard = (w.enemies ?? []).some((m) => fit(m) && m.side !== 'blue' && Math.hypot(m.p[0] - B.lever[0], m.p[2] - B.lever[2]) < DRAWBRIDGE.guardR);
        if (guard) {
          B.alarmAt = w.time + DRAWBRIDGE.alarmDelay;
          B.log.push('alarm:guards');
        }
      } else if (w.time >= B.alarmAt) {
        B.alarmAt = null;
        setDrawbridge(w, true, 'guards', B);
      }
    }
  } else B.alarmAt = null;
  // the windlass turning: the angle towards up or down
  const rate = Math.PI / 2 / DRAWBRIDGE.raiseT;
  if (B.state === 'raising') {
    // (a little faster as it nears the top: the chains' pull more square to it)
    B.angle = Math.min(Math.PI / 2, B.angle + rate * dt * (0.85 + 0.3 * Math.sin(B.angle)));
    if (B.angle >= Math.PI / 2 - 1e-6) {
      B.angle = Math.PI / 2;
      B.state = 'up';
      if (B.upd >= 0 && w.doors[B.upd].open) toggleDoor(sim, B.upd, false);
      note(w, B, 'up', B.by);
    }
  } else if (B.state === 'lowering') {
    B.angle = Math.max(0, B.angle - rate * dt * (0.85 + 0.3 * Math.sin(B.angle)));
    if (B.angle <= 1e-6) {
      B.angle = 0;
      B.state = 'down';
      if (B.deck >= 0 && w.doors[B.deck].open) toggleDoor(sim, B.deck, false);
      note(w, B, 'down', B.by);
    }
  }
  poseBody(B);
}

/** Each step (sim/simulation.js motionStep): the fountains' jets and ponds, the drawbridges. */
export function stepCastleCourt(sim, dt) {
  const w = sim.world;
  if (w.fountains?.length) for (const F of w.fountains) stepFountain(sim, F, dt);
  if (w.drawbridges?.length) {
    initDrawbridges(w);
    for (const B of w.drawbridges) stepBridge(sim, B, dt);
  }
}
