/**
 * A pick from the Online sources pane written into the repo (FEAT-336, WP-SOURCES), from this machine only:
 *
 *   POST /__dev/source-import  { op: 'model',   source, item, entry, glb (base64), category }
 *                              { op: 'texture', source, item, files: { 'albedo.jpg', 'nh.jpg', 'arm.jpg' } (base64), mean, tile, layer? }
 *                              { op: 'hdri',    source, item, name, data (base64) }
 *                              { op: 'blendToGlb', data (base64) }  → { glb } (only with BLENDER set: scripts/blendToGlb.mjs)
 *                              { op: 'local',   source, item, entry, glb (base64) }  (FEAT-369: local-only, below)
 *
 * Each is checked by the licence gate again (src/objects/sources/index.js; the rules: CC0 only), then written:
 *  - a model: public/library/objects/<category>/<source>-<id>/ (scripts/devObjects.mjs writeObject): object.glb, its
 *    LICENSE.txt and entry.json (its design: the source, id, URL, author, licence and date);
 *  - a texture set: assets/textures/imported/<source>-<id>/ (albedo.jpg, nh.jpg, arm.jpg as render/pbrScans.js reads
 *    them) listed in assets/textures/imported/manifest.json beside its LICENSE; or, `layer` given, in place of that
 *    layer of the material library (assets/textures/<layer>/, its manifest entry);
 *  - an HDRI: assets/hdri/<file>, listed in assets/hdri/manifest.json.
 * Then scripts/optimizeModels.mjs --only <id> if the branch has it (WP-MODELS), and assets/CREDITS.md written again.
 *
 * A local-only import (FEAT-369, the user's decision 2026-12-25: Fab, CGTrader, Mixamo, the Agora community, whose licences
 * forbid redistributing the files) is checked by importMode instead and written only into the git-ignored folder
 * <localOnly.folder>/<source>-<id>/ (object.glb, LICENSE.txt, entry.json), outside public/ so no build takes it; never
 * into the library, the credits or the repo.
 */
import { mkdir, readFile, writeFile, rename } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { writeObject, fromThisMachine, safeName } from './devObjects.mjs';
import { gatherCredits, renderCredits, CREDITS } from './credits.mjs';
import { licenceGate, importMode, slug, RULES } from '../src/objects/sources/index.js';

const run = promisify(execFile);
const MAX = 200 << 20;
const CC0_URL = 'https://creativecommons.org/publicdomain/zero/1.0/';
const PREFIX = { polyhaven: 'ph', ambientcg: 'acg', sketchfab: 'sf', blendkit: 'bk', blendswap: 'bs', kenney: 'kenney', quaternius: 'quaternius', fab: 'fab', cgtrader: 'cgt', mixamo: 'mixamo', agora: 'agora' };
const crlf = (t) => t.replace(/\r?\n/g, '\r\n');
const b64 = (s) => Buffer.from(String(s ?? ''), 'base64');
const today = () => new Date().toISOString().slice(0, 10);

/** Refused unless the gate lets it in. */
function gate(source, item) {
  const g = licenceGate(source, item?.licenceLabel ?? item?.licence);
  if (!g.ok) throw new Error(`not imported: ${g.why}`);
}

/** The LICENSE text beside an import (its first URL the asset's: credits.mjs takes it as the source). */
export function licenceText(source, item, date = today()) {
  const S = RULES.sources[source];
  return crlf(
    [
      `${item.title ?? item.id} — ${item.url ?? S?.site ?? ''}`,
      `By ${item.author ?? 'unknown'}, from ${S?.label ?? source}, released under CC0 1.0 Universal (public domain dedication):`,
      CC0_URL,
      `The licence as the source states it: "${item.licenceLabel ?? item.licence ?? 'CC0'}". Imported ${date} through the model`,
      "library's Online sources (FEAT-336; docs/engine/free-asset-sources.md).",
      '',
    ].join('\n'),
  );
}

