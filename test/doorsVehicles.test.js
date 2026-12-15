// Rigged castle and modern doors, and vehicle interactions pulled out into code (request 2026-12-16).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installFakeDom } from './fakeDom.js';
import {
  DOOR_PRESETS, DOOR_IDS, doorRigDef, doorEventPresets, createDoorState, doorInteract, doorPassable, doorPose, doorHelp,
} from '../src/rig/doors.js';
import {
  VEHICLE_INTERACTION_PRESETS, VEHICLE_INTERACTION_IDS, vehicleInteractionDef, createVehicleState, vehicleInteract,
  vehiclePose, trunkOf, trunkSpace, TRUNK_CAPACITY_KG,
} from '../src/rig/vehicleInteractions.js';
import { normalizeRigDef, dueRigEvents, rigVehicleExample, rigEventPresets } from '../src/rig/rigEvents.js';
import { OBJECT_EXAMPLES } from '../src/objects/examples.js';
import { saveDesign } from '../src/objects/library.js';
import { ModelStore } from '../src/editor/modelStore.js';
import { mountRigEventsPanel } from '../src/rig/rigEventsPanel.js';

const memStorage = () => {
  const m = new Map();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) };
};

installFakeDom();

test('five rigged door presets: animations, events and the example objects of pieces', async () => {
  assert.deepEqual(DOOR_IDS, ['castleGate', 'drawbridge', 'portcullis', 'glassDoor', 'slidingDoor']);
  const S = new ModelStore();
  for (const id of DOOR_IDS) {
    const P = DOOR_PRESETS[id];
    const D = doorRigDef(id);
    assert.deepEqual(D, normalizeRigDef(D));
    assert.equal(D.object, P.object);
    assert.ok(D.animations.length >= 3, id);
    assert.ok(D.events.length >= 2, id);
    assert.ok(dueRigEvents(D, { keys: ['E'] }).length >= 1, `${id}: E does something`);
    assert.ok(doorHelp(id).actions.length >= 3, id);
    // the object exists, is saved with its pieces and their names match the door preset
    const X = OBJECT_EXAMPLES.find((e) => e.id === P.object);
    assert.ok(X, P.object);
    const E = await saveDesign(S, X.mesh(), { name: X.name, tags: X.tags });
    assert.deepEqual(E.pieces.map((p) => p.name).sort(), [...P.pieces].sort(), id);
  }
  assert.equal(Object.keys(doorEventPresets()).length, 5);
});

test('castle gate: 2 agents push it; the wooden beam holds it shut until the agents take it off', () => {
  let st = createDoorState('castleGate');
  assert.equal(st.beam, false);
  // one agent is not enough
  let r = doorInteract(st, 'press', { agents: 1 });
  assert.equal(r.ok, false);
  assert.match(r.message, /2 agents/);
  assert.equal(r.state.open, 0);
  // two agents open it
  r = doorInteract(st, 'press', { agents: 2 });
  assert.equal(r.ok, true);
  assert.equal(r.state.open, 1);
  assert.equal(r.clip, 'leafSwing');
  st = r.state;
  assert.equal(doorPassable(st), true);
  assert.equal(doorInteract(st, 'walk').ok, true);
  // they close it and put the beam across
  st = doorInteract(st, 'press', { agents: 2 }).state;
  assert.equal(st.open, 0);
  assert.equal(doorInteract(st, 'placeBeam', { agents: 1 }).ok, false);
  r = doorInteract(st, 'placeBeam', { agents: 2 });
  assert.equal(r.ok, true);
  assert.equal(r.clip, 'beamPlace');
  st = r.state;
  assert.equal(st.beam, true);
  // the beam blocks the push and the way through
  r = doorInteract(st, 'press', { agents: 3 });
  assert.equal(r.ok, false);
  assert.match(r.message, /beam/);
  assert.equal(doorPassable(st), false);
  // the agents take the beam off and open it again
  assert.equal(doorInteract(st, 'removeBeam', { agents: 1 }).ok, false);
  r = doorInteract(st, 'removeBeam', { agents: 2 });
  assert.equal(r.ok, true);
  st = r.state;
  assert.equal(st.beam, false);
  assert.equal(doorInteract(st, 'press', { agents: 2 }).state.open, 1);
  // the pose: both leaves turn, the beam moves off when it is not across
  const open = doorPose('castleGate', { open: 1, beam: false });
  const L = open.find((p) => p.piece === 'Leaf L');
  const R = open.find((p) => p.piece === 'Leaf R');
  assert.ok(L.rotate[1] < 0 && R.rotate[1] > 0);
  const beamOff = open.find((p) => p.piece === 'Wooden Beam');
  const beamOn = doorPose('castleGate', { open: 0, beam: true }).find((p) => p.piece === 'Wooden Beam');
  assert.notDeepEqual(beamOff.move, beamOn.move);
  assert.ok(beamOff.move[1] > beamOn.move[1], 'the beam lies up and away when removed');
  // the rig definition has the beam signals and the push
  const D = doorRigDef('castleGate');
  assert.equal(dueRigEvents(D, { keys: ['E'] })[0].event.id, 'event-push');
  assert.equal(dueRigEvents(D, { keys: ['E'] })[0].animation.clip, 'pushDoor');
  assert.equal(dueRigEvents(D, { signals: ['beam'] })[0].event.id, 'event-beam-place');
});

