/**
 * Folding in every list and hierarchy (PLAN3 FY): one tree for the world's outliner, the Groups'
 * members, the Story's storylines and conversations, and the rest; folding headings for the lists
 * built as a heading and its items (the pickers, the palette, the Rig's outliner, the panels'
 * sections); the properties' folders kept open or closed.
 *
 *   mountTree(box, nodes, { key, selected, onSelect }) → { el, fold(id, folded, deep), foldAll(), unfoldAll(), isFolded(id), focus(id) }
 *       nodes: [{ id, label, icon, tag, title, cls, data ({ k: v } → data-k), onClick, folded (at first), children }]
 *       A branch's ▸/▾ folds it; Alt-click: it and every branch under it. The selected node's branches
 *       unfold. Keys in the focused tree: ↑ ↓ the rows shown, → unfolds (then its first child), ← folds
 *       (then its parent), Home / End, Enter / Space the row's click.
 *   treeTools(tree) → ⊞ ⊟ (unfold all, fold all) for a panel's header
 *   foldHeadings(container, key, { heading = 'h4' })  each heading folds what follows it, to the next
 *   rememberFolders(gui, key)   a lil-gui panel's folders opened or closed as they were
 *
 * The folds are kept per key (localStorage fireSim.folds; without storage: for the page's life).
 */
const KEY = 'fireSim.folds';
let mem = null;
function folds() {
  if (mem) return mem;
  try {
    mem = JSON.parse(globalThis.localStorage?.getItem(KEY) ?? '{}') ?? {};
  } catch {
    mem = {};
  }
  if (typeof mem !== 'object' || Array.isArray(mem)) mem = {};
  return mem;
}
let saveT = null;
function keep() {
  // (a moment later: Fold all writes once)
  if (saveT) return;
  const go = () => {
    saveT = null;
    try {
      globalThis.localStorage?.setItem(KEY, JSON.stringify(mem ?? {}));
    } catch {
      /* (no storage) */
    }
  };
  saveT = typeof setTimeout === 'function' ? setTimeout(go, 0) : (go(), null);
}
/** A remembered fold: true folded, false open, undefined never set. */
export function foldOf(key, id) {
  const v = folds()[key]?.[id];
  return v === undefined ? undefined : !!v;
}
export function setFold(key, id, folded) {
  const F = folds();
  (F[key] ??= {})[id] = folded ? 1 : 0;
  keep();
}

const CSS = `
.ftree{outline:none}
.ftree .trow{display:flex;align-items:center;gap:2px;min-width:0}
.ftree .trow>.tlabel{flex:1;min-width:0}
.ftree .twisty{flex:0 0 16px;width:16px;height:20px;padding:0!important;margin:0;border:0!important;background:none!important;color:#9aa0a6;font-size:10px;line-height:20px;text-align:center;cursor:pointer}
.ftree .twisty.leaf{cursor:default;visibility:hidden}
.ftree .twisty:hover{color:#fff}
.ftree .tgroup[hidden]{display:none}
.ftree .trow.branch>.tlabel{font-weight:600}
.ftree .tcount{margin-left:4px;color:#9aa0a6;font-weight:400;font-size:11px}
.ftree:focus-within .tlabel:focus{outline:1px solid #ff9a4a;outline-offset:-1px}
.ftools{display:inline-flex;gap:2px;margin-left:6px;vertical-align:middle}
.ftools button{padding:0 5px!important;min-width:0;height:18px;font-size:12px!important;line-height:18px;background:none!important;border:1px solid rgba(255,255,255,.14)!important;border-radius:4px;color:#9aa0a6;cursor:pointer;width:auto!important}
.ftools button:hover{color:#fff}
.fhead{cursor:pointer;user-select:none}
.fhead::before{content:'▾ ';display:inline-block;width:1.1em;color:#9aa0a6;font-size:.8em}
.fhead.folded::before{content:'▸ '}
.ffolded{display:none!important}
`;
function injectCss() {
  const d = globalThis.document;
  if (!d?.head || d.getElementById?.('tree-css')) return;
  const s = d.createElement('style');
  s.id = 'tree-css';
  s.textContent = CSS;
  d.head.append(s);
}
const make = (tag, cls, text) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
};

/** The leaves under a node (a branch's count). */
const leavesOf = (n) => (n.children?.length ? n.children.reduce((s, c) => s + leavesOf(c), 0) : 1);

