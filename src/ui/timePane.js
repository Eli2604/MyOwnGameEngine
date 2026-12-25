import CLOCK from '../files/rules/clock.json' with { type: 'json' };
import { parseClock } from '../sim/clockControl.js';

/**
 * The time pane (FEAT-301): the scene's clock, its speed (pause, 1×, 10×, 60×, 600×: files/rules/clock.json
 * `speeds`), a jump to a time of day or to the next departure, and the coming departures of the scene's services
 * (flights, trains, buses, ferries); a click on one jumps to just before it and the camera follows its vehicle.
 * In Play and Edit world: its key K (not while walking: the walk's own keys) and its ⏱ button at the foot of the
 * view (a laptop's F-keys want Fn). What it does is the host's (main.js):
 *
 *   const P = new TimePane({ shown(), clock() → { t, label, speed, running }, setSpeed(s), jumpTo(t),
 *     departures() → [{ trip, line, kind, from, to, dep, time, started }], follow(trip), following() → name | null,
 *     unfollow() })
 *   P.toggle(); P.update() (a few times a second)
 */
const ICON = { plane: '✈', helicopter: '🚁', train: '🚆', metro: '🚇', tram: '🚊', bus: '🚌', coach: '🚌', ferry: '⛴', boat: '⛵', ship: '🚢' };
const CSS = `
#timeBtn{position:fixed;left:50%;bottom:10px;transform:translateX(-50%);z-index:30;font:13px system-ui,sans-serif;
 padding:4px 10px;border-radius:14px;border:1px solid #4a5560;background:rgba(18,22,28,.86);color:#e8eef4;cursor:pointer}
#timeBtn.on{border-color:#7ad0ff}
#timePane{position:fixed;left:50%;bottom:44px;transform:translateX(-50%);z-index:30;width:420px;max-width:92vw;
 font:13px system-ui,sans-serif;color:#e8eef4;background:rgba(18,22,28,.92);border:1px solid #4a5560;border-radius:10px;padding:8px 10px}
#timePane header{display:flex;justify-content:space-between;align-items:center;gap:8px}
#timePane .clock{font:600 20px ui-monospace,monospace}
#timePane .row{display:flex;gap:4px;flex-wrap:wrap;margin-top:6px;align-items:center}
#timePane button{font:12px system-ui,sans-serif;padding:3px 8px;border-radius:6px;border:1px solid #4a5560;background:#222a33;color:#e8eef4;cursor:pointer}
#timePane button.on{background:#2f6d94;border-color:#7ad0ff}
#timePane input{width:64px;font:12px ui-monospace,monospace;background:#11161c;color:#e8eef4;border:1px solid #4a5560;border-radius:6px;padding:3px 5px}
#timePane ol{list-style:none;margin:6px 0 0;padding:0;max-height:220px;overflow:auto}
#timePane li{display:flex;gap:6px;padding:3px 4px;border-radius:5px;cursor:pointer;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#timePane li:hover{background:#2a3440}
#timePane li .t{font-family:ui-monospace,monospace;color:#ffb020}
#timePane .muted{color:#8a96a2}`;

