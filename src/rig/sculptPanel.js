import * as THREE from 'three';
import { openOverlay } from '../ui/overlay.js';
import { MUSCLES, MUSCLE_KEYS, FAT_REGIONS, FAT_KEYS, FAT_RANGE, LAYERS_AVG, LAYER_PRESETS, LAYER_PRESET_KEYS, layersPreset, normalizeLayers, skinDetail, MAX_SCARS } from '../sim/bodyLayers.js';
import { BRUSHES, BRUSH_KEYS, FALLOFFS } from '../sim/bodySculpt.js';
import { normalizeBody, bodyStats } from '../sim/body.js';
import { startSculpt, skinView, skinMasks, WX_CHANNELS } from '../operator/sculptLayers.js';

/**
 * The Rig's sculpt mode (the sculpting tool's phase 2; opened from the Agent tab's Body, 🗿 Sculpt…):
 * the selected man large on the stage, his clothes and kit off (his skin shown), and a panel docked
 * on the left:
 *  - **Brushes** (sim/bodySculpt.js): push, pull, smooth, inflate, pinch, flatten, crease, grab, and
 *    the mask's paint and erase; radius, strength, falloff; X symmetry. Drawn on the figure under
 *    the mouse (a ring on his skin), in whatever pose he holds (Hold pose: his clip stopped).
 *  - **Mask**: paint, invert, clear, shown on him.
 *  - **Layers**: each named, its strength dialled in or out (0 .. 2), the active one brushed; add,
 *    remove. Undo and redo (Ctrl+Z, Ctrl+Y); [ and ] the radius.
 *  - **Muscle** per group (volume, definition), **fat** (his body fat and where it sits), **skin**
 *    (veins, tendons, age; scars: two clicks on him), each with presets (sim/bodyLayers.js).
 *  - **See into him**: the x-ray (his bones) and echo (vessels, organs, his muscle and fat as shells).
 *  - The **weather masks** previewed (wet, mud, snow, sweat on every region: phase 5's).
 *  - The read-out: height, mass, fat, the sculpt's bytes as saved.
 * What is made is his body's (`layers`, `sculpt`): set on him as each stroke or slider ends, saved
 * with the agent (💾 Save agent).
 *
 * openSculpt({ renderer, camera, controls, scene, man: { name, fig, body }, setBody(body),
 *   anatomy(mode), anatomyMode(), onClose }) → { close, api (startSculpt's), state }.
 */
// (its layout: a label, a slider, its value on a row; buttons wrapped)
if (typeof document !== 'undefined' && document.head && !document.getElementById('sculpt-style')) {
  const st = document.createElement('style');
  st.id = 'sculpt-style';
  st.textContent = '.sculptPanel .sl{display:grid;grid-template-columns:150px 1fr 58px;align-items:center;gap:6px;margin:1px 0}.sculptPanel .sl span{white-space:pre;font-size:12px}.sculptPanel .row{display:flex;flex-wrap:wrap;gap:4px;margin:4px 0;align-items:center}.sculptPanel .lab{margin-top:10px;font-weight:600;border-bottom:1px solid #444}.sculptPanel button.on{background:#e8a33d;color:#111}.sculptPanel .sc-layer input[type=text]{width:90px}.sculptPanel .sumbox{font-size:12px;opacity:.85;margin-bottom:6px}';
  document.head.append(st);
}

