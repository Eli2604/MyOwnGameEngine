import { voiceOf, vocalState } from '../audio/voice.js';
/**
 * Conversations with agents (the story's dialogue trees). Pure logic: walked by choices, its
 * replies' conditions and effects, what an agent's attitude does to him.
 *
 * A conversation: { id, name, with, place?, anytime?, start, nodes: [{ id, who, text, next?,
 * replies: [{ id, text, to, when?, set?, attitude?, give?, tell? }] }] }.
 *  - `with`: whom it is with: an agent whose name or unit contains it ('*' or empty: anyone), and
 *    `place` (a zone key) where he must be; `anytime`: open with him wherever the story is (else only
 *    while the story is at a 'talk' node for it: story/story.js).
 *  - a node: a line, said by 'agent' (him), 'you' or 'narrator'; the player's replies under it, each
 *    leading on to another node (`to`; none: the conversation ends there). A node with no replies
 *    goes on to `next`, or ends the conversation: its id is the ending's ({ talked, ended } in the
 *    story's conditions).
 *  - a reply's `when` (hidden when it does not hold): { flag, is } · { counter, atLeast } · { item }
 *    · { said: reply id } · { talked: conversation id } (a talk with someone ended) · { met: a name or
 *    unit, part of it } (you have talked to that character in the story) · { all | any: [ … ] } ·
 *    { not: … } · {} or none: always.
 *  - its effects: `set` { flags: { bribed: true }, add: { gold: -5 } } (into the story's run, for its
 *    edges to test); `attitude` (ATTITUDES: what he does then); `give` an item he hands you (an item,
 *    and the flag has_<item>); `tell` a place he tells you of (the flag knows_<place>); `crew` an
 *    order to a voyage's crew (src/voyage/crewTalk.js applyCrewReply: sail, stay, trade, passage).
 * A talk (one going on): where it is, its flags, counters and items (the run's, with what was said
 * so far), the replies said, the log; choose() returns the world events it makes: 'said' (each reply:
 * the conversation, the node, the choice, its effects: story/story.js feed applies them) and
 * 'talkEnded' (the ending node).
 */
export const WHO = { agent: 'Him', you: 'You', narrator: 'Narrator' };
/** What his attitude after a reply makes him do (applyAttitude). */
export const ATTITUDES = {
  join: 'friendly: he joins your side',
  pass: 'neutral: he lets you pass',
  alarm: 'wary: he raises the alarm',
  attack: 'hostile: he attacks',
};

let seq = 1;
const cid = (p) => `${p}${Date.now().toString(36)}${(seq++).toString(36)}`;

export function newConversation(name = 'A conversation', withWhom = '*', o = {}) {
  const c = { id: o.id ?? cid('cv'), name, with: withWhom, ...(o.place ? { place: o.place } : {}), ...(o.anytime ? { anytime: true } : {}), start: null, nodes: [] };
  c.start = addLine(c, { who: 'agent', text: o.text ?? 'Yes?' }).id;
  return c;
}
export function addLine(c, o = {}) {
  const n = { id: o.id ?? cid('l'), who: o.who ?? 'agent', text: o.text ?? '', replies: [], ...(o.next ? { next: o.next } : {}) };
  c.nodes.push(n);
  c.start ??= n.id;
  return n;
}
export function addReply(c, nodeId, o = {}) {
  const n = lineOf(c, nodeId);
  if (!n) return null;
  const r = { id: o.id ?? cid('r'), text: o.text ?? '…', to: o.to ?? null };
  for (const k of ['when', 'set', 'attitude', 'give', 'tell', 'crew']) if (o[k] != null) r[k] = o[k];
  n.replies.push(r);
  return r;
}
export const lineOf = (c, id) => c.nodes.find((n) => n.id === id) ?? null;
export function replyOf(c, id) {
  for (const n of c.nodes) for (const r of n.replies) if (r.id === id) return r;
  return null;
}
/** A line taken out, and the replies and nexts that led to it (now ending there). */
export function removeLine(c, id) {
  if (c.nodes.length <= 1) return false;
  c.nodes = c.nodes.filter((n) => n.id !== id);
  for (const n of c.nodes) {
    if (n.next === id) delete n.next;
    for (const r of n.replies) if (r.to === id) r.to = null;
  }
  if (c.start === id) c.start = c.nodes[0].id;
  return true;
}
export function removeReply(c, id) {
  for (const n of c.nodes) n.replies = n.replies.filter((r) => r.id !== id);
}
/** A reply moved up (d -1) or down (+1) among its line's. */
export function moveReply(c, id, d) {
  for (const n of c.nodes) {
    const i = n.replies.findIndex((r) => r.id === id);
    if (i < 0) continue;
    const j = Math.max(0, Math.min(n.replies.length - 1, i + d));
    const [r] = n.replies.splice(i, 1);
    n.replies.splice(j, 0, r);
    return j;
  }
  return -1;
}
/** Its endings: the lines it can end at (no replies and no next, or a reply that leads nowhere). */
export function endingsOf(c) {
  return c.nodes.filter((n) => (!n.replies.length && !n.next) || n.replies.some((r) => !r.to));
}

