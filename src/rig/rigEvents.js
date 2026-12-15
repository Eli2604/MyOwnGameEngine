/**
 * Rig animations and the events that trigger them (request 2026-12-15):
 *
 *   animations  the rig item's own animations: { id, name, target (a piece or the whole object),
 *               clip, length, loop, speed }
 *   events      what starts an animation: { id, name, trigger, when, action, enabled }
 *                 trigger  'start' (when the scene starts), 'press' (a key or button: when.key),
 *                          'enterArea' (someone enters a box: when.area { center, size }),
 *                          'signal' (a named event: when.signal)
 *                 action   { animation (id or name), object (the object it moves), also: [animations] }
 *
 * A door, for example, is an object made of pieces (leaf, handle, frame); its animations turn
 * the handle and swing the leaf; an agent's 'openDoor' animation plays on the same event
 * ('press' E, or 'enterArea' round the door) — the example in rigDoorExample() and
 * public/examples/rigs/door.rig.json. Kept per rig item in the browser (loadRigEvents /
 * saveRigEvents) and edited by the assistant's getRigEvents / editRigEvents. Pure: no three.js.
 */
import { vehicleInteractionDef } from './vehicleInteractions.js';

export const RIG_TRIGGERS = { start: 'When the scene starts', press: 'A key or button press', enterArea: 'Someone enters an area', signal: 'A named event (signal)' };
export const RIG_TRIGGER_KEYS = Object.keys(RIG_TRIGGERS);
export const RIG_ID = 'door';

const num = (v, d, lo = 0, hi = 1e6) => (Number.isFinite(+v) ? Math.max(lo, Math.min(hi, +v)) : d);
const str = (v, d = '') => String(v ?? d).trim();

export function rigEventId(prefix, name) {
  return `${prefix}-${str(name, 'item').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 24) || 'item'}`;
}

/** One animation kept clean. */
export function normalizeRigAnimation(a = {}, k = 0) {
  const name = str(a.name, `Animation ${k + 1}`).slice(0, 60) || `Animation ${k + 1}`;
  return {
    id: str(a.id) || rigEventId('anim', name),
    name,
    target: str(a.target, 'object').slice(0, 60),
    clip: str(a.clip, '').slice(0, 80),
    length: num(a.length, 1, 0.05, 120),
    loop: !!a.loop,
    speed: num(a.speed, 1, 0.05, 10),
  };
}

/**
 * What an event leaves behind (pickup, power-up, use): the object can disappear when the animation
 * ends (hideSelf), and properties of another object or the agent are updated (updates: numeric
 * deltas, e.g. health +25, power +10; maxHealth/maxPower cap them when the agent has them).
 */
export function normalizeRigResult(r = {}) {
  const src = r && typeof r === 'object' ? r : {};
  const updates = {};
  const given = src.updates && typeof src.updates === 'object' ? src.updates : {};
  for (const [k, v] of Object.entries(given).slice(0, 24)) {
    const key = String(k).trim().slice(0, 40);
    if (!key || !Number.isFinite(+v)) continue;
    updates[key] = Math.max(-1e9, Math.min(1e9, +v));
  }
  const target = str(src.target, '').slice(0, 60);
  const hideSelf = !!src.hideSelf;
  if (!hideSelf && !target && !Object.keys(updates).length) return undefined;
  return { ...(hideSelf ? { hideSelf: true } : {}), ...(target ? { target } : {}), ...(Object.keys(updates).length ? { updates } : {}) };
}

