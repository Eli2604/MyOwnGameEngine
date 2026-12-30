import * as THREE from 'three';
import { openOverlay } from '../ui/overlay.js';
import { GroomDoc, GROOM_BRUSHES, GROOM_BRUSH_KEYS, GROOM_FALLOFFS, HUMAN_REGIONS, CREATURE_REGIONS, PATTERNS, HUMAN_CELL, HAIR_STYLES, BEARD_STYLES, normalizeGroom, resolveGroom, rgbHex, hexRGB } from '../sim/groom.js';
import { setFurWind, FUR_WIND } from '../render/furShade.js';
import { h as el, slider as rangeRow } from '../ui/dom.js';
import { dryFur, WET_TEST } from '../sim/headWet.js';
import { strandEditTab } from './strandEditTab.js';
import { hairZoneBlock } from './hairZonePanel.js';

/**
 * The Groom tab (the sculpting tool's phase 3; next to the body's brushes in the Rig's sculpt mode,
 * rig/sculptPanel.js, and on its own for a dog or an animal on a stand-in of its kind, `openGroom`):
 *  - **Brushes** (sim/groom.js GROOM_BRUSHES): comb (the strands laid along the stroke), grow and cut,
 *    fill and thin, clump, curl and straighten, paint (a colour) and pattern (the region's markings),
 *    reset; the mask's paint and erase (where it holds, nothing is brushed); radius, strength,
 *    falloff; symmetry (a man's head by its own frame). Undo and redo (Ctrl+Z, Ctrl+Y).
 *  - **The style base**: a man's hairstyle and beard (his looks), a dog's breed, an animal's coat.
 *  - **Regions** (a man: scalp, brows, beard, body hair; a creature: its parts): length, density,
 *    clump, curl, lie, the colour at the root and at the tip, a pattern and its colour.
 *  - **Preview**: wet and snow (phase 5's values, on his head's mask or the creature's fur), wind.
 *  - **🧵 Strands** (FEAT-374, a man's: env.fig given): his guide strands as an overlay on his head, picked and tweaked
 *    (rig/strandEditTab.js): their points moved, lengthened, thickness and cross-section; kept in the groom's `guides`.
 *  - **🌱 Where it grows** (FEAT-419, a man's: rig/hairZonePanel.js): the brushes 🌱 Grow here and 🪒 Shave paint the hair
 *    growth zones (sim/hairMask.js) on his head (env.headPick: rig/headBrush.js headPointAt) or his body (env.pick); the zones
 *    list, each zone's properties, the mask shown while the tool is on; kept in the groom's `zones` (his hair grown again
 *    from them by the groom's key as each stroke ends).
 * Every dab drawn at once (the creature's coat at each dab; a man's hair at most every 120 ms while
 * the stroke goes on, whole at its end); the groom saved as each stroke or slider ends (env.save).
 *
 * groomTab(env) → { draw(container), down(ray) → bool, move(ray), up(), undo(), redo(), close(),
 *   doc, state }. env: { kind ('human' | 'dog' | 'animal'), pick(ray) → { p, n, world } | null,
 *   mirror(hit), ctx() (looks, { breed, size } or { species, coat }), stored() (the groom saved),
 *   save(groom), live(regions, doc, guides), setBase(key, value), bases (the style base's choices),
 *   weather(wet, snow), scene, camera, models, fig (a man's figure: the 🧵 Strands block), headPick(ray) → { p (head-local), world }
 *   (a man's: the 🌱 zones on his head) }. Also zoneTool(op, zone) (the 🌱 tool on: the 😀 Face tab's 🧔), scaleRadius(dir) ([ and ]),
 *   zones (the 🌱 block's api).
 */
