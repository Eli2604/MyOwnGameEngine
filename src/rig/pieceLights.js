/**
 * Light pieces in a rig (request 2026-12-16): an object can have pieces that are lights (a lamp,
 * a lantern, a headlight, a traffic light's red/amber/green lamps), or a rig can work a light as
 * part of its action. Such a light piece can be:
 *   - moved / turned / scaled by the piece clips (rig/pieceAnim.js: tracks on the piece, e.g. lampSway)
 *   - switched on and off, dimmed or brightened (intensity / power)
 *   - changed in colour (colour), reach (range), beam cone (cone) and aim (pan, tilt)
 *
 *   isLightPiece(piece), lightPiecesOf(pieces), baseLightOf(piece)   which pieces are lights and their rest state
 *   normalizeLight(light)         { kind, colour, intensity, range, cone, pan, tilt, on, when, castShadow }
 *                                 (when: models/lightWhen.js: always, off, night, day, evening,
 *                                 an hour window and/or seasons)
 *   lightIsOn(light, ctx)         is the light on now? ctx: { night, sunUp, hour, time, season }
 *   LIGHT_CLIPS                   switchOn, switchOff, pulse, flicker, redAlert, bluePower, greenReady,
 *                                 warmGlow, colourCycle, beacon, headlightOn, indicator, dim
 *   resolveLightClip(name, pieces)   the clip's tracks pointed at the object's light pieces
 *   sampleLightClip(clip, t, bases)  { pieceName: { on, colour, intensity, range, cone, pan, tilt, power } }
 *   lightFromState(piece, state, at) a light as library/models/light.json build() gives it (p light params)
 *   lightRigDef(objectId, pieces)    rig/rigEvents.js animations and events (press E, signals on/off/alert/…)
 *
 * Pure: no three.js, no DOM, no imports.
 */
