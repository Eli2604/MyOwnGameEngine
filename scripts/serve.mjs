#!/usr/bin/env node
/**
 * The app without a bundler: a small static server for the source as it is.
 *
 * `npm run dev` (Vite) needs esbuild's executable; where a machine's policy does not let it run
 * (spawn EPERM, "access denied"), this serves the same pages: the browser loads the ES modules
 * straight from src/, and an import map (added to each HTML page as it is sent) points the bare
 * imports at node_modules: 'three', 'three/webgpu', 'three/tsl', 'three/addons/…', 'three/examples/…', 'lil-gui'. The module
 * workers (operator/sculpt.worker.js, sim/prebuild.worker.js) import nothing bare, so they need
 * no map. Nothing is built or written, unless asked; a file the browser has is checked (its etag:
 * its size and time) and not sent again while unchanged:
 *
 *   node scripts/serve.mjs [port]      (npm run serve; default port 5173)
 *   then http://localhost:5173/?scenario=temple&walk=1
 *
 *   node scripts/serve.mjs [port] --dev-save
 *     (dev only, opt in) the Rig's "⇪ To the project" may write the project's shipped
 *     animations: POST /__dev/clips with the library as JSON writes src/files/clips.js and nothing
 *     else (scripts/clipData.mjs). Only from this machine (a loopback address, the Host header
 *     localhost or 127.0.0.1, the request's Origin this server), JSON of at most 8 MB, checked as
 *     the game loads it. GET /__dev/clips says whether it is on (the Rig downloads the file
 *     otherwise: put it in with `node scripts/clips.mjs merge clips.json`).
 *     POST /__dev/objects writes 📦 Objects (scripts/devObjects.mjs); POST /__dev/rules a rules file's part the
 *     editors make for the project, the face's emotions (WP-FACEEDIT: scripts/devRules.mjs); POST
 *     /__dev/picture-run the editor's edits into a person-from-a-picture run (FEAT-478: scripts/devObjects.mjs).
 */
import http from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const ARGS = process.argv.slice(2);
const DEV_SAVE = ARGS.includes('--dev-save') || process.env.FIRESIM_DEV_SAVE === '1';
const PORT = Number(ARGS.find((a) => /^\d+$/.test(a)) ?? process.env.PORT ?? 5173);
const LOOPBACK = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);
const LOCAL_HOST = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i;

/** POST /__dev/clips (--dev-save): the library into src/files/clips.js, from this machine only. */
async function devClips(req, res) {
  const say = (code, o) => res.writeHead(code, { 'content-type': 'application/json', 'cache-control': 'no-store' }).end(JSON.stringify(o));
  if (!DEV_SAVE) return say(404, { enabled: false });
  const host = req.headers.host ?? '';
  const origin = req.headers.origin;
  if (!LOOPBACK.has(req.socket.remoteAddress) || !LOCAL_HOST.test(host) || (origin && origin !== `http://${host}`)) return say(403, { error: 'only from this machine' });
  if (req.method === 'GET') return say(200, { enabled: true });
  if (req.method !== 'POST' || !/^application\/json/i.test(req.headers['content-type'] ?? '')) return say(405, { error: 'POST JSON' });
  let size = 0;
  const parts = [];
  for await (const c of req) {
    size += c.length;
    if (size > 8 << 20) return say(413, { error: 'too large' });
    parts.push(c);
  }
  try {
    const { libraryOf, writeClips, CLIPS_FILE } = await import('./clipData.mjs');
    const { normalizeLibrary } = await import('../src/ai/customAnims.js');
    const L = normalizeLibrary(libraryOf(Buffer.concat(parts).toString('utf8')));
    await writeClips(CLIPS_FILE, L);
    return say(200, { written: 'src/files/clips.js', clips: Object.keys(L.clips).length, overrides: Object.keys(L.overrides).length });
  } catch (e) {
    return say(400, { error: String(e?.message ?? e) });
  }
}

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.bin': 'application/octet-stream',
  '.bake': 'application/octet-stream',
  '.gltf': 'model/gltf+json',
  '.glb': 'model/gltf-binary',
  '.wasm': 'application/wasm',
  '.woff2': 'font/woff2',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
};

const IMPORT_MAP = {
  imports: {
    three: '/node_modules/three/build/three.module.js',
    // (the WebGPU path, render/gpuPath.js: three's WebGPURenderer and TSL; both share three.core.js with three.module.js)
    'three/webgpu': '/node_modules/three/build/three.webgpu.js',
    'three/tsl': '/node_modules/three/build/three.tsl.js',
    'three/addons/': '/node_modules/three/examples/jsm/',
    'three/examples/': '/node_modules/three/examples/',
    'lil-gui': '/node_modules/lil-gui/dist/lil-gui.esm.js',
    'threejs-tree-gen': '/src/vendor/threejs-tree-gen/src/index.js',
  },
};
const MAP_TAG = `<script type="importmap">${JSON.stringify(IMPORT_MAP)}</script>`;

