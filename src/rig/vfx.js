/**
 * Rig VFX: particle effect presets and their shaders (request 2026-12-15). Each effect is a
 * definition { id, name, preset, params, keys }:
 *
 *   params  rate (particles), life (s), speed (m/s), gravity (m/s²), spread (m), turbulence,
 *           size (m), sizeEnd (×), opacity, colour (#rrggbb), colour2 (#rrggbb), blend
 *           ('additive' or 'normal')
 *   keys    values over time: [{ t, ease, ...any params }] — the animation pane keys them; at a
 *           time t the effect samples between keys (sampleVfx), and vfxShader builds the
 *           particle shader's source with the sampled values. A key's trail: { on, width, glow,
           opacity, colour, colour2 } keys the light trail (FEAT-365).
 *   attach  { bone, prop, offset }: on the Rig's stage fixed to a bone of the figure or a held prop's
 *           tip (none: only in the pane's preview); rig/vfxTrail.js, drawn by rig/vfxStage.js
 *   trail   its light trail { on, life, width, glow, opacity, fadePow, colour, colour2, fade, dark }
 *           (rig/vfxTrail.js); the lightpaint preset starts with one kept until cleared
 *   world   { all } | { names: [...] } (WP-LIGHTPAINT2): with an attach, also on the men in Play and in a
 *           film's world scene (rig/vfxWorld.js); none: the Rig's stage only
 *
 * The Rig's VFX pane (rig/vfxPanel.js) previews the shader in a canvas and keys it; the assistant
 * tools listVfx / setVfx / keyVfx edit the same library (saved in the browser with
 * loadVfxLibrary / saveVfxLibrary). Pure: no three.js in this module.
 */
import { sortKeys } from '../cinema/keyframes.js';
import { LIGHT_PAINT, normalizeAttach, normalizeTrail, normalizeTrailKey, normalizeWorld, sampleTrail, lightPaintPreset } from './vfxTrail.js';

export const VFX_STORAGE_KEY = 'ownvfx.v1';
export const VFX_BLENDS = ['additive', 'normal'];
export const VFX_PARAM_SPEC = {
  rate: { value: 90, min: 1, max: 600, step: 1, label: 'Rate (particles)' },
  life: { value: 1.2, min: 0.05, max: 12, step: 0.05, label: 'Life (s)' },
  speed: { value: 1.6, min: 0, max: 30, step: 0.05, label: 'Speed (m/s)' },
  gravity: { value: -0.4, min: -30, max: 30, step: 0.05, label: 'Gravity (m/s²)' },
  spread: { value: 0.3, min: 0, max: 8, step: 0.02, label: 'Spread (m)' },
  turbulence: { value: 0.3, min: 0, max: 5, step: 0.05, label: 'Turbulence' },
  size: { value: 0.25, min: 0.01, max: 5, step: 0.01, label: 'Size (m)' },
  sizeEnd: { value: 0.2, min: 0, max: 5, step: 0.05, label: 'Size at its end (×)' },
  opacity: { value: 0.85, min: 0, max: 1, step: 0.01, label: 'Opacity' },
  colour: { value: '#ffb347', label: 'Colour' },
  colour2: { value: '#ff3b1f', label: 'Colour at its end' },
  blend: { value: 'additive', options: VFX_BLENDS, label: 'Blend' },
};
export const VFX_NUMERIC = ['rate', 'life', 'speed', 'gravity', 'spread', 'turbulence', 'size', 'sizeEnd', 'opacity'];
export const VFX_COLOURS = ['colour', 'colour2'];
export const VFX_PARAM_KEYS = Object.keys(VFX_PARAM_SPEC);

