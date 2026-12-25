import { h as el, slider as rangeRow } from '../ui/dom.js';
import { normalizeBody, POSTURE_FIELDS, POSTURE_KEYS, ASYM_FIELDS, ASYM_KEYS } from '../sim/body.js';
import { FAT_REGIONS, FAT_KEYS, FAT_RANGE, layersOf } from '../sim/bodyLayers.js';
import { MUSCLE_GROUPS, MUSCLE_GROUP_KEYS, groupOf, setGroup, buildOf, setBuild, setBodyFat, setFatRegion, setAge, setPosture, DESIGNS, DESIGN_KEYS, designBody, randomBody, LAYER_VIEWS, LAYER_VIEW_KEYS, physicsText, jiggleAmount } from '../sim/bodyDesign.js';
import { voiceFromBody } from '../audio/voice.js';
import { AGE_YEARS, yearsOf, ageOf } from '../sim/ageYears.js';

/**
 * The Rig's body design (PLAN3 FH; the Agent tab's Body section, rig/bodyPanel.js, and the sculpt mode's Body tab,
 * rig/sculptPanel.js: one block, the same in both): a human's body designed from the inside out, shown on the stage's
 * figure as it is set and saved with the agent (his \`body\`: sim/body.js, sim/bodyLayers.js; sim/bodyDesign.js the
 * handles).
 *  - **Start from** a whole design (a thin runner, a strongman, a heavy man, a tall and a short woman, a bodybuilder,
 *    an old man, a teenager), 🎲 a random body within plausible ranges (a man, a woman, either), ↺ the average man.
 *  - **Build** (every muscle together), **body fat**, **age** (the skin's, and what hangs on him sagging).
 *  - **Muscle** by group (neck, shoulders, chest, back, arms, forearms, abs, glutes, thighs, calves): volume and
 *    definition. **Fat** by region (belly, hips, buttocks, thighs, chest, arms, face and neck).
 *  - **Posture** (a stoop, the spine's curve, the head carried forward, a lean) and **left against right** (an arm the
 *    longer or thicker, a leg the thicker).
 *  - **The layers shown**: the skeleton only, + muscle, + fat and skin, + clothes (the sculpt mode draws them: his
 *    bare body is made there; from the Agent tab a view opens it).
 *  - **👕 Clothes cut for this body**: the garment pattern editor (rig/clothPanel.js), his clothes draped again on the
 *    body as it now is.
 *  - What follows, read out: mass and its lean and fat, strength, what his fat costs his stamina, his balance, whether
 *    he floats, how much of him swings when he moves, the voice his body gives.
 *
 *  - **See him move** (where the caller can: the sculpt mode): still, walk, run, jump, so the swing of his fat and
 *    muscle shows while it is designed.
 *
 * mountDesignSection(el, { get: () => body | null, set(body, done), view?: () => view, setView?(view), openClothes?(),
 *   move?(clip | null), moving?: () => clip | null, seed?: () => any, open?: Set (the folds open, kept by the caller) })
 *   → { refresh, el }
 */
