#!/usr/bin/env node
/**
 * The 📦 Objects library in folders (PLAN3 HC): public/library/objects/<category>/[<subcategory>/]<name>/, each
 * object's id its path there. public/library/layout.json is the one source: its folders (and their names) and,
 * for every object that had another id (the flat example-<thing> ones, a user's camel-mn0xsf), its id now.
 *
 *   node scripts/libraryLayout.mjs           place every object by the layout and rewrite what names them
 *   node scripts/libraryLayout.mjs --dry     say what it would do, change nothing
 *   node scripts/libraryLayout.mjs --check   exit 1 if anything is left to do
 *
 * What a run does (each step does nothing when it is done already: run it again after any merge):
 *  1. an object folder at the top of objects/ that the layout does not know (one another branch added, a user's
 *     saved to the project) is given a place by its entry's tags, kind and category (folderFor below) and added
 *     to the layout (said);
 *  2. each old folder moved to its place (git mv; a folder of that path already there: the old one's files laid
 *     over it, it is the newer);
 *  3. every old id rewritten to its id now in the repo's text files (src, scripts, test, docs, public, the top's
 *     .md and .html): a whole id only (example-dog is not example-dog-husky), not in the layout, the aliases it
 *     writes, this script or test/libraryLayout.test.js, nor on a line that says libraryLayout:keep;
 *     the examples' indexes (public/examples/<kind>/index.json) given the rewritten files' sizes again;
 *  4. each object's entry.json id its path, public/library/objects/index.json its ids now (one item an object,
 *     the newest; one for a folder it did not list);
 *  5. src/objects/libraryAliases.js written from the layout (what the loaders resolve an old id through:
 *     objects/libraryIds.js);
 *  6. public/examples/objects/ removed: its .object.json files were the library's entries copied, pointing at
 *     the library's own files; File › Open's Objects reads the library itself (editor/libraryFileMenu.js).
 *
 * Then: node scripts/codeObjects.mjs --check and node scripts/scenes.mjs check.
 */
