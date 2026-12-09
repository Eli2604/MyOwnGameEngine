import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSimulation } from '../src/sim/createSimulation.js';
import { SCENARIOS, cloneScene } from '../src/scenarios.js';
import { waterAt, floodedAt } from '../src/sim/waterBody.js';
import { pathTo, PROFILES } from '../src/sim/nav.js';
import { sunInCenote, cenoteSites, cenoteAt, stepCenotes, CENOTE_WX } from '../src/sim/cenote.js';
import { waterColumn } from '../src/sim/seaLife.js';
import { sunPosition } from '../src/sim/sky.js';
import { QUALITY_PRESETS, QUALITY_LEVELS } from '../src/render/quality.js';
import { CenoteRenderer, CENOTE_TIERS, hangerGeometry } from '../src/render/cenote.js';
import { WATER_UNIFORMS } from '../src/render/waterSurface.js';
import { CENOTE } from '../src/models/cenote.js';

// The cenote on the island (PLAN3 EZ; docs/TODO.md item 48): the sinkhole and its flooded passage are there
// and joined, the pool is the sea's own water, a swimmer finds his way through, a jump makes the shared splash
// and bubbles, the weather shows in it, the sun reaches the pool at noon and not at dusk.

/** The scene (its actors stepping), or the island alone (`quiet`: nobody in it). */
function scene({ quiet = false, weather = {} } = {}) {
  const sc = cloneScene(SCENARIOS.cenote);
  if (quiet) sc.objects = sc.objects.filter((o) => o.type === 'island');
  Object.assign(sc.weather, weather);
  const sim = createSimulation({ ...sc, noFire: true });
  return { sim, w: sim.world, C: sim.world.cenotes[0] };
}
const run = (sim, T, each, dt = 1 / 30) => {
  for (let t = 0; t < T; t += dt) {
    sim.step(dt);
    if (each?.(t) === true) return t;
  }
  return T;
};
const solid = (w, x, y, z) => {
  const i = w.voxelAt(x, y, z);
  return i >= 0 && w.mat[i] !== 0;
};

const Q = scene({ quiet: true });

test('the sinkhole: open to the sky, its rim overhanging, the pool the sea’s own water at the sea’s level', () => {
  const { w, C } = Q;
  assert.equal(w.cenotes.length, 1);
  // open from the pool's floor to the sky at its middle
  for (let y = C.floor + 0.125; y < w.size[1]; y += 0.25) assert.ok(!solid(w, C.c[0], y, C.c[2]), `open at ${y}`);
  assert.ok(solid(w, C.c[0], C.floor - 0.125, C.c[2]), 'its floor');
  // one water body: the sea's, at its level, as deep as the pool was made
  const W = waterAt(w, C.c[0], C.c[2], { flow: false });
  assert.equal(W.kind, 'sea');
  assert.equal(W.surface, w.sea.level);
  assert.ok(Math.abs(W.depth - 4.5) < 0.01, `4.5 m deep (${W.depth})`);
  assert.ok(Math.abs(C.rim - C.sea - 3.5) < 0.26, `the rim 3.5 m over it (${C.rim - C.sea})`);
  // the lip overhangs: away from the stair, rock at the rim's height just outside the opening and water under it
  let over = 0, n = 0;
  for (let a = 0; a < Math.PI * 2; a += Math.PI / 8) {
    const x = C.c[0] + Math.cos(a) * (C.r + 0.75), z = C.c[2] + Math.sin(a) * (C.r + 0.75);
    n++;
    if (solid(w, x, C.rim - 0.3, z) && !solid(w, x, C.sea - 0.4, z) && !solid(w, x, C.sea + 0.6, z)) over++;
  }
  assert.ok(over >= n * 0.6, `the rim overhangs the pool most of the way round (${over}/${n})`);
  // bare limestone round it
  const top = w.voxelAt(C.c[0] + C.r + 1, C.rim - 0.1, C.c[2]);
  assert.ok(top >= 0 && w.mat[top] !== 0);
});

