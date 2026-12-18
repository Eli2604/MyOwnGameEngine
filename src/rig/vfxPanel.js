/**
 * The Rig's VFX pane (✨ VFX): particle effect shaders (rig/vfx.js), previewed live in a small
 * canvas, with their property settings and an animation pane (keys of their values over time).
 * Effects are kept in the browser (loadVfxLibrary / saveVfxLibrary); the assistant tools
 * listVfx / setVfx / keyVfx edit the same library.
 */
import * as THREE from 'three';
import { el } from '../ui/dom.js';
import { editorStage } from '../render/stage.js';
import { registerPane } from '../ui/panes.js';
import {
  VFX_PRESETS, VFX_PARAM_KEYS, VFX_PARAM_SPEC, VFX_NUMERIC, VFX_COLOURS,
  normalizeVfx, createVfx, sampleVfx, addVfxKey, removeVfxKey, vfxShader, vfxId,
  loadVfxLibrary, saveVfxLibrary, ensureVfxLibrary,
} from './vfx.js';

const r2 = (v) => Math.round(v * 100) / 100;
const MAX_POINTS = 600;

function seeds(n = MAX_POINTS) {
  const a = new Float32Array(n * 3);
  let s = 1337;
  const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  for (let i = 0; i < n * 3; i++) a[i] = rnd();
  return a;
}

export class VfxPanel {
  constructor(o = {}) {
    this.storage = o.storage ?? globalThis.localStorage;
    this.lib = ensureVfxLibrary(this.storage);
    this.id = Object.keys(this.lib.items)[0] ?? '';
    this.t = 0;
    this.playing = true;
    this.time = 0;
    this.preview = null;
    this.raf = 0;
    this.canvas = el('canvas', { width: 280, height: 190, class: 'vfxCanvas', title: 'Live preview of the particle shader' });
    this.panel = el('div', { id: 'vfxPanel', class: 'vfxPanel', hidden: true });
    // (inside the Rig's stage: it goes away with it, not left over another mode)
    (o.host?.closest?.('.rigst') ?? document.body).append(this.panel);
    // (a floating pane at first: it does not cover the Rig's properties; it can be docked from its ⠿)
    registerPane(this.panel, { module: 'rig', id: 'vfx', label: 'VFX', side: 'float', sides: ['left', 'right', 'float'], onChange: (hidden) => hidden && this.stopLoop() });
    this.btn = el('button', { class: 'vfxBtn', title: 'VFX: particle effect shaders, their settings and keys over time', onclick: () => this.toggle() }, '✨ VFX');
    (o.host ?? document.body).append(this.btn);
    this.render();
  }

  toggle() {
    this.panel.hidden = !this.panel.hidden;
    if (this.panel.hidden) this.stopLoop();
    else {
      this.render();
      this.startLoop();
    }
  }

  cur() {
    return this.lib.items[this.id] ?? null;
  }

  save() {
    saveVfxLibrary(this.lib, this.storage);
  }

  async select(id) {
    this.id = id;
    this.t = 0;
    this.time = 0;
    await this.render();
    this.startLoop();
  }

