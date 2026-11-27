import { PreviewClock, PREVIEW_RATES } from '../operator/animAdjust.js';
import { GROUP_NAMES } from '../editor/animations.js';

/**
 * The Rig's transport bar and its Save row: any clip the selected man plays there, built-in or
 * custom, played, paused, stepped and scrubbed (rig/stage.js drives the figure by it), and the
 * clip edited at the frame shown saved over the built-in, as a new animation, or reverted.
 *
 *   mountTransport(el, o)  the bar (bottom middle of the stage, above the hint line):
 *                          ▶ / ⏸ (Space), ◀ ▶ a frame back and on (the arrow keys), the scrub,
 *                          the time and frame, the frame rate of a step, the speed, ⟲ loop, the
 *                          paths of the hands and feet shown, and what plays: its name, and
 *                          "overridden" (a built-in edited and saved: ai/customAnims.js) or
 *                          "edited, not saved".
 *                          ↶ ↷ undo and redo an edit (Ctrl+Z, Ctrl+Y or Ctrl+Shift+Z); the skeleton
 *                          (🦴: off, over the body, the body ghosted, alone) and the flow of the
 *                          moves (Trails, Onion, Strobe, ➶ velocity: rig/motionViz.js). It is the
 *                          one transport for the Clips folder and the docked editors (the card's ✏️
 *                          editor, the new-animation editor) alike. Over an object with no clips
 *                          (the dragon) only the skeleton shows on it (state's only: 'skeleton').
 *                          It sits above the editor's hint line, however many lines that is.
 *     o: { clock (TransportClock), state() → { id, label, T (s), loops, overridden, edited, canUndo,
 *          canRedo, only } | null, pause(), play(), step(k), seek(u), paths(on), undo(), redo(),
 *          skeleton(mode), flow(F: the flow's options, changed), flowState (its options: FLOW0),
 *          active() → may the keys act now }
 *   mountFlowOptions(el, F, changed)  the flow's options in the Clips folder: which joints have
 *                          trails, the onion's frames each side and their step, the strobe's every
 *                          Nth frame, the built-in's paths under the edit's, the velocity's joint
 *   mountSaveRow(el, o)    in the Rig's second row after its section buttons: 💾 Save (a built-in's
 *                          copy: it overrides the built-in everywhere it is played; a custom clip:
 *                          kept), Save as… (a new animation: its name and group), ↺ Revert to
 *                          original, and the mark.
 *                          ⤓ Bake to keys (the whole clip sampled into keys: retimed as a recording);
 *                          ⇪ To the project (the saved animations into src/data/clips.js: the dev
 *                          server's save, or a download to merge with scripts/clips.mjs).
 *     o: { state() → { id, label, builtin, overridden, edited, baked } | null, save() → message,
 *          saveAs({ name, group }) → message, revert() → message, groups() → names,
 *          bake() → message, toProject() → message or a promise of one }
 *
 * No three.js here, only the DOM (the tests drive it with test/fakeDom.js).
 */
export const SPEEDS = [[0.1, '×0.1'], [0.25, '×0.25'], [0.5, '×0.5'], [1, '×1'], [1.5, '×1.5'], [2, '×2']];
export const SKELETON_MODES = [['off', '🦴 Off'], ['over', '🦴 Over the body'], ['ghost', '🦴 Body ghosted'], ['only', '🦴 Skeleton only']];
export const FLOW_JOINTS = { handL: 'Left hand', handR: 'Right hand', footL: 'Left foot', footR: 'Right foot', head: 'Head', hips: 'Pelvis', muzzle: 'Weapon muzzle' };
/** The flow's options as they start: trails of the hands and feet, three onion frames each side, a strobe every 3rd frame. */
export const FLOW0 = () => ({ trails: false, onion: false, strobe: false, arrows: false, base: true, joints: ['handL', 'handR', 'footL', 'footR'], onionN: 3, onionStep: 2, strobeN: 3, joint: 'handR' });
/**
 * Where the bar's bottom goes (px from the stage's bottom) so it sits above the hint line: hint
 * (its rect, or null when hidden), the window's height, the gap. At least min.
 */
