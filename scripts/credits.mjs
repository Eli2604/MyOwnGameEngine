#!/usr/bin/env node
/**
 * assets/CREDITS.md written from what the repo holds (AAA roadmap A0; decisions D2/D3: CC0 assets, permissive code
 * vendored with its licence file; no credits screen): a plain list of every CC0 or permissive source, found when it runs,
 * so whatever is added with its licence (a texture set, an HDRI, a vendored file) is listed the next time:
 *
 *  - every licence file (LICENSE, LICENCE, COPYING, NOTICE, any extension) under assets/, public/, src/ and tools/;
 *  - beside it, a manifest.json's entries with a `license` (assets/textures/, assets/hdri/: source, author, URL);
 *  - every library object whose entry.json says its licence (`licence`, `license`, or its design's: the Poly Haven scans);
 *  - assets/credits.also.json: sources that have no file of their own to carry a licence (data built into the code).
 *
 *   node scripts/credits.mjs            write assets/CREDITS.md
 *   node scripts/credits.mjs --check    say whether it is as the repo is now (exit 1 if not)
 *
 * test/credits.test.js checks that CREDITS.md lists every licence file found and is up to date.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const ROOT = fileURLToPath(new URL('../', import.meta.url));
export const CREDITS = 'assets/CREDITS.md';
const WALK = ['assets', 'public', 'src', 'tools'];
const SKIP = new Set(['node_modules', '.git', 'dist', 'bench', 'scratchpad']);
export const LICENCE_FILE = /^(licen[cs]e|copying|notice)([._-][\w.-]*)?$/i;

const posix = (p) => p.split(path.sep).join('/');

/** Every file under the folders (repo-relative, '/'), skipping node_modules and the like. */
function walk(root, dirs, keep) {
  const out = [];
  const go = (rel) => {
    let list;
    try {
      list = fs.readdirSync(path.join(root, rel), { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of list) {
      const p = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) {
        if (!SKIP.has(e.name)) go(p);
      } else if (keep(e.name, p)) out.push(p);
    }
  };
  for (const d of dirs) go(d);
  return out.sort();
}

/** The licence files in the repo (repo-relative paths, sorted). */
export const licenceFiles = (root = ROOT) => walk(root, WALK, (n) => LICENCE_FILE.test(n));

/** A licence's name from its text. */
export function licenceName(text) {
  const t = String(text ?? '');
  if (/\bCC0\b|publicdomain\/zero/i.test(t)) return 'CC0 1.0';
  if (/CC\s*BY\s*4\.0/i.test(t)) return 'CC BY 4.0';
  if (/\bMIT License\b|\bMIT licen[cs]e\b|^MIT$/im.test(t)) return 'MIT';
  if (/Apache License|Apache-2\.0/i.test(t)) return 'Apache-2.0';
  if (/\bISC\b/.test(t)) return 'ISC';
  if (/BSD/.test(t)) return 'BSD';
  if (/public domain/i.test(t)) return 'public domain';
  return 'see the file';
}

const firstUrl = (t) => /https?:\/\/[^\s)"'>]+/.exec(String(t ?? ''))?.[0]?.replace(/[.,;:]+$/, '') ?? null;
const readJson = (p) => {
  try {
    return JSON.parse(fs.readFileSync(p, 'utf8'));
  } catch {
    return null;
  }
};

/**
 * The credits, as data: { files: [{ path, licence, source, about }], sets: [{ where, name, source, author, licence }],
 * objects: [{ id, name, source, author, licence }], also: [{ name, where, source, author, licence }] }.
 */
export function gatherCredits(root = ROOT) {
  const files = licenceFiles(root).map((p) => {
    const text = fs.readFileSync(path.join(root, p), 'utf8');
    const about = text.split(/\r?\n/).find((l) => l.trim())?.trim() ?? '';
    return { path: p, licence: licenceName(text), source: firstUrl(text), about: about.length > 160 ? `${about.slice(0, 157)}…` : about };
  });
  // (a manifest beside a licence file: its entries)
  const sets = [];
  for (const dir of [...new Set(files.map((f) => path.posix.dirname(f.path)))]) {
    const M = readJson(path.join(root, dir, 'manifest.json'));
    if (!M || typeof M !== 'object') continue;
    for (const [name, e] of Object.entries(M)) {
      if (!e || typeof e !== 'object' || !(e.license || e.licence)) continue;
      sets.push({ where: `${dir}/${e.file ?? name}`, name, source: e.url ?? e.src ?? null, author: e.author ?? null, licence: e.license ?? e.licence });
    }
  }
  // (the library's objects that say their licence)
  const objects = [];
  const LIB = 'public/library/objects';
  for (const p of walk(root, [LIB], (n) => n === 'entry.json')) {
    const E = readJson(path.join(root, p));
    const lic = E?.licence ?? E?.license ?? E?.design?.license ?? E?.design?.licence;
    if (!lic) continue;
    const id = path.posix.dirname(p).slice(LIB.length + 1);
    objects.push({ id, name: E.name ?? id, source: E.design?.url ?? E.url ?? (/^https?:/.test(E.source ?? '') ? E.source : null), author: E.design?.by ?? E.author ?? null, licence: lic });
  }
  const also = readJson(path.join(root, 'assets/credits.also.json'))?.sources ?? [];
  return { files, sets, objects, also };
}

const cell = (v) => (v == null || v === '' ? '—' : String(v).replace(/\|/g, '\\|'));
const link = (u) => (u && /^https?:/.test(u) ? `<${u}>` : cell(u));

/** CREDITS.md's text (LF; written with CRLF). */
export function renderCredits(C) {
  const L = [];
  L.push('# Credits: the CC0 and permissive sources in this repo');
  L.push('');
  L.push('Written by `node scripts/credits.mjs` from the licence files, the manifests beside them, the library objects that');
  L.push('state their licence and `assets/credits.also.json` (test/credits.test.js checks it is up to date). Assets are CC0');
  L.push('only (decision D3); code and data under a permissive licence keep their licence file beside them (D2). No credits');
  L.push('screen. See also [free asset sources](../docs/engine/free-asset-sources.md).');
  L.push('');
  L.push('## Licence files');
  L.push('');
  L.push('| file | licence | source | what |');
  L.push('|---|---|---|---|');
  for (const f of C.files) L.push(`| [${f.path}](../${f.path}) | ${cell(f.licence)} | ${link(f.source)} | ${cell(f.about)} |`);
  L.push('');
  L.push('## Texture sets and HDRIs');
  L.push('');
  L.push('| file | name | author | licence | source |');
  L.push('|---|---|---|---|---|');
  for (const s of C.sets) L.push(`| ${cell(s.where)} | ${cell(s.name)} | ${cell(s.author)} | ${cell(s.licence)} | ${link(s.source)} |`);
  L.push('');
  L.push('## Library objects');
  L.push('');
  L.push('| object | author | licence | source |');
  L.push('|---|---|---|---|');
  for (const o of C.objects) L.push(`| ${cell(o.id)} | ${cell(o.author)} | ${cell(o.licence)} | ${link(o.source)} |`);
  L.push('');
  L.push('## Built into the code');
  L.push('');
  L.push('| source | where | author | licence | link |');
  L.push('|---|---|---|---|---|');
  for (const a of C.also) L.push(`| ${cell(a.name)} | ${cell(a.where)} | ${cell(a.author)} | ${cell(a.licence)} | ${link(a.source)} |`);
  L.push('');
  return L.join('\n');
}

const crlf = (t) => t.replace(/\r?\n/g, '\r\n');

function main(argv) {
  const text = crlf(renderCredits(gatherCredits()));
  const p = path.join(ROOT, CREDITS);
  if (argv.includes('--check')) {
    const was = fs.existsSync(p) ? fs.readFileSync(p, 'utf8') : '';
    if (was === text) return void console.log(`${CREDITS}: up to date`);
    console.log(`${CREDITS}: out of date (node scripts/credits.mjs)`);
    process.exitCode = 1;
    return;
  }
  fs.writeFileSync(p, text);
  const C = gatherCredits();
  console.log(`${CREDITS}: ${C.files.length} licence files, ${C.sets.length} sets, ${C.objects.length} objects, ${C.also.length} more`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) main(process.argv.slice(2));