export function mountTree(box, nodes = [], { key = 'tree', selected = null, onSelect = null, counts = true, indent = 14 } = {}) {
  injectCss();
  const el = make('div', 'ftree');
  el.setAttribute('role', 'tree');
  el.tabIndex = -1;
  const rows = new Map(); // id → { node, row, group, twisty, label, parent, depth }
  const isOpen = (n) => {
    const v = foldOf(key, n.id);
    return v === undefined ? !n.folded : !v;
  };
  // the selected node's branches unfold (the ids on its path)
  const path = new Set();
  const find = (L, trail) => {
    for (const n of L) {
      if (n.id === selected) {
        for (const t of trail) path.add(t);
        return true;
      }
      if (n.children?.length && find(n.children, [...trail, n.id])) return true;
    }
    return false;
  };
  if (selected != null) find(nodes, []);
  for (const id of path) if (foldOf(key, id)) setFold(key, id, false);

  const build = (L, into, depth, parent) => {
    for (const n of L) {
      const branch = !!n.children?.length;
      const row = make('div', `trow${branch ? ' branch' : ''}${n.cls ? ` ${n.cls}` : ''}`);
      row.setAttribute('role', 'treeitem');
      row.setAttribute('aria-level', String(depth + 1));
      row.dataset.tid = String(n.id);
      for (const [k, v] of Object.entries(n.data ?? {})) row.dataset[k] = String(v);
      if (depth) row.style.paddingLeft = `${depth * indent}px`;
      const tw = make('button', `twisty${branch ? '' : ' leaf'}`, branch ? '▾' : '');
      tw.type = 'button';
      tw.tabIndex = -1;
      if (branch) tw.title = 'Fold or unfold (Alt-click: everything under it too)';
      const lab = make('button', `tlabel${n.id === selected ? ' on' : ''}${n.labelCls ? ` ${n.labelCls}` : ''}`);
      lab.type = 'button';
      lab.tabIndex = -1;
      if (n.title) lab.title = n.title;
      for (const [k, v] of Object.entries(n.labelData ?? {})) lab.dataset[k] = String(v);
      if (n.icon) lab.append(make('span', 'n', n.icon));
      lab.append(n.label ?? String(n.id));
      if (n.tag) lab.append(make('span', 'tag', n.tag));
      if (branch && counts && n.count !== false) lab.append(make('span', 'tcount', `${n.count ?? leavesOf(n)}`));
      lab.addEventListener('click', (e) => {
        if (n.onClick) n.onClick(e);
        else if (branch && !onSelect) T.fold(n.id, isOpen(n), !!e?.altKey);
        onSelect?.(n, e);
      });
      if (n.onContext) lab.addEventListener('contextmenu', (e) => (e.preventDefault?.(), n.onContext(e)));
      tw.addEventListener('click', (e) => {
        e?.stopPropagation?.();
        if (branch) T.fold(n.id, isOpen(n), !!e?.altKey);
      });
      row.append(tw, lab, ...(n.extra ?? []));
      into.append(row);
      let group = null;
      if (branch) {
        group = make('div', 'tgroup');
        group.setAttribute('role', 'group');
        into.append(group);
        build(n.children, group, depth + 1, n.id);
      }
      rows.set(n.id, { node: n, row, group, twisty: tw, label: lab, parent, depth });
      show(n.id);
    }
  };
  const show = (id) => {
    const R = rows.get(id);
    if (!R?.group) return;
    const open = isOpen(R.node);
    R.group.hidden = !open;
    R.twisty.textContent = open ? '▾' : '▸';
    R.row.setAttribute('aria-expanded', String(open));
  };
  const visible = () => {
    const out = [];
    const walk = (L) => {
      for (const n of L) {
        out.push(n.id);
        if (n.children?.length && isOpen(n)) walk(n.children);
      }
    };
    walk(nodes);
    return out;
  };
  let cur = null;
  const T = {
    el,
    /** A branch folded (or opened); deep: every branch under it as well. */
    fold(id, folded = true, deep = false) {
      const R = rows.get(id);
      if (!R) return;
      if (R.group) {
        setFold(key, id, folded);
        show(id);
      }
      if (deep) for (const c of R.node.children ?? []) T.fold(c.id, folded, true);
    },
    isFolded: (id) => {
      const R = rows.get(id);
      return !!R?.group && !isOpen(R.node);
    },
    foldAll() {
      for (const n of nodes) T.fold(n.id, true, true);
    },
    unfoldAll() {
      for (const n of nodes) T.fold(n.id, false, true);
    },
    /** The keyboard's row (its label focused). */
    focus(id) {
      const R = rows.get(id);
      if (!R) return;
      cur = id;
      for (const [, q] of rows) q.label.tabIndex = q === R ? 0 : -1;
      R.label.focus?.();
    },
    rows,
  };
  el.addEventListener('keydown', (e) => {
    const V = visible();
    if (!V.length) return;
    const i = Math.max(0, V.indexOf(cur));
    const R = rows.get(cur);
    let go = null;
    if (e.key === 'ArrowDown') go = V[Math.min(V.length - 1, cur == null ? 0 : i + 1)];
    else if (e.key === 'ArrowUp') go = V[Math.max(0, i - 1)];
    else if (e.key === 'Home') go = V[0];
    else if (e.key === 'End') go = V.at(-1);
    else if (e.key === 'ArrowRight' && R) {
      if (R.group && !isOpen(R.node)) T.fold(cur, false);
      else if (R.group) go = R.node.children[0].id;
    } else if (e.key === 'ArrowLeft' && R) {
      if (R.group && isOpen(R.node)) T.fold(cur, true, !!e.altKey);
      else if (R.parent != null) go = R.parent;
    } else return;
    e.preventDefault?.();
    e.stopPropagation?.();
    if (go != null) T.focus(go);
  });
  // (focus comes in on the selected row, else the first)
  el.addEventListener('focusin', (e) => {
    for (const [id, R] of rows) if (R.label === e.target) cur = id;
  });
  build(nodes, el, 0, null);
  const first = selected != null && rows.has(selected) ? selected : nodes[0]?.id;
  if (first != null) {
    cur = first;
    rows.get(first).label.tabIndex = 0;
  }
  box?.append(el);
  return T;
}

