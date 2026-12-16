/**
 * The showcase (showcase.html) opens its scenes inside one page that stays loaded. Each card's link
 * (./?scenario=…) was a page load of its own: every scene compiled its shader programs again (tens
 * of seconds on D3D), loaded the figures' sculpt and textures again, started its workers again.
 *
 * Now the game (index.html) runs in one frame over the cards (#player), loaded once:
 *  - while you read the cards, with ?warm=1: a small scene of what most scenes share (figures,
 *    terrain, water, sky, foliage: ui/showcaseWarm.js), its programs compiled in the background,
 *    then held still (main.js pausePage);
 *  - a card's link opens its example project in that page (./?project=<id>: public/examples/scenes/<id>/,
 *    the editor's own project load, as File › Open does; main.js openPage): what was compiled for one
 *    scene is there for the next; the showcase and the editor open the same examples (PLAN3 EP);
 *  - the address follows (history.pushState: showcase.html?scenario=…), so Back returns to the
 *    cards (the scene held still behind them) and Forward opens it again; showcase.html?scenario=…
 *    opened directly starts in that scene;
 *  - what cannot open in the page (another page, a mode, the films) and a link opened in a new tab
 *    (Ctrl, Shift, the middle button) go as before, a page of their own; index.html?scenario=…
 *    itself is unchanged.
 *
 * createShowcaseHost({ win, doc, warmDelay }) for a test; it installs itself in a browser.
 * host.timings: [{ search, ms }] the time from a card to its scene settled (main.js openPage).
 */
export function createShowcaseHost(o = {}) {
  const win = o.win ?? globalThis.window;
  const doc = o.doc ?? win.document;
  const now = o.now ?? (() => win.performance?.now?.() ?? Date.now());
  const host = { frame: null, ready: null, timings: [], shown: null, busy: false };
  const body = doc.body;

  /** The game's page in the frame, loaded once (search: its first scene, or the warm-up). */
  function ensureFrame(search = '?warm=1') {
    if (host.frame) return host.ready;
    const f = doc.createElement('iframe');
    f.id = 'player';
    f.title = 'Scene';
    f.setAttribute('allow', 'fullscreen; gamepad; autoplay');
    host.frame = f;
    host.ready = new Promise((resolve) => {
      // (ready once its page has put up window.fire: main.js, after its first scene is loaded)
      const poll = () => {
        const fire = f.contentWindow?.fire;
        if (fire?.openPage) return resolve(fire);
        win.setTimeout(poll, 200);
      };
      f.addEventListener('load', poll);
    });
    f.src = './index.html' + search;
    body.appendChild(f);
    return host.ready;
  }

  const show = (on) => {
    body.classList.toggle('playing', on);
    if (on) host.frame?.focus?.();
  };

  /** Open a link's scene in the frame. push: put it in the address (a card clicked; not Back or Forward). */
  async function open(search, push = true) {
    if (host.busy) return true;
    host.busy = true;
    const t0 = now();
    try {
      const first = !host.frame;
      const fire = await ensureFrame(first ? search : undefined);
      show(true);
      if (push) win.history.pushState({ scene: search }, '', 'showcase.html' + search);
      host.shown = search;
      // (the frame's own first scene: loaded with the page)
      const ok = first ? true : await fire.openPage(search);
      if (!ok) {
        // (a page of its own: as before)
        host.shown = null;
        win.location.href = './index.html' + search;
        return false;
      }
      fire.pausePage?.(false);
      host.timings.push({ search, ms: Math.round(now() - t0) });
      return true;
    } finally {
      host.busy = false;
    }
  }

  /** Back to the cards: the scene held still behind them. */
  function close() {
    show(false);
    host.shown = null;
    holdStill(host.frame?.contentWindow?.fire);
  }
  /** The frame's world held still behind the cards, once what it is loading has settled. */
  function holdStill(fire) {
    if (!fire || host.shown) return;
    if (fire.settling) win.setTimeout(() => holdStill(fire), 250);
    else fire.pausePage?.(true);
  }

  doc.addEventListener('click', (e) => {
    if (e.defaultPrevented || e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
    const a = e.target?.closest?.('a[href]');
    const href = a?.getAttribute('href') ?? '';
    // (the game's links: ./?…; another page's (rig.html, faces.html…) go as before)
    if (!/^\.\/(index\.html)?\?/.test(href)) return;
    e.preventDefault();
    open(href.slice(href.indexOf('?')));
  });
  win.addEventListener('popstate', (e) => {
    const s = e.state?.scene;
    if (s) open(s, false);
    else close();
  });
  host.backBtn = doc.createElement('button');
  host.backBtn.id = 'back';
  host.backBtn.textContent = '◀ Showcase';
  host.backBtn.addEventListener('click', () => win.history.back());
  body.appendChild(host.backBtn);

  // opened as showcase.html?project=… (or ?scenario=…, ?scene=…): straight into it; else the warm-up once the cards are up
  const q = win.location.search ?? '';
  if (/[?&](scenario|scene|project)=/.test(q)) {
    win.history.replaceState({ scene: q }, '', 'showcase.html' + q);
    open(q, false);
  } else {
    win.history.replaceState({}, '', 'showcase.html');
    win.setTimeout(() => {
      if (host.frame) return;
      // (held still once it has settled: its programs all in; not before, the background compile goes on frames)
      ensureFrame('?warm=1').then(holdStill);
    }, o.warmDelay ?? 1500);
  }
  host.open = open;
  host.close = close;
  return host;
}

if (typeof window !== 'undefined' && globalThis.document?.body && !window.__noShowcaseHost) window.showcaseHost = createShowcaseHost();
else if (typeof window !== 'undefined' && !window.__noShowcaseHost) window.addEventListener('DOMContentLoaded', () => (window.showcaseHost = createShowcaseHost()));
