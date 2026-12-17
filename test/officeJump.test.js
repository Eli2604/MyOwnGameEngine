// The office movie's jumps and holds, its stand-ins' light, its helicopter and its van (src/office/,
// src/intro/filmHold.js, src/render/heliMesh.js, src/render/carShape.js): a jump to a beat's moment
// lands on it (the beat held while it is played on to it, its shots cut on the film's own events),
// the film held while its place comes in, the stand-ins no brighter than the lit things round them,
// the helicopter a model of its parts, the van's cab open behind its glass.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { makeOfficeStage } from '../src/office/officeStage.js';
import { OfficeDirector, seeded } from '../src/office/officeMovie.js';
import { OFFICE_SCRIPT } from '../src/office/officeScript.js';
import { OFFICE_PLACE, MOTORWAY_PLACE, OFFICE } from '../src/office/officeScene.js';
import { FilmHold } from '../src/intro/filmHold.js';
import { IntroPlayer } from '../src/intro/introPlayer.js';
import { standInScale } from '../src/render/asyncCompile.js';
import { buildHeliMesh, poseHeli, rotorLook, HELI_OBJECT } from '../src/render/heliMesh.js';
import { loadObjectFiles } from '../src/render/objectFiles.js';
import { fileModel } from '../src/render/fileModels.js';
import { pngSize } from '../src/objects/materialLayers.js';
import { DOOR, HELI } from '../src/ai/helicopter.js';
import { shapedGeometry, SHAPED_OBJECTS } from '../src/render/carShape.js';
import { carShapeOf } from '../src/sim/carShape.js';
import { simSource } from '../src/sim/rng.js';

const finite = (a) => Array.isArray(a) && a.every(Number.isFinite);

/** A director over a fresh stage, Math.random seeded as the film's (restored after). */
function director() {
  const stage = makeOfficeStage();
  const I = new OfficeDirector(stage, { script: OFFICE_SCRIPT });
  const step = (dt) => stage.sim(stage.current()).step(dt);
  return { I, stage, step };
}
function seededRun(fn) {
  const rnd = Math.random;
  const gen = seeded(1990);
  Math.random = gen;
  const simGen = simSource(gen); // (the simulation's stream from the same generator: the film as before, sim/rng.js)
  try {
    return fn();
  } finally {
    Math.random = rnd;
    simGen.restore();
  }
}
/** Where the jump landed, and the picture there. */
function landed(I) {
  const S = I.shotNow();
  const f = I.frame(0.2);
  return { beat: I.beat?.id, key: S?.shot?.key ?? null, local: S?.local ?? -1, f };
}
function assertMoment(I, beat, key, what) {
  const L = landed(I);
  assert.equal(L.beat, beat, `${beat}/${key}: still in ${beat} (landed in ${L.beat})`);
  assert.equal(L.key, key, `${beat}/${key}: its shot on (${L.key})`);
  assert.ok(L.local >= 1 && L.local < 6, `${beat}/${key}: ${L.local.toFixed(1)} s into its shot`);
  assert.ok(L.f.pos && L.f.target && finite(L.f.pos) && finite(L.f.target) && L.f.black < 1, `${beat}/${key}: a picture`);
  if (what) what(I, L);
  return L;
}

