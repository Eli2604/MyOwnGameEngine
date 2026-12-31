/**
 * The 📏 length scale and the 📏 Measure panel (FEAT-514, WP-MEASURE): in the Rig (View › Show › 📏 Ruler, 📏 Measure…;
 * `&ruler=1`, `&measure=1` or `&measure=<key>`) and in human.html (the 📏 button in its top bar, the same query). Editor
 * tools: never drawn in the game or Play.
 *
 *  - **The ruler**: a scale standing on the floor beside the figure (src/files/rules/measure.json ruler.at, in his frame),
 *    its marks every cm, a longer one every 5, labelled every 10 cm; feet and inches on its other side (labelled every 6″
 *    and at each foot); its top a little over his height, a line across at his height with it written (cm, feet and inches).
 *  - **The measurements** (operator/measureFig.js, sim/measure.js): his girths (head, neck, chest, under-bust, waist, hips,
 *    upper arm, wrist, thigh, calf, ankle) and lengths (height, shoulders, arm, inside leg, back, head, hand, foot) read
 *    from his body at rest on the measuring body (measureFig.js measureKit: the same surface the assistant and node read,
 *    whichever meshes he shows; 'Measuring…' till it is made), listed in cm and in; the one picked drawn on him (a loop for a girth, a line for a length), on
 *    his bones as he moves.
 *  - **The free tape**: ✚ Free tape, then two clicks on his skin: the straight distance between them, drawn.
 *  - **Sizing**: a target typed beside a measurement (cm), then ⇢ Size to these: his body's sliders moved to reach them
 *    (sim/measure.js solveSizing on the measuring body; the height by the long bones, the head by its size, the frame's
 *    widths, the waist by his fatness), set on him (his clothes draped again as for any change of body) and read back;
 *    what could not be reached said with how far off it is.
 *  - The words follow the sex of the body measured (his / her: words).
 *
 * mountMeasure({ scene, camera, dom (the canvas), host? (the panel's parent: document.body), figure: () => fig | null,
 *   body?: () => the body given (his setter's), setBody?(B) (the page's: the sliders follow), top?: px, place?: the panel's css
 *   place ('right:300px;top:8px') }) →
 *   { update() (each frame), ruler(on?) → on, open(on?) → on, pick(key), measure() → M, size(targets) → result, tape(on?), dispose() }
 */
import * as THREE from 'three';
import { measureFigureAt, figureMeasurer, anchorOf, measureKit, measureKitNow } from '../operator/measureFig.js';
import { rulerMarks, MEASURE, MEASURE_KEYS, SIZABLE, solveSizing, tapeCm, feetInches } from '../sim/measure.js';
import { sexOf } from '../sim/bodyDesign.js';
import { labelSprite } from './benchOverlays.js';
import { h } from '../ui/dom.js';

const RU = MEASURE.ruler;
const COL = { ruler: '#e8e2c8', inch: '#b9c7d8', pick: '#ffd24a', tape: '#7fe0ff', top: '#ff9a6a' };
// (overlay lines, unlit, over everything: as the Rig's bench overlays, rig/rigBench.js LINE)
const LINE = (color, opacity = 0.95) => new THREE.LineBasicMaterial({ color, transparent: true, opacity, depthTest: false });
const lineOf = (pts, mat, loop = false) => {
  const g = new THREE.BufferGeometry().setFromPoints(pts.map((p) => (p.isVector3 ? p : new THREE.Vector3(...p))));
  const l = loop ? new THREE.LineLoop(g, mat) : new THREE.Line(g, mat);
  l.renderOrder = 41;
  l.frustumCulled = false;
  return l;
};
const label = (text, colour, k = 0.55) => {
  const s = labelSprite('measure.label');
  s.setText(text, colour);
  s.scale.multiplyScalar(k);
  return s;
};
const cmIn = (cm) => `${cm.toFixed(1)} cm · ${(cm / 2.54).toFixed(1)} in`;
/** The panel's words for a body's sex (sim/bodyDesign.js sexOf): { his, him, he, His, He }. */
export function words(B) {
  const f = sexOf(B) === 'female';
  return f ? { his: 'her', him: 'her', he: 'she', His: 'Her', He: 'She' } : { his: 'his', him: 'him', he: 'he', His: 'His', He: 'He' };
}

