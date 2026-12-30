/**
 * The Rig's VFX pane (✨ VFX): particle effect shaders (rig/vfx.js), previewed live in a small
 * canvas, with their property settings and an animation pane (keys of their values over time).
 * Effects are kept in the browser (loadVfxLibrary / saveVfxLibrary); the assistant tools
 * listVfx / setVfx / keyVfx edit the same library.
 *
 * On the stage (FEAT-365, light painting): an effect fixed to a bone of the figure or a held prop's tip
 * follows his animation on the Rig's stage (rig/vfxStage.js), with its light trail (rig/vfxTrail.js):
 * its lifetime (or until cleared), width, colours, glow, fade, the stage dark; 🖌 Light painting sets
 * it all at once; 🧹 Clears the trails.
 *
 * WP-LIGHTPAINT2: a held prop's tip is read from the 📦 object in that hand (rig/vfxStage.js heldTip: its file's tip
 * node, else its bounds), the fixed tip only while the hand is empty; *In Play and films* puts the effect on the men in
 * the world too (everyone, or the men named: o.man() the Rig's selected man, his name offered; rig/vfxWorld.js).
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
import { VFX_ATTACH_BONES, VFX_PROPS, LIGHT_PAINT, TRAIL_SPEC, TRAIL_NUMERIC, TRAIL_FADES, normalizeAttach, normalizeTrail, normalizeWorld, defaultTrail, lightPaintPreset } from './vfxTrail.js';
import { rigVfxLayer, attachSource } from './vfxStage.js';
import { worldVfxLayer } from './vfxWorld.js';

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
    // (the Rig's selected man: his figure for where a prop's tip is read from, his name for In Play and films)
    this.man = typeof o.man === 'function' ? o.man : () => null;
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
      const tr = k.trail ? ` · trail ${Object.entries(k.trail).map(([f, v]) => `${f} ${typeof v === 'number' ? r2(v) : v}`).join(', ')}` : '';
      const vals = VFX_PARAM_KEYS.filter((f) => k[f] !== undefined).map((f) => `${f} ${typeof k[f] === 'number' ? r2(k[f]) : k[f]}`).join(', ') + tr;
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
    this.renderStage(P, D);
    P.append(el('p', { class: 'muted small' }, 'Changes are saved in this browser. The assistant can read the list (listVfx), change effects (setVfx) and add keys (keyVfx).'));
    this.buildPreview();
    this.updateShader();
    this.tLabel.textContent = `${r2(this.t)} s`;
  }

  /** FEAT-365: on the stage (fixed to a bone or a held prop's tip) and its light trail. */
  renderStage(P, D) {
    P.append(el('h4', {}, 'On the stage · light painting'));
    const A = D.attach ?? null;
    const cur = A ? (A.prop ? `prop:${A.prop}` : `bone:${A.bone}`) : '';
    const opts = [el('option', { value: '', selected: !cur }, 'Not on the stage (preview only)')];
    for (const b of VFX_ATTACH_BONES) opts.push(el('option', { value: `bone:${b}`, selected: cur === `bone:${b}` }, `Bone: ${b}`));
    for (const p of VFX_PROPS) opts.push(el('option', { value: `prop:${p}`, selected: cur === `prop:${p}` }, `Held: ${LIGHT_PAINT.props[p].label}`));
    const row = el('div', { class: 'row' }, el('label', { class: 'small' }, 'Fixed to '), el('select', { 'data-id': 'vfxAttach', title: 'Where the effect is fixed on the figure: a bone (a hand…) or a held prop\'s tip; it follows his animation', onchange: (e) => this.setAttachTo(e.target.value) }, ...opts));
    if (A?.bone && LIGHT_PAINT.fingertip[A.bone] && !A.prop) row.append(el('button', { title: 'At the tip of his fingers', onclick: () => this.setAttach({ offset: LIGHT_PAINT.fingertip[A.bone] }) }, '☝ Fingertip'));
    P.append(row);
    if (A) {
      const off = el('div', { class: 'row' }, el('span', { class: 'small' }, 'Offset (m, in the bone\'s frame) '));
      A.offset.forEach((v, i) => off.append(el('input', { type: 'number', step: 0.01, min: -2, max: 2, value: v, style: 'width:4.5em', title: 'xyz'[i], onchange: (e) => { const o = [...A.offset]; o[i] = +e.target.value; this.setAttach({ offset: o }); } })));
      P.append(off);
      if (A.prop) {
        // (where its tip is read from on the selected man: the 📦 object in that hand, carried or the bench's (WP-BENCHTIP), or the fixed tip)
        const fig = this.man()?.fig ?? null;
        const src = fig ? attachSource(fig, A) : null;
        P.append(el('p', { class: 'muted small', 'data-id': 'vfxTipFrom' }, src === 'object' ? 'Its tip: the 📦 object in his hand, carried or held from the bench (its file\'s tip, or the far end of its bounds).' : `Its tip: a fixed point in the hand's frame (no 📦 object in his ${A.bone === 'handL' ? 'left' : 'right'} hand: give him one in Gear & loadout › Props from 📦 Objects, or let him grab an object of the bench).`));
      }
      this.renderWorld(P, D);
    }
    const T = D.trail ?? null;
    P.append(el('div', { class: 'row' },
      el('label', { class: 'small', title: 'A ribbon recording where the effect went: kept as a long exposure would' }, el('input', { type: 'checkbox', 'data-id': 'vfxTrailOn', checked: !!T, onchange: (e) => this.setTrailWhole(e.target.checked ? defaultTrail(false) : null) }), ' Light trail'),
      el('button', { 'data-id': 'vfxLightPaint', title: 'Light painting: on his right fingertip, a glowing trail kept until cleared, the stage dark (src/files/rules/lightPaint.json)', onclick: () => this.applyLightPaint() }, '🖌 Light painting'),
      el('button', { 'data-id': 'vfxClearTrails', title: 'Clear the trails on the stage', onclick: () => this.clearTrails() }, '🧹 Clear trails')));
    if (!T) return;
    const g = el('div', { class: 'vfxGrid' });
    g.append(el('label', { class: 'small', title: 'Painting (keyed off: the pen lifted)' }, 'Painting', el('input', { type: 'checkbox', checked: T.on, onchange: (e) => this.setTrail('on', e.target.checked) })));
    for (const k of TRAIL_NUMERIC) {
      const sp = TRAIL_SPEC[k];
      g.append(el('label', { class: 'small', title: sp.label }, sp.label, el('input', { type: 'range', min: sp.min, max: sp.max, step: sp.step, value: T[k], oninput: (e) => this.setTrail(k, +e.target.value) })));
    }
    g.append(el('label', { class: 'small' }, 'Colour', el('input', { type: 'color', value: T.colour, oninput: (e) => this.setTrail('colour', e.target.value) })));
    g.append(el('label', { class: 'small', title: 'At the end of its life (kept until cleared: at its oldest point)' }, 'Colour at its end', el('input', { type: 'color', value: T.colour2, oninput: (e) => this.setTrail('colour2', e.target.value) })));
    g.append(el('label', { class: 'small', title: 'age: it fades as it ages; none: as bright till it goes (a long exposure)' }, 'Fade', el('select', { onchange: (e) => this.setTrail('fade', e.target.value, true) }, ...TRAIL_FADES.map((v) => el('option', { value: v, selected: v === T.fade }, v)))));
    g.append(el('label', { class: 'small', title: 'The stage dimmed while it paints (the long exposure\'s dark room)' }, 'Dark stage', el('input', { type: 'checkbox', checked: T.dark, onchange: (e) => this.setTrail('dark', e.target.checked) })));
    P.append(g);
    P.append(el('p', { class: 'muted small' }, 'Play a clip on the transport: the trail follows. ＋ Add key also keys the trail (painting on or off, width, glow, colours). For a still: let it paint, pause, then take the picture or record a film.'));
  }

  /** WP-LIGHTPAINT2: In Play and films (rig/vfxWorld.js): off, everyone, or the men named (the selected man's name offered). */
  renderWorld(P, D) {
    const W = D.world ?? null;
    const nm = String(this.man()?.name ?? '').trim();
    const cur = !W ? '' : W.all ? 'all' : 'names';
    const opts = [
      el('option', { value: '', selected: !cur }, 'The Rig\'s stage only'),
      el('option', { value: 'all', selected: cur === 'all' }, D.attach?.prop ? 'Everyone holding a 📦 object there' : 'Everyone'),
    ];
    if (W?.names) opts.push(el('option', { value: 'names', selected: true }, `Named: ${W.names.join(', ')}`));
    if (nm && !W?.names?.some((s) => s.toLowerCase() === nm.toLowerCase())) opts.push(el('option', { value: 'man' }, `${W?.names ? '＋ ' : ''}${nm} (the selected man)`));
    P.append(el('div', { class: 'row' }, el('label', { class: 'small' }, 'In Play and films '),
      el('select', { 'data-id': 'vfxWorld', title: 'Also on the men in Play and in a film\'s world scene: everyone, or the men of these names (an agent\'s name)', onchange: (e) => this.setWorldTo(e.target.value) }, ...opts)));
    if (W?.names) P.append(el('div', { class: 'row' }, el('span', { class: 'small' }, 'Names '),
      el('input', { type: 'text', 'data-id': 'vfxWorldNames', value: W.names.join(', '), title: 'The men it is on (their names, comma separated)', onchange: (e) => this.setWorld({ names: e.target.value.split(',') }) })));
  }

  setWorldTo(v) {
    const D = this.cur();
    if (!D) return;
    const nm = String(this.man()?.name ?? '').trim();
    if (v === 'all') this.setWorld({ all: true });
    else if (v === 'man') this.setWorld({ names: [...(D.world?.names ?? []), nm] });
    else if (v === 'names') this.setWorld(D.world);
    else this.setWorld(null);
  }

  setWorld(w) {
    const D = this.cur();
    if (!D) return;
    const W = normalizeWorld(w);
    if (W && D.attach) D.world = W;
    else delete D.world;
    this.save();
    this.render();
  }

  setAttachTo(v) {
    const D = this.cur();
    if (!D) return;
    // (off the stage: off the world too)
    if (!v) {
      delete D.attach;
      delete D.world;
    }
    else {
      const [k, name] = v.split(':');
      // (a hand: at his fingertip, as light painting wants; any other bone: at the bone)
      const off = k === 'bone' && LIGHT_PAINT.fingertip[name] ? LIGHT_PAINT.fingertip[name] : [0, 0, 0];
      D.attach = normalizeAttach(k === 'prop' ? { prop: name, offset: [0, 0, 0] } : { bone: name, offset: off });
    }
    this.save();
    this.render();
    this.startLoop();
  }

  setAttach(patch) {
    const D = this.cur();
    if (!D?.attach) return;
    D.attach = normalizeAttach({ ...D.attach, ...patch });
    this.save();
    this.render();
    this.startLoop();
  }

  setTrailWhole(T) {
    const D = this.cur();
    if (!D) return;
    if (T) D.trail = normalizeTrail(T);
    else delete D.trail;
    this.save();
    this.render();
    this.startLoop();
  }

  /** One trail setting (live: the pane not drawn again, as a slider moves). */
  setTrail(k, v, redraw = false) {
    const D = this.cur();
    if (!D?.trail) return;
    D.trail = normalizeTrail({ ...D.trail, [k]: v });
    this.save();
    if (redraw) {
      this.render();
      this.startLoop();
    }
  }

  /** 🖌 Light painting: this effect on his right fingertip, its particles and trail the preset's, the stage dark. */
  applyLightPaint() {
    const D = this.cur();
    if (!D) return;
    const L = lightPaintPreset();
    D.params = normalizeVfx({ ...D, params: L.params }).params;
    D.attach = L.attach;
    D.trail = L.trail;
    this.save();
    this.clearTrails();
    this.render();
    this.startLoop();
  }

  clearTrails() {
    rigVfxLayer()?.clear();
    worldVfxLayer()?.clear();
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