/** One trigger kept clean. */
export function normalizeRigEvent(e = {}, k = 0) {
  const trigger = RIG_TRIGGERS[e.trigger] ? e.trigger : 'press';
  const when = e.when && typeof e.when === 'object' ? e.when : {};
  const area = when.area && typeof when.area === 'object' ? when.area : null;
  const action = e.action && typeof e.action === 'object' ? e.action : {};
  const name = str(e.name, `Event ${k + 1}`).slice(0, 60) || `Event ${k + 1}`;
  return {
    id: str(e.id) || rigEventId('event', name),
    name,
    trigger,
    when: {
      ...(trigger === 'press' ? { key: str(when.key, 'E').slice(0, 24) || 'E' } : {}),
      ...(trigger === 'enterArea' && area ? { area: { center: Array.isArray(area.center) ? area.center.slice(0, 3).map((v) => (Number.isFinite(+v) ? +v : 0)) : [0, 0, 0], size: Array.isArray(area.size) ? area.size.slice(0, 3).map((v) => Math.max(0.1, Number.isFinite(+v) ? +v : 1)) : [1, 1, 1] } } : {}),
      ...(trigger === 'enterArea' && !area ? { area: { center: [0, 0, 0], size: [2, 2, 2] } } : {}),
      ...(trigger === 'signal' ? { signal: str(when.signal, 'open').slice(0, 40) || 'open' } : {}),
      ...(when.agent ? { agent: str(when.agent).slice(0, 60) } : {}),
    },
    action: {
      animation: str(action.animation, '').slice(0, 60),
      ...(action.object ? { object: str(action.object).slice(0, 60) } : {}),
      ...(Array.isArray(action.also) ? { also: action.also.map((x) => str(x)).filter(Boolean).slice(0, 8) } : {}),
    },
    ...(normalizeRigResult(e.result) ? { result: normalizeRigResult(e.result) } : {}),
    enabled: e.enabled !== false,
  };
}

/**
 * The event's result applied to an agent (and its object): numeric updates are added to the
 * agent's properties and capped by max<Name> when present (health → maxHealth, power →
 * maxPower). → { selfDisappears, agent, changes: [{ property, before, after, capped }] }.
 */
export function applyRigResult(result, agent = {}) {
  const R = normalizeRigResult(result) ?? {};
  const out = { ...agent };
  const changes = [];
  for (const [k, dv] of Object.entries(R.updates ?? {})) {
    const before = Number.isFinite(+out[k]) ? +out[k] : 0;
    let after = before + dv;
    const capKey = Object.keys(out).find((x) => x.toLowerCase() === `max${k.toLowerCase()}` || x.toLowerCase() === `max_${k.toLowerCase()}`);
    const cap = capKey != null && Number.isFinite(+out[capKey]) ? +out[capKey] : null;
    let capped = false;
    if (cap != null && after > cap) {
      after = cap;
      capped = true;
    }
    if (after < 0) after = 0;
    out[k] = Math.round(after * 1000) / 1000;
    changes.push({ property: k, before, after: out[k], capped });
  }
  return { selfDisappears: !!R.hideSelf, target: R.target ?? null, agent: out, changes };
}

/** Text of an event's result for a read-out: "it disappears; health +25, power +10". */
export function rigResultText(result) {
  const R = normalizeRigResult(result);
  if (!R) return '';
  const parts = [];
  if (R.hideSelf) parts.push('it disappears');
  if (R.target) parts.push(`on ${R.target}`);
  const ups = Object.entries(R.updates ?? {}).map(([k, v]) => `${k} ${v >= 0 ? '+' : ''}${v}`);
  if (ups.length) parts.push(ups.join(', '));
  return parts.join('; ');
}

/** A rig item's events and animations kept whole. */
export function normalizeRigDef(def = {}) {
  const animations = Array.isArray(def.animations) ? def.animations.map(normalizeRigAnimation) : [];
  const events = Array.isArray(def.events) ? def.events.map(normalizeRigEvent) : [];
  // (ids unique)
  const seen = new Set();
  const uniq = (list, prefix) => list.map((x, k) => {
    let id = x.id;
    if (seen.has(id)) id = `${prefix}-${x.id}-${k}`;
    seen.add(id);
    return { ...x, id };
  });
  return { ...def, animations: uniq(animations, 'anim'), events: uniq(events, 'event') };
}

/* ---------------- CRUD (a rig definition in place; each returns what changed) ---------------- */

