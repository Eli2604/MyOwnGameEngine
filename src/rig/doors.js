/**
 * Rigged doors and castle mechanisms (request 2026-12-16): each is an object of pieces with its
 * animations and its interaction rules.
 *
 *   castleGate  large double doors: several agents (agents: 2) must push; a wooden beam can be put
 *               across them by the agents, holding them shut until removed
 *   drawbridge  the deck lowers and rises by its chains: the winch and pulleys turn, the chains move
 *   portcullis  a lowering iron fence on chains: winch turns, chains move, the fence rises and falls
 *   glassDoor   modern glass door with handle, hinges and a keylock: needs the key when locked
 *   slidingDoor building door whose panels slide sideways (opened by button or by walking up)
 *
 * Interaction (agent or user): press E / use the action button near it, unlock with a key, crank
 * the winch, place or remove the beam, walk through when it is open enough. The state is plain
 * data; doorPose(state) gives the piece transforms that the Rig and the simulation apply.
 *
 * Pure: no three.js, no DOM.
 */
import { normalizeRigDef } from './rigEvents.js';
import { rigFile } from './rigFiles.js';

/**
 * The door objects and their rules: the rig file's (public/examples/rigs/doors.rig.json, one rig per door,
 * attached to its 📦 object): agents needed, the lock (beam, winch, key, none), the hinge, the pieces
 * (named as the example objects' in objects/examples.js), the animations and the events that trigger them.
 */
export const DOOR_PRESETS = Object.fromEntries(Object.entries(rigFile('doors').rigs).map(([k, { driver, ...P }]) => [k, P]));
export const DOOR_IDS = Object.keys(DOOR_PRESETS);

/** A door's rig events definition (animations and triggers, rig/rigEvents.js). */
export function doorRigDef(id) {
  const P = DOOR_PRESETS[id];
  if (!P) throw new Error(`No door “${id}” (${DOOR_IDS.join(', ')}).`);
  return normalizeRigDef({ id: P.id, label: P.label, object: P.object, animations: P.animations, events: P.events });
}
export function doorEventPresets() {
  return Object.fromEntries(DOOR_IDS.map((id) => [id, doorRigDef(id)]));
}
/** The signals and keys a door answers to, for the Rig UI and the assistant. */
export function doorHelp(id) {
  const P = DOOR_PRESETS[id];
  if (!P) return null;
  return { actions: ['press (E)', 'enterArea', ...(P.lock === 'key' ? ['unlock with key'] : []), ...(P.lock === 'winch' ? ['crank the winch'] : []), ...(P.kind === 'gate' ? ['place/remove beam (agents)'] : []), 'walk through when open'] };
}

/** A fresh state of a door. */
export function createDoorState(id) {
  const P = DOOR_PRESETS[id];
  if (!P) throw new Error(`No door “${id}”.`);
  return { preset: id, open: 0, beam: false, locked: P.lock === 'key', agents: 0, last: 'closed' };
}
/** Can an agent walk through now? */
export function doorPassable(state) {
  const P = DOOR_PRESETS[state.preset];
  if (!P) return false;
  if (state.beam) return false;
  if (state.locked) return false;
  return state.open >= 0.7;
}

/**
 * Use a door: action is a name or { type, ... }.
 *   press / enter: push a gate, turn a winch crank, open a door (auto for sliding on enter)
 *   crank: { turns } turn the winch one or more quarter turns (drawbridge, portcullis)
 *   unlock: { key } unlock a keylock door
 *   placeBeam / removeBeam: the agents put the beam across / take it off (gate)
 *   agents: { count } how many agents are at the door (a gate needs 2)
 *   walk: walk through when passable
 * ctx: { agents, key, turns, direction }
 * → { ok, state, clip, message } (state is a new object; the input is not changed)
 */
