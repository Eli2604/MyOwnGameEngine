import * as THREE from 'three';
import { openOverlay } from '../ui/overlay.js';
import { MUSCLES, MUSCLE_KEYS, FAT_REGIONS, FAT_KEYS, FAT_RANGE, LAYERS_AVG, LAYER_PRESETS, LAYER_PRESET_KEYS, layersPreset, normalizeLayers, skinDetail, MAX_SCARS } from '../sim/bodyLayers.js';
import { BRUSHES, BRUSH_KEYS, FALLOFFS, nearVertices } from '../sim/bodySculpt.js';
import { normalizeBody, bodyStats, bodyPreset, BODY_KEYS, BODY_FIELDS } from '../sim/body.js';
import { h as el, slider as rangeRow } from '../ui/dom.js';
import { viewLayers, LAYER_VIEWS } from '../sim/bodyDesign.js';
import { mountDesignSection } from './bodyDesignPanel.js';
import { mountBodySection } from './bodyPanel.js';
import { boneHandles } from './boneHandles.js';

/** The average man's bones (every factor 1): a build without a skeleton of its own after one with one (the woman's). */
const AVG_BONES = Object.fromEntries([...BODY_KEYS.map((k) => [k, 1]), ['preset', undefined]]);
import { startSculpt, skinView, skinMasks } from '../operator/sculptLayers.js';
import { loadAnatAssets } from '../operator/rig.js';
import { mirrorGroomHit } from '../operator/hairGroom.js';
import { groomTab, humanBases } from './groomPanel.js';
import { clothTab } from './clothPanel.js';
import { weatherTab } from './weatherPanel.js';
import { faceTab } from './facePanel.js';
import { faceTest } from './faceTest.js';
import { headTab } from './headSculpt.js';
import { headClothOf } from '../operator/headClothFig.js';
import { normalizeHeadSkin, skinStiffOf } from '../sim/headCloth.js';
import { ictHeadReady, ictCoeffs } from '../operator/ictHead.js';
import { headPointAt, onHead, toothPickOf } from './headBrush.js';
import { SC } from '../operator/sculpt.js';
import { dragTurn, dragNeck } from '../sim/neckTurn.js';
import { brushFace, MAKEUP, MARK_KINDS } from '../sim/faceMakeup.js';
import { AGE_YEARS, yearsOf, ageOf } from '../sim/ageYears.js';
import HAIR_ZONE_PANEL from '../files/rules/hairZonePanel.json' with { type: 'json' };