test('the passage: flooded, under the land, joined to the pool and the sea; a dog-leg in it (no light straight through)', () => {
  const { w, C } = Q;
  assert.ok(C.length >= 10, `at least 10 m of it under rock (${C.length})`);
  let roofed = 0, rock = Infinity;
  for (const q of C.path) {
    // (every point of its middle line is in water: nothing blocks it)
    assert.ok(!solid(w, q[0], q[1], q[2]), `open at ${q.map((v) => v.toFixed(1))}`);
    assert.ok(q[1] < C.sea, 'under the sea’s level');
    const top = waterAt(w, q[0], q[2], { flow: false });
    if (top) continue; // (the pool, the open gully)
    const F = floodedAt(w, q[0], q[2]);
    assert.ok(F, 'water there');
    if (!F.cave) {
      // (under the rim's overhang: the pool, open to the air)
      assert.ok(F.surface === C.sea && Math.hypot(q[0] - C.c[0], q[2] - C.c[2]) < C.rBelow + 0.5);
      continue;
    }
    roofed++;
    assert.ok(F.depth >= 2.5 && F.surface <= C.sea - CENOTE.roof + 1e-6, `a flooded cave there (${JSON.stringify(F)})`);
    assert.equal(F.level, C.sea);
    // (from a diver's height in it the one water body says the sea too: ai/enemies.js waterAt's `from`)
    assert.ok(waterAt(w, q[0], q[2], { flow: false, from: q[1] })?.depth > 3);
    let y = F.surface + 0.125, t = 0;
    while (y < w.size[1] && solid(w, q[0], y, q[2])) (y += 0.25), (t += 0.25);
    rock = Math.min(rock, t);
  }
  assert.ok(roofed >= 10, `its middle line under the land for ${roofed} m`);
  assert.ok(rock >= 0.5, `rock over it (${rock} m at the least)`);
  // its two ends in open water: the pool and the sea
  const a = C.path[0], b = C.path[C.path.length - 1];
  assert.equal(waterAt(w, a[0], a[2])?.kind, 'sea');
  assert.equal(waterAt(w, b[0], b[2])?.kind, 'sea');
  assert.ok(Math.hypot(b[0] - C.c[0], b[2] - C.c[2]) > C.length + C.r, 'the far end out past the shore');
  // the dog-leg: the straight line from the mouth to the exit goes through rock
  let blocked = 0;
  for (let k = 1; k < 40; k++) {
    const t = k / 40;
    if (solid(w, C.mouth[0] + (C.exit[0] - C.mouth[0]) * t, C.mouth[1], C.mouth[2] + (C.exit[2] - C.mouth[2]) * t)) blocked++;
  }
  assert.ok(blocked >= 3, `no line of sight end to end (${blocked} of 39 samples in rock)`);
  assert.equal(cenoteAt(w, C.middle), C);
  assert.equal(cenoteAt(w, [2, 3, 30]), null);
});

test('a swimmer finds his way: from the pool through the passage to the sea, and down the stair from the rim', () => {
  const { w, C } = Q;
  const end = C.path[C.path.length - 1];
  const R = pathTo(w, PROFILES.man, [C.c[0], C.floor, C.c[2]], [end[0], C.floor, end[2]], {});
  assert.ok(R && !R.partial, 'a way through');
  // (it goes under the land: the straight line from the pool to the sea does not)
  let under = 0;
  for (let i = 1; i < R.pts.length; i++) {
    const p = R.pts[i - 1], q = R.pts[i], L = Math.hypot(q[0] - p[0], q[2] - p[2]);
    for (let s = 0; s < L; s += 0.5) {
      const x = p[0] + ((q[0] - p[0]) * s) / L, z = p[2] + ((q[2] - p[2]) * s) / L;
      if (!waterAt(w, x, z, { flow: false }) && floodedAt(w, x, z)?.cave) under += 0.5;
    }
  }
  assert.ok(under >= C.length * 0.7, `${under} m of it in the flooded cave`);
  for (const p of R.pts) assert.ok(p[1] < C.sea - 2, 'along the bottom, under water');
  // the stair: from the table down to the water's edge, a voxel a step
  const S = pathTo(w, PROFILES.man, C.stairTop, C.stairFoot, {});
  assert.ok(S && !S.partial, 'the stair walks');
  assert.ok(S.pts[0][1] > C.sea + 3 && S.pts[S.pts.length - 1][1] < C.sea + 0.6);
});

