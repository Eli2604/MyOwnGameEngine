/**
 * A large overlay over the view (PLAN3 V): the skill tree, the animations, the agent designer open
 * in one of these, at a size to work with, instead of squeezed into the side panel. Esc, the ✕ or
 * a click beside it closes it. openOverlay({ title, subtitle, mount(body, close), onClose, wide, dock,
 * host, stack, section }) → { close, body, panel, back }.
 *
 *  - dock 'left': down the left of the view, nothing over the rest (no dimming, the view keeps the
 *    mouse: the Rig's figure stays in sight beside it, live, and can be turned round); only the ✕ or
 *    Esc close it then. Its panel is opaque.
 *  - host: the element it opens in (the Rig's stage: under the editor's top bar, the bar stays in
 *    sight and usable); none: the whole window.
 *
 * Moved and resized: its header dragged moves it, its lower right corner resizes it (double-click
 * the header: back where and as large as it was); kept per kind of overlay (its title before a ':',
 * "Animations", "Skill tree"...) in localStorage fireSim.overlayBox.
 *
 * One overlay at a time (the layout rule, docs/engine/editor-and-tools.md): opening one closes the
 * one shown, unless `stack`: then it goes over it, with a "← Back" to it in its header. Esc closes
 * the top one shown.
 *
 * Each overlay belongs to the editor's module (Scene, Rig, Story) and section (the Rig's Skills,
 * Clips, Body...) it was opened in (setOverlayModule, setOverlaySection: editor/topBar.js and
 * rig/stage.js call them). Leaving the module or section hides it; coming back shows it again, as
 * it was: nothing of a module stays on the screen of another.
 */
const OPEN = [];
const ACTIVE = { module: null, sections: {} };

const shownNow = (o) => !o.covered && (!o.scope.module || ACTIVE.module == null || o.scope.module === ACTIVE.module) && (!o.scope.section || o.scope.section === ACTIVE.sections[o.scope.module]);
function sync() {
  for (const o of OPEN) o.back.hidden = !shownNow(o);
}
/** The editor's module made active (editor/topBar.js setActive): the overlays of the others hidden, its own shown again. */
export function setOverlayModule(key) {
  ACTIVE.module = key;
  sync();
}
/** A module's section made active (the Rig's tabs): the overlays of its other sections hidden, this one's shown again. */
export function setOverlaySection(module, section) {
  ACTIVE.sections[module] = section;
  sync();
}
/** The overlays open (shown or not): [{ back, panel, body, close, scope, covered }]. */
export const openOverlays = () => OPEN.slice();
/** The overlay shown now (in host, if given), or null. */
export function shownOverlay(host = null) {
  for (let i = OPEN.length - 1; i >= 0; i--) if (!OPEN[i].back.hidden && (!host || OPEN[i].host === host)) return OPEN[i];
  return null;
}
/** Every overlay closed (a stage disposed). */
export function closeOverlays(host = null) {
  for (const o of OPEN.slice().reverse()) if (!host || o.host === host) o.close();
}

let keyOn = false;
function onKey(e) {
  if (e.code !== 'Escape' && e.key !== 'Escape') return;
  const o = shownOverlay();
  if (!o) return;
  e.stopPropagation?.();
  o.close();
}

