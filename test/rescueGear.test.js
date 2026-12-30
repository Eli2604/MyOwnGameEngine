import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { RESCUE, local, bedLow, bedHigh, carryGap, carriersOf, followCarry, vanSpot, vanBack, carFace, engineSpot, crewSpot, hoseOutlet, addTrail, trailLength, waterTimes, hoseKind } from '../src/sim/rescueGear.js';
import { clipPose, ONCE, MOVING, LABELS, RESCUE_CLIP_NAMES } from '../src/operator/rig.js';
import { CASUALTY_ACTS } from '../src/rig/objects.js';
import { makeLine } from '../src/sim/lines.js';
import { cityLife, stepCity, setCityTime, weekday, posNow, alarm } from '../src/world/life/life.js';
import { cityLayout } from '../src/world/gen/city/layout.js';
import { hurtResident } from '../src/world/life/ambulance.js';
import { hoseSpray } from '../src/world/life/fireCrew.js';
import { stepCars } from '../src/sim/cars.js';
import { CAR_KINDS } from '../src/world/transport/routes/traffic.js';
import { seedSim } from '../src/sim/rng.js';

/** The fire engine's length and width (traffic.js CAR_KINDS.fire). */
const RESCUE_LEN = CAR_KINDS.fire.len, RESCUE_W = CAR_KINDS.fire.w;

/**
 * WP-RESCUEGEAR (FEAT-467, round 394): the paramedics carry the hurt on a stretcher (a library object, props/rescue/
 * stretcher) with a two-man carry (the clips stretcherHead / stretcherFoot, the load shared, slid onto the van's floor:
 * world/life/ambulance.js); the fire crew couples a hose to the hydrant the engine stopped by (or the engine's tank),
 * walks it to the fire and the water puts it out (world/life/fireCrew.js: sim.douse, the 'fireOut' event); the numbers
 * in src/files/rules/rescueGear.json (sim/rescueGear.js).
 */
const src = (p) => readFileSync(new URL(`../src/${p}`, import.meta.url), 'utf8');
const hyp = Math.hypot;
const C = RESCUE.carry;
const code = (s) => s.replace(/\/\*[\s\S]*?\*\/|\/\/.*/g, '');

/* ---------------- the geometry ---------------- */

test('the carry\'s geometry: the two roots carryGap apart on the stretcher\'s axis, the foot man drawn after the head man', () => {
  const st = { p: [10, 20], yaw: 0.7 };
  const { head, foot } = carriersOf(st);
  assert.ok(Math.abs(hyp(head[0] - foot[0], head[1] - foot[1]) - carryGap()) < 1e-9);
  assert.ok(Math.abs(Math.atan2(head[0] - foot[0], head[1] - foot[1]) - st.yaw) < 1e-9, 'the head man ahead, the way it points');
  // (the head man on 2 m; the foot man after him, the gap kept, the stretcher between)
  const h2 = [head[0] + 2, head[1] + 0.5];
  const F = followCarry(h2, foot);
  assert.ok(Math.abs(hyp(h2[0] - F.foot[0], h2[1] - F.foot[1]) - carryGap()) < 1e-9);
  const mid = [(h2[0] + F.foot[0]) / 2, (h2[1] + F.foot[1]) / 2];
  assert.ok(hyp(F.p[0] - mid[0], F.p[1] - mid[1]) < Math.abs(C.headReach - C.footReach) / 2 + 1e-9, 'the stretcher between them');
  assert.ok(bedLow() < bedHigh() && bedHigh() < C.handY, 'set down low, carried at the grips');
  // (a frame's +z ahead, +x its left)
  const q = local([0, 0], 0, [1, 0.5, 2]);
  assert.deepEqual(q.map((v) => +v.toFixed(9)), [1, 0.5, 2]);
  const r = local([0, 0], Math.PI / 2, [0, 0, 1]);
  assert.ok(Math.abs(r[0] - 1) < 1e-9 && Math.abs(r[2]) < 1e-9);
});

