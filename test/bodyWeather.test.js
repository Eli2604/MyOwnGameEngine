import { test } from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../src/sim/world.js';
import { MAT } from '../src/sim/materials.js';
import { BW, BW_REGIONS, createBodyWeather, stepBodyWeather, tickDue, skyOpen, sampleEnv, activityOf, createCreatureWeather, stepCreatureWeather, dryRate } from '../src/sim/bodyWeather.js';
import { WX_REGIONS } from '../src/operator/sculptLayers.js';

const ri = (r) => BW_REGIONS.indexOf(r);
const get = (st, r, c) => st.m[ri(r) * 4 + ['wet', 'mud', 'snow', 'sweat'].indexOf(c)];
const run = (st, env, act, secs, dt = 0.25) => {
  for (let t = 0; t < secs; t += dt) stepBodyWeather(st, env, act, dt);
  return st;
};
const MILD = { T: 15, RH: 0.6, sun: 0, rain: 0, snow: 0, wind: [0, 0], open: 1 };
const STAND = { speed: 0, stance: 'stand', yaw: 0 };

test('the regions are the skin masks\' regions, in their order', () => {
  assert.deepEqual(BW_REGIONS, WX_REGIONS);
});

test('rain wets the exposed regions, from above and the wind\'s side; a roof keeps it off', () => {
  const st = run(createBodyWeather(0), { ...MILD, rain: 4, wind: [0, -6] }, STAND, 120);
  // (he faces +z; the wind blows to −z: into his front)
  assert.ok(get(st, 'head', 'wet') > 0.5, `head ${get(st, 'head', 'wet').toFixed(2)}`);
  assert.ok(get(st, 'chest', 'wet') > get(st, 'back', 'wet') + 0.15, `front (${get(st, 'chest', 'wet').toFixed(2)}) wetter than back (${get(st, 'back', 'wet').toFixed(2)}) into the wind`);
  assert.ok(get(st, 'head', 'wet') > get(st, 'footL', 'wet'), 'the head before the boots');
  const dry = run(createBodyWeather(0), { ...MILD, rain: 4, wind: [0, -6], open: 0 }, STAND, 120);
  assert.equal(get(dry, 'head', 'wet'), 0, 'sheltered: dry');
});

test('the sky over him: a roof blocks it, leaves let some through, the wind slants it', () => {
  const w = new World({ size: [10, 8, 10], h: 0.5 });
  for (let x = 0; x < 20; x++) for (let z = 0; z < 20; z++) w.setVoxel(w.idx(x, 0, z), MAT.concrete);
  // a roof over x 2..4 m at 4 m; leaves over x 6..8 m
  for (let x = 4; x < 9; x++) for (let z = 4; z < 16; z++) w.setVoxel(w.idx(x, 8, z), MAT.concrete);
  for (let x = 12; x < 17; x++) for (let z = 4; z < 16; z++) for (let y = 8; y < 10; y++) w.setVoxel(w.idx(x, y, z), MAT.leaves);
  assert.equal(skyOpen(w, [3.2, 2.35, 5]), 0, 'under the roof');
  assert.equal(skyOpen(w, [1, 2.35, 5]), 1, 'in the open');
  const t = skyOpen(w, [7.2, 2.35, 5]);
  assert.ok(t > 0.15 && t < 0.8, `under leaves some (${t.toFixed(2)})`);
  // at the roof's edge the slanting rain reaches in from the windward side
  assert.equal(skyOpen(w, [4.3, 2.35, 5], [0, -1, 0]), 0);
  assert.ok(skyOpen(w, [4.3, 2.35, 5], [-6, -1, 0]) > 0.9, 'driven in under the eaves');
  // the env from the world: under the roof no rain reaches him
  const env = sampleEnv(w, { ambient: 12, rain: 5, windSpeed: 0, humidity: 0.7 }, [3.2, 0.5, 5]);
  assert.equal(env.open, 0);
  assert.ok(env.rain > 4.9 && env.snow === 0);
});

