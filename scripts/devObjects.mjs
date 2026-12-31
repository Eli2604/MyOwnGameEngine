/**
 * The project's object library on disk (📦 Objects saved to the repo): public/library/objects/<id>/ holds an
 * object's entry (entry.json: objects/modelLibrary.js's entry, its rig and wind data in it) and its files as
 * they are (the .glb, its textures: no base64, so git keeps them as files), and public/library/objects/index.json
 * lists them ({ format, items: [{ id, name, rev, savedAt, files }] }). The editor loads them at start
 * (src/objects/projectLibrary.js), so a scene finds its objects on any machine, after any browser is cleared.
 *
 *   GET  /__dev/objects          → { enabled: true, items }        (what is saved)
 *   POST /__dev/objects          { entry, files: [{ name, data (base64) }] } → { written: [paths] }
 *   GET  /__dev/local-library/<path>   a file of the local library (local-assets/library/: its index.json, an entry's
 *                                folder; WP-SHELLWORLD: a picture's shell kept by scripts/personFromPicture.mjs --shell,
 *                                never in git), read by the editor beside the project's (src/objects/projectLibrary.js)
 *   writeLocalObject(dir, { entry, files: [{ name, data (bytes) }], notes })   an entry into a local library folder (node)
 *   POST /__dev/picture-run      { dir, files: [{ name (edits.json | edited.glb), data (base64) }] } → { written }: the
 *                                editor's edits into a person-from-a-picture run's edits/ folder (FEAT-478: 📦 Objects ›
 *                                Picture run › Save for the script; scripts/personFromPicture.mjs --from reads them)
 *
 * From this machine only (a loopback address, a local Host, no other origin): the dev servers' (vite.config.js's
 * plugin, scripts/serve.mjs). Up to 200 MB a request.
 */
import { mkdir, readFile, writeFile, rename } from 'node:fs/promises';
import { join } from 'node:path';
import { existsSync } from 'node:fs';
// (the entry's shape, objects/modelLibrary.js, loaded when an object is written, not at import: vite.config.js imports
// this file, and Vite bundles a config's static imports with esbuild, where the engine's graph behind modelLibrary.js
// (sim/materials.js, physics/, … with top-level await) breaks the config, WP-VITEDEV. A URL, not a literal, so
// esbuild leaves the import to node.)
const MODEL_LIBRARY_URL = new URL('../src/objects/modelLibrary.js', import.meta.url).href;
async function normalizeEntry(entry) {
  const { normalizeEntry: normalize } = await import(MODEL_LIBRARY_URL);
  return normalize(entry);
}

export const LIBRARY_DIR = ['public', 'library', 'objects'];
export const INDEX_FORMAT = 'fireSim.projectObjects';
const LOOPBACK = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);
const LOCAL_HOST = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i;
const MAX = 200 << 20;

/** An id or a file name as it may be on disk (no path, no odd characters). */
export function safeName(s, what = 'name') {
  const v = String(s ?? '').trim();
  if (!/^[A-Za-z0-9][A-Za-z0-9 ._()-]{0,120}$/.test(v) || v.includes('..')) throw new Error(`${what}: "${v}" is not a plain file name`);
  return v;
}

/** An object's id as it may be on disk: its path under objects/ (vehicles/road/suv: PLAN3 HC), each folder a plain name. */
export function safeId(s) {
  const v = String(s ?? '').trim();
  const parts = v.split('/');
  if (parts.length > 4) throw new Error(`id: "${v}" is too deep a path`);
  for (const p of parts) safeName(p, 'id');
  return v;
}

