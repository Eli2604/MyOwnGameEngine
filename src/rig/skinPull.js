/**
 * The head's skin pulled with the mouse in the Rig (FEAT-377, WP-HEADCLOTH3), as the head editor has it (human.html,
 * ui/headClothLab.js): his own skin as cloth (operator/headClothFig.js HeadClothOnFigure, stepped by his own update:
 * operator/rig.js updateFace → figureSkinCloth) grabbed where the mouse goes down on his face, drawn with the drag on a
 * plane facing the camera, let go to spring back by its stiffness.
 *
 *  - shift-drag on a figure's face (any tool), or a plain drag with ✋ Pull the cloth on when no garment of his is nearer the
 *    mouse (the garments keep their own pull: rig/stage.js), or a plain drag with 🤏 Pull the skin on (WP-HEADCLOTH4, the
 *    user's answer 489: the skin's own tool beside the cloth's; his face taken even where a garment is nearer);
 *  - taken before the view's orbit and the Rig's own clicks (the window's capture phase): the right-click's Hit it menu, the
 *    workbench's aim and the stage's clicks never see a pull's events, and see every other as before;
 *  - his face held close up (faceCloseUp: his own moving ICT head, stepped every frame) from the grab until the skin has
 *    settled after it is let go (the rules' pull.rig: settle s at most), then put back as it was; a figure off the close
 *    rung when grabbed is grabbed when his own head comes (pull.rig.wait s at most);
 *  - nothing at all while nobody pulls: three listeners that return at once, update() a few reads.
 *
 * The query: &skinPull=x,y,z,dx,dy,dz (a head-local point (m) of the first figure held pulled by that much: the bench's shot).
 *
 *   mountSkinPull({ el, camera, controls, figs, tool, skinTool, garmentNearer, target, qs })
 *       el the canvas; figs() the figures on the stage; tool() whether ✋ Pull is on; skinTool() whether 🤏 Pull the skin is
 *       on (WP-HEADCLOTH4); garmentNearer(ray, dist) whether a
 *       garment is nearer the mouse than the face; target the window (its capture phase; none: no listeners, the tests')
 *     → { down(e), move(e), up(e) (the handlers; → whether they took it), update(dt) (each frame), pullAt(fig, p, d)
 *         (a head-local point p held pulled by d; null: let go), letGo(), state() }
 */
import * as THREE from 'three';
import { HEAD_CLOTH } from '../sim/headCloth.js';
import { headClothOf, headMatrix } from '../operator/headClothFig.js';

const R = HEAD_CLOTH.pull.rig, SLEEP = HEAD_CLOTH.game.sleep;
/** His own moving ICT head drawn (the close rung's: the near rung draws a still copy, no skin to pull). */
const ownHead = (f) => !!(f?.ictOn && f.ictHead && f.ictMesh?.geometry === f.ictHead.geometry);

