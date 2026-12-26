/**
 * The assistant's script tools (PLAN3 FT; editor/assistantTools.js's table, its "scripts" part): every script the
 * engine plays, its steps and the events it waits on or fires, created, read, changed, deleted and played through
 * the same tools, each edit previewed and applied as one undo step as the other tools are (assistantApi.js mixes
 * these in).
 *
 * The scripts (kind):
 *  - film:         a sequence's script of the place's movie (cinema/filmScript.js: beats, their cues, the cues'
 *                  actions; place.movie.sequences[k].script), by the sequence's name (or number);
 *  - sceneFilm:    the scene's own film of places (scene.film: the intro's, the office raid's; the same model);
 *  - story:        a storyline of the 📖 Story library (story/story.js: nodes, and the edges between them that
 *                  wait on a condition and do an action), by its id or name;
 *  - conversation: a conversation of a storyline (story/dialogue.js: lines, their replies), "storyId/convId" or its
 *                  id or name.
 * Their steps (step): beat, cue, action (film); node (story); line, reply (conversation).
 * Their events (event): a beat's end (until), a cue's trigger (at: a time or a condition), the marks the film sets
 * on world events (script.marks); a story's edges (from, to, when: the trigger, set and action: what it does); a
 * reply's condition and effects. What they fire: the film's marks, flags, sounds; the story's actions and node
 * texts; the replies' said/talkEnded events (listScriptEvents lists both).
 * Played (playScript, getScriptState, fireEvent, chooseReply): a film's script on the place's world from a beat
 * (the movie's cameras when it has clips), the scene's film from a beat (the intro player when the scene is a film),
 * a story from a node (story/runner.js, in Play), a conversation open in its story.
 *
 * The film scripts are the scene's (one undo step as any scene edit, the world not rebuilt); the stories and their
 * conversations the Story library's (an undo entry of their own).
 */
import { EVENTS, NODE_KINDS, MOVIES } from '../story/story.js';
import { playsFilm } from '../cinema/filmKinds.js';

const clone = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));
const nextFrame = () => new Promise((r) => (globalThis.requestAnimationFrame ? requestAnimationFrame(() => r()) : setTimeout(r, 0)));

export const SCRIPT_KINDS = ['film', 'sceneFilm', 'story', 'conversation'];
export const STEP_KINDS = ['beat', 'cue', 'action', 'node', 'line', 'reply'];
export const SCRIPT_EVENT_KINDS = ['beatEnd', 'cueTrigger', 'mark', 'edge', 'reply'];
/** Which steps and events each kind of script has. */
const STEPS_OF = { film: ['beat', 'cue', 'action'], sceneFilm: ['beat', 'cue', 'action'], story: ['node'], conversation: ['line', 'reply'] };
const EVENTS_OF = { film: ['beatEnd', 'cueTrigger', 'mark'], sceneFilm: ['beatEnd', 'cueTrigger', 'mark'], story: ['edge'], conversation: ['reply'] };

/** The library a script tool changes: the stories' (a story, a conversation) or the scene (a film). */
export const scriptLibrary = (a) => (a?.kind === 'story' || a?.kind === 'conversation' ? 'stories' : null);
export const SCRIPT_EDITS = ['createScript', 'updateScript', 'deleteScript', 'addScriptStep', 'updateScriptStep', 'deleteScriptStep', 'moveScriptStep', 'setScriptEvent', 'deleteScriptEvent'];

/* ------------------------------------------------------------------ checks */

/** The story's condition keys (story/story.js holds) and the film's (filmScript.js holdsCond). */
const STORY_WHEN = new Set(['event', 'match', 'count', 'reach', 'time', 'flag', 'is', 'counter', 'atLeast', 'said', 'talked', 'ended', 'item', 'object', 'state', 'group', 'agent', 'met', 'all', 'any', 'not']);
const FILM_COND = new Set(['after', 'wait', 'saw', 'event', 'match', 'count', 'flag', 'is', 'arrived', 'time', 'all', 'any', 'not']);
/** World events a story can wait on beyond EVENTS (objectActions.js, dialogue.js). */
const MORE_EVENTS = ['objectSpawned', 'objectRemoved', 'objectMissing', 'joined'];
const STORY_ACTION = new Set(['message', 'load', 'place', 'riot', 'drawbridge', 'feast', 'spawnObject', 'at', 'rot', 'tag', 'scale', 'removeObject', 'agent', 'attitude', 'followCam', 'train', 'relation', 'earthquake', 'tsunami', 'tornado', 'dustDevil', 'meteor', 'meteorShower', 'comet']);
const REPLY_FIELDS = ['text', 'to', 'when', 'set', 'attitude', 'give', 'tell', 'crew'];
const REPLY_WHEN = new Set(['flag', 'is', 'counter', 'atLeast', 'item', 'said', 'met', 'talked', 'all', 'any', 'not']);
/** World events drawn where they happen (fireEvent gives them a pos). */
const POSITIONED = new Set(['explosion', 'shout', 'lightSeen', 'doorOpen', 'crash', 'gateBroken', 'fireBreath', 'injured', 'killed']);

export function checkCond(c, keys, path, out = []) {
  if (c == null || typeof c === 'number') return out;
  if (typeof c !== 'object' || Array.isArray(c)) return out.push(`${path}: a condition is an object (or a number: seconds)`), out;
  if (typeof c.hook === 'string') return out; // (the film's code: its own arguments)
  for (const k of Object.keys(c)) if (!keys.has(k)) out.push(`${path}.${k}: not a condition (${[...keys].join(', ')})`);
  for (const k of ['all', 'any']) if (c[k] !== undefined) (Array.isArray(c[k]) ? c[k].forEach((x, i) => checkCond(x, keys, `${path}.${k}[${i}]`, out)) : out.push(`${path}.${k}: a list`));
  if (c.not !== undefined) checkCond(c.not, keys, `${path}.not`, out);
  return out;
}
function storyEventOk(c, path, out) {
  if (!c || typeof c !== 'object') return out;
  if (typeof c.event === 'string' && !(c.event in EVENTS) && !MORE_EVENTS.includes(c.event)) out.push(`${path}.event: not an event (${[...Object.keys(EVENTS), ...MORE_EVENTS].join(', ')})`);
  for (const k of ['all', 'any']) if (Array.isArray(c[k])) c[k].forEach((x, i) => storyEventOk(x, `${path}.${k}[${i}]`, out));
  if (c.not) storyEventOk(c.not, `${path}.not`, out);
  return out;
}
const fail = (out) => {
  if (out.length) throw new Error(out.join('; '));
};

/* ------------------------------------------------------------------ finding a script */

