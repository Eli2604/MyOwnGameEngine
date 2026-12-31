/**
 * The small arena's dock in the Groups editor's Behaviour section (WP-GROUPGRAPH2, FEAT-448): the arena (the stage's 3D
 * view) docked below the behaviour graph or beside it, never over it (the lead's shot of
 * /?mode=groups&group=preset-fireteam&section=behaviour&flow=assault had the arena in the graph's corner, over its lower
 * nodes), its size dragged at the seam between them, the dock swapped with ⇄ on the seam (a double click: its size by
 * default again). The graph's box (.grp-flow) gives the arena its room: the root's --arenaSize and data-arena-dock
 * (editor/groups/stage.js CSS); kept for the next visit (localStorage fireSim.groupArenaDock).
 *
 *   ARENA_DOCKS                       ['below', 'beside']
 *   loadDock(store?) → { dock, size }  the one kept, else the rules' (groupFlow.json flow.view: dock, h below, w beside)
 *   saveDock(state, store?)
 *   clampSize(size, rules?) → px       within view.min..view.max
 *   defaultSize(dock, rules?) → px     below: view.h; beside: view.w
 *   swapDock(state) → state            the other dock at its default size
 *   dragSize(state, start, dx, dy) → px   the size dragged at the seam (below: up is bigger; beside: left is bigger)
 *   arenaBox(state, flowBox) → { w, h }   the arena's size in px: below, the graph's width by its size; beside, its
 *                                         size by the graph's height (flowBox: { w, h }, 0: the rules' view size)
 *   applyDock(root, state)            the root's data-arena-dock and --arenaSize
 *   mountArenaSplit(root, { get, set, onChange }) → the seam's element (its drag, ⇄, double click)
 *
 * No three.js; DOM only in applyDock and mountArenaSplit.
 */
import RULES from '../../files/rules/groupFlow.json' with { type: 'json' };

const VIEW = RULES.flow.view;
export const ARENA_DOCKS = ['below', 'beside'];
const KEY = 'fireSim.groupArenaDock';

const storeOf = (s) => s ?? (typeof localStorage !== 'undefined' ? localStorage : null);
export const defaultSize = (dock, V = VIEW) => (dock === 'beside' ? V.w : V.h);
export const clampSize = (size, V = VIEW) => Math.round(Math.min(V.max, Math.max(V.min, Number.isFinite(+size) ? +size : V.h)));

/** The dock kept, else the rules'. */
export function loadDock(store) {
  const dock0 = ARENA_DOCKS.includes(VIEW.dock) ? VIEW.dock : 'below';
  let raw = null;
  try {
    raw = JSON.parse(storeOf(store)?.getItem(KEY) ?? 'null');
  } catch {
    raw = null;
  }
  const dock = ARENA_DOCKS.includes(raw?.dock) ? raw.dock : dock0;
  return { dock, size: clampSize(Number.isFinite(+raw?.size) && raw?.dock === dock ? +raw.size : defaultSize(dock)) };
}
export function saveDock(state, store) {
  try {
    storeOf(store)?.setItem(KEY, JSON.stringify({ dock: state.dock, size: clampSize(state.size) }));
  } catch {
    /* (no storage) */
  }
}
export const swapDock = (state) => {
  const dock = state.dock === 'below' ? 'beside' : 'below';
  return { dock, size: clampSize(defaultSize(dock)) };
};
/** The size dragged at the seam: below, the seam up makes the arena taller; beside, the seam left makes it wider. */
export const dragSize = (state, start, dx, dy) => clampSize(state.dock === 'beside' ? start - dx : start - dy);

/** The arena's size in px beside or below the graph's box (its other side the graph's). */
export function arenaBox(state, flowBox = {}) {
  const size = clampSize(state.size);
  if (state.dock === 'beside') return { w: size, h: Math.max(VIEW.min, Math.round(flowBox.h || VIEW.h)) };
  return { w: Math.max(VIEW.min, Math.round(flowBox.w || VIEW.w)), h: size };
}

/** The root's dock and size for the CSS (the graph's box gives the arena its room). */
export function applyDock(root, state) {
  if (!root) return;
  root.dataset.arenaDock = state.dock;
  root.style?.setProperty?.('--arenaSize', `${clampSize(state.size)}px`);
  root.style?.setProperty?.('--arenaGap', `${VIEW.gap}px`);
}

/** The seam between the graph and the arena: dragged to size it, ⇄ to swap the dock, a double click to its default size. */
export function mountArenaSplit(root, { get, set, onChange } = {}) {
  const el = document.createElement('div');
  el.className = 'grp-arenaSplit';
  el.dataset.id = 'grpArenaSplit';
  el.title = 'Drag: the arena bigger or smaller · double click: its size by default';
  const swap = document.createElement('button');
  swap.type = 'button';
  swap.textContent = '⇄';
  swap.dataset.id = 'grpArenaDock';
  swap.title = 'The arena below the graph or beside it';
  const put = (s) => (set?.(s), applyDock(root, s), saveDock(s), onChange?.(s));
  swap.addEventListener('click', (e) => (e.stopPropagation(), put(swapDock(get()))));
  el.append(swap);
  el.addEventListener('dblclick', (e) => {
    if (e.target === swap) return;
    const s = get();
    put({ dock: s.dock, size: clampSize(defaultSize(s.dock)) });
  });
  el.addEventListener('pointerdown', (e) => {
    if (e.target === swap || e.button !== 0) return;
    e.preventDefault();
    const s0 = get();
    const x0 = e.clientX, y0 = e.clientY;
    el.setPointerCapture?.(e.pointerId);
    el.classList.add('on');
    const move = (ev) => {
      const s = { dock: s0.dock, size: dragSize(s0, s0.size, ev.clientX - x0, ev.clientY - y0) };
      set?.(s);
      applyDock(root, s);
      onChange?.(s);
    };
    const up = () => {
      el.classList.remove('on');
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', up);
      saveDock(get());
    };
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
  });
  root.append(el);
  return el;
}
