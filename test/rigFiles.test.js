// PLAN3 GR (`rigFiles`): the per-item rigs are files (public/examples/rigs/<name>.rig.json) attached to their
// 📦 library objects; the code in src/rig is their driver. The files read and checked; the drivers' tables are
// the files'; a file kept in the browser is read in place of the built-in; joints driven from a state (FEAT-176),
// allocation-free; the skeleton edited (FEAT-175); the workbench's rig file, acts and transport (FEAT-171); the
// container terminal's cranes and the film camera on their rig files.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, existsSync } from 'node:fs';
import { installFakeDom } from './fakeDom.js';
import {
  BUILTIN_RIG_FILES, RIG_FILE_NAMES, readRigFile, rigFileText, rigFile, rigOf, keepRigFile, keptRigFile, forgetRigFile,
  withRigEdits, rigsOfObject, rigFileOfItem, compileJoints, jointsPose, actLabels,
} from '../src/rig/rigFiles.js';
import { normalizeSkeleton, addBone, updateBone, removeBone, setIK, skeletonFromJoints, jointsFromSkeleton, chainTo, skeletonOutline } from '../src/rig/rigSkeleton.js';

const DIR = new URL('../public/examples/rigs/', import.meta.url);
/** (the fake DOM's querySelector reads data- from dataset: el() sets attributes) */
const findAttr = (n, k, v) => (n.getAttribute?.(k) === v ? n : [...(n.children ?? [])].reduce((a, c) => a ?? findAttr(c, k, v), null));
const memStorage = () => {
  const m = new Map();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), m };
};

test('every rig file reads, is listed in the folder\'s index, and names a 📦 library object that is there', () => {
  const files = readdirSync(DIR).filter((f) => f.endsWith('.rig.json')).map((f) => f.replace(/\.rig\.json$/, '')).sort();
  assert.deepEqual([...RIG_FILE_NAMES].sort(), files, 'each file in public/examples/rigs/ is in its index.json (PLAN3 HH: read by rig/rigFiles.js loadRigFiles)');
  for (const name of RIG_FILE_NAMES) {
    const f = readRigFile(BUILTIN_RIG_FILES[name]);
    assert.equal(f.kind, 'fireSim.rigEvents', name);
    for (const [id, r] of Object.entries(f.rigs)) {
      if (r.object) assert.ok(existsSync(new URL(`../public/library/objects/${r.object}/entry.json`, import.meta.url)), `${name}/${id}: ${r.object}`);
      // (written as the editor writes them: its text read back the same)
    }
    assert.deepEqual(readRigFile(rigFileText(f)), f, `${name}: its text round-trips`);
  }
  assert.throws(() => readRigFile('{"kind":"x","version":1,"rigs":{"a":{}}}'), /Not a rig file/);
  assert.throws(() => readRigFile({ kind: 'fireSim.rigEvents', version: 9, rigs: { a: {} } }), /newer/);
  assert.throws(() => readRigFile({ kind: 'fireSim.rigEvents', version: 1, rigs: {} }), /has its rigs/);
});

