import { ADJ_BONES, BONE_LABELS, IK_TARGETS, PREVIEW_RATES, evalKeys, setKey, removeKey } from '../operator/animAdjust.js';
import { HANDS } from '../ai/customReg.js';
import { KINDS, EVENT_TYPES, ROOT6, copyPose, pastePose, mirrorAt, mirrorClip } from '../ai/customAnims.js';
import { GROUP_NAMES } from './animations.js';
import { keyTimes, moveKeys, deleteKeys, scaleKeys, copyKeys, pasteKeys } from '../rig/clipHistory.js';
import { mk, slider as rangeRow } from '../ui/dom.js';
import { EMO_LANE, laneKeys, addEmotionKey, setEmotionKey, moveEmotionKeys, deleteEmotionKeys, copyEmotionKeys, pasteEmotionKeys, keySpan, keyWeight, laneBlend, keyNear, emotionColour } from '../rig/emotionLane.js';
import { emotionNames } from '../sim/faceEmotions.js';
import { FEEL } from '../sim/emotionKeys.js';

/**
 * A new animation and its editor (the Rig: "+ New animation" in the animations overlay and the
 * animation editor; ai/customAnims.js).
 *
 * mountNewClip(el, o): the form: its name, label and group (one of the animations' groups or a new
 * one); start from blank (the rest pose), a duplicate of a clip, or a recording of one (its poses
 * sampled into keys); its length, loop or once. o: { clips: [[id, label]], create({ name, label,
 * group, from, source, length, loop }) }.
 *
 * mountClipEditor(el, o): the whole body keyed over the clip.
 *   Clip       its label, group; length, loop or once, blend in and out
 *   Preview    play or pause, 1/24, 1/30, 1/60 s or stepped (◀ ▶, the arrow keys), the scrub, the
 *              events marked along it; onion skin (the poses at the keys before and after, ghosts)
 *   Bones      a bone (the list, or clicked on the figure): x, y, z at the time shown, keyed there; its curves
 *   Root       x, y, z (moved) and pitch, turn, roll (turned) keyed over the clip: jumps, rolls, steps
 *   IK         per hand and foot: its point (figure space) and weight keyed at the time shown; "pin it
 *              here" keys it where it is now (or where its ball was dragged)
 *   Pose       mirror the pose here (or the whole clip), copy a pose and paste it at another key
 *   Events     a sound, a hit window (its end, damage, reach), a release, a footstep, at their times
 *   Needs      what he needs in his hands, which kinds of agent play it
 *   Skill tree a node for it: in a discipline that is there or a new one (its name, icon, colour),
 *              its tier, cost and what it needs first
 *   Save       into the library (in use at once); delete; export
 * o: { get() → the clip (changed in place), changed(), clock (PreviewClock), endOf(limb) → [x, y, z]
 * (figure space, now), setOnion(on), setGizmos(on), selectBone(name), disciplines() → [[key,
 * label, custom]], nodesOf(d) → [[id, label]], groups() → names, save() → message, remove() →
 * message, exportJSON() → message, back(), newClip() }. Returns { refresh, tick, selectBone, dispose }.
 *
 * In the Rig's Clips folder, on any clip played there (a built-in one's editable copy:
 * ai/customAnims.js overrideClip), it is mounted with fewer sections and the Rig's transport bar
 * (rig/clipTransport.js) for its preview: o.sections (the ones drawn: 'clip', 'preview', 'bones',
 * 'root', 'ik', 'pose', 'events', 'needs', 'skill', 'save'; all if not given), o.keys (false: the
 * transport has Space and the arrows), o.keyAt(keys, u, value, rest) (how an edit is keyed: by
 * default a key there, setKey; the copy's: keyLocal, the motion round it held as it was), o.head
 * (the line at its top; null: none).
 *
 *   Keys       (all sections) the keys on a timeline: picked one by one (a click; Ctrl or Shift:
 *              more), all or none; the picked moved a frame back or on, copied and pasted at the
 *              time shown, deleted, or scaled in time (spread or drawn together about the first)
 *   Emotions   (WP-EMOLANE, all sections) his face's emotion keys (clip.emotions, WP-EMOKEYS) on a lane
 *              of their own: the blend they give his face drawn along the clip (each key's ease in,
 *              hold and ease out; the one showing coloured by its emotion); a click or a drag on the
 *              lane scrubs there (his face with it), a click on a key picks it (Ctrl or Shift: more), a
 *              drag moves the picked; a double click or ＋ Key here adds one at the time shown; the
 *              picked moved a frame, copied and pasted, deleted; their emotion, amount, hold, ease
 *              in and out and side set below it (rig/emotionLane.js; src/files/rules/emotionLane.json)
 * o.seek(u) (optional): how a click on a lane goes to phase u (the Rig: held there, rig/stage.js trSeek);
 * o.cut() (optional): an edit's step ends here (a drag let go, a button: the Rig's undo, rig/clipHistory.js).
 * o.after(section, el) (optional, WP-RIGLAYOUT): called after the 'keys' and 'emotions' sections are drawn, to put the
 * owner's own rows there (the Rig's 🔊 soundtrack as a lane under the keys, his 🎙 voice beside his emotions: rig/stage.js).
 * o.transport (true): the Rig's transport bar plays it (rig/clipTransport.js: one bar for the Clips
 * folder and the docked editors): the Preview has no play, step or scrub of its own, and no keys.
 * o.baseOf(kind, name) (optional): the built-in's own motion under the keys, sampled (ai/customAnims.js
 * sampleBase: [[x, y, z]] per phase; kind 'bone' or 'root'): drawn as a faint line in the curves, the
 * keyed curve over it as the whole motion (the built-in's turn with the key's added).
 */
const DEG = 180 / Math.PI;
const SVGNS = 'http://www.w3.org/2000/svg';
const W = 240, H = 50;
const COLOURS = ['#e8673a', '#6cc070', '#5aa0e8', '#d8b04a', '#b46cd8', '#4ac8c0'];
const fmt = (v, d = 2) => (Math.round(v * 10 ** d) / 10 ** d).toFixed(d);

function kit() {
  const btn = (label, fn, title = '', cls = '', id = null) => {
    const b = mk('button', cls, label);
    b.type = 'button';
    b.title = title;
    if (id) b.dataset.id = id;
    b.addEventListener('click', fn);
    return b;
  };
  const slider = (label, { min, max, step, value, show = (v) => fmt(v), id }, on, onStart) => rangeRow(label, { value, min, max, step, show, id, cls: 'ae-sl', out: 'b' }, on, { onStart });
  const text = (label, value, on, id) => {
    const r = mk('label', 'ae-sl');
    const i = document.createElement('input');
    i.type = 'text';
    i.value = value ?? '';
    if (id) i.dataset.id = id;
    i.addEventListener('input', () => on(i.value));
    r.append(mk('span', null, label), i);
    r.input = i;
    return r;
  };
  const check = (label, value, on, id) => {
    const r = mk('label', 'ae-ck');
    const i = document.createElement('input');
    i.type = 'checkbox';
    i.checked = !!value;
    if (id) i.dataset.id = id;
    i.addEventListener('change', () => on(i.checked));
    r.append(i, mk('span', null, label));
    r.input = i;
    return r;
  };
  const select = (opts, value, on, id) => {
    const s = document.createElement('select');
    for (const [k, label] of opts) s.add(new Option(label, k, false, String(k) === String(value)));
    if (id) s.dataset.id = id;
    s.value = String(value);
    s.addEventListener('change', () => on(s.value));
    return s;
  };
  const field = (label, input) => {
    const r = mk('label', 'ae-sl');
    r.append(mk('span', null, label), input);
    return r;
  };
  return { mk, btn, slider, text, check, select, field };
}

