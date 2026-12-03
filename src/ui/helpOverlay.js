/**
 * Help over the page (PLAN3 DN): help.html in a frame over the showcase, the editor and Play, opened
 * on a topic (help.html#<topic>) by F1 (ui/settings.js `help`, rebindable), the editor's ? Help, the
 * showcase's Help and every card's "How to ▸". The page under it stays as it was (the showcase's
 * warmed scene, the editor's world); Esc, F1 or ✕ closes it.
 *
 * The help page in the frame (?embed=1, src/ui/help.js) sends its links here (postMessage):
 *   { type: 'help:close' }            Esc, F1, ✕
 *   { type: 'help:link', href }       a link of the help: a scene (./?…) is opened by this page
 *                                     (opts.onScene: the showcase's host, the editor's openPage),
 *                                     the showcase's card (showcase.html#id) scrolled to when this
 *                                     is the showcase, anything else in a tab of its own.
 *
 * createHelpOverlay({ win, doc, onScene, base }) for a test; the pages make one each.
 */

/** The help topic for each of the editor's modes (help.html ids; test/help.test.js keeps them there). */
export const HELP_FOR_MODE = {
  play: 'editor-play',
  edit: 'editor-edit',
  terrain: 'editor-terrain',
  camp: 'editor-play',
  rig: 'editor-rig',
  groups: 'editor-groups',
  objects: 'editor-objects',
  story: 'editor-story',
};

/** The topic F1 opens in the editor: walking, the controls; else the mode's (the Movie's when its panel is up). */
export function helpTopicFor({ mode, walking = false, movie = false } = {}) {
  if (walking) return 'controls-move';
  if (movie && (mode === 'edit' || mode === 'play')) return 'editor-movie';
  return HELP_FOR_MODE[mode] ?? 'start';
}

/** A link of the help that the game opens: ./?… or ./index.html?… */
export const isSceneLink = (href) => /^\.?\/?(index\.html)?\?/.test(href ?? '') && !/^\.?\/?(showcase|help)\.html/.test(href ?? '');

export function createHelpOverlay(o = {}) {
  const win = o.win ?? globalThis.window;
  const doc = o.doc ?? win.document;
  const base = o.base ?? './help.html';
  const ov = { frame: null, box: null, topic: null, isOpen: false };

  function build() {
    if (ov.box) return;
    const box = doc.createElement('div');
    box.id = 'helpOverlay';
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-label', 'Help');
    // (its look: inline, so every page that opens it needs no stylesheet of its own)
    box.style.cssText = 'position:fixed;inset:0;z-index:2147483000;background:rgba(0,0,0,0.45);display:none;padding:min(3vh,24px) min(3vw,32px);box-sizing:border-box';
    const f = doc.createElement('iframe');
    f.title = 'Help';
    f.style.cssText = 'width:100%;height:100%;border:0;border-radius:10px;background:#f4f2ee;box-shadow:0 10px 40px rgba(0,0,0,0.45)';
    box.appendChild(f);
    // (a click on the dimmed margin closes it)
    box.addEventListener('click', (e) => {
      if (e.target === box) close();
    });
    doc.body.appendChild(box);
    ov.box = box;
    ov.frame = f;
  }

  /** Open on a topic (or the start); open already: to that topic. */
  function open(topic = 'start') {
    build();
    ov.topic = topic || 'start';
    const url = `${base}?embed=1#${encodeURIComponent(ov.topic)}`;
    if (!ov.frame.src) ov.frame.src = url;
    else {
      try {
        ov.frame.contentWindow.location.hash = ov.topic;
      } catch {
        ov.frame.src = url;
      }
    }
    ov.box.style.display = 'block';
    ov.isOpen = true;
    // (out of the walk's pointer lock, the keys to the help)
    try {
      doc.exitPointerLock?.();
    } catch {}
    ov.frame.focus?.();
    try {
      ov.frame.contentWindow?.focus?.();
    } catch {}
    o.onOpen?.(ov.topic);
    return ov.topic;
  }

  function close() {
    if (!ov.isOpen) return;
    ov.box.style.display = 'none';
    ov.isOpen = false;
    try {
      win.focus?.();
    } catch {}
    o.onClose?.();
  }

  const toggle = (topic) => (ov.isOpen ? (close(), null) : open(topic));

  /** A link the help sent: a scene, the showcase's card, or a page of its own. */
  function follow(href) {
    close();
    if (isSceneLink(href)) {
      if (o.onScene) return o.onScene(href.slice(href.indexOf('?')));
      win.location.href = href;
      return;
    }
    const m = /^\.?\/?showcase\.html(#.*)?$/.exec(href);
    if (m && /showcase\.html$/.test(win.location.pathname ?? '')) {
      if (m[1]) win.location.hash = m[1];
      return;
    }
    win.open?.(href, '_blank');
  }

  win.addEventListener('message', (e) => {
    if (ov.frame && e.source && e.source !== ov.frame.contentWindow) return;
    const d = e.data;
    if (!d || typeof d !== 'object') return;
    if (d.type === 'help:close') close();
    else if (d.type === 'help:link' && typeof d.href === 'string') follow(d.href);
  });
  // Esc on the page under it (the frame not focused) closes it too
  win.addEventListener(
    'keydown',
    (e) => {
      if (ov.isOpen && e.key === 'Escape') {
        e.preventDefault();
        e.stopImmediatePropagation?.();
        close();
      }
    },
    true,
  );

  ov.open = open;
  ov.close = close;
  ov.toggle = toggle;
  ov.follow = follow;
  return ov;
}

/**
 * In a page of links (the showcase): a click on a link to the help (./help.html#topic) opens it over the
 * page instead (a new tab with Ctrl, Shift or the middle button, as any link).
 */
export function interceptHelpLinks(doc, ov) {
  doc.addEventListener('click', (e) => {
    if (e.defaultPrevented || e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
    const a = e.target?.closest?.('a[href]');
    const href = a?.getAttribute('href') ?? '';
    const m = /^\.?\/?help\.html(?:#(.*))?$/.exec(href);
    if (!m) return;
    e.preventDefault();
    ov.open(m[1] ? decodeURIComponent(m[1]) : 'start');
  });
}