test('the drivers read their tables from the files: dragon, phoenix, helicopter, parts, doors, vehicles, beasts, bikes', async () => {
  const { DRAGON_ACTS } = await import('../src/rig/dragonStage.js');
  assert.deepEqual(DRAGON_ACTS, actLabels(rigOf('dragon').acts));
  assert.equal(DRAGON_ACTS.evadeRoll, 'Evade: barrel roll');
  const { PHOENIX_ACTS, PHOENIX_PARAMS, PHOENIX_WEAPONS } = await import('../src/rig/phoenixStage.js');
  assert.equal(PHOENIX_ACTS.rebirth, 'Rise from the ashes');
  assert.equal(PHOENIX_PARAMS.speed.value, 3.4);
  assert.equal(PHOENIX_WEAPONS.blast, 140);
  const { HELI_ACTS, STAGE_TARGETS, TARGET_HP } = await import('../src/rig/heliStage.js');
  assert.equal(HELI_ACTS.fastRope, 'Fast-rope (troops down cables)');
  assert.equal(STAGE_TARGETS.length, 6);
  assert.equal(TARGET_HP, 100);
  const { RIGS, RIG_PART_KINDS, DEFAULT_SEAT, partClip } = await import('../src/rig/rigParts.js');
  assert.deepEqual(RIG_PART_KINDS, ['car', 'suv', 'van', 'tank', 'helicopter', 'boat', 'jet', 'door', 'doorSliding', 'doorDouble', 'gate']);
  assert.ok(Math.abs(RIGS.car.parts.doorFL.open - (-66 * Math.PI) / 180) < 1e-12, 'the car door opens 66°');
  assert.deepEqual(DEFAULT_SEAT.tank, [-0.65, 1.15, -0.65]);
  // (the file's own length, not a copy of it: FEAT-328 made car.getIn a 5.7 s clip in phases)
  assert.equal(partClip('car.getIn').length, rigFile('parts').rigs.car.boarding.getIn.length, 'the boarding clips are the file’s');
  assert.equal(partClip('car.getIn').seatAt, rigFile('parts').rigs.car.boarding.getIn.seatAt);
  assert.equal(partClip('tank.hatchCmdr.open').length, 0.9 * 1.3);
  const { DOOR_PRESETS, doorRigDef } = await import('../src/rig/doors.js');
  assert.deepEqual(Object.keys(DOOR_PRESETS), ['castleGate', 'drawbridge', 'portcullis', 'glassDoor', 'slidingDoor']);
  assert.equal(DOOR_PRESETS.glassDoor.key, 'brass-key');
  assert.equal(doorRigDef('drawbridge').object, 'buildings/parts/drawbridge');
  const { VEHICLE_INTERACTION_PRESETS, vehicleInteractionDef } = await import('../src/rig/vehicleInteractions.js');
  assert.deepEqual(Object.keys(VEHICLE_INTERACTION_PRESETS), ['car', 'tank', 'boat']);
  assert.equal(vehicleInteractionDef('tank').id, 'tankEnter');
  const { ACT_LEN, isGaitId } = await import('../src/rig/beastClips.js');
  assert.equal(ACT_LEN.rear, 3);
  assert.ok(isGaitId('gallop') && !isGaitId('sit'));
  const { LOOK, BIKE_LOD } = await Promise.all([import('../src/rig/bikeKit.js'), import('../src/rig/motorcycleMesh.js')]).then(([a, b]) => ({ ...a, ...b }));
  assert.deepEqual(BIKE_LOD.near, [0, 18, 30]);
  assert.equal(LOOK.chrome.rough, 0.07);
  assert.equal(typeof LOOK.paint, 'function', 'a tinted look takes its colour');
  assert.equal(LOOK.frame().color.getHexString(), '2a2c30');
});

test('a rig file kept in this browser is read in place of the built-in; forgotten, the built-in again', () => {
  const S = memStorage();
  const f = withRigEdits(rigFile('door'), { door: { label: 'My door', animations: [{ id: 'a', name: 'Swing', target: 'Leaf', clip: 'doorOpen', length: 2 }] } });
  assert.equal(f.rigs.door.label, 'My door');
  assert.equal(f.rigs.door.events.length, 2, 'what was not edited is the file’s');
  assert.ok(keepRigFile('door', f, S));
  assert.equal(rigFile('door', S).rigs.door.label, 'My door');
  assert.equal(keptRigFile('door', S).rigs.door.animations[0].length, 2);
  forgetRigFile('door', S);
  assert.equal(rigFile('door', S).rigs.door.label, 'Door');
  // (the rigs of a library object, the rig file of a Rig item)
  assert.deepEqual(rigsOfObject('vehicles/military/tank').map((r) => `${r.file}/${r.id}`).sort(), ['parts/tank', 'tank/tank', 'vehicle/tankEnter']);
  assert.equal(rigFileOfItem('dragon').file, 'dragon');
  assert.deepEqual([rigFileOfItem('vehicles/road/suv').file, rigFileOfItem('vehicles/road/suv').id], ['parts', 'suv'], 'by its library object');
  assert.equal(rigFileOfItem('nothing-at-all'), null);
});