/** The new animation's form. */
export function mountNewClip(el, o) {
  const { mk, btn, text, select, field, slider, check } = kit();
  const st = { name: '', label: '', group: 'Other', newGroup: '', from: 'blank', source: o.clips?.[0]?.[0] ?? 'idle', length: 1, loop: false, video: null, model: 'full', mirror: false, busy: false };
  const draw = () => {
    el.replaceChildren();
    el.append(mk('div', 'ov-group', '+ New animation'));
    const box = mk('div', 'ae-box');
    el.append(box);
    box.append(
      text('Name', st.name, (v) => (st.name = v), 'nc_name'),
      text('Label (on its card)', st.label, (v) => (st.label = v), 'nc_label'),
      field('Group', select([...(o.groups?.() ?? GROUP_NAMES).map((g) => [g, g]), ['+', '+ A new group…']], st.group, (v) => ((st.group = v), draw()), 'nc_group')),
    );
    if (st.group === '+') box.append(text('New group', st.newGroup, (v) => (st.newGroup = v), 'nc_newGroup'));
    box.append(field('Start from', select([['blank', 'Blank: the rest pose'], ['duplicate', 'A duplicate of a clip'], ['record', 'A recording of a clip (its poses as keys)'], ['video', 'Motion capture from a video'], ['bvh', 'A BVH or FBX file (motion capture, Mixamo, Agora…)']], st.from, (v) => ((st.from = v), draw()), 'nc_from')));
    if (st.from === 'video') {
      const file = document.createElement('input');
      file.type = 'file';
      file.accept = 'video/*,image/gif';
      file.dataset.id = 'nc_video';
      file.addEventListener('change', () => (st.video = file.files?.[0] ?? null));
      box.append(
        field('The video or animated GIF (one person, the whole body in view; at most 30 s)', file),
        field('Tracking', select([['lite', 'Fast (lite model, 6 MB)'], ['full', 'Good (full model, 9 MB)'], ['heavy', 'Best (heavy model, 31 MB)']], st.model, (v) => (st.model = v), 'nc_model')),
        check('Mirrored (a selfie or webcam picture)', st.mirror, (v) => (st.mirror = v), 'nc_mirror'),
        mk('div', 'ae-read', 'MediaPipe (Apache-2.0) finds the person in each frame; the motion becomes keys over the rest pose, in place (no travel), the feet kept on the ground. Loaded from its CDN the first time.'),
      );
    } else if (st.from === 'bvh') {
      // (FEAT-340: rig/bvhImport.js, the video's retargeting shared; FEAT-369: an FBX or GLB too, rig/skeletonMotion.js)
      const file = document.createElement('input');
      file.type = 'file';
      file.accept = '.bvh,.fbx,.glb,.gltf';
      file.dataset.id = 'nc_bvh';
      file.addEventListener('change', () => (st.bvh = file.files?.[0] ?? null));
      box.append(
        field('The BVH, FBX or GLB file (a Mixamo skeleton by its map; others\' joints found by name: CMU, Blender and the common ones)', file),
        check('Keep its travel (the hips moved over the ground in its root keys)', !!st.travel, (v) => (st.travel = v), 'nc_travel'),
        check('🔒 Local-only: its licence forbids sharing it (Agora, Fab Standard…; a Mixamo file is by itself): kept in this browser, never written to the project', !!st.localOnly, (v) => (st.localOnly = v), 'nc_local'),
        mk('div', 'ae-read', 'Its joints\' points become the landmarks the video\'s capture would give, so its own rest pose and axes do not matter; in place unless its travel is kept.'),
      );
    } else if (st.from !== 'blank') box.append(field('The clip', select(o.clips ?? [], st.source, (v) => (st.source = v), 'nc_source')));
    if (st.from === 'blank')
      box.append(
        slider('Length (s)', { min: 0.2, max: 6, step: 0.05, value: st.length, id: 'nc_length' }, (v) => (st.length = v)),
        field('Plays', select([['once', 'once'], ['loop', 'looping']], st.loop ? 'loop' : 'once', (v) => (st.loop = v === 'loop'), 'nc_loop')),
      );
    const msg = mk('div', 'ae-read');
    const row = mk('div', 'ae-row');
    row.append(btn('Create and edit', () => {
      if (!st.name.trim()) return (msg.textContent = 'Give it a name');
      if (st.from === 'video' && !st.video) return (msg.textContent = 'Pick a video');
      if (st.from === 'bvh' && !st.bvh) return (msg.textContent = 'Pick a .bvh or .fbx file');
      if (st.busy) return;
      const group = st.group === '+' ? st.newGroup.trim() || 'Other' : st.group;
      const video = st.from === 'video' ? { file: st.video, model: st.model, mirror: st.mirror, onProgress: (_, text) => (msg.textContent = text) } : undefined;
      const r = o.create?.({ name: st.name.trim(), label: st.label.trim() || st.name.trim(), group, from: st.from, source: st.from === 'blank' || st.from === 'video' || st.from === 'bvh' ? null : st.source, length: st.from === 'blank' ? st.length : undefined, loop: st.from === 'blank' ? st.loop : undefined, ...(video ? { video } : {}), ...(st.from === 'bvh' ? { bvh: { file: st.bvh, travel: !!st.travel, localOnly: !!st.localOnly } } : {}) });
      // (a video: tracked first, its progress shown as it goes; the editor opens when the clip is made)
      if (r && typeof r.then === 'function') {
        st.busy = true;
        r.then((m) => (msg.textContent = m ?? ''), (e) => (msg.textContent = e?.message ?? String(e))).finally(() => (st.busy = false));
      } else msg.textContent = r ?? '';
    }, 'A clip of his own, keyed in the editor', 'big', 'nc_create'));
    box.append(row, msg);
  };
  draw();
  return { refresh: draw, state: st };
}