import { normalizeWhen, whenIsOn, whenText, composeWhen, SEASONS, WHEN_MODES } from '../models/lightWhen.js';
export { normalizeWhen, whenIsOn, whenText, composeWhen, SEASONS, WHEN_MODES };
export const LIGHT_CHANNELS = ['on', 'colour', 'power', 'intensity', 'range', 'cone', 'pan', 'tilt'];
export const LIGHT_KINDS = ['omni', 'directional'];
export const LIGHT_ALIASES = {
  all: /.*/,
  red: /\bred\b|red/i,
  amber: /\bamber\b|yellow|orange/i,
  green: /\bgreen\b/i,
  headL: /head.*(l\b|left)|left.*head/i,
  headR: /head.*(r\b|right)|right.*head/i,
  tail: /tail.*light|tail\b/i,
  lamp: /lamp|lantern|bulb|torch|beacon|spotlight|light/i,
};
export const LIGHT_PIECE_RE = /light\b|lamp\b|lantern|bulb\b|headlight|taillight|tail light|beacon|spotlight|torch|candle|flame|glow|emitter|signal\b/i;

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const num = (v, d, lo, hi) => (Number.isFinite(+v) ? clamp(+v, lo, hi) : d);
export const isHexColour = (s) => typeof s === 'string' && /^#[0-9a-f]{6}$/i.test(s);
export function normalizeColour(c, d = '#ffffff') {
  if (isHexColour(c)) return c.toLowerCase();
  if (typeof c === 'string' && /^#[0-9a-f]{3}$/i.test(c)) return ('#' + c.slice(1).split('').map((x) => x + x).join('')).toLowerCase();
  return d;
}

/** A light's state made clean, with library/models/light.json defaults. */
export function normalizeLight(l = {}) {
  const src = l && typeof l === 'object' ? l : {};
  // (the schedule: `when` may be a string or object; season/from/to may also sit beside it)
  const w = src.when;
  const wObj = w && typeof w === 'object' ? w : w !== undefined && w !== null ? { mode: w } : {};
  const extra = {
    ...(src.season !== undefined ? { season: src.season } : {}),
    ...(src.seasons !== undefined ? { seasons: src.seasons } : {}),
    ...(src.from !== undefined ? { from: src.from } : {}),
    ...(src.to !== undefined ? { to: src.to } : {}),
  };
  const when = normalizeWhen({ ...wObj, ...extra });
  return {
    kind: src.kind === 'directional' ? 'directional' : 'omni',
    colour: normalizeColour(src.colour ?? src.color, '#ffffff'),
    intensity: num(src.intensity ?? src.strength, 12, 0, 500),
    range: num(src.range ?? src.reach, 12, 0.1, 200),
    cone: num(src.cone, 50, 2, 160),
    pan: num(src.pan, 0, -360, 360),
    tilt: num(src.tilt, 35, -180, 180),
    on: src.on !== undefined ? !!src.on : when !== 'off',
    when,
    castShadow: !!src.castShadow,
  };
}

/** Defaults by the lamp's name: a red lamp starts red, a green one green, a headlight warm white, etc. */
export function lightDefaultsForName(name) {
  const n = String(name ?? '');
  if (/red/i.test(n)) return { colour: '#ff2a1a', intensity: 14, range: 10 };
  if (/amber|yellow|orange/i.test(n)) return { colour: '#ffae00', intensity: 12, range: 10 };
  if (/green/i.test(n)) return { colour: '#2aff6a', intensity: 12, range: 10 };
  if (/blue/i.test(n)) return { colour: '#2a7bff', intensity: 12, range: 10 };
  if (/head/i.test(n)) return { colour: '#fff3d6', intensity: 26, range: 26, kind: 'directional', cone: 46, tilt: 8 };
  if (/beacon|alarm/i.test(n)) return { colour: '#ff3b1f', intensity: 18, range: 20 };
  if (/lamp|lantern|warm|candle|torch/i.test(n)) return { colour: '#ffd39a', intensity: 16, range: 14 };
  return { colour: '#ffffff', intensity: 12, range: 12 };
}

/** Is this piece a light? Tag 'light', a light in its phys, its own light state, or a light-like name. */
export function isLightPiece(piece) {
  const p = piece ?? {};
  const tags = Array.isArray(p.tags) ? p.tags.map((t) => String(t).toLowerCase()) : [];
  if (tags.includes('light') || tags.includes('lamp') || tags.includes('emitter')) return true;
  if (p.light && typeof p.light === 'object') return true;
  if (p.phys && typeof p.phys === 'object' && (String(p.phys.role ?? '').toLowerCase() === 'light' || String(p.phys.role ?? '').toLowerCase() === 'lamp' || String(p.phys.hit ?? '').toLowerCase() === 'emitter')) return true;
  return LIGHT_PIECE_RE.test(String(p.name ?? ''));
}
export function lightPiecesOf(pieces = []) {
  return (Array.isArray(pieces) ? pieces : []).filter(isLightPiece);
}
/** A light piece's rest state (its own light, else values by its name). */
export function baseLightOf(piece = {}) {
  const n = lightDefaultsForName(piece.name);
  const own = piece.light && typeof piece.light === 'object' ? piece.light : {};
  return normalizeLight({ ...n, ...own });
}

function normKey(k) {
  const o = { t: clamp(Number.isFinite(+k?.t) ? +k.t : 0, 0, 1e3) };
  if (k?.on !== undefined) o.on = !!k.on;
  if (k?.colour !== undefined || k?.color !== undefined) o.colour = normalizeColour(k.colour ?? k.color, '#ffffff');
  if (k?.power !== undefined) o.power = num(k.power, 1, 0, 20);
  if (k?.intensity !== undefined) o.intensity = num(k.intensity, 12, 0, 500);
  if (k?.range !== undefined) o.range = num(k.range, 12, 0.1, 200);
  if (k?.cone !== undefined) o.cone = num(k.cone, 50, 2, 160);
  if (k?.pan !== undefined) o.pan = num(k.pan, 0, -360, 360);
  if (k?.tilt !== undefined) o.tilt = num(k.tilt, 35, -180, 180);
  return o;
}

export const LIGHT_CLIPS = {
  switchOn: { name: 'Switch on', label: 'Lamp switches on', length: 0.8, loop: false, tracks: [
    { lights: 'all', keys: [{ t: 0, on: false, power: 0 }, { t: 0.2, on: true, power: 0.25 }, { t: 0.45, on: true, power: 1.1 }, { t: 0.7, on: true, power: 1 }, { t: 1, on: true, power: 1 }] },
  ] },
  switchOff: { name: 'Switch off', label: 'Lamp switches off', length: 0.7, loop: false, tracks: [
    { lights: 'all', keys: [{ t: 0, on: true, power: 1 }, { t: 0.25, on: true, power: 0.35 }, { t: 0.5, on: false, power: 0 }, { t: 1, on: false, power: 0 }] },
  ] },
  pulse: { name: 'Pulse', label: 'Light pulses bright and back', length: 1.6, loop: true, tracks: [
    { lights: 'all', keys: [{ t: 0, power: 1 }, { t: 0.5, power: 1.45 }, { t: 1, power: 1 }] },
  ] },
  flicker: { name: 'Flicker', label: 'Light flickers (failing lamp)', length: 1.2, loop: true, tracks: [
    { lights: 'all', keys: [{ t: 0, power: 1 }, { t: 0.14, power: 0.3 }, { t: 0.24, power: 0.95 }, { t: 0.38, power: 0.12 }, { t: 0.48, power: 0.85 }, { t: 0.7, power: 0.55 }, { t: 0.84, power: 1 }, { t: 1, power: 1 }] },
  ] },
  redAlert: { name: 'Red alert', label: 'Red alarm flashing', length: 1.0, loop: true, tracks: [
    { lights: 'all', keys: [{ t: 0, colour: '#ff2a1a', power: 0.25, on: true }, { t: 0.5, colour: '#ff2a1a', power: 1.6, on: true }, { t: 1, colour: '#ff2a1a', power: 0.25, on: true }] },
  ] },
  bluePower: { name: 'Blue power', label: 'Blue power glow', length: 1.4, loop: true, tracks: [
    { lights: 'all', keys: [{ t: 0, colour: '#2a7bff', power: 0.8 }, { t: 0.5, colour: '#5aa2ff', power: 1.35 }, { t: 1, colour: '#2a7bff', power: 0.8 }] },
  ] },
  greenReady: { name: 'Green ready', label: 'Green ready glow', length: 1.4, loop: true, tracks: [
    { lights: 'all', keys: [{ t: 0, colour: '#2aff6a', power: 0.9 }, { t: 0.5, colour: '#5cff8e', power: 1.25 }, { t: 1, colour: '#2aff6a', power: 0.9 }] },
  ] },
  warmGlow: { name: 'Warm glow', label: 'Warm lamp glow', length: 2.2, loop: true, tracks: [
    { lights: 'all', keys: [{ t: 0, colour: '#ffd39a', power: 1 }, { t: 0.5, colour: '#ffb15a', power: 1.15 }, { t: 1, colour: '#ffd39a', power: 1 }] },
  ] },
  colourCycle: { name: 'Colour cycle', label: 'Colour changes red → green → blue', length: 3.0, loop: true, tracks: [
    { lights: 'all', keys: [{ t: 0, colour: '#ff2a1a', power: 1 }, { t: 0.33, colour: '#2aff6a', power: 1 }, { t: 0.66, colour: '#2a7bff', power: 1 }, { t: 1, colour: '#ff2a1a', power: 1 }] },
  ] },
  beacon: { name: 'Beacon', label: 'Amber beacon flashing', length: 1.2, loop: true, tracks: [
    { lights: 'all', keys: [{ t: 0, colour: '#ffae00', on: false, power: 0 }, { t: 0.3, colour: '#ffae00', on: true, power: 1.6 }, { t: 0.6, on: false, power: 0 }, { t: 1, on: false, power: 0 }] },
  ] },
  headlightOn: { name: 'Headlight on', label: 'Headlights come on', length: 0.6, loop: false, tracks: [
    { lights: 'all', keys: [{ t: 0, on: false, colour: '#fff3d6', power: 0 }, { t: 0.35, on: true, power: 1.3 }, { t: 1, on: true, power: 1.1 }] },
  ] },
  indicator: { name: 'Indicator', label: 'Indicator blinks', length: 0.8, loop: true, tracks: [
    { lights: 'all', keys: [{ t: 0, colour: '#ff8a1f', on: false, power: 0 }, { t: 0.25, on: true, power: 1.5 }, { t: 0.5, on: false, power: 0 }, { t: 1, on: false, power: 0 }] },
  ] },
  dim: { name: 'Dim', label: 'Light dims and comes back', length: 2.2, loop: true, tracks: [
    { lights: 'all', keys: [{ t: 0, power: 1 }, { t: 0.5, power: 0.25 }, { t: 1, power: 1 }] },
  ] },
};

function lightPieceNames(pieces, spec) {
  const lights = lightPiecesOf(pieces);
  const names = lights.map((p) => p.name);
  const s = String(spec ?? 'all');
  if (names.includes(s)) return [s];
  if (s === 'all' || s === '*' || s === 'light') return names;
  const re = LIGHT_ALIASES[s];
  if (re) return names.filter((n) => re.test(n));
  const w = s.toLowerCase();
  return names.filter((n) => n.toLowerCase().includes(w));
}

/** A shared light clip, its tracks pointed at the object's own light pieces. → normalized light clip or null. */
export function resolveLightClip(clipName, pieces = []) {
  const C = LIGHT_CLIPS[clipName];
  if (!C) return null;
  const tracks = [];
  const seen = new Map();
  for (const tr of C.tracks) {
    for (const piece of lightPieceNames(pieces, tr.lights ?? tr.piece ?? 'all')) {
      const keys = (Array.isArray(tr.keys) ? tr.keys : []).map(normKey).sort((a, b) => a.t - b.t);
      if (!keys.length) continue;
      if (seen.has(piece)) seen.get(piece).keys = [...seen.get(piece).keys, ...keys].sort((a, b) => a.t - b.t);
      else {
        const t = { piece, keys };
        seen.set(piece, t);
        tracks.push(t);
      }
    }
  }
  if (!tracks.length) return null;
  return {
    id: String(C.id ?? clipName),
    name: C.name ?? clipName,
    label: C.label ?? C.name ?? clipName,
    length: clamp(Number.isFinite(+C.length) ? +C.length : 1, 0.05, 30),
    loop: !!C.loop,
    tracks,
  };
}

/** A clip for one object's light pieces by kind/name; same as resolveLightClip. */
export function lightClip(clipName, pieces = []) {
  return resolveLightClip(clipName, pieces);
}

const lerp = (a, b, u) => a + (b - a) * u;
const lerpColour = (a, b, u) => {
  const pa = [parseInt(a.slice(1, 3), 16), parseInt(a.slice(3, 5), 16), parseInt(a.slice(5, 7), 16)];
  const pb = [parseInt(b.slice(1, 3), 16), parseInt(b.slice(3, 5), 16), parseInt(b.slice(5, 7), 16)];
  return '#' + pa.map((v, i) => Math.round(lerp(v, pb[i], u)).toString(16).padStart(2, '0')).join('');
};

/**
 * The light state of every light piece at time t (seconds) of a resolved clip. bases: { pieceName:
 * rest light } (default: baseLightOf of the piece, white when not given). → { pieceName: { on,
 * colour, intensity, range, cone, pan, tilt, power } }.
 * Intensity = base.intensity × power (unless a key gives an absolute intensity).
 */
export function sampleLightClip(clip, t = 0, bases = {}, pieces = null) {
  const C = clip ?? {};
  const len = Math.max(0.05, Number(C.length) || 1);
  const u = clamp(t / len, 0, 1);
  const baseFor = (name) => {
    if (bases && bases[name]) return normalizeLight(bases[name]);
    const p = pieces?.find?.((q) => q.name === name);
    return p ? baseLightOf(p) : normalizeLight(lightDefaultsForName(name));
  };
  const out = {};
  for (const tr of C.tracks ?? []) {
    const K = tr.keys ?? [];
    if (!K.length) continue;
    const base = baseFor(tr.piece);
    let a = K[0], b = K[0], w = 0;
    if (u <= K[0].t) a = b = K[0];
    else if (u >= K.at(-1).t) a = b = K.at(-1);
    else for (let i = 1; i < K.length; i++) if (u <= K[i].t) { a = K[i - 1]; b = K[i]; w = b.t === a.t ? 0 : (u - a.t) / (b.t - a.t); break; }
    // (a colour holds from the key that set it until a later key changes it: headlightOn sets its warm white once)
    const held = (k) => { for (let i = K.indexOf(k); i >= 0; i--) if (K[i].colour !== undefined) return K[i].colour; return base.colour; };
    const colA = held(a), colB = b.colour ?? colA;
    const powerA = a.power ?? (a.intensity !== undefined ? a.intensity / Math.max(1e-6, base.intensity) : 1);
    const powerB = b.power ?? (b.intensity !== undefined ? b.intensity / Math.max(1e-6, base.intensity) : 1);
    const power = lerp(powerA, powerB, w);
    const intensityAbs = a.intensity !== undefined || b.intensity !== undefined;
    const intA = a.intensity ?? base.intensity * powerA;
    const intB = b.intensity ?? base.intensity * powerB;
    const intensity = Math.max(0, intensityAbs ? lerp(intA, intB, w) : base.intensity * power);
    const onA = a.on !== undefined ? a.on : powerA > 0.001;
    const onB = b.on !== undefined ? b.on : powerB > 0.001;
    const on = (w < 0.5 ? onA : onB) && intensity > 0.001;
    out[tr.piece] = {
      on,
      colour: lerpColour(colA, colB, w),
      intensity,
      range: lerp(a.range ?? base.range, b.range ?? a.range ?? base.range, w),
      cone: lerp(a.cone ?? base.cone, b.cone ?? a.cone ?? base.cone, w),
      pan: lerp(a.pan ?? base.pan, b.pan ?? a.pan ?? base.pan, w),
      tilt: lerp(a.tilt ?? base.tilt, b.tilt ?? a.tilt ?? base.tilt, w),
      power: on ? power : 0,
    };
  }
  return out;
}

/** Is a light piece (or its state) on now? ctx: { night, sunUp, hour, time, season }. */
export function lightIsOn(light, ctx = {}) {
  return whenIsOn(light?.when ?? light ?? 'always', ctx);
}

/** One light piece's state as library/models/light.json build() makes it (p light params: colour, intensity, when, cone radians, p, dir). */
export function lightFromState(piece, state = {}, at = [0, 0, 0]) {
  const base = baseLightOf(piece);
  const S = { ...base, ...(state ?? {}) };
  const pan = (S.pan * Math.PI) / 180, tilt = (S.tilt * Math.PI) / 180;
  const dir = [Math.sin(pan) * Math.cos(tilt), -Math.sin(tilt), Math.cos(pan) * Math.cos(tilt)];
  return {
    name: String(piece?.name ?? S.name ?? 'Light'),
    kind: S.kind === 'directional' ? 'directional' : 'omni',
    colour: normalizeColour(S.colour, base.colour),
    intensity: Math.max(0, Math.min(500, +S.intensity || 0)),
    range: Math.max(0.1, Math.min(200, +S.range || base.range)),
    cone: (Math.max(2, Math.min(160, +S.cone || 50)) / 2) * Math.PI / 180,
    when: S.on === false ? 'off' : base.when === 'off' && S.on === true && state?.when === undefined ? 'always' : normalizeWhen(S.when ?? 'always'),
    castShadow: !!S.castShadow,
    p: [at[0] ?? 0, at[1] ?? 0, at[2] ?? 0],
    dir,
  };
}

/** Rig events for an object's light pieces: animations and events (press E toggles, signals on/off/alert/colour/…). */
export function lightRigDef(objectId, pieces = []) {
  const lights = lightPiecesOf(pieces);
  const target = lights[0]?.name ?? 'Light';
  const clips = [['on', 'switchOn'], ['off', 'switchOff'], ['pulse', 'pulse'], ['flicker', 'flicker'], ['alert', 'redAlert'], ['colour', 'colourCycle'], ['headlight', 'headlightOn']];
  const animations = [];
  const events = [];
  for (const [key, clipName] of clips) {
    const C = resolveLightClip(clipName, pieces);
    if (!C) continue;
    const aid = `anim-light-${key}`;
    animations.push({ id: aid, name: `Light: ${C.label}`, target, clip: clipName, length: C.length, loop: C.loop, speed: 1 });
    const ev = key === 'on'
      ? { id: `event-light-${key}`, name: 'Light on (E / signal on)', trigger: 'press', when: { key: 'E', agent: 'user' }, action: { animation: aid, object: objectId } }
      : { id: `event-light-${key}`, name: `Light: ${key}`, trigger: 'signal', when: { signal: key === 'colour' ? 'colour' : key }, action: { animation: aid, object: objectId } };
    events.push(ev);
  }
  return { id: objectId, label: `${objectId} lights`, object: objectId, animations, events };
}

/** A short read-out of a light state: "on #ffd39a ×1.20 (19.2) 14 m". */
export function lightStateText(st) {
  if (!st) return '';
  return `${st.on ? 'on' : 'off'} ${st.colour} ×${(+st.power).toFixed(2)} (${(+st.intensity).toFixed(1)}) ${(+st.range).toFixed(1)} m`;
}
