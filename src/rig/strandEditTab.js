import * as THREE from 'three';
import { h as el, slider } from '../ui/dom.js';
import { HairGuideOverlay } from '../operator/hairGuideOverlay.js';
import { GUIDE_EDIT, GUIDE_SECTIONS, normalizeGuideEdits, withGuideEdit, guideZone } from '../sim/hairGuideEdits.js';
import { rgbHex } from '../sim/groom.js';
import { humanAgentNames, agentLooksOf, saveLooksToAgent } from '../ai/agentLooksSave.js';
import { EXPORT_LABEL, exportTitle, exportFile as handOver } from '../ui/projectSave.js';

/**
 * The strands' editor (FEAT-374, WP-HAIRSTRAND): his hair's guide strands drawn as an overlay on his head
 * (operator/hairGuideOverlay.js), picked and tweaked there: grab a point and drag it (Move: the strand's polyline), pull a
 * strand out or in along itself (Lengthen), the strands round the picked one with it (the clump's radius); its thickness,
 * cross-section (flat, round, ribbon), a step longer or shorter, reset; ⇋ Mirror (WP-HAIRSTRAND2: each edit made on the
 * strands across the head's middle too). Short hair has guides too (WP-HAIRSTRAND2: hairBuild.js shortGuideArrays: combing or
 * lengthening them combs and lengthens the shells round them). Saved with his groom (its `guides`). The Rig's
 * Groom tab shows it as its 🧵 Strands block (rig/groomPanel.js); the face lab (human.html) as its own panel
 * (mountStrandPanel). WP-FACEEDIT (the user's answer 384/387: "make uniform"): the face lab saves the groom as the Rig does,
 * into a person of the Rig's library (ai/agentLooksSave.js: 💾 Save to agent, 📂 From agent, &agent=<name>; then every change
 * kept in him at once, as the Rig's autosave), so an edit made on either page is read back on the other; a file (⇩ Export,
 * 📂 Import groom.json) only an extra.
 *
 * strandEditTab(env) → { overlay, get on, setOn(b), draw(container), down(ray) → bool, move(ray), up(), load(edits), close() }.
 *   env: { fig, scene, camera, viewH() (the view's pixels high), edits() (the groom's edits now: default his hair's looks'),
 *   apply(edits) (the edits drawn and kept: default fig.hair.setGuides), changed() (after each change: a readout), undo() / redo()
 *   (WP-BARBER: the Groom tab's one history; none: the overlay's own) }.
 * mountStrandPanel({ fig, scene, camera, canvas, bar, agent, looks, applyLooks, storage }) → the face lab's: a 🧵 Strands
 *   button on its bar, the panel, the pointer on the canvas (a pick takes it from the orbit), { tab, groom(), load(groom),
 *   save(name) (into the agent: his groom and looks()'s, e.g. his face), fromAgent(name) (his groom on, applyLooks(his looks)),
 *   touch() (a change: kept in the agent bound), agent (the one bound), exportFile(), open(o) } (agent: the one bound at
 *   start, &agent=<name>; storage: the library's, default localStorage; open: the panel
 *   shown, o { mirror, pick (a guide's index), zone }; human.html &strands=1&mirror=1&strandPick=N).
 * WP-BEARDGROOM (FEAT-374, the user's answers 653-654): the hair painted on his face has guides too (the beard and its
 * painted zones, the brows: hairCards.js faceGuideArrays), edited the same way: longer (past the painted 8 cm cap a beard
 * hangs as cards over the neck and chest), combed, thicker; Show picks one zone's guides (scalp, beard, brows);
 * lengthenZone(zone, k) every guide of a zone × k (human.html &beardLong=k, &browLong=k), &strandZone=beard the zone shown.
 * WP-MOUSTACHE (FEAT-513): the moustache a zone of its own (Show › Moustache), edited as the beard; lengthenZone(zone, k, to)
 * with to (m): every guide of the zone made that long (human.html &moustacheLong=<cm>).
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
    /** (WP-BARBER) The edits as saved put back (the Groom tab's one history): the overlay's, its own undo dropped. */
    load(E) {
      if (ov) {
        ov.edits = normalizeGuideEdits(E) ?? [];
        ov.undoS = [];
        ov.redoS = [];
        if (on) ov.refresh();
      }
      draw();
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
      box.append(el('p', { className: 'hint', textContent: 'No guide strands: he has no hair on his scalp, beard or brows (or it is not made yet). Choose a style above, or paint where hair grows.' }));
      return;
    }
    const I = ov.info();
    box.append(el('div', { className: 'row' },
      btn('✥ Move', () => (ov.setMode('move'), draw()), 'Drag a strand\'s point: its polyline moved there, the tip with it, the points before it by their share', ov.mode === 'move', 'strandMove'),
      btn('↕ Lengthen', () => (ov.setMode('length'), draw()), 'Drag a strand out along itself: as much longer (in: shorter)', ov.mode === 'length', 'strandLength'),
    ));
    const R = GUIDE_EDIT.clump.radius;
    // (WP-BEARDGROOM: one zone's guides shown and picked: the scalp's, the beard's, the brows')
    const Zn = ov.zones(), zs = el('select');
    zs.dataset.id = 'strandZone';
    for (const [k, label] of [['all', 'All'], ['scalp', 'Scalp'], ['beard', 'Beard'], ['moustache', 'Moustache'], ['brows', 'Brows']]) if (k === 'all' || Zn[k]) zs.add(new Option(k === 'all' ? label : `${label} (${Zn[k]})`, k, false, (ov.only ?? 'all') === k));
    zs.addEventListener('change', () => (ov.setOnly(zs.value), draw()));
    box.append(el('label', { className: 'sl ag', title: 'Whose guide strands are drawn and picked: the scalp\'s, the beard\'s (its painted zones too: grown longer past the painted 8 cm they hang), the moustache\'s (its style\'s shape, kept over the lips) or the brows\'' }, el('span', { textContent: 'Show' }), zs));
    // (WP-HAIRSTRAND2: the mirror switch, as the brushes' symmetry)
    const mir = el('input', { type: 'checkbox', checked: ov.mirror });
    mir.dataset.id = 'strandMirror';
    mir.addEventListener('change', () => (ov.setMirror(mir.checked), draw()));
    box.append(el('label', { className: 'sl ag', title: 'Each edit made on the strands across the middle of his head too (left to right)' }, el('span', { textContent: '⇋ Mirror' }), mir));
    box.append(slider('Clump (mm)', { value: Math.round(ov.radius * 1000), min: R[0] * 1000, max: R[1] * 1000, step: 1, id: 'strandRadius', live: false, commit: true, title: 'The strands whose roots are this near the picked one\'s edited with it (0: the one alone)' }, (v) => (ov.setRadius(v / 1000), draw())));
    box.append(el('p', { className: 'hint', textContent: I ? `${I.zone === 'scalp' ? 'Strand' : I.zone === 'beard' ? 'Beard strand' : I.zone === 'moustache' ? 'Moustache strand' : 'Brow strand'} ${I.gi}: ${(I.len * 100).toFixed(1)} cm (× ${I.k.toFixed(2)}), width × ${I.w.toFixed(2)}, ${I.x}; ${I.clump} in its clump${I.mirrored ? ` (+ ${I.mirrored} mirrored)` : ''} · ${ov.edits.length} edited` : `${ov.guides.length} strands · ${ov.edits.length} edited · click one on his head to pick it` }));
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
      // (WP-BARBER: in the Rig's ✂ Groom tab the groom's one history, env.undo / env.redo; the face lab's panel its own)
      btn('↶', () => (env.undo ? env.undo() : ov.undo()), 'Undo (Ctrl+Z)', false, 'strandUndo'),
      btn('↷', () => (env.redo ? env.redo() : ov.redo()), 'Redo (Ctrl+Y)', false, 'strandRedo'),
    ));
  }
  return api;
}

