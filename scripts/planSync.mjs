#!/usr/bin/env node
/**
 * The one plan (WP-N, 2026-12-23): docs/plans/PLAN.md and docs/plans/history/done-items.md built from the old plans,
 * and the old plans retired into docs/plans/history/ with a stub at each old path.
 *
 *   node scripts/planSync.mjs                 build PLAN.md and history/done-items.md
 *   node scripts/planSync.mjs --changed REV   list the items of the old plans added or changed since REV (git), so their
 *                                             hand-written "left" (scripts/planSync.data.mjs LEFT) can be re-read
 *   node scripts/planSync.mjs --retire a b …  move docs/plans/<a>.md (or docs/<a>.md) into docs/plans/history/, rewrite its
 *                                             links for the new place, leave a stub, point the docs' links at the new place
 *                                             (active docs at PLAN.md where it holds the subject); then rebuild
 *
 * The items are read from features-plan.md, engine-plan.md and AAA-plan.md (section 8) wherever they are (their old
 * place, or history/ once retired). Open items go to PLAN.md by area (planSync.data.mjs AREA_OF) and priority; done
 * items to history/done-items.md with the engine page that describes them (DOC); partly done ones to both, the left
 * part (LEFT, or the text after "Left:") in PLAN.md. Files are written with CRLF line endings.
 */
