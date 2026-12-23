import * as THREE from 'three';
import { TransformControls } from 'three/addons/controls/TransformControls.js';
import { openOverlay } from '../ui/overlay.js';
import { h as el } from '../ui/dom.js';
import { bonesOf, ikHandles, ikChain, bakeClip, normalizeClip, sampleClip, applyPose, setKey, keyAt, clipsFor, saveClip, removeClip, figureKey, isGaitId, ACT_LEN, syncOf } from './beastClips.js';

/**
 * The Rig's 🦴 Keys for a dog or an animal (any creature stood in on the stage: rig/standIn.js): its clips by keys
 * (rig/beastClips.js), the same for a camel, a horse, a cat or a dog, found from whatever bones its figure has.
 *  - **Its bones drawn** over it (skeletonLines: each bone to its parent, through the body).
 *  - **Start from** any of its moves (baked into keys: a gait over one stride, an act over its own time) or from it
 *    standing; a clip it already has saved opens as saved.
 *  - **IK**: a ball on each foot, its head, its tail's tip, its body; dragged, the leg, the neck, the tail follow
 *    (ikChain), the body moves. **A bone clicked** takes the turn gizmo. Every change keys the frame shown.
 *  - **The timeline**: the frame shown (a slider), its keys (click one to go there), ◀ ▶ the key before and after,
 *    ▶ play, + Key / ✕ Key, its length, looped or once.
 *  - **Save** under its id (a built-in move's id: played in place of it, in the Rig and in the world; a new id: a move
 *    of its own), ↺ Built-in again (the saved one removed). Kept in this browser, by its body or species or breed.
 *
 * openBeastKeys({ S (the stand-in), scene, camera, renderer, controls, host, clips: [{ id, label }], onClose })
 *   → { close, clip(), api: { bake(id), fromStanding(), open(id), drag(handleId, world [x, y, z]), turn(bone, [x, y, z] rad),
 *       key(), unkey(), at(t), save(id), revert() } }
 */
export function skeletonLines(F) {
  const B = bonesOf(F);
  const pairs = [];
  for (const o of Object.values(B)) {
    let p = o.parent;
    while (p && !Object.values(B).includes(p) && p !== F.root) p = p.parent;
    if (p && p !== F.root) pairs.push([p, o]);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pairs.length * 6), 3));
  const lines = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: 0x7fd4ff, depthTest: false, transparent: true, opacity: 0.9 }));
  lines.renderOrder = 40;
  lines.frustumCulled = false;
  const pts = new THREE.Points(geo, new THREE.PointsMaterial({ color: 0xffffff, size: 5, sizeAttenuation: false, depthTest: false }));
  pts.renderOrder = 41;
  pts.frustumCulled = false;
  const g = new THREE.Group();
  g.name = 'creatureBones';
  g.add(lines, pts);
  const a = new THREE.Vector3(), b = new THREE.Vector3();
  g.userData.update = () => {
    F.root.updateMatrixWorld(true);
    const P = geo.attributes.position.array;
    pairs.forEach(([p, o], i) => {
      p.getWorldPosition(a).toArray(P, i * 6);
      o.getWorldPosition(b).toArray(P, i * 6 + 3);
    });
    geo.attributes.position.needsUpdate = true;
  };
  g.userData.pairs = pairs;
  g.userData.dispose = () => (geo.dispose(), lines.material.dispose(), pts.material.dispose());
  g.userData.update();
  return g;
}

