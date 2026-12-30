/**
 * The eyes on a figure (FEAT-348, WP-EYES2): the light reaching his eyes (the scene's sun, sky, ambient, image-based and
 * lamps, the view's exposure), what he focuses on (his look-at target's distance), his tiredness and crying's red, his
 * lazy eye: operator/eyeLife.js EyeLife stepped each frame his face is close (level 2) and its arrays bound to his
 * material's uEyA, uEyP (operator/eyeShade.js; the ICT head's material shares them). The cornea's scene reflection: the
 * view's one cube probe (render/reflections.js), asked for while a close face's tier lists it (eyes.json reflect.probe),
 * its texture shared by every figure (EYE_ENV). Nothing at levels 0 and 1: no cost on mid and far heads.
 *
 *   stepEyes(fig, dt, lv, eyeAt, fwd)   eyeAt, fwd: his eyes' middle and the face's front in his head bone's frame
 *   eyeLuxAt(scene, p, n)               → lux at p facing n (world): the scene's lights as eyes.json light counts them
 *   EYE_VIEW                            { exposure }: the view's (render/view.js sets it each frame)
 *   eyeProbeWanted() / bindEyeProbe(t)  the view's side of the probe (render/view.js)
 */
import * as THREE from 'three';
import { EYE_RULES, EyeLife, lazyOf, eyeAim, pupilArousal } from './eyeLife.js';
import { EYE_ENV } from './eyeShade.js';
import { faceView } from './faceAnim.js';
import { LIVE } from '../render/quality.js';
import { pupilScaleOf } from '../sim/faceSculpt.js';

const L = EYE_RULES.light;
/** The view's exposure (render/view.js: its eye's exposure each frame, the tone curve's mid-grey factor left out; 1 elsewhere). */
export const EYE_VIEW = { exposure: 1 };

const lum = (c) => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _d = new THREE.Vector3();
/** Is o and every parent shown? */
const shown = (o) => {
  for (let q = o; q; q = q.parent) if (!q.visible) return false;
  return true;
};
const SCAN = new WeakMap();
/** The scene's lights in its top two levels (the sun, the sky, a stage's studio, the light rig's pool), looked for again every scanEvery calls. */
function lightsOf(scene) {
  const S = SCAN.get(scene);
  if (S && ++S.n < L.scanEvery) return S.list;
  const list = [];
  for (const c of scene.children) {
    if (c.isLight) list.push(c);
    for (const g of c.children) if (g.isLight) list.push(g);
  }
  SCAN.set(scene, { n: 0, list });
  return list;
}
/** The illuminance (lux) at p (world) on a face whose front is n (unit, world): the lights as eyes.json light counts them. */
export function eyeLuxAt(scene, p, n) {
  let E = 0;
  for (const l of lightsOf(scene)) {
    if (!(l.intensity > 0) || !shown(l)) continue;
    const I = l.intensity * lum(l.color);
    if (l.isDirectionalLight) {
      _d.subVectors(l.getWorldPosition(_a), l.target.getWorldPosition(_b)).normalize();
      E += I * L.sun * Math.max(0, (n.dot(_d) + L.wrap) / (1 + L.wrap));
    } else if (l.isHemisphereLight) {
      const up = 0.5 + 0.5 * n.y;
      E += l.intensity * L.hemi * (up * lum(l.color) + (1 - up) * lum(l.groundColor));
    } else if (l.isAmbientLight) E += I * L.ambient;
    else if (l.isPointLight || l.isSpotLight) {
      _d.subVectors(l.getWorldPosition(_a), p);
      const d = Math.max(0.1, _d.length());
      if (l.distance > 0 && d > l.distance) continue;
      _d.divideScalar(d);
      let k = 1;
      if (l.isSpotLight) {
        const ax = _b.subVectors(l.target.getWorldPosition(_b), _a).normalize();
        const c = -_d.dot(ax), c0 = Math.cos(l.angle), c1 = Math.cos(l.angle * (1 - (l.penumbra ?? 0)));
        k = c <= c0 ? 0 : c >= c1 ? 1 : (c - c0) / Math.max(1e-4, c1 - c0);
      }
      E += (I * L.point * k * Math.max(0, (n.dot(_d) + L.wrap) / (1 + L.wrap))) / (d * d);
    }
  }
  if (scene.environment) E += (scene.environmentIntensity ?? 1) * L.env;
  return Math.max(L.dark, E * Math.pow(Math.max(1e-3, EYE_VIEW.exposure), L.exposureK));
}