export function listRigAnimations(def) {
  return normalizeRigDef(def).animations;
}
export function addRigAnimation(def, a = {}) {
  const D = normalizeRigDef(def);
  const A = normalizeRigAnimation(a, D.animations.length);
  if (D.animations.some((x) => x.id === A.id || x.name.toLowerCase() === A.name.toLowerCase())) throw new Error(`An animation "${A.name}" is already there (rename it, or update it).`);
  D.animations.push(A);
  return D;
}
export function updateRigAnimation(def, ref, patch = {}) {
  const D = normalizeRigDef(def);
  const k = D.animations.findIndex((x) => x.id === ref || x.name.toLowerCase() === String(ref).toLowerCase());
  if (k < 0) throw new Error(`No animation "${ref}" (${D.animations.map((x) => x.name).join(', ') || 'none'}).`);
  D.animations[k] = normalizeRigAnimation({ ...D.animations[k], ...patch, id: D.animations[k].id }, k);
  return D;
}
export function removeRigAnimation(def, ref) {
  const D = normalizeRigDef(def);
  const k = D.animations.findIndex((x) => x.id === ref || x.name.toLowerCase() === String(ref).toLowerCase());
  if (k < 0) throw new Error(`No animation "${ref}".`);
  const [gone] = D.animations.splice(k, 1);
  // (events that played it lose it)
  for (const e of D.events) if (e.action.animation === gone.id || e.action.animation === gone.name) e.action.animation = '';
  return D;
}

export function listRigEvents(def) {
  return normalizeRigDef(def).events;
}
export function addRigEvent(def, e = {}) {
  const D = normalizeRigDef(def);
  const E = normalizeRigEvent(e, D.events.length);
  if (D.events.some((x) => x.id === E.id || x.name.toLowerCase() === E.name.toLowerCase())) throw new Error(`An event "${E.name}" is already there.`);
  if (E.action.animation) {
    const a = D.animations.find((x) => x.id === E.action.animation || x.name.toLowerCase() === E.action.animation.toLowerCase());
    if (!a) throw new Error(`No animation "${E.action.animation}" to trigger (its animations: ${D.animations.map((x) => x.name).join(', ') || 'none'}; add it first).`);
    E.action.animation = a.id;
  }
  D.events.push(E);
  return D;
}
export function updateRigEvent(def, ref, patch = {}) {
  const D = normalizeRigDef(def);
  const k = D.events.findIndex((x) => x.id === ref || x.name.toLowerCase() === String(ref).toLowerCase());
  if (k < 0) throw new Error(`No event "${ref}" (${D.events.map((x) => x.name).join(', ') || 'none'}).`);
  const merged = { ...D.events[k], ...patch, when: { ...D.events[k].when, ...(patch.when ?? {}) }, action: { ...D.events[k].action, ...(patch.action ?? {}) }, id: D.events[k].id };
  D.events[k] = normalizeRigEvent(merged, k);
  return D;
}
export function removeRigEvent(def, ref) {
  const D = normalizeRigDef(def);
  const k = D.events.findIndex((x) => x.id === ref || x.name.toLowerCase() === String(ref).toLowerCase());
  if (k < 0) throw new Error(`No event "${ref}".`);
  D.events.splice(k, 1);
  return D;
}

/**
 * The events due now: `state` = { started: bool, keys: [pressed keys], signals: [names],
 * inArea(areaId or area) → bool }; `fired` = Set of event ids already fired (a press, signal
 * or entry fires once until reset). → [{ event, animation }] (each event with the animation
 * it triggers, or null when it has none).
 */
export function dueRigEvents(def, state = {}, fired = new Set()) {
  const D = normalizeRigDef(def);
  const out = [];
  const keys = new Set((state.keys ?? []).map((k) => String(k).toUpperCase()));
  const signals = new Set((state.signals ?? []).map(String));
  for (const e of D.events) {
    if (!e.enabled || fired.has(e.id)) continue;
    let due = false;
    if (e.trigger === 'start') due = !!state.started;
    else if (e.trigger === 'press') due = keys.has(String(e.when.key ?? 'E').toUpperCase());
    else if (e.trigger === 'signal') due = signals.has(String(e.when.signal ?? ''));
    else if (e.trigger === 'enterArea') due = typeof state.inArea === 'function' ? !!state.inArea(e.when.area, e) : false;
    if (!due) continue;
    const anim = D.animations.find((a) => a.id === e.action.animation || a.name === e.action.animation) ?? null;
    out.push({ event: e, animation: anim });
  }
  return out;
}

