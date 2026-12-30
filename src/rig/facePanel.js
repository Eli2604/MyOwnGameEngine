import { FACE_FIELDS, FACE_KEYS, FACE_GROUPS, FACE_PRESETS, FACE_PRESET_KEYS, IRISES, TEETH, PUPIL_RATIO, normalizeFace, applyFacePreset, faceValue, faceTeeth } from '../sim/faceSculpt.js';
import { TEETH_SET_IDS, loadTeethSet } from '../models/teethSet.js';
import { TONGUE_SET_IDS, BASE_TONGUE, loadTongueSet } from '../models/tongueSet.js';
import { HEAD_PRESET_IDS, loadHeadPreset } from '../objects/headPreset.js';
import { h as el, slider as rangeRow } from '../ui/dom.js';
import { LOOKS } from '../ai/agents.js';
import { NECK_TURN, lookMaxOf } from '../sim/neckTurn.js';
import { MAKEUP, MAKEUP_COLOURS, MAKEUP_COLOUR_DEFAULTS, MARK_KINDS, BRUSH_TOOLS } from '../sim/faceMakeup.js';
import { AGE_YEARS, yearsOf, ageOf } from '../sim/ageYears.js';
import { TEETH_PRESETS, BRACES_STYLES, EACH_KEYS, applyTeethPreset } from '../sim/teethVary.js';
import { STRIP_SLOTS } from '../models/teethSet.js';
import { FACE_SCARS } from '../sim/faceScars.js';

/**
 * The sculpt mode's 😀 Face tab (rig/sculptPanel.js; sim/faceSculpt.js): his face by sliders and
 * presets, and the body's brushes on his head.
 *  - **Presets**: whole faces (the woman's head, delicate, rugged, broad, narrow, weathered, an old
 *    salt), the eyes' shapes (almond, round, hooded, monolid), the brows' (straight, arched, angled).
 *  - **👁 Eyes**: the iris's colour (swatches or any colour; ✕ his own from his seed), the pupil, the
 *    sclera (yellowed, bloodshot), the limbal ring; size, spacing, height, tilt; the lids' arcs, a hood,
 *    a monolid. **👄 Mouth**: width, each lip's fullness, the cupid's bow, the corners, the lips'
 *    colour. **🦷 Teeth**: a teeth set (models/teethSet.js: a pirate's, an old man's, a vampire's…; its sliders
 *    and missing teeth cleared), shade, size, gaps, and each tooth missing or not (two rows of ten; the set's
 *    shown until one is toggled). FEAT-376: presets (straight, crowded, gap-toothed, missing front tooth, braces), braces (a
 *    style), crooked and uneven by his seed, and each tooth picked and turned, shifted along the arch or out of it, tipped,
 *    longer or shorter (sim/teethVary.js: on the ICT head; WP-TEETH3 the sculpted head's close-up teeth too, any of the 32
 *    picked from the list or by a click on it in his open mouth: pickTooth). FEAT-373: the lips' lines and cracks, chapped, lip balm and whether
 *    the weather chaps them (sim/lipCracks.js).
 *    **〰 Brows**: arch, angle, thickness, height, the gap, their colour (✕ his hair's). **👃 The rest**:
 *    nose, cheekbones, jaw, chin, ears, forehead, the face's width, age lines, the woman's head; FEAT-349 the brow ridge,
 *    a hooked nose, a pointed and a double chin, the ears' angle and height, sagging. **🦒 Neck**: its muscles, the Adam's
 *    apple (its length: the 🗿 Body tab's). **⚖ Asymmetry**: an amount (by his seed) and each side's own. The eyes' group
 *    the opening's width and height and the epicanthic fold; the presets a witch, an ogre and East Asian eyes.
 *    **💄 Make-up and marks** (FEAT-350, sim/faceMakeup.js): mascara and its smudge, blush, eyeshadow, lipstick and gloss, each
 *    make-up's colour; freckles (an amount over his own, density, size); pimples and warts (how many, size, the warts' tint),
 *    🎲 their places drawn again, or a mark placed by hand (its kind, across, up, size) and each placed one ✕ removed.
 *  - **Preview**: 🗣 a line said (his lips, the teeth showing), the expressions, ⌖ the face framed; **Head turn** (FEAT-351):
 *    his head's yaw, pitch and roll within the neck's limits (rules/neckTurn.json), the neck's muscles answering, not saved.
 *  - **FEAT-355** (WP-HEADEDIT): his age in years (sim/ageYears.js); his pupil's size (pupilRatio, ✕ his eye's own); his look
 *    limits (turn: sideways, up, down: how far his head turns to what he looks at); the head dragged (✋ Turn: the Head turn
 *    sliders; ↕ Up/down: the Body tab's neck length, env.headDrag); the make-up and marks by a brush clicked on his head
 *    (env.faceBrush: mascara, blush, eyeshadow, lipstick, freckles, pimple, wart, erase; sim/faceMakeup.js brushFace). FEAT-368
 *    (WP-SCARBRUSH): 〰 Scar, a scar laid where clicked (on the ICT head, else the sculpted head) by the brush's length, width,
 *    turn and age (sim/faceScars.js scarAdd, faceScars.json brush), saved in his looks' face.scars; ⌫ Erase takes a scar too.
 *  - **Brushes**: the body's (sim/bodySculpt.js) on his head, as on the 🗿 Body tab.
 * Each slider shown at once on him (env.live: the material's uniforms only), saved in his looks as it ends (env.save).
 *
 * faceTab(env) → { draw(container), get face(), set(face), close() }. env: { stored() (his looks' face), looks() and
 *   setLook(key, value) (his skin and age: on the head, FEAT-273),
 *   save(face), live(face, done), ctx() ({ woman }), speak(text), express(name), frame(), headPose([yaw, pitch, roll] | null), brushUI(box),
 *   bodyFrom(build) (a head preset's matching body: a sim/bodyLayers.js LAYER_PRESETS key, FEAT-268 (3)),
 *   headDrag(mode | null) ('turn', 'lift': the head dragged on the stage), faceBrush(tool | null, { strength, size, scar }),
 *   hairZones() (FEAT-419: the brush row's 🧔, the ✂ Groom tab's 🌱 Where it grows opened on his face) }.
 *   → also setTurn(t) (the head turn's sliders from a drag), paint(face, done) (a brush's dab: shown, saved when done).
 */
