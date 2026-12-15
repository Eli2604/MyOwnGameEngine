/**
 * Vehicle interactions pulled out of the code into one shared model (request 2026-12-16): getting
 * in, driving and getting out of a car, tank or boat as rig events and a small state machine.
 *
 *   VEHICLE_INTERACTION_PRESETS   car, tank, boat: their object, door/piece actions, animations, events
 *   vehicleInteractionDef(kind)   the same rig/rigEvents.js definition as rigVehicleExample() (car)
 *   createVehicleState(kind)      { kind, mode: 'near' | 'seated' | 'driving', doorOpen, speed, heading }
 *   vehicleInteract(state, action, ctx)
 *        press (E near it) → the doors open
 *        enter → the agent gets in (seated; enterCar clip)
 *        drive → driving (driveCar clip; step moves it with throttle/steer/speed)
 *        stop → seated
 *        leave → the doors open, the agent gets out (leaveCar clip), back to near
 * The car also has a trunk (boot) like its doors: a lid that lifts and its box, where objects
 * and agents are put in and dragged out (only when the lid is open):
 *   openTrunk / closeTrunk (key T near the back, or the trunk key) → the lid lifts/shuts
 *   putIn (an object or an agent id, in the trunk box: { item, kind, kg, fits })
 *   takeOut (drag it out; the agent one climbs out, the object is lifted out)
 * It does not drive with the trunk lid open, nor close the lid while something sticks out.
 * Pure: no three.js, no DOM.
 */
import { normalizeRigDef } from './rigEvents.js';

export const VEHICLE_INTERACTION_PRESETS = {
  car: {
    id: 'vehicle', label: 'Vehicle: enter, drive, leave', object: 'example-car', kind: 'car',
    pieces: { doors: 'Doors', trunk: 'Trunk', wheels: 'Wheel FL' },
    animations: [
      { id: 'anim-car-door-open', name: 'Car doors open', target: 'Doors', clip: 'doorOpen', length: 0.8, loop: false },
      { id: 'anim-car-door-close', name: 'Car doors shut', target: 'Doors', clip: 'doorClose', length: 0.7, loop: false },
      { id: 'anim-car-trunk-open', name: 'Trunk lid lifts', target: 'Trunk', clip: 'trunkOpen', length: 0.7, loop: false },
      { id: 'anim-car-trunk-close', name: 'Trunk lid shuts', target: 'Trunk', clip: 'trunkClose', length: 0.6, loop: false },
      { id: 'anim-agent-put-in', name: 'Agent puts an object in the trunk', target: 'agent', clip: 'putInTrunk', length: 1.0, loop: false },
      { id: 'anim-agent-drag-out', name: 'Agent drags an object out of the trunk', target: 'agent', clip: 'takeFromTrunk', length: 1.0, loop: false },
      { id: 'anim-agent-climb-in', name: 'Agent climbs into the trunk', target: 'agent', clip: 'climbIntoTrunk', length: 1.2, loop: false },
      { id: 'anim-agent-climb-out', name: 'Agent climbs out of the trunk', target: 'agent', clip: 'climbOutOfTrunk', length: 1.2, loop: false },
      { id: 'anim-car-enter', name: 'Agent gets in', target: 'agent', clip: 'enterCar', length: 1.3, loop: false },
      { id: 'anim-car-drive', name: 'Agent drives', target: 'agent', clip: 'driveCar', length: 1.0, loop: true },
      { id: 'anim-car-leave', name: 'Agent gets out', target: 'agent', clip: 'leaveCar', length: 1.2, loop: false },
    ],
    events: [
      { id: 'event-car-enter', name: 'Get in the car (F)', trigger: 'press', when: { key: 'F', agent: 'user' }, action: { animation: 'anim-car-enter', object: 'example-car', also: ['anim-car-door-open'] } },
      { id: 'event-car-drive', name: 'Signal: drive', trigger: 'signal', when: { signal: 'drive' }, action: { animation: 'anim-car-drive', object: 'example-car' } },
            { id: 'event-car-leave', name: 'Signal: leave', trigger: 'signal', when: { signal: 'leave' }, action: { animation: 'anim-car-leave', object: 'example-car', also: ['anim-car-door-open'] } },
      { id: 'event-car-trunk', name: 'Open or shut the trunk (T)', trigger: 'press', when: { key: 'T', agent: 'user' }, action: { animation: 'anim-car-trunk-open', object: 'example-car', also: ['anim-car-trunk-close'] } },
      { id: 'event-car-put', name: 'Signal: put in the trunk', trigger: 'signal', when: { signal: 'putInTrunk' }, action: { animation: 'anim-agent-put-in', object: 'example-car' } },
      { id: 'event-car-take', name: 'Signal: take out of the trunk', trigger: 'signal', when: { signal: 'takeFromTrunk' }, action: { animation: 'anim-agent-drag-out', object: 'example-car' } },
    ],
  },
  tank: {
    id: 'tankEnter', label: 'Tank: hatch, enter, drive', object: 'example-tank', kind: 'tank', pieces: { doors: 'Turret', wheels: 'Tracks' },
    animations: [
      { id: 'anim-tank-hatch-open', name: 'Hatch opens', target: 'Turret', clip: 'hatchOpen', length: 0.9, loop: false },
      { id: 'anim-tank-enter', name: 'Agent climbs in', target: 'agent', clip: 'climbIn', length: 1.6, loop: false },
      { id: 'anim-tank-drive', name: 'Agent drives the tank', target: 'agent', clip: 'driveTank', length: 1.0, loop: true },
      { id: 'anim-tank-leave', name: 'Agent climbs out', target: 'agent', clip: 'climbOut', length: 1.5, loop: false },
    ],
    events: [
      { id: 'event-tank-enter', name: 'Climb into the tank (F)', trigger: 'press', when: { key: 'F', agent: 'user' }, action: { animation: 'anim-tank-enter', object: 'example-tank', also: ['anim-tank-hatch-open'] } },
      { id: 'event-tank-drive', name: 'Signal: drive', trigger: 'signal', when: { signal: 'drive' }, action: { animation: 'anim-tank-drive', object: 'example-tank' } },
      { id: 'event-tank-leave', name: 'Signal: leave', trigger: 'signal', when: { signal: 'leave' }, action: { animation: 'anim-tank-leave', object: 'example-tank', also: ['anim-tank-hatch-open'] } },
    ],
  },
  boat: {
    id: 'boatEnter', label: 'Row boat: step aboard, row, leave', object: 'example-rowboat', kind: 'boat', pieces: { doors: 'Hull', wheels: 'Oars' },
    animations: [
      { id: 'anim-boat-enter', name: 'Agent steps aboard', target: 'agent', clip: 'boardBoat', length: 1.4, loop: false },
      { id: 'anim-boat-row', name: 'Agent rows', target: 'agent', clip: 'rowBoat', length: 1.2, loop: true },
      { id: 'anim-boat-leave', name: 'Agent steps ashore', target: 'agent', clip: 'leaveBoat', length: 1.3, loop: false },
    ],
    events: [
      { id: 'event-boat-enter', name: 'Step aboard (F)', trigger: 'press', when: { key: 'F', agent: 'user' }, action: { animation: 'anim-boat-enter', object: 'example-rowboat' } },
      { id: 'event-boat-row', name: 'Signal: row', trigger: 'signal', when: { signal: 'row' }, action: { animation: 'anim-boat-row', object: 'example-rowboat' } },
      { id: 'event-boat-leave', name: 'Signal: leave', trigger: 'signal', when: { signal: 'leave' }, action: { animation: 'anim-boat-leave', object: 'example-rowboat' } },
    ],
  },
};
export const VEHICLE_INTERACTION_IDS = Object.keys(VEHICLE_INTERACTION_PRESETS);

