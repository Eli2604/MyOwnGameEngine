/**
 * The Rig's panes opened from its sub navigation (WP-RIGLAYOUT, FEAT-446; the user's Rig check, 2026-12-30: "Move objects
 * with it from left pane to sub navigation", "Move edit in clip into own pane which can be opened from sub navigation",
 * "Flow of the moves, events again panes opened from subnavigation"): 📦 Objects, ✏️ Clip, 〰 Flow and ⚡ Events, each a
 * pane of its own. A pane is registered with the editor's panes (ui/panes.js registerPane: docked left or right, at the
 * bottom, or floating; moved by its ⠿, resized by its inner edge, folded to a tab by the panes' ✕) and opened and closed
 * by its button in the sub navigation, its own ✕ Close or Esc (the pane last used). Which are open is kept in this
 * browser (rigLayout.json panes.store) and they open again so on the next visit. Its sizes and where it first opens:
 * src/files/rules/rigLayout.json panes (width per pane, top, right, cascade, maxHeight).
 *
 * What is in each is the owner's (rig/rigWorkbenchPanel.js fill): the panes hold no state of their own.
 *
 * mountSubPanes({ host, storage, sections() → [{ id, label, note, width }], fill(id, body), onOpen(id, on) })
 *   → { el(id), body(id), isOpen(id), shown(id), openIds(), open(id, on = true), close(id), toggle(id), closeLast(), key(e),
 *       refresh(), allow(ids) }
 */
import { el } from '../ui/dom.js';
import { registerPane, typing } from '../ui/panes.js';
import NAV from '../files/rules/rigLayout.json' with { type: 'json' };

const R = NAV.panes;
const CSS = `
.rigSubPane{position:fixed;top:${R.top}px;right:${R.right}px;max-height:${Math.round(R.maxHeight * 100)}vh;overflow:auto;z-index:${R.z};background:#15181c;color:#eceae6;border:1px solid #3a3f47;border-radius:6px;padding:8px 10px;font:12px/1.45 system-ui,sans-serif;display:grid;gap:6px;align-content:start;box-shadow:0 8px 30px rgba(0,0,0,.45);box-sizing:border-box}
.rigSubPane[hidden]{display:none!important}
.rigSubPane .rspHead{display:flex;gap:6px;align-items:baseline;padding-right:52px}
.rigSubPane .rspHead h3{margin:0;font-size:13px;white-space:nowrap}
.rigSubPane .rspHead .rspNote{color:#a9a6a0;font-size:11px;flex:1 1 auto;min-width:0}
.rigSubPane .rspBody{display:grid;gap:4px;min-width:0}
.rigSubPane input,.rigSubPane select,.rigSubPane button{font:inherit;background:#22272e;color:#eceae6;border:1px solid #343b44;border-radius:3px;padding:2px 5px;max-width:100%}
.rigSubPane button{cursor:pointer}
.rigSubPane button.on,.rigSubPane button[aria-pressed="true"]{background:#ff9a4a;color:#1a1208;border-color:#ff9a4a}
.rigSubPane .wbRow{display:flex;flex-wrap:wrap;gap:3px;align-items:center;padding:3px;border:1px solid #2a3037;border-radius:4px}
.rigSubPane .wbSmall{color:#a9a6a0;font-size:11px}
.rigSubPane input[type=number]{width:52px}
.rigSubPane details.clipEdit>summary{display:none}
.rigSubNav .rspSep{width:1px;align-self:stretch;background:#3a3f47;margin:0 4px}
`;

const loadOpen = (storage) => {
  try {
    const v = JSON.parse(storage?.getItem?.(R.store) ?? 'null');
    return Array.isArray(v) ? v.filter((x) => typeof x === 'string') : [];
  } catch {
    return [];
  }
};

