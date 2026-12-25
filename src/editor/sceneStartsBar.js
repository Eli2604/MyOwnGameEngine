/**
 * The scene's three starts in the Scene module's sub navigation (FEAT-380, WP-SCENEBAR; editor/topBar.js's second
 * row, beside ▶ Play, ✎ Edit world, ⛰ Terrain): 🔥 Fire at start, 🪂 Deploy here and 📍 Walk-in start, side by
 * side. The user, 2026-12-25: "the fire at start button should be in the sub navigation, and the deploy here too;
 * the walk-in start ... should be in the same area as the other two (and as for fire they should be dropped in the
 * screen)".
 *
 *  - A button arms it: the mouse pointer becomes the walk-in start's pin (editor/surfaceBrush.js PIN_CURSOR); a
 *    click in the view (a floor, the ground, a deck; a wall: at its foot) drops it there, its marker drawn
 *    (render/markers.js: 🔥 orange, 🪂 blue, 📍 green). Esc or the button again: not armed. From Play the editor
 *    goes to Edit world first; in the Terrain mode the click goes through its cut-away (its surface under the pointer).
 *  - 🔥 the fire at start: where a fire starts when Play begins (Shift+click: one more); ⊘ beside it: no fire at
 *    start (again: the scenario's). Was a toggle in the World's properties.
 *  - 🪂 the deploy point: where you are put down, walking, when you deploy; ▶ beside it deploys now (was the places
 *    list's "🪂 Deploy here", which deployed only).
 *  - 📍 the walk-in start (sim/walkStart.js; was only at the top of the Terrain panel, which now arms this one).
 *
 * Each is kept in the place you are in, saved with the scene (sim/sceneStarts.js), one undo step; Play uses them
 * (main.js: setFireStartAt, setDeployAt, setWalkStartAt; sim/createSimulation.js).
 *
 * Only the DOM and the editor's context (the tests drive it with test/fakeDom.js).
 */
import { el } from '../ui/dom.js';
import { PIN_CURSOR } from './surfaceBrush.js';

/** The three starts: their key, label, what the hint says while armed, the tooltip. */
export const STARTS = [
  ['fire', '🔥 Fire at start', '🔥 Click where the fire starts when Play begins (Shift+click: one more) · Esc: cancel', 'Drop the fire at start in the screen: click a floor, the ground or something that burns; it starts burning there when Play begins (Shift+click: one more). Saved with the scene.'],
  ['deploy', '🪂 Deploy here', '🪂 Click the floor where you are put down, walking, when you deploy (you face the way the camera looks) · Esc: cancel', 'Drop the deploy point in the screen: click a floor; when you deploy (▶ beside it, the Play panel) you are put down there, walking. Saved with the scene.'],
  ['walk', '📍 Walk-in start', '📍 Click a floor: the walk-through starts there, facing the way the camera looks (a roof over a place underground: the floor under it; a wall: at its foot) · Esc: cancel', 'Drop the walk-in start in the screen: click a floor; Walk through starts there, facing the way the camera looks. Saved with the scene.'],
];

/** What the fire button's tooltip adds: the fire at start as it is now. */
export const FIRE_STATE = { scenario: 'Now: the scenario’s (the objects burning at start).', placed: 'Now: placed by you.', none: 'Now: none (light it yourself in Play).' };

export class SceneStartsBar {
  constructor(ed) {
    this.ed = ed;
    this.armed = null;
    this.down = null;
    this.btn = {};
    const C = ed.ctx;
    const mk = ([k, label, , title]) => (this.btn[k] = el('button', { type: 'button', class: 'tool start', title, 'data-start': k, onclick: () => this.arm(k) }, label));
    const [fire, deploy, walk] = STARTS.map(mk);
    this.noFireBtn = el('button', { type: 'button', class: 'tool start sub', 'data-start-act': 'nofire', title: 'No fire at start: you light it yourself in Play. Click again: the scenario’s fire at start', onclick: () => this.toggleNoFire() }, '⊘');
    this.goBtn = el('button', { type: 'button', class: 'tool start sub', 'data-start-act': 'deploy', title: 'Deploy now: into Play, walking, from the deploy point', onclick: () => (this.disarm(), C.deploy?.()) }, '▶');
    this.el = el('span', { class: 'startsBar', title: 'Where the scene starts: its fire, where you deploy, where you walk in (each dropped in the screen)' }, fire, this.noFireBtn, deploy, this.goBtn, walk);
    (ed.sceneTools ?? ed.bar)?.append?.(this.el);
    // a click in the view drops the armed start: before the Terrain mode's brushes and Edit world's picking take it
    // (made before them: editor/editor.js; window's capture phase)
    const cv = C.view?.renderer?.domElement;
    this.cv = cv;
    globalThis.addEventListener?.('pointerdown', (e) => this.pointerDown(e), true);
    globalThis.addEventListener?.('pointerup', (e) => this.pointerUp(e), true);
    // (the pin kept while armed: the Terrain mode's own pointer sets its cursor as it moves)
    cv?.addEventListener?.('pointermove', () => this.armed && (cv.style.cursor = PIN_CURSOR));
    this.sync();
  }