/** The place (zone or the scene) of a scene, and its movie (migrated in place: a copy, or the live scene in an edit). */
async function placeMovie(scene) {
  const { migrateMovie } = await import('../cinema/timeline.js');
  const place = scene.zones ? scene.zones[scene.zone] ?? scene : scene;
  place.movie = migrateMovie(place.movie);
  return { place, movie: place.movie };
}
function seqIndex(api, movie, id) {
  const S = movie.sequences;
  if (id === undefined || id === null || id === '') return Math.min(Math.max(0, api.ed.cinema?.seqIndex ?? movie.active ?? 0), S.length - 1);
  const n = typeof id === 'number' ? id : /^\d+$/.test(String(id)) ? +id : -1;
  const k = n >= 0 && S[n] ? n : S.findIndex((s) => s.name === String(id));
  if (k < 0) throw new Error(`No sequence "${id}" in the place’s movie (listScripts lists them: ${S.map((s) => s.name).join(', ')}).`);
  return k;
}
/** A film script of a scene: { script, name, host, drop() }; make: one made where there is none. */
async function filmIn(api, scene, a, make = false) {
  const { normalizeScript, newScript } = await import('../cinema/filmScript.js');
  if (a.kind === 'sceneFilm') {
    const place = scene.zones ? scene.zones[scene.zone] ?? scene : scene;
    const host = scene.film ? scene : place.film ? place : null;
    if (!host && !make) throw new Error('The scene has no film of its own (createScript { kind: "sceneFilm" } makes one).');
    const H = host ?? scene;
    H.film = normalizeScript(H.film ?? newScript());
    return { script: H.film, name: 'the scene’s film', id: 'scene', drop: () => delete H.film };
  }
  const { movie } = await placeMovie(scene);
  const k = seqIndex(api, movie, a.id);
  const seq = movie.sequences[k];
  if (!seq.script && !make) throw new Error(`The sequence "${seq.name}" has no script yet (createScript, or addScriptStep { step: "beat" } makes one).`);
  seq.script = normalizeScript(seq.script ?? newScript());
  return { script: seq.script, name: `the film script of “${seq.name}”`, id: seq.name, seq, movie, k, drop: () => delete seq.script };
}
function storyIn(lib, id) {
  if (!id && lib.length === 1) return lib[0];
  const S = lib.find((s) => s.id === id) ?? lib.find((s) => s.name === id);
  if (!S) throw new Error(`No story "${id}" (listScripts lists them: ${lib.map((s) => `${s.id} “${s.name}”`).join(', ') || 'none yet'}).`);
  S.conversations ??= [];
  return S;
}
function convIn(lib, id, story) {
  const [sid, cid] = String(id ?? '').includes('/') ? String(id).split('/') : [story ?? null, id];
  const stories = sid ? [storyIn(lib, sid)] : lib;
  for (const S of stories) {
    const c = (S.conversations ?? []).find((q) => q.id === cid) ?? (S.conversations ?? []).find((q) => q.name === cid);
    if (c) return { S, c };
  }
  throw new Error(`No conversation "${id}" (listScripts lists them as story/conversation).`);
}

/* ------------------------------------------------------------------ steps by reference */

const idx = (list, ref, what, by = ['id']) => {
  if (ref === undefined || ref === null) throw new Error(`Which ${what}? Give its id (or number).`);
  if (typeof ref === 'number') {
    if (!list[ref]) throw new Error(`No ${what} ${ref} (there are ${list.length}).`);
    return ref;
  }
  for (const k of by) {
    const i = list.findIndex((x) => x?.[k] === ref);
    if (i >= 0) return i;
  }
  if (/^\d+$/.test(String(ref)) && list[+ref]) return +ref;
  throw new Error(`No ${what} "${ref}" (getScript lists them).`);
};
const beatI = (sc, r) => idx(sc.beats, r, 'beat', ['id', 'title']);
const cueI = (B, r) => idx(B.cues, r, `cue of beat “${B.title ?? B.id}”`, ['id', 'label']);
const nodeI = (S, r) => idx(S.nodes, r, 'node', ['id', 'label']);
const lineI = (c, r) => idx(c.nodes, r, 'line', ['id']);
function replyAt(c, r) {
  for (const L of c.nodes) {
    const i = L.replies.findIndex((q) => q.id === r);
    if (i >= 0) return { L, i, R: L.replies[i] };
  }
  throw new Error(`No reply "${r}" (getScript lists them).`);
}

/** The action list a step ref points into (a cue's do, or a nested wait/later's). */
const actionsOf = (cue) => (cue.do = Array.isArray(cue.do) ? cue.do : []);

async function checkActions(list, path, out = []) {
  const { ACTION_KINDS } = await import('../cinema/filmScript.js');
  for (const [i, x] of (list ?? []).entries()) {
    if (!x || typeof x !== 'object' || !ACTION_KINDS.includes(x.act)) out.push(`${path}[${i}].act: one of ${ACTION_KINDS.join(', ')}`);
    else {
      if (x.act === 'wait') checkCond(x.until, FILM_COND, `${path}[${i}].until`, out);
      if (Array.isArray(x.do)) await checkActions(x.do, `${path}[${i}].do`, out);
    }
  }
  return out;
}
function checkStoryAction(a, path) {
  const out = [];
  if (a == null) return out;
  if (typeof a !== 'object') return [`${path}: an object`];
  for (const k of Object.keys(a)) if (!STORY_ACTION.has(k)) out.push(`${path}.${k}: not an action (${[...STORY_ACTION].join(', ')})`);
  return out;
}
const FILM_BEAT_FIELDS = ['title', 'dur', 'place', 'fadeIn', 'fadeOut', 'blackIn', 'black', 'weather', 'look', 'holdPlace', 'enter', 'until'];
const NODE_FIELDS = ['kind', 'label', 'text', 'scene', 'place', 'with', 'conversation', 'film', 'sequence', 'skip', 'x', 'y'];
/** A movie node's fields checked (story/story.js MOVIES: film one of them; sequence a name; skip a boolean). */
function movieFieldsOk(f, MOVIES) {
  const out = [];
  if (f.film != null && !(f.film in MOVIES)) out.push(`fields.film: one of ${Object.keys(MOVIES).join(', ')}`);
  if (f.sequence != null && typeof f.sequence !== 'string' && typeof f.sequence !== 'number') out.push('fields.sequence: a sequence’s name (or number) in the place’s 🎬 Movie');
  if (f.skip != null && typeof f.skip !== 'boolean') out.push('fields.skip: true or false');
  return out;
}
const LINE_FIELDS = ['who', 'text', 'next'];

/** The steps of a script, flat: [{ step, ref, ... in words }] (getScript). */
async function stepsOf(kind, X) {
  const F = await import('../cinema/filmScript.js');
  const out = [];
  if (kind === 'film' || kind === 'sceneFilm') {
    const { starts } = F.beatTimes(X);
    X.beats.forEach((B, bi) => {
      out.push({ step: 'beat', ref: { beat: B.id }, index: bi, title: B.title, dur: B.dur, start: starts[bi], ...(B.until ? { until: F.condText(B.until) } : {}) });
      B.cues.forEach((c, ci) => {
        out.push({ step: 'cue', ref: { beat: B.id, cue: c.id ?? ci }, index: ci, at: typeof c.at === 'number' ? c.at : F.condText(c.at), ...(c.label ? { label: c.label } : {}), actions: c.do.length });
        c.do.forEach((x, ai) => out.push({ step: 'action', ref: { beat: B.id, cue: c.id ?? ci, action: ai }, index: ai, act: x.act, text: F.actionText(x) }));
      });
    });
  } else if (kind === 'story') {
    X.nodes.forEach((n, i) => out.push({ step: 'node', ref: { node: n.id }, index: i, kind: n.kind, label: n.label, ...(n.text ? { text: n.text } : {}), ...(n.kind === 'movie' ? { film: n.film ?? null, sequence: n.sequence ?? null, skip: n.skip !== false } : {}), next: X.edges.filter((e) => e.from === n.id).map((e) => e.to) }));
  } else {
    X.nodes.forEach((L, i) => {
      out.push({ step: 'line', ref: { line: L.id }, index: i, who: L.who, text: L.text, ...(L.next ? { next: L.next } : {}), ...(X.start === L.id ? { start: true } : {}) });
      L.replies.forEach((r, k) => out.push({ step: 'reply', ref: { line: L.id, reply: r.id }, index: k, text: r.text, to: r.to ?? null }));
    });
  }
  return out;
}