export function groomTab(env) {
  const kind = env.kind ?? 'human';
  const names = kind === 'human' ? HUMAN_REGIONS : CREATURE_REGIONS;
  const st0 = normalizeGroom(env.stored?.(), kind);
  const h = st0?.h ?? env.h ?? (kind === 'human' ? HUMAN_CELL : 0.012);
  const doc = st0?.cells ? GroomDoc.decode(st0.cells, h) : new GroomDoc(h);
  let regions = JSON.parse(JSON.stringify(st0?.regions ?? {}));
  // (FEAT-374: the guide strands edited by hand, rig/strandEditTab.js; kept with the groom)
  let guides = st0?.guides ?? null;
  const state = { brush: { kind: 'comb', radius: kind === 'human' ? 0.03 : 0.06, strength: 0.5, falloff: 'smooth', mirror: true, colour: '#d8c8a8' }, region: names[0], wet: 0, snow: 0, wind: 0, last: null, lastHit: null, dries: true, drySpeed: WET_TEST.speed.start };
  // (FEAT-360: an animal's wet fur dries over time, sim/headWet.js dryFur; a man's head: the 😀 Face tab's face test)
  let dryT = null;
  // (FEAT-419: the hair growth zones, a man's: the 🌱 block keeps them; saved with the rest)
  let Zb = null;
  const zones0 = st0?.zones ?? null;
  const stored = () => normalizeGroom({ v: 1, regions, cells: doc.encode(), h, guides: guides ?? undefined, zones: (Zb ? Zb.zones() : zones0) ?? undefined }, kind);
  const isZone = (k = state.brush.kind) => k === 'zoneGrow' || k === 'zoneShave';
  // the brush's ring (turned to the camera) where it is on him
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.92, 1, 40), new THREE.MeshBasicMaterial({ color: 0x9be37a, transparent: true, opacity: 0.6, depthTest: false, side: THREE.DoubleSide }));
  ring.renderOrder = 21;
  ring.visible = false;
  env.scene?.add(ring);
  const showRing = (hit) => {
    ring.visible = !!hit;
    if (!hit) return;
    ring.position.fromArray(hit.world);
    if (env.camera) ring.quaternion.copy(env.camera.quaternion);
    ring.scale.setScalar(state.brush.radius);
    ring.material.color.set(state.brush.kind === 'mask' || state.brush.kind === 'unmask' ? 0x5a8cff : state.brush.kind === 'cut' || state.brush.kind === 'thin' ? 0xff8a5a : 0x9be37a);
  };
  // drawn at once (a man's hair throttled while the stroke goes on)
  let liveT = 0, liveRaf = 0;
  const live = (now = false) => {
    const go = () => {
      liveRaf = 0;
      liveT = performance.now();
      env.live?.(regions, doc, guides);
      readOut();
    };
    if (now || kind !== 'human') return go();
    if (liveRaf) return;
    const wait = Math.max(0, 120 - (performance.now() - liveT));
    liveRaf = setTimeout(go, wait);
  };
  let saveT = 0;
  const save = (now = false) => {
    clearTimeout(saveT);
    const go = () => env.save?.(stored());
    if (now) go();
    else saveT = setTimeout(go, 200);
  };
  let stroke = null;
  const dab = (hit) => doc.dab(state.brush, hit, env.mirror);
  // (FEAT-374: the strands' overlay, a man's; a pick on a guide is the strands', not a brush stroke)
  const strands = kind === 'human' && env.fig ? strandEditTab({ fig: env.fig, scene: env.scene, camera: env.camera, viewH: env.viewH, edits: () => guides, apply: (E) => ((guides = E?.length ? E : null), live(true), save(true)) }) : null;
  // (FEAT-419: the 🌱 block: its ring is the tab's, its strokes saved into the groom's zones)
  Zb = kind === 'human'
    ? hairZoneBlock({
        scene: env.scene,
        fig: env.fig,
        stored: () => zones0,
        changed: (_z, done) => done && save(true),
        headPick: env.headPick ?? null,
        bodyPick: env.pick ?? null,
        regions: () => resolveGroom(kind, env.ctx?.() ?? {}, { regions }, env.models ?? {}).regions,
        pickRegion: (r) => ((state.region = r), draw()),
        tool: (op) => api.zoneTool(op),
        ring: (hit, colour, radius) => {
          ring.visible = !!hit;
          if (!hit) return;
          ring.position.fromArray(hit.world);
          if (env.camera) ring.quaternion.copy(env.camera.quaternion);
          ring.scale.setScalar(radius);
          ring.material.color.set(colour);
        },
      })
    : null;
  const api = {
    doc,
    state,
    get regions() {
      return regions;
    },
    stored,
    /** The pointer down on him: a stroke begins (false: not on him). */
    strands,
    down(R, o = {}) {
      if (strands?.on && strands.down(R)) return true;
      if (Zb && isZone()) return Zb.down(R, o);
      const hit = env.pick?.(R);
      showRing(hit);
      if (!hit) return false;
      doc.begin();
      stroke = { last: hit };
      state.lastHit = hit.world;
      if (state.brush.kind !== 'comb') dab(hit);
      live();
      return true;
    },
    move(R) {
      if (strands?.overlay?.drag) return strands.move(R);
      if (Zb && isZone()) return Zb.move(R);
      const hit = env.pick?.(R);
      showRing(hit);
      if (!stroke || !hit) return;
      const L = stroke.last;
      const d = [hit.p[0] - L.p[0], hit.p[1] - L.p[1], hit.p[2] - L.p[2]];
      if (Math.hypot(...d) < state.brush.radius * 0.2) return;
      dab({ ...hit, d });
      stroke.last = hit;
      state.lastHit = hit.world;
      live();
    },
    up() {
      if (strands?.up()) return true;
      if (Zb?.busy) return Zb.up();
      if (!stroke) return false;
      stroke = null;
      const ch = doc.end();
      live(true);
      if (ch) save(true);
      return ch;
    },
    /** A dab from outside (a test, a capture): hit { p, n, d? } in the groom's space. */
    stroke(brush, hits) {
      Object.assign(state.brush, brush);
      doc.begin();
      for (const hit of hits) dab(hit);
      const ch = doc.end();
      live(true);
      if (ch) save(true);
      return ch;
    },
    undo() {
      if (Zb && isZone()) return void (Zb.undo() && draw());
      if (doc.undo()) (live(true), save(true), draw());
    },
    redo() {
      if (Zb && isZone()) return void (Zb.redo() && draw());
      if (doc.redo()) (live(true), save(true), draw());
    },
    /** (FEAT-419) the 🌱 block's (rig/hairZonePanel.js): its zones, brush and mask. */
    zones: Zb,
    /** (FEAT-419) the zone brush on: 'grow' (🌱 Grow here) or 'shave' (🪒 Shave); zone: the one brushed (the 😀 Face tab's 🧔: the beard). */
    zoneTool(op = 'grow', zone = null) {
      if (!Zb) return false;
      state.brush.kind = op === 'shave' ? 'zoneShave' : 'zoneGrow';
      if (zone) Zb.select(zone);
      Zb.setOn(true, op);
      draw();
      return true;
    },
    /** [ and ]: the zone brush's radius (FEAT-419) larger (dir > 0) or smaller. */
    scaleRadius(dir) {
      if (Zb && isZone()) return Zb.scaleRadius(dir);
      return null;
    },
    setRegion(name, field, v, done = true) {
      regions[name] = { ...(regions[name] ?? {}), [field]: v };
      live(true);
      if (done) save();
    },
    setWeather(wet, snow) {
      state.wet = wet;
      state.snow = snow;
      env.weather?.(wet, snow);
    },
    /** (FEAT-360) dt s of real time: an animal's fur dried by drySpeed × as long. → its wet. */
    dry(dt) {
      if (kind === 'human' || !state.dries || !(state.wet > 0)) return state.wet;
      state.wet = dryFur(state.wet, dt * state.drySpeed);
      env.weather?.(state.wet, state.snow);
      const i = box?.querySelector?.('[data-id="groomWet"]');
      if (i) (i.value = state.wet), i.parentNode?.set?.(state.wet);
      return state.wet;
    },
    setWind(v) {
      state.wind = v;
      setFurWind(v, v * 0.25, v > 0 ? 0.6 : 0);
    },
    draw: (c) => ((box = c), draw()),
    close() {
      clearInterval(dryT);
      dryT = null;
      clearTimeout(saveT);
      clearTimeout(liveRaf);
      if (stroke) api.up();
      strands?.close();
      Zb?.close();
      env.save?.(stored());
      env.scene?.remove(ring);
      ring.geometry.dispose();
      ring.material.dispose();
      if (state.wind) setFurWind(0, 0, 0);
      if (state.wet || state.snow) env.weather?.(0, 0);
    },
    showRing,
    // the species' preset (FEAT-180, sim/groomPresets.js; env.presets: groom(), keep(groom), forget(), kept())
    usePreset() {
      const g = env.presets?.groom?.();
      if (!g) return (presetSaid = 'No preset for this species and coat.'), draw(), null;
      regions = JSON.parse(JSON.stringify(g.regions ?? {}));
      presetSaid = 'The preset’s coat and markings are in the regions: brush over them, then save it as the species’ preset.';
      live(true);
      save(true);
      draw();
      return regions;
    },
    keepPreset() {
      try {
        const g = env.presets.keep(stored() ?? env.presets.groom?.());
        presetSaid = 'Kept: every animal of this species and coat without a groom of its own is drawn with it.';
        // (and written into the creature's 📦 entry, its coat: the dev server's object save, FEAT-275)
        const w = env.presets.saveToEntry?.(g);
        if (w)
          w.then(
            (r) => ((presetSaid += r ? ` Saved into ${r}.` : ' (No creature entry to save it into: kept in this browser.)'), draw()),
            (e) => ((presetSaid += ` Not saved into its creature’s entry: ${e?.message ?? e} (kept in this browser).`), draw()),
          );
      } catch (e) {
        presetSaid = `Not kept: ${e.message}`;
      }
      draw();
    },
    forgetPreset() {
      env.presets?.forget?.();
      presetSaid = 'Forgotten: its animals are drawn with the coat of code again.';
      draw();
    },
  };

  /* ---------- the panel ---------- */
  let box = null, readEl = null, presetSaid = '';
  const btn = (label, fn, title = '', on = false, id = '') => {
    const b = el('button', { type: 'button', textContent: label, title, className: on ? 'on' : '' });
    if (id) b.dataset.id = id;
    b.addEventListener('click', fn);
    return b;
  };
  const slider = (label, value, min, max, stp, on, fmt = (v) => v.toFixed(2), id = '') => rangeRow(label, { value, min, max, step: stp, show: fmt, id, commit: true }, on);
  const head = (t) => el('div', { className: 'lab', textContent: t });
  const readOut = () => {
    if (readEl) readEl.textContent = `Groom: ${doc.size} cells brushed · ${doc.bytes()} B saved`;
  };
  function draw() {
    if (!box) return;
    box.replaceChildren();
    readEl = el('div', { className: 'sumbox' });
    readEl.dataset.id = 'groomRead';
    box.append(readEl);
    readOut();
    // the style base
    if (env.bases?.length) {
      box.append(head(kind === 'human' ? 'Style (his looks)' : kind === 'dog' ? 'Breed (its coat)' : 'Coat'));
      for (const [key, label, opts, value] of env.bases) {
        // (a colour: his hair's, FEAT-273: made on the head here)
        if (opts === 'colour') {
          const c = el('input', { type: 'color', value: value() });
          c.dataset.id = 'base-' + key;
          c.addEventListener('change', () => (env.setBase?.(key, c.value), live(true), draw()));
          box.append(el('label', { className: 'sl ag' }, el('span', { textContent: label }), c));
          continue;
        }
        const s = el('select');
        s.dataset.id = 'base-' + key;
        for (const o of opts) s.add(new Option(Array.isArray(o) ? o[1] : o, Array.isArray(o) ? o[0] : o, false, (Array.isArray(o) ? o[0] : o) === value()));
        s.addEventListener('change', () => (env.setBase?.(key, s.value), live(true), draw()));
        box.append(el('label', { className: 'sl ag' }, el('span', { textContent: label }), s));
      }
    }
    // the species' preset (FEAT-180): its coat and markings as the regions' fields, kept for all its animals
    if (env.presets) {
      const P = env.presets;
      box.append(head(`Species preset${P.kept() ? ' (kept: drawn on its animals)' : ''}`));
      const r = el('div', { className: 'row' });
      r.append(
        btn('Use the preset', () => api.usePreset(), 'Its coat colours and markings into the regions (the brushes kept)', false, 'groomPresetUse'),
        btn('Save as species preset', () => api.keepPreset(), 'Every animal of this species and coat without a groom of its own drawn with this one', false, 'groomPresetKeep'),
        ...(P.kept() ? [btn('Forget', () => api.forgetPreset(), 'Its animals drawn with the coat of code again', false, 'groomPresetForget')] : []),
      );
      box.append(r);
      if (presetSaid) box.append(el('p', { className: 'hint', textContent: presetSaid }));
    }
    // the brushes
    box.append(head('Groom brush'));
    const br = el('div', { className: 'row' });
    for (const k of [...GROOM_BRUSH_KEYS, 'mask', 'unmask'])
      br.append(btn(k === 'mask' ? '🖌 Mask' : k === 'unmask' ? '🧽 Unmask' : GROOM_BRUSHES[k].label, () => ((state.brush.kind = k), Zb?.setOn(false), draw()), k === 'mask' ? 'Paint the mask: where it is, the brushes do not reach' : k === 'unmask' ? 'Erase the mask' : GROOM_BRUSHES[k].note, state.brush.kind === k, 'groom-' + k));
    // (FEAT-419: where the hair grows, painted: the zones' brushes beside the groom's)
    if (Zb)
      br.append(
        btn('🌱 Grow here', () => api.zoneTool('grow'), 'Paint where the zone picked in 🌱 Where it grows has hair (Shift: back to its default)', state.brush.kind === 'zoneGrow', 'groom-zoneGrow'),
        btn('🪒 Shave', () => api.zoneTool('shave'), 'Paint where it has none (Shift: back to its default)', state.brush.kind === 'zoneShave', 'groom-zoneShave'),
      );
    box.append(br);
    // (FEAT-419) the 🌱 block: the zones, their brush and properties
    if (Zb) {
      box.append(head('🌱 Where it grows'));
      const zb = el('div');
      Zb.draw(zb);
      box.append(zb);
    }
    box.append(slider('Radius (cm)', state.brush.radius * 100, 0.5, 25, 0.5, (v) => (state.brush.radius = v / 100), (v) => v.toFixed(1)));
    box.append(slider('Strength', state.brush.strength, 0.02, 1, 0.01, (v) => (state.brush.strength = v)));
    const fall = el('select');
    for (const k of Object.keys(GROOM_FALLOFFS)) fall.add(new Option(k, k, false, k === state.brush.falloff));
    fall.addEventListener('change', () => (state.brush.falloff = fall.value));
    const sym = el('input', { type: 'checkbox', checked: state.brush.mirror });
    sym.addEventListener('change', () => (state.brush.mirror = sym.checked));
    const col = el('input', { type: 'color', value: state.brush.colour });
    col.dataset.id = 'groomColour';
    col.addEventListener('input', () => (state.brush.colour = col.value));
    box.append(el('label', { className: 'sl ag' }, el('span', { textContent: 'Falloff' }), fall), el('label', { className: 'sl ag' }, el('span', { textContent: 'Symmetry' }), sym), el('label', { className: 'sl ag' }, el('span', { textContent: 'Paint colour' }), col));
    box.append(el('div', { className: 'row' }, btn('↶ Undo', api.undo, 'Ctrl+Z', false, 'groomUndo'), btn('↷ Redo', api.redo, 'Ctrl+Y', false, 'groomRedo'), btn('⇄ Invert mask', () => (doc.invertMask(), draw()), 'What is held is free, what is free held'), btn('✕ Clear mask', () => (doc.clearMask(), draw()), 'No mask')));
    // (FEAT-374) the strands: his guides as an overlay, picked and tweaked
    if (strands) {
      box.append(head('Strands (guides)'));
      const sb = el('div');
      sb.dataset.id = 'groomStrands';
      strands.draw(sb);
      box.append(sb);
    }
    // the regions
    const G = resolveGroom(kind, env.ctx?.() ?? {}, { regions }, env.models ?? {});
    box.append(head('Region'));
    const rs = el('select');
    rs.dataset.id = 'groomRegion';
    for (const k of names) rs.add(new Option(k, k, false, k === state.region));
    rs.addEventListener('change', () => ((state.region = rs.value), draw()));
    box.append(el('label', { className: 'sl ag' }, el('span', { textContent: 'Region' }), rs));
    const R = G.regions[state.region] ?? {};
    const r = state.region;
    const maxLen = kind === 'human' ? (r === 'scalp' ? 0.6 : 0.12) : 0.2;
    box.append(slider('Length (cm)', (R.len ?? 0) * 100, 0, maxLen * 100, 0.1, (v, done) => api.setRegion(r, 'len', v / 100, done), (v) => v.toFixed(1), 'groomLen'));
    for (const [f, label] of [['dens', 'Density'], ['clump', 'Clump'], ['curl', 'Curl / wave'], ['lie', 'Lie (flat)']]) box.append(slider(label, R[f] ?? 0, 0, 1, 0.01, (v, done) => api.setRegion(r, f, v, done), undefined, 'groom-' + f));
    for (const [f, label] of [['root', 'Root colour'], ['tip', 'Tip colour'], ['patCol', 'Pattern colour']]) {
      const c = el('input', { type: 'color', value: R[f] ?? rgbHex(hexRGB(R.root) ?? [0.4, 0.3, 0.2]) });
      c.addEventListener('change', () => api.setRegion(r, f, c.value));
      box.append(el('label', { className: 'sl ag' }, el('span', { textContent: label + (R[f] ? '' : ' (coat)') }), c));
    }
    const ps = el('select');
    for (const p of PATTERNS) ps.add(new Option(p, p, false, p === (R.pattern ?? 'none')));
    ps.addEventListener('change', () => api.setRegion(r, 'pattern', ps.value));
    box.append(el('label', { className: 'sl ag' }, el('span', { textContent: 'Pattern' }), ps));
    box.append(el('div', { className: 'row' }, btn('↺ Region as the base', () => (delete regions[r], live(true), save(), draw()), 'Its fields back to the style or coat')));
    // the weather and the wind (previewed)
    box.append(head('Weather and wind (preview)'));
    box.append(slider('Wet', state.wet, 0, 1, 0.05, (v) => api.setWeather(v, state.snow), undefined, 'groomWet'));
    // (FEAT-360: an animal's wet fur drying over time, at a speed: the face test's own wet rules, faceTest.json wet)
    if (kind !== 'human') {
      const dries = el('input', { type: 'checkbox', checked: state.dries, title: 'Its fur drying over time (in mild air), at the speed beside' });
      dries.dataset.id = 'groomDries';
      dries.addEventListener('change', () => (state.dries = !!dries.checked));
      box.append(el('div', { className: 'row' }, el('label', {}, dries, ' dries'), btn('🚿 Soaked', () => (api.setWeather(1, state.snow), draw()), 'Its fur soaked: darker, clumped, glossy (the gloss capped)')));
      box.append(slider('Drying ×', state.drySpeed, WET_TEST.speed.min, WET_TEST.speed.max, WET_TEST.speed.step, (v) => (state.drySpeed = v), (v) => '× ' + Math.round(v), 'groomDrySpeed'));
      if (!dryT && typeof setInterval === 'function') {
        dryT = setInterval(() => api.dry(0.25), 250);
        dryT.unref?.();
      }
    }
    box.append(slider('Snow', state.snow, 0, 1, 0.05, (v) => api.setWeather(state.wet, v), undefined, 'groomSnow'));
    box.append(slider('Wind (m/s)', state.wind, 0, 20, 0.5, (v) => api.setWind(v), (v) => v.toFixed(1), 'groomWind'));
  }
  void FUR_WIND;
  return api;
}