/** ⊞ ⊟: unfold all, fold all (for a panel's header). */
export function treeTools(T) {
  const w = make('span', 'ftools');
  const b = (t, title, fn) => {
    const x = make('button', '', t);
    x.type = 'button';
    x.title = title;
    x.addEventListener('click', (e) => (e?.stopPropagation?.(), fn()));
    return x;
  };
  w.append(b('⊞', 'Unfold all', () => T.unfoldAll()), b('⊟', 'Fold all', () => T.foldAll()));
  return w;
}

/**
 * Each heading in the container folds what follows it (up to the next heading): a click on it;
 * remembered by its text under key. → the headings.
 */
export function foldHeadings(container, key, { heading = 'h4', folded = false } = {}) {
  if (!container) return [];
  injectCss();
  const kids = [...container.children];
  const heads = kids.filter((c) => c.matches?.(heading));
  for (const h of heads) {
    const id = (h.dataset.fold ?? h.textContent).trim();
    const body = [];
    for (let i = kids.indexOf(h) + 1; i < kids.length && !heads.includes(kids[i]); i++) body.push(kids[i]);
    if (!body.length) continue;
    h.classList.add('fhead');
    h.setAttribute('role', 'button');
    h.tabIndex = 0;
    h.title ||= 'Fold or unfold (Alt-click: every heading here)';
    const apply = (f) => {
      h.classList.toggle('folded', f);
      h.setAttribute('aria-expanded', String(!f));
      for (const b of body) b.classList.toggle('ffolded', f);
    };
    const now = () => foldOf(key, id) ?? folded;
    apply(now());
    const flip = (e) => {
      const f = !now();
      if (e?.altKey) {
        for (const o of heads) o._fold?.(f);
      } else {
        setFold(key, id, f);
        apply(f);
      }
    };
    h._fold = (f) => (setFold(key, id, f), apply(f));
    h.addEventListener('click', flip);
    h.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') (e.preventDefault?.(), flip(e));
      else if (e.key === 'ArrowLeft') h._fold(true);
      else if (e.key === 'ArrowRight') h._fold(false);
    });
  }
  return heads;
}

/** A lil-gui panel's folders (by their titles) kept open or closed as they were, under key. */
export function rememberFolders(gui, key) {
  if (!gui?.foldersRecursive) return;
  for (const f of gui.foldersRecursive()) {
    const id = f._title ?? f.$title?.textContent;
    if (!id) continue;
    const v = foldOf(key, id);
    if (v !== undefined) f.open(!v);
    f.onOpenClose?.((g) => g === f && setFold(key, id, !!g._closed));
  }
}

/** (tests) the remembered folds forgotten. */
export function _resetFoldsForTests() {
  mem = null;
}
