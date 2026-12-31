import { addSoft, resetSoft, letGo, centreOf } from './softBodies.js';
import { roundThroughLines } from './lines.js';
import { tuned } from '../rig/rigTuning.js';

/**
 * The fairground's run (library/models/fairground.json; PLAN3 FF): what is done there, again and again, to its
 * soft bodies (sim/softBodies.js); what they do is the solver's.
 *  - darts thrown from the stall's counter at its board's balloons (a dart's flight under gravity,
 *    its tip's path each step through the soft bodies: net.struck, the skin bitten: it bursts); a
 *    burst one is tied on again after a while;
 *  - a shot from the shooting gallery at the seller's bunch now and then (sim/lines.js
 *    roundThroughLines: what it meets on its way, the awnings' cloth too);
 *  - a balloon of the bunch let go (sim/softBodies.js letGo: it rises and drifts on the wind,
 *    sim/wind.js windAt) and a new one tied on;
 *  - the ball dropped again, the beach ball kicked, the jellies' table knocked, a hand pressing the
 *    water bed (world.lineCapsules: the solver's capsules), the sandbags dropped onto the pile in turn;
 *  - the man walking his round keeps his balloon's string in his hand (its pin follows it).
 * world.fairground: { points, dartEvery, shotEvery, letGoEvery, t, darts, traces } (render/softBodies.js
 * draws the darts and the traces).
 *
 * Its numbers: public/examples/rigs/fairground.rig.json, rig fairground's tuning (FEAT-206, WP-F206; live: the Rig
 * workbench's Tuning): 'tie.*' (the gone ones tied on again), 'dart.*', 'shot.*', 'letGo.*', 'ball.*', 'kick.*',
 * 'knock.*', 'press.*' (the hand on the water bed), 'sand.*', 'carried.*' (the man's balloon). The code keeps the run.
 */
const G = 9.81;
const of = (group) => tuned('fairground#fairground', {}, { group });
export const FAIR = { tie: of('tie'), dart: of('dart'), shot: of('shot'), letGo: of('letGo'), ball: of('ball'), kick: of('kick'), knock: of('knock'), press: of('press'), sand: of('sand'), carried: of('carried') };
const rnd = (F) => ((F.seed = (F.seed * 16807) % 2147483647), F.seed / 2147483647);

