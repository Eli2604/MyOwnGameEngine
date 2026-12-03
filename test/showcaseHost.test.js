import { test } from 'node:test';
import assert from 'node:assert/strict';
globalThis.window = { __noShowcaseHost: true }; // (the module installs itself only in a real page)
const { createShowcaseHost } = await import('../src/ui/showcaseHost.js');
delete globalThis.window;

/** A page with the showcase's cards, the history, timers run by hand, and a game page in the frame. */
function page(search = '') {
  const timers = [];
  const listeners = {};
  const classes = new Set();
  const children = [];
  const opened = [];
  // the game's page in the frame (main.js window.fire): one page, its scenes opened in it
  const fire = {
    loads: 1, paused: false, settling: false, scenes: [],
    openPage: async (s) => {
      if (/scenario=intro/.test(s)) return false; // (a film: a page of its own)
      fire.scenes.push(s);
      return true;
    },
    pausePage: (on) => (fire.paused = on),
  };
  const mk = (tag) => {
    const el = { tag, ev: {}, attrs: {}, focus() {}, setAttribute(k, v) { this.attrs[k] = v; }, addEventListener(k, f) { this.ev[k] = f; } };
    if (tag === 'iframe') {
      Object.defineProperty(el, 'src', { set(v) { el._src = v; opened.push(v); el.contentWindow = { fire }; queueMicrotask(() => el.ev.load?.()); }, get() { return el._src; } });
    }
    return el;
  };
  const win = {
    location: { search, href: null },
    history: {
      stack: [],
      pushState(s, _, u) { this.stack.push([s, u]); },
      replaceState(s, _, u) { this.now = [s, u]; },
      back() { this.stack.pop(); const top = this.stack[this.stack.length - 1]; listeners.popstate?.({ state: top ? top[0] : {} }); },
    },
    setTimeout: (f) => timers.push(f),
    addEventListener: (k, f) => (listeners[k] = f),
    performance: { now: () => 0 },
  };
  const doc = {
    body: { classList: { toggle: (c, on) => (on ? classes.add(c) : classes.delete(c)), has: (c) => classes.has(c) }, appendChild: (c) => children.push(c) },
    createElement: mk,
    addEventListener: (k, f) => (listeners['doc:' + k] = f),
  };
  const click = (href, mods = {}) => {
    const e = { button: 0, ...mods, defaultPrevented: false, preventDefault() { this.defaultPrevented = true; }, target: { closest: () => ({ getAttribute: () => href }) } };
    listeners['doc:click'](e);
    return e;
  };
  const tick = async () => {
    for (let k = 0; k < 5; k++) {
      while (timers.length) timers.shift()();
      await new Promise((r) => setImmediate(r));
    }
  };
  return { win, doc, fire, opened, classes, click, tick, listeners };
}

test('the showcase opens its scenes in one page that stays loaded: warmed up first, each card switched in it, the address kept, Back to the cards', async () => {
  const P = page();
  const host = createShowcaseHost({ win: P.win, doc: P.doc });
  await P.tick();
  // the game's page loaded once in the background, with the warm-up scene, then held still
  assert.deepEqual(P.opened, ['./index.html?warm=1']);
  assert.equal(P.fire.paused, true, 'the warm-up held still behind the cards');
  // a card: opened in that page (no new page), shown, in the address
  const e = P.click('./?scenario=crag');
  assert.ok(e.defaultPrevented, 'not a page load');
  await P.tick();
  assert.deepEqual(P.fire.scenes, ['?scenario=crag']);
  assert.ok(P.classes.has('playing') && !P.fire.paused);
  assert.deepEqual(P.win.history.stack.at(-1), [{ scene: '?scenario=crag' }, 'showcase.html?scenario=crag']);
  // Back: the cards again, the scene held still; another card: the same page again
  P.win.history.back();
  await P.tick();
  assert.ok(!P.classes.has('playing') && P.fire.paused);
  P.click('./?scenario=winterMorning&walk=1');
  await P.tick();
  assert.deepEqual(P.fire.scenes, ['?scenario=crag', '?scenario=winterMorning&walk=1']);
  assert.equal(P.opened.length, 1, 'one page for all of them');
  assert.equal(host.timings.length, 2);
  // a film needs a page of its own: as before; a link opened in a new tab and another page's link are left alone
  P.click('./?scenario=intro');
  await P.tick();
  assert.equal(P.win.location.href, './index.html?scenario=intro');
  assert.equal(P.click('./?scenario=crag', { ctrlKey: true }).defaultPrevented, false);
  assert.equal(P.click('./rig.html?tab=skills').defaultPrevented, false);
  // the help's links (a card's How to ▸, the Help entries) are not the host's: the help opens over the cards (ui/helpOverlay.js)
  assert.equal(P.click('./help.html#crag').defaultPrevented, false);
  assert.equal(P.click('./help.html').defaultPrevented, false);
});

test('showcase.html?scenario=… opened directly starts in that scene (the frame loads it, no warm-up)', async () => {
  const P = page('?scenario=crag');
  createShowcaseHost({ win: P.win, doc: P.doc });
  await P.tick();
  assert.deepEqual(P.opened, ['./index.html?scenario=crag']);
  assert.ok(P.classes.has('playing'));
});
