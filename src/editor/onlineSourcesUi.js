/**
 * The model library's Online sources pane (FEAT-336, WP-SOURCES): search the free asset sites and import a pick.
 *
 *   a source (Poly Haven, ambientCG, Sketchfab, BlendKit, Blend Swap; Kenney and Quaternius by their pack zips;
 *   FreePBR a link only), a type (models, textures, HDRIs), a search box; a grid of results with their pictures,
 *   licences and authors; Import. What the licence gate refuses (src/files/rules/assetSources.json: CC0 only) is
 *   greyed out, its reason on it. Sketchfab's results say "Models provided by Sketchfab", its authors and licences.
 *
 * The sites are reached through the dev server's proxy (/asset-proxy/…, scripts/assetProxy.mjs). A pick is fetched,
 * made one GLB (a glTF packed, an FBX or OBJ read by three's loaders and written by GLTFExporter, a .blend through
 * the user's Blender), added to this browser's library at once and written into the repo by the dev server
 * (/__dev/source-import: public/library/objects/<category>/<source>-<id>/ with its LICENSE.txt, assets/CREDITS.md).
 * A material becomes a set of the material library's (assets/textures/imported/, or in place of a layer); an HDRI
 * goes to assets/hdri/. A key or token (Sketchfab, BlendKit, Blend Swap) is pasted by the user and kept in this
 * browser's localStorage only.
 *
 * Local-only (FEAT-369, WP-SOURCES3; the user's decision 2026-12-25): Fab (searched here), CGTrader, Mixamo and the Agora
 * community have no download we may automate (an account on the site; no open API), and their licences forbid
 * redistributing the files. Their place in the pane: the site opened, the file the user downloaded there dropped or
 * picked (GLB/glTF, FBX, OBJ or a zip; FBX and OBJ made a GLB), its licence, author and URL asked for. What importMode
 * lets in as 'local' goes into this browser's library marked local-only (design.localOnly, the tag) and, with a dev
 * server that writes, into the git-ignored local-assets/<source>-<id>/ with its LICENSE.txt and entry.json; never into
 * the repo, the library's export or a build. Nothing logs in anywhere for the user.
 */
import { el } from '../ui/dom.js';
import { RULES, sourceList, sourceGet, searchSource, licenceGate, importMode, licenceKey, ADAPTERS, slug } from '../objects/sources/index.js';
import { fetchAsset } from '../objects/sources/fetchAsset.js';
import { readZip } from '../objects/sources/zip.js';
import { listPackModels, packModelFiles, packName } from '../objects/sources/packs.js';
import { packFromBlobs } from '../objects/sources/texturePack.js';
import { isGlb } from '../objects/sources/glbPack.js';
import { parseModel, placedModel } from '../models/meshTools.js';

const TYPE_LABEL = { models: 'Models', textures: 'Textures', hdris: 'HDRIs', animations: 'Animations' };
const keyOf = (src) => {
  try {
    return localStorage.getItem(RULES.keyStorage + src) || null;
  } catch {
    return null;
  }
};
const setKey = (src, v) => {
  try {
    if (v) localStorage.setItem(RULES.keyStorage + src, v);
    else localStorage.removeItem(RULES.keyStorage + src);
  } catch {
    /* no storage */
  }
};

