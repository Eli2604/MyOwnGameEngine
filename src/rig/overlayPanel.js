/**
 * The Rig's multi-frame overlay pane (🎞 Frames): shows several moments of one piece-animation clip
 * in one picture (rig/multiFrame.js), so you see how the dog's ears, hair or jaw — or a human
 * face's brows, mouth or arm — change over time at one glance.
 *
 * Controls: object (creatures/animals/dog, creatures/humans/human-face), clip (feelings, then the single piece clips),
 * number of frames, the frame shown strong, and a canvas with the ghost frames.
 * mountFrameOverlayPanel({ host, storage }) → panel API (open, toggle, setObject, setClip,
 * setFrames, selectFrame, build, render, panel, button, status, …).
 */
import { el } from '../ui/dom.js';
import { registerPane } from '../ui/panes.js';
import { CODE_OBJECT_EXAMPLES } from '../objects/codeObjects.js';
import { readObjectDesign } from '../objects/fileObjects.js';
import { piecesOf } from '../objects/pieces.js';
import { EMOTIONS, EMOTION_KINDS, PIECE_CLIPS, emotionClip, resolveClip } from './pieceAnim.js';
import { multiFrame, overlayProjection, drawOverlay, overlayText } from './multiFrame.js';

const CSS = `
.frameOvPanel{position:fixed;left:24px;top:84px;width:min(600px,calc(100vw - 48px));max-height:calc(100vh - 110px);overflow:auto;z-index:62;background:#15181c;color:#eceae6;border:1px solid #3a3f47;border-radius:6px;padding:12px 14px;font:12px/1.45 system-ui,sans-serif;display:grid;gap:8px;box-shadow:0 8px 30px rgba(0,0,0,.45)}
.frameOvPanel[hidden]{display:none}
.frameOvPanel h3{margin:0;font-size:15px}
.frameOvPanel .foRow{display:flex;flex-wrap:wrap;gap:6px;align-items:center;padding:5px;border:1px solid #2a3037;border-radius:4px}
.frameOvPanel input,.frameOvPanel select,.frameOvPanel button{font:inherit;background:#22272e;color:#eceae6;border:1px solid #343b44;border-radius:3px;padding:2px 5px}
.frameOvPanel button{cursor:pointer}
.frameOvPanel .foSmall{color:#a9a6a0;font-size:11px}
.frameOvPanel .foOut{color:#ffcc88;min-height:16px}
.frameOvPanel canvas{width:100%;height:auto;display:block;border:1px solid #2a3037;border-radius:4px;background:#11151a}
.frameOvPanel input[type=range]{flex:1 1 140px}
`;

const OBJECTS = [
  { id: 'creatures/animals/dog', label: 'Dog (feelings)', kind: 'dog' },
  { id: 'creatures/humans/human-face', label: 'Human face (feelings)', kind: 'human' },
];

/** The clip choices for one object: the feelings of its kind first, then the shared piece clips it has. */
export function clipChoices(kind, pieces) {
  const out = [];
  const E = EMOTIONS[kind] ?? {};
  for (const name of Object.keys(E)) {
    if (emotionClip(kind, name, pieces)) out.push({ id: `emotion:${name}`, label: `${E[name].label} (feeling)`, make: () => emotionClip(kind, name, pieces) });
  }
  for (const name of Object.keys(PIECE_CLIPS)) {
    const C = resolveClip(name, pieces);
    if (C && C.tracks.length) out.push({ id: `clip:${name}`, label: `${PIECE_CLIPS[name].label ?? name} (piece clip)`, make: () => resolveClip(name, pieces) });
  }
  return out;
}