/* ---------------- kept per rig item in the browser ---------------- */

export const RIG_EVENTS_KEY = 'fireSim.rigEvents';
export function loadRigEvents(storage = globalThis.localStorage) {
  try {
    const all = JSON.parse(storage?.getItem(RIG_EVENTS_KEY) ?? '{}');
    const out = {};
    for (const [id, def] of Object.entries(all ?? {})) out[id] = normalizeRigDef(def);
    return out;
  } catch {
    return {};
  }
}
export function saveRigEvents(all, storage = globalThis.localStorage) {
  try {
    storage?.setItem(RIG_EVENTS_KEY, JSON.stringify(all));
    return true;
  } catch {
    return false;
  }
}

/** The assistant's tools for the rig events (editor/assistantTools.js's animation group; editor/assistantApi.js). */
export const RIG_EVENT_LIBRARY = { editRigEvents: 'rigEvents', updateClip: 'clips', deleteClip: 'clips' };

const pickDef = (T, rig) => {
  const k = String(rig ?? 'door');
  T.lib[k] ??= normalizeRigDef({});
  return [k, T.lib[k]];
};

export const rigEventMethods = {
  getRigEvents({ rig } = {}) {
    const all = loadRigEvents(this.o.storage);
    if (rig) return { rig, ...(all[rig] ?? normalizeRigDef({})), ...(all[rig] ? {} : { example: rigDoorExample() }) };
    return { rigs: Object.keys(all), defs: all, example: rigDoorExample() };
  },
};

export const rigEventPlans = {
  editRigEvents(a, T) {
    const [k, D0] = pickDef(T, a.rig);
    let D = normalizeRigDef(D0);
    let what = '';
    const op = a.op;
    if (op === 'set') {
      D = normalizeRigDef(a.def ?? {});
      what = `set (${D.animations.length} animations, ${D.events.length} events)`;
    } else if (op === 'addAnimation') {
      D = addRigAnimation(D, a.animation ?? {});
      what = `animation “${D.animations.at(-1).name}” added`;
    } else if (op === 'updateAnimation') {
      D = updateRigAnimation(D, a.ref, a.animation ?? {});
      what = `animation “${a.ref}” changed`;
    } else if (op === 'removeAnimation') {
      D = removeRigAnimation(D, a.ref);
      what = `animation “${a.ref}” removed`;
    } else if (op === 'addEvent') {
      D = addRigEvent(D, a.event ?? {});
      what = `event “${D.events.at(-1).name}” added`;
    } else if (op === 'updateEvent') {
      D = updateRigEvent(D, a.ref, a.event ?? {});
      what = `event “${a.ref}” changed`;
    } else if (op === 'removeEvent') {
      D = removeRigEvent(D, a.ref);
      what = `event “${a.ref}” removed`;
    } else throw new Error('op: addAnimation, updateAnimation, removeAnimation, addEvent, updateEvent, removeEvent or set.');
    T.lib[k] = D;
    return { summary: `Rig “${k}”: ${what} (${D.animations.length} animations, ${D.events.length} events).`, result: { rig: k, animations: D.animations, events: D.events } };
  },
  async updateClip(a, T) {
    const { normalizeClip } = await import('../ai/customAnims.js');
    const find = () => Object.values(T.clips.clips ?? {}).find((c) => c.id === a.clip || c.name === a.clip || c.label === a.clip);
    const c = find();
    if (!c) throw new Error(`No clip of your own "${a.clip}" (listClips lists the own ones).`);
    const next = normalizeClip({ ...c, ...(a.name !== undefined ? { name: a.name, label: a.label ?? a.name } : {}), ...(a.label !== undefined ? { label: a.label } : {}), ...(a.group !== undefined ? { group: a.group } : {}), ...(a.length !== undefined ? { length: a.length } : {}), ...(a.loop !== undefined ? { loop: a.loop } : {}) });
    T.clips.clips[next.id] = next;
    const ch = ['name', 'label', 'group', 'length', 'loop'].filter((k) => a[k] !== undefined).map((k) => `${k} → ${JSON.stringify(next[k === 'name' ? 'name' : k])}`);
    return { summary: `Clip “${next.label}” (${next.id}): ${ch.join(', ')}.`, result: { clipId: next.id } };
  },
  async deleteClip(a, T) {
    const c = Object.values(T.clips.clips ?? {}).find((q) => q.id === a.clip || q.name === a.clip || q.label === a.clip);
    if (!c) throw new Error(`No clip of your own "${a.clip}" (built-in clips cannot be deleted).`);
    delete T.clips.clips[c.id];
    return { summary: `Clip “${c.label}” (${c.id}) deleted from the Rig’s clip library.`, result: { clipId: c.id } };
  },
};