test('drawbridge: winch, chains and pulleys move the deck down and up', () => {
  let st = createDoorState('drawbridge');
  let r = doorInteract(st, 'press');
  assert.equal(r.ok, true);
  assert.equal(r.state.open, 0.25);
  assert.equal(r.clip, 'deckLower');
  assert.equal(doorPassable(r.state), false);
  st = r.state;
  // three more quarter turns raise it fully open
  for (let i = 0; i < 3; i++) st = doorInteract(st, 'crank', { turns: 0.25, direction: 1 }).state;
  assert.equal(st.open, 1);
  assert.equal(doorPassable(st), true);
  // pose: deck turned down, chains moved, winch and pulley turned
  const pose = Object.fromEntries(doorPose('drawbridge', st).map((p) => [p.piece, p]));
  assert.ok(pose.Deck.rotate[0] > 1);
  assert.ok(pose.Winch.rotate[0] < 0);
  assert.ok(pose.Pulley.rotate[0] < 0);
  assert.ok(pose['Chain L'].move[1] < 0 && pose['Chain L'].scale[1] > 1);
  // a crank the other way raises the bridge again
  r = doorInteract(st, 'crank', { turns: 1, direction: -1 });
  assert.equal(r.state.open, 0);
  assert.equal(r.state.open, 0);
  const D = doorRigDef('drawbridge');
  assert.equal(dueRigEvents(D, { keys: ['E'] })[0].animation.clip, 'crankWinch');
  assert.equal(dueRigEvents(D, { keys: ['E'] })[0].event.action.also.length, 5);
  assert.equal(dueRigEvents(D, { signals: ['lower'] })[0].event.id, 'event-open');
});

test('portcullis: the iron fence rises and falls on its chains', () => {
  let st = createDoorState('portcullis');
  st = doorInteract(st, 'crank', { turns: 0.5, direction: 1 }).state;
  assert.equal(st.open, 0.5);
  const half = Object.fromEntries(doorPose('portcullis', st).map((p) => [p.piece, p]));
  assert.equal(half.Fence.move[1], 1.1);
  st = doorInteract(st, 'crank', { turns: 0.5, direction: 1 }).state;
  assert.equal(st.open, 1);
  assert.equal(doorPassable(st), true);
  assert.equal(Object.fromEntries(doorPose('portcullis', st).map((p) => [p.piece, p])).Fence.move[1], 2.2);
  // lower it fully again
  st = doorInteract(st, 'crank', { turns: 1, direction: -1 }).state;
  assert.equal(st.open, 0);
  assert.equal(doorPassable(st), false);
  const D = doorRigDef('portcullis');
  assert.equal(dueRigEvents(D, { signals: ['raise'] })[0].animation.target, 'Fence');
});

