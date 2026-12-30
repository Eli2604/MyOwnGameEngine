/**
 * A rules file's part written by the dev server (WP-FACEEDIT, the user's answer 384/387: "make uniform"): what the editors
 * make for the whole project and keep in a rules file is saved into the repo as 📦 Objects (scripts/devObjects.mjs) and
 * the Rig's animations (POST /__dev/clips) are, not handed over as a download (src/files/rulesToProject.js the browser's
 * side). Today:
 *   faceEmotions.json emotions        the face's emotions made or tweaked (rig/emotionEditor.js 💾 Save to the project, the
 *                                     assistant's defineEmotion save)
 *   hitMarks.json types, size, paint  the wounds' numbers (WP-WOUNDSAVE: the Rig's ▸ Wounds 💾 Save to project,
 *                                     rig/woundTune.js; the assistant's tuneHitMarks save)
 *   factions.json factions, relations the factions and how they start (WP-WOUNDSAVE: the Story's Factions pane 💾 Save to
 *                                     project, story/factionsPane.js)
 *
 *   <name>.rig.json (whole)           WP-SAVEUNIFORM: a rig file of public/examples/rigs/ the Rig changed (its Tuning, the
 *                                     weights, the events: rig/rigWorkbenchPanel.js, rig/rigEventsPanel.js 💾), only one the
 *                                     folder has (its index lists it), checked as a rig file (kind, rigs), its text as sent
 *
 *   GET  /__dev/rules   → { enabled: true, files: { 'faceEmotions.json': ['emotions'], … }, rigs: true }
 *   POST /__dev/rules   { file, key, value } → { written: ['src/files/rules/<file>'], file, key, keys: [key] }
 *   POST /__dev/rules   { file, parts: { key: value, … } } → { written, file, keys }   (several keys at once)
 *   POST /__dev/rules   { rig, text } → { written: ['public/examples/rigs/<rig>.rig.json'], rig }
 *
 * Only the files and keys of WRITABLE, only the keys given are replaced (the rest of the file as it is on disk: its
 * ranges, handles, … tuned by hand stay), the file written CRLF in its own layout (LAYOUT: formatRules; 'keep': only the
 * keys' text replaced, each of their lines holding the same keys as before (spliceRules); 'json1': JSON.stringify(…, 1)
 * as that file has always been). From this machine only (as devObjects.mjs fromThisMachine), JSON of at most 2 MB.
 * vite.config.js's plugin (npm run dev) and scripts/serve.mjs (--dev-save).
 */
import { readFile, writeFile, rename } from 'node:fs/promises';
import { join } from 'node:path';
import { fromThisMachine } from './devObjects.mjs';

export const RULES_DIR = ['src', 'files', 'rules'];
/** (WP-SAVEUNIFORM) The rig files' folder (rig/rigFiles.js RIG_FILES_DIR under public/). */
export const RIGS_DIR = ['public', 'examples', 'rigs'];
/** The files the server writes, and the keys of each it may replace (each checked by its own check). */
export const WRITABLE = {
  'faceEmotions.json': { emotions: checkEmotions },
  'hitMarks.json': { types: checkWoundTypes, size: checkWoundSizes, paint: checkWoundPaint },
  'factions.json': { factions: checkFactions, relations: checkRelations },
};
/** How each file is written (none: formatRules, the whole file in the rules' hand layout). */
export const LAYOUT = { 'hitMarks.json': 'keep', 'factions.json': 'json1' };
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