/** bytes → base64 (in pieces: a large GLB). */
export function toBase64(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
const fromBase64 = (b) => Uint8Array.from(atob(b), (c) => c.charCodeAt(0));

async function postImport(body) {
  const r = await fetch(RULES.importEndpoint, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({ error: `${r.status}` }));
  if (!r.ok) throw new Error(j.error ?? `${r.status}`);
  return j;
}

/** An FBX / OBJ (and its .mtl, maps) as one GLB: three's loaders, then GLTFExporter. */
async function filesToGlb(files) {
  const root = await parseModel(files.map((f) => ({ name: f.name, data: f.data })));
  const { GLTFExporter } = await import('three/addons/exporters/GLTFExporter.js');
  const ab = await new GLTFExporter().parseAsync(root, { binary: true });
  return new Uint8Array(ab);
}

/** What the item is in the repo: a slim copy (no download lists). */
const slim = (it) => ({ id: it.id, title: it.title, author: it.author, url: it.url, licence: it.licence, licenceLabel: it.licenceLabel, type: it.type, tags: (it.tags ?? []).slice(0, 8), ...(it.pack ? { pack: it.pack } : {}) });

/**
 * The pane, mounted in the library's Online sources place. store: the browser's library (objects/modelStore.js);
 * renderThumb(object): its picture; onImported(): the library drawn again; say(text): its status line.
 */
export function mountOnlineSources(box, { store, renderThumb, onImported = () => {}, say = () => {} }) {
  const sources = sourceList();
  const st = { src: 'polyhaven', type: 'models', q: '', page: 0, items: [], more: false, all: false, busy: false, server: null, cursor: null, form: null };
  const src = () => sources.find((s) => s.id === st.src);
  const pick = el('select', { class: 'ml-source', onchange: (e) => ((st.src = e.target.value), (st.type = src().types[0]), (st.items = []), drawTop(), drawGrid()) }, ...sources.map((s) => el('option', { value: s.id }, s.label)));
  const top = el('div', { class: 'os-top' });
  const grid = el('div', { class: 'ml-grid os-grid' });
  const foot = el('div', { class: 'os-foot' });
  const formBox = el('div', { class: 'os-form' });
  box.replaceChildren(el('div', { class: 'ov-group' }, 'Online sources'), el('div', { class: 'ml-bar' }, pick, top), foot, formBox, grid);
  fetch(RULES.importEndpoint)
    .then((r) => (r.ok ? r.json() : null))
    .then((j) => ((st.server = j), drawFoot()))
    .catch(() => ((st.server = null), drawFoot()));

  function drawTop() {
    const S = src();
    const kids = [];
    st.form = S.manual ? { id: '', title: '', author: '', url: '', licence: S.licences?.[0] ?? '' } : null;
    if (S.manual && !S.search) {
      kids.push(el('button', { class: 'ov-btn main', onclick: () => window.open(S.site, '_blank', 'noopener') }, `↗ Open ${S.label.replace(/ \(.*\)$/, '')}`), el('small', {}, S.howTo ?? ''));
    } else if (S.linkOnly) {
      kids.push(el('small', {}, `${S.label}: its terms (non-commercial, no redistribution) do not fit this repo, so nothing is imported from it. `, el('a', { href: S.site, target: '_blank', rel: 'noopener' }, 'Open the site'), ' (docs/engine/free-asset-sources.md).'));
    } else if (S.pack) {
      const file = el('input', { type: 'file', accept: '.zip,application/zip', hidden: true, onchange: (e) => openPack(e.target.files[0]) });
      kids.push(
        el('button', { class: 'ov-btn main', onclick: () => file.click() }, '⤒ Open a pack zip…'),
        file,
        el('small', {}, `Download a pack at `, el('a', { href: S.site, target: '_blank', rel: 'noopener' }, S.site), ' in your browser (CC0), then open or drop its zip here: its models are listed to pick from.'),
      );
    } else {
      const type = el('select', { class: 'ml-source', onchange: (e) => ((st.type = e.target.value), search(0)) }, ...S.types.map((t) => el('option', { value: t, selected: t === st.type }, TYPE_LABEL[t])));
      const q = el('input', { type: 'search', class: 'ml-search', placeholder: `Search ${S.label}…`, value: st.q, onkeydown: (e) => e.key === 'Enter' && ((st.q = e.target.value), search(0)) });
      const all = el('label', { class: 'os-all', title: 'Also list what cannot be imported (greyed out, with the reason)' }, el('input', { type: 'checkbox', checked: st.all, onchange: (e) => ((st.all = e.target.checked), search(0)) }), ' all licences');
      kids.push(type, q, el('button', { class: 'ov-btn main', onclick: () => ((st.q = q.value), search(0)) }, 'Search'), all);
      if (S.key) {
        const k = el('input', { type: 'password', class: 'os-key', placeholder: S.key.label, value: keyOf(S.id) ?? '', autocomplete: 'off', onchange: (e) => setKey(S.id, e.target.value.trim()) });
        kids.push(el('div', { class: 'os-keyrow' }, k, el('small', {}, `${S.key.for === 'optional' ? 'Optional. ' : ''}Kept in this browser only (localStorage), sent only to ${S.label} through the local proxy.`)));
      }
    }
    top.replaceChildren(...kids);
    drawFoot();
    drawForm();
  }

  /** The local-only import of a file downloaded on the site (FEAT-369): its licence, author and URL, then the file. */
  function drawForm() {
    const S = src();
    if (!S.manual) return void formBox.replaceChildren();
    const F = st.form;
    const input = (k, ph, w = 160) => el('input', { class: 'os-key', style: `width:${w}px`, placeholder: ph, value: F[k] ?? '', onchange: (e) => (F[k] = e.target.value.trim()) });
    const lic = el('select', { class: 'ml-source', onchange: (e) => ((F.licence = e.target.value), drawForm()) }, ...(S.licences ?? []).map((l) => el('option', { value: l, selected: l === licenceKey(F.licence) }, l)));
    const m = importMode(S.id, F.licence);
    const file = el('input', { type: 'file', accept: RULES.localOnly.accept, multiple: true, hidden: true, onchange: (e) => importLocalFiles([...e.target.files]) });
    formBox.replaceChildren(
      el('div', { class: 'os-formrow' }, el('b', {}, 'Import a file you downloaded'), ' ', input('title', 'its name'), input('author', 'author / seller', 120), input('url', 'its page (URL)', 220), lic),
      el('div', { class: 'os-formrow' },
        el('button', { class: 'ov-btn main', disabled: m.mode === 'no', title: m.why, onclick: () => file.click() }, m.mode === 'local' ? '⤒ Pick or drop the file (local-only)' : '⤒ Pick or drop the file'),
        file,
        el('span', { class: `os-lic ${m.mode === 'no' ? 'no' : 'local'}` }, m.mode === 'local' ? '🔒 local-only' : m.mode === 'repo' ? 'into the repo' : 'refused'),
        el('small', {}, ` ${m.why}${S.types.includes('animations') ? ' · An animation: Rig › + New clip › From a BVH or FBX file (retargeted onto our rig, kept local-only).' : ''}`),
      ),
    );
  }

  /** Files dropped or picked for a manual source: each model (a zip's too) a GLB, kept as importMode says. */
  async function importLocalFiles(files) {
    const S = src();
    const F = st.form ?? {};
    const m = importMode(S.id, F.licence);
    if (m.mode === 'no') return say(`Not imported: ${m.why}`);
    if (!files.length) return;
    try {
      let groups;
      const zip = files.find((f) => /\.zip$/i.test(f.name));
      if (zip) {
        const Z = readZip(new Uint8Array(await zip.arrayBuffer()));
        const models = listPackModels(Z.entries.map((e) => e.name));
        if (!models.length) return say(`${zip.name}: no GLB, glTF, FBX or OBJ in it.`);
        groups = [];
        for (const mm of models) groups.push({ name: mm.name, files: await packModelFiles(Z, mm) });
      } else {
        const data = await Promise.all(files.map(async (f) => ({ name: f.name, data: new Uint8Array(await f.arrayBuffer()) })));
        const models = data.filter((f) => /\.(glb|gltf|fbx|obj)$/i.test(f.name));
        if (!models.length) return say('No GLB, glTF, FBX, OBJ or zip among the files.');
        const extra = data.filter((f) => !models.includes(f));
        groups = models.map((mm) => ({ name: mm.name.replace(/\.[^.]+$/, ''), files: [mm, ...extra] }));
      }
      let n = 0;
      for (const g of groups) {
        say(`Importing ${g.name} (${++n}/${groups.length})…`);
        const glb = g.files.length === 1 && isGlb(g.files[0].data) ? g.files[0].data : await filesToGlb(g.files);
        const id = F.id || slug(`${F.title || g.name}${groups.length > 1 ? `-${g.name}` : ''}`);
        const item = { id, title: groups.length > 1 || !F.title ? `${F.title ? `${F.title} ` : ''}${g.name.replace(/[_-]+/g, ' ')}`.trim() : F.title, author: F.author || null, url: F.url || S.site, licenceLabel: F.licence, type: 'models' };
        const where = m.mode === 'local' ? await importLocalGlb(S.id, item, glb) : await importGlb(S.id, item, glb, 'imported');
        say(`Imported ${item.title}: ${where}.`);
      }
      onImported();
    } catch (e) {
      say(`Could not import: ${e.message}`);
    }
  }

  /** A local-only model: this browser's library (marked), and local-assets/ when the dev server writes. */
  async function importLocalGlb(source, item, glb) {
    const L = RULES.localOnly;
    const lic = licenceKey(item.licenceLabel);
    const [{ entry }] = await store.importFiles([{ name: `${slug(item.id)}.glb`, data: glb }], {
      thumb: async (r, e) => renderThumb(placedModel(r, e)),
      fields: { name: String(item.title).slice(0, 60), tags: [L.tag, source, lic.toLowerCase()], design: { from: 'source', source, id: String(item.id), license: lic, licenceLabel: item.licenceLabel, by: item.author ?? null, url: item.url, localOnly: true } },
    });
    let where = "this browser's library, local-only";
    if (st.server) {
      const r = await postImport({ op: L.endpointOp, source, item: slim(item), entry, glb: toBase64(glb) });
      where += ` and ${r.notes.join('; ')}`;
    }
    return where;
  }

  function drawFoot() {
    const S = src();
    const bits = [];
    if (S.attribution) bits.push(el('b', {}, S.attribution));
    bits.push(` · licences allowed: ${RULES.allowedLicences.join(', ')}`);
    if (st.server === null) bits.push(' · this server cannot write into the repo (npm run dev, or npm run serve -- --dev-save): picks go into this browser\'s library only');
    else if (st.server && !st.server.optimize) bits.push(' · scripts/optimizeModels.mjs not on this branch: models kept as fetched');
    foot.replaceChildren(el('small', {}, ...bits));
  }

  async function search(page) {
    const S = src();
    if (S.pack || S.linkOnly || !S.search || st.busy) return;
    st.busy = true;
    say(`Searching ${S.label}…`);
    try {
      const get = sourceGet(S.id, { key: keyOf(S.id) });
      const r = await searchSource(S.id, get, { q: st.q, type: st.type, page, all: st.all, cursor: page ? st.cursor : null });
      st.items = page ? [...st.items, ...r.items] : r.items;
      st.more = r.more;
      st.cursor = r.cursor ?? null;
      st.page = page;
      say(`${S.label}: ${st.items.length} shown${r.total != null ? ` of ${r.total}` : ''}.`);
    } catch (e) {
      say(`${S.label}: ${e.message}`);
    } finally {
      st.busy = false;
      drawGrid();
    }
  }

  function card(it) {
    const S = src();
    const img = el('div', { class: 'ml-thumb' }, it.thumb ? el('img', { src: it.thumb, alt: '', loading: 'lazy', referrerpolicy: 'no-referrer' }) : '?');
    const lic = el('span', { class: `os-lic ${it.importable ? 'ok' : 'no'}`, title: it.why }, it.licenceLabel ?? it.licence);
    const sub = el('small', {}, it.author ? `by ${it.author}` : '', it.author ? ' · ' : '', el('a', { href: it.url, target: '_blank', rel: 'noopener' }, 'page'));
    const actions = el('div', { class: 'ml-actions' });
    if (it.manual) {
      // (FEAT-369: a Fab listing: opened on the site to download it there, then its file dropped with these details)
      const lic = el('span', { class: `os-lic ${it.importable ? 'local' : 'no'}`, title: it.why }, `${it.importable && it.localOnly ? '🔒 ' : ''}${it.licenceLabel}`);
      const use = () => {
        st.form = { id: it.id, title: it.title, author: it.author ?? '', url: it.url, licence: it.licence };
        drawForm();
        say(`${it.title}: download it on ${S.label} (the page opened), then drop the file here: it comes in as ${it.mode === 'local' ? 'local-only' : it.mode}.`);
        window.open(it.url, '_blank', 'noopener');
      };
      actions.append(el('button', { class: 'ov-btn main', disabled: !it.importable, title: it.why, onclick: use }, '↗ Open + import'));
      return el('div', { class: `ml-card ${it.importable ? '' : 'os-off'}`, title: `${it.title}\n${it.why}` }, img, el('div', { class: 'ml-name' }, it.title), el('div', {}, lic), sub, actions);
    }
    if (it.type === 'models') actions.append(el('input', { class: 'os-cat', value: 'imported', title: 'Its folder in the library: public/library/objects/<this>/<source>-<id>/' }));
    if (it.type === 'textures') actions.append(el('input', { class: 'os-cat', value: '', placeholder: 'layer (none)', title: 'Empty: kept in assets/textures/imported/. A layer name (rock, brick…): replaces that layer of the material library' }));
    actions.prepend(el('button', { class: 'ov-btn main', disabled: !it.importable, title: it.importable ? `Import into the library (${S.label}, ${it.licence})` : it.why, onclick: (e) => importItem(it, e.target.closest('.ml-card')) }, 'Import'));
    return el('div', { class: `ml-card ${it.importable ? '' : 'os-off'}`, title: `${it.title}\n${it.why}` }, img, el('div', { class: 'ml-name' }, it.title), el('div', {}, lic), sub, actions);
  }

  function drawGrid() {
    const S = src();
    if (S.pack || S.linkOnly || !S.search) return void grid.replaceChildren();
    grid.replaceChildren(...st.items.map(card));
    if (!st.items.length) grid.append(el('div', { class: 'ml-empty' }, 'Search to list what the source has.'));
    if (st.more) grid.append(el('button', { class: 'ov-btn', onclick: () => search(st.page + 1) }, 'More…'));
  }

  /** A model's GLB into this browser's library and the repo. */
  async function importGlb(source, item, glb, category) {
    const [{ entry, root }] = await store.importFiles([{ name: `${slug(item.id)}.glb`, data: glb }], {
      thumb: async (r, e) => renderThumb(placedModel(r, e)),
      fields: { name: String(item.title).slice(0, 60), tags: ['cc0', source], design: { from: 'source', source, id: String(item.id), license: 'CC0', by: item.author ?? null, url: item.url } },
    });
    void root;
    let where = 'this browser\'s library';
    if (st.server) {
      const r = await postImport({ op: 'model', source, item: slim(item), entry, glb: toBase64(glb), category });
      where = `${r.id} (${r.notes.join('; ')})`;
    }
    return where;
  }

  async function importItem(it, cardEl) {
    const S = src();
    const g = licenceGate(S.id, it.licenceLabel ?? it.licence);
    if (!g.ok) return say(`Not imported: ${g.why}`);
    const extra = cardEl?.querySelector('.os-cat')?.value?.trim() ?? '';
    say(`Fetching ${it.title} from ${S.label}…`);
    try {
      const get = sourceGet(S.id, { key: keyOf(S.id) });
      const plan = await ADAPTERS[S.id].files(get, it);
      let got = await fetchAsset(plan, get, it);
      if (got.kind === 'blend') {
        if (!st.server?.blender) throw new Error('this pick is a .blend: it needs Blender (start the dev server with BLENDER=<path to blender>), or pick an item with a glTF');
        say(`Converting ${it.title} with Blender…`);
        got = { kind: 'glb', bytes: fromBase64((await postImport({ op: 'blendToGlb', data: toBase64(got.bytes) })).glb) };
      }
      if (got.kind === 'modelFiles') got = { kind: 'glb', bytes: await filesToGlb(got.files) };
      if (got.kind === 'glb') {
        if (!isGlb(got.bytes)) throw new Error('not a GLB');
        say(`Imported ${it.title}: ${await importGlb(S.id, it, got.bytes, extra || 'imported')}.`);
        return onImported();
      }
      if (!st.server) throw new Error('textures and HDRIs are written into the repo: run npm run dev (or npm run serve -- --dev-save)');
      if (got.kind === 'texture') {
        const P = await packFromBlobs(got.maps);
        const files = Object.fromEntries(Object.entries(P.files).map(([k, v]) => [k, toBase64(v)]));
        const r = await postImport({ op: 'texture', source: S.id, item: slim(it), files, mean: P.mean, tile: got.tile ?? null, layer: extra || null });
        return say(`Imported ${it.title}: ${r.written[0].replace(/\/[^/]+$/, '/')} (${r.notes.join('; ')}).`);
      }
      if (got.kind === 'hdri') {
        const r = await postImport({ op: 'hdri', source: S.id, item: slim(it), name: got.name, data: toBase64(got.bytes) });
        return say(`Imported ${it.title}: ${r.written[0]}.`);
      }
      throw new Error(`nothing to import (${got.kind})`);
    } catch (e) {
      say(`Could not import ${it.title}: ${e.message}`);
    }
  }

  /** A pack zip: its models listed with checkboxes, the chosen ones imported. */
  async function openPack(file) {
    if (!file) return;
    const S = src();
    say(`Reading ${file.name}…`);
    try {
      const zip = readZip(new Uint8Array(await file.arrayBuffer()));
      const models = listPackModels(zip.entries.map((e) => e.name));
      if (!models.length) return say(`${file.name}: no GLB, glTF, FBX or OBJ in it.`);
      const pack = packName(file.name);
      const boxes = models.map((m) => el('input', { type: 'checkbox', checked: models.length <= 12 }));
      const cat = el('input', { class: 'os-cat', value: 'imported', title: 'Its folder in the library' });
      const go = el('button', { class: 'ov-btn main', onclick: () => importPack(zip, models.filter((_, i) => boxes[i].checked), pack, cat.value.trim() || 'imported') }, 'Import the chosen');
      grid.replaceChildren(
        el('div', { class: 'os-pack' }, el('b', {}, `${S.label}: ${pack}`), ` — ${models.length} model${models.length === 1 ? '' : 's'} · CC0 · folder `, cat, ' ', go, ' ', el('button', { class: 'ov-btn', onclick: () => boxes.forEach((b) => (b.checked = !b.checked)) }, 'Invert')),
        ...models.map((m, i) => el('label', { class: 'os-packrow' }, boxes[i], ` ${m.name} `, el('small', {}, `${m.ext}${m.extras.length ? ` + ${m.extras.length} file${m.extras.length === 1 ? '' : 's'}` : ''}`))),
      );
      say(`${file.name}: ${models.length} models. Pick and import.`);
    } catch (e) {
      say(`Could not read ${file.name}: ${e.message}`);
    }
  }

  async function importPack(zip, chosen, pack, category) {
    const S = src();
    let n = 0;
    for (const m of chosen) {
      say(`Importing ${m.name} (${++n}/${chosen.length})…`);
      try {
        const files = await packModelFiles(zip, m);
        const glb = files.length === 1 && isGlb(files[0].data) ? files[0].data : await filesToGlb(files);
        await importGlb(S.id, { id: `${slug(pack)}-${m.name}`, title: m.name.replace(/[_-]+/g, ' '), author: S.label.replace(/ \(.*\)$/, ''), url: S.site, licenceLabel: 'CC0', type: 'models', pack, tags: [pack] }, glb, category);
      } catch (e) {
        say(`Could not import ${m.name}: ${e.message}`);
        return;
      }
    }
    say(`Imported ${chosen.length} model${chosen.length === 1 ? '' : 's'} from ${pack}.`);
    onImported();
  }

  /** Files dropped on the library while a manual source (Fab, CGTrader, Mixamo, Agora) is chosen: its import. */
  const wantsFiles = () => !!src().manual;
  const dropFiles = (files) => importLocalFiles(files);

  /** A zip dropped on the library while a pack source is chosen (or any zip: Kenney is assumed). */
  function dropZip(file) {
    if (!src().pack) {
      st.src = 'kenney';
      pick.value = 'kenney';
      drawTop();
    }
    return openPack(file);
  }

  pick.value = st.src;
  drawTop();
  drawGrid();
  return { dropZip, dropFiles, wantsFiles };
}

if (typeof document !== 'undefined' && !document.getElementById('os-style')) {
  const s = document.createElement('style');
  s.id = 'os-style';
  s.textContent = `
.os-top { display: contents; }
.os-keyrow { display: flex; gap: 6px; align-items: center; width: 100%; }
.os-key, .os-cat { background: #2a2d33; color: #eee; border: 1px solid rgba(255,255,255,0.2); border-radius: 6px; padding: 4px 6px; font: inherit; }
.os-key { width: 320px; }
.os-cat { width: 80px; font-size: 11px; }
.os-lic { font-size: 11px; padding: 1px 6px; border-radius: 8px; }
.os-lic.ok { background: #2d5a3a; color: #cfe; }
.os-lic.no { background: #5a2d2d; color: #fcc; }
.os-lic.local { background: #4a3d1e; color: #f5d98a; }
.os-form { display: grid; gap: 4px; margin: 4px 0 8px; }
.os-formrow { display: flex; gap: 6px; align-items: center; flex-wrap: wrap; }
.os-off { opacity: 0.45; }
.os-foot { margin: 4px 0 8px; }
.os-all { color: #9aa0a6; font-size: 12px; }
.os-pack { grid-column: 1 / -1; padding: 6px 0; }
.os-packrow { display: block; grid-column: 1 / -1; padding: 2px 0; }
`;
  document.head.append(s);
}
