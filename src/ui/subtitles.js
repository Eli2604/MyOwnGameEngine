/**
 * Subtitles (PLAN3 phase BU; settings access.subtitles, access.subSize): what is said in the
 * world - a talk's lines (the dialogue box's, and your replies), the radio, the shouts - as a
 * line at the bottom of the screen, its speaker first, for a few seconds (longer for a longer
 * line); at most three at once, the newest last. The world's events are read as the story reads
 * them (those new since the last frame).
 */
import { cursor, eventsOf } from '../sim/events.js';

/** A world event as a subtitle { who, text }, or null (not speech). */
export function subtitleOf(e) {
  if (!e || typeof e !== 'object') return null;
  const split = (s, who0) => {
    s = String(s ?? '').trim();
    if (!s || s === 'enemy' || s === 'agent') return null;
    const m = /^([^:"]{1,40}):\s*(.+)$/.exec(s);
    const text = (m ? m[2] : s).replace(/^"(.*)"$/, '$1');
    return { who: m ? m[1] : who0, text };
  };
  switch (e.type) {
    case 'radio':
    case 'flightRadio':
      return split(e.name, e.unit ? `${e.unit} (radio)` : 'Radio');
    case 'shout':
      return split(e.name, 'Shout');
    case 'said':
      return e.text ? { who: 'You', text: e.text } : null;
    case 'line':
    case 'talkLine':
      return e.text ? { who: e.name ?? '', text: e.text } : null;
  }
  return null;
}

/** How long a line stays: 2.5 s, and a little more for each word past six. */
export const holdFor = (text) => Math.min(8, 2.5 + Math.max(0, String(text).split(/\s+/).length - 6) * 0.3);

export class Subtitles {
  constructor() {
    this.el = document.createElement('div');
    this.el.id = 'subtitles';
    this.el.setAttribute('aria-live', 'polite');
    document.body.appendChild(this.el);
    this.lines = [];
    this.on = true;
    this.world = null;
  }

  /** A line now. */
  show(who, text) {
    if (!this.on || !text) return;
    const last = this.lines[this.lines.length - 1];
    if (last && last.who === who && last.text === text) {
      last.left = holdFor(text);
      return;
    }
    this.lines.push({ who, text, left: holdFor(text) });
    if (this.lines.length > 3) this.lines.shift();
    this.draw();
  }

  /** Every frame: the world's new events, the lines' time. */
  update(dt, world) {
    // (a new world: its events from now; a list cleared or trimmed: the cursor carries on, sim/events.js)
    if (world !== this.world) (this.world = world), cursor(this, 'subtitles', { from: 'now' }).reset(eventsOf(world));
    for (const e of cursor(this, 'subtitles', { from: 'now' }).read(world)) {
      const s = subtitleOf(e);
      if (s) this.show(s.who, s.text);
    }
    if (!this.lines.length) return;
    let gone = false;
    for (const l of this.lines) if ((l.left -= dt) <= 0) gone = true;
    if (gone) {
      this.lines = this.lines.filter((l) => l.left > 0);
      this.draw();
    }
  }

  draw() {
    this.el.textContent = '';
    for (const l of this.lines) {
      const d = document.createElement('div');
      d.className = 'sub-line';
      if (l.who) {
        const b = document.createElement('b');
        b.textContent = `${l.who}: `;
        d.appendChild(b);
      }
      const s = document.createElement('span');
      s.textContent = l.text;
      d.appendChild(s);
      this.el.appendChild(d);
    }
  }
}