export function openOverlay({ title = '', subtitle = '', mount, onClose = null, wide = false, compact = false, dock = null, host = null, stack = false, section } = {}) {
  const scope = { module: ACTIVE.module, section: section !== undefined ? section : ACTIVE.sections[ACTIVE.module] ?? null };
  const same = (o) => o.scope.module === scope.module && o.scope.section === scope.section;
  // one at a time: the one shown here closed (or, stacked, covered: its "← Back" uncovers it)
  const under = OPEN.filter((o) => !o.covered && !o.back.hidden && (same(o) || !o.scope.module || !scope.module)).at(-1) ?? null;
  // (it takes the closed one's place: over what that one was stacked on, if anything)
  let prev = stack ? under : null;
  if (under && !stack) {
    prev = under.prev && OPEN.includes(under.prev) ? under.prev : null;
    under.prev = null;
    under.close();
  }
  const back = document.createElement('div');
  back.className = 'ov-back' + (dock === 'left' ? ' dock' : '') + (host ? ' in' : '');
  const panel = document.createElement('div');
  // (compact: a small dialog sized to what it holds, FEAT-256: the 📦 Objects' New and Import)
  panel.className = 'ov-panel' + (wide ? ' wide' : '') + (compact ? ' compact' : '') + (dock === 'left' ? ' dock' : '');
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-label', title);
  const head = document.createElement('div');
  head.className = 'ov-head';
  const h = document.createElement('h2');
  h.textContent = title;
  const sub = document.createElement('span');
  sub.className = 'ov-sub';
  sub.textContent = subtitle;
  const x = document.createElement('button');
  x.className = 'ov-x';
  x.title = 'Close (Esc)';
  x.textContent = '✕';
  if (prev) {
    const b = document.createElement('button');
    b.className = 'ov-backbtn';
    b.dataset.id = 'ovBack';
    b.title = `Back to ${prev.title}`;
    b.textContent = '← Back';
    b.addEventListener('click', () => close());
    head.append(b);
  }
  head.append(h, sub, x);
  const body = document.createElement('div');
  body.className = 'ov-body';
  panel.append(head, body);
  back.append(panel);
  (host ?? document.body).append(back);
  const me = { back, panel, body, host, scope, title, covered: false, prev, close: () => close() };
  function close() {
    const i = OPEN.indexOf(me);
    if (i < 0) return;
    OPEN.splice(i, 1);
    back.remove();
    // (what it was stacked on: shown again)
    for (const o of OPEN) if (o.prev === me) o.prev = me.prev;
    if (me.prev && OPEN.includes(me.prev)) me.prev.covered = false;
    sync();
    onClose?.();
  }
  if (prev) prev.covered = true;
  x.addEventListener('click', close);
  back.addEventListener('mousedown', (e) => e.target === back && dock !== 'left' && close());
  OPEN.push(me);
  sync();
  if (!keyOn) {
    keyOn = true;
    window.addEventListener('keydown', onKey, true);
  }
  movable(panel, head, boxKey(title), { size: !compact });
  mount?.(body, close);
  return me;
}

/* ---------- moved and resized (kept per kind of overlay) ---------- */
const BOX_KEY = 'fireSim.overlayBox';
/** Which overlay it is, for its place kept: its title before a ':' ("Animations: Soldier 1" → "Animations"). */
export const boxKey = (title) => String(title ?? '').split(':')[0].trim() || 'overlay';
function loadBoxes() {
  try {
    return JSON.parse(globalThis.localStorage?.getItem(BOX_KEY) ?? 'null') ?? {};
  } catch {
    return {};
  }
}
function saveBox(k, b) {
  try {
    const all = loadBoxes();
    if (b) all[k] = b;
    else delete all[k];
    globalThis.localStorage?.setItem(BOX_KEY, JSON.stringify(all));
  } catch {
    /* (no storage: kept for now only) */
  }
}
/** Its place and size applied: { x, y } an offset from where it opens, { w, h } its size (px). */
function applyBox(panel, b) {
  const S = panel.style;
  S.translate = b.x || b.y ? `${Math.round(b.x)}px ${Math.round(b.y)}px` : '';
  S.width = b.w ? `${Math.round(b.w)}px` : '';
  S.height = b.h ? `${Math.round(b.h)}px` : '';
  S.maxHeight = b.h ? 'none' : '';
  S.maxWidth = b.w ? 'none' : '';
}
function movable(panel, head, key, { size = true } = {}) {
  // (a compact one keeps its place, not a size: it is sized to what it holds)
  const kept = loadBoxes()[key] ?? {};
  let box = { x: 0, y: 0, ...(size ? kept : { x: kept.x ?? 0, y: kept.y ?? 0 }) };
  applyBox(panel, box);
  head.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || e.target?.closest?.('button, input, select, a, textarea')) return;
    e.preventDefault?.();
    const sx = e.clientX, sy = e.clientY, x0 = box.x || 0, y0 = box.y || 0;
    const r0 = panel.getBoundingClientRect?.() ?? { left: 0, top: 0 };
    const W = globalThis.innerWidth ?? 1e4, H = globalThis.innerHeight ?? 1e4;
    const mv = (ev) => {
      // (its header kept on the screen: it can always be taken back)
      const dx = Math.max(-r0.left - 200, Math.min(W - r0.left - 80, ev.clientX - sx));
      const dy = Math.max(-r0.top, Math.min(H - r0.top - 40, ev.clientY - sy));
      box.x = x0 + dx;
      box.y = y0 + dy;
      applyBox(panel, box);
    };
    const up = () => {
      removeEventListener('pointermove', mv);
      removeEventListener('pointerup', up);
      saveBox(key, box);
    };
    addEventListener('pointermove', mv);
    addEventListener('pointerup', up);
  });
  head.addEventListener('dblclick', (e) => {
    if (e.target?.closest?.('button')) return;
    box = { x: 0, y: 0 };
    applyBox(panel, box);
    saveBox(key, null);
  });
  // (resized by its corner, CSS resize: its size kept once let go)
  panel.addEventListener('pointerdown', (e) => {
    const r = panel.getBoundingClientRect?.();
    if (!r || e.clientX < r.right - 22 || e.clientY < r.bottom - 22) return;
    const up = () => {
      removeEventListener('pointerup', up);
      const q = panel.getBoundingClientRect();
      if (Math.abs(q.width - r.width) < 2 && Math.abs(q.height - r.height) < 2) return;
      box.w = q.width;
      box.h = q.height;
      applyBox(panel, box);
      saveBox(key, box);
    };
    addEventListener('pointerup', up);
  });
}

