/**
 * The look bench's comparison page (tools/lookBench.html; AAA roadmap A0): the runs listed in bench/index.json, two of
 * them side by side (render/lookBench.js compareRows: a row per shot and tier of src/files/rules/lookBench.json).
 */
import { BENCH, compareRows } from '../src/render/lookBench.js';

const $ = (id) => document.getElementById(id);
const runs = new Map(); // dir -> its run.json
const q = new URLSearchParams(location.search);

const json = async (url) => {
  const r = await fetch(url, { cache: 'no-cache' });
  if (!r.ok) throw new Error(`${r.status} ${url}`);
  return r.json();
};
const runOf = async (dir) => {
  if (!dir) return null;
  if (!runs.has(dir)) runs.set(dir, await json(`bench/${dir}/run.json`).catch(() => ({ dir, pictures: [] })));
  return runs.get(dir);
};
const option = (sel, value, text = value) => sel.append(Object.assign(document.createElement('option'), { value, textContent: text }));

function side(path, label) {
  const d = document.createElement('div');
  d.className = 'side';
  if (path) {
    const a = Object.assign(document.createElement('a'), { href: `bench/${path}`, target: '_blank' });
    a.append(Object.assign(document.createElement('img'), { src: `bench/${path}`, loading: 'lazy', alt: path }));
    d.append(a);
  } else d.append(Object.assign(document.createElement('div'), { className: 'missing', textContent: 'not shot' }));
  d.append(Object.assign(document.createElement('span'), { className: 'cap', textContent: label }));
  return d;
}

async function show() {
  const [A, B] = await Promise.all([runOf($('a').value), runOf($('b').value)]);
  const rows = compareRows(A, B, { group: $('group').value || null, tier: $('tier').value || null });
  $('ha').textContent = A ? `${A.label ?? A.dir} (${A.date ?? ''} ${A.commit ?? ''})` : 'before';
  $('hb').textContent = B ? `${B.label ?? B.dir} (${B.date ?? ''} ${B.commit ?? ''})` : 'after';
  const box = $('rows');
  box.replaceChildren();
  for (const r of rows) {
    const row = document.createElement('div');
    row.className = 'row';
    const h = document.createElement('div');
    h.innerHTML = `<h3></h3><div class="tier"></div>`;
    h.querySelector('h3').textContent = r.shot;
    h.querySelector('.tier').textContent = `${r.tier} · ${r.group}`;
    row.append(h, side(r.a, A?.label ?? 'before'), side(r.b, B?.label ?? 'after'));
    box.append(row);
  }
  const u = new URLSearchParams({ a: $('a').value, b: $('b').value, ...($('group').value ? { group: $('group').value } : {}), ...($('tier').value ? { tier: $('tier').value } : {}) });
  history.replaceState(null, '', `${location.pathname}?${u}`);
}

async function start() {
  for (const g of [...new Set(BENCH.shots.map((s) => s.group))]) option($('group'), g);
  for (const t of BENCH.tiers) option($('tier'), t);
  let index = { runs: [] };
  try {
    index = await json('bench/index.json');
  } catch (e) {
    $('note').textContent = `No runs yet (${e.message}): node scripts/lookBench.mjs --label <name>`;
  }
  const list = index.runs ?? [];
  for (const sel of [$('a'), $('b')]) {
    option(sel, '', '—');
    for (const r of list) option(sel, r.dir, `${r.dir} (${r.shots} pictures${r.failed ? `, ${r.failed} failed` : ''})`);
  }
  $('a').value = q.get('a') ?? list.at(-2)?.dir ?? list.at(-1)?.dir ?? '';
  $('b').value = q.get('b') ?? list.at(-1)?.dir ?? '';
  $('group').value = q.get('group') ?? '';
  $('tier').value = q.get('tier') ?? '';
  for (const id of ['a', 'b', 'group', 'tier']) $(id).addEventListener('change', show);
  if (!list.length) $('note').textContent ||= 'No runs yet: node scripts/lookBench.mjs --label <name>';
  await show();
}
start();