  /** Build (or rebuild) the panel's DOM and its preview renderer. */
  async render() {
    const P = this.panel;
    this.stopLoop();
    this.disposePreview();
    P.replaceChildren();
    P.append(el('h3', {}, '✨ VFX', el('span', { class: 'muted' }, 'particle shaders · settings · animation keys')));
    const ids = Object.keys(this.lib.items);
    if (ids.length && !ids.includes(this.id)) this.id = ids[0];
    const D = this.cur();
    const bar = el('div', { class: 'row' });
    bar.append(
      el('select', { title: 'The effect', onchange: (e) => this.select(e.target.value) }, ...ids.map((id) => el('option', { value: id, selected: id === this.id }, this.lib.items[id].name))),
      el('select', { title: 'Preset for a new effect', id: 'vfxPresetNew' }, ...Object.entries(VFX_PRESETS).map(([k, v]) => el('option', { value: k }, v.label))),
      el('button', { title: 'Make a new effect from the preset', onclick: () => this.newEffect() }, '＋ New'),
      D ? el('button', { title: 'Delete this effect', onclick: () => this.deleteEffect() }, '✕') : '',
      el('button', { title: 'Close', onclick: () => this.toggle() }, '✕ Close'),
    );
    P.append(bar);
    if (!D) {
      P.append(el('p', { class: 'muted' }, 'No effects yet: pick a preset and press ＋ New.'));
      return;
    }
    // preview canvas (kept across renders: the WebGL context stays on it)
    P.append(el('div', { class: 'row' }, this.canvas));
    const tl = el('div', { class: 'row' });
    this.tLabel = el('span', { class: 'small' }, '');
    tl.append(
      el('button', { title: 'Play / pause the preview', onclick: () => { this.playing = !this.playing; this.render(); } }, this.playing ? '⏸ Pause' : '▶ Play'),
      el('label', {}, 'Time (s) '),
      el('input', { type: 'range', min: 0, max: Math.max(1, Math.ceil(this.duration(D))), step: 0.05, value: this.t, style: 'flex:1', oninput: (e) => { this.t = +e.target.value; this.time = this.t; this.updateShader(); this.tLabel.textContent = `${r2(this.t)} s`; } }),
      this.tLabel,
    );
    P.append(tl);
    // animation keys
    const krow = el('div', { class: 'row' }, el('button', { title: 'Record the effect’s values now as a key at this time', onclick: () => this.addKey() }, '＋ Add key at time'), el('button', { title: 'Remove all keys (the effect keeps its values)', onclick: () => this.clearKeys() }, 'Clear keys'));
    P.append(el('div', { class: 'row' }, el('strong', {}, 'Animation pane '), el('span', { class: 'muted small' }, `${D.keys.length} key${D.keys.length === 1 ? '' : 's'} · values blend between keys`)));
    P.append(krow);
    for (const k of D.keys) {
      const vals = VFX_PARAM_KEYS.filter((f) => k[f] !== undefined).map((f) => `${f} ${typeof k[f] === 'number' ? r2(k[f]) : k[f]}`).join(', ');
      P.append(el('div', { class: 'row vfxKey' }, el('span', { class: 'small' }, `${r2(k.t)} s: ${vals}`), el('button', { title: 'Remove this key', onclick: () => this.removeKey(k.t) }, '✕')));
    }
    // settings (the sampled values at the preview time, stored as the effect's values)
    P.append(el('h4', {}, 'Settings'));
    const grid = el('div', { class: 'vfxGrid' });
    const now = sampleVfx(D, this.t);
    for (const k of VFX_PARAM_KEYS) {
      const s = VFX_PARAM_SPEC[k];
      const wrap = el('label', { class: 'small', title: s.label }, s.label);
      let inp;
      if (s.options) inp = el('select', { onchange: (e) => this.setParam(k, e.target.value) }, ...s.options.map((v) => el('option', { value: v, selected: v === now[k] }, v)));
      else if (VFX_COLOURS.includes(k)) inp = el('input', { type: 'color', value: now[k], oninput: (e) => this.setParam(k, e.target.value) });
      else inp = el('input', { type: 'range', min: s.min, max: s.max, step: s.step, value: now[k], oninput: (e) => this.setParam(k, +e.target.value, true) });
      wrap.append(inp);
      grid.append(wrap);
    }
    P.append(grid);
    P.append(el('p', { class: 'muted small' }, 'Changes are saved in this browser. The assistant can read the list (listVfx), change effects (setVfx) and add keys (keyVfx).'));
    this.buildPreview();
    this.updateShader();
    this.tLabel.textContent = `${r2(this.t)} s`;
  }

  duration(D) {
    return Math.max(1, ...(D.keys ?? []).map((k) => k.t));
  }

  setParam(k, v, live = false) {
    const D = this.cur();
    if (!D) return;
    D.params[k] = normalizeVfx({ ...D, params: { ...D.params, [k]: v } }).params[k];
    this.save();
    if (live) this.updateShader();
    else {
      this.render();
      this.startLoop();
    }
  }

  addKey() {
    const D = this.cur();
    if (!D) return;
    D.keys = addVfxKey(D, this.t);
    this.save();
    this.render();
    this.startLoop();
  }

  removeKey(t) {
    const D = this.cur();
    if (!D) return;
    D.keys = removeVfxKey(D, t);
    this.save();
    this.render();
    this.startLoop();
  }

