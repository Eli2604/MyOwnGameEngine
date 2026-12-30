/**
 * The game's settings (PLAN3 Q): graphics, sound, controls. Pure data and rules (tested in Node);
 * kept per browser (localStorage); applied by the game overlay (ui/gameMenu.js) and the input
 * layer (ui/input.js).
 *
 * Controls: every action has up to two keys (or mouse buttons: 'Mouse0' left, 'Mouse2' right) and
 * a gamepad button (the standard mapping's index) or stick direction ('LX-', 'LY+', …). An action's
 * first default key is its *canonical* code: the code the game itself listens for, so a rebound
 * key is translated into it (ui/input.js) and nothing else needs to know.
 */
import { LOOK_NAMES } from '../cinema/filmLook.js';
import { normalizeVoice } from '../audio/voice.js';
import { SWITCH_RULES } from '../render/gpuChoice.js';
import { TONE_CURVES } from '../render/toneCurve.js';

/** [id, label, default keys, default gamepad (button index or stick direction), group] */
const A = [
  ['forward', 'Walk forward', ['KeyW', 'ArrowUp'], 'LY-', 'Move'],
  ['back', 'Walk back', ['KeyS', 'ArrowDown'], 'LY+', 'Move'],
  ['left', 'Step left', ['KeyA', 'ArrowLeft'], 'LX-', 'Move'],
  ['right', 'Step right', ['KeyD', 'ArrowRight'], 'LX+', 'Move'],
  ['hurry', 'Hurry (run)', ['ShiftLeft', 'ShiftRight'], 10, 'Move'],
  ['crawl', 'Crouch / crawl', ['KeyC', 'ControlLeft'], 1, 'Move'],
  ['jump', 'Vault, climb, jump (running: wall run, tic-tac, cat leap, wall flip)', ['Space'], 0, 'Move'],
  ['leanLeft', 'Lean left', ['KeyZ'], 4, 'Move'],
  ['leanRight', 'Lean right', ['KeyX'], 5, 'Move'],
  ['use', 'Use what is in your hands (fire, spray, cut)', ['Mouse0'], 7, 'Act'],
  ['aim', 'Aim (rifle up to the eye, draw the bow)', ['Mouse2'], 6, 'Act'],
  ['interact', 'Get in, sit, pick up', ['KeyE'], 2, 'Act'],
  ['reload', 'Reload', ['KeyR'], null, 'Act'],
  ['rifle', 'To the rifle and back', ['KeyQ'], 3, 'Act'],
  ['punch', 'Punch (Shift: disarm; Alt: the palm, chain punches; as his move comes: counter)', ['KeyG'], null, 'Act'],
  ['kick', 'Kick (Shift: push kick; Alt: a kick of the arts, Alt+Shift: a tricking kick; a man down: stomp)', ['KeyV'], null, 'Act'],
  ['throw', 'Throw (Shift: tackle; Alt: sweep, or a cartwheel; a man down: pin, turn over)', ['KeyB'], null, 'Act'],
  ['tool1', 'Hose', ['Digit1'], null, 'Tools'],
  ['tool2', 'Fire torch', ['Digit2'], null, 'Tools'],
  ['tool3', 'Grenade (again: the next kind)', ['Digit3'], 12, 'Tools'],
  ['tool4', 'Extinguisher', ['Digit4'], null, 'Tools'],
  ['tool5', 'Hose reel', ['Digit5'], null, 'Tools'],
  ['tool6', 'Bow', ['Digit6'], null, 'Tools'],
  ['tool7', 'Rifle', ['Digit7'], null, 'Tools'],
  ['tool8', 'Bare hands', ['Digit8'], 13, 'Tools'],
  ['tool9', 'Laser cutter', ['Digit9'], null, 'Tools'],
  ['tool0', 'Spear (again: machete)', ['Digit0'], 14, 'Tools'],
  // (your sidearm, where your kit has one: player/playerHud.js, src/files/rules/playerHud.json)
  ['toolSidearm', 'Sidearm (a pistol, a compact carbine)', ['Minus'], null, 'Tools'],
  ['mask', 'Mask off / on', ['KeyM'], null, 'Gear'],
  ['thermal', 'Thermal camera', ['KeyT'], null, 'Gear'],
  ['lamp', 'Helmet lamp', ['KeyL'], 15, 'Gear'],
  ['flashlight', 'Flashlight', ['KeyN'], null, 'Gear'],
  ['focus', 'Hyper-focus (time slows; with the skill)', ['KeyP'], 11, 'Act'],
  // (the scope's breath is Shift held while aiming; its zoom the wheel; the launcher: the rifle's key again)
  ['bulletCam', 'Bullet cam: follow your next round (Shift: the snipers’ shots)', ['F7'], null, 'Act'],
  ['followCam', 'Follow what is in the air (a grenade, a rocket, an arrow, a drone)', ['F8'], null, 'Act'],
  ['view', 'First / third person', ['KeyH', 'F6'], null, 'Game'],
  ['menu', 'Game menu', ['Escape'], 9, 'Game'],
  // F1: the help (ui/helpOverlay.js, help.html), here and in the editor and the showcase; the scene's information moved to F2 (PLAN3 DN)
  ['help', 'Help', ['F1'], null, 'Game'],
  ['info', 'Scene information', ['F2'], 8, 'Game'],
  ['quickSave', 'Quick save', ['F5'], null, 'Game'],
  ['quickLoad', 'Quick load', ['F9'], null, 'Game'],
  ['profiler', 'Profiler on / off', ['F3'], null, 'Game'],
];
export const ACTIONS = A.map(([id, label, keys, pad, group]) => ({ id, label, keys, pad, group }));
const BY_ID = new Map(ACTIONS.map((a) => [a.id, a]));
/** The code the game listens for, per action. */
export const canonical = (id) => BY_ID.get(id)?.keys[0] ?? null;

