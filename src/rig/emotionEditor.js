/**
 * The emotion editor (FEAT-375, WP-EMOTE): human.html's ✎ Emotions and the Rig's 😀 Face tab (rig/faceTest.js, under its
 * Expressions). The face's control points (sim/faceEmotions.js FACE_HANDLES: brows, lids, cheeks, mouth corners, upper lip,
 * jaw) drawn as an overlay on his face (ui/faceOverlay.js) and dragged:
 *  - **Pose** (the default): the drag moves the emotion edited (its pose's channels: a brow up, a corner up and out, the jaw
 *    open), live on every face showing it; a channel's slider for the fine numbers.
 *  - **Move points**: the drag moves the feature's place at rest instead, the face's own sliders (sim/faceSculpt.js
 *    FACE_FIELDS: brow height and gap, eye height and spacing, cheekbones, the mouth's corners and width, upper lip, chin,
 *    jaw width), kept in the face's looks.face.
 * WP-EMOTE2: sided channels (the pose's browInL, cornerR, … sim/faceEmotions.js SIDED_KEYS: a smirk, one brow raised).
 * WP-FACEEDIT (the user's answer 389: one side "has to be stated specifically to agent or enabled by user, the default is
 * both sides"): a drag moves **both sides** (the channel both have) always by default, whatever emotion is picked (a sided
 * one's sides' sliders shown, its sides kept); the switch **One side only** (state.mirror false; oneSide(on), the old
 * mirror(on) its inverse) turns on one-sided editing: a handle moves its own side's channel; it stays as the user set it
 * (picking another emotion or ↺ Revert do not turn it); the emotion's **life** (flare, flush, tears, red, blush, its ease) and its own
 * **shapes** (the ICT head's, ＋ Shape from the file's shapeNames; 0 takes one away) edited by sliders and saved as that
 * emotion (over a built-in: a tweak, ↺ Revert puts it back).
 * **＋ New** makes a new emotion by name from the one shown (its pose, life and shapes), shown at once; a built-in one
 * dragged is that one tweaked (**↺ Revert** puts it back as faceLife.json has it, or takes a new one away). Every change
 * is kept in this browser at once (sim/faceEmotions.js keepEmotions), as the Rig's animations and the library are; **💾 Save
 * to the project** (WP-FACEEDIT, the user's answer 384/387: saved as the editor's other saves) writes them into
 * src/files/rules/faceEmotions.json through the dev server (files/rulesToProject.js, POST /__dev/rules: npm run dev, or
 * serve.mjs --dev-save), the file the game ships with: every person, crowd and the assistant has them by name from it; on
 * human.html and in the Rig alike. **⇩ Export** hands the file over as a download. Both by ui/projectSave.js, as every
 * block that edits a rules file saves (WP-SAVEUNIFORM: one way everywhere; no automatic download).
 *
 *   emotionEditor(env) → { panel(), show(on), mode(m), select(name), create(name), dragHandle(id, dh), setChannel(k, v),
 *     mirror(on), oneSide(on), setLife(k, v), setEase(v), setShape(name, v), revert(), saveToProject(), exportFile(), close(),
 *     state, overlay }
 *   env: { figs() → [figure (headPoint, face.expr)], camera, canvas, express(name), current() → the expression shown,
 *          face() → looks.face, setFace(face), fields (FACE_FIELDS), changed() (the emotions' list changed), save (ui/saveFile.js's: Export),
 *          saveRules() (files/rulesToProject.js saveEmotionsToProject's: 💾 Save to the project; tests give their own) }
 */
import * as THREE from 'three';
import { h, slider } from '../ui/dom.js';
import { faceOverlay } from '../ui/faceOverlay.js';
import { saveFile } from '../ui/saveFile.js';
import { saveEmotionsToProject } from '../files/rulesToProject.js';
import { SAVE_LABEL, EXPORT_LABEL, saveTitle, exportTitle, saveToProject as projectSave, exportFile as projectExport } from '../ui/projectSave.js';
import {
  EMOTION_KEYS, EMOTION_RANGES, FACE_HANDLES, emotionName, emotionNames, emotionOf, defineEmotion, removeEmotion, isBuiltIn,
  isEdited, keepEmotions, emotionFileText, screenToHead, dragPose, dragFace, handleAt,
  SIDE_KEYS, SIDE_RANGE, SIDED_KEYS, isSided, LIFE_KEYS, LIFE_RANGES, EASE, easeOf, SHAPE_CHOICES,
} from '../sim/faceEmotions.js';

