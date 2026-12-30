// The office movie (src/office/: ?scenario=officeMovie): the second showcase film, played headless
// with the world's own systems (as test/introMovie.test.js plays the frigate intro).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runOffice, makeOfficeStage } from '../src/cinema/filmRuns.js';
import { FilmDirector as OfficeDirector, seeded } from '../src/cinema/filmDirector.js';
import { OFFICE_SCRIPT } from './officeFrame.mjs';
import { OFFICE_PLACE, MOTORWAY_PLACE, OFFICE, GUARDS } from './officeFrame.mjs';
import { OFFICE_BLOCK } from '../src/models/officeBlockFile.js';
import { OFFICE_FILM, FILM_KINDS } from '../src/cinema/films.js';
import { SCENARIOS } from './scenes.js';
import { MODELS } from '../src/models/index.js';
import { cameraState } from '../src/sim/surveil.js';
import { gasAt } from '../src/sim/gas.js';
import { breakPiece } from '../src/sim/furniture.js';
import { MAT } from '../src/sim/materials.js';
import { simSource } from '../src/sim/rng.js';

const finite = (a) => Array.isArray(a) && a.every(Number.isFinite);

/** The whole film, played once headless: what happened, the cameras, anything gone NaN. */
let RUN = null;
function film() {
  if (RUN) return RUN;
  const bad = [];
  const frames = { n: 0, bad: 0, black: 0, byBeat: {} };
  const gas = [];
  const R = runOffice({
    onStep(I, sim) {
      for (const c of I.cast.values()) if (!finite(c.e.p) || !Number.isFinite(c.e.yaw ?? 0)) bad.push(`${c.id} at ${I.t.toFixed(1)}`);
      const v = I.car('van');
      if (v && !finite([v.x, v.y, v.z, v.yaw])) bad.push(`van at ${I.t.toFixed(1)}`);
      const f = I.frame(0.2);
      frames.n++;
      const b = (frames.byBeat[I.beat?.id] ??= { n: 0, black: 0 });
      b.n++;
      if (f.pos && !(finite(f.pos) && finite(f.target) && Object.values(f.params).every((x) => typeof x !== 'number' || Number.isFinite(x)))) frames.bad++;
      if (!f.pos || f.black >= 1) frames.black++, b.black++;
      // the gas in the lab, as it spreads from the vents
      if (I.beat?.id === 'lab' && I.gas?.t != null && Math.round(I.bt * 5) % 10 === 0) {
        const [vx, vz] = OFFICE_BLOCK.vents[0];
        const v0 = OFFICE.at(vx, OFFICE_BLOCK.ceilings[0] - 0.45, vz);
        gas.push({ s: +(I.t - I.gas.t).toFixed(1), vent: gasAt(sim, v0), far: gasAt(sim, [30.5, OFFICE.floors[0] + 1.5, 11.5]), floor: gasAt(sim, [34, OFFICE.floors[0] + 1.0, 14]) });
      }
    },
  });
  return (RUN = { ...R, bad, frames, gas });
}
const at = (R, kind) => R.I.log.find((e) => e.kind === kind);

