#!/usr/bin/env node
/**
 * Move source files or folders and rewrite every reference to them (FEAT-234 SL-0; docs/engine/src-layout.md).
 *
 *   node scripts/moveModule.mjs [--dry] <from> <to>               one file or folder (paths from the repo root)
 *   node scripts/moveModule.mjs [--dry] --plan scripts/moves/x.json   many: [{ "from": "src/a/b.js", "to": "src/c/b.js" }, …]
 *                                                                  (or { "moves": [...] }; a folder's `to` is its new folder)
 *   node scripts/moveModule.mjs --rewrite-only --plan …            the moves already done: only rewrite the references
 *   node scripts/moveModule.mjs --docs --rewrite-only --plan …     … in docs/ and the root *.md too (best effort)
 *
 * --dry prints what it would do (the moves, the files it would change, the counts) and changes nothing.
 * --docs adds docs/**.md and the root *.md to the files rewritten (otherwise docs/ is left alone).
 *
 * What it rewrites, in src/, test/, scripts/ (not planSync*), the root *.html, vite.config.js and the JSON of public/
 * that names src paths:
 *   - every quoted relative specifier ('./x.js', "../a/b.js", `../c.js`) that resolves to a moved file: static
 *     import / export … from, import(), new URL('./x.worker.js', import.meta.url), `with { type: 'json' }`,
 *     <script src>, a test's readFileSync(new URL('../src/…', import.meta.url)); a moved file's own relative
 *     specifiers to the files that stay; markdown links ](../src/…) in docs;
 *   - every mention of a moved file as `src/<old>` (string literals such as 'src/groups/stage.js', comments, JSON
 *     `driver` fields, HTML) → `src/<new>`; a whole moved folder `src/<old>/` → `src/<new>/`;
 *   - a bare mention `<folder>/<file>.js` (the folder named from src/, as comments, help.html and the rig files'
 *     `driver` fields write them),
 *     when nothing path-like stands before it → `<new>`.
 * It prints what it can't map: a mention of a folder whose files went to several places (`src/ship/`).
 * The tree is CRLF: the text is changed in place, the line ends are kept. Moves are `git mv` (the history follows).
 */
import { readFileSync, writeFileSync, existsSync, statSync, readdirSync, mkdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join, dirname, relative, resolve, posix } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const rel = (abs) => relative(ROOT, abs).split('\\').join('/');

const args = process.argv.slice(2);
const flag = (f) => { const i = args.indexOf(f); if (i < 0) return false; args.splice(i, 1); return true; };
const DRY = flag('--dry');
const DIFF = flag('--diff'); // with --dry: the changed lines
const skip = []; // --skip <path>: a file left alone (another branch edits it; rerun --rewrite-only after it merges)
for (let i; (i = args.indexOf('--skip')) >= 0;) { skip.push(norm(args[i + 1])); args.splice(i, 2); }
const DOCS = flag('--docs');
const REWRITE_ONLY = flag('--rewrite-only');
let planFiles = [];
for (let i; (i = args.indexOf('--plan')) >= 0;) { planFiles.push(args[i + 1]); args.splice(i, 2); }

