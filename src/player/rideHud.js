/**
 * The HUD layout and the button mappings of each vehicle you can take (player/carDrive.js, bikeRide.js,
 * boatRow.js, heliFlight.js, flight.js, horseRide.js, subHelm.js), and the editor page that sets
 * them (editor/vehiclePage.js, the 🚗 Vehicles module).
 *
 * Every ride picks a keyset and a HUD theme:
 *   keyset   what its HUD tells you the keys do, what its boarding hint says, and which key does what
 *   theme    the panel's colours and place (its instruments stay its own: each ride's draw)
 * A vehicle's keyset changes with the vehicle itself: a tank is not driven as a car, a bicycle has
 * no engine, an armed helicopter has weapons the plain one has not, a boat's keys follow its kind.
 *
 * RIDES gives each vehicle its actions (what each key does) and the hint lines in the HUD. The
 * defaults are in the code; a player's own changes are kept per browser (localStorage
 * fireSim.rideLayouts) and laid over them:
 *   keys   { actionId: [code] }   one key per action (another action that had it gets the old one)
 *   hud    { align, bottom, size, color, background, border }
 * The rides read them through remapKeys (held keys → the codes each ride listens for), keysetLine
 * (the hint text) and makeHud (the panel's style), so an edit applies the next time you board.
 */
import { keyName } from '../ui/settings.js';
import { AnalogKeys } from '../ui/analog.js';

const A = (id, label, code) => ({ id, label, codes: [code] });

