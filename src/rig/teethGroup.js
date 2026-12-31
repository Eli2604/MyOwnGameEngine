import { FACE_FIELDS, FACE_KEYS, missingSlots, withToothMissing } from '../sim/faceSculpt.js';
import { TEETH_SET_IDS, STRIP_SLOTS, loadTeethSet } from '../people/body/teethSet.js';
import { TONGUE_SET_IDS, BASE_TONGUE, loadTongueSet } from '../people/body/tongueSet.js';
import { TEETH_PRESETS, BRACES_STYLES, EACH_KEYS, applyTeethPreset } from '../sim/teethVary.js';
import { h as el, slider as rangeRow } from '../ui/dom.js';

/**
 * The 🦷 Teeth group (WP-HUMANTEETH: one builder for the Rig's 😀 Face tab, rig/facePanel.js, and human.html's 🦷 teeth tab):
 * his teeth set (people/body/teethSet.js: a pirate's, an old man's, a vampire's…; its sliders and missing teeth cleared), his tongue
 * set, the sliders (shade, size, gaps; FEAT-376 crooked and uneven by his seed), every tooth missing or there (two rows of 16,
 * each from his right: the strip's 20 in face.missing, the molars behind them in face.missingBack; the set's shown until one is
 * toggled), FEAT-376 the presets (straight, crowded, gap-toothed, missing front tooth, braces), braces (a style), and the tooth
 * picked (from the list, or a click on it in his open mouth: the host's pickTooth) turned, shifted along the arch or out of it,
 * tipped, longer or shorter, missing or put back (sim/teethVary.js; sim/faceSculpt.js withToothMissing).
 *
 * teethControls(env) → an element. env: { face() (his face now), set(face, done, redraw) (shown; saved when done; the host's
 *   draw again when redraw), tooth ({ i }: the tooth picked, the set's slot 0..31, kept by the host), draw() (the host's draw
 *   again: a tooth picked from the list), tongue (default true: the tongue set's select too) }.
 * TEETH_FACE_KEYS   the face's keys the group sets (human.html: these copied onto every figure, his other looks kept)
 * toothLabel(slot)  'Upper 4 of 16 (his right first)'
 */
export const TEETH_FACE_KEYS = ['teeth', 'tongue', 'missing', 'missingBack', 'teethEach', 'braces', ...FACE_KEYS.filter((k) => FACE_FIELDS[k].group === 'teeth')];

export const toothLabel = (s) => `${s < 16 ? 'Upper' : 'Lower'} ${(s % 16) + 1} of 16 (his right first)`;

