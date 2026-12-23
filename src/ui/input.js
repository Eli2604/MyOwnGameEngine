import { ACTIONS, canonical, keyTable } from './settings.js';
import { pastDeadZone } from './analog.js';

/**
 * The input layer (PLAN3 Q) between the player's keys, mouse and gamepad and the game:
 *  - rebound keys: a key's events are turned into its action's canonical code (ui/settings.js)
 *    before anything else sees them (a capture listener), so the game (player/walk.js, its vehicles)
 *    keeps listening for the codes it knows; a default key moved away is swallowed;
 *  - mouse buttons the same ('Mouse0' / 'Mouse2' may be bound to keys and the other way round);
 *  - the gamepad (the Gamepad API, standard mapping), polled every frame: its buttons and the
 *    left stick press and release the canonical keys of the actions bound to them; the right
 *    stick looks round (as the mouse does); Start opens the game menu. While the menu is open the
 *    d-pad and the stick move between its controls, A presses one, B goes back;
 *  - analogue (settings controls.padDrive): a stick part way holds its actions' keys part way
 *    (walk.keys, ui/analog.js: a slower walk, a little steering); in a vehicle (walk.flight: a
 *    car, a boat, a helicopter, a jet, a bike) the right trigger is the throttle (W) and the left
 *    the brake / reverse (S), each as far as it is pulled.
 */
export class InputLayer {
  constructor({ getSettings, walk, menu }) {
    this.getSettings = getSettings;
    this.walk = walk;
    this.menu = menu;
    this.synthetic = new WeakSet();
    this.padHeld = new Map(); // action → held
    this.padPrev = [];
    this.capture = null; // (the menu waiting for a key to bind: it gets the next one)
    this.refresh();
  }

  refresh() {
    this.table = keyTable(this.getSettings());
  }

  install() {
    const key = (e) => this.onKey(e);
    window.addEventListener('keydown', key, true);
    window.addEventListener('keyup', key, true);
    const mouse = (e) => this.onMouse(e);
    document.addEventListener('mousedown', mouse, true);
    document.addEventListener('mouseup', mouse, true);
  }

  onKey(e) {
    if (this.synthetic.has(e)) return;
    if (this.capture) {
      if (e.type === 'keydown') {
        e.preventDefault();
        e.stopImmediatePropagation();
        const c = this.capture;
        this.capture = null;
        c(e.code);
      }
      return;
    }
    // (only in the game: the editor's keys are its own)
    if (!this.walk?.active || !this.table.has(e.code)) return;
    const canon = this.table.get(e.code);
    if (canon === e.code) return;
    // (typing in a field of the editor: as it is)
    if (e.target?.closest?.('input, textarea, select, [contenteditable]')) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (canon) this.emit(canon, e.type === 'keydown', e.repeat, e);
  }

  onMouse(e) {
    if (this.synthetic.has(e)) return;
    const code = 'Mouse' + e.button;
    if (this.capture && e.type === 'mousedown' && e.target?.closest?.('.gm-capture')) {
      e.preventDefault();
      e.stopImmediatePropagation();
      const c = this.capture;
      this.capture = null;
      c(code);
      return;
    }
    if (!this.walk?.active || !this.walk.engaged || !this.table.has(code)) return;
    const canon = this.table.get(code);
    if (canon === code) return;
    e.stopImmediatePropagation();
    if (canon) this.emit(canon, e.type === 'mousedown', false, e);
  }

  /** Press (or release) a canonical code: a key's events, or a mouse button's. */
  emit(canon, down, repeat = false, from = null) {
    let ev;
    if (canon.startsWith('Mouse')) {
      ev = new MouseEvent(down ? 'mousedown' : 'mouseup', { button: Number(canon.slice(5)), bubbles: true, cancelable: true });
      this.synthetic.add(ev);
      document.dispatchEvent(ev);
      return;
    }
    ev = new KeyboardEvent(down ? 'keydown' : 'keyup', { code: canon, key: from?.key ?? canon, repeat, bubbles: true, cancelable: true, shiftKey: from?.shiftKey, ctrlKey: from?.ctrlKey });
    this.synthetic.add(ev);
    window.dispatchEvent(ev);
  }

  /** Wait for the next key or mouse button (the menu's rebinding): cb(code). */
  captureNext(cb) {
    this.capture = cb;
  }

  /** The gamepad in use (the first connected), or null. */
  pad() {
    const P = typeof navigator !== 'undefined' && navigator.getGamepads ? navigator.getGamepads() : [];
    for (const p of P ?? []) if (p && p.connected) return p;
    return null;
  }

