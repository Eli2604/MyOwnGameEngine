import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cityLife, stepCity, setCityTime, weekday, posNow } from '../src/world/life/life.js';
import { cityLayout } from '../src/world/gen/city/layout.js';
import { startRiot, riotReport, RIOT, SHUTTER, shutterDown } from '../src/world/life/riot.js';
import { riotStory } from '../src/story/examples.js';
import { StoryRunner } from '../src/story/runner.js';
import { nodeOf } from '../src/story/story.js';
import { stepCars } from '../src/sim/cars.js';

/**
 * Riots (src/world/life/riot.js) in the Port city's city (cityLayout seed 7, 300 × 300 m): a crowd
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
  const city = cityLife(sim, cityLayout({ seed: 7, size: [300, 300] }), { residents: o.residents ?? 300, cars: o.cars ?? 90, seed: 3, physics: false, speeders: false, ...o.city });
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

test('the shops near a riot let their shutters down; one forced up when it is smashed; up again half an hour after it is over', { timeout: 300000 }, () => {
  const { sim, city } = town({ player: [150, 0, 150] });
  const riot = startRiot(sim, { at: [150, 0, 150], size: 60 });
  const S = city.shutters ?? [];
  assert.ok(S.length > 0, 'shutters let down');
  assert.ok(S.every((q) => q.shop.unit?.shut != null), 'each its shop marked shut');
  assert.ok(S.every((q) => shutterDown(q, city.t) < 0.05), 'up at first');
  for (let k = 0; k < (SHUTTER.down + 1) * 10; k++) step(sim);
  assert.ok(S.filter((q) => q.forced == null).every((q) => shutterDown(q, city.t) > 0.99), 'down in seconds');
  for (let k = 0; k < 20000 && riot.phase !== 'dispersed'; k++) step(sim);
  assert.equal(riot.phase, 'dispersed');
  const forced = S.filter((q) => q.forced != null);
  for (const q of forced) assert.ok(Math.abs(shutterDown(q, city.t) - 0.5) < 1e-9, 'a forced one half up');
  assert.ok(forced.length === 0 || riot.smashed.length > 0);
  assert.ok(S.every((q) => q.up != null), 'to go up again');
  city.opts.timeSpeed = 60;
  for (let k = 0; k < (SHUTTER.reopen / 60 + 2) * 10; k++) step(sim);
  assert.equal(city.shutters.length, 0, 'all up');
  assert.ok(S.every((q) => q.shop.unit?.shut == null), 'the shops open');
});

test('riot gear for you: a shield and a helmet from a riot van; the rioters throw at you; the shield takes what comes from the front, the helmet a stone to the head', { timeout: 300000 }, async () => {
  const { riotKitNear, riotGearHit } = await import('../src/world/life/riot.js');
  const { sim, city } = town({ player: [150, 0, 150] });
  const riot = startRiot(sim, { at: [150, 0, 150], size: 60 });
  // the vans there: the kit at the back of one
  for (let k = 0; k < 6000 && !riot.line?.formed; k++) step(sim);
  const van = riot.vans.map((u) => u.car).find((c) => c.state !== 'drive');
  assert.ok(van, 'a van stopped in the street');
  assert.equal(riotKitNear(sim, [van.x + 2, 0, van.z]).kind, 'van');
  assert.equal(riotKitNear(sim, [van.x + 40, 0, van.z + 40]), null);
  // you in the line with it on, facing the crowd: stones come at you
  const L = riot.line;
  const me = sim.ai.player;
  me.riotGear = { shield: true, helmet: true };
  const front0 = riot.crowd.find((a) => a.state !== 'arrested');
  sim.world.playerHits = [];
  let got = 0;
  // (each hit judged where you stood and faced when it landed: player/walk.js takes them frame by frame; the stones come
  // from whichever of the crowd threw, not only the one nearest you: those from within 60° of where you face are the
  // shield's, the others not. WP-STREETKIT: facing only the nearest, the old test held by the crowd's layout of the day)
  const landed = [];
  let front = 0;
  for (let k = 0; k < 3000 && (got < 3 || front < 1); k++) {
    const bold = riot.crowd.filter((a) => !a.gone && a.bold > 0.45);
    const f = bold.sort((a, b) => Math.hypot(a.p[0] - me.p[0], a.p[2] - me.p[2]) - Math.hypot(b.p[0] - me.p[0], b.p[2] - me.p[2]))[0] ?? front0;
    // (you stand 12 m before the nearest of them, facing the bold of the crowd within 30 m of him)
    const dx = me.p[0] - f.p[0], dz = me.p[2] - f.p[2], d = Math.hypot(dx, dz) || 1;
    me.p = [f.p[0] + (dx / d) * 12, 0, f.p[2] + (dz / d) * 12];
    const near = bold.filter((a) => Math.hypot(a.p[0] - f.p[0], a.p[2] - f.p[2]) < 30);
    const cx = near.reduce((s, a) => s + a.p[0], 0) / (near.length || 1) - me.p[0], cz = near.reduce((s, a) => s + a.p[2], 0) / (near.length || 1) - me.p[2];
    const cd = Math.hypot(cx, cz) || 1;
    me.dir = near.length ? [cx / cd, 0, cz / cd] : [-dx / d, 0, -dz / d];
    step(sim);
    for (const h of sim.world.playerHits.slice(got)) {
      const ax = h.from[0] - me.p[0], az = h.from[2] - me.p[2];
      const ahead = (ax * me.dir[0] + az * me.dir[2]) / (Math.hypot(ax, az) || 1) > 0.5;
      landed.push({ h, G: riotGearHit(me.riotGear, h, { p: me.p.slice(), dir: me.dir.slice() }), ahead });
      if (ahead && h.zone !== 'legs') front++;
    }
    got = sim.world.playerHits.length;
  }
  assert.ok(L && riot.atPlayer > 0 && got > 0, `stones at you (${riot.atPlayer} thrown, ${got} landed)`);
  assert.ok(front > 0, 'some from the front');
  for (const { h, G, ahead } of landed) {
    if (h.zone === 'legs') assert.notEqual(G.on, 'shield', 'the legs under it');
    else if (ahead) assert.equal(G.on, 'shield', 'from the front: on the shield');
    else assert.notEqual(G.on, 'shield', 'from the side: past it');
  }
  // from behind: the helmet takes a stone to the head, the shield nothing
  const behind = { zone: 'head', weapon: 'stone', from: [me.p[0] - me.dir[0] * 10, 1.8, me.p[2] - me.dir[2] * 10] };
  assert.deepEqual(riotGearHit(me.riotGear, behind, me), { mult: 0.25, on: 'helmet' });
  assert.deepEqual(riotGearHit(null, behind, me), { mult: 1, on: null });
});