/** A man's style bases for the Groom tab: his hairstyle, beard and hair colour (ai/agents.js LOOKS; FEAT-273: on the head). */
// (FEAT-355: fig given: a figure with no looks at all draws no hair (operator/rig.js setLooks(null)), so 'none' is shown, not the
// 'short' his looks would default to: the face test showed 'short' on a bald soldier)
export const humanBases = (looks, fig = null) => [
  ['hair', 'Hairstyle', Object.keys(HAIR_STYLES), () => looks().hair ?? (fig && !fig.looks ? 'none' : 'short')],
  ['beard', 'Beard', Object.keys(BEARD_STYLES), () => looks().beard ?? 'clean'],
  ['hairColour', 'Hair colour', 'colour', () => looks().hairColour ?? '#3a2a1c'],
];

/**
 * The Groom on its own (a dog's or an animal's agent: on a stand-in of its kind on the stage; the
 * left dock): openGroom({ renderer, camera, controls, scene, host, title, ...groomTab's env }) →
 * the tab's api with close().
 */
export function openGroom(env) {
  const { renderer, camera, controls } = env;
  const canvas = renderer.domElement;
  const T = groomTab(env);
  const closeTab = T.close;
  const ndc = new THREE.Vector2(), ray = new THREE.Raycaster();
  const rayOf = (ev) => {
    const r = canvas.getBoundingClientRect();
    ndc.set(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    return ray.ray;
  };
  let down = false;
  const onDown = (ev) => {
    if (ev.target !== canvas || ev.button !== 0) return;
    if (!T.down(rayOf(ev))) return;
    down = true;
    ev.stopImmediatePropagation();
    ev.preventDefault();
    controls.enabled = false;
  };
  const onMove = (ev) => {
    if (ev.target !== canvas && !down) return;
    T.move(rayOf(ev));
  };
  const onUp = () => {
    controls.enabled = true;
    if (down) (down = false), T.up();
  };
  const onKey = (ev) => {
    const z = (ev.ctrlKey || ev.metaKey) && ev.code === 'KeyZ';
    if (z && !ev.shiftKey) (T.undo(), ev.preventDefault());
    else if ((ev.ctrlKey || ev.metaKey) && (ev.code === 'KeyY' || (z && ev.shiftKey))) (T.redo(), ev.preventDefault());
  };
  window.addEventListener('pointerdown', onDown, true);
  window.addEventListener('pointermove', onMove, true);
  window.addEventListener('pointerup', onUp, true);
  window.addEventListener('keydown', onKey);
  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    window.removeEventListener('pointerdown', onDown, true);
    window.removeEventListener('pointermove', onMove, true);
    window.removeEventListener('pointerup', onUp, true);
    window.removeEventListener('keydown', onKey);
    closeTab();
    controls.enabled = true;
    if (ov.back?.isConnected) ov.close();
    env.onClose?.();
    if (typeof window !== 'undefined' && window.rigGroom === out) window.rigGroom = null;
  };
  const ov = openOverlay({
    title: env.title ?? 'Groom',
    subtitle: 'Brush its coat (the left button); turn round it beside it.',
    host: env.host ?? null,
    dock: 'left',
    mount: (b) => {
      b.classList?.add('sculptPanel');
      T.draw(b);
      requestAnimationFrame(() => env.reframe?.());
    },
    onClose: () => close(),
  });
  const out = Object.assign(T, { close, overlay: ov });
  if (typeof window !== 'undefined') window.rigGroom = out;
  return out;
}