test('the office movie is a scenario: a motorway and an office building with a lab, side by side', () => {
  const sc = SCENARIOS.officeMovie;
  assert.ok(sc.officeMovie && sc.places && sc.zones[MOTORWAY_PLACE] && sc.zones[OFFICE_PLACE]);
  assert.equal(sc.startZone, MOTORWAY_PLACE);
  assert.ok(MODELS.officeBlock, 'the building is a model');
  // (the browser plays the one director, and its script is the scene file's film: cinema/films.js FILM_KINDS.office)
  assert.ok(OFFICE_FILM.Director === OfficeDirector && FILM_KINDS.office.base === OFFICE_FILM && FILM_KINDS.office.file?.scene?.film, 'the browser plays the same director, its script from the scene file');
  const objs = sc.zones[OFFICE_PLACE].objects;
  const n = (t) => objs.filter((o) => o.type === t).length;
  assert.ok(n('window') >= 30, `a glazed building (${n('window')} windows)`);
  assert.ok(n('cctv') >= 5 && n('powerCabinet') === 2 && n('serverRack') >= 1 && n('monitorWall') === 1, 'its cameras, their power, the recorder, the monitor wall');
  assert.ok(objs.some((o) => o.type === 'squad' && o.params.unit === 'Bravo' && o.params.gas === 'masks'), 'the van’s team, with masks');
  assert.ok(objs.some((o) => o.type === 'car' && o.params.film === 'van'), 'their van');
  // the building built: its rooms, the lab's vents, the locked steel door, the furniture, the parquet upstairs
  const stage = makeOfficeStage();
  const w = stage.sim(OFFICE_PLACE).world;
  assert.equal(w.doors.length, 1);
  assert.ok(w.doors[0].locked, 'the lab’s door locked');
  const kinds = new Set(w.furniture.map((f) => f.kind));
  for (const k of ['labBench', 'labShelf', 'flask', 'beaker', 'reagent', 'monitor', 'desk', 'chair']) assert.ok(kinds.has(k), `a ${k}`);
  const wood = w.voxelAt(28, OFFICE.floors[1] - 0.1, 17);
  assert.equal(w.mat[wood], MAT.wood, 'a wooden floor upstairs');
  for (const [x, z] of OFFICE_BLOCK.vents) {
    const p = OFFICE.at(x, OFFICE_BLOCK.ceilings[0] - 0.1, z);
    assert.equal(w.mat[w.voxelAt(...p)] === MAT.steel || w.mat[w.voxelAt(p[0] + 0.25, p[1], p[2])] === MAT.steel, true, 'a vent’s grille under the lab’s ceiling');
  }
  assert.equal(w.windows.filter((W) => W.params.glass === 'laminated').length, 0, 'no window that would hold a man out');
});

test('the film runs from the motorway to the hand-over without an exception or a NaN; every camera finite', () => {
  const R = film();
  assert.ok(R.I.done, `done (at ${R.I.t.toFixed(0)} s)`);
  assert.deepEqual(R.bad, []);
  assert.equal(R.frames.bad, 0, 'every camera finite');
  assert.ok(R.frames.black < R.frames.n * 0.15, `mostly a picture (${R.frames.black} of ${R.frames.n} black)`);
  assert.ok(R.I.t > 240 && R.I.t < 420, `${R.I.t.toFixed(0)} s long`);
  for (const B of OFFICE_SCRIPT.beats) assert.ok(at(R, `beat:${B.id}`), `beat ${B.id} played`);
  console.log('beats (s):', OFFICE_SCRIPT.beats.map((B) => `${B.id} ${at(R, `beat:${B.id}`).t}`).join(', '), `· end ${R.I.t.toFixed(0)}`);
});

