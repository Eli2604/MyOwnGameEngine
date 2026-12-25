/**
 * The player's weapon panel (FEAT-225): the weapon in your hands, its ammunition and its reload,
 * and the list to switch from: a button per weapon with its key (a click puts it in your hands
 * when the pointer is free). What it shows is player/playerHud.js weaponHudModel; its style is
 * the file's (src/files/rules/playerHud.json) with the player's changes (hudCss). The walker
 * (player/walk.js) makes it and fills it each frame; the editor's preview draws the same.
 */
import { PLAYER_HUD, hudCss } from './playerHud.js';

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

/** The panel's inner HTML for a model (weaponHudModel); the reload as a bar. */
export function weaponHudHtml(m) {
  const C = PLAYER_HUD.colours;
  const cur = m?.current;
  const col = cur ? { reload: C.reload, empty: C.empty, low: C.low }[cur.state] : null;
  const bar = cur?.reload?.reloading
    ? `<div style="height:4px;margin-top:3px;background:rgba(255,255,255,0.15);border-radius:2px;overflow:hidden"><div style="height:100%;width:${Math.round(cur.reload.k * 100)}%;background:${C.reload}"></div></div>`
    : '';
  const head = cur
    ? `<div><b>[${esc(cur.keyName)}] ${esc(cur.label)}</b>${cur.text ? ` <span${col ? ` style="color:${col}"` : ''}>${esc(cur.text)}</span>` : ''}</div>${bar}`
    : '';
  const btns = (m?.items ?? [])
    .map((w) => `<button type="button" data-weapon="${esc(w.id)}" title="${esc(w.label)}${w.ammo ? ' · ' + esc(w.ammo) : ''}" style="font:inherit;font-size:0.85em;padding:1px 5px;margin:3px 3px 0 0;border-radius:4px;cursor:pointer;background:${w.on ? C.on : 'rgba(255,255,255,0.08)'};color:${w.on ? '#1a1208' : 'inherit'};border:1px solid rgba(255,255,255,0.2)">${esc(w.keyName)} ${esc(w.label)}</button>`)
    .join('');
  return `${head}<div>${btns}</div>`;
}

/**
 * Make the panel (null without a document). onPick(id): a weapon's button clicked. Returns
 * { el, update(model), restyle(), show(bool), remove() }.
 */
export function makeWeaponHud(onPick, { parent = null, fixed = true } = {}) {
  if (typeof document === 'undefined') return null;
  const el = document.createElement('div');
  el.className = 'weaponHud';
  const restyle = () => Object.assign(el.style, hudCss({ fixed }));
  restyle();
  el.addEventListener('mousedown', (e) => e.stopPropagation());
  el.addEventListener('click', (e) => {
    const b = e.target.closest?.('button[data-weapon]');
    if (b) onPick?.(b.dataset.weapon);
  });
  (parent ?? document.body).appendChild(el);
  let last = '';
  return {
    el,
    update(model) {
      const html = weaponHudHtml(model);
      if (html !== last) el.innerHTML = last = html;
    },
    restyle,
    show(on) {
      el.style.display = on ? '' : 'none';
    },
    remove() {
      el.remove();
    },
  };
}
