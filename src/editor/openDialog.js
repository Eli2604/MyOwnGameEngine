/**
 * The Open dialog (PLAN3 EP; File › Open…, Ctrl+O, the Play panel's 📂 Open…): a project opened, as a
 * real engine's editor has it; and (PLAN3 FW) an agent, a group, an object or a story, the same
 * dialog filtered to that kind (editor/libraryFileMenu.js gives it its source).
 *
 *  - Examples: the example projects (public/examples/scenes/, files/project.js), a card each with its
 *    thumbnail, title and description, under the showcase's categories (a chip each, with how many),
 *    searched (every word, anywhere in its title, description, category); a card opens its project as
 *    it starts, or played as a place, walking in it, its movie, opened to edit. (A page cannot point
 *    the system's own dialog at its own files: the examples are browsed here, as a place in it.)
 *    A kind's examples: public/examples/<agents|groups|objects|stories>/ (editor/libraryFiles.js).
 *  - Yours (a kind's): the items of your library in this browser, the same cards, searched.
 *  - On this computer: a project folder of one's own (the browser's folder dialog, File System Access
 *    showDirectoryPicker: Save writes back into it; else a folder input), or a scene file alone (and
 *    its .bake); a kind's: its file (.agent.json …) imported; a file dropped on the page opens too.
 *
 * showOpenDialog(source, { tab }) → Promise (settled when it closes). source: editor/fileMenu.js
 * SceneFiles (the scenes), or one with a `dialog`: { title, kind, noun, examples(), yours(),
 * card(e, go), yourCard(e, go), computer(go) } (a kind's: libraryFileMenu.js sourceOf). A card's menu (card(e, go).menu:
 * [{ label, action, key, title }]) is its right-click menu (ui/contextMenu.js): ⧉ Duplicate there (WP-DUPLICATE).
 */
import { el } from '../ui/dom.js';
import { foldHeadings } from '../ui/tree.js';
import { filterExamples, categoriesOf, EXAMPLES_DIR, SCENES_DIR } from '../files/project.js';
import { fail } from '../ui/dialogs.js';
import { openContextMenu } from '../ui/contextMenu.js';
import THUMBS from '../files/rules/objectThumbs.json' with { type: 'json' };
import { DUPLICATE_LABEL } from '../files/duplicate.js';

const LIVE = THUMBS.live;

const START_TAG = { movie: '🎬 Film', edit: '✎ Edit', environment: '' };
/** A category in a category (the 📦 library's folders, PLAN3 HC: objects/libraryIds.js folderLabel). */
const FOLDER = ' › ';

/** The scenes' dialog: the example projects, a folder or a scene file of one's own. */
function sceneDialog(files) {
  return {
    title: 'Open a project',
    noun: 'examples',
    indexPath: 'public/examples/scenes/index.json',
    // (its thumbnails relative to scenes/; a kind's, to examples/)
    thumbBase: SCENES_DIR,
    examples: () => files.examplesIndex(),
    card(e, go) {
      const open = (o = {}) => go(() => files.openExample(e.id, o));
      const acts = [];
      if (!e.page) {
        acts.push(el('button', { title: 'Played as a place', onclick: open({ as: 'environment' }) }, '▶ Play'));
        acts.push(el('button', { title: 'Played as a place, walking in it', onclick: open({ as: 'environment', walk: true }) }, '🚶 Walk in'));
        if (e.movie) acts.push(el('button', { title: 'Its movie played', onclick: open({ as: 'movie' }) }, '🎬 Movie'));
        acts.push(el('button', { title: 'Opened to edit', onclick: open({ as: 'edit' }) }, '✎ Edit'));
      }
      return {
        open: open(),
        // (WP-DUPLICATE: its right-click menu; the example opened, then copied as a project of your own)
        menu: e.page ? [] : [{ label: '✎ Edit', action: () => files.openExample(e.id, { as: 'edit' }) }, { label: `${DUPLICATE_LABEL} as a new project`, title: `${e.title} copied as a project of your own (Save asks for its folder)`, action: async () => (await files.openExample(e.id, { as: 'edit' })) && files.duplicate('project') }],
        title: `Open ${e.title} (${e.start?.as === 'movie' ? 'its film' : e.start?.as === 'edit' ? 'to edit' : 'as a place'})`,
        tag: START_TAG[e.start?.as] || null,
        sub: `${e.category ?? ''}${e.base ? ` · a place of ${e.base}` : ''}${e.places ? ` · ${e.places} places` : ''}`,
        acts,
      };
    },
    computer(go) {
      const dirOk = typeof window.showDirectoryPicker === 'function';
      return [
        el('p', {}, 'A project is a folder: its project.json, its scene file(s), its library (agents, groups, stories, clips and their sounds), its imported models and its bake.'),
        el(
          'div',
          { class: 'openActs' },
          el('button', { class: 'primary', 'data-act': 'folder', onclick: go(() => files.openFolder()) }, '📁 Open a project folder…'),
          el('button', { 'data-act': 'file', onclick: go(() => files.open()) }, '📄 Open a scene file…'),
        ),
        el('p', { class: 'small' }, dirOk ? 'A folder opened here is saved back into (Save, Ctrl+S); Save as makes a new project folder.' : 'This browser reads a folder but cannot write into it: Save as downloads the scene file (a project of one file).'),
        el('p', { class: 'small' }, 'Or drop a .scene.json (and its .bake) on the page; an .agent.json, .group.json, .object.json or .story.json goes into its library.'),
      ];
    },
  };
}