/** The presets: what each is and with which values it starts. */
export const VFX_PRESETS = {
  fire: { label: '🔥 Fire', params: { rate: 140, life: 0.9, speed: 2.1, gravity: 1.1, spread: 0.25, turbulence: 0.9, size: 0.32, sizeEnd: 0.15, opacity: 0.9, colour: '#ffe08a', colour2: '#ff3b1f', blend: 'additive' } },
  smoke: { label: '💨 Smoke', params: { rate: 70, life: 2.8, speed: 1.0, gravity: 0.45, spread: 0.35, turbulence: 0.7, size: 0.5, sizeEnd: 2.2, opacity: 0.45, colour: '#9aa0a6', colour2: '#3a3d42', blend: 'normal' } },
  sparks: { label: '✨ Sparks', params: { rate: 110, life: 0.7, speed: 4.2, gravity: -9.8, spread: 0.6, turbulence: 0.4, size: 0.07, sizeEnd: 0.4, opacity: 1, colour: '#fff3b0', colour2: '#ff8a1f', blend: 'additive' } },
  magic: { label: '🔮 Magic', params: { rate: 160, life: 1.6, speed: 1.4, gravity: 0.9, spread: 0.7, turbulence: 1.6, size: 0.16, sizeEnd: 0.3, opacity: 0.95, colour: '#b99cff', colour2: '#35e6ff', blend: 'additive' } },
  rain: { label: '🌧 Rain', params: { rate: 420, life: 0.8, speed: 9, gravity: -12, spread: 2.4, turbulence: 0.1, size: 0.05, sizeEnd: 0.8, opacity: 0.6, colour: '#bfe9ff', colour2: '#7fb6d9', blend: 'additive' } },
  snow: { label: '❄ Snow', params: { rate: 260, life: 4.5, speed: 0.6, gravity: -0.8, spread: 2.6, turbulence: 0.8, size: 0.09, sizeEnd: 0.9, opacity: 0.85, colour: '#ffffff', colour2: '#d8ecff', blend: 'normal' } },
  dust: { label: '🌫 Dust', params: { rate: 60, life: 3.2, speed: 0.5, gravity: -0.05, spread: 1.3, turbulence: 0.5, size: 0.35, sizeEnd: 1.8, opacity: 0.3, colour: '#d9c8a8', colour2: '#8c7a5b', blend: 'normal' } },
  heal: { label: '💚 Heal', params: { rate: 80, life: 1.1, speed: 1.1, gravity: 2.2, spread: 0.35, turbulence: 0.5, size: 0.12, sizeEnd: 0.2, opacity: 0.9, colour: '#c8ffd8', colour2: '#3dff8a', blend: 'additive' } },
  explosion: { label: '💥 Explosion', params: { rate: 320, life: 1.3, speed: 7.5, gravity: -3.5, spread: 0.9, turbulence: 0.8, size: 0.3, sizeEnd: 1.4, opacity: 0.95, colour: '#fff6c8', colour2: '#ff4a12', blend: 'additive' } },
  // (FEAT-365: a light to paint with, fixed to his hand, its trail kept as a long exposure: src/files/rules/lightPaint.json)
  lightpaint: { label: LIGHT_PAINT.preset.label, params: LIGHT_PAINT.preset.params },
  portal: { label: '🌀 Portal', params: { rate: 220, life: 2, speed: 0.9, gravity: 0, spread: 1.1, turbulence: 2.4, size: 0.1, sizeEnd: 0.5, opacity: 0.9, colour: '#6ff2ff', colour2: '#8b5dff', blend: 'additive' } },
};