test('wading wets him up to the water line, and its mark stays while it dries', () => {
  const st = run(createBodyWeather(0), { ...MILD, water: 0.6 }, { ...STAND, speed: 1 }, 5);
  assert.equal(get(st, 'footL', 'wet'), 1);
  assert.equal(get(st, 'shinL', 'wet'), 1);
  const th = get(st, 'thighL', 'wet');
  assert.ok(th > 0.2 && th < 0.6, `the thigh to the line (${th.toFixed(2)})`);
  assert.equal(get(st, 'chest', 'wet'), 0, 'dry above');
  assert.ok(Math.abs(st.line - 0.6) < 1e-6 && st.lineWet === 1);
  // out of the water: the line's mark kept, drying
  run(st, MILD, STAND, 60);
  assert.ok(st.line === 0.6 && st.lineWet < 1 && st.lineWet > 0.5, `mark ${st.lineWet.toFixed(2)}`);
  // kneeling in it: the same water higher on him; swimming: all of him
  const k = run(createBodyWeather(0), { ...MILD, water: 0.4 }, { ...STAND, stance: 'kneel' }, 2);
  assert.ok(k.line > 0.65, `kneeling (${k.line.toFixed(2)})`);
  const s = run(createBodyWeather(0), { ...MILD, water: 2 }, { ...STAND, stance: 'swim' }, 2);
  assert.equal(get(s, 'head', 'wet'), 1);
});

test('drying over time: faster warm, dry, windy and sunny', () => {
  const soak = () => {
    const st = createBodyWeather(0);
    st.m.fill(0);
    for (let i = 0; i < 18; i++) st.m[i * 4] = 1;
    return st;
  };
  const cool = run(soak(), { ...MILD, T: 8, RH: 0.85 }, STAND, 300);
  const warm = run(soak(), { ...MILD, T: 26, RH: 0.4, wind: [5, 0], sun: 700 }, STAND, 300);
  assert.ok(get(warm, 'chest', 'wet') < get(cool, 'chest', 'wet') - 0.3, `warm ${get(warm, 'chest', 'wet').toFixed(2)} vs cool ${get(cool, 'chest', 'wet').toFixed(2)}`);
  assert.ok(get(cool, 'chest', 'wet') < 1, 'even cool and damp, some');
  assert.equal(get(warm, 'chest', 'wet'), 0, 'warm, dry and windy: dry in five minutes');
  assert.ok(dryRate({ T: 20, RH: 1 }) < dryRate({ T: 20, RH: 0.3 }));
  // the boots slower than the hands
  const b = run(soak(), { ...MILD, T: 18, RH: 0.5 }, STAND, 200);
  assert.ok(get(b, 'footL', 'wet') > get(b, 'handL', 'wet'));
});

test('mud by the surface: the boots walking, the shins running, the front crawling, the knees kneeling', () => {
  const mud = { kind: 'mud', amount: 0.8, col: [0.3, 0.22, 0.14] };
  const walk = run(createBodyWeather(0), { ...MILD, ground: mud }, { ...STAND, speed: 1.4 }, 20);
  assert.ok(get(walk, 'footL', 'mud') > 0.8, `boots ${get(walk, 'footL', 'mud').toFixed(2)}`);
  assert.ok(get(walk, 'shinL', 'mud') > 0.05 && get(walk, 'shinL', 'mud') < get(walk, 'footL', 'mud'));
  assert.equal(get(walk, 'chest', 'mud'), 0, 'not his front walking');
  const runIt = run(createBodyWeather(0), { ...MILD, ground: { ...mud, amount: 0.3 } }, { ...STAND, speed: 5 }, 10);
  const walkIt = run(createBodyWeather(0), { ...MILD, ground: { ...mud, amount: 0.3 } }, { ...STAND, speed: 1.4 }, 10 * (5 / 1.4));
  assert.ok(get(runIt, 'shinL', 'mud') > get(walkIt, 'shinL', 'mud') + 0.1, 'running kicks it up the shins (the same distance)');
  const crawl = run(createBodyWeather(0), { ...MILD, ground: mud }, { ...STAND, speed: 0.5, stance: 'prone' }, 20);
  assert.ok(get(crawl, 'chest', 'mud') > 0.5 && get(crawl, 'handL', 'mud') > 0.5, 'crawling: his front and hands');
  assert.equal(get(crawl, 'back', 'mud'), 0, 'not his back');
  const kneel = run(createBodyWeather(0), { ...MILD, ground: mud }, { ...STAND, stance: 'kneel' }, 15);
  assert.ok(get(kneel, 'shinL', 'mud') > 0.4 && get(kneel, 'chest', 'mud') === 0, 'kneeling: the knees');
  // the surface's colour and how much sticks: dry sand far less than mud, pale
  const sand = run(createBodyWeather(0), { ...MILD, ground: { kind: 'sand', amount: 0.6, col: [0.74, 0.64, 0.46] } }, { ...STAND, speed: 1.4 }, 20);
  assert.ok(get(sand, 'footL', 'mud') < get(walk, 'footL', 'mud') * 0.5);
  assert.ok(sand.mudCol[0] > 0.6, 'sand-coloured');
  const blood = run(createBodyWeather(0), { ...MILD, ground: { kind: 'blood', amount: 0.8 } }, { ...STAND, speed: 1.4 }, 5);
  assert.ok(blood.mudCol[0] > blood.mudCol[1] * 3, 'blood red');
  // a fall: his side and front at once
  const fell = stepBodyWeather(createBodyWeather(0), { ...MILD, ground: mud }, { ...STAND, stance: 'lying', fell: true, side: 'L' }, 0.25);
  assert.ok(get(fell, 'upperArmL', 'mud') > 0.3 && get(fell, 'upperArmR', 'mud') < 0.05);
});