export function mountFrameOverlayPanel(o = {}) {
  const storage = o.storage ?? globalThis.localStorage;
  const panel = el('div', { id: 'frameOverlayPanel', class: 'frameOvPanel', hidden: true });
  panel.hidden = true;
  document.head?.append(el('style', {}, CSS));
  document.body.append(panel);
  try {
    registerPane(panel, { module: 'rig', id: 'frameoverlay', label: 'Multi-frame overlay', side: 'left', sides: ['left', 'right', 'float'] });
  } catch {
    /* (a bare page without the pane registry) */
  }
  const button = el('button', { class: 'frameOvBtn', title: 'Multi-frame overlay: several moments of a clip in one picture', onclick: () => api.toggle() }, '🎞 Frames');
  (o.host ?? document.body).append(button);

  const built = new Map();
  const made = (meta, mesh, pieceList) => {
    const pieces = piecesOf({ pieces: pieceList ?? [] }, mesh);
    return { meta, mesh, pieces, choices: clipChoices(meta.kind, pieces) };
  };
  // (made by its code, or read from its file where that is its source: the dog, FEAT-200; till it is read, no clips)
  const buildObject = (id) => {
    if (built.has(id)) return built.get(id);
    const meta = OBJECTS.find((x) => x.id === id) ?? OBJECTS[0];
    const R = CODE_OBJECT_EXAMPLES.find((r) => r.id === meta.id && r.build);
    let val;
    if (R) {
      const B = R.build();
      val = made(meta, B.mesh, B.pieces);
    } else {
      val = { meta, mesh: null, pieces: [], choices: [] };
      val.loading = readObjectDesign(meta.id).then(({ entry, mesh }) => {
        built.set(id, made(meta, mesh, entry.pieces));
        if (api.objectId === id) api.render();
      });
    }
    built.set(id, val);
    return val;
  };

  const api = {
    panel,
    button,
    storage,
    open: false,
    objectId: OBJECTS[0].id,
    clipId: '',
    count: 5,
    selected: null,
    yaw: 0.55,
    result: null,
    status: '',
    get data() {
      return buildObject(this.objectId);
    },
    /** Its object read (one whose file is its source comes a moment later). → Promise. */
    ready() {
      return Promise.resolve(buildObject(this.objectId).loading);
    },
    toggle() {
      this.open = !this.open;
      panel.hidden = !this.open;
      button.classList.toggle('on', this.open);
      if (this.open) this.render();
    },
    show() {
      this.open = true;
      panel.hidden = false;
      button.classList.add('on');
      this.render();
    },
    setObject(id) {
      if (!OBJECTS.some((x) => x.id === id)) return;
      this.objectId = id;
      this.clipId = '';
      this.selected = null;
      this.render();
    },
    setClip(id) {
      const d = this.data;
      if (!d.choices.some((c) => c.id === id)) return;
      this.clipId = id;
      this.selected = null;
      this.render();
    },
    setFrames(n) {
      this.count = Math.max(2, Math.min(12, Math.round(Number(n) || 5)));
      this.selected = null;
      this.render();
    },
    selectFrame(i) {
      const n = this.count;
      this.selected = Math.max(0, Math.min(n - 1, Math.round(Number(i) || 0)));
      this.render();
    },
    setYaw(v) {
      this.yaw = Number.isFinite(+v) ? +v : this.yaw;
      this.render();
    },
    /** Build the current multi-frame result (used by render and by tests). */
    build() {
      const d = this.data;
      const choice = d.choices.find((c) => c.id === this.clipId) ?? d.choices[0];
      if (!choice) { this.result = null; return null; }
      this.clipId = choice.id;
      const clip = choice.make();
      if (!clip) { this.result = null; return null; }
      this.result = multiFrame(d.mesh, d.pieces, clip, { frames: this.count });
      if (!Number.isInteger(this.selected) || this.selected >= this.count) this.selected = this.count - 1;
      this.projection = overlayProjection(this.result, { width: 560, height: 400, yaw: this.yaw });
      this.status = overlayText(this.result);
      return this.result;
    },
    render() {
      if (!this.open) return;
      const d = this.data;
      panel.replaceChildren();
      panel.append(el('h3', {}, '🎞 Multi-frame overlay ', el('span', { class: 'foSmall' }, 'one clip at several times, overlaid in one picture')));
      const R = this.build();
      const objSel = el('select', { title: 'The object', onchange: (e) => this.setObject(e.target.value) },
        ...OBJECTS.map((x) => el('option', { value: x.id, selected: x.id === this.objectId }, x.label)));
      const clipSel = el('select', { title: 'The clip to show', onchange: (e) => this.setClip(e.target.value) },
        ...d.choices.map((c) => el('option', { value: c.id, selected: c.id === this.clipId }, c.label)));
      const countIn = el('input', { type: 'number', min: 2, max: 12, step: 1, value: this.count, title: 'How many frames over the clip', style: 'width:48px', onchange: (e) => this.setFrames(+e.target.value) });
      const yawIn = el('input', { type: 'range', min: -3.14, max: 3.14, step: 0.05, value: this.yaw, title: 'Turn the view', oninput: (e) => this.setYaw(+e.target.value) });
      const bar = el('div', { class: 'foRow' }, el('span', { class: 'foSmall' }, 'object'), objSel, el('span', { class: 'foSmall' }, 'clip'), clipSel, el('span', { class: 'foSmall' }, 'frames'), countIn, el('button', { title: 'Close', onclick: () => this.toggle() }, '✕ Close'));
      panel.append(bar);
      if (!R) {
        panel.append(el('p', { class: 'foSmall' }, 'This object has no piece clip for these pieces.'));
        return;
      }
      // canvas: the overlaid frames (ghost frames behind the selected one)
      const canvas = el('canvas', { width: 560, height: 400, title: 'All frames at once: early frames blue, late frames orange; the selected frame is strong' });
      panel.append(canvas);
      try {
        const ctx = canvas.getContext?.('2d');
        const drew = drawOverlay(ctx, this.projection, {
          selected: this.selected,
          caption: `${R.clip.label} — ${R.clip.length.toFixed(2)} s, ${R.count} frames (blue early → orange late)`,
        });
        if (!drew) panel.append(el('p', { class: 'foSmall' }, 'The canvas is not available here; the frame times are listed below.'));
      } catch (e) {
        panel.append(el('p', { class: 'foSmall' }, `The picture could not be drawn: ${e?.message ?? e}`));
      }
      const scrub = el('input', { type: 'range', min: 0, max: R.count - 1, step: 1, value: this.selected, title: 'Frame shown strong', oninput: (e) => this.selectFrame(+e.target.value) });
      panel.append(el('div', { class: 'foRow' }, el('span', { class: 'foSmall' }, 'strong frame'), scrub, el('span', { class: 'foSmall' }, `t ${R.frames[this.selected].t.toFixed(2)} s (${Math.round(R.frames[this.selected].u * 100)}%)`), el('span', { class: 'foSmall' }, 'turn'), yawIn));
      const legend = R.frames.map((f) => `#${f.i} t ${f.t.toFixed(2)}s`).join(' · ');
      panel.append(el('div', { class: 'foSmall' }, overlayText(R)));
      panel.append(el('div', { class: 'foSmall' }, legend));
      panel.append(el('div', { class: 'foOut' }, this.status));
    },
  };
  return api;
}

export { EMOTION_KINDS };
