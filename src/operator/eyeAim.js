/**
 * The eyes on a figure (FEAT-348, WP-EYES2): the light reaching his eyes (the scene's sun, sky, ambient, image-based and
 * lamps, the view's exposure), what he focuses on (his look-at target's distance), his tiredness and crying's red, his
 * lazy eye: operator/eyeLife.js EyeLife stepped each frame his face is close (level 2) and its arrays bound to his
 * material's uEyA, uEyP (operator/eyeShade.js; the ICT head's material shares them). The cornea's scene reflection: the
 * view's one cube probe (render/reflections.js), asked for while a close face's tier lists it (eyes.json reflect.probe),
 * its texture shared by every figure (EYE_ENV). Nothing at levels 0 and 1: no cost on mid and far heads.
 * (WP-EYES2, FEAT-477 point 6) the light at his eyes reads shadows: the voxel world marched toward the key light (the sun)
 * and up (eyeShadow; render/view.js hands the world in as EYE_VIEW.solid), a helmet's brim; a face indoors or in a house's
 * shadow dilates. The key light (keyLightOf) bound for the eye's shading (uEyK, uEyC: operator/eyeShade.js eyKeyL), by the
 * tier (eyes.json key.tiers).
 *
 *   stepEyes(fig, dt, lv, eyeAt, fwd, up)   eyeAt, fwd, up: his eyes' middle, the face's front and up in his head bone's frame
 *   eyeLuxAt(scene, p, n, shade, out)   → lux at p facing n (world): the scene's lights as eyes.json light counts them;
 *                                       shade { key, sun, sky } (eyeShadow's) the key light's and the sky's hidden share;
 *                                       out.key the key light's lux
 *   keyLightOf(scene)                   → the brightest shown directional light { light, dir (toward it), I, color } or null
 *   openToward(solid, p, d, R)          → 1 the way from p along d open to R.far, 0 a solid met (pure)
 *   eyeShadow(solid, p, n, dir, R)      → { sun, sky }: the key's and the sky's light at p as hidden (pure)
 *   EYE_VIEW                            { exposure, solid }: the view's (render/view.js sets them each frame)
 *   eyeProbeWanted() / bindEyeProbe(t)  the view's side of the probe (render/view.js)
 */
import * as THREE from 'three';
import { EYE_RULES, EyeLife, lazyOf, eyeAim, pupilArousal } from './eyeLife.js';
import { EYE_ENV } from './eyeShade.js';
import { faceView } from './faceAnim.js';
import { LIVE } from '../render/quality.js';
import { pupilScaleOf } from '../sim/faceSculpt.js';

const L = EYE_RULES.light, SH = EYE_RULES.shadow, KEY = EYE_RULES.key;
/**
 * The view's exposure (render/view.js: its eye's exposure each frame, the tone curve's mid-grey factor left out; 1 elsewhere);
 * solid (WP-EYES2): (x, y, z) world → is it solid (the view's voxel world; .step its voxel's size), null: no world, nothing hidden.
 */
export const EYE_VIEW = { exposure: 1, solid: null };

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
/**
 * The illuminance (lux) at p (world) on a face whose front is n (unit, world): the lights as eyes.json light counts them.
 * (WP-EYES2) shade { key, sun, sky } (eyeShadow's): the key light (a directional light) × sun, the sky's (hemisphere, ambient,
 * image-based) × sky; out (an object): out.key the key light's share in lux (before the exposure).
 */
