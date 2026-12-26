import { h as el, slider } from '../ui/dom.js';
import { JEWEL_KINDS, JEWEL_METALS, jewelOfKind, jewelEntry, jewelName, pointLabel, withJewel } from '../sim/headJewellery.js';
import { FACE_SCARS, SCAR_MAX, normalizeFaceScars } from '../sim/faceScars.js';

/**
 * The head jewellery and the face's scars chosen per person (FEAT-368, WP-JEWEL): the Rig's face lab (rig/faceTest.js, the 😀
 * Face tab's 🎬 Face test) and the Agent tab's 💍 Jewellery group (rig/agentKitPanel.js) draw these blocks; faces.html has a
 * small picker of its own over the same tables.
 *  - **Jewellery**: a model of each kind (earrings, ear, nose, brow, lip, neck, wrist, arm, finger: src/files/rules/
 *    headJewellery.json kinds; the kit's old single objects among them by their old ids) or none, and the metal (his looks'
 *    metal: over each model's own; 'own' the models' own). A kind worn at one of several points (a ring on a finger's
 *    segment, a bracelet on a wrist, a band on an upper arm) has a Where select (data-id hj-<kind>-at) beside it: the
 *    model then set there only;
 *  - **Scars on the face**: up to SCAR_MAX, each placed (across, up), sized (length, width), turned and aged (fresh red ..
 *    pale silver): looks.face.scars (sim/faceScars.js).
 *
 *   jewelPickers({ looks(), setLook(key, value) }) → an element: a select a kind (data-id hj-<kind>; hj-<kind>-at its point) and the metal (hj-metal)
 *   scarEditor({ looks(), setLook(key, value), redraw() }) → an element: each scar's sliders (data-id fs-<i>-<field>), + Add (fs-add)
 */
const RG = FACE_SCARS.range, DEF = FACE_SCARS.defaults;

export function jewelPickers(env) {
  const box = el('div', { className: 'hjPick' });
  box.dataset.id = 'headJewels';
  const L = env.looks?.() ?? {};
  for (const [kind, K] of Object.entries(JEWEL_KINDS)) {
    const s = el('select');
    s.dataset.id = 'hj-' + kind;
    s.add(new Option('None', ''));
    for (const id of K.models) s.add(new Option(jewelName(id), id));
    // (a kind of several points: the Where select picks one, the model shown and set there)
    let at = null;
    const show = () => {
      s.value = jewelEntry(jewelOfKind(env.looks?.()?.jewellery ?? L.jewellery, kind, at)).id ?? '';
      if (!K.models.includes(s.value)) s.value = '';
    };
    if (K.points?.length) {
      const w = el('select');
      w.dataset.id = `hj-${kind}-at`;
      for (const p of K.points) w.add(new Option(pointLabel(p), p));
      at = K.points[0];
      w.value = at;
      w.addEventListener('change', () => {
        at = w.value;
        show();
      });
      box.append(el('label', { className: 'sl ag' }, el('span', { textContent: K.label + ': where' }), w));
    }
    show();
    s.addEventListener('change', () => env.setLook?.('jewellery', withJewel(env.looks?.()?.jewellery, kind, s.value, at) ?? undefined));
    box.append(el('label', { className: 'sl ag' }, el('span', { textContent: K.label }), s));
  }
  const m = el('select');
  m.dataset.id = 'hj-metal';
  m.add(new Option('Each its own', ''));
  for (const [k, label] of Object.entries(JEWEL_METALS)) m.add(new Option(label, k));
  m.value = JEWEL_METALS[L.metal] ? L.metal : '';
  m.addEventListener('change', () => env.setLook?.('metal', m.value || undefined));
  box.append(el('label', { className: 'sl ag' }, el('span', { textContent: 'Metal' }), m));
  return box;
}

const FIELDS = [
  ['x', 'Across (his left +)', 0.001, (v) => (v * 100).toFixed(1) + ' cm'],
  ['y', 'Up (from the eyes)', 0.001, (v) => (v * 100).toFixed(1) + ' cm'],
  ['len', 'Length', 0.001, (v) => (v * 100).toFixed(1) + ' cm'],
  ['w', 'Width', 0.0001, (v) => (v * 1000).toFixed(1) + ' mm'],
  ['rot', 'Turn', 1, (v) => v + '°'],
  ['age', 'Age (fresh .. old)', 0.05, (v) => (v < 0.25 ? 'fresh ' : v < 0.7 ? 'healing ' : 'old ') + v.toFixed(2)],
];
/** A new scar's place: down the left cheek, then each next one a little lower. */
const newScar = (n) => ({ x: 0.045, y: -0.02 - 0.012 * n, len: DEF.len, w: DEF.w, rot: 70, age: DEF.age });

export function scarEditor(env) {
  const box = el('div', { className: 'fsEdit' });
  box.dataset.id = 'faceScars';
  const face = () => env.looks?.()?.face ?? {};
  const list = () => normalizeFaceScars(face().scars) ?? [];
  const put = (scars, redraw = false) => {
    const f = { ...face() };
    const S = normalizeFaceScars(scars);
    if (S) f.scars = S;
    else delete f.scars;
    env.setLook?.('face', f);
    if (redraw) env.redraw?.();
  };
  const S = list();
  S.forEach((s, i) => {
    const d = el('div', { className: 'fsOne' });
    d.append(el('b', { textContent: `Scar ${i + 1}` }));
    for (const [k, label, step, show] of FIELDS) {
      d.append(slider(label, { value: s[k], min: RG[k][0], max: RG[k][1], step, show, rowId: `fs-${i}-${k}` }, (v) => {
        const all = list();
        if (!all[i]) return;
        all[i] = { ...all[i], [k]: v };
        // (moved by its sliders: the depth it was clicked at let go, the front-most skin there)
        if (k === 'x' || k === 'y') delete all[i].z;
        put(all);
      }));
    }
    const rm = el('button', { type: 'button', textContent: '✕ Remove', title: 'This scar taken away' });
    rm.dataset.id = `fs-${i}-remove`;
    rm.addEventListener('click', () => put(list().filter((_, j) => j !== i), true));
    d.append(rm);
    box.append(d);
  });
  const add = el('button', { type: 'button', textContent: '+ Add a scar', title: `A scar on his face (at most ${SCAR_MAX}): placed, sized, turned and aged by its sliders`, disabled: S.length >= SCAR_MAX });
  add.dataset.id = 'fs-add';
  add.addEventListener('click', () => put([...list(), newScar(list().length)], true));
  box.append(add, el('p', { className: 'hint', textContent: 'Drawn close up on the realistic head (its fine skin detail); the body\'s scars that cross the face show there too.' }));
  return box;
}