test('glass door: locked, needs the brass key, then the handle and hinge open it', () => {
  let st = createDoorState('glassDoor');
  assert.equal(st.locked, true);
  let r = doorInteract(st, 'press');
  assert.equal(r.ok, false);
  assert.match(r.message, /locked/);
  r = doorInteract(st, 'unlock', { key: 'wrong-key' });
  assert.equal(r.ok, false);
  assert.equal(r.state.locked, true);
  r = doorInteract(st, 'unlock', { key: 'brass-key' });
  assert.equal(r.ok, true);
  assert.equal(r.clip, 'keyTurn');
  st = r.state;
  assert.equal(st.locked, false);
  r = doorInteract(st, 'press');
  assert.equal(r.ok, true);
  assert.equal(r.state.open, 1);
  assert.equal(r.clip, 'doorSwing');
  st = r.state;
  assert.equal(doorPassable(st), true);
  assert.equal(doorInteract(st, 'enter').ok, false, 'a glass door does not open by walking into it');
  // pose: the leaf turns on its hinge, the handle and keylock turn
  const pose = Object.fromEntries(doorPose('glassDoor', st).map((p) => [p.piece, p]));
  assert.ok(pose.Leaf.rotate[1] < 0);
  assert.ok(pose.Handle.rotate[2] > 0);
  assert.ok(pose.Keylock.rotate[0] > 0);
  // the rig has the unlock signal on the keylock
  const D = doorRigDef('glassDoor');
  assert.equal(dueRigEvents(D, { signals: ['unlock'] })[0].animation.target, 'Keylock');
});

test('sliding door: opens on E or when someone walks up; the panels slide sideways', () => {
  let st = createDoorState('slidingDoor');
  let r = doorInteract(st, 'enter');
  assert.equal(r.ok, true);
  assert.equal(r.state.open, 1);
  assert.equal(r.clip, 'slidePanels');
  st = r.state;
  assert.equal(doorPassable(st), true);
  const pose = Object.fromEntries(doorPose('slidingDoor', st).map((p) => [p.piece, p]));
  assert.ok(pose['Panel L'].move[0] < 0 && pose['Panel R'].move[0] > 0);
  assert.equal(pose['Panel L'].rotate, undefined, 'sliding panels do not turn on hinges');
  r = doorInteract(st, 'press');
  assert.equal(r.state.open, 0);
  assert.equal(doorPassable(r.state), false);
  const D = doorRigDef('slidingDoor');
  assert.equal(dueRigEvents(D, { inArea: () => true })[0].event.id, 'event-enter');
  assert.equal(dueRigEvents(D, { keys: ['E'] })[0].animation.clip, 'openDoor');
});

test('vehicles: entering, driving and getting out as rig definitions and a state machine for car, tank and boat', () => {
  assert.deepEqual(VEHICLE_INTERACTION_IDS, ['car', 'tank', 'boat']);
  // the car definition is the same as rigVehicleExample (kept for the old callers)
  assert.deepEqual(vehicleInteractionDef('car'), rigVehicleExample());
  assert.ok(rigEventPresets().vehicle, 'the vehicle preset is still there');
  for (const kind of VEHICLE_INTERACTION_IDS) {
    const D = vehicleInteractionDef(kind);
    assert.deepEqual(D, normalizeRigDef(D));
    assert.ok(D.animations.some((a) => a.clip.startsWith('enter') || a.clip === 'climbIn' || a.clip === 'boardBoat'), kind);
    assert.ok(D.animations.some((a) => a.loop), `${kind}: driving loops`);
    assert.ok(dueRigEvents(D, { keys: ['F'] }).length >= 1, kind);
  }
  // car: press F opens the doors, enter sits, drive drives, step moves it, leave gets out
  let st = createVehicleState('car');
  assert.equal(st.mode, 'near');
  let r = vehicleInteract(st, 'enter');
  assert.equal(r.ok, false, 'the door must be opened first');
  r = vehicleInteract(st, 'press');
  assert.equal(r.ok, true);
  assert.equal(r.clip, 'doorOpen');
  assert.equal(r.state.doorOpen, true);
  st = r.state;
  r = vehicleInteract(st, 'enter');
  assert.equal(r.ok, true);
  assert.equal(r.state.mode, 'seated');
  assert.equal(r.clip, 'enterCar');
  st = r.state;
  r = vehicleInteract(st, 'drive');
  assert.equal(r.ok, true);
  assert.equal(r.state.mode, 'driving');
  assert.equal(r.clip, 'driveCar');
  st = r.state;
  r = vehicleInteract(st, 'step', { dt: 0.1, throttle: 1, steer: 0.5 });
  assert.ok(r.state.speed > 0, 'the car moves forward');
  assert.ok(Math.abs(r.state.heading) > 0, 'steering turns the heading');
  st = r.state;
  r = vehicleInteract(st, 'leave');
  assert.equal(r.ok, true);
  assert.equal(r.state.mode, 'near');
  assert.equal(r.state.speed, 0);
  assert.equal(r.state.doorOpen, true);
  assert.equal(r.clip, 'leaveCar');
  assert.equal(vehicleInteract(r.state, 'step', { dt: 0.1, throttle: 1 }).state.speed, r.state.speed, 'out of the car it does not move');
  // tank: hatch opens (doorOpen), climbs in, drives, climbs out
  let tn = createVehicleState('tank');
  tn = vehicleInteract(tn, 'press').state;
  tn = vehicleInteract(tn, 'enter').state;
  assert.equal(tn.mode, 'seated');
  tn = vehicleInteract(tn, 'drive').state;
  assert.equal(tn.mode, 'driving');
  assert.equal(vehicleInteract(tn, 'leave').clip, 'climbOut');
  // boat: no doors, step aboard and row
  let b = createVehicleState('boat');
  let rb = vehicleInteract(b, 'enter');
  assert.equal(rb.ok, true);
  assert.equal(rb.clip, 'boardBoat');
  rb = vehicleInteract(rb.state, 'drive');
  assert.equal(rb.ok, true);
  assert.equal(rb.clip, 'rowBoat');
  assert.equal(vehicleInteract(rb.state, 'leave').state.mode, 'near');
});