export async function showOpenDialog(files, { tab = 'examples' } = {}) {
  document.querySelector('.openDialogBack')?.remove();
  const D = files.dialog ?? sceneDialog(files);
  const index = await D.examples();
  const yours = D.yours ? await D.yours() : null;
  return new Promise((done) => {
    const back = el('div', { class: 'fileDialogBack openDialogBack' });
    const close = (v = null) => (back.remove(), seen?.disconnect(), document.removeEventListener?.('keydown', onKey, true), done(v));
    const onKey = (e) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      close();
    };
    document.addEventListener?.('keydown', onKey, true);
    back.addEventListener('click', (e) => e.target === back && close());

    const state = { tab: tab === 'yours' && !yours ? 'examples' : tab, query: '', category: null };
    const body = el('div', { class: 'openBody' });
    const tabs = el('div', { class: 'openTabs', role: 'tablist' });
    const tabBtn = (k, label) => el('button', { role: 'tab', 'data-tab': k, onclick: () => ((state.tab = k), (state.category = null), draw()) }, label);
    tabs.append(tabBtn('examples', `Examples (${filterExamples(index.projects).length})`));
    if (yours) tabs.append(tabBtn('yours', `Yours (${yours.projects.length})`));
    tabs.append(tabBtn('computer', 'On this computer'));
    const box = el(
      'div',
      { class: 'fileDialog openDialog', role: 'dialog', 'aria-modal': 'true', 'aria-label': D.title, ...(D.kind ? { 'data-kind': D.kind } : {}) },
      el('div', { class: 'openHead' }, el('h3', {}, D.title), tabs, el('button', { class: 'x', title: 'Close (Esc)', onclick: () => close() }, '✕')),
      body,
    );
    back.append(box);
    document.body.append(back);

    /** Open what was picked: the dialog closed first (Save changes? asks over the scene). */
    const go = (fn) => async () => {
      close(true);
      try {
        await fn();
      } catch (e) {
        fail(`Could not open it: ${e.message}`);
      }
    };

    function cards(I, mine) {
      const noun = mine ? D.yoursNoun ?? 'yours' : D.noun ?? 'examples';
      const search = el('input', { type: 'search', class: 'openSearch', placeholder: `Search the ${noun}…`, value: state.query, 'aria-label': `Search the ${noun}` });
      const chips = el('div', { class: 'openChips' });
      const grid = el('div', { class: 'openGrid' });
      const chip = (name, n) => el('button', { class: state.category === name ? 'on' : '', 'data-category': name ?? '', onclick: () => ((state.category = name), draw()) }, `${name ?? 'All'} `, el('span', { class: 'n' }, String(n)));
      // (folders, PLAN3 HC: a category "Vehicles › Road" is a folder in a folder; a chip a top folder)
      const cats = categoriesOf(I);
      const tree = cats.some((c) => c.name.includes(FOLDER));
      const topCats = [];
      for (const c of cats) {
        const t = c.name.split(FOLDER)[0];
        const had = topCats.find((q) => q.name === t);
        if (had) had.n += c.n;
        else topCats.push({ name: t, n: c.n });
      }
      chips.append(chip(null, filterExamples(I.projects).length), ...(tree ? topCats : cats).map((c) => chip(c.name, c.n)));
      const fill = () => {
        const list = filterExamples(I.projects, state);
        const none = mine ? D.yoursEmpty ?? 'Nothing in your library yet.' : `No examples found (${D.indexPath ?? 'public/examples/scenes/index.json'}).`;
        // (All, not searched: by category, each heading folding as it was, ui/tree.js; else the cards found; folders:
        // a top folder's chip shows its tree too)
        const grouped = (!state.category || tree) && !state.query && list.length;
        grid.classList.toggle('grouped', !!grouped);
        if (grouped && tree) {
          // (a tree: each top folder a heading folding its sub-folders' headings, each folding its cards)
          const top = new Map();
          for (const e of list) {
            const [t, ...rest] = String(e.category ?? 'Other').split(FOLDER);
            const sub = rest.join(FOLDER);
            const T = top.get(t) ?? top.set(t, new Map()).get(t);
            (T.get(sub) ?? T.set(sub, []).get(sub)).push(e);
          }
          const key = `open.${D.kind ?? 'scene'}.${mine ? 'yours' : 'examples'}`;
          const parts = [];
          for (const [t, subs] of top) {
            const n = [...subs.values()].reduce((a, L) => a + L.length, 0);
            const box = el('div', { class: 'openFolder', 'data-folder': t });
            for (const [sub, L] of [...subs].sort((a, b) => (a[0] === '' ? -1 : b[0] === '' ? 1 : a[0].localeCompare(b[0])))) {
              if (sub) box.append(el('h5', { class: 'openCat openSubCat', 'data-fold': `${t}${FOLDER}${sub}` }, `${sub} `, el('span', { class: 'n' }, String(L.length))));
              box.append(el('div', { class: 'openGrid' }, ...L.map((e) => card(e, mine))));
            }
            foldHeadings(box, key, { heading: 'h5' });
            parts.push(el('h4', { class: 'openCat', 'data-fold': t }, `${t} `, el('span', { class: 'n' }, String(n))), box);
          }
          grid.replaceChildren(...parts);
          foldHeadings(grid, key);
          return;
        }
        if (grouped) {
          const by = new Map();
          for (const e of list) (by.get(e.category ?? 'Other') ?? by.set(e.category ?? 'Other', []).get(e.category ?? 'Other')).push(e);
          grid.replaceChildren(...[...by].flatMap(([c, L]) => [el('h4', { class: 'openCat', 'data-fold': c }, `${c} `, el('span', { class: 'n' }, String(L.length))), el('div', { class: 'openGrid' }, ...L.map((e) => card(e, mine)))]));
          foldHeadings(grid, `open.${D.kind ?? 'scene'}.${mine ? 'yours' : 'examples'}`);
          return;
        }
        grid.replaceChildren(...(list.length ? list.map((e) => card(e, mine)) : [el('p', { class: 'small' }, I.projects.length ? (mine ? 'Nothing matches.' : 'No example matches.') : none)]));
      };
      search.addEventListener('input', () => ((state.query = search.value), fill()));
      fill();
      setTimeout(() => search.focus?.(), 0);
      return [el('div', { class: 'openFilter' }, search), chips, grid];
    }

    /**
     * A tile with no picture file (a library object's, FEAT-270): its picture drawn when it comes into view (fn: the
     * source's, editor/objectThumb.js liveThumb, a few at a time, kept in this browser); the dialog never waits for it.
     */
    const seen = typeof IntersectionObserver !== 'undefined' ? new IntersectionObserver((es) => es.forEach((q) => q.isIntersecting && (seen.unobserve(q.target), q.target._live?.())), { rootMargin: `${LIVE.rootMarginPx}px` }) : null;
    function later(img, fn) {
      if (!seen) return;
      img._live = () =>
        fn({ wanted: () => back.isConnected && img.isConnected })
          .then((url) => url && img.isConnected && (img.src = url))
          .catch(() => {});
      seen.observe(img);
    }

    function card(e, mine) {
      const c = (mine ? D.yourCard ?? D.card : D.card)(e, go);
      const img = el('img', { src: e.thumbnailUrl ?? `${D.thumbBase ?? EXAMPLES_DIR}${e.thumbnail}`, alt: '', loading: 'lazy', width: 160, height: 100 });
      if (e.thumbLive) later(img, e.thumbLive);
      // (its right-click menu, where it has one: Open, ⧉ Duplicate …, WP-DUPLICATE; each item closes the dialog first)
      const oncontextmenu = c.menu?.length ? (ev) => (ev.preventDefault?.(), openContextMenu({ x: ev.clientX ?? 0, y: ev.clientY ?? 0, title: e.title, items: c.menu.map((m) => ({ ...m, action: go(m.action) })) })) : null;
      return el(
        'div',
        { class: 'exCard', 'data-id': e.id, title: e.summary ?? e.title, ...(oncontextmenu ? { oncontextmenu } : {}) },
        el('button', { class: 'thumb', title: c.title ?? `Open ${e.title}`, onclick: c.open }, img, c.tag ? el('span', { class: 'tag' }, c.tag) : null),
        el('div', { class: 'meta' }, el('b', {}, e.title), el('span', { class: 'cat' }, c.sub ?? e.category ?? ''), e.summary ? el('p', {}, e.summary) : null),
        el('div', { class: 'acts' }, ...(c.acts ?? [])),
      );
    }

    function draw() {
      for (const b of tabs.children) b.setAttribute('aria-selected', String(b.getAttribute('data-tab') === state.tab)), b.classList.toggle('on', b.getAttribute('data-tab') === state.tab);
      body.replaceChildren(...(state.tab === 'examples' ? cards(index, false) : state.tab === 'yours' ? cards(yours, true) : D.computer(go)));
    }
    draw();
  });
}