test('FEAT-176: joints from a rig file driven by a state (the bike, the rocket truck); cheap enough each frame', () => {
  const node = () => ({ position: { x: 0, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0 } });
  const N = { steer: node(), rearWheel: node(), frontWheel: node(), cranks: node(), pedalL: node(), pedalR: node() };
  const J = compileJoints(rigOf('motorcycle').joints, N);
  assert.equal(J.length, 6, 'the stand is left to its rule');
  jointsPose(J, { steer: 0.3, bk: { spin: 2, crank: 1.5 } });
  assert.equal(N.steer.rotation.y, 0.3);
  assert.equal(N.rearWheel.rotation.z, -2);
  assert.equal(N.frontWheel.rotation.z, -2);
  assert.equal(N.cranks.rotation.z, -1.5);
  assert.equal(N.pedalL.rotation.z, 1.5);
  jointsPose(J, { spinR: 3, spinF: 4 });
  assert.equal(N.rearWheel.rotation.z, -3, 'the next drive when the first is not there');
  assert.equal(N.frontWheel.rotation.z, -4);
  assert.equal(N.steer.rotation.y, 0, 'its rest when none');
  const T = { turntable: node(), cradle: node() };
  const R = compileJoints(rigOf('rocket-truck').joints, T);
  jointsPose(R, { rl: { pod: 0.5, el: 0.8 } });
  assert.deepEqual([T.turntable.rotation.y, T.cradle.rotation.z], [0.5, 0.8]);
  // a slide from where it was built, within its limits
  const s = node();
  s.position.y = 2;
  const L = compileJoints({ s: { type: 'slide', axis: 'y', drive: 'h', max: 1 } }, { s });
  jointsPose(L, { h: 5 });
  assert.equal(s.position.y, 3);
  // (per frame: 100 machines of 6 joints)
  const many = Array.from({ length: 100 }, () => compileJoints(rigOf('motorcycle').joints, { steer: node(), rearWheel: node(), frontWheel: node(), cranks: node(), pedalL: node(), pedalR: node() }));
  const st = { steer: 0.1, bk: { spin: 1, crank: 1 } };
  const t0 = performance.now();
  for (let f = 0; f < 600; f++) for (const m of many) jointsPose(m, st);
  const per = (performance.now() - t0) / 600;
  assert.ok(per < 0.5, `100 machines' joints a frame: ${per.toFixed(3)} ms`);
});

test('FEAT-175: a skeleton made and adapted: bones added, renamed, re-parented, deleted; IK chains; back to joints', () => {
  let S = skeletonFromJoints(rigOf('tank').joints);
  assert.deepEqual(S.bones.map((b) => [b.name, b.parent]), [['turret', null], ['gun', 'turret'], ['recoil', 'gun']]);
  S = addBone(S, { name: 'periscope', parent: 'turret', pivot: [-0.5, 1.05, -0.65], axis: 'y' });
  S = addBone(S, { name: 'periscope', parent: 'turret' });
  assert.ok(S.bones.some((b) => b.name === 'periscope2'), 'a name made unique');
  S = updateBone(S, 'gun', { name: 'mainGun', min: -0.1, max: 0.35 });
  assert.equal(S.bones.find((b) => b.name === 'recoil').parent, 'mainGun', 'the child follows the rename');
  S = setIK(S, { end: 'recoil' });
  assert.deepEqual(S.ik[0].chain, ['turret', 'mainGun']);
  assert.deepEqual(chainTo(S, 'recoil', 1), ['mainGun']);
  S = removeBone(S, 'mainGun');
  assert.equal(S.bones.find((b) => b.name === 'recoil').parent, 'turret', 'children to the deleted bone’s parent');
  assert.deepEqual(S.ik[0].chain, ['turret']);
  // (a loop broken; a parent not there: the root)
  const L = normalizeSkeleton({ bones: [{ name: 'a', parent: 'b' }, { name: 'b', parent: 'a' }, { name: 'c', parent: 'zz' }] });
  assert.ok(L.bones.some((b) => !b.parent) && L.bones.find((b) => b.name === 'c').parent === null);
  // back as the file's joints: their own values (rate, travel) kept
  const J = jointsFromSkeleton(S, rigOf('tank').joints);
  assert.equal(J.turret.rate, rigOf('tank').joints.turret.rate);
  assert.equal(J.recoil.type, 'slide');
  assert.equal(J.recoil.parent, 'turret');
  assert.ok(skeletonOutline(S).some((l) => /^ {2}recoil/.test(l)));
});

