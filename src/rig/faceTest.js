import * as THREE from 'three';
import FACE_TEST from '../files/rules/faceTest.json' with { type: 'json' };
import { EXPRESSIONS } from '../operator/faceAnim.js';
import { EMOTION_VOICES, EMOTION_SPEECH_KEYS, resolveSpeech, speakLine } from '../audio/speechLines.js';
import { humanBases } from './groomPanel.js';
import { QUALITY_LEVELS, LIVE, applyLive, presetOf, levelOf } from '../render/quality.js';
import { TONGUE_MOTIONS } from '../people/body/tongueSet.js';
import { FACE_GROUPS, FACE_FIELDS } from '../sim/faceSculpt.js';
import { emotionEditor } from './emotionEditor.js';
import { h as el, slider as rangeRow } from '../ui/dom.js';
import { createBodyWeather } from '../sim/bodyWeather.js';
import { applyBodyWeather, clearBodyWeather } from '../operator/bodyWeatherFig.js';
import { wetHead, dryHead } from '../sim/headWet.js';
import { sweatHead } from '../sim/bodyWet.js';
import { createLips, lipWeatherStep } from '../sim/lipCracks.js';
import { applyLips } from '../operator/faceMakeup.js';
import { jewelPickers, scarEditor } from './headJewelPanel.js';
import { onEmotionChange } from '../sim/faceEmotions.js';

/**
 * The face test (FEAT-354, WP-FACESTUDIO; the user, 2026-12-25: "at the character in the editor … get the camera up front
 * to the face and in one go be able to test the emotions/expressions, speech, different hair styles"): the 😀 Face tab's
 * first block (rig/facePanel.js draws it, rig/sculptPanel.js makes it), on whichever man the Rig has selected (its own
 * figure or an agent opened from the editor). Its numbers: src/files/rules/faceTest.json.
 *  - **🎥 Up front** (faceFrame): the camera before his face, close, a soft fill light from its side; front, three-quarter,
 *    profile; **↩ Back** the camera where it was.
 *  - **Expressions**: every one faceLife.json has (FACE_TEST_EXPRESSIONS: the same list as human.html), held or played once,
 *    at an amount (faceAnim.js setState's).
 *  - **Speech**: a line typed or picked, said with lip-sync (rig.js say) in the expression's voice (audio/speechLines.js
 *    EMOTION_VOICES by rules speech.voices, or one chosen) and heard through the browser's speech (speakLine).
 *  - **Hair**: his style (every one of sim/groom.js HAIR_STYLES: hairStyles.json's and short, none), beard and colour, on him
 *    at once (rig/groomPanel.js humanBases: the Groom tab's own list).
 *  - **Eyes and light**: the gaze (yaw, pitch) at a focus distance (the pupils narrow near: eyes.json pupil.near), at the camera,
 *    or his own; the stage's lights scaled (the pupils answer); the read-out: lux at his eyes, the pupil (mm), his face's
 *    level, fps.
 *  - **Detail**: the quality tier for people (render/quality.js LIVE: high and ultra the close eye and teeth), the tongue's motions.
 *  - **Shape, age and make-up**: links down the Face tab to its own blocks (head turn, presets, skin and age, each group).
 *  - **💡 Test light** (FEAT-360, WP-FACELAB): a light of its own, moved round his face (around, height), dimmed (strength)
 *    and warmed or cooled (kelvin), its handle drawn where it shines from; only while it is on (lamp).
 *  - **💍 Head jewellery** and **Scars on the face** (FEAT-368, WP-JEWEL: rig/headJewelPanel.js): a model of each kind from
 *    the head jewellery library and the metal; scars placed, sized, turned and aged (looks.face.scars).
 *  - **💧 Wet** (FEAT-360): his hair, beard and face's skin wet (sim/headWet.js: his body weather's head regions), drying over
 *    time at a speed (wet).
 * All put back on close: the camera, the lights, the tier, his look and expression, the test light, the wet.
 *
 *   faceTest(env) → { draw(box), frame(view), back(), express(name, amount?), say(text?), setHair(key, value), gaze(o),
 *     light(k), lamp(o), wet(v, o), dry(dt), lips(hours, env), quality(name), jump(id), fromQuery(qs), close(), state }
 *   env: { fig, camera, controls, scene, facing() (his front, THREE.Vector3), looks(), setLook(key, value), raf (null: no fps) }
 *   faceFrame(head, front, o) → { target, position, dist }: the framing's maths (pure)
 *   kelvinRgb(K) → [r, g, b] 0..1: a colour temperature's colour (pure); lampColour(K) the same as a THREE.Color
 *   FACE_TEST_EXPRESSIONS, FACE_TEST_HAIR, FACE_TEST, voiceOf(expr)
 */
