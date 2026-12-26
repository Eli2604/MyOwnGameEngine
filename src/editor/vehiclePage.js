import { RIDE_GROUPS, RIDES, rideConfig, setRideHud, setRideKey, resetRide, hudCss, HUD_PLACES, keysetLine } from '../player/rideHud.js';
import { renderWeaponPage } from './weaponPage.js';

/** On foot: your weapons (editor/weaponPage.js, FEAT-225), listed before the vehicles. */
const PLAYER = 'player';

const CSS = `
.vehst{position:absolute;inset:0;display:grid;grid-template-columns:220px 1fr 320px;gap:12px;padding:12px;box-sizing:border-box;background:#15181a;color:#eceae6;font:13px/1.4 system-ui,sans-serif}
.vehst .veh-list{overflow:auto;border-right:1px solid rgba(255,255,255,.1);padding-right:8px}
.vehst .veh-list h4{margin:10px 0 4px;color:#a9a6a0;font-size:12px}
.vehst .veh-list button{display:block;width:100%;text-align:left;background:#2a2c30;color:#eceae6;border:0;border-radius:4px;padding:6px 8px;margin:2px 0;cursor:pointer}
.vehst .veh-list button.on{background:color-mix(in srgb,#ff9800 25%,transparent);box-shadow:inset 0 0 0 1px #ff9800}
.vehst .veh-panel{overflow:auto;padding-right:8px}
.vehst .veh-panel h3{margin:0 0 8px}
.vehst .veh-panel h4{margin:12px 0 4px;color:#ff9800}
.vehst .veh-panel label{display:grid;grid-template-columns:1fr 1.4fr;gap:6px;align-items:center;margin:4px 0}
.vehst .veh-panel input,.vehst .veh-panel select{background:#2a2c30;color:#eceae6;border:0;border-radius:4px;padding:3px 5px;font:inherit;min-width:0}
.vehst .veh-panel .keyrow{display:grid;grid-template-columns:1fr auto auto;gap:6px;align-items:center;margin:3px 0}
.vehst .veh-panel .keyrow button{background:#2a2c30;color:#eceae6;border:0;border-radius:4px;padding:3px 8px;cursor:pointer}
.vehst .veh-panel .keyrow button.on{background:#ff9800;color:#1a1208}
.vehst .veh-panel .btns{display:flex;gap:6px;margin-top:10px}
.vehst .veh-panel .btns button{background:#2a2c30;color:#eceae6;border:0;border-radius:4px;padding:6px 10px;cursor:pointer}
.vehst .veh-preview{position:relative;border:1px solid rgba(255,255,255,.1);border-radius:6px;min-height:120px;align-self:start;margin-top:40px}
`;