export function stackBottom(hint, viewH, gap = 8, min = 62) {
  if (!hint || !(hint.height > 0)) return min;
  return Math.max(min, Math.round(viewH - hint.top + gap));
}
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const fmt = (v, d = 2) => (Math.round(v * 10 ** d) / 10 ** d).toFixed(d);

/**
 * The transport's clock: the preview's (operator/animAdjust.js PreviewClock), with a speed and a
 * loop of its own, and exact: paused where the clip was, it holds that very pose (not the frame
 * before it); a step goes a frame of the rate from there.
 */
export class TransportClock extends PreviewClock {
  constructor() {
    super();
    this.speed = 1;
    this.loop = true;
    this.playing = false;
  }
  /** On by dt (times the speed): round the end if it loops, else held at the end (paused). */
  advance(dt, period, loops) {
    if (!this.playing) return this;
    this.t += dt * this.speed;
    if (this.t >= period) {
      if (loops || this.loop) this.t %= period;
      else {
        this.t = period;
        this.playing = false;
      }
    }
    return this;
  }
  shown(period, loops = true) {
    const t = this.t;
    return loops ? ((t % period) + period) % period : clamp(t, 0, period);
  }
  step(k, period, loops = true) {
    this.playing = false;
    let t = this.shown(period, loops) + k / this.stepFps;
    t = loops ? ((t % period) + period) % period : clamp(t, 0, period);
    this.t = t;
    return this;
  }
  /** Its phase (0..1) of a clip period s long. */
  u(period, loops = true) {
    return period > 0 ? clamp(this.shown(period, loops) / period, 0, 1) : 0;
  }
}

const mk = (tag, cls, text) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
};
const button = (label, title, fn, id) => {
  const b = mk('button', null, label);
  b.type = 'button';
  b.title = title;
  if (id) b.dataset.id = id;
  b.addEventListener('click', fn);
  return b;
};
const select = (opts, value, on, id) => {
  const s = document.createElement('select');
  for (const [k, l] of opts) s.add(new Option(l, String(k), false, String(k) === String(value)));
  s.value = String(value);
  if (id) s.dataset.id = id;
  s.addEventListener('change', () => on(s.value));
  return s;
};