/** The rig events of a vehicle interaction (car = the same definition as rig/rigEvents.js rigVehicleExample). */
export function vehicleInteractionDef(kind = 'car') {
  const P = VEHICLE_INTERACTION_PRESETS[kind];
  if (!P) throw new Error(`No vehicle interaction “${kind}” (${VEHICLE_INTERACTION_IDS.join(', ')}).`);
  return normalizeRigDef({ id: P.id, label: P.label, object: P.object, animations: P.animations, events: P.events });
}
export function vehicleInteractionDefs() {
  return Object.fromEntries(VEHICLE_INTERACTION_IDS.map((k) => [k, vehicleInteractionDef(k)]));
}

/** The trunk's capacity (kg) and box (m) for vehicles with one (the car). */
export const TRUNK_CAPACITY_KG = 80;
export const TRUNK_BOX = [1.05, 0.34, 1.5];
/** The trunk of a state: { open, contents, kg }. */
export function trunkOf(state = {}) {
  const contents = (state.trunkContents ?? []).map((c) => ({ ...c }));
  return { open: state.trunkOpen ?? 0, contents, kg: contents.reduce((a, c) => a + (c.kg ?? 0), 0) };
}

/**
 * The car's piece transforms at a state: the trunk lid lifts on its rear hinge
 * (rotate.x −1.0 rad when open); the trunk box stays. Same shape as doors.js doorPose.
 */
export function vehiclePose(state = {}) {
  const o = Math.max(0, Math.min(1, state.trunkOpen ?? 0));
  return [{ piece: 'Trunk', rotate: [o === 0 ? 0 : -o * 1.0, 0, 0] }]; // (lifts up at the back)
}