test('the van: the stretcher on its floor inside it, the head man\'s stop behind its back', () => {
  const car = { x: 5, z: -3, yaw: 1.1 };
  // (a car of the traffic heads (cos yaw, −sin yaw): traffic.js, render/cityLife.js; FEAT-471 put the stretcher in by its back doors)
  const fwd = [Math.cos(car.yaw), -Math.sin(car.yaw)];
  assert.ok(Math.abs(Math.sin(carFace(car)) - fwd[0]) < 1e-9 && Math.abs(Math.cos(carFace(car)) - fwd[1]) < 1e-9, 'carFace: the van\'s way as a figure\'s yaw');
  const along = (p) => (p[0] - car.x) * fwd[0] + (p[1] - car.z) * fwd[1];
  assert.ok(along(vanSpot(car)) > -C.rear + RESCUE.stretcher.len / 2 - 0.5, 'its floor spot within the van (its foot end at most a little out)');
  assert.ok(along(vanBack(car)) < -C.rear, 'the head man behind its back');
});

test('the hose: coupled at the hydrant\'s side outlet, else the engine\'s pump; its trail; the water from the hydrant and the tank', () => {
  const H = { x: 40, z: 12, yaw: 0.3 };
  const o = hoseOutlet(H, null, 2);
  assert.ok(hyp(o[0] - H.x, o[2] - H.z) < 0.5 && Math.abs(o[1] - 2 - RESCUE.hose.outlet[1]) < 1e-9, `at the hydrant: ${o}`);
  const car = { x: 0, z: 0, yaw: 0 };
  const e = hoseOutlet(null, car, 0);
  assert.ok(e[0] < -RESCUE_LEN / 2 + 0.5, 'the engine\'s pump at its back (it heads +x at yaw 0)');
  const path = [];
  addTrail(path, [0, 0], 0.5);
  addTrail(path, [0.2, 0], 0.5);
  addTrail(path, [0.6, 0], 0.5);
  assert.equal(path.length, 2, 'a point once 0.5 m on');
  assert.ok(Math.abs(trailLength(path) - 0.6) < 1e-9);
  const hy = waterTimes(true), tk = waterTimes(false);
  assert.ok(hy.out && hy.play >= RESCUE.water.knockDown, 'from the hydrant: out');
  assert.ok(tk.play < hy.play, 'the tank a shorter time');
  assert.equal(tk.play, RESCUE.water.tank / RESCUE.water.flow);
  // (a line of the line simulation of its kind: a 45 mm hose)
  const N = makeLine({ kind: hoseKind(), points: [[0, 0.03, 0], [12, 0.03, 0]] });
  assert.ok(N.n > 10 && Math.abs(N.r - RESCUE.hose.kind.d / 2) < 1e-9);
});