export function mountVehicles(root, opts = {}) {
  root.classList.add('vehst');
  if (!document.getElementById('vehst-css')) {
    const st = document.createElement('style');
    st.id = 'vehst-css';
    st.textContent = CSS;
    document.head.append(st);
  }
  const list = document.createElement('div');
  list.className = 'veh-list';
  const panel = document.createElement('div');
  panel.className = 'veh-panel';
  const preview = document.createElement('div');
  preview.className = 'veh-preview';
  root.append(list, panel, preview);

  let selected = (opts.initial && (RIDES[opts.initial] || opts.initial === PLAYER)) ? opts.initial : 'car';

  function updatePreview() {
    if (selected === PLAYER) return;
    preview.removeAttribute('style');
    preview.replaceChildren();
    const R = RIDES[selected];
    const style = hudCss(R.theme, selected, { fixed: false });
    Object.assign(preview.style, style);
    preview.textContent = `${R.name}\\n${keysetLine(selected)}`;
  }

  function renderList() {
    list.replaceChildren();
    for (const [group, ids] of [['On foot', [PLAYER]], ...RIDE_GROUPS]) {
      const h = document.createElement('h4');
      h.textContent = group;
      list.append(h);
      for (const id of ids) {
        const b = document.createElement('button');
        b.textContent = id === PLAYER ? '🎯 Your weapons' : RIDES[id].name;
        b.dataset.id = id;
        if (id === selected) b.classList.add('on');
        b.addEventListener('click', () => select(id));
        list.append(b);
      }
    }
  }

  function captureKey(actionId, btn) {
    btn.textContent = 'Press a key…';
    btn.classList.add('on');
    const handler = (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.code !== 'Escape') setRideKey(selected, actionId, e.code);
      window.removeEventListener('keydown', handler, true);
      btn.classList.remove('on');
      renderPanel();
      updatePreview();
    };
    window.addEventListener('keydown', handler, true);
  }

  function renderPanel() {
    if (selected === PLAYER) return renderWeaponPage(panel, preview);
    panel.replaceChildren();
    const cfg = rideConfig(selected);
    const title = document.createElement('h3');
    title.textContent = `${cfg.name}  (${cfg.group})`;
    panel.append(title);

    const hudH = document.createElement('h4');
    hudH.textContent = 'HUD layout';
    panel.append(hudH);

    // align
    const alignRow = document.createElement('label');
    const alignSel = document.createElement('select');
    for (const p of HUD_PLACES) {
      const o = document.createElement('option');
      o.value = p; o.textContent = p;
      alignSel.append(o);
    }
    alignSel.value = cfg.hud.align;
    alignSel.addEventListener('change', () => { setRideHud(selected, { align: alignSel.value }); updatePreview(); });
    alignRow.append(document.createTextNode('Align'), alignSel);
    panel.append(alignRow);

    // bottom
    const bottomRow = document.createElement('label');
    const bottomIn = document.createElement('input');
    bottomIn.type = 'number'; bottomIn.min = '0'; bottomIn.max = '400'; bottomIn.value = String(cfg.hud.bottom);
    bottomIn.addEventListener('change', () => { setRideHud(selected, { bottom: +bottomIn.value }); updatePreview(); });
    bottomRow.append(document.createTextNode('Bottom (px)'), bottomIn);
    panel.append(bottomRow);

    // size
    const sizeRow = document.createElement('label');
    const sizeIn = document.createElement('input');
    sizeIn.type = 'number'; sizeIn.min = '8'; sizeIn.max = '24'; sizeIn.value = String(cfg.hud.size);
    sizeIn.addEventListener('change', () => { setRideHud(selected, { size: +sizeIn.value }); updatePreview(); });
    sizeRow.append(document.createTextNode('Size (px)'), sizeIn);
    panel.append(sizeRow);

    // colors
    for (const [key, label] of [['color', 'Text colour'], ['background', 'Background'], ['border', 'Border']]) {
      const row = document.createElement('label');
      const inp = document.createElement('input');
      inp.type = 'text'; inp.value = cfg.hud[key];
      inp.addEventListener('change', () => { setRideHud(selected, { [key]: inp.value }); updatePreview(); });
      row.append(document.createTextNode(label), inp);
      panel.append(row);
    }

    const btns = document.createElement('div');
    btns.className = 'btns';
    const resetHud = document.createElement('button');
    resetHud.textContent = 'Reset HUD';
    resetHud.addEventListener('click', () => { resetRide(selected); renderPanel(); updatePreview(); });
    const resetKeys = document.createElement('button');
    resetKeys.textContent = 'Reset keys';
    resetKeys.addEventListener('click', () => { resetRide(selected); renderPanel(); updatePreview(); });
    btns.append(resetHud, resetKeys);
    panel.append(btns);

    // keys
    const keysH = document.createElement('h4');
    keysH.textContent = 'Button mappings';
    panel.append(keysH);
    for (const a of cfg.actions) {
      const row = document.createElement('div');
      row.className = 'keyrow';
      const lab = document.createElement('span');
      lab.textContent = a.label;
      const keyBtn = document.createElement('button');
      keyBtn.textContent = a.keyName;
      keyBtn.dataset.action = a.id;
      if (a.changed) keyBtn.classList.add('on');
      keyBtn.addEventListener('click', () => captureKey(a.id, keyBtn));
      const def = document.createElement('span');
      def.textContent = `(${a.defaultName})`;
      def.style.color = '#a9a6a0';
      def.style.fontSize = '11px';
      row.append(lab, keyBtn, def);
      panel.append(row);
    }
  }

  function select(id) {
    if (!RIDES[id] && id !== PLAYER) return;
    selected = id;
    renderList();
    renderPanel();
    updatePreview();
    opts.onVehicle?.(id);
  }

  renderList();
  renderPanel();
  updatePreview();

  return {
    show() { root.hidden = false; },
    hide() { root.hidden = true; },
    select,
    get selected() { return selected; },
  };
}
