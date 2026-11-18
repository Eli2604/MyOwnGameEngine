import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cityLife, stepCity, setCityTime, weekday, posNow } from '../src/city/life.js';
import { cityLayout } from '../src/city/layout.js';
import { startRiot, riotReport, RIOT } from '../src/city/riot.js';
import { riotStory } from '../src/story/examples.js';
import { StoryRunner } from '../src/story/runner.js';
import { nodeOf } from '../src/story/story.js';
import { stepCars } from '../src/sim/cars.js';

/**
 * Riots (src/city/riot.js) in the Port city's city (cityLayout seed 7, 300 × 300 m): a crowd
 * gathers on the avenue, the riot police form a line, gas it and make arrests, and it breaks up;
 * the story "Riots in the streets" (src/story/examples.js) played on it; the cost of a step.
 */
const fakeSim = (player = null) => ({
  world: { enemies: [], cars: [], events: [], noises: [], doors: [], time: 0 },
  weather: { time: 15, day: 100, year: 2026, clock: 'fixed' },
  ai: player ? { player: { p: player } } : null,
});
function town(o = {}) {
  const sim = fakeSim(o.player ?? null);
  // (the cars' world dynamics near the player off, but in the cost test: the riot's logic is what is tested)
  const city = cityLife(sim, cityLayout({ seed: 7, size: [300, 300] }), { residents: o.residents ?? 300, cars: o.cars ?? 90, seed: 3, physics: false, ...o.city });
  let d = 120;
  while (weekday(city, d) !== 6) d++;
  setCityTime(city, o.hour ?? 15, d);
  for (const r of city.police?.felons ?? []) r.nextCrime = Infinity;
  return { sim, city, d };
}
const step = (sim, dt = 0.1) => {
  stepCity(sim, dt);
  stepCars(sim, dt);
  sim.world.time += dt;
};
const types = (sim) => sim.world.events.filter((e) => e.clock != null || e.type === 'said').map((e) => e.type);

test('a riot gathers on the avenue; the residents go in; the riot police form a line, gas it, make arrests, and it disperses', () => {
  const { sim, city } = town({ player: [150, 0, 150] });
  // (who is out of doors near it before it starts)
  const out = city.residents.filter((r) => !r.dead && !r.inside && Math.hypot(posNow(city, r)[0] - 150, posNow(city, r)[2] - 150) < 60);
  const riot = startRiot(sim, { at: [150, 0, 150], size: 60 });
  assert.ok(riot && riot.crowd.length === 60);
  assert.equal(riot.X.e != null && city.S.edges[riot.X.e].kind, 'avenue', 'on the avenue');
  assert.ok(sim.world.events.some((e) => e.type === 'riotStarted'), 'riotStarted');
  // the people out there go in (or run), the shops near it close
  for (const r of out) assert.ok(r.trip?.to?.kind === 'indoors' || r.trip?.flee || r.inside, `${r.name} off the street`);
  assert.ok(riot.shops.some((s) => s.unit?.shut), 'shops shut');
  assert.ok(riot.keeper, 'a shopkeeper at his door');
  let gathered = 0, maxNear = 0, maxLine = 0;
  for (let k = 0; k < 12000 && !riot.over; k++) {
    step(sim);
    if (riot.phase === 'gathering') gathered = Math.max(gathered, riot.crowd.filter((a) => Math.hypot(a.p[0] - riot.centre[0], a.p[2] - riot.centre[2]) < 25).length);
    maxNear = Math.max(maxNear, city.stats.agentsNear ?? 0);
    if (riot.line?.formed) maxLine = Math.max(maxLine, riot.police.filter((a) => !a.inCar).length);
  }
  const T = types(sim);
  const first = (t) => T.indexOf(t);
  assert.ok(gathered > 40, `the crowd gathered (${gathered} within 25 m)`);
  for (const t of ['callPolice', 'policeLine', 'tearGas', 'arrest', 'riotDispersed']) assert.ok(first(t) >= 0, `${t} (${riot.log.join('; ')})`);
  assert.ok(first('riotStarted') < first('callPolice') && first('callPolice') < first('policeLine') && first('policeLine') < first('riotDispersed'), 'in that order: ' + T.join(' '));
  assert.ok(T.some((t) => t === 'shopSmashed' || t === 'carBurning' || t === 'binBurning'), 'damage done');
  assert.ok(maxLine >= 8, `a line of ${maxLine}`);
  assert.ok(riot.arrests >= 2, `${riot.arrests} arrests`);
  assert.ok(sim.world.events.some((e) => e.type === 'arrest' && e.rioter), 'a rioter arrested');
  assert.ok(maxNear > 0 && maxNear <= 24, `the near ones people of the world (${maxNear})`);
  assert.ok(riot.over, 'over: ' + riotReport(city));
  // the vans back to the station (and off the road)
  for (let k = 0; k < 6000 && city.police.units.some((u) => u.kind === 'riot'); k++) step(sim);
  assert.ok(!city.police.units.some((u) => u.kind === 'riot'), 'the vans in');
  assert.ok(!(city.agents ?? []).some((a) => a.role === 'rioter' || a.role === 'riot'), 'the street empty of them');
  const dur = (sim.world.events.find((e) => e.type === 'riotDispersed').clock - riot.t0) / 60;
  console.log(`  riot: ${riot.log.filter((l) => /breaks|called|line formed|dispersed|smashed|looted|fire/.test(l)).join(' | ')}; ${riot.arrests} arrests, ${riot.gasN ?? 0} gas, ${riot.thrown ?? 0} thrown, over in ${dur.toFixed(1)} min`);
});