export function mountSubPanes(o = {}) {
  const storage = o.storage ?? globalThis.localStorage;
  const host = o.host ?? document.body;
  document.head?.append(el('style', {}, CSS));
  const panes = new Map();
  /** The open ones, in the order they were opened (the last: Esc's). */
  let order = loadOpen(storage);
  let last = null;
  /** The panes the item on the stage has (allow); null: all. */
  let allowed = null;
  const keep = () => {
    try {
      storage?.setItem?.(R.store, JSON.stringify(order));
    } catch {
      /* (storage off: it works, unkept) */
    }
  };
  const sectionOf = (id) => (o.sections?.() ?? R.sections).find((s) => s.id === id) ?? R.sections.find((s) => s.id === id) ?? null;
  /** Its pane, made the first time it is asked for. */
  function make(id) {
    if (panes.has(id)) return panes.get(id);
    const S = sectionOf(id);
    if (!S) return null;
    const body = el('div', { class: 'rspBody', 'data-subpane-body': id });
    const close = el('button', { type: 'button', class: 'rspClose', 'data-subpane-close': id, title: `Close ${S.label} (Esc; its button in the sub navigation opens it again)`, onclick: () => api.close(id) }, '✕ Close');
    const pane = el('div', { class: 'rigSubPane', 'data-subpane-box': id, role: 'dialog', 'aria-label': S.label },
      el('div', { class: 'rspHead' }, el('h3', {}, S.label), el('span', { class: 'rspNote' }, S.note ?? ''), close),
      body);
    pane.hidden = true;
    const i = panes.size;
    pane.style.width = `${S.width ?? 440}px`;
    pane.style.top = `${R.top + i * R.cascade}px`;
    pane.style.right = `${R.right + i * R.cascade}px`;
    pane.addEventListener('pointerdown', () => (last = id));
    host.append(pane);
    const P = { id, pane, body, close };
    panes.set(id, P);
    try {
      registerPane(pane, { module: 'rig', id: `pane-${id}`, label: S.label, side: R.side, sides: R.sides, size: S.width ?? 440 });
    } catch {
      /* (a test or a bare page without the pane registry: the pane still works) */
    }
    return P;
  }
  const api = {
    el: (id) => make(id)?.pane ?? null,
    body: (id) => make(id)?.body ?? null,
    /** Open (kept open: shown while its kind has it). */
    isOpen: (id) => order.includes(id),
    /** On the screen now. */
    shown: (id) => order.includes(id) && panes.get(id)?.pane.hidden === false,
    openIds: () => order.slice(),
    /** Opened (on) or closed; its body filled by the owner when opened. → whether it is open. */
    open(id, on = true) {
      const P = make(id);
      if (!P) return false;
      on = !!on;
      P.pane.hidden = !on || (allowed != null && !allowed.includes(id));
      order = order.filter((x) => x !== id);
      if (on) {
        order.push(id);
        last = id;
        if (!P.pane.hidden) o.fill?.(id, P.body);
      } else if (last === id) last = order.at(-1) ?? null;
      keep();
      o.onOpen?.(id, on);
      return on;
    },
    close(id) {
      return api.open(id, false);
    },
    toggle(id) {
      return api.open(id, !api.isOpen(id));
    },
    /** Esc: the pane last used (or opened) closed. → its id, or null. */
    closeLast() {
      const id = last && api.shown(last) ? last : order.filter((x) => api.shown(x)).at(-1) ?? null;
      if (id) api.close(id);
      return id;
    },
    /** A key on the page: Esc closes the pane last used, not while typing in a field. → whether it was taken. */
    key(e) {
      if (e?.key !== 'Escape' || e.ctrlKey || e.metaKey || e.altKey || typing(e.target)) return false;
      if (!order.some((x) => api.shown(x))) return false;
      if (!api.closeLast()) return false;
      e.preventDefault?.();
      e.stopPropagation?.();
      return true;
    },
    /** The open ones filled again (the owner's state changed). */
    refresh() {
      for (const id of order) {
        const P = panes.get(id);
        if (P && !P.pane.hidden) o.fill?.(id, P.body);
      }
    },
    /**
     * The panes the item on the stage has (its kind's: ids): an open one it has not is hidden, kept open for the next item
     * that has it; one it has shown again and filled. The first time: the ones kept open on the last visit opened again.
     */
    allow(ids) {
      allowed = ids ? ids.slice() : null;
      for (const id of order) {
        const P = make(id);
        if (!P) continue;
        const show = !allowed || allowed.includes(id);
        const was = P.pane.hidden;
        P.pane.hidden = !show;
        if (show && was) o.fill?.(id, P.body);
      }
    },
  };
  globalThis.addEventListener?.('keydown', (e) => api.key(e), true);
  return api;
}