/** The transport bar. Returns { el, tick(), dispose() }. */
export function mountTransport(el, o) {
  const C = o.clock;
  const bar = mk('div', 'transport');
  bar.setAttribute('role', 'toolbar');
  bar.setAttribute('aria-label', 'Clip transport');
  const play = button('▶', 'Play or pause (Space): paused, he holds the pose; edit it at that frame (the Clips folder on the right)', () => (C.playing ? o.pause?.() : o.play?.()), 'trPlay');
  const back = button('◀', 'A frame back (←)', () => o.step?.(-1), 'trBack');
  const fwd = button('▶|', 'A frame on (→)', () => o.step?.(1), 'trFwd');
  const scrub = document.createElement('input');
  scrub.type = 'range';
  scrub.min = 0;
  scrub.max = 1000;
  scrub.value = 0;
  scrub.dataset.id = 'trScrub';
  scrub.className = 'trScrub';
  scrub.setAttribute('aria-label', 'Scrub through the clip');
  scrub.addEventListener('input', () => o.seek?.(+scrub.value / 1000));
  const time = mk('span', 'trTime', '–');
  time.dataset.id = 'trTime';
  const rate = select(PREVIEW_RATES.filter(([f]) => f), C.fps, (v) => (C.fps = +v), 'trRate');
  rate.title = 'A step: one frame at this rate';
  const speed = select(SPEEDS, C.speed, (v) => (C.speed = +v), 'trSpeed');
  speed.title = 'The speed it plays at';
  const loop = button('⟲', 'Loop: again from the start at its end (off: it stops on its last frame)', () => {
    C.loop = !C.loop;
    loop.setAttribute('aria-pressed', String(C.loop));
  }, 'trLoop');
  loop.setAttribute('aria-pressed', String(C.loop));
  let pathsOn = true;
  const paths = button('〰 Paths', 'The paths of his hands and feet over the clip, drawn as lines (worked out when he is paused)', () => {
    pathsOn = !pathsOn;
    paths.setAttribute('aria-pressed', String(pathsOn));
    o.paths?.(pathsOn);
  }, 'trPaths');
  paths.setAttribute('aria-pressed', 'true');
  const name = mk('span', 'trName', '');
  name.dataset.id = 'trName';
  const mark = mk('span', 'trMark', '');
  mark.dataset.id = 'trMark';
  // (two lines: the controls and the scrub; then its settings and what plays)
  const brk = mk('span', 'trBreak');
  // undo and redo an edit
  const undo = button('↶', 'Undo the last edit (Ctrl+Z)', () => o.undo?.(), 'trUndo');
  const redo = button('↷', 'Redo it (Ctrl+Y)', () => o.redo?.(), 'trRedo');
  // the skeleton and the flow of the moves (rig/motionViz.js)
  const F = o.flowState ?? FLOW0();
  const skel = select(SKELETON_MODES, 'off', (v) => o.skeleton?.(v), 'trSkel');
  skel.title = 'The skeleton: its bones and joints over him (the picked bone in orange), with the body ghosted, or alone';
  const flowBtn = (label, k, title, id) => {
    const b = button(label, title, () => {
      F[k] = !F[k];
      b.setAttribute('aria-pressed', String(F[k]));
      o.flow?.(F);
    }, id);
    b.setAttribute('aria-pressed', String(!!F[k]));
    return b;
  };
  const trails = flowBtn('Trails', 'trails', 'Trails of the hands, feet (and more: the Clips folder) over the clip, coloured by speed (blue slow, red fast), a tick at each frame, a long one at each key', 'trTrails');
  const onion = flowBtn('Onion', 'onion', 'Onion skin: the skeleton a few frames before (blue) and after (orange) the one shown, fading', 'trOnion');
  const strobe = flowBtn('Strobe', 'strobe', 'Strobe: the skeleton at every Nth frame along his path: the whole move in one picture', 'trStrobe');
  const arrows = flowBtn('➶', 'arrows', 'The velocity of the picked joint (an arrow: its length the speed)', 'trArrows');
  bar.append(play, back, fwd, undo, redo, scrub, time, brk, rate, speed, loop, paths, skel, trails, onion, strobe, arrows, name, mark);
  el.append(bar);
  const clipOnly = [play, back, fwd, undo, redo, scrub, time, brk, rate, speed, loop, paths, trails, onion, strobe, arrows, mark];
  const key = (e) => {
    if (!o.active?.()) return;
    const t = e.target?.tagName;
    if ((t === 'INPUT' && e.target.type !== 'range') || t === 'TEXTAREA' || t === 'SELECT' || e.target?.isContentEditable) return;
    if ((e.ctrlKey || e.metaKey) && (e.code === 'KeyZ' || e.code === 'KeyY')) {
      e.preventDefault?.();
      if (e.code === 'KeyY' || e.shiftKey) o.redo?.();
      else o.undo?.();
      return;
    }
    if (e.code === 'ArrowLeft' || e.code === 'ArrowRight') {
      e.preventDefault?.();
      o.step?.(e.code === 'ArrowLeft' ? -1 : 1);
    } else if (e.code === 'Space' && t !== 'BUTTON') {
      e.preventDefault?.();
      if (C.playing) o.pause?.();
      else o.play?.();
    }
  };
  globalThis.window?.addEventListener?.('keydown', key);
  let lastU = -1, placed = 0;
  /** Above the hint line (#editHint), however many lines it has (checked now and then). */
  function place(force = false) {
    if (!force && ++placed % 20) return;
    const h = globalThis.document?.getElementById?.('editHint');
    const r = h && !h.hidden ? h.getBoundingClientRect?.() : null;
    bar.style.bottom = stackBottom(r, globalThis.innerHeight ?? 0) + 'px';
  }
  function tick() {
    const s = o.state?.();
    bar.hidden = !s;
    if (!s) return;
    place();
    // (an object with no clips: only the skeleton)
    const only = s.only === 'skeleton';
    for (const x of clipOnly) x.hidden = only;
    bar.classList.toggle('skelOnly', only);
    if (only) {
      name.textContent = s.label ?? '';
      return;
    }
    undo.disabled = !s.canUndo;
    redo.disabled = !s.canRedo;
    play.textContent = C.playing ? '⏸' : '▶';
    const T = s.T, L = s.loops;
    const u = C.u(T, L);
    if (u !== lastU || !C.playing) scrub.value = String(Math.round(u * 1000));
    lastU = u;
    time.textContent = `${fmt(C.shown(T, L))} / ${fmt(T)} s · ${Math.round(C.shown(T, L) * C.stepFps)}/${Math.max(1, Math.round(T * C.stepFps))}`;
    time.title = `The time into the clip, its length; the frame (at 1/${C.stepFps} s) of how many`;
    name.textContent = s.label ?? s.id;
    name.title = s.id;
    mark.textContent = s.edited ? '● edited, not saved' : s.overridden ? '● overridden' : '';
    mark.className = 'trMark' + (s.edited ? ' edited' : s.overridden ? ' over' : '');
    mark.title = s.edited ? 'Changed here: Save (the second row) to keep it, Revert to drop it' : s.overridden ? 'A built-in clip edited and saved: this copy plays in its place everywhere (Revert to original in the second row)' : '';
  }
  tick();
  place(true);
  return {
    el: bar,
    tick,
    place,
    flow: F,
    /** The skeleton's mode shown (when it is set from elsewhere). */
    setSkeleton: (m) => (skel.value = m),
    dispose: () => globalThis.window?.removeEventListener?.('keydown', key),
    get pathsOn() {
      return pathsOn;
    },
  };
}