/** The events a script waits on (triggers) and fires (emits). */
async function eventsOfScript(kind, X, S = null) {
  const F = await import('../cinema/filmScript.js');
  const triggers = [], emits = [];
  if (kind === 'film' || kind === 'sceneFilm') {
    X.beats.forEach((B) => {
      emits.push({ mark: `beat:${B.id}`, when: `beat “${B.title}” begins` });
      if (B.until) triggers.push({ event: 'beatEnd', ref: { beat: B.id }, when: clone(B.until), text: `beat “${B.title}” ends early ${F.condText(B.until)}` });
      B.cues.forEach((c, ci) => {
        triggers.push({ event: 'cueTrigger', ref: { beat: B.id, cue: c.id ?? ci }, when: clone(c.at), text: `cue ${c.label ?? c.id ?? ci} ${F.condText(c.at)}` });
        const walk = (list, path) =>
          list.forEach((x, ai) => {
            if (x.act === 'mark') emits.push({ mark: x.kind, ref: { beat: B.id, cue: c.id ?? ci, action: ai }, ...path });
            if (x.act === 'flag') emits.push({ flag: x.name, is: x.is ?? true, ref: { beat: B.id, cue: c.id ?? ci, action: ai } });
            if (x.act === 'sound' || x.act === 'music') emits.push({ mark: `sound:${x.sound ?? x.file}`, ref: { beat: B.id, cue: c.id ?? ci, action: ai } });
            if (x.act === 'effect') emits.push({ mark: `effect:${x.kind ?? 'explosion'}`, ref: { beat: B.id, cue: c.id ?? ci, action: ai } });
            if (x.act === 'wait') triggers.push({ event: 'wait', ref: { beat: B.id, cue: c.id ?? ci, action: ai }, when: clone(x.until), text: `waits ${F.condText(x.until)}` });
            if (Array.isArray(x.do)) walk(x.do, { inside: ai });
          });
        walk(c.do, {});
      });
    });
    (X.marks ?? []).forEach((m, i) => {
      triggers.push({ event: 'mark', ref: { mark: i }, when: { event: m.event, ...(m.match ? { match: clone(m.match) } : {}) }, text: `on ${m.event}` });
      emits.push({ mark: m.mark, ref: { mark: i }, when: `on the world’s ${m.event}` });
    });
    emits.push({ mark: 'end', when: 'the film is over' });
  } else if (kind === 'story') {
    const label = (id) => X.nodes.find((n) => n.id === id)?.label ?? id;
    for (const e of X.edges) {
      triggers.push({ event: 'edge', ref: { edge: e.id }, from: e.from, to: e.to, when: clone(e.when ?? {}), ...(e.label ? { label: e.label } : {}), text: `${label(e.from)} → ${label(e.to)}` });
      if (e.set || e.action) emits.push({ ref: { edge: e.id }, ...(e.set ? { set: clone(e.set) } : {}), ...(e.action ? { action: clone(e.action) } : {}) });
      const n = X.nodes.find((q) => q.id === e.to);
      if (n?.text) emits.push({ ref: { edge: e.id }, says: n.text });
    }
  } else {
    for (const L of X.nodes)
      for (const r of L.replies) {
        if (r.when) triggers.push({ event: 'reply', ref: { reply: r.id }, when: clone(r.when), text: `“${r.text}” offered when …` });
        emits.push({ event: 'said', ref: { reply: r.id }, ...(r.set ? { set: clone(r.set) } : {}), ...(r.attitude ? { attitude: r.attitude } : {}), ...(r.give ? { give: r.give } : {}), ...(r.tell ? { tell: r.tell } : {}) });
      }
    emits.push({ event: 'talkEnded', when: 'the talk ends (a reply leading nowhere, a line with no replies)' });
    void S;
  }
  return { triggers, emits };
}

/* ------------------------------------------------------------------ reads, views */

/** The run played by playScript (a film's own player; the director's; the story runner's; the intro's). */
let RUN = null;