/** The custom clip's editor. */
export function mountClipEditor(el, o) {
  const { mk, btn, slider, text, check, select, field } = kit();
  const C = () => o.get();
  const st = { bone: null, editing: 0, lastU: -1, onion: false, gizmos: true, newDisc: false, disc: { label: '', icon: '✦', colour: '#7c6cd8' }, clip: null, msg: '', eventType: 'hit' };
  const per = () => C().length;
  const on = (s) => !o.sections || o.sections.includes(s);
  // (an edit keyed at u: rest is its value with no keys, the layer's "no change")
  const keyAt = (keys, u, v, rest) => (o.keyAt ? o.keyAt(keys, u, v, rest) : setKey(keys, u, v));
  const phase = () => o.clock.phase({}, C().length, C().loop);
  const changed = () => {
    o.changed?.();
    for (const x of el.querySelectorAll('.ae-bone')) x.classList.toggle('adj', !!C().bones?.[x.dataset.bone]?.keys?.length);
    drawCurves();
  };
  const section = (title) => {
    const h = mk('div', 'ov-group', title);
    const box = mk('div', 'ae-box');
    el.append(h, box);
    return box;
  };
  const editing = () => {
    st.editing = 8;
    o.clock.playing = false;
    if (ui.play) ui.play.textContent = '▶';
  };
  let ui = {};
  let heads = [];
  function curve(keys, ch, k, label, colour, width = 3, base = null) {
    const svg = document.createElementNS(SVGNS, 'svg');
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    svg.setAttribute('class', 'ae-curve');
    svg.setAttribute('width', W);
    svg.setAttribute('height', H);
    svg.dataset.channel = label;
    const n = 64, v = new Array(width).fill(0), vals = [];
    // (the built-in's own motion under the keys: its value at phase u, sampled)
    const bAt = base?.length
      ? (u) => {
          const m = base.length - 1, x = Math.max(0, Math.min(m, u * m)), i = Math.min(m - 1, Math.floor(x)), f = x - i;
          const a = base[i][ch] ?? 0, b = (base[i + 1] ?? base[i])[ch] ?? 0;
          return (a + (b - a) * f) * k;
        }
      : () => 0;
    for (let i = 0; i <= n; i++) vals.push(evalKeys(keys, i / n, C().loop, v)[ch] * k + bAt(i / n));
    const bvals = base?.length ? Array.from({ length: n + 1 }, (_, i) => bAt(i / n)) : [];
    const big = Math.max(0.2 * k, ...vals.map(Math.abs), ...bvals.map(Math.abs));
    const y = (val) => H / 2 - (val / big) * (H / 2 - 6);
    if (bvals.length) {
      const bp = document.createElementNS(SVGNS, 'path');
      bp.setAttribute('d', bvals.map((val, i) => `${i ? 'L' : 'M'}${fmt((i / n) * W, 1)} ${fmt(y(val), 1)}`).join(' '));
      bp.setAttribute('fill', 'none');
      bp.setAttribute('stroke', '#c8c8c8');
      bp.setAttribute('stroke-opacity', 0.35);
      bp.setAttribute('stroke-dasharray', '3 2');
      bp.setAttribute('stroke-width', 1.2);
      bp.dataset.base = '1';
      svg.append(bp);
    }
    const path = document.createElementNS(SVGNS, 'path');
    path.setAttribute('d', vals.map((val, i) => `${i ? 'L' : 'M'}${fmt((i / n) * W, 1)} ${fmt(y(val), 1)}`).join(' '));
    path.setAttribute('fill', 'none');
    path.setAttribute('stroke', colour);
    path.setAttribute('stroke-width', 1.6);
    const t = document.createElementNS(SVGNS, 'text');
    t.setAttribute('x', 4);
    t.setAttribute('y', 10);
    t.setAttribute('fill', '#9aa0a6');
    t.setAttribute('font-size', 9);
    t.textContent = `${label} ±${fmt(big, 2)}`;
    svg.append(path, t);
    for (const key of keys) {
      const c = document.createElementNS(SVGNS, 'circle');
      c.setAttribute('cx', fmt(key[0] * W, 1));
      c.setAttribute('cy', fmt(y(key[ch + 1] * k + bAt(key[0])), 1));
      c.setAttribute('r', 3.5);
      c.setAttribute('fill', colour);
      c.style.cursor = 'pointer';
      c.addEventListener('click', () => seek(key[0]));
      svg.append(c);
    }
    const head = document.createElementNS(SVGNS, 'line');
    head.setAttribute('y1', 0);
    head.setAttribute('y2', H);
    head.setAttribute('stroke', '#fff');
    head.setAttribute('stroke-opacity', 0.6);
    svg.append(head);
    heads.push(head);
    return svg;
  }
  function seek(u) {
    if (o.seek) o.seek(u);
    else {
      o.clock.playing = false;
      o.clock.seek(u, per());
    }
    tick(true);
  }
  function step(k) {
    o.clock.step(k, per(), C().loop);
    if (ui.play) ui.play.textContent = '▶';
    tick(true);
  }
  /** The keys' phases over all its channels (the onion skin's neighbours, the markers). */
  const keyPhases = () => {
    const c = C(), s = new Set();
    for (const B of Object.values(c.bones)) for (const k of B.keys) s.add(k[0]);
    for (const k of c.root) s.add(k[0]);
    for (const I of Object.values(c.ik)) for (const k of I.keys) s.add(k[0]);
    return [...s].sort((a, b) => a - b);
  };

  function drawClip(box) {
    const c = C();
    box.append(mk('div', 'ae-dim', `${c.id} · ${c.base === '_rest' ? 'over the rest pose' : `over ${c.base}`}`));
    box.append(text('Label', c.label, (v) => {
      C().label = v;
      o.changed?.();
    }, 'label'));
    const groups = o.groups?.() ?? GROUP_NAMES;
    box.append(field('Group', select([...new Set([...groups, c.group])].map((g) => [g, g]), c.group, (v) => {
      C().group = v;
      o.changed?.();
    }, 'group')));
    box.append(
      slider('Length (s)', { min: 0.1, max: 8, step: 0.05, value: c.length, id: 'length' }, (v) => {
        C().length = v;
        o.changed?.();
      }),
      field('Plays', select([['once', 'once'], ['loop', 'looping']], c.loop ? 'loop' : 'once', (v) => {
        C().loop = v === 'loop';
        changed();
      }, 'loop')),
      slider('Blend in (s)', { min: -0.05, max: 1.5, step: 0.05, value: c.blendIn ?? -0.05, show: (v) => (v < 0 ? 'as called' : fmt(v)), id: 'blendIn' }, (v) => {
        C().blendIn = v < 0 ? null : v;
        o.changed?.();
      }),
      slider('Blend out (s)', { min: -0.05, max: 1.5, step: 0.05, value: c.blendOut ?? -0.05, show: (v) => (v < 0 ? 'as called' : fmt(v)), id: 'blendOut' }, (v) => {
        C().blendOut = v < 0 ? null : v;
        o.changed?.();
      }),
    );
  }
  function drawPreview(box) {
    if (o.transport) {
      // (the Rig's transport bar plays it: the time, the keys and events along it, the onion)
      const marks = mk('div', 'ae-marks');
      marks.dataset.id = 'marks';
      ui.marks = marks;
      const time = mk('div', 'ae-read');
      time.dataset.id = 'time';
      ui.time = time;
      box.append(mk('div', 'ae-dim', 'Played, paused, stepped and scrubbed on the transport bar at the bottom (Space, ← →).'), marks, time, check('Onion skin: the poses at the keys before and after, ghosts', st.onion, (v) => {
        st.onion = v;
        o.setOnion?.(v);
      }, 'onion'));
      drawMarks();
      return;
    }
    const row = mk('div', 'ae-row');
    const play = btn(o.clock.playing ? '⏸' : '▶', () => {
      o.clock.playing = !o.clock.playing;
      play.textContent = o.clock.playing ? '⏸' : '▶';
    }, 'Play or pause (space)', 'ae-play', 'play');
    ui.play = play;
    row.append(play, btn('◀', () => step(-1), 'A frame back (←)', '', 'stepBack'), btn('▶', () => step(1), 'A frame on (→)', '', 'stepFwd'), mk('span', 'ae-dim', 'Frame'),
      select(PREVIEW_RATES, o.clock.fps, (v) => {
        o.clock.fps = +v;
        if (!o.clock.fps) o.clock.playing = false;
        play.textContent = o.clock.playing ? '⏸' : '▶';
      }, 'rate'));
    const scrub = document.createElement('input');
    scrub.type = 'range';
    scrub.min = 0;
    scrub.max = 1000;
    scrub.value = 0;
    scrub.className = 'ae-scrub';
    scrub.dataset.id = 'scrub';
    scrub.addEventListener('input', () => {
      o.clock.playing = false;
      play.textContent = '▶';
      o.clock.seek(+scrub.value / 1000, per());
      tick(true);
    });
    ui.scrub = scrub;
    // the keys and events along the timeline
    const marks = mk('div', 'ae-marks');
    marks.dataset.id = 'marks';
    ui.marks = marks;
    const time = mk('div', 'ae-read');
    time.dataset.id = 'time';
    ui.time = time;
    box.append(row, scrub, marks, time, check('Onion skin: the poses at the keys before and after, ghosts', st.onion, (v) => {
      st.onion = v;
      o.setOnion?.(v);
    }, 'onion'));
    drawMarks();
  }
  function drawMarks() {
    if (!ui.marks) return;
    const c = C();
    ui.marks.replaceChildren(
      ...keyPhases().map((u) => {
        const m = mk('span', 'ae-mk key');
        m.style.left = `${u * 100}%`;
        m.title = `A key at ${fmt(u, 3)}`;
        m.addEventListener('click', () => seek(u));
        return m;
      }),
      ...c.events.map((e) => {
        const m = mk('span', 'ae-mk ev ' + e.type, { hit: '⚔', sound: '♪', release: '➶', footstep: '👣' }[e.type]);
        m.style.left = `${e.u * 100}%`;
        m.title = `${EVENT_TYPES[e.type]} at ${fmt(e.u, 3)}`;
        m.dataset.event = e.type;
        m.addEventListener('click', () => seek(e.u));
        return m;
      }),
    );
  }
  /** The keys, several at once: picked on a timeline; moved, copied and pasted, deleted, scaled in time. */
  st.sel = [];
  st.copied = null;
  function drawKeys(box) {
    const line = mk('div', 'ae-marks ae-keysel');
    line.dataset.id = 'keyLine';
    ui.keyLine = line;
    const read = mk('div', 'ae-read');
    read.dataset.id = 'keyRead';
    ui.keyRead = read;
    const note = (m) => ui.keyRead && (ui.keyRead.textContent = m);
    const frame = () => 1 / Math.max(1, o.clock.stepFps * per());
    const act = (fn) => {
      if (!st.sel.length) return note('Pick keys first (click them on the line; Ctrl or Shift: more)');
      fn();
      changed();
      drawKeyLine();
    };
    const row = mk('div', 'ae-row');
    row.append(
      btn('All', () => ((st.sel = keyTimes(C())), drawKeyLine()), 'Pick every key', '', 'keyAll'),
      btn('None', () => ((st.sel = []), drawKeyLine()), 'Pick none', '', 'keyNone'),
      btn('◀', () => act(() => (st.sel = moveKeys(C(), st.sel, -frame()))), 'The picked keys a frame earlier', '', 'keyBack'),
      btn('▶', () => act(() => (st.sel = moveKeys(C(), st.sel, frame()))), 'The picked keys a frame later', '', 'keyFwd'),
      btn('⧉ Copy', () => {
        if (!st.sel.length) return note('Pick keys first');
        st.copied = copyKeys(C(), st.sel);
        note(`${st.sel.length} key${st.sel.length === 1 ? '' : 's'} copied`);
      }, 'The picked keys (every channel at their times)', '', 'keyCopy'),
      btn('📋 Paste here', () => {
        if (!st.copied) return note('Copy keys first');
        st.sel = pasteKeys(C(), st.copied, phase());
        changed();
        drawKeyLine();
      }, 'At the time shown, the first of them there', '', 'keyPaste'),
      btn('✕ Delete', () => act(() => (deleteKeys(C(), st.sel), (st.sel = []))), 'Take the picked keys out', '', 'keyDelete'),
    );
    const row2 = mk('div', 'ae-row');
    row2.append(
      mk('span', 'ae-dim', 'Scale in time'),
      btn('×0.8', () => act(() => (st.sel = scaleKeys(C(), st.sel, 0.8))), 'Draw them together (quicker), about the first', '', 'keyScaleIn'),
      btn('×1.25', () => act(() => (st.sel = scaleKeys(C(), st.sel, 1.25))), 'Spread them out (slower), about the first', '', 'keyScaleOut'),
    );
    box.append(line, read, row, row2);
    drawKeyLine();
  }
  function drawKeyLine() {
    if (!ui.keyLine) return;
    const T = keyTimes(C());
    st.sel = st.sel.filter((u) => T.some((t) => Math.abs(t - u) < 1e-3));
    ui.keyLine.replaceChildren(
      ...T.map((u) => {
        const on = st.sel.some((s) => Math.abs(s - u) < 1e-3);
        const m = mk('span', 'ae-mk key' + (on ? ' on' : ''));
        m.style.left = `${u * 100}%`;
        m.title = `A key at ${fmt(u, 3)} (click: pick it; Ctrl or Shift: more)`;
        m.dataset.u = fmt(u, 4);
        m.addEventListener('click', (ev) => {
          const more = ev?.ctrlKey || ev?.shiftKey || ev?.metaKey;
          if (more) st.sel = on ? st.sel.filter((s) => Math.abs(s - u) > 1e-3) : [...st.sel, u];
          else st.sel = [u];
          seek(u);
          drawKeyLine();
        });
        return m;
      }),
    );
    if (ui.keyRead) ui.keyRead.textContent = `${T.length} key time${T.length === 1 ? '' : 's'} · ${st.sel.length} picked`;
  }
  /* ---------- (WP-EMOLANE) his face's emotion keys on a lane of their own (rig/emotionLane.js) ---------- */
  st.emoSel = [];
  st.emoCopied = null;
  st.emoDrag = null;
  const EW = EMO_LANE.width, EH = EMO_LANE.height;
  const AR = FEEL.amount.range;
  let emoHeads = [];
  // (an edit's step ends: the Rig's undo, o.cut)
  const emoDone = () => o.cut?.();
  const emoNote = (m) => ui.emoRead && (ui.emoRead.textContent = m);
  /** The phase under the pointer on the lane. */
  function laneU(ev) {
    const r = ui.emoSvg?.getBoundingClientRect?.();
    if (!r || !(r.width > 0)) return phase();
    return Math.max(0, Math.min(1, (ev.clientX - r.left) / r.width));
  }
  /** A key added at u (the time shown): like the last one picked, else the rules file's new key. */
  function addEmoKey(u = phase()) {
    const P = st.emoSel[st.emoSel.length - 1];
    const like = {};
    if (P) for (const k of ['emotion', 'amount', 'for', 'side', 'easeIn', 'easeOut']) if (P[k] != null) like[k] = P[k];
    const K = addEmotionKey(C(), u, like);
    if (!K) return null;
    st.emoSel = [K];
    changed();
    emoDone();
    drawEmoFields();
    seek(K.u);
    return K;
  }
  function drawEmotions(box) {
    const svg = document.createElementNS(SVGNS, 'svg');
    svg.setAttribute('viewBox', `0 0 ${EW} ${EH}`);
    svg.setAttribute('class', 'ae-curve ae-emolane');
    svg.setAttribute('width', EW);
    svg.setAttribute('height', EH);
    svg.setAttribute('preserveAspectRatio', 'none');
    svg.dataset.id = 'emoLane';
    svg.style.touchAction = 'none';
    ui.emoSvg = svg;
    // a press: on a key, it picked (Ctrl or Shift: more) and the time there; elsewhere, the time there (a scrub)
    svg.addEventListener('pointerdown', (ev) => {
      const u = laneU(ev);
      const K = keyNear(laneKeys(C()), u, EMO_LANE.pickPx / EW);
      const more = ev.ctrlKey || ev.shiftKey || ev.metaKey;
      if (K) {
        const was = st.emoSel.includes(K);
        if (more) st.emoSel = was ? st.emoSel.filter((x) => x !== K) : [...st.emoSel, K];
        else if (!was) st.emoSel = [K];
        st.emoDrag = st.emoSel.includes(K) ? { key: K, x: ev.clientX, from: st.emoSel.map((x) => x.u), moved: false } : null;
        seek(K.u);
      } else {
        if (!more) st.emoSel = [];
        st.emoDrag = { scrub: true };
        seek(u);
      }
      if (ev.pointerId != null) svg.setPointerCapture?.(ev.pointerId);
      drawEmotionLane();
      drawEmoFields();
    });
    // a drag: the scrub follows it (his face with it); the picked keys moved with it
    svg.addEventListener('pointermove', (ev) => {
      const D = st.emoDrag;
      if (!D) return;
      if (D.scrub) return seek(laneU(ev));
      if (!D.moved && Math.abs(ev.clientX - D.x) < EMO_LANE.dragPx) return;
      const r = svg.getBoundingClientRect?.();
      const du = r?.width > 0 ? (ev.clientX - D.x) / r.width : 0;
      // (from where they were when pressed: put back, then moved by the whole drag)
      st.emoSel.forEach((K, i) => (K.u = D.from[i] ?? K.u));
      moveEmotionKeys(C(), st.emoSel, du);
      D.moved = true;
      changed();
      seek(D.key.u);
    });
    const up = () => {
      const D = st.emoDrag;
      st.emoDrag = null;
      if (D?.moved) {
        emoDone();
        drawEmoFields();
      }
    };
    svg.addEventListener('pointerup', up);
    svg.addEventListener('pointercancel', up);
    svg.addEventListener('dblclick', (ev) => {
      const u = laneU(ev);
      if (!keyNear(laneKeys(C()), u, EMO_LANE.pickPx / EW)) addEmoKey(u);
    });
    const read = mk('div', 'ae-read');
    read.dataset.id = 'emoRead';
    ui.emoRead = read;
    const frame = () => 1 / Math.max(1, o.clock.stepFps * per());
    const act = (fn) => {
      if (!st.emoSel.length) return emoNote('Pick emotion keys first (click them on the lane; Ctrl or Shift: more)');
      fn();
      changed();
      emoDone();
      drawEmoFields();
    };
    const row = mk('div', 'ae-row');
    row.append(
      btn('＋ Key here', () => addEmoKey(phase()), 'An emotion key at the time shown (or double-click the lane)', '', 'emoAdd'),
      btn('All', () => ((st.emoSel = [...laneKeys(C())]), drawEmotionLane(), drawEmoFields()), 'Pick every emotion key', '', 'emoAll'),
      btn('None', () => ((st.emoSel = []), drawEmotionLane(), drawEmoFields()), 'Pick none', '', 'emoNone'),
      btn('◀', () => act(() => (st.emoSel = moveEmotionKeys(C(), st.emoSel, -frame()))), 'The picked a frame earlier', '', 'emoBack'),
      btn('▶', () => act(() => (st.emoSel = moveEmotionKeys(C(), st.emoSel, frame()))), 'The picked a frame later', '', 'emoFwd'),
    );
    const row2 = mk('div', 'ae-row');
    row2.append(
      btn('⧉ Copy', () => {
        st.emoCopied = copyEmotionKeys(C(), st.emoSel);
        emoNote(st.emoCopied ? `${st.emoCopied.keys.length} emotion key${st.emoCopied.keys.length === 1 ? '' : 's'} copied` : 'Pick emotion keys first');
      }, 'The picked emotion keys, their spacing kept', '', 'emoCopy'),
      btn('📋 Paste here', () => {
        if (!st.emoCopied) return emoNote('Copy emotion keys first');
        st.emoSel = pasteEmotionKeys(C(), st.emoCopied, phase());
        changed();
        emoDone();
        drawEmoFields();
      }, 'At the time shown, the first of them there', '', 'emoPaste'),
      btn('✕ Delete', () => act(() => (deleteEmotionKeys(C(), st.emoSel), (st.emoSel = []))), 'Take the picked emotion keys out', '', 'emoDelete'),
    );
    const fields = mk('div', 'ae-emofields');
    fields.dataset.id = 'emoFields';
    ui.emoFields = fields;
    box.append(mk('div', 'ae-dim', 'His face over the clip: each key eases in, holds and eases out; the colour is the emotion showing, its height how strongly. Seen on his face close up.'), svg, read, row, row2, fields);
    drawEmotionLane();
    drawEmoFields();
  }
  /** The picked keys' emotion, amount, hold, ease and side (the first one's shown; a change goes to all the picked). */
  function drawEmoFields() {
    const F = ui.emoFields;
    if (!F) return;
    const keys = laneKeys(C());
    st.emoSel = st.emoSel.filter((K) => keys.includes(K));
    F.replaceChildren();
    if (ui.emoRead) ui.emoRead.textContent = `${keys.length} emotion key${keys.length === 1 ? '' : 's'} · ${st.emoSel.length} picked`;
    if (!st.emoSel.length) return F.append(mk('div', 'ae-dim', 'Pick a key on the lane (or add one) to set its emotion, amount, hold and ease; the picked all at once.'));
    const K = st.emoSel[0];
    const all = (patch) => {
      for (const x of [...st.emoSel]) setEmotionKey(C(), x, patch);
      changed();
    };
    const top = Math.max(2, per());
    const easeTop = Math.min(FEEL.easeRange[1], top);
    F.append(
      field('Emotion', select(emotionNames().map((n) => [n, n]), K.emotion, (v) => (all({ emotion: v }), emoDone(), drawEmoFields()), 'emoName')),
      slider('Amount', { min: AR[0], max: AR[1], step: 0.05, value: K.amount ?? FEEL.amount.default, id: 'emoAmount' }, (v) => all({ amount: v }), editing),
      slider('Held (s)', { min: FEEL.forRange[0], max: Math.max(top, K.for ?? 0), step: 0.05, value: K.for ?? FEEL.hold, id: 'emoFor' }, (v) => all({ for: v }), editing),
      slider('Ease in (s)', { min: FEEL.easeRange[0], max: Math.max(easeTop, K.easeIn ?? 0), step: 0.05, value: K.easeIn ?? FEEL.easeIn, id: 'emoEaseIn' }, (v) => all({ easeIn: v }), editing),
      slider('Ease out (s)', { min: FEEL.easeRange[0], max: Math.max(easeTop, K.easeOut ?? 0), step: 0.05, value: K.easeOut ?? FEEL.easeOut, id: 'emoEaseOut' }, (v) => all({ easeOut: v }), editing),
      field('Side', select([['', 'as the emotion is'], ['left', 'his left'], ['right', 'his right']], K.side ?? '', (v) => (all({ side: v || null }), emoDone()), 'emoSide')),
    );
  }
  /** The lane drawn as the keys are: each key's own ease and hold faint, the blend that plays filled, the keys, the time. */
  function drawEmotionLane() {
    const svg = ui.emoSvg;
    if (!svg) return;
    emoHeads = [];
    const keys = laneKeys(C()), L = per();
    const node = (t, a) => {
      const n = document.createElementNS(SVGNS, t);
      for (const k in a) n.setAttribute(k, a[k]);
      return n;
    };
    const base = EH - 3, top = 13;
    const yOf = (v) => fmt(base - (Math.min(v, AR[1]) / AR[1]) * (base - top), 1);
    const xOf = (u) => fmt(u * EW, 1);
    const kids = [node('rect', { x: 0, y: 0, width: EW, height: EH, fill: '#1d2024', 'fill-opacity': 0.6 })];
    // each key as if alone: its ease in, hold and ease out (to the clip's end), faint and dashed
    for (const K of keys) {
      const S = keySpan(K, L), t1 = Math.min(L, S.end), n = 24, pts = [];
      for (let j = 0; j <= n; j++) {
        const t = S.from + ((t1 - S.from) * j) / n;
        pts.push(`${xOf(t / L)} ${yOf(keyWeight(K, t, L) * (K.amount ?? FEEL.amount.default))}`);
      }
      const col = emotionColour(K.emotion);
      const p = node('path', { d: `M${xOf(K.u)} ${base} L${pts.join(' L')} L${xOf(t1 / L)} ${base} Z`, fill: col, 'fill-opacity': 0.12, stroke: col, 'stroke-opacity': 0.4, 'stroke-dasharray': '2 2', 'stroke-width': 0.8 });
      p.dataset.env = K.emotion;
      kids.push(p);
    }
    // what plays (emotionTrackAt's own answer): the key showing at each time, its weight × amount, in its emotion's colour
    let run = null;
    const flush = () => {
      if (run?.pts.length > 1) {
        const col = emotionColour(run.name);
        const p = node('path', { d: `M${run.pts[0][0]} ${base} L${run.pts.map((q) => q.join(' ')).join(' L')} L${run.pts[run.pts.length - 1][0]} ${base} Z`, fill: col, 'fill-opacity': 0.55, stroke: col, 'stroke-width': 1.2 });
        p.dataset.blend = run.name;
        kids.push(p);
      }
      run = null;
    };
    for (const s of laneBlend(keys, L)) {
      if (s.i < 0) {
        flush();
        continue;
      }
      if (run && run.i !== s.i) flush();
      run ??= { i: s.i, name: s.name, pts: [] };
      run.pts.push([xOf(s.u), yOf(s.w * s.amount)]);
    }
    flush();
    // the keys: diamonds along the top, the picked orange, each named
    const r = EMO_LANE.keyR, y = r + 1;
    keys.forEach((K, i) => {
      const x = K.u * EW, on = st.emoSel.includes(K);
      const d = node('path', { d: `M${fmt(x, 1)} ${y - r} L${fmt(x + r, 1)} ${y} L${fmt(x, 1)} ${y + r} L${fmt(x - r, 1)} ${y} Z`, fill: on ? '#ff9a4a' : emotionColour(K.emotion), stroke: on ? '#fff' : '#111', 'stroke-width': on ? 1.2 : 0.6 });
      d.dataset.emoKey = String(i);
      d.dataset.emotion = K.emotion;
      if (on) d.dataset.on = '1';
      d.style.cursor = 'pointer';
      const t = node('text', { x: fmt(Math.min(EW - 24, x + r + 1), 1), y: y + 3, fill: '#c8ccd0', 'font-size': 7 });
      t.textContent = `${K.emotion}${K.amount != null && K.amount !== 1 ? ' ' + fmt(K.amount, 2) : ''}`;
      kids.push(d, t);
    });
    const head = node('line', { y1: 0, y2: EH, stroke: '#fff', 'stroke-opacity': 0.6 });
    emoHeads.push(head);
    kids.push(head);
    svg.replaceChildren(...kids);
  }
  function drawBones(box) {
    const c = C();
    const list = mk('div', 'ae-bones');
    for (const b of ADJ_BONES) {
      const x = btn(BONE_LABELS[b], () => selectBone(b), `Key the ${BONE_LABELS[b].toLowerCase()} (or click it on the figure)`, 'ae-bone' + (b === st.bone ? ' on' : '') + (c.bones[b]?.keys.length ? ' adj' : ''));
      x.dataset.bone = b;
      list.append(x);
    }
    box.append(list);
    ui.rot = null;
    ui.curves = null;
    if (!st.bone) return box.append(mk('div', 'ae-dim', 'Pick a bone (or click one on the figure) to key it.'));
    const b = st.bone;
    const rot = ['x', 'y', 'z'].map((ax) =>
      slider(`${BONE_LABELS[b]} ${ax} (°)`, { min: -180, max: 180, step: 0.5, value: 0, show: (v) => fmt(v, 1), id: 'rot' + ax }, () => {
        keyAt((C().bones[b] ??= { amp: 1, keys: [] }).keys, phase(), rot.map((r) => +r.input.value / DEG), [0, 0, 0]);
        changed();
      }, editing),
    );
    ui.rot = rot;
    const row = mk('div', 'ae-row');
    row.append(
      btn('✕ Key', () => {
        if (C().bones[b] && removeKey(C().bones[b].keys, phase())) changed();
      }, 'Take out its key at this time'),
      btn('Clear bone', () => {
        delete C().bones[b];
        changed();
        draw();
      }),
    );
    const cv = mk('div', 'ae-curves');
    ui.curves = cv;
    box.append(...rot, row, cv);
  }
  function drawRoot(box) {
    const sl = ROOT6.map(([k, label], i) =>
      slider(label, { min: i < 3 ? -2 : -3.2, max: i < 3 ? 2 : 3.2, step: i < 3 ? 0.005 : 0.01, value: 0, show: (v) => fmt(v, i < 3 ? 3 : 2), id: 'root_' + k }, () => {
        keyAt(C().root, phase(), sl.map((r) => +r.input.value), [0, 0, 0, 0, 0, 0]);
        changed();
      }, editing),
    );
    ui.root = sl;
    const row = mk('div', 'ae-row');
    row.append(btn('✕ Key', () => removeKey(C().root, phase()) && changed(), 'Take out the root key at this time'));
    const cv = mk('div', 'ae-curves');
    ui.rootCurves = cv;
    box.append(...sl, row, cv);
  }
  function drawIK(box) {
    box.append(check('Show the targets on the figure (drag one: keyed at this time)', st.gizmos, (v) => {
      st.gizmos = v;
      o.setGizmos?.(v);
    }, 'gizmos'));
    ui.ik = {};
    for (const [t, T] of Object.entries(IK_TARGETS)) {
      const I = C().ik[t];
      const card = mk('div', 'ae-ik' + (I ? ' on' : ''));
      card.dataset.ik = t;
      card.append(mk('b', null, `${T.label}${I ? ` · ${I.keys.length} key${I.keys.length === 1 ? '' : 's'}` : ''}`));
      const row = mk('div', 'ae-row');
      row.append(
        btn('📌 Pin it here', () => {
          const p = o.endOf?.(t) ?? [0, 1, 0.3];
          keyAt((C().ik[t] ??= { keys: [] }).keys, phase(), [p[0], p[1], p[2], 1], [p[0], p[1], p[2], 0]);
          changed();
          draw();
        }, `Key the ${T.label.toLowerCase()}'s point where it is now (snap it to its target at this key)`, '', 'pin_' + t),
        btn('Let go here', () => {
          const p = o.endOf?.(t) ?? [0, 1, 0.3];
          keyAt((C().ik[t] ??= { keys: [] }).keys, phase(), [p[0], p[1], p[2], 0], [p[0], p[1], p[2], 0]);
          changed();
          draw();
        }, 'A key at weight 0: the clip’s own limb from here', '', 'free_' + t),
      );
      if (I) row.append(btn('✕ Key', () => {
        removeKey(I.keys, phase());
        if (!I.keys.length) delete C().ik[t];
        changed();
        draw();
      }), btn('Clear', () => {
        delete C().ik[t];
        changed();
        draw();
      }));
      card.append(row);
      if (I) {
        const sl = ['x (his left)', 'y (up)', 'z (forward)', 'weight'].map((ax, i) =>
          slider(i < 3 ? `Point ${ax}, m` : 'Weight', { min: i === 3 ? 0 : i === 1 ? -0.5 : -1.5, max: i === 3 ? 1 : i === 1 ? 2.5 : 1.5, step: i === 3 ? 0.05 : 0.005, value: 0, show: (v) => fmt(v, i === 3 ? 2 : 3), id: `ik${i}_${t}` }, () => {
            const v = sl.map((r) => +r.input.value);
            keyAt(I.keys, phase(), v, [v[0], v[1], v[2], 0]);
            changed();
          }, editing),
        );
        ui.ik[t] = sl;
        card.append(...sl);
      }
      box.append(card);
    }
  }
  function drawPose(box) {
    const row = mk('div', 'ae-row');
    row.append(
      btn('⇆ Mirror the pose here', () => {
        mirrorAt(C(), phase());
        changed();
      }, 'Left for right at this key', '', 'mirrorHere'),
      btn('⇆ Mirror the whole clip', () => {
        mirrorClip(C());
        changed();
        draw();
      }, 'Every key left for right', '', 'mirrorAll'),
      btn('⧉ Copy pose', () => {
        st.clip = copyPose(C(), phase());
        say(`Pose copied at ${fmt(phase(), 3)}`);
      }, 'The whole body at this time', '', 'copyPose'),
      btn('📋 Paste pose', () => {
        if (!st.clip) return say('Copy a pose first');
        pastePose(C(), phase(), st.clip);
        changed();
        say(`Pose pasted at ${fmt(phase(), 3)}`);
      }, 'Keyed here: every bone, the root, the IK points', '', 'pastePose'),
    );
    box.append(row);
  }
  function drawEvents(box) {
    const c = C();
    const row = mk('div', 'ae-row');
    row.append(select(Object.entries(EVENT_TYPES), st.eventType, (v) => (st.eventType = v), 'eventType'), btn('+ Event here', () => {
      const u = phase();
      const e = { u, type: st.eventType };
      if (e.type === 'hit') Object.assign(e, { to: Math.min(1, u + 0.12), damage: 10, reach: [0.4, 1.2], stun: 0.4, zone: 'torso', limb: 'hand' });
      if (e.type === 'sound') e.sound = 'whoosh';
      if (e.type === 'footstep') e.sound = 'step';
      C().events.push(e);
      C().events.sort((a, b) => a.u - b.u);
      changed();
      draw();
    }, 'At the time shown', '', 'addEvent'));
    box.append(row);
    c.events.forEach((e, i) => {
      const card = mk('div', 'ae-ik on');
      card.dataset.event = String(i);
      const head = mk('div', 'ae-row');
      head.append(mk('b', null, `${EVENT_TYPES[e.type]} at ${fmt(e.u, 3)}`), btn('Go', () => seek(e.u)), btn('✕', () => {
        C().events.splice(i, 1);
        changed();
        draw();
      }, 'Take it out', '', 'delEvent' + i));
      card.append(head);
      if (e.type === 'hit')
        card.append(
          slider('Window ends at', { min: e.u, max: 1, step: 0.01, value: e.to, id: `evto${i}` }, (v) => ((e.to = v), o.changed?.())),
          slider('Damage', { min: 0, max: 60, step: 1, value: e.damage, show: (v) => fmt(v, 0), id: `evdmg${i}` }, (v) => ((e.damage = v), o.changed?.())),
          slider('Reach from (m)', { min: 0, max: 2, step: 0.05, value: e.reach[0], id: `evr0${i}` }, (v) => ((e.reach[0] = v), o.changed?.())),
          slider('Reach to (m)', { min: 0, max: 3, step: 0.05, value: e.reach[1], id: `evr1${i}` }, (v) => ((e.reach[1] = v), o.changed?.())),
          field('Lands on', select([['head', 'the head'], ['torso', 'the body'], ['legs', 'the legs']], e.zone, (v) => ((e.zone = v), o.changed?.()))),
          field('With', select([['hand', 'a hand'], ['foot', 'a foot']], e.limb, (v) => ((e.limb = v), o.changed?.()))),
        );
      if (e.type === 'sound' || e.type === 'footstep') card.append(text('Sound', e.sound, (v) => ((e.sound = v), o.changed?.())));
      box.append(card);
    });
  }
  function drawNeeds(box) {
    const c = C();
    box.append(field('In his hands', select(Object.entries(HANDS), c.needs.hands, (v) => {
      C().needs.hands = v;
      o.changed?.();
    }, 'hands')));
    const row = mk('div', 'ae-row');
    for (const k of KINDS)
      row.append(check(k, c.needs.kinds.includes(k), (v) => {
        const K = new Set(C().needs.kinds);
        if (v) K.add(k);
        else K.delete(k);
        C().needs.kinds = [...K];
        o.changed?.();
      }, 'kind_' + k));
    box.append(mk('span', 'ae-dim', 'Played by'), row);
  }
  function drawSkill(box) {
    const c = C();
    const discs = o.disciplines?.() ?? [];
    const S = c.skill;
    box.append(field('Node in', select([['', '— none (anyone plays it)'], ...discs.map(([k, l, cu]) => [k, `${l}${cu ? ' (new)' : ''}`]), ['+', '+ A new discipline…']], st.newDisc ? '+' : S?.discipline ?? '', (v) => {
      if (v === '+') st.newDisc = true;
      else {
        st.newDisc = false;
        C().skill = v ? { discipline: v, node: S?.node ?? c.id, label: S?.label ?? c.label, tier: S?.tier ?? 1, cost: S?.cost ?? S?.tier ?? 1, requires: [] } : null;
        o.changed?.();
      }
      draw();
    }, 'discipline')));
    if (st.newDisc) {
      const D = st.disc;
      box.append(
        text('Its name', D.label, (v) => (D.label = v), 'discName'),
        text('Its icon', D.icon, (v) => (D.icon = v), 'discIcon'),
        field('Its colour', Object.assign(document.createElement('input'), { type: 'color', value: D.colour, oninput: (ev) => (D.colour = ev.target.value) })),
      );
      box.append(btn('Make the discipline', () => {
        if (!D.label.trim()) return say('Give it a name');
        const key = o.makeDiscipline?.({ ...D, label: D.label.trim() });
        st.newDisc = false;
        if (key) C().skill = { discipline: key, node: c.id, label: c.label, tier: 1, cost: 1, requires: [] };
        o.changed?.();
        draw();
      }, 'A new skill set in the tree, this clip its first node', 'big', 'makeDisc'));
    }
    if (S && !st.newDisc) {
      box.append(
        field('Tier', select([1, 2, 3, 4].map((t) => [t, ['basic', 'trained', 'advanced', 'master'][t - 1] + ` (${'★'.repeat(t)})`]), S.tier, (v) => {
          S.tier = +v;
          o.changed?.();
        }, 'tier')),
        slider('Cost (points)', { min: 0, max: 10, step: 1, value: S.cost ?? S.tier, show: (v) => fmt(v, 0), id: 'cost' }, (v) => {
          S.cost = v;
          o.changed?.();
        }),
      );
      const others = (o.nodesOf?.(S.discipline) ?? []).filter(([id]) => id !== S.node);
      if (others.length) {
        box.append(mk('span', 'ae-dim', 'Needs first'));
        const row = mk('div', 'ae-row');
        for (const [id, label] of others)
          row.append(check(label, S.requires.includes(id), (v) => {
            S.requires = v ? [...new Set([...S.requires, id])] : S.requires.filter((r) => r !== id);
            o.changed?.();
          }, 'req_' + id));
        box.append(row);
      }
    }
  }
  let say = () => {};
  function drawSave(box) {
    const msg = mk('div', 'ae-read', st.msg);
    msg.dataset.id = 'msg';
    say = (m) => {
      st.msg = m ?? '';
      msg.textContent = st.msg;
    };
    const row = mk('div', 'ae-row');
    row.append(
      btn('💾 Save to the library', () => say(o.save?.()), 'Kept in this browser and in use at once: in the cards, the skill tree, the world', 'big', 'save'),
      btn('🗑 Delete', () => say(o.remove?.()), 'Out of the library', '', 'delete'),
      btn('⤓ Export', () => say(o.exportJSON?.()), 'The library (agents, clips, disciplines) as JSON', '', 'export'),
    );
    const row2 = mk('div', 'ae-row');
    if (o.newClip) row2.append(btn('+ New animation', () => o.newClip(), 'Another one', '', 'newClip'));
    if (o.back) row2.append(btn('← Animations', () => o.back()));
    box.append(row, row2, msg);
  }
  function drawCurves() {
    heads = [];
    const c = C();
    const bb = st.bone ? o.baseOf?.('bone', st.bone) : null, br = o.baseOf?.('root');
    if (ui.curves && st.bone) ui.curves.replaceChildren(...['x', 'y', 'z'].map((ax, i) => curve(c.bones[st.bone]?.keys ?? [], i, DEG, `${ax} °`, COLOURS[i], 3, bb)));
    if (ui.rootCurves) ui.rootCurves.replaceChildren(...ROOT6.map(([k], i) => curve(c.root, i, 1, `root ${k}`, COLOURS[i], 6, i < 3 ? br : null)));
    drawMarks();
    drawKeyLine();
    drawEmotionLane();
    tick(true);
  }
  function draw() {
    el.replaceChildren();
    ui = {};
    heads = [];
    const c = C();
    if (o.head !== null) {
      const top = mk('div', 'ae-top');
      top.append(mk('b', null, c.label), mk('span', 'ae-dim', o.head ?? ` · new animation · ${c.group} · ${fmt(c.length)} s, ${c.loop ? 'looping' : 'once'}`));
      el.append(top);
    }
    if (on('clip')) drawClip(section('Clip'));
    if (on('preview')) drawPreview(section('Preview'));
    if (on('keys')) drawKeys(section('Keys (several at once: move, copy, delete, scale in time)'));
    // (WP-RIGLAYOUT: the owner's rows after a section: the Rig's soundtrack as a lane under the keys, his voice beside his emotions)
    if (on('keys')) o.after?.('keys', el);
    if (on('emotions')) drawEmotions(section('😀 Emotions (his face\'s keys: add, move, copy, delete; the blend)'));
    if (on('emotions')) o.after?.('emotions', el);
    if (on('bones')) drawBones(section(o.sections ? 'Bones (turned at the frame shown)' : 'Bones (keyed over the whole body)'));
    if (on('root')) drawRoot(section(o.sections ? 'Root (moved and turned at the frame shown)' : 'Root (moved and turned: jumps, rolls, steps)'));
    if (on('ik')) drawIK(section(o.sections ? 'IK (a hand or foot pinned at the frame shown)' : 'IK (hands and feet on points, keyed)'));
    if (on('pose')) drawPose(section('Pose tools'));
    if (on('events')) drawEvents(section('Events on the timeline'));
    if (on('needs')) drawNeeds(section('Needs'));
    if (on('skill')) drawSkill(section('In the skill tree'));
    if (on('save')) drawSave(section('Save'));
    drawCurves();
  }
  function tick(force = false) {
    const c = C();
    const T = per(), L = c.loop;
    const u = phase();
    if (st.editing > 0 && --st.editing === 0) force = true;
    if (ui.time) ui.time.textContent = `${fmt(o.clock.shown(T, L))} s of ${fmt(T)} s · frame ${o.clock.frame(T, L)} / ${o.clock.frames(T)} · phase ${fmt(u, 3)}`;
    if (ui.scrub && (force || o.clock.playing)) ui.scrub.value = Math.round((o.clock.shown(T, L) / T) * 1000);
    for (const h of heads) {
      h.setAttribute('x1', fmt(u * W, 1));
      h.setAttribute('x2', fmt(u * W, 1));
    }
    for (const h of emoHeads) {
      h.setAttribute('x1', fmt(u * EW, 1));
      h.setAttribute('x2', fmt(u * EW, 1));
    }
    if ((force || u !== st.lastU) && !st.editing) {
      if (ui.rot && st.bone) {
        const v = evalKeys(c.bones[st.bone]?.keys ?? [], u, L, [0, 0, 0]);
        ui.rot.forEach((r, i) => r.set(fmt(v[i] * DEG, 1)));
      }
      if (ui.root) {
        const v = evalKeys(c.root, u, L, [0, 0, 0, 0, 0, 0]);
        ui.root.forEach((r, i) => r.set(fmt(v[i], 3)));
      }
      for (const [t, sl] of Object.entries(ui.ik ?? {})) {
        const v = evalKeys(c.ik[t]?.keys ?? [], u, L, [0, 0, 0, 0]);
        sl.forEach((r, i) => r.set(fmt(v[i], 3)));
      }
    }
    st.lastU = u;
  }
  function selectBone(b) {
    if (!ADJ_BONES.includes(b)) return;
    st.bone = b;
    o.selectBone?.(b);
    draw();
  }
  const key = (e) => {
    const t = e.target?.tagName;
    if (t === 'INPUT' && e.target.type !== 'range') return;
    if (e.code === 'ArrowLeft' || e.code === 'ArrowRight') {
      e.preventDefault?.();
      step(e.code === 'ArrowLeft' ? -1 : 1);
    } else if (e.code === 'Space' && t !== 'BUTTON') {
      e.preventDefault?.();
      ui.play?.click();
    }
  };
  if (o.keys !== false && !o.transport) globalThis.window?.addEventListener?.('keydown', key);
  draw();
  return { refresh: draw, tick, selectBone, state: st, keyPhases, dispose: () => globalThis.window?.removeEventListener?.('keydown', key) };
}

