/**
 * Storylines (PLAN3 AA): the story as a graph, and a playthrough of it.
 *
 * A story: { id, name, nodes: [{ id, kind, label, scene?, place?, text?, x, y }], edges: [{ id,
 * from, to, label, when, set?, action? }] }.
 *  - nodes: 'start' (where it begins), 'scene' (a scenario to play: scene key, a place in it), 'moment'
 *    (something that happens in a scene: a man killed, a door opened, a place reached), 'talk' (a
 *    conversation with an agent: `with` whom, `conversation` its id in story.conversations: open
 *    while the story is there, story/dialogue.js), 'movie' (a movie played there: `film` a film of the
 *    game, MOVIES: the intro…; or `sequence` a named sequence of the 🎬 Movie of the place he is in;
 *    `skip: false` it cannot be skipped. The story waits there till it ends or is skipped, then goes
 *    on along the node's edges: story/runner.js plays it, watched() marks it seen), 'ending'.
 *  - edges: the player's choices and what follows from them. `when` the condition (CONDITIONS):
 *      { event: 'enemyDown', match: { name?, unit?, … }, count: 1 }  that many of the world's events
 *      { reach: 'temple' }        a place of the world reached (the walk-through's zone)
 *      { time: 120 }              this long in the node (s of play)
 *      { flag: 'spared', is: true }   a flag set (by an edge before)
 *      { counter: 'kills', atLeast: 3 }
 *      { said: '<reply id>' }     that reply chosen in a conversation (any time in the run)
 *      { talked: '<conversation id>', ended: '<line id>' }   that conversation over (at that line;
 *                                 no `ended`: however it ended)
 *      { item: 'key' }            an item an agent gave you
 *      { object: 'Barrel', state: 'present' | 'burning' | 'destroyed' | 'removed' | 'picked up' }
 *                                 an object of the 📦 Objects library placed in the world (library/models/imported.json),
 *                                 or a pickup (world.pickups: a key, an extinguisher, a hose reel), by its
 *                                 name (or a pickup's id, type, key or label): there, alight, most of it gone
 *                                 (burnt, broken, melted: under half its voxels), taken out of the world
 *                                 (removeObject), or picked up (a pickup taken)
 *      { group: 'Guard patrol', state: 'down' | 'seen' | 'alerted' | 'asleep' | 'dead' | 'fled' | 'joined' | 'alive', count? }   a group of the 👥 Groups
 *                                 library, by its name (ai/groups.js; placed: library/models/agentGroup.json):
 *                                 that many of its members (none given: all) in that status
 *                                 (down: dead or out of action; seen: the old word for alerted)
 *      { agent: 'Gate guard', state: 'dead' | 'down' | 'asleep' | 'alive' | 'alerted' | 'fled' | 'joined' }   a character
 *                                 of the world, by his name, label or unit (exact, else part of it;
 *                                 agentState): he is dead (any of them), down (wounded, knocked out
 *                                 or thrown), asleep, alive, alerted (he has seen
 *                                 you: alerted, investigating or attacking), fled, or on your side
 *                                 (joined, blue). Read from the world now, not counted as events.
 *                                 The statuses are defined once in story/agentStatus.js (statusOf/
 *                                 countStatuses/AGENT_STATES), which the rig also reads
 *      { met: 'Gate guard' }      you have talked to that character (a talk with him ended, by his
 *                                 name or unit, part of it: run.met, kept on the run and its path)
 *      (a world of places, WP-FALKLANDS2: the group, agent and object conditions count every zone's world as it was last
 *      seen, the one you are in now as it is: story/zoneMemory.js; `zone: '<zone key>'` on one of them reads that zone's
 *      only: { group: 'Raiders', state: 'down', zone: 'coast' })
 *      { all: [ … ] } / { any: [ … ] } / { not: { … } }
 *      {} (or none): at once
 *    `set`: { flags: { spared: true }, add: { kills: 1 } } when taken; `action`: { load: scene key,
 *    place?, message?, riot?, drawbridge? } what the game does (main.js: the next scene loaded, a message shown;
 *    riot: { size, at? } a riot breaks out in the city, src/world/life/riot.js; drawbridge: 'up' | 'down' |
 *    'toggle', the castle's, sim/castleCourt.js; feast: 'start' | 'stop', the king's feast, sim/feast.js;
 *    spawnObject: an object of the 📦 Objects library (its id or name) put into the running world, at
 *    [x, y, z] | [x, z] | 'player', rot (degrees), tag?; removeObject: those of an id, name or tag taken
 *    out: story/objectActions.js; agent + attitude ('join' | 'pass' | 'alarm' | 'attack'): the character
 *    named (by his name, label or unit) takes that attitude (dialogue.js applyAttitude, on each living
 *    one so named; the world's events it makes are news like the dialogue's); train: { place: 'camp' | 'school' | 'master', at?, r?, disciplines?,
 *    nodes?, who?, master? } training there, his tree's nodes learnt while he stays: ai/training.js,
 *    each a 'skillLearnt' event); relation: { a, b, is: 'allied' | 'neutral' | 'hostile' } (or a list) two factions of
 *    src/files/rules/factions.json (nations, the armies' sides) set so from then on: ai/factions.js setRelation); zone: the
 *    zone whose world the rest of the action is done in (its message shown at once; while you are elsewhere it waits
 *    for that zone, or is done in its world when it runs near: story/runner.js, story/zoneMemory.js; WP-FALKLANDS2).
 * A run: where the player is (one node), the flags and counters, the events counted since he came
 * to the node, the path (each edge taken, when). feed(run, events, ctx) takes the edges whose
 * conditions hold (the first that does, in order), as many in a row as hold.
 * Conversations (story.conversations, story/dialogue.js): their replies come in as world events
 * ('said': the reply, its effects; 'talkEnded': the line it ended at), kept on the run (said,
 * talked, items) and their effects in its path, so a replay sets the same flags.
 */
