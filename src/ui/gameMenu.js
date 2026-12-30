import { LOOK_MENU } from '../cinema/filmLook.js';
import { SWITCH_RULES } from '../render/gpuChoice.js';
import { ACTIONS, QUALITY, WORLD_SURFACES, WATER_REFLECTIONS, TONES, MOTION_MATCHING, BODY_IK, RENDERERS, PALETTES, LANGUAGES, VIEWS, keyName, padName, rebind, rebindPad, resetControls, save, defaults } from './settings.js';
import { t, LANGS, actionLabel, groupLabel } from './i18n.js';
import { SLOTS, slotLabel, gameTime } from './saveStore.js';

/**
 * The game menu (PLAN3 Q): in Play the editor's panel is not shown; this overlay is the game's
 * own. Esc (the pointer let go), a gamepad's Start, or the ☰ button open it; it pauses the walk.
 *  - Play: start / resume, the scene, leave the walk, the editor's panel (for those who want it);
 *  - Graphics: quality (auto: stepped down when frames are slow; render/quality.js), the world's
 *    surface (smooth or cubes), render scale, shadows, detail,
 *    the grass's fine blades, field of view, view distance;
 *  - Sound: master, effects, ambience;
 *  - Controls: look sensitivity, invert, the gamepad's look speed; every action's two keys (or
 *    mouse buttons) and its gamepad button, each rebindable (click it, press the new one; a key
 *    another action had is swapped), back to the defaults.
 *  - Saves (PLAN3 phase BU): the save slots (quick, auto, eight of the menu's), each with its scene,
 *    place, time played and size: save here, load, delete (ui/saveStore.js; main.js saves);
 *  - Access: the language (ui/i18n.js), subtitles and their size, a colour-blind safe palette,
 *    the interface's size, less shake and flashing;
 *  - Scenes: the scene list (Quit to the scene list).
 * Every word through ui/i18n.js t(). Settings apply at once and are kept (ui/settings.js). host:
 * { walk, input, getSettings, apply(settings), scenes: [[key, name]], scene(), chooseScene(key),
 * leave(), devPanel(on), saves: { list(), save(slot), load(slot), remove(slot), canSave() } }.
 */
export class GameMenu {
  constructor(host) {
    this.host = host;
    this.isOpen = false;
    this.tab = 'play';
    this.el = document.createElement('div');
    this.el.id = 'gameMenu';
    this.el.hidden = true;
    this.el.innerHTML = `<div class="gm-panel" role="dialog" aria-label="${t('menu.title')}">
      <nav class="gm-tabs"></nav><section class="gm-body"></section></div>`;
    document.body.appendChild(this.el);
    // the ☰ in the corner (in Play, walking)
    this.menuBtn = document.createElement('button');
    this.menuBtn.id = 'gameMenuButton';
    this.menuBtn.title = `${t('menu.title')} (Esc)`;
    this.menuBtn.textContent = '☰';
    this.menuBtn.addEventListener('click', () => this.open('pause'));
    document.body.appendChild(this.menuBtn);
    this.el.addEventListener('mousedown', (e) => {
      this.viaPad = false; // (the mouse: resuming locks the pointer again)
      if (e.target === this.el) this.resume();
    });
    window.addEventListener('keydown', (e) => {
      if (!this.isOpen || this.host.input?.capture) return;
      if (e.code === 'Escape') {
        e.preventDefault();
        this.back();
      }
    });
    this.renderTabs();
  }

  get s() {
    return this.host.getSettings();
  }

  open(kind = 'pause') {
    this.kind = kind;
    this.isOpen = true;
    this.el.hidden = false;
    document.body.classList.add('gm-open');
    if (this.host.walk) this.host.walk.menuOpen = true;
    this.host.input?.releaseAll();
    this.tab = 'play';
    this.render();
    this.focusStep(0);
    // (the pointer free to use the menu)
    if (document.pointerLockElement) document.exitPointerLock();
  }

  close() {
    this.isOpen = false;
    this.el.hidden = true;
    document.body.classList.remove('gm-open');
    if (this.host.walk) this.host.walk.menuOpen = false;
  }

