import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { ACTIONS, defaults, load, rebind, keyName } from '../src/ui/settings.js';
import { GROUPS, controlRows, groupRows, tableHtml, actionKey } from '../src/ui/helpControls.js';
import { HELP_FOR_MODE, helpTopicFor, isSceneLink, createHelpOverlay, interceptHelpLinks } from '../src/ui/helpOverlay.js';
import { installFakeDom } from './fakeDom.js';
import { TopBar } from '../src/editor/topBar.js';

const root = new URL('../', import.meta.url);
const read = (f) => fs.readFileSync(new URL(f, root), 'utf8');
const help = read('help.html');
const showcase = read('showcase.html');
const helpIds = new Set([...help.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]));
const topics = [...help.matchAll(/<article class="topic" id="([^"]+)">([\s\S]*?)<\/article>/g)].map((m) => ({ id: m[1], html: m[2] }));
const cards = [...showcase.matchAll(/<div class="card" id="([^"]+)">([\s\S]*?)\n\s*<\/div>\r?\n/g)].map((m) => ({ id: m[1], html: m[2] }));

test('every showcase card is a pitch: a title, a few lines, its links and a How to ▸ to its help topic', () => {
  assert.equal(cards.length, 82, 'the 82 cards (GT: + the wine in the face; WP-DOCS: + timeLab, heliTreeFall, carMirrors, terrainWater, forestFloor, diverBubbles)');
  for (const c of cards) {
    assert.match(c.html, /<h3>[^<]+<\/h3>/, c.id);
    assert.ok(!/class="keys"|class="src"|<kbd>/.test(c.html), `${c.id}: no keys or source files on the card (they are in its help)`);
    const paras = [...c.html.matchAll(/<p>(.*?)<\/p>/g)].map((m) => m[1]);
    assert.equal(paras.length, 1, `${c.id}: one short paragraph`);
    const sentences = paras[0].split(/(?<=[.!?])\s+(?=[A-Z])/).length;
    assert.ok(sentences <= 3 && paras[0].length <= 420, `${c.id}: 1–3 short sentences (${sentences}, ${paras[0].length} chars)`);
    const how = /<a class="how" href="\.\/help\.html#([^"]+)">How to ▸<\/a>/.exec(c.html);
    assert.ok(how, `${c.id}: its How to ▸`);
    assert.ok(helpIds.has(how[1]) && topics.some((t) => t.id === how[1]), `${c.id}: its help topic ${how[1]} is there`);
  }
});

