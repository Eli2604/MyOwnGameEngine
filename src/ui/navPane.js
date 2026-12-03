/**
 * The navigation pane of the showcase and the help (PLAN3 DN; its look: src/ui/navPane.css), built from
 * the page: every <h2> a section, the entries of the block after it (the showcase's cards, the help's
 * topics: an element with an <h3>) the items under it.
 *
 *  - the tree: each section folds (▾), all open (⊞) or all folded (⊟); which are folded, and whether
 *    the pane is hidden («, ☰ brings it back), remembered in this browser (localStorage <store>.*);
 *  - the search: every word, in any order, in an item's text (and what addText gave it: the showcase
 *    searches its cards' help too); the rest hidden, the sections left empty too, the words marked in
 *    the titles; "/" focuses it, Esc clears it; kept for the session;
 *  - the item in view lit in the pane as the page scrolls (a list of cards), or, with `single` (the
 *    help), one item shown at a time: the one the address names (#id; a section's id: all of its),
 *    every match while searching;
 *  - `links`: entries above the tree (the showcase's Help, the help's Showcase).
 *
 * createNavPane({ doc, block: 'grid', item: 'card', store: 'showcase', noun: ['card', 'cards'], … })
 */
const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const reEsc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** The search's words (lower case), its match (every word, in any order) and its marks: this pane's, and the editor's film pane's (src/editor/filmPane.js). */
export const searchWords = (q) => String(q ?? '').toLowerCase().trim().split(/\s+/).filter(Boolean);
export const matchesWords = (text, words) => words.every((w) => String(text).toLowerCase().includes(w));
export function markWords(title, words) {
  const mark = words.length ? new RegExp('(' + words.map(reEsc).join('|') + ')', 'gi') : null;
  return mark ? esc(title).replace(mark, '<mark>$1</mark>') : esc(title);
}