const str = (v, d = '') => String(v ?? d).trim().slice(0, 80);
const num = (v, d, lo, hi) => (Number.isFinite(+v) ? Math.max(lo, Math.min(hi, +v)) : d);
const hex = (v, d) => (/^#[0-9a-f]{6}$/i.test(String(v ?? '').trim()) ? String(v).trim().toLowerCase() : d);
export const vfxId = (name, k = 0) => `${str(name, 'effect').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 28) || 'effect'}-${k}`;

/** A parameter value kept in its range. */
export function cleanVfxParam(k, v) {
  const s = VFX_PARAM_SPEC[k];
  if (!s) return undefined;
  if (s.options) return s.options.includes(v) ? v : s.value;
  if (VFX_COLOURS.includes(k)) return hex(v, s.value);
  return num(v, s.value, s.min, s.max);
}

/** The parameters of a preset, cleaned. */
export function presetParams(preset) {
  const P = VFX_PRESETS[preset] ? VFX_PRESETS[preset].params : VFX_PRESETS.fire.params;
  return Object.fromEntries(VFX_PARAM_KEYS.map((k) => [k, cleanVfxParam(k, P[k])]));
}

/** One effect kept clean. */
export function normalizeVfx(d = {}, k = 0) {
  const preset = VFX_PRESETS[d.preset] ? d.preset : 'fire';
  const name = str(d.name, `Effect ${k + 1}`).slice(0, 60) || `Effect ${k + 1}`;
  const base = presetParams(preset);
  const params = { ...base };
  for (const key of VFX_PARAM_KEYS) if (d.params?.[key] !== undefined) params[key] = cleanVfxParam(key, d.params[key]);
  const keys = sortKeys(Array.isArray(d.keys) ? d.keys : [])
    .map((q) => {
      const out = { t: num(q.t, 0, 0, 600) };
      if (q.ease) out.ease = str(q.ease, 'easeInOut');
      for (const key of VFX_PARAM_KEYS) {
        const v = q[key] ?? (key === 'intensity' ? undefined : undefined);
        if (v !== undefined && v !== null) out[key] = cleanVfxParam(key, v);
      }
      const tr = normalizeTrailKey(q.trail);
      if (tr) out.trail = tr;
      return out;
    })
    .filter((q) => Object.keys(q).length > 1);
  const out = { id: str(d.id) || vfxId(name, k), name, preset, params, keys };
  // (FEAT-365: fixed to a bone or a held prop's tip, and its light trail: rig/vfxTrail.js)
  const attach = normalizeAttach(d.attach);
  if (attach) out.attach = attach;
  const trail = normalizeTrail(d.trail);
  if (trail) out.trail = trail;
  // (WP-LIGHTPAINT2: also on the men in Play and in a film's world scene: everyone, or those named; rig/vfxWorld.js)
  const world = out.attach ? normalizeWorld(d.world) : null;
  if (world) out.world = world;
  return out;
}

/** A new effect from a preset. */
export function createVfx(preset = 'fire', name) {
  const p = VFX_PRESETS[preset] ? preset : 'fire';
  // (the light-painting preset: on his right hand, its trail kept until cleared, the stage dark)
  const lp = p === 'lightpaint' ? lightPaintPreset() : null;
  return normalizeVfx({ name: name ?? VFX_PRESETS[p].label.replace(/^\S+\s*/, ''), preset: p, params: presetParams(p), keys: [], attach: lp?.attach, trail: lp?.trail });
}

/** Effect value at t: params overlaid with the sampled keys (numeric: ease in/out, colours: mix). */
export function sampleVfx(def, t = 0) {
  const out = { ...(def.params ?? presetParams(def.preset)) };
  const ks = sortKeys(def.keys ?? []);
  if (!ks.length) return out;
  const get = (k) => ks.filter((q) => q[k] !== undefined && q[k] !== null);
  for (const k of VFX_NUMERIC) {
    const list = get(k);
    if (!list.length) continue;
    if (list.length === 1 || t <= list[0].t) { out[k] = list[0][k]; continue; }
    const last = list.length - 1;
    if (t >= list[last].t) { out[k] = list[last][k]; continue; }
    let i = 0;
    while (i < last - 1 && t >= list[i + 1].t) i++;
    const span = list[i + 1].t - list[i].t;
    const u = span > 0 ? ease(list[i].ease ?? 'easeInOut', (t - list[i].t) / span) : 1;
    out[k] = list[i][k] + (list[i + 1][k] - list[i][k]) * u;
  }
  for (const k of VFX_COLOURS) {
    const list = get(k);
    if (!list.length) continue;
    if (list.length === 1 || t <= list[0].t) { out[k] = list[0][k]; continue; }
    const last = list.length - 1;
    if (t >= list[last].t) { out[k] = list[last][k]; continue; }
    let i = 0;
    while (i < last - 1 && t >= list[i + 1].t) i++;
    const span = list[i + 1].t - list[i].t;
    const u = span > 0 ? ease(list[i].ease ?? 'easeInOut', (t - list[i].t) / span) : 1;
    out[k] = mixHex(list[i][k], list[i + 1][k], u);
  }
  const bl = get('blend');
  if (bl.length) out.blend = (bl.length === 1 || t <= bl[0].t ? bl[0] : t >= bl[bl.length - 1].t ? bl[bl.length - 1] : bl.filter((q) => q.t <= t).at(-1)).blend;
  return out;
}

function ease(name, u) {
  u = Math.max(0, Math.min(1, u));
  if (name === 'linear') return u;
  if (name === 'easeIn') return u * u;
  if (name === 'easeOut') return 1 - (1 - u) * (1 - u);
  return u * u * (3 - 2 * u);
}
const rgbOf = (h) => { const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(h ?? '') ?? [0, 255, 255, 255]; return [parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16)]; };
function mixHex(a, b, u) {
  const A = rgbOf(a), B = rgbOf(b);
  return `#${A.map((v, i) => Math.max(0, Math.min(255, Math.round(v + (B[i] - v) * u))).toString(16).padStart(2, '0')).join('')}`;
}

/** Add or replace a key at t (within 0.05 s). Keys start from the sampled values if no patch. → new sorted keys. */
export function addVfxKey(def, t, patch = {}) {
  const tt = Math.max(0, Number.isFinite(+t) ? +t : 0);
  const key = { t: tt, ease: patch.ease ?? 'easeInOut', ...sampleVfx(def, tt) };
  for (const k of VFX_PARAM_KEYS) if (patch[k] !== undefined) key[k] = cleanVfxParam(k, patch[k]);
  // (the trail keyed: what the patch gives of it over its value now; on keyed only when given)
  if (def.trail || patch.trail) {
    const now = sampleTrail({ ...def, trail: def.trail ?? patch.trail }, tt);
    const tr = normalizeTrailKey({ width: now.width, glow: now.glow, opacity: now.opacity, colour: now.colour, colour2: now.colour2, ...(patch.trail ?? {}) });
    if (tr) key.trail = tr;
  }
  const out = (def.keys ?? []).filter((q) => Math.abs(q.t - tt) > 0.05);
  out.push(key);
  return sortKeys(out);
}

