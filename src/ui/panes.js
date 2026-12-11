/**
 * Panes hidden and reinstated (PLAN3 FY): one rule for every module's docks (the world editor's
 * outliner and properties, the Terrain's panel, the film and movie panes, the Rig's, the Groups',
 * the Objects' and the Story's docks, the assistant).
 *
 *   registerPane(el, { module, id, label, side, onChange })   a pane: a ✕ in its header folds it
 *        to a slim tab at its edge (the tab brings it back); the view takes the freed space (the
 *        module's onChange moves its docks' edges; a flex pane just shrinks)
 *   setPane(module, id, hidden) · paneHidden(module, id) · panesOf(module) · hideAllPanes(module)
 *   (Tab: all of them away, and back as they were) · resetPanes(module) · onPanes(fn)
 *   paneKey(e, module)   Tab: hide all / restore (not while typing in a field; not with a modifier)
 *
 * The layout is remembered per module (localStorage fireSim.panes; without storage it works, unkept).
 * A pane registered for module '*' (the assistant) is listed in every module.
 *
 * The layout rule as numbers (docs/engine/editor-and-tools.md "The editor's layout"): dockBoxes()
 * lays out the bar, a left and a right dock (each open or folded to its tab), a bottom strip and the
 * view between them; MODULE_DOCKS has each module's docks (the Rig's own rule, rig/layout.js, is
 * this with its overlay and sculpt cases); the tests check them for overlaps at a laptop's and a
 * desktop's size.
 */

/* ---------------- the layout rule ---------------- */
/** A folded pane's tab: its width and its height (px). */
export const PANE_TAB = { w: 26, h: 120 };

/**
 * The boxes of a module's panels in a window of w × h: { bar, left, right, strip, view } (each
 * { x, y, w, h }; left / right null when there is no such dock, a tab when folded; strip null when none).
 *   o: { bar (px), gap, left (its width, or null), right, foldLeft, foldRight, strip (its height, or 0), flush (docks against the edges, no gaps: a flex layout) }
 */
export function dockBoxes(w, h, o = {}) {
  const g = o.flush ? 0 : o.gap ?? 8;
  const barH = o.bar ?? 70;
  const top = barH + g;
  const bar = { x: 0, y: 0, w, h: barH };
  const tabW = o.tab ?? PANE_TAB.w, tabH = o.tabH ?? PANE_TAB.h;
  const lw = o.left == null ? 0 : o.foldLeft ? tabW : o.left;
  const rw = o.right == null ? 0 : o.foldRight ? tabW : o.right;
  const left = o.left == null ? null : { x: g, y: top, w: lw, h: o.foldLeft ? Math.min(tabH, h - top - g) : h - top - g };
  const right = o.right == null ? null : { x: w - g - rw, y: top, w: rw, h: o.foldRight ? Math.min(tabH, h - top - g) : h - top - g };
  const sx = left ? left.x + left.w + g : g, ex = right ? right.x - g : w - g;
  const strip = o.strip ? { x: sx, y: h - g - o.strip, w: Math.max(0, ex - sx), h: o.strip } : null;
  const view = { x: sx, y: top, w: Math.max(0, ex - sx), h: Math.max(0, (strip ? strip.y : h) - top - g) };
  return { bar, left, right, strip, view };
}
/** Do two boxes overlap (touching edges do not)? */
export const boxesOverlap = (a, b) => !!a && !!b && a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

/**
 * Each module's docks (px; the CSS of each pane: src/style.css, rig/stage.js, groups/stage.js,
 * objects/stage.js, story/storyPage.js). A module's views: its docks at once.
 */
export const MODULE_DOCKS = {
  scene: {
    edit: { left: 240, right: 300 }, // #outliner, #props (Edit world)
    terrain: { left: 350 }, // #terrainMode
    film: { left: 290, right: 360 }, // #filmPane, #assistantPane (the movie's timeline: a bottom strip)
  },
  rig: { edit: { left: 240, right: 316 } },
  groups: { edit: { left: 240, right: 316 } },
  objects: { edit: { left: 240, right: 316 } },
  story: { board: { right: 320, flush: true } }, // .st-side beside the board (a flex row)
};

/* ---------------- the panes ---------------- */
const KEY = 'fireSim.panes';
const reg = new Map(); // module → Map(id → pane)
const subs = new Set();
const before = new Map(); // module → the folds before Hide all (Tab brings them back)
let stored = null;

