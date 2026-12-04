import { setDrawbridge } from '../sim/castleCourt.js';
import { setFeast } from '../sim/feast.js';
import { newRun, feed, nodeOf, groupState, objectState } from './story.js';
import { getEntry } from '../models/modelLibrary.js';
import { spawnObject, removeObject } from './objectActions.js';
import { talkerNear, startTalk, lineNow, repliesNow, choose, leave, applyAttitude } from './dialogue.js';
import { natureAction, NATURE_KEYS } from '../sim/nature.js';
import { trainAction, stepTraining } from '../ai/training.js';
import { cursor, eventsOf } from '../sim/events.js';

/**
 * A story played (PLAN3 AA): each frame the world's new events (w.events since the last frame) and
 * the place he is in fed through the story (story/story.js feed); for each choice taken, what the
 * game does (its action: a scenario loaded, a place, a message), and the node's text shown. The
 * playthrough is kept in the browser when it reaches an ending (the Story mode lists them).
 *
 * Conversations (story/dialogue.js): while the story is at a 'talk' node (or for a conversation
 * that is open anytime), the agent it is with, walked up to, is talked to (E: walk/walk.js asks
 * talkNear); while the talk goes on he stands facing you; each reply's events go into the world's
 * (so the story takes them as any other), his attitude into his AI.
 *
 * Objects (story/objectActions.js): an action's spawnObject puts an object of the 📦 Objects library
 * into the running world (at, rot, tag), its removeObject takes those of an id, name or tag out.
 *
 * new StoryRunner({ getSim, place(), load(scene, place), say(text), player() → [x,y,z], playerYaw(), alarm(agent), riot({ at?, size }) })
 */
export class StoryRunner {
  constructor(hooks) {
    this.h = hooks;
    this.story = null;
    this.run = null;
    this.world = null;
  }
  start(story) {
    this.story = story;
    this.run = newRun(story);
    this.mark();
    this.frame(0);
  }
  stop() {
    this.story = this.run = null;
    this.talk = null;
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
      state: startTalk(conv, { flags: R?.flags, counters: R?.counters, items: R?.items, said: R?.said }),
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
    return { name: this.talk?.agent?.name ?? this.talk?.conv?.with ?? 'agent', time: w?.time ?? 0 };
  }
  /** A reply's events into the world (his attitude into his AI), the story fed them now. */
  spoke(ev, t) {
    const w = this.h.getSim()?.world;
    if (w) (w.events ??= []).push(...ev);
    // (a reply's order to a voyage's crew: src/voyage/crewTalk.js applyCrewReply, main.js)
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
    // (a group named by the story: its members in this world, by the group's name: story.js groupState)
    const taken = feed(S, R, news, dt, { place: this.h.place?.(), group: (name) => groupState(w, name), object: (name) => objectState(w, name, (id) => getEntry(id)?.name) });
    for (const e of taken) {
      const a = e.action ?? {};
      if (a.message) this.h.say?.(a.message);
      if (a.load || a.place) this.h.load?.(a.load ?? null, a.place ?? null);
      // (a riot breaks out in the city: src/city/riot.js startRiot, once the city is there: main.js)
      if (a.riot) this.h.riot?.(a.riot);
      // (the castle's drawbridge raised or let down: sim/castleCourt.js)
      if (a.drawbridge && w) setDrawbridge(w, a.drawbridge === 'toggle' ? 'toggle' : a.drawbridge === 'up', 'story');
      // (the king's feast begun or ended: sim/feast.js)
      if (a.feast && w) setFeast(w, a.feast === 'stop' ? 'stop' : 'start');
      // (an object of the 📦 Objects library taken out of the world, or put into it: story/objectActions.js)
      if (a.removeObject && w) removeObject(w, a.removeObject);
      if (a.spawnObject && w) spawnObject(w, a, { player: this.h.player?.() ?? null, yaw: this.h.playerYaw?.() ?? 0 });
      // (nature's forces: an earthquake, a tsunami, a tornado, a meteor, a shower, a comet: sim/nature.js)
      if (w && NATURE_KEYS.some((k) => a[k] !== undefined)) natureAction(this.h.getSim(), a);
      // (a camera riding with what is in the air: cinema/followCam.js; { target: 'shot' | 'grenade' | 'rocket' | 'arrow' | 'drone' | 'any', speed })
      if (a.followCam) this.h.followCam?.(typeof a.followCam === 'string' ? { target: a.followCam } : a.followCam);
      // (training at a place: a camp, a school, a master; his skill tree's nodes learnt there: ai/training.js)
      if (a.train && w) trainAction(w, a.train, { player: this.h.playerMan?.() ?? this.h.getSim()?.ai?.player ?? null, find: (name) => (w.enemies ?? []).find((m) => m.name === name && !m.dead) ?? null });
      const n = nodeOf(S, e.to);
      if (n?.text) this.h.say?.(n.text);
      if (n?.kind === 'scene' && !a.load && n.scene) this.h.load?.(n.scene, n.place ?? null);
    }
    if (R.done) this.keep();
    return taken;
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