export function createNavPane(o = {}) {
  const doc = o.doc ?? document;
  const win = o.win ?? window;
  const [one, many] = o.noun ?? ['card', 'cards'];
  const block = o.block ?? 'grid';
  const itemCls = o.item ?? 'card';
  const key = o.store ?? 'showcase';
  const single = !!o.single;

  // the pane's own markup (one place for both pages)
  const toggle = doc.createElement('button');
  toggle.id = 'navToggle';
  toggle.type = 'button';
  toggle.setAttribute('aria-controls', 'nav');
  toggle.title = 'Show the contents';
  toggle.textContent = '☰ Contents';
  const nav = doc.createElement('nav');
  nav.id = 'nav';
  nav.setAttribute('aria-label', o.label ?? 'Contents');
  nav.innerHTML = `<div class="search">
      <input id="q" type="search" autocomplete="off" />
      <div class="tools">
        <span class="count" id="qCount"></span>
        <button type="button" id="openAll" title="Open every section">⊞</button>
        <button type="button" id="shutAll" title="Fold every section">⊟</button>
        <button type="button" id="navHide" title="Hide the contents">«</button>
      </div>
    </div>
    <div class="tree"><ol class="extra"></ol><ol id="tree"></ol></div>`;
  const q = nav.querySelector('#q');
  q.placeholder = o.placeholder ?? 'Search…  ( / )';
  q.setAttribute('aria-label', o.placeholder ?? 'Search');
  const extra = nav.querySelector('.extra');
  for (const l of o.links ?? []) {
    const li = doc.createElement('li');
    const a = doc.createElement('a');
    a.href = l.href;
    a.textContent = l.text;
    if (l.title) a.title = l.title;
    if (l.id) a.id = l.id;
    li.append(a);
    extra.append(li);
  }
  extra.hidden = !(o.links ?? []).length;
  doc.body.prepend(toggle, nav);
  const tree = nav.querySelector('#tree');
  const count = nav.querySelector('#qCount');

  const sections = [];
  const used = new Set();
  const uid = (s) => {
    let id = s, i = 2;
    while (used.has(id) || doc.getElementById(id)) id = s + '-' + i++;
    used.add(id);
    return id;
  };
  for (const h2 of doc.querySelectorAll('h2')) {
    const body = h2.nextElementSibling;
    if (!body?.classList.contains(block)) continue;
    h2.id ||= uid(slug(h2.textContent));
    const li = doc.createElement('li');
    li.className = 'sec';
    li.innerHTML = `<div class="head"><button type="button" class="twist" aria-expanded="true">▾</button><a></a><span class="n"></span></div><ol></ol>`;
    const head = li.querySelector('.head a');
    head.href = '#' + h2.id;
    head.textContent = h2.textContent;
    const items = [];
    for (const el of body.querySelectorAll(`:scope > .${itemCls}`)) {
      const h3 = el.querySelector('h3');
      if (!h3) continue;
      el.id ||= uid(slug(h3.textContent).slice(0, 60));
      const a = doc.createElement('a');
      a.href = '#' + el.id;
      a.textContent = h3.textContent;
      const entry = doc.createElement('li');
      entry.append(a);
      li.lastChild.append(entry);
      items.push({ el, h3, title: h3.textContent, text: el.textContent.toLowerCase(), more: '', entry, a, sec: null });
    }
    const s = { h2, body, li, items, n: li.querySelector('.n'), twist: li.querySelector('.twist') };
    for (const it of items) it.sec = s;
    tree.append(li);
    sections.push(s);
  }
  const all = sections.flatMap((s) => s.items);
  const byId = new Map(all.map((it) => [it.el.id, it]));

  // folding, and the pane hidden, remembered (this browser only)
  const store = {
    get(k, d) {
      try {
        return JSON.parse(win.localStorage.getItem(key + '.' + k)) ?? d;
      } catch {
        return d;
      }
    },
    set(k, v) {
      try {
        win.localStorage.setItem(key + '.' + k, JSON.stringify(v));
      } catch {}
    },
  };
  const shut = new Set(store.get('shut', []));
  const fold = (s, on, keep = true) => {
    s.li.classList.toggle('shut', on);
    s.twist.setAttribute('aria-expanded', String(!on));
    s.twist.title = on ? 'Open' : 'Fold';
    if (keep) {
      on ? shut.add(s.h2.id) : shut.delete(s.h2.id);
      store.set('shut', [...shut]);
    }
  };
  for (const s of sections) {
    fold(s, shut.has(s.h2.id), false);
    s.twist.addEventListener('click', () => fold(s, !s.li.classList.contains('shut')));
  }
  nav.querySelector('#openAll').addEventListener('click', () => sections.forEach((s) => fold(s, false)));
  nav.querySelector('#shutAll').addEventListener('click', () => sections.forEach((s) => fold(s, true)));
  const narrow = win.matchMedia('(max-width: 899px)');
  const hidePane = (on, keep = true) => {
    doc.body.classList.toggle('navShut', on);
    if (keep && !narrow.matches) store.set('hidden', on);
  };
  hidePane(narrow.matches || store.get('hidden', false), false);
  nav.querySelector('#navHide').addEventListener('click', () => hidePane(true));
  toggle.addEventListener('click', () => hidePane(false));

  const none = doc.createElement('li');
  none.className = 'none';
  none.textContent = 'Nothing matches.';
  none.hidden = true;
  tree.append(none);

  // (single: the item shown, by the address)
  let lit = null;
  const light = (it) => {
    lit?.a.classList.remove('here');
    lit = it ?? null;
    lit?.a.classList.add('here');
    lit?.a.scrollIntoView?.({ block: 'nearest' });
  };
  function showAddress() {
    const id = decodeURIComponent((win.location.hash ?? '').slice(1));
    const it = byId.get(id);
    const sec = sections.find((s) => s.h2.id === id);
    const shown = it ? [it] : sec ? sec.items : [all[0]];
    for (const s of sections) {
      let n = 0;
      for (const x of s.items) {
        const on = shown.includes(x);
        x.el.hidden = !on;
        n += on;
      }
      s.h2.hidden = s.body.hidden = n === 0;
    }
    light(shown.length === 1 ? shown[0] : null);
    if (it) {
      fold(it.sec, false, false);
      win.scrollTo?.(0, 0);
    }
    o.onShow?.(shown.map((x) => x.el.id));
  }

  function filter() {
    const words = q.value.toLowerCase().trim().split(/\s+/).filter(Boolean);
    const mark = words.length ? new RegExp('(' + words.map(reEsc).join('|') + ')', 'gi') : null;
    let shown = 0;
    for (const s of sections) {
      let n = 0;
      for (const c of s.items) {
        const hit = words.every((w) => c.text.includes(w) || c.more.includes(w));
        c.entry.hidden = !hit;
        if (!single || words.length) c.el.hidden = !hit;
        n += hit;
        const html = mark ? esc(c.title).replace(mark, '<mark>$1</mark>') : esc(c.title);
        c.h3.innerHTML = html;
        c.a.innerHTML = html;
      }
      s.li.hidden = n === 0;
      if (!single || words.length) s.h2.hidden = s.body.hidden = n === 0;
      shown += n;
      s.n.textContent = String(n);
      // while searching every section with a match is shown open (its folding kept for after)
      if (words.length) s.li.classList.toggle('shut', false);
      else s.li.classList.toggle('shut', shut.has(s.h2.id));
    }
    none.hidden = shown > 0;
    count.textContent = words.length ? `${shown} of ${all.length} ${many}` : `${all.length} ${many} in ${sections.length} sections`;
    if (single && !words.length) showAddress();
    try {
      win.sessionStorage.setItem(key + 'Q', q.value);
    } catch {}
  }
  q.addEventListener('input', filter);
  q.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      q.value = '';
      filter();
      q.blur();
    }
  });
  doc.addEventListener('keydown', (e) => {
    if (e.key === '/' && doc.activeElement !== q && !/^(INPUT|TEXTAREA|SELECT)$/.test(doc.activeElement?.tagName ?? '') && !doc.body.classList.contains('playing')) {
      e.preventDefault();
      q.focus();
      q.select();
    }
  });
  // a narrow window: the pane lies over the page, so it folds away on a pick; a list: the card flashes
  tree.addEventListener('click', (e) => {
    const a = e.target.closest('a');
    if (!a) return;
    if (narrow.matches) doc.body.classList.add('navShut');
    if (single && q.value) {
      // (a pick while searching: the search let go, that topic shown)
      q.value = '';
      filter();
    }
    const el = doc.getElementById(a.hash.slice(1));
    if (!single && el?.classList.contains(itemCls)) {
      el.classList.remove('flash');
      void el.offsetWidth;
      el.classList.add('flash');
      win.setTimeout(() => el.classList.remove('flash'), 1400);
    }
  });
  if (single) win.addEventListener('hashchange', () => (q.value ? null : showAddress()));
  else {
    // the entry for the item in view, lit as the page scrolls
    const io = new win.IntersectionObserver(
      (es) => {
        const top = es.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
        if (top) light(all.find((c) => c.el === top.target));
      },
      { rootMargin: '-10% 0px -70% 0px' },
    );
    for (const c of all) io.observe(c.el);
  }
  try {
    q.value = win.sessionStorage.getItem(key + 'Q') ?? '';
  } catch {}
  filter();

  return {
    nav,
    sections,
    items: all,
    filter,
    /** The item lit (in view, or shown): its id. */
    current: () => lit?.el.id ?? null,
    /** More words an item is found by (the showcase: its card's help). */
    addText(id, text) {
      const it = byId.get(id);
      if (it) it.more += ' ' + String(text).toLowerCase();
    },
  };
}