test('each beat’s key event happens, in order', () => {
  const R = film();
  const order = [
    'vanAtSpeed', // the van at speed in the rain
    'wipers',
    'watched', // the car park's camera sees the van come in
    'vanArrived', // at the office
    'dismounted',
    'radioed', // the call
    'heliSeen',
    'heliOverRoof',
    'fastRope', // the team down the ropes onto the roof
    'onRoof',
    'atEdges', // at the roof's sides
    'overTheEdge', // down the facade
    'breakerSet',
    'glass:breaker', // one window by the glass breaker
    'glass:swing', // one by swinging in
    'inside',
    'down:hallUp', // the gunfight in the corridor
    'creakHeard', // the floor creaks; he hears it
    'melee:shoulderThrow', // close combat in the doorway
    'down:roomN',
    'blocked', // a blocked way called
    'down:roomS', // the rooms
    'underFire', // the car park
    'laserMarked', // the laser-marked target called in
    'gunRun',
    'down:gunner',
    'powerCut', // the cameras' power cut
    'chargeSet', // C4 on the door
    'breach',
    'entered',
    'down:labHall', // the lab: the halls
    'melee:hipThrow', // close combat in a room
    'thrownOverDesk',
    'labSmashed', // glass and screens broken by the fire
    'down:lab',
    'gasReleased', // the gas through the vents
    'gasSpread',
    'maskOn',
    'flare', // a flare for help
    'labClear',
    'control', // the game begins
  ];
  let last = -1;
  for (const k of order) {
    const e = at(R, k);
    assert.ok(e, `${k} happened`);
    assert.ok(e.t >= last, `${k} after the one before (${e.t} s, the one before ${last} s)`);
    last = e.t;
  }
  // along the way: the spray off the wheels, creaks upstairs, things spilt, screens cracked, a man choking, the lines
  assert.ok(at(R, 'spray'), 'spray off the wheels');
  assert.ok(R.I.log.some((e) => e.kind === 'creak' && e.beat === 'upstairs'), 'creaking boards upstairs');
  assert.ok(R.I.log.filter((e) => e.kind === 'spill' && e.beat === 'lab').length >= 3, 'chemicals spilt in the lab');
  assert.ok(R.I.log.some((e) => e.kind === 'screenCracked' && e.beat === 'lab'), 'screens broken');
  assert.ok(R.I.log.some((e) => e.kind === 'choking'), 'a man choking');
  assert.ok(R.I.log.filter((e) => e.kind === 'line').length >= 15, 'the radio and the shouts');
  assert.ok(at(R, 'powerCut').cameras >= 4, `the cameras dark (${at(R, 'powerCut').cameras})`);
  // the world as the film left it
  const w = R.stage.sims[OFFICE_PLACE].world;
  assert.ok((w.cctvs ?? []).filter((c) => c.cab?.name === 'Cabinet A').every((c) => !cameraState(c).up), 'Cabinet A’s cameras down');
  assert.ok((w.cctvs ?? []).some((c) => c.name === 'Lab' && cameraState(c).up), 'the lab’s own camera still up (its own supply)');
  assert.ok(w.doors[0].voxels.every((i) => w.mat[i] !== MAT.steel) || w.events.some((e) => e.type === 'breach'), 'the door blown');
  assert.ok((w.glassBreakers ?? []).some((d) => d.fired != null), 'the breaker fired');
  const blue = w.enemies.filter((e) => e.unit === 'Bravo' || (e.unit === 'Hawk' && e.role === 'troop' && e.aboard == null));
  assert.ok(blue.length >= 8 && blue.every((e) => !e.dead), `both teams alive (${blue.filter((e) => e.dead).length} of ${blue.length} down)`);
  assert.ok(R.stage.handed && R.stage.handed.place === OFFICE_PLACE && finite(R.stage.handed.p), 'you walk from the lab’s corridor');
  assert.equal(R.stage.current(), OFFICE_PLACE);
  assert.ok(!R.stage.sims[OFFICE_PLACE].thermoHold, 'the place runs in full again');
  assert.equal(R.I.cast.size, 0, 'the cast back to their own AI');
});

test('the gas: let in at the lab’s ceiling vents, it spreads through the lab’s air; masks on, the men without one choke', () => {
  const R = film();
  const G = R.gas;
  assert.ok(G.length > 10, 'measured');
  const early = G.find((g) => g.s >= 1), later = G.find((g) => g.s >= 12);
  assert.ok(early.vent > later.far * 0 && early.vent > 100, `thick at the vent at once (${early.vent.toFixed(0)} mg/m³)`);
  assert.ok(early.far < later.far, `it spreads to the lab’s far end (${early.far.toFixed(1)} → ${later.far.toFixed(0)} mg/m³)`);
  const low = Math.max(...G.map((g) => g.floor));
  assert.ok(later.far > 50 && low > 10, `down to the men’s faces (up to ${low.toFixed(0)} mg/m³ at 1 m)`);
  const sp = at(R, 'gasSpread');
  assert.ok(sp && sp.s < 15, `at the far end ${sp?.s} s after it is let in`);
  // who wore his mask and who choked
  const masked = new Set(R.I.log.filter((e) => e.kind === 'maskOn').map((e) => e.who));
  assert.ok(['b1', 'b2'].every((id) => masked.has(id)), `masks on (${[...masked]})`);
  const choked = new Set(R.I.log.filter((e) => e.kind === 'choking').map((e) => e.who));
  assert.ok(choked.has('hood'), 'the man who let it in chokes on it');
  const w = R.stage.sims[OFFICE_PLACE].world;
  assert.ok(w.gas && w.gas.some((v) => v > 0), 'in the air simulation’s field');
});