/** The probe: asked for this frame (faceView.frame) by a close face on a tier that lists it. */
const PROBE = { want: -10 };
/** Does a close face want the cornea's scene reflection now (the view asks render/reflections.js for its probe)? */
export const eyeProbeWanted = () => faceView.frame - PROBE.want <= 1;
/** The probe's cube map for every figure's cornea (null: none; the eyes keep the sky's map). */
export function bindEyeProbe(tex) {
  EYE_ENV.value = tex ?? null;
}
const probeTier = () => EYE_RULES.reflect.probe.tiers.includes(LIVE.name);

const _e = new THREE.Vector3(), _n = new THREE.Vector3(), _t = new THREE.Vector3();
/** His scene (the top of his parents), or null. */
function sceneOf(o) {
  let q = o;
  while (q.parent) q = q.parent;
  return q.isScene ? q : null;
}

/**
 * One frame of his eyes (operator/rig.js updateFace, after the face's own update): at level 2 the light at his eyes, his
 * focus (his look-at target's distance), tiredness (his life's, the 'tired' face state's share), crying's red, his lazy
 * eye; the arrays bound to his material once. fig: rig.js OperatorFigure; eyeAt, fwd (THREE.Vector3): his eyes' middle
 * and his face's front in his head bone's frame.
 */
export function stepEyes(fig, dt, lv, eyeAt, fwd) {
  const U = fig.mat?.userData;
  if (!U?.uEyA) return;
  const E = (fig.eyeLife ??= new EyeLife());
  if (U.uEyA.value !== E.aim) (U.uEyA.value = E.aim), (U.uEyP.value = E.P);
  if (!fig.face?.eyes) return;
  // (further out only his lazy eye, kept: no light, no focus, nothing eased)
  // (FEAT-355: his own pupil's size at every rung: the uniform the eye is drawn with)
  const scale = pupilScaleOf(fig.faceNow ?? fig.looks?.face);
  // (FEAT-460: the arcus's ring on the close eye only: further out its fraction dropped, the probe's flag kept)
  if (lv < 2) return void ((E.P[0] = E.mm * scale), (E.P[3] = Math.floor(E.P[3])), eyeAim(E.verg, lazyOf(fig.looks?.face), EYE_RULES.aim, E.aim));
  const hb = fig.bones?.head;
  let lux = null, focus = null;
  if (hb) {
    _e.copy(eyeAt).applyMatrix4(hb.matrixWorld);
    _n.copy(fwd).transformDirection(hb.matrixWorld);
    const sc = (fig.eyeScene = fig.group.parent ? sceneOf(fig.group) : null);
    if (sc) lux = eyeLuxAt(sc, _e, _n);
    if (fig.lookTarget) focus = _t.copy(fig.lookTarget).distanceTo(_e);
  }
  const em = fig.face.ew?.tired ?? 0;
  const tired = Math.max(fig.eyeTired ?? 0, em * (EYE_RULES.tired.face ?? 1));
  const probe = probeTier();
  if (probe) PROBE.want = faceView.frame;
  // (WP-FACELIFE: fear, anger, pain widen his pupils, by each emotion's share of his face now: eyeLife.js pupilArousal)
  const arousal = pupilArousal(fig.face.ew);
  // (FEAT-460, WP-SIGHT: his sight, the pupil slower and less as it fails; the arcus's ring: operator/rig.js setLooks, sim/eyeSight.js)
  E.step(dt, { lux, focus, tired, cryRed: Math.max(fig.eyeCryRed ?? 0, fig.face?.lidRed ?? 0), lazy: lazyOf(fig.looks?.face), probe: probe && !!EYE_ENV.value, scale, arousal, sight: fig.eyeSight ?? 1, arcus: fig.eyeArcus ?? 0 });
}
