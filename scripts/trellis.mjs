/**
 * Start the local 3D model server (FEAT-4): trellis.cpp's trellis-server (TRELLIS.2 on this machine's
 * GPU by Vulkan) on 127.0.0.1:8080, for 📦 Objects › Import/Export › A photo to 3D › A full 3D model.
 *
 *   npm run trellis [-- --port 8080 --res 512 --weights q4 --no-matte]
 *
 * Beside it, in this process, the matte service (scripts/matte.mjs, 127.0.0.1:8081): BiRefNet in node, which
 * the editor asks to take a photo's background off first (trellis.cpp's own BiRefNet fails on AMD iGPUs);
 * --no-matte leaves it out (it needs the optional dependency @huggingface/transformers).
 *
 * Where it looks (docs/engine/local-3d-generation.md): TRELLIS_HOME (default ~/tools/trellis-cpp) holding
 *   <version>/vulkan/trellis-server(.exe)   the release's Vulkan build (the newest version folder)
 *   models/<weights>/*.gguf                 ilintar/trellis2-gguf's set (q4: 6.6 GB; q8; or the full one)
 * Not in the repo: the binaries and the weights are downloaded once (the doc says how).
 */
import { spawn } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

const argv = process.argv.slice(2);
const arg = (k, d) => {
  const i = argv.indexOf(k);
  return i >= 0 ? argv[i + 1] : d;
};
const home = process.env.TRELLIS_HOME || join(homedir(), 'tools', 'trellis-cpp');
const port = arg('--port', '8080');
const res = arg('--res', '512');
const weights = arg('--weights', 'q4');
const exe = process.platform === 'win32' ? 'trellis-server.exe' : 'trellis-server';

const fail = (m) => {
  process.stderr.write(`[trellis] ${m}\n  See docs/engine/local-3d-generation.md.\n`);
  process.exit(1);
};
if (!existsSync(home)) fail(`No trellis.cpp at ${home} (set TRELLIS_HOME).`);
// (the newest version folder with a Vulkan build: v0.8.1 before v0.8.0)
const versions = readdirSync(home)
  .filter((d) => /^v\d/.test(d) && existsSync(join(home, d, 'vulkan', exe)))
  .sort((a, b) => b.localeCompare(a, undefined, { numeric: true }));
if (!versions.length) fail(`No <version>/vulkan/${exe} under ${home}.`);
const server = join(home, versions[0], 'vulkan', exe);
const models = join(home, 'models', weights);
for (const f of ['dinov3', 'ss_flow', 'ss_dec', `shape_flow_${res === '512' ? 512 : 1024}`, 'shape_dec', `tex_flow_${res === '512' ? 512 : 1024}`, 'tex_dec'])
  if (!existsSync(join(models, `${f}.gguf`))) fail(`Missing ${f}.gguf in ${models}.`);

process.stdout.write(`[trellis] ${server}\n[trellis] weights ${models}, http://127.0.0.1:${port} (res ${res})\n`);
const p = spawn(server, ['--host', '127.0.0.1', '--port', port, '--models', models, '--res', res, '--require-gpu'], { stdio: 'inherit' });
p.on('exit', (code) => process.exit(code ?? 0));
if (!process.argv.includes('--no-matte')) {
  const { startMatteServer } = await import('./matte.mjs');
  startMatteServer();
}
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => p.kill(s));