  /** Back to the game: the pointer locked again (a click), or the gamepad played on. */
  resume({ pad = this.viaPad } = {}) {
    if (this.host.input) this.host.input.capture = this.host.input.capturePad = null;
    this.close();
    const w = this.host.walk;
    if (!w?.active) return;
    if (pad) w.padEngaged = true;
    else w.resume();
  }

  back() {
    if (this.tab !== 'play') {
      this.tab = 'play';
      this.render();
      this.focusStep(0);
    } else this.resume();
  }

  /** The settings changed: kept, and applied. */
  changed() {
    save(this.s);
    this.host.apply(this.s);
  }

  renderTabs() {
    const nav = this.el.querySelector('.gm-tabs');
    nav.innerHTML = '';
    for (const k of ['play', 'saves', 'graphics', 'sound', 'controls', 'access', 'scenes']) {
      const b = document.createElement('button');
      b.textContent = t('tab.' + k);
      b.dataset.tab = k;
      b.addEventListener('click', () => {
        this.tab = k;
        this.render();
      });
      nav.appendChild(b);
    }
  }

  /** The language changed: every word again. */
  relabel() {
    this.el.querySelector('.gm-panel').setAttribute('aria-label', t('menu.title'));
    this.menuBtn.title = `${t('menu.title')} (Esc)`;
    this.renderTabs();
    if (this.isOpen) this.render();
  }

  /** Open at a tab (the saves, the scene list). */
  openAt(tab, kind = 'pause') {
    this.open(kind);
    this.go(tab);
  }

  render() {
    for (const b of this.el.querySelectorAll('.gm-tabs button')) b.classList.toggle('on', b.dataset.tab === this.tab);
    const body = this.el.querySelector('.gm-body');
    body.innerHTML = '';
    this[`render_${this.tab}`](body);
  }

  // ---------------- the rows ----------------
  h(body, text) {
    const e = document.createElement('h3');
    e.textContent = text;
    body.appendChild(e);
  }
  button(body, label, fn, cls = '') {
    const b = document.createElement('button');
    b.className = 'gm-btn ' + cls;
    b.textContent = label;
    b.addEventListener('click', fn);
    body.appendChild(b);
    return b;
  }
  row(body, label, control) {
    const r = document.createElement('label');
    r.className = 'gm-row';
    const t = document.createElement('span');
    t.textContent = label;
    r.append(t, control);
    body.appendChild(r);
    return r;
  }
  slider(body, label, obj, key, min, max, step, fmt = (v) => v) {
    const wrap = document.createElement('span');
    wrap.className = 'gm-slider';
    const i = document.createElement('input');
    Object.assign(i, { type: 'range', min, max, step, value: obj[key] });
    const out = document.createElement('output');
    out.textContent = fmt(obj[key]);
    i.addEventListener('input', () => {
      obj[key] = +i.value;
      out.textContent = fmt(obj[key]);
      this.changed();
    });
    wrap.append(i, out);
    return this.row(body, label, wrap);
  }
  check(body, label, obj, key) {
    const i = document.createElement('input');
    i.type = 'checkbox';
    i.checked = !!obj[key];
    i.addEventListener('change', () => {
      obj[key] = i.checked;
      this.changed();
    });
    return this.row(body, label, i);
  }
  select(body, label, obj, key, options) {
    const sel = document.createElement('select');
    for (const [v, t] of options) sel.add(new Option(t, v, false, v === obj[key]));
    sel.addEventListener('change', () => {
      obj[key] = sel.value;
      this.changed();
    });
    return this.row(body, label, sel);
  }

