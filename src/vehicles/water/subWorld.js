import { Submarine } from './subSim.js';
import { SubCrew } from '../../ai/crews/subCrew.js';
import { subDeckBoxes, SUB } from './subLayout.js';
import { stepCaptain } from '../../ai/commanders/subCaptain.js';
import { launchTorpedo, stepTorpedoes } from '../../weapons/torpedo.js';
import { seaWaves } from '../../sim/waveSpray.js';
import { pushSpray } from '../../sim/hullSpray.js';
import { floorAt } from '../ship/frigateWorld.js';
import { emitSound } from '../../ai/perception.js';
import { mulv } from '../../physics/floating/subDynamics.js';

/**
 * Submarines in the simulation's world (src/vehicles/water/subSim.js): every 'submarine' prop
 * (models/submarine.js) gets a boat, stepped with the world's sea (its waves: sim/waveSpray.js
 * seaWaves; the bed under her: the voxels, deep water off the place), her crew (src/ai/crews/subCrew.js)
 * and her captain (src/ai/commanders/subCaptain.js: his orders, the sound room's contacts, the attack). On
 * w.subs: [{ pr, sub, crew, ai, contacts, body }]; the drawing follows them (render/submarine.js).
 *
 *  - Her decks are a walk body (sim/walkBodies.js: src/vehicles/water/subLayout.js subDeckBoxes, her whole
 *    rotation each step: she pitches as she dives, the walk-through stands on her decks and rides
 *    with her, player/trainRide.js rideBody), her hatches' covers doors in it (open as they are).
 *  - Inside her pressure hull is dry (w.dryAt: the walk-through is not in the sea there, however
 *    deep she is; flooded, the water is in her).
 *  - The torpedoes she fires (src/weapons/torpedo.js) on w.torpedoes, stepped here.
 *  - The sea round her: her bow wave and wake surfaced (sim/hullSpray.js events: the spray's
 *    renderer), the swirl over her running shallow, the vents' plumes as she dives, the sea pouring
 *    off her casing as she surfaces.
 *  - What is heard: the torpedoes' launch, the explosions, her hull's creaking deep, its giving way.
 *
 *   stepSubs(sim, dt)              each step (sim/simulation.js, after the frigates)
 *   addSub(sim, pr, opts)          a submarine for a prop
 *   subBoardingNear(w, p, r)       a surfaced submarine whose casing is within reach of p: { S, at } | null
 *   holdHatch(w, p)                a man at a hatch (on deck or below it): it opens (surfaced)
 *   subAt(w, p)                    the submarine whose dry spaces p is in, or null
 */
export function stepSubs(sim, dt) {
  const w = sim.world;
  if (!(dt > 0)) return;
  if (!w._subScan) {
    w._subScan = true;
    for (const pr of w.props ?? []) if (pr.type === 'submarine' && !pr.sub) addSub(sim, pr);
  }
  if (!w.subs?.length && !w.torpedoes?.length) return;
  const spec = w.sea ? seaWaves(w, sim.weather ?? {}) : null;
  const t = w.waveTime ? w.waveTime() : w.time ?? 0;
  for (const S of w.subs ?? []) {
    const sub = S.sub;
    if (sub.damage.sunk) {
      if (S.body) moveDecks(S);
      continue;
    }
    stepCaptain(sim, S, dt);
    S.crew?.step(dt);
    sub.step(dt, { waves: spec?.Hs > 0 ? spec : null, t, current: S.current, floor: S.floor });
    for (const T of sub.out) launchTorpedo(w, { ...T, level: sub.level });
    sub.out.length = 0;
    if (S.body) moveDecks(S);
    if (w.sea) seaRound(w, S, dt);
    news(w, S);
    wrecked(sim, S);
  }
  stepTorpedoes(sim, dt);
  // (the drawn effects: kept a minute)
  if (w.subFx?.length) {
    const now = w.time ?? 0;
    w.subFx = w.subFx.filter((e) => now - e.t < 60);
  }
}

