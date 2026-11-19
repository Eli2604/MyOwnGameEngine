import { ACTIONS, QUALITY, WORLD_SURFACES, WATER_REFLECTIONS, keyName, padName, rebind, rebindPad, resetControls, save, defaults } from './settings.js';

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
 * Settings apply at once and are kept (ui/settings.js). host: { walk, input, getSettings,
 * apply(settings), scenes: [[key, name]], scene(), chooseScene(key), leave(), devPanel(on) }.
 */
export class GameMenu {
  constructor(host) {
    this.host = host;
    this.isOpen = false;
    this.tab = 'play';
    this.el = document.createElement('div');
    this.el.id = 'gameMenu';
    this.el.hidden = true;
    this.el.innerHTML = `<div class="gm-panel" role="dialog" aria-label="Game menu">
      <nav class="gm-tabs"></nav><section class="gm-body"></section></div>`;
    document.body.appendChild(this.el);
    // the ☰ in the corner (in Play, walking)
    this.menuBtn = document.createElement('button');
    this.menuBtn.id = 'gameMenuButton';
    this.menuBtn.title = 'Game menu (Esc)';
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
    for (const [k, label] of [['play', 'Play'], ['graphics', 'Graphics'], ['sound', 'Sound'], ['controls', 'Controls']]) {
      const b = document.createElement('button');
      b.textContent = label;
      b.dataset.tab = k;
      b.addEventListener('click', () => {
        this.tab = k;
        this.render();
      });
      nav.appendChild(b);
    }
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
    this.h(body, this.kind === 'start' ? 'Ready' : 'Paused');
    if (H.walk?.active) this.button(body, this.kind === 'start' ? '▶ Start' : '▶ Resume', () => this.resume(), 'gm-main');
    else {
      this.button(body, '▶ Walk in', () => {
        this.close();
        H.startWalk?.();
      }, 'gm-main');
      this.button(body, 'Back to the view', () => this.close());
    }
    if (H.scenes?.length) {
      const sel = document.createElement('select');
      for (const [k, name] of H.scenes) sel.add(new Option(name, k, false, k === H.scene?.()));
      sel.addEventListener('change', () => H.chooseScene(sel.value));
      this.row(body, 'Scene', sel);
    }
    for (const [k, label] of [['graphics', 'Graphics…'], ['sound', 'Sound…'], ['controls', 'Controls…']])
      this.button(body, label, () => {
        this.tab = k;
        this.render();
        this.focusStep(0);
      });
    if (H.devPanel) {
      const i = document.createElement('input');
      i.type = 'checkbox';
      i.checked = !!H.devPanelOn?.();
      i.addEventListener('change', () => H.devPanel(i.checked));
      this.row(body, "The editor's panel (all the scene's settings)", i);
    }
    if (H.leave && H.walk?.active) this.button(body, 'Leave the walk (back to the overview)', () => {
      this.close();
      H.leave();
    });
    const tip = document.createElement('p');
    tip.className = 'gm-tip';
    tip.textContent = 'Esc or the gamepad’s Start opens this menu. Your settings are kept in this browser.';
    body.appendChild(tip);
  }