export const scriptMethods = {
  async listScripts() {
    const { loadStories } = await import('../story/story.js');
    const scene = clone(this.ed.ctx.scene);
    const { place, movie } = await placeMovie(scene);
    const films = movie.sequences.map((s, k) => ({ kind: 'film', id: s.name, index: k, active: k === (movie.active ?? 0), clips: s.clips?.length ?? 0, beats: s.script?.beats?.length ?? 0, cues: (s.script?.beats ?? []).reduce((n, B) => n + (B.cues?.length ?? 0), 0), hasScript: !!s.script }));
    const film = scene.film ?? place.film;
    const stories = loadStories(this.o.storage);
    return {
      place: place.name ?? null,
      films,
      ...(film ? { sceneFilm: { kind: 'sceneFilm', id: 'scene', beats: film.beats?.length ?? 0, hooks: film.hooks ?? null } } : {}),
      stories: stories.map((s) => ({ kind: 'story', id: s.id, name: s.name, nodes: s.nodes?.length ?? 0, edges: s.edges?.length ?? 0, conversations: (s.conversations ?? []).map((c) => ({ kind: 'conversation', id: `${s.id}/${c.id}`, name: c.name, with: c.with, lines: c.nodes?.length ?? 0 })) })),
      kinds: { steps: STEPS_OF, events: EVENTS_OF },
    };
  },
  async getScript(a) {
    const X = await this.scriptRead(a);
    return { kind: a.kind, id: X.id, name: X.name, script: X.data, steps: await stepsOf(a.kind, X.data) };
  },
  async listScriptEvents(a) {
    const F = await import('../cinema/filmScript.js');
    const X = await this.scriptRead(a);
    const film = a.kind === 'film' || a.kind === 'sceneFilm';
    return {
      kind: a.kind,
      id: X.id,
      ...(await eventsOfScript(a.kind, X.data)),
      vocabulary: film
        ? { events: SCRIPT_EVENT_KINDS.filter((e) => EVENTS_OF[a.kind].includes(e)), conditions: { ...F.CONDITIONS, saw: 'a mark seen', all: 'all of', any: 'any of', not: 'not' }, worldEvents: Object.keys(EVENTS), actions: F.ACTION_KINDS }
        : a.kind === 'story'
        ? { events: ['edge'], conditions: [...STORY_WHEN], worldEvents: { ...EVENTS, ...Object.fromEntries(MORE_EVENTS.map((k) => [k, k])) }, actions: [...STORY_ACTION], nodeKinds: Object.keys(NODE_KINDS), movies: { ...MOVIES } }
        : { events: ['reply'], conditions: [...REPLY_WHEN], effects: ['set { flags, add }', 'attitude (join, pass, alarm, attack)', 'give (an item)', 'tell'] },
    };
  },
  /** A script's data (a copy): { id, name, data }. */
  async scriptRead(a) {
    if (a.kind === 'story' || a.kind === 'conversation') {
      const { loadStories } = await import('../story/story.js');
      const lib = clone(loadStories(this.o.storage));
      if (a.kind === 'story') {
        const S = storyIn(lib, a.id);
        return { id: S.id, name: S.name, data: S };
      }
      const { S, c } = convIn(lib, a.id, a.story);
      return { id: `${S.id}/${c.id}`, name: c.name, data: c };
    }
    const F = await filmIn(this, clone(this.ed.ctx.scene), a);
    return { id: F.id, name: F.name, data: F.script };
  },

  async playScript(a) {
    const ed = this.ed, C = ed.ctx;
    if (a.stop) return { stopped: this.stopScript() };
    this.stopScript();
    const { ScriptPlayer } = await import('../cinema/scriptPlayer.js');
    if (a.kind === 'film' || a.kind === 'sceneFilm') {
      const X = await filmIn(this, clone(C.scene), a);
      const bi = a.from?.beat !== undefined ? beatI(X.script, a.from.beat) : 0;
      // (the scene a film of places: the intro's player, from that beat)
      const F = globalThis.fire;
      if (a.kind === 'sceneFilm' && F?.playIntro && playsFilm(C.scene)) {
        if (!F.intro) await F.playIntro();
        F.intro?.jump?.(X.script.beats[bi].id, 0);
        RUN = { kind: a.kind, id: X.id, via: 'intro', started: Date.now() };
        return { playing: true, via: 'the scene’s film player', from: X.script.beats[bi].id };
      }
      // (the movie's cameras when the sequence has clips: the director plays it, its script player from that beat)
      const D = ed.cinema?.director;
      if (a.kind === 'film' && X.seq.clips?.length && D && a.camera !== false) {
        await D.playMovie({ sequence: X.seq.name });
        if (bi && D.scriptPlayer) D.scriptPlayer.jump(bi);
        if (bi) D.t = X.script.beats.slice(0, bi).reduce((s, B) => s + B.dur, 0);
        RUN = { kind: a.kind, id: X.id, via: 'director', player: () => D.scriptPlayer, started: Date.now() };
        return { playing: !!D.active, via: 'the movie (its cameras)', from: X.script.beats[bi].id };
      }
      if (ed.mode !== 'play') await ed.setMode('play');
      if (C.state) C.state.running = true;
      const log = [];
      const say = (t) => (t ? (log.push(String(t)), D?.say?.(String(t), true)) : null);
      const P = new ScriptPlayer({ script: X.script, getSim: () => C.sim, say, line: (L) => (L?.text ? say(`${L.name ?? L.who ?? ''}: ${L.text}`) : null), caption: (t) => say(t), weather: C.weather ?? null });
      if (bi) P.jump(bi);
      const run = { kind: a.kind, id: X.id, via: 'own', player: () => P, lines: log, started: Date.now() };
      RUN = run;
      let last = globalThis.performance?.now?.() ?? Date.now();
      const tick = () => {
        if (RUN !== run || P.done) return;
        const now = globalThis.performance?.now?.() ?? Date.now();
        const dt = Math.min(0.1, (now - last) / 1000);
        last = now;
        if (C.state?.running !== false) P.update(dt * (C.state?.timeScale ?? 1));
        run.raf = (globalThis.requestAnimationFrame ?? ((f) => setTimeout(f, 16)))(tick);
      };
      tick();
      return { playing: true, via: 'the place’s world (the script’s own player; the camera free)', from: X.script.beats[bi]?.id ?? null, beats: X.script.beats.length };
    }
    const runner = C.story;
    if (!runner) throw new Error('No story runner (the game page has one: open the editor in the game).');
    const { loadStories, newRun } = await import('../story/story.js');
    const lib = loadStories(this.o.storage);
    if (a.kind === 'story') {
      const S = storyIn(lib, a.id);
      const at = a.from?.node !== undefined ? S.nodes[nodeI(S, a.from.node)].id : null;
      if (ed.mode !== 'play') await ed.setMode('play');
      runner.start(S);
      if (at) (runner.run = newRun(S, at)), runner.mark?.(), runner.frame?.(0);
      RUN = { kind: 'story', id: S.id, via: 'runner', started: Date.now() };
      return { playing: true, story: S.id, at: runner.run?.at ?? null, done: !!runner.run?.done };
    }
    const { S, c } = convIn(lib, a.id, a.story);
    if (ed.mode !== 'play') await ed.setMode('play');
    if (runner.story?.id !== S.id) runner.start(S);
    const conv = clone(c);
    if (a.from?.line !== undefined) conv.start = conv.nodes[lineI(conv, a.from.line)].id;
    const w = C.sim?.world;
    const agent = (w?.enemies ?? []).find((m) => !m.dead && (m.name === c.with || m.filmId === c.with)) ?? { name: c.with && c.with !== '*' ? c.with : 'someone', p: [0, 0, 0], yaw: 0 };
    const t = runner.open({ agent, conv });
    RUN = { kind: 'conversation', id: `${S.id}/${c.id}`, via: 'runner', started: Date.now() };
    return { playing: true, conversation: `${S.id}/${c.id}`, with: agent.name, line: t.line(), replies: t.replies().map((r) => ({ id: r.id, text: r.text })) };
  },
  stopScript() {
    const R = RUN;
    RUN = null;
    if (!R) return null;
    const C = this.ed.ctx;
    if (R.raf) (globalThis.cancelAnimationFrame ?? clearTimeout)(R.raf);
    if (R.via === 'own') R.player()?.finish?.();
    if (R.via === 'director') this.ed.cinema?.director?.stop?.();
    if (R.via === 'intro') globalThis.fire?.intro?.skip?.();
    if (R.via === 'runner') {
      if (R.kind === 'conversation') C.story?.talk?.leave?.();
      else C.story?.stop?.();
    }
    return { kind: R.kind, id: R.id };
  },
  getScriptState() {
    const R = RUN;
    const C = this.ed.ctx;
    const w = C.sim?.world;
    if (!R) return { playing: null, mode: this.ed.mode, worldTime: w?.time ?? null };
    const base = { kind: R.kind, id: R.id, via: R.via, mode: this.ed.mode, seconds: Math.round((Date.now() - R.started) / 100) / 10, worldTime: w?.time ?? null };
    if (R.player) {
      const P = R.player();
      if (!P) return { ...base, done: true };
      return { ...base, t: Math.round(P.t * 100) / 100, beat: P.beat?.id ?? null, beatIndex: P.bi, beatTime: Math.round(P.bt * 100) / 100, done: !!P.done, flags: { ...(P.flags ?? {}) }, marks: (P.log ?? []).slice(-30).map((m) => m.kind ?? m), line: P.lineNow ?? null, caption: P.captionNow ?? null, said: (R.lines ?? []).slice(-12) };
    }
    if (R.via === 'intro') {
      const I = globalThis.fire?.intro;
      return { ...base, done: !I, beat: I?.beat?.id ?? I?.player?.beat?.id ?? null, t: I?.t ?? I?.player?.t ?? null };
    }
    const runner = C.story;
    const run = runner?.run;
    if (R.kind === 'conversation') {
      const t = runner?.talk;
      return { ...base, open: !!t, line: t ? t.line() : null, replies: t ? t.replies().map((r) => ({ id: r.id, text: r.text })) : [], done: !t || !!t.state?.done, said: clone(run?.said ?? {}), flags: clone(run?.flags ?? {}) };
    }
    return { ...base, at: run?.at ?? null, node: run && runner.story ? runner.story.nodes.find((n) => n.id === run.at)?.label ?? null : null, movie: runner?.movie ? { node: runner.movie.node, ...runner.movie.movie } : null, done: !!run?.done, path: clone(run?.path ?? []), flags: clone(run?.flags ?? {}), counters: clone(run?.counters ?? {}) };
  },
  async fireEvent({ type, fields = {} }) {
    const w = this.ed.ctx.sim?.world;
    if (!w) throw new Error('No world running (setMode play first).');
    const { emit } = await import('../sim/events.js');
    // (an event as the world's own carry it: a place (pos) where it has one, for what draws it (an explosion's flash);
    // a notice only: the blast, the kill are not made by it (a film's effect action, the simulation make those))
    const f = clone(fields);
    const at = Array.isArray(f.pos) && f.pos.length === 3 ? f.pos : Array.isArray(f.at) && f.at.length === 3 ? f.at : null;
    const P = at ?? (Array.isArray(w.size) ? [w.size[0] / 2, 1, w.size[2] / 2] : [0, 1, 0]);
    const e = emit(w, { ...f, type, time: w.time ?? 0, ...(at || POSITIONED.has(type) ? { pos: P.map(Number) } : {}), ...(type === 'explosion' ? { energy: f.energy ?? 0, radius: f.radius ?? 0, flash: false } : {}) });
    // (the story fed at once: its edges on this event taken now, not at the next frame)
    const taken = this.ed.ctx.story?.run ? this.ed.ctx.story.frame?.(0) ?? [] : [];
    await nextFrame();
    return { fired: e, storyTook: taken.map((x) => x.id), at: this.ed.ctx.story?.run?.at ?? null, known: type in EVENTS || MORE_EVENTS.includes(type) };
  },
  chooseReply({ reply, leave = false }) {
    const t = this.ed.ctx.story?.talk;
    if (!t) throw new Error('No conversation open (playScript { kind: "conversation" } opens one).');
    const ev = leave ? t.leave() : t.choose(reply);
    return { events: (ev ?? []).map((e) => ({ type: e.type, ...(e.reply ? { reply: e.reply } : {}), ...(e.line ? { line: e.line } : {}) })), done: !!t.state.done, line: t.state.done ? null : t.line(), replies: t.state.done ? [] : t.replies().map((r) => ({ id: r.id, text: r.text })) };
  },
};

