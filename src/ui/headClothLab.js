/**
 * The head's skin as cloth in the head editor (FEAT-377, WP-HEADCLOTH; human.html): every figure's own ICT head's skin
 * (operator/headClothFig.js HeadClothOnFigure) and the dog's head (render/dogHead.js: its mesh the library object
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
 * WP-FURBRUSH (the user's answer 657, 2026-12-30): **✂ Groom** on the dog's head: the Rig's ✂ Groom tab (rig/groomPanel.js groomTab,
 * a dog's: the brushes, 🌱 Where it grows with 🪒 Shave and its clippings, the ring, the overlay, one undo history) in a panel of
 * its own, brushed on its head-local rest (a plain drag on it while the panel is open; Ctrl+Z, Ctrl+Y), drawn by render/dogHead.js
 * groomDogHead; each change kept in this browser at once (localStorage moge.dogHeadGroom, a draft over its entry's groom) and
 * saved into its 📦 entry (WP-APEFUR, FEAT-377: objects/animalHead.js saveAnimalHeadGroom, its animalHead.groom, by the dev
 * server's object save) by 💾 Save to its entry or as the panel closes with changes unsaved: so it survives a reload and ships
 * with the object; the draft dropped once it is in the entry.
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
import { loadDogHead, DOG_HEAD, groomDogHead, DOG_HEAD_GROOM, tintDogHead } from '../render/dogHead.js';
import { saveAnimalHeadGroom } from '../objects/animalHead.js';
import { groomTab } from '../rig/groomPanel.js';
import { HAIR_MASK } from '../sim/hairMask.js';

const ST = HEAD_CLOTH.stiffness;

export function mountHeadCloth({ lab, scene, camera, renderer, bar, qs, orbit }) {
  // (each figure's own, stepped here (manual): his own update leaves it to the editor, WP-HEADCLOTH2)
  const cloths = lab.figs.map((f) => headClothOf(f, { manual: true }));
  // (WP-HEADCLOTH4: his body's head skin first, the query's over the rules')
  const bodyK = lab.fig?.body?.headSkin ? skinStiffOf(lab.fig.body) : null;
  let headHidden = false;
  let dog = null, dogLoading = null, preset = 'human', stiff = bodyK ?? (qs.has('skinStiff') ? +qs.get('skinStiff') || ST.value : ST.value);
  const S = { pulling: null, plane: new THREE.Plane(), ray: new THREE.Raycaster(), ndc: new THREE.Vector2(), hit: new THREE.Vector3(), held: null, loop: 0, max: 0 };
  const M = new THREE.Matrix4(), V = new THREE.Vector3();
  const all = () => (preset === 'dog' && dog ? [dog.skin] : cloths);

  /** The head shown as chosen: the dog once its object is read (till then the figures). */
  const show = () => {
    const d = preset === 'dog' && !!dog;
    // (WP-HUMANLABUX: the head kept out of sight while the lab's whole dog stands in for it: hideHead)
    if (dog) dog.group.visible = d && !headHidden;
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
        // (WP-FURBRUSH: its groom kept in this browser, over its entry's)
        const kept = keptGroom();
        if (kept) groomDogHead(dog, kept);
        // (WP-ANIMALTOOLS, FEAT-466: its coat and eyes the lab dog's, one store with the whole dog: ui/humanLabCreature.js
        // dogLooks; now and at each change)
        lab.dogLooks?.on?.((L) => {
          tintDogHead(dog, { coat: L.coat ? new THREE.Color(L.coat).toArray() : null, eyes: L.eyes ? new THREE.Color(L.eyes).toArray() : null });
          coat = null;
        });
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
      // (FEAT-468: the body he was given, not the one drawn at his age: operator/rig.js bodyAt)
      const B = { ...((f.bodyGiven !== undefined ? f.bodyGiven : f.body) ?? {}) };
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
  // (WP-FURBRUSH: ✂ Groom the dog's head with the people's brushes)
  const gb = document.createElement('button');
  gb.textContent = '✂ Groom';
  gb.dataset.id = 'dogGroom';
  gb.title = 'The dog head\'s coat groomed as the people\'s hair: the brushes, 🌱 Where it grows, 🪒 Shave (the clippings fall), one undo history';
  gb.onclick = () => (groomOpen() ? closeGroom() : setPreset('dog').then(() => openDogGroom()));
  box.append(sel, pullL, stL, sh, gb);
  bar.append(box);

  /* ---------- (WP-FURBRUSH) the dog head groomed ---------- */
  const GKEY = 'moge.dogHeadGroom';
  function keptGroom() {
    try {
      const s = globalThis.localStorage?.getItem(GKEY);
      return s ? JSON.parse(s) : dog?.groom ?? null;
    } catch {
      return dog?.groom ?? null;
    }
  }
  let GT = null, gPanel = null, gDown = false;
  // (WP-APEFUR: the groom not yet in its entry, and what the last save said)
  let unsaved = false, saidEl = null;
  const say = (t) => saidEl && (saidEl.textContent = t);
  /** The groom written into the dog head's 📦 entry (its animalHead.groom): the browser's draft dropped once it is there. */
  async function saveToEntry(g) {
    say('Saving into its entry…');
    try {
      await saveAnimalHeadGroom(dog?.id ?? DOG_HEAD.object, g ?? null);
      unsaved = false;
      if (dog) dog.saved = g ?? null;
      try {
        globalThis.localStorage?.removeItem(GKEY);
      } catch {
        /* (no storage) */
      }
      say('Saved into its entry: it ships with the object.');
      return true;
    } catch (e) {
      say(`Not saved into its entry: ${e?.message ?? e} (kept in this browser).`);
      return false;
    }
  }
  const groomOpen = () => !!GT;
  const restAt = (h) => {
    const { a, b, c } = h.face, R = dog.rest;
    const m = dog.mesh;
    const [A, B, C] = [a, b, c].map((i) => m.getVertexPosition(i, new THREE.Vector3()).applyMatrix4(m.matrixWorld));
    const w = THREE.Triangle.getBarycoord(h.point, A, B, C, new THREE.Vector3());
    const p = [0, 1, 2].map((k) => R[a * 3 + k] * w.x + R[b * 3 + k] * w.y + R[c * 3 + k] * w.z);
    const n = h.face.normal.clone().toArray();
    return { p, n, world: h.point.toArray(), part: -1 };
  };
  // (the clippings' colour: the coat's as built, its mean, linear)
  let coat = null;
  const coatColour = () => {
    if (coat || !dog) return coat;
    const C = dog.base?.color ?? dog.mesh.geometry.attributes.color.array, n = C.length / 3, m = [0, 0, 0];
    for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) m[k] += C[i * 3 + k] / n;
    return (coat = m);
  };
  function openDogGroom() {
    if (!dog || GT) return GT;
    let stored = keptGroom();
    GT = groomTab({
      kind: 'dog',
      h: HAIR_MASK.creature.dogHead.cell,
      models: DOG_HEAD_GROOM.models,
      scene,
      camera,
      viewH: () => renderer.domElement.clientHeight || innerHeight,
      pick: (R) => {
        S.ray.ray.copy(R);
        const h = S.ray.intersectObject(dog.mesh, false)[0];
        return h?.face ? restAt(h) : null;
      },
      mirror: (hit) => ({ ...hit, p: [-hit.p[0], hit.p[1], hit.p[2]], n: [-hit.n[0], hit.n[1], hit.n[2]], ...(hit.d ? { d: [-hit.d[0], hit.d[1], hit.d[2]] } : {}) }),
      ctx: () => DOG_HEAD_GROOM.ctx,
      stored: () => stored,
      save: (g) => {
        stored = g;
        unsaved = true;
        say('Changed: kept in this browser; 💾 saves it into its entry.');
        try {
          if (g) globalThis.localStorage?.setItem(GKEY, JSON.stringify(g));
          else globalThis.localStorage?.removeItem(GKEY);
        } catch {
          /* (no storage: kept while the page is open) */
        }
      },
      live: (regions, doc, _g, zones) => groomDogHead(dog, { v: 1, regions, ...(zones ? { zones } : {}) }, doc),
      clipFig: { group: dog.group },
      clipFloor: -dog.group.position.y,
      // (WP-APEFUR: its clippings kept off the head: its mesh in clusters, operator/hairClippings.js bodyColliders)
      clipBody: () => [dog.mesh],
      clipColour: () => coatColour(),
      restWorld: (p) => new THREE.Vector3(...p).applyMatrix4(dog.mesh.matrixWorld).toArray(),
    });
    GT.state.region = DOG_HEAD_GROOM.region;
    gPanel = document.createElement('div');
    gPanel.dataset.id = 'dogGroomPanel';
    gPanel.className = 'sculptPanel';
    gPanel.style.cssText = 'position:fixed;left:8px;top:60px;bottom:8px;width:300px;overflow:auto;background:#202327ee;border:1px solid #444;border-radius:6px;padding:8px;color:#ddd;font:12px system-ui;z-index:20';
    const head = document.createElement('div');
    head.style.cssText = 'display:flex;justify-content:space-between;font-weight:bold;margin-bottom:6px';
    const x = Object.assign(document.createElement('button'), { textContent: '×', title: 'Close' });
    x.onclick = closeGroom;
    head.append(Object.assign(document.createElement('span'), { textContent: '✂ Groom: the dog\'s head' }), x);
    // (WP-APEFUR: its groom into its 📦 entry, so it ships with the object and survives a reload)
    const sv = Object.assign(document.createElement('button'), { textContent: '💾 Save to its entry', title: 'The groom written into the dog head\'s 📦 library entry (the dev server\'s object save): it ships with the object' });
    sv.dataset.id = 'dogGroomSave';
    sv.onclick = () => saveToEntry(stored);
    saidEl = document.createElement('div');
    saidEl.dataset.id = 'dogGroomSaid';
    saidEl.style.cssText = 'font-size:11px;opacity:0.8;margin:4px 0';
    const body = document.createElement('div');
    gPanel.append(head, sv, saidEl, body);
    document.body.append(gPanel);
    GT.draw(body);
    return GT;
  }
  function closeGroom() {
    if (!GT) return;
    // (changes not yet in its entry: saved there as it closes; kept in this browser if that fails)
    if (unsaved) saveToEntry(GT.stored?.() ?? keptGroom());
    GT.close();
    GT = null;
    gPanel?.remove();
    gPanel = null;
    gDown = false;
  }
  addEventListener('pointerdown', (e) => {
    if (!GT || e.target !== el || e.button !== 0 || pullC.checked || preset !== 'dog') return;
    if (!GT.down(rayAt(e).ray, { shift: e.shiftKey })) return;
    gDown = true;
    e.stopImmediatePropagation();
    e.preventDefault();
  }, true);
  addEventListener('pointermove', (e) => {
    if (!GT || (e.target !== el && !gDown)) return;
    GT.move(rayAt(e).ray);
    if (gDown) e.stopImmediatePropagation();
  }, true);
  addEventListener('pointerup', (e) => {
    if (!GT || !gDown) return;
    gDown = false;
    GT.up();
    e.stopImmediatePropagation();
  }, true);
  addEventListener('keydown', (e) => {
    if (!GT) return;
    const z = (e.ctrlKey || e.metaKey) && e.code === 'KeyZ';
    if (z && !e.shiftKey) (GT.undo(), e.preventDefault());
    else if ((e.ctrlKey || e.metaKey) && (e.code === 'KeyY' || (z && e.shiftKey))) (GT.redo(), e.preventDefault());
    else if (e.key === '[' || e.key === ']') GT.scaleRadius(e.key === ']' ? 1 : -1);
  });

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
    // (WP-FURBRUSH: the dog's groom open, its brushes take the drag, shift too: unless 🤏 Pull is ticked)
    if (GT && preset === 'dog' && !pullC.checked) return;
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
    // (WP-FURBRUSH) the dog head's groom: open() → the groom tab's api (rig/groomPanel.js groomTab), close(), tab (or null)
    groom: { open: () => setPreset('dog').then(() => openDogGroom()), close: () => closeGroom(), get tab() { return GT; } },
    // (WP-HUMANLABUX) the dog's head hidden (true) while human.html's whole dog shows, or shown again (its preset's)
    hideHead: (on) => ((headHidden = !!on), show(), headHidden),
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
