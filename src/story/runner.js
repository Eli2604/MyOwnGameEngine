import { newRun, feed, nodeOf } from './story.js';

/**
 * A story played (PLAN3 AA): each frame the world's new events (w.events since the last frame) and
 * the place he is in fed through the story (story/story.js feed); for each choice taken, what the
 * game does (its action: a scenario loaded, a place, a message), and the node's text shown. The
 * playthrough is kept in the browser when it reaches an ending (the Story mode lists them).
 *
 * new StoryRunner({ getSim, place(), load(scene, place), say(text) })
 */
export class StoryRunner {
  constructor(hooks) {
    this.h = hooks;
    this.story = null;
    this.run = null;
    this.seen = 0;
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
  }
  /** (the events already there are not news: from now) */
  mark() {
    const w = this.h.getSim()?.world;
    this.world = w;
    this.seen = w?.events?.length ?? 0;
  }
  frame(dt) {
    const S = this.story, R = this.run;
    if (!S || !R || R.done) return [];
    const w = this.h.getSim()?.world;
    // (a new world: a scenario loaded, a place entered: its events from its start)
    if (w !== this.world) {
      this.world = w;
      this.seen = 0;
    }
    const E = w?.events ?? [];
    const news = E.slice(this.seen);
    this.seen = E.length;
    const taken = feed(S, R, news, dt, { place: this.h.place?.() });
    for (const e of taken) {
      const a = e.action ?? {};
      if (a.message) this.h.say?.(a.message);
      if (a.load || a.place) this.h.load?.(a.load ?? null, a.place ?? null);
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