export const QUALITY = ['auto', 'ultra', 'high', 'medium', 'low', 'lowest'];
/** The voxel world drawn as smooth, textured surfaces (render/worldSurface.js) or as its cubes (render/voxels.js). */
export const WORLD_SURFACES = ['smooth', 'cubes'];
/** Water reflections (render/waterMirror.js): the sky's colour only and nothing seen through, the bed seen bent through it, and the scene mirrored too. */
export const WATER_REFLECTIONS = ['off', 'sky', 'planar'];
/** Motion matching and foot locking (operator/motionMatch.js, FEAT-340): the tier's (auto), on, off. */
export const MOTION_MATCHING = ['auto', 'on', 'off'];
/** Feet on uneven ground and hands on what they touch (operator/groundIK.js, operator/handReach.js, rig/beastGround.js; AAA-23): the tier's (auto), on, off. */
export const BODY_IK = ['auto', 'on', 'off'];
/** The tone curve (render/toneCurve.js, FEAT-371): auto (the rules' default, ACES) or a curve by name. */
export const TONES = ['auto', ...TONE_CURVES];
/**
 * The renderer (render/gpuPath.js, FEAT-332; WP-GPUSWITCH): Auto (WebGPU where the adapter passes gpuSwitch.json auto,
 * else WebGL2), WebGPU (WebGL2 where the browser has none) or WebGL2; taken at the next load, ?gpu= over it for one visit.
 * Its default: gpuSwitch.json play.default.
 */
export const RENDERERS = SWITCH_RULES.choices;
export const RENDERER_DEFAULT = SWITCH_RULES.play.default;

/** Colour palettes (style.css body.palette-*; render/colors.js): normal, safe for red–green and for blue–yellow colour blindness. */
export const PALETTES = ['normal', 'deutan', 'tritan'];
/** First or third person (player/view/viewMode.js). */
export const VIEWS = ['first', 'third'];
export const LANGUAGES = ['en', 'nl'];
/** The language to start in: the browser's, if the game has it. */
const browserLang = () => {
  const l = (typeof navigator !== 'undefined' && navigator.language) || 'en';
  return LANGUAGES.includes(l.slice(0, 2)) ? l.slice(0, 2) : 'en';
};