export function openBeastKeys(o) {
  const { S, scene, camera, renderer, controls } = o;
  const F = S.figure, root = S.root, BC = S.keys;
  const key = S.figKey ?? figureKey(F);
  const canvas = renderer.domElement;
  const H = ikHandles(F);
  const bones = bonesOf(F);
  const state = { t: 0, playing: false, msg: '', id: S.clip };
  let clip = null;

  /* ---------- the stage: its bones, the IK balls, the gizmos ---------- */
  const skel = skeletonLines(F);
  scene.add(skel);
  const ballGeo = new THREE.SphereGeometry(1, 14, 10);
  const ballMat = new THREE.MeshBasicMaterial({ color: 0xffb347, depthTest: false, transparent: true, opacity: 0.95 });
  const bodyMat = new THREE.MeshBasicMaterial({ color: 0x7affb0, depthTest: false, transparent: true, opacity: 0.95 });
  const balls = H.map((h) => {
    const m = new THREE.Mesh(ballGeo, h.body ? bodyMat : ballMat);
    m.renderOrder = 42;
    m.userData.ik = h;
    m.name = 'ik:' + h.id;
    scene.add(m);
    return m;
  });
  const move = new TransformControls(camera, canvas);
  move.setSize(0.6);
  scene.add(move.getHelper());
  const turn = new TransformControls(camera, canvas);
  turn.setMode('rotate');
  turn.setSpace('local');
  turn.setSize(0.6);
  scene.add(turn.getHelper());
  let dragging = false;
  for (const tc of [move, turn])
    tc.addEventListener('dragging-changed', (ev) => {
      controls.enabled = !ev.value;
      dragging = ev.value;
      if (ev.value) pause();
      else draw();
    });
  const _p = new THREE.Vector3(), _w = new THREE.Vector3();
  /** A handle dragged to w (world): its chain turned to reach it, or the body moved; the frame keyed. */
  const dragTo = (h, w) => {
    if (h.body) {
      const b = h.end;
      b.parent.worldToLocal(_p.copy(w));
      b.position.copy(_p);
    } else ikChain(h.chain, h.end, w);
    root.updateMatrixWorld(true);
    keyHere();
  };
  move.addEventListener('objectChange', () => {
    const m = move.object;
    if (dragging && m?.userData.ik) dragTo(m.userData.ik, m.position);
  });
  turn.addEventListener('objectChange', () => dragging && keyHere());

  const scale = (p) => {
    const d = camera.position.distanceTo(p);
    return Math.max(0.004, d * Math.tan(((camera.fov ?? 40) * Math.PI) / 360) * (16 / Math.max(200, canvas.clientHeight || 720)));
  };
  const placeBalls = () => {
    root.updateMatrixWorld(true);
    for (const m of balls) {
      if (dragging && move.object === m) continue;
      m.userData.ik.end.getWorldPosition(m.position);
      m.scale.setScalar(scale(m.position));
    }
    skel.userData.update();
  };

  // clicks: a ball takes the move gizmo, a bone the turn gizmo (not while a gizmo's own handle is under the mouse)
  const ndc = new THREE.Vector2(), ray = new THREE.Raycaster();
  let down = null;
  const onDown = (ev) => (down = ev.button === 0 ? [ev.clientX, ev.clientY] : null);
  const onUp = (ev) => {
    if (!down || Math.hypot(ev.clientX - down[0], ev.clientY - down[1]) > 6 || move.axis || turn.axis) return;
    down = null;
    const r = canvas.getBoundingClientRect();
    ndc.set(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    const hit = ray.intersectObjects(balls, false)[0];
    if (hit) {
      turn.detach();
      move.attach(hit.object);
      state.msg = `${hit.object.userData.ik.label}: drag it (its chain follows)`;
      return draw();
    }
    // the bone whose segment to its parent passes nearest the ray (within 4 cm on him, scaled)
    let best = null, bd = Infinity;
    for (const [p, b] of skel.userData.pairs) {
      const d = ray.ray.distanceSqToSegment(p.getWorldPosition(_p), b.getWorldPosition(_w));
      if (d < bd) (bd = d), (best = p);
    }
    const tol = 0.05 * Math.max(0.3, S.tall);
    if (best && bd < tol * tol) {
      move.detach();
      turn.attach(best);
      state.msg = `${nameOf(best)}: turn it`;
    } else {
      move.detach();
      turn.detach();
      state.msg = '';
    }
    draw();
  };
  canvas.addEventListener('pointerdown', onDown);
  canvas.addEventListener('pointerup', onUp);
  const nameOf = (b) => Object.entries(bones).find(([, x]) => x === b)?.[0] ?? b.name ?? 'bone';

  /* ---------- the clip ---------- */
  const at = (t) => {
    state.t = Math.max(0, Math.min(clip.len, t));
    S.t = state.t;
    applyPose(F, sampleClip(clip, state.t), root);
    placeBalls();
  };
  const pause = () => {
    state.playing = false;
    S.playing = false;
  };
  const keyHere = () => setKey(clip, state.t, F, root);
  const use = (c, msg) => {
    clip = c;
    S.editing = clip;
    state.id = clip.id;
    state.msg = msg;
    pause();
    at(0);
    draw();
  };
  const isGait = (id) => (S.motion && id === S.clip ? S.motion.speed > 0 : false) || isGaitId(id);
  const bake = (id) => {
    S.editing = null;
    const len = ACT_LEN[id];
    const c = bakeClip(F, (cid, t, dt) => S.poseBuiltIn(cid, t, dt), id, { root, gait: isGait(id), len: isGait(id) ? null : len ?? S.lenOf?.(id) ?? 2, step: 0.1, label: o.clips?.find((x) => x.id === id)?.label ?? id });
    use(c, `${c.label}: baked into ${c.keys.length} keys over ${c.len.toFixed(2)} s`);
  };
  const fromStanding = () => {
    S.editing = null;
    S.poseBuiltIn('stand', 0, 0);
    const c = normalizeClip({ id: 'new', label: 'New move', len: 1.5, loop: false, keys: [{ t: 0, ...poseNow() }] });
    use(c, 'A new move from it standing: drag its feet and head, turn its bones, key along the timeline');
  };
  const poseNow = () => {
    const c = { keys: [] };
    setKey(c, 0, F, root);
    const { t: _t, ...P } = c.keys[0];
    return P;
  };
  const saved = clipsFor(key);

  /* ---------- the panel ---------- */
  const btn = (label, fn, title = '', id = '', on = false) => {
    const b = el('button', { type: 'button', textContent: label, title, className: on ? 'on' : '' });
    if (id) b.dataset.id = id;
    b.addEventListener('click', fn);
    return b;
  };
  let body = null;
  const draw = () => {
    if (!body) return;
    body.replaceChildren();
    const row = (...k) => el('div', { className: 'row', style: 'display:flex;gap:6px;flex-wrap:wrap;align-items:center;margin:4px 0' }, ...k);
    // start from
    const src = el('select', { title: 'One of its moves, baked into keys' });
    src.dataset.id = 'bkSource';
    for (const c of o.clips ?? []) src.add(new Option(c.label + (saved[c.id] || clipsFor(key)[c.id] ? ' (saved)' : ''), c.id, false, c.id === state.id));
    body.append(el('div', { className: 'lab', textContent: 'Start from' }), row(src, btn('Bake its move', () => bake(src.value), 'Its built-in move sampled into keys (every 0.1 s): then change them', 'bkBake'), btn('Open saved', () => (clipsFor(key)[src.value] ? use(clipsFor(key)[src.value], 'As saved') : ((state.msg = 'None saved under that id'), draw())), 'The keys saved for this move', 'bkOpen'), btn('New from standing', fromStanding, 'A move of its own, from it standing', 'bkNew')));
    // the timeline
    const slider = el('input', { type: 'range', min: 0, max: clip.len, step: 0.01, value: state.t, style: 'flex:1;min-width:160px' });
    slider.dataset.id = 'bkTime';
    slider.addEventListener('input', () => (pause(), at(+slider.value), readT()));
    const tRead = el('span', { textContent: '' });
    const readT = () => (tRead.textContent = `${state.t.toFixed(2)} / ${clip.len.toFixed(2)} s${keyAt(clip, state.t) >= 0 ? ' · on a key' : ''}`);
    readT();
    const near = (dir) => {
      const K = clip.keys.map((k) => k.t);
      const t = dir > 0 ? K.find((x) => x > state.t + 1e-3) ?? K[0] : [...K].reverse().find((x) => x < state.t - 1e-3) ?? K.at(-1);
      pause();
      at(t);
      draw();
    };
    body.append(el('div', { className: 'lab', textContent: `Timeline: ${clip.label} (${clip.id})` }), row(btn('◀', () => near(-1), 'The key before', 'bkPrev'), btn(state.playing ? '⏸' : '▶', () => ((state.playing = !state.playing), (S.playing = state.playing), draw()), 'Play it (looped as set)', 'bkPlay'), btn('▶|', () => near(1), 'The key after', 'bkNext'), slider, tRead));
    const keys = el('div', { style: 'display:flex;gap:3px;flex-wrap:wrap;max-height:64px;overflow:auto' });
    clip.keys.forEach((k, i) => keys.append(btn(k.t.toFixed(2), () => (pause(), at(k.t), draw()), 'Go to this key', 'bkKey' + i, Math.abs(k.t - state.t) < 1e-3)));
    body.append(keys);
    const len = el('input', { type: 'number', min: 0.1, max: 60, step: 0.1, value: clip.len, style: 'width:64px', title: 'Its length (s)' });
    len.addEventListener('change', () => {
      const L = Math.max(0.1, +len.value || clip.len);
      const f = L / clip.len;
      clip.keys.forEach((k) => (k.t = Math.round(k.t * f * 1e4) / 1e4));
      clip.len = L;
      at(state.t * f);
      draw();
    });
    const loop = el('input', { type: 'checkbox', checked: clip.loop });
    loop.addEventListener('change', () => ((clip.loop = loop.checked), draw()));
    body.append(row(btn('+ Key', () => (keyHere(), draw()), 'Key the pose shown at this frame', 'bkAdd'), btn('✕ Key', () => {
      const i = keyAt(clip, state.t);
      if (i >= 0 && clip.keys.length > 1) clip.keys.splice(i, 1);
      at(state.t);
      draw();
    }, 'Take the key at this frame away', 'bkDel'), el('label', {}, 'Length ', len, ' s'), el('label', {}, loop, ' looped')));
    // how it plays over its built-in move (rig/beastClips.js playClip): replacing, layered or added, its weight; by the stride's phase or the time
    const blend = el('select', { title: 'In place of its built-in move, layered over it (turned toward the keys by the weight) or added on top (the keys’ change from the first, × the weight)' });
    blend.dataset.id = 'bkBlend';
    for (const [v, l] of [['replace', 'Replaces its move'], ['layer', 'Layered over it'], ['add', 'Added on top']]) blend.add(new Option(l, v, false, (clip.blend ?? 'replace') === v));
    blend.addEventListener('change', () => ((clip.blend = blend.value), draw()));
    const w = el('input', { type: 'range', min: 0, max: 1, step: 0.05, value: clip.weight ?? 1, style: 'width:90px', title: 'Its weight over the built-in move' });
    w.dataset.id = 'bkWeight';
    const wRead = el('span', { textContent: (clip.weight ?? 1).toFixed(2) });
    w.addEventListener('input', () => ((clip.weight = +w.value), (wRead.textContent = (+w.value).toFixed(2))));
    const sync = el('select', { title: 'A cyclic move (a gait) by the stride’s phase: its feet stay planted at any speed; an act by the time' });
    sync.dataset.id = 'bkSync';
    for (const [v, l] of [['phase', 'by the stride’s phase'], ['time', 'by the time']]) sync.add(new Option(l, v, false, syncOf(clip) === v));
    sync.addEventListener('change', () => ((clip.sync = sync.value), draw()));
    body.append(el('div', { className: 'lab', textContent: 'Plays (when saved)' }), row(blend, el('label', {}, 'Weight ', w, ' ', wRead), sync));
    // IK handles and bones
    const sel = el('select', { title: 'A handle or a bone to work on (or click one on the stage)' });
    sel.dataset.id = 'bkPick';
    sel.add(new Option('— pick a handle or a bone —', ''));
    for (const m of balls) sel.add(new Option('⦿ ' + m.userData.ik.label, 'ik:' + m.userData.ik.id, false, move.object === m));
    for (const n of Object.keys(bones)) sel.add(new Option('🦴 ' + n, 'b:' + n, false, turn.object === bones[n]));
    sel.addEventListener('change', () => {
      move.detach();
      turn.detach();
      if (sel.value.startsWith('ik:')) move.attach(balls.find((m) => m.userData.ik.id === sel.value.slice(3)));
      else if (sel.value.startsWith('b:')) turn.attach(bones[sel.value.slice(2)]);
      draw();
    });
    body.append(el('div', { className: 'lab', textContent: 'Pose it' }), row(sel, btn('Let go', () => (move.detach(), turn.detach(), draw()), 'No gizmo')), el('p', { className: 'hint', textContent: 'Orange balls: its feet, head and tail (drag one, the leg, neck or tail follows); green: its body (moved). Click a bone line to turn it. Every change keys the frame shown.' }));
    // save
    const id = el('input', { type: 'text', value: clip.id, style: 'width:110px', title: 'Saved under this id: one of its moves’ (played in place of it) or a new one' });
    id.dataset.id = 'bkId';
    body.append(el('div', { className: 'lab', textContent: 'Save' }), row(id, btn('💾 Save', () => {
      clip.id = id.value.trim() || clip.id;
      const c = saveClip(key, { ...clip, label: o.clips?.find((x) => x.id === clip.id)?.label ?? clip.label });
      state.msg = c ? `Saved: ${c.id} plays its keys now (here and in the world)` : 'Not saved';
      o.onSaved?.(c);
      draw();
    }, 'Keep these keys under this id', 'bkSave'), btn('↺ Built-in again', () => {
      removeClip(key, id.value.trim());
      state.msg = `${id.value.trim()}: its built-in move again`;
      o.onSaved?.(null);
      draw();
    }, 'Remove what is saved under this id', 'bkRevert')));
    if (state.msg) body.append(el('div', { className: 'sumbox', textContent: state.msg }));
  };

  // (the clip it opens on: as saved, else its move baked; once the panel's functions are all there)
  if (saved[S.clip]) use(saved[S.clip], `${saved[S.clip].label}: as saved`);
  else bake(S.clip);

  let raf = 0, closed = false;
  const tick = () => {
    raf = requestAnimationFrame(tick);
    if (state.playing) {
      state.t = S.t % clip.len;
      if (!clip.loop && S.t >= clip.len) (state.t = clip.len), pause(), draw();
      const s = body?.querySelector('[data-id="bkTime"]');
      if (s) s.value = state.t;
    }
    placeBalls();
  };
  raf = requestAnimationFrame(tick);
  const ov = openOverlay({
    title: `🦴 Keys: ${o.name ?? 'its moves'}`,
    subtitle: 'Its moves by keys and IK, played in place of the built-in ones',
    host: o.host,
    dock: o.dock ?? 'left',
    mount: (b) => ((body = b), draw()),
    onClose: () => close(true),
  });
  function close(fromOverlay = false) {
    if (closed) return;
    closed = true;
    cancelAnimationFrame(raf);
    move.detach();
    turn.detach();
    scene.remove(move.getHelper(), turn.getHelper(), skel, ...balls);
    move.dispose();
    turn.dispose();
    skel.userData.dispose();
    ballGeo.dispose();
    ballMat.dispose();
    bodyMat.dispose();
    canvas.removeEventListener('pointerdown', onDown);
    canvas.removeEventListener('pointerup', onUp);
    controls.enabled = true;
    S.editing = null;
    if (!fromOverlay) ov?.close?.();
    o.onClose?.();
  }
  return {
    close: () => close(false),
    clip: () => clip,
    api: {
      bake,
      fromStanding,
      // (a saved clip opened on the timeline, as Open saved does: the Rig workbench's Animations, FEAT-171)
      open: (id) => (clipsFor(key)[id] ? (use(clipsFor(key)[id], 'As saved'), true) : false),
      drag: (hid, w) => dragTo(H.find((h) => h.id === hid), new THREE.Vector3(...w)),
      turn: (n, e) => (bones[n].rotation.set(...e), keyHere()),
      key: keyHere,
      at,
      save: (id) => saveClip(key, { ...clip, id: id ?? clip.id }),
      revert: (id) => removeClip(key, id ?? clip.id),
      handles: H,
    },
  };
}
