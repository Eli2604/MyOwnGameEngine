import { loadFactions, saveFactions, resetFactions, factionsData, fileRelationOf, FLAG_COLOURS, FLAG_PATTERNS, RELATIONS } from '../ai/factions.js';
import { flagColour } from '../ai/flagPaint.js';
import { registerPane } from '../ui/panes.js';
import { saveFile } from '../ui/saveFile.js';
import { saveFactionsToProject } from '../files/rulesToProject.js';
import { SAVE_LABEL, EXPORT_LABEL, saveTitle, exportTitle, saveToProject as projectSave, exportFile as projectExport } from '../ui/projectSave.js';
import { askText, notify } from '../ui/dialogs.js';

/**
 * The Story's Factions pane (FEAT-268): the factions of src/files/rules/factions.json (the nations ships sail under,
 * the armies' sides) with their names and flags, and how each two start a game: allied, neutral or hostile. Edited
 * here (kept in the browser: ai/factions.js saveFactions; 💾 Save to the project writes them into src/files/rules/factions.json
 * through the dev server, WP-WOUNDSAVE: files/rulesToProject.js saveFactionsToProject, as every rules file is saved; with
 * no dev server it says so and they stay in this browser; ⇩ Export hands the file over, always there: WP-SAVEUNIFORM,
 * ui/projectSave.js, no automatic download), read
 * by every group of a scene (its faction: the Groups editor, the assistant's makeGroup / editGroup) and the AI (ai/sides.js
 * hostile). A story's choice changes a pair while the game runs (its action { relation: { a, b, is } }: the choice's
 * "Then set how two factions stand").
 *
 * mountFactionsPane(el, { onChange, saveRules, save }) → { draw, saveToProject, exportFile }
 *   saveToProject()  💾: into the project (o.saveRules: tests') → 'saved' | 'kept' (no dev server) | 'failed'
 *   exportFile()     ⇩: factions.json handed over (o.save: ui/saveFile.js's) → 'exported' | 'declined' | 'failed'
 */
const REL_LABEL = { allied: '🤝 allied', neutral: '· neutral', hostile: '⚔ hostile' };

/** A flag drawn small (its ensign's rules; a side: its colour). */
function flagCanvas(F, w = 36, h = 22) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  c.style.cssText = 'border:1px solid #3a3f48;border-radius:2px;vertical-align:middle;flex:none';
  const g = c.getContext?.('2d');
  if (!g) return c;
  const img = g.createImageData(w, h);
  const plain = FLAG_COLOURS[F.colour] ?? [0.5, 0.5, 0.5];
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const [r, gg, b] = F.ensign ? flagColour(F.ensign, (x + 0.5) / w, (y + 0.5) / h, FLAG_COLOURS, FLAG_PATTERNS) : plain;
      const k = (y * w + x) * 4;
      img.data.set([r * 255, gg * 255, b * 255, 255], k);
    }
  g.putImageData(img, 0, 0);
  return c;
}

