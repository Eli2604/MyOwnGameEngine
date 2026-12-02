/**
 * The Soundtrack panel (PLAN3 DA): sound cues and music on a clip's timeline, in the Rig's Clips
 * section (a figure's clip: rig/stage.js; a door's, a hatch's, getting in and out: rig/partsRig.js).
 *
 *   mountSoundtrack(el, o) → { el, refresh(), tick() }
 *     o: { get() → the clip edited (its cues and audio are changed in it), changed() (an edit: the
 *          clip marked edited, to be saved with it), time() → the time shown (s), length() → its
 *          length (s), seek(t) (a click on a cue's mark), preview(cue, clip) (heard now: the sink),
 *          readFile(file) → a promise of its data URL (the browser's FileReader by default) }
 *
 * The timeline: a strip the clip's length, each cue a mark at its time (music tracks on a lane of
 * their own), the time shown as a line. Below it, one row per cue: what it plays (a sound of the
 * library, audio/cues.js CUE_SOUNDS, by group; or a file imported with the clip), its time (s, ◆ to
 * the time shown), volume, loop, its length for a loop or a music bed, ▶ to hear it, ✕ to take it
 * out. Then: + Sound at the time shown (the library), + Music track (a bed and its name), ⤒ Import
 * an audio file (kept with the clip as a data URL, at most audio/cues.js MAX_AUDIO_BYTES).
 *
 * No three.js; the DOM only (the tests drive it with test/fakeDom.js).
 */
import { CUE_SOUNDS, CUE_GROUPS, MAX_AUDIO_BYTES, normalizeCue, addAudio } from '../audio/cues.js';

const mk = (tag, cls, text) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
};
const button = (label, title, fn, id) => {
  const b = mk('button', 'stBtn', label);
  b.type = 'button';
  b.title = title;
  if (id) b.dataset.id = id;
  b.addEventListener('click', (e) => fn(e));
  return b;
};
function soundSelect(value, musicOnly = null) {
  const s = mk('select', 'stSound');
  for (const g of CUE_GROUPS) {
    if (musicOnly === true && g !== 'Music') continue;
    if (musicOnly === false && g === 'Music') continue;
    const og = document.createElement('optgroup');
    og.label = g;
    for (const [k, S] of Object.entries(CUE_SOUNDS)) {
      if (S.group !== g) continue;
      const op = document.createElement('option');
      op.value = k;
      op.textContent = S.label;
      if (k === value) op.selected = true;
      og.append(op);
    }
    s.append(og);
  }
  s.value = value;
  return s;
}
const numIn = (v, min, max, step, title) => {
  const i = mk('input', 'stNum');
  i.type = 'number';
  Object.assign(i, { min, max, step, value: String(v), title });
  return i;
};
const fmt = (t) => (Math.round(t * 100) / 100).toFixed(2);