/** The trunk's capacity check: { ok, used, free } for adding `kg`. */
export function trunkSpace(state = {}, kg = 0) {
  const used = (state.trunkContents ?? []).reduce((a, c) => a + (c.kg ?? 0), 0);
  return { ok: used + (Number(kg) || 0) <= TRUNK_CAPACITY_KG, used, free: Math.max(0, TRUNK_CAPACITY_KG - used) };
}

/** A fresh vehicle interaction state: the agent is near it, doors shut, speed 0. */
export function createVehicleState(kind = 'car') {
  const P = VEHICLE_INTERACTION_PRESETS[kind];
  if (!P) throw new Error(`No vehicle interaction “${kind}”.`);
  return { kind, object: P.object, mode: 'near', doorOpen: false, trunkOpen: 0, trunkContents: [], speed: 0, heading: 0, x: 0, z: 0, last: 'near' };
}

/**
 * One interaction with the vehicle: action 'press' | 'enter' | 'drive' | 'stop' | 'leave' | 'step'.
 * ctx: { key (for press; default F), held (F is held down), throttle (-1..1), steer (-1..1), dt (s), speed (m/s) }
 * → { ok, state, clip, message } (state is new).
 */
export function vehicleInteract(state0, action, ctx = {}) {
  const P = VEHICLE_INTERACTION_PRESETS[state0.kind];
  if (!P) throw new Error(`No vehicle interaction “${state0.kind}”.`);
  const st = { ...state0 };
  const done = (ok, clip, message) => {
    st.last = message;
    return { ok, state: st, clip, message };
  };
  // (the trunk: a hinged lid and a box at the back, only on a vehicle with one — the car)
  const hasTrunk = state0.kind === 'car';
  if (action === 'openTrunk' || action === 'trunk') {
    if (!hasTrunk) return done(false, null, 'This vehicle has no trunk.');
    if (st.mode === 'driving') return done(false, null, 'Stop before opening the trunk.');
    const opening = (st.trunkOpen ?? 0) < 0.99;
    st.trunkOpen = opening ? 1 : 0;
    return done(true, opening ? 'trunkOpen' : 'trunkClose', opening ? 'The trunk lid lifts open.' : 'The trunk lid shuts.');
  }
  if (action === 'closeTrunk') {
    if (!hasTrunk) return done(false, null, 'This vehicle has no trunk.');
    if (!st.trunkOpen) return done(true, 'trunkClose', 'The trunk lid is already shut.');
    if ((st.trunkContents ?? []).some((c) => c.stickingOut)) return done(false, null, 'Something sticks out of the trunk: take it out or push it in first.');
    st.trunkOpen = 0;
    return done(true, 'trunkClose', 'The trunk lid shuts.');
  }
  if (action === 'putIn') {
    if (!hasTrunk) return done(false, null, 'This vehicle has no trunk.');
    const item = ctx.item ?? ctx.object ?? ctx.agent;
    if (item == null || item === '') return done(false, null, 'What goes in the trunk? Give an object or an agent id.');
    const kind = ctx.kind ?? (ctx.agent != null ? 'agent' : 'object');
    if ((st.trunkOpen ?? 0) < 0.7) return done(false, null, 'Open the trunk lid first (T).');
    if (st.mode === 'driving') return done(false, null, 'The car is driving: stop before putting things in the trunk.');
    if ((st.trunkContents ?? []).some((c) => c.id === String(item))) return done(false, null, `“${item}” is already in the trunk.`);
    const kg = Math.max(0, Number(ctx.kg) || 0);
    const used = (st.trunkContents ?? []).reduce((a, c) => a + (c.kg ?? 0), 0);
    if (used + kg > TRUNK_CAPACITY_KG) return done(false, null, `Too heavy: the trunk holds ${TRUNK_CAPACITY_KG} kg (${used} kg in it now).`);
    if (ctx.fits === false) return done(false, null, `“${item}” is too big for the trunk box.`);
    const entry = { id: String(item), kind, ...(kg ? { kg } : {}), ...(ctx.stickingOut ? { stickingOut: true } : {}) };
    st.trunkContents = [...(st.trunkContents ?? []), entry];
    const inside = kind === 'agent' ? ' climbs into' : ' is put in';
    return done(true, kind === 'agent' ? 'climbIntoTrunk' : 'putInTrunk', `“${item}”${inside} the trunk (${st.trunkContents.length} thing${st.trunkContents.length === 1 ? '' : 's'}, ${used + kg} of ${TRUNK_CAPACITY_KG} kg).`);
  }
  if (action === 'takeOut') {
    if (!hasTrunk) return done(false, null, 'This vehicle has no trunk.');
    const contents = [...(st.trunkContents ?? [])];
    if (!contents.length) return done(false, null, 'The trunk is empty.');
    if ((st.trunkOpen ?? 0) < 0.7) return done(false, null, 'Open the trunk lid first (T).');
    const want = ctx.item ?? ctx.object ?? ctx.agent;
    const idx = want != null ? contents.findIndex((c) => c.id === String(want)) : contents.length - 1;
    if (idx < 0) return done(false, null, `“${want}” is not in the trunk.`);
    const [gone] = contents.splice(idx, 1);
    st.trunkContents = contents;
    const clip = gone.kind === 'agent' ? 'climbOutOfTrunk' : 'takeFromTrunk';
    const verb = gone.kind === 'agent' ? 'climbs out of' : 'is dragged out of';
    return done(true, clip, `“${gone.id}” ${verb} the trunk.`);
  }
  const hasDoors = state0.kind === 'car' || state0.kind === 'tank';
  if (action === 'press') {
    if (st.mode !== 'near') return done(false, null, 'The agent is already in the vehicle.');
    if (st.doorOpen) {
      st.doorOpen = false;
      return done(true, hasDoors ? 'doorClose' : null, 'The doors shut.');
    }
    st.doorOpen = true;
    return done(true, hasDoors ? 'doorOpen' : 'boardBoat', hasDoors ? 'The doors open.' : 'The agent steps up to the boat.');
  }
  if (action === 'enter') {
    if (st.mode !== 'near') return done(false, null, 'The agent is already in the vehicle.');
    if (hasDoors && !st.doorOpen) return done(false, null, 'Open the door first (press F).');
    st.mode = 'seated';
    st.doorOpen = true;
    return done(true, state0.kind === 'tank' ? 'climbIn' : state0.kind === 'boat' ? 'boardBoat' : 'enterCar', 'The agent gets in and sits down.');
  }
  if (action === 'drive') {
    if (st.mode === 'driving') return done(true, state0.kind === 'tank' ? 'driveTank' : state0.kind === 'boat' ? 'rowBoat' : 'driveCar', 'Already driving.');
    if (st.mode !== 'seated') return done(false, null, 'The agent must be seated first.');
    if ((st.trunkOpen ?? 0) > 0.01) return done(false, null, 'Shut the trunk lid before driving.');
    if ((st.trunkContents ?? []).some((c) => c.kind === 'agent')) return done(false, null, 'Someone is in the trunk: take them out before driving.');
    st.mode = 'driving';
    return done(true, state0.kind === 'tank' ? 'driveTank' : state0.kind === 'boat' ? 'rowBoat' : 'driveCar', 'The agent drives.');
  }
  if (action === 'stop') {
    if (st.mode !== 'driving') return done(false, null, 'Not driving.');
    st.mode = 'seated';
    st.speed = 0;
    return done(true, null, 'The vehicle stops.');
  }
  if (action === 'leave') {
    if (st.mode === 'near') return done(false, null, 'The agent is not in the vehicle.');
    st.mode = 'near';
    st.speed = 0;
    st.doorOpen = hasDoors;
    return done(true, state0.kind === 'tank' ? 'climbOut' : state0.kind === 'boat' ? 'leaveBoat' : 'leaveCar', 'The agent gets out.');
  }
  if (action === 'step') {
    if (st.mode !== 'driving') return done(true, null, 'Not driving.');
    if (st.trunkOpen > 0.01) {
      st.mode = 'seated';
      st.speed = 0;
      return done(false, null, 'The car does not drive with the trunk lid open.');
    }
    const dt = Math.max(0, Math.min(0.1, Number(ctx.dt) || 0));
    const thr = Math.max(-1, Math.min(1, Number(ctx.throttle) || 0));
    const steer = Math.max(-1, Math.min(1, Number(ctx.steer) || 0));
    st.speed = (st.speed ?? 0) + (thr * 3 - (st.speed ?? 0) * 0.4) * dt;
    if (ctx.speed !== undefined && Number.isFinite(+ctx.speed)) st.speed = +ctx.speed;
    st.heading = (st.heading ?? 0) + steer * (st.speed / 2.6) * dt;
    st.x = (st.x ?? 0) + Math.sin(st.heading) * st.speed * dt;
    st.z = (st.z ?? 0) + Math.cos(st.heading) * st.speed * dt;
    return done(true, null, `Driving at ${st.speed.toFixed(2)} m/s.`);
  }
  return done(false, null, `Unknown action “${action}”. Try press, enter, drive, stop, leave, step, openTrunk, closeTrunk, putIn or takeOut.`);
}