/** The ruler's lines and labels for a height h (m), in his frame (its foot at ruler.at). */
export function buildRuler(hM) {
  const g = new THREE.Group();
  g.name = 'measure.ruler';
  g.position.fromArray(RU.at);
  const R = rulerMarks(hM);
  const w = RU.width;
  const seg = [];
  // its two edges, cm on the right edge (+x) facing him, inches on the left
  seg.push([w / 2, 0, 0], [w / 2, R.top, 0], [-w / 2, 0, 0], [-w / 2, R.top, 0], [-w / 2, R.top, 0], [w / 2, R.top, 0]);
  for (const m of R.cm) {
    const c = Math.round(m.y * 100), len = m.major ? 0.035 : c % 5 === 0 ? 0.022 : 0.012;
    seg.push([w / 2, m.y, 0], [w / 2 - len, m.y, 0]);
  }
  const ins = [];
  for (const m of R.inch) {
    const i = Math.round(m.y / 0.0254), len = m.foot ? 0.035 : i % 6 === 0 ? 0.024 : 0.012;
    ins.push([-w / 2, m.y, 0], [-w / 2 + len, m.y, 0]);
  }
  const sg = new THREE.BufferGeometry().setFromPoints(seg.map((p) => new THREE.Vector3(...p)));
  const ls = new THREE.LineSegments(sg, LINE(COL.ruler));
  const ig = new THREE.BufferGeometry().setFromPoints(ins.map((p) => new THREE.Vector3(...p)));
  const li = new THREE.LineSegments(ig, LINE(COL.inch));
  for (const l of [ls, li]) (l.renderOrder = 41), (l.frustumCulled = false);
  g.add(ls, li);
  for (const m of R.cm)
    if (m.label && m.y > 0) {
      const s = label(m.label, COL.ruler, 0.4);
      s.position.set(w / 2 + 0.008, m.y, 0);
      g.add(s);
    }
  for (const m of R.inch)
    if (m.label && m.y > 0) {
      const s = label(m.label, COL.inch, 0.4);
      s.center.set(1, 0.5);
      s.position.set(-w / 2 - 0.008, m.y, 0);
      g.add(s);
    }
  // his height: a line across from the ruler to over his head, written
  const top = lineOf([[w / 2, hM, 0], [-RU.at[0], hM, -RU.at[2]]], LINE(COL.top, 0.85));
  const tl = label(`${(hM * 100).toFixed(1)} cm · ${feetInches(hM * 100)}`, COL.top, 0.55);
  tl.position.set(w / 2 + 0.01, hM + 0.03, 0);
  g.add(top, tl);
  g.userData.h = hM;
  return g;
}

