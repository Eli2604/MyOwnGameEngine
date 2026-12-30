// FEAT-234 SL-0: the layering rules of src/'s layout (docs/engine/src-layout.md §1), checked on the imports.
// Each rule starts from the violations known today (EXCEPTIONS): that list may only shrink. A new violation fails;
// so does an exception that is fixed but still listed (take it out of the list).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync, writeFileSync } from 'node:fs';
import { posix } from 'node:path';

const ROOT = new URL('../', import.meta.url);
const files = (dir) => {
  const out = [];
  for (const e of readdirSync(new URL(`${dir}/`, ROOT), { withFileTypes: true })) {
    if (e.isDirectory()) out.push(...files(`${dir}/${e.name}`));
    else if (/\.m?js$/.test(e.name)) out.push(`${dir}/${e.name}`);
  }
  return out;
};
const SRC = files('src');

const STATIC_RES = [/\b(?:import|export)\s[^'"`;]*?from\s*['"]([^'"]+)['"]/g, /\bimport\s*['"]([^'"]+)['"]/g,
  /new URL\(\s*['"]([^'"]+)['"]\s*,\s*import\.meta\.url/g];
const DYNAMIC_RES = [/\bimport\(\s*(?:\/\*[^*]*\*\/\s*)?['"]([^'"]+)['"]\s*\)/g];
/** The modules a file names through the given patterns, repo-relative. */
const refsOf = (file, res) => {
  const text = readFileSync(new URL(file, ROOT), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`\\])\/\/.*$/gm, '$1'); // comments out
  const specs = [];
  for (const re of res) for (const m of text.matchAll(re)) specs.push(m[1]);
  return specs.filter((s) => s.startsWith('.')).map((s) => posix.normalize(posix.join(posix.dirname(file), s)));
};
/** Every module a file imports (static, export … from, import(), new URL('…', import.meta.url)), repo-relative. */
const importsOf = (file) => refsOf(file, [...STATIC_RES, ...DYNAMIC_RES]);
/** What a file imports at load (not by import()). */
const staticImportsOf = (file) => refsOf(file, STATIC_RES);
/** What a file loads by import(). */
const dynamicImportsOf = (file) => refsOf(file, DYNAMIC_RES);

// src/main.js imports nothing from editor/, no exception (the user's rule, 2026-12-30; WP-EDITORSPLIT): it loads the Editor
// with import('./editor/editor.js') and nothing else of editor/. That one dynamic import is the rule's only allowance.
const MAIN = 'src/main.js';
const MAIN_EDITOR_LOAD = 'src/editor/editor.js';
const allowed = (f, to) => f === MAIN && to === MAIN_EDITOR_LOAD && !staticImportsOf(MAIN).includes(to);
const top = (p) => p.startsWith('src/') ? p.slice(4).split('/')[0] : p.split('/')[0];
const within = (p, dirs) => dirs.some((d) => p.startsWith(`src/${d}/`));

const RULES = {
  // the simulation core and the physics draw nothing and know no editor, UI or scene builder
  'sim/ and physics/ import nothing from render/, models/, editor/, ui/': (f, to) =>
    within(f, ['sim', 'physics']) && within(to, ['render', 'models', 'editor', 'ui']),
  // the physics is below the vehicles and the world: a hull's floating knows no vessel's layout
  'physics/ imports nothing from vehicles/, world/, ai/, player/': (f, to) =>
    within(f, ['physics']) && within(to, ['vehicles', 'world', 'ai', 'player']),
  // the runtime never imports the editor (the editor's own folders and the editor UI still living elsewhere excepted)
  'runtime never imports editor/': (f, to) =>
    !within(f, ['editor']) && within(to, ['editor']) && !allowed(f, to),
  // the engine reads content (public/) through files/ only: no engine module imports a scene, rig or library file
  'only files/ imports public/': (f, to) =>
    !within(f, ['files']) && to.startsWith('public/'),
  // the vehicles, the world's transport (networks, services) and life, the player: engine code, no scene builder's exports (models/);
  // the world's generators (world/gen/) build scene models: theirs to use
  'vehicles/, world/ (not gen/), player/ import nothing from models/': (f, to) =>
    within(f, ['vehicles', 'world', 'player']) && !within(f, ['world/gen']) && within(to, ['models']),
};

// The violations known on 2026-12-23 and the place folders not yet moved: test/fixtures/srcLayout.exceptions.json.
// Both lists only shrink. A move renames a listed file: rewrite the list with
//   SRC_LAYOUT_WRITE=1 node test/srcLayout.test.js
// and check in its diff that only paths changed (never to hide a new violation).
const FIXTURE = new URL('test/fixtures/srcLayout.exceptions.json', ROOT);
const KNOWN = JSON.parse(readFileSync(FIXTURE, 'utf8'));
const EXCEPTIONS = new Set(KNOWN.violations);

// Folders under src/ named after one place or thing (src-layout.md §0): moved out by SL-1.
const PLACE_FOLDERS = ['ship', 'sub', 'voyage', 'rail', 'walk', 'city', 'camp', 'data', 'groups', 'harbour'];
const PLACE_FOLDERS_LEFT = new Set(KNOWN.placeFoldersLeft);

// Leaks src-layout.md §0 names that an import rule does not catch (kept here so they are not forgotten):
//   sim/kraken.js PREY is patched by vehicles/ship/register.js (the kraken should read a generic vessel interface);
//   vehicles/sub/* use the frigate's internals (physics/floating/hullDynamics mulv, frigateWorld floorAt,
//   ai/nations, ai/commanders/battle visibility); world/gen/city/layout.js imports world/transport/rail/plan.js.

const violations = () => {
  const out = [];
  for (const f of SRC) for (const to of importsOf(f)) {
    for (const [rule, broken] of Object.entries(RULES)) if (broken(f, to)) out.push(`${rule}: ${f} -> ${to}`);
  }
  return [...new Set(out)].sort();
};

const presentPlaces = () => PLACE_FOLDERS.filter((d) => existsSync(new URL(`src/${d}/`, ROOT))
  && readdirSync(new URL(`src/${d}/`, ROOT)).length);
if (process.env.SRC_LAYOUT_WRITE) {
  writeFileSync(FIXTURE, JSON.stringify({ violations: violations(), placeFoldersLeft: presentPlaces() }, null, 2) + '\n');
}

test('src/ layering: no new violation of the rules', () => {
  const fresh = violations().filter((v) => !EXCEPTIONS.has(v));
  assert.deepEqual(fresh, [], 'a new layering violation (src-layout.md §1)');
});

test('src/ layering: every listed exception still exists (take the fixed ones out)', () => {
  const now = new Set(violations());
  assert.deepEqual([...EXCEPTIONS].filter((v) => !now.has(v)), [], 'fixed: remove from EXCEPTIONS');
});

test('src/: no folder named after one place or thing', () => {
  const present = presentPlaces();
  assert.deepEqual(present.filter((d) => !PLACE_FOLDERS_LEFT.has(d)), [], 'a place folder under src/');
  assert.deepEqual([...PLACE_FOLDERS_LEFT].filter((d) => !present.includes(d)), [], 'moved: remove from PLACE_FOLDERS_LEFT');
});

test('src/main.js imports nothing from editor/: no static import, only the Editor by import() (WP-EDITORSPLIT)', () => {
  assert.deepEqual(staticImportsOf(MAIN).filter((to) => within(to, ['editor'])), [], 'main.js: a static import of editor/ (load it with import())');
  assert.deepEqual([...new Set(dynamicImportsOf(MAIN).filter((to) => within(to, ['editor'])))], [MAIN_EDITOR_LOAD], "main.js loads the Editor with import('./editor/editor.js') and nothing else of editor/");
  assert.ok(!KNOWN.violations.some((v) => v.includes(`: ${MAIN} -> `) && v.includes('src/editor/')), 'main.js has no exception for editor/ in the fixture');
});

test('the import reader sees every kind of reference', () => {
  assert.ok(top('src/sim/x.js') === 'sim');
  const all = SRC.flatMap(importsOf);
  assert.ok(all.some((p) => p.endsWith('.worker.js')), 'new URL(worker, import.meta.url)');
  assert.ok(all.some((p) => p.endsWith('.json')), "with { type: 'json' }");
});