/**
 * The door example: a door object (pieces Leaf and Handle — objects/examples.js
 * example-door) with its animations and the events that trigger it, together with the agent's
 * 'openDoor' animation: an E press on the door, or anyone entering the 2 m square in front of it.
 */
export function rigDoorExample() {
  return normalizeRigDef({
    id: RIG_ID,
    label: 'Door',
    object: 'example-door',
    animations: [
      { id: 'anim-handle', name: 'Handle turn', target: 'Handle', clip: 'handleTurn', length: 0.4, loop: false },
      { id: 'anim-door-open', name: 'Door swing open', target: 'Leaf', clip: 'doorOpen', length: 1.2, loop: false },
      { id: 'anim-door-close', name: 'Door swing shut', target: 'Leaf', clip: 'doorClose', length: 1.0, loop: false },
      { id: 'anim-agent-open', name: 'Agent opens the door', target: 'agent', clip: 'openDoor', length: 1.4, loop: false },
    ],
    events: [
      { id: 'event-press', name: 'Press E at the door', trigger: 'press', when: { key: 'E', agent: 'user' }, action: { animation: 'anim-agent-open', object: 'example-door', also: ['anim-handle', 'anim-door-open'] } },
      { id: 'event-enter', name: 'Enter the doorway', trigger: 'enterArea', when: { area: { center: [0, 1, 1.2], size: [2, 2.2, 2] } }, action: { animation: 'anim-door-open', object: 'example-door' } },
    ],
  });
}

/**
 * The vehicle example: the car object (objects/codeObjects.js example-car, pieces Body, Doors, Glass,
 * Wheels) with the agent's enterCar, driveCar and leaveCar animations. Events: press F to get in
 * (the doors open, the agent enters), the signal 'drive' (the agent drives, looped), the signal
 * 'leave' (the doors open and the agent gets out).
 */
export function rigVehicleExample() {
  // (the vehicle interaction definitions moved to rig/vehicleInteractions.js; this keeps the old entry point)
  return vehicleInteractionDef('car');
}

/**
 * The horse example: the horse object (objects/codeObjects.js example-horse) with the agent's
 * mountHorse, rideHorse and dismountHorse animations. Events: press F to mount, the signal
 * 'ride' (the agent rides, looped), the signal 'dismount' (the agent gets down).
 */
export function rigHorseExample() {
  return normalizeRigDef({
    id: 'horse',
    label: 'Horse: mount, ride, dismount',
    object: 'example-horse',
    animations: [
      { id: 'anim-horse-mount', name: 'Agent mounts the horse', target: 'agent', clip: 'mountHorse', length: 1.2, loop: false },
      { id: 'anim-horse-ride', name: 'Agent rides', target: 'agent', clip: 'rideHorse', length: 1.0, loop: true },
      { id: 'anim-horse-dismount', name: 'Agent dismounts', target: 'agent', clip: 'dismountHorse', length: 1.0, loop: false },
    ],
    events: [
      { id: 'event-horse-mount', name: 'Mount the horse (F)', trigger: 'press', when: { key: 'F', agent: 'user' }, action: { animation: 'anim-horse-mount', object: 'example-horse' } },
      { id: 'event-horse-ride', name: 'Signal: ride', trigger: 'signal', when: { signal: 'ride' }, action: { animation: 'anim-horse-ride', object: 'example-horse' } },
      { id: 'event-horse-dismount', name: 'Signal: dismount', trigger: 'signal', when: { signal: 'dismount' }, action: { animation: 'anim-horse-dismount', object: 'example-horse' } },
    ],
  });
}

