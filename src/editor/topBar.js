/**
 * The editor's top bar, in two levels (editor/editor.js builds it, the panels add to it):
 *
 *   top row      the brand, then the modules: 🌍 Scene, 🦴 Rig, 👥 Groups, 📦 Objects, 📖 Story, and at its
 *                end ↶ Undo and ↷ Redo of the scene's edits (onUndo, onRedo: editor/editor.js; Ctrl+Z,
 *                Ctrl+Shift+Z / Ctrl+Y), ▦ View (the module's panes shown or hidden, Hide all: Tab, Reset
 *                layout: ui/panes.js; and in every module the renderer's switch, o.viewGroups: editor/gpuMenu.js) and ? Help (onHelp: main.js opens the help on the mode's topic, as F1 does). Each module shows
 *                what is selected in it (the scene, the character or vehicle, the group, the object, the
 *                storyline): its name
 *                makes the module active, its selection (▾) opens the module's picker.
 *   second row   the active module's own tools: the Scene's ▶ Play, ✎ Edit world, ⛰ Terrain (and
 *                the ◇ Patrols and 🎬 Movie toggles, editor/patrolPanel.js and cinemaPanel.js);
 *                the Rig's sections (rig/stage.js puts them there); the Groups' sections (Members,
 *                Behaviour, Place: src/editor/groups/stage.js; Formation and Home area foldable in its right pane); the Objects' sections (Shape,
 *                Sculpt, Materials, Physics, Import/Export, Place: src/objects/stage.js); the Story's tools and ▶ Run
 *                (story/storyPage.js puts them there).
 *
 * A module's selection is used across the editor: the Rig's object is the one Edit world's
 * palette offers first, the Story's storyline the one ▶ Run plays.
 *
 * The modules' lifecycle (one place for it): setActive(key) makes a module active and the others
 * leave the screen. Its overlays (ui/overlay.js: the skill tree, the animations, the sculpt panel, the
 * clip editors) and the elements it owns (own(key, el): its panels) are hidden when another module
 * is active and shown again, as they were, when it comes back; onLeave(key) / onEnter(key) for the
 * rest (the editor's stages: editor/editor.js).
 *
 * No three.js here, only the DOM (the tests drive it with test/fakeDom.js).
 */
import { setOverlayModule } from '../ui/overlay.js';
import { panesOf, setPane, hideAllPanes, resetPanes, onPanes, layoutPanes, viewOptionsOf } from '../ui/panes.js';

/** The modules, in the bar's order. */
export const MODULES = [
  { key: 'scene', icon: '🌍', name: 'Scene', title: 'The scene: play it, edit its world, its ground, its patrols and its movie', pick: 'File: new, open, save, save as, bake; the examples (each a scene file)' },
  { key: 'rig', icon: '🦴', name: 'Rig', title: 'Characters and vehicles (human, squad, dragon, car, jet, boat, …): their animations, gear and hit zones (R in Edit world)', pick: 'Pick the character or vehicle to rig' },
  { key: 'groups', icon: '👥', name: 'Groups', title: 'Groups of agents: squads, patrols, crews; flocks, herds, packs; schools, troops. Named, saved, placed in the world as one, run by Play, named by the Story', pick: 'Pick the group, or make a new one' },
  { key: 'objects', icon: '📦', name: 'Objects', title: 'Objects: designed by sculpting (primitives, voxel blocks, booleans, painted materials), imported (glTF, OBJ, FBX, STL, PLY), scanned (point clouds) or made from a photo; named, kept, exported, placed in the world', pick: 'Pick the object, or make a new one' },
  { key: 'vehicles', icon: '🚗', name: 'Vehicles', title: 'Vehicles: each vehicle’s HUD layout and button mappings', pick: 'Pick the vehicle to set up' },
  { key: 'story', icon: '📖', name: 'Story', title: 'The storylines: scenes, moments, endings and the choices between them, run in Play', pick: 'Pick the storyline' },
];

/** The Scene module's modes, its first tools (the world as it plays, as it is edited, its ground). */
export const SCENE_MODES = [
  ['play', '▶ Play', 'Run the world: tools, walk-in, squads, fire (P)'],
  ['edit', '✎ Edit world', 'Place, move, turn and set up objects (E)'],
  ['terrain', '⛰ Terrain', 'The ground from above: its areas, brushes (raise, lower, smooth, flatten, noise, paint, plant), roads, water'],
];

/** The module a mode of the editor belongs to (the drone camp's stage is a scene's). */
export function moduleOf(mode) {
  return mode === 'rig' || mode === 'story' || mode === 'groups' || mode === 'objects' || mode === 'vehicles' ? mode : 'scene';
}

/** What the module's selection button says: the name, shortened, and the ▾. */
export function selectionText(name, max = 28) {
  const s = String(name ?? '').trim() || '—';
  return s.length > max ? `${s.slice(0, max - 1)}…` : s;
}

const make = (tag, cls, text) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
};

