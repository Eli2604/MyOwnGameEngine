#!/usr/bin/env node
/**
 * Small, bounded views of the source for a coding agent with a small context window (Continue with a
 * local model: docs/local-ai-continue.md). Every output is capped, so one command cannot fill the
 * agent's memory. Run through npm, which Continue lets run without asking:
 *
 *   npm run ctx -- size <file|dir> [...]          lines, characters and ~tokens of each file
 *   npm run ctx -- lines <file> <from> [to]       lines from..to (at most 150), numbered
 *   npm run ctx -- find <regex> [path] [max]      matching lines, file:line, at most max (40, at most 100)
 *
 * Patterns without spaces: npm on Windows drops the quotes, so write `a.b` or `a\sb` for "a b".
 */
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const SKIP = new Set(['node_modules', '.git', 'dist', 'vendor']);
const TEXT = /\.(m?js|cjs|ts|json|md|html|css|glsl|txt|ya?ml)$/i;
const MAX_LINES = 150;
const MAX_WIDTH = 240;
const tokens = (chars) => Math.round(chars / 3.5);
const clip = (s) => (s.length > MAX_WIDTH ? `${s.slice(0, MAX_WIDTH)} …(+${s.length - MAX_WIDTH} chars)` : s);
const rel = (p) => path.relative(ROOT, p).split(path.sep).join('/');

function* files(p) {
  const st = fs.statSync(p);
  if (st.isFile()) { yield p; return; }
  for (const e of fs.readdirSync(p, { withFileTypes: true })) {
    if (SKIP.has(e.name)) continue;
    const q = path.join(p, e.name);
    if (e.isDirectory()) yield* files(q);
    else if (TEXT.test(e.name)) yield q;
  }
}

const [cmd, ...args] = process.argv.slice(2);

if (cmd === 'size') {
  const rows = [];
  for (const a of args.length ? args : ['.']) for (const f of files(path.resolve(a))) {
    const s = fs.readFileSync(f, 'utf8');
    rows.push([rel(f), s.split('\n').length, s.length]);
  }
  rows.sort((x, y) => y[2] - x[2]);
  for (const [f, l, c] of rows.slice(0, 60)) console.log(`${f}: ${l} lines, ${c} chars, ~${tokens(c)} tokens${c > 20000 ? '  (too big to read whole: use lines/find)' : ''}`);
  if (rows.length > 60) console.log(`… ${rows.length - 60} more files (the 60 biggest shown)`);
} else if (cmd === 'lines') {
  const [f, a, b] = args;
  const all = fs.readFileSync(path.resolve(f), 'utf8').split('\n');
  const from = Math.max(1, +a || 1);
  const to = Math.min(all.length, +b || from + 60, from + MAX_LINES - 1);
  for (let i = from; i <= to; i++) console.log(`${i}\t${clip(all[i - 1])}`);
  console.log(`(${rel(path.resolve(f))}: lines ${from}-${to} of ${all.length}${to < all.length ? `; next: npm run ctx -- lines ${f} ${to + 1} ${to + 60}` : ''})`);
} else if (cmd === 'find') {
  const [pattern, where = 'src', m] = args;
  const max = Math.min(100, +m || 40);
  const re = new RegExp(pattern);
  let n = 0, more = 0;
  for (const f of files(path.resolve(where))) {
    const lines = fs.readFileSync(f, 'utf8').split('\n');
    lines.forEach((line, i) => {
      if (!re.test(line)) return;
      if (n < max) console.log(`${rel(f)}:${i + 1}: ${clip(line.trim())}`);
      else more++;
      n++;
    });
  }
  console.log(n ? `(${n} matches${more ? `; ${more} not shown: narrow the pattern or the path` : ''})` : '(no matches)');
} else {
  console.log('usage: npm run ctx -- size <file|dir>... | lines <file> <from> [to] | find <regex> [path] [max]');
  process.exitCode = 1;
}