/** Remove the key at t (within 0.05 s). */
export const removeVfxKey = (def, t) => sortKeys(def.keys ?? []).filter((q) => Math.abs(q.t - t) > 0.05);

/** The shader source and uniforms for values p (from sampleVfx). */
export function vfxShader(p) {
  const P = Object.fromEntries(VFX_PARAM_KEYS.map((k) => [k, cleanVfxParam(k, p[k] ?? VFX_PARAM_SPEC[k].value)]));
  const vertexShader = `
uniform float uTime;
uniform float uLife;
uniform float uSpeed;
uniform float uGravity;
uniform float uSpread;
uniform float uTurbulence;
uniform float uSize;
uniform float uSizeEnd;
attribute vec3 aSeed;
varying float vT;
varying float vSeed;
void main() {
  float life = max(0.05, uLife);
  float t = fract(uTime / life + aSeed.x);
  vT = t;
  vSeed = aSeed.y;
  vec3 dir = normalize(aSeed * 2.0 - 1.0 + vec3(0.0001));
  vec3 start = dir * uSpread * aSeed.z;
  float tt = t * life;
  vec3 vel = dir * uSpeed * (0.35 + 0.65 * aSeed.y);
  vec3 pos = start + vel * tt;
  pos.y += 0.5 * uGravity * tt * tt;
  pos.x += sin(uTime * 2.3 + aSeed.z * 31.0 + tt * 3.0) * uTurbulence * 0.25 * t;
  pos.z += cos(uTime * 1.9 + aSeed.y * 27.0 + tt * 2.5) * uTurbulence * 0.25 * t;
  vec4 mv = modelViewMatrix * vec4(pos, 1.0);
  gl_Position = projectionMatrix * mv;
  float sz = uSize * mix(1.0, uSizeEnd, t);
  gl_PointSize = max(1.0, sz * (420.0 / max(0.1, -mv.z)));
}
`;
  const fragmentShader = `
uniform vec3 uColour;
uniform vec3 uColour2;
uniform float uOpacity;
varying float vT;
varying float vSeed;
void main() {
  vec2 c = gl_PointCoord - 0.5;
  float d = length(c);
  if (d > 0.5) discard;
  float soft = smoothstep(0.5, 0.05, d);
  float born = smoothstep(0.0, 0.08, vT);
  float fade = (1.0 - smoothstep(0.55, 1.0, vT)) * born;
  vec3 col = mix(uColour, uColour2, clamp(vT * (0.6 + 0.4 * vSeed), 0.0, 1.0));
  gl_FragColor = vec4(col, soft * fade * uOpacity);
}
`;
  return {
    vertexShader,
    fragmentShader,
    blend: P.blend,
    uniforms: {
      uTime: { value: 0 },
      uLife: { value: P.life },
      uSpeed: { value: P.speed },
      uGravity: { value: P.gravity },
      uSpread: { value: P.spread },
      uTurbulence: { value: P.turbulence },
      uSize: { value: P.size },
      uSizeEnd: { value: P.sizeEnd },
      uOpacity: { value: P.opacity },
      uColour: { value: rgbOf(P.colour) },
      uColour2: { value: rgbOf(P.colour2) },
    },
    params: P,
  };
}

/** The library stored in the browser: { items: { id: effect } }. */
export function loadVfxLibrary(storage = globalThis.localStorage) {
  try {
    const raw = JSON.parse(storage?.getItem(VFX_STORAGE_KEY) ?? '{}') ?? {};
    const src = raw.items && typeof raw.items === 'object' ? raw.items : {};
    const items = {};
    Object.entries(src).forEach(([id, d], k) => {
      const n = normalizeVfx({ ...d, id }, k);
      items[n.id] = n;
    });
    return { items };
  } catch {
    return { items: {} };
  }
}
export function saveVfxLibrary(lib, storage = globalThis.localStorage) {
  try {
    storage?.setItem(VFX_STORAGE_KEY, JSON.stringify({ items: lib?.items ?? {} }));
  } catch {
    /* (no storage: kept in memory only) */
  }
  return lib;
}

/** The library's effects with at least one default (the presets, as items). */
export function ensureVfxLibrary(storage = globalThis.localStorage) {
  const lib = loadVfxLibrary(storage);
  if (!Object.keys(lib.items).length) {
    for (const [pr, P] of Object.entries(VFX_PRESETS)) {
      const d = createVfx(pr, P.label.replace(/^\S+\s*/, ''));
      d.id = pr;
      // (the seeded ones are not on the stage until fixed to him in the pane)
      delete d.attach;
      lib.items[d.id] = d;
    }
    saveVfxLibrary(lib, storage);
  }
  return lib;
}


