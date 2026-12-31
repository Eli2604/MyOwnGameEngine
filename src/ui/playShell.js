/**
 * Play without the editor (FEAT-234, WP-EDITORSPLIT2): what src/main.js asks of its editor in Play, for a page that
 * loads none of editor/. A game page (`<html data-game>`, a game build) or `?play=1` gets a PlayShell in place of the
 * Editor (editor/editor.js): the same face to main.js (mode, setMode, open, select, refresh, followFocus, files,
 * onHelp, dispose), and only Play's own parts:
 *
 *   the scene opened     open(desc, key): the scene's key kept, its old homes and patrol areas made places of the world
 *                        (ai/placeConvert.js), built (main.js load); the game menu's scenes and the story's scene
 *                        nodes open through it as through the Editor's open
 *   the scene list       files.sceneChoices(others): the game's own list (no project open without the editor)
 *   the mode bar         the top bar's height and look (style.css #modebar): the scene's name, ▶ Play, ? Help; on a
 *                        `?play=1` page ✎ Edit world and ⛰ Terrain too, which open the editor
 *   the movie director   cinema/director.js: a place's 🎬 Movie sequences played by a story (view.cinema)
 *   the project library  the project's own objects read into the model library (objects/modelStore.js,
 *                        objects/projectLibrary.js), the scene built again when an imported one comes in; a group's
 *                        copy of a city graph adopted (ai/groupFlowPresets.js), as the Editor does at its start
 *
 * Anything of the editor (another mode, File › Open, a project file in the link) asks main.js for the editor
 * (ctx.openEditor(mode, what) → the Editor, loaded by import() then, or null on a game page): this module imports
 * nothing from editor/ (test/gameEntry.test.js).
 */
import { toWorldAreas } from '../ai/placeConvert.js';
import { adoptCityFlows } from '../ai/groupFlowPresets.js';
import { ensureGroups } from '../ai/groups.js';
import { flattenObjects } from '../models/composite.js';
import { onRegistered } from '../objects/modelLibrary.js';
import { modelStore } from '../objects/modelStore.js';
import { withProjectScenes } from '../files/project.js';
import { Director } from '../cinema/director.js';
import { notify } from './dialogs.js';

/**
 * How this page plays (search: location.search; root: the page's <html>): { play: true } loads no editor at the start;
 * editable: the editor may still be opened (by import(), when asked for). `<html data-game>` (a game page or build):
 * play, never the editor; `?play=1`: play, the editor opened on demand; else the editor as before.
 */
export function gamePage(search = globalThis.location?.search ?? '', root = globalThis.document?.documentElement) {
  if (root?.dataset && 'game' in root.dataset) return { play: true, editable: false };
  const q = new URLSearchParams(search);
  if (q.get('play') === '1') return { play: true, editable: true };
  return { play: false, editable: true };
}

/** The Scene's modes in the bar (editor/topBar.js SCENE_MODES' labels: the same bar, the editor's modes opening it). */
const MODES = [
  ['play', '▶ Play', 'Run the world: tools, walk-in, squads, fire'],
  ['edit', '✎ Edit world', 'Open the editor: place, move, turn and set up objects (E)'],
  ['terrain', '⛰ Terrain', 'Open the editor: the ground from above, its areas, brushes, roads, water'],
];

const make = (tag, cls, text) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
};

export class PlayShell {
  /**
   * ctx: main.js's editor context (view, scene, sim, load, restart, state, place, walk, playGui …) and
   * openEditor(mode, what) → a promise of the Editor (null: none on this page); editable: whether to offer it.
   */
  constructor(ctx, { editable = true } = {}) {
    this.ctx = ctx;
    this.editable = !!editable;
    this.mode = 'play';
    this.sel = -1;
    this.key = null; // (the open scene's key: handed to the Editor's files when it is opened)
    this.gone = false;
    this.timers = [];
    this.files = this.makeFiles();
    this.buildBar();
    // a place's 🎬 Movie sequences, a story's movie node (cinema/director.js; the Editor's own made by editor/cinemaPanel.js)
    this.director = typeof document !== 'undefined' && ctx.view
      ? new Director({
          view: ctx.view,
          get scene() {
            return ctx.scene;
          },
          get sim() {
            return ctx.sim;
          },
          place: () => ctx.place?.(),
          restart: () => ctx.restart(),
          state: ctx.state,
          editor: this,
          get walk() {
            return ctx.walk;
          },
        })
      : null;
    // (a group's copy of a city graph set to drive the city's riots or dangers: the city runs it; editor.js does it too)
    adoptCityFlows(ensureGroups());
    // the model library's entries known to the world; a scene with imported objects built again when they come in
    let again = 0;
    this.offRegistered = onRegistered(() => {
      if (this.gone || !flattenObjects(this.ctx.scene?.objects ?? []).some((q) => q.node.type === 'imported')) return;
      clearTimeout(again);
      again = setTimeout(() => this.rebuild(), 60);
    });
    this.timers.push(() => clearTimeout(again));
    // (the project's own objects, public/library/objects/: put in this browser's library when newer, as editor.js does)
    this.projectLibraryReady = modelStore()
      .loadIntoRegistry()
      .then(() => import('../objects/projectLibrary.js'))
      .then(({ loadProjectLibrary }) => loadProjectLibrary(modelStore()))
      .catch((e) => (console.warn('model library', e), null));
    if (typeof window !== 'undefined') {
      this.onKey = (e) => this.keyDown(e);
      window.addEventListener('keydown', this.onKey);
    }
  }