/** The face lab's strands panel: a 🧵 Strands button on its bar, the panel below it, the pointer's picks on the canvas. */
export function mountStrandPanel({ fig, scene, camera, canvas, bar, agent = null, looks = null, applyLooks = null, storage }) {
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
  // (WP-FACEEDIT: a change kept in the agent bound, as the Rig's autosave keeps his groom)
  const tab = strandEditTab({ fig, scene, camera, viewH: () => canvas.clientHeight || innerHeight, changed: () => touch() });
  const groom = () => fig.hair?.looks?.groom ?? fig.looks?.groom ?? null;
  const load = (g) => {
    const L = { ...(fig.hair?.looks ?? fig.looks ?? {}), groom: g ?? undefined };
    fig.looks = L;
    fig.hair?.set(L);
    if (tab.overlay) (tab.overlay.edits = g?.guides ?? []), tab.overlay.refresh();
    tab.draw(box);
  };
  /* ---------- (WP-FACEEDIT, the user's answer 384/387: saved as the Rig saves them, into an agent of the library) ---------- */
  const status = el('div', { className: 'hint', style: 'margin-top:4px;color:#aaa' });
  status.dataset.id = 'strandAgentStatus';
  const say = (t) => (status.textContent = t);
  const who = el('select', { title: 'A person of the Rig\'s library (this browser): his groom and face saved into him, as the Rig keeps them' });
  who.dataset.id = 'strandAgent';
  const fresh = el('input', { type: 'text', placeholder: 'or a new person', size: 12, title: 'A new person of the library by this name (the blank person, his groom and face from here)' });
  fresh.dataset.id = 'strandAgentNew';
  const people = () => {
    let names = [];
    try {
      names = humanAgentNames(storage);
    } catch {
      /* (no library here) */
    }
    who.replaceChildren(...names.map((n) => new Option(n, n, false, n === bound)));
    if (bound && !names.includes(bound)) who.add(new Option(bound, bound, true, true));
  };
  let bound = agent || null;
  /** His groom (the strands edited in it) and the looks the page adds (his face) into the agent named. → its name, or null. */
  const save = (name = String(fresh.value ?? '').trim() || who.value || bound) => {
    if (!name) return say('Pick a person of the library, or name a new one'), null;
    try {
      const r = saveLooksToAgent(name, { groom: groom() ?? undefined, ...(looks?.() ?? {}) }, { storage });
      bound = r.name;
      fresh.value = '';
      people();
      say(`✓ Saved into “${r.name}”${r.created ? ' (a new person)' : ''}, the Rig's library: every change kept in him at once`);
      return r.name;
    } catch (e) {
      say(`⚠ Not saved: ${e?.message ?? e}`);
      return null;
    }
  };
  /** The agent's groom (and his looks the page takes: his face) on him; the agent bound. → whether there was one. */
  const fromAgent = (name = who.value || bound) => {
    const L = name ? agentLooksOf(name, storage) : null;
    if (!L) return say(`No person “${name ?? ''}” in the library`), false;
    bound = name;
    load(L.groom ?? null);
    applyLooks?.(L);
    people();
    say(`“${name}”'s groom on him: every change kept in him at once`);
    return true;
  };
  /** A change: kept in the agent bound (none bound: nothing, till 💾 Save to agent). */
  function touch() {
    if (bound) save(bound);
  }
  /** (an extra) his groom handed over as a file (groom.json: ⇩ Export, ui/projectSave.js as every block's, WP-SAVEUNIFORM), and one read from a file. */
  const exportFile = async () => {
    const R = await handOver(JSON.stringify(groom() ?? { v: 1 }, null, 1), 'groom.json');
    status.textContent = R.msg;
  };
  const file = el('input', { type: 'file', accept: '.json,application/json', style: 'display:none' });
  file.addEventListener('change', async () => {
    const f = file.files?.[0];
    if (f) (load(JSON.parse(await f.text())), touch());
    file.value = '';
  });
  const files = el('div', { style: 'margin-top:6px;display:flex;flex-wrap:wrap;gap:4px' });
  const fb = (t, fn, title, id) => {
    const b = el('button', { textContent: t, title });
    b.dataset.id = id;
    b.addEventListener('click', () => fn());
    return b;
  };
  people();
  files.append(who, fresh,
    fb('💾 Save to agent', () => save(), 'His groom (the strands edited) and his face saved into this person of the Rig\'s library, as the Rig keeps them (then every change at once)', 'strandSave'),
    fb('📂 From agent', () => fromAgent(), 'This person\'s groom and face on him (then every change kept in him)', 'strandLoad'),
    fb(EXPORT_LABEL, exportFile, exportTitle('His groom (groom.json)'), 'strandExport'),
    fb('📂 Import', () => file.click(), 'An extra: a groom from a file on him', 'strandImport'), file, status);
  if (bound) setTimeout(() => fromAgent(bound), 0);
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
    if (o.zone) ov.setOnly(o.zone);
    if (o.pick != null && o.pick >= 0 && o.pick < ov.guides.length) ov.select(o.pick);
    tab.draw(box);
    return true;
  };
  /**
   * (WP-BEARDGROOM) Every guide of a zone ('beard', 'brows', 'scalp') × k longer: his groom's edits so (one undo step in the
   * overlay when it is open), his hair grown again, kept in the agent bound. → how many guides, 0 none (his hair not made yet).
   */
  const lengthenZone = (zone, k, to = 0) => {
    const set = fig.hair?.guideSet?.();
    const G = set?.guides.filter((L) => (guideZone(L) ?? 'scalp') === zone) ?? [];
    if (!G.length || !(k > 0 || to > 0)) return 0;
    let E = normalizeGuideEdits(groom()?.guides) ?? [];
    // (WP-MOUSTACHE: to (m): each guide as long as that, its k from its own grown length)
    for (const L of G) E = withGuideEdit(E, L, (e) => ({ ...e, k: to > 0 ? to / Math.max(1e-4, L.rawLen ?? L.len / (e.k ?? 1)) : (e.k ?? 1) * k }));
    // (the overlay open: its commit grows his hair again and keeps it, as a drag's end does)
    const ov = tab.overlay;
    if (ov) ov.commit(ov.edits, E);
    else (fig.hair.setGuides(E), touch());
    return G.length;
  };
  return { tab, groom, load, save, fromAgent, touch, exportFile, open, lengthenZone, panel, get agent() {
    return bound;
  } };
}