  clearKeys() {
    const D = this.cur();
    if (!D) return;
    D.keys = [];
    this.save();
    this.render();
    this.startLoop();
  }

  async newEffect() {
    const pr = this.panel.querySelector('#vfxPresetNew')?.value ?? 'fire';
    const base = VFX_PRESETS[pr] ?? VFX_PRESETS.fire;
    const baseName = base.label.replace(/^\S+\s*/, '');
    let n = Object.keys(this.lib.items).length + 1;
    let d = createVfx(pr, `${baseName} ${n}`);
    d.id = vfxId(d.name, n);
    while (this.lib.items[d.id]) {
      n++;
      d = createVfx(pr, `${baseName} ${n}`);
      d.id = vfxId(d.name, n);
    }
    this.lib.items[d.id] = d;
    this.id = d.id;
    this.save();
    await this.render();
    this.startLoop();
  }

  async deleteEffect() {
    const D = this.cur();
    if (!D) return;
    delete this.lib.items[D.id ?? this.id];
    this.id = Object.keys(this.lib.items)[0] ?? '';
    this.save();
    await this.render();
    this.startLoop();
  }

  /* ---------------- the shader preview ---------------- */
  buildPreview() {
    try {
      if (!this.renderer) {
        // (drawn through the editor's one stage, as the other panels are: render/stage.js)
        this.renderer = editorStage().view({ canvas: this.canvas, grade: false, env: false }).renderer;
        this.renderer.setSize(280, 190);
        this.scene = new THREE.Scene();
        this.scene.background = new THREE.Color(0x0d1117);
        this.cam = new THREE.PerspectiveCamera(50, 280 / 190, 0.05, 100);
        this.cam.position.set(0, 0.8, 6);
        this.cam.lookAt(0, 0.4, 0);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(MAX_POINTS * 3), 3));
      g.setAttribute('aSeed', new THREE.BufferAttribute(seeds(), 3));
      g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1, 0), 50);
      const mat = new THREE.ShaderMaterial({ uniforms: vfxShader(sampleVfx(this.cur(), this.t)).uniforms, vertexShader: '', fragmentShader: '', transparent: true, depthWrite: false });
      this.points = new THREE.Points(g, mat);
      this.scene.add(this.points);
      this.previewTime = 0;
    } catch {
      this.renderer = null;
    }
  }

  disposePreview() {
    if (this.points) {
      this.scene?.remove(this.points);
      this.points.geometry.dispose();
      this.points.material.dispose();
      this.points = null;
    }
  }

  updateShader() {
    const D = this.cur();
    if (!D || !this.points) return;
    const at = sampleVfx(D, this.t);
    const S = vfxShader(at);
    const M = this.points.material;
    M.vertexShader = S.vertexShader;
    M.fragmentShader = S.fragmentShader;
    M.blending = S.blend === 'additive' ? THREE.AdditiveBlending : THREE.NormalBlending;
    M.needsUpdate = true;
    for (const [k, u] of Object.entries(S.uniforms)) {
      // (the preview's own clock keeps running: a value change does not jump it back to 0)
      if (k === 'uTime') continue;
      if (M.uniforms[k]) M.uniforms[k].value = u.value;
      else M.uniforms[k] = u;
    }
    if (M.uniforms.uTime) M.uniforms.uTime.value = this.time;
    this.points.geometry.setDrawRange(0, Math.max(1, Math.min(MAX_POINTS, Math.round(at.rate))));
  }

  startLoop() {
    if (this.raf || !this.renderer || !this.points) return;
    let last = performance.now();
    const tick = (now) => {
      this.raf = 0;
      if (this.panel.hidden || !this.renderer || !this.points) return;
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      if (this.playing) this.time += dt;
      this.points.material.uniforms.uTime.value = this.time;
      this.renderer.render(this.scene, this.cam);
      this.raf = requestAnimationFrame(tick);
    };
    this.raf = requestAnimationFrame(tick);
  }

  stopLoop() {
    if (this.raf) cancelAnimationFrame(this.raf);
    this.raf = 0;
  }
}

/** Make the Rig's VFX button and pane (rig/stage.js calls it once). */
export function mountVfxPanel(o = {}) {
  return new VfxPanel(o);
}
