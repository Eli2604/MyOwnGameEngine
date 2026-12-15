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

const CLIPS = {
  agentPush: { id: 'anim-agent-push', name: 'Agent pushes the door', target: 'agent', clip: 'pushDoor', length: 1.4, loop: true },
  agentCrank: { id: 'anim-agent-crank', name: 'Agent cranks the winch', target: 'agent', clip: 'crankWinch', length: 1.2, loop: true },
  agentOpen: { id: 'anim-agent-open', name: 'Agent opens the door', target: 'agent', clip: 'openDoor', length: 1.2, loop: false },
  agentWalk: { id: 'anim-agent-walk', name: 'Agent walks through', target: 'agent', clip: 'walkThrough', length: 1.5, loop: false },
  handleTurn: { id: 'anim-handle', name: 'Handle turns', target: 'Handle', clip: 'handleTurn', length: 0.4, loop: false },
  leafSwingL: { id: 'anim-leaf-l', name: 'Left leaf swings', target: 'Leaf L', clip: 'doorSwing', length: 1.6, loop: false },
  leafSwingR: { id: 'anim-leaf-r', name: 'Right leaf swings', target: 'Leaf R', clip: 'doorSwing', length: 1.6, loop: false },
  beamPlace: { id: 'anim-beam-place', name: 'Wooden beam put across', target: 'Wooden Beam', clip: 'beamPlace', length: 1.1, loop: false },
  beamRemove: { id: 'anim-beam-remove', name: 'Wooden beam taken off', target: 'Wooden Beam', clip: 'beamRemove', length: 1.0, loop: false },
  winchTurn: { id: 'anim-winch', name: 'Winch turns', target: 'Winch', clip: 'winchTurn', length: 2.0, loop: true },
  chainMove: { id: 'anim-chain-l', name: 'Chains move', target: 'Chain L', clip: 'chainMove', length: 2.0, loop: true },
  chainMoveR: { id: 'anim-chain-r', name: 'Chains move (right)', target: 'Chain R', clip: 'chainMove', length: 2.0, loop: true },
  pulleyTurn: { id: 'anim-pulley', name: 'Pulleys turn', target: 'Pulley', clip: 'pulleyTurn', length: 2.0, loop: true },
  deckLower: { id: 'anim-deck', name: 'Drawbridge lowers', target: 'Deck', clip: 'deckLower', length: 3.0, loop: false },
  fenceRaise: { id: 'anim-fence', name: 'Iron fence rises', target: 'Fence', clip: 'fenceRaise', length: 2.4, loop: false },
  keyTurn: { id: 'anim-key', name: 'Key turns', target: 'Keylock', clip: 'keyTurn', length: 0.6, loop: false },
  slidePanels: { id: 'anim-slide', name: 'Sliding panels move', target: 'Panel L', clip: 'slidePanels', length: 1.2, loop: false },
  slidePanelsR: { id: 'anim-slide-r', name: 'Sliding panel moves (right)', target: 'Panel R', clip: 'slidePanels', length: 1.2, loop: false },
};

