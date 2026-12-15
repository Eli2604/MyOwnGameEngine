/**
 * The scene's animation pane (🎞 Scene keys): the scene's lights and cameras as a timeline of
 * keys. A light's keys hold its strength, colour, reach, cone and aim over time
 * (models/lightAnim.js); a camera's keys are its move (cinemaPanel.js adds a key at the camera's
 * mark, and the Movie timeline edits them). The pane previews a light at a chosen time in Edit
 * world, and the assistant keyLight / keyCamera tools make the same keys.
 */
import { el } from '../ui/dom.js';
import { registerPane } from '../ui/panes.js';
import { lightKeys, addLightKey, removeLightKey, sampleLight, keyLine, lightDuration, LIGHT_KEY_FIELDS } from '../models/lightAnim.js';

const r2 = (v) => Math.round(v * 100) / 100;

export class SceneAnimPanel {
  constructor(ed) {
    this.ed = ed;
    this.t = 0;
    this.previewOn = false;
    this.pick = '';
    this.btn = el('button', { class: 'sceneKeys', title: 'The scene’s animation: lights and cameras keyed over time', onclick: () => this.toggle() }, '🎞 Scene keys');
    (ed.sceneTools ?? ed.bar)?.append?.(this.btn);
    this.panel = el('div', { id: 'sceneAnimPanel', hidden: true });
    document.body.append(this.panel);
    // (a floating pane at first: it does not cover the outliner; it can be docked from its ⠿)
    registerPane(this.panel, {
      module: 'scene',
      id: 'sceneAnim',
      label: 'Scene animation',
      side: 'float',
      sides: ['left', 'right', 'float'],
      onChange: (hidden) => hidden && this.stopPreview(),
    });
  }

  /** Lights and cameras in the scene: [{ key, kind, node, entry, id }] (id: its number in the world). */
  targets() {
    const out = [];
    this.ed.entries().forEach((e, id) => {
      const kind = e.node?.type;
      if (kind === 'light' || kind === 'camera') out.push({ key: String(id), kind, node: e.node, entry: e, id });
    });
    return out;
  }

  toggle() {
    this.panel.hidden = !this.panel.hidden;
    if (!this.panel.hidden) this.refresh();
    else this.stopPreview();
  }

  /** The pane away (another mode: no preview time left on the lights). */
  hide() {
    this.panel.hidden = true;
    this.stopPreview();
  }

  /** The light renderer's preview time (null: the simulation's time, as in Play). */
  syncPreview() {
    const R = this.ed.ctx.view?.sceneLights;
    if (R) R.previewTime = this.previewOn ? this.t : null;
  }

  /** The preview off (the pane closed): the lights follow the simulation again. */
  stopPreview() {
    this.previewOn = false;
    this.syncPreview();
  }

