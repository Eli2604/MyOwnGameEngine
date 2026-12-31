import { ADJ_BONES, BONE_LABELS, IK_TARGETS, ROOT_CHANNELS, PREVIEW_RATES, normalizeAdjust, isDefaultAdjust, evalKeys, setKey, removeKey, keyAt, periodOf, loopsOf, easeInverse } from '../operator/animAdjust.js';
import { mk, slider as rangeRow } from '../ui/dom.js';

/**
 * The animation editor (the Rig: ✏️ Edit on an animation's card; rig/overlays.js openAnimEditor,
 * docked beside the live figure). One clip of one agent, adjusted over what the clip does
 * (operator/animAdjust.js):
 *
 *   Timing     its length and speed (its period shown), looping or once, eased in and out, its
 *              blend in and out
 *   Preview    play or pause, the frame rate (1/24, 1/30, 1/60 s, or stepped with ◀ ▶ and the
 *              arrow keys), a scrub timeline (o.transport: the Rig's transport bar does all that
 *              instead, rig/clipTransport.js; the time is read here)
 *   Bones      a bone from the list (or clicked on the figure): its amplitude, and its rotation
 *              (x, y, z) at the time shown: moving a slider keys it there; its curves below
 *   Root       the hips' height, the lean, the sway: keyed the same way
 *   IK         per hand and foot (what the clip has it on: the weapon, the wheel, the ground):
 *              its target moved, its weight (the clip's limb to the solved one), the elbow's or
 *              knee's direction, its reach; the feet locked to the ground; gizmos on the figure
 *   The object  a clip that keeps one (a door, a curtain: o.objectTracks, rig/clipObjectEdits.js; FEAT-456 WP-DOORS2):
 *              its tracks (how far open, his feet's travel, each hand on it) with their keys on curves, keyed
 *              at the time shown by their sliders, a key taken out; kept in this browser or copied as the rules'
 *   Compare    the clip as it was, a ghost beside his adjusted one
 *   Save       for this agent or everyone deployed as his archetype; reset; export, import
 *
 * el: the overlay's body. o: { clip, info: { duration, loops, uses, label } (operator/rig.js
 * clipInfo), get() → the clip's adjustment (a live object, changed in place), changed() (it
 * changed: the figure plays it so), clock (a PreviewClock), reading() → { slide, locked, reach } |
 * null (the figure's: operator/animAdjust.js AdjustLayer), setGhost(on), setGizmos(on),
 * selectBone(name), scopes: [[key, label]], save(scope) → message, reset(scope), exportJSON() →
 * text, importJSON(text) → message, back(), objectTracks (rig/clipObjectEdits.js clipObjectEdits: the clip's object's
 * tracks, or null), objectChanged() }. Returns { refresh(), tick(), selectBone(name),
 * dispose() }.
 */
const DEG = 180 / Math.PI;
const SVGNS = 'http://www.w3.org/2000/svg';
const CURVE_W = 240, CURVE_H = 54;
const fmt = (v, d = 2) => (Math.round(v * 10 ** d) / 10 ** d).toFixed(d);
const CHANNEL_COLOR = ['#e8673a', '#6cc070', '#5aa0e8'];