/** Each vehicle: its name, group, HUD theme, what its keys do, and its keyset's aliases. */
export const RIDES = {
  car: {
    name: 'Car', group: 'Land', theme: 'car',
    actions: [
      A('forward', 'Drive forward', 'KeyW'), A('back', 'Brake / reverse', 'KeyS'), A('left', 'Steer left', 'KeyA'), A('right', 'Steer right', 'KeyD'),
      A('handbrake', 'Handbrake', 'Space'), A('horn', 'Horn', 'KeyH'), A('engine', 'Engine on / off', 'KeyR'), A('exit', 'Get out', 'KeyE'),
      A('view', 'Seat view', 'KeyV'), A('radio', 'Radio the gate', 'KeyG'),
      A('mirrorLeft', 'Left mirror', 'KeyZ'), A('mirrorRight', 'Right mirror', 'KeyX'), A('mirrorInside', 'Inside mirror', 'KeyC'),
      A('adjustUp', 'Tilt mirror up', 'KeyI'), A('adjustDown', 'Tilt mirror down', 'KeyK'), A('adjustLeft', 'Turn mirror left', 'KeyJ'), A('adjustRight', 'Turn mirror right', 'KeyL'),
      A('fold', 'Fold mirrors', 'KeyM'),
      A('leftIndicator', 'Left indicator', 'KeyQ'), A('rightIndicator', 'Right indicator', 'KeyE'), A('hazard', 'Hazard lights', 'KeyB'), A('fog', 'Fog lights', 'KeyF'),
      A('wipers', 'Wipers: auto, off, intermittent, slow, fast', 'KeyN'), A('wipeOnce', 'One wipe (the washer)', 'KeyT'),
    ],
  },
  tank: {
    name: 'Tank', group: 'Land', theme: 'car',
    actions: [
      A('forward', 'Drive forward', 'KeyW'), A('back', 'Drive back', 'KeyS'), A('left', 'Steer left', 'KeyA'), A('right', 'Steer right', 'KeyD'),
      A('turretLeft', 'Turret left', 'KeyJ'), A('turretRight', 'Turret right', 'KeyL'), A('gunUp', 'Gun up', 'KeyI'), A('gunDown', 'Gun down', 'KeyK'),
      A('fire', 'Fire', 'Space'), A('horn', 'Horn', 'KeyH'), A('engine', 'Engine on / off', 'KeyR'), A('exit', 'Get out', 'KeyE'), A('radio', 'Radio the gate', 'KeyG'),
      A('leftIndicator', 'Left indicator', 'KeyQ'), A('rightIndicator', 'Right indicator', 'KeyE'), A('hazard', 'Hazard lights', 'KeyB'), A('fog', 'Fog lights', 'KeyF'),
    ],
  },
  rocketTruck: {
    name: 'Rocket truck', group: 'Land', theme: 'car',
    actions: [
      A('forward', 'Drive forward', 'KeyW'), A('back', 'Brake / reverse', 'KeyS'), A('left', 'Steer left', 'KeyA'), A('right', 'Steer right', 'KeyD'),
      A('podLeft', 'Pod left', 'KeyJ'), A('podRight', 'Pod right', 'KeyL'), A('elevUp', 'Elevation up', 'KeyI'), A('elevDown', 'Elevation down', 'KeyK'),
      A('fire', 'Fire a ripple', 'Space'), A('horn', 'Horn', 'KeyH'), A('engine', 'Engine on / off', 'KeyR'), A('exit', 'Get out', 'KeyE'),
      A('leftIndicator', 'Left indicator', 'KeyQ'), A('rightIndicator', 'Right indicator', 'KeyE'), A('hazard', 'Hazard lights', 'KeyB'), A('fog', 'Fog lights', 'KeyF'),
    ],
  },
  bicycle: {
    name: 'Bicycle', group: 'Land', theme: 'car',
    actions: [
      A('forward', 'Pedal', 'KeyW'), A('back', 'Brake', 'KeyS'), A('left', 'Steer left', 'KeyA'), A('right', 'Steer right', 'KeyD'),
      A('hop', 'Hop (hold: wheelie)', 'Space'), A('exit', 'Get off', 'KeyE'),
    ],
  },
  motorcycle: {
    name: 'Motorcycle', group: 'Land', theme: 'car',
    actions: [
      A('forward', 'Throttle', 'KeyW'), A('back', 'Brake', 'KeyS'), A('left', 'Steer left', 'KeyA'), A('right', 'Steer right', 'KeyD'),
      A('hop', 'Hop (hold: wheelie)', 'Space'), A('engine', 'Engine on / off', 'KeyR'), A('exit', 'Get off', 'KeyE'),
    ],
  },
  horse: {
    name: 'Horse', group: 'Land', theme: 'horse',
    actions: [
      A('forward', 'A gait up', 'KeyW'), A('back', 'A gait down', 'KeyS'), A('left', 'Rein left', 'KeyA'), A('right', 'Rein right', 'KeyD'),
      A('exit', 'Get down', 'KeyE'), A('view', 'Your eyes / from behind', 'KeyV'),
    ],
  },
  row: {
    name: 'Rowing boat', group: 'Water', theme: 'boat',
    actions: [
      A('forward', 'Pull', 'KeyW'), A('back', 'Back water', 'KeyS'), A('left', 'Port', 'KeyA'), A('right', 'Starboard', 'KeyD'),
      A('moor', 'Cast off / make fast', 'KeyC'), A('exit', 'Step ashore', 'KeyE'), A('view', 'Your eyes / outside', 'KeyV'),
    ],
  },
  canoe: {
    name: 'Canoe', group: 'Water', theme: 'boat',
    actions: [
      A('forward', 'Paddle forward', 'KeyW'), A('back', 'Paddle back', 'KeyS'), A('left', 'Turn left', 'KeyA'), A('right', 'Turn right', 'KeyD'),
      A('moor', 'Cast off / make fast', 'KeyC'), A('exit', 'Step ashore', 'KeyE'), A('view', 'Your eyes / outside', 'KeyV'),
    ],
  },
  motor: {
    name: 'Motor boat', group: 'Water', theme: 'boat',
    actions: [
      A('forward', 'Throttle', 'KeyW'), A('back', 'Astern', 'KeyS'), A('left', 'Tiller left', 'KeyA'), A('right', 'Tiller right', 'KeyD'),
      A('engine', 'Motor on / off', 'KeyR'), A('moor', 'Cast off / make fast', 'KeyC'), A('exit', 'Step ashore', 'KeyE'), A('view', 'Your eyes / outside', 'KeyV'),
    ],
  },
  sail: {
    name: 'Sail boat', group: 'Water', theme: 'boat',
    actions: [
      A('forward', 'Sheet in', 'KeyW'), A('back', 'Sheet out', 'KeyS'), A('trim', 'Trim the sheet for you', 'KeyQ'), A('left', 'Tiller left', 'KeyA'), A('right', 'Tiller right', 'KeyD'),
      A('moor', 'Cast off / make fast', 'KeyC'), A('exit', 'Step ashore', 'KeyE'), A('view', 'Your eyes / outside', 'KeyV'),
    ],
  },
  sub: {
    name: 'Submarine', group: 'Water', theme: 'sub',
    actions: [
      A('telegraphUp', 'Telegraph ahead', 'KeyW'), A('telegraphDown', 'Telegraph astern', 'KeyS'), A('rudderLeft', 'Rudder to port', 'KeyA'), A('rudderRight', 'Rudder to starboard', 'KeyD'),
      A('planesUp', 'Planes: rise', 'KeyR'), A('planesDown', 'Planes: dive', 'KeyF'), A('flood', 'Flood the ballast', 'KeyG'), A('blow', 'Blow the ballast', 'KeyB'),
      A('depth1', 'Surface', 'Digit1'), A('depth2', 'Periscope depth', 'Digit2'), A('depth3', '60 m', 'Digit3'),
      A('crashDive', 'Crash dive', 'KeyC'), A('emergencyBlow', 'Emergency blow', 'KeyX'),
      A('fire1', 'Bow tube', 'Space'), A('fire2', 'Stern tube', 'KeyT'), A('periscope', 'Periscope', 'KeyV'), A('exit', 'Hand back', 'KeyE'),
    ],
  },
  heli: {
    name: 'Helicopter', group: 'Air', theme: 'air',
    actions: [
      A('collUp', 'Collective up', 'KeyW'), A('collDown', 'Collective down', 'KeyS'), A('left', 'Pedal left', 'KeyA'), A('right', 'Pedal right', 'KeyD'),
      A('ropes', 'Fast-rope', 'KeyG'), A('exit', 'Climb out (landed)', 'KeyE'),
    ],
  },
  heliArmed: {
    name: 'Armed helicopter', group: 'Air', theme: 'air',
    actions: [
      A('collUp', 'Collective up', 'KeyW'), A('collDown', 'Collective down', 'KeyS'), A('left', 'Pedal left', 'KeyA'), A('right', 'Pedal right', 'KeyD'),
      A('fire', 'Chin gun', 'Space'), A('missile', 'Missile', 'KeyT'), A('flares', 'Flares', 'KeyF'),
      A('ropes', 'Fast-rope', 'KeyG'), A('exit', 'Climb out (landed)', 'KeyE'),
    ],
  },
  jet: {
    name: 'Jet', group: 'Air', theme: 'air',
    actions: [
      A('forward', 'Throttle up', 'KeyW'), A('back', 'Throttle down / brake', 'KeyS'), A('left', 'Yaw left', 'KeyA'), A('right', 'Yaw right', 'KeyD'),
      A('boost', 'Boost', 'KeyB'), A('fire', 'Rocket', 'Space'), A('flares', 'Flares', 'KeyF'), A('eject', 'Eject', 'KeyX'), A('exit', 'Climb out (stopped)', 'KeyE'),
    ],
  },
  chute: {
    name: 'Parachute', group: 'Air', theme: 'air',
    actions: [
      A('left', 'Steer left', 'KeyA'), A('right', 'Steer right', 'KeyD'), A('flareS', 'Flare (S)', 'KeyS'), A('flareSpace', 'Flare (Space)', 'Space'),
    ],
  },
};

