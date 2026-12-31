/**
 * A light's aim and cone from where you drag its handles, and the studio's lights as lights of the
 * scene's model (WP-LIGHTUX, FEAT-452). Pure: no three.js, so the editor, human.html and the tests
 * share it.
 *
 * A light (library/models/light.json) aims by pan (round, 0 along +z) and tilt (down): its beam's direction in
 * its object's frame is dirOf(pan, tilt); the world's is that turned by its object's rotation matrix
 * R (models/composite.js rotationMatrix, row-major). Its cone is degrees across.
 *
 *   aimAt(p, point, R)        { pan, tilt } that point the beam from p at point (R: its object's turn)
 *   coneAt(p, dir, point)     the cone (° across) whose rim passes through point
 *   iconScale(dist)           the icons' scale at a distance (lightUx.json icons)
 *   placedLight(hit, style)   a light record for the 💡 Light button's click
 *   studioLights(STUDIO)      the studio's key and rim (render/stage.js) as light params
 *   lampDir(pan, tilt)        a flood light's or a camera's aim (local; the flood light's model file sums the same, library/models/floodLight.json)
 */
import { modelDef } from '../files/modelFiles.js';
import RULES from '../files/rules/lightUx.json' with { type: 'json' };

export const LIGHT_UX = RULES;
const DEG = 180 / Math.PI;
// (a light's ranges: its model file's, library/models/light.json; FEAT-200 WP-MODELFILES4B)
const P = modelDef('light')?.params ?? {};
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const r1 = (v) => Math.round(v * 10) / 10;
const r2 = (v) => Math.round(v * 100) / 100;

/** A flood light's (or a camera's, a mirror's) direction (local): pan (° round, 0: along +z, out of its wall) and tilt (° down). */
export function lampDir(pan, tilt) {
  const p = (pan * Math.PI) / 180, t = (tilt * Math.PI) / 180;
  return [Math.sin(p) * Math.cos(t), -Math.sin(t), Math.cos(p) * Math.cos(t)];
}

/** The beam's direction in its object's frame for pan and tilt (degrees), as its model file builds it. */
export function dirOf(pan = 0, tilt = 0) {
  const a = pan / DEG, t = tilt / DEG;
  return [Math.sin(a) * Math.cos(t), -Math.sin(t), Math.cos(a) * Math.cos(t)];
}

/** Pan and tilt (degrees) of a direction (the inverse of dirOf); a zero vector gives null. */
export function panTiltOf(d) {
  const n = Math.hypot(d[0], d[1], d[2]);
  if (!(n > 1e-9)) return null;
  const x = d[0] / n, y = d[1] / n, z = d[2] / n;
  const pan = Math.abs(x) < 1e-9 && Math.abs(z) < 1e-9 ? 0 : Math.atan2(x, z) * DEG;
  return { pan, tilt: Math.asin(clamp(-y, -1, 1)) * DEG };
}

/** A world direction into an object's frame (R row-major; its inverse is its transpose). */
export function toLocalDir(d, R) {
  if (!R) return d.slice();
  return [R[0] * d[0] + R[3] * d[1] + R[6] * d[2], R[1] * d[0] + R[4] * d[1] + R[7] * d[2], R[2] * d[0] + R[5] * d[1] + R[8] * d[2]];
}

/** A direction in an object's frame into the world's. */
export function toWorldDir(d, R) {
  if (!R) return d.slice();
  return [R[0] * d[0] + R[1] * d[1] + R[2] * d[2], R[3] * d[0] + R[4] * d[1] + R[5] * d[2], R[6] * d[0] + R[7] * d[1] + R[8] * d[2]];
}

/** The pan and tilt (degrees, to a tenth, in the model's ranges) that aim the beam from p at point; null when they are the same point. */
export function aimAt(p, point, R = null) {
  const w = [point[0] - p[0], point[1] - p[1], point[2] - p[2]];
  const pt = panTiltOf(toLocalDir(w, R));
  if (!pt) return null;
  return { pan: r1(clamp(pt.pan, P.pan.min, P.pan.max)), tilt: r1(clamp(pt.tilt, P.tilt.min, P.tilt.max)) };
}

/** The cone (degrees across, whole, in the model's range) whose rim passes through point, for a beam from p along dir. */
export function coneAt(p, dir, point) {
  const w = [point[0] - p[0], point[1] - p[1], point[2] - p[2]];
  const nw = Math.hypot(...w), nd = Math.hypot(...dir);
  if (!(nw > 1e-9) || !(nd > 1e-9)) return null;
  const c = (w[0] * dir[0] + w[1] * dir[1] + w[2] * dir[2]) / (nw * nd);
  const half = Math.acos(clamp(c, -1, 1)) * DEG;
  return Math.round(clamp(2 * half, P.cone.min, P.cone.max));
}

/** The icons' scale at dist metres from the camera: they keep about the same size on screen (lightUx.json icons). */
export function iconScale(dist, I = RULES.icons) {
  const d = Number.isFinite(dist) ? Math.max(0, dist) : 0;
  return clamp(d * I.perMetre, I.min, I.max);
}

/**
 * The scene record of a light placed by the 💡 Light button: at hit ({ point, ground }) by the mode
 * (surface: its foot on what was clicked, the bulb `height` above; point: the bulb at the point, its
 * foot pointHeight under it) with the tool's style (the new light's params). h: the world's voxel size.
 */
export function placedLight(hit, style = {}, { mode = RULES.placing.mode, h = 0.1 } = {}) {
  const [x, y, z] = hit.point;
  const params = {};
  for (const [k, s] of Object.entries(P)) params[k] = style[k] ?? s.value;
  const pl = RULES.placing;
  const o = { type: 'light', params, x: r2(x), z: r2(z), rotation: 0, ignite: false, keys: [] };
  if (mode === 'point') {
    params.height = pl.pointHeight;
    const foot = y - pl.pointHeight;
    if (foot > h * 1.5) o.y = r2(foot);
  } else {
    params.height = clamp(+style.height || pl.height, P.height.min, P.height.max);
    if (y > h * 1.5) o.y = r2(y);
  }
  return o;
}

const hex = (c) => (typeof c === 'string' ? c : '#' + (c >>> 0).toString(16).padStart(6, '0'));

/**
 * The studio's lights (render/stage.js STUDIO: the key, the rim; the fill is the sky's hemisphere light,
 * not a light of the model) as light params (library/models/light.json): directional, their colour and strength,
 * their beam towards the subject (STUDIO's dir points from the subject to the light), the key's shadow.
 * Returns [{ id, label, params, dist }]; studioDir(params) gives the stage's dir back.
 */
export function studioLights(STUDIO) {
  const S = RULES.studio;
  const one = (id, label, spec, shadow, dist) => {
    const pt = panTiltOf([-spec.dir[0], -spec.dir[1], -spec.dir[2]]);
    const params = {};
    for (const [k, s] of Object.entries(P)) params[k] = s.value;
    Object.assign(params, { name: label, kind: 'directional', colour: hex(spec.color), intensity: spec.intensity, castShadow: shadow, pan: pt.pan, tilt: pt.tilt });
    return { id, label, params, dist };
  };
  return [one('key', 'Key', STUDIO.key, true, S.keyDistance), one('rim', 'Rim', STUDIO.rim, false, S.rimDistance)];
}

/** The stage's dir (from the subject towards the light, unit) for a studio light's pan and tilt. */
export function studioDir(params) {
  const d = dirOf(params.pan, params.tilt);
  return [-d[0], -d[1], -d[2]];
}
