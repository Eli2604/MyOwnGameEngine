import * as THREE from 'three';
import { parallelCompile } from './gpuAdapter.js';
import RULES from '../files/rules/shaderCompile.json' with { type: 'json' };
import PLACE_FAST from '../files/rules/placeFast.json' with { type: 'json' };

/**
 * Shader programs compiled in the background (KHR_parallel_shader_compile) instead of when first
 * drawn. three compiles a program the first time something is drawn with it and then waits for it
 * at once (it reads the program's info log and uniforms straight after): on D3D (ANGLE) a large
 * program took seconds, the page frozen meanwhile, and a scene coming in froze it for as long as
 * all its programs took, one after the other (the intro's dock: ~180 programs, over 5 minutes, a
 * single block of 97 s).
 *
 * installAsyncCompile(renderer) wraps renderer.renderBufferDirect: something about to be drawn
 * with a material it has not been drawn with before (as this kind of object: plain, instanced,
 * skinned, batched; to the screen or to a target) is not drawn this frame; it is queued, and after
 * the frame (flush) the queue is compiled with renderer.compile (which only starts the compiles:
 * the driver runs them side by side on its own threads) and then waited on, polling the programs'
 * completion, while the frames go on. Once its program is ready it is drawn as usual. What would
 * compile in a moment shows a frame or two late; what takes seconds no longer stops the page.
 * Meanwhile an opaque mesh is drawn with a plain stand-in (unlit: the smallest program, and
 * one whatever the lights; the material's colour, a little darkened), so nothing is missing while it compiles; the stand-in is the material's own (one per
 * material, all of them sharing the one small program): a single stand-in shared by all of them
 * kept the colour of the first drawn each frame (three uploads a material's uniforms only when the
 * material changes), the voxel surface and the hulls came out black or white till their own came.
 * Without the extension it does nothing (the compile would block anyway). The shadow pass (no
 * scene) is left alone: its depth programs are small.
 *
 *   const ac = installAsyncCompile(renderer, { gate: (scene) => scene === view.scene, light: () => 0..1 });  ...each frame after drawing: ac.flush()
 *   (light: how lit the stand-ins are drawn now; a material may give its own userData.standColor: standColor)
 *   ac.stats  { on, skipped, compiled, pending (queued or compiling), slowest }
 *   ac.idle(ms)  nothing queued or compiling, and nothing new for ms (a scene's programs all in)
 *   (a material may give its own stand-in, userData.standIn: drawn as it is, lit, in its place; once that
 *   is in, its own program compiling on does not keep idle false: the figures', operator/shader.js)
 *   (WP-OPCOMPILE4: userData.noStandIn, nothing drawn in its place while it compiles, and never let through still compiling:
 *   a figure's motion twin, render/velocity.js velocitySolo)
 *   (WP-OPCOMPILE2: userData.standInFirst, a material drawn in its place before that once its own program is in: a figure's
 *   close material its near one; compiled first, the plain stand-in meanwhile)
 *   (WP-PLACEFAST: a material changed since its program was compiled here (material.needsUpdate: its version past the one
 *   compiled, and three has not drawn it since) is new again: its new program compiled in the background as a new one's,
 *   its stand-in drawn meanwhile; it was let through as seen, and three made its new program at the draw and waited for
 *   it: stats.stale counts them)
 *   ac.idle(ms, true)  the same over what the loading screen waits for only (WP-SHADERCACHE): the programs of what is drawn
 *   on the screen and near (its bounds within shaderCompile.json load.nearM of the camera, not marked late: load.late);
 *   what is off the screen (warm's walk), far, or of a far rung compiles on behind its stand-in after the screen has
 *   gone (stats.pendingNear: how many of the compiling are waited for)
 */