export const NODE_KINDS = { start: 'Start', scene: 'Scene', moment: 'Moment', talk: 'Talk', movie: 'Movie', ending: 'Ending' };
// (an agent's statuses, defined once: dead, down, asleep, alerted, fled, joined, alive: story/agentStatus.js)
export { AGENT_STATES, statusOf, countStatuses } from './agentStatus.js';
import { countStatuses } from './agentStatus.js';
/**
 * The films a movie node can play (their scenario keys: a scene that is a film, played by the intro's
 * player, cinema/filmPlayer.js), with what to call them. A movie node names one (`film`) or a
 * sequence of the 🎬 Movie of the place he is in (`sequence`: its name, cinema/timeline.js).
 */
export const MOVIES = {
  intro: 'The intro: a passage on a frigate, wrecked on Wreck Point',
  officeMovie: 'The office raid',
  spellHall: 'The spell hall',
};
/** A movie node's movie, made sound: { film } or { sequence }, and skip (false: it cannot be skipped). */
export function movieOf(n) {
  const seq = typeof n?.sequence === 'string' || typeof n?.sequence === 'number' ? n.sequence : null;
  const film = typeof n?.film === 'string' && n.film ? n.film : null;
  return seq != null && !film ? { film: null, sequence: seq, skip: n?.skip !== false } : { film: film ?? 'intro', sequence: null, skip: n?.skip !== false };
}
/** A story's nodes made sound as they are read back (a file, the browser's store): a movie node's fields. */
export function normalizeNodes(s) {
  for (const n of s?.nodes ?? []) {
    if (n?.kind !== 'movie') continue;
    const m = movieOf(n);
    delete n.film, delete n.sequence, delete n.skip;
    if (m.sequence != null) n.sequence = m.sequence;
    else n.film = m.film;
    if (!m.skip) n.skip = false;
  }
  return s;
}
/** The world's events a story can wait for (w.events types), with what to call them. */
export const EVENTS = {
  enemyDown: 'an agent killed', dogFound: 'found by a dog', trailFound: 'a trail found', boarded: 'got into a vehicle', crash: 'a crash', ejected: 'thrown from a vehicle',
  swept: 'swept away by water', doorOpen: 'a door opened', explosion: 'an explosion', lightSeen: 'seen by his light', shout: 'spotted by the enemy',
  drawbridge: 'the drawbridge raised or let down', feast: 'the king\'s feast begun or ended', jesterAct: 'the jester starts an act', fireBreath: 'the jester breathes fire', dragonDown: 'the dragon killed', phoenixFree: 'the phoenix freed', gateBroken: 'a gate smashed', weaponDone: 'a weapon forged', placeReached: 'a place reached', sceneDone: 'the scene finished',
  said: 'a reply chosen in a conversation', talkEnded: 'a conversation ended', injured: 'someone hurt (his injuries by body part)', killed: 'someone killed (by his injuries)',
  // training at a place (ai/training.js: the action { train: { place, nodes?, … } })
  skillLearnt: 'a skill learnt (match: node, discipline, who)', trainingDone: 'training at a place done',
  // the city's police and riots (src/world/life/police.js, src/world/life/riot.js)
  riotStarted: 'a riot broke out', riotDispersed: 'the riot dispersed', policeLine: 'the riot police formed a line', arrest: 'someone arrested (suspect: player, you)',
  burglary: 'a flat broken into', callPolice: 'the police called', shopLooted: 'a shop looted', shopSmashed: 'a shop window smashed', tearGas: 'tear gas thrown',
};