test('a jump to each beat’s key moment lands on it: its shot on, what it is of happening (the beat held while it is played on to it)', () => {
  seededRun(() => {
    const { I, step } = director();
    const hdist = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);
    // the motorway: the wipers going, the van at speed
    I.jump('motorway', 'wipers', step);
    assertMoment(I, 'motorway', 'wipers', (I) => {
      const c = I.car('van');
      assert.ok(Math.abs(c.u) > 15 && c.winter?.wipers, 'the van at speed, its wipers on');
    });
    // the arrival: the van coming in, then the doors as it stops (on its own event)
    I.jump('arrival', 'vanIn', step);
    assertMoment(I, 'arrival', 'vanIn');
    I.playTo('doors', step);
    assertMoment(I, 'arrival', 'doors', (I) => assert.ok(I.saw('vanArrived'), 'the van has stopped'));
    // the heli comes in
    I.jump('heliCall', 'heliIn', step);
    assertMoment(I, 'heliCall', 'heliIn', (I) => assert.ok(I.heli(), 'the helicopter there'));
    // the roof: each of its moments when the world gets to it (the ropes, the breaker, the swing, the glass)
    I.jump('roof', 'breaker', step);
    assertMoment(I, 'roof', 'breaker', (I) => {
      const a1 = I.man('a1');
      assert.ok(a1.rope && a1.p[0] < OFFICE.at(-12, 0, 0)[0] + 0.5, `Hawk one on his rope at the facade (x ${a1.p[0].toFixed(1)})`);
      assert.ok(!I.saw('glass:breaker'), 'the glass not gone yet');
    });
    I.playTo('swing', step);
    assertMoment(I, 'roof', 'swing', (I) => assert.ok(I.saw('breakerSet') && !I.saw('in:a2'), 'the breaker set, two not in yet'));
    I.playTo('glassIn', step);
    assertMoment(I, 'roof', 'glassIn', (I) => assert.ok(I.saw('glass:swing'), 'his pane broken'));
    // jumped past the roof's own end (it ends on the men inside): still the roof
    I.jump('roof', 40, step);
    assert.equal(I.beat.id, 'roof', 'a jump to 40 s of the roof stays in the roof (its early end held)');
    // upstairs: the throw
    I.jump('upstairs', 'throw', step);
    assertMoment(I, 'upstairs', 'throw', (I) => assert.ok(I.saw('melee:cross') || I.saw('melee:hook'), 'the blows'));
    // the car park: the laser, then the charge and the smoke as the charge goes (its events)
    I.jump('carPark', 'laser', step);
    assertMoment(I, 'carPark', 'laser', (I) => assert.ok(I.saw('laserMarked')));
    I.playTo('charge', step);
    assertMoment(I, 'carPark', 'charge', (I) => {
      assert.ok(I.saw('powerCut') && I.saw('chargeSet') && !I.saw('breach'), 'the power cut, the charge on, not blown yet');
      assert.ok(hdist(I.man('b2').p, [40.6, 0, 17]) < 3, 'two at the door');
    });
    I.playTo('smoke', step);
    assertMoment(I, 'carPark', 'smoke', (I) => assert.ok(I.saw('breach'), 'blown'));
    // the lab: the mask
    I.jump('lab', 'mask', step);
    assertMoment(I, 'lab', 'mask', (I) => assert.ok(I.saw('gasReleased'), 'the gas in'));
  });
});

test('a jump again to the same beat finds it as it was: the car park’s charge not blown before its time', () => {
  seededRun(() => {
    const { I, step } = director();
    I.jump('carPark', 'charge', step);
    assert.ok(I.saw('chargeSet') && !I.saw('breach'));
    I.jump('carPark', 'charge', step);
    assert.equal(landed(I).key, 'charge');
    assert.ok(!I.saw('breach'), 'the charge of the jump before taken away (it does not blow the moment the beat starts)');
    // past the roof and back to its insert: only the new helicopter's men, down its ropes
    I.jump('upstairs', 'doorFire', step);
    I.jump('roof', 'downRope', step);
    assert.equal(landed(I).key, 'downRope', 'the men fast-roping again');
  });
});

