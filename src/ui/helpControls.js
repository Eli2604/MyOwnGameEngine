/**
 * The help's controls tables (PLAN3 DN), built from the key bindings (ui/settings.js ACTIONS and the
 * player's own settings), so a rebound key shows as it is now and the help never lists a key the game
 * does not use. Pure (tested in node: test/help.test.js); help.js puts them in the page.
 *
 *   <table class="bind" data-controls="Move">          the actions of a group (Move, Act, Tools, Gear, Game)
 *   <table class="bind" data-actions="view,bulletCam"> those actions
 *   <table class="bind" data-pad="all">                every action with a gamepad button
 *   <kbd data-action="interact">E</kbd>                 the key bound to that action now
 */
import { ACTIONS, defaults, keyName, padName } from './settings.js';

/** The groups of actions, in the order the game menu lists them. */
export const GROUPS = [...new Set(ACTIONS.map((a) => a.group))];

/** One row per action: its name, its keys now (and the default's, when rebound), its gamepad button. */
export function controlRows(settings = defaults(), ids = null) {
  const list = ids ? ids.map((id) => ACTIONS.find((a) => a.id === id)).filter(Boolean) : ACTIONS;
  return list.map((a) => {
    const now = settings.controls?.keys?.[a.id] ?? a.keys.slice(0, 2);
    const def = a.keys.slice(0, 2);
    const pad = settings.controls?.pad && a.id in settings.controls.pad ? settings.controls.pad[a.id] : a.pad;
    return {
      id: a.id,
      label: a.label,
      group: a.group,
      keys: now.map(keyName),
      changed: now.join() !== def.join(),
      defaults: def.map(keyName),
      pad: pad == null ? null : padName(pad),
    };
  });
}

/** The rows of a group (Move, Act, Tools, Gear, Game). */
export const groupRows = (settings, group) => controlRows(settings).filter((r) => r.group === group);

/** The key shown for an action (its first key now), as in the game menu. */
export function actionKey(settings, id) {
  const k = settings.controls?.keys?.[id]?.[0] ?? ACTIONS.find((a) => a.id === id)?.keys[0];
  return keyName(k);
}

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const kbds = (list) => (list.length ? list.map((k) => `<kbd>${esc(k)}</kbd>`).join(' ') : '—');

/** A table's inner HTML: the keys (and the gamepad, `pad`), or the gamepad alone (`padOnly`). */
export function tableHtml(rows, { pad = true, padOnly = false } = {}) {
  const head = padOnly ? '<tr><th>Action</th><th>Gamepad</th></tr>' : `<tr><th>Action</th><th>Keys</th>${pad ? '<th>Gamepad</th>' : ''}</tr>`;
  const body = rows
    .map((r) => {
      if (padOnly) return `<tr data-id="${r.id}"><td>${esc(r.label)}</td><td>${esc(r.pad ?? '—')}</td></tr>`;
      const was = r.changed ? ` <span class="was">(default ${r.defaults.map(esc).join(', ')})</span>` : '';
      return `<tr data-id="${r.id}"><td>${esc(r.label)}</td><td>${kbds(r.keys)}${was}</td>${pad ? `<td>${esc(r.pad ?? '—')}</td>` : ''}</tr>`;
    })
    .join('');
  return `<thead>${head}</thead><tbody>${body}</tbody>`;
}

/** Fill the page's tables and keys from the settings (help.js; again when they change in another tab). */
export function fillControls(doc, settings) {
  for (const t of doc.querySelectorAll('table[data-controls]')) t.innerHTML = tableHtml(groupRows(settings, t.dataset.controls));
  for (const t of doc.querySelectorAll('table[data-actions]')) t.innerHTML = tableHtml(controlRows(settings, t.dataset.actions.split(',')));
  for (const t of doc.querySelectorAll('table[data-pad]')) t.innerHTML = tableHtml(controlRows(settings).filter((r) => r.pad), { padOnly: true });
  for (const k of doc.querySelectorAll('kbd[data-action]')) k.textContent = actionKey(settings, k.dataset.action);
}