/**
 * The Rig's sculpt mode (the sculpting tool's phase 2; opened from the Agent tab's Body, 🗿 Sculpt…):
 * the selected man large on the stage, **bare**: his bare body (operator/rig.js loadAnatAssets: the
 * forms of his muscles, no clothes; his bare head and hands), everything he carries hidden (kit,
 * weapons, pouches, holster, sling, belt), and a panel docked on the left. 👕 Clothes shows him
 * dressed (his clothes over the body as sculpted: they read his sculpt on the skin under them).
 *  - **Brushes** (sim/bodySculpt.js): push, pull, smooth, inflate, pinch, flatten, crease, grab, and
 *    the mask's paint and erase; radius, strength, falloff; X symmetry. The brush under the mouse is
 *    painted on his skin (its radius and falloff), each dab shown as it is made, in whatever pose he
 *    holds (Hold pose: his clip stopped).
 *  - **View**: front, side, back; frame him (F), or the last place brushed (Shift+F); the wheel zooms.
 *  - **Mask**: paint, invert, clear, shown on him.
 *  - **Layers**: each named, its strength dialled in or out (0 .. 2), the active one brushed; add,
 *    remove. Undo and redo (Ctrl+Z, Ctrl+Y); [ and ] the radius.
 *  - **Muscle** per group (volume, definition), **fat** (his body fat and where it sits), **skin**
 *    (veins, tendons, age; scars: two clicks on him), each with presets (sim/bodyLayers.js).
 *  - **See into him**: the x-ray (his bones) and echo (vessels, organs, his muscle and fat as shells).
 *  - **Design** (PLAN3 FH, rig/bodyDesignPanel.js; the Body tab's first block): the layers shown (`setLayerView`: the
 *    skeleton only: his bones, his body's meshes hidden; + muscle: his own muscle under the least fat, drawn as
 *    muscle; + fat and skin: him bare; + clothes: dressed, his kit on), whole designs, a random body, the build, body
 *    fat, age, muscle by group, fat by region, posture and his left against his right; his **skeleton**'s sliders
 *    (rig/bodyPanel.js) and ✥ **Drag bones** (rig/boneHandles.js: a joint dragged along its bone lengthens it, a
 *    shoulder or a hip dragged out widens him).
 *  - The read-out: height, mass, fat, the sculpt's bytes as saved.
 *  - **😀 Face** (rig/facePanel.js, sim/faceSculpt.js): his face by sliders and presets (eyes: the iris,
 *    pupil, sclera, size, spacing, tilt, the lids' shape; the mouth and lips; the teeth; the brows; nose,
 *    cheekbones, jaw, chin, ears, forehead; the woman's head), the body's brushes on his head; a line
 *    said and the expressions to see it move; saved in his looks (`face`).
 *  - **✂ Groom** (the tab beside 🗿 Body; the sculpting tool's phase 3, rig/groomPanel.js): his hair,
 *    beard, brows and body hair brushed (comb, grow, cut, fill, thin, clump, curl, paint, pattern, the
 *    mask; symmetry by his head's frame), his style, each region's fields; saved in his looks (`groom`). FEAT-419: 🌱 Grow
 *    here and 🪒 Shave paint where his hair grows (rig/hairZonePanel.js: the zones, on his head by headPointAt, on his body by
 *    the sculpt's pick), Shift back to the default; the 😀 Face tab's 🧔 opens it on the beard.
 *  - **👕 Cloth** (the sculpting tool's phase 4, rig/clothPanel.js): his garments by patterns (panels,
 *    seams, material, fit, layer), draped on his bare body; saved in his looks (`cloth`).
 *  - **🌧 Weather** (the sculpting tool's phase 5, rig/weatherPanel.js): rain, wind, snow, the air's
 *    temperature, humidity and sun, the ground's dirt, the water he stands in and his effort set by hand,
 *    run on him by the scenes' model (sim/bodyWeather.js): his skin, hair and clothes wet, muddy, snowed
 *    on, sweaty; rain round him, drops off him, his breath in the cold, the wind in his hair and cloth.
 *  - While his bare body is made (the first time, a few seconds): "Preparing the body…" with a spinner,
 *    the figure hidden (not his clothed body drawn as skin without its legs).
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
  st.textContent = '.sculptPanel .prep{display:flex;gap:8px;align-items:center;padding:6px;margin-bottom:6px;background:#2a2a2a;border-radius:4px}.sculptPrep{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);display:flex;gap:10px;align-items:center;padding:10px 16px;background:rgba(20,20,20,.82);color:#eee;border-radius:6px;font:14px sans-serif;pointer-events:none;z-index:5}.scSpin{width:18px;height:18px;border:3px solid #555;border-top-color:#e8a33d;border-radius:50%;animation:scspin 0.9s linear infinite}@keyframes scspin{to{transform:rotate(360deg)}}.sculptPanel .tabs{display:flex;gap:4px;margin-bottom:6px}.sculptPanel .sl{display:grid;grid-template-columns:150px 1fr 58px;align-items:center;gap:6px;margin:1px 0}.sculptPanel .sl span{white-space:pre;font-size:12px}.sculptPanel .row{display:flex;flex-wrap:wrap;gap:4px;margin:4px 0;align-items:center}.sculptPanel .lab{margin-top:10px;font-weight:600;border-bottom:1px solid #444}.sculptPanel button.on{background:#e8a33d;color:#111}.sculptPanel .sc-layer input[type=text]{width:90px}.sculptPanel .sumbox{font-size:12px;opacity:.85;margin-bottom:6px}';
  document.head.append(st);
}

export function openSculpt(env) {
  const { renderer, camera, controls, scene, man } = env;
  const fig = man.fig;
  const canvas = renderer.domElement;
  // (clothed until his bare body is sculpted: then on it; `rebase`)
  let S = startSculpt(fig, normalizeBody(man.body));
  let L = normalizeLayers(man.body?.layers) ?? null;
  let bones = null; // (a preset's skeleton over his: the woman's)
  // (FEAT-377 WP-HEADCLOTH4: his head skin's stiffness as cloth, his body's (body.headSkin): the 🙂 Head tab's slider)
  let headSkin = normalizeHeadSkin(man.body?.headSkin) ?? undefined;
  const state = { headDrag: null, faceBrush: null, tab: 'body', brush: { kind: 'pull', radius: 0.04, strength: 0.5, falloff: 'smooth', mirror: true }, hold: true, kit: false, clothes: false, layerView: 'skin', bones: false, showMask: true, scar: null, wx: { channel: 'wet', v: 0 }, lastHit: null };
  // everything he carries hidden (whatever is on his bones but his body's own meshes: the kit, the
  // weapons, the pouches, the holster, the sling, the belt's kit, a beard's shell; not his anatomy's x-ray)
  const own = new Set(fig.lod.filter(([, k]) => k === 'person').map(([m]) => m));
  const kit = [];
  // (WP-RIGFIX5: his head is his body's too: the ICT head, his only head since WP-NOSCULPTHEAD (the sculpted head's mesh in
  // fig.lod is never drawn), its eyes, teeth, brows and lashes (operator/mhEyesTeeth.js, mhBrowsLashes.js: 'mh-…'). Taken
  // for his kit here, the Face view framed a body with no face)
  const headPart = (o) => o === fig.ictMesh || o.name === 'ictHead' || /^mh-/.test(o.name ?? '');
  const walk = (o) => {
    if (o.userData?.anatomy || o.userData?.hair || o.userData?.cloth || headPart(o)) return; // (his anatomy's x-ray; his groomed hair, shown to groom it; his clothes by patterns, shown on the Cloth tab; his head)
    if ((o.isMesh || o.isLine || o.isPoints || o.isSprite) && !own.has(o)) kit.push(o);
    for (const c of o.children) walk(c);
  };
  walk(fig.group);
  // (and his kit's own groups, as the figure names them)
  const holdsOwn = (o) => [...own].some((m) => { for (let p = m; p; p = p.parent) if (p === o) return true; return false; });
  for (const o of [...Object.values(fig.parts ?? {}), fig.sling, fig.sheath, fig.flashBelt]) if (o?.isObject3D && !kit.includes(o) && !holdsOwn(o)) kit.push(o);
  // (hidden by their render layers, not their visibility: the figure shows a sling, a pouch or a weapon by
  // its clip every frame, which a hidden flag would lose to; no layer: not drawn, nor in the shadows)
  const kitAll = [...new Set(kit.flatMap((o) => {
    const a = [];
    o.traverse((c) => !own.has(c) && !headPart(c) && a.push(c));
    return a;
  }))];
  const kitMask = kitAll.map((o) => o.layers.mask);
  // (fig.kitHidden: what his worn garments cover is not cut away from him while they are hidden, operator/garmentWear.js)
  const setKit = (on) => ((fig.kitHidden = !on), kitAll.forEach((o, i) => (on ? (o.layers.mask = kitMask[i]) : o.layers.disableAll())));
  setKit(false);
  skinView(fig, true);
  // (held in a close-up while he is designed: the ladder's close rung whatever the stage's camera has him at, so his
  // face lives and his fat and muscle swing as he moves: operator/rig.js ladderStep, jiggleStep)
  const closeUpWas = fig.faceCloseUp;
  fig.faceCloseUp = true;
  const holdPose = (on) => {
    const a = fig.current;
    if (!a) return;
    if (on) fig.setPhase(a.time / Math.max(1e-3, a.getClip().duration));
    else fig.setPhase(null);
  };
  holdPose(true);
  // the waiting state: his bare body is made the first time (a few seconds, in workers); till then the
  // figure hidden and "Preparing the body…" (his clothed body drawn as skin has no legs: not that)
  let waiting = true;
  const groupWas = fig.group.visible;
  fig.group.visible = false;
  let prepEl = null;
  const stageEl = canvas.parentElement ?? canvas.parentNode;
  if (typeof document !== 'undefined' && stageEl) {
    prepEl = document.createElement('div');
    prepEl.className = 'sculptPrep';
    prepEl.dataset.id = 'sculptPrep';
    const sp = document.createElement('div');
    sp.className = 'scSpin';
    const tx = document.createElement('span');
    tx.textContent = 'Preparing the body…';
    prepEl.append(sp, tx);
    stageEl.append(prepEl);
  }
  const endWait = () => {
    if (!waiting) return;
    waiting = false;
    fig.group.visible = groupWas;
    prepEl?.remove();
    if (body) draw();
  };
  const camWas = { p: camera.position.clone(), t: controls.target.clone() };
  fig.group.updateMatrixWorld(true);
  const chest = fig.bones.chest.getWorldPosition(new THREE.Vector3());
  const fwd = new THREE.Vector3(0, 0, 1).applyQuaternion(fig.group.getWorldQuaternion(new THREE.Quaternion()));
  controls.target.copy(chest).add(new THREE.Vector3(0, -0.2, 0));
  camera.position.copy(controls.target).addScaledVector(fwd, 2.6).add(new THREE.Vector3(0.4, 0.15, 0));
  controls.update();

  // the brush's ring on his skin
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.95, 1, 48), new THREE.MeshBasicMaterial({ color: 0xffd36b, transparent: true, opacity: 0.55, depthTest: false, side: THREE.DoubleSide }));
  ring.add(new THREE.Mesh(new THREE.CircleGeometry(0.06, 12), ring.material));
  ring.renderOrder = 20;
  ring.visible = false;
  scene.add(ring);
  // the mask shown on him: his live meshes again, coloured where it holds
  const maskMat = new THREE.MeshBasicMaterial({ color: 0xffffff, vertexColors: true, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
  const maskMeshes = [];
  // (the overlay: the mask where it holds (blue) and the brush under the mouse (its falloff, warm), on his live meshes)
  let cursor = null;
  const buildMask = () => {
    for (const m of maskMeshes) m.parent?.remove(m), m.geometry.dispose();
    maskMeshes.length = 0;
    cursor = null;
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
  const maskRGBA = (P, i) => {
    const b = P.M.base;
    const v = state.showMask ? S.doc.maskAt(b[i * 3], b[i * 3 + 1], b[i * 3 + 2]) : 0;
    return [40, 90, 255, Math.round(v * 150)];
  };
  const paintMask = (changed) => {
    maskMeshes.forEach((m, pi) => {
      const P = S.meshes[pi].part, c = m.geometry.attributes.color;
      const ids = changed ? changed[pi] : Array.from({ length: P.n }, (_, i) => i);
      for (const i of ids) c.array.set(maskRGBA(P, i), i * 4);
      c.needsUpdate = true;
      m.geometry.attributes.position = S.meshes[pi].mesh.geometry.attributes.position;
    });
  };
  /** The brush painted on his skin under the mouse: its radius, its falloff (null: off him). */
  const paintCursor = (h) => {
    if (cursor)
      cursor.forEach((ids, pi) => {
        const m = maskMeshes[pi], P = S.meshes[pi]?.part;
        if (!m || !P) return;
        for (const i of ids) m.geometry.attributes.color.array.set(maskRGBA(P, i), i * 4);
        m.geometry.attributes.color.needsUpdate = true;
      });
    cursor = null;
    if (!h || state.scar) return;
    const B = state.brush, fall = FALLOFFS[B.falloff] ?? FALLOFFS.smooth;
    const warm = B.kind === 'mask' || B.kind === 'unmask' ? [90, 140, 255] : B.kind === 'push' || B.kind === 'crease' ? [255, 120, 70] : [255, 200, 90];
    cursor = S.meshes.map(({ part }, pi) => {
      const m = maskMeshes[pi];
      if (!m) return [];
      const c = m.geometry.attributes.color.array;
      const ids = [];
      for (const [i, d] of nearVertices(part, h.p, B.radius)) {
        const w = fall(d / B.radius), edge = d > B.radius * 0.9 ? 1 : 0;
        c.set([...warm, Math.round(Math.max(edge * 200, 35 + 90 * w))], i * 4);
        ids.push(i);
      }
      m.geometry.attributes.color.needsUpdate = true;
      return ids;
    });
  };

  // his body set as it is now (after a stroke, a slider), debounced
  let commitT = 0;
  const commit = (now = false) => {
    clearTimeout(commitT);
    const go = () => {
      const B = normalizeBody({ ...S.body(), ...(bones ?? {}), layers: L, headSkin });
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
      // (the muscle view draws his muscle under the least fat: a view of his layers, not his layers)
      S.setLayers(viewLayers(state.layerView, L));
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
    if (state.tab === 'cloth' || state.tab === 'weather') return;
    const R = rayOf(ev);
    if (state.tab === 'groom') return void groom?.move(R);
    // (FEAT-383: the Head tab's strands, when shown)
    if (state.tab === 'head' && stroke?.strands) return void groom.strands?.move(R);
    // (the Face tab: the body's brushes, on his head)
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
    paintCursor(h);
    if (!stroke || !h) return;
    if (stroke.last && Math.hypot(h.world[0] - stroke.last[0], h.world[1] - stroke.last[1], h.world[2] - stroke.last[2]) < state.brush.radius * 0.2) return;
    stroke.last = h.world;
    state.lastHit = h.world;
    const ch = S.stroke(state.brush, h);
    if (state.showMask && (state.brush.kind === 'mask' || state.brush.kind === 'unmask')) paintMask(ch);
    // (each dab shown at once: the moved vertices are uploaded by S.stroke, the overlay follows them)
    paintCursor(S.pick(R.origin.toArray(), R.direction.toArray()) ?? h);
  };
  /* ---------- FEAT-355: the head dragged and the brush on his head (the Face tab; rig/headBrush.js, sim/neckTurn.js, sim/faceMakeup.js) ---------- */
  let faceHold = null;
  const neckRange = { min: BODY_FIELDS.neck.min, max: BODY_FIELDS.neck.max };
  // (FEAT-368 WP-SCARBRUSH: his ICT head where it is shown, else the sculpted head: the sculpt's pick in the head's frame)
  const headAt = (R) => headPointAt(fig, R, { pick: (o, d) => S.pick(o, d), frame: SC.P.H });
  /** A dab of the brush at the ray: the face changed (shown; saved when done). → whether it landed. */
  const faceDab = (R, done) => {
    const hp = headAt(R);
    if (!hp) return faceT.paint(faceT.face, false, 'Not on his head'), false;
    if (faceHold?.last && Math.hypot(hp.p[0] - faceHold.last[0], hp.p[1] - faceHold.last[1], hp.p[2] - faceHold.last[2]) < (faceHold.space ?? 0)) return true;
    const B = state.faceBrush;
    const r = brushFace(faceT.face, B.tool, hp.p, { strength: B.strength, size: B.size, scar: B.scar });
    if (faceHold) faceHold.last = hp.p;
    // (the marks and scars are drawn on the realistic head's fine detail only: said so when laid on the sculpted head)
    faceT.paint(r.face, done, (r.done ?? r.why) + (r.done && hp.sculpted && (B.tool === 'scar' || B.tool in MARK_KINDS) ? ' (shown on the realistic head, close up)' : ''));
    return !!r.done;
  };
  const faceDown = (ev, R) => {
    if (state.faceBrush?.tool) {
      if (!headAt(R)) return false;
      // (a mark, a scar or erase: one a click; the make-up painted as it moves)
      const mark = state.faceBrush.tool in MARK_KINDS || state.faceBrush.tool === 'scar' || state.faceBrush.tool === 'erase';
      faceHold = { brush: true, mark, space: mark ? Infinity : MAKEUP.brush.space, last: null };
      faceDab(R, mark);
      return true;
    }
    if (!state.headDrag || !onHead(fig, R)) return false;
    const hb = fig.bones.head.getWorldPosition(new THREE.Vector3());
    const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(camera.getWorldDirection(new THREE.Vector3()).negate(), hb);
    const q = R.intersectPlane(plane, new THREE.Vector3());
    faceHold = { mode: state.headDrag, x: ev.clientX, y: ev.clientY, t0: faceT.turn, plane, y0: q?.y ?? hb.y, neck0: bodyNow()?.neck ?? 1 };
    return true;
  };
  const faceMove = (ev) => {
    const H = faceHold;
    if (H.brush) return void (!H.mark && faceDab(rayOf(ev), false));
    if (H.mode === 'turn') return void faceT.setTurn(dragTurn(H.t0, ev.clientX - H.x, ev.clientY - H.y));
    const q = rayOf(ev).intersectPlane(H.plane, new THREE.Vector3());
    if (!q) return;
    H.neck = dragNeck(H.neck0, q.y - H.y0, neckRange);
    setDesign({ ...bodyNow(), neck: H.neck }, false);
  };
  const faceUp = () => {
    const H = faceHold;
    faceHold = null;
    if (H.brush && !H.mark) faceT.paint(faceT.face, true, faceT.brush.said);
    if (H.mode === 'lift' && H.neck != null) (setDesign({ ...bodyNow(), neck: H.neck }, true), readOut());
  };
  const onDown = (ev) => {
    // (✥ Drag bones: a joint's handle under the mouse takes the drag before the brush)
    if (ev.target === canvas && ev.button === 0 && state.bones && state.tab === 'body' && handles.down(ev)) {
      ev.stopImmediatePropagation();
      ev.preventDefault();
      controls.enabled = false;
      canvas.setPointerCapture?.(ev.pointerId);
      return;
    }
    if (ev.target !== canvas || ev.button !== 0 || waiting || state.tab === 'cloth' || state.tab === 'weather') return;
    const R = rayOf(ev);
    // (FEAT-376, WP-TEETH3: the Face tab's tooth picked by a click on it in his open mouth, its own moves then shown: rig/headBrush.js)
    if (state.tab === 'face' && !state.faceBrush?.tool && !state.headDrag) {
      const tp = toothPickOf(fig, R, ictHeadReady());
      if (tp && faceT.pickTooth(tp.slot)) {
        ev.stopImmediatePropagation();
        ev.preventDefault();
        return;
      }
    }
    // (FEAT-355: the Face tab's head dragged (a turn, or up and down: the neck's length) or its brush clicked on his head)
    if ((state.tab === 'face' || state.tab === 'head') && (state.headDrag || state.faceBrush) && faceDown(ev, R)) {
      ev.stopImmediatePropagation();
      ev.preventDefault();
      controls.enabled = false;
      canvas.setPointerCapture?.(ev.pointerId);
      return;
    }
    // (FEAT-383: the Head tab: his hair's strands picked when shown; else the camera turns (no body brush there))
    if (state.tab === 'head') {
      if (!groom.strands?.on || !groom.strands.down(R)) return;
      ev.stopImmediatePropagation();
      ev.preventDefault();
      controls.enabled = false;
      stroke = { strands: true };
      return;
    }
    if (state.tab === 'groom') {
      if (!groom?.down(R, { shift: ev.shiftKey })) return;
      ev.stopImmediatePropagation();
      ev.preventDefault();
      controls.enabled = false;
      stroke = { groom: true };
      return;
    }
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
    if (handles.dragging) return void handles.move(ev);
    if (faceHold) return void faceMove(ev);
    if (ev.target !== canvas && !stroke) return;
    pending = ev;
    raf ||= requestAnimationFrame(step);
  };
  const onUp = () => {
    controls.enabled = true;
    if (handles.dragging) return void handles.up();
    if (faceHold) return void faceUp();
    if (!stroke) return;
    if (stroke.groom) return void ((stroke = null), groom?.up());
    if (stroke.strands) return void ((stroke = null), groom.strands?.up());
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
    // (FEAT-419: on the ✂ Groom tab the zone brush's radius, when it is on)
    else if (ev.key === '[') state.tab === 'groom' ? groom.scaleRadius(-1) : setRadius(state.brush.radius / 1.15);
    else if (ev.key === ']') state.tab === 'groom' ? groom.scaleRadius(1) : setRadius(state.brush.radius * 1.15);
    else if (ev.code === 'KeyF' && !ev.ctrlKey && !ev.metaKey) frame(ev.shiftKey ? 'brush' : 'all');
  };
  window.addEventListener('pointerdown', onDown, true);
  window.addEventListener('pointermove', onMove, true);
  window.addEventListener('pointerup', onUp, true);
  window.addEventListener('keydown', onKey);
  /* ---------- the view: front, side, back; framed on him or on the last place brushed ---------- */
  const facing = () => new THREE.Vector3(0, 0, 1).applyQuaternion(fig.group.getWorldQuaternion(new THREE.Quaternion())).setY(0).normalize();
  /** The camera round him: 'front', 'side' (his left), 'back', at the distance it has. */
  const view = (which) => {
    const f = facing(), d = Math.max(0.6, camera.position.distanceTo(controls.target));
    const dir = which === 'back' ? f.clone().negate() : which === 'side' ? new THREE.Vector3(f.z, 0, -f.x) : f;
    camera.position.copy(controls.target).addScaledVector(dir, d).add(new THREE.Vector3(0, d * 0.05, 0));
    camera.lookAt(controls.target);
    controls.update();
    state.view = which;
    for (const k of ['front', 'side', 'back']) body?.querySelector?.(`[data-id="view-${k}"]`)?.classList.toggle('on', k === which);
  };
  /** Framed: all of him ('all'), or the last place brushed ('brush'; none yet: all of him). */
  const frame = (what = 'all') => {
    fig.group.updateMatrixWorld(true);
    let c, r;
    if (what === 'brush' && state.lastHit) (c = new THREE.Vector3(...state.lastHit)), (r = Math.max(0.12, state.brush.radius * 4));
    else {
      const head = fig.bones.head.getWorldPosition(new THREE.Vector3()), feet = fig.group.getWorldPosition(new THREE.Vector3());
      c = head.clone().add(feet).multiplyScalar(0.5);
      r = head.distanceTo(feet) * 0.62 + 0.05;
    }
    const dir = camera.position.clone().sub(controls.target).normalize();
    controls.target.copy(c);
    camera.position.copy(c).addScaledVector(dir, r / Math.tan(((camera.fov ?? 36) * Math.PI) / 360));
    camera.lookAt(c);
    controls.update();
  };
  const undo = () => {
    if (state.tab === 'groom') return groom?.undo();
    if (S.undo()) after();
  };
  const redo = () => {
    if (state.tab === 'groom') return groom?.redo();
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
  const btn = (label, fn, title = '', on = false, id = '') => {
    const b = el('button', { type: 'button', textContent: label, title, className: on ? 'on' : '' });
    if (id) b.dataset.id = id;
    b.addEventListener('click', fn);
    return b;
  };
  const slider = (label, value, min, max, stepv, on, fmt = (v) => v.toFixed(2), title = '') => rangeRow(label, { value, min, max, step: stepv, show: fmt, title, commit: true }, on);
  const head = (t) => el('div', { className: 'lab', textContent: t });
  const setRadius = (r) => {
    state.brush.radius = Math.max(0.005, Math.min(0.2, r));
    if (radiusIn) radiusIn.value = state.brush.radius * 100;
  };
  const readOut = () => {
    if (!readEl) return;
    const B = normalizeBody({ ...S.body(), ...(bones ?? {}), layers: L, headSkin });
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
    if (waiting) {
      const p = el('div', { className: 'prep' }, el('div', { className: 'scSpin' }), el('span', { textContent: 'Preparing the body…' }));
      p.dataset.id = 'sculptPrepPanel';
      body.append(p);
    }
    body.append(readEl);
    // the tabs: the body's brushes and layers, or his groom (hair, beard, brows, body hair)
    const tabs = el('div', { className: 'tabs' });
    tabs.append(
      btn('🗿 Body', () => setTab('body'), 'His muscle, fat, skin and brush sculpting', state.tab === 'body', 'tab-body'),
      btn('😀 Face', () => setTab('face'), 'His face: eyes, mouth and lips, teeth, brows, nose, jaw, ears; presets; the brushes on his head', state.tab === 'face', 'tab-face'),
      btn('🙂 Head', () => setTab('head'), 'His head in one place (FEAT-383): its preset and face shape, lips, teeth, ✎ emotions, jewellery and scars, hair strands, the skin as cloth; 💾 saved as a head preset', state.tab === 'head', 'tab-head'),
      btn('✂ Groom', () => setTab('groom'), 'His hair, beard, brows and body hair: comb, cut, grow, paint', state.tab === 'groom', 'tab-groom'),
      btn('👕 Cloth', () => setTab('cloth'), 'His garments by patterns: panels, seams, material, fit and layers, draped on him', state.tab === 'cloth', 'tab-cloth'),
      btn('🌧 Weather', () => setTab('weather'), 'The weather on him: rain, wind, snow, cold and heat, mud, the water, his effort (rig/weatherPanel.js)', state.tab === 'weather', 'tab-weather'),
    );
    body.append(tabs);
    if (state.tab === 'weather') {
      const wbox = el('div');
      body.append(wbox);
      weatherT().draw(wbox);
      readOut();
      return;
    }
    if (state.tab === 'cloth') {
      const cbox = el('div');
      body.append(cbox);
      clothT.draw(cbox);
      readOut();
      return;
    }
    if (state.tab === 'groom') {
      const gbox = el('div');
      body.append(gbox);
      groom.draw(gbox);
      readOut();
      return;
    }
    if (state.tab === 'head') {
      const hbox = el('div');
      hbox.dataset.id = 'headTab';
      body.append(hbox);
      headT.draw(hbox);
      readOut();
      return;
    }
    if (state.tab === 'face') {
      const fbox = el('div');
      fbox.dataset.id = 'faceTab';
      body.append(fbox);
      faceT.draw(fbox);
      readOut();
      return;
    }
    // the design (PLAN3 FH): the layers shown, whole bodies, muscle, fat, posture; his skeleton's sliders; bones dragged
    body.append(head('Design'));
    mountDesignSection(body, { get: bodyNow, set: setDesign, view: () => state.layerView, setView: (k) => setLayerView(k), openClothes: () => setTab('cloth'), move: setMove, moving: () => (state.hold ? null : state.move), seed: () => man.name, open: folds });
    body.append(el('div', { className: 'row' }, btn(state.bones ? '✥ Dragging bones' : '✥ Drag bones', () => ((state.bones = !state.bones), handles.show(state.bones), draw()), 'Handles on his joints: an elbow, a wrist, a knee or an ankle dragged along its bone lengthens it; the neck’s and the spine’s the same; a shoulder or a hip dragged out widens him (both sides together)', state.bones, 'dragBones')));
    // brushes
    body.append(head('Brush'));
    brushUI(body);
    bodyRest();
  };
  /* ---------- the design (rig/bodyDesignPanel.js): his whole body set from its block; the layers shown ---------- */
  const folds = (openSculpt.folds ??= new Set());
  const bodyNow = () => normalizeBody({ ...S.body(), ...(bones ?? {}), layers: L, headSkin });
  /** His body set whole (a design, a slider of the design's block, a bone's slider or handle): his layers baked live, his bones, posture and asymmetries on him. */
  const setDesign = (B2, done = true) => {
    L = normalizeLayers(B2?.layers) ?? null;
    bones = { ...AVG_BONES, ...Object.fromEntries(BODY_KEYS.filter((k) => B2?.[k] != null).map((k) => [k, B2[k]])), preset: B2?.preset, posture: B2?.posture, asym: B2?.asym };
    layersChanged();
    if (done) commit(true);
  };
  /** Him moving while he is designed (a clip played, or held again: null), so the swing of his fat and muscle shows. */
  const setMove = (clip) => {
    state.move = clip;
    state.hold = !clip;
    if (clip) (holdPose(false), fig.play(clip));
    else holdPose(true);
  };
  const handles = boneHandles({ scene, camera, canvas, fig, get: bodyNow, set: (B2, done) => (setDesign(B2, done), done && draw()) });
  // (his body's meshes hidden by their render layers, as the kit's: for the skeleton alone, his hair in the muscle view)
  const hidden = new Map();
  const hide = (pred) => {
    for (const [o2, m] of hidden) o2.layers.mask = m;
    hidden.clear();
    if (!pred) return;
    fig.group.traverse((o2) => {
      if (!(o2.isMesh || o2.isLine || o2.isPoints) || o2.layers.mask === 0) return;
      let anat = false, hair = false;
      for (let p = o2; p && p !== fig.group; p = p.parent) (anat ||= !!p.userData?.anatomy), (hair ||= !!p.userData?.hair);
      if (anat || !pred({ hair })) return;
      hidden.set(o2, o2.layers.mask);
      o2.layers.disableAll();
    });
  };
  /**
   * The layers shown (sim/bodyDesign.js LAYER_VIEWS), from the inside out: 'skeleton' his bones alone (his anatomy's
   * x-ray, his body's meshes hidden), 'muscle' his own muscle under the least fat, drawn as muscle (a view of his
   * layers: nothing of it is kept), 'skin' him bare, 'clothes' dressed (kit: his kit too; default with the clothes).
   */
  function setLayerView(view, { kit = view === 'clothes' } = {}) {
    if (!(view in LAYER_VIEWS) || closed) return;
    const was = state.layerView;
    hide(null);
    state.layerView = view;
    state.clothes = view === 'clothes';
    state.kit = kit;
    setKit(kit);
    rebase();
    if (view === 'muscle' || was === 'muscle') S.setLayers(viewLayers(view, L)), buildMask();
    skinView(fig, view === 'muscle' ? 2 : !state.clothes);
    showCloth();
    env.anatomy?.(view === 'skeleton' ? 'xray' : 'off');
    if (view === 'skeleton') hide(() => true);
    else if (view === 'muscle') hide((o2) => o2.hair);
    draw();
  }
  /** The brushes' row, radius, strength, falloff, symmetry, undo (the Body tab's; the Face tab's on his head). */
  const brushUI = (body) => {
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
  };
  /** The Body tab's rest: the view, the mask, layers, muscle, fat, skin, see into him. */
  const bodyRest = () => {
    // the view
    const vrow = el('div', { className: 'row' });
    vrow.append(
      btn('Front', () => view('front'), 'Look at him from the front', state.view === 'front', 'view-front'),
      btn('Side', () => view('side'), 'From his left', state.view === 'side', 'view-side'),
      btn('Back', () => view('back'), 'From behind', state.view === 'back', 'view-back'),
      btn('⛶ Frame', () => frame('all'), 'All of him in view (F)', false, 'frame'),
      btn('⌖ Frame brush', () => frame('brush'), 'The last place brushed, close (Shift+F)', false, 'frameBrush'),
    );
    body.append(head('View'), vrow);
    // the mask
    body.append(head('Mask'));
    const mk = el('div', { className: 'row' });
    mk.append(
      btn(state.showMask ? '👁 Shown' : '👁 Hidden', () => ((state.showMask = !state.showMask), paintMask(null), draw()), 'Show the mask on him', state.showMask, 'maskShow'),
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
      if (mp.value) startFrom(mp.value);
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
    for (const [k, label] of [['veins', 'Veins'], ['tendons', 'Tendons']]) body.append(slider(label + (Lc.skin[k] == null ? ' (auto)' : ''), sk[k], 0, 1, 0.05, (v, done) => setL((X) => (X.skin[k] = v), done)));
    // (FEAT-355: the skin's age in years, sim/ageYears.js; kept 0..1 in his layers)
    body.append(slider('Age (years)', yearsOf(sk.age ?? 0), AGE_YEARS.from, AGE_YEARS.to, AGE_YEARS.step, (v, done) => setL((X) => (X.skin.age = +ageOf(v).toFixed(3)), done), (v) => Math.round(v) + ' y'));
    const scars = el('div', { className: 'row' });
    scars.append(
      btn(state.scar ? '✚ Click its two ends…' : `✚ Scar (${Lc.skin.scars.length}/${MAX_SCARS})`, () => ((state.scar = []), draw()), 'Click its two ends on him', !!state.scar, 'addScar'),
      btn('✕ Scars', () => setL((X) => (X.skin.scars = []), true), 'Take his scars off'),
      btn('Auto', () => setL((X) => ((X.skin.veins = null), (X.skin.tendons = null)), true), 'Veins and tendons by his leanness and muscle'),
    );
    body.append(scars);
    // his skeleton (rig/bodyPanel.js: the Agent tab's sliders, here beside the rest of him)
    const skel = el('details');
    skel.dataset.fold = 'skeleton';
    skel.open = folds.has('skeleton');
    skel.addEventListener('toggle', () => (skel.open ? folds.add('skeleton') : folds.delete('skeleton')));
    skel.append(el('summary', { textContent: 'Skeleton (each bone’s length and width)' }));
    mountBodySection(skel, { get: bodyNow, set: (B2) => setDesign(B2, true), design: false });
    body.append(head('Skeleton'), skel);
    // see into him; how he is shown
    body.append(head('See into him · how he is shown'));
    const vw = el('div', { className: 'row' });
    const am = env.anatomyMode?.() ?? 'off';
    for (const [m, label] of [['xray', '🦴 X-ray'], ['echo', '🫀 Echo'], ['off', 'Skin']]) vw.append(btn(label, () => (env.anatomy?.(m), draw()), m === 'echo' ? 'His vessels and organs, his muscle and fat as shells over them' : '', am === m, 'anat-' + m));
    vw.append(
      btn('👕 Clothes', () => setLayerView(state.clothes ? 'skin' : 'clothes', { kit: state.kit }), 'Him dressed: his clothes over the body as sculpted (brush through them), or bare', state.clothes, 'clothes'),
      btn('🎒 Kit', () => ((state.kit = !state.kit), setKit(state.kit), state.layerView === 'skeleton' && hide(() => true), draw()), 'His helmet, pack, plate carrier and weapons', state.kit),
      btn('⏸ Hold pose', () => ((state.hold = !state.hold), holdPose(state.hold), draw()), 'His clip stopped where it is (sculpt in any pose)', state.hold, 'hold'),
    );
    body.append(vw);
    // the weather (phase 5): its own tab, the simulation's weather set by hand
    body.append(head('Weather on him'));
    body.append(el('div', { className: 'row' }, btn('🌧 Rain, wind, snow, mud, sweat…', () => setTab('weather'), 'The weather tab: set it and watch it on him', false, 'toWeather')));
    readOut();
  };
  /* ---------- the Groom tab (rig/groomPanel.js): his hair from his looks' groom ---------- */
  const looksOf = () => man.looks ?? fig.looks ?? {};
  const setLooks = (L) => {
    if (!L.groom) delete L.groom;
    if (!L.cloth) delete L.cloth;
    if (!L.face) delete L.face;
    man.looks = L;
    if (env.setLooks) env.setLooks(L);
    else fig.setLooks?.(L);
    // (what his looks hang on him again kept off while he is sculpted: chains, a rope; his hair shown)
    // (the old beard's shell too: his groomed beard is the hair's; it was hidden when the mode opened)
    for (const o of fig.looksParts ?? []) if (!o.userData?.hair && !kitAll.includes(o)) (kitAll.push(o), kitMask.push(o.layers.mask), o.layers.disableAll());
    // (WP-BARBER, the user's 669: made again only when the body hair's switch changed; his looks' hair made it already when it changed)
    if (fig.hair && fig.hair.body !== !!S.bare) (fig.hair.body = !!S.bare), fig.hair.rebuild();
  };
  const groom = groomTab({
    kind: 'human',
    scene,
    camera,
    pick: (R) => {
      const h = S.pick(R.origin.toArray(), R.direction.toArray());
      return h ? { p: h.p, n: h.n, world: h.world } : null;
    },
    mirror: mirrorGroomHit,
    ctx: looksOf,
    stored: () => looksOf().groom ?? null,
    save: (g) => setLooks({ ...looksOf(), groom: g ?? undefined }),
    live: (regions, doc, guides) => fig.hair?.live(looksOf(), regions, doc, guides),
    // (FEAT-374: the 🧵 Strands block, his guides as an overlay on him)
    fig,
    bases: humanBases(looksOf),
    setBase: (k, v) => setLooks({ ...looksOf(), [k]: v }),
    // (WP-BARBER: the style base as his looks have it, unset kept unset, for the groom's one history)
    baseOf: (k) => looksOf()[k] ?? null,
    weather: (wet, snow) => skinMasks(fig).set('head', 'wet', wet).set('head', 'snow', snow),
    // (FEAT-419: the 🌱 zones on his head: the ICT head's rest, else the sculpted head's, head-local, as the Face tab's brush)
    headPick: (R) => headAt(R),
  });
  /** (FEAT-419) The 😀 Face tab's 🧔: the ✂ Groom tab with 🌱 Grow here on, the beard's zone (rules hairZonePanel.json faceZone). */
  const openHairZones = () => {
    setTab('groom');
    groom.zoneTool('grow', groom.zones?.state.zone && HAIR_ZONE_PANEL.faceZones.includes(groom.zones.state.zone) ? null : HAIR_ZONE_PANEL.faceZone);
  };
  /* ---------- the Face tab (rig/facePanel.js): his face from his looks' face ---------- */
  /** His face framed close (the Face tab's ⌖; opening it). */
  const frameFace = () => {
    fig.group.updateMatrixWorld(true);
    const c = fig.bones.head.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(0, 0.03, 0).applyQuaternion(fig.group.getWorldQuaternion(new THREE.Quaternion())));
    const dir = facing();
    controls.target.copy(c);
    camera.position.copy(c).addScaledVector(dir, 0.16 / Math.tan(((camera.fov ?? 36) * Math.PI) / 360)).add(new THREE.Vector3(0, 0.01, 0));
    camera.lookAt(c);
    controls.update();
  };
  /** His body started from a build (sim/bodyLayers.js LAYER_PRESETS: the Body tab's Start from, a head preset's matching body). */
  const startFrom = (key) => {
    if (!LAYER_PRESETS[key]) return;
    const P = layersPreset(key);
    L = P ? normalizeLayers({ ...P, skin: { ...P.skin, scars: Lnow().skin.scars } }) : null;
    // (a build with a skeleton of its own: the woman's; the others keep his bones)
    const bp = LAYER_PRESETS[key].bones;
    // (and back to the average man's bones from it: the woman's 1.69 m skeleton does not stay under another build)
    if (bp) bones = (({ layers, sculpt, ...b }) => b)(bodyPreset(bp) ?? {});
    else if (bones) bones = AVG_BONES;
    layersChanged();
    commit();
    draw();
  };
  // (FEAT-355: the head dragged from the test too (the Face tab's own switch), the Rig's overlays hidden while framed (env.clean), his hair as it is)
  const faceTestT = faceTest({ fig, camera, controls, scene, canvas, facing, looks: looksOf, setLook: (k, v) => setLooks({ ...looksOf(), [k]: v }), dragHead: (m) => faceT.setDrag(m), dragMode: () => faceT.dragMode, clean: env.cleanView ?? null });
  const faceT = faceTab({
    stored: () => looksOf().face ?? null,
    save: (f) => setLooks({ ...looksOf(), face: f ?? undefined }),
    live: (f, done) => fig.applyFace?.(done, f),
    ctx: () => ({ woman: normalizeBody({ ...S.body(), ...(bones ?? {}) })?.preset === 'woman' }),
    speak: (t) => fig.say?.(t, 3.2),
    express: (e) => fig.setFaceState?.(e),
    // (FEAT-351: his head turned on his neck, held while the tab shows it; rig.js setHeadPose)
    headPose: (t) => fig.setHeadPose?.(t),
    frame: frameFace,
    brushUI: (b) => brushUI(b),
    // (FEAT-273: his skin and age, made on the head)
    looks: looksOf,
    setLook: (k, v) => setLooks({ ...looksOf(), [k]: v }),
    // (a head preset's matching body, FEAT-268 (3): the woman's head brings the woman's body; the Body tab adjusts it)
    bodyFrom: startFrom,
    // (FEAT-354: the 🎬 Face test, the tab's first block: rig/faceTest.js; put back as the mode closes)
    test: faceTestT,
    // (FEAT-355: the head dragged on the stage, the brush clicked on his head)
    headDrag: (m) => (state.headDrag = m || null),
    faceBrush: (t, o) => (state.faceBrush = t ? { tool: t, strength: o?.strength ?? 1, size: o?.size ?? 0.5, scar: o?.scar ? { ...o.scar } : undefined } : null),
    // (FEAT-419: 🧔 where his hair grows, painted: the ✂ Groom tab's 🌱 block)
    hairZones: () => openHairZones(),
  });
  /* ---------- the 🙂 Head tab (rig/headSculpt.js, FEAT-383): the head's tools gathered, saved as a preset ---------- */
  // (FEAT-377, WP-HEADCLOTH2: the skin as cloth is his own, stepped by his own update on every tab (held in a close-up
  // here: every frame), the Face tab's 🎬 test and the Head tab's 🫨 Shake throwing it alike: operator/headClothFig.js)
  const isWoman = () => normalizeBody({ ...S.body(), ...(bones ?? {}) })?.preset === 'woman';
  const headT = headTab({
    face: faceT,
    strands: groom.strands ?? null,
    cloth: () => (!fig.ictHead && !fig.ictOn ? null : headClothOf(fig, { manual: false })),
    // (WP-HEADCLOTH4: the skin's stiffness saved with his body, not his looks; the Rig's 🤏 Pull the skin tool, rig/stage.js)
    skin: {
      get: () => skinStiffOf({ headSkin }),
      set: (s) => ((headSkin = normalizeHeadSkin({ stiffness: s }) ?? undefined), commit()),
    },
    pullTool: env.skinPullTool ?? null,
    looks: looksOf,
    setLook: (k, v) => setLooks({ ...looksOf(), [k]: v }),
    coeffs: () => {
      const D = ictHeadReady();
      return D ? Array.from(ictCoeffs(D, looksOf().face ?? null, { woman: isWoman() })) : null;
    },
    woman: isWoman,
    store: env.store ?? null,
    save: env.saveToProject ?? null,
    frame: frameFace,
  });
  /* ---------- the Cloth tab (rig/clothPanel.js): his garments from his looks' cloth ---------- */
  const clothT = clothTab({ stored: () => looksOf().cloth ?? null, save: (c) => (setLooks({ ...looksOf(), cloth: c ?? undefined }), showCloth()), stats: () => fig.cloth?.stats() ?? null });
  // (his clothes by patterns shown on the Cloth tab, or with 👕 Clothes; else the bare body to sculpt)
  const showCloth = () => {
    if (!fig.cloth) return;
    fig.cloth.on = state.tab === 'cloth' || state.tab === 'weather' || state.clothes;
    fig.cloth.update(0);
  };
  /* ---------- the Weather tab (rig/weatherPanel.js): the weather on him, set by hand (made when first opened) ---------- */
  let wxT = null;
  const weatherT = () =>
    (wxT ??= weatherTab({
      fig,
      scene,
      parent: scene,
      dressed: () => state.clothes,
      setDressed: (v) => ((state.clothes = !!v), rebase(), showCloth()),
      // (the points' size on screen: the canvas's height over the view's)
      scale: () => (canvas.height || 720) / (2 * Math.tan(((camera.fov ?? 50) * Math.PI) / 360)),
    }));
  const setTab = (t) => {
    // (the Face tab: his face framed the first time it opens)
    if ((t === 'face' || t === 'head') && state.tab !== 'face' && state.tab !== 'head' && !state.faceFramed) (state.faceFramed = true), frameFace();
    state.tab = t;
    showCloth();
    paintCursor(null);
    ring.visible = false;
    groom.showRing(null);
    // (FEAT-419: the zones' mask shown on the Groom tab alone, while its tool is on)
    const Zs = groom.zones?.state;
    groom.zones?.overlay.show(t === 'groom' && !!Zs?.on && !!Zs?.show);
    // (FEAT-374: the strands' overlay hidden off the Groom tab)
    // (FEAT-383: and off the Head tab, which shows them too)
    if (t !== 'groom' && t !== 'head' && groom.strands?.on) groom.strands.setOn(false);
    draw();
  };
  showCloth();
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
  /** The sculpt on the bare body (or, clothes on, on his clothed meshes): the doc as it is now kept. */
  let anat = null;
  function rebase() {
    if (closed) return;
    const bare = !state.clothes && !!anat;
    if (S.bare === bare) return;
    const B = normalizeBody({ ...S.body(), ...(bones ?? {}), layers: L, headSkin });
    paintCursor(null);
    S.close();
    S = startSculpt(fig, B, { anat: bare ? anat : null });
    skinView(fig, state.layerView === 'muscle' ? 2 : !state.clothes);
    buildMask();
    // (his hair on the face now drawn; body hair on the bare body)
    if (fig.hair) (fig.hair.body = bare), fig.hair.rebuild();
  }
  const ready = loadAnatAssets({ lod: fig.A.lod ?? 'game', sync: env.sync ?? typeof Worker === 'undefined' })
    .then((A) => {
      anat = A;
      rebase();
      // (a view asked for while his bare body was made: on it now)
      if (state.layerView !== 'skin') setLayerView(state.layerView, { kit: state.kit });
      endWait();
      return out;
    })
    .catch((e) => (console.warn('the bare body for sculpting did not load', e), endWait(), out));
  let closed = false;
  function close() {
    if (closed) return;
    closed = true;
    clearTimeout(commitT);
    groom.close();
    faceT.close();
    headT.close();
    faceTestT.close();
    wxT?.close();
    wxT = null;
    clothT.close();
    handles.dispose();
    hide(null);
    fig.faceCloseUp = closeUpWas;
    if (state.layerView === 'skeleton') env.anatomy?.('off');
    if (fig.cloth) (fig.cloth.on = true), fig.cloth.update(0);
    endWait();
    window.removeEventListener('pointerdown', onDown, true);
    window.removeEventListener('pointermove', onMove, true);
    window.removeEventListener('pointerup', onUp, true);
    window.removeEventListener('keydown', onKey);
    const B = normalizeBody({ ...S.body(), ...(bones ?? {}), layers: L, headSkin });
    for (const m of maskMeshes) m.parent?.remove(m), m.geometry.dispose();
    scene.remove(ring);
    paintCursor(null);
    S.close();
    skinView(fig, false);
    skinMasks(fig).clear();
    setKit(true);
    if (fig.hair) (fig.hair.body = false), fig.hair.rebuild();
    holdPose(false);
    controls.enabled = true;
    camera.clearViewOffset?.();
    camera.position.copy(camWas.p);
    controls.target.copy(camWas.t);
    man.body = B;
    env.setBody?.(B, { live: false });
    if (ov.back?.isConnected) ov.close();
    if (typeof window !== 'undefined' && window.rigSculpt === out) window.rigSculpt = null;
    env.onClose?.();
  }
  const out = {
    close,
    get api() {
      return S;
    },
    /** Resolves once he is on his bare body (the panel works before it, on his clothed meshes). */
    ready,
    view,
    frame,
    paintCursor,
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
    /** Him moving (a clip's name) or held again (null): the design block's See him move. */
    setMove: (clip) => (setMove(clip), draw()),
    /** The layers shown (PLAN3 FH): 'skeleton' | 'muscle' | 'skin' | 'clothes'. */
    setLayerView,
    /** His body set whole (a design: sim/bodyDesign.js designBody, randomBody). */
    setDesign: (B2) => (setDesign(B2, true), draw()),
    /** ✥ Drag bones (rig/boneHandles.js): its handles, down / move / up. */
    handles,
    /** The Groom tab's (rig/groomPanel.js): its doc, brushes, regions; groom.zones the 🌱 block's (FEAT-419). */
    groom,
    /** (FEAT-419) The ✂ Groom tab's 🌱 block opened on the beard (the 😀 Face tab's 🧔). */
    openHairZones,
    /** The Face tab's (rig/facePanel.js): its face, set(face). */
    face: faceT,
    /** The 🙂 Head tab's (rig/headSculpt.js, FEAT-383): its state, saveAs(newOne). */
    head: headT,
    /** The Face tab's 🎬 Face test (rig/faceTest.js, FEAT-354): frame, express, say, setHair, gaze, light, quality, fromQuery. */
    faceTest: faceTestT,
    frameFace,
    /** The Cloth tab's (rig/clothPanel.js): its api (add, sew, movePoint…), state. */
    cloth: clothT,
    /** The Weather tab's (rig/weatherPanel.js): its state, his weather, set, preset, tick (made when first asked for). */
    get weather() {
      return weatherT();
    },
    setTab,
    /** Whether the bare body is still being made (the waiting state). */
    get waiting() {
      return waiting;
    },
    env,
  };
  // (the open sculpt mode, for the page's console and captures)
  if (typeof window !== 'undefined') window.rigSculpt = out;
  return out;
}
