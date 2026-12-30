/**
 * The head's skin as cloth in the head editor (FEAT-377, WP-HEADCLOTH; human.html): every figure's own ICT head's skin
 * (operator/headClothFig.js HeadClothOnFigure) and the dog's head (models/dogHead.js: its mesh the library object
 * anatomy/animal-heads/dog, read when it is first shown, WP-HUMANPAGE), with
 *  - the pull: shift-drag on the head (or the 🤏 Pull box ticked: a plain drag) draws the skin under the mouse with it; let
 *    go, it springs back by its stiffness;
 *  - the Stiffness slider (× every spring of the skin, a log scale: rules headCloth.json stiffness): the skin's, so saved with
 *    each figure's body (body.headSkin, WP-HEADCLOTH4: fig.setBody as the slider is let go; read back from his body when the
 *    page opens: his body's, else &skinStiff, else the rules'); the dog's head its own;
 *  - 🫨 Shake: the head shaken (the preset's shake), the loose skin (cheeks, jowls, lips, the dog's flews and ears)
 *    thrown and settling after it;
 *  - the head: the human's or the 🐕 dog's (the figures hidden while the dog shows).
 * Its query: &clothHead=dog, &skinStiff=<×>, &skinShake=1|loop (once at the start, or every 3 s), &skinPull=x,y,z,dx,dy,dz
 * (a head-local point (m) held pulled by that much: the bench's shot of a pull).
 * window.faceLab.headCloth: { preset(id) (→ Promise of the head shown, once the dog's object is read), stiffness(s), shake(),
 * pull(p, d), letGo(), state() }.
 *
 *   mountHeadCloth({ lab, scene, camera, renderer, bar, qs, orbit }) → { update(dt), box, headSelect, ready } (update: each
 *   frame after the figures' update, before the frame is drawn; ready: a Promise, the query's head shown)
 */
import * as THREE from 'three';
import { HEAD_CLOTH, skinStiffOf, normalizeHeadSkin } from '../sim/headCloth.js';
import { normalizeBody } from '../sim/body.js';
import { headClothOf, headMatrix } from '../operator/headClothFig.js';
import { loadDogHead, DOG_HEAD } from '../models/dogHead.js';

const ST = HEAD_CLOTH.stiffness;

