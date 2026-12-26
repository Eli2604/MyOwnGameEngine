/**
 * The Rig's bench clips played in the running world (FEAT-316, WP-BENCHOBJ): a man picks up a placed 📦 object (a
 * crate), carries it and puts it down as a rig's workbench keyed it with him (rig/benchProps.js, rig/benchPlay.js).
 * Any placed object of a library id that some rig's benchProps names can be played so.
 *
 *   benchRigs(storage?) → [rig def]       the rigs with objects on their bench: edited in this browser (the
 *                                         workbench's, rig/rigEvents.js loadRigEvents) over the rig files'
 *   benchPlayable(w, objectId?, rigs?) → [{ k, object, plays }]   the placed objects that have a bench clip
 *   startObjectPlay(w, m, { object, k, anim, rigs, lift }) → play         m (a world agent) stood where the clip's start
 *        has the object on the placed one, his clip on (m.anim), the object lifted out of the world (its voxels and
 *        mesh: story/objectActions.js removeObjectsAt; a renderer draws it in his hands: render/benchPlayDraw.js)
 *   stepWorldBenchPlays(w, dt, { put })   on by dt; one through: the object put back into the world where it was
 *                                         left (play.last, the drawn pose, else the clip's), standing on what is under
 *                                         it (putDownAt: the ground's top at or below its base; spawnObject), his clip
 *                                         off, his own task (actTask) given back
 *   benchPlayTask(sim, m, { object, k, anim, rigs, walk }) → act   the same as a task of his (WP-PROPPLAY, sim/acts.js
 *        startAct 'benchPlay'): he walks to where the clip starts, then plays it; the AI holds off him till it is through
 *   benchPlayChoices(w, m, rigs?) → [{ k, object, anim, rig, label, d }]   what he can play, the nearest first (the
 *        editor's menu, editor/benchPlayMenu.js; the assistant's playBenchClip)
 *   putDownAt(w, at) → [x, y, z] | [x, z]   where an object let go at at (its base) stands: on the ground's top at or
 *        below it ([x, z]: no voxels there, the column's top)
 *
 * While he plays it his actTask is 'benchPlay' (ai/enemies.js, ai/squad.js leave him to it: no AI moves of his own),
 * given back as it was when it is through.
 *
 * The film script's action { act: 'benchPlay', who, object, anim?, walk? } (registered here: a film, a story or a rig
 * routine plays it on one of its cast; walk: true, he walks there first, as the task).
 */
import { benchPlaysFor, startBenchPlay, stepBenchPlay, putDownPlace } from './benchPlay.js';
import { loadRigEvents } from './rigEvents.js';
import { rigFile, RIG_FILE_NAMES, keptRigFileNames } from './rigFiles.js';
import { removeObjectsAt, spawnObject } from '../story/objectActions.js';
import { registerFilmActions } from '../cinema/filmScript.js';
import { startAct } from '../sim/acts.js';
import { groundTop } from '../sim/groundContact.js';
import { BP } from './benchProps.js';

/** Every rig with objects on its bench: the browser's edits first (the workbench's), then the files'. */
export function benchRigs(storage = globalThis.localStorage) {
  const out = [], seen = new Set();
  let edited = {};
  try {
    edited = loadRigEvents(storage);
  } catch {
    edited = {};
  }
  for (const [id, d] of Object.entries(edited)) if (d?.benchProps?.length) (out.push({ ...d, id: d.id ?? id }), seen.add(d.id ?? id));
  for (const name of new Set([...RIG_FILE_NAMES, ...keptRigFileNames()])) {
    for (const [id, r] of Object.entries(rigFile(name)?.rigs ?? {})) if (r?.benchProps?.length && !seen.has(r.id ?? id)) (out.push({ ...r, id: r.id ?? id }), seen.add(r.id ?? id));
  }
  return out;
}

const objectIdOf = (e) => (e?.rec?.type === 'imported' ? e.rec.params?.id : e?.rec?.params?.entry) ?? null;

/** The placed objects of the world that a rig's bench clip moves (not taken out). */
export function benchPlayable(w, objectId = null, rigs = benchRigs()) {
  const out = [];
  (w?.objectTree ?? []).forEach((e, k) => {
    const id = objectIdOf(e);
    if (!id || e.removed || (objectId && id !== objectId)) return;
    const plays = benchPlaysFor(id, rigs);
    if (plays.length) out.push({ k, object: id, plays });
  });
  return out;
}