export function stepFairground(sim, dt) {
  const w = sim.world, F = w.fairground;
  if (!F || !(dt > 0)) return;
  F.seed ??= 12345;
  const t = (F.t = (F.t ?? 0) + dt);
  const P = F.toWorld ?? {};
  const { tie, dart, shot, letGo: lg, ball: bl, kick, knock, press, sand, carried } = FAIR;
  const mine = (w.lines ?? []).filter((N) => N.type === 'soft' && N.owner === F.owner);
  const by = (prop) => mine.filter((N) => N.prop === prop);
  F.darts ??= [];
  F.traces ??= [];
  F.homes ??= new Map(mine.map((N) => [N.key, N.home]));
  F.gone ??= new Map(); // key → when it went

  // the gone ones tied on again (the board's after tie.board s, the bunch's after tie.bunch s)
  const live = new Set(mine.filter((N) => !N.popped && !N.flying).map((N) => N.key));
  for (const [key, H] of F.homes) {
    if (!H || live.has(key) || !(H.prop === 'board' || H.prop === 'bunch')) continue;
    if (!F.gone.has(key)) F.gone.set(key, t);
    if (t - F.gone.get(key) < (H.prop === 'board' ? tie.board : tie.bunch)) continue;
    F.gone.delete(key);
    // (a burst one's rags go when its new one is tied)
    for (const N of mine) if (N.key === key && N.popped) N.ragsFor = 0;
    const N = addSoft(w, { ...H, owner: F.owner });
    N.prop = H.prop;
    N.key = key;
    N.home = H;
    N.ragsFor = tie.rags;
  }

  // darts: one thrown every dartEvery s at a whole balloon of the board
  if (P.thrower && t >= (F.nextDart ?? dart.first)) {
    F.nextDart = t + (F.dartEvery ?? dart.every);
    const targets = by('board').filter((N) => !N.popped && !N.flying);
    if (targets.length) {
      const N = targets[Math.floor(rnd(F) * targets.length)];
      const c = centreOf(N);
      // (aimed at it, a little off: a thrower's spread)
      for (let q = 0; q < 3; q++) c[q] += (rnd(F) - 0.5) * dart.spread;
      const d = Math.hypot(c[0] - P.thrower[0], c[1] - P.thrower[1], c[2] - P.thrower[2]);
      const T = d / dart.speed;
      const v = [(c[0] - P.thrower[0]) / T, (c[1] - P.thrower[1]) / T + 0.5 * G * T, (c[2] - P.thrower[2]) / T];
      F.darts.push({ p: P.thrower.slice(), v, t: 0, stuck: false });
    }
  }
  for (const D of F.darts) {
    D.t += dt;
    if (D.stuck) continue;
    const a = D.p.slice();
    D.v[1] -= G * dt;
    for (let q = 0; q < 3; q++) D.p[q] += D.v[q] * dt;
    const L = Math.hypot(D.p[0] - a[0], D.p[1] - a[1], D.p[2] - a[2]);
    const dir = [(D.p[0] - a[0]) / L, (D.p[1] - a[1]) / L, (D.p[2] - a[2]) / L];
    D.dir = dir;
    for (const N of mine) if (!N.popped && N.struck?.(N, a, D.p, dir, 'dart')) (D.hit = true), (F.pops = (F.pops ?? 0) + (N.popped ? 1 : 0));
    // (into the board, the ground: it sticks there)
    if (sim.solid?.(D.p[0], D.p[1], D.p[2]) || sim.ai?.solidAt?.(D.p[0], D.p[1], D.p[2]) || D.p[1] < dart.ground) D.stuck = true;
  }
  F.darts = F.darts.filter((D) => D.t < (D.stuck ? dart.stuck : dart.flight));

  // a shot from the gallery at the bunch (or a balloon flying off)
  if (P.gun && t >= (F.nextShot ?? shot.first)) {
    F.nextShot = t + (F.shotEvery ?? shot.every);
    const targets = mine.filter((N) => (N.prop === 'bunch' || N.flying) && !N.popped && N.gas === 'helium');
    if (targets.length) {
      const N = targets[Math.floor(rnd(F) * targets.length)];
      const c = centreOf(N);
      const d = [c[0] - P.gun[0], c[1] - P.gun[1], c[2] - P.gun[2]];
      const l = Math.hypot(...d);
      const u = d.map((x) => x / l);
      const far = l + shot.past;
      roundThroughLines(w, P.gun, u, far, 'round');
      F.traces.push({ a: P.gun.slice(), b: [P.gun[0] + u[0] * far, P.gun[1] + u[1] * far, P.gun[2] + u[2] * far], t: 0 });
      w.events?.push({ type: 'fairShot', time: w.time, pos: P.gun.slice(), name: 'a shot from the shooting gallery' });
    }
  }
  for (const T of F.traces) T.t += dt;
  F.traces = F.traces.filter((T) => T.t < shot.trace);

  // a balloon of the bunch let go: it rises away on the wind
  if (t >= (F.nextLetGo ?? lg.first)) {
    F.nextLetGo = t + (F.letGoEvery ?? lg.every);
    const bunch = by('bunch').filter((N) => !N.popped && !N.flying);
    if (bunch.length > lg.keep) {
      const N = bunch[Math.floor(rnd(F) * bunch.length)];
      letGo(N);
      w.events?.push({ type: 'softLetGo', time: w.time, pos: centreOf(N), name: `${N.name} let go: it rises away` });
    }
  }

  // the ball dropped again every ball.every s; the beach ball kicked every kick.every s
  const ball = by('ball')[0];
  if (ball && t >= (F.nextBall ?? bl.first)) {
    F.nextBall = t + bl.every;
    resetSoft(ball);
  }
  const bb = by('beachBall')[0];
  if (bb && t >= (F.nextKick ?? kick.first)) {
    F.nextKick = t + kick.every;
    const c = centreOf(bb), home = P.kick ?? c;
    // (kicked back towards where it lay, up and along)
    const k = [home[0] - c[0], 0, home[2] - c[2]];
    const kl = Math.hypot(k[0], k[2]);
    const v = kl > kick.far ? [(k[0] / kl) * kick.speed, kick.up, (k[2] / kl) * kick.speed] : [kick.spread[0] * (rnd(F) - 0.5), kick.up, kick.spread[1] * (rnd(F) - 0.5)];
    const h = 1 / 60 / bb.sub;
    for (let i = 0; i < bb.n; i++) for (let q = 0; q < 3; q++) bb.px[i * 3 + q] = bb.x[i * 3 + q] - v[q] * h;
    bb.asleep = false;
    bb.stir = kick.stir;
  }

  // the jellies' table knocked every knock.every s (a sideways jolt through their bottoms)
  if (t >= (F.nextKnock ?? knock.first)) {
    F.nextKnock = t + knock.every;
    const dir = rnd(F) < 0.5 ? 1 : -1;
    for (const N of by('jelly')) {
      const c = centreOf(N), h = 1 / 60 / N.sub;
      for (let i = 0; i < N.nSurf; i++) if (N.x[i * 3 + 1] < c[1]) N.px[i * 3] -= dir * knock.speed * h;
      N.asleep = false;
      N.stir = knock.stir;
    }
  }

  // a hand pressing the water bed: down over press.down s, held, up (a capsule of the solver's)
  const bed = by('bed')[0];
  if (bed && P.press) {
    const ph = t % press.cycle;
    const depth = ph < press.down ? ph / press.down : ph < press.hold ? 1 : ph < press.up ? 1 - (ph - press.hold) / (press.up - press.hold) : 0;
    const caps = (w.lineCapsules ??= []);
    if (F.cap) {
      const i = caps.indexOf(F.cap);
      if (i >= 0) caps.splice(i, 1);
    }
    if (depth > 0) {
      let top = -Infinity;
      for (let k = 0; k < bed.nSurf; k++) top = Math.max(top, bed.made.x[k * 3 + 1]);
      const y = top + press.over - depth * press.depth;
      F.cap = { a: [P.press[0] - press.half, y, P.press[2]], b: [P.press[0] + press.half, y, P.press[2]], r: press.r, m: press.m, src: 'a hand' };
      caps.push(F.cap);
      bed.asleep = false;
      bed.stir = Math.max(bed.stir ?? 0, press.stir);
    } else F.cap = null;
  }

  // the sandbags dropped onto the pile in turn every sand.every s (held up there until their turn)
  const drops = by('sandDrop');
  if (drops.length) {
    if (t >= (F.nextSand ?? sand.first)) {
      F.nextSand = t + sand.every;
      F.sandT0 = t;
      for (const N of drops) resetSoft(N);
    }
    drops.forEach((N, k) => {
      if (t - F.sandT0 < sand.wait + k * sand.gap) {
        // (held where it was made until its turn)
        N.x.set(N.made.x);
        N.px.set(N.made.x);
      }
    });
  }

  // the man with the balloon keeps it in his hand
  const man = (w.enemies ?? []).find((e) => e.key === 'balloonMan' && !e.dead);
  if (man && !F.carried) {
    const p = man.p;
    const hand = () => {
      const yaw = man.yaw ?? 0;
      const [out, up] = carried.hand;
      return [p[0] + Math.cos(yaw) * out, p[1] + up, p[2] - Math.sin(yaw) * out];
    };
    const at = hand();
    const N = addSoft(w, { kind: 'balloon', gas: 'helium', at: [at[0], at[1] + carried.above, at[2]], color: carried.colour, string: { length: carried.string, to: hand }, owner: F.owner });
    N.prop = 'carried';
    N.key = 'carried';
    F.carried = N;
  }
  if (F.carried && (F.carried.popped || F.carried.flying) && !(w.lines ?? []).includes(F.carried)) F.carried = null;
  F.stats = { softs: mine.length, darts: F.darts.length, pops: F.pops ?? 0 };
}
