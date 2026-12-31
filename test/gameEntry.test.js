// FEAT-234 (WP-EDITORSPLIT2): a game loads no editor. The game's entry (src/main.js) and Play's shell (ui/playShell.js)
// reach no src/editor/ file through their static imports; main.js names editor/ in one place only, loadEditor (called at
// the start when the page is no game page, else when the editor is first asked for); and even with every import()
// followed, the runtime reaches editor/ through that one call only. docs/engine/src-layout.md, docs/engine/editor/editor-internals.md.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { posix } from 'node:path';
import { gamePage } from '../src/ui/playShell.js';

const ROOT = new URL('../', import.meta.url);
const STATIC_RES = [/\b(?:import|export)\s[^'"`;]*?from\s*['"]([^'"]+)['"]/g, /\bimport\s*['"]([^'"]+)['"]/g,
  /new URL\(\s*['"]([^'"]+)['"]\s*,\s*import\.meta\.url/g];
const DYNAMIC_RES = [/\bimport\(\s*(?:\/\*[^*]*\*\/\s*)?['"]([^'"]+)['"]\s*\)/g];
const textOf = (file) => readFileSync(new URL(file, ROOT), 'utf8')
  .replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`\\])\/\/.*$/gm, '$1'); // comments out
const refsOf = (file, res) => {
  const text = textOf(file);
  const specs = [];
  for (const re of res) for (const m of text.matchAll(re)) specs.push(m[1]);
  return specs.filter((s) => s.startsWith('.')).map((s) => posix.normalize(posix.join(posix.dirname(file), s)));
};
/** Every module reached from the entries (through the given patterns), with the file that first reached it. */
function graph(entries, res, skip = () => false) {
  const from = new Map(entries.map((e) => [e, null]));
  const queue = [...entries];
  while (queue.length) {
    const f = queue.shift();
    if (!/\.m?js$/.test(f) || !existsSync(new URL(f, ROOT))) continue;
    for (const to of refsOf(f, res)) {
      if (from.has(to) || skip(f, to)) continue;
      from.set(to, f);
      queue.push(to);
    }
  }
  return from;
}
const chain = (from, f) => {
  const out = [f];
  for (let p = from.get(f); p; p = from.get(p)) out.push(p);
  return out.reverse().join(' → ');
};
const editorFiles = (from) => [...from.keys()].filter((f) => f.startsWith('src/editor/')).map((f) => chain(from, f));

const MAIN = 'src/main.js';
const SHELL = 'src/ui/playShell.js';

test('a game entry statically imports no src/editor/ file (main.js, Play\'s shell)', () => {
  const g = graph([MAIN, SHELL], STATIC_RES);
  assert.ok(g.size > 500, `the reader follows the imports (${g.size} modules)`);
  assert.deepEqual(editorFiles(g), [], 'reached src/editor/ at load');
});

test('Play\'s shell reaches no src/editor/ file, not even by import()', () => {
  assert.deepEqual(editorFiles(graph([SHELL], [...STATIC_RES, ...DYNAMIC_RES])), [], 'ui/playShell.js reaches editor/');
});

test('main.js reaches editor/ only by loadEditor\'s import(\'./editor/editor.js\'), every import() followed', () => {
  const text = textOf(MAIN);
  const names = [...text.matchAll(/['"`]\.\/editor\/[^'"`]+['"`]/g)].map((m) => m[0]);
  assert.deepEqual(names, ["'./editor/editor.js'"], 'main.js names editor/ once');
  assert.match(text, /const loadEditor = \(\) => import\('\.\/editor\/editor\.js'\);/, 'that once is loadEditor');
  // (the start loads it only when the page is no game page: GAME.play false)
  assert.match(text, /GAME\.play \? null : \(await loadEditor\(\)\)\.Editor/, 'the start loads the editor only off a game page');
  const g = graph([MAIN], [...STATIC_RES, ...DYNAMIC_RES], (f, to) => f === MAIN && to === 'src/editor/editor.js');
  assert.deepEqual(editorFiles(g), [], 'the runtime reaches editor/ some other way');
});

test('gamePage: <html data-game> plays without the editor; ?play=1 plays, the editor on demand; else the editor', () => {
  assert.deepEqual(gamePage('', { dataset: { game: '' } }), { play: true, editable: false });
  assert.deepEqual(gamePage('?play=1', { dataset: { game: '' } }), { play: true, editable: false });
  assert.deepEqual(gamePage('?play=1&scenario=fantasy', { dataset: {} }), { play: true, editable: true });
  assert.deepEqual(gamePage('?scenario=fantasy', { dataset: {} }), { play: false, editable: true });
  assert.deepEqual(gamePage('?mode=rig&play=walk', { dataset: {} }), { play: false, editable: true }, "the Rig's ?play=<clip> is no game page");
  assert.deepEqual(gamePage('', undefined), { play: false, editable: true });
});