export class TopBar {
  /**
   * @param {{ brand?: string, onHelp?: () => void, onModule?: (key: string) => void, onPick?: (key: string, anchor: HTMLElement) => void, onMode?: (mode: string) => void, onLeave?: (key: string) => void, onEnter?: (key: string) => void }} o
   */
  constructor(o = {}) {
    this.o = o;
    this.active = null;
    this.sel = {};
    this.owned = {};
    const bar = (this.el = make('div', 'levels'));
    bar.id = 'modebar';
    const top = (this.top = make('div', 'top'));
    top.append(make('span', 'brand', o.brand ?? 'World editor'));
    const mods = make('div', 'modules');
    this.mods = {};
    this.rows = {};
    for (const M of MODULES) {
      const box = make('div', 'module');
      box.dataset.module = M.key;
      const name = make('button', 'mname', `${M.icon} ${M.name}:`);
      name.title = M.title;
      name.dataset.moduleName = M.key;
      name.addEventListener('click', () => this.o.onModule?.(M.key));
      const pick = make('button', 'msel');
      pick.title = M.pick;
      pick.dataset.pick = M.key;
      const val = make('span', 'val', '—');
      pick.append(val, make('span', 'caret', ' ▾'));
      pick.addEventListener('click', () => this.o.onPick?.(M.key, pick));
      box.append(name, pick);
      mods.append(box);
      this.mods[M.key] = { box, name, pick, val };
      const row = make('div', 'toolrow');
      row.dataset.tools = M.key;
      row.hidden = M.key !== this.active;
      this.rows[M.key] = row;
    }
    top.append(mods);
    // ? Help at the row's end (PLAN3 DN): the help over the page, on the topic of the mode you are in (F1 too)
    const help = (this.helpBtn = make('button', 'help', '? Help'));
    help.dataset.help = '';
    help.title = 'Help (F1): how to use this mode, the editor and the game';
    help.addEventListener('click', () => this.o.onHelp?.());
    // ▦ View (PLAN3 FY): the active module's panes, each shown or hidden; Hide all (Tab); Reset layout
    const view = (this.viewBtn = make('button', 'viewBtn', '▦ View'));
    view.dataset.view = '';
    view.title = 'The panes of this module: show or hide each (each also has its ✕, and a tab when hidden); Tab hides them all and brings them back';
    view.addEventListener('click', (e) => (e?.stopPropagation?.(), this.toggleView()));
    // ↶ Undo / ↷ Redo of the scene's edits: in the top row, in every mode (Ctrl+Z, Ctrl+Shift+Z / Ctrl+Y)
    const undoBtn = (this.undoBtn = make('button', 'undoBtn', '↶ Undo'));
    undoBtn.dataset.undo = '';
    undoBtn.title = 'Undo the last change (Ctrl+Z)';
    undoBtn.disabled = true;
    undoBtn.addEventListener('click', () => this.o.onUndo?.());
    const redoBtn = (this.redoBtn = make('button', 'redoBtn', '↷ Redo'));
    redoBtn.dataset.redo = '';
    redoBtn.title = 'Redo the change undone last (Ctrl+Shift+Z or Ctrl+Y)';
    redoBtn.disabled = true;
    redoBtn.addEventListener('click', () => this.o.onRedo?.());
    top.append(undoBtn, redoBtn, view, help);
    this.viewMenu = make('div', 'viewMenu');
    this.viewMenu.hidden = true;
    onPanes(() => !this.viewMenu.hidden && this.drawView());
    globalThis.document?.addEventListener?.('pointerdown', (e) => {
      if (!this.viewMenu.hidden && !this.viewMenu.contains?.(e.target) && e.target !== view) this.toggleView(false);
    });
    const tools = (this.toolsEl = make('div', 'tools'));
    tools.append(...Object.values(this.rows));
    bar.append(top, tools, this.viewMenu);
    // the Scene's modes (the Patrols and Movie toggles are added after them by their panels)
    for (const [m, label, title] of SCENE_MODES) {
      const b = make('button', 'tool', label);
      b.dataset.mode = m;
      b.title = title;
      b.addEventListener('click', () => this.o.onMode?.(m));
      this.rows.scene.append(b);
    }
    this.setActive('scene');
  }

  /** The Undo and Redo buttons enabled or disabled (the scene's undo stacks not empty). */
  setUndo(canUndo, canRedo) {
    if (this.undoBtn) this.undoBtn.disabled = !canUndo;
    if (this.redoBtn) this.redoBtn.disabled = !canRedo;
  }

  /** The View menu shown (or hidden: show false). */
  toggleView(show = this.viewMenu.hidden) {
    this.viewMenu.hidden = !show;
    this.viewBtn.classList.toggle('on', show);
    if (show) this.drawView();
  }