const HANDLE_BY_ID = Object.fromEntries(FACE_HANDLES.map((H) => [H.id, H]));
const clone = (o) => JSON.parse(JSON.stringify(o));

export function emotionEditor(env) {
  const state = { name: env.current?.() && emotionOf(env.current()) ? env.current() : 'calm', mode: 'pose', shown: false, msg: '', mirror: true };
  // (WP-FACEEDIT: both sides by default, whatever the emotion; one side only when the user turns it on)
  const fig0 = () => env.figs?.()[0] ?? null;
  const sliders = {};
  let root = null;
  const V = new THREE.Vector3(), V1 = new THREE.Vector3(), V2 = new THREE.Vector3();

  const pose = () => emotionOf(state.name)?.pose ?? {};
  /** A handle's head-local point now: moved by the emotion's channels (pose) or the face's sliders (move points). */
  const local = (H) => (state.mode === 'pose' ? handleAt(H, pose(), {}) : handleAt(H, {}, env.face?.() ?? {}));

  const overlay = env.canvas && env.camera
    ? faceOverlay({
      canvas: env.canvas,
      camera: env.camera,
      points: () => {
        const f = fig0();
        if (!f?.headPoint) return [];
        return FACE_HANDLES.filter((H) => (state.mode === 'pose' ? H.pose : H.rest) && Object.keys(state.mode === 'pose' ? H.pose : H.rest).length)
          .map((H) => ({ id: H.id, at: f.headPoint(...local(H), new THREE.Vector3()), label: H.label, colour: state.mode === 'pose' ? '#ffd24a' : '#6fd3ff' }));
      },
      onDrag: (id, d) => dragScreen(id, d),
      onEnd: () => keepEmotions(),
    })
    : null;

  /** A drag on the screen (px) into the head's frame at the handle (its +1 cm along x and y seen on the screen). */
  function dragScreen(id, d) {
    const f = fig0(), H = HANDLE_BY_ID[id];
    if (!f?.headPoint || !H || !env.canvas) return;
    const r = env.canvas.getBoundingClientRect();
    const p = local(H);
    const scr = (v) => {
      const q = v.project(env.camera);
      return [(q.x * 0.5 + 0.5) * r.width, (-q.y * 0.5 + 0.5) * r.height];
    };
    const s0 = scr(f.headPoint(p[0], p[1], p[2], V));
    const sx = scr(f.headPoint(p[0] + 0.01, p[1], p[2], V1)), sy = scr(f.headPoint(p[0], p[1] + 0.01, p[2], V2));
    const dh = screenToHead([sx[0] - s0[0], sx[1] - s0[1]], [sy[0] - s0[0], sy[1] - s0[1]], d);
    if (dh) dragHandle(id, dh, { keep: false });
  }

  /** A handle moved in the head's frame (dh [x, y] m): the emotion's channels (pose) or the face's sliders (move points). */
  function dragHandle(id, dh, o = {}) {
    const H = HANDLE_BY_ID[id];
    if (!H) return false;
    if (state.mode === 'rest') {
      env.setFace?.(dragFace(env.face?.() ?? {}, H, dh, env.fields ?? {}));
      return true;
    }
    const E = emotionOf(state.name);
    if (!E) return false;
    defineEmotion(state.name, { ...clone(E), pose: dragPose(E.pose ?? {}, H, dh, { sided: !state.mirror }) }, { keep: o.keep !== false });
    syncSliders();
    return true;
  }

  function setChannel(k, v) {
    const E = emotionOf(state.name);
    if (!E || !(EMOTION_KEYS.includes(k) || SIDED_KEYS.includes(k))) return false;
    defineEmotion(state.name, { ...clone(E), pose: { ...(E.pose ?? {}), [k]: +v } });
    return true;
  }

  /** (WP-EMOTE2) the mirror: on (the default), a handle moves both sides; off, its own side (the sides' sliders shown). */
  function mirror(on = !state.mirror) {
    state.mirror = !!on;
    redraw();
    return state.mirror;
  }
  /** (WP-FACEEDIT) the switch One side only: on, a handle moves its own side; off (the default), both. → whether on. */
  const oneSide = (on = state.mirror) => !mirror(!on);
  /** (WP-EMOTE2) the emotion's life (flare, flush, tears, red, blush), saved as that emotion. */
  function setLife(k, v) {
    const E = emotionOf(state.name);
    if (!E || !LIFE_KEYS.includes(k) || !Number.isFinite(+v)) return false;
    defineEmotion(state.name, { ...clone(E), life: { ...(E.life ?? {}), [k]: +v } });
    return true;
  }
  /** (WP-EMOTE2) how fast a face goes to it (1/s). */
  function setEase(v) {
    const E = emotionOf(state.name);
    if (!E || !Number.isFinite(+v)) return false;
    defineEmotion(state.name, { ...clone(E), ease: +v });
    return true;
  }
  /** (WP-EMOTE2) one of its own shapes (an ICT shape's name, SHAPE_CHOICES) at v 0..1; 0 takes it away. */
  function setShape(n, v) {
    const E = emotionOf(state.name);
    if (!E || !SHAPE_CHOICES.includes(n) || !Number.isFinite(+v)) return false;
    const shapes = { ...(E.shapes ?? {}), [n]: +v };
    if (!(+v > 0)) delete shapes[n];
    const had = n in (E.shapes ?? {});
    defineEmotion(state.name, { ...clone(E), shapes });
    if (had !== +v > 0) redraw();
    return true;
  }

  function syncSliders() {
    const P = pose();
    for (const k of [...EMOTION_KEYS, ...SIDED_KEYS]) sliders[k]?.set(P[k] ?? 0);
  }

  function select(name) {
    if (!emotionOf(name)) return false;
    state.name = name;
    env.express?.(name);
    redraw();
    return true;
  }

  /** A new emotion from the one edited (its pose, life, shapes, voice). → its name, or null (a bad or taken name). */
  function create(name0) {
    const name = emotionName(name0);
    if (!name) return (state.msg = 'A name: a letter, then letters and digits'), redraw(), null;
    if (emotionOf(name)) return (state.msg = `"${name}" is taken: pick it to tweak it`), redraw(), null;
    const { about, ...from } = clone(emotionOf(state.name) ?? { pose: {} });
    defineEmotion(name, from);
    state.msg = `"${name}" made from ${state.name}`;
    env.changed?.();
    select(name);
    return name;
  }

  function revert() {
    const n = state.name, built = isBuiltIn(n);
    if (!removeEmotion(n)) return false;
    state.msg = built ? `${n} as faceLife.json has it` : `${n} taken away`;
    env.changed?.();
    if (!built) select('calm');
    else (syncSliders(), redraw());
    return true;
  }

  /** (WP-FACEEDIT) the emotions made and tweaked written into src/files/rules/faceEmotions.json (the dev server). → 'saved' | 'kept'. */
  async function saveToProject() {
    const R = await projectSave(env.saveRules ?? (() => saveEmotionsToProject()), { file: 'src/files/rules/faceEmotions.json', detail: (r) => `${(r?.names ?? []).length} emotions made or tweaked` });
    state.msg = R.msg;
    redraw();
    // ('kept' too when the server refused: nothing written, the edits still in this browser)
    return R.out === 'saved' ? 'saved' : 'kept';
  }

  async function exportFile() {
    const R = await projectExport(emotionFileText(), 'faceEmotions.json', { save: env.save ?? saveFile, dir: 'src/files/rules/' });
    state.msg = R.msg;
    redraw();
    return R.out === 'declined' ? 'declined' : R.out === 'failed' ? 'failed' : 'saved';
  }

  function show(on = !state.shown) {
    state.shown = !!on;
    overlay?.show(state.shown);
    redraw();
    return state.shown;
  }
  function mode(m) {
    state.mode = m === 'rest' ? 'rest' : 'pose';
    overlay?.update();
    redraw();
    return state.mode;
  }

  const btn = (label, fn, title, on, id) => {
    const b = h('button', { type: 'button', textContent: label, title, className: on ? 'on' : '' });
    b.dataset.id = id;
    b.addEventListener('click', fn);
    return b;
  };

  function panel() {
    root ??= h('div');
    root.dataset.id = 'emotionEditor';
    redraw();
    return root;
  }
  function redraw() {
    if (!root) return;
    const name = h('input', { type: 'text', placeholder: 'new emotion', size: 12, title: 'A name for a new emotion: a letter, then letters and digits (e.g. smirk, awe)' });
    name.dataset.id = 'emoName';
    name.addEventListener('keydown', (ev) => ev.key === 'Enter' && create(name.value));
    const P = pose();
    for (const k in sliders) delete sliders[k];
    const rows = EMOTION_KEYS.map((k) => {
      const R = EMOTION_RANGES[k] ?? [-1, 1];
      return (sliders[k] = slider(k, { value: P[k] ?? 0, min: R[0], max: R[1], step: 0.01, show: (v) => (+v).toFixed(2), rowId: 'emoCh-' + k, title: `The emotion's ${k} (faceLife.json's pose channel)` }, (v) => setChannel(k, v)));
    });
    // (WP-EMOTE2) the sides' own, with the mirror off (or any set): added on his left, his right only
    const sideRows = !state.mirror || isSided(P)
      ? SIDE_KEYS.flatMap((k) => ['L', 'R'].map((s) => {
        const key = k + s;
        return (sliders[key] = slider(`${k} · his ${s === 'L' ? 'left' : 'right'}`, { value: P[key] ?? 0, min: SIDE_RANGE[0], max: SIDE_RANGE[1], step: 0.01, show: (v) => (+v).toFixed(2), rowId: 'emoCh-' + key, title: `${k} on his ${s === 'L' ? 'left' : 'right'} only, over the ${k} both sides have (${key})` }, (v) => setChannel(key, v)));
      }))
      : [];
    const E = emotionOf(state.name) ?? {};
    const lifeRows = [
      ...LIFE_KEYS.map((k) => slider(k, { value: E.life?.[k] ?? 0, min: LIFE_RANGES[k][0], max: LIFE_RANGES[k][1], step: 0.01, show: (v) => (+v).toFixed(2), rowId: 'emoLife-' + k, title: `The emotion's life: ${k} (faceEmotions.json life)` }, (v) => setLife(k, v))),
      slider('ease', { value: easeOf(state.name), min: EASE.range[0], max: EASE.range[1], step: 0.5, show: (v) => (+v).toFixed(1) + '/s', rowId: 'emoEase', title: 'How fast a face goes to it: the share of the way each second (faceEmotions.json life.ease)' }, (v) => setEase(v)),
    ];
    const shapeRows = Object.entries(E.shapes ?? {}).map(([n, v]) => slider(n, { value: v, min: 0, max: 1, step: 0.01, show: (x) => (+x).toFixed(2), rowId: 'emoShape-' + n, title: `Its own ICT shape ${n} (0 takes it away)` }, (x) => setShape(n, x)));
    const addShape = h('select', { title: 'An ICT shape to add to the emotion (a pair\'s name moves both sides; _L his left, _R his right)' });
    addShape.dataset.id = 'emoShapePick';
    for (const n of SHAPE_CHOICES) if (!(n in (E.shapes ?? {}))) addShape.add(new Option(n, n));
    const line = (...k) => h('div', { className: 'row' }, ...k);
    const head = (t) => h('div', { className: 'hint', textContent: t });
    root.replaceChildren(
      line(
        btn('✥ Handles', () => show(), 'The face\'s control points drawn on his face: drag one (brows, lids, cheeks, mouth corners, upper lip, jaw)', state.shown, 'emoHandles'),
        btn('Pose', () => mode('pose'), 'A handle dragged moves the emotion edited (yellow handles)', state.mode === 'pose', 'emoModePose'),
        btn('Move points', () => mode('rest'), 'A handle dragged moves that part of his face at rest: his face\'s sliders (blue handles)', state.mode === 'rest', 'emoModeRest'),
        btn('One side only', () => oneSide(), 'Off (the default): a handle moves both sides. On: only its own side (a smirk, one brow raised)', !state.mirror, 'emoOneSide'),
      ),
      ...rows,
      ...sideRows,
      head('Life'),
      ...lifeRows,
      head('Shapes (its own)'),
      ...shapeRows,
      line(addShape, btn('＋ Shape', () => setShape(addShape.value, 0.3), 'Add this ICT shape to the emotion at 0.3 (then its slider)', false, 'emoShapeAdd')),
      line(name, btn('＋ New', () => create(name.value), 'A new emotion by this name, from the one edited (its pose, life and shapes)', false, 'emoNew')),
      line(
        btn('↺ Revert', () => revert(), 'A built-in emotion back as faceLife.json has it; a new one taken away', false, 'emoRevert'),
        btn(SAVE_LABEL, () => saveToProject(), `${saveTitle('src/files/rules/faceEmotions.json')} Every person, crowd and the assistant has them by name.`, false, 'emoSave'),
        btn(EXPORT_LABEL, () => exportFile(), exportTitle('faceEmotions.json', 'src/files/rules/'), false, 'emoExport'),
      ),
      ...(state.msg ? [h('div', { className: 'hint', textContent: state.msg })] : []),
    );
  }

  function close() {
    overlay?.dispose();
    root = null;
  }

  return { panel, show, mode, select, create, dragHandle, dragScreen, setChannel, mirror, oneSide, setLife, setEase, setShape, revert, saveToProject, exportFile, close, state, overlay };
}