test('the fire engine\'s frame (FEAT-471, WP-FIRECREW): the crew get out at its sides and back, the pump outlet at its back, whichever way it faces', () => {
  const G = RESCUE.fireCrew.getOut;
  for (const yaw of [0, Math.PI / 2, Math.PI, -Math.PI / 2, 0.7, 2.5, -2.2]) {
    const car = { x: 30, z: -12, yaw };
    // (a car of the traffic heads (cos yaw, −sin yaw); its left, y up, (−sin yaw, −cos yaw))
    const fwd = [Math.cos(yaw), -Math.sin(yaw)], left = [-Math.sin(yaw), -Math.cos(yaw)];
    const along = (p) => (p[0] - car.x) * fwd[0] + (p[1] - car.z) * fwd[1];
    const side = (p) => (p[0] - car.x) * left[0] + (p[1] - car.z) * left[1];
    const tag = `yaw ${yaw.toFixed(2)}`;
    let sides = 0, back = 0;
    for (let k = 0; k < G.length; k++) {
      const q = crewSpot(car, k);
      assert.ok(Math.abs(along(q) - G[k][2]) < 1e-9 && Math.abs(side(q) - G[k][0]) < 1e-9, `${tag}: the ${k}-th at his place in its frame`);
      const out = Math.abs(side(q)) > RESCUE_W / 2 && Math.abs(along(q)) < RESCUE_LEN / 2;
      const behind = along(q) < -RESCUE_LEN / 2 && Math.abs(side(q)) < RESCUE_W / 2;
      assert.ok(out || behind, `${tag}: the ${k}-th beside it or behind it, not in it nor before it (along ${along(q).toFixed(2)}, side ${side(q).toFixed(2)})`);
      if (out) sides++;
      if (behind) back++;
    }
    assert.ok(sides >= 2 && back >= 1, `${tag}: at its sides (${sides}) and its back (${back})`);
    // (one on its left, one on its right)
    assert.ok([0, 1, 2, 3].some((k) => side(crewSpot(car, k)) > RESCUE_W / 2) && [0, 1, 2, 3].some((k) => side(crewSpot(car, k)) < -RESCUE_W / 2), `${tag}: both sides`);
    const o = hoseOutlet(null, car, 1);
    const o2 = [o[0], o[2]];
    assert.ok(along(o2) < -RESCUE_LEN / 2 + 0.3 && along(o2) > -RESCUE_LEN / 2 - 0.5, `${tag}: the pump outlet at its back (along ${along(o2).toFixed(2)})`);
    assert.ok(Math.abs(side(o2)) < RESCUE_W / 2, `${tag}: within its width`);
    assert.ok(Math.abs(o[1] - 1 - RESCUE.hose.engine[1]) < 1e-9, 'its height');
    // (the hoseman at the pump and the pump man behind its back)
    for (const v of [RESCUE.hose.places.pump, RESCUE.hose.places.pumpMan]) {
      const q = engineSpot(car, v);
      assert.ok(along([q[0], q[2]]) < -RESCUE_LEN / 2, `${tag}: at the pump, behind it`);
    }
  }
});

/* ---------------- the library object, the clips ---------------- */

test('the stretcher a library object: object.glb and lod1.glb, its small pieces, in the index', () => {
  const dir = new URL('../public/library/objects/props/rescue/stretcher/', import.meta.url);
  for (const f of ['entry.json', 'object.glb', 'lod1.glb']) assert.ok(existsSync(new URL(f, dir)), f);
  const E = JSON.parse(readFileSync(new URL('entry.json', dir), 'utf8'));
  const names = E.pieces.map((p) => p.name);
  for (const n of ['Poles', 'Handles', 'Canvas', 'Spreaders', 'Straps (small)', 'Legs (small)']) assert.ok(names.includes(n), n);
  assert.equal(E.lod?.thresholds?.[0], RESCUE.lod.near);
  const ix = JSON.parse(readFileSync(new URL('../public/library/objects/index.json', import.meta.url), 'utf8'));
  assert.ok(ix.items.some((x) => x.id === 'props/rescue/stretcher'));
  assert.ok(/bakeRescueGear/.test(E.notes) && /CC0/.test(E.notes));
});

