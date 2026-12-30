/**
 * The film pane (PLAN3 DO): the film of the place on the left of the editor, opened from the 🎬 Movie
 * panel (🗂 Film pane) and kept in step with its timeline (editor/cinemaPanel.js). A tree, as the
 * showcase's and the help's navigation pane (src/ui/navPane.js: its search, its look), of:
 *
 *  - the sequences, each with its camera clips (★: the one that plays);
 *  - the cameras of the place (✎ draw its path, ◆ a key at the playhead);
 *  - the script of the sequence shown (its script track: cinema/filmScript.js): its beats, their cues
 *    (at a time, or on an event or a condition) and what each does;
 *  - a film of places (the scene's `film`: the intro, the office raid, the spell hall, the kraken): its beats, their cues and shots.
 *
 * A click moves the playhead there (a clip: looked through; a cue: its time; a beat: its start; a
 * film's beat or shot: the film played from there). Drag an entry onto another of its list to reorder
 * (clips: laid one after the other in the new order; beats and cues: their order). Search: every word
 * in an entry's text (its actions' too); ⊞ / ⊟ open and fold every section; folding is remembered in
 * this browser. Below the tree, the form of the beat or the cue picked: its time or condition, its
 * actions (each a kind and its fields, as the Story's action forms), its look.
 * ＋ Shot from view: a new camera standing where the view is, its key there, a clip of it at the playhead.
 * A film's shot picked: its form (its time or the mark it is cut on, its key and name, the camera's
 * kind, where it stands and what it looks at, its lens, how late its look follows); 📷 From view puts
 * it where the view is, looking where the view looks; a film's beat: ＋ Shot from view adds one there.
 */
import { searchWords, matchesWords, markWords } from '../ui/navPane.js';
import { missingSpellBeats, addSpellBeats } from '../cinema/spellBeats.js';
import { ACTIONS, ACTION_KINDS, CONDITIONS, newBeat, newCue, newAction, normalizeScript, beatTimes, cueList, cueTime, reorder, actionText, condText, sortCues } from '../cinema/filmScript.js';
import { LOOK_NAMES, LOOK_MENU, lookName, chooseLook } from '../cinema/filmLook.js';
import { addClip, clipEnd, sortClips } from '../cinema/timeline.js';
import { nextCameraName } from '../cinema/sequence.js';
import { defaultParams } from '../models/index.js';
import { el } from '../ui/dom.js';
import { registerPane } from '../ui/panes.js';
import { askConfirm } from '../ui/dialogs.js';

const r2 = (v) => +(+v).toFixed(2);
const STORE = 'filmPane';
const store = {
  get(k, d) {
    try {
      return JSON.parse(localStorage.getItem(`${STORE}.${k}`)) ?? d;
    } catch {
      return d;
    }
  },
  set(k, v) {
    try {
      localStorage.setItem(`${STORE}.${k}`, JSON.stringify(v));
    } catch {}
  },
};
/** A point list as text ("x, y, z; x, y, z") and back. */
const ptsText = (v) => (Array.isArray(v) ? (Array.isArray(v[0]) ? v.map((p) => p.join(', ')).join('; ') : v.join(', ')) : v ?? '');
const parsePts = (s, many) => {
  const pts = String(s).split(';').map((q) => q.split(',').map((x) => +x.trim())).filter((p) => p.length === 3 && p.every(Number.isFinite));
  return many ? pts : pts[0] ?? s;
};