  /** The scene's files as Play has them: the game's scene list, no project; the rest is the editor's (opened for it). */
  makeFiles() {
    const viaEditor = (fn) => async (...a) => {
      const ed = await this.ctx.openEditor?.('play');
      if (!ed?.files) {
        notify('Project files open in the editor, and this game has none.', { error: true });
        return null;
      }
      return fn(ed.files, ...a);
    };
    return {
      sceneChoices: (others = []) => withProjectScenes([], others),
      sceneKey: () => null,
      openSceneKey: () => null,
      opened: () => {},
      changed: () => {},
      mark: () => '',
      openDialog: viaEditor((F) => F.openDialog()),
      resolveExample: viaEditor((F, id) => F.resolveExample(id)),
      openExample: viaEditor((F, id, o) => F.openExample(id, o)),
      openUrl: viaEditor((F, url, o) => F.openUrl(url, o)),
    };
  }

  /** The mode bar: the editor's top bar's place and look (style.css #modebar), Play's parts only. */
  buildBar() {
    if (typeof document === 'undefined') return;
    const bar = (this.bar = make('div', 'levels playBar'));
    bar.id = 'modebar';
    const top = make('div', 'top');
    top.append(make('span', 'brand', this.editable ? 'World editor' : 'Play'));
    const mods = make('div', 'modules');
    const box = make('div', 'module on');
    box.dataset.module = 'scene';
    const name = make('button', 'mname', '🌍 Scene:');
    name.title = 'The scene played';
    this.sceneVal = make('span', 'val', '—');
    const pick = make('button', 'msel');
    pick.title = this.editable ? 'File: new, open, save (the editor)' : 'The scene played (the game menu, ☰, opens another)';
    pick.append(this.sceneVal);
    if (this.editable) pick.addEventListener('click', () => this.files.openDialog());
    box.append(name, pick);
    mods.append(box);
    const help = make('button', 'help', '? Help');
    help.dataset.help = '';
    help.title = 'Help (F1): how to play';
    help.addEventListener('click', () => this.onHelp?.());
    top.append(mods, help);
    const tools = make('div', 'tools');
    const row = make('div', 'toolrow');
    row.dataset.tools = 'scene';
    for (const [m, label, title] of MODES) {
      if (m !== 'play' && !this.editable) continue;
      const b = make('button', `tool${m === 'play' ? ' on' : ''}`, label);
      b.dataset.mode = m;
      b.title = title;
      b.addEventListener('click', () => this.setMode(m));
      row.append(b);
    }
    tools.append(row);
    bar.append(top, tools);
    document.body.append(bar);
    this.showScene();
    const t = setInterval(() => this.showScene(), 700);
    this.timers.push(() => clearInterval(t));
  }

  /** The scene's name in the bar. */
  showScene() {
    const n = this.ctx.scene?.name ?? 'Scene';
    if (this.sceneVal && this.sceneVal.textContent !== n) this.sceneVal.textContent = n;
  }

  /** Play stays here; any other mode is the editor's: main.js opens it (nothing on a game page). */
  async setMode(m, what) {
    if (m === 'play' || !m) {
      this.mode = 'play';
      return;
    }
    if (!this.editable) return;
    const ed = await this.ctx.openEditor?.(m, what);
    return ed ?? undefined;
  }

  /** A scene opened (the game menu, a story, a link): built as the Editor's open builds it in Play. */
  open(desc, key) {
    const C = this.ctx;
    if (key) C.state.scenario = key;
    this.key = key ?? null;
    // (an old scene's in-frame homes and patrol areas: places in the world from the start, FEAT-232)
    if (desc?.objects) toWorldAreas(desc);
    C.load(desc);
    this.showScene();
  }

  /** The scene built again from its start (an imported object came into the library). */
  rebuild() {
    const C = this.ctx;
    if (C.scene?.objects) toWorldAreas(C.scene);
    C.restart();
    C.state.running = true;
  }

  select(i) {
    this.sel = i;
  }
  refresh() {}
  followFocus() {
    return false;
  }

  /** E in Play opens the editor (as the Editor's E does), where it may be opened. */
  keyDown(e) {
    const t = e.target;
    if (this.gone || !this.editable || (t && (t.tagName === 'INPUT' || t.tagName === 'SELECT' || t.tagName === 'TEXTAREA'))) return;
    if (document.querySelector?.('.ov-back') || this.ctx.walk?.active || this.director?.active) return;
    if (e.code === 'KeyE' && !e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey) this.setMode('edit');
  }

  /** Gone (the editor opened in its place, or the page torn down): its bar, timers, listeners and director let go. */
  dispose() {
    if (this.gone) return;
    this.gone = true;
    for (const f of this.timers) f();
    this.offRegistered?.();
    if (this.onKey) window.removeEventListener('keydown', this.onKey);
    this.bar?.remove();
    const D = this.director;
    if (D) {
      if (D.active) D.stop?.();
      D.bar?.remove();
      D.titleEl?.remove();
      D.subEl?.remove();
      if (this.ctx.view?.cinema === D) this.ctx.view.cinema = null;
    }
  }
}
