/**
 * A rules file's part written by the dev server (WP-FACEEDIT, the user's answer 384/387: "make uniform"): what the editors
 * make for the whole project and keep in a rules file is saved into the repo as 📦 Objects (scripts/devObjects.mjs) and
 * the Rig's animations (POST /__dev/clips) are, not handed over as a download. Today: the face's emotions made or tweaked
 * (src/files/rules/faceEmotions.json emotions: rig/emotionEditor.js 💾 Save to the project, the assistant's defineEmotion
 * save; src/files/rulesToProject.js the browser's side).
 *
 *   GET  /__dev/rules   → { enabled: true, files: { 'faceEmotions.json': ['emotions'] } }
 *   POST /__dev/rules   { file, key, value } → { written: ['src/files/rules/<file>'], file, key }
 *
 * Only the files and keys of WRITABLE, only the key given is replaced (the rest of the file as it is on disk: its ranges,
 * handles, … tuned by hand stay), the file written CRLF in its own layout (formatRules). From this machine only (as
 * devObjects.mjs fromThisMachine), JSON of at most 2 MB. vite.config.js's plugin (npm run dev) and scripts/serve.mjs
 * (--dev-save).
 */
import { readFile, writeFile, rename } from 'node:fs/promises';
import { join } from 'node:path';
import { fromThisMachine } from './devObjects.mjs';

export const RULES_DIR = ['src', 'files', 'rules'];
/** The files the server writes, and the keys of each it may replace (each checked by its own check). */
export const WRITABLE = {
  'faceEmotions.json': { emotions: checkEmotions },
};
const MAX = 2 << 20;

/** faceEmotions.json's emotions: { name: { pose, life?, shapes?, ease?, voice?, about? } }, names as sim/faceEmotions.js emotionName. */
function checkEmotions(v) {
  if (!v || typeof v !== 'object' || Array.isArray(v)) throw new Error('emotions: an object of emotions by name');
  for (const [k, e] of Object.entries(v)) {
    if (!/^[a-z][a-zA-Z0-9]{0,31}$/.test(k)) throw new Error(`emotions: "${k}" is not an emotion's name`);
    if (!e || typeof e !== 'object' || Array.isArray(e) || (e.pose && typeof e.pose !== 'object')) throw new Error(`emotions.${k}: { pose, life, shapes, … }`);
    for (const part of ['pose', 'life', 'shapes'])
      for (const [c, x] of Object.entries(e[part] ?? {})) if (typeof x !== 'number' || !Number.isFinite(x)) throw new Error(`emotions.${k}.${part}.${c}: a number`);
  }
  return v;
}

const isPlain = (v) => v === null || typeof v !== 'object';
/** One line: { "a": 1, "b": [0, 1] }, [0, 1], {}. */
const inline = (v) => {
  if (isPlain(v)) return JSON.stringify(v);
  if (Array.isArray(v)) return `[${v.map(inline).join(', ')}]`;
  const e = Object.entries(v);
  return e.length ? `{ ${e.map(([k, x]) => `${JSON.stringify(k)}: ${inline(x)}`).join(', ')} }` : '{}';
};
/**
 * A rules file's text in the layout they are written by hand in: the file's object and its keys' objects one key a line,
 * everything deeper on one line, arrays of plain values on one line. → the text, LF (written CRLF).
 */
export function formatRules(obj) {
  const block = (v, depth, pad) => {
    if (isPlain(v) || depth >= 2 || (Array.isArray(v) && v.every(isPlain))) return inline(v);
    const inner = pad + '  ';
    if (Array.isArray(v)) return v.length ? `[\n${v.map((x) => inner + block(x, depth + 1, inner)).join(',\n')}\n${pad}]` : '[]';
    const e = Object.entries(v);
    return e.length ? `{\n${e.map(([k, x]) => `${inner}${JSON.stringify(k)}: ${block(x, depth + 1, inner)}`).join(',\n')}\n${pad}}` : '{}';
  };
  return block(obj, 0, '') + '\n';
}

/** A file's key replaced and the file written. → { written, file, key }. */
export async function writeRules(root, { file, key, value } = {}) {
  const W = WRITABLE[file];
  if (!W) throw new Error(`file: one of ${Object.keys(WRITABLE).join(', ')}`);
  if (!W[key]) throw new Error(`key: ${file}'s ${Object.keys(W).join(', ')}`);
  const p = join(root, ...RULES_DIR, file);
  const J = JSON.parse(await readFile(p, 'utf8'));
  J[key] = W[key](value);
  await writeFile(p + '.tmp', formatRules(J).replace(/\n/g, '\r\n'));
  await rename(p + '.tmp', p);
  return { written: [`${RULES_DIR.join('/')}/${file}`], file, key };
}

/** The endpoint: (req, res) of node's http (Vite's connect middleware too). */
export function devRulesHandler(root) {
  return async (req, res) => {
    const say = (code, o) => {
      res.statusCode = code;
      res.setHeader('content-type', 'application/json');
      res.setHeader('cache-control', 'no-store');
      res.end(JSON.stringify(o));
    };
    if (!fromThisMachine(req)) return say(403, { error: 'only from this machine' });
    if (req.method === 'GET') return say(200, { enabled: true, files: Object.fromEntries(Object.entries(WRITABLE).map(([f, W]) => [f, Object.keys(W)])) });
    if (req.method !== 'POST' || !/^application\/json/i.test(req.headers['content-type'] ?? '')) return say(405, { error: 'POST JSON' });
    let size = 0;
    const parts = [];
    for await (const c of req) {
      size += c.length;
      if (size > MAX) return say(413, { error: 'too large (2 MB at most)' });
      parts.push(c);
    }
    try {
      return say(200, await writeRules(root, JSON.parse(Buffer.concat(parts).toString('utf8'))));
    } catch (e) {
      return say(400, { error: String(e?.message ?? e) });
    }
  };
}

/** Vite's plugin: the endpoint on `npm run dev` (its dev server only; a build has none). */
export function devRulesPlugin(root) {
  const handle = devRulesHandler(root);
  return {
    name: 'fireSim-dev-rules',
    configureServer(server) {
      server.middlewares.use('/__dev/rules', (req, res) => void handle(req, res));
    },
  };
}