/** The story played on a city world (the runner's hooks: the riot started on its action). */
function play(choose) {
  const store = new Map();
  globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) };
  const { sim, city } = town({ player: [150, 0, 150] });
  const s = riotStory();
  const loads = [], said = [];
  let riot = null;
  const R = new StoryRunner({ getSim: () => sim, place: () => 'city', load: (k, p) => loads.push([k, p]), say: (t) => said.push(t), player: () => sim.ai.player.p, riot: (o) => (riot = startRiot(sim, o)) });
  R.start(s);
  assert.deepEqual(loads[0], ['portCity', 'city'], 'the city loaded');
  assert.ok(riot, 'the riot started at the story’s start');
  R.frame(0.1);
  assert.equal(nodeOf(s, R.run.at).label, 'The riot', 'on riotStarted');
  const path = choose({ R, s, sim, city, riot: () => riot });
  delete globalThis.localStorage;
  return { R, s, path, riot, said };
}

test('the story "Riots in the streets": the riot at its start; standing by the shopkeeper leads to an ending', () => {
  const { R, s, riot } = play(({ R, sim, city, riot }) => {
    const rt = riot();
    // walk up to the shopkeeper (E): his conversation
    const k = rt.keeper;
    sim.ai.player.p = [k.p[0] + 1, k.p[1], k.p[2]];
    for (let j = 0; j < 5; j++) step(sim);
    const near = R.talkNear(sim.ai.player.p);
    assert.ok(near && near.conv.id === 'riot.shop', 'the shopkeeper to talk to');
    const talk = R.open(near);
    talk.choose('r.protect');
    R.frame(0.1);
    assert.equal(nodeOf(R.story, R.run.at).label, 'The shopkeeper');
    step(sim);
    assert.ok(rt.player.guard, 'the riot heard it');
    for (let j = 0; j < 12000 && !R.run.done; j++) {
      step(sim);
      R.frame(0.1);
    }
  });
  assert.ok(R.run.done, 'an ending: ' + nodeOf(s, R.run.at).label);
  assert.ok(['The shop still stands', 'Looted anyway'].includes(nodeOf(s, R.run.at).label), nodeOf(s, R.run.at).label);
  console.log(`  story (the shopkeeper): ${R.run.path.filter((p) => p.edge).map((p) => nodeOf(s, p.to).label).join(' → ')}`);
});