export function openSculpt(env) {
  const { renderer, camera, controls, scene, man } = env;
  const fig = man.fig;
  const canvas = renderer.domElement;
  const S = startSculpt(fig, normalizeBody(man.body));
  let L = normalizeLayers(man.body?.layers) ?? null;
  const state = { brush: { kind: 'pull', radius: 0.04, strength: 0.5, falloff: 'smooth', mirror: true }, hold: true, kit: false, skin: true, showMask: true, scar: null, wx: { channel: 'wet', v: 0 } };
  // his kit off, his skin shown, his pose held, the camera on him
  const kit = [...['helmet', 'pack', 'rifle', 'mag', 'secondary', 'carrier', 'knife', 'sidePistol', 'torch'].map((k) => fig.parts[k]), fig.sling, fig.sheath, fig.flashBelt].filter(Boolean);
  const kitWas = kit.map((o) => o.visible);
  const setKit = (on) => kit.forEach((o, i) => (o.visible = on && kitWas[i]));
  setKit(false);
  skinView(fig, true);
  const holdPose = (on) => {
    const a = fig.current;
    if (!a) return;
    if (on) fig.setPhase(a.time / Math.max(1e-3, a.getClip().duration));
    else fig.setPhase(null);
  };
  holdPose(true);
  const camWas = { p: camera.position.clone(), t: controls.target.clone() };
  fig.group.updateMatrixWorld(true);
  const chest = fig.bones.chest.getWorldPosition(new THREE.Vector3());
  const fwd = new THREE.Vector3(0, 0, 1).applyQuaternion(fig.group.getWorldQuaternion(new THREE.Quaternion()));
  controls.target.copy(chest).add(new THREE.Vector3(0, -0.2, 0));
  camera.position.copy(controls.target).addScaledVector(fwd, 2.6).add(new THREE.Vector3(0.4, 0.15, 0));
  controls.update();

  // the brush's ring on his skin
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.92, 1, 40), new THREE.MeshBasicMaterial({ color: 0xffd36b, transparent: true, opacity: 0.85, depthTest: false, side: THREE.DoubleSide }));
  ring.renderOrder = 20;
  ring.visible = false;
  scene.add(ring);
  // the mask shown on him: his live meshes again, coloured where it holds
  const maskMat = new THREE.MeshBasicMaterial({ color: 0x3060ff, vertexColors: true, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
  const maskMeshes = [];
  const buildMask = () => {
    for (const m of maskMeshes) m.parent?.remove(m), m.geometry.dispose();
    maskMeshes.length = 0;
    if (!state.showMask) return;
    for (const { mesh, part } of S.meshes) {
      const g = new THREE.BufferGeometry();
      for (const k of ['position', 'skinIndex', 'skinWeight']) g.setAttribute(k, mesh.geometry.attributes[k]);
      g.setIndex(mesh.geometry.index);
      g.setAttribute('color', new THREE.BufferAttribute(new Uint8Array(part.n * 4), 4, true));
      const m = new THREE.SkinnedMesh(g, maskMat);
      m.frustumCulled = false;
      m.renderOrder = 5;
      mesh.parent.add(m);
      m.bind(mesh.skeleton, mesh.bindMatrix);
      maskMeshes.push(m);
    }
    paintMask(null);
  };
  const paintMask = (changed) => {
    maskMeshes.forEach((m, pi) => {
      const P = S.meshes[pi].part, c = m.geometry.attributes.color;
      const ids = changed ? changed[pi] : Array.from({ length: P.n }, (_, i) => i);
      for (const i of ids) {
        const b = P.M.base;
        const v = S.doc.maskAt(b[i * 3], b[i * 3 + 1], b[i * 3 + 2]);
        c.array.set([40, 90, 255, Math.round(v * 150)], i * 4);
      }
      c.needsUpdate = true;
      m.geometry.attributes.position = S.meshes[pi].mesh.geometry.attributes.position;
    });
  };

  // his body set as it is now (after a stroke, a slider), debounced
  let commitT = 0;
  const commit = (now = false) => {
    clearTimeout(commitT);
    const go = () => {
      const B = normalizeBody({ ...S.body(), layers: L });
      man.body = B;
      env.setBody?.(B, { live: true });
      readOut();
    };
    if (now) go();
    else commitT = setTimeout(go, 250);
  };
  let layersT = 0;
  const layersChanged = () => {
    cancelAnimationFrame(layersT);
    layersT = requestAnimationFrame(() => {
      S.setLayers(L);
      buildMask();
      commit();
    });
  };

  /* ---------- the pointer: the brush ---------- */
  const ndc = new THREE.Vector2(), ray = new THREE.Raycaster();
  const rayOf = (ev) => {
    const r = canvas.getBoundingClientRect();
    ndc.set(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    return ray.ray;
  };
  let stroke = null, pending = null, raf = 0;
  const showRing = (h) => {
    if (!h) return (ring.visible = false);
    ring.visible = true;
    ring.position.fromArray(h.world);
    // (its normal in the world: the bind normal turned by his main bone there)
    const n = new THREE.Vector3(...h.n);
    const SI = h.mesh.geometry.attributes.skinIndex.array, SW = h.mesh.geometry.attributes.skinWeight.array;
    let best = 0;
    for (let k = 1; k < 4; k++) if (SW[h.i * 4 + k] > SW[h.i * 4 + best]) best = k;
    n.transformDirection(new THREE.Matrix4().fromArray(h.mesh.skeleton.boneMatrices, SI[h.i * 4 + best] * 16));
    ring.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), n);
    ring.scale.setScalar(state.brush.radius);
    ring.material.color.set(state.brush.kind === 'mask' || state.brush.kind === 'unmask' ? 0x5a8cff : state.brush.kind === 'push' || state.brush.kind === 'crease' ? 0xff8a5a : 0xffd36b);
  };
  const step = () => {
    raf = 0;
    const ev = pending;
    pending = null;
    if (!ev) return;
    const R = rayOf(ev);
    if (stroke?.grab) {
      // grab: the move in the plane facing the camera through where it took hold, into the bind pose
      const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(camera.getWorldDirection(new THREE.Vector3()).negate(), stroke.at);
      const q = R.intersectPlane(plane, new THREE.Vector3());
      if (!q) return;
      const d = q.clone().sub(stroke.last);
      stroke.last.copy(q);
      const ch = S.stroke(state.brush, { ...stroke.hit, d: S.toBind(stroke.hit, d.toArray()) });
      if (state.showMask) paintMask(null);
      void ch;
      return;
    }
    const h = S.pick(R.origin.toArray(), R.direction.toArray());
    showRing(h);
    if (!stroke || !h) return;
    if (stroke.last && Math.hypot(h.world[0] - stroke.last[0], h.world[1] - stroke.last[1], h.world[2] - stroke.last[2]) < state.brush.radius * 0.2) return;
    stroke.last = h.world;
    const ch = S.stroke(state.brush, h);
    if (state.showMask && (state.brush.kind === 'mask' || state.brush.kind === 'unmask')) paintMask(ch);
  };
  const onDown = (ev) => {
    if (ev.target !== canvas || ev.button !== 0) return;
    const R = rayOf(ev);
    const h = S.pick(R.origin.toArray(), R.direction.toArray());
    if (!h) return; // (beside him: the camera turns as ever)
    ev.stopImmediatePropagation();
    ev.preventDefault();
    controls.enabled = false;
    canvas.setPointerCapture?.(ev.pointerId);
    if (state.scar) {
      // a scar: its two ends clicked on him
      state.scar.push(h.p);
      if (state.scar.length === 2) {
        const [a, b] = state.scar;
        const Lw = Lnow();
        L = normalizeLayers({ ...Lw, skin: { ...Lw.skin, scars: [...Lw.skin.scars, [...a, ...b, 0.006]].slice(-MAX_SCARS) } });
        state.scar = null;
        commit(true);
        draw();
      }
      return;
    }
    S.begin();
    stroke = { hit: h, grab: state.brush.kind === 'grab', at: new THREE.Vector3(...h.world), last: state.brush.kind === 'grab' ? new THREE.Vector3(...h.world) : null };
    if (!stroke.grab) {
      stroke.last = h.world;
      S.stroke(state.brush, h);
    }
  };
  const onMove = (ev) => {
    if (ev.target !== canvas && !stroke) return;
    pending = ev;
    raf ||= requestAnimationFrame(step);
  };
  const onUp = () => {
    controls.enabled = true;
    if (!stroke) return;
    stroke = null;
    if (S.end()) {
      if (state.showMask) paintMask(null);
      commit();
      readOut();
    }
  };
  const onKey = (ev) => {
    if (ev.target?.tagName === 'INPUT' && ev.target.type === 'text') return;
    const z = (ev.ctrlKey || ev.metaKey) && ev.code === 'KeyZ';
    if (z && !ev.shiftKey) (undo(), ev.preventDefault());
    else if ((ev.ctrlKey || ev.metaKey) && (ev.code === 'KeyY' || (z && ev.shiftKey))) (redo(), ev.preventDefault());
    else if (ev.key === '[') setRadius(state.brush.radius / 1.15);
    else if (ev.key === ']') setRadius(state.brush.radius * 1.15);
  };
  window.addEventListener('pointerdown', onDown, true);
  window.addEventListener('pointermove', onMove, true);
  window.addEventListener('pointerup', onUp, true);
  window.addEventListener('keydown', onKey);
  const undo = () => {
    if (S.undo()) after();
  };
  const redo = () => {
    if (S.redo()) after();
  };
  const after = () => {
    S.refreshAll();
    if (state.showMask) paintMask(null);
    commit();
    draw();
  };

  /* ---------- the panel ---------- */
  let body = null, readEl = null, radiusIn = null;
  const el = (tag, props = {}, ...kids) => {
    const e = Object.assign(document.createElement(tag), props);
    e.append(...kids);
    return e;
  };
  const btn = (label, fn, title = '', on = false, id = '') => {
    const b = el('button', { type: 'button', textContent: label, title, className: on ? 'on' : '' });
    if (id) b.dataset.id = id;
    b.addEventListener('click', fn);
    return b;
  };
  const slider = (label, value, min, max, stepv, on, fmt = (v) => v.toFixed(2), title = '') => {
    const row = el('label', { className: 'sl', title });
    const out = el('output', { textContent: fmt(value) });
    const i = el('input', { type: 'range', min, max, step: stepv, value });
    i.addEventListener('input', () => {
      out.textContent = fmt(+i.value);
      on(+i.value, false);
    });
    i.addEventListener('change', () => on(+i.value, true));
    row.append(el('span', { textContent: label }), i, out);
    return row;
  };
  const head = (t) => el('div', { className: 'lab', textContent: t });
  const setRadius = (r) => {
    state.brush.radius = Math.max(0.005, Math.min(0.2, r));
    if (radiusIn) radiusIn.value = state.brush.radius * 100;
  };
  const readOut = () => {
    if (!readEl) return;
    const B = normalizeBody({ ...S.body(), layers: L });
    const st = bodyStats(B);
    const sk = skinDetail(L);
    readEl.textContent = `${man.name}: ${st.stature.toFixed(2)} m · ${Math.round(st.mass)} kg · ${Math.round(st.fat * 100)} % fat · strength ×${st.strength.toFixed(2)} · veins ${Math.round(sk.veins * 100)} % · sculpt ${S.doc.bytes()} B saved`;
  };
  const Lnow = () => L ?? normalizeLayers({ ...LAYERS_AVG, fat: { ...LAYERS_AVG.fat } }) ?? JSON.parse(JSON.stringify(LAYERS_AVG));
  const setL = (fn, done) => {
    const X = JSON.parse(JSON.stringify(Lnow()));
    fn(X);
    L = normalizeLayers(X);
    layersChanged();
    if (done) commit();
  };
  const draw = () => {
    if (!body) return;
    body.replaceChildren();
    readEl = el('div', { className: 'sumbox' });
    readEl.dataset.id = 'sculptRead';
    body.append(readEl);
    // brushes
    body.append(head('Brush'));
    const br = el('div', { className: 'row' });
    for (const k of [...BRUSH_KEYS, 'mask', 'unmask'])
      br.append(btn(k === 'mask' ? '🖌 Mask' : k === 'unmask' ? '🧽 Unmask' : BRUSHES[k].label, () => ((state.brush.kind = k), (state.scar = null), draw()), k === 'mask' ? 'Paint the mask: where it is, the brushes do not reach' : k === 'unmask' ? 'Erase the mask' : BRUSHES[k].note, state.brush.kind === k, 'brush-' + k));
    body.append(br);
    const rr = slider('Radius (cm)', state.brush.radius * 100, 0.5, 20, 0.5, (v) => setRadius(v / 100), (v) => v.toFixed(1), '[ and ] change it too');
    radiusIn = rr.querySelector('input');
    body.append(rr, slider('Strength', state.brush.strength, 0.02, 1, 0.01, (v) => (state.brush.strength = v)));
    const fall = el('select');
    for (const k of Object.keys(FALLOFFS)) fall.add(new Option(k, k, false, k === state.brush.falloff));
    fall.addEventListener('change', () => (state.brush.falloff = fall.value));
    const sym = el('input', { type: 'checkbox', checked: state.brush.mirror });
    sym.addEventListener('change', () => (state.brush.mirror = sym.checked));
    body.append(el('label', { className: 'sl ag' }, el('span', { textContent: 'Falloff' }), fall), el('label', { className: 'sl ag', title: 'Each dab mirrored across his middle (an arm onto the other arm by its own frame)' }, el('span', { textContent: 'Symmetry (X)' }), sym));
    const hist = el('div', { className: 'row' });
    hist.append(btn('↶ Undo', undo, 'Ctrl+Z', false, 'undo'), btn('↷ Redo', redo, 'Ctrl+Y', false, 'redo'));
    body.append(hist);
    // the mask
    body.append(head('Mask'));
    const mk = el('div', { className: 'row' });
    mk.append(
      btn(state.showMask ? '👁 Shown' : '👁 Hidden', () => ((state.showMask = !state.showMask), buildMask(), draw()), 'Show the mask on him', state.showMask, 'maskShow'),
      btn('⇄ Invert', () => (S.doc.invertMask(), after()), 'What is held is free, what is free held'),
      btn('✕ Clear', () => (S.doc.clearMask(), after()), 'No mask'),
    );
    body.append(mk);
    // layers
    body.append(head('Layers (each a strength to dial in or out)'));
    S.doc.layers.forEach((Ly, i) => {
      const row = el('div', { className: 'row sc-layer' });
      const pick = el('input', { type: 'radio', name: 'scLayer', checked: i === S.doc.active, title: 'Brush this layer' });
      pick.addEventListener('change', () => (S.doc.active = i));
      const name = el('input', { type: 'text', value: Ly.name, size: 10 });
      name.addEventListener('change', () => (S.doc.renameLayer(i, name.value), commit()));
      const k = el('input', { type: 'range', min: 0, max: 2, step: 0.05, value: Ly.k, title: 'Its strength: 0 off, 1 as sculpted' });
      const out = el('output', { textContent: Ly.k.toFixed(2) });
      k.addEventListener('input', () => {
        S.doc.setStrength(i, +k.value);
        out.textContent = (+k.value).toFixed(2);
        S.refreshAll();
      });
      k.addEventListener('change', () => commit());
      row.append(pick, name, k, out, btn('✕', () => (S.doc.removeLayer(i), after()), 'Remove this layer'));
      body.append(row);
    });
    body.append(el('div', { className: 'row' }, btn('＋ Layer', () => (S.doc.addLayer(), draw()), 'A new layer, brushed from now')));
    // muscle
    const Lc = Lnow();
    body.append(head('Muscle (volume · definition)'));
    const mp = el('select');
    mp.add(new Option('Build…', ''));
    for (const k of LAYER_PRESET_KEYS) mp.add(new Option(LAYER_PRESETS[k].label, k));
    mp.addEventListener('change', () => {
      if (!mp.value) return;
      const P = layersPreset(mp.value);
      L = P ? normalizeLayers({ ...P, skin: { ...P.skin, scars: Lc.skin.scars } }) : null;
      layersChanged();
      commit();
      draw();
    });
    body.append(el('label', { className: 'sl ag' }, el('span', { textContent: 'Start from' }), mp));
    for (const k of MUSCLE_KEYS) {
      body.append(slider(MUSCLES[k].label, Lc.muscle[k].v, -1, 1, 0.05, (v, done) => setL((X) => (X.muscle[k].v = v), done), (v) => (v >= 0 ? '+' : '') + v.toFixed(2)));
      body.append(slider('  definition', Lc.muscle[k].d, 0, 1, 0.05, (v, done) => setL((X) => (X.muscle[k].d = v), done)));
    }
    // fat
    body.append(head('Fat'));
    body.append(slider('Body fat', Lc.fat.total, FAT_RANGE[0], FAT_RANGE[1], 0.01, (v, done) => setL((X) => (X.fat.total = v), done), (v) => Math.round(v * 100) + ' %'));
    for (const k of FAT_KEYS) body.append(slider('  ' + FAT_REGIONS[k].label, Lc.fat[k], 0, 2, 0.05, (v, done) => setL((X) => (X.fat[k] = v), done), (v) => '×' + v.toFixed(2)));
    // skin
    body.append(head('Skin'));
    const sk = skinDetail(L);
    for (const [k, label] of [['veins', 'Veins'], ['tendons', 'Tendons'], ['age', 'Age']]) body.append(slider(label + (Lc.skin[k] == null && k !== 'age' ? ' (auto)' : ''), sk[k], 0, 1, 0.05, (v, done) => setL((X) => (X.skin[k] = v), done)));
    const scars = el('div', { className: 'row' });
    scars.append(
      btn(state.scar ? '✚ Click its two ends…' : `✚ Scar (${Lc.skin.scars.length}/${MAX_SCARS})`, () => ((state.scar = []), draw()), 'Click its two ends on him', !!state.scar, 'addScar'),
      btn('✕ Scars', () => setL((X) => (X.skin.scars = []), true), 'Take his scars off'),
      btn('Auto', () => setL((X) => ((X.skin.veins = null), (X.skin.tendons = null)), true), 'Veins and tendons by his leanness and muscle'),
    );
    body.append(scars);
    // see into him; how he is shown
    body.append(head('See into him · how he is shown'));
    const vw = el('div', { className: 'row' });
    const am = env.anatomyMode?.() ?? 'off';
    for (const [m, label] of [['xray', '🦴 X-ray'], ['echo', '🫀 Echo'], ['off', 'Skin']]) vw.append(btn(label, () => (env.anatomy?.(m), draw()), m === 'echo' ? 'His vessels and organs, his muscle and fat as shells over them' : '', am === m, 'anat-' + m));
    vw.append(
      btn('👕 Clothes', () => ((state.skin = !state.skin), skinView(fig, state.skin), draw()), 'His clothes drawn, or his skin', !state.skin, 'clothes'),
      btn('🎒 Kit', () => ((state.kit = !state.kit), setKit(state.kit), draw()), 'His helmet, pack, plate carrier and weapons', state.kit),
      btn('⏸ Hold pose', () => ((state.hold = !state.hold), holdPose(state.hold), draw()), 'His clip stopped where it is (sculpt in any pose)', state.hold, 'hold'),
    );
    body.append(vw);
    // the weather (phase 5's masks): previewed on every region
    body.append(head('Weather on his skin (preview)'));
    const ch = el('select');
    for (const c of WX_CHANNELS) ch.add(new Option(c, c, false, c === state.wx.channel));
    const W = skinMasks(fig);
    ch.addEventListener('change', () => ((state.wx.channel = ch.value), W.clear().each(ch.value, state.wx.v)));
    body.append(el('label', { className: 'sl ag' }, el('span', { textContent: 'Channel' }), ch), slider('Amount', state.wx.v, 0, 1, 0.05, (v) => ((state.wx.v = v), W.clear().each(state.wx.channel, v))));
    readOut();
  };
  const ov = openOverlay({
    title: `Sculpt: ${man.name}`,
    subtitle: 'Brush on him (the left button); turn round him beside him. His muscle, fat and skin below.',
    host: env.host ?? null,
    section: env.section,
    dock: 'left',
    mount: (b) => {
      body = b;
      b.classList?.add('sculptPanel');
      // (the view's middle moved right of the panel: he is framed in what is free of it)
      requestAnimationFrame(() => {
        // (the Rig frames him in the free stage between its docks: its own rule)
        if (env.reframe) return env.reframe();
        const pr = b.parentElement?.getBoundingClientRect?.(), cr = canvas.getBoundingClientRect?.();
        if (!pr || !cr?.width || pr.right <= cr.left) return;
        const k = renderer.getPixelRatio?.() ?? 1, w = cr.width * k, h = cr.height * k;
        camera.setViewOffset?.(w, h, -((pr.right - cr.left) / 3.4) * k, 0, w, h);
      });
      draw();
      buildMask();
    },
    onClose: () => close(),
  });
  let closed = false;
  function close() {
    if (closed) return;
    closed = true;
    clearTimeout(commitT);
    window.removeEventListener('pointerdown', onDown, true);
    window.removeEventListener('pointermove', onMove, true);
    window.removeEventListener('pointerup', onUp, true);
    window.removeEventListener('keydown', onKey);
    const B = normalizeBody({ ...S.body(), layers: L });
    for (const m of maskMeshes) m.parent?.remove(m), m.geometry.dispose();
    scene.remove(ring);
    S.close();
    skinView(fig, false);
    skinMasks(fig).clear();
    setKit(true);
    holdPose(false);
    controls.enabled = true;
    camera.clearViewOffset?.();
    camera.position.copy(camWas.p);
    controls.target.copy(camWas.t);
    man.body = B;
    env.setBody?.(B, { live: false });
    if (ov.back?.isConnected) ov.close();
    if (typeof window !== 'undefined' && window.rigSculpt?.api === S) window.rigSculpt = null;
    env.onClose?.();
  }
  const out = {
    close,
    api: S,
    state,
    overlay: ov,
    /** His layers set from outside (a preset, a test, a capture): baked live, set on him. */
    setLayers(L2) {
      L = normalizeLayers(L2);
      layersChanged();
      commit();
      draw();
    },
    redraw: () => (draw(), buildMask()),
    env,
  };
  // (the open sculpt mode, for the page's console and captures)
  if (typeof window !== 'undefined') window.rigSculpt = out;
  return out;
}
