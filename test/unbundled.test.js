import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

// The app runs unbundled too (scripts/serve.mjs, where esbuild may not run): the browser loads
// src/ as it is, so nothing in it may lean on Vite's transforms (import.meta.glob, .env) or on
// node only (a require in sync). The Port city's city stood empty that way: its builder came by
// a glob.
const SRC = fileURLToPath(new URL('../src/', import.meta.url));
const files = (d) => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(join(d, e.name)) : /\.js$/.test(e.name) ? [join(d, e.name)] : []));

test('src/ loads without a bundler: no import.meta.glob or import.meta.env, no require', () => {
  const bad = [];
  for (const f of files(SRC)) {
    // (comments left out)
    const code = readFileSync(f, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/.*$/gm, '$1');
    // (node's built-ins are allowed behind the node check the file readers share: in a browser `process` is not there,
    // so they never run; a require or a builtin reached in a browser path is what broke the Port city)
    const guarded = /typeof process\.getBuiltinModule === 'function'/.test(code);
    if (/import\.meta\.(glob|env)\b|\bcreateRequire\b/.test(code) || (!guarded && /getBuiltinModule/.test(code))) bad.push(f.slice(SRC.length));
  }
  assert.deepEqual(bad, []);
});

test('the Port city world: its city is built (its buildings, its life), not left empty', async () => {
  const { SCENARIOS } = await import('../src/scenarios.js');
  const city = SCENARIOS.portCity.zones.city;
  assert.equal(city.name, 'City');
  assert.ok(city.objects.filter((o) => o.type === 'cityBuilding').length > 50);
  assert.ok(city.city?.layout);
});