test('each card’s help topic has what moved off the card: what you will see, how to, the links, the source files', () => {
  for (const c of cards) {
    const t = topics.find((x) => x.id === c.id);
    assert.ok(t, c.id);
    assert.match(t.html, /<h4>(What you’ll see|What it does|What it has)<\/h4>/, c.id);
    assert.match(t.html, /<h4>Open it<\/h4>/, c.id);
    assert.ok(t.html.includes(`./showcase.html#${c.id}`), `${c.id}: back to its card`);
    // the card's own links are in the topic too
    for (const [, href] of c.html.matchAll(/href="(\.\/[^"#]*\?[^"]*)"/g)) assert.ok(t.html.includes(`href="${href}"`), `${c.id}: ${href}`);
    if (c.id !== 'game-menu') assert.match(t.html, /<h4>Source files<\/h4>\s*<p class="src">[^<]+<\/p>/, `${c.id}: the source files, last`);
  }
});

test('every link to a topic is to one that exists (in the help, the showcase, the editor’s modes)', () => {
  const ids = (s, re) => [...s.matchAll(re)].map((m) => decodeURIComponent(m[1]));
  for (const id of ids(help, /href="#([^"]+)"/g)) assert.ok(helpIds.has(id), `help.html#${id}`);
  for (const id of ids(showcase, /href="\.\/help\.html#([^"]+)"/g)) assert.ok(helpIds.has(id), `showcase → help.html#${id}`);
  const cardIds = new Set(cards.map((c) => c.id));
  for (const id of ids(help, /href="\.\/showcase\.html#([^"]+)"/g)) assert.ok(cardIds.has(id), `help → showcase.html#${id}`);
  for (const m of ['play', 'edit', 'terrain', 'camp', 'rig', 'groups', 'objects', 'story']) assert.ok(helpIds.has(HELP_FOR_MODE[m]), `the ${m} mode's topic`);
  for (const id of ['start', 'controls-move', 'editor-movie', 'editor-overview', 'editor-keys']) assert.ok(helpIds.has(id), id);
  assert.equal(helpTopicFor({ mode: 'edit' }), 'editor-edit');
  assert.equal(helpTopicFor({ mode: 'play', walking: true }), 'controls-move');
  assert.equal(helpTopicFor({ mode: 'edit', movie: true }), 'editor-movie');
  assert.equal(helpTopicFor({ mode: 'rig', movie: true }), 'editor-rig');
  assert.equal(helpTopicFor({}), 'start');
  // topic ids unique
  assert.equal(new Set(topics.map((t) => t.id)).size, topics.length);
});

test('the controls tables are built from the bindings: every group, every action, the keys as rebound', () => {
  for (const g of GROUPS) assert.ok(help.includes(`data-controls="${g}"`), `a table for ${g}`);
  for (const m of help.matchAll(/data-actions="([^"]+)"/g)) for (const id of m[1].split(',')) assert.ok(ACTIONS.some((a) => a.id === id), id);
  for (const m of help.matchAll(/<kbd data-action="([^"]+)">/g)) assert.ok(ACTIONS.some((a) => a.id === m[1]), m[1]);
  const D = defaults();
  const rows = controlRows(D);
  assert.deepEqual(rows.map((r) => r.id), ACTIONS.map((a) => a.id));
  for (const [i, a] of ACTIONS.entries()) {
    assert.equal(rows[i].label, a.label);
    assert.deepEqual(rows[i].keys, a.keys.slice(0, 2).map(keyName));
    assert.equal(rows[i].changed, false);
  }
  assert.equal(groupRows(D, 'Game').map((r) => r.id).join(), ACTIONS.filter((a) => a.group === 'Game').map((a) => a.id).join());
  // rebound: the table says the new key and the default it had
  rebind(D, 'help', 'F4');
  const h = controlRows(D, ['help'])[0];
  assert.deepEqual(h.keys, ['F4']);
  assert.ok(h.changed);
  assert.equal(actionKey(D, 'help'), 'F4');
  assert.match(tableHtml([h]), /<kbd>F4<\/kbd> <span class="was">\(default F1\)<\/span>/);
});

test('F1 is the help, and nothing else; the scene information moved to F2; no key or button does two things', () => {
  const D = defaults();
  assert.deepEqual(D.controls.keys.help, ['F1']);
  assert.deepEqual(D.controls.keys.info, ['F2']);
  const seen = new Map();
  for (const [id, list] of Object.entries(D.controls.keys))
    for (const k of list) {
      assert.ok(!seen.has(k), `${k}: ${seen.get(k)} and ${id}`);
      seen.set(k, id);
    }
  assert.equal(seen.get('F1'), 'help');
  const pads = Object.entries(D.controls.pad).filter(([, b]) => b != null);
  assert.equal(new Set(pads.map(([, b]) => String(b))).size, pads.length, 'gamepad buttons unique');
  // settings saved before the help: its F1 to the help, the information to F2
  const store = (v) => ({ getItem: () => JSON.stringify(v) });
  const old = defaults();
  delete old.controls.keys.help;
  old.controls.keys.info = ['F1'];
  const s = load(store(old));
  assert.deepEqual(s.controls.keys.help, ['F1']);
  assert.deepEqual(s.controls.keys.info, ['F2']);
  // …but F2 taken by the player: the information left without a key
  old.controls.keys.profiler = ['F2'];
  assert.deepEqual(load(store(old)).controls.keys.info, []);
  // saved after: as it was
  const now = defaults();
  now.controls.keys.help = ['F10'];
  assert.deepEqual(load(store(now)).controls.keys.help, ['F10']);
});

/** A page with a body, listeners and frames, enough for the overlay. */
function fakePage(path = '/index.html') {
  const L = {};
  const els = [];
  const mk = (tag) => {
    const el = { tag, style: {}, attrs: {}, children: [], ev: {}, setAttribute(k, v) { this.attrs[k] = v; }, appendChild(c) { this.children.push(c); }, addEventListener(k, f) { this.ev[k] = f; }, focus() {} };
    if (tag === 'iframe') el.contentWindow = { location: { hash: '' }, focus() {} };
    els.push(el);
    return el;
  };
  const win = { location: { pathname: path, href: null, hash: '' }, opened: [], open(u, t) { this.opened.push([u, t]); }, addEventListener: (k, f) => (L[k] = f), focus() {} };
  const doc = { body: { appendChild() {} }, createElement: mk, addEventListener: (k, f) => (L['doc:' + k] = f) };
  return { win, doc, L, els };
}

test('the help over the page: opened on a topic, its links to scenes opened by the page under it, closed by Esc', () => {
  const P = fakePage();
  const scenes = [];
  const ov = createHelpOverlay({ win: P.win, doc: P.doc, onScene: (s) => scenes.push(s) });
  assert.equal(ov.open('editor-terrain'), 'editor-terrain');
  assert.equal(ov.frame.src, './help.html?embed=1#editor-terrain');
  assert.ok(ov.isOpen && ov.box.style.display === 'block');
  ov.open('controls-move');
  assert.equal(ov.frame.contentWindow.location.hash, 'controls-move', 'open already: to the topic');
  // a scene link from the help: the page opens it, the help closes
  P.L.message({ source: ov.frame.contentWindow, data: { type: 'help:link', href: './?scenario=crag&walk=1' } });
  assert.deepEqual(scenes, ['?scenario=crag&walk=1']);
  assert.ok(!ov.isOpen);
  // the showcase from the editor: a tab of its own
  ov.open();
  P.L.message({ source: ov.frame.contentWindow, data: { type: 'help:link', href: './showcase.html#crag' } });
  assert.deepEqual(P.win.opened, [['./showcase.html#crag', '_blank']]);
  // a message from elsewhere: ignored
  ov.open();
  P.L.message({ source: {}, data: { type: 'help:close' } });
  assert.ok(ov.isOpen);
  P.L.message({ source: ov.frame.contentWindow, data: { type: 'help:close' } });
  assert.ok(!ov.isOpen);
  ov.open();
  P.L.keydown({ key: 'Escape', preventDefault() {}, stopImmediatePropagation() {} });
  assert.ok(!ov.isOpen, 'Esc closes it');
  assert.equal(ov.toggle('start'), 'start');
  assert.equal(ov.toggle('start'), null);
  assert.ok(isSceneLink('./?scenario=x') && isSceneLink('./index.html?mode=edit') && !isSceneLink('./help.html#x') && !isSceneLink('./faces.html'));
});

test('in the showcase: a help link opens the help over the cards; its link to a card scrolls to it', () => {
  const P = fakePage('/showcase.html');
  const ov = createHelpOverlay({ win: P.win, doc: P.doc, onScene: () => {} });
  interceptHelpLinks(P.doc, ov);
  const click = (href, mods = {}) => {
    const e = { button: 0, ...mods, defaultPrevented: false, preventDefault() { this.defaultPrevented = true; }, target: { closest: () => ({ getAttribute: () => href }) } };
    P.L['doc:click'](e);
    return e;
  };
  assert.ok(click('./help.html#crag').defaultPrevented);
  assert.equal(ov.topic, 'crag');
  ov.close();
  assert.ok(!click('./?scenario=crag').defaultPrevented, 'a scene link: the showcase host’s');
  assert.ok(!click('./help.html#crag', { ctrlKey: true }).defaultPrevented, 'Ctrl: a tab of its own');
  ov.open('crag');
  P.L.message({ source: ov.frame.contentWindow, data: { type: 'help:link', href: './showcase.html#crag' } });
  assert.equal(P.win.location.hash, '#crag');
  assert.deepEqual(P.win.opened, []);
});

test('the editor’s top bar: ? Help at the end of the top row', () => {
  installFakeDom();
  let n = 0;
  const bar = new TopBar({ onHelp: () => n++ });
  const b = bar.top.querySelector('.help');
  assert.ok(b, 'the button');
  assert.equal(b.textContent, '? Help');
  assert.equal(bar.top.children.at(-1), b, 'last in the row');
  b.click();
  assert.equal(n, 1);
});