  // ---------------- the tabs ----------------
  render_play(body) {
    const H = this.host;
    this.h(body, this.kind === 'start' ? t('menu.ready') : t('menu.paused'));
    if (H.walk?.active) this.button(body, this.kind === 'start' ? t('menu.start') : t('menu.resume'), () => this.resume(), 'gm-main');
    else {
      this.button(body, t('menu.walkIn'), () => {
        this.close();
        H.startWalk?.();
      }, 'gm-main');
      this.button(body, t('menu.backToView'), () => this.close());
    }
    if (H.saves) {
      this.button(body, t('menu.save'), () => this.go('saves'));
      this.button(body, t('menu.load'), () => this.go('saves'));
    }
    if (H.scenes?.length) {
      const sel = document.createElement('select');
      for (const [k, name] of H.scenes) sel.add(new Option(name, k, false, k === H.scene?.()));
      sel.addEventListener('change', () => H.chooseScene(sel.value));
      this.row(body, t('menu.scene'), sel);
    }
    for (const k of ['graphics', 'sound', 'controls', 'access']) this.button(body, t('menu.' + k), () => this.go(k));
    if (H.devPanel) {
      const i = document.createElement('input');
      i.type = 'checkbox';
      i.checked = !!H.devPanelOn?.();
      i.addEventListener('change', () => H.devPanel(i.checked));
      this.row(body, t('menu.devPanel'), i);
    }
    if (H.leave && H.walk?.active) this.button(body, t('menu.leave'), () => {
      this.close();
      H.leave();
    });
    if (H.scenes?.length) this.button(body, t('menu.quit'), () => this.go('scenes'));
    const tip = document.createElement('p');
    tip.className = 'gm-tip';
    tip.textContent = t('menu.tip');
    body.appendChild(tip);
  }

  go(tab) {
    this.tab = tab;
    this.render();
    this.focusStep(0);
  }