test('the car trunk: the lid opens and shuts; objects and agents go in and are dragged out', () => {
  const P = VEHICLE_INTERACTION_PRESETS.car;
  assert.equal(P.pieces.trunk, 'Trunk', 'the car trunk is a piece (besides the Doors)');
  const D = vehicleInteractionDef('car');
  assert.ok(D.animations.some((a) => a.target === 'Trunk' && a.clip === 'trunkOpen'));
  assert.ok(D.animations.some((a) => a.target === 'agent' && a.clip === 'putInTrunk'));
  assert.ok(D.animations.some((a) => a.target === 'agent' && a.clip === 'takeFromTrunk'));
  assert.equal(dueRigEvents(D, { keys: ['T'] })[0].event.id, 'event-car-trunk');

  let st = createVehicleState('car');
  assert.equal(st.trunkOpen, 0);
  assert.deepEqual(st.trunkContents, []);
  // cannot put in while shut
  assert.equal(vehicleInteract(st, 'putIn', { item: 'rifle-exp' }).ok, false);
  // the lid lifts (T) and shuts again
  let r = vehicleInteract(st, 'openTrunk');
  assert.equal(r.ok, true);
  assert.equal(r.clip, 'trunkOpen');
  st = r.state;
  assert.equal(st.trunkOpen, 1);
  assert.deepEqual(st.trunkContents, []);
  const poseOpen = Object.fromEntries(vehiclePose(st).map((p) => [p.piece, p]));
  assert.ok(poseOpen.Trunk.rotate[0] < -0.9, 'the lid lifts at the back');
  // put an object in
  r = vehicleInteract(st, 'putIn', { item: 'rifle-exp', kg: 4 });
  assert.equal(r.ok, true);
  assert.equal(r.clip, 'putInTrunk');
  st = r.state;
  assert.deepEqual(trunkOf(st).contents.map((c) => c.id), ['rifle-exp']);
  assert.equal(trunkSpace(st, 10).used, 4);
  assert.equal(trunkSpace(st, TRUNK_CAPACITY_KG).ok, false, 'over capacity');
  // too heavy
  assert.equal(vehicleInteract(st, 'putIn', { item: 'anvil', kg: 500 }).ok, false);
  assert.equal(vehicleInteract(st, 'putIn', { item: 'anvil', kg: 500 }).state.trunkContents.length, 1);
  // too big
  assert.equal(vehicleInteract(st, 'putIn', { item: 'sofa', fits: false }).ok, false);
  // put an agent in: the car does not drive with someone in the trunk
  r = vehicleInteract(st, 'putIn', { agent: 'bob', kind: 'agent' });
  assert.equal(r.ok, true);
  assert.equal(r.clip, 'climbIntoTrunk');
  st = r.state;
  assert.equal(trunkOf(st).contents.length, 2);
  let seated = vehicleInteract(st, 'press').state;
  seated = vehicleInteract(seated, 'enter').state;
  assert.equal(vehicleInteract(seated, 'drive').ok, false, 'no driving with an agent in the trunk');
  // drag the agent out first (by id), then the object (last in)
  r = vehicleInteract(seated, 'takeOut', { item: 'bob' });
  assert.equal(r.ok, true);
  assert.equal(r.clip, 'climbOutOfTrunk');
  seated = r.state;
  r = vehicleInteract(seated, 'takeOut');
  assert.equal(r.ok, true);
  assert.equal(r.clip, 'takeFromTrunk');
  assert.equal(trunkOf(r.state).contents.length, 0);
  // now it can drive: shut the lid first (it does not drive with the lid open), then seat the agent
  seated = r.state;
  seated = vehicleInteract(seated, 'closeTrunk').state;
  assert.equal(vehicleInteract(seated, 'drive').ok, true);
  // driving blocks opening the trunk
  const driving = vehicleInteract(seated, 'drive').state;
  assert.equal(driving.mode, 'driving');
  assert.equal(vehicleInteract(driving, 'openTrunk').ok, false);
  // something sticking out stops the lid shutting (needs the lid open again)
  let back = vehicleInteract(vehicleInteract(driving, 'stop').state, 'leave').state;
  back = vehicleInteract(back, 'openTrunk').state;
  assert.equal(back.trunkOpen, 1);
  r = vehicleInteract(back, 'putIn', { item: 'ladder', stickingOut: true });
  assert.equal(r.ok, true);
  assert.equal(vehicleInteract(r.state, 'closeTrunk').ok, false);
  r = vehicleInteract(r.state, 'takeOut', { item: 'ladder' });
  assert.equal(r.ok, true);
  r = vehicleInteract(r.state, 'closeTrunk');
  assert.equal(r.ok, true);
  assert.equal(r.clip, 'trunkClose');
  assert.equal(r.state.trunkOpen, 0);
  const poseShut = Object.fromEntries(vehiclePose(r.state).map((p) => [p.piece, p]));
  assert.equal(poseShut.Trunk.rotate[0], 0);
  // tank and boat have no trunk
  assert.equal(vehicleInteract(createVehicleState('tank'), 'openTrunk').ok, false);
  assert.equal(vehicleInteract(createVehicleState('boat'), 'putIn', { item: 'x' }).ok, false);
});