/** The editor's navigation order, by group. */
export const RIDE_GROUPS = [
  ['Land', ['car', 'tank', 'rocketTruck', 'bicycle', 'motorcycle', 'horse']],
  ['Water', ['row', 'canoe', 'motor', 'sail', 'sub']],
  ['Air', ['heli', 'heliArmed', 'jet', 'chute']],
];

/** Keysets that are a state of a vehicle (or its extras), not a vehicle of their own. */
const ALIAS = { carMirrors: 'car', motorOff: 'motor' };
/** The vehicle a keyset belongs to (null: a passenger, no keys of his own). */
export const rideOf = (ks) => (ks === 'passenger' ? null : ALIAS[ks] ?? (RIDES[ks] ? ks : null));

/** The hint line of each keyset; {actionId} is the action's key, as mapped. */
const HINTS = {
  car: '{forward}/{back} on / brake ({back} at rest: reverse)  {left}/{right} steer  {handbrake} handbrake  {horn} horn  {engine} engine  {exit} get out  {leftIndicator} left indicator  {rightIndicator} right indicator  {hazard} hazard  {fog} fog lights  {wipers} wipers  {wipeOnce} wipe once',
  carMirrors: '{view} seat view  {mirrorLeft}/{mirrorRight}/{mirrorInside} mirrors ({adjustUp}{adjustLeft}{adjustDown}{adjustRight} adjust)  {fold} fold',
  tank: '{forward}/{back} drive  {left}/{right} steer (on the spot too)  {turretLeft}/{turretRight} turret  {gunUp}/{gunDown} gun  {fire} fire  {horn} horn  {engine} engine  {exit} get out',
  rocketTruck: '{forward}/{back} drive  {left}/{right} steer  {podLeft}/{podRight} pod  {elevUp}/{elevDown} elevation  {fire} fire a ripple  {horn} horn  {engine} engine  {exit} get out',
  bicycle: '{forward}/{back} pedal / brake  {left}/{right} steer (lean)  {hop} hop · hold: wheelie  click fire  {exit} get off',
  motorcycle: '{forward}/{back} throttle / brake  {left}/{right} steer (lean)  {hop} hop · hold: wheelie  click fire  {engine} engine  {exit} get off',
  row: '{forward}/{back} pull / back water   {left}/{right} port / starboard',
  canoe: '{forward}/{back} paddle  {left}/{right} turn',
  motor: '{forward}/{back} throttle  {left}/{right} tiller  {engine} motor off',
  motorOff: '{engine} start the motor  {forward}/{back} row  {left}/{right} turn',
  sail: '{forward}/{back} sheet in / out  {trim} trim  {left}/{right} tiller',
  passenger: 'a passenger',
  heli: '{collUp}/{collDown} collective  mouse/arrows cyclic  {left}/{right} pedals  {ropes} fast-rope  {exit} climb out (landed)',
  heliArmed: '{collUp}/{collDown} collective  mouse/arrows cyclic  {left}/{right} pedals  {fire} gun  click rockets  {missile} missile  {flares} flares  {ropes} fast-rope  {exit} climb out',
  jet: '{forward}/{back} throttle / brake  {left}/{right} yaw  mouse pitch & bank  {boost} boost  {fire} rocket  {flares} flares  {eject} eject  {exit} climb out (stopped)',
  chute: '{left}/{right} or mouse: steer   {flareS}/{flareSpace}: flare',
  horse: '{forward}/{back} gait up / down   {left}/{right} reins   {exit} get down   {view} view',
  sub: '{telegraphUp}/{telegraphDown} telegraph  {rudderLeft}/{rudderRight} rudder  {planesUp}/{planesDown} planes  {flood}/{blow} flood/blow  {depth1}/{depth2}/{depth3} depth  {crashDive} crash dive  {emergencyBlow} emergency blow  {fire1}/{fire2} fire  {periscope} periscope  {exit} hand back',
};