test('the rescue clips: each a pose, labelled; the one-shots, the walked ones\' speeds; the Rig\'s carry pair', () => {
  const want = ['stretcherHead', 'stretcherFoot', 'stretcherLiftHead', 'stretcherLiftFoot', 'stretcherLowerHead', 'stretcherLowerFoot', 'stretcherTransfer', 'liftedOnto', 'onStretcherLow', 'stretcherRaised', 'onStretcher', 'coupleHose', 'hoseAdvance', 'hoseNozzle', 'hoseBackup'];
  assert.deepEqual([...RESCUE_CLIP_NAMES].sort(), [...want].sort());
  for (const n of want) {
    for (const u of [0, 0.5, 0.99]) assert.ok(clipPose(n, u), `${n} at ${u}`);
    assert.ok(LABELS[n], `${n} labelled`);
  }
  for (const n of ['stretcherLiftHead', 'stretcherTransfer', 'liftedOnto', 'coupleHose']) assert.ok(ONCE[n], `${n} once`);
  assert.equal(MOVING.stretcherHead, C.walk);
  // (the grips where the rules have them, carrying; the head man's behind his hips, the foot man's before him)
  const H = clipPose('stretcherHead', 0.25), F = clipPose('stretcherFoot', 0.25);
  assert.ok(Math.abs(H.lTW[2] - C.headGrip[2]) < 1e-9 && Math.abs(F.lTW[2] - C.footGrip[2]) < 1e-9);
  assert.ok(Math.abs(H.rTW[0] + H.lTW[0]) < 1e-9, 'the right hand the mirror of the left');
  // (lifted: from the squat at the handles to the carry's grips)
  assert.ok(clipPose('stretcherLiftFoot', 0).lTW[1] < clipPose('stretcherLiftFoot', 1).lTW[1] - 0.3);
  // (the hurt raised onto the canvas: set down, raised, carried)
  const y = (n, u) => clipPose(n, u).hipsPos[1];
  assert.ok(Math.abs(y('onStretcherLow', 0) - (RESCUE.clips.lying + bedLow())) < 0.01);
  assert.ok(Math.abs(y('onStretcher', 0) - (RESCUE.clips.lying + bedHigh())) < 0.01);
  assert.ok(y('liftedOnto', 0) < y('liftedOnto', 0.99) && y('stretcherRaised', 0) < y('stretcherRaised', 0.99));
  const A = CASUALTY_ACTS.stretcherHead;
  assert.equal(A.partner, 'stretcherFoot');
  assert.ok(Math.abs(A.off + carryGap()) < 1e-9 && A.turn === 0);
});

test('numbers in the rules: no bare times or lengths in the crews\' code; sim/rescueGear.js imports only its rules', () => {
  for (const f of ['world/life/ambulance.js', 'world/life/fireCrew.js']) {
    const s = code(src(f)).replace(/'[^'\n]*'|`[^`]*`/g, '');
    assert.ok(!/\b\d{2,}\b/.test(s), `${f}: a bare time or length (${s.match(/.*\b\d{2,}\b.*/)?.[0]})`);
  }
  const imports = [...src('sim/rescueGear.js').matchAll(/from '([^']+)'/g)].map((m) => m[1]);
  assert.deepEqual(imports, ['../files/rules/rescueGear.json']);
});

/* ---------------- in the city ---------------- */

const fakeSim = () => {
  const sim = {
    world: { enemies: [], cars: [], events: [], noises: [], doors: [], time: 0, airT: new Float32Array(1), heaters: [] },
    weather: { time: 15, day: 100, year: 2026, clock: 'fixed' },
    ai: null,
    doused: [],
  };
  sim.douse = (p, r, l) => {
    sim.doused.push([p.slice(), r, l]);
    return 1;
  };
  return sim;
};
function town(hour = 15) {
  seedSim(1);
  const sim = fakeSim();
  const city = cityLife(sim, cityLayout({ seed: 7, size: [300, 300] }), { residents: 300, cars: 90, seed: 3, physics: false, speeders: false, riotDriver: 'code', alarmDriver: 'code' });
  let d = 120;
  while (weekday(city, d) !== 3) d++;
  setCityTime(city, hour, d);
  for (const r of city.police?.felons ?? []) r.nextCrime = Infinity;
  city.opts.timeSpeed = 4;
  return { sim, city };
}
const step = (sim, dt = 0.1) => {
  stepCity(sim, dt);
  stepCars(sim, dt);
  sim.world.time += dt;
};
const outdoors = (city) => city.residents.find((q) => !q.dead && !q.ctl && !q.inside && !q.inBus && !q.trip?.flee && q.trip?.legs?.[q.trip.li]?.kind !== 'drive' && q.age === 'adult');

