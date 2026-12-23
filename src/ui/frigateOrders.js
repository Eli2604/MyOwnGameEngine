/**
 * The frigate's orders (src/ai/crews/crew.js Crew.order): a small panel at the bottom left while the
 * camera is near her. \ opens it; then a number key gives the order (or click it):
 *   1 set all sail   2 furl all   3 brace to the wind   4 let go the anchor   5 weigh
 *   6 / 7 beat to quarters, port / starboard   8 / 9 fire a broadside, port / starboard
 *   0 secure the guns   - the scene's routine on or off
 *   = the sailing master's turn round the bay (src/vehicles/water/frigateWorld.js sailDemo: his orders
 *     through the crew, src/ai/commanders/sailingMaster.js crewHands); again: home now (warped to her berth)
 *   the captain's (src/ai/commanders/battle.js captainOrder, at her enemy: F.captain.enemy()):
 *   B board him   R ram him   F flee from him   X abandon ship
 * Under them: what the crew is about (their tasks, the guns' drill) and the last orders.
 */
export const ORDERS = [
  ['Digit1', '1', 'Set all sail', (c) => c.order('setAll')],
  ['Digit2', '2', 'Furl all sail', (c) => c.order('furlAll')],
  ['Digit3', '3', 'Brace to the wind', (c) => c.order('trim')],
  ['Digit4', '4', 'Let go the anchor', (c) => c.order('letGo', Object.values(c.ship.anchors).find((a) => a.state === 'stowed')?.id ?? 'bower.starboard')],
  ['Digit5', '5', 'Weigh anchor', (c) => c.order('weigh')],
  ['Digit6', '6', 'Beat to quarters: port', (c) => c.order('beatToQuarters', 'port')],
  ['Digit7', '7', 'Beat to quarters: starboard', (c) => c.order('beatToQuarters', 'starboard')],
  ['Digit8', '8', 'Fire a broadside: port', (c) => c.order('fire', 'port')],
  ['Digit9', '9', 'Fire a broadside: starboard', (c) => c.order('fire', 'starboard')],
  ['Digit0', '0', 'Secure the guns', (c) => c.order('secure')],
  ['Minus', '-', 'The routine (anchor, salute, sail) on / off', (c, F) => toggleDemo(c, F)],
  ['Equal', '=', 'Sailing master: a turn round the bay / home', (c, F) => sailingMaster(c, F)],
  ['KeyB', 'B', 'Captain: board the enemy', (c, F) => captainSays(c, F, 'board')],
  ['KeyR', 'R', 'Captain: ram the enemy', (c, F) => captainSays(c, F, 'ram')],
  ['KeyF', 'F', 'Captain: flee from the enemy', (c, F) => captainSays(c, F, 'flee')],
  ['KeyX', 'X', 'Captain: abandon ship', (c, F) => captainSays(c, F, 'abandon')],
];

/** The captain's order (board, ram, flee: at her enemy; abandon): what he says in the crew's log. */
export function captainSays(crew, F, kind) {
  if (!F?.captain) return null;
  const G = F.captain.enemy?.() ?? null;
  if (kind !== 'abandon' && !G) {
    crew.say('the captain: no enemy in sight');
    return null;
  }
  const r = F.captain.order(kind, kind === 'abandon' ? null : G);
  crew.say({ board: 'the captain: run down on him and board', ram: 'the captain: bear down and ram him', flee: 'the captain: crack on, away from him', abandon: 'the captain: abandon ship' }[kind]);
  return r;
}

/** The sailing master's turn round the bay (under way, his orders through the crew); given again while she is out: home to her berth. */
export function sailingMaster(crew, F) {
  if (!F?.startDemo) return null;
  if (F.demo) {
    // (cut short: the rest of his turn dropped, warped home: frigateWorld.js stepDemo's warping)
    if (F.demo.phase !== 'warping') {
      F.demo.phase = 'resting';
      const P = F.demo.pilot;
      if (P) {
        P.hands.furl(Object.keys(F.ship.sails));
        P.hands.brace(0);
      }
      F.ship.steer(null);
      F.ship.tow = null;
      F.demo.t = F.demo.rest ?? 0;
      crew.say('the master: home to her berth');
    }
    return F.demo.pilot;
  }
  const P = F.startDemo();
  crew.say(P ? 'the master has her: a turn round the bay' : `the master: not now (${F.refused ?? 'she cannot get under way'})`);
  return P;
}