export function faceTab(env) {
  let face = normalizeFace(env.stored?.()) ?? null;
  const open = new Set(['eyes']);
  let box = null;
  // (the head's turn shown: [yaw, pitch, roll] radians, a preview only)
  const turn = [0, 0, 0];
  // (FEAT-350: the next mark placed by hand: its kind, where on his face (head-local m: across, up) and size)
  const markAt = { k: 'wart', x: 0.02, y: -0.03, s: 0.5 };
  // (FEAT-376: the tooth picked for its own moves: the teeth set's slot 0..31 (each row from his right, the upper first); WP-TEETH3
  // all 32 (a molar too), picked from the list or by a click on the tooth in his open mouth (pickTooth: rig/sculptPanel.js))
  const toothAt = { i: STRIP_SLOTS[4] };
  // (FEAT-355: the head dragged ('turn', 'lift') and the brush on his head: its tool, strength, a mark's size; what it last did)
  const drag = { mode: null };
  // (FEAT-368 WP-SCARBRUSH: the scar brush's own: length, width, turn, age, faceScars.json brush)
  const SB = FACE_SCARS.brush;
  const brush = { tool: null, strength: 1, size: MAKEUP.brush.size, said: '', scar: { len: SB.len, w: SB.w, rot: SB.rot, age: SB.age } };
  const btn = (label, fn, title = '', on = false, id = '') => {
    const b = el('button', { type: 'button', textContent: label, title, className: on ? 'on' : '' });
    if (id) b.dataset.id = id;
    b.addEventListener('click', fn);
    return b;
  };
  const set = (f, done = true, redraw = false) => {
    face = normalizeFace(f);
    env.live?.(face, done);
    if (done) env.save?.(face);
    if (redraw) draw();
  };
  const slider = (k) => {
    const D = FACE_FIELDS[k];
    const own = face?.[k] ?? 0;
    const title = k === 'fem' ? 'Her proportions, jaw and brow, lips (a woman\'s body: 1 unless set)' : '';
    const fmt = (v) => (D.min < 0 && v > 0 ? '+' : '') + v.toFixed(2);
    // (fem unset: the woman's head by his body; shown as what it is)
    const shown = k === 'fem' && !Number.isFinite(face?.fem) ? faceValue(face, 'fem', env.ctx?.() ?? {}) : own;
    return rangeRow(D.label, { value: shown, min: D.min, max: D.max, step: 0.05, show: fmt, title, rowId: 'face-' + k, commit: true }, (v, done) => set({ ...(face ?? {}), [k]: v }, done));
  };
  const colour = (k, label, def, swatches = null) => {
    const row = el('div', { className: 'row' });
    row.dataset.id = 'face-' + k;
    const c = el('input', { type: 'color', value: face?.[k] ?? def, title: label });
    c.addEventListener('input', () => set({ ...(face ?? {}), [k]: c.value }, false));
    c.addEventListener('change', () => set({ ...(face ?? {}), [k]: c.value }, true, true));
    row.append(el('span', { textContent: label + (face?.[k] ? '' : ' (his own)') }), c);
    for (const [n, hex] of Object.entries(swatches ?? {})) {
      const b = btn('', () => set({ ...(face ?? {}), [k]: hex }, true, true), n, face?.[k] === hex, `iris-${n}`);
      b.style.cssText = `background:${hex};width:20px;height:20px;padding:0;border-radius:50%;border:2px solid ${face?.[k] === hex ? '#e8a33d' : '#333'}`;
      row.append(b);
    }
    row.append(btn('✕', () => set({ ...(face ?? {}), [k]: undefined }, true, true), k === 'brows' ? 'His hair\'s colour' : 'His own'));
    return row;
  };
  const teeth = () => {
    const wrap = el('div');
    const miss = new Set(faceTeeth(face).missing);
    for (const [row, from] of [['Upper', 0], ['Lower', 10]]) {
      const r = el('div', { className: 'row' });
      r.append(el('span', { textContent: row, style: 'width:44px;font-size:12px' }));
      for (let i = from; i < from + 10; i++) {
        const gone = miss.has(i);
        const b = btn(gone ? '·' : '▮', () => {
          gone ? miss.delete(i) : miss.add(i);
          set({ ...(face ?? {}), missing: [...miss] }, true, true);
        }, `Tooth ${i - from + 1} of the ${row.toLowerCase()} row (his right first): ${gone ? 'missing' : 'there'}`, gone, 'tooth-' + i);
        b.style.cssText = 'width:20px;padding:0 2px';
        r.append(b);
      }
      wrap.append(r);
    }
    return wrap;
  };
  // (FEAT-376) the teeth's presets, braces, and the tooth picked: turned, shifted, tipped, longer or shorter (sim/teethVary.js)
  const teethVary = () => {
    const wrap = el('div');
    const pr = el('div', { className: 'row' });
    for (const [k, P] of Object.entries(TEETH_PRESETS)) pr.append(btn(P.label, () => {
      const next = applyTeethPreset(face, k);
      if (next.teeth) loadTeethSet(next.teeth).then(() => set(next, true, true), () => {});
      else set(next, true, true);
    }, 'His teeth: ' + P.label.toLowerCase(), false, 'teethPreset-' + k));
    const br = el('select');
    br.dataset.id = 'faceBraces';
    br.add(new Option('None', ''));
    for (const [k, S] of Object.entries(BRACES_STYLES)) br.add(new Option(S.label, k));
    br.value = face?.braces ?? '';
    br.addEventListener('change', () => set({ ...(face ?? {}), braces: br.value || undefined }, true, true));
    const pick = el('select');
    pick.dataset.id = 'faceToothPick';
    for (let s = 0; s < 32; s++) pick.add(new Option(`${s < 16 ? 'Upper' : 'Lower'} ${(s % 16) + 1} of 16 (his right first)`, String(s)));
    pick.value = String(toothAt.i);
    pick.addEventListener('change', () => ((toothAt.i = +pick.value), draw()));
    // (its strip tooth for missing: the front 20; a molar's missing its teeth set's)
    const i = toothAt.i, sk = STRIP_SLOTS.indexOf(i), own = face?.teethEach?.[i] ?? {};
    const LBL = { turn: 'Turned', along: 'Along the arch (away from the middle +)', out: 'Out (+) or in (-)', tilt: 'Tipped (its tip out +)', len: 'Shorter .. longer' };
    const each = EACH_KEYS.map((q) => rangeRow(LBL[q], { value: own[q] ?? 0, min: -1, max: 1, step: 0.05, show: (v) => (v > 0 ? '+' : '') + v.toFixed(2), rowId: 'tooth-' + q, commit: true }, (v, done) => {
      const E = { ...(face?.teethEach ?? {}) };
      E[i] = { ...(E[i] ?? {}), [q]: v };
      set({ ...(face ?? {}), teethEach: E }, done);
    }));
    const miss = new Set(faceTeeth(face).missing), gone = miss.has(sk);
    wrap.append(el('div', { className: 'lab', textContent: 'Presets' }), pr, el('label', { className: 'sl ag' }, el('span', { textContent: 'Braces' }), br),
      el('div', { className: 'lab', textContent: 'A tooth of his own (click one in his open mouth, or the list)' }), el('label', { className: 'sl ag' }, el('span', { textContent: 'Tooth' }), pick), ...each,
      el('div', { className: 'row' }, ...(sk >= 0 ? [btn(gone ? '▮ Put it back' : '· Missing', () => (gone ? miss.delete(sk) : miss.add(sk), set({ ...(face ?? {}), missing: [...miss] }, true, true)), 'This tooth missing or there', gone, 'toothMissing')] : []),
        btn('↺ This tooth', () => {
          const E = { ...(face?.teethEach ?? {}) };
          delete E[i];
          set({ ...(face ?? {}), teethEach: E }, true, true);
        }, 'This tooth as it grows (his set\'s)', false, 'toothReset')));
    return wrap;
  };
  // (FEAT-373) whether the weather chaps his lips (face.lipAuto false: not)
  const lipAuto = () => {
    const c = el('input', { type: 'checkbox', checked: face?.lipAuto !== false, title: 'His lips chapped by the cold, dry, windy air he is out in over time, healing indoors' });
    c.dataset.id = 'faceLipAuto';
    c.addEventListener('change', () => set({ ...(face ?? {}), lipAuto: c.checked ? undefined : false }, true, true));
    return el('label', { className: 'row' }, c, ' Chapped by the weather');
  };
  // (a teeth set, models/teethSet.js: the strip's sliders and missing teeth its own; drawn again once it is read)
  const teethPick = () => {
    const s = el('select');
    s.dataset.id = 'faceTeethSet';
    s.add(new Option('Human (base)', ''));
    for (const id of TEETH_SET_IDS) if (!id.endsWith('/human-adult')) s.add(new Option(id.split('/').pop(), id));
    s.value = face?.teeth ?? '';
    s.addEventListener('change', () => {
      const { teeth: _t, missing: _m, teethShade: _s, teethSize: _z, teethGap: _g, ...rest } = face ?? {};
      const next = s.value ? { ...rest, teeth: s.value } : rest;
      if (s.value) loadTeethSet(s.value).then(() => set(next, true, true), () => {});
      else set(next, true, true);
    });
    return el('label', { className: 'sl ag' }, el('span', { textContent: 'Teeth set' }), s);
  };
  // (a head preset, FEAT-248, objects/headPreset.js: the realistic head to start from, the sliders on top; drawn again once it is read)
  const headPick = () => {
    const s = el('select');
    s.dataset.id = 'faceHeadPreset';
    s.add(new Option('The default man', ''));
    for (const id of HEAD_PRESET_IDS) if (!id.endsWith('/male')) s.add(new Option(id.split('/').pop(), id));
    s.value = face?.head ?? '';
    s.title = 'The head to start from (the ICT head\'s identity): a man, a woman, older, younger, broader, leaner; the sliders lie on top';
    s.addEventListener('change', () => {
      const { head: _h, ...rest } = face ?? {};
      const next = s.value ? { ...rest, head: s.value } : rest;
      // (a preset with a body of its own brings it too, FEAT-268 (3): the woman's head the woman's body; still adjustable)
      if (s.value) loadHeadPreset(s.value).then((P) => (P?.body && env.bodyFrom?.(P.body), set(next, true, true)), () => {});
      else set(next, true, true);
    });
    return el('label', { className: 'sl ag' }, el('span', { textContent: 'Head' }), s);
  };
  // (a tongue set, FEAT-233 T9, models/tongueSet.js: its shape, colour and motions; drawn again once it is read)
  const tonguePick = () => {
    const s = el('select');
    s.dataset.id = 'faceTongueSet';
    s.add(new Option('Human (base)', ''));
    for (const id of TONGUE_SET_IDS) if (id !== BASE_TONGUE) s.add(new Option(id.split('/').pop(), id));
    s.value = face?.tongue ?? '';
    s.addEventListener('change', () => {
      const { tongue: _t, ...rest } = face ?? {};
      const next = s.value ? { ...rest, tongue: s.value } : rest;
      if (s.value) loadTongueSet(s.value).then(() => set(next, true, true), () => {});
      else set(next, true, true);
    });
    return el('label', { className: 'sl ag' }, el('span', { textContent: 'Tongue set' }), s);
  };
  // (FEAT-350) the marks: their places drawn again, one placed by hand, the placed ones listed
  const marksUI = () => {
    const wrap = el('div');
    wrap.append(el('div', { className: 'row' }, btn('🎲 New places', () => set({ ...(face ?? {}), markSeed: Math.floor(Math.random() * 1e6) }, true, true), 'The pimples\' and warts\' places drawn again (their seed)', false, 'faceMarkSeed')));
    const kind = el('select');
    kind.dataset.id = 'faceMarkKind';
    for (const k of Object.keys(MARK_KINDS)) kind.add(new Option(k, k, false, k === markAt.k));
    kind.value = markAt.k;
    kind.addEventListener('change', () => (markAt.k = kind.value));
    const cm = (v) => (v * 100).toFixed(1) + ' cm';
    wrap.append(
      el('div', { className: 'lab', textContent: 'Place a mark by hand' }),
      el('label', { className: 'sl ag' }, el('span', { textContent: 'Kind' }), kind),
      rangeRow('Across (his right .. left)', { value: markAt.x, min: -0.08, max: 0.08, step: 0.002, show: cm, rowId: 'faceMarkX' }, (v) => (markAt.x = v)),
      rangeRow('Up (chin .. forehead)', { value: markAt.y, min: -0.12, max: 0.09, step: 0.002, show: cm, rowId: 'faceMarkY' }, (v) => (markAt.y = v)),
      rangeRow('Size', { value: markAt.s, min: 0, max: 1, step: 0.05, show: (v) => v.toFixed(2), rowId: 'faceMarkS' }, (v) => (markAt.s = v)),
      el('div', { className: 'row' }, btn('＋ Place', () => set({ ...(face ?? {}), marks: [...(face?.marks ?? []), { ...markAt }] }, true, true), 'A mark there on his face (on his skin at rest, the front-most)', false, 'faceMarkAdd')),
    );
    (face?.marks ?? []).forEach((m, i) => wrap.append(el('div', { className: 'row' }, el('span', { textContent: `${m.k} at ${cm(m.x)}, ${cm(m.y)}` }), btn('✕', () => set({ ...(face ?? {}), marks: face.marks.filter((_, j) => j !== i) }, true, true), 'Removed', false, 'faceMarkDel-' + i))));
    return wrap;
  };
  // (FEAT-355) his pupil's size: a share of the iris (none: his eye's own)
  const pupilRow = () => {
    const own = Number.isFinite(face?.pupilRatio);
    const r = rangeRow('Pupil: share of the iris' + (own ? '' : ' (his eye\'s own)'), { value: own ? face.pupilRatio : PUPIL_RATIO.base, min: PUPIL_RATIO.min, max: PUPIL_RATIO.max, step: PUPIL_RATIO.step, show: (v) => v.toFixed(2), rowId: 'face-pupilRatio', commit: true, title: 'The pupil\'s size in the light he is in: the light and what he looks at still widen and narrow it' }, (v, done) => set({ ...(face ?? {}), pupilRatio: v }, done, done && !own));
    return el('div', {}, r, el('div', { className: 'row' }, btn('✕ His eye\'s own', () => set({ ...(face ?? {}), pupilRatio: undefined }, true, true), 'The eye\'s own pupil', false, 'pupilRatioReset')));
  };
  // (FEAT-355) the brush on his head: click or paint the make-up where it goes, put a pimple or a wart where clicked, erase one
  const TOOL_LABEL = { mascara: 'Mascara', lidSmudge: 'Smudge', blush: 'Blush', eyeshadow: 'Eyeshadow', lipstick: 'Lipstick', freckles: 'Freckles', pimple: 'Pimple', wart: 'Wart', scar: '〰 Scar', erase: '⌫ Erase' };
  const brushUI = () => {
    const w = el('div');
    w.dataset.id = 'faceBrush';
    const r = el('div', { className: 'row' });
    for (const t of BRUSH_TOOLS) r.append(btn(TOOL_LABEL[t] ?? t, () => setBrush(brush.tool === t ? null : t), brush.tool === t ? 'Click again: the brush off' : `Click on his head: ${TOOL_LABEL[t] ?? t} there`, brush.tool === t, 'faceBrush-' + t));
    // (FEAT-419: where his beard, moustache, brows or hair grow, painted: the ✂ Groom tab's 🌱 block, opened on the beard)
    if (env.hairZones) r.append(btn('🧔 Where hair grows', () => (setBrush(null), env.hairZones()), 'Paint where his beard, a goatee, sideburns, his brows or his hairline grow (the ✂ Groom tab’s 🌱 Where it grows)', false, 'faceHairZones'));
    const said = el('span', { textContent: brush.said, style: 'font-size:12px;opacity:.8' });
    said.dataset.id = 'faceBrushSaid';
    w.append(el('div', { className: 'lab', textContent: '🖌 On his head (click or paint)' }), r,
      rangeRow('Brush strength', { value: brush.strength, min: 0.05, max: 1, step: 0.05, show: (v) => v.toFixed(2), rowId: 'faceBrushStrength' }, (v) => ((brush.strength = v), env.faceBrush?.(brush.tool, brush))),
      rangeRow('A mark\'s size', { value: brush.size, min: 0, max: 1, step: 0.05, show: (v) => v.toFixed(2), rowId: 'faceBrushSize' }, (v) => ((brush.size = v), env.faceBrush?.(brush.tool, brush))));
    // (FEAT-368 WP-SCARBRUSH: the scar brush's length, width, turn and age, shown while it is on)
    if (brush.tool === 'scar') {
      const RG = FACE_SCARS.range, cm = (v) => (v * 100).toFixed(1) + ' cm';
      for (const [k, label, show] of [['len', 'Scar: length', cm], ['w', 'Scar: width', (v) => (v * 1000).toFixed(1) + ' mm'], ['rot', 'Scar: turn (0 across, 90 up)', (v) => v + '°'], ['age', 'Scar: age (fresh .. old)', (v) => v.toFixed(2)]])
        w.append(rangeRow(label, { value: brush.scar[k], min: RG[k][0], max: RG[k][1], step: SB.step[k], show, rowId: 'faceBrushScar-' + k }, (v) => ((brush.scar[k] = v), env.faceBrush?.(brush.tool, brush))));
    }
    w.append(said);
    return w;
  };
  const setBrush = (t) => {
    brush.tool = t;
    if (t) setDrag(null, false);
    env.faceBrush?.(t, brush);
    draw();
  };
  const setDrag = (mode, redraw = true) => {
    drag.mode = mode;
    if (mode) (brush.tool = null), env.faceBrush?.(null, brush);
    env.headDrag?.(mode);
    if (redraw) draw();
  };
  let turnRows = null;
  function draw(b = box) {
    if (!b) return;
    box = b;
    b.replaceChildren();
    // (FEAT-354: the 🎬 Face test first, env.test: rig/faceTest.js; the camera up front, every expression, speech, hair, eyes and light)
    env.test?.draw(b);
    // presets
    const P = el('div', { className: 'lab', textContent: 'Presets' });
    const whole = el('select');
    whole.dataset.id = 'facePreset';
    whole.add(new Option('Start from…', ''));
    for (const k of FACE_PRESET_KEYS) if (!FACE_PRESETS[k].part) whole.add(new Option(FACE_PRESETS[k].label, k));
    whole.addEventListener('change', () => whole.value && set(applyFacePreset(face, whole.value), true, true));
    const parts = el('div', { className: 'row' });
    for (const k of FACE_PRESET_KEYS) if (FACE_PRESETS[k].part) parts.append(btn(FACE_PRESETS[k].label, () => set(applyFacePreset(face, k), true, true), 'Laid over his face', false, 'preset-' + k));
    b.append(headPick(), P, el('label', { className: 'sl ag' }, el('span', { textContent: 'Face' }), whole), parts);
    // (FEAT-273: his skin and age made on the head, here: no longer loose looks in the Rig; kept in his looks)
    if (env.looks && env.setLook) {
      const L = env.looks() ?? {};
      const sk = el('select');
      sk.dataset.id = 'faceSkin';
      for (const k of LOOKS.skin.options) sk.add(new Option(k, k, false, k === (L.skin ?? LOOKS.skin.value)));
      sk.value = L.skin ?? LOOKS.skin.value;
      sk.addEventListener('change', () => env.setLook('skin', sk.value));
      const A = LOOKS.age;
      b.append(el('div', { className: 'lab', textContent: 'Skin and age' }), el('label', { className: 'sl ag' }, el('span', { textContent: LOOKS.skin.label }), sk),
        // (FEAT-355: in years, sim/ageYears.js; kept 0..1 in his looks)
        rangeRow('Age (years)', { value: yearsOf(L.age ?? A.value), min: AGE_YEARS.from, max: AGE_YEARS.to, step: AGE_YEARS.step, show: (v) => Math.round(v) + ' y', rowId: 'faceAge', commit: true }, (v, done) => done && env.setLook('age', +ageOf(v).toFixed(3))));
    }
    // preview
    const pv = el('div', { className: 'row' });
    pv.append(
      btn('🗣 Speak', () => env.speak?.('Aye, and what of it? Open your mouth and say ah!'), 'A line said: his lips and teeth as he speaks', false, 'faceSpeak'),
      ...['calm', 'fear', 'anger', 'pain', 'shout', 'sad', 'crying', 'embarrassed', 'worried', 'frown'].map((e) => btn(e, () => env.express?.(e), 'His expression (FEAT-347: crying, the tears run down his face, embarrassed blushes, worried and frown line the forehead)', false, 'expr-' + e)),
      btn('⌖ Face', () => env.frame?.(), 'His face framed, close', false, 'faceFrame'),
    );
    b.append(el('div', { className: 'lab', textContent: 'Preview' }), pv);
    // (FEAT-351: the head turned on the neck, within its limits; a preview, not kept in his looks)
    if (env.headPose) {
      const Lm = NECK_TURN.limits, deg = (v) => (v > 0 ? '+' : '') + Math.round((v * 180) / Math.PI) + '°';
      const rows = [
        ['Yaw (his left +)', 0, -Lm.yaw, Lm.yaw],
        ['Pitch (up +)', 1, -Lm.pitchDown, Lm.pitchUp],
        ['Roll (left ear down +)', 2, -Lm.roll, Lm.roll],
      ].map(([label, i, min, max]) => rangeRow(label, { value: turn[i], min, max, step: 0.01, show: deg, rowId: 'headTurn-' + ['yaw', 'pitch', 'roll'][i] }, (v) => ((turn[i] = v), env.headPose(turn.slice()))));
      const zero = btn('↺ Straight', () => {
        turn.fill(0);
        env.headPose(null);
        rows.forEach((r) => r.set(0));
      }, 'His head straight again', false, 'headTurnReset');
      turnRows = rows;
      // (FEAT-355: the head dragged on the stage: a turn (these sliders), or up and down (the Body tab's neck length))
      const dbtn = (label, mode, title) => btn(label, () => setDrag(drag.mode === mode ? null : mode), title, drag.mode === mode, 'headDrag-' + mode);
      const dr = env.headDrag ? [dbtn('✋ Turn by dragging', 'turn', 'Drag his head on the stage: across turns it, up and down nods it (these sliders follow)'), dbtn('↕ Up/down by dragging', 'lift', 'Drag his head up or down on the stage: his neck longer or shorter (the 🗿 Body tab\'s neck length)')] : [];
      b.append(el('div', { className: 'lab', textContent: 'Head turn' }), ...rows, el('div', { className: 'row' }, zero, ...dr));
      // (FEAT-355: his own reach when he looks at something: kept in his face, face.turn; ✕ the usual)
      const M = lookMaxOf(face), P = NECK_TURN.look.person;
      const lim = (k, label) => rangeRow(label, { value: M[k], min: P[k][0], max: P[k][1], step: P.step, show: deg, rowId: 'lookMax-' + k, commit: true }, (v, done) => set({ ...(face ?? {}), turn: { ...(face?.turn ?? {}), [k]: v } }, done));
      b.append(el('div', { className: 'lab', textContent: 'How far he turns his head to look' }), lim('yaw', 'Sideways'), lim('up', 'Up'), lim('down', 'Down'),
        el('div', { className: 'row' }, btn('✕ The usual', () => set({ ...(face ?? {}), turn: undefined }, true, true), `Sideways ${deg(NECK_TURN.look.max.yaw)}, up ${deg(NECK_TURN.look.max.up)}, down ${deg(NECK_TURN.look.max.down)}`, false, 'lookMaxReset')));
    }
    // the groups
    for (const [g, label] of FACE_GROUPS) {
      const d = el('details', { open: open.has(g) });
      d.dataset.id = 'faceGroup-' + g;
      d.addEventListener('toggle', () => (d.open ? open.add(g) : open.delete(g)));
      d.append(el('summary', { className: 'lab', textContent: label }));
      if (g === 'eyes') d.append(colour('iris', 'Iris', '#5a3a1e', IRISES), pupilRow());
      if (g === 'mouth') d.append(colour('lips', 'Lips', '#b06a5e'));
      if (g === 'brows') d.append(colour('brows', 'Colour', '#3a2a1c'));
      if (g === 'teeth') d.append(teethPick(), tonguePick());
      if (g === 'makeup') for (const [k, label] of Object.entries(MAKEUP_COLOURS)) d.append(colour(k, label, MAKEUP_COLOUR_DEFAULTS[k]));
      for (const k of FACE_KEYS) if (FACE_FIELDS[k].group === g) d.append(slider(k));
      if (g === 'teeth') d.append(el('div', { className: 'lab', textContent: 'Missing teeth' }), teeth(), teethVary());
      if (g === 'mouth') d.append(lipAuto());
      if (g === 'makeup') d.append(brushUI(), marksUI());
      b.append(d);
    }
    b.append(el('div', { className: 'row' }, btn('↺ Base face', () => set(null, true, true), 'Every slider back to his base face', false, 'faceReset')));
    // the brushes (the body's, on his head)
    if (env.brushUI) {
      b.append(el('div', { className: 'lab', textContent: 'Brushes (on his head)' }));
      env.brushUI(b);
    }
  }
  return {
    draw,
    get face() {
      return face;
    },
    /** A face set from outside (a test, a capture): shown and saved. */
    set: (f) => set(f, true, true),
    /** (FEAT-376, WP-TEETH3) a tooth picked (the teeth set's slot 0..31: a click on it in his mouth): its own moves shown, the teeth group open. */
    pickTooth(slot) {
      if (!(Number.isInteger(slot) && slot >= 0 && slot < 32)) return false;
      toothAt.i = slot;
      open.add('teeth');
      draw();
      return true;
    },
    get tooth() {
      return toothAt.i;
    },
    /** (FEAT-355) a brush's dab on his head: shown at once, saved (and the tab drawn again) when done; what it did said. */
    paint(f, done = true, said = '') {
      brush.said = said;
      const o = box?.querySelector?.('[data-id="faceBrushSaid"]');
      if (o) o.textContent = said;
      set(f, done, done);
    },
    /** (FEAT-355) the head's turn from a drag: the sliders moved and the head held there. */
    setTurn(t) {
      for (let i = 0; i < 3; i++) turn[i] = +t?.[i] || 0;
      turnRows?.forEach((r, i) => r.set(turn[i]));
      env.headPose?.(turn.some((v) => v) ? turn.slice() : null);
    },
    get turn() {
      return turn.slice();
    },
    get brush() {
      return { ...brush, scar: { ...brush.scar } };
    },
    get dragMode() {
      return drag.mode;
    },
    /** (FEAT-355) the head dragged on the stage: 'turn', 'lift' or null (the face test's buttons). */
    setDrag: (m) => setDrag(m || null),
    close() {
      box = null;
      if (drag.mode || brush.tool) (drag.mode = null), (brush.tool = null), env.headDrag?.(null), env.faceBrush?.(null, brush);
      if (turn.some((v) => v)) (turn.fill(0), env.headPose?.(null));
    },
  };
}