export function mountHeadCloth({ lab, scene, camera, renderer, bar, qs, orbit }) {
  // (each figure's own, stepped here (manual): his own update leaves it to the editor, WP-HEADCLOTH2)
  const cloths = lab.figs.map((f) => headClothOf(f, { manual: true }));
  // (WP-HEADCLOTH4: his body's head skin first, the query's over the rules')
  const bodyK = lab.fig?.body?.headSkin ? skinStiffOf(lab.fig.body) : null;
  let dog = null, dogLoading = null, preset = 'human', stiff = bodyK ?? (qs.has('skinStiff') ? +qs.get('skinStiff') || ST.value : ST.value);
  const S = { pulling: null, plane: new THREE.Plane(), ray: new THREE.Raycaster(), ndc: new THREE.Vector2(), hit: new THREE.Vector3(), held: null, loop: 0, max: 0 };
  const M = new THREE.Matrix4(), V = new THREE.Vector3();
  const all = () => (preset === 'dog' && dog ? [dog.skin] : cloths);

  /** The head shown as chosen: the dog once its object is read (till then the figures). */
  const show = () => {
    const d = preset === 'dog' && !!dog;
    if (dog) dog.group.visible = d;
    for (const f of lab.figs) f.group.visible = !d;
    if (d) {
      // (where his head was: the view frames the head bone)
      lab.fig.bones.head.getWorldPosition(V);
      dog.group.position.copy(V).add(new THREE.Vector3().fromArray(DOG_HEAD.at));
      orbit.dist = Math.max(orbit.dist, 0.9);
    }
    sel.value = preset;
  };
  /** The head shown: 'human' (the figures) or 'dog' (its library object read and built once). → Promise of it. */
  const setPreset = (id) => {
    preset = id === 'dog' ? 'dog' : 'human';
    if (preset === 'dog' && !dog) {
      dogLoading ??= loadDogHead().then((D) => {
        dog = D;
        dog.skin.stiffness(stiff);
        scene.add(dog.group);
        return D;
      });
      return dogLoading.then(() => (show(), preset), (e) => (console.warn(e), (preset = 'human'), show(), preset));
    }
    show();
    return Promise.resolve(preset);
  };
  /** The skin's stiffness: on every figure's skin and the dog's; save (the default): kept with each figure's body (body.headSkin). */
  const setStiffness = (s, save = true) => {
    stiff = Math.min(ST.max, Math.max(ST.min, +s || ST.value));
    cloths.forEach((c) => c.stiffness(stiff));
    dog?.skin.stiffness(stiff);
    stI.value = Math.log(stiff);
    if (save) saveStiffness();
    return stiff;
  };
  /** (WP-HEADCLOTH4, the user's answer 488) the stiffness kept with each figure's body, not his looks. */
  const saveStiffness = () => {
    for (const f of lab.figs) {
      if (!f.setBody) continue;
      const hs = normalizeHeadSkin({ stiffness: stiff }), was = f.body?.headSkin ?? null;
      if (JSON.stringify(hs) === JSON.stringify(was)) continue;
      const B = { ...(f.body ?? {}) };
      if (hs) B.headSkin = hs;
      else delete B.headSkin;
      f.setBody(normalizeBody(B));
    }
  };
  const shake = () => (preset === 'dog' ? dog?.shake() : cloths.forEach((c) => c.shake()));

  // (the controls: one group on the bar)
  const box = document.createElement('span');
  box.style.cssText = 'display:inline-flex;gap:4px;align-items:center';
  box.title = 'The head\'s skin as cloth (FEAT-377): shift-drag on the head (or tick Pull) to pull the skin, it springs back by its stiffness; Shake shakes the head and the loose skin swings';
  const sel = document.createElement('select');
  sel.dataset.id = 'skinHead';
  sel.add(new Option('🙂 Human head', 'human'));
  sel.add(new Option('🐕 Dog head', 'dog'));
  sel.onchange = () => setPreset(sel.value);
  const pullC = Object.assign(document.createElement('input'), { type: 'checkbox', title: 'Pull the skin with a plain drag (else shift-drag)' });
  pullC.dataset.id = 'skinPull';
  const pullL = document.createElement('label');
  pullL.append(pullC, '🤏 Pull');
  const stL = document.createElement('label');
  stL.textContent = 'Stiffness ';
  stL.title = 'The skin\'s stiffness: × every spring holding it to the skull and to itself';
  const stI = Object.assign(document.createElement('input'), { type: 'range', min: Math.log(ST.min), max: Math.log(ST.max), step: 0.01, value: Math.log(stiff) });
  stI.dataset.id = 'skinStiff';
  // (on the skin as it moves; kept with the bodies as it is let go)
  stI.oninput = () => setStiffness(Math.exp(+stI.value), false);
  stI.onchange = () => saveStiffness();
  stL.append(stI);
  const sh = document.createElement('button');
  sh.textContent = '🫨 Shake';
  sh.dataset.id = 'skinShake';
  sh.title = 'The head shaken: the loose skin (cheeks, jowls, lips; the dog\'s flews, ears and dewlap) thrown and settling';
  sh.onclick = shake;
  box.append(sel, pullL, stL, sh);
  bar.append(box);

  // the pull: before the page's own orbit (the capture phase, on the window), only when it hits the head
  const el = renderer.domElement;
  const rayAt = (e) => {
    const r = el.getBoundingClientRect();
    S.ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    S.ray.setFromCamera(S.ndc, camera);
    return S.ray;
  };
  addEventListener('pointerdown', (e) => {
    if (e.target !== el || !(e.shiftKey || pullC.checked) || e.button !== 0) return;
    const ray = rayAt(e);
    const targets = preset === 'dog' ? (dog ? [[dog.mesh, dog.skin]] : []) : lab.figs.map((f, i) => [f.ictMesh, cloths[i]]).filter(([m]) => m?.visible);
    let best = null;
    for (const [m, c] of targets) {
      const h = ray.intersectObject(m, false)[0];
      if (h && (!best || h.distance < best.h.distance)) best = { h, c };
    }
    if (!best) return;
    e.stopPropagation();
    e.preventDefault();
    if (best.c.grab(best.h.point) < 0) return;
    S.pulling = best.c;
    S.plane.setFromNormalAndCoplanarPoint(camera.getWorldDirection(V).negate(), best.h.point);
    el.setPointerCapture(e.pointerId);
  }, true);
  addEventListener('pointermove', (e) => {
    if (!S.pulling) return;
    e.stopPropagation();
    if (rayAt(e).ray.intersectPlane(S.plane, S.hit)) S.pulling.pull(S.hit);
  }, true);
  addEventListener('pointerup', (e) => {
    if (!S.pulling) return;
    e.stopPropagation();
    S.pulling.letGo();
    S.pulling = null;
  }, true);

  /** A head-local point p held pulled by d (m; the bench's shot): its world places by the head's matrix each frame. */
  const holdPull = (p, d) => (S.held = p ? { p, d, c: null } : null);
  const heldStep = () => {
    const H = S.held;
    if (!H) return;
    const c = preset === 'dog' ? dog?.skin : cloths[0];
    const m = preset === 'dog' ? dog?.mesh.matrixWorld : cloths[0]?.sc ? headMatrix(lab.fig, M) : null;
    if (!c || !m || (preset !== 'dog' && !cloths[0].sc)) return;
    const at = new THREE.Vector3(...H.p).applyMatrix4(m), to = new THREE.Vector3(H.p[0] + H.d[0], H.p[1] + H.d[1], H.p[2] + H.d[2]).applyMatrix4(m);
    if (H.c !== c) (H.c = c), c.grab(at);
    c.pull(to);
  };

  lab.headCloth = {
    preset: setPreset,
    stiffness: setStiffness,
    shake,
    pull: (p, d = [0, 0, 0.02]) => holdPull(p, d),
    letGo: () => (holdPull(null), all().forEach((c) => c.letGo())),
    saveStiffness,
    state: () => ({ preset, stiffness: stiff, bodyStiffness: lab.figs.map((f) => skinStiffOf(f.body)), max: +S.max.toFixed(4), nodes: preset === 'dog' ? dog?.skin.C.n ?? 0 : cloths[0]?.sc?.C.n ?? 0, bound: preset === 'dog' ? dog?.skin.B.count ?? 0 : cloths[0]?.sc?.B.count ?? 0 }),
  };
  // (&clothHead=dog, the old query; human.html's &head=dog sets it through preset)
  const ready = qs.get('clothHead') === 'dog' ? setPreset('dog') : Promise.resolve(preset);
  if (stiff !== ST.value) setStiffness(stiff);
  if (qs.get('skinPull')) {
    const v = qs.get('skinPull').split(',').map(Number);
    holdPull(v.slice(0, 3), v.length >= 6 ? v.slice(3, 6) : [0, 0, 0.02]);
  }
  const shakeQ = qs.get('skinShake');
  let started = false;

  return {
    update(dt) {
      if (shakeQ && !started) (started = true), shake();
      if (shakeQ === 'loop' && (S.loop += dt) > 3) (S.loop = 0), shake();
      heldStep();
      S.max = 0;
      if (preset === 'dog' && dog) S.max = dog.update(dt);
      else for (const c of cloths) S.max = Math.max(S.max, c.update(dt));
    },
    box,
    headSelect: sel,
    ready,
  };
}
