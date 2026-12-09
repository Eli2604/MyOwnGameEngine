import { WHO } from './dialogue.js';
import { voiceSay } from '../audio/radio.js';
import { voiceOf, playerVoice } from '../audio/voice.js';

/**
 * The dialogue box in Play: a band at the bottom of the screen with the speaker's line and your
 * replies as buttons (1–9 choose one, Esc walks away). It takes a talk from story/runner.js open()
 * and shows it until it ends. While it is open the game is held (main.js slows the world, the walk
 * takes no keys: walk.menuOpen) and the gamepad moves through it as through the game menu
 * (ui/input.js: it stands in as input.menu: focusStep, press, back, resume).
 *
 * new DialogueBox({ walk, input, onClose })
 */
export class DialogueBox {
  constructor(host = {}) {
    this.host = host;
    this.isOpen = false;
    this.talk = null;
    this.el = document.createElement('div');
    this.el.className = 'dlg';
    this.el.hidden = true;
    this.el.setAttribute('role', 'dialog');
    this.el.innerHTML = `<div class="dlg-who"></div><div class="dlg-line"></div><div class="dlg-replies"></div>`;
    document.body.append(this.el);
    if (!document.getElementById('dlg-style')) {
      const st = document.createElement('style');
      st.id = 'dlg-style';
      st.textContent = `
.dlg { position: fixed; left: 50%; bottom: 24px; transform: translateX(-50%); width: min(760px, calc(100vw - 32px)); z-index: 55; background: rgba(16, 18, 22, 0.94); border: 1px solid rgba(255, 255, 255, 0.14); border-radius: 12px; padding: 14px 18px; color: #eee; font: 15px/1.45 system-ui, sans-serif; box-shadow: 0 12px 40px rgba(0, 0, 0, 0.5); }
.dlg-who { color: #e8673a; font-weight: 600; font-size: 13px; text-transform: uppercase; letter-spacing: 0.04em; }
.dlg-line { margin: 4px 0 10px; font-size: 16px; }
.dlg-replies { display: flex; flex-direction: column; gap: 4px; }
.dlg-replies button { text-align: left; background: rgba(255, 255, 255, 0.05); border: 1px solid rgba(255, 255, 255, 0.12); border-radius: 8px; color: #eee; font: inherit; padding: 6px 10px; cursor: pointer; }
.dlg-replies button:hover, .dlg-replies button:focus-visible { border-color: #e8673a; outline: none; }
.dlg-replies kbd { display: inline-block; min-width: 1.2em; margin-right: 8px; color: #9aa0a6; font: 12px ui-monospace, monospace; }`;
      document.head.append(st);
    }
    window.addEventListener(
      'keydown',
      (e) => {
        if (!this.isOpen) return;
        // (the walk and the game menu get no keys while he talks)
        e.stopPropagation();
        if (e.code === 'Escape') {
          e.preventDefault();
          return this.back();
        }
        const m = /^(?:Digit|Numpad)([1-9])$/.exec(e.code);
        if (m) {
          e.preventDefault();
          this.el.querySelectorAll('.dlg-replies button')[+m[1] - 1]?.click();
        }
      },
      true,
    );
  }

  /** Show a talk (story/runner.js open()). */
  open(talk) {
    this.talk = talk;
    this.isOpen = true;
    this.el.hidden = false;
    const W = this.host.walk;
    if (W) W.menuOpen = W.talking = true;
    this.host.input?.releaseAll?.();
    if (this.host.input && this.host.input.menu !== this) {
      this.menuBefore = this.host.input.menu;
      this.host.input.menu = this;
    }
    this.viaPad = !!W?.padEngaged && !document.pointerLockElement;
    if (document.pointerLockElement) document.exitPointerLock();
    this.render();
  }

  render() {
    const t = this.talk;
    if (!t || t.state.done) return this.close();
    const L = t.line();
    const name = t.agent?.name ?? (t.conv.with && t.conv.with !== '*' ? t.conv.with : 'Guard');
    this.el.querySelector('.dlg-who').textContent = L?.who === 'you' ? 'You' : L?.who === 'narrator' ? '' : L?.who === 'agent' ? name : WHO[L?.who] ?? name;
    this.el.querySelector('.dlg-line').textContent = L?.text ?? '';
    // (his lips move with his line, his eyes on you while you talk: operator/faceAnim.js, render/enemies.js)
    // (said aloud, his line in his own voice, yours in yours: audio/voice.js; the narrator's not)
    if (L?.text && this.said !== L && (L.who === 'agent' || L.who === 'you')) {
      this.said = L;
      voiceSay(L.text, L.who === 'you' ? playerVoice() : voiceOf(typeof t.agent === 'object' ? t.agent : { name: name }));
    }
    if (t.agent && typeof t.agent === 'object') {
      t.agent.talkingTo = true;
      this.agent = t.agent;
      if (L?.who === 'agent' && L.text && this.spoke !== L) t.agent.speech = { text: L.text };
      this.spoke = L;
    }
    const box = this.el.querySelector('.dlg-replies');
    box.replaceChildren();
    t.replies().forEach((r, i) => {
      const b = document.createElement('button');
      const k = document.createElement('kbd');
      k.textContent = i < 9 ? String(i + 1) : '';
      b.append(k, r.text);
      b.addEventListener('click', () => {
        t.choose(r.id);
        this.render();
      });
      box.append(b);
    });
    if (this.viaPad) this.focusStep(0);
  }

  close() {
    if (!this.isOpen) return;
    this.isOpen = false;
    this.el.hidden = true;
    const W = this.host.walk;
    if (W) W.menuOpen = W.talking = false;
    if (this.host.input && this.host.input.menu === this) this.host.input.menu = this.menuBefore;
    const t = this.talk;
    this.talk = null;
    if (this.agent) this.agent.talkingTo = false;
    this.agent = null;
    if (t && !t.state.done) t.leave();
    // (back to the game: the pointer again, or the pad)
    if (W?.active) this.viaPad ? (W.padEngaged = true) : W.resume?.();
    this.viaPad = false;
    this.host.onClose?.();
  }

  // ---------------- the gamepad (ui/input.js, as the game menu) ----------------
  focusStep(d) {
    const F = [...this.el.querySelectorAll('.dlg-replies button')];
    if (!F.length) return;
    const i = F.indexOf(document.activeElement);
    F[i < 0 ? 0 : (i + d + F.length) % F.length].focus();
  }
  adjust() {}
  press() {
    const e = document.activeElement;
    if (e && this.el.contains(e)) e.click();
    else this.focusStep(0);
  }
  back() {
    this.close();
  }
  resume(o = {}) {
    if (o.pad) this.viaPad = true;
    this.close();
  }
}