const LOAD = RULES.load ?? {};
const NEAR_M = LOAD.nearM ?? Infinity;
const LATE = LOAD.late ?? [];
// (a program still compiling after this long is let through, drawn and waited for; never one whose material has its own stand-in: WP-OPCOMPILE)
const FORCE_MS = LOAD.forceMs ?? 120000;
// (a material changed after its compile, compiled again in the background at most this many times: one changed every frame is
// then let through as before, not kept on its stand-in for good; WP-PLACEFAST, files/rules/placeFast.json compile)
const STALE_MAX = PLACE_FAST.compile?.staleMax ?? 4;
const _c = new THREE.Vector3();
const _o = new THREE.Vector3();

/**
 * Whether the loading screen waits for an object's programs (WP-SHADERCACHE): drawn on the screen (the caller's), within
 * nearM of the camera (its bounding sphere's nearest point; no bounds or no camera: near), and not marked to compile late
 * (load.late: a flag on the object's, its material's or its geometry's userData, a far rung's own meshes).
 */
export function loadNeeds(object, material, camera, nearM = NEAR_M, late = LATE) {
  for (const k of late) if (object?.userData?.[k] || material?.userData?.[k] || object?.geometry?.userData?.[k]) return false;
  if (!Number.isFinite(nearM) || !camera?.matrixWorld || !object?.matrixWorld) return true;
  // (an instanced or batched mesh: its instances' own bounds (three's, once worked out), not the one geometry's)
  const many = object.isInstancedMesh || object.isBatchedMesh;
  const bs = many ? object.boundingSphere : object.geometry?.boundingSphere;
  if (!bs || !Number.isFinite(bs.radius)) return true;
  _c.copy(bs.center).applyMatrix4(object.matrixWorld);
  const e = object.matrixWorld.elements;
  const r = bs.radius * Math.sqrt(Math.max(e[0] * e[0] + e[1] * e[1] + e[2] * e[2], e[4] * e[4] + e[5] * e[5] + e[6] * e[6], e[8] * e[8] + e[9] * e[9] + e[10] * e[10]));
  _o.setFromMatrixPosition(camera.matrixWorld);
  return _c.distanceTo(_o) - r <= nearM;
}
const WHITE = new THREE.Color(1, 1, 1);
const _sc = new THREE.Color();

/**
 * A stand-in's colour for a material (before the light): its own userData.standColor ([r, g, b]
 * linear) if it gives one; a library material (its colour in its texture) a mid grey; one whose
 * colour is its shader's own (an onBeforeCompile over a white base and no map: the kraken's skin)
 * a dark grey, not the white of its base; else its colour, a little darkened.
 */
export function standColor(m) {
  const sc = m.userData?.standColor;
  if (sc) return _sc.setRGB(sc[0], sc[1], sc[2]);
  if (m.userData?.pbr) return _sc.copy(m.color ?? WHITE).multiplyScalar(0.35);
  const own = typeof m.onBeforeCompile === 'function' && m.onBeforeCompile !== THREE.Material.prototype.onBeforeCompile;
  if (own && !m.map && (!m.color || m.color.getHex() === 0xffffff)) return _sc.setRGB(0.12, 0.12, 0.12);
  return _sc.copy(m.color ?? WHITE).multiplyScalar(0.6);
}

/**
 * The stand-in's brightness: unlit, it is drawn as bright as its colour × this whatever the light
 * the scene has. A fixed 0.6 was the mid of a sunny day: in a dim scene (dusk in the rain, the
 * film's exposure raised to see in it, the eye's own by night: render/view.js) the stand-ins came
 * out far brighter than anything lit round them, white silhouettes in a halo of bloom (the office
 * movie's figures after its jump from the motorway). Lit, a matt surface gives about its albedo ×
 * the light falling on it: the sky's (hemi) on its upper half, the sun's on its lit side, the
 * environment's; light: { hemi, sun, env } (render/view.js: its lights now) or none (the old fixed level).
 * A material whose colour is in its texture is drawn with it (a figure’s camouflage, not a white
 * body); a library one (pbr: white, its colour baked in its arrays) a mid grey for it. Capped at 1.
 */