export function teethControls(env) {
  const face = () => env.face?.() ?? null;
  const set = (f, done = true, redraw = false) => env.set(f, done, redraw);
  const at = env.tooth ?? { i: STRIP_SLOTS[4] };
  const btn = (label, fn, title = '', on = false, id = '') => {
    const b = el('button', { type: 'button', textContent: label, title, className: on ? 'on' : '' });
    if (id) b.dataset.id = id;
    b.addEventListener('click', fn);
    return b;
  };
  // (a set or preset read before it is shown: its strip and slots known)
  const withSet = (next) => (next?.teeth ? loadTeethSet(next.teeth).then(() => set(next, true, true), () => {}) : set(next, true, true));
  const slider = (k) => {
    const D = FACE_FIELDS[k];
    const fmt = (v) => (D.min < 0 && v > 0 ? '+' : '') + v.toFixed(2);
    return rangeRow(D.label, { value: face()?.[k] ?? 0, min: D.min, max: D.max, step: 0.05, show: fmt, rowId: 'face-' + k, title: D.label, commit: true }, (v, done) => set({ ...(face() ?? {}), [k]: v }, done));
  };
  // (a teeth set: the strip's sliders and missing teeth its own)
  const teethPick = () => {
    const s = el('select');
    s.dataset.id = 'faceTeethSet';
    s.add(new Option('Human (base)', ''));
    for (const id of TEETH_SET_IDS) if (!id.endsWith('/human-adult')) s.add(new Option(id.split('/').pop(), id));
    s.value = face()?.teeth ?? '';
    s.addEventListener('change', () => {
      const { teeth: _t, missing: _m, missingBack: _b, teethShade: _s, teethSize: _z, teethGap: _g, ...rest } = face() ?? {};
      withSet(s.value ? { ...rest, teeth: s.value } : rest);
    });
    return el('label', { className: 'sl ag' }, el('span', { textContent: 'Teeth set' }), s);
  };
  // (a tongue set, FEAT-233 T9, people/body/tongueSet.js: its shape, colour and motions)
  const tonguePick = () => {
    const s = el('select');
    s.dataset.id = 'faceTongueSet';
    s.add(new Option('Human (base)', ''));
    for (const id of TONGUE_SET_IDS) if (id !== BASE_TONGUE) s.add(new Option(id.split('/').pop(), id));
    s.value = face()?.tongue ?? '';
    s.addEventListener('change', () => {
      const { tongue: _t, ...rest } = face() ?? {};
      const next = s.value ? { ...rest, tongue: s.value } : rest;
      if (s.value) loadTongueSet(s.value).then(() => set(next, true, true), () => {});
      else set(next, true, true);
    });
    return el('label', { className: 'sl ag' }, el('span', { textContent: 'Tongue set' }), s);
  };
  // (every tooth there or missing: two rows of 16 from his right; a strip tooth's id tooth-<0..19>, a molar's toothBack-<slot>)
  const grid = () => {
    const wrap = el('div');
    const miss = missingSlots(face());
    for (const [row, from] of [['Upper', 0], ['Lower', 16]]) {
      const r = el('div', { className: 'row' });
      r.append(el('span', { textContent: row, style: 'width:44px;font-size:12px' }));
      for (let i = from; i < from + 16; i++) {
        const gone = miss.has(i), k = STRIP_SLOTS.indexOf(i);
        const b = btn(gone ? '·' : k >= 0 ? '▮' : '▪', () => set(withToothMissing(face(), i, !gone), true, true), `${toothLabel(i)}${k < 0 ? ', a molar' : ''}: ${gone ? 'missing' : 'there'}`, gone, k >= 0 ? 'tooth-' + k : 'toothBack-' + i);
        b.style.cssText = 'width:16px;padding:0 1px' + (i === at.i ? ';outline:1px solid #e8a33d' : '');
        r.append(b);
      }
      wrap.append(r);
    }
    return wrap;
  };
  // (FEAT-376) the presets, braces, and the tooth picked: turned, shifted, tipped, longer or shorter, missing
  const vary = () => {
    const wrap = el('div');
    const pr = el('div', { className: 'row' });
    for (const [k, P] of Object.entries(TEETH_PRESETS)) pr.append(btn(P.label, () => withSet(applyTeethPreset(face(), k)), 'His teeth: ' + P.label.toLowerCase(), false, 'teethPreset-' + k));
    const br = el('select');
    br.dataset.id = 'faceBraces';
    br.add(new Option('None', ''));
    for (const [k, S] of Object.entries(BRACES_STYLES)) br.add(new Option(S.label, k));
    br.value = face()?.braces ?? '';
    br.addEventListener('change', () => set({ ...(face() ?? {}), braces: br.value || undefined }, true, true));
    const pick = el('select');
    pick.dataset.id = 'faceToothPick';
    for (let s = 0; s < 32; s++) pick.add(new Option(toothLabel(s), String(s)));
    pick.value = String(at.i);
    pick.addEventListener('change', () => ((at.i = +pick.value), env.draw?.()));
    const i = at.i, own = face()?.teethEach?.[i] ?? {};
    // (WP-HUMANLABUX: short labels, so the rows line up in one column (human.html's 🦷 teeth tab, the Rig's grid); the whole
    // meaning in each row's tooltip)
    const LBL = { turn: 'Turned', along: 'Along arch', out: 'Out / in', tilt: 'Tipped', len: 'Length' };
    const TIP = { turn: 'Turned about its long axis', along: 'Along the arch (away from the middle +)', out: 'Out (+) or in (-)', tilt: 'Tipped (its tip out +)', len: 'Shorter .. longer' };
    const each = EACH_KEYS.map((q) => rangeRow(LBL[q], { value: own[q] ?? 0, min: -1, max: 1, step: 0.05, show: (v) => (v > 0 ? '+' : '') + v.toFixed(2), rowId: 'tooth-' + q, title: TIP[q], commit: true }, (v, done) => {
      const E = { ...(face()?.teethEach ?? {}) };
      E[i] = { ...(E[i] ?? {}), [q]: v };
      set({ ...(face() ?? {}), teethEach: E }, done);
    }));
    const gone = missingSlots(face()).has(i);
    wrap.append(el('div', { className: 'lab', textContent: 'Presets' }), pr, el('label', { className: 'sl ag' }, el('span', { textContent: 'Braces' }), br),
      el('div', { className: 'lab', textContent: 'A tooth of his own (click one in his open mouth, or the list)' }), el('label', { className: 'sl ag' }, el('span', { textContent: 'Tooth' }), pick), ...each,
      el('div', { className: 'row' }, btn(gone ? '▮ Put it back' : '· Missing', () => set(withToothMissing(face(), i, !gone), true, true), 'This tooth missing or there', gone, 'toothMissing'),
        btn('↺ This tooth', () => {
          const E = { ...(face()?.teethEach ?? {}) };
          delete E[i];
          set({ ...(face() ?? {}), teethEach: E }, true, true);
        }, 'This tooth as it grows (his set\'s)', false, 'toothReset')));
    return wrap;
  };
  const box = el('div');
  box.dataset.id = 'teethControls';
  box.append(teethPick());
  if (env.tongue !== false) box.append(tonguePick());
  for (const k of FACE_KEYS) if (FACE_FIELDS[k].group === 'teeth') box.append(slider(k));
  box.append(el('div', { className: 'lab', textContent: 'Missing teeth (▮ a front tooth, ▪ a molar, · missing)' }), grid(), vary());
  return box;
}

/** (human.html) the group's keys of face `from` laid on face `to` (a key from lacks: taken off): another figure given the same teeth. */
export function withTeethOf(to, from) {
  const o = { ...(to ?? {}) };
  for (const k of TEETH_FACE_KEYS) {
    if (from?.[k] === undefined) delete o[k];
    else o[k] = from[k];
  }
  return o;
}