const moves = [];
for (const p of planFiles) {
  const j = JSON.parse(readFileSync(resolve(ROOT, p), 'utf8'));
  moves.push(...(Array.isArray(j) ? j : j.moves));
}
if (args.length === 2) moves.push({ from: args[0], to: args[1] });
if (!moves.length || args.length % 2) {
  console.error('usage: node scripts/moveModule.mjs [--dry] [--docs] [--rewrite-only] (<from> <to> | --plan moves.json)');
  process.exit(2);
}
function norm(p) { return p.split('\\').join('/').replace(/^\.\//, '').replace(/\/$/, ''); }

// ---- the file map: old path → new path (repo-relative, posix) ----
const walk = (dir, out = []) => {
  if (!existsSync(dir)) return out;
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    if (e.name === 'node_modules' || e.name === 'dist' || e.name.startsWith('.')) continue;
    const p = join(dir, e.name);
    if (e.isDirectory()) walk(p, out); else out.push(p);
  }
  return out;
};
const fileMap = new Map();   // old → new, every file
const folderMap = new Map(); // old folder → new folder (a whole folder moved)
for (const m of moves) {
  const from = norm(m.from), to = norm(m.to);
  // already moved (--rewrite-only): the files are at `to`
  const at = REWRITE_ONLY ? to : from;
  const abs = resolve(ROOT, at);
  if (!existsSync(abs)) { console.error(`not found: ${at}`); process.exit(1); }
  if (statSync(abs).isDirectory()) {
    folderMap.set(from, to);
    for (const f of walk(abs)) { const r = rel(f); const tail = r.slice(at.length); fileMap.set(from + tail, to + tail); }
  } else fileMap.set(from, to);
}
for (const [o, n] of fileMap) if (!REWRITE_ONLY && existsSync(resolve(ROOT, n))) { console.error(`target exists: ${n} (from ${o})`); process.exit(1); }
const newToOld = new Map([...fileMap].map(([o, n]) => [n, o]));

// folders whose files all went elsewhere but not to one place: mentions of them can't be mapped
const oldFolders = new Set();
for (const o of fileMap.keys()) oldFolders.add(posix.dirname(o));

// ---- the files to rewrite ----
const CODE = /\.(m?js|html|css)$/;
let scan = [
  ...walk(join(ROOT, 'src')).filter((f) => CODE.test(f)),
  ...walk(join(ROOT, 'test')).filter((f) => /\.(m?js|json)$/.test(f)),
  ...walk(join(ROOT, 'scripts')).filter((f) => /\.(m?js)$/.test(f) && !/[\\/](planSync[^\\/]*|moveModule\.mjs)$/.test(f) && !/[\\/]moves[\\/]/.test(f)),
  ...readdirSync(ROOT).filter((f) => /\.html$/.test(f) || /^vite\.config\./.test(f)).map((f) => join(ROOT, f)),
  ...walk(join(ROOT, 'public')).filter((f) => f.endsWith('.json')),
];
if (DOCS) scan.push(...walk(join(ROOT, 'docs')).filter((f) => f.endsWith('.md')),
  ...readdirSync(ROOT).filter((f) => f.endsWith('.md')).map((f) => join(ROOT, f)));
scan = [...new Set(scan)].filter((f) => !skip.includes(rel(f)));

// does a path exist in the tree before the moves?
const existedBefore = (p) => fileMap.has(p) || (!newToOld.has(p) && existsSync(resolve(ROOT, p)) && statSync(resolve(ROOT, p)).isFile());

const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// longest first, so ship/frigateWorld.js wins over a shorter prefix
const oldSrc = [...fileMap.keys()].filter((o) => o.startsWith('src/')).sort((a, b) => b.length - a.length);
const srcRe = oldSrc.length ? new RegExp(`(?<![\\w-])src/(${oldSrc.map((o) => esc(o.slice(4))).join('|')})(?![\\w/])`, 'g') : null;
const bareRe = oldSrc.length ? new RegExp(`(?<![\\w.\\-/])(${oldSrc.map((o) => esc(o.slice(4))).join('|')})(?![\\w/])`, 'g') : null;
const folderRe = /(?<![\w-])src\/([\w/]+)\/(?![\w])/g;

const unmapped = [];
let changedFiles = 0, edits = 0;
const out = []; // [oldPath, newPath, text]
for (const abs of scan) {
  const nowPath = rel(abs);
  const oldPath = REWRITE_ONLY ? (newToOld.get(nowPath) ?? nowPath) : nowPath;
  const newPath = fileMap.get(oldPath) ?? oldPath;
  const raw = readFileSync(abs, 'utf8');
  let text = raw;
  // (--rewrite-only: a moved file's own specifiers are already right from where it is now)
  const oldDir = posix.dirname(REWRITE_ONLY ? nowPath : oldPath), newDir = posix.dirname(newPath);
  const isJson = abs.endsWith('.json');
  if (isJson && !text.includes('src/') && !(bareRe && bareRe.test(text))) continue;
  if (bareRe) bareRe.lastIndex = 0;
  const fixRel = (spec) => {
    const [p, tail = ''] = spec.split(/(?=[?#])/);
    const target = posix.normalize(posix.join(oldDir, p));
    // a target not in this tree (a submodule not checked out): still kept right when the file itself moves
    if (!existedBefore(target) && oldDir === newDir) return null;
    const to = fileMap.get(target) ?? target;
    if (to === target && oldDir === newDir) return null;
    let r = posix.relative(newDir, to);
    if (!r.startsWith('.')) r = './' + r;
    return r + tail === spec ? null : r + tail;
  };
  if (!isJson) {
    // quoted relative specifiers
    text = text.replace(/(['"`])(\.\.?\/[^'"`\s$]*)\1/g, (m, q, spec) => { const r = fixRel(spec); if (!r) return m; edits++; return q + r + q; });
    // markdown links
    if (abs.endsWith('.md')) text = text.replace(/\]\((\.\.?\/[^)\s]+)\)/g, (m, spec) => { const r = fixRel(spec); if (!r) return m; edits++; return `](${r})`; });
  }
  if (srcRe) text = text.replace(srcRe, (m, o) => { edits++; return fileMap.get('src/' + o); });
  if (bareRe) text = text.replace(bareRe, (m, o) => { edits++; return fileMap.get('src/' + o).slice(4); });
  text = text.replace(folderRe, (m, f) => {
    const o = 'src/' + f;
    if (folderMap.has(o)) { edits++; return folderMap.get(o) + '/'; }
    if (oldFolders.has(o) && !existsAfter(o)) unmapped.push(`${newPath}: ${m}`);
    return m;
  });
  if (text !== raw || oldPath !== newPath) out.push([oldPath, newPath, text, text !== raw]);
  if (oldDir !== newDir) for (const m of text.matchAll(/`\.\.?\/[^`]*\$\{/g)) unmapped.push(`${newPath}: a relative path built in a template, check by hand: ${m[0]}…`);
  if (text !== raw) changedFiles++;
  if (DIFF && text !== raw) {
    const a = raw.split('\n'), b = text.split('\n');
    for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) console.log(`  ${newPath}:${i + 1}: ${b[i].trim().slice(0, 160)}`);
  }
}
function existsAfter(folder) { // a folder some file still lives in after the moves
  const pre = folder + '/';
  for (const f of walk(resolve(ROOT, folder))) { const r = rel(f); if (!fileMap.has(r)) return true; }
  for (const n of fileMap.values()) if (n.startsWith(pre)) return true;
  return false;
}

// ---- do it ----
const moved = REWRITE_ONLY ? [] : [...fileMap];
console.log(`${DRY ? '[dry] ' : ''}${moved.length} file(s) to move, ${changedFiles} file(s) rewritten, ${edits} reference(s)`);
for (const [o, n] of moved) console.log(`  mv ${o} → ${n}`);
for (const [o, n, , ch] of out) if (ch) console.log(`  edit ${n}${o !== n ? ` (was ${o})` : ''}`);
if (unmapped.length) {
  console.log(`not rewritten (a folder now split, or a path built at run time; fix by hand):`);
  for (const u of [...new Set(unmapped)]) console.log(`  ${u}`);
}
if (DRY) process.exit(0);
for (const [o, n] of moved) {
  mkdirSync(dirname(resolve(ROOT, n)), { recursive: true });
  execFileSync('git', ['mv', o, n], { cwd: ROOT, stdio: 'inherit' });
}
for (const [, n, text, ch] of out) if (ch) writeFileSync(resolve(ROOT, n), text);