/**
 * The ninja example: the shuriken object (objects/kit/weapons.js example-shuriken) with the agent's
 * throwShuriken animation (operator/rig.js). Events: press J to throw a star, the signal
 * 'throwShuriken' (the agent throws, one star at a time).
 */
export function rigNinjaExample() {
  return normalizeRigDef({
    id: 'ninja',
    label: 'Ninja: throw a shuriken',
    object: 'example-shuriken',
    animations: [
      { id: 'anim-ninja-throw', name: 'Agent throws a shuriken', target: 'agent', clip: 'throwShuriken', length: 0.7, loop: false },
    ],
    events: [
      { id: 'event-ninja-throw', name: 'Throw a shuriken (J)', trigger: 'press', when: { key: 'J', agent: 'user' }, action: { animation: 'anim-ninja-throw', object: 'example-shuriken' } },
      { id: 'event-ninja-throw-signal', name: 'Signal: throw a shuriken', trigger: 'signal', when: { signal: 'throwShuriken' }, action: { animation: 'anim-ninja-throw', object: 'example-shuriken' } },
    ],
  });
}

/** The built-in examples a rig item can start from (the panel's presets, the files in public/examples/rigs/). */
/**
 * A pickup example: a health crate (objects/examples.js example-health-crate) whose event, on
 * pressing E with the agent's use animation, makes the crate disappear and adds 25 to the agent's
 * health (capped by its maxHealth).
 */
export function rigHealthCrateExample() {
  return normalizeRigDef({
    id: 'healthCrate',
    label: 'Health crate pickup',
    object: 'example-health-crate',
    animations: [{ id: 'anim-pickup', name: 'Agent picks it up', target: 'agent', clip: 'pickup', length: 0.9, loop: false }],
    events: [
      { id: 'event-pickup', name: 'Pick up the health crate (E)', trigger: 'press', when: { key: 'E', agent: 'user' }, action: { animation: 'anim-pickup', object: 'example-health-crate' }, result: { hideSelf: true, target: 'agent', updates: { health: 25 } } },
      { id: 'event-pickup-touch', name: 'Walk into the health crate', trigger: 'enterArea', when: { area: { center: [0, 0.3, 0], size: [1.2, 1.2, 1.2] } }, action: { animation: 'anim-pickup', object: 'example-health-crate' }, result: { hideSelf: true, target: 'agent', updates: { health: 25 } } },
    ],
  });
}

/** A power upgrade: a power cell whose pickup disappears and adds 15 power (capped by maxPower). */
export function rigPowerUpExample() {
  return normalizeRigDef({
    id: 'powerUp',
    label: 'Power upgrade pickup',
    object: 'example-power-cell',
    animations: [{ id: 'anim-power-use', name: 'Agent uses the power cell', target: 'agent', clip: 'usePower', length: 1.0, loop: false }],
    events: [
      { id: 'event-power', name: 'Use the power cell (E)', trigger: 'press', when: { key: 'E', agent: 'user' }, action: { animation: 'anim-power-use', object: 'example-power-cell' }, result: { hideSelf: true, target: 'agent', updates: { power: 15 } } },
    ],
  });
}

export function rigEventPresets() {
  return { door: rigDoorExample(), vehicle: rigVehicleExample(), horse: rigHorseExample(), healthCrate: rigHealthCrateExample(), powerUp: rigPowerUpExample(), ninja: rigNinjaExample() };
}
