import { h as el, slider } from '../ui/dom.js';
import { JEWEL_KINDS, JEWEL_METALS, JEWEL_LAYERS, jewelOfKind, jewelEntry, jewelName, jewelModelOf, entryPoints, hasLayer, pointLabel, withJewel, withJewelLayer } from '../sim/headJewellery.js';
import { FACE_SCARS, SCAR_MAX, normalizeFaceScars } from '../sim/faceScars.js';

/**
 * The head jewellery and the face's scars chosen per person (FEAT-368, WP-JEWEL): the Rig's face lab (rig/faceTest.js, the 😀
 * Face tab's 🎬 Face test) and the Agent tab's 💍 Jewellery group (rig/agentKitPanel.js) draw these blocks; faces.html has a
 * small picker of its own over the same tables.
 *  - **Jewellery**: a model of each kind (earrings, ear, nose, brow, lip, neck, wrist, arm, finger: src/files/rules/
 *    headJewellery.json kinds; the kit's old single objects among them by their old ids) or none, and the metal (his looks'
 *    metal: over each model's own; 'own' the models' own). A kind worn at one of several points (a ring on a finger's
 *    segment, a bracelet on a wrist, a band on an upper arm) has a Where select (data-id hj-<kind>-at) beside it: the
 *    model then set there only. Several of a kind worn at once (a different ring on each finger, several on a hand: FEAT-368,
 *    WP-JEWEL3) listed under it (data-id hj-<kind>-worn): each its model and place, a click picks its place, ✕ takes it
 *    off (hj-<kind>-off-<point>); the Where select opens on the first place one is worn;
 *  - **Over or under the clothes** (FEAT-368, WP-JEWEL3): a kind with a layer (necklaces, bracelets, arm bands:
 *    headJewellery.json layers) has a select (hj-<kind>-layer) for the piece shown: over the clothes (on them), under
 *    them (tucked: hidden where they cover it) or its kind's way;
 *  - **Scars on the face**: up to SCAR_MAX, each placed (across, up), sized (length, width), turned and aged (fresh red ..
 *    pale silver): looks.face.scars (sim/faceScars.js).
 *
 *   jewelPickers({ looks(), setLook(key, value) }) → an element: a select a kind (data-id hj-<kind>; hj-<kind>-at its point;
 *                     hj-<kind>-layer over or under; hj-<kind>-worn the pieces worn) and the metal (hj-metal)
 *   scarEditor({ looks(), setLook(key, value), redraw() }) → an element: each scar's sliders (data-id fs-<i>-<field>), + Add (fs-add)
 */
const RG = FACE_SCARS.range, DEF = FACE_SCARS.defaults;

export function jewelPickers(env) {
  const box = el('div', { className: 'hjPick' });
  box.dataset.id = 'headJewels';
  const L = env.looks?.() ?? {};
  // (his list as it is now: none once the last is taken off)
  const list = () => (env.looks ? env.looks()?.jewellery : L.jewellery);
  const listOf = (v) => (Array.isArray(v) ? v : typeof v === 'string' ? v.split(/[ ,]+/).filter(Boolean) : []);
  for (const [kind, K] of Object.entries(JEWEL_KINDS)) {
    const s = el('select');
    s.dataset.id = 'hj-' + kind;
    s.add(new Option('None', ''));
    for (const id of K.models) s.add(new Option(jewelName(id), id));
    // (over or under his clothes: the piece shown, FEAT-368 WP-JEWEL3)
    let ly = null;
    if (hasLayer(kind)) {
      ly = el('select');
      ly.dataset.id = `hj-${kind}-layer`;
      const LB = JEWEL_LAYERS.labels ?? {};
      ly.add(new Option(`${LB[''] ?? 'Its kind\'s way'} (${(LB[JEWEL_LAYERS.kinds[kind]] ?? JEWEL_LAYERS.kinds[kind]).toLowerCase()})`, ''));
      for (const k of ['over', 'under']) ly.add(new Option(LB[k] ?? k, k));
    }
    // (a kind of several points: the Where select picks one, the model shown and set there)
    let at = null, w = null;
    const show = () => {
      const e = jewelOfKind(list(), kind, at);
      s.value = jewelEntry(e).id ?? '';
      if (!K.models.includes(s.value)) s.value = '';
      if (ly) {
        ly.value = (e && jewelEntry(e).layer) || '';
        ly.disabled = !e;
      }
    };
    // (the kind's pieces worn now, each at its place: several rings at once, a different model on each finger)
    const worn = K.points?.length ? el('div', { className: 'hjWorn' }) : null;
    const showWorn = () => {
      if (!worn) return;
      worn.replaceChildren();
      worn.dataset.id = `hj-${kind}-worn`;
      for (const e of listOf(list())) {
        const E = jewelEntry(e);
        if (jewelModelOf(E.id)?.kind !== kind) continue;
        for (const p of entryPoints(E)) {
          const pick = el('button', { type: 'button', className: 'hjAt', textContent: `${jewelName(E.id)}: ${pointLabel(p)}${E.layer ? ' (' + E.layer + ')' : ''}`, title: 'Its place picked in the Where list' });
          pick.addEventListener('click', () => {
            at = p;
            if (w) w.value = p;
            show();
          });
          const off = el('button', { type: 'button', textContent: '✕', title: 'Taken off' });
          off.dataset.id = `hj-${kind}-off-${p}`;
          off.addEventListener('click', () => put(withJewel(list(), kind, '', p)));
          worn.append(el('div', { className: 'hjOne' }, pick, off));
        }
      }
    };
    const put = (v) => {
      env.setLook?.('jewellery', v ?? undefined);
      show();
      showWorn();
    };
    if (K.points?.length) {
      w = el('select');
      w.dataset.id = `hj-${kind}-at`;
      for (const p of K.points) w.add(new Option(pointLabel(p), p));
      // (opened on the first place one of the kind is worn)
      const first = listOf(list()).map((e) => jewelEntry(e)).find((E) => jewelModelOf(E.id)?.kind === kind && entryPoints(E).some((p) => K.points.includes(p)));
      at = first ? entryPoints(first).find((p) => K.points.includes(p)) : K.points[0];
      w.value = at;
      w.addEventListener('change', () => {
        at = w.value;
        show();
      });
      box.append(el('label', { className: 'sl ag' }, el('span', { textContent: K.label + ': where' }), w));
    }
    show();
    s.addEventListener('change', () => put(withJewel(list(), kind, s.value, at)));
    box.append(el('label', { className: 'sl ag' }, el('span', { textContent: K.label }), s));
    if (ly) {
      ly.addEventListener('change', () => put(withJewelLayer(list(), kind, at, ly.value)));
      box.append(el('label', { className: 'sl ag' }, el('span', { textContent: K.label + ': worn' }), ly));
    }
    if (worn) {
      showWorn();
      box.append(worn);
    }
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