import { readFileSync, writeFileSync, existsSync, readdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as D from './planSync.data.mjs';
import * as C from './planChecks.data.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PLANS = path.join(ROOT, 'docs', 'plans');
const HIST = path.join(PLANS, 'history');
const STUB = '<!-- plan-stub: merged into PLAN.md -->';
const rel = (p) => path.relative(ROOT, p).split(path.sep).join('/');
const read = (p) => readFileSync(p, 'utf8');
const isStub = (p) => existsSync(p) && read(p).includes(STUB);
const eolOf = (t) => (/\r\n/.test(t) ? '\r\n' : '\n');
const writeText = (p, t, eol = '\r\n') => writeFileSync(p, t.replace(/\r?\n/g, eol));

/** The old plans that retire into history/, by name: their place now. */
const OLD = {
  'features-plan': 'docs/plans', 'engine-plan': 'docs/plans', 'AAA-plan': 'docs/plans', 'PLAN1': 'docs/plans',
  'PLAN2': 'docs/plans', 'leftover-plan': 'docs/plans', 'model-extraction': 'docs/plans', 'code-to-files': 'docs/plans',
  'next-agents': 'docs/plans', 'TODO': 'docs',
};
const oldPath = (n) => path.join(ROOT, OLD[n], n + '.md');
const histPath = (n) => path.join(HIST, n + '.md');
/** Where a plan's text is now: its old place until it is retired, then history/. */
const srcOf = (n) => (existsSync(oldPath(n)) && !isStub(oldPath(n)) ? oldPath(n) : histPath(n));

// ---------------------------------------------------------------------------------------------------------------------
// Links

const LINK = /\]\(\s*(<[^>]*>|[^)\s]*(?:\([^)\s]*\)[^)\s]*)*)(\s+(?:"[^"]*"|'[^']*'))?\s*\)/g;
const isExternal = (t) => /^[a-z][a-z0-9+.-]*:/i.test(t) || t.startsWith('//');

/** Each link target of a markdown text (outside fenced code) passed through fn(target) → new target. */
function mapLinks(text, fn) {
  let fence = null;
  return text.split(/(\r?\n)/).map((l) => {
    if (/^\r?\n$/.test(l)) return l;
    const m = /^\s{0,3}(`{3,}|~{3,})/.exec(l);
    if (fence) { if (m && m[1][0] === fence[0]) fence = null; return l; }
    if (m) { fence = m[1]; return l; }
    // code spans are kept as they are
    return l.split(/(`+[^`]*`+)/).map((seg, i) => (i % 2 ? seg : seg.replace(LINK, (all, t, title = '') => {
      const bare = t.replace(/^<|>$/g, '');
      const n = fn(bare);
      return n === bare ? all : `](${n}${title})`;
    }))).join('');
  }).join('');
}

/** A link target from a file in fromDir resolved to { abs, frag } (null for external or same-file links). */
function resolve(target, fromDir) {
  if (!target || isExternal(target) || target.startsWith('#')) return null;
  const h = target.indexOf('#');
  const file = h >= 0 ? target.slice(0, h) : target;
  const frag = h >= 0 ? target.slice(h) : '';
  let abs;
  try { abs = path.resolve(fromDir, decodeURIComponent(file)); } catch { abs = path.resolve(fromDir, file); }
  return { abs, frag };
}
const relLink = (abs, fromDir, frag = '') => {
  let r = path.relative(fromDir, abs).split(path.sep).join('/');
  if (!r) r = path.basename(abs);
  return r + frag;
};

/** A retired plan's name from an absolute path (its old place), or null. */
const retiredName = (abs) => Object.keys(OLD).find((n) => path.normalize(oldPath(n)) === path.normalize(abs) && isStub(abs)) ?? null;

/** Where an active doc's link to a retired plan goes: PLAN.md where it holds the subject, else the history copy. */
function activeTarget(name, frag) {
  const P = path.join(PLANS, 'PLAN.md');
  const f = frag.replace(/^#/, '');
  switch (name) {
    case 'features-plan': case 'leftover-plan': case 'TODO': return [P, ''];
    case 'next-agents': return [P, '#how-a-round-runs'];
    case 'model-extraction': return f ? [histPath(name), frag] : [P, '#area-files'];
    case 'code-to-files': return f ? [histPath(name), frag] : [P, '#area-files'];
    case 'engine-plan': {
      const area = { 'one-engine': 'sim', 'solvers-and-physics-cores': 'sim', 'performance-and-culling': 'perf',
        'seamless-areas-and-streaming': 'perf', 'the-renderer-path': 'look', 'scene-files-saves-and-stability': 'quality',
        'tests-and-verification': 'quality' }[f];
      return [P, area ? `#area-${area}` : ''];
    }
    case 'AAA-plan':
      if (!f || f === '8-backlog-absorbed-from-the-todo' || ['people', 'animals-and-plants', 'ground-water-sky', 'light-materials-the-frame'].includes(f)) return [P, '#area-look'];
      return [histPath(name), frag];
    default: return [histPath(name), frag];
  }
}

// ---------------------------------------------------------------------------------------------------------------------
// The items

function parseItems(file, only) {
  const lines = read(file).split(/\r?\n/);
  let sec = '', cur = null, inSec = !only;
  const items = [];
  for (const l of lines) {
    const h = /^(#{2,4})\s+(.*)/.exec(l);
    if (h) { cur = null; sec = h[2]; if (only && h[1] === '##') inSec = only.test(h[2]); continue; }
    if (!inSec) continue;
    const m = /^- \*\*((?:FEAT|ENG|AAA)-\d+)\*\*(.*)$/.exec(l);
    if (m) { cur = { id: m[1], sec, text: m[2], file }; items.push(cur); continue; }
    if (cur && /^\s+\S/.test(l)) cur.text += ' ' + l.trim(); else cur = null;
  }
  for (const it of items) {
    const m = /^(.*?)· (P[0-3]) · (XL|S–M|M–L|S|M|L)((?: · [^—]*?)?) — (.*)$/.exec(it.text);
    if (!m) { it.bad = true; continue; }
    it.pri = m[2]; it.size = m[3]; it.step = m[4].replace(/^ · /, ''); it.body = m[5];
    const s = m[1].replace(/^\s*(\([^)]*\))?\s*·\s*/, (x, was) => { it.was = was ?? ''; return ''; });
    const st = /^(open|in progress|partly done|mostly done|done for \w+|done)\s*(.*?)\s*$/.exec(s);
    it.status = st ? st[1] : 'open'; it.detail = st ? st[2] : s;
    const t = /^\*\*(.*?)\*\*\.?:?\s*(.*)$/.exec(it.body);
    it.title = t ? t[1].replace(/[.:]$/, '') : it.id;
    it.rest = t ? t[2] : it.body;
  }
  return items;
}

function loadItems() {
  const all = [
    ...parseItems(srcOf('features-plan')).map((i) => ({ ...i, from: 'features' })),
    ...parseItems(srcOf('engine-plan')).map((i) => ({ ...i, from: 'engine' })),
    ...parseItems(srcOf('AAA-plan'), /^8\./).map((i) => ({ ...i, from: 'AAA' })),
  ];
  const seen = new Set();
  for (const it of all) {
    if (seen.has(it.id)) {
      const r = D.RENUMBER.find((x) => x.id === it.id && it.title.startsWith(x.title));
      if (!r) throw new Error(`${it.id} appears twice and has no RENUMBER entry`);
      it.wasId = it.id; it.id = r.to;
    }
    seen.add(it.id);
  }
  for (const e of D.EXTRA) all.push({ ...e, status: 'open', rest: e.text, detail: '', step: '', fromNote: e.from, from: 'extra', file: null });
  return all;
}

const areaOf = (() => {
  const m = new Map();
  for (const [a, ids] of Object.entries(D.AREA_OF)) for (const id of ids.split(/\s+/)) m.set(id, a);
  return (id) => m.get(id);
})();

/**
 * The user checks (planChecks.data.mjs), each with its item id and anchor, in the plan's order: by the first line of the
 * round in progress (D.ROUND) naming its package (else its item), then by item id, then by its place in the file;
 * checks of no listed round last.
 */
function userChecks() {
  const roundOf = (c) => {
    const wp = c.wp ? new RegExp(`\\b${c.wp}\\b`) : null;
    let k = wp ? D.ROUND.findIndex((r) => wp.test(r)) : -1;
    if (k < 0) k = D.ROUND.findIndex((r) => r.includes(`#${c.id.toLowerCase()})`));
    return k < 0 ? Infinity : k;
  };
  const all = [];
  for (const [id, list] of Object.entries(C.CHECKS)) {
    list.forEach((c, i) => all.push({ ...c, id, i, anchor: `check-${id.toLowerCase()}-${i + 1}`, round: roundOf({ ...c, id }) }));
  }
  return all.sort((a, b) => a.round - b.round || a.id.localeCompare(b.id, 'en', { numeric: true }) || a.i - b.i);
}

/** Splits an item into { open: bool, left, done } by its status and LEFT. */
function classify(it) {
  const c = classify0(it);
  const L = D.LEFT[it.id] ?? {};
  const own = it.file ? path.dirname(it.file) : PLANS;
  c.leftDir = L.left || it.from === 'extra' ? PLANS : own;
  c.doneDir = L.done ? PLANS : own;
  return c;
}
function classify0(it) {
  const L = D.LEFT[it.id] ?? {};
  let status = L.status ?? it.status;
  if (/^done/.test(status)) return { open: false, done: L.done ?? autoDone(it) };
  if (status === 'open') return { open: true, left: it.rest };
  // partly done / in progress / mostly done
  if (L.left) return { open: true, left: L.left, done: L.done ?? autoDone(it) };
  const src = it.rest;
  const k = src.search(/\*{1,2}Left\*{0,2}:?\*{0,2}:?/);
  if (k >= 0) {
    const before = src.slice(0, k).trim();
    const left = src.slice(k).replace(/^\*{1,2}Left\*{0,2}:?\*{0,2}:?\s*/, '');
    const doneM = /\*\*?Done[^*]*\*\*?:?\s*(.*)$/.exec(before);
    return { open: true, left: `${doneM ? '' : before + ' '}**Left:** ${left}`.trim(), done: doneM ? doneM[1] : autoDone(it), autoSplit: true };
  }
  return { open: true, left: src, done: autoDone(it), unsplit: true };
}

function autoDone(it) {
  let t = (it.detail || '').trim();
  if (t.startsWith('(') && t.endsWith(')')) t = t.slice(1, -1);
  if (t.replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').length < 60) t = (t ? t + ': ' : '') + it.rest;
  return clip(t, 600);
}
function clip(t, n) {
  if (t.length <= n) return t;
  let c = t.slice(0, n);
  // don't end inside a link or a code span
  const lb = c.lastIndexOf('['), rb = c.lastIndexOf(')');
  if (lb > rb) c = c.slice(0, lb);
  if ((c.match(/`/g) ?? []).length % 2) c = c.slice(0, c.lastIndexOf('`'));
  return c.replace(/\s+\S*$/, '') + ' …';
}

// ---------------------------------------------------------------------------------------------------------------------
// Building the two files

/** PLAN3.md's phase anchors → their place in history/plan3-*.md. */
function phaseMap() {
  const out = new Map();
  const t = read(path.join(PLANS, 'PLAN3.md'));
  let lastSlug = null;
  for (const l of t.split(/\r?\n/)) {
    const h = /^##\s+(.*)$/.exec(l);
    if (h) { lastSlug = slug(h[1]); continue; }
    const m = /^Moved to \[[^\]]*\]\((history\/[^)#]+)(#[^)]*)?\)/.exec(l);
    if (m && lastSlug) out.set(lastSlug, m[1] + (m[2] ?? ''));
  }
  return out;
}
function slug(h) {
  let t = h.replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/<[^>]+>/g, '');
  return t.trim().toLowerCase().replace(/[^\p{L}\p{M}\p{N}\p{Pc} -]/gu, '').replace(/ /g, '-');
}

/** Rewrites a text written for docs/plans/ to be read from toDir: retired plans to their new place, PLAN3 phases to history. */
function relocate(text, toDir, phases, fromDir = PLANS) {
  return mapLinks(text, (t) => {
    const r = resolve(t, fromDir);
    if (!r) return t;
    let { abs, frag } = r;
    if (path.normalize(abs) === path.normalize(path.join(PLANS, 'PLAN3.md')) && frag && phases.has(frag.slice(1))) {
      const [f, a = ''] = phases.get(frag.slice(1)).split('#');
      abs = path.join(PLANS, f); frag = a ? '#' + a : '';
    }
    const n = retiredName(abs);
    if (n) abs = histPath(n);
    return relLink(abs, toDir, frag);
  });
}

/** Bare item ids in a text linked to their entry (PLAN.md or done-items.md). */
function linkIds(text, self, where) {
  const parts = text.split(/(\[[^\]]*\]\([^)]*\)|`[^`]*`|\*\*(?:FEAT|ENG|AAA)-\d+\*\*)/);
  return parts.map((p, i) => (i % 2 ? p : p.replace(/\b((?:FEAT|ENG|AAA)-\d+)\b/g, (id) => {
    if (id === self) return id;
    const w = where(id);
    return w ? `[${id}](${w})` : id;
  }))).join('');
}

const PRI = ['P0', 'P1', 'P2', 'P3'];
/** The text after an item's bold title: ': text', or ' (…' / ', …' as the text starts. */
const join = (s) => { s = s.trim().replace(/^:\s*/, ''); return /^[,;.]/.test(s) ? s : /^\(/.test(s) ? ' ' + s : ': ' + s; };
const num = (id) => +id.replace(/\D/g, '');
const byPri = (a, b) => PRI.indexOf(a.pri) - PRI.indexOf(b.pri) || a.id.localeCompare(b.id, 'en', { numeric: true });
const fromLabel = (it) => ({ features: 'the features plan', engine: 'the engine plan', AAA: 'the AAA plan' }[it.from] ?? it.fromNote);

function build() {
  const items = loadItems();
  const phases = phaseMap();
  const warn = [];
  const open = [], done = [];
  for (const it of items) {
    if (it.bad) { warn.push(`${it.id}: its status line could not be read`); continue; }
    const c = classify(it);
    it.c = c;
    if (c.unsplit) warn.push(`${it.id} (${it.status}): no LEFT entry and no "Left:" in its text: all of it shown as left`);
    if (c.open && !D.PARKED.includes(it.id) && !areaOf(it.id)) warn.push(`${it.id}: no area (planSync.data.mjs AREA_OF)`);
    if (c.open) open.push(it);
    if (c.done) done.push(it);
  }
  const inPlan = new Set(open.map((i) => i.id));
  const inDone = new Set(done.map((i) => i.id));
  const planWhere = (id) => (inPlan.has(id) ? `#${id.toLowerCase()}` : inDone.has(id) ? `history/done-items.md#${id.toLowerCase()}` : null);
  const doneWhere = (id) => (inDone.has(id) ? `#${id.toLowerCase()}` : inPlan.has(id) ? `../PLAN.md#${id.toLowerCase()}` : null);

  // ---- PLAN.md
  const P = [];
  const areaItems = (a) => open.filter((i) => areaOf(i.id) === a && !D.PARKED.includes(i.id)).sort(byPri);
  const count = (list, p) => list.filter((i) => i.pri === p).length;
  P.push('# The plan: what is left to do', '');
  const [intro, rules] = read(path.join(ROOT, 'scripts', 'planSync.header.md')).split(/(?=^## How a round runs)/m);
  P.push(intro.trim(), '');
  P.push('## Overview', '');
  P.push('| focus area | P0 | P1 | P2 | P3 | open |', '|---|---|---|---|---|---|');
  let tot = [0, 0, 0, 0];
  for (const a of D.AREAS) {
    const L = areaItems(a.key);
    const c = PRI.map((p) => count(L, p));
    tot = tot.map((x, k) => x + c[k]);
    P.push(`| [${a.title}](#area-${a.key}) | ${c.map((x) => x || '·').join(' | ')} | ${L.length} |`);
  }
  P.push(`| **all** | ${tot.join(' | ')} | ${tot.reduce((x, y) => x + y, 0)} |`, '');
  const p0 = open.filter((i) => i.pri === 'P0' && !D.PARKED.includes(i.id)).sort(byPri);
  P.push(`**First to fix (P0):** ${p0.map((i) => `[${i.id}](#${i.id.toLowerCase()}) ${i.title}`).join(' · ')}.`, '');

  // ---- the user checks (FEAT-327): the waiting ones, numbered in the plan's order
  const checks = userChecks();
  for (const c of checks) if (!inPlan.has(c.id) && !inDone.has(c.id)) warn.push(`${c.anchor}: no item ${c.id} (planChecks.data.mjs)`);
  const waiting = checks.filter((c) => c.state === 'waiting');
  const answered = checks.filter((c) => c.state !== 'waiting');
  P.push('<a id="user-checks"></a>', '', '## User checks', '');
  P.push(`The checks only a person can make (motion and looks by eye, the editor by hand, the GPU's numbers), each kept with its item in [scripts/planChecks.data.mjs](../../scripts/planChecks.data.mjs). Go through them in this order: open the link on the integration server (${C.SERVER}), do the steps, and answer the question; the answer is recorded with the check (passed, or failed and made an item). ${waiting.length} waiting; ${answered.filter((c) => c.state === 'passed').length} passed and ${answered.filter((c) => c.state === 'failed').length} failed so far ([the answers](history/done-items.md#user-checks-passed-and-failed)).`, '');
  waiting.forEach((c, k) => {
    const L = (t) => linkIds(t, null, planWhere);
    const where = planWhere(c.id);
    P.push(`${k + 1}. <a id="${c.anchor}"></a>**${c.title}** · ${where ? `[${c.id}](${where})` : c.id}${c.wp ? ` · ${c.wp}` : ''} — [${C.SERVER}${c.link}](${C.SERVER}${c.link})`);
    for (const s of c.steps) P.push(`   - ${L(s)}`);
    if (c.note) P.push(`   - *Note:* ${L(c.note)}`);
    P.push(`   - **Answer:** ${L(c.answer)}`);
  });
  P.push('');

  P.push('## The round in progress', '', D.ROUND_INTRO, '');
  for (const r of D.ROUND) P.push(`- ${r}`);
  P.push('', rules.trim(), '');

  for (const a of D.AREAS) {
    const L = areaItems(a.key);
    P.push(`<a id="area-${a.key}"></a>`, '', `## ${a.title}`, '', a.intro, '');
    for (const p of PRI) {
      const Lp = L.filter((i) => i.pri === p);
      if (!Lp.length) continue;
      P.push(`**${p}**`, '');
      for (const it of Lp) P.push(renderOpen(it));
      P.push('');
    }
    if (a.key === 'look') {
      P.push('**The roadmap of the look** (the order to close the items above in; from the AAA plan\'s section 4, where each step\'s dependencies and evidence are; A1, three.js r187, is done). Each step one agent; at most two at a time.', '');
      P.push('| step | size | what it delivers |', '|---|---|---|');
      for (const [s, z, t] of D.ROADMAP) P.push(`| ${s} | ${z} | ${t} |`);
      P.push('');
    }
  }
  P.push('## Parked: waiting for the user or for hardware', '');
  for (const id of D.PARKED) { const it = open.find((i) => i.id === id); if (it) P.push(renderOpen(it)); }
  for (const t of D.PARKED_TEXT) P.push(`- ${t}`);
  P.push('', '## Decisions taken', '', 'Short; the full record is in the history files linked.', '');
  for (const t of D.DECISIONS) P.push(`- ${t}`);
  P.push('', '## History', '');
  P.push('What is done is in [the done items](history/done-items.md) (each with the engine page that describes it now) and, phase by phase, in [the plans\' history](history/README.md). How the engine works today: [the engine docs](../engine/README.md).', '');

  function renderOpen(it) {
    const tag = it.c.done ? ` · partly done ([so far](history/done-items.md#${it.id.toLowerCase()}))` : '';
    const was = [it.wasId ? `was a second ${it.wasId}` : '', it.was ? it.was.replace(/^\(|\)$/g, '') : ''].filter(Boolean).join('; ');
    const step = it.step ? ` · ${it.step.replace(/^A/, 'step A')}` : '';
    const from = it.from === 'extra' ? ` *(From ${it.fromNote}.)*` : '';
    let body = relocate(it.c.left, PLANS, phases, it.c.leftDir);
    body = linkIds(body, it.id, planWhere);
    return `- <a id="${it.id.toLowerCase()}"></a>**${it.id}** · ${it.pri} · ${it.size}${step}${tag}${was ? ` · (${was})` : ''} — **${it.title}**${join(body)}${from}`;
  }

  // ---- history/done-items.md
  const H = [];
  H.push('# Done items', '');
  H.push('The plan\'s items that are done, or the done part of one still in [the plan](../PLAN.md) (marked *partly*): its id, what was done in one paragraph, where the engine docs describe it now, and the history (the PLAN3 phase, or the full item in the old plan it came from). Kept as the record; the plan lists only what is left. Built by `node scripts/planSync.mjs` on 2026-12-23 (WP-N) from the old plans; add to it by hand from now on.', '');
  H.push('Work that had no item id of its own (the documentation rewrite WP-K, the Ollama orchestrator WP-I, …) is recorded with its round: [the next agents\' rounds](next-agents.md) and git.', '');
  const docLink = (id) => {
    const d = D.DOC[id];
    if (!d) { warn.push(`${id}: done but no engine page (planSync.data.mjs DOC)`); return ''; }
    return ` · now: [${d.replace(/\.md.*$/, '').replace(/^.*\//, '')}](../../engine/${d})`;
  };
  const srcName = { features: 'features-plan', engine: 'engine-plan', AAA: 'AAA-plan' };
  for (const a of [...D.AREAS, { key: '_', title: 'Other' }]) {
    const L = done.filter((i) => (areaOf(i.id) ?? (a.key === '_' ? undefined : null)) === (a.key === '_' ? undefined : a.key)).sort((x, y) => x.id.localeCompare(y.id, 'en', { numeric: true }));
    if (!L.length) continue;
    H.push(`## ${a.title}`, '');
    for (const it of L) {
      const partly = it.c.open ? ' *(partly: [what is left](../PLAN.md#' + it.id.toLowerCase() + '))*' : '';
      let t = relocate(it.c.done, HIST, phases, it.c.doneDir);
      t = linkIds(t, it.id, doneWhere);
      const n = srcName[it.from];
      const srcL = n ? ` · the item: [${n}](${relLink(histPath(n), HIST)}${existsSync(histPath(n)) ? '' : ''})` : '';
      H.push(`- <a id="${it.id.toLowerCase()}"></a>**${it.id}** — **${it.title}**${partly}${join(t)}${docLink(it.id)}${srcL}`);
    }
    H.push('');
  }
  // the user's answers to the checks (FEAT-327)
  H.push('## User checks: passed and failed', '');
  H.push('The user\'s answers to the [user checks](../PLAN.md#user-checks) (scripts/planChecks.data.mjs), in the plan\'s order; a failed check became the item it names.', '');
  for (const c of answered) {
    const fu = [c.followUp ?? []].flat();
    const L = (t) => linkIds(t, null, doneWhere);
    const item = doneWhere(c.id);
    H.push(`- **${c.title}** · ${item ? `[${c.id}](${item})` : c.id}${c.wp ? ` · ${c.wp}` : ''} · [${c.link}](${C.SERVER}${c.link}) — **${c.state}** ${c.date}: ${L(c.said)}${fu.length ? ` → ${L(fu.join(', '))}` : ''}`);
  }
  H.push('');
  // links to history copies that are not there yet go to the old place
  const fixMissing = (text, dir) => mapLinks(text, (t) => {
    const r = resolve(t, dir);
    if (!r || existsSync(r.abs)) return t;
    const n = Object.keys(OLD).find((k) => path.normalize(histPath(k)) === path.normalize(r.abs));
    return n ? relLink(oldPath(n), dir, r.frag) : t;
  });
  writeText(path.join(PLANS, 'PLAN.md'), fixMissing(P.join('\n'), PLANS));
  writeText(path.join(HIST, 'done-items.md'), fixMissing(H.join('\n'), HIST));
  const summary = `PLAN.md: ${open.length - D.PARKED.length} open items (P0 ${tot[0]}, P1 ${tot[1]}, P2 ${tot[2]}, P3 ${tot[3]}), ${D.PARKED.length} parked; done-items.md: ${done.length} (${done.filter((i) => i.c.open).length} partly).`;
  console.log(summary);
  console.log(`User checks: ${waiting.length} waiting, ${answered.length} answered (planChecks.data.mjs).`);
  for (const w of warn) console.log('  warn: ' + w);
}

// ---------------------------------------------------------------------------------------------------------------------
// --changed REV: the items whose text changed since REV

function changedSince(rev) {
  const out = [];
  for (const n of ['features-plan', 'engine-plan', 'AAA-plan']) {
    let old;
    try { old = execFileSync('git', ['show', `${rev}:${rel(oldPath(n))}`], { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 << 20 }); } catch { continue; }
    const tmp = path.join(HIST, `.old-${n}.tmp`);
    writeFileSync(tmp, old);
    const norm = (s) => s.replace(/\]\([^)]*\)/g, ']()');  // links move with the files: compare the words
    const before = new Map(parseItems(tmp, n === 'AAA-plan' ? /^8\./ : undefined).map((i) => [i.id + '|' + i.title, norm(i.text)]));
    try { execFileSync(process.platform === 'win32' ? 'cmd' : 'rm', process.platform === 'win32' ? ['/c', 'del', tmp] : [tmp]); } catch { /* left */ }
    for (const it of parseItems(srcOf(n), n === 'AAA-plan' ? /^8\./ : undefined)) {
      const b = before.get(it.id + '|' + it.title);
      if (b === undefined) out.push(`${it.id} new (${n}): ${it.title}`);
      else if (b !== norm(it.text)) out.push(`${it.id} changed (${n}, now ${it.status ?? '?'}): ${it.title}${D.LEFT[it.id]?.left ? '  <- re-read its LEFT' : ''}`);
    }
  }
  for (const n of ['code-to-files', 'next-agents']) {
    try {
      const d = execFileSync('git', ['diff', '--stat', rev, '--', rel(srcOf(n))], { cwd: ROOT, encoding: 'utf8' }).trim();
      if (d) out.push(`${n}.md changed since ${rev} (fold by hand): ${d.split('\n').pop()}`);
    } catch { /* not there */ }
  }
  console.log(out.length ? out.join('\n') : 'nothing changed');
}

// ---------------------------------------------------------------------------------------------------------------------
// --retire: old plans into history/

const TITLES = {
  'features-plan': 'The features plan', 'engine-plan': 'The engine plan', 'AAA-plan': 'The AAA plan', PLAN1: 'Plan 1',
  PLAN2: 'Plan 2', 'leftover-plan': 'The leftover plan', 'model-extraction': 'Model extraction', 'code-to-files': 'Code that should be files',
  'next-agents': 'The next agents', TODO: 'To do',
};

function walkMd(dir, out = []) {
  for (const d of readdirSync(dir, { withFileTypes: true })) {
    if (d.name === 'node_modules' || d.name.startsWith('.')) continue;
    const p = path.join(dir, d.name);
    if (d.isDirectory()) walkMd(p, out); else if (/\.md$/i.test(d.name)) out.push(p);
  }
  return out;
}

function retire(names) {
  for (const n of names) {
    if (!OLD[n]) throw new Error(`unknown plan ${n}`);
    const from = oldPath(n), to = histPath(n);
    if (isStub(from)) { console.log(`${n}: already retired`); continue; }
    const eol = eolOf(read(from));
    execFileSync('git', ['mv', rel(from), rel(to)], { cwd: ROOT });
    // its own links, for the new folder
    const t = read(to);
    const fromDir = path.dirname(from);
    writeFileSync(to, mapLinks(t, (x) => {
      const r = resolve(x, fromDir);
      if (!r) return x;
      const moved = Object.keys(OLD).find((k) => (names.includes(k) || isStub(oldPath(k))) && path.normalize(oldPath(k)) === path.normalize(r.abs));
      return relLink(moved ? histPath(moved) : r.abs, HIST, r.frag);
    }));
    const head = `# ${TITLES[n]} (merged into the one plan)`;
    const back = relLink(path.join(PLANS, 'PLAN.md'), path.dirname(from));
    const hist = relLink(to, path.dirname(from));
    writeText(from, `${head}\n\n${STUB}\n\nThis plan is merged into [the plan](${back}) (2026-12-23, WP-N): what is left of it is there, by focus area and priority; what is done is in [the done items](${relLink(path.join(HIST, 'done-items.md'), path.dirname(from))}) and the engine docs. Its full text, as it was, is in [history/${n}.md](${hist}).\n`, eol);
    console.log(`${n}: ${rel(from)} → ${rel(to)}, stub left`);
  }
  // every doc's links to a retired plan: the history copy (history docs, PLAN3's map) or PLAN.md (active docs)
  let changed = 0;
  const files = [path.join(ROOT, 'README.md'), ...walkMd(path.join(ROOT, 'docs'))];
  for (const f of files) {
    if (isStub(f) || path.normalize(f) === path.normalize(path.join(PLANS, 'PLAN.md'))) continue;
    // an old plan not retired yet is left as it is (others may still edit it): its links are kept working by the stubs
    if (Object.keys(OLD).some((k) => path.normalize(oldPath(k)) === path.normalize(f))) continue;
    const dir = path.dirname(f);
    const historyDoc = path.normalize(dir).startsWith(path.normalize(HIST)) || path.basename(f) === 'PLAN3.md';
    const t = read(f);
    const nt = mapLinks(t, (x) => {
      const r = resolve(x, dir);
      if (!r) return x;
      const n = retiredName(r.abs);
      if (!n) return x;
      const [abs, frag] = historyDoc ? [histPath(n), r.frag] : activeTarget(n, r.frag);
      return relLink(abs, dir, frag);
    });
    if (nt !== t) { writeFileSync(f, nt); changed++; }
  }
  console.log(`links retargeted in ${changed} files`);
  // the code's comments that cite a retired plan (docs/plans/<name>.md): the plan, or the history copy
  const code = execFileSync('git', ['grep', '-l', '-E', 'docs/(plans/)?(' + names.join('|') + ')\\.md', '--', 'src', 'test', 'scripts'], { cwd: ROOT, encoding: 'utf8' }).split('\n').filter((x) => x && !/planSync/.test(x));
  for (const c of code) {
    const p = path.join(ROOT, c);
    const t0 = read(p);
    let t1 = t0;
    for (const n of names) {
      const to = ['features-plan', 'leftover-plan', 'TODO'].includes(n) ? 'docs/plans/PLAN.md' : rel(histPath(n));
      t1 = t1.split(rel(oldPath(n))).join(to);
    }
    if (t1 !== t0) { writeFileSync(p, t1); console.log(`  code comment: ${c}`); }
  }
}

/** The anchors still cited at a stub (by an old plan not retired yet): kept in the stub, linking on to the history copy. */
function keepAnchors() {
  // the anchors still cited at a stub (by an old plan not retired yet): kept in the stub, linking on to the history copy
  const cited = new Map();
  for (const f of [path.join(ROOT, 'README.md'), ...walkMd(path.join(ROOT, 'docs'))]) {
    const dir = path.dirname(f);
    mapLinks(read(f), (x) => {
      const r = resolve(x, dir);
      const n = r && r.frag && retiredName(r.abs);
      if (n) { if (!cited.has(n)) cited.set(n, new Set()); cited.get(n).add(r.frag.slice(1)); }
      return x;
    });
  }
  for (const [n, set] of cited) {
    const from = oldPath(n);
    const t0 = read(from);
    const keep = [...set].filter((a) => !t0.includes(`id="${a}"`));
    if (!keep.length) continue;
    const lines = keep.map((a) => `- <a id="${a}"></a>[${a}](${relLink(histPath(n), path.dirname(from), '#' + a)})`);
    writeText(from, t0.trimEnd() + '\n\nSections still linked here (they continue in the history copy):\n\n' + lines.join('\n') + '\n', eolOf(t0));
    console.log(`${n}: ${keep.length} anchors kept in the stub`);
  }
}

// ---------------------------------------------------------------------------------------------------------------------

const args = process.argv.slice(2);
if (args[0] === '--changed') changedSince(args[1] ?? 'HEAD');
else if (args[0] === '--retire') { retire(args.slice(1)); build(); keepAnchors(); }
else build();
