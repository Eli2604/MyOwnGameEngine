/**
 * One context menu for every board and list (PLAN3 FY): the Story's board, its nodes and choices
 * first; any panel can use it.
 *
 *   openContextMenu({ x, y, items, title })   at a point of the window (a right-click's clientX/Y);
 *       items: [{ label, action, key (its shortcut, shown), disabled, title, danger }] or '-' (a line)
 *   closeContextMenu()
 *
 * Closed by a click elsewhere, Esc, an item chosen; ↑ ↓ Enter in it. Kept inside the window.
 * → the menu's element (its items: .ctxItem, data-label).
 */
const CSS = `
.ctxMenu{position:fixed;z-index:1000;min-width:190px;max-width:320px;padding:4px;background:rgba(24,26,31,.98);color:#e6e6e6;border:1px solid rgba(255,255,255,.16);border-radius:8px;box-shadow:0 8px 28px rgba(0,0,0,.45);font:13px/1.3 system-ui,sans-serif;outline:none}
.ctxMenu .ctxTitle{padding:4px 8px 6px;color:#9aa0a6;font-size:11.5px;border-bottom:1px solid rgba(255,255,255,.08);margin-bottom:3px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ctxMenu .ctxItem{display:flex;justify-content:space-between;gap:18px;width:100%;padding:5px 8px;border:0;border-radius:5px;background:none;color:inherit;font:inherit;text-align:left;cursor:pointer}
.ctxMenu .ctxItem:hover:not(:disabled),.ctxMenu .ctxItem.on{background:rgba(232,103,58,.85);color:#fff}
.ctxMenu .ctxItem:disabled{opacity:.4;cursor:default}
.ctxMenu .ctxItem.danger{color:#ff9b8a}
.ctxMenu .ctxItem.danger:hover{color:#fff}
.ctxMenu .ctxKey{color:#9aa0a6;font-size:11.5px}
.ctxMenu .ctxItem:hover .ctxKey,.ctxMenu .ctxItem.on .ctxKey{color:#fff}
.ctxMenu hr{border:0;border-top:1px solid rgba(255,255,255,.08);margin:3px 2px}
`;
let open = null;

function injectCss() {
  const d = globalThis.document;
  if (!d?.head || d.getElementById?.('ctxmenu-css')) return;
  const s = d.createElement('style');
  s.id = 'ctxmenu-css';
  s.textContent = CSS;
  d.head.append(s);
}

export function closeContextMenu() {
  if (!open) return;
  const o = open;
  open = null;
  o.el.remove();
  globalThis.removeEventListener?.('pointerdown', o.away, true);
  globalThis.removeEventListener?.('keydown', o.keys, true);
  globalThis.removeEventListener?.('blur', o.close);
  o.onClose?.();
}

export function openContextMenu({ x = 0, y = 0, items = [], title = null, onClose = null } = {}) {
  closeContextMenu();
  injectCss();
  const m = document.createElement('div');
  m.className = 'ctxMenu';
  m.setAttribute('role', 'menu');
  m.tabIndex = -1;
  if (title) {
    const t = document.createElement('div');
    t.className = 'ctxTitle';
    t.textContent = title;
    m.append(t);
  }
  const btns = [];
  for (const it of items) {
    if (!it) continue;
    if (it === '-') {
      m.append(document.createElement('hr'));
      continue;
    }
    const b = document.createElement('button');
    b.type = 'button';
    b.className = `ctxItem${it.danger ? ' danger' : ''}`;
    b.setAttribute('role', 'menuitem');
    b.dataset.label = it.label;
    if (it.title) b.title = it.title;
    b.disabled = !!it.disabled;
    const l = document.createElement('span');
    l.textContent = it.label;
    b.append(l);
    if (it.key) {
      const k = document.createElement('span');
      k.className = 'ctxKey';
      k.textContent = it.key;
      b.append(k);
    }
    b.addEventListener('click', (e) => {
      e?.stopPropagation?.();
      if (b.disabled) return;
      closeContextMenu();
      it.action?.();
    });
    m.append(b);
    btns.push(b);
  }
  document.body.append(m);
  // (inside the window)
  const W = globalThis.innerWidth ?? 1280, H = globalThis.innerHeight ?? 800;
  const r = m.getBoundingClientRect?.() ?? { width: 200, height: 200 };
  m.style.left = `${Math.max(4, Math.min(x, W - r.width - 4))}px`;
  m.style.top = `${Math.max(4, Math.min(y, H - r.height - 4))}px`;
  let at = -1;
  const live = () => btns.filter((b) => !b.disabled);
  const mark = (i) => {
    const L = live();
    if (!L.length) return;
    at = (i + L.length) % L.length;
    for (const b of btns) b.classList.toggle('on', b === L[at]);
    L[at].focus?.();
  };
  const o = {
    el: m,
    onClose,
    close: () => closeContextMenu(),
    away: (e) => {
      if (!m.contains?.(e.target)) closeContextMenu();
    },
    keys: (e) => {
      if (e.key === 'Escape') {
        e.preventDefault?.();
        e.stopPropagation?.();
        closeContextMenu();
      } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault?.();
        e.stopPropagation?.();
        mark(at + (e.key === 'ArrowDown' ? 1 : -1));
      } else if (e.key === 'Enter' && at >= 0) {
        e.preventDefault?.();
        e.stopPropagation?.();
        live()[at]?.click();
      }
    },
  };
  open = o;
  globalThis.addEventListener?.('pointerdown', o.away, true);
  globalThis.addEventListener?.('keydown', o.keys, true);
  globalThis.addEventListener?.('blur', o.close);
  m.focus?.();
  return m;
}

/** Is a context menu open (its element)? */
export const contextMenuOpen = () => open?.el ?? null;
