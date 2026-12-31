/**
 * Keyframes of a scene light (library/models/light.json): the light's strength, colour, reach, cone and
 * aim change over time. Keys live on the object node (`keys`, as a camera's are), each
 * { t, ease?, intensity, colour, range, cone, pan, tilt }. Pure: no three.js.
 */
import { setKey, sortKeys, sampleNumber, keysDuration } from '../cinema/keyframes.js';

export const LIGHT_KEY_FIELDS = ['intensity', 'range', 'cone', 'pan', 'tilt'];
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

/** A light's keys, sorted. */
export const lightKeys = (node) => sortKeys(node?.keys ?? []);

/** The values a key starts from: the light's parameters now (or its first key). */
export function lightSnapshot(node) {
  const p = node?.params ?? {};
  const n = (k, d) => (Number.isFinite(+p[k]) ? +p[k] : d);
  return {
    intensity: n('intensity', 12),
    colour: p.colour ?? '#ffffff',
    range: n('range', 18),
    cone: n('cone', 50),
    pan: n('pan', 0),
    tilt: n('tilt', 35),
  };
}

/** Add (or replace) a key at t: { t, ease, ...snapshot, ...patch }. → new sorted keys. */
export function addLightKey(node, t, patch = {}) {
  const tt = Math.max(0, Number.isFinite(+t) ? +t : 0);
  const key = { t: tt, ease: patch.ease ?? 'easeInOut', ...lightSnapshot(node) };
  for (const k of [...LIGHT_KEY_FIELDS, 'colour']) if (patch[k] !== undefined) key[k] = patch[k];
  if (typeof patch.intensity === 'number') key.intensity = clamp(patch.intensity, 0, 200);
  if (typeof patch.range === 'number') key.range = clamp(patch.range, 1, 200);
  if (typeof patch.cone === 'number') key.cone = clamp(patch.cone, 2, 160);
  if (typeof patch.pan === 'number') key.pan = clamp(patch.pan, -180, 180);
  if (typeof patch.tilt === 'number') key.tilt = clamp(patch.tilt, -90, 90);
  if (typeof key.colour !== 'string' || !/^#[0-9a-f]{6}$/i.test(key.colour)) key.colour = '#ffffff';
  return setKey(node?.keys ?? [], key);
}

/** Remove the key at t (within 0.05 s). → new keys. */
export function removeLightKey(node, t) {
  return sortKeys(node?.keys ?? []).filter((k) => Math.abs(k.t - t) > 0.05);
}

/** A light's key length (s): its last key's time (0 with none). */
export const lightDuration = (node) => keysDuration(node?.keys ?? []);

const hexRgb = (c) => {
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(String(c ?? '').trim());
  return m ? [parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16)] : [255, 255, 255];
};
const rgbHex = (v) => `#${v.map((n) => Math.round(clamp(n, 0, 255)).toString(16).padStart(2, '0')).join('')}`;

/** The colour track at t: between the keys before and after t (hex). */
export function sampleLightColour(keys, t) {
  const ks = sortKeys(keys ?? []).filter((k) => /^#[0-9a-f]{6}$/i.test(k.colour ?? ''));
  if (!ks.length) return undefined;
  if (ks.length === 1 || t <= ks[0].t) return ks[0].colour;
  const last = ks.length - 1;
  if (t >= ks[last].t) return ks[last].colour;
  let i = 0;
  while (i < last - 1 && t >= ks[i + 1].t) i++;
  const span = ks[i + 1].t - ks[i].t;
  const u = span > 0 ? clamp((t - ks[i].t) / span, 0, 1) : 1;
  const a = hexRgb(ks[i].colour), b = hexRgb(ks[i + 1].colour);
  return rgbHex(a.map((v, n) => v + (b[n] - v) * u));
}

/**
 * The light at t: { intensity, range, cone, pan, tilt, colour } — each undefined where no key
 * has it (the light's own value is used then).
 */
export function sampleLight(node, t) {
  const ks = lightKeys(node);
  if (!ks.length) return {};
  const out = {};
  for (const f of LIGHT_KEY_FIELDS) {
    const v = sampleNumber(ks, f, t);
    if (v !== undefined) out[f] = v;
  }
  const c = sampleLightColour(ks, t);
  if (c !== undefined) out.colour = c;
  return out;
}

/** What a key says, in a line (for lists): "0.5 s: strength 30, #ffcc88, reach 20 m". */
export function keyLine(k) {
  const parts = [];
  if (k.intensity !== undefined) parts.push(`strength ${Math.round(k.intensity * 10) / 10}`);
  if (k.colour) parts.push(k.colour);
  if (k.range !== undefined) parts.push(`reach ${k.range} m`);
  if (k.cone !== undefined) parts.push(`cone ${k.cone}°`);
  if (k.pan !== undefined || k.tilt !== undefined) parts.push(`aim ${k.pan ?? 0}° / ${k.tilt ?? 0}° down`);
  return `${+k.t.toFixed(2)} s: ${parts.join(', ')}`;
}