/** A submarine for a prop (its params: models/submarine.js). */
export function addSub(sim, pr, opts = {}) {
  const w = sim.world;
  const P = { ...(pr.params ?? {}), ...opts };
  const level = w.sea?.level ?? pr.p[1];
  const sub = new Submarine({ x: pr.p[0], z: pr.p[2], yaw: pr.heading ?? 0, level, depth: P.depth ?? 0, nation: P.nation ?? 'britain', name: P.name ?? 'submarine', speed: P.speed ?? 0, reloads: P.reloads });
  const S = { pr, sub, ai: null, contacts: [], level };
  pr.sub = sub;
  if (P.depth > SUB.draught + 1) sub.auto.depth = P.depth;
  if (P.crew !== 0) {
    S.crew = new SubCrew(sub, { size: P.crew ?? 40 });
    sub.crewAt = (role) => S.crew.at(role);
    sub.crew = S.crew;
  }
  // her captain: hold (stopped where she is), patrol (her course and speed), hunt (patrol, and attack what she meets), none
  const mode = P.ai ?? 'hunt';
  S.ai = { mode, course: P.course >= 0 ? P.course : null, speed: P.speed ?? null, depth: P.depth > SUB.draught + 1 ? P.depth : P.depth === 0 ? 0 : null, surfaceAttack: P.surfaceAttack === true };
  if (mode === 'hold' || mode === 'none') S.ai.targets = mode === 'hold' ? ['submarine', 'frigate', 'boat'] : [];
  if (P.course >= 0) sub.order('course', P.course);
  if (P.speed != null) sub.auto.speed = P.speed;
  // the water's own way (a current: m/s, the way it sets)
  const c = P.current ?? 0;
  S.current = c > 0 ? [Math.cos(((P.currentDir ?? 0) * Math.PI) / 180) * c, Math.sin(((P.currentDir ?? 0) * Math.PI) / 180) * c] : null;
  const deep = P.seaDepth ?? 400;
  S.floor = (x, z) => floorAt(w, x, z, level, -99, deep);
  // her decks: a walk body that goes with her, the hatches' covers its doors
  const boxes = subDeckBoxes(sub.L);
  for (const H of sub.L.hatches) {
    const d = sub.L.decks.find((q) => q.id === H.deck);
    const hole = d.holes.find((h) => H.at[0] >= h.x0 - 0.3 && H.at[0] <= h.x1 + 0.3 && H.at[2] >= h.z0 - 0.3 && H.at[2] <= h.z1 + 0.3);
    if (hole) boxes.push({ min: [hole.x0, H.at[1] - 0.22, hole.z0], max: [hole.x1, H.at[1], hole.z1], kind: 'hatch', door: `hatch-${H.id}` });
  }
  S.body = { id: `submarine-${(w.subs?.length ?? 0) + 1}`, sub, moving: true, boxes, origin: [0, 0, 0], R: new Array(9).fill(0), yaw: 0, open: {} };
  (w.walkBodies ??= []).push(S.body);
  moveDecks(S);
  (w.subs ??= []).push(S);
  installDry(w);
  return S;
}

/** Her decks where she is (origin: her frame's; R: her whole rotation), her hatches' covers open or shut. */
function moveDecks(S) {
  const sub = S.sub;
  sub.toWorld([0, 0, 0], S.body.origin);
  const R = S.body.R;
  for (let k = 0; k < 9; k++) R[k] = sub.body.R[k];
  S.body.yaw = sub.body.yaw;
  for (const k of Object.keys(sub.hatch)) S.body.open[`hatch-${k}`] = sub.hatch[k] > 0.6;
}

/** Inside a submarine's pressure hull is dry (the walk-through: player/walk.js inSea asks w.dryAt). */
function installDry(w) {
  if (w.dryAt?._subs) return;
  const prev = w.dryAt;
  const f = (x, y, z) => (prev ? prev(x, y, z) : false) || !!subAt(w, [x, y, z]);
  f._subs = true;
  w.dryAt = f;
}

/** The submarine whose dry spaces p (world) is in, or null. */
export function subAt(w, p) {
  for (const S of w.subs ?? []) {
    const b = S.sub.body;
    if (Math.abs(p[0] - b.X) > 40 || Math.abs(p[2] - b.Z) > 40) continue;
    if (S.sub.dryAt(p)) return S;
  }
  return null;
}