test('the sun: on the pool at noon, none at dusk, the morning’s on the wall; its patch moves with the hour', () => {
  const { C } = Q;
  const W = SCENARIOS.cenote.weather;
  const at = (time) => sunInCenote(C, sunPosition({ ...W, time }).dir);
  const noon = at(12);
  assert.ok(noon.elevation > 75 && noon.lit > 0.9, `noon: ${noon.elevation.toFixed(0)}° up, ${noon.lit.toFixed(2)} of its disc on the water`);
  assert.ok(Math.hypot(noon.spot[0] - C.c[0], noon.spot[1] - C.c[2]) < 1, 'its patch near the middle of the pool');
  const dusk = at(18.4);
  assert.ok(dusk.elevation < 8 && dusk.lit === 0, `dusk: ${dusk.elevation.toFixed(0)}° up, none (${dusk.lit})`);
  assert.equal(at(22).lit, 0);
  const am = at(8.5), late = at(10.5);
  assert.ok(am.lit < late.lit && late.lit < noon.lit, `more as the sun climbs (${am.lit.toFixed(2)} < ${late.lit.toFixed(2)} < ${noon.lit.toFixed(2)})`);
  assert.ok(Math.hypot(late.spot[0] - noon.spot[0], late.spot[1] - noon.spot[1]) > 0.8, 'the patch has moved across the pool');
  // bent into the water: on the floor nearer under the surface patch than the straight ray would be
  const straight = (C.sea - C.floor) / Math.tan((late.elevation * Math.PI) / 180);
  assert.ok(Math.hypot(late.floor[0] - late.spot[0], late.floor[1] - late.spot[1]) < straight * 0.85);
  // the simulation's own: by the clock and the clouds
  const day = scene({ quiet: true });
  run(day.sim, 0.5);
  assert.ok(day.C.wx.sun.strength > 0.8, `noon: ${day.C.wx.sun.strength}`);
  const eve = scene({ quiet: true, weather: { time: 18.4 } });
  run(eve.sim, 0.5);
  assert.equal(eve.C.wx.sun.strength, 0);
  const grey = scene({ quiet: true, weather: { sunshine: 0.2 } });
  run(grey.sim, 0.5);
  assert.ok(grey.C.wx.sun.strength < 0.25 && grey.C.zone.params.shafts < 0.25, 'under cloud: weak');
});

test('the weather: rain runs off the table and pours over the lip, the walls wet; after it the roots drip for minutes, rings on the pool, mist', () => {
  const { sim, w, C } = scene({ quiet: true, weather: { rain: 0, humidity: 0.5 } });
  // (its weather alone, at its own rate: sim/cenote.js stepCenotes)
  const wx = (sm, T) => {
    for (let t = 0; t < T; t += 0.1) stepCenotes(sm, 0.1);
  };
  C.store0 = 0;
  C.wet0 = 0;
  C.wx = null;
  wx(sim, 2);
  assert.ok(C.wx.run === 0 && C.wx.drip < 1e-9 && !(w.drips?.length > 0), 'dry: nothing runs, nothing drips');
  const mistDry = C.wx.mist;
  const fogDry = C.zone.params.fog;
  sim.weather.rain = 20;
  wx(sim, 45);
  const S = C.wx;
  assert.ok(S.run > 0.05, `the run-off (${S.run.toFixed(3)} l/s)`);
  const flows = S.streams.map((s) => s.flow);
  assert.equal(flows.length, CENOTE_WX.streams);
  assert.ok(flows.every((f) => f > 0) && Math.abs(flows.reduce((a, b) => a + b, 0) - 0.85 * S.run) < 1e-6, 'shared over the lip’s low places');
  assert.ok(S.wet > 0.6, `the walls wet (${S.wet.toFixed(2)})`);
  assert.ok(S.store > 0.05, 'the table holding rain');
  assert.ok(w.drips.length > 10 && w.drips.every((d) => d.rate > 0 && d.y > d.to && d.to === C.sea), 'drops off what hangs, down to the pool');
  assert.ok(w.wake?.placed && w.wake.version > 0, 'their rings pressed into the one wave field');
  // the rain stops: the pours die away in seconds, the drips go on, fewer by the minute
  sim.weather.rain = 0;
  wx(sim, 20);
  assert.ok(S.run < 0.01, `the pours over (${S.run})`);
  const d0 = S.drip;
  assert.ok(d0 > 1e-4 && w.drips.length > 10, `still dripping (${d0} l/s)`);
  wx(sim, 120);
  assert.ok(S.drip > 0 && S.drip < d0 * 0.75, `fewer two minutes on (${S.drip} of ${d0})`);
  assert.ok(S.wet > 0.4, 'the walls still wet in the shaft');
  assert.ok(S.mist > mistDry + 0.1 && C.zone.params.fog > fogDry, `more mist over the wet rock in the sun (${mistDry.toFixed(2)} → ${S.mist.toFixed(2)})`);
  // the mist's zone is the shaft's: on the pool, as high as the rim, the sun's shafts in it
  const P = C.zone.params;
  assert.ok(P.base === C.sea && P.open[0] === C.rim && P.open[1] === C.r && P.shafts > 0.8 && w.weatherZones.includes(C.zone));
});