  /** Is the editor where the starts are dropped (Edit world, the Terrain mode)? */
  where() {
    return this.ed.mode === 'edit' || this.ed.mode === 'terrain';
  }

  /** A start armed (again: not armed). From Play: Edit world first. */
  arm(k) {
    if (this.armed === k) return this.disarm();
    if (!this.where()) this.ed.setMode('edit');
    this.armed = k;
    if (this.cv?.style) this.cv.style.cursor = PIN_CURSOR;
    this.ed.setHint?.(STARTS.find((s) => s[0] === k)[2]);
    this.ed.terrainMode?.hint?.(STARTS.find((s) => s[0] === k)[2]);
    this.sync();
  }

  /** Not armed: the pointer as it was. */
  disarm() {
    if (!this.armed) return;
    this.armed = null;
    this.down = null;
    if (this.cv?.style) this.cv.style.cursor = '';
    this.ed.setHint?.(null);
    this.sync();
  }

  pointerDown(e) {
    if (!this.armed || e.button !== 0 || e.target !== this.cv) return;
    if (!this.where()) return this.disarm();
    this.down = [e.clientX, e.clientY];
    // (the Terrain mode's left button paints: not now; Edit world's orbits on a drag, as before)
    if (this.ed.mode === 'terrain') {
      e.stopImmediatePropagation();
      e.preventDefault?.();
    }
  }

  pointerUp(e) {
    if (!this.armed || e.button !== 0 || !this.down) return;
    const moved = Math.hypot(e.clientX - this.down[0], e.clientY - this.down[1]);
    this.down = null;
    if (moved > 5 || e.target !== this.cv) return;
    e.stopImmediatePropagation();
    this.drop(this.hitAt(e), { add: !!e.shiftKey });
  }

  /** What is under the pointer: the Terrain mode's surface (through its cut-away), else the view's pick. */
  hitAt(e) {
    const C = this.ed.ctx;
    const h = this.ed.mode === 'terrain' ? this.ed.terrainMode?.surf?.hitAt?.(e) : null;
    const p = h ?? C.view?.pick?.(e.clientX, e.clientY);
    return p ? { point: p.point, normal: p.normal, voxel: p.voxel ?? -1 } : null;
  }

  /**
   * The armed start dropped where hit (in the world's frame): one undo step (nothing when refused: said by main.js),
   * then not armed. → true when it was kept.
   */
  drop(hit, { add = false } = {}) {
    const k = this.armed;
    const ed = this.ed, C = ed.ctx;
    if (!k) return false;
    if (!hit) {
      ed.setHint?.('Nothing under the pointer there: click a floor or the ground (Esc: cancel).');
      return false;
    }
    const before = ed.state();
    const done = k === 'fire' ? C.setFireStartAt?.(hit, { add }) : k === 'deploy' ? C.setDeployAt?.(hit) : C.setWalkStartAt?.(hit);
    if (!done) return false;
    ed.undo.push(before);
    if (ed.undo.length > 60) ed.undo.shift();
    ed.redo.length = 0;
    ed.syncUndo?.();
    ed.files?.changed?.();
    // (a fire starts when the world is built: built again; the deploy point and the walk-in start: their markers)
    if (k === 'fire') ed.rebuild();
    this.disarm();
    if (ed.mode === 'edit') ed.refresh?.();
    return true;
  }

  /** ⊘: no fire at start, or (when none) the scenario's again. One undo step, the world built again. */
  toggleNoFire() {
    const ed = this.ed, C = ed.ctx;
    this.disarm();
    const before = ed.state();
    if (C.fireState?.().state === 'none') C.useScenarioFire?.();
    else C.setNoFire?.();
    ed.undo.push(before);
    ed.redo.length = 0;
    ed.syncUndo?.();
    ed.files?.changed?.();
    ed.rebuild();
    this.sync();
  }

  /** The buttons as things are: the armed one lit, the fire's state, ▶ only with somewhere to deploy. */
  sync() {
    const C = this.ed.ctx;
    for (const [k, b] of Object.entries(this.btn)) b.classList.toggle('on', this.armed === k);
    const f = C.fireState?.()?.state ?? 'scenario';
    this.btn.fire.title = `${STARTS[0][3]} ${FIRE_STATE[f]}`;
    this.btn.fire.dataset.state = f;
    this.noFireBtn.classList.toggle('on', f === 'none');
    this.goBtn.disabled = !C.deployTarget?.();
  }
}
