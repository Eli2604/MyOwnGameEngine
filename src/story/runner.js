import { setDrawbridge } from '../sim/castleCourt.js';
import { setFeast } from '../sim/feast.js';
import { newRun, feed, nodeOf, groupState, objectState, agentState, agentsNamed, waiting, watched, movieOf } from './story.js';
import { getEntry } from '../objects/modelLibrary.js';
import { spawnObject, removeObject } from './objectActions.js';
import { talkerNear, startTalk, lineNow, repliesNow, choose, leave, applyAttitude } from './dialogue.js';
import { natureAction, NATURE_KEYS } from '../sim/nature.js';
import { trainAction, stepTraining } from '../ai/training.js';
import { relationAction } from '../ai/factions.js';
import { cursor, eventsOf } from '../sim/events.js';
import { feelAgent } from '../sim/emotionKeys.js';
import { ZoneMemory, splitAction } from './zoneMemory.js';

/**
 * A story played (PLAN3 AA): each frame the world's new events (w.events since the last frame) and
 * the place he is in fed through the story (story/story.js feed); for each choice taken, what the
 * game does (its action: a scenario loaded, a place, a message), and the node's text shown. The
 * playthrough is kept in the browser when it reaches an ending (the Story mode lists them).
 *
 * Conversations (story/dialogue.js): while the story is at a 'talk' node (or for a conversation
 * that is open anytime), the agent it is with, walked up to, is talked to (E: player/walk.js asks
 * talkNear); while the talk goes on he stands facing you; each reply's events go into the world's
 * (so the story takes them as any other), his attitude into his AI.
 *
 * Objects (story/objectActions.js): an action's spawnObject puts an object of the 📦 Objects library
 * into the running world (at, rot, tag), its removeObject takes those of an id, name or tag out.
 *
 * Characters: the condition { agent, state } reads the world's agent now (story.js agentState: dead,
 * alive, alerted, fled, joined), { met } the run's talks ended; an action's { agent, attitude } sets
 * that attitude on each living character it names (applyAttitude), its events into the world's.
 *
 * Movies: at a 'movie' node the story waits while its movie plays (the hook movie({ film | sequence,
 * skip }, done): main.js plays the intro, or a sequence of the place's 🎬 Movie), then goes on when
 * done(how) is called (it ended, or was skipped: Esc, the skip button; 'missing': it could not be
 * played). It starts on the first frame canPlay() allows (in Play, nothing loading, no film playing).
 *
 * Across zones (a world of places: each zone its own world; WP-FALKLANDS2, story/zoneMemory.js): a condition on a group,
 * a character or an object counts what each zone's world showed when it was last seen (the one you are in now, and the
 * others the hook worlds() gives), so the raiders seen down at the coast are down in the town too; a condition's
 * `zone` reads that zone's only. An action naming another zone (`action.zone`) is done in that zone's world: a running
 * neighbour's at once (worlds()), else when you walk into it; its message where you are, at once.
 *
 * new StoryRunner({ getSim, place(), load(scene, place), say(text), player() → [x,y,z], playerYaw(), alarm(agent), riot({ at?, size }),
 *   movie(m, done) → false if it cannot play, canPlay(), worlds()? → [{ zone, world }] the other zones' worlds built now })
 */