export function mountMeasure(o) {
  const { scene, camera, dom } = o;
  const layer = new THREE.Group();
  layer.name = 'measure';
  scene.add(layer);
  // (the ruler follows his place on the stage: his group's world matrix each frame)
  const holder = new THREE.Group();
  holder.matrixAutoUpdate = false;
  layer.add(holder);
  const drawn = new THREE.Group(); // (the picked measurement and the tape, world points each frame)
  layer.add(drawn);
  const S = { ruler: false, open: false, pick: null, M: null, J: null, B: undefined, fig: null, tape: false, ends: [], targets: {}, note: '' };
  let rulerObj = null, pickObj = null, tapeObj = null;

  /* ---------- measuring ---------- */
  function measure(force = false) {
    const fig = o.figure?.();
    if (!fig?.A) return null;
    if (!force && S.fig === fig && S.B === fig.body && S.M) return S.M;
    let R;
    try {
      R = measureFigureAt(fig);
      if (!R) {
        // (the measuring body being made: said, measured once it is in; the frame's update asks again meanwhile)
        Object.assign(S, { M: null, J: null, fig, B: fig.body, err: null, wait: true });
        if (S.open && note) note.textContent = 'Measuring… (the measuring body is being made)';
        measureKit().then(() => S.wait && measure(true), () => {});
        return null;
      }
    } catch (e) {
      // (not measured: said once, not tried again till his body changes; the page's frame goes on)
      console.warn('📏 measure:', e);
      Object.assign(S, { M: null, J: null, fig, B: fig.body, err: e, wait: false });
      return null;
    }
    Object.assign(S, { M: R.M, J: R.J, fig, B: fig.body, err: null, wait: false });
    const M = R.M;
    if (rulerObj) dropRuler();
    if (pickObj) dropPick();
    if (S.open) fill();
    return M;
  }
  const dispose3 = (obj) => obj?.traverse((c) => (c.geometry?.dispose(), c.material?.map?.dispose(), c.material?.dispose()));
  function dropRuler() {
    holder.remove(rulerObj);
    dispose3(rulerObj);
    rulerObj = null;
  }
  function dropPick() {
    drawn.remove(pickObj);
    dispose3(pickObj);
    pickObj = null;
  }
  /** A point of his body at rest where his bone has it now (world). */
  const _v = new THREE.Vector3();
  function posed(p, name, out = new THREE.Vector3()) {
    const b = S.fig?.bones?.[name], J = S.J?.[name];
    if (!b || !J) return out.fromArray(p).applyMatrix4(S.fig.group.matrixWorld);
    return out.set(p[0] - J[0], p[1] - J[1], p[2] - J[2]).applyMatrix4(b.matrixWorld);
  }
  function makePick() {
    const m = S.M?.[S.pick];
    if (!m) return null;
    const g = new THREE.Group();
    const pts = m.loop ?? m.line;
    // (each point on the bone nearest it at rest: a loop round the waist moves with the spine, a line's ends with their joints)
    const anchors = pts.map((p) => anchorOf(S.J, p));
    const l = lineOf(pts.map(() => [0, 0, 0]), LINE(COL.pick), !!m.loop);
    const tag = label(`${m.label}: ${cmIn(m.cm)}`, COL.pick, 0.6);
    g.add(l, tag);
    g.userData = { pts, anchors, line: l, tag };
    return g;
  }
  function posePick() {
    const { pts, anchors, line, tag } = pickObj.userData;
    const P = line.geometry.attributes.position;
    let best = -Infinity;
    pts.forEach((p, i) => {
      posed(p, anchors[i], _v);
      P.setXYZ(i, _v.x, _v.y, _v.z);
      if (_v.x > best) (best = _v.x), tag.position.copy(_v);
    });
    P.needsUpdate = true;
    tag.position.x += 0.03;
  }

  /* ---------- the free tape ---------- */
  const ray = new THREE.Raycaster();
  let down = null;
  function bodyMeshes(fig) {
    const out = [];
    fig.group.traverseVisible((m) => m.isSkinnedMesh && m.skeleton === fig.skel && out.push(m));
    if (fig.ictMesh?.visible) out.push(fig.ictMesh);
    return out;
  }
  function onDown(e) {
    down = S.tape && e.button === 0 ? [e.clientX, e.clientY] : null;
  }
  function onUp(e) {
    if (!down || !S.tape) return;
    const moved = Math.hypot(e.clientX - down[0], e.clientY - down[1]);
    down = null;
    if (moved > 4) return;
    const fig = o.figure?.();
    if (!fig) return;
    const r = dom.getBoundingClientRect();
    ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), camera);
    const hit = ray.intersectObjects(bodyMeshes(fig), false)[0];
    if (!hit) return;
    // (kept on the nearest bone: the tape's ends move with him)
    let bone = null, d = Infinity;
    for (const b of Object.values(fig.bones ?? {})) {
      if (!b?.isBone) continue;
      const e2 = b.getWorldPosition(_v).distanceTo(hit.point);
      if (e2 < d) (d = e2), (bone = b);
    }
    if (!bone) return;
    if (S.ends.length >= 2) S.ends = [];
    S.ends.push({ bone, local: bone.worldToLocal(hit.point.clone()) });
    if (tapeObj) (drawn.remove(tapeObj), dispose3(tapeObj), (tapeObj = null));
    showTape();
  }
  dom?.addEventListener('pointerdown', onDown);
  dom?.addEventListener('pointerup', onUp);
  const tapeWorld = () => S.ends.map((e) => e.bone.localToWorld(e.local.clone()));
  function showTape() {
    const P = tapeWorld();
    if (P.length < 2) {
      if (tapeOut) tapeOut.textContent = P.length ? `Click a second point on ${W().him}.` : `Click two points on ${W().him}.`;
      return;
    }
    tapeObj = new THREE.Group();
    const l = lineOf(P, LINE(COL.tape));
    const cm = tapeCm(P[0].toArray(), P[1].toArray());
    const tag = label(`${cmIn(cm)} straight`, COL.tape, 0.6);
    tapeObj.add(l, tag);
    tapeObj.userData = { line: l, tag };
    drawn.add(tapeObj);
    if (tapeOut) tapeOut.textContent = `Free tape: ${cmIn(cm)} straight (two more clicks: a new tape).`;
  }
  function poseTape() {
    const P = tapeWorld();
    const { line, tag } = tapeObj.userData;
    const A = line.geometry.attributes.position;
    P.forEach((p, i) => A.setXYZ(i, p.x, p.y, p.z));
    A.needsUpdate = true;
    tag.position.copy(P[0]).lerp(P[1], 0.5);
    tag.position.y += 0.03;
  }

  /* ---------- the panel ---------- */
  let panel = null, list = null, note = null, tapeOut = null, hint = null;
  /** The words for the body measured now (his / her). */
  const W = () => words(o.body?.() ?? S.fig?.body ?? o.figure?.()?.body ?? null);
  /** The panel's hint, in the words of the body measured. */
  const hintText = (w) => `Read from ${w.his} body at rest (${w.his} bare skin under ${w.his} clothes), on the measuring body all the tools read. A girth: the tape round the section at its level; a click on a row draws it on ${w.him}. Type a target (cm) beside a measurement and ⇢ Size to these: ${w.his} sliders follow.`;
  const btn = (text, title, id, fn) => {
    const b = h('button', { type: 'button', textContent: text, title });
    b.dataset.id = id;
    b.addEventListener('click', fn);
    return b;
  };
  function makePanel() {
    panel = h('div', { className: 'measurePanel' });
    panel.dataset.id = 'measurePanel';
    panel.style.cssText = `position:fixed;${o.place ?? `right:8px;top:${o.top ?? 56}px`};z-index:1200;width:330px;max-height:calc(100vh - ${(o.top ?? 56) + 16}px);overflow:auto;background:#1d2024ee;color:#ddd;border:1px solid #444;border-radius:6px;padding:8px;font:12px system-ui`;
    const head = h('div', { style: 'display:flex;align-items:center;gap:6px;margin-bottom:6px' }, h('b', { textContent: '📏 Measure', style: 'flex:1' }), btn('×', 'Close the panel', 'measureClose', () => open(false)));
    const tools = h('div', { style: 'display:flex;flex-wrap:wrap;gap:4px;margin-bottom:6px' },
      btn('📏 Ruler', 'The length scale beside the figure (cm, feet and inches; &ruler=1)', 'measureRuler', () => ruler(!S.ruler)),
      btn('✚ Free tape', 'Click two points on the skin: the distance between them', 'measureTape', () => tape(!S.tape)),
      btn('⇢ Size to these', 'The body moved to reach the targets typed (cm): the sliders follow', 'measureSize', () => sizeFromInputs()),
      btn('Clear targets', 'Every target emptied', 'measureClear', () => ((S.targets = {}), fill())),
    );
    tapeOut = h('div', { style: 'color:#7fe0ff;margin:2px 0 6px', textContent: '' });
    tapeOut.dataset.id = 'measureTapeOut';
    list = h('table', { style: 'width:100%;border-collapse:collapse' });
    list.dataset.id = 'measureList';
    note = h('div', { style: 'color:#aaa;margin-top:6px;white-space:pre-wrap' });
    note.dataset.id = 'measureNote';
    hint = h('div', { style: 'color:#8a8f96;font-size:11px;margin-top:6px' });
    hint.dataset.id = 'measureHint';
    panel.append(head, tools, tapeOut, list, note, hint);
    (o.host ?? document.body).append(panel);
    for (const [b, on] of [['measureRuler', S.ruler], ['measureTape', S.tape]]) panel.querySelector(`[data-id="${b}"]`).style.background = on ? '#3a6ea5' : '';
  }
  function fill() {
    if (!panel) return;
    const M = S.M ?? (S.wait ? null : measure());
    const w = W();
    hint.textContent = hintText(w);
    list.replaceChildren();
    if (!M) return void (note.textContent = S.wait ? 'Measuring… (the measuring body is being made)' : 'No figure to measure.');
    const head = h('tr', {}, ...['', 'cm', 'in', 'target cm'].map((t) => h('th', { textContent: t, style: 'text-align:right;color:#8a8f96;font-weight:normal' })));
    list.append(head);
    for (const k of MEASURE_KEYS) {
      const m = M[k];
      if (!m) continue;
      const tr = h('tr', { style: `cursor:pointer;${S.pick === k ? 'background:#3a3420' : ''}`, title: `Draw the ${m.kind === 'girth' ? 'tape round' : 'line of'} the ${m.label.toLowerCase()} on ${w.him}` });
      tr.dataset.id = 'measure-' + k;
      tr.append(h('td', { textContent: (m.kind === 'girth' ? '◯ ' : '↕ ') + m.label }), h('td', { textContent: m.cm.toFixed(1), style: 'text-align:right;font-variant-numeric:tabular-nums' }), h('td', { textContent: m.in.toFixed(1), style: 'text-align:right;color:#aaa;font-variant-numeric:tabular-nums' }));
      const td = h('td', { style: 'text-align:right' });
      if (SIZABLE.includes(k)) {
        const inp = h('input', { type: 'number', step: '0.5', min: '1', placeholder: '–', value: S.targets[k] ?? '', style: 'width:58px;background:#2a2d31;color:#ddd;border:1px solid #444;border-radius:3px' });
        inp.dataset.id = 'measureTarget-' + k;
        inp.addEventListener('click', (e) => e.stopPropagation());
        inp.addEventListener('change', () => (inp.value === '' ? delete S.targets[k] : (S.targets[k] = +inp.value)));
        inp.addEventListener('keydown', (e) => e.key === 'Enter' && (inp.dispatchEvent(new Event('change')), sizeFromInputs()));
        td.append(inp);
      }
      tr.append(td);
      tr.addEventListener('click', () => pick(S.pick === k ? null : k));
      list.append(tr);
    }
    note.textContent = S.note;
  }
  function sizeFromInputs() {
    const T = { ...S.targets };
    if (!Object.keys(T).length) return void ((S.note = 'Type a target (cm) beside a measurement first.'), fill());
    note.textContent = 'Sizing…';
    setTimeout(() => size(T), 20);
  }
  /** His body sized to targets ({ key: cm }): set on him through the page's setter. → solveSizing's result. */
  function size(T) {
    const fig = o.figure?.();
    if (!fig) return null;
    // (his own body, else the one he is drawn with: a person's class body, a woman's without a body of her own)
    const B0 = o.body?.() ?? fig.bodyGiven ?? fig.body ?? null;
    // (solved on the measuring body, the one the panel reads: WP-MEASURE2; not in yet: sized once it is)
    if (!measureKitNow()) {
      S.note = 'Sizing once the measuring body is made…';
      if (note) note.textContent = S.note;
      measureKit().then(() => size(T), () => {});
      return null;
    }
    const r = solveSizing(B0, T, figureMeasurer(fig));
    if (o.setBody) o.setBody(r.body);
    else fig.setBody(r.body);
    const miss = Object.entries(r.off).filter(([, d]) => Math.abs(d) > MEASURE.solve.tolCm);
    S.note = r.ok ? `Sized: ${Object.entries(r.got).map(([k, v]) => `${k} ${v.toFixed(1)}`).join(', ')} cm.` : `Nearest ${words(r.body).he} can be: ${miss.map(([k, d]) => `${k} ${d > 0 ? '+' : ''}${d} cm off`).join(', ')} (the sliders at their ends).`;
    measure(true);
    fill();
    return r;
  }

  /* ---------- the switches ---------- */
  function ruler(on = !S.ruler) {
    S.ruler = !!on;
    if (!on && rulerObj) dropRuler();
    panel?.querySelector('[data-id="measureRuler"]')?.style.setProperty('background', on ? '#3a6ea5' : '');
    return S.ruler;
  }
  function open(on = !S.open) {
    S.open = !!on;
    if (on) {
      if (!panel) makePanel();
      panel.style.display = '';
      measure();
      fill();
    } else if (panel) panel.style.display = 'none';
    return S.open;
  }
  function pick(k) {
    S.pick = k && MEASURE_KEYS.includes(k) ? k : null;
    if (pickObj) dropPick();
    fill();
    return S.pick;
  }
  function tape(on = !S.tape) {
    S.tape = !!on;
    if (!on) {
      S.ends = [];
      if (tapeObj) (drawn.remove(tapeObj), dispose3(tapeObj), (tapeObj = null));
    }
    if (tapeOut) tapeOut.textContent = on ? `Click two points on ${W().him}.` : '';
    panel?.querySelector('[data-id="measureTape"]')?.style.setProperty('background', on ? '#3a6ea5' : '');
    return S.tape;
  }
  /** Each frame: the ruler where he stands, the picked measurement and the tape on his bones as they are now. */
  function update() {
    if (!S.ruler && !S.pick && !S.tape && !S.open) return;
    const fig = o.figure?.();
    if (!fig?.group) return;
    if (S.fig !== fig || S.B !== fig.body || (!S.M && !S.err && !S.wait)) measure(true);
    if (!S.M) return;
    if (S.ruler) {
      if (!rulerObj) holder.add((rulerObj = buildRuler(S.M.height.cm / 100)));
      holder.matrix.copy(fig.group.matrixWorld);
      holder.matrixWorldNeedsUpdate = true;
    }
    if (S.pick) {
      if (!pickObj && (pickObj = makePick())) drawn.add(pickObj);
      if (pickObj) posePick();
    }
    if (tapeObj && S.ends.length === 2) poseTape();
  }
  function dispose() {
    dom?.removeEventListener('pointerdown', onDown);
    dom?.removeEventListener('pointerup', onUp);
    scene.remove(layer);
    dispose3(layer);
    panel?.remove();
  }
  return { update, ruler, open, pick, tape, size, measure: () => measure(true), state: S, dispose, isRuler: () => S.ruler, isOpen: () => S.open };
}

/**
 * The page's query read (`&ruler=1`, `&measure=1` or `&measure=<key>`, `&size=waist:80,headCirc:57`): the tool switched as asked.
 * Pure but for the tool given.
 */
export function measureFromQuery(T, qs) {
  if (!T || !qs) return;
  if (qs.get('ruler') === '1') T.ruler(true);
  const m = qs.get('measure');
  if (m) {
    T.open(true);
    if (MEASURE_KEYS.includes(m)) T.pick(m);
  }
  const s = qs.get('size');
  if (s) {
    const targets = Object.fromEntries(s.split(',').map((x) => x.split(':')).filter(([k, v]) => SIZABLE.includes(k) && Number.isFinite(+v)).map(([k, v]) => [k, +v]));
    if (Object.keys(targets).length) T.size(targets);
  }
}
