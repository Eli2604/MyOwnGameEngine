/**
 * Panes hidden and reinstated (PLAN3 FY), resized and moved (PLAN3 GA): one rule for every module's
 * docks (the world editor's outliner and properties, the Terrain's panel, the film and movie panes,
 * the Rig's, the Groups', the Objects' and the Story's docks, the assistant).
 *
 *   registerPane(el, { module, id, label, side, onChange, sides, flow, size })   a pane: a ✕ in its
 *        header folds it to a slim tab at its edge (the tab brings it back); the view takes the freed
 *        space (the module's onChange moves its docks' edges; a flex pane just shrinks)
 *   setPane(module, id, hidden) · paneHidden(module, id) · panesOf(module) · hideAllPanes(module)
 *   (Tab: all of them away, and back as they were) · resetPanes(module) · onPanes(fn)
 *   paneKey(e, module)   Tab: hide all / restore (not while typing in a field; not with a modifier)
 *
 * Resized (GA): the inner edge of a docked pane (the gap beside it) is dragged; double-click it: its
 * size as it was. Kept between PANE_SIZE's min and max, and the view never under VIEW_MIN (fitDocks).
 *   resizePane(module, id, size | null)
 * Moved (GA): the ⠿ in a pane's header (or its heading) dragged to another edge (left, right, the
 * bottom) or anywhere else (it floats); drop zones shown while dragging; dropped on another pane:
 * the two tab together. Two panes on one edge stack (each a share of it). A click on the ⠿: the same
 * as a menu (dock left, right, bottom, float, tab with …, reset).
 *   movePane(module, id, { side, with, float }) · paneState(module, id) · layoutPanes()
 * A module whose panes are where they were and as wide is left to its CSS; one changed: its panes
 * on the changed edges are placed by paneLayout (inline styles) and the host's --dockL / --dockR /
 * --dockB follow (the stages' strips and read-outs use them; the view is framed between the docks
 * measured: render/stageControls.js frameBetweenDocks).
 *
 * The layout is remembered per module (localStorage fireSim.panes: the folds; fireSim.paneLayout: the
 * places and sizes; without storage it works, unkept). A pane registered for module '*' (the
 * assistant) is listed in every module.
 *
 * The layout rule as numbers (docs/engine/editor-and-tools.md "The editor's layout"): dockBoxes()
 * lays out the bar, a left and a right dock (each open or folded to its tab), a bottom strip and the
 * view between them; MODULE_DOCKS has each module's docks (the Rig's own rule, rig/layout.js, is
 * this with its overlay and sculpt cases); the tests check them for overlaps at a laptop's and a
 * desktop's size, the docks at their default, smallest and largest.
 */
import { openContextMenu } from './contextMenu.js';

/* ---------------- the layout rule ---------------- */
/** A folded pane's tab: its width and its height (px). */
export const PANE_TAB = { w: 26, h: 120 };
/** A pane's sizes (px; bottomMax: of the window's height) and the view's least room (PLAN3 GA). */
export const PANE_SIZE = { min: 180, max: 640, bottomMin: 110, bottomMax: 0.5, floatMin: 200 };
export const VIEW_MIN = { w: 360, h: 220 };

/**
 * The docks' sizes kept in their bounds: a side dock's width between PANE_SIZE.min and .max, the
 * bottom's height between .bottomMin and .bottomMax, and both side docks shrunk (in proportion, not
 * under their minimum) so that the view keeps VIEW_MIN. → { left, right, bottom } (0 / null kept).
 */
export function fitDocks(w, h, { left = 0, right = 0, bottom = 0, bar = 70, gap = 8 } = {}) {
  const cl = (v) => (v ? Math.min(PANE_SIZE.max, Math.max(PANE_SIZE.min, v)) : v);
  let L = cl(left), R = cl(right);
  const room = w - VIEW_MIN.w - 2 * gap - (L ? gap : 0) - (R ? gap : 0);
  const sum = (L || 0) + (R || 0);
  if (sum > room && sum > 0) {
    const k = Math.max(0, room) / sum;
    if (L) L = Math.max(PANE_SIZE.min, Math.floor(L * k));
    if (R) R = Math.max(PANE_SIZE.min, Math.floor(R * k));
  }
  let B = bottom;
  if (B) {
    const maxB = Math.max(PANE_SIZE.bottomMin, Math.min(h * PANE_SIZE.bottomMax, h - bar - 3 * gap - VIEW_MIN.h));
    B = Math.max(PANE_SIZE.bottomMin, Math.min(B, maxB));
  }
  return { left: L, right: R, bottom: B };
}

/**
 * The boxes of a module's panels in a window of w × h: { bar, left, right, strip, view } (each
 * { x, y, w, h }; left / right null when there is no such dock, a tab when folded; strip null when none).
 *   o: { bar (px), gap, left (its width, or null), right, foldLeft, foldRight, strip (its height, or 0), flush (docks against the edges, no gaps: a flex layout), fit (the sizes kept in bounds: fitDocks) }
 */