test('mud washed off in rain and wading; dried paler and flaking', () => {
  const muddy = () => {
    const st = createBodyWeather(0);
    for (const r of ['footL', 'shinL', 'chest', 'head']) st.m[ri(r) * 4 + 1] = 0.9;
    return st;
  };
  const rained = run(muddy(), { ...MILD, rain: 8 }, STAND, 600);
  assert.ok(get(rained, 'head', 'mud') < 0.5, `rain washes his head (${get(rained, 'head', 'mud').toFixed(2)})`);
  assert.ok(get(rained, 'head', 'mud') < get(rained, 'shinL', 'mud'), 'what faces up the most');
  const waded = run(muddy(), { ...MILD, water: 0.6 }, { ...STAND, speed: 1 }, 20);
  assert.ok(get(waded, 'footL', 'mud') < 0.1 && Math.abs(get(waded, 'chest', 'mud') - 0.9) < 1e-6, 'washed under the line only');
  const dried = run(muddy(), { ...MILD, T: 25, RH: 0.3, sun: 600 }, STAND, 3600, 2);
  assert.ok(dried.mudDry > 0.9, 'dry (paler)');
  assert.ok(get(dried, 'chest', 'mud') < 0.8, `flaking off (${get(dried, 'chest', 'mud').toFixed(2)})`);
});

test('snow settles on what faces up when it is cold and exposed; melts in warmth', () => {
  const st = run(createBodyWeather(0), { ...MILD, T: -4, RH: 0.9, snow: 3 }, STAND, 400);
  assert.ok(get(st, 'head', 'snow') > 0.4, `head ${get(st, 'head', 'snow').toFixed(2)}`);
  assert.ok(get(st, 'upperArmL', 'snow') > 0.2, 'shoulders');
  assert.ok(get(st, 'head', 'snow') > get(st, 'belly', 'snow') * 3, 'not his belly');
  const roof = run(createBodyWeather(0), { ...MILD, T: -4, snow: 3, open: 0 }, STAND, 400);
  assert.equal(get(roof, 'head', 'snow'), 0, 'sheltered');
  const warm = run(createBodyWeather(0), { ...MILD, T: 3, snow: 3 }, STAND, 400);
  assert.ok(get(warm, 'head', 'snow') < 0.05, 'too warm to settle');
  // indoors by a fire: it melts, into wet
  run(st, { ...MILD, T: 18, open: 0 }, STAND, 600);
  assert.ok(get(st, 'head', 'snow') < 0.05, `melted (${get(st, 'head', 'snow').toFixed(2)})`);
  // rime in a hard frost
  const frost = run(createBodyWeather(0), { ...MILD, T: -18, RH: 0.8 }, STAND, 200);
  assert.ok(frost.frost > 0.5, `rime ${frost.frost.toFixed(2)}`);
  assert.equal(run(createBodyWeather(0), { ...MILD, T: -2 }, STAND, 200).frost, 0);
});

test('sweat from exertion and heat, on the back, chest and armpits; drying at rest', () => {
  const ran = run(createBodyWeather(0), { ...MILD, T: 24, RH: 0.5 }, { ...STAND, speed: 5.5 }, 300);
  assert.ok(ran.heat > 0.7, `hot (${ran.heat.toFixed(2)})`);
  assert.ok(get(ran, 'back', 'sweat') > 0.5, `back ${get(ran, 'back', 'sweat').toFixed(2)}`);
  assert.ok(get(ran, 'back', 'sweat') > get(ran, 'shinL', 'sweat') * 4, 'not his shins');
  const idle = run(createBodyWeather(0), { ...MILD, T: 18 }, STAND, 300);
  assert.equal(get(idle, 'back', 'sweat'), 0, 'standing in mild air: none');
  const carry = run(createBodyWeather(0), { ...MILD, T: 18 }, { ...STAND, speed: 1.2, exert: 0.6 }, 300);
  assert.ok(get(carry, 'back', 'sweat') > 0.1, 'carrying');
  run(ran, { ...MILD, T: 18 }, STAND, 900);
  assert.ok(get(ran, 'back', 'sweat') < 0.25, `dried at rest (${get(ran, 'back', 'sweat').toFixed(2)})`);
});