/** The door objects and their rules. Piece names match the example objects in objects/examples.js. */
export const DOOR_PRESETS = {
  castleGate: {
    id: 'castleGate', label: 'Castle gate (needs several agents, wooden beam)', object: 'example-castle-gate', kind: 'gate',
    agents: 2, lock: 'beam', hinge: 'leaf', pieces: ['Leaf L', 'Leaf R', 'Wooden Beam', 'Handle'],
    animations: [CLIPS.agentPush, CLIPS.handleTurn, CLIPS.leafSwingL, CLIPS.leafSwingR, CLIPS.beamPlace, CLIPS.beamRemove],
    events: [
      { id: 'event-push', name: 'Push the castle gate (E, 2 agents)', trigger: 'press', when: { key: 'E', agent: 'user' }, action: { animation: 'anim-agent-push', object: 'example-castle-gate', also: ['anim-handle', 'anim-leaf-l', 'anim-leaf-r'] } },
      { id: 'event-beam-place', name: 'Put the wooden beam across', trigger: 'signal', when: { signal: 'beam' }, action: { animation: 'anim-beam-place', object: 'example-castle-gate' } },
      { id: 'event-beam-remove', name: 'Take the wooden beam off', trigger: 'signal', when: { signal: 'unbeam' }, action: { animation: 'anim-beam-remove', object: 'example-castle-gate' } },
    ],
  },
  drawbridge: {
    id: 'drawbridge', label: 'Castle drawbridge (chains and pulleys)', object: 'example-drawbridge', kind: 'drawbridge',
    agents: 1, lock: 'winch', hinge: 'chain', pieces: ['Deck', 'Chain L', 'Chain R', 'Pulley', 'Winch'],
    animations: [CLIPS.agentCrank, CLIPS.winchTurn, CLIPS.chainMove, CLIPS.chainMoveR, CLIPS.pulleyTurn, CLIPS.deckLower],
    events: [
      { id: 'event-crank', name: 'Turn the winch (E)', trigger: 'press', when: { key: 'E', agent: 'user' }, action: { animation: 'anim-agent-crank', object: 'example-drawbridge', also: ['anim-winch', 'anim-chain-l', 'anim-chain-r', 'anim-pulley', 'anim-deck'] } },
      { id: 'event-open', name: 'Signal: lower the bridge', trigger: 'signal', when: { signal: 'lower' }, action: { animation: 'anim-deck', object: 'example-drawbridge', also: ['anim-winch', 'anim-chain-l', 'anim-pulley'] } },
      { id: 'event-close', name: 'Signal: raise the bridge', trigger: 'signal', when: { signal: 'raise' }, action: { animation: 'anim-deck', object: 'example-drawbridge', also: ['anim-winch', 'anim-chain-l', 'anim-pulley'] } },
    ],
  },
  portcullis: {
    id: 'portcullis', label: 'Castle iron fence / portcullis (chains)', object: 'example-portcullis', kind: 'portcullis',
    agents: 1, lock: 'winch', hinge: 'chain', pieces: ['Fence', 'Chain L', 'Chain R', 'Winch', 'Pulley'],
    animations: [CLIPS.agentCrank, CLIPS.winchTurn, CLIPS.chainMove, CLIPS.chainMoveR, CLIPS.pulleyTurn, CLIPS.fenceRaise],
    events: [
      { id: 'event-crank', name: 'Turn the winch (E)', trigger: 'press', when: { key: 'E', agent: 'user' }, action: { animation: 'anim-agent-crank', object: 'example-portcullis', also: ['anim-winch', 'anim-chain-l', 'anim-chain-r', 'anim-pulley', 'anim-fence'] } },
      { id: 'event-open', name: 'Signal: raise the fence', trigger: 'signal', when: { signal: 'raise' }, action: { animation: 'anim-fence', object: 'example-portcullis', also: ['anim-winch', 'anim-chain-l', 'anim-pulley'] } },
      { id: 'event-close', name: 'Signal: lower the fence', trigger: 'signal', when: { signal: 'lower' }, action: { animation: 'anim-fence', object: 'example-portcullis', also: ['anim-winch', 'anim-chain-l', 'anim-pulley'] } },
    ],
  },
  glassDoor: {
    id: 'glassDoor', label: 'Modern glass door (handle, hinges, keylock)', object: 'example-glass-door', kind: 'glass', key: 'brass-key',
    agents: 1, lock: 'key', hinge: 'hinge', pieces: ['Frame', 'Leaf', 'Handle', 'Keylock'],
    animations: [CLIPS.agentOpen, CLIPS.handleTurn, CLIPS.keyTurn, { ...CLIPS.leafSwingL, id: 'anim-glass-leaf', name: 'Glass leaf swings', target: 'Leaf' }],
    events: [
      { id: 'event-open', name: 'Open the glass door (E)', trigger: 'press', when: { key: 'E', agent: 'user' }, action: { animation: 'anim-agent-open', object: 'example-glass-door', also: ['anim-handle', 'anim-glass-leaf'] } },
      { id: 'event-unlock', name: 'Unlock with the key', trigger: 'signal', when: { signal: 'unlock' }, action: { animation: 'anim-key', object: 'example-glass-door' } },
      { id: 'event-enter', name: 'Someone walks up to the door', trigger: 'enterArea', when: { area: { center: [0, 1, 0.8], size: [1.4, 2.2, 1.2] } }, action: { animation: 'anim-glass-leaf', object: 'example-glass-door' } },
    ],
  },
  slidingDoor: {
    id: 'slidingDoor', label: 'Sliding building door', object: 'example-sliding-door', kind: 'sliding', agents: 1, lock: 'none', hinge: 'slide', pieces: ['Frame', 'Panel L', 'Panel R', 'Handle'],
    animations: [CLIPS.agentOpen, CLIPS.slidePanels, CLIPS.slidePanelsR],
    events: [
      { id: 'event-open', name: 'Open the sliding door (E)', trigger: 'press', when: { key: 'E', agent: 'user' }, action: { animation: 'anim-agent-open', object: 'example-sliding-door', also: ['anim-slide', 'anim-slide-r'] } },
      { id: 'event-enter', name: 'Someone walks up: the door slides open', trigger: 'enterArea', when: { area: { center: [0, 1, 0.8], size: [1.6, 2.2, 1.2] } }, action: { animation: 'anim-slide', object: 'example-sliding-door', also: ['anim-slide-r'] } },
    ],
  },
};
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
