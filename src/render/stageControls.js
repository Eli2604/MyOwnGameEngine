/**
 * The editor stages' camera (PLAN3 FY): one orbit for the Rig, the Groups and the Objects, so the
 * view moves the same in each (the same buttons, damping, zoom and limits), and one rule for framing
 * the view between the docks that are open (a dock folded to its tab gives the view its room).
 *
 *   stageOrbit(camera, dom, { min, max })   OrbitControls: left drag turns, right drag pans, the
 *       middle and the wheel zoom to the target, damped; never under the ground; min / max distance (m).
 *       The same buttons in every stage.
 *   leftForTool(controls, dom, wants)   a left press a tool wants (wants(e): a brush on the object, a
 *       pick, a cut: the Objects') is the tool's, the view still; any other left drag turns the view.
 *   frameBetweenDocks(camera, stage, docks, w, h)   the picture moved over to the free part between
 *       the docks on the screen (their boxes measured), the subject framed in it.
 */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

export const STAGE_ORBIT = { damping: 0.05, rotate: 1, zoom: 1, pan: 1, polar: Math.PI * 0.495 };

export function stageOrbit(camera, dom, { min = 1, max = 45, brush = false } = {}) {
  const c = new OrbitControls(camera, dom);
  c.enableDamping = true;
  c.dampingFactor = STAGE_ORBIT.damping;
  c.rotateSpeed = STAGE_ORBIT.rotate;
  c.zoomSpeed = STAGE_ORBIT.zoom;
  c.panSpeed = STAGE_ORBIT.pan;
  c.screenSpacePanning = true;
  c.minDistance = min;
  c.maxDistance = max;
  c.maxPolarAngle = STAGE_ORBIT.polar;
  // (brush: kept for the callers; the buttons are the same everywhere: a tool takes its left presses by leftForTool)
  void brush;
  c.mouseButtons = { LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN };
  return c;
}

/** A left press a tool wants is the tool's (the orbit off until the button is let go); others turn the view. */
export function leftForTool(controls, dom, wants) {
  const on = () => (controls.enabled = true);
  dom.addEventListener(
    'pointerdown',
    (e) => {
      if (e.button !== 0 || !wants(e)) return;
      controls.enabled = false;
      globalThis.addEventListener?.('pointerup', on, { once: true });
      globalThis.addEventListener?.('pointercancel', on, { once: true });
    },
    { capture: true },
  );
}

/**
 * How far the docks come over the stage (px): { left, right, bottom }; a hidden or folded dock: its
 * tab's edge. A pane floating over the stage (ui/panes.js, PLAN3 GA) frames nothing; one docked at
 * the bottom (data-pane-side="bottom") comes up from the bottom; a tab group's pane away: nothing.
 */
export function docksOver(stage, docks = []) {
  const S = stage.getBoundingClientRect?.();
  let left = 0, right = 0, bottom = 0;
  if (!S?.width) return { left, right, bottom };
  for (const d of docks) {
    if (!d || d.hidden) continue;
    if (d.classList?.contains('paneFloat') || d.classList?.contains('paneAway')) continue;
    const r = d.getBoundingClientRect?.();
    if (!r?.width) continue;
    if (d.dataset?.paneSide === 'bottom') {
      bottom = Math.max(bottom, S.bottom - r.top);
      continue;
    }
    const mid = (r.left + r.right) / 2 - S.left;
    if (mid < S.width / 2) left = Math.max(left, r.right - S.left);
    else right = Math.max(right, S.right - r.left);
  }
  return { left: Math.min(left, S.width), right: Math.min(right, S.width), bottom: Math.max(0, Math.min(bottom, S.height * 0.6)) };
}

/** The view shifted to the room between the docks (a view offset), or not when the room is too small. */
export function frameBetweenDocks(camera, stage, docks, w, h) {
  const F = docksOver(stage, docks);
  const shift = (F.left - F.right) / 2;
  const up = (F.bottom ?? 0) / 2;
  if ((Math.abs(shift) > 2 && F.left + F.right < w - 120) || up > 2) camera.setViewOffset(w, h, F.left + F.right < w - 120 ? -shift : 0, up, w, h);
  else camera.clearViewOffset();
  camera.updateProjectionMatrix();
  return F;
}
