/**
 * The look bench in the page (AAA roadmap A0; docs/engine/rendering/look-bench.md): a link's ?bench=<shot>&tier=<tier>
 * (render/lookBench.js parseBench) applied once its scene has settled, then held still for the shooting script
 * (scripts/lookBench.mjs), which waits for window.lookBench.ready and shoots window.lookBench.rect.
 *
 *  - a scene's shot: the weather merged into the place's own, the sky's clock fixed at the shot's time, the camera
 *    and its target in the place's frame, the field of view; the world held (state.running false);
 *  - a Rig close-up: the HDRI studio (the rules' `studio`: a Poly Haven HDRI, CC0, assets/hdri/) as the stage's
 *    environment, the example agent (the shot's kit and looks over its own) on the Rig's stage framed by the Rig's shot
 *    (editor.benchFigure), the field of view.
 *
 *   runBench(parseBench(location.search), { view, state, settingsNow, syncWeather, sceneReady, busy, sceneName, editor, warmWorld, warmDetail, benchInfo })
 *
 * window.lookBench: { shot, tier, ready, error, rect: { x, y, width, height } (CSS px of the canvas), camera, target, fov,
 * detail: { worldTime, shown, warming, fireLight } (a scene shot's), worldWarming / detailWarming (not done in time) }.
 */
import * as THREE from 'three';
import { editorStage } from '../render/stage.js';
import { makePMREM } from '../render/gpuAdapter.js';
import { VIEW_PARTS, normalizeView } from '../rig/rigWorkbench.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const frames = (n) => new Promise((r) => {
  let k = 0;
  const f = () => (++k >= n ? r() : requestAnimationFrame(f));
  requestAnimationFrame(f);
});
/** Call ok() once a frame until it says true or the timeout (s): → true if it came. */
const framesUntil = (ok, timeoutSec) => new Promise((r) => {
  const t0 = performance.now();
  const f = () => {
    let v = false;
    try {
      v = !!ok();
    } catch {
      v = false;
    }
    if (v || (performance.now() - t0) / 1000 > timeoutSec) r(v);
    else requestAnimationFrame(f);
  };
  requestAnimationFrame(f);
});
const r3 = (v) => Math.round(v * 1000) / 1000;

/** The HDRI studio's environment (prefiltered), made once. */
let hdriEnv = null;
async function hdriStudio(studio) {
  if (hdriEnv) return hdriEnv;
  const { HDRLoader } = await import('three/addons/loaders/HDRLoader.js');
  const url = new URL(`../../${studio.hdri}`, import.meta.url).href;
  const tex = await new HDRLoader().loadAsync(url);
  tex.mapping = THREE.EquirectangularReflectionMapping;
  const S = editorStage();
  // (the stage's renderer: WebGL2's or WebGPU's prefilter, render/gpuAdapter.js; WP-GPUSWITCH)
  const pm = makePMREM(S.renderer);
  const rt = pm.fromEquirectangular(tex);
  pm.dispose();
  tex.dispose();
  return (hdriEnv = rt.texture);
}

/**
 * A Rig close-up shows the figure alone: the workbench's View set to the object (no skeleton, IK handles, physics
 * bodies, hit zones, forces, LOD or ground), the transport's hand and foot paths off, the stage's own helpers hidden
 * (its bench shot, rig/stage.js setBenchShot: the selection ring, the clip editors' hand and foot balls and the bone
 * gizmo, the motion paths and ghosts, the objects on the bench beside him; the page's only, the user's View ›
 * Overlays untouched), and every element of the page over the stage's canvas hidden (the docks, the clip bar, the
 * Force box: they are drawn over the canvas's rect).
 */
function cleanRigShot(canvas, stage = null) {
  stage?.setBenchShot?.(true);
  const P = globalThis.__rigWorkbenchPanel;
  const it = P?.curItem?.();
  if (it) {
    const v = normalizeView(it.view);
    if (!v.object) P.toggleView('object');
    for (const k of VIEW_PARTS) if (k !== 'object' && normalizeView(P.curItem().view)[k]) P.toggleView(k);
  }
  const paths = document.querySelector('[data-id="trPaths"]');
  if (paths?.getAttribute('aria-pressed') === 'true') paths.click();
  canvas.dataset.benchShot = '1';
  const st = document.createElement('style');
  st.textContent = 'body *{visibility:hidden!important}canvas[data-bench-shot]{visibility:visible!important}';
  document.head.appendChild(st);
}