let seq = 1;
const nid = (p) => `${p}${Date.now().toString(36)}${(seq++).toString(36)}`;

export function newStory(name = 'A story') {
  const s = { id: nid('st'), name, nodes: [], edges: [], conversations: [] };
  addNode(s, { kind: 'start', label: 'Start', x: 80, y: 200 });
  return s;
}
export function addNode(s, o = {}) {
  const n = { id: nid('n'), kind: o.kind ?? 'scene', label: o.label ?? NODE_KINDS[o.kind ?? 'scene'], x: o.x ?? 100, y: o.y ?? 100, ...(o.scene ? { scene: o.scene } : {}), ...(o.place ? { place: o.place } : {}), ...(o.text ? { text: o.text } : {}), ...(o.with ? { with: o.with } : {}), ...(o.conversation ? { conversation: o.conversation } : {}), ...(o.film ? { film: o.film } : {}), ...(o.sequence != null ? { sequence: o.sequence } : {}), ...(o.skip === false ? { skip: false } : {}) };
  if (n.kind === 'movie') normalizeNodes({ nodes: [n] });
  s.nodes.push(n);
  return n;
}
export function addEdge(s, from, to, o = {}) {
  const e = { id: nid('e'), from, to, label: o.label ?? '', when: o.when ?? {}, ...(o.set ? { set: o.set } : {}), ...(o.action ? { action: o.action } : {}) };
  s.edges.push(e);
  return e;
}
export function removeNode(s, id) {
  s.nodes = s.nodes.filter((n) => n.id !== id);
  s.edges = s.edges.filter((e) => e.from !== id && e.to !== id);
}
export const removeEdge = (s, id) => (s.edges = s.edges.filter((e) => e.id !== id));
export const nodeOf = (s, id) => s.nodes.find((n) => n.id === id) ?? null;
export const outOf = (s, id) => s.edges.filter((e) => e.from === id);

/** A playthrough from the start (or a node). */
export function newRun(s, at = null) {
  const start = at ?? s.nodes.find((n) => n.kind === 'start')?.id ?? s.nodes[0]?.id ?? null;
  return { story: s.id, at: start, flags: {}, counters: {}, counts: {}, since: 0, t: 0, path: [], said: {}, talked: {}, met: {}, items: [], watched: {}, done: nodeOf(s, start)?.kind === 'ending' };
}