/**
 * A dog's or an animal's agent groomed on a stand-in of its kind on the stage (the Rig has no
 * creature figure of its own): built as the world builds it (render/dogs.js, render/animals.js,
 * merged), standing, beside what the camera looks at; its groom applied at each dab (furGroom.js).
 * env: openGroom's (renderer, camera, controls, scene, host, reframe) and A (the agent: kind 'dog'
 * or 'animal'), setGroom(groom, { breed | coat }) (the agent's), onClose. A creature with no fur
 * (a bird, a snake) or one drawn skinned (the hoofed beasts, the fox: render/beasts.js) gets none.
 */
/** A dog's or an animal's name for the panel: its own, or its breed's or species' (a new agent is called by the human default, "Soldier"). */
export function creatureTitle(A, { BREEDS = {}, SPECIES = {} } = {}) {
  const kind = A.kind === 'dog' ? BREEDS[A.dog?.breed]?.label ?? 'Dog' : SPECIES[A.animal?.species]?.label ?? 'Animal';
  const own = A.name && A.name !== 'Soldier' ? A.name : null;
  return own ? `${own} (${kind})` : kind;
}
/**
 * A species' coat written into its creature's 📦 entry (FEAT-275): the entry in this browser's library given the
 * coat's groom, then saved to the project as an object save is (objects/projectLibrary.js saveToProject: the dev
 * server's POST /__dev/objects, scripts/devObjects.mjs). → the entry's id, or null (no creature entry has the
 * species' coats). store: this browser's 📦 library (editor/modelStore.js: the Rig's stage gives it); save: the
 * object save (tests).
 */