  /** Every frame: the gamepad. */
  poll(dt) {
    const p = this.pad();
    if (!p) return;
    const s = this.getSettings();
    const pressed = p.buttons.map((b) => !!b?.pressed || (b?.value ?? 0) > 0.5);
    const edge = (i) => pressed[i] && !this.padPrev[i];
    const dz = s.controls.deadzone ?? 0.15;
    const ax = (i) => {
      const v = p.axes[i] ?? 0;
      return Math.abs(v) < dz ? 0 : v;
    };
    const analog = this.walk?.keys?.analog;
    analog?.clear();
    // the menu: Start toggles it; open, the pad moves through it
    const menuB = s.controls.pad.menu ?? 9;
    if (edge(menuB)) {
      if (this.menu?.isOpen) this.menu.resume({ pad: true });
      else if (this.walk?.active) {
        this.menu.viaPad = true;
        this.menu?.open('pause');
      }
    } else if (this.menu?.isOpen) {
      if (pressed.some((v, j) => v && !this.padPrev[j])) this.menu.viaPad = true;
      this.padCapture(p, pressed);
      if (!this.capturePad) {
        const dy = ax(1);
        const nav = edge(12) || (dy < -0.6 && !this.navHeld) ? -1 : edge(13) || (dy > 0.6 && !this.navHeld) ? 1 : 0;
        this.navHeld = Math.abs(dy) > 0.6;
        if (nav) this.menu.focusStep(nav);
        if (edge(14)) this.menu.adjust(-1);
        if (edge(15)) this.menu.adjust(1);
        if (edge(0)) this.menu.press();
        if (edge(1)) this.menu.back();
      }
    } else if (this.walk?.active) {
      // in the game: the bound buttons and stick directions press their actions' keys
      let any = false;
      const drive = s.controls.padDrive !== false;
      const vehicle = drive && !!this.walk.flight;
      const trig = (i) => pastDeadZone(p.buttons[i]?.value ?? (pressed[i] ? 1 : 0), 0.05);
      if (vehicle && analog) {
        // (the triggers: throttle and brake, as far as they are pulled)
        const rt = trig(7), lt = trig(6);
        if (rt > 0) analog.set('KeyW', Math.max(analog.get('KeyW') ?? 0, rt));
        if (lt > 0) analog.set('KeyS', Math.max(analog.get('KeyS') ?? 0, lt));
        any ||= rt > 0 || lt > 0;
      }
      for (const a of ACTIONS) {
        const b = s.controls.pad[a.id];
        if (b == null || a.id === 'menu') continue;
        let on;
        if (typeof b === 'number') on = pressed[b] && !(vehicle && (b === 6 || b === 7));
        else {
          const m = /^([LR])([XY])([+-])$/.exec(b);
          if (!m) continue;
          const v = ax((m[1] === 'L' ? 0 : 2) + (m[2] === 'X' ? 0 : 1));
          on = m[3] === '-' ? v < -0.45 : v > 0.45;
          // (how far, for what drives, flies, sails and walks: ui/analog.js)
          const lvl = (m[3] === '-' ? v < 0 : v > 0) ? pastDeadZone(v, dz) : 0;
          const c = canonical(a.id);
          if (drive && analog && c && lvl > 0) analog.set(c, Math.max(analog.get(c) ?? 0, lvl));
        }
        const was = !!this.padHeld.get(a.id);
        if (on !== was) {
          this.padHeld.set(a.id, on);
          const c = canonical(a.id);
          if (c) this.emit(c, on);
        }
        any ||= on;
      }
      // the right stick looks round (as the mouse: player/walk.js, its sensitivity and invert)
      const rx = ax(2), ry = ax(3);
      if (rx || ry) {
        any = true;
        const k = 900 * dt * s.controls.padLook;
        const ev = new MouseEvent('mousemove', { movementX: rx * Math.abs(rx) * k, movementY: ry * Math.abs(ry) * k, bubbles: true });
        this.synthetic.add(ev);
        document.dispatchEvent(ev);
      }
      if (any && this.walk) this.walk.padEngaged = true;
    }
    this.padPrev = pressed;
  }

  /** The menu waiting for a gamepad button (or a stick pushed) to bind. */
  padCapture(p, pressed) {
    if (!this.capturePad) return;
    const i = pressed.findIndex((v, j) => v && !this.padPrev[j]);
    if (i >= 0) {
      const c = this.capturePad;
      this.capturePad = null;
      return c(i);
    }
    for (let k = 0; k < 4; k++) {
      const v = p.axes[k] ?? 0;
      if (Math.abs(v) > 0.8) {
        const c = this.capturePad;
        this.capturePad = null;
        return c(`${k < 2 ? 'L' : 'R'}${k % 2 ? 'Y' : 'X'}${v < 0 ? '-' : '+'}`);
      }
    }
  }

  /** Release everything the pad was holding (the menu opened, the walk left). */
  releaseAll() {
    for (const [id, on] of this.padHeld) if (on) this.emit(canonical(id), false);
    this.padHeld.clear();
    this.walk?.keys?.analog?.clear();
  }
}