/* ---------------- the kept layouts (this browser) ---------------- */
const KEY = 'fireSim.rideLayouts';

function readAll() {
  try {
    const o = JSON.parse(globalThis.localStorage?.getItem(KEY) ?? '{}') ?? {};
    return o && typeof o === 'object' && !Array.isArray(o) ? o : {};
  } catch {
    return {};
  }
}
function writeAll(all) {
  try {
    globalThis.localStorage?.setItem(KEY, JSON.stringify(all));
  } catch {
    /* (no storage: the edits hold for this visit only) */
  }
}

/** Everything kept: { [vehicleId]: { hud: {...}, keys: { [actionId]: [code] } } }. */
export const loadRideLayouts = () => readAll();

/** What the player changed for a vehicle: { hud, keys } (or null). */
export function rideLayout(id) {
  const v = rideOf(id);
  const o = v ? readAll()[v] : null;
  return o && typeof o === 'object' ? o : null;
}

/* ---------------- the keys ---------------- */
const actionOf = (v, actionId) => RIDES[v]?.actions.find((a) => a.id === actionId) ?? null;

/** The key code an action has now (the default, or the player's). */
export function keyOf(ksid, actionId) {
  const v = rideOf(ksid);
  if (!v) return null;
  const a = actionOf(v, actionId);
  const o = readAll()[v]?.keys?.[actionId];
  return (Array.isArray(o) && typeof o[0] === 'string' && o[0]) || a?.codes[0] || null;
}

/** The key's name, as the HUD shows it. */
export const keyText = (ksid, actionId) => keyName(keyOf(ksid, actionId));

/** The hint line of one keyset, with the keys as they are mapped now. */
export function hintLine(ksid) {
  const T = HINTS[ksid];
  if (T == null) return '';
  const v = rideOf(ksid);
  return v ? T.replace(/\{(\w+)\}/g, (_, a) => keyText(ksid, a)) : T;
}

/** The key line for a keyset (with other keysets' lines appended, if given). */
export const keysetLine = (id, ...extra) => [hintLine(id), ...extra.map(hintLine)].filter(Boolean).join('  ');

