/**
 * The captain's talk with the master shipwright on the screen (src/world/transport/sea/shipyard.js beginTalk: its
 * lines, paced by the yard, YARD.line s each): when you stand by them in the walk-through (within
 * `reach` m of either), each line goes into the dialogue box (story/dialogueBox.js) as it is said,
 * the speaker named (and a voyage's crew talking ashore, chatNear, the same way); you may stand by and hear it out, or walk on (1 or Esc: the box closes and
 * does not open again for that talk). The world is not held: they talk at their own pace.
 *
 *   yardTalkNear(sim, p, reach)      → { Y, J, line: { who, name, text } | null, i } or null (p: you, the sim's frame)
 *   new YardTalkUI({ box })          ui.frame(sim, p): opens, updates and closes the box (main.js)
 */

const NAMES = { captain: 'The captain', master: 'The master shipwright' };

/** The yards' talk going on within reach of p (the sim's frame): the job, the line being said now. */
export function yardTalkNear(sim, p, reach = 7) {
  if (!p) return null;
  for (const Y of sim?.world?.shipyards ?? []) {
    for (const J of Y.jobs) {
      if (J.state !== 'talk' || !J.talk) continue;
      const cap = Y.captains.get(J.F);
      const near = [Y.master, cap].some((m) => {
        if (!m) return false;
        const q = Y.toWorld(m.p);
        return Math.hypot(q[0] - p[0], q[2] - p[2]) < reach && Math.abs(q[1] - p[1]) < 3;
      });
      if (!near) continue;
      const T = J.talk;
      const L = T.lines[T.i] ?? null;
      return { Y, J, i: T.i, line: L ? { who: L.who, name: NAMES[L.who] ?? L.who, text: L.text } : null };
    }
  }
  return null;
}

/**
 * A voyage's crew talking ashore within reach of p (src/world/transport/sea/ashore.js openChat: at the bar with
 * the keeper, round their fire, at their table): its last line, said within the last 12 s.
 */
export function chatNear(sim, p, reach = 6) {
  if (!p) return null;
  const w = sim?.world;
  let best = null;
  for (const C of w?.voyageChats ?? []) {
    if (C.i < 0 || (w.time ?? 0) - C.t > 12) continue;
    const d = Math.hypot(C.p[0] - p[0], C.p[2] - p[2]);
    if (d > reach || Math.abs(C.p[1] - p[1]) > 3) continue;
    if (!best || C.t > best.J.t) best = { J: C, i: C.i, line: { who: C.lines[C.i].who, name: C.lines[C.i].name, text: C.lines[C.i].text } };
  }
  return best;
}

/** A talk for the dialogue box (its interface: line, replies, choose, leave, state) over a yard's talk. */
export function yardTalkView(near, onLeave = () => {}, onSpeak = null) {
  const talk = {
    yard: true,
    near,
    state: { done: false },
    agent: { name: near.line?.name ?? NAMES.master },
    conv: { with: near.line?.name ?? NAMES.master },
    line: () => ({ who: 'agent', text: talk.near.line?.text ?? '…' }),
    // (a voyage's crew talking: you may speak to them, src/story/crewTalk.js: main.js talkTo)
    replies: () => [{ id: 'stand', text: 'Stand by and hear them out' }, ...(onSpeak && talk.near.J.conv ? [{ id: 'speak', text: 'Speak to them' }] : []), { id: 'leave', text: 'Walk on' }],
    choose: (id) => {
      if (id === 'speak') {
        talk.state.done = true;
        onLeave(talk);
        onSpeak(talk);
      } else if (id === 'leave') {
        talk.state.done = true;
        onLeave(talk);
      } else if (talk.near.J.talk) talk.near.J.talk.listener = true;
    },
    leave: () => onLeave(talk),
  };
  return talk;
}

/**
 * The box's part of it, a frame at a time: opened when a talk is within reach and has a line out,
 * the line and the speaker updated as the next is said, closed when the talk ends or you are out
 * of reach (or walk on: that talk left to them).
 */
export class YardTalkUI {
  constructor({ box, speak = null }) {
    this.box = box;
    this.speak = speak;
    this.left = new WeakSet();
  }
  /** p: you (the sim's frame); dt: the frame's time (s): the box opens once you have stood by them `dwell` s (walking past, it does not stop you). */
  frame(sim, p, dt = 1, dwell = 1.2) {
    const B = this.box;
    if (!B) return null;
    // (Speak to them chosen: the box closed on its talk, the crew's talk with you opened: main.js talkTo)
    if (this.speakAfter && !B.isOpen) {
      this.speakAfter = null;
      if (this.speak(p)) return B.talk;
    }
    const near = yardTalkNear(sim, p) ?? chatNear(sim, p);
    const mine = B.isOpen && B.talk?.yard;
    if (!near || !near.line || this.left.has(near.J)) {
      if (mine) B.close();
      this.by = null;
      return null;
    }
    if (B.isOpen && !mine) return null;
    if (!mine) {
      // (stood by them a moment, not passing: from where you stopped)
      if (this.by?.J !== near.J || Math.hypot(p[0] - this.by.p[0], p[2] - this.by.p[2]) > 0.6) this.by = { J: near.J, p: p.slice(), t: 0 };
      this.by.t += dt;
      if (this.by.t < dwell) return null;
      const t = yardTalkView(near, (tk) => this.left.add(tk.near.J), this.speak ? () => (this.speakAfter = true) : null);
      B.open(t);
      this.shown = near.i;
      return t;
    }
    if (this.shown !== near.i) {
      B.talk.near = near;
      B.talk.agent = { name: near.line.name };
      B.talk.conv = { with: near.line.name };
      this.shown = near.i;
      B.render();
    }
    return B.talk;
  }
}