  // the saved games
  render_saves(body) {
    const S = this.host.saves;
    this.h(body, t('save.title'));
    if (!S) return;
    const list = document.createElement('div');
    list.className = 'gm-saves';
    body.appendChild(list);
    const kb = (n) => (n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} kB` : `${(n / 1048576).toFixed(1)} MB`);
    const draw = (metas) => {
      if (this.tab !== 'saves') return;
      list.innerHTML = '';
      const by = new Map(metas.map((m) => [m.id, m]));
      for (const id of SLOTS) {
        const m = by.get(id);
        const row = document.createElement('div');
        row.className = 'gm-save' + (m ? '' : ' empty');
        const info = document.createElement('div');
        info.className = 'gm-save-info';
        const name = document.createElement('b');
        name.textContent = slotLabel(id, t);
        const d = document.createElement('small');
        d.textContent = m ? `${new Date(m.savedAt).toLocaleString()} · ${t('save.info', { scene: m.sceneName ?? m.scenario ?? '?', place: m.placeName ?? '—', time: gameTime(m.time), size: kb(m.size ?? 0) })}` : t('save.empty');
        info.append(name, d);
        row.appendChild(info);
        const act = document.createElement('span');
        act.className = 'gm-save-act';
        const btn = (label, fn, cls = '') => {
          const b = document.createElement('button');
          b.className = 'gm-btn gm-small ' + cls;
          b.textContent = label;
          b.addEventListener('click', fn);
          act.appendChild(b);
          return b;
        };
        if (id !== 'auto' && S.canSave()) btn(t('save.saveHere'), () => this.saveTo(id));
        if (m) {
          btn(t('save.load'), () => this.loadFrom(id), 'gm-main');
          btn(t('save.delete'), async () => {
            await S.remove(id);
            draw(await S.list());
          });
        }
        row.appendChild(act);
        list.appendChild(row);
      }
      if (!S.canSave()) {
        const p = document.createElement('p');
        p.className = 'gm-tip';
        p.textContent = t('save.cannot');
        list.appendChild(p);
      }
    };
    draw([]);
    S.list().then(draw, () => draw([]));
  }

  async saveTo(id) {
    this.toast(t('save.saving'));
    try {
      await this.host.saves.save(id);
      this.toast(t('save.saved', { slot: slotLabel(id, t) }));
    } catch (e) {
      this.toast(t('save.failed', { why: e?.message ?? e }));
    }
    if (this.isOpen && this.tab === 'saves') this.render();
  }

  async loadFrom(id) {
    try {
      this.close();
      await this.host.saves.load(id);
    } catch (e) {
      this.openAt('saves');
      this.toast(t('save.loadFailed', { why: e?.message ?? e }));
    }
  }

  // the scene list (Quit to the scene list)
  render_scenes(body) {
    const H = this.host;
    this.h(body, t('scenes.title'));
    const grid = document.createElement('div');
    grid.className = 'gm-scenes';
    for (const [k, name] of H.scenes ?? []) {
      const b = document.createElement('button');
      b.className = 'gm-btn gm-scene' + (k === H.scene?.() ? ' on' : '');
      b.textContent = name;
      b.addEventListener('click', () => H.chooseScene(k));
      grid.appendChild(b);
    }
    body.appendChild(grid);
  }

  // language and accessibility
  render_access(body) {
    const A = this.s.access;
    this.h(body, t('tab.access'));
    this.select(body, t('a.lang'), A, 'lang', LANGUAGES.map((l) => [l, LANGS[l]]));
    this.check(body, t('a.subtitles'), A, 'subtitles');
    this.slider(body, t('a.subSize'), A, 'subSize', 0.75, 2, 0.05, (v) => `${Math.round(v * 100)} %`);
    this.select(body, t('a.palette'), A, 'palette', PALETTES.map((p) => [p, t('a.palette.' + p)]));
    this.slider(body, t('a.uiScale'), A, 'uiScale', 0.75, 1.75, 0.05, (v) => `${Math.round(v * 100)} %`);
    this.check(body, t('a.reduceMotion'), A, 'reduceMotion');
    // (the palette's colours: what the game uses for good, warning, bad, its accent, the two sides)
    const sw = document.createElement('div');
    sw.className = 'gm-swatches';
    for (const c of ['good', 'warn', 'bad', 'accent', 'blue', 'red']) {
      const i = document.createElement('i');
      i.className = 'sw-' + c;
      i.title = c;
      sw.appendChild(i);
    }
    body.appendChild(sw);
  }

  render_graphics(body) {
    const G = this.s.graphics;
    this.h(body, t('tab.graphics'));
    this.select(body, t('g.quality'), G, 'quality', QUALITY.map((q) => [q, { auto: 'Auto (steps down when slow)', ultra: 'Ultra (4K shadows, all effects)', high: 'High (AO, bloom, SMAA)', medium: 'Medium (¾ resolution, no AO)', low: 'Low (½ resolution, no shadows)', lowest: 'Lowest (no post-processing)' }[q]]));
    this.select(body, t('g.surface'), G, 'worldSurface', WORLD_SURFACES.map((q) => [q, { smooth: 'Smooth (meshed, textured)', cubes: 'Cubes (the voxels as they are)' }[q]]));
    this.slider(body, t('g.renderScale'), G, 'renderScale', 0.35, 2, 0.05, (v) => `${Math.round(v * 100)} %`);
    this.check(body, t('g.shadows'), G, 'shadows');
    this.slider(body, t('g.detail'), G, 'detail', 0.25, 3, 0.05, (v) => `×${(+v).toFixed(2)}`);
    this.slider(body, t('g.grass'), G, 'grass', 0, 1.5, 0.05, (v) => (v > 0 ? `×${(+v).toFixed(2)}` : 'off'));
    this.slider(body, t('g.fov'), G, 'fov', 50, 110, 1, (v) => `${v}°`);
    this.slider(body, t('g.viewDistance'), G, 'viewDistance', 150, 3000, 50, (v) => `${v} m`);
    this.select(body, t('g.water'), G, 'waterReflections', WATER_REFLECTIONS.map((q) => [q, { off: 'Off (the sky’s colour, nothing seen through)', sky: 'Sky only (the bed seen bent through the water)', planar: 'Planar (the scene mirrored, ½ resolution)' }[q]]));
    // the tone curve (render/toneCurve.js, FEAT-371): auto (ACES) or AgX or PBR Neutral, its exposure matched at mid-grey;
    // a film look's own and ?tone= in the link come first
    this.select(body, t('g.tone'), G, 'tone', TONES.map((q) => [q, { auto: 'Auto (ACES filmic)', aces: 'ACES filmic', agx: 'AgX (hues kept in the highlights)', neutral: 'PBR Neutral (colours as made, soft roll-off)' }[q] ?? q]));
    // the volumetric fog (render/froxelFog.js, AAA-24): the tier's (medium and up) unless turned off here
    this.check(body, t('g.vfog'), G, 'volumetricFog');
    // the renderer (render/gpuPath.js, FEAT-332; WP-GPUSWITCH): Auto, WebGPU or WebGL2 (gpuSwitch.json), taken at the next
    // load; ?gpu= in the link overrides for one visit. Under it: what this page draws with now (host.gpu: the view's record)
    this.select(body, t('g.renderer'), G, 'renderer', RENDERERS.map((q) => [q, SWITCH_RULES.labels[q] ?? q]));
    const g = this.host.gpu?.();
    if (g) {
      const now = document.createElement('p');
      now.className = 'gm-tip';
      now.dataset.gpuNow = g.path;
      const why = g.from === 'url' ? ` · ${t('g.rendererUrl')}` : g.want !== 'webgl' && g.path !== 'webgpu' ? ` · ${g.reason}` : g.want === 'auto' ? ' · Auto' : '';
      now.textContent = `${t('g.rendererNow')}: ${g.label || g.path}${why}`;
      body.appendChild(now);
    }
    // a film look over your view and the lens's effects (cinema/director.js renderPlay; the techniques of a film are left out)
    this.select(body, t('g.look'), G, 'look', [['', 'None'], ...LOOK_MENU.filter(([g]) => g !== 'Technique').flatMap(([g, names]) => names.map((n) => [n, `${g}: ${n}`]))]);
    this.check(body, t('g.flare'), G, 'flare');
    this.check(body, t('g.motionBlur'), G, 'motionBlur');
    this.check(body, t('g.dof'), G, 'dof');
    // how people move close by (operator/motionMatch.js, FEAT-340): matched to where they go, their feet held where they are down
    this.select(body, t('g.motionMatching'), G, 'motionMatching', MOTION_MATCHING.map((q) => [q, { auto: 'Auto (matched on high and ultra; feet held from medium)', on: 'On (matched, feet held)', off: 'Off (the clips as they are)' }[q]]));
    // feet on uneven ground, hands on what they touch (operator/groundIK.js, operator/handReach.js; AAA-23): a person's, a beast's
    this.select(body, t('g.bodyIK'), G, 'bodyIK', BODY_IK.map((q) => [q, { auto: 'Auto (near people and animals on medium and up)', on: 'On (at every quality)', off: 'Off (the clips as they are)' }[q]]));
  }

  render_sound(body) {
    const S = this.s.sound;
    this.h(body, t('tab.sound'));
    const pct = (v) => `${Math.round(v * 100)} %`;
    this.slider(body, t('s.master'), S, 'master', 0, 1, 0.01, pct);
    this.slider(body, t('s.effects'), S, 'effects', 0, 1.5, 0.01, pct);
    this.slider(body, t('s.ambience'), S, 'ambience', 0, 1.5, 0.01, pct);
  }

  render_controls(body) {
    const C = this.s.controls;
    this.h(body, t('tab.controls'));
    this.slider(body, t('c.sensitivity'), C, 'sensitivity', 0.2, 4, 0.05, (v) => `×${(+v).toFixed(2)}`);
    this.check(body, t('c.invertY'), C, 'invertY');
    // first or third person (player/view/viewMode.js): the same weapon handling, gear and use either way
    this.s.game ??= { view: 'first' };
    this.select(body, t('c.view'), this.s.game, 'view', VIEWS.map((v) => [v, { first: 'First person', third: 'Third person' }[v]]));
    this.slider(body, t('c.padLook'), C, 'padLook', 0.2, 4, 0.05, (v) => `×${(+v).toFixed(2)}`);
    this.check(body, t('c.padDrive'), C, 'padDrive');
    this.slider(body, t('c.deadzone'), C, 'deadzone', 0.05, 0.4, 0.01, (v) => `${Math.round(v * 100)} %`);
    const pad = this.host.input?.pad?.();
    const note = document.createElement('p');
    note.className = 'gm-tip';
    note.textContent = pad ? t('c.pad', { id: pad.id }) : t('c.noPad');
    body.appendChild(note);
    const tbl = document.createElement('table');
    tbl.className = 'gm-binds';
    tbl.innerHTML = `<thead><tr><th>${t('c.action')}</th><th>${t('c.key')}</th><th>${t('c.key2')}</th><th>${t('c.gamepad')}</th></tr></thead>`;
    const tb = document.createElement('tbody');
    let group = '';
    for (const a of ACTIONS) {
      if (a.group !== group) {
        group = a.group;
        const g = tb.insertRow();
        g.className = 'gm-group';
        g.insertCell().colSpan = 4;
        g.cells[0].textContent = groupLabel(group);
      }
      const r = tb.insertRow();
      r.insertCell().textContent = actionLabel(a);
      for (const slot of [0, 1]) {
        const b = document.createElement('button');
        b.className = 'gm-key gm-capture';
        b.textContent = keyName(C.keys[a.id]?.[slot]);
        b.addEventListener('click', () => this.capture(b, a.id, slot));
        r.insertCell().appendChild(b);
      }
      const pb = document.createElement('button');
      pb.className = 'gm-key';
      pb.textContent = padName(C.pad[a.id]);
      pb.addEventListener('click', () => this.capturePad(pb, a.id));
      r.insertCell().appendChild(pb);
    }
    tbl.appendChild(tb);
    body.appendChild(tbl);
    this.button(body, t('c.reset'), () => {
      resetControls(this.s);
      this.changed();
      this.render();
    });
  }

  /** Click a key's button, then press the new key (or a mouse button on it); Esc keeps the old one. */
  capture(b, id, slot) {
    const I = this.host.input;
    if (!I) return;
    b.textContent = t('c.pressKey');
    b.classList.add('wait');
    // (the click that started it is not the answer)
    setTimeout(() => {
      I.captureNext((code) => {
        if (code !== 'Escape' || id === 'menu') {
          const sw = rebind(this.s, id, code, slot);
          this.changed();
          this.flash = sw ? t('c.swapped', { key: keyName(code), action: actionLabel(ACTIONS.find((a) => a.id === sw)) }) : '';
        }
        this.render();
        if (this.flash) this.toast(this.flash);
      });
    }, 0);
  }

  capturePad(b, id) {
    const I = this.host.input;
    if (!I) return;
    b.textContent = t('c.pressButton');
    b.classList.add('wait');
    I.capturePad = (btn) => {
      rebindPad(this.s, id, btn);
      this.changed();
      this.render();
    };
  }

  toast(text) {
    const t = document.createElement('div');
    t.className = 'gm-toast';
    t.textContent = text;
    this.el.querySelector('.gm-panel').appendChild(t);
    setTimeout(() => t.remove(), 2500);
  }

  // ---------------- moving through it with a gamepad ----------------
  focusables() {
    return [...this.el.querySelectorAll('.gm-tabs button, .gm-body button, .gm-body input, .gm-body select')];
  }
  focusStep(d) {
    const F = this.focusables();
    if (!F.length) return;
    const i = F.indexOf(document.activeElement);
    const j = i < 0 ? (d < 0 ? F.length - 1 : F.findIndex((e) => e.classList.contains('gm-main')) >= 0 ? F.findIndex((e) => e.classList.contains('gm-main')) : 0) : (i + d + F.length) % F.length;
    F[j].focus();
    F[j].scrollIntoView?.({ block: 'nearest' });
  }
  /** Left / right on a slider or a list. */
  adjust(d) {
    const e = document.activeElement;
    if (e?.type === 'range') {
      e.value = +e.value + d * +e.step;
      e.dispatchEvent(new Event('input'));
    } else if (e?.tagName === 'SELECT') {
      e.selectedIndex = Math.max(0, Math.min(e.options.length - 1, e.selectedIndex + d));
      e.dispatchEvent(new Event('change'));
    } else if (e?.closest?.('.gm-tabs')) {
      const T = [...this.el.querySelectorAll('.gm-tabs button')];
      const j = (T.indexOf(e) + d + T.length) % T.length;
      T[j].click();
      this.el.querySelectorAll('.gm-tabs button')[j].focus();
    }
  }
  press() {
    const e = document.activeElement;
    if (!e || !this.el.contains(e)) return this.focusStep(0);
    if (e.type === 'checkbox') {
      e.checked = !e.checked;
      e.dispatchEvent(new Event('change'));
    } else e.click?.();
  }
}

export { defaults };