/** The key sets as they are at load (a plain list of their key lines). */
export const KEYSETS = Object.fromEntries(Object.keys(HINTS).map((k) => [k, { keys: hintLine(k) }]));

/**
 * The physical code → code the ride listens for, for one vehicle (null: the key does nothing now:
 * its action was given another key). Null when every action still has its default key.
 */
function keyTable(v) {
  const R = RIDES[v];
  if (!R) return null;
  const o = readAll()[v]?.keys ?? {};
  const cur = R.actions.map((a) => (typeof o[a.id]?.[0] === 'string' && o[a.id][0]) || a.codes[0]);
  if (R.actions.every((a, i) => cur[i] === a.codes[0])) return null;
  const M = new Map();
  const assigned = new Set();
  R.actions.forEach((a, i) => (M.set(cur[i], a.codes[0]), assigned.add(cur[i])));
  for (const a of R.actions) if (!assigned.has(a.codes[0])) M.set(a.codes[0], null);
  return M;
}

/** A key pressed, translated to what the ride listens for (a key no action of the vehicle has: as it is). */
export function canonicalKey(ksid, code) {
  const M = keyTable(rideOf(ksid));
  return M && M.has(code) ? M.get(code) : code;
}

/** The held keys (a Set or AnalogKeys) as the ride reads them: its mapped keys to its own codes. */
export function remapKeys(ksid, keys) {
  const M = keyTable(rideOf(ksid));
  if (!M || !keys) return keys;
  const out = keys instanceof AnalogKeys ? new AnalogKeys() : new Set();
  for (const code of keys) {
    const c = M.has(code) ? M.get(code) : code;
    if (c == null) continue;
    out.add(c);
    if (out.analog && keys.analog?.get(code)) out.analog.set(c, Math.max(out.analog.get(c) ?? 0, keys.analog.get(code)));
  }
  return out;
}

/* ---------------- the HUD panel ---------------- */
/** The HUD panel's themes: colours, place and text size (the instruments differ per ride). */
export const HUD_THEMES = {
  car: { color: '#ffe9c8', background: 'rgba(28,14,0,0.55)', border: '#a76' },
  boat: { color: '#d8ecff', background: 'rgba(0,12,30,0.55)', border: '#468' },
  air: { color: '#b8ffb0', background: 'rgba(0,20,0,0.55)', border: '#3a6' },
  horse: { color: '#f2e8d8', background: 'rgba(30,18,8,0.55)', border: '#864' },
  sub: { color: '#ffd2c8', background: 'rgba(20,4,2,0.62)', border: '#844', align: 'left', bottom: 16, padding: '8px 12px', size: 12 },
};
/** Where the panel can sit: left, centre or right of the bottom edge. */
export const HUD_PLACES = ['left', 'center', 'right'];
const clampN = (v, a, b, d) => (Number.isFinite(+v) ? Math.max(a, Math.min(b, Math.round(+v))) : d);
/** A theme's default layout (what a vehicle starts with). */
export function hudDefaults(theme = 'car') {
  const T = HUD_THEMES[theme] ?? HUD_THEMES.car;
  return { align: T.align ?? 'center', bottom: T.bottom ?? 24, size: T.size ?? 13, color: T.color, background: T.background, border: T.border };
}
/** A vehicle's HUD layout now: the theme's, with the player's changes over it. */
export function hudLayout(theme = 'car', id = null) {
  const T = HUD_THEMES[theme] ?? HUD_THEMES.car;
  const D = hudDefaults(theme);
  const o = (id && readAll()[rideOf(id)]?.hud) || {};
  const txt = (v, d) => (typeof v === 'string' && v.trim() ? v.trim() : d);
  return {
    align: HUD_PLACES.includes(o.align) ? o.align : D.align,
    bottom: clampN(o.bottom, 0, 400, D.bottom),
    size: clampN(o.size, 8, 24, D.size),
    padding: T.padding ?? '8px 14px',
    color: txt(o.color, D.color), background: txt(o.background, D.background), border: txt(o.border, D.border),
  };
}
/** The HUD panel's inline style (for makeHud and the editor's preview). */
export function hudCss(theme = 'car', id = null, { fixed = true } = {}) {
  const L = hudLayout(theme, id);
  return {
    position: fixed ? 'fixed' : 'absolute', bottom: `${L.bottom}px`,
    ...(L.align === 'left' ? { left: '12px' } : L.align === 'right' ? { right: '12px' } : { left: '50%', transform: 'translateX(-50%)' }),
    padding: L.padding, font: `${L.size}px/1.4 ui-monospace, monospace`,
    color: L.color, background: L.background, border: `1px solid ${L.border}`,
    borderRadius: '6px', pointerEvents: 'none', zIndex: 30, whiteSpace: 'pre',
  };
}
/** Make the ride's HUD panel for a vehicle (or null where there is no document). */
export function makeHud(theme = 'car', id = null) {
  if (typeof document === 'undefined') return null;
  const el = document.createElement('div');
  el.className = 'flightHud';
  Object.assign(el.style, hudCss(theme, id));
  document.body.appendChild(el);
  return el;
}