/** Wait until ok() or the timeout (s): → true if it came. */
async function until(ok, timeoutSec, every = 250) {
  const t0 = performance.now();
  for (;;) {
    let v = false;
    try {
      v = !!ok();
    } catch {
      v = false;
    }
    if (v) return true;
    if ((performance.now() - t0) / 1000 > timeoutSec) return false;
    await sleep(every);
  }
}

export async function runBench(B, ctx) {
  if (!B) return null;
  const out = (globalThis.window.lookBench = { shot: B.id ?? null, tier: B.tier ?? null, ready: false, error: B.error ?? null });
  if (B.error) {
    console.warn('look bench:', B.error);
    return out;
  }
  const S = B.settle;
  try {
    let canvas, camera;
    if (B.kind === 'rig') {
      const ed = ctx.editor;
      if (!(await until(() => ed.mode === 'rig' && ed.stages?.rig?.renderer, S.timeoutSec))) throw new Error('the Rig did not open');
      // (WP-FACELIGHT, FEAT-358: the stage's studio light set, src/files/rules/studioLights.json: lookBench.json studio.light;
      // without it the older HDRI studio, the sky's lights scaled by studio.lights)
      if (B.studio.light) editorStage().setLighting(B.studio.light);
      else editorStage().useEnvironment(await hdriStudio(B.studio), { intensity: B.studio.intensity, lights: B.studio.lights });
      const st = ed.stages.rig;
      camera = st.camera;
      // (the field of view first: the close framings' distances are by it, assistantStudio.js frameShot)
      if (B.fov) (camera.fov = B.fov), camera.updateProjectionMatrix();
      // (the agent's file with the shot's own kit and looks over it: render/lookBench.js benchAgent)
      await ed.benchFigure({ figure: B.figure, view: B.view, shot: B.framing, turn: B.turn, kit: B.kit, looks: B.looks, ...(B.distance ? { distance: B.distance } : {}) });
      if (B.fov) (camera.fov = B.fov), camera.updateProjectionMatrix();
      // (WP-PORTRAIT: the shot's depth of field where its list gives one, rules lookBench.json dof; else the Rig's own, off)
      if (B.dof) st.setLens?.(B.dof);
      canvas = st.renderer.domElement;
      cleanRigShot(canvas, st);
      // (dressed as he will be drawn: his drapes made in a worker, his bare body under them, the fabrics' scans in; shot
      // before, the rig-garment close-up showed his painted outfit and no garment. Not dressed in time: no picture)
      const { dressedNow, FABRIC_SCAN_STATS } = await import('../operator/clothFigure.js');
      const fig = () => st.selected?.fig ?? null;
      if (!(await until(() => dressedNow(fig()), S.timeoutSec))) throw new Error(`${B.figure} not dressed in ${S.timeoutSec} s: ${JSON.stringify(fig()?.cloth?.stats?.() ?? null)}`);
      // (what the shot shows of his garments: the lead's check that they are drawn)
      out.figure = { cloth: fig()?.cloth?.stats?.() ?? null, scanned: FABRIC_SCAN_STATS.garments };
      // (his head as it will be drawn: the ICT head (operator/rig.js ictStep) read, fitted and shown, not the far rung drawn
      // meanwhile (WP-NOSCULPTHEAD: operator/ictFar.js; before it the old sculpted head, its painted brows and no lash or brow
      // cards, read as a bent face: WP-TAA2). Not in time: no picture, and why)
      const { ICT_LOAD } = await import('../operator/rig.js');
      const { ictHeadReady } = await import('../operator/ictHead.js');
      const { faceView } = await import('../operator/faceAnim.js');
      const wantsIct = () => fig()?.headModelNow?.() === 'ict' && fig()?.detail !== false;
      const ictShown = (f) => !!f.ictOn && !f.ictMesh?.geometry?.userData?.ictFar;
      await until(() => !fig() || !wantsIct() || ictShown(fig()) || ICT_LOAD.failed, S.timeoutSec);
      const f = fig();
      out.figure.head = f ? { model: f.headModelNow?.() ?? null, detail: f.detail, ictOn: !!f.ictOn, read: !!ictHeadReady(), load: { ...ICT_LOAD }, rung: f.rung ?? null, faceLevel: f.faceLevel ?? null, faceView: { ...faceView } } : null;
      if (f && wantsIct() && !ictShown(f)) throw new Error(`${B.figure}'s ICT head not shown in ${S.timeoutSec} s: ${JSON.stringify(out.figure.head)}`);
      // (every program of the Rig's scene in: compiled in the background, its stand-ins drawn meanwhile, rig/stage.js; WP-RIGLOAD)
      if (st.compileIdle && !(await until(() => st.compileIdle(500), S.timeoutSec))) throw new Error(`the Rig's programs not compiled in ${S.timeoutSec} s: ${JSON.stringify(st.compiling?.slowest ?? null)}`);
      // (the docks hidden: the picture not shifted over to the room between them, the figure in its middle)
      camera.clearViewOffset();
      camera.updateProjectionMatrix();
      await frames(S.frames);
      await sleep(S.rigMs);
    } else {
      const { view, state } = ctx;
      if (!(await until(() => !ctx.busy() && ctx.sceneName() !== 'Opening…' && ctx.sceneReady().ready, S.timeoutSec))) throw new Error(`the scene did not settle in ${S.timeoutSec} s`);
      const W = ctx.settingsNow();
      Object.assign(W, B.weather, { vary: 'fixed', clock: 'fixed' }, B.time != null ? { time: B.time } : {});
      ctx.syncWeather();
      camera = view.camera;
      const root = view.root;
      const at = (p) => (root ? root.localToWorld(new THREE.Vector3(...p)) : new THREE.Vector3(...p));
      if (B.target) view.controls.target.copy(at(B.target));
      if (B.camera) camera.position.copy(at(B.camera));
      if (B.fov) camera.fov = B.fov;
      camera.updateProjectionMatrix();
      view.controls.update();
      // (everything where it is: the world's step held, the frame still drawn)
      state.running = false;
      canvas = view.renderer.domElement;
      // (the detail patches round the shot's camera warmed, the world still held: held the moment the scene was in, no
      // patch had had a frame and a lit fire was its coarse pile (25 cm voxels, a smoothed cone: a dark hood over the
      // logs, its burning voxels' glow an orange rim), its flames inside it; the feast-fire shot, WP-FIREFIX. Not warm
      // in time: shot as it is, and said so)
      // (first the world run on, still held from the page's loop, the shot's worldSec of its own time: a fire lit at the start
      // has no flames in the air before it has run, and its light is made from them (render/view.js updateFireLight). Held as
      // the loading left it, the feast fire's light was out on a slow machine, the firebox grey; WP-FIREFIX2)
      if (B.worldSec > 0 && ctx.warmWorld && !(await framesUntil(() => ctx.warmWorld(B.worldSec, S.stepMs ?? 100), S.timeoutSec))) out.worldWarming = true;
      // (at most stepMs of updates a frame, not one: one a frame for detailSec was fewer than the fire's 9 on the script's
      // software renderer with the machine busy, and the coarse pile was shot; WP-FIREFIX2)
      if (ctx.warmDetail && !(await framesUntil(() => ctx.warmDetail(S.stepMs ?? 100), S.detailSec ?? 20))) out.detailWarming = true;
      await frames(S.frames);
      await sleep(S.ms);
      // (the TAA on the bench (render/taa.js TemporalAA.bench) holds the plain average of one jitter cycle from the last
      // change of the view: started again here, from the settled frame, once every program queued since the camera
      // moved is in (the figures' own too, not their stand-ins). Held from the camera's move, it kept what was drawn
      // then: the herds and the grass round the new view not built yet, the stand-ins of programs still compiling; WP-TAA2)
      const T = view.post?.temporal;
      if (T?.bench && T.on) {
        const ac = view.asyncCompile;
        if (ac?.stats?.on) await until(() => ac.stats.pending === 0 && ac.idle(500), S.timeoutSec);
        T.reset();
        await frames((T.seq?.length ?? 8) + 4);
      }
      // (what it was shot with: the world's time, the patches shown and still warming, the fire's light; for the lead)
      if (ctx.benchInfo) out.detail = ctx.benchInfo();
    }
    const r = canvas.getBoundingClientRect();
    Object.assign(out, {
      rect: { x: r.left, y: r.top, width: r.width, height: r.height },
      camera: camera.position.toArray().map(r3),
      fov: camera.fov,
      ready: true,
    });
    document.body.dataset.bench = 'ready';
  } catch (e) {
    out.error = e?.message ?? String(e);
    console.warn('look bench:', out.error);
  }
  return out;
}
