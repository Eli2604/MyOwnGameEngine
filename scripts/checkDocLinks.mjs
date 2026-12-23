#!/usr/bin/env node
/**
 * The documentation's links checked (WP-K): every relative markdown link `[text](target)` and reference link
 * `[id]: target` in README.md and docs/**.md resolved to a file or folder, and its `#anchor` (if any, into a .md)
 * found among the target's headings by GitHub's slug rules (or an explicit `<a name|id="…">`); plus the doc
 * links cited in the code under src/, test/ and scripts/ (`docs/….md` or `docs/….md#anchor` in a comment or a
 * message, read from the repository root).
 *
 *   node scripts/checkDocLinks.mjs [--quiet] [--json]
 *
 * Prints each broken link as `file:line  target  (why)` and exits 1 if there is one. External links (http:,
 * mailto:, …) are not fetched. Links inside code spans and fenced code blocks are not links and are skipped.
 * The functions are exported for test/docLinks.test.js.
 */
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** GitHub's heading slug: lower case, the inline markup reduced to its text, punctuation dropped, spaces to '-'. */
export function slugify(heading) {
  let t = heading;
  t = t.replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1');      // images: their alt text
  t = t.replace(/\[([^\]]*)\]\([^)]*\)/g, '$1');       // links: their text
  t = t.replace(/\[([^\]]*)\]\[[^\]]*\]/g, '$1');      // reference links
  t = t.replace(/<[^>]+>/g, '');                       // inline html tags
  t = t.trim().toLowerCase();
  t = t.replace(/[^\p{L}\p{M}\p{N}\p{Pc} -]/gu, '');   // GitHub keeps letters, marks, numbers, '_', ' ' and '-'
  return t.replace(/ /g, '-');
}

/** The lines of a markdown text with fenced code blocks blanked (so neither headings nor links are read there). */
export function proseLines(text) {
  const lines = text.split(/\r?\n/);
  let fence = null;
  return lines.map((l) => {
    const m = /^\s{0,3}(`{3,}|~{3,})/.exec(l);
    if (fence) {
      if (m && m[1][0] === fence[0] && m[1].length >= fence.length && /^\s*(`+|~+)\s*$/.test(l)) fence = null;
      return '';
    }
    if (m) { fence = m[1]; return ''; }
    return l;
  });
}

/** The anchors a markdown text defines: its headings' slugs (with GitHub's -1, -2 for repeats) and html anchors. */
export function anchorsOf(text) {
  const out = new Set();
  const seen = new Map();
  for (const l of proseLines(text)) {
    const h = /^\s{0,3}#{1,6}\s+(.*?)\s*#*\s*$/.exec(l);
    if (h) {
      const base = slugify(h[1]);
      const n = seen.get(base) ?? 0;
      seen.set(base, n + 1);
      out.add(n ? `${base}-${n}` : base);
    }
    for (const a of l.matchAll(/<a\s[^>]*?(?:name|id)\s*=\s*["']([^"']+)["']/gi)) out.add(a[1]);
  }
  return out;
}

const stripCodeSpans = (l) => l.replace(/(`+)(?:(?!\1).)*?\1/g, (s) => ' '.repeat(s.length));

/** The links of a markdown text: { line, target } for inline links/images and reference definitions. */
export function linksOf(text) {
  const out = [];
  proseLines(text).forEach((raw, i) => {
    const l = stripCodeSpans(raw);
    for (const m of l.matchAll(/\]\(\s*(<[^>]*>|[^)\s]*(?:\([^)\s]*\)[^)\s]*)*)(?:\s+(?:"[^"]*"|'[^']*'))?\s*\)/g)) {
      out.push({ line: i + 1, target: m[1].replace(/^<|>$/g, '') });
    }
    const r = /^\s{0,3}\[[^\]]+\]:\s*(<[^>]*>|\S+)/.exec(l);
    if (r) out.push({ line: i + 1, target: r[1].replace(/^<|>$/g, '') });
  });
  return out;
}

const isExternal = (t) => /^[a-z][a-z0-9+.-]*:/i.test(t) || t.startsWith('//');

function walk(dir, keep, out = []) {
  if (!existsSync(dir)) return out;
  for (const d of readdirSync(dir, { withFileTypes: true })) {
    if (d.name === 'node_modules' || d.name.startsWith('.')) continue;
    const p = path.join(dir, d.name);
    if (d.isDirectory()) walk(p, keep, out);
    else if (keep(d.name)) out.push(p);
  }
  return out;
}

/** Checks the repository at `root`; returns { checked, broken: [{ file, line, target, why }] }. */
export function checkDocLinks(root = ROOT) {
  const anchorCache = new Map();
  const anchors = (file) => {
    if (!anchorCache.has(file)) anchorCache.set(file, anchorsOf(readFileSync(file, 'utf8')));
    return anchorCache.get(file);
  };
  const broken = [];
  let checked = 0;
  const rel = (f) => path.relative(root, f).split(path.sep).join('/');

  const check = (file, line, target, baseDir) => {
    if (!target || isExternal(target)) return;
    checked++;
    const hash = target.indexOf('#');
    let filePart = hash >= 0 ? target.slice(0, hash) : target;
    const frag = hash >= 0 ? target.slice(hash + 1) : '';
    filePart = filePart.replace(/\?.*$/, '');
    let dest;
    try { dest = filePart ? path.resolve(baseDir, decodeURIComponent(filePart)) : file; } catch { dest = path.resolve(baseDir, filePart); }
    if (filePart && !existsSync(dest)) { broken.push({ file: rel(file), line, target, why: 'no such file' }); return; }
    if (!frag || !/\.md$/i.test(dest) || !statSync(dest).isFile()) return;
    let f = frag;
    try { f = decodeURIComponent(frag); } catch { /* keep it as written */ }
    const set = anchors(dest);
    if (!set.has(f) && !set.has(f.toLowerCase())) broken.push({ file: rel(file), line, target, why: `no heading #${frag} in ${rel(dest)}` });
  };

  const mdFiles = [path.join(root, 'README.md'), ...walk(path.join(root, 'docs'), (n) => /\.md$/i.test(n))].filter((f) => existsSync(f));
  for (const file of mdFiles) {
    for (const { line, target } of linksOf(readFileSync(file, 'utf8'))) check(file, line, target, path.dirname(file));
  }

  // the doc links cited in the code (comments, messages): docs/…md(#anchor), read from the repository root
  const codeFiles = ['src', 'test', 'scripts'].flatMap((d) => walk(path.join(root, d), (n) => /\.(m?js|cjs|ts|glsl|html|css|ps1|sh)$/i.test(n)));
  for (const file of codeFiles) {
    readFileSync(file, 'utf8').split(/\r?\n/).forEach((l, i) => {
      for (const m of l.matchAll(/(?<![\w./-])(docs\/[\w./-]*?\.md)(#[\w%-]+)?/g)) check(file, i + 1, m[1] + (m[2] ?? ''), root);
    });
  }
  return { checked, files: mdFiles.length + codeFiles.length, broken };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const { checked, files, broken } = checkDocLinks(ROOT);
  if (args.includes('--json')) console.log(JSON.stringify({ checked, files, broken }, null, 2));
  else {
    for (const b of broken) console.log(`${b.file}:${b.line}  ${b.target}  (${b.why})`);
    if (!args.includes('--quiet') || broken.length) console.log(`${checked} links in ${files} files checked; ${broken.length} broken.`);
  }
  process.exit(broken.length ? 1 : 0);
}