export function dockBoxes(w, h, o = {}) {
  const g = o.flush ? 0 : o.gap ?? 8;
  const barH = o.bar ?? 70;
  if (o.fit) {
    const F = fitDocks(w, h, { left: o.left ?? 0, right: o.right ?? 0, bottom: o.strip ?? 0, bar: barH, gap: g });
    o = { ...o, left: o.left == null ? null : F.left, right: o.right == null ? null : F.right, strip: o.strip ? F.bottom : 0 };
  }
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
 * Where each pane goes (PLAN3 GA), in a window of w × h. panes: [{ id, side ('left' | 'right' |
 * 'bottom' | 'float'), size (width; a bottom pane's height), folded, group (panes tabbed together),
 * active (the group's one shown), order, float ({ x, y, w, h }) }]. Panes on one edge stack, each a
 * share of it (a folded one: its tab); a tab group is one place, its active pane shown, the others
 * away. → { boxes: { id: { x, y, w, h, side, folded, away, tabs (the group's ids) } }, dock: { left,
 * right, bottom } (the docks' sizes, 0: none), view }.
 */
export function paneLayout(w, h, panes, { bar = 70, gap = 8, tab = PANE_TAB.w, tabH = PANE_TAB.h, bottomTabH = 28, bottomTabW = 150 } = {}) {
  const g = gap;
  const slots = (side) => {
    const L = panes.filter((p) => p.side === side).sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
    const out = [], byG = new Map();
    for (const p of L) {
      if (p.folded) {
        out.push({ folded: true, members: [p] });
        continue;
      }
      if (p.group && byG.has(p.group)) {
        byG.get(p.group).members.push(p);
        continue;
      }
      const s = { folded: false, members: [p] };
      if (p.group) byG.set(p.group, s);
      out.push(s);
    }
    for (const s of out) s.vis = s.members.find((m) => m.active) ?? s.members[0];
    return out;
  };
  const S = { left: slots('left'), right: slots('right'), bottom: slots('bottom') };
  const want = (L) => Math.max(0, ...L.filter((s) => !s.folded).map((s) => s.vis.size ?? 0));
  const F = fitDocks(w, h, { left: want(S.left), right: want(S.right), bottom: want(S.bottom), bar, gap: g });
  const sideW = (L, f) => (!L.length ? 0 : L.some((s) => !s.folded) ? f : tab);
  const dock = { left: sideW(S.left, F.left), right: sideW(S.right, F.right), bottom: !S.bottom.length ? 0 : S.bottom.some((s) => !s.folded) ? F.bottom : bottomTabH };
  const boxes = {};
  const put = (s, b) => {
    const tabs = s.members.length > 1 ? s.members.map((m) => m.id) : null;
    for (const m of s.members) boxes[m.id] = { ...b, side: m.side, folded: !!m.folded, away: m !== s.vis, tabs };
  };
  const top = bar + g, avail = h - top - g;
  for (const side of ['left', 'right']) {
    const L = S[side];
    if (!L.length) continue;
    const dw = dock[side];
    const nF = L.filter((s) => s.folded).length, nO = L.length - nF;
    const tabHh = Math.min(tabH, avail);
    const oh = nO ? Math.max(40, (avail - nF * (tabHh + g) - (nO - 1) * g) / nO) : 0;
    let y = top;
    for (const s of L) {
      const bw = s.folded ? tab : dw;
      const bh = s.folded ? tabHh : oh;
      put(s, { x: side === 'left' ? g : w - g - bw, y, w: bw, h: bh });
      y += bh + g;
    }
  }
  const sx = dock.left ? g + dock.left + g : g, ex = dock.right ? w - g - dock.right - g : w - g;
  if (S.bottom.length) {
    const L = S.bottom;
    const nF = L.filter((s) => s.folded).length, nO = L.length - nF;
    const room = Math.max(0, ex - sx);
    const ow = nO ? Math.max(80, (room - nF * (bottomTabW + g) - (nO - 1) * g) / nO) : 0;
    let x = sx;
    for (const s of L) {
      const bw = s.folded ? bottomTabW : ow;
      const bh = s.folded ? bottomTabH : dock.bottom;
      put(s, { x, y: h - g - bh, w: bw, h: bh });
      x += bw + g;
    }
  }
  for (const p of panes.filter((q) => q.side === 'float')) {
    const f = p.float ?? {};
    const fw = Math.min(w - 2 * g, Math.max(PANE_SIZE.floatMin, f.w ?? p.size ?? 320));
    const fh = Math.min(h - top - g, Math.max(120, f.h ?? Math.round((h - top) * 0.6)));
    // (all of it in the window: let go near an edge, it comes in)
    const x = Math.max(0, Math.min(f.x ?? (w - fw) / 2, w - fw));
    const y = Math.max(top, Math.min(f.y ?? top + 40, h - g - fh));
    boxes[p.id] = p.folded ? { x, y, w: tab, h: tabH, side: 'float', folded: true, away: false, tabs: null } : { x, y, w: fw, h: fh, side: 'float', folded: false, away: false, tabs: null };
  }
  const by = dock.bottom ? h - g - dock.bottom : h;
  const view = { x: sx, y: top, w: Math.max(0, ex - sx), h: Math.max(0, by - top - g) };
  return { boxes, dock, view };
}

/**
 * Each module's docks (px; the CSS of each pane: src/style.css, rig/stage.js, editor/groups/stage.js,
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
/** A pane's size before it is measured (px). */
const SIDE_SIZE = { left: 260, right: 300, bottom: 220, float: 320 };

/* ---------------- the panes ---------------- */
const KEY = 'fireSim.panes';
const LKEY = 'fireSim.paneLayout';
const reg = new Map(); // module → Map(id → pane)
const subs = new Set();
const before = new Map(); // module → the folds before Hide all (Tab brings them back)
let stored = null;
let placed = null; // { module: { id: { side, size, group, active, order, float } } }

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
function loadPlaced() {
  if (placed) return placed;
  try {
    placed = JSON.parse(globalThis.localStorage?.getItem(LKEY) ?? '{}') ?? {};
  } catch {
    placed = {};
  }
  if (typeof placed !== 'object' || Array.isArray(placed)) placed = {};
  return placed;
}
function keepPlaced() {
  try {
    globalThis.localStorage?.setItem(LKEY, JSON.stringify(placed ?? {}));
  } catch {
    /* (no storage) */
  }
}
const storeKey = (module) => (module === '*' ? 'all' : module);
const stOf = (P) => loadPlaced()[storeKey(P.module)]?.[P.id] ?? null;
function setSt(P, patch) {
  const L = loadPlaced();
  const k = storeKey(P.module);
  const s = { ...(L[k]?.[P.id] ?? {}), ...patch };
  for (const [a, v] of Object.entries(s)) if (v == null || v === false) delete s[a];
  if (s.side === P.side0) delete s.side;
  L[k] ??= {};
  if (Object.keys(s).length) L[k][P.id] = s;
  else delete L[k][P.id];
  if (!Object.keys(L[k]).length) delete L[k];
  keepPlaced();
}
const sideOf = (P) => stOf(P)?.side ?? P.side0;

const CSS = `
.pane{--paneTab:${PANE_TAB.w}px}
.paneCtl.paneCtl{position:absolute;top:4px;right:4px;z-index:6;width:20px;height:20px;padding:0!important;margin:0;border:0!important;border-radius:4px;background:transparent!important;color:inherit;opacity:.55;font:13px/20px system-ui,sans-serif;cursor:pointer;text-align:center;text-transform:none!important;letter-spacing:0!important}
.paneCtl.paneCtl:hover{opacity:1;background:rgba(255,255,255,.14)!important}
.paneGrip.paneGrip{position:absolute;top:4px;right:26px;z-index:6;width:18px;height:20px;padding:0!important;margin:0;border:0!important;border-radius:4px;background:transparent!important;color:inherit;opacity:.45;font:13px/20px system-ui,sans-serif;cursor:grab;text-align:center;text-transform:none!important;letter-spacing:0!important;touch-action:none}
.paneGrip.paneGrip:hover{opacity:1;background:rgba(255,255,255,.14)!important}
.pane>h3:first-of-type,.pane>.head:first-of-type{padding-right:46px!important}
.pane:not(.paneFolded)>.paneCtl .paneLabel{display:none}
.pane.paneFolded{width:auto!important;min-width:0!important;max-width:none!important;height:auto!important;min-height:0!important;max-height:none!important;padding:0!important;background:none!important;border:0!important;box-shadow:none!important;overflow:visible!important;resize:none!important;flex:0 0 auto!important}
.pane[data-pane-side=left].paneFolded,.pane[data-pane-side=right].paneFolded,.pane[data-pane-side=float].paneFolded{bottom:auto!important}
.pane.paneFolded>:not(.paneCtl){display:none!important}
.pane.paneAway{display:none!important}
.pane.paneFloat:not(.paneFolded){box-shadow:0 10px 34px rgba(0,0,0,.5)!important;border:1px solid rgba(255,255,255,.16)!important;border-radius:8px}
.pane.paneTabbed:not(.paneFolded){padding-top:30px!important}
.pane>.paneTabs{position:absolute;top:3px;left:4px;right:48px;z-index:6;display:flex;gap:2px;overflow:hidden}
.pane>.paneTabs>button{flex:0 1 auto;min-width:0;padding:3px 9px!important;margin:0;border:0!important;border-radius:5px 5px 0 0;background:rgba(255,255,255,.06)!important;color:inherit;opacity:.7;font:600 11.5px/1.3 system-ui,sans-serif!important;text-transform:none!important;letter-spacing:0!important;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;cursor:pointer;width:auto!important}
.pane>.paneTabs>button.on{opacity:1;background:rgba(255,154,74,.28)!important;box-shadow:inset 0 -2px 0 #ff9a4a}
.pane.paneFolded>.paneCtl.paneCtl{position:static;display:flex;align-items:center;gap:6px;width:var(--paneTab)!important;height:auto!important;min-height:${PANE_TAB.h}px;padding:8px 0!important;writing-mode:vertical-rl;background:rgba(22,24,28,.94)!important;color:#eceae6!important;border:1px solid rgba(255,255,255,.2)!important;border-radius:6px;box-shadow:0 2px 10px rgba(0,0,0,.35);opacity:.92;font:600 12px/1 system-ui,sans-serif;white-space:nowrap}
.pane.paneFolded>.paneCtl.paneCtl:hover{border-color:#ff9a4a!important;opacity:1}
.pane[data-pane-side=bottom].paneFolded>.paneCtl.paneCtl{writing-mode:horizontal-tb;min-height:0;width:auto!important;padding:5px 12px!important}
.paneCtl .paneIcon{font-size:13px}
.paneEdgeHint{position:fixed;z-index:60;background:#ff9a4a;opacity:.75;pointer-events:none;border-radius:2px}
.paneDrop{position:fixed;inset:0;z-index:70;pointer-events:none}
.paneDrop .paneZone{position:fixed;box-sizing:border-box;border:2px dashed rgba(255,154,74,.55);background:rgba(255,154,74,.07);border-radius:8px;color:#ffd2ad;font:600 12px/1.2 system-ui,sans-serif;display:flex;align-items:center;justify-content:center;text-align:center;padding:4px}
.paneDrop .paneZone.on{border-style:solid;border-color:#ff9a4a;background:rgba(255,154,74,.28);color:#fff}
.paneDrop .paneGhost{position:fixed;box-sizing:border-box;border:2px solid #ff9a4a;background:rgba(255,154,74,.12);border-radius:8px;color:#fff;font:600 12px system-ui,sans-serif;padding:6px 8px}
body.paneDragging,body.paneDragging *{cursor:grabbing!important;user-select:none!important}
body.paneSizing,body.paneSizing *{user-select:none!important}
`;
function injectCss() {
  const d = globalThis.document;
  if (!d?.head || d.getElementById?.('panes-css')) return;
  const s = d.createElement('style');
  s.id = 'panes-css';
  s.textContent = CSS;
  d.head.append(s);
}

const ARROW = { left: '»', right: '«', bottom: '▴', top: '▾', float: '◱' };
const SIDES = ['left', 'right', 'bottom', 'float'];

/**
 * A pane registered: its ✕ (folds it), its ⠿ (moves it) and, folded, its tab (brings it back).
 * Registering the same module and id again (a stage mounted again) takes the new element.
 *   sides: where it may go (default every edge and floating); flow: a flex child (the Story's side
 *   panel: placed by its order and width, not fixed); size: its width (a bottom pane: its height)
 *   when not measured yet.
 * → the pane { el, set(hidden), hidden }.
 */
export function registerPane(el, { module = 'scene', id, label = id, side = 'left', onChange = null, title = null, sides = SIDES, flow = false, size = null } = {}) {
  if (!el || !id) return null;
  injectCss();
  listenOnce();
  const mods = reg.get(module) ?? new Map();
  reg.set(module, mods);
  const old = mods.get(id);
  if (old && old.el !== el) old.dispose();
  el.classList.add('pane');
  el.dataset.pane = id;
  const ctl = document.createElement('button');
  ctl.type = 'button';
  ctl.className = 'paneCtl';
  ctl.dataset.paneCtl = id;
  const grip = document.createElement('button');
  grip.type = 'button';
  grip.className = 'paneGrip';
  grip.dataset.paneGrip = id;
  grip.textContent = '⠿';
  grip.title = `Move ${label}: drag to another edge, onto another pane (tabs) or anywhere (it floats); click for the menu`;
  const P = {
    el,
    id,
    module,
    label,
    side0: side,
    get side() {
      return sideOf(P);
    },
    sides: sides.includes(side) ? sides : [side, ...sides],
    flow,
    size0: size,
    measured: null,
    onChange,
    ctl,
    grip,
    tabs: null,
    styled: new Set(),
    hidden: !!loadAll()[storeKey(module)]?.[id],
    set(h, { save = true, quiet = false } = {}) {
      h = !!h;
      const changed = h !== P.hidden;
      P.hidden = h;
      // (placed first: the owner told after, its view framed in the room as it is now)
      el.classList.toggle('paneFolded', h);
      if (changed && placedAny()) layoutPanes();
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
      el.dataset.paneSide = P.side;
      ctl.setAttribute('aria-expanded', String(!P.hidden));
      ctl.title = P.hidden ? `Show ${label}${title ? `: ${title}` : ''} (View menu; Tab shows every pane)` : `Hide ${label} (the view takes its room; View menu; Tab hides every pane)`;
      ctl.replaceChildren();
      if (P.hidden) {
        const i = document.createElement('span');
        i.className = 'paneIcon';
        i.textContent = ARROW[P.side] ?? '»';
        const t = document.createElement('span');
        t.className = 'paneLabel';
        t.textContent = label;
        ctl.append(i, t);
      } else ctl.textContent = '✕';
      putBack();
      try {
        onChange?.(P.hidden);
      } catch (e) {
        console.error('panes: onChange', e);
      }
    },
    dispose() {
      obs?.disconnect();
      ctl.remove();
      grip.remove();
      P.tabs?.remove();
      clearGeom(P);
      el.classList.remove('pane', 'paneFolded', 'paneFloat', 'paneAway', 'paneTabbed');
      if (mods.get(id) === P) mods.delete(id);
    },
  };
  const putBack = () => {
    if (ctl.parentNode !== el) el.append(ctl);
    if (grip.parentNode !== el) el.append(grip);
    if (P.tabs && P.tabs.parentNode !== el) el.append(P.tabs);
  };
  ctl.addEventListener('click', (e) => {
    e?.stopPropagation?.();
    // (a folded tab dragged to another edge: moved, not unfolded)
    if (P.dragged) return void (P.dragged = false);
    P.set(!P.hidden);
  });
  // (folded, the tab is all there is of it: dragged, it moves the pane as the ⠿ does)
  ctl.addEventListener('pointerdown', (e) => {
    if (P.hidden) startMove(P, e, true);
  });
  grip.addEventListener('pointerdown', (e) => startMove(P, e, true));
  grip.addEventListener('click', (e) => {
    e?.stopPropagation?.();
    if (P.dragged) return void (P.dragged = false);
    const r = grip.getBoundingClientRect?.() ?? { left: 0, bottom: 0 };
    paneMenu(P, r.left, r.bottom + 2);
  });
  // (the pane's heading: dragged, it moves the pane too)
  el.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || P.hidden) return;
    const t = e.target;
    const head = t?.closest?.('h3,h4,.head,.title,.st-head');
    if (!head || head.closest?.('.pane') !== el || t.closest?.('button:not(.title),input,select,textarea,a')) return;
    const r = el.getBoundingClientRect?.(), hr = head.getBoundingClientRect?.();
    if (!r || !hr || hr.top - r.top > 48) return;
    startMove(P, e, false);
  });
  // (a panel that redraws itself, replaceChildren: its ✕ and ⠿ put back; shown or hidden: laid out again)
  let obs = null;
  if (typeof MutationObserver === 'function') {
    obs = new MutationObserver((recs) => {
      putBack();
      if (recs.some((r) => r.type === 'attributes') && placedAny()) layoutSoon();
    });
    obs.observe(el, { childList: true, attributes: true, attributeFilter: ['hidden'] });
  }
  mods.set(id, P);
  P.apply();
  if (placedAny()) layoutPanes();
  return P;
}

function notify(module, id, hidden, extra = {}) {
  for (const f of subs) {
    try {
      f({ module, id, hidden, ...extra });
    } catch (e) {
      console.error('panes: listener', e);
    }
  }
}
/** A listener on every pane shown or hidden ({ module, id, hidden }), moved or resized ({ …, layout: true }). → unsubscribe. */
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
/** The module's layout as it was at first: every pane shown, where it was and as wide. */
export function resetPanes(module) {
  const L = loadPlaced();
  const had = !!(L[storeKey(module)] || L.all);
  delete L[storeKey(module)];
  delete L.all;
  keepPlaced();
  for (const P of [...(reg.get(module)?.values() ?? []), ...(reg.get('*')?.values() ?? [])]) P.set(false);
  before.delete(module);
  if (had) changed(module);
}

/* ---------------- sizes and places (PLAN3 GA) ---------------- */
/** A pane's place and size as kept: { side, size, group, active, order, float } (null: as it was). */
export function paneState(module, id) {
  const P = paneOf(module, id);
  return P ? { side: P.side, ...(stOf(P) ?? {}) } : null;
}
/** A pane resized (px: its width; a bottom pane's height; a floating one's width); null: its size as it was. → whether there is such a pane. */
export function resizePane(module, id, size) {
  const P = paneOf(module, id);
  if (!P) return false;
  if (P.side === 'float' && size != null) setSt(P, { float: { ...(stOf(P)?.float ?? {}), w: Math.round(size) } });
  else setSt(P, { size: size == null ? null : Math.round(size) });
  changed(P.module);
  return true;
}
let orderN = 1;
/**
 * A pane moved: { side } to an edge ('left', 'right', 'bottom') or 'float' (with float: { x, y, w,
 * h }); { with: id } tabbed together with another pane (on its edge). → whether it moved.
 */
export function movePane(module, id, { side, with: other, float } = {}) {
  const P = paneOf(module, id);
  if (!P) return false;
  const order = Date.now() / 1e3 + orderN++ * 1e-3;
  if (other) {
    const Q = paneOf(module, other);
    if (!Q || Q === P || !P.sides.includes(Q.side) || Q.side === 'float') return false;
    const g = stOf(Q)?.group ?? `g-${Q.id}`;
    // (the group's others not active; the one dropped shown)
    for (const M of allPanes(P.module)) if (M !== P && stOf(M)?.group === g) setSt(M, { active: null });
    setSt(Q, { group: g, active: null, side: Q.side });
    setSt(P, { side: Q.side, group: g, active: true, order: stOf(Q)?.order ?? null, float: null });
  } else {
    if (!SIDES.includes(side) || !P.sides.includes(side)) return false;
    // (out of a group: the group's last one is no group)
    const g = stOf(P)?.group;
    // (its size was a height at the bottom, a width at a side: not carried from one to the other)
    const was = sideOf(P);
    const keepSize = (was === 'bottom') === (side === 'bottom') && was !== 'float' && side !== 'float';
    setSt(P, { side, group: null, active: null, order, ...(keepSize ? {} : { size: null }), float: side === 'float' ? { ...(stOf(P)?.float ?? {}), ...(float ?? {}) } : null });
    if (side === 'float' && !float && !stOf(P)?.float?.w) {
      const r = P.el.getBoundingClientRect?.();
      if (r?.width) setSt(P, { float: { x: Math.round(r.left + 40), y: Math.round(r.top + 30), w: Math.round(r.width), h: Math.round(Math.min(r.height, (globalThis.innerHeight ?? 768) * 0.7)) } });
    }
    if (g) {
      const rest = allPanes(P.module).filter((M) => stOf(M)?.group === g);
      if (rest.length === 1) setSt(rest[0], { group: null, active: null });
      else if (rest.length && !rest.some((M) => stOf(M)?.active)) setSt(rest[0], { active: true });
    }
  }
  changed(P.module);
  return true;
}
/** A tab group's pane shown (its tab clicked). */
export function showTab(module, id) {
  const P = paneOf(module, id);
  const g = P && stOf(P)?.group;
  if (!g) return false;
  for (const M of allPanes(P.module)) if (stOf(M)?.group === g) setSt(M, { active: M === P ? true : null });
  changed(P.module);
  return true;
}
const allPanes = (module) => [...(reg.get(module)?.values() ?? []), ...(module === '*' ? [] : reg.get('*')?.values() ?? [])];
const placedAny = () => Object.keys(loadPlaced()).length > 0 || [...reg.values()].some((m) => [...m.values()].some((P) => P.styled.size));

/** On the screen now (its owner shows it: no hidden pane or parent). */
function shownNow(P) {
  if (P.el.hidden || !P.el.isConnected) return false;
  if (typeof P.el.getClientRects !== 'function') return true;
  // (a tab group's pane away: shown when its parent is)
  if (P.el.classList.contains('paneAway')) {
    const p = P.el.parentNode;
    return !p || p === document.body || p.getClientRects?.().length > 0;
  }
  return P.el.getClientRects().length > 0;
}
function barHeight() {
  try {
    const v = parseFloat(globalThis.getComputedStyle?.(document.documentElement)?.getPropertyValue('--bar-h'));
    if (v > 0) return v;
  } catch {
    /* (no style) */
  }
  return 70;
}
function defSize(P, side) {
  const s = stOf(P);
  if (s?.size) return s.size;
  if (side === 'float') return s?.float?.w ?? P.measured?.w ?? P.size0 ?? SIDE_SIZE.float;
  if (P.size0 && (side === 'bottom') === (P.side0 === 'bottom')) return P.size0;
  if (P.measured && (side === 'bottom') === (P.measured.side === 'bottom')) return side === 'bottom' ? P.measured.h : P.measured.w;
  return P.size0 ?? SIDE_SIZE[side];
}
const setS = (P, k, v) => {
  const S = P.el.style;
  if (S.setProperty) S.setProperty(k, v, 'important');
  else S[k] = v;
  P.styled.add(k);
};
function clearGeom(P) {
  const S = P.el.style;
  for (const k of P.styled) {
    if (S.removeProperty) S.removeProperty(k);
    else delete S[k];
  }
  P.styled.clear();
  P.el.classList.remove('paneFloat', 'paneAway', 'paneTabbed');
  if (P.tabs) {
    P.tabs.remove();
    P.tabs = null;
  }
}
/** A pane put at its box (inline styles; its folded tab: only where). */
function placeGeom(P, b, W) {
  clearGeom(P);
  P.el.classList.toggle('paneFloat', b.side === 'float');
  P.el.classList.toggle('paneAway', !!b.away);
  if (P.flow && b.side !== 'float') {
    // (a flex child: its side by its order, its width; the row lays it out)
    setS(P, 'order', b.side === 'left' ? '-1' : '0');
    if (!P.hidden) {
      setS(P, 'width', `${b.w}px`);
      setS(P, 'flex', `0 0 ${b.w}px`);
      if (b.side === 'left') (setS(P, 'border-left', '0'), setS(P, 'border-right', '1px solid #2a2e35'));
    }
  } else {
    setS(P, 'position', 'fixed');
    setS(P, 'transform', 'none');
    setS(P, 'box-sizing', 'border-box');
    setS(P, 'left', `${Math.round(b.x)}px`);
    setS(P, 'top', `${Math.round(b.y)}px`);
    setS(P, 'right', 'auto');
    setS(P, 'bottom', 'auto');
    if (b.side === 'float') setS(P, 'z-index', '40');
    if (!P.hidden) {
      setS(P, 'width', `${Math.round(b.w)}px`);
      setS(P, 'max-width', `${Math.round(Math.min(b.w, W))}px`);
      setS(P, 'min-width', '0');
      setS(P, 'height', `${Math.round(b.h)}px`);
      setS(P, 'max-height', `${Math.round(b.h)}px`);
    }
  }
  // a tab group: its tabs along the top
  if (b.tabs && !b.away && !P.hidden) {
    P.el.classList.add('paneTabbed');
    const T = document.createElement('div');
    T.className = 'paneTabs';
    T.setAttribute('role', 'tablist');
    for (const id of b.tabs) {
      const Q = paneOf(P.module, id) ?? reg.get('*')?.get(id);
      const t = document.createElement('button');
      t.type = 'button';
      t.setAttribute('role', 'tab');
      t.dataset.paneTab = id;
      t.textContent = Q?.label ?? id;
      t.classList.toggle('on', id === P.id);
      t.setAttribute('aria-selected', String(id === P.id));
      t.addEventListener('click', (e) => (e?.stopPropagation?.(), showTab(Q?.module ?? P.module, id)));
      T.append(t);
    }
    P.tabs = T;
    P.el.append(T);
  }
}
/** The module on the screen now: the first (not '*') with a pane shown. */
function currentModule() {
  const k = globalThis.document?.body?.dataset?.module;
  if (k && reg.has(k)) return k;
  for (const [m, M] of reg) if (m !== '*' && [...M.values()].some(shownNow)) return m;
  return null;
}
/** The element the module's docks' edges go on (--dockL / --dockR / --dockB): its panes' parent. */
function hostOf(Ps) {
  const P = Ps.find((q) => q.module !== '*') ?? Ps[0];
  return P?.el.parentNode ?? null;
}
const DOCK_VARS = { left: '--dockL', right: '--dockR', bottom: '--dockB' };

/**
 * Every module's panes placed again (a pane moved or resized, the window resized, a pane shown or a
 * module changed): the panes on a changed edge by paneLayout, the others left to their CSS.
 */
export function layoutPanes() {
  if (!globalThis.document) return;
  const W = globalThis.innerWidth || 1366, H = globalThis.innerHeight || 768;
  const bar = barHeight();
  const cur = currentModule();
  for (const m of reg.keys()) if (m !== '*') layoutModule(m, m === cur, W, H, bar);
  if (!cur) layoutModule('*', true, W, H, bar);
}
function layoutModule(m, withAll, W, H, bar) {
  const own = [...(reg.get(m)?.values() ?? [])];
  const Ps = [...own, ...(withAll && m !== '*' ? reg.get('*')?.values() ?? [] : [])].filter(shownNow);
  // (measured as the CSS has it, before it is placed: its size as it was)
  for (const P of Ps)
    if (!P.styled.size && !P.hidden) {
      const r = P.el.getBoundingClientRect?.();
      if (r?.width > 40 && r.width < W * 0.8 && r.height > 20) P.measured = { w: Math.round(r.width), h: Math.round(r.height), side: P.side0 };
    }
  const managed = new Set();
  for (const P of Ps) {
    const s = stOf(P);
    if (!s) continue;
    managed.add(sideOf(P));
    managed.add(P.side0);
  }
  const items = Ps.map((P) => {
    const s = stOf(P) ?? {};
    const side = sideOf(P);
    return { id: P.id, P, side, size: defSize(P, side), folded: P.hidden, group: s.group ?? null, active: !!s.active, order: s.order ?? 0, float: s.float ?? null };
  });
  const Lo = paneLayout(W, H, items, { bar });
  for (const it of items) {
    const P = it.P;
    P.el.dataset.paneSide = it.side;
    if (managed.has(it.side) || it.side === 'float') placeGeom(P, Lo.boxes[it.id], W);
    else if (P.styled.size) clearGeom(P);
  }
  // panes not on the screen: left as their CSS has them until shown
  for (const P of own) if (!Ps.includes(P) && P.styled.size && !stOf(P)) clearGeom(P);
  const host = hostOf(Ps.length ? Ps : own);
  const HS = host?.style;
  if (!HS || host === document.documentElement) return;
  const g = 8;
  for (const side of ['left', 'right', 'bottom']) {
    const k = DOCK_VARS[side];
    if (managed.has(side) && !(side === 'right' && Ps.some((P) => P.flow))) {
      const v = Lo.dock[side] ? g + Lo.dock[side] + g : g;
      // (not important: a stage's own cases, the Rig's overlay and sculpting, still win)
      if (HS.setProperty) HS.setProperty(k, `${Math.round(v)}px`);
      else HS[k] = `${Math.round(v)}px`;
    } else if (HS.removeProperty) HS.removeProperty(k);
    else delete HS[k];
  }
}
let soon = 0;
function layoutSoon() {
  if (soon) return;
  const raf = globalThis.requestAnimationFrame ?? ((f) => setTimeout(f, 16));
  soon = raf(() => {
    soon = 0;
    layoutPanes();
  });
}
/** A module's layout changed: placed again, its panes' owners told (their docks' edges, the view framed again). */
function changed(module) {
  layoutPanes();
  const L = module === '*' ? [...reg.values()].flatMap((M) => [...M.values()]) : allPanes(module);
  for (const P of L) {
    P.el.dataset.paneSide = P.side;
    try {
      P.onChange?.(P.hidden);
    } catch (e) {
      console.error('panes: onChange', e);
    }
  }
  notify(module, null, null, { layout: true });
}

/* ---------------- dragging an edge, a pane (PLAN3 GA) ---------------- */
let listening = false;
const EDGE = { inside: 3, outside: 7, corner: 14 };
/** The edge under a point: { P, kind: 'w' | 'h' | 'corner', box } or null. */
export function edgeAt(x, y, panes = null) {
  const L = panes ?? [...reg.values()].flatMap((M) => [...M.values()]).filter((P) => !P.hidden && shownNow(P) && !P.el.classList.contains('paneAway'));
  for (const P of L) {
    const r = P.el.getBoundingClientRect?.();
    if (!r?.width) continue;
    const side = P.side;
    const inY = y >= r.top && y <= r.bottom, inX = x >= r.left && x <= r.right;
    if (side === 'left' && inY && x >= r.right - EDGE.inside && x <= r.right + EDGE.outside) return { P, kind: 'w', dir: 1, r };
    if (side === 'right' && inY && x >= r.left - EDGE.outside && x <= r.left + EDGE.inside) return { P, kind: 'w', dir: -1, r };
    if (side === 'bottom' && inX && y >= r.top - EDGE.outside && y <= r.top + EDGE.inside) return { P, kind: 'h', dir: -1, r };
    if (side === 'float' && x >= r.right - EDGE.corner && x <= r.right + 4 && y >= r.bottom - EDGE.corner && y <= r.bottom + 4) return { P, kind: 'corner', dir: 1, r };
  }
  return null;
}
let hint = null;
function showHint(E) {
  if (!E) {
    hint?.remove();
    hint = null;
    return;
  }
  hint ??= document.createElement('div');
  hint.className = 'paneEdgeHint';
  const r = E.r, s = hint.style;
  if (E.kind === 'w') Object.assign(s, { left: `${(E.dir > 0 ? r.right : r.left) - 2}px`, top: `${r.top}px`, width: '4px', height: `${r.height}px` });
  else if (E.kind === 'h') Object.assign(s, { left: `${r.left}px`, top: `${r.top - 2}px`, width: `${r.width}px`, height: '4px' });
  else Object.assign(s, { left: `${r.right - 10}px`, top: `${r.bottom - 10}px`, width: '10px', height: '10px' });
  if (!hint.parentNode) document.body.append(hint);
  document.body.style.cursor = E.kind === 'w' ? 'ew-resize' : E.kind === 'h' ? 'ns-resize' : 'nwse-resize';
}
let sizing = null;
function listenOnce() {
  if (listening || typeof globalThis.addEventListener !== 'function' || !globalThis.document?.body) return;
  listening = true;
  globalThis.addEventListener('resize', () => placedAny() && layoutSoon());
  let hov = null;
  globalThis.addEventListener(
    'pointermove',
    (e) => {
      if (sizing || moving || e.buttons) return;
      const E = edgeAt(e.clientX, e.clientY);
      if (!!E !== !!hov || (E && hov && E.P !== hov.P)) {
        showHint(E);
        if (!E) document.body.style.cursor = '';
      }
      hov = E;
    },
    { passive: true },
  );
  globalThis.addEventListener(
    'pointerdown',
    (e) => {
      if (e.button !== 0) return;
      const E = edgeAt(e.clientX, e.clientY);
      if (!E) return;
      e.preventDefault();
      e.stopPropagation();
      startSize(E, e);
    },
    true,
  );
  globalThis.addEventListener(
    'dblclick',
    (e) => {
      const E = edgeAt(e.clientX, e.clientY);
      if (!E) return;
      e.preventDefault();
      e.stopPropagation();
      if (E.kind === 'corner') setSt(E.P, { float: { ...(stOf(E.P)?.float ?? {}), w: null, h: null } });
      else setSt(E.P, { size: null });
      changed(E.P.module);
    },
    true,
  );
}
function startSize(E, e) {
  const P = E.P, r = E.r;
  const x0 = e.clientX, y0 = e.clientY;
  const w0 = r.width, h0 = r.height;
  sizing = { P };
  document.body.classList.add('paneSizing');
  let pend = 0;
  const move = (ev) => {
    if (E.kind === 'w') setSt(P, { size: Math.round(w0 + (ev.clientX - x0) * E.dir) });
    else if (E.kind === 'h') setSt(P, { size: Math.round(h0 + (ev.clientY - y0) * E.dir) });
    else setSt(P, { float: { ...(stOf(P)?.float ?? {}), w: Math.round(w0 + ev.clientX - x0), h: Math.round(h0 + ev.clientY - y0) } });
    // (the size kept in its bounds as laid out: what the layout gave it)
    if (!pend)
      pend = (globalThis.requestAnimationFrame ?? setTimeout)(() => {
        pend = 0;
        changed(P.module);
        const b = P.el.getBoundingClientRect?.();
        if (b) showHint({ ...E, r: b });
      });
  };
  const up = () => {
    globalThis.removeEventListener('pointermove', move, true);
    globalThis.removeEventListener('pointerup', up, true);
    document.body.classList.remove('paneSizing');
    sizing = null;
    showHint(null);
    document.body.style.cursor = '';
    // (what the layout gave it kept: in its bounds)
    const b = P.el.getBoundingClientRect?.();
    if (b?.width && E.kind === 'w') setSt(P, { size: Math.round(b.width) });
    if (b?.height && E.kind === 'h') setSt(P, { size: Math.round(b.height) });
    changed(P.module);
  };
  globalThis.addEventListener('pointermove', move, true);
  globalThis.addEventListener('pointerup', up, true);
}

/**
 * The drop zones while a pane is dragged, in a window of w × h: [{ kind: 'side', side, box, label }
 * | { kind: 'tab', with, box, label }]: a band along each edge it may go to, and the middle of each
 * other docked pane it may tab with (rects: [{ id, label, side, box }]).
 */
export function dropZones(w, h, { bar = 70, sides = SIDES, others = [], band = 64 } = {}) {
  const Z = [];
  for (const o of others) {
    if (o.side === 'float' || !sides.includes(o.side)) continue;
    const b = o.box;
    Z.push({ kind: 'tab', with: o.id, label: `Tab with ${o.label}`, box: { x: b.x + b.w * 0.2, y: b.y + b.h * 0.25, w: b.w * 0.6, h: b.h * 0.5 } });
  }
  if (sides.includes('left')) Z.push({ kind: 'side', side: 'left', label: 'Dock left', box: { x: 0, y: bar, w: band, h: h - bar } });
  if (sides.includes('right')) Z.push({ kind: 'side', side: 'right', label: 'Dock right', box: { x: w - band, y: bar, w: band, h: h - bar } });
  if (sides.includes('bottom')) Z.push({ kind: 'side', side: 'bottom', label: 'Dock at the bottom', box: { x: band, y: h - band, w: w - 2 * band, h: band } });
  return Z;
}
/** The zone under a point (the first that has it), or null: it floats there. */
export const dropZoneAt = (x, y, zones) => zones.find((z) => x >= z.box.x && x <= z.box.x + z.box.w && y >= z.box.y && y <= z.box.y + z.box.h) ?? null;

let moving = null;
function startMove(P, e, fromGrip) {
  if (e.button !== 0 || moving || sizing) return;
  const x0 = e.clientX, y0 = e.clientY;
  const r0 = P.el.getBoundingClientRect?.() ?? { left: x0, top: y0, width: 300, height: 300 };
  // (where it was taken: the ghost and the floating pane keep the mouse at that point of their top)
  const gw0 = Math.min(r0.width, 320);
  const offX = Math.max(10, Math.min(x0 - r0.left, gw0 - 20)), offY = Math.max(6, Math.min(y0 - r0.top, 30));
  let ov = null, ghost = null, Z = [], on = null;
  const W = globalThis.innerWidth || 1366, H = globalThis.innerHeight || 768;
  const begin = () => {
    moving = { P };
    const others = allPanes(P.module)
      .filter((Q) => Q !== P && !Q.hidden && shownNow(Q) && !Q.el.classList.contains('paneAway'))
      .map((Q) => {
        const r = Q.el.getBoundingClientRect();
        return { id: Q.id, label: Q.label, side: Q.side, box: { x: r.left, y: r.top, w: r.width, h: r.height } };
      });
    Z = dropZones(W, H, { bar: barHeight(), sides: P.sides, others });
    ov = document.createElement('div');
    ov.className = 'paneDrop';
    for (const z of Z) {
      const d = document.createElement('div');
      d.className = 'paneZone';
      d.textContent = z.label;
      Object.assign(d.style, { left: `${z.box.x}px`, top: `${z.box.y}px`, width: `${z.box.w}px`, height: `${z.box.h}px` });
      z.el = d;
      ov.append(d);
    }
    ghost = document.createElement('div');
    ghost.className = 'paneGhost';
    ov.append(ghost);
    document.body.append(ov);
    document.body.classList.add('paneDragging');
  };
  const move = (ev) => {
    if (!moving) {
      if (Math.hypot(ev.clientX - x0, ev.clientY - y0) < 6) return;
      begin();
    }
    on = dropZoneAt(ev.clientX, ev.clientY, Z);
    for (const z of Z) z.el.classList.toggle('on', z === on);
    const gw = Math.min(r0.width, 320), gh = Math.min(r0.height, 220);
    ghost.textContent = on ? on.label : P.sides.includes('float') ? `${P.label}: float here` : P.label;
    Object.assign(ghost.style, { left: `${ev.clientX - offX}px`, top: `${ev.clientY - offY}px`, width: `${gw}px`, height: `${gh}px` });
  };
  const up = (ev) => {
    globalThis.removeEventListener('pointermove', move, true);
    globalThis.removeEventListener('pointerup', up, true);
    globalThis.removeEventListener('keydown', esc, true);
    if (!moving) return;
    P.dragged = fromGrip;
    setTimeout(() => (P.dragged = false), 0);
    if (!fromGrip) {
      // (the heading's click after a drag: not a click)
      const eat = (c) => (c.stopPropagation(), c.preventDefault(), globalThis.removeEventListener('click', eat, true));
      globalThis.addEventListener('click', eat, true);
      setTimeout(() => globalThis.removeEventListener('click', eat, true), 0);
    }
    end();
    if (ev === null) return;
    if (on?.kind === 'tab') movePane(P.module, P.id, { with: on.with });
    else if (on?.kind === 'side') movePane(P.module, P.id, { side: on.side });
    else if (P.sides.includes('float')) {
      const gl = ev.clientX - Math.max(10, Math.min(x0 - r0.left, r0.width - 20));
      movePane(P.module, P.id, { side: 'float', float: { x: Math.round(gl), y: Math.round(ev.clientY - offY), w: Math.round(r0.width), h: Math.round(Math.min(r0.height, H * 0.7)) } });
    }
  };
  const end = () => {
    ov?.remove();
    document.body.classList.remove('paneDragging');
    moving = null;
  };
  const esc = (ev) => {
    if (ev.key !== 'Escape') return;
    ev.preventDefault();
    ev.stopPropagation();
    globalThis.removeEventListener('pointermove', move, true);
    globalThis.removeEventListener('pointerup', up, true);
    globalThis.removeEventListener('keydown', esc, true);
    if (moving) P.dragged = fromGrip;
    end();
  };
  globalThis.addEventListener('pointermove', move, true);
  globalThis.addEventListener('pointerup', up, true);
  globalThis.addEventListener('keydown', esc, true);
}

/** The ⠿'s menu: dock left, right, at the bottom, float, tab with another pane, its size and place as they were. */
export function paneMenu(P, x, y) {
  const here = P.side;
  const names = { left: 'Dock left', right: 'Dock right', bottom: 'Dock at the bottom', float: 'Float' };
  const items = P.sides.map((s) => ({ label: names[s], disabled: s === here && s !== 'float', action: () => movePane(P.module, P.id, { side: s }) }));
  const others = allPanes(P.module).filter((Q) => Q !== P && shownNow(Q) && Q.side !== 'float' && P.sides.includes(Q.side));
  if (others.length) items.push('-', ...others.map((Q) => ({ label: `Tab with ${Q.label}`, disabled: !!stOf(P)?.group && stOf(P)?.group === stOf(Q)?.group, action: () => movePane(P.module, P.id, { with: Q.id }) })));
  items.push(
    '-',
    { label: 'Size as it was', disabled: !stOf(P)?.size && !stOf(P)?.float?.w, action: () => (setSt(P, { size: null }), here === 'float' && setSt(P, { float: { ...(stOf(P)?.float ?? {}), w: null, h: null } }), changed(P.module)) },
    { label: 'Place as it was', disabled: !stOf(P), action: () => (setSt(P, { side: null, group: null, active: null, order: null, float: null, size: null }), changed(P.module)) },
    { label: `Hide ${P.label}`, action: () => P.set(true) },
  );
  return openContextMenu({ x, y, items, title: `${P.label}: move or dock (or drag the ⠿)` });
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
/**
 * A module's display options in the View menu (not panes: how its view is drawn, e.g. 📦 Objects' shaded,
 * wireframe, x-ray…): fn() → [{ title, items: [{ key, label, on, select() }] }]. registerViewOptions(module, null)
 * takes them away. The View menu redraws when the panes change; viewOptionsChanged(module) asks for it too.
 */
const viewOpts = new Map();
export function registerViewOptions(module, fn) {
  if (fn) viewOpts.set(module, fn);
  else viewOpts.delete(module);
  for (const f of subs) f({ module, viewOptions: true });
}
export function viewOptionsOf(module) {
  try {
    return viewOpts.get(module)?.() ?? [];
  } catch (e) {
    console.warn('panes: view options', e);
    return [];
  }
}
export const viewOptionsChanged = (module) => {
  for (const f of subs) f({ module, viewOptions: true });
};
export function _resetPanesForTests() {
  viewOpts.clear();
  for (const m of reg.values()) for (const P of [...m.values()]) P.dispose();
  reg.clear();
  before.clear();
  stored = null;
  placed = null;
}