export function mountDesignSection(host, o) {
  const box = el('div', { className: 'bodyDesign' });
  box.dataset.id = 'bodyDesign';
  host.append(box);
  const open = o.open ?? (mountDesignSection.open ??= new Set());
  let seed = 0;
  const now = () => normalizeBody(o.get?.() ?? null);
  const read = el('div', { className: 'sumbox' });
  read.dataset.id = 'designRead';
  const readOut = (B = now()) => {
    const V = voiceFromBody({ body: B, seed: 1 });
    read.textContent = `${physicsText(B)} · swings ${Math.round(jiggleAmount(B) * 100)} % · voice: ${V.sex < 0.5 ? 'a woman’s' : 'a man’s'}, frame ×${V.frame.toFixed(2)}${V.rough > 0.25 ? ', rough' : ''}`;
  };
  const put = (B, done = true, redraw = false) => {
    o.set?.(normalizeBody(B), done);
    if (redraw) draw();
    else readOut();
  };
  const btn = (label, fn, title = '', id = '', on = false) => {
    const b = el('button', { type: 'button', textContent: label, title, className: on ? 'on' : '' });
    if (id) b.dataset.id = id;
    b.addEventListener('click', fn);
    return b;
  };
  const slider = (label, value, min, max, step, on, show = (v) => v.toFixed(2), title = '', id = '') => rangeRow(label, { value, min, max, step, show, title, id, commit: true }, on);
  const fold = (key, title, fill) => {
    const d = el('details');
    d.dataset.fold = key;
    d.open = open.has(key);
    d.append(el('summary', { textContent: title }));
    d.addEventListener('toggle', () => (d.open ? open.add(key) : open.delete(key)));
    fill(d);
    return d;
  };
  const sign = (v) => (v > 0 ? '+' : '') + v.toFixed(2);
  function draw() {
    const B = now();
    const L = layersOf(B?.layers ?? null);
    box.replaceChildren();
    // a whole design, a random one, the average man
    const sel = el('select');
    sel.dataset.id = 'designPreset';
    sel.add(new Option('Design…', ''));
    for (const k of DESIGN_KEYS) sel.add(new Option(DESIGNS[k].label, k));
    sel.addEventListener('change', () => sel.value && put(designBody(sel.value, B), true, true));
    box.append(el('label', { className: 'sl ag' }, el('span', { textContent: 'Start from' }), sel));
    const rnd = (sex) => put(randomBody(`${o.seed?.() ?? 'body'}:${++seed}:${Date.now() % 100000}`, { sex, keep: B }), true, true);
    box.append(
      el('div', { className: 'row' },
        btn('🎲 Random', () => rnd(null), 'A body within plausible ranges: height, frame, fat and muscle drawn together (a man two times in three)', 'designRandom'),
        btn('🎲 Man', () => rnd('man'), 'A random man', 'designRandomMan'),
        btn('🎲 Woman', () => rnd('woman'), 'A random woman', 'designRandomWoman'),
        btn('↺ Reset', () => put(B?.sculpt ? { sculpt: B.sculpt } : null, true, true), 'The average man again (his brush sculpt kept)', 'designReset'),
      ),
      read,
    );
    // the three that make most of a body
    box.append(
      slider('Build (all muscle)', buildOf(B), -1, 1, 0.05, (v, done) => put(setBuild(now(), v), done, done), sign, 'Every muscle group together: −1 wasted, 0 the average man, +1 a bodybuilder (their differences kept)', 'designBuild'),
      slider('Body fat', L.fat.total, FAT_RANGE[0], FAT_RANGE[1], 0.01, (v, done) => put(setBodyFat(now(), v), done), (v) => Math.round(v * 100) + ' %', '4 % a lean athlete, 18 % the average man, 45 % obese', 'designFat'),
      // (FEAT-355: in years, sim/ageYears.js; kept 0..1 in his layers)
      slider('Age (skin, sag)', yearsOf(L.skin.age ?? 0), AGE_YEARS.from, AGE_YEARS.to, AGE_YEARS.step, (v, done) => put(setAge(now(), +ageOf(v).toFixed(3)), done), (v) => Math.round(v) + ' y', 'The skin’s age in years, and what hangs on him loosening and sagging', 'designAge'),
    );
    box.append(
      fold('muscle', 'Muscle by group (volume · definition)', (d) => {
        for (const g of MUSCLE_GROUP_KEYS) {
          const G = groupOf(B, g);
          d.append(
            slider(MUSCLE_GROUPS[g].label, G.v, -1, 1, 0.05, (v, done) => put(setGroup(now(), g, { v }), done), sign, '', 'muscle-' + g),
            slider('  definition', G.d, 0, 1, 0.05, (v, done) => put(setGroup(now(), g, { d: v }), done), undefined, 'How sharply it is drawn (as far as his fat lets it show)', 'def-' + g),
          );
        }
      }),
      fold('fat', 'Fat by region (× the average share)', (d) => {
        for (const r of FAT_KEYS) d.append(slider(FAT_REGIONS[r].label, L.fat[r], 0, FAT_REGIONS[r].max ?? 2, 0.05, (v, done) => put(setFatRegion(now(), r, v), done), (v) => '×' + v.toFixed(2), '', 'fat-' + r));
      }),
      fold('posture', 'Posture · left against right', (d) => {
        for (const k of POSTURE_KEYS) {
          const F = POSTURE_FIELDS[k];
          d.append(slider(F.label, B?.posture?.[k] ?? 0, F.min, F.max, 0.05, (v, done) => put(setPosture(now(), k, v), done), sign, F.note, 'posture-' + k));
        }
        for (const k of ASYM_KEYS) {
          const F = ASYM_FIELDS[k];
          d.append(slider(F.label, B?.asym?.[k] ?? 0, F.min, F.max, 0.005, (v, done) => put(setPosture(now(), k, v), done), (v) => (v > 0 ? '+' : '') + (v * 100).toFixed(1) + ' %', F.note ?? '', 'asym-' + k));
        }
      }),
    );
    // the layers shown, from the inside out
    if (o.setView) {
      const cur = o.view?.() ?? 'clothes';
      const row = el('div', { className: 'row' });
      for (const k of LAYER_VIEW_KEYS) row.append(btn(LAYER_VIEWS[k].label, () => (o.setView(k), draw()), LAYER_VIEWS[k].note, 'layers-' + k, k === cur));
      box.append(el('div', { className: 'lab', textContent: 'Layers shown' }), row);
    }
    // him moving, so what is soft on him shows (the close rung's jiggle, operator/rig.js jiggleStep)
    if (o.move) {
      const cur = o.moving?.() ?? null;
      const row = el('div', { className: 'row' });
      for (const [clip, label, note] of [[null, '⏸ Still', 'His clip held where it is'], ['walk', '🚶 Walk', ''], ['run', '🏃 Run', 'On the spot: his belly, chest, seat and thighs swing as his fat and muscle have them'], ['jump', '⤒ Jump', '']]) row.append(btn(label, () => (o.move(clip), draw()), note, 'move-' + (clip ?? 'still'), clip === cur));
      box.append(el('div', { className: 'lab', textContent: 'See him move (fat and muscle swing)' }), row);
    }
    if (o.openClothes) box.append(el('div', { className: 'row' }, btn('👕 Clothes cut for this body…', () => o.openClothes(), 'The garment pattern editor: his clothes by panels and seams, draped again on the body as it now is', 'designClothes')));
    readOut(B);
  }
  draw();
  return { refresh: draw, el: box };
}