export { FACE_TEST };
const R = FACE_TEST;
/** Every expression the face has (faceLife.json emotions), in its order: the face test's buttons and human.html's. */
export const FACE_TEST_EXPRESSIONS = Object.keys(EXPRESSIONS);
// (FEAT-375: an emotion added or taken away, sim/faceEmotions.js: the list kept in step, the table's order)
onEmotionChange(() => FACE_TEST_EXPRESSIONS.splice(0, FACE_TEST_EXPRESSIONS.length, ...Object.keys(EXPRESSIONS)));
/** The hair rows offered (the Groom tab's bases: [key, label, options | 'colour', current]). */
export const FACE_TEST_HAIR = (looks, fig = null) => humanBases(looks, fig);
/** The speech emotion (audio/speechLines.js EMOTION_VOICES key) an expression speaks with. */
export const voiceOf = (expr) => (EMOTION_VOICES[R.speech.voices[expr]] ? R.speech.voices[expr] : 'neutral');

/**
 * The camera before a face (pure; arrays): head the face's middle (world), front the way it faces (its level part used;
 * none: +z). o: { fov (vertical, deg), aspect, half, halfW (m shown above and below, and each side), lift (the target above
 * head), camLift, dist (> 0: this distance), yaw (deg round him, + toward his left), pitch (deg, up) }.
 */
export function faceFrame(head, front, o = {}) {
  const { fov = 36, aspect = 1, half = R.frame.half, halfW = R.frame.halfW, lift = R.frame.lift, camLift = R.frame.camLift, dist = null, yaw = 0, pitch = 0 } = o;
  const tanH = Math.tan((fov * Math.PI) / 360);
  const d = dist > 0 ? dist : Math.max(half / tanH, halfW / (tanH * Math.max(1e-3, aspect)));
  const target = [head[0], head[1] + lift, head[2]];
  let fx = front?.[0] ?? 0, fz = front?.[2] ?? 1;
  const n = Math.hypot(fx, fz);
  if (n < 1e-6) (fx = 0), (fz = 1);
  else (fx /= n), (fz /= n);
  const a = (yaw * Math.PI) / 180, p = (pitch * Math.PI) / 180;
  const hx = fx * Math.cos(a) + fz * Math.sin(a), hz = -fx * Math.sin(a) + fz * Math.cos(a);
  const dir = [hx * Math.cos(p), Math.sin(p), hz * Math.cos(p)];
  return { target, position: [target[0] + dir[0] * d, target[1] + dir[1] * d + camLift, target[2] + dir[2] * d], dist: d };
}

/**
 * A black body's colour at K kelvin (sRGB 0..1; Tanner Helland's fit, 1000..40000 K): the test light's colour temperature.
 */
export function kelvinRgb(K) {
  const t = Math.max(1000, Math.min(40000, +K || 6500)) / 100;
  const c = (v) => Math.max(0, Math.min(255, v)) / 255;
  const r = t <= 66 ? 255 : 329.698727446 * Math.pow(t - 60, -0.1332047592);
  const g = t <= 66 ? 99.4708025861 * Math.log(t) - 161.1195681661 : 288.1221695283 * Math.pow(t - 60, -0.0755148492);
  const b = t >= 66 ? 255 : t <= 19 ? 0 : 138.5177312231 * Math.log(t - 10) - 305.0447927307;
  return [c(r), c(g), c(b)];
}
export const lampColour = (K) => new THREE.Color().setRGB(...kelvinRgb(K), THREE.SRGBColorSpace);

const deg = (v) => (v > 0 ? '+' : '') + Math.round(v) + '°';
const VIEW_LABELS = { front: 'Front', threeQuarter: '¾ left', profile: 'Profile', otherSide: '¾ right' };