/** Does a world event match an edge's event condition? */
function matches(ev, c) {
  if (ev.type !== c.event) return false;
  for (const [k, v] of Object.entries(c.match ?? {})) if (ev[k] !== v && !(typeof ev[k] === 'string' && typeof v === 'string' && ev[k].toLowerCase().includes(v.toLowerCase()))) return false;
  return true;
}
const key = (c) => JSON.stringify([c.event, c.match ?? {}]);

/** Is condition c met for the run now (ctx: { place: the place he is in })? */
export function holds(c, run, ctx = {}) {
  if (!c || !Object.keys(c).length) return true;
  if (c.all) return c.all.every((q) => holds(q, run, ctx));
  if (c.any) return c.any.some((q) => holds(q, run, ctx));
  if (c.not) return !holds(c.not, run, ctx);
  if (c.event) return (run.counts[key(c)] ?? 0) >= (c.count ?? 1);
  if (c.reach) return ctx.place === c.reach || (run.counts[key({ event: 'placeReached', match: { place: c.reach } })] ?? 0) > 0;
  if (c.time != null) return run.since >= c.time;
  if (c.flag) return (run.flags[c.flag] ?? false) === (c.is ?? true);
  if (c.counter) return (run.counters[c.counter] ?? 0) >= (c.atLeast ?? 1);
  if (c.said) return !!run.said?.[c.said];
  if (c.talked) return !!run.talked && c.talked in run.talked && (c.ended == null || run.talked[c.talked] === c.ended);
  if (c.item) return (run.items ?? []).includes(c.item);
  if (c.object) {
    const g = ctx.object?.(c.object, c.zone);
    if (!g) return false;
    const st = c.state ?? 'present';
    if (st === 'picked up' || st === 'picked') return (g.picked ?? 0) > 0;
    if (st === 'removed') return (g.removed ?? 0) > 0;
    if (st === 'burning') return g.placed > 0 && g.burning > 0;
    if (st === 'destroyed') return g.placed > 0 && g.left < 0.5;
    return (g.placed > 0 && g.voxels > 0) || (g.pickups ?? 0) > (g.picked ?? 0);
  }
  if (c.group) {
    const g = ctx.group?.(c.group, c.zone);
    if (!g || !g.members) return false;
    const n = Math.min(g.members, c.count ?? g.members);
    // (the statuses, one list: story/agentStatus.js; their old words kept: down = dead or out of action, seen = alerted)
    const st = c.state ?? 'down';
    const have = st === 'down' ? g.down : st === 'seen' ? g.seen : st === 'dead' ? g.dead : st === 'alerted' ? g.alerted : st === 'asleep' ? g.asleep : st === 'fled' ? g.fled : st === 'joined' ? g.joined : st === 'alive' ? g.alive : g.down;
    return (have ?? 0) >= n;
  }
  if (c.agent) {
    const g = ctx.agent?.(c.agent, c.zone);
    if (!g || !g.found) return false;
    // (the statuses, one list: story/agentStatus.js)
    const st = c.state ?? 'dead';
    const have = st === 'alive' ? g.alive : st === 'down' ? g.down : st === 'asleep' ? g.asleep : st === 'alerted' ? g.alerted : st === 'fled' ? g.fled : st === 'joined' ? g.joined : g.dead;
    return (have ?? 0) > 0;
  }
  if (c.met) return metAny(run?.met, c.met);
  return false;
}

/** Have we talked to someone whose name or unit contains name (met: { name: true })? */
export function metAny(met, name) {
  const v = String(name ?? '').trim().toLowerCase();
  if (!v) return false;
  return Object.keys(met ?? {}).some((k) => k === v || k.includes(v));
}