test('what hangs from the rim: roots down to the water, vines, none over the stair; the drops fall from their tips', () => {
  const { C } = Q;
  const S = cenoteSites(C);
  const roots = S.hangers.filter((h) => h.kind === 'root'), vines = S.hangers.filter((h) => h.kind === 'vine');
  assert.ok(roots.length >= 6 && vines.length >= 18, `${roots.length} roots, ${vines.length} vines`);
  assert.ok(roots.some((h) => h.top - h.len <= C.sea), 'a root reaches the water');
  for (const h of S.hangers) {
    assert.ok(Math.hypot(h.x - C.c[0], h.z - C.c[2]) < C.r, 'inside the opening');
    assert.ok(h.tip[1] >= C.sea && h.tip[1] < C.rim);
    // (clear of the stair)
    const dx = h.x - C.c[0], dz = h.z - C.c[2];
    const along = -(dx * C.dir[0] + dz * C.dir[2]), across = Math.abs(-dx * C.dir[2] + dz * C.dir[0]);
    assert.ok(!(along > 0 && across < CENOTE.stair / 2 + 0.3), 'not over the stair');
  }
  assert.equal(S.streams.length, CENOTE_WX.streams);
  assert.ok(Math.abs(S.streams.reduce((a, s) => a + s.w, 0) - 1) < 1e-9);
});

test('the jump: from the rim into the pool: the shared plunge (splash and crown, the cavity, bubbles), then out by the stair', () => {
  const { sim, w, C } = scene();
  const m = w.enemies.find((e) => e.actor?.act === 'jumpIn');
  assert.ok(m && Math.abs(m.p[1] - C.rim) < 0.3, 'he stands on the table');
  let deepest = Infinity, vIn = 0, air = 0;
  const tIn = run(sim, 30, () => {
    if (m.plunge && !m.plunge.entered) (vIn = m.plunge.vy), (air = Math.max(air, m.p[1]));
    return !!m.plunge?.entered;
  });
  assert.ok(tIn < 30, 'he went in');
  assert.ok(vIn < -7, `falling ${(-vIn).toFixed(1)} m/s at the water (3.5 m and his leap)`);
  assert.equal(C.jumps, 1);
  const fx = (w.splashFx ?? []).filter((s) => s.kind === 'crown');
  assert.ok(fx.length >= 1 && fx[0].S > 4, `the crown (S ${fx[0]?.S.toFixed(1)})`);
  assert.ok(Math.hypot(fx[0].p[0] - C.c[0], fx[0].p[2] - C.c[2]) < C.r && fx[0].p[1] === C.sea, 'in the pool, on the sea’s level');
  assert.ok(w.splashRings?.length >= 1 && w.splashFoam?.length >= 1, 'its ring and its foam');
  assert.ok(w.wake?.placed, 'the cavity pressed into the wave field');
  assert.ok(w.bubbles?.n > 5, `the air he took down (${w.bubbles?.n} bubbles)`);
  assert.ok(w.events.some((e) => e.type === 'cetaceanSplash'), 'heard');
  // down, back up, to the stair and out; unhurt
  const tOut = run(sim, 40, () => {
    deepest = Math.min(deepest, m.p[1]);
    return m.act?.kind !== 'jumpIn';
  });
  assert.ok(C.sea - deepest > 1.5, `he went ${(C.sea - deepest).toFixed(1)} m under`);
  assert.ok(tOut < 40 && Math.abs(m.p[1] - C.rim) < 0.3, `out and back on the table after ${tOut.toFixed(0)} s`);
  assert.ok(m.health >= 100 && !m.dead);
});