test('wind: the lean into a strong wind, none in a breeze', () => {
  const st = stepBodyWeather(createBodyWeather(0), { ...MILD, wind: [0, -16] }, STAND, 0.25);
  assert.ok(st.lean[0] > 0.1, `leans forward into a head wind (${st.lean[0].toFixed(3)})`);
  const b = stepBodyWeather(createBodyWeather(0), { ...MILD, wind: [3, 0] }, STAND, 0.25);
  assert.equal(b.lean[0], 0);
  assert.equal(b.lean[1], 0);
});

test('a dog shakes off when it leaves the water soaked', () => {
  const d = createCreatureWeather(0);
  for (let t = 0; t < 3; t += 0.25) stepCreatureWeather(d, { ...MILD, water: 0.8 }, { height: 0.5, speed: 1 }, 0.25);
  assert.equal(d.wet, 1);
  stepCreatureWeather(d, MILD, { height: 0.5, speed: 1 }, 0.25);
  assert.ok(d.shake > 0, 'shaking');
  for (let t = 0; t < 1.5; t += 0.25) stepCreatureWeather(d, MILD, { height: 0.5 }, 0.25);
  assert.ok(d.wet < 0.5 && d.shake === 0, `shaken (${d.wet.toFixed(2)})`);
  // mud clotting its coat reads as wet in the fur
  const m = createCreatureWeather(0);
  for (let t = 0; t < 20; t += 0.25) stepCreatureWeather(m, { ...MILD, ground: { kind: 'mud', amount: 0.9 } }, { height: 0.5, speed: 2 }, 0.25);
  assert.ok(m.mud > 0.3 && m.wx.wet >= 0.7 * m.mud - 1e-9);
});

test('the update rate: a few times a second, staggered across figures, the cost bounded', () => {
  const sts = Array.from({ length: 100 }, (_, i) => createBodyWeather(i / 100));
  let steps = 0;
  const first = new Set();
  for (let f = 0; f < 60; f++)
    sts.forEach((st, i) => {
      if (tickDue(st, 1 / 60)) {
        steps++;
        if (f < 15) first.add(i);
      }
    });
  assert.ok(steps >= 100 * 3.5 && steps <= 100 * 4.5, `${steps} steps in 1 s for 100 figures at ${BW.rate} Hz`);
  // staggered: in any frame only a share of them step
  let most = 0;
  for (let f = 0; f < 30; f++) {
    let n = 0;
    for (const st of sts) if (tickDue(st, 1 / 60)) n++;
    most = Math.max(most, n);
  }
  assert.ok(most <= 12, `at most ${most} of 100 a frame`);
  // the step itself cheap: 400 steps (100 figures for a second) well under a ms each
  const env = { ...MILD, rain: 3, wind: [4, 2], ground: { kind: 'mud', amount: 0.6 }, water: 0.3, snow: 0 };
  const act = { speed: 2, stance: 'stand', yaw: 0.4 };
  const t0 = performance.now();
  for (let k = 0; k < 4000; k++) stepBodyWeather(sts[k % 100], env, act, 0.25);
  const per = (performance.now() - t0) / 4000;
  assert.ok(per < 0.05, `${(per * 1000).toFixed(1)} µs a step`);
});

test('what he is doing, from the agent: his pace, stance and effort', () => {
  const st = createBodyWeather(0);
  const e = { p: [0, 0, 0], yaw: 0, anim: 'run' };
  activityOf(e, st, 0.25);
  e.p = [1, 0, 0];
  const a = activityOf(e, st, 0.25);
  assert.ok(Math.abs(a.speed - 4) < 1e-9 && a.stance === 'stand');
  assert.equal(activityOf({ p: [1, 0, 0], anim: 'proneCrawl' }, st, 0.25).stance, 'prone');
  assert.equal(activityOf({ p: [1, 0, 0], anim: 'kneelAim' }, st, 0.25).stance, 'kneel');
  assert.equal(activityOf({ p: [1, 0, 0], swimming: true }, st, 0.25).stance, 'swim');
  st.lastStance = 'stand';
  const d = activityOf({ p: [1, 0, 0], dead: true }, st, 0.25);
  assert.ok(d.stance === 'lying' && d.fell);
  assert.ok(activityOf({ p: [1, 0, 0], anim: 'climbLadder' }, st, 0.25).exert > 0.5);
});