/** The event conditions an edge waits on (to count the events that match them). */
function eventConds(c, out = []) {
  if (!c) return out;
  if (c.event) out.push(c);
  if (c.reach) out.push({ event: 'placeReached', match: { place: c.reach } });
  for (const q of c.all ?? c.any ?? []) eventConds(q, out);
  if (c.not) eventConds(c.not, out);
  return out;
}

/**
 * The run fed the world's new events and dt of play: counts what its node's edges wait on, takes
 * the edges whose conditions hold. Returns the edges taken (in order: their actions are the game's).
 */
export function feed(s, run, events = [], dt = 0, ctx = {}) {
  if (!run.at || run.done) return [];
  run.t += dt;
  run.since += dt;
  // (a conversation's replies and ends: kept on the run, their effects applied: story/dialogue.js)
  for (const ev of events) {
    if (ev.type === 'said') {
      const p = { said: ev.choice, conv: ev.conv, from: run.at, t: +run.t.toFixed(2), ...(ev.set ? { set: ev.set } : {}), ...(ev.give ? { give: ev.give } : {}) };
      heard(run, p);
      run.path.push(p);
    } else if (ev.type === 'talkEnded') {
      (run.talked ??= {})[ev.conv] = ev.ended ?? null;
      const p = { talkEnded: ev.conv, name: ev.name ?? null, unit: ev.unit ?? null, ended: ev.ended ?? null, t: +run.t.toFixed(2) };
      talkedTo(run, p);
      run.path.push(p);
    }
  }
  const taken = [];
  for (let guard = 0; guard < 16; guard++) {
    // (a movie playing: the story waits till it ends or is skipped, watched())
    if (waiting(s, run)) break;
    const E = outOf(s, run.at);
    // (count what this node's edges wait for)
    if (guard === 0)
      for (const ev of events)
        for (const e of E)
          for (const c of eventConds(e.when))
            if (matches(ev, c)) run.counts[key(c)] = (run.counts[key(c)] ?? 0) + 1;
    const e = E.find((q) => holds(q.when, run, ctx));
    if (!e) break;
    take(s, run, e);
    taken.push(e);
    if (run.done) break;
  }
  return taken;
}

/** Is the run held at a movie node not yet watched? (its edges wait till it ends: watched) */
export function waiting(s, run) {
  return !!run.at && nodeOf(s, run.at)?.kind === 'movie' && !run.watched?.[run.at];
}

/**
 * The movie of the node the run is at ended (how: 'ended' | 'skipped' | 'missing': it could not be
 * played): kept in the path, the time in the node counted from now. → false when it is not at a movie.
 */
export function watched(s, run, how = 'ended') {
  if (!run.at || nodeOf(s, run.at)?.kind !== 'movie') return false;
  (run.watched ??= {})[run.at] = how;
  run.path.push({ movie: run.at, how, t: +run.t.toFixed(2) });
  run.counts = {};
  run.since = 0;
  return true;
}

/** A talk ended (a path entry): who it was with kept in run.met (his name and unit, no case). */
function talkedTo(run, p) {
  run.met ??= {};
  for (const v of [p.name, p.unit]) {
    const k = String(v ?? '').trim().toLowerCase();
    if (k && k !== 'agent' && k !== '*') run.met[k] = true;
  }
}

/** A reply said (a path entry): kept, its effects into the run. */
function heard(run, p) {
  (run.said ??= {})[p.said] = true;
  for (const [k, v] of Object.entries(p.set?.flags ?? {})) run.flags[k] = v;
  for (const [k, v] of Object.entries(p.set?.add ?? {})) run.counters[k] = (run.counters[k] ?? 0) + v;
  if (p.give && !(run.items ??= []).includes(p.give)) run.items.push(p.give);
}

