/**
 * 🎯 Your weapons (FEAT-225), on the 🚗 Vehicles page (editor/vehiclePage.js: "On foot"): the weapons
 * you can hold in the walk-through, each with its key (click it, press a key: another weapon that had
 * it gets the old one), the weapon panel's style (align, bottom, size, colours) and a preview of the
 * panel as the walker draws it (player/weaponHud.js). What it shows is player/playerHud.js
 * playerHudConfig (node-tested); the changes are kept per browser (localStorage fireSim.playerHud)
 * over src/files/rules/playerHud.json.
 */
import { playerHudConfig, setPlayerHud, setPlayerKey, resetPlayerHud, resetPlayerKeys, hudCss, HUD_PLACES, PLAYER_HUD } from '../player/playerHud.js';
import { weaponHudHtml } from '../player/weaponHud.js';
import { PLAYER_KIT } from '../ai/swim.js';

/** The kit the page shows the list for: the firefighter's own with the file's editorKit over it (a sidearm: every gun slot seen). */
const pageKit = () => ({ ...PLAYER_KIT, ...PLAYER_HUD.editorKit });

/** Fill panel (the settings) and preview (the panel as drawn) with the weapons' page. */
export function renderWeaponPage(panel, preview) {
  const cfg = playerHudConfig(pageKit());
  const el = (tag, props = {}, ...kids) => {
    const e = document.createElement(tag);
    Object.assign(e, props);
    e.append(...kids);
    return e;
  };
  const redraw = () => renderWeaponPage(panel, preview);

  // the preview: the walker's panel, placed in the preview box
  preview.replaceChildren();
  preview.removeAttribute('style');
  const box = el('div', { className: 'weaponHud' });
  Object.assign(box.style, hudCss({ fixed: false }));
  box.innerHTML = weaponHudHtml(cfg.preview);
  preview.style.minHeight = `${Math.max(120, cfg.hud.bottom + 90)}px`;
  preview.append(box);

  panel.replaceChildren(el('h3', { textContent: '🎯 Your weapons  (on foot)' }));
  panel.append(el('h4', { textContent: 'HUD layout' }));
  const row = (label, input) => panel.append(el('label', {}, document.createTextNode(label), input));
  const sel = el('select');
  for (const p of HUD_PLACES) sel.append(el('option', { value: p, textContent: p }));
  sel.value = cfg.hud.align;
  sel.addEventListener('change', () => (setPlayerHud({ align: sel.value }), redraw()));
  row('Align', sel);
  for (const [k, label] of [['bottom', 'Bottom (px)'], ['size', 'Size (px)']]) {
    const [a, b] = PLAYER_HUD.limits[k];
    const inp = el('input', { type: 'number', min: String(a), max: String(b), value: String(cfg.hud[k]) });
    inp.addEventListener('change', () => (setPlayerHud({ [k]: +inp.value }), redraw()));
    row(label, inp);
  }
  for (const [k, label] of [['color', 'Text colour'], ['background', 'Background'], ['border', 'Border']]) {
    const inp = el('input', { type: 'text', value: cfg.hud[k] });
    inp.addEventListener('change', () => (setPlayerHud({ [k]: inp.value }), redraw()));
    row(label, inp);
  }
  const resetH = el('button', { textContent: 'Reset HUD' });
  resetH.addEventListener('click', () => (resetPlayerHud(), redraw()));
  const resetK = el('button', { textContent: 'Reset keys' });
  resetK.addEventListener('click', () => (resetPlayerKeys(), redraw()));
  panel.append(el('div', { className: 'btns' }, resetH, resetK));

  panel.append(el('h4', { textContent: 'Weapons and their keys' }));
  for (const w of cfg.weapons) {
    const keyBtn = el('button', { textContent: w.keyName });
    keyBtn.dataset.weapon = w.id;
    if (w.changed) keyBtn.classList.add('on');
    keyBtn.addEventListener('click', () => {
      keyBtn.textContent = 'Press a key…';
      keyBtn.classList.add('on');
      const handler = (e) => {
        e.preventDefault();
        e.stopPropagation();
        window.removeEventListener('keydown', handler, true);
        if (e.code !== 'Escape') setPlayerKey(w.id, e.code);
        redraw();
      };
      window.addEventListener('keydown', handler, true);
    });
    const name = el('span', { textContent: w.label + (w.carried ? '' : ' (when the scene gives it)') });
    const def = el('span', { textContent: `(${w.defaultName})` });
    def.style.cssText = 'color:#a9a6a0;font-size:11px';
    panel.append(el('div', { className: 'keyrow' }, name, keyBtn, def));
  }
}