/** The picture file an entry's thumb URL names in its own folder (…/library/objects/<id>/thumb.webp → thumb.webp), or null. */
export function keptThumbFile(url, id) {
  const m = /(?:^|\/)library\/objects\/(.+)\/(thumb\.(?:webp|png|jpg))$/.exec(decodeURIComponent(String(url).split(/[?#]/)[0]));
  return m && m[1] === id ? m[2] : null;
}

/** The index as it is (none yet: empty). */
export async function readIndex(root) {
  try {
    const j = JSON.parse(await readFile(join(root, ...LIBRARY_DIR, 'index.json'), 'utf8'));
    return j?.format === INDEX_FORMAT && Array.isArray(j.items) ? j : { format: INDEX_FORMAT, version: 1, items: [] };
  } catch {
    return { format: INDEX_FORMAT, version: 1, items: [] };
  }
}

/**
 * An object written: its entry and files under <root>/public/library/objects/<id>/, the index updated. → { written, item }.
 * compact: its entry on one line (a generated one of many numbers: a city building's layout, PLAN3 HI).
 */
export async function writeObject(root, { entry, files = [], compact = false }) {
  if (!entry || typeof entry !== 'object') throw new Error('entry: the object’s library entry');
  // (FEAT-369: an asset imported local-only, its licence forbids redistributing it, never goes into the repo)
  if (entry.design?.localOnly) throw new Error(`${entry.name ?? entry.id}: local-only (its licence does not allow redistribution, docs/engine/free-asset-sources.md): not saved to the project`);
  const id = safeId(entry.id);
  const dir = join(root, ...LIBRARY_DIR, ...id.split('/'));
  await mkdir(dir, { recursive: true });
  const written = [];
  const names = [];
  for (const f of files) {
    const name = safeName(f.name, 'file');
    const data = Buffer.from(String(f.data ?? ''), 'base64');
    await writeFile(join(dir, name), data);
    written.push(`${LIBRARY_DIR.join('/')}/${id}/${name}`);
    names.push(name);
  }
  const savedAt = new Date().toISOString();
  const whole = await normalizeEntry({ ...entry, savedAt });
  const { thumb, ...rest } = whole;
  const E = { ...rest, savedAt };
  // (its picture beside it, not inside: a small file of its own)
  if (typeof thumb === 'string' && thumb.startsWith('data:image/')) {
    const m = /^data:image\/(png|jpeg|webp);base64,(.*)$/s.exec(thumb);
    if (m) {
      const tn = `thumb.${m[1] === 'jpeg' ? 'jpg' : m[1]}`;
      await writeFile(join(dir, tn), Buffer.from(m[2], 'base64'));
      E.thumbFile = tn;
      // (the rev it shows: an object saved again with a newer rev and no new picture is redone by the bake, FEAT-270)
      E.thumbRev = E.rev ?? 0;
      written.push(`${LIBRARY_DIR.join('/')}/${id}/${tn}`);
    }
  } else if (typeof thumb === 'string') {
    // (its picture file's URL, as the editor loaded it, objects/projectLibrary.js: that file kept, and the rev it showed)
    const tn = keptThumbFile(thumb, id);
    if (tn && existsSync(join(dir, tn))) {
      E.thumbFile = tn;
      const was = await readFile(join(dir, 'entry.json'), 'utf8').then(JSON.parse, () => null);
      if (Number.isFinite(was?.thumbRev)) E.thumbRev = was.thumbRev;
    }
  }
  await writeFile(join(dir, 'entry.json'), (compact ? JSON.stringify(E) : JSON.stringify(E, null, 1)) + '\n');
  written.push(`${LIBRARY_DIR.join('/')}/${id}/entry.json`);
  const I = await readIndex(root);
  const item = { id, name: String(entry.name ?? id), rev: entry.rev ?? 0, savedAt, files: names, ...(E.thumbFile ? { thumb: E.thumbFile } : {}) };
  I.items = [...I.items.filter((x) => x.id !== id), item].sort((a, b) => a.name.localeCompare(b.name));
  const ip = join(root, ...LIBRARY_DIR, 'index.json');
  await writeFile(ip + '.tmp', JSON.stringify(I, null, 1) + '\n');
  await rename(ip + '.tmp', ip);
  written.push(`${LIBRARY_DIR.join('/')}/index.json`);
  return { written, item };
}

/** Is the request from this machine (and no other web site)? */
export function fromThisMachine(req) {
  const host = req.headers.host ?? '';
  const origin = req.headers.origin;
  return LOOPBACK.has(req.socket?.remoteAddress) && LOCAL_HOST.test(host) && (!origin || origin === `http://${host}`);
}

/** The endpoint: (req, res) of node's http (Vite's connect middleware too). */
export function devObjectsHandler(root) {
  return async (req, res) => {
    const say = (code, o) => {
      res.statusCode = code;
      res.setHeader('content-type', 'application/json');
      res.setHeader('cache-control', 'no-store');
      res.end(JSON.stringify(o));
    };
    if (!fromThisMachine(req)) return say(403, { error: 'only from this machine' });
    if (req.method === 'GET') return say(200, { enabled: true, items: (await readIndex(root)).items });
    if (req.method !== 'POST' || !/^application\/json/i.test(req.headers['content-type'] ?? '')) return say(405, { error: 'POST JSON' });
    let size = 0;
    const parts = [];
    for await (const c of req) {
      size += c.length;
      if (size > MAX) return say(413, { error: 'too large (200 MB at most)' });
      parts.push(c);
    }
    try {
      return say(200, await writeObject(root, JSON.parse(Buffer.concat(parts).toString('utf8'))));
    } catch (e) {
      return say(400, { error: String(e?.message ?? e) });
    }
  };
}

/** Vite's plugin: the endpoint on `npm run dev` (its dev server only; a build has none). */
export function devObjectsPlugin(root) {
  const handle = devObjectsHandler(root);
  return {
    name: 'fireSim-dev-objects',
    configureServer(server) {
      server.middlewares.use('/__dev/objects', (req, res) => void handle(req, res));
      server.middlewares.use('/__dev/local-library', (req, res) => void localLibraryHandler(root)(req, res));
      server.middlewares.use('/__dev/picture-run', (req, res) => void pictureRunHandler(root)(req, res));
    },
  };
}

/* ------------------------------------------------------------------ the local library (WP-SHELLWORLD) */

/** Where the local library is (git-ignored: what may not be shared, a picture of the user's made a mesh): its index and folders. */
export const LOCAL_LIBRARY_DIR = ['local-assets', 'library'];

/**
 * An entry written into a local library folder (dir: local-assets/library, or a --mock run's own): <dir>/<id>/ its
 * entry.json (one line a field, as the project's), its files, NOTES.txt (what it is and why it stays here), and
 * <dir>/index.json (format fireSim.projectObjects) listing it. Local only: its entry marked design.localOnly. → { written,
 * item }.
 */
export async function writeLocalObject(dir, { entry, files = [], notes = '' }) {
  const id = safeId(entry?.id);
  const at = join(dir, ...id.split('/'));
  await mkdir(at, { recursive: true });
  const written = [];
  const names = [];
  for (const f of files) {
    const name = safeName(f.name, 'file');
    await writeFile(join(at, name), f.data);
    written.push(join(at, name));
    names.push(name);
  }
  if (notes) {
    await writeFile(join(at, 'NOTES.txt'), String(notes).replace(/\r?\n/g, '\r\n'));
    written.push(join(at, 'NOTES.txt'));
  }
  const savedAt = new Date().toISOString();
  // (its notes kept: what it is, as the project's entries say)
  const E = { ...(await normalizeEntry({ ...entry, savedAt })), ...(entry.notes ? { notes: String(entry.notes) } : {}), savedAt, design: { ...(entry.design ?? {}), localOnly: true } };
  delete E.thumb;
  await writeFile(join(at, 'entry.json'), JSON.stringify(E, null, 1).replace(/\n/g, '\r\n') + '\r\n');
  written.push(join(at, 'entry.json'));
  let I;
  try {
    I = JSON.parse(await readFile(join(dir, 'index.json'), 'utf8'));
    if (I?.format !== INDEX_FORMAT || !Array.isArray(I.items)) throw new Error('not an index');
  } catch {
    I = { format: INDEX_FORMAT, version: 1, items: [] };
  }
  const item = { id, name: String(entry.name ?? id), rev: E.rev ?? 1, savedAt, files: names };
  I.items = [...I.items.filter((x) => x.id !== id), item].sort((a, b) => a.name.localeCompare(b.name));
  await writeFile(join(dir, 'index.json'), JSON.stringify(I, null, 1).replace(/\n/g, '\r\n') + '\r\n');
  written.push(join(dir, 'index.json'));
  return { written, item };
}

const TYPES = { '.json': 'application/json', '.glb': 'model/gltf-binary', '.webp': 'image/webp', '.png': 'image/png', '.txt': 'text/plain; charset=utf-8' };

/** GET /__dev/local-library/<path>: a file of the local library, from this machine only (none there: 404). */
export function localLibraryHandler(root) {
  return async (req, res) => {
    const no = (code) => {
      res.statusCode = code;
      res.setHeader('cache-control', 'no-store');
      res.end();
    };
    if (!fromThisMachine(req)) return no(403);
    if (req.method !== 'GET' && req.method !== 'HEAD') return no(405);
    const rel = decodeURIComponent(String(req.url ?? '').split(/[?#]/)[0]).replace(/^\/+/, '');
    const parts = rel.split('/');
    try {
      for (const p of parts) safeName(p, 'path');
    } catch {
      return no(400);
    }
    const file = join(root, ...LOCAL_LIBRARY_DIR, ...parts);
    if (!existsSync(file)) return no(404);
    try {
      const data = await readFile(file);
      res.statusCode = 200;
      res.setHeader('content-type', TYPES[/\.[^.]+$/.exec(file)?.[0]?.toLowerCase() ?? ''] ?? 'application/octet-stream');
      res.setHeader('cache-control', 'no-store');
      res.end(req.method === 'HEAD' ? undefined : data);
    } catch {
      no(404);
    }
  };
}

/* ------------------------------------------------------------------ a picture run's edits (FEAT-478) */

/** The files the editor may write into a run's edits folder (src/files/rules/personFromPicture.json run). */
export const PICTURE_RUN_FILES = ['edits.json', 'edited.glb'];

/**
 * The editor's edits written into a person-from-a-picture run (FEAT-478): dir (absolute, or under root) must be a run's
 * folder (its state.json, and its log.json of format fireSim.personFromPicture); only edits.json and edited.glb, into its
 * edits/ folder. → { dir, written: [paths] }. Throws when it is not a run or a file is another.
 */
export async function writePictureRunEdits(root, { dir, files = [] } = {}) {
  const { resolve, isAbsolute } = await import('node:path');
  const at = isAbsolute(String(dir ?? '')) ? resolve(String(dir)) : resolve(root, String(dir ?? ''));
  const log = await readFile(join(at, 'log.json'), 'utf8').then(JSON.parse, () => null);
  if (log?.format !== 'fireSim.personFromPicture' || !existsSync(join(at, 'state.json'))) throw new Error(`${dir}: not a person-from-a-picture run's folder (its log.json and state.json)`);
  if (!files.length) throw new Error('files: edits.json and/or edited.glb');
  const out = join(at, 'edits');
  await mkdir(out, { recursive: true });
  const written = [];
  for (const f of files) {
    if (!PICTURE_RUN_FILES.includes(f?.name)) throw new Error(`${f?.name}: only ${PICTURE_RUN_FILES.join(' or ')}`);
    await writeFile(join(out, f.name), Buffer.from(String(f.data ?? ''), 'base64'));
    written.push(join(out, f.name));
  }
  return { dir: at, written };
}

/** POST /__dev/picture-run: writePictureRunEdits, from this machine only (GET: { enabled: true }). */
export function pictureRunHandler(root) {
  return async (req, res) => {
    const say = (code, o) => {
      res.statusCode = code;
      res.setHeader('content-type', 'application/json');
      res.setHeader('cache-control', 'no-store');
      res.end(JSON.stringify(o));
    };
    if (!fromThisMachine(req)) return say(403, { error: 'only from this machine' });
    if (req.method === 'GET') return say(200, { enabled: true });
    if (req.method !== 'POST' || !/^application\/json/i.test(req.headers['content-type'] ?? '')) return say(405, { error: 'POST JSON' });
    let size = 0;
    const parts = [];
    for await (const c of req) {
      size += c.length;
      if (size > MAX) return say(413, { error: 'too large (200 MB at most)' });
      parts.push(c);
    }
    try {
      return say(200, await writePictureRunEdits(root, JSON.parse(Buffer.concat(parts).toString('utf8'))));
    } catch (e) {
      return say(400, { error: String(e?.message ?? e) });
    }
  };
}