export function standInScale(material, light = null) {
  if (!light) return material?.userData?.pbr ? 0.35 : 0.6;
  // (three's lights, physically: a matt face takes albedo/π × the irradiance: the sky's (hemi) about
  // all of it on its upper half, the sun's half on average; the environment's about its own radiance)
  const L = ((light.hemi ?? 1) + 0.5 * (light.sun ?? 0)) / Math.PI + 0.4 * (light.env ?? 0);
  const albedo = material?.userData?.pbr ? 0.5 : 1; // (a library one: white, its colour in its arrays)
  return Math.min(1, albedo * Math.max(0.03, L));
}

/** The kind of draw a program is for, besides the material (what else picks three's program). */
export function drawKind(object, target) {
  const a = object.geometry?.attributes;
  const geo = a ? `${a.color?.itemSize === 4 ? 'c' : ''}${a.tangent ? 't' : ''}${a.uv1 ? '1' : ''}${a.uv2 ? '2' : ''}${a.uv3 ? '3' : ''}` : '';
  return geo + `${object.isInstancedMesh ? 'i' : ''}${object.isSkinnedMesh ? 's' : ''}${object.isBatchedMesh ? 'b' : ''}${object.morphTargetInfluences ? 'm' : ''}${object.isPoints ? 'p' : object.isLine ? 'l' : ''}${target ? 'T' : ''}`;
}