/** JSON written as the file was (its indent kept: a manifest's diff only its new entry), CRLF. */
async function writeJson(p, o) {
  const was = await readFile(p, 'utf8').catch(() => '');
  const indent = /\n( +)\S/.exec(was)?.[1]?.length ?? 1;
  await writeFile(p + '.tmp', crlf(JSON.stringify(o, null, indent) + '\n'));
  await rename(p + '.tmp', p);
}
const readJson = async (p, d = {}) => readFile(p, 'utf8').then(JSON.parse, () => d);

/** assets/CREDITS.md written again. */
export async function writeCredits(root) {
  await mkdir(join(root, 'assets'), { recursive: true });
  await writeFile(join(root, CREDITS), crlf(renderCredits(gatherCredits(root))));
  return CREDITS;
}

/** scripts/optimizeModels.mjs --only <id>, if the branch has it. → a note. */
export async function optimize(root, id) {
  const s = join(root, 'scripts', 'optimizeModels.mjs');
  if (!existsSync(s)) return 'scripts/optimizeModels.mjs is not on this branch (WP-MODELS not merged): not optimised';
  try {
    await run(process.execPath, [s, '--only', id], { cwd: root, timeout: 10 * 60e3 });
    return `optimised (scripts/optimizeModels.mjs --only ${id})`;
  } catch (e) {
    return `scripts/optimizeModels.mjs failed: ${String(e?.stderr ?? e?.message ?? e).slice(0, 300)}`;
  }
}

/** A model into the library. entry: the browser's (its parts, shape, picture) or a bare one. → { id, written, notes }. */
export async function importModel(root, { source, item, entry = {}, glb, category = 'imported', skipOptimize = false }) {
  gate(source, item);
  const data = Buffer.isBuffer(glb) ? glb : b64(glb);
  if (data.length < 12 || data.toString('latin1', 0, 4) !== 'glTF') throw new Error('the model is not a GLB');
  const id = `${safeName(slug(category), 'category')}/${slug(`${source}-${item.id}`)}`;
  const S = RULES.sources[source];
  const lic = licenceText(source, item);
  const E = {
    ...entry,
    id,
    name: String(item.title ?? item.id).slice(0, 60),
    tags: [...new Set([...(entry.tags ?? []), 'cc0', S.label.toLowerCase().replace(/ \(.*\)$/, ''), ...(item.tags ?? []).slice(0, 8).map(String)])],
    source: 'imported',
    files: [{ name: 'object.glb', type: 'model/gltf-binary', size: data.length }, { name: 'LICENSE.txt', type: 'text/plain', size: Buffer.byteLength(lic) }],
    main: 'object.glb',
    category: entry.category ?? category,
    design: { from: 'source', source, id: String(item.id), license: 'CC0', licenceLabel: item.licenceLabel ?? item.licence ?? 'CC0', by: item.author ?? null, url: item.url ?? S.site, fetched: today(), ...(item.pack ? { pack: item.pack } : {}) },
    notes: `CC0, ${S.label}: ${item.url ?? S.site}${item.author ? `, by ${item.author}` : ''}; imported ${today()} (FEAT-336).`,
  };
  const { written } = await writeObject(root, { entry: E, files: [{ name: 'object.glb', data: data.toString('base64') }, { name: 'LICENSE.txt', data: Buffer.from(lic).toString('base64') }] });
  const notes = [skipOptimize ? 'not optimised (asked)' : await optimize(root, id)];
  written.push(await writeCredits(root));
  return { id, written, notes };
}