test('the costs per beat (node, 0.2 s steps; the place held where the air need not move)', () => {
  const R = film();
  const out = {};
  for (const [b, m] of Object.entries(R.ms)) out[b] = +(m.ms / m.steps).toFixed(1);
  console.log('ms a step by beat', out);
  // (generous: a shared, loaded machine; the lab runs its air for the gas, on the CPU)
  for (const b of ['motorway', 'arrival', 'heliCall', 'roof', 'upstairs', 'carPark']) assert.ok(out[b] < 250, `${b}: ${out[b]} ms a step`);
  assert.ok(out.lab < 600, `lab: ${out.lab} ms a step`);
});

test('the skip lands at the end: in the lab’s corridor, control handed over', () => {
  const stage = makeOfficeStage();
  const I = new OfficeDirector(stage, { script: OFFICE_SCRIPT });
  I.update(0.2);
  stage.sim(stage.current()).step(0.2);
  I.skip();
  assert.ok(I.done && I.saw('skipped') && I.saw('control'));
  assert.equal(stage.current(), OFFICE_PLACE);
  assert.ok(stage.handed && finite(stage.handed.p));
  assert.equal(I.cast.size, 0);
});

test('a beat jumped to stands on its own: straight into the lab, the guards before it dead, the gas let in', () => {
  const rnd = Math.random;
  const gen = seeded(1990);
  Math.random = gen;
  const simGen = simSource(gen); // (the simulation's stream from the same generator: the film as before, sim/rng.js)
  try {
    const stage = makeOfficeStage();
    const I = new OfficeDirector(stage, { script: OFFICE_SCRIPT });
    I.jump('lab');
    assert.equal(I.beat.id, 'lab');
    for (const id of ['hallUp', 'roomN', 'roomS', 'gunner']) assert.ok(I.man(id)?.dead, `${id} dead (he dies before)`);
    for (const id of ['labHall', 'lab', 'hood', 'labOffice']) assert.ok(I.man(id) && !I.man(id).dead, `${id} at his post`);
    assert.ok(['a1', 'a2', 'a3', 'a4'].every((id) => I.man(id)), 'Hawk’s men made for it');
    for (let t = 0; t < 30 && !I.done; t += 0.2) {
      I.update(0.2);
      stage.sim(stage.current()).step(0.2);
    }
    assert.ok(I.saw('gasReleased') && I.saw('thrownOverDesk'), 'the throw and the gas');
    assert.ok(GUARDS.length === 9);
  } finally {
    Math.random = rnd;
    simGen.restore();
  }
});

test('a flask knocked off a bench breaks and spills: a stain of its colour on the floor', () => {
  const stage = makeOfficeStage();
  const sim = stage.sim(OFFICE_PLACE);
  const w = sim.world;
  const P = w.furniture.find((f) => f.kind === 'flask' && f.state === 'ok');
  const n0 = (w.decals ?? []).length;
  breakPiece(sim, P, 'test');
  assert.equal(P.state, 'broken');
  const d = w.decals.slice(n0).find((q) => q.spill);
  assert.ok(d && d.tone && d.n[1] === 1, 'a stain on the floor');
  assert.ok(Math.abs(d.p[1] - OFFICE.floors[0]) < 0.3, `on the floor (${d.p[1].toFixed(2)})`);
  assert.ok(w.events.some((e) => e.type === 'spill'));
});
