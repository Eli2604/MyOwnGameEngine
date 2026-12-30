// WP-VITEDEV: `npm run dev` starts. Vite bundles vite.config.js and everything it imports with esbuild (local
// files in, node_modules out) before node runs it. The engine's graph (src/physics/, src/sim/, rig files with
// top-level await, import cycles) breaks in esbuild's lazy init wrappers ("Unexpected reserved word"), and a
// shebang script (scripts/credits.mjs, scripts/blendToGlb.mjs) breaks once Vite puts its __dirname line before
// the shebang. So the config's graph stays small: the dev plugins load the heavy modules with import() of a URL.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../', import.meta.url));

// esbuild as Vite 5's bundleConfigFile sets it (platform node, ESM, packages external), the result kept in memory
const bundled = () => build({
  absWorkingDir: ROOT, entryPoints: ['vite.config.js'], bundle: true, platform: 'node', format: 'esm',
  packages: 'external', write: false, metafile: true, logLevel: 'silent', outfile: 'vite.config.bundle.mjs',
});

test('the config bundle holds no engine code: no src/ module, only rules files', async () => {
  const { metafile } = await bundled();
  const inputs = Object.keys(metafile.inputs);
  const code = inputs.filter((f) => f.startsWith('src/') && !f.endsWith('.json'));
  assert.deepEqual(code, [], `vite.config.js pulls engine modules into its bundle (load them with import() of a URL): ${code.slice(0, 8).join(', ')}`);
});

test('the config bundle leaves the shebang scripts and the source import to node', async () => {
  const { metafile } = await bundled();
  const inputs = Object.keys(metafile.inputs);
  for (const f of ['scripts/sourceImport.mjs', 'scripts/credits.mjs', 'scripts/blendToGlb.mjs']) {
    assert.ok(!inputs.includes(f), `${f} is in the config bundle`);
  }
});

test("the config bundle has no esbuild lazy init wrappers (where an await breaks the config)", async () => {
  const { outputFiles } = await bundled();
  const text = outputFiles[0].text;
  assert.ok(!/await init_\w+\(\)/.test(text), "esbuild's lazy init wrappers in the config bundle (an engine module came in)");
});
