/**
 * The help page (help.html, PLAN3 DN): its topics in a tree with a search (ui/navPane.js, the
 * showcase's pane), one topic shown at a time (help.html#<topic>), the controls tables built from the
 * key bindings (ui/helpControls.js).
 *
 * Opened over another page (?embed=1: ui/helpOverlay.js puts it in a frame), Esc, F1 (or the key help
 * is bound to) and ✕ Close close it, and its links go to the page under it: a scene opens there, the
 * showcase's card is scrolled to (postMessage { type: 'help:close' | 'help:link', href }).
 */
import { createNavPane } from './navPane.js';
import { fillControls } from './helpControls.js';
import { load } from './settings.js';

const embed = /[?&]embed=1/.test(location.search) && window.parent !== window;
document.body.classList.toggle('embed', embed);

createNavPane({
  store: 'help',
  block: 'topics',
  item: 'topic',
  single: true,
  label: 'Help contents',
  placeholder: 'Search the help…  ( / )',
  noun: ['page', 'pages'],
  links: [{ href: './showcase.html', text: '◀ The showcase', id: 'toShowcase' }],
});
fillControls(document, load());
// (the keys changed in the game's menu in another tab: the tables follow)
addEventListener('storage', (e) => {
  if (e.key === 'fireSim.settings') fillControls(document, load());
});

const send = (msg) => window.parent.postMessage(msg, location.origin === 'null' ? '*' : location.origin);
const helpKeys = () => load().controls.keys.help ?? ['F1'];
addEventListener('keydown', (e) => {
  const isHelp = helpKeys().includes(e.code) || e.code === 'F1';
  if (isHelp) e.preventDefault();
  if (!embed) return;
  if (isHelp || (e.key === 'Escape' && !e.defaultPrevented && document.activeElement?.id !== 'q')) {
    e.preventDefault();
    send({ type: 'help:close' });
  }
});
document.getElementById('close').addEventListener('click', () => send({ type: 'help:close' }));

// over another page: a link out of the help (not a topic of its own) goes to the page under it
if (embed)
  document.addEventListener('click', (e) => {
    if (e.defaultPrevented || e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
    const a = e.target.closest?.('a[href]');
    const href = a?.getAttribute('href') ?? '';
    if (!href || href.startsWith('#') || /^\.?\/?help\.html/.test(href)) return;
    e.preventDefault();
    send({ type: 'help:link', href });
  });
