/**
 * Game logic you write yourself (FEAT-152), played: the scene's rules (logic/rules.js) and scripts
 * (logic/scriptHost.js) run on the world while the game plays, as the story's runner runs a story
 * (story/runner.js; the same hooks).
 *
 * Each frame of play: the world's new events (a cursor on w.events, from when the game started), the
 * scripts synced with the scene (a script changed: loaded again, its handlers and timers new, its store
 * kept: hot reload), the rules stepped, then the scripts; their effects done: a line said (hooks.say), an
 * event of our own into the world (heard by the rules, the scripts and the story next frame), a world
 * action (story/runner.js doAction). Leaving Play stops the game; Play again starts it anew (flags,
 * counters, timers from nothing). Another scene: the same.
 *
 * new LogicRunner({ …StoryRunner's hooks (getSim, place, say, player, playerYaw, load, riot, alarm, …),
 *   scene() → the scene shown (its .logic), onError?(script, message), scriptHost?(S, o) → the scripts' host
 *   (default logic/scriptSandbox.js makeScriptHost: a Web Worker with a time limit in the browser, the
 *   scripts in this thread in node) })
 * frame(dt, playing)   each frame (main.js)
 * restart()            from nothing, the next frame of play
 * debug()              { t, flags, counters, rules: [{ id, fired, last, off }], scripts: host.status(), trace, errors,
 *                      sandbox: 'worker' | 'page' }
 *
 * The scripts' effects come in one frame after their events when they run in the worker (collect, before
 * the rules, so the rules see the flags the scripts set).
 */
import { cursor, eventsOf } from '../sim/events.js';
import { groupState, objectState, agentState } from '../story/story.js';
import { getEntry } from '../objects/modelLibrary.js';
import { doAction } from '../story/runner.js';
import { normalizeLogic, newLogicState, stepRules, ruleText, logicLimit } from './rules.js';
import { makeScriptHost } from './scriptSandbox.js';

export class LogicRunner {
  constructor(hooks) {
    this.h = hooks;
    this.S = null;
    this.host = null;
    this.scene = null;
    this.world = null;
    LogicRunner.current = this; // (the page's one: the assistant's listLogic reads it, logic/logicTools.js)
  }

  restart() {
    this.host?.dispose?.();
    this.S = null;
    this.host = null;
  }

  begin(scene, w) {
    this.host?.dispose?.();
    this.scene = scene;
    this.world = w;
    this.S = newLogicState();
    this.host = (this.h.scriptHost ?? makeScriptHost)(this.S, { onError: (X, msg, where) => this.h.onError?.(X.id, msg, where) ?? console.warn(`logic script ${X.id} (${where}): ${msg}`) });
    cursor(this, 'logic', { from: 'now' }).reset(eventsOf(w));
  }

  frame(dt, playing = true) {
    if (!playing) {
      if (this.S) this.restart();
      return [];
    }
    const scene = this.h.scene?.() ?? null;
    const L = scene?.logic;
    if (!L || (!L.rules?.length && !L.scripts?.length)) {
      if (this.S && scene !== this.scene) this.restart();
      return [];
    }
    normalizeLogic(L);
    const sim = this.h.getSim?.();
    const w = sim?.world ?? null;
    if (!this.S || scene !== this.scene) this.begin(scene, w);
    if (w !== this.world) {
      // (a place entered, the world built again: its events from now; the logic's state goes on)
      this.world = w;
      cursor(this, 'logic', { from: 'now' }).reset(eventsOf(w));
    }
    if ('limit' in this.host) this.host.limit = logicLimit(L); // (the scene's time limit for its scripts)
    this.host.sync(L.scripts);
    const news = w ? cursor(this, 'logic', { from: 'now' }).read(w) : [];
    const ctx = {
      place: this.h.place?.() ?? null,
      group: (name) => groupState(w, name),
      object: (name) => objectState(w, name, (id) => getEntry(id)?.name),
      agent: (name) => agentState(w, name),
      player: () => this.h.player?.() ?? null,
    };
    const early = this.host.collect?.() ?? []; // (the worker's answers: their flags before the rules)
    const fx = [...early, ...stepRules(L.rules, this.S, news, dt, ctx), ...this.host.step(news, dt, ctx)];
    for (const e of fx) this.apply(e, w);
    return fx;
  }

  apply(e, w) {
    try {
      if (e.kind === 'say') this.h.say?.(e.text);
      else if (e.kind === 'emit') {
        if (w) (eventsOf(w) ?? (w.events = [])).push({ ...e.event, time: w.time ?? 0 });
      } else if (e.kind === 'world') doAction(e.action, w, this.h);
    } catch (err) {
      console.warn('logic: an action failed:', e, err);
    }
  }

  debug() {
    const S = this.S;
    if (!S) return null;
    const rules = (this.scene?.logic?.rules ?? []).map((r) => ({ id: r.id, text: ruleText(r), fired: S.rules[r.id]?.fired ?? 0, last: Number.isFinite(S.rules[r.id]?.last) ? +S.rules[r.id].last.toFixed(2) : null, off: S.rules[r.id]?.off ?? r.enabled === false }));
    return { t: +S.t.toFixed(2), flags: { ...S.flags }, counters: { ...S.counters }, rules, limitMs: logicLimit(this.scene?.logic), scripts: this.host.status(), trace: S.trace.slice(-50), errors: this.host.errors.slice(-20), sandbox: this.host.collect ? 'worker' : 'page' };
  }
}
