import * as THREE from 'three';
import { h as el, slider } from '../ui/dom.js';
import { HairGuideOverlay } from '../operator/hairGuideOverlay.js';
import { GUIDE_EDIT, GUIDE_SECTIONS, normalizeGuideEdits } from '../sim/hairGuideEdits.js';
import { rgbHex } from '../sim/groom.js';

/**
 * The strands' editor (FEAT-374, WP-HAIRSTRAND): his hair's guide strands drawn as an overlay on his head
 * (operator/hairGuideOverlay.js), picked and tweaked there: grab a point and drag it (Move: the strand's polyline), pull a
 * strand out or in along itself (Lengthen), the strands round the picked one with it (the clump's radius); its thickness,
 * cross-section (flat, round, ribbon), a step longer or shorter, reset; ⇋ Mirror (WP-HAIRSTRAND2: each edit made on the
 * strands across the head's middle too). Short hair has guides too (WP-HAIRSTRAND2: hairBuild.js shortGuideArrays: combing or
 * lengthening them combs and lengthens the shells round them). Saved with his groom (its `guides`). The Rig's
 * Groom tab shows it as its 🧵 Strands block (rig/groomPanel.js); the face lab (human.html) as its own panel
 * (mountStrandPanel), the groom saved to and read from a file there.
 *
 * strandEditTab(env) → { overlay, get on, setOn(b), draw(container), down(ray) → bool, move(ray), up(), close() }.
 *   env: { fig, scene, camera, viewH() (the view's pixels high), edits() (the groom's edits now: default his hair's looks'),
 *   apply(edits) (the edits drawn and kept: default fig.hair.setGuides), changed() (after each change: a readout) }.
 * mountStrandPanel({ fig, scene, camera, canvas, bar }) → the face lab's: a 🧵 Strands button on its bar, the panel, the
 *   pointer on the canvas (a pick takes it from the orbit), { tab, groom(), load(groom), save(), open(o) } (open: the panel
 *   shown, o { mirror, pick (a guide's index) }; human.html &strands=1&mirror=1&strandPick=N).
 */