test('the film is held while its place comes in: after a jump, and when it moves from the motorway to the office', () => {
  let t = 0;
  const H = new FilmHold({ now: () => t * 1000 });
  H.start('jump', { max: 30 });
  assert.equal(H.update(false), true);
  t = 5;
  assert.equal(H.update(true), true, 'one ready frame is not enough');
  assert.equal(H.update(true), false, 'two in a row: on');
  H.start('place', { max: 20 });
  t = 26;
  assert.equal(H.update(false), false, 'never ready: on after its most');
  assert.equal(H.log.at(-1).how, 'timeout');
  H.start('jump', { still: true });
  t = 999;
  assert.equal(H.update(true), true, 'a still waits for resume');
  H.release('resume');
  assert.equal(H.held, false);

  // the player: the film's switch of place held till the scene says it is in
  seededRun(() => {
    const { I, stage, step } = director();
    I.jump('motorway', 31.6, step);
    let ready = false;
    const P = new IntroPlayer({ held: () => false, ready: () => ready, view: {} });
    P.I = I;
    P.hear = () => {};
    P.light = null;
    assert.equal(stage.current(), MOTORWAY_PLACE);
    for (let k = 0; k < 8 && stage.current() === MOTORWAY_PLACE; k++) P.frame(0.1);
    assert.equal(stage.current(), OFFICE_PLACE, 'into the office');
    const t0 = I.t;
    for (let k = 0; k < 10; k++) P.frame(0.1);
    assert.ok(P.holding, 'held while the office comes in');
    assert.ok(I.t - t0 < 0.15, `the film waits (${(I.t - t0).toFixed(2)} s on)`);
    ready = true;
    for (let k = 0; k < 3; k++) P.frame(0.1);
    assert.ok(!P.holding, 'on once it is in');
    for (let k = 0; k < 5; k++) P.frame(0.1);
    assert.ok(I.t - t0 > 0.3, 'and the film goes on');
  });
});

test('the stand-ins (programs still compiling) no brighter than what is lit round them: at dusk in the rain after a place switch', () => {
  // a figure's material: white, its colour in its texture; the office at dusk in the rain (the view's lights)
  const tex = new THREE.DataTexture(new Uint8Array([90, 80, 60, 255]), 1, 1);
  const fig = new THREE.MeshStandardMaterial({ map: tex });
  const plain = new THREE.MeshStandardMaterial({ color: 0x8a8c90 });
  const dusk = { hemi: 1.0, sun: 0.15, env: 0.9 };
  const lit = (L) => (L.hemi + 0.5 * L.sun) / Math.PI + 0.4 * L.env; // (a matt surface's light, as three lights it)
  for (const m of [fig, plain]) {
    const k = standInScale(m, dusk);
    assert.ok(k <= lit(dusk) + 1e-9 && k < 0.75, `no brighter than lit (${k.toFixed(2)})`);
  }
  // the film's exposure after the switch to the office: bounded (a stand-in drawn as bright as lit is
  // then as bright as the lit figure it stands in for: the same exposure never pushes it past it)
  seededRun(() => {
    const { I, step } = director();
    for (const b of ['arrival', 'roof', 'carPark', 'lab']) {
      I.jump(b, 1, step);
      const ev = I.frame(0.2).params.exposure ?? 0;
      assert.ok(ev >= -1 && ev <= 1.5, b + ': exposure ' + ev + ' EV');
    }
  });
  // night and day: within reason
  assert.ok(standInScale(plain, { hemi: 0.4, sun: 0, env: 0.1 }) < 0.2, 'dark at night');
  assert.ok(standInScale(plain, { hemi: 1.2, sun: 2.4, env: 1 }) > 0.5, 'bright by day');
});