  refresh() {
    const P = this.panel;
    const ts = this.targets();
    if (!ts.some((t) => t.key === this.pick)) this.pick = ts[0]?.key ?? '';
    const T = ts.find((t) => t.key === this.pick);
    const scroll = P.scrollTop;
    P.replaceChildren();
    P.append(el('h3', {}, '🎞 Scene animation', el('span', { class: 'muted' }, 'lights and cameras keyed over time')));
    if (!ts.length) {
      P.append(el('p', { class: 'muted' }, 'No lights or cameras in this scene. Add one in Edit world (+ Add) or ask the assistant (addLight / placeObject { type: "camera" }).'));
      return;
    }
    P.append(el('div', { class: 'row' }, el('label', {}, 'Subject '), el('select', { title: 'The light or camera to key', onchange: (e) => ((this.pick = e.target.value), (this.t = 0), this.refresh()) }, ...ts.map((t) => el('option', { value: t.key, selected: t.key === this.pick }, `${t.kind === 'light' ? '💡' : '🎥'} ${t.node.params?.name ?? (t.kind === 'light' ? 'Light' : 'Camera')} #${t.id + 1}`)))));
    const timeRow = el('div', { class: 'row' }, el('label', {}, 'Time (s) '), el('input', { type: 'number', min: 0, step: 0.1, value: r2(this.t), style: 'width:80px', oninput: (e) => ((this.t = Math.max(0, +e.target.value || 0)), this.syncPreview(), this.updateAt(T?.node)) }));
    P.append(timeRow);
    if (!T) return;

    if (T.kind === 'light') {
      const node = T.node;
      const keys = lightKeys(node);
      P.append(
        el('div', { class: 'row' },
          el('button', { title: 'Record the light’s current values as a key at this time', onclick: () => this.addKey(node) }, '＋ Add key here'),
          el('button', { title: 'Remove the key nearest this time (within 0.05 s)', onclick: () => this.removeKey(node) }, '✕ Remove key here'),
        ),
      );
      this.atEl = el('p', { class: 'muted small' });
      this.updateAt(node);
      P.append(this.atEl);
      const pv = el('label', {}, el('input', { type: 'checkbox', checked: this.previewOn, onchange: (e) => ((this.previewOn = e.target.checked), this.syncPreview()) }), ' Preview this time in the view');
      P.append(el('div', { class: 'row' }, pv, el('input', { type: 'range', min: 0, max: Math.max(1, Math.ceil(lightDuration(node))), step: 0.05, value: this.t, style: 'flex:1', oninput: (e) => ((this.t = +e.target.value), this.syncPreview(), this.updateAt(node)) })));
      const f = el('div', { class: 'row' }, el('button', { title: 'Key the light’s strength, colour, reach, cone and aim at this time', onclick: () => this.addKey(node, this.editValues()) }, 'Add key with values below'));
      P.append(f, this.valueInputs());
      P.append(el('p', { class: 'muted small' }, keys.length ? `${keys.length} key${keys.length > 1 ? 's' : ''}:` : 'No keys yet: the light keeps its parameters.'));
      for (const k of keys) {
        P.append(el('div', { class: 'row' }, el('span', { class: 'small' }, keyLine(k)), el('button', { title: 'Remove this key', onclick: () => this.removeKeyAt(node, k.t) }, '✕')));
      }
    } else {
      const node = T.node;
      const keys = node.keys ?? [];
      P.append(el('p', { class: 'muted small' }, 'A camera’s move is keyed from its view: stand at the view you want and record it here. Its move type becomes “keys”.'));
      P.append(el('div', { class: 'row' }, el('button', { title: 'Record the current view as a camera key at this time (as the Movie timeline does)', onclick: () => this.keyCamera(T) }, '＋ Key camera here')));
      P.append(el('p', { class: 'muted small' }, keys.length ? `${keys.length} key${keys.length > 1 ? 's' : ''}:` : 'No keys yet.'));
      for (const k of keys) {
        P.append(el('div', { class: 'row' }, el('span', { class: 'small' }, `${r2(k.t)} s${k.pos ? ` · at ${k.pos.map(r2).join(', ')}` : ''}${k.target ? ` · looks at ${k.target.map(r2).join(', ')}` : ''}`), el('button', { title: 'Remove this key', onclick: () => this.removeKeyAt(node, k.t) }, '✕')));
      }
    }
    P.scrollTop = scroll;
  }

  /** The light's values at the pane's time, in a line (no rebuild of the pane: the slider keeps its drag). */
  updateAt(node) {
    if (!this.atEl || !node) return;
    const sl = sampleLight(node, this.t);
    const now = { ...node.params, ...sl };
    this.atEl.textContent = `At ${r2(this.t)} s: strength ${r2(now.intensity ?? 0)}, colour ${now.colour ?? '#ffffff'}, reach ${r2(now.range ?? 18)} m, cone ${r2(now.cone ?? 50)}°`;
  }

  editValues() {
    this.vals ??= {};
    return this.vals;
  }

  valueInputs() {
    const v = this.editValues();
    const row = el('div', { class: 'row' });
    const add = (k, label, type = 'number', extra = {}) => {
      const inp = el('input', { type, ...extra, placeholder: label, title: label, value: v[k] ?? '', style: 'width:90px', oninput: (e) => ((v[k] = type === 'number' && e.target.value !== '' ? +e.target.value : e.target.value || undefined)) });
      row.append(inp);
    };
    add('intensity', 'Strength', 'number', { min: 0, max: 200, step: 0.5 });
    add('colour', 'Colour #rrggbb', 'text');
    add('range', 'Reach m', 'number', { min: 1, max: 200, step: 0.5 });
    add('cone', 'Cone °', 'number', { min: 2, max: 160, step: 1 });
    row.append(el('span', { class: 'muted small' }, 'empty: the light’s own value'));
    return row;
  }

  addKey(node, patch = {}) {
    this.ed.snapshot();
    node.keys = addLightKey(node, this.t, patch && typeof patch === 'object' && !('target' in patch) ? patch : {});
    this.ed.rebuild();
    this.syncPreview();
    this.refresh();
  }

  removeKeyAt(node, t) {
    this.ed.snapshot();
    node.keys = removeLightKey(node, t);
    this.ed.rebuild();
    this.syncPreview();
    this.refresh();
  }

  removeKey(node) {
    const k = lightKeys(node).slice().sort((a, b) => Math.abs(a.t - this.t) - Math.abs(b.t - this.t))[0];
    if (!k || Math.abs(k.t - this.t) > 0.051) return;
    this.removeKeyAt(node, k.t);
  }

  keyCamera(T) {
    const cin = this.ed.cinema;
    if (!cin?.setKeyHere) return;
    const was = this.ed.sel;
    this.ed.sel = T.id;
    cin.t = this.t;
    cin.setKeyHere();
    // (the selection back where it was: its properties and the outliner as they were)
    this.ed.select(was);
    this.refresh();
  }
}

export { LIGHT_KEY_FIELDS };