export function mountAnimEditor(el, o) {
  const A = () => o.get();
  const dur = o.info?.duration ?? 1;
  const clipLoops = o.info?.loops ?? true;
  const st = { bone: null, ghost: false, gizmos: true, lastU: -1, editing: 0, scope: o.scopes?.[0]?.[0] ?? 'agent', msg: '' };
  const period = () => periodOf(A(), dur);
  const loops = () => loopsOf(A(), clipLoops);
  const phase = () => o.clock.phase(A(), dur, clipLoops);
  const changed = () => {
    o.changed?.();
    drawMarks();
  };
  const btn = (label, fn, title = '', cls = '') => {
    const b = mk('button', cls, label);
    b.type = 'button';
    b.title = title;
    b.addEventListener('click', fn);
    return b;
  };
  /** A slider with its value shown; on(v) as it moves. */
  // (ui/dom.js slider: the clip's editing held off the ticks while it is moved)
  const slider = (label, { min, max, step, value, show = (v) => fmt(v), id }, on) => rangeRow(label, { value, min, max, step, show, id, cls: 'ae-sl', out: 'b' }, on, { onStart: () => (st.editing = 8) });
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
  const section = (title) => {
    const h = mk('div', 'ov-group', title);
    const box = mk('div', 'ae-box');
    el.append(h, box);
    return box;
  };

  /* ---------- curves ---------- */
  /** A small view of one channel of a key list (values in its unit: k scales them for the view), the keys as dots, the time shown as a line. */
  function curve(keys, ch, k, label) {
    const svg = document.createElementNS(SVGNS, 'svg');
    svg.setAttribute('viewBox', `0 0 ${CURVE_W} ${CURVE_H}`);
    svg.setAttribute('class', 'ae-curve');
    svg.setAttribute('width', CURVE_W);
    svg.setAttribute('height', CURVE_H);
    svg.dataset.channel = label;
    const L = loops();
    const v = [0, 0, 0];
    const n = 64;
    const vals = [];
    for (let i = 0; i <= n; i++) vals.push(evalKeys(keys, i / n, L, v)[ch] * k);
    const big = Math.max(0.2 * k, ...vals.map(Math.abs), ...keys.map((x) => Math.abs(x[ch + 1] * k)));
    const y = (val) => CURVE_H / 2 - (val / big) * (CURVE_H / 2 - 6);
    const zero = document.createElementNS(SVGNS, 'line');
    zero.setAttribute('x1', 0);
    zero.setAttribute('x2', CURVE_W);
    zero.setAttribute('y1', CURVE_H / 2);
    zero.setAttribute('y2', CURVE_H / 2);
    zero.setAttribute('stroke', 'rgba(255,255,255,0.15)');
    const path = document.createElementNS(SVGNS, 'path');
    path.setAttribute('d', vals.map((val, i) => `${i ? 'L' : 'M'}${fmt((i / n) * CURVE_W, 1)} ${fmt(y(val), 1)}`).join(' '));
    path.setAttribute('fill', 'none');
    path.setAttribute('stroke', CHANNEL_COLOR[ch]);
    path.setAttribute('stroke-width', 1.6);
    const t = document.createElementNS(SVGNS, 'text');
    t.setAttribute('x', 4);
    t.setAttribute('y', 11);
    t.setAttribute('fill', '#9aa0a6');
    t.setAttribute('font-size', 10);
    t.textContent = `${label} ±${fmt(big, 2)}`;
    svg.append(zero, path, t);
    for (const key of keys) {
      const c = document.createElementNS(SVGNS, 'circle');
      c.setAttribute('cx', fmt(key[0] * CURVE_W, 1));
      c.setAttribute('cy', fmt(y(key[ch + 1] * k), 1));
      c.setAttribute('r', 3.5);
      c.setAttribute('fill', CHANNEL_COLOR[ch]);
      c.setAttribute('class', 'ae-key');
      c.style.cursor = 'pointer';
      c.addEventListener('click', () => seekPhase(key[0]));
      svg.append(c);
    }
    const head = document.createElementNS(SVGNS, 'line');
    head.setAttribute('y1', 0);
    head.setAttribute('y2', CURVE_H);
    head.setAttribute('stroke', '#fff');
    head.setAttribute('stroke-opacity', 0.6);
    head.setAttribute('class', 'ae-head');
    svg.append(head);
    heads.push(head);
    return svg;
  }
  let heads = [];
  /** The time shown at the clip's phase u (the clock to the real phase that gives it). */
  function seekPhase(u) {
    o.clock.playing = false;
    o.clock.seek(easeInverse(u, A().ease ?? 0), period());
    tick(true);
  }

  /* ---------- the parts ---------- */
  let ui = {};
  function drawTiming(box) {
    const a = A();
    const per = mk('div', 'ae-read');
    per.dataset.id = 'period';
    ui.period = per;
    box.append(
      slider('Length (s)', { min: 0.1, max: Math.max(3, dur * 3), step: 0.01, value: a.length ?? dur, id: 'length' }, (v) => {
        A().length = Math.abs(v - dur) < 0.005 ? null : v;
        changed();
      }),
      slider('Speed', { min: 0.1, max: 3, step: 0.05, value: a.speed ?? 1, show: (v) => `${fmt(v)}×`, id: 'speed' }, (v) => {
        A().speed = v;
        changed();
      }),
    );
    const lr = mk('label', 'ae-sl');
    lr.append(mk('span', null, 'Plays'), select([['clip', `as the clip (${clipLoops ? 'loops' : 'once'})`], ['loop', 'looping'], ['once', 'once']], a.loop ?? 'clip', (v) => {
      A().loop = v;
      changed();
      draw();
    }, 'loop'));
    box.append(
      lr,
      slider('Ease in/out', { min: 0, max: 0.9, step: 0.05, value: a.ease ?? 0, id: 'ease' }, (v) => {
        A().ease = v;
        changed();
      }),
      slider('Blend in (s)', { min: -0.05, max: 1.5, step: 0.05, value: a.blendIn ?? -0.05, show: (v) => (v < 0 ? 'as called' : fmt(v)), id: 'blendIn' }, (v) => {
        A().blendIn = v < 0 ? null : v;
        changed();
      }),
      slider('Blend out (s)', { min: -0.05, max: 1.5, step: 0.05, value: a.blendOut ?? -0.05, show: (v) => (v < 0 ? 'as called' : fmt(v)), id: 'blendOut' }, (v) => {
        A().blendOut = v < 0 ? null : v;
        changed();
      }),
      per,
    );
  }
  function drawPreview(box) {
    if (o.transport) {
      // (the Rig's transport bar plays it: rig/clipTransport.js, one bar for all the editors)
      const time = mk('div', 'ae-read');
      time.dataset.id = 'time';
      ui.time = time;
      box.append(mk('div', 'ae-dim', 'Played, paused, stepped and scrubbed on the transport bar at the bottom (Space, ← →).'), time);
      return;
    }
    const row = mk('div', 'ae-row');
    const play = btn(o.clock.playing ? '⏸' : '▶', () => {
      o.clock.playing = !o.clock.playing;
      play.textContent = o.clock.playing ? '⏸' : '▶';
    }, 'Play or pause (space)', 'ae-play');
    play.dataset.id = 'play';
    ui.play = play;
    const back = btn('◀', () => step(-1), 'A frame back (←)');
    back.dataset.id = 'stepBack';
    const fwd = btn('▶', () => step(1), 'A frame on (→)');
    fwd.dataset.id = 'stepFwd';
    const rate = select(PREVIEW_RATES.map(([k, l]) => [k, l]), o.clock.fps, (v) => {
      o.clock.fps = +v;
      if (!o.clock.fps) o.clock.playing = false;
      play.textContent = o.clock.playing ? '⏸' : '▶';
    }, 'rate');
    row.append(play, back, fwd, mk('span', 'ae-dim', 'Frame'), rate);
    const scrub = document.createElement('input');
    scrub.type = 'range';
    scrub.min = 0;
    scrub.max = 1000;
    scrub.step = 1;
    scrub.value = 0;
    scrub.className = 'ae-scrub';
    scrub.dataset.id = 'scrub';
    scrub.addEventListener('input', () => {
      o.clock.playing = false;
      play.textContent = '▶';
      o.clock.seek(+scrub.value / 1000, period());
      tick(true);
    });
    ui.scrub = scrub;
    const time = mk('div', 'ae-read');
    time.dataset.id = 'time';
    ui.time = time;
    box.append(row, scrub, time);
  }
  function step(k) {
    o.clock.step(k, period(), loops());
    if (ui.play) ui.play.textContent = '▶';
    tick(true);
  }
  function drawBones(box) {
    const a = A();
    const list = mk('div', 'ae-bones');
    for (const b of ADJ_BONES) {
      const x = btn(BONE_LABELS[b], () => selectBone(b), `Adjust the ${BONE_LABELS[b].toLowerCase()} (or click it on the figure)`, 'ae-bone' + (b === st.bone ? ' on' : '') + (a.bones?.[b] ? ' adj' : ''));
      x.dataset.bone = b;
      list.append(x);
    }
    box.append(list);
    ui.rot = null;
    ui.curves = null;
    if (!st.bone) {
      box.append(mk('div', 'ae-dim', 'Pick a bone (or click one on the figure) to key its rotation and scale its motion.'));
      return;
    }
    const b = st.bone;
    const B = (a.bones[b] ??= { amp: 1, keys: [] });
    box.append(slider(`${BONE_LABELS[b]}: amplitude`, { min: 0, max: 3, step: 0.05, value: B.amp ?? 1, show: (v) => `${fmt(v)}×`, id: 'amp' }, (v) => {
      B.amp = v;
      changed();
    }));
    const rot = ['x', 'y', 'z'].map((ax, i) =>
      slider(`Rotation ${ax} (°) at this time`, { min: -90, max: 90, step: 0.5, value: 0, show: (v) => fmt(v, 1), id: 'rot' + ax }, () => {
        o.clock.playing = false;
        if (ui.play) ui.play.textContent = '▶';
        setKey(B.keys, phase(), rot.map((r) => +r.input.value / DEG));
        changed();
        drawCurves();
      }),
    );
    ui.rot = rot;
    box.append(...rot);
    const row = mk('div', 'ae-row');
    row.append(
      btn('◆ Key here', () => {
        const v = [0, 0, 0];
        evalKeys(B.keys, phase(), loops(), v);
        setKey(B.keys, phase(), v);
        changed();
        drawCurves();
      }, 'A key at this time with the rotation it has now'),
      btn('✕ Key', () => {
        if (removeKey(B.keys, phase())) {
          changed();
          drawCurves();
        }
      }, 'Take out the key at this time'),
      btn('Clear bone', () => {
        delete A().bones[b];
        changed();
        draw();
      }, 'This bone as the clip has it'),
    );
    box.append(row);
    const cv = mk('div', 'ae-curves');
    ui.curves = cv;
    box.append(cv);
  }
  function drawCurves() {
    const a = A();
    heads = [];
    if (ui.curves && st.bone) {
      const B = a.bones[st.bone] ?? { keys: [] };
      ui.curves.replaceChildren(...['x', 'y', 'z'].map((ax, i) => curve(B.keys, i, DEG, `${ax} °`)));
    }
    if (ui.rootCurves) ui.rootCurves.replaceChildren(...ROOT_CHANNELS.map(([, label], i) => curve(a.root ?? [], i, 1, label)));
    tick(true);
  }
  function drawRoot(box) {
    const a = A();
    a.root ??= [];
    const sl = ROOT_CHANNELS.map(([k, label], i) =>
      slider(label + ' at this time', { min: i === 1 ? -0.8 : -0.3, max: i === 1 ? 0.8 : 0.3, step: 0.005, value: 0, show: (v) => fmt(v, 3), id: 'root_' + k }, () => {
        o.clock.playing = false;
        if (ui.play) ui.play.textContent = '▶';
        setKey(A().root, phase(), sl.map((r) => +r.input.value));
        changed();
        drawCurves();
      }),
    );
    ui.root = sl;
    box.append(...sl);
    const row = mk('div', 'ae-row');
    row.append(
      btn('✕ Key', () => {
        if (removeKey(A().root, phase())) {
          changed();
          drawCurves();
        }
      }, 'Take out the root key at this time'),
      btn('Clear root', () => {
        A().root = [];
        changed();
        draw();
      }),
    );
    const cv = mk('div', 'ae-curves');
    ui.rootCurves = cv;
    box.append(row, cv);
  }
  function drawIK(box) {
    const a = A();
    a.ik ??= {};
    box.append(check('Show the targets on the figure (drag them)', st.gizmos, (v) => {
      st.gizmos = v;
      o.setGizmos?.(v);
    }, 'gizmos'));
    ui.reach = {};
    for (const [t, T] of Object.entries(IK_TARGETS)) {
      const I = a.ik[t];
      const card = mk('div', 'ae-ik' + (I ? ' on' : ''));
      card.dataset.ik = t;
      const head = check(`${T.label} (${o.info?.uses?.[t] ?? 'as the clip has it'})`, !!I, (v) => {
        if (v) A().ik[t] = { w: 1, off: [0, 0, 0], pole: null, reach: 1 };
        else delete A().ik[t];
        changed();
        draw();
      }, 'ik_' + t);
      card.append(head);
      if (I) {
        I.off ??= [0, 0, 0];
        card.append(slider('Weight (the clip’s ↔ IK)', { min: 0, max: 1, step: 0.05, value: I.w ?? 1, id: `ikw_${t}` }, (v) => {
          I.w = v;
          changed();
        }));
        ['x (his left)', 'y (up)', 'z (forward)'].forEach((ax, i) =>
          card.append(slider(`Target ${ax}, cm`, { min: -50, max: 50, step: 0.5, value: (I.off[i] ?? 0) * 100, show: (v) => fmt(v, 1), id: `iko${i}_${t}` }, (v) => {
            I.off[i] = v / 100;
            changed();
          })),
        );
        card.append(check(`The ${T.joint} as the clip bends it`, !I.pole, (v) => {
          I.pole = v ? null : t.startsWith('hand') ? [t === 'handL' ? 1 : -1, -0.6, -0.3] : [0, 0.2, 1];
          changed();
          draw();
        }, `ikpole_${t}`));
        if (I.pole)
          ['x', 'y', 'z'].forEach((ax, i) =>
            card.append(slider(`${T.joint[0].toUpperCase() + T.joint.slice(1)} towards ${ax}`, { min: -1, max: 1, step: 0.05, value: I.pole[i], id: `ikp${i}_${t}` }, (v) => {
              I.pole[i] = v;
              changed();
            })),
          );
        card.append(slider('Reach (of the limb’s length)', { min: 0.5, max: 1, step: 0.01, value: I.reach ?? 1, show: (v) => `${Math.round(v * 100)}%`, id: `ikr_${t}` }, (v) => {
          I.reach = v;
          changed();
        }));
        const r = mk('div', 'ae-read');
        ui.reach[t] = r;
        card.append(r);
      }
      box.append(card);
    }
    box.append(check('Lock the feet to the ground (a walk: each held where it was set down)', a.footLock, (v) => {
      A().footLock = v;
      changed();
    }, 'footLock'));
    const sl = mk('div', 'ae-read');
    sl.dataset.id = 'slide';
    ui.slide = sl;
    box.append(sl);
  }
  /* ---------- the object's tracks (a clip that keeps one: a door, a curtain; WP-DOORS2) ---------- */
  /** A small view of one channel of an object track ([[t, …v]] in s over the clip's length), its keys as dots (a click: to its time). */
  function objCurve(T, ch, len) {
    const svg = document.createElementNS(SVGNS, 'svg');
    svg.setAttribute('viewBox', `0 0 ${CURVE_W} ${CURVE_H}`);
    svg.setAttribute('class', 'ae-curve');
    svg.setAttribute('width', CURVE_W);
    svg.setAttribute('height', CURVE_H);
    svg.dataset.channel = `${T.id}.${ch}`;
    const OT = o.objectTracks;
    const n = 64, vals = [];
    for (let i = 0; i <= n; i++) vals.push(OT.valueAt(T.id, (i / n) * len)[ch] ?? 0);
    // (a 0 … 1 track over its whole range; the travel over what it spans)
    const unit = T.min === 0 && T.max === 1;
    const kv = T.keys.map((q) => q[ch + 1]);
    const lo = unit ? 0 : Math.min(...vals, ...kv), hi = unit ? 1 : Math.max(...vals, ...kv, lo + 0.2);
    const y = (v) => CURVE_H - 6 - ((v - lo) / (hi - lo)) * (CURVE_H - 12);
    const path = document.createElementNS(SVGNS, 'path');
    path.setAttribute('d', vals.map((v, i) => `${i ? 'L' : 'M'}${fmt((i / n) * CURVE_W, 1)} ${fmt(y(v), 1)}`).join(' '));
    path.setAttribute('fill', 'none');
    path.setAttribute('stroke', CHANNEL_COLOR[ch % 3]);
    path.setAttribute('stroke-width', 1.6);
    const t = document.createElementNS(SVGNS, 'text');
    t.setAttribute('x', 4);
    t.setAttribute('y', 11);
    t.setAttribute('fill', '#9aa0a6');
    t.setAttribute('font-size', 10);
    t.textContent = `${T.ch[ch]} ${fmt(lo, 2)} … ${fmt(hi, 2)}`;
    svg.append(path, t);
    for (const key of T.keys) {
      const c = document.createElementNS(SVGNS, 'circle');
      c.setAttribute('cx', fmt((key[0] / len) * CURVE_W, 1));
      c.setAttribute('cy', fmt(y(key[ch + 1]), 1));
      c.setAttribute('r', 3.5);
      c.setAttribute('fill', CHANNEL_COLOR[ch % 3]);
      c.setAttribute('class', 'ae-key ae-objkey');
      c.style.cursor = 'pointer';
      c.addEventListener('click', () => seekPhase(key[0] / len));
      svg.append(c);
    }
    const head = document.createElementNS(SVGNS, 'line');
    head.setAttribute('y1', 0);
    head.setAttribute('y2', CURVE_H);
    head.setAttribute('stroke', '#fff');
    head.setAttribute('stroke-opacity', 0.6);
    head.setAttribute('class', 'ae-head');
    svg.append(head);
    heads.push(head);
    return svg;
  }
  function drawObject(box) {
    const OT = o.objectTracks;
    const len = OT.length;
    const tracks = OT.tracks();
    ui.obj = [];
    box.dataset.id = 'objectTracks';
    box.append(mk('div', 'ae-dim', `${OT.label}: its ${OT.type ?? 'object'} on the stage moves by these (keys at the clip's seconds, ${fmt(len)} s)${OT.edited() ? ' · edited' : ''}`));
    if (!tracks.length) box.append(mk('div', 'ae-dim', 'Its object is played by its own part clip (the vehicle’s: the parts pane).'));
    const redraw = () => {
      o.objectChanged?.();
      draw();
    };
    for (const T of tracks) {
      const card = mk('div', 'ae-ik on');
      card.dataset.track = T.id;
      card.append(mk('b', null, T.label));
      const sl = T.ch.map((label, i) =>
        slider(`${label} at this time`, { min: T.min, max: T.max, step: 0.01, value: 0, id: `obj_${T.id}_${i}` }, () => {
          o.clock.playing = false;
          if (ui.play) ui.play.textContent = '▶';
          OT.setKey(T.id, phase() * len, sl.map((r) => +r.input.value));
          o.objectChanged?.();
          drawObjCurves(T.id);
        }),
      );
      ui.obj.push({ T, sl });
      card.append(...sl);
      const row = mk('div', 'ae-row');
      row.append(btn('✕ Key', () => {
        if (OT.removeKey(T.id, phase() * len)) redraw();
      }, 'Take out its key at this time'));
      card.append(row);
      const cv = mk('div', 'ae-curves');
      cv.dataset.objCurves = T.id;
      cv.append(...T.ch.map((_, i) => objCurve(T, i, len)));
      card.append(cv);
      box.append(card);
    }
    const msg = mk('div', 'ae-read');
    msg.dataset.id = 'objMsg';
    const row = mk('div', 'ae-row');
    row.append(
      btn('💾 Keep in this browser', () => (msg.textContent = OT.save() ? 'Kept: the Rig plays its object so from now on' : 'Could not keep it')),
      btn('↺ The rules’', () => {
        OT.reset();
        redraw();
      }, 'Its tracks as clipObjects.json has them'),
      btn('⧉ As JSON', () => {
        const j = OT.json();
        globalThis.navigator?.clipboard?.writeText?.(j)?.catch?.(() => {});
        msg.textContent = 'Its entry for src/files/rules/clipObjects.json copied';
      }, 'Its entry, with its tracks as they are now, for the rules file'),
    );
    box.append(row, msg);
  }
  /** One track's curves again (after a key), the others as they are. */
  function drawObjCurves(id) {
    const OT = o.objectTracks;
    const T = OT?.tracks().find((q) => q.id === id);
    const cv = T && el.querySelector(`[data-obj-curves="${id}"]`);
    if (cv) cv.replaceChildren(...T.ch.map((_, i) => objCurve(T, i, OT.length)));
  }
  function drawCompare(box) {
    box.append(check('Before / after: the clip as it was, a ghost beside his', st.ghost, (v) => {
      st.ghost = v;
      o.setGhost?.(v);
    }, 'ghost'));
  }
  function drawSave(box) {
    const row = mk('div', 'ae-row');
    if (o.scopes?.length) row.append(mk('span', 'ae-dim', 'For'), select(o.scopes, st.scope, (v) => (st.scope = v), 'scope'));
    const msg = mk('div', 'ae-read', st.msg);
    msg.dataset.id = 'msg';
    const say = (m) => {
      st.msg = m ?? '';
      msg.textContent = st.msg;
    };
    row.append(
      btn('💾 Save', () => say(o.save?.(st.scope)), 'Kept in the agent library (or for everyone deployed as his archetype): played so wherever he plays it in the world', 'big'),
      btn('↺ Reset', () => {
        say(o.reset?.(st.scope));
        draw();
      }, 'The clip as it is made (this one’s adjustments taken out)'),
    );
    const row2 = mk('div', 'ae-row');
    const file = document.createElement('input');
    file.type = 'file';
    file.accept = '.json,application/json';
    file.hidden = true;
    file.addEventListener('change', async () => {
      const f = file.files?.[0];
      if (!f) return;
      say(o.importJSON?.(await f.text()));
      draw();
    });
    row2.append(
      btn('⤓ Export', () => say(o.exportJSON?.()), 'His adjustments as a JSON file'),
      btn('⤒ Import…', () => file.click?.(), 'Adjustments from a JSON file (over his own)'),
      file,
    );
    if (o.newClip) row2.append(btn('+ New animation', () => o.newClip(), 'A clip of his own (from blank, a duplicate of this one, or a recording)'));
    if (o.back) row2.append(btn('← Animations', () => o.back(), 'Back to his animations'));
    box.append(row, row2, msg);
  }
  /** The bones list marks (which are adjusted) and the period, after a change. */
  function drawMarks() {
    const a = A();
    for (const x of el.querySelectorAll('.ae-bone')) x.classList.toggle('adj', !!a.bones?.[x.dataset.bone]);
    tick(true);
  }
  function draw() {
    const a = A();
    Object.assign(a, normalizeKeep(a));
    el.replaceChildren();
    heads = [];
    ui = {};
    const top = mk('div', 'ae-top');
    top.append(mk('b', null, o.info?.label ?? o.clip), mk('span', 'ae-dim', ` · ${o.clip} · its own ${fmt(dur)} s, ${clipLoops ? 'looping' : 'once'}${isDefaultAdjust(a) ? ' · as made' : ' · adjusted'}`));
    el.append(top);
    drawTiming(section('Timing'));
    drawPreview(section('Preview'));
    drawBones(section('Bones (keyed over the clip)'));
    drawRoot(section('Root (hips height, lean, sway)'));
    drawIK(section('IK (hands and feet on their targets)'));
    if (o.objectTracks) drawObject(section('The object (its tracks, keyed over the clip)'));
    drawCompare(section('Compare'));
    drawSave(section('Save'));
    drawCurves();
  }
  /** Each frame (cheap): the time, the scrub, the playhead, the sliders at the time shown, the readings. */
  function tick(force = false) {
    const a = A();
    const T = period(), L = loops();
    const u = phase();
    // (a slider let go: the sliders shown at the time again)
    if (st.editing > 0 && --st.editing === 0) force = true;
    if (ui.time) {
      const f = o.clock.frame(T, L), n = o.clock.frames(T);
      ui.time.textContent = `${fmt(o.clock.shown(T, L))} s of ${fmt(T)} s · frame ${f} / ${n} · clip phase ${fmt(u, 3)}`;
    }
    if (ui.scrub && (force || o.clock.playing)) ui.scrub.value = Math.round((o.clock.shown(T, L) / T) * 1000);
    if (ui.period) ui.period.textContent = `Period ${fmt(T)} s (its own ${fmt(dur)} s)${a.ease ? ', eased' : ''}`;
    for (const h of heads) {
      h.setAttribute('x1', fmt(u * CURVE_W, 1));
      h.setAttribute('x2', fmt(u * CURVE_W, 1));
    }
    if ((force || u !== st.lastU) && !st.editing) {
      const v = [0, 0, 0];
      if (ui.rot && st.bone) {
        evalKeys(a.bones?.[st.bone]?.keys ?? [], u, L, v);
        ui.rot.forEach((r, i) => r.set(fmt(v[i] * DEG, 1)));
      }
      if (ui.root) {
        evalKeys(a.root ?? [], u, L, v);
        ui.root.forEach((r, i) => r.set(fmt(v[i], 3)));
      }
      // (the object's tracks at the time shown)
      for (const { T, sl } of ui.obj ?? []) {
        const vals = o.objectTracks.valueAt(T.id, u * o.objectTracks.length);
        sl.forEach((r, i) => r.set(fmt(vals[i] ?? 0, 2)));
      }
    }
    st.lastU = u;
    const R = o.reading?.();
    if (R && ui.slide) ui.slide.textContent = `Feet sliding while down (as the clip plays them): left ${fmt(R.slide.L * 100, 0)} cm/s, right ${fmt(R.slide.R * 100, 0)} cm/s${a.footLock ? ` · locked: ${R.locked.L ? 'left ' : ''}${R.locked.R ? 'right' : ''}` : ''}`;
    if (R && ui.reach) for (const t in ui.reach) ui.reach[t].textContent = R.reach[t] > 0.005 ? `Out of reach by ${fmt(R.reach[t] * 100, 0)} cm` : 'Within reach';
  }
  function selectBone(b) {
    if (!ADJ_BONES.includes(b)) return;
    st.bone = b;
    o.selectBone?.(b);
    draw();
  }
  // the arrow keys step a frame, space plays or pauses (while it is open)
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
  if (!o.transport) globalThis.window?.addEventListener?.('keydown', key);
  draw();
  return {
    refresh: draw,
    tick,
    selectBone,
    state: st,
    dispose: () => globalThis.window?.removeEventListener?.('keydown', key),
  };
}
/** The adjustment's fields all there (for the sliders), what it holds kept as it is. */
function normalizeKeep(a) {
  const n = normalizeAdjust(a);
  // (bones being keyed stay, even while they hold nothing yet)
  return { ...n, bones: { ...Object.fromEntries(Object.entries(a.bones ?? {}).map(([k, B]) => [k, { amp: B.amp ?? 1, keys: B.keys ?? [] }])) }, ik: a.ik ?? {}, root: a.root ?? [] };
}