export function mountSoundtrack(el, o) {
  const root = mk('div', 'soundtrack');
  root.dataset.id = 'soundtrack';
  const head = mk('div', 'stHead');
  const strip = mk('div', 'stStrip');
  strip.dataset.id = 'stStrip';
  strip.setAttribute('aria-label', 'The clip’s timeline: its sound cues and music');
  const play = mk('div', 'stHead2');
  const list = mk('div', 'stList');
  list.dataset.id = 'stList';
  const add = mk('div', 'stAdd');
  const note = mk('p', 'hint stNote', '');
  note.dataset.id = 'stNote';
  root.append(head, strip, play, list, add, note);
  el.append(root);
  const clip = () => o.get?.() ?? null;
  const L = () => Math.max(0.05, o.length?.() ?? clip()?.length ?? 1);
  const now = () => Math.max(0, Math.min(L(), o.time?.() ?? 0));
  let picked = -1;
  const say = (t) => (note.textContent = t);
  /** An edit: the cue list kept normalized and in time order, the clip marked edited. */
  function edited(keep = null) {
    const c = clip();
    if (!c) return;
    c.cues = (c.cues ?? []).map((q) => normalizeCue(q, L(), c.audio ?? {})).filter(Boolean);
    const want = keep ?? c.cues[picked];
    c.cues.sort((a, b) => a.t - b.t);
    picked = want ? c.cues.indexOf(want) : -1;
    o.changed?.(c);
    refresh();
  }
  function addCue(q) {
    const c = clip();
    if (!c) return null;
    const cue = normalizeCue(q, L(), c.audio ?? {});
    if (!cue) return null;
    (c.cues ??= []).push(cue);
    edited(cue);
    return cue;
  }
  // + Sound at the time shown (from the library)
  const addSel = soundSelect('doorCreak', false);
  addSel.dataset.id = 'stAddSound';
  const addBtn = button('+ Sound here', 'A cue of this sound at the time shown (the transport’s)', () => {
    const cue = addCue({ t: now(), sound: addSel.value, volume: 1 });
    if (cue) say(`${CUE_SOUNDS[cue.sound].label} at ${fmt(cue.t)} s`);
  }, 'stAdd');
  // + Music track (a bed, its name, from the time shown for its length or to the end)
  const musSel = soundSelect('musicTension', true);
  musSel.dataset.id = 'stAddMusic';
  const musName = mk('input', 'stTrack');
  musName.type = 'text';
  musName.placeholder = 'Track name';
  musName.dataset.id = 'stTrackName';
  const musBtn = button('+ Music track', 'A music bed on a lane of its own, from the time shown to the clip’s end (its length can be set)', () => {
    const t = now();
    const cue = addCue({ t, sound: musSel.value, volume: 0.7, music: true, track: musName.value || CUE_SOUNDS[musSel.value].label.replace(/^Music: /, ''), dur: Math.max(0.5, L() - t) });
    if (cue) say(`Music “${cue.track}” from ${fmt(cue.t)} s`);
  }, 'stAddMusicBtn');
  // ⤒ Import an audio file (kept with the clip)
  const file = mk('input', 'stFile');
  file.type = 'file';
  file.accept = 'audio/*';
  file.hidden = true;
  file.dataset.id = 'stFile';
  const readFile = o.readFile ?? ((f) => new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(r.result);
    r.onerror = () => rej(r.error);
    r.readAsDataURL(f);
  }));
  async function importFile(f, asMusic = false) {
    const c = clip();
    if (!c || !f) return null;
    if (f.size > MAX_AUDIO_BYTES) return say(`⚠ ${f.name}: ${(f.size / 1e6).toFixed(1)} MB, more than the ${(MAX_AUDIO_BYTES / 1e6).toFixed(1)} MB a clip keeps (shorten or compress it)`), null;
    let url;
    try {
      url = await readFile(f);
    } catch {
      return say(`⚠ ${f.name}: could not be read`), null;
    }
    const name = addAudio(c, f.name, url);
    if (!name) return say(`⚠ ${f.name}: not an audio file the clip can keep`), null;
    const cue = addCue({ t: now(), file: name, volume: 1, music: asMusic, track: asMusic ? name : undefined });
    say(`Imported “${name}”, kept with the clip; a cue at ${fmt(cue.t)} s`);
    return cue;
  }
  file.addEventListener('change', () => importFile(file.files?.[0], musChk.checked).then(() => (file.value = '')));
  const impBtn = button('⤒ Import audio…', `An audio file of your own (at most ${(MAX_AUDIO_BYTES / 1e6).toFixed(1)} MB), kept with the clip, cued at the time shown`, () => file.click(), 'stImport');
  const musChk = mk('input');
  musChk.type = 'checkbox';
  musChk.dataset.id = 'stImportMusic';
  const musLab = mk('label', 'stChk');
  musLab.append(musChk, ' as music');
  add.append(addSel, addBtn, mk('span', 'stBreak'), musSel, musName, musBtn, mk('span', 'stBreak'), impBtn, musLab, file);

  /** The strip: the cues as marks at their times (music on its lane), the time shown as a line. */
  let head0 = null;
  function drawStrip() {
    const c = clip();
    strip.replaceChildren();
    const line = mk('i', 'stNow');
    line.dataset.id = 'stNow';
    strip.append(line);
    head0 = line;
    (c?.cues ?? []).forEach((q, i) => {
      const m = mk('b', 'stMark' + (q.music ? ' music' : '') + (i === picked ? ' on' : ''), q.music ? '♫' : '♪');
      m.dataset.i = String(i);
      m.style.left = `${(100 * q.t) / L()}%`;
      if (q.music || q.loop) m.style.width = `${(100 * Math.min(L() - q.t, q.dur ?? L() - q.t)) / L()}%`;
      m.title = `${fmt(q.t)} s · ${q.file ?? CUE_SOUNDS[q.sound]?.label}`;
      m.addEventListener('click', () => {
        picked = i;
        o.seek?.(q.t);
        refresh();
      });
      strip.append(m);
    });
  }
  function row(q, i) {
    const c = clip();
    const r = mk('div', 'stRow' + (i === picked ? ' on' : '') + (q.music ? ' music' : ''));
    r.dataset.i = String(i);
    let what;
    if (q.file) {
      what = mk('span', 'stFileName', `📁 ${q.file}`);
      what.title = 'An audio file imported with the clip';
    } else {
      what = soundSelect(q.sound, q.music ? true : null);
      what.dataset.id = 'stSoundSel';
      what.addEventListener('change', () => {
        q.sound = what.value;
        q.music = !!CUE_SOUNDS[q.sound]?.music || !!q.track;
        edited(q);
      });
    }
    const t = numIn(fmt(q.t), 0, L(), 0.01, 'Its time (s)');
    t.dataset.id = 'stTime';
    t.addEventListener('change', () => {
      q.t = +t.value;
      edited(q);
    });
    const here = button('◆', 'To the time shown', () => {
      q.t = now();
      edited(q);
    }, 'stHere');
    const vol = mk('input', 'stVol');
    Object.assign(vol, { type: 'range', min: 0, max: 2, step: 0.05, value: String(q.volume) });
    vol.title = 'Its volume';
    vol.dataset.id = 'stVol';
    vol.addEventListener('change', () => {
      q.volume = +vol.value;
      edited(q);
    });
    const loop = mk('input');
    loop.type = 'checkbox';
    loop.checked = !!q.loop;
    loop.dataset.id = 'stLoop';
    loop.addEventListener('change', () => {
      q.loop = !!loop.checked;
      edited(q);
    });
    const loopL = mk('label', 'stChk');
    loopL.append(loop, ' loop');
    loopL.title = 'Again and again to the clip’s end (or for its length)';
    const dur = numIn(q.dur ?? '', 0.05, 600, 0.05, 'How long (s) a loop or a music bed lasts (empty: to the clip’s end)');
    dur.dataset.id = 'stDur';
    dur.placeholder = 'len';
    dur.addEventListener('change', () => {
      if (dur.value === '') delete q.dur;
      else q.dur = +dur.value;
      edited(q);
    });
    const hear = button('▶', 'Hear it', () => o.preview?.(q, c), 'stHear');
    const del = button('✕', 'Take it out', () => {
      c.cues.splice(c.cues.indexOf(q), 1);
      picked = -1;
      edited();
    }, 'stDel');
    if (q.music) {
      const tr = mk('input', 'stTrack');
      tr.type = 'text';
      tr.value = q.track ?? '';
      tr.dataset.id = 'stTrackSel';
      tr.title = 'The music track’s name';
      tr.addEventListener('change', () => {
        q.track = tr.value;
        edited(q);
      });
      r.append(mk('span', 'stLane', '♫'), tr);
    }
    r.append(what, t, here, vol, loopL, dur, hear, del);
    r.addEventListener('click', (e) => {
      if (e.target !== r) return;
      picked = i;
      refresh();
    });
    return r;
  }
  function refresh() {
    const c = clip();
    root.hidden = !c;
    if (!c) return;
    const n = c.cues?.length ?? 0, m = (c.cues ?? []).filter((q) => q.music).length;
    head.textContent = `🔊 ${n ? `${n} cue${n > 1 ? 's' : ''}${m ? ` (${m} music)` : ''}` : 'No sound yet'} · ${c.label ?? c.id} · ${fmt(L())} s`;
    drawStrip();
    list.replaceChildren(...(c.cues ?? []).map(row));
    tick();
  }
  function tick() {
    if (head0) head0.style.left = `${(100 * now()) / L()}%`;
  }
  refresh();
  return { el: root, refresh, tick, importFile, addCue, get picked() { return picked; } };
}