test('the dive: a scuba diver down the stair, through the passage to the sea and back; his bubbles; fish in the passage', () => {
  const { sim, w, C } = scene();
  const m = w.enemies.find((e) => e.actor?.act === 'caveDive');
  assert.equal(m.kit.breather, 'scuba');
  let inCave = 0, bubbled = 0, far = 0, fishIn = 0;
  const end = C.path[C.path.length - 1];
  const T = run(sim, 110, (t) => {
    if (m.inPassage) {
      inCave += 1 / 30;
      // (in the flooded cave, the land over him, under its roof)
      assert.ok(floodedAt(w, m.p[0], m.p[2])?.cave && m.p[1] + 0.5 < C.roof && m.p[1] > C.floor - 0.01);
      assert.ok(m.submerged > CENOTE.roof);
      if (m.breathOut?.surface === C.roof) bubbled = Math.max(bubbled, w.bubbles?.n ?? 0);
    }
    far = Math.max(far, Math.hypot(m.p[0] - C.c[0], m.p[2] - C.c[2]));
    if (Math.round(t * 30) % 60 === 0)
      for (const s of w.marine?.schools ?? []) for (let i = 0; i < s.n; i++) if (waterColumn(w, s.pos[i * 3], s.pos[i * 3 + 2])?.cave) fishIn++;
    return C.dives >= 2;
  });
  assert.ok(T < 110, `there and back in ${T.toFixed(0)} s`);
  assert.equal(C.dives, 2);
  assert.ok(inCave > 15, `${inCave.toFixed(0)} s in the passage`);
  assert.ok(far > Math.hypot(end[0] - C.c[0], end[2] - C.c[2]) - 1, 'out to the sea');
  assert.ok(bubbled > 0, 'his breath’s bubbles under the roof');
  assert.ok(w.marine.schools.length === 3 && fishIn > 0, `fish in the passage (${fishIn} seen there)`);
  assert.ok(m.health >= 100 && !m.dead);
});

test('drawn: what hangs has bounds of its own (no frustumCulled = false), the tier’s share of it; the tiers in the one table', () => {
  const { C } = Q;
  const group = { children: [], add(o) { this.children.push(o); }, remove(o) { this.children.splice(this.children.indexOf(o), 1); } };
  const R = new CenoteRenderer(group);
  R.setWorld(Q.w);
  assert.equal(group.children.length, 2);
  for (const o of group.children) {
    assert.equal(o.frustumCulled, true);
    assert.equal(o.userData.cull, 'static');
    assert.ok(o.boundingSphere.radius > C.r && o.boundingSphere.radius < 3 * C.r, `bounds round the shaft (${o.boundingSphere.radius.toFixed(1)} m)`);
  }
  const H = hangerGeometry(C);
  assert.ok(H.tris > 1000 && H.tris < 20000, `${H.tris} triangles`);
  for (const L of QUALITY_LEVELS) assert.ok(QUALITY_PRESETS[L].cenote >= 0 && QUALITY_PRESETS[L].cenote <= 3);
  assert.deepEqual(QUALITY_LEVELS.map((L) => QUALITY_PRESETS[L].cenote), [3, 3, 2, 1, 0]);
  assert.ok(CENOTE_TIERS.hang[0] < CENOTE_TIERS.hang[2] && CENOTE_TIERS.pours[0] === 0 && CENOTE_TIERS.pours[3] === CENOTE_WX.streams);
  // dry: one draw (the pours hidden); the sun in the pool and the passage's dark set for the floors' shader
  C.wx = null;
  R.update(1, { sunDir: [0, 1, 0] });
  assert.equal(R.stats.draws, 1);
  assert.equal(group.children[1].visible, false);
  assert.ok(WATER_UNIFORMS.uWCen.value.z === C.r && WATER_UNIFORMS.uWCaveA.value.w > 0 && WATER_UNIFORMS.uWCaveOn.value.x === 1);
  C.wx = { wet: 1, streams: cenoteSites(C).streams.map((s) => ({ ...s, flow: 0.05 })), sun: { strength: 1, lit: 1 } };
  R.update(2, { sunDir: [0, 1, 0] });
  assert.equal(R.stats.draws, 2);
  assert.equal(R.stats.pours, CENOTE_TIERS.pours[2]);
  R.dispose();
  assert.equal(group.children.length, 0);
  assert.equal(WATER_UNIFORMS.uWCen.value.z, 0);
  C.wx = null;
});