/** A surfaced submarine whose casing is within r of p (from a boat alongside, or a quay): where you step aboard. */
export function subBoardingNear(w, p, r = 6) {
  for (const S of w.subs ?? []) {
    const sub = S.sub;
    if (sub.state !== 'surfaced' || sub.damage.sunk) continue;
    const q = sub.toShip(p);
    if (q[0] < -28 || q[0] > 28) continue;
    const side = Math.abs(q[2]);
    if (side > 2 + r || q[1] < -3 || q[1] > SUB.deck + 3) continue;
    // (the casing's edge abreast of you: aboard there, a step in from it)
    let x = Math.max(-24, Math.min(24, q[0]));
    // (not inside the sail: abaft it or forward of it)
    if (x > SUB.sail.x0 - 2.5 && x < SUB.sail.x1 + 1.5) x = x < -1 ? SUB.sail.x0 - 4 : SUB.sail.x1 + 1.6;
    const at = sub.toWorld([x, SUB.deck + 0.05, Math.sign(q[2] || 1) * 0.6]);
    return { S, at, yaw: sub.body.yaw };
  }
  return null;
}

/** A man at a hatch (world p): it opens while he is there (surfaced). */
export function holdHatch(w, p) {
  for (const S of w.subs ?? []) {
    const sub = S.sub;
    if (sub.state !== 'surfaced') continue;
    const q = sub.toShip(p);
    for (const H of sub.L.hatches) {
      const Ld = sub.L.ladders.find((l) => l.id === H.ladder);
      const near = Math.hypot(q[0] - H.at[0], q[2] - H.at[2]) < 2.2 || Math.hypot(q[0] - Ld.top[0], q[2] - Ld.top[2]) < 2.6;
      if (near && Math.abs(q[1] - H.at[1]) < 4.5) sub.hatchHold = { ...(sub.hatchHold ?? {}), [H.id]: sub.t + 2 };
    }
  }
}

/** The sea round her: her bow wave and wake, the swirl over her shallow, the vents, the sea off her casing. */
function seaRound(w, S, dt) {
  const sub = S.sub;
  const b = sub.body;
  const R = b.R;
  const lvl = sub.level;
  const u = sub.u;
  const d = sub.depth();
  const fwd = mulv(R, [1, 0, 0]);
  const vel = [b.vx, b.vy, b.vz];
  const A = (S.sea ??= { bow: 0, wake: 0, vent: 0, swirl: 0, sailWas: null });
  A.bow += dt;
  A.wake += dt;
  A.vent += dt;
  if (sub.state === 'surfaced' || d < SUB.draught + 2) {
    // the bow wave: a sheet off each side of her stem (past ~2 m/s), her wake astern
    if (A.bow > 0.22 && u > 1.8) {
      const V = Math.abs(u);
      for (const side of [-1, 1]) {
        const p = sub.toWorld([29.5, 0.2, side * 1.5]);
        const n = mulv(R, [0, 0, side]);
        const nl = Math.hypot(n[0], n[2]) || 1;
        pushSpray(w, { kind: 'bow', p: [p[0], lvl + 0.1, p[2]], n: [n[0] / nl, n[2] / nl], f: fwd, v: vel, vS: V * 0.9, spray: 6 * V * A.bow, elev: 0.55, width: 2.2, V, energy: 0 });
      }
      A.bow = 0;
    }
    if (A.wake > 0.45 && Math.abs(u) > 0.8) {
      const p = sub.toWorld([-33.5, 0, 0]);
      pushSpray(w, { kind: 'wake', p: [p[0], lvl, p[2]], s: Math.min(0.45, 0.12 + 0.04 * Math.abs(u) + 0.15 * Math.abs(sub.ctl.throttle)), r: 2.2 + 0.25 * Math.abs(u), spray: 0, energy: 0 });
      A.wake = 0;
    }
  } else if (d < 22 && A.wake > 0.7 && Math.abs(u) > 1.6) {
    // (running shallow: the swirl of her passing on the sea over her, the periscope's feather)
    const p = sub.toWorld([-20, 0, 0]);
    pushSpray(w, { kind: 'wake', p: [p[0], lvl, p[2]], s: 0.1 * (1 - d / 22), r: 3.5, spray: 0, energy: 0 });
    if (d < 16) {
      const q = sub.toWorld([0.9, 0, 0.35]);
      pushSpray(w, { kind: 'wake', p: [q[0], lvl, q[2]], s: 0.3, r: 0.6, spray: 0, energy: 0 });
    }
    A.wake = 0;
  }
  // the vents: plumes of spray as the air rushes out of them diving
  if (sub.valves.vents && sub.mbtShare() < 0.95 && A.vent > 0.3) {
    for (const x of [27, 0, -27]) {
      const p = sub.toWorld([x, 1.2, 0]);
      if (p[1] > lvl - 0.5) pushSpray(w, { kind: 'splash', p: [p[0], Math.max(lvl, p[1]), p[2]], spray: 8, vUp: 6, r: 0.5, v: [b.vx, 0, b.vz], energy: 0 });
    }
    A.vent = 0;
  }
  // the sail breaking the surface coming up; her casing shedding the sea (and going under)
  const sail = sub.toWorld([0, SUB.sail.top, 0])[1] - lvl;
  if (A.sailWas != null && A.sailWas < 0 && sail >= 0 && b.vy > 0.15) {
    for (const x of [2, -2]) {
      const p = sub.toWorld([x, SUB.sail.top, 0]);
      pushSpray(w, { kind: 'splash', p: [p[0], lvl, p[2]], spray: 30, vUp: 3 + 4 * b.vy, r: 1.2, v: [b.vx, 0, b.vz], energy: 0 });
    }
  }
  A.sailWas = sail;
  const deck = sub.toWorld([0, SUB.deck, 0])[1] - lvl;
  if (A.deckWas != null && Math.sign(deck) !== Math.sign(A.deckWas)) {
    const up = deck > A.deckWas;
    for (let x = -24; x <= 26; x += 5) {
      const p = sub.toWorld([x, SUB.deck, 0]);
      for (const s of [-1, 1]) pushSpray(w, { kind: 'splash', p: [p[0] + s * 1.6, lvl, p[2]], spray: up ? 22 : 12, vUp: up ? 2.6 : 1.8, r: 1.0, v: [b.vx, 0, b.vz], energy: 0 });
    }
    pushSpray(w, { kind: 'slam', p: sub.toWorld([20, 0, 0]).map((v, k) => (k === 1 ? lvl : v)), v: vel, vc: 2.5, spray: 40, width: 6, f: fwd, energy: 0 });
  }
  A.deckWas = deck;
}

