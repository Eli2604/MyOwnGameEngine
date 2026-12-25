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
 *                                         left (play.last, the drawn pose, else the clip's: spawnObject), his clip off
 *
 * The film script's action { act: 'benchPlay', who, object, anim? } (registered here: a film, a story or a rig
 * routine plays it on one of its cast).
 */
import { benchPlaysFor, startBenchPlay, stepBenchPlay, putDownPlace } from './benchPlay.js';
import { loadRigEvents } from './rigEvents.js';
import { rigFile, RIG_FILE_NAMES, keptRigFileNames } from './rigFiles.js';
import { removeObjectsAt, spawnObject } from '../story/objectActions.js';
import { registerFilmActions } from '../cinema/filmScript.js';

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

/** m plays a bench clip on a placed object (the nearest of its id, or index k). */
export function startObjectPlay(w, m, { object = null, k = null, anim = null, rigs = benchRigs(), lift = removeObjectsAt } = {}) {
  if (!w || !m?.p) throw new Error('Who plays it? (an agent of the world)');
  if (m.benchPlay && !m.benchPlay.done) throw new Error(`${m.name ?? 'He'} is already carrying something.`);
  let cands = benchPlayable(w, object, rigs);
  if (k != null) cands = cands.filter((c) => c.k === k);
  if (!cands.length) throw new Error(object ? `No placed “${object}” that a rig's bench clip moves.` : 'No placed object that a rig\'s bench clip moves.');
  const dist = (c) => {
    const P = placeOf(w, c.k).at;
    return Math.hypot(P[0] - m.p[0], P[2] - m.p[2]);
  };
  const C = cands.reduce((a, b) => (dist(b) < dist(a) ? b : a));
  const pick = C.plays.find((p) => p.anim === anim) ?? C.plays[0];
  const { at, yaw } = placeOf(w, C.k);
  const play = startBenchPlay({ def: pick.def, anim: pick.anim, prop: pick.prop, at, yaw, k: C.k });
  play.object = C.object;
  play.rec = w.objectTree[C.k].rec;
  m.p = play.man.p.slice();
  m.yaw = play.man.yaw;
  m.moving = false;
  m.benchPlay = play;
  m.animBefore = m.anim ?? null;
  if (play.clip) (m.anim = play.clip), (m.animT = (w.time ?? 0) + Math.random());
  lift(w, [C.k], C.object);
  (w.benchPlays ??= []).push({ m, play });
  (w.events ??= []).push({ type: 'benchPlay', object: C.object, index: C.k, anim: pick.anim, rig: pick.rig, who: m.id ?? m.name ?? null, time: w.time ?? 0 });
  return play;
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
    const k = put(w, { spawnObject: play.object, at: [P.at[0], P.at[2]], rot: P.rot, ...(Number.isFinite(scale) ? { scale } : {}) });
    play.putAt = k;
    if (m.benchPlay === play) {
      m.benchPlay = null;
      if (play.clip && m.anim === play.clip) m.anim = m.animBefore ?? 'idle';
    }
    (w.events ??= []).push({ type: 'benchPlayDone', object: play.object, index: k, at: P.at, time: w.time ?? 0 });
  }
  w.benchPlays = L.filter((B) => !B.ended);
}

registerFilmActions({
  benchPlay: (I, a) => {
    const w = I.w ?? I.sim?.()?.world;
    const m = I.cast?.get?.(a.who)?.e ?? null;
    if (!w || !m) return;
    try {
      startObjectPlay(w, m, { object: a.object ?? null, anim: a.anim ?? null });
    } catch (e) {
      console.warn('film: benchPlay', e.message);
    }
  },
});
