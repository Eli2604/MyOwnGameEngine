// The view's GPU context lost (src/ui/pageLife.js watchGpuContext): said over the view with a Reload, gone when
// it comes back; a context let go on purpose (a module closed, the page gone) says nothing.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { watchGpuContext, markReleased } from '../src/ui/pageLife.js';

function fakeWindow() {
  const L = {};
  const body = { kids: [], append(el) { this.kids.push(el); el.parent = this; } };
  const make = () => {
    const el = { style: {}, kids: {}, attrs: {}, setAttribute(k, v) { this.attrs[k] = v; }, remove() { body.kids = body.kids.filter((k) => k !== this); } };
    let html = '';
    Object.defineProperty(el, 'innerHTML', { get: () => html, set: (v) => { html = v; el.kids = { '.gpu-lost-reload': { on: {}, addEventListener(t, f) { this.on[t] = f; } }, '.gpu-lost-wait': { textContent: '' } }; } });
    el.querySelector = (q) => el.kids[q];
    return el;
  };
  return {
    L, body, reloaded: 0,
    document: { body, createElement: make },
    location: { reload() {} },
    addEventListener(t, f) { (L[t] ??= []).push(f); },
    removeEventListener(t, f) { L[t] = (L[t] ?? []).filter((g) => g !== f); },
    fire(t, target) { let prevented = false; for (const f of L[t] ?? []) f({ type: t, target, preventDefault: () => (prevented = true) }); return prevented; },
  };
}
const canvas = () => ({ dataset: {}, isConnected: true, getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 600 }) });

test('a lost view is said, with a Reload; restored, the note goes', () => {
  const W = fakeWindow();
  let reloads = 0;
  const G = watchGpuContext(W, { reloadAfter: 10, reload: () => reloads++ });
  const c = canvas();
  assert.equal(W.fire('webglcontextlost', c), true, 'asked back (preventDefault)');
  assert.equal(W.body.kids.length, 1);
  assert.match(W.body.kids[0].innerHTML, /lost the GPU.*save your scene first/s);
  W.body.kids[0].querySelector('.gpu-lost-reload').on.click();
  assert.equal(reloads, 1);
  W.fire('webglcontextlost', c);
  assert.equal(W.body.kids.length, 1, 'once per canvas');
  W.fire('webglcontextrestored', c);
  assert.equal(W.body.kids.length, 0, 'back: the note gone');
  assert.deepEqual(G.lost(), []);
  G.remove();
});

test('let go on purpose, or not shown: nothing said', () => {
  const W = fakeWindow();
  const G = watchGpuContext(W);
  const c = canvas();
  markReleased({ domElement: c });
  W.fire('webglcontextlost', c);
  const d = { ...canvas(), isConnected: false };
  W.fire('webglcontextlost', d);
  assert.equal(W.body.kids.length, 0);
  G.remove();
  assert.equal(W.L.webglcontextlost.length, 0, 'removed');
});