/** The flow's options (in the Clips folder). Returns { el, refresh }. */
export function mountFlowOptions(el, F, changed) {
  const box = mk('div', 'flowOpts');
  box.dataset.id = 'flowOpts';
  const draw = () => {
    box.replaceChildren();
    box.append(mk('div', 'lab', 'Trails of'));
    const row = mk('div', 'flowJoints');
    for (const [j, label] of Object.entries(FLOW_JOINTS)) {
      const l = mk('label', 'ae-ck');
      const i = document.createElement('input');
      i.type = 'checkbox';
      i.checked = F.joints.includes(j);
      i.dataset.id = 'fj_' + j;
      i.addEventListener('change', () => {
        F.joints = i.checked ? [...new Set([...F.joints, j])] : F.joints.filter((x) => x !== j);
        changed?.(F);
      });
      l.append(i, mk('span', null, label));
      row.append(l);
    }
    box.append(row);
    const num = (label, k, min, max, id) => {
      const l = mk('label', 'ae-sl');
      const i = document.createElement('input');
      i.type = 'range';
      i.min = min;
      i.max = max;
      i.step = 1;
      i.value = F[k];
      i.dataset.id = id;
      const b = mk('b', null, String(F[k]));
      i.addEventListener('input', () => {
        F[k] = +i.value;
        b.textContent = i.value;
        changed?.(F);
      });
      l.append(mk('span', null, label), i, b);
      return l;
    };
    const base = mk('label', 'ae-ck');
    const bi = document.createElement('input');
    bi.type = 'checkbox';
    bi.checked = F.base !== false;
    bi.dataset.id = 'flowBase';
    bi.addEventListener('change', () => {
      F.base = bi.checked;
      changed?.(F);
    });
    base.append(bi, mk('span', null, 'The built-in’s paths under the edit’s (faint, dashed)'));
    const jl = mk('label', 'ae-sl');
    jl.append(mk('span', null, 'Velocity of'), select(Object.entries(FLOW_JOINTS), F.joint, (v) => {
      F.joint = v;
      changed?.(F);
    }, 'flowJoint'));
    box.append(num('Onion: frames each side', 'onionN', 1, 8, 'onionN'), num('Onion: every how many frames', 'onionStep', 1, 6, 'onionStep'), num('Strobe: every Nth frame', 'strobeN', 1, 12, 'strobeN'), base, jl);
  };
  draw();
  el.append(box);
  return { el: box, refresh: draw };
}