export function mountFactionsPane(el, o = {}) {
  el.classList.add('st-factions');
  const draw = () => {
    const d = loadFactions();
    const ids = Object.keys(d.factions);
    el.replaceChildren();
    const h = (t) => el.append(Object.assign(document.createElement('h3'), { textContent: t }));
    h('Factions');
    const tip = document.createElement('p');
    tip.className = 'hint';
    tip.textContent = 'Who is who: every group belongs to one (👥 Groups › Faction); the AI fights a hostile one, never an allied or neutral one. A story’s choice can change how two stand while the game runs.';
    el.append(tip);
    const commit = (next, what) => {
      saveFactions(next);
      o.onChange?.(what);
      draw();
    };
    for (const id of ids) {
      const F = d.factions[id];
      const row = document.createElement('div');
      row.style.cssText = 'display:flex;gap:6px;align-items:center;margin:4px 0';
      const name = document.createElement('input');
      name.value = F.name ?? id;
      name.title = `${id} (${F.kind ?? 'nation'}): its name`;
      name.style.flex = '1';
      name.addEventListener('change', () => {
        const n = factionsData();
        n.factions[id].name = name.value.trim() || id;
        commit(n, 'name');
      });
      const kind = document.createElement('span');
      kind.className = 'hint';
      kind.textContent = F.hostile ? 'hostile to all' : F.kind ?? 'nation';
      const del = document.createElement('button');
      del.textContent = '×';
      del.title = 'Take this faction out (and its pairs)';
      del.addEventListener('click', () => {
        const n = factionsData();
        delete n.factions[id];
        n.relations.pairs = n.relations.pairs.filter((p) => p.a !== id && p.b !== id);
        commit(n, 'remove');
      });
      row.append(flagCanvas(F), name, kind, del);
      el.append(row);
    }
    const add = document.createElement('button');
    add.textContent = '+ Faction';
    add.title = 'A new faction (an army’s side: a colour; a nation’s flag: edit its ensign in factions.json)';
    add.addEventListener('click', async () => {
      const n = await askText('The new faction’s name', '');
      if (!n?.trim()) return;
      const id = n.trim().toLowerCase().replace(/[^\w-]+/g, '-').slice(0, 40);
      const next = factionsData();
      if (next.factions[id] || id === 'neutral') return notify(`A faction “${id}” is there already.`, { error: true });
      next.factions[id] = { name: n.trim(), adjective: n.trim(), kind: 'side', colour: Object.keys(FLAG_COLOURS)[ids.length % Object.keys(FLAG_COLOURS).length] };
      commit(next, 'add');
    });
    el.append(add);

    h('How they stand (at the start)');
    const dl = document.createElement('label');
    dl.textContent = 'Any two not listed below';
    const ds = document.createElement('select');
    for (const r of RELATIONS) ds.append(new Option(REL_LABEL[r], r, false, r === d.relations.default));
    ds.addEventListener('change', () => {
      const n = factionsData();
      n.relations.default = ds.value;
      commit(n, 'default');
    });
    el.append(dl, ds);
    const tbl = document.createElement('div');
    tbl.style.cssText = 'display:grid;grid-template-columns:1fr 1fr auto;gap:3px 6px;align-items:center;margin-top:6px;font-size:12px';
    for (let i = 0; i < ids.length; i++)
      for (let j = i + 1; j < ids.length; j++) {
        const a = ids[i], b = ids[j];
        const own = d.relations.pairs.find((p) => (p.a === a && p.b === b) || (p.a === b && p.b === a));
        if (!own && !o.showAll) continue;
        tbl.append(Object.assign(document.createElement('span'), { textContent: d.factions[a].name }), Object.assign(document.createElement('span'), { textContent: d.factions[b].name }), pairSelect(a, b, own));
      }
    el.append(tbl);
    // (a pair set: the two picked, how they stand)
    const pick = (v) => {
      const s = document.createElement('select');
      for (const id of ids) s.append(new Option(d.factions[id].name, id, false, id === v));
      return s;
    };
    const row = document.createElement('div');
    row.style.cssText = 'display:flex;gap:4px;margin-top:6px';
    const pa = pick(ids[0]), pb = pick(ids[1]);
    const set = document.createElement('button');
    set.textContent = '+ Pair';
    set.title = 'Set how these two start';
    set.addEventListener('click', () => {
      if (pa.value === pb.value) return notify('Pick two factions.', { error: true });
      const n = factionsData();
      n.relations.pairs = n.relations.pairs.filter((p) => !((p.a === pa.value && p.b === pb.value) || (p.a === pb.value && p.b === pa.value)));
      n.relations.pairs.push({ a: pa.value, b: pb.value, is: fileRelationOf(pa.value, pb.value) === 'allied' ? 'hostile' : 'allied' });
      commit(n, 'pair');
    });
    row.append(pa, pb, set);
    el.append(row);

    const bar = document.createElement('div');
    bar.style.cssText = 'display:flex;gap:6px;margin-top:10px';
    const sav = document.createElement('button');
    sav.textContent = SAVE_LABEL;
    sav.dataset.id = 'factionsSave';
    sav.title = saveTitle('src/files/rules/factions.json');
    sav.addEventListener('click', () => void saveToProject());
    const exp = document.createElement('button');
    exp.textContent = EXPORT_LABEL;
    exp.dataset.id = 'factionsExport';
    exp.title = exportTitle('factions.json', 'src/files/rules/');
    exp.addEventListener('click', () => void exportFile());
    const rst = document.createElement('button');
    rst.textContent = '↺ The file’s';
    rst.title = 'Drop the edits made here: the factions as src/files/rules/factions.json has them';
    rst.addEventListener('click', () => (resetFactions(), o.onChange?.('reset'), draw()));
    bar.append(sav, exp, rst);
    el.append(bar);

    function pairSelect(a, b, own) {
      const s = document.createElement('select');
      s.append(new Option(`(default: ${d.relations.default})`, ''));
      for (const r of RELATIONS) s.append(new Option(REL_LABEL[r], r, false, own?.is === r));
      if (own?.note) s.title = own.note;
      s.addEventListener('change', () => {
        const n = factionsData();
        const keep = n.relations.pairs.find((p) => (p.a === a && p.b === b) || (p.a === b && p.b === a));
        n.relations.pairs = n.relations.pairs.filter((p) => p !== keep);
        if (s.value) n.relations.pairs.push({ a, b, is: s.value, ...(keep?.note ? { note: keep.note } : {}) });
        commit(n, 'pair');
      });
      return s;
    }
  };
  /** (WP-WOUNDSAVE, WP-SAVEUNIFORM) The factions into src/files/rules/factions.json (the dev server); none: said so, kept here. */
  async function saveToProject() {
    const R = await projectSave(o.saveRules ?? (() => saveFactionsToProject()), { file: 'src/files/rules/factions.json', detail: (r) => `${(r?.factions ?? []).length} factions` });
    notify(R.msg, R.out === 'saved' ? {} : { error: true });
    draw();
    return R.out;
  }
  /** (WP-SAVEUNIFORM) ⇩ Export: factions.json as edited handed over. */
  async function exportFile() {
    const R = await projectExport(JSON.stringify(factionsData(), null, 1) + '\n', 'factions.json', { save: o.save ?? saveFile, dir: 'src/files/rules/' });
    notify(R.msg, R.out === 'failed' ? { error: true } : {});
    return R.out;
  }
  draw();
  return { draw, saveToProject, exportFile };
}

/** The pane in the Story mode (ui/panes.js: folds to a tab; docked left by default). */
export function registerFactionsPane(el, o = {}) {
  const P = mountFactionsPane(el, o);
  registerPane(el, { module: 'story', id: 'factions', label: 'Factions', side: 'left', sides: ['left', 'right', 'float'], flow: true, size: 300, onChange: () => el.isConnected && P.draw() });
  return P;
}