export function strandEditTab(env) {
  let ov = null, on = false, raf = 0, box = null;
  const viewH = () => env.viewH?.() ?? (typeof innerHeight !== 'undefined' ? innerHeight : 800);
  const pxAngle = () => (env.camera?.isPerspectiveCamera ? (2 * Math.tan((env.camera.fov * Math.PI) / 360)) / Math.max(1, viewH()) : 0);
  const apply = (E) => (env.apply ? env.apply(E) : env.fig.hair?.setGuides(E));
  const make = () => {
    ov ??= new HairGuideOverlay(env.fig, env.scene, { edits: env.edits?.() ?? undefined, onChange: (E, done) => done && (apply(E), env.changed?.(), draw()) });
    return ov;
  };
  const loop = () => {
    raf = 0;
    if (!on || !ov) return;
    ov.follow(env.camera, viewH());
    raf = requestAnimationFrame(loop);
  };
  const api = {
    get overlay() {
      return ov;
    },
    get on() {
      return on;
    },
    /** The overlay shown (his guides read again) or hidden. */
    setOn(b) {
      on = !!b;
      if (on) {
        make();
        // (the groom's edits as they are now: another tab or a load may have changed them)
        if (env.edits) ov.edits = normalizeGuideEdits(env.edits()) ?? [];
        ov.refresh();
        ov.group.visible = true;
        if (!raf && typeof requestAnimationFrame !== 'undefined') raf = requestAnimationFrame(loop);
      } else if (ov) ov.group.visible = false;
      draw();
      return on;
    },
    /** The pointer down: a guide's point picked (a drag begins) or not (false: the caller's own, the orbit or a brush). */
    down(ray) {
      if (!on || !ov) return false;
      const r = ov.down(ray, pxAngle());
      if (r) draw();
      return r;
    },
    move(ray) {
      if (on && ov?.drag) ov.move(ray);
    },
    up() {
      if (!ov?.drag) return false;
      ov.up();
      draw();
      return true;
    },
    draw: (c) => ((box = c), draw()),
    close() {
      on = false;
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
      ov?.dispose();
      ov = null;
    },
  };
  const btn = (label, fn, title = '', pressed = false, id = '') => {
    const b = el('button', { type: 'button', className: pressed ? 'on' : '', textContent: label, title });
    if (id) b.dataset.id = id;
    b.addEventListener('click', fn);
    return b;
  };
  function draw() {
    if (!box) return;
    box.replaceChildren();
    box.append(el('div', { className: 'row' }, btn(on ? '🧵 Strands: shown' : '🧵 Edit strands', () => api.setOn(!on), 'His hair\'s guide strands drawn over his head, to pick and tweak: drag a strand\'s point to move it, or pull it longer', on, 'strandsOn')));
    if (!on || !ov) return;
    if (!ov.guides.length) {
      box.append(el('p', { className: 'hint', textContent: 'No guide strands: he has no hair on his scalp (or it is not made yet). Choose a style above.' }));
      return;
    }
    const I = ov.info();
    box.append(el('div', { className: 'row' },
      btn('✥ Move', () => (ov.setMode('move'), draw()), 'Drag a strand\'s point: its polyline moved there, the tip with it, the points before it by their share', ov.mode === 'move', 'strandMove'),
      btn('↕ Lengthen', () => (ov.setMode('length'), draw()), 'Drag a strand out along itself: as much longer (in: shorter)', ov.mode === 'length', 'strandLength'),
    ));
    const R = GUIDE_EDIT.clump.radius;
    // (WP-HAIRSTRAND2: the mirror switch, as the brushes' symmetry)
    const mir = el('input', { type: 'checkbox', checked: ov.mirror });
    mir.dataset.id = 'strandMirror';
    mir.addEventListener('change', () => (ov.setMirror(mir.checked), draw()));
    box.append(el('label', { className: 'sl ag', title: 'Each edit made on the strands across the middle of his head too (left to right)' }, el('span', { textContent: '⇋ Mirror' }), mir));
    box.append(slider('Clump (mm)', { value: Math.round(ov.radius * 1000), min: R[0] * 1000, max: R[1] * 1000, step: 1, id: 'strandRadius', live: false, commit: true, title: 'The strands whose roots are this near the picked one\'s edited with it (0: the one alone)' }, (v) => (ov.setRadius(v / 1000), draw())));
    box.append(el('p', { className: 'hint', textContent: I ? `Strand ${I.gi}: ${(I.len * 100).toFixed(1)} cm (× ${I.k.toFixed(2)}), width × ${I.w.toFixed(2)}, ${I.x}; ${I.clump} in its clump${I.mirrored ? ` (+ ${I.mirrored} mirrored)` : ''} · ${ov.edits.length} edited` : `${ov.guides.length} strands · ${ov.edits.length} edited · click one on his head to pick it` }));
    if (!I) return;
    const W = GUIDE_EDIT.width;
    box.append(slider('Thickness ×', { value: I.w, min: W[0], max: W[1], step: 0.05, id: 'strandWidth', live: false, commit: true, show: (v) => v.toFixed(2), title: 'The picked clump\'s cards as much wider (thicker) or narrower' }, (v) => ov.setWidth(v)));
    const sec = el('select');
    sec.dataset.id = 'strandSection';
    for (const k of GUIDE_SECTIONS) sec.add(new Option(GUIDE_EDIT.sections[k].label ?? k, k, false, k === I.x));
    sec.addEventListener('change', () => ov.setSection(sec.value));
    box.append(el('label', { className: 'sl ag', title: 'The picked clump\'s cross-section: flat (the cards along the head), round (crossed cards), ribbon (a wider band twisting along it)' }, el('span', { textContent: 'Cross-section' }), sec));
    const colIn = el('input', { type: 'color', value: I.c ?? (I.root ? rgbHex(I.root) : '#3b2a1a') });
    colIn.dataset.id = 'strandColour';
    colIn.addEventListener('change', () => (ov.setColour(colIn.value), draw()));
    box.append(el('label', { className: 'sl ag', title: 'The picked clump\'s colour (root and tip)' }, el('span', { textContent: 'Colour' }), colIn));
    box.append(el('div', { className: 'row' },
      btn('＋ Longer', () => ov.lengthen(1.2), 'The picked clump a fifth longer', false, 'strandLonger'),
      btn('－ Shorter', () => ov.lengthen(1 / 1.2), 'The picked clump a sixth shorter', false, 'strandShorter'),
      btn('↺ Reset', () => ov.reset(), 'The picked clump as grown', false, 'strandReset'),
      btn('↺ All', () => ov.resetAll(), 'Every strand as grown', false, 'strandResetAll'),
      btn('↶', () => ov.undo(), 'Undo', false, 'strandUndo'),
      btn('↷', () => ov.redo(), 'Redo', false, 'strandRedo'),
    ));
  }
  return api;
}