export class StoryRunner {
  constructor(hooks) {
    this.h = hooks;
    this.story = null;
    this.run = null;
    this.world = null;
    this.zones = new ZoneMemory();
  }
  start(story) {
    this.story = story;
    this.run = newRun(story);
    this.zones = new ZoneMemory();
    this.movie = null;
    this.mark();
    this.frame(0);
  }
  stop() {
    this.story = this.run = null;
    this.talk = null;
    this.movie = null;
  }
  /**
   * The movie of node n played (the hook's: main.js), the story held till it is done. Without a hook,
   * or when the hook cannot play it, it counts as watched ('missing') and the story goes on.
   */
  playMovie(n) {
    const S = this.story, R = this.run;
    const token = { node: n.id, run: R, movie: movieOf(n), t0: Date.now() };
    this.movie = token;
    const done = (how = 'ended') => {
      if (this.movie !== token) return false;
      this.movie = null;
      return this.run === R && R.at === n.id ? watched(S, R, how) : false;
    };
    let ok = false;
    try {
      ok = this.h.movie ? this.h.movie(token.movie, done) !== false : false;
    } catch (err) {
      console.warn('story: the movie does not play:', err);
    }
    if (!ok) done('missing');
    return token;
  }
  /** The conversations open now: the talk node's the story is at, then those open anytime. */
  conversations() {
    const S = this.story, R = this.run;
    if (!S || !R || R.done) return [];
    const C = S.conversations ?? [];
    const n = nodeOf(S, R.at);
    const here = n?.kind === 'talk' ? C.filter((c) => c.id === n.conversation).map((c) => (n.with && n.with !== c.with ? { ...c, with: n.with } : c)) : [];
    return [...here, ...C.filter((c) => c.anytime && !here.some((h) => h.id === c.id))];
  }
  /** An agent near p to talk to (E): { agent, conv } or null. */
  talkNear(p, r = 2.6) {
    const w = this.h.getSim()?.world;
    const C = this.conversations();
    if (!w || !C.length) return null;
    return talkerNear(w.enemies, p, C, r, this.h.place?.() ?? null);
  }
  /** Talk to him: { conv, agent, state, line(), replies(), choose(id), leave() } (this.talk while it goes on). */
  open({ agent, conv }) {
    const R = this.run;
    const self = this;
    const t = {
      conv,
      agent,
      state: startTalk(conv, { flags: R?.flags, counters: R?.counters, items: R?.items, said: R?.said, talked: R?.talked, met: R?.met }),
      line: () => lineNow(conv, t.state),
      replies: () => repliesNow(conv, t.state),
      choose: (id) => self.spoke(choose(conv, t.state, id, self.who()), t),
      leave: () => self.spoke(leave(conv, t.state, self.who()), t),
    };
    this.talk = t;
    this.hold();
    return t;
  }
  who() {
    const w = this.h.getSim()?.world;
    return { name: this.talk?.agent?.name ?? this.talk?.conv?.with ?? 'agent', unit: this.talk?.agent?.unit, time: w?.time ?? 0 };
  }
  /** A reply's events into the world (his attitude into his AI), the story fed them now. */
  spoke(ev, t) {
    const w = this.h.getSim()?.world;
    if (w) (w.events ??= []).push(...ev);
    // (a reply's order to a voyage's crew: src/story/crewTalk.js applyCrewReply, main.js)
    for (const e of ev) if (e.crew && t.agent?.voyageCrew) this.h.crewReply?.(t.agent, e.crew);
    const att = ev.find((e) => e.type === 'talkEnded')?.attitude ?? ev.find((e) => e.attitude)?.attitude;
    if (t.state.done) {
      if (att) {
        const out = applyAttitude(t.agent, att, { time: w?.time ?? 0, player: this.h.player?.() });
        if (w) w.events.push(...out);
        if (att === 'alarm') this.h.alarm?.(t.agent);
      }
      if (this.talk === t) this.talk = null;
    }
    this.frame(0);
    return ev;
  }
  /** While talking: he stands, facing you. */
  hold() {
    const t = this.talk, w = this.h.getSim()?.world;
    if (!t || !w) return;
    const a = t.agent;
    if (a.dead) return t.leave();
    a.stunnedUntil = Math.max(a.stunnedUntil ?? 0, (w.time ?? 0) + 0.4);
    a.moving = a.aiming = false;
    const p = this.h.player?.();
    if (p) a.yaw = Math.atan2(p[0] - a.p[0], p[2] - a.p[2]);
  }
  /** (the events already there are not news: from now) */
  mark() {
    const w = this.h.getSim()?.world;
    this.world = w;
    cursor(this, 'story', { from: 'now' }).reset(eventsOf(w));
  }
  frame(dt) {
    const S = this.story, R = this.run;
    if (this.talk) this.hold();
    if (!S || !R || R.done) return [];
    const w = this.h.getSim()?.world;
    // (a new world: a scenario loaded, a place entered: its events from its start)
    if (w !== this.world) {
      this.world = w;
      cursor(this, 'story', { from: 'now' }).reset(null, 'start'); // (its events from its start)
    }
    // (those training at a place learn while they stay there: ai/training.js; their 'skillLearnt' events are news below)
    if (w?.trainees?.length) stepTraining(w, dt);
    const news = w ? cursor(this, 'story', { from: 'now' }).read(w) : [];
    // (the zone you are in and the others' worlds built now: the story across zones, story/zoneMemory.js)
    const here = { zone: this.h.place?.() ?? null, world: w };
    const others = (this.h.worlds?.() ?? []).filter((q) => q?.world && q.zone !== here.zone);
    this.doWaiting(here, others);
    // (a group named by the story: its members in each zone's world, by the group's name: story.js groupState; the zones
    // not seen now as they were last seen)
    const across = (kind, readIn) => (name, zone) => this.zones.read(kind, name, here, others, (W) => readIn(W, name), zone ?? null);
    const taken = feed(S, R, news, dt, { place: here.zone, group: across('group', groupState), object: across('object', (W, name) => objectState(W, name, (id) => getEntry(id)?.name)), agent: across('agent', agentState) });
    for (const e of taken) {
      const a = e.action ?? {};
      // (an action for another zone: done in its world when it is there, its message here now)
      const { now, later } = splitAction(a, here.zone);
      doAction(now, w, this.h);
      if (later) this.later(later, others);
      const n = nodeOf(S, e.to);
      if (n?.text) this.h.say?.(n.text);
      if (n?.kind === 'scene' && !a.load && n.scene) this.h.load?.(n.scene, n.place ?? null);
    }
    // (at a movie node: its movie played once it can be, the story held till it is over: playMovie)
    if (this.movie && this.movie.run !== R) this.movie = null; // (a run begun again: from a node)
    if (!R.done && !this.movie && waiting(S, R) && (this.h.canPlay?.() ?? true)) this.playMovie(nodeOf(S, R.at));
    if (R.done) this.keep();
    return taken;
  }
  /** An action for another zone: in its world now when it runs near (not nature's forces: they act on the world you are in), else kept for it. */
  later({ zone, action }, others) {
    const o = others.find((q) => q.zone === zone);
    if (o && !NATURE_KEYS.some((k) => action[k] !== undefined)) doAction(action, o.world, { ...this.h, alarm: null });
    else this.zones.defer(zone, action);
  }
  /** The actions kept for a zone done in its world: the one you have walked into, or one now running near. */
  doWaiting(here, others) {
    if (here.world && here.zone != null) for (const a of this.zones.take(here.zone)) doAction(a, here.world, this.h);
    for (const z of this.zones.pendingZones()) {
      const o = others.find((q) => q.zone === z);
      if (o) for (const a of this.zones.take(z)) this.later({ zone: z, action: a }, others);
    }
  }
  /** The playthrough into the browser's list for this story. */
  keep() {
    try {
      const K = 'fireSim.storyRuns';
      const all = JSON.parse(localStorage.getItem(K) ?? '{}');
      (all[this.story.id] ??= []).push({ when: Date.now(), at: this.run.at, path: this.run.path, flags: this.run.flags, counters: this.run.counters });
      localStorage.setItem(K, JSON.stringify(all));
    } catch {
      /* (no storage) */
    }
  }
}