/** Is a reply's condition met in the talk (its flags, counters, items, what was said)? */
export function meets(q, t) {
  if (!q || !Object.keys(q).length) return true;
  if (q.all) return q.all.every((x) => meets(x, t));
  if (q.any) return q.any.some((x) => meets(x, t));
  if (q.not) return !meets(q.not, t);
  if (q.flag) return (t.flags?.[q.flag] ?? false) === (q.is ?? true);
  if (q.counter) return (t.counters?.[q.counter] ?? 0) >= (q.atLeast ?? 1);
  if (q.item) return (t.items ?? []).includes(q.item);
  if (q.said) return !!t.said?.[q.said];
  if (q.talked) return q.talked in (t.talked ?? {});
  if (q.met) {
    const v = String(q.met).trim().toLowerCase();
    return !!v && Object.keys(t.met ?? {}).some((k) => k === v || k.includes(v));
  }
  return false;
}

/** Does this conversation go with agent a (where he is: a zone key)? */
export function goesWith(c, a, place = null) {
  if (!a || a.dead) return false;
  if (c.place && place && c.place !== place) return false;
  const w = String(c.with ?? '').trim().toLowerCase();
  if (!w || w === '*') return true;
  return [a.name, a.unit, a.label].some((v) => typeof v === 'string' && v.toLowerCase().includes(w));
}
/** The nearest agent (of agents) within r of p that one of the conversations goes with: { agent, conv }. */
export function talkerNear(agents, p, convs, r = 2.6, place = null) {
  let best = null;
  for (const a of agents ?? []) {
    if (a.dead || a.aboard != null) continue;
    const d = Math.hypot(a.p[0] - p[0], a.p[2] - p[2]);
    if (d > r || Math.abs(a.p[1] - p[1]) > 2 || (best && d >= best.d)) continue;
    const conv = convs.find((c) => goesWith(c, a, place));
    if (conv) best = { agent: a, conv, d };
  }
  return best;
}

/** A talk begun: ctx the run's flags, counters, items, what was said, the talks ended, whom we met (copied: the talk's own). */
export function startTalk(c, ctx = {}) {
  return { conv: c.id, at: c.start, flags: { ...(ctx.flags ?? {}) }, counters: { ...(ctx.counters ?? {}) }, items: [...(ctx.items ?? [])], said: { ...(ctx.said ?? {}) }, talked: { ...(ctx.talked ?? {}) }, met: { ...(ctx.met ?? {}) }, log: [], done: !lineOf(c, c.start), ended: null, attitude: null };
}
/** The line he is at: { who, text, id }. */
export function lineNow(c, t) {
  const n = lineOf(c, t.at);
  return n ? { id: n.id, who: n.who, text: n.text } : null;
}
/** The replies he can make now (those whose condition holds, in order); none of the line's: Continue / Leave. */
export function repliesNow(c, t) {
  if (t.done) return [];
  const n = lineOf(c, t.at);
  if (!n) return [];
  const R = n.replies.filter((r) => meets(r.when, t));
  if (R.length) return R;
  if (n.next && lineOf(c, n.next)) return [{ id: '_next', text: 'Continue', to: n.next }];
  return [{ id: '_leave', text: 'Leave', to: null }];
}

/** The reply's effects as a story set ({ flags, add }), with what he gave and told. */
export function effectsOf(r) {
  const flags = { ...(r.set?.flags ?? {}) };
  if (r.give) flags[`has_${r.give}`] = true;
  if (r.tell) flags[`knows_${r.tell}`] = true;
  const add = { ...(r.set?.add ?? {}) };
  return { ...(Object.keys(flags).length ? { flags } : {}), ...(Object.keys(add).length ? { add } : {}) };
}

/**
 * Reply id chosen (one of repliesNow): its effects into the talk, on to its line; the world events it
 * makes (who: the agent's name, time: the world's). Returns [] if it is not one he can choose.
 */