const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const isNum = (x) => typeof x === 'number' && Number.isFinite(x);
/** Its "_" a note (a string), every other key's value as `each` checks it. */
function checkEach(name, v, each) {
  if (!isObj(v)) throw new Error(`${name}: an object`);
  for (const [k, x] of Object.entries(v)) {
    if (k === '_') {
      if (typeof x !== 'string') throw new Error(`${name}._: a note (text)`);
    } else each(k, x);
  }
  return v;
}
/** hitMarks.json's types: { cut: { len, width, … numbers }, … } (sim/hitMarks.js). */
function checkWoundTypes(v) {
  return checkEach('types', v, (t, T) => checkEach(`types.${t}`, T, (f, x) => {
    if (!isNum(x)) throw new Error(`types.${t}.${f}: a number`);
  }));
}
/** hitMarks.json's size: { weapon: × its type's size }. */
function checkWoundSizes(v) {
  return checkEach('size', v, (w, x) => {
    if (!isNum(x) || x <= 0) throw new Error(`size.${w}: a number over 0`);
  });
}
/** hitMarks.json's paint: { col: [r, g, b] 0..1, cloth, spread, dryK, … numbers }. */
function checkWoundPaint(v) {
  return checkEach('paint', v, (k, x) => {
    if (k === 'col' ? !(Array.isArray(x) && x.length === 3 && x.every((c) => isNum(c) && c >= 0 && c <= 1)) : !isNum(x))
      throw new Error(k === 'col' ? 'paint.col: [r, g, b] (0..1)' : `paint.${k}: a number`);
  });
}
/** factions.json's factions: { id: { name, adjective, kind, … } } (ai/factions.js). */
function checkFactions(v) {
  if (!isObj(v) || !Object.keys(v).length) throw new Error('factions: an object of factions by id');
  for (const [id, F] of Object.entries(v)) {
    if (!/^[\w-]{1,40}$/.test(id) || id === 'neutral') throw new Error(`factions: "${id}" is not a faction's id`);
    if (!isObj(F) || typeof F.name !== 'string') throw new Error(`factions.${id}: { name, adjective, kind, … }`);
  }
  return v;
}
const RELATIONS = ['allied', 'neutral', 'hostile'];
/** factions.json's relations: { default, note?, pairs: [{ a, b, is, note? }] }. */
function checkRelations(v) {
  if (!isObj(v) || !RELATIONS.includes(v.default) || !Array.isArray(v.pairs)) throw new Error(`relations: { default (${RELATIONS.join(', ')}), pairs: [{ a, b, is }] }`);
  for (const p of v.pairs) if (!isObj(p) || typeof p.a !== 'string' || typeof p.b !== 'string' || !RELATIONS.includes(p.is)) throw new Error(`relations.pairs: { a, b, is: ${RELATIONS.join(' | ')} }`);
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
  return block(obj, 0, '') + '\n';
}
function block(v, depth, pad) {
  if (isPlain(v) || depth >= 2 || (Array.isArray(v) && v.every(isPlain))) return inline(v);
  const inner = pad + '  ';
  if (Array.isArray(v)) return v.length ? `[\n${v.map((x) => inner + block(x, depth + 1, inner)).join(',\n')}\n${pad}]` : '[]';
  const e = Object.entries(v);
  return e.length ? `{\n${e.map(([k, x]) => `${inner}${JSON.stringify(k)}: ${block(x, depth + 1, inner)}`).join(',\n')}\n${pad}}` : '{}';
}

/**
 * An object's entries in a JSON text: the object opening at `open` ('{'), → [{ key, ks (the key's start), vs, ve (its
 * value's text: text.slice(vs, ve)) }], or null (not an object there).
 */
export function entriesOf(text, open = text.indexOf('{')) {
  if (text[open] !== '{') return null;
  const out = [];
  let depth = 0, key = null, ks = -1, vs = -1;
  const end = (i) => {
    let e = i;
    while (e > vs && /\s/.test(text[e - 1])) e--;
    out.push({ key, ks, vs, ve: e });
    key = null;
    vs = -1;
  };
  for (let i = open + 1; i < text.length; i++) {
    const c = text[i];
    if (c === '"') {
      const s = i;
      for (i++; i < text.length && text[i] !== '"'; i++) if (text[i] === '\\') i++;
      if (depth === 0 && vs < 0) (key = JSON.parse(text.slice(s, i + 1))), (ks = s);
    } else if (depth === 0 && vs < 0 && c === ':') {
      for (vs = i + 1; /\s/.test(text[vs]); vs++);
    } else if (c === '{' || c === '[') depth++;
    else if (c === '}' || c === ']') {
      if (depth === 0) {
        if (vs >= 0) end(i);
        return out;
      }
      depth--;
    } else if (c === ',' && depth === 0 && vs >= 0) end(i);
  }
  return null;
}
const lineOf = (text, i) => {
  let n = 0;
  for (let j = 0; j < i; j++) if (text[j] === '\n') n++;
  return n;
};
const indentAt = (text, i) => text.slice(text.lastIndexOf('\n', i - 1) + 1, i).match(/^[ \t]*/)[0];
/**
 * A key's value text in the layout it had: one line stays one line; an object whose entries were each on one line keeps
 * the same keys on each line (new keys a line each after them, keys gone left out); anything else as formatRules lays it.
 */
function relayout(old, v, pad) {
  if (!old.includes('\n')) return inline(v);
  const E = isObj(v) ? entriesOf(old, 0) : null;
  if (!E?.length || E.some((e) => old.slice(e.ks, e.ve).includes('\n'))) return block(v, 1, pad);
  const lines = [], seen = new Set();
  let at = -1;
  for (const e of E) {
    const n = lineOf(old, e.ks);
    if (n !== at) (lines.push([]), (at = n));
    if (e.key in v) (lines.at(-1).push(e.key), seen.add(e.key));
  }
  for (const k of Object.keys(v)) if (!seen.has(k)) lines.push([k]);
  const inner = indentAt(old, E[0].ks) || pad + '  ';
  const body = lines.filter((l) => l.length).map((l) => inner + l.map((k) => `${JSON.stringify(k)}: ${inline(v[k])}`).join(', '));
  return body.length ? `{\n${body.join(',\n')}\n${pad}}` : '{}';
}
/**
 * A rules file's text (LF) with only these top-level keys' values replaced, each in the layout it had (relayout); the
 * rest of the text as it is. A key the file lacks: the whole file as formatRules lays it. → the text, LF.
 */