test('the story: joining the rioters leads on to the police line and an ending (the cells, or away with it)', () => {
  const { R, s } = play(({ R, sim, riot }) => {
    const rt = riot();
    // in among the crowd: a rioter to talk to
    for (let j = 0; j < 400; j++) step(sim);
    const a = rt.crowd.find((q) => q.rec && q.state === 'crowd');
    assert.ok(a, 'a rioter near enough');
    sim.ai.player.p = [a.p[0] + 0.8, a.p[1], a.p[2]];
    const conv = R.conversations().find((c) => c.id === 'riot.rioter');
    const talk = R.open({ agent: a.rec, conv });
    talk.choose('r.join');
    R.frame(0.1);
    assert.equal(nodeOf(R.story, R.run.at).label, 'With the crowd');
    // he stays in the crowd's front rank
    for (let j = 0; j < 14000 && !R.run.done; j++) {
      if (rt.line?.formed && j % 10 === 0) {
        const L = rt.line;
        const q = [rt.X.A[0] + rt.X.u[0] * (L.s - L.side * 3), rt.X.A[1] + rt.X.u[1] * (L.s - L.side * 3)];
        sim.ai.player.p = [q[0], city0(sim), q[1]];
      }
      step(sim);
      R.frame(0.1);
    }
  });
  assert.ok(R.run.done, 'an ending: ' + nodeOf(s, R.run.at).label);
  assert.ok(['A night in the cells', 'Got away with it'].includes(nodeOf(s, R.run.at).label), nodeOf(s, R.run.at).label);
  console.log(`  story (with the crowd): ${R.run.path.filter((p) => p.edge).map((p) => nodeOf(s, p.to).label).join(' → ')}`);
});
const city0 = (sim) => sim.world.city.S.y;

test('the cost of a step: the city (400 residents, 120 cars) with its police and a riot of 80 by the player', () => {
  const rows = [];
  const measure = (label, o) => {
    const { sim, city } = town({ player: [150, 0, 150], residents: 400, cars: 120, hour: 15, city: { physics: true, ...o.city } });
    if (o.riot) startRiot(sim, { at: [150, 0, 150], size: 80 });
    // (in: 20 s; with the riot 3 min, the police line facing the crowd; the city alone for it, the cars' dynamics are slow)
    for (let k = 0; k < (o.riot ? 5400 : 600); k++) {
      stepCity(sim, 1 / 30);
      sim.world.time += 1 / 30;
    }
    const ms = [];
    let carsMs = 0;
    const n = o.n ?? 900;
    for (let k = 0; k < n; k++) {
      const t0 = performance.now();
      stepCity(sim, 1 / 30);
      ms.push(performance.now() - t0);
      // (the cars under the world's dynamics: sim/cars.js, the world's step; timed apart)
      const t1 = performance.now();
      stepCars(sim, 1 / 30);
      carsMs += performance.now() - t1;
      sim.world.time += 1 / 30;
    }
    ms.sort((a, b) => a - b);
    const P = city.prof;
    const row = { label, mean: ms.reduce((a, b) => a + b, 0) / ms.length, median: ms[ms.length >> 1], p95: ms[Math.floor(ms.length * 0.95)], near: city.stats.near, agents: city.stats.agentsNear ?? 0, phys: city.stats.phys, policeMs: (P.police ?? 0) / P.n, carsMs: carsMs / n };
    rows.push(row);
    return { row, city };
  };
  measure('life only (no police)', { city: { police: false } });
  measure('life + police', {});
  const { city } = measure('life + police + riot (80)', { riot: true, n: 1200 });
  console.log('  | city step (real time, 1/30 s)  | mean ms | median | p95   | residents near | agents near | cars under dynamics | police+riot ms | their dynamics ms (apart) |');
  console.log('  |--------------------------------|---------|--------|-------|----------------|-------------|---------------------|----------------|---------------------------|');
  for (const r of rows) console.log(`  | ${r.label.padEnd(30)} | ${r.mean.toFixed(2).padStart(7)} | ${r.median.toFixed(2).padStart(6)} | ${r.p95.toFixed(2).padStart(5)} | ${String(r.near).padStart(14)} | ${String(r.agents).padStart(11)} | ${String(r.phys).padStart(19)} | ${r.policeMs.toFixed(3).padStart(14)} | ${r.carsMs.toFixed(2).padStart(25)} |`);
  console.log(`  (${riotReport(city)})`);
  const last = rows.at(-1);
  assert.ok(last.median < 20, `under 20 ms a step with the riot (median ${last.median.toFixed(2)})`);
  assert.ok(last.mean < 20, `mean ${last.mean.toFixed(2)} ms`);
});
