/**
 * The look bench's comparison page (tools/lookBench.html; AAA roadmap A0): the runs listed in bench/index.json, two of
 * them side by side (render/lookBench.js compareRows: a row per shot and tier of src/files/rules/lookBench.json), and
 * RayEngine's reference as a third column where scripts/rayRef.mjs rendered one (FEAT-331): its picture, the whole
 * picture's luminance and shadow ratios to it, and its grid of cells coloured by where the light falls (each cell's
 * numbers on hover; the stats from <run>/ref/<shot>-<tier>.stats.json, worked out in node).
 */
import { BENCH, compareRows } from '../src/render/lookBench.js';
import { RAYREF } from '../src/render/rayRef.js';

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

const f2 = (v) => (v == null ? '–' : v.toFixed(2));

/** A ratio's colour: blue where ours is darker than the reference, red where brighter, green within the tolerance. */
function ratioColour(v, tol) {
  if (v == null) return '#333';
  if (Math.abs(v - 1) <= tol) return '#2e6b3a';
  const d = Math.max(-1, Math.min(1, Math.log2(v) / RAYREF.diff.range));
  return d < 0 ? `rgb(40, 60, ${Math.round(120 + 135 * -d)})` : `rgb(${Math.round(120 + 135 * d)}, 50, 40)`;
}

/** The reference's column: its picture (the difference picture on a click of its button), the ratios, the grid. */
function refSide(ref) {
  if (!ref) return Object.assign(document.createElement('div'), { className: 'side ref none', textContent: 'no reference' });
  const d = side(ref.png, `reference (${ref.run})`);
  d.classList.add('ref');
  const T = RAYREF.stats.tolerance;
  const sum = document.createElement('div');
  sum.className = 'ratios';
  sum.textContent = ref.all
    ? `luminance ${f2(ref.all.lum)} · where it falls ${f2(ref.all.rel)} · shadow ${f2(ref.all.shadow)} · ${ref.matched}/${ref.cells} cells within ±${T.lum} / ±${T.shadow}`
    : 'no picture of the run to compare';
  d.append(sum);
  if (ref.diff) {
    const b = Object.assign(document.createElement('button'), { textContent: 'difference' });
    const img = d.querySelector('img');
    b.onclick = () => (img.src = `bench/${img.src.includes('-diff.png') ? ref.png : ref.diff}`);
    sum.append(' ', b);
  }
  if (ref.stats) {
    const grid = document.createElement('div');
    grid.className = 'cells';
    d.append(grid);
    json(`bench/${ref.stats}`).then((S) => {
      grid.style.gridTemplateColumns = `repeat(${S.ratio.cols}, 1fr)`;
      for (const c of S.ratio.cells) {
        const o = S.ours.cells.find((x) => x.col === c.col && x.row === c.row), r = S.reference.cells.find((x) => x.col === c.col && x.row === c.row);
        const cell = Object.assign(document.createElement('span'), { textContent: f2(c.rel) });
        cell.style.background = ratioColour(c.rel, T.lum);
        cell.style.outline = c.shadow != null && Math.abs(c.shadow - 1) > T.shadow ? '1px solid #fc6' : '';
        cell.title = `cell ${c.col},${c.row}: luminance ours ${f2(o?.mean)} / reference ${f2(r?.mean)} = ${f2(c.lum)}; where it falls ${f2(c.rel)}; shadow (shade / sun) ours ${f2(o?.shadow)} / reference ${f2(r?.shadow)} = ${f2(c.shadow)}`;
        grid.append(cell);
      }
    }).catch((e) => (grid.textContent = e.message));
  }
  return d;
}

async function show() {
  const [A, B] = await Promise.all([runOf($('a').value), runOf($('b').value)]);
  const rows = compareRows(A, B, { group: $('group').value || null, tier: $('tier').value || null });
  $('ha').textContent = A ? `${A.label ?? A.dir} (${A.date ?? ''} ${A.commit ?? ''})` : 'before';
  $('hb').textContent = B ? `${B.label ?? B.dir} (${B.date ?? ''} ${B.commit ?? ''})` : 'after';
  const box = $('rows');
  box.replaceChildren();
  // (the third column only where a reference was rendered: scripts/rayRef.mjs)
  const refs = rows.some((r) => r.ref);
  document.body.classList.toggle('refs', refs);
  for (const r of rows) {
    const row = document.createElement('div');
    row.className = 'row';
    const h = document.createElement('div');
    h.innerHTML = `<h3></h3><div class="tier"></div>`;
    h.querySelector('h3').textContent = r.shot;
    h.querySelector('.tier').textContent = `${r.tier} · ${r.group}`;
    row.append(h, side(r.a, A?.label ?? 'before'), side(r.b, B?.label ?? 'after'));
    if (refs) row.append(refSide(r.ref));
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