export function installAsyncCompile(renderer, opts = {}) {
  // (the driver compiles in parallel: render/gpuAdapter.js; never on the WebGPU path, which does not install this)
  const on = opts.force ?? parallelCompile(renderer);
  const now = opts.now ?? (() => performance.now());
  // (which scenes are held back: the view's own. A one-off render into a target (the sky into the
  // environment map, the material bake) drawn with stand-ins, or with nothing, kept them so: the
  // environment map made again only when the sky changes, the scene stayed dark)
  const gate = opts.gate ?? (() => true);
  // (the scene's light now, for the stand-ins' brightness: standInScale)
  const lightNow = opts.light ?? null;
  // (ms of a flush given to starting compiles, at least one batch: sliceMs)
  const sliceMs = opts.sliceMs ?? 10;
  const clock = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
  // (slowest: the longest waits, ms, by material: where a scene's compile time goes)
  const stats = { on, skipped: 0, compiled: 0, pending: 0, pendingNear: 0, slowest: [], lastNew: 0, lastNear: 0 };
  if (!on) return { stats, flush() {}, idle: () => true, uninstall() {} };
  const seen = new WeakMap(); // material -> Set of kinds drawn (ready)
  // (material -> its version when its programs were last found ready here: one changed since (needsUpdate) and not yet
  // drawn by three at that version wants a new program; WP-PLACEFAST)
  const seenVer = new WeakMap();
  const staleN = new WeakMap(); // material -> how many times it was found changed
  stats.stale = 0;
  const waiting = new WeakMap(); // material -> Set of kinds queued or compiling
  // (what the loading screen waits for: material -> Set of kinds drawn on the screen and near, loadNeeds; WP-SHADERCACHE)
  const needs = new WeakMap();
  const needed = (m, k) => !!needs.get(m)?.has(k);
  // (target|scene) -> { scene, target, camera, items: [[object, material]] }: a list, not a map by
  // object: one object drawn with several materials (groups) had all but its last left waiting for good
  let queue = new Map();
  let queued = 0;
  const inflight = []; // { material, kind, at }
  const has = (map, m, k) => map.get(m)?.has(k);
  // (a material disposed loses its program with three's state for it: drawn again (an area walked back
  // into, its trees and props kept, a material of theirs let go meanwhile) it is compiled again, and was
  // compiled at once, as seen: 160-230 ms in a frame after the crossing; forgotten here, it waits as a new
  // one does; PLAN3 GF)
  const forget = (e) => {
    const m = e.target;
    m.removeEventListener('dispose', forget);
    seen.delete(m);
    seenVer.delete(m);
    waiting.delete(m);
  };
  // (a material seen whose version moved on since: its kinds forgotten, so it waits as a new one does; three's own
  // record of the version it last made a program at, renderer.properties' __version, says whether it has drawn it since)
  const restale = (m) => {
    const v = seenVer.get(m);
    if (v === undefined || v === m.version) return;
    if (renderer.properties.get(m)?.__version === m.version) return void seenVer.set(m, m.version);
    seenVer.delete(m);
    const n = (staleN.get(m) ?? 0) + 1;
    staleN.set(m, n);
    if (n > STALE_MAX) return;
    seen.get(m)?.clear();
    stats.stale++;
  };
  const add = (map, m, k) => {
    let s = map.get(m);
    if (!s) {
      map.set(m, (s = new Set()));
      if (map === seen) m.addEventListener?.('dispose', forget);
    }
    s.add(k);
  };
  // the stand-ins: plain and unlit (a lit one was a program for every count of lights, each compiled
  // at once, the page waiting), with or without vertex colours; one per material (its colour its
  // own, so three refreshes it), all of a kind sharing one small program
  const stands = new WeakMap();
  const standLight = () => {
    const k = opts.light?.();
    return Number.isFinite(k) ? Math.min(1, Math.max(0.05, k)) : 1;
  };
  const standFor = (m, object) => {
    if (!object.isMesh || m.transparent || m.visible === false || m.colorWrite === false || m.isShaderMaterial) return null;
    // (WP-OPCOMPILE4: one that draws nothing in its place while it compiles: a figure's motion twin, render/velocity.js velocitySolo)
    if (m.userData?.noStandIn) return null;
    // (a material's own stand-in, lit, where it gives one: the figures', operator/shader.js makeOperatorLite)
    const own = m.userData?.standIn;
    if (own?.isMaterial) return own;
    let s = stands.get(m);
    if (!s) {
      // (its texture with it where its colour is in one: a figure's camouflage, not a white body)
      s = new THREE.MeshBasicMaterial({ color: 0xffffff, vertexColors: !!m.vertexColors, map: m.map ?? null });
      s.name = 'standIn';
      stands.set(m, s);
    }
    // (as if lit by half: unlit, the full colour glared; the library's materials are white, their
    // colour in the texture: a mid grey in its place)
    // its own colour (standColor: the kraken's skin its dark grey, a library one mid grey) at the light
    // there is now: standInScale's ratio to its unlit level (by night, after a jump, under a film
    // camera's exposure: no white shapes; the kraken's arms, the office movie's figures)
    const L = lightNow?.() ?? null;
    const k = L && typeof L === 'object' ? standInScale(m, L) / standInScale(m, null) : standLight();
    s.color.copy(standColor(m)).multiplyScalar(Math.min(1 / 0.35, k));
    s.side = m.side;
    return s;
  };
  // (the object as renderer.compile sees it, with the material drawn: renderer.compile compiles an
  // object's own material, and what is drawn may be another: a stand-in, an override (a depth
  // pass), one of its groups; that one was never compiled ahead, then compiled when drawn, waited on)
  const withMaterial = (object, m) => (object.material === m ? object : Object.create(object, { material: { value: m } }));
  function enqueue(scene, target, camera, object, material, kind) {
    if (has(waiting, material, kind)) return;
    add(waiting, material, kind);
    const key = (target?.uuid ?? 'screen') + '|' + scene.uuid;
    let q = queue.get(key);
    if (!q) queue.set(key, (q = { scene, target, camera, items: [] }));
    q.items.push([withMaterial(object, material), material, kind]);
    queued++;
  }
  // (a material's programs ready now: those three has made for it; none yet, not ready)
  const programsReady = (material) => {
    const P = renderer.properties.get(material);
    const progs = P?.programs?.size ? [...P.programs.values()] : P?.currentProgram ? [P.currentProgram] : [];
    return progs.length > 0 && progs.every((p) => (p.isReady ? p.isReady() : true));
  };
  let lastScene = null; // (the scene last drawn: the shadow pass's lights are its)
  let lastTarget = null, lastCamera = null; // (where and from where it was last drawn: warm's)
  // the shadow pass as three draws it: no scene (no fog, no environment in the program), the scene's
  // lights. Compiled with the scene itself, a caster's depth material that takes fog got a program
  // with fog, and another without was compiled when drawn, the page waiting
  const shadowScene = new THREE.Scene();
  shadowScene.name = 'asyncCompile:shadowPass';
  shadowScene.traverseVisible = (cb) => lastScene?.traverseVisible(cb);
  const orig = renderer.renderBufferDirect;
  // (the scene being drawn now, for its shadow pass (drawn with no scene, inside render): a scene not held back (a
  // thumbnail of the shared editor stage drawn after the Rig's scene, WP-RIGLOAD) keeps its shadows' programs compiled as
  // three does, not held back as the last gated scene's were)
  const origRender = renderer.render;
  let drawing = null;
  if (typeof origRender === 'function')
    renderer.render = function (scene, camera) {
      const was = drawing;
      drawing = scene;
      // (WP-SHADERCOST2: the scene known before its shadow pass, which three draws first: the very first frame's casters, the
      // figure's among them, were drawn with no scene known yet and their depth programs compiled at once, the page waiting)
      if (scene?.isScene && gate(scene)) lastScene = scene;
      try {
        return origRender.call(this, scene, camera);
      } finally {
        drawing = was;
      }
    };
  renderer.renderBufferDirect = function (camera, scene, geometry, material, object, group) {
    if (!scene && lastScene && material && object?.isMesh && !material.isRawShaderMaterial && (!drawing || !drawing.isScene || gate(drawing))) {
      // the shadow pass (no scene; its lights the scene's): the casters' depth programs compiled in
      // the background too (one compiled at once held the page a second or more on D3D); a caster
      // casts no shadow till its program is in
      const target = renderer.getRenderTarget();
      const kind = drawKind(object, target) + 'S';
      restale(material);
      if (!has(seen, material, kind)) {
        stats.skipped++;
        // (a near caster's shadow waited for with it: its depth program is small)
        if (loadNeeds(object, material, lastCamera ?? camera)) add(needs, material, kind);
        enqueue(shadowScene, target, camera, object, material, kind);
        return;
      }
    }
    if (scene && scene.isScene && material && !material.isRawShaderMaterial && gate(scene)) {
      lastScene = scene;
      const target = renderer.getRenderTarget();
      lastTarget = target;
      lastCamera = camera;
      const kind = drawKind(object, target);
      restale(material);
      if (!has(seen, material, kind)) {
        // (once per material and kind: one already compiled is ready at the next flush, a frame late)
        stats.skipped++;
        // (drawn on the screen: waited for by the loading screen if near; one queued by warm's walk first, off the screen, now drawn: waited for from now)
        const need = loadNeeds(object, material, camera);
        if (need) add(needs, material, kind);
        enqueue(scene, target, camera, object, material, kind);
        // (WP-OPCOMPILE2: a better stand-in first where the material names one (userData.standInFirst: a figure's close
        // material its near one, operator/shader.js makeOperatorNearMaterial): drawn once its own program is in; till then
        // compiled too, ahead of the large ones, and the plain stand-in drawn)
        const first = material.userData?.standInFirst;
        if (first?.isMaterial && first !== material && object.isMesh) {
          if (has(seen, first, kind)) {
            if (need) add(needs, first, kind);
            return orig.call(this, camera, scene, geometry, first, object, group);
          }
          enqueue(scene, target, camera, object, first, kind);
          if (need) add(needs, first, kind);
        }
        const s = standFor(material, object);
        if (!s) return;
        if (need) add(needs, s, kind);
        // (the stand-in's own program compiled in the background too, the first time of its kind:
        // nothing drawn till then. Compiled at once, the stand-ins' dozen small programs, one for
        // each kind of draw and set of lights, held the page a few seconds while a scene came in)
        if (has(seen, s, kind)) return orig.call(this, camera, scene, geometry, s, object, group);
        enqueue(scene, target, camera, object, s, kind);
        return;
      }
    }
    return orig.call(this, camera, scene, geometry, material, object, group);
  };

  function flush() {
    // the compiles under way: drawn from the frame their program is ready (or after load.forceMs regardless, unless
    // the material has its own stand-in: the figures' programs, 132-161 s on D3D from a cold cache, let through at
    // 2 min, were drawn still compiling and three waited for them on the page's thread, ~80 s frozen; WP-OPCOMPILE)
    const t = now();
    for (let i = inflight.length - 1; i >= 0; i--) {
      const f = inflight[i];
      let ready = true;
      try {
        // (every program of the material, not its current one: a material drawn two ways (on a plain mesh and an
        // instanced one, with and without its instances' colours) has a program for each, and its current one is
        // the last drawn: ready while the other still compiled, it was let through, drawn, and waited for at once,
        // 160-240 ms in a frame after a crossing; PLAN3 GF)
        const P = renderer.properties.get(f.material);
        const progs = P?.programs?.size ? [...P.programs.values()] : P?.currentProgram ? [P.currentProgram] : [];
        ready = !progs.length || progs.every((p) => (p.isReady ? p.isReady() : true)) || (t - f.at > FORCE_MS && !f.material.userData?.standIn?.isMaterial && !f.material.userData?.noStandIn);
      } catch {
        ready = true;
      }
      // (what is new for idle(): a program that had to be compiled, waited on. A new material whose program three
      // already had (the same shader as one compiled: a new instance of a drawing's material, a clone) is ready at
      // its first look and is not something new: it held a scene's readiness back 1.5 s for nothing; PLAN3 HJ)
      if (!ready) f.waited = true;
      else if (f.waited) {
        stats.lastNew = Math.max(stats.lastNew, f.at);
        if (needed(f.material, f.kind)) stats.lastNear = Math.max(stats.lastNear, f.at);
      }
      if (ready) {
        add(seen, f.material, f.kind);
        if ((staleN.get(f.material) ?? 0) < STALE_MAX) seenVer.set(f.material, f.material.version);
        waiting.get(f.material)?.delete(f.kind);
        inflight.splice(i, 1);
        stats.compiled++;
        const ms = Math.round(t - f.at);
        if (ms > 500) {
          stats.slowest.push([f.material.name || f.material.type, f.kind, ms]);
          stats.slowest.sort((x, y) => y[2] - x[2]);
          stats.slowest.length = Math.min(stats.slowest.length, 8);
        }
      }
    }
    if (queue.size) {
      const was = renderer.getRenderTarget();
      // (the small programs first, the stand-ins' and the shadow pass's depth ones, then the rest: the
      // driver takes them in the order given, and a stand-in queued behind a scene's large programs waited
      // for them, its mesh not drawn at all meanwhile; PLAN3 GC)
      const small = (it) => it[1].name === 'standIn' || !!it[1].userData?.isStandIn || !!it[1].userData?.isNear || it[2].endsWith('S');
      // (a few at a time within sliceMs this frame, the rest the next: three makes each program's text and starts it
      // here, ~1-4 ms each: a new area's dozens at once were a 70 ms frame on the Fantasy isle; PLAN3 GF)
      const c0 = clock();
      let any = false;
      for (const first of [true, false])
        for (const q of queue.values()) {
          const items = q.items.filter((it) => small(it) === first);
          while (items.length && !(any && clock() - c0 > sliceMs)) {
            const chunk = items.splice(0, 6);
            any = true;
            const objs = [...new Set(chunk.map((it) => it[0]))];
            // (renderer.compile walks what it is given: these objects only, with the scene's lights)
            const only = { isScene: false, traverseVisible() {}, traverse: (cb) => objs.forEach((o) => cb(o)) };
            try {
              renderer.setRenderTarget(q.target ?? null);
              renderer.compile(only, q.camera, q.scene);
            } catch {
              // (drawn as usual then: compiled when drawn)
            }
            for (const it of chunk) {
              inflight.push({ material: it[1], kind: it[2], at: t });
              q.items.splice(q.items.indexOf(it), 1);
            }
          }
        }
      renderer.setRenderTarget(was);
      for (const [k, q] of queue) if (!q.items.length) queue.delete(k);
      queued = 0;
      for (const q of queue.values()) queued += q.items.length;
    }
    stats.pending = inflight.length;
    stats.pendingNear = inflight.filter((f) => needed(f.material, f.kind)).length;
  }
  const queuedNear = () => {
    for (const q of queue.values()) for (const it of q.items) if (needed(it[1], it[2])) return true;
    return false;
  };

  /**
   * What is in the scene and shown but not drawn yet (out of the view: culled by its bounds, or behind the camera)
   * queued as if drawn, into where the scene was last drawn: its programs compiled with the scene's, not when it
   * first comes into view after the scene said it was ready (the frigate's far side, a wood and an iron mesh,
   * the bark, the world's surface's far chunks; PLAN3 HJ). What is hidden (visible false) is not looked at.
   */
  // (warm's walk stops once settled: a walk that found nothing new, nothing queued or compiling. Walking every shown
  // mesh twice a second for good was 1-3 ms a call in the city; walked again only when something new is drawn (the
  // hook met a material it had not seen: what came in brings its unseen sides with it) or the scene is another)
  let settledScene = null, settledSkipped = -1;
  Object.assign(stats, { warmCalls: 0, warmWalks: 0, warmMs: 0 });
  function walk(scene) {
    let n = 0;
    scene.traverseVisible((o) => {
      if (!(o.isMesh || o.isPoints || o.isLine) || !o.geometry || !o.material) return;
      const kind = drawKind(o, lastTarget);
      for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
        if (!m || m.isRawShaderMaterial || m.visible === false || has(seen, m, kind) || has(waiting, m, kind)) continue;
        enqueue(scene, lastTarget, lastCamera, o, m, kind);
        n++;
      }
    });
    return n;
  }
  function warm(scene = lastScene) {
    if (!scene || !lastCamera || !gate(scene)) return 0;
    stats.warmCalls++;
    if (scene === settledScene && stats.skipped === settledSkipped) return 0;
    const c0 = clock();
    const n = walk(scene);
    stats.warmWalks++;
    stats.warmMs += clock() - c0;
    if (n === 0 && !queued && !inflight.length) {
      settledScene = scene;
      settledSkipped = stats.skipped;
    } else settledScene = null;
    return n;
  }

  return {
    stats,
    flush,
    warm,
    walk,
    /** Nothing queued or compiling, and nothing new for ms. */
    // (a program whose material has its own stand-in drawn already does not hold it: the figures' own, ~45 s
    // on D3D from a cold cache, drawn as their stand-in till then; PLAN3 GC)
    // (an inflight one whose programs are ready already (three had them) does not hold it either: let through at the next flush)
    // (near: what the loading screen waits for only, loadNeeds: the programs of what is drawn on the screen and near; WP-SHADERCACHE)
    idle: (ms = 0, near = false) =>
      !(near ? queuedNear() : queued) &&
      inflight.every((f) => (near && !needed(f.material, f.kind)) || (f.material.userData?.standIn && has(seen, f.material.userData.standIn, f.kind)) || (!f.waited && programsReady(f.material))) &&
      now() - (near ? stats.lastNear : stats.lastNew) >= ms,
    uninstall() {
      renderer.renderBufferDirect = orig;
      if (typeof origRender === 'function') renderer.render = origRender;
    },
  };
}