export function mountSkinPull({ el, camera, controls = null, figs, tool = () => false, skinTool = () => false, garmentNearer = null, target = null, qs = null }) {
  const S = {
    fig: null, hc: null, grabbed: false, t: 0, at: new THREE.Vector3(), to: new THREE.Vector3(),
    plane: new THREE.Plane(), ray: new THREE.Raycaster(), ndc: new THREE.Vector2(), ctl: null,
    close: null, release: null, relT: 0, held: null, pulls: 0,
  };
  const M = new THREE.Matrix4(), V = new THREE.Vector3();

  const rayAt = (e) => {
    const r = el.getBoundingClientRect();
    S.ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    S.ray.setFromCamera(S.ndc, camera);
    return S.ray;
  };
  /** His face held close up (put back as it was when the pull is over). */
  const holdClose = (f) => {
    if (S.close?.fig === f) return;
    restoreClose();
    S.close = { fig: f, was: f.faceCloseUp };
    f.faceCloseUp = true;
  };
  function restoreClose() {
    if (!S.close) return;
    S.close.fig.faceCloseUp = S.close.was;
    S.close = null;
  }
  /** The grab, once his own head's skin is on (it may come a frame or two after: the close rung's head built). */
  const tryGrab = () => {
    const hc = S.hc;
    if (!hc || hc.manual || !ownHead(S.fig) || !hc.sc?.C.has) return false;
    if (!S.grabbed) S.grabbed = hc.grab(S.at) >= 0;
    if (S.grabbed) hc.pull(S.to);
    return S.grabbed;
  };
  const start = (f, p) => {
    S.release = null;
    S.fig = f;
    S.hc = headClothOf(f);
    S.grabbed = false;
    S.t = 0;
    S.at.copy(p);
    S.to.copy(p);
    holdClose(f);
    tryGrab();
    S.pulls++;
  };
  const end = () => {
    if (!S.fig) return;
    S.hc?.letGo();
    S.release = S.grabbed ? S.fig : null;
    S.relT = 0;
    if (!S.release) restoreClose();
    S.fig = S.hc = null;
    S.grabbed = false;
  };

  function down(e) {
    const skin = !!skinTool();
    if (e.target !== el || e.button !== 0 || S.fig || !(e.shiftKey || skin || tool())) return false;
    const ray = rayAt(e);
    let best = null;
    for (const f of figs()) {
      if (!f?.group?.visible || !f.ictOn || !f.ictMesh?.visible) continue;
      // (WP-RIGFIX5: three keeps a skinned mesh's bounding sphere from its first ray cast on: the head's mesh changes its geometry
      // with the rung (the far rung, the near copy, his own) and its pose with his clip, so a sphere from another rung or pose
      // missed his face: made again for the head and pose he has now)
      f.ictMesh.boundingSphere = null;
      f.ictMesh.boundingBox = null;
      const h = ray.intersectObject(f.ictMesh, false)[0];
      if (h && (!best || h.distance < best.h.distance)) best = { f, h };
    }
    if (!best || (best.f.headCloth?.manual)) return false;
    if (!e.shiftKey && !skin && garmentNearer?.(ray, best.h.distance)) return false;
    e.stopPropagation();
    e.preventDefault?.();
    start(best.f, best.h.point);
    S.plane.setFromNormalAndCoplanarPoint(camera.getWorldDirection(V).negate(), best.h.point);
    if (controls) (S.ctl = controls.enabled), (controls.enabled = false);
    el.setPointerCapture?.(e.pointerId);
    return true;
  }
  function move(e) {
    if (!S.fig || S.held) return false;
    e.stopPropagation();
    if (rayAt(e).ray.intersectPlane(S.plane, V)) {
      S.to.copy(V);
      if (S.grabbed) S.hc.pull(S.to);
    }
    return true;
  }
  function up(e) {
    if (!S.fig || S.held) return false;
    e.stopPropagation();
    end();
    if (controls && S.ctl != null) controls.enabled = S.ctl;
    S.ctl = null;
    return true;
  }
  if (target?.addEventListener) {
    target.addEventListener('pointerdown', down, true);
    target.addEventListener('pointermove', move, true);
    target.addEventListener('pointerup', up, true);
    target.addEventListener('pointercancel', up, true);
  }

  /** A head-local point p of figure f held pulled by d (m; the bench's shot, the tests); p null: let go. */
  const pullAt = (f, p, d = [0, 0, 0.02]) => {
    if (S.held) (S.held = null), end();
    if (!f || !p) return null;
    S.held = { f, p, d };
    return S.held;
  };
  const heldStep = () => {
    const H = S.held;
    if (!H.f.group) return;
    H.f.group.updateMatrixWorld(true);
    headMatrix(H.f, M);
    const at = V.set(H.p[0], H.p[1], H.p[2]).applyMatrix4(M).clone();
    const to = V.set(H.p[0] + H.d[0], H.p[1] + H.d[1], H.p[2] + H.d[2]).applyMatrix4(M);
    if (S.fig !== H.f) start(H.f, at);
    else if (!S.grabbed) S.at.copy(at);
    S.to.copy(to);
    if (S.grabbed) S.hc.pull(S.to);
    else tryGrab();
  };

  if (qs?.get?.('skinPull')) {
    const v = qs.get('skinPull').split(',').map(Number);
    if (v.length >= 3 && v.every(Number.isFinite)) S.queued = { p: v.slice(0, 3), d: v.length >= 6 ? v.slice(3, 6) : [0, 0, 0.02] };
  }

  return {
    down, move, up, pullAt,
    letGo: () => (pullAt(null), end()),
    /** Each frame (after the figures' update): a grab waiting for his own head, a held pull, the close-up let go once settled. */
    update(dt = 0) {
      if (S.queued) {
        const f = figs()[0];
        if (f) pullAt(f, S.queued.p, S.queued.d), (S.queued = null);
      }
      if (S.held) heldStep();
      if (S.fig && !S.grabbed && !tryGrab() && (S.t += dt) > R.wait) {
        // (his own head never came: nothing to pull)
        S.fig = S.hc = null;
        if (S.held) S.held = null;
        restoreClose();
      }
      if (S.release) {
        S.relT += dt;
        const hc = S.release.headCloth;
        if (S.relT > R.settle || (S.relT > 0.1 && !(hc?.vmax >= SLEEP.speed))) (S.release = null), restoreClose();
      }
    },
    state: () => ({
      pulling: !!S.fig, grabbed: S.grabbed, held: !!S.held, settling: !!S.release, closeUp: !!S.close, pulls: S.pulls,
      max: +(S.hc?.sc?.max ?? S.release?.headCloth?.sc?.max ?? 0).toFixed(4),
    }),
  };
}
