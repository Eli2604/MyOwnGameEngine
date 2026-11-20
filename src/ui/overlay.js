/**
 * A large overlay over the view (PLAN3 V): the skill tree, the animations, the agent designer open
 * in one of these, at a size to work with, instead of squeezed into the side panel. Esc, the ✕ or
 * a click beside it closes it. openOverlay({ title, subtitle, mount(body, close), onClose, wide, dock })
 * → { close, body, panel }. dock 'left': down the left of the view, nothing over the rest (no
 * dimming, the view keeps the mouse: the Rig's figure stays in sight beside it, live, and can be
 * turned round); only the ✕ or Esc close it then. Its panel is opaque: nothing under it (the Rig's
 * side panel, the view) shows through.
 */
let current = null;

export function openOverlay({ title = '', subtitle = '', mount, onClose = null, wide = false, dock = null } = {}) {
  current?.close();
  const back = document.createElement('div');
  back.className = 'ov-back' + (dock === 'left' ? ' dock' : '');
  const panel = document.createElement('div');
  panel.className = 'ov-panel' + (wide ? ' wide' : '') + (dock === 'left' ? ' dock' : '');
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
  head.append(h, sub, x);
  const body = document.createElement('div');
  body.className = 'ov-body';
  panel.append(head, body);
  back.append(panel);
  document.body.append(back);
  const key = (e) => {
    if (e.code === 'Escape') {
      e.stopPropagation();
      close();
    }
  };
  const close = () => {
    if (!back.isConnected) return;
    back.remove();
    window.removeEventListener('keydown', key, true);
    if (current?.back === back) current = null;
    onClose?.();
  };
  x.addEventListener('click', close);
  back.addEventListener('mousedown', (e) => e.target === back && close());
  window.addEventListener('keydown', key, true);
  current = { back, close, body, panel };
  mount?.(body, close);
  return current;
}

/** Its styles (once). */
if (typeof document !== 'undefined' && !document.getElementById('ov-style')) {
  const st = document.createElement('style');
  st.id = 'ov-style';
  st.textContent = `
.ov-back { position: fixed; inset: 0; z-index: 60; background: rgba(6, 8, 10, 0.5); display: flex; align-items: center; justify-content: center; backdrop-filter: blur(2px); }
.ov-panel { width: min(980px, calc(100vw - 32px)); height: min(760px, calc(100vh - 32px)); display: flex; flex-direction: column; background: rgb(22, 24, 28); border: 1px solid rgba(255, 255, 255, 0.12); border-radius: 12px; color: #e8e8e8; font: 14px/1.45 system-ui, sans-serif; box-shadow: 0 20px 60px rgba(0, 0, 0, 0.5); }
.ov-panel.wide { width: min(1240px, calc(100vw - 32px)); }
.ov-head { display: flex; align-items: baseline; gap: 12px; padding: 14px 18px; border-bottom: 1px solid rgba(255, 255, 255, 0.08); }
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
@media (max-width: 600px) { .ov-panel { height: calc(100vh - 16px); } .ov-panel.dock { width: calc(100vw - 32px); } }
`;
  document.head.append(st);
}