export function eyeLuxAt(scene, p, n, shade = null, out = null) {
  let E = 0, Ek = 0;
  const sky = shade?.sky ?? 1;
  for (const l of lightsOf(scene)) {
    if (!(l.intensity > 0) || !shown(l)) continue;
    const I = l.intensity * lum(l.color);
    if (l.isDirectionalLight) {
      _d.subVectors(l.getWorldPosition(_a), l.target.getWorldPosition(_b)).normalize();
      const e = I * L.sun * Math.max(0, (n.dot(_d) + L.wrap) / (1 + L.wrap)) * (shade && l === shade.key ? shade.sun : 1);
      E += e;
      if (shade && l === shade.key) Ek = e;
    } else if (l.isHemisphereLight) {
      const up = 0.5 + 0.5 * n.y;
      E += l.intensity * L.hemi * (up * lum(l.color) + (1 - up) * lum(l.groundColor)) * sky;
    } else if (l.isAmbientLight) E += I * L.ambient * sky;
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
  if (scene.environment) E += (scene.environmentIntensity ?? 1) * L.env * sky;
  if (out) (out.key = Ek), (out.all = E);
  return Math.max(L.dark, E * Math.pow(Math.max(1e-3, EYE_VIEW.exposure), L.exposureK));
}

/** (WP-EYES2) the key light: the brightest shown directional light of the scene's (the sun, a studio's key). → { light, dir (unit, toward it), I, color } or null. */
export function keyLightOf(scene, dir = new THREE.Vector3()) {
  let best = null, bI = 0;
  for (const l of lightsOf(scene)) {
    if (!l.isDirectionalLight || !(l.intensity > 0) || !shown(l)) continue;
    const I = l.intensity * lum(l.color);
    if (I > bI) (bI = I), (best = l);
  }
  if (!best) return null;
  dir.subVectors(best.getWorldPosition(_a), best.target.getWorldPosition(_b)).normalize();
  return { light: best, dir, I: best.intensity, color: best.color };
}
/** (WP-EYES2) is the way from p along d (unit) open: solid (x, y, z) marched from R.start to R.far in steps of R.step (or the world's voxel, the finer). → 1 open, 0 a solid met; no solid: 1. */
export function openToward(solid, p, d, R = SH) {
  if (!solid) return 1;
  const st = Math.min(R.step, solid.step > 0 ? solid.step : R.step);
  for (let t = R.start; t <= R.far; t += st) if (solid(p.x + d.x * t, p.y + d.y * t, p.z + d.z * t)) return 0;
  return 1;
}
const _u = new THREE.Vector3(), _w = new THREE.Vector3();
/**
 * (WP-EYES2) the light at p (his eyes, world) as hidden: toward the key light (dir, unit, or null) a solid on the way, the key ×
 * R.sunHidden; the sky's × mix(R.skyHidden, 1, the share of two rays open: straight up and up past his face's front n). → { sun, sky }.
 */
export function eyeShadow(solid, p, n, dir, R = SH) {
  if (!solid) return { sun: 1, sky: 1 };
  const sun = dir && !openToward(solid, p, dir, R) ? R.sunHidden : 1;
  _u.set(0, 1, 0);
  const open = (openToward(solid, p, _u, R) + openToward(solid, p, _w.copy(n).setY(0).normalize().add(_u).normalize(), R)) / 2;
  return { sun, sky: R.skyHidden + (1 - R.skyHidden) * open };
}
const sm = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
/** (WP-EYES2) a hat's brim over his eyes: fig.eyeBrim (0..1), else a helmet worn (rig.js parts.helmet shown) eyes.json shadow.helmetBrim. */
const brimOf = (fig) => fig.eyeBrim ?? (fig.parts?.helmet?.visible ? SH.helmetBrim : 0);

/** The probe: asked for this frame (faceView.frame) by a close face on a tier that lists it. */
const PROBE = { want: -10 };
/** Does a close face want the cornea's scene reflection now (the view asks render/reflections.js for its probe)? */
export const eyeProbeWanted = () => faceView.frame - PROBE.want <= 1;
/** The probe's cube map for every figure's cornea (null: none; the eyes keep the sky's map). */
export function bindEyeProbe(tex) {
  EYE_ENV.value = tex ?? null;
}
const probeTier = () => EYE_RULES.reflect.probe.tiers.includes(LIVE.name);

const _e = new THREE.Vector3(), _n = new THREE.Vector3(), _t = new THREE.Vector3(), _k = new THREE.Vector3(), _h = new THREE.Vector3();
const LUX = { key: 0, all: 0 };
/** (WP-EYES2) the key light's uniforms off (the far levels, a tier without it, no key). */
const keyOff = (U) => U.uEyC && (U.uEyC.value[3] = 0);
/** His scene (the top of his parents), or null. */
function sceneOf(o) {
  let q = o;
  while (q.parent) q = q.parent;
  return q.isScene ? q : null;
}

/**
 * One frame of his eyes (operator/rig.js updateFace, after the face's own update): at level 2 the light at his eyes, his
 * focus (his look-at target's distance), tiredness (his life's, the 'tired' face state's share), crying's red, his lazy
 * eye; the arrays bound to his material once. fig: rig.js OperatorFigure; eyeAt, fwd, up (THREE.Vector3): his eyes' middle,
 * his face's front and up in his head bone's frame (up none: the world's up).
 * (WP-EYES2) the light at his eyes as hidden (eyeShadow: every eyes.json shadow.every frames), a brim; the key light's
 * uniforms (uEyK: its way, its elevation over his head × how much it is in front; uEyC: its colour × intensity / pi × what
 * reaches his face, its share of his eyes' light) on the tiers eyes.json key.tiers lists, else off.
 */
export function stepEyes(fig, dt, lv, eyeAt, fwd, up = null) {
  const U = fig.mat?.userData;
  if (!U?.uEyA) return;
  const E = (fig.eyeLife ??= new EyeLife());
  if (U.uEyA.value !== E.aim) (U.uEyA.value = E.aim), (U.uEyP.value = E.P);
  if (!fig.face?.eyes) return;
  // (further out only his lazy eye, kept: no light, no focus, nothing eased)
  // (FEAT-355: his own pupil's size at every rung: the uniform the eye is drawn with)
  const scale = pupilScaleOf(fig.faceNow ?? fig.looks?.face);
  // (FEAT-460: the arcus's ring on the close eye only: further out its fraction dropped, the probe's flag kept)
  if (lv < 2) return void (keyOff(U), (E.P[0] = E.mm * scale), (E.P[3] = Math.floor(E.P[3])), eyeAim(E.verg, lazyOf(fig.looks?.face), EYE_RULES.aim, E.aim));
  const hb = fig.bones?.head;
  let lux = null, focus = null;
  if (hb) {
    _e.copy(eyeAt).applyMatrix4(hb.matrixWorld);
    _n.copy(fwd).transformDirection(hb.matrixWorld);
    const sc = (fig.eyeScene = fig.group.parent ? sceneOf(fig.group) : null);
    if (sc) {
      // (WP-EYES2: the key light, the light hidden from his face read again every few frames, a brim when the key is high)
      const key = keyLightOf(sc, _k);
      const S = (fig.eyeSh ??= { n: 0, sun: 1, sky: 1 });
      if (--S.n <= 0) {
        S.n = SH.every;
        const o = eyeShadow(EYE_VIEW.solid, _e, _n, key?.dir ?? null);
        (S.sun = o.sun), (S.sky = o.sky);
      }
      const hu = up ? _h.copy(up).transformDirection(hb.matrixWorld) : _h.set(0, 1, 0);
      const elev = key ? Math.max(0, key.dir.dot(hu)) : 0;
      const sun = S.sun * (1 - brimOf(fig) * sm(SH.brimAbove - 0.1, SH.brimAbove + 0.1, elev));
      lux = eyeLuxAt(sc, _e, _n, { key: key?.light ?? null, sun, sky: S.sky }, LUX);
      if (U.uEyK && key && KEY.tiers.includes(LIVE.name ?? 'medium')) {
        const K = U.uEyK.value, C = U.uEyC.value, k = (key.I * sun) / Math.PI;
        (K[0] = key.dir.x), (K[1] = key.dir.y), (K[2] = key.dir.z), (K[3] = elev * sm(-0.2, 0.3, key.dir.dot(_n)));
        (C[0] = key.color.r * k), (C[1] = key.color.g * k), (C[2] = key.color.b * k), (C[3] = LUX.all > 0 ? LUX.key / LUX.all : 0);
      } else keyOff(U);
    }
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