export class FilmPane {
  constructor(cine) {
    this.cine = cine;
    this.ed = cine.ed;
    this.shut = new Set(store.get('shut', []));
    this.pick = null; // { kind: 'beat' | 'cue', bi, ci, film? }
    this.root = el('div', { id: 'filmPane', hidden: true });
    this.q = el('input', { type: 'search', placeholder: 'Search the film…  ( / )', 'aria-label': 'Search the film', autocomplete: 'off' });
    this.q.addEventListener('input', () => this.render());
    this.q.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        this.q.value = '';
        this.render();
      }
    });
    this.count = el('span', { class: 'count' });
    const tb = (label, title, fn) => el('button', { type: 'button', title, onclick: fn }, label);
    this.root.append(
      el('div', { class: 'search' }, el('div', { class: 'title' }, '🗂 Film', tb('✕', 'Close the film pane', () => this.toggle(false))), this.q, el('div', { class: 'tools' }, this.count, tb('⊞', 'Open every section', () => this.foldAll(false)), tb('⊟', 'Fold every section', () => this.foldAll(true)))),
      el(
        'div',
        { class: 'adds' },
        tb('＋ Shot from view', 'A new camera standing where the view is (its key there, Move: keyframes), a clip of it at the playhead', () => this.shotFromView()),
        tb('＋ Beat', 'A new beat at the end of the script (a part of the film, its length)', () => this.addBeat()),
        tb('＋ Cue', 'A new cue at the playhead (what happens then: a line, a walk, an effect…)', () => this.addCue()),
      ),
    );
    this.tree = el('ol', { class: 'tree' });
    this.form = el('div', { class: 'form' });
    this.root.append(this.tree, this.form);
    document.body.append(this.root);
    // (folds to a tab at its edge: ui/panes.js)
    registerPane(this.root, { module: 'scene', id: 'film', label: 'Film', side: 'left' });
  }
  get shown() {
    return !this.root.hidden;
  }
  toggle(show = this.root.hidden) {
    this.root.hidden = !show;
    document.body.classList.toggle('filmPaneOn', show);
    if (show) this.render();
    this.cine.paneBtn?.classList.toggle('on', show);
  }
  foldAll(on) {
    for (const k of this.keys ?? []) on ? this.shut.add(k) : this.shut.delete(k);
    store.set('shut', [...this.shut]);
    this.render();
  }
  /** The script of the sequence shown (made empty the first time). */
  script(make = false) {
    const S = this.cine.seq();
    if (!S.script && make) S.script = normalizeScript({ beats: [newBeat({ id: 'beat1', title: 'Beat 1', dur: Math.max(10, Math.ceil(this.cine.playhead + 5)) })] });
    return S.script ? normalizeScript(S.script) : null;
  }
  change(fn) {
    this.ed.snapshot();
    fn();
    this.cine.renderMovie();
    this.render();
  }

  // ---------------------------------------------------------------- the tree

  render() {
    if (this.root.hidden) return;
    const words = searchWords(this.q.value);
    const cine = this.cine;
    const M = cine.movie();
    const S = cine.seq();
    const sections = [];
    // the sequences and their clips
    sections.push({
      key: 'seqs',
      title: 'Sequences',
      items: M.sequences.flatMap((q, si) => [
        { id: `seq:${si}`, text: `🎞 ${q.name}${si === (M.active ?? 0) ? ' ★' : ''}`, cls: 'group' + (q === S ? ' here' : ''), click: () => ((cine.seqIndex = si), (cine.selClip = null), cine.renderMovie(), this.render()) },
        ...q.clips.map((c, ci) => ({
          id: `clip:${si}:${ci}`,
          text: `▣ ${c.camera} · ${r2(c.start)}–${r2(clipEnd(c))} s${c.look ? ` · ${lookName(c.look)}` : ''}`,
          cls: 'sub' + (c === cine.selClip ? ' here' : ''),
          drag: { list: `clips:${si}`, i: ci },
          click: () => {
            cine.seqIndex = si;
            cine.selClip = c;
            cine.toggleMovie(true);
            cine.setPlayhead(c.start + 1e-3);
            cine.seqLook(false);
            this.render();
          },
        })),
      ]),
    });
    // the cameras
    sections.push({
      key: 'cams',
      title: 'Cameras',
      items: cine.cameras().map((c) => ({
        id: `cam:${c.name}`,
        text: `🎥 ${c.name} · ${c.params.move}`,
        cls: c.node === this.ed.node() ? 'here' : '',
        click: () => this.selectCamera(c),
        tools: [
          ['👁', 'Look through it', () => (this.selectCamera(c), cine.toggleLook?.())],
          ['✎', 'Draw its path: click points in the view (Enter: done)', () => this.drawPath(c)],
          ['◆', 'A key here: the view as it is, at the playhead of its move', () => (this.selectCamera(c), cine.setKeyHere())],
        ],
      })),
    });
    // the script of the sequence shown
    const sc = this.script();
    const { starts } = beatTimes(sc ?? { beats: [] });
    sections.push({
      key: 'script',
      title: `Script · ${S.name}`,
      empty: 'No script yet: ＋ Beat, or ＋ Cue at the playhead.',
      items: (sc?.beats ?? []).flatMap((B, bi) => [
        { id: `beat:${bi}`, text: `🎬 ${B.title ?? B.id} · ${r2(starts[bi])} s, ${r2(B.dur)} s`, cls: 'group' + (this.pick?.kind === 'beat' && this.pick.bi === bi && !this.pick.film ? ' here' : ''), drag: { list: 'beats', i: bi }, click: () => this.pickBeat(bi, false, starts[bi]) },
        ...B.cues.map((cue, ci) => ({
          id: `cue:${bi}:${ci}`,
          text: `${cueTime(cue) == null ? '⚡' : '◆'} ${condText(cue.at)} — ${(cue.do ?? []).map(actionText).join(' · ') || '(nothing yet)'}`,
          cls: 'sub' + (this.pick?.kind === 'cue' && this.pick.bi === bi && this.pick.ci === ci && !this.pick.film ? ' here' : ''),
          drag: { list: `cues:${bi}`, i: ci },
          click: () => this.pickCue(bi, ci, false, starts[bi] + (cueTime(cue) ?? 0)),
        })),
      ]),
    });
    // a film of places
    const film = this.ed.ctx.scene?.film;
    // (the spell hall: a spell new in the skill tree offered its beat, FEAT-247 (8): cinema/spellBeats.js)
    const newSpells = missingSpellBeats(film);
    if (newSpells.length)
      sections.push({
        key: 'newSpells',
        title: 'New spells in the skill tree',
        items: [{ id: 'newSpells', text: `✨ + Add the beats of ${newSpells.map((N) => N.label).join(', ')} (made like the others: adjust their target and shots)`, cls: 'group', click: () => (this.ed.snapshot(), addSpellBeats(film), this.ed.files?.changed?.(), this.render()) }],
      });
    if (film?.beats?.length) {
      const fs = beatTimes(film).starts;
      sections.push({
        key: 'film',
        title: `The film · ${film.hooks === 'office' ? 'the office raid' : film.hooks === 'intro' ? 'the intro' : film.hooks === 'spellHall' ? 'the spell hall (a beat per spell)' : film.hooks === 'kraken' ? 'the kraken (its frigate, its rising, its arms, her crew)' : 'of places'}`,
        items: film.beats.flatMap((B, bi) => [
          { id: `fbeat:${bi}`, text: `🎬 ${B.title ?? B.id} · ${r2(fs[bi])} s${B.place ? ` · ${B.place}` : ''}`, cls: 'group' + (this.pick?.film && this.pick.kind === 'beat' && this.pick.bi === bi ? ' here' : ''), drag: { list: 'fbeats', i: bi }, click: () => this.pickBeat(bi, true) },
          ...(B.cues ?? []).map((cue, ci) => ({ id: `fcue:${bi}:${ci}`, text: `${cueTime(cue) == null ? '⚡' : '◆'} ${condText(cue.at)} — ${(cue.do ?? []).map(actionText).join(' · ')}`, cls: 'sub' + (this.pick?.film && this.pick.kind === 'cue' && this.pick.bi === bi && this.pick.ci === ci ? ' here' : ''), drag: { list: `fcues:${bi}`, i: ci }, click: () => this.pickCue(bi, ci, true) })),
          ...(B.shots ?? []).map((sh, k) => ({ id: `fshot:${bi}:${k}`, text: `🎥 ${typeof sh.at === 'number' ? `${sh.at} s` : ''}${sh.on ? ` on ${sh.on}` : ''} · ${sh.name ?? sh.key ?? sh.cam ?? (sh.cctv ? `cctv ${sh.cctv}` : '')}`, cls: 'sub shot' + (this.pick?.film && this.pick.kind === 'shot' && this.pick.bi === bi && this.pick.si === k ? ' here' : ''), click: () => this.pickShot(bi, k) })),
        ]),
      });
    }
    this.keys = sections.map((s) => s.key);
    let shown = 0, all = 0;
    this.tree.replaceChildren(
      ...sections.map((sec) => {
        const hit = sec.items.filter((it) => matchesWords(it.text, words));
        all += sec.items.length;
        shown += hit.length;
        const isShut = !words.length && this.shut.has(sec.key);
        const li = el('li', { class: `sec${isShut ? ' shut' : ''}` });
        const twist = el('button', { type: 'button', class: 'twist', title: isShut ? 'Open' : 'Fold', 'aria-expanded': String(!isShut) }, '▾');
        twist.addEventListener('click', () => {
          this.shut.has(sec.key) ? this.shut.delete(sec.key) : this.shut.add(sec.key);
          store.set('shut', [...this.shut]);
          this.render();
        });
        const ol = el('ol');
        for (const it of hit) ol.append(this.entry(it, words));
        if (!sec.items.length && sec.empty) ol.append(el('li', { class: 'none' }, sec.empty));
        li.append(el('div', { class: 'head' }, twist, el('span', { class: 'h' }, sec.title), el('span', { class: 'n' }, String(hit.length))), ol);
        return li;
      }),
    );
    this.count.textContent = words.length ? `${shown} of ${all}` : `${all} entries`;
    this.renderForm();
  }
  entry(it, words) {
    const a = el('a', { href: '#', class: it.cls ?? '', html: markWords(it.text, words), title: it.text });
    a.addEventListener('click', (e) => {
      e.preventDefault();
      it.click?.();
    });
    const li = el('li', { 'data-id': it.id }, a);
    for (const [label, title, fn] of it.tools ?? []) li.append(el('button', { type: 'button', class: 'tool', title, onclick: fn }, label));
    if (it.drag) {
      li.draggable = true;
      li.addEventListener('dragstart', (e) => {
        this.dragging = it.drag;
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', it.id);
      });
      li.addEventListener('dragover', (e) => {
        if (this.dragging?.list === it.drag.list) (e.preventDefault(), li.classList.add('over'));
      });
      li.addEventListener('dragleave', () => li.classList.remove('over'));
      li.addEventListener('drop', (e) => {
        e.preventDefault();
        li.classList.remove('over');
        const d = this.dragging;
        this.dragging = null;
        if (d?.list === it.drag.list && d.i !== it.drag.i) this.reorder(d.list, d.i, it.drag.i);
      });
    }
    return li;
  }
  /** An entry dragged onto another of its list. */
  reorder(list, i, j) {
    const [kind, k] = list.split(':');
    const film = this.ed.ctx.scene?.film;
    this.change(() => {
      if (kind === 'clips') reorderClips(this.cine.movie().sequences[+k], i, j);
      else if (kind === 'beats') reorder(this.script().beats, i, j);
      else if (kind === 'cues') reorder(this.script().beats[+k].cues, i, j);
      else if (kind === 'fbeats') reorder(film.beats, i, j);
      else if (kind === 'fcues') reorder(film.beats[+k].cues, i, j);
      this.pick = null;
    });
  }

  // ---------------------------------------------------------------- picks: the playhead, the camera

  pickBeat(bi, film, t = null) {
    this.pick = { kind: 'beat', bi, film };
    if (film) this.playFilm(this.ed.ctx.scene.film.beats[bi].id, 0);
    else if (t != null) this.cine.toggleMovie(true), this.cine.setPlayhead(t + 1e-3);
    this.render();
  }
  pickCue(bi, ci, film, t = null) {
    this.pick = { kind: 'cue', bi, ci, film };
    if (!film && t != null) this.cine.toggleMovie(true), this.cine.setPlayhead(t), this.cine.renderTrack?.();
    this.render();
  }
  /** A film's shot picked: its form; the film played from it. */
  pickShot(bi, si) {
    this.pick = { kind: 'shot', bi, si, film: true };
    const B = this.ed.ctx.scene?.film?.beats?.[bi], sh = B?.shots?.[si];
    if (sh) this.playFilm(B.id, typeof sh.at === 'number' ? sh.at + 0.5 : 0);
    this.render();
  }
  /** The view's camera: where it stands and a point it looks at (8 m on), in the world's frame. */
  viewPose() {
    const v = this.ed.ctx.view ?? globalThis.fire?.view;
    const cam = v?.camera;
    if (!cam) return null;
    const p = cam.position.clone(), d = cam.getWorldDirection(p.clone()).multiplyScalar(8);
    const q = v.root ? v.root.worldToLocal(p.clone()) : p.clone();
    const t = v.root ? v.root.worldToLocal(p.clone().add(d)) : p.clone().add(d);
    return { pos: [q.x, q.y, q.z], look: [t.x, t.y, t.z] };
  }
  /** A film of places (the intro, the office raid) played from a beat, that far into it. */
  playFilm(beat, at = 0) {
    const F = globalThis.fire;
    if (!F?.playIntro) return;
    if (!F.intro) F.playIntro();
    F.intro?.jump?.(beat, at);
  }
  selectCamera(c) {
    const ed = this.ed;
    const i = ed.selectNode?.(c.node);
    if (i != null && i >= 0) ed.select(i, true);
    this.render();
  }
  drawPath(c) {
    this.selectCamera(c);
    if (c.node.params.move !== 'path') {
      this.ed.snapshot();
      c.node.params.move = 'path';
      this.ed.rebuild?.();
    }
    this.cine.setPathTool(true);
  }

  // ---------------------------------------------------------------- adding

  addBeat() {
    this.change(() => {
      const had = !!this.cine.seq().script;
      const sc = this.script(true);
      if (had) sc.beats.push(newBeat({ id: `beat${sc.beats.length + 1}`, title: `Beat ${sc.beats.length + 1}`, dur: 10 }));
      this.pick = { kind: 'beat', bi: sc.beats.length - 1 };
    });
  }
  /** A cue at the playhead (into the beat there; past the last: that beat made longer). */
  addCue() {
    this.change(() => {
      const sc = this.script(true);
      const { starts, total } = beatTimes(sc);
      const t = this.cine.playhead;
      if (t >= total) sc.beats.at(-1).dur = r2(t - starts.at(-1) + 2);
      const T = beatTimes(sc).starts;
      let bi = 0;
      while (bi + 1 < T.length && t >= T[bi + 1]) bi++;
      const B = sc.beats[bi];
      const cue = newCue({ at: r2(t - T[bi]), do: [newAction('caption')] });
      B.cues.push(cue);
      sortCues(B);
      this.pick = { kind: 'cue', bi, ci: B.cues.indexOf(cue) };
    });
  }
  /** ＋ Shot from view: a camera where the view is, its one key there, a clip of it at the playhead. */
  shotFromView() {
    const cine = this.cine, ed = this.ed, C = ed.ctx;
    const { p, t } = cine.viewPose();
    const d = [t[0] - p[0], t[1] - p[1], t[2] - p[2]];
    const L = Math.hypot(...d) || 1;
    const name = nextCameraName(cine.cameras().map((c) => c.name));
    const o = {
      type: 'camera',
      params: { ...defaultParams('camera'), name },
      x: r2(p[0]),
      z: r2(p[2]),
      y: r2(p[1] - (C.sim?.world?.h ?? 0)),
      rotation: Math.round(((Math.atan2(d[0], d[2]) * 180) / Math.PI + 360) % 360),
      tiltX: Math.round((Math.asin(-d[1] / L) * 180) / Math.PI),
      aimDist: r2(Math.max(1, L)),
      ignite: false,
    };
    ed.snapshot();
    C.scene.objects.push(o);
    ed.selectNode(o);
    ed.rebuild();
    const at = cine.playhead;
    // its key (the view as it is) at the start of its move; the clip at the playhead
    const cam = cine.cameras().find((c) => c.node === o);
    if (cam) {
      cine.t = 0;
      cine.setKeyHere();
    }
    cine.selClip = addClip(cine.seq(), name, at, 4, { snap: false });
    cine.toggleMovie(true);
    cine.setPlayhead(at + 1e-3);
    this.render();
    return o;
  }

  // ---------------------------------------------------------------- the form of the pick

  renderForm() {
    const f = this.form;
    const P = this.pick;
    const film = P?.film ? this.ed.ctx.scene?.film : null;
    const sc = P?.film ? film : this.script();
    const B = sc?.beats?.[P?.bi];
    if (!P || !B) {
      const S = this.cine.seq();
      f.replaceChildren(el('h4', {}, `🎞 ${S.name}`), this.lookField('Look of the sequence', S.look, (v) => this.change(() => (v ? (S.look = v) : delete S.look))), el('p', { class: 'muted' }, 'Pick a beat or a cue for its form.'));
      return;
    }
    const text = (label, val, set, attrs = {}) => {
      const inp = el('input', { type: attrs.type ?? 'text', value: val ?? '', ...attrs });
      inp.addEventListener('change', () => this.change(() => set(attrs.type === 'number' ? +inp.value : inp.value)));
      return el('label', {}, label, inp);
    };
    if (P.kind === 'shot') return this.shotForm(f, B, P, text);
    if (P.kind === 'beat') {
      f.replaceChildren(
        el('h4', {}, `🎬 Beat ${P.bi + 1}`),
        text('Title ', B.title, (v) => (B.title = v)),
        text('Id ', B.id, (v) => (B.id = v)),
        text('Length (s) ', B.dur, (v) => (B.dur = Math.max(0.1, v)), { type: 'number', step: 0.1, min: 0.1 }),
        text('Fade in (s) ', B.fadeIn ?? 0, (v) => (B.fadeIn = v), { type: 'number', step: 0.1, min: 0 }),
        text('Fade out (s) ', B.fadeOut ?? 0, (v) => (B.fadeOut = v), { type: 'number', step: 0.1, min: 0 }),
        this.lookField('Look ', B.look, (v) => this.change(() => (v ? (B.look = v) : delete B.look))),
        B.enter && !Array.isArray(B.enter) ? el('p', { class: 'muted' }, `Its setup: ⚙ ${B.enter.hook} (the film’s code)`) : null,
        film ? el('div', { class: 'row' }, el('button', { type: 'button', title: 'A shot of this beat where the view is, looking where it looks, at the film’s moment in it (0 s if it is not playing)', onclick: () => this.addShot(P.bi) }, '＋ Shot from view')) : null,
        el('div', { class: 'row' }, el('button', { type: 'button', class: 'x', onclick: async () => (await askConfirm(`Delete the beat “${B.title ?? B.id}” and its cues?`, { ok: 'Delete', danger: true })) && this.change(() => (sc.beats.splice(P.bi, 1), (this.pick = null))) }, '🗑 Delete beat')),
      );
      return;
    }
    const cue = B.cues[P.ci];
    if (!cue) return void f.replaceChildren();
    // its condition
    const at = cue.at;
    const kind = typeof at === 'number' ? 'time' : Object.keys(CONDITIONS).find((k) => at && k in at) ?? (at?.all || at?.any || at?.not ? 'hook' : 'time');
    const kSel = el('select', {}, ...Object.entries(CONDITIONS).map(([k, label]) => el('option', { value: k, selected: k === kind }, label)));
    kSel.addEventListener('change', () => this.change(() => (cue.at = { time: typeof at === 'number' ? at : 0, after: { after: 'mark', wait: 1 }, event: { event: 'explosion' }, flag: { flag: 'flag', is: true }, arrived: { arrived: '' }, hook: { hook: '' } }[kSel.value]), kSel.value === 'time' && (cue.at = typeof at === 'number' ? at : 0)));
    const condFields = [];
    if (kind === 'time') condFields.push(text('at (s into its beat) ', typeof at === 'number' ? at : at?.time ?? 0, (v) => ((cue.at = Math.max(0, v)), sortCues(B)), { type: 'number', step: 0.1, min: 0 }));
    else if (kind === 'after') condFields.push(text('mark ', at.after, (v) => (at.after = v)), text('+ s ', at.wait ?? 0, (v) => (at.wait = v), { type: 'number', step: 0.1 }));
    else if (kind === 'event') condFields.push(text('event ', at.event, (v) => (at.event = v), { list: 'filmEvents', title: 'A type of the world’s events (the Story’s: enemyDown, explosion, doorOpen, boarded…)' }), text('match (field=value, …) ', Object.entries(at.match ?? {}).map(([k, v]) => `${k}=${v}`).join(', '), (v) => (at.match = Object.fromEntries(v.split(',').map((q) => q.split('=').map((x) => x.trim())).filter((q) => q[0]))), {}), text('count ', at.count ?? 1, (v) => (at.count = Math.max(1, v)), { type: 'number', step: 1, min: 1 }));
    else if (kind === 'flag') condFields.push(text('flag ', at.flag, (v) => (at.flag = v)));
    else if (kind === 'arrived') condFields.push(text('who ', at.arrived, (v) => (at.arrived = v)));
    else condFields.push(el('span', { class: 'muted' }, at?.hook ? `⚙ ${at.hook}` : condText(at)));
    // its actions
    const acts = (cue.do ??= []);
    const rows = acts.map((a, k) => this.actionRow(a, k, acts));
    const addSel = el('select', {}, el('option', { value: '' }, '＋ Action…'), ...ACTION_KINDS.map((k) => el('option', { value: k }, ACTIONS[k].label)));
    addSel.addEventListener('change', () => addSel.value && this.change(() => acts.push(newAction(addSel.value))));
    f.replaceChildren(
      el('h4', {}, `◆ Cue ${P.ci + 1} of ${B.title ?? B.id}`),
      el('div', { class: 'row' }, el('label', {}, 'When ', kSel), ...condFields),
      el('div', { class: 'acts' }, ...rows),
      el('div', { class: 'row' }, addSel, el('button', { type: 'button', class: 'x', onclick: () => this.change(() => (B.cues.splice(P.ci, 1), (this.pick = null))) }, '🗑 Delete cue')),
      el('datalist', { id: 'filmEvents' }, ...['enemyDown', 'explosion', 'doorOpen', 'boarded', 'crash', 'glass', 'breach', 'objectSpawned', 'placeReached', 'said', 'lightning'].map((v) => el('option', { value: v }))),
    );
  }
  /** A new shot of a film's beat bi where the view is, at the film's moment in that beat. */
  addShot(bi) {
    const B = this.ed.ctx.scene?.film?.beats?.[bi];
    const V = this.viewPose();
    if (!B || !V) return;
    const I = globalThis.fire?.intro;
    const at = I?.beat?.id === B.id ? r2(I.bt ?? 0) : 0;
    let si = 0;
    this.change(() => (si = B.shots.indexOf(newFilmShot(B, at, V.pos, V.look))));
    this.pickShot(bi, si);
  }
  /** A film's shot's form: its time or mark, key, name, camera, where it stands, what it looks at, its lens. */
  shotForm(f, B, P, text) {
    const sh = B.shots?.[P.si];
    if (!sh) return void f.replaceChildren();
    const pt = (label, key) => {
      const v = sh[key];
      if (v && !Array.isArray(v)) return el('label', {}, label, el('span', { class: 'muted', title: 'Worked out by the film’s code each frame (📷 From view: a point of its own)' }, v.hook ? `⚙ ${v.hook}` : typeof v === 'string' ? v : JSON.stringify(v)));
      const inp = el('input', { type: 'text', value: Array.isArray(v) ? ptsText(v) : '', placeholder: 'x, y, z (or a name)' });
      inp.addEventListener('change', () => this.change(() => (sh[key] = /[\d-]/.test(inp.value.trim()[0] ?? '') ? parsePts(inp.value, false) : inp.value.trim() || undefined)));
      return el('label', {}, label, inp);
    };
    const lens = (sh.lens ??= {});
    const fromView = () => {
      const V = this.viewPose();
      if (V) this.change(() => setShotFromView(sh, V.pos, V.look));
    };
    f.replaceChildren(
      el('h4', {}, `🎥 Shot ${P.si + 1} of ${B.title ?? B.id}`),
      el('div', { class: 'row' }, typeof sh.at === 'number' || !sh.on ? text('at (s into its beat) ', sh.at ?? 0, (v) => ((sh.at = Math.max(0, v)), sortShots(B), (this.pick.si = B.shots.indexOf(sh))), { type: 'number', step: 0.1, min: 0 }) : null, text('cut on (a mark) ', sh.on ?? '', (v) => (v ? (sh.on = v) : delete sh.on)), sh.on ? text('off (s after it) ', sh.off ?? 0, (v) => (sh.off = v), { type: 'number', step: 0.1 }) : null),
      el('div', { class: 'row' }, text('key ', sh.key ?? '', (v) => (v ? (sh.key = v) : delete sh.key)), text('name ', sh.name ?? '', (v) => (v ? (sh.name = v) : delete sh.name), { class: 'wide' })),
      el('div', { class: 'row' }, text('camera ', sh.cam ?? 'static', (v) => (sh.cam = v || 'static'), { list: 'filmCams', title: 'static, follow, track, orbit, handheld, cctv…' }), text('look lag (s) ', sh.lookLag ?? 0, (v) => (v ? (sh.lookLag = v) : delete sh.lookLag), { type: 'number', step: 0.05, min: 0 })),
      el('div', { class: 'row' }, pt('stands at ', 'pos'), pt('looks at ', 'look')),
      el('div', { class: 'row' }, text('focal (mm) ', lens.focal ?? 35, (v) => (lens.focal = Math.max(8, v)), { type: 'number', step: 1, min: 8 }), text('f-stop ', lens.fstop ?? 2.8, (v) => (lens.fstop = Math.max(0.7, v)), { type: 'number', step: 0.1, min: 0.7 })),
      el(
        'div',
        { class: 'row' },
        el('button', { type: 'button', title: 'Where the view is, looking where it looks', onclick: fromView }, '📷 From view'),
        el('button', { type: 'button', title: 'Play the film from this shot', onclick: () => this.playFilm(B.id, typeof sh.at === 'number' ? sh.at + 0.5 : 0) }, '▶ Play from it'),
        el('button', { type: 'button', class: 'x', onclick: async () => (await askConfirm(`Delete the shot “${sh.name ?? sh.key ?? P.si + 1}”?`, { ok: 'Delete', danger: true })) && this.change(() => (B.shots.splice(P.si, 1), (this.pick = null))) }, '🗑 Delete shot'),
      ),
      el('datalist', { id: 'filmCams' }, ...['static', 'follow', 'track', 'orbit', 'handheld', 'cctv'].map((v) => el('option', { value: v }))),
    );
  }
  /** One action's row: its kind, its fields. */
  actionRow(a, k, list) {
    const kSel = el('select', {}, ...ACTION_KINDS.map((n) => el('option', { value: n, selected: n === a.act }, ACTIONS[n].label)));
    kSel.addEventListener('change', () => this.change(() => (list[k] = newAction(kSel.value))));
    const fields = [];
    if (a.act === 'hook') fields.push(el('span', { class: 'muted' }, `⚙ ${a.name}`));
    else
      for (const name of ACTIONS[a.act]?.fields ?? []) {
        if (name === 'do' || name === 'until') continue;
        const v = a[name];
        const many = name === 'to';
        const isPt = name === 'to' || name === 'at' || name === 'face';
        const num = typeof v === 'number' || ['speed', 'delay', 'rounds', 'dur', 'volume', 'hour', 'power', 'rot', 'rain', 'windSpeed', 'fog', 'clouds', 'lightning', 'seat', 'after', 'amount', 'for'].includes(name);
        const inp = el('input', { type: num ? 'number' : 'text', step: num ? 'any' : null, value: isPt && Array.isArray(v) ? ptsText(v) : v ?? '', placeholder: isPt ? (many ? 'x, y, z; x, y, z' : 'x, y, z or a name') : name, class: name === 'text' ? 'wide' : '' });
        inp.addEventListener('change', () =>
          this.change(() => {
            if (num) a[name] = inp.value === '' ? undefined : +inp.value;
            else if (isPt) a[name] = /[\d-]/.test(inp.value[0] ?? '') ? parsePts(inp.value, many) : inp.value;
            else if (name === 'is') a[name] = inp.value !== 'false';
            else a[name] = inp.value === '' && name === 'text' ? null : inp.value;
          }),
        );
        fields.push(el('label', {}, `${name} `, inp));
      }
    const mv = (d) => () => this.change(() => reorder(list, k, k + d));
    return el('div', { class: 'act' }, kSel, ...fields, el('button', { type: 'button', title: 'Earlier', onclick: mv(-1) }, '↑'), el('button', { type: 'button', title: 'Later', onclick: mv(1) }, '↓'), el('button', { type: 'button', class: 'x', title: 'Delete', onclick: () => this.change(() => list.splice(k, 1)) }, '✕'));
  }
  /** A look dropdown: none (the camera's own), the camera's grades and film stocks, the photographic looks, drawn styles, techniques and lens effects (cinema/filmStyles.js). */
  lookField(label, cur, set) {
    const name = lookName(cur);
    const sel = el('select', { title: 'Its look over the camera’s own: a grade or film stock, an old film, VHS, a drawn style (manga, anime, comic, watercolour…), a technique (slow motion, freeze frame, split screen, rack focus…) or a lens effect (flare)' }, el('option', { value: '' }, '(the camera’s own)'), ...LOOK_MENU.map(([g, names]) => el('optgroup', { label: g }, ...names.map((n) => el('option', { value: n, selected: n === name }, n)))), name && !LOOK_NAMES.includes(name) ? el('option', { value: name, selected: true }, name) : null);
    sel.addEventListener('change', () => set(chooseLook(cur, sel.value)));
    if (!label) return el('label', {}, label, sel);
    // (a title card and a subtitle over the picture while it shows: the look's title, subtitle)
    const L = cur && typeof cur === 'object' ? cur : null;
    const text = (k, ph) => {
      const inp = el('input', { type: 'text', value: L?.[k] ?? '', placeholder: ph, title: `The look's ${k}: words over the picture` });
      inp.addEventListener('change', () => {
        const o = { ...(typeof cur === 'string' ? chooseLook(null, cur) : L ?? {}) };
        if (inp.value) o[k] = inp.value;
        else delete o[k];
        set(Object.keys(o).length ? o : null);
      });
      return inp;
    };
    return el('span', { class: 'lookField' }, el('label', {}, label, sel), text('title', 'Title'), text('subtitle', 'Subtitle'));
  }
}