export function toggleDemo(crew, F) {
  const T = crew.tasks.find((t) => t.kind === 'demo');
  if (T) {
    T.done = true;
    crew.say('the routine stopped');
  } else F.crewDemo = crew.order('demo', null, F.demoOpts ?? {});
}

/**
 * Which panel shows: only the nearest ship's (two ships within 180 m of the camera drew their
 * panels one over the other at the bottom left). dists: [panel, its ship's distance] pairs.
 */
export function nearestPanel(dists, range = 180) {
  let best = null;
  let bd = range;
  for (const [p, d] of dists) if (d < bd) (bd = d), (best = p);
  return best;
}

const PANELS = new Set();

export class FrigateOrders {
  constructor(F) {
    this.F = F;
    this.dist = 1e9;
    PANELS.add(this);
    this.crew = F.crew;
    this.open = false;
    this.shown = false;
    const el = (this.el = document.createElement('div'));
    el.className = 'frigate-orders';
    Object.assign(el.style, { position: 'fixed', left: '12px', bottom: '12px', zIndex: 30, maxWidth: '300px', font: '12px/1.35 system-ui, sans-serif', color: '#f2ead8', background: 'rgba(20,24,30,0.78)', border: '1px solid rgba(220,200,150,0.35)', borderRadius: '6px', padding: '6px 9px', display: 'none', userSelect: 'none' });
    this.head = document.createElement('div');
    this.head.style.cursor = 'pointer';
    this.head.onclick = () => this.toggle();
    this.list = document.createElement('div');
    this.status = document.createElement('div');
    Object.assign(this.status.style, { marginTop: '4px', opacity: 0.8, whiteSpace: 'pre-line' });
    for (const [, key, label, fn] of ORDERS) {
      const b = document.createElement('div');
      b.textContent = `${key}  ${label}`;
      Object.assign(b.style, { cursor: 'pointer', padding: '1px 0' });
      b.onclick = () => fn(this.crew, this.F);
      this.list.appendChild(b);
    }
    el.append(this.head, this.list, this.status);
    document.body.appendChild(el);
    this.key = (e) => {
      if (!this.shown) return;
      if (e.code === 'Backslash') {
        this.toggle();
        e.preventDefault();
        e.stopPropagation();
        return;
      }
      if (!this.open) return;
      const o = ORDERS.find((q) => q[0] === e.code);
      if (!o || e.repeat) return;
      o[3](this.crew, this.F);
      e.preventDefault();
      e.stopPropagation();
    };
    window.addEventListener('keydown', this.key, true);
    this.t = 0;
    this.render();
  }
  toggle() {
    this.open = !this.open;
    this.render();
  }
  render() {
    this.head.textContent = `⚓ Ship's orders ${this.open ? '▾' : '▸'}  [\\]`;
    this.list.style.display = this.open ? 'block' : 'none';
    this.status.style.display = this.open ? 'block' : 'none';
  }
  /** Each frame: shown when the camera is within 180 m of her (dist: in her frame); the status twice a second. */
  update(dist) {
    this.dist = dist;
    // (the nearest ship's only: her distance against the others' of their last frame)
    const show = nearestPanel([...PANELS].map((p) => [p, p.dist])) === this;
    if (show !== this.shown) {
      this.shown = show;
      this.el.style.display = show ? 'block' : 'none';
    }
    if (!show || !this.open) return;
    const now = performance.now();
    if (now - this.t < 500) return;
    this.t = now;
    const S = this.crew.summary();
    const guns = S.guns.length ? `guns: ${S.guns.length} manned, ${S.guns.filter((g) => / ready$/.test(g)).length} ready` : '';
    const log = this.crew.log.slice(-3).map((l) => `· ${l.text}`).join('\n');
    this.status.textContent = [`${S.men} men, ${S.busy} at work, ${S.aloft} aloft${S.hurt ? `, ${S.hurt} hurt` : ''}`, ...S.tasks.slice(0, 4), guns, log].filter(Boolean).join('\n');
  }
  dispose() {
    PANELS.delete(this);
    window.removeEventListener('keydown', this.key, true);
    this.el.remove();
  }
}