test('the rig events panel lists the five door presets and can test their interactions', () => {
  const S = memStorage();
  const host = document.createElement('div');
  document.body.append(host);
  const P = mountRigEventsPanel({ host, storage: S });
  P.openPreset('castleGate');
  assert.equal(P.id, 'castleGate');
  assert.equal(P.doorIdOf(), 'castleGate');
  const text = P.panel.textContent;
  assert.match(text, /Door test/);
  assert.match(text, /Push \(E\)/);
  // 1 agent cannot push; 2 agents open it
  let r = P.testDoor('press', { agents: 1 });
  assert.equal(r.ok, false);
  assert.match(P.status, /2 agents/);
  r = P.testDoor('press', { agents: 2 });
  assert.equal(r.ok, true);
  r = P.testDoor('placeBeam', { agents: 2 });
  assert.equal(r.ok, false, 'open gate: close it first');
  P.testDoor('press', { agents: 2 });
  assert.equal(P.testDoor('placeBeam', { agents: 2 }).state.beam, true);
  assert.equal(P.testDoor('press', { agents: 2 }).ok, false, 'the beam blocks it');
  assert.equal(P.testDoor('removeBeam', { agents: 2 }).state.beam, false);
  assert.match(P.panel.textContent, /no beam/);
  // the glass door: unlock with the key through the panel
  P.openPreset('glassDoor');
  assert.match(P.panel.textContent, /Unlock \(key\)/);
  assert.equal(P.testDoor('press', {}).ok, false);
  assert.equal(P.testDoor('unlock', { key: 'brass-key' }).ok, true);
  assert.equal(P.testDoor('press', {}).state.open, 1);
  // the sliding door: walk up opens it, walk through works
  P.openPreset('slidingDoor');
  assert.equal(P.testDoor('enter', {}).state.open, 1);
  assert.equal(P.testDoor('walk', {}).ok, true);
  // drawbridge and portcullis: the winch buttons
  P.openPreset('drawbridge');
  assert.match(P.panel.textContent, /Turn winch \+/);
  assert.equal(P.testDoor('crank', { turns: 0.25, direction: 1 }).state.open, 0.25);
  P.openPreset('portcullis');
  assert.equal(P.testDoor('crank', { turns: 1, direction: 1 }).state.open, 1);
  // the preset exists in the saved rigs and the events still test
  assert.ok(P.rigs.portcullis);
  assert.match(P.testEvent('event-crank'), /plays/);
});