  /** The View menu: the active module's panes (a tick: shown), Hide all panes (Tab), Reset layout. */
  drawView() {
    const m = this.viewMenu;
    const key = this.active;
    m.replaceChildren(make('h4', null, `Panes of ${MODULES.find((q) => q.key === key)?.name ?? key}`));
    // (the Terrain mode edits the ground: the film and the movie timeline are not its panes)
    const L = panesOf(key).filter((P) => !(key === 'scene' && this.mode === 'terrain' && (P.id === 'film' || P.id === 'movie')));
    for (const P of L) {
      const b = make('button', `pane${P.hidden ? '' : ' on'}`);
      b.dataset.paneId = P.id;
      b.setAttribute('role', 'menuitemcheckbox');
      b.setAttribute('aria-checked', String(!P.hidden));
      b.title = P.shown ? '' : 'Not on the screen in this mode (it keeps this setting)';
      b.append(make('span', 'tick', P.hidden ? '' : '✓'), make('span', null, ` ${P.label}`), P.shown ? null : make('span', 'muted', ' (not in this mode)'));
      b.addEventListener('click', () => (setPane(key, P.id, !P.hidden), this.drawView()));
      m.append(b);
    }
    if (!L.length) m.append(make('p', 'muted', 'No panes in this module.'));
    const all = L.length && L.every((P) => P.hidden);
    const hideAll = make('button', 'act', all ? 'Show the panes again' : 'Hide all panes');
    hideAll.dataset.viewAct = 'all';
    hideAll.append(make('span', 'key', ' Tab'));
    hideAll.disabled = !L.length;
    hideAll.addEventListener('click', () => (hideAllPanes(key), this.drawView()));
    const reset = make('button', 'act', 'Reset layout');
    reset.dataset.viewAct = 'reset';
    reset.title = 'Every pane of this module shown, as at first';
    reset.addEventListener('click', () => (resetPanes(key), this.drawView()));
    m.append(make('hr'), hideAll, reset);
    // the module's display options (not panes: how its view is drawn), e.g. 📦 Objects' shaded, wireframe…; then the
    // editor's own in every module (o.viewGroups: the renderer's switch, editor/gpuMenu.js, WP-GPUSWITCH)
    for (const G of [...viewOptionsOf(key), ...(this.o.viewGroups?.() ?? [])]) {
      m.append(make('hr'), make('h4', null, G.title));
      for (const it of G.items ?? []) {
        const b = make('button', `viewOpt${it.on ? ' on' : ''}`);
        b.dataset.viewOpt = it.key;
        b.setAttribute('role', 'menuitemradio');
        b.setAttribute('aria-checked', String(!!it.on));
        b.append(make('span', 'tick', it.on ? '●' : ''), make('span', null, ` ${it.label}`), it.hint ? make('span', 'key', ` ${it.hint}`) : null);
        b.addEventListener('click', () => (it.select(), this.drawView()));
        m.append(b);
      }
    }
  }

  /** The second row's container of a module's tools (where its panels put their buttons). */
  tools(key) {
    return this.rows[key];
  }

  /** The module shown as active (its name lit, its tools in the second row); what the others had on the screen hidden, its own back. */
  setActive(key) {
    const from = this.active;
    this.active = key;
    for (const [k, m] of Object.entries(this.mods)) m.box.classList.toggle('on', k === key);
    for (const [k, r] of Object.entries(this.rows)) r.hidden = k !== key;
    this.el.dataset.active = key;
    if (globalThis.document?.body?.dataset) globalThis.document.body.dataset.module = key;
    if (from !== key && from) this.o.onLeave?.(from);
    if (this.viewMenu && !this.viewMenu.hidden) this.drawView();
    setOverlayModule(key);
    this.applyOwned();
    if (from !== key) this.o.onEnter?.(key);
    // (the panes moved or resized in this module: placed for it; the ones of every module, the assistant, too)
    if (from !== key) layoutPanes();
    // (the View menu open: the panes of the module entered, its stage mounted now)
    if (from !== key && this.viewMenu && !this.viewMenu.hidden) this.drawView();
  }

  /** Elements of a module's own (its panels): on the screen only while it is active. */
  own(key, ...els) {
    (this.owned[key] ??= []).push(...els.filter(Boolean));
    this.applyOwned();
  }

  /** The owned elements hidden (their own state kept) or given back their state. */
  applyOwned() {
    for (const [k, els] of Object.entries(this.owned))
      for (const el of els) {
        if (k === this.active) {
          if (el._ownHidden !== undefined) {
            el.hidden = el._ownHidden;
            delete el._ownHidden;
          }
        } else if (el._ownHidden === undefined) {
          el._ownHidden = !!el.hidden;
          el.hidden = true;
        }
      }
  }

  /** The editor's mode: its module made active, the Scene's mode button lit. */
  setMode(mode) {
    this.mode = mode;
    for (const b of this.rows.scene.querySelectorAll('[data-mode]')) b.classList.toggle('on', b.dataset.mode === mode);
    this.setActive(moduleOf(mode));
  }

  /** What a module has selected (its name in the bar; the tooltip says it in full). */
  setSelection(key, name, title) {
    const m = this.mods[key];
    if (!m) return;
    this.sel[key] = name;
    m.val.textContent = selectionText(name);
    m.pick.title = `${title ?? name ?? ''}${name ? ' · ' : ''}${MODULES.find((q) => q.key === key).pick}`;
  }

  selection(key) {
    return this.sel[key] ?? null;
  }
}