export function choose(c, t, id, o = {}) {
  const r = repliesNow(c, t).find((q) => q.id === id);
  if (!r) return [];
  const from = t.at;
  const set = effectsOf(r);
  for (const [k, v] of Object.entries(set.flags ?? {})) t.flags[k] = v;
  for (const [k, v] of Object.entries(set.add ?? {})) t.counters[k] = (t.counters[k] ?? 0) + v;
  if (r.give && !t.items.includes(r.give)) t.items.push(r.give);
  if (r.attitude) t.attitude = r.attitude;
  const real = !r.id.startsWith('_');
  if (real) t.said[r.id] = true;
  t.log.push({ node: from, choice: r.id, text: r.text });
  const base = { conv: c.id, name: o.name ?? c.with ?? 'agent', ...(o.unit ? { unit: o.unit } : {}), time: o.time ?? 0 };
  const ev = [];
  if (real) ev.push({ type: 'said', ...base, node: from, choice: r.id, text: r.text, ...(Object.keys(set).length ? { set } : {}), ...(r.give ? { give: r.give } : {}), ...(r.tell ? { tell: r.tell } : {}), ...(r.attitude ? { attitude: r.attitude } : {}), ...(r.crew ? { crew: r.crew } : {}) });
  if (r.to && lineOf(c, r.to)) {
    t.at = r.to;
    const n = lineOf(c, r.to);
    // (a last line with nothing after it: it ends there once it is said: repliesNow offers Leave)
    if (!n.replies.length && !n.next) t.last = true;
  } else {
    t.done = true;
    t.ended = from;
    ev.push({ type: 'talkEnded', ...base, ended: from, attitude: t.attitude });
  }
  return ev;
}
/** The talk broken off (walked away, Esc): ended where it was (or at its last line). */
export function leave(c, t, o = {}) {
  if (t.done) return [];
  t.done = true;
  t.ended = t.last ? t.at : null;
  return [{ type: 'talkEnded', conv: c.id, name: o.name ?? c.with ?? 'agent', ...(o.unit ? { unit: o.unit } : {}), time: o.time ?? 0, ended: t.ended, attitude: t.attitude }];
}

/**
 * His attitude into the AI (ai/enemies.js, ai/sides.js): 'join' his side becomes yours (blue: he no
 * longer takes you for an enemy, fights with you); 'pass' neutral (nobody's enemy: he lets you by);
 * 'alarm' he goes to look into it at a run and shouts (the alarm: main.js raises it); 'attack' he
 * takes you for an enemy, seen where you stand. ctx { time, player: [x,y,z] }. Returns the world
 * events it makes.
 */
export function applyAttitude(a, attitude, ctx = {}) {
  if (!a || !attitude) return [];
  const now = ctx.time ?? 0;
  const head = [a.p[0], a.p[1] + 1.6, a.p[2]];
  if (attitude === 'join') {
    a.side = 'blue';
    a.alerted = false;
    a.lastSeen = null;
    if (a.state !== 'flee') a.state = 'patrol';
    return [{ type: 'joined', pos: head, time: now, name: a.name ?? 'agent' }];
  }
  if (attitude === 'pass') {
    a.side = 'neutral';
    a.alerted = false;
    a.lastSeen = null;
    if (a.state !== 'flee') a.state = 'patrol';
    return [];
  }
  if (attitude === 'alarm' || attitude === 'attack') {
    if (a.side === 'neutral' || a.side === 'blue') a.side = 'red';
    a.alerted = true;
    if (ctx.player) {
      a.lastSeen = ctx.player.slice();
      a.goal = [ctx.player[0], a.p[1], ctx.player[2]];
    }
    a.state = 'investigate';
    a.urgent = true;
    a.searchUntil = now + 20;
    a.stunnedUntil = 0;
    if (attitude === 'attack') a.lureCooldown = Infinity; // (no luring off: he comes at you)
    return [{ type: 'shout', pos: head, time: now, name: a.name ?? 'enemy', voice: voiceOf(a), vs: vocalState(a) }];
  }
  return [];
}

/** Every way through (reply id lists) from the start to an end (for the editor; no loops). */
export function paths(c, max = 64) {
  const out = [];
  const walk = (at, seen, said) => {
    if (out.length >= max) return;
    const n = lineOf(c, at);
    if (!n) return out.push({ said, ended: seen[seen.length - 1] ?? null });
    if (!n.replies.length) return n.next && !seen.includes(n.next) ? walk(n.next, [...seen, at], said) : out.push({ said, ended: at });
    for (const r of n.replies) {
      if (!r.to) out.push({ said: [...said, r.id], ended: at });
      else if (!seen.includes(r.to)) walk(r.to, [...seen, at], [...said, r.id]);
    }
  };
  walk(c.start, [], []);
  return out;
}