const placeOf = (w, k) => {
  const rec = w.objectTree[k].rec;
  const o = w.origins?.[k] ?? [rec.x ?? 0, rec.y ?? w.h ?? 0, rec.z ?? 0];
  return { at: [o[0], Number.isFinite(+o[1]) ? +o[1] : 0, o[2]], yaw: ((rec.rotation ?? 0) * Math.PI) / 180 };
};

const whoOf = (m) => m?.name ?? m?.id ?? 'He';
/** Which placed object and clip (the nearest of its id, or index k; the clip anim, else its first). */
function choose(w, m, { object = null, k = null, anim = null, rigs = benchRigs() } = {}) {
  if (!w || !m?.p) throw new Error('Who plays it? (an agent of the world)');
  let cands = benchPlayable(w, object, rigs);
  if (k != null) cands = cands.filter((c) => c.k === k);
  if (!cands.length) throw new Error(object ? `No placed “${object}” that a rig's bench clip moves.` : 'No placed object that a rig\'s bench clip moves.');
  const dist = (c) => {
    const P = placeOf(w, c.k).at;
    return Math.hypot(P[0] - m.p[0], P[2] - m.p[2]);
  };
  const C = cands.reduce((a, b) => (dist(b) < dist(a) ? b : a));
  const pick = C.plays.find((p) => p.anim === anim) ?? C.plays[0];
  return { C, pick, ...placeOf(w, C.k) };
}
/** Busy with something else of his own (an act: sitting, bound…; a play not through). → why, or null. */
function busy(m) {
  if (m.benchPlay && !m.benchPlay.done) return `${whoOf(m)} is already carrying something.`;
  if (m.dead) return `${whoOf(m)} is dead.`;
  if (m.act && !m.act.done && m.act.kind !== 'benchPlay') return `${whoOf(m)} is busy (${m.act.kind}).`;
  return null;
}

/** What he can play on the world's placed objects: each object and clip, the nearest first. */
export function benchPlayChoices(w, m, rigs = benchRigs()) {
  const out = [];
  for (const c of benchPlayable(w, null, rigs)) {
    const P = placeOf(w, c.k).at;
    const d = m?.p ? Math.hypot(P[0] - m.p[0], P[2] - m.p[2]) : 0;
    for (const p of c.plays) {
      const a = (p.def.animations ?? []).find((x) => x.id === p.anim);
      out.push({ k: c.k, object: c.object, anim: p.anim, rig: p.rig, label: a?.name ?? p.anim, d: Math.round(d * 10) / 10 });
    }
  }
  return out.sort((a, b) => a.d - b.d);
}

/** m plays a bench clip on a placed object (the nearest of its id, or index k): the AI held off him till it is through. */
export function startObjectPlay(w, m, { object = null, k = null, anim = null, rigs = benchRigs(), lift = removeObjectsAt } = {}) {
  if (!w || !m?.p) throw new Error('Who plays it? (an agent of the world)');
  const why = busy(m);
  if (why) throw new Error(why);
  const { C, pick, at, yaw } = choose(w, m, { object, k, anim, rigs });
  const play = startBenchPlay({ def: pick.def, anim: pick.anim, prop: pick.prop, at, yaw, k: C.k });
  play.object = C.object;
  play.rec = w.objectTree[C.k].rec;
  m.p = play.man.p.slice();
  m.yaw = play.man.yaw;
  m.moving = false;
  m.speed = 0;
  m.benchPlay = play;
  m.animBefore = m.anim ?? null;
  // (his own moves held off meanwhile: ai/enemies.js, ai/squad.js leave a man with an actTask to it; as a task of his,
  // benchPlayTask, the act has set it already and ends it)
  if (m.actTask !== 'benchPlay') (play.taskBefore = m.actTask ?? null), (play.ownTask = true), (m.actTask = 'benchPlay');
  if (play.clip) (m.anim = play.clip), (m.animT = (w.time ?? 0) + Math.random());
  lift(w, [C.k], C.object);
  (w.benchPlays ??= []).push({ m, play });
  (w.events ??= []).push({ type: 'benchPlay', object: C.object, index: C.k, anim: pick.anim, rig: pick.rig, who: m.id ?? m.name ?? null, time: w.time ?? 0 });
  return play;
}