export class TimePane {
  constructor(host, parent = globalThis.document?.body) {
    this.host = host;
    this.open = false;
    if (!globalThis.document || !parent) return;
    if (!document.getElementById('timePaneCss')) {
      const st = document.createElement('style');
      st.id = 'timePaneCss';
      st.textContent = CSS;
      document.head.append(st);
    }
    const el = (tag, props = {}, ...kids) => {
      const e = Object.assign(document.createElement(tag), props);
      e.append(...kids);
      return e;
    };
    this.btn = el('button', { id: 'timeBtn', title: 'The time pane: the clock, its speed, the coming departures (K)', onclick: () => this.toggle() }, '⏱ --:--');
    this.clockEl = el('span', { className: 'clock' }, '--:--');
    this.speedEl = el('span', { className: 'muted' });
    this.speedBtns = CLOCK.speeds.map((s) => el('button', { title: s ? `The clock ${s}× real time` : 'The clock stands still', onclick: () => (host.setSpeed(s), this.update()) }, s ? `${s}×` : '⏸'));
    const input = el('input', { placeholder: '08:00', title: 'A time of day (hh:mm)' });
    const go = () => {
      const h = parseClock(input.value);
      if (h == null) return (input.style.borderColor = '#c84');
      input.style.borderColor = '';
      const c = host.clock();
      // (that time of day today, or tomorrow if it has gone by)
      const day = Math.floor(c.t / 86400) * 86400;
      let t = day + h * 3600;
      if (t < c.t - 60) t += 86400;
      host.jumpTo(t);
      this.update();
    };
    input.onkeydown = (e) => (e.stopPropagation(), e.key === 'Enter' && go());
    this.followEl = el('span', { className: 'muted' });
    this.stopBtn = el('button', { onclick: () => (host.unfollow(), this.update()) }, 'Stop following');
    this.list = el('ol');
    this.pane = el(
      'div',
      { id: 'timePane', hidden: true },
      el('header', {}, el('span', {}, this.clockEl, ' ', this.speedEl), el('button', { title: 'Close (K)', onclick: () => this.toggle(false) }, '✕')),
      el('div', { className: 'row' }, ...this.speedBtns),
      el('div', { className: 'row' }, 'Jump to ', input, el('button', { onclick: go }, 'Go'), el('button', { title: 'Just before the next departure, and follow it', onclick: () => this.pick(0) }, '⏭ Next departure')),
      el('div', { className: 'row' }, this.followEl, this.stopBtn),
      el('div', { className: 'row muted' }, 'Coming departures (click: jump to just before it and follow it)'),
      this.list,
    );
    this.btn.hidden = true; // (shown by the first update: the host's frame)
    parent.append(this.btn, this.pane);
  }

  toggle(on = !this.open) {
    this.open = !!on;
    if (this.pane) this.pane.hidden = !this.open;
    this.update();
  }

  /** Jump to the k-th coming departure and follow it. */
  pick(k) {
    const d = this.host.departures()[k];
    if (!d) return;
    this.host.follow(d);
    this.update();
  }

  update() {
    if (!this.btn) return;
    const H = this.host;
    const shown = H.shown();
    this.btn.hidden = !shown;
    if (!shown && this.open) this.pane.hidden = true;
    else if (this.open) this.pane.hidden = false;
    const c = H.clock();
    this.btn.textContent = `⏱ ${c.label}${c.speed ? (c.speed !== 1 ? ` ${fmt(c.speed)}×` : '') : ' ⏸'}`;
    this.btn.classList.toggle('on', this.open);
    if (!this.open || !shown) return;
    this.clockEl.textContent = c.label;
    this.speedEl.textContent = c.running ? (c.speed ? `${fmt(c.speed)}× real time` : 'paused') : 'the clock stands (fixed)';
    this.speedBtns.forEach((b, k) => b.classList.toggle('on', c.running && Math.abs(CLOCK.speeds[k] - c.speed) < 1e-6 * Math.max(1, c.speed)));
    const f = H.following();
    this.followEl.textContent = f ? `Following ${f}` : '';
    this.stopBtn.hidden = !f;
    const D = H.departures();
    this.list.replaceChildren(
      ...(D.length
        ? D.map((d, k) => {
            const li = document.createElement('li');
            li.title = `${d.line}: ${d.from} → ${d.to} at ${d.time}`;
            li.innerHTML = `<span class="t">${d.time}</span><span>${ICON[d.kind] ?? '•'}</span>`;
            li.append(`${d.line} · ${d.from} → ${d.to}${d.started ? ' (boarding)' : ''}`);
            li.onclick = () => this.pick(k);
            return li;
          })
        : [Object.assign(document.createElement('li'), { className: 'muted', textContent: 'No services in this scene (or none to come today and tomorrow)' })]),
    );
  }
}

const fmt = (s) => (s >= 10 ? Math.round(s) : +s.toFixed(2));