test('the ambulance: the stretcher out, carried between the two, he lifted onto it, slid onto the van\'s floor with him on it', { timeout: 900000 }, () => {
  const { sim, city } = town();
  for (let k = 0; k < 200; k++) step(sim);
  const r = outdoors(city);
  assert.ok(r, 'someone out of doors');
  const I = alarm(city, 'hurt', posNow(city, r).slice(), { why: `${r.name} hurt`, hurt: r });
  hurtResident(city, r, { why: 'hurt' });
  let J = null, carried = 0, gapBad = 0, onSt = 0, loaded = null;
  for (let k = 0; k < 30000; k++) {
    step(sim);
    J ??= city.ambulances?.find((q) => q.I === I);
    if (J?.state === 'carry') {
      carried++;
      const [h, f] = J.crew;
      if (Math.abs(hyp(h.p[0] - f.p[0], h.p[2] - f.p[2]) - carryGap()) > 0.05) gapBad++;
      if (J.st.carried && Math.abs(J.st.h - bedHigh()) < 1e-9 && r.cur?.place?.anim === 'onStretcher') onSt++;
    }
    if (J?.state === 'toHospital' && !loaded) loaded = { st: { ...J.st, p: J.st.p.slice() }, car: { x: J.car.x, z: J.car.z, yaw: J.car.yaw }, anim: r.cur?.place?.anim, p: r.cur?.place?.p?.slice() };
    if (r.ctl === 'hospital' || J?.state === 'done') break;
  }
  assert.ok(J, 'an ambulance');
  assert.ok(carried > 0 && gapBad === 0, `carried ${carried} steps, the gap kept (${gapBad} off)`);
  assert.equal(onSt, carried, 'he lies on it, carried');
  assert.ok(loaded, 'loaded');
  assert.ok(loaded.st.inVan, 'the stretcher in the van');
  const vs = vanSpot(loaded.car);
  // (the van may have moved off a little in the step it was loaded)
  assert.ok(hyp(loaded.st.p[0] - vs[0], loaded.st.p[1] - vs[1]) < 0.5, 'on its floor');
  assert.equal(loaded.anim, 'onStretcher', 'he lies on it in the van');
  assert.ok(hyp(loaded.p[0] - loaded.st.p[0], loaded.p[2] - loaded.st.p[1]) < 1e-6, 'on the stretcher');
  assert.ok(!city.agents?.some((a) => a.role === 'paramedic'), 'the crew off the road with it');
});

/** A fire out of doors; its engine and crew until done. o.noHydrant: none (the tank); o.tank: the tank's litres. */
function fireRun(o = {}) {
  const { sim, city } = town();
  for (let k = 0; k < 200; k++) step(sim);
  if (o.noHydrant) city.S.hydrants = [];
  const r = outdoors(city);
  const p = posNow(city, r).slice();
  const I = alarm(city, 'fire', p, { why: 'fire' });
  const T0 = RESCUE.water.tank;
  if (o.tank != null) RESCUE.water.tank = o.tank;
  let J = null;
  const seen = [];
  let sprayed = null, pathN = 0, gotOut = null;
  try {
    for (let k = 0; k < 40000; k++) {
      step(sim);
      J ??= city.fireCrews?.find((q) => q.I === I);
      // (where they got out, and where the engine stood then)
      if (J?.state === 'out' && !gotOut) gotOut = { car: { x: J.car.x, z: J.car.z, yaw: J.car.yaw }, at: J.crew.map((a) => [a.p[0], a.p[2]]), outlet: J.outlet.slice() };
      if (J && seen.at(-1) !== J.state) seen.push(J.state);
      if (J?.state === 'spray') {
        sprayed ??= hoseSpray(city, J);
        pathN = Math.max(pathN, J.path.length);
      }
      if (J?.state === 'done') break;
    }
  } finally {
    RESCUE.water.tank = T0;
  }
  const kinds = ['fireCrewThere', 'hoseCoupled', 'waterOn', 'fireOut', 'tankEmpty'];
  const events = sim.world.events.filter((e) => kinds.includes(e.type));
  return { sim, city, I, J, seen, events, sprayed, pathN, gotOut };
}

