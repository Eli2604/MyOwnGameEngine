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
 *     o: { clock (TransportClock), state() → { id, label, T (s), loops, overridden, edited } | null,
 *          pause(), play(), step(k), seek(u), paths(on), active() → may the keys act now }
 *   mountSaveRow(el, o)    in the Rig's second row after its section buttons: 💾 Save (a built-in's
 *                          copy: it overrides the built-in everywhere it is played; a custom clip:
 *                          kept), Save as… (a new animation: its name and group), ↺ Revert to
 *                          original, and the mark.
 *     o: { state() → { id, label, builtin, overridden, edited } | null, save() → message,
 *          saveAs({ name, group }) → message, revert() → message, groups() → names }
 *
 * No three.js here, only the DOM (the tests drive it with test/fakeDom.js).
 */
export const SPEEDS = [[0.1, '×0.1'], [0.25, '×0.25'], [0.5, '×0.5'], [1, '×1'], [1.5, '×1.5'], [2, '×2']];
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
  bar.append(play, back, fwd, scrub, time, brk, rate, speed, loop, paths, name, mark);
  el.append(bar);
  const key = (e) => {
    if (!o.active?.()) return;
    const t = e.target?.tagName;
    if ((t === 'INPUT' && e.target.type !== 'range') || t === 'TEXTAREA' || t === 'SELECT' || e.target?.isContentEditable) return;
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
  let lastU = -1;
  function tick() {
    const s = o.state?.();
    bar.hidden = !s;
    if (!s) return;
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
  return { el: bar, tick, dispose: () => globalThis.window?.removeEventListener?.('keydown', key), get pathsOn() {
    return pathsOn;
  } };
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
      nameIn.focus?.();
    }
  }, 'clipSaveAs');
  const revert = button('↺ Revert to original', 'The built-in clip as made: the saved copy (and any edit not saved) dropped', () => say(o.revert?.()), 'clipRevert');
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
  row.append(save, saveAs, revert, mark, form, msg);
  el.append(row);
  function refresh() {
    const s = o.state?.();
    row.hidden = !s;
    if (!s) return;
    save.disabled = !s.edited;
    revert.disabled = !(s.builtin && (s.overridden || s.edited));
    revert.hidden = !s.builtin;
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
.saveRow.saveRow .saveAsForm{display:inline-flex;gap:4px;align-items:center}
.saveRow.saveRow .saveAsForm input{background:#2a2a2f;color:#eceae6;border:0;border-radius:4px;height:22px;padding:0 6px;width:150px}
.saveRow.saveRow .saveMsg{color:#a9a6a0;font-size:12px}
.saveRow.saveRow .saveMark{white-space:nowrap}
.transport.transport[hidden],.saveRow.saveRow[hidden],.saveRow.saveRow [hidden]{display:none}
@media (max-width:900px){.transport.transport{width:calc(100% - 16px);min-width:0;bottom:70px}}
`;
  document.head.append(s);
}
