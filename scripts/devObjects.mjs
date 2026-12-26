/**
 * The project's object library on disk (📦 Objects saved to the repo): public/library/objects/<id>/ holds an
 * object's entry (entry.json: models/modelLibrary.js's entry, its rig and wind data in it) and its files as
 * they are (the .glb, its textures: no base64, so git keeps them as files), and public/library/objects/index.json
 * lists them ({ format, items: [{ id, name, rev, savedAt, files }] }). The editor loads them at start
 * (src/objects/projectLibrary.js), so a scene finds its objects on any machine, after any browser is cleared.
 *
 *   GET  /__dev/objects          → { enabled: true, items }        (what is saved)
 *   POST /__dev/objects          { entry, files: [{ name, data (base64) }] } → { written: [paths] }
 *
 * From this machine only (a loopback address, a local Host, no other origin): the dev servers' (vite.config.js's
 * plugin, scripts/serve.mjs). Up to 200 MB a request.
 */
import { mkdir, readFile, writeFile, rename } from 'node:fs/promises';
import { join } from 'node:path';
import { existsSync } from 'node:fs';
import { normalizeEntry } from '../src/models/modelLibrary.js';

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
  const whole = normalizeEntry({ ...entry, savedAt });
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
    },
  };
}
