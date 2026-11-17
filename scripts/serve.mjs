#!/usr/bin/env node
/**
 * The app without a bundler: a small static server for the source as it is.
 *
 * `npm run dev` (Vite) needs esbuild's executable; where a machine's policy does not let it run
 * (spawn EPERM, "access denied"), this serves the same pages: the browser loads the ES modules
 * straight from src/, and an import map (added to each HTML page as it is sent) points the bare
 * imports at node_modules: 'three', 'three/addons/…', 'three/examples/…', 'lil-gui'. The module
 * workers (operator/sculpt.worker.js, sim/prebuild.worker.js) import nothing bare, so they need
 * no map. Nothing is built, cached or written.
 *
 *   node scripts/serve.mjs [port]      (npm run serve; default port 5173)
 *   then http://localhost:5173/?scenario=temple&walk=1
 */
import http from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const PORT = Number(process.argv[2] ?? process.env.PORT ?? 5173);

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
    'three/addons/': '/node_modules/three/examples/jsm/',
    'three/examples/': '/node_modules/three/examples/',
    'lil-gui': '/node_modules/lil-gui/dist/lil-gui.esm.js',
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
    let path = decodeURIComponent(url.pathname);
    if (path.endsWith('/')) path += 'index.html';
    const file = normalize(join(ROOT, path));
    if (file !== ROOT && !file.startsWith(ROOT + sep)) {
      res.writeHead(403).end('forbidden');
      return;
    }
    const st = await stat(file).catch(() => null);
    if (!st || !st.isFile()) {
      res.writeHead(404, { 'content-type': 'text/plain' }).end(`not found: ${path}`);
      return;
    }
    const ext = extname(file).toLowerCase();
    let body = await readFile(file);
    if (ext === '.html') body = withImportMap(body.toString('utf8'));
    res.writeHead(200, { 'content-type': TYPES[ext] ?? 'application/octet-stream', 'cache-control': 'no-store' });
    res.end(body);
  } catch (e) {
    res.writeHead(500, { 'content-type': 'text/plain' }).end(String(e?.stack ?? e));
  }
});

server.listen(PORT, () => {
  console.log(`fire-simulation (unbundled) on http://localhost:${PORT}/`);
  console.log(`  e.g. http://localhost:${PORT}/?scenario=temple&walk=1`);
});