test('the helicopter is its file’s pieces: a lofted fuselage open at its doors, glazed cockpit, its panel texture and bump, engines, rotors that blur at speed', async () => {
  await loadObjectFiles([HELI_OBJECT]);
  const m = buildHeliMesh({ color: '#3b4136' });
  const P = m.parts;
  for (const k of ['fuselage', 'glass', 'doors', 'engines', 'rotor', 'blades', 'disc', 'tail', 'tailRotor', 'tailBlades', 'tailDisc', 'skids']) assert.ok(P[k], `its ${k}`);
  assert.equal(P.blades.length, HELI.blades);
  assert.ok(P.doors.L && P.doors.R);
  // the skin (its painted region, textured): no face in the door openings (the men seen inside)
  m.group.updateMatrixWorld(true);
  const skin = m.model.meshesOf('Fuselage').filter((x) => x.visible && x.material.map);
  assert.ok(skin.length, 'the skin painted with its panels (its map)');
  let inDoor = 0;
  for (const x of skin) {
    const pos = x.geometry.attributes.position.array, ix = x.geometry.index.array;
    for (let k = 0; k < ix.length; k += 3) {
      const c = [0, 1, 2].map((a) => (pos[ix[k] * 3 + a] + pos[ix[k + 1] * 3 + a] + pos[ix[k + 2] * 3 + a]) / 3);
      if (c[0] > DOOR.opening[0] + 0.05 && c[0] < DOOR.opening[1] - 0.05 && c[1] > HELI.floor + 0.1 && c[1] < 2.2 && Math.abs(c[2]) > 0.6) inDoor++;
    }
  }
  assert.equal(inDoor, 0, 'the doors open');
  const glass = m.model.meshesOf('Glass').filter((x) => x.visible);
  assert.ok(glass.reduce((s, x) => s + x.geometry.index.count / 3, 0) > 100, 'the cockpit glazed');
  for (const x of glass) {
    x.geometry.computeBoundingBox();
    assert.ok(x.geometry.boundingBox.min.x > 2.2, 'the glass forward of the cabin');
  }
  // the length nose to tail (the boom and the fin with it): a utility helicopter's ~15 m
  const box = new THREE.Box3().setFromObject(P.fuselage), tail = new THREE.Box3().setFromObject(m.tail);
  assert.ok(box.max.x - tail.min.x > 14 && box.max.x - tail.min.x < 16.5, `its length ${(box.max.x - tail.min.x).toFixed(1)} m`);
  // the paint: its panels' texture kept in the file (a PNG the size it was made), its map and its bump
  const F = await fileModel(HELI_OBJECT);
  const im = F.levels[0].regions.find((r) => r.image)?.image;
  assert.deepEqual(pngSize(im?.data), { w: 1024, h: 512 });
  assert.ok(skin[0].material.bumpMap === skin[0].material.map && skin[0].material.bumpScale > 0, 'bumped by it');
  // the rotor: blades while it turns slowly, a blur disc at speed
  assert.deepEqual(rotorLook(0.1), { blades: true, disc: 0 });
  assert.equal(rotorLook(1).blades, false);
  assert.ok(rotorLook(1).disc > 0.9);
  const h = { p: [0, 10, 0], yaw: 0.3, pitch: 0, roll: 0, rotorAngle: 1, tailAngle: 2, omega: 1, blades: 4, doors: { L: 1, R: 0 }, guns: {}, gone: new Set(), time: 0 };
  poseHeli(m, h);
  assert.ok(m.disc.visible && !m.blades[0].visible && m.tailDisc.visible);
  assert.ok(m.doors.L.position.x < m.doors.R.position.x - 1.5, 'the left door slid aft');
  assert.ok(Math.abs(m.rotor.rotation.y - 1) < 1e-9 && Math.abs(m.tailRotor.rotation.z - 2) < 1e-9, 'its rotors turned by the rig file’s joints');
  h.omega = 0.2;
  poseHeli(m, h);
  assert.ok(!m.disc.visible && m.blades[0].visible);
  // the boom shot through: gone, its stub and torn end shown
  h.gone.add('tailBoom');
  poseHeli(m, h);
  assert.ok(!m.tail.visible && m.stub.visible && m.ragged.visible);
  m.dispose();
});

test('the van’s cab is open behind its glass: no paint across it between its sill and its roof, the dash, the wheel and the seats in it', async () => {
  await loadObjectFiles(SHAPED_OBJECTS);
  const S = carShapeOf({ spec: { L: 5.4, W: 2.0, H: 2.3 } });
  assert.equal(S.family, 'van');
  const G = shapedGeometry(S, 1);
  const p = G.paint.attributes.position.array;
  const sill = S.belt + 0.1;
  let across = 0;
  for (let k = 0; k < p.length; k += 3) {
    const [x, y, z] = [p[k], p[k + 1], p[k + 2]];
    if (x > 0.2 && x < S.ws.top[0] - 0.2 && y > sill + 0.15 && y < 2.0 && Math.abs(z) < 0.6) across++;
  }
  assert.equal(across, 0, 'nothing of the body inside the cab');
  const d = G.detail.attributes.position.array;
  let inCab = 0;
  for (let k = 0; k < d.length; k += 3) if (d[k] > -0.4 && d[k] < S.ws.foot[0] && d[k + 1] > sill - 0.1 && Math.abs(d[k + 2]) < 0.9) inCab++;
  assert.ok(inCab > 50, `its dash, wheel and seats (${inCab} vertices)`);
});