/** Take edge e: its sets, on to its node (the counts start again there). */
export function take(s, run, e) {
  for (const [k, v] of Object.entries(e.set?.flags ?? {})) run.flags[k] = v;
  for (const [k, v] of Object.entries(e.set?.add ?? {})) run.counters[k] = (run.counters[k] ?? 0) + v;
  run.path.push({ edge: e.id, from: e.from, to: e.to, t: +run.t.toFixed(2) });
  run.at = e.to;
  if (run.watched) delete run.watched[e.to]; // (a movie come to again is played again)
  run.counts = {};
  run.since = 0;
  run.done = nodeOf(s, e.to)?.kind === 'ending';
}

/** A playthrough again, edge by edge (as it was taken): where it ends, the flags it set. */
export function replay(s, path) {
  const run = newRun(s, path[0]?.from ?? null);
  for (const p of path) {
    // (a reply in a conversation: its effects again)
    if (p.said) {
      if (p.from !== run.at) break;
      heard(run, p);
      continue;
    }
    // (a movie watched there)
    if (p.movie) {
      if (p.movie !== run.at) break;
      (run.watched ??= {})[p.movie] = p.how ?? 'ended';
      continue;
    }
    // (a talk ended: who we talked to)
    if (p.talkEnded) {
      (run.talked ??= {})[p.talkEnded] = p.ended ?? null;
      talkedTo(run, p);
      continue;
    }
    const e = s.edges.find((q) => q.id === p.edge);
    if (!e || e.from !== run.at) break;
    run.t = p.t;
    take(s, run, e);
  }
  return run;
}

/** Every path from the start to an ending (the storylines), as node id lists (no loops). */
export function storylines(s, max = 64) {
  const start = s.nodes.find((n) => n.kind === 'start')?.id;
  const out = [];
  const walk = (at, seen) => {
    if (out.length >= max) return;
    if (nodeOf(s, at)?.kind === 'ending') return out.push([...seen, at]);
    const E = outOf(s, at).filter((e) => !seen.includes(e.to));
    if (!E.length) return out.push([...seen, at]);
    for (const e of E) walk(e.to, [...seen, at]);
  };
  if (start) walk(start, []);
  return out;
}

/**
 * A group's state in a world, by its name (the Story's group condition): its members there (the men,
 * dogs and animals that carry the group's name: library/models/agentGroup.json), and how many are in each status
 * (story/agentStatus.js countStatuses: dead, down, asleep, alerted, fled, joined, alive). The old keys
 * are kept: down = dead or out of action now (it was dead alone before the statuses were one list;
 * a story that waited for a whole group down still waits for dead men too), seen = alerted.
 */
export function groupState(w, name) {
  const key = String(name ?? '').trim().toLowerCase();
  const M = [...(w?.enemies ?? []), ...(w?.dogs ?? []), ...(w?.animals ?? [])].filter((m) => typeof m.group === 'string' && m.group.toLowerCase() === key);
  const c = countStatuses(M, w?.time ?? 0);
  return { members: M.length, dead: c.dead, down: c.dead + c.down, asleep: c.asleep, alerted: c.alerted, seen: c.alerted, fled: c.fled, joined: c.joined, alive: c.alive };
}

/**
 * The characters of a world a name picks (the Story's agent condition and action): the men, dogs and
 * animals whose name, label or unit is it, else those whose name, label or unit contains it (no case).
 */
export function agentsNamed(w, name) {
  const key = String(name ?? '').trim().toLowerCase();
  if (!key) return [];
  const all = [...(w?.enemies ?? []), ...(w?.dogs ?? []), ...(w?.animals ?? [])];
  const F = ['name', 'label', 'unit'];
  const exact = all.filter((m) => F.some((k) => typeof m[k] === 'string' && m[k].toLowerCase() === key));
  return exact.length ? exact : all.filter((m) => F.some((k) => typeof m[k] === 'string' && m[k].toLowerCase().includes(key)));
}