test('the fire crew: from the hydrant the engine stopped by, the hose laid to the fire, the water on it, the fire out, back', { timeout: 900000 }, () => {
  const a = fireRun();
  assert.ok(a.J, 'a fire crew');
  const ORDER = ['drive', 'out', 'couple', 'lay', 'charge', 'spray', 'makeUp', 'back', 'home', 'done'];
  for (const s of ['out', 'couple', 'lay', 'charge', 'spray', 'makeUp', 'done']) assert.ok(a.seen.includes(s), `${s}: ${a.seen.join(' → ')}`);
  assert.ok(a.seen.every((s, i) => i === 0 || ORDER.indexOf(s) > ORDER.indexOf(a.seen[i - 1])), `in order: ${a.seen.join(' → ')}`);
  assert.deepEqual(a.events.map((e) => e.type), ['fireCrewThere', 'hoseCoupled', 'waterOn', 'fireOut']);
  assert.ok(a.events[1].hydrant != null, 'coupled to a hydrant');
  assert.ok(a.sim.doused.length > 0, 'the world\'s fire doused');
  const d = a.sim.doused[0];
  // (each water.every s at least, by the clock's chunks of at most a second)
  assert.ok(Math.abs(d[1] - RESCUE.water.radius) < 1e-9 && d[2] >= RESCUE.water.flow * RESCUE.water.every - 1e-9 && d[2] <= RESCUE.water.flow * (RESCUE.water.every + 1), `a douse: ${d}`);
  assert.ok(a.I.out != null, 'the danger put out');
  assert.ok(a.pathN >= 3, 'the hose\'s path: the outlet, laid, his hands');
  assert.ok(a.sprayed && a.sprayed.agent === 'hose' && hyp(a.sprayed.nozzle[0] - a.sprayed.target[0], a.sprayed.nozzle[2] - a.sprayed.target[2]) <= RESCUE.water.reach + 1e-6, 'the water from the nozzle toward the fire');
  assert.ok(!a.city.agents?.some((x) => x.role === 'firefighter'), 'the crew off the road with it');
  // (FEAT-471, WP-FIRECREW: they got out at the engine's sides and back, by its real heading)
  assert.ok(a.gotOut && a.gotOut.at.length === RESCUE.fireCrew.crew, 'the crew out');
  a.gotOut.at.forEach((p, k) => {
    const q = crewSpot(a.gotOut.car, k);
    assert.ok(hyp(p[0] - q[0], p[1] - q[1]) < 1e-6, `the ${k}-th out at his place (${p.map((v) => v.toFixed(2))} vs ${q.map((v) => v.toFixed(2))})`);
  });
});

test('no hydrant in reach: the engine\'s own tank, a shorter time; too small a tank leaves the fire burning', { timeout: 900000 }, () => {
  const a = fireRun({ noHydrant: true });
  assert.ok(a.J, 'a fire crew');
  assert.equal(a.events.find((e) => e.type === 'hoseCoupled')?.hydrant, null, 'on the tank');
  assert.ok(a.J.water.play < waterTimes(true).play, 'a shorter time');
  assert.ok(a.events.some((e) => e.type === 'fireOut'), 'enough to put it out');
  // (the hose from the pump outlet at the engine's back, FEAT-471 WP-FIRECREW)
  const g = a.gotOut, o = hoseOutlet(null, g.car, a.city.S.y);
  assert.ok(hyp(g.outlet[0] - o[0], g.outlet[2] - o[2]) < 1e-6, 'coupled at the pump outlet');
  const fwd = [Math.cos(g.car.yaw), -Math.sin(g.car.yaw)];
  assert.ok((o[0] - g.car.x) * fwd[0] + (o[2] - g.car.z) * fwd[1] < -RESCUE_LEN / 2 + 0.3, 'at its back');
  const b = fireRun({ noHydrant: true, tank: RESCUE.water.flow * RESCUE.water.knockDown * 0.5 });
  assert.ok(b.events.some((e) => e.type === 'tankEmpty') && !b.events.some((e) => e.type === 'fireOut'), b.events.map((e) => e.type).join(' '));
  assert.ok(b.I.out == null, 'still burning');
});