test('the office building’s finishes: tiles on its voxels’ real faces, each kind its own (facade, plaster, ceilings, carpet, epoxy, raised floor…), gone with their voxel', async () => {
  const { SCENARIOS, cloneScene, zoneScene } = await import('../src/scenarios.js');
  const { createSimulation } = await import('../src/sim/createSimulation.js');
  const { OfficeDress } = await import('../src/render/officeDress.js');
  const sim = createSimulation(zoneScene(cloneScene(SCENARIOS.officeMovie), OFFICE_PLACE));
  const pr = sim.world.props.find((p) => p.type === 'officeDress');
  assert.ok(pr, 'the building has its finishes (a prop)');
  const d = new OfficeDress(pr, sim.world);
  for (const k of ['facade', 'reveal', 'membrane', 'louvre', 'wall', 'wallLab', 'wallHall', 'ceilA', 'ceilB', 'carpet', 'carpetGrey', 'porcelain', 'epoxy', 'raised', 'oak']) assert.ok(d.counts[k] > 20, `${k}: ${d.counts[k]} tiles`);
  const on = (key) => {
    const it = d.meshes.find((m) => m.key === key);
    let n = 0;
    for (const v of it.on) n += v;
    return n / it.n;
  };
  assert.ok(on('facade') > 0.97 && on('reveal') > 0.9 && on('ceilA') > 0.95 && on('carpet') > 0.95, 'on the faces (the voxels found: snapped to the grid)');
  // one program for them all
  const keys = new Set(d.meshes.map((m) => m.mesh.material.customProgramCacheKey()));
  assert.equal(keys.size, 1);
  // a hole blown in the south facade: its tiles go with the voxels
  const it = d.meshes.find((m) => m.key === 'facade');
  const k = it.on.findIndex((v, i) => v && it.mats[i * 16 + 14] > 6);
  assert.ok(k >= 0);
  const S = 5;
  for (let s = 0; s < S; s++) if (it.behind[k * S + s] >= 0) sim.world.clearVoxel(it.behind[k * S + s]);
  for (let f = 0; f < 30; f++) d.update(0.1);
  assert.equal(it.on[k], 0, 'its tile gone with them');
  // the light panels go out with the office's power
  const C = sim.world.cabinets.find((c) => c.name === 'Cabinet A');
  C.on = false;
  d.update(0.5);
  assert.equal(d.mats.ceilA.userData.dress.uDEmit.value, 0);
  assert.ok(d.mats.ceilB.userData.dress.uDEmit.value > 0, 'the lab’s on its own supply');
});

test('the motorway’s verges and carriageways are laid in its own ground layer (no longer a voxel up)', async () => {
  const { SCENARIOS, cloneScene, zoneScene } = await import('../src/scenarios.js');
  const { buildScene } = await import('../src/models/voxelizer.js');
  const { MATERIALS } = await import('../src/sim/materials.js');
  const { world: w } = buildScene(zoneScene(cloneScene(SCENARIOS.officeMovie), MOTORWAY_PLACE));
  const at = (x, y, z) => MATERIALS[w.mat[w.idx(Math.floor(x / w.h), y, Math.floor(z / w.h))]]?.name ?? 'air';
  assert.equal(at(100, 0, 3), 'grass', 'a grass verge');
  assert.equal(at(100, 0, 15), 'concrete', 'the carriageway');
  assert.equal(at(100, 0, 11), 'quarrySand', 'gravel under the guard rail');
  assert.equal(at(100, 1, 3), 'air', 'nothing laid a voxel up');
  assert.equal(at(100, 1, 15), 'air');
});