/** Its styles (once). */
if (typeof document !== 'undefined' && !document.getElementById('ae-style')) {
  const s = document.createElement('style');
  s.id = 'ae-style';
  s.textContent = `
.ae-top { margin-bottom: 4px; }
.ae-dim { color: #9aa0a6; font-size: 12px; }
.ae-box { display: flex; flex-direction: column; gap: 4px; }
.ae-sl { display: grid; grid-template-columns: 170px 1fr 64px; align-items: center; gap: 8px; font-size: 12.5px; }
.ae-sl b { font-weight: 500; text-align: right; color: #e8e8e8; font-variant-numeric: tabular-nums; }
.ae-sl select { background: #1d2024; color: #eee; border: 1px solid rgba(255,255,255,.15); border-radius: 4px; }
.ae-ck { display: flex; gap: 8px; align-items: center; font-size: 12.5px; }
.ae-row { display: flex; gap: 6px; align-items: center; flex-wrap: wrap; margin: 4px 0; }
.ae-row button, .ae-bone { background: rgba(255,255,255,.06); color: #eee; border: 1px solid rgba(255,255,255,.14); border-radius: 6px; padding: 4px 9px; font: inherit; font-size: 12.5px; cursor: pointer; }
.ae-row button.big { background: #e8673a; border-color: #e8673a; color: #fff; }
.ae-row select { background: #1d2024; color: #eee; border: 1px solid rgba(255,255,255,.15); border-radius: 4px; }
.ae-play { min-width: 40px; }
.ae-scrub { width: 100%; accent-color: #e8673a; }
.ae-read { color: #c9b994; font-size: 12px; font-variant-numeric: tabular-nums; min-height: 1.2em; }
.ae-bones { display: flex; flex-wrap: wrap; gap: 4px; }
.ae-bone.on { background: #e8673a; border-color: #e8673a; }
.ae-bone.adj:not(.on) { border-color: #e8673a; }
.ae-curves { display: flex; flex-direction: column; gap: 3px; }
.ae-curve { background: rgba(0,0,0,.25); border-radius: 4px; }
.ae-ik { border: 1px solid rgba(255,255,255,.08); border-radius: 6px; padding: 4px 8px; }
.ae-ik.on { border-color: rgba(232,103,58,.6); }
`;
  document.head.append(s);
}