export async function saveCoatToEntry(species, coat, groom, { store = null, save = null } = {}) {
  const P = await import('../sim/groomPresets.js');
  await P.loadSpeciesPresets();
  const id = P.coatEntryId(species);
  if (!id) return null;
  const S = store;
  if (!S) throw new Error('no 📦 library to save it in');
  const E = await S.get(id);
  if (!E) throw new Error(`${id} is not in this browser’s 📦 library`);
  const { entryWithCoat } = await import('../files/creatureCoats.js');
  await S.save(entryWithCoat(E, species, coat, groom));
  await (save ?? (await import('../objects/projectLibrary.js')).saveToProject)(S, id);
  P.setProjectPreset(species, coat, groom);
  return id;
}
export async function openCreatureGroom(env) {
  const A = env.A;
  const dogs = await import('../render/dogs.js');
  const animals = await import('../render/animals.js');
  const fg = await import('../render/furGroom.js');
  const { BREEDS } = await import('../models/dog.js');
  const { SPECIES, COATS } = await import('../models/animal.js');
  const presets = await import('../sim/groomPresets.js');
  // (the species' coats, read from the creatures' 📦 entries: FEAT-275)
  await presets.loadSpeciesPresets().catch((e) => console.warn('groom: the creatures’ coats not read', e));
  const isDog = A.kind === 'dog';
  const sp = A.animal?.species;
  const coatOf = () => (A.animal.coat && A.animal.coat !== 'auto' ? A.animal.coat : SPECIES[sp].coats[0]);
  // (a hoofed one's body read from its file before it is built: render/beasts.js)
  if (!isDog) await animals.animalFiguresReady([sp]);
  else await dogs.dogFigureReady();
  const ctx = () => (isDog ? { breed: A.dog.breed, size: A.dog.size } : { species: sp, coat: coatOf(), size: A.animal.size });
  const models = isDog ? { BREEDS } : { SPECIES };
  let F = null;
  const build = () => {
    if (F) (env.scene.remove(F.root), F.root.traverse((o) => o.geometry?.dispose()));
    F = isDog ? dogs.buildDog(A.dog.breed, A.dog.size) : animals.buildAnimal(sp, coatOf(), A.animal.size ?? 1, {});
    if (!F.beast && !F.world) animals.mergeCreature(F);
    const t = env.controls.target;
    F.root.position.set(t.x, 0, t.z);
    env.scene.add(F.root);
    (isDog ? dogs.poseDog : animals.poseAnimal)(F, isDog ? { anim: 'stand', speed: 0 } : { species: sp, anim: 'stand', speed: 0 }, 0, 0);
    F.root.updateMatrixWorld(true);
    fg.applyCreatureGroom(F, A.kind, ctx(), stored, models);
    // (its fur's wind and weather each frame it is drawn)
    let last = performance.now();
    for (const m of F.shells ?? [])
      m.onBeforeRender = () => {
        const now = performance.now();
        fg.updateCreatureFur(F, Math.min(0.1, (now - last) / 1000));
        last = now;
      };
    return F;
  };
  let stored = (isDog ? A.dog.groom : A.animal.groom) ?? null;
  build();
  // the camera on it, from its side (framed by its size: its shoulder's height); the men on the stage hidden meanwhile
  const camWas = { p: env.camera.position.clone(), t: env.controls.target.clone() };
  env.hideOthers?.(true);
  const tall = isDog ? (BREEDS[A.dog.breed]?.withers ?? 0.6) * (A.dog.size ?? 1) : (SPECIES[sp]?.shoulder ?? 0.4) * (A.animal.size ?? 1);
  const c = F.root.position.clone().add(new THREE.Vector3(0, tall * 0.75, 0)), r = Math.max(0.15, tall * 1.3);
  env.controls.target.copy(c);
  env.camera.position.copy(c).add(new THREE.Vector3(r * 2.2, r * 0.6, r * 1.2));
  env.camera.lookAt(c);
  env.controls.update?.();
  const h = Math.max(0.004, 0.012 * (isDog ? A.dog.size ?? 1 : Math.min(1, (SPECIES[sp]?.shoulder ?? 0.5) / 0.6)));
  const G = openGroom({
    ...env,
    kind: A.kind,
    h,
    models,
    title: `Groom: ${creatureTitle(A, { BREEDS, SPECIES })}`,
    pick: (R) => fg.pickCreature(F, R.origin.toArray(), R.direction.toArray()),
    mirror: (hit) => ({ ...hit, p: [-hit.p[0], hit.p[1], hit.p[2]], n: [-hit.n[0], hit.n[1], hit.n[2]], ...(hit.d ? { d: [-hit.d[0], hit.d[1], hit.d[2]] } : {}) }),
    ctx,
    stored: () => stored,
    save: (g) => {
      stored = g;
      env.setGroom?.(g, isDog ? { breed: A.dog.breed } : { coat: A.animal.coat });
    },
    live: (regions, doc) => fg.applyCreatureGroom(F, A.kind, ctx(), { regions }, models, doc),
    // (an animal's species preset: sim/groomPresets.js)
    ...(isDog ? {} : {
      presets: {
        groom: () => presets.speciesPreset(sp, coatOf())?.groom ?? null,
        keep: (g) => presets.keepGroomPreset(sp, coatOf(), g),
        forget: () => presets.forgetGroomPreset(sp, coatOf()),
        kept: () => !!presets.groomPresetOf(sp, coatOf()),
        saveToEntry: (g) => env.saveCoat?.(sp, coatOf(), g),
      },
    }),
    bases: isDog ? [['breed', 'Breed', Object.keys(BREEDS).map((k) => [k, BREEDS[k].label ?? k]), () => A.dog.breed]] : [['coat', 'Coat', SPECIES[sp].coats.filter((k) => COATS[k]), () => coatOf()]],
    setBase: (k, v) => {
      if (isDog) A.dog.breed = v;
      else A.animal.coat = v;
      build();
      env.setGroom?.(stored, isDog ? { breed: A.dog.breed } : { coat: A.animal.coat });
    },
    weather: (wet, snow) => fg.creatureWeather(F, wet, snow),
    onClose: () => {
      env.hideOthers?.(false);
      env.scene.remove(F.root);
      F.root.traverse((o) => o.geometry?.dispose());
      env.camera.position.copy(camWas.p);
      env.controls.target.copy(camWas.t);
      env.controls.update?.();
      env.onClose?.();
    },
  });
  G.figure = () => F;
  return G;
}