/** The face lab's strands panel: a 🧵 Strands button on its bar, the panel below it, the pointer's picks on the canvas. */
export function mountStrandPanel({ fig, scene, camera, canvas, bar }) {
  const panel = el('div', { style: 'position:fixed;right:8px;top:50%;transform:translateY(-50%);width:280px;background:#202327ee;border:1px solid #444;border-radius:6px;padding:8px;display:none;color:#ddd;font:12px system-ui' });
  panel.dataset.id = 'strandPanel';
  const strandHandle = el('div', { style: 'cursor:move;padding:2px 4px;margin:-8px -8px 6px -8px;background:#2a2e33;border-bottom:1px solid #444;border-radius:6px 6px 0 0;user-select:none;font-weight:bold;display:flex;justify-content:space-between;align-items:center' });
  const strandTitle = el('span', { textContent: 'Strands' });
  const strandClose = el('button', { textContent: '×', style: 'border:none;background:transparent;color:#ddd;cursor:pointer;font-size:16px;line-height:1' });
  strandClose.addEventListener('click', () => { panel.style.display = 'none'; tab.setOn(false); });
  strandHandle.append(strandTitle, strandClose);
  panel.append(strandHandle);
  let strandDragging = false, strandOff = { x: 0, y: 0 };
  strandHandle.addEventListener('mousedown', (e) => {
    strandDragging = true;
    const r = panel.getBoundingClientRect();
    strandOff.x = e.clientX - r.left;
    strandOff.y = e.clientY - r.top;
    panel.style.transform = 'none';
    panel.style.left = r.left + 'px';
    panel.style.top = r.top + 'px';
    e.preventDefault();
  });
  document.addEventListener('mousemove', (e) => {
    if (!strandDragging) return;
    panel.style.left = (e.clientX - strandOff.x) + 'px';
    panel.style.top = (e.clientY - strandOff.y) + 'px';
  });
  document.addEventListener('mouseup', () => (strandDragging = false));
  const box = el('div');
  const tab = strandEditTab({ fig, scene, camera, viewH: () => canvas.clientHeight || innerHeight });
  const groom = () => fig.hair?.looks?.groom ?? fig.looks?.groom ?? null;
  const load = (g) => {
    const L = { ...(fig.hair?.looks ?? fig.looks ?? {}), groom: g ?? undefined };
    fig.looks = L;
    fig.hair?.set(L);
    if (tab.overlay) (tab.overlay.edits = g?.guides ?? []), tab.overlay.refresh();
    tab.draw(box);
  };
  const save = () => {
    const a = el('a', { download: 'groom.json', href: URL.createObjectURL(new Blob([JSON.stringify(groom() ?? { v: 1 }, null, 1)], { type: 'application/json' })) });
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  const file = el('input', { type: 'file', accept: '.json,application/json', style: 'display:none' });
  file.addEventListener('change', async () => {
    const f = file.files?.[0];
    if (f) load(JSON.parse(await f.text()));
    file.value = '';
  });
  const files = el('div', { className: 'row', style: 'margin-top:6px;display:flex;gap:4px' });
  const fb = (t, fn, title, id) => {
    const b = el('button', { textContent: t, title });
    b.dataset.id = id;
    b.addEventListener('click', fn);
    return b;
  };
  files.append(fb('💾 Save groom', save, 'His groom, the strands edited with it, to a file (groom.json)', 'strandSave'), fb('📂 Load groom', () => file.click(), 'A groom from a file on him', 'strandLoad'), file);
  panel.append(box, files);
  document.body.append(panel);
  const b = el('button', { textContent: '🧵 Strands', title: 'His hair\'s guide strands as an overlay: pick and tweak them (move their points, lengthen them, thickness, cross-section), saved with his groom' });
  b.dataset.id = 'faceStrands';
  b.addEventListener('click', () => {
    const show = panel.style.display === 'none';
    panel.style.display = show ? 'block' : 'none';
    tab.setOn(show);
  });
  bar.append(b);
  tab.draw(box);
  // (a pick on a guide takes the pointer from the orbit: the capture phase, before the canvas's own listeners)
  const ray = (e) => {
    const r = canvas.getBoundingClientRect();
    const rc = new THREE.Raycaster();
    rc.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), camera);
    return rc.ray;
  };
  let held = false;
  canvas.addEventListener('pointerdown', (e) => {
    if (!tab.on || !tab.down(ray(e))) return;
    held = true;
    canvas.setPointerCapture(e.pointerId);
    e.stopImmediatePropagation();
  }, { capture: true });
  canvas.addEventListener('pointermove', (e) => {
    if (!held) return;
    tab.move(ray(e));
    e.stopImmediatePropagation();
  }, { capture: true });
  canvas.addEventListener('pointerup', (e) => {
    if (!held) return;
    held = false;
    tab.up();
    e.stopImmediatePropagation();
  }, { capture: true });
  /** The panel shown and the overlay on; o.mirror the mirror switch, o.pick a guide picked (its index). → whether it has guides. */
  const open = (o = {}) => {
    panel.style.display = 'block';
    tab.setOn(true);
    const ov = tab.overlay;
    if (!ov?.guides.length) return false;
    if (o.mirror != null) ov.setMirror(o.mirror);
    if (o.pick != null && o.pick >= 0 && o.pick < ov.guides.length) ov.select(o.pick);
    tab.draw(box);
    return true;
  };
  return { tab, groom, load, save, open, panel };
}