export function faceTest(env) {
  const { fig, camera, controls, scene } = env;
  const state = { clean: false, hairChecked: false, framed: null, view: 'front', dist: null, pitch: R.frame.pitch, expr: 'calm', amount: 1, play: false, voice: '', line: R.speech.lines[0], sound: true, gaze: { yaw: 0, pitch: 0, focus: R.gaze.focus.start, on: false, cam: false }, light: 1, quality: '', read: '',
    lamp: { on: false, around: R.lamp.around.start, height: R.lamp.height.start, strength: R.lamp.strength.start, kelvin: R.lamp.kelvin.start },
    wet: { v: 0, dries: true, speed: R.wet.speed.start, sweat: 0 } };
  let lampL = null, lampH = null, wst = null, emo = null;
  let box = null, fill = null, lightsWas = null, liveWas = null, playT = null, readT = null, rafId = null, frames = 0, fpsAt = 0, fps = 0;
  const btn = (label, fn, title = '', on = false, id = '') => {
    const b = el('button', { type: 'button', textContent: label, title, className: on ? 'on' : '' });
    if (id) b.dataset.id = id;
    b.addEventListener('click', fn);
    return b;
  };
  const lab = (t) => el('div', { className: 'lab', textContent: t });
  const row = (...k) => el('div', { className: 'row' }, ...k);
  /** The buttons that show a state marked again (no redraw: the Face tab's other blocks keep their place). */
  const mark = () => {
    const on = (id, v) => box?.querySelector?.(`[data-id="${id}"]`)?.classList.toggle('on', !!v);
    on('ftFrame', state.framed);
    for (const v of Object.keys(R.frame.views)) on('ftView-' + v, state.framed && state.view === v);
    on('ftHold', !state.play);
    on('ftPlay', state.play);
    on('ftLookCam', state.gaze.cam);
    on('ftLookOwn', !state.gaze.on && !state.gaze.cam);
    on('ftLamp', state.lamp.on);
    for (const e of FACE_TEST_EXPRESSIONS) on('ft-expr-' + e, state.expr === e);
  };
  const headAt = () => {
    fig.group.updateMatrixWorld(true);
    return fig.bones.head.getWorldPosition(new THREE.Vector3());
  };
  /** (FEAT-355) the face's middle (frame.middle on his head: operator/rig.js headPoint), else the head bone (+ lift in faceFrame). */
  const faceMid = () => {
    const M = R.frame.middle;
    if (!M || typeof fig.headPoint !== 'function') return { at: headAt(), lift: R.frame.lift };
    fig.group.updateMatrixWorld(true);
    return { at: fig.headPoint(M[0], M[1], M[2]), lift: 0 };
  };
  const front = () => env.facing?.() ?? new THREE.Vector3(0, 0, 1).applyQuaternion(fig.group.getWorldQuaternion(new THREE.Quaternion())).setY(0).normalize();

  /* ---------- the camera up front, lit; and back ---------- */
  function frame(view = state.view) {
    if (!(view in R.frame.views)) view = 'front';
    if (!state.framed) state.framed = { p: camera.position.clone(), t: controls?.target?.clone?.() ?? null, near: camera.near };
    const m = faceMid();
    const F = faceFrame(m.at.toArray(), front().toArray(), { fov: camera.fov ?? 36, aspect: camera.aspect ?? 1, dist: state.dist, yaw: R.frame.views[view], pitch: state.pitch, lift: m.lift });
    // (FEAT-355: the Rig's overlays off while his face is framed: the boxes, hit areas and bone lines were drawn over it)
    if (!state.clean) (state.clean = true), env.clean?.(true);
    controls?.target?.fromArray?.(F.target);
    camera.position.fromArray(F.position);
    camera.lookAt(new THREE.Vector3().fromArray(F.target));
    // (WP-RIGLAYOUT2: the near plane brought in with the face (a fifth of the distance, as Edit world's 🙂 Face): the Rig's
    // 5 cm plane cut what came closer to the lens, a shoulder in profile or at a short dist; put back on Back)
    const nearNow = Math.max(0.005, Math.min(state.framed.near ?? camera.near, F.dist * 0.2));
    if (Number.isFinite(nearNow) && camera.near !== nearNow) (camera.near = nearNow), camera.updateProjectionMatrix?.();
    controls?.update?.();
    if (!fill) {
      fill = new THREE.DirectionalLight(R.fill.colour, R.fill.intensity * state.light);
      fill.name = 'faceTestFill';
      scene.add(fill, fill.target);
    }
    fill.position.copy(camera.position);
    fill.target.position.fromArray(F.target);
    state.view = view;
    mark();
    return F;
  }
  function back() {
    if (fill) scene.remove(fill, fill.target), fill.dispose?.(), (fill = null);
    if (state.clean) (state.clean = false), env.clean?.(false);
    if (state.framed) {
      if (state.framed.near != null && camera.near !== state.framed.near) (camera.near = state.framed.near), camera.updateProjectionMatrix?.();
      camera.position.copy(state.framed.p);
      if (state.framed.t) controls?.target?.copy?.(state.framed.t), camera.lookAt(state.framed.t);
      controls?.update?.();
    }
    state.framed = null;
    mark();
  }

  /* ---------- expressions ---------- */
  function express(name, amount = state.amount) {
    if (!EXPRESSIONS[name]) return false;
    clearTimeout(playT);
    state.expr = name;
    state.amount = amount;
    fig.setFaceState?.(name, amount);
    if (state.play && name !== 'calm') playT = setTimeout(() => state.expr === name && express('calm'), R.play.hold * 1000);
    playT?.unref?.();
    mark();
    return true;
  }

  /* ---------- speech: lip-sync in the expression's voice, heard ---------- */
  function say(text = state.line) {
    text = String(text ?? '').trim();
    if (!text) return null;
    state.line = text;
    const emotion = state.voice || voiceOf(state.expr);
    const L = env.looks?.() ?? {};
    const S = resolveSpeech({ text, emotion }, { agentVoice: L.voice, seed: L.seed ?? 'face test' });
    fig.say?.(text, null, S.voice);
    const heard = state.sound ? speakLine({ text, emotion }, { agentVoice: L.voice, seed: L.seed ?? 'face test' }) : null;
    return { emotion, voice: S.voice, heard: !!heard?.spoken };
  }
  const stop = () => (fig.say?.(null), globalThis.speechSynthesis?.cancel?.());

  /* ---------- hair ---------- */
  function setHair(key, value) {
    env.setLook?.(key, value);
    mark();
  }

  /* ---------- the gaze, the focus ---------- */
  function gaze(o = {}) {
    Object.assign(state.gaze, o);
    const G = state.gaze;
    mark();
    if (G.cam) return void fig.setLookAt?.(camera.position);
    if (!G.on) return void fig.setLookAt?.(null);
    const f = front(), up = new THREE.Vector3(0, 1, 0);
    const d = f.clone().applyAxisAngle(up, (G.yaw * Math.PI) / 180);
    const side = new THREE.Vector3().crossVectors(up, d).normalize();
    d.applyAxisAngle(side, (-G.pitch * Math.PI) / 180).normalize();
    const eye = headAt().add(new THREE.Vector3(0, R.frame.lift, 0));
    fig.setLookAt?.(eye.addScaledVector(d, Math.max(R.gaze.focus.min, G.focus)));
  }

  /* ---------- the stage's lights scaled: the pupils answer ---------- */
  function light(k) {
    state.light = Math.max(R.light.min, Math.min(R.light.max, +k || 0));
    if (!lightsWas) {
      lightsWas = new Map();
      for (const c of scene.children) for (const o of [c, ...c.children]) if (o.isLight && o !== fill && !lightsWas.has(o)) lightsWas.set(o, o.intensity);
    }
    for (const [o, i] of lightsWas) o.intensity = i * state.light;
    if (fill) fill.intensity = R.fill.intensity * state.light;
  }
  /* ---------- (FEAT-360) the test light: moved round his face, dimmed, its colour temperature; only while on ---------- */
  function lamp(o = {}) {
    const L = Object.assign(state.lamp, o);
    if (!L.on) {
      if (lampL) scene.remove(lampL, lampL.target), lampL.dispose?.(), (lampL = null);
      if (lampH) scene.remove(lampH), lampH.dispose?.(), (lampH = null);
      mark();
      return null;
    }
    if (!lampL) {
      lampL = new THREE.DirectionalLight();
      lampL.name = 'faceTestLamp';
      scene.add(lampL, lampL.target);
      lampH = new THREE.DirectionalLightHelper(lampL, R.lamp.handle);
      lampH.name = 'faceTestLampHandle';
      scene.add(lampH);
    }
    const m = faceMid();
    // (where it shines from: round his face as the camera's views go round it, at the handle's distance)
    const P = faceFrame(m.at.toArray(), front().toArray(), { dist: R.lamp.dist, yaw: L.around, pitch: L.height, lift: m.lift, camLift: 0 });
    lampL.position.fromArray(P.position);
    lampL.target.position.fromArray(P.target);
    lampL.color.copy(lampColour(L.kelvin));
    lampL.intensity = L.strength;
    lampL.updateMatrixWorld();
    lampL.target.updateMatrixWorld();
    lampH?.update?.();
    mark();
    return { position: P.position, target: P.target, colour: kelvinRgb(L.kelvin), intensity: L.strength };
  }

  /* ---------- (FEAT-360) wet hair, beard and skin, drying ---------- */
  function wet(v = state.wet.v, o = {}) {
    Object.assign(state.wet, o);
    state.wet.v = Math.max(0, Math.min(1, +v || 0));
    wst ??= createBodyWeather(0);
    wetHead(wst, state.wet.v);
    applyBodyWeather(fig, wst, true);
    return state.wet.v;
  }
  /** Sweat on his forehead, beading and running down, driven like body sweat. */
  function sweat(v = state.wet.sweat) {
    state.wet.sweat = Math.max(0, Math.min(1, +v || 0));
    wst ??= createBodyWeather(0);
    sweatHead(wst, state.wet.sweat);
    applyBodyWeather(fig, wst, true);
    return state.wet.sweat;
  }
  /** dt s of real time: his head dried by speed × as long (the readout's tick). → the wet. */
  function dry(dt) {
    if (!wst || !state.wet.dries || !(state.wet.v > 0)) return state.wet.v;
    state.wet.v = dryHead(wst, dt * state.wet.speed);
    applyBodyWeather(fig, wst);
    box?.querySelector?.('[data-id="ftWet"]')?.set?.(state.wet.v);
    return state.wet.v;
  }
  /* ---------- (FEAT-373) the lips out in the cold, healing indoors, licked ---------- */
  /** hours out in the weather (env: T, RH, wind m/s; indoor: healing) on his lips' exposure. → how chapped. */
  function lips(hours, env = {}) {
    wst ??= createBodyWeather(0);
    const Lp = (wst.lips ??= createLips()), E = { T: env.T ?? 15, RH: env.RH ?? 0.5, wind: [env.wind ?? 0, 0], indoor: !!env.indoor };
    for (let t = 0; t < hours * 3600; t += R.lips.step) lipWeatherStep(Lp, E, R.lips.step);
    applyBodyWeather(fig, wst, true);
    return Lp.chap;
  }
  const lightsBack = () => {
    for (const [o, i] of lightsWas ?? []) o.intensity = i;
    lightsWas = null;
    state.light = 1;
  };

  /* ---------- the quality tier for people ---------- */
  function quality(name) {
    const k = levelOf(name);
    liveWas ??= { ...LIVE };
    if (k == null) (Object.assign(LIVE, liveWas), (state.quality = ''));
    else (applyLive(presetOf(k)), (state.quality = QUALITY_LEVELS[k]));
    return LIVE.figureLadder;
  }

  /* ---------- a link down the Face tab: its block opened and shown ---------- */
  function jump(id) {
    const t = box?.querySelector?.(`[data-id="${id}"]`);
    if (!t) return false;
    if (t.tagName === 'DETAILS') (t.open = true), t.dispatch?.('toggle');
    t.scrollIntoView?.({ block: 'start', behavior: 'smooth' });
    return true;
  }

  /* ---------- the read-out: lux at his eyes, the pupil, his face's level, fps ---------- */
  const readOut = () => {
    const E = fig.eyeLife;
    state.read = `${E?.lux != null ? Math.round(E.lux) + ' lux' : '– lux'} · pupil ${E?.mm != null ? E.mm.toFixed(1) : '–'} mm · face level ${fig.faceLevel ?? '–'} · ${fig.face?.expr ?? state.expr}${state.wet.v > 0 ? ' · wet ' + state.wet.v.toFixed(2) : ''}${fps ? ' · ' + fps + ' fps' : ''}${state.quality ? ' · ' + state.quality : ''}`;
    const o = box?.querySelector?.('[data-id="ftRead"]');
    if (o) o.textContent = state.read;
    return state.read;
  };
  const raf = env.raf === undefined ? globalThis.requestAnimationFrame : env.raf;
  const tick = (now) => {
    frames++;
    if (now - fpsAt > 1000) (fps = Math.round((frames * 1000) / Math.max(1, now - fpsAt))), (frames = 0), (fpsAt = now);
    rafId = raf(tick);
  };
  const startRead = () => {
    if (readT) return;
    readT = setInterval(() => (dry(R.readEvery), readOut()), R.readEvery * 1000);
    readT.unref?.();
    if (typeof raf === 'function') (fpsAt = performance.now()), (rafId = raf(tick));
  };

  function draw(b) {
    box = b;
    const D = el('details', { open: true });
    D.dataset.id = 'faceTest';
    D.append(el('summary', { className: 'lab', textContent: '🎬 Face test' }));
    // the camera
    D.append(row(
      btn('🎥 Up front', () => frame(), 'The camera before his face, close and lit (a soft fill light from the camera)', !!state.framed, 'ftFrame'),
      ...Object.keys(R.frame.views).map((v) => btn(VIEW_LABELS[v] ?? v, () => frame(v), `The view ${deg(R.frame.views[v])} round him`, !!state.framed && state.view === v, 'ftView-' + v)),
      btn('↩ Back', back, 'The camera where it was, the fill light off', false, 'ftBack'),
    ));
    // (FEAT-355: his head dragged on the stage: turned (the Head turn sliders), or up and down (the neck's length))
    if (env.dragHead) {
      const dm = env.dragMode?.() ?? null;
      D.append(row(
        btn('✋ Turn his head', () => (env.dragHead(dm === 'turn' ? null : 'turn')), 'Drag his head on the stage to turn it (the Head turn sliders follow)', dm === 'turn', 'ftDrag-turn'),
        btn('↕ Head up/down', () => (env.dragHead(dm === 'lift' ? null : 'lift')), 'Drag his head up or down: his neck longer or shorter (the Body tab\'s neck length)', dm === 'lift', 'ftDrag-lift'),
      ));
    }
    // the expressions
    D.append(lab('Expressions'),
      rangeRow('Amount', { value: state.amount, min: R.amount.min, max: R.amount.max, step: R.amount.step, show: (v) => v.toFixed(2), rowId: 'ftAmount' }, (v) => express(state.expr, v)),
      row(btn('Hold', () => ((state.play = false), mark()), 'The expression held until another', !state.play, 'ftHold'), btn(`Play once (${R.play.hold} s)`, () => ((state.play = true), mark()), 'The expression shown, then calm again', state.play, 'ftPlay')));
    const ex = row();
    const exprButtons = () => ex.replaceChildren(...FACE_TEST_EXPRESSIONS.map((e) => btn(e, () => express(e), `His face: ${e}`, state.expr === e, 'ft-expr-' + e)));
    exprButtons();
    D.append(ex);
    // (FEAT-375, WP-EMOTE: ✎ Emotions: a new emotion by name, the face's control points as an overlay on the stage, dragged:
    // the emotion edited, or his face's parts at rest; rig/emotionEditor.js; with the stage's canvas only)
    if (env.canvas && fig.headPoint) {
      emo?.close();
      emo = emotionEditor({
        figs: () => [fig], camera, canvas: env.canvas, fields: FACE_FIELDS, express: (n) => express(n), current: () => state.expr,
        face: () => env.looks?.()?.face ?? {}, setFace: (F) => env.setLook?.('face', { ...(env.looks?.()?.face ?? {}), ...F }), changed: exprButtons,
      });
      D.append(lab('✎ Emotions: new, tweaked, the face\'s points dragged'), emo.panel());
    }
    // speech
    const pick = el('select');
    pick.dataset.id = 'ftLine';
    for (const t of R.speech.lines) pick.add(new Option(t.length > 48 ? t.slice(0, 46) + '…' : t, t, false, t === state.line));
    const txt = el('input', { type: 'text', value: state.line, placeholder: 'A line to say' });
    txt.dataset.id = 'ftText';
    txt.style.cssText = 'flex:1 1 160px;min-width:0';
    pick.addEventListener('change', () => ((txt.value = state.line = pick.value), say()));
    txt.addEventListener('keydown', (e) => e.key === 'Enter' && say(txt.value));
    const voice = el('select');
    voice.dataset.id = 'ftVoice';
    voice.add(new Option(`By the expression (${EMOTION_VOICES[voiceOf(state.expr)].label})`, ''));
    for (const k of EMOTION_SPEECH_KEYS) voice.add(new Option(EMOTION_VOICES[k].label, k, false, k === state.voice));
    voice.value = state.voice;
    voice.addEventListener('change', () => (state.voice = voice.value));
    const snd = el('input', { type: 'checkbox', checked: state.sound, title: 'Heard through the browser\'s speech' });
    snd.dataset.id = 'ftSound';
    snd.addEventListener('change', () => (state.sound = !!snd.checked));
    D.append(lab('Speech'), el('label', { className: 'sl ag' }, el('span', { textContent: 'Line' }), pick), row(txt, btn('▶ Say', () => say(txt.value), 'Said with his lips (lip-sync) in the voice below', false, 'ftSay'), btn('■', stop, 'Stopped', false, 'ftStop')),
      el('label', { className: 'sl ag' }, el('span', { textContent: 'Voice' }), voice), row(el('label', {}, snd, ' heard')));
    // hair
    D.append(lab('Hair'));
    for (const [k, label, opts, cur] of FACE_TEST_HAIR(() => env.looks?.() ?? {}, fig)) {
      if (opts === 'colour') {
        const c = el('input', { type: 'color', value: cur() });
        c.dataset.id = 'ft-' + k;
        c.addEventListener('change', () => setHair(k, c.value));
        D.append(el('label', { className: 'sl ag' }, el('span', { textContent: label }), c));
        continue;
      }
      const s = el('select');
      s.dataset.id = 'ft-' + k;
      for (const o of opts) s.add(new Option(o, o, false, o === cur()));
      s.value = cur();
      s.addEventListener('change', () => setHair(k, s.value));
      D.append(el('label', { className: 'sl ag' }, el('span', { textContent: label }), s));
    }
    // (FEAT-368, WP-JEWEL) his head jewellery (a model of each kind from the library, the metal) and the scars on his face
    D.append(lab('💍 Head jewellery'), jewelPickers(env));
    const sc = el('div');
    const scars = () => sc.replaceChildren(scarEditor({ ...env, redraw: scars }));
    scars();
    D.append(lab('Scars on the face'), sc);
    // (FEAT-355: the style shown on him: his looks name one but no hair is drawn (his hair not made yet for these looks): made now)
    if (!state.hairChecked) {
      state.hairChecked = true;
      const L = env.looks?.() ?? {};
      if (L.hair && L.hair !== 'none' && !fig.hair && fig.looks) env.setLook?.('hair', L.hair);
    }
    // the eyes and the light
    const rd = el('div', { className: 'sumbox' });
    rd.dataset.id = 'ftRead';
    const G = state.gaze;
    D.append(lab('Eyes and light'),
      rangeRow('Gaze across', { value: G.yaw, min: -R.gaze.yaw, max: R.gaze.yaw, step: 1, show: deg, rowId: 'ftGazeYaw' }, (v) => gaze({ yaw: v, on: true, cam: false })),
      rangeRow('Gaze up', { value: G.pitch, min: -R.gaze.pitch, max: R.gaze.pitch, step: 1, show: deg, rowId: 'ftGazePitch' }, (v) => gaze({ pitch: v, on: true, cam: false })),
      rangeRow('Focus (m)', { value: G.focus, min: R.gaze.focus.min, max: R.gaze.focus.max, step: 0.05, show: (v) => v.toFixed(2), rowId: 'ftFocus' }, (v) => gaze({ focus: v, on: true, cam: false })),
      row(btn('👁 At the camera', () => gaze({ cam: true }), 'He looks at you (the camera)', G.cam, 'ftLookCam'), btn('↺ His own', () => gaze({ on: false, cam: false }), 'His own glances again', !G.on && !G.cam, 'ftLookOwn')),
      rangeRow('Light ×', { value: state.light, min: R.light.min, max: R.light.max, step: R.light.step, show: (v) => v.toFixed(2), rowId: 'ftLight' }, (v) => light(v)),
      rd);
    // (FEAT-360) the test light: round his face, dimmed, warm or cool; its handle where it shines from
    const LP = state.lamp, LR = R.lamp, lampOn = (o) => (lamp({ ...o, on: true }), mark());
    D.append(lab('💡 Test light'),
      row(btn('💡 On', () => lamp({ on: !state.lamp.on }), 'A light of its own round his face (only while the face test has it on): move it, dim it, warm or cool it; the pupils, the skin and the wet look answer', LP.on, 'ftLamp')),
      rangeRow('Around', { value: LP.around, min: LR.around.min, max: LR.around.max, step: LR.around.step, show: deg, rowId: 'ftLampAround' }, (v) => lampOn({ around: v })),
      rangeRow('Height', { value: LP.height, min: LR.height.min, max: LR.height.max, step: LR.height.step, show: deg, rowId: 'ftLampHeight' }, (v) => lampOn({ height: v })),
      rangeRow('Strength', { value: LP.strength, min: LR.strength.min, max: LR.strength.max, step: LR.strength.step, show: (v) => v.toFixed(2), rowId: 'ftLampStrength' }, (v) => lampOn({ strength: v })),
      rangeRow('Colour (K)', { value: LP.kelvin, min: LR.kelvin.min, max: LR.kelvin.max, step: LR.kelvin.step, show: (v) => Math.round(v) + ' K', rowId: 'ftLampKelvin' }, (v) => lampOn({ kelvin: v })));
    // (FEAT-360) wet: his hair, beard and face's skin, drying
    const W = state.wet, WR = R.wet;
    const dries = el('input', { type: 'checkbox', checked: W.dries, title: 'Drying over time (the scenes\' model, in mild air), at the speed below' });
    dries.dataset.id = 'ftWetDries';
    dries.addEventListener('change', () => (state.wet.dries = !!dries.checked));
    D.append(lab('💧 Wet'),
      rangeRow('Wet', { value: W.v, min: 0, max: 1, step: WR.step, show: (v) => v.toFixed(2), rowId: 'ftWet' }, (v) => wet(v)),
      row(el('label', {}, dries, ' dries'), btn('🚿 Soaked', () => (wet(1), box?.querySelector?.('[data-id="ftWet"]')?.set?.(1)), 'His hair, beard and face soaked', false, 'ftSoak'), btn('Dry', () => (wet(0), box?.querySelector?.('[data-id="ftWet"]')?.set?.(0)), 'Dry at once', false, 'ftDry')),
      rangeRow('Drying ×', { value: W.speed, min: WR.speed.min, max: WR.speed.max, step: WR.speed.step, show: (v) => '× ' + Math.round(v), rowId: 'ftWetSpeed' }, (v) => (state.wet.speed = v)),
      rangeRow('Sweat', { value: W.sweat, min: 0, max: 1, step: 0.01, show: (v) => v.toFixed(2), rowId: 'ftSweat' }, (v) => sweat(v)));
    // (FEAT-373) the lips: an hour in the cold, an hour indoors, a lick
    const LC = R.lips.cold;
    D.append(lab('👄 Lips'), row(btn('🥶 An hour in the cold', () => lips(LC.hours, LC), `His lips an hour out at ${LC.T} °C, ${Math.round(LC.RH * 100)} % humidity, wind ${LC.wind} m/s: chapped, the cracks deeper (the mouth group's sliders and lip balm on top)`, false, 'ftLipCold'),
      btn('🏠 An hour indoors', () => lips(R.lips.indoors.hours, { indoor: true }), 'An hour indoors: healing', false, 'ftLipIndoors'), btn('👅 Lick', () => fig.tongueMotion('lick'), 'He licks his lips: moist for a while (in the cold wind a little more chapped after)', false, 'ftLipLick')));
    // detail
    const q = el('select');
    q.dataset.id = 'ftQuality';
    q.add(new Option('The stage\'s', ''));
    for (const k of QUALITY_LEVELS) q.add(new Option(k, k, false, k === state.quality));
    q.value = state.quality;
    q.addEventListener('change', () => quality(q.value));
    D.append(lab('Detail'), el('label', { className: 'sl ag' }, el('span', { textContent: 'Quality (people)' }), q),
      row(el('span', { textContent: 'Tongue' }), ...TONGUE_MOTIONS.map((m) => btn(m, () => fig.tongueMotion?.(m), `His tongue: ${m}`, false, 'ftTongue-' + m)), btn('■', () => fig.tongueMotion?.(null), 'Stopped', false, 'ftTongueStop')));
    // the shape, age, asymmetry and make-up: the Face tab's own blocks below, opened from here
    const J = [['Head turn', 'headTurn-yaw'], ['Head and presets', 'faceHeadPreset'], ['Skin and age', 'faceAge'], ...FACE_GROUPS.map(([g, t]) => [t, 'faceGroup-' + g])];
    D.append(lab('Shape, age and make-up (below)'), row(...J.map(([t, id]) => btn(t + ' ↓', () => jump(id), 'Its block in this tab, opened', false, 'ftJump-' + id))));
    b.append(D);
    readOut();
    startRead();
  }

  /** The test set from a page's query (?mode=rig&faceTest=1&quality=high&dist=1&pitch=5&view=profile&expr=crying&amount=0.8&say=…&focus=0.4&light=0.2&hair=curly). */
  function fromQuery(qs) {
    const n = (k) => (qs.has(k) && Number.isFinite(+qs.get(k)) ? +qs.get(k) : null);
    if (n('dist') > 0) state.dist = n('dist');
    if (n('pitch') != null) state.pitch = n('pitch');
    if (qs.get('quality')) quality(qs.get('quality'));
    if (qs.get('hair')) env.setLook?.('hair', qs.get('hair'));
    if (qs.get('beard')) env.setLook?.('beard', qs.get('beard'));
    // (WP-MOUSTACHE: &moustache=<style> his moustache a groom of its own)
    if (qs.get('moustache')) env.setLook?.('moustache', qs.get('moustache'));
    if (n('amount') != null) state.amount = n('amount');
    if (qs.get('expr')) express(qs.get('expr'));
    if (n('focus') != null) gaze({ focus: n('focus'), on: true });
    if (n('light') != null) light(n('light'));
    // (FEAT-360: &lamp=around,height,strength,kelvin the test light on; &wet=0..1 his head wet)
    if (qs.get('lamp')) {
      const [around, height, strength, kelvin] = qs.get('lamp').split(',').map(Number);
      const o = { on: true };
      for (const [k, v] of Object.entries({ around, height, strength, kelvin })) if (Number.isFinite(v)) o[k] = v;
      lamp(o);
    }
    if (n('wet') != null) wet(n('wet'));
    if (n('sweat') != null) sweat(n('sweat'));
    frame(qs.get('view') ?? 'front');
    if (qs.get('say')) say(qs.get('say'));
    return state;
  }

  function close() {
    clearTimeout(playT);
    clearInterval(readT);
    readT = null;
    if (rafId != null) globalThis.cancelAnimationFrame?.(rafId);
    rafId = null;
    if (state.framed || fill) back();
    lightsBack();
    if (state.lamp.on) lamp({ on: false });
    if (wst) clearBodyWeather(fig), (wst = null), (state.wet.v = 0), applyLips(fig, null);
    if (liveWas) Object.assign(LIVE, liveWas), (liveWas = null), (state.quality = '');
    if (state.gaze.on || state.gaze.cam) gaze({ on: false, cam: false });
    if (state.expr !== 'calm' || state.amount !== 1) (state.amount = 1), express('calm', 1);
    emo?.close();
    emo = null;
    box = null;
  }

  return { draw, frame, back, express, say, setHair, gaze, light, lamp, wet, sweat, dry, lips, quality, jump, fromQuery, readOut, close, state };
}