/** The page with the import map before its first script (an import map must come first). */
function withImportMap(html) {
  if (html.includes('type="importmap"')) return html;
  const i = html.search(/<script\b/i);
  return i < 0 ? html.replace(/<\/head>/i, `${MAP_TAG}</head>`) : html.slice(0, i) + MAP_TAG + '\n    ' + html.slice(i);
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://${req.headers.host ?? 'localhost'}`);
    if (url.pathname === '/__dev/clips') return await devClips(req, res);
    // (📦 Objects saved to the project, --dev-save: public/library/objects/, scripts/devObjects.mjs)
    if (url.pathname === '/__dev/objects') {
      if (!DEV_SAVE) return void res.writeHead(404, { 'content-type': 'application/json' }).end('{"enabled":false}');
      const { devObjectsHandler } = await import('./devObjects.mjs');
      return await devObjectsHandler(ROOT)(req, res);
    }
    // (WP-SHELLWORLD: the local library, local-assets/library/: a picture's shell kept by personFromPicture.mjs --shell; this machine only)
    if (url.pathname.startsWith('/__dev/local-library/')) {
      const { localLibraryHandler } = await import('./devObjects.mjs');
      req.url = url.pathname.slice('/__dev/local-library'.length);
      return await localLibraryHandler(ROOT)(req, res);
    }
    // (FEAT-478: the editor's edits into a person-from-a-picture run's edits/ folder, --dev-save; this machine only)
    if (url.pathname === '/__dev/picture-run') {
      if (!DEV_SAVE) return void res.writeHead(404, { 'content-type': 'application/json' }).end('{"enabled":false}');
      const { pictureRunHandler } = await import('./devObjects.mjs');
      return await pictureRunHandler(ROOT)(req, res);
    }
    // (WP-FACEEDIT: a rules file's part, --dev-save: the face's emotions into src/files/rules/faceEmotions.json, scripts/devRules.mjs)
    if (url.pathname === '/__dev/rules') {
      if (!DEV_SAVE) return void res.writeHead(404, { 'content-type': 'application/json' }).end('{"enabled":false}');
      const { devRulesHandler } = await import('./devRules.mjs');
      return await devRulesHandler(ROOT)(req, res);
    }
    // (the free asset sources, FEAT-336: the proxy to their allowed hosts, from this machine; the import into the repo, --dev-save)
    if (url.pathname.startsWith('/asset-proxy/')) {
      const { assetProxyHandler } = await import('./assetProxy.mjs');
      return await assetProxyHandler()(req, res);
    }
    if (url.pathname === '/__dev/source-import') {
      if (!DEV_SAVE) return void res.writeHead(404, { 'content-type': 'application/json' }).end('{"enabled":false}');
      const { sourceImportHandler } = await import('./sourceImport.mjs');
      return await sourceImportHandler(ROOT)(req, res);
    }
    let path = decodeURIComponent(url.pathname);
    if (path.endsWith('/')) path += 'index.html';
    let file = normalize(join(ROOT, path));
    if (file !== ROOT && !file.startsWith(ROOT + sep)) {
      res.writeHead(403).end('forbidden');
      return;
    }
    let st = await stat(file).catch(() => null);
    // (as Vite serves it: what is not at the root, from public/ — the examples, public/examples/: scenes/ and the kinds' folders)
    if (!st) {
      const pub = normalize(join(ROOT, 'public', path));
      if (pub.startsWith(join(ROOT, 'public') + sep)) (file = pub), (st = await stat(file).catch(() => null));
    }
    if (!st || !st.isFile()) {
      res.writeHead(404, { 'content-type': 'text/plain' }).end(`not found: ${path}`);
      return;
    }
    const ext = extname(file).toLowerCase();
    // (a file the browser has, unchanged since: 304, nothing sent. Asked again every time (no-cache), so an
    // edit is seen at once; a second visit's ~250 modules no longer sent whole: PLAN3 GC. The pages
    // themselves, with the import map put in, never kept)
    const tag = ext === '.html' ? null : `W/"${st.size.toString(36)}-${Math.round(st.mtimeMs).toString(36)}"`;
    if (tag && req.headers['if-none-match'] === tag) {
      res.writeHead(304, { etag: tag, 'cache-control': 'no-cache' }).end();
      return;
    }
    let body = await readFile(file);
    if (ext === '.html') body = withImportMap(body.toString('utf8'));
    res.writeHead(200, { 'content-type': TYPES[ext] ?? 'application/octet-stream', 'cache-control': tag ? 'no-cache' : 'no-store', ...(tag ? { etag: tag } : {}) });
    res.end(body);
  } catch (e) {
    res.writeHead(500, { 'content-type': 'text/plain' }).end(String(e?.stack ?? e));
  }
});

server.listen(PORT, () => {
  console.log(`My own game engine (unbundled) on http://localhost:${PORT}/`);
  console.log(`  e.g. http://localhost:${PORT}/?scenario=temple&walk=1`);
  if (DEV_SAVE) console.log('  --dev-save: the Rig may write src/files/clips.js (POST /__dev/clips, from this machine only)');
});