/** A texture set: imported/<name>, or in place of a layer of the material library. */
export async function importTexture(root, { source, item, files, mean, tile = null, layer = null }) {
  gate(source, item);
  for (const k of ['albedo.jpg', 'nh.jpg', 'arm.jpg']) if (!files?.[k]) throw new Error(`the set has no ${k}`);
  const tex = join(root, 'assets', 'textures');
  const main = await readJson(join(tex, 'manifest.json'));
  if (layer && !main[layer]) throw new Error(`"${layer}" is not a layer of the material library (assets/textures/manifest.json)`);
  const name = layer ?? slug(`${source}-${item.id}`);
  const base = layer ? tex : join(tex, 'imported');
  const dir = join(base, name);
  await mkdir(dir, { recursive: true });
  const written = [];
  for (const [k, v] of Object.entries(files)) {
    await writeFile(join(dir, safeName(k, 'file')), Buffer.isBuffer(v) ? v : b64(v));
    written.push(`${layer ? 'assets/textures' : 'assets/textures/imported'}/${name}/${k}`);
  }
  const M = layer ? main : await readJson(join(base, 'manifest.json'));
  M[name] = {
    src: `${PREFIX[source] ?? source}:${item.id}`,
    url: item.url ?? RULES.sources[source].site,
    author: item.author ?? null,
    license: 'CC0 1.0',
    tile: Number.isFinite(+tile) && +tile > 0 ? Math.round(+tile * 100) / 100 : 2,
    mean: Array.isArray(mean) ? mean : [0.2, 0.2, 0.2],
    fetched: today(),
  };
  await mkdir(base, { recursive: true });
  await writeJson(join(base, 'manifest.json'), M);
  written.push(`${layer ? 'assets/textures' : 'assets/textures/imported'}/manifest.json`);
  if (!layer && !existsSync(join(base, 'LICENSE')))
    await writeFile(join(base, 'LICENSE'), crlf(`All texture sets in this folder are released under CC0 1.0 Universal (public domain dedication):\n${CC0_URL}\nImported through the model library's Online sources (FEAT-336); each one's source, author and date are in manifest.json.\n`));
  written.push(await writeCredits(root));
  return { id: name, written, notes: [layer ? `the material library's "${layer}" layer replaced (assets/textures/README.md is not rewritten)` : 'kept beside the material library: give it a layer to use it'] };
}

/** An HDRI into assets/hdri/. */
export async function importHdri(root, { source, item, name, data }) {
  gate(source, item);
  const file = safeName(name, 'file');
  if (!/\.(hdr|exr)$/i.test(file)) throw new Error('an HDRI is an .hdr or .exr');
  const dir = join(root, 'assets', 'hdri');
  await mkdir(dir, { recursive: true });
  const bytes = Buffer.isBuffer(data) ? data : b64(data);
  await writeFile(join(dir, file), bytes);
  const M = await readJson(join(dir, 'manifest.json'));
  M[slug(item.id).replace(/-/g, '_')] = { file, src: `${PREFIX[source] ?? source}:${item.id}`, url: item.url ?? RULES.sources[source].site, author: item.author ?? null, license: 'CC0 1.0', size: `${(bytes.length / 1048576).toFixed(1)} MB`, fetched: today() };
  await writeJson(join(dir, 'manifest.json'), M);
  return { id: file, written: [`assets/hdri/${file}`, 'assets/hdri/manifest.json', await writeCredits(root)], notes: [] };
}

/** The LICENSE text beside a local-only import: what it is, its licence as the user gave it, and why it is not shared. */
export function localLicenceText(source, item, date = today()) {
  const S = RULES.sources[source];
  return crlf(
    [
      `${item.title ?? item.id} — ${item.url ?? S?.site ?? ''}`,
      `By ${item.author ?? 'unknown'}, from ${S?.label ?? source}, under its licence: "${item.licenceLabel ?? item.licence ?? '?'}" (${S?.licenceUrl ?? ''}).`,
      'LOCAL-ONLY: this licence does not allow its files to be redistributed. Kept on this machine only: not in git, not in',
      `the library's export, not in a build (${RULES.localOnly.folder}/ is git-ignored; docs/engine/free-asset-sources.md).`,
      `Imported ${date} through the model library's Online sources (FEAT-369).`,
      '',
    ].join('\n'),
  );
}