test('the terminal’s cranes and carriers and the film camera are their rig files', async () => {
  const { TERMINAL, CRANE_JOINTS } = await import('../src/world/transport/port/terminal.js');
  const C = rigOf('cranes', 'stsCrane');
  assert.equal(TERMINAL.crane.gantry, C.joints.gantry.motion);
  // (the hoists' speeds are their motor tracks' now, FEAT-201: test/terminalLifts.test.js)
  assert.equal(C.forces.hoistEmpty.tracks[0].keys[0][1] * C.forces.hoistEmpty.tracks[0].arm, 2.2);
  assert.equal(TERMINAL.crane.hoist.a, 0.6);
  assert.equal(TERMINAL.crane.lock, 4);
  assert.equal(TERMINAL.carrier.vLoad, 6);
  assert.deepEqual(Object.keys(CRANE_JOINTS).sort(), ['tz', 'x', 'ys']);
  const { MOVES, SUBJECTS, cameraClipParams } = await import('../src/cinema/rig.js');
  assert.deepEqual(MOVES, ['static', 'keys', 'path', 'dolly', 'truck', 'crane', 'orbit', 'follow', 'track']);
  assert.ok(SUBJECTS.includes('dragon'));
  assert.deepEqual(cameraClipParams('craneUp', { fov: 40 }), { fov: 40, move: 'crane', travel: 8, duration: 10, moveEase: 'easeInOut' });
  assert.equal(cameraClipParams('nope'), null);
});

test('FEAT-171 / 175: the workbench opens and saves the item’s rig file, plays its acts, has a transport, edits its skeleton', async () => {
  installFakeDom();
  const { mountRigWorkbenchPanel } = await import('../src/rig/rigWorkbenchPanel.js');
  const storage = memStorage();
  const acts = [];
  const plays = [];
  const P = mountRigWorkbenchPanel({ storage, itemId: 'door', onAct: (id) => (acts.push(id), true), onPlay: (a, T) => plays.push([a?.id, T.t]) });
  P.show('animations', 'door');
  P.loadFromFile();
  assert.equal(P.curRig().animations.length, 4, 'the door file’s animations');
  P.addAnimation({ name: 'Kick it open', target: 'Leaf', clip: 'kick', length: 0.5 });
  const f = await P.saveToFile({ download: false });
  assert.equal(f.rigs.door.animations.at(-1).name, 'Kick it open');
  assert.equal(keptRigFile('door', storage).rigs.door.animations.length, 5, 'kept in this browser');
  // the transport
  P.playAnimation('anim-door-open');
  P.tickTransport(0.5);
  assert.ok(Math.abs(P.transport.t - 0.5) < 1e-9);
  P.tickTransport(2);
  assert.equal(P.transport.playing, false, 'stopped at its end (not looped)');
  assert.equal(P.transport.t, 1.2);
  assert.ok(plays.length >= 3);
  // the dragon's acts from its file
  P.setItem('dragon', 'dragon');
  assert.equal(P.acts().length, Object.keys(actLabels(rigOf('dragon').acts)).length);
  assert.equal(P.playAct('fly'), 'Fly');
  assert.deepEqual(acts, ['fly']);
  P.render();
  assert.ok(findAttr(P.panel, 'data-id', 'wbActs'), 'the acts drawn');
  // the tank's skeleton from its file's joints, edited, saved back as joints
  P.setItem('tank', 'tank');
  P.openSection('skeleton');
  assert.deepEqual(P.skeleton().bones.map((b) => b.name), ['turret', 'gun', 'recoil']);
  P.addBone({ name: 'mg', parent: 'turret', axis: 'y', pivot: [0.2, 0.9, 0.4] });
  P.updateBone('gun', { max: 0.35 });
  P.setIK({ end: 'recoil' });
  assert.equal(P.curRig().joints.mg.parent, 'turret');
  assert.equal(P.curRig().joints.gun.max, 0.35);
  // (FEAT-381: the full bone table folded under ▸ All bones; the bone picker up front)
  assert.ok(findAttr(P.panel, 'data-id', 'wbBonePick'), 'the bone picker up front');
  P.skeletonFold('bones', true);
  assert.ok(findAttr(P.panel, 'data-bone', 'mg'), 'the bone drawn');
  const t = await P.saveToFile({ download: false });
  assert.equal(t.rigs.tank.joints.turret.rate, rigOf('tank').joints.turret.rate, 'its own values kept');
  assert.equal(t.rigs.tank.skeleton.ik[0].end, 'recoil');
});