/** The Save row (in the Rig's second row). Returns { el, refresh() }. */
export function mountSaveRow(el, o) {
  const row = mk('span', 'saveRow');
  row.dataset.id = 'saveRow';
  const msg = mk('span', 'saveMsg', '');
  msg.dataset.id = 'saveMsg';
  const say = (m) => (msg.textContent = m ?? '');
  const save = button('💾 Save', 'Keep the clip as edited: a built-in one is overridden everywhere it is played (the Rig, Play, the agents, the movies); kept in this browser and in the library export', () => say(o.save?.()), 'clipSave');
  const saveAs = button('Save as…', 'Keep it as a new animation, with a name and a group (in the library: the cards, the skill tree)', () => {
    form.hidden = !form.hidden;
    if (!form.hidden) {
      const s = o.state?.();
      nameIn.value = s ? `${s.label} (edited)` : '';
      // (a popover under the button, over the stage: not inline, where it made the bar's row wrap)
      const r = saveAs.getBoundingClientRect?.();
      if (r && globalThis.innerWidth) {
        form.style.left = `${Math.max(8, Math.min(r.left, globalThis.innerWidth - 360))}px`;
        form.style.top = `${r.bottom + 6}px`;
      }
      nameIn.focus?.();
    }
  }, 'clipSaveAs');
  const revert = button('↺ Revert to original', 'The built-in clip as made: the saved copy (and any edit not saved) dropped', () => say(o.revert?.()), 'clipRevert');
  const bake = button('⤓ Bake to keys', 'The whole clip recorded into keys (every bone, the root, 12 a second) over the rest pose: the motion all there to retime and edit, not only the changes', () => say(o.bake?.()), 'clipBake');
  const toProject = button('⇪ To the project', 'The animations saved in this browser into the project (src/data/clips.js: shipped with the game). With the dev server’s save on (serve.mjs --dev-save) it is written; else clips.json is downloaded to put in with scripts/clips.mjs', () => {
    say('…');
    Promise.resolve(o.toProject?.()).then(say, (e) => say(String(e?.message ?? e)));
  }, 'clipToProject');
  const mark = mk('span', 'saveMark', '');
  mark.dataset.id = 'saveMark';
  // the Save as form: its name and group
  const form = mk('span', 'saveAsForm');
  form.hidden = true;
  const nameIn = document.createElement('input');
  nameIn.type = 'text';
  nameIn.placeholder = 'Name';
  nameIn.dataset.id = 'saveAsName';
  nameIn.setAttribute('aria-label', 'Name of the new animation');
  const groups = () => [...new Set([...(o.groups?.() ?? GROUP_NAMES)])];
  let group = 'Other';
  const groupSel = select(groups().map((g) => [g, g]), group, (v) => (group = v), 'saveAsGroup');
  groupSel.setAttribute('aria-label', 'Its group');
  const ok = button('Save', 'Save it as a new animation', () => {
    const name = nameIn.value.trim();
    if (!name) return say('Give it a name');
    say(o.saveAs?.({ name, group: groupSel.value || group }));
    form.hidden = true;
  }, 'saveAsOk');
  const cancel = button('✕', 'Cancel', () => (form.hidden = true), 'saveAsCancel');
  form.append(nameIn, groupSel, ok, cancel);
  form.setAttribute('role', 'dialog');
  form.setAttribute('aria-label', 'Save as a new animation');
  form.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') (e.stopPropagation?.(), (form.hidden = true));
    if (e.key === 'Enter') ok.click();
  });
  row.append(save, saveAs, revert, bake, toProject, mark, form, msg);
  el.append(row);
  function refresh() {
    const s = o.state?.();
    row.hidden = !s;
    if (!s) return;
    save.disabled = !s.edited;
    revert.disabled = !(s.builtin && (s.overridden || s.edited));
    revert.hidden = !s.builtin;
    bake.disabled = !!s.baked;
    mark.textContent = s.edited ? '● edited' : s.overridden ? '● overridden' : '';
    mark.className = 'saveMark' + (s.edited ? ' edited' : s.overridden ? ' over' : '');
  }
  refresh();
  return { el: row, refresh, say, form };
}