/** A local-only model into <localOnly.folder>/<source>-<id>/ (git-ignored). → { id, written, notes }. */
export async function importLocal(root, { source, item, entry = {}, glb }) {
  const m = importMode(source, item?.licenceLabel ?? item?.licence);
  if (m.mode !== 'local') throw new Error(`not imported local-only: ${m.why}`);
  const data = Buffer.isBuffer(glb) ? glb : b64(glb);
  if (data.length < 12 || data.toString('latin1', 0, 4) !== 'glTF') throw new Error('the model is not a GLB');
  const name = slug(`${source}-${item.id}`);
  const rel = `${RULES.localOnly.folder}/${name}`;
  const dir = join(root, ...rel.split('/'));
  await mkdir(dir, { recursive: true });
  const lic = localLicenceText(source, item);
  const { thumb, ...rest } = entry ?? {};
  void thumb;
  const E = { ...rest, name: String(item.title ?? item.id).slice(0, 60), design: { ...(rest.design ?? {}), from: 'source', source, id: String(item.id), license: m.mode === 'local' ? (item.licenceLabel ?? item.licence) : null, by: item.author ?? null, url: item.url ?? RULES.sources[source].site, localOnly: true, fetched: today() } };
  await writeFile(join(dir, 'object.glb'), data);
  await writeFile(join(dir, 'LICENSE.txt'), lic);
  await writeJson(join(dir, 'entry.json'), E);
  return { id: name, written: [`${rel}/object.glb`, `${rel}/LICENSE.txt`, `${rel}/entry.json`], notes: [`local-only: ${rel}/ (git-ignored)`] };
}

/** A .blend as a GLB through Blender (BLENDER: its path), else refused. */
export async function blendToGlb(data, { blender = process.env.BLENDER } = {}) {
  if (!blender) throw new Error('a .blend needs Blender: start the dev server with BLENDER=<path to blender> (scripts/blendToGlb.mjs), or download a glTF/FBX/OBJ instead');
  const { convertBlend } = await import('./blendToGlb.mjs');
  return convertBlend(Buffer.isBuffer(data) ? data : b64(data), { blender });
}

/** The endpoint: (req, res) of node's http (Vite's connect middleware too). */
export function sourceImportHandler(root) {
  return async (req, res) => {
    const say = (code, o) => {
      res.statusCode = code;
      res.setHeader('content-type', 'application/json');
      res.setHeader('cache-control', 'no-store');
      res.end(JSON.stringify(o));
    };
    if (!fromThisMachine(req)) return say(403, { error: 'only from this machine' });
    if (req.method === 'GET') return say(200, { enabled: true, blender: !!process.env.BLENDER, optimize: existsSync(join(root, 'scripts', 'optimizeModels.mjs')) });
    if (req.method !== 'POST' || !/^application\/json/i.test(req.headers['content-type'] ?? '')) return say(405, { error: 'POST JSON' });
    let size = 0;
    const parts = [];
    for await (const c of req) {
      size += c.length;
      if (size > MAX) return say(413, { error: 'too large (200 MB at most)' });
      parts.push(c);
    }
    try {
      const B = JSON.parse(Buffer.concat(parts).toString('utf8'));
      if (B.op === 'model') return say(200, await importModel(root, B));
      if (B.op === 'texture') return say(200, await importTexture(root, B));
      if (B.op === 'hdri') return say(200, await importHdri(root, B));
      if (B.op === RULES.localOnly.endpointOp) return say(200, await importLocal(root, B));
      if (B.op === 'blendToGlb') return say(200, { glb: (await blendToGlb(B.data)).toString('base64') });
      return say(400, { error: `unknown op "${B.op}"` });
    } catch (e) {
      return say(400, { error: String(e?.message ?? e) });
    }
  };
}