  render_graphics(body) {
    const G = this.s.graphics;
    this.h(body, 'Graphics');
    this.select(body, 'Quality', G, 'quality', QUALITY.map((q) => [q, { auto: 'Auto (steps down when slow)', ultra: 'Ultra (4K shadows, all effects)', high: 'High (AO, bloom, SMAA)', medium: 'Medium (¾ resolution, no AO)', low: 'Low (½ resolution, no shadows)', lowest: 'Lowest (no post-processing)' }[q]]));
    this.select(body, 'World surface', G, 'worldSurface', WORLD_SURFACES.map((q) => [q, { smooth: 'Smooth (meshed, textured)', cubes: 'Cubes (the voxels as they are)' }[q]]));
    this.slider(body, 'Render scale', G, 'renderScale', 0.35, 2, 0.05, (v) => `${Math.round(v * 100)} %`);
    this.check(body, 'Shadows', G, 'shadows');
    this.slider(body, 'Detail (how far things keep their detail)', G, 'detail', 0.25, 3, 0.05, (v) => `×${(+v).toFixed(2)}`);
    this.slider(body, 'Grass (fine blades close by; 0 off)', G, 'grass', 0, 1.5, 0.05, (v) => (v > 0 ? `×${(+v).toFixed(2)}` : 'off'));
    this.slider(body, 'Field of view', G, 'fov', 50, 110, 1, (v) => `${v}°`);
    this.slider(body, 'View distance', G, 'viewDistance', 150, 3000, 50, (v) => `${v} m`);
    this.select(body, 'Water reflections', G, 'waterReflections', WATER_REFLECTIONS.map((q) => [q, { off: 'Off (the sky’s colour, nothing seen through)', sky: 'Sky only (the bed seen bent through the water)', planar: 'Planar (the scene mirrored, ½ resolution)' }[q]]));
  }

  render_sound(body) {
    const S = this.s.sound;
    this.h(body, 'Sound');
    const pct = (v) => `${Math.round(v * 100)} %`;
    this.slider(body, 'Master volume', S, 'master', 0, 1, 0.01, pct);
    this.slider(body, 'Effects (impacts, shots, steps, voices)', S, 'effects', 0, 1.5, 0.01, pct);
    this.slider(body, 'Ambience (wind, rain, fire, leaves)', S, 'ambience', 0, 1.5, 0.01, pct);
  }

  render_controls(body) {
    const C = this.s.controls;
    this.h(body, 'Controls');
    this.slider(body, 'Look sensitivity', C, 'sensitivity', 0.2, 4, 0.05, (v) => `×${(+v).toFixed(2)}`);
    this.check(body, 'Invert looking up and down', C, 'invertY');
    this.slider(body, 'Gamepad look speed', C, 'padLook', 0.2, 4, 0.05, (v) => `×${(+v).toFixed(2)}`);
    const pad = this.host.input?.pad?.();
    const note = document.createElement('p');
    note.className = 'gm-tip';
    note.textContent = pad ? `Gamepad: ${pad.id}` : 'No gamepad (connect one and press a button).';
    body.appendChild(note);
    const tbl = document.createElement('table');
    tbl.className = 'gm-binds';
    tbl.innerHTML = '<thead><tr><th>Action</th><th>Key</th><th>Key 2</th><th>Gamepad</th></tr></thead>';
    const tb = document.createElement('tbody');
    let group = '';
    for (const a of ACTIONS) {
      if (a.group !== group) {
        group = a.group;
        const g = tb.insertRow();
        g.className = 'gm-group';
        g.insertCell().colSpan = 4;
        g.cells[0].textContent = group;
      }
      const r = tb.insertRow();
      r.insertCell().textContent = a.label;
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
    this.button(body, 'Back to the default keys and buttons', () => {
      resetControls(this.s);
      this.changed();
      this.render();
    });
  }

  /** Click a key's button, then press the new key (or a mouse button on it); Esc keeps the old one. */
  capture(b, id, slot) {
    const I = this.host.input;
    if (!I) return;
    b.textContent = 'press a key…';
    b.classList.add('wait');
    // (the click that started it is not the answer)
    setTimeout(() => {
      I.captureNext((code) => {
        if (code !== 'Escape' || id === 'menu') {
          const sw = rebind(this.s, id, code, slot);
          this.changed();
          this.flash = sw ? `${keyName(code)} was on “${ACTIONS.find((a) => a.id === sw).label}”: swapped` : '';
        }
        this.render();
        if (this.flash) this.toast(this.flash);
      });
    }, 0);
  }

  capturePad(b, id) {
    const I = this.host.input;
    if (!I) return;
    b.textContent = 'press a button…';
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