/**
 * A character's state in a world, by his name, label or unit (the Story's agent condition):
 * { found, alive, dead, down, asleep, alerted, fled, joined } (agentsNamed; the statuses are
 * story/agentStatus.js's: down: wounded, knocked out till now (knockedUntil), thrown or crawling
 * hurt; asleep: anim 'sleep' (a man), asleep (a dog or animal), cur.kind 'sleep' (a resident);
 * alerted: he has seen you (alerted, frightened, investigating or attacking; not asleep); fled:
 * fleeing, retreating, or well away from home; joined: on your side, blue). now: the world's time
 * (for knockedUntil; w.time when none is given).
 */
export function agentState(w, name, now = w?.time ?? 0) {
  const M = agentsNamed(w, name);
  const c = countStatuses(M, now);
  return { found: M.length, alive: c.alive, dead: c.dead, down: c.down, asleep: c.asleep, alerted: c.alerted, fled: c.fled, joined: c.joined };
}

/**
 * An object's state in a world, by its name (the Story's object condition): the 📦 Objects placed there
 * (imported objects whose name, or their library entry's, is it), their voxels now, those alight, what
 * is left of them (of the most seen), and those taken out (removed); and the world's pickups (a key, an
 * extinguisher, a hose reel) whose id, type, key or label is it, and how many are taken (picked up).
 * → { placed, voxels, burning, left (0..1), removed, pickups, picked }. The solids are measured at most
 * every 0.4 s a world and name (it walks them); the pickups are read now.
 */
const OBJ_SEEN = new WeakMap();
export function objectState(w, name, entryName = () => null) {
  const key = String(name ?? '').trim().toLowerCase();
  let memo = OBJ_SEEN.get(w);
  if (!memo) OBJ_SEEN.set(w, (memo = { most: new Map(), at: new Map() }));
  const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const last = memo.at.get(key);
  let s = last && now - last.t < 400 ? last.s : null;
  if (!s) {
    const own = new Set();
    let removed = 0;
    (w?.objectTree ?? []).forEach((e, k) => {
      const r = e?.rec;
      if (r?.type !== 'imported') return;
      const n = String(r.params?.name || entryName(r.params?.id) || '').toLowerCase();
      if (n !== key) return;
      if (e.removed) removed++;
      else own.add(k);
    });
    let voxels = 0, burning = 0;
    if (own.size && w.solids && w.owner)
      for (let q = 0; q < (w.solidCount ?? w.solids.length); q++) {
        const i = w.solids[q];
        if (!own.has(w.owner[i])) continue;
        voxels++;
        if ((w.flame?.[i] ?? 0) > 0.05) burning++;
      }
    const most = Math.max(voxels, memo.most.get(key) ?? 0);
    memo.most.set(key, most);
    s = { placed: own.size, voxels, burning, left: most ? voxels / most : 0, removed };
    memo.at.set(key, { t: now, s });
  }
  // (the pickups: a key, an extinguisher, a hose reel: world.pickups, taken when picked up)
  let pickups = 0, picked = 0;
  for (const pk of w?.pickups ?? []) {
    const F = [pk.id, pk.type, pk.key].map((v) => String(v ?? '').toLowerCase());
    const label = String(pk.label ?? '').toLowerCase();
    if (!key || (F.includes(key) || (label && label.includes(key)))) {
      pickups++;
      if (pk.taken) picked++;
    }
  }
  return { ...s, pickups, picked };
}

/* ---------------- kept in the browser: the stories, the playthroughs ---------------- */
const KEY = 'fireSim.stories';
export function loadStories(storage = globalThis.localStorage) {
  try {
    const L = JSON.parse(storage?.getItem(KEY) ?? '[]');
    return Array.isArray(L) ? L.map(normalizeNodes) : [];
  } catch {
    return [];
  }
}
export function saveStories(list, storage = globalThis.localStorage) {
  try {
    storage?.setItem(KEY, JSON.stringify(list));
    return true;
  } catch {
    return false;
  }
}