if (typeof document !== 'undefined' && document.head && !document.getElementById('tr-style')) {
  const s = document.createElement('style');
  s.id = 'tr-style';
  s.textContent = `
.transport.transport{position:absolute;left:50%;transform:translateX(-50%);bottom:62px;display:flex;align-items:center;gap:5px;padding:5px 8px;border-radius:8px;
  background:rgba(18,18,22,.86);color:#eceae6;font:12px/1.3 system-ui,-apple-system,'Segoe UI',sans-serif;z-index:5;width:min(560px,calc(100% - 600px));min-width:380px;flex-wrap:wrap}
.transport.transport button,.transport.transport select{background:#2a2a2f;color:#eceae6;border:0;border-radius:4px;min-height:24px;padding:2px 7px;font:inherit;cursor:pointer;
  text-transform:none;letter-spacing:0;font-weight:400;box-shadow:none}
.transport.transport button:hover{background:#3a3a40}
.transport.transport button[aria-pressed="true"]{background:rgba(255,154,74,.25);box-shadow:inset 0 0 0 1px #ff9a4a}
.transport.transport .trScrub{flex:1 1 120px;min-width:80px;accent-color:#ff9a4a}
.transport.transport .trTime{font-variant-numeric:tabular-nums;color:#a9a6a0;white-space:nowrap;flex:none}
.transport.transport .trScrub{order:0}
.transport.transport .trBreak{flex-basis:100%;height:0}
.transport.transport .trName{font-weight:600;color:#ff9a4a;max-width:180px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.transport.transport .trMark.over,.saveMark.over{color:#7cc8ff}
.transport.transport .trMark.edited,.saveMark.edited{color:#ffd27a}
.saveRow.saveRow{display:inline-flex;align-items:center;gap:6px;margin-left:12px;padding-left:12px;border-left:1px solid rgba(255,255,255,.15)}
.saveRow.saveRow button{text-transform:none;letter-spacing:0}
.saveRow.saveRow button:disabled{opacity:.4}
.saveRow.saveRow .saveAsForm{position:fixed;z-index:70;display:flex;gap:6px;align-items:center;padding:8px 10px;border-radius:8px;background:rgb(24,24,28);border:1px solid rgba(255,154,74,.6);box-shadow:0 10px 30px rgba(0,0,0,.5)}
.saveRow.saveRow .saveAsForm select{max-width:150px}
.saveRow.saveRow{white-space:nowrap;flex-wrap:nowrap}
.saveRow.saveRow .saveMsg{max-width:260px;overflow:hidden;text-overflow:ellipsis}
.saveRow.saveRow .saveAsForm input{background:#2a2a2f;color:#eceae6;border:0;border-radius:4px;height:22px;padding:0 6px;width:150px}
.saveRow.saveRow .saveMsg{color:#a9a6a0;font-size:12px}
.saveRow.saveRow .saveMark{white-space:nowrap}
.transport.transport[hidden],.saveRow.saveRow[hidden],.saveRow.saveRow [hidden]{display:none}
.transport.transport button:disabled{opacity:.4;cursor:default}
.transport.transport [hidden]{display:none}
.transport.transport.skelOnly{width:auto;min-width:0}
.rigst .flowOpts .flowJoints{display:grid;grid-template-columns:1fr 1fr;gap:2px 8px}
@media (max-width:900px){.transport.transport{width:calc(100% - 16px);min-width:0}}
`;
  document.head.append(s);
}