/* ------------------------------------------------------------------ edits */

/** The script a tool changes, in its target (the scene's copy or the live one; the stories'): { X (its data), where, name, S? }. */
async function scriptAt(api, a, T, make = false) {
  if (a.kind === 'story') {
    const S = storyIn(T.lib, a.id);
    return { X: S, name: `story “${S.name}”`, S };
  }
  if (a.kind === 'conversation') {
    const { S, c } = convIn(T.lib, a.id, a.story);
    return { X: c, name: `conversation “${c.name}”`, S };
  }
  const F = await filmIn(api, T.scene, a, make);
  return { X: F.script, name: F.name, F };
}
const done = (a, summary, result = {}) => ({ summary, ...(scriptLibrary(a) ? {} : { filmOnly: true }), result });

export const scriptPlans = {
  async createScript(a, T) {
    if (a.kind === 'story') {
      const { newStory, addNode, addEdge } = await import('../story/story.js');
      let S;
      if (a.copyOf) ((S = clone(storyIn(T.lib, a.copyOf))), (S.id = newStory().id), (S.name = a.name ?? `${S.name} (copy)`));
      else {
        S = newStory(a.name ?? 'A story');
        // (an ending to reach, so it is a story from the start: the start's edge waits for nothing yet)
        if (a.ending !== false) addEdge(S, S.nodes[0].id, addNode(S, { kind: 'ending', label: 'The end', x: 380, y: 200 }).id, { label: '' });
      }
      T.lib.push(S);
      return done(a, `A new story “${S.name}” (${S.nodes.length} nodes)`, { id: S.id });
    }
    if (a.kind === 'conversation') {
      const { newConversation } = await import('../story/dialogue.js');
      const S = storyIn(T.lib, a.story ?? (T.lib.length === 1 ? T.lib[0].id : undefined));
      const c = a.copyOf ? { ...clone(convIn(T.lib, a.copyOf).c), id: newConversation().id, name: a.name ?? 'A conversation' } : newConversation(a.name ?? 'A conversation', a.with ?? '*', { text: a.text, ...(a.place ? { place: a.place } : {}), ...(a.anytime ? { anytime: true } : {}) });
      S.conversations.push(c);
      return done(a, `A new conversation “${c.name}” in story “${S.name}”`, { id: `${S.id}/${c.id}` });
    }
    const { newScript } = await import('../cinema/filmScript.js');
    if (a.kind === 'sceneFilm') {
      if (T.scene.film && !a.replace) throw new Error('The scene has a film already (replace: true makes a new one in its place).');
      T.scene.film = a.copyOf ? clone((await filmIn(this, T.scene, { kind: 'film', id: a.copyOf })).script) : newScript();
      return done(a, 'The scene’s own film made', { id: 'scene' });
    }
    const { addSequence } = await import('../cinema/timeline.js');
    const { movie } = await placeMovie(T.scene);
    const src = a.copyOf !== undefined ? movie.sequences[seqIndex(this, movie, a.copyOf)] : null;
    const k = addSequence(movie, a.name ?? 'Sequence', src);
    movie.sequences[k].script ??= newScript();
    return done(a, `A new sequence “${movie.sequences[k].name}” with its script${src ? ` (a copy of “${src.name}”)` : ''}`, { id: movie.sequences[k].name });
  },
  async updateScript(a, T) {
    const { X, name, S, F } = await scriptAt(this, a, T);
    const f = a.fields ?? {};
    const did = [];
    if (a.kind === 'story') {
      if (f.name !== undefined) (S.name = String(f.name)), did.push('name');
    } else if (a.kind === 'conversation') {
      for (const k of ['name', 'with', 'place', 'anytime']) if (f[k] !== undefined) (X[k] = f[k]), did.push(k);
      if (f.start !== undefined) (X.start = X.nodes[lineI(X, f.start)].id), did.push('start');
    } else {
      if (f.name !== undefined) {
        if (a.kind !== 'film') throw new Error('The scene’s film has no name of its own.');
        const { renameSequence } = await import('../cinema/timeline.js');
        renameSequence(F.movie, F.k, f.name);
        did.push('name');
      }
      for (const k of ['look', 'hooks', 'setup', 'handOver', 'cast']) if (f[k] !== undefined) (f[k] === null ? delete X[k] : (X[k] = clone(f[k]))), did.push(k);
      if (f.active && a.kind === 'film') (F.movie.active = F.k), did.push('active');
    }
    const bad = Object.keys(f).filter((k) => !did.includes(k));
    if (!did.length) throw new Error(`Nothing to change${bad.length ? ` (not fields of a ${a.kind}: ${bad.join(', ')})` : ''}.`);
    return done(a, `${name}: ${did.join(', ')} changed${bad.length ? ` (not taken: ${bad.join(', ')})` : ''}`);
  },
  async deleteScript(a, T) {
    if (a.kind === 'story') {
      const S = storyIn(T.lib, a.id);
      T.lib.splice(T.lib.indexOf(S), 1);
      return done(a, `Story “${S.name}” deleted`);
    }
    if (a.kind === 'conversation') {
      const { S, c } = convIn(T.lib, a.id, a.story);
      S.conversations.splice(S.conversations.indexOf(c), 1);
      const used = S.nodes.filter((n) => n.conversation === c.id);
      for (const n of used) delete n.conversation;
      return done(a, `Conversation “${c.name}” deleted from “${S.name}”${used.length ? ` (${used.length} talk node(s) now without one)` : ''}`);
    }
    const F = await filmIn(this, T.scene, a, !!a.sequence);
    if (a.kind === 'film' && a.sequence) {
      const { removeSequence } = await import('../cinema/timeline.js');
      removeSequence(F.movie, F.k);
      return done(a, `The sequence “${F.id}” deleted (its clips and its script)`);
    }
    F.drop();
    return done(a, `${F.name} deleted`);
  },

  async addScriptStep(a, T) {
    const step = a.step;
    if (!STEPS_OF[a.kind].includes(step)) throw new Error(`A ${a.kind} has no ${step} steps (its steps: ${STEPS_OF[a.kind].join(', ')}).`);
    const f = clone(a.fields ?? {});
    const { X, name } = await scriptAt(this, a, T, step === 'beat');
    const at = a.at ?? {};
    const put = (list, x) => {
      const i = a.index === undefined ? list.length : Math.max(0, Math.min(list.length, a.index));
      list.splice(i, 0, x);
      return i;
    };
    if (step === 'beat' || step === 'cue' || step === 'action') {
      const Fs = await import('../cinema/filmScript.js');
      if (step === 'beat') {
        const bad = Object.keys(f).filter((k) => !FILM_BEAT_FIELDS.includes(k) && k !== 'id' && k !== 'cues');
        fail(bad.map((k) => `fields.${k}: not a beat’s (${FILM_BEAT_FIELDS.join(', ')})`));
        fail(checkCond(f.until, FILM_COND, 'fields.until'));
        if (f.id && X.beats.some((B) => B.id === f.id)) throw new Error(`A beat "${f.id}" is there already.`);
        const B = Fs.newBeat({ ...f, title: f.title ?? `Beat ${X.beats.length + 1}`, dur: f.dur ?? 10, cues: [], ...(f.id ? {} : { id: `beat${Date.now().toString(36).slice(-4)}${X.beats.length + 1}` }) });
        if (f.enter) fail(await checkActions(f.enter, 'fields.enter'));
        const i = put(X.beats, B);
        return done(a, `${name}: a beat “${B.title}” (${B.dur} s) at ${i}`, { ref: { beat: B.id }, index: i });
      }
      const B = X.beats[beatI(X, at.beat ?? 0)];
      if (step === 'cue') {
        const bad = Object.keys(f).filter((k) => !['at', 'label', 'do'].includes(k));
        fail(bad.map((k) => `fields.${k}: not a cue’s (at, label, do)`));
        fail(checkCond(f.at, FILM_COND, 'fields.at'));
        fail(await checkActions(f.do, 'fields.do'));
        const c = Fs.newCue({ at: f.at ?? 0, do: f.do ?? [], ...(f.label ? { label: f.label } : {}) });
        B.cues.push(c);
        Fs.sortCues(B);
        return done(a, `${name}: a cue ${Fs.condText(c.at)} in beat “${B.title}” (${c.do.map((x) => x.act).join(', ') || 'no actions yet'})`, { ref: { beat: B.id, cue: c.id }, index: B.cues.indexOf(c) });
      }
      const c = B.cues[cueI(B, at.cue ?? 0)];
      const x = { ...Fs.newAction(f.act), ...f };
      fail(await checkActions([x], 'fields'));
      const i = put(actionsOf(c), x);
      return done(a, `${name}: ${Fs.actionText(x)} in cue ${c.label ?? c.id} of “${B.title}”`, { ref: { beat: B.id, cue: c.id, action: i }, index: i });
    }
    if (step === 'node') {
      const { addNode, addEdge, NODE_KINDS: K, MOVIES: MV } = await import('../story/story.js');
      const bad = Object.keys(f).filter((k) => !NODE_FIELDS.includes(k));
      fail(bad.map((k) => `fields.${k}: not a node’s (${NODE_FIELDS.join(', ')})`));
      fail(movieFieldsOk(f, MV));
      if (f.kind && !(f.kind in K)) throw new Error(`fields.kind: one of ${Object.keys(K).join(', ')}`);
      if (f.conversation && !X.conversations.some((c) => c.id === f.conversation)) throw new Error(`No conversation "${f.conversation}" in this story.`);
      const last = X.nodes.at(-1);
      const n = addNode(X, { kind: 'moment', x: (last?.x ?? 0) + 160, y: last?.y ?? 200, ...f });
      X.nodes.splice(X.nodes.indexOf(n), 1);
      const i = put(X.nodes, n);
      let e = null;
      if (at.after !== undefined) {
        const from = X.nodes[nodeI(X, at.after)];
        fail(checkCond(a.when, STORY_WHEN, 'when'));
        fail(storyEventOk(a.when, 'when', []));
        e = addEdge(X, from.id, n.id, { when: clone(a.when ?? {}) });
      }
      return done(a, `${name}: a ${n.kind} “${n.label}”${e ? ` after “${X.nodes.find((q) => q.id === e.from).label}”` : ''}`, { ref: { node: n.id }, index: i, ...(e ? { edge: e.id } : {}) });
    }
    const D = await import('../story/dialogue.js');
    if (step === 'line') {
      const bad = Object.keys(f).filter((k) => !LINE_FIELDS.includes(k));
      fail(bad.map((k) => `fields.${k}: not a line’s (${LINE_FIELDS.join(', ')})`));
      if (f.who && !(f.who in D.WHO)) throw new Error(`fields.who: one of ${Object.keys(D.WHO).join(', ')}`);
      if (f.next) lineI(X, f.next);
      const L = D.addLine(X, f);
      X.nodes.splice(X.nodes.indexOf(L), 1);
      const i = put(X.nodes, L);
      if (at.after !== undefined) X.nodes[lineI(X, at.after)].next = L.id;
      return done(a, `${name}: a line (${L.who}) “${L.text}”`, { ref: { line: L.id }, index: i });
    }
    // a reply
    const bad = Object.keys(f).filter((k) => !REPLY_FIELDS.includes(k));
    fail(bad.map((k) => `fields.${k}: not a reply’s (${REPLY_FIELDS.join(', ')})`));
    fail(checkCond(f.when, REPLY_WHEN, 'fields.when'));
    if (f.attitude && !(f.attitude in D.ATTITUDES)) throw new Error(`fields.attitude: one of ${Object.keys(D.ATTITUDES).join(', ')}`);
    if (f.to) lineI(X, f.to);
    const L = X.nodes[lineI(X, at.line ?? X.start)];
    const r = D.addReply(X, L.id, f);
    if (a.index !== undefined) (L.replies.pop(), L.replies.splice(Math.max(0, Math.min(L.replies.length, a.index)), 0, r));
    return done(a, `${name}: a reply “${r.text}” to “${L.text.slice(0, 40)}”${r.to ? ` → ${r.to}` : ' (it ends the talk)'}`, { ref: { line: L.id, reply: r.id }, index: L.replies.indexOf(r) });
  },
  async updateScriptStep(a, T) {
    const { X, name } = await scriptAt(this, a, T);
    const s = stepKind(a);
    const f = clone(a.fields ?? {});
    const at = a.at ?? {};
    const keys = Object.keys(f);
    if (!keys.length) throw new Error('fields: what to change.');
    if (s === 'beat' || s === 'cue' || s === 'action') {
      const Fs = await import('../cinema/filmScript.js');
      const B = X.beats[beatI(X, at.beat)];
      if (s === 'beat') {
        fail(keys.filter((k) => !FILM_BEAT_FIELDS.includes(k)).map((k) => `fields.${k}: not a beat’s (${FILM_BEAT_FIELDS.join(', ')})`));
        fail(checkCond(f.until, FILM_COND, 'fields.until'));
        if (f.enter) fail(await checkActions(f.enter, 'fields.enter'));
        for (const k of keys) f[k] === null ? delete B[k] : (B[k] = f[k]);
        if (f.dur !== undefined) B.dur = Math.max(0.1, +f.dur || 10);
        return done(a, `${name}: beat “${B.title}”: ${keys.join(', ')}`);
      }
      const c = B.cues[cueI(B, at.cue)];
      if (s === 'cue') {
        fail(keys.filter((k) => !['at', 'label', 'do'].includes(k)).map((k) => `fields.${k}: not a cue’s (at, label, do)`));
        fail(checkCond(f.at, FILM_COND, 'fields.at'));
        fail(await checkActions(f.do, 'fields.do'));
        for (const k of keys) f[k] === null ? delete c[k] : (c[k] = f[k]);
        Fs.sortCues(B);
        return done(a, `${name}: cue ${c.label ?? c.id} of “${B.title}”: ${keys.join(', ')}`);
      }
      const L = actionsOf(c);
      const i = idx(L, at.action, 'action');
      const x = { ...L[i], ...f };
      for (const k of keys) if (f[k] === null) delete x[k];
      fail(await checkActions([x], 'fields'));
      L[i] = x;
      return done(a, `${name}: action ${i} of cue ${c.label ?? c.id}: ${Fs.actionText(x)}`);
    }
    if (s === 'node') {
      const { NODE_KINDS: K, MOVIES: MV, normalizeNodes } = await import('../story/story.js');
      fail(keys.filter((k) => !NODE_FIELDS.includes(k)).map((k) => `fields.${k}: not a node’s (${NODE_FIELDS.join(', ')})`));
      fail(movieFieldsOk(f, MV));
      if (f.kind && !(f.kind in K)) throw new Error(`fields.kind: one of ${Object.keys(K).join(', ')}`);
      const n = X.nodes[nodeI(X, at.node)];
      for (const k of keys) f[k] === null ? delete n[k] : (n[k] = f[k]);
      if (n.kind === 'movie') normalizeNodes({ nodes: [n] }); // (a movie: one film or one sequence)
      return done(a, `${name}: node “${n.label}”: ${keys.join(', ')}`);
    }
    if (s === 'line') {
      const D = await import('../story/dialogue.js');
      fail(keys.filter((k) => !LINE_FIELDS.includes(k)).map((k) => `fields.${k}: not a line’s (${LINE_FIELDS.join(', ')})`));
      if (f.who && !(f.who in D.WHO)) throw new Error(`fields.who: one of ${Object.keys(D.WHO).join(', ')}`);
      if (f.next) lineI(X, f.next);
      const L = X.nodes[lineI(X, at.line)];
      for (const k of keys) f[k] === null ? delete L[k] : (L[k] = f[k]);
      return done(a, `${name}: line ${L.id}: ${keys.join(', ')}`);
    }
    const D = await import('../story/dialogue.js');
    fail(keys.filter((k) => !REPLY_FIELDS.includes(k)).map((k) => `fields.${k}: not a reply’s (${REPLY_FIELDS.join(', ')})`));
    fail(checkCond(f.when, REPLY_WHEN, 'fields.when'));
    if (f.attitude && !(f.attitude in D.ATTITUDES)) throw new Error(`fields.attitude: one of ${Object.keys(D.ATTITUDES).join(', ')}`);
    if (f.to) lineI(X, f.to);
    const { R } = replyAt(X, at.reply);
    for (const k of keys) f[k] === null ? delete R[k] : (R[k] = f[k]);
    return done(a, `${name}: reply “${R.text}”: ${keys.join(', ')}`);
  },
  async deleteScriptStep(a, T) {
    const { X, name } = await scriptAt(this, a, T);
    const s = stepKind(a);
    const at = a.at ?? {};
    if (s === 'beat') {
      const i = beatI(X, at.beat);
      const [B] = X.beats.splice(i, 1);
      return done(a, `${name}: beat “${B.title}” deleted${X.beats.length ? '' : ' (no beats left: the script plays nothing)'}`);
    }
    if (s === 'cue' || s === 'action') {
      const B = X.beats[beatI(X, at.beat)];
      const ci = cueI(B, at.cue);
      if (s === 'cue') return B.cues.splice(ci, 1), done(a, `${name}: cue ${ci} of “${B.title}” deleted`);
      const L = actionsOf(B.cues[ci]);
      const i = idx(L, at.action, 'action');
      L.splice(i, 1);
      return done(a, `${name}: action ${i} of cue ${ci} of “${B.title}” deleted`);
    }
    if (s === 'node') {
      const { removeNode } = await import('../story/story.js');
      const n = X.nodes[nodeI(X, at.node)];
      if (n.kind === 'start' && X.nodes.filter((q) => q.kind === 'start').length === 1) throw new Error('That is the story’s start: it keeps one (change its edges instead).');
      const edges = X.edges.filter((e) => e.from === n.id || e.to === n.id).length;
      removeNode(X, n.id);
      return done(a, `${name}: node “${n.label}” deleted${edges ? ` (and its ${edges} edge(s))` : ''}`);
    }
    const D = await import('../story/dialogue.js');
    if (s === 'line') {
      const L = X.nodes[lineI(X, at.line)];
      if (!D.removeLine(X, L.id)) throw new Error('A conversation keeps one line at least.');
      return done(a, `${name}: line ${L.id} deleted (the replies and nexts to it now end the talk)`);
    }
    const { R } = replyAt(X, at.reply);
    D.removeReply(X, R.id);
    return done(a, `${name}: reply “${R.text}” deleted`);
  },
  async moveScriptStep(a, T) {
    const { X, name } = await scriptAt(this, a, T);
    const s = stepKind(a);
    const at = a.at ?? {};
    const Fs = await import('../cinema/filmScript.js');
    const to = a.index;
    if (s === 'beat') {
      const i = beatI(X, at.beat);
      if (to === undefined) throw new Error('index: where it goes.');
      Fs.reorder(X.beats, i, to);
      return done(a, `${name}: beat “${X.beats[Math.min(to, X.beats.length - 1)].title}” moved to ${to}`);
    }
    if (s === 'cue') {
      const bi = beatI(X, at.beat), B = X.beats[bi];
      const ci = cueI(B, at.cue);
      const cue = B.cues[ci];
      const tb = a.toBeat !== undefined ? beatI(X, a.toBeat) : bi;
      if (tb !== bi) (B.cues.splice(ci, 1), X.beats[tb].cues.push(cue));
      if (a.time !== undefined) typeof cue.at === 'object' && cue.at && typeof cue.at.time === 'number' ? (cue.at.time = a.time) : (cue.at = a.time);
      else if (to !== undefined && tb === bi) Fs.reorder(B.cues, ci, to);
      if (a.time !== undefined || tb !== bi) Fs.sortCues(X.beats[tb]);
      return done(a, `${name}: cue ${cue.label ?? cue.id} now in “${X.beats[tb].title}” ${Fs.condText(cue.at)}`);
    }
    if (to === undefined) throw new Error('index: where it goes.');
    if (s === 'action') {
      const B = X.beats[beatI(X, at.beat)];
      const L = actionsOf(B.cues[cueI(B, at.cue)]);
      Fs.reorder(L, idx(L, at.action, 'action'), to);
      return done(a, `${name}: an action moved to ${to}`);
    }
    if (s === 'node') {
      // (a node's place in the list; its edges' order is what the runner reads first: setScriptEvent's index)
      Fs.reorder(X.nodes, nodeI(X, at.node), to);
      return done(a, `${name}: node moved to ${to}`);
    }
    if (s === 'line') {
      Fs.reorder(X.nodes, lineI(X, at.line), to);
      return done(a, `${name}: line moved to ${to}`);
    }
    const { L, i } = replyAt(X, at.reply);
    Fs.reorder(L.replies, i, to);
    return done(a, `${name}: reply moved to ${to} among its line’s`);
  },

  async setScriptEvent(a, T) {
    const { X, name } = await scriptAt(this, a, T);
    const ev = a.event;
    if (!EVENTS_OF[a.kind].includes(ev)) throw new Error(`A ${a.kind} has no ${ev} events (its events: ${EVENTS_OF[a.kind].join(', ')}).`);
    const at = a.at ?? {};
    const Fs = await import('../cinema/filmScript.js');
    if (ev === 'beatEnd') {
      fail(checkCond(a.when, FILM_COND, 'when'));
      if (a.when === undefined) throw new Error('when: the condition that ends the beat early.');
      const B = X.beats[beatI(X, at.beat)];
      B.until = clone(a.when);
      return done(a, `${name}: beat “${B.title}” ends ${Fs.condText(B.until)}`);
    }
    if (ev === 'cueTrigger') {
      fail(checkCond(a.when, FILM_COND, 'when'));
      if (a.when === undefined) throw new Error('when: a time (s into the beat) or a condition.');
      const B = X.beats[beatI(X, at.beat)];
      const c = B.cues[cueI(B, at.cue)];
      c.at = clone(a.when);
      Fs.sortCues(B);
      return done(a, `${name}: cue ${c.label ?? c.id} plays ${Fs.condText(c.at)}`);
    }
    if (ev === 'mark') {
      if (!a.on && at.mark === undefined) throw new Error('on: the world’s event the film marks (e.g. "explosion"); mark: the mark it sets.');
      X.marks ??= [];
      const i = at.mark !== undefined ? idx(X.marks, at.mark, 'mark rule') : X.marks.length;
      const m = { ...(X.marks[i] ?? {}), ...(a.on ? { event: a.on } : {}), ...(a.match ? { match: clone(a.match) } : {}), ...(a.mark ? { mark: a.mark } : {}) };
      if (!m.event || !m.mark) throw new Error('A mark rule needs on (the event) and mark (what it marks).');
      X.marks[i] = m;
      return done(a, `${name}: on ${m.event} it marks ${m.mark}`, { ref: { mark: i } });
    }
    if (ev === 'edge') {
      const { addEdge } = await import('../story/story.js');
      if (a.when !== undefined && typeof a.when !== 'object') throw new Error('when: an object (a story waits on a condition: { event }, { reach }, { time }…).');
      fail(checkCond(a.when, STORY_WHEN, 'when'));
      fail(storyEventOk(a.when, 'when', []));
      fail(checkStoryAction(a.action, 'action'));
      let e;
      if (at.edge !== undefined) {
        e = X.edges[idx(X.edges, at.edge, 'edge')];
        if (a.from !== undefined) e.from = X.nodes[nodeI(X, a.from)].id;
        if (a.to !== undefined) e.to = X.nodes[nodeI(X, a.to)].id;
      } else {
        if (a.from === undefined || a.to === undefined) throw new Error('A new edge: from and to (nodes).');
        e = addEdge(X, X.nodes[nodeI(X, a.from)].id, X.nodes[nodeI(X, a.to)].id, {});
      }
      if (a.when !== undefined) e.when = clone(a.when);
      if (a.label !== undefined) e.label = a.label;
      for (const k of ['set', 'action']) if (a[k] !== undefined) (a[k] === null ? delete e[k] : (e[k] = clone(a[k])));
      if (a.index !== undefined) (X.edges.splice(X.edges.indexOf(e), 1), X.edges.splice(Math.max(0, Math.min(X.edges.length, a.index)), 0, e));
      const lab = (id) => X.nodes.find((n) => n.id === id)?.label ?? id;
      return done(a, `${name}: ${lab(e.from)} → ${lab(e.to)} when ${JSON.stringify(e.when)}${e.action ? `, does ${Object.keys(e.action).join(', ')}` : ''}${e.set ? ', sets flags' : ''}`, { ref: { edge: e.id } });
    }
    // a reply's condition and effects
    const D = await import('../story/dialogue.js');
    fail(checkCond(a.when, REPLY_WHEN, 'when'));
    if (a.attitude && !(a.attitude in D.ATTITUDES)) throw new Error(`attitude: one of ${Object.keys(D.ATTITUDES).join(', ')}`);
    const { R } = replyAt(X, at.reply);
    for (const k of ['when', 'set', 'attitude', 'give', 'tell']) if (a[k] !== undefined) (a[k] === null ? delete R[k] : (R[k] = clone(a[k])));
    return done(a, `${name}: reply “${R.text}”: ${['when', 'set', 'attitude', 'give', 'tell'].filter((k) => a[k] !== undefined).join(', ') || 'unchanged'}`);
  },
  async deleteScriptEvent(a, T) {
    const { X, name } = await scriptAt(this, a, T);
    const at = a.at ?? {};
    if (!EVENTS_OF[a.kind].includes(a.event)) throw new Error(`A ${a.kind} has no ${a.event} events (its events: ${EVENTS_OF[a.kind].join(', ')}).`);
    if (a.event === 'beatEnd') {
      const B = X.beats[beatI(X, at.beat)];
      if (!B.until) throw new Error(`Beat “${B.title}” has no end condition.`);
      delete B.until;
      return done(a, `${name}: beat “${B.title}” runs its whole length again`);
    }
    if (a.event === 'cueTrigger') {
      const B = X.beats[beatI(X, at.beat)];
      const c = B.cues[cueI(B, at.cue)];
      c.at = 0;
      (await import('../cinema/filmScript.js')).sortCues(B);
      return done(a, `${name}: cue ${c.label ?? c.id} plays at once (its trigger taken off)`);
    }
    if (a.event === 'mark') {
      const i = idx(X.marks ?? [], at.mark, 'mark rule');
      const [m] = X.marks.splice(i, 1);
      if (!X.marks.length) delete X.marks;
      return done(a, `${name}: the mark ${m.mark} on ${m.event} taken off`);
    }
    if (a.event === 'edge') {
      const i = idx(X.edges, at.edge, 'edge');
      const [e] = X.edges.splice(i, 1);
      return done(a, `${name}: the edge ${e.id} deleted`);
    }
    const { R } = replyAt(X, at.reply);
    for (const k of ['when', 'set', 'attitude', 'give', 'tell']) delete R[k];
    return done(a, `${name}: reply “${R.text}” offered always, with no effects`);
  },
};

/** The step a ref points at (its deepest part; step given: that one). */
function stepKind(a) {
  const at = a.at ?? {};
  const s = a.step ?? (at.action !== undefined ? 'action' : at.cue !== undefined ? 'cue' : at.beat !== undefined ? 'beat' : at.node !== undefined ? 'node' : at.reply !== undefined ? 'reply' : at.line !== undefined ? 'line' : null);
  if (!s) throw new Error('at: which step ({ beat }, { beat, cue }, { beat, cue, action }, { node }, { line }, { reply }).');
  if (!STEPS_OF[a.kind].includes(s)) throw new Error(`A ${a.kind} has no ${s} steps (its steps: ${STEPS_OF[a.kind].join(', ')}).`);
  return s;
}