if (typeof document !== 'undefined' && !document.getElementById('ce-style')) {
  const s = document.createElement('style');
  s.id = 'ce-style';
  s.textContent = `
.ae-sl input[type=text] { background: #1d2024; color: #eee; border: 1px solid rgba(255,255,255,.15); border-radius: 4px; padding: 3px 6px; grid-column: span 2; }
.ae-sl > select { grid-column: span 2; background: #1d2024; color: #eee; border: 1px solid rgba(255,255,255,.15); border-radius: 4px; }
.ae-marks { position: relative; height: 16px; margin: -2px 8px 2px; }
.ae-mk { position: absolute; top: 0; transform: translateX(-50%); cursor: pointer; font-size: 11px; line-height: 14px; }
.ae-mk.key { width: 7px; height: 7px; top: 4px; background: #c9b994; transform: translateX(-50%) rotate(45deg); }
.ae-mk.ev { color: #ffd27a; }
.ae-keysel { height: 18px; background: rgba(255,255,255,.05); border-radius: 3px; }
.ae-keysel .ae-mk.key.on { background: #ff9a4a; box-shadow: 0 0 0 2px rgba(255,154,74,.45); }
.ae-emolane { width: 100%; height: ${EMO_LANE.height}px; cursor: crosshair; }
`;
  document.head.append(s);
}
