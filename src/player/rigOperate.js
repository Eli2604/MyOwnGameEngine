/**
 * Operating an object through its rig file (PLAN3 GR): walking, E at a placed 📦 library object whose rig
 * file (rig/rigFiles.js, public/examples/rigs/) has events plays what they say — its animations (the door's
 * handle turns and its leaf swings, the crate is picked up), the agent's own, the result (it disappears, your
 * health +25). A door of rig/doors.js plays by its rules (locked: the key; the castle gate: agents and the
 * beam; the drawbridge: the winch). The code here only finds the object and plays its file.
 *
 *   initRigObjects(w)                 w.rigObjects: the world's placed objects that have a rig (once)
 *   rigObjectNear(w, p, reach)        the nearest of them within reach of p (with something to press)
 *   operateRigObject(w, o, { key, agent, keys })   → { ok, said, plays: [animation], result, applied }
 *                                     (applied: rigEvents.js applyRigResult on the agent's properties: its new values)
 *   stepRigObjects(w, dt)             their animations on: o.playing [{ anim, t }], o.pose { target: 0..1 }
 *
 * Pure: no three.js, no DOM (player/walk.js asks it; a renderer reads o.pose).
 */
import { rigsOfObject } from '../rig/rigFiles.js';
import { normalizeRigDef, dueRigEvents, applyRigResult, rigResultText } from '../rig/rigEvents.js';
import { DOOR_PRESETS, createDoorState, doorInteract, doorPose } from '../rig/doors.js';

/** The placed objects of a world with a rig file (a 📦 library object placed: its record's type 'imported', params.id). */
export function initRigObjects(w) {
  if (w.rigObjects) return w.rigObjects;
  w.rigObjects = [];
  (w.objectTree ?? []).forEach((e, k) => {
    const rec = e?.rec;
    const id = rec?.type === 'imported' ? rec.params?.id : rec?.params?.entry ?? null;
    if (!id) return;
    const hits = rigsOfObject(id);
    // (a rig with events, the file's: the first of the object's)
    const R = hits.find((h) => (h.rig.events ?? []).length) ?? null;
    if (!R) return;
    const o = w.origins?.[k] ?? [rec.x ?? 0, w.h ?? 0, rec.z ?? 0];
    w.rigObjects.push({ owner: k, object: id, file: R.file, id: R.id, rig: normalizeRigDef(R.rig), p: [o[0], o[1], o[2]], yaw: ((rec.rotation ?? 0) * Math.PI) / 180, playing: [], pose: {}, fired: new Set(), hidden: false, door: DOOR_PRESETS[R.id] ? createDoorState(R.id) : null });
  });
  return w.rigObjects;
}

/** The nearest rig object within reach of p (horizontal, and within 2 m up or down), not hidden. */
export function rigObjectNear(w, p, reach = 1.8) {
  let best = null, bd = reach;
  for (const o of initRigObjects(w)) {
    if (o.hidden) continue;
    const d = Math.hypot(o.p[0] - p[0], o.p[2] - p[2]);
    if (d < bd && Math.abs(o.p[1] - p[1]) < 2) (bd = d), (best = o);
  }
  return best;
}

const animOf = (o, ref) => o.rig.animations.find((a) => a.id === ref || a.name === ref) ?? null;
/** An animation started on the object (again from its start if it was playing). */
function play(o, a) {
  if (!a) return;
  o.playing = o.playing.filter((x) => x.anim.id !== a.id);
  o.playing.push({ anim: a, t: 0 });
}

/**
 * Operated: a key pressed at it (E by default). A door of rig/doors.js by its rules (its clip played when they
 * allow it); any other by its events: those the press fires play their animation and the ones they bring
 * (action.also), and leave their result on the agent (applyRigResult). → { ok, said, plays, result }.
 */
export function operateRigObject(w, o, { key = 'E', agent = null, keys = [] } = {}) {
  const ev = dueRigEvents(o.rig, { keys: [key], agent: 'user' });
  if (o.door) {
    const r = doorInteract(o.door, 'press', { agents: 1, keys });
    o.door = r.state;
    if (r.ok) for (const d of ev) for (const ref of [d.event.action.animation, ...(d.event.action.also ?? [])]) play(o, animOf(o, ref));
    for (const q of doorPose(o.id, o.door)) o.pose[q.piece] = q;
    return { ok: r.ok, said: `${o.rig.label}: ${r.message}`, plays: r.ok ? o.playing.map((x) => x.anim) : [], result: null, applied: null };
  }
  if (!ev.length) return { ok: false, said: `${o.rig.label}: nothing happens on ${key}`, plays: [], result: null, applied: null };
  const plays = [];
  let result = null, applied = null;
  for (const d of ev) {
    for (const ref of [d.event.action.animation, ...(d.event.action.also ?? [])]) {
      const a = animOf(o, ref);
      if (a) (play(o, a), plays.push(a));
    }
    if (d.event.result) {
      result = d.event.result;
      if (agent) applied = applyRigResult(result, agent);
      if (result.hideSelf) o.hideAfter = Math.max(...plays.map((a) => a.length / (a.speed || 1)), 0);
    }
  }
  const what = plays.filter((a) => a.target !== 'agent').map((a) => a.name.toLowerCase());
  const said = `${o.rig.label}: ${what.length ? what.join(', ') : plays.map((a) => a.name.toLowerCase()).join(', ') || 'done'}${result ? ` (${rigResultText(result)})` : ''}`;
  return { ok: true, said, plays, result, applied };
}

/**
 * On by dt: each playing animation's time, its target's openness (o.pose[target].u: 0 at its start, 1 at its
 * end; a loop round again), done ones dropped; an object that goes when its pickup is done, hidden.
 * Allocation-light (only when one ends).
 */
export function stepRigObjects(w, dt) {
  const L = w.rigObjects;
  if (!L?.length) return;
  for (const o of L) {
    if (o.hideAfter !== undefined && (o.hideAfter -= dt) <= 0) (o.hidden = true), (o.hideAfter = undefined);
    if (!o.playing.length) continue;
    let ended = false;
    for (const x of o.playing) {
      const a = x.anim, len = a.length || 1;
      x.t += dt * (a.speed || 1);
      if (x.t >= len) {
        if (a.loop) x.t %= len;
        else (x.t = len), (x.done = true), (ended = true);
      }
      const P = (o.pose[a.target] ??= {});
      P.anim = a.id;
      P.u = x.t / len;
    }
    if (ended) o.playing = o.playing.filter((x) => !x.done);
  }
}
