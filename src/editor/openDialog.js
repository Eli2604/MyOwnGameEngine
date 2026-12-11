/**
 * The Open dialog (PLAN3 EP; File › Open…, Ctrl+O, the Play panel's 📂 Open…): a project opened, as a
 * real engine's editor has it.
 *
 *  - Examples: the example projects (public/examples/, editor/project.js), a card each with its
 *    thumbnail, title and description, under the showcase's categories (a chip each, with how many),
 *    searched (every word, anywhere in its title, description, category); a card opens its project as
 *    it starts, or played as a place, walking in it, its movie, opened to edit. (A page cannot point
 *    the system's own dialog at its own files: the examples are browsed here, as a place in it.)
 *  - On this computer: a project folder of one's own (the browser's folder dialog, File System Access
 *    showDirectoryPicker: Save writes back into it; else a folder input), or a scene file alone (and
 *    its .bake); a file dropped on the page opens too.
 *
 * showOpenDialog(files) → Promise (settled when it closes); files: editor/fileMenu.js SceneFiles.
 */
import { el } from '../ui/dom.js';
import { foldHeadings } from '../ui/tree.js';
import { filterExamples, categoriesOf, EXAMPLES_DIR } from './project.js';

const START_TAG = { movie: '🎬 Film', edit: '✎ Edit', environment: '' };

export async function showOpenDialog(files, { tab = 'examples' } = {}) {
  document.querySelector('.openDialogBack')?.remove();
  const index = await files.examplesIndex();
  return new Promise((done) => {
    const back = el('div', { class: 'fileDialogBack openDialogBack' });
    const close = (v = null) => (back.remove(), document.removeEventListener?.('keydown', onKey, true), done(v));
    const onKey = (e) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      close();
    };
    document.addEventListener?.('keydown', onKey, true);
    back.addEventListener('click', (e) => e.target === back && close());

    const state = { tab, query: '', category: null };
    const body = el('div', { class: 'openBody' });
    const tabs = el('div', { class: 'openTabs', role: 'tablist' });
    const tabBtn = (k, label) => el('button', { role: 'tab', 'data-tab': k, onclick: () => ((state.tab = k), draw()) }, label);
    tabs.append(tabBtn('examples', `Examples (${filterExamples(index.projects).length})`), tabBtn('computer', 'On this computer'));
    const box = el(
      'div',
      { class: 'fileDialog openDialog', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Open a project' },
      el('div', { class: 'openHead' }, el('h3', {}, 'Open a project'), tabs, el('button', { class: 'x', title: 'Close (Esc)', onclick: () => close() }, '✕')),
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
        alert(`Could not open it: ${e.message}`);
      }
    };

    function examples() {
      const search = el('input', { type: 'search', class: 'openSearch', placeholder: 'Search the examples…', value: state.query, 'aria-label': 'Search the examples' });
      const chips = el('div', { class: 'openChips' });
      const grid = el('div', { class: 'openGrid' });
      const chip = (name, n) => el('button', { class: state.category === name ? 'on' : '', 'data-category': name ?? '', onclick: () => ((state.category = name), draw()) }, `${name ?? 'All'} `, el('span', { class: 'n' }, String(n)));
      chips.append(chip(null, filterExamples(index.projects).length), ...categoriesOf(index).map((c) => chip(c.name, c.n)));
      const fill = () => {
        const list = filterExamples(index.projects, state);
        // (All, not searched: by category, each heading folding as it was, ui/tree.js; else the cards found)
        const grouped = !state.category && !state.query && list.length;
        grid.classList.toggle('grouped', !!grouped);
        if (grouped) {
          const by = new Map();
          for (const e of list) (by.get(e.category ?? 'Other') ?? by.set(e.category ?? 'Other', []).get(e.category ?? 'Other')).push(e);
          grid.replaceChildren(...[...by].flatMap(([c, L]) => [el('h4', { class: 'openCat', 'data-fold': c }, `${c} `, el('span', { class: 'n' }, String(L.length))), el('div', { class: 'openGrid' }, ...L.map(card))]));
          foldHeadings(grid, 'open.examples');
          return;
        }
        grid.replaceChildren(...(list.length ? list.map(card) : [el('p', { class: 'small' }, index.projects.length ? 'No example matches.' : 'No examples found (public/examples/index.json).')]));
      };
      search.addEventListener('input', () => ((state.query = search.value), fill()));
      fill();
      setTimeout(() => search.focus?.(), 0);
      return [el('div', { class: 'openFilter' }, search), chips, grid];
    }

    function card(e) {
      const open = (o = {}) => go(() => files.openExample(e.id, o));
      const acts = el('div', { class: 'acts' });
      if (!e.page) {
        acts.append(el('button', { title: 'Played as a place', onclick: open({ as: 'environment' }) }, '▶ Play'));
        acts.append(el('button', { title: 'Played as a place, walking in it', onclick: open({ as: 'environment', walk: true }) }, '🚶 Walk in'));
        if (e.movie) acts.append(el('button', { title: 'Its movie played', onclick: open({ as: 'movie' }) }, '🎬 Movie'));
        acts.append(el('button', { title: 'Opened to edit', onclick: open({ as: 'edit' }) }, '✎ Edit'));
      }
      const img = el('img', { src: `${EXAMPLES_DIR}${e.thumbnail}`, alt: '', loading: 'lazy', width: 160, height: 100 });
      return el(
        'div',
        { class: 'exCard', 'data-id': e.id, title: e.summary ?? e.title },
        el('button', { class: 'thumb', title: `Open ${e.title} (${e.start?.as === 'movie' ? 'its film' : e.start?.as === 'edit' ? 'to edit' : 'as a place'})`, onclick: open() }, img, START_TAG[e.start?.as] ? el('span', { class: 'tag' }, START_TAG[e.start.as]) : null),
        el('div', { class: 'meta' }, el('b', {}, e.title), el('span', { class: 'cat' }, `${e.category ?? ''}${e.base ? ` · a place of ${e.base}` : ''}${e.places ? ` · ${e.places} places` : ''}`), e.summary ? el('p', {}, e.summary) : null),
        acts,
      );
    }

    function computer() {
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
        el('p', { class: 'small' }, `Or drop a .scene.json (and its .bake) on the page.`),
      ];
    }

    function draw() {
      for (const b of tabs.children) b.setAttribute('aria-selected', String(b.getAttribute('data-tab') === state.tab)), b.classList.toggle('on', b.getAttribute('data-tab') === state.tab);
      body.replaceChildren(...(state.tab === 'examples' ? examples() : computer()));
    }
    draw();
  });
}