function loadAll() {
  if (stored) return stored;
  try {
    stored = JSON.parse(globalThis.localStorage?.getItem(KEY) ?? '{}') ?? {};
  } catch {
    stored = {};
  }
  if (typeof stored !== 'object' || Array.isArray(stored)) stored = {};
  return stored;
}
function keep() {
  try {
    globalThis.localStorage?.setItem(KEY, JSON.stringify(stored ?? {}));
  } catch {
    /* (no storage: the layout is not kept) */
  }
}
const storeKey = (module) => (module === '*' ? 'all' : module);

const CSS = `
.pane{--paneTab:${PANE_TAB.w}px}
.paneCtl.paneCtl{position:absolute;top:4px;right:4px;z-index:6;width:20px;height:20px;padding:0!important;margin:0;border:0!important;border-radius:4px;background:transparent!important;color:inherit;opacity:.55;font:13px/20px system-ui,sans-serif;cursor:pointer;text-align:center;text-transform:none!important;letter-spacing:0!important}
.paneCtl.paneCtl:hover{opacity:1;background:rgba(255,255,255,.14)!important}
.pane:not(.paneFolded)>.paneCtl .paneLabel{display:none}
.pane.paneFolded{width:auto!important;min-width:0!important;max-width:none!important;height:auto!important;min-height:0!important;max-height:none!important;padding:0!important;background:none!important;border:0!important;box-shadow:none!important;overflow:visible!important;resize:none!important;flex:0 0 auto!important}
.pane[data-pane-side=left].paneFolded,.pane[data-pane-side=right].paneFolded{bottom:auto!important}
.pane.paneFolded>:not(.paneCtl){display:none!important}
.pane.paneFolded>.paneCtl.paneCtl{position:static;display:flex;align-items:center;gap:6px;width:var(--paneTab)!important;height:auto!important;min-height:${PANE_TAB.h}px;padding:8px 0!important;writing-mode:vertical-rl;background:rgba(22,24,28,.94)!important;color:#eceae6!important;border:1px solid rgba(255,255,255,.2)!important;border-radius:6px;box-shadow:0 2px 10px rgba(0,0,0,.35);opacity:.92;font:600 12px/1 system-ui,sans-serif;white-space:nowrap}
.pane.paneFolded>.paneCtl.paneCtl:hover{border-color:#ff9a4a!important;opacity:1}
.pane[data-pane-side=bottom].paneFolded>.paneCtl.paneCtl{writing-mode:horizontal-tb;min-height:0;width:auto!important;padding:5px 12px!important}
.paneCtl .paneIcon{font-size:13px}
`;
function injectCss() {
  const d = globalThis.document;
  if (!d?.head || d.getElementById?.('panes-css')) return;
  const s = d.createElement('style');
  s.id = 'panes-css';
  s.textContent = CSS;
  d.head.append(s);
}

const ARROW = { left: '»', right: '«', bottom: '▴', top: '▾' };

/**
 * A pane registered: its ✕ (folds it) and, folded, its tab (brings it back). Registering the same
 * module and id again (a stage mounted again) takes the new element. → the pane { el, set(hidden), hidden }.
 */
export function registerPane(el, { module = 'scene', id, label = id, side = 'left', onChange = null, title = null } = {}) {
  if (!el || !id) return null;
  injectCss();
  const mods = reg.get(module) ?? new Map();
  reg.set(module, mods);
  const old = mods.get(id);
  if (old && old.el !== el) old.dispose();
  el.classList.add('pane');
  el.dataset.pane = id;
  el.dataset.paneSide = side;
  const ctl = document.createElement('button');
  ctl.type = 'button';
  ctl.className = 'paneCtl';
  ctl.dataset.paneCtl = id;
  const P = {
    el,
    id,
    module,
    label,
    side,
    onChange,
    hidden: !!loadAll()[storeKey(module)]?.[id],
    set(h, { save = true, quiet = false } = {}) {
      h = !!h;
      const changed = h !== P.hidden;
      P.hidden = h;
      P.apply();
      if (save) {
        const st = loadAll();
        const k = storeKey(module);
        st[k] ??= {};
        if (h) st[k][id] = true;
        else delete st[k][id];
        keep();
      }
      if (changed && !quiet) notify(module, id, h);
    },
    apply() {
      el.classList.toggle('paneFolded', P.hidden);
      ctl.setAttribute('aria-expanded', String(!P.hidden));
      ctl.title = P.hidden ? `Show ${label}${title ? `: ${title}` : ''} (View menu; Tab shows every pane)` : `Hide ${label} (the view takes its room; View menu; Tab hides every pane)`;
      ctl.replaceChildren();
      if (P.hidden) {
        const i = document.createElement('span');
        i.className = 'paneIcon';
        i.textContent = ARROW[side] ?? '»';
        const t = document.createElement('span');
        t.className = 'paneLabel';
        t.textContent = label;
        ctl.append(i, t);
      } else ctl.textContent = '✕';
      if (ctl.parentNode !== el) el.append(ctl);
      try {
        onChange?.(P.hidden);
      } catch (e) {
        console.error('panes: onChange', e);
      }
    },
    dispose() {
      obs?.disconnect();
      ctl.remove();
      el.classList.remove('pane', 'paneFolded');
      if (mods.get(id) === P) mods.delete(id);
    },
  };
  ctl.addEventListener('click', (e) => {
    e?.stopPropagation?.();
    P.set(!P.hidden);
  });
  // (a panel that redraws itself, replaceChildren: its ✕ put back)
  let obs = null;
  if (typeof MutationObserver === 'function') {
    obs = new MutationObserver(() => {
      if (ctl.parentNode !== el) el.append(ctl);
    });
    obs.observe(el, { childList: true });
  }
  mods.set(id, P);
  P.apply();
  return P;
}