/**
 * A world action done (a story edge's action; the rules' and the scripts' world actions too: logic/logicRunner.js):
 * a message, a scene or place loaded, a riot, the drawbridge, the feast, an object spawned or removed, a
 * character's attitude, nature's forces, a follow camera, training, a character's face made to feel (WP-EMOKEYS: { agent, feel:
 * 'anger', for, amount, side } or { feel: { who, emotion, … } }: feelAction). h: the runner's hooks.
 */
export function doAction(a, w, h) {
  if (!a) return;
  if (a.message) h.say?.(a.message);
  if (a.load || a.place) h.load?.(a.load ?? null, a.place ?? null);
  // (a riot breaks out in the city: src/world/life/riot.js startRiot, once the city is there: main.js)
  if (a.riot) h.riot?.(a.riot);
  // (the castle's drawbridge raised or let down: sim/castleCourt.js)
  if (a.drawbridge && w) setDrawbridge(w, a.drawbridge === 'toggle' ? 'toggle' : a.drawbridge === 'up', 'story');
  // (the king's feast begun or ended: sim/feast.js)
  if (a.feast && w) setFeast(w, a.feast === 'stop' ? 'stop' : 'start');
  // (an object of the 📦 Objects library taken out of the world, or put into it: story/objectActions.js)
  if (a.removeObject && w) removeObject(w, a.removeObject);
  if (a.spawnObject && w) spawnObject(w, a, { player: h.player?.() ?? null, yaw: h.playerYaw?.() ?? 0 });
  // (a character's attitude set by the story: dialogue.js applyAttitude, on each living one named)
  if (a.agent && a.attitude && w) {
    for (const g of agentsNamed(w, a.agent)) {
      if (g.dead) continue;
      (w.events ??= []).push(...applyAttitude(g, a.attitude, { time: w.time ?? 0, player: h.player?.() ?? null }));
      if (a.attitude === 'alarm') h.alarm?.(g);
    }
  }
  // (nature's forces: an earthquake, a tsunami, a tornado, a meteor, a shower, a comet: sim/nature.js)
  if (w && NATURE_KEYS.some((k) => a[k] !== undefined)) natureAction(h.getSim(), a);
  // (a camera riding with what is in the air: cinema/followCam.js; { target: 'shot' | 'grenade' | 'rocket' | 'arrow' | 'drone' | 'any', speed })
  if (a.followCam) h.followCam?.(typeof a.followCam === 'string' ? { target: a.followCam } : a.followCam);
  // (training at a place: a camp, a school, a master; his skill tree's nodes learnt there: ai/training.js)
  // (two factions' relation set: allied, neutral or hostile; ships and armies read it, ai/factions.js)
  if (a.relation) relationAction(w ?? null, a.relation);
  if (a.feel && w) feelAction(w, a);
  if (a.train && w) trainAction(w, a.train, { player: h.playerMan?.() ?? h.getSim()?.ai?.player ?? null, find: (name) => (w.enemies ?? []).find((m) => m.name === name && !m.dead) ?? null });
}

/**
 * (WP-EMOKEYS) A world action's feel: each living character it names (agentsNamed: a.agent, or a.feel.who) shows the emotion
 * (a.feel a name, with a.for, a.amount, a.side, a.easeIn, a.easeOut; or a.feel an object of them and its emotion) over his
 * state's face that long, eased in and out, on his world's clock (sim/emotionKeys.js feelAgent). → how many.
 */
export function feelAction(w, a) {
  const F = a.feel && typeof a.feel === 'object' ? a.feel : { emotion: a.feel, amount: a.amount, for: a.for, side: a.side, easeIn: a.easeIn, easeOut: a.easeOut };
  let n = 0;
  for (const g of agentsNamed(w, F.who ?? a.agent)) if (feelAgent(g, F, w.time ?? 0)) n++;
  return n;
}