import { readFile, writeFile, readdir, mkdir, rename, rm } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { dirname, join, resolve, relative, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const OBJECTS = join(ROOT, 'public', 'library', 'objects');
const LAYOUT = join(ROOT, 'public', 'library', 'layout.json');
const ALIASES = join(ROOT, 'src', 'objects', 'libraryAliases.js');
const POINTERS = join(ROOT, 'public', 'examples', 'objects');
const posix = (p) => p.split(sep).join('/');
/** A text's line ends as LF (git may check them out as CRLF). */
const lf = (t) => (t == null ? t : t.replace(/\r\n/g, '\n'));

/** The files the rewrite leaves (the layout itself, what is made from it, what tests the old ids). */
const KEEP_FILES = new Set(['public/library/layout.json', 'src/objects/libraryAliases.js', 'scripts/libraryLayout.mjs', 'src/objects/libraryIds.js', 'test/libraryLayout.test.js']);
const TEXT = /\.(js|mjs|cjs|json|md|html|css|txt|svg|yml|yaml)$/i;
const WALK = ['src', 'scripts', 'test', 'docs', 'public'];
const SKIP_DIRS = new Set(['node_modules', 'vendor', '.git', 'dist']);
/** Folders not the repo's own (gitignored caches): the old sources fetched from git by scripts/creatureFigures/lib.mjs oldModule. */
const SKIP_PATHS = new Set(['scripts/creatureFigures/old']);

/* ------------------------------------------------------------------ where an object goes */

const has = (tags, ...w) => w.some((x) => tags.has(x));
/** Its plain name: no example- or scan- before it, a user's random end (camel-mn0xsf → camel) dropped. */
export function plainName(id) {
  let n = String(id).split('/').pop();
  if (n.startsWith('example-')) return n.slice(8);
  if (n.startsWith('scan-')) return n.slice(5);
  const m = /^(.+)-([a-z0-9]{6})$/.exec(n);
  return m && /\d/.test(m[2]) ? m[1] : n;
}

/**
 * The folder an object goes in, from its entry: tags, kind, category, source. → 'vehicles/road' etc. Used for one
 * the layout does not know yet; the layout's own places are the ones chosen.
 */
export function folderFor(id, entry = {}) {
  const tags = new Set((entry.tags ?? []).map((t) => String(t).toLowerCase()));
  const cat = String(entry.category ?? '').toLowerCase();
  const kind = entry.kind ?? '';
  const n = String(id);
  if (tags.has('scan') || n.startsWith('scan-') || entry.source === 'scan') return 'scans';
  if (!n.startsWith('example-')) return 'imported';
  if (has(tags, 'tree') && !has(tags, 'shrub')) return 'nature/trees';
  if (has(tags, 'hedge', 'grass', 'flowers', 'flowerbed', 'plant', 'shrub', 'mushroom', 'fungus', 'groundcover')) return 'nature/plants';
  if (has(tags, 'rock', 'boulder', 'cliff')) return 'nature/rocks';
  if (kind === 'creature' || has(tags, 'creature', 'animal')) {
    if (has(tags, 'fantasy', 'monster', 'dragon', 'sea monster')) return 'creatures/fantasy';
    if (has(tags, 'insect', 'beetle', 'ant', 'bee', 'butterfly', 'spider')) return 'creatures/insects';
    if (has(tags, 'human', 'person')) return 'creatures/humans';
    if (has(tags, 'bird')) return 'creatures/birds';
    if (has(tags, 'sea', 'fish', 'whale', 'dolphin', 'shark')) return 'creatures/sea';
    return 'creatures/animals';
  }
  if (has(tags, 'shield')) return 'kit/shields';
  if (has(tags, 'jewellery', 'jewelry')) return 'kit/jewellery';
  if (has(tags, 'helmet', 'mask', 'eyewear', 'glasses', 'hat')) return 'kit/headgear';
  if (has(tags, 'armour', 'armor') && has(tags, 'garment')) return 'kit/armour';
  if (has(tags, 'weapon', 'sword', 'gun', 'polearm')) return kind === 'vehicle' ? 'vehicles/military' : 'kit/weapons';
  if (has(tags, 'garment')) return 'kit/garments';
  if (has(tags, 'tool')) return 'kit/tools';
  if (has(tags, 'ship', 'frigate', 'sailing ship', 'submarine', 'galleon')) return kind === 'vehicle' ? 'ships/ships' : 'ships/parts';
  if (has(tags, 'boat', 'canoe', 'raft')) return 'ships/boats';
  if (kind === 'vehicle' || has(tags, 'vehicle')) {
    if (has(tags, 'aircraft', 'helicopter', 'jet', 'drone', 'plane', 'spaceship')) return 'vehicles/air';
    if (has(tags, 'tank', 'military', 'missile', 'rocket', 'armour')) return 'vehicles/military';
    if (has(tags, 'train', 'rail', 'tram')) return 'vehicles/rail';
    if (has(tags, 'bike', 'bicycle', 'motorcycle', 'scooter')) return 'vehicles/two-wheel';
    if (has(tags, 'siege', 'catapult', 'trebuchet', 'ballista')) return 'vehicles/siege';
    if (has(tags, 'port', 'crane')) return 'machines/harbour';
    return 'vehicles/road';
  }
  if (has(tags, 'crane', 'gantry')) return 'machines/harbour';
  if (has(tags, 'solar', 'turbine', 'generator', 'power') && !has(tags, 'pickup')) return 'machines/energy';
  if (has(tags, 'antenna', 'mast', 'jammer', 'radio')) return 'machines/comms';
  if (has(tags, 'furniture')) return 'furniture';
  if (has(tags, 'door', 'gate', 'window', 'wall', 'portcullis', 'drawbridge')) return 'buildings/parts';
  if (kind === 'building' || has(tags, 'building', 'house')) return 'buildings';
  if (has(tags, 'village')) return 'props/village';
  if (has(tags, 'pickup')) return 'props/pickups';
  if (has(tags, 'light', 'lamp', 'candle', 'lantern', 'torch')) return 'props/lights';
  if (has(tags, 'sign', 'traffic', 'road')) return 'props/signs';
  if (has(tags, 'crate', 'barrel', 'container', 'box', 'drum', 'cylinder', 'sack')) return 'props/containers';
  if (has(tags, 'range', 'target', 'shooting')) return 'props/range';
  if (has(tags, 'city', 'street', 'security')) return 'props/city';
  if (has(tags, 'nature') || cat.includes('nature')) return 'nature';
  return 'props';
}

/* ------------------------------------------------------------------ the tree as it is */

/** Every object folder under objects/ (a folder with an entry.json): its path (the id it has there). */
async function objectFolders(dir = OBJECTS, at = '') {
  const out = [];
  for (const d of await readdir(dir, { withFileTypes: true }).catch(() => [])) {
    if (!d.isDirectory()) continue;
    const p = at ? `${at}/${d.name}` : d.name;
    if (existsSync(join(dir, d.name, 'entry.json'))) out.push(p);
    else out.push(...(await objectFolders(join(dir, d.name), p)));
  }
  return out;
}

const readJson = async (p) => JSON.parse(await readFile(p, 'utf8'));
const tracked = (p) => {
  try {
    execFileSync('git', ['ls-files', '--error-unmatch', p], { cwd: ROOT, stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
};
/** A file or folder moved (git mv when git keeps it, else renamed). */
async function move(from, to, { force = false } = {}) {
  await mkdir(dirname(to), { recursive: true });
  if (tracked(from)) {
    try {
      execFileSync('git', ['mv', ...(force ? ['-f'] : []), posix(relative(ROOT, from)), posix(relative(ROOT, to))], { cwd: ROOT, stdio: 'pipe' });
      return;
    } catch {
      // (some of it untracked: moved as files)
    }
  }
  if (force && existsSync(to)) await rm(to, { recursive: true, force: true });
  await rename(from, to);
}
/** Every file under a folder (relative paths). */
async function filesUnder(dir, at = '') {
  const out = [];
  for (const d of await readdir(dir, { withFileTypes: true })) {
    const p = at ? `${at}/${d.name}` : d.name;
    if (d.isDirectory()) out.push(...(await filesUnder(join(dir, d.name), p)));
    else out.push(p);
  }
  return out;
}

/** The repo's text files the rewrite reads (relative, posix). */
async function textFiles() {
  const out = [];
  const walk = async (dir) => {
    for (const d of await readdir(dir, { withFileTypes: true }).catch(() => [])) {
      if (SKIP_DIRS.has(d.name)) continue;
      const p = join(dir, d.name);
      if (d.isDirectory()) { if (!SKIP_PATHS.has(posix(relative(ROOT, p)))) await walk(p); }
      else if (TEXT.test(d.name)) out.push(posix(relative(ROOT, p)));
    }
  };
  for (const w of WALK) await walk(join(ROOT, w));
  for (const d of await readdir(ROOT, { withFileTypes: true })) if (d.isFile() && /\.(md|html|js|mjs|json)$/i.test(d.name) && d.name !== 'package-lock.json') out.push(d.name);
  return out.filter((p) => !KEEP_FILES.has(p));
}

const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** A rewriter of old ids to their ids now (a whole id only). → (text) → [text, count]. */
export function idRewriter(aliases) {
  const olds = Object.keys(aliases).sort((a, b) => b.length - a.length);
  if (!olds.length) return (t) => [t, 0];
  const re = new RegExp(`(?<![A-Za-z0-9_-])(${olds.map(esc).join('|')})(?![A-Za-z0-9_-])`, 'g');
  return (text) => {
    let n = 0;
    const out = text
      .split('\n')
      .map((line) => (line.includes('libraryLayout:keep') ? line : line.replace(re, (m) => (n++, aliases[m]))))
      .join('\n');
    return [out, n];
  };
}

/** The aliases' module (objects/libraryIds.js reads it), from the layout. */
export function aliasesModule(L) {
  const sorted = (o) => Object.fromEntries(Object.entries(o ?? {}).sort((a, b) => a[0].localeCompare(b[0])));
  return `/**
 * Written by scripts/libraryLayout.mjs from public/library/layout.json (do not edit: edit the layout, run the script).
 * LIBRARY_ALIASES: an old id → the 📦 object's id now; LIBRARY_FOLDERS: the folders' names (objects/libraryIds.js).
 */
export const LIBRARY_ALIASES = ${JSON.stringify(sorted(L.objects), null, 1)};

export const LIBRARY_FOLDERS = ${JSON.stringify(L.folders ?? {}, null, 1)};
`;
}

/* ------------------------------------------------------------------ the run */

export async function run({ dry = false, check = false, log = console.log } = {}) {
  const write = !dry && !check;
  const todo = [];
  const L = await readJson(LAYOUT);
  L.objects ??= {};
  L.folders ??= {};
  const known = new Set(Object.values(L.objects));
  const tops = new Set(Object.keys(L.folders).map((f) => f.split('/')[0]));
  let folders = await objectFolders();

  // 1. a flat object the layout does not know: placed by its entry
  for (const id of folders) {
    if (id.includes('/') || L.objects[id] || tops.has(id)) continue;
    const E = await readJson(join(OBJECTS, id, 'entry.json')).catch(() => ({}));
    const f = folderFor(id, E);
    let to = `${f}/${plainName(id)}`;
    for (let k = 2; known.has(to) || (existsSync(join(OBJECTS, ...to.split('/'))) && to !== id); k++) to = `${f}/${plainName(id)}-${k}`;
    L.objects[id] = to;
    known.add(to);
    todo.push(`new in the layout: ${id} → ${to}`);
  }

  // 2. each old folder to its place
  let moved = 0;
  for (const [old, to] of Object.entries(L.objects)) {
    const from = join(OBJECTS, old);
    if (!existsSync(join(from, 'entry.json')) && !existsSync(from)) continue;
    const dest = join(OBJECTS, ...to.split('/'));
    todo.push(`move: ${old} → ${to}${existsSync(dest) ? ' (its files over the one there)' : ''}`);
    moved++;
    if (!write) continue;
    if (!existsSync(dest)) await move(from, dest);
    else {
      for (const f of await filesUnder(from)) await move(join(from, ...f.split('/')), join(dest, ...f.split('/')), { force: true });
      await rm(from, { recursive: true, force: true });
    }
  }
  if (write && moved) folders = await objectFolders();

  // 3. the old ids in the repo's text files
  const rewrite = idRewriter(L.objects);
  let files = 0, ids = 0;
  for (const p of await textFiles()) {
    if (p.startsWith('public/examples/objects/')) continue;
    const text = await readFile(join(ROOT, p), 'utf8');
    const [out, n] = rewrite(text);
    if (!n) continue;
    files++;
    ids += n;
    todo.push(`rewrite: ${p} (${n})`);
    if (write) await writeFile(join(ROOT, p), out);
  }

  // 3b. the examples' indexes say each file's size (scripts/scenes.mjs: its text's bytes): a file rewritten, its size again
  const EX = join(ROOT, 'public', 'examples');
  for (const d of await readdir(EX, { withFileTypes: true }).catch(() => [])) {
    if (!d.isDirectory() || d.name === 'objects') continue;
    const ip = join(EX, d.name, 'index.json');
    const X = await readJson(ip).catch(() => null);
    const list = X?.items ?? X?.projects;
    if (!Array.isArray(list)) continue;
    let changed = false;
    for (const e of list) {
      if (typeof e.bytes !== 'number') continue;
      // (a kind's item: its file from examples/; a scene project's: its scene file in its folder)
      const rel = e.file ?? (e.scene && !e.base ? `${d.name}/${e.id}/${e.scene}` : null);
      if (!rel) continue;
      const text = await readFile(join(EX, ...rel.split('/')), 'utf8').catch(() => null);
      if (text == null) continue;
      const n = Buffer.byteLength(lf(text));
      if (n !== e.bytes) {
        todo.push(`index: examples/${rel} is ${n} bytes (was ${e.bytes})`);
        e.bytes = n;
        changed = true;
      }
    }
    if (changed && write) await writeFile(ip, JSON.stringify(X, null, 1) + '\n');
  }

  // 4. each entry's id its path; the index its ids now
  for (const id of write ? folders : []) {
    const p = join(OBJECTS, ...id.split('/'), 'entry.json');
    const E = await readJson(p).catch(() => null);
    if (E && E.id !== id) {
      todo.push(`entry id: ${id} (was ${E.id})`);
      E.id = id;
      await writeFile(p, JSON.stringify(E, null, 1) + '\n');
    }
  }
  const ip = join(OBJECTS, 'index.json');
  const I = await readJson(ip).catch(() => ({ format: 'fireSim.projectObjects', version: 1, items: [] }));
  const byId = new Map();
  let indexChanged = false;
  for (const it0 of I.items ?? []) {
    const it = { ...it0, id: L.objects[it0.id] ?? it0.id };
    if (it.id !== it0.id) indexChanged = true;
    const was = byId.get(it.id);
    if (was) indexChanged = true;
    if (!was || String(it.savedAt ?? '') > String(was.savedAt ?? '')) byId.set(it.id, it);
  }
  for (const id of folders) {
    const there = existsSync(join(OBJECTS, ...id.split('/'), 'entry.json'));
    if (!there || byId.has(id) || byId.has(L.objects[id])) continue;
    const E = await readJson(join(OBJECTS, ...id.split('/'), 'entry.json'));
    byId.set(id, { id, name: E.name ?? id, rev: E.rev ?? 0, savedAt: E.savedAt ?? new Date(0).toISOString(), files: (E.files ?? []).map((f) => f.name), ...(E.thumbFile ? { thumb: E.thumbFile } : {}) });
    indexChanged = true;
    todo.push(`index: ${id} listed`);
  }
  if (indexChanged) {
    todo.push('index: its ids now');
    I.items = [...byId.values()].sort((a, b) => String(a.name).localeCompare(String(b.name)));
    if (write) await writeFile(ip, JSON.stringify(I, null, 1) + '\n');
  }

  // 5. the aliases' module
  const mod = aliasesModule(L);
  const had = await readFile(ALIASES, 'utf8').catch(() => null);
  if (lf(had) !== mod) {
    todo.push('write: src/objects/libraryAliases.js');
    if (write) await writeFile(ALIASES, mod);
  }
  const layoutText = JSON.stringify({ ...L, objects: Object.fromEntries(Object.entries(L.objects).sort((a, b) => a[1].localeCompare(b[1]))) }, null, 1) + '\n';
  if (layoutText !== lf(await readFile(LAYOUT, 'utf8'))) {
    todo.push('write: public/library/layout.json');
    if (write) await writeFile(LAYOUT, layoutText);
  }

  // 6. the object examples' copies of the library
  if (existsSync(POINTERS)) {
    todo.push('remove: public/examples/objects/ (File › Open › Objects reads the library)');
    if (write) {
      try {
        execFileSync('git', ['rm', '-r', '-q', '--cached', '--ignore-unmatch', 'public/examples/objects'], { cwd: ROOT, stdio: 'pipe' });
      } catch {
        // (not in git)
      }
      await rm(POINTERS, { recursive: true, force: true });
    }
  }

  for (const t of todo) log(t);
  log(`library layout: ${moved} moved, ${ids} ids in ${files} files${write ? ' rewritten' : ''}, ${Object.keys(L.objects).length} in the layout${todo.length ? '' : ' (nothing to do)'}`);
  return { todo, moved, files, ids };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const a = process.argv.slice(2);
  const check = a.includes('--check');
  const R = await run({ dry: a.includes('--dry'), check });
  if (check && R.todo.length) {
    console.error('library layout: not done (node scripts/libraryLayout.mjs)');
    process.exitCode = 1;
  }
}