function notify(module, id, hidden) {
  for (const f of subs) {
    try {
      f({ module, id, hidden });
    } catch (e) {
      console.error('panes: listener', e);
    }
  }
}
/** A listener on every pane shown or hidden ({ module, id, hidden }). → unsubscribe. */
export function onPanes(fn) {
  subs.add(fn);
  return () => subs.delete(fn);
}

/** The panes of a module (and the ones of every module, '*'): [{ id, label, side, hidden, module, shown (on the screen now: its owner shows it) }]. */
export function panesOf(module) {
  const out = [];
  for (const m of [module, '*']) for (const P of reg.get(m)?.values() ?? []) out.push({ id: P.id, label: P.label, side: P.side, hidden: P.hidden, module: m, shown: !P.el.hidden });
  return out;
}
const paneOf = (module, id) => reg.get(module)?.get(id) ?? reg.get('*')?.get(id) ?? null;
/** Show (false) or hide (true) a pane. → whether there is such a pane. */
export function setPane(module, id, hidden) {
  const P = paneOf(module, id);
  if (!P) return false;
  P.set(hidden);
  return true;
}
export const paneHidden = (module, id) => !!paneOf(module, id)?.hidden;

/** Every pane of the module hidden; again (all hidden): back as they were. hide forces one or the other. → hidden now. */
export function hideAllPanes(module, hide) {
  const L = [...(reg.get(module)?.values() ?? []), ...(reg.get('*')?.values() ?? [])];
  if (!L.length) return false;
  const all = L.every((P) => P.hidden);
  hide ??= !all;
  if (hide) {
    if (!all) before.set(module, new Map(L.map((P) => [P, P.hidden])));
    for (const P of L) P.set(true);
  } else {
    // (the ones open before Hide all come back; none known: all of them)
    const B = before.get(module);
    const back = B && L.some((P) => B.get(P) === false);
    for (const P of L) P.set(back ? B.get(P) !== false : false);
    before.delete(module);
  }
  return hide;
}
/** The module's layout as it was at first: every pane shown. */
export function resetPanes(module) {
  for (const P of [...(reg.get(module)?.values() ?? []), ...(reg.get('*')?.values() ?? [])]) P.set(false);
  before.delete(module);
}

/** Is the key typed into a field (Tab there moves on to the next field)? */
export function typing(t) {
  if (!t) return false;
  const tag = t.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || !!t.isContentEditable;
}
/**
 * Tab: every pane of the module away, Tab again: back (not with Shift, Ctrl, Alt or Meta; not while
 * typing in a field). Only when the module has a pane on the screen or folded. → handled.
 */
export function paneKey(e, module) {
  if ((e.code ?? e.key) !== 'Tab' && e.key !== 'Tab') return false;
  if (e.shiftKey || e.ctrlKey || e.altKey || e.metaKey || typing(e.target)) return false;
  const L = panesOf(module).filter((p) => p.shown);
  if (!L.length) return false;
  e.preventDefault?.();
  hideAllPanes(module);
  return true;
}

/** (tests) the registry and the kept layout forgotten. */
export function _resetPanesForTests() {
  for (const m of reg.values()) for (const P of [...m.values()]) P.dispose();
  reg.clear();
  before.clear();
  stored = null;
}