export function spliceRules(text, parts) {
  const top = entriesOf(text);
  if (!top) return formatRules(Object.assign(JSON.parse(text), parts));
  const spans = [];
  for (const [k, v] of Object.entries(parts)) {
    const e = top.find((x) => x.key === k);
    if (!e) return formatRules(Object.assign(JSON.parse(text), parts));
    spans.push([e.vs, e.ve, relayout(text.slice(e.vs, e.ve), v, indentAt(text, e.ks))]);
  }
  let out = text;
  for (const [s, e, t] of spans.sort((a, b) => b[0] - a[0])) out = out.slice(0, s) + t + out.slice(e);
  return out;
}

/**
 * A file's keys replaced and the file written: { file, key, value } (one) or { file, parts: { key: value } } (several,
 * at once). → { written, file, key (one), keys }.
 */
export async function writeRules(root, { file, key, value, parts } = {}) {
  const W = WRITABLE[file];
  if (!W) throw new Error(`file: one of ${Object.keys(WRITABLE).join(', ')}`);
  const P = parts ?? { [key]: value };
  if (!isObj(P) || !Object.keys(P).length) throw new Error(`parts: { key: value } (${file}'s ${Object.keys(W).join(', ')})`);
  const checked = {};
  for (const [k, v] of Object.entries(P)) {
    if (!Object.hasOwn(W, k)) throw new Error(`key: ${file}'s ${Object.keys(W).join(', ')}`);
    checked[k] = W[k](v);
  }
  const p = join(root, ...RULES_DIR, file);
  const text = (await readFile(p, 'utf8')).replace(/\r\n/g, '\n');
  const J = Object.assign(JSON.parse(text), checked);
  const out = LAYOUT[file] === 'keep' ? spliceRules(text, checked) : LAYOUT[file] === 'json1' ? JSON.stringify(J, null, 1) + '\n' : formatRules(J);
  JSON.parse(out); // (never a broken file written)
  await writeFile(p + '.tmp', out.replace(/\n/g, '\r\n'));
  await rename(p + '.tmp', p);
  return { written: [`${RULES_DIR.join('/')}/${file}`], file, ...(parts ? {} : { key }), keys: Object.keys(checked) };
}

/**
 * (WP-SAVEUNIFORM) A rig file written whole: { rig: its name, text: its text (rig/rigFiles.js rigFileText) }. Only a file
 * the folder's index lists (a new rig file is made by hand: its index line, its item), its text a rig file (kind
 * fireSim.rigEvents, rigs an object of rigs). → { written, rig }.
 */
export async function writeRigFile(root, { rig, text } = {}) {
  if (typeof rig !== 'string' || !/^[a-zA-Z][\w-]{0,40}$/.test(rig)) throw new Error('rig: a rig file\'s name (dragon, parts, …)');
  if (typeof text !== 'string' || !text.trim()) throw new Error('text: the rig file\'s text');
  const index = JSON.parse(await readFile(join(root, ...RIGS_DIR, 'index.json'), 'utf8'));
  const names = (index.files ?? []).map((f) => String(f).replace(/(\.rig)?\.json$/i, ''));
  if (!names.includes(rig)) throw new Error(`rig: one of the project's rig files (${names.join(', ')})`);
  const J = JSON.parse(text);
  if (!isObj(J) || J.kind !== 'fireSim.rigEvents' || !isObj(J.rigs) || !Object.keys(J.rigs).length) throw new Error('text: a rig file (kind fireSim.rigEvents, rigs: { id: rig })');
  const p = join(root, ...RIGS_DIR, `${rig}.rig.json`);
  const out = text.replace(/\r\n/g, '\n').replace(/\n*$/, '\n');
  await writeFile(p + '.tmp', out.replace(/\n/g, '\r\n'));
  await rename(p + '.tmp', p);
  return { written: [`${RIGS_DIR.join('/')}/${rig}.rig.json`], rig };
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
    if (req.method === 'GET') return say(200, { enabled: true, files: Object.fromEntries(Object.entries(WRITABLE).map(([f, W]) => [f, Object.keys(W)])), rigs: true });
    if (req.method !== 'POST' || !/^application\/json/i.test(req.headers['content-type'] ?? '')) return say(405, { error: 'POST JSON' });
    let size = 0;
    const parts = [];
    for await (const c of req) {
      size += c.length;
      if (size > MAX) return say(413, { error: 'too large (2 MB at most)' });
      parts.push(c);
    }
    try {
      const body = JSON.parse(Buffer.concat(parts).toString('utf8'));
      return say(200, await (body?.rig !== undefined ? writeRigFile(root, body) : writeRules(root, body)));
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