/* ---------------- what the editor changes ---------------- */
function edit(id, fn) {
  const v = rideOf(id);
  if (!v) return null;
  const all = readAll();
  const cur = { hud: { ...(all[v]?.hud ?? {}) }, keys: { ...(all[v]?.keys ?? {}) } };
  fn(cur, RIDES[v]);
  const out = {};
  if (Object.keys(cur.hud).length) out.hud = cur.hud;
  if (Object.keys(cur.keys).length) out.keys = cur.keys;
  if (Object.keys(out).length) all[v] = out;
  else delete all[v];
  writeAll(all);
  return all;
}

/** One HUD layout field (align, bottom, size, color, background, border); null as its default. */
export function setRideHud(id, patch) {
  return edit(id, (c, R) => {
    const D = hudDefaults(R.theme);
    for (const [k, val] of Object.entries(patch)) {
      if (val == null) {
        delete c.hud[k];
        continue;
      }
      if (k === 'align') {
        if (HUD_PLACES.includes(val)) c.hud.align = val;
      } else if (k === 'bottom') c.hud.bottom = clampN(val, 0, 400, D.bottom);
      else if (k === 'size') c.hud.size = clampN(val, 8, 24, D.size);
      else if (k === 'color' || k === 'background' || k === 'border') {
        const s = String(val).trim();
        if (s) c.hud[k] = s;
        else delete c.hud[k];
      }
    }
    for (const k of Object.keys(c.hud)) if (c.hud[k] === D[k]) delete c.hud[k];
  });
}

/** One action's key for a vehicle; another action that had the key gets this one's old key. */
export function setRideKey(id, actionId, code) {
  return edit(id, (c, R) => {
    const a0 = R.actions.find((a) => a.id === actionId);
    code = String(code ?? '');
    if (!a0 || !code || code === 'Escape') return;
    const cur = Object.fromEntries(R.actions.map((a) => [a.id, (typeof c.keys[a.id]?.[0] === 'string' && c.keys[a.id][0]) || a.codes[0]]));
    const old = cur[actionId];
    for (const a of R.actions) if (a.id !== actionId && cur[a.id] === code) c.keys[a.id] = [old];
    if (code === a0.codes[0]) delete c.keys[actionId];
    else c.keys[actionId] = [code];
    for (const a of R.actions) if (c.keys[a.id]?.[0] === a.codes[0]) delete c.keys[a.id];
  });
}

/** The vehicle's keys back to their defaults. */
export function resetRideKeys(id) {
  return edit(id, (c, R) => {
    for (const a of R.actions) delete c.keys[a.id];
  });
}
/** The vehicle's HUD back to its theme's. */
export function resetRideHud(id) {
  return edit(id, (c) => {
    for (const k of Object.keys(c.hud)) delete c.hud[k];
  });
}
/** The vehicle back to its defaults: HUD and keys. */
export function resetRide(id) {
  const v = rideOf(id);
  if (!v) return null;
  const all = readAll();
  delete all[v];
  writeAll(all);
  return all;
}

/** Everything the editor page shows of one vehicle. */
export function rideConfig(id) {
  const v = rideOf(id);
  if (!v) return null;
  const R = RIDES[v];
  const o = readAll()[v] ?? {};
  const D = hudDefaults(R.theme);
  return {
    id: v, name: R.name, group: R.group, theme: R.theme,
    hud: hudLayout(R.theme, v),
    hudDefaults: D,
    hudChanged: Object.keys(o.hud ?? {}).length > 0,
    actions: R.actions.map((a) => {
      const key = keyOf(v, a.id);
      return { id: a.id, label: a.label, key, keyName: keyName(key), defaultKey: a.codes[0], defaultName: keyName(a.codes[0]), changed: key !== a.codes[0] };
    }),
    keysChanged: Object.keys(o.keys ?? {}).length > 0,
  };
}