export function defaults() {
  return {
    v: 1,
    // look, flare, motionBlur, dof: Play's view option, a film look and the lens over your view (cinema/filmLook.js; PLAN3 EL)
    graphics: { quality: 'auto', worldSurface: 'smooth', renderScale: 1, shadows: true, detail: 1, grass: 1, fov: 72, viewDistance: 1000, waterReflections: 'planar', tone: 'auto', volumetricFog: true, renderer: RENDERER_DEFAULT, look: '', flare: false, motionBlur: false, dof: false, motionMatching: 'auto', bodyIK: 'auto' },
    sound: { master: 0.8, effects: 1, ambience: 1 },
    // the view you play in: your eyes (your arms and weapon drawn) or over the shoulder (your whole figure): player/view/viewMode.js
    game: { view: 'first' },
    // your own character's voice (audio/voice.js: only what was set; the Rig's Agent tab, 🎮 Make it my voice): null, a man's of your own
    voice: null,
    access: { lang: browserLang(), subtitles: true, subSize: 1, palette: 'normal', uiScale: 1, reduceMotion: false },
    controls: {
      sensitivity: 1,
      invertY: false,
      padLook: 1,
      padDrive: true,
      deadzone: 0.15,
      keys: Object.fromEntries(ACTIONS.map((a) => [a.id, a.keys.slice(0, 2)])),
      pad: Object.fromEntries(ACTIONS.map((a) => [a.id, a.pad])),
    },
  };
}

const KEY = 'fireSim.settings';
const clamp = (v, a, b, d) => (Number.isFinite(+v) ? Math.min(b, Math.max(a, +v)) : d);

/** Settings read back (storage: localStorage or a stand-in), mended against the defaults. */
export function load(storage = globalThis.localStorage) {
  const D = defaults();
  let s = null;
  try {
    s = JSON.parse(storage?.getItem(KEY) ?? 'null');
  } catch {
    s = null;
  }
  if (!s || typeof s !== 'object') return D;
  const g = s.graphics ?? {}, so = s.sound ?? {}, c = s.controls ?? {}, ac = s.access ?? {};
  return {
    v: 1,
    graphics: {
      quality: QUALITY.includes(g.quality) ? g.quality : D.graphics.quality,
      worldSurface: WORLD_SURFACES.includes(g.worldSurface) ? g.worldSurface : D.graphics.worldSurface,
      renderScale: clamp(g.renderScale, 0.35, 2, 1),
      shadows: g.shadows !== false,
      detail: clamp(g.detail, 0.25, 3, 1),
      grass: clamp(g.grass, 0, 1.5, 1),
      fov: clamp(g.fov, 50, 110, 72),
      viewDistance: clamp(g.viewDistance, 150, 3000, 1000),
      waterReflections: WATER_REFLECTIONS.includes(g.waterReflections) ? g.waterReflections : D.graphics.waterReflections,
      tone: TONES.includes(g.tone) ? g.tone : 'auto',
      // (the volumetric fog, render/froxelFog.js, AAA-24: on unless turned off)
      volumetricFog: g.volumetricFog !== false,
      renderer: RENDERERS.includes(g.renderer) ? g.renderer : D.graphics.renderer,
      look: LOOK_NAMES.includes(g.look) ? g.look : '',
      flare: !!g.flare,
      motionBlur: !!g.motionBlur,
      dof: !!g.dof,
      motionMatching: MOTION_MATCHING.includes(g.motionMatching) ? g.motionMatching : 'auto',
      bodyIK: BODY_IK.includes(g.bodyIK) ? g.bodyIK : 'auto',
    },
    sound: { master: clamp(so.master, 0, 1, 0.8), effects: clamp(so.effects, 0, 1.5, 1), ambience: clamp(so.ambience, 0, 1.5, 1) },
    game: { view: VIEWS.includes(s.game?.view) ? s.game.view : 'first' },
    voice: normalizeVoice(s.voice),
    access: {
      lang: LANGUAGES.includes(ac.lang) ? ac.lang : D.access.lang,
      subtitles: ac.subtitles !== false,
      subSize: clamp(ac.subSize, 0.75, 2, 1),
      palette: PALETTES.includes(ac.palette) ? ac.palette : 'normal',
      uiScale: clamp(ac.uiScale, 0.75, 1.75, 1),
      reduceMotion: !!ac.reduceMotion,
    },
    controls: {
      sensitivity: clamp(c.sensitivity, 0.2, 4, 1),
      invertY: !!c.invertY,
      padLook: clamp(c.padLook, 0.2, 4, 1),
      padDrive: c.padDrive !== false,
      deadzone: clamp(c.deadzone, 0.05, 0.4, 0.15),
      keys: helpMoved(Object.fromEntries(ACTIONS.map((a) => [a.id, Array.isArray(c.keys?.[a.id]) ? c.keys[a.id].filter((k) => typeof k === 'string').slice(0, 2) : D.controls.keys[a.id]])), c.keys),
      pad: Object.fromEntries(ACTIONS.map((a) => [a.id, c.pad && a.id in c.pad ? c.pad[a.id] : a.pad])),
    },
  };
}

