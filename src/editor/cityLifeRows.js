/**
 * The ⛰ Terrain panel's City life rows (FEAT-247 (6), (9)): the place's city's own settings, kept in the scene (its
 * place's `city`: world/life/cityLifeSettings.js): where its cars become flow (m from the camera), its buses' hours
 * and interval (first, last, every; off: no timetable, 20 s at each stop). One undo step each; the world built again.
 * The assistant sets the same (getCityLife, setCityLife: editor/assistantCityTraffic.js).
 */
import { el } from '../ui/dom.js';
import { readCityLife, writeCityLife } from '../world/life/cityLifeSettings.js';

export function cityLifeRows(mode) {
  const ed = mode.ed;
  const S = ed.ctx.scene;
  const L = readCityLife(S);
  if (!L) return [];
  const set = (patch) => {
    ed.snapshot();
    try {
      writeCityLife(S, patch);
      mode.cityLifeNote = '';
    } catch (e) {
      ed.undo?.pop?.();
      mode.cityLifeNote = `⚠ ${e.message}`;
    }
    ed.rebuild();
    mode.refresh();
  };
  const input = (type, value, title, onchange, extra = {}) => el('input', { type, value: value ?? '', title, style: 'width:5.5em', onchange: (e) => onchange(e.target.value), ...extra });
  const B = L.buses;
  const rows = [
    el('div', { class: 'lab' }, '🏙 City life'),
    el('div', { class: 'row' }, el('span', {}, 'Cars as flow beyond (m) '), input('number', L.flowNear, `Its ordinary cars further than this from the camera run as flow (the far model): ${L.range[0]}–${L.range[1]} m${L.flowNearDefault ? '; now the default' : ''}`, (v) => set({ flowNear: v === '' ? null : +v }), { min: L.range[0], max: L.range[1], step: 10 }), el('button', { title: 'The default again (the rules file’s)', onclick: () => set({ flowNear: null }) }, '↺')),
  ];
  if (B) {
    rows.push(el('div', { class: 'row' }, el('label', {}, el('input', { type: 'checkbox', checked: B.on, onchange: (e) => set({ timetable: e.target.checked }) }), ' Buses on a timetable')));
    if (B.on)
      rows.push(
        el('div', { class: 'row' }, el('span', {}, 'From '), input('time', B.first, 'The first bus', (v) => set({ buses: { first: v } })), el('span', {}, ' to '), input('time', B.last, 'The last bus', (v) => set({ buses: { last: v } })), el('span', {}, ' every (min) '), input('number', B.every, 'Minutes between buses', (v) => set({ buses: { every: +v } }), { min: 1, step: 5 })),
      );
  }
  if (mode.cityLifeNote) rows.push(el('p', { class: 'hint' }, mode.cityLifeNote));
  return rows;
}