test('the Rig events panel opens a rig file, saves it back, imports one, and resets to the built-in', async () => {
  installFakeDom();
  const { mountRigEventsPanel } = await import('../src/rig/rigEventsPanel.js');
  const storage = memStorage();
  const P = mountRigEventsPanel({ storage });
  P.openRigFile('doors');
  assert.equal(P.id, 'castleGate');
  assert.equal(P.fileOf.drawbridge, 'doors');
  P.addAnimation?.({ name: 'Creak', target: 'Leaf L', clip: 'creak', length: 0.8 });
  const f = await P.saveRigFile('doors', { download: false });
  assert.ok(f.rigs.castleGate.animations.some((a) => a.name === 'Creak'));
  assert.equal(f.rigs.castleGate.agents, 2, 'the driver’s rules kept');
  assert.ok(keptRigFile('doors', storage));
  const text = rigFileText({ kind: 'fireSim.rigEvents', version: 1, rigs: { lift: { id: 'lift', label: 'Lift', animations: [], events: [] } } });
  P.importRigFile(text, 'lift.rig.json');
  assert.equal(P.id, 'lift');
  assert.ok(P.fileNames().includes('lift'));
  P.resetRigFile('doors');
  assert.equal(keptRigFile('doors', storage), null);
});

test('walk: a placed 📦 object operated through its rig file (the door swings, the crate is picked up, the glass door wants its key)', async () => {
  const { initRigObjects, rigObjectNear, operateRigObject, stepRigObjects } = await import('../src/player/rigOperate.js');
  const at = (id, x, z) => ({ rec: { type: 'imported', params: { id }, x, z } });
  const w = { h: 0.25, objectTree: [at('buildings/parts/door', 5, 5), at('props/pickups/health-crate', 20, 5), at('buildings/parts/glass-door', 40, 5), { rec: { type: 'wall', x: 0, z: 0 } }] };
  const L = initRigObjects(w);
  assert.deepEqual(L.map((o) => `${o.file}/${o.id}`), ['door/door', 'health-crate/healthCrate', 'doors/glassDoor']);
  assert.equal(rigObjectNear(w, [30, 0.25, 5]), null, 'none within reach');
  const door = rigObjectNear(w, [5.5, 0.25, 5.8]);
  const r = operateRigObject(w, door, { key: 'E' });
  assert.ok(r.ok);
  assert.deepEqual(r.plays.map((a) => a.id), ['anim-agent-open', 'anim-handle', 'anim-door-open']);
  stepRigObjects(w, 0.6);
  assert.ok(Math.abs(door.pose.Leaf.u - 0.5) < 1e-9, 'the leaf half way through its swing');
  stepRigObjects(w, 2);
  assert.equal(door.playing.length, 0, 'all done');
  assert.equal(door.pose.Leaf.u, 1);
  // the crate: the agent gets +25 health (capped), the crate goes when the pickup is done
  const crate = rigObjectNear(w, [20, 0.25, 5.5]);
  const c = operateRigObject(w, crate, { agent: { health: 60, maxHealth: 100 } });
  assert.equal(c.applied.agent.health, 85);
  assert.match(c.said, /health \+25/);
  stepRigObjects(w, 1);
  assert.equal(crate.hidden, true);
  assert.equal(rigObjectNear(w, [20, 0.25, 5.5]), null, 'gone');
  // the glass door: by its rules (rig/doors.js), locked until its key
  const glass = rigObjectNear(w, [40, 0.25, 5.5]);
  const g = operateRigObject(w, glass, {});
  assert.equal(g.ok, glass.door.locked ? false : true);
});