/**
 * Settings saved before there was a Help action had F1 on the scene information: the help takes F1
 * and the information its new default (F2), unless the player had moved it to a key of his own.
 */
function helpMoved(keys, stored) {
  if (!stored || typeof stored !== 'object' || 'help' in stored) return keys;
  const info = keys.info ?? [];
  const taken = (code) => Object.entries(keys).some(([id, l]) => id !== 'info' && id !== 'help' && l.includes(code));
  if (info.includes('F1')) keys.info = info.map((k) => (k === 'F1' ? (taken('F2') ? null : 'F2') : k)).filter((k, i, l) => k && l.indexOf(k) === i);
  // (F1 the player gave to another action: the help left without a key, rebindable in the menu)
  if (taken('F1')) keys.help = [];
  return keys;
}

export function save(s, storage = globalThis.localStorage) {
  try {
    storage?.setItem(KEY, JSON.stringify(s));
    return true;
  } catch {
    return false;
  }
}

/**
 * Bind `code` to action `id` in slot 0 or 1. Another action that had it gets this action's old
 * key in that slot instead (a swap), so no key does two things and none is lost. Returns the
 * action that was swapped, or null.
 */
export function rebind(s, id, code, slot = 0) {
  const K = s.controls.keys;
  if (!K[id]) return null;
  const old = K[id][slot] ?? null;
  let swapped = null;
  for (const [other, list] of Object.entries(K)) {
    if (other === id) continue;
    const j = list.indexOf(code);
    if (j < 0) continue;
    swapped = other;
    if (old) list[j] = old;
    else list.splice(j, 1);
  }
  // (the same key in its other slot: just the one)
  const mine = K[id].filter((k, j) => j !== slot && k !== code);
  K[id] = slot === 0 ? [code, ...mine].slice(0, 2) : [...mine.slice(0, 1), code];
  return swapped;
}

/** A gamepad button (or stick direction) for action id: one that had it gets this one's old one. */
export function rebindPad(s, id, b) {
  const P = s.controls.pad;
  const old = P[id] ?? null;
  for (const other of Object.keys(P)) if (other !== id && P[other] === b) P[other] = old;
  P[id] = b;
}

export function resetControls(s) {
  const D = defaults().controls;
  s.controls.keys = D.keys;
  s.controls.pad = D.pad;
  return s;
}

/**
 * The physical code → canonical code table for the input layer: each bound key to its action's
 * canonical code; a default key no longer bound to anything (it was moved away) to null (eaten).
 * Codes not in it pass as they are (keys the menu does not cover).
 */
export function keyTable(s) {
  const T = new Map();
  for (const a of ACTIONS) for (const k of a.keys) T.set(k, null);
  for (const a of ACTIONS) for (const k of s.controls.keys[a.id] ?? []) T.set(k, a.keys[0]);
  // (an unchanged binding maps to itself: nothing to translate)
  return T;
}

/** A key's name for the menu ('KeyW' → 'W', 'Mouse0' → 'Left mouse'). */
export function keyName(code) {
  if (!code) return '—';
  if (code === 'Mouse0') return 'Left mouse';
  if (code === 'Mouse1') return 'Middle mouse';
  if (code === 'Mouse2') return 'Right mouse';
  if (/^Key[A-Z]$/.test(code)) return code.slice(3);
  if (/^Digit\d$/.test(code)) return code.slice(5);
  const arrows = { ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→' };
  if (arrows[code]) return arrows[code];
  return code.replace(/(Left|Right)$/, ' ($1)');
}

/** A gamepad binding's name (the standard mapping, Xbox labels). */
const PAD = ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'Back', 'Start', 'L3', 'R3', 'D-pad up', 'D-pad down', 'D-pad left', 'D-pad right', 'Home'];
export function padName(b) {
  if (b == null) return '—';
  if (typeof b === 'number') return PAD[b] ?? `Button ${b}`;
  const m = /^([LR])([XY])([+-])$/.exec(b);
  if (!m) return String(b);
  return `${m[1]} stick ${m[2] === 'X' ? (m[3] === '-' ? 'left' : 'right') : m[3] === '-' ? 'up' : 'down'}`;
}
