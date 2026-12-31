/**
 * The 💡 Light button (WP-LIGHTUX, FEAT-452; the user's 2026-12-30: "How does the scene editor allow for
 * placement of lights, didn't find a button?"). In the scene's sub-navigation, as the 🔌 Cable button
 * (editor/cableTool.js): lit while it is on; its settings in the Properties pane while it is on.
 *
 *   Place on   surface (default): the light's foot on what you click, the bulb its height above it;
 *              point: the bulb at the point you click (lightUx.json placing)
 *   New light  the new light's settings: kind (omni or directional), colour, strength, reach, when it
 *              is on, shadow, cone, aim and height (editor/lightPanel.js: the same panel as a light's)
 *
 *  - Click in the view: a light there (render/lightAim.js placedLight), one undo step, selected (its icon,
 *    its Properties, the gizmo), the tool off. Esc or the button again: off.
 * The assistant's addLight places one the same way by its coordinates (editor/assistantSceneTools.js).
 */
import { el } from '../ui/dom.js';
import { LIGHT_UX, placedLight } from '../render/lightAim.js';
import { fileModel } from '../models/fileModel.js';
// (a light: its model file, library/models/light.json; FEAT-200 WP-MODELFILES4B)
const LIGHT = fileModel('light');
import { lightParamFolders } from './lightPanel.js';

const PL = LIGHT_UX.placing;

export class LightTool {
  constructor(ed) {
    this.ed = ed;
    this.active = false;
    this.mode = PL.mode;
    // the new light's params (its Properties while the tool is on)
    this.style = Object.fromEntries(Object.entries(LIGHT.params).map(([k, s]) => [k, s.value]));
    this.style.kind = PL.kind;
    this.style.height = PL.height;
    this.btn = el('button', { class: 'lightTool', title: 'Place a light: click where it goes (on a surface, its bulb at the height set; or at the point clicked). Omni or directional, its colour and strength: in Properties while it is on. Esc: off.', onclick: () => this.toggle() }, '💡 Light');
    this.bar = el('span', { class: 'lightBar' }, this.btn);
    (ed.sceneTools ?? ed.bar)?.append?.(this.bar);
  }

  toggle() {
    return this.active ? this.cancel() : this.start();
  }

  async start() {
    const ed = this.ed;
    if (ed.mode !== 'edit') {
      await ed.setMode?.('edit');
      if (ed.mode !== 'edit') return;
    }
    if (ed.cable?.active) ed.cable.cancel();
    ed.placing = null;
    if (ed.palette) ed.palette.hidden = true;
    this.active = true;
    this.btn.classList?.add('on');
    const cv = ed.ctx.view?.renderer?.domElement;
    if (cv) cv.style.cursor = 'crosshair';
    if (ed.select) ed.select(-1);
    else ed.redrawProps?.();
    this.hint();
  }

  cancel() {
    if (!this.active) return;
    this.active = false;
    this.btn.classList?.remove('on');
    const cv = this.ed.ctx.view?.renderer?.domElement;
    if (cv) cv.style.cursor = '';
    this.ed.redrawProps?.();
    this.ed.setHint?.(null);
  }

  hint() {
    if (!this.active) return;
    const s = this.style;
    this.ed.setHint?.(`💡 Light [${s.kind}${s.kind === 'directional' ? `, aim ${s.pan}° / ${s.tilt}° down, cone ${s.cone}°` : ''}]: click ${this.mode === 'point' ? 'the point where the bulb goes' : `a surface (the bulb ${s.height} m above it)`} · Esc: off · settings in Properties`);
  }

  setMode(m) {
    if (m !== 'edit' && this.active) this.cancel();
  }

  key(e) {
    if (!this.active) return false;
    if (e.code === 'Escape') return this.cancel(), true;
    return false;
  }

  /** A click in the view while the tool is on: a light placed there (true: taken). */
  click(e) {
    if (!this.active || this.ed.mode !== 'edit') return false;
    const C = this.ed.ctx;
    const hit = C.view.pick(e.clientX, e.clientY);
    if (!hit?.point) {
      this.ed.setHint?.('💡 Light: click on the ground or an object (nothing there to put it on).');
      return true;
    }
    this.place(hit);
    return true;
  }

  /** Put a light at hit ({ point }): its record, one undo step, selected. */
  place(hit) {
    const ed = this.ed, C = ed.ctx;
    const o = placedLight(hit, this.style, { mode: this.mode, h: C.sim?.world?.h ?? C.scene?.world?.h ?? 0.1 });
    this.cancel();
    ed.snapshot?.();
    C.scene.objects.push(o);
    ed.selectNode?.(o);
    ed.rebuild?.();
    ed.setHint?.(`💡 Light placed (${o.params.kind}): drag the arrows to move it${o.params.kind === 'directional' ? ', the orange ball to aim it, the diamond on the cone’s rim to set its beam' : ''}; its settings in Properties.`);
    return o;
  }

  /** The tool's settings in Properties while it is on (editor.js buildProps). */
  folder(gui) {
    gui.title?.('💡 Light tool');
    const f = gui.addFolder('Light tool');
    f.add(this, 'mode', { 'a surface (the bulb its height above)': 'surface', 'the point clicked': 'point' }).name('Place on').onChange(() => this.hint());
    const nf = gui.addFolder('New light');
    this.panel = lightParamFolders(nf, this.style, { onChange: () => this.hint(), onFinishChange: () => this.hint(), skip: ['name'] });
    gui.add({ cancel: () => this.cancel() }, 'cancel').name('✕ Off (Esc)');
    return f;
  }
}