/** Its styles (once). */
if (typeof document !== 'undefined' && !document.getElementById('ov-style')) {
  const st = document.createElement('style');
  st.id = 'ov-style';
  st.textContent = `
.ov-back { position: fixed; inset: 0; z-index: 60; background: rgba(6, 8, 10, 0.5); display: flex; align-items: center; justify-content: center; backdrop-filter: blur(2px); }
.ov-panel { width: min(980px, calc(100vw - 32px)); height: min(760px, calc(100vh - 32px)); display: flex; flex-direction: column; background: rgb(22, 24, 28); border: 1px solid rgba(255, 255, 255, 0.12); border-radius: 12px; color: #e8e8e8; font: 14px/1.45 system-ui, sans-serif; box-shadow: 0 20px 60px rgba(0, 0, 0, 0.5); }
.ov-panel.wide { width: min(1240px, calc(100vw - 32px)); }
.ov-panel.compact { width: min(440px, calc(100vw - 32px)); height: auto; max-height: calc(100vh - 32px); }
.ov-panel.compact .ov-body { overflow: auto; }
.ov-head { display: flex; align-items: baseline; gap: 12px; padding: 14px 18px; border-bottom: 1px solid rgba(255, 255, 255, 0.08); cursor: move; user-select: none; touch-action: none; }
.ov-panel { resize: both; overflow: hidden; min-width: 280px; min-height: 160px; }
.ov-head h2 { margin: 0; font-size: 18px; }
.ov-sub { color: #9aa0a6; flex: 1; }
.ov-x { background: none; border: 0; color: #ccc; font-size: 18px; cursor: pointer; }
.ov-body { flex: 1; overflow: auto; padding: 16px 18px; }
.ov-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 8px; }
.ov-card { padding: 10px; border-radius: 8px; border: 1px solid rgba(255, 255, 255, 0.12); background: rgba(255, 255, 255, 0.05); color: #eee; text-align: left; font: inherit; cursor: pointer; }
.ov-card:hover, .ov-card:focus-visible { border-color: #e8673a; }
.ov-card.on { background: #e8673a; border-color: #e8673a; color: #fff; }
.ov-card.off { opacity: 0.4; }
.ov-card small { display: block; color: #9aa0a6; font-size: 11px; margin-top: 2px; }
.ov-edit { display: inline-block; margin-top: 5px; padding: 1px 7px; border-radius: 10px; font-size: 11px; background: rgba(255, 255, 255, 0.08); color: #ddd; cursor: pointer; }
.ov-edit:hover { background: #e8673a; color: #fff; }
.ov-edit.adj { box-shadow: inset 0 0 0 1px #e8673a; }
.ov-new { display: block; width: 100%; text-align: center; border-style: dashed; color: #e8673a; font-weight: 600; margin-bottom: 4px; }
.ov-card.on small { color: #ffe0d2; }
.ov-group { margin: 14px 0 6px; color: #e8673a; font-weight: 600; }
.ov-row { display: flex; gap: 18px; align-items: flex-start; flex-wrap: wrap; }
.ov-col { flex: 1; min-width: 260px; }
.ov-field { display: flex; justify-content: space-between; align-items: center; gap: 10px; padding: 6px 0; border-bottom: 1px solid rgba(255, 255, 255, 0.06); }
.ov-field select, .ov-field input[type=text] { background: #2a2d33; color: #eee; border: 1px solid rgba(255, 255, 255, 0.2); border-radius: 6px; padding: 4px 6px; max-width: 60%; }
.ov-btn { padding: 8px 12px; border-radius: 8px; border: 1px solid rgba(255, 255, 255, 0.16); background: rgba(255, 255, 255, 0.06); color: #eee; font: inherit; cursor: pointer; margin: 4px 6px 4px 0; }
.ov-btn.main { background: #e8673a; border-color: #e8673a; color: #fff; }
.ov-back.dock { background: none; backdrop-filter: none; pointer-events: none; justify-content: flex-start; align-items: stretch; padding: 16px; }
.ov-panel.dock { pointer-events: auto; width: min(760px, 58vw); height: auto; isolation: isolate; }
.ov-card:disabled { cursor: not-allowed; }
.ov-card.off:hover { border-color: rgba(255, 255, 255, 0.12); }
.ov-sum { display: grid; grid-template-columns: 1fr auto; gap: 2px 12px; font-size: 13px; margin: 6px 0 10px; }
.ov-sum b { color: #e8673a; font-weight: 600; }
.ov-sum .t { grid-column: 1 / -1; font-weight: 600; margin-bottom: 2px; }
.ov-node { position: sticky; top: -16px; z-index: 2; background: rgb(30, 33, 38); border: 1px solid rgba(232, 103, 58, 0.5); border-radius: 8px; padding: 8px 10px; margin: 0 0 8px; }
.ov-node[hidden] { display: none; }
.ov-node-h { margin-bottom: 4px; }
.ov-node-row { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; margin: 4px 0; }
.ov-node-row select { background: #2a2d33; color: #eee; border: 1px solid rgba(255, 255, 255, 0.2); border-radius: 6px; padding: 3px 5px; max-width: 220px; }
.ov-node .ov-btn { margin: 0; padding: 4px 9px; }
.ov-node-clips { display: grid; grid-template-columns: repeat(auto-fill, minmax(170px, 1fr)); gap: 4px; max-height: 120px; overflow: auto; }
.ov-node-clip { display: flex; gap: 6px; align-items: center; font-size: 12px; }
.ov-node-clip .ov-btn { padding: 1px 7px; }
.ov-node-clip small { color: #e8a33a; }
.ov-node-all { font-size: 12px; color: #bbb; }
.rigst .ov-panel button { text-transform: none; letter-spacing: 0; font-family: inherit; }
.ov-back[hidden] { display: none !important; }
.ov-back.in { position: absolute; z-index: 40; }
.ov-back.in.dock { padding: 8px; }
.ov-back.in .ov-panel.dock { width: var(--ov-dock-w, clamp(380px, 46%, 720px)); }
.ov-backbtn { background: rgba(255, 255, 255, 0.08); border: 0; border-radius: 6px; color: #eee; padding: 3px 9px; cursor: pointer; font: inherit; }
.ov-backbtn:hover { background: #e8673a; }
@media (max-width: 600px) { .ov-panel { height: calc(100vh - 16px); } .ov-panel.dock { width: calc(100vw - 32px); } }
`;
  document.head.append(st);
}