/** Where an object let go with its base at at stands: on the ground's top at or below it (from BP.putAbove over it). */
export function putDownAt(w, at) {
  const [x, y, z] = at;
  if (w?.mat && typeof w.idx === 'function' && Number.isFinite(y)) {
    let g = null;
    try {
      g = groundTop(w, x, z, y + (BP.putAbove ?? 0));
    } catch {
      g = null;
    }
    // (spawnObject's y: m over the ground layer, models/voxelizer.js placeObject: its top is at h)
    if (g) return [x, Math.max(0, Math.round((g.y - (w.h ?? 0)) * 1e4) / 1e4), z];
  }
  return [x, z];
}

/** On by dt: each play's time; one through puts its object back where it was left. */
export function stepWorldBenchPlays(w, dt, { put = spawnObject } = {}) {
  const L = w?.benchPlays;
  if (!L?.length) return;
  for (const B of L) {
    const { m, play } = B;
    if (!stepBenchPlay(play, dt) || B.ended) continue;
    B.ended = true;
    const P = putDownPlace(play, null, play.last);
    const scale = play.rec?.params?.scale;
    const at = putDownAt(w, P.at);
    const k = put(w, { spawnObject: play.object, at, rot: P.rot, ...(Number.isFinite(scale) ? { scale } : {}) });
    play.putAt = k;
    if (m.benchPlay === play) {
      m.benchPlay = null;
      if (play.clip && m.anim === play.clip) m.anim = m.animBefore ?? 'idle';
    }
    // (his own task given back: what he was at before, else the AI's again)
    if (play.ownTask && m.actTask === 'benchPlay') m.actTask = play.taskBefore ?? null;
    (w.events ??= []).push({ type: 'benchPlayDone', object: play.object, index: k, at: P.at, time: w.time ?? 0 });
  }
  w.benchPlays = L.filter((B) => !B.ended);
}

/**
 * The play as a task of his (sim/acts.js, the act 'benchPlay'): he walks to where the clip starts (when farther than
 * BP.walkNear; given up after BP.walkMax s: put there), then plays it; the act holds him (actTask) till it is through.
 * → the act (throws: no such object or clip, or he is busy).
 */
export function benchPlayTask(sim, m, { object = null, k = null, anim = null, rigs = benchRigs(), walk = true, lift = removeObjectsAt } = {}) {
  const w = sim?.world;
  if (!w) throw new Error('No world running.');
  const why = busy(m ?? {});
  if (why) throw new Error(why);
  if (m.act && !m.act.done) throw new Error(`${whoOf(m)} is already at it.`);
  const { C, pick, at, yaw } = choose(w, m, { object, k, anim, rigs });
  const start = startBenchPlay({ def: pick.def, anim: pick.anim, prop: pick.prop, at, yaw, k: C.k }).man;
  const steps = [];
  if (walk && Math.hypot(start.p[0] - m.p[0], start.p[2] - m.p[2]) > (BP.walkNear ?? 0.3)) steps.push({ to: start.p, face: [Math.sin(start.yaw), 0, Math.cos(start.yaw)], max: BP.walkMax ?? 30 });
  steps.push({
    dur: 1e9,
    begin: (S, e, A) => {
      try {
        A.play = startObjectPlay(w, e, { k: C.k, anim: pick.anim, rigs, lift });
      } catch (err) {
        A.failed = err.message;
        (w.events ??= []).push({ type: 'benchPlayFailed', who: e.id ?? e.name ?? null, why: err.message, time: w.time ?? 0 });
      }
    },
    // (through, or never begun: the act ends, sim/acts.js finish: his own moves again)
    during: (S, e, A) => {
      if (!A.play || A.play.done || e.benchPlay !== A.play) A.t = 1e9;
    },
  });
  return startAct(sim, m, 'benchPlay', steps, { object: C.object, index: C.k, anim: pick.anim });
}

registerFilmActions({
  benchPlay: (I, a) => {
    const sim = I.sim?.() ?? null;
    const w = I.w ?? sim?.world;
    const m = I.cast?.get?.(a.who)?.e ?? null;
    if (!w || !m) return;
    try {
      if (a.walk && sim?.world) benchPlayTask(sim, m, { object: a.object ?? null, anim: a.anim ?? null });
      else startObjectPlay(w, m, { object: a.object ?? null, anim: a.anim ?? null });
    } catch (e) {
      console.warn('film: benchPlay', e.message);
    }
  },
});