/** A film's beat's shots in the order of their times (those cut on a mark kept in their places among them). */
export function sortShots(B) {
  const S = B.shots ?? [];
  const timed = S.filter((q) => typeof q.at === 'number').sort((a, b) => a.at - b.at);
  let k = 0;
  B.shots = S.map((q) => (typeof q.at === 'number' ? timed[k++] : q));
  return B.shots;
}
/** A film's shot standing at pos and looking at look (the view's): points of its own, no longer the code's. */
export function setShotFromView(sh, pos, look) {
  sh.pos = pos.map(r2);
  sh.look = look.map(r2);
  sh.cam = sh.cam && sh.cam !== 'cctv' ? sh.cam : 'static';
  return sh;
}
/** A new static shot of beat B at s into it, from the view: put among its shots by its time. */
export function newFilmShot(B, at, pos, look) {
  const n = (B.shots ??= []).length + 1;
  const sh = setShotFromView({ at: r2(at), key: `shot${n}`, cam: 'static', name: `shot ${n}`, lens: { focal: 35, fstop: 2.8 } }, pos, look);
  B.shots.push(sh);
  sortShots(B);
  return sh;
}
/** A sequence's clips in a new order: one after the other from where the first began, their lengths kept. */
export function reorderClips(seq, i, j) {
  const cl = seq.clips.slice().sort((a, b) => a.start - b.start);
  const t0 = cl[0]?.start ?? 0;
  reorder(cl, i, j);
  let t = t0;
  for (const c of cl) {
    c.start = r2(t);
    t += c.dur;
  }
  seq.clips = cl;
  sortClips(seq);
  return seq;
}
export { cueList };