/** Her news for the world: what is heard and logged. */
function news(w, S) {
  const sub = S.sub;
  for (const e of sub.fx) {
    if (e.id <= (S.seen ?? 0)) continue;
    if (e.kind === 'say') w.events?.push({ type: 'submarine', time: w.time ?? 0, name: `${sub.name}: ${e.text}` });
    else if (e.kind === 'creak') emitSound(w, { pos: e.p, loudness_dB: 120, kind: 'impact' });
    else if (e.kind === 'implosion') {
      emitSound(w, { pos: e.p, loudness_dB: 200, kind: 'explosion' });
      (w.subFx ??= []).push({ kind: 'implosion', p: e.p, depth: e.depth, level: sub.level, t: w.time ?? 0 });
    } else if (e.kind === 'surfaced') (w.subFx ??= []).push({ kind: 'surfaced', p: e.p, t: w.time ?? 0, sub });
  }
  S.seen = sub.fxId;
}

/** Gone down: on the bottom flooded, crushed far past her depth: she lies there (no more steps). */
function wrecked(sim, S) {
  const sub = S.sub;
  const D = sub.damage;
  if (D.sunk) return;
  const d = sub.depth();
  const onBed = sub.grounded != null && sub.t - sub.grounded < 1;
  const heavy = D.flood > sub.H.Vmbt * 0.9 + 40;
  if ((onBed && heavy && Math.abs(sub.body.vy) < 0.3) || d > SUB.crushDepth * 1.6 || (D.crushed && d > SUB.crushDepth * 1.25)) {
    D.sunk = true;
    if (S.ai) S.ai.mode = 'none';
    const w = sim.world;
    w.events?.push({ type: 'submarine', pos: sub.toWorld([0, 0, 0]), time: w.time ?? 0, name: `${sub.name} is lost (${Math.round(d)} m)` });
  }
}