export function doorInteract(state0, action, ctx = {}) {
  const P = DOOR_PRESETS[state0.preset];
  if (!P) throw new Error(`No door “${state0.preset}”.`);
  const st = { ...state0 };
  const act = typeof action === 'string' ? action : action?.type;
  const agents = Number.isFinite(+ctx.agents) ? +ctx.agents : Number.isFinite(+state0.agents) ? state0.agents : 0;
  if (Number.isFinite(+ctx.agents)) st.agents = +ctx.agents;
  const done = (ok, clip, message) => {
    st.last = message;
    return { ok, state: st, clip, message };
  };
  if (act === 'agents') return done(true, null, `${st.agents} agent${st.agents === 1 ? '' : 's'} at the door.`);
  if (act === 'walk') {
    if (!doorPassable(st)) return done(false, null, st.beam ? 'The wooden beam holds the door shut.' : st.locked ? 'The door is locked.' : 'The door is not open enough.');
    return done(true, 'walkThrough', 'Walk through the open door.');
  }
  if (act === 'unlock') {
    if (P.lock !== 'key') return done(true, null, 'This door has no lock.');
    if (!ctx.key || (P.key && ctx.key !== P.key)) return done(false, 'handleRattle', 'Wrong key: the lock does not turn.');
    st.locked = false;
    return done(true, 'keyTurn', 'The key turns; the door is unlocked.');
  }
  if (act === 'placeBeam') {
    if (P.kind !== 'gate') return done(false, null, 'This door has no wooden beam.');
    if (st.beam) return done(false, null, 'The beam is already across.');
    if (agents < P.agents) return done(false, null, `The beam needs ${P.agents} agents to lift.`);
    if (st.open > 0.1) return done(false, null, 'Close the gate before putting the beam across.');
    st.beam = true;
    return done(true, 'beamPlace', 'The agents put the wooden beam across the gate.');
  }
  if (act === 'removeBeam') {
    if (P.kind !== 'gate') return done(false, null, 'This door has no wooden beam.');
    if (!st.beam) return done(false, null, 'There is no beam across it.');
    if (agents < P.agents) return done(false, null, `The beam needs ${P.agents} agents to lift.`);
    st.beam = false;
    return done(true, 'beamRemove', 'The agents take the wooden beam off.');
  }
  if (P.lock === 'winch' && (act === 'crank' || act === 'press')) {
    if (act === 'crank' && ctx.turns === undefined && ctx.direction === undefined) {
      // (a crank turn with a direction: 1 raises open, -1 lowers)
      ctx = { ...ctx, direction: st.open < 1 ? 1 : -1 };
    }
    const dir = ctx.direction === -1 ? -1 : ctx.direction === 1 ? 1 : act === 'press' ? (st.open >= 0.999 ? -1 : 1) : 1;
    const step = act === 'crank' ? Math.abs(Number(ctx.turns ?? 0.25)) : 0.25;
    st.open = Math.max(0, Math.min(1, st.open + dir * step));
    const clip = P.kind === 'drawbridge' ? 'deckLower' : 'fenceRaise';
    const word = P.kind === 'drawbridge' ? 'bridge' : 'iron fence';
    return done(true, clip, `The chains move: the ${word} ${st.open >= 0.99 ? 'is fully ' + (P.kind === 'drawbridge' ? 'down' : 'raised') : st.open <= 0.01 ? 'is fully ' + (P.kind === 'drawbridge' ? 'up' : 'down') : `is at ${Math.round(st.open * 100)}%`}.`);
  }
  if (act === 'press' || act === 'enter') {
    if (st.locked) return done(false, 'handleRattle', 'The door is locked: use the key.');
    if (st.beam) return done(false, null, 'The wooden beam holds the gate shut: remove the beam first.');
    if (P.kind === 'gate' && agents < P.agents) return done(false, null, `The gate is heavy: ${P.agents} agents are needed to push it.`);
    if (P.kind === 'gate' && st.open >= 0.9) {
      st.open = 0;
      return done(true, 'leafSwing', 'The agents pull the gate shut.');
    }
    if (P.kind === 'glass' && act === 'enter') return done(false, null, 'The glass door only opens by its handle.');
    st.open = st.open >= 0.9 ? 0 : 1;
    const clip = P.kind === 'sliding' ? 'slidePanels' : P.kind === 'gate' ? 'leafSwing' : 'doorSwing';
    const openTxt = st.open ? (P.kind === 'sliding' ? 'The panels slide open.' : 'The door opens on its hinges.') : P.kind === 'sliding' ? 'The panels slide shut.' : 'The door closes.';
    return done(true, clip, openTxt);
  }
  return done(false, null, `Unknown action “${act}”. Try press, enter, crank, unlock, placeBeam, removeBeam or walk.`);
}

/** The piece transforms at the door's state (move radians / metres, scale), matching the example objects' pieces. */
export function doorPose(id, state) {
  const P = DOOR_PRESETS[id];
  if (!P) throw new Error(`No door “${id}”.`);
  const o = Math.max(0, Math.min(1, state?.open ?? 0));
  const out = [];
  const add = (piece, t) => out.push({ piece, ...t });
  if (P.kind === 'gate') {
    add('Leaf L', { rotate: [0, -o * 1.35, 0] });
    add('Leaf R', { rotate: [0, o * 1.35, 0] });
    add('Handle', { rotate: [0, 0, o * 0.5] });
    add('Wooden Beam', state?.beam ? { move: [0, 0, 0.06], rotate: [0, 0, 0] } : { move: [0, 0.4, 0.9], rotate: [0, 0, 0.5] });
  } else if (P.kind === 'drawbridge') {
    add('Deck', { rotate: [o * 1.2, 0, 0] }); // (turns down from upright to the bank)
    add('Chain L', { move: [0, -o * 0.35, 0.35 * o], scale: [1, 1 + o * 0.35, 1] });
    add('Chain R', { move: [0, -o * 0.35, 0.35 * o], scale: [1, 1 + o * 0.35, 1] });
    add('Winch', { rotate: [-o * 6.283, 0, 0] });
    add('Pulley', { rotate: [-o * 6.283, 0, 0] });
  } else if (P.kind === 'portcullis') {
    add('Fence', { move: [0, o * 2.2, 0] }); // (raised out of the gateway when open)
    add('Chain L', { move: [0, o * 1.1, 0], scale: [1, 1 - o * 0.45, 1] });
    add('Chain R', { move: [0, o * 1.1, 0], scale: [1, 1 - o * 0.45, 1] });
    add('Winch', { rotate: [o * 6.283, 0, 0] });
    add('Pulley', { rotate: [o * 6.283, 0, 0] });
  } else if (P.kind === 'sliding') {
    add('Panel L', { move: [-o * 0.95, 0, 0] });
    add('Panel R', { move: [o * 0.95, 0, 0] });
    add('Handle', { move: [-o * 0.95, 0, 0] });
  } else {
    add('Leaf', { rotate: [0, -o * 1.5, 0] });
    add('Handle', { move: [o * 0.04, 0, 0], rotate: [0, 0, o * 0.5] });
    add('Keylock', { rotate: [((state?.locked ? 0 : 1) * 0.6), 0, 0] });
  }
  return out;
}
